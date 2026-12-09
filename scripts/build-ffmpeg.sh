#!/bin/zsh
# Builds the ffmpeg that ships inside Blip.app, from ffmpeg.org's official source, for one Mac type.
# Only what Blip uses, and only Apple's own system libraries, so it runs on any Mac with nothing installed:
# screen capture (avfoundation), hardware H.264 (videotoolbox) for remote view, JPEG for the live view,
# MP4/WebM for replays, and audio for voice (Opus, AAC, WAV, AIFF).
#   zsh scripts/build-ffmpeg.sh arm64|x64      → dist-mac/cache/ffmpeg-<arch>
# The Windows build is cross-compiled on this Mac with mingw-w64 (Homebrew, build-time only), from the same source:
#   zsh scripts/build-ffmpeg.sh win-x64        → dist-mac/cache/ffmpeg-win-x64.exe
set -euo pipefail
cd "${0:A:h}/.."
ARCH="${1:?arm64, x64 or win-x64}"
VER=7.1.1
SHA=733984395e0dbbe5c046abda2dc49a5544e7e0e1e2366bba849222ae9e3a03b1
CACHE="$PWD/dist-mac/cache"
SRC="$CACHE/ffmpeg-src.tar.xz"
mkdir -p "$CACHE"
[[ -f "$SRC" ]] || curl -fsSL -o "$SRC" "https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz"
[[ "$(shasum -a 256 "$SRC" | cut -d' ' -f1)" == "$SHA" ]] || { echo "ffmpeg source checksum mismatch"; exit 1; }

if [[ "$ARCH" == win-x64 ]]; then
  # Windows x64: one self-contained ffmpeg.exe that imports only DLLs that ship with Windows 10/11.
  # gdigrab (+ ddagrab) for screen capture, Media Foundation (h264_mf) for H.264, the rest as on the Mac.
  # Only extra source: zlib from zlib.net (sha256-pinned), built static, because PNG needs it and mingw has none.
  T=x86_64-w64-mingw32
  for tool in "$T-gcc:mingw-w64" "nasm:nasm"; do
    command -v "${tool%%:*}" >/dev/null || brew install "${tool##*:}"
  done
  ZVER=1.3.1
  ZSHA=9a93b2b7dfdac77ceba5a558a580e74667dd6fede4585b91eefb60f03b72df23
  ZSRC="$CACHE/zlib-$ZVER.tar.gz"
  [[ -f "$ZSRC" ]] || curl -fsSL -o "$ZSRC" "https://zlib.net/fossils/zlib-$ZVER.tar.gz"
  [[ "$(shasum -a 256 "$ZSRC" | cut -d' ' -f1)" == "$ZSHA" ]] || { echo "zlib source checksum mismatch"; exit 1; }
  WORK="$CACHE/ffmpeg-build-$ARCH"
  rm -rf "$WORK" && mkdir -p "$WORK/ffmpeg" "$WORK/zlib-src" "$WORK/deps/include" "$WORK/deps/lib"
  tar -xf "$SRC" -C "$WORK/ffmpeg" --strip-components 1
  tar -xzf "$ZSRC" -C "$WORK/zlib-src" --strip-components 1
  make -C "$WORK/zlib-src" -f win32/Makefile.gcc PREFIX="$T-" CFLAGS="-O2 -Wall" libz.a >/dev/null
  cp "$WORK/zlib-src/libz.a" "$WORK/deps/lib/" && cp "$WORK/zlib-src"/{zlib.h,zconf.h} "$WORK/deps/include/"
  cd "$WORK/ffmpeg"
  # --disable-autodetect also drops threads and the Windows APIs, so they are turned on by name.
  # vfwcap (old webcam capture) is off: Blip doesn't use it and it would import avicap32.dll.
  # zlib paths are relative: configure can't take the space in "AI Agent". -static links libgcc and winpthread into the exe (no libwinpthread-1.dll / libgcc_s next to it).
  ./configure --target-os=mingw32 --arch=x86_64 --enable-cross-compile --cross-prefix="$T-" --pkg-config=false \
    --disable-autodetect --disable-debug --disable-doc --disable-ffplay --disable-ffprobe --disable-network \
    --enable-w32threads --enable-mediafoundation --enable-d3d11va --enable-zlib --disable-bzlib --disable-iconv \
    --disable-indev=vfwcap \
    --extra-cflags="-I../deps/include" --extra-ldflags="-static -L../deps/lib" >/dev/null
  # Fail loudly if anything Blip relies on is missing.
  for c in gdigrab_indev ddagrab_filter h264_mf_encoder mjpeg_encoder png_encoder image2_muxer mp4_muxer mov_muxer \
           matroska_demuxer webm_muxer vp8_decoder vp9_decoder h264_decoder opus_encoder opus_decoder aac_encoder \
           aac_decoder mp3_decoder pcm_s16le_decoder ogg_demuxer mov_demuxer wav_demuxer mp3_demuxer \
           scale_filter fps_filter format_filter setpts_filter concat_filter silenceremove_filter testsrc2_filter; do
    grep -q "^#define CONFIG_${(U)c} 1" config_components.h || { echo "ffmpeg is missing $c"; exit 1; }
  done
  make -j"$(sysctl -n hw.ncpu)" ffmpeg.exe >/dev/null
  # Only Windows' own DLLs may be imported.
  ALLOWED='^(kernel32|user32|gdi32|advapi32|ole32|oleaut32|shell32|shlwapi|bcrypt|mfplat|mf|mfreadwrite|secur32|ws2_32|psapi|ucrtbase|msvcrt|api-ms-win-[a-z0-9-]+)\.dll$'
  BAD=$("$T-objdump" -p ffmpeg.exe | awk '/DLL Name:/ {print tolower($3)}' | grep -Ev "$ALLOWED" || true)
  [[ -z "$BAD" ]] || { echo "ffmpeg.exe needs non-system DLLs: $BAD"; exit 1; }
  cp ffmpeg.exe "$CACHE/ffmpeg-$ARCH.exe"
  cd "$CACHE" && rm -rf "$WORK"
  echo "✅ $CACHE/ffmpeg-$ARCH.exe"
  exit 0
fi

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
