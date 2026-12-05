// Renders setup.html (the setup walkthrough video) to out/blip-setup.mp4.
//   node render-setup.mjs --stills 3,20,40      PNG stills at those seconds, to check the look
//   node render-setup.mjs --video [--workers 4]  the whole film, with its soundtrack
// Frames are drawn by seek() in Chrome and piped straight into ffmpeg (nothing big lands on disk). The soundtrack
// is synthesized here from the page's CUES (clicks, typing, check marks) over a soft music bed, so it's free to use.
import fs from "node:fs";
import path from "node:path";
import { spawn, execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../package.json"));
const { chromium } = require("playwright");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const URL_ = pathToFileURL(path.join(here, "setup.html")).href + "?render";
const FPS = 30;

async function openPage(browser) {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
  page.on("pageerror", (e) => console.log("page error:", e.message));
  await page.goto(URL_);
  await page.waitForFunction(() => window.ready, null, { timeout: 60000 });
  return page;
}
const shot = async (page, sec, type = "jpeg") => { await page.evaluate((s) => window.seek(s), sec); return page.screenshot({ type, quality: type === "jpeg" ? 94 : undefined, clip: { x: 0, y: 0, width: 1920, height: 1080 } }); };

const browser = await chromium.launch({ channel: "chrome" });
if (process.argv.includes("--stills")) {
  const page = await openPage(browser);
  const dir = path.join(out, "setup-stills"); fs.mkdirSync(dir, { recursive: true });
  for (const s of arg("--stills").split(",").map(Number)) fs.writeFileSync(path.join(dir, `t${String(s).padStart(5, "0")}.png`), await shot(page, s, "png"));
  console.log("stills in", dir, "· duration", await page.evaluate(() => window.DURATION));
} else if (process.argv.includes("--video")) {
  const probe = await openPage(browser);
  const { FRAMES, CUES, DURATION } = await probe.evaluate(() => ({ FRAMES: window.FRAMES, CUES: window.CUES, DURATION: window.DURATION }));
  await probe.close();
  console.log(`${FRAMES} frames, ${DURATION.toFixed(1)} s`);
  const SILENT = process.argv.includes("--silent"); // the voice and music are added later (ElevenLabs)
  if (!SILENT) writeSoundtrack(CUES, DURATION, path.join(out, "setup-sound.wav"));
  fs.writeFileSync(path.join(out, "setup-scenes.json"), JSON.stringify(await (async () => { const p = await openPage(browser); const r = await p.evaluate(() => window.SCENES); await p.close(); return r; })(), null, 1));
  const W = Number(arg("--workers", 4)), per = Math.ceil(FRAMES / W), t0 = Date.now();
  let doneFrames = 0;
  await Promise.all(Array.from({ length: W }, async (_, w) => {
    const from = w * per, to = Math.min(FRAMES, from + per);
    const page = await openPage(browser);
    const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
      "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-pix_fmt", "yuv420p", "-r", String(FPS), path.join(out, `setup-part${w}.mp4`)], { stdio: ["pipe", "inherit", "inherit"] });
    for (let f = from; f < to; f++) {
      const buf = await shot(page, f / FPS);
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
      if (++doneFrames % 300 === 0) console.log(`${doneFrames}/${FRAMES} frames (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
    }
    ff.stdin.end();
    await new Promise((r) => ff.on("close", r));
  }));
  const list = path.join(out, "setup-parts.txt");
  fs.writeFileSync(list, Array.from({ length: W }, (_, w) => `file 'setup-part${w}.mp4'`).join("\n"));
  const mp4 = path.join(out, "blip-setup.mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list,
    ...(SILENT ? ["-c:v", "copy"] : ["-i", path.join(out, "setup-sound.wav"), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest"]), "-movflags", "+faststart", mp4]);
  for (let w = 0; w < W; w++) fs.rmSync(path.join(out, `setup-part${w}.mp4`));
  fs.rmSync(list);
  console.log("wrote", mp4, `in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
}
await browser.close();

// ------------------------------------------------------------ soundtrack
function writeSoundtrack(cues, len, file) {
  const SR = 48000, N = Math.ceil(SR * (len + 0.5));
  const L = new Float32Array(N), R = new Float32Array(N);
  let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  const sin = (f, t) => Math.sin(2 * Math.PI * f * t);
  const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
  const add = (t0, dur, gain, pan, fn) => {
    const a = Math.floor(t0 * SR), n = Math.floor(dur * SR);
    for (let i = 0; i < n && a + i < N; i++) { if (a + i < 0) continue; const v = fn(i / SR, i / n) * gain; L[a + i] += v * (1 - Math.max(0, pan)); R[a + i] += v * (1 + Math.min(0, pan)); }
  };
  // music: a calm 84 BPM loop, Fmaj7 · Am7 · Dm9 · Bbmaj7, soft pad + electric-piano arpeggio + round bass
  const BEAT = 60 / 84, BAR = BEAT * 4;
  const CH = [[174.61, 220, 261.63, 329.63], [220, 261.63, 329.63, 392], [146.83, 220, 261.63, 329.63], [116.54, 233.08, 293.66, 349.23]];
  const fade = (t) => Math.min(1, t / 2.5, Math.max(0, (len - t) / 3));
  for (let bar = 0, t = 0; t < len; bar++, t += BAR) {
    const ch = CH[bar % 4];
    for (const f of ch) for (const det of [-0.6, 0.6]) add(t, BAR + 0.6, 0.016 * fade(t), det > 0 ? 0.3 : -0.3, (s) => sin(f * 2 + det, s) * Math.min(1, s / 0.8, (BAR + 0.6 - s) / 0.6));
    add(t, BAR, 0.11 * fade(t), 0, (s) => (sin(ch[0] / 2, s) + 0.3 * sin(ch[0], s)) * env(s, 0.02, 1.4));
    add(t + BEAT * 2, BAR / 2, 0.07 * fade(t), 0, (s) => (sin(ch[0] / 2, s) + 0.3 * sin(ch[0], s)) * env(s, 0.02, 0.9));
    const arp = [ch[1] * 2, ch[2] * 2, ch[3] * 2, ch[2] * 2, ch[1] * 4, ch[3] * 2, ch[2] * 2, ch[3] * 2];
    arp.forEach((f, k) => add(t + k * BEAT / 2, 1.2, 0.03 * fade(t), k % 2 ? 0.35 : -0.35, (s) => (sin(f, s) + 0.35 * sin(f * 2.01, s) * Math.exp(-s * 6)) * env(s, 0.004, 0.32)));
    // a soft shaker on the off-beats
    for (let k = 0; k < 8; k++) if (k % 2) { let lp = 0; add(t + k * BEAT / 2, 0.08, 0.018 * fade(t), 0.2, (s) => { const n = rnd(); lp += (n - lp) * 0.5; return (n - lp) * env(s, 0.003, 0.02); }); }
  }
  // UI sounds
  for (const c of cues) {
    if (c.k === "click") add(c.t, 0.06, 0.28, 0, (s) => (rnd() * 0.5 + sin(2600, s) * 0.5) * env(s, 0.0005, 0.008));
    else if (c.k === "tap") add(c.t, 0.08, 0.22, 0, (s) => sin(900 - s * 3000, s) * env(s, 0.001, 0.018));
    else if (c.k === "key") add(c.t, 0.07, 0.24, 0, (s) => (rnd() * 0.6 + sin(1700, s) * 0.4) * env(s, 0.0005, 0.012));
    else if (c.k === "type") for (let t = c.t; t < c.t + c.d; t += 0.07 + Math.abs(rnd()) * 0.07) add(t, 0.04, 0.1 + Math.abs(rnd()) * 0.05, rnd() * 0.3, (s) => (rnd() * 0.7 + sin(2100, s) * 0.3) * env(s, 0.0004, 0.007));
    else if (c.k === "tick") { add(c.t, 0.5, 0.06, 0.1, (s) => sin(1318.5, s) * env(s, 0.003, 0.12)); add(c.t + 0.06, 0.5, 0.05, -0.1, (s) => sin(1975.5, s) * env(s, 0.003, 0.14)); }
    else if (c.k === "scene" && c.t > 0) { let lp = 0; add(c.t - 0.25, 0.5, 0.05, 0, (s, u) => { const n = rnd(); lp += (n - lp) * 0.08; return lp * Math.sin(Math.PI * u); }); }
  }
  let peak = 0; for (let i = 0; i < N; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  const k = 0.89 / (peak || 1);
  const buf = Buffer.alloc(44 + N * 4);
  buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVEfmt ", 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
  for (let i = 0; i < N; i++) { buf.writeInt16LE(Math.round(clamp1(L[i] * k) * 32767), 44 + i * 4); buf.writeInt16LE(Math.round(clamp1(R[i] * k) * 32767), 46 + i * 4); }
  fs.writeFileSync(file, buf);
  console.log("soundtrack", file);
}
function clamp1(x) { return Math.max(-1, Math.min(1, x)); }
