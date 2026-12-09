// The part of Blip.exe that doesn't touch Windows: modes, paths, the port, the restart policy and the
// environment for Node. Kept free of Windows calls so `go test` runs on the Mac.
package main

import (
	"fmt"
	"net/url"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	"unicode/utf16"
)

const (
	defaultPort = 8787
	mutexName   = `Local\BlipServe` // held by the running service
	stopName    = `Local\BlipStop`  // signaled by `Blip.exe --stop`
)

type mode int

const (
	modeWindow mode = iota // no arguments: the Start menu shortcut
	modeServe              // --serve: the background service (HKCU Run key)
	modeStop               // --stop: the installer, before upgrading or uninstalling
)

// parseMode reads the command line (without the program name). Unknown arguments open the window, so a stray
// argument from a shortcut never leaves the user with nothing.
func parseMode(args []string) mode {
	for _, a := range args {
		switch strings.ToLower(strings.TrimLeft(a, "-/")) {
		case "serve":
			return modeServe
		case "stop":
			return modeStop
		}
	}
	return modeWindow
}

// paths is where everything lives. The app folder sits next to Blip.exe, so nothing depends on a drive letter.
type paths struct {
	exe, appDir, binDir, node, mainJS                            string
	dataRoot, envFile, logFile, pidFile, codeFile, windowProfile string
}

func layout(exe, localAppData string) paths {
	app := filepath.Join(filepath.Dir(exe), "app")
	data := filepath.Join(localAppData, "Blip")
	return paths{
		exe:           exe,
		appDir:        app,
		binDir:        filepath.Join(app, "bin"),
		node:          filepath.Join(app, "bin", "node.exe"),
		mainJS:        filepath.Join(app, "dist", "main.js"),
		dataRoot:      data,
		envFile:       filepath.Join(data, ".env"),
		logFile:       filepath.Join(data, "logs", "blip.log"),
		pidFile:       filepath.Join(data, "data", "serve.pid"),
		codeFile:      filepath.Join(data, "data", "app-access-code"),
		windowProfile: filepath.Join(data, "data", "app-window"),
	}
}

// envPort finds WEB_PORT in .env text the way Node's loadEnvFile reads it (comments, quotes, "export", CRLF and a
// BOM are all fine); anything missing or invalid means the default.
func envPort(text string) int {
	port := defaultPort
	for _, line := range strings.Split(strings.TrimPrefix(text, "\uFEFF"), "\n") {
		line = strings.TrimSpace(line)
		line = strings.TrimSpace(strings.TrimPrefix(line, "export "))
		name, value, ok := strings.Cut(line, "=")
		if !ok || strings.TrimSpace(name) != "WEB_PORT" {
			continue
		}
		value = strings.TrimSpace(value)
		if len(value) >= 2 && (value[0] == '"' || value[0] == '\'') && value[len(value)-1] == value[0] {
			value = value[1 : len(value)-1]
		} else if i := strings.Index(value, " #"); i >= 0 {
			value = strings.TrimSpace(value[:i])
		}
		if n, err := strconv.Atoi(strings.TrimSpace(value)); err == nil && n > 0 && n < 65536 {
			port = n // the last one wins, as in Node
		} else if value == "" {
			port = defaultPort
		}
	}
	return port
}

// appURL signs the window in with the local access code (it's on this PC, so the app signs itself in, as on
// the Mac). Without a code it opens the sign-in page.
func appURL(port int, code string) string {
	base := fmt.Sprintf("http://127.0.0.1:%d", port)
	if code = strings.TrimSpace(code); code == "" {
		return base + "/"
	}
	return base + "/login?code=" + url.QueryEscape(code)
}

// browserCandidates lists where Edge, then Chrome, usually live; the first that exists becomes the app window.
func browserCandidates(getenv func(string) string) []string {
	var out []string
	for _, b := range []string{`Microsoft\Edge\Application\msedge.exe`, `Google\Chrome\Application\chrome.exe`} {
		for _, root := range []string{"ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA"} {
			if dir := getenv(root); dir != "" {
				out = append(out, filepath.Join(dir, b))
			}
		}
	}
	return out
}

func windowArgs(url, profile string) []string {
	return []string{"--app=" + url, "--user-data-dir=" + profile, "--no-first-run", "--no-default-browser-check"}
}

// nodeEnv is the environment for Node: ours, plus the service flag and Blip's own tools first on the PATH. (The
// server finds %LOCALAPPDATA%\Blip itself from the installed folder's .blip-bundle marker; BLIP_DATA_ROOT is left
// alone, because Blip reads it as a test setup.) Windows names are case-insensitive ("Path"), so existing entries
// are replaced, never doubled.
func nodeEnv(environ []string, binDir string) []string {
	out := make([]string, 0, len(environ)+3)
	index := map[string]int{}
	set := func(name, value string) {
		if i, ok := index[strings.ToUpper(name)]; ok {
			out[i] = name + "=" + value
			return
		}
		index[strings.ToUpper(name)] = len(out)
		out = append(out, name+"="+value)
	}
	get := func(name string) (string, bool) {
		if i, ok := index[strings.ToUpper(name)]; ok {
			_, v, _ := strings.Cut(out[i], "=")
			return v, true
		}
		return "", false
	}
	for _, kv := range environ {
		// Windows keeps per-drive folders as "=C:=C:\...": the name starts after the first character.
		start := 0
		if strings.HasPrefix(kv, "=") {
			start = 1
		}
		eq := strings.Index(kv[start:], "=")
		if eq < 0 {
			continue
		}
		set(kv[:start+eq], kv[start+eq+1:])
	}
	path, _ := get("PATH")
	if path == "" {
		set("Path", binDir)
	} else {
		set("Path", binDir+";"+path)
	}
	set("BLIP_SERVICE", "1") // Blip may exit on purpose to be restarted (restartSoon)
	return out
}

// Restart policy: 1 s after Node exits, but if it stopped more than 5 times within a minute it's crashing on
// start, so wait 30 s and leave the log readable instead of spinning.
const (
	restartWait = time.Second
	crashWait   = 30 * time.Second
	crashWindow = time.Minute
	crashLimit  = 5
)

// restartDelay records an exit at now and says how long to wait before starting Node again. It returns the
// exit history to keep (only the last minute).
func restartDelay(exits []time.Time, now time.Time) (time.Duration, []time.Time) {
	kept := exits[:0:0]
	for _, t := range exits {
		if now.Sub(t) < crashWindow {
			kept = append(kept, t)
		}
	}
	kept = append(kept, now)
	if len(kept) > crashLimit {
		return crashWait, kept
	}
	return restartWait, kept
}

// envBlock is the UTF-16 "name=value\0...\0\0" block CreateProcess takes.
func envBlock(env []string) []uint16 {
	var b []uint16
	for _, kv := range env {
		b = append(b, utf16.Encode([]rune(kv))...)
		b = append(b, 0)
	}
	return append(b, 0, 0)
}
