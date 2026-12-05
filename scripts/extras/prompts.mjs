// "How your prompts changed": per-month structural stats of what you type, early-vs-late drift, language mix, voice.
// Language-agnostic: only structure (length, code fences, paths, questions, lists) plus a script-ratio language mix.
// Median is computed from merged word-count histograms, never from averaged medians.
export const name = 'prompts';

const HIST_CAP = 500;
const MIN_MONTH = 5;        // a month needs this many prompts to count as an "active month"
const RE_FENCE = /```/;
const RE_PATH = /(?:[A-Za-z]:[\\/]|~[\\/]|\.{1,2}[\\/])?[\w.@-]+(?:[\\/][\w.@-]+)+|\b[\w-]+\.(?:tsx?|jsx?|mjs|cjs|py|md|json|html?|css|ya?ml|sql|sh|rs|go|java|kt|swift|rb|php|txt|csv)\b/i;
const RE_LIST = /^\s*(?:[-*•]|\d{1,2}[.)])\s+\S/;
const RE_CONSTRAINT = /\d|`[^`]+`|"[^"\n]{2,}"|'[^'\n]{3,}'/;

const monthOf = day => day.slice(0, 7);
const newMonth = () => ({ n: 0, hist: {}, words: 0, code: 0, path: 0, q: 0, short: 0, list: 0, spec: 0, lang: { he: 0, en: 0, other: 0 } });

function langOf(s) {
  let he = 0, en = 0, ot = 0;
  for (let i = 0; i < s.length && i < 4000; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0x0590 && c <= 0x05ff) he++;
    else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) en++;
    else if (c > 0x2fff || (c >= 0x0370 && c <= 0x058f) || (c >= 0x0600 && c <= 0x06ff) || (c >= 0x0400 && c <= 0x04ff)) ot++;
  }
  const t = he + en + ot;
  if (!t) return 'en';
  if (he / t >= 0.5) return 'he';
  if (en / t >= 0.5) return 'en';
  return he >= en && he >= ot ? 'he' : en >= ot ? 'en' : 'other';
}

function specificity(words, hasPath, hasCode, hasList, text) {
  let p = 0;
  if (words >= 15) p += 1;
  if (words >= 40) p += 1;
  if (hasPath) p += 1;
  if (hasCode) p += 1;
  if (hasList) p += 1;
  if (RE_CONSTRAINT.test(text)) p += 0.5;
  return Math.min(1, p / 4);
}

