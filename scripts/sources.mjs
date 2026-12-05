// Claude Wrapped: finds every local, read-only source of Claude history.
// Nothing here writes, executes or touches the network. It only lists files and reads timestamps/keys.
//
//   claude-code-transcripts  <claudeDir>/projects/**.jsonl        (Claude Code CLI, IDE and the Desktop Code tab)
//   desktop-sessions         <Claude Desktop data>/local-agent-mode-sessions/**/.claude/projects/**.jsonl  (Cowork tasks)
//   history                  <claudeDir>/history.jsonl           (typed prompts; read by wrapped.mjs)
//   stats-cache              <claudeDir>/stats-cache.json        (daily totals; read by wrapped.mjs)
//   claude-ai-export         a zip/folder the user points at with --chat (read by chat-export.mjs)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const SRC_CODE = 'claude-code-transcripts';
export const SRC_DESKTOP = 'desktop-sessions';

const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const exists = p => { try { fs.accessSync(p); return true; } catch { return false; } };
const subdirs = d => { try { return fs.readdirSync(d, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => path.join(d, e.name)); } catch { return []; } };

// Every session is one UUID-named .jsonl. A copy of the same session on another machine has the same name.
export const dedupeKey = p => (/[\\/]subagents[\\/]/.test(p) ? 'sub:' + p.split(/[\\/]projects[\\/]/).pop() : path.basename(p));
// The scan worker dedupes message ids across files, so one project folder must never be split between workers.
export const groupKey = p => (p.match(/^(.*[\\/]projects[\\/][^\\/]+)/) || [null, path.dirname(p)])[1];

function walkJsonl(dir, accept, out, depth = 0) {
  if (depth > 14) return out;
  let ents; try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkJsonl(p, accept, out, depth + 1);
    else if (e.name.endsWith('.jsonl') && accept(p)) out.push(p);
  }
  return out;
}

// Where Claude Desktop (and Cowork) keep local task transcripts. Windows layout verified on a real machine
// (data lives under %LOCALAPPDATA%\Claude-Data\<account>\ or %APPDATA%\Claude\); macOS and Linux paths are the
// documented equivalents and are simply skipped when they do not exist.
export function desktopRoots({ platform = process.platform, env = process.env, home = os.homedir() } = {}) {
  const roots = [];
  if (platform === 'win32') {
    const local = env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    const roaming = env.APPDATA || path.join(home, 'AppData', 'Roaming');
    roots.push(path.join(roaming, 'Claude'), path.join(local, 'Claude'));
    for (const d of subdirs(path.join(local, 'Claude-Data'))) roots.push(d);
    for (const d of subdirs(path.join(local, 'Packages'))) if (/^Claude_/i.test(path.basename(d))) roots.push(path.join(d, 'LocalCache', 'Roaming', 'Claude'));
  } else if (platform === 'darwin') {
    roots.push(path.join(home, 'Library', 'Application Support', 'Claude'));
  } else {
    roots.push(path.join(env.XDG_CONFIG_HOME || path.join(home, '.config'), 'Claude'));
  }
  return roots.map(r => path.join(r, 'local-agent-mode-sessions')).filter(isDir);
}

/**
 * discoverSources({ claudeDirs, year, desktop }) -> {
 *   files:   [{ p, size, source }]        transcripts to scan, deduped by session id (largest copy wins)
 *   groups:  [{ files:[{p,size,source}], size }]   one per project folder, for the worker pool
 *   srcOf:   { [file]: sourceId }
 *   claudeDirs: [{ dir, projectsDir, hasProjects, history, statsCache, settings }]
 *   counts:  { [sourceId]: { files, bytes } }
 *   desktop: { searched: n, found: bool }
 * }
 * Only files modified in or after `year` are returned (older ones cannot contain activity from that year).
 */
export function discoverSources({ claudeDirs, year, desktop = true, platform, env, home } = {}) {
  const best = new Map(); // dedupe key -> candidate
  const consider = (p, source) => {
    let st; try { st = fs.statSync(p); } catch { return; }
    if (new Date(st.mtimeMs).getFullYear() < year) return;
    const k = dedupeKey(p);
    const prev = best.get(k);
    if (!prev || st.size > prev.size) best.set(k, { p, size: st.size, source });
  };
  const dirs = [];
  for (const dir of claudeDirs) {
    const projectsDir = path.join(dir, 'projects');
    const info = { dir, projectsDir, hasProjects: isDir(projectsDir), history: path.join(dir, 'history.jsonl'), statsCache: path.join(dir, 'stats-cache.json'), settings: path.join(dir, 'settings.json') };
    dirs.push(info);
    if (info.hasProjects) for (const p of walkJsonl(projectsDir, () => true, [])) consider(p, SRC_CODE);
  }
  let dsearched = 0;
  if (desktop) {
    for (const root of desktopRoots({ platform, env, home })) {
      dsearched++;
      // Transcripts live in <task>/.claude/projects/<folder>/<session>.jsonl. audit.jsonl is a different (signed audit) format: skipped.
      for (const p of walkJsonl(root, f => !/[\\/]audit\.jsonl$/.test(f) && /[\\/]\.claude[\\/]projects[\\/]/.test(f), [])) consider(p, SRC_DESKTOP);
    }
  }
  const files = [...best.values()];
  const srcOf = {}; const counts = {};
  for (const f of files) { srcOf[f.p] = f.source; const c = (counts[f.source] ||= { files: 0, bytes: 0 }); c.files++; c.bytes += f.size; }
  const byGroup = new Map();
  for (const f of files) { const k = groupKey(f.p); const g = byGroup.get(k) || { files: [], size: 0 }; g.files.push(f); g.size += f.size; byGroup.set(k, g); }
  return { files, groups: [...byGroup.values()], srcOf, claudeDirs: dirs, counts, desktop: { searched: dsearched, found: !!counts[SRC_DESKTOP] } };
}

// "cleanupPeriodDays" is the only key we ever take from settings.json. Everything else in the file is dropped unread.
export function readRetentionDays(settingsPath, fallback = 30) {
  try {
    const v = JSON.parse(fs.readFileSync(settingsPath, 'utf8')).cleanupPeriodDays;
    return typeof v === 'number' && v > 0 ? v : fallback;
  } catch { return fallback; }
}

export { exists };
