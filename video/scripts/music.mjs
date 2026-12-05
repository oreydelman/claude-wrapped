// Records the story page's generated soundtrack (assets/template.html, "music")
// to public/music.wav, offline, with its energy, risers and impacts placed on
// the video's beat grid. Same synth voices and chords as the page.
import { OfflineAudioContext } from "node-web-audio-api";
import fs from "node:fs";
import path from "node:path";

const FPS = 30, BPM = 112, SPB = 60 / BPM / 4, BEAT = 60 / BPM;
const FPB = (FPS * 60) / BPM;
const frameOf = (b) => Math.round(b * FPB);
const TOTAL = frameOf(90) / FPS;
const SR = 44100;

// Seeded noise so every export is identical.
let seed = 7;
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

const ctx = new OfflineAudioContext(2, Math.ceil(TOTAL * SR), SR);
const f = (n) => 440 * Math.pow(2, (n - 69) / 12);
const CH = [[53, 57, 60, 64], [52, 55, 60, 62], [50, 53, 57, 60], [50, 53, 58, 62]];
const BASS = [41, 36, 38, 34];

const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 4;
const master = ctx.createGain(); master.gain.value = 0.5; master.connect(comp); comp.connect(ctx.destination);
const conv = ctx.createConvolver(); const len = Math.floor(SR * 2.6); const ib = ctx.createBuffer(2, len, SR);
for (let c = 0; c < 2; c++) { const d = ib.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / len, 3); }
conv.buffer = ib; const verbIn = ctx.createGain(); const vg = ctx.createGain(); vg.gain.value = 0.32; verbIn.connect(conv); conv.connect(vg); vg.connect(master);
const dl = ctx.createDelay(1); dl.delayTime.value = SPB * 3; const fb = ctx.createGain(); fb.gain.value = 0.3; const dg = ctx.createGain(); dg.gain.value = 0.22;
const delayIn = ctx.createGain(); delayIn.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(dg); dg.connect(master);
const noise = ctx.createBuffer(1, SR * 2, SR); const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd() * 2 - 1;

const env = (g, t, a, peak, dec) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); };
function noiseSrc(t, dur) { const s = ctx.createBufferSource(); s.buffer = noise; s.start(t, rnd()); s.stop(t + dur); return s; }
function kick(t, v = 1, long = 0) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.13 + long * 0.2); env(g, t, 0.003, 0.9 * v, 0.32 + long); o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.5 + long); }
function clap(t) { const s = noiseSrc(t, 0.3), bp = ctx.createBiquadFilter(), g = ctx.createGain(); bp.type = "bandpass"; bp.frequency.value = 1600; bp.Q.value = 0.9; env(g, t, 0.002, 0.35, 0.16); s.connect(bp); bp.connect(g); g.connect(master); g.connect(verbIn); }
function hat(t, v = 1) { const s = noiseSrc(t, 0.1), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type = "highpass"; hp.frequency.value = 7500; env(g, t, 0.001, 0.12 * v, 0.045); s.connect(hp); hp.connect(g); g.connect(master); }
function bass(t, n, dur) { const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = "sawtooth"; o.frequency.value = f(n); lp.type = "lowpass"; lp.frequency.setValueAtTime(1300, t); lp.frequency.exponentialRampToValueAtTime(380, t + dur); env(g, t, 0.006, 0.2, dur); o.connect(lp); lp.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05); }
function pad(t, notes, dur, cut) { const lp = ctx.createBiquadFilter(), g = ctx.createGain(); lp.type = "lowpass"; lp.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06, t + 0.7); g.gain.setValueAtTime(0.06, t + dur - 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.6); lp.connect(g); g.connect(master); g.connect(verbIn);
  notes.forEach((n) => [-7, 7].forEach((dc) => { const o = ctx.createOscillator(); o.type = "sawtooth"; o.frequency.value = f(n); o.detune.value = dc; o.connect(lp); o.start(t); o.stop(t + dur + 0.7); })); }
function pluck(t, n, v = 1) { const o = ctx.createOscillator(), lp = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = "triangle"; o.frequency.value = f(n); lp.type = "lowpass"; lp.frequency.setValueAtTime(4200, t); lp.frequency.exponentialRampToValueAtTime(700, t + 0.25); env(g, t, 0.004, 0.11 * v, 0.26); o.connect(lp); lp.connect(g); g.connect(master); g.connect(delayIn); o.start(t); o.stop(t + 0.35); }
function bell(t, n, v = 1) { [1, 2.01, 3.98].forEach((m, i) => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f(n) * m; env(g, t, 0.004, (0.07 / (i + 1)) * v, 1.4 / (i + 1)); o.connect(g); g.connect(master); g.connect(verbIn); o.start(t); o.stop(t + 1.6); }); }
function riser(t, dur) { const s = noiseSrc(t, dur + 0.1), bp = ctx.createBiquadFilter(), g = ctx.createGain(); bp.type = "bandpass"; bp.Q.value = 3; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(6000, t + dur); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05); s.connect(bp); bp.connect(g); g.connect(master);
  for (let k = 0; k < dur / 0.25; k++) { const tt = t + dur - (k * k * 0.02 + k * 0.05); if (tt > t) hat(tt, 0.6); } }
