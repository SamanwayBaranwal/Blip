// Pass 1 of the 3D film: capture Blip's real UI from film.html as high-resolution "screen plates" that the 3D
// scene (film3d.html) puts on the phone and the Mac display, plus the pieces that pop out of the glass in 3D.
//   node launch/plates.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../package.json"));
const { chromium } = require("playwright");
const out = path.join(here, "out", "plates");
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: "chrome" });
async function open(dsf) {
  const page = await (await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: dsf })).newPage();
  page.on("pageerror", (e) => console.log("page error:", e.message));
  await page.goto("file://" + path.join(here, "film.html") + "?render");
  await page.evaluate(() => window.ready);
  // UI only: no camera, no captions, no wipe
  await page.addStyleTag({ content: ".cap, #wipe, #bp, #rings { display: none !important; }" });
  return page;
}
const seekFlat = (page, f) => page.evaluate((n) => { window.seek(n); document.getElementById("world").style.transform = "none"; }, f);
const shot = (page, sel, file) => page.locator(sel).first().screenshot({ path: path.join(out, file), omitBackground: true });
const t0 = Date.now();
const log = (m) => console.log(`${m} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);

// --- the phone screen, every frame it's on screen (0..659), very high resolution for the macro shots.
// While the draft card floats above the phone in 3D (366..455), the screen keeps an empty slot for it.
// `node plates.mjs --phone 366 456` redoes just those phone frames.
const only = process.argv.indexOf("--phone");
const [from, to] = only > 0 ? [Number(process.argv[only + 1]), Number(process.argv[only + 2])] : [0, 660];
const phone = await open(6);
// the 2D film's calendar pops over the phone; in 3D it's its own floating tile
await phone.addStyleTag({ content: "#cal { visibility: hidden !important; }" });
for (let f = 0; f < from; f++) await seekFlat(phone, f);
for (let f = from; f < to; f++) {
  await seekFlat(phone, f);
  await phone.evaluate((n) => (document.getElementById("card").style.visibility = n >= 366 && n < 456 ? "hidden" : ""), f);
  await shot(phone, ".phone .screen", `phone-${String(f).padStart(3, "0")}.png`);
  if (f % 110 === 0) log(`phone ${f}`);
}
await phone.evaluate(() => (document.getElementById("card").style.visibility = ""));
if (only > 0) { log("done"); await browser.close(); process.exit(0); }

// --- the Mac display (60..299), without the steps panel (it floats out in 3D), and the panel on its own
const disp = await open(2);
const rects = {};
for (let f = 0; f < 300; f++) {
  await seekFlat(disp, f);
  if (f < 60) continue;
  await disp.evaluate(() => (document.getElementById("msteps").style.visibility = "hidden"));
  await shot(disp, ".dscreen", `disp-${String(f).padStart(3, "0")}.png`);
  await disp.evaluate(() => (document.getElementById("msteps").style.visibility = ""));
  if (f >= 126) await shot(disp, "#msteps", `steps-${String(f).padStart(3, "0")}.png`);
  if (f === 260) {
    // where things are on the display, in its own pixels (1072 x 662)
    Object.assign(rects, await disp.evaluate(() => {
      const base = document.querySelector(".dscreen").getBoundingClientRect();
      const r = (el) => { const b = el.getBoundingClientRect(); return { x: b.left - base.left, y: b.top - base.top, w: b.width, h: b.height }; };
      return { dscreen: { w: base.width, h: base.height }, url: r(document.getElementById("url")), g4: r(document.getElementById("t-g4")), d31: r(document.getElementById("t-d31")), t8: r(document.getElementById("t-t8")), cta: r(document.getElementById("t-cta")), steps: r(document.getElementById("msteps")) };
    }));
    for (const id of ["t-g4", "t-d31", "t-t8"]) await shot(disp, `#${id}`, `opt-${id}.png`);
  }
  if (f % 80 === 0) log(`display ${f}`);
}

// --- pieces that pop out of the glass, and the static screens
await seekFlat(phone, 0);
for (let f = 0; f <= 420; f++) await seekFlat(phone, f);
Object.assign(rects, await phone.evaluate(() => {
  const base = document.querySelector(".phone .screen").getBoundingClientRect();
  const b = document.getElementById("card").getBoundingClientRect();
  return { pscreen: { w: base.width, h: base.height }, card: { x: b.left - base.left, y: b.top - base.top, w: b.width, h: b.height } };
}));
await shot(phone, "#card", "card.png");
for (let f = 421; f <= 640; f++) await seekFlat(phone, f);
const chips = phone.locator(".chips .chip");
await chips.nth(0).screenshot({ path: path.join(out, "chip-cal.png"), omitBackground: true });
await chips.nth(1).screenshot({ path: path.join(out, "chip-mail.png"), omitBackground: true });
await disp.evaluate(() => {});
const cal = await open(3);
for (let f = 600; f <= 640; f++) await seekFlat(cal, f);
await shot(cal, "#cal", "calendar.png");
for (let f = 641; f <= 730; f++) await seekFlat(cal, f);
await cal.addStyleTag({ content: ".bphone { transform: none !important; } #sceneB { transform: none !important; }" });
await shot(cal, ".bphone .screen", "lock.png");
await shot(cal, ".gchat", "groupchat.png");
// proof thumbnails: the reservation page itself, sharp
await shot(disp, ".page", "proof-page.png");
fs.writeFileSync(path.join(out, "rects.json"), JSON.stringify(rects, null, 1));
log("done");
await browser.close();
