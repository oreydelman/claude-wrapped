# Claude Wrapped

Your year with Claude, told like a Wrapped story. Type `/claude-wrapped` in Claude Code and it turns the history already on your computer into a tap-through story with fluid wave visuals, its own music, a behavioral personality chosen by Claude, and a shareable card.

Everything runs locally and read-only. Nothing is uploaded and the scripts make no network calls.

Unofficial fan project, not affiliated with Anthropic or Spotify. It is a heavily modified fork of [nateherkai/claude-wrapped](https://github.com/nateherkai/claude-wrapped) (MIT, see `LICENSE`).

## What's different from the original

- **Honest coverage.** It tells you which period it can actually see (Claude Code keeps about 30 days by default) and never claims a full year when the history is partial. It also reads Desktop and Cowork transcripts and extra history sources, read-only.
- **A personality Claude chooses.** About 60 behavioral signals are measured; Claude reads them and picks one of 34 personalities, the slides to show, their order and tailored one-liners. Every number still comes from the data, and a deterministic fallback always works.
- **New stats.** How your prompts changed over time, your most repeated mistake, tools and plugins you use (and installed but never touched), project timelines, and daily rhythm.
- **A more defensible top-percent.** A conservative band with the assumptions shown, not a single made-up number.
- **Share card that is not the same for everyone.** Five layouts, eight themes and 21 stat blocks, chosen per person, with one of 34 hand-picked carved-glyph personality symbols.
- **Hebrew.** `--lang he` gives a full right-to-left Hebrew version.

## Install

You need [Claude Code](https://claude.com/claude-code) and Node 18 or newer.

Mac or Linux:

```bash
git clone https://github.com/oreydelman/claude-wrapped ~/.claude/skills/claude-wrapped
```

Windows (PowerShell):

```powershell
git clone https://github.com/oreydelman/claude-wrapped "$env:USERPROFILE\.claude\skills\claude-wrapped"
```

## Run

Start a new Claude Code chat and type `/claude-wrapped`. Or run it without Claude:

```bash
node ~/.claude/skills/claude-wrapped/scripts/wrapped.mjs
```

Options: `--year 2026`, `--name Alex`, `--lang he`, `--chat <claude.ai export zip>`, `--claude-dir <folder>` (repeatable), `--no-desktop`, `--out <folder>`, `--no-open`. `?classic=1` on the page URL restores the flat, non-wave look.

The page is saved to `~/claude-wrapped/claude-wrapped-<year>.html`. It is one file.

## Claude app chats

Your Claude app chats live on claude.ai. Export them from Settings > Privacy > "Export data", download the zip within 24 hours, and tell Claude where it is when you run the skill. You do not need to unzip it.

## Privacy

The page shows your first prompt, your project folder names and your longest chat's title. The share card leaves all of those out, so it is safe to post.

## Keep a full year

Claude Code deletes old sessions after 30 days by default. To keep more, add `{ "cleanupPeriodDays": 400 }` to `~/.claude/settings.json`.

## For contributors

`CONTRACT.md` describes the architecture and rules, `SKILL.md` is what Claude follows at run time, and `docs/symbols.md` and `assets/symbols/README.md` cover the personality symbols. Tests: `node --test tests/run.mjs`.

## License

MIT. Original work copyright Nate Herk; modifications by the contributors of this fork.
