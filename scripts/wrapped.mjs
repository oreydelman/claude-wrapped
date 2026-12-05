#!/usr/bin/env node
// Claude Wrapped: reads your local Claude Code history and builds a
// Wrapped-style story page. Everything stays on this computer.
//
//   node wrapped.mjs [--year 2026] [--name Alex] [--chat <claude.ai export .zip or folder>] [--out <dir>] [--no-open]
//
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { execSync, spawn } from 'node:child_process';
import { scanChatExport } from './chat-export.mjs';
import { loadExtras } from './extras/index.mjs';
import { buildProfile } from './profile.mjs';
import { loadCatalog, discoverSlides, slideAvailability, attachMenus, validateStory, applyStory, readStoryFile } from './story.mjs';
import { discoverSources, readRetentionDays, SRC_CODE } from './sources.mjs';
import { computeCoverage } from './coverage.mjs';
import { loadPrices, prettyModel, priceFor, costUsd } from './pricing.mjs';
import { estimateTopBand, legacyTopPct, BENCHMARK } from './percentile.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILL = path.resolve(HERE, '..');

// ---------- args ----------
const argv = process.argv.slice(2);
const arg = (name, def) => { const i = argv.indexOf('--' + name); return i === -1 ? def : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const YEAR = Number(arg('year', new Date().getFullYear()));
const PROFILE_ONLY = argv.includes('--profile-only'); // write <out>/claude-wrapped-<year>.profile.json, print its path, build no page
const STORY_ARG = (v => (v && v !== true ? path.resolve(String(v)) : null))(arg('story', null)); // story.json written by Claude
const OPEN = !argv.includes('--no-open') && !PROFILE_ONLY;
const LANG = (v => (['en', 'he'].includes(v) ? v : 'en'))(String(arg('lang', 'en')));
const CHAT = (v => (v && v !== true ? String(v) : null))(arg('chat', null));
const OUT_DIR = path.resolve(String(arg('out', path.join(os.homedir(), 'claude-wrapped'))));
const CLAUDE_DIR = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
// --claude-dir <path> (repeatable): extra Claude config folders, e.g. a copy of ~/.claude from another computer.
const argAll = name => argv.flatMap((a, i) => (a === '--' + name && argv[i + 1] && !argv[i + 1].startsWith('--') ? [path.resolve(argv[i + 1])] : []));
const CLAUDE_DIRS = [...new Set([path.resolve(CLAUDE_DIR), ...argAll('claude-dir')])];
const NO_DESKTOP = argv.includes('--no-desktop'); // skip Claude Desktop / Cowork task transcripts
const log = (...a) => process.stderr.write(a.join(' ') + '\n');

// ---------- find transcripts ----------
// sources.mjs lists every local, read-only source: Claude Code transcripts in each --claude-dir (deduped by session id)
// and Claude Desktop / Cowork task transcripts. Nothing is written and nothing leaves the machine.
const discovery = discoverSources({ claudeDirs: CLAUDE_DIRS, year: YEAR, desktop: !NO_DESKTOP });
const groups = discovery.groups;
const SRC_OF = discovery.srcOf;
const totalFiles = discovery.files.length;
const totalBytes = discovery.files.reduce((a, f) => a + f.size, 0);
if (!discovery.claudeDirs.some(d => d.hasProjects) && !totalFiles && !CHAT) {
  log(`No Claude Code history found at ${path.join(CLAUDE_DIR, 'projects')}. Run some Claude Code sessions first, or pass --chat <your claude.ai export zip>.`);
  process.exit(2);
}
if (totalFiles) {
  const nCode = discovery.counts[SRC_CODE]?.files || 0, nDesk = discovery.counts['desktop-sessions']?.files || 0;
  log(`Claude Wrapped ${YEAR}: reading ${totalFiles} session files (${(totalBytes / 1e9).toFixed(2)} GB): ${nCode} from Claude Code${CLAUDE_DIRS.length > 1 ? ` (${CLAUDE_DIRS.length} folders)` : ''}${nDesk ? `, ${nDesk} from Claude Desktop / Cowork` : ''}`);
}
const noHistory = () => {
  log(`\nNo Claude Code sessions from ${YEAR} were found on this computer, so there's nothing to wrap yet.`);
  log(`Use Claude Code for a few days and run this again. Older years: add --year ${YEAR - 1}. Claude app user? Export your data from claude.ai (Settings > Privacy > Export data) and add --chat <the zip>.`);
  process.exit(2);
};
if (!totalFiles && !CHAT) noHistory();

// ---------- scan in parallel (one project folder never splits across workers) ----------
const nWorkers = Math.max(1, Math.min(8, (os.cpus()?.length || 2) - 1, groups.length));
const buckets = Array.from({ length: nWorkers }, () => ({ files: [], size: 0 }));
groups.sort((a, b) => b.size - a.size);
for (const g of groups) { const b = buckets.reduce((m, x) => (x.size < m.size ? x : m)); b.files.push(...g.files.map(f => f.p)); b.size += g.size; }

const t0 = Date.now();
let doneFiles = 0, lastPct = 0;
const wall = new Uint8Array(367 * 1440);
const extraParts = []; // per-worker results of scripts/extras/*.mjs
const parts = await Promise.all(buckets.filter(b => b.files.length).map(b => new Promise((resolve, reject) => {
  const w = new Worker(path.join(HERE, 'scan-worker.mjs'), { workerData: { files: b.files, year: YEAR, claudeDir: CLAUDE_DIR, srcOf: Object.fromEntries(b.files.map(f => [f, SRC_OF[f]])) } });
  w.on('message', m => {
    if (m.progress) {
      doneFiles++;
      const pct = Math.floor((doneFiles / totalFiles) * 10) * 10;
      if (pct > lastPct) { lastPct = pct; log(`  ${pct}%`); }
    } else if (m.done) { for (let i = 0; i < wall.length; i++) wall[i] |= m.minuteMap[i]; extraParts.push(m.extras || {}); resolve(m.done); }
  });
  w.on('error', reject);
})));
if (totalFiles) log(`  scanned in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// ---------- merge ----------
function mergeAgg(acc, p) {
  for (const [k, v] of Object.entries(p)) {
    if (typeof v === 'number') acc[k] = (acc[k] || 0) + v;
    else if (Array.isArray(v) && k === 'sessions') acc[k] = (acc[k] || []).concat(v);
    else if (Array.isArray(v)) acc[k] = (acc[k] || new Array(v.length).fill(0)).map((x, i) => x + v[i]);
    else if (k === 'firstPrompt') { if (v && (!acc[k] || v.ts < acc[k].ts)) acc[k] = v; }
    else if (k === 'longestPrompt') { if (v && (!acc[k] || v.words > acc[k].words)) acc[k] = v; }
    else if (v && typeof v === 'object') {
      acc[k] ||= {};
      for (const [kk, vv] of Object.entries(v)) {
        if (typeof vv === 'number') acc[k][kk] = (acc[k][kk] || 0) + vv;
        else { const t = (acc[k][kk] ||= {}); for (const [a, b] of Object.entries(vv)) t[a] = (t[a] || 0) + b; }
      }
    }
  }
  return acc;
}
const A = parts.reduce(mergeAgg, {});
A.hours ||= new Array(24).fill(0); A.weekdays ||= new Array(7).fill(0);
A.prompts ||= 0; A.sessions ||= []; A.days ||= {}; A.models ||= {};

// ---------- older activity Claude Code keeps outside transcripts ----------
// history.jsonl (typed prompts) and stats-cache.json (/stats daily totals) often reach further back.
const pad = n => (n < 10 ? '0' + n : '' + n);
const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const transcriptDays = new Set(Object.keys(A.days).filter(k => A.days[k].prompts || A.days[k].msgs));
let extraDays = 0, extraPrompts = 0;
// Evidence per source, for coverage.mjs: every day each file mentions, and the days only it can vouch for.
const historyInfo = { found: false, files: 0, days: new Set(), onlyDays: new Set() };
const statsInfo = { found: false, files: 0, days: new Set(), onlyDays: new Set() };
const seenHistory = new Set(); // the same prompt in two copies of ~/.claude is counted once
for (const cd of CLAUDE_DIRS) {
  try {
    const lines = fs.readFileSync(path.join(cd, 'history.jsonl'), 'utf8').split('\n');
    historyInfo.found = true; historyInfo.files++;
    for (const l of lines) {
      if (!l) continue;
      let o; try { o = JSON.parse(l); } catch { continue; }
      const d = new Date(o.timestamp);
      if (d.getFullYear() !== YEAR) continue;
      const k = dayKey(d);
      const t = String(o.display || '').trim();
      if (!t) continue;
      historyInfo.days.add(k);
      if (transcriptDays.has(k)) continue;
      const sig = o.timestamp + '|' + t.length;
      if (seenHistory.has(sig)) continue;
      seenHistory.add(sig);
      historyInfo.onlyDays.add(k);
      const dd = (A.days[k] ||= { prompts: 0, msgs: 0, minutes: 0, tokens: 0, sessions: 0, history: true });
      dd.prompts++; A.prompts++; extraPrompts++;
      A.hours[d.getHours()]++; A.weekdays[d.getDay()]++;
      if (!A.firstPrompt || d.getTime() < A.firstPrompt.ts) A.firstPrompt = { ts: d.getTime(), text: t.replace(/\s+/g, ' ').slice(0, 160), project: o.project ? path.basename(o.project) : null };
    }
  } catch {}
  try {
    const sc = JSON.parse(fs.readFileSync(path.join(cd, 'stats-cache.json'), 'utf8'));
    statsInfo.found = true; statsInfo.files++;
    for (const a of sc.dailyActivity || []) {
      if (!a.date?.startsWith(String(YEAR))) continue;
      statsInfo.days.add(a.date);
      if (transcriptDays.has(a.date)) continue;
      statsInfo.onlyDays.add(a.date);
      const dd = (A.days[a.date] ||= { prompts: 0, msgs: 0, minutes: 0, tokens: 0, sessions: 0, history: true });
      if (!dd.sessions && a.sessionCount) { dd.sessions = a.sessionCount; A.extraSessions = (A.extraSessions || 0) + a.sessionCount; }
      if (!dd.msgs && a.messageCount) dd.msgs = Math.round(a.messageCount / 2);
    }
  } catch {}
}
// days only history.jsonl or stats-cache.json know about (stats-only days also count as history-only)
for (const k of statsInfo.onlyDays) historyInfo.onlyDays.add(k);
for (const k of Object.keys(A.days)) if (!transcriptDays.has(k)) extraDays++;
// Claude Code coverage, before chats fill in the rest of the year.
const codeDayKeys = Object.keys(A.days).filter(k => A.days[k].prompts || A.days[k].msgs).sort();

// ---------- claude.ai chat export (optional) ----------
let chat = null, chatDays = new Set(); // chatDays: days the export has chats on (for coverage.mjs)
if (CHAT) {
  try {
    const t1 = Date.now();
    const r = scanChatExport(CHAT, YEAR);
    if (!r.chat.conversations) {
      // The file was read but nothing in it was usable: say why instead of building an empty chat slide.
      const sn = r.seen, yrs = Object.keys(sn.years).sort().reverse();
      if (!sn.conversations) log(`\nThe chat export has no conversations in it.`);
      else if (!sn.inYear && yrs.length) log(`\nThe chat export has ${sn.conversations.toLocaleString()} chats, but none from ${YEAR}. It has chats from ${yrs.join(', ')}. Try --year ${yrs[0]}.`);
      else {
        log(`\nThe chat export has ${sn.conversations.toLocaleString()} chats and ${sn.messages.toLocaleString()} messages, but none could be read as your prompts. The export format may have changed.`);
        log(`  chat fields: ${(sn.convKeys || []).join(', ') || 'none'}`);
        log(`  message fields: ${(sn.msgKeys || []).join(', ') || 'none'}`);
      }
      throw new Error('nothing to add from it');
    }
    chatDays = new Set(Object.keys(r.agg.days || {}).filter(k => r.agg.days[k].prompts || r.agg.days[k].msgs));
    mergeAgg(A, r.agg);
    for (let i = 0; i < wall.length; i++) wall[i] |= r.minuteMap[i];
    chat = r.chat;
    log(`  chat export: ${chat.conversations.toLocaleString()} chats from ${YEAR} read in ${((Date.now() - t1) / 1000).toFixed(1)}s`);
  } catch (e) {
    log(`\nCouldn't read the chat export: ${e.message}`);
    if (!totalFiles) process.exit(2);
    log('Continuing with your Claude Code history only.');
  }
}
if (!A.prompts) noHistory();

