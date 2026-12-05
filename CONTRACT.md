# Build contract (shared by everyone working on this repo)

Goal: a Claude Wrapped that is **honest about coverage**, **local and read-only**, has **richer behavioral stats**,
a **personality and slide selection that is tailored per person** (chosen by Claude from a catalog), a
**defensible top-percent band**, and later a **Hebrew version**. Target audience: people posting it in a
Facebook group, so it must be robust on other people's machines (Windows/Mac/Linux, partial history, non-English prompts).

## Hard rules

1. **Offline and read-only.** Never fetch from the network. Never write to `~/.claude` or anything outside `--out`.
   Never read secrets: for config files (`claude_desktop_config.json`, `settings.json`, plugin manifests) read
   **key names only**, never `env`, tokens, URLs with credentials, or args. Drop everything else immediately.
2. **No format changes upstream.** Claude Code's log format is fixed by Anthropic. Be defensive: every field may be
   missing, every line may be malformed. A failure in your code must degrade to "your stat is missing", never crash the run.
3. **Privacy of the output file.** `data` is embedded in the HTML the user may share. Anything that is prompt text
   or a file/project name is **private**: keep snippets <= 80 chars, put them under a `private` key inside your extra,
   render them only on story slides (never on the share card in the template's `Card`), and keep counts separate from text.
4. **Prompts can be Hebrew** (or any language). Don't rely on English-only regex for anything that gates a slide;
   prefer structural signals (length, punctuation, code blocks, file paths, repeats, timing, tool usage). English/Hebrew
   word lists may be added as an extra signal, never as the only one.
5. **Never `Write` a whole shared file** (`template.html`, `wrapped.mjs`, `scan-worker.mjs`). Use small targeted `Edit`s,
   re-reading before each edit, because other people edit the same file in different places at the same time.
   Create new files freely inside your own area.
6. After any change run `node --check` on edited `.mjs` files, then `node scripts/wrapped.mjs --no-open --out <your own temp dir>`
   and open the JSON. Use your own `--out` dir (e.g. `../out-<yourarea>`), never the shared `../out`.
7. Be honest in copy: no number may be invented; if data is missing, skip the slide.
8. Keep all new user-visible strings in **one place per file** (an object at the top of the slide file named `STR`), so
   the Hebrew pass can translate them later. Don't build sentences by concatenating fragments across languages.

## Architecture

```
scan-worker.mjs  --events-->  scripts/extras/*.mjs  (auto-loaded, one per stat family)
                                   |  result() per worker -> merge() -> finalize(merged, ctx)
wrapped.mjs  (merge, coverage, value, personality)  ->  data.json  (data.extras.<name> = finalize output)
template.html  + assets/slides-extra/*.js (injected at /*__EXTRA_SLIDES__*/)  + assets/story-runtime.js (at /*__STORY_HOOK__*/)
```

### Extractor interface (`scripts/extras/<name>.mjs`; see `_example.mjs`, `_util.mjs`)
Exports `name`, `create({year, claudeDir})`, optional `merge(a,b)`, `finalize(merged, ctx)`.
`create()` returns any of `onPrompt, onAssistant, onToolResult, onSessionEnd, result`.
Defining `onToolResult` makes the scanner parse tool-result lines (slower, only parse when you need it).
Events carry the live session object `e.session` (`id, project(dir name), cwd, start, last`), and `e.last`
on prompts = `{tools:[{id,name}], text(<=600 chars), ts}` of the assistant message right before the prompt.
Subagent transcripts are excluded from `onPrompt`/`onToolResult`; `onAssistant` has `isSub`.
Worker results must be JSON and additive across workers (the same project folder never splits across workers,
but different projects do, so merge by key). `ctx` in finalize has `claudeDir, year, log, A (merged aggregate),
data (totals/coverage so far), sessions, activeDayKeys, projects, hasChat`.

### Slide files (`assets/slides-extra/NN-name.js`)
Each file is wrapped in a block and runs inside the template scope, after the core slides, before the summary slide.
Pattern: `if (D.extras?.myStat) add({ id:'my-slide', theme:'ink', dur:8000, energy:3, html: () => \`...\` });`
Scope: `add, D, T (=D.totals), P (themes: cream orange ink violet pink lime sky forest sun night), shapes(), esc, fmt, short,
pct, plural, bigSize, dateLong, MONTHS, DAYS, CH (chat data or null), firstName, YEAR, S`.
Markup classes: `.content .kicker .h1 .h2 .h3 .big .body .small .spacer .foot .mt1 .mt2 .mt3`, entrance `class="a" style="--d:.3s"`
(delay) or `class="pop"`, count-up numbers via `data-count`, bars via `data-w`. Copy an existing slide (e.g. `id:'hours'`) as a pattern.
`D.extras` can be undefined (the `?demo=1` mode): always guard. Slide ids must be unique and kebab-case.

### Story runtime (`assets/story-runtime.js`, injected after the summary slide is added, before the Player is built)
May mutate `S` in place (reorder/remove/insert slides; keep `cover` first and `summary` last).

## Ownership (who edits what; everything else is read-only for you)

| Area | Owns |
|---|---|
| coverage-sources | `scripts/coverage.mjs`, `scripts/sources.mjs`, `wrapped.mjs` sections: find transcripts, older activity, coverage object; `template.html`: wording of existing core slides (cover, intro, days, hours, words, model, projects, receipts, clock, bigday, summary footnote), calendar hatching, "what's counted" chip |
| stats-behavior | `scripts/extras/prompts.mjs`, `scripts/extras/mistakes.mjs`, `assets/slides-extra/20-*.js`, `21-*.js` |
| stats-tools | `scripts/extras/inventory.mjs`, `rhythm.mjs`, `arcs.mjs`, `assets/slides-extra/30-*.js`..`39-*.js` |
| story-personality | `catalog/`, `scripts/profile.mjs`, `scripts/story.mjs`, `assets/story-runtime.js`, `wrapped.mjs` render section + personality section, `template.html` persona slide, `SKILL.md` |
| percentile-prices | `config/prices.json`, `scripts/percentile.mjs`, `wrapped.mjs` models & value & percentile sections, `template.html` slides `value` and `toppct` |
| fixtures-tests | `tests/` only |
| (later) hebrew | strings extraction, RTL, fonts |

`data.coverage` must stay backward compatible (existing keys keep their meaning); add new keys only.
Use `D.coverage.windowStart` (YYYY-MM-DD) once coverage-sources defines it; until then use `D.coverage.codeFirstDay`.
