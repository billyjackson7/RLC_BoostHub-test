"use strict";
// What plugins of other developers can build into (sdk/docs/ingame.md, rocket-league.md): pages, parts, entries and
// places in the menu inside Rocket League, panels and moments in the match, blocks on pages, sharing with each other,
// and getting in from a ZIP that is a stranger's file.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");
const { createIngameApi } = require("../core/renderer/ingame-api.js");
const { RocketLeague, panelOf, MAX } = require("../core/kernel/rocket-league.js");
const { Shared } = require("../core/kernel/shared.js");
const { openPlugin, putPlugin, readZip, restorePlugins } = require("../core/kernel/plugin-files.js");
const { setupPluginInstall } = require("../core/boot/plugin-install.js");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { packPlugin } = require("../scripts/pack-plugin.js");
const { newPlugin } = require("../scripts/new-plugin.js");
const { crc32 } = require("../scripts/make-release.js");
const { shotOf, SHOTS } = require("../core/plugins/ingame/scene.js");
const { tempDir } = require("./fixtures/temp");

const TEMPLATE = path.join(__dirname, "..", "sdk", "templates", "ingame-plugin");
const tmp = () => tempDir("rlc-mod-");
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

/** a plugin folder with this window code */
function plugin(ui, id = "their-plugin") {
  const dir = path.join(tmp(), id);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "plugin.json"), JSON.stringify({ id, name: "Theirs", version: "1.0.0", renderer: ["ui.js"] }));
  fs.writeFileSync(path.join(dir, "ui.js"), `module.exports = (ctx) => { ${ui} };`);
  return dir;
}

// ------------------------------------------------------------------ the menu inside Rocket League

test("ctx.ingame: outside Rocket League nothing of a plugin's in-game code runs", () => {
  const api = createIngameApi({ active: false, log: quiet });
  const c = api.forPlugin("p");
  let ran = 0;
  c.page("p.main", () => (ran++, { view: () => ({}) }));
  c.ready(() => ran++);
  assert.equal(c.active, false);
  assert.equal(c.ui, null);
  assert.equal(c.open("p.main"), false);
  assert.equal(c.back(), false);
  assert.equal(ran, 0);
  for (const bad of [() => c.page("", () => {}), () => c.page("p.x", null), () => c.addEntry({ id: "p.e" }), () => c.addPlace("p.q", null), () => c.ready("x")]) assert.throws(bad);
});

test("ctx.ingame: a plugin that starts before or after the menu is taken, and goes away again", () => {
  const api = createIngameApi({ active: true, log: quiet });
  const got = [];
  const c = api.forPlugin("p");
  const off = c.addStyle(".p {}");
  c.page("p.main", { view() {} });
  api.connect({ ui: {}, add: (n) => got.push("+" + n.kind), remove: (n) => got.push("-" + n.kind) });
  assert.deepEqual(got, ["+page", "+style"], "pages before the rest");
  c.addEntry({ id: "p.e", run() {} });
  off();
  off();
  assert.deepEqual(got.slice(2), ["+entry", "-style"]);
  assert.equal(api.notes("style").length, 0);
});

