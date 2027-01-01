"use strict";
// Mechanics training (plugin mechanics, bakkesmod/src/mech.cpp): the same lessons on both sides, a start that waits for
// Rocket League, the progress checked and kept, settings that can be changed in both places, and its page in every menu.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "..", "core", "plugins", "mechanics");
const R = require(path.join(DIR, "rules.js"));
const link = require("../core/plugins/car-presets/bm-link");
const { validateManifest } = require("../core/kernel/manifest");
const SRC = path.join(__dirname, "..", "bakkesmod", "src");

test("the lessons are the ones in Rocket League, in the same order and with the same names", () => {
  const cpp = fs.readFileSync(path.join(SRC, "mech.cpp"), "utf8");
  const rows = [...cpp.matchAll(/\{"((?:half|speed|air|wall|reset)-\d)", Move::(\w+), Goal::\w+, Place::\w+, "([^"]+)", "([^"]+)", "([^"]+)", "([^"]+)", ([\d.]+)f\}/g)];
  assert.deepEqual(rows.map((m) => m[1]), R.IDS);
  rows.forEach((m, i) => {
    const l = R.LESSONS[i];
    assert.equal(m[2].toLowerCase(), l.move);
    assert.deepEqual([m[3], m[4], m[5], m[6]], [l.title.de, l.title.en, l.text.de, l.text.en], l.id);
    assert.equal(Number(m[7]) > 0, !!l.clock, `${l.id}: a clock here and there`);
  });
  // five moves, four lessons each, in this order: the menu in Rocket League counts on it
  assert.deepEqual(R.MOVES.map((m) => R.LESSONS.filter((l) => l.move === m.id).length), [4, 4, 4, 4, 4]);
  assert.deepEqual(R.LESSONS.map((l) => R.MOVES.findIndex((m) => m.id === l.move)), R.LESSONS.map((_, i) => Math.floor(i / 4)));
  const modes = /enum class Mode \{ ([^}]+) \}/.exec(fs.readFileSync(path.join(SRC, "mech.h"), "utf8"))[1].split(", ").map((x) => x.toLowerCase());
  assert.deepEqual(modes, R.MODES);
  assert.ok(link.COMMANDS.includes("mechanics"));
});

test("the settings go to Rocket League and come back the same", () => {
  const m = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepEqual(validateManifest(m).errors || [], []);
  const of = (key) => m.settings.find((s) => s.key === key);
  assert.deepEqual(of("mode").options.map((o) => o.value), R.MODES);
  assert.deepEqual(of("wait").options.map((o) => o.value), R.WAITS);
  assert.deepEqual(of("slow").options.map((o) => o.value), R.SLOW);
  const plain = Object.fromEntries(m.settings.map((s) => [s.key, s.default]));
  assert.deepEqual(R.toGame((k) => plain[k]), { mode: 0, slow: 35, side: 1, wait: 1, ghost: true, inputs: true });
  for (const mode of R.MODES)
    for (const wait of R.WAITS) {
      const mine = { mode, wait, slow: "50", side: "left", ghost: false, inputs: true };
      assert.deepEqual(R.fromGame(R.toGame((k) => mine[k])), mine);
    }
  assert.equal(R.fromGame({ slow: 45 }).slow, "50", "a step between ours: the nearest");
  assert.equal(R.fromGame(null), null);
  assert.deepEqual(R.keys((k) => plain[k]), { pad: { menu: "XboxTypeS_DPad_Up", restart: "XboxTypeS_DPad_Left", demo: "XboxTypeS_DPad_Down", speed: "XboxTypeS_DPad_Right" }, kb: { menu: "Up", restart: "Left", demo: "Down", speed: "Right" } });
  assert.equal(R.keys((k) => (k === "keyMenuPad" ? 'x"; quit' : "")).pad.menu, "XboxTypeS_DPad_Up");
});