// ---------- models & value ----------
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const PRICES = loadPrices(); // config/prices.json
const modelRows = {};
let usd = 0, tokIn = 0, tokOut = 0, tokCR = 0, tokCW = 0, unknownTok = 0;
for (const [id, m] of Object.entries(A.models)) {
  const pm = prettyModel(id);
  const pr = priceFor(pm.family, pm.ver, PRICES);
  const cost = costUsd(m, pr.price, PRICES.cacheWriteMultiplier);
  if (!pr.known) unknownTok += (m.input || 0) + (m.output || 0) + (m.cacheRead || 0) + (m.cacheWrite || 0);
  usd += cost; tokIn += m.input; tokOut += m.output; tokCR += m.cacheRead; tokCW += m.cacheWrite;
  const r = (modelRows[pm.name] ||= { name: pm.name, family: pm.family, msgs: 0, tokens: 0, output: 0, usd: 0 });
  r.msgs += m.msgs; r.tokens += m.input + m.output + m.cacheRead + m.cacheWrite; r.output += m.output; r.usd += cost;
}
const unknownModelShare = unknownTok / Math.max(1, tokIn + tokOut + tokCR + tokCW);
const totalMsgs = Object.values(modelRows).reduce((a, r) => a + r.msgs, 0) || 1;
const models = Object.values(modelRows).sort((a, b) => b.msgs - a.msgs)
  .map(r => ({ ...r, share: r.msgs / totalMsgs, usd: Math.round(r.usd) }));

