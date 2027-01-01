"use strict";

// The lists of the menu (core/plugins/ingame/ui/home.js and frame.js, the real files) with the pages four real careers
// have: a full one, a fresh one, a manager, Road to Pro (recorded from the menu itself: fixtures/menu-tabs.json). Every list
// and every "More" has something in it, every page has a name and one place, and Play never has more than four ways.
// "Career: More" was empty for three days because "More" counted the list for itself, without the folders in it.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { install } = require("../sdk/testing/fake-dom");
const CAREERS = require("./fixtures/menu-tabs.json");
const UI = path.join(__dirname, "..", "core", "plugins", "ingame", "ui");
const { cutList, waysToPlay } = require(path.join(UI, "home.js"));

/** the frame and the lists of the menu with the pages of one career; what is drawn is kept as plain rows */
function menu(sections, o = {}) {
  const dom = install();
  const g = /** @type {any} */ (globalThis);
  const before = { RLC: g.RLC, MutationObserver: g.MutationObserver, setInterval: g.setInterval, requestAnimationFrame: g.requestAnimationFrame, window: g.window };
  const nothing = /** @type {any} */ (new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => "" : k === "then" ? undefined : nothing), apply: () => undefined, set: () => true }));
  const t = (/** @type {any} */ x, v) => Object.entries(v || {}).reduce((s, [k, n]) => s.replace(`{${k}}`, String(n)), x == null ? "" : typeof x === "string" ? x : x.en ?? x.de ?? "");
  const tabs = new Map(sections.flatMap((s) => s.tabs.map((x) => [x.id, { ...x, section: s.id }])));
  const opened = /** @type {any[]} */ ([]);
  let active = "home.dashboard";
  const shell = {
    tabs, lastTabOf: new Map(), sideTabs: new Map(o.coop === false ? [] : [["coop.side", {}]]), contextHints: new Map(), menuItems: new Map(), sideAvailable: true, page: "", mode: "keyboard",
    visibleSections: () => sections, tabsOf: (id) => [...tabs.values()].filter((x) => x.section === id), tabBadge: () => 0,
    activeTab: () => tabs.get(active) || null, select: (id) => void (active = id, opened.push(id)), onChange() {}, closePage() {}, closeMenu() {},
  };
  g.MutationObserver = class { observe() {} };
  g.setInterval = () => 0;
  g.requestAnimationFrame = () => 0;
  g.window = g.window || g;
  g.window.addEventListener = g.window.addEventListener || (() => {});
  const h = (tag, a, ...kids) => {
    const el = g.document.createElement(tag);
    for (const [k, v] of Object.entries(a || {})) if (v != null && v !== false) typeof v === "function" ? (el[k] = v) : el.setAttribute(k, [v].flat().filter(Boolean).join(" "));
    for (const x of kids.flat(9)) if (x != null && x !== false) el.append(x);
    return el;
  };
  const L = (de, en) => ({ de, en });
  const career = { currentDate: "2026-10-07", mode: "player" };
  const lists = /** @type {any} */ ({});
  const ig = /** @type {any} */ ({
    h, L, t, $: () => null, $$: () => [], safe: (f, d) => { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } },
    keys: () => [], hint: () => h("span"), root: h("div"), on: new Set(), place: "game", world: () => "1", career: () => career, crest: () => h("i"), when: (n) => `in ${n} days`, shot() {}, car() {},
    facts: () => ({ club: "Club", date: "7 Oct", season: 1, next: o.next === undefined ? { name: "Opponent", logo: "", days: 3, date: "10 Oct", event: "Open 1" } : o.next }),
    menuList: (items, opt) => ((lists[opt.id] = items), h("div", { class: "list" })),
    sec: (x) => h("h2", null, t(x)), head: (x) => h("h1", null, t(x)), tag: (x) => h("em", null, t(x)), btn2: (key) => h("button", { "data-focus-key": key }), bar: () => h("div", null, h("button")),
    card: (c) => h("button", { class: "card", "data-focus-key": c.key, onclick: c.run }, t(c.title)), scroll: (_, n) => n,
    extrasOf: () => [], entriesOf: () => [], entriesSig: () => [], withEntries: (_, own) => own, decorated() {}, decoratedSig: () => [], ownPlace: () => null, drawTop() {},
    calendarAt: (d) => (ig.day_ = d), privateMatch: () => (o.fun ? () => opened.push("private") : null), roadToday: () => o.cup || null,
  });
  g.RLC = { shell, ui: nothing, settings: { get: () => undefined }, ingameApi: null, career: { home: () => ({ choices: o.today ? [{ index: 0, title: "Play" }] : [], advance: { days: o.days || [] } }), state: () => ({}), seasonOver: () => false, next() {}, advance() {}, play() {} } };
  const ctx = /** @type {any} */ ({ ig, t, icon: () => h("i"), id: "ingame", info: {}, log: { warn() {}, error(...a) { throw new Error(a.join(" ")); } }, hooks: { around() {} }, game: { has: () => false }, focus: nothing, input: { ...nothing, onHold() {}, canHold: () => false }, settings: { get: () => undefined }, ui: { ...nothing, openSide: (x) => opened.push("side:" + x) }, invoke: async () => null });
  for (const f of ["frame.js", "home.js", ...(o.entries ? ["plugins.js"] : [])]) {
    if (f === "plugins.js") g.RLC.ingameApi = { connect: (host) => o.entries.forEach((def) => host.add({ kind: "entry", id: def.id, owner: "x", log: ctx.log, def, make: null })) }, (ig.own = () => ({}));
    delete require.cache[require.resolve(path.join(UI, f))];
    require(path.join(UI, f))(ctx);
  }
  /** one screen as it stands now: its rows */
  const screen = (id) => {
    ig.level(id);
    const key = ig.homeFront({});
    const el = h("section");
    ig.screens.get(key).draw(el);
    return { key, el, rows: lists[id] || [] };
  };
  const stop = () => {
    Object.assign(g, before);
    dom.restore();
  };
  return { ig, screen, opened, shell, tabs, stop };
}