test("the progress is checked, and one goes on where one is", () => {
  const s = R.clean({ lesson: "half-2", progress: { "half-1": { stage: 9, won: 1, tries: 10, clean: 99, bestRow: 4, best: 1.2345 }, "half-2": { stage: 1, tries: 3, clean: 1, best: 99 }, "half-3": { tries: 0 }, other: { tries: 5 } } });
  assert.deepEqual(Object.keys(s.progress), ["half-1", "half-2"]);
  assert.deepEqual([s.progress["half-1"].stage, s.progress["half-1"].clean, s.progress["half-1"].best], [4, 10, 1.235]);
  assert.equal(s.progress["half-2"].best, 0);
  assert.equal(R.next(s, "half").id, "half-2");
  assert.equal(R.next(s, "speed").id, "speed-1");
  assert.deepEqual(R.sum(s, "half"), { tries: 13, clean: 11, row: 4, done: 1 });
  const all = R.clean({ progress: Object.fromEntries(R.IDS.map((id) => [id, { stage: 4, tries: 1 }])) });
  assert.equal(R.next(all, "half").id, "half-4", "all done: the last one");
  assert.deepEqual(R.clean("broken"), { v: 1, lesson: "half-1", progress: {} });
});

function start(t, o = {}) {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: 1000 });
  const m = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  const values = { ...Object.fromEntries(m.settings.map((s) => [s.key, s.default])), ...(o.values || {}) };
  const on = {}, acts = {}, sent = [], pushed = [], kept = {}, provided = {};
  let changed = () => {}, status = o.status || { alive: false }, saves = 0;
  const ctx = {
    t: (x) => x.en, log: { info() {}, warn(...a) { throw new Error(a.join(" ")); } },
    data: { load: () => kept, save: () => saves++ }, game: { state: () => o.state || {} },
    services: { provide: (n, x) => (provided[n] = x), has: (n) => (n === "training" ? !!o.training : n === "bm-plugin" && !o.none), get: (n) => n === "training" ? o.training : ({ status: () => status, send: (cmd, p) => (sent.push([cmd, p]), true) }) },
    settings: { get: (k) => values[k], set: (k, v) => ((values[k] = v), changed(k, v)), onChange: (f) => (changed = f) },
    events: { on: (n, f) => (on[n] = f) }, actions: { register: (n, f) => (acts[n] = f) }, ui: { push: (n) => pushed.push(n), snapshot() {} },
  };
  const back = require(path.join(DIR, "main.js"))(ctx);
  return { acts, on, provided, sent, pushed, values, kept, saves: () => saves, status: (s) => (status = s), set: ctx.settings.set, stop: () => (back.deactivate(), t.mock.timers.reset()) };
}

test("a lesson starts at once in an open Rocket League, and waits for one that is closed", (t) => {
  const p = start(t, { status: { alive: true, mechanics: 1, where: "freeplay" } });
  assert.deepEqual(p.acts.start({ lesson: "speed-3" }), { ok: true, open: false });
  assert.equal(p.sent[0][0], "mechanics");
  assert.deepEqual([p.sent[0][1].on, p.sent[0][1].lesson, p.sent[0][1].settings.mode], [true, "speed-3", 0]);
  assert.equal(p.acts.start({ lesson: "nonsense" }).ok, false);
  p.status({ alive: false });
  assert.deepEqual(p.acts.start({ lesson: "half-1" }), { ok: true, open: true });
  t.mock.timers.tick(5000);
  assert.equal(p.sent.length, 1, "nobody there yet");
  p.status({ alive: true, mechanics: 1, where: "menu" });
  t.mock.timers.tick(1000);
  assert.equal(p.sent[1][1].lesson, "half-1");
  t.mock.timers.tick(5000);
  assert.equal(p.sent.length, 2, "told once");
  p.stop();
});

