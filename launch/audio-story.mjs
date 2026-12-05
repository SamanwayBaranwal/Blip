// The story cut's soundtrack (story3d.html), synthesized so it's free to use. Night room tone at home,
// a murmuring terminal with its chime at the airport, then the beat kicks in when the lights come on
// (120 BPM from frame 330, one beat = 15 frames). UI sounds sit on the film's exact frames.
// Cues are written in story frames and mapped through the edit (story-edit.json): the title cards cut in
// between scenes are whole beats long, so the music runs straight through them and stays on the cuts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
let at = 0;
const SEGS = JSON.parse(fs.readFileSync(path.join(here, "story-edit.json"), "utf8")).segs.map((s) => {
  const g = Array.isArray(s) ? { from: s[0], len: s[1] - s[0] } : { card: s.card, len: s.len }; g.at = at; at += g.len; return g;
});
const scenes = SEGS.filter((g) => !g.card);
// story frame -> film frame
const toFilm = (f) => { const g = scenes.find((g) => f >= g.from && f < g.from + g.len) || scenes[scenes.length - 1]; return g.at + f - g.from; };
// a story-frame range -> the film-frame pieces it plays as
const pieces = (a, b) => scenes.map((g) => [Math.max(a, g.from), Math.min(b, g.from + g.len), g]).filter(([x, y]) => x < y).map(([x, y, g]) => [g.at + x - g.from, g.at + y - g.from, x]);
const cardAt = (id) => SEGS.find((g) => g.card === id).at / 30;
const SR = 48000, LEN = at / 30, N = Math.round(SR * LEN);
const L = new Float32Array(N), R = new Float32Array(N);
const fr = (f) => toFilm(f) / 30, sec = (f) => f / 30;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function add(t0, dur, gain, pan, fn) {
  const a = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  for (let i = 0; i < n && a + i < N; i++) { if (a + i < 0) continue; const v = fn(i / SR, i / n) * gain; L[a + i] += v * (1 - Math.max(0, pan)); R[a + i] += v * (1 + Math.min(0, pan)); }
}
const sin = (f, t) => Math.sin(2 * Math.PI * f * t);
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const span = (a, b, fade = 0.3) => (t) => Math.min(1, Math.max(0, (t - sec(a)) / fade), Math.max(0, (sec(b) - t) / fade));
const HOME_NIGHT = [[0, 150], [300, 332], [1210, 1305]], AIR = [[150, 300], [390, 450], [690, 1050]];

// ---- places: the room at night (a low hum and a clock), the terminal (a murmur)
for (const [a, b] of HOME_NIGHT.flatMap(([a, b]) => pieces(a, b))) {
  const w = span(a, b, 0.25);
  add(sec(a), sec(b - a), 0.05, 0, (s) => (sin(55, s) + 0.5 * sin(82.4, s) + 0.3 * sin(110.3, s)) * (0.7 + 0.3 * sin(0.25, s)) * w(sec(a) + s));
  for (let t = Math.ceil(sec(a)); t < sec(b); t += 1) add(t, 0.04, 0.05, 0.4, (s) => (sin(3200, s) * 0.5 + rnd() * 0.5) * env(s, 0.0005, 0.006));
}
for (const [a, b, story] of AIR.flatMap(([a, b]) => pieces(a, b))) {
  const w = span(a, b, 0.3); let lp = 0, lp2 = 0;
  add(sec(a), sec(b - a), story >= 390 ? 0.1 : 0.16, 0, (s) => { lp += (rnd() - lp) * 0.06; lp2 += (lp - lp2) * 0.08; return (lp - lp2) * (0.7 + 0.3 * sin(0.4, s) * sin(0.13, s)) * w(sec(a) + s); });
}
const bell = (t, f, g = 0.14) => add(t, 2.2, g, 0, (s) => (sin(f, s) + 0.5 * sin(f * 2, s) * Math.exp(-s * 3) + 0.25 * sin(f * 3.01, s) * Math.exp(-s * 5)) * env(s, 0.004, 0.7));
// the airport chime: once for boarding, again for the final call
[[158, 0.12], [790, 0.1]].forEach(([f, g]) => { bell(fr(f), 659.25, g); bell(fr(f) + 0.42, 523.25, g); bell(fr(f) + 0.84, 392, g); });

