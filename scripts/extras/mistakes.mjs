// "Most repeated mistake": three families, mostly structural so it works for any language.
//  (a) correction loops: you step in right after Claude used tools (cue words, interrupt, or you repeated yourself)
//  (b) repeated tool errors: normalised error signatures per tool
//  (c) repeated instructions: clauses you re-type across different sessions (a CLAUDE.md rule waiting to happen)
// Text snippets live under `private` and must never reach the share card.
import { projectName, addTo } from './_util.mjs';
import { sanitizeSnippet } from './prompts.mjs';

export const name = 'mistakes';

const MAX_INSTR = 60000;     // cap on distinct clauses held per worker
const SESS_CAP = 400;        // cap on remembered per-session state
const SHORT_WORDS = 14;

// ---- correction cues (extra signal only; the retry and interrupt signals are language-free) ----
const CUE_EN_START = /^(?:no\b|nope\b|not\b|don'?t\b|do not\b|stop\b|wait\b|undo\b|revert\b|wrong\b|actually\b|instead\b|again\b|still\b|why did\b|why would\b|that'?s not\b|that is not\b|you (?:broke|forgot|missed|didn'?t|just)\b|i (?:said|asked|meant|told)\b|try again\b|nvm\b|never ?mind\b)/i;
const CUE_EN_ANY = /\b(?:not what i (?:asked|wanted|meant)|doesn'?t work|didn'?t work|still (?:not|broken|fails?|failing|doesn'?t)|that'?s wrong|you broke|undo that|revert that|go back)\b/i;
const CUE_HE_START = /^(?:לא|עצור|חכה|רגע|בעצם|במקום|שוב|עדיין|טעות|תחזיר|בטל|למה)(?=[\s,.!?]|$)/;
const CUE_HE_ANY = /(?:לא עובד|זה לא|לא מה ש|שברת)/;
const APPROVAL = /^(?:ok(?:ay)?|yes|yep|yeah|sure|go ahead|do it|looks good|continue|keep going|thanks?|thank you|great|perfect|nice|cool|כן|תודה|תמשיך|סבבה|מעולה)\b/i;

const isCue = s => { const t = s.trim().slice(0, 140); return CUE_EN_START.test(t) || CUE_HE_START.test(t) || CUE_EN_ANY.test(t) || CUE_HE_ANY.test(t); };

// Tools that ask the user something. Passing over them is not a correction and their "errors" are not mistakes.
const RE_ASKS = /(?:AskUserQuestion|ExitPlanMode|EnterPlanMode|wrap_up|start_session|propose_branch|request_directory|change_directory|hand_off_to_session|SuggestPluginInstall|SuggestSkills)$/;
const FILLER = /^(?:by the way|i'?m just wondering|just wondering|i don'?t know|like you said|what do you think|i think|let me know|דרך אגב|אני לא יודע)$/;

// ---- tool error handling ----
const RE_INTERRUPT = /^\[Request interrupted by user/;
const RE_DECLINED = /(?:user doesn'?t want to proceed|tool use was rejected|permission (?:to use|for) .{0,60}(?:denied|rejected)|was denied|user rejected|the user declined)/i;

function errSignature(text) {
  let s = String(text || '').replace(/<[^>]+>/g, ' ');
  s = s.replace(/(?:[A-Za-z]:)?[\\/][^\s"'`)]*/g, '<path>').replace(/\b[\w.-]+\.(?:tsx?|jsx?|mjs|cjs|py|md|json|html?|css|ya?ml|sql|sh|rs|go|txt|csv|jsonl|png|jpe?g)\b/gi, '<file>')
   .replace(/\b[0-9a-f]{7,}\b/gi, '<id>').replace(/\d+/g, '#').replace(/["'`][^"'`\n]{0,80}["'`]/g, '<q>')
   .replace(/\s+/g, ' ').trim().toLowerCase();
  return s.slice(0, 70);
}

// Friendly keys for the most common failures. Order matters.
const ERR_KINDS = [
  ['edit-before-read', /file has not been read yet|read it first before writing/],
  ['edit-no-match', /string to replace not found|no changes to make|old_string.*not found|found #? matches of the string to replace/],
  ['edit-stale-file', /file has been modified since read|modified since it was last read/],
  ['file-missing', /file does not exist|no such file|enoent|cannot find (?:the )?(?:file|path)|not found: <path>|does not exist/],
  ['path-too-long', /filename too long|path too long/],
  ['permission', /permission denied|eacces|operation not permitted|access is denied/],
  ['command-not-found', /command not found|is not recognized as|not recognized as an internal/],
  ['syntax', /syntax ?error|unexpected token|parse error|parsererror|invalid syntax/],
  ['network-timeout', /timed? ?out|econnre|etimedout|network|fetch failed|rate limit|429/],
  ['too-big', /exceeds maximum|file content .{0,40}exceeds|too large|too long to/],
  ['exit-code', /^(?:error: )?exit code #|command failed with exit code|exited with code/],
];
function errKind(sig) { for (const [k, re] of ERR_KINDS) if (re.test(sig)) return k; return 'other'; }

// ---- repeated instructions ----
const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim();
function clausesOf(prompt) {
  const out = [];
  for (const part of prompt.split(/[.!?؟;\n…]+|,\s+(?=\p{L})/u)) {
    const raw = part.trim();
    if (!raw || raw.length > 140) continue;
    const key = norm(raw);
    const wc = key ? key.split(' ').length : 0;
    if (wc < 3 || wc > 12) continue;
    if (APPROVAL.test(key) || FILLER.test(key)) continue;
    if (/https?:|[\\/]\w+[\\/]|@\w+\.\w+/.test(raw)) continue;
    out.push({ key, raw });
  }
  return out;
}
const jaccard = (a, b) => { let i = 0; for (const x of a) if (b.has(x)) i++; return i / (a.size + b.size - i || 1); };

export function create() {
  const C = { prompts: 0, afterTool: 0, corrections: 0, byKind: {}, byTool: {}, byProject: {} };
  const TE = { calls: 0, errors: 0, declined: 0, interrupted: 0, bySig: {}, byTool: {} };
  const instr = new Map();                  // key -> { n, sess:Set, raw, long:Map(promptHash -> Set(sessionId)) }
  const sess = new Map();                   // sessionId -> { interrupted, prev:Set, prevWords }
  const st = id => { let s = sess.get(id); if (!s) { if (sess.size > SESS_CAP) sess.delete(sess.keys().next().value); s = { interrupted: false, prev: null, turnTools: [] }; sess.set(id, s); } return s; };
  return {
    onAssistant(e) {
      if (e.isSub) return;
      if (e.first) TE.calls += e.tools.length;
      if (e.tools.length) { const s = st(e.session.id); for (const t of e.tools) { if (RE_ASKS.test(t.name)) continue; s.turnTools.push(t.name); if (s.turnTools.length > 50) s.turnTools.shift(); } }
    },
    onToolResult(e) {
      const s = st(e.session.id);
      for (const r of e.results) {
        if (RE_ASKS.test(r.toolName || '')) continue;
        if (RE_INTERRUPT.test(r.text)) { s.interrupted = true; TE.interrupted++; continue; }
        if (!r.isError) continue;
        if (RE_DECLINED.test(r.text)) { TE.declined++; s.interrupted = true; continue; }
        TE.errors++;
        const tool = r.toolName || 'unknown', sig = errSignature(r.text), kind = errKind(sig);
        addTo(TE.byTool, tool);
        const k = tool + '|' + kind + '|' + (kind === 'other' || kind === 'exit-code' ? sig : '');
        const o = (TE.bySig[k] ||= { tool, kind, sig, n: 0, sessions: {}, ex: null });
        o.n++; o.sessions[e.session.id] = 1;
        if (!o.ex) o.ex = sanitizeSnippet(r.text);
      }
    },
    onPrompt(e) {
      const text = (e.prompt || '').trim();
      if (!text) return;
      const s = st(e.session.id);
      C.prompts++;
      const words = e.words || 0;
      const hadTools = s.turnTools.length > 0;
      if (hadTools) C.afterTool++;
      // (a) correction loops
      const wset = new Set(norm(text).split(' ').filter(Boolean));
      let kind = null;
      if (s.interrupted && words <= 40) kind = 'interrupt';
      else if (hadTools && words <= SHORT_WORDS && !APPROVAL.test(norm(text)) && isCue(text)) kind = 'cue';
      else if (s.prev && s.prev.size >= 4 && wset.size >= 4 && jaccard(wset, s.prev) >= 0.6) kind = 'retry';
      if (kind) {
        C.corrections++; addTo(C.byKind, kind);
        const tool = hadTools ? s.turnTools.at(-1) : 'none';
        addTo(C.byTool, tool);
        addTo(C.byProject, projectName(e.session.cwd) || 'unknown');
      }
      s.interrupted = false; s.prev = wset; s.turnTools = [];
      // (c) repeated instructions
      if (words <= 150 && !e.isSlash) {
        const seen = new Set();
        const isLong = words >= 25, ph = isLong ? norm(text).slice(0, 400) : null;
        for (const c of clausesOf(text)) {
          if (seen.has(c.key)) continue; seen.add(c.key);
          let o = instr.get(c.key);
          if (!o) { if (instr.size >= MAX_INSTR) continue; o = { n: 0, sess: new Set(), raw: sanitizeSnippet(c.raw), long: new Map() }; instr.set(c.key, o); }
          if (isLong) { let ls = o.long.get(ph); if (!ls) o.long.set(ph, ls = new Set()); ls.add(e.session.id); }
          else { o.n++; o.sess.add(e.session.id); }
        }
      }
    },
    result() {
      const rows = [];
      for (const [key, o] of instr) {
        // A long prompt re-pasted into several sessions is a paste, not a habit: only count long prompts that appear in one session.
        let n = o.n; const sess = new Set(o.sess);
        for (const ls of o.long.values()) if (ls.size === 1) { n++; for (const id of ls) sess.add(id); }
        if (sess.size >= 2) rows.push([key, n, sess.size, o.raw]);
      }
      rows.sort((a, b) => b[2] - a[2] || b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
      const bySig = Object.values(TE.bySig).sort((a, b) => b.n - a.n).slice(0, 200).map(o => ({ ...o, sessions: Object.keys(o.sessions).length }));
      return { C, TE: { ...TE, bySig }, instr: rows.slice(0, 1500) };
    },
  };
}

export function merge(a, b) {
  const C = { prompts: a.C.prompts + b.C.prompts, afterTool: a.C.afterTool + b.C.afterTool, corrections: a.C.corrections + b.C.corrections, byKind: { ...a.C.byKind }, byTool: { ...a.C.byTool }, byProject: { ...a.C.byProject } };
  for (const f of ['byKind', 'byTool', 'byProject']) for (const [k, v] of Object.entries(b.C[f])) addTo(C[f], k, v);
  const sigs = new Map();
  for (const o of [...a.TE.bySig, ...b.TE.bySig]) {
    const k = o.tool + '|' + o.kind + '|' + (o.kind === 'other' || o.kind === 'exit-code' ? o.sig : '');
    const t = sigs.get(k); if (t) { t.n += o.n; t.sessions += o.sessions; } else sigs.set(k, { ...o });
  }
  const TE = { calls: a.TE.calls + b.TE.calls, errors: a.TE.errors + b.TE.errors, declined: a.TE.declined + b.TE.declined, interrupted: a.TE.interrupted + b.TE.interrupted, byTool: { ...a.TE.byTool }, bySig: [...sigs.values()] };
  for (const [k, v] of Object.entries(b.TE.byTool)) addTo(TE.byTool, k, v);
  const im = new Map();
  for (const r of [...a.instr, ...b.instr]) { const t = im.get(r[0]); if (t) { t[1] += r[1]; t[2] += r[2]; } else im.set(r[0], [...r]); } // sessions never span workers, so counts add
  return { C, TE, instr: [...im.values()] };
}

const top = (o, n = 3) => Object.entries(o || {}).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, count]) => ({ name, count }));
const conf = (count, sessions) => (count >= 25 && sessions >= 6 ? 'high' : count >= 8 && sessions >= 4 ? 'medium' : 'low');
const errScore = s => s.n * Math.min(1, s.sessions / 3); // errors that recur across sessions beat one-session loops

function groupInstructions(rows) {
  // Merge near-duplicate clauses (word-set Jaccard >= 0.7), greedy from the most repeated.
  const groups = [];
  const cand = rows.filter(r => r[2] >= 2).slice(0, 600);
  for (const r of cand) {
    const ws = new Set(r[0].split(' '));
    const g = groups.find(x => jaccard(x.ws, ws) >= 0.7);
    if (g) { g.n += r[1]; g.sessions += r[2]; g.variants++; } else groups.push({ ws, key: r[0], raw: r[3], n: r[1], sessions: r[2], variants: 1 });
  }
  return groups.sort((a, b) => b.sessions - a.sessions || b.n - a.n || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

export async function finalize(merged, ctx) {
  if (!merged) return null;
  const HE = ctx && ctx.data && ctx.data.lang === 'he';
  const { C, TE } = merged;
  const sigs = TE.bySig.slice().sort((a, b) => b.n - a.n);
  // generic non-zero exit codes are normal dev life, not "a mistake"; keep them out of the headline unless alone
  const real = sigs.filter(s => s.kind !== 'exit-code');
  const ins = groupInstructions(merged.instr);
  const topIns = ins.find(g => g.sessions >= 3 && g.n >= 5);
  const topErr = real.filter(s => s.n >= 8 && s.sessions >= 2).sort((a, b) => errScore(b) - errScore(a))[0];
  const topTool = Object.entries(C.byTool).filter(([t]) => t !== 'none').sort((a, b) => b[1] - a[1])[0];
  const cand = [];
  if (topIns) cand.push({ score: topIns.sessions * 4 + topIns.n, top: { kind: 'repeated-instruction', labelKey: 'repeat-instruction', label: HE ? 'כלל שמקלידים שוב ושוב' : 'A rule you keep re-typing', count: topIns.n, sessions: topIns.sessions, confidence: conf(topIns.n, topIns.sessions), private: { phrase: topIns.raw, ruleSuggestion: HE ? `תמיד: ${String.fromCharCode(0x2068)}${topIns.raw}${String.fromCharCode(0x2069)}.` : `Always: ${topIns.raw.charAt(0).toUpperCase()}${topIns.raw.slice(1)}${/[.!?]$/.test(topIns.raw) ? '' : '.'}` } } });
  if (topErr) cand.push({ score: errScore(topErr), top: { kind: 'tool-error', labelKey: 'tool-error:' + topErr.kind, label: HE ? `${topErr.tool} נכשל שוב ושוב (${topErr.kind})` : `${topErr.tool} kept failing (${topErr.kind})`, tool: topErr.tool, errorKind: topErr.kind, count: topErr.n, sessions: topErr.sessions, confidence: conf(topErr.n, topErr.sessions), private: { example: topErr.ex } } });
  if (topTool && topTool[1] >= 10) cand.push({ score: topTool[1] * 0.8, top: { kind: 'correction', labelKey: 'correction-after-tool', label: HE ? `התערבות מיד אחרי ש-Claude השתמש ב-${topTool[0]}` : `You stepped in right after Claude used ${topTool[0]}`, tool: topTool[0], count: topTool[1], sessions: null, interrupts: C.byKind.interrupt || 0, cues: C.byKind.cue || 0, retries: C.byKind.retry || 0, confidence: conf(topTool[1], 3) } });
  cand.sort((a, b) => b.score - a.score);
  const out = {
    top: cand[0]?.top || null, runnersUp: cand.slice(1).map(c => c.top),
    corrections: { total: C.corrections, ofPrompts: C.prompts, afterToolTurns: C.afterTool, byKind: C.byKind, topTools: top(C.byTool), },
    toolErrors: { errors: TE.errors, calls: TE.calls, rate: TE.calls ? TE.errors / TE.calls : 0, declined: TE.declined, interrupted: TE.interrupted, byTool: top(TE.byTool, 5), clusters: real.slice(0, 5).map(s => ({ tool: s.tool, kind: s.kind, count: s.n, sessions: s.sessions })), exitCodeFailures: sigs.filter(s => s.kind === 'exit-code').reduce((a, s) => a + s.n, 0) },
    repeatedInstructions: ins.filter(g => g.sessions >= 3 && g.n >= 5).slice(0, 5).map(g => ({ count: g.n, sessions: g.sessions })),
    private: { byProject: top(C.byProject, 5), instructions: ins.filter(g => g.sessions >= 3 && g.n >= 5).slice(0, 5).map(g => ({ phrase: g.raw, count: g.n, sessions: g.sessions })) },
  };
  if (process.env.WRAPPED_DEBUG_MISTAKES) process.stderr.write(JSON.stringify({ sigs: sigs.slice(0, 25).map(s => [s.tool, s.kind, s.n, s.sessions, s.sig.slice(0, 50)]), ins: ins.slice(0, 15).map(g => [g.raw, g.n, g.sessions]) }, null, 1) + '\n');
  return out;
}