test("the lessons in the air need the plugin that knows them: an older one in an open Rocket League says so", (t) => {
  assert.deepEqual(["half-1", "speed-4", "air-1", "wall-3", "reset-4", "x"].map(R.needs), [1, 1, 2, 2, 2, 1]);
  const p = start(t, { status: { alive: true, mechanics: 1, where: "freeplay" } });
  assert.match(p.acts.start({ lesson: "air-1" }).text, /Close Rocket League once/);
  assert.equal(p.sent.length, 0);
  assert.equal(p.acts.start({ lesson: "half-1" }).ok, true, "what it knows still goes");
  p.status({ alive: true, mechanics: 2, where: "freeplay" });
  assert.deepEqual(p.acts.start({ lesson: "reset-4" }), { ok: true, open: false });
  assert.equal(p.sent.at(-1)[1].lesson, "reset-4");
  // closed, and then an old one comes: it is not sent there
  p.status({ alive: false });
  p.acts.start({ lesson: "wall-1" });
  const n = p.sent.length;
  p.status({ alive: true, mechanics: 1, where: "menu" });
  t.mock.timers.tick(3000);
  assert.equal(p.sent.length, n);
  p.stop();
});

test("it says why it cannot start, and gives up waiting", (t) => {
  for (const o of [{ none: true }, { values: { enabled: false } }, { state: { pendingMatch: 5 } }, { status: { alive: true, where: "freeplay" } }, { status: { alive: true, mechanics: 1, where: "online" } }]) {
    const p = start(t, o);
    const r = p.acts.start({ lesson: "half-1" });
    assert.ok(r.ok === false && r.text.length > 10, JSON.stringify(o));
    assert.equal(p.sent.length, 0);
    p.stop();
  }
  const p = start(t);
  p.acts.start({ lesson: "half-1" });
  t.mock.timers.tick(160000);
  assert.ok(p.pushed.includes("failed"));
  p.status({ alive: true, mechanics: 1, where: "freeplay" });
  t.mock.timers.tick(5000);
  assert.equal(p.sent.length, 0);
  p.stop();
});

test("what Rocket League tells is kept, also settings changed there, and does not go back to it", (t) => {
  const p = start(t, { status: { alive: true, mechanics: 1, where: "freeplay" } });
  p.on["bm:mechanics"]({ lesson: "half-1", clean: true, state: { lesson: "half-1", settings: { mode: 4, slow: 50, side: -1, wait: 0, ghost: false, inputs: true }, progress: { "half-1": { stage: 2, tries: 7, clean: 4, bestRow: 3 } } } });
  assert.equal(p.acts.view().state.progress["half-1"].clean, 4);
  assert.ok(p.saves() > 0);
  assert.deepEqual([p.values.mode, p.values.slow, p.values.side, p.values.wait, p.values.ghost], ["full", "50", "left", "now", false]);
  assert.equal(p.sent.length, 0);
  assert.equal(p.acts.set({ key: "mode", value: "steps" }).ok, true);
  assert.equal(p.sent[0][1].settings.mode, 1);
  assert.equal(p.acts.set({ key: "mode", value: "x" }).ok, false);
  assert.equal(p.acts.set({ key: "enabled", value: false }).ok, false);
  p.status({ alive: true, mechanics: 1, mechanicsOn: true, where: "freeplay" });
  p.set("enabled", false);
  assert.deepEqual(p.sent.at(-1), ["mechanics", { on: false }]);
  p.stop();
});

test("a clean run is told to the training, which counts it; the rest of the run is not", (t) => {
  const counted = [];
  const p = start(t, { status: { alive: true, mechanics: 1, where: "freeplay" }, training: { lessonRun: (x) => counted.push(x) } });
  const say = (x) => p.on["bm:mechanics"]({ lesson: "half-1", ...x });
  say({ clean: true }), say({ clean: false }), say({ clean: true, done: true }), say({ clean: true, lesson: "nonsense" }), say({ off: true });
  assert.deepEqual(counted, [{ lesson: "half-1", clean: true, done: false }, { lesson: "half-1", clean: true, done: true }]);
  const s = p.provided.mechanics;
  assert.deepEqual([s.on(), s.next()], [true, "half-1"]);
  // what the people call a lesson, and when a move is learned from start to end
  assert.deepEqual([s.title("half-2").en, s.title("speed-2").en, s.title("wall-3").de], ["Half flip: Roll over", "The speed flip", "Wand-Aerial"]);
  assert.equal(s.title("nonsense"), null);
  assert.deepEqual([s.move("half-2").title.en, s.move("half-2").last, s.move("half-4").last, s.move("nonsense")], ["Half flip", false, true, null]);
  p.on["bm:mechanics"]({ state: { progress: { "half-1": { stage: 4, tries: 3 } } } });
  assert.equal(s.next(), "half-2");
  p.set("enabled", false);
  assert.equal(s.on(), false);
  p.stop();
  assert.equal(R.open(R.clean({ progress: Object.fromEntries(R.IDS.map((id) => [id, { stage: 4, tries: 1 }])) })), null, "all learned");
});

