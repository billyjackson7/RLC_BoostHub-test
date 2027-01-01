"use strict";

/**
 * The menu inside Rocket League for tests: the real frame of a page (core/plugins/ingame/ui: page.js, room.js, own.js,
 * plugins.js) with small stand-ins for what needs the game around it. loadWindow(dir, { ingame: true }) uses it.
 */
const path = require("path");

/** stand-ins for blocks that need more of the menu than there is here: they keep their texts, so a test can read them */
function base(/** @type {any} */ o) {
  const { ctx, h, t } = o;
  const L = (/** @type {any} */ de, /** @type {any} */ en) => ({ de, en });
  const safe = (/** @type {Function} */ fn, /** @type {any} */ d) => {
    try {
      const v = fn();
      return v == null ? d : v;
    } catch (e) {
      return d;
    }
  };
  /** @type {any} */
  const ig = {
    h, L, t, safe,
    screens: new Map(),
    state: { front: "", el: null },
    on: new Set(),
    career: () => o.career(),
    facts: () => ({ name: "You", club: "Your Team", date: "1 Jan 2026", tag: "YT", player: true }),
    team: () => ({}), logo: () => "", date: String, when: String, rank: () => "",
    crest: (/** @type {string} */ _src, /** @type {string} */ name) => h("span", { class: "ig-crest" }, String(name || "")),
    keys: () => [], hint: () => h("span", null), act: () => {}, press: () => false, car: () => {},
    shot: (/** @type {string} */ name) => void o.shots.push(name),
    nameOf: (/** @type {any} */ tab) => t(tab.title),
    groups: () => [], placeOf: () => "", midOf: () => null,
    leaveOver: () => void (o.at.screen = o.at.under),
    showOver: (/** @type {string} */ id) => {
      o.at.under = o.at.screen;
      o.at.screen = id;
    },
    openPage: (/** @type {string} */ id, /** @type {string} */ part) => o.open(id, part),
    home: (/** @type {string} */ menu) => void (o.at.screen = "home/" + (menu || "root")),
    goBack: () => void (o.at.screen = "home/root"),
    sync: () => {}, redraw: () => {}, startOf: () => null,
    extrasOf: () => [], decorated: () => {},
    tools: {
      values: (/** @type {string} */ id, /** @type {any[]} */ items) => ({
        left: { nodes: items.filter(Boolean).map((x) => (x.head ? h("div", null, t(x.head)) : h("button", { "data-focus-key": `${id}/${x.id}`, onclick: () => (x.run ? x.run() : x.type === "switch" ? x.set(!x.value) : null) }, t(x.label), " ", x.value == null ? "" : String(x.value)))) },
        right: { nodes: [] },
      }),
      turn: () => false,
      write: () => {},
    },
  };
  ctx.ig = ig;
  return ig;
}

/**
 * @param {{ core: string, ctx: any, api: any, h: any, t: any, tabs: Map<string, any>, career: () => any, open: (id: string, part?: string) => void, createDiv: () => any }} o
 */
function startMenu(o) {
  const g = /** @type {any} */ (globalThis);
  const before = { RLC: g.RLC, raf: g.requestAnimationFrame };
  g.requestAnimationFrame = (/** @type {Function} */ fn) => (fn(), 0);
  const at = { screen: "", under: "" };
  const shots = /** @type {string[]} */ ([]);
  const pages = { ...o, at, shots };
  const ig = base(pages);
  g.RLC = { ingameApi: o.api, shell: { tabs: o.tabs, contextHints: new Map() } };
  for (const f of ["page.js", "room.js", "own.js", "plugins.js"]) {
    const file = path.join(o.core, "plugins", "ingame", "ui", f);
    delete require.cache[require.resolve(file)];
    require(file)(o.ctx);
  }
  /** draw a page of the menu as it stands now @param {string} id @param {string} [part] */
  async function render(id, part) {
    const s = ig.screens.get("tab/" + id);
    if (!s) throw new Error(`no in-game page "${id}" (has: ${[...ig.screens.keys()].map((k) => k.replace(/^tab\//, "")).join(", ")})`);
    at.screen = ig.state.front = "tab/" + id;
    if (s.page.v == null) await s.page.load();
    if (part !== undefined) s.page.part = part;
    const el = o.createDiv();
    ig.state.el = el;
    s.draw(el);
    ig.decorated("tab/" + id, el);
    return el;
  }
  return {
    ig,
    render,
    shots,
    /** the page object of a page (part, sub, open, go, do) */
    page: (/** @type {string} */ id) => (ig.screens.get("tab/" + id) || {}).page,
    /** the parts of a page (L1/R1), the ones of plugins included @param {string} id */
    async parts(id) {
      const el = await render(id);
      return [...el.querySelectorAll(".ig-seg")].flatMap((x) => [...x.children]).map((x) => x.textContent);
    },
    /** a plugin's entries in a menu ("root", "play", "system", "stats" ...) */
    entries: (/** @type {string} */ menu) => ig.entriesOf(menu),
    /** what is on screen: "tab/<page>", "home/root" ... */
    get screen() {
      return at.screen;
    },
    /** a page of the menu itself, to extend or replace in a test @param {string} id @param {any} def */
    builtin: (id, def) => ig.own(id, def),
    stop() {
      g.RLC = before.RLC;
      g.requestAnimationFrame = before.raf;
    },
  };
}

module.exports = { startMenu };
