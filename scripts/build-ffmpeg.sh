#!/bin/zsh
# Builds the ffmpeg that ships inside Blip.app, from ffmpeg.org's official source, for one Mac type.
# Only what Blip uses, and only Apple's own system libraries, so it runs on any Mac with nothing installed:
# screen capture (avfoundation), hardware H.264 (videotoolbox) for remote view, JPEG for the live view,
# MP4/WebM for replays, and audio for voice (Opus, AAC, WAV, AIFF).
#   zsh scripts/build-ffmpeg.sh arm64|x64      → dist-mac/cache/ffmpeg-<arch>
set -euo pipefail
cd "${0:A:h}/.."
ARCH="${1:?arm64 or x64}"
VER=7.1.1
SHA=733984395e0dbbe5c046abda2dc49a5544e7e0e1e2366bba849222ae9e3a03b1
CACHE="$PWD/dist-mac/cache"
SRC="$CACHE/ffmpeg-src.tar.xz"
mkdir -p "$CACHE"
[[ -f "$SRC" ]] || curl -fsSL -o "$SRC" "https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz"
[[ "$(shasum -a 256 "$SRC" | cut -d' ' -f1)" == "$SHA" ]] || { echo "ffmpeg source checksum mismatch"; exit 1; }
WORK="$CACHE/ffmpeg-build-$ARCH"
rm -rf "$WORK" && mkdir -p "$WORK" && tar -xf "$SRC" -C "$WORK" --strip-components 1
cd "$WORK"
case "$ARCH" in
  arm64) CROSS=(--arch=arm64 --cc="clang -arch arm64 -mmacosx-version-min=13.0") ;;
  x64)   CROSS=(--arch=x86_64 --enable-cross-compile --target-os=darwin --cc="clang -arch x86_64 -mmacosx-version-min=13.0" --disable-x86asm) ;;
  *) echo "arm64 or x64"; exit 1 ;;
esac
# --disable-autodetect: never pick up Homebrew libraries; turn on only Apple's frameworks and system libs
PKG_CONFIG_PATH= ./configure "${CROSS[@]}" \
  --disable-autodetect --disable-debug --disable-doc --disable-ffplay --disable-ffprobe --disable-network \
  --enable-avfoundation --enable-videotoolbox --enable-audiotoolbox --enable-coreimage --enable-appkit \
  --enable-zlib --enable-bzlib --disable-iconv \
  --extra-ldflags="-mmacosx-version-min=13.0" >/dev/null
make -j"$(sysctl -n hw.ncpu)" ffmpeg >/dev/null
cp ffmpeg "$CACHE/ffmpeg-$ARCH"
cd .. && rm -rf "$WORK"
echo "✅ $CACHE/ffmpeg-$ARCH"
