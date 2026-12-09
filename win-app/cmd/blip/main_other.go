//go:build !windows

// Blip.exe is a Windows program; this stub only lets `go test` and `go vet` run on the Mac.
package main

import (
	"fmt"
	"os"
)

func main() {
	fmt.Fprintln(os.Stderr, "Blip.exe runs on Windows only (the Mac has mac-app/main.swift)")
	os.Exit(1)
}
