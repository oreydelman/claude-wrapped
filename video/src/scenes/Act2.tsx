import { AbsoluteFill, Easing, interpolate, Sequence, useCurrentFrame } from "remotion";
import { RollingNumber } from "@/components/remocn/rolling-number";
import { Typewriter } from "@/components/remocn/typewriter";
import { C, DISPLAY, MONO, accent, beat, clamp, easeOut, kick, prog, slam } from "../theme";
import { Col, Kicker, Rise, Slam, Term } from "../ui";
import { DATA } from "../data";

/** remocn's RollingNumber, timed to land on a given frame and kick when it does. */
const Counter: React.FC<{ to: number; at: number; land: number; dur: number; size: number; color?: string; height?: number }> = ({
  to,
  at,
  land,
  dur,
  size,
  color = C.fg,
  height,
}) => {
  const f = useCurrentFrame();
  const len = dur - at;
  const speed = (len * 0.8) / Math.max(1, land - at);
  const k = kick(f, land, 14);
  const pop = interpolate(f - land, [0, 3, 10], [1, 1.06, 1], clamp);
  return (
    <div style={{ position: "relative", height: height ?? size * 1.15, transform: `translate(${k.x}px, ${k.y}px) scale(${pop})`, transformOrigin: "0% 50%" }}>
      <Sequence from={at} durationInFrames={len} layout="none">
        <RollingNumber to={to} fontSize={size} color={color} speed={speed} fontFamily={DISPLAY} align="flex-start" />
      </Sequence>
    </div>
  );
};

/** Beats 16-21. */
export const Hours: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const ac = accent("violet");
  return (
    <AbsoluteFill>
      <Col top={470}>
        <Kicker at={0}>This year you spent</Kicker>
        <div style={{ marginTop: 30, marginLeft: -12 }}>
          <Counter to={DATA.hours} at={4} land={beat(2.5)} dur={dur} size={420} color={C.fg} height={440} />
        </div>
        <Slam at={beat(1)} size={130} color={ac}>
          hours
        </Slam>
        <Slam at={beat(1.5)} size={130}>
          with Claude.
        </Slam>
        <Rise at={beat(3.2)} style={{ marginTop: 60 }}>
          <div style={{ font: `500 40px/1.3 ${MONO}`, color: C.fg, opacity: 0.8 }}>That's {Math.round(DATA.hours / 24)} full days. Nonstop.</div>
        </Rise>
      </Col>
      <Flash at={beat(2.5)} f={f} />
    </AbsoluteFill>
  );
};

const Flash: React.FC<{ at: number; f: number; color?: string }> = ({ at, f, color = "#fff" }) => (
  <AbsoluteFill style={{ background: color, opacity: interpolate(f - at, [0, 1, 6], [0, 0.18, 0], clamp), pointerEvents: "none" }} />
);

/** Beats 21-26: two counters racing. */
export const Prompts: React.FC<{ dur: number }> = ({ dur }) => {
  const f = useCurrentFrame();
  const ac = accent("sky");
  const row = (label: string, n: number, at: number, land: number, color: string) => (
    <div style={{ marginBottom: 70 }}>
      <div style={{ marginLeft: -8 }}>
        <Counter to={n} at={at} land={land} dur={dur} size={250} color={color} height={270} />
      </div>
      <Slam at={at + 4} size={90}>
        {label}
      </Slam>
    </div>
  );
  return (
    <AbsoluteFill>
      <Col top={420}>
        <Kicker at={0} style={{ marginBottom: 50 }}>
          You and Claude, by the numbers
        </Kicker>
        {row("prompts sent", DATA.prompts, 2, beat(2.6), C.fg)}
        {row("sessions", DATA.sessions, beat(0.5), beat(3), ac)}
        <Rise at={beat(3.5)}>
          <div
            style={{
              display: "inline-block",
              padding: "18px 34px",
              borderRadius: 999,
              background: ac,
              color: C.ink,
              font: `700 38px/1 ${MONO}`,
              transform: `rotate(-3deg)`,
            }}
          >
            ≈ {Math.round(DATA.prompts / DATA.activeDays)} prompts a day
          </div>
        </Rise>
      </Col>
      <Flash at={beat(3)} f={f} />
    </AbsoluteFill>
  );
};

