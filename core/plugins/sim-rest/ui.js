"use strict";

/**
 * Sim the rest (game window): a button on the game's match screen while a career game is live in Rocket League.
 * It reads the score and the clock, shows them, and asks once more before the rest is simulated (that ends the
 * live game). Beside it "Set result": the match as it stands, to be changed by hand (stats.js), then handed in. Mouse, keys and pad: every control is a <button> with a data-action and a data-focus-key;
 * ○ / Esc closes the panel.
 */

const T = {
  open: { de: "Rest simulieren", en: "Sim the rest" },
  title: { de: "Rest dieses Spiels simulieren", en: "Sim the rest of this game" },
  reading: { de: "Stand wird aus Rocket League gelesen …", en: "Reading the score from Rocket League…" },
  left: { de: "noch {t}", en: "{t} left" },
  overtime: { de: "Verlängerung", en: "Overtime" },
  note: {
    de: "Das Spiel läuft weiter. Beim Bestätigen werden Stand und Uhr nochmals gelesen, dann spielt das Spielmodell den Rest.",
    en: "The game keeps going. When you confirm, the score and the clock are read again and the match model plays the rest.",
  },
  warn: {
    de: "Das beendet das laufende Spiel in Rocket League und wertet das Ergebnis. Das lässt sich nicht rückgängig machen.",
    en: "This ends the live game in Rocket League and records the result. It can't be undone.",
  },
  go: { de: "Jetzt simulieren", en: "Sim it now" },
  going: { de: "Wird simuliert …", en: "Simulating…" },
  back: { de: "Weiterspielen", en: "Keep playing" },
  retry: { de: "Nochmals lesen", en: "Read again" },
  you: { de: "Dein Team", en: "Your team" },
  opp: { de: "Gegner", en: "Opponent" },
  done: { de: "Spiel {n} simuliert: {a}–{b}", en: "Game {n} simulated: {a}–{b}" },
  doneOt: { de: "Spiel {n} simuliert: {a}–{b} n. V.", en: "Game {n} simulated: {a}–{b} (OT)" },
  lastFrom: { de: "Spiel {n} simuliert: von {a}–{b} ({when}) auf {c}–{d}", en: "Game {n} simulated: from {a}–{b} ({when}) to {c}–{d}" },
  failed: { de: "Der Rest konnte nicht simuliert werden.", en: "The rest could not be simulated." },
  set: { de: "Ergebnis eintragen", en: "Set result" },
  setWarn: {
    de: "Das beendet das laufende Spiel in Rocket League mit diesem Ergebnis. Das lässt sich nicht rückgängig machen.",
    en: "This ends the live game in Rocket League with this result. It can't be undone.",
  },
  up: { de: "Dieses Spiel aufgeben", en: "Give this game up" },
  upAsk: { de: "Dein Team verliert dieses Spiel. Das lässt sich nicht rückgängig machen.", en: "Your team loses this game. It can't be undone." },
  upGo: { de: "Aufgeben", en: "Give up" },
  watch: { de: "Weiter zuschauen", en: "Keep watching" },
  setAsk: { de: "Wie geht das Spiel aus? Die Tore gehen an die Spieler der Teams.", en: "How does the game end? The goals go to the teams' players." },
  apply: { de: "Übernehmen", en: "Apply" },
  applying: { de: "Wird übernommen …", en: "Applying…" },
  realistic: { de: "Realistisch machen", en: "Make realistic" },
  random: { de: "Zufälliges Match", en: "Randomize match" },
  draw: { de: "Ein Unentschieden gibt es nicht: Ein Team muss vorne liegen.", en: "There is no draw: one team has to lead." },
  openOne: { de: "1 Tor hat noch keinen Torschützen, es geht an einen Mitspieler.", en: "1 goal has no scorer yet, it goes to a team-mate." },
  openMore: { de: "{n} Tore haben noch keinen Torschützen, sie gehen an Mitspieler.", en: "{n} goals have no scorer yet, they go to team-mates." },
  goals: { de: "Tore", en: "Goals" },
  assists: { de: "Vorlagen", en: "Assists" },
  saves: { de: "Paraden", en: "Saves" },
  shots: { de: "Schüsse", en: "Shots" },
  points: { de: "Punkte", en: "Points" },
  setDone: { de: "Spiel {n} eingetragen: {a}–{b}", en: "Game {n} entered: {a}–{b}" },
  setDoneOt: { de: "Spiel {n} eingetragen: {a}–{b} n. V.", en: "Game {n} entered: {a}–{b} (OT)" },
};

