// Claude Wrapped: works out how much of the year we can actually see, so the story never claims more than it knows.
// Pure function of already-collected evidence. No file or network access.
import { SRC_CODE, SRC_DESKTOP } from './sources.mjs';

const DAY = 864e5;
const t = k => new Date(k + 'T12:00:00').getTime();
const diffDays = (a, b) => Math.round((t(b) - t(a)) / DAY);
const pad = n => (n < 10 ? '0' + n : '' + n);
export const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// The scanner stamps every day that has activity from a transcript source with a flag `t_<sourceId>` (see scan-worker.mjs).
export const flagKey = id => 't_' + id;
const hasFlag = (d, id) => !!d && d[flagKey(id)] > 0;
const anyTranscript = d => !!d && Object.keys(d).some(k => k.startsWith('t_') && d[k] > 0);

/**
 * @param {object} o
 * @param {number} o.year
 * @param {object} o.A                     merged aggregate (A.days[k] = { prompts, msgs, history?, t_<src>... })
 * @param {object} o.discovery             result of discoverSources()
 * @param {object} o.history               { found, files, days:Set, onlyDays:Set }  from history.jsonl
 * @param {object} o.statsCache            { found, files, days:Set, onlyDays:Set }  from stats-cache.json
 * @param {object|null} o.chat             chat summary (or null) and o.chatDays: Set of YYYY-MM-DD
 * @param {number} o.retentionDays         cleanupPeriodDays (default 30)
 * @param {Date} [o.today]
 */
export function computeCoverage({ year, A, discovery, history, statsCache, chat, chatDays = new Set(), retentionDays = 30, claudeDirCount = 1, today = new Date() }) {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const todayKey = dayOf(today);
  const lastPossible = todayKey < yearEnd && today.getFullYear() === year ? todayKey : (today.getFullYear() < year ? yearStart : yearEnd);

  const evidenceDays = Object.keys(A.days || {}).filter(k => A.days[k].prompts || A.days[k].msgs).sort();
  const txDays = evidenceDays.filter(k => anyTranscript(A.days[k]));
  const codeBySrc = id => evidenceDays.filter(k => hasFlag(A.days[k], id));
  const ccDays = codeBySrc(SRC_CODE), dkDays = codeBySrc(SRC_DESKTOP);
  const chatSorted = [...chatDays].filter(k => k.startsWith(String(year))).sort();
  const histOnly = [...(history.onlyDays || [])].filter(k => !anyTranscript(A.days[k])).sort();

  // "Window" = the stretch of the year in which we have a continuous record to trust. Isolated history-only days
  // are evidence that you were active that day, but they do not make the days around them knowable.
  const codeStart = txDays[0] || null, codeEnd = txDays.at(-1) || null;
  let windowStart = codeStart, windowEnd = codeEnd;
  if (chatSorted.length) {
    windowStart = !windowStart || chatSorted[0] < windowStart ? chatSorted[0] : windowStart;
    windowEnd = !windowEnd || chatSorted.at(-1) > windowEnd ? chatSorted.at(-1) : windowEnd;
  }
  if (!windowStart && evidenceDays.length) { windowStart = evidenceDays[0]; windowEnd = evidenceDays.at(-1); }
  const everything = [...evidenceDays];
  if (everything.length && windowEnd && everything.at(-1) > windowEnd) windowEnd = everything.at(-1);

  const gapOf = start => (start ? Math.max(0, diffDays(yearStart, start)) : 366);
  const gap = gapOf(windowStart), codeGap = gapOf(codeStart);
  const daysInWindow = windowStart && windowEnd ? diffDays(windowStart, windowEnd) + 1 : 0;
  const activeDays = evidenceDays.length;
  // Days with a human prompt vs days where Claude only ran on its own (scheduled Cowork tasks, resumed sessions): the second kind is real
  // activity in the logs, but it is not a day you opened Claude, so the story must not count it as one.
  const promptDayList = evidenceDays.filter(k => A.days[k].prompts > 0);
  const automationOnlyDays = evidenceDays.filter(k => !(A.days[k].prompts > 0));
  const rate = (g, span) => (g <= 20 ? 'full' : span >= 30 && activeDays >= 10 ? 'partial' : 'thin');
  const confidence = windowStart ? rate(gap, daysInWindow) : 'thin';
  const codeSpan = codeStart && codeEnd ? diffDays(codeStart, codeEnd) + 1 : 0;
  const codeConfidence = codeStart ? rate(codeGap, codeSpan) : 'none';

  const mk = (id, label, extra) => ({ id, label, found: false, files: 0, firstDay: null, lastDay: null, days: 0, ...extra });
  const sources = [
    mk(SRC_CODE, 'Claude Code (this computer)', { found: !!discovery.counts[SRC_CODE], files: discovery.counts[SRC_CODE]?.files || 0, firstDay: ccDays[0] || null, lastDay: ccDays.at(-1) || null, days: ccDays.length }),
    mk(SRC_DESKTOP, 'Claude Desktop / Cowork tasks', { found: !!discovery.counts[SRC_DESKTOP], files: discovery.counts[SRC_DESKTOP]?.files || 0, firstDay: dkDays[0] || null, lastDay: dkDays.at(-1) || null, days: dkDays.length, searched: discovery.desktop.searched }),
    mk('history', 'Prompt history (history.jsonl)', { found: !!history.found, files: history.files || 0, firstDay: [...history.days].sort()[0] || null, lastDay: [...history.days].sort().at(-1) || null, days: history.days.size, onlyDays: histOnly.length }),
    mk('stats-cache', 'Daily totals (stats-cache.json)', { found: !!statsCache.found, files: statsCache.files || 0, firstDay: [...statsCache.days].sort()[0] || null, lastDay: [...statsCache.days].sort().at(-1) || null, days: statsCache.days.size }),
    mk('claude-ai-export', 'Claude app chats (export)', { found: !!chat, files: chat ? 1 : 0, firstDay: chatSorted[0] || null, lastDay: chatSorted.at(-1) || null, days: chatSorted.length }),
  ];

  const hints = [];
  if (codeConfidence !== 'full' && retentionDays < 365) hints.push('raise-cleanup');
  if (!chat && confidence !== 'full') hints.push('export-chat');
  if (codeConfidence !== 'full' && claudeDirCount <= 1) hints.push('other-machine');

  return {
    yearStart, windowStart, windowEnd, daysInWindow, activeDays, promptDays: promptDayList.length, automationOnlyDays, retentionDays,
    codeWindowStart: codeStart, codeWindowEnd: codeEnd, confidence, codeConfidence,
    gapDays: gap, partial: gap > 20,
    sources, hints,
    // days that are evidenced only by history.jsonl / stats-cache.json: we know you were active, nothing more (no hours, models, tools)
    historyOnlyDays: histOnly,
    daysBySource: { transcripts: ccDays.length, desktop: dkDays.length, history: history.days.size, historyOnly: histOnly.length, statsCache: statsCache.days.size, chat: chatSorted.length },
    lastPossibleDay: lastPossible,
  };
}
