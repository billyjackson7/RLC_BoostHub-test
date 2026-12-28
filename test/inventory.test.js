"use strict";

// The item shop and the player's own inventory (core/plugins/inventory): the service the rest of BoostHub asks, the
// shop's offers, buying, switching over in a running career, and the guard in car-presets. No game, no save of anybody.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const M = require("../core/plugins/inventory/model");
const presets = require("../core/plugins/car-presets/model");
const World = require("../core/plugins/together/world");
const { loadMain, loadWindow, text } = require("../sdk/testing");

const DIR = path.join(__dirname, "..", "core", "plugins", "inventory");
const MINE = "0123456789abcdef";

/** a made-up catalogue: 40 items per slot, every grade, and what is no item */
function items() {
  const out = [];
  let id = 10000;
  for (const slot of M.SLOTS) for (let i = 0; i < 40; i++) out.push({ slot, id: ++id, name: `${slot} ${i}`, bodies: slot === "decal" ? [[23], [4284], [777], []][i % 4] : [], quality: i % 10, asset: "" });
  for (const [slot, ids] of Object.entries(M.START)) for (const x of ids) out.push({ slot, id: x, name: `start ${x}`, bodies: [], quality: 0, asset: "" });
  out.push({ slot: "body", id: 3138, name: "Geheimnis Gegenstand", bodies: [], quality: 2, asset: "body_genericmystery" }, { slot: "wheels", id: 5366, name: "Import-Drop", bodies: [], quality: 4, asset: "" });
  return out;
}
const LIST = items();

function start(o = {}) {
  const main = loadMain(DIR, o);
  main.services.set("car-items", { list: () => o.list || LIST, worn: () => o.worn || [] });
  main.services.set("car-decals", { list: () => [{ id: MINE }] });
  const state = main.newCareer({ economy: "real", startDate: "2026-01-01", ...o.career });
  return { main, state, inv: main.services.get("inventory") };
}

test("everything is yours by default: nothing changes, nothing is written into the save", async () => {
  const { main, state, inv } = start();
  assert.equal(inv.mode(state), "all");
  assert.equal(inv.owns(state, { kind: "game", slot: "wheels", id: 10099 }), true);
  assert.deepEqual(await main.invoke("view"), { mode: "all" });
  assert.deepEqual(inv.items(state), []);
  assert.equal((await main.invoke("buy", { id: 10099 })).ok, false);
  assert.equal(inv.mode(null), "all");
});

test("an own inventory: the start set, player-made decals, add and twice", () => {
  const { main, state, inv } = start();
  main.settings.set("mode", "own", state);
  assert.equal(inv.mode(state), "own");
  for (const [slot, ids] of Object.entries(M.START)) for (const id of ids) assert.equal(inv.owns(state, { kind: "game", slot, id }), true, `${slot} ${id}`);
  assert.equal(inv.owns(state, { kind: "game", slot: "accent", id: 270 }), true, "the accent wears the finishes");
  const it = { kind: "game", slot: "wheels", id: 10099, paint: 3 };
  assert.equal(inv.owns(state, it), false);
  assert.deepEqual(inv.add(state, it, { from: "drop" }), { ok: true, twice: false });
  assert.deepEqual(inv.add(state, { ...it, paint: 0 }, { from: "drop" }), { ok: true, twice: true }, "paint does not count");
  assert.equal(inv.owns(state, it), true);
  assert.deepEqual(inv.items(state).find((x) => x.id === 10099), { kind: "game", slot: "wheels", id: 10099, from: "drop", date: state.currentDate });
  assert.equal(inv.owns(state, { kind: "decal", id: MINE }), true, "their own decal is always theirs");
  assert.equal(inv.owns(state, { kind: "decal", id: "ffffffffffffffff" }), false);
  assert.deepEqual(inv.add(state, { kind: "decal", id: "ffffffffffffffff" }), { ok: true, twice: false });
  assert.equal(inv.owns(state, { kind: "decal", id: "ffffffffffffffff" }), true);
  assert.deepEqual(inv.add(state, { kind: "game", slot: "nonsense", id: 5 }), { ok: false, twice: false });
  // back to "all" and over again: nothing is lost
  main.settings.set("mode", "all", state);
  assert.equal(inv.owns(state, { kind: "game", slot: "goal", id: 1 }), true);
  main.settings.set("mode", "own", state);
  assert.equal(inv.owns(state, it), true);
});

