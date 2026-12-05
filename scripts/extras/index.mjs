// Auto-loads every extras/*.mjs (except index.mjs and files starting with "_").
// See CONTRACT.md for the extractor interface.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function loadExtras() {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.mjs') && f !== 'index.mjs' && !f.startsWith('_')).sort();
  const mods = [];
  for (const f of files) {
    try {
      const m = await import(pathToFileURL(path.join(dir, f)).href);
      if (m.name) mods.push(m); else process.stderr.write(`extras: skipped ${f}: no exported name\n`);
    } catch (e) { process.stderr.write(`extras: skipped ${f}: ${e.message}\n`); }
  }
  return mods;
}
