"use strict";

/**
 * Drops: the odds that are shown are the odds of the draw, who gets one for what (never for simulated games), opening
 * (new, twice, an inventory that refuses), the shop, the switch, and the page of the menu. The inventory is a stand-in.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const M = require("../core/plugins/drops/model");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");

const DIR = path.join(__dirname, "..", "core", "plugins", "drops");

const POOL = [
  { kind: "game", slot: "wheels", id: 1, grade: "uncommon" },
  { kind: "game", slot: "wheels", id: 2, paint: 3, grade: "uncommon" },
  { kind: "game", slot: "topper", id: 3, grade: "uncommon" },
  { kind: "game", slot: "boost", id: 4, grade: "rare" },
  { kind: "game", slot: "antenna", id: 5, grade: "rare" },
  { kind: "game", slot: "body", id: 6, grade: "very-rare" },
  { kind: "decal", id: "a9b25f86fcb73823", grade: "very-rare" },
  { kind: "game", slot: "wheels", id: 8, grade: "import" },
  { kind: "game", slot: "goal", id: 9, grade: "exotic" },
  { kind: "decal", id: "00000000000000ff", grade: "black-market" },
];
const WORTH = { uncommon: 100, rare: 300, "very-rare": 800, import: 2000, exotic: 6000, "black-market": 20000 };
const keyOf = (x) => [x.kind, x.slot, x.id, x.paint || 0].join("|");

function stand(o = {}) {
  const have = new Map();
  return {
    have,
    how: o.mode || "own",
    pool: () => o.pool || POOL,
    mode() { return this.how; },
    owns: (_s, x) => have.has(keyOf(x)),
    items: () => [...have.values()],
    worth: (x) => WORTH[POOL.find((y) => keyOf(y) === keyOf(x)).grade],
    add(_s, x, from) {
      assert.equal(from.from, "drop");
      assert.equal("grade" in x, false, "only the fields of the interface");
      if (o.full) return { ok: false, twice: false };
      const twice = have.has(keyOf(x));
      have.set(keyOf(x), x);
      return { ok: true, twice };
    },
  };
}
function setup(o = {}) {
  const main = loadMain(DIR, { language: "en", careerType: o.careerType });
  const inv = o.none ? null : stand(o);
  if (inv) main.services.set("inventory", inv);
  const state = main.newCareer({ startDate: "2026-01-01", fixtures: [], events: [], wallet: { balance: 100000 } });
  return { main, inv, state, d: () => main.ctx.store.get(state) };
}
const game = (home, away, simulated) => ({ homeGoals: home, awayGoals: away, ...(simulated ? { simulated: true } : {}) });
let ids = 1;
/** a best of three the user's club wins or loses, played or simulated */
function play(x, o = {}) {
  const won = o.won !== false;
  const f = { id: ids++, homeId: 1, awayId: 2, bestOf: 3, played: false, games: [], homeWins: 0, awayWins: 0, ...o.fixture };
  x.state.fixtures.push(f);
  x.main.emit("game:match-starting", { state: x.state, args: [f.id, !!o.watch] });
  f.games = [game(won ? 3 : 0, 1, o.simulated), game(won ? 2 : 0, 1, o.simulated)];
  Object.assign(f, { played: true, homeWins: won ? 2 : 0, awayWins: won ? 0 : 2 });
  if (o.gone) x.state.fixtures = x.state.fixtures.filter((y) => y !== f);
  if (!o.quiet) x.main.emit("game:match-finished", { state: x.state, ok: true });
  return f;
}

test("odds: whole tenths that add up to 100 %, for every drop and also with grades nobody has items for", () => {
  for (const pool of [POOL, POOL.filter((x) => x.grade !== "rare"), POOL.filter((x) => ["uncommon", "exotic", "import"].includes(x.grade))])
    for (const g of M.GRADES) {
      const list = M.odds(g, pool);
      assert.equal(list.reduce((n, x) => n + x.chance, 0), 1000, g);
      for (const x of list) assert.ok(Number.isInteger(x.chance) && x.chance > 0 && x.items.length, `${g} ${x.grade}`);
    }
  for (const g of M.GRADES) {
    assert.equal(Object.values(M.CHANCES[g]).reduce((a, b) => a + b, 0), 1000, g);
    assert.equal(M.odds(g, POOL)[0].grade, g, "never less than its own grade");
  }
  assert.deepEqual(M.odds("rare", []), []);
  assert.equal(M.odds("exotic", POOL.slice(0, 5))[0].grade, "rare", "nothing of its grades: the best there is");
});

