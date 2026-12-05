// Runs a scenario N times and lists the JSON paths whose values differ between runs (finds merge-order nondeterminism).
//   node tests/flaky.mjs [scenario=full-year] [runs=10]
import { fileURLToPath } from 'node:url';
import { buildScenario } from './make-fixtures.mjs';
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RUNS = Number(process.argv[3] || 10);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'flaky-')); const fx = buildScenario(process.argv[2] || 'full-year', tmp);
const home = path.join(tmp, 'home'); fs.mkdirSync(home);
const runs = [];
for (let i = 0; i < RUNS; i++) {
  const out = path.join(tmp, 'o' + i);
  spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'wrapped.mjs'), '--no-open', '--year', '2025', '--out', out], { env: { ...process.env, HOME: home, USERPROFILE: home, APPDATA: path.join(home, 'a'), LOCALAPPDATA: path.join(home, 'l'), CLAUDE_CONFIG_DIR: fx.claudeDir }, encoding: 'utf8' });
  const d = JSON.parse(fs.readFileSync(path.join(out, 'claude-wrapped-2025.json'), 'utf8')); delete d.generatedAt; runs.push(d);
}
const diffs = new Map();
const walk = (a, b, p) => { if (JSON.stringify(a) === JSON.stringify(b)) return; if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) === !Array.isArray(b) && !Array.isArray(a)) { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], p + '.' + k); } else diffs.set(p.replace(/\.\d+/g, '[]'), (diffs.get(p.replace(/\.\d+/g, '[]')) || 0) + 1); };
for (let i = 1; i < runs.length; i++) walk(runs[0], runs[i], '$');
console.log('distinct differing paths across the comparisons:'); for (const [k, v] of [...diffs].sort()) console.log(' ', k, 'x' + v);
if (!diffs.size) console.log('  none: deterministic');