const ERRORS = {
  "not-live": { de: "Gerade läuft kein Karrierespiel.", en: "No career game is being played." },
  coop: { de: "Das geht nicht in einem Match mit Freunden.", en: "Not in a match with friends." },
  "not-started": { de: "Das Spiel hat in Rocket League noch nicht begonnen.", en: "The game has not started in Rocket League yet." },
  "read-failed": {
    de: "Rocket League konnte nicht gelesen werden. Läuft das Spiel? Dann gleich nochmals versuchen.",
    en: "Could not read Rocket League. Is the game running? Then try again in a moment.",
  },
  "no-python": { de: "Die Python-Umgebung des Hubs wurde nicht gefunden.", en: "The hub's Python was not found." },
  inactive: { de: "In Rocket League läuft gerade kein Spiel.", en: "No game is running in Rocket League." },
  ended: { de: "Dieses Spiel ist gerade zu Ende, das Ergebnis kommt gleich.", en: "This game has just ended, its result is on its way." },
  "ot-decided": { de: "Die Verlängerung ist entschieden, das Ergebnis kommt gleich.", en: "Overtime is decided, the result is on its way." },
  unlimited: { de: "Dieses Spiel hat kein Zeitlimit, es gibt nichts zu simulieren.", en: "This game has no time limit, there is nothing to simulate." },
  "no-human": { de: "Dein Auto wurde in Rocket League nicht gefunden.", en: "Your car was not found in Rocket League." },
  "no-model": { de: "Das Spielmodell des Hubs wurde nicht gefunden.", en: "The hub's match model was not found." },
  unsupported: { de: "Diese Version des Spiels wird nicht unterstützt.", en: "This version of the game is not supported." },
  "plugin-silent": {
    de: "Das Karriere-Plugin in Rocket League hat nicht geantwortet. Das Spiel läuft unverändert weiter, bitte gleich nochmals versuchen.",
    en: "The career plugin in Rocket League did not answer. The game goes on unchanged; try again in a moment.",
  },
  rejected: { de: "Das Spiel hat das Ergebnis nicht angenommen.", en: "The game did not take the result." },
  busy: { de: "Das Spiel wird schon simuliert.", en: "The game is already being simulated." },
  draw: T.draw,
  off: { de: "«Rest simulieren» ist ausgeschaltet.", en: "\"Sim the rest\" is turned off." },
};

/** "simrest:<code>" → text; anything else (e.g. the game's own match lock) as it came */
function errorText(t, err) {
  const msg = String((err && err.message) || err || "");
  const m = /^simrest:([\w-]+)$/.exec(msg);
  if (m && ERRORS[m[1]]) return t(ERRORS[m[1]]);
  return msg ? `${t(T.failed)} ${msg}` : t(T.failed);
}

function clock(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** the studio inside the menu's own window (style.css is the hub's) */
const IG_CSS = `
.simrest-ig { min-width: 0; font-size: 19px; color: #eef2f8; } .simrest-ig .simrest-title, .simrest-ig [data-focus-key="simrest.close"] { display: none; }
.simrest-ig .simrest-now { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 18px; margin: 4px 0 12px; font-size: 23px; } .simrest-ig .simrest-team { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .simrest-ig .simrest-now .mine { text-align: right; }
.simrest-ig .simrest-score { display: flex; align-items: center; gap: 12px; } .simrest-ig .simrest-score b { font-size: 36px; }
.simrest-ig .simrest-step { display: inline-flex; align-items: center; justify-content: center; gap: 6px; } .simrest-ig .simrest-step b { min-width: 28px; text-align: center; font-variant-numeric: tabular-nums; }
.simrest-ig button { font: inherit; color: #fff; border: 1.5px solid rgba(160, 185, 215, .35); border-radius: 6px; background: rgba(255, 255, 255, .09); cursor: pointer; } .simrest-ig button:is(:focus, .gp-focus) { background: #c8463d; border-color: #ff9d92; outline: none; } .simrest-ig button:disabled { opacity: .35; }
.simrest-ig .simrest-pm { width: 34px; height: 34px; font-size: 21px; line-height: 1; } .simrest-ig .ml-actions { display: flex; gap: 10px; margin: 10px 0; } .simrest-ig .ml-actions button { padding: 9px 18px; } .simrest-ig .ml-actions .on { background: #35608f; }
.simrest-ig .simrest-side { margin: 10px 0; padding: 8px 12px; border-radius: 8px; background: rgba(0, 0, 0, .22); border-left: 4px solid #e08a3c; } .simrest-ig .simrest-side.mine { border-left-color: #4d8fe0; }
.simrest-ig .simrest-row { display: grid; grid-template-columns: minmax(140px, 1.5fr) repeat(4, minmax(0, 1fr)) 70px; align-items: center; gap: 6px; min-height: 42px; text-align: center; } .simrest-ig .simrest-row > :first-child { text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .simrest-ig .simrest-row.head { min-height: 26px; font-size: 15px; opacity: .75; } .simrest-ig .simrest-row.me { font-weight: 700; }
.simrest-ig .simrest-err { color: #ffb3aa; margin: 6px 0; } .simrest-ig .simrest-note, .simrest-ig .simrest-warn { opacity: .8; font-size: 16px; }
.simrest-mvp { margin-left: 8px; padding: 1px 7px; border-radius: 4px; background: #f0c25a; color: #1c1505; font-size: .72em; font-weight: 800; }`;

