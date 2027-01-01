"use strict";

/** What makes BoostHub quick on a slow PC must not change what comes out of it. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const W = require("../core/plugins/ranked/world");
const T = require("../core/plugins/tournaments/logic");
const B = require("../core/plugins/bot-tuning/tuning");
const { guardSaves } = require("../core/game/saves");
const { HookRegistry, objectTarget } = require("../core/kernel/hooks");
const { tempDir } = require("./fixtures/temp");

test("ladder: the first ones alone are the first ones of the whole ladder, ties and the user included", () => {
  const pros = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, rating: 60 + (i % 35), age: 20, region: "eu" }));
  const w = W.seedWorld({ seed: "best", size: "small", today: "2026-01-10", season: 1, pros, top: "real" });
  for (const mode of [1, 2, 3]) {
    const all = W.ladder(w, mode);
    for (const best of [1, 3, 10]) assert.deepEqual(W.ladder(w, mode, { best }).slice(0, best), all.slice(0, best));
    assert.deepEqual(W.mmrs(w, mode), all.map((e) => e.mmr));
    const me = { key: "u", kind: "u", id: 0, mmr: all[0].mmr };
    assert.equal(W.ladder(w, mode, { best: 1, extra: [me] })[0].kind, "u");
  }
});

test("tournaments: the clubs that can take part, with players looked up once", () => {
  const players = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, rating: 60 + ((i * 7) % 30), retired: i % 13 === 0 }));
  const teams = Array.from({ length: 10 }, (_, t) => ({ id: t + 1, name: `T${t}`, region: "EU", playerIds: [1, 2, 3, 4].map((k) => t * 4 + k) }));
  const state = { players, teams, ranking: {}, mode: "manager" };
  const got = T.candidates(state, 3);
  assert.ok(got.length > 5);
  // the same list with a player who is gone: nothing of the last time is kept
  state.players = players.filter((p) => p.id > 4);
  assert.ok(!T.candidates(state, 3).some((c) => c.id === 1));
});

test("bots: one thread for the maths on a PC that needs it, a fast one stays as it was", () => {
  assert.equal(B.fewThreads({ threads: 12, memGB: 31 }), true);
  assert.equal(B.fewThreads({ threads: 20, memGB: 15.8 }), true);
  assert.equal(B.fewThreads({ threads: 16, memGB: 31 }), false);
  const py = fs.readFileSync(path.join(__dirname, "../core/plugins/bot-tuning/relay/light.py"), "utf8");
  for (const [k, v] of Object.entries(B.THREAD_ENV)) assert.ok(py.includes(`"${k}": "${v}"`), k);
});

test("saves: written without spaces, the old one is not read again when it is ours, any other one is", () => {
  const dir = tempDir("rlc-speed-");
  const hooks = new HookRegistry({ logger: { error() {}, warn() {}, info() {} } });
  const reads = /** @type {string[]} */ ([]);
  const file = (/** @type {string} */ id) => path.join(dir, id + ".json");
  /** the two functions of the game, as RL Career Hub 0.2.0-beta.38 has them */
  const game = {
    readSaveFile: (/** @type {string} */ f, /** @type {any} */ _id) => {
      reads.push(path.basename(f));
      try {
        return JSON.parse(fs.readFileSync(f, "utf8"));
      } catch (e) {
        return null;
      }
    },
    writeSave: (/** @type {string} */ id, /** @type {any} */ save) => {
      const f = file(id);
      fs.writeFileSync(f + ".tmp", JSON.stringify({ ...save, savedAt: "x" }, null, 1));
      if (fs.existsSync(f) && game.readSaveFile(f, id)) fs.renameSync(f, f + ".bak");
      fs.renameSync(f + ".tmp", f);
    },
  };
  const ensureHook = (/** @type {string} */ name) => {
    const key = name.replace("main:", "");
    if (!(key in game)) return false;
    if (!hooks.has(name)) hooks.define(name, objectTarget(game, key));
    return true;
  };
  guardSaves({ ensureHook, hooks, events: { emit() {} } }, (n) => (n === "saveFilePath" ? file : null), { warn() {}, error() {} });
  const read = (/** @type {string} */ f, /** @type {string} */ id) => game.readSaveFile(f, id);
  const write = (/** @type {string} */ id, /** @type {any} */ save) => game.writeSave(id, save);
  try {
    const save = (/** @type {number} */ n) => ({ name: "a", state: { teams: [], players: [], n } });
    write("a", save(1));
    write("a", save(2));
    assert.deepEqual(reads, [], "the one we wrote ourselves");
    assert.ok(!fs.readFileSync(file("a"), "utf8").includes("\n"));
    assert.equal(JSON.stringify({ a: 1 }, null, 1), '{\n "a": 1\n}', "nobody else's texts change");
    assert.equal(read(file("a"), "a").state.n, 2, "asked for itself it is read as ever");
    assert.equal(JSON.parse(fs.readFileSync(file("a") + ".bak", "utf8")).state.n, 1);
    // somebody else changed the file (a sync tool): it is looked at before it becomes the copy
    reads.length = 0;
    fs.writeFileSync(file("a"), "broken");
    write("a", save(3));
    assert.deepEqual(reads, ["a.json"]);
    assert.equal(JSON.parse(fs.readFileSync(file("a") + ".bak", "utf8")).state.n, 1, "a broken one is never the copy");
    assert.equal(read(file("a"), "a").state.n, 3);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("light bots: a match that ran badly makes the automatic ones light, a good one or a small one does not", () => {
  const pc = { threads: 12, memGB: 16 };
  assert.equal(B.lightLevel("auto", pc), "off");
  assert.equal(B.lightLevel("auto", { ...pc, tired: true }), "light");
  assert.equal(B.lightLevel("off", { ...pc, tired: true }), "off", "whoever switched them off keeps that");
  const f = { cars: 6, seconds: 200, fps: 90, low: 55 };
  assert.equal(B.tiredBy(f), false);
  assert.equal(B.tiredBy({ ...f, low: 30 }), true);
  assert.equal(B.tiredBy({ ...f, fps: 50, low: 44 }), true);
  assert.equal(B.tiredBy({ ...f, low: 30, cars: 2 }), false);
  assert.equal(B.tiredBy({ ...f, low: 30, seconds: 30 }), false);
  assert.equal(B.tiredBy(null), false);
});

test("item pictures: what cannot be made is remembered for this Rocket League, and tried again after its update", () => {
  const N = require("../core/plugins/car-presets/thumb-notes");
  const dir = tempDir("rlc-notes-");
  const file = path.join(dir, "none.json");
  try {
    let n = N.createNotes({ file, stamp: "1:1" });
    n.ours.add("Wheel_A");
    n.game.add("Wheel_B");
    assert.equal(n.isDone(), false);
    n.setDone();
    n = N.createNotes({ file, stamp: "1:1" });
    assert.deepEqual([n.ours.has("wheel_a"), n.game.has("WHEEL_B"), n.isDone()], [true, true, true]);
    n = N.createNotes({ file, stamp: "2:1" });
    assert.deepEqual([n.ours.has("wheel_a"), n.isDone()], [false, false], "another Rocket League");
    n = N.createNotes({ file, stamp: "1:1", now: () => Date.now() + (N.MAX_DAYS + 1) * 864e5 });
    assert.equal(n.isDone(), false, "after a month");
    n = N.createNotes({ file, stamp: "" });
    assert.equal(n.isDone(), false, "a Rocket League nothing is known of");
    // what beta.40 and earlier wrote: "the game has none" was often only late, and "off" stood there for a month
    fs.writeFileSync(file, JSON.stringify({ stamp: "1:1", since: Date.now(), done: true, off: true, none: ["wheel_a"], game: ["body_mudpie_t"] }));
    n = N.createNotes({ file, stamp: "1:1" });
    assert.deepEqual([n.ours.has("Wheel_A"), n.isDone(), n.game.has("Body_Mudpie_T")], [true, true, false]);
    fs.writeFileSync(file, "{broken");
    assert.equal(N.createNotes({ file, stamp: "1:1" }).isDone(), false);
    // the folder of the pictures' packages -> the program beside it
    const cooked = path.join(dir, "TAGame", "CookedPCConsole");
    fs.mkdirSync(cooked, { recursive: true });
    assert.equal(N.gameStamp(cooked), "");
    fs.mkdirSync(path.join(dir, "Binaries", "Win64"), { recursive: true });
    fs.writeFileSync(path.join(dir, "Binaries", "Win64", "RocketLeague.exe"), "x");
    assert.match(N.gameStamp(cooked), /^1:\d+$/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
