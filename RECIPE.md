# Cockpit

A glass-cockpit flight deck for Herdr. A glareshield bar across the top carries flight-mode columns counting agents by phase, an autopilot annunciator and a MASTER CAUT push-button that lights amber when an agent waits for you. On the left, an MCDU-style flight plan lists spaces as waypoints with their tabs as legs, and an ECAM panel lists every agent. Terminals sit in display units; an ECAM memo strip at the bottom reads ALL SYSTEMS NORMAL until something needs the crew.

## What you see

Root column, `titlebar: none`, background `canvas`, 1 px `border` dividers.

- **Glareshield** (48 px, `window_drag`, `chrome`): a 38 px attitude-indicator emblem, still while AP is off; with AP ENGD it comes alive: the horizon (`adi-ball.svg`, 57 px) pitches ±2.5 px (`loop top`, 3.7 s) inside a sideways sway (`loop left`, 5.3 s) behind a round mask (`adi-mask.svg`, tinted `chrome`) under the fixed aircraft symbol (`adi-symbol.svg`, `#ffe600`); loops can't rotate, and swaying the banked horizon reads as roll. The still emblem (`adi.svg`, drawn with `image()`: sky `#1f8bff`, ground `#a0601f` banked 14°, white pitch ladder, no horizon line, no bezel, flat `#ffe600` aircraft symbol and sky pointer without outline), `HERDR` (15 px) over `FLIGHT DECK` (9 px, cyan). Then five FMA columns split by `#3a4b5e` rules: `IN FLT` (green), `HOLD` (amber), `LANDED` (blue), `PARKED` (white), `WPT` (cyan, space count); label 9 px dim, value 16 px, two digits, dim when zero. `AP ENGD` box filled green while any agent works, else outlined `AP OFF`. `MASTER / WARN` push-button 74×36: dark `#140606` with `#6b2420` text, filled red `#ff4b42` and flashing (0.6 s) when any agent squawks 7700; click focuses it. Beside it `MASTER / CAUT`, 74×36: dark `#120e05` with `#6b5520` text, filled amber when any agent holds. Right side: `UTC HH:MM:SSZ` (16 px) over `LCL HH:MM · DD MON` (9 px), `CMD`, and on Linux/Windows `—  ☐  ✕` window buttons (close lights red on hover).
- **Left column** (310 px, 230–560): two equal panels over a 150 px lower row (130–320) holding TCAS and DATALINK.
  - **F-PLN**: header `F-PLN  NN WPT` with `+WPT` button. One block per space: `▶` (cyan) on the shown one, else its two-digit index; name in caps, white when shown, green otherwise; phase word at the right; machine and `⎇ branch` in cyan below, with the space's commits vs upstream at the right (same `↑N ↓N` cell as ECAM, read in the space's first terminal's live folder, so plain shells count too); then, when its repo has them, amber git cautions: `FUEL IMBAL ↑N` from `fuel_imbal_commits` unpushed commits, `CABIN N` for N tracked files changed and not committed (`git status --porcelain --untracked-files=no`, untracked files left out); then tab chips (cyan outline, filled cyan for the shown tab, outlined in the phase color when a tab has an agent status, dim when settled) and `+`. Shown space has a 3 px cyan left edge on `surface`.
  - **ECAM procedures**: while agents hold, a framed block tops the ECAM list (amber border, red if any emergency), one procedure each: `▲ HOLD tN` underlined (red `▲ SQK 7700 tN` in an emergency) and the title dim, then `-RESPOND ........ CLEARANCE` in cyan (click focuses the agent) and `-HOLDING ........ mm:ss` (white, red in an emergency). Dotted leaders are `leader.svg` (800×2 dots, tinted) clipped to the space left.
  - **ECAM · AGENTS**: header with `NN ACFT`. Two lines per agent: glyph, phase word, address, transponder code `SQK NNNN` (dim; `SQK 7700` red and flashing in an emergency; it takes the free width and truncates first, so arrows and time never get cut), program name, commits vs upstream (`↑N` cyan = to push, `↓N` amber = to pull, dim at 0; `NO UPSTR` without upstream; nothing outside a repo), time in phase; then title and `space / tab`. 3 px left edge in the phase color; holding rows tinted `#ffb6271a`; focused row `selected`.
  - **TCAS** (140 px, fixed): `TCAS` top-left, `TFC NN` bottom-left, a 120 px scope (`tcas-scope.svg`, dim: outer ring with 30° ticks, ring of 12 dots at half range), the own-ship chevron (`tcas-own.svg`, white) in the middle, and one traffic symbol per agent with its terminal number beside it, in its phase color: `tfc-other.svg` hollow diamond for PARKD (white), `tfc-prox.svg` filled diamond for IN FLT (green, 54 % of range) and LANDED (blue, 70 %), `tfc-ta.svg` amber circle for HOLD (34 %), `tfc-ra.svg` red square, flashing, for 7700. Idle traffic sits at 86 %. Bearings follow the golden angle (137.5°) in address order, so symbols never overlap. A cyan sweep (`tcas-sweep.svg`) turns every 4 s while any agent works. Click a symbol to focus its agent.
  - **DATALINK**: header `DATALINK` with `CLR` (clears the log). Newest first: `HH:MMZ` (UTC, dim), terminal number, message in its color: `CONTACT` (cyan, new agent), `IN FLIGHT` (green), `HOLDING` (amber), `CLEARED` (cyan, holding → working), `LANDED` (blue, working → done/idle), `SQK 7700` (red), `LOST CONTACT` (dim, agent gone). LANDED → PARKD is not logged (you just looked). Up to 40 messages, kept in the mod's `localStorage` (`cockpit.datalink`). Click a message to focus its agent; hover shows title and space / tab.
