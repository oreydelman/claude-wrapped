// Share-card building blocks. ONE source of truth for node (story validation, menus, fallback) and the page:
// the build inlines this file into template.html with the `export ` keywords stripped, so keep it plain
// top-level declarations with no imports and no names that could clash with the template (all prefixed card*/CARD_*).
//
// A card = { layout, blocks: [ids], theme, caption }. Claude picks them; the validator only allows what is here.

export const CARD_LAYOUTS = {
  grid:    { min: 3, max: 5, vibe: 'Tidy tiles. The safe, balanced choice; first tile is the biggest.' },
  hero:    { min: 3, max: 5, vibe: 'One giant number with the rest as a quiet strip. Best when one stat is truly remarkable.' },
  receipt: { min: 4, max: 5, vibe: 'A paper receipt with dotted leaders and a barcode. Playful; best for a long, varied list.' },
  stack:   { min: 3, max: 4, vibe: 'Bold full-width rows, big numbers on one side. Punchy; best for 3-4 strong numbers.' },
  poster:  { min: 3, max: 4, vibe: 'The personality symbol is the star, stats are small chips. Most shareable; best for a strong persona.' },
};
export const CARD_THEMES = ['orange', 'violet', 'ink', 'pink', 'lime', 'sky', 'sun', 'forest'];
export const CARD_CAPTION_MAX = 90;

const cardFmt = n => Math.round(n || 0).toLocaleString('en-US');
const cardShort = n => { n = n || 0; const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : a >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : a >= 1e4 ? Math.round(n / 1e3) + 'K' : a >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'K' : cardFmt(n); };
const cardPct = x => Math.round(x * 100) + '%';
const cardPick = (lang, en, he) => (lang === 'he' ? he : en);

