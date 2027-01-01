"use strict";
// BoostHub's own goal explosion (plugin goal-explosions): a gift of three days, kept for good, off until it is put on,
// told to Rocket League only when there is something to tell; its page and its place in the garages.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "..", "core", "plugins", "goal-explosions");
const R = require(path.join(DIR, "rules.js"));
const { validateManifest } = require("../core/kernel/manifest");
const { tempDir } = require("./fixtures/temp");

const at = (...x) => new Date(...x).getTime();

test("the gift: from the first moment of January 1 to the last of January 3, 2027", () => {
  assert.equal(R.phase(at(2026, 11, 31, 23, 59, 59)), "before");
  assert.equal(R.phase(at(2027, 0, 1, 0, 0, 0)), "open");
  assert.equal(R.phase(at(2027, 0, 3, 23, 59, 59)), "open");
  assert.equal(R.phase(at(2027, 0, 4)), "over");
  assert.ok(R.played([at(2026, 5, 1), at(2027, 0, 2, 12)]));
  assert.ok(!R.played([at(2026, 11, 31, 20), at(2027, 0, 4, 1)]) && !R.played([]));
  assert.deepEqual(R.clean({ own: { boosthub: { at: 5, from: "code" }, what: {} }, told: 1 }), { own: { boosthub: { at: 5, from: "code" } }, looked: false, told: true, seen: false, pick: "" });
  assert.deepEqual(R.clean("broken").own, {});
});

function start(t, when, o = {}) {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: when });
  const dir = o.dir || tempDir("rlc-goalfx-");
  const saves = o.saves || path.join(dir, "no saves");
  const on = {}, acts = {}, sent = [], pushed = [], values = { on: false, detail: "full", ...(o.values || {}) };
  let changed = () => {};
  let service = null;
  const bm = { send: (cmd, p) => (o.offline ? false : (sent.push([cmd, p]), true)), state: () => ({ alive: !!o.alive }) };
  const ctx = {
    filesDir: path.join(dir, "files"), t: (x) => x.en, log: { info() {}, warn(...a) { if (!/saves/.test(a[0])) throw new Error(a.join(" ")); } },
    game: { get: (_, n) => (n === "savesDir" ? () => saves : null) },
    services: { has: (n) => n === "bm-plugin", get: () => bm, provide: (_, s) => (service = s) },
    settings: { get: (k) => values[k], set: (k, v) => ((values[k] = v), changed()), onChange: (f) => (changed = f) },
    events: { on: (n, f) => (on[n] = f) }, actions: { register: (n, f) => (acts[n] = f) }, ui: { push: (n) => pushed.push(n) },
  };
  const kept = require(path.join(DIR, "main.js"))(ctx);
  return { dir, acts, sent, pushed, values, on, service: () => service, stop: () => (kept.deactivate(), t.mock.timers.reset()), ctx };
}

test("opened on one of the three days it is theirs, off until it is put on, and it stays", (t) => {
  const p = start(t, at(2027, 0, 2, 18));
  assert.deepEqual([p.acts.view().have, p.acts.view().on, p.acts.view().seen], [true, false, false]);
  assert.deepEqual(p.sent, [], "nothing to tell Rocket League before it is on");
  assert.ok(p.pushed.includes("got"));
  assert.ok(p.acts.wear({ on: true }).ok);
  assert.deepEqual(p.sent, [["goal-fx", { on: true, light: false, pick: "boosthub" }]]);
  p.on["game:match-starting"]();
  assert.equal(p.sent.length, 1, "said once");
  p.ctx.settings.set("detail", "light");
  assert.deepEqual(p.sent.at(-1), ["goal-fx", { on: true, light: true, pick: "boosthub" }]);
  p.acts.seen();
  p.stop();
  assert.deepEqual(p.sent.at(-1), ["goal-fx", { on: false }], "switched off with the plugin");
  // months later
  const q = start(t, at(2027, 6, 1), { dir: p.dir, values: { on: true } });
  assert.deepEqual([q.acts.view().have, q.acts.view().on, q.acts.view().seen], [true, true, true]);
  assert.deepEqual(q.sent[0], ["goal-fx", { on: true, light: false, pick: "boosthub" }], "said again at each start: Rocket League may have forgotten");
  assert.ok(q.acts.wear({ on: false }).ok);
  assert.deepEqual(q.sent.at(-1), ["goal-fx", { on: false, light: false, pick: "boosthub" }]);
  q.stop();
});

test("before the days nobody has it; a hub that stays open over midnight gives it", (t) => {
  const p = start(t, at(2026, 11, 31, 23, 50));
  assert.equal(p.acts.view().have, false);
  assert.equal(p.acts.wear({ on: true }).ok, false);
  assert.equal(p.values.on, false);
  assert.equal(p.acts.show().ok, false);
  t.mock.timers.tick(11 * 60000);
  assert.equal(p.acts.view().have, true);
  p.stop();
});