/** the career game running in Rocket League right now (from the window's snapshot), or null */
function liveFixture(S) {
  const c = S && S.career;
  if (!c || c.pendingMatch == null) return null;
  if (!(S.matchStatus && S.matchStatus.phase === "inmatch")) return null;
  const f = (c.fixtures || []).find((x) => x.id === c.pendingMatch);
  return f && !f.played ? f : null;
}

const gameKey = (f) => `${f.id}:${(f.games || []).length + 1}`;

/**
 * The panel that replaces the match screen's buttons while it is open.
 * @param {(x: any, v?: any) => string} t
 * @param {{ reading: boolean, error: string|null, live: any, busy: boolean, set?: boolean, names: { mine: string, opp: string } }} v
 */
function panelHtml(t, v) {
  let body = "";
  if (v.reading) {
    body = `<div class="simrest-reading"><span class="pulse"></span>${esc(t(T.reading))}</div>
      <div class="ml-actions"><button class="btn ghost" data-action="simrest-close" data-focus-key="simrest.close">${esc(t(T.back))}</button></div>`;
  } else if (v.error) {
    body = `<div class="simrest-err">${esc(v.error)}</div>
      <div class="ml-actions">
        <button class="btn simrest-btn" data-action="${v.set ? "simrest-set" : "simrest-open"}" data-focus-key="simrest.retry">${esc(t(T.retry))}</button>
        <button class="btn ghost" data-action="simrest-close" data-focus-key="simrest.close">${esc(t(T.back))}</button>
      </div>`;
  } else if (v.live) {
    const l = v.live;
    body = `<div class="simrest-now">
        <span class="simrest-team mine">${esc(v.names.mine)}</span>
        <b class="simrest-score">${l.us}<span class="simrest-dash">–</span>${l.them}</b>
        <span class="simrest-team">${esc(v.names.opp)}</span>
      </div>
      <div class="simrest-clock">${esc(l.overtime ? t(T.overtime) : t(T.left, { t: clock(l.secondsLeft) }))}</div>
      <div class="simrest-note">${esc(t(T.note))}</div>
      <div class="simrest-warn">${esc(t(T.warn))}</div>
      <div class="ml-actions">
        <button class="btn simrest-btn" data-action="simrest-go" data-focus-key="simrest.go"${v.busy ? " disabled" : ""}>${esc(v.busy ? t(T.going) : t(T.go))}</button>
        <button class="btn ghost" data-action="simrest-close" data-focus-key="simrest.close"${v.busy ? " disabled" : ""}>${esc(t(T.back))}</button>
      </div>`;
  }
  return `<div class="simrest-panel"><div class="simrest-title">${esc(t(v.set ? T.set : T.title))}</div>${body}</div>`;
}

const NUMBERS = /** @type {const} */ (["goals", "assists", "saves", "shots"]);

/** a number between - and +; key: what its two buttons are called for the pad @param {string} key @param {string} data @param {number} n @param {{ min?: number, max?: number, name: string, busy: boolean }} o */
function stepper(key, data, n, o) {
  const b = (/** @type {number} */ by, /** @type {string} */ sign) =>
    `<button type="button" class="simrest-pm" data-action="simrest-step" ${data} data-by="${by}" data-focus-key="${key}.${by < 0 ? "less" : "more"}" aria-label="${esc(o.name)} ${sign}"${o.busy ? " disabled" : (by < 0 ? n <= (o.min || 0) : n >= (o.max ?? 99)) ? ' aria-disabled="true"' : ""}>${sign}</button>`;
  return `<span class="simrest-step">${b(-1, "−")}<b>${n}</b>${b(1, "+")}</span>`;
}

