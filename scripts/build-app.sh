#!/bin/zsh
# Builds the downloadable, self-contained Blip.app and Blip-<arch>.dmg ("drag Blip into Applications").
# Everything Blip needs ships inside the app: Node, the server, its packages (with Claude's engine), the native
# Mac helpers, and the tools (ffmpeg, cloudflared). The person who downloads it installs nothing else.
#
#   zsh scripts/build-app.sh arm64          Apple Silicon (M1 and later)
#   zsh scripts/build-app.sh x64            Intel Macs
#   BLIP_NO_DOWNLOADS=1 …                   skip ffmpeg and cloudflared (a quick test build)
#   ffmpeg is built from ffmpeg.org's source once per Mac type (scripts/build-ffmpeg.sh, ~10 min) and cached.
#   BLIP_SIGN="Developer ID Application: …" sign for release (with BLIP_NOTARY_PROFILE, also notarize)
#
# Needs, on the Mac that builds it: Apple's command line tools (swiftc), and a universal Node 22+ (the
# nodejs.org installer) in /usr/local/bin, or BLIP_NODE pointing at one with the right architecture.
set -euo pipefail
cd "${0:A:h}/.."
DIR="$PWD"
ARCH="${1:-$(uname -m | sed 's/x86_64/x64/')}"
case "$ARCH" in
  arm64) SWARCH=arm64; LIPO=arm64; CF=arm64; FF=arm64 ;;
  x64)   SWARCH=x86_64; LIPO=x86_64; CF=amd64; FF=amd64 ;;
  *) echo "Usage: build-app.sh arm64|x64"; exit 1 ;;
esac
VERSION="$(node -p 'require("./package.json").version')"
OUT="$DIR/dist-mac/$ARCH"
CACHE="$DIR/dist-mac/cache"
APP="$OUT/Blip.app"
RES="$APP/Contents/Resources"
A="$RES/app"
say() { print -r -- "▸ $*"; }

rm -rf "$OUT" && mkdir -p "$APP/Contents/MacOS" "$A/bin" "$APP/Contents/Library/LaunchAgents" "$CACHE"

say "Compiling Blip's server…"
npm run build --silent

say "The app window and the native helpers ($ARCH)…"
swiftc -O -swift-version 5 -target "$SWARCH-apple-macos13" mac-app/main.swift -o "$APP/Contents/MacOS/Blip" \
  -framework Cocoa -framework WebKit -framework UserNotifications -framework ServiceManagement
swiftc -O -target "$SWARCH-apple-macos13" mac-app/input.swift -o "$A/bin/blip-input"
swiftc -O -target "$SWARCH-apple-macos13" mac-app/macdata.swift -o "$A/bin/blip-macdata"

say "Blip's code…"
cp -R dist web skills-library "$A/"
cp package.json package-lock.json .env.example LICENSE "$A/"

say "Packages for $ARCH (Claude's engine included)…"
(cd "$A" && npm ci --omit=dev --omit=peer --cpu="$ARCH" --os=darwin --no-fund --no-audit --loglevel=error)
# only this Mac type's engine; the others are hundreds of MB each
for p in "$A"/node_modules/@anthropic-ai/claude-agent-sdk-*(N); do [[ "$p" == *"-darwin-$ARCH" ]] || rm -rf "$p"; done
[[ -d "$A/node_modules/@anthropic-ai/claude-agent-sdk-darwin-$ARCH" ]] || { echo "Claude's engine for $ARCH didn't install"; exit 1; }
rm -f "$A/package-lock.json"

say "Node.js…"
NODE_SRC="${BLIP_NODE:-/usr/local/bin/node}"
if lipo -archs "$NODE_SRC" | grep -qw "$LIPO"; then
  if [[ "$(lipo -archs "$NODE_SRC")" == "$LIPO" ]]; then cp "$NODE_SRC" "$A/bin/node"; else lipo -thin "$LIPO" "$NODE_SRC" -output "$A/bin/node"; fi
else echo "$NODE_SRC has no $LIPO build. Install Node from nodejs.org (universal), or set BLIP_NODE."; exit 1; fi

if [[ -z "${BLIP_NO_DOWNLOADS:-}" ]]; then
  say "cloudflared (Cloudflare's tunnel, for 'Use Blip anywhere')…"
  [[ -f "$CACHE/cloudflared-$CF.tgz" ]] || curl -fsSL -o "$CACHE/cloudflared-$CF.tgz" "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-$CF.tgz"
  tar -xzf "$CACHE/cloudflared-$CF.tgz" -C "$A/bin" cloudflared
  say "ffmpeg (screen view, remote control, voice), built from ffmpeg.org's source…"
  [[ -x "$CACHE/ffmpeg-$ARCH" ]] || zsh scripts/build-ffmpeg.sh "$ARCH"
  cp "$CACHE/ffmpeg-$ARCH" "$A/bin/ffmpeg"
else
  say "Skipping ffmpeg and cloudflared (BLIP_NO_DOWNLOADS)."
