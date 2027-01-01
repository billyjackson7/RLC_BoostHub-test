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

test("one weekly goal a week, the drill only when it was driven; a ranked season only with a game in Rocket League", () => {
  const x = setup();
  x.main.emit("training:goal", { state: x.state, goal: "drill", played: false });
  assert.equal(x.d().waiting.length, 0, "simulated");
  x.main.emit("training:goal", { state: x.state, goal: "drill", played: true });
  x.main.emit("training:goal", { state: x.state, goal: "freeplay", played: true });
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
    x.main.emit("training:goal", { state: x.state, goal: "heat", played: true });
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

test("the shop: every grade for career money, twenty a week, never without enough of it", async () => {
  const x = setup();
  const v = await x.main.invoke("view");
  assert.deepEqual(v.shop.map((s) => s.grade), M.GRADES);
  const buy = (g, more) => x.main.invoke("buy", { ...g, ...more });
  const cheap = { ...v.shop[0], left: v.left };
  assert.equal((await buy(cheap, { price: 1 })).why, "price", "not another price than the one shown");
  assert.equal((await x.main.invoke("buy", { grade: "golden", price: 1 })).why, "gone");
  assert.equal((await buy(cheap)).ok, true);
  assert.equal((await buy(cheap)).why, "again", "the same press twice: paid once");
  assert.equal(x.state.wallet.balance, 100000 - cheap.price);
  for (let left = 19; left > 0; left--) assert.equal((await buy(cheap, { left })).ok, true);
  assert.equal((await buy(cheap, { left: 0 })).why, "week");
  assert.equal(x.state.wallet.balance, 100000 - 20 * cheap.price);
  x.state.currentDate = "2026-01-05";
  x.state.wallet.balance = 1;
  assert.equal((await buy(cheap)).why, "money");
  assert.equal(x.d().waiting.length, 20);
  const m = setup({ careerType: "manager" });
  m.state.teams[0].budget = 1;
  assert.equal((await m.main.invoke("buy", cheap)).why, "money", "a club does not go into debt for a drop");
});

test("without an inventory, owning everything or switched off: nothing happens and nothing is logged", async () => {
  for (const o of [{ none: true }, { mode: "all" }, { off: true }]) {
    const x = setup(o);
    if (o.off) x.main.settings.set("on", false, x.state);
    play(x);
    x.main.emit("training:goal", { state: x.state, goal: "heat", played: true });
    x.main.emit("ranked:game", { how: "rl" });
    x.main.emit("ranked:season-over", { state: x.state, season: 1, level: 5 });
    x.main.emit("game:day-advanced", { state: x.state });
    assert.ok(!(x.main.snapshot(x.state) || {}).waiting);
    assert.equal(x.main.ctx.store.has(x.state), false, "the save stays as it is");
    assert.deepEqual(x.main.logs.filter((l) => l.level === "error" || l.level === "warn"), []);
  }
});

test("switched off and on again: what waits is still there", () => {
  const x = setup();
  play(x);
  x.main.settings.set("on", false, x.state);
  assert.ok(!(x.main.snapshot(x.state) || {}).waiting);
  x.main.settings.set("on", true, x.state);
  assert.deepEqual(x.main.snapshot(x.state), { waiting: 1 });
});

/** the shows that were started (reel.js, which needs a real page) */
let shows = [];
function windowOf(x, language = "en", more = {}) {
  const win = loadWindow(DIR, { ingame: true, language, snapshot: x.main.snapshot(x.state), invoke: (a, p) => x.main.invoke(a, p), ...more });
  win.ctx.ui.select("drops.main");
  shows = [];
  /** @type {any} */ (globalThis).RLC.dropReel = { play: (def) => (shows.push(def), {}) };
  return win;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("the page: the odds stand there before a drop is opened, and the show loses nothing", async () => {
  const x = setup();
  play(x);
  const win = windowOf(x);
  try {
    let el = await win.ingame.render("drops.main");
    assert.match(text(el), /Uncommon Drop/);
    for (const o of M.odds("uncommon", POOL)) assert.ok(text(el).includes(`${o.chance / 10} %`), `${o.grade} ${o.chance}`);
    byKey(el, "drops/go")[0].click();
    await wait(20);
    const page = win.ingame.page("drops.main");
    assert.equal(x.d().waiting.length, 0, "it is in the inventory already: leaving the show loses nothing");
    const [show] = shows;
    assert.ok(!page.sub && shows.length === 1);
    assert.deepEqual([show.items.length, show.at], [44, 39], "some more are behind the drawn one");
    assert.equal(show.items[show.at].grade, x.d().log[0].grade);
    assert.ok(show.items.every((i) => M.odds("uncommon", POOL).some((o) => o.grade === i.grade)), "only what the drop can hold runs past");
    assert.equal(show.next, null, "no other drop waits");
    show.onShown();
    el = await win.ingame.render("drops.main");
    assert.match(text(el), /New in your inventory/);
    byKey(el, "drops/ok")[0].click();
    assert.equal(page.sub, null);
    el = await win.ingame.render("drops.main");
    assert.match(text(el), /No drop here right now/);
  } finally {
    await wait(800); // the car's look goes back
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
      assert.equal((await win.ingame.parts("drops.main")).length, 2);
      const shop = /** @type {any} */ (globalThis).RLC.dropShop;
      await shop.load();
      assert.deepEqual(shop.cards().map((c) => c.grade), M.GRADES);
      assert.ok(byKey(await win.ingame.render("drops.main", "log"), "drops/log/").length);
      win.ingame.page("drops.main").part = "mine";
      shop.cards()[0].look();
      await wait(30);
      const drawn = win.overlays.at(-1).body;
      assert.equal(byKey(drawn, "dr/item/").length, M.odds("uncommon", POOL)[0].items.length);
      assert.equal(byKey(drawn, "dr/look/").length, M.odds("uncommon", POOL).length, "a button for every grade");
      assert.deepEqual(win.logs.filter((l) => l.level === "error"), []);
    } finally {
      win.restore();
    }
  }
});

// ------------------------------------------------------------------ the dice

/** what the next n drops of a career hold */
async function contents(x, n, grade = "uncommon") {
  const out = [];
  for (let i = 0; i < n; i++) {
    const drop = M.give(x.d(), grade, "goal", x.state.currentDate);
    const r = await x.main.invoke("open", { id: drop.id });
    out.push([r.item.kind, r.item.slot, r.item.id, r.grade].join("|"));
  }
  return out;
}

test("an old save loaded again gives the same item, also under a new name; the save needs no id and no start date", async () => {
  for (const extra of [{}, { startDate: undefined }, { userPlayerId: null, teams: [], players: [] }]) {
    const x = setup();
    Object.assign(x.state, extra);
    x.main.emit("training:goal", { state: x.state, goal: "heat", played: true });
    assert.equal(x.d().waiting.length, 1);
    const old = JSON.stringify(x.state);
    const first = await x.main.invoke("open", { id: 1 });
    assert.equal(first.ok, true);
    for (const change of [() => {}, (s) => s.players.forEach((p) => (p.name = "Renamed"))]) {
      const again = JSON.parse(old);
      change(again);
      again.wallet.balance += 5;
      x.inv.have.clear();
      x.main.emit("game:career-loaded", { state: again });
      assert.deepEqual((await x.main.invoke("open", { id: 1 })).item, first.item);
    }
  }
});

test("the same drops of two careers hold different things", async () => {
  const lists = [];
  for (const o of [{ save: "a-1" }, { save: "a-2" }, { balance: 5 }, { balance: 6 }]) {
    const x = setup();
    if (o.save) x.main.ctx.game.get = (_where, name) => (name === "saveId" ? o.save : undefined);
    if (o.balance) x.state.wallet.balance = o.balance;
    lists.push((await contents(x, 12)).join());
  }
  assert.equal(new Set(lists).size, lists.length);
});

test("thousands of drops with the career's own dice come out as the page says", async () => {
  const x = setup();
  const n = 6000;
  const seen = {};
  for (const c of await contents(x, n)) {
    const g = c.split("|")[3];
    seen[g] = (seen[g] || 0) + 1;
  }
  for (const o of M.odds("uncommon", POOL)) {
    const p = o.chance / 1000;
    const off = Math.abs((seen[o.grade] || 0) / n - p);
    assert.ok(off < 4 * Math.sqrt((p * (1 - p)) / n), `${o.grade}: ${seen[o.grade]} of ${n}, said ${p}`);
  }
});

test("the page's odds are the draw's for every grade, also when some grades have no items", async () => {
  for (const missing of [[], ["uncommon"], ["rare", "exotic"], ["import", "exotic", "black-market"]]) {
    const pool = POOL.filter((x) => !missing.includes(x.grade));
    const v = await setup({ pool }).main.invoke("view");
    for (const g of M.GRADES) {
      const hits = {};
      for (let i = 0; i < 1000; i++) {
        const rolls = [(i + 0.5) / 1000, 0.5];
        const it = M.draw(g, pool, () => rolls.shift());
        hits[it.grade] = (hits[it.grade] || 0) + 1;
      }
      assert.deepEqual(hits, Object.fromEntries(v.holds[g].map((x) => [x.grade, x.chance])), `${g} without ${missing}`);
    }
  }
});

test("only what the pool has comes out: never a decal by code or one the player made", async () => {
  const x = setup();
  const gift = { kind: "decal", id: "00000000000000aa" }; // made up, as in test/gifts.test.js
  x.inv.have.set(keyOf(gift), gift);
  x.inv.owns = (_s, it) => it.id === gift.id || x.inv.have.has(keyOf(it));
  const allowed = new Set(POOL.map((p) => [p.kind, p.slot, p.id].join("|")));
  for (const g of M.GRADES) {
    for (const c of await contents(x, 150, g)) assert.ok(allowed.has(c.split("|").slice(0, 3).join("|")), c);
    for (const o of await x.main.invoke("items", { grade: g })) assert.ok(o.items.every((it) => it.id !== gift.id));
  }
  assert.deepEqual(M.odds("rare", [null, {}, { kind: "decal", id: gift.id }, { kind: "decal", id: gift.id, grade: "constructor" }]), [], "without a grade it is not in a drop");
});

test("a pool of thousands: one walk through it, every item's worth asked once, also when the list is new each time", async () => {
  const grades = Object.keys(WORTH);
  const big = Array.from({ length: 8000 }, (_, i) => ({ kind: "game", slot: "wheels", id: i + 1, grade: grades[i % 6] }));
  const x = setup();
  let pools = 0;
  let asked = 0;
  x.inv.pool = () => (pools++, big.map((it) => ({ ...it })));
  x.inv.worth = () => (asked++, 100);
  await x.main.invoke("view");
  assert.equal(pools, 1);
  assert.ok(asked <= big.length, `${asked} times`);
});

// ------------------------------------------------------------------ money, and what goes wrong

/** the core's own money: a manager's is the club's (the test kit only knows the wallet) */
function realMoney(x) {
  const { Career } = require("../core/kernel/career");
  const c = new Career({ game: { scopeGet: () => null }, currentState: () => x.state });
  x.main.ctx.career.money = (n, note, s) => c.money(n, note, s, "drops");
}

test("a manager pays and earns with the club, a player with the wallet", async () => {
  for (const careerType of ["manager", "player"]) {
    const x = setup({ careerType, pool: [POOL[0]] });
    realMoney(x);
    const team = x.state.teams[0];
    const v = await x.main.invoke("view");
    x.inv.have.set(keyOf(POOL[0]), POOL[0]);
    assert.equal((await x.main.invoke("buy", { ...v.shop[0], left: v.left })).ok, true);
    const r = await x.main.invoke("open", { id: 1 });
    assert.deepEqual([r.twice, r.money], [true, 30]);
    const moved = 30 - v.shop[0].price;
    assert.deepEqual([team.budget, x.state.wallet.balance], careerType === "manager" ? [100000 + moved, 100000] : [100000, 100000 + moved]);
  }
});

test("a drop is never lost and never paid twice when something fails on the way", async () => {
  const x = setup({ pool: [POOL[0]] });
  const { inv, main } = x;
  M.give(x.d(), "uncommon", "goal", "2026-01-01");
  const was = { add: inv.add, worth: inv.worth, money: main.ctx.career.money };
  const boom = () => {
    throw new Error("made up");
  };
  inv.worth = boom;
  await assert.rejects(main.invoke("open", { id: 1 }));
  assert.equal(inv.have.size, 0, "nothing given yet");
  inv.worth = was.worth;
  inv.add = boom;
  assert.equal((await main.invoke("open", { id: 1 })).why, "inventory");
  inv.add = was.add;
  inv.have.set(keyOf(POOL[0]), POOL[0]);
  main.ctx.career.money = boom;
  assert.equal((await main.invoke("open", { id: 1 })).why, "inventory");
  assert.equal(x.d().waiting.length, 1, "still there after each of them");
  const v = await main.invoke("view");
  assert.equal((await main.invoke("buy", { ...v.shop[0], left: v.left })).why, "money");
  assert.equal(x.d().waiting.length, 1);
  assert.equal((await main.invoke("view")).left, v.left, "not counted either");
  // the money moved, only its line in the book failed
  main.ctx.career.money = (...a) => (was.money(...a), boom());
  assert.equal((await main.invoke("open", { id: 1 })).money, 30);
  assert.equal(x.state.wallet.balance, 100030);
  assert.equal(x.d().waiting.length, 0);
});

// ------------------------------------------------------------------ in a friend's career

test("somebody who lives in a friend's career: a series won there counts for them, once, and only there", () => {
  const send = (x, o = {}) => x.main.emit("coop:friend-result", { kind: "career", pair: "p1", match: "m" + ids++, won: true, series: { us: 2, them: 1, over: true }, ...o });
  const x = setup();
  send(x);
  assert.equal(x.d().waiting.length, 0, "a guest in a match, their own career is another one");
  x.state.rlcCore.plugins.together = { v: 1, data: { role: "member", link: "p1" } };
  send(x, { pair: "p2" });
  send(x, { series: { us: 1, them: 1, over: false } });
  send(x, { series: { us: 0, them: 2, over: true } });
  assert.equal(x.d().waiting.length, 0);
  x.state.events.push({ id: 5, stage: "done", standings: Array.from({ length: 8 }, (_, i) => ({ teamId: i + 1, placement: i + 1 })) });
  x.state.fixtures.push({ id: 70, homeId: 1, awayId: 2, date: x.state.currentDate, eventId: 5, games: [] });
  send(x, { match: "same" });
  send(x, { match: "same" });
  assert.deepEqual(x.d().waiting.map((w) => w.from), ["series"]);
  x.main.emit("game:day-advanced", { state: x.state });
  assert.deepEqual(x.d().waiting.map((w) => w.from), ["series", "cup"], "and their club's place in the tournament");
  x.main.emit("coop:friend-result", { kind: "ranked", match: "r1" });
  x.main.emit("ranked:season-over", { state: x.state, season: 1, level: 2 });
  assert.equal(x.d().waiting.at(-1).from, "ranked", "ranked with a friend counts too");
});

// ------------------------------------------------------------------ the item on the car

test("the item is on the car while its card shows, then the player's own car is back and nothing runs on", async () => {
  const x = setup({ pool: [POOL[0]] });
  play(x);
  const win = windowOf(x);
  const live = [];
  const preset = { name: "Mine", items: { wheels: { id: 77, paint: 0 } }, colors: {}, wrap: { blue: "00000000000000bb" } };
  let slow = 0;
  const g = globalThis.RLC;
  g.invoke = async (_plugin, action, look) => {
    if (action === "state") {
      if (slow) await wait(slow);
      return { data: { active: 0, presets: [preset] }, club: { id: 1 }, clubKit: true };
    }
    live.push(action === "live" ? look.preset.items.wheels.id : action);
    assert.equal(look.preset.wrap, undefined, "with the club's look on, no decal of one's own");
  };
  g.carPresets = { LOOK: { sideItems: (p) => ({ ...p.items }) }, catalogue: async () => null, itemName: () => "Wheel", slotLabel: String, paintName: String, withPic: (el) => el };
  const real = setInterval;
  let running = 0;
  globalThis.setInterval = (fn, ms) => (running++, real(fn, ms));
  const stop = globalThis.clearInterval;
  const stopped = new Set();
  globalThis.clearInterval = (id) => (id && stopped.add(id), stop(id));
  try {
    let el = await win.ingame.render("drops.main");
    byKey(el, "drops/go")[0].click();
    await wait(20);
    const page = win.ingame.page("drops.main");
    assert.deepEqual(live, [], "nothing told before the show does");
    shows[0].onShown();
    await wait(20);
    assert.deepEqual(live, [1]);
    await wait(800);
    assert.deepEqual(live, [1], "still on");
    slow = 60;
    win.ctx.ui.select("somewhere.else");
    await wait(900);
    assert.deepEqual(live, [1, 77], "the own car again");
    assert.equal(page.sub, null, "not shown a second time");
    assert.equal(stopped.size, running, "no interval is left");
    await wait(800);
    assert.deepEqual(live, [1, 77]);
  } finally {
    Object.assign(globalThis, { setInterval: real, clearInterval: stop });
    win.restore();
  }
});

test("a double press opens one drop and asks once in the shop", async () => {
  const x = setup();
  play(x);
  play(x);
  const asked = [];
  const win = windowOf(x, "en", { choose: (def) => (asked.push(def), true) });
  try {
    let el = await win.ingame.render("drops.main");
    const [open] = byKey(el, "drops/go");
    open.click();
    open.click();
    await wait(20);
    const page = win.ingame.page("drops.main");
    assert.equal(shows.length, 1);
    assert.equal(x.d().waiting.length, 1);
    assert.ok(shows[0].next, "the other one can be opened right after");
    const shop = /** @type {any} */ (globalThis).RLC.dropShop;
    await shop.load();
    const buy = () => shop.cards()[0].run();
    buy();
    buy();
    await wait(20);
    assert.equal(asked.length, 1);
    assert.equal(x.d().waiting.length, 2);
    const v = await x.main.invoke("view");
    assert.equal((await x.main.invoke("buy", { ...v.shop[0], left: v.left })).ok, true);
    for (let left = v.left - 1; left > 0; left--) await x.main.invoke("buy", { ...v.shop[0], left });
    await shop.load();
    buy();
    await wait(20);
    assert.equal(asked.length, 1, "all of this week bought: it says so and asks nothing");
    assert.match(JSON.stringify(win.toasts.at(-1)), /You have bought all of them this week/);
    assert.equal(x.d().waiting.length, 21);
    assert.ok(page);
  } finally {
    await wait(800);
    win.restore();
  }
});

test("several drops in one go: paid once for all, counted for the week, never more than the purse or the week allows", async () => {
  const x = setup();
  const v = await x.main.invoke("view");
  const [g] = v.shop;
  const had = v.purse;
  assert.ok(had >= g.price * 3, "the rig has money for three");
  const r = await x.main.invoke("buy", { ...g, left: v.left, n: 3 });
  assert.equal(r.ok, true);
  assert.equal(new Set(r.drops.map((d) => d.id)).size, 3);
  let now = await x.main.invoke("view");
  assert.deepEqual([now.purse, now.left, now.waiting.length], [had - 3 * g.price, v.left - 3, 3]);
  assert.equal((await x.main.invoke("buy", { ...g, left: now.left, n: now.left + 1 })).why, "week");
  for (const n of [0, -1, 1.5, "x"]) assert.equal((await x.main.invoke("buy", { ...g, left: now.left, n })).ok, false);
  assert.deepEqual((await x.main.invoke("view")).purse, now.purse, "nothing paid for what was not sold");

  const all = await x.main.invoke("open-all", { ids: [...r.drops.map((d) => d.id), r.drops[0].id, 999] });
  assert.equal(all.ok, true);
  assert.deepEqual(all.got.map((d) => d.id), r.drops.map((d) => d.id), "each one once");
  now = await x.main.invoke("view");
  assert.deepEqual([now.waiting.length, now.log.length], [0, 3]);
  assert.equal((await x.main.invoke("open-all", { ids: [r.drops[0].id] })).why, "gone");
});

test("the dialog of a drop: how many, with the whole price, and all of them opened", async () => {
  const x = setup();
  const asked = [];
  let many = 0;
  const win = windowOf(x, "en", {
    choose: (def) => {
      asked.push(def);
      const [range] = byKey(def.above, "dr/many");
      assert.ok(range, "a slider");
      range.value = String(many);
      range.dispatchEvent({ type: "input" });
      return 2;
    },
  });
  try {
    const shop = /** @type {any} */ (globalThis).RLC.dropShop;
    await shop.load();
    many = 3;
    await shop.cards()[0].run();
    assert.match(asked[0].above.textContent, /Buy 3 for/);
    assert.equal(shows.length, 1);
    assert.equal(x.d().waiting.length, 2, "one is open, two wait");
    assert.ok(shows[0].next && /Open all \(2\)/.test(JSON.stringify(shows[0].all.label)));
    await shows[0].all.run();
    assert.equal(x.d().waiting.length, 0);
  } finally {
    win.restore();
  }
});

test("the sign: how many wait stands on the page's entry, and without drops there is no entry", () => {
  const x = setup();
  play(x);
  for (const ingame of [true, "window"]) {
    const win = loadWindow(DIR, { ingame, language: "en", snapshot: x.main.snapshot(x.state) });
    const tab = win.tabs.get("drops.main");
    assert.deepEqual([tab.visible(), tab.badge(), tab.section], [true, 1, "garage"]);
    win.restore();
    const none = loadWindow(DIR, { ingame, language: "en", snapshot: null });
    assert.deepEqual([none.tabs.get("drops.main").visible(), none.tabs.get("drops.main").badge()], [false, 0]);
    none.restore();
  }
});

test("the reel: always forward, ever slower, and it stops on what was drawn", () => {
  const { ease, place } = require("../core/plugins/drops/reel");
  let was = -1, step = Infinity;
  for (let i = 0; i <= 200; i++) {
    const now = ease(i / 200);
    assert.ok(now > was || i === 0);
    if (i) assert.ok(now - was <= step + 1e-9), (step = now - was);
    was = now;
  }
  for (const off of [-0.35, 0, 0.35]) assert.equal(place(1, 0, 39, off).i, 39, "the place behind the arrows is the drawn one's");
});

test("the reel: what runs past has the drop's own chances, nothing is made to look closer than it is", () => {
  const n = 20000;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const past = M.strip("uncommon", POOL, n, rnd);
  assert.equal(past.length, n);
  for (const o of M.odds("uncommon", POOL)) {
    const share = (past.filter((x) => x.grade === o.grade).length / n) * 1000;
    assert.ok(Math.abs(share - o.chance) < 15, `${o.grade}: ${share} of ${o.chance}`);
  }
  assert.deepEqual(M.strip("rare", [], 10, rnd), []);
});
