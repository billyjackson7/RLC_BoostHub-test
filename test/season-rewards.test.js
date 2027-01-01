"use strict";
// What the ranked seasons give (plugin season-rewards): for each rank something of its own, up to the level reached, for
// seasons that were over before, too; and the designs behind it.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const DIR = path.join(__dirname, "..", "core", "plugins", "season-rewards");
const R = require(path.join(DIR, "rules.js"));
const ART = require("../core/plugins/boost-pass/art");
const SETS = require("../core/plugins/boost-pass/art/ranked");
const BOOMS = require("../core/plugins/goal-explosions/rules");
const { validateManifest } = require("../core/kernel/manifest");
const { tempDir } = require("./fixtures/temp");

test("which season gives what: nothing in the first, nine sets, then again from the second", () => {
  assert.deepEqual([0, 1, 2, 3, 10, 11, 12, 20, "x"].map(R.setOf), [0, 0, 2, 3, 10, 2, 3, 2, 0]);
  assert.deepEqual(R.gives(2, 2).map((x) => x.id), ["rk-2-bronze", "rk-2-silver", "rk-2-gold"]);
  assert.deepEqual(R.gives(3, 0), [{ kind: "boom", rank: 0, id: "rk-3-0" }]);
  assert.equal(R.gives(10, 7).length, 16, "both in the last");
  assert.deepEqual([R.gives(1, 7), R.gives(2, -1)], [[], []]);
  assert.deepEqual(R.clean({ got: { 2: { level: 9 }, 3: { level: 4, at: 7, season: 12 }, 99: { level: 1 } } }), { got: { 3: { level: 4, at: 7, season: 12 } } });
});

