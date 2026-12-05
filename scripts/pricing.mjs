// Model-name parsing and list-price lookup. Prices live in config/prices.json (see CONTRACT.md).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EMBEDDED_FALLBACK = { version: 0, asOf: null, source: 'embedded fallback (config/prices.json unreadable)', cacheWriteMultiplier: 1.25, fallback: [3, 15, 0.3], aliases: {}, families: {} };

export function loadPrices(file = path.join(HERE, '..', 'config', 'prices.json')) {
  try {
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!cfg || typeof cfg !== 'object' || !cfg.families) throw new Error('bad shape');
    return { ...EMBEDDED_FALLBACK, ...cfg };
  } catch { return EMBEDDED_FALLBACK; }
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);

export function prettyModel(id) {
  id = String(id ?? '');
  const s = id.replace(/^claude-/, '').replace(/-\d{8}$/, '').replace(/\[.*\]$/, '');
  let m = s.match(/^(opus|sonnet|haiku|fable|mythos)-(\d+)(?:-(\d{1,2}))?(?:-|$)/);
  if (m) return { family: m[1], ver: Number(m[2] + '.' + (m[3] || 0)), name: `${cap(m[1])} ${m[2]}${m[3] ? '.' + m[3] : ''}` };
  m = s.match(/^(\d+)(?:-(\d))?-(opus|sonnet|haiku)/);
  if (m) return { family: m[3], ver: Number(m[1] + '.' + (m[2] || 0)), name: `${cap(m[3])} ${m[1]}${m[2] ? '.' + m[2] : ''}` };
  return { family: 'other', ver: 0, name: id };
}

// Returns { price: [input, output, cacheRead], known } ; known=false means the fallback price was used.
export function priceFor(family, ver, cfg) {
  const key = cfg.aliases?.[family] || family;
  const rules = cfg.families?.[key];
  if (Array.isArray(rules)) {
    const v = Number.isFinite(ver) ? ver : 0;
    for (const r of rules) if (v >= r.minVersion) return { price: r.price, known: true };
  }
  return { price: cfg.fallback, known: false };
}

export function costUsd(m, price, cacheWriteMultiplier = 1.25) {
  const [pi, po, pr] = price;
  return ((m.input || 0) * pi + (m.output || 0) * po + (m.cacheRead || 0) * pr + (m.cacheWrite || 0) * pi * cacheWriteMultiplier) / 1e6;
}
