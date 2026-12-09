import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./config.js";
import { exe, IS_WIN } from "./platform.js";
export { IN_APP_BUNDLE } from "./config.js";

// Where Blip finds its command-line tools (ffmpeg, cloudflared, whisper-cli, cliclick, tailscale…).
// Blip.app ships its own copies in <app>/bin, so a Mac with nothing installed works; a source install
// (./blip.sh setup) uses Homebrew's. The app's own folder always wins. On Windows: the installer's bin, then PATH.
export const BUNDLED_BIN = path.join(ROOT, "bin");
const DIRS = () =>
  IS_WIN
    ? [BUNDLED_BIN, ...(process.env.PATH ?? process.env.Path ?? "").split(";").filter(Boolean)]
    : [BUNDLED_BIN, "/opt/homebrew/bin", "/usr/local/bin", ...(process.env.PATH ?? "").split(":").filter(Boolean), "/usr/bin"];

/** The full path of a tool, or undefined if it isn't installed anywhere Blip looks. */
export function findBin(name: string): string | undefined {
  for (const dir of DIRS()) {
    const file = path.join(dir, exe(name));
    if (fs.existsSync(file)) return file;
  }
  return undefined;
}

// Blip's own ffmpeg is built with the system's frameworks only (Apple's on a Mac, Media Foundation on Windows):
// no libx264 or libopus. These pick what's there.
const encoderLists = new Map<string, string>();
export function ffmpegHas(ff: string, encoder: string): boolean {
  let list = encoderLists.get(ff);
  if (list === undefined) {
    try { list = execFileSync(ff, ["-hide_banner", "-encoders"], { encoding: "utf8", timeout: 15_000 }); } catch { list = ""; }
    encoderLists.set(ff, list);
  }
  return new RegExp(`\\s${encoder}\\s`).test(list);
}
/** H.264 for saved videos (replays, teach-by-demo): x264 when installed, else the system's own encoder. */
export const h264Args = (ff: string, kbps: number) =>
  ffmpegHas(ff, "libx264")
    ? ["-c:v", "libx264", "-preset", "veryfast", "-crf", kbps > 2000 ? "30" : "31"]
    : IS_WIN
      ? ["-c:v", "h264_mf", "-b:v", `${kbps}k`] // Windows' Media Foundation encoder (hardware when there is one)
      : ["-c:v", "h264_videotoolbox", "-allow_sw", "1", "-b:v", `${kbps}k`];
/** Opus audio (voice replies): libopus when installed, else ffmpeg's own encoder (48 kHz only). */
export const opusArgs = (ff: string, kbps = 32) =>
  ffmpegHas(ff, "libopus") ? ["-c:a", "libopus", "-b:a", `${kbps}k`] : ["-c:a", "opus", "-strict", "-2", "-ar", "48000", "-b:a", `${kbps}k`];
