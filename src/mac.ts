import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { findBin } from "./bins.js";
import { config } from "./config.js";
import { sendInput, typeLine } from "./inputhelper.js";
import { IS_WIN, powershell } from "./platform.js";
import { screenPoints as cachedScreenPoints } from "./screen.js";

// Native computer control ("computer use"). Mac: screencapture + cliclick. Windows: ffmpeg's gdigrab for the
// screenshot and the blip-input helper for the mouse and keyboard. Coordinates the model sees are pixels in the
// downscaled screenshot; we convert them to screen points (Mac) or to 0..1 of the screen (Windows) to click.
const run = promisify(execFile);
const CLICLICK = findBin("cliclick") ?? "cliclick";
const SHOT_MAX = 1280;
let scale = 1;

// Screen size in points, cached for a minute (asking macOS on every frame made the live view slow).
const screenPoints = cachedScreenPoints;
// Windows: the size of the last screenshot the model saw, to turn its pixel coordinates into 0..1.
let shotSize = { width: 1, height: 1 };

/** Width and height from a JPEG's header (its first SOFn marker). */
export function jpegSize(data: Buffer): { width: number; height: number } {
  for (let o = 2; o + 9 < data.length; ) {
    if (data[o] !== 0xff) break;
    const marker = data[o + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: data.readUInt16BE(o + 5), width: data.readUInt16BE(o + 7) };
    }
    o += 2 + data.readUInt16BE(o + 2);
  }
  throw new Error("Couldn't read the screenshot.");
}

/** Windows: one frame of the whole desktop with ffmpeg, as PNG (full size) or JPEG (at most SHOT_MAX wide). */
async function winCapture(file: string, opts: { jpeg?: { quality: number } } = {}) {
  const ff = findBin("ffmpeg");
  if (!ff) throw new Error("ffmpeg.exe is missing. Reinstall Blip.");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const encode = opts.jpeg ? ["-vf", `scale='min(${SHOT_MAX},iw)':-2`, "-q:v", String(opts.jpeg.quality)] : [];
  await run(ff, ["-hide_banner", "-loglevel", "error", "-f", "gdigrab", "-draw_mouse", "1", "-i", "desktop", "-frames:v", "1", ...encode, "-y", file], { timeout: 20_000 });
  if (!fs.existsSync(file)) throw new Error("Windows didn't let Blip take a screenshot.");
}

async function capture(file: string, args: string[]) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    await run("/usr/sbin/screencapture", ["-x", ...args, file]);
  } catch {
    // fall through to the check below
  }
  if (!fs.existsSync(file)) {
    throw new Error("macOS blocked the screenshot. Turn on 'node' under System Settings → Privacy & Security → Screen & System Audio Recording, then run: ~/Blip/blip.sh restart");
  }
}

/** Full-resolution PNG for sending to the phone. */
export async function screenshotForPhone(): Promise<string> {
  const target = path.join(config.workspace, "screenshots", `${IS_WIN ? "pc" : "mac"}-${Date.now()}.png`);
  if (IS_WIN) {
    await winCapture(target);
    return target;
  }
  await capture(target, []);
  return target;
}

/** Downscaled JPEG for the model, plus the coordinate system it should use. */
export async function screenshotForModel(): Promise<{ file: string; width: number; height: number }> {
  const file = path.join(config.workspace, "screenshots", `view-${Date.now()}.jpg`);
  if (IS_WIN) {
    await winCapture(file, { jpeg: { quality: 4 } });
    shotSize = jpegSize(fs.readFileSync(file));
    return { file, ...shotSize };
  }
  await capture(file, ["-t", "jpg"]);
  await run("/usr/bin/sips", ["-Z", String(SHOT_MAX), file]);
  const { stdout } = await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", file]);
  const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
  const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
  scale = (await screenPoints()).width / width;
  return { file, width, height };
}

// Live view for the app's Computer panel: an in-memory JPEG, cached briefly so several viewers share a capture.
let lastView: { at: number; data: Buffer; width: number; height: number } | undefined;
let capturing: Promise<{ data: Buffer; width: number; height: number }> | undefined;

export async function liveView(): Promise<{ data: Buffer; width: number; height: number }> {
  if (lastView && Date.now() - lastView.at < 700) return lastView;
  capturing ??= (async () => {
    const file = path.join(config.dataDir, "live-view.jpg");
    try {
      if (IS_WIN) {
        await winCapture(file, { jpeg: { quality: 7 } });
        const data = fs.readFileSync(file);
        shotSize = jpegSize(data);
        lastView = { at: Date.now(), data, ...shotSize };
        return lastView;
      }
      await capture(file, ["-t", "jpg"]);
      await run("/usr/bin/sips", ["-Z", String(SHOT_MAX), "-s", "formatOptions", "70", file]);
      const { stdout } = await run("/usr/bin/sips", ["-g", "pixelWidth", "-g", "pixelHeight", file]);
      const width = Number(/pixelWidth: (\d+)/.exec(stdout)?.[1]);
      const height = Number(/pixelHeight: (\d+)/.exec(stdout)?.[1]);
      scale = (await screenPoints()).width / width;
      lastView = { at: Date.now(), data: fs.readFileSync(file), width, height };
      return lastView;
    } finally {
      fs.rmSync(file, { force: true });
      capturing = undefined;
    }
  })();
  return capturing;
}

