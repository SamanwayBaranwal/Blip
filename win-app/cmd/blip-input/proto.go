// The part of blip-input that doesn't touch Windows: reading a command line and turning it into the exact
// SendInput events. Kept free of Windows calls so `go test` runs on the Mac.
package main

import (
	"encoding/base64"
	"encoding/binary"
	"math"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
	"unicode/utf8"
)

// SendInput constants (winuser.h).
const (
	inputMouse    = 0
	inputKeyboard = 1

	mouseMove        = 0x0001
	mouseLeftDown    = 0x0002
	mouseLeftUp      = 0x0004
	mouseRightDown   = 0x0008
	mouseRightUp     = 0x0010
	mouseWheel       = 0x0800
	mouseHWheel      = 0x1000
	mouseVirtualDesk = 0x4000
	mouseAbsolute    = 0x8000

	keyExtended = 0x0001
	keyUp       = 0x0002
	keyUnicode  = 0x0004

	wheelDelta = 120 // one wheel notch
	pxPerNotch = 100 // about what one notch scrolls in a browser
	maxScroll  = 3000
)

// Virtual-key codes.
const (
	vkBack    = 0x08
	vkTab     = 0x09
	vkReturn  = 0x0D
	vkShift   = 0x10
	vkControl = 0x11
	vkMenu    = 0x12
	vkEscape  = 0x1B
	vkSpace   = 0x20
	vkPrior   = 0x21
	vkNext    = 0x22
	vkEnd     = 0x23
	vkHome    = 0x24
	vkLeft    = 0x25
	vkUp      = 0x26
	vkRight   = 0x27
	vkDown    = 0x28
	vkDelete  = 0x2E
	vkLWin    = 0x5B
	vkF1      = 0x70
)

// One input event, before it's laid out as a Windows INPUT.
type event struct {
	key    bool
	dx, dy int32  // mouse: absolute 0..65535 across the virtual desktop
	data   int32  // mouse: wheel delta
	flags  uint32 // MOUSEEVENTF_* or KEYEVENTF_*
	vk     uint16 // keyboard
	scan   uint16 // keyboard: the scan code, or the UTF-16 unit for KEYEVENTF_UNICODE
}

// rawInput is INPUT as 64-bit Windows lays it out: a 4-byte type, 4 bytes of padding, then the 32-byte union
// (MOUSEINPUT is the largest member).
type rawInput struct {
	typ uint32
	_   uint32
	u   [32]byte
}

func (e event) raw() rawInput {
	var r rawInput
	le := binary.LittleEndian
	if e.key {
		r.typ = inputKeyboard
		le.PutUint16(r.u[0:], e.vk)    // wVk
		le.PutUint16(r.u[2:], e.scan)  // wScan
		le.PutUint32(r.u[4:], e.flags) // dwFlags (time and dwExtraInfo stay 0)
		return r
	}
	r.typ = inputMouse
	le.PutUint32(r.u[0:], uint32(e.dx))
	le.PutUint32(r.u[4:], uint32(e.dy))
	le.PutUint32(r.u[8:], uint32(e.data)) // mouseData
	le.PutUint32(r.u[12:], e.flags)
	return r
}

func rawAll(events []event) []rawInput {
	out := make([]rawInput, len(events))
	for i, e := range events {
		out[i] = e.raw()
	}
	return out
}

// abs maps a normalized 0..1 coordinate onto SendInput's 0..65535 absolute range (clamped, like the Mac helper).
func abs(n float64) int32 {
	if math.IsNaN(n) {
		n = 0
	}
	return int32(math.Round(math.Min(1, math.Max(0, n)) * 65535))
}

// pointer is a mouse event at a normalized point; every button event carries the position, so it lands exactly there.
func pointer(nx, ny float64, extra uint32) event {
	return event{dx: abs(nx), dy: abs(ny), flags: mouseMove | mouseAbsolute | mouseVirtualDesk | extra}
}

func buttonFlags(b string) (down, up uint32) {
	if b == "r" {
		return mouseRightDown, mouseRightUp
	}
	return mouseLeftDown, mouseLeftUp
}

// scroller turns pixel scrolls into whole wheel notches, keeping the remainder so small trackpad moves add up.
// A remainder older than a second is dropped, so it never surprises a later scroll.
type scroller struct {
	restY, restX float64
	last         time.Time
}

