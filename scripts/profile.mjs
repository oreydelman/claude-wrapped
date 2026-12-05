// Claude Wrapped: behavioral profile.
// buildProfile(data) turns the aggregated stats (the same JSON the page embeds) into ~55 normalized
// behavioral metrics. It never sees prompt text or project names. Pure function, no I/O, no network.
//
// Every metric has:  raw (natural unit), value (0..1, how it is scaled), z (distance from a typical
// Claude Code user, in standard deviations), band (very low..very high), display (human string used
// for {placeholders} in catalog and story text). mu/sd below are documented heuristics, not measured
// population statistics: z says "unusual for a typical user", it is not a percentile.

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const num = x => (Number.isFinite(+x) ? +x : 0);
const sum = a => a.reduce((s, x) => s + num(x), 0);
const fmtN = n => Math.round(n).toLocaleString('en-US');
const pct = r => (r > 0 && r < 0.01 ? '<1%' : `${Math.round(r * 100)}%`);
const pct1 = r => `${(r * 100).toFixed(1)}%`;
const fmtHour = h => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
const effN = shares => { const t = sum(shares); if (!t) return 0; let H = 0; for (const s of shares) { const p = num(s) / t; if (p > 0) H -= p * Math.log(p); } return Math.exp(H); };
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);

// ---- context: derived once, shared by all metric getters ----
function context(d) {
  const T = d.totals || {}, R = d.receipts || {}, sig = d.signals || {};
  const hours = Array.isArray(d.clock?.hours) && d.clock.hours.length === 24 ? d.clock.hours.map(num) : null;
  const hoursTotal = hours ? sum(hours) : 0;
  const wk = Array.isArray(d.weekdays) && d.weekdays.length === 7 ? d.weekdays.map(num) : null;
  const wkTotal = wk ? sum(wk) : 0;
  const heat = d.heat && typeof d.heat === 'object' ? d.heat : {};
  const allDays = Object.keys(heat).sort();
  // A small cluster of early days followed by a long hole (e.g. a few old days that survived Claude Code's
  // 30-day cleanup, then months of nothing) is a coverage artifact, not behavior: drop it for rhythm metrics
  // so a retention gap never reads as a "break". The gap is ambiguous, so it is reported in coverage.notes.
  let days = allDays.slice(), trimmedLeading = 0;
  for (;;) {
    let gi = -1, gmax = 0;
    for (let i = 1; i < days.length; i++) { const g = dayDiff(days[i - 1], days[i]) - 1; if (g > gmax) { gmax = g; gi = i; } }
    if (gmax > 45 && gi > 0 && gi < days.length * 0.25 && days.length - gi >= 5) { trimmedLeading += gi; days = days.slice(gi); } else break;
  }
  const toolCounts = sig.toolCounts || Object.fromEntries((d.tools || []).map(t => [t.name, t.count]));
  const tc = k => num(toolCounts[k]);
  const builds = tc('Edit') + tc('Write') + tc('MultiEdit') + tc('NotebookEdit');
  const reads = tc('Read') + tc('Grep') + tc('Glob') + tc('WebFetch') + tc('WebSearch') + tc('LS');
  const toolCalls = num(T.toolCalls) || sum(Object.values(toolCounts));
  const gaps = []; for (let i = 1; i < days.length; i++) gaps.push(dayDiff(days[i - 1], days[i]) - 1);
  const share = (list) => (hoursTotal ? sum(list.map(h => hours[h])) / hoursTotal : null);
  const range = (a, b) => { const o = []; for (let h = a; h !== b; h = (h + 1) % 24) o.push(h); return o; };
  const uc = name => num((d.useCases || []).find(u => u.name === name)?.share);
  return { d, T, R, sig, allDays, trimmedLeading, hours, hoursTotal, wk, wkTotal, heat, days, gaps, toolCounts, tc, builds, reads, toolCalls, share, range, uc,
    prompts: num(T.prompts), sessions: Math.max(1, num(T.codeSessions) || num(T.sessions)), activeDays: num(T.activeDays), activeHours: num(T.activeHours),
    ex: d.extras || {} };
}

