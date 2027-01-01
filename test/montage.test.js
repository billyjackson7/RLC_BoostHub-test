"use strict";
// The montage editor's side in BoostHub (core/plugins/montage): what it lists, what it orders, what it puts into BakkesMod
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { tempDir } = require("./fixtures/temp");
const { loadWindow, text } = require("../sdk/testing");
const { installer } = require("../core/plugins/car-presets/bm-install");
const M = require("../core/plugins/montage/main");
const DIR = path.join(__dirname, "../core/plugins/montage");

test("the installer works for every plugin of ours, and the first one is as it was", () => {
  const first = require("../core/plugins/car-presets/bm-install");
  assert.equal(first.DLL, "RLCareerCore.dll");
  assert.equal(first.LINE, "plugin load rlcareercore");
  const I = installer("BoostHubMontage.dll");
  const bm = tempDir("rlc-montage-");
  fs.mkdirSync(path.join(bm, "plugins"));
  fs.mkdirSync(path.join(bm, "cfg"));
  fs.writeFileSync(path.join(bm, "cfg", "plugins.cfg"), "plugin load rlcareercore\r\nplugin load somebody\r\n");
  const dll = path.join(bm, "new.dll");
  fs.writeFileSync(dll, "one");
  assert.equal(I.install({ bmDir: bm, dll, running: true }).ok, false, "never under a running game this way");
  assert.equal(I.install({ bmDir: bm, dll, running: false }).ok, true);
  assert.deepEqual(I.state({ bmDir: bm, dll }), { bm: true, dll: true, line: true, same: true });
  assert.equal(I.install({ bmDir: bm, dll, running: false }).changed, false);
  assert.equal(I.uninstall({ bmDir: bm, running: false }).ok, true);
  assert.equal(fs.readFileSync(path.join(bm, "cfg", "plugins.cfg"), "utf8"), "plugin load rlcareercore\r\nplugin load somebody\r\n", "the others stay");
});

test("clips: the newest first, with the part that was kept; nothing else of the folder", () => {
  const d = tempDir("rlc-montage-");
  fs.writeFileSync(path.join(d, "a.replay"), "x");
  fs.writeFileSync(path.join(d, "a.replay.json"), JSON.stringify({ from: 12.5, to: 32.5, where: "freeplay" }));
  fs.writeFileSync(path.join(d, "b.replay"), "x");
  fs.writeFileSync(path.join(d, "empty.replay"), "");
  fs.utimesSync(path.join(d, "a.replay"), 1000, 1000);
  assert.deepEqual(M.list(d, /\.replay$/i).map((x) => x.name), ["b.replay", "a.replay"]);
  assert.deepEqual(M.partOf(path.join(d, "a.replay")), { from: 12.5, to: 32.5, where: "freeplay" });
  assert.equal(M.partOf(path.join(d, "b.replay")), null);
  assert.deepEqual(M.list(path.join(d, "nowhere"), /./), []);
});

test("orders go to the game as a whole file, and only for files that are listed", async () => {
  const bm = tempDir("rlc-montage-");
  fs.mkdirSync(path.join(bm, "plugins"));
  const handlers = {};
  const state = { bm: true, dir: bm, alive: false };
  const s = { clipKey: "F7", clipSeconds: 30 };
  const plugin = M({
    log: { info() {}, warn() {} },
    t: (x) => x.en,
    actions: { register: (n, f) => (handlers[n] = f) },
    settings: { get: (k) => s[k], onChange() {} },
    services: { has: () => true, get: () => ({ state: () => state }) },
    game: { get: () => null },
  });
  assert.match(handlers.open({}).error, /Rocket League/);
  state.alive = true;
  assert.match(handlers.open({}).error, /next start/);
  fs.writeFileSync(path.join(bm, "plugins", "BoostHubMontage.dll"), "x");
  assert.deepEqual(handlers.open({}), { ok: true });
  assert.equal(fs.readFileSync(path.join(bm, "data", "boosthubmontage", "do.txt"), "utf8"), "montage_open\n");
  assert.equal(handlers.open({ file: "C:\\Windows\\x.replay\nquit" }).ok, false);
  assert.equal((await handlers.remove({ file: "C:\\Windows\\win.ini" })).ok, false);
  const v = handlers.view();
  assert.equal(v.key, "F7");
  assert.equal(v.ready, true);
  plugin.deactivate();
});

test("the file is never swapped in the middle of a match, and a locked one is not tried again and again", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const bm = tempDir("rlc-montage-");
  fs.mkdirSync(path.join(bm, "plugins"));
  fs.mkdirSync(path.join(bm, "cfg"));
  fs.writeFileSync(path.join(bm, "cfg", "plugins.cfg"), "plugin load boosthubmontage\n");
  const sent = [];
  const state = { bm: true, dir: bm, alive: true };
  const now = { alive: true, where: "offline" };
  const plugin = M({
    log: { info() {}, warn() {} },
    actions: { register() {} },
    settings: { get: (k) => ({ clipKey: "F8", clipSeconds: 20 })[k], onChange() {} },
    services: { has: () => true, get: () => ({ state: () => state, status: () => now }) },
    // the game's console does not answer: the swap does not come about
    game: { get: () => async (c) => (sent.push(c[1]), Promise.reject(new Error("ECONNREFUSED"))) },
  });
  // (a folder where the new file should go: it can be written no more than one the game holds)
  fs.mkdirSync(path.join(bm, "plugins", "BoostHubMontage.dll"));
  const settle = async () => {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setImmediate(r));
      t.mock.timers.tick(250);
    }
  };
  t.mock.timers.tick(6000);
  await settle();
  assert.deepEqual(sent, [], "a match runs");
  assert.ok(fs.existsSync(path.join(bm, "data", "boosthubmontage", "config.json")), "the key is there all the same");
  now.where = "menu";
  t.mock.timers.tick(20000);
  await settle();
  assert.ok(sent.length > 0, "in the menu it is tried");
  for (let i = 0; i < 4; i++) t.mock.timers.tick(20000), await settle();
  const tried = sent.length;
  for (let i = 0; i < 4; i++) t.mock.timers.tick(20000), await settle();
  assert.equal(sent.length, tried, "a few times, and then it is left alone");
  plugin.deactivate();
});