fi
chmod +x "$A"/bin/*

say "Info and the background service…"
sed -e '/<key>BlipHome<\/key>/d' -e "s#<string>1.0</string>#<string>$VERSION</string>#" mac-app/Info.plist > "$APP/Contents/Info.plist"
# Calendar, Reminders, Contacts and Mail are asked for in Blip's name, so the app must explain each one
/usr/libexec/PlistBuddy \
  -c "Add :NSCalendarsFullAccessUsageDescription string 'Blip reads your day and adds the events you ask for.'" \
  -c "Add :NSCalendarsUsageDescription string 'Blip reads your day and adds the events you ask for.'" \
  -c "Add :NSRemindersFullAccessUsageDescription string 'Blip reads and adds your reminders.'" \
  -c "Add :NSRemindersUsageDescription string 'Blip reads and adds your reminders.'" \
  -c "Add :NSContactsUsageDescription string 'Blip looks people up when you name them.'" \
  -c "Add :NSAppleEventsUsageDescription string 'Blip reads new mail in Mail for you.'" \
  -c "Add :NSScreenCaptureUsageDescription string 'Blip shows you the screen on your phone and sees what it works on.'" \
  "$APP/Contents/Info.plist"
cp mac-app/Blip.icns "$RES/Blip.icns"
cat > "$APP/Contents/Library/LaunchAgents/com.blip.app.agent.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.blip.app.agent</string>
  <key>BundleProgram</key><string>Contents/MacOS/Blip</string>
  <key>ProgramArguments</key><array><string>Contents/MacOS/Blip</string><string>--serve</string></array>
  <key>AssociatedBundleIdentifiers</key><array><string>com.blip.mac</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
EOF

say "Signing…"
if [[ -n "${BLIP_SIGN:-}" ]]; then
  ENT="$OUT/entitlements.plist"
  cat > "$ENT" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>com.apple.security.cs.allow-jit</key><true/>
  <key>com.apple.security.cs.allow-unsigned-executable-memory</key><true/>
  <key>com.apple.security.cs.disable-library-validation</key><true/>
  <key>com.apple.security.automation.apple-events</key><true/>
</dict></plist>
EOF
  # every program inside first (Node, Claude's engine, native modules, tools), then the app itself
  find "$A" -type f \( -perm -u+x -o -name "*.node" -o -name "*.dylib" \) -print0 | while IFS= read -r -d '' f; do
    file -b "$f" | grep -q Mach-O && codesign --force --options runtime --timestamp --entitlements "$ENT" --sign "$BLIP_SIGN" "$f"
  done
  codesign --force --options runtime --timestamp --entitlements "$ENT" --sign "$BLIP_SIGN" "$APP"
else
  codesign --force --deep --sign - "$APP"   # ad hoc: fine on this Mac, blocked by Gatekeeper when downloaded
fi

say "Disk image…"
DMG="$OUT/Blip-$ARCH.dmg"  # a fixed name, so the site can always link to the latest release
# The window people see: a background with an arrow, Blip on the left, Applications on the right. dmgbuild writes
# Finder's layout file directly (no Finder scripting, so no windows or permission prompts while building).
VENV="$CACHE/venv"
[[ -x "$VENV/bin/dmgbuild" ]] || { python3 -m venv "$VENV" && "$VENV/bin/pip" install -q dmgbuild; } || true
if [[ -x "$VENV/bin/dmgbuild" ]]; then
  tiffutil -cathidpicheck mac-app/dmg/background.png mac-app/dmg/background@2x.png -out "$OUT/background.tiff" 2>/dev/null
  rm -f "$DMG"
  "$VENV/bin/dmgbuild" -s mac-app/dmg/settings.py -D app="$APP" -D background="$OUT/background.tiff" "Blip" "$DMG" >/dev/null
  rm -f "$OUT/background.tiff"
else
  say "No dmgbuild: making a plain disk image (no background)."
  STAGE="$OUT/dmg"; mkdir -p "$STAGE"; ditto "$APP" "$STAGE/Blip.app"; ln -s /Applications "$STAGE/Applications"
  hdiutil create -quiet -volname "Blip" -srcfolder "$STAGE" -fs HFS+ -format ULFO -ov "$DMG"
  rm -rf "$STAGE"
fi
if [[ -n "${BLIP_SIGN:-}" ]]; then
  codesign --force --timestamp --sign "$BLIP_SIGN" "$DMG"
  if [[ -n "${BLIP_NOTARY_PROFILE:-}" ]]; then
    say "Notarizing with Apple (a few minutes)…"
    xcrun notarytool submit "$DMG" --keychain-profile "$BLIP_NOTARY_PROFILE" --wait
    xcrun stapler staple "$DMG"
  fi
fi
print -r -- "✅ $APP ($(du -sh "$APP" | cut -f1))"
print -r -- "✅ $DMG ($(du -sh "$DMG" | cut -f1))"
