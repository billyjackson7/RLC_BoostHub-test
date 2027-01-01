"use strict";

/** Clips and montages (issue 108): which scenes, the recording's memory, the list on the disk, montages. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const R = require("../core/plugins/clips/rules");
const { createCutter, PIECE_MS } = require("../core/plugins/clips/cutter");
const { createRecorder, GAME } = require("../core/plugins/clips/recorder");
const { loadWindow, byKey, text } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const { tempDir } = require("./fixtures/temp");

const DIR = path.join(__dirname, "..", "core", "plugins", "clips");
const mine = (name) => name === "nova";

test("clips manifest: valid, recording and sound are off until somebody switches them on", () => {
  const { manifest, errors } = validateManifest(JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8")));
  assert.deepEqual(errors, []);
  const of = (k) => manifest.settings.find((s) => s.key === k);
  assert.equal(of("record").default, false);
  assert.equal(of("sound").default, false);
  assert.ok(!JSON.stringify(manifest).includes("ß"));
});

test("clips: which scenes count, how good they are", () => {
  const goal = { type: "goal", my: true, player: "nova", left: 200 };
  assert.equal(R.wanted(goal, "mine", mine).kind, "goal");
  assert.equal(R.wanted({ ...goal, player: "mate" }, "mine", mine), null);
  assert.equal(R.wanted({ ...goal, player: "mate" }, "team", mine).kind, "goal");
  assert.equal(R.wanted({ ...goal, my: false, player: "them" }, "team", mine), null);
  assert.equal(R.wanted({ ...goal, my: false, player: "them" }, "all", mine).kind, "goal");
  assert.equal(R.wanted({ type: "demo", my: true, player: "mate" }, "all", mine), null, "only one's own demolitions");
  assert.equal(R.wanted({ type: "epic-save", my: true, player: "nova" }, "mine", mine).kind, "save");
  assert.equal(R.wanted({ type: "clock", left: 30 }, "all", mine), null);
  assert.equal(R.wanted(null, "all", mine), null);
  assert.ok(R.wanted({ ...goal, ot: true }, "mine", mine).q > R.wanted({ ...goal, left: 20 }, "mine", mine).q);
  assert.ok(R.wanted({ ...goal, left: 20 }, "mine", mine).q > R.wanted(goal, "mine", mine).q);
});

test("clips: the pieces a clip lies in, without a second twice", () => {
  const seg = [{ from: 0, to: 20100 }, { from: 20000, to: 40000 }];
  assert.deepEqual(R.cut(seg, 5000, 12000), [{ i: 0, in: 5, out: 12 }]);
  assert.deepEqual(R.cut(seg, 15000, 27000), [{ i: 0, in: 15, out: 20.1 }, { i: 1, in: 0.1, out: 7 }]);
  assert.deepEqual(R.cut(seg, -5000, 3000), [{ i: 0, in: 0, out: 3 }], "a goal seconds after the start: a shorter clip");
  assert.deepEqual(R.cut(seg, 50000, 60000), []);
  const j = R.join([{ at: 10000, before: 8, after: 4 }, { at: 22000, before: 8, after: 4 }, { at: 90000, before: 8, after: 4 }]);
  assert.deepEqual(j.map((x) => [x.from, x.to, x.marks.length]), [[2000, 26000, 2], [82000, 94000, 1]]);
});

test("clips: quality by the PC, a montage's size and rate, how long it gets, what it takes", () => {
  assert.equal(R.qualityFor("auto", { threads: 16, memGB: 31 }).id, "high");
  assert.equal(R.qualityFor("auto", { threads: 8, memGB: 16 }).id, "mid");
  assert.equal(R.qualityFor("auto", { threads: 4, memGB: 8 }).id, "low");
  assert.equal(R.qualityFor("auto", null).id, "low");
  assert.equal(R.qualityFor("low", { threads: 32, memGB: 64 }).id, "low");
  assert.deepEqual([R.montageQuality({ size: 2160, fps: 60 }).w, R.montageQuality({ size: 2160, fps: 60 }).mbit], [3840, 50]);
  assert.equal(R.montageQuality({ size: 999, fps: 25 }, { threads: 16, memGB: 32 }).size, 1080);
  const c = (id, kind, q, at) => ({ id, kind, kinds: [kind], q, at, dur: 12, peak: 8 });
  const list = [c("a", "goal", 0.6, 1), c("b", "goal", 0.6, 2), c("c", "save", 0.55, 3), c("d", "goal", 1, 4), c("e", "demo", 0.4, 5)];
  assert.deepEqual(R.pickBest(list, 3).map((x) => x.id), ["b", "c", "d"], "the best, mixed, in the order they happened");
  assert.deepEqual(R.pickBest([], 3), []);
  assert.equal(R.montageLength([list[0]], false), Math.round(12 + R.MONTAGE.titleS + R.MONTAGE.endS));
  assert.ok(R.montageLength([list[0]], true) > R.montageLength([list[0]], false));
});

test("clips: a full folder loses its oldest, never a marked one or the newest three; names Windows can take", () => {
  const c = (id, at, bytes, star) => ({ id, at, bytes, star });
  const list = [c("a", 1, 50), c("b", 2, 50, true), c("c", 3, 50), c("d", 4, 50), c("e", 5, 50), c("f", 6, 50)];
  assert.deepEqual(R.tooMany(list, 1000), []);
  assert.deepEqual(R.tooMany(list, 200), ["a", "c"]);
  assert.deepEqual(R.tooMany(list, 1), ["a", "c"]);
  assert.equal(R.fileName("  My: best/plays?? 2026 "), "My best plays 2026");
  assert.equal(R.fileName("..\\..\\x"), "x");
  for (const bad of ["", "???", "CON", "nul"]) assert.equal(R.fileName(bad), "Montage");
  assert.ok(R.isId("a1b2c3d4e5f6") && !R.isId("../x") && !R.isId(null));
});

/** the cutter on a made-up clock */
function lab() {
  let now = 0;
  const clips = [];
  const cutter = createCutter({
    now: () => now,
    open: () => ({ from: now }),
    close: async (p) => ({ from: p.from, to: now, blob: { from: p.from } }),
    clip: (c) => clips.push(c),
  });
  return {
    cutter, clips,
    async go(ms) {
      for (const end = now + ms; now < end; ) (now += 250), await cutter.tick();
    },
    now: () => now,
  };
}
const mark = (at, o) => ({ at, before: 8, after: 4, kind: "goal", ...o });