test("sdk: the in-game template end to end: moments, the panel, its page, its part, its entry", async () => {
  const main = loadMain(TEMPLATE, { language: "en" });
  const state = main.newCareer();
  assert.deepEqual(main.rl.panels(), {});
  main.rl.moment("kickoff");
  main.rl.moment("goal");
  main.rl.moment("goal", { my: false });
  main.rl.moment("epic-save");
  const p = main.rl.panels().live;
  assert.equal(p.title, "Your team");
  assert.deepEqual(p.lines.map((l) => [l.text, l.value]), [["Goals", "1"], ["Saves", "1"], ["Demos", "0"]]);
  main.settings.set("panel", false);
  assert.deepEqual(main.rl.panels(), {}, "off in the settings: gone at once");
  main.rl.moment("end");
  assert.deepEqual(main.snapshot(state), { matches: 1, all: { goals: 1, saves: 1, demos: 0 } });

  const win = loadWindow(TEMPLATE, { ingame: true, language: "en", snapshot: main.snapshot(state), invoke: (a, x) => main.invoke(a, x) });
  try {
    const page = await win.ingame.render("my-plugin.main");
    assert.match(text(page), /My Plugin/);
    assert.match(text(page), /1 matches/);
    assert.match(text(page), /Per match/);
    assert.equal(byKey(page, "my-plugin/reset").length, 1);
    win.ingame.builtin("stats.me", { title: "Stats", view: () => ({ left: { nodes: ["the menu's own"] } }) });
    assert.deepEqual(await win.ingame.parts("stats.me"), ["Overview", "My Plugin"]);
    assert.match(text(await win.ingame.render("stats.me", "")), /the menu's own/);
    const part = text(await win.ingame.render("stats.me", "my-plugin/team"));
    assert.match(part, /Goals/);
    assert.doesNotMatch(part, /the menu's own/);
    const [e] = win.ingame.entries("system");
    assert.equal(e.title.en, "My Plugin");
    assert.equal(win.ingame.entries("root").length, 0);
    e.run();
    assert.equal(win.page, "my-plugin.main");
    assert.deepEqual(win.logs.filter((l) => l.level === "error"), []);
  } finally {
    win.restore();
  }
});

test("ctx.ingame: panels, buttons and a page over everything; a page of the menu can be replaced and comes back", async () => {
  const win = loadWindow(plugin(`
    ctx.ingame.extend("stats.me", (ui) => ({ left: () => ui.line("more left"), right: () => ui.panel("Theirs", "more right"), buttons: () => ui.button("x/b", "Press", () => {}) }));
    const over = ctx.ingame.over("their-plugin.help", (ui) => ({ title: "Help", view: () => ({ left: { nodes: [ui.line("how it works")] } }) }));
    globalThis.__t = { over, on: true };
    globalThis.__t.off = ctx.ingame.page("records.main", (ui) => ({ when: () => globalThis.__t.on, view: () => ({ left: { nodes: [ui.line("my records")] } }) }));
    ctx.ingame.decorate("tab/stats.me", (ui) => ({ draw: () => ui.h("i", { class: "deco" }, "painted") }));
  `), { ingame: true, language: "en" });
  const t = globalThis.__t;
  try {
    win.ingame.builtin("stats.me", { title: "Stats", view: (_v, _p, page) => ({ left: { nodes: ["own left"] }, title: page.sub ? "Deep" : null }) });
    const el = await win.ingame.render("stats.me");
    for (const w of ["own left", "more left", "more right", "painted"]) assert.match(text(el), new RegExp(w));
    assert.equal(byKey(el, "x/b").length, 1);
    win.ingame.page("stats.me").sub = { id: 1 };
    assert.doesNotMatch(text(await win.ingame.render("stats.me")), /more left/, "a page inside the page is about one thing");
    assert.equal(t.over.show(), true);
    assert.equal(win.ingame.screen, "tab/their-plugin.help");
    assert.equal(win.ctx.ingame.show("their-plugin.nothing"), false);

    // replacing: the newest that has something to show; off again: the one below
    assert.match(text(await win.ingame.render("records.main")), /my records/);
    t.off();
    await assert.rejects(win.ingame.render("records.main"), /no in-game page/);
  } finally {
    win.restore();
  }
});

test("ctx.ingame: a mistake in a plugin stays on its own page and in its own log", async () => {
  const win = loadWindow(plugin(`
    ctx.ingame.page("their-plugin.main", () => ({ title: "X", view: () => { throw new Error("oops"); } }));
    ctx.ingame.page("their-plugin.none", () => ({}));
    ctx.ingame.extend("stats.me", () => ({ right: () => { throw new Error("right"); }, parts: () => { throw new Error("parts"); } }));
    ctx.ingame.addEntry({ id: "their-plugin.e", title: () => { throw new Error("title"); }, run: () => { throw new Error("run"); } });
    ctx.ingame.decorate("*", () => ({ draw: () => { throw new Error("draw"); } }));
  `), { ingame: true, language: "en" });
  try {
    assert.match(text(await win.ingame.render("their-plugin.main")), /This page has an error.*their-plugin: oops/s);
    win.ingame.builtin("stats.me", { title: "Stats", view: () => ({ left: { nodes: ["fine"] } }) });
    for (let i = 0; i < 3; i++) assert.match(text(await win.ingame.render("stats.me")), /fine/);
    const [e] = win.ingame.entries("root");
    assert.equal(e.title, "their-plugin.e");
    e.run();
    const errors = win.logs.filter((l) => l.level === "error").map((l) => l.msg).join("\n");
    for (const w of ["oops", "view\\(v, part, page\\) is missing", "right", "title", "run", "draw"]) assert.match(errors, new RegExp(w));
    assert.equal(errors.split("Error: draw").length - 1, 1, "said once, not with every picture");
  } finally {
    win.restore();
  }
});

test("scene: a plugin's own place is held inside the arena, and never hides one of ours", () => {
  const s = shotOf({ name: "p.spot", place: { at: [99999, -99999], to: [0, 0], fov: 500, zoom: "x", carX: 0.2, glow: "#112233", ink: "red", evil: 1 } }, "Stadium_P");
  assert.deepEqual([s.x, s.y, s.fov, s.zoom, s.carX, s.glow, s.ink, s.evil], [3400, -4400, 100, SHOTS.page.zoom, 0.2, "#112233", SHOTS.page.ink, undefined]);
  assert.ok(Number.isFinite(s.yaw));
  assert.equal(shotOf({ name: "p.spot" }, "x"), null);
  assert.equal(shotOf({ name: "home", place: { at: [1, 1], to: [2, 2] } }, "x").x, SHOTS.home.x);
  assert.equal(shotOf({ name: "constructor" }, "x"), null);
});

test("in-game menu: what plugins.js brings is there from the first screen on, before that file ran", () => {
  const dir = path.join(__dirname, "../core/plugins/ingame/ui");
  const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
  const made = new Set([...read("plugins.js").matchAll(/^  ig\.(\w+) = /gm)].map((m) => m[1]));
  assert.ok(made.size >= 7);
  const early = /Object\.assign\(ctx\.ig, \{ extrasOf:.*/.exec(read("base.js"))[0];
  for (const name of made) assert.ok(early.includes(name + ":"), name);
  const files = JSON.parse(fs.readFileSync(path.join(dir, "../plugin.json"), "utf8")).renderer;
  assert.equal(files.at(-1), "ui/plugins.js", "last: every page of the menu is there when a plugin extends one");
});

// ------------------------------------------------------------------ in the match

/** a Rocket League with our plugin in it, as the kernel sees it */
function game(status = { alive: true, panels: true, where: "freeplay" }) {
  const sent = [];
  const kernel = new Kernel({ coreVersion: "0.3.0", dataDir: path.join(tmp(), "data"), logger: new Logger({ console: false }), pluginDirs: [] });
  kernel.services.provide("bm-plugin", "car-presets", { status: () => status, send: (cmd, p) => (sent.push({ cmd, ...p }), true) });
  return { kernel, rl: kernel.rl, sent, status };
}

test("ctx.rl: a panel is sent once for many changes, again only when it changed, and never to a plugin that does not know it", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const { rl, sent, status } = game();
  const c = rl.forPlugin("p", quiet);
  assert.equal(c.ready, true);
  assert.equal(c.where, "freeplay");
  for (let i = 0; i < 20; i++) c.panel("boost", { title: "Boost", lines: [{ text: "Now", value: i, bar: i / 20 }] });
  t.mock.timers.tick(200);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].panels[0].lines[0].value, "19");
  assert.equal(sent[0].feed, false);
  c.panel("boost", { title: "Boost", lines: [{ text: "Now", value: 19, bar: 19 / 20 }] });
  t.mock.timers.tick(200);
  assert.equal(sent.length, 1, "nothing new");
  t.mock.timers.tick(5000);
  assert.equal(sent.length, 2, "said again, or Rocket League takes it down");
  status.panels = false;
  t.mock.timers.tick(20000);
  assert.equal(sent.length, 2, "an older plugin gets nothing");
  status.panels = true;
  c.panel("boost", null);
  t.mock.timers.tick(6000);
  const after = sent.length;
  t.mock.timers.tick(60000);
  assert.equal(sent.length, after, "nothing to show, nothing to say");
  rl.stop();
});

test("ctx.rl: notices go by themselves, limits hold, a plugin that stops leaves nothing behind", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
  const { kernel, rl } = game();
  const a = rl.forPlugin("a", quiet);
  const b = rl.forPlugin("a-b", quiet);
  for (let i = 0; i < 5; i++) a.notice({ title: "N" + i, seconds: 3 });
  assert.deepEqual([...rl.panels.values()].map((p) => p.title), ["N2", "N3", "N4"], "the oldest makes room");
  t.mock.timers.tick(3100);
  assert.equal(rl.panels.size, 0);
  for (let i = 0; i < MAX.panelsPerPlugin; i++) a.panel("p" + i, { title: "x" });
  assert.throws(() => a.panel("one-more", { title: "x" }), /at most/);
  assert.throws(() => a.panel("../x", {}), /the id is/);
  b.panel("mine", { title: "stays" });
  let goals = 0;
  const off = a.on("goal", () => goals++);
  a.on("*", () => goals++);
  kernel.events.emit("bm:match-event", { type: "goal", my: true });
  kernel.events.emit("bm:match-event", { type: "demo", my: true });
  assert.equal(goals, 3);
  off();
  off();
  assert.equal(rl.ears.get("a"), 1);
  assert.throws(() => a.on("gaol", () => {}), /unknown moment/);
  kernel.disposeOwner("a");
  assert.deepEqual([...rl.panels.keys()], ["a-b/mine"], "a plugin whose name begins the same keeps its own");
  assert.equal(rl.ears.size, 0);
  rl.stop();
  assert.equal(rl.panels.size, 0);
});

