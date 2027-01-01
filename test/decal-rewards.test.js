"use strict";
// Our decals that are earned (free-decals/rewards.js): three themes, only what was really played, kept on this PC, and a
// locked one is not in the garage while a friend who wears it is still seen with it.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const R = require("../core/plugins/free-decals/rewards");
const wraps = require("../core/plugins/car-presets/wraps");
const { tempDir } = require("./fixtures/temp");
const PAINTS = path.join(__dirname, "..", "core", "plugins", "free-decals", "paints");

test("every design of the folder is free or earned, once; three free ones, and all three stand still", () => {
  const all = [...R.FREE, ...R.THEMES.flatMap((t) => t.steps.map((s) => s.key))];
  assert.deepEqual(all.slice().sort(), fs.readdirSync(PAINTS).sort());
  assert.equal(R.FREE.length, 3);
  for (const k of R.FREE) assert.ok(!(JSON.parse(fs.readFileSync(path.join(PAINTS, k, "paint.json"), "utf8")).tracks || []).length, k);
  for (const t of R.THEMES) assert.ok(t.steps.every((s, i) => !i || s.at > t.steps[i - 1].at), t.id);
});

test("counting: a design comes at its number, once, and only for its theme", () => {
  const d = R.empty();
  for (let i = 0; i < 4; i++) assert.deepEqual(R.add(d, "series"), []);
  assert.equal(R.open(d, "sakura-racing"), false);
  assert.deepEqual(R.add(d, "series"), ["sakura-racing"]);
  assert.deepEqual(R.add(d, "series"), []);
  assert.deepEqual(R.add(d, "titles"), ["raijin"]);
  assert.equal(R.open(d, "oni"), false);
  assert.equal(R.open(d, "vector"), true);
  assert.deepEqual(R.clean({ series: "7", titles: -3, have: ["raijin", "what", "raijin"] }), { series: 7, titles: 0, ranked: 0, have: ["raijin"], won: [], boxes: {}, times: {} });
  assert.deepEqual(R.clean("broken"), R.empty());
});

test("our own drops: one holds only what moves, the other only what stands still; nothing twice, and never what everybody has", () => {
  const moves = (k) => (JSON.parse(fs.readFileSync(path.join(PAINTS, k.replace(R.STILL, ""), "paint.json"), "utf8")).tracks || []).length > 0;
  assert.ok(R.POOLS.animated.every((k) => moves(k) && !k.endsWith(R.STILL)));
  assert.ok(R.POOLS.static.every((k) => k.endsWith(R.STILL) === moves(k)));
  for (const kind of ["animated", "static"]) {
    assert.ok(R.POOLS[kind].length >= 6 && R.POOLS[kind].every((k) => !R.FREE.includes(k)));
    const d = R.empty();
    const got = [];
    for (let k; (k = R.draw(d, kind, () => 0.999)); ) got.push(k), d.won.push(k);
    assert.deepEqual(got.sort(), [...R.POOLS[kind]].sort());
  }
  const d = R.clean({ won: ["katana~still", "what", "katana~still"], boxes: { "00000000000000aa": "katana~still", x: "oni", "00000000000000bb": "vector" } });
  assert.deepEqual([d.won, d.boxes], [["katana~still"], { "00000000000000aa": "katana~still" }]);
  assert.deepEqual([R.open(d, "katana~still"), R.open(d, "katana"), R.open(d, "oni~still")], [true, false, false], "standing still is not the moving one");
});

function start(dir, boxes = []) {
  const on = {};
  const pushed = [];
  let locked = null;
  let told = 0;
  const ctx = {
    filesDir: dir, log: { info() {}, warn(...a) { throw new Error(a.join(" ")); } }, game: { state: () => ({}), get: () => null }, career: { mail() {} },
    services: { has: (n) => n === "car-decals", get: () => ({ designs: () => () => {}, paints: (_, o) => ((locked = o.locked), () => {}), told: () => told++, boxes: () => boxes }) },
    events: { on: (n, f) => (on[n] = f) }, actions: { register: (n, f) => (on["do:" + n] = f) }, ui: { push: (n, x) => pushed.push(x.key) },
  };
  require("../core/plugins/free-decals/main.js")(ctx);
  return { on, pushed, locked: (k) => locked(k), told: () => told };
}
const game = (more) => ({ ...more });
const match = (id, o = {}) => ({ id, homeId: 1, awayId: 2, homeWins: 2, awayWins: 0, played: true, games: [game(), game()], ...o });

