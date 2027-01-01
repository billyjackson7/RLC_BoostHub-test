"use strict";

// The item shop and the player's own inventory (core/plugins/inventory): the service the rest of BoostHub asks, the
// shop's offers, buying, switching over in a running career, and the guard in car-presets. No game, no save of anybody.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const M = require("../core/plugins/inventory/model");
const B = require("../core/plugins/inventory/points");
const presets = require("../core/plugins/car-presets/model");
const World = require("../core/plugins/together/world");
const fs = require("fs");
const crypto = require("crypto");
const { loadMain, loadWindow, text } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");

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
  assert.equal((await main.invoke("view")).mode, "all");
  const before = JSON.stringify(state);
  assert.deepEqual(inv.items(state), []);
  inv.worth(LIST[0]);
  inv.pool();
  main.snapshot(state);
  assert.equal(JSON.stringify(state), before, "an old save stays as it is");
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
  const { main, inv } = start();
  const pool = inv.pool();
  assert.equal(pool.length, 440);
  assert.ok(pool.every((x) => x.kind === "game" && M.GRADES.includes(x.grade) && M.SLOTS.includes(x.slot)));
  assert.ok(!pool.some((x) => M.STARTERS.has(x.id) || x.id === 3138 || x.id === 5366));
  assert.equal(inv.pool(), pool, "the same array, so the drops can keep what they sorted");
  main.services.set("car-items", { list: () => LIST.map((x) => ({ ...x })), worn: () => [] });
  assert.equal(inv.pool(), pool, "read anew, nothing changed");
  main.services.set("car-items", { list: () => LIST.slice(1), worn: () => [] });
  assert.equal(inv.pool().length, 439, "another Rocket League, another pool");
  main.services.delete("car-items");
  assert.equal(inv.pool().length, 439);
  const none = loadMain(DIR).services.get("inventory");
  assert.equal(none.pool(), none.pool());
  assert.deepEqual(none.pool(), []);
  const plain = M.gradeOf({ slot: "wheels", id: 5, quality: null });
  assert.equal(M.gradeOf({ slot: "wheels", id: 5, quality: null }), plain, "without the game's list a grade stays the same");
});

test("prices: by grade, by economy, the club pays more", () => {
  const { state, inv } = start();
  const by = (/** @type {string} */ g) => inv.worth(inv.pool().find((/** @type {any} */ x) => x.grade === g && x.slot === "wheels"));
  assert.deepEqual(M.GRADES.map(by), [500, 1500, 4000, 12000, 40000, 150000]);
  state.economy = null;
  assert.equal(by("import"), 12000, "the same BoostPoints in every economy");
  assert.equal(M.priceOf("wheels", "import", { manager: true }), 6000);
  assert.equal(inv.worth({ kind: "game", slot: "wheels", id: 1 }), 0, "not in this Rocket League");
  assert.ok(inv.worth({ kind: "decal", id: MINE }) > 0);
});

test("the shop: the same day the same offers; limited two weeks, weekly from Monday to Sunday, daily a day; nothing twice", () => {
  const shelf = M.shelves(M.poolOf(LIST));
  const at = (/** @type {string} */ d, seed = "a", n = 0) => M.shopOn(shelf, seed, d, n);
  const ids = (/** @type {any[]} */ l) => l.map((x) => x.id);
  assert.deepEqual(at("2026-03-01"), at("2026-03-01"));
  assert.notDeepEqual(at("2026-03-01").daily, at("2026-03-01", "b").daily, "another career, another shop");
  assert.notDeepEqual(ids(at("2026-03-01", "a", 1).daily), ids(at("2026-03-01").daily), "a new selection");
  assert.deepEqual(at("2026-03-01", "a", 1).weekly, at("2026-03-01").weekly);
  let turns = 0;
  for (let i = 1; i < 28; i++) {
    const d = (/** @type {number} */ n) => `2026-02-${String(n).padStart(2, "0")}`; // the 2nd is a Monday
    const s = at(d(i));
    const all = [...s.limited, ...s.weekly, ...s.daily];
    assert.deepEqual([s.limited.length, s.weekly.length, s.daily.length], [5, 8, 8]);
    assert.equal(new Set(ids(all)).size, 21);
    assert.equal(new Set(s.limited.map((x) => x.slot)).size, 5, "five different kinds");
    assert.ok(s.limited.every((x) => ["exotic", "black-market"].includes(x.grade) && M.SHOWY.includes(x.slot) && x.days >= 1 && x.days <= M.LIMITED_DAYS));
    assert.ok(s.weekly.every((x) => !["anthem", "engine"].includes(x.slot) && x.days === ((8 - i % 7) % 7) + 1), `${d(i)}: ${s.weekly[0].days}`);
    assert.ok(s.daily.every((x) => x.days === 1 && x.until === d(i)));
    const next = at(d(i + 1));
    assert.notDeepEqual(ids(next.daily), ids(s.daily));
    if (next.round === s.round) assert.deepEqual(ids(next.limited), ids(s.limited));
    else (turns++, assert.equal(s.limited[0].days, 1));
  }
  assert.ok(turns >= 1 && turns <= 2);
  assert.deepEqual(M.shopOn(M.shelves([]), "a", "2026-03-01").daily, []);
});

