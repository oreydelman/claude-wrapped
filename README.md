# Claude Wrapped

Your year with Claude, told like a Wrapped story. Type `/claude-wrapped` in Claude Code and it turns the history already on your computer into a tap-through story with fluid wave visuals and its own music. Your top model lands on a spinning reel, your personality is drawn in a lottery across all 34 types, and at the end you get a card to share.

Everything runs locally and read-only. Nothing is uploaded and the scripts make no network calls.

Unofficial fan project, not affiliated with Anthropic or Spotify.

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

Start a new Claude Code chat and type `/claude-wrapped`. That's it.

The page opens in your browser and is saved as one file:

- Mac or Linux: `~/claude-wrapped/claude-wrapped-<year>.html`
- Windows: `%USERPROFILE%\claude-wrapped\claude-wrapped-<year>.html`

## Share your card

The last screen is a 1080×1920 card made for stories. Claude picks the layout and colors that fit you, then you can change both: five formats (grid, hero, receipt, stack, poster) and eight colors. Tap **Save image** or **Share**.

The card leaves out your prompts, project folder names and chat titles, so it is safe to post. (The full page does show your first prompt, project names and your longest chat's title, so keep that file to yourself.)

## Claude app chats

Your Claude app chats live on claude.ai. Export them from Settings > Privacy > "Export data", download the zip within 24 hours, and tell Claude where it is when you run the skill. You do not need to unzip it.

## Keep a full year

Claude Code deletes old sessions after 30 days by default, so your story may only cover the last month. The page says exactly which period it could see. To keep more next time, add `{ "cleanupPeriodDays": 400 }` to `~/.claude/settings.json`.

## Options

You can also run it without Claude:

```bash
node ~/.claude/skills/claude-wrapped/scripts/wrapped.mjs
```

| Option | What it does |
| --- | --- |
| `--lang he` | Full right-to-left Hebrew version |
| `--name Alex` | Name shown on the cover |
| `--year 2026` | Which year to wrap |
| `--chat <zip>` | Include a claude.ai chat export |
| `--claude-dir <folder>` | Add history copied from another computer (repeatable) |
| `--no-desktop` | Skip Claude Desktop and Cowork transcripts |
| `--out <folder>` | Where to save the page |
| `--no-open` | Don't open the browser |

Add `?classic=1` to the page URL for the flat look without waves.

## How it differs from the original

This is a heavily modified fork of [nateherkai/claude-wrapped](https://github.com/nateherkai/claude-wrapped) (MIT, see `LICENSE`).

- **Honest coverage.** It tells you which period it can actually see and never claims a full year when the history is partial. It also reads Desktop and Cowork transcripts.
- **A personality Claude chooses.** About 60 behavioral signals are measured; Claude reads them and picks one of 34 personalities, which slides to show, their order and tailored one-liners. Every number still comes from your data, and it works without Claude too.
- **New stats.** How your prompts changed over time, your most repeated mistake, tools and plugins you use (and ones installed but never touched), project timelines and your daily rhythm.
- **A careful "top X%".** Shown as a cautious range with its assumptions listed, not one made-up number.
- **A card that's yours.** Five layouts, eight colors and 21 stat blocks, picked for you and changeable, with one of 34 hand-carved personality symbols.
- **Hebrew.** A full right-to-left version.

## For contributors

- `SKILL.md`: what Claude follows at run time
- `CONTRACT.md`: architecture and rules
- `docs/symbols.md`, `assets/symbols/README.md`: the personality symbols
- `video/`: a Remotion promo video with fake data (`npm install`, then `npm run studio` or `npm run render`)
- Tests: `node --test tests/run.mjs`

## License

MIT. Original work copyright Nate Herk; modifications by the contributors of this fork.
