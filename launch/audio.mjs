// The film's soundtrack, synthesized so it's free to use: a soft 120 BPM bed (one beat = 15 frames at 30 fps)
// plus UI sounds placed on the exact frames of the film. Replace with a licensed track for the final cut if you like.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const SR = 48000, LEN = 30, N = SR * LEN;
const L = new Float32Array(N), R = new Float32Array(N);
const fr = (f) => f / 30; // frame -> seconds
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
function add(t0, dur, gain, pan, fn) {
  const a = Math.floor(t0 * SR), n = Math.floor(dur * SR);
  for (let i = 0; i < n && a + i < N; i++) { if (a + i < 0) continue; const v = fn(i / SR, i / n) * gain; L[a + i] += v * (1 - Math.max(0, pan)); R[a + i] += v * (1 + Math.min(0, pan)); }
}
const sin = (f, t) => Math.sin(2 * Math.PI * f * t);
const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const muted = (t) => t >= fr(525) && t < fr(540); // the half-beat of near-silence before the drop

// ---- the bed: kick, hats, bass, pad (two chords), from 0 to the end card
const BEAT = 0.5;
for (let b = 0; b < 60; b++) {
  const t = b * BEAT;
  if (muted(t) || t >= 26.5) continue;
  const intro = t < 2 ? 0.55 : 1; // lighter for the hook
  if (t < 16 || t >= 18) add(t, 0.32, 0.55 * intro, 0, (s) => sin(48 + 70 * Math.exp(-s * 30), s) * env(s, 0.002, 0.11));
  if (t >= 2) add(t + 0.25, 0.05, 0.05, 0.3, (s) => rnd() * env(s, 0.001, 0.012));
  if (t >= 8 && b % 2 === 1) add(t, 0.06, 0.035, -0.3, (s) => rnd() * env(s, 0.001, 0.02));
}
const chords = [[174.61, 220, 261.63, 329.63], [220, 261.63, 329.63, 392]]; // Fmaj7, Am7
for (let bar = 0; bar < 13; bar++) {
  const t = bar * 2, ch = chords[Math.floor(bar / 2) % 2];
  add(t, 2.2, 0.035, 0, (s, k) => ch.reduce((v, f, i) => v + sin(f, s) * (0.6 + 0.4 * sin(0.3 + i * 0.1, s)) + 0.25 * sin(f * 2.001, s), 0) * Math.min(1, s / 0.4) * Math.min(1, (2.2 - s) / 0.3) * (muted(t + s) ? 0 : 1));
  if (t >= 2) [0, 1].forEach((h) => add(t + h, 0.9, 0.12, 0, (s) => (sin(ch[0] / 2, s) + 0.3 * sin(ch[0], s)) * env(s, 0.01, 0.35)));
}
// final chord rings out under the end card, then near-silence so the loop is clean
add(26, 3.4, 0.05, 0, (s) => [174.61, 261.63, 329.63, 440].reduce((v, f) => v + sin(f, s), 0) * Math.min(1, s / 0.05) * Math.exp(-s / 1.1));

// ---- UI sounds, on the film's frames
const tick = (t, g = 0.18, f = 2400) => add(t, 0.05, g, 0.1, (s) => (sin(f, s) * 0.6 + rnd() * 0.4) * env(s, 0.0008, 0.008));
const pop = (t, f, g = 0.16) => add(t, 0.18, g, 0, (s) => sin(f * (1 + 0.08 * Math.exp(-s * 40)), s) * env(s, 0.003, 0.05));
const whoosh = (t, dur, g = 0.09) => { let lp = 0; add(t, dur, g, 0, (s, k) => { lp += (rnd() - lp) * (0.02 + 0.2 * Math.sin(Math.PI * k)); return lp * Math.sin(Math.PI * k); }); };
const chime = (t, f, g = 0.16) => add(t, 1.4, g, 0, (s) => (sin(f, s) + 0.35 * sin(f * 2.76, s) * Math.exp(-s * 6) + 0.2 * sin(f * 5.4, s) * Math.exp(-s * 12)) * env(s, 0.002, 0.45));

tick(fr(15), 0.22);                          // send
pop(fr(30), 1046.5); pop(fr(35), 1318.5);    // "On it" lands
whoosh(fr(60), 0.7);                         // zoom-out
pop(fr(66), 620, 0.12); add(fr(70), 1.15, 0.05, 0, (s, k) => sin(500 + 700 * k, s) * Math.sin(Math.PI * k)); // Blip leaps
tick(fr(105), 0.2, 1800);                    // landing
[130, 195, 225, 255, 285].forEach((f) => tick(fr(f), 0.2));    // Blip's clicks, on the beat
pop(fr(288), 880, 0.1); pop(fr(292), 1174.7, 0.1);             // "available"
whoosh(fr(290), 0.45, 0.08);                 // match cut
[0, 0.16].forEach((d) => pop(fr(364) + d, 880, 0.11));         // needs you: two soft taps
tick(fr(450), 0.24, 3000);                   // you tap Send
// riser into the drop, then near-silence
{ let lp = 0; add(fr(480), fr(525) - fr(480), 0.11, 0, (s, k) => { lp += (rnd() - lp) * (0.02 + 0.5 * k); return (lp * 0.6 + 0.4 * sin(220 + 900 * k * k, s)) * k * k; }); }
// the drop on "Done"
add(fr(540), 0.9, 0.6, 0, (s) => sin(42 + 60 * Math.exp(-s * 18), s) * env(s, 0.002, 0.28) + rnd() * 0.15 * env(s, 0.001, 0.03));
chime(fr(540), 659.25); chime(fr(547), 987.77, 0.13);
[566, 574, 582, 588, 594].forEach((f, i) => pop(fr(f), 1200 + i * 120, 0.07));   // chips and proof
pop(fr(612), 784, 0.1);                      // the calendar event appears
whoosh(fr(660), 0.8, 0.07);                  // zoom out to the Mac mini
[690, 696, 702].forEach((f, i) => pop(fr(f), 900 + i * 150, 0.06));               // the crew bobs
chime(fr(694), 1318.5, 0.08);                // notification
chime(fr(780), 523.25, 0.12); chime(fr(784), 783.99, 0.09);                       // the end card

// ---- master: gentle limiter, peak at about -1 dBFS, fade the very end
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
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "out", "soundtrack.wav");
fs.writeFileSync(out, buf);
console.log("soundtrack:", out);