/** Beats 26-31: the first prompt of the year, typed out, then a sticker. */
export const FirstPrompt: React.FC = () => {
  const f = useCurrentFrame();
  const st = slam(f, beat(3));
  return (
    <AbsoluteFill>
      <Col top={430}>
        <Kicker at={0}>Your first prompt of 2026</Kicker>
        <Slam at={2} size={120} style={{ marginTop: 26 }}>
          January 6,
        </Slam>
        <Slam at={beat(0.5)} size={120}>
          {DATA.firstPromptTime}
        </Slam>
        <Rise at={beat(1)} style={{ marginTop: 70 }}>
          <Term width={908}>
            <div style={{ display: "flex", alignItems: "center", height: 80 }}>
              <span style={{ color: C.orange, marginRight: 18 }}>&gt;</span>
              <div style={{ position: "relative", height: 80, flex: 1 }}>
                <Sequence from={beat(1.4)} layout="none">
                  <TypewriterLeft text={DATA.firstPrompt} />
                </Sequence>
              </div>
            </div>
          </Term>
        </Rise>
      </Col>
      <div
        style={{
          position: "absolute",
          right: 90,
          top: 1180,
          transform: `scale(${interpolate(st, [0, 1], [2.6, 1])}) rotate(${interpolate(st, [0, 1], [-30, -8])}deg)`,
          opacity: f >= beat(3) ? 1 : 0,
          padding: "22px 40px",
          background: C.sun,
          color: C.ink,
          borderRadius: 16,
          font: `800 64px/1 ${DISPLAY}`,
          letterSpacing: "-0.03em",
          boxShadow: "0 18px 40px rgba(0,0,0,.45)",
        }}
      >
        we've all been there
      </div>
    </AbsoluteFill>
  );
};

/** remocn's Typewriter, left-aligned inside the terminal. */
const TypewriterLeft: React.FC<{ text: string }> = ({ text }) => (
  <Typewriter text={text} justify="flex-start" fontSize={52} color={C.fg} cursorColor={C.orange} charsPerSecond={14} fontWeight={500} />
);

/** Beats 31-36: model names spin like a reel and lock on the winner. */
export const TopModel: React.FC = () => {
  const f = useCurrentFrame();
  const names = DATA.models.map((m) => m.name);
  const reel = [...Array(5)].flatMap(() => names);
  const target = reel.length - names.length; // lands on names[0] in the last loop
  const land = beat(2.4);
  const p = interpolate(f, [4, land], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const pos = p * target;
  const ITEM = 190;
  const k = kick(f, land, 16);
  const ac = accent("orange");
  const locked = f >= land;
  const top = DATA.models[0];
  return (
    <AbsoluteFill>
      <Col top={430}>
        <Kicker at={0}>Your #1 model</Kicker>
      </Col>
      <div
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 560,
          height: ITEM * 3,
          overflow: "hidden",
          WebkitMaskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)",
          transform: `translate(${k.x}px, ${k.y}px)`,
        }}
      >
        {reel.map((n, i) => {
          const y = (i - pos + 1) * ITEM;
          if (y < -ITEM || y > ITEM * 3) return null;
          const d = Math.abs(i - pos);
          const isWin = locked && i === target;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: 86,
                top: y,
                height: ITEM,
                display: "flex",
                alignItems: "center",
                font: `800 ${isWin ? 170 : 150}px/1 ${DISPLAY}`,
                letterSpacing: "-0.05em",
                color: isWin ? ac : C.fg,
                opacity: Math.max(0.15, 1 - d * 0.7),
                filter: !locked && p < 0.97 ? `blur(${Math.min(10, (1 - p) * 14)}px)` : undefined,
                whiteSpace: "nowrap",
              }}
            >
              {n}
            </div>
          );
        })}
      </div>
      <Col top={1200}>
        <Rise at={land + 4}>
          <div style={{ font: `700 46px/1.2 ${DISPLAY}`, color: C.fg }}>
            {Math.round(top.share * 100)}% of your messages
          </div>
        </Rise>
        <div style={{ display: "flex", height: 34, borderRadius: 17, overflow: "hidden", marginTop: 30, gap: 6 }}>
          {DATA.models.map((m, i) => {
            const g = prog(f, land + 8 + i * 2, 14);
            const cols = [ac, C.fg, "#9b8cff", "#55C6F5", "#666"];
            return <div key={m.name} style={{ flex: `${m.share * g} 0 0`, background: cols[i], borderRadius: 6 }} />;
          })}
        </div>
      </Col>
    </AbsoluteFill>
  );
};

