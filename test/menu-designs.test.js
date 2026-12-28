"use strict";

// The menu in two designs: which files are loaded, that it is only ever one of them, and what happens when one is broken.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { tempDir } = require("./fixtures/temp");

const CORE = path.join(__dirname, "..", "core");
const DIR = path.join(CORE, "plugins", "ingame");
const designs = require("../core/kernel/designs.js");
const { validateManifest } = require("../core/kernel/manifest.js");
const { WindowLink, windowCodeError } = require("../core/boot/window.js");
const manifest = validateManifest(JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"))).manifest;
const read = (f) => fs.readFileSync(path.join(DIR, f), "utf8");
const lf = (s) => s.replace(/\r\n/g, "\n");

/** a WindowLink with one plugin and a setting, nothing of Electron @param {any} o */
function link(o = {}) {
  const log = [];
  const on = {};
  const set = { ingame: { design: o.design || "standard" }, core: {} };
  const rec = { id: "ingame", dir: o.dir || DIR, source: o.source || "builtin", manifest: o.manifest || manifest };
  const kernel = {
    version: "1", gameVersion: "1", dataDir: os.tmpdir(), actions: {},
    plugins: { active: () => [rec] },
    settings: { get: (id, key) => (set[id] || {})[key], describe: () => [] },
    events: { on: (n, fn) => ((on[n] = on[n] || []).push(fn), () => {}) },
    registerAction: (t, n, fn) => (kernel.actions[n] = fn),
  };
  const w = new WindowLink({ electron: { app: { isReady: () => false, once() {}, on() {} }, ipcMain: { on() {}, handle() {} } }, kernel, coreDir: CORE, gameAppDir: os.tmpdir(), logger: { info() {}, warn: (...a) => log.push(a.join(" ")), error: (...a) => log.push(a.join(" ")) }, language: () => "en" });
  w.logos = {};
  w.globals = [];
  w.attach();
  const choose = (v) => {
    set.ingame.design = v;
    for (const fn of on["settings:changed"] || []) fn({ owner: "ingame", key: "design", value: v });
  };
  return { w, log, kernel, choose, rec };
}
const page = () => {
  const p = { reloads: 0, isDestroyed: () => false, reload: () => p.reloads++, send() {} };
  return p;
};

test("designs: the standard is the plain list of plugin.json, an unknown name is the standard too", () => {
  for (const n of [undefined, "", "standard", "nonsense"]) {
    const p = designs.pick(manifest, n);
    assert.equal(p.name, "");
    assert.equal(p.renderer, manifest.renderer);
    assert.equal(p.styles, manifest.styles);
    assert.deepEqual(p.modules, {});
  }
  assert.ok(!manifest.renderer.concat(manifest.styles).some((f) => f.startsWith("broadcast/")));
});

test("designs: a file stands in for another at its place, others come right after", () => {
  const m = { renderer: ["a.js", "b.js"], styles: ["a.css", "b.css"], designs: { setting: "x", two: { instead: { "b.js": "two/b.js" }, after: { "a.css": ["two/a.css"] } } } };
  assert.deepEqual(designs.problems(m), []);
  const p = designs.pick(m, "two");
  assert.deepEqual([p.renderer, p.styles], [["a.js", "two/b.js"], ["a.css", "two/a.css", "b.css"]]);
  assert.match(designs.problems({ ...m, designs: { setting: "x", two: { instead: { "gone.js": "two/b.js" } } } }).join(), /not in the lists/);
  assert.match(designs.problems({ ...m, designs: { setting: "x", two: { instead: { "b.js": "../b.js" } } } }).join(), /inside the plugin folder/);
  assert.match(designs.problems({ ...m, designs: { two: {} } }).join(), /"setting"/);
});

test("designs: every design is a choice of the setting, its files are there, and each is used", () => {
  const s = manifest.settings.find((x) => x.key === manifest.designs.setting);
  assert.equal(s.default, "standard");
  assert.deepEqual(s.options.map((o) => o.value), ["standard", ...designs.names(manifest)]);
  const files = designs.names(manifest).flatMap((n) => designs.filesOf(manifest.designs[n]));
  for (const f of files) assert.ok(fs.existsSync(path.join(DIR, f)), f);
  assert.deepEqual(fs.readdirSync(path.join(DIR, "broadcast")).map((f) => "broadcast/" + f).sort(), [...files].sort());
  assert.equal(windowCodeError(files.filter((f) => f.endsWith(".js")).map((f) => ({ name: f, code: read(f) }))), "");
});

test("designs: only the chosen one is in the page's script and in its first styles", () => {
  const std = link();
  const a = lf(std.w.bundle() + std.w.earlyStyle().css);
  const cast = link({ design: "broadcast" });
  const script = cast.w.bundle();
  const b = lf(script + cast.w.earlyStyle().css);
  // something of each file that only this design has
  for (const mark of ["bos-top-nav", "bos-bento", "ig-broadcast-fonts", "--gold-edge", "BH-Unbounded"]) {
    assert.ok(!a.includes(mark), mark + " is not in the standard");
    assert.ok(b.includes(mark), mark);
  }
  for (const mark of ["g-hello", "Fight for titles, climb the rankings\")))"]) {
    assert.ok(a.includes(mark), mark);
    assert.ok(!b.includes(mark), mark + " is not in the other design");
  }
  assert.match(script, /"design":"broadcast"/);
  assert.doesNotMatch(std.w.bundle(), /"design":"broadcast"/);
  // the colours of everything come from the design as well (core/renderer/ingame-look.js)
  assert.ok(a.includes("navy glass, one coral accent. */") && !b.includes("navy glass, one coral accent. */"));
  assert.deepEqual([std.log, cast.log], [[], []]);
});

test("designs: the pages are the same files in both, and what they use of a replaced style sheet is there", () => {
  const p = designs.pick(manifest, "broadcast");
  const changed = Object.keys(manifest.designs.broadcast.instead);
  assert.deepEqual(changed, ["ui/top.js", "ui/root.js", "css/home.css"], "a design brings its frame and its first screen, no page of its own");
  for (const f of [...manifest.renderer, ...manifest.styles]) if (!changed.includes(f)) assert.ok(p.renderer.includes(f) || p.styles.includes(f), f);
  const classes = (css) => new Set([...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/\.([a-z][\w-]*)/g)].map((m) => m[1]).filter((c) => !/^(rlc|html)/.test(c)));
  const here = classes(read("broadcast/home.css"));
  // only the standard's own first screen and bar use these
  const own = ["g-brand", "g-hello", "g-quick", "g-browse", "none", "busy"];
  assert.deepEqual([...classes(read("css/home.css"))].filter((c) => !here.has(c) && !own.includes(c)), [], "a class of css/home.css without a rule in broadcast/home.css");
});