func (s *scroller) add(dx, dy float64, now time.Time) (wheel, hwheel int32) {
	if now.Sub(s.last) > time.Second {
		s.restX, s.restY = 0, 0
	}
	s.last = now
	clamp := func(v float64) float64 {
		if math.IsNaN(v) {
			return 0
		}
		return math.Max(-maxScroll, math.Min(maxScroll, v))
	}
	// Positive dy means up on both systems. Positive dx means left on the Mac but right for HWHEEL, so flip it.
	s.restY += clamp(dy) * wheelDelta / pxPerNotch
	s.restX += -clamp(dx) * wheelDelta / pxPerNotch
	take := func(rest *float64) int32 {
		notches := math.Trunc(*rest / wheelDelta)
		*rest -= notches * wheelDelta
		return int32(notches) * wheelDelta
	}
	return take(&s.restY), take(&s.restX)
}

// Keys by name, matching the Mac helper's names. Punctuation uses the US layout's OEM keys.
var keyCodes = func() map[string]uint16 {
	m := map[string]uint16{
		"return": vkReturn, "enter": vkReturn, "tab": vkTab, "space": vkSpace,
		"delete": vkBack, "backspace": vkBack, "fwd-delete": vkDelete, "esc": vkEscape, "escape": vkEscape,
		"home": vkHome, "end": vkEnd, "page-up": vkPrior, "page-down": vkNext,
		"arrow-left": vkLeft, "arrow-right": vkRight, "arrow-up": vkUp, "arrow-down": vkDown,
		"left": vkLeft, "right": vkRight, "up": vkUp, "down": vkDown,
		";": 0xBA, "=": 0xBB, ",": 0xBC, "-": 0xBD, ".": 0xBE, "/": 0xBF, "`": 0xC0,
		"[": 0xDB, "\\": 0xDC, "]": 0xDD, "'": 0xDE,
	}
	for c := 'a'; c <= 'z'; c++ {
		m[string(c)] = uint16('A' + c - 'a')
	}
	for c := '0'; c <= '9'; c++ {
		m[string(c)] = uint16(c)
	}
	for i := 1; i <= 12; i++ {
		m["f"+strconv.Itoa(i)] = uint16(vkF1 + i - 1)
	}
	return m
}()

// Mac habits carry over: Cmd is Ctrl on Windows. fn has no Windows equivalent and is ignored.
var modifierKeys = map[string]uint16{
	"cmd": vkControl, "command": vkControl, "ctrl": vkControl, "control": vkControl,
	"win": vkLWin, "super": vkLWin, "meta": vkLWin,
	"alt": vkMenu, "option": vkMenu, "opt": vkMenu,
	"shift": vkShift, "fn": 0,
}

// Keys that sit on the extended part of the keyboard; without the flag Windows reads them as the number pad.
func extended(vk uint16) bool {
	switch vk {
	case vkPrior, vkNext, vkEnd, vkHome, vkLeft, vkUp, vkRight, vkDown, vkDelete, vkLWin:
		return true
	}
	return false
}

// parseCombo splits "cmd+shift+4" into modifiers (in order, without repeats) and the key. Like the Mac helper,
// the last non-modifier part is the key, and a combo without a known key does nothing.
func parseCombo(combo string) (mods []uint16, key uint16, ok bool) {
	for _, part := range strings.Split(strings.ToLower(combo), "+") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		if vk, isMod := modifierKeys[part]; isMod {
			if vk != 0 && !contains(mods, vk) {
				mods = append(mods, vk)
			}
			continue
		}
		key, ok = keyCodes[part]
	}
	return mods, key, ok
}

func contains(list []uint16, v uint16) bool {
	for _, x := range list {
		if x == v {
			return true
		}
	}
	return false
}

func vkEvent(vk uint16, up bool, scan func(uint16) uint16) event {
	e := event{key: true, vk: vk, scan: scan(vk)}
	if extended(vk) {
		e.flags |= keyExtended
	}
	if up {
		e.flags |= keyUp
	}
	return e
}

// comboEvents presses the modifiers, taps the key, then releases the modifiers in reverse.
func comboEvents(combo string, scan func(uint16) uint16) []event {
	mods, key, ok := parseCombo(combo)
	if !ok {
		return nil
	}
	var out []event
	for _, m := range mods {
		out = append(out, vkEvent(m, false, scan))
	}
	out = append(out, vkEvent(key, false, scan), vkEvent(key, true, scan))
	for i := len(mods) - 1; i >= 0; i-- {
		out = append(out, vkEvent(mods[i], true, scan))
	}
	return out
}