test("limited: one out of five, cheaper than ever, and the others are gone until the next five", async () => {
  const { main, state, inv } = start({ career: { wallet: { balance: 1000000 } } });
  main.settings.set("mode", "own", state);
  inv.setPoints(state, 9000000);
  const v = await main.invoke("view");
  assert.ok(v.limited.every((/** @type {any} */ x) => x.price < x.before && !x.taken));
  const [a, b] = v.limited;
  const r = await main.invoke("buy", { id: a.id });
  assert.equal(inv.points(state), 9000000 - a.price);
  assert.equal(state.wallet.balance, 1000000, "money is not touched");
  assert.equal(inv.owns(state, a), true);
  assert.deepEqual(r.view.limited.map((/** @type {any} */ x) => x.taken), [false, true, true, true, true]);
  assert.equal((await main.invoke("buy", { id: b.id })).why, "one");
  state.currentDate = new Date(Date.parse(a.until) + 864e5).toISOString().slice(0, 10);
  const next = await main.invoke("view");
  assert.ok(next.limited.every((/** @type {any} */ x) => !x.taken));
  const free = next.limited.find((/** @type {any} */ x) => !x.owned);
  assert.equal((await main.invoke("buy", { id: free.id })).ok, true);
});

test("a new daily selection: paid once a press, dearer each time, cheap again tomorrow", async () => {
  const { main, state, inv } = start({ career: { wallet: { balance: 10000 } } });
  main.settings.set("mode", "own", state);
  inv.setPoints(state, 100000);
  const prices = [];
  for (let i = 0; i < 5; i++) {
    const v = await main.invoke("view");
    prices.push(v.refresh);
    const was = v.daily.map((/** @type {any} */ x) => x.id);
    const r = await main.invoke("refresh", { price: v.refresh });
    assert.equal(r.ok, true);
    assert.notDeepEqual(r.view.daily.map((/** @type {any} */ x) => x.id), was);
    if (i < 3) assert.equal((await main.invoke("refresh", { price: v.refresh })).why, "again");
  }
  assert.deepEqual(prices, [1000, 2000, 4000, 8000, 8000]);
  assert.equal(inv.points(state), 100000 - 23000);
  state.currentDate = "2026-01-02";
  assert.equal((await main.invoke("view")).refresh, 1000);
  inv.setPoints(state, 50);
  assert.equal((await main.invoke("refresh", { price: 1000 })).why, "points");
});

test("buying: only what is offered, only with the points, once", async () => {
  const { main, state, inv } = start({ career: { wallet: { balance: 100000 } } });
  main.settings.set("mode", "own", state);
  inv.setPoints(state, 1000000);
  const v = await main.invoke("view");
  const x = v.daily[0];
  assert.equal((await main.invoke("buy", { id: 1 })).why, "gone");
  const r = await main.invoke("buy", { id: x.id });
  assert.equal(r.ok, true);
  assert.equal(inv.points(state), 1000000 - x.price);
  assert.deepEqual([r.view.log[0].n, r.view.log[0].from, r.view.points], [-x.price, "shop", 1000000 - x.price]);
  assert.equal(inv.owns(state, x), true);
  assert.equal(r.view.daily[0].owned, true, "it stays on the shelf as yours");
  assert.equal((await main.invoke("buy", { id: x.id })).why, "twice");
  inv.setPoints(state, 0);
  assert.equal((await main.invoke("buy", { id: v.daily[1].id })).why, "points");
  assert.equal(inv.points(state), 0);
});

test("buying as a manager: the club never goes into debt for it", async () => {
  const { main, state, inv } = start({ careerType: "manager", career: { wallet: { balance: 1000000 } } });
  main.settings.set("mode", "own", state);
  state.teams[0].budget = 5;
  const v = await main.invoke("view");
  assert.equal(v.club, true);
  assert.equal((await main.invoke("points", { bp: 1000 })).why, "money");
  assert.deepEqual([state.teams[0].budget, inv.points(state)], [5, 0]);
  // with exactly enough it goes through, one payment (the stand-in career books it on the wallet, the real one on the club)
  const x = v.daily[0];
  const need = Math.ceil(x.price / 100) * 100;
  const cost = B.costOf(need, { manager: true });
  state.teams[0].budget = cost;
  assert.equal((await main.invoke("points", { bp: need })).ok, true);
  assert.equal((await main.invoke("buy", { id: x.id })).ok, true);
  assert.equal(inv.owns(state, x), true);
  assert.equal((await main.invoke("buy", { id: x.id })).why, "twice");
  assert.deepEqual(main.career.money.map((/** @type {any} */ m) => m.amount), [-cost]);
});

