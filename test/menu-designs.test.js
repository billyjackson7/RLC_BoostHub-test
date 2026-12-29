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
  const disk = o.disk || { box: {}, value };
  value = disk.value;
  const box = structuredClone(disk.box); // what this start read
  const saveNow = () => {
    if (o.full) throw new Error("no space");
    disk.box = structuredClone(box);
    did.push("kept");
    if (o.crash === "kept") throw Object.assign(new Error("the hub is gone"), { crash: true });
  };
  const set = (k, v) => ((value = disk.value = v), did.push("set " + v), change({ key: k, value: v }));
  const ctx = { log: { info() {}, warn() {} }, data: { get: () => box, saveNow }, settings: { get: () => value, set, onChange: (fn) => ((change = fn), () => did.push("off")) }, actions: { register: (n, fn) => (actions[n] = fn) } };
  const stop = require("../core/plugins/ingame/design.js")(ctx, { page: () => (o.noPage ? null : wc), busy: () => !!o.busy, keep: (at) => did.push(at) });
  return { did, actions, stop, o, disk, set: (v) => ((value = v), change({ key: "design", value: v })) };
}
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

test("switch: the page loads again where it was, nothing else starts anew", async () => {
  const x = side();
  x.set("broadcast");
  await pause(120);
  assert.deepEqual(x.did, ["kept", { tab: "core.settings", part: "rl", level: "", focus: "x", save: "open" }, "reload"]);
  assert.deepEqual(x.actions.design(), { now: "broadcast", chosen: "broadcast", busy: false });
  x.stop();
  // the main menu, without a career: the settings again, no career
  const y = side({ at: { career: false, tab: "core.settings", part: "rl", level: "" } });
  y.set("broadcast");
  await pause(120);
  assert.equal(y.did[1].save, "");
  y.stop();
});