// ---- tolerant readers for extras produced by other extractors (shapes may evolve) ----
function readPromptTrend(ex) {
  const p = ex.prompts; if (!p || typeof p !== 'object') return null;
  if (Number.isFinite(+p.growth)) return num(p.growth);
  if (Number.isFinite(+p.wordsTrend?.ratio)) return num(p.wordsTrend.ratio);
  const m = p.monthly || p.months; if (!Array.isArray(m)) return null;
  const pts = m.map(x => ({ w: num(x.medianWords ?? x.avgWords ?? x.words), n: num(x.prompts ?? x.count ?? 10) })).filter(x => x.w > 0 && x.n >= 5);
  if (pts.length < 3) return null;
  const k = Math.max(1, Math.floor(pts.length / 3));
  const early = sum(pts.slice(0, k).map(x => x.w)) / k, late = sum(pts.slice(-k).map(x => x.w)) / k;
  return early > 0 ? late / early : null;
}
const readSpecificity = ex => { const s = ex.prompts?.specificity ?? ex.prompts?.overall?.specificity; return Number.isFinite(+s) ? clamp(+s) : null; };
function readInventory(ex) {
  const inv = ex.inventory; if (!inv || typeof inv !== 'object') return null;
  const n = inv.installedCount ?? inv.totals?.installed ?? inv.installed?.length
    ?? (sum([inv.plugins?.installed?.length, inv.skills?.installed?.length, inv.mcp?.installed?.length]) || null);
  return Number.isFinite(+n) && +n > 0 ? +n : null;
}

// ---- metric definitions ----
// get(c) -> { raw, v } or null when the data cannot support the metric.
const share = (id, group, label, desc, mu, sd, fn, show = pct) => ({ id, group, label, desc, mu, sd, show, get: c => { const r = fn(c); return r == null ? null : { raw: r, v: clamp(r) }; } });
const scaled = (id, group, label, desc, mu, sd, scale, fn, show) => ({ id, group, label, desc, mu, sd, show, get: c => { const r = fn(c); return r == null ? null : { raw: r, v: clamp(r / scale) }; } });
const rate = (id, label, desc, mu, sd, scale, key) => scaled(id, 'manners', label, desc, mu, sd, scale, c => (c.prompts >= 20 ? num(c.R[key]) / c.prompts : null), pct);
const uc = (id, label, name, mu = 0.1, sd = 0.1) => share(id, 'usecase', label, `Share of your sessions' prompts that were "${name}".`, mu, sd, c => (c.d.useCases?.length ? c.uc(name) : null));