test("BoostPoints: one price in every career, only the exchange differs; one way, never below 0", async () => {
  assert.equal(B.worthOf("wheels", "import"), 12000);
  assert.deepEqual([B.costOf(1000), B.costOf(1000, { scale: 10 }), B.costOf(1000, { manager: true })], [10, 100, 50]);
  // cheaper to buy, but what things cost in BP stays (selection, items)
  assert.deepEqual([B.WORTH, B.RATE], [10, 100]);
  for (const eco of [{}, { scale: 10 }, { scale: 30, manager: true }]) assert.ok(B.costOf(B.canBuy(12345, eco), eco) <= 12345);
  const { main, state, inv } = start({ career: { wallet: { balance: 1000 } } });
  assert.equal((await main.invoke("points", { bp: 1000 })).why, "mode", "without an inventory of one's own there is no shop");
  assert.equal(inv.pay(state, 50, "x", "sold"), false);
  main.settings.set("mode", "own", state);
  assert.equal(inv.points(state), 0, "an old save starts with none");
  assert.equal((await main.invoke("points", { bp: 5000 })).ok, true);
  assert.deepEqual([state.wallet.balance, inv.points(state)], [950, 5000]);
  assert.equal((await main.invoke("points", { bp: 95100 })).why, "money", "95,100 BP are $951, one more than there is");
  for (const bp of [0, -500, 99, NaN, 1e12]) assert.equal((await main.invoke("points", { bp })).why, "amount", String(bp));
  assert.equal(inv.pay(state, -5001, "x", "shop"), false);
  assert.equal(inv.points(state), 5000);
  for (let i = 0; i < 40; i++) inv.pay(state, 1, { de: "a", en: "b" }, "sold");
  assert.equal(inv.points(state), 5040);
  assert.equal(main.ctx.store.get(state).bp.log.length, 30);
  assert.equal(inv.setPoints(state, 7), 7);
  main.settings.set("mode", "all", state);
  main.settings.set("mode", "own", state);
  assert.equal(inv.points(state), 7, "they stay while the inventory rests");
});

test("the market: prices move slowly inside their bounds, and what is sold in numbers gets cheaper", () => {
  const x = { slot: "wheels", id: 10099, grade: "import" };
  const worth = B.worthOf(x.slot, x.grade);
  let low = 9, high = 0, last = 0;
  for (let i = 0; i < 400; i++) {
    const date = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    const q = B.quote(x, { seed: "s", date });
    const f = q.price / worth;
    assert.ok(f >= B.LOW - 0.03 && f <= B.HIGH + 0.03, String(f));
    if (last) assert.ok(Math.abs(f - last) < 0.06, "no jumps from one day to the next");
    assert.ok(q.sell < q.price && Math.abs(q.sell / q.price - B.SHARE) < 0.03);
    [low, high, last] = [Math.min(low, f), Math.max(high, f), f];
  }
  assert.ok(high - low > 0.2, "it does move");
  const o = { seed: "s", date: "2026-03-01" };
  assert.ok(B.quote(x, { ...o, wanted: true }).price > B.quote(x, o).price);
  let p = {};
  for (let i = 0; i < 20; i++) p = B.press(p, "import", B.dayNo(o.date));
  assert.ok(Math.abs(B.pressure(p, "import", B.dayNo(o.date)) - 0.3) < 1e-9, "there is a floor");
  assert.ok(B.quote(x, { ...o, pressed: p }).price < B.quote(x, o).price * 0.75);
  assert.equal(B.pressure(p, "import", B.dayNo("2026-04-05")), 0, "it recovers");
  assert.equal(B.pressure(p, "rare", B.dayNo(o.date)), 0, "only that grade");
});

