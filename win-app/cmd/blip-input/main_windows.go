// blip-input for Windows: the always-running helper that turns remote-control commands into real mouse and
// keyboard input (SendInput), with no process start per click. Node spawns it with pipes. Same protocol as
// mac-app/input.swift, one command per line on stdin; coordinates are normalized (0..1) across the whole virtual
// desktop (every monitor), because the screen capture records all of them.
//
//	m x y          move (drags if a button is held)
//	d l|r x y      button down          u l|r x y   button up
//	c l|r n x y    click n times (1 = click, 2 = double-click)
//	w dx dy        scroll by pixels (positive dy scrolls up)
//	t <base64>     type UTF-8 text (any language, emoji)
//	k combo        key combo, e.g. cmd+shift+4, return, arrow-left (cmd is Ctrl here)
//	p              prints "pong" (health check)
package main

import (
	"bufio"
	"fmt"
	"os"
	"syscall"
	"time"
	"unsafe"
)

var (
	user32                        = syscall.NewLazyDLL("user32.dll")
	procSendInput                 = user32.NewProc("SendInput")
	procMapVirtualKeyW            = user32.NewProc("MapVirtualKeyW")
	procGetSystemMetrics          = user32.NewProc("GetSystemMetrics")
	procSetProcessDpiAwarenessCtx = user32.NewProc("SetProcessDpiAwarenessContext")
	procSetProcessDPIAware        = user32.NewProc("SetProcessDPIAware")
)

const (
	smCxVirtualScreen = 78
	smCyVirtualScreen = 79
	mapvkVkToVsc      = 0
)

func sendInput(events []event) {
	if len(events) == 0 {
		return
	}
	raw := rawAll(events)
	procSendInput.Call(uintptr(len(raw)), uintptr(unsafe.Pointer(&raw[0])), unsafe.Sizeof(raw[0]))
}

func scanCode(vk uint16) uint16 {
	r, _, _ := procMapVirtualKeyW.Call(uintptr(vk), mapvkVkToVsc)
	return uint16(r)
}

// Per-monitor DPI awareness, so the screen size below is in real pixels. Older Windows lacks the call: fall back.
func dpiAware() {
	if procSetProcessDpiAwarenessCtx.Find() == nil {
		const perMonitorAwareV2 = ^uintptr(3) // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = (HANDLE)-4
		if r, _, _ := procSetProcessDpiAwarenessCtx.Call(perMonitorAwareV2); r != 0 {
			return
		}
	}
	if procSetProcessDPIAware.Find() == nil {
		procSetProcessDPIAware.Call()
	}
}

func metric(i uintptr) int {
	r, _, _ := procGetSystemMetrics.Call(i)
	return int(int32(r))
}

func main() {
	dpiAware()
	h := newHelper()
	h.scan = scanCode
	// Windows needs no permission for input, so it's always "trusted" (the Mac helper's `ready <trusted> w h`).
	fmt.Printf("ready 1 %d %d\n", metric(smCxVirtualScreen), metric(smCyVirtualScreen))

	in := bufio.NewScanner(os.Stdin)
	in.Buffer(make([]byte, 64*1024), 16*1024*1024) // typed text can be long
	for in.Scan() {
		run(h, in.Text())
	}
	// stdin closed: Blip stopped or restarted, so stop too
}

// run handles one line; a bad line is ignored and never takes the helper down.
func run(h *helper, line string) {
	defer func() { recover() }()
	batches, reply := h.handle(line)
	for i, b := range batches {
		if i > 0 {
			time.Sleep(2 * time.Millisecond) // let the app keep up with long text
		}
		sendInput(b)
	}
	if reply != "" {
		fmt.Println(reply) // os.Stdout isn't buffered, so this reaches Node at once
	}
}