test("the draw goes by the odds that are shown", () => {
  // every tenth of a per cent once: exactly as many hits as the page says
  for (const g of M.GRADES) {
    const hits = {};
    for (let i = 0; i < 1000; i++) {
      const rolls = [(i + 0.5) / 1000, 0.5];
      const it = M.draw(g, POOL, () => rolls.shift());
      hits[it.grade] = (hits[it.grade] || 0) + 1;
    }
    assert.deepEqual(hits, Object.fromEntries(M.odds(g, POOL).map((x) => [x.grade, x.chance])), g);
  }
  assert.deepEqual(M.draw("rare", POOL, () => 0.3), M.draw("rare", [...POOL].reverse(), () => 0.3), "the pool's order does not matter");
});

test("the shop's price is always above what comes back for items one owns already", () => {
  const worth = (x) => WORTH[x.grade];
  for (const g of M.GRADES) {
    const mean = M.odds(g, POOL).reduce((n, x) => n + (x.chance / 1000) * worth(x), 0);
    assert.ok(M.price(g, POOL, worth) > mean, g);
  }
  assert.equal(M.price("rare", [], worth), 0);
  assert.equal(M.refund(1000), 300);
  assert.equal(M.refund(1), 1);
});

test("a series won in Rocket League gives a drop, two a week at most", () => {
  const x = setup();
  play(x);
  assert.deepEqual(x.d().waiting.map((w) => [w.grade, w.from]), [["uncommon", "series"]]);
  assert.equal(x.main.pushed.at(-1).name, "got");
  play(x);
  play(x);
  assert.equal(x.d().waiting.length, 2);
  x.state.currentDate = "2026-01-05"; // the next Monday
  play(x);
  assert.equal(x.d().waiting.length, 3);
});

test("no drop for a lost, watched, simulated or ranked match, nor for a try-out", () => {
  const x = setup();
  play(x, { won: false });
  play(x, { watch: true });
  play(x, { simulated: true });
  play(x, { fixture: { rlcRanked: {} } });
  play(x, { fixture: { rlcTrial: {} } });
  play(x, { fixture: { homeId: 2, awayId: 3 } });
  // simulated days: matches that never started in Rocket League
  x.state.fixtures.push({ id: 900, homeId: 1, awayId: 2, bestOf: 1, played: true, homeWins: 1, awayWins: 0, games: [game(3, 0, true)] });
  for (let i = 0; i < 20; i++) x.main.emit("game:day-advanced", { state: x.state });
  assert.equal(x.d().waiting.length, 0);
  assert.deepEqual(x.d().open, []);
});

test("a match that is given up and simulated later gives nothing, one that goes on after a restart does", () => {
  const x = setup();
  const f = { id: 800, homeId: 2, awayId: 1, bestOf: 1, played: false, games: [], homeWins: 0, awayWins: 0 };
  x.state.fixtures.push(f);
  x.main.emit("game:match-starting", { state: x.state, args: [800, false] });
  x.main.emit("game:match-finished", { state: x.state, ok: false });
  assert.deepEqual(x.d().open, [800]);
  Object.assign(f, { played: true, awayWins: 1, games: [game(0, 2, true)] });
  x.main.emit("game:day-advanced", { state: x.state });
  assert.equal(x.d().waiting.length, 0);
  x.d().open = [801];
  x.state.fixtures.push({ ...f, id: 801, games: [game(0, 2)] });
  x.main.emit("game:career-loaded", { state: x.state });
  x.main.emit("game:day-advanced", { state: x.state });
  assert.equal(x.d().waiting.length, 1);
});

test("a tournament's place: only one the player played in", () => {
  const x = setup();
  const standings = [2, 1, 3, 4, 5, 6, 7, 8].map((teamId, i) => ({ teamId, placement: i + 1 }));
  x.state.events.push({ id: 5, stage: "playoffs" }, { id: 6, stage: "done", standings });
  play(x, { won: false, fixture: { eventId: 5 } });
  assert.equal(x.d().waiting.length, 0, "not decided yet, and the other one was simulated");
  Object.assign(x.state.events[0], { stage: "done", standings });
  x.main.emit("game:day-advanced", { state: x.state });
  x.main.emit("game:day-advanced", { state: x.state });
  assert.deepEqual(x.d().waiting.map((w) => [w.grade, w.from]), [["very-rare", "cup"]], "second, once");
  assert.equal(M.forPlace(1, false), "import");
  assert.equal(M.forPlace(1, true), "very-rare");
  assert.equal(M.forPlace(5, false), null);
});