test("the market: buying from others once, selling what is not worn and not just bought", async () => {
  const { main, state, inv } = start({ worn: [{ slot: "wheels", id: 10099 }] });
  main.settings.set("mode", "own", state);
  inv.setPoints(state, 5000000);
  let v = await main.invoke("view");
  assert.equal(v.market.length, 6);
  assert.deepEqual((await main.invoke("view")).market, v.market, "the same all day");
  const x = v.market[0];
  assert.equal((await main.invoke("marketBuy", { id: x.id, price: x.price - 10 })).why, "again");
  const r = await main.invoke("marketBuy", { id: x.id, price: x.price });
  assert.equal(r.ok, true);
  assert.equal(inv.points(state), 5000000 - x.price);
  assert.equal(r.view.market.find((y) => y.id === x.id).sold, true);
  assert.equal((await main.invoke("marketBuy", { id: x.id, price: x.price })).why, "gone");
  const mine = r.view.sell.find((y) => y.id === x.id);
  assert.equal(mine.wait, B.HOLD);
  assert.equal((await main.invoke("marketSell", { id: x.id, price: mine.price })).why, "wait");
  state.currentDate = "2026-01-08";
  v = await main.invoke("view");
  assert.notDeepEqual(v.market.map((y) => y.id), r.view.market.map((y) => y.id), "a new week, new offers");
  // from a drop: sold at once, never something the car wears
  inv.add(state, { kind: "game", slot: "boost", id: 10130 }, { from: "drop" });
  inv.add(state, { kind: "game", slot: "wheels", id: 10099 }, { from: "drop" });
  v = await main.invoke("view");
  const [boost, wheels] = [10130, 10099].map((id) => v.sell.find((y) => y.id === id));
  assert.equal(boost.wait, 0);
  if (wheels) assert.equal((await main.invoke("marketSell", { id: 10099, price: wheels.price })).why, "worn");
  const had = inv.points(state);
  assert.equal((await main.invoke("marketSell", { id: 10130, price: boost.price })).got, boost.price);
  assert.equal(inv.points(state), had + boost.price);
  assert.equal(inv.owns(state, { kind: "game", slot: "boost", id: 10130 }), false);
  assert.equal((await main.invoke("marketSell", { id: 10130, price: boost.price })).why, "gone");
  assert.ok(!(await main.invoke("view")).sell.some((y) => M.STARTERS.has(y.id)), "the start set is not for sale");
});

test("ranked tournaments pay BoostPoints: the table, and the bonus for a week's three best", () => {
  assert.deepEqual([B.payout("ssl", "CHAMPION", null, 5).total, B.payout("bronze", "TOP 32", null, 5).total], [76000, 200]);
  let had = null;
  const run = (finish, week = 5) => {
    const r = B.payout("champion", finish, had, week);
    had = r.slots;
    return r;
  };
  assert.deepEqual([run("TOP 32").total, run("TOP 16").total, run("TOP 16").total], [3000, 14600, 14600]);
  assert.deepEqual([run("TOP 32").bonus, run("CHAMPION").bonus, run("CHAMPION").bonus], [0, 18000, 9000], "only the difference to the worst of the three");
  assert.equal(run("CHAMPION", 6).bonus, 21000, "a new week");
});

test("a finished ranked tournament reaches the purse, not in a career without a shop", async () => {
  const { main, state, inv } = start();
  const over = () => main.emit("ranked-tournament:over", { state, family: "gold", finish: "CHAMPION", forfeited: false });
  over();
  assert.equal(inv.points(state), 0);
  main.settings.set("mode", "own", state);
  over();
  assert.equal(inv.points(state), 5700);
  main.emit("ranked-tournament:over", { state, family: "gold", finish: "CHAMPION", forfeited: true });
  assert.equal(inv.points(state), 5700);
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
  const plain = { ...structuredClone(state), rlcCore: { plugins: {} } };
  World.settle(plain, World.worldOf(host), 11);
  assert.deepEqual(plain.rlcCore, { plugins: {} }, "nothing to decide, nothing written");
});

test("odd questions: no career, no item, half an item", () => {
  const { main, state, inv } = start();
  const odd = [null, undefined, {}, { kind: "game" }, { kind: "game", slot: "wheels", id: "x" }, { kind: "game", slot: "wheels", id: Infinity }, { kind: "decal" }, { kind: "decal", id: "constructor" }, "Fennec", 7];
  for (const x of odd) {
    assert.equal(inv.worth(x), 0);
    assert.equal(inv.owns(state, x), true, "everything is theirs");
    assert.equal(inv.owns(null, x), true);
    assert.equal(inv.add(null, x, { from: "drop" }).ok, false);
  }
  main.settings.set("mode", "own", state);
  for (const x of odd) {
    assert.equal(inv.owns(state, x), false);
    assert.equal(inv.add(state, x).ok, false);
  }
  assert.equal(inv.owns(state, { kind: "game", slot: "body", id: 0 }), true, "their own item in Rocket League");
  assert.deepEqual(inv.add(state, { kind: "decal", id: MINE }), { ok: true, twice: true }, "their own decal was there already");
  // no career open
  const closed = loadMain(DIR);
  closed.services.set("car-items", { list: () => LIST });
  const i = closed.services.get("inventory");
  assert.equal(i.worth(i.pool().find((/** @type {any} */ x) => x.grade === "import" && x.slot === "wheels")), 12000);
  assert.deepEqual([i.mode(undefined), i.items(null)], ["all", []]);
});

// ------------------------------------------------------------------ together with the real garage (car-presets)

