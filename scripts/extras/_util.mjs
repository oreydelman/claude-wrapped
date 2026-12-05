// Helpers shared by extractors. Files starting with "_" are not auto-loaded as extractors.
import path from 'node:path';
export function projectName(cwd) {
  if (!cwd) return null;
  const root = cwd.split(/[\/]\.claude[\/]worktrees[\/]/)[0];
  return root.split(/[\\/]/).filter(Boolean).pop()?.replace(/[-_][0-9a-f]{6,}$/i, '') || null;
}
export const addTo = (o, k, n = 1) => { o[k] = (o[k] || 0) + n; };
// Merge two plain count maps (objects of numbers), used by most merge() implementations.
export function mergeCounts(a, b) { const o = { ...a }; for (const [k, v] of Object.entries(b || {})) o[k] = (o[k] || 0) + v; return o; }
