"use strict";

// The Boost Pass (core/plugins/boost-pass): the levels, what brings XP, the missions, buying, claiming, a new season.
// No game, no save of anybody.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const M = require("../core/plugins/boost-pass/model");
const Inv = require("../core/plugins/inventory/model");
const { loadMain } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");

const DIR = path.join(__dirname, "..", "core", "plugins", "boost-pass");
const GRADES = M.GRADES;

/** a made-up list of items: forty of every kind in every grade, two cars with many decals of their own, one with none */
function items() {
  const out = [];
  let id = 10000;
  for (const slot of Inv.SLOTS) for (let i = 0; i < 40; i++) out.push({ slot, id: ++id, name: `${slot} ${i}`, asset: i % 9 ? "" : "forest_leaf", grade: GRADES[i % GRADES.length], bodies: [] });
  const cars = out.filter((x) => x.slot === "body").slice(0, 2).map((x) => x.id);
  for (const car of cars) for (let i = 0; i < 6; i++) out.push({ slot: "decal", id: ++id, name: `own ${car} ${i}`, asset: "", grade: GRADES[i], bodies: [car] });
  return { list: out, cars };
}
const { list: LIST, cars: CARS } = items();

/** a career with the pass; own: with an inventory of their own */
function start(o = {}) {
  const main = loadMain(DIR, o);
  main.ctx.filesDir = tempDir("boost-pass-");
  const has = new Set();
  const inv = {
    mode: () => (o.own ? "own" : "all"), pool: () => LIST, items: () => [...has].map((id) => ({ kind: "game", id })), worth: () => 100,
    owns: (/** @type {any} */ _s, /** @type {any} */ it) => has.has(it.id), add: (/** @type {any} */ _s, /** @type {any} */ it) => (has.add(it.id), { ok: true }),
  };
  main.services.set("inventory", inv);
  main.services.set("car-items", { list: () => LIST });
  const drops = [];
  main.services.set("drops", { give: (/** @type {any} */ _s, /** @type {any} */ x) => (drops.push(x), true), add: (/** @type {any} */ _s, /** @type {any} */ x) => (drops.push(x), true) });
  const state = main.newCareer({ economy: "real", startDate: "2026-01-01", season: 1, ...o.career });
  return { main, state, has, drops };
}
const cur = (/** @type {any} */ s) => s.rlcCore.plugins["boost-pass"].data.cur;

test("forty levels: 12 for everybody, 28 with the pass, two cars, one decal that stands still, one that moves, the season's two drops", () => {
  assert.equal(M.LEVELS, 40);
  assert.deepEqual(M.TRACK.map((x) => x[0]), Array.from({ length: 40 }, (_, i) => i + 1));
  assert.equal(M.TRACK.filter((x) => x[1]).length, 12);
  const kinds = (/** @type {string} */ k) => M.TRACK.filter((x) => x[2] === k).length;
  assert.equal(M.TRACK.filter((x) => x[3] === "body").length, 2);
  assert.deepEqual([kinds("still"), kinds("moving"), kinds("season")], [1, 1, 2]);
  assert.deepEqual([M.step(25).slice(1), M.step(40).slice(1)], [[1, "season", "static"], [0, "season", "animated"]]);
  const share = M.TRACK.filter((x) => x[2] === "money").reduce((s, x) => s + Number(x[3]), 0);
  assert.ok(share > 1, "whoever plays the pass through gets the price back");
});

test("XP to level: at() and total() are the same way there and back, also behind level 40", () => {
  for (const l of [0, 1, 7, 39, 40, 43]) {
    assert.equal(M.at(M.total(l)).level, l);
    if (l) assert.equal(M.at(M.total(l) - 1).level, l - 1);
  }
  assert.equal(M.at(-5).level, 0);
});