// ---------- days, streaks, time ----------
// A day counts as "you showed up" if you typed a prompt (or it is history-only evidence). Automation-only days (scheduled tasks) do not.
const activeDayKeys = Object.keys(A.days).filter(k => A.days[k].prompts || (A.days[k].history && A.days[k].msgs)).sort();
let longest = 0, run = 0, prev = null, longestEnd = null;
for (const k of activeDayKeys) {
  const d = new Date(k + 'T12:00:00');
  run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1;
  if (run > longest) { longest = run; longestEnd = k; }
  prev = d;
}
const activeMinutes = A.sessions.reduce((a, s) => a + s.activeMin, 0); // Claude-time, parallel sessions add up
let wallMinutes = 0; const wallByDay = {};
const Y0 = new Date(YEAR, 0, 1).getTime();
for (let i = 0; i < wall.length; i++) if (wall[i]) { wallMinutes++; const k = dayKey(new Date(Y0 + i * 60000)); wallByDay[k] = (wallByDay[k] || 0) + 1; }
const tokenDays = activeDayKeys.filter(k => A.days[k].tokens > 0).length || 1;
const biggest = activeDayKeys.reduce((b, k) => (!b || A.days[k].prompts > A.days[b].prompts ? k : b), null);
const sessionsMain = A.sessions.filter(s => s.prompts > 0);
const longestSession = sessionsMain.reduce((b, s) => (!b || s.activeMin > b.activeMin ? s : b), null);
const sortedLens = sessionsMain.map(s => s.activeMin).sort((a, b) => a - b);
const medianSession = sortedLens.length ? sortedLens[Math.floor(sortedLens.length / 2)] : 0;

