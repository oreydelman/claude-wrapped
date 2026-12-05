#!/usr/bin/env node
// Synthetic CLAUDE_CONFIG_DIR trees for testing Claude Wrapped. No real user data is used:
// line shapes were derived from key names only; all text, paths and secrets here are invented.
//
//   node tests/make-fixtures.mjs <outdir> [scenario ...]     (default: all scenarios)
//
// Library use:  import { buildScenario, SCENARIOS } from './make-fixtures.mjs'
//   const fx = buildScenario('full-year', rootDir)  ->  { name, claudeDir, extraDirs, year, args, meta, expectExit }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const YEAR = 2025; // fixed so tests are deterministic whatever today's date is; always run with --year 2025

// Fake secrets. NONE of these strings may ever appear in the generated JSON/HTML/stdout/stderr.
export const SECRETS = {
  config: ['FAKE-SECRET-ENV-1b2c3d4e', 'FAKE-SECRET-ARGS-55aa99ff', 'FAKE-SECRET-PLUGIN-0d0d0d0d', 'FAKE-SECRET-APIKEYHELPER-77e1', 'FAKE-SECRET-URLCRED-9a9a9a'],
  toolResult: ['sk-ant-api03-FIXTUREFAKEKEY-AAAAAAAAAAAAAAAA', 'ghp_FIXTUREFAKETOKEN0000000000000000000000'],
};
export const ALL_SECRETS = [...SECRETS.config, ...SECRETS.toolResult];

// ---------- tiny deterministic RNG ----------
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const MODELS = { sonnet: 'claude-sonnet-4-5-20250929', opus: 'claude-opus-4-1-20250805', haiku: 'claude-haiku-4-5-20251001' };

// English prompt bank; f = receipt flags the scanner should count for that exact text.
export const BANK = [
  { t: 'add a login form to the landing page', f: {} },
  { t: 'please fix the failing test in the cart module', f: { please: 1 } },
  { t: 'thanks, that looks great', f: { thanks: 1 } },
  { t: 'that is not right, try again', f: { pushback: 1 } },
  { t: 'why does the build crash on startup?', f: { questions: 1 } },
  { t: 'REFACTOR THE WHOLE DATA LAYER RIGHT NOW', f: { allCaps: 1 } },
  { t: 'wow this is amazing work', f: { wow: 1 } },
  { t: 'sorry, I meant the other file', f: { sorry: 1 } },
  { t: 'deploy the site to vercel', f: {} },
  { t: 'can you explain how the router works?', f: { questions: 1 } },
];
// Hebrew prompts (invented sentences). Whitespace-separated tokens are what the scanner counts as words.
export const HEBREW = [
  'בבקשה תתקן את הבאג בקובץ הזה',
  'תודה רבה, זה עובד מצוין!',
  'סליחה, התכוונתי לפונקציה אחרת',
  'זה לא עובד, נסה שוב',
  'איך אפשר להוסיף כפתור התחברות לדף הבית?',
  'please add a dark mode toggle, בבקשה',
  'מעולה! עכשיו תריץ את הבדיקות',
  'תסביר לי מה הקוד הזה עושה',
];

const uuid = () => crypto.randomUUID();
const projDirName = cwd => cwd.replace(/[^A-Za-z0-9]/g, '-');
const wordsOf = s => s.split(/[ \n\t\r]+/).filter(Boolean).length;
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function newMeta() {
  return { prompts: 0, replies: 0, promptWords: 0, days: new Set(), projects: new Set(), commits: 0, pushes: 0, subagents: 0, tools: {},
    models: {}, receipts: { please: 0, thanks: 0, sorry: 0, pushback: 0, allCaps: 0, questions: 0, wow: 0 }, slash: {}, sessions: 0, mcp: {}, skills: {}, firstPromptText: null, firstTs: Infinity };
}