test("a won series counts when it was started here and really played; a final brings a title too", () => {
  const dir = tempDir("rlc-decal-rewards-");
  const p = start(dir);
  const play = (f, args) => {
    const state = { userTeamId: 1, fixtures: [f] };
    p.on["game:match-starting"]({ state, args: args || [f.id] });
    p.on["game:match-finished"]({ state });
    p.on["game:match-finished"]({ state });
  };
  p.on["game:match-finished"]({ state: { userTeamId: 1, fixtures: [match(90)] } }); // not started here
  play(match(1, { games: [game({ simulated: true }), game({ simulated: true })] }));
  play(match(2, { homeWins: 0, awayWins: 2 }));
  play(match(3), [3, true]); // only watched
  const n = () => p.on["do:view"]().themes.map((t) => t.n);
  assert.deepEqual(n(), [0, 0, 0]);
  play(match(4, { stage: "final" }));
  assert.deepEqual(n(), [1, 1, 0]);
  assert.deepEqual(p.pushed, ["raijin"]);
  assert.equal(p.locked("raijin"), false);
  assert.equal(p.locked("oni"), true);
  assert.equal(p.told(), 1);
  p.on["ranked:game"]({ how: "sim", won: true });
  p.on["ranked:game"]({ how: "rl", won: false });
  p.on["ranked:game"]({ how: "rl", won: true });
  p.on["road-to-pro:cup"]({ state: {}, place: 2 });
  assert.deepEqual(n(), [1, 1, 1]);
  // another start of BoostHub, another career: it is all still there
  assert.deepEqual(start(dir).on["do:view"]().themes.map((t) => t.n), [1, 1, 1]);
});

test("a drop of ours is opened once, what came out is there after a restart, and with everything won it waits", () => {
  const dir = tempDir("rlc-decal-box-");
  const box = { id: "00000000000000aa", name: "Animated Drop", kind: "animated" };
  const p = start(dir, [box]);
  assert.deepEqual(p.on["do:boxes"]().waiting, [{ ...box, left: 1 }]);
  const r = p.on["do:openBox"]({ id: box.id });
  assert.ok(r.ok && R.POOLS.animated.includes(r.got.key) && r.got.open && r.past.length === 44);
  assert.equal(p.locked(r.got.key), false);
  assert.equal(p.told(), 1);
  assert.equal(p.on["do:openBox"]({ id: box.id }).why, "gone");
  const again = start(dir, [box]);
  assert.deepEqual([again.on["do:boxes"]().waiting, again.locked(r.got.key)], [[], false]);
  fs.writeFileSync(path.join(dir, "rewards.json"), JSON.stringify({ have: R.POOLS.animated, won: ["petalfall"] }));
  const all = start(dir, [box]);
  assert.equal(all.on["do:openBox"]({ id: box.id }).why, "all");
  assert.equal(all.on["do:boxes"]().waiting.length, 1, "it is not lost");
});

test("every code of a drop is one drop: two codes, two times to open, also when the first was opened before the second came", () => {
  const dir = tempDir("rlc-decal-box-");
  const box = (n) => ({ id: "00000000000000aa", name: "Animated Drop", kind: "animated", n });
  const open = (p) => p.on["do:openBox"]({ id: box(1).id });
  const left = (p) => p.on["do:boxes"]().waiting.map((b) => b.left);
  const p = start(dir, [box(1)]);
  assert.equal(open(p).ok, true);
  assert.deepEqual(left(p), []);
  const two = start(dir, [box(3)]);
  assert.deepEqual(left(two), [2]);
  const got = [open(two).got.key, open(two).got.key];
  assert.deepEqual(left(two), []);
  assert.equal(open(two).why, "gone");
  assert.equal(new Set(got).size, 2, "never the same twice");
  assert.deepEqual(left(start(dir, [box(3)])), [], "after a restart");
  // what an older version wrote down: opened once
  fs.writeFileSync(path.join(dir, "rewards.json"), JSON.stringify({ boxes: { [box(1).id]: "petalfall" }, won: ["petalfall"] }));
  assert.deepEqual(left(start(dir, [box(2)])), [1]);
});

test("a locked design is not in the list and cannot be worn, but its picture is there for a friend who has it", () => {
  let shut = true;
  const one = { key: "oni", id: "a".repeat(16), name: "Oni", body: 23, hash: "b".repeat(20), anim: false, picture: () => Buffer.from("x"), thumb: () => null, share: () => null, rla: null, locked: () => shut };
  const lib = wraps.create({ dir: tempDir("rlc-decal-lock-"), log: { warn() {} }, gifts: () => [one] });
  assert.equal(lib.list().length, 0);
  assert.equal(lib.get(one.id), null);
  assert.ok(lib.byHash(one.hash), "a friend's");
  shut = false;
  assert.deepEqual(lib.list().map((x) => x.name), ["Oni"]);
  assert.equal(lib.get(one.id).name, "Oni");
});