// ---- the music: from the lights coming on (330) until they go off (1206)
const T0 = fr(330), T1 = fr(1206), BEAT = 0.5;
const muted = (t) => t >= fr(915) && t < fr(915) + 0.5; // the freeze, then the drop lands on the "Done." card
const level = (t) => (t < fr(1050) ? 1 : t < T1 ? 0.65 : Math.max(0, 1 - (t - T1) / 1.2));
for (let t = T0; t < T1; t += BEAT) {
  if (muted(t)) continue;
  const g = level(t);
  add(t, 0.32, 0.55 * g, 0, (s) => sin(48 + 70 * Math.exp(-s * 30), s) * env(s, 0.002, 0.11));
  if (t >= fr(345)) add(t + 0.25, 0.05, 0.05 * g, 0.3, (s) => rnd() * env(s, 0.001, 0.012));
  if (t >= fr(450) && t < fr(1050) && Math.round((t - T0) / BEAT) % 2 === 1) add(t, 0.06, 0.035, -0.3, (s) => rnd() * env(s, 0.001, 0.02));
}
const chords = [[174.61, 220, 261.63, 329.63], [220, 261.63, 329.63, 392]]; // Fmaj7, Am7
for (let bar = 0, t = T0; t < T1 + 1; bar++, t += 2) {
  const ch = chords[bar % 2];
  add(t, 2.2, 0.035, 0, (s, k) => ch.reduce((v, f, i) => v + sin(f, s) * (0.6 + 0.4 * sin(0.3 + i * 0.1, s)) + 0.25 * sin(f * 2.001, s), 0) * Math.min(1, s / 0.4) * Math.min(1, (2.2 - s) / 0.3) * (muted(t + s) ? 0 : 1) * level(t + s));
  [0, 1].forEach((h) => add(t + h, 0.9, 0.12, 0, (s) => (sin(ch[0] / 2, s) + 0.3 * sin(ch[0], s)) * env(s, 0.01, 0.35) * (muted(t + h + s) ? 0 : level(t + h + s))));
}

// ---- sounds on the film's frames
const tick = (t, g = 0.18, f = 2400) => add(t, 0.05, g, 0.1, (s) => (sin(f, s) * 0.6 + rnd() * 0.4) * env(s, 0.0008, 0.008));
const pop = (t, f, g = 0.16) => add(t, 0.18, g, 0, (s) => sin(f * (1 + 0.08 * Math.exp(-s * 40)), s) * env(s, 0.003, 0.05));
const whoosh = (t, dur, g = 0.09) => { let lp = 0; add(t, dur, g, 0, (s, k) => { lp += (rnd() - lp) * (0.02 + 0.2 * Math.sin(Math.PI * k)); return lp * Math.sin(Math.PI * k); }); };
const chime = (t, f, g = 0.16) => add(t, 1.4, g, 0, (s) => (sin(f, s) + 0.35 * sin(f * 2.76, s) * Math.exp(-s * 6) + 0.2 * sin(f * 5.4, s) * Math.exp(-s * 12)) * env(s, 0.002, 0.45));
const ping = (t) => { pop(t, 1318.5, 0.16); pop(t + 0.09, 1760, 0.14); add(t, 0.5, 0.25, 0, (s) => sin(55, s) * env(s, 0.005, 0.18)); };
const click = (t, g = 0.3) => add(t, 0.06, g, 0, (s) => (sin(900, s) * 0.5 + rnd() * 0.5) * env(s, 0.0005, 0.01));

