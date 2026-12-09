package main

import (
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"
	"unicode/utf16"
	"unsafe"
)

func TestParseMode(t *testing.T) {
	cases := map[string]mode{
		"":                 modeWindow,
		"--serve":          modeServe,
		"--stop":           modeStop,
		"/stop":            modeStop,
		"--SERVE":          modeServe,
		"--something-else": modeWindow,
		"-psn_0_1 --serve": modeServe,
	}
	for in, want := range cases {
		if got := parseMode(strings.Fields(in)); got != want {
			t.Errorf("parseMode(%q) = %v, want %v", in, got, want)
		}
	}
}

func TestLayout(t *testing.T) {
	// filepath uses the host's separator in tests; on Windows the same joins give backslashes.
	exe := filepath.Join("C", "Users", "me", "AppData", "Local", "Programs", "Blip", "Blip.exe")
	local := filepath.Join("C", "Users", "me", "AppData", "Local")
	p := layout(exe, local)
	prog := filepath.Join(local, "Programs", "Blip")
	want := map[string]string{
		p.appDir:        filepath.Join(prog, "app"),
		p.node:          filepath.Join(prog, "app", "bin", "node.exe"),
		p.mainJS:        filepath.Join(prog, "app", "dist", "main.js"),
		p.binDir:        filepath.Join(prog, "app", "bin"),
		p.dataRoot:      filepath.Join(local, "Blip"),
		p.envFile:       filepath.Join(local, "Blip", ".env"),
		p.logFile:       filepath.Join(local, "Blip", "logs", "blip.log"),
		p.pidFile:       filepath.Join(local, "Blip", "data", "serve.pid"),
		p.codeFile:      filepath.Join(local, "Blip", "data", "app-access-code"),
		p.windowProfile: filepath.Join(local, "Blip", "data", "app-window"),
	}
	for got, w := range want {
		if got != w {
			t.Errorf("got %q, want %q", got, w)
		}
	}
}

func TestEnvPort(t *testing.T) {
	cases := map[string]int{
		"":                               8787,
		"BOT_NAME=Blip\nWEB_PORT=9000\n": 9000,
		"WEB_PORT=9001\r\nMODEL=x\r\n":   9001,
		"\uFEFFWEB_PORT=9002":            9002,
		"# WEB_PORT=1234\nBOT_NAME=x":    8787,
		"WEB_PORT=\"9003\"":              9003,
		"WEB_PORT='9004'":                9004,
		"export WEB_PORT=9005":           9005,
		"WEB_PORT = 9006":                9006,
		"WEB_PORT=9007 # the app's port": 9007,
		"WEB_PORT=":                      8787,
		"WEB_PORT=abc":                   8787,
		"WEB_PORT=70000":                 8787,
		"WEB_PORT=9008\nWEB_PORT=9009":   9009,
		"MY_WEB_PORT=1111":               8787,
		"WEB_PORTS=1111":                 8787,
	}
	for in, want := range cases {
		if got := envPort(in); got != want {
			t.Errorf("envPort(%q) = %d, want %d", in, got, want)
		}
	}
}

func TestAppURL(t *testing.T) {
	if got := appURL(8787, "abc123\n"); got != "http://127.0.0.1:8787/login?code=abc123" {
		t.Fatal(got)
	}
	if got := appURL(9000, "a b&c"); got != "http://127.0.0.1:9000/login?code=a+b%26c" {
		t.Fatal(got)
	}
	if got := appURL(8787, "  "); got != "http://127.0.0.1:8787/" {
		t.Fatal(got)
	}
}

func TestBrowserCandidates(t *testing.T) {
	env := map[string]string{"ProgramFiles(x86)": "X86", "ProgramFiles": "PF", "LOCALAPPDATA": "LA"}
	got := browserCandidates(func(k string) string { return env[k] })
	if len(got) != 6 {
		t.Fatalf("got %d candidates", len(got))
	}
	// Edge first (every Windows has it), in the order the brief gives, then Chrome.
	for i, root := range []string{"X86", "PF", "LA", "X86", "PF", "LA"} {
		if !strings.HasPrefix(got[i], root) {
			t.Errorf("candidate %d = %q, want it under %s", i, got[i], root)
		}
		if isEdge := strings.HasSuffix(got[i], "msedge.exe"); isEdge != (i < 3) {
			t.Errorf("candidate %d = %q in the wrong order", i, got[i])
		}
	}
	// A missing variable is skipped, never turned into a relative path.
	if got := browserCandidates(func(k string) string { return map[string]string{"ProgramFiles": "PF"}[k] }); len(got) != 2 {
		t.Fatalf("got %v", got)
	}
	args := windowArgs("http://x", "P")
	if args[0] != "--app=http://x" || args[1] != "--user-data-dir=P" {
		t.Fatal(args)
	}
}

func TestNodeEnv(t *testing.T) {
	in := []string{"=C:=C:\\Users", "Path=C:\\Windows", "USERNAME=me", "blip_service=0", "EMPTY="}
	got := nodeEnv(in, `C:\Blip\app\bin`)
	want := []string{"=C:=C:\\Users", `Path=C:\Blip\app\bin;C:\Windows`, "USERNAME=me", "BLIP_SERVICE=1", "EMPTY="}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got  %q\nwant %q", got, want)
	}
	// No PATH at all: just Blip's own tools.
	if got := nodeEnv(nil, "B"); !reflect.DeepEqual(got, []string{"Path=B", "BLIP_SERVICE=1"}) {
		t.Fatalf("got %q", got)
	}
}

func TestEnvBlock(t *testing.T) {
	b := envBlock([]string{"A=1", "É=2"})
	want := utf16.Encode([]rune("A=1\x00É=2\x00\x00\x00"))
	if !reflect.DeepEqual(b, want) {
		t.Fatalf("got %v", b)
	}
}

func TestRestartDelay(t *testing.T) {
	now := time.Unix(10_000, 0)
	var exits []time.Time
	var d time.Duration
	// Five quick exits: still a normal restart each time.
	for i := 0; i < 5; i++ {
		d, exits = restartDelay(exits, now.Add(time.Duration(i)*time.Second))
		if d != time.Second {
			t.Fatalf("exit %d: waited %v, want 1s", i+1, d)
		}
	}
	// The sixth within a minute means it's crashing on start: back off.
	if d, exits = restartDelay(exits, now.Add(5*time.Second)); d != 30*time.Second {
		t.Fatalf("sixth exit: %v, want 30s", d)
	}
	// Old exits are forgotten after a minute.
	d, exits = restartDelay(exits, now.Add(10*time.Minute))
	if d != time.Second || len(exits) != 1 {
		t.Fatalf("after a quiet spell: %v with %d remembered", d, len(exits))
	}
}

func TestJobStructSizes(t *testing.T) {
	// SetInformationJobObject and QueryInformationJobObject check these sizes exactly (64-bit Windows).
	if s := unsafe.Sizeof(jobLimits{}); s != 144 {
		t.Fatalf("jobLimits is %d bytes, want 144", s)
	}
	if s := unsafe.Sizeof(jobAccounting{}); s != 48 {
		t.Fatalf("jobAccounting is %d bytes, want 48", s)
	}
	if off := unsafe.Offsetof(jobLimits{}.LimitFlags); off != 16 {
		t.Fatalf("LimitFlags at %d, want 16", off)
	}
	if off := unsafe.Offsetof(jobAccounting{}.ActiveProcesses); off != 40 {
		t.Fatalf("ActiveProcesses at %d, want 40", off)
	}
}