/**
 * "Set result": the score and everybody's numbers, each with - and +.
 * @param {(x: any, v?: any) => string} t @param {any} X stats.js
 * @param {{ draft: any, busy: boolean, error: string|null, names: { mine: string, opp: string } }} v
 */
function setHtml(t, X, v) {
  const d = v.draft;
  const us = d.myTeam;
  const why = X.whyNot(d);
  const open = X.openGoals(d);
  // the best of the winners, as the scoreboard crowns them
  const win = d.score[0] === d.score[1] ? -1 : d.score[0] > d.score[1] ? 0 : 1;
  const mvp = d.players.reduce((/** @type {any} */ best, /** @type {any} */ p) => (p.team === win && (!best || X.pointsOf(p) > X.pointsOf(best)) ? p : best), null);
  const side = (/** @type {number} */ team, /** @type {string} */ name) => `<div class="simrest-side${team === us ? " mine" : ""}">
      <div class="simrest-row head"><span class="simrest-team">${esc(name)}</span>${NUMBERS.map((k) => `<span>${esc(t(T[k]))}</span>`).join("")}<span>${esc(t(T.points))}</span></div>
      ${d.players
        .map((/** @type {any} */ p, /** @type {number} */ i) => (p.team !== team ? "" : `<div class="simrest-row${p.me ? " me" : ""}"><span class="simrest-name">${esc(p.name)}${p === mvp ? '<i class="simrest-mvp">MVP</i>' : ""}</span>${NUMBERS.map((k) => stepper(`simrest.${i}.${k}`, `data-i="${i}" data-key="${k}"`, p[k], { name: `${p.name}: ${t(T[k])}`, min: k === "shots" ? p.goals : 0, max: k === "assists" ? X.mostAssists(d, p) : k === "shots" ? 199 : 99, busy: v.busy })).join("")}<span class="simrest-pts">${p.score}</span></div>`))
        .join("")}
    </div>`;
  const off = v.busy ? " disabled" : "";
  return `<div class="simrest-panel simrest-set"><div class="simrest-title">${esc(t(T.set))}</div>
    <div class="simrest-now">
      <span class="simrest-team mine">${esc(v.names.mine)}</span>
      <span class="simrest-score">${stepper("simrest.us", `data-team="${us}"`, d.score[us], { name: v.names.mine, min: X.leastScore(d, us), busy: v.busy })}<span class="simrest-dash">–</span>${stepper("simrest.them", `data-team="${1 - us}"`, d.score[1 - us], { name: v.names.opp, min: X.leastScore(d, 1 - us), busy: v.busy })}</span>
      <span class="simrest-team">${esc(v.names.opp)}</span>
    </div>
    <div class="ml-actions simrest-tools">
      <button class="btn ghost" data-action="simrest-realistic" data-focus-key="simrest.realistic"${off}>${esc(t(T.realistic))}</button>
      <button class="btn ghost" data-action="simrest-random" data-focus-key="simrest.random"${off}>${esc(t(T.random))}</button>
      <button class="btn ghost${X.inOvertime(d) ? " on" : ""}" data-action="simrest-ot" data-focus-key="simrest.ot" aria-pressed="${X.inOvertime(d)}"${v.busy || !X.overtimeFits(d) ? " disabled" : ""}>${esc(t(T.overtime))}${X.inOvertime(d) ? " ✓" : ""}</button>
    </div>
    ${side(us, v.names.mine)}${side(1 - us, v.names.opp)}
    ${v.error ? `<div class="simrest-err">${esc(v.error)}</div>` : ""}
    ${why ? `<div class="simrest-err">${esc(t(T[why]))}</div>` : open ? `<div class="simrest-note">${esc(open === 1 ? t(T.openOne) : t(T.openMore, { n: open }))}</div>` : ""}
    <div class="simrest-warn">${esc(t(T.setWarn))}</div>
    <div class="ml-actions">
      <button class="btn simrest-btn" data-action="simrest-apply" data-focus-key="simrest.apply"${v.busy || why ? " disabled" : ""}>${esc(v.busy ? t(T.applying) : t(T.apply))}</button>
      <button class="btn ghost" data-action="simrest-close" data-focus-key="simrest.close"${off}>${esc(t(T.back))}</button>
    </div></div>`;
}