// ---------- projects, use cases, tools ----------
const projMap = {};
for (const s of sessionsMain) {
  const name = s.project || 'unknown';
  const p = (projMap[name] ||= { name, minutes: 0, sessions: 0, prompts: 0 });
  p.minutes += s.activeMin; p.sessions++; p.prompts += s.prompts;
}
const projects = Object.values(projMap).sort((a, b) => b.minutes - a.minutes || b.prompts - a.prompts);
const caseMap = {};
for (const s of sessionsMain) { const c = (caseMap[s.cat] ||= { name: s.cat, sessions: 0, prompts: 0 }); c.sessions++; c.prompts += s.prompts; }
const caseTotal = sessionsMain.reduce((a, s) => a + s.prompts, 0) || 1;
const useCases = Object.values(caseMap).sort((a, b) => b.prompts - a.prompts).map(c => ({ ...c, share: c.prompts / caseTotal }));
const top = (o, n = 10) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }));
const toolTotal = Object.values(A.tools || {}).reduce((a, b) => a + b, 0);
const langTotal = Object.values(A.langs || {}).reduce((a, b) => a + b, 0) || 1;
const langs = top(A.langs, 8).map(l => ({ ...l, share: l.count / langTotal }));

// ---------- percentile (estimate, as a band) ----------
// Method and honesty notes live in scripts/percentile.mjs. Per-active-day value is used because it does not
// depend on how much of the year the history covers.
const perDay = usd / tokenDays;
const realTokenDays = activeDayKeys.filter(k => A.days[k].tokens > 0).length;
const firstTokenDay = activeDayKeys.find(k => A.days[k].tokens > 0);
const valuePartial = firstTokenDay ? (new Date(firstTokenDay) - new Date(`${YEAR}-01-01`)) / 864e5 > 20 : false;
const topBand = estimateTopBand({ perDay, tokenDays: realTokenDays, hasTokens: tokIn + tokOut + tokCR + tokCW > 0, unknownModelShare, partialCoverage: valuePartial });
const topPct = topBand.suppressed ? null : legacyTopPct(perDay); // legacy single bucket, null when the band is suppressed

