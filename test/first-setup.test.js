"use strict";

/**
 * A new install asks before it puts anything on the PC (core/boot/first-setup.js, plugins/setup, installer/install.js):
 * no answer = nothing happens, "no" and "later" too; an install from before has no such file and works as it always did.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const first = require("../core/boot/first-setup");
const checks = require("../core/plugins/setup/checks");
const setup = require("../core/plugins/setup/main");
const botsCopy = require("../core/plugins/setup/bots-copy");
const lib = require("../installer/lib");
const { tempDir } = require("./fixtures/temp");

process.env.RLC_SETUP_VERIFY_MS = "0";
const quiet = { info() {}, warn() {} };
const put = (f, text) => (fs.mkdirSync(path.dirname(f), { recursive: true }), fs.writeFileSync(f, text));
const read = (f) => fs.readFileSync(f, "utf8");

/** RL Career Hub's data folder with two careers and bots, and a new BoostHub that has asked nothing yet */
function pc(answers = {}) {
  const base = tempDir("bh-first-"), from = path.join(base, "hub"), userData = path.join(base, "root", "data"), dataDir = path.join(userData, "rlc-core");
  put(path.join(from, "saves", "a.json"), '{"a":1}');
  put(path.join(from, "saves", "b.json"), '{"b":1}');
  put(path.join(from, "appearance.json"), "theirs");
  put(path.join(from, "Local Storage", "x"), "browser");
  put(path.join(from, "Cache", "x"), "cache");
  put(path.join(from, "rlbot", "bots", "nexto.py"), "bot");
  put(path.join(from, "rlbot", "player-bots-ready.json"), "{}");
  first.write(dataDir, { v: 1, at: "", from, saves: 2, savesMb: 1, bots: { mb: 2000, files: 2 }, answers: { ...Object.fromEntries(first.KEYS.map((k) => [k, null])), ...answers }, todo: {}, did: {} });
  return { base, from, userData, dataDir };
}
/** the setup plugin alone, with what it calls */
function plugin(p) {
  const does = {}, svc = { put: 0 }, on = {};
  const ctx = { filesDir: path.join(p.dataDir, "plugins", "setup"), log: quiet, data: { x: {}, load() { return this.x; }, save() {}, saveNow() {} }, game: { get: () => null, has: () => false }, services: { get: () => ({ state: () => ({ dll: svc.put > 0, line: svc.put > 0, same: svc.put > 0 }), installNow: async () => (svc.put++, { dll: true, line: true, same: true }) }) }, events: { on: (n, f) => (on[n] = f) }, actions: { register: (n, f) => (does[n] = f) }, ui: { push() {} } };
  const desk = [];
  setup.start(ctx, undefined, { desktop: (why) => desk.push(why) });
  return { does, svc, desk, ctx };
}
const until = async (f) => {
  for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(f(), "it did not happen in time");
};

test("first setup: without the file nothing waits, and a question that was not asked does not wait either", () => {
  const dir = tempDir("bh-first-old-");
  for (const k of first.KEYS) assert.deepEqual([first.waits(dir, k), first.answerOf(dir, k)], [false, undefined]);
  assert.equal(first.answer(dir, "bm", "yes"), null);
  assert.equal(fs.existsSync(path.join(dir, first.NAME)), false, "none is made");
  assert.equal(first.takeSaves(dir), false);
  const p = pc();
  for (const k of first.KEYS) assert.equal(first.waits(p.dataDir, k), true, k);
  first.answer(p.dataDir, "bm", "later");
  assert.equal(first.waits(p.dataDir, "bm"), true);
  first.answer(p.dataDir, "bm", "no");
  assert.equal(first.waits(p.dataDir, "bm"), false);
  assert.equal(first.answer(p.dataDir, "bm", "maybe"), null);
  assert.equal(first.answer(p.dataDir, "other", "yes"), null);
});