tick(fr(255), 0.22); whoosh(fr(256), 0.4, 0.06);               // send
whoosh(fr(284), 0.55, 0.16);                                     // whip pan home
ping(fr(302));                                                   // the message lands on the Mac
pop(fr(312), 900, 0.14);                                         // eyes open
add(fr(318), 0.3, 0.1, 0, (s, k) => sin(300 + 700 * k * k, s) * Math.sin(Math.PI * k)); // the jump
click(fr(330)); click(fr(331), 0.12); click(fr(333), 0.16);      // the light switch, with a flicker
pop(fr(390), 1046.5); pop(fr(395), 1318.5);                      // "On it"
pop(fr(456), 620, 0.12); add(fr(458), 1.15, 0.05, 0, (s, k) => sin(500 + 700 * k, s) * Math.sin(Math.PI * k)); // Blip leaps
tick(fr(495), 0.2, 1800);                                        // landing
[520, 585, 615, 645, 675].forEach((f) => tick(fr(f), 0.2));      // clicks, on the beat
pop(fr(678), 880, 0.1); pop(fr(682), 1174.7, 0.1);               // "available"
whoosh(fr(680), 0.45, 0.08);                                     // match cut
[0, 0.16].forEach((d) => pop(fr(754) + d, 880, 0.11));           // it needs you
tick(fr(840), 0.24, 3000);                                       // you tap Send
{ let lp = 0; add(fr(870), fr(915) - fr(870), 0.11, 0, (s, k) => { lp += (rnd() - lp) * (0.02 + 0.5 * k); return (lp * 0.6 + 0.4 * sin(220 + 900 * k * k, s)) * k * k; }); }
const DONE = cardAt("done");                                     // the one big hit: the drop, on the "Done." card
add(DONE, 0.9, 0.6, 0, (s) => sin(42 + 60 * Math.exp(-s * 18), s) * env(s, 0.002, 0.28) + rnd() * 0.15 * env(s, 0.001, 0.03));
chime(DONE, 659.25); chime(DONE + 7 / 30, 987.77, 0.13);
[956, 964, 972, 978, 984].forEach((f, i) => pop(fr(f), 1200 + i * 120, 0.07));
pop(fr(1002), 784, 0.1);
whoosh(fr(1050), 0.7, 0.06);                                     // home
click(fr(1206), 0.25);                                           // lights off
ping(fr(1284));                                                  // ...a new message
pop(fr(1290), 980, 0.16);
whoosh(fr(1292), 0.45, 0.12);                                    // snap zoom
add(fr(1305), 0.6, 0.5, 0, (s) => sin(48 + 70 * Math.exp(-s * 30), s) * env(s, 0.002, 0.16)); // the end card
add(fr(1305), 3.4, 0.05, 0, (s) => [174.61, 261.63, 329.63, 440].reduce((v, f) => v + sin(f, s), 0) * Math.min(1, s / 0.05) * Math.exp(-s / 1.1));
chime(fr(1305), 523.25, 0.12); chime(fr(1309), 783.99, 0.09);

// ---- master
let peak = 0;
for (let i = 0; i < N; i++) { L[i] = Math.tanh(L[i] * 1.2); R[i] = Math.tanh(R[i] * 1.2); peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i])); }
const g = 0.89 / peak;
const buf = Buffer.alloc(44 + N * 4);
buf.write("RIFF", 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write("WAVE", 8); buf.write("fmt ", 12);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write("data", 36); buf.writeUInt32LE(N * 4, 40);
for (let i = 0; i < N; i++) {
  const fade = i > N - SR * 0.5 ? (N - i) / (SR * 0.5) : 1;
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i] * g * fade)) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i] * g * fade)) * 32767), 46 + i * 4);
}
const out = path.join(here, "out", "soundtrack-story.wav");
fs.writeFileSync(out, buf);
console.log("soundtrack:", out);
