package main

import (
	"encoding/base64"
	"encoding/binary"
	"reflect"
	"testing"
	"time"
	"unsafe"
)

func TestRawInputLayout(t *testing.T) {
	// INPUT is 40 bytes on 64-bit Windows; SendInput refuses any other size.
	if s := unsafe.Sizeof(rawInput{}); s != 40 {
		t.Fatalf("rawInput is %d bytes, want 40", s)
	}
	r := event{dx: 100, dy: 200, data: -120, flags: mouseWheel}.raw()
	le := binary.LittleEndian
	if r.typ != inputMouse || int32(le.Uint32(r.u[0:])) != 100 || int32(le.Uint32(r.u[4:])) != 200 ||
		int32(le.Uint32(r.u[8:])) != -120 || le.Uint32(r.u[12:]) != mouseWheel {
		t.Fatalf("mouse layout wrong: %+v", r)
	}
	k := event{key: true, vk: 0x41, scan: 0x1E, flags: keyUp}.raw()
	if k.typ != inputKeyboard || le.Uint16(k.u[0:]) != 0x41 || le.Uint16(k.u[2:]) != 0x1E || le.Uint32(k.u[4:]) != keyUp {
		t.Fatalf("keyboard layout wrong: %+v", k)
	}
}

func TestAbs(t *testing.T) {
	cases := map[float64]int32{0: 0, 1: 65535, 0.5: 32768, -3: 0, 7: 65535, 0.25: 16384}
	for in, want := range cases {
		if got := abs(in); got != want {
			t.Errorf("abs(%v) = %d, want %d", in, got, want)
		}
	}
}

func TestParseCombo(t *testing.T) {
	cases := []struct {
		combo string
		mods  []uint16
		key   uint16
		ok    bool
	}{
		{"cmd+shift+4", []uint16{vkControl, vkShift}, '4', true},
		{"Ctrl+C", []uint16{vkControl}, 'C', true},
		{"cmd+ctrl+a", []uint16{vkControl}, 'A', true}, // both are Ctrl: pressed once
		{"return", nil, vkReturn, true},
		{"arrow-left", nil, vkLeft, true},
		{"alt+tab", []uint16{vkMenu}, vkTab, true},
		{"win+d", []uint16{vkLWin}, 'D', true},
		{"option+f4", []uint16{vkMenu}, 0x73, true},
		{"fn+f12", nil, 0x7B, true},
		{"cmd+/", []uint16{vkControl}, 0xBF, true},
		{"page-down", nil, vkNext, true},
		{"fwd-delete", nil, vkDelete, true},
		{"backspace", nil, vkBack, true},
		{"cmd+shift", []uint16{vkControl, vkShift}, 0, false}, // modifiers alone do nothing (like the Mac)
		{"cmd+nosuchkey", []uint16{vkControl}, 0, false},
		{"", nil, 0, false},
	}
	for _, c := range cases {
		mods, key, ok := parseCombo(c.combo)
		if !reflect.DeepEqual(mods, c.mods) || ok != c.ok || (ok && key != c.key) {
			t.Errorf("parseCombo(%q) = %v %#x %v, want %v %#x %v", c.combo, mods, key, ok, c.mods, c.key, c.ok)
		}
	}
}

func noScan(uint16) uint16 { return 0 }

func TestComboEventsOrder(t *testing.T) {
	ev := comboEvents("cmd+shift+arrow-left", noScan)
	want := []event{
		{key: true, vk: vkControl},
		{key: true, vk: vkShift},
		{key: true, vk: vkLeft, flags: keyExtended},
		{key: true, vk: vkLeft, flags: keyExtended | keyUp},
		{key: true, vk: vkShift, flags: keyUp},
		{key: true, vk: vkControl, flags: keyUp},
	}
	if !reflect.DeepEqual(ev, want) {
		t.Fatalf("got %+v\nwant %+v", ev, want)
	}
	if comboEvents("shift", noScan) != nil {
		t.Fatal("a modifier alone should do nothing")
	}
}

func TestScroller(t *testing.T) {
	var s scroller
	now := time.Unix(1000, 0)
	// 100 px is one notch; positive dy = up = positive wheel.
	if w, h := s.add(0, 100, now); w != 120 || h != 0 {
		t.Fatalf("100px up = %d,%d, want 120,0", w, h)
	}
	if w, _ := s.add(0, -250, now); w != -240 {
		t.Fatalf("250px down = %d, want -240 (with 50px kept)", w)
	}
	// The kept -50px plus -50px more makes a notch.
	if w, _ := s.add(0, -50, now.Add(100*time.Millisecond)); w != -120 {
		t.Fatalf("remainder didn't add up: %d", w)
	}
	// Small trackpad moves add up to a notch.
	var got int32
	for i := 0; i < 5; i++ {
		w, _ := s.add(0, 20, now.Add(time.Duration(200+i*10)*time.Millisecond))
		got += w
	}
	if got != 120 {
		t.Fatalf("five 20px scrolls = %d, want 120", got)
	}
	// Positive dx is left on the Mac; HWHEEL positive is right, so it flips.
	if _, h := s.add(200, 0, now.Add(300*time.Millisecond)); h != -240 {
		t.Fatalf("200px left = hwheel %d, want -240", h)
	}
	// A stale remainder is dropped.
	s.add(0, 60, now.Add(time.Second))
	if w, _ := s.add(0, 60, now.Add(5*time.Second)); w != 0 {
		t.Fatalf("stale remainder should be dropped, got %d", w)
	}
	// Huge values are capped like the Mac helper (3000 px).
	if w, _ := s.add(0, 1e9, now.Add(10*time.Second)); w != 3600 {
		t.Fatalf("cap: %d, want 3600", w)
	}
}