test("ctx.rl: what a plugin writes is held inside what the screen can take", () => {
  const word = (x) => (x == null ? "" : String(x));
  const p = panelOf("a/x", { title: "T".repeat(500), color: "red", position: "nowhere", x: 900, y: "no", size: "huge", lines: [...Array(40)].map(() => ({ text: "a\nb", bar: 9 })).concat("last") }, word);
  assert.deepEqual([[...p.title].length, p.color, p.position, p.x, p.y, p.size, p.lines.length, p.lines[0].text, p.lines[0].bar], [MAX.title, "", "top-right", 50, 0, "medium", MAX.lines, "a b", 1]);
  assert.deepEqual(panelOf("a/y", { lines: "one line" }, word).lines, [{ text: "one line", value: "", color: "", size: "medium" }]);
  // what the core sends and what the plugin in Rocket League reads are the same words
  const cpp = fs.readFileSync(path.join(__dirname, "../bakkesmod/src/panels.cpp"), "utf8");
  for (const k of ["title", "color", "position", "x", "y", "size", "where", "box", "lines", "text", "value", "bar", "feed", "panels"]) assert.ok(cpp.includes(`["${k}"]`), k);
  assert.ok(require("../core/plugins/car-presets/bm-link.js").COMMANDS.includes("panels"));
});

