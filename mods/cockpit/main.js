// Cockpit: a glass-cockpit flight deck for Herdr.
// Roles (props.role): glareshield (top bar), fpln (spaces and tabs as a flight plan),
// ecam (agent list), memo (bottom strip), pane (pane header).
import { View, div, image, svg } from "gpui-kit";
import { h_flex, v_flex } from "gpui-base";
import { agents, terminals, spaces, panes, props, run, theme, window as appWindow, setAgentOrder, exec, hc, appHome, readTextFile, watchFolder, openOverlay, closeOverlay } from "herdr";

const ASSET = "mods/cockpit/";
// Panels: MS33558 (MIL-SPEC 33558 dial lettering, Studio Di Lena, CC BY-ND 4.0). Terminals use Martian Mono (layout font).
const UI = "MS33558", MONO = UI;
const RULE = "#3a4b5e";            // FMA column separators
const LANDED_MS = 8000;
const SYNC_MS = 60000;             // ahead/behind re-read this often while the window is in front
// Settings people can change in mods/cockpit/config.json, re-read live when the file changes.
const CONFIG_DIR = "mods/cockpit", CONFIG_FILE = `${CONFIG_DIR}/config.json`;
const DEFAULT_WARN_MIN = 2;        // holding longer than this squawks 7700 and lights MASTER WARN
const DEFAULT_IMBAL = 3;           // this many unpushed commits shows FUEL IMBAL
const DEFAULT_STALE_H = 2;         // landed or parked longer than this shows OVERDUE on its ECAM row
const WARN = "#ff4b42";            // master warning red
// Agent status as flight phase.
const STATUS = {
  blocked: { word: "HOLD", long: "HOLDING", glyph: "▲" },
  working: { word: "IN FLT", long: "IN FLIGHT", glyph: "●" },
  done: { word: "LANDED", long: "LANDED", glyph: "◆" },
  idle: { word: "PARKD", long: "PARKED", glyph: "○" },
};

const win = () => appWindow() ?? { active: false, visible: false };
// Redraw and animate while the window is on screen, focused or not (a cockpit on a second monitor).
const live = () => win().visible === true;
const tone = status => theme()[status] ?? theme().dim;
const pad2 = n => String(n).padStart(2, "0");
const focusAgent = a => run("agent.focus", { terminal: a.address });

function t(value, { size = 12, color, font = UI } = {}) {
  const el = div().text_size(size).font_family(font).text_color(color ?? theme().foreground).child(String(value));
  return el.font_weight(400);   // thin dial lettering: never bold
}
const word = (status, size = 11) => t(STATUS[status].word, { size, font: MONO, color: tone(status) }).flex_none();
function glyph(a, size = 11) {
  const el = t(STATUS[a.status].glyph, { size, font: MONO, color: tone(a.status) }).w(12).flex_none();
  if (a.status === "blocked" && live()) el.id(`glyph-${a.address}`).loop("opacity", { from: 0.3, to: 1, period: 900 });
  return el;
}
// A cockpit push-button: outlined, cyan on hover, filled when lit.
function button(id, label, click, { lit = false, color, tip } = {}) {
  const c = theme(), on = color ?? c.accent;
  const el = div().id(id).h(24).px(9).flex_none().flex().items_center()
    .border(1).border_color(lit ? on : c.input)
    .when(lit, x => x.bg(on))
    .text_size(12).font_family(MONO).font_weight(400)
    .text_color(lit ? c.accent_foreground : c.accent)
    .cursor_pointer().hover(s => s.border_color(on))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); click(cx); })
    .child(label);
  return tip ? el.tooltip(tip) : el;
}
// A tab's label: its own name when someone named it, else what runs in it: an agent or program
// by name (CLAUDE CODE), a plain shell by its machine (WSL). Live: it follows what starts and ends.
function tabLabel(space, tab, ps) {
  if (tab.named) return tab.name;
  const inTab = ps.filter(x => x.tab === tab.id && x.terminal);
  const pick = inTab.find(x => x.program?.agent || x.status) ?? inTab.find(x => !x.program?.shell) ?? inTab[0];
  if (!pick) return tab.name;
  if (pick.program?.shell) return space.machine ?? pick.program?.name ?? "SHELL";
  return pick.program?.name || pick.title || tab.name;
}
// Small push-button for the pane header: outlined, filled when lit.
function hbtn(id, label, click, { lit = false, color, tip } = {}) {
  const c = theme(), on = color ?? c.accent;
  const el = div().id(id).h(18).px(6).flex_none().flex().items_center()
    .border(1).border_color(lit ? on : c.input).when(lit, x => x.bg(on))
    .text_size(11).font_family(MONO).font_weight(400).text_color(lit ? c.accent_foreground : on)
    .cursor_pointer().hover(st => st.border_color(on))
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); click(cx); })
    .child(label);
  return tip ? el.tooltip(tip) : el;
}
const ARM_MS = 3000;
// Cockpit alerts (confirmations, notifications): square, opaque, a 1 px border in the level's color.
const VIEW = { w: 0 };             // window width, measured by the glareshield (spans the window)
const ALERT_W = 380, ALERT_H = 70, TOAST_MS = 6000;
const levelColor = level => ({ error: WARN, warning: theme().blocked, success: theme().done })[level] ?? theme().accent;               // a destructive button waits this long for its second click
// Panel title, MCDU style: white title, optional cyan prompt on the right.
function header(title, sub, right) {
  const c = theme();
  return h_flex().h(30).px(10).gap(8).items_center().flex_none().border_b(1).border_color(c.border)
    .child(t(title, { size: 13, font: MONO }))
    .when(Boolean(sub), el => el.child(t(sub, { size: 11, font: MONO, color: c.dim })))
    .child(div().flex_1())
    .when(Boolean(right), el => el.child(right));
}
function tabChip(space, tab, idPrefix, size = 20) {
  const c = theme(), on = space.active && tab.active;
  const edge = on ? c.accent : tab.status ? tone(tab.status) : c.input;
  return div().id(`${idPrefix}-${tab.id}`).h(size).min_w(size + 2).px(6).flex_none().flex().items_center().justify_center()
    .border(1).border_color(edge).when(on, el => el.bg(c.accent))
    .text_size(12).font_family(MONO).font_weight(400)
    .text_color(on ? c.accent_foreground : tab.settled ? c.dim : c.accent)
    .cursor_pointer().hover(st => st.border_color(c.accent))
    .tooltip(`${space.name} / ${tabLabel(space, tab, panes())}${tab.status ? ` · ${STATUS[tab.status].long}` : ""}${tab.settled ? " · settled" : ""}`)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); })
    .child(tab.name);
}
function newTabChip(space, idPrefix, size = 20) {
  const c = theme();
  return div().id(`${idPrefix}-new-${space.id}`).h(size).w(size + 2).flex_none().flex().items_center().justify_center()
    .border(1).border_color(c.border).text_size(12).font_family(MONO).text_color(c.dim)
    .cursor_pointer().hover(st => st.border_color(c.accent).text_color(c.accent)).tooltip(`New tab in ${space.name}`)
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((_e, cx) => { cx.stop_propagation(); run("tab.new", { space: space.id }); })
    .child("+");
}