func TestTypeBatches(t *testing.T) {
	b := typeBatches("a\r\nb\té", noScan)
	if len(b) != 1 {
		t.Fatalf("want one batch, got %d", len(b))
	}
	want := []event{
		{key: true, scan: 'a', flags: keyUnicode}, {key: true, scan: 'a', flags: keyUnicode | keyUp},
		{key: true, vk: vkReturn}, {key: true, vk: vkReturn, flags: keyUp},
		{key: true, scan: 'b', flags: keyUnicode}, {key: true, scan: 'b', flags: keyUnicode | keyUp},
		{key: true, vk: vkTab}, {key: true, vk: vkTab, flags: keyUp},
		{key: true, scan: 0xE9, flags: keyUnicode}, {key: true, scan: 0xE9, flags: keyUnicode | keyUp},
	}
	if !reflect.DeepEqual(b[0], want) {
		t.Fatalf("got %+v", b[0])
	}
	// An emoji outside the BMP is two UTF-16 units (a surrogate pair).
	e := typeBatches("😀", noScan)[0]
	if len(e) != 4 || e[0].scan != 0xD83D || e[2].scan != 0xDE00 {
		t.Fatalf("emoji: %+v", e)
	}
	// Long text is split into batches of 16 characters.
	long := typeBatches("abcdefghijklmnopqrstuvwxyz0123456789", noScan)
	if len(long) != 3 || len(long[0]) != 32 || len(long[2]) != 8 {
		t.Fatalf("batches: %d", len(long))
	}
}

func TestHandle(t *testing.T) {
	h := newHelper()
	h.now = func() time.Time { return time.Unix(0, 0) }
	abs3 := uint32(mouseMove | mouseAbsolute | mouseVirtualDesk)

	if _, r := h.handle("p"); r != "pong" {
		t.Fatal("p should answer pong")
	}
	b, _ := h.handle("m 0.5 1")
	if len(b) != 1 || !reflect.DeepEqual(b[0], []event{{dx: 32768, dy: 65535, flags: abs3}}) {
		t.Fatalf("move: %+v", b)
	}
	b, _ = h.handle("d r 0 0")
	if len(b[0]) != 2 || b[0][1].flags != abs3|mouseRightDown {
		t.Fatalf("right down: %+v", b)
	}
	b, _ = h.handle("u l 1 1")
	if len(b[0]) != 1 || b[0][0].flags != abs3|mouseLeftUp || b[0][0].dx != 65535 {
		t.Fatalf("left up: %+v", b)
	}
	b, _ = h.handle("c l 2 0.1 0.2")
	if len(b[0]) != 5 || b[0][1].flags != abs3|mouseLeftDown || b[0][4].flags != abs3|mouseLeftUp {
		t.Fatalf("double click: %+v", b)
	}
	if b, _ = h.handle("c l 99 0 0"); len(b[0]) != 7 {
		t.Fatalf("clicks are capped at 3: %d events", len(b[0]))
	}
	b, _ = h.handle("w 0 100")
	if len(b[0]) != 1 || b[0][0].flags != mouseWheel || b[0][0].data != 120 {
		t.Fatalf("wheel: %+v", b)
	}
	b, _ = h.handle("t " + base64.StdEncoding.EncodeToString([]byte("héllo 世界")))
	if len(b) != 1 || len(b[0]) != 16 {
		t.Fatalf("type: %+v", b)
	}
	b, _ = h.handle("k cmd+c")
	if len(b[0]) != 4 || b[0][1].vk != 'C' {
		t.Fatalf("key: %+v", b)
	}

	// Bad lines do nothing and never panic.
	for _, bad := range []string{"", "   ", "zz 1 2", "m", "m x y", "t !!!notbase64", "t " + base64.StdEncoding.EncodeToString([]byte{0xff, 0xfe}),
		"k", "k nosuchkey", "c", "w", "w NaN Inf", "d", "u q"} {
		b, r := h.handle(bad)
		if bad == "m" || bad == "m x y" || bad == "d" || bad == "u q" || bad == "c" {
			continue // like the Mac helper, missing numbers count as 0: a valid move/click at the corner
		}
		if b != nil || r != "" {
			t.Errorf("bad line %q gave %+v %q", bad, b, r)
		}
	}
}