- **Display units**: the shown tab, padding 8, gap 8, radius 2, every pane framed (`lone: true`), border `border`, focus `accent`. 24 px header: `DU 01` tag (cyan when focused, else `raised`), address, pane name or title, `⎇ branch` in cyan, `ZOOM` when zoomed, phase at the right (or the program name for plain shells).
- **Memo strip** (30 px) under the terminals.
- **Theme** `cockpit`: terminal `#070b11`, text `#e6edf3`, cursor cyan `#2fd0ff`, selection `#15405a`. Panels: canvas `#04070b`, chrome `#0a1018`, surface `#0d141d`, border `#1f3347`, input `#2d4c69`, muted `#a3b5c6`, dim `#64788d`. Accent cyan `#2fd0ff`, working green `#3ee06a`, blocked amber `#ffb627`, done blue `#5b9dff`, idle `#8a9aad`. ANSI: green `#3ee06a`, yellow `#ffc233`, blue `#4f8dff`, magenta `#e46cff`, cyan `#2fd0ff`, red `#ff5a52`, all with brighter pairs.
- **Fonts**: every panel in MS 33558 (`MilSpec33558.ttf`, family `MS 33558`, MIL-SPEC 33558 dial lettering): capitals only (lowercase maps to capitals), digits, `/`; `1` is drawn as a bar. Terminals in Martian Mono 13 px, standard width, `font_weight` 400 (Regular) and `font_weight_bold` 500 (Medium). Static files `MartianMono-Std{Lt,Rg,Md,Bd}.ttf`; its own box set has no rounded corners, Herdr draws box glyphs itself. Both from `mods/cockpit/fonts/`.

## How it behaves

| Agent status | Shown as |
| --- | --- |
| working | `● IN FLT` green. Lights `AP ENGD`. |
| blocked > `warn_after_minutes` (default 2) | Squawks 7700: `SQK 7700` red flashing on its row, red procedure, MASTER WARN lit and flashing, memo `▲ WARNING tN SQK 7700 · HOLDING mm:ss · RESPOND NOW` in red with a red `CLEARANCE ▸`. |
| blocked | `▲ HOLD` amber, glyph pulsing (0.9 s), sorted first. Lights MASTER CAUT. The memo strip turns amber: pulsing `▲ CAUTION` tag, `tN HOLDING · REQUESTS CLEARANCE — title @ space / tab`, up to four more `▲ tN` buttons, `CLEARANCE ▸`. |
| done | `◆ LANDED` blue; Herdr turns it idle once you look. |
| idle | `○ PARKD`, dim edge. |
| working → done/idle | For 8 s the memo shows `◆ LANDED  tN TOUCHDOWN — title @ space / tab`. |
| nothing pending | `● ALL SYSTEMS NORMAL · N IN FLIGHT` in green, and `POS space / tab` in cyan at the right. |

