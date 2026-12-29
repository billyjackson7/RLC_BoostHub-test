"use strict";

// One menu in two places: inside Rocket League and in its own window. A page, a screen, an action or a setting that is in
// one of them only fails here, unless it stands with its reason in core/plugins/ingame/ui/places.js.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { tempDir } = require("./fixtures/temp");

const CORE = path.join(__dirname, "..", "core");
const DIR = path.join(CORE, "plugins", "ingame");
const menu = require("../core/boot/menu.js");
const W = require("../core/boot/menu-window.js");
const { ONLY } = require("../core/plugins/ingame/ui/places.js");
const manifest = require("../core/plugins/ingame/plugin.json");
const read = (f) => fs.readFileSync(path.join(CORE, f), "utf8");
const plain = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/[^\n]*/g, "$1");

/** main.js with a stand-in for one place; returns the names of its actions */
function mainSide(place) {
  const actions = {};
  const ctx = {
    actions: { register: (n, fn) => (actions[n] = fn) },
    log: { info() {}, warn: (...a) => assert.fail(a.join(" ")), debug() {} },
    services: { has: () => false, get: () => null },
    events: { on: () => () => {}, emit() {} },
    settings: { get: () => undefined, set() {}, onChange: () => () => {} },
    data: { get: () => ({}), save() {} },
    ui: { push() {} },
    game: { state: () => null, get: () => null },
    t: (x) => x.en,
    menu: require("../core/kernel/menu-place.js"),
  };
  const app = { quit() {}, relaunch() {}, getPath: () => os.tmpdir() };
  const dialog = { showOpenDialog() {}, showSaveDialog() {} };
  const host = { on: {}, electron: { app }, send: () => true, setFull() {}, mode: async () => "keyboard", tell() {}, watched: () => false };
  // the files part asks for electron itself
  const Module = require("module");
  const load = Module._load;
  Module._load = function (id, ...rest) {
    return id === "electron" ? { app, dialog, nativeImage: null } : load.call(this, id, ...rest);
  };
  const key = place === "game" ? "__rlcIngameHost" : "__rlcMenuWindow";
  globalThis[key] = host;
  try {
    const stop = require("../core/plugins/ingame/main.js")(ctx);
    const state = actions.state();
    stop();
    return { names: Object.keys(actions).sort(), state };
  } finally {
    Module._load = load;
    delete globalThis[key];
  }
}

test("places: every action of the menu's main side is there in both places", () => {
  const game = mainSide("game");
  const own = mainSide("window");
  assert.ok(game.names.length >= 12, game.names.join());
  assert.deepEqual(own.names, game.names);
  assert.deepEqual([game.state.active, game.state.place], [true, "game"]);
  assert.deepEqual([own.state.active, own.state.place, own.state.visible], [true, "window", true]);
});