const DEFS = [
  // --- time rhythm ---
  share('night_share', 'rhythm', 'Night owl share', 'Share of prompts sent between 9 PM and 4 AM.', 0.15, 0.12, c => c.share(c.range(21, 4))),
  share('late_night_share', 'rhythm', 'After-midnight share', 'Share of prompts sent between midnight and 5 AM.', 0.05, 0.06, c => c.share(c.range(0, 5))),
  share('early_share', 'rhythm', 'Early bird share', 'Share of prompts sent between 5 AM and 10 AM.', 0.12, 0.1, c => c.share(c.range(5, 10))),
  share('office_share', 'rhythm', 'Office-hours share', 'Share of prompts sent between 9 AM and 6 PM.', 0.5, 0.2, c => c.share(c.range(9, 18))),
  share('hour_focus', 'rhythm', 'Schedule regularity', 'Share of prompts inside your busiest four consecutive hours (higher means a fixed routine).', 0.5, 0.15,
    c => { if (!c.hoursTotal) return null; let best = 0; for (let h = 0; h < 24; h++) best = Math.max(best, c.hours[h] + c.hours[(h + 1) % 24] + c.hours[(h + 2) % 24] + c.hours[(h + 3) % 24]); return best / c.hoursTotal; }),
  share('weekend_share', 'rhythm', 'Weekend share', 'Share of prompts sent on Saturday or Sunday.', 0.22, 0.12, c => (c.wkTotal ? (c.wk[0] + c.wk[6]) / c.wkTotal : null)),
  share('fri_sat_share', 'rhythm', 'Friday-Saturday share', 'Share of prompts sent on Friday or Saturday (the weekend in Israel).', 0.2, 0.12, c => (c.wkTotal ? (c.wk[5] + c.wk[6]) / c.wkTotal : null)),
  share('consistency', 'rhythm', 'Showing-up consistency', 'Active days divided by days between your first and last active day.', 0.35, 0.2,
    c => { if (c.days.length < 2) return null; const span = dayDiff(c.days[0], c.days.at(-1)) + 1; return span >= 14 ? c.days.length / span : null; }),
  share('streak_share', 'rhythm', 'Streakiness', 'Longest streak divided by active days.', 0.3, 0.2, c => (c.activeDays >= 5 ? clamp(num(c.T.longestStreak) / c.activeDays) : null)),
  scaled('longest_gap_days', 'rhythm', 'Longest break', 'Longest run of days without any activity, between active days.', 0.25, 0.2, 45,
    c => (c.days.length >= 5 ? Math.max(0, ...c.gaps) : null), raw => `${fmtN(raw)} days`),
  share('burstiness', 'rhythm', 'Burstiness', 'Share of all prompts that fall in your busiest 10% of days.', 0.3, 0.12,
    c => { const v = c.days.map(k => num(c.heat[k])).sort((a, b) => b - a); if (v.length < 10) return null; const n = Math.max(1, Math.ceil(v.length * 0.1)); return sum(v.slice(0, n)) / sum(v); }),

  // --- session shape ---
  scaled('session_length', 'sessions', 'Typical session length', 'Median active minutes per session.', 0.35, 0.25, 90, c => (num(c.T.medianSessionMin) > 0 ? num(c.T.medianSessionMin) : null), raw => `${fmtN(raw)} min`),
  scaled('session_depth', 'sessions', 'Prompts per session', 'Average prompts you send in one session.', 0.3, 0.2, 40, c => (c.prompts ? c.prompts / c.sessions : null), raw => `${fmtN(raw)} prompts a session`),
  scaled('session_hops', 'sessions', 'Sessions per active day', 'How many separate sessions you open on a day you show up.', 0.25, 0.2, 8, c => (c.activeDays ? c.sessions / c.activeDays : null), raw => `${raw.toFixed(1)} sessions a day`),
  scaled('deep_dive', 'sessions', 'Longest deep dive', 'Active minutes of your single longest session.', 0.4, 0.25, 240, c => (num(c.d.longestSession?.minutes) > 0 ? num(c.d.longestSession.minutes) : null),
    raw => (raw >= 90 ? `${(raw / 60).toFixed(1)} hours` : `${fmtN(raw)} min`)),
  { id: 'parallelism', group: 'sessions', label: 'Parallel sessions', desc: 'Claude-hours divided by your own hours (above 1x means you run sessions side by side).', mu: 0.2, sd: 0.2,
    show: raw => `${raw.toFixed(1)}x`, get: c => { if (!(c.activeHours >= 5 && num(c.T.claudeHours) > 0)) return null; const r = num(c.T.claudeHours) / c.activeHours; return { raw: r, v: clamp((r - 1) / 1.5) }; } },
  scaled('interrupt_rate', 'sessions', 'Interrupt rate', 'Times you stopped Claude mid-answer, per prompt.', 0.2, 0.2, 0.3, c => (c.prompts >= 20 ? num(c.R.interrupts) / c.prompts : null), pct),

  // --- building vs reading ---
  share('build_ratio', 'work', 'Build vs read', 'Writing and editing as a share of writing, editing, reading and searching tool calls.', 0.5, 0.15, c => (c.builds + c.reads >= 20 ? c.builds / (c.builds + c.reads) : null)),
  scaled('bash_share', 'work', 'Terminal reliance', 'Shell commands as a share of all tool calls.', 0.3, 0.15, 0.6, c => (c.toolCalls >= 50 ? (c.tc('Bash') + c.tc('PowerShell')) / c.toolCalls : null), pct),
  scaled('tool_variety', 'work', 'Tool variety', 'Distinct built-in tools Claude used for you.', 0.45, 0.2, 20, c => { const n = Object.keys(c.toolCounts).filter(k => k !== 'MCP').length; return n >= 3 ? n : null; }, raw => `${fmtN(raw)} tools`),
  scaled('web_research', 'work', 'Web research', 'Web searches and fetches as a share of tool calls.', 0.15, 0.2, 0.03, c => (c.toolCalls >= 50 ? (num(c.T.webSearches) + num(c.T.webFetches)) / c.toolCalls : null), pct1),
  scaled('file_reach', 'work', 'File reach', 'Distinct files touched per active day.', 0.3, 0.25, 60, c => (c.activeDays && num(c.T.filesTouched) ? num(c.T.filesTouched) / c.activeDays : null), raw => `${fmtN(raw)} files a day`),

  // --- delegation and tool breadth ---
  scaled('delegation', 'tools', 'Delegation', 'Subagents spawned per session.', 0.15, 0.2, 3, c => (c.sessions >= 3 ? num(c.T.subagents) / c.sessions : null), raw => `${raw.toFixed(1)} subagents a session`),
  scaled('mcp_reliance', 'tools', 'Connector reliance', 'MCP connector calls as a share of tool calls.', 0.1, 0.15, 0.4, c => (c.toolCalls >= 50 ? c.tc('MCP') / c.toolCalls : null), pct),
  scaled('mcp_breadth', 'tools', 'Connector breadth', 'Distinct MCP servers used.', 0.2, 0.2, 8, c => { const n = num(c.sig.mcpServers) || (c.d.mcp || []).length; return n > 0 ? n : (c.toolCalls >= 50 ? 0 : null); }, raw => `${fmtN(raw)} servers`),
  scaled('skill_use', 'tools', 'Skill and command use', 'Skill invocations plus custom slash commands, per prompt.', 0.1, 0.15, 0.1,
    c => (c.prompts >= 20 ? (num(c.sig.skillsTotal) + num(c.sig.slashTotal) || sum((c.d.skills || []).map(s => s.count)) + sum((c.d.slash || []).map(s => s.count))) / c.prompts : null), pct),
  scaled('tool_inventory', 'tools', 'Installed toolbox', 'Plugins, skills and connectors you have installed (from the local inventory).', 0.3, 0.25, 40, c => readInventory(c.ex), raw => `${fmtN(raw)} plugins, skills and connectors`),

  // --- manners ---
  scaled('politeness', 'manners', 'Politeness', 'Prompts containing please or thank you.', 0.12, 0.15, 0.25, c => (c.prompts >= 20 ? (num(c.R.please) + num(c.R.thanks)) / c.prompts : null), pct),
  rate('pushback_rate', 'Pushback rate', 'Prompts telling Claude it got something wrong.', 0.2, 0.2, 0.15, 'pushback'),
  rate('swear_rate', 'Frustration rate', 'Prompts with swearing or frustration words.', 0.1, 0.15, 0.1, 'swears'),
  rate('apology_rate', 'Apology rate', 'Prompts where you apologise to Claude.', 0.1, 0.15, 0.1, 'sorry'),
  rate('praise_rate', 'Praise rate', 'Prompts where you cheer Claude on.', 0.1, 0.15, 0.1, 'wow'),
  rate('shouting', 'Shouting rate', 'Prompts written mostly in capitals.', 0.05, 0.1, 0.05, 'allCaps'),
  share('question_share', 'manners', 'Question share', 'Share of prompts that contain a question mark.', 0.3, 0.15, c => (c.prompts >= 20 ? clamp(num(c.R.questions) / c.prompts) : null)),
  scaled('agreeable_claude', 'manners', 'Claude agreeing with you', 'Times Claude said "you are absolutely right" per 1,000 replies.', 0.15, 0.2, 5,
    c => (num(c.T.replies) >= 200 ? num(c.R.absolutelyRight) / num(c.T.replies) * 1000 : null), raw => `${raw.toFixed(1)} per 1,000 replies`),

  // --- prompt style ---
  scaled('prompt_length', 'style', 'Prompt length', 'Average words per prompt.', 0.35, 0.2, 80, c => (c.prompts >= 20 ? num(c.T.promptWords) / c.prompts : null), raw => `${fmtN(raw)} words`),
  scaled('reply_ratio', 'style', 'Reply-to-prompt ratio', 'Words Claude wrote per word you typed.', 0.5, 0.2, 12, c => (num(c.T.promptWords) >= 500 ? num(c.T.claudeWords) / num(c.T.promptWords) : null), raw => `${raw.toFixed(1)}x`),
  { id: 'prompt_growth', group: 'style', label: 'Prompt growth over time', desc: 'Late-year average prompt length divided by early-year (0.5 on the scale means unchanged). Needs the prompts extractor.', mu: 0.5, sd: 0.15,
    show: raw => `${raw.toFixed(1)}x`, get: c => { const r = readPromptTrend(c.ex); return r == null || !(r > 0) ? null : { raw: r, v: clamp(0.5 + Math.log2(r) / 4) }; } },
  share('prompt_specificity', 'style', 'Prompt specificity', 'How concrete your prompts are (file paths, constraints, examples). Needs the prompts extractor.', 0.4, 0.2, c => readSpecificity(c.ex)),

  // --- languages and kinds of work ---
  share('lang_focus', 'language', 'Language focus', 'Share of your code work in your top language.', 0.55, 0.2, c => (c.d.langs?.length ? num(c.d.langs[0].share) : null)),
  scaled('polyglot', 'language', 'Language spread', 'Effective number of languages in your code work.', 0.35, 0.2, 6, c => (c.d.langs?.length ? effN(c.d.langs.map(l => l.share)) : null), raw => `${raw.toFixed(1)} languages`),
  share('usecase_focus', 'usecase', 'Use-case focus', 'Share of your work in your top kind of work.', 0.3, 0.12, c => { const l = (c.d.useCases || []).filter(u => u.name !== 'Everything else'); return l.length ? num(l[0].share) : null; }),
  scaled('usecase_spread', 'usecase', 'Use-case spread', 'Effective number of different kinds of work.', 0.5, 0.2, 8, c => (c.d.useCases?.length ? effN(c.d.useCases.map(u => u.share)) : null), raw => `${raw.toFixed(1)} kinds of work`),
  uc('uc_build', 'Building share', 'Building apps & sites', 0.3, 0.15),
  uc('uc_bugs', 'Bug-fixing share', 'Fixing bugs'),
  uc('uc_research', 'Research share', 'Research & learning'),
  uc('uc_writing', 'Writing share', 'Writing & content', 0.08, 0.1),
  uc('uc_design', 'Design share', 'Design & media'),
  uc('uc_devops', 'DevOps share', 'DevOps & setup'),
  uc('uc_refactor', 'Refactoring share', 'Refactoring & cleanup', 0.05, 0.07),
  uc('uc_testing', 'Testing share', 'Testing & review', 0.06, 0.07),
  uc('uc_data', 'Data share', 'Data & analysis', 0.06, 0.08),
  uc('uc_automation', 'Automation share', 'Automation & agents', 0.07, 0.09),

  // --- shipping ---
  scaled('commit_rate', 'shipping', 'Commit pace', 'Commits per active day.', 0.25, 0.25, 5, c => (c.activeDays && num(c.T.commits) >= 3 ? num(c.T.commits) / c.activeDays : null), raw => `${raw.toFixed(1)} commits a day`),
  share('push_ratio', 'shipping', 'Push-through', 'Pushes divided by commits.', 0.3, 0.25, c => (num(c.T.commits) >= 5 ? clamp(num(c.T.pushes) / num(c.T.commits)) : null)),
  scaled('ship_speed', 'shipping', 'Commits per active hour', 'Commits per hour of your own active time.', 0.3, 0.25, 3, c => (c.activeHours >= 5 && num(c.T.commits) >= 3 ? num(c.T.commits) / c.activeHours : null), raw => `${raw.toFixed(1)} commits an hour`),

  // --- projects and models ---
  scaled('project_spread', 'projects', 'Project spread', 'Distinct projects you worked in.', 0.25, 0.2, 25, c => (num(c.T.projects) > 0 ? num(c.T.projects) : null), raw => `${fmtN(raw)} projects`),
  share('project_focus', 'projects', 'Project focus', 'Share of prompts that went to your top project.', 0.45, 0.2, c => (c.d.projects?.length && c.prompts ? clamp(num(c.d.projects[0].prompts) / c.prompts) : null)),
  share('model_loyalty', 'models', 'Model loyalty', 'Share of messages on your top model.', 0.6, 0.2, c => (c.d.models?.length ? num(c.d.models[0].share) : null)),
  scaled('model_variety', 'models', 'Model variety', 'Distinct models you used.', 0.5, 0.2, 6, c => (c.d.models?.length ? c.d.models.length : null), raw => `${fmtN(raw)} models`),
  share('frontier_share', 'models', 'Frontier-model share', 'Share of messages on the top-tier families (Opus, Fable, Mythos).', 0.3, 0.25, c => (c.d.models?.length ? sum(c.d.models.filter(m => /^(opus|fable|mythos)$/.test(m.family)).map(m => m.share)) : null)),
  scaled('intensity', 'models', 'Daily intensity', 'API-price value of Claude work per active day.', 0.3, 0.25, 30, c => (num(c.d.value?.perActiveDay) > 0 ? num(c.d.value.perActiveDay) : null), raw => `$${fmtN(raw)} a day`),
];