export function sanitizeSnippet(s) {
  return String(s || '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '')
    .replace(/(?:[A-Za-z]:[\\/]|~[\\/]|\.{0,2}[\\/])[^\s"'`]+/g, '')
    .replace(/\b[0-9a-f]{12,}\b/gi, '')
    .replace(/\s+/g, ' ').trim().slice(0, 80);
}

export function create() {
  const months = {};
  let earliest = null, latest = null;
  return {
    onPrompt(e) {
      const text = (e.prompt || '').trim();
      if (!text || (e.isSlash && text === e.slashName)) return;
      const m = (months[monthOf(e.day)] ||= newMonth());
      const w = e.words || 0;
      m.n++; m.words += w;
      const b = Math.min(w, HIST_CAP); m.hist[b] = (m.hist[b] || 0) + 1;
      const code = RE_FENCE.test(text), path = RE_PATH.test(text);
      let listLines = 0; for (const ln of text.split('\n', 60)) if (RE_LIST.test(ln)) listLines++;
      const list = listLines >= 2;
      if (code) m.code++;
      if (path) m.path++;
      if (text.includes('?') || text.includes('؟')) m.q++;
      if (w <= 4) m.short++;
      if (list) m.list++;
      m.spec += specificity(w, path, code, list, text);
      m.lang[langOf(text)]++;
      if (w >= 3) {
        if (!earliest || e.ts < earliest.ts) earliest = { ts: e.ts, text: sanitizeSnippet(text), words: w };
        if (!latest || e.ts > latest.ts) latest = { ts: e.ts, text: sanitizeSnippet(text), words: w };
      }
    },
    result() { return { months, earliest, latest }; },
  };
}

export function merge(a, b) {
  const months = { ...a.months };
  for (const [k, v] of Object.entries(b.months)) {
    const t = (months[k] ||= newMonth());
    for (const f of ['n', 'words', 'code', 'path', 'q', 'short', 'list', 'spec']) t[f] += v[f];
    for (const [h, c] of Object.entries(v.hist)) t.hist[h] = (t.hist[h] || 0) + c;
    for (const l of ['he', 'en', 'other']) t.lang[l] += v.lang[l];
  }
  const earliest = !a.earliest ? b.earliest : !b.earliest ? a.earliest : (b.earliest.ts < a.earliest.ts ? b.earliest : a.earliest);
  const latest = !a.latest ? b.latest : !b.latest ? a.latest : (b.latest.ts > a.latest.ts ? b.latest : a.latest);
  return { months, earliest, latest };
}

function medianOf(hist, n) {
  if (!n) return 0;
  const keys = Object.keys(hist).map(Number).sort((x, y) => x - y);
  const half = (n + 1) / 2; let acc = 0;
  for (const k of keys) { acc += hist[k]; if (acc >= half) return k; }
  return keys.at(-1) || 0;
}

function summarize(m) {
  const n = m.n || 1;
  return {
    prompts: m.n, medianWords: medianOf(m.hist, m.n), meanWords: Math.round((m.words / n) * 10) / 10,
    codePct: m.code / n, pathPct: m.path / n, questionPct: m.q / n, shortPct: m.short / n, structuredPct: m.list / n,
    specificity: Math.round((m.spec / n) * 100) / 100,
  };
}

function combine(list) {
  const t = newMonth();
  for (const m of list) {
    for (const f of ['n', 'words', 'code', 'path', 'q', 'short', 'list', 'spec']) t[f] += m[f];
    for (const [h, c] of Object.entries(m.hist)) t.hist[h] = (t.hist[h] || 0) + c;
    for (const l of ['he', 'en', 'other']) t.lang[l] += m.lang[l];
  }
  return t;
}

export function voiceOf(s) {
  if (s.specificity >= 0.45 || s.medianWords >= 45 || (s.structuredPct >= 0.25 && s.medianWords >= 25)) return 'spec-writer';
  if (s.medianWords <= 7 && s.shortPct >= 0.35) return 'terse-director';
  if (s.questionPct >= 0.35) return 'questioner';
  if (s.pathPct >= 0.25) return 'file-pointer';
  if (s.medianWords >= 18) return 'storyteller';
  return 'collaborator';
}

export async function finalize(merged) {
  if (!merged) return null;
  const keys = Object.keys(merged.months).sort();
  const total = keys.reduce((a, k) => a + merged.months[k].n, 0);
  if (!total) return null;
  const all = combine(keys.map(k => merged.months[k]));
  const active = keys.filter(k => merged.months[k].n >= MIN_MONTH);
  const k3 = Math.max(1, Math.floor(active.length / 3));
  const earlyKeys = active.slice(0, k3), lateKeys = active.slice(-k3);
  const early = active.length >= 2 ? summarize(combine(earlyKeys.map(k => merged.months[k]))) : null;
  const late = active.length >= 2 ? summarize(combine(lateKeys.map(k => merged.months[k]))) : null;
  let trend = 'steady';
  if (early && late) {
    const r = (late.medianWords || 1) / (early.medianWords || 1);
    trend = r >= 1.35 ? 'longer' : r <= 0.74 ? 'shorter' : 'steady';
  }
  const tl = all.lang.he + all.lang.en + all.lang.other || 1;
  const voice = { overall: voiceOf(summarize(all)), early: early ? voiceOf(early) : null, late: late ? voiceOf(late) : null };
  return {
    total, activeMonths: active.length,
    thin: total < 30 || active.length < 2,
    months: keys.map(k => ({ month: k, ...summarize(merged.months[k]), active: merged.months[k].n >= MIN_MONTH })),
    overall: summarize(all), early, late, earlyMonths: earlyKeys, lateMonths: lateKeys,
    trend, voice, drift: voice.early && voice.late && voice.early !== voice.late ? { from: voice.early, to: voice.late } : null,
    langShare: { he: all.lang.he / tl, en: all.lang.en / tl, other: all.lang.other / tl },
    private: { examples: merged.earliest && merged.latest && merged.earliest.ts !== merged.latest.ts ? { earliest: { date: new Date(merged.earliest.ts).toISOString().slice(0, 10), text: merged.earliest.text }, latest: { date: new Date(merged.latest.ts).toISOString().slice(0, 10), text: merged.latest.text } } : null },
  };
}