test("switch: during a match, a drill or a question it waits, and choosing back leaves everything as it is", async () => {
  for (const why of ["busy", "pageBusy"]) {
    const x = side({ [why]: true });
    x.set("broadcast");
    await pause(120);
    assert.deepEqual(x.did, ["kept"], why);
    assert.equal(x.actions.design().now, "standard");
    x.set("standard");
    await pause(120);
    assert.deepEqual(x.did, ["kept"]);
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

test("asked once: the answer is written before anything loads again, and no later start asks", async () => {
  const x = side();
  assert.equal(x.actions["design.ask"]().ask, true);
  x.actions["design.answer"]({ design: "broadcast" });
  await pause(120);
  assert.deepEqual(x.did.filter((d) => typeof d === "string"), ["kept", "set broadcast", "reload"]);
  assert.equal(x.actions["design.ask"]().ask, false, "nor does a second window of this hub");
  x.stop();
  // the next start, an update later: the same data folder
  const y = side({ disk: x.disk });
  assert.deepEqual([y.actions["design.ask"]().ask, y.actions.design().now], [false, "broadcast"]);
  y.stop();
});

test("asked once: standard, going back and nonsense go on without loading anything", async () => {
  for (const design of ["standard", null, undefined]) {
    const x = side();
    x.actions["design.answer"]({ design });
    await pause(120);
    assert.deepEqual(x.did, ["kept"], String(design));
    x.stop();
    assert.equal(side({ disk: x.disk }).actions["design.ask"]().ask, false);
  }
});

test("asked once: a crash while switching and a full disk ask nobody again", async () => {
  // it ends right after the answer was kept, before the design was: the menu one knows, and no second question
  const x = side();
  x.disk.box = { designAsked: "2026-12-28T00:00:00Z" };
  const y = side({ disk: x.disk });
  assert.deepEqual([y.actions["design.ask"]().ask, y.actions.design().chosen], [false, "standard"]);
  // it ends while the page loads again: the design is there
  const z = side();
  z.actions["design.answer"]({ design: "broadcast" });
  z.stop();
  const next = side({ disk: z.disk });
  assert.deepEqual([next.actions["design.ask"]().ask, next.actions.design().now], [false, "broadcast"]);
  // nothing can be written: this run knows it all the same
  const full = side({ full: true });
  full.actions["design.answer"]({ design: "standard" });
  assert.equal(full.actions["design.ask"]().ask, false);
});

test("asked once: who chose in the settings before is not asked, and a hub for a test never asks", () => {
  const x = side();
  x.set("broadcast");
  assert.equal(x.actions["design.ask"]().ask, false);
  x.stop();
  const was = process.env.BOOSTHUB_TWIN;
  process.env.BOOSTHUB_TWIN = "t";
  try {
    assert.equal(side().actions["design.ask"]().ask, false);
  } finally {
    if (was === undefined) delete process.env.BOOSTHUB_TWIN;
    else process.env.BOOSTHUB_TWIN = was;
  }
  assert.deepEqual([side({ busy: true }).actions["design.ask"]()], [{ ask: true, busy: true }], "a match: the page waits (ui/design.js)");
});

/** the page's part with stand-ins; returns what it did and the open question */
async function pageSide(o = {}) {
  const did = [];
  const hear = {};
  const marks = new Set();
  const page = { documentElement: { classList: { toggle: (c, on) => void (on ? marks.add(c) : marks.delete(c)) } } };
  let open = null;
  const said = o.said || [{ ask: true, busy: false }];
  const h = (tag, props, ...kids) => ({ tag, props: props || {}, kids: kids.flat(9) });
  const shell = { overlays: { open: !!o.window }, activeTab: () => null };
  const ig = { h, L: (de, en) => ({ de, en }), t: (x) => x.en || x, career: () => o.career || null, state: { front: "title", window: false }, screens: new Map(), sync: () => did.push("sync") };
  const ctx = {
    ig, id: "ingame", log: { warn: (...a) => did.push("warn " + a.join(" ")) }, focus: { modals: [], current: null }, input: {}, settings: { get: () => o.motion }, events: { on: (n, fn) => (hear[n] = fn) }, asset: (f) => f,
    invoke: async (a, p) => (did.push(p ? a + " " + p.design : a), a === "design.ask" ? (said.length > 1 ? said.shift() : said[0]) : {}),
    ui: { overlay: (d) => { const body = { append: (...x) => (body.all = x) }; d.render(body); open = { d, body, el: { addEventListener() {} }, close: (v) => d.onClose(v) }; did.push("question"); return open; } },
  };
  const RLC = { shell, invoke: async () => o.there || ["standard", "broadcast"] };
  const m = { exports: {} };
  new Function("module", "exports", "ctx", "RLC", "document", read("ui/design.js"))(m, m.exports, ctx, RLC, page);
  m.exports(ctx);
  const first = ig.asking;
  await pause(20);
  return { did, ig, first, shell, question: () => open, marks, change: (v) => ((o.motion = v), hear["settings:changed"]()) };
}

test("the question: standard first and selected, both with a picture, one line where to change it; back is the standard", async () => {
  const x = await pageSide();
  assert.equal(x.first, true, "the title takes no press before it is known");
  const { d, body } = x.question();
  const cards = body.all[0].kids;
  assert.deepEqual(cards.map((c) => [c.props["data-focus-key"], c.props["data-focus-default"]]), [["design/standard", "1"], ["design/broadcast", null]]);
  for (const c of cards) assert.ok(fs.existsSync(path.join(DIR, c.kids[0].props.src)), c.kids[0].props.src);
  assert.match(body.all[1].kids[0], /Settings → Rocket League → Menu design/);
  assert.equal(x.ig.asking, true);
  d.onClose(null);
  await pause(20);
  assert.deepEqual(x.did, ["design.ask", "question", "design.answer standard", "sync"]);
  assert.equal(x.ig.asking, false, "the title and the setup go on");
  const y = await pageSide();
  y.question().close("broadcast");
  await pause(20);
  assert.ok(y.did.includes("design.answer broadcast"));
});

test("the question: not when it was answered, not with one design only, and never over a match or another window", async () => {
  const quiet = async (o) => (await pageSide(o)).did.filter((d) => d === "question").length;
  assert.equal(await quiet({ said: [{ ask: false }] }), 0);
  assert.equal(await quiet({ there: ["standard"] }), 0);
  const c = { pendingMatch: /** @type {any} */ (3) };
  assert.equal(await quiet({ career: c }), 0);
  c.pendingMatch = null; // (else it waits for ever, and the test with it)
  const x = await pageSide({ said: [{ ask: true, busy: true }, { ask: true, busy: false }] });
  assert.ok(!x.did.includes("question"));
  await pause(800);
  assert.ok(x.did.includes("question"), "after the match");
  const y = await pageSide({ window: true });
  assert.ok(!y.did.includes("question") && y.ig.asking === false, "the other window keeps its keys");
  y.shell.overlays.open = false;
  await pause(800);
  assert.ok(y.did.includes("question"), "one after the other");
});

test("the question: only designs that can be loaded are offered", () => {
  const x = link();
  assert.deepEqual(x.kernel.actions.designs({ id: "ingame" }), ["standard", "broadcast"]);
  assert.deepEqual(x.kernel.actions.designs({ id: "nobody" }), ["standard"]);
  const gone = structuredClone(manifest);
  gone.designs.broadcast.instead["ui/top.js"] = "broadcast/gone.js";
  assert.deepEqual(link({ manifest: gone }).kernel.actions.designs({ id: "ingame" }), ["standard"]);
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

test("animations off: the page is marked, at the start and as soon as it is switched", async () => {
  const x = await pageSide({ motion: true });
  assert.equal(x.marks.has("ig-still"), false);
  x.change(false);
  assert.equal(x.marks.has("ig-still"), true);
  assert.equal((await pageSide({ motion: false })).marks.has("ig-still"), true);
  assert.match(read("css/look.css"), /html\.ig-still[^{]*\{ animation: none !important; transition: none !important; \}/);
});