class Session {
  constructor(meta, { cwd, start, model = MODELS.sonnet, entry = 'cli', sidechain = false, version = '2.1.0' }) {
    Object.assign(this, { meta, cwd, model, entry, sidechain, version });
    this.sid = uuid(); this.t = start.getTime(); this.lines = []; this.parent = null;
    if (!sidechain) meta.sessions++;
  }
  ts(sec = 0) { this.t += sec * 1000; return new Date(this.t).toISOString(); }
  base(type) { const u = uuid(); const o = { parentUuid: this.parent, isSidechain: this.sidechain, type, uuid: u, timestamp: this.ts(0), userType: 'external', entrypoint: this.entry, cwd: this.cwd, sessionId: this.sid, version: this.version, gitBranch: 'main' }; this.parent = u; return o; }
  count(text, flags = {}) {
    if (this.sidechain) return;
    const m = this.meta; m.prompts++; m.promptWords += wordsOf(text);
    const d = new Date(this.t); m.days.add(dayKey(d));
    if (this.t < m.firstTs) { m.firstTs = this.t; m.firstPromptText = text; }
    for (const [k, v] of Object.entries(flags)) m.receipts[k] += v;
  }
  prompt(text, flags = {}, asString = false) {
    this.ts(20 + (text.length % 30));
    const o = { ...this.base('user'), promptId: uuid(), message: { role: 'user', content: asString ? text : [{ type: 'text', text }] } };
    this.lines.push(o); this.count(text, flags); return o;
  }
  slash(name, args = '') {
    this.ts(15);
    const text = `<command-message>${name}</command-message>\n<command-name>/${name}</command-name>\n<command-args>${args}</command-args>`;
    this.lines.push({ ...this.base('user'), promptId: uuid(), message: { role: 'user', content: text } });
    if (!this.sidechain) { this.meta.slash[name] = (this.meta.slash[name] || 0) + 1; }
    this.count(args || '/' + name, {}); // scanner scores the args (or the command name when there are none)
  }
  interrupt() { this.ts(5); if (!this.sidechain) this.meta.interrupts = (this.meta.interrupts || 0) + 1; this.lines.push({ ...this.base('user'), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user]' }] } }); }
  // One assistant API message, streamed as one line per content block (all share message.id, like the real logs).
  assistant({ text = null, tools = [], model = this.model, usage = null } = {}) {
    this.ts(8);
    const id = 'msg_' + crypto.randomBytes(8).toString('hex');
    const u = usage || { input_tokens: 40 + (this.t % 90), output_tokens: 200 + (this.t % 300), cache_read_input_tokens: 5000 + (this.t % 4000), cache_creation_input_tokens: 300, service_tier: 'standard' };
    const blocks = [];
    if (text != null) blocks.push({ type: 'text', text });
    const ids = [];
    for (const t of tools) { const tid = 'toolu_' + crypto.randomBytes(8).toString('hex'); ids.push(tid); blocks.push({ type: 'tool_use', id: tid, name: t.name, input: t.input || {} }); }
    for (const b of blocks.length ? blocks : [{ type: 'text', text: '' }]) {
      this.lines.push({ ...this.base('assistant'), message: { id, type: 'message', role: 'assistant', model, content: [b], stop_reason: null, usage: u } });
    }
    if (!this.sidechain) {
      const m = this.meta; m.replies++; m.models[model] = (m.models[model] || 0) + 1;
      for (const t of tools) {
        m.tools[t.name] = (m.tools[t.name] || 0) + 1;
        if (t.name === 'Task' || t.name === 'Agent') m.subagents++;
        if (t.name === 'Bash') { const c = t.input?.command || ''; if (/\bgit\b[^\n]*\bcommit\b/.test(c)) m.commits++; if (/\bgit\b[^\n]*\bpush\b/.test(c)) m.pushes++; }
        if (t.name.startsWith('mcp__')) { const s = t.name.split('__')[1]; m.mcp[s] = (m.mcp[s] || 0) + 1; }
        if (t.name === 'Skill') m.skills[t.input.skill] = (m.skills[t.input.skill] || 0) + 1;
      }
    }
    return ids;
  }
  toolResult(toolUseId, text, isError = false) {
    this.ts(2);
    this.lines.push({ ...this.base('user'), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: toolUseId, content: text, is_error: isError }] }, toolUseResult: { stdout: text.slice(0, 50), stderr: '', interrupted: false } });
  }
  // prompt -> assistant tool calls -> results -> reply
  turn({ prompt, flags = {}, tools = [], results = [], reply = 'Done.', asString = false, model } = {}) {
    this.prompt(prompt, flags, asString);
    if (tools.length) {
      const ids = this.assistant({ text: 'Working on it.', tools, model });
      ids.forEach((id, i) => { const r = results[i] || { text: 'ok' }; this.toolResult(id, r.text, !!r.isError); });
    }
    this.assistant({ text: reply, model });
  }
  write(claudeDir) {
    const dir = path.join(claudeDir, 'projects', projDirName(this.root || this.cwd));
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, this.sid + '.jsonl');
    fs.writeFileSync(file, this.lines.map(l => JSON.stringify(l)).join('\n') + '\n');
    this.meta.projects.add(this.cwd);
    return file;
  }
}