// Each block: metric = the profile.json metric whose z-score says "this is unusual for you" (null = basic volume stat),
// basic = a headline volume stat, get(D, lang) -> { v, label, kind? } or null when the data does not support it.
export const CARD_BLOCKS = {
  hours: { basic: true, metric: null, get: (D, l) => { const T = D.totals || {}, h = T.activeHours || 0; if (!(T.minutes || h)) return null;
    return h < 2 ? { v: cardFmt(Math.max(1, T.minutes || Math.round(h * 60))), label: cardPick(l, 'minutes with Claude', 'דקות עם Claude') } : { v: cardFmt(h), label: cardPick(l, 'hours with Claude', 'שעות עם Claude') }; } },
  prompts: { basic: true, metric: null, get: (D, l) => (D.totals?.prompts > 0 ? { v: cardFmt(D.totals.prompts), label: cardPick(l, 'prompts sent', 'פרומפטים נשלחו') } : null) },
  days: { basic: true, metric: null, get: (D, l) => (D.totals?.activeDays > 0 ? { v: cardFmt(D.totals.activeDays), label: cardPick(l, 'days active', 'ימי פעילות') } : null) },
  streak: { metric: 'streak_share', get: (D, l) => (D.totals?.longestStreak >= 3 ? { v: cardFmt(D.totals.longestStreak), label: cardPick(l, 'day streak', 'ימים ברצף') } : null) },
  band: { metric: 'intensity', get: (D, l) => { const b = D.value?.topBand; if (!b || b.suppressed || b.low == null) return null;
    return { v: cardPick(l, `Top ${b.low}-${b.high}%`, `טופ ${b.low}-${b.high}%`), label: cardPick(l, 'estimate, Claude Code users', 'הערכה, משתמשי Claude Code'), kind: 'text' }; } },
  tokens: { metric: 'intensity', get: (D, l) => (D.totals?.tokens > 0 ? { v: cardShort(D.totals.tokens), label: cardPick(l, 'tokens processed', 'טוקנים שעובדו') } : null) },
  commits: { metric: 'commit_rate', get: (D, l) => (D.totals?.commits > 0 ? { v: cardFmt(D.totals.commits), label: cardPick(l, 'commits shipped', 'קומיטים שיצאו לדרך') } : null) },
  subagents: { metric: 'delegation', get: (D, l) => (D.totals?.subagents > 0 ? { v: cardFmt(D.totals.subagents), label: cardPick(l, 'subagents recruited', 'סוכני משנה שגויסו') } : null) },
  topModel: { metric: 'model_loyalty', get: (D, l) => (D.models?.[0]?.name ? { v: D.models[0].name, label: cardPick(l, 'top model', 'המודל המוביל'), kind: 'latin' } : null) },
  longest: { metric: 'session_length', get: (D, l) => { const m = D.longestSession?.minutes; if (!(m >= 30)) return null; const h = (m / 60).toFixed(1).replace(/\.0$/, '');
    return { v: cardPick(l, h + 'h', h + ' ש׳'), label: cardPick(l, 'longest session', 'הסשן הארוך ביותר'), kind: 'text' }; } },
  nightShare: { metric: 'night_share', get: (D, l) => { const s = D.extras?.rhythm?.clock?.nightShare; return s >= 0.05 ? { v: cardPct(s), label: cardPick(l, 'of prompts after dark', 'מהפרומפטים אחרי החשכה') } : null; } },
  peakHour: { metric: 'hour_focus', get: (D, l) => (D.clock?.peakLabel ? { v: D.clock.peakLabel, label: cardPick(l, 'your peak hour', 'שעת השיא'), kind: 'latin' } : null) },
  promptShift: { metric: 'prompt_growth', get: (D, l) => { const e = D.extras?.prompts?.early?.medianWords, t = D.extras?.prompts?.late?.medianWords; if (D.extras?.prompts?.thin || !(e > 0 && t > 0) || e === t) return null;
    return { v: `${Math.round(e)}→${Math.round(t)}`, label: cardPick(l, 'words per prompt, then vs now', 'מילים לפרומפט: אז והיום'), kind: 'latin' }; } },
  ghosts: { metric: 'mcp_breadth', get: (D, l) => { const g = D.extras?.inventory?.counts?.ghosts; return g > 0 ? { v: cardFmt(g), label: cardPick(l, 'tools set up, never used', 'כלים שהוגדרו ולא נוצלו') } : null; } },
  projects: { metric: 'project_spread', get: (D, l) => (D.totals?.projects > 1 ? { v: cardFmt(D.totals.projects), label: cardPick(l, 'projects touched', 'פרויקטים בתנועה') } : null) },
  biggestDay: { metric: 'burstiness', get: (D, l) => (D.biggestDay?.prompts > 0 ? { v: cardFmt(D.biggestDay.prompts), label: cardPick(l, 'prompts on your biggest day', 'פרומפטים ביום העמוס ביותר') } : null) },
  please: { metric: 'politeness', get: (D, l) => (D.receipts?.please > 0 ? { v: cardFmt(D.receipts.please), label: cardPick(l, 'times you said please', 'פעמים של ״בבקשה״') } : null) },
  interrupts: { metric: 'interrupt_rate', get: (D, l) => (D.receipts?.interrupts > 4 ? { v: cardFmt(D.receipts.interrupts), label: cardPick(l, 'mid-answer Esc presses', 'לחיצות Esc באמצע תשובה') } : null) },
  mistake: { metric: 'pushback_rate', get: (D, l) => { const c = D.extras?.mistakes?.top?.count; return c >= 3 ? { v: cardFmt(c), label: cardPick(l, 'repeats of your top mistake', 'חזרות על הטעות הנפוצה') } : null; } },
  chats: { metric: null, get: (D, l) => (D.chat?.conversations > 0 ? { v: cardFmt(D.chat.conversations), label: cardPick(l, 'chats in the Claude app', 'שיחות באפליקציית Claude') } : null) },
  genre: { metric: 'usecase_focus', get: (D, l) => { const g = (D.useCases || []).find(u => u.name !== 'Everything else'); return g ? { v: g.name, label: cardPick(l, 'top genre', 'הז׳אנר המוביל'), kind: 'genre' } : null; } },
};

export function cardBlockValue(id, D, lang) { const b = CARD_BLOCKS[id]; if (!b) return null; try { const r = b.get(D || {}, lang || 'en'); return r && r.v != null && String(r.v) !== '' ? r : null; } catch { return null; } }
export function cardAvailable(D, lang) { return Object.keys(CARD_BLOCKS).filter(id => cardBlockValue(id, D, lang)); }
// Small stable hash so the same person always gets the same fallback card, and different people differ.
export function cardSeed(str) { let h = 2166136261; for (const c of String(str)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