test("everything it names is there: a design or an explosion with its film, no two alike", () => {
  const all = R.SETS.flatMap((s) => R.gives(s, 7));
  assert.equal(all.length, 80);
  assert.equal(new Set(all.map((x) => x.id)).size, 80);
  const names = new Set(), codes = new Set();
  for (const x of all) {
    if (x.kind === "decal") {
      const d = ART.design(x.id);
      assert.ok(d && d.anim, x.id);
      names.add(d.name), codes.add(d.code);
      assert.match(ART.text(d), /vec3 design\(vec2 uv, float at, float soft\)/);
      assert.doesNotMatch(d.code, /\b(mod|point|line|sample|linear|half|fixed|pass|technique|matrix|vector|centroid|precise|shared)\b\s*(=|;|\()/, "words the other language keeps for itself: " + x.id);
    } else {
      assert.ok(BOOMS.ITEMS.includes(x.id), x.id);
      for (const e of [".jpg", ".webm"]) assert.ok(fs.statSync(path.join(DIR, "..", "goal-explosions", "art", x.id + e)).size > 5000, x.id + e);
    }
  }
  assert.deepEqual([names.size, codes.size], [40, 40], "each a design of its own, not one in eight colours");
});

test("only the second season counts goals; the fourth asks for the boost, the sixth for the speed, the tenth for this match", () => {
  const asks = (s) => ["fxGoals", "fxBoost", "fxSpeed", "fxScored"].map((f) => SETS.designs().filter((d) => d.season === s && (d.code.includes(f) || (f === "fxGoals" && d.code.includes("dCount(")))).length);
  assert.deepEqual([2, 4, 6, 8, 10].map(asks), [[8, 0, 0, 0], [0, 8, 0, 0], [0, 0, 8, 0], [0, 0, 0, 0], [0, 0, 0, 8]]);
  const themes = ART.themes();
  assert.equal(themes.length, 10);
  assert.ok(themes.every((t) => !ART.keysOf(t.id, true).some((k) => /^rk-/.test(k))), "none of them comes out of the pass's drops");
});

function start(t, o = {}) {
  const dir = o.dir || tempDir("rlc-seasons-"), on = {}, acts = {}, sent = [], pushed = [], own = o.own || new Set();
  if (!o.dir) t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const state = o.state === undefined ? { players: [], userPlayerId: 1 } : o.state;
  const pack = { hasDecal: (k) => own.has(k), giveDecal: (k) => (own.has(k) ? false : (own.add(k), true)), nameOf: (k) => ART.design(k).name };
  const services = {
    "boost-pass": o.noPass ? null : pack,
    "goal-explosions": { has: (k) => own.has(k), give: (k) => (own.has(k) ? false : (own.add(k), true)) },
    ranked: { seasons: () => o.ranked || { now: { no: 2, level: 3 }, past: [] } },
    titles: { stats: () => ({ goals: o.goals == null ? 41 : o.goals }) },
    "bm-plugin": { send: (c, p) => (sent.push([c, p]), true) },
  };
  const ctx = {
    filesDir: dir, t: (x) => x.en, log: { info() {}, warn(...a) { throw new Error(a.join(" ")); } },
    game: { state: () => state }, career: { isPlayer: () => !o.manager },
    services: { has: (n) => !!services[n], get: (n) => services[n], provide() {} },
    settings: { get: () => o.numbers !== false, onChange() {} },
    events: { on: (n, f) => (on[n] = f) }, actions: { register: (n, f) => (acts[n] = f) }, ui: { push: (n, x) => pushed.push([n, x]) },
  };
  require(path.join(DIR, "main.js"))(ctx);
  return { dir, on, acts, sent, pushed, own, state, goals: (n) => (o.goals = n) };
}

test("a season is over: everything up to the level, once, kept for the next start, and another career adds to it", (t) => {
  const a = start(t, { ranked: { now: { no: 3, level: -1 }, past: [{ n: 2, no: 2, level: 2 }] } });
  a.on["ranked:season-over"]({ state: a.state, season: 2, level: 2 });
  assert.deepEqual([...a.own], ["rk-2-bronze", "rk-2-silver", "rk-2-gold"]);
  assert.deepEqual(a.pushed[0], ["got", { set: 2, season: 2, rank: 2, n: 3, boom: false }]);
  a.on["ranked:season-over"]({ state: a.state, season: 2, level: 1 });
  assert.equal(a.own.size, 3, "a worse one takes nothing away");
  const b = start(t, { dir: a.dir, own: a.own });
  b.on["ranked:season-over"]({ state: b.state, season: 2, level: 4 });
  assert.equal(b.own.size, 5);
  assert.equal(JSON.parse(fs.readFileSync(path.join(b.dir, "earned.json"), "utf8")).got[2].level, 4);
  b.on["ranked:season-over"]({ state: b.state, season: 1, level: 7 });
  b.on["ranked:season-over"]({ state: b.state, season: 3, level: -1 });
  assert.equal(b.own.size, 5, "the first season and no level give nothing");
});

test("seasons that were over before count, and nothing is lost while the pass was switched off", (t) => {
  const ranked = { now: { no: 5, level: 0 }, past: [{ n: 4, no: 4, level: 1 }, { n: 3, no: 3, level: 6 }, { n: 1, no: 1, level: 7 }] };
  const a = start(t, { ranked, noPass: true });
  a.on["game:career-loaded"]();
  assert.deepEqual([...a.own], [0, 1, 2, 3, 4, 5, 6].map((r) => "rk-3-" + r));
  const b = start(t, { dir: a.dir, own: a.own, ranked });
  assert.ok(b.own.has("rk-4-bronze") && b.own.has("rk-4-silver") && !b.own.has("rk-4-gold"), "given at the next start");
});

test("a manager, RLCS History and no career: nothing is given, nothing breaks", (t) => {
  for (const o of [{ manager: true }, { state: { historical: true } }, { state: null }, { state: { kickoff: true } }]) {
    const a = start(t, o);
    a.on["game:career-loaded"]();
    if (a.state) a.on["ranked:season-over"]({ state: a.state, season: 4, level: 7 });
    assert.equal(a.own.size, 0);
    assert.equal(a.acts.view().now, null);
  }
});

test("Rocket League hears the player's goals, and that nobody knows them when it is switched off", (t) => {
  const a = start(t);
  a.on["game:career-loaded"]();
  a.on["game:match-starting"]();
  assert.deepEqual(a.sent, [["live-numbers", { goals: 41 }], ["live-numbers", { goals: 41 }]], "said again before a match: Rocket League may be a new one");
  // after a ranked match they are said again, a moment later: the event ranked really sends
  t.mock.timers.enable({ apis: ["setTimeout"] });
  a.on["ranked:game"]();
  const titles = a.goals(44);
  t.mock.timers.tick(1500);
  assert.deepEqual(a.sent.at(-1), ["live-numbers", { goals: titles }]);
  const b = start(t, { numbers: false });
  b.on["game:career-loaded"]();
  assert.deepEqual(b.sent, [], "never said so far: nothing to take back");
});

test("the window hears of the season that is played and of no other one; the first has nothing", (t) => {
  const own = new Set(["rk-2-bronze", "rk-3-0", "rk-3-1"]);
  const v = start(t, { own, ranked: { now: { no: 3, level: 1 }, past: [{ n: 2, no: 2, level: 0 }] } }).acts.view();
  assert.deepEqual([v.now, v.sets], [{ no: 3, set: 3, level: 1 }, undefined]);
  assert.deepEqual(v.items.map((x) => [x.decal, x.boom.id, x.boom.have]), [0, 1, 2, 3, 4, 5, 6, 7].map((r) => [null, "rk-3-" + r, r < 2]));
  const both = start(t, { ranked: { now: { no: 10, level: -1 }, past: [] } }).acts.view();
  assert.ok(both.items.every((x) => x.decal && x.boom));
  assert.deepEqual(start(t, { ranked: { now: { no: 1, level: 5 }, past: [] } }).acts.view().items, []);
});

test("it belongs to Ranked: no page, no entry anywhere; every rank from Bronze on, what it gives, and what is theirs already", async () => {
  const tabs = [], styles = [], places = {}, note = [], on = {};
  const view = { now: { no: 10, set: 10, level: 1 }, items: [0, 1, 2, 3, 4, 5, 6, 7].map((rank) => ({ rank, decal: { key: "d" + rank, name: "Name " + rank, have: rank < 2 }, boom: { id: "b" + rank, have: false } })) };
  const was = globalThis.RLC, worn = [];
  globalThis.RLC = { goalExplosions: { name: () => "Bomb · Gold", PLACE: "goal", all: () => [] }, boostPass: { wear: async (k, n) => worn.push([k, n]), worn: async () => (worn.length ? worn.at(-1)[1] : ""), off: async () => worn.push(["", ""]) } };
  try {
    require(path.join(DIR, "ui.js"))({
      t: (x, v) => String(x && x.en != null ? x.en : x).replace(/\{(\w+)\}/g, (_, k) => v[k]), dom: { h: () => ({}) }, invoke: async () => view, log: { warn() {} }, on: (n, f) => (on[n] = f),
      ui: { addTab: (x) => tabs.push(x), addStyle: (x) => styles.push(x), notify: (x) => note.push(x), select: (x) => note.push(x) },
      ingame: { addStyle() {}, addPlace: (n, p) => (places[n] = p), update() {}, page: (x) => tabs.push(x), addEntry: (x) => tabs.push(x), over: (x) => tabs.push(x) },
    });
    await new Promise((r) => setTimeout(r, 5));
    assert.deepEqual(tabs, []);
    const S = RLC.seasonRewards;
    assert.deepEqual([S.on(), S.kinds(), S.place("boom")], [true, ["decal", "boom"], "goal"]);
    assert.ok(places[S.place("decal")], "the car has a place of its own");
    const rows = S.rows([{ id: "gold", level: 2 }, { id: "top1", level: null }], { level: 0, of: 10 });
    assert.deepEqual(rows.map((r) => [r.id, r.level, r.got]), [["bronze", 0, true], ["silver", 1, false], ["gold", 2, undefined], ["top1", null, undefined]]);
    assert.equal(rows[1].need.de, "10 Siege als Silber");
    assert.deepEqual(S.gets(2).map((x) => [x[0].en, x[1]]), [["Decal", "Name 2"], ["Goal explosion", "Bomb"]]);
    assert.deepEqual([S.gets(null), S.wear(2, "decal"), S.wear(0, "boom")], [[], null, null], "not theirs: nothing to put on");
    assert.equal(S.wear(1, "decal").on, false);
    await S.wear(1, "decal").run();
    assert.deepEqual([worn, S.wear(1, "decal").on, S.wear(0, "decal").on], [[["d1", "Name 1"]], true, false], "the button knows that it is on");
    await S.wear(1, "decal").run();
    assert.deepEqual([worn.at(-1), S.wear(1, "decal").on], [["", ""], false], "pressed again it comes off");
    on.got({ season: 3, set: 3, rank: 1, n: 2, boom: true });
    note[0].action.run();
    assert.equal(note[1], "goal-explosions.main", "the message leads to where it is put on");
    view.now = { no: 1, set: 0, level: -1 }, view.items = [];
    await S.load();
    assert.deepEqual([S.on(), S.kinds()], [false, []]);
  } finally {
    globalThis.RLC = was;
  }
  const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");
  for (const f of ["core/plugins/ranked/ui.js", "core/plugins/ingame/ui/p-ranked.js"]) assert.match(read(f), /RLC\.seasonRewards/, f);
  for (const f of ["home.js", "frame.js"]) assert.doesNotMatch(read("core/plugins/ingame/ui/" + f), /season-rewards/, f);
});

test("the plugin is a proper one", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  const v = validateManifest(raw);
  assert.deepEqual(v.errors || [], []);
  for (const f of [raw.main, ...raw.renderer]) assert.ok(fs.existsSync(path.join(DIR, f)), f);
});