// ---------- personality ----------
const T = A.tools || {};
const builds = (T.Edit || 0) + (T.Write || 0) + (T.MultiEdit || 0) + (T.NotebookEdit || 0);
const reads = (T.Read || 0) + (T.Grep || 0) + (T.Glob || 0) + (T.WebFetch || 0) + (T.WebSearch || 0) + (T.LS || 0);
const hoursTotal = A.hours.reduce((a, b) => a + b, 0) || 1;
const share = (from, to) => { let n = 0; for (let h = from; h !== to; h = (h + 1) % 24) n += A.hours[h]; return n / hoursTotal; };
const sessionsN = Math.max(1, sessionsMain.length);
const activeDaysN = Math.max(1, activeDayKeys.length);
const clamp = x => Math.max(0, Math.min(1, x));
const caseShare = name => (caseMap[name]?.prompts || 0) / caseTotal;
const traits = {
  build: builds / Math.max(1, builds + reads),
  night: share(21, 4),
  early: share(5, 10),
  delegate: clamp((A.subagentsSpawned || 0) / sessionsN / 3),
  marathon: clamp(medianSession / 90),
  polite: clamp(((A.please || 0) + (A.thanks || 0)) / Math.max(1, A.prompts) / 0.25),
  toolsmith: clamp((((T.Skill || 0) + (T.MCP || 0)) / Math.max(1, toolTotal)) / 0.08 + (A.slashPrompts || 0) / Math.max(1, A.prompts) * 2),
  shipper: clamp((A.gitCommits || 0) / activeDaysN / 3),
  research: reads / Math.max(1, builds + reads),
  variety: clamp(projects.length / 25),
  speed: clamp(sessionsN / activeDaysN / 8),
};
const ARCHETYPES = [
  { key: 'architect', name: 'The Architect', score: traits.build * 0.6 + traits.marathon * 0.4, colors: ['#FF6B35', '#FFD23F'],
    tagline: 'You came to build, and you built a lot.', desc: 'Most of your Claude time went into making things: new files, big edits, whole systems. You think in blueprints and let Claude lay the bricks.' },
  { key: 'owl', name: 'The Night Owl', score: traits.night * 1.6, colors: ['#5B2EFF', '#00E5FF'],
    tagline: 'Your best ideas show up after dark.', desc: 'A big share of your prompts landed after 9 PM. While everyone else slept, you and Claude were shipping.' },
  { key: 'lark', name: 'The Early Bird', score: traits.early * 1.4, colors: ['#FFB703', '#FF5D8F'],
    tagline: 'Coffee, then Claude.', desc: 'You get your best work done before most people open their laptops. Your mornings are where the magic happens.' },
  { key: 'delegator', name: 'The Delegator', score: traits.delegate * 1.1, colors: ['#00C2A8', '#B4FF39'],
    tagline: 'Why do it alone when you can run a team?', desc: 'You spun up subagents like a manager with an unlimited hiring budget. You run Claude like a team, not a chat.' },
  { key: 'shipper', name: 'The Shipper', score: traits.shipper, colors: ['#FF3D71', '#FFC93C'],
    tagline: 'If it is not committed, it did not happen.', desc: 'Your sessions end in commits. You treat Claude as a teammate who has to get things out the door.' },
  { key: 'toolsmith', name: 'The Toolsmith', score: traits.toolsmith * 0.9, colors: ['#7B2FF7', '#F72585'],
    tagline: 'You built the tools that build the things.', desc: 'Skills, slash commands, and connectors run your workflow. You have turned Claude into your own custom machine.' },
  { key: 'marathoner', name: 'The Marathoner', score: traits.marathon * 0.85, colors: ['#0EAD69', '#3BCEAC'],
    tagline: 'You do not start a session. You move in.', desc: 'Your sessions run long and deep. Once you pick up a problem, you stay with it until it is done.' },
  { key: 'speedrunner', name: 'The Speedrunner', score: (1 - traits.marathon) * 0.45 + traits.speed * 0.45, colors: ['#FF006E', '#3A86FF'],
    tagline: 'In, done, next.', desc: 'Lots of short, sharp sessions. You know exactly what you want, you ask for it, and you move on.' },
  { key: 'wordsmith', name: 'The Wordsmith', score: caseShare('Writing & content') * 1.8, colors: ['#E63946', '#F1FAEE'],
    tagline: 'Your keyboard has a voice.', desc: 'Scripts, posts, emails, and outlines. Claude was your writing partner more than your coding partner.' },
  { key: 'detective', name: 'The Detective', score: caseShare('Fixing bugs') * 1.8 + traits.research * 0.15, colors: ['#2EC4B6', '#CBF3F0'],
    tagline: 'No bug survives you.', desc: 'You spent the year hunting down what was broken and why. Error messages do not scare you. They tell you where to look.' },
  { key: 'explorer', name: 'The Explorer', score: traits.variety * 0.6 + traits.research * 0.3, colors: ['#FB8500', '#8ECAE6'],
    tagline: 'A new project every time you blink.', desc: 'You bounced across more projects than most people touch in a career. Curiosity is your operating system.' },
  { key: 'diplomat', name: 'The Diplomat', score: traits.polite * 0.8, colors: ['#FF8FAB', '#FFE5EC'],
    tagline: 'Manners, even with machines.', desc: 'You said please and thank you more than almost anyone. When the AI takes over, you are on the safe list.' },
];
// Hebrew overlay for the 12 basic personalities (used only when --lang he; the story step may replace them with the richer catalog).
const BASE_HE = {
  architect: { name: 'האדריכל', tagline: 'כאן בונים, והרבה.', desc: 'רוב הזמן עם Claude הלך על יצירה: קבצים חדשים, עריכות גדולות, מערכות שלמות. חשיבה בשרטוטים, ו-Claude מניח את הלבנים.' },
  owl: { name: 'ינשוף הלילה', tagline: 'הרעיונות הכי טובים מגיעים אחרי החשכה.', desc: 'חלק גדול מהפרומפטים נשלח אחרי 21:00. בזמן שכולם ישנו, השותפות עם Claude הוציאה דברים לדרך.' },
  lark: { name: 'הציפור המוקדמת', tagline: 'קפה, ואז Claude.', desc: 'העבודה הכי טובה נעשית לפני שרוב האנשים פותחים מחשב. הבקרים הם המקום שבו הקסם קורה.' },
  delegator: { name: 'המאציל', tagline: 'למה לעבוד לבד כשאפשר לנהל צוות?', desc: 'סאב-אייג׳נטים קמו בזה אחר זה, כמו אצל מנהל עם תקציב גיוס אינסופי. Claude מנוהל כמו צוות, לא כמו צ׳אט.' },
  shipper: { name: 'המשגר', tagline: 'אם זה לא בקומיט, זה לא קרה.', desc: 'הסשנים נגמרים בקומיטים. Claude הוא חבר צוות שחייב להוציא דברים לדרך.' },
  toolsmith: { name: 'הנפח', tagline: 'הכלים שבונים את הדברים נבנו כאן.', desc: 'סקילים, פקודות סלאש וקונקטורים מניעים את זרימת העבודה. Claude הפך למכונה אישית.' },
  marathoner: { name: 'המרתוניסט', tagline: 'לא פותחים סשן. עוברים אליו לגור.', desc: 'הסשנים ארוכים ועמוקים. כשתופסים בעיה, נשארים איתה עד הסוף.' },
  speedrunner: { name: 'הספידראנר', tagline: 'להיכנס, לסיים, הלאה.', desc: 'המון סשנים קצרים וחדים. יודעים בדיוק מה רוצים, מבקשים, וממשיכים.' },
  wordsmith: { name: 'הסופר', tagline: 'למקלדת יש קול.', desc: 'תסריטים, פוסטים, מיילים ותקצירים. Claude היה שותף לכתיבה יותר משהיה שותף לקוד.' },
  detective: { name: 'הבלש', tagline: 'אף באג לא שורד.', desc: 'השנה עברה במרדף אחרי מה שהתקלקל ולמה. הודעות שגיאה לא מפחידות, הן מצביעות לאן להסתכל.' },
  explorer: { name: 'החוקר', tagline: 'פרויקט חדש בכל מצמוץ.', desc: 'קפיצות בין יותר פרויקטים ממה שרוב האנשים נוגעים בהם בקריירה שלמה. סקרנות היא מערכת ההפעלה.' },
  diplomat: { name: 'הדיפלומט', tagline: 'נימוס, גם מול מכונות.', desc: 'בבקשה ותודה נאמרו יותר מאצל כמעט כל אחד. כשהבינה המלאכותית תשתלט, יש מקום ברשימה הבטוחה.' },
};
const persona0 = ARCHETYPES.reduce((b, a) => (a.score > b.score ? a : b));
const runnerUp0 = ARCHETYPES.filter(a => a !== persona0).reduce((b, a) => (a.score > b.score ? a : b));
const heFor = a => (LANG === 'he' && BASE_HE[a.key] ? { ...a, ...BASE_HE[a.key] } : a);
const persona = heFor(persona0), runnerUp = heFor(runnerUp0);
const meanHour = A.hours.reduce((a, n, h) => a + n * h, 0) / hoursTotal;
const code = [
  traits.build >= 0.3 ? 'B' : 'R',
  (A.subagentsSpawned || 0) / sessionsN >= 0.5 ? 'D' : 'S',
  traits.night > traits.early || meanHour >= 15 ? 'O' : 'L',
  medianSession >= 20 ? 'M' : 'Q',
].join('');
const codeLegend = {
  B: ['Builder', 'You write more than you read.'], R: ['Reader', 'You explore before you touch anything.'],
  D: ['Delegator', 'You hand work to subagents.'], S: ['Solo', 'You and Claude, one on one.'],
  O: ['Owl', 'You peak late.'], L: ['Lark', 'You peak early.'],
  M: ['Marathon', 'Long, deep sessions.'], Q: ['Quick', 'Short, sharp sessions.'],
};
const codeLegendHe = {
  B: ['בונה', 'כותבים יותר ממה שקוראים.'], R: ['קורא', 'חוקרים לפני שנוגעים בכל דבר.'],
  D: ['מאציל', 'מעבירים עבודה לסאב-אייג׳נטים.'], S: ['סולו', 'רק Claude והמקלדת.'],
  O: ['ינשוף', 'שיא העבודה מאוחר.'], L: ['עפרוני', 'שיא העבודה מוקדם.'],
  M: ['מרתון', 'סשנים ארוכים ועמוקים.'], Q: ['מהיר', 'סשנים קצרים וחדים.'],
};
const legendFor = LANG === 'he' ? codeLegendHe : codeLegend;

