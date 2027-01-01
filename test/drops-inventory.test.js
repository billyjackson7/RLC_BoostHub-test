"use strict";

/**
 * Drops with the real inventory (core/plugins/inventory) and the real garage behind it (car-presets): what comes out
 * belongs to the career, what it costs, and that a decal by code never comes out. Only Rocket League's list is made up.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const M = require("../core/plugins/drops/model");
const I = require("../core/plugins/inventory/model");
const P = require("../core/plugins/inventory/points");
const presets = require("../core/plugins/car-presets/model");
const { Career } = require("../core/kernel/career");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");

const dirOf = (id) => path.join(__dirname, "..", "core", "plugins", id);
const CODE = "00000000000000aa"; // a made-up decal of the player's library, as one by code is

/** a made-up list: 40 items per slot in every quality, and the start set */
const LIST = [];
for (const slot of I.SLOTS) for (let i = 0; i < 40; i++) LIST.push({ slot, id: 10001 + LIST.length, name: `${slot} ${i}`, bodies: [], quality: i % 10, asset: "" });
for (const [slot, ids] of Object.entries(I.START)) for (const id of ids) LIST.push({ slot, id, name: `start ${id}`, bodies: [], quality: 0, asset: "" });

/** o: careerType, economy ("real" or null), list, mode */
function setup(o = {}) {
  const list = o.list || LIST;
  const lists = Object.fromEntries(I.SLOTS.map((s) => [s, list.filter((x) => x.slot === s).map((x) => [x.id, x.name, 0])]));
  const cars = loadMain(dirOf("car-presets"));
  const lk = { SLOTS: presets.FALLBACK_SLOTS, PAINTS: ["None"], items: () => lists, itemIn: (l, id) => (lists[l] || []).find((x) => x[0] === Number(id)) || null, encode: () => "x", decode: () => null };
  require(path.join(dirOf("car-presets"), "main.js"))({ ...cars.ctx, filesDir: tempDir("bh-drops-"), game: { ...cars.ctx.game, get: (_s, n) => (n === "locker" ? lk : undefined) } });

  const shop = loadMain(dirOf("inventory"), { careerType: o.careerType });
  const real = cars.services.get("car-items");
  // (the qualities come from Rocket League's own files, which are not here)
  shop.services.set("car-items", { ...real, list: () => list });
  shop.services.set("car-decals", { list: () => [{ id: CODE }] });
  const inv = shop.services.get("inventory");
  cars.services.set("inventory", inv);

  const main = loadMain(dirOf("drops"), { language: "en", careerType: o.careerType });
  main.services.set("inventory", inv);
  const state = main.newCareer({ economy: "economy" in o ? o.economy : "real", startDate: "2026-01-01", currentDate: "2026-02-02", fixtures: [], events: [], wallet: { balance: 1e8 } });
  state.teams[0].budget = 1e9;
  shop.ctx.game.state = () => state;
  cars.emit("game:career-loaded", { state });
  // the core's own money: a manager's is the club's (the test kit only knows the wallet)
  const c = new Career({ game: { scopeGet: () => null }, currentState: () => state });
  main.ctx.career.money = (n, note, s) => c.money(n, note, s, "drops");
  const mode = (m) => shop.settings.set("mode", m, state);
  mode(o.mode || "own");
  if ((o.mode || "own") === "own") inv.setPoints(state, 9e7);
  return { main, inv, state, cars, mode, d: () => main.ctx.store.get(state), purse: () => inv.points(state) };
}
const goal = (x) => x.main.emit("training:goal", { state: x.state, goal: "heat", played: true });

test("open: the item is the career's, and the garage lets it on the car; twice pays the share", async () => {
  const x = setup();
  goal(x);
  const before = x.inv.items(x.state).length;
  const r = await x.main.invoke("open", { id: 1 });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.twice, false);
  assert.equal(x.inv.owns(x.state, r.item), true);
  assert.equal(x.inv.items(x.state).length, before + 1);
  assert.deepEqual(x.inv.items(x.state).find((y) => y.id === r.item.id), { kind: "game", slot: r.item.slot, id: r.item.id, from: "drop", date: "2026-02-02" });
  const wear = (id) => x.cars.invoke("save", { active: 0, presets: [{ id: "p1", name: "A", items: { [r.item.slot]: { id, paint: 0 } } }] });
  const other = LIST.find((y) => y.slot === r.item.slot && !x.inv.owns(x.state, { ...y, kind: "game" }));
  assert.equal((await wear(other.id)).data.presets[0].items[r.item.slot], undefined, "another one stays locked");
  assert.equal((await wear(r.item.id)).data.presets[0].items[r.item.slot].id, r.item.id);

  for (const y of x.inv.pool()) x.inv.add(x.state, y, { from: "shop" });
  M.give(x.d(), "import", "cup", "2026-02-02");
  const had = x.purse();
  const again = await x.main.invoke("open", { id: 2 });
  assert.equal(again.twice, true);
  assert.equal(again.money, Math.round(x.inv.worth(again.item) * 0.3));
  assert.equal(x.purse(), had + again.money);
  assert.equal(x.d().waiting.length, 0);
});

test("a week's drops, and the next week again; buying: paid once, twenty a week", async () => {
  const x = setup();
  goal(x);
  goal(x);
  assert.equal(x.d().waiting.length, 1);
  for (let i = 0; i < 21; i++) {
    const v = await x.main.invoke("view");
    const had = x.purse();
    const r = await x.main.invoke("buy", { ...v.shop[0], left: v.left });
    assert.equal(r.ok, i < 20);
    assert.equal(x.purse(), had - (i < 20 ? v.shop[0].price : 0));
  }
  x.state.currentDate = "2026-02-09";
  goal(x);
  assert.equal(x.d().waiting.length, 22);
  assert.equal((await x.main.invoke("view")).left, 20);
});