/** "Game 1 simulated: from 1–0 (3:12 left) to 3–1", while that series goes on */
function lastLineHtml(t, last) {
  if (!last || !Array.isArray(last.final)) return "";
  const f = last.from || {};
  const when = f.overtime ? t(T.overtime) : t(T.left, { t: clock(f.secondsLeft) });
  const text = t(T.lastFrom, { n: last.gameNo, a: f.us, b: f.them, when, c: last.final[0], d: last.final[1] });
  return `<div class="simrest-last">${esc(text)}${last.ot ? ` ${esc(t({ de: "n. V.", en: "(OT)" }))}` : ""}</div>`;
}

/** our buttons in the game's row of match buttons: "Sim the rest" first, "Set result" last */
function withButton(t, html, watching) {
  const button = `<button class="btn simrest-btn" data-action="simrest-open" data-focus-key="simrest.open">${esc(t(T.open))}</button>`;
  const set = `<button class="btn ghost" data-action="simrest-set" data-focus-key="simrest.set">${esc(t(T.set))}</button>${watching ? `<button class="btn ghost" data-action="simrest-up" data-focus-key="simrest.up">${esc(t(T.up))}</button>` : ""}`;
  const at = html.indexOf('<div class="ml-actions">');
  if (at < 0) return html;
  const cut = at + '<div class="ml-actions">'.length;
  const end = html.indexOf("</div>", cut);
  return html.slice(0, cut) + button + (end < 0 ? html.slice(cut) + set : html.slice(cut, end) + set + html.slice(end));
}