// ---------- name ----------
let name = arg('name', null);
if (!name || name === true) {
  try { name = execSync('git config --global user.name', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split(/\s+/)[0]; } catch {}
  if (!name) { try { name = os.userInfo().username; } catch { name = 'You'; } }
  name = cap(String(name));
}

// ---------- assemble ----------
const heat = {};
for (const k of activeDayKeys) heat[k] = A.days[k].prompts || Math.max(1, Math.round((A.days[k].msgs || 0) / 4));
const peakHour = A.hours.indexOf(Math.max(...A.hours));
const fmtHour = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const clockLabel = peakHour >= 21 || peakHour < 4 ? 'Night Owl' : peakHour < 10 ? 'Early Bird' : peakHour < 13 ? 'Morning Builder' : peakHour < 18 ? 'Afternoon Grinder' : 'Evening Shipper';
const firstDay = activeDayKeys[0] || null;
const yearStart = `${YEAR}-01-01`;
const codeFirstDay = codeDayKeys[0] || null;
const coverageGap = codeFirstDay ? Math.round((new Date(codeFirstDay) - new Date(yearStart)) / 864e5) : 0;
// How much of the year can we actually see? (scripts/coverage.mjs) Old keys keep their meaning; new keys are added.
const retentionDays = readRetentionDays(path.join(CLAUDE_DIR, 'settings.json'));
const coverage = computeCoverage({ year: YEAR, A, discovery, history: historyInfo, statsCache: statsInfo, chat, chatDays, retentionDays, claudeDirCount: CLAUDE_DIRS.length });

const data = {
  version: 1, lang: LANG, year: YEAR, name, generatedAt: new Date().toISOString(),
  coverage: { firstDay, lastDay: activeDayKeys.at(-1) || null, codeFirstDay, fromHistoryDays: extraDays, files: totalFiles, chat: !!chat, ...coverage },
  totals: {
    sessions: sessionsMain.length + (A.extraSessions || 0), prompts: A.prompts || 0, replies: A.assistantTurns || 0,
    activeHours: Math.round(wallMinutes / 60), minutes: Math.round(wallMinutes), claudeHours: Math.round(activeMinutes / 60), activeDays: activeDayKeys.length, longestStreak: longest, streakEnd: longestEnd,
    tokens: tokIn + tokOut + tokCR + tokCW, input: tokIn, output: tokOut, cacheRead: tokCR, cacheWrite: tokCW,
    claudeWords: A.claudeWords || 0, promptWords: A.promptWords || 0, linesWritten: A.linesWritten || 0,
    filesTouched: A.filesTouched || 0, subagents: A.subagentsSpawned || 0, commits: A.gitCommits || 0, pushes: A.gitPushes || 0,
    webSearches: A.webSearches || 0, webFetches: A.webFetches || 0, toolCalls: toolTotal, projects: projects.length,
    versions: Object.keys(A.versions || {}).length, medianSessionMin: medianSession,
    chats: chat?.conversations || 0, codeSessions: sessionsMain.filter(s => s.entry !== 'claude.ai').length,
  },
  chat,
  value: {
    usd: Math.round(usd), perActiveDay: Math.round(perDay * 100) / 100, activeTokenDays: realTokenDays, topPct, topBand,
    asOf: PRICES.asOf, priceSource: { file: 'config/prices.json', version: PRICES.version, asOf: PRICES.asOf, note: PRICES.source },
    unknownModelShare: Math.round(unknownModelShare * 1000) / 1000,
    benchmark: `Anthropic (unverified offline): about $${BENCHMARK.meanPerDay} per developer per active day, under $${BENCHMARK.p90PerDay} for 90% of users`,
  },
  models: models.slice(0, 6),
  projects: projects.slice(0, 5).map(p => ({ name: p.name, hours: Math.round(p.minutes / 6) / 10, sessions: p.sessions, prompts: p.prompts })),
  skills: top(A.skills, 5), slash: top(A.slash, 5), tools: top(A.tools, 8),
  mcp: top(Object.fromEntries(Object.entries(A.mcp || {}).filter(([k]) => !/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(k))), 5), agentTypes: top(A.agentTypes, 5),
  langs, useCases: useCases.slice(0, 8),
  clock: { hours: A.hours, peakHour, peakLabel: fmtHour(peakHour), label: clockLabel }, weekdays: A.weekdays,
  heat,
  biggestDay: biggest ? { date: biggest, prompts: A.days[biggest].prompts, hours: Math.round((wallByDay[biggest] || 0) / 6) / 10, claudeHours: Math.round(A.days[biggest].minutes / 6) / 10, sessions: A.days[biggest].sessions } : null,
  longestSession: longestSession ? { project: longestSession.project, minutes: longestSession.activeMin, date: dayKey(new Date(longestSession.start)), prompts: longestSession.prompts } : null,
  receipts: {
    absolutelyRight: A.absolutelyRight || 0, greatQuestion: A.greatQuestion || 0, please: A.please || 0, thanks: A.thanks || 0,
    sorry: A.sorry || 0, swears: A.swears || 0, pushback: A.pushback || 0, interrupts: A.interrupts || 0, allCaps: A.allCaps || 0,
    questions: A.questions || 0, wow: A.wow || 0,
  },
  firstPrompt: A.firstPrompt ? { date: dayKey(new Date(A.firstPrompt.ts)), text: A.firstPrompt.text, project: A.firstPrompt.project } : null,
  entrypoints: A.entrypoints || {},
  personality: { key: persona.key, name: persona.name, tagline: persona.tagline, desc: persona.desc, colors: persona.colors, runnerUp: runnerUp.name, he: BASE_HE[persona0.key] ? { ...BASE_HE[persona0.key], runnerUp: (BASE_HE[runnerUp0.key] || {}).name } : undefined,
    code, legend: code.split('').map(c => ({ letter: c, word: legendFor[c][0], line: legendFor[c][1] })),
    traits: [
      { label: LANG === 'he' ? 'בונה' : 'Builder', value: traits.build }, { label: LANG === 'he' ? 'ינשוף לילה' : 'Night owl', value: traits.night },
      { label: LANG === 'he' ? 'מאציל' : 'Delegator', value: traits.delegate }, { label: LANG === 'he' ? 'מרתוניסט' : 'Marathoner', value: traits.marathon },
    ] },
};

// ---------- extras: auto-loaded extractors (scripts/extras/*.mjs, see CONTRACT.md) ----------
data.extras = {};
{
  const mods = await loadExtras();
  const ctx = { claudeDir: CLAUDE_DIR, year: YEAR, log, A, data, sessions: sessionsMain, activeDayKeys, projects, hasChat: !!chat };
  for (const m of mods) {
    try {
      const mine = extraParts.map(p => p[m.name]).filter(v => v !== undefined);
      const merged = mine.length ? (m.merge ? mine.reduce((a, b) => m.merge(a, b)) : mine[0]) : undefined;
      const out = m.finalize ? await m.finalize(merged, ctx) : merged;
      if (out !== undefined && out !== null) data.extras[m.name] = out;
    } catch (e) { log(`extras: ${m.name} failed: ${e.message}`); }
  }
}

// ---------- profile + story: behavioral personality and tailored slides (see SKILL.md) ----------
data.signals = {
  toolCounts: Object.fromEntries(Object.entries(A.tools || {}).sort((a, b) => b[1] - a[1]).slice(0, 40)),
  mcpServers: Object.keys(A.mcp || {}).filter(k => !/^[0-9a-f]{8}-[0-9a-f]{4}/i.test(k)).length,
  skillsTotal: Object.values(A.skills || {}).reduce((a, b) => a + b, 0), slashTotal: Object.values(A.slash || {}).reduce((a, b) => a + b, 0),
  todoUpdates: A.todoUpdates || 0,
};
try {
  const catalog = loadCatalog(SKILL);
  const discovered = discoverSlides(SKILL);
  const profile = buildProfile(data);
  attachMenus(profile, data, catalog, discovered);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const profilePath = path.join(OUT_DIR, `claude-wrapped-${YEAR}.profile.json`);
  fs.writeFileSync(profilePath, JSON.stringify(profile, null, 2));
  if (PROFILE_ONLY) { console.log(profilePath); process.exit(0); }

  const storyPath = STORY_ARG || path.join(OUT_DIR, `claude-wrapped-${YEAR}.story.json`);
  let raw, haveStory = false;
  if (fs.existsSync(storyPath)) {
    try { raw = readStoryFile(storyPath); haveStory = true; } catch (e) { log(`Could not read the story file (${e.message}). Using the deterministic story.`); }
  } else if (STORY_ARG) log(`Story file not found: ${STORY_ARG}. Using the deterministic story.`);
  const result = validateStory(haveStory ? raw : null, { profile, catalog, data, avail: slideAvailability(data, catalog, discovered), noStory: !haveStory });
  applyStory(data, result);
  if (haveStory) {
    if (result.source === 'claude') log(`Story: using Claude's story (${result.story.persona.name}, ${result.story.slides.length} slides).`);
    else log(`Story: ${result.source === 'fallback' ? 'could not use the story file at all' : 'used the story file only where it was valid'}; the rest is the deterministic story.`);
    for (const e of result.errors) log(`  story error: ${e}`);
    for (const w of result.warnings) log(`  story note: ${w}`);
  }
} catch (e) { log(`Personality story skipped, using the basic personality (${e.message}).`); }

// ---------- render ----------
fs.mkdirSync(OUT_DIR, { recursive: true });
const jsonPath = path.join(OUT_DIR, `claude-wrapped-${YEAR}.json`);
fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2));
const tpl = fs.readFileSync(path.join(SKILL, 'assets', 'template.html'), 'utf8');
const slidesDir = path.join(SKILL, 'assets', 'slides-extra');
const extraSlides = fs.existsSync(slidesDir)
  ? fs.readdirSync(slidesDir).filter(f => f.endsWith('.js')).sort().map(f => `// --- slides-extra/${f}\n{\n${fs.readFileSync(path.join(slidesDir, f), 'utf8')}\n}`).join('\n')
  : '';
