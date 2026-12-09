// Blip for Windows: the launcher. One small program with three jobs:
//
//	Blip.exe --serve   the background service (started at sign-in by the HKCU Run key): keeps Node running
//	                   Blip's server, restarts it when it exits, and keeps the PC awake while it runs.
//	Blip.exe --stop    stops the service (the installer runs it before upgrading or uninstalling).
//	Blip.exe           the app window (Start menu): starts the service if needed, waits for it, then opens Blip
//	                   signed in, in an Edge (or Chrome) app window.
//
// Built as a GUI program (-H=windowsgui), so no console window ever appears.
package main

import (
	"fmt"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"
)

var (
	kernel32                     = syscall.NewLazyDLL("kernel32.dll")
	procCreateMutexW             = kernel32.NewProc("CreateMutexW")
	procOpenMutexW               = kernel32.NewProc("OpenMutexW")
	procCreateEventW             = kernel32.NewProc("CreateEventW")
	procOpenEventW               = kernel32.NewProc("OpenEventW")
	procSetEvent                 = kernel32.NewProc("SetEvent")
	procSetThreadExecutionState  = kernel32.NewProc("SetThreadExecutionState")
	procCreateJobObjectW         = kernel32.NewProc("CreateJobObjectW")
	procSetInformationJobObject  = kernel32.NewProc("SetInformationJobObject")
	procQueryInformationJobObj   = kernel32.NewProc("QueryInformationJobObject")
	procAssignProcessToJobObject = kernel32.NewProc("AssignProcessToJobObject")
	procTerminateJobObject       = kernel32.NewProc("TerminateJobObject")
	procResumeThread             = kernel32.NewProc("ResumeThread")
	procWaitForMultipleObjects   = kernel32.NewProc("WaitForMultipleObjects")
	procQueryFullProcessImageW   = kernel32.NewProc("QueryFullProcessImageNameW")
	procMessageBoxW              = syscall.NewLazyDLL("user32.dll").NewProc("MessageBoxW")
	procShellExecuteW            = syscall.NewLazyDLL("shell32.dll").NewProc("ShellExecuteW")
)

const (
	errorAlreadyExists = syscall.Errno(183)
	errorAccessDenied  = syscall.Errno(5)

	synchronize      = 0x00100000
	eventModifyState = 0x0002
	processTerminate = 0x0001
	processQueryInfo = 0x1000 // PROCESS_QUERY_LIMITED_INFORMATION
	waitObject0      = 0
	infinite         = 0xFFFFFFFF

	esContinuous     = 0x80000000
	esSystemRequired = 0x00000001

	createSuspended          = 0x00000004
	detachedProcess          = 0x00000008
	createNewProcessGroup    = 0x00000200
	createUnicodeEnvironment = 0x00000400
	createBreakawayFromJob   = 0x01000000
	createNoWindow           = 0x08000000
	startfUseShowWindow      = 0x00000001
	startfUseStdHandles      = 0x00000100
	handleFlagInherit        = 0x00000001

	jobObjectBasicAccountingInformation = 1
	jobObjectExtendedLimitInformation   = 9
	jobObjectLimitKillOnJobClose        = 0x00002000

	mbIconError = 0x10
	swShow      = 1
)

func utf16p(s string) *uint16 {
	p, _ := syscall.UTF16PtrFromString(s)
	return p
}

func main() {
	exe, err := os.Executable()
	if err != nil {
		return
	}
	if real, err := filepath.EvalSymlinks(exe); err == nil {
		exe = real
	}
	local := os.Getenv("LOCALAPPDATA")
	if local == "" {
		home, _ := os.UserHomeDir()
		local = filepath.Join(home, "AppData", "Local")
	}
	p := layout(exe, local)
	switch parseMode(os.Args[1:]) {
	case modeServe:
		serve(p)
	case modeStop:
		stopService(p)
	default:
		openWindow(p)
	}
}

// ================================================================ named objects

func mutexExists() bool {
	h, _, err := procOpenMutexW.Call(synchronize, 0, uintptr(unsafe.Pointer(utf16p(mutexName))))
	if h != 0 {
		syscall.CloseHandle(syscall.Handle(h))
		return true
	}
	return err == errorAccessDenied // it exists, we just can't open it
}

// ================================================================ --serve

