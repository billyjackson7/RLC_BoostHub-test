"use strict";

/** The formats of the season's events in the window (mafe, issue 200): the page the menu in Rocket League has had. */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { createFormats } = require("../core/plugins/tournaments/formats-ui.js");

const tick = () => new Promise((r) => setImmediate(r));
function page(choice) {
  const h = (tag, a, ...kids) => ({ tag, a: a || {}, kids: kids.flat(9).filter((x) => x != null) });
  const t = (x, v) => String(typeof x === "string" ? x : x.en).replace(/\{(\w+)\}/g, (_, k) => (v ? v[k] : ""));
  const L = (de, en) => ({ de, en });
  const base = { size: 16, sizes: [8, 12, 16, 20, 32], format: { type: "groups", groupKind: "gsl", groups: 2, playoff: "rlcs", wins: 3, losses: 3 }, bo: { groups: 5, playoffs: 7, semi: 7, final: 7 }, ownBo: false, base: true, changed: false, ok: true, stages: [{ type: "gsl", groups: 2, expect: 16, advance: 8 }, { type: "hybrid", expect: 8 }], places: null };
  const view = () => ({ season: 1, member: false, past: false, kinds: [{ kind: "open", events: [{ id: 1000, name: "Open 1" }], open: ["Open 2"], fixed: ["Open 1"], same: true, now: base, next: base }, { kind: "major", events: [{ id: 5, name: "Boston Major" }], open: [], fixed: [], same: true, now: base, next: base }] });
  const sent = [];
  global.RLC = {
    eventFormats: {
      view: async () => view(),
      preview: async (q) => (sent.push(["preview", q]), q.rule.size === 20 ? { ok: false, why: "clubs" } : { ...base, base: false, format: q.rule.format, size: q.rule.size, bo: q.rule.bo || base.bo }),
      save: async (q) => (sent.push(["save", q]), { ok: true, view: view() }),
      name: (k) => k, stage: () => "stage", about: () => "about", words: () => "words", why: () => "no clubs",
    },
  };
  const ctl = (kind) => (key, ...a) => h(kind, { key, args: a });
  const ui = createFormats({
    ctx: { ui: { choice: async () => choice, toast() {} } }, h, t, L, icon: () => null, refresh() {}, text: { FORMAT: {}, FORMAT_SHORT: {} },
    btn: (label, run, o) => h("button", { key: o.key, run, off: !!o.disabled }), headBtn: (label, run, key) => h("button", { key, run }), pageHead: (_, d) => h("head", d, d.action), emptyState: () => h("empty"),
    stepper: ctl("stepper"), toggle: ctl("toggle"), tiles: ctl("tiles"), seg: ctl("seg"), section: (x, ...k) => h("section", null, ...k), cols: (...k) => h("cols", null, ...k),
  });
  const find = (key) => {
    const root = { kids: [] };
    ui.render({ append: (x) => root.kids.push(x) }, {});
    const walk = (n) => (!n || !n.kids ? null : n.a && n.a.key === key ? n : n.kids.reduce((f, k) => f || walk(k), null));
    return walk(root);
  };
  return { ui, find, sent };
}

test("event formats in the window: opened from an event, changed, and applied from now on", async () => {
  const { ui, find, sent } = page("now");
  assert.deepEqual(["open", "major", "lcq", "worlds", "ewc", "midweek-1", "own"].map((kind) => ui.isFixed({ kind })), [true, true, true, true, true, false, false]);
  ui.open({ id: "g1000", kind: "open", name: "Open 1" });
  await tick();
  assert.equal(find("tf/go").a.off, true, "nothing changed yet");
  find("tf/type").a.args[2]("swiss");
  await tick();
  assert.equal(sent.at(-1)[1].rule.format.type, "swiss");
  assert.equal(find("tf/go").a.off, false);
  // what cannot be played is not taken
  find("tf/size").a.args[3](1);
  await tick();
  assert.equal(find("tf/size").a.args[2], "16");
  find("tf/go").a.run();
  await tick();
  await tick();
  const [what, q] = sent.at(-1);
  assert.deepEqual([what, q.kind, q.now, q.rule.format.type], ["save", "open", true, "swiss"]);
  assert.ok(find("tf/edit/major"), "back on the list");
  ui.close();
  assert.equal(ui.on(), false);
});

test("event formats in the window: cancelled, nothing is saved; the plugin's files are named in its order", async () => {
  const { ui, find, sent } = page("");
  ui.open(null);
  await tick();
  find("tf/edit/open").a.run();
  find("tf/type").a.args[2]("de");
  await tick();
  find("tf/go").a.run();
  await tick();
  assert.equal(sent.some((x) => x[0] === "save"), false);
  const files = require(path.join("..", "core", "plugins", "tournaments", "plugin.json")).renderer;
  assert.ok(files.indexOf("formats-ui.js") >= 0 && files.indexOf("formats-ui.js") < files.indexOf("ui.js"));
  delete global.RLC;
});
