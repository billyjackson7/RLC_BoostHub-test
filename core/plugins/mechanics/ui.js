"use strict";

/**
 * The mechanics lessons in the window. They have no page of their own: they stand in the training, in its area
 * "Mechanics" beside the rings and the dribbling, and for a manager as a part of the training page. The menu (both designs)
 * draws them in ingame/ui/p-team.js from RLC.mechanics; the classic window's training (training/ui.js, and the manager's
 * training window of the game) gets its rows from here. Choosing a lesson starts it, everything else happens in Rocket League.
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const R = ctx.mechanics || (typeof require === "function" ? require("./rules") : {});
  const TITLE = L("Mechaniken", "Mechanics");
  const TRAINING = "career-ui.training";
  const G = typeof RLC === "undefined" ? null : RLC;

  const num = (n, d) => Number(n).toLocaleString((ctx.i18n && ctx.i18n.locale) || "en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const isOn = () => !!ctx.snapshot() && ctx.settings.get("enabled") !== false;

  // ------------------------------------------------------------------ what is known, and what one can do

  /** the progress of this PC's player, asked for once and again after every run @type {any} */
  let seen = null;
  let asked = false;
  /** the lesson that was pressed and is not there yet */
  let coming = "";
  let comingTimer = 0;
  const redraw = () => {
    ctx.ingame.update();
    if (typeof document !== "undefined" && document.querySelector && document.querySelector("#office-root .ow-training")) try { ctx.game.render(); } catch (e) { /* the game draws again on its own */ }
  };
  async function load() {
    asked = true;
    try {
      seen = await ctx.invoke("view");
    } catch (e) {
      ctx.log.warn("mechanics:", e);
    }
    asked = false;
    redraw();
  }
  const state = () => {
    if (!seen && !asked) load();
    return seen && seen.state ? seen.state : { progress: {} };
  };
  const came = () => (clearTimeout(comingTimer), (coming = ""));

  async function start(lesson) {
    if (coming) return;
    coming = lesson;
    redraw();
    try {
      const r = await ctx.invoke("start", { lesson });
      if (!r || !r.ok) throw new Error((r && r.text) || t(L("Das hat nicht geklappt.", "That did not work.")));
      // closed: it opens as it always does for the hub, the lesson begins as soon as free play is there
      if (r.open) {
        ctx.ui.toast(t(L("Rocket League startet, dann geht es los.", "Rocket League is starting, then off it goes.")));
        if (G) await G.invoke("keep-rl-open", "open").catch((e) => ctx.log.warn("Rocket League:", e));
      } else if (ctx.ingame.place !== "game") ctx.ui.toast(t(L("Los geht es in Rocket League.", "It begins in Rocket League.")));
      clearTimeout(comingTimer);
      comingTimer = setTimeout(() => (came(), redraw()), r.open ? 60000 : 5000);
    } catch (e) {
      came();
      ctx.ui.toast(e.message, "error");
    }
    redraw();
  }

  /** the lessons of a move with how far each one is, and the move's numbers */
  function moveOf(id) {
    const s = state(), m = R.MOVES.find((x) => x.id === id) || R.MOVES[0];
    const next = R.next(s, m.id);
    const list = R.LESSONS.filter((l) => l.move === m.id).map((l, i) => ({ ...l, no: i + 1, p: s.progress[l.id] || null, stage: (s.progress[l.id] || {}).stage || 0, next: l.id === next.id, coming: coming === l.id }));
    const timed = [...list].reverse().find((l) => l.p && l.p.best);
    return { ...m, ...R.sum(s, m.id), list, next: list.find((l) => l.next), of: list.length, best: timed ? `${num(timed.p.best, 2)} s` : "" };
  }

  // ------------------------------------------------------------------ how one practises: the settings, one line each

  const MODE = { coach: L("Coach", "Coach"), steps: L("Schritt für Schritt", "Step by step"), slow: L("Zeitlupe", "Slow motion"), moves: L("Zeitlupe nur beim Flip", "Slow only for the flip"), full: L("Volles Tempo", "Full speed") };
  const WAIT = { now: L("Sofort", "At once"), short: L("Kurz warten", "After a moment"), long: L("Länger warten", "After a while"), button: L("Auf Knopfdruck", "By button") };
  const YES = { true: L("An", "On"), false: L("Aus", "Off") };
  const MODE_SUB = {
    coach: L("Erst Schritt für Schritt, dann immer schneller", "Step by step first, then faster and faster"),
    steps: L("Das Spiel bleibt vor jedem Schritt stehen", "The game stops before every move"),
    slow: L("Der ganze Versuch läuft langsam", "The whole run is slow"),
    moves: L("Anfahren mit vollem Tempo, der Flip langsam", "Full speed up to the jump, the flip is slow"),
    full: L("Wie im Match, hier zählt deine Bestzeit", "As in a match, here your best time counts"),
  };
  const get = (k) => ctx.settings.get(k);
  /** @param {string} key @param {any} title @param {any[]} list @param {(x: any) => any} say @param {any} sub */
  const choice = (key, title, list, say, sub) => ({
    key, title, sub, value: t(say(get(key))),
    step: async (n = 1) => {
      const at = Math.max(0, list.findIndex((x) => x === get(key)));
      await ctx.invoke("set", { key, value: list[(at + n + list.length) % list.length] });
      redraw();
    },
  });
  const choices = () => [
    choice("mode", L("Tempo", "Speed"), R.MODES, (x) => MODE[x] || MODE.coach, MODE_SUB[get("mode")] || MODE_SUB.coach),
    choice("slow", L("Zeitlupe", "Slow motion"), R.SLOW, (x) => `${x} %`, L("So schnell läuft das Spiel dann", "How fast the game runs then")),
    choice("side", L("Seite", "Side"), ["left", "right"], (x) => (x === "left" ? L("Links", "Left") : L("Rechts", "Right")), L("Wohin du flippst und rollst", "Where you flip and roll to")),
    choice("wait", L("Nächster Versuch", "Next try"), R.WAITS, (x) => WAIT[x] || WAIT.short, L("Wann es von vorne losgeht", "When it starts again")),
    choice("ghost", L("Geist", "Ghost"), [true, false], (x) => YES[String(x !== false)], L("Ein zweites Auto fährt den perfekten Versuch neben dir", "A second car drives the perfect run next to you")),
    choice("inputs", L("Stick und Neigung", "Stick and lean"), [true, false], (x) => YES[String(x !== false)], L("Was du drückst und wie das Auto liegt", "What you press and how the car lies")),
  ];
  /** what the buttons do while a lesson runs */
  const KEYS = [L("Steuerkreuz: Menü, Neustart, Demo und Tempo. Auf der Tastatur die Pfeile.", "D-pad: menu, restart, demo and speed. On the keyboard the arrows."), L("Andere Tasten: Einstellungen, Mechaniken.", "Other keys: Settings, Mechanics.")];

  // ------------------------------------------------------------------ four lights: step by step, slow, faster, full speed

  const lit = (stage, i) => (i < stage ? (stage >= R.STAGES ? "on all" : "on") : "");
  const four = Array.from({ length: R.STAGES || 4 }, (_, i) => i);
  const lights = (stage) => h("span", { class: "mch-l", "aria-label": `${stage} / ${R.STAGES}` }, four.map((i) => h("i", { class: lit(stage, i) })));
  const CSS = `.mch-l { display: inline-flex; gap: 8px; align-items: center; } .mch-l i { width: 13px; height: 13px; border-radius: 50%; border: 2px solid rgba(146, 178, 208, .5); }
    .mch-l i.on { background: #ff9b6d; border-color: #ff9b6d; } .mch-l i.all { background: #5fd38d; border-color: #5fd38d; }`;
  // in the classic window the look is the one of the training page (training.css); the lights are gold there
  const OLD = `#office-root .mch-l { margin-left: 4px; } #office-root .mch-l i { width: 11px; height: 11px; border-color: rgba(255, 255, 255, .28); } #office-root .mch-l i.on { background: #e5b453; border-color: #e5b453; } #office-root .mch-l i.all { background: #5fd38d; border-color: #5fd38d; }
    #office-root .mch-no { flex: none; width: 44px; height: 44px; display: grid; place-items: center; border-radius: 10px; background: rgba(229, 180, 83, .1); color: #e5b453; font-size: 18px; font-weight: 700; } #office-root .rtr-item.mch-set { cursor: pointer; width: 100%; font: inherit; color: inherit; text-align: left; } #office-root .rtr-item.mch-set em { font-style: normal; font-weight: 700; color: #e5b453; }
    #office-root .mch-mgr { display: flex; flex-direction: column; gap: 12px; width: 100%; min-height: 486px; margin: 14px 0 0; text-align: left; } #office-root .mch-mgr .rtr-items { overflow: visible; }`;
  if (typeof document !== "undefined" && document.head) document.head.append(h("style", null, CSS + OLD));
  ctx.ingame.addStyle(CSS);

  // ------------------------------------------------------------------ the classic window

  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const tx = (x, v) => esc(t(x, v));
  const TARGET = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/></svg>';
  const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13M13 6l6 6-6 6"/></svg>';
  const BACK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H6M11 6l-6 6 6 6"/></svg>';
  const lightsHtml = (stage) => `<span class="mch-l">${four.map((i) => `<i class="${lit(stage, i)}"></i>`).join("")}</span>`;
  const startHtml = (lesson) => `<button class="rtr-btn gold" data-action="mch-start" data-lesson="${lesson}"${coming ? " disabled" : ""}>${coming === lesson ? tx(L("Startet …", "Starting …")) : tx(L("Starten", "Start")) + ARROW}</button>`;
  const openHtml = (what, label) => `<button class="rtr-btn" data-action="mch-open" data-what="${what}">${tx(label)}</button>`;

  /** what is open in the classic training: "" both moves, a move's lessons, or "set" */
  let opened = "";
  /** the move one came from to "How you practise" */
  let from = "";
  /** the moves as rows of the area "Mechanics" */
  const rowsHtml = () =>
    R.MOVES.map((x) => {
      const m = moveOf(x.id);
      return `<div class="rtr-item"><div class="rtr-item-pic icon">${TARGET}</div><div class="rtr-grow"><b>${tx(m.title)}</b><small>${tx(m.next.title)}${lightsHtml(m.next.stage)}</small></div><div class="rtr-item-act">${startHtml(m.next.id)}${openHtml(m.id, L("Alle Lektionen", "All lessons"))}</div></div>`;
    }).join("");
  /** one step deeper: a move's lessons, or how one practises; "" when nothing is open */
  function deeperHtml() {
    if (!opened) return "";
    const back = `<button class="rtr-back" data-action="mch-open" data-what="${opened === "set" ? from : ""}">${BACK}${tx(opened === "set" && from ? moveOf(from).title : L("Mechanik", "Mechanics"))}</button>`;
    const page = (title, text, rows) => `<div class="rtr-area-view">${back}<div class="rtr-area-title big">${TARGET}<span>${tx(title)}</span></div><p class="rtr-sub">${esc(text)}</p><div class="rtr-items">${rows}</div></div>`;
    if (opened === "set") return page(L("So übst du", "How you practise"), t(KEYS[0]), choices().map((c) => `<button class="rtr-item mch-set" data-action="mch-set" data-key="${c.key}"><div class="rtr-grow"><b>${tx(c.title)}</b><small>${tx(c.sub)}</small></div><em>${esc(c.value)}</em></button>`).join(""));
    const m = moveOf(opened);
    const numbers = [m.tries ? `${t(L("Sauber", "Clean"))} ${m.clean} / ${m.tries}` : "", m.row ? `${t(L("Beste Serie", "Best streak"))} ${m.row}` : "", m.best ? `${t(L("Bestzeit", "Best time"))} ${m.best}` : ""].filter(Boolean).join(" · ");
    return page(
      m.title, numbers || t(m.text),
      m.list.map((l) => `<div class="rtr-item"><div class="mch-no">${l.no}</div><div class="rtr-grow"><b>${tx(l.title)}</b><small>${tx(l.text)}${lightsHtml(l.stage)}</small></div><div class="rtr-item-act">${startHtml(l.id)}</div></div>`).join("") +
        `<div class="rtr-item"><div class="rtr-grow"><b>${tx(L("So übst du", "How you practise"))}</b><small>${tx(L("Tempo, Zeitlupe, Geist", "Speed, slow motion, ghost"))}</small></div><div class="rtr-item-act">${openHtml("set", L("Ändern", "Change"))}</div></div>`
    );
  }

  /** a manager's training is the game's own window with a row of tabs: the lessons are one more of them */
  let tabOn = false;
  const tabHtml = () => `<button type="button" class="kst-tab${tabOn ? " on" : ""}" data-action="mch-tab">${tx(TITLE)}</button>`;
  function managerHtml(html) {
    const at = typeof html === "string" && isOn() ? html.indexOf('<div class="tsq-wrap') : -1;
    const end = at < 0 ? -1 : divEnd(html, at) - 6;
    if (end < 0) return html;
    const from = html.indexOf(">", at) + 1;
    const inner = html.slice(from, end);
    // (without kickoffs to learn the game has no row of tabs: then it is made here)
    const row = inner.indexOf('<div class="kst-tabs">');
    const rowEnd = row < 0 ? 0 : divEnd(inner, row);
    const tabs = row < 0 ? `<div class="kst-tabs"><button type="button" class="kst-tab on" data-action="mch-tab" data-off="1">${tx(L("Spieler trainieren", "Train players"))}</button></div>` : inner.slice(row, rowEnd);
    const all = (tabOn ? tabs.replaceAll("kst-tab on", "kst-tab") : tabs).replace(/<\/div>$/, tabHtml() + "</div>");
    return html.slice(0, from) + all + (tabOn ? lessonsHtml() : inner.slice(rowEnd)) + html.slice(end);
  }
  /** the end of the <div> that starts at `start` */
  function divEnd(html, start) {
    const re = /<div\b|<\/div>/g;
    re.lastIndex = start;
    for (let depth = 0, m; (m = re.exec(html)); ) if (!(depth += m[0] === "</div>" ? -1 : 1)) return m.index + 6;
    return -1;
  }
  const lessonsHtml = () => `<div class="rtr-main mch-mgr">${deeperHtml() || `<div class="rtr-items">${rowsHtml()}</div>`}</div>`;
  if (ctx.game.has("trainingHtml"))
    ctx.hooks.after("hub:trainingHtml", (html) => {
      try {
        return managerHtml(html);
      } catch (e) {
        ctx.log.error("the manager's training:", e);
        return html;
      }
    });

  if (typeof document !== "undefined" && document.addEventListener)
    document.addEventListener(
      "click",
      (ev) => {
        const el = ev.target && ev.target.closest ? ev.target.closest("[data-action]") : null;
        const a = el ? el.getAttribute("data-action") : "";
        if (a === "train-view" && tabOn) tabOn = false; // the game's own tabs: it draws them itself
        if (!/^mch-/.test(a) || el.hasAttribute("disabled")) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (a === "mch-start") return void start(el.getAttribute("data-lesson"));
        if (a === "mch-open") (from = opened === "set" ? "" : opened), (opened = el.getAttribute("data-what") || "");
        if (a === "mch-tab") (tabOn = !el.hasAttribute("data-off")), (opened = "");
        if (a === "mch-set") return void choices().find((c) => c.key === el.getAttribute("data-key"))?.step(1);
        redraw();
      },
      true
    );

  // ------------------------------------------------------------------ for the training pages, and links from before

  /** to the lessons, wherever they stand in the menu that is open */
  function show() {
    if (ctx.ingame.active) return ctx.ingame.open(TRAINING, "mechanics");
    opened = "";
    tabOn = true;
    if (G && G.training && G.training.openArea) G.training.openArea("mechanics");
    ctx.ui.select(TRAINING);
    redraw();
  }
  // no page any more, but its name still leads there (a mail, a link, another plugin); it is in no list
  ctx.ui.addTab({ id: "mechanics.main", section: "team", title: TITLE, order: 13, visible: () => false, ingame: false, action: true, activate: show });

  if (G)
    G.mechanics = {
      on: isOn, title: TITLE, moves: () => R.MOVES.map((m) => moveOf(m.id)), move: moveOf, lessons: R.LESSONS, lights, choices, keys: KEYS, start, show,
      /** changes when the page has to be drawn again */
      stamp: () => JSON.stringify([isOn(), coming, seen && seen.state, seen && seen.running, ["mode", "slow", "side", "wait", "ghost", "inputs"].map(get)]),
      classic: { rows: rowsHtml, deeper: deeperHtml, close: () => (opened = "") },
    };

  ctx.on("run", () => (came(), load()));
  ctx.on("changed", redraw);
  if (ctx.settings.onChange) ctx.settings.onChange(redraw); // (the page's own copy of them comes a moment after that word)
  ctx.on("failed", () => (came(), redraw(), ctx.ui.toast(L("Rocket League ist nicht gekommen.", "Rocket League did not come."), "error")));
};
