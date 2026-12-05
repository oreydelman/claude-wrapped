import { Composition, getStaticFiles } from "remotion";
import { ClaudeWrappedVideo } from "./Video";
import { FPS, H, TOTAL_BEATS, W, beat } from "./theme";

export const RemotionRoot: React.FC = () => {
  const music = getStaticFiles().some((f) => f.name === "music.wav");
  return (
    <Composition
      id="ClaudeWrapped"
      component={ClaudeWrappedVideo}
      durationInFrames={beat(TOTAL_BEATS)}
      fps={FPS}
      width={W}
      height={H}
      defaultProps={{ music }}
    />
  );
};
