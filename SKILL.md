---
name: claude-wrapped
description: Use when someone says "claude wrapped", "/claude-wrapped", "my Claude Wrapped", "my year with Claude", "my year in Claude Code", or asks for a Spotify Wrapped style recap of how they used Claude. Reads the local Claude Code history on this computer (sessions, prompts, models, skills, tools, projects, hours), plus a claude.ai chat export if they give one, then builds a Wrapped-style story page with music, a guess-the-number quiz, a behavioral Claude personality chosen by Claude from a catalog, slides tailored to the person, and a shareable 1080x1920 summary card. Nothing is uploaded.
argument-hint: [path to claude.ai export zip] [--year 2026] [--name Alex]
---

# Claude Wrapped

One command turns a person's Claude history into a Spotify Wrapped style story: full-screen slides with a soundtrack, then a share card they can save and post. Everything runs on their computer. No API key, no install, no network, no upload.

What makes it personal: the script measures about 60 behavioral signals (when they work, how long their sessions run, how they prompt, how they delegate, how they ship). **You** (Claude) read those signals and write a small `story.json`: which personality fits this person and why, which slides to show, in what order, and a tailored line for several of them. The script validates your story, so you can only pick from the catalog and only use their real numbers. Without a story the script falls back to a deterministic pick, so it always works.

It reads these sources, all read-only and local:

- **Claude Code session logs** on this computer (`~/.claude/projects`, `history.jsonl`, `stats-cache.json`, or `CLAUDE_CONFIG_DIR`). Always read, and the main source. Other sources the script finds (Desktop or Cowork transcripts, extra `--claude-dir` folders) are listed in the coverage notes.
- **A claude.ai chat export**, only when the user provides one. It adds their Claude app chats to the same story, plus an "In the Claude app" slide.

## Run it

1. Check Node is there (18 or newer):

   ```bash
   node --version
   ```

   If it's missing, tell them to install Node LTS from nodejs.org and stop.

2. Work out whether there's a chat export to include:
   - If they gave a path to a claude.ai export (a `.zip`, the unzipped folder, or `conversations.json`), pass it with `--chat` in every command below.
   - If they say they downloaded their export but didn't give a path, look for the newest `data-*.zip` in their Downloads folder, tell them which file you found, and confirm before using it. It holds their private chats.
   - Otherwise run without `--chat`. Don't ask about an export unless step 3 finds no Claude Code history.