test("all, own, all, own: nothing is counted or shown in between, what waits and what is owned stays", async () => {
  const x = setup({ mode: "all" });
  const empty = JSON.stringify(x.state);
  goal(x);
  assert.ok(!(x.main.snapshot(x.state) || {}).waiting);
  assert.equal(JSON.stringify(x.state), empty);
  await assert.rejects(x.main.invoke("view"));
  x.mode("own");
  goal(x);
  x.state.currentDate = "2026-02-09";
  goal(x);
  const got = await x.main.invoke("open", { id: 1 });
  x.mode("all");
  assert.ok(!(x.main.snapshot(x.state) || {}).waiting);
  x.state.currentDate = "2026-02-16";
  goal(x);
  x.mode("own");
  assert.deepEqual(x.main.snapshot(x.state), { waiting: 1 });
  assert.equal(x.inv.owns(x.state, got.item), true);
});

test("the real pool: a decal by code never comes out, nor the start set; every chance is the draw's", async () => {
  const x = setup();
  assert.equal(x.inv.owns(x.state, { kind: "decal", id: CODE }), true, "it is in the player's library");
  const pool = x.inv.pool();
  const ids = new Set(pool.map((y) => y.id));
  const frozen = JSON.stringify(pool);
  for (const g of M.GRADES) {
    const list = await x.main.invoke("items", { grade: g });
    assert.ok(list.every((y) => y.items.every((it) => it.kind === "game" && ids.has(it.id) && it.name)));
    const v = await x.main.invoke("view");
    assert.deepEqual(v.holds[g], list.map((y) => ({ grade: y.grade, chance: y.chance, n: y.items.length })));
    const hits = {};
    for (let i = 0; i < 1000; i++) {
      const rolls = [(i + 0.5) / 1000, (i * 0.618) % 1];
      const it = M.draw(g, pool, () => rolls.shift());
      assert.ok(ids.has(it.id) && it.id !== CODE && !I.STARTERS.has(it.id));
      hits[it.grade] = (hits[it.grade] || 0) + 1;
    }
    assert.deepEqual(hits, Object.fromEntries(v.holds[g].map((y) => [y.grade, y.chance])));
  }
  assert.equal(x.inv.pool(), pool);
  assert.equal(JSON.stringify(pool), frozen, "the inventory's own array: never changed");
});

test("the shop's prices: affordable next to the wages, and never a way to earn, in all four careers", async () => {
  // a week's money in dollars of the real economy (inventory/README.md): a beginner's contract, a club's wage budget
  const cases = [
    { careerType: "player", economy: "real", week: 550 },
    { careerType: "player", economy: null, week: 5500 },
    { careerType: "manager", economy: "real", week: 9100 },
    { careerType: "manager", economy: null, week: 9100 * I.PROSPECT.club },
  ];
  for (const o of cases) {
    const x = setup(o);
    const eco = { scale: o.economy ? 1 : I.PROSPECT[o.careerType === "manager" ? "club" : "player"], manager: o.careerType === "manager" };
    const what = `${o.careerType} ${o.economy || "prospect"}`;
    const v = await x.main.invoke("view");
    assert.deepEqual(v.shop.map((y) => y.grade), M.GRADES, what);
    assert.ok(P.costOf(v.shop[0].price, eco) < o.week * 0.75, `${what}: the small one is less than a week's money`);
    assert.ok(v.shop.every((y, i) => !i || y.price > v.shop[i - 1].price));
    for (const s of v.shop) {
      const back = M.odds(s.grade, x.inv.pool()).reduce((n, y) => n + (y.chance / 1000) * (y.items.reduce((m, it) => m + M.refund(x.inv.worth(it)), 0) / y.items.length), 0);
      assert.ok(back < s.price * 0.3, `${what}: who owns everything gets ${back} back for ${s.price}`);
    }
    // paid in BoostPoints, never in money
    const had = [x.state.wallet.balance, x.state.teams[0].budget];
    assert.equal((await x.main.invoke("buy", { ...v.shop[0], left: v.left })).ok, true);
    const now = [x.state.wallet.balance, x.state.teams[0].budget];
    assert.deepEqual([...now, x.purse()], [...had, 9e7 - v.shop[0].price], what);
  }
});

test("the page with the real pool: the odds, everything that can be in it, and 8000 items stay quick", async () => {
  const big = Array.from({ length: 8000 }, (_, i) => ({ slot: I.SLOTS[i % I.SLOTS.length], id: 20000 + i, name: `item ${i}`, bodies: [], quality: i % 7, asset: "" }));
  const x = setup({ list: big });
  goal(x);
  const win = loadWindow(dirOf("drops"), { ingame: true, language: "en", snapshot: x.main.snapshot(x.state), invoke: (a, p) => x.main.invoke(a, p) });
  try {
    win.ctx.ui.select("drops.main");
    const el = await win.ingame.render("drops.main");
    assert.equal(byKey(el, "drops/go").length, 1);
    assert.match(text(el), /62 %/);
    const t0 = performance.now();
    for (let i = 0; i < 10; i++) await x.main.invoke("view");
    assert.ok((performance.now() - t0) / 10 < 100, "far from a noticeable wait");
  } finally {
    win.restore();
  }
});
