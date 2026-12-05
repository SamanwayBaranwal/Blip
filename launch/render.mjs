// Renders launch/film.html to PNG frames, then (with --video) to an MP4 with the soundtrack.
//   node launch/render.mjs --stills 0,90,200,330,420,560,620,720,860   (check shots)
//   node launch/render.mjs --video                                     (all 900 frames + mp4)
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../package.json"));
const { chromium } = require("playwright");
const out = path.join(here, "out");
fs.mkdirSync(out, { recursive: true });
const args = process.argv.slice(2);
const stills = args.includes("--stills") ? args[args.indexOf("--stills") + 1].split(",").map(Number) : null;

const browser = await chromium.launch({ channel: "chrome" });
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 })).newPage();
page.on("pageerror", (e) => console.log("page error:", e.message));
await page.goto("file://" + path.join(here, "film.html") + "?render");
await page.evaluate(() => window.ready);
const stage = page.locator("#stage");

if (stills) {
  // Frames depend on the ones before them (the chat scroll eases), so play up to each still in order.
  let f = 0;
  for (const target of stills.sort((a, b) => a - b)) {
    for (; f <= target; f++) await page.evaluate((n) => window.seek(n), f);
    await stage.screenshot({ path: path.join(out, `still-${String(target).padStart(3, "0")}.png`) });
  }
  console.log("stills:", stills.join(", "));
} else {
  const dir = path.join(out, "frames");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir);
  const t0 = Date.now();
  for (let f = 0; f < 900; f++) {
    await page.evaluate((n) => window.seek(n), f);
    await stage.screenshot({ path: path.join(dir, `f${String(f).padStart(4, "0")}.png`) });
    if (f % 150 === 0) console.log(`frame ${f} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  if (args.includes("--video")) {
    execFileSync(process.execPath, [path.join(here, "audio.mjs")], { stdio: "inherit" });
    const mp4 = path.join(out, "blip-launch-16x9.mp4");
    execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-framerate", "30", "-i", path.join(dir, "f%04d.png"), "-i", path.join(out, "soundtrack.wav"),
      "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-profile:v", "high", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-shortest", "-movflags", "+faststart", mp4], { stdio: "inherit" });
    console.log("video:", mp4);
  }
}
await browser.close();