test("cutter: without a moment nothing is kept but the last seconds", async () => {
  const l = lab();
  l.cutter.start();
  await l.go(10 * 60 * 1000);
  assert.equal(l.clips.length, 0);
  assert.ok(l.cutter.state().pieces <= 2, `${l.cutter.state().pieces} pieces in memory after ten minutes`);
  await l.cutter.stop();
  assert.deepEqual(l.cutter.state(), { on: false, pieces: 0, marks: 0 });
});

test("cutter: a goal becomes one clip that holds all of its seconds, also across two pieces", async () => {
  for (const at of [3000, 12000, PIECE_MS + 500, PIECE_MS + 7000, 3 * PIECE_MS - 200]) {
    const l = lab();
    l.cutter.start();
    await l.go(at);
    l.cutter.mark(mark(l.now()));
    await l.go(20000);
    assert.equal(l.clips.length, 1, `at ${at}`);
    const c = l.clips[0];
    const cuts = R.cut(c.pieces, c.from, c.to);
    const got = cuts.reduce((a, x) => a + x.out - x.in, 0);
    assert.ok(Math.abs(got - (Math.min(8000, at) / 1000 + 4)) < 0.3, `at ${at}: ${got} s`);
  }
});

test("cutter: near goals share a clip, far ones do not, the last goal of a match is kept", async () => {
  const l = lab();
  l.cutter.start();
  await l.go(30000);
  l.cutter.mark(mark(l.now()));
  await l.go(5000);
  l.cutter.mark(mark(l.now()));
  await l.go(15000);
  assert.equal(l.clips.length, 1);
  assert.equal(l.clips[0].marks.length, 2);
  await l.go(20000);
  l.cutter.mark(mark(l.now()));
  await l.go(2000);
  await l.cutter.stop();
  assert.equal(l.clips.length, 2, "the match ended two seconds after the goal");
  l.cutter.mark(mark(l.now()));
  await l.go(20000);
  assert.equal(l.clips.length, 2, "nothing is recorded any more");
});

