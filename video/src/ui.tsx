import type React from "react";
import { interpolate, staticFile, useCurrentFrame } from "remotion";
import { C, DISPLAY, MONO, clamp, prog, slam } from "./theme";

/** Mono uppercase label, like the story page's kicker. */
export const Kicker: React.FC<{ at: number; children: React.ReactNode; color?: string; size?: number; style?: React.CSSProperties }> = ({
  at,
  children,
  color = C.fg,
  size = 34,
  style,
}) => {
  const f = useCurrentFrame();
  const p = prog(f, at, 10);
  const chars = String(children);
  // Decode-style reveal: characters settle left to right.
  const shown = Math.floor(p * chars.length * 1.0001);
  return (
    <div
      style={{
        font: `700 ${size}px/1.2 ${MONO}`,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        color,
        opacity: p > 0 ? 0.9 : 0,
        whiteSpace: "pre",
        ...style,
      }}
    >
      {chars.slice(0, shown)}
      <span style={{ opacity: 0.35 }}>{p < 1 && p > 0 ? "▌" : ""}</span>
    </div>
  );
};

/** A word that slams in: overshoot scale, motion blur, a quick settle. */
export const Slam: React.FC<{
  at: number;
  children: React.ReactNode;
  size?: number;
  color?: string;
  from?: number;
  style?: React.CSSProperties;
  weight?: number;
}> = ({ at, children, size = 160, color = C.fg, from = 1.9, style, weight = 800 }) => {
  const f = useCurrentFrame();
  const s = slam(f, at);
  const scale = interpolate(s, [0, 1], [from, 1]);
  const blur = interpolate(f - at, [0, 5], [18, 0], clamp);
  const op = interpolate(f - at, [0, 2], [0, 1], clamp);
  return (
    <div
      style={{
        fontFamily: DISPLAY,
        fontWeight: weight,
        fontSize: size,
        lineHeight: 0.92,
        letterSpacing: "-0.045em",
        color,
        transform: `scale(${scale})`,
        transformOrigin: "0% 60%",
        filter: blur > 0.2 ? `blur(${blur}px)` : undefined,
        opacity: op,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** Rise-in for supporting text. */
export const Rise: React.FC<{ at: number; children: React.ReactNode; style?: React.CSSProperties; dist?: number; len?: number }> = ({
  at,
  children,
  style,
  dist = 60,
  len = 14,
}) => {
  const f = useCurrentFrame();
  const p = prog(f, at, len);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * dist}px)`, filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined, ...style }}>
      {children}
    </div>
  );
};

/** A carved personality glyph, tinted any colour (the PNGs are white with alpha). */
export const Glyph: React.FC<{ k: string; size: number; color: string; style?: React.CSSProperties }> = ({ k, size, color, style }) => {
  const url = `url(${staticFile(`symbols/${k}.png`)})`;
  return (
    <div
      style={{
        width: size,
        height: size,
        background: color,
        WebkitMaskImage: url,
        maskImage: url,
        WebkitMaskSize: "contain",
        maskSize: "contain",
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        ...style,
      }}
    />
  );
};

/** Terminal window chrome from the story page. */
export const Term: React.FC<{ width: number; children: React.ReactNode; style?: React.CSSProperties; pad?: number }> = ({
  width,
  children,
  style,
  pad = 44,
}) => (
  <div
    style={{
      width,
      borderRadius: 30,
      background: "rgba(14,12,18,0.92)",
      border: "2px solid rgba(255,255,255,0.12)",
      boxShadow: "0 40px 120px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.08)",
      overflow: "hidden",
      ...style,
    }}
  >
    <div style={{ display: "flex", gap: 14, padding: "26px 30px", borderBottom: "2px solid rgba(255,255,255,0.07)" }}>
      {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
        <i key={c} style={{ width: 22, height: 22, borderRadius: 11, background: c, display: "block" }} />
      ))}
    </div>
    <div style={{ padding: pad, font: `500 46px/1.45 ${MONO}`, color: C.fg }}>{children}</div>
  </div>
);

export const Cursor: React.FC<{ color?: string; blink?: boolean }> = ({ color = C.orange, blink = true }) => {
  const f = useCurrentFrame();
  const on = !blink || Math.floor(f / 8) % 2 === 0;
  return <span style={{ display: "inline-block", width: "0.55em", height: "1.05em", background: color, verticalAlign: "-0.18em", opacity: on ? 1 : 0, marginLeft: 4 }} />;
};

/** Typed text driven by frame, no randomness. */
export const typed = (text: string, frame: number, at: number, cps = 18, fps = 30) => {
  const n = Math.max(0, Math.min(text.length, Math.floor(((frame - at) / fps) * cps)));
  return text.slice(0, n);
};

export const Center: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", ...style }}>
    {children}
  </div>
);

/** Layout column with the story page's side margins. */
export const Col: React.FC<{ children: React.ReactNode; top?: number; style?: React.CSSProperties }> = ({ children, top = 300, style }) => (
  <div style={{ position: "absolute", left: 86, right: 86, top, display: "flex", flexDirection: "column", ...style }}>{children}</div>
);
