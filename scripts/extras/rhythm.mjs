// Rhythm: when and how steadily you work with Claude. Built from wall-clock activity intervals
// (any prompt or reply keeps a stretch alive; a gap over 10 minutes ends it), so parallel sessions count once.
export const name = 'rhythm';

const GAP = 10; // minutes, same idle cap as the main hours estimate
const pad = n => (n < 10 ? '0' + n : '' + n);
const dkey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const weekStart = k => { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return dkey(d); }; // Monday
const hhmm = m => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

function toIntervals(sortedMinutes) {
  const iv = [];
  let s = null, e = null;
  for (const m of sortedMinutes) {
    if (s === null) { s = e = m; continue; }
    if (m - e <= GAP) e = m; else { iv.push([s, e]); s = e = m; }
  }
  if (s !== null) iv.push([s, e]);
  return iv;
}
function mergeIv(list) {
  list.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of list) {
    const last = out[out.length - 1];
    if (last && s - last[1] <= GAP) { if (e > last[1]) last[1] = e; } else out.push([s, e]);
  }
  return out;
}

export function create() {
  const mins = new Set();
  const add = ts => { if (ts) mins.add(Math.floor(ts / 60000)); };
  return {
    onPrompt(e) { add(e.ts); },
    onAssistant(e) { add(e.ts); },
    result() { return { iv: toIntervals([...mins].sort((a, b) => a - b)) }; },
  };
}

export function merge(a, b) { return { iv: mergeIv([...(a.iv || []), ...(b.iv || [])]) }; }

export async function finalize(merged, ctx) {
  const iv = merged && merged.iv ? merged.iv : [];
  const activeKeys = ctx.activeDayKeys || [];
  if (iv.length < 3 || activeKeys.length < 5) return null;

  // walk every active minute once
  const hourMin = new Array(24).fill(0), wdMin = new Array(7).fill(0), dayMin = {};
  let total = 0, longest = null, latest = null; // latest = deepest into the night (00:00-05:59)
  for (const [s, e] of iv) {
    const len = e - s + 1;
    total += len;
    if (!longest || len > longest.len) longest = { len, s, e };
    for (let m = s; m <= e; m++) {
      const d = new Date(m * 60000), h = d.getHours();
      hourMin[h]++; wdMin[d.getDay()]++;
      const k = dkey(d); dayMin[k] = (dayMin[k] || 0) + 1;
      if (h < 6) { const t = h * 60 + d.getMinutes(); if (!latest || t > latest.t) latest = { t, k }; }
    }
  }
  const share = (hs) => hs.reduce((a, h) => a + hourMin[h], 0) / Math.max(1, total);
  const nightShare = share([22, 23, 0, 1, 2, 3, 4]);
  const earlyShare = share([5, 6, 7, 8]);
  const peakHour = hourMin.indexOf(Math.max(...hourMin));
  const wdNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const topWd = wdMin.indexOf(Math.max(...wdMin));
  const weekendShare = (wdMin[0] + wdMin[6]) / Math.max(1, total);

  // which days are backed by real transcripts (older days may only exist in history.jsonl)
  const A = ctx.A || {}, days = A.days || {};
  const lastDay = activeKeys[activeKeys.length - 1];
  // Claude Code deletes old logs, so a long silence at the far end of the data is usually a hole, not a break.
  // Trust the data from where it becomes continuous (no silence over 30 days) up to today, unless the coverage step says otherwise.
  let denseStart = lastDay;
  for (let i = activeKeys.length - 1; i >= 0; i--) {
    if (i < activeKeys.length - 1 && dayDiff(activeKeys[i], activeKeys[i + 1]) > 30) break;
    if (!(days[activeKeys[i]] && days[activeKeys[i]].history)) denseStart = activeKeys[i];
  }
  const cov = (ctx.data && ctx.data.coverage) || {};
  const backedFirst = cov.windowStart && cov.windowStart > denseStart ? cov.windowStart : (cov.windowStart || denseStart);

  // busiest week (by wall-clock minutes)
  const wk = {};
  for (const [k, m] of Object.entries(dayMin)) { const w = weekStart(k); const o = (wk[w] ||= { weekStart: w, minutes: 0, days: 0, prompts: 0 }); o.minutes += m; o.days++; }
  for (const [k, v] of Object.entries(days)) { const w = weekStart(k); if (wk[w]) wk[w].prompts += v.prompts || 0; }
  const busiest = Object.values(wk).sort((a, b) => b.minutes - a.minutes)[0];

  // longest break between active days, only where we trust the data
  let brk = null;
  const reliable = activeKeys.filter(k => k >= backedFirst);
  for (let i = 1; i < reliable.length; i++) {
    const gap = dayDiff(reliable[i - 1], reliable[i]) - 1;
    if (gap >= 3 && gap <= 30 && (!brk || gap > brk.days)) brk = { days: gap, from: reliable[i - 1], back: reliable[i] };
  }
  if (brk) {
    const bd = days[brk.back] || {};
    brk.comeback = { prompts: bd.prompts || 0, minutes: dayMin[brk.back] || 0 };
  }

  // consistency inside the trusted window
  const span = dayDiff(backedFirst, lastDay) + 1;
  const inSpan = reliable.length;
  const weeksTotal = new Set(), weeksActive = new Set();
  for (let i = 0; i < span; i++) { const d = new Date(backedFirst + 'T12:00:00'); d.setDate(d.getDate() + i); weeksTotal.add(weekStart(dkey(d))); }
  for (const k of reliable) weeksActive.add(weekStart(k));

  const startLocal = new Date(longest.s * 60000);
  return {
    totalHours: Math.round(total / 6) / 10,
    longestStretch: { minutes: longest.len, day: dkey(startLocal), startTime: hhmm(startLocal.getHours() * 60 + startLocal.getMinutes()),
      endTime: (d => hhmm(d.getHours() * 60 + d.getMinutes()))(new Date(longest.e * 60000)) },
    clock: { hours: hourMin.map(m => Math.round(m / 6) / 10), peakHour, nightShare, earlyShare, weekendShare },
    latestNight: latest ? { time: hhmm(latest.t), day: latest.k } : null,
    weekday: { minutes: wdMin.map(m => Math.round(m / 6) / 10), top: wdNames[topWd], topIndex: topWd },
    busiestWeek: busiest ? { weekStart: busiest.weekStart, hours: Math.round(busiest.minutes / 6) / 10, days: busiest.days, prompts: busiest.prompts } : null,
    longestBreak: brk,
    consistency: { span, activeDays: inSpan, dayShare: inSpan / Math.max(1, span), weekShare: weeksActive.size / Math.max(1, weeksTotal.size), weeks: weeksTotal.size, trustedFrom: backedFirst },
  };
}