const CARS = path.join(DIR, "..", "car-presets");
/** both plugins on one career, with a game that has an item list; before(ctx): what is on this PC already */
function garage(o = {}) {
  const cars = loadMain(CARS);
  const lists = Object.fromEntries(M.SLOTS.map((s) => [s, LIST.filter((x) => x.slot === s).map((x) => [x.id, x.name, 0])]));
  const lk = { SLOTS: presets.FALLBACK_SLOTS, PAINTS: ["None"], items: () => lists, itemIn: (/** @type {string} */ l, /** @type {any} */ id) => (lists[l] || []).find((x) => x[0] === Number(id)) || null, encode: () => "x", decode: () => o.decoded };
  const ctx = { ...cars.ctx, filesDir: o.files || tempDir("bh-inv-"), game: { ...cars.ctx.game, get: (/** @type {string} */ _s, /** @type {string} */ n) => (n === "locker" ? lk : undefined) } };
  require(path.join(CARS, "main.js"))(ctx);
  const main = loadMain(DIR);
  for (const k of ["car-items", "car-decals"]) main.services.set(k, cars.services.get(k));
  cars.services.set("inventory", main.services.get("inventory"));
  const state = main.newCareer({ economy: "real", currentDate: "2026-02-01" });
  cars.emit("game:career-loaded", { state });
  const wears = () => state.rlcCore.plugins["car-presets"].data;
  return { cars, main, state, inv: main.services.get("inventory"), wears, own: () => main.settings.set("mode", "own", state) };
}

test("a decal by code and a free one: theirs in every career and both modes, never sold, never locked", async () => {
  const codes = require("../core/plugins/car-presets/gift-codes");
  const packages = require("../core/plugins/car-presets/gift-package");
  const config = require("../core/plugins/car-presets/gifts.json");
  const GIFT = "00000000000000aa";
  const FREE = "00000000000000bb";
  // a decal nobody drew, redeemed on this PC before the app was started
  const files = tempDir("bh-inv-gift-");
  const { privateKey, publicKey } = crypto.generateKeyPairSync("ed25519");
  const secret = crypto.randomBytes(16);
  const key = crypto.randomBytes(32);
  const me = codes.account(secret);
  const pack = packages.build({ id: GIFT, kind: "still", name: "Made up", body: 23, hash: "0".repeat(20) }, { "picture.png": Buffer.from("a picture") }, key, privateKey);
  fs.mkdirSync(path.join(files, "gifts"));
  const put = (/** @type {string} */ n, /** @type {any} */ x) => fs.writeFileSync(path.join(files, "gifts", n), Buffer.isBuffer(x) ? x : JSON.stringify(x));
  put("account.json", { v: 1, list: [{ id: me.id, secret: secret.toString("base64"), open: true }] });
  put("owned.json", { v: 1, list: [{ id: GIFT, account: me.id, box: codes.boxFor(me.pub, key), size: pack.length, sha256: packages.sha256(pack) }] });
  put(GIFT + ".bhg", pack);
  const folder = path.join(tempDir("bh-inv-free-"), FREE);
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder, "design.json"), JSON.stringify({ v: 1, id: FREE, name: "Free one", body: 23, side: 512, loop: 6, maps: [{ file: "a.raw", side: 512, kind: "r8" }] }));
  fs.writeFileSync(path.join(folder, "shader.txt"), "vec3 design(vec2 uv, float at, float soft) { return fxMap0(uv).rgb; }");
  fs.writeFileSync(path.join(folder, "a.raw"), Buffer.alloc(512 * 512, 7));
  for (const n of ["still.png", "share.webp", "thumb.png"]) fs.writeFileSync(path.join(folder, n), "x");

  const keys = config.keys;
  config.keys = [publicKey.export({ format: "der", type: "spki" }).subarray(-32).toString("base64")];
  try {
    const g = garage({ files });
    // the first question of all: nothing has read the library yet
    g.own();
    assert.equal(g.inv.owns(g.state, { kind: "decal", id: GIFT }), true);
    assert.equal(g.inv.owns(g.state, { kind: "decal", id: FREE }), false, "the plugin with the free ones is not on yet");
    g.main.services.get("car-decals").designs(path.dirname(folder));
    const other = structuredClone(g.state);
    other.rlcCore = undefined;
    for (const id of [GIFT, FREE]) {
      const it = { kind: "decal", id };
      for (const mode of ["all", "own"])
        for (const s of [g.state, other]) {
          g.main.settings.set("mode", mode, s);
          assert.equal(g.inv.owns(s, it), true, `${id} ${mode}`);
        }
      assert.deepEqual(g.inv.add(g.state, it, { from: "drop" }), { ok: true, twice: true });
      assert.ok(!g.inv.pool().some((/** @type {any} */ x) => String(x.id) === id));
      assert.equal((await g.main.invoke("buy", { id })).why, "gone");
    }
    assert.ok(g.inv.pool().every((/** @type {any} */ x) => x.kind === "game"));
    const v = await g.main.invoke("view");
    assert.ok([...v.limited, ...v.weekly, ...v.daily].every((x) => x.kind === "game"));
    // put on in the garage
    await g.cars.invoke("save", { active: 0, presets: [{ id: "p1", name: "A", items: { body: { id: 23 } }, wrap: { blue: GIFT, orange: FREE } }] });
    assert.deepEqual(g.wears().presets[0].wrap, { blue: GIFT, orange: FREE });
    assert.ok(!g.cars.pushed.some((x) => x.data && x.data.kind === "locked"));
  } finally {
    config.keys = keys;
  }
});