/** main.js with a folder of its own */
function start(settings = {}, electron = null) {
  const dir = tempDir("rlc-clips-");
  const db = {};
  const values = { record: true, which: "mine", quality: "auto", sound: false, maxGB: 5, ...settings };
  const on = new Map();
  const actions = new Map();
  const events = [];
  const services = new Map();
  /** the engine's functions the plugin asks (league) */
  const engine = {};
  const state = { mode: "player", currentDate: "2026-05-10", pendingMatch: 7, fixtures: [{ id: 7, homeId: 1, awayId: 2 }], teams: [{ id: 1, name: "Home" }, { id: 2, name: "Away" }], events: [] };
  const ctx = {
    filesDir: dir,
    log: { info() {}, warn() {}, error(...a) { events.push(["error", a.map(String).join(" ")]); }, debug() {} },
    game: { language: () => "en", state: () => state, matchRunning: () => state.pendingMatch != null, get: (scope, name) => (scope === "league" ? engine[name] : undefined) },
    career: { player: () => ({ id: 1, name: "Nova" }), team: () => null },
    settings: { get: (k) => values[k], set: (k, v) => ((values[k] = v), (on.get("set") || []).forEach((f) => f({ key: k, value: v }))), onChange: (f) => on.set("set", (on.get("set") || []).concat(f)) },
    data: { get: () => db, save() {} },
    services: { has: (n) => services.has(n), get: (n) => services.get(n), provide: (n, x) => services.set(n, x) },
    events: { on: (n, f) => on.set(n, (on.get(n) || []).concat(f)), emit: (n, p) => events.push([n, p]) },
    actions: { register: (n, f) => actions.set(n, f) },
    ui: { push: (n, p) => events.push(["push", p]) },
  };
  // the plugin finds Electron by itself: a stand-in for it while it starts
  const Module = require("node:module");
  const load = Module._load;
  if (electron) Module._load = function (name, ...rest) { return name === "electron" ? electron : load.call(this, name, ...rest); };
  let plugin;
  try {
    plugin = require("../core/plugins/clips/main")(ctx);
  } finally {
    Module._load = load;
  }
  return { plugin, state, engine, db, dir, events, services, values, call: async (n, p) => JSON.parse(JSON.stringify(await actions.get(n)(p))), emit: (n, p) => (on.get(n) || []).forEach((f) => f(p)), end: () => (plugin.deactivate(), fs.rmSync(dir, { recursive: true, force: true })) };
}
const piece = (from, to, n = 1000) => ({ from, to, bytes: new Uint8Array(n).fill(7) });

test("plugin: a clip is written with its pieces, listed, marked and deleted; other plugins find it by its time", async () => {
  const g = start();
  try {
    let v = await g.call("view");
    assert.equal(v.available, false, "no Electron here: no recording");
    assert.deepEqual(v.clips, []);
    g.plugin.heard({ t: "clip", from: 92000, to: 104000, ext: "webm", marks: [{ at: 100000, before: 8, after: 4, kind: "goal", q: 0.6, player: "Nova", score: [2, 1] }, { at: 101000, before: 4, after: 3, kind: "demo", q: 0.4 }], parts: [piece(80000, 95100), piece(95000, 110000)] });
    await g.plugin.written();
    v = await g.call("view");
    assert.equal(v.clips.length, 1);
    const c = v.clips[0];
    assert.deepEqual([c.kind, c.kinds, c.parts.length, c.dur, c.peak], ["goal", ["goal", "demo"], 2, 12, 8]);
    assert.ok(c.parts.every((p) => p.src.startsWith("file:///") && fs.existsSync(new URL(p.src))));
    assert.equal(g.events.find((e) => e[0] === "clips:saved")[1].id, c.id);
    assert.equal(g.services.get("clips").at(100500).id, c.id);
    assert.equal(g.services.get("clips").at(300000), null);
    const all = g.services.get("clips").list();
    assert.deepEqual(all.map((x) => [x.id, x.my, x.save, x.parts.length]), [[c.id, true, "", 2]], "for the intro before a final (walkout)");
    assert.equal((await g.call("star", { id: c.id })).star, true);
    // a name of its own (issue 222), and the old one again
    assert.equal((await g.call("rename", { id: c.id, name: " First goal\n#debut " })).name, "First goal #debut");
    assert.deepEqual([(await g.call("view")).clips[0].name, (await g.call("view")).clips[0].own], ["First goal #debut", "First goal #debut"]);
    assert.equal((await g.call("rename", { id: c.id, name: "" })).name, c.name);
    assert.equal((await g.call("view")).clips[0].own, "");
    assert.equal((await g.call("rename", { id: "nope", name: "x" })).ok, false);
    assert.equal((await g.call("star", { id: "../../x" })).ok, false);
    assert.equal((await g.call("delete", { id: c.id })).ok, true);
    assert.equal(fs.readdirSync(path.join(g.dir, "clips")).length, 0, "no file stays behind");
    assert.equal((await g.call("delete", { id: c.id })).ok, false);
    // nonsense from the window of the studio changes nothing
    for (const bad of [{ t: "clip" }, { t: "clip", marks: [{ kind: "x" }], parts: [] }, { t: "clip", from: 0, to: 9, marks: [{ kind: "goal", at: 1 }], parts: [{ from: 0, to: 9, bytes: "text" }] }, { t: "montage-done", id: "x" }, { t: "thumb", id: "nope" }]) g.plugin.heard(bad);
    assert.equal((await g.call("view")).clips.length, 0);
    assert.ok(!g.events.some((e) => e[0] === "error"), JSON.stringify(g.events.filter((e) => e[0] === "error")));
  } finally {
    g.end();
  }
});