function impact(t) { kick(t, 1.3, 0.8); const s = noiseSrc(t, 2), hp = ctx.createBiquadFilter(), g = ctx.createGain(); hp.type = "highpass"; hp.frequency.value = 2500; env(g, t, 0.002, 0.22, 1.6); s.connect(hp); hp.connect(g); g.connect(master); g.connect(verbIn); [65, 69, 72, 77].forEach((n, i) => bell(t + i * 0.07, n, 0.9)); }
function sparkle(t) { [72, 76, 79, 84].forEach((n, i) => bell(t + i * 0.09, n, 0.7)); }

// Energy per beat range: 0 silent, 1 pad + plucks, 2 + kick/hats/bass, 3 + claps, 4 + 16th hats.
const ENERGY = [[0, 2], [6, 0], [8, 3], [16, 4], [44, 3], [45, 1], [49, 2], [57, 3], [61, 0], [64, 4], [84, 2], [88, 1]];
const energyAt = (b) => { let e = 0; for (const [at, v] of ENERGY) if (b >= at) e = v; return e; };

const steps = 90 * 4;
for (let s = 0; s < steps; s++) {
  const t = s * SPB, b = s / 4, E = energyAt(b);
  const bar = Math.floor(s / 16) % 4, i = s % 16;
  if (E <= 0) continue;
  if (i === 0) pad(t, CH[bar], 16 * SPB, 500 + E * 650);
  if (i % 2 === 0) { const ch = CH[bar]; pluck(t, ch[(i / 2) % ch.length] + 12, E >= 3 ? 0.9 : 0.55); }
  if (E >= 2 && (i === 0 || i === 8 || (E >= 3 && (i === 4 || i === 12)))) kick(t);
  if (E >= 3 && (i === 4 || i === 12)) clap(t);
  if (E >= 2 && i % 4 === 2) hat(t);
  if (E >= 4 && i % 2 === 1) hat(t, 0.45);
  if (E >= 2 && [0, 3, 6, 8, 11, 14].includes(i)) bass(t, BASS[bar], SPB * 1.7);
}
// Hook words hit on each of the first four beats.
[0, 1, 2, 3].forEach((b) => kick(b * BEAT, 0.8));
// Risers into the two reveals, impacts where the visuals land.
const sec = (fr) => fr / FPS;
riser(5.5 * BEAT, sec(frameOf(8)) - 5.5 * BEAT);
impact(sec(frameOf(8)));
riser(61 * BEAT, sec(frameOf(64) + 7) - 61 * BEAT);
impact(sec(frameOf(64) + 7));
sparkle(sec(frameOf(75)));
impact(sec(frameOf(84)));
[78, 80, 82].forEach((b) => { kick(b * BEAT, 1.1); sparkle(b * BEAT); });

const buf = await ctx.startRendering();
const n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1);
const fade = Math.floor(0.8 * SR);
const DRIVE = 2.6;
const out = Buffer.alloc(44 + n * 4);
out.write("RIFF", 0); out.writeUInt32LE(36 + n * 4, 4); out.write("WAVE", 8); out.write("fmt ", 12);
out.writeUInt32LE(16, 16); out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34);
out.write("data", 36); out.writeUInt32LE(n * 4, 40);
let peak = 0;
for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
const norm = peak > 0 ? 0.89 / peak : 1;
for (let i = 0; i < n; i++) {
  // Soft limiter: lifts the quiet synth to a level that holds up on phone speakers.
  const g = i > n - fade ? (n - i) / fade : 1;
  const lim = (x) => (Math.tanh(x * norm * DRIVE) / Math.tanh(DRIVE)) * 0.95 * g;
  out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(lim(L[i]) * 32767))), 44 + i * 4);
  out.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(lim(R[i]) * 32767))), 46 + i * 4);
}
const file = path.resolve(import.meta.dirname, "../public/music.wav");
fs.writeFileSync(file, out);
console.log(`wrote ${file} ${(n / SR).toFixed(2)}s peak ${peak.toFixed(3)}`);