test("the real garage: worn items stay through copies, both teams and codes; what is not owned stays off", async () => {
  const [w1, w2, b1, locked] = [10099, 10100, 10130, 10131];
  const g = garage({ decoded: { version: 4, blue: { items: { 2: { id: 10101, paint: 0 }, 3: { id: b1, paint: 0 } }, colors: null, wheelTeam: 0 }, orange: null } });
  const two = [{ id: "p1", name: "A", items: { body: { id: 23 }, wheels: { id: w1 } }, orange: { boost: { id: b1 } } }, { id: "p2", name: "B", items: { wheels: { id: w2 } } }];
  await g.cars.invoke("save", { active: 1, presets: two, crew: { all: "p2", players: {} } });
  const all = JSON.stringify(g.wears());
  assert.equal(JSON.stringify(g.state).includes('"inventory"'), false, "without the choice nothing is written");
  g.own();
  g.inv.owns(g.state, { kind: "game", slot: "wheels", id: w1 });
  assert.equal(JSON.stringify(g.wears()), all, "nobody's car changes by itself");
  assert.equal((await g.main.invoke("keep", { items: [] })).ok, true);
  assert.equal(g.inv.owns(g.state, { kind: "game", slot: "wheels", id: w1 }), false, "not kept");
  // saved as it is, copied, a new one: what is worn stays valid
  const now = g.wears().presets;
  let v = await g.cars.invoke("save", { active: 0, presets: [...now, { ...now[0], id: undefined, name: "A 2" }, { name: "New", items: {} }] });
  assert.deepEqual(v.data.presets.map((/** @type {any} */ p) => [p.items.wheels && p.items.wheels.id, p.orange && p.orange.boost.id]), [[w1, b1], [w2, null], [w1, b1], [undefined, null]]);
  assert.deepEqual(v.data.crew.all, "p2", "team mates drive on");
  // something locked, on both teams
  const next = structuredClone(v.data.presets);
  next[0].items.boost = { id: locked };
  next[0].orange.boost = { id: 10132 };
  v = await g.cars.invoke("save", { active: 0, presets: next });
  assert.equal(v.data.presets[0].items.boost, undefined);
  assert.equal(v.data.presets[0].orange.boost.id, b1);
  assert.equal(g.cars.pushed.filter((x) => x.data && x.data.kind === "locked").at(-1).data.n, 2);
  const same = structuredClone(v.data.presets);
  same[0].items.boost = same[0].orange.boost = { id: locked };
  v = await g.cars.invoke("save", { active: 0, presets: same });
  assert.deepEqual([v.data.presets[0].items.boost, v.data.presets[0].orange.boost.id], [undefined, b1], "the same locked part on both teams: both as before");
  // a code goes the same way
  const code = await g.cars.invoke("importCode", { code: "abcdefgh1234" });
  assert.equal(code.ok, true);
  assert.deepEqual(code.data.presets[code.index].items, { boost: { id: b1, paint: 0 } }, "the wheels are not theirs, the boost is worn already");
  // everything again, and back: both know what they had
  g.inv.add(g.state, { kind: "game", slot: "boost", id: locked }, { from: "drop" });
  g.main.settings.set("mode", "all", g.state);
  v = await g.cars.invoke("save", { active: 0, presets: next });
  assert.equal(v.data.presets[0].items.boost.id, locked);
  g.own();
  assert.equal(g.inv.owns(g.state, { kind: "game", slot: "boost", id: locked }), true);
  assert.equal(JSON.stringify(g.wears().presets), JSON.stringify(v.data.presets));
});

test("choosing what to keep: not without Rocket League's list, and an unknown worn item stays", async () => {
  const { main, state, inv } = start({ list: [], worn: [{ slot: "wheels", id: 10099 }] });
  main.settings.set("mode", "own", state);
  assert.equal((await main.invoke("keep", { items: [] })).ok, false);
  assert.equal(inv.owns(state, { kind: "game", id: 10099 }), true);
  main.services.set("car-items", { list: () => LIST.filter((x) => x.id !== 10099), worn: () => [] });
  assert.equal((await main.invoke("keep", { items: [] })).ok, true);
  assert.equal(inv.owns(state, { kind: "game", id: 10099 }), true);
});