// typeBatches turns text into key events, in batches of at most 16 characters (one SendInput call each, like the
// Mac helper's chunks). Newline and tab press the real keys; everything else is sent as Unicode, so any language
// and emoji work whatever the keyboard layout.
func typeBatches(text string, scan func(uint16) uint16) [][]event {
	var batches [][]event
	var cur []event
	units := 0
	flush := func() {
		if len(cur) > 0 {
			batches = append(batches, cur)
		}
		cur, units = nil, 0
	}
	for _, r := range text {
		switch r {
		case '\r':
			continue // \r\n is one Return
		case '\n', '\t':
			vk := uint16(vkReturn)
			if r == '\t' {
				vk = vkTab
			}
			cur = append(cur, vkEvent(vk, false, scan), vkEvent(vk, true, scan))
			units++
		default:
			for _, u := range utf16.Encode([]rune{r}) {
				cur = append(cur,
					event{key: true, scan: u, flags: keyUnicode},
					event{key: true, scan: u, flags: keyUnicode | keyUp})
				units++
			}
		}
		if units >= 16 {
			flush()
		}
	}
	flush()
	return batches
}

// decodeText reads the base64 of `t`; anything that isn't valid base64 of valid UTF-8 is ignored.
func decodeText(s string) (string, bool) {
	data, err := base64.StdEncoding.DecodeString(s)
	if err != nil {
		if data, err = base64.RawStdEncoding.DecodeString(s); err != nil {
			return "", false
		}
	}
	if !utf8.Valid(data) {
		return "", false
	}
	return string(data), true
}

// helper holds what lives between lines: the scroll remainder, the clock, and the scan-code lookup
// (MapVirtualKey on Windows; tests use none).
type helper struct {
	scroll scroller
	now    func() time.Time
	scan   func(uint16) uint16
}

func newHelper() *helper {
	return &helper{now: time.Now, scan: func(uint16) uint16 { return 0 }}
}

// handle turns one command line into SendInput batches and, for `p`, a reply. Bad lines give nothing.
func (h *helper) handle(line string) (batches [][]event, reply string) {
	p := strings.Fields(line)
	if len(p) == 0 {
		return nil, ""
	}
	num := func(i int) float64 {
		if i >= len(p) {
			return 0
		}
		v, err := strconv.ParseFloat(p[i], 64)
		if err != nil || math.IsNaN(v) || math.IsInf(v, 0) {
			return 0
		}
		return v
	}
	arg := func(i int, def string) string {
		if i < len(p) {
			return p[i]
		}
		return def
	}
	one := func(events ...event) [][]event { return [][]event{events} }

	switch p[0] {
	case "m":
		// Windows drags by itself when a button is held down.
		return one(pointer(num(1), num(2), 0)), ""
	case "d":
		down, _ := buttonFlags(arg(1, "l"))
		return one(pointer(num(2), num(3), 0), pointer(num(2), num(3), down)), ""
	case "u":
		_, up := buttonFlags(arg(1, "l"))
		return one(pointer(num(2), num(3), up)), ""
	case "c":
		down, up := buttonFlags(arg(1, "l"))
		n := int(math.Max(1, math.Min(3, num(2))))
		events := []event{pointer(num(3), num(4), 0)}
		// Quick down/up pairs at one spot: Windows turns two of them into a double-click itself.
		for i := 0; i < n; i++ {
			events = append(events, pointer(num(3), num(4), down), pointer(num(3), num(4), up))
		}
		return one(events...), ""
	case "w":
		wheel, hwheel := h.scroll.add(num(1), num(2), h.now())
		var events []event
		if wheel != 0 {
			events = append(events, event{data: wheel, flags: mouseWheel})
		}
		if hwheel != 0 {
			events = append(events, event{data: hwheel, flags: mouseHWheel})
		}
		if len(events) == 0 {
			return nil, ""
		}
		return one(events...), ""
	case "t":
		if text, ok := decodeText(arg(1, "")); ok {
			return typeBatches(text, h.scan), ""
		}
	case "k":
		if events := comboEvents(arg(1, ""), h.scan); events != nil {
			return one(events...), ""
		}
	case "p":
		return nil, "pong"
	}
	return nil, ""
}
