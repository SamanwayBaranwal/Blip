// Pass 2 of the 3D film: render film3d.html frame by frame in Chrome (on the GPU) and put it together with the
// soundtrack. Needs the plates first (node plates.mjs) and the soundtrack (node audio.mjs).
//   node render3d.mjs --stills 0,30,90      a few frames as PNGs, to check the look
//   node render3d.mjs --video [--from 0 --to 900]
//   add --page story3d.html for the story cut (its soundtrack comes from audio-story.mjs)
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../package.json"));
const { chromium } = require("playwright");
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

// the page uses ES modules, so serve this folder over http
const types = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const file = path.join(here, decodeURIComponent(new URL(req.url, "http://x").pathname));
  if (!file.startsWith(here) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream", "cache-control": "max-age=3600" });
  fs.createReadStream(file).pipe(res);
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const PAGE = arg("--page", "film3d.html"), NAME = PAGE.replace(/\.html$/, "");
const CUTS = { film3d: ["soundtrack.wav", "blip-launch-3d-16x9.mp4"], story3d: ["soundtrack-story.wav", "blip-launch-story-16x9.mp4"] }[NAME];
const url = `http://127.0.0.1:${server.address().port}/${PAGE}?render`;

const browser = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"] });
const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 } })).newPage();
page.on("pageerror", (e) => console.log("page error:", e.message));
page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
await page.goto(url);
await page.waitForFunction(() => window.ready3d, null, { timeout: 60000 });
await page.evaluate(() => window.ready3d);
console.log("gpu:", await page.evaluate(() => { const g = document.createElement("canvas").getContext("webgl2"); const d = g.getExtension("WEBGL_debug_renderer_info"); return d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : "?"; }));
const stage = page.locator("#stage");
const SAMPLES = Number(arg("--samples", 5));
const draw = async (f, file) => { await page.evaluate(([n, s]) => window.seek3d(n, s), [f, SAMPLES]); await stage.screenshot({ path: file }); };

const out = path.join(here, "out");
if (process.argv.includes("--stills")) {
  fs.mkdirSync(path.join(out, `stills-${NAME}`), { recursive: true });
  for (const f of arg("--stills").split(",").map(Number)) {
    const t = Date.now();
    // run up to the frame so springs and caches settle the same way as in the video
    await draw(f, path.join(out, `stills-${NAME}`, `s${String(f).padStart(4, "0")}.png`));
    console.log(`still ${f} (${Date.now() - t} ms)`);
  }
} else if (process.argv.includes("--video")) {
  const dir = path.join(out, `frames-${NAME}`);
  const total = await page.evaluate(() => window.FRAMES || 900);
  fs.mkdirSync(dir, { recursive: true });
  const from = Number(arg("--from", 0)), to = Number(arg("--to", total)), t0 = Date.now();
  for (let f = from; f < to; f++) {
    await draw(f, path.join(dir, `f${String(f).padStart(4, "0")}.png`));
    if (f % 30 === 0) console.log(`frame ${f} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  }
  if (to >= total) {
    const mp4 = path.join(out, CUTS[1]);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-framerate", "30", "-i", path.join(dir, "f%04d.png"), "-i", path.join(out, CUTS[0]),
      "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-shortest", "-movflags", "+faststart", mp4]);
    console.log("wrote", mp4);
  }
}
await browser.close();
server.close();