// ------------------------------------------------------------------ plugins and each other

test("ctx.plugins: only what runs, only what is shared, gone with its plugin", () => {
  const s = new Shared({ info: (id) => (id === "a" ? { version: "1.2.0", active: true } : id === "off" ? { version: "1.0.0", active: false } : null) });
  const api = { n: 1 };
  s.forPlugin("a").share(api);
  const b = s.forPlugin("b");
  assert.equal(b.get("a"), api);
  assert.deepEqual([b.has("a"), b.version("a"), b.has("off"), b.version("off"), b.get("off")], [true, "1.2.0", false, null, null]);
  s.remove("a");
  assert.equal(b.get("a"), null);
});

// ------------------------------------------------------------------ from a ZIP

/** a ZIP by hand, also the ones nobody should make: [name, content, { size, mode, flags }] */
function zip(list) {
  const parts = [];
  const central = [];
  let at = 0;
  for (const [name, content, o = {}] of list) {
    const data = Buffer.from(content);
    const body = zlib.deflateRawSync(data);
    const n = Buffer.from(name);
    const size = o.size ?? data.length;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0);
    l.writeUInt16LE(8, 8);
    l.writeUInt32LE(crc32(data), 14);
    l.writeUInt32LE(body.length, 18);
    l.writeUInt32LE(size, 22);
    l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(o.flags || 0, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc32(data), 16);
    c.writeUInt32LE(body.length, 20);
    c.writeUInt32LE(size, 24);
    c.writeUInt16LE(n.length, 28);
    c.writeUInt32LE(((o.mode || 0) << 16) >>> 0, 38);
    c.writeUInt32LE(at, 42);
    parts.push(l, n, body);
    central.push(c, n);
    at += 30 + n.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(list.length, 8);
  end.writeUInt16LE(list.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, dir, end]);
}
const manifest = (extra) => JSON.stringify({ id: "zipped", name: "Zipped", version: "1.0.0", main: "main.js", ...extra });
const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.code;
  }
  return "fine";
};