const point = (x: number, y: number) => `${Math.round(x * scale)},${Math.round(y * scale)}`;
/** Windows: screenshot pixels → 0..1 of the screen. */
const normal = (x: number, y: number) =>
  `${Math.min(1, Math.max(0, x / Math.max(1, shotSize.width - 1))).toFixed(5)} ${Math.min(1, Math.max(0, y / Math.max(1, shotSize.height - 1))).toFixed(5)}`;
function helper(line: string) {
  if (!sendInput(line)) throw new Error("blip-input.exe is missing. Reinstall Blip.");
}

export async function click(x: number, y: number, kind: "left" | "right" | "double") {
  if (process.env.BLIP_INPUT_DRYRUN) return void console.log("[input] click", kind, x, y);
  if (IS_WIN) return helper(kind === "double" ? `c l 2 ${normal(x, y)}` : kind === "right" ? `c r 1 ${normal(x, y)}` : `c l 1 ${normal(x, y)}`);
  const verb = kind === "double" ? "dc" : kind === "right" ? "rc" : "c";
  await run(CLICLICK, ["-e", "40", `${verb}:${point(x, y)}`]);
}

export async function typeText(text: string) {
  if (process.env.BLIP_INPUT_DRYRUN) return void console.log("[input] type", JSON.stringify(text));
  if (IS_WIN) return helper(typeLine(text)); // any language: the helper types Unicode directly, no clipboard
  // cliclick types ASCII reliably; for anything else paste via the clipboard.
  if (/^[\x20-\x7E]*$/.test(text)) {
    await run(CLICLICK, ["-e", "10", `t:${text}`]);
  } else {
    // pbcopy needs a UTF-8 locale or "é", "’" and emoji come out garbled. The old clipboard is put back after,
    // so typed text (which may be private) isn't left on it.
    const env = { ...process.env, LANG: "en_US.UTF-8", LC_ALL: "en_US.UTF-8" };
    const previous = await run("/usr/bin/pbpaste", [], { env }).then((r) => r.stdout, () => undefined);
    await run("/bin/sh", ["-c", 'printf %s "$1" | pbcopy', "sh", text], { env });
    await pressKeys("cmd+v");
    setTimeout(() => {
      void run("/bin/sh", ["-c", 'printf %s "$1" | pbcopy', "sh", previous ?? ""], { env }).catch(() => {});
    }, 600);
  }
}

const MODIFIERS = new Set(["cmd", "ctrl", "alt", "shift", "fn"]);
const ALIASES: Record<string, string> = { command: "cmd", control: "ctrl", option: "alt", opt: "alt", enter: "return", escape: "esc", backspace: "delete" };

/** "cmd+space", "return", "cmd+shift+4", "arrow-down" */
export async function pressKeys(combo: string) {
  if (process.env.BLIP_INPUT_DRYRUN) return void console.log("[input] key", combo);
  if (IS_WIN) return helper(`k ${combo.replace(/\s+/g, "").slice(0, 60)}`); // cmd means Ctrl there
  const parts = combo.toLowerCase().split("+").map((p) => ALIASES[p.trim()] ?? p.trim()).filter(Boolean);
  const mods = parts.filter((p) => MODIFIERS.has(p));
  const key = parts.find((p) => !MODIFIERS.has(p));
  const args: string[] = [];
  if (mods.length) args.push(`kd:${mods.join(",")}`);
  if (key) args.push(key.length === 1 ? `t:${key}` : `kp:${key}`);
  if (mods.length) args.push(`ku:${mods.join(",")}`);
  await run(CLICLICK, ["-e", "40", ...args]);
}

export async function scroll(direction: "up" | "down", pages: number) {
  if (IS_WIN) {
    for (let i = 0; i < Math.min(Math.max(pages, 1), 10); i++) helper(`k ${direction === "down" ? "page-down" : "page-up"}`);
    return;
  }
  const key = direction === "down" ? "kp:page-down" : "kp:page-up";
  await run(CLICLICK, ["-e", "120", ...Array(Math.min(Math.max(pages, 1), 10)).fill(key)]);
}

export async function openApp(app: string) {
  // Windows: Start-Process finds apps by name the way the Run box does ("notepad", "excel", "ms-settings:").
  if (IS_WIN) return void (await powershell("Start-Process -FilePath $env:BLIP_APP", { env: { BLIP_APP: app } }));
  await run("/usr/bin/open", ["-a", app]);
}