test("a hosted tournament and a cup on the Road to Pro, whose fixture is gone when it is over", () => {
  const x = setup();
  x.main.services.set("tournaments", { finished: () => [{ id: "t1", tier: "own", placings: [{ teamId: 1, place: 1 }, { teamId: 2, place: 2 }] }] });
  play(x, { fixture: { rlcEvent: { owner: "tournaments", event: "t1" } } });
  assert.deepEqual(x.d().waiting.map((w) => [w.grade, w.from]), [["uncommon", "series"], ["very-rare", "cup"]]);
  const y = setup();
  play(y, { fixture: { rlcRoadCup: { eventId: "open-1" } }, gone: true, quiet: true });
  y.main.emit("road-to-pro:cup", { state: y.state, id: "open-1", place: 1, small: true });
  y.main.emit("road-to-pro:cup", { state: y.state, id: "simulated", place: 1, small: false });
  assert.deepEqual(y.d().waiting.map((w) => [w.grade, w.from]), [["uncommon", "series"], ["very-rare", "cup"]]);
});

test("one weekly goal a week, not the drill; a ranked season only with a game in Rocket League", () => {
  const x = setup();
  x.main.emit("training:goal", { state: x.state, goal: "drill" });
  assert.equal(x.d().waiting.length, 0, "a drill can be simulated");
  x.main.emit("training:goal", { state: x.state, goal: "heat" });
  x.main.emit("training:goal", { state: x.state, goal: "freeplay" });
  assert.deepEqual(x.d().waiting.map((w) => w.grade), ["rare"]);
  x.main.emit("ranked:game", { how: "sim" });
  x.main.emit("ranked:season-over", { state: x.state, season: 1, level: 5 });
  assert.equal(x.d().waiting.length, 1);
  x.main.emit("ranked:game", { how: "rl" });
  x.main.emit("ranked:season-over", { state: x.state, season: 2, level: 5 });
  assert.equal(x.d().waiting.at(-1).grade, "very-rare");
  x.main.emit("ranked:game", { how: "rl" });
  x.main.emit("ranked:season-over", { state: x.state, season: 3, level: -1 });
  assert.equal(x.d().waiting.length, 2, "no reward level, no drop");
});

test("opening: the same drop of the same save holds the same, in any order", async () => {
  const open = async (order) => {
    const x = setup();
    play(x);
    play(x);
    x.main.emit("training:goal", { state: x.state, goal: "heat" });
    const out = {};
    for (const id of order) out[id] = (await x.main.invoke("open", { id })).item;
    assert.equal(x.d().waiting.length, 0);
    assert.equal(x.d().log.length, 3);
    return out;
  };
  assert.deepEqual(await open([1, 2, 3]), await open([3, 1, 2]));
});

test("an item one owns already turns into money, a new one does not", async () => {
  const x = setup({ pool: [POOL[0]] });
  play(x);
  play(x);
  const first = await x.main.invoke("open", { id: 1 });
  assert.deepEqual([first.ok, first.twice, first.money], [true, false, 0]);
  const second = await x.main.invoke("open", { id: 2 });
  assert.deepEqual([second.twice, second.money], [true, 30]);
  assert.equal(x.state.wallet.balance, 100030);
  assert.equal((await x.main.invoke("open", { id: 2 })).why, "gone", "once only");
});

test("an inventory that refuses, or a pool without items: the drop stays", async () => {
  for (const [o, why] of [[{ full: true }, "inventory"], [{ pool: [] }, "empty"]]) {
    const x = setup(o);
    play(x);
    assert.equal((await x.main.invoke("open", { id: 1 })).why, why);
    assert.equal(x.d().waiting.length, 1);
    assert.equal(x.state.wallet.balance, 100000);
  }
});