test("plugin: a file deleted by hand leaves the list; a montage needs the hub and two clips", async () => {
  const g = start();
  try {
    for (const at of [100000, 200000]) g.plugin.heard({ t: "clip", from: at - 8000, to: at + 4000, ext: "webm", marks: [{ at, before: 8, after: 4, kind: "goal", q: 0.6 }], parts: [piece(at - 15000, at + 5000)] });
    await g.plugin.written();
    let v = await g.call("view");
    assert.equal(v.clips.length, 2);
    assert.equal(v.clips[0].at, 200000, "newest first");
    assert.ok(v.best.length === 2);
    fs.rmSync(new URL(v.clips[0].parts[0].src));
    v = await g.call("view");
    assert.equal(v.clips.length, 1);
    assert.equal((await g.call("montage", { clips: v.clips.map((c) => c.id) })).ok, false);
    assert.equal((await g.call("cancel")).ok, true);
  } finally {
    g.end();
  }
});

test("plugin: a clip of a World Cup match knows its nations and its cup, for the intro before the final", async () => {
  const g = start();
  try {
    Object.assign(g.state.fixtures[0], { wcId: 1, homeId: 90001, awayId: 90002 });
    g.engine.teamById = (s, id) => ({ 90001: { name: "France" }, 90002: { name: "Brazil" } })[id];
    g.engine.eventNameOf = () => "World Cup 2026";
    g.emit("game:match-starting");
    await pause();
    g.plugin.heard({ t: "clip", from: 92000, to: 104000, ext: "webm", marks: [{ at: 100000, before: 8, after: 4, kind: "goal", q: 0.6, my: false }], parts: [piece(85000, 110000)] });
    await g.plugin.written();
    const [c] = g.services.get("clips").list();
    assert.deepEqual([c.match, c.event, c.my], ["France – Brazil", "World Cup 2026", false]);
  } finally {
    g.end();
  }
});

test("plugin: the moments are only asked for while the recording is on", () => {
  const g = start({ record: false });
  const asked = [];
  g.services.set("commentator", { needMoments: (who, yes) => asked.push([who, yes]) });
  g.emit("core:started");
  g.values.record = false;
  g.emit("set", { key: "record", value: true });
  g.emit("set", { key: "record", value: false });
  assert.deepEqual(asked, [["clips", false], ["clips", true], ["clips", false]]);
  g.end();
});