test("what a match is worth: a row of wins, the pass and the tailwind add up, and never more than that", () => {
  const plain = M.worth([{ why: "series", n: 110 }, { why: "win", n: 150 }], {});
  assert.equal(plain.xp, 260);
  const all = M.worth([{ why: "series", n: 110 }, { why: "win", n: 150 }], { streak: 99, premium: true, wind: 1 });
  assert.ok(all.xp > plain.xp && all.xp <= 260 * 2.7, String(all.xp));
  assert.equal(all.parts.reduce((a, p) => a + p.n, 0), all.xp, "the parts are the sum");
});

test("cars of the pass: with decals of their own and able to wear ours", () => {
  const rnd = () => 0.99;
  for (let i = 0; i < 5; i++) assert.ok(CARS.includes(M.pick(LIST, { slot: "body", grade: "import", not: new Set(), rnd: () => i / 5 }).id));
  assert.equal(M.pick(LIST, { slot: "body", grade: "import", not: new Set(), rnd, wears: (id) => id === CARS[0] }).id, CARS[0]);
  assert.ok(M.pick(LIST, { slot: "body", grade: "import", not: new Set(), rnd, wears: () => false }), "none can: still a car");
  const leaf = M.pick(LIST, { slot: "wheels", grade: "import", theme: "nature", not: new Set(), rnd });
  assert.equal(leaf.asset || LIST.filter((x) => x.slot === "wheels" && x.grade === "import" && x.asset).length === 0 ? "forest_leaf" : "", "forest_leaf");
});

test("the price: two weeks of a wage, never below the start and never above eight times that; a club pays its own", () => {
  assert.equal(M.priceIn({ scale: 1 }), 2500);
  assert.equal(M.priceIn({ scale: 1 }, 100), 2500);
  assert.equal(M.priceIn({ scale: 1 }, 6600), 13200);
  assert.equal(M.priceIn({ scale: 1 }, 1e6), 20000);
  assert.equal(M.priceIn({ scale: 1, manager: true }, 1e6), 12500);
});

test("missions: no two alike, harder after a week that was done, easier after one that was not", () => {
  const can = { club: true, ranked: true, training: true };
  for (let i = 0; i < 30; i++) {
    const w = M.week(can, Math.random, i % 3, []);
    assert.equal(w.length, M.PER_WEEK);
    assert.equal(new Set(w.map((m) => m.id)).size, w.length);
  }
  assert.equal(M.moves(1, [{ done: true }, { done: true }]), 2);
  assert.equal(M.moves(1, [{ done: false }, { done: false }]), 0);
  assert.equal(M.moves(1, [{ done: true }, { done: false }]), 1);
});

test("a career gets its pass: every level holds something, and looking again changes nothing", async () => {
  const { main, state } = start();
  const v = await main.invoke("view");
  assert.equal(v.level, 0);
  assert.ok(v.levels.length >= 40);
  for (const x of v.levels) assert.ok(x.kind === "money" ? x.money > 0 : x.kind === "item" ? x.id : x.kind === "decal" ? x.key : x.grade || x.kind === "season", JSON.stringify(x));
  assert.equal(v.collection.length, 10);
  for (const th of v.collection) assert.equal(th.decals.length, 20);
  const before = JSON.stringify(cur(state));
  await main.invoke("view");
  assert.equal(JSON.stringify(cur(state)), before);
});

test("claiming: only what is reached, only once, the rest only with the pass", async () => {
  const { main, state } = start();
  await main.invoke("view");
  cur(state).xp = M.total(12);
  assert.equal((await main.invoke("claim", { level: 13 })).ok, false, "not reached");
  assert.equal((await main.invoke("claim", { level: 1 })).ok, false, "needs the pass");
  const free = M.TRACK.find((x) => x[1] && x[0] <= 12 && x[2] === "item")[0];
  assert.equal((await main.invoke("claim", { level: free })).ok, true);
  assert.equal((await main.invoke("claim", { level: free })).ok, false, "twice");
  for (const bad of [0, -1, NaN, 1e9, "x"]) assert.equal((await main.invoke("claim", { level: bad })).ok, false);
});