test("designs: a broken one is left out, the log says why, and another choice is tried again", () => {
  const dir = tempDir("rlc-design-");
  fs.writeFileSync(path.join(dir, "a.js"), "// the standard");
  fs.writeFileSync(path.join(dir, "b.js"), "this is ( no script");
  const m = validateManifest({ id: "ingame", name: "x", version: "1.0.0", renderer: ["a.js"], settings: [{ key: "design", type: "select", options: ["standard", "bad", "gone"].map((value) => ({ value, label: value })), default: "standard" }], designs: { setting: "design", bad: { instead: { "a.js": "b.js" } }, gone: { instead: { "a.js": "c.js" } } } });
  assert.deepEqual(m.errors, []);
  const x = link({ dir, manifest: m.manifest, design: "bad" });
  assert.match(x.w.bundle(), /\/\/ the standard/);
  assert.match(x.log.join("\n"), /design "bad" cannot be loaded.*b\.js/);
  x.w.bundle();
  assert.equal(x.log.length, 1, "said once");
  x.choose("gone");
  assert.match(x.w.bundle(), /\/\/ the standard/);
  assert.match(x.log[1], /design "gone" cannot be loaded.*c\.js/);
  fs.writeFileSync(path.join(dir, "b.js"), "// mended");
  x.choose("bad");
  assert.match(x.w.bundle(), /\/\/ mended/);
});

test("designs: one that fails while it runs is taken away once, and the standard never is", () => {
  const x = link({ design: "broadcast" });
  const p = page();
  x.w.windows.add(p);
  x.kernel.actions["design.failed"]({ id: "ingame", error: "top.js: no bar" });
  assert.equal(p.reloads, 1);
  assert.match(x.log.join(), /failed, the standard one is used: top\.js: no bar/);
  assert.doesNotMatch(x.w.bundle(), /bos-top-nav/);
  x.kernel.actions["design.failed"]({ id: "ingame", error: "again" });
  assert.equal(p.reloads, 1, "the page does not load round and round");
  x.choose("standard");
  x.choose("broadcast");
  assert.match(x.w.bundle(), /bos-top-nav/, "chosen anew: tried again");
});