/** a stand-in for Electron: windows that load at once and remember what they were told */
function fakeElectron() {
  const ipc = new Map();
  const made = [];
  class BrowserWindow {
    constructor(o) {
      this.o = o;
      this.on_ = {};
      this.webContents = { sent: [], setWindowOpenHandler: (f) => (this.open = f), on() {}, send: (c, m) => this.webContents.sent.push(m) };
      made.push(this);
    }
    static getAllWindows() { return made.filter((w) => !w.gone); }
    on(n, f) { (this.on_[n] = this.on_[n] || []).push(f); }
    once(n, f) { this.on(n, f); }
    removeListener(n, f) { this.on_[n] = (this.on_[n] || []).filter((x) => x !== f); }
    isDestroyed() { return !!this.gone; }
    destroy() { if (!this.gone) (this.gone = true), (this.on_.closed || []).slice().forEach((f) => f()); }
    async loadFile() { setTimeout(() => [...ipc.get("rlc-clips")].forEach((f) => f({ sender: this.webContents }, { t: "ready" })), 1); }
  }
  const electron = {
    BrowserWindow,
    app: { getPath: () => os.tmpdir() },
    ipcMain: { on: (c, f) => ipc.set(c, (ipc.get(c) || new Set()).add(f)), removeListener: (c, f) => ipc.get(c).delete(f) },
    desktopCapturer: { getSources: async () => [{ id: "w0", name: "Rocket League" }, { id: "w1", name: "Rocket League - Twitch - Google Chrome" }, { id: "w2", name: "Rocket League (64-bit, DX11, Cooked)" }] },
  };
  return { electron, ipc, made };
}

test("recorder: only Rocket League's own window is ever filmed, only our window is heard", async () => {
  for (const name of ["Rocket League (64-bit, DX11, Cooked)", "Rocket League (32-bit, DX9)"]) assert.ok(GAME.test(name), name);
  for (const name of ["RL Career Hub", "Discord", "Rocket League", "Rocket League (Folder)", "How to play Rocket League - YouTube", "Rocket Leagues", "Rocket League - Twitch - Google Chrome", "Rocket League (game) - Wikipedia"]) assert.ok(!GAME.test(name), name);
  const heard = [];
  const { electron, ipc, made } = fakeElectron();
  const r = createRecorder({ electron, log: { warn() {}, error() {} }, on: (m) => heard.push(m.t) });
  assert.equal(await r.source(), "w2");
  await r.send({ t: "stop" });
  await r.send({ t: "stop" });
  assert.equal(made.length, 1, "one window");
  const w = made[0];
  assert.equal(w.o.show, false);
  assert.equal(w.o.webPreferences.nodeIntegration, false);
  assert.equal(w.o.webPreferences.sandbox, true);
  assert.deepEqual(w.open(), { action: "deny" });
  const say = (sender, m) => [...ipc.get("rlc-clips")].forEach((f) => f({ sender }, m));
  say({}, { t: "clip" });
  say(w.webContents, { t: "lost" });
  say(w.webContents, null);
  assert.deepEqual(heard, ["lost"]);
  r.close();
  assert.equal(ipc.get("rlc-clips").size, 0, "nobody listens any more");
  assert.equal(createRecorder({ electron: null, log: {}, on() {} }).available, false);
});

const pause = (ms = 15) => new Promise((r) => setTimeout(r, ms));

test("recorder: the studio closes when nothing runs in it, and with the hub's last window", async () => {
  const { electron, made } = fakeElectron();
  const hub = new electron.BrowserWindow({});
  const heard = [];
  const r = createRecorder({ electron, log: { warn() {}, error() {} }, on: (m) => heard.push(m.t) });
  await r.tell({ t: "stop" });
  assert.equal(made.length, 1, "nothing is opened to be told to stop");
  r.hold();
  await r.send({ t: "start" });
  await r.tell({ t: "stop" });
  assert.deepEqual(made[1].webContents.sent.map((m) => m.t), ["start", "stop"]);
  hub.destroy();
  assert.ok(made[1].gone, "the hub can end");
  assert.deepEqual(heard, ["closed"]);
  await assert.doesNotReject(r.tell({ t: "stop" }));
  r.close();
});

