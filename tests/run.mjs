// Claude Wrapped test harness. Dependency-free (node:test). Run either of:
//   node --test tests/        (or)        node tests/run.mjs
// Every test is hermetic: fake CLAUDE_CONFIG_DIR, fake HOME/APPDATA, output in a temp dir. Set KEEP_TMP=1 to keep the temp dir.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildScenario, SCENARIOS, YEAR, ALL_SECRETS } from './make-fixtures.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const WRAPPED = path.join(ROOT, 'scripts', 'wrapped.mjs');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-test-'));
const FIX = path.join(TMP, 'fixtures');
const HOME = path.join(TMP, 'home');
fs.mkdirSync(HOME, { recursive: true });
after(() => { if (!process.env.KEEP_TMP) fs.rmSync(TMP, { recursive: true, force: true }); else console.log('kept', TMP); });

// Hosts the generated page may mention. Google Fonts is a known gap (it should be bundled locally); remove it from here
// when the fonts are inlined, and the test will then enforce a fully offline page.
export const ALLOWED_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'www.w3.org'];

// ---------- helpers ----------
const RAN = [], SKIPPED = [];
function optional(name, cond, fn) { if (!cond) { SKIPPED.push(name); return; } RAN.push(name); fn(); }

function snapshot(dir) {
  const m = new Map();
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { const st = fs.statSync(p); m.set(path.relative(dir, p), `${st.size}:${st.mtimeMs}`); } } };
  if (fs.existsSync(dir)) walk(dir);
  return m;
}
function diffSnap(a, b) {
  const out = [];
  for (const [k, v] of b) if (!a.has(k)) out.push('added ' + k); else if (a.get(k) !== v) out.push('changed ' + k);
  for (const k of a.keys()) if (!b.has(k)) out.push('removed ' + k);
  return out;
}

const cache = new Map();
function fixture(name) { if (!cache.has(name)) cache.set(name, { fx: buildScenario(name, FIX) }); return cache.get(name).fx; }