test("the pool: real items with a grade, without the start set and Rocket League's stand-ins", () => {
  const { inv } = start();
  const pool = inv.pool();
  assert.equal(pool.length, 440);
  assert.ok(pool.every((x) => x.kind === "game" && M.GRADES.includes(x.grade) && M.SLOTS.includes(x.slot)));
  assert.ok(!pool.some((x) => M.STARTERS.has(x.id) || x.id === 3138 || x.id === 5366));
  const plain = M.gradeOf({ slot: "wheels", id: 5, quality: null });
  assert.equal(M.gradeOf({ slot: "wheels", id: 5, quality: null }), plain, "without the game's list a grade stays the same");
});

test("prices: by grade, by economy, the club pays more", () => {
  const { state, inv } = start();
  const by = (/** @type {string} */ g) => inv.worth(inv.pool().find((/** @type {any} */ x) => x.grade === g && x.slot === "wheels"));
  assert.deepEqual(M.GRADES.map(by), [50, 120, 300, 900, 2500, 8000]);
  state.economy = null;
  assert.equal(by("import"), 36000);
  assert.equal(M.priceOf("wheels", "import", { manager: true }), 4500);
  assert.equal(inv.worth({ kind: "game", slot: "wheels", id: 1 }), 0, "not in this Rocket League");
  assert.ok(inv.worth({ kind: "decal", id: MINE }) > 0);
});

test("the shop: the same day the same offers, featured ones stay three days, never the same item twice", () => {
  const shelf = M.shelves(M.poolOf(LIST));
  const at = (/** @type {string} */ d, seed = "a") => M.shopOn(shelf, seed, d);
  assert.deepEqual(at("2026-03-01"), at("2026-03-01"));
  assert.notDeepEqual(at("2026-03-01").daily, at("2026-03-01", "b").daily, "another career, another shop");
  let turns = 0;
  for (let i = 1; i < 28; i++) {
    const d = (/** @type {number} */ n) => `2026-02-${String(n).padStart(2, "0")}`;
    const s = at(d(i));
    const all = [...s.featured, ...s.daily];
    assert.equal(s.featured.length, 4);
    assert.equal(s.daily.length, 6);
    assert.equal(new Set(all.map((x) => x.id)).size, 10);
    assert.ok(s.featured.every((x) => x.days >= 1 && x.days <= 3 && x.until >= d(i)));
    assert.ok(s.daily.every((x) => x.days === 1 && x.until === d(i)));
    const next = at(d(i + 1));
    assert.notDeepEqual(next.daily.map((x) => x.id), s.daily.map((x) => x.id));
    if (next.featured[0].until === s.featured[0].until) assert.deepEqual(next.featured.map((x) => x.id), s.featured.map((x) => x.id));
    else (turns++, assert.equal(s.featured[0].days, 1));
  }
  assert.ok(turns >= 8 && turns <= 9);
  assert.deepEqual(M.shopOn(M.shelves([]), "a", "2026-03-01"), { featured: [], daily: [] });
});

test("buying: only what is offered, only with the money, once", async () => {
  const { main, state, inv } = start({ career: { wallet: { balance: 100000 } } });
  main.settings.set("mode", "own", state);
  const v = await main.invoke("view");
  const x = v.daily[0];
  assert.equal((await main.invoke("buy", { id: 1 })).why, "gone");
  const r = await main.invoke("buy", { id: x.id });
  assert.equal(r.ok, true);
  assert.equal(state.wallet.balance, 100000 - x.price);
  assert.equal(inv.owns(state, x), true);
  assert.equal(r.view.daily[0].owned, true, "it stays on the shelf as yours");
  assert.equal((await main.invoke("buy", { id: x.id })).why, "twice");
  state.wallet.balance = 0;
  assert.equal((await main.invoke("buy", { id: v.daily[1].id })).why, "money");
  assert.equal(state.wallet.balance, 0);
});

test("buying as a manager: the club never goes into debt for it", async () => {
  const { main, state } = start({ careerType: "manager" });
  main.settings.set("mode", "own", state);
  state.teams[0].budget = 5;
  const v = await main.invoke("view");
  assert.equal(v.club, true);
  assert.equal((await main.invoke("buy", { id: v.daily[0].id })).why, "money");
  assert.equal(state.teams[0].budget, 5);
});