function clockSince(ms, now) {
  if (!Number.isFinite(ms) || ms <= 0 || ms > now) return "--:--";
  const s = Math.floor((now - ms) / 1000);
  if (s >= 100 * 3600) return `${Math.floor(s / 86400)}d`;
  const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60;
  return h ? `${h}:${pad2(m)}:${pad2(s % 60)}` : `${pad2(m)}:${pad2(s % 60)}`;
}
// Where an agent's git lives: its space's machine and its pane's live folder.
function placeOf(a, ps, sp) {
  const cwd = ps.find(p => p.pane === a.pane)?.cwd;
  return cwd ? JSON.stringify([sp.find(s => s.id === a.space)?.machine ?? null, cwd]) : null;
}
// Where a space's git lives: its first terminal's live folder, else where it was made.
function spacePlace(s, ps) {
  const tabs = new Set(s.tabs.map(x => x.id));
  const cwd = ps.find(p => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
  return cwd ? JSON.stringify([s.machine ?? null, cwd]) : null;
}
// Commits ahead/behind the upstream: ↑ cyan (to push), ↓ amber (to pull), dim when even.
function syncCell(info) {
  const c = theme();
  if (info?.none) return t("NO UPSTR", { size: 11, font: MONO, color: c.dim }).flex_none().tooltip("No upstream branch");
  const n = (arrow, v, color) => t(`${arrow}${v}`, { size: 12, font: MONO, color: v ? color : c.dim }).flex_none();
  return h_flex().id("sync").gap(5).flex_none().items_center()
    .tooltip(`${info.ahead} commit(s) ahead, ${info.behind} behind ${info.upstream}`)
    .child(n("↑", info.ahead, c.accent)).child(n("↓", info.behind, c.blocked));
}
// Settings from config.json; each missing, unreadable or non-positive value takes its default.
function readConfig(text) {
  let data = {};
  try { data = JSON.parse(text ?? "{}") ?? {}; } catch (_) { /* invalid JSON: all defaults */ }
  const positive = (v, d) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : d; };
  return {
    warnMs: positive(data.warn_after_minutes, DEFAULT_WARN_MIN) * 60000,
    imbal: Math.ceil(positive(data.fuel_imbal_commits, DEFAULT_IMBAL)),
    staleMs: positive(data.stale_after_hours, DEFAULT_STALE_H) * 3600000,
  };
}
const minutes = ms => `${+(ms / 60000).toFixed(2)} min`;
// ECAM caution under an agent landed or parked past stale_after_hours, amber like FUEL IMBAL:
// steady, no memo, no toast; it goes away when the agent changes phase.
function overdue(a, ms) {
  const c = theme(), h = Math.floor(ms / 3600000), span = h ? `${h}H` : `${Math.floor(ms / 60000)}MIN`;
  return h_flex().id(`overdue-${a.address}`).pl(19).gap(8).items_center()
    .tooltip(`${a.status === "done" ? "Landed" : "Parked"} for ${h ? `${h} h` : `${Math.floor(ms / 60000)} min`}: answer it, or close the tab if the task is done`)
    .child(t(`OVERDUE ${span} · REPLY OR CLOSE`, { size: 11, font: MONO, color: c.blocked }).flex_none());
}
const utcHM = ms => { const d = new Date(ms); return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}Z`; };
// Hash of an address, for stable per-agent placement.
function hash(address) {
  let h = 2166136261;
  for (const ch of String(address)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}
// TCAS symbology per phase: hollow diamond other traffic, filled diamond proximate,
// amber circle traffic advisory (holding), red square resolution advisory (7700).
const TFC = {
  idle: { svg: "tfc-other.svg", range: 0.86 },
  done: { svg: "tfc-prox.svg", range: 0.7 },
  working: { svg: "tfc-prox.svg", range: 0.54 },
  blocked: { svg: "tfc-ta.svg", range: 0.34 },
};
const DLK_KEY = "cockpit.datalink", DLK_MAX = 40;
const ENGINE_MS = 5000;            // agent screens read this often for the engine gauge
const FUEL_LO = 15;                // % of context left under which FUEL LO shows
// Screen text arrives with escape sequences; strip them before reading lines.
function stripEscapes(value) {
  return String(value ?? "")
    .replace(/\x1b\][\s\S]*?(?:\x07|\x1b\\|$)/g, "")
    .replace(/\x1b[P^_X][\s\S]*?(?:\x1b\\|$)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[ -/]*[@-~]/g, "")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "");
}
// Model and context use from a status line such as "Opus 5.5 42% context" (the jq one-liner in
// the README) or "Opus 5.5 · 42% context"; null when the screen shows none.
const CTX_RE = /(?:^|[^\d.])(\d{1,3}(?:\.\d+)?)% (?:context|used)\b/i;
const MODEL_RE = /\b(?:Opus|Sonnet|Haiku|Fable)(?:\s+\d+(?:\.\d+)?(?![\d.%]))?/i;   // a version is never a "42%"
// Agents whose screen tells model and context: Claude Code (with a status line) and OpenCode.
const engineApp = a => a.app === "claude-code" || a.program?.key === "claude" ? "claude"
  : a.app === "opencode" || a.program?.key === "opencode" ? "opencode" : null;
// OpenCode shows context as "12.3K (9%)" by the prompt, and the model on the prompt line
// "Build · LM Code (DeepSeek V4.1 Flash) LM Core (LiteLLM)": no setup needed.
const OC_CTX_RE = /\d[\d.,]*\s*[KkMm]?\s*\((\d{1,3})%\)/;
const OC_MODEL_RE = /\b[A-Z][A-Za-z-]* · (.+?)\s*$/;
function readEngine(screen, app) {
  const lines = stripEscapes(screen).split(/\r?\n|\r/).map(l => l.replace(/[┃│╹▀]/g, " ").trim()).reverse();
  const pct = m => Math.min(100, Math.round(Number(m[1])));
  if (app === "opencode") {
    const ctxLine = lines.find(l => OC_CTX_RE.test(l) || CTX_RE.test(l));
    const modelLine = lines.find(l => OC_MODEL_RE.test(l));
    if (!ctxLine && !modelLine) return null;
    // The model part names a model then a provider; a model's own name sits in its first parentheses.
    const part = modelLine?.match(OC_MODEL_RE)[1] ?? "";
    const name = part.match(/\(([^()]+)\)/)?.[1] ?? part.split(/\s+/).slice(0, 3).join(" ");
    const ctx = ctxLine?.match(OC_CTX_RE) ?? ctxLine?.match(CTX_RE);
    return { ctx: ctx ? pct(ctx) : null, model: name ? name.toUpperCase() : "OPENCODE" };
  }
  const line = lines.find(l => CTX_RE.test(l));
  if (!line) return null;
  const ctx = line.match(CTX_RE), model = line.match(MODEL_RE);
  return { ctx: pct(ctx), model: model ? model[0].toUpperCase() : null };
}
// Datalink entry colors are theme names (or "warn"), resolved at render so theme changes follow.
const dlkColor = name => name === "warn" ? WARN : theme()[name] ?? theme().foreground;
// A stable transponder code per agent: four octal digits, never an emergency code (first digit 1-6).
function squawk(address) {
  let h = 2166136261;
  for (const ch of String(address)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return `${1 + (h % 6)}${(h >>> 3) & 7}${(h >>> 6) & 7}${(h >>> 9) & 7}`;
}
// ECAM procedure line: cyan action, dotted leader, value; clickable when `click` is given.
function action(id, left, right, color, click) {
  const c = theme();
  return h_flex().id(id).gap(4).items_center().pl(16)
    .when(Boolean(click), el => el.cursor_pointer().hover(s => s.bg(c.hover)).on_click(() => click()))
    .child(t(`-${left}`, { size: 12, font: MONO, color }).flex_none())
    .child(div().flex_1().min_w(0).h(2).mt(4).relative().overflow_hidden()    // dotted leader
      .child(svg(ASSET + "leader.svg").absolute().left(0).top(0).w(800).h(2).text_color(color)))
    .child(t(right, { size: 12, font: MONO, color }).flex_none());
}
// Holding agents first, then the app's own space/tab/pane order.
function traffic() {
  return agents().filter(a => STATUS[a.status]).map((a, i) => ({ a, i }))
    .sort((x, y) => (x.a.status === "blocked" ? 0 : 1) - (y.a.status === "blocked" ? 0 : 1) || x.i - y.i)
    .map(x => x.a);
}

export default class Cockpit extends View {
  init(_props, cx) {
    // Herdr opens the layout's toast mod with { title, body, level, action, overlay } and no role.
    const p0 = props() ?? {};
    this.role = p0.role ?? (p0.overlay && ("title" in p0 || "body" in p0) ? "toast" : "ecam");
    if (this.role === "toast") this.reopenToast(p0);
    if (this.role === "alert") cx.timer.after(Number(p0.note?.timeout) || TOAST_MS, () => closeOverlay(p0.overlay));
    this.since = new Map();   // address -> { status, at }: when the current phase began
    this.prev = null;         // address -> status, to spot landings
    this.landing = null;
    this.sync = new Map();    // place -> { ahead, behind, upstream } | { none } | null (not a repo)
    this.checked = new Map(); // place -> ms of the last git read
    this.busy = new Map();    // pane -> an agent working or a command running, to re-read git when it ends
    this.syncing = false;
    this.warnMs = DEFAULT_WARN_MIN * 60000;
    this.imbal = DEFAULT_IMBAL;
    this.staleMs = DEFAULT_STALE_H * 3600000;
    this.closed = false;
    this.armed = null;          // pane header: when its close button was armed
    if (["glareshield", "ecam", "memo", "tcas", "datalink", "fpln"].includes(this.role)) this.watchConfig(cx);
    if (this.role === "tcas" || this.role === "datalink") {
      // Re-check once a second while someone holds, so 7700 shows when it starts.
      cx.timer.every(1000, cx => { if (live() && agents().some(a => a.status === "blocked")) cx.notify(); });
    }
    if (this.role === "datalink") {
      this.log = [];
      try { this.log = JSON.parse(localStorage.getItem(DLK_KEY) ?? "[]"); } catch (_) { this.log = []; }
      this.prevTfc = null;
      this.prevEm = new Set();
    }
    if (this.role === "glareshield") {
      cx.timer.every(1000, cx => { if (live()) cx.notify(); });
    }
    if (this.role === "ecam") {
      this.engines = new Map();   // address -> { model, ctx } from its status line, memory only
      this.engineSeen = new Map(); // address -> status at its last read
      this.reading = false;
      cx.timer.every(1000, cx => { if (live()) { this.refreshSync(cx); cx.notify(); } });
      cx.timer.every(ENGINE_MS, cx => this.readEngines(cx));
      this.refreshSync(cx);
      this.readEngines(cx);
    }
    if (this.role === "fpln") {
      cx.timer.every(1000, cx => { if (live()) this.refreshSync(cx); });
      this.refreshSync(cx);
    }
    if (this.role === "memo") {
      cx.timer.every(1000, cx => {
        if (this.landing && Date.now() - this.landing.at > LANDED_MS) { this.landing = null; cx.notify(); }
        else if (live() && agents().some(a => a.status === "blocked")) cx.notify();   // 7700 after warnMs
      });
    }
  }

  close() { this.closed = true; this.watch?.cancel(); }

  // Herdr frames its toast overlay (rounded, shadowed): close it at once and show the notification
  // again as a frameless window under the glareshield, right side, drawn as a cockpit alert.
  reopenToast(p) {
    const note = { title: p.title, body: p.body, level: p.level, icon: p.icon, action: p.action, timeout: p.timeout };
    const at = VIEW.w > ALERT_W + 24 ? { x: VIEW.w - ALERT_W - 12, y: 58 } : undefined;
    try {
      openOverlay({ mod: "cockpit", props: { role: "alert", note }, kind: "window", frame: "none", width: ALERT_W, height: ALERT_H, at });
    } finally {
      if (p.overlay) closeOverlay(p.overlay);
    }
  }

  // A notification as a cockpit alert: level-colored border and edge, title, body; click runs its action.
  alert() {
    const c = theme(), p = props() ?? {}, n = p.note ?? {}, col = levelColor(n.level);
    return h_flex().id("ck-alert").size_full().bg(c.canvas).border(1).border_color(col).cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => { if (n.action?.name) run(n.action.name, n.action.args ?? {}); closeOverlay(p.overlay); })
      .child(div().w(4).h_full().flex_none().bg(col))
      .child(v_flex().flex_1().min_w(0).px(12).gap(3).justify_center()
        .child(t(String(n.title ?? "").split("\n", 1)[0], { size: 13, font: MONO, color: col }).truncate())
        .when(Boolean(n.body), el => el.child(t(String(n.body).split("\n", 1)[0], { size: 11, color: c.foreground }).truncate())));
  }

  // Close-space confirmation as an ECAM caution: underlined title, what ends, two push-buttons.
  confirmClose() {
    const c = theme(), p = props() ?? {}, s = spaces().find(x => x.id === p.space);
    const done = () => closeOverlay(p.overlay);
    if (!s) return div().size_full().bg(c.canvas);
    const tabs = new Set(s.tabs.map(x => x.id));
    const crew = agents().filter(a => tabs.has(a.tab));
    const busy = crew.filter(a => a.status === "working" || a.status === "blocked").length;
    return v_flex().id("ck-confirm").size_full().bg(c.canvas).border(1).border_color(WARN).p(16).gap(10)
      .child(h_flex().gap(8).items_center()
        .child(t("▲", { size: 13, font: MONO, color: WARN }))
        .child(t(`CLOSE ${s.name.toUpperCase()}`, { size: 14, font: MONO, color: WARN }).border_b(1).border_color(WARN).min_w(0).truncate()))
      .child(t(`${pad2(s.tabs.length)} TAB · ${pad2(crew.length)} AGENT · ALL TERMINALS END`, { size: 12, font: MONO, color: c.foreground }))
      .when(busy > 0, el => el.child(t(`${pad2(busy)} AGENT IN FLIGHT OR HOLDING`, { size: 12, font: MONO, color: c.blocked })))
      .child(div().flex_1())
      .child(h_flex().gap(8).justify_end()
        .child(button("confirm-cancel", "CANCEL", done, { tip: "Keep the space (Esc)" }))
        .child(button("confirm-close", "CLOSE ▸", () => { run("space.close", { id: s.id, confirmed: true }); done(); },
          { lit: true, color: WARN, tip: "Close the space and end its terminals" })));
  }

  // Reads Claude Code agents' screens, one at a time, while the window is visible: only those
  // working, never read, or whose status changed since (a parked agent's status line is still).
  // A screen without a status line (a permission prompt hides it) keeps the last reading.
  readEngines(cx) {
    if (this.reading || this.closed || !live()) return;
    const claude = agents().filter(a => engineApp(a));
    const present = new Set(claude.map(a => a.address));
    for (const m of [this.engines, this.engineSeen]) for (const k of [...m.keys()]) if (!present.has(k)) m.delete(k);
    const list = claude.filter(a => a.status === "working" || this.engineSeen.get(a.address) !== a.status);
    for (const a of list) this.engineSeen.set(a.address, a.status);
    if (!list.length) return;
    this.reading = true;
    cx.spawn(async cx => {
      try {
        for (const a of list) {
          if (this.closed || !live()) break;
          try {
            const reply = await hc(["read", a.address, "--lines", "24"]);
            const eng = reply.code === 0 ? readEngine(reply.stdout, engineApp(a)) : null;
            if (eng) this.engines.set(a.address, eng);
          } catch (_) { /* keep the last reading */ }
        }
      } finally {
        this.reading = false;
        if (!this.closed) cx.notify();
      }
    });
  }

  // Engine line under an agent: N1-style gauge of context used, model as engine type,
  // digital readout, and FUEL as context left (FUEL LO in amber under FUEL_LO %).
  engineLine(a) {
    const c = theme(), eng = this.engines?.get(a.address);
    if (!eng) return null;
    const ctx = eng.ctx, step = ctx == null ? null : Math.round(ctx / 5) * 5;
    const fuel = ctx == null ? null : 100 - ctx, low = fuel != null && fuel < FUEL_LO;
    const readout = ctx == null ? c.dim : ctx >= 85 ? WARN : c.working;
    return h_flex().id(`eng-${a.address}`).pl(19).gap(6).items_center()
      .tooltip(ctx == null ? `${eng.model ?? "Model"}: context not reported yet`
        : `${eng.model ?? "Model"}: ${ctx}% of context used, ${fuel}% left`)
      .child(image(ASSET + (step == null ? "n1/n1-none.svg" : `n1/n1-${String(step).padStart(3, "0")}.svg`)).w(26).h(21).flex_none())
      .child(t(ctx == null ? "--" : `${ctx}%`, { size: 12, font: MONO, color: readout }).flex_none())
      .child(t(eng.model ?? "ENG", { size: 11, font: MONO, color: c.muted }).flex_1().min_w(0).truncate())
      .child(t(low ? "FUEL LO" : "FUEL", { size: 11, font: MONO, color: low ? c.blocked : c.dim }).flex_none())
      .child(t(fuel == null ? "--" : `${fuel}%`, { size: 12, font: MONO, color: low ? c.blocked : fuel == null ? c.dim : c.foreground }).flex_none());
  }

  // Reads config.json now and again each time its folder changes.
  watchConfig(cx) {
    cx.spawn(async cx => {
      while (!this.closed) {
        try { Object.assign(this, readConfig(await readTextFile(`${appHome()}/${CONFIG_FILE}`))); } catch (_) { /* keep the last values */ }
        cx.notify();
        this.watch = watchFolder(`${appHome()}/${CONFIG_DIR}`);
        await this.watch;
      }
    });
  }

  // Reads ahead/behind for places that are new, everywhere once an agent's turn or a
  // shell command ends (a commit, a push, a pull), and when older than SYNC_MS.
  // ECAM reads its agents' folders, F-PLN its spaces'. One place at a time.
  refreshSync(cx) {
    if (this.syncing) return;
    const now = Date.now(), ps = panes(), sp = spaces(), due = new Set();
    let ended = false;
    for (const p of ps) {
      if (!p.terminal) continue;
      const busy = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy.get(p.pane) && !busy) ended = true;
      this.busy.set(p.pane, busy);
    }
    const keep = new Set((this.role === "fpln" ? sp.map(s => spacePlace(s, ps)) : agents().map(a => placeOf(a, ps, sp))).filter(Boolean));
    for (const key of keep) {
      if (!this.checked.has(key) || ended || (live() && now - this.checked.get(key) > SYNC_MS)) due.add(key);
    }
    for (const k of [...this.sync.keys()]) if (!keep.has(k)) { this.sync.delete(k); this.checked.delete(k); }
    if (!due.size) return;
    this.syncing = true;
    cx.spawn(async cx => {
      try {
        for (const key of due) await this.readSync(key);
      } finally {
        this.syncing = false;
        cx.notify();
      }
    });
  }

  async readSync(key) {
    const [on, cwd] = JSON.parse(key);
    this.checked.set(key, Date.now());
    try {
      const opts = { cwd, on, timeout: 10000 };
      const [counts, up, status] = await Promise.all([
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], opts),
        exec("git", ["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{upstream}"], opts),
        // Tracked files changed and not committed (CABIN); untracked files are left out.
        exec("git", ["status", "--porcelain", "--untracked-files=no"], opts),
      ]);
      const dirty = status.code === 0 ? status.stdout.split("\n").filter(Boolean).length : 0;
      if (counts.code === 0) {
        const [ahead, behind] = counts.stdout.trim().split(/\s+/).map(Number);
        this.sync.set(key, { ahead, behind, dirty, upstream: up.code === 0 ? up.stdout.trim() : "upstream" });
      } else if (/not a git repository/i.test(counts.stderr)) this.sync.set(key, null);
      else if (/upstream/i.test(counts.stderr)) this.sync.set(key, { none: true, dirty });
      // Anything else: keep what was shown, try again later.
    } catch (_) { /* machine away or git missing: keep what was shown */ }
  }

  phaseStart(a, now, raw) {
    const prev = this.since.get(a.address);
    if (prev && prev.status === a.status) return prev.at;
    let at = now;
    if (!prev) {
      const tab = spaces().find(s => s.id === a.space)?.tabs.find(x => x.id === a.tab);
      const ok = v => Number.isFinite(v) && v > 0 && v <= now;
      const clocks = [raw.get(a.address)?.status_ms, a.status === "working" ? tab?.working_since : tab?.changed_at].filter(ok);
      if (clocks.length) at = Math.max(...clocks);
    }
    this.since.set(a.address, { status: a.status, at });
    return at;
  }

  // Holding agents with how long they have held and whether they squawk 7700.
  holding(now) {
    const raw = new Map(terminals().map(x => [x.address, x]));
    return traffic().filter(a => a.status === "blocked").map(a => {
      const at = this.phaseStart(a, now, raw);
      return { a, at, emergency: now - at > this.warnMs };
    }).sort((x, y) => Number(y.emergency) - Number(x.emergency));
  }
  code(a, now, raw) {
    return a.status === "blocked" && now - this.phaseStart(a, now, raw) > this.warnMs ? "7700" : squawk(a.address);
  }

  // Attitude indicator. Still when no agent works; with the autopilot engaged the horizon
  // pitches and sways gently behind a round mask (loops can't rotate: a sideways sway of the
  // banked horizon reads as roll), the aircraft symbol fixed on top.
  emblem(engaged) {
    if (!engaged || !live()) return image(ASSET + "adi.svg").size(38).flex_none();
    const c = theme();
    return div().id("adi").relative().size(38).flex_none().overflow_hidden()
      .child(div().id("adi-sway").absolute().top(0).left(-9.5).size(57).loop("left", { from: -11.5, to: -7.5, period: 5300 })
        .child(image(ASSET + "adi-ball.svg").id("adi-pitch").absolute().left(0).top(-9.5).size(57)
          .loop("top", { from: -12, to: -7, period: 3700 })))
      .child(svg(ASSET + "adi-mask.svg").absolute().left(0).top(0).size(38).text_color(c.chrome))
      .child(svg(ASSET + "adi-symbol.svg").absolute().left(0).top(0).size(38).text_color("#ffe600"));
  }

  // Top bar: identity, flight-mode columns, annunciators, clock, window buttons.
  glareshield() {
    const c = theme(), list = agents(), now = new Date();
    const count = s => list.filter(a => a.status === s).length;
    const holds = count("blocked"), flying = count("working");
    const fma = (label, value, color) => v_flex().px(12).flex_none().border_r(1).border_color(RULE)
      .child(t(label, { size: 11, font: MONO, color: c.dim }))
      .child(t(pad2(value), { size: 18, font: MONO, color: value ? color : c.dim }).line_height("20px"));
    const ap = div().id("ck-ap").h(28).px(8).flex_none().flex().items_center()
      .border(1).border_color(flying ? c.working : c.border).when(flying > 0, el => el.bg(c.working))
      .tooltip(flying ? `${flying} agent(s) working` : "No agent working")
      .child(t(flying ? "AP ENGD" : "AP OFF", { size: 13, font: MONO, color: flying ? c.accent_foreground : c.dim }));
    const first = traffic().find(a => a.status === "blocked");
    const caution = v_flex().id("ck-master-caution").h(36).w(74).flex_none().items_center().justify_center()
      .border(1).border_color(holds ? c.blocked : "#4a3a16").bg(holds ? c.blocked : "#120e05")
      .tooltip(holds ? `${holds} agent(s) holding: click to answer the first` : "Master caution: no agent holding")
      .when(Boolean(first), el => el.cursor_pointer()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); focusAgent(first); }))
      .child(t("MASTER", { size: 10, font: MONO, color: holds ? c.accent_foreground : "#6b5520" }).line_height("12px"))
      .child(t("CAUT", { size: 14, font: MONO, color: holds ? c.accent_foreground : "#6b5520" }).line_height("16px"));
    const emerg = this.holding(now.getTime()).find(h => h.emergency);
    const warning = v_flex().id("ck-master-warn").h(36).w(74).flex_none().items_center().justify_center()
      .border(1).border_color(emerg ? WARN : "#4a1a18").bg(emerg ? WARN : "#140606")
      .tooltip(emerg ? `${emerg.a.address} squawks 7700: holding for over ${minutes(this.warnMs)}. Click to answer.` : `Master warning: no agent holding over ${minutes(this.warnMs)}`)
      .when(Boolean(emerg), el => el.cursor_pointer()
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); focusAgent(emerg.a); }))
      .child(t("MASTER", { size: 10, font: MONO, color: emerg ? c.accent_foreground : "#6b2420" }).line_height("12px"))
      .child(t("WARN", { size: 14, font: MONO, color: emerg ? c.accent_foreground : "#6b2420" }).line_height("16px"));
    if (emerg && live()) warning.loop("opacity", { from: 0.35, to: 1, period: 600 });
    const utc = `${pad2(now.getUTCHours())}:${pad2(now.getUTCMinutes())}:${pad2(now.getUTCSeconds())}`;
    const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
    const lcl = `LCL ${pad2(now.getHours())}:${pad2(now.getMinutes())} · ${pad2(now.getDate())} ${months[now.getMonth()]}`;
    return h_flex().id("ck-glareshield").size_full().on_size_change(size => { VIEW.w = size?.width ?? VIEW.w; }).pl(win().platform === "macos" ? 84 : 14).pr(10).gap(14)
      .items_center().bg(c.chrome)
      .child(h_flex().gap(10).items_center().flex_none()
        .child(this.emblem(flying > 0))
        .child(v_flex()
          .child(t("HERDR", { size: 17 }).line_height("19px"))
          .child(t("FLIGHT DECK", { size: 11, font: MONO, color: c.accent }))))
      .child(h_flex().h(34).flex_none().items_center().border_l(1).border_color(RULE)
        .child(fma("IN FLT", flying, c.working))
        .child(fma("HOLD", holds, c.blocked))
        .child(fma("LANDED", count("done"), c.done))
        .child(fma("PARKED", count("idle"), c.foreground))
        .child(fma("WPT", spaces().length, c.accent)))
      .child(ap)
      .child(h_flex().gap(4).flex_none().child(warning).child(caution))
      .child(div().flex_1())
      .child(v_flex().items_end().flex_none()
        .child(h_flex().gap(5).items_end()
          .child(t("UTC", { size: 11, font: MONO, color: c.accent }))
          .child(t(`${utc}Z`, { size: 18, font: MONO }).line_height("20px")))
        .child(t(lcl, { size: 11, font: MONO, color: c.dim })))
      .child(button("ck-cmd", "CMD", () => run("app.palette"), { tip: "Command palette" }))
      .when(win().buttons === true, el => el.children([
        button("ck-min", "—", () => run("window.minimize")),
        button("ck-max", div().w(10).h(9).border(1).border_color(c.accent), () => run("window.maximize")),
        button("ck-close", "✕", () => run("window.close"), { color: "#ff5a52" })]));
  }

  // Git cautions under a waypoint, ECAM style in amber: FUEL IMBAL for unpushed commits,
  // CABIN for tracked files changed and not committed.
  gitCautions(s, git) {
    const c = theme(), imbal = !git.none && git.ahead >= this.imbal;
    return h_flex().id(`wpt-caut-${s.id}`).pl(24).gap(10).items_center()
      .when(imbal, el => el.child(t(`FUEL IMBAL ↑${git.ahead}`, { size: 11, font: MONO, color: c.blocked }).flex_none()
        .tooltip(`${git.ahead} commit(s) not pushed to ${git.upstream} (caution from ${this.imbal})`)))
      .when(git.dirty > 0, el => el.child(t(`CABIN ${git.dirty}`, { size: 11, font: MONO, color: c.blocked }).flex_none()
        .tooltip(`${git.dirty} tracked file(s) changed, not committed`)));
  }

  // Flight plan: one waypoint per space, its tabs as legs.
  fpln() {
    const c = theme(), all = spaces(), ps = panes();
    const rows = all.map((s, i) => {
      const status = s.status && STATUS[s.status] ? s.status : null;
      const sub = `${s.machine ? `${s.machine} ` : ""}${s.branch ? `⎇ ${s.branch}` : ""}`;
      const git = this.sync.get(spacePlace(s, ps));
      return v_flex().id(`wpt-${s.id}`).flex_none().py(3).pl(8).pr(10).gap(2).border_l(3)
        .border_color(s.active ? c.accent : status ? tone(status) : c.canvas)
        .when(s.active, el => el.bg(c.surface))
        .child(h_flex().id(`wpt-head-${s.id}`).gap(8).items_center().cursor_pointer()
          .tooltip(`${s.name}${s.machine ? ` @ ${s.machine}` : ""}${s.folder ? `\n${s.folder}` : ""}${s.branch ? `\n⎇ ${s.branch}` : ""}`)
          .on_click(() => run("space.select", { id: s.id }))
          .child(t(s.active ? "▶" : pad2(i + 1), { size: 11, font: MONO, color: s.active ? c.accent : c.dim }).w(16).flex_none())
          .child(t(s.name.toUpperCase(), { size: 13, font: MONO, color: s.active ? c.foreground : c.working })
            .flex_1().min_w(0).truncate())
          .child(h_flex().gap(3).flex_none().items_center()   // legs beside the phase: one line less per waypoint
            .children([...s.tabs.map(tab => tabChip(s, tab, "leg", 18)), newTabChip(s, "leg", 18)]))
          .when(Boolean(status), el => el.child(word(status, 12)))
          .child(div().id(`wpt-close-${s.id}`).px(3).flex_none().text_size(12).font_family(MONO).text_color(c.dim)
            .cursor_pointer().hover(st => st.text_color(WARN))
            .tooltip(`Close ${s.name} and end its terminals (asks first)`)
            .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
            .on_click((_e, cx) => { cx.stop_propagation();
              openOverlay({ mod: "cockpit", props: { role: "confirm", space: s.id }, kind: "dialog", modal: true, frame: "none", width: 440, height: 160 }); })
            .child("✕")))
        .when(Boolean(sub || git), el => el.child(h_flex().pl(24).gap(8).items_center().min_w(0)
          .child(t(sub, { size: 11, font: MONO, color: c.accent }).flex_1().min_w(0).truncate())
          .when(Boolean(git), x => x.child(syncCell(git)))))
        .when(Boolean(git && (git.dirty || (!git.none && git.ahead >= this.imbal))), el => el.child(this.gitCautions(s, git)));
    });
    return v_flex().id("ck-fpln").size_full().bg(c.canvas).overflow_hidden()
      .child(header("F-PLN", `${pad2(all.length)} WPT`,
        button("ck-new-space", "+WPT", () => run("space.new", {}), { tip: "New space" })))
      .child(v_flex().id("wpt-list").flex_1().min_h(0).overflow_y_scrollbar().py(2).gap(1)
        .children(rows)
        .when(!all.length, el => el.child(t("NO WAYPOINT · +WPT OPENS A SPACE", { size: 10, font: MONO, color: c.dim }).p(12))));
  }

  // ECAM: every agent with its phase and time in phase.
  ecam() {
    const c = theme(), list = traffic(), now = Date.now(), ps = panes(), sp = spaces();
    const raw = new Map(terminals().map(x => [x.address, x]));
    setAgentOrder(list.map(a => a.address));
    const present = new Set(list.map(a => a.address));
    for (const k of [...this.since.keys()]) if (!present.has(k)) this.since.delete(k);
    const rows = list.map(a => {
      const at = this.phaseStart(a, now, raw);
      const stale = (a.status === "done" || a.status === "idle") && now - at >= this.staleMs;
      return { a, at, stale, git: this.sync.get(placeOf(a, ps, sp)), sqk: this.code(a, now, raw) };
    }).map(({ a, at, stale, git, sqk }) => v_flex().id(`acft-${a.address}`).flex_none().py(3).pl(8).pr(10).gap(1)
      .border_l(3).border_color(sqk === "7700" ? WARN : stale ? c.blocked : a.status === "idle" ? c.border : tone(a.status))
      .when(a.status === "blocked", el => el.bg(sqk === "7700" ? "#ff4b4222" : "#ffb6271a"))
      .when(a.focused, el => el.bg(c.selected))
      .hover(st => st.bg(c.hover)).cursor_pointer()
      .tooltip(`${a.address} · ${STATUS[a.status].long} · SQK ${sqk}\n${a.program?.name ?? ""}\n${a.title}\n${a.space_name} / ${a.tab_name}`)
      .on_click(() => focusAgent(a))
      .child(h_flex().gap(7).items_center()
        .child(glyph(a, 12))
        .child(word(a.status, 12).w(64))
        .child(t(a.address, { size: 12, font: MONO, color: a.focused ? c.accent : c.muted }).flex_none())
        .child(this.squawkCell(a, sqk))   // takes the free width, truncates first
        .when(Boolean(git && !git.none), el => el.child(syncCell(git)))   // NO UPSTR stays in F-PLN
        .child(t(clockSince(at, now), { size: 12, font: MONO, color: stale ? c.blocked : c.muted }).flex_none()))
      .child(h_flex().gap(8).items_center().min_w(0).pl(19)
        .child(t(a.title || a.program?.name || a.address, { size: 13 }).flex_1().min_w(0).truncate())
        .child(t(`${a.space_name} / ${a.tab_name}`, { size: 11, font: MONO, color: c.dim }).flex_none().max_w(120).truncate()))
      .when(stale, el => el.child(overdue(a, now - at)))
      .when(Boolean(this.engines?.get(a.address)), el => el.child(this.engineLine(a))));
    const holds = this.holding(now);
    return v_flex().id("ck-ecam").size_full().bg(c.canvas).overflow_hidden()
      .child(header("ECAM", "AGENTS", t(`${pad2(list.length)} ACFT`, { size: 11, font: MONO, color: c.dim })))
      .child(list.length
        ? v_flex().id("acft-list").flex_1().min_h(0).overflow_y_scrollbar().py(2).gap(1)
            .when(holds.length > 0, el => el.child(this.procedures(holds, now)))
            .children(rows)
        : v_flex().flex_1().items_center().justify_center().gap(4)
            .child(t("NO TRAFFIC", { size: 13, font: MONO, color: c.dim }))
            .child(t("Start an agent in any pane.", { size: 11, color: c.dim })));
  }

  // Transponder code: dim, red and flashing when it squawks 7700.
  squawkCell(a, sqk) {
    const c = theme(), em = sqk === "7700";
    const el = t(`SQK ${sqk}`, { size: 11, font: MONO, color: em ? WARN : c.dim }).flex_1().min_w(0).truncate();
    if (em && live()) el.id(`sqk-${a.address}`).loop("opacity", { from: 0.35, to: 1, period: 600 });
    return el;
  }

  // ECAM procedures for holding agents: underlined title, then cyan actions with dotted leaders.
  procedures(holds, now) {
    const c = theme();
    return v_flex().id("ecam-proc").flex_none().mx(6).mb(3).px(8).py(4).gap(3)
      .border(1).border_color(holds.some(h => h.emergency) ? WARN : c.blocked).bg(c.surface)
      .children(holds.map(({ a, at, emergency }) => {
        const col = emergency ? WARN : c.blocked;
        return v_flex().id(`proc-${a.address}`).gap(2)
          .child(h_flex().gap(6).items_center()
            .child(t("▲", { size: 12, font: MONO, color: col }).flex_none())
            .child(t(emergency ? `SQK 7700 ${a.address}` : `HOLD ${a.address}`, { size: 13, font: MONO, color: col })
              .flex_none().border_b(1).border_color(col))
            .child(t(a.title || a.program?.name || "", { size: 11, color: c.dim }).flex_1().min_w(0).truncate()))
          .child(action(`proc-resp-${a.address}`, "RESPOND", "CLEARANCE", c.accent, () => focusAgent(a)))
          .child(action(`proc-time-${a.address}`, "HOLDING", clockSince(at, now), emergency ? WARN : c.foreground));
      }));
  }

  // Spots agents that just finished working, for the LANDED banner.
  watchLandings() {
    const now = new Map(agents().map(a => [a.address, a]));
    if (this.prev) {
      for (const [address, a] of now) {
        if (this.prev.get(address) === "working" && (a.status === "done" || a.status === "idle")) {
          this.landing = { address, title: a.title, where: `${a.space_name} / ${a.tab_name}`, at: Date.now() };
        }
      }
    }
    this.prev = new Map([...now].map(([k, a]) => [k, a.status]));
  }

  // ECAM memo strip: holding agents, a fresh landing, or all normal.
  memo() {
    this.watchLandings();
    const c = theme(), now = Date.now(), held = this.holding(now), holds = held.map(h => h.a);
    const space = spaces().find(s => s.active), tab = space?.tabs.find(x => x.active);
    const pos = h_flex().gap(5).items_center().flex_none().max_w(320)
      .child(t("POS", { size: 11, font: MONO, color: c.dim }))
      .child(t(space && tab ? `${space.name} / ${tab.name}` : "—", { size: 13, font: MONO, color: c.accent }).truncate());
    const tag = (id, label, color) => h_flex().id(id).h_full().px(10).gap(6).items_center().flex_none().bg(color)
      .child(t(label, { size: 13, font: MONO, color: c.accent_foreground }));
    if (holds.length) {
      const first = holds[0], em = held[0].emergency, col = em ? WARN : c.blocked;
      const lead = tag("memo-caut", em ? "▲ WARNING" : "▲ CAUTION", col);
      if (live()) lead.loop("opacity", { from: 0.55, to: 1, period: em ? 600 : 900 });
      return h_flex().id("ck-memo").size_full().pr(10).gap(10).items_center().bg(em ? "#1a0706" : "#151006")
        .child(lead)
        .child(h_flex().id("memo-first").flex_1().min_w(0).gap(8).items_center().cursor_pointer()
          .tooltip(`${first.title}\n${first.space_name} / ${first.tab_name}`)
          .on_click(() => focusAgent(first))
          .child(t(first.address, { size: 13, font: MONO }).flex_none())
          .child(t(em ? `SQK 7700 · HOLDING ${clockSince(held[0].at, now)} · RESPOND NOW` : "HOLDING · REQUESTS CLEARANCE",
            { size: 13, font: MONO, color: col }).flex_none())
          .child(t(`— ${first.title} @ ${first.space_name} / ${first.tab_name}`, { size: 13 }).flex_1().min_w(0).truncate()))
        .when(holds.length > 5, el => el.child(t(`+${holds.length - 5}`, { size: 13, font: MONO, color: c.blocked })))
        .children(holds.slice(1, 5).map(a => button(`memo-${a.address}`, `▲ ${a.address}`, () => focusAgent(a), { color: c.blocked })))
        .child(button("memo-clear", "CLEARANCE ▸", () => focusAgent(first), { lit: true, color: col, tip: "Answer the holding agent" }))
        .child(pos);
    }
    if (this.landing) {
      const l = this.landing;
      return h_flex().id("ck-memo").size_full().pr(10).gap(10).items_center().bg(c.chrome)
        .child(tag("memo-landed", "◆ LANDED", c.done))
        .child(h_flex().id("memo-landing").flex_1().min_w(0).gap(8).items_center().cursor_pointer()
          .on_click(() => focusAgent(l))
          .child(t(l.address, { size: 13, font: MONO }).flex_none())
          .child(t("TOUCHDOWN", { size: 13, font: MONO, color: c.done }).flex_none())
          .child(t(`— ${l.title} @ ${l.where}`, { size: 13 }).flex_1().min_w(0).truncate()))
        .child(pos);
    }
    const flying = agents().filter(a => a.status === "working").length;
    return h_flex().id("ck-memo").size_full().px(12).gap(10).items_center().bg(c.chrome)
      .child(t("●", { size: 11, font: MONO, color: c.working }))
      .child(t("ALL SYSTEMS NORMAL", { size: 13, font: MONO, color: c.working }))
      .when(flying > 0, el => el.child(t(`· ${flying} IN FLIGHT`, { size: 13, font: MONO, color: c.working })))
      .child(div().flex_1()).child(pos);
  }

  // Close this pane: the first click arms the button for ARM_MS, the second closes it.
  closePane(p, cx) {
    if (this.armed && Date.now() - this.armed < ARM_MS) { this.armed = null; run("pane.close", { pane: p.pane }); return; }
    this.armed = Date.now();
    cx.notify();
    cx.timer.after(ARM_MS, cx => { if (this.armed && Date.now() - this.armed >= ARM_MS) { this.armed = null; cx.notify(); } });
  }

  // Pane header: display-unit tag, address, title, branch, the space's tabs (first pane of a tab),
  // SPLIT (a new terminal beside this one), phase, and a two-click close.
  pane() {
    const c = theme(), id = props()?.pane, p = panes().find(x => x.pane === id);
    if (!p) return div().size_full().bg(c.chrome);
    const n = panes().filter(x => x.tab === p.tab).findIndex(x => x.pane === p.pane) + 1;
    const status = p.status && STATUS[p.status] ? p.status : null;
    const space = n === 1 ? spaces().find(sp => sp.tabs.some(x => x.id === p.tab)) : null;
    const armed = Boolean(this.armed && Date.now() - this.armed < ARM_MS);
    // The space's tabs by name, in grey; the shown one white and underlined in cyan; + opens one.
    const ps = panes();
    const tabItem = (tab, on) => div().id(`du-tab-${p.pane}-${tab.id}`).flex_none().h_full().px(4).flex().items_center()
      .when(on, el => el.border_b(2).border_color(c.accent))
      .text_size(13).font_family(MONO).font_weight(400).text_color(on ? c.foreground : tab.settled ? c.dim : c.muted)
      .cursor_pointer().hover(st => st.text_color(c.accent))
      .tooltip(`${space.name} / tab ${tab.index}${tab.status ? ` · ${STATUS[tab.status].long}` : ""}`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => { cx.stop_propagation(); run("space.select", { id: space.id }); run("tab.select", { id: tab.id }); })
      .child(String(tabLabel(space, tab, ps)).toUpperCase());
    const tabs = space && h_flex().h_full().gap(4).items_center().flex_none()
      .children(space.tabs.map(tab => tabItem(tab, tab.id === p.tab)))
      .child(div().id(`du-tab-${p.pane}-new`).flex_none().px(4).text_size(13).font_family(MONO).text_color(c.dim)
        .cursor_pointer().hover(st => st.text_color(c.accent)).tooltip(`New tab in ${space.name}`)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => { cx.stop_propagation(); run("tab.new", { space: space.id }); })
        .child("+"));
    const tail = h_flex().gap(6).items_center().flex_none()
      .child(hbtn(`du-split-${p.pane}`, "SPLIT", () => run("pane.split", { pane: p.pane, direction: "right" }),
        { tip: "Split: a new terminal beside this one" }))
      .child(hbtn(`du-close-${p.pane}`, armed ? "CLOSE?" : "✕", cx => this.closePane(p, cx),
        { lit: armed, color: WARN, tip: armed ? "Click again to close this pane and end its terminal" : "Close this pane and end its terminal (click twice)" }));
    return h_flex().id(`du-${p.pane}`).size_full().pr(10).gap(10).items_center().bg(c.chrome).cursor_pointer()
      .on_click(() => run("pane.focus", { pane: p.pane }))
      .child(h_flex().h_full().px(8).gap(8).items_center().flex_none().bg(p.focused ? c.accent : c.raised)
        .child(t(`DU ${pad2(n)}`, { size: 12, font: MONO, color: p.focused ? c.accent_foreground : c.muted }))
        .when(Boolean(p.terminal), el => el.child(t(p.terminal.toUpperCase(), { size: 12, font: MONO, color: p.focused ? c.accent_foreground : c.muted }))))
      .when(Boolean(tabs), el => el.child(tabs).child(div().w(1).h(14).flex_none().bg(c.border)))
      .child(t(p.name || p.title || p.program?.name || "TERMINAL", { size: 13 }).flex_1().min_w(0).truncate())
      .when(Boolean(p.branch), el => el.child(t(`⎇ ${p.branch}`, { size: 11, font: MONO, color: c.accent }).flex_none().max_w(220).truncate()))
      .when(p.zoomed, el => el.child(t("ZOOM", { size: 11, font: MONO, color: c.accent }).flex_none()))
      .child(status ? h_flex().gap(5).items_center().flex_none().child(glyph({ ...p, address: p.terminal ?? p.pane }, 12)).child(word(status, 12))
        : t(p.program?.name?.toUpperCase() ?? "SHELL", { size: 11, font: MONO, color: c.dim }).flex_none())
      .child(tail);
  }

  // TCAS: own ship in the middle, each agent a traffic symbol at a stable bearing,
  // closer the more it needs you. Decorative sweep while the autopilot is engaged.
  tcas() {
    const c = theme(), now = Date.now(), raw = new Map(terminals().map(x => [x.address, x]));
    const list = traffic(), R = 56, C = 60, flying = list.some(a => a.status === "working");
    const sweep = svg(ASSET + "tcas-sweep.svg").id("tcas-sweep").absolute().left(0).top(0).size(120).text_color(c.accent);
    if (flying && live()) sweep.spin(4000);
    // Bearings spread by the golden angle in address order: stable, never on top of each other.
    const order = [...list].map(a => a.address).sort((x, y) => x.localeCompare(y, undefined, { numeric: true }));
    const blips = list.flatMap(a => {
      const sqk = this.code(a, now, raw), f = TFC[a.status] ?? TFC.idle;
      const em = sqk === "7700", col = em ? WARN : a.status === "idle" ? c.foreground : tone(a.status);
      const h = hash(a.address), bearing = ((order.indexOf(a.address) * 137.508 + 25) % 360) * Math.PI / 180;
      const r = R * (f.range + ((h >>> 9) % 9 - 4) / 100);
      const x = C + r * Math.sin(bearing), y = C - r * Math.cos(bearing);
      const sym = svg(ASSET + (em ? "tfc-ra.svg" : f.svg)).id(`tfc-${a.address}`).absolute()
        .left(x - 5).top(y - 5).size(10).text_color(col).cursor_pointer()
        .tooltip(`${a.address} · ${STATUS[a.status].long} · SQK ${sqk}\n${a.title}`)
        .on_click(() => focusAgent(a));
      if (em && live()) sym.loop("opacity", { from: 0.35, to: 1, period: 600 });
      const label = t(a.address.split("/").pop().toUpperCase(), { size: 11, font: MONO, color: col })
        .absolute().left(x + 7).top(y - 6);
      return [sym, label];
    });
    return v_flex().id("ck-tcas").relative().size_full().bg(c.canvas).items_center().justify_center().overflow_hidden()
      .child(t("TCAS", { size: 13, font: MONO, color: c.foreground }).absolute().left(8).top(6))
      .child(t(`TFC ${pad2(list.length)}`, { size: 11, font: MONO, color: c.dim }).absolute().left(8).bottom(6))
      .child(div().relative().size(120).flex_none()
        .child(svg(ASSET + "tcas-scope.svg").absolute().left(0).top(0).size(120).text_color(c.dim))
        .child(sweep)
        .child(svg(ASSET + "tcas-own.svg").absolute().left(C - 7).top(C - 7).size(14).text_color(c.foreground))
        .children(blips));
  }

  // Logs phase changes as ATC-style messages; first sight only takes a snapshot.
  watchTraffic(now) {
    const cur = new Map(agents().map(a => [a.address, a]));
    const em = new Set(this.holding(now).filter(h => h.emergency).map(h => h.a.address));
    const add = [];
    const say = (a, text, color) => add.push({ at: now, address: a.address, text, color, title: a.title, where: `${a.space_name} / ${a.tab_name}` });
    if (this.prevTfc) {
      for (const [address, a] of cur) {
        const before = this.prevTfc.get(address);
        if (!before) say(a, "CONTACT", "accent");
        else if (before !== a.status) {
          if (a.status === "working") say(a, before === "blocked" ? "CLEARED" : "IN FLIGHT", before === "blocked" ? "accent" : "working");
          else if (a.status === "blocked") say(a, "HOLDING", "blocked");
          else if (a.status === "done" || (a.status === "idle" && before === "working")) say(a, "LANDED", "done");
        }
        if (em.has(address) && !this.prevEm.has(address)) say(a, "SQK 7700", "warn");
      }
      for (const [address, before] of this.prevTfc) {
        if (!cur.has(address)) add.push({ at: now, address, text: "LOST CONTACT", color: "dim", title: "", where: "" });
      }
    }
    this.prevTfc = new Map([...cur].map(([k, a]) => [k, a.status]));
    this.prevEm = em;
    if (add.length) {
      this.log = [...add.reverse(), ...this.log].slice(0, DLK_MAX);
      try { localStorage.setItem(DLK_KEY, JSON.stringify(this.log)); } catch (_) { /* memory only */ }
    }
  }

  // Datalink: newest message first, UTC time, address, message in its phase color.
  datalink() {
    this.watchTraffic(Date.now());
    const c = theme(), present = new Set(agents().map(a => a.address));
    const rows = this.log.map((m, i) => h_flex().id(`dlk-${i}`).flex_none().gap(6).px(8).py(1).items_center()
      .when(present.has(m.address), el => el.cursor_pointer().hover(s => s.bg(c.hover))
        .on_click(() => run("agent.focus", { terminal: m.address })))
      .when(Boolean(m.title || m.where), el => el.tooltip(`${m.title}${m.where ? `\n${m.where}` : ""}`))
      .child(t(utcHM(m.at), { size: 11, font: MONO, color: c.dim }).flex_none())
      .child(t(m.address.split("/").pop().toUpperCase(), { size: 12, font: MONO, color: c.foreground }).w(30).flex_none())
      .child(t(m.text, { size: 12, font: MONO, color: dlkColor(m.color) }).flex_1().min_w(0).truncate()));
    return v_flex().id("ck-datalink").size_full().bg(c.canvas).overflow_hidden()
      .child(h_flex().h(30).px(8).gap(6).items_center().flex_none().border_b(1).border_color(c.border)
        .child(t("DATALINK", { size: 13, font: MONO }))
        .child(div().flex_1())
        .when(this.log.length > 0, el => el.child(div().id("dlk-clear").px(4).cursor_pointer()
          .hover(s => s.bg(c.hover)).tooltip("Clear messages")
          .on_click((_e, cx) => {
            this.log = [];
            try { localStorage.setItem(DLK_KEY, "[]"); } catch (_) { /* memory only */ }
            cx.notify();
          })
          .child(t("CLR", { size: 11, font: MONO, color: c.accent })))))
      .child(rows.length
        ? v_flex().id("dlk-list").flex_1().min_h(0).overflow_y_scrollbar().py(3).children(rows)
        : v_flex().flex_1().items_center().justify_center().child(t("NO MESSAGE", { size: 10, font: MONO, color: c.dim })));
  }

  render() {
    switch (this.role) {
      case "glareshield": return this.glareshield();
      case "fpln": return this.fpln();
      case "memo": return this.memo();
      case "pane": return this.pane();
      case "tcas": return this.tcas();
      case "datalink": return this.datalink();
      case "toast": return div().size_full().bg(theme().canvas);
      case "alert": return this.alert();
      case "confirm": return this.confirmClose();
      default: return this.ecam();
    }
  }
}
