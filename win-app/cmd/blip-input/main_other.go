//go:build !windows

// blip-input is a Windows program; this stub only lets `go test` and `go vet` run on the Mac.
package main

import (
	"fmt"
	"os"
)

func main() {
	fmt.Fprintln(os.Stderr, "blip-input runs on Windows only (the Mac has mac-app/input.swift)")
	os.Exit(1)
}
