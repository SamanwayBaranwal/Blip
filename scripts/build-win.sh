#!/bin/zsh
# Builds the Windows installer, Blip-Setup-x64.exe, on a Mac. Like Blip.app, everything Blip needs ships inside:
# Node, the server, its packages (with Claude's engine for Windows), the launcher and input helper (win-app/, Go),
# ffmpeg (built from ffmpeg.org's source) and cloudflared. The person who installs it installs nothing else.
#
#   zsh scripts/build-win.sh            the x64 installer (Windows 10/11 on Intel or AMD)
#   BLIP_NO_DOWNLOADS=1 …               skip ffmpeg and cloudflared (a quick test build)
#
# Needs, on the Mac that builds it: Go (brew install go), NSIS (brew install makensis), and for ffmpeg the
# mingw-w64 cross compiler (scripts/build-ffmpeg.sh win-x64 installs it, ~10 min, cached).
set -euo pipefail
cd "${0:A:h}/.."
DIR="$PWD"
VERSION="$(node -p 'require("./package.json").version')"
NODE_VERSION="${BLIP_WIN_NODE:-$(node -p 'process.versions.node')}"
OUT="$DIR/dist-win/x64"
CACHE="$DIR/dist-mac/cache"
STAGE="$OUT/Blip"
A="$STAGE/app"
say() { print -r -- "▸ $*"; }

rm -rf "$OUT" && mkdir -p "$A/bin" "$CACHE"

say "Compiling Blip's server…"
npm run build --silent

say "The launcher and the input helper (Go)…"
(cd win-app && ./build.sh >/dev/null)
cp win-app/out/Blip.exe "$STAGE/Blip.exe"
cp win-app/out/blip-input.exe "$A/bin/blip-input.exe"

say "Blip's code…"
cp -R dist web skills-library "$A/"
cp package.json package-lock.json .env.example LICENSE "$A/"
: > "$A/.blip-bundle"   # tells the server it's installed: data goes to %LOCALAPPDATA%\Blip

say "Packages for Windows x64 (Claude's engine included)…"
(cd "$A" && npm ci --omit=dev --omit=peer --cpu=x64 --os=win32 --no-fund --no-audit --loglevel=error --ignore-scripts)
for p in "$A"/node_modules/@anthropic-ai/claude-agent-sdk-*(N); do [[ "$p" == *"-win32-x64" ]] || rm -rf "$p"; done
ENGINE="$A/node_modules/@anthropic-ai/claude-agent-sdk-win32-x64"
[[ -d "$ENGINE" ]] || { echo "Claude's engine for Windows didn't install"; exit 1; }
ls "$ENGINE" | grep -qiE '^claude(\.exe)?$' || { echo "Claude's engine for Windows has no claude.exe: $(ls "$ENGINE")"; exit 1; }
rm -f "$A/package-lock.json"

say "Node.js $NODE_VERSION for Windows (nodejs.org, checksum-verified)…"
NZ="node-v$NODE_VERSION-win-x64.zip"
if [[ ! -f "$CACHE/$NZ" ]]; then
  curl -fsSL -o "$CACHE/$NZ.part" "https://nodejs.org/dist/v$NODE_VERSION/$NZ"
  curl -fsSL -o "$CACHE/node-v$NODE_VERSION-SHASUMS256.txt" "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt"
  WANT="$(grep " $NZ\$" "$CACHE/node-v$NODE_VERSION-SHASUMS256.txt" | cut -d' ' -f1)"
  GOT="$(shasum -a 256 "$CACHE/$NZ.part" | cut -d' ' -f1)"
  [[ -n "$WANT" && "$WANT" == "$GOT" ]] || { rm -f "$CACHE/$NZ.part"; echo "Node download doesn't match nodejs.org's checksum"; exit 1; }
  mv "$CACHE/$NZ.part" "$CACHE/$NZ"
fi
unzip -q -j -o "$CACHE/$NZ" "node-v$NODE_VERSION-win-x64/node.exe" -d "$A/bin"

if [[ -z "${BLIP_NO_DOWNLOADS:-}" ]]; then
  say "cloudflared (Cloudflare's tunnel, for 'Use Blip anywhere')…"
  [[ -f "$CACHE/cloudflared-windows-amd64.exe" ]] || curl -fsSL -o "$CACHE/cloudflared-windows-amd64.exe" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe"
  cp "$CACHE/cloudflared-windows-amd64.exe" "$A/bin/cloudflared.exe"
  say "ffmpeg (screen view, remote control), built from ffmpeg.org's source…"
  [[ -f "$CACHE/ffmpeg-win-x64.exe" ]] || zsh scripts/build-ffmpeg.sh win-x64
  cp "$CACHE/ffmpeg-win-x64.exe" "$A/bin/ffmpeg.exe"
else
  say "Skipping ffmpeg and cloudflared (BLIP_NO_DOWNLOADS)."
fi

say "Icon…"
ICONS="$OUT/icons"; mkdir -p "$ICONS"
for s in 16 24 32 48 64 128 256; do sips -z $s $s web/icon-512.png --out "$ICONS/$s.png" >/dev/null; done
python3 scripts/make-ico.py "$STAGE/Blip.ico" "$ICONS"/{16,24,32,48,64,128,256}.png
rm -rf "$ICONS"

say "Installer…"
SIZE_KB="$(du -sk "$STAGE" | cut -f1)"
makensis -V2 -DVERSION="$VERSION" -DSTAGE="$STAGE" -DSIZE_KB="$SIZE_KB" -DOUTFILE="$OUT/Blip-Setup-x64.exe" win-app/installer.nsi
print -r -- "✅ $STAGE ($(du -sh "$STAGE" | cut -f1) installed)"
print -r -- "✅ $OUT/Blip-Setup-x64.exe ($(du -sh "$OUT/Blip-Setup-x64.exe" | cut -f1))"