test("plugin ZIP: in a folder, at the top or two folders down; what a Mac adds is left out", () => {
  const files = [["plugin.json", manifest()], ["main.js", "require('fs'); fetch('https://x')"], ["img/a.png", "x"]];
  for (const base of ["", "zipped/", "zipped-main/zipped/"]) {
    const p = openPlugin(zip([...files.map(([n, c]) => [base + n, c]), ["__MACOSX/._plugin.json", "x"], ...(base ? [["README.md", "hello"]] : [])]), { coreVersion: "0.3.0" });
    assert.deepEqual([...p.files.keys()].sort(), ["img/a.png", "main.js", "plugin.json"], base);
    assert.deepEqual(p.uses, ["network", "files"]);
  }
});

test("plugin ZIP: a file that wants out of its folder, a program, a lie about its size: nothing of it is taken", () => {
  const good = [["z/plugin.json", manifest()], ["z/main.js", "1"]];
  const bad = {
    path: [["z/../../evil.js", "x"], ["/abs.js", "x"], ["z/C:/x.js", "x"], ["z\\..\\..\\up.js", "x"], ["z/con.js", "x"], ["z/a./b.js", "x"], ["z/link", "/etc", { mode: 0xa1ff }], ["z/MAIN.js", "x"]],
    program: [["z/run.exe", "x"], ["z/start.BAT", "x"], ["z/a/b.ps1", "x"], ["z/x.lnk", "x"]],
    zip: [["z/more.js", "x".repeat(5000), { size: 10 }], ["z/less.js", "x", { size: 500 }], ["z/locked.js", "x", { flags: 1 }]],
    big: [["z/bomb.js", "x", { size: 0x7fffffff }]],
    many: [["y/plugin.json", manifest({ id: "other" })]],
  };
  for (const [want, list] of Object.entries(bad)) for (const f of list) assert.equal(code(() => openPlugin(zip([...good, f]))), want, f[0]);
  assert.equal(code(() => openPlugin(zip([["readme.txt", "x"]]))), "none");
  assert.equal(code(() => openPlugin(Buffer.from("no zip at all, only words that go on for a while"))), "zip");
  assert.equal(code(() => openPlugin(zip([["plugin.json", manifest({ id: "../up" })], ["main.js", "1"]]))), "manifest");
  assert.equal(code(() => openPlugin(zip([["plugin.json", manifest({ id: "con" })], ["main.js", "1"]]))), "manifest");
  assert.equal(code(() => openPlugin(zip([["plugin.json", manifest()]]))), "manifest", "main.js is missing");
  assert.equal(code(() => openPlugin(zip([["plugin.json", manifest({ core: ">=9.0.0" })], ["main.js", "1"]]), { coreVersion: "0.3.0" })), "core");
  const cut = zip(good);
  assert.equal(code(() => readZip(cut.subarray(0, cut.length - 30))), "zip");
});