const view = { ok: true, on: true, running: false, state: R.clean({ progress: { "half-1": { stage: 4, tries: 9, clean: 6, bestRow: 4 }, "half-3": { stage: 2, tries: 4, clean: 2, best: 1.31 } } }) };
test("the lessons for the training pages: every move, the lesson to go on with, how one practises; no page of their own in any list", async () => {
  const { loadWindow } = require("../sdk/testing");
  const calls = [];
  for (const ingame of [true, false]) {
    const win = loadWindow(DIR, { ingame, snapshot: { on: true }, language: "en", invoke: (n, p) => (calls.push([n, p]), n === "view" ? view : { ok: true }) });
    const tab = win.tabs.get("mechanics.main");
    assert.equal(tab.visible(), false, "in no list");
    assert.equal(tab.action, true, "and its name still leads somewhere");
    assert.ok(!win.ingame || !win.ingame.ig || !win.ingame.ig.screens.has("tab/mechanics.main"));
  }
});

/** the window's part with the smallest window there is, and what it hands over */
function teach(o = {}) {
  const before = globalThis.RLC, hooks = {}, clicks = [], calls = [], settings = { mode: "coach", slow: "35", side: "right", wait: "short", ghost: true, inputs: true };
  const g = /** @type {any} */ (globalThis), doc = g.document;
  g.document = { head: null, querySelector: () => null, addEventListener: (_n, f) => clicks.push(f) };
  g.RLC = { invoke: async () => {}, ...(o.rlc || {}) };
  const ctx = {
    t: (x, v) => Object.entries(v || {}).reduce((s, [k, n]) => s.replace(`{${k}}`, n), typeof x === "string" ? x : x.en), dom: { h: () => ({}) }, mechanics: R, i18n: { locale: "en-US" }, snapshot: () => ({ on: true }),
    log: { warn() {}, error: (...a) => assert.fail(a.join(" ")) }, on() {}, settings: { get: (k) => settings[k] }, game: { has: () => true, render() {} }, hooks: { after: (n, f) => (hooks[n] = f) },
    ingame: { active: !!o.menu, place: o.menu ? "game" : "", update() {}, addStyle() {}, open: (...a) => calls.push(["open", ...a]) }, ui: { addTab: (x) => (ctx.tab = x), toast() {}, select: (x) => calls.push(["select", x]) },
    invoke: async (n, p) => (calls.push([n, p]), n === "view" ? view : n === "set" ? ((settings[p.key] = p.value), { ok: true }) : { ok: true }),
  };
  require(path.join(DIR, "ui.js"))(ctx);
  const press = (data) => clicks.forEach((f) => f({ target: { closest: () => ({ getAttribute: (k) => data[k] ?? null, hasAttribute: (k) => k in data }) }, preventDefault() {}, stopPropagation() {} }));
  return { m: g.RLC.mechanics, hooks, calls, press, tab: () => ctx.tab, stop: () => ((g.RLC = before), (g.document = doc)) };
}