test("first setup: the careers come at the next start after a yes, the original stays; one that is here is never written over", () => {
  const p = pc();
  put(path.join(p.userData, "appearance.json"), "new");
  assert.equal(first.takeSaves(p.userData), false, "not asked for");
  first.answer(p.dataDir, "saves", "yes");
  first.answer(p.dataDir, "saves", "no");
  assert.equal(first.takeSaves(p.userData), false, "taken back");
  first.answer(p.dataDir, "saves", "yes");
  assert.equal(first.takeSaves(p.userData), true);
  assert.deepEqual(fs.readdirSync(path.join(p.userData, "saves")), ["a.json", "b.json"]);
  assert.equal(read(path.join(p.userData, "appearance.json")), "theirs");
  for (const n of ["Local Storage", "Cache", "rlbot"]) assert.equal(fs.existsSync(path.join(p.userData, n)), false, n);
  assert.equal(first.read(p.dataDir).did.saves.count, 2);
  assert.equal(first.takeSaves(p.userData), false, "once");
  // somebody who has played here meanwhile: only what is missing
  const q = pc();
  put(path.join(q.userData, "saves", "a.json"), "mine");
  put(path.join(q.userData, "appearance.json"), "mine");
  first.answer(q.dataDir, "saves", "yes");
  first.takeSaves(q.userData);
  assert.deepEqual([read(path.join(q.userData, "saves", "a.json")), read(path.join(q.userData, "saves", "b.json")), read(path.join(q.userData, "appearance.json"))], ["mine", '{"b":1}', "mine"]);
  // the folder is gone: said, and tried again
  const r = pc();
  first.answer(r.dataDir, "saves", "yes");
  fs.renameSync(r.from, r.from + "-away");
  first.takeSaves(r.userData);
  assert.match(first.read(r.dataDir).did.saves.error, /not there/);
  assert.equal(first.read(r.dataDir).todo.saves, true);
});

test("first setup: the plugin does nothing before an answer, and each thing after its yes", async () => {
  const p = pc();
  const { does, svc, desk } = plugin(p);
  assert.deepEqual(does.status(), { done: false, first: true, open: first.KEYS });
  assert.equal(fs.existsSync(path.join(p.userData, "rlbot")), false);
  for (const k of first.KEYS) assert.deepEqual(await does.choose({ key: k, value: "later" }), { ok: true });
  assert.deepEqual([svc.put, desk.length, fs.existsSync(path.join(p.userData, "rlbot")), first.read(p.dataDir).todo], [0, 0, false, {}]);
  for (const k of first.KEYS) assert.equal((await does.choose({ key: k, value: "no" })).ok, true);
  assert.deepEqual([svc.put, fs.existsSync(path.join(p.userData, "rlbot"))], [0, false]);
  assert.equal((await does.choose({ key: "bm", value: "yes" })).restart, true);
  assert.equal(svc.put, 1);
  assert.equal((await does.choose({ key: "bots", value: "yes" })).ok, true);
  await until(() => fs.existsSync(path.join(p.userData, "rlbot", "player-bots-ready.json")) && !fs.existsSync(path.join(p.userData, "rlbot", lib.BOTS_TODO)));
  assert.equal(read(path.join(p.userData, "rlbot", "bots", "nexto.py")), "bot");
  assert.equal((await does.choose({ key: "nothing", value: "yes" })).ok, false);
});

test("first setup: skipping leaves it all open, said at three starts at most", async () => {
  const p = pc({ bm: "yes" });
  const { does } = plugin(p);
  does.skipRest();
  assert.deepEqual([first.answerOf(p.dataDir, "bm"), first.answerOf(p.dataDir, "bots")], ["yes", "later"]);
  assert.deepEqual(does.reminder().open, [], "not while the setup was never finished");
  does.finish();
  const told = [1, 2, 3, 4].map(() => does.reminder().open.length);
  assert.deepEqual(told, [7, 7, 7, 0]);
});

test("first setup: a copy of the bots that was cut off goes on, the ready files last", async () => {
  const p = pc({ bots: "yes" });
  const to = path.join(p.userData, "rlbot");
  put(path.join(to, lib.BOTS_TODO), JSON.stringify({ from: path.join(p.from, "rlbot") }));
  plugin(p); // the next start
  await until(() => !fs.existsSync(path.join(to, lib.BOTS_TODO)));
  assert.ok(fs.existsSync(path.join(to, "player-bots-ready.json")));
  const none = botsCopy.create({ userData: p.userData, log: quiet });
  assert.equal(none.start(), false, "nothing noted, nothing to do");
  assert.equal(none.start(to), false, "never onto itself");
});