func serve(p paths) {
	// SetThreadExecutionState holds for the calling thread, so this goroutine must stay on one thread.
	runtime.LockOSThread()

	mutex, _, err := procCreateMutexW.Call(0, 0, uintptr(unsafe.Pointer(utf16p(mutexName))))
	if mutex == 0 || err == errorAlreadyExists {
		return // already running: a second --serve leaves quietly
	}
	defer syscall.CloseHandle(syscall.Handle(mutex))
	stopEv, _, _ := procCreateEventW.Call(0, 1, 0, uintptr(unsafe.Pointer(utf16p(stopName))))
	if stopEv == 0 {
		return
	}
	stop := syscall.Handle(stopEv)
	defer syscall.CloseHandle(stop)

	for _, dir := range []string{filepath.Dir(p.logFile), filepath.Dir(p.pidFile)} {
		os.MkdirAll(dir, 0o700)
	}
	os.WriteFile(p.pidFile, []byte(strconv.Itoa(os.Getpid())), 0o600)
	defer os.Remove(p.pidFile)

	// Keep the PC from sleeping while Blip runs (the display may still turn off); cleared when we stop.
	procSetThreadExecutionState.Call(esContinuous | esSystemRequired)
	defer procSetThreadExecutionState.Call(esContinuous)

	var exits []time.Time
	for {
		proc, job, err := startNode(p)
		if err != nil {
			logLine(p, "couldn't start Blip's server: %v", err)
		} else {
			handles := [2]syscall.Handle{stop, proc}
			r, _, _ := procWaitForMultipleObjects.Call(2, uintptr(unsafe.Pointer(&handles[0])), 0, infinite)
			if r == waitObject0 {
				endJob(job)
				syscall.CloseHandle(proc)
				logLine(p, "stopped")
				return
			}
			var code uint32
			syscall.GetExitCodeProcess(proc, &code)
			syscall.CloseHandle(proc)
			// Anything Node left running (Chrome, ffmpeg, the tunnel) goes with it, so the next start finds the
			// browser profile and ports free.
			endJob(job)
			logLine(p, "Blip's server exited (code %d); starting it again", code)
		}
		var delay time.Duration
		delay, exits = restartDelay(exits, time.Now())
		if ev, _ := syscall.WaitForSingleObject(stop, uint32(delay/time.Millisecond)); ev == waitObject0 {
			logLine(p, "stopped")
			return
		}
	}
}

// startNode runs app\bin\node.exe app\dist\main.js inside a fresh job object that kills everything on close.
// It starts suspended and joins the job before running, so not even its first child can slip out.
func startNode(p paths) (proc, job syscall.Handle, err error) {
	if _, err := os.Stat(p.node); err != nil {
		return 0, 0, err
	}
	j, _, e := procCreateJobObjectW.Call(0, 0)
	if j == 0 {
		return 0, 0, e
	}
	job = syscall.Handle(j)
	limits := jobLimits{LimitFlags: jobObjectLimitKillOnJobClose}
	procSetInformationJobObject.Call(uintptr(job), jobObjectExtendedLimitInformation,
		uintptr(unsafe.Pointer(&limits)), unsafe.Sizeof(limits))

	// stdout and stderr are appended to the log Blip trims itself; stdin is NUL.
	logf, err := os.OpenFile(p.logFile, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o600)
	if err != nil {
		syscall.CloseHandle(job)
		return 0, 0, err
	}
	defer logf.Close()
	nul, err := os.Open(os.DevNull)
	if err != nil {
		syscall.CloseHandle(job)
		return 0, 0, err
	}
	defer nul.Close()
	out, in := syscall.Handle(logf.Fd()), syscall.Handle(nul.Fd())
	syscall.SetHandleInformation(out, handleFlagInherit, handleFlagInherit)
	syscall.SetHandleInformation(in, handleFlagInherit, handleFlagInherit)

	si := &syscall.StartupInfo{
		Flags:      startfUseStdHandles | startfUseShowWindow,
		ShowWindow: 0, // SW_HIDE
		StdInput:   in,
		StdOutput:  out,
		StdErr:     out,
	}
	si.Cb = uint32(unsafe.Sizeof(*si))
	cmdline := syscall.EscapeArg(p.node) + " " + syscall.EscapeArg(p.mainJS)
	env := envBlock(nodeEnv(os.Environ(), p.binDir))
	var pi syscall.ProcessInformation
	// CREATE_NO_WINDOW gives Node a console without a window, which the console tools it starts share, so they
	// don't pop up windows of their own.
	err = syscall.CreateProcess(utf16p(p.node), utf16p(cmdline), nil, nil, true,
		createNoWindow|createSuspended|createUnicodeEnvironment, &env[0], utf16p(p.appDir), si, &pi)
	if err != nil {
		syscall.CloseHandle(job)
		return 0, 0, err
	}
	if r, _, e := procAssignProcessToJobObject.Call(uintptr(job), uintptr(pi.Process)); r == 0 {
		logLine(p, "couldn't put the server in a job (%v); its helpers may outlive it", e)
	}
	procResumeThread.Call(uintptr(pi.Thread))
	syscall.CloseHandle(pi.Thread)
	return pi.Process, job, nil
}

// endJob ends every process in the job and waits (up to 5 s) until they're gone, so their files are free.
func endJob(job syscall.Handle) {
	procTerminateJobObject.Call(uintptr(job), 1)
	for i := 0; i < 50; i++ {
		var acc jobAccounting
		r, _, _ := procQueryInformationJobObj.Call(uintptr(job), jobObjectBasicAccountingInformation,
			uintptr(unsafe.Pointer(&acc)), unsafe.Sizeof(acc), 0)
		if r == 0 || acc.ActiveProcesses == 0 {
			break
		}
		time.Sleep(100 * time.Millisecond)
	}
	syscall.CloseHandle(job)
}