test("buying: once, with career money, at the price that was shown; then all that is reached is there", async () => {
  const { main, state } = start();
  await main.invoke("view");
  const c = cur(state);
  c.xp = M.total(40);
  state.wallet = { balance: c.price - 1, ledger: [] };
  assert.equal((await main.invoke("buy", { price: c.price })).why, "money");
  state.wallet.balance = c.price + 50;
  assert.equal((await main.invoke("buy", { price: 1 })).why, "price");
  assert.equal((await main.invoke("buy", { price: c.price })).ok, true);
  assert.equal(state.wallet.balance, 50);
  assert.equal((await main.invoke("buy", { price: c.price })).why, "twice");
  const { got } = await main.invoke("claimAll");
  const v = await main.invoke("view");
  assert.equal(v.open, 0);
  assert.equal(got.length, 40);
  assert.ok(state.wallet.balance > c.price, "played through, the money is back");
  const mine = v.collection.flatMap((/** @type {any} */ t) => t.decals).filter((/** @type {any} */ d) => d.have);
  assert.equal(mine.length, 4, "two that stand still, one that moves, one from the Super Drop");
});

test("with an own inventory the items land in it", async () => {
  const { main, state, has } = start({ own: true });
  await main.invoke("view");
  cur(state).xp = M.total(40);
  cur(state).premium = true;
  await main.invoke("claimAll");
  assert.ok(has.size >= 20, String(has.size));
});

test("ranked in Rocket League brings XP, a simulated one does not; after eight on a day the rest counts a third", async () => {
  const { main, state } = start();
  await main.invoke("view");
  const play = (how = "rl") => { const n = cur(state).xp; main.emit("ranked:game", { how, won: false, mode: 2 }); return cur(state).xp - n; };
  assert.equal(play("sim"), 0);
  const first = play();
  assert.ok(first >= M.XP.ranked);
  for (let i = 0; i < 7; i++) play();
  assert.ok(play() < first / 2);
});

test("a new season: what was reached comes by itself, the next theme begins, nothing is lost", async () => {
  const { main, state } = start();
  const a = await main.invoke("view");
  cur(state).xp = M.total(10);
  state.season = 2;
  const b = await main.invoke("view");
  assert.notEqual(b.theme.id, a.theme.id);
  assert.equal(b.level, 0);
  assert.equal(b.old.length, 1);
  assert.equal(b.old[0].level, 10);
  assert.ok(b.old[0].got > 0);
});

test("ten seasons, ten themes; somebody in their twentieth season gets a pass too", async () => {
  const { main, state } = start({ career: { season: 20 } });
  const seen = new Set();
  for (let i = 0; i < 10; i++) {
    state.season = 20 + i;
    seen.add((await main.invoke("view")).theme.id);
  }
  assert.equal(seen.size, 10);
});

test("a season's drop holds only its theme: ten that stand still, ten that move, nothing twice, then money", () => {
  const ART = require("../core/plugins/boost-pass/art");
  const all = [...ART.designs().values()];
  for (const t of ART.themes()) for (const kind of M.KINDS) {
    const have = new Set();
    for (let i = 0; i < 10; i++) {
      const key = M.draw(M.dropPool(all, t.id, kind, (/** @type {string} */ k) => have.has(k)), Math.random);
      const d = ART.design(key);
      assert.deepEqual([d.theme, d.anim, have.has(key)], [t.id, kind === "animated", false]);
      have.add(key);
    }
    assert.equal(M.draw(M.dropPool(all, t.id, kind, (/** @type {string} */ k) => have.has(k)), Math.random), null, "nothing of another theme");
  }
});

test("the drops' pictures: one for every theme, shut and open, the same box", () => {
  const ART = require("../core/plugins/boost-pass/art");
  const { draw, SIGN, EDGE } = require("../core/plugins/boost-pass/crates");
  for (const t of ART.themes()) {
    assert.ok(SIGN[t.id] && EDGE[t.id], t.id);
    const [shut, open] = M.KINDS.map((k) => draw(t.id, k, t.colours[0], "x"));
    assert.notEqual(shut, open);
    for (const x of [shut, open]) assert.ok(!/undefined|NaN|"[ABD]"/.test(x) && x.includes(t.colours[0]) && x.includes("#8b95a3"), t.id);
  }
});