const band = z => (z < -1.5 ? 'very low' : z < -0.5 ? 'low' : z <= 0.5 ? 'typical' : z <= 1.5 ? 'high' : 'very high');

export const METRIC_IDS = DEFS.map(m => m.id);

// ---- Hebrew overlay: localized placeholder displays and metric labels (selected by data.lang / opts.lang) ----
const plH = (n, one, many) => (Math.round(n) === 1 ? one : many);
const DISPLAY_HE = {
  longest_gap_days: raw => `${fmtN(raw)} ${plH(raw, 'יום', 'ימים')}`,
  session_length: raw => `${fmtN(raw)} דק׳`,
  session_depth: raw => `${fmtN(raw)} פרומפטים לסשן`,
  session_hops: raw => `${raw.toFixed(1)} סשנים ביום`,
  deep_dive: raw => (raw >= 90 ? `${(raw / 60).toFixed(1)} שעות` : `${fmtN(raw)} דק׳`),
  parallelism: raw => `פי ${raw.toFixed(1)}`,
  tool_variety: raw => `${fmtN(raw)} ${plH(raw, 'כלי', 'כלים')}`,
  file_reach: raw => `${fmtN(raw)} ${plH(raw, 'קובץ', 'קבצים')} ביום`,
  delegation: raw => `${raw.toFixed(1)} סאב-אייג׳נטים לסשן`,
  mcp_breadth: raw => `${fmtN(raw)} ${plH(raw, 'שרת', 'שרתים')}`,
  tool_inventory: raw => `${fmtN(raw)} תוספים, סקילים וקונקטורים`,
  agreeable_claude: raw => `${raw.toFixed(1)} לכל 1,000 תשובות`,
  prompt_length: raw => `${fmtN(raw)} ${plH(raw, 'מילה', 'מילים')}`,
  reply_ratio: raw => `פי ${raw.toFixed(1)}`,
  prompt_growth: raw => `פי ${raw.toFixed(1)}`,
  polyglot: raw => `${raw.toFixed(1)} שפות`,
  usecase_spread: raw => `${raw.toFixed(1)} סוגי עבודה`,
  commit_rate: raw => `${raw.toFixed(1)} קומיטים ביום`,
  ship_speed: raw => `${raw.toFixed(1)} קומיטים בשעה`,
  project_spread: raw => `${fmtN(raw)} ${plH(raw, 'פרויקט', 'פרויקטים')}`,
  model_variety: raw => `${fmtN(raw)} ${plH(raw, 'מודל', 'מודלים')}`,
  intensity: raw => `$${fmtN(raw)} ביום`,
};
const LABELS_HE = {"night_share":"ינשוף לילה","late_night_share":"אחרי חצות","early_share":"עפרוני","office_share":"שעות משרד","hour_focus":"סדר יום קבוע","weekend_share":"סוף שבוע","fri_sat_share":"שישי-שבת","consistency":"עקביות","streak_share":"רצפים","longest_gap_days":"ההפסקה הארוכה","burstiness":"התפרצויות","session_length":"אורך סשן","session_depth":"פרומפטים בסשן","session_hops":"סשנים ביום","deep_dive":"הצלילה הארוכה","parallelism":"סשנים מקבילים","interrupt_rate":"קטיעות","build_ratio":"בנייה מול קריאה","bash_share":"טרמינל","tool_variety":"מגוון כלים","web_research":"חיפוש ברשת","file_reach":"טווח קבצים","delegation":"האצלה","mcp_reliance":"שימוש בקונקטורים","mcp_breadth":"מגוון קונקטורים","skill_use":"סקילים ופקודות","tool_inventory":"ארגז כלים","politeness":"נימוס","pushback_rate":"התנגדויות","swear_rate":"תסכול","apology_rate":"התנצלויות","praise_rate":"מחמאות","shouting":"צעקות","question_share":"שאלות","agreeable_claude":"Claude מסכים","prompt_length":"אורך פרומפט","reply_ratio":"יחס תשובה לפרומפט","prompt_growth":"שינוי באורך הפרומפט","prompt_specificity":"דיוק הפרומפטים","lang_focus":"שפה מובילה","polyglot":"ריבוי שפות","usecase_focus":"התמקדות בתחום","usecase_spread":"פיזור תחומים","uc_build":"בנייה","uc_bugs":"תיקוני באגים","uc_research":"מחקר","uc_writing":"כתיבה","uc_design":"עיצוב","uc_devops":"DevOps","uc_refactor":"שיפוץ קוד","uc_testing":"בדיקות","uc_data":"נתונים","uc_automation":"אוטומציה","commit_rate":"קצב קומיטים","push_ratio":"פוש אחרי קומיט","ship_speed":"קומיטים בשעה","project_spread":"פיזור פרויקטים","project_focus":"התמקדות בפרויקט","model_loyalty":"נאמנות למודל","model_variety":"מגוון מודלים","frontier_share":"מודלים מובילים","intensity":"עוצמה יומית"};