function execute(name, { extraArgs = [], tag = name, claudeDirs } = {}) {
  const key = `${name}|${tag}|${extraArgs.join(' ')}`;
  const c = cache.get(key); if (c) return c;
  const fx = fixture(name);
  const outDir = path.join(TMP, 'out', tag);
  const scenarioRoot = path.join(FIX, name);
  const before = snapshot(scenarioRoot), homeBefore = snapshot(HOME);
  const env = { ...process.env, HOME, USERPROFILE: HOME, APPDATA: path.join(HOME, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(HOME, 'AppData', 'Local'),
    CLAUDE_CONFIG_DIR: fx.claudeDir, NO_COLOR: '1', ...fx.env };
  const t0 = Date.now();
  const p = spawnSync(process.execPath, [WRAPPED, '--no-open', '--year', String(YEAR), '--out', outDir, ...fx.args, ...extraArgs],
    { env, encoding: 'utf8', timeout: 240000, maxBuffer: 256 * 1024 * 1024 });
  const r = { name, fx, status: p.status, signal: p.signal, stdout: p.stdout || '', stderr: p.stderr || '', ms: Date.now() - t0, outDir };
  r.jsonPath = path.join(outDir, `claude-wrapped-${YEAR}.json`); r.htmlPath = path.join(outDir, `claude-wrapped-${YEAR}.html`);
  r.json = fs.existsSync(r.jsonPath) ? fs.readFileSync(r.jsonPath, 'utf8') : null;
  r.html = fs.existsSync(r.htmlPath) ? fs.readFileSync(r.htmlPath, 'utf8') : null;
  try { r.data = r.json ? JSON.parse(r.json) : null; } catch { r.data = null; }
  r.mutated = diffSnap(before, snapshot(scenarioRoot)).concat(diffSnap(homeBefore, snapshot(HOME)).map(x => 'HOME ' + x));
  cache.set(key, r);
  return r;
}

const DATA_RE = /<script id="wrapped-data" type="application\/json">([\s\S]*?)<\/script>/;
const splitHtml = html => { const m = html.match(DATA_RE); return { block: m ? m[1] : null, rest: m ? html.replace(DATA_RE, '') : html }; };
const collapse = s => s.replace(/\s+/g, ' ').slice(0, 160);
const sum = a => a.reduce((x, y) => x + y, 0);

// ---------- checks every successful run must pass ----------
function commonChecks(r) {
  const label = `[${r.name}]`;
  assert.equal(r.status, 0, `${label} exit code (stderr: ${r.stderr.slice(-400)})`);
  assert.ok(r.json && r.html, `${label} output files exist`);
  assert.ok(r.data, `${label} JSON parses`);
  const d = r.data, T = d.totals || {};
  const { block, rest } = splitHtml(r.html);
  assert.ok(block, `${label} data block present in html`);
  assert.deepEqual((({ symbols, wall, ...o }) => o)(JSON.parse(block)), d, `${label} data embedded in the page (minus page-only symbols and wall) equals the JSON file`);
  assert.ok(!/\/\*__[A-Z_]+__\*\//.test(r.html), `${label} no leftover /*__MARKER__*/ in html`);
  assert.ok(!/__AIS_LOGO|__[A-Z]+_LOGO__/.test(r.html), `${label} no leftover logo placeholders`);
  assert.ok(/<meta charset="utf-8"/i.test(r.html), `${label} html declares utf-8`);
  // no network APIs in page code (user data excluded: a prompt may legitimately contain the word fetch)
  const bad = rest.match(/\b(fetch\s*\(|XMLHttpRequest|sendBeacon|new\s+WebSocket|new\s+EventSource|importScripts\s*\()/);
  assert.ok(!bad, `${label} page code uses a network API: ${bad && bad[0]}`);
  const hosts = new Set([...rest.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)].map(m => m[1].toLowerCase()));
  for (const attr of rest.matchAll(/(?:src|href)=["']\/\/([a-z0-9.-]+)/gi)) hosts.add(attr[1].toLowerCase());
  for (const h of hosts) assert.ok(ALLOWED_HOSTS.includes(h), `${label} page references external host ${h} (allowed: ${ALLOWED_HOSTS.join(', ')})`);
  // every inline classic script must parse
  let n = 0;
  for (const m of rest.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g)) { n++; assert.doesNotThrow(() => new vm.Script(m[1], { filename: `${r.name}-inline-${n}.js` }), `${label} inline script ${n} parses`); }
  assert.ok(n >= 1, `${label} at least one inline script`);
  // secrets never leave the fixtures
  for (const s of ALL_SECRETS) for (const [where, text] of [['html', r.html], ['json', r.json], ['stdout', r.stdout], ['stderr', r.stderr]]) assert.ok(!text.includes(s), `${label} secret ${s} leaked into ${where}`);
  // read-only: nothing under the fixtures or the fake home was created/changed
  assert.deepEqual(r.mutated, [], `${label} tool wrote outside --out: ${r.mutated.join(', ')}`);
  // invariants on core fields
  assert.equal(d.year, YEAR);
  for (const k of ['prompts', 'sessions', 'activeDays', 'activeHours', 'minutes', 'claudeHours', 'longestStreak']) assert.ok(Number.isFinite(T[k]) && T[k] >= 0, `${label} totals.${k} is a non-negative number (${T[k]})`);
  assert.ok(Math.abs(T.minutes - T.activeHours * 60) <= 30, `${label} minutes ~ activeHours*60 (${T.minutes} vs ${T.activeHours})`);
  assert.ok(T.activeHours <= T.activeDays * 24, `${label} activeHours <= activeDays*24`);
  assert.ok(T.longestStreak <= T.activeDays && (T.activeDays === 0 || T.longestStreak >= 1), `${label} streak within activeDays`);
  assert.equal(d.clock?.hours?.length, 24); assert.equal(sum(d.clock.hours), T.prompts, `${label} clock.hours sums to prompts`);
  assert.equal(d.weekdays?.length, 7); assert.equal(sum(d.weekdays), T.prompts, `${label} weekdays sums to prompts`);
  assert.equal(Object.keys(d.heat || {}).length, T.activeDays, `${label} heat has one entry per active day`);
  const shares = (d.models || []).map(m => m.share); assert.ok(shares.every(x => x >= 0 && x <= 1.0001) && sum(shares) <= 1.0001, `${label} model shares sane`);
  assert.ok(d.coverage && typeof d.coverage.partial === 'boolean' && d.coverage.firstDay <= d.coverage.lastDay, `${label} coverage basics`);
  assert.ok(d.personality?.name && /^[A-Z]{4}$/.test(d.personality.code || ''), `${label} personality present`);
  if (d.value && typeof d.value.usd === 'number') assert.ok(d.value.usd >= 0, `${label} value.usd >= 0`);
  // optional checks for features other workers are adding (run only when the feature is present)
  optional(`${r.name}: extras are plain JSON objects`, d.extras && Object.keys(d.extras).length, () => { assert.equal(typeof d.extras, 'object'); for (const [k, v] of Object.entries(d.extras)) assert.ok(v !== undefined, `extras.${k} defined`); });
  const slideDir = path.join(ROOT, 'assets', 'slides-extra'), slideFiles = fs.existsSync(slideDir) ? fs.readdirSync(slideDir).filter(f => f.endsWith('.js')) : [];
  optional(`${r.name}: every slides-extra file is injected`, slideFiles.length, () => { for (const f of slideFiles) assert.ok(rest.includes(`slides-extra/${f}`), `${label} ${f} injected`); });
  optional(`${r.name}: story runtime injected`, fs.existsSync(path.join(ROOT, 'assets', 'story-runtime.js')), () => assert.ok(rest.includes(fs.readFileSync(path.join(ROOT, 'assets', 'story-runtime.js'), 'utf8').trim().slice(0, 60)), `${label} story runtime present`));
  // windowStart..windowEnd is the dense-transcript window; firstDay/codeFirstDay may be earlier (sparse history.jsonl days)
  optional(`${r.name}: coverage window is a sane date range inside the year`, typeof d.coverage.windowStart === 'string', () => {
    const c = d.coverage, iso = /^\d{4}-\d{2}-\d{2}$/;
    assert.ok(iso.test(c.windowStart) && iso.test(c.windowEnd), `${label} window dates`);
    assert.ok(c.windowStart <= c.windowEnd && c.windowStart >= `${YEAR}-01-01` && c.windowEnd <= `${YEAR}-12-31`, `${label} window ${c.windowStart}..${c.windowEnd}`);
  });
  optional(`${r.name}: coverage.sources lists what was read`, Array.isArray(d.coverage.sources), () => assert.ok(d.coverage.sources.every(s => typeof s.id === 'string'), `${label} each source has an id`));
  return d;
}

// ================= scenarios =================
test('full-year: exact counts from a 12-month fixture', () => {
  const r = execute('full-year'), d = commonChecks(r), m = r.fx.meta, T = d.totals;
  assert.equal(T.prompts, m.prompts, 'prompts'); assert.equal(T.replies, m.replies, 'replies'); assert.equal(T.sessions, m.sessions, 'sessions');
  assert.equal(T.activeDays, m.days.size, 'activeDays'); assert.equal(T.projects, 3, 'projects');
  assert.equal(T.commits, m.commits, 'commits'); assert.equal(T.pushes, m.pushes, 'pushes'); assert.equal(T.subagents, m.subagents, 'subagents');
  assert.equal(T.promptWords, m.promptWords, 'promptWords');
  for (const k of ['please', 'thanks', 'sorry', 'pushback', 'allCaps', 'questions', 'wow']) assert.equal(d.receipts[k === 'allCaps' ? 'allCaps' : k], m.receipts[k], `receipts.${k}`);
  assert.equal(d.receipts.interrupts, m.interrupts, 'interrupts');
  assert.equal(d.coverage.partial, false); assert.equal(d.coverage.codeFirstDay, `${YEAR}-01-03`);
  const names = d.models.map(x => x.name); for (const n of ['Sonnet 4.5', 'Opus 4.1', 'Haiku 4.5']) assert.ok(names.includes(n), `model ${n} in ${names}`);
  assert.equal(d.models[0].name, 'Sonnet 4.5', 'top model');
  for (const t of ['Read', 'Edit']) assert.equal(d.tools.find(x => x.name === t)?.count, m.tools[t], `tool ${t}`);
  assert.equal(d.slash.find(x => x.name === 'deploy')?.count, m.slash.deploy, '/deploy counted'); assert.ok(!d.slash.some(x => x.name === 'clear'), 'built-in /clear not listed');
  assert.equal(d.firstPrompt.text, collapse(m.firstPromptText), 'first prompt of the year');
  assert.ok(d.useCases.length >= 2, 'several use cases'); assert.ok(d.langs.some(l => l.name === 'TypeScript'), 'TypeScript language');
});

// Workers finish in a different order each run, so any tie-break that depends on merge order makes output flaky.
// Run `node tests/flaky.mjs`-style 10x loops by hand if this ever passes once and fails later.
const strip = (o, withExtras) => { const c = JSON.parse(JSON.stringify(o)); delete c.generatedAt; if (!withExtras) delete c.extras; return c; };
test('full-year: core output is deterministic (same input, same JSON except generatedAt and extras)', () => {
  const a = execute('full-year'), b = execute('full-year', { tag: 'full-year-2' }), c = execute('full-year', { tag: 'full-year-3' });
  assert.deepEqual(strip(b.data), strip(a.data)); assert.deepEqual(strip(c.data), strip(a.data));
});
test('full-year: extras output is deterministic too', { todo: 'extras.mistakes.private.instructions ties are ordered by worker completion order (flaky ~8 of 9 runs); needs a stable tie-break' }, () => {
  const a = execute('full-year'), b = execute('full-year', { tag: 'full-year-2' }), c = execute('full-year', { tag: 'full-year-3' });
  assert.deepEqual(strip(b.data, true), strip(a.data, true)); assert.deepEqual(strip(c.data, true), strip(a.data, true));
});

test('partial-30-days: coverage reports a partial year', () => {
  const r = execute('partial-30-days'), d = commonChecks(r);
  assert.equal(d.totals.prompts, r.fx.meta.prompts); assert.equal(d.coverage.partial, true, 'coverage.partial');
  assert.equal(d.coverage.codeFirstDay, r.fx.firstDay);
  optional('partial-30-days: windowStart equals first transcript day', typeof d.coverage.windowStart === 'string', () => assert.equal(d.coverage.windowStart, r.fx.firstDay));
  optional('partial-30-days: coverage.sources has a found Claude Code source', Array.isArray(d.coverage.sources), () => assert.ok(d.coverage.sources.some(s => s.found), 'a source with found=true'));
  optional('partial-30-days: coverage.confidence is not "full"', typeof d.coverage.confidence === 'string', () => assert.notEqual(d.coverage.confidence, 'full'));
});

test('partial-with-history: history.jsonl and stats-cache.json extend the calendar', () => {
  const r = execute('partial-with-history'), d = commonChecks(r), m = r.fx.meta;
  assert.equal(d.totals.prompts, m.prompts + m.historyPrompts, 'history prompts added');
  assert.equal(d.totals.activeDays, m.days.size + r.fx.historyOnlyDays, 'history-only days added');
  assert.equal(d.coverage.fromHistoryDays, r.fx.historyOnlyDays);
  assert.equal(d.coverage.codeFirstDay, r.fx.firstHistoryDay);
  assert.equal(d.coverage.partial, true);
  optional('partial-with-history: window is the dense transcript window, history days are listed separately', typeof d.coverage.windowStart === 'string', () => {
    assert.equal(d.coverage.windowStart, `${YEAR}-12-02`, 'windowStart = first transcript day, not the first history day');
    if (d.coverage.historyOnlyDays) assert.equal(d.coverage.historyOnlyDays.length, r.fx.historyOnlyDays, 'historyOnlyDays');
  });
});

test('empty: no ~/.claude/projects -> clear message, exit 2, no output', () => {
  const r = execute('empty');
  assert.equal(r.status, 2, 'exit code'); assert.match(r.stderr, r.fx.expectStderr);
  assert.equal(r.html, null, 'no page written'); assert.deepEqual(r.mutated, []);
  for (const s of ALL_SECRETS) assert.ok(!r.stderr.includes(s));
});

test('empty-projects-dir: projects folder without sessions -> clear message, exit 2', () => {
  const r = execute('empty-projects-dir');
  assert.equal(r.status, 2); assert.match(r.stderr, r.fx.expectStderr); assert.equal(r.html, null);
  assert.match(r.stderr, /--year 2024|Claude app user|Export data/, 'tells the user what to do next');
});

test('hebrew-prompts: Hebrew and mixed prompts are counted and survive the round trip', () => {
  const r = execute('hebrew-prompts'), d = commonChecks(r), m = r.fx.meta;
  assert.equal(d.totals.prompts, m.prompts); assert.equal(d.totals.promptWords, m.promptWords, 'words (whitespace-separated tokens)');
  assert.equal(d.firstPrompt.text, collapse(m.firstPromptText), 'first prompt keeps its Hebrew letters');
  assert.ok(/[\u0590-\u05FF]/.test(r.json), 'Hebrew present in JSON'); assert.ok(d.receipts.please >= m.englishReceipts.please, 'English please still counted in mixed text');
  assert.ok(d.totals.sessions >= 6);
});
test('hebrew-prompts: Hebrew please/thanks/sorry/pushback are detected', () => {
  const r = execute('hebrew-prompts'), d = r.data, h = r.fx.meta.hebrewReceipts;
  for (const k of Object.keys(h)) assert.equal(d.receipts[k], h[k], `receipts.${k} should include Hebrew prompts`);
});

test('heavy-tools: MCP servers, skills, inventory files; no secret ever leaks', () => {
  const r = execute('heavy-tools'), d = commonChecks(r), m = r.fx.meta; // commonChecks scans for every fake secret
  assert.equal(d.totals.prompts, m.prompts);
  for (const s of ['github', 'postgres', 'playwright']) assert.equal(d.mcp.find(x => x.name === s)?.count, m.mcp[s], `mcp ${s}`);
  assert.ok(!d.mcp.some(x => /^[0-9a-f]{8}-/.test(x.name)), 'uuid-named MCP servers are hidden from the top list');
  for (const s of ['frontend-design', 'vercel:deploy']) assert.equal(d.skills.find(x => x.name === s)?.count, m.skills[s], `skill ${s}`);
  assert.equal(d.tools.find(x => x.name === 'MCP')?.count, sum(Object.values(m.mcp)), 'MCP tool bucket');
  const ex = JSON.stringify(d.extras || {});
  optional('heavy-tools: inventory reports the installed-but-never-used plugin', d.extras?.inventory, () => assert.ok(ex.includes('never-used'), 'inventory mentions never-used@claude-plugins-official'));
  optional('heavy-tools: inventory sees used MCP servers', d.extras?.inventory, () => assert.ok(ex.includes('github'), 'github in inventory'));
  optional('heavy-tools: config parsed by key names only (unused-server named, no values)', d.extras?.inventory, () => assert.ok(ex.includes('unused-server') || !ex.includes('mcpServers'), 'ok'));
  optional('heavy-tools: mistakes extractor keeps tool-error text short and secret-free', d.extras?.mistakes, () => assert.ok(!/sk-ant-|ghp_/.test(ex), 'no token-shaped strings in extras.mistakes'));
});

test('malformed: garbage lines, BOM, empty/junk files, 3 MB and 5 MB tool results do not break the run', () => {
  const r = execute('malformed'), d = commonChecks(r), m = r.fx.meta;
  assert.ok(d.totals.prompts >= m.prompts - m.softLost && d.totals.prompts <= m.prompts, `prompts ${d.totals.prompts} within [${m.prompts - m.softLost}, ${m.prompts}]`);
  assert.ok(!/\n\s+at .*:\d+:\d+/.test(r.stderr), 'no stack trace on stderr'); assert.ok(r.ms < 90000, `finished in ${r.ms} ms`);
});
test('malformed: a null element in message.content does not drop the rest of the file', () => {
  const r = execute('malformed'); assert.equal(r.data.totals.prompts, r.fx.meta.prompts);
});

test('subagents-worktrees: subagent prompts excluded, worktrees credited to the repo', () => {
  const r = execute('subagents-worktrees'), d = commonChecks(r), m = r.fx.meta;
  assert.equal(d.totals.prompts, m.prompts, 'sidechain prompts are not human prompts');
  assert.deepEqual(d.projects.map(p => p.name), [m.repoName], 'one project, named after the repo not the worktree');
  assert.equal(d.totals.subagents, m.subTasks); for (const t of ['Explore', 'general-purpose']) assert.ok(d.agentTypes.some(a => a.name === t), `agent type ${t}`);
  assert.ok(!JSON.stringify(d).includes('SUBAGENT TASK PROMPT'), 'subagent prompt text not in output');
});

test('windows-posix-paths: project names from C:\\ , /home and paths with spaces', () => {
  const r = execute('windows-posix-paths'), d = commonChecks(r), m = r.fx.meta;
  assert.equal(d.totals.prompts, m.prompts); assert.equal(d.totals.projects, 3);
  const names = d.projects.map(p => p.name);
  assert.ok(names.includes('proj-posix') && names.includes('proj mac'), `posix names in ${JSON.stringify(names)}`);
  if (process.platform === 'win32') assert.ok(names.includes('proj-win'), `windows name in ${JSON.stringify(names)}`);
  else optional('windows-posix-paths: C:\\ cwd named correctly on a POSIX host', false, () => {}); // path.basename cannot split backslashes on POSIX: documented gap
  for (const l of ['Python', 'Rust']) assert.ok(d.langs.some(x => x.name === l), `language ${l}`);
});

test('special-chars: $&, $\', </script>, backticks and a hostile --name cannot corrupt the page', () => {
  const r = execute('special-chars'), d = commonChecks(r), m = r.fx.meta; // commonChecks: embedded data == JSON file, scripts parse
  assert.equal(d.firstPrompt.text, collapse(m.nasty), 'first prompt stored verbatim');
  assert.equal(d.name, 'Al</script>$&ex', 'name stored verbatim'); assert.ok(d.projects.some(p => p.name === 'p$&rj'), 'project name with $&');
  assert.ok(!splitHtml(r.html).block.includes('</script'), 'no raw </script> inside the data block');
  assert.equal(d.totals.prompts, m.prompts);
});

test('multi-dir: a second config dir adds its sessions', { todo: 'multi-source support is being added by coverage-sources; this test assumes a repeated --claude-dir flag' }, () => {
  const fx = fixture('multi-dir'), a = execute('multi-dir', { tag: 'multi-a' });
  assert.equal(a.data.totals.prompts, fx.meta.prompts, 'single dir baseline');
  const src = fs.readFileSync(WRAPPED, 'utf8') + (fs.existsSync(path.join(ROOT, 'scripts', 'sources.mjs')) ? fs.readFileSync(path.join(ROOT, 'scripts', 'sources.mjs'), 'utf8') : '');
  assert.ok(/claude-dir/.test(src), 'no --claude-dir flag in the tool yet');
  const both = execute('multi-dir', { tag: 'multi-both', extraArgs: ['--claude-dir', fx.claudeDir, '--claude-dir', fx.extraDirs[0]] });
  assert.equal(both.data.totals.prompts, fx.meta.prompts + fx.metaB.prompts);
});

test('summary: which optional checks ran', t => {
  t.diagnostic(`optional checks that ran (${RAN.length}): ${[...new Set(RAN)].join(' | ') || 'none'}`);
  t.diagnostic(`optional checks skipped, feature not present (${SKIPPED.length}): ${[...new Set(SKIPPED)].join(' | ') || 'none'}`);
  console.log(`\n[wrapped tests] optional checks ran: ${RAN.length}, skipped: ${SKIPPED.length}`);
  for (const n of new Set(RAN)) console.log('  ran     ', n);
  for (const n of new Set(SKIPPED)) console.log('  skipped ', n);
});