for (const [name, sections] of Object.entries(CAREERS))
  test(`every list and every "More" of the menu: ${name}`, () => {
    const m = menu(sections);
    try {
      const all = m.ig.groups();
      const at = new Map();
      for (const g of all) {
        if (g.id === "play" || g.id === "social") continue;
        const first = m.screen(g.id).rows;
        const more = first.find((x) => x.id === g.id + "+");
        const rest = more ? m.screen(g.id + "+") : null;
        if (rest) {
          assert.equal(rest.key, "home/" + g.id + "+");
          assert.ok(rest.rows.length >= 3, `${g.id}: one or two pages stand in the list, not behind "More" (${rest.rows.length})`);
        }
        assert.ok(first.length && first.length <= 9, `${g.id}: ${first.length} rows`);
        const rows = [...first, ...(rest ? rest.rows : [])];
        for (const x of rows) {
          const title = m.ig.t(x.title);
          assert.ok(title.trim() && title !== x.id, `${g.id}/${x.id} has a name`);
          assert.equal(typeof x.run, "function");
          if (!/^(in-|club$)|\+$/.test(x.id)) at.set(x.id, (at.get(x.id) || 0) + 1);
        }
        for (const tab of g.tabs) assert.ok(rows.some((x) => x.id === tab.id), `${g.id}: ${tab.id} can be reached`);
      }
      for (const [id, n] of at) assert.equal(n, 1, `${id} stands in one list only`);
      assert.ok(!at.has("mechanics.main") && !all.some((g) => g.tabs.some((x) => x.id === "mechanics.main")), "the lessons are in the training");
    } finally {
      m.stop();
    }
  });

test("a list with any number of pages and folders loses none of them", () => {
  for (let inside = 0; inside <= 4; inside++)
    for (let n = 0; n <= 40; n++) {
      const pages = Array.from({ length: n }, (_, i) => i);
      const { first, rest } = cutList(pages, inside);
      assert.deepEqual([...first, ...rest], pages);
      assert.ok(rest.length === 0 || rest.length >= 3, `${n} pages, ${inside} folders: ${rest.length} behind "More"`);
      assert.ok(first.length + inside + (rest.length ? 1 : 0) <= 9);
    }
});

test('what stood in "More" is gone: the list before it, never an empty one', () => {
  const few = CAREERS.full.map((s) => ({ ...s, tabs: s.id === "career" ? s.tabs.slice(0, 3) : s.tabs }));
  const m = menu(few);
  try {
    assert.equal(m.screen("career").rows.some((x) => x.id === "career+"), false);
    m.ig.level("career+");
    assert.equal(m.ig.homeFront({}), "home/career");
  } finally {
    m.stop();
  }
});