test("after the days: only who played on them, and the saves are looked at once", (t) => {
  const dir = tempDir("rlc-goalfx-saves-");
  const saves = path.join(dir, "saves");
  fs.mkdirSync(path.join(saves, "backups", "one"), { recursive: true });
  const file = path.join(saves, "backups", "one", "a.json");
  fs.writeFileSync(file, "{}");
  fs.utimesSync(file, new Date(2027, 0, 5), new Date(2027, 0, 5));
  let p = start(t, at(2027, 0, 9), { dir, saves });
  assert.equal(p.acts.view().have, false);
  p.stop();
  fs.utimesSync(file, new Date(2027, 0, 2), new Date(2027, 0, 2));
  p = start(t, at(2027, 0, 10), { dir, saves });
  assert.equal(p.acts.view().have, false, "looked already");
  p.stop();
  p = start(t, at(2027, 0, 10), { saves });
  assert.equal(p.acts.view().have, true, "played on January 2 with an older version");
  p.stop();
});

test("a code or a drop can give it; Rocket League away or closed is said", (t) => {
  const p = start(t, at(2027, 2, 1), { offline: true });
  assert.equal(p.service().has("boosthub"), false);
  assert.equal(p.service().give("nothing like it"), false);
  assert.equal(p.service().give("boosthub", "code"), true);
  assert.equal(p.service().give("boosthub", "code"), false, "once");
  assert.equal(p.acts.show().ok, false);
  p.acts.wear({ on: true });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(p.ctx.filesDir, "owned.json"), "utf8")).told, false, "not told: said again at the next match");
  p.stop();
  const q = start(t, at(2027, 0, 1), { alive: true });
  assert.ok(q.acts.show().ok);
  assert.deepEqual(q.sent, [["goal-fx", { show: true, pick: "boosthub" }]]);
  q.stop();
});

test("the menu looks at one: a season's before it is earned, never the gift of others; without one it is over", (t) => {
  const p = start(t, at(2027, 2, 1), { alive: true });
  assert.ok(p.acts.look({ id: "rk-3-5" }).ok);
  assert.equal(p.acts.look({ id: "boosthub" }).ok, false);
  assert.equal(p.acts.look({ id: "rk-4-5" }).ok, false, "season 4 has decals");
  assert.ok(p.acts.look(null).ok);
  assert.deepEqual(p.sent, [["goal-fx", { look: "rk-3-5" }], ["goal-fx", { look: "" }]]);
  p.stop();
  const q = start(t, at(2027, 2, 1));
  assert.equal(q.acts.look({ id: "rk-3-5" }).ok, false, "Rocket League is closed");
  q.stop();
});

test("the explosion behind the menu is a picture: no step aside, nobody demolished, the same message on both sides", () => {
  const cpp = fs.readFileSync(path.join(__dirname, "..", "bakkesmod", "src", "goalfx_game.cpp"), "utf8");
  assert.match(cpp, /c\.has\("look"\)\) goalFxSee/);
  assert.match(cpp, /fxShowNo_ == 10 && fxSince_ && !fxHit_ && !fxSee_\.on\(\)/, "the bomb takes no car with it");
  assert.doesNotMatch(cpp, /igFreeAsk_/, "the menu stays");
  assert.doesNotMatch(cpp, /fxMaking_\.wait\(\), fxMaking_\.get/, "the game never waits for shaders");
  const garage = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "ingame", "ui", "p-garage.js"), "utf8");
  const beat = Number(/Date\.now\(\) - toldAt < (\d+)/.exec(garage)[1]), keep = Number(/kKeep = (\d+)/.exec(fs.readFileSync(path.join(__dirname, "..", "bakkesmod", "src", "goalfx_look.h"), "utf8"))[1]);
  assert.ok(beat * 2 < keep, "said again well before the plugin takes the page for gone");
});

test("its files are there, and every menu, both garages and the performance levels know it", () => {
  const m = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepEqual(validateManifest(m).errors || [], []);
  for (const f of ["art/boosthub.webm", "art/boosthub.jpg"]) assert.ok(fs.statSync(path.join(DIR, f)).size < 700000, f);
  const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  for (const f of m.renderer) assert.ok(fs.existsSync(path.join(DIR, f)), f);
  for (const f of ["core/renderer/page-settings.js", "core/plugins/ingame/ui/p-settings.js", "core/plugins/ingame/ui/home.js", "core/plugins/ingame/ui/frame.js", "core/plugins/setup/checks.js"]) assert.match(read(f), /goal-explosions/, f);
  for (const f of ["core/plugins/car-presets/ui.js", "core/plugins/ingame/ui/p-garage.js"]) assert.match(read(f), /RLC\.goalExplosions/, f);
  const G = require("../core/plugins/performance/graphics");
  assert.deepEqual([G.LEVELS.low, G.LEVELS.medium, G.LEVELS.high, G.PLAIN].map((x) => x["goal-explosions/detail"]), ["light", "light", "full", "full"]);
  assert.ok(require("../core/plugins/car-presets/bm-link").COMMANDS.includes("goal-fx"));
});
