import { AbsoluteFill, Easing, interpolate, random, Sequence, useCurrentFrame } from "remotion";
import { Confetti } from "@/components/remocn/confetti";
import { FocusBlurResolve } from "@/components/remocn/focus-blur-resolve";
import { ImpactShake } from "@/components/remocn/impact-shake";
import { ARCHETYPES, DATA, ME } from "../data";
import { C, DISPLAY, MONO, W, beat, clamp, easeIn, easeOut, kick, prog, slam } from "../theme";
import { Col, Glyph, Kicker, Rise, Slam } from "../ui";

/** Beats 45-49: a calm beat before the personality section. */
export const Studied: React.FC = () => (
  <AbsoluteFill>
    <div style={{ position: "absolute", left: 0, right: 0, top: 700, height: 160 }}>
      <FocusBlurResolve text="Claude studied" fontSize={120} fontWeight={800} color={C.fg} blur={24} />
    </div>
    <Sequence from={beat(0.75)} layout="none">
      <div style={{ position: "absolute", left: 0, right: 0, top: 850, height: 160 }}>
        <FocusBlurResolve text="how you work." fontSize={120} fontWeight={800} color={C.fg} blur={24} />
      </div>
    </Sequence>
    <Col top={1080} style={{ alignItems: "center" }}>
      <Rise at={beat(2)}>
        <div style={{ font: `500 38px/1.3 ${MONO}`, color: C.fg, opacity: 0.75, textAlign: "center" }}>60 behavioral signals. One personality.</div>
      </Rise>
    </Col>
  </AbsoluteFill>
);

// Grid geometry: 6 columns, 34 tiles, last row centred.
const COLS = 6;
const PITCH_X = 160;
const PITCH_Y = 186;
const GRID_TOP = 560;
const SYM = 108;
const tilePos = (i: number) => {
  const row = Math.floor(i / COLS);
  const inRow = Math.min(COLS, ARCHETYPES.length - row * COLS);
  const col = i % COLS;
  const x = W / 2 + (col - (inRow - 1) / 2) * PITCH_X;
  const y = GRID_TOP + row * PITCH_Y + SYM / 2;
  return { x, y };
};
const ME_IDX = ARCHETYPES.findIndex((a) => a.key === ME.key);
/** Where the winner's glyph sits when the reveal starts (shared with Reveal). */
export const HERO = { x: W / 2, y: 640, size: 440 };

/** The lottery: highlight hops that slow down and stop on the winner. */
const hops = (() => {
  const gaps = [2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 5, 5, 6, 7, 8, 10, 12];
  const end = beat(14);
  const out: { at: number; idx: number }[] = [];
  let t = end;
  let prev = ME_IDX;
  out.push({ at: t, idx: ME_IDX });
  for (let g = gaps.length - 1; g >= 0; g--) {
    t -= gaps[g];
    let idx = Math.floor(random(`hop-${g}`) * ARCHETYPES.length);
    if (idx === prev || idx === ME_IDX) idx = (idx + 7) % ARCHETYPES.length;
    out.unshift({ at: t, idx });
    prev = idx;
  }
  return out;
})();