test("switching over in a running career: what the presets wear is kept, then the player chooses once", async () => {
  const { main, state, inv } = start({ worn: [{ slot: "wheels", id: 10099 }, { slot: "accent", id: 10241 }] });
  inv.add(state, { kind: "game", slot: "boost", id: 10130 }, { from: "drop" });
  main.settings.set("mode", "own", state);
  const v = await main.invoke("view");
  assert.equal(v.picked, false);
  assert.ok(v.own.includes(10099) && v.own.includes(10241) && v.own.includes(10130));
  const r = await main.invoke("keep", { items: [{ slot: "wheels", id: 10099 }, { slot: "goal", id: 10380 }, { slot: "goal", id: 999999 }] });
  assert.equal(r.view.picked, true);
  const has = (/** @type {number} */ id) => inv.owns(state, { kind: "game", id });
  assert.deepEqual([10099, 10380, 10130, 23, 10241, 999999].map(has), [true, true, true, true, false, false]);
  assert.equal((await main.invoke("keep", { items: [] })).ok, false, "only once");
});

test("a new career with an own inventory has nothing to choose", async () => {
  const { main, state, inv } = start();
  assert.equal(inv.configureNew(state, { mode: "all" }), false);
  assert.equal(inv.mode(state), "all");
  assert.equal(inv.configureNew(state, { mode: "own" }), true);
  assert.equal((await main.invoke("view")).picked, true);
});

test("the garage's guard: what is not owned falls back, what a preset wears already stays", () => {
  const before = presets.normalise({ presets: [{ id: "p1", items: { wheels: { id: 1 }, boost: { id: 2 } } }, { id: "p2", items: { goal: { id: 3 } } }] }, null);
  const next = presets.normalise({ presets: [{ id: "p1", items: { wheels: { id: 50 }, boost: { id: 2 }, goal: { id: 3 }, trail: { id: 51 } }, orange: { wheels: { id: 9 }, topper: { id: 52 } } }, { id: "p2", items: {} }] }, null);
  const r = presets.keepOwned(next, before, (_slot, id) => id === 9);
  assert.equal(r.locked, 3);
  assert.deepEqual(r.data.presets[0].items, { wheels: { id: 1, paint: 0 }, boost: { id: 2, paint: 0 }, goal: { id: 3, paint: 0 } });
  assert.deepEqual(r.data.presets[0].orange, { wheels: { id: 9, paint: 0 } });
  assert.equal(presets.keepOwned(next, before, () => true).data, next);
});

test("a career together: the host decides, everybody keeps their own items", () => {
  const { state } = start();
  const host = { ...state, fixtures: [], events: [], rlcCore: { settings: { inventory: { mode: "own" } }, plugins: { inventory: { v: 1, data: { own: { 5: {} } } } } } };
  const member = { ...structuredClone(state), rlcCore: { plugins: { inventory: { v: 1, data: { own: { 7: {} } } } } } };
  World.settle(member, World.worldOf(host), 11);
  assert.equal(member.rlcCore.settings.inventory.mode, "own");
  assert.deepEqual(member.rlcCore.plugins.inventory.data.own, { 7: {} });
  host.rlcCore.settings = {};
  World.settle(member, World.worldOf(host), 11);
  assert.equal(member.rlcCore.settings.inventory.mode, "all");
});

test("the page: hidden by default; offers, a purchase, and choosing what to keep", async () => {
  const { main, state } = start({ career: { wallet: { balance: 1000000 } } });
  for (const mode of ["all", "own"]) {
    main.settings.set("mode", mode, state);
    if (mode === "own") await main.invoke("keep", { items: [] });
    const win = loadWindow(DIR, { ingame: true, language: "en", snapshot: main.snapshot(state), invoke: (a, p) => main.invoke(a, p) });
    try {
      assert.equal(win.tabs.get("inventory.shop").visible(), mode === "own");
      if (mode === "all") continue;
      const el = await win.ingame.render("inventory.shop");
      const v = await main.invoke("view");
      const said = text(el);
      for (const x of [...v.featured, ...v.daily]) assert.ok(said.includes(x.name), x.name);
      assert.ok(said.includes("Featured") && said.includes("Daily"), said);
      const before = state.wallet.balance;
      win.byKey(el, "inv/buy")[0].click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(state.wallet.balance, before - v.featured[0].price);
    } finally {
      win.restore();
    }
  }
});