3. **Measure.** Write the behavioral profile and stop (no page yet). Pass any other arguments they gave (`--year`, `--name`). Progress goes to stderr, the profile path to stdout.

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" --profile-only [--chat "<export path>"]
   ```

   - Big histories take a minute or two (about 2 minutes for 30 GB). Run it in the background if your harness allows, and tell them it's scanning.
   - `--out <dir>` changes where files go (default `~/claude-wrapped/`). Use the same `--out` in every step.
   - `--year 2025` builds an earlier year if their history reaches back that far.
   - If it exits saying there's no history, they've barely used Claude Code on this computer. If they mostly use the Claude app, walk them through the export: on claude.ai or Claude Desktop, Settings > Privacy > Export data. Anthropic emails a download link that expires after 24 hours and isn't available from the phone apps. On Team and Enterprise plans an owner may have to allow it. Then run again with `--chat`.
   - If it says it couldn't read the export, it still builds from the Claude Code logs when there are any. Tell them what failed.

4. **Choose.** Read `<out>/claude-wrapped-<year>.profile.json`. It holds:
   - `coverage`: how much history the script actually sees and how confident to be. If `partial` is true, claims are about the visible window, not the whole year. Don't write "all year" lines.
   - `metrics`: about 60 signals, each with `raw`, `value` (0..1), `z` (distance from a typical Claude Code user; a heuristic, not a measured percentile), `band`, and `display`. A metric with a `caveat` is unreliable, so don't build the story on it.
   - `placeholders`: every `{key}` you may use in text.
   - `archetypeMenu`: 30+ personalities with the user's own numbers filled into each description, plus what the deterministic scorer thinks. **You may pick any of them**, not only the top one. Read the whole profile, look for the combination that makes this person distinctive (for example nights plus weekends plus one dominant project is a different person from nights alone), and prefer the personality that explains the most signals.
   - `slideMenu`: every slide with `available` true or false, which ones accept a `headline`, and which accept a `sub` line.
   - `storyRules`: the exact limits.
   - `cardMenu`: the share card options (see "Share card" below).

   Then write `<out>/claude-wrapped-<year>.story.json`:

   ```json
   {
     "persona": {
       "key": "night_shift_founder",
       "reason": "Most of your prompts come after dark ({night_share} at night) and on weekends ({weekend_share}), and one project holds {project_focus} of what you type.",
       "evidenceMetrics": ["night_share", "weekend_share", "project_focus", "commit_rate"]
     },
     "slides": [
       { "id": "cover" },
       { "id": "days", "sub": "You showed up on {active_days} days, and your best streak ran {streak} in a row." },
       { "id": "hours" },
       { "id": "projects", "headline": "One project got most of your nights." },
       { "id": "persona" },
       { "id": "summary" }
     ]
   }
   ```

   **Share card.** The card people post is also yours to design. Add a top-level `"card"` to the story:

   ```json
   "card": { "layout": "poster", "blocks": ["nightShare", "ghosts", "commits", "days"], "theme": "violet", "caption": "Your best ideas show up after dark." }
   ```

   - `layout`: one of `cardMenu.layouts` (grid, hero, receipt, stack, poster), each with its own look and block range. Pick the one that suits this person: `poster` when the personality symbol should be the star, `hero` when one number is truly remarkable, `receipt` for a long playful list, `stack` for 3 to 4 punchy numbers, `grid` as the safe default.
   - `blocks`: 3 to 5 ids from `cardMenu.blocks` (each has a `preview` of its real value and, when relevant, a `standout` z-score). Lead with what is **unusual about this person**, not the biggest number; use at most two basic volume blocks (hours, prompts, days). Blocks marked unavailable have no data and are rejected.
   - `theme`: one of `cardMenu.themes`, chosen to suit the persona's mood.
   - `caption`: optional short line (max 90 chars, no digits except `{placeholders}`). Never put names or prompt text on the card.
   - Omit `card` and a deterministic, person-specific card is chosen. Invalid parts fall back individually.

   Rules the script enforces (it prints what it rejected, and you should fix and re-run):
   - **Words only, never numbers.** No digit may appear in any text unless it is inside a `{placeholder}`. Numbers come from the profile, so you cannot invent one. Plain text only, no HTML.
   - `persona.key` and every slide `id` must come from the menus; slides must be `available`. `evidenceMetrics` takes 2 to 4 metric ids (they become the bars on the personality slide).
   - 6 to 18 slides. `cover` first and `summary` last (added if you forget). `persona` is required.
   - `headline` (max 90 characters) only on slides marked `headlineSlot`. `sub` (max 160) is a tailored one-liner shown under the slide's label, on slides that allow it. `persona.reason` is max 300.
   - Order the slides as a story for this person, and leave out slides that are dull for them. Lead with what is most distinctive. Tailor, don't fill: a slide with nothing interesting to say about this person can simply go.
   - Never state something the data doesn't support. Respect `coverage.notes` and metric `caveat`s.

**Language.** For a Hebrew page run with `--lang he` (both for `--profile-only` and the final build). `profile.json` then carries `"lang": "he"`, metric `labelLocal` and Hebrew placeholder values, and `archetypeMenu[].local` has each personality in Hebrew. Write `persona.reason` and every `headline`/`sub` in natural, warm Hebrew (no digits; numbers come from `{placeholders}`), avoid gendered second-person forms (use nouns, infinitives or plural phrasing), keep Claude and tool names in Latin letters, and set `"lang": "he"` at the top of `story.json`. A story with no Hebrew letters in a Hebrew build is rejected and the deterministic Hebrew story is used instead.

5. **Build.** Run again with the story. The script validates it, falls back to the deterministic story for anything invalid, then writes the JSON and the page and opens it. If it prints `story error:` lines, fix `story.json` and re-run. If a bad story can't be used at all, the page is still built.

   ```bash
   node "<this skill folder>/scripts/wrapped.mjs" --story "<out>/claude-wrapped-<year>.story.json" [--chat "<export path>"]
   ```

   (If `story.json` sits in the output folder under its default name, it is picked up automatically, so `--story` is optional.) `--no-open` skips opening the browser.

6. Read the JSON written next to the page (`claude-wrapped-<year>.json`) and give them a short teaser, without spoiling the reveals: their hours, top model, and that a personality is waiting near the end. Then give the page path and tell them to turn the sound on and tap through.

7. If `coverage.partial` is true in the JSON, tell them in one line: Claude Code deletes sessions older than 30 days by default, so their Wrapped starts on `coverage.windowStart` (or `coverage.codeFirstDay`). Adding `"cleanupPeriodDays": 400` to `~/.claude/settings.json` keeps a full year for next time. Don't change their settings for them unless they ask. If they also use the Claude app, a chat export fills in the rest of the year, because claude.ai keeps chat history.

## What's in the story

Cover, a warm-up slide, first prompt of the year (typed out), days active as twelve little calendars with the longest streak, a guess-the-hours quiz, hours with Claude, prompts and words (as a shelf of novels), top model reveal, top projects, the Claude app (chats, messages, artifacts, projects, files, longest chat; only with an export), most-played skills, Claude's toolbox, use-case "genres", languages, the Claude clock (peak hour and a time-of-day label), the biggest day, the receipts (please, thank you, "You're absolutely right", Esc presses), the API-price value of the year, a top-percent estimate, then the personality, and the share card. More slides appear when their data exists: how the prompts changed over time, the most repeated mistake, tools and plugins (including ones installed but never used), project timelines, and rhythm. The exact menu for a given person is `slideMenu` in their profile.

Slides without data are skipped. A chat-only Wrapped has no model, skills, tools, languages, value, or top-percent slides, because the export doesn't carry that data.

Controls: tap the right side to go forward, the left side to go back, press and hold to pause. Arrow keys, space, `p` (pause), and `m` (mute) work on desktop. `?mute=1` on the URL starts muted. `?demo=1` shows sample data.

## Privacy

- The scan reads `~/.claude/projects/**.jsonl`, `~/.claude/history.jsonl`, and `~/.claude/stats-cache.json` (or `CLAUDE_CONFIG_DIR` if set), plus the export file they point it at. Nothing leaves the machine and the scripts make no network calls.
- **What Claude sees in the personality step.** You (the model in the user's session) read only `profile.json`: aggregated counts and ratios. It contains no prompt text, no project or file names, and no personal name (`{name}` is filled in by the script when the page is built). The text you write goes into the page, so the user can read everything you chose.
- The page shows the first prompt of the year, project folder names, and the title of their longest chat. The share card never shows prompt text, project names, or chat titles, so it's safe to post. The full page is not meant for posting.
- Say so if they ask whether it's safe to share.

## Files

- `scripts/wrapped.mjs`: walks the history, runs the scan on worker threads, merges the chat export, computes the stats, builds the profile, applies the story, writes the JSON and the page. Flags: `--profile-only`, `--story <file>`, `--chat`, `--year`, `--name`, `--out`, `--no-open`.
- `scripts/scan-worker.mjs`: parses Claude Code transcripts (models, tools, skills, slash commands, MCP, languages, use cases, receipts, active time) and feeds events to the extractors.
- `scripts/extras/*.mjs`: auto-loaded stat extractors (see `CONTRACT.md`). Each one adds a block under `data.extras` and usually a slide in `assets/slides-extra/`.
- `scripts/profile.mjs`: turns the aggregated stats into about 60 behavioral metrics with baselines (no prompt text).
- `scripts/story.mjs`: loads the catalog, scores personalities, builds the deterministic story, validates Claude's `story.json`, and applies it.
- `catalog/archetypes.json`: the personality catalog (copy, scoring signals, evidence lines, colors). `catalog/slides.json`: the slide library (data requirements, scoring hints, tailored one-liners).
- `assets/story-runtime.js`: reorders and trims the slide list and applies tailored lines in the page.
- `scripts/chat-export.mjs`: reads the claude.ai export (zip, folder, or `conversations.json`) into the same shape.
- `scripts/common.mjs`: the scoring rules both readers share (genres, receipts, word counts).
- `assets/template.html`: the story player, music engine, and share card. The data is inlined into it, so the output is one self-contained HTML file.

## Estimates

- Hours are wall-clock time with Claude actively working or being prompted, with gaps over 10 minutes cut. Parallel sessions and chats are counted once, and the "Claude logged X hours" line shows the summed total.
- Value uses Anthropic list prices per model on Claude Code token counts. Chats add nothing to it, since the export has no token counts. It isn't what a subscriber paid, and the slide says so.
- The top percent is an estimate against Anthropic's published Claude Code figure (about $13 per active day on average, under $30 for 90% of users), and the slide footnote says so.
- Personality signals compare the user with heuristic "typical user" baselines in `scripts/profile.mjs` (`z` in the profile). They are not measured population statistics: they say what is unusual about this person, not a rank.
- The claude.ai export format isn't published. The reader accepts both message shapes seen so far (a `text` field and `content` blocks). If a real export reads as zero chats, check its `conversations.json` against `chat-export.mjs`.