/** Beats 36-40: top skills as bars shooting out. */
export const Skills: React.FC = () => {
  const f = useCurrentFrame();
  const max = DATA.skills[0].count;
  const ac = accent("pink");
  return (
    <AbsoluteFill>
      <Col top={430}>
        <Kicker at={0}>Your top skills</Kicker>
        <Slam at={2} size={120} style={{ marginTop: 26, marginBottom: 70 }}>
          On repeat.
        </Slam>
        {DATA.skills.map((s, i) => {
          const at = beat(0.6) + i * beat(0.33);
          const g = prog(f, at, 16, Easing.out(Easing.back(1.4)));
          const n = Math.round(interpolate(f, [at, at + 16], [0, s.count], clamp));
          return (
            <div key={s.name} style={{ marginBottom: 40, opacity: f >= at ? 1 : 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", font: `700 42px/1 ${MONO}`, color: C.fg, marginBottom: 14 }}>
                <span>
                  <span style={{ opacity: 0.5 }}>{i + 1}</span> /{s.name}
                </span>
                <span style={{ opacity: 0.75 }}>{n}×</span>
              </div>
              <div style={{ height: 40, borderRadius: 20, background: "rgba(255,255,255,0.1)" }}>
                <div style={{ height: "100%", width: `${(s.count / max) * 100 * g}%`, borderRadius: 20, background: i === 0 ? ac : C.fg }} />
              </div>
            </div>
          );
        })}
      </Col>
    </AbsoluteFill>
  );
};

/** One reel digit that spins `turns` times before settling. */
const Digit: React.FC<{ d: string; at: number; land: number; turns: number; size: number }> = ({ d, at, land, turns, size }) => {
  const f = useCurrentFrame();
  const n = parseInt(d, 10);
  if (Number.isNaN(n)) return <span>{d}</span>;
  const p = interpolate(f, [at, land], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const pos = p * (turns * 10 + n);
  const h = size * 1.05;
  return (
    <span style={{ display: "inline-block", height: h, overflow: "hidden", verticalAlign: "top" }}>
      <span style={{ display: "block", transform: `translateY(${-(pos % 10) * h}px)`, filter: p < 0.95 ? `blur(${(1 - p) * 6}px)` : undefined }}>
        {[...Array(11)].map((_, i) => (
          <span key={i} style={{ display: "block", height: h, lineHeight: `${h}px` }}>
            {i % 10}
          </span>
        ))}
      </span>
    </span>
  );
};

/** Beats 40-45: latest night, then the hour-of-day chart lights up at night. */
export const LateNight: React.FC = () => {
  const f = useCurrentFrame();
  const land = beat(2);
  const k = kick(f, land, 16);
  const ac = accent("night");
  const hours = DATA.clock;
  const max = Math.max(...hours);
  return (
    <AbsoluteFill>
      <Col top={430}>
        <Kicker at={0}>Your latest night</Kicker>
        <div
          style={{
            marginTop: 30,
            font: `800 300px/1 ${DISPLAY}`,
            letterSpacing: "-0.05em",
            color: C.fg,
            display: "flex",
            alignItems: "flex-start",
            transform: `translate(${k.x}px, ${k.y}px)`,
          }}
        >
          <Digit d="3" at={2} land={land - 6} turns={2} size={300} />
          <span style={{ color: ac }}>:</span>
          <Digit d="4" at={2} land={land - 3} turns={3} size={300} />
          <Digit d="7" at={2} land={land} turns={4} size={300} />
          <span style={{ fontSize: 120, marginTop: 30, marginLeft: 20, opacity: f >= land ? 1 : 0.25 }}>AM</span>
        </div>
        <Rise at={land + 2} style={{ marginTop: 10 }}>
          <div style={{ font: `700 48px/1.2 ${DISPLAY}`, color: C.fg }}>
            And it wasn't a one-off.
          </div>
        </Rise>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 340, marginTop: 70 }}>
          {hours.map((v, i) => {
            const at = beat(2.6) + i * 1;
            const g = prog(f, at, 12, Easing.out(Easing.back(1.6)));
            const night = i >= 21 || i <= 3;
            return (
              <div
                key={i}
                style={{
                  flex: 1,
                  height: `${(v / max) * 100 * g}%`,
                  minHeight: g > 0 ? 6 : 0,
                  borderRadius: 8,
                  background: night ? ac : "rgba(255,255,255,0.28)",
                  boxShadow: night && g > 0.9 ? `0 0 30px ${ac}` : undefined,
                }}
              />
            );
          })}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", font: `500 28px/1 ${MONO}`, color: C.fg, opacity: 0.6, marginTop: 16 }}>
          <span>12 AM</span>
          <span>6 AM</span>
          <span>12 PM</span>
          <span>6 PM</span>
          <span>11 PM</span>
        </div>
        <Rise at={beat(4)} style={{ marginTop: 40 }}>
          <div style={{ font: `700 40px/1.25 ${MONO}`, color: ac }}>{DATA.nightShare}% of your prompts landed after 9 PM</div>
        </Rise>
      </Col>
    </AbsoluteFill>
  );
};

export { easeOut };