- Click MASTER CAUT, a holding memo, `CLEARANCE ▸` or an ECAM row to focus that agent (`agent.focus`). `agent.next` / `agent.prev` follow the ECAM order.
- Click a waypoint name to show the space, a tab chip to show that tab, `+` for a new tab, `+WPT` for a new space. Click a pane header to focus the pane.
- Ahead/behind: `git rev-list --left-right --count HEAD...@{upstream}` and `git rev-parse --abbrev-ref --symbolic-full-name @{upstream}` via `exec` with `cwd` = the agent pane's (ECAM) or the space's first terminal's (F-PLN) live folder and `on` = its space's machine. Read when a place first shows, everywhere once any pane goes idle (an agent leaves `working`, or a shell command such as `git commit` / `git push` ends), and every 60 s while the window is active; one place at a time, 10 s timeout. No fetch: counts are against the last fetched upstream.
- Time in phase starts at the newest of the terminal's `status_ms` and the tab's `working_since` / `changed_at`, then counts locally.
- `mods/cockpit/config.json` holds `warn_after_minutes` (default 2, decimals allowed) and `fuel_imbal_commits` (default 3); a missing, invalid or ≤ 0 value falls back to its default. The glareshield, ECAM and memo read it at start and again on every change of the mod folder (`readTextFile` + `watchFolder`), so edits apply live.
- Transponder codes: four octal digits from a hash of the address, first digit 1-6 so no agent ever shows an emergency code by chance.
- The clock, ECAM and memo redraw once a second while the window is visible, focused or not (a cockpit on a second screen still turns 7700). Motion is native (`.loop("opacity")`) and stops when the window is hidden.

## Built from

- `layouts/cockpit.json`: column of `ck-glareshield` and row `ck-deck` = column `ck-side` (`ck-fpln`, `ck-ecam`, weight 1 each, then row `ck-lower` of `ck-tcas` and `ck-datalink`) + column `ck-main` (`ck-live` tab block with mod pane header, `ck-memo`).
- `mods/cockpit/main.js`: one mod, roles `glareshield`, `fpln`, `ecam`, `memo`, `pane`, `tcas`, `datalink`. Uses `exec` (git, read-only), `appHome`, `readTextFile`, `watchFolder` (config.json), `agents`, `terminals`, `spaces`, `panes`, `props`, `theme`, `window`, `setAgentOrder`, and commands `agent.focus`, `space.select`, `space.new`, `tab.select`, `tab.new`, `pane.focus`, `app.palette`, `window.minimize|maximize|close`.
- Art: `tcas-scope.svg`, `tcas-sweep.svg`, `tcas-own.svg`, `tfc-{other,prox,ta,ra}.svg` (all tinted), `leader.svg` (tinted dotted leader), `adi.svg` (multicolor, `image()`), `preview.svg`.

## Watch out

- Phase colors come from the theme (`working`, `blocked`, `done`, `idle`), so another theme picked on this layout recolors them.
- Master caution is steady, as on aircraft; only the HOLD glyph and the memo tag pulse.
- MS 33558 has no `:` `-` `.` `·` `_` nor symbols (`▲ ● ◆ ○ ⎇`): those fall back to a system font. It has a single Regular face: every panel text is weight 400, never bold (synthetic bold thickens the thin dial strokes). It is postcardware, not open: check before redistributing.
- `herdr-app check` warns about a stranded timer after its reload; harmless.

## Done when

- Every JSON parses; `herdr-app check mods/cockpit` passes; `herdr-app status` shows no errors.
- With a working, a blocked, a done and an idle agent, the FMA counts match, AP is engaged, MASTER CAUT is lit, the memo names the holding agent and `CLEARANCE ▸` focuses it.
- When a working agent finishes, LANDED shows for about 8 s, then ALL SYSTEMS NORMAL.
- Tab chips and `+` work from the flight plan.