test("the season's drops are opened in the pass; those of earlier seasons come after level 40", async () => {
  const ART = require("../core/plugins/boost-pass/art");
  const { main, state } = start();
  let v = await main.invoke("view");
  assert.equal(v.levels.find((x) => x.level === 45).kind, "drop", "no earlier season yet");
  state.season = 2;
  v = await main.invoke("view");
  state.season = 3;
  v = await main.invoke("view");
  cur(state).xp = M.total(61);
  cur(state).premium = true;
  v = await main.invoke("view");
  assert.deepEqual([25, 40, 45, 50, 55, 60].map((l) => { const x = v.levels.find((y) => y.level === l); return [x.kind, x.theme, x.grade]; }), [
    ["season", "ocean", "static"], ["season", "ocean", "animated"], ["season", "nature", "static"], ["season", "nature", "animated"], ["season", "space", "static"], ["season", "space", "animated"],
  ]);
  for (const [level, theme, anim] of [[25, "ocean", false], [40, "ocean", true], [45, "nature", false], [60, "space", true]]) {
    const { got } = await main.invoke("claim", { level });
    const d = ART.design(got.key);
    assert.deepEqual([d.theme, d.anim, got.from, got.past.length], [theme, anim, "season", 44]);
    assert.ok(got.past.every((x) => ART.design(x.key).theme === theme && ART.design(x.key).anim === anim), "what runs past is what can be in it");
  }
});

test("a manager is never asked for training goals, and a pass that asks for one gets another mission", async () => {
  const { main, state } = start({ careerType: "manager" });
  main.services.set("training", { today: () => null });
  for (let i = 0; i < 40; i++) {
    state.currentDate = new Date(Date.UTC(2026, 0, 5 + 7 * i)).toISOString().slice(0, 10);
    const v = await main.invoke("view");
    assert.ok(v.week.list.every((m) => m.id !== "training"), state.currentDate);
  }
  // a save from before
  const list = cur(state).week.list;
  list[1] = { id: "training", n: 0, of: 2, xp: 400, done: false };
  const ids = (await main.invoke("view")).week.list.map((m) => m.id);
  assert.equal(new Set(ids).size, 3);
  assert.ok(!ids.includes("training"));
  // a player is asked, while the training is on
  const p = start();
  let on = { xp: 0, cap: 180 };
  p.main.services.set("training", { today: () => on });
  const asked = async () => {
    let n = 0;
    for (let i = 0; i < 40; i++) {
      p.state.currentDate = new Date(Date.UTC(Number(p.state.currentDate.slice(0, 4)) + (i ? 0 : 1), 0, 5 + 7 * i)).toISOString().slice(0, 10);
      if ((await p.main.invoke("view")).week.list.some((m) => m.id === "training")) n++;
    }
    return n;
  };
  assert.ok((await asked()) > 0);
  on = null;
  assert.equal(await asked(), 0);
});

test("a weekly goal brings XP when it was really played, the club's drill too", async () => {
  const { main, state } = start();
  await main.invoke("view");
  const goal = (e) => { const n = cur(state).xp; main.emit("training:goal", { state, ...e }); return cur(state).xp - n; };
  assert.equal(goal({ goal: "drill", played: false }), 0);
  assert.ok(goal({ goal: "drill", played: true }) >= M.XP.goal);
  assert.ok(goal({ goal: "lesson", played: true }) >= M.XP.goal);
});

test("switched off: no pass, nothing in the save", async () => {
  const { main, state } = start();
  main.settings.set("on", false, state);
  await assert.rejects(async () => main.invoke("view"));
  assert.equal(main.snapshot(state), null);
});