const storyRuntimeFile = path.join(SKILL, 'assets', 'story-runtime.js');
const storyRuntime = fs.existsSync(storyRuntimeFile) ? fs.readFileSync(storyRuntimeFile, 'utf8') : '';
// Optional personality symbol (a PNG/WebP/SVG you made, named <archetype key>.<ext> in assets/symbols/), inlined for the page only.
{
  const key = data.story?.persona?.key || data.personality?.key, dir = path.join(SKILL, 'assets', 'symbols');
  if (key && /^[a-z0-9_]+$/.test(key) && fs.existsSync(dir)) {
    for (const ext of ['png', 'webp', 'jpg', 'jpeg', 'svg']) {
      const f = path.join(dir, key + '.' + ext);
      if (fs.existsSync(f)) { const mime = ext === 'svg' ? 'image/svg+xml' : ext === 'jpg' ? 'image/jpeg' : 'image/' + ext; data.symbols = { [key]: 'data:' + mime + ';base64,' + fs.readFileSync(f).toString('base64') }; break; }
    }
  }
}
// The personality wall: every catalog personality with a small glyph (assets/symbols/thumbs, white on transparent),
// so the page can run a "which one are you?" lottery before the reveal. Skipped when the person's key is not in the catalog.
try {
  const key = data.story?.persona?.key || data.personality?.key;
  const all = JSON.parse(fs.readFileSync(path.join(SKILL, 'catalog', 'archetypes.json'), 'utf8')).archetypes;
  const thumbs = path.join(SKILL, 'assets', 'symbols', 'thumbs');
  if (key && all.some(a => a.key === key)) {
    data.wall = all.map(a => {
      const f = path.join(thumbs, a.key + '.png');
      return { k: a.key, n: (LANG !== 'en' && a[LANG]?.name) || a.name, c: a.colors,
        g: fs.existsSync(f) ? 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') : null };
    });
  }
} catch (e) { log(`Personality wall skipped (${e.message}).`); }
const cardBlocksSrc = fs.readFileSync(path.join(HERE, 'cardblocks.mjs'), 'utf8').replace(/^export /gm, '');
const cardDrawSrc = fs.readFileSync(path.join(SKILL, 'assets', 'card-draw.js'), 'utf8');
const html = tpl
  .replace('/*__WRAPPED_DATA__*/null', () => JSON.stringify(data).replace(/</g, '\\u003c'))
  .replace('/*__EXTRA_SLIDES__*/', () => extraSlides)
  .replace('/*__STORY_HOOK__*/', () => storyRuntime)
  .replace('/*__CARD_BLOCKS__*/', () => cardBlocksSrc)
  .replace('/*__CARD_DRAW__*/', () => cardDrawSrc);
const htmlPath = path.join(OUT_DIR, `claude-wrapped-${YEAR}.html`);
fs.writeFileSync(htmlPath, html);

const t = data.totals;
log('');
log(`Done. ${t.prompts.toLocaleString()} prompts, ${t.activeHours.toLocaleString()} hours, ${t.activeDays} active days, top model ${models[0]?.name || 'n/a'}, personality ${data.personality?.name || persona.name}.`);
if (chat) log(`Claude app: ${chat.conversations.toLocaleString()} chats, ${chat.messages.toLocaleString()} messages, ${chat.artifacts} artifacts.`);
if (data.coverage.partial) log(`Note: we can only see your history from ${data.coverage.windowStart} (coverage: ${data.coverage.confidence}). Claude Code may delete old sessions (default ${data.coverage.retentionDays} days); setting "cleanupPeriodDays" in ~/.claude/settings.json keeps more.`);
console.log(htmlPath);

if (OPEN) {
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', htmlPath], { detached: true, stdio: 'ignore' }).unref();
    else if (process.platform === 'darwin') spawn('open', [htmlPath], { detached: true, stdio: 'ignore' }).unref();
    else spawn('xdg-open', [htmlPath], { detached: true, stdio: 'ignore' }).unref();
  } catch {}
}