/** the window with a stand-in for the garage's window part (car-presets/ui.js) */
function windowOf(/** @type {any} */ main, /** @type {any} */ state, o = {}) {
  const win = loadWindow(DIR, { language: "en", snapshot: main.snapshot(state), invoke: (/** @type {string} */ a, /** @type {any} */ p) => main.invoke(a, p), ...o });
  const g = /** @type {any} */ (globalThis);
  g.RLC = g.RLC || {};
  const fold = (/** @type {any} */ x) => String(x).toLowerCase();
  const sorted = Object.fromEntries(M.SLOTS.map((s) => [s, LIST.filter((x) => x.slot === s).map((x) => ({ id: x.id, name: x.name, body: 0, bodies: null, find: fold(x.name) }))]));
  g.RLC.carPresets = { ORDER: [...M.SLOTS, "accent"], slotLabel: (/** @type {string} */ k) => k, itemName: () => "", withPic: (/** @type {any} */ el) => el, fold, catalogue: async () => ({ sorted }) };
  const tried = /** @type {any[]} */ ([]);
  g.RLC.ingame = { tryOn: (/** @type {any} */ x) => tried.push(x) };
  return { win, tried };
}
const beat = () => new Promise((r) => setTimeout(r, 20));

test("what do you keep, with a controller only: every step is a button, back leads out, done once", async () => {
  const { main, state, inv } = start({ worn: [{ slot: "wheels", id: 10099 }] });
  main.settings.set("mode", "own", state);
  const { win, tried } = windowOf(main, state, { ingame: true });
  try {
    const TAB = "inventory.shop";
    let el = await win.ingame.render(TAB);
    const page = win.ingame.page(TAB);
    assert.match(text(el), /What do you keep\?/);
    win.byKey(el, "inv/slot/wheels")[0].click();
    assert.equal(page.sub, "wheels");
    el = await win.ingame.render(TAB);
    const row = (/** @type {number} */ id) => win.byKey(el, "inv/keep/wheels/" + id)[0];
    row(10099).dispatchEvent({ type: "focus" });
    assert.equal(tried.at(-1).id, 10099, "looked at on the own car");
    row(10099).click(); // not kept
    el = await win.ingame.render(TAB);
    row(10100).dispatchEvent({ type: "focus" });
    row(10100).click();
    el = await win.ingame.render(TAB);
    row(376).dispatchEvent({ type: "focus" });
    row(376).click(); // the start set is not to be given away
    win.ingame.ig.screens.get("tab/" + TAB).back();
    assert.equal(page.sub, null);
    el = await win.ingame.render(TAB);
    assert.equal(tried.at(-1), null, "their own car again");
    win.byKey(el, "inv/done")[0].click();
    await beat();
    const has = (/** @type {number} */ id) => inv.owns(state, { kind: "game", id });
    assert.deepEqual([10099, 10100, 376].map(has), [false, true, true]);
    el = await win.ingame.render(TAB);
    assert.match(text(el), /You only get one of them/);
    win.ingame.ig.screens.get("tab/" + TAB).back();
    assert.equal(win.ingame.screen, "home/root");
    // another career starts its own choice
    const next = main.newCareer({ economy: "real", startDate: "2027-01-01" });
    main.settings.set("mode", "own", next);
    await page.load();
    el = await win.ingame.render(TAB);
    win.byKey(el, "inv/done")[0].click();
    await beat();
    assert.deepEqual([10099, 10100].map((id) => inv.owns(next, { kind: "game", id })), [true, false]);
  } finally {
    win.restore();
  }
});

test("the plain window: the first choice and the shop are there too", async () => {
  const { main, state, inv } = start({ career: { wallet: { balance: 1000000 } } });
  main.settings.set("mode", "own", state);
  inv.setPoints(state, 9000000);
  const { win } = windowOf(main, state);
  try {
    const el = win.render("inventory.shop");
    await beat();
    const find = win.byKey(el, "inv/old/find")[0];
    find.value = "goal 3";
    find.dispatchEvent({ type: "input", target: find });
    const hit = LIST.find((x) => x.name === "goal 3");
    win.byKey(el, "inv/old/keep/" + (hit && hit.id))[0].click();
    win.byKey(el, "inv/old/done")[0].click();
    await beat();
    assert.equal(inv.owns(state, { kind: "game", id: hit && hit.id }), true);
    const v = await main.invoke("view");
    win.byKey(el, "inv/old/" + v.daily[0].id)[0].click();
    await beat();
    assert.equal(inv.owns(state, v.daily[0]), true);
  } finally {
    delete (/** @type {any} */ (globalThis).RLC);
    win.restore();
  }
});