const ways = (m) => [...m.screen("play").el.querySelectorAll(".card")].map((x) => x.getAttribute("data-focus-key"));
test("Play: four ways at most, in their order, whatever plugins bring", () => {
  const at = (sections, o) => {
    const m = menu(sections, o);
    try {
      return ways(m);
    } finally {
      m.stop();
    }
  };
  assert.deepEqual(at(CAREERS.full), ["play/next", "play/ranked.play", "play/career-ui.training", "play/coop"]);
  assert.deepEqual(at(CAREERS.full, { fun: true }), ["play/next", "play/ranked.play", "play/career-ui.training", "play/coop"], "a private match is behind the friends");
  assert.deepEqual(at(CAREERS.manager), ["play/next", "play/career-ui.training", "play/coop"]);
  const cup = { title: "Cup", sub: "", run() {} };
  assert.deepEqual(at(CAREERS.road, { next: null }), ["play/ranked.play", "play/career-ui.training", "play/coop"]);
  assert.deepEqual(at(CAREERS.road, { next: null, cup }), ["play/road", "play/ranked.play", "play/career-ui.training", "play/coop"]);
  assert.deepEqual(at(CAREERS.road, { cup }), ["play/road", "play/ranked.play", "play/career-ui.training", "play/coop"], "the match in some days is in the bar");
  assert.deepEqual(at(CAREERS.road, { cup, today: true }), ["play/next", "play/road", "play/ranked.play", "play/career-ui.training"]);
  for (const o of [{}, { cup: 1 }, { cup: 1, today: true }, { next: null, cup: 1 }]) assert.ok(waysToPlay({ next: 1, ranked: 1, training: 1, friends: 1, ...o }).length <= 4);
});

test("a page or an entry a plugin wants in Play stands in Competitions, and can be reached", () => {
  const sections = [...CAREERS.full, { id: "ranked-extra", title: "X", icon: "star", order: 99, tabs: [{ id: "extra.page", title: "Extra", order: 1, ingame: { group: "play" } }] }];
  const m = menu(sections, { entries: [{ id: "x.go", menu: "play", title: "Quick game", order: 5, run() {} }] });
  try {
    assert.equal(ways(m).length, 4);
    const rows = m.screen("competitions").rows.map((x) => x.id);
    assert.ok(rows.includes("extra.page"), rows.join());
    assert.equal(rows.at(-1), "plugin/x.go");
  } finally {
    m.stop();
  }
});

test("with friends: one press invites; with somebody to play with it asks for what", () => {
  let m = menu(CAREERS.full);
  try {
    m.screen("play").el.querySelectorAll(".card")[3].onclick();
    assert.deepEqual(m.opened, ["side:coop.side"]);
    m.stop();
    m = menu(CAREERS.full, { fun: true });
    const { rows, key } = m.screen("friends");
    assert.equal(key, "home/friends");
    assert.deepEqual(rows.map((x) => x.id), ["invite", "private"]);
    rows[1].run();
    assert.deepEqual(m.opened, ["private"]);
  } finally {
    m.stop();
  }
});

test("the week in Play: the box opens the calendar, a day opens it on that day", () => {
  const days = [7, 8, 9, 10, 11].map((n, i) => ({ dow: "d", num: String(n), today: !i, crests: [] }));
  const m = menu(CAREERS.full, { days });
  try {
    const { el } = m.screen("play");
    const press = (/** @type {string} */ k) => [...el.querySelectorAll("button")].find((x) => x.getAttribute("data-focus-key") === k).onclick({ stopPropagation() {} });
    press("play/week/3");
    assert.equal(m.ig.day_, "2026-10-10");
    press("play/calendar");
    assert.equal(m.ig.day_, "2026-10-07");
    assert.deepEqual(m.opened, ["hub.season"]);
    const without = menu(CAREERS.full.map((s) => ({ ...s, tabs: s.tabs.filter((x) => x.id !== "hub.season") })), { days });
    assert.equal([...without.screen("play").el.querySelectorAll("button")].some((x) => /^play\/(week|cal)/.test(x.getAttribute("data-focus-key") || "")), false, "no calendar: nothing to press");
    without.stop();
  } finally {
    m.stop();
  }
});

test("a link to the page the lessons once had leads to them in the training", () => {
  const m = menu(CAREERS.full);
  try {
    m.tabs.set("mechanics.main", { id: "mechanics.main", section: "team", title: "Mechanics", action: true });
    let part = "";
    m.ig.screens.set("tab/career-ui.training", { page: { enter: (x) => (part = x) }, draw() {} });
    m.ig.openPage("mechanics.main");
    assert.deepEqual([m.opened.at(-1), part], ["career-ui.training", "mechanics"]);
    assert.ok(!m.ig.groups().some((g) => g.tabs.some((x) => x.id === "mechanics.main")));
  } finally {
    m.stop();
  }
});