test("plugin: only the hub's matches are recorded; the recording ends with the match", async () => {
  const f = fakeElectron();
  const g = start({}, f.electron);
  try {
    g.state.pendingMatch = null;
    g.emit("bm:match-event", { type: "kickoff" });
    await pause();
    assert.equal(f.made.length, 0, "a match opened in Rocket League itself is the player's own");
    g.state.pendingMatch = 7;
    g.emit("bm:match-event", { type: "kickoff" });
    await pause();
    const sent = () => f.made[0].webContents.sent;
    assert.deepEqual([sent()[0].t, sent()[0].source], ["start", "w2"], "the game's window, not the browser's");
    g.emit("bm:match-event", { type: "goal", my: true, player: "Nova", at: 1000, score: [1, 0] });
    await pause();
    assert.equal(sent()[1].t, "mark");
    // the name in the game can be another one than the career's: Rocket League's own word counts
    g.emit("bm:match-event", { type: "goal", my: true, player: "SomeEpicName", you: false, at: 2000, score: [2, 0] });
    g.emit("bm:match-event", { type: "goal", my: true, player: "SomeEpicName", you: true, at: 3000, score: [3, 0] });
    await pause();
    assert.deepEqual(sent().filter((/** @type {any} */ x) => x.t === "mark").map((/** @type {any} */ x) => x.mark.at), [1000, 3000]);
    g.plugin.heard({ t: "problem", where: "sound", why: "x" });
    g.plugin.heard({ t: "recording", w: 1, h: 1, mime: "x" });
    assert.match((await g.call("view")).problem, /sound could not/, "silent clips are said, also once the picture runs");
    g.plugin.stop();
    await pause();
    assert.equal(sent().at(-1).t, "stop");
    assert.equal((await g.call("view")).recording, false);
  } finally {
    g.end();
  }
});

test("plugin: a montage gets its films one by one, keeps them from being thrown away, and tells its end once", async () => {
  const f = fakeElectron();
  const g = start({}, f.electron);
  const videos = path.join(os.tmpdir(), "BoostHub");
  const had = fs.existsSync(videos);
  try {
    for (const at of [100000, 200000]) g.plugin.heard({ t: "clip", from: at - 8000, to: at + 4000, ext: "webm", marks: [{ at, before: 8, after: 4, kind: "goal", q: 0.6 }], parts: [piece(at - 15000, at + 5000)] });
    await g.plugin.written();
    const ids = (await g.call("view")).clips.map((c) => c.id);
    const r = await g.call("montage", { clips: ids, title: "Test ünit" });
    assert.equal(r.ok, true);
    const w = f.made[0].webContents;
    const m = w.sent.find((x) => x.t === "montage");
    assert.ok(m.clips.every((c) => c.parts.every((p) => !p.bytes)), "no film comes with it");
    g.plugin.heard({ t: "need", id: m.id, clip: 1, part: 0 });
    g.plugin.heard({ t: "need", id: "ffffffffffff", clip: 0, part: 0 });
    g.plugin.heard({ t: "need", id: m.id, clip: 9, part: 0 });
    await pause(40);
    const parts = w.sent.filter((x) => x.t === "part");
    assert.deepEqual(parts.map((x) => [x.clip, x.bytes ? x.bytes.length : 0]).sort((a, b) => a[0] - b[0]), [[1, 1000], [9, 0]]);
    assert.equal((await g.call("delete", { id: ids[0] })).ok, false);
    g.plugin.heard({ t: "montage-failed", id: m.id, why: "broken" });
    g.plugin.heard({ t: "clip", from: 292000, to: 304000, ext: "webm", marks: [{ at: 300000, before: 8, after: 4, kind: "goal", q: 0.6 }], parts: [piece(285000, 305000)] });
    await g.plugin.written();
    const told = g.events.filter((e) => e[0] === "push" && e[1].last);
    assert.equal(told.length, 1, "not again with the next clip");
    assert.match(told[0][1].last.error, /broken/);
    assert.ok(!fs.readdirSync(videos).some((x) => x.includes(m.id)), "no unfinished file stays");
    // one that a crash left behind goes with the next start
    fs.writeFileSync(path.join(videos, ".0123456789ab.part"), "x");
    g.emit("core:started");
    assert.ok(!fs.existsSync(path.join(videos, ".0123456789ab.part")));
  } finally {
    g.end();
    if (!had) fs.rmSync(videos, { recursive: true, force: true });
  }
});