test("install and remove: asked first, in place whole, on from the next start; the recycle bin, never gone for good", async () => {
  const base = tmp();
  const user = path.join(base, "plugins");
  const builtin = path.join(base, "builtin");
  fs.mkdirSync(path.join(builtin, "ours"), { recursive: true });
  fs.writeFileSync(path.join(builtin, "ours", "plugin.json"), JSON.stringify({ id: "ours", name: "Ours", version: "1.0.0" }));
  const start = () => {
    const k = new Kernel({ coreVersion: "0.3.0", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: builtin, source: "builtin" }, { path: user, source: "user" }] });
    k.start();
    return k;
  };
  let picked = null;
  const trash = [];
  const electron = { dialog: { showOpenDialog: async () => (picked ? { canceled: false, filePaths: [picked] } : { canceled: true, filePaths: [] }) }, shell: { trashItem: async (d) => (trash.push(d), fs.renameSync(d, path.join(base, "trash" + trash.length))) } };
  const put = (list) => ((picked = path.join(base, "p.zip")), fs.writeFileSync(picked, zip(list)));

  let k = start();
  setupPluginInstall({ kernel: k, dir: user, electron, logger: quiet });
  assert.equal((await k.invoke("core", "plugins.pick")).code, "cancelled");
  put([["plugin.json", manifest({ id: "ours" })], ["main.js", "1"]]);
  assert.equal((await k.invoke("core", "plugins.pick")).code, "builtin", "nobody takes the place of a plugin of ours");
  put([["zipped/plugin.json", manifest({ dependsOn: { ghost: "*" } })], ["zipped/main.js", "module.exports = () => { throw new Error('never run while installing'); }"]]);
  let r = await k.invoke("core", "plugins.pick");
  assert.deepEqual([r.ok, r.plugin.id, r.missing, r.before], [true, "zipped", ["ghost"], null]);
  assert.ok(!fs.existsSync(user), "looking writes nothing");
  assert.equal((await k.invoke("core", "plugins.install", { token: 99 })).code, "gone");
  assert.equal((await k.invoke("core", "plugins.install", { token: r.token })).code, "gone", "a wrong answer ends the question");

  put([["zipped/plugin.json", manifest()], ["zipped/main.js", "module.exports = () => {}"], ["zipped/old.js", "1"]]);
  r = await k.invoke("core", "plugins.pick");
  assert.equal((await k.invoke("core", "plugins.install", { token: r.token })).ok, true);
  assert.equal(k.plugins.get("zipped"), null, "it does not start by itself");
  assert.equal(k.plugins.restartNeeded, true);
  k.stop();

  k = start();
  setupPluginInstall({ kernel: k, dir: user, electron, logger: quiet });
  assert.equal(k.plugins.get("zipped").status, "active");
  put([["zipped/plugin.json", manifest({ version: "0.9.0" })], ["zipped/main.js", "module.exports = () => {}"]]);
  r = await k.invoke("core", "plugins.pick");
  assert.deepEqual([r.before, r.older], ["1.0.0", true]);
  assert.equal((await k.invoke("core", "plugins.install", { token: r.token })).ok, true);
  assert.deepEqual(fs.readdirSync(user), ["zipped"], "nothing of the old version and no half folder");
  assert.deepEqual(fs.readdirSync(path.join(user, "zipped")).sort(), ["main.js", "plugin.json"]);

  assert.equal((await k.invoke("core", "plugins.remove", { id: "ours" })).ok, false);
  assert.equal((await k.invoke("core", "plugins.remove", { id: "zipped" })).ok, true);
  assert.deepEqual([trash.length, fs.readdirSync(user).length, k.plugins.list().find((p) => p.id === "zipped").removed], [2, 0, true], "the replaced version went there too");
  k.stop();
  k = start();
  assert.equal(k.plugins.get("zipped"), null);
  k.stop();
});

