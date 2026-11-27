# Cockpit for Herdr

A glass-cockpit flight deck layout for the [Herdr](https://herdr.dev) desktop app. Dark displays, MS 33558 lettering on the panels (the US MIL-SPEC 33558 font of aircraft instrument dials, capitals only), Martian Mono in the terminals, and the avionics color code: white for data, cyan for what you can select, green for normal and engaged, amber for caution, blue for advisories. Agents fly: working is IN FLT, waiting for you is HOLD, finished is LANDED, idle is PARKED.

## Install

Copy into your Herdr app home without overwriting anything:

```sh
H=~/.config/herdr-app   # on Windows: %USERPROFILE%\.config\herdr-app
for p in layouts/cockpit.json themes/cockpit.json mods/cockpit; do
  [ -e "$H/$p" ] && { echo "already exists: $H/$p"; exit 1; }
done
cp layouts/cockpit.json "$H/layouts/" && cp themes/cockpit.json "$H/themes/" && cp -R mods/cockpit "$H/mods/"
herdr-app check "$H/mods/cockpit" && herdr-app do layout.switch --name cockpit
```

`ctrl-shift-l` switches back to your previous layout. The `cockpit` color theme also works alone: pick it in Settings for any layout.

The mod runs only read-only `git` (`rev-list --count`, `rev-parse`) in each agent's folder, on that space's machine, to show commits ahead/behind upstream. It reads no files and makes no network calls (no `git fetch`).

## Configuration

Edit `mods/cockpit/config.json` in your Herdr app home. Changes apply live, no restart.

| Key | Default | Meaning |
| --- | --- | --- |
| `warn_after_minutes` | `2` | How long an agent may wait for you (MASTER CAUT, amber) before it squawks 7700 and lights MASTER WARN (red). Decimals work: `0.5` is 30 s. A missing, invalid or non-positive value falls back to the default. |
| `fuel_imbal_commits` | `3` | From how many unpushed commits a space shows FUEL IMBAL (amber) in the flight plan. |

See [RECIPE.md](RECIPE.md) for the full design brief.

## Credits

- Code and SVG art: MIT.
- Martian Mono: © 2021 The Martian Mono Project Authors, SIL Open Font License 1.1 (`mods/cockpit/fonts/OFL-MartianMono.txt`).
- MS 33558 (`MilSpec33558.ttf`): © 2000 Derek Higgs, postcardware. Not an open licence: check with the author before publishing it in a public repo.