test("window: the page without clips, with clips, a montage chosen", async () => {
  const clip = (id, over) => ({ id, at: 1, kind: "goal", kinds: ["goal"], name: "Goal", q: 0.6, player: "Nova", score: [2, 1], match: "Home – Away", event: "", date: "2026-05-10", dur: 12, peak: 8, star: false, mb: 9, thumb: null, parts: [{ src: "file:///a.webm", in: 0, out: 12 }], ...over });
  const base = { ok: true, rules: R.MONTAGE, project: {}, kinds: "all", available: true, on: false, recording: false, sound: false, problem: null, quality: { h: 1080, fps: 60 }, auto: { size: 1080, fps: 60 }, sizes: [720, 1080, 1440, 2160], rates: [30, 60], limits: { min: 2, max: 12 }, clips: [], best: [], used: 0, maxGB: 5, montages: [], job: null, last: null, music: [], folder: "C:\\Videos\\BoostHub" };
  let now = base;
  const calls = [];
  const win = loadWindow(DIR, { snapshot: null, language: "en", invoke: async (n, p) => (n === "view" ? now : (calls.push([n, p]), { ok: true, length: 30 })) });
  try {
    win.render("clips.main");
    await new Promise((r) => setTimeout(r, 15));
    assert.match(text(win.render("clips.main")), /No clips yet/);
    now = { ...base, on: true, clips: [clip("aaaaaa"), clip("bbbbbb", { star: true })], best: ["aaaaaa", "bbbbbb"] };
    win.render("clips.main");
    await new Promise((r) => setTimeout(r, 15));
    let page = win.render("clips.main");
    assert.ok(!/undefined|NaN|\{\w+\}/.test(text(page)), text(page));
    win.click(byKey(page, "cl/p/")[0]);
    page = win.render("clips.main");
    win.click(byKey(page, "cl/p/")[1]);
    page = win.render("clips.main");
    win.click(byKey(page, "cl/make")[0]);
    await new Promise((r) => setTimeout(r, 15));
    const made = calls.find((c) => c[0] === "montage")[1];
    assert.deepEqual(made.clips, ["aaaaaa", "bbbbbb"]);
    assert.deepEqual(made.items.map((x) => [x.kind, x.in, x.out]), [["clip", 0, 12], ["clip", 0, 12]]);
  } finally {
    win.restore();
  }
});

test("clips: only goals, only saves, or both become clips (slipz)", () => {
  const ev = (type) => ({ type, my: true, player: "Nova", you: true });
  const all = (kinds) => ["goal", "epic-save", "demo"].filter((x) => R.wanted(ev(x), "mine", () => true, kinds));
  assert.deepEqual([all("all"), all(undefined), all("goals"), all("saves"), all("both")], [["goal", "epic-save", "demo"], ["goal", "epic-save", "demo"], ["goal"], ["epic-save"], ["goal", "epic-save"]]);
});

test("a montage as a project: cuts across the pieces of a clip, slow motion only where its moment still is, upright films", () => {
  const P = require("../core/plugins/clips/project");
  const clip = { id: "aaaaaa", dur: 12, peak: 8, parts: [{ file: "1", in: 3, out: 8 }, { file: "2", in: 0, out: 7 }] };
  const whole = P.item({ id: "aaaaaa" }, clip);
  assert.deepEqual([whole.in, whole.out], [0, 12]);
  assert.deepEqual(P.take(clip, whole), { dur: 12, peak: 8, parts: [{ file: "1", in: 3, out: 8 }, { file: "2", in: 0, out: 7 }] });
  const cut = P.item({ id: "aaaaaa", in: 4, out: 9, zoom: 9, text: "x".repeat(90) }, clip);
  assert.deepEqual(P.take(clip, cut), { dur: 5, peak: 4, parts: [{ file: "1", in: 7, out: 8 }, { file: "2", in: 0, out: 4 }] });
  assert.deepEqual([cut.zoom, cut.text.length], [2, 60]);
  assert.deepEqual(P.take(clip, P.item({ id: "aaaaaa", in: 6 }, clip)).parts.map((x) => x.file), ["2"], "only the piece it needs");
  const odd = P.item({ id: "aaaaaa", in: 11.9, out: 2 }, clip);
  assert.ok(odd.out - odd.in >= P.SHORTEST && odd.out <= 12);
  assert.equal(P.lengthOf(clip, P.item({ id: "aaaaaa", out: 5 }, clip), true, R.MONTAGE), 5, "its moment is cut away: no slow motion");
  assert.ok(P.lengthOf(clip, whole, true, R.MONTAGE) > 12 && P.lengthOf(clip, { ...whole, slow: false }, true, R.MONTAGE) === 12);
  assert.deepEqual(P.move(["a", "b", "c"], 0, 2), ["b", "c", "a"]);
  const p = P.normalise({ format: "x", look: "warm", items: [{ id: "gone" }, { id: "aaaaaa" }, { kind: "replay", file: "r.replay" }] }, (id) => (id === "aaaaaa" ? clip : null));
  assert.deepEqual([p.format, p.look, p.items.map((x) => x.kind)], ["wide", "warm", ["clip", "replay"]], "a clip that is gone leaves, a scene of the coming editor stays");
  assert.deepEqual([R.montageQuality({ size: 1080, format: "tall" }, {}).w, R.montageQuality({ size: 1080, format: "tall" }, {}).h], [1080, 1920]);
  assert.deepEqual(Object.keys(P.FILTER), P.LOOKS);
});

