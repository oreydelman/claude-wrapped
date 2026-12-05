import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from "remotion";
import { SpringScaleIn } from "@/components/remocn/spring-scale-in";
import { DATA, ME } from "../data";
import { C, DISPLAY, MONO, beat, clamp, easeIn, prog, slam } from "../theme";
import { Col, Cursor, Glyph, Kicker, Rise, Slam, Term } from "../ui";

const CardBlock: React.FC<{ i: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ i, children, style }) => {
  const f = useCurrentFrame();
  const p = prog(f, 6 + i * 3, 14, Easing.out(Easing.back(1.3)));
  return <div style={{ opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * 90}px) scale(${0.9 + p * 0.1})`, ...style }}>{children}</div>;
};

const lab: React.CSSProperties = { font: `700 30px/1.2 ${MONO}`, letterSpacing: "0.06em", textTransform: "uppercase" };

/** The 1080x1920 share card, same layout as the real one, with the fake data. */
const ShareCard: React.FC = () => {
  const top3 = (xs: string[]) =>
    xs.slice(0, 3).map((x, i) => (
      <div key={x} style={{ font: `700 48px/1.5 ${DISPLAY}`, letterSpacing: "-0.02em", whiteSpace: "nowrap" }}>
        <span style={{ marginRight: 22 }}>{i + 1}</span>
        {x}
      </div>
    ));
  const tiles = [
    [String(DATA.hours), "Hours with Claude"],
    [DATA.prompts.toLocaleString("en-US"), "Prompts sent"],
    [String(DATA.activeDays), "Days active"],
    [`Top ${DATA.topPct}%`, "of Claude Code users"],
  ];
  return (
    <div style={{ width: 1080, height: 1920, background: C.orange, color: C.ink, padding: "100px 80px", position: "relative", overflow: "hidden", boxSizing: "border-box" }}>
      <div style={{ position: "absolute", right: -120, top: -150, width: 520, height: 520, borderRadius: "50%", background: "#2a1d18" }} />
      <div style={{ position: "absolute", right: 70, top: 70 }}>
        <Glyph k={ME.key} size={190} color={C.cream} />
      </div>
      <CardBlock i={0}>
        <div style={lab}>Claude Wrapped 2026</div>
        <div style={{ font: `800 104px/0.98 ${DISPLAY}`, letterSpacing: "-0.04em", marginTop: 26 }}>
          {DATA.name}'s year
          <br />
          with Claude
        </div>
      </CardBlock>
      <CardBlock i={1} style={{ marginTop: 70 }}>
        <div style={{ background: C.ink, color: C.cream, borderRadius: 40, padding: "54px 56px" }}>
          <div style={lab}>My Claude personality</div>
          <div style={{ font: `800 128px/1 ${DISPLAY}`, letterSpacing: "-0.04em", margin: "26px 0 28px", whiteSpace: "nowrap" }}>{ME.name}</div>
          <div style={{ font: `500 34px/1.2 ${MONO}`, opacity: 0.9 }}>{ME.tagline}</div>
        </div>
      </CardBlock>
      <CardBlock i={2} style={{ display: "flex", marginTop: 70 }}>
        <div style={{ flex: 1 }}>
          <div style={{ ...lab, marginBottom: 22 }}>Top models</div>
          {top3(DATA.models.map((m) => m.name))}
        </div>
        <div style={{ flex: 1.2 }}>
          <div style={{ ...lab, marginBottom: 22 }}>Top skills</div>
          {top3(DATA.skills.map((s) => "/" + s.name))}
        </div>
      </CardBlock>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 30, marginTop: 70 }}>
        {tiles.map(([n, l], i) => (
          <CardBlock key={l} i={3 + i}>
            <div style={{ background: "rgba(22,20,18,0.09)", borderRadius: 30, padding: "36px 40px" }}>
              <div style={{ font: `800 104px/1 ${DISPLAY}`, letterSpacing: "-0.04em" }}>{n}</div>
              <div style={{ ...lab, fontSize: 26, marginTop: 20 }}>{l}</div>
            </div>
          </CardBlock>
        ))}
      </div>
      <CardBlock i={8} style={{ position: "absolute", left: 80, right: 80, bottom: 90 }}>
        <div style={{ borderTop: "3px solid rgba(22,20,18,.3)", paddingTop: 34, display: "flex", justifyContent: "space-between", ...lab }}>
          <span>Made with</span>
          <span style={{ textTransform: "none" }}>/claude-wrapped</span>
        </div>
      </CardBlock>
    </div>
  );
};

/** Beats 72-78: the card builds itself and tilts in 3D with a shine across it. */
export const CardScene: React.FC = () => {
  const f = useCurrentFrame();
  const s = slam(f, 0);
  const ry = interpolate(s, [0, 1], [-50, -12]) + interpolate(f, [0, beat(6)], [0, 20], clamp);
  const rx = interpolate(s, [0, 1], [25, 8]) - interpolate(f, [0, beat(6)], [0, 6], clamp);
  const shine = interpolate(f, [beat(3), beat(4.2)], [-0.6, 1.6], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const SC = 0.7;
  return (
    <AbsoluteFill style={{ perspective: 2600, alignItems: "center", justifyContent: "center" }}>
      <Col top={120} style={{ alignItems: "center" }}>
        <Kicker at={beat(0.5)}>{"Then you get this ↓"}</Kicker>
      </Col>
      <div
        style={{
          width: 1080 * SC,
          height: 1920 * SC,
          marginTop: 60,
          transform: `rotateY(${ry}deg) rotateX(${rx}deg) scale(${interpolate(s, [0, 1], [0.6, 1])})`,
          transformStyle: "preserve-3d",
          borderRadius: 36,
          overflow: "hidden",
          boxShadow: "0 60px 140px rgba(0,0,0,.6)",
          opacity: Math.min(1, f / 4),
        }}
      >
        <div style={{ transform: `scale(${SC})`, transformOrigin: "0 0" }}>
          <ShareCard />
        </div>
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `linear-gradient(105deg, transparent ${shine * 100 - 18}%, rgba(255,255,255,.55) ${shine * 100}%, transparent ${shine * 100 + 18}%)`,
            mixBlendMode: "soft-light",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

/** Beats 78-84: three fast lines, one every two beats, using remocn's SpringScaleIn. */
export const ThreeHits: React.FC = () => {
  const hits: { lines: string[]; sub: string; color: string }[] = [
    { lines: ["One command."], sub: "/claude-wrapped", color: C.lime },
    { lines: ["Runs on", "your computer."], sub: "your local Claude history", color: C.sky },
    { lines: ["Nothing", "uploaded."], sub: "no API key · no account · no network", color: C.pink },
  ];
  return (
    <AbsoluteFill>
      {hits.map((h, i) => (
        <Sequence key={i} from={beat(i * 2)} durationInFrames={beat(2)}>
          <Hit {...h} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};

const Hit: React.FC<{ lines: string[]; sub: string; color: string }> = ({ lines, sub, color }) => {
  const f = useCurrentFrame();
  const out = prog(f, beat(1.8), beat(0.2), easeIn);
  const top = 880 - lines.length * 70;
  return (
    <AbsoluteFill style={{ opacity: 1 - out, transform: `scale(${1 + out * 0.15})` }}>
      {lines.map((l, i) => (
        <div key={l} style={{ position: "absolute", left: 0, right: 0, top: top + i * 150, height: 150 }}>
          <Sequence from={i * 4} layout="none">
            <SpringScaleIn className="nowrap" text={l} fontSize={130} fontWeight={800} color={i === lines.length - 1 ? color : C.fg} staggerDelay={3} scaleFrom={1.8} />
          </Sequence>
        </div>
      ))}
      <Col top={top + lines.length * 150 + 40} style={{ alignItems: "center" }}>
        <Rise at={8} dist={30}>
          <div style={{ font: `500 38px/1.2 ${MONO}`, color: C.fg, opacity: 0.8 }}>{sub}</div>
        </Rise>
      </Col>
    </AbsoluteFill>
  );
};

export const REPO = "github.com/oreydelman/claude-wrapped";

/** Beats 84-90: the call to action. */
export const Outro: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const bob = Math.sin(f / 5) * 14;
  const end = interpolate(f, [dur - 10, dur], [1, 0], clamp);
  return (
    <AbsoluteFill style={{ opacity: end }}>
      <Col top={420} style={{ alignItems: "center" }}>
        <Slam at={0} size={230} style={{ transformOrigin: "50% 60%" }}>
          Get yours.
        </Slam>
        <Rise at={6} style={{ marginTop: 30 }}>
          <svg width="90" height="110" viewBox="0 0 90 110" style={{ transform: `translateY(${bob}px)` }}>
            <path d="M45 6v86M12 62l33 34 33-34" fill="none" stroke={C.orange} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Rise>
        <Rise at={beat(1)} style={{ marginTop: 50 }}>
          <Term width={880}>
            <span style={{ color: C.orange }}>&gt; </span>/claude-wrapped
            <Cursor />
          </Term>
        </Rise>
        <Rise at={beat(1.8)} style={{ marginTop: 50 }}>
          <div style={{ font: `700 36px/1 ${MONO}`, color: C.ink, background: C.fg, padding: "24px 36px", borderRadius: 999 }}>{REPO}</div>
        </Rise>
        <Rise at={beat(2.6)} style={{ marginTop: 50 }}>
          <div style={{ font: `500 30px/1.4 ${MONO}`, color: C.fg, opacity: 0.75, textAlign: "center" }}>A free Claude Code skill. Clone it, then ask for your Claude Wrapped.</div>
        </Rise>
      </Col>
      <Col top={1680} style={{ alignItems: "center" }}>
        <Rise at={beat(3)}>
          <div style={{ font: `500 22px/1.3 ${MONO}`, color: C.fg, opacity: 0.45, textAlign: "center" }}>Unofficial fan project. Not affiliated with Anthropic or Spotify. Data shown is made up.</div>
        </Rise>
      </Col>
    </AbsoluteFill>
  );
};
