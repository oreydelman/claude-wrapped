// MCP servers, plugins, skills, agents: what you used, and what you installed but never touched ("ghost tools").
// Read-only. Config files are parsed only to take KEY NAMES (never env, args, urls, tokens), then dropped.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const name = 'inventory';

// MCP "servers" that are really parts of the Claude app itself, not something the user picked.
const BUILTIN = {
  'Claude_Browser': 'Built-in browser', 'terminal': 'Terminal panel', 'visualize': 'Inline visuals',
  'claude-artifacts': 'Artifacts', 'mcp-registry': 'Connector registry', 'scheduled-tasks': 'Scheduled tasks',
  'computer-use': 'Computer use',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const monthOf = day => (day || '').slice(0, 7);
// Slash commands that ship with Claude Code itself; everything else is a skill/command the user chose to run.
const BUILTIN_SLASH = /^(clear|compact|model|config|help|resume|login|logout|cost|status|exit|quit|memory|permissions|doctor|init|mcp|hooks|agents|context|usage|rewind|effort|fast|vim|theme|terminal-setup|ide|add-dir|export|bug|feedback|release-notes|statusline|upgrade|plugin|plugins|output-style|todos|tasks|bashes|privacy-settings|rename|stats|insights|goal|loop|sandbox|btw|copy|skills|remote-control|install-github-app|review|security-review|pr-comments|ultrareview|code-review|simplify|ship|steward)$/i;

export function classifyMcp(server) {
  if (/^ccd_/.test(server)) return { id: 'mcp:app', label: 'Claude app internals', kind: 'builtin' };
  if (BUILTIN[server]) return { id: 'mcp:' + server, label: BUILTIN[server], kind: 'builtin' };
  if (server === 'claude-in-chrome') return { id: 'mcp:' + server, label: 'Claude in Chrome', kind: 'extension' };
  if (UUID.test(server)) return { id: 'mcp:' + server, label: null, kind: 'connector' }; // labelled from its tools later
  const pm = server.match(/^plugin_([^_]+)_(.+)$/);
  if (pm) return { id: 'mcp:' + server, label: pm[2], kind: 'plugin', plugin: pm[1] };
  return { id: 'mcp:' + server, label: server, kind: 'custom' };
}

export function create() {
  const use = {};                 // id -> { kind, label, count, first, months, tools, plugin }
  const seenTool = new Set();
  const touch = (id, base, day, tool) => {
    const u = (use[id] ||= { ...base, count: 0, first: day, months: {}, tools: {} });
    u.count++;
    if (day && (!u.first || day < u.first)) u.first = day;
    if (day) u.months[monthOf(day)] = (u.months[monthOf(day)] || 0) + 1;
    if (tool) u.tools[tool] = (u.tools[tool] || 0) + 1;
  };
  return {
    onAssistant(e) {
      for (const t of e.tools || []) {
        if (t.id && seenTool.has(t.id)) continue;
        if (t.id) seenTool.add(t.id);
        const n = t.name || '';
        if (n.startsWith('mcp__')) {
          const parts = n.split('__');
          const c = classifyMcp(parts[1] || 'mcp');
          touch(c.id, { kind: c.kind, label: c.label, plugin: c.plugin, ns: 'mcp', raw: parts[1] }, e.day, parts.slice(2).join('__'));
        } else if (n === 'Skill' && t.input && (t.input.skill || t.input.command)) {
          const s = String(t.input.skill || t.input.command).replace(/^\//, '');
          touch('skill:' + s.toLowerCase(), { kind: 'skill', label: s, ns: 'skill', plugin: s.includes(':') ? s.split(':')[0] : null }, e.day);
        } else if ((n === 'Task' || n === 'Agent') && !e.isSub) {
          const a = String((t.input && t.input.subagent_type) || 'general-purpose');
          touch('agent:' + a.toLowerCase(), { kind: 'agent', label: a, ns: 'agent', plugin: a.includes(':') ? a.split(':')[0] : null }, e.day);
        }
      }
    },
    onPrompt(e) {
      if (e.isSlash && e.slashName) {
        const s = e.slashName.replace(/^\//, '');
        touch('slash:' + s.toLowerCase(), { kind: 'slash', label: '/' + s, ns: 'slash', plugin: s.includes(':') ? s.split(':')[0] : null }, e.day);
      }
    },
    result() { return use; },
  };
}

export function merge(a, b) {
  const o = { ...a };
  for (const [id, v] of Object.entries(b || {})) {
    const u = o[id];
    if (!u) { o[id] = v; continue; }
    const m = { ...u, count: u.count + v.count, first: !u.first ? v.first : !v.first ? u.first : (u.first < v.first ? u.first : v.first), months: { ...u.months }, tools: { ...u.tools } };
    for (const [k, n] of Object.entries(v.months || {})) m.months[k] = (m.months[k] || 0) + n;
    for (const [k, n] of Object.entries(v.tools || {})) m.tools[k] = (m.tools[k] || 0) + n;
    o[id] = m;
  }
  return o;
}

// ---------- read-only inventory helpers ----------
const readJson = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const listDir = p => { try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; } };
const exists = p => { try { return fs.existsSync(p); } catch { return false; } };
const keysOf = o => (o && typeof o === 'object' ? Object.keys(o) : []);

function pluginComponents(dir, pname) {
  const c = { skills: [], commands: [], agents: [], mcp: [], hooks: false, lsp: false, known: false };
  if (!dir || !exists(dir)) return c;
  c.known = true;
  for (const e of listDir(path.join(dir, 'skills'))) if (e.isDirectory() || e.isSymbolicLink()) c.skills.push(e.name.toLowerCase());
  for (const e of listDir(path.join(dir, 'commands'))) if (e.isFile() && e.name.endsWith('.md')) c.commands.push(e.name.replace(/\.md$/, '').toLowerCase());
  for (const e of listDir(path.join(dir, 'agents'))) if (e.isFile() && e.name.endsWith('.md')) c.agents.push(e.name.replace(/\.md$/, '').toLowerCase());
  const mcp = readJson(path.join(dir, '.mcp.json'));
  c.mcp = keysOf(mcp && (mcp.mcpServers || mcp)).map(k => k.toLowerCase());
  c.hooks = exists(path.join(dir, 'hooks'));
  c.lsp = exists(path.join(dir, '.lsp.json')) || /lsp/i.test(pname || '');
  return c;
}

function readInstalled(claudeDir) {
  const out = { plugins: [], skills: [], commands: [], mcpCode: [], mcpDesktop: [] };
  const inst = readJson(path.join(claudeDir, 'plugins', 'installed_plugins.json'));
  const settings = readJson(path.join(claudeDir, 'settings.json'));
  const enabled = settings && settings.enabledPlugins && typeof settings.enabledPlugins === 'object' ? settings.enabledPlugins : null;
  const entries = inst && inst.plugins && typeof inst.plugins === 'object' ? inst.plugins : {};
  const ids = new Set([...keysOf(entries), ...(enabled ? keysOf(enabled) : [])]);
  for (const id of ids) {
    if (enabled && enabled[id] === false) continue; // installed but switched off by the user
    const first = Array.isArray(entries[id]) ? entries[id][0] : null;
    const pname = id.split('@')[0];
    let dir = first && typeof first.installPath === 'string' ? first.installPath : null;
    if (dir && !exists(dir)) dir = null;
    out.plugins.push({ id, name: pname, installedAt: first && first.installedAt ? String(first.installedAt).slice(0, 10) : null, comp: pluginComponents(dir, pname) });
  }
  for (const e of listDir(path.join(claudeDir, 'skills'))) if (e.isDirectory() || e.isSymbolicLink()) out.skills.push(e.name);
  for (const e of listDir(path.join(claudeDir, 'commands'))) if (e.isFile() && e.name.endsWith('.md')) out.commands.push(e.name.replace(/\.md$/, ''));
  // MCP servers configured for Claude Code (names only).
  for (const f of [path.join(os.homedir(), '.claude.json'), path.join(claudeDir, '.claude.json')]) {
    const j = readJson(f);
    if (!j) continue;
    for (const k of keysOf(j.mcpServers)) out.mcpCode.push(k);
    for (const pr of Object.values(j.projects || {})) for (const k of keysOf(pr && pr.mcpServers)) out.mcpCode.push(k);
    break;
  }
  out.mcpCode = [...new Set(out.mcpCode)];
  // Claude Desktop app MCP servers (names only). These run in the Desktop app, not Claude Code.
  const dd = [process.env.APPDATA && path.join(process.env.APPDATA, 'Claude'), process.env.APPDATA && path.join(process.env.APPDATA, 'Claude-3p'),
    path.join(os.homedir(), 'Library', 'Application Support', 'Claude'), path.join(os.homedir(), '.config', 'Claude')].filter(Boolean);
  for (const d of dd) { const j = readJson(path.join(d, 'claude_desktop_config.json')); for (const k of keysOf(j && j.mcpServers)) out.mcpDesktop.push(k); }
  out.mcpDesktop = [...new Set(out.mcpDesktop)];
  return out;
}

const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

export async function finalize(merged, ctx) {
  const use = merged || {};
  const cov = (ctx.data && ctx.data.coverage) || {};
  const lastDay = cov.lastDay || (ctx.activeDayKeys || []).slice(-1)[0] || null;
  const inst = readInstalled(ctx.claudeDir);

  // ---- usage ----
  const items = Object.entries(use).map(([id, u]) => ({ id, ...u }));
  // Label connectors (claude.ai UUID servers) by the tool they use most; keep the raw id out of the labels.
  let nConn = 0;
  for (const it of items.filter(i => i.kind === 'connector').sort((a, b) => b.count - a.count)) {
    const topTool = Object.entries(it.tools).sort((a, b) => b[1] - a[1])[0];
    const CN = ctx.data && ctx.data.lang === 'he' ? 'קונקטור' : 'Connector';
    it.label = topTool ? `${CN} · ${topTool[0]}` : `${CN} ${++nConn}`;
  }
  const builtinItems = items.filter(i => i.kind === 'builtin');
  // a skill you ran through the Skill tool and the same one typed as a slash command are one tool
  for (const sl of items.filter(i => i.ns === 'slash')) {
    const nm = sl.label.slice(1).toLowerCase();
    const sk = items.find(i => i.ns === 'skill' && (i.label.toLowerCase() === nm || i.label.toLowerCase().endsWith(':' + nm) || i.label.toLowerCase().split(':')[1] === nm));
    if (!sk) continue;
    sk.count += sl.count; if (sl.first && (!sk.first || sl.first < sk.first)) sk.first = sl.first;
    for (const [k, n] of Object.entries(sl.months || {})) sk.months[k] = (sk.months[k] || 0) + n;
    sl.merged = true;
  }
  const isUserSlash = i => i.ns === 'slash' && !BUILTIN_SLASH.test(i.label.slice(1));
  const ranked = items.filter(i => !i.merged).filter(i => (i.ns === 'mcp' && i.kind !== 'builtin') || i.ns === 'skill' || isUserSlash(i)).sort((a, b) => b.count - a.count);
  const agents = items.filter(i => i.ns === 'agent').sort((a, b) => b.count - a.count);

  // ---- ghosts: installed or configured for Claude Code but with no sign of use ----
  const usedIds = new Set(Object.keys(use));
  const usedNames = new Set(); // short names used through Skill tool or slash commands
  for (const it of items) if (it.ns === 'skill' || it.ns === 'slash') { const l = it.label.replace(/^\//, '').toLowerCase(); usedNames.add(l); if (l.includes(':')) usedNames.add(l.split(':')[1]); }
  const usedPlugins = new Set(items.map(i => i.plugin && i.plugin.toLowerCase()).filter(Boolean));
  const ghosts = [], quiet = [], usedPluginList = [];
  for (const p of inst.plugins) {
    const pn = p.name.toLowerCase(), c = p.comp;
    const comp = [...c.skills, ...c.commands, ...c.agents];
    const touched = usedPlugins.has(pn) || comp.some(n => usedNames.has(n) || usedIds.has('agent:' + n)) || c.mcp.some(m => usedIds.has('mcp:' + m) || usedIds.has(`mcp:plugin_${pn}_${m}`));
    const hasSurface = c.skills.length || c.commands.length || c.agents.length || c.mcp.length;
    if (touched) { usedPluginList.push(p.name); continue; }
    if (c.known && (!hasSurface || c.hooks || c.lsp)) { quiet.push({ label: p.name, why: c.lsp ? 'language server' : c.hooks ? 'runs in the background through hooks' : 'no skills or commands' }); continue; }
    if (p.installedAt && lastDay && daysBetween(p.installedAt, lastDay) < 7) continue; // too new to call a ghost
    ghosts.push({ kind: 'plugin', label: p.name, installedAt: p.installedAt, daysInstalled: p.installedAt && lastDay ? Math.max(0, daysBetween(p.installedAt, lastDay)) : null, surface: c.known ? { skills: c.skills.length, commands: c.commands.length, agents: c.agents.length, mcp: c.mcp.length } : null });
  }
  const userSkillsUsed = [];
  for (const s of inst.skills) { if (usedNames.has(s.toLowerCase())) userSkillsUsed.push(s); else ghosts.push({ kind: 'skill', label: s }); }
  const mcpUsedRaw = new Set(items.filter(i => i.ns === 'mcp').map(i => (i.raw || '').toLowerCase()));
  const mcpUsedCode = [];
  const pluginNames = new Set(inst.plugins.map(p => p.name.toLowerCase()));
  for (const m of inst.mcpCode) { if (pluginNames.has(m.toLowerCase())) continue; if (mcpUsedRaw.has(m.toLowerCase()) || [...mcpUsedRaw].some(r => r.endsWith('_' + m.toLowerCase()))) mcpUsedCode.push(m); else ghosts.push({ kind: 'mcp', label: m }); }
  const desktopOnly = inst.mcpDesktop.filter(m => !mcpUsedRaw.has(m.toLowerCase()));

  const installedTotal = inst.plugins.length - quiet.length + inst.skills.length + inst.mcpCode.length;
  const usedTotal = usedPluginList.length + userSkillsUsed.length + mcpUsedCode.length;

  // ---- adoption timeline: first-used month of every tool you actually used ----
  const monthly = {};
  for (const it of ranked) { const m = monthOf(it.first); if (!m) continue; (monthly[m] ||= { month: m, adopted: [], uses: 0 }).adopted.push({ label: it.label, kind: it.kind }); }
  for (const it of ranked) for (const [m, n] of Object.entries(it.months)) (monthly[m] ||= { month: m, adopted: [], uses: 0 }).uses += n;
  const timeline = Object.values(monthly).sort((a, b) => a.month.localeCompare(b.month));

  const sum = arr => arr.reduce((a, b) => a + b.count, 0);
  const pub = it => ({ label: it.label, kind: it.kind, ns: it.ns, count: it.count, first: it.first, plugin: it.plugin || null });
  if (!ranked.length && !ghosts.length && !agents.length && !builtinItems.length) return null;
  return {
    counts: {
      installedPlugins: inst.plugins.length, installedSkills: inst.skills.length, configuredMcp: inst.mcpCode.length, desktopMcp: inst.mcpDesktop.length,
      installedTotal, usedTotal, ghosts: ghosts.length, quiet: quiet.length, distinctUsed: ranked.length,
      mcpCalls: sum(items.filter(i => i.ns === 'mcp')), userMcpCalls: sum(items.filter(i => i.ns === 'mcp' && i.kind !== 'builtin')), builtinCalls: sum(builtinItems),
      mcpServersUsed: items.filter(i => i.ns === 'mcp' && i.kind !== 'builtin').length,
      skillCalls: sum(items.filter(i => i.ns === 'skill')), agentCalls: sum(agents),
    },
    private: {
      top: ranked.slice(0, 8).map(pub), agents: agents.slice(0, 6).map(pub),
      builtin: builtinItems.sort((a, b) => b.count - a.count).slice(0, 4).map(pub),
      ghosts, quiet, desktopOnly, usedPlugins: usedPluginList, timeline,
      firstTool: ranked.slice().sort((a, b) => (a.first || '9').localeCompare(b.first || '9'))[0] ? pub(ranked.slice().sort((a, b) => (a.first || '9').localeCompare(b.first || '9'))[0]) : null,
    },
  };
}
