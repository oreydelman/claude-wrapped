// Project arcs, delegation and shipping. Project names are private (they stay under `private`).
// Honest limit: commits/pushes are only the ones Claude ran for you through Bash/PowerShell.
import { projectName } from './_util.mjs';

export const name = 'arcs';

const RE_COMMIT = /\bgit\b[^\n;&|]*\bcommit\b/;
const RE_PUSH = /\bgit\b[^\n;&|]*\bpush\b/;
const RE_PR = /\bgh\s+pr\s+create\b/;
const RE_INSTALL = /\b(pip3?|npm|pnpm|yarn|bun|cargo|go)\s+(install|i|add|get)\b/;
const RE_TEST = /(\b(npm|pnpm|yarn|bun)\s+(run\s+)?test\b|\bnpx\s+(jest|vitest|playwright|mocha)\b|\b(jest|vitest|pytest|mocha)\b|\bplaywright\s+test\b|\bcargo\s+test\b|\bgo\s+test\b|\bnode\s+--test\b|\bdotnet\s+test\b|\bmvn\s+(\S+\s+)?test\b|\bgradlew?\s+test\b)/i;

const pad = n => (n < 10 ? '0' + n : '' + n);
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
const weekStart = k => { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const projOf = s => projectName(s.cwd) || s.project || 'unknown';

export function create() {
  const P = {};                       // project -> aggregate
  const T = { commits: 0, pushes: 0, prs: 0, tests: 0, subagents: 0, planExits: 0, planEnters: 0 };
  const sessSub = new Set(), sessPlan = new Set();
  const seen = new Set();
  const proj = s => (P[projOf(s)] ||= { prompts: 0, days: {}, sessions: 0, minutes: 0, commits: 0, pushes: 0, prs: 0, tests: 0, first: null, last: null });
  return {
    onPrompt(e) {
      const p = proj(e.session);
      p.prompts++; p.days[e.day] = (p.days[e.day] || 0) + 1;
      if (!p.first || e.day < p.first) p.first = e.day;
      if (!p.last || e.day > p.last) p.last = e.day;
    },
    onAssistant(e) {
      for (const t of e.tools || []) {
        if (t.id) { if (seen.has(t.id)) continue; seen.add(t.id); }
        const n = t.name;
        if ((n === 'Bash' || n === 'PowerShell') && t.input && typeof t.input.command === 'string') {
          const c = t.input.command, p = proj(e.session);
          if (RE_COMMIT.test(c)) { p.commits++; T.commits++; }
          if (RE_PUSH.test(c)) { p.pushes++; T.pushes++; }
          if (RE_PR.test(c)) { p.prs++; T.prs++; }
          if (RE_TEST.test(c) && !RE_INSTALL.test(c)) { p.tests++; T.tests++; }
        } else if ((n === 'Task' || n === 'Agent') && !e.isSub) { T.subagents++; sessSub.add(e.session.id); }
        else if (n === 'ExitPlanMode' && !e.isSub) { T.planExits++; sessPlan.add(e.session.id); }
        else if (n === 'EnterPlanMode' && !e.isSub) { T.planEnters++; sessPlan.add(e.session.id); }
      }
    },
    onSessionEnd(e) { const p = proj(e.session); p.sessions++; p.minutes += (e.summary && e.summary.activeMin) || 0; },
    result() { return { P, T, sessSub: sessSub.size, sessPlan: sessPlan.size }; },
  };
}

export function merge(a, b) {
  const P = { ...a.P };
  for (const [k, v] of Object.entries(b.P || {})) {
    const u = P[k];
    if (!u) { P[k] = v; continue; }
    const m = { ...u, days: { ...u.days } };
    for (const f of ['prompts', 'sessions', 'minutes', 'commits', 'pushes', 'prs', 'tests']) m[f] = (u[f] || 0) + (v[f] || 0);
    for (const [d, n] of Object.entries(v.days || {})) m.days[d] = (m.days[d] || 0) + n;
    m.first = !u.first ? v.first : !v.first ? u.first : (u.first < v.first ? u.first : v.first);
    m.last = !u.last ? v.last : !v.last ? u.last : (u.last > v.last ? u.last : v.last);
    P[k] = m;
  }
  const T = { ...a.T };
  for (const [k, n] of Object.entries(b.T || {})) T[k] = (T[k] || 0) + n;
  return { P, T, sessSub: (a.sessSub || 0) + (b.sessSub || 0), sessPlan: (a.sessPlan || 0) + (b.sessPlan || 0) };
}

export async function finalize(merged, ctx) {
  if (!merged) return null;
  const A = ctx.A || {};
  const cov = (ctx.data && ctx.data.coverage) || {};
  const lastDay = cov.lastDay || (ctx.activeDayKeys || []).slice(-1)[0];
  const ONGOING = 14; // days: still "ongoing" if touched within two weeks of the end of your data

  const rows = [];
  for (const [name, p] of Object.entries(merged.P)) {
    if (!p.first || (p.prompts < 3 && p.minutes < 15)) continue;
    const idle = lastDay ? dayDiff(p.last, lastDay) : 0;
    const status = idle <= ONGOING ? 'ongoing' : (p.pushes > 0 || p.prs > 0 || p.commits >= 3) ? 'shipped' : 'quiet';
    const wk = {};
    for (const [d, n] of Object.entries(p.days)) { const w = weekStart(d); wk[w] = (wk[w] || 0) + n; }
    const peak = Object.entries(wk).sort((a, b) => b[1] - a[1])[0];
    rows.push({ name, status, first: p.first, last: p.last, spanDays: dayDiff(p.first, p.last) + 1, activeDays: Object.keys(p.days).length,
      sessions: p.sessions, prompts: p.prompts, hours: Math.round(p.minutes / 6) / 10, commits: p.commits, pushes: p.pushes, prs: p.prs,
      peakWeek: peak ? { weekStart: peak[0], prompts: peak[1] } : null });
  }
  rows.sort((a, b) => b.hours - a.hours || b.prompts - a.prompts);

  const startedByMonth = {};
  for (const r of rows) { const m = r.first.slice(0, 7); startedByMonth[m] = (startedByMonth[m] || 0) + 1; }
  const count = s => rows.filter(r => r.status === s).length;

  const sessionsN = Math.max(1, (ctx.sessions || []).length);
  const T = merged.T;
  const activeDays = Math.max(1, (ctx.activeDayKeys || []).length);
  if (!rows.length && !T.commits && !T.subagents) return null;
  return {
    projects: { total: rows.length, shipped: count('shipped'), ongoing: count('ongoing'), quiet: count('quiet'), startedByMonth,
      rule: 'ongoing = touched within 14 days of your last day; shipped = a push, a PR, or 3+ commits run through Claude; quiet = neither' },
    shipping: { commits: T.commits, pushes: T.pushes, prs: T.prs, testRuns: T.tests, commitsPerActiveDay: Math.round(T.commits / activeDays * 10) / 10,
      caveat: 'Only counts commands Claude ran for you.' },
    delegation: { subagents: T.subagents, perSession: Math.round(T.subagents / sessionsN * 100) / 100, sessionsWithSubagents: merged.sessSub,
      planModeUses: T.planExits, sessionsWithPlan: merged.sessPlan, sessions: sessionsN,
      interrupts: A.interrupts || 0, interruptRate: A.prompts ? Math.min(1, (A.interrupts || 0) / A.prompts) : 0 },
    private: { top: rows.slice(0, 8) },
  };
}