test("the car in the arena: an item of the shop is on it while the shop is seen, then the own car again; no new timer", async () => {
  const g = /** @type {any} */ (globalThis);
  const was = { RLC: g.RLC, document: g.document, setInterval: g.setInterval };
  const ticks = /** @type {Function[]} */ ([]);
  const worn = /** @type {any[]} */ ([]);
  const shots = /** @type {string[]} */ ([]), moving = /** @type {any[]} */ ([]);
  let asked = 0;
  g.setInterval = (/** @type {Function} */ fn) => ticks.push(fn);
  g.document = { hidden: false };
  const data = { active: 0, presets: [{ id: "p1", name: "A", items: { body: { id: 23, paint: 0 } } }] };
  const answers = /** @type {any} */ ({ bmState: { alive: true, liveAllowed: true, where: "freeplay", live: { on: true } }, state: { data } });
  g.RLC = {
    invoke: async (/** @type {string} */ _id, /** @type {string} */ a, /** @type {any} */ p) => (asked++, a === "live" ? (worn.push(p.preset.items), { ok: true }) : answers[a]),
    carPresets: { catalogue: async () => ({ slots: M.SLOTS.map((key) => ({ key, list: key, paint: true })) }), LOOK: { sideItems: (/** @type {any} */ p) => ({ ...p.items }) } },
  };
  const ig = { L: () => "", t: String, state: { front: "tab/inventory.shop" }, away: false, career: () => ({ id: 1 }), own: () => ({}), shot: (/** @type {string} */ x) => shots.push(x), item: (/** @type {any} */ x) => moving.push(x), aim() {} };
  const file = path.join(DIR, "..", "ingame", "ui", "p-garage.js");
  const step = async () => (ticks[0](), await beat());
  try {
    delete require.cache[require.resolve(file)];
    require(file)({ ig, ui: {}, log: { warn() {} } });
    assert.equal(ticks.length, 1);
    await step();
    assert.deepEqual(worn.at(-1), { body: { id: 23, paint: 0 } });
    const quiet = asked;
    for (let i = 0; i < 5; i++) await step();
    assert.equal(asked, quiet, "nothing changed: nobody is asked");
    g.RLC.ingame.tryOn({ slot: "wheels", id: 10099, bodies: [] });
    await step();
    assert.equal(worn.at(-1).wheels.id, 10099);
    assert.deepEqual([shots.at(-1), moving], ["shopSide", []], "wheels are seen on the standing car");
    // what does nothing on a standing car is set going, where one sees it, and ends with the next item
    g.RLC.ingame.tryOn({ slot: "goal", id: 10360, bodies: [] });
    await step();
    assert.deepEqual([shots.at(-1), moving.at(-1), worn.at(-1).goal.id], ["shopGoal", { slot: "goal", id: 10360 }, 10360]);
    await step();
    assert.equal(moving.length, 1, "said once");
    g.RLC.ingame.tryOn({ slot: "trail", id: 10340, bodies: [] });
    await step();
    assert.deepEqual([shots.at(-1), moving.at(-1)], ["shopRun", { slot: "trail", id: 10340 }]);
    g.RLC.ingame.tryOn({ slot: "decal", id: 10050, bodies: [4284] });
    await step();
    assert.deepEqual([worn.at(-1).decal.id, worn.at(-1).body.id], [10050, 4284], "on the car it is made for");
    assert.deepEqual([shots.at(-1), moving.at(-1)], ["shop", null], "and the show is over");
    ig.away = true; // the menu is closed, or a match runs
    await step();
    assert.deepEqual(worn.at(-1), { body: { id: 23, paint: 0 } });
    ig.away = false;
    await step();
    assert.equal(worn.at(-1).decal.id, 10050);
    ig.state.front = "home/garage";
    await step();
    assert.deepEqual(worn.at(-1), { body: { id: 23, paint: 0 } });
    assert.equal(data.presets[0].items.body.id, 23);
  } finally {
    Object.assign(g, was);
  }
});

test("the page: there from the start, with a way to switch it on; offers, a purchase, and choosing what to keep", async () => {
  const { main, state, inv } = start({ career: { wallet: { balance: 1000000 } } });
  for (const mode of ["all", "own"]) {
    main.settings.set("mode", mode, state);
    if (mode === "own") inv.setPoints(state, 9000000);
    if (mode === "own") await main.invoke("keep", { items: [] });
    const win = loadWindow(DIR, { ingame: true, language: "en", snapshot: main.snapshot(state), invoke: (a, p) => main.invoke(a, p) });
    try {
      if (mode === "all") {
        const off = await win.ingame.render("inventory.shop");
        assert.ok(text(off).includes("Switch on"), text(off));
        continue;
      }
      const el = await win.ingame.render("inventory.shop");
      const v = await main.invoke("view");
      const said = text(el);
      for (const x of v.limited) assert.ok(said.includes(x.name), x.name);
      for (const part of ["weekly", "daily"]) {
        const other = text(await win.ingame.render("inventory.shop", part));
        for (const x of v[part]) assert.ok(other.includes(x.name), x.name);
      }
      win.ingame.page("inventory.shop").part = "limited";
      const before = inv.points(state);
      win.byKey(el, "inv/buy")[0].click();
      await new Promise((r) => setTimeout(r, 20));
      assert.equal(inv.points(state), before - v.limited[0].price);
      for (const part of ["market", "points"]) assert.ok(text(await win.ingame.render("inventory.shop", part)).includes(part === "market" ? v.market[0].name : "25,000"), part);
    } finally {
      win.restore();
    }
  }
});