test("designs: another plugin cannot bring parts of the core's window", () => {
  const x = link({ design: "broadcast", source: "user" });
  assert.ok(lf(x.w.bundle()).includes("navy glass, one coral accent. */"));
});

/** the main side of the switch */
function side(o = {}) {
  const did = [];
  let value = o.now || "standard";
  let change;
  const actions = {};
  const wc = { isDestroyed: () => false, executeJavaScript: async () => o.at || { career: true, tab: "core.settings", part: "rl", level: "", focus: "x", busy: !!o.pageBusy }, reload: () => did.push("reload") };
  const ctx = { log: { info() {} }, settings: { get: () => value, onChange: (fn) => ((change = fn), () => did.push("off")) }, actions: { register: (n, fn) => (actions[n] = fn) } };
  const stop = require("../core/plugins/ingame/design.js")(ctx, { page: () => (o.noPage ? null : wc), busy: () => !!o.busy, keep: (at) => did.push(at) });
  return { did, actions, stop, o, set: (v) => ((value = v), change({ key: "design", value: v })) };
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test("switch: the page loads again where it was, nothing else starts anew", async () => {
  const x = side();
  x.set("broadcast");
  await pause(120);
  assert.deepEqual(x.did, [{ tab: "core.settings", part: "rl", level: "", focus: "x", save: "open" }, "reload"]);
  assert.deepEqual(x.actions.design(), { now: "broadcast", chosen: "broadcast", busy: false });
  x.stop();
  // the main menu, without a career: the settings again, no career
  const y = side({ at: { career: false, tab: "core.settings", part: "rl", level: "" } });
  y.set("broadcast");
  await pause(120);
  assert.equal(y.did[0].save, "");
  y.stop();
});

test("switch: during a match, a drill or a question it waits, and choosing back leaves everything as it is", async () => {
  for (const why of ["busy", "pageBusy"]) {
    const x = side({ [why]: true });
    x.set("broadcast");
    await pause(120);
    assert.deepEqual(x.did, [], why);
    assert.equal(x.actions.design().now, "standard");
    x.set("standard");
    await pause(120);
    assert.deepEqual(x.did, []);
    x.stop();
  }
  const { LOOK_MS } = require("../core/plugins/ingame/design.js");
  const x = side({ busy: true });
  x.set("broadcast");
  await pause(120);
  x.o.busy = false; // the match is over
  await pause(LOOK_MS + 200);
  assert.equal(x.did.at(-1), "reload");
  x.stop();
});

test("colours: the standard's style sheets stay as written, the other design changes coral and navy, not what has a meaning", () => {
  const skin = require("../core/renderer/ingame-skin.js");
  const css = "a { color: #ff8266; background: rgba(226, 94, 74, .97); } b { color: #ff8b8b; border-color: #ffa566; } @media (x) { c { fill: #5fd38d } }";
  assert.equal(skin.own(css), css);
  const look = require("../core/plugins/ingame/broadcast/look.js");
  const { toHsl, toRgb, clamp } = tools();
  const own = (c, prop) => look.own(c, prop, { toHsl, toRgb, clamp });
  const gold = own([255, 130, 102, 1], "color");
  assert.ok(gold[0] > gold[1] && gold[1] > gold[2] && gold[1] > 170, "coral writing is gold");
  assert.ok(Math.max(...own([226, 94, 74, 0.97], "background").slice(0, 3)) < 160, "a filled one carries white writing");
  // blue against orange: the sides of a match (the selectors stay as they are written)
  const src = read("css/versus.css") + read("css/match.css");
  assert.match(src, /\.v-side\.orange/);
  assert.match(fs.readFileSync(path.join(CORE, "renderer", "ingame-skin.js"), "utf8"), /const TEAMS = .*orange/);
  for (const c of [[255, 139, 139, 1], [255, 165, 102, 1], [95, 211, 141, 1], [255, 0, 0, 1]]) assert.equal(own(c, "color"), null, String(c));
});
/** ingame-skin.js keeps them to itself: the same small ones */
function tools() {
  const src = fs.readFileSync(path.join(CORE, "renderer", "ingame-skin.js"), "utf8");
  const at = src.indexOf("const clamp ="), end = src.indexOf("const tools =");
  return new Function(src.slice(at, end) + "\nreturn { toHsl, toRgb, clamp };")();
}
