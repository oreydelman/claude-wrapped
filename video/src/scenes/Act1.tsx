import { AbsoluteFill, interpolate, Sequence, useCurrentFrame } from "remotion";
import { ImpactShake } from "@/components/remocn/impact-shake";
import { C, DISPLAY, MONO, beat, clamp, easeIn, kick, prog } from "../theme";
import { Center, Col, Cursor, Kicker, Rise, Slam, Term, typed } from "../ui";

/** Beats 0-4: "You got your Spotify Wrapped." one word per beat. */
export const HookSpotify: React.FC = () => {
  const f = useCurrentFrame();
  const k = kick(f, beat(3), 10);
  return (
    <AbsoluteFill style={{ transform: `translate(${k.x}px, ${k.y}px)` }}>
      <Col top={520}>
        <Kicker at={0} style={{ marginBottom: 40 }}>
          {"Every December"}
        </Kicker>
        <Slam at={0} size={190}>
          You got
        </Slam>
        <Slam at={beat(1)} size={190}>
          your
        </Slam>
        <Slam at={beat(2)} size={190} color="#1ED760" style={{ marginTop: 6 }}>
          Spotify
        </Slam>
        <Slam at={beat(3)} size={190}>
          Wrapped.
        </Slam>
      </Col>
    </AbsoluteFill>
  );
};

/** Beats 4-8: "But what about your..." then everything squeezes up into black. */
export const HookBut: React.FC = () => {
  const f = useCurrentFrame();
  const sq = prog(f, beat(3), beat(0.6), easeIn);
  const dots = Math.min(3, Math.max(0, Math.floor((f - beat(2)) / 5)));
  return (
    <AbsoluteFill>
      <Col
        top={640}
        style={{
          transform: `translateY(${-sq * 420}px) scaleY(${1 - sq * 0.92})`,
          transformOrigin: "50% 0%",
          opacity: 1 - sq,
          filter: sq > 0 ? `blur(${sq * 20}px)` : undefined,
        }}
      >
        <Slam at={0} size={180}>
          But what
        </Slam>
        <Slam at={beat(1)} size={180}>
          about
        </Slam>
        <Slam at={beat(2)} size={180} color={C.orange}>
          {"your" + ".".repeat(dots)}
        </Slam>
      </Col>
    </AbsoluteFill>
  );
};

/** Beats 8-12: the reveal. Text drops and slams with dust, flash and colour split. */
export const TitleReveal: React.FC = () => {
  const f = useCurrentFrame();
  // ImpactShake falls for 7 frames before its hit, so it starts 7 frames early.
  const ring = prog(f, 7, 26);
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: 300,
            height: 300,
            borderRadius: "50%",
            border: `${(1 - ring) * 40}px solid ${C.orange}`,
            transform: `scale(${ring * 8})`,
            opacity: 1 - ring,
          }}
        />
      </AbsoluteFill>
      <ImpactShake backgroundColor="transparent" foregroundColor={C.cream} intensity={1.1} colors={{ dust: "rgba(255,200,160,0.9)" }}>
        <div style={{ textAlign: "center", fontFamily: DISPLAY, fontWeight: 800, color: C.fg, lineHeight: 0.86, letterSpacing: "-0.065em" }}>
          <div style={{ fontSize: 215 }}>Claude</div>
          <div style={{ fontSize: 215 }}>
            Wrapped<span style={{ color: C.orange }}>?</span>
          </div>
        </div>
      </ImpactShake>
      <Center style={{ justifyContent: "flex-end", paddingBottom: 470 }}>
        <Rise at={beat(1.5)}>
          <div style={{ font: `700 34px/1 ${MONO}`, letterSpacing: "0.14em", color: C.fg, opacity: 0.85 }}>YOUR YEAR WITH CLAUDE · 2026</div>
        </Rise>
      </Center>
    </AbsoluteFill>
  );
};

/** Beats 12-16: the command gets typed, the scan runs, then we dive into the terminal. */
export const TerminalDive: React.FC = () => {
  const f = useCurrentFrame();
  const cmd = "/claude-wrapped";
  const enter = prog(f, 0, 10);
  const enterIdx = beat(1.6);
  const lines = [
    { at: enterIdx + 4, t: "✓ 1,873 sessions found" },
    { at: enterIdx + 10, t: "✓ 60 behavioral signals measured" },
    { at: enterIdx + 16, t: "✓ personality picked from 34" },
  ];
  const dive = prog(f, beat(3.25), beat(0.75), easeIn);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <div
        style={{
          transform: `translateY(${(1 - enter) * 160}px) scale(${(0.9 + enter * 0.1) * (1 + dive * 9)})`,
          transformOrigin: "34% 30%",
          opacity: enter * (1 - Math.max(0, dive - 0.7) / 0.3),
          filter: dive > 0 ? `blur(${dive * 14}px)` : undefined,
        }}
      >
        <Term width={900}>
          <div>
            <span style={{ color: C.orange }}>&gt; </span>
            {typed(cmd, f, 6, 16)}
            {f < enterIdx ? <Cursor /> : null}
          </div>
          <div style={{ minHeight: 210, fontSize: 34, marginTop: 18 }}>
            {lines.map((l) =>
              f >= l.at ? (
                <div key={l.t} style={{ color: "#A3F0C4", opacity: interpolate(f - l.at, [0, 4], [0, 1], clamp) }}>
                  {l.t}
                </div>
              ) : null,
            )}
          </div>
        </Term>
      </div>
      <Sequence from={enterIdx} durationInFrames={6}>
        <AbsoluteFill style={{ background: C.fg, opacity: 0.08 }} />
      </Sequence>
    </AbsoluteFill>
  );
};