test("the lessons, how far each one is, and what starts", async () => {
  const w = teach();
  w.m.moves(); // asks once
  await new Promise((r) => setImmediate(r));
  const [half, speed] = w.m.moves();
  assert.deepEqual([half.next.id, half.done, half.of, half.clean, half.tries, half.best], ["half-2", 1, 4, 8, 13, "1.31 s"]);
  assert.equal(speed.next.id, "speed-1");
  assert.deepEqual(half.list.map((l) => l.stage), [4, 0, 2, 0]);
  assert.deepEqual(w.m.moves().map((m) => m.next.id), ["half-2", "speed-1", "air-1", "wall-1", "reset-1"]);
  await w.m.start("half-2");
  assert.deepEqual(w.calls.at(-1), ["start", { lesson: "half-2" }]);
  assert.equal(w.m.move("half").next.coming, true, "the pressed one says that it comes");
  const n = w.calls.length;
  await w.m.start("half-3");
  assert.equal(w.calls.length, n, "one at a time");
  await w.m.choices()[0].step(1);
  assert.deepEqual(w.calls.at(-1), ["set", { key: "mode", value: "steps" }]);
  await w.m.choices()[0].step(-1);
  assert.deepEqual(w.calls.at(-1), ["set", { key: "mode", value: "coach" }]);
  assert.deepEqual(w.m.choices().map((c) => c.key), ["mode", "slow", "side", "wait", "ghost", "inputs"], "all six settings are still there");
  w.stop();
});

test("the classic window: rows for a player, one more tab for a manager, and old links", async () => {
  const w = teach({ rlc: { training: { openArea: (x) => w.calls.push(["area", x]) } } });
  w.m.moves();
  await new Promise((r) => setImmediate(r));
  assert.match(w.m.classic.rows(), /Half flip[\s\S]*data-lesson="half-2"[\s\S]*Speed flip[\s\S]*data-lesson="speed-1"[\s\S]*data-lesson="reset-1"/);
  assert.equal(w.m.classic.deeper(), "");
  w.press({ "data-action": "mch-open", "data-what": "half" });
  assert.equal((w.m.classic.deeper().match(/data-action="mch-start"/g) || []).length, 4);
  w.press({ "data-action": "mch-open", "data-what": "set" });
  assert.equal((w.m.classic.deeper().match(/data-action="mch-set"/g) || []).length, 6);
  assert.match(w.m.classic.deeper(), /data-what="half"/, "and back to the move one came from");
  w.press({ "data-action": "mch-open", "data-what": "" });
  const closed = (/** @type {string} */ x) => assert.equal((x.match(/<div\b/g) || []).length, (x.match(/<\/div>/g) || []).length, "every div closed");
  for (const tabs of ['<div class="kst-tabs"><button type="button" class="kst-tab on" data-action="train-view">Train players</button><button class="kst-tab">Kickoff strats<span>1</span></button></div>', ""]) {
    const game = `<div class="tsq-wrap">${tabs}<div class="tsq-views"><div>five sessions</div></div></div>`;
    w.press({ "data-action": "mch-tab", "data-off": "1" });
    const off = w.hooks["hub:trainingHtml"](game);
    assert.ok(off.includes("five sessions") && /data-action="mch-tab">Mechanics/.test(off));
    w.press({ "data-action": "mch-tab" });
    const on = w.hooks["hub:trainingHtml"](game);
    assert.ok(!on.includes("five sessions") && on.includes('data-lesson="half-2"'));
    assert.equal((on.match(/kst-tab on/g) || []).length, 1);
    closed(off), closed(on);
  }
  w.press({ "data-action": "train-view" });
  assert.ok(w.hooks["hub:trainingHtml"]('<div class="tsq-wrap"><div>five sessions</div></div>').includes("five sessions"), "the game's own tab is back");
  assert.equal(w.hooks["hub:trainingHtml"]("<p>other</p>"), "<p>other</p>");
  w.tab().activate();
  assert.deepEqual(w.calls.slice(-2), [["area", "mechanics"], ["select", "career-ui.training"]]);
  w.stop();
  const menu = teach({ menu: true });
  menu.tab().activate();
  assert.deepEqual(menu.calls.at(-1), ["open", "career-ui.training", "mechanics"]);
  menu.stop();
});