export function buildProfile(data, opts = {}) {
  const lang = opts.lang || data.lang || 'en', HE = lang === 'he';
  const c = context(data);
  const metrics = {}, unavailable = [], placeholders = {};
  for (const def of DEFS) {
    let r = null;
    try { r = def.get(c); } catch { r = null; }
    if (!r || !Number.isFinite(r.raw) || !Number.isFinite(r.v)) { unavailable.push(def.id); continue; }
    const z = (r.v - def.mu) / def.sd;
    const display = HE && DISPLAY_HE[def.id] ? DISPLAY_HE[def.id](r.raw, r.v) : (def.show || pct)(r.raw, r.v);
    metrics[def.id] = { label: def.label, ...(HE && LABELS_HE[def.id] ? { labelLocal: LABELS_HE[def.id] } : {}), group: def.group, desc: def.desc, raw: +r.raw.toFixed(4), value: +r.v.toFixed(4), z: +z.toFixed(2), band: band(z), display };
    placeholders[def.id] = display;
  }

  // facts: extra placeholders that are not behavioral metrics
  const T = c.T, topLang = data.langs?.[0]?.name, topModel = data.models?.[0]?.name;
  const topUse = (data.useCases || []).find(u => u.name !== 'Everything else')?.name;
  const facts = {
    year: String(data.year || ''), prompts: fmtN(c.prompts), active_days: fmtN(c.activeDays), active_hours: fmtN(c.activeHours),
    sessions: fmtN(num(T.sessions)), streak: HE ? `${fmtN(num(T.longestStreak))} ${plH(num(T.longestStreak), 'יום', 'ימים')}` : `${fmtN(num(T.longestStreak))} days`, commits: fmtN(num(T.commits)), pushes: fmtN(num(T.pushes)),
    subagents: fmtN(num(T.subagents)), projects: fmtN(num(T.projects)),
    peak_hour: data.clock && Number.isFinite(+data.clock.peakHour) ? (HE ? `${String(+data.clock.peakHour).padStart(2, '0')}:00` : fmtHour(+data.clock.peakHour)) : null,
    top_language: topLang || null, top_model: topModel || null, top_usecase: topUse || null,
  };
  for (const [k, v] of Object.entries(facts)) if (v) placeholders[k] = v;

  // coverage confidence: how much of a year do we actually see?
  const cov = data.coverage || {};
  const start = cov.windowStart || cov.codeFirstDay || cov.firstDay || c.days[0] || null;
  const end = cov.windowEnd || cov.lastDay || c.days.at(-1) || null;
  const windowDays = start && end ? Math.max(1, dayDiff(start, end) + 1) : 0;
  const computed = clamp(Math.min(1, c.activeDays / 60) * 0.5 + Math.min(1, windowDays / 180) * 0.5);
  const confidence = Number.isFinite(+cov.confidence) ? clamp(+cov.confidence) : computed;
  const notes = [];
  if (cov.partial) notes.push(`History only starts on ${start}; yearly claims are about the visible window, not the whole year.`);
  if (c.trimmedLeading) notes.push(`${c.trimmedLeading} early day(s) before a long hole were ignored for rhythm metrics (probably old history that was cleaned up, not a real break).`);
  if (c.activeDays < 15) notes.push('Fewer than 15 active days: treat the behavioral signals as tentative.');
  if (!cov.chat) notes.push('No claude.ai chat export included: Claude app chats are not counted.');

  // A very long gap in a partial history is ambiguous: it may be a real break or just deleted sessions.
  if (cov.partial && metrics.longest_gap_days && metrics.longest_gap_days.raw > 45) {
    metrics.longest_gap_days.caveat = 'History is partial: this gap may be deleted sessions, not a real break. Do not build the story on it.';
  }
  const profile = {
    version: 1, year: data.year, lang,
    privacy: 'Aggregated numbers only. No prompt text, no project names, no file names, no personal name.',
    coverage: { partial: !!cov.partial, windowStart: start, windowEnd: end, windowDays, activeDays: c.activeDays, confidence: +confidence.toFixed(2), notes },
    metrics, unavailable, placeholders,
    howToRead: 'raw = natural unit; value = 0..1 scaling; z = distance from a typical Claude Code user in standard deviations (heuristic baselines, not a measured population); band = very low | low | typical | high | very high. Use {metric_id} or {fact} placeholders in story text; never type numbers yourself.',
  };
  return profile;
}

export { DEFS, clamp, band };