module.exports = function activate(ctx) {
  const t = ctx.t;
  const X = ctx.simRestStats || (typeof require === "function" ? require("./stats") : null);
  // set: the panel is "Set result", draft its numbers (stats.js)
  const ui = { open: false, set: false, reading: false, live: null, draft: null, error: null, busy: false, key: null };
  /** @type {any} */
  let last = null;
  let lastAsked = null;

  const on = () => ctx.settings.get("enabled") !== false;
  const S = () => ctx.game.snapshot();
  const reset = () => Object.assign(ui, { open: false, set: false, reading: false, live: null, draft: null, error: null });
  const draw = () => ctx.game.render();
  const toast = (msg, kind) => {
    const show = ctx.game.get("showToast");
    if (typeof show === "function") show(msg, kind === "error" ? "error" : "ok");
    else ctx.ui.toast(msg, kind);
  };

  function names(f) {
    let mine = null;
    let opp = null;
    try {
      const sideOf = ctx.game.get("sideOf");
      const mySideTeam = ctx.game.get("mySideTeam");
      const teamById = ctx.game.get("teamById");
      const home = f.homeId === sideOf(f);
      mine = mySideTeam(f);
      opp = teamById(home ? f.awayId : f.homeId);
    } catch (e) {
      /* only labels */
    }
    return { mine: mine && mine.name ? mine.name : t(T.you), opp: opp && opp.name ? opp.name : t(T.opp) };
  }

  function focusSoon(key) {
    requestAnimationFrame(() => {
      if (ctx.focus.pointer) return;
      const el = document.querySelector(`[data-focus-key="${key}"]`);
      if (el && ctx.focus.mark) ctx.focus.mark(el, true);
    });
  }

  /** the same for the menu's own match screen (ingame/ui/match.js): the score is read, the player is asked, the rest is played */
  async function ask() {
    if (ui.busy || ui.reading) return;
    const f = liveFixture(S());
    if (!f) return;
    ui.reading = true;
    let live = null;
    try {
      ctx.ui.toast(t(T.reading));
      live = await ctx.invoke("peek");
    } catch (e) {
      ctx.ui.toast(errorText(t, e), "error");
    }
    ui.reading = false;
    if (!live) return;
    const n = names(f);
    const yes = await ctx.ui.choice({
      title: T.title,
      text: `${n.mine} ${live.us}–${live.them} ${n.opp}, ${live.overtime ? t(T.overtime) : t(T.left, { t: clock(live.secondsLeft) })}. ${t(T.warn)}`,
      options: [{ label: T.go, value: true, kind: "danger" }, { label: T.back, value: false }],
    });
    if (yes) await go();
  }
  const can = () => on() && !!liveFixture(S()) && !ctx.game.get("matchCancelling");
  /** a result of ours is in: the window shows it @param {any} r */
  function taken(r) {
    if (r && r.snapshot) {
      try {
        ctx.game.set("S", r.snapshot);
      } catch (e) {
        /* the game refreshes itself as well */
      }
    }
    if (r) toast(t(r.overtime ? T.setDoneOt : T.setDone, { n: r.gameNo, a: r.final[0], b: r.final[1] }));
    draw();
  }
  /** a game that is only watched is given up (issue 191) */
  async function giveUp() {
    if (ui.busy || !liveFixture(S())) return;
    const yes = await ctx.ui.choice({ title: T.up, text: t(T.upAsk), options: [{ label: T.upGo, value: true, kind: "danger" }, { label: T.watch, value: false }] });
    if (!yes) return;
    ui.busy = true;
    try {
      taken(await ctx.invoke("giveUp"));
    } catch (e) {
      ctx.ui.toast(errorText(t, e), "error");
    }
    ui.busy = false;
  }
  /** "Set result" for the menu's own match screen: the same studio as in the window, everybody's numbers and all */
  async function askScore() {
    if (ui.busy || ui.reading || !liveFixture(S())) return;
    const f = liveFixture(S());
    ui.reading = true;
    let read = null;
    try {
      ctx.ui.toast(t(T.reading));
      read = await ctx.invoke("read");
    } catch (e) {
      ctx.ui.toast(errorText(t, e), "error");
    }
    ui.reading = false;
    if (!read) return;
    const h = ctx.dom.h;
    const keep = { match: read.match, game: read.game };
    let draft = Object.assign(X.draftOf(read), keep);
    let error = null;
    const box = h("div", { class: "simrest-ig" });
    let ov = null;
    const paint = (/** @type {string} */ key) => {
      box.innerHTML = setHtml(t, X, { draft, busy: ui.busy, error, names: names(f) });
      const el = key ? /** @type {any} */ (box.querySelector(`[data-focus-key="${key}"]`)) : null;
      if (el && !el.disabled) el.focus({ preventScroll: true });
    };
    box.addEventListener("click", async (/** @type {any} */ ev) => {
      const el = ev.target && ev.target.closest ? ev.target.closest("[data-action^='simrest-']") : null;
      if (!el || el.disabled || ui.busy) return;
      ev.preventDefault();
      ev.stopPropagation();
      const a = el.dataset.action;
      if (a === "simrest-close") return void (ov && ov.close());
      if (a !== "simrest-apply") {
        draft = Object.assign(changed(draft, a, el.dataset), keep);
        error = null;
        return paint(el.dataset.focusKey);
      }
      ui.busy = true;
      paint("");
      try {
        const r = await ctx.invoke("set", draft);
        ui.busy = false;
        if (ov) ov.close();
        taken(r);
      } catch (e) {
        ui.busy = false;
        error = errorText(t, e);
        paint("simrest.apply");
      }
    });
    ov = ctx.ui.overlay({ kind: "wide", title: T.set, render: (/** @type {any} */ el) => (el.append(h("style", null, IG_CSS), box), paint("simrest.us.more")) });
  }
  if (typeof RLC !== "undefined")
    /** @type {any} */ (RLC).simRest = {
      label: T.open,
      can,
      ask,
      /** what else the match screen can offer: a game that is watched also ends by hand or is given up */
      more: () => (can() ? [{ key: "set", label: T.set, run: askScore }, ...(liveFixture(S()).spectating ? [{ key: "up", label: T.up, run: giveUp }] : [])] : []),
    };

  ctx.hooks.after("hub:matchExitHtml", (html) => {
    try {
      if (!on() || typeof html !== "string") return html;
      const snap = S();
      const pending = snap && snap.career ? snap.career.pendingMatch : null;
      if (pending == null) last = null;
      else if (lastAsked !== pending) {
        lastAsked = pending;
        ctx.invoke("last").then((x) => {
          if (x && !last) {
            last = x;
            draw();
          }
        }, () => {});
      }
      const lastHtml = last && pending != null && String(last.fixtureId) === String(pending) ? lastLineHtml(t, last) : "";
      const f = liveFixture(snap);
      if (!f || ctx.game.get("matchCancelling") || ctx.game.get("matchExitIntent")) {
        if (!ui.busy) reset();
        return lastHtml + html;
      }
      if (ui.key !== gameKey(f)) {
        ui.key = gameKey(f);
        if (!ui.busy) reset();
      }
      if (ui.open && ui.draft) return lastHtml + setHtml(t, X, { draft: ui.draft, busy: ui.busy, error: ui.error, names: names(f) });
      if (ui.open) return lastHtml + panelHtml(t, { reading: ui.reading, error: ui.error, live: ui.live, busy: ui.busy, set: ui.set, names: names(f) });
      return lastHtml + withButton(t, html, !!f.spectating);
    } catch (e) {
      ctx.log.error("match screen:", e);
      return html;
    }
  });

  let asked = 0;
  /** the match is read from Rocket League @param {boolean} set for "Set result", else for "Sim the rest" */
  async function peek(set) {
    if (ui.reading || ui.busy) return;
    const n = ++asked;
    Object.assign(ui, { open: true, set, reading: true, error: null, live: null, draft: null });
    draw();
    focusSoon("simrest.close");
    let read = null;
    let error = null;
    try {
      read = await ctx.invoke(set ? "read" : "peek");
    } catch (e) {
      error = errorText(t, e);
    }
    if (n !== asked || !ui.open) return; // closed while reading
    ui.reading = false;
    ui.error = error;
    if (read && set) ui.draft = Object.assign(X.draftOf(read), { match: read.match, game: read.game });
    else ui.live = read;
    draw();
    focusSoon(ui.draft ? "simrest.us.more" : ui.live ? "simrest.go" : "simrest.retry");
  }

  /** the numbers after a press @param {any} d @param {string} a @param {DOMStringMap} data */
  function changed(d, a, data) {
    const by = Number(data.by) < 0 ? -1 : 1;
    return a === "simrest-realistic" ? X.realistic(d) : a === "simrest-random" ? X.random(d) : a === "simrest-ot" ? X.turnOvertime(d) : data.team != null ? X.stepScore(d, Number(data.team), by) : X.step(d, Number(data.i), data.key, by);
  }
  /** a press on one of the panel's own buttons: the draft changes, nothing else @param {string} a @param {DOMStringMap} data */
  function change(a, data) {
    ui.draft = changed(ui.draft, a, data);
    ui.error = null;
    draw();
    if (data.focusKey) focusSoon(data.focusKey);
  }

  async function go() {
    if (ui.busy) return;
    const set = !!ui.draft;
    ui.busy = true;
    draw();
    try {
      const r = await (set ? ctx.invoke("set", ui.draft) : ctx.invoke("finish"));
      if (r && r.snapshot) {
        try {
          ctx.game.set("S", r.snapshot);
        } catch (e) {
          /* the game refreshes itself as well */
        }
      }
      last = set ? null : r;
      toast(t(set ? (r.overtime ? T.setDoneOt : T.setDone) : r.overtime ? T.doneOt : T.done, { n: r.gameNo, a: r.final[0], b: r.final[1] }));
      reset();
    } catch (e) {
      ui.error = errorText(t, e);
      ui.live = null;
      toast(ui.error, "error");
    }
    ui.busy = false;
    draw();
  }

  function close() {
    const back = ui.set ? "simrest.set" : "simrest.open";
    reset();
    draw();
    focusSoon(back);
  }

  document.addEventListener(
    "click",
    (ev) => {
      const el = ev.target && ev.target.closest ? ev.target.closest("[data-action^='simrest-']") : null;
      if (!el) return;
      ev.preventDefault();
      ev.stopPropagation();
      if (ui.busy || el.disabled) return;
      const a = el.dataset.action;
      if (a === "simrest-open") peek(false);
      else if (a === "simrest-set") peek(true);
      else if (a === "simrest-up") giveUp();
      else if (a === "simrest-go" || a === "simrest-apply") go();
      else if (a === "simrest-close") close();
      else if (ui.draft) change(a, el.dataset);
    },
    true
  );

  // ○ / Esc closes the panel first (instead of the game's own "back")
  ctx.ui.onBack(() => {
    if (!ui.open || ui.busy) return false;
    close();
    return true;
  });
};

module.exports.panelHtml = panelHtml;
module.exports.setHtml = setHtml;
module.exports.lastLineHtml = lastLineHtml;
module.exports.withButton = withButton;
module.exports.liveFixture = liveFixture;
module.exports.errorText = errorText;
module.exports.clock = clock;