test("window: a step back and forth again", async () => {
  const clip = (id) => ({ id, at: 1, kind: "goal", kinds: ["goal"], name: "Goal", q: 0.6, player: "Nova", score: [2, 1], match: "Home – Away", event: "", date: "2026-05-10", dur: 12, peak: 8, star: false, mb: 9, thumb: null, parts: [{ src: "file:///a.webm", in: 0, out: 12 }] });
  const view = { ok: true, rules: R.MONTAGE, project: {}, kinds: "all", available: true, on: true, recording: false, sound: false, problem: null, quality: { h: 1080, fps: 60 }, auto: { size: 1080, fps: 60 }, sizes: [720, 1080], rates: [30, 60], limits: { min: 2, max: 12 }, clips: [clip("aaaaaa"), clip("bbbbbb"), clip("cccccc")], best: ["cccccc", "aaaaaa"], used: 0, maxGB: 5, montages: [], job: null, last: null, music: [], folder: "C:\\Videos" };
  const sent = [];
  const win = loadWindow(DIR, { snapshot: null, language: "en", invoke: async (n, p) => (n === "view" ? view : (n === "project" && sent.push(p.project.items.map((x) => x.id).join()), { ok: true })) });
  // (the films of the fake page can be stopped like real ones)
  const make = document.createElement;
  document.createElement = /** @type {any} */ ((...a) => ((el) => (a[0] === "video" && Object.assign(el, { paused: true, currentTime: 0, play: async () => {}, pause() {} }), el))(make.apply(document, a)));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    const page = win.render("clips.main");
    await wait(20);
    const names = () => byKey(page, "cl/i/").length;
    const press = (k) => win.click(byKey(page, k)[0]);
    press("cl/best");
    await wait(560);
    assert.equal(names(), 2);
    press("cl/p/bbbbbb");
    await wait(560);
    assert.equal(names(), 3);
    press("cl/undo");
    assert.equal(names(), 2);
    press("cl/undo");
    assert.equal(names(), 0);
    press("cl/redo"), press("cl/redo");
    assert.equal(names(), 3);
    press("cl/redo");
    assert.equal(names(), 3, "nothing comes after the newest");
    assert.deepEqual(sent.slice(-3), ["", "cccccc,aaaaaa", "cccccc,aaaaaa,bbbbbb"], "what stands there is what is kept");
    // the scene that is chosen goes along when it is moved, and every function of the page is still there
    press("cl/i/0");
    press("cl/right");
    await wait(560);
    assert.equal(sent.at(-1), "aaaaaa,cccccc,bbbbbb");
    for (const k of ["cl/on", "cl/kinds", "cl/replays", "cl/f/all", "cl/f/films", "cl/find", "cl/title", "cl/preview", "cl/make", "cl/clear", "cl/play", "cl/back", "cl/fwd", "cl/in", "cl/out", "cl/big", "cl/text", "cl/zoom", "cl/slow1", "cl/left", "cl/whole", "cl/cut", "cl/format", "cl/look", "cl/music", "cl/size", "cl/fps", "cl/slow", "cl/cinema", "cl/zin", "cl/zout", "cl/zfit"]) assert.ok(byKey(page, k)[0], k);
    press("cl/cut");
    assert.equal(names(), 2);
  } finally {
    win.leave();
    document.createElement = make;
    win.restore();
  }
});