test("the page: what is there, what is missing, and the way into the editor", async () => {
  const calls = [];
  const view = { ok: true, game: false, ready: true, bm: true, key: "F8", seconds: 20, clips: [{ name: "Freeplay 1", file: "c1", at: 1e12, mb: 1, part: { from: 0, to: 20, where: "freeplay" } }], films: [], projects: [] };
  const win = loadWindow(DIR, { snapshot: null, language: "en", invoke: async (n, p) => (n === "view" ? view : (calls.push([n, p]), { ok: true })) });
  const el = win.render("montage.main");
  await new Promise((r) => setTimeout(r, 20));
  const all = text(el);
  win.leave();
  for (const x of ["Montage editor", "Open Rocket League and off you go.", "Freeplay 1", "20 s", "No film yet.", "F8"]) assert.ok(all.includes(x), x + " in: " + all.slice(0, 300));
});

test("nothing goes into BakkesMod before the setup was answered, nor when our part there is switched off", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const first = require("../core/boot/first-setup");
  const run = async (answer, enabled) => {
    const root = tempDir("rlc-montage-");
    const bm = path.join(root, "bm");
    fs.mkdirSync(path.join(bm, "plugins"), { recursive: true });
    fs.mkdirSync(path.join(bm, "cfg"));
    if (answer !== undefined) first.write(root, { v: 1, answers: { bm: answer }, todo: {}, did: {} });
    const plugin = M({
      log: { info() {}, warn() {} }, t: (x) => x.en, actions: { register() {} }, settings: { get: () => undefined, onChange() {} },
      filesDir: path.join(root, "plugins", "montage"), game: { get: () => null },
      services: { has: () => true, get: () => ({ state: () => ({ bm: true, dir: bm, alive: false, enabled }) }) },
    });
    t.mock.timers.tick(6000);
    await Promise.resolve();
    plugin.deactivate();
    return fs.existsSync(path.join(bm, "plugins", "BoostHubMontage.dll"));
  };
  assert.equal(await run(null, true), false, "not answered yet");
  assert.equal(await run("later", true), false);
  assert.equal(await run("no", false), false);
  assert.equal(await run("yes", true), true);
  assert.equal(await run(undefined, true), true, "an install from before is as it was");
});

test("a clip gets a name of its own, with tags, for this page and for the editor in the game; the file stays", () => {
  const home = tempDir("rlc-montage-");
  const file = path.join(home, "Clips", "Freeplay 2026-12-31 20.00.00.replay");
  assert.deepEqual(M.names(home), {});
  assert.equal(M.rename(home, file, "  Double tap #best\n#zen "), "Double tap #best #zen");
  const j = JSON.parse(fs.readFileSync(path.join(home, "names.json"), "utf8"));
  // the editor looks it up like this (plain() in bakkesmod/montage/ui.cpp)
  assert.equal(j.names[file.replace(/\\/g, "/").toLowerCase()], "Double tap #best #zen");
  M.rename(home, file, "");
  assert.deepEqual(M.names(home), {}, "empty: its old name again");
  fs.writeFileSync(path.join(home, "names.json"), "[broken");
  assert.deepEqual(M.names(home), {});
});

test("the page: a press on Rename, a new name, Enter; the search finds a tag", async () => {
  const calls = [];
  const clip = (name, file) => ({ name, file, at: 1e12, mb: 1, part: null });
  const view = { ok: true, game: true, ready: true, bm: true, key: "F8", seconds: 20, clips: [clip("Match 1", "c1"), clip("Flip #reset", "c2")], films: [], projects: [] };
  const win = loadWindow(DIR, { snapshot: null, language: "en", invoke: async (n, p) => (n === "view" ? view : (calls.push([n, p]), { ok: true })) });
  const el = win.render("montage.main");
  await new Promise((r) => setTimeout(r, 20));
  const by = (key, at = el) => {
    for (const c of at.children || []) {
      const x = c.attrs && c.attrs["data-focus-key"] === key ? c : by(key, c);
      if (x) return x;
    }
    return null;
  };
  by("mo/cn/c1").click();
  await new Promise((r) => setTimeout(r, 20));
  const field = by("mo/name/c1");
  assert.ok(field, "the name is a field now");
  field.value = "Kickoff goal";
  field.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(calls, [["rename", { file: "c1", name: "Kickoff goal" }]]);
  const find = by("mo/find");
  find.value = "#reset";
  find.dispatchEvent({ type: "input", target: find });
  const all = text(el);
  win.leave();
  assert.ok(all.includes("Flip #reset") && !all.includes("Match 1"), all.slice(0, 400));
});
