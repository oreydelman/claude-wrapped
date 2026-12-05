import { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, FPS, WAVE_PAL, beat, clamp } from "./theme";

// The story page's procedural wave field, ported frame-for-frame so the video
// and the page share one look. Time comes from the frame, never the clock,
// so every render is identical.

export type Mood = { at: number; mood: string; amp?: number; seed?: number; variant?: number };

const BASE = "#0d0c12";
const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const smooth = (a: number, b: number, x: number) => {
  x = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return x * x * (3 - 2 * x);
};

const lutCache: Record<string, Float32Array> = {};
function lut(mood: string) {
  if (lutCache[mood]) return lutCache[mood];
  const c = (WAVE_PAL[mood] ?? WAVE_PAL.rainbow).map(hex);
  const base = hex(BASE);
  const stops = [base, ...c, ...c.slice(0, 3).reverse(), base];
  const out = new Float32Array(256 * 3);
  const n = stops.length - 1;
  for (let i = 0; i < 256; i++) {
    const k = (i / 255) * n;
    const a = Math.min(n - 1, Math.floor(k));
    const f = k - a;
    const e = f * f * (3 - 2 * f);
    for (let j = 0; j < 3; j++) out[i * 3 + j] = stops[a][j] + (stops[a + 1][j] - stops[a][j]) * e;
  }
  return (lutCache[mood] = out);
}

function paint(img: ImageData, t: number, L: Float32Array, seed: number, variant: number, amp: number) {
  const w = img.width, h = img.height, d = img.data;
  const ang = seed * 0.83, ca = Math.cos(ang), sa = Math.sin(ang), fr = 0.9 + (seed % 5) * 0.12;
  const base = hex(BASE);
  for (let j = 0; j < h; j++) {
    const y0 = j / h;
    const edge = variant === 1 ? smooth(0.12, 0.7, y0) : variant === 2 ? smooth(0.12, 0.7, 1 - y0) : smooth(0.1, 0.85, Math.abs(y0 - 0.5) * 2);
    for (let i = 0; i < w; i++) {
      const x0 = i / w - 0.5, yy = y0 - 0.5;
      const x = (x0 * ca - yy * sa) * fr, y = (x0 * sa + yy * ca) * fr;
      const u = x + 0.32 * Math.sin(y * 3.1 + t * 0.5 + seed) + 0.16 * Math.sin(y * 5.3 - t * 0.31 + seed * 2);
      const v = y + 0.28 * Math.sin(x * 2.7 - t * 0.42 + seed * 1.3) + 0.12 * Math.sin(x * 6.1 + t * 0.22);
      const f = Math.sin(u * 5.0 + v * 3.4 + 1.7 * Math.sin(v * 2.3 + u * 1.4 + t * 0.2 + seed));
      const hh = f * 0.5 + 0.5;
      const m = Math.min(1, (0.16 + edge * 0.95) * amp) * smooth(0.12, 0.62, hh);
      const li = Math.min(255, Math.max(0, Math.round(Math.pow(hh, 0.9) * 255))) * 3;
      const o = (j * w + i) * 4;
      d[o] = base[0] + (L[li] - base[0]) * m;
      d[o + 1] = base[1] + (L[li + 1] - base[1]) * m;
      d[o + 2] = base[2] + (L[li + 2] - base[2]) * m;
      d[o + 3] = 255;
    }
  }
}

const GRAIN =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .9 0'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export const Backdrop: React.FC<{ moods: Mood[] }> = ({ moods }) => {
  const frame = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  const sorted = useMemo(() => [...moods].sort((a, b) => a.at - b.at), [moods]);

  let idx = 0;
  for (let i = 0; i < sorted.length; i++) if (beat(sorted[i].at) <= frame) idx = i;
  const cur = sorted[idx];
  const prev = sorted[Math.max(0, idx - 1)];
  const since = frame - beat(cur.at);
  const k = interpolate(since, [0, 16], [0, 1], clamp);
  const e = k * k * (3 - 2 * k);
  const ampNow = cur.amp ?? 1;
  const ampPrev = prev.amp ?? 1;
  const amp = ampPrev + (ampNow - ampPrev) * e;
  const seed = cur.seed ?? 1 + ((idx * 7) % 11);
  const variant = cur.variant ?? (idx * 5 + 1) % 3;

  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const cx = cv.getContext("2d");
    if (!cx) return;
    const a = lut(prev.mood), b = lut(cur.mood);
    const mix = new Float32Array(768);
    for (let i = 0; i < 768; i++) mix[i] = a[i] + (b[i] - a[i]) * e;
    const img = cx.createImageData(cv.width, cv.height);
    paint(img, frame / FPS + 3, mix, seed, variant, amp);
    cx.putImageData(img, 0, 0);
  }, [frame, prev.mood, cur.mood, e, seed, variant, amp]);

  return (
    <AbsoluteFill style={{ backgroundColor: BASE }}>
      <canvas
        ref={ref}
        width={144}
        height={256}
        style={{ position: "absolute", inset: -40, width: "calc(100% + 80px)", height: "calc(100% + 80px)", filter: "blur(22px) saturate(1.15)" }}
      />
    </AbsoluteFill>
  );
};

export const Grain: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: "none", opacity: 0.2, mixBlendMode: "multiply", backgroundImage: GRAIN }} />
);

export const Vignette: React.FC<{ strength?: number }> = ({ strength = 0.55 }) => (
  <AbsoluteFill
    style={{ pointerEvents: "none", background: `radial-gradient(120% 80% at 50% 45%, transparent 40%, rgba(5,4,10,${strength}) 100%)` }}
  />
);

export { C };
