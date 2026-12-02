# Cockpit for Herdr

A glass-cockpit flight deck layout for the [Herdr](https://herdr.dev) desktop app. Dark displays, MS33558 lettering on the panels (the US MIL-SPEC 33558 font of aircraft instrument dials), Martian Mono in the terminals, and the avionics color code: white for data, cyan for what you can select, green for normal and engaged, amber for caution, blue for advisories. Agents fly: working is IN FLT, waiting for you is HOLD, finished is LANDED, idle is PARKED.

![Cockpit for Herdr](preview.png)

## Install

Copy into your Herdr app home without overwriting anything:

```sh
git clone https://github.com/Rominou34/herdr-cockpit && cd herdr-cockpit
H=~/.config/herdr-app   # on Windows: %USERPROFILE%\.config\herdr-app
for p in layouts/cockpit.json themes/cockpit.json mods/cockpit; do
  [ -e "$H/$p" ] && { echo "already exists: $H/$p"; exit 1; }
done
cp layouts/cockpit.json "$H/layouts/" && cp themes/cockpit.json "$H/themes/" && cp -R mods/cockpit "$H/mods/"
herdr-app check "$H/mods/cockpit" && herdr-app do layout.switch --name cockpit
```

`ctrl-shift-l` switches back to your previous layout. The `cockpit` color theme also works alone: pick it in Settings for any layout.

The mod runs read-only `git` (`rev-list --count`, `rev-parse`, `status --porcelain`) on each space's machine for the git counters and cautions, and `hc read` on Claude Code and OpenCode agents every 5 s for the engine gauges (screen text stays in memory). It reads no files and makes no network calls (no `git fetch`).

## Documentation

### Engine gauges and FUEL

Each Claude Code or OpenCode agent in the ECAM gets a gauge of context used, its model, and FUEL (context left, `FUEL LO` under 15 %).

- **OpenCode:** install the [opencode-herdr-app](https://github.com/Rominou34/opencode-herdr-app) plugin, so the Herdr app sees OpenCode as an agent.
- **Claude Code:** install `jq`, then add to `~/.claude/settings.json`:

  ```json
  "statusLine": {
    "type": "command",
    "command": "jq -r '\"\\(.model.display_name) \\(.context_window.used_percentage // 0 | floor)% context\"'"
  }
  ```

  Any status line showing `NN% context` works too. Values appear after the agent's next answer.

### OpenCode theme

`opencode/herdr-cockpit.json` gives OpenCode the cockpit's colors, on the terminal's own background:

```sh
mkdir -p ~/.config/opencode/themes && curl -fsSL -o ~/.config/opencode/themes/herdr-cockpit.json \
  https://raw.githubusercontent.com/Rominou34/herdr-cockpit/HEAD/opencode/herdr-cockpit.json
```

Then pick `herdr-cockpit` with `/themes` in OpenCode.

### Configuration

`mods/cockpit/config.json` in your Herdr app home, applied live:

| Key | Default | Meaning |
| --- | --- | --- |
| `warn_after_minutes` | `2` | Wait before a holding agent turns MASTER WARN / 7700. Decimals OK. |
| `fuel_imbal_commits` | `3` | Unpushed commits that trigger FUEL IMBAL. |
| `stale_after_hours` | `2` | Time LANDED or PARKED before an agent shows `OVERDUE` on its ECAM row. Decimals OK. |

See [RECIPE.md](RECIPE.md) for the full design brief.

## Credits

- Code and SVG art: MIT.
- Martian Mono: © 2021 The Martian Mono Project Authors, SIL Open Font License 1.1 (`mods/cockpit/fonts/OFL-MartianMono.txt`).
- [MS33558C](https://www.studiodilena.com/en/2573.html) by Studio Di Lena (Leonardo Di Lena): [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/), bundled unmodified (`mods/cockpit/fonts/MS33558C.otf`).
