// EXAMPLE extractor (not loaded because of the leading underscore). Copy to extras/<yourname>.mjs.
export const name = 'example';               // key under data.extras
export function create({ year, claudeDir }) { // runs once per worker thread
  const counts = { prompts: 0, toolCalls: 0, errors: 0, sessions: 0 };
  return {
    onPrompt(e) { counts.prompts++; },        // e: { ts, day, text, prompt, words, isSlash, slashName, session, last }
    onAssistant(e) { if (e.first) counts.toolCalls += e.tools.length; }, // e: { ts, day, model, first, text, tools:[{id,name,input}], session, isSub }
    onToolResult(e) { for (const r of e.results) if (r.isError) counts.errors++; }, // defining this makes the scanner parse tool results
    onSessionEnd(e) { counts.sessions++; },   // e: { session, summary, id }
    result() { return counts; },              // must be JSON-serializable; sent to the main thread
  };
}
export function merge(a, b) { const o = { ...a }; for (const k in b) o[k] = (o[k] || 0) + b[k]; return o; } // combine two workers' results
export async function finalize(merged, ctx) { return merged; } // main thread; ctx: { claudeDir, year, log, A, data, sessions, activeDayKeys, projects, hasChat }