// logLine notes what the service did in Blip's log, next to the server's own lines.
func logLine(p paths, format string, args ...any) {
	f, err := os.OpenFile(p.logFile, os.O_WRONLY|os.O_CREATE|os.O_APPEND, 0o600)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, "%s Blip service: %s\n", time.Now().Format(time.RFC3339), fmt.Sprintf(format, args...))
}

// ================================================================ --stop

func stopService(p paths) {
	if !mutexExists() {
		return // nothing running
	}
	// The pid file is the running service's own (it writes it at start), so it's safe to open.
	var proc syscall.Handle
	if b, err := os.ReadFile(p.pidFile); err == nil {
		if pid, err := strconv.Atoi(strings.TrimSpace(string(b))); err == nil && pid > 0 {
			proc, _ = syscall.OpenProcess(synchronize|processTerminate|processQueryInfo, false, uint32(pid))
		}
	}
	if ev, _, _ := procOpenEventW.Call(eventModifyState, 0, uintptr(unsafe.Pointer(utf16p(stopName)))); ev != 0 {
		procSetEvent.Call(ev)
		syscall.CloseHandle(syscall.Handle(ev)) // closed at once, so a service started next doesn't see it signaled
	}
	if proc != 0 {
		defer syscall.CloseHandle(proc)
		if r, _ := syscall.WaitForSingleObject(proc, 10_000); r == waitObject0 {
			return
		}
		// It didn't stop in time: end it, and its job takes Node and everything Node started with it.
		if isBlip(proc, p.exe) {
			syscall.TerminateProcess(proc, 1)
			syscall.WaitForSingleObject(proc, 5_000)
		}
		return
	}
	for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline) && mutexExists(); {
		time.Sleep(200 * time.Millisecond)
	}
}

// isBlip checks the process really is a Blip.exe before it's ended (a pid can be reused).
func isBlip(proc syscall.Handle, exe string) bool {
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if r, _, _ := procQueryFullProcessImageW.Call(uintptr(proc), 0, uintptr(unsafe.Pointer(&buf[0])), uintptr(unsafe.Pointer(&n))); r == 0 {
		return false
	}
	return strings.EqualFold(filepath.Base(syscall.UTF16ToString(buf[:n])), filepath.Base(exe))
}

// ================================================================ the app window

func openWindow(p paths) {
	if !mutexExists() {
		startService(p)
	}
	port, ok := waitForServer(p, 60*time.Second)
	if !ok {
		messageBox("Blip couldn't start. The log is in " + p.logFile)
		return
	}
	// The server writes the access code as it starts; give it a moment if it isn't there yet.
	var code string
	for i := 0; i < 10; i++ {
		if b, err := os.ReadFile(p.codeFile); err == nil && strings.TrimSpace(string(b)) != "" {
			code = string(b)
			break
		}
		time.Sleep(200 * time.Millisecond)
	}
	url := appURL(port, code)
	for _, browser := range browserCandidates(os.Getenv) {
		if _, err := os.Stat(browser); err != nil {
			continue
		}
		cmd := exec.Command(browser, windowArgs(url, p.windowProfile)...)
		if cmd.Start() == nil {
			cmd.Process.Release()
			return
		}
	}
	procShellExecuteW.Call(0, uintptr(unsafe.Pointer(utf16p("open"))), uintptr(unsafe.Pointer(utf16p(url))), 0, 0, swShow)
}

// startService runs `Blip.exe --serve` on its own, so it keeps running after this window process ends. It
// breaks away from any job the window was started in (some launchers kill their job on exit), if allowed.
func startService(p paths) {
	for _, flags := range []uint32{createBreakawayFromJob, 0} {
		cmd := exec.Command(p.exe, "--serve")
		cmd.Dir = filepath.Dir(p.exe)
		cmd.SysProcAttr = &syscall.SysProcAttr{CreationFlags: flags | detachedProcess | createNewProcessGroup}
		if cmd.Start() == nil {
			cmd.Process.Release()
			return
		}
	}
}

// waitForServer polls /status until it answers. The port is re-read each time: the first start creates .env.
func waitForServer(p paths, limit time.Duration) (int, bool) {
	client := &http.Client{Timeout: 2 * time.Second}
	for deadline := time.Now().Add(limit); time.Now().Before(deadline); time.Sleep(500 * time.Millisecond) {
		text, _ := os.ReadFile(p.envFile)
		port := envPort(string(text))
		resp, err := client.Get(fmt.Sprintf("http://127.0.0.1:%d/status", port))
		if err == nil {
			resp.Body.Close()
			if resp.StatusCode == http.StatusOK {
				return port, true
			}
		}
	}
	return 0, false
}

func messageBox(text string) {
	procMessageBoxW.Call(0, uintptr(unsafe.Pointer(utf16p(text))), uintptr(unsafe.Pointer(utf16p("Blip"))), mbIconError)
}