/** Beats 49-64: all 34 fly in, the camera drifts, the lottery runs, the winner lifts out. */
export const PersonalityWall: React.FC = () => {
  const f = useCurrentFrame();
  const swap = beat(8);
  const out = beat(14);
  const lift = prog(f, out, beat(1), Easing.inOut(Easing.cubic));
  const cam = interpolate(f, [0, beat(14)], [1.0, 1.07], clamp);
  let lit = -1;
  for (const h of hops) if (f >= h.at) lit = h.idx;
  const lottery = f >= hops[0].at;
  const headOut = prog(f, swap - 4, 6, easeIn);
  const headOut2 = prog(f, out, 8, easeIn);

  return (
    <AbsoluteFill>
      {/* headline 1 */}
      <Col top={230} style={{ opacity: 1 - headOut, transform: `translateY(${-headOut * 80}px)` }}>
        <Kicker at={0}>There are</Kicker>
        <Slam at={2} size={130} style={{ marginTop: 16 }}>
          34 Claude
        </Slam>
        <Slam at={beat(0.5)} size={130}>
          personalities.
        </Slam>
      </Col>
      {/* headline 2 */}
      <Col top={260} style={{ opacity: f >= swap ? 1 - headOut2 : 0 }}>
        <Slam at={swap} size={150}>
          Which one
        </Slam>
        <Slam at={swap + beat(0.5)} size={150} color={ME.colors[1]}>
          are you?
        </Slam>
      </Col>

      <AbsoluteFill style={{ transform: `scale(${cam - lift * 0.07})`, transformOrigin: "50% 60%" }}>
        {ARCHETYPES.map((a, i) => {
          const p = tilePos(i);
          const dx = p.x - W / 2;
          const dy = p.y - 1100;
          const dist = Math.hypot(dx, dy);
          const at = beat(0.6) + dist * 0.03;
          const s = slam(f, at);
          const rot = (random(`r-${i}`) - 0.5) * 120 * (1 - s);
          const fly = 1 - s;
          const isMe = i === ME_IDX;
          const isLit = lottery && lit === i;
          const dim = lottery && !isLit ? 0.32 : 1;
          // Winner lifts to the hero spot; everyone else drops away.
          const fall = isMe ? 0 : prog(f, out + (random(`f-${i}`) * 8), 14, easeIn);
          const tx = isMe ? interpolate(lift, [0, 1], [p.x, HERO.x]) : p.x + dx * 0.15 * fall;
          const ty = isMe ? interpolate(lift, [0, 1], [p.y, HERO.y]) : p.y + fall * 700;
          const size = isMe ? interpolate(lift, [0, 1], [SYM, HERO.size]) : SYM;
          const pop = isLit ? 1.28 : 1;
          return (
            <div
              key={a.key}
              style={{
                position: "absolute",
                left: tx + dx * fly * 1.6,
                top: ty + dy * fly * 1.6,
                width: 0,
                height: 0,
                opacity: f < at ? 0 : Math.min(1, (f - at) / 3) * (isMe && lift > 0 ? 1 : dim) * (1 - fall),
                transform: `rotate(${rot}deg) scale(${(0.2 + 0.8 * s) * pop})`,
              }}
            >
              <div style={{ position: "absolute", left: -size / 2, top: -size / 2 }}>
                {isLit ? (
                  <div
                    style={{
                      position: "absolute",
                      inset: -size * 0.25,
                      borderRadius: "50%",
                      background: `radial-gradient(circle, ${a.colors[0]}aa, transparent 65%)`,
                    }}
                  />
                ) : null}
                <Glyph k={a.key} size={size} color={isLit || (isMe && lift > 0) ? `linear-gradient(135deg, ${a.colors[0]}, ${a.colors[1]})` : a.colors[0]} />
              </div>
              <div
                style={{
                  position: "absolute",
                  left: -PITCH_X / 2,
                  width: PITCH_X,
                  top: size / 2 + 10,
                  textAlign: "center",
                  font: `700 18px/1.15 ${MONO}`,
                  textTransform: "uppercase",
                  letterSpacing: "0.02em",
                  color: C.fg,
                  opacity: isMe && lift > 0 ? 1 - lift : 0.8,
                }}
              >
                {a.name.replace(/^The /, "")}
              </div>
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** Frame inside Reveal where the title hits (ImpactShake falls for 7 frames first). */
export const REVEAL_HIT = 7;

/** Beats 64-72: the reveal. */
export const Reveal: React.FC = () => {
  const f = useCurrentFrame();
  const breathe = 1 + Math.sin(f / 9) * 0.012;
  const k = kick(f, REVEAL_HIT, 20);
  const words = ME.tagline.split(" ");
  const glow = prog(f, 0, 20);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ transform: `translate(${k.x}px, ${k.y}px)` }}>
        <div
          style={{
            position: "absolute",
            left: HERO.x - 450,
            top: HERO.y - 450,
            width: 900,
            height: 900,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${ME.colors[0]}88, ${ME.colors[1]}22 45%, transparent 68%)`,
            opacity: glow,
            transform: `scale(${0.8 + glow * 0.2})`,
          }}
        />
        <div style={{ position: "absolute", left: HERO.x - HERO.size / 2, top: HERO.y - HERO.size / 2, transform: `scale(${breathe})` }}>
          <Glyph k={ME.key} size={HERO.size} color={`linear-gradient(135deg, ${ME.colors[0]}, ${ME.colors[1]})`} />
        </div>
        <Col top={200} style={{ alignItems: "center" }}>
          <Kicker at={2}>{"Your Claude personality"}</Kicker>
        </Col>
      </AbsoluteFill>

      <ImpactShake backgroundColor="transparent" foregroundColor={ME.colors[1]} intensity={1} colors={{ dust: "rgba(180,240,255,0.85)" }}>
        <div style={{ marginTop: 300, textAlign: "center", fontFamily: DISPLAY, fontWeight: 800, color: C.fg, lineHeight: 0.9, letterSpacing: "-0.05em" }}>
          <div style={{ fontSize: 70, letterSpacing: "-0.02em", opacity: 0.85 }}>You're</div>
          <div style={{ fontSize: 142, whiteSpace: "nowrap" }}>{ME.name}</div>
        </div>
      </ImpactShake>

      <Col top={1395} style={{ alignItems: "center" }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "0 16px", maxWidth: 860 }}>
          {words.map((w, i) => (
            <Rise key={i} at={beat(1.5) + i * 3} dist={30} len={10}>
              <span style={{ font: `700 54px/1.25 ${DISPLAY}`, color: C.fg }}>{w}</span>
            </Rise>
          ))}
        </div>
        <div style={{ display: "flex", gap: 18, marginTop: 44 }}>
          {[`${DATA.nightShare}% of prompts after 9 PM`, "Latest: 3:47 AM"].map((t, i) => {
            const s = slam(f, beat(3.5) + i * beat(0.5));
            return (
              <div
                key={t}
                style={{
                  transform: `scale(${s})`,
                  padding: "16px 26px",
                  borderRadius: 999,
                  border: `3px solid ${ME.colors[1]}`,
                  color: ME.colors[1],
                  font: `700 30px/1 ${MONO}`,
                  whiteSpace: "nowrap",
                }}
              >
                {t}
              </div>
            );
          })}
        </div>
      </Col>

      <Confetti startFrame={REVEAL_HIT} colors={[ME.colors[0], ME.colors[1], "#ffffff", "#FF7AB8"]} originY={0.62} particleCount={160} power={20} seed={4} />
    </AbsoluteFill>
  );
};

export { easeOut };
