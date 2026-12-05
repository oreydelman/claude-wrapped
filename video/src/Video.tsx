import { Audio } from "@remotion/media";
import { AbsoluteFill, Sequence, staticFile } from "remotion";
import { Backdrop, Grain, Vignette, type Mood } from "./Backdrop";
import { HookBut, HookSpotify, TerminalDive, TitleReveal } from "./scenes/Act1";
import { FirstPrompt, Hours, LateNight, Prompts, Skills, TopModel } from "./scenes/Act2";
import { PersonalityWall, Reveal, Studied } from "./scenes/Act3";
import { CardScene, Outro, ThreeHits } from "./scenes/Act4";
import { DISPLAY, TOTAL_BEATS, beat } from "./theme";

const MOODS: Mood[] = [
  { at: 0, mood: "rainbow", amp: 0.55 },
  { at: 4, mood: "rainbow", amp: 0.4 },
  { at: 7.2, mood: "rainbow", amp: 0 },
  { at: 8, mood: "orange", amp: 1.6 },
  { at: 9, mood: "orange", amp: 1 },
  { at: 12, mood: "rainbow", amp: 0.6 },
  { at: 16, mood: "violet" },
  { at: 21, mood: "sky" },
  { at: 26, mood: "forest" },
  { at: 31, mood: "orange" },
  { at: 36, mood: "pink" },
  { at: 40, mood: "night" },
  { at: 45, mood: "night", amp: 0.3 },
  { at: 49, mood: "rainbow", amp: 0.75 },
  { at: 57, mood: "violet", amp: 0.5 },
  { at: 64, mood: "owl", amp: 1.5 },
  { at: 65, mood: "owl", amp: 1 },
  { at: 72, mood: "orange" },
  { at: 78, mood: "lime", amp: 1.2 },
  { at: 80, mood: "sky", amp: 1.2 },
  { at: 82, mood: "pink", amp: 1.2 },
  { at: 84, mood: "orange", amp: 1.4 },
  { at: 85, mood: "orange", amp: 1 },
];

type Scene = { from: number; to: number; el: (dur: number) => React.ReactNode; lead?: number };
const SCENES: Scene[] = [
  { from: 0, to: 4, el: () => <HookSpotify /> },
  { from: 4, to: 8, el: () => <HookBut /> },
  { from: 8, to: 12, el: () => <TitleReveal />, lead: 7 },
  { from: 12, to: 16, el: () => <TerminalDive /> },
  { from: 16, to: 21, el: (d) => <Hours dur={d} /> },
  { from: 21, to: 26, el: (d) => <Prompts dur={d} /> },
  { from: 26, to: 31, el: () => <FirstPrompt /> },
  { from: 31, to: 36, el: () => <TopModel /> },
  { from: 36, to: 40, el: () => <Skills /> },
  { from: 40, to: 45, el: () => <LateNight /> },
  { from: 45, to: 49, el: () => <Studied /> },
  { from: 49, to: 64, el: () => <PersonalityWall /> },
  { from: 64, to: 72, el: () => <Reveal /> },
  { from: 72, to: 78, el: () => <CardScene /> },
  { from: 78, to: 84, el: () => <ThreeHits /> },
  { from: 84, to: TOTAL_BEATS, el: (d) => <Outro dur={d} /> },
];

export const ClaudeWrappedVideo: React.FC<{ music: boolean }> = ({ music }) => (
  <AbsoluteFill style={{ ["--font-geist-sans" as string]: DISPLAY, fontFamily: DISPLAY, backgroundColor: "#0d0c12" }}>
    <style>{".nowrap{white-space:nowrap}"}</style>
    <Backdrop moods={MOODS} />
    <Vignette />
    {SCENES.map((s, i) => {
      const lead = s.lead ?? 0;
      const from = beat(s.from) - lead;
      const dur = beat(s.to) - from;
      return (
        <Sequence key={i} from={from} durationInFrames={dur} name={`b${s.from}`}>
          {s.el(dur)}
        </Sequence>
      );
    })}
    <Grain />
    {music ? <Audio src={staticFile("music.wav")} /> : null}
  </AbsoluteFill>
);