test("first setup: every question says how big, where and what is missing without it; none is chosen beforehand", () => {
  const p = pc();
  const facts = (over = {}) => ({ hub: true, rl: { exe: "C:\\RL\\Binaries\\Win64\\RocketLeague.exe" }, bm: { dir: "C:\\bm" }, bots: false, ownPart: { bm: true, shipped: true, enabled: true }, plugins: [{ id: "ranked", enabled: true, source: "builtin" }], updates: { auto: false, betas: true }, voices: { installed: false, mb: 115 }, saves: { count: 0 }, first: first.read(p.dataDir), ...over });
  const v = checks.view(facts());
  const asks = v.steps.filter((s) => s.state === "ask");
  assert.deepEqual(asks.map((s) => s.choice.key), ["saves", "bots", "bm", "posters", "voices", "plugins", "desktop", "updates"]);
  for (const s of asks) {
    assert.equal(s.choice.value, null);
    assert.ok(s.choice.rows.length >= 2 && s.choice.options.length === 2 && !s.fix, s.id);
    assert.ok(!/[\u00df]/.test(JSON.stringify(s)), s.id);
  }
  assert.equal(v.summary.open, 8);
  assert.equal(v.summary.ready, false);
  assert.match(JSON.stringify(v.steps.find((s) => s.id === "posters").choice.rows), /C:\\\\\\\\RL\\\\\\\\TAGame|C:\\\\RL\\\\TAGame/);
  for (const k of first.KEYS) first.answer(p.dataDir, k, "no");
  const no = checks.view(facts());
  assert.equal(no.steps.filter((s) => s.state === "ask").length, 0);
  assert.ok(!no.summary.missing.some((m) => m.step === "own-bm"), "left out on purpose is not missing");
  assert.equal(no.steps.find((s) => s.id === "plugins").toggles.length, 1);
  // an install from before: the same nine steps, no question
  const old = checks.view(facts({ first: null }));
  assert.deepEqual(old.steps.map((s) => s.id), checks.ORDER);
  assert.ok(old.steps.every((s) => !s.choice));
  // every plugin that can be left out is there
  for (const x of checks.PARTS) for (const id of x.plugins) assert.ok(fs.existsSync(path.join(__dirname, "../core/plugins", id, "plugin.json")), id);
});

test("first setup: the menu stays in its own window until our part may go into BakkesMod", () => {
  const { wanted } = require("../core/boot/ingame");
  const p = pc();
  const bakkes = path.join(p.base, "bm");
  fs.mkdirSync(path.join(bakkes, "plugins"), { recursive: true });
  const was = process.env.BOOSTHUB_INGAME;
  delete process.env.BOOSTHUB_INGAME;
  try {
    const now = (a) => (a && first.answer(p.dataDir, "bm", a), wanted(p.dataDir, bakkes));
    assert.deepEqual([now(), now("later"), now("no"), now("yes")], [false, false, false, true]);
    assert.equal(wanted(tempDir("bh-first-old2-"), bakkes), true, "an install from before");
  } finally {
    if (was !== undefined) process.env.BOOSTHUB_INGAME = was;
  }
});

test("extras: each is a real switch that is off at first, asked once, a new one by itself", () => {
  const EX = require("../core/plugins/setup/extras");
  const manifest = (id) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "core", "plugins", id, "plugin.json"), "utf8"));
  for (const x of EX.EXTRAS) {
    for (const text of [x.title, x.text, ...(x.more ? [x.more.title, x.more.text, x.more.have] : [])]) assert.ok(text.de && text.en && !/ß/.test(text.de), x.id);
    if (x.call) assert.match(fs.readFileSync(path.join(__dirname, "..", "core", "plugins", x.call[0], "main.js"), "utf8"), new RegExp(`register\\("${x.call[1]}"`), x.id);
    (x.set || []).forEach(([plugin, key, on, off], i) => {
      const s = manifest(plugin).settings.find((y) => y.key === key);
      assert.ok(s, `${plugin}/${key}`);
      for (const v of [on, off].filter((y) => y !== null)) assert.ok(s.type === "boolean" ? typeof v === "boolean" : s.options.some((o) => o.value === v), `${plugin}/${key}: ${v}`);
      if (!i) assert.equal(s.default, off, `${plugin}/${key} is off until somebody wants it`);
    });
  }
  const ids = EX.EXTRAS.map((x) => x.id);
  assert.deepEqual(EX.open({}, null), ids);
  assert.deepEqual(EX.open({ casters: "2027", crowd: "2027" }, null), ids.filter((x) => x !== "casters" && x !== "crowd"));
  assert.ok(!EX.open({}, { answers: { voices: "no" } }).includes("casters"), "a new install was asked about the voices already");
  assert.ok(EX.open({}, { answers: { voices: "later" } }).includes("casters"));
});

test("extras: asked only after the setup, and never again once answered", () => {
  const p = pc({ voices: "later" });
  const { does, ctx } = plugin(p);
  assert.deepEqual(does.extras().ask, [], "not before the setup is through");
  does.finish();
  const all = does.extras();
  assert.deepEqual(all.ask, all.list.map((x) => x.id));
  does.extrasAsked({ ids: all.ask });
  assert.deepEqual(does.extras().ask, []);
  assert.deepEqual(Object.keys(ctx.data.x.extras), all.ask, "kept with the install");
});
