import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { findBin, opusArgs } from "./bins.js";
import { config } from "./config.js";
import { IS_WIN, powershell } from "./platform.js";

// Voice in (Whisper, fully on this Mac) and voice out (macOS "say"), both via ffmpeg.
const run = promisify(execFile);
// Blip.app's own tools first, then Homebrew's (/opt/homebrew on Apple Silicon, /usr/local on Intel) and PATH.
const bin = findBin;

function need(name: string, pkg: string): string {
  const found = bin(name);
  if (!found) throw new Error(IS_WIN ? `Voice needs ${pkg}, which isn't on this PC.` : `Voice needs ${pkg}, which isn't installed on the Mac running Blip. In Terminal there, run: brew install ${pkg}`);
  return found;
}
const tmpDir = path.join(config.dataDir, "voice");

/** For the Mac access check: what voice messages still need, if anything. */
export function voiceMissing(): string | undefined {
  if (IS_WIN) return bin("ffmpeg") && bin("whisper-cli") && fs.existsSync(config.whisperModel) ? undefined : "Voice messages aren't available on Windows yet.";
  if (!bin("ffmpeg")) return "brew install ffmpeg";
  if (!bin("whisper-cli")) return "HOMEBREW_NO_AUTO_UPDATE=1 brew install whisper.cpp";
  if (!fs.existsSync(config.whisperModel)) return "./blip.sh setup (downloads the speech model)";
  return undefined;
}

export async function transcribe(audioFile: string): Promise<string> {
  if (!fs.existsSync(config.whisperModel)) throw new Error("The speech model is missing. On the Mac running Blip, run: ./blip.sh setup");
  const ffmpeg = need("ffmpeg", "ffmpeg");
  const whisper = need("whisper-cli", "whisper.cpp");
  fs.mkdirSync(tmpDir, { recursive: true });
  const base = path.join(tmpDir, `in-${Date.now()}`);
  try {
    // Long pauses are trimmed first (less audio to listen to), then Whisper decodes greedily on more threads:
    // the same words, noticeably faster, most of all on Intel Macs without GPU acceleration.
    await run(ffmpeg, [
      "-y", "-loglevel", "error", "-i", audioFile,
      "-af", "silenceremove=start_periods=1:start_threshold=-50dB:stop_periods=-1:stop_duration=1:stop_threshold=-50dB",
      "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", `${base}.wav`,
    ]);
    const threads = String(Math.max(2, Math.min(8, os.cpus().length)));
    await run(whisper, ["-m", config.whisperModel, "-f", `${base}.wav`, "-l", "auto", "-nt", "-t", threads, "-bs", "1", "-bo", "1", "-otxt", "-of", base], { timeout: 300_000 });
    return fs.readFileSync(`${base}.txt`, "utf8").trim();
  } finally {
    for (const ext of [".wav", ".txt"]) fs.rmSync(base + ext, { force: true });
  }
}

/** The most natural English voice installed on this Mac (Premium or Enhanced ones sound far less robotic). */
let voicePick: Promise<string | undefined> | undefined;
function bestVoice() {
  voicePick ??= run("/usr/bin/say", ["-v", "?"])
    .then(({ stdout }) => {
      const voices = stdout.split("\n").map((l) => /^(.+?)\s{2,}(\w\w_\w\w)/.exec(l)).filter((m): m is RegExpExecArray => !!m).map((m) => ({ name: m[1]!.trim(), lang: m[2]! }));
      const english = voices.filter((v) => v.lang.startsWith("en_"));
      return (english.find((v) => /premium/i.test(v.name)) ?? english.find((v) => /enhanced/i.test(v.name)))?.name;
    })
    .catch(() => undefined);
  return voicePick;
}

/** Returns an .ogg (Opus) file Telegram plays as a voice message. */
export async function speak(text: string): Promise<string> {
  fs.mkdirSync(tmpDir, { recursive: true });
  const base = path.join(tmpDir, `out-${Date.now()}`);
  const clean = text.replace(/[•*_#`]/g, "").slice(0, 2500);
  const raw = `${base}.${IS_WIN ? "wav" : "aiff"}`;
  if (IS_WIN) {
    // Windows' own speech voices (SAPI); the text goes in as base64, so any language survives the console
    await powershell(
      "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile($env:BLIP_OUT); " +
        "$s.Speak([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))); $s.Dispose()",
      { env: { BLIP_OUT: raw }, input: Buffer.from(clean).toString("base64"), timeout: 120_000 },
    );
  } else {
    const voice = await bestVoice();
    await run("/usr/bin/say", [...(voice ? ["-v", voice] : []), "-o", raw, clean], { timeout: 120_000 });
  }
  const ff = need("ffmpeg", "ffmpeg");
  await run(ff, ["-y", "-loglevel", "error", "-i", raw, ...opusArgs(ff), `${base}.ogg`]);
  fs.rmSync(raw, { force: true });
  return `${base}.ogg`;
}
