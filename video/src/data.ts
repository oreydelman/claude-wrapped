import catalog from "./archetypes.json";

// Fake but plausible numbers for the promo. Nothing here is anyone's real history.
export const DATA = {
  name: "Alex",
  hours: 412,
  prompts: 24906,
  sessions: 1873,
  activeDays: 214,
  firstPrompt: "fix this bug pls",
  firstPromptTime: "9:14 AM",
  nightShare: 62,
  topPct: 2,
  genre: "Building apps & sites",
  models: [
    { name: "Opus 5.5", share: 0.58 },
    { name: "Sonnet 5.5", share: 0.21 },
    { name: "Fable 5.2", share: 0.11 },
    { name: "Haiku 5.5", share: 0.06 },
    { name: "Opus 5", share: 0.04 },
  ],
  skills: [
    { name: "frontend-design", count: 212 },
    { name: "code-review", count: 160 },
    { name: "deploy", count: 88 },
    { name: "pdf", count: 41 },
    { name: "linkedin-post", count: 30 },
  ],
  // Prompts by hour of day, midnight first: heavy after 9 PM.
  clock: [300, 260, 190, 120, 30, 8, 6, 12, 40, 70, 90, 110, 95, 100, 120, 130, 140, 150, 170, 210, 260, 330, 380, 360],
  personality: "owl",
  runnerUp: "The Night-Shift Founder",
};

export type Archetype = { key: string; name: string; colors: string[]; tagline: string };
export const ARCHETYPES: Archetype[] = (catalog as { archetypes: Archetype[] }).archetypes.map((a) => ({
  key: a.key,
  name: a.name,
  colors: a.colors,
  tagline: a.tagline,
}));
export const ME = ARCHETYPES.find((a) => a.key === DATA.personality)!;