test("install and remove: a plugin unpacked by hand under another name is replaced and goes, all of it", async () => {
  const base = tmp();
  const user = path.join(base, "plugins");
  const start = () => {
    const k = new Kernel({ coreVersion: "0.3.0", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: user, source: "user" }] });
    k.start();
    return k;
  };
  const folder = (name, version) => {
    fs.mkdirSync(path.join(user, name), { recursive: true });
    fs.writeFileSync(path.join(user, name, "plugin.json"), manifest({ version }));
    fs.writeFileSync(path.join(user, name, "main.js"), "module.exports = () => {}");
  };
  const file = path.join(base, "p.zip");
  let n = 0;
  const electron = { dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [file] }) }, shell: { trashItem: async (d) => fs.renameSync(d, path.join(base, "trash" + ++n)) } };
  // before and after "zipped" in the order the folders are read
  folder("A-main", "0.8.0");
  folder("zz-copy", "0.7.0");
  fs.writeFileSync(file, zip([["zipped/plugin.json", manifest({ version: "2.0.0" })], ["zipped/main.js", "module.exports = () => {}"]]));
  let k = start();
  setupPluginInstall({ kernel: k, dir: user, electron, logger: quiet });
  const r = await k.invoke("core", "plugins.pick");
  assert.equal(r.before, "0.8.0");
  assert.equal((await k.invoke("core", "plugins.install", { token: r.token })).ok, true);
  assert.deepEqual([fs.readdirSync(user), n], [["zipped"], 2]);
  k.stop();
  k = start();
  assert.equal(k.plugins.get("zipped").manifest.version, "2.0.0");
  setupPluginInstall({ kernel: k, dir: user, electron, logger: quiet });
  folder("again-by-hand", "0.1.0");
  assert.equal((await k.invoke("core", "plugins.remove", { id: "zipped" })).ok, true);
  assert.deepEqual(fs.readdirSync(user), []);
  k.stop();
});

test("install: cut off between two steps, the version before is back at the next start; a removed one is not", () => {
  const base = tmp();
  const user = path.join(base, "plugins");
  const files = new Map([["plugin.json", Buffer.from(manifest())], ["main.js", Buffer.from("module.exports = () => {}")]]);
  const plugin = { manifest: JSON.parse(manifest()), files };
  putPlugin(user, plugin);
  fs.renameSync(path.join(user, "zipped"), path.join(user, "_old-zipped"));
  const k = new Kernel({ coreVersion: "0.3.0", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: user, source: "user" }] });
  k.start();
  assert.equal(k.plugins.get("zipped").status, "active");
  assert.deepEqual(fs.readdirSync(user), ["zipped"]);
  k.stop();
  // a leftover beside the plugin itself stays where it is
  fs.cpSync(path.join(user, "zipped"), path.join(user, "_old-zipped"), { recursive: true });
  assert.deepEqual(restorePlugins(user), []);
  putPlugin(user, plugin);
  assert.deepEqual(fs.readdirSync(user), ["zipped"]);
});

test("install: native code is refused like any program, and an id that Windows cannot keep as a folder", () => {
  for (const f of ["lib/addon.node", "x.dll", "x.pif", "x.jar"]) assert.throws(() => openPlugin(zip([["plugin.json", manifest()], ["main.js", ""], [f, "1"]])), (e) => e.code === "program", f);
  assert.throws(() => openPlugin(zip([["plugin.json", manifest({ id: "boost." })], ["main.js", ""]])), (e) => e.code === "manifest");
});

test("sdk: pack-plugin makes a ZIP that installs, without tests and typings", () => {
  const out = tmp();
  const dir = newPlugin({ id: "packed", template: "ingame", name: "Packed", author: "tester", out });
  fs.mkdirSync(path.join(dir, "test"));
  fs.writeFileSync(path.join(dir, "test", "packed.test.js"), "");
  const r = packPlugin(dir, out);
  assert.equal(path.basename(r.file), "packed-0.1.0.zip");
  assert.deepEqual(r.files, ["main.js", "plugin.json", "README.md", "ui.js"]);
  const to = putPlugin(path.join(out, "plugins"), openPlugin(fs.readFileSync(r.file)));
  assert.equal(JSON.parse(fs.readFileSync(path.join(to, "plugin.json"), "utf8")).id, "packed");
  fs.writeFileSync(path.join(dir, "main.js"), "alert('x')");
  assert.throws(() => packPlugin(dir, out), /fix this first/);
});