test("the shop: for career money, two a week, never without enough of it", async () => {
  const x = setup();
  const v = await x.main.invoke("view");
  assert.deepEqual(v.shop.map((s) => s.grade), ["uncommon", "rare", "very-rare"]);
  const [cheap] = v.shop;
  assert.equal((await x.main.invoke("buy", { ...cheap, price: 1 })).why, "price", "not another price than the one shown");
  assert.equal((await x.main.invoke("buy", { grade: "exotic", price: 1 })).why, "gone");
  for (let i = 0; i < 2; i++) assert.equal((await x.main.invoke("buy", cheap)).ok, true);
  assert.equal((await x.main.invoke("buy", cheap)).why, "week");
  assert.equal(x.state.wallet.balance, 100000 - 2 * cheap.price);
  x.state.currentDate = "2026-01-05";
  x.state.wallet.balance = 1;
  assert.equal((await x.main.invoke("buy", cheap)).why, "money");
  assert.equal(x.d().waiting.length, 2);
  const m = setup({ careerType: "manager" });
  m.state.teams[0].budget = 1;
  assert.equal((await m.main.invoke("buy", cheap)).why, "money", "a club does not go into debt for a drop");
});

test("without an inventory, owning everything or switched off: nothing happens and nothing is logged", async () => {
  for (const o of [{ none: true }, { mode: "all" }, { off: true }]) {
    const x = setup(o);
    if (o.off) x.main.settings.set("on", false, x.state);
    play(x);
    x.main.emit("training:goal", { state: x.state, goal: "heat" });
    x.main.emit("ranked:game", { how: "rl" });
    x.main.emit("ranked:season-over", { state: x.state, season: 1, level: 5 });
    x.main.emit("game:day-advanced", { state: x.state });
    assert.equal(x.main.snapshot(x.state), null);
    assert.equal(x.main.ctx.store.has(x.state), false, "the save stays as it is");
    assert.deepEqual(x.main.logs.filter((l) => l.level === "error" || l.level === "warn"), []);
  }
});

test("switched off and on again: what waits is still there", () => {
  const x = setup();
  play(x);
  x.main.settings.set("on", false, x.state);
  assert.equal(x.main.snapshot(x.state), null);
  x.main.settings.set("on", true, x.state);
  assert.deepEqual(x.main.snapshot(x.state), { waiting: 1 });
});

function windowOf(x, language = "en") {
  return loadWindow(DIR, { ingame: true, language, snapshot: x.main.snapshot(x.state), invoke: (a, p) => x.main.invoke(a, p) });
}

test("the page: the odds stand there before a drop is opened, and one press ends the show", async () => {
  const x = setup();
  play(x);
  const win = windowOf(x);
  try {
    let el = await win.ingame.render("drops.main");
    assert.match(text(el), /Uncommon Drop/);
    for (const o of M.odds("uncommon", POOL)) assert.ok(text(el).includes(`${o.chance / 10} %`), `${o.grade} ${o.chance}`);
    byKey(el, "drops/go")[0].click();
    await new Promise((r) => setTimeout(r, 20));
    const page = win.ingame.page("drops.main");
    assert.equal(page.sub.done, false);
    assert.equal(x.d().waiting.length, 0, "it is in the inventory already: leaving the show loses nothing");
    el = await win.ingame.render("drops.main");
    assert.equal(byKey(el, "drops/skip").length, 1);
    byKey(el, "drops/skip")[0].click();
    assert.equal(page.sub.done, true);
    el = await win.ingame.render("drops.main");
    assert.match(text(el), /New in your inventory/);
    byKey(el, "drops/ok")[0].click();
    assert.equal(page.sub, null);
    el = await win.ingame.render("drops.main");
    assert.match(text(el), /No drop here right now/);
  } finally {
    await new Promise((r) => setTimeout(r, 800)); // the car's look goes back
    win.restore();
  }
});

test("the page: shop, latest and the list of every item, in both languages", async () => {
  for (const lang of ["de", "en"]) {
    const x = setup();
    play(x);
    play(x);
    await x.main.invoke("open", { id: 1 });
    const win = windowOf(x, lang);
    try {
      assert.equal((await win.ingame.parts("drops.main")).length, 3);
      const shop = await win.ingame.render("drops.main", "shop");
      assert.equal(byKey(shop, "drops/shop/").length, 3);
      assert.ok(byKey(await win.ingame.render("drops.main", "log"), "drops/log/").length);
      win.ingame.page("drops.main").part = "mine";
      win.ingame.page("drops.main").sub = { all: "uncommon", list: await x.main.invoke("items", { grade: "uncommon" }) };
      const all = await win.ingame.render("drops.main");
      assert.equal(byKey(all, "drops/items/").length, POOL.length);
      assert.deepEqual(win.logs.filter((l) => l.level === "error"), []);
    } finally {
      win.restore();
    }
  }
});
