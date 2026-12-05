import { loadFont as loadDisplay } from "@remotion/google-fonts/BricolageGrotesque";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";
import { Easing, interpolate, spring } from "remotion";

export const DISPLAY = loadDisplay("normal", { weights: ["500", "700", "800"], subsets: ["latin"] }).fontFamily;
export const MONO = loadMono("normal", { weights: ["500", "700"], subsets: ["latin"] }).fontFamily;

export const FPS = 30;
export const W = 1080;
export const H = 1920;
export const BPM = 112;
/** Frames per beat. Every cut in the video lands on this grid so it rides the music. */
export const FPB = (FPS * 60) / BPM;
export const beat = (b: number) => Math.round(b * FPB);
export const TOTAL_BEATS = 90;

export const C = {
  base: "#0d0c12",
  fg: "#F6F1FF",
  cream: "#F3EEE3",
  ink: "#161412",
  orange: "#E2653A",
  lime: "#C8F43A",
  violet: "#6C4BFF",
  pink: "#FF7AB8",
  sky: "#55C6F5",
  sun: "#FFC53D",
  mint: "#A3F0C4",
};

/** Same palettes as the story page's wave backdrop: edge -> core. */
export const WAVE_PAL: Record<string, string[]> = {
  rainbow: ["#e8452c", "#2fbf55", "#3b74f5", "#aeeeff"],
  orange: ["#ff4b2b", "#ff8f3a", "#ffd166", "#fff1c8"],
  violet: ["#4a2ee6", "#7d6bff", "#8fc2ff", "#e1f4ff"],
  pink: ["#c81a86", "#ff5db1", "#ff9fd6", "#ffe5f3"],
  lime: ["#2a8d1f", "#79d62f", "#c8f43a", "#f6ffc9"],
  sky: ["#1d54f0", "#33a6ff", "#7ae3ff", "#e4fbff"],
  sun: ["#e5601a", "#ffa229", "#ffd84d", "#fff7d0"],
  forest: ["#0b6a49", "#18b46f", "#7bf0b0", "#e6fff1"],
  night: ["#3a1fa8", "#8a4dff", "#ff62c0", "#ffd3ef"],
  owl: ["#3b1fd6", "#5B2EFF", "#00E5FF", "#d9fbff"],
};
export const accent = (mood: string) => (WAVE_PAL[mood] ?? WAVE_PAL.rainbow)[2];

export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeIn = Easing.bezier(0.7, 0, 0.84, 0);

/** 0..1 eased progress between two frames. */
export const prog = (frame: number, from: number, len: number, easing = easeOut) =>
  interpolate(frame, [from, from + len], [0, 1], { ...clamp, easing });

/** A snappy spring that settles fast: the "slam" used across the video. */
export const slam = (frame: number, at: number, fps = FPS) =>
  spring({ frame: frame - at, fps, config: { damping: 14, stiffness: 220, mass: 0.7 } });

/** Small decaying camera kick after a hit, in px. */
export const kick = (frame: number, at: number, amp = 18) => {
  const t = frame - at;
  if (t < 0 || t > 14) return { x: 0, y: 0 };
  const d = Math.exp(-t / 3.2);
  return { x: Math.sin(t * 2.7) * amp * d, y: Math.cos(t * 3.4) * amp * 0.7 * d };
};
