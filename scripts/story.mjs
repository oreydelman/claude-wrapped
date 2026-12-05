// Claude Wrapped: story = which personality, which slides, in what order, with what words.
// Claude (the model in the user's session) may write story.json; this module validates it and falls back
// to a deterministic story when it is missing or invalid. Offline, read-only, no network.
//
// story.json (written by Claude):
//   { "persona": { "key": "owl", "reason": "…{night_share}…", "evidenceMetrics": ["night_share","commit_rate"] },
//     "slides":  [ { "id": "cover" }, { "id": "clock", "sub": "…" }, { "id": "intro", "headline": "…" }, …, { "id": "summary" } ] }
// Rules: ids must exist and have data; text may not contain digits except inside {placeholders} that are
// resolved from profile.json (Claude writes words, never numbers); no HTML; 6-18 slides; cover first, summary last.

import fs from 'node:fs';
import path from 'node:path';
import { CARD_LAYOUTS, CARD_THEMES, CARD_CAPTION_MAX, CARD_BLOCKS, cardBlockValue, cardAvailable, cardSeed } from './cardblocks.mjs';

const num = x => (Number.isFinite(+x) ? +x : 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const LIMITS = { minSlides: 6, maxSlides: 18, headline: 90, sub: 160, reason: 300 };
// Localization helpers: catalog entries carry an optional `he` overlay (name, tagline, desc, evidence[] aligned by index).
const HEB = /[א-ת]/;
const loc = (o, lang, k) => (lang === 'he' && o && o.he && o.he[k] != null ? o.he[k] : o[k]);
const evText = (a, i, lang) => { const e = (a.evidence || [])[i]; if (!e) return null; return lang === 'he' && a.he && a.he.evidence && a.he.evidence[i] != null ? a.he.evidence[i] : e.text; };

// ---------- catalog + discovery ----------
export function loadCatalog(skillDir) {
  const read = f => JSON.parse(fs.readFileSync(path.join(skillDir, 'catalog', f), 'utf8'));
  const archetypes = read('archetypes.json').archetypes;
  const slides = read('slides.json').slides;
  return { archetypes, slides, byKey: new Map(archetypes.map(a => [a.key, a])), slideById: new Map(slides.map(s => [s.id, s])) };
}

// Slide ids that really exist in this build: the template plus assets/slides-extra/*.js.
export function discoverSlides(skillDir) {
  const found = new Map(); // id -> { file, extrasKey }
  const scan = (file, label) => {
    let src; try { src = fs.readFileSync(file, 'utf8'); } catch { return; }
    const ek = src.match(/D\.extras\??\.([A-Za-z_][A-Za-z0-9_]*)/);
    for (const m of src.matchAll(/add\(\{\s*id:\s*'([a-z0-9-]+)'/g)) if (!found.has(m[1])) found.set(m[1], { file: label, extrasKey: label.startsWith('slides-extra') && ek ? ek[1] : null });
  };
  scan(path.join(skillDir, 'assets', 'template.html'), 'template');
  const dir = path.join(skillDir, 'assets', 'slides-extra');
  try { for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()) scan(path.join(dir, f), 'slides-extra/' + f); } catch {}
  return found;
}

function getPath(obj, p) { let v = obj; for (const k of p.split('.')) { if (v == null) return undefined; v = v[k]; } return v; }
const present = v => v != null && v !== false && v !== '' && !(Array.isArray(v) && !v.length) && !(typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
function satisfies(data, expr) {
  const m = String(expr).match(/^([\w.]+?)(?:#(\d+)|(>0))?$/); if (!m) return false;
  const v = getPath(data, m[1]);
  if (m[2]) return Array.isArray(v) && v.length >= +m[2];
  if (m[3]) return num(v) > 0;
  return present(v);
}

// id -> { known, available, reason, meta }
export function slideAvailability(data, catalog, discovered) {
  const out = new Map();
  const ids = new Set([...catalog.slides.map(s => s.id), ...discovered.keys()]);
  for (const id of ids) {
    const meta = catalog.slideById.get(id) || {};
    const disc = discovered.get(id);
    let available = true, reason = null;
    if (!disc) { available = false; reason = 'slide is not part of this build'; }
    else if (meta.needs && !meta.needs.every(e => satisfies(data, e))) { available = false; reason = `needs ${meta.needs.filter(e => !satisfies(data, e)).join(', ')}`; }
    else if (meta.needsAny && !meta.needsAny.some(e => satisfies(data, e))) { available = false; reason = `needs one of ${meta.needsAny.join(', ')}`; }
    else if (!catalog.slideById.has(id) && disc.extrasKey && !present(getPath(data, 'extras.' + disc.extrasKey))) { available = false; reason = `needs extras.${disc.extrasKey}`; }
    out.set(id, { known: true, available, reason, meta, order: meta.order ?? (catalog.slideById.has(id) ? 50 : 19.5) });
  }
  return out;
}

// ---------- text helpers ----------
const PH = /\{([a-z][a-z0-9_]*)\}/g;
export function stripPlaceholders(s) { return String(s).replace(PH, ''); }
export function resolveText(s, ph) { const missing = []; const text = String(s).replace(PH, (_, k) => { if (ph[k] == null) { missing.push(k); return ''; } return ph[k]; }); return { text, missing }; }
// Resolve a catalog sentence list, dropping sentences whose placeholders are unavailable.
export function resolveLoose(s, ph) {
  const parts = String(s).split(/(?<=[.!?])\s+/); const kept = [];
  for (const p of parts) { const r = resolveText(p, ph); if (!r.missing.length) kept.push(r.text); }
  return kept.join(' ');
}
function cleanText(s) { return String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(); }
// Returns an error string or null.
function textProblem(s, ph, maxLen, what, lang) {
  if (typeof s !== 'string' || !s.trim()) return `${what} must be a non-empty string`;
  const t = cleanText(s);
  if (t.length > maxLen) return `${what} is ${t.length} characters, max ${maxLen}`;
  if (/[<>]/.test(t)) return `${what} contains < or >; plain text only`;
  if (lang === 'he' && !HEB.test(stripPlaceholders(t))) return `${what} must be written in Hebrew (the page language is Hebrew)`;
  if (/\d/.test(stripPlaceholders(t))) return `${what} contains digits outside {placeholders}; write words and let placeholders carry the numbers`;
  const unknown = [...t.matchAll(PH)].map(m => m[1]).filter(k => ph[k] == null);
  if (unknown.length) return `${what} uses unknown or unavailable placeholders: ${[...new Set(unknown)].map(k => '{' + k + '}').join(', ')}`;
  if (/[{}]/.test(stripPlaceholders(t))) return `${what} has a stray brace`;
  return null;
}

// ---------- scoring ----------
// z-score based: an archetype wins when the user is unusual in the directions it cares about.
export function scoreArchetypes(profile, archetypes) {
  const M = profile.metrics || {};
  return archetypes.map(a => {
    let num_ = 0, wAvail = 0, wTotal = 0; const contrib = [];
    for (const s of a.signals || []) {
      wTotal += s.weight;
      const m = M[s.metric]; if (!m) continue;
      const z = clamp(m.caveat ? m.z * 0.4 : m.z, -2.5, 2.5) * (s.dir === 'low' ? -1 : 1); // caveated metrics count less
      num_ += s.weight * z; wAvail += s.weight; contrib.push({ metric: s.metric, z: m.z, dir: s.dir === 'low' ? 'low' : 'high', contribution: +(s.weight * z).toFixed(2) });
    }
    const coverage = wTotal ? wAvail / wTotal : 0;
    const score = wAvail && coverage >= 0.5 ? (num_ / wAvail) * (0.6 + 0.4 * coverage) : -Infinity;
    contrib.sort((x, y) => y.contribution - x.contribution);
    return { key: a.key, name: a.name, tagline: a.tagline, score, contrib };
  }).sort((x, y) => (x.score === y.score ? 0 : y.score > x.score ? 1 : -1)); // safe with -Infinity
}

function boostScore(entry, profile) {
  let sc = entry.base ?? 0.3;
  for (const b of entry.boost || []) {
    const m = profile.metrics?.[b.metric]; if (!m) continue;
    const z = b.dir === 'low' ? -m.z : b.dir === 'abs' ? Math.abs(m.z) : m.z;
    sc += (b.weight || 0.3) * clamp(z, 0, 2.5) / 2.5 * 2;
  }
  return sc;
}
function subFor(entry, profile, lang) {
  for (const s of entry.subs || []) {
    const m = profile.metrics?.[s.when.metric]; if (!m) continue;
    const ok = s.when.dir === 'low' ? m.z <= -s.when.z : s.when.dir === 'abs' ? Math.abs(m.z) >= s.when.z : m.z >= s.when.z;
    if (ok) { const t = lang === 'he' && s.he ? s.he : s.text; const r = resolveText(t, profile.placeholders || {}); if (!r.missing.length) return t; }
  }
  return null;
}

// ---------- deterministic story ----------
export function fallbackStory(profile, catalog, data, avail, opts = {}) {
  const lang = opts.lang || profile.lang || data.lang || 'en';
  const ranked = scoreArchetypes(profile, catalog.archetypes);
  const top = ranked[0] || { key: catalog.archetypes[0].key, contrib: [] };
  const arch = catalog.byKey.get(top.key);
  const ph = profile.placeholders || {};
  // reason: evidence the description does not already say; bars: strengths first (high-direction signals), then the rest
  const evid = [];
  for (const c of top.contrib) {
    const ei = (arch.evidence || []).findIndex(x => x.metric === c.metric);
    const et = ei >= 0 ? evText(arch, ei, lang) : null;
    if (et && c.contribution > 0 && !loc(arch, lang, 'desc').includes('{' + c.metric + '}') && !resolveText(et, ph).missing.length) evid.push(et);
    if (evid.length >= 2) break;
  }
  const pos = top.contrib.filter(c => c.contribution > 0);
  const evidenceMetrics = [...pos.filter(c => c.dir === 'high'), ...pos.filter(c => c.dir === 'low')].slice(0, 4).map(c => c.metric);
  const persona = { key: top.key, reason: evid.length ? evid.join('. ') + '.' : '', evidenceMetrics };

  // slides: mandatory + best-scoring available ones, in canonical order
  const target = opts.targetSlides || 14;
  const cands = [...avail].filter(([id, a]) => a.available).map(([id, a]) => ({ id, a, score: a.meta.mandatory ? 99 : boostScore(a.meta, profile) + (a.meta.base == null && !catalogHas(catalog, id) ? 0.4 : 0) }));
  cands.sort((x, y) => y.score - x.score);
  const chosen = new Set(cands.filter(c => c.a.meta.mandatory).map(c => c.id));
  for (const c of cands) {
    if (chosen.size >= target) break;
    if (c.a.meta.pairsWith && !chosen.has(c.a.meta.pairsWith) && !avail.get(c.a.meta.pairsWith)?.available) continue;
    chosen.add(c.id);
  }
  // keep tease/quiz pairs together
  for (const id of [...chosen]) { const p = avail.get(id)?.meta?.pairsWith; if (p && !chosen.has(p) && avail.get(p)?.available) chosen.add(p); }
  for (const [id, a] of avail) if (a.available && a.meta.pairsWith && chosen.has(a.meta.pairsWith)) chosen.add(id);
  const ordered = [...chosen].sort((x, y) => avail.get(x).order - avail.get(y).order);
  const slides = ordered.map(id => { const meta = avail.get(id).meta; const sub = meta.subOk === false ? null : subFor(meta, profile, lang); return sub ? { id, sub } : { id }; });
  return { persona, slides };
}
const catalogHas = (catalog, id) => catalog.slideById.has(id);

// ---------- share card (layout, blocks, theme, caption) ----------
const THEME_RGB = { orange: [226, 101, 58], violet: [108, 75, 255], ink: [22, 20, 18], pink: [255, 122, 184], lime: [200, 244, 58], sky: [85, 198, 245], sun: [255, 197, 61], forest: [15, 59, 45] };
const hexRgb = h => { h = String(h || '').replace('#', ''); return h.length === 6 ? [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)) : null; };
// Deterministic but person-specific: the same person always gets the same fallback card, different people differ.
export function fallbackCard(profile, data, lang, personaKey, personaColors, tagline) {
  const seed = cardSeed(`${data.name || ''}${data.year || ''}${personaKey}`);
  const avail = cardAvailable(data, lang);
  const scored = avail.map(id => { const b = CARD_BLOCKS[id], m = b.metric && profile.metrics?.[b.metric]; return { id, basic: !!b.basic, score: b.basic ? 0.9 : m ? Math.abs(num(m.z)) : 0.3 }; })
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  const ids = Object.keys(CARD_LAYOUTS);
  let layout = ids[seed % ids.length];
  const n = 4, picked = []; let basics = 0;
  for (const c of scored) { if (picked.length >= n) break; if (c.basic && basics >= 2) continue; picked.push(c.id); if (c.basic) basics++; }
  if (picked.length && !picked.some(id => CARD_BLOCKS[id].basic)) { const b = scored.find(c => c.basic); if (b) picked[picked.length - 1] = b.id; }
  if (picked.length < CARD_LAYOUTS[layout].min) layout = 'grid';
  const want = hexRgb((personaColors || [])[seed % 2]) || [226, 101, 58];
  const theme = Object.entries(THEME_RGB).map(([k, c]) => [k, c.reduce((a, v, i) => a + (v - want[i]) ** 2, 0)]).sort((a, b) => a[1] - b[1])[0][0];
  return { layout, blocks: picked, theme, caption: tagline || '' };
}
function validateCard(rc, { data, lang, ph }, fb, errors, warnings) {
  if (rc == null) return fb;
  if (typeof rc !== 'object' || Array.isArray(rc)) { errors.push('card must be an object { layout, blocks, theme, caption }'); return fb; }
  for (const k of Object.keys(rc)) if (!['layout', 'blocks', 'theme', 'caption'].includes(k)) warnings.push(`ignored unknown card key "${k}"`);
  const out = { ...fb };
  if (rc.layout != null) { if (CARD_LAYOUTS[rc.layout]) out.layout = rc.layout; else errors.push(`card.layout "${rc.layout}" is not one of: ${Object.keys(CARD_LAYOUTS).join(', ')}`); }
  if (rc.blocks != null) {
    if (!Array.isArray(rc.blocks)) errors.push('card.blocks must be an array of block ids');
    else {
      const good = [];
      for (const id of rc.blocks) {
        if (!CARD_BLOCKS[id]) { errors.push(`card.blocks: unknown block "${id}" (see cardMenu in profile.json)`); continue; }
        if (!cardBlockValue(id, data, lang)) { errors.push(`card.blocks: "${id}" has no data for this person`); continue; }
        if (!good.includes(id)) good.push(id);
      }
      const lim = CARD_LAYOUTS[out.layout];
      if (good.length < lim.min) errors.push(`card.blocks: layout "${out.layout}" needs ${lim.min}-${lim.max} usable blocks, got ${good.length}`);
      else { if (good.length > lim.max) warnings.push(`card.blocks: trimmed to ${lim.max} for layout "${out.layout}"`); out.blocks = good.slice(0, lim.max); }
    }
  }
  if (rc.theme != null) { if (CARD_THEMES.includes(rc.theme)) out.theme = rc.theme; else errors.push(`card.theme "${rc.theme}" is not one of: ${CARD_THEMES.join(', ')}`); }
  if (rc.caption != null) { const p = textProblem(rc.caption, ph, CARD_CAPTION_MAX, 'card.caption', lang); if (p) errors.push(p); else out.caption = resolveText(cleanText(rc.caption), ph).text; }
  const lim2 = CARD_LAYOUTS[out.layout];
  if (out.blocks.length < lim2.min) { out.layout = 'grid'; warnings.push('card: not enough blocks for the chosen layout; using grid'); }
  else if (out.blocks.length > lim2.max) out.blocks = out.blocks.slice(0, lim2.max);
  return out;
}

// ---------- validation ----------
// Returns { story (normalized, always usable), errors[], warnings[], source }.
export function validateStory(raw, ctx) {
  const { profile, catalog, data, avail } = ctx;
  const lang = ctx.lang || profile.lang || data.lang || 'en';
  const ph = { ...(profile.placeholders || {}) }; if (data.name && data.name !== 'You') ph.name = String(data.name);
  const errors = [], warnings = [];
  const fb = fallbackStory(profile, catalog, data, avail, { lang });
  let usedFallbackPersona = false, usedFallbackSlides = false;
  const cardFor = key => { const a = catalog.byKey.get(key) || {}; return fallbackCard(profile, data, lang, key, a.colors, loc(a, lang, 'tagline')); };
  let cardOut = cardFor(fb.persona.key);

  if (raw == null && ctx.noStory) return finish(fb.persona, fb.slides, true, true); // no story file: deterministic story, no error noise
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    errors.push('story must be a JSON object with "persona" and "slides"');
    return finish(fb.persona, fb.slides, true, true);
  }
  for (const k of Object.keys(raw)) if (!['persona', 'slides', 'card', 'note', 'lang'].includes(k)) warnings.push(`ignored unknown top-level key "${k}"`);
  if (raw.lang && raw.lang !== lang) warnings.push(`story.lang "${raw.lang}" differs from the page language "${lang}"`);

  // persona
  let persona = null;
  const rp = raw.persona;
  if (!rp || typeof rp !== 'object') errors.push('persona is missing');
  else if (typeof rp.key !== 'string' || !catalog.byKey.has(rp.key)) errors.push(`persona.key "${rp.key}" is not in catalog/archetypes.json`);
  else {
    persona = { key: rp.key, reason: '', evidenceMetrics: [] };
    if (rp.reason != null && rp.reason !== '') {
      const p = textProblem(rp.reason, ph, LIMITS.reason, 'persona.reason', lang);
      if (p) { errors.push(p); } else persona.reason = cleanText(rp.reason);
    }
    if (Array.isArray(rp.evidenceMetrics)) {
      const good = [...new Set(rp.evidenceMetrics.filter(m => typeof m === 'string' && profile.metrics?.[m]))];
      const bad = rp.evidenceMetrics.filter(m => !good.includes(m));
      if (bad.length) warnings.push(`persona.evidenceMetrics: dropped unknown or unavailable metrics: ${bad.join(', ')}`);
      persona.evidenceMetrics = good.slice(0, 4);
    }
  }
  if (!persona) { persona = fb.persona; usedFallbackPersona = true; }
  else if (persona.evidenceMetrics.length < 2) {
    const ranked = scoreArchetypes(profile, [catalog.byKey.get(persona.key)])[0];
    const extra = ranked.contrib.map(c => c.metric).filter(m => !persona.evidenceMetrics.includes(m));
    persona.evidenceMetrics = [...persona.evidenceMetrics, ...extra].slice(0, 4);
    if (!persona.reason) { const arch = catalog.byKey.get(persona.key); const ev = (arch.evidence || []).map((e, i) => evText(arch, i, lang)).filter(t => t && !resolveText(t, ph).missing.length).slice(0, 2); if (ev.length) persona.reason = ev.join('. ') + '.'; }
  }

  // slides
  let slides = null;
  if (!Array.isArray(raw.slides)) errors.push('slides must be an array');
  else {
    const items = [], seen = new Set();
    for (const [i, it0] of raw.slides.entries()) {
      const it = typeof it0 === 'string' ? { id: it0 } : it0;
      if (!it || typeof it.id !== 'string') { errors.push(`slides[${i}] has no id`); continue; }
      const a = avail.get(it.id);
      if (!a) { errors.push(`slides[${i}]: unknown slide id "${it.id}" (see slideMenu in profile.json)`); continue; }
      if (!a.available) { errors.push(`slides[${i}]: "${it.id}" has no data in this build (${a.reason})`); continue; }
      if (seen.has(it.id)) { warnings.push(`slides[${i}]: duplicate "${it.id}" dropped`); continue; }
      seen.add(it.id);
      const out = { id: it.id };
      if (it.headline != null) {
        if (!a.meta.headlineSlot) warnings.push(`slide "${it.id}" has no headline slot; headline ignored`);
        else { const p = textProblem(it.headline, ph, LIMITS.headline, `slides[${i}].headline`, lang); if (p) errors.push(p); else out.headline = cleanText(it.headline); }
      }
      if (it.sub != null) {
        if (a.meta.subOk === false) warnings.push(`slide "${it.id}" does not take a sub line; sub ignored`);
        else { const p = textProblem(it.sub, ph, LIMITS.sub, `slides[${i}].sub`, lang); if (p) errors.push(p); else out.sub = cleanText(it.sub); }
      }
      items.push(out);
    }
    // mandatory slides in canonical positions
    for (const [id, a] of avail) {
      if (a.meta.mandatory && a.available && !seen.has(id)) { items.push({ id }); seen.add(id); warnings.push(`mandatory slide "${id}" was missing; added`); }
    }
    // keep paired slides adjacent: pairs come before their partner
    items.sort((x, y) => {
      if (x.id === 'cover') return -1; if (y.id === 'cover') return 1;
      if (x.id === 'summary') return 1; if (y.id === 'summary') return -1;
      return 0;
    });
    if (items.length < LIMITS.minSlides) { errors.push(`only ${items.length} usable slides, need at least ${LIMITS.minSlides}`); }
    else {
      if (items.length > LIMITS.maxSlides) {
        warnings.push(`story had ${items.length} slides; trimmed to ${LIMITS.maxSlides}`);
        const keep = items.filter(x => avail.get(x.id).meta.mandatory); const rest = items.filter(x => !avail.get(x.id).meta.mandatory);
        const picked = new Set([...keep, ...rest.slice(0, LIMITS.maxSlides - keep.length)].map(x => x.id));
        slides = items.filter(x => picked.has(x.id));
      } else slides = items;
    }
  }
  if (!slides) { slides = fb.slides; usedFallbackSlides = true; }

  function finish(pr, sl, fp, fs_) {
    // resolve every text, then enrich persona from the catalog
    const arch = catalog.byKey.get(pr.key);
    const loose = resolveLoose(loc(arch, lang, 'desc'), ph);
    const traitIds = (pr.evidenceMetrics && pr.evidenceMetrics.length ? pr.evidenceMetrics : []).filter(m => profile.metrics?.[m]).slice(0, 4);
    const ranked = scoreArchetypes(profile, catalog.archetypes).filter(r => r.key !== pr.key);
    const story = {
      lang,
      card: cardOut,
      persona: {
        ...(arch.he ? { he: { name: arch.he.name, tagline: arch.he.tagline, desc: resolveLoose(arch.he.desc, ph) || arch.he.tagline, runnerUp: ranked[0] ? ((catalog.byKey.get(ranked[0].key) || {}).he || {}).name || undefined : undefined } } : {}),
        key: arch.key, name: loc(arch, lang, 'name'), tagline: loc(arch, lang, 'tagline'), desc: loose || loc(arch, lang, 'tagline'), colors: arch.colors,
        reason: pr.reason ? resolveText(pr.reason, ph).text : '',
        runnerUp: ranked[0] ? loc(catalog.byKey.get(ranked[0].key) || {}, lang, 'name') || ranked[0].name : null,
        traits: traitIds.map(m => ({ label: profile.metrics[m].labelLocal || profile.metrics[m].label, value: profile.metrics[m].value, display: profile.metrics[m].display, metric: m })),
      },
      slides: sl.map(s => { const o = { id: s.id }; if (s.headline) o.headline = resolveText(s.headline, ph).text; if (s.sub) o.sub = resolveText(s.sub, ph).text; return o; }),
    };
    const source = fp && fs_ ? 'fallback' : fp || fs_ ? 'mixed' : 'claude';
    return { story, errors, warnings, source, ok: !errors.length };
  }
  cardOut = validateCard(raw.card, { data, lang, ph }, cardFor(persona.key), errors, warnings);
  return finish(persona, slides, usedFallbackPersona, usedFallbackSlides);
}

// ---------- apply to the page data ----------
export function applyStory(data, result) {
  const { story, errors, warnings, source } = result;
  data.story = { source, lang: story.lang, card: story.card, persona: story.persona, slides: story.slides, warnings: warnings.slice(0, 12), errors: errors.slice(0, 12) };
  const old = data.personality || {};
  data.personality = { ...old, key: story.persona.key, name: story.persona.name, tagline: story.persona.tagline, desc: story.persona.desc, colors: story.persona.colors,
    runnerUp: story.persona.runnerUp, reason: story.persona.reason, he: story.persona.he, traits: story.persona.traits.length ? story.persona.traits : old.traits, source };
  return data;
}

// ---------- profile menus (what Claude chooses from) ----------
export function attachMenus(profile, data, catalog, discovered) {
  const avail = slideAvailability(data, catalog, discovered);
  const ph = profile.placeholders || {};
  const lang = profile.lang || data.lang || 'en';
  const ranked = scoreArchetypes(profile, catalog.archetypes);
  profile.archetypeMenu = ranked.map(r => {
    const a = catalog.byKey.get(r.key);
    const o = { key: r.key, name: r.name, tagline: r.tagline, fallbackScore: Number.isFinite(r.score) ? +r.score.toFixed(2) : null,
      description: resolveLoose(a.desc, ph), topSignals: r.contrib.slice(0, 3).map(c => ({ metric: c.metric, z: c.z })) };
    if (lang === 'he' && a.he) o.local = { name: a.he.name, tagline: a.he.tagline, description: resolveLoose(a.he.desc, ph) };
    return o;
  });
  profile.slideMenu = [...avail].sort((x, y) => x[1].order - y[1].order).map(([id, a]) => ({
    id, title: a.meta.title || id, available: a.available, ...(a.available ? {} : { reason: a.reason }),
    ...(a.meta.mandatory ? { mandatory: true } : {}), ...(a.meta.headlineSlot ? { headlineSlot: true } : {}), ...(a.meta.subOk === false ? { subOk: false } : {}),
    ...(a.meta.pairsWith ? { pairsWith: a.meta.pairsWith } : {}), ...(a.meta.hint ? { hint: a.meta.hint } : {}) }));
  profile.cardMenu = {
    note: 'The share card people post. Pick a layout, 3-5 blocks that are most striking FOR THIS PERSON (use standout z and the previews), a theme that suits the persona, and an optional short caption. Every number on the card comes from the data; you only choose.',
    layouts: Object.entries(CARD_LAYOUTS).map(([id, l]) => ({ id, blocks: [l.min, l.max], vibe: l.vibe })),
    themes: CARD_THEMES,
    blocks: cardAvailable(data, lang).map(id => { const b = CARD_BLOCKS[id], v = cardBlockValue(id, data, lang), m = b.metric && profile.metrics?.[b.metric];
      return { id, preview: `${v.v} ${v.label}`, ...(b.basic ? { basic: true } : {}), ...(m ? { metric: b.metric, standout: +num(m.z).toFixed(2) } : {}) }; }),
    unavailable: Object.keys(CARD_BLOCKS).filter(id => !cardBlockValue(id, data, lang)),
  };
  profile.storyRules = {
    file: 'story.json: { "persona": { "key", "reason", "evidenceMetrics": [2-4 metric ids] }, "slides": [ { "id", "headline"?, "sub"? } ] }',
    slides: `${LIMITS.minSlides}-${LIMITS.maxSlides} slides; cover first, summary last, persona required; only available slides; headline only on slides with headlineSlot (max ${LIMITS.headline} chars); sub max ${LIMITS.sub} chars (not on subOk:false slides)`,
    text: `plain text only, no HTML; NO digits anywhere: use {placeholders} (any key in "placeholders", plus {name}); persona.reason max ${LIMITS.reason} chars`,
    ...(lang === 'he' ? { language: 'The page is in Hebrew: write persona.reason and every headline and sub in natural, warm Hebrew (no digits, numbers come from {placeholders}, whose values are already Hebrew). Avoid gendered second-person verbs and adjectives: use nouns, infinitives, plural or impersonal phrasing. Keep Claude and tool names in Latin letters. Set "lang": "he" at the top level of story.json. archetypeMenu[].local shows the Hebrew name and description of each archetype.' } : {}),
    card: 'optional "card": { "layout": one of cardMenu.layouts, "blocks": [3-5 ids from cardMenu.blocks within the layout range], "theme": one of cardMenu.themes, "caption": short sentence, max ' + CARD_CAPTION_MAX + ' chars, no digits (use {placeholders}) }. Aim for a card that looks different from a generic one: lead with what is truly unusual about this person, do not just take the biggest numbers; avoid more than 2 basic volume blocks.',
    persona: 'persona.key may be ANY key in archetypeMenu, not only the top fallback pick; choose by reading the whole profile, and cite metrics in evidenceMetrics',
  };
  return profile;
}

// ---------- story file io ----------
export function readStoryFile(file) {
  let s = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').trim();
  const fence = s.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/); if (fence) s = fence[1];
  return JSON.parse(s);
}