test("places: a page's file runs in both places, only the ones on the list ask first", () => {
  const files = manifest.renderer;
  assert.deepEqual(fs.readdirSync(path.join(DIR, "ui")).map((f) => "ui/" + f).sort(), [...files].sort(), "every file of the menu is loaded");
  // a file that stops in one place takes its pages away there
  const stops = files.filter((f) => /^\s{2}if \([^\n]*ig\.place [!=]== "(game|window)"[^\n]*\) return;/m.test(plain(fs.readFileSync(path.join(DIR, f), "utf8"))));
  for (const f of stops) {
    const src = plain(fs.readFileSync(path.join(DIR, f), "utf8"));
    const after = src.slice(src.search(/^\s{2}if \([^\n]*ig\.place [!=]== /m));
    const listed = Object.hasOwn(ONLY, "file:" + f);
    if (!listed) assert.doesNotMatch(after, /ig\.own\(|screens\.set\(|addTab\(/, `${f} stops in one place: its pages after that are missing there`);
  }
});

test("places: pages and screens never depend on the place", () => {
  for (const f of manifest.renderer) {
    const src = plain(fs.readFileSync(path.join(DIR, f), "utf8"));
    // when: () => ... ig.place ..., or a page made inside of an if about the place
    assert.doesNotMatch(src, /\bwhen: \([^)]*\) =>[^\n]*ig\.place/, f);
    assert.doesNotMatch(src, /if \([^\n]*ig\.place[^\n]*\)\s*\{?\s*(?:const \w+ = )?(?:ig\.own|ig\.screens\.set)\(/, f);
  }
});

test("places: what is in one place only stands on the list, with a reason, and is really asked for", () => {
  const all = manifest.renderer.map((f) => plain(fs.readFileSync(path.join(DIR, f), "utf8"))).join("\n");
  for (const [id, x] of Object.entries(ONLY)) {
    assert.ok(["game", "window"].includes(x.in) && x.why.length > 20, id);
    const [kind, name] = [id.slice(0, id.indexOf(":")), id.slice(id.indexOf(":") + 1)];
    if (kind === "setting") assert.ok(manifest.settings.some((s) => s.key === name), id);
    else if (kind === "header" || kind === "button") assert.ok(all.includes(`ig.only("${id}")`), id);
    else if (kind === "file") assert.ok(manifest.renderer.includes(name), id);
    else assert.fail(id);
  }
  for (const m of all.matchAll(/ig\.only\("([^"]+)"\)/g)) assert.ok(Object.hasOwn(ONLY, m[1]), m[1] + " is asked for, but not on the list");
});

test("places: other plugins ask the right question", () => {
  // the host object is boot's own: everybody else asks ctx.menu, inGame or full
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.js$/.test(e.name) ? [path.join(d, e.name)] : []));
  const loose = walk(path.join(CORE, "plugins")).filter((f) => /__rlcIngameHost|__rlcMenuWindow/.test(plain(fs.readFileSync(f, "utf8"))));
  assert.deepEqual(loose.map((f) => path.relative(CORE, f)), []);
  // the career together is a part of the menu, wherever it stands (issue 100: in the window nobody found it)
  assert.match(read("plugins/together/main.js"), /const active = \(\) => !!ctx\.menu\?\.full;/);
  // the end screen in Rocket League goes away only when the menu itself is drawn there
  for (const f of ["car-presets/bm.js", "ranked/main.js", "road-to-pro/main.js", "coop/main.js", "training/main.js"]) assert.match(read("plugins/" + f), /ctx\.menu\?\.inGame/, f);
});

test("places: which one comes: Rocket League, the window without BakkesMod or by choice, the classic menu when it is chosen or asked for", () => {
  const dir = tempDir("rlc-place-");
  const was = { a: process.env.BOOSTHUB_INGAME, b: process.env.BOOSTHUB_OLD_MENU };
  delete process.env.BOOSTHUB_INGAME;
  delete process.env.BOOSTHUB_OLD_MENU;
  try {
    const bm = path.join(dir, "bakkesmod");
    const put = (f, v) => fs.writeFileSync(path.join(dir, f), JSON.stringify(v));
    assert.equal(menu.place(dir, bm), "window", "no BakkesMod");
    fs.mkdirSync(path.join(bm, "plugins"), { recursive: true });
    assert.equal(menu.place(dir, bm), "game");
    put("settings.json", { values: { ingame: { menu: "window" } } });
    assert.equal(menu.place(dir, bm), "window", "who used the window gets the new menu in it");
    put("settings.json", { values: { ingame: { menu: "classic" } } });
    assert.equal(menu.place(dir, bm), "old", "the classic menu is chosen");
    assert.equal(require("../core/boot/ingame").wanted(dir, bm), false, "and it is never drawn in Rocket League");
    process.env.BOOSTHUB_INGAME = "1";
    assert.equal(menu.place(dir, bm), "game", "a test hub knows what it shows");
    delete process.env.BOOSTHUB_INGAME;
    put("settings.json", { values: { ingame: { menu: "window" } } });
    process.env.BOOSTHUB_OLD_MENU = "1";
    assert.equal(menu.place(dir, bm), "old");
    delete process.env.BOOSTHUB_OLD_MENU;
    assert.equal(menu.oldLook(["x.exe", "--old-menu"]), true);
    put("plugins.json", { enabled: { ingame: false } });
    assert.equal(menu.place(dir, bm), "old", "the plugin that draws it is off");
  } finally {
    if (was.a !== undefined) process.env.BOOSTHUB_INGAME = was.a;
    if (was.b !== undefined) process.env.BOOSTHUB_OLD_MENU = was.b;
  }
});

test("places: the note for the way back is read once, and an old one counts for nothing", () => {
  const dir = tempDir("rlc-note-");
  assert.equal(menu.takeNote(dir), null);
  menu.leaveNote(dir, { save: "nip-mods", tab: "hub.squad", part: "tactics", level: { a: 1 } });
  assert.deepEqual(menu.takeNote(dir), { save: "nip-mods", tab: "hub.squad", part: "tactics", level: "" });
  assert.equal(menu.takeNote(dir), null);
  fs.writeFileSync(path.join(dir, "menu-return.json"), JSON.stringify({ at: Date.now() - 36e5, save: "x" }));
  assert.equal(menu.takeNote(dir), null);
  assert.equal(fs.existsSync(path.join(dir, "menu-return.json")), false);
});

test("window: the page keeps its size from 1280x720 to 4K, ultrawide and narrow", () => {
  const page = (w, h) => [Math.round(w / W.zoomFor(w, h)), Math.round(h / W.zoomFor(w, h))];
  assert.deepEqual(page(1280, 720), [1920, 1080]);
  assert.deepEqual(page(3840, 2160), [1920, 1080]);
  assert.deepEqual(page(3440, 1440), [2580, 1080]);
  assert.deepEqual(page(1920, 1200), [1728, 1080]);
  assert.deepEqual(page(960, 1000), [1440, 1500], "a narrow window: the width counts, nothing lies on top of each other");
});

test("window: it comes back where it was, and always on a screen", () => {
  const main = { workArea: { x: 0, y: 0, width: 1920, height: 1040 } };
  const second = { workArea: { x: 1920, y: 0, width: 2560, height: 1400 } };
  assert.deepEqual(W.fits(null, [main]), { x: 160, y: 70, ...W.FIRST });
  const at = { x: 2100, y: 100, width: 1500, height: 900 };
  assert.deepEqual(W.fits(at, [main, second]), at);
  assert.deepEqual(W.fits(at, [main]), { x: 210, y: 70, width: 1500, height: 900 }, "that screen is gone");
  assert.deepEqual(W.fits({ x: -8, y: -8, width: 1936, height: 1056 }, [main]), { x: -8, y: -8, width: 1936, height: 1056 }, "snapped by Windows");
  assert.equal(W.fits({ x: 0, y: 0, width: 100, height: 50 }, [main]).width, W.MIN.width);
  assert.deepEqual(W.fits({ x: "a", width: NaN }, [main]), { x: 160, y: 70, ...W.FIRST });
});

/** the page's script with a window of its own */
function pads() {
  const heard = {};
  const real = [{ id: "DualSense", index: 0, mapping: "standard", timestamp: 1, axes: [0.8, 0], buttons: [{ pressed: true, value: 1, touched: true }], vibrationActuator: {} }];
  const st = { focus: false, classes: [] };
  const document = { hasFocus: () => st.focus, documentElement: { classList: { add: (...c) => st.classes.push(...c) } } };
  const navigator = { getGamepads: () => [null, ...real] };
  const window = { addEventListener: (n, fn) => (heard[n] = fn) };
  new Function("window", "document", "navigator", W.PAGE)(window, document, navigator);
  return { st, real, heard, get: () => navigator.getGamepads() };
}

test("window: the controller counts only in front, and what is held while it comes there does not", () => {
  const { st, real, heard, get } = pads();
  assert.deepEqual(st.classes, ["rlc-ingame", "rlc-window"]);
  assert.equal(get()[0].buttons[0].pressed, false, "Rocket League is in front: the player drives");
  assert.equal(get()[0].axes[0], 0);
  st.focus = true;
  assert.equal(get()[0].buttons[0].pressed, false, "still held from the game");
  real[0].buttons[0] = { pressed: false, value: 0, touched: false };
  get();
  real[0].buttons[0] = { pressed: true, value: 1, touched: true };
  assert.equal(get()[0].buttons[0].pressed, true);
  assert.equal(get()[0], real[0], "the real one: it can be shaken");
  st.focus = false;
  heard.blur();
  assert.equal(get()[0].buttons[0].pressed, false);
  st.focus = true;
  assert.equal(get()[0].buttons[0].pressed, false, "held again on the way back");
});

test("window: F11 and the setting switch full screen, and leaving it brings the old place back", async () => {
  const made = [];
  class BrowserWindow {
    constructor(o) {
      this.o = o;
      this.h = {};
      this.did = [];
      this.full = !!o.fullscreen;
      this.bounds = { x: o.x, y: o.y, width: o.width, height: o.height };
      this.webContents = { on: (n, fn) => (this.h["wc:" + n] = fn), setZoomFactor: (z) => (this.z = z), executeJavaScript: async () => "xbox" };
      made.push(this);
    }
    on(n, fn) { (this.h[n] = this.h[n] || []).push(fn); }
    fire(n) { for (const fn of this.h[n] || []) fn(); }
    isDestroyed() { return false; }
    isMinimized() { return false; }
    isMaximized() { return false; }
    isFullScreen() { return this.full; }
    getNormalBounds() { return this.bounds; }
    getContentSize() { return [1280, 720]; }
    setBounds(b) { this.bounds = b; this.did.push("bounds"); }
    setFullScreen(on) { this.full = on; this.fire(on ? "enter-full-screen" : "leave-full-screen"); }
    maximize() { this.did.push("max"); }
    removeMenu() {}
  }
  const dir = tempDir("rlc-win-");
  try {
    const electron = { BrowserWindow, screen: { getPrimaryDisplay: () => ({ id: 1, workArea: { x: 0, y: 0, width: 1920, height: 1040 } }), getAllDisplays: () => [] } };
    let src = "function createWindow() { return new BrowserWindow({ width: 1280 }); }";
    const scope = (code) => (code === "createWindow" ? src : (src = code));
    const g = new W.MenuWindow({ electron, scope, logger: { info() {}, warn() {} }, dataDir: dir, fullScreen: () => false });
    g.attach();
    assert.match(src, /new globalThis\.__rlcHubWindow\(/);
    const w = new globalThis.__rlcHubWindow({ width: 1280, webPreferences: { preload: "x" } });
    assert.equal(w.constructor.name, "BrowserWindow", "or Electron leaves it out of getAllWindows and fromWebContents");
    w.on("leave-full-screen", () => w.maximize()); // the base game's own listener
    assert.deepEqual([w.o.fullscreen, w.o.width, w.o.webPreferences.preload], [false, W.FIRST.width, "x"]);
    const told = [];
    g.on.full = (on) => told.push(on);
    let stopped = 0;
    const key = (o) => w.h["wc:before-input-event"]({ preventDefault: () => stopped++ }, { type: "keyDown", ...o });
    w.bounds = { x: 50, y: 60, width: 1300, height: 800 };
    key({ key: "F11" });
    assert.deepEqual([w.full, told, stopped], [true, [true], 1]);
    key({ key: "Enter" });
    assert.equal(w.full, true, "Enter alone is the page's");
    key({ key: "Enter", alt: true });
    await new Promise((r) => setImmediate(() => setImmediate(r)));
    assert.deepEqual([w.full, told, w.bounds, w.did], [false, [true, false], { x: 50, y: 60, width: 1300, height: 800 }, ["bounds"]], "the base game's maximize is left out");
    assert.equal(await g.mode(), "xbox");
    clearTimeout(g.timer);
  } finally {
    delete globalThis.__rlcHubWindow;
  }
});

test("window: files come from Windows with mouse and keyboard, from the menu's list with a controller", async () => {
  const FILES = require("../core/plugins/ingame/files.js");
  const did = [];
  const dialog = { showOpenDialog: async (...a) => (did.push(["windows", a.length]), { canceled: true, filePaths: [] }), showSaveDialog: async () => (did.push(["save"]), { canceled: true }) };
  let keyboard = true;
  const files = FILES.create({ dialog, dirs: () => [], downloads: () => os.tmpdir(), ask: (q) => (did.push(["menu"]), setImmediate(() => files.answer(null)), q), saved: () => did.push(["downloads"]), log: { info() {} }, windows: async () => keyboard });
  await dialog.showOpenDialog({}, { filters: [{ extensions: ["png"] }] });
  await dialog.showSaveDialog({}, { defaultPath: "a.png" });
  assert.deepEqual(did, [["windows", 2], ["save"]], "with its owner, so it stands in front");
  keyboard = false;
  did.length = 0;
  await dialog.showOpenDialog({}, { filters: [{ extensions: ["png"] }] });
  await dialog.showSaveDialog({}, { defaultPath: "a.png" });
  assert.deepEqual(did, [["menu"], ["downloads"]]);
  files.stop();
});

test("window: Rocket League is only asked for by what needs it, and what is missing is said", async () => {
  const run = async (o) => {
    const actions = {};
    const did = [];
    const rl = { running: async () => o.running, open: (x) => did.push(x && x.front ? "open, then in front" : "open"), front: () => did.push("front") };
    const ctx = {
      actions: { register: (n, fn) => (actions[n] = fn) },
      log: { info() {}, warn() {} },
      services: { has: (id) => id === "rl-window" && !o.off, get: () => rl },
      settings: { get: () => true, set() {}, onChange: () => () => {} },
      game: { state: () => null, get: () => o.machine },
    };
    const stop = require("../core/plugins/ingame/window.js")(ctx, { on: {}, electron: { app: { quit: () => did.push("quit") } }, setFull() {} }, { needs: () => o.needs || "" });
    const r = await actions.free({ on: true });
    actions.quit();
    stop();
    return [r, did];
  };
  const ok = { rl: {}, bmDir: "x" };
  assert.deepEqual(await run({ running: true, machine: ok }), [{ ok: true, window: true }, ["front", "quit"]]);
  assert.deepEqual(await run({ running: false, machine: ok }), [{ ok: true, opening: true, window: true }, ["open, then in front", "quit"]]);
  assert.deepEqual(await run({ running: false, machine: { rl: null } }), [{ ok: false, why: "rl", window: true }, ["quit"]]);
  assert.deepEqual(await run({ running: false, machine: { rl: {}, bmDir: null } }), [{ ok: false, why: "bakkesmod", window: true }, ["quit"]]);
  assert.deepEqual(await run({ off: true }), [{ ok: false, why: "off", window: true }, ["quit"]]);
});