function mkdir(p) { fs.mkdirSync(p, { recursive: true }); return p; }
function writeJson(p, o) { mkdir(path.dirname(p)); fs.writeFileSync(p, JSON.stringify(o, null, 2)); }

const STD_TOOLS = () => [
  { name: 'Read', input: { file_path: '/tmp/fake/src/app.ts' } },
  { name: 'Edit', input: { file_path: '/tmp/fake/src/app.ts', old_string: 'a', new_string: 'b\nc' } },
  { name: 'Bash', input: { command: 'npm test' } },
  { name: 'Grep', input: { pattern: 'todo' } },
];

// ---------- scenario builders. Each returns { claudeDir, extraDirs?, args?, meta, expectExit } ----------
export const SCENARIOS = {
  'full-year'(root) {
    const claudeDir = mkdir(path.join(root, 'claude'));
    const meta = newMeta(); const r = rng(7);
    const projects = ['/home/fake/code/shop-app', '/home/fake/code/data-pipeline', '/home/fake/code/blog-site'];
    const hoursPool = [7, 9, 10, 11, 13, 14, 15, 16, 20, 21, 22];
    const modelPool = [MODELS.sonnet, MODELS.sonnet, MODELS.sonnet, MODELS.opus, MODELS.haiku];
    let n = 0;
    for (let m = 0; m < 12; m++) for (const day of [3, 11, 19, 26]) {
      const cwd = projects[(m + day) % projects.length];
      const hour = hoursPool[Math.floor(r() * hoursPool.length)];
      const s = new Session(meta, { cwd, start: new Date(YEAR, m, day, hour, 5), model: modelPool[n % modelPool.length], entry: n % 5 === 0 ? 'claude-desktop' : 'cli' });
      const turns = 3 + (n % 4);
      for (let i = 0; i < turns; i++) {
        const b = BANK[(n + i) % BANK.length];
        const tools = STD_TOOLS().slice(0, 1 + ((n + i) % 4));
        if ((n + i) % 7 === 0) tools.push({ name: 'Bash', input: { command: 'git commit -m "wip" && git push origin main' } });
        if ((n + i) % 9 === 0) tools.push({ name: 'Task', input: { subagent_type: 'general-purpose', prompt: 'look around' } });
        if ((n + i) % 11 === 0) tools.push({ name: 'TodoWrite', input: { todos: [] } });
        if ((n + i) % 13 === 0) tools.push({ name: 'WebSearch', input: { query: 'x' } });
        s.turn({ prompt: b.t, flags: b.f, tools, results: tools.map(() => ({ text: 'ok' })), reply: 'Here is the result.' });
      }
      if (n % 6 === 0) { s.slash('deploy', 'staging'); s.assistant({ text: 'Deployed.' }); }
      if (n % 10 === 0) { s.slash('clear'); }
      if (n % 8 === 0) s.interrupt();
      s.write(claudeDir); n++;
    }
    return { claudeDir, meta, expectExit: 0 };
  },

  'partial-30-days'(root) {
    const claudeDir = mkdir(path.join(root, 'claude'));
    const meta = newMeta();
    for (const day of [2, 5, 9, 12, 16, 20, 25, 29]) {
      const s = new Session(meta, { cwd: '/home/fake/code/shop-app', start: new Date(YEAR, 11, day, 10, 0) });
      s.turn({ prompt: BANK[day % BANK.length].t, flags: BANK[day % BANK.length].f, tools: STD_TOOLS().slice(0, 2), results: [{ text: 'ok' }, { text: 'ok' }] });
      s.write(claudeDir);
    }
    return { claudeDir, meta, expectExit: 0, firstDay: `${YEAR}-12-02` };
  },

  // transcripts only cover December, but history.jsonl and stats-cache.json reach back (as in real installs)
  'partial-with-history'(root) {
    const fx = SCENARIOS['partial-30-days'](root);
    const lines = [];
    for (const [mo, d] of [[2, 4], [2, 5], [3, 14], [5, 2]]) lines.push(JSON.stringify({ display: `old prompt ${mo}-${d}`, pastedContents: {}, timestamp: new Date(YEAR, mo, d, 11, 0).getTime(), project: '/home/fake/code/old', sessionId: uuid() }));
    fs.writeFileSync(path.join(fx.claudeDir, 'history.jsonl'), lines.join('\n') + '\n');
    writeJson(path.join(fx.claudeDir, 'stats-cache.json'), { version: 1, dailyActivity: [{ date: `${YEAR}-02-10`, messageCount: 40, sessionCount: 2, toolCallCount: 9 }, { date: `${YEAR}-03-14`, messageCount: 10, sessionCount: 1, toolCallCount: 2 }] });
    fx.meta.historyPrompts = 4; // history.jsonl entries (months are 0-based above: Mar 4, Mar 5, Apr 14, Jun 2)
    // days that exist only in history.jsonl / stats-cache.json, not in any transcript
    fx.historyOnlyDays = new Set([new Date(YEAR, 2, 4), new Date(YEAR, 2, 5), new Date(YEAR, 3, 14), new Date(YEAR, 5, 2), new Date(YEAR, 1, 10), new Date(YEAR, 2, 14)].map(dayKey)).size; // 6
    fx.firstHistoryDay = `${YEAR}-02-10`;
    return fx;
  },

  'empty'(root) { // no projects dir at all
    return { claudeDir: mkdir(path.join(root, 'claude')), meta: newMeta(), expectExit: 2, expectStderr: /No Claude Code history found/ };
  },

  'empty-projects-dir'(root) { // projects dir exists but has no session files
    const claudeDir = mkdir(path.join(root, 'claude')); mkdir(path.join(claudeDir, 'projects', 'C--fake-empty'));
    return { claudeDir, meta: newMeta(), expectExit: 2, expectStderr: /No Claude Code sessions from 2025/ };
  },

  'hebrew-prompts'(root) {
    const claudeDir = mkdir(path.join(root, 'claude')); const meta = newMeta();
    const hp = [];
    for (let d = 0; d < 6; d++) {
      const s = new Session(meta, { cwd: '/home/fake/code/tel-aviv-app', start: new Date(YEAR, 5, 1 + d * 3, 9 + d, 0) });
      for (let i = 0; i < HEBREW.length; i++) { const t = HEBREW[(i + d) % HEBREW.length]; hp.push(t); s.turn({ prompt: t, tools: i % 2 ? [] : STD_TOOLS().slice(0, 1), results: [{ text: 'ok' }], reply: 'בוצע.' }); }
      s.write(claudeDir);
    }
    // prompts a Hebrew-aware detector should flag (English-only detectors miss the Hebrew ones: tracked as a todo test)
    meta.hebrewReceipts = {
      please: hp.filter(t => /בבקשה|\bplease\b/.test(t)).length, thanks: hp.filter(t => /תודה/.test(t)).length,
      sorry: hp.filter(t => /סליחה/.test(t)).length, pushback: hp.filter(t => /לא עובד|נסה שוב/.test(t)).length,
    };
    meta.englishReceipts = { please: hp.filter(t => /\bplease\b/.test(t)).length }; // what the current English regexes can see
    return { claudeDir, meta, expectExit: 0 };
  },

  'heavy-tools'(root) {
    const claudeDir = mkdir(path.join(root, 'claude')); const meta = newMeta();
    const servers = ['github', 'postgres', 'playwright', '0d3b2a1c-1111-4222-8333-444455556666']; // last one is uuid-named (the scanner filters those from the top list)
    for (let d = 0; d < 10; d++) {
      const s = new Session(meta, { cwd: '/home/fake/code/tools-app', start: new Date(YEAR, 8, 1 + d * 2, 14, 0) });
      for (let i = 0; i < 6; i++) {
        const srv = servers[(d + i) % servers.length];
        const tools = [{ name: `mcp__${srv}__do_thing`, input: { q: 'x' } }, { name: 'Skill', input: { skill: i % 2 ? 'frontend-design' : 'vercel:deploy' } }];
        const isErr = (d + i) % 3 === 0;
        // a tool error that leaks a secret-looking token: it must never reach the output
        const errText = isErr ? `Error: 401 unauthorized for key ${SECRETS.toolResult[i % 2]} while calling tool` : 'ok';
        s.turn({ prompt: BANK[(d + i) % BANK.length].t, flags: BANK[(d + i) % BANK.length].f, tools, results: [{ text: errText, isError: isErr }, { text: 'ok' }] });
      }
      s.write(claudeDir);
    }
    // inventory files in the shapes real installs use. Every value that looks like a secret is a sentinel.
    writeJson(path.join(claudeDir, 'plugins', 'installed_plugins.json'), { version: 2, plugins: {
      'github@claude-plugins-official': [{ scope: 'user', installPath: '/home/fake/.claude/plugins/cache/github', version: '1.0.0', installedAt: `${YEAR}-02-01T10:00:00.000Z`, lastUpdated: `${YEAR}-02-01T10:00:00.000Z`, gitCommitSha: 'abc123', token: SECRETS.config[2] }],
      'vercel@claude-plugins-official': [{ scope: 'user', installPath: '/home/fake/.claude/plugins/cache/vercel', version: '0.9.0', installedAt: `${YEAR}-04-01T10:00:00.000Z`, lastUpdated: `${YEAR}-04-01T10:00:00.000Z`, gitCommitSha: 'def456' }],
      'never-used@claude-plugins-official': [{ scope: 'user', installPath: '/home/fake/.claude/plugins/cache/nu', version: '0.1.0', installedAt: `${YEAR}-05-01T10:00:00.000Z`, lastUpdated: `${YEAR}-05-01T10:00:00.000Z`, gitCommitSha: '999' }],
    } });
    writeJson(path.join(claudeDir, 'plugins', 'known_marketplaces.json'), { 'claude-plugins-official': { source: { source: 'github', repo: 'fake/marketplace' }, installLocation: '/home/fake/.claude/plugins/marketplaces/x', lastUpdated: `${YEAR}-01-01T00:00:00.000Z` } });
    writeJson(path.join(claudeDir, 'settings.json'), { model: 'sonnet', enabledPlugins: { 'github@claude-plugins-official': true, 'vercel@claude-plugins-official': true, 'never-used@claude-plugins-official': true },
      env: { ANTHROPIC_API_KEY: SECRETS.config[0], SOME_TOKEN: SECRETS.config[3] }, apiKeyHelper: `echo ${SECRETS.config[3]}`, cleanupPeriodDays: 400 });
    const desktop = { mcpServers: {
      github: { command: 'npx', args: ['-y', '@fake/mcp-github', `--token=${SECRETS.config[1]}`], env: { GITHUB_TOKEN: SECRETS.config[0] } },
      postgres: { command: 'npx', args: ['@fake/mcp-postgres', `postgresql://user:${SECRETS.config[4]}@localhost/db`] },
      'unused-server': { command: 'node', args: ['server.js'], env: { KEY: SECRETS.config[1] } },
    } };
    writeJson(path.join(claudeDir, 'claude_desktop_config.json'), desktop);           // inside the config dir
    writeJson(path.join(root, 'AppData', 'Roaming', 'Claude', 'claude_desktop_config.json'), desktop); // where Windows keeps it
    mkdir(path.join(claudeDir, 'skills', 'my-skill')); fs.writeFileSync(path.join(claudeDir, 'skills', 'my-skill', 'SKILL.md'), `---\nname: my-skill\ndescription: fake\n---\nSECRET ${SECRETS.config[2]}\n`);
    return { claudeDir, meta, expectExit: 0, env: { APPDATA: path.join(root, 'AppData', 'Roaming') } };
  },

  'malformed'(root) {
    const claudeDir = mkdir(path.join(root, 'claude')); const meta = newMeta();
    const good = new Session(meta, { cwd: '/home/fake/code/messy', start: new Date(YEAR, 4, 6, 10, 0) });
    good.turn({ prompt: 'first good prompt', tools: STD_TOOLS().slice(0, 1), results: [{ text: 'ok' }] });
    good.turn({ prompt: 'second good prompt', tools: [], reply: 'sure' });
    const dir = path.join(claudeDir, 'projects', projDirName('/home/fake/code/messy')); mkdir(dir);
    const goodLines = good.lines.map(l => JSON.stringify(l));
    // 1. valid session with garbage interleaved + truncated last line
    const garbled = [];
    goodLines.forEach((l, i) => { garbled.push(l); if (i % 3 === 0) garbled.push('{"type":"user","message":{"content":[{"type":"te'); if (i % 4 === 0) garbled.push('\u0000\u0001\u0002 not json at all'); if (i % 5 === 0) garbled.push(''); });
    garbled.push('{"type":"assistant","timestamp":"not-a-date","message":{"id":"x","model":"claude-sonnet-4-5-20250929","content":[]}}');
    garbled.push('{"type":"user","timestamp":"2025-05-06T10:00:00.000Z","message":null}');
    garbled.push('{"type":"user","timestamp":"2025-05-06T10:00:00.000Z"}');
    garbled.push('{"type":"assistant","timestamp":"2025-05-06T10:00:01.000Z","message":{"id":"y","model":"claude-sonnet-4-5-20250929","content":"just a string"}}');
    garbled.push('{"type":"assistant","timestamp":"2025-05-06T10:00:01.000Z","message":{"id":"z","model":"claude-sonnet-4-5-20250929","content":[{"type":"tool_use"},{"type":"tool_use","name":42,"input":null}]}}');
    garbled.push('{"type":"user","timestamp":"2025-05-06T10:09:00.000Z","message":{"role":"user","content":[{"type":"text","text":"truncated at the end');
    fs.writeFileSync(path.join(dir, good.sid + '.jsonl'), garbled.join('\n'));
    // 2. empty file, 3. BOM file (the first line is unreadable by JSON.parse, the rest must still be read), 4. binary junk
    fs.writeFileSync(path.join(dir, 'empty.jsonl'), '');
    const bom = new Session(meta, { cwd: '/home/fake/code/messy', start: new Date(YEAR, 4, 7, 10, 0) });
    bom.turn({ prompt: 'bom first prompt', reply: 'x' }); const bomPrompts = 1; // this first prompt is lost to the BOM (documented limitation), counted separately
    meta.prompts -= bomPrompts; // not expected in totals
    bom.turn({ prompt: 'bom second prompt', reply: 'x' });
    fs.writeFileSync(path.join(dir, bom.sid + '.jsonl'), '\uFEFF' + bom.lines.map(l => JSON.stringify(l)).join('\n') + '\n');
    fs.writeFileSync(path.join(dir, 'junk.jsonl'), Buffer.from(Array.from({ length: 4096 }, (_, i) => (i * 37) & 255)));
    // 5. huge tool_result lines (2.9 MB is parsed, 5 MB is skipped by the scanner), plus a prompt after each
    const huge = new Session(meta, { cwd: '/home/fake/code/messy', start: new Date(YEAR, 4, 8, 10, 0) });
    for (const size of [2.9e6, 5e6]) huge.turn({ prompt: `after a ${Math.round(size / 1e6)}MB tool result`, tools: [{ name: 'Bash', input: { command: 'cat big.log' } }], results: [{ text: 'x'.repeat(size), isError: true }], reply: 'ok' });
    huge.write(claudeDir);
    // 6. a null element inside a content array. The scanner throws on it and drops the REST of that file (a robustness bug, see run.mjs todo).
    const nb = new Session(meta, { cwd: '/home/fake/code/messy', start: new Date(YEAR, 4, 9, 10, 0) });
    nb.prompt('before the null block'); nb.assistant({ text: 'a' });
    nb.lines.push({ ...nb.base('assistant'), message: { id: 'msg_nullblock', type: 'message', role: 'assistant', model: MODELS.sonnet, content: [null, { type: 'text', text: 'x' }], usage: { input_tokens: 1, output_tokens: 1 } } });
    nb.prompt('after the null block'); meta.softLost = 1; // the 2nd prompt is lost today; should not be
    nb.write(claudeDir);
    return { claudeDir, meta, expectExit: 0 };
  },

  'subagents-worktrees'(root) {
    const claudeDir = mkdir(path.join(root, 'claude')); const meta = newMeta();
    const repo = '/home/fake/code/big-repo';
    const wt = `${repo}/.claude/worktrees/feature-x`;
    const main = new Session(meta, { cwd: wt, start: new Date(YEAR, 6, 10, 10, 0) });
    main.root = wt;
    main.turn({ prompt: 'work in a worktree', tools: [{ name: 'Task', input: { subagent_type: 'Explore', prompt: 'x' } }, { name: 'Agent', input: { subagent_type: 'general-purpose', prompt: 'y' } }], results: [{ text: 'ok' }, { text: 'ok' }] });
    main.turn({ prompt: 'second prompt in worktree', tools: [], reply: 'ok' });
    const file = main.write(claudeDir);
    // subagent transcript: <session>/subagents/agent-*.jsonl, all prompts inside it are sidechain and must not count
    const sub = new Session(meta, { cwd: wt, start: new Date(YEAR, 6, 10, 10, 1), sidechain: true });
    sub.prompt('SUBAGENT TASK PROMPT that must not be counted as a human prompt'); sub.assistant({ text: 'sub result', tools: [{ name: 'Read', input: { file_path: '/x' } }] });
    const subDir = path.join(path.dirname(file), main.sid, 'subagents'); mkdir(subDir);
    fs.writeFileSync(path.join(subDir, 'agent-abc123.jsonl'), sub.lines.map(l => JSON.stringify(l)).join('\n') + '\n');
    // a plain-checkout session of the same repo so the project is credited once as 'big-repo'
    const plain = new Session(meta, { cwd: repo, start: new Date(YEAR, 6, 11, 10, 0) });
    plain.turn({ prompt: 'plain checkout prompt', tools: [], reply: 'ok' }); plain.write(claudeDir);
    meta.repoName = 'big-repo'; meta.subTasks = 2;
    return { claudeDir, meta, expectExit: 0 };
  },

  'windows-posix-paths'(root) {
    const claudeDir = mkdir(path.join(root, 'claude')); const meta = newMeta();
    const a = new Session(meta, { cwd: 'C:\\Users\\fake\\code\\proj-win', start: new Date(YEAR, 2, 3, 10, 0) });
    a.turn({ prompt: 'windows path prompt', tools: [{ name: 'Edit', input: { file_path: 'C:\\Users\\fake\\code\\proj-win\\src\\main.rs', new_string: 'x' } }], results: [{ text: 'ok' }] }); a.write(claudeDir);
    const b = new Session(meta, { cwd: '/home/fake/code/proj-posix', start: new Date(YEAR, 2, 4, 10, 0) });
    b.turn({ prompt: 'posix path prompt', tools: [{ name: 'Edit', input: { file_path: '/home/fake/code/proj-posix/main.py', new_string: 'x' } }], results: [{ text: 'ok' }] }); b.write(claudeDir);
    const c = new Session(meta, { cwd: '/Users/fake/My Projects/proj mac', start: new Date(YEAR, 2, 5, 10, 0) });
    c.turn({ prompt: 'mac path with spaces', tools: [], reply: 'ok' }); c.write(claudeDir);
    meta.projectNames = { 'proj-win': 'win32 only', 'proj-posix': 'all', 'proj mac': 'all' };
    return { claudeDir, meta, expectExit: 0 };
  },

  // two config dirs (e.g. a second computer copied over). Only used when the tool supports several dirs.
  'multi-dir'(root) {
    const a = SCENARIOS['partial-30-days'](path.join(root, 'a')); // December
    const dirB = mkdir(path.join(root, 'b', 'claude')); const metaB = newMeta();
    for (const day of [3, 10, 17]) {
      const s = new Session(metaB, { cwd: '/home/fake/code/other-machine', start: new Date(YEAR, 5, day, 15, 0) });
      s.turn({ prompt: 'prompt from the other machine', tools: [], reply: 'ok' }); s.write(dirB);
    }
    return { claudeDir: a.claudeDir, extraDirs: [dirB], meta: a.meta, metaB, expectExit: 0 };
  },

  // prompt text full of sequences that break naive string replacement / script embedding
  'special-chars'(root) {
    const claudeDir = mkdir(path.join(root, 'claude')); const meta = newMeta();
    const nasty = "start $& $' $` $1 $$ </script><script>alert(1)</script> <!-- --> \\u003c `${x}` end";
    const s = new Session(meta, { cwd: '/home/fake/code/p$&rj', start: new Date(YEAR, 0, 5, 9, 0) });
    s.turn({ prompt: nasty, reply: 'ok' });
    s.turn({ prompt: 'second prompt </script> and $& again', reply: 'ok' });
    s.write(claudeDir);
    meta.nasty = nasty;
    return { claudeDir, meta, expectExit: 0, args: ['--name', 'Al</script>$&ex'] };
  },
};

export function buildScenario(name, rootDir) {
  const f = SCENARIOS[name]; if (!f) throw new Error('unknown scenario ' + name);
  const root = mkdir(path.join(rootDir, name));
  const fx = f(root);
  return { name, year: YEAR, args: [], extraDirs: [], env: {}, ...fx };
}

// CLI
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), 'wrapped-fixtures-'));
  const names = process.argv.length > 3 ? process.argv.slice(3) : Object.keys(SCENARIOS);
  for (const n of names) { const fx = buildScenario(n, out); console.log(`${n}: CLAUDE_CONFIG_DIR=${fx.claudeDir}  (prompts expected: ${fx.meta.prompts})`); }
  console.log(`\nRun e.g.:  CLAUDE_CONFIG_DIR=<dir> node scripts/wrapped.mjs --no-open --year ${YEAR} --out <dir2>`);
}
