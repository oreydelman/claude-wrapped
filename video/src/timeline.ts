import { beat } from "./theme";

/** Frames (global) where the big hits land. The music script reads these too. */
export const HITS = {
  title: beat(8) + 0, // ImpactShake starts 7 frames early so it lands on the beat
  reveal: beat(64) + 7,
  outro: beat(84),
};
