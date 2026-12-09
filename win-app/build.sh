#!/bin/zsh
# Builds Blip's two Windows programs on this Mac (Go cross-compiles; nothing Windows-side is needed):
#   out/Blip.exe        the launcher and background service (GUI program: never shows a console window)
#   out/blip-input.exe  the remote-control input helper (console program: Node runs it with pipes, no window)
# Only Go's standard library is used. Tests and vet run first, for the Mac (the pure parts) and for Windows.
set -euo pipefail
cd "${0:A:h}"

if ! command -v go >/dev/null; then
  [[ -x /opt/homebrew/bin/go ]] && export PATH="/opt/homebrew/bin:$PATH"
  [[ -x /usr/local/bin/go ]] && export PATH="/usr/local/bin:$PATH"
fi
command -v go >/dev/null || { echo "Go is missing: brew install go" >&2; exit 1; }

export CGO_ENABLED=0 GOFLAGS=-trimpath
go test ./...
go vet ./...
GOOS=windows GOARCH=amd64 go vet ./...

mkdir -p out
GOOS=windows GOARCH=amd64 go build -ldflags "-H=windowsgui -s -w" -o out/Blip.exe ./cmd/blip
GOOS=windows GOARCH=amd64 go build -ldflags "-s -w" -o out/blip-input.exe ./cmd/blip-input
file out/Blip.exe out/blip-input.exe
