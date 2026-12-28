"use strict";

// The menu inside Rocket League asks for the career's facts several times a second and moves a light through its lists:
// neither may go through a whole season or make the page work out its layout every time.
const test = require("node:test");
const assert = require("node:assert/strict");
const activate = require("../core/plugins/ingame/ui/base.js");

/** the part of the page base.js needs; the rows say how often somebody asked where they are */
function page() {
  const asked = { spots: 0 };
  const observers = [];
  const node = (tag, attrs, ...kids) => {
    const on = new Set();
    return {
      tag, attrs: attrs || {}, kids: kids.flat(), style: {}, isConnected: true, size: 57,
      classList: { toggle: (c, x) => (x ? on.add(c) : on.delete(c)), contains: (c) => on.has(c) },
      get offsetTop() { asked.spots++; return this.top || 0; },
      get offsetHeight() { return this.size; },
      contains(x) { return x === this; },
      append(...x) { this.kids.push(...x); },
      addEventListener(type, fn) { this["on" + type] = fn; },
    };
  };
  const RLC = { news: 0, career: { ident: () => ({ name: "Me", ovr: "88", club: "Us" }) } };
  const old = { document: global.document, RLC: global.RLC, ResizeObserver: global.ResizeObserver, requestAnimationFrame: global.requestAnimationFrame };
  global.document = { documentElement: { classList: { contains: (c) => c === "rlc-ingame" } }, querySelector: () => null, querySelectorAll: () => [], body: { append() {} } };
  global.RLC = RLC;
  global.ResizeObserver = class { constructor(fn) { observers.push(fn); } observe() {} };
  global.requestAnimationFrame = () => 0;
  let lang = "en";
  const games = { S: { career: null }, fmtDate: (d) => `${lang} ${d}` };
  const ctx = {
    dom: { h: node }, t: (x) => (typeof x === "object" ? x.en : x), icon: () => null, ui: {}, log: { warn() {} }, input: { pointer: true },
    i18n: { language: () => lang }, invoke: async () => null,
    game: { snapshot: () => games.S, has: (n) => n in games, get: (n) => games[n] },
  };
  activate(ctx);
  return { ig: ctx.ig, RLC, games, asked, observers, language: (l) => (lang = l), done: () => Object.assign(global, old) };
}

/** a career whose fixtures count how often somebody goes through them */
function career() {
  const seen = { n: 0 };
  const fixtures = [{ homeId: 1, awayId: 2, date: "2026-02-09", eventId: "e" }, { homeId: 3, awayId: 1, date: "2026-02-04", eventId: "e" }, { homeId: 2, awayId: 3, date: "2026-02-02", eventId: "e" }];
  return {
    seen,
    c: {
      mode: "player", currentDate: "2026-02-01", userPlayerId: 9, userTeamId: 1, wallet: { balance: 100 }, teams: [{ id: 1, name: "Us" }, { id: 2, name: "Two" }, { id: 3, name: "Three" }],
      get fixtures() { seen.n++; return fixtures; },
    },
  };
}

test("menu facts: the next match is looked for once, until something about the career changed", () => {
  const p = page();
  try {
    assert.equal(p.ig.facts(), null, "no career");
    const { c, seen } = career();
    p.games.S = { career: c };
    assert.deepEqual([p.ig.facts().next.name, p.ig.facts().next.days], ["Three", 3]);
    for (let i = 0; i < 50; i++) p.ig.facts();
    assert.equal(seen.n, 1);
    // what costs nothing is always as it is now
    c.wallet.balance = 70;
    p.RLC.career.ident = () => ({ name: "Me", ovr: "89", club: "Us" });
    assert.deepEqual([p.ig.facts().money, p.ig.facts().ovr, seen.n], [70, "89", 1]);
    // news from the main process, another day, another language, a friend's career: looked for again
    p.RLC.news++;
    p.ig.facts();
    assert.equal(seen.n, 2);
    c.currentDate = "2026-02-02";
    assert.equal(p.ig.facts().next.days, 2);
    p.language("de");
    assert.equal(p.ig.facts().next.date, "de 2026-02-04");
    p.ig.theirs = (f) => f.homeId === 3;
    assert.equal(p.ig.facts().next.name, "Two");
    // another state of the career
    p.games.S = { career: { ...career().c, fixtures: [] } };
    assert.equal(p.ig.facts().next, null);
  } finally {
    p.done();
  }
});

test("menu list: a step through the list asks nobody where the rows are; a row that grew is measured", () => {
  const p = page();
  try {
    const el = p.ig.menuList([1, 2, 3].map((id) => ({ id, title: "Row " + id, run() {} })));
    const [light, ...rows] = el.kids;
    rows.forEach((r, i) => (r.top = i * 60));
    const go = (i) => el.onfocusin({ target: rows[i] });
    go(0);
    const once = p.asked.spots;
    for (const i of [1, 2, 1, 0, 2]) go(i);
    assert.equal(p.asked.spots, once);
    assert.deepEqual([light.style.transform, light.style.height], ["translateY(120px)", "57px"]);
    rows[1].size = 78;
    rows[2].top = 141;
    p.observers.forEach((fn) => fn());
    assert.deepEqual([light.style.transform, light.style.height], ["translateY(141px)", "57px"], "the light goes along");
    go(1);
    assert.equal(light.style.height, "78px");
  } finally {
    p.done();
  }
});

test("menu list: a list that was not on the page yet is measured when it is", () => {
  const p = page();
  try {
    const el = p.ig.menuList([1, 2].map((id) => ({ id, title: "Row " + id, run() {} })));
    const [light, ...rows] = el.kids;
    rows.forEach((r) => (r.isConnected = false));
    el.onfocusin({ target: rows[1] });
    assert.equal(light.style.transform, undefined);
    rows.forEach((r, i) => ((r.isConnected = true), (r.top = i * 60)));
    p.observers.forEach((fn) => fn());
    assert.equal(light.style.transform, "translateY(60px)");
  } finally {
    p.done();
  }
});
