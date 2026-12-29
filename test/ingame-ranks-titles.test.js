"use strict";

// Issue 164: the moment of a new rank after a ranked match, one list with your own titles and Rocket League's, and the
// ping that is only for show.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "../core/plugins/ingame");
const promo = require(path.join(DIR, "ui/promo.js"));
const { mix } = require(path.join(DIR, "ui/title.js"));
const ping = require(path.join(DIR, "ui/ping.js"));
const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));

const L = (de, en) => ({ de, en });
const t = (x, v) => String((x && x.en) || x).replace(/\{(\w+)\}/g, (_, k) => (v ? v[k] : ""));
const text = (n) => (n == null || n === false ? "" : typeof n !== "object" ? String(n) : Array.isArray(n) ? n.map(text).join(" ") : text(n.kids));

test("rank moment: up and placed get the screen, a division and a rank that is lost do not", () => {
  const r = (b, a, x) => ({ placed: true, rankBefore: { i: b[0], div: b[1] }, rankAfter: { i: a[0], div: a[1] }, ...x });
  const cases = [
    [r([17, 4], [18, 1]), "up", true],
    [r([20, 4], [21, 0]), "up", true],
    [r([18, 1], [17, 4]), "down", false],
    [r([17, 1], [17, 2]), "divUp", false],
    [r([17, 2], [17, 1]), "divDown", false],
    [r([17, 2], [17, 2]), "", false],
    [r([0, 1], [14, 2], { placedNow: true }), "placed", true],
    [r([0, 1], [14, 2], { placed: false }), "", false],
    [{ placed: true }, "", false],
    [null, "", false],
  ];
  for (const [x, kind, big] of cases) assert.deepEqual([promo.kindOf(x), promo.isBig(promo.kindOf(x))], [kind, big], JSON.stringify(x));
});

test("rank moment: shows once over the result, the first press only ends it, the setting turns it off", () => {
  const was = { RLC: globalThis.RLC, st: globalThis.setTimeout, doc: globalThis.document };
  const timers = [];
  let on = true;
  const h = (tag, props, ...kids) => {
    const el = { tag, props: props || {}, kids: kids.flat(), isConnected: false, gone: 0, classList: { add: (c) => (el.cls = c) }, remove: () => ((el.isConnected = false), el.gone++) };
    return el;
  };
  globalThis.RLC = { ranked: { emblem: (i) => "emblem" + i, rankLabel: (i, d) => `rank ${i}/${d}` } };
  globalThis.document = { documentElement: { classList: { contains: () => false } } };
  globalThis.setTimeout = (fn) => timers.push(fn);
  try {
    const ig = { h, L, t, lite: true, keys: () => [] };
    promo({ ig, icon: () => "arrow", settings: { get: () => on } });
    const r = { placed: true, mmr: 1406, rankBefore: { i: 17, div: 4 }, rankAfter: { i: 18, div: 1 } };
    const page = { isConnected: true, list: [], append: (el) => ((el.isConnected = true), page.list.push(el)) };
    const m = ig.promo(r, "2v2");
    assert.equal(m.skip.length, 0);
    m.play(page);
    m.play(page);
    assert.equal(page.list.length, 1);
    for (const s of ["Rank up", "emblem17", "emblem18", "rank 18/1", "2v2 • 1,406 MMR"]) assert.ok(text(page.list[0]).includes(s), s);
    assert.deepEqual([m.skip(), m.skip()], [true, false], "the second press is for the button below");
    timers.forEach((f) => f());
    assert.equal(page.list[0].gone, 1);
    // pressed before it came: it never comes
    const early = ig.promo(r, "2v2");
    assert.equal(early.skip(), false);
    early.play(page);
    assert.equal(page.list.length, 1);
    on = false;
    assert.equal(ig.promo(r, "2v2"), null);
  } finally {
    globalThis.RLC = was.RLC;
    globalThis.setTimeout = was.st;
    globalThis.document = was.doc;
  }
});

test("titles: one list, yours first, each once; the search goes through both, a group is Rocket League's", () => {
  const custom = [{ key: "my:1", display: "Boost Göblin" }];
  const earned = [{ key: "k:a", display: "S1 Champion" }, { key: "k:a", display: "S1 Champion" }];
  const rl = [{ key: "rl:x", display: "Goblin King" }, { key: "k:a", display: "S1 Champion" }];
  const keys = (o) => mix({ custom, earned, rl, ...o }).map((x) => (x.yours ? "+" : "") + x.key);
  assert.deepEqual(keys({}), ["+my:1", "+k:a", "rl:x"]);
  assert.deepEqual(keys({ q: "goblin", rl: [rl[0]] }), ["+my:1", "rl:x"]);
  assert.deepEqual(keys({ group: "esports" }), ["rl:x", "k:a"]);
  assert.deepEqual(keys({ rl: null }), ["+my:1", "+k:a"], "Rocket League's are off or on their way");
  assert.equal(custom[0].yours, undefined);
});

test("ping: near is low, far is high, a match keeps its number", () => {
  const { REGIONS, FAR, pingOf, regionOf } = ping;
  FAR.forEach((row, a) => row.forEach((ms, b) => (assert.equal(row.length, REGIONS.length), assert.equal(ms, FAR[b][a]), assert.ok(a === b || ms > row[a]))));
  for (let n = 0; n < 300; n++) {
    const home = pingOf("eu", "eu", "rk" + n);
    assert.ok(home >= 15 && home <= 40, String(home));
    assert.ok(pingOf("eu", "oce", "rk" + n) > 230);
    assert.equal(pingOf("EU", "eu", "rk" + n), home);
  }
  assert.ok(new Set(Array.from({ length: 50 }, (_, n) => pingOf("eu", "eu", "rk" + n))).size > 4, "matches differ");
  assert.equal(pingOf("eu", "moon", 1), null);
  const p = (me, ...rest) => ({ me: { region: me }, mates: [], opps: rest.map((region) => ({ region })) });
  assert.equal(regionOf(p("eu", "na")), "eu", "a tie is played at home");
  assert.equal(regionOf(p("eu", "na", "na")), "na");
  assert.equal(regionOf(p("eu", null)), "eu");
});

test("ping: off by default, never in a match with a real friend, and it says what it is", () => {
  const def = manifest.settings.find((s) => s.key === "showPing");
  assert.equal(def.default, false);
  assert.match(def.label.en, /just for show/);
  let on = false;
  const ig = { h: (tag, props, ...kids) => ({ kids }), L, t, career: () => ({ currentDate: "2026-10-06" }) };
  ping({ ig, settings: { get: (k) => k === "showPing" && on } });
  const p = { id: "rk1", me: { region: "eu" }, mates: [], opps: [{ region: "eu" }], coop: null };
  assert.equal(ig.matchPing(p), null);
  assert.equal(ig.homePing({}, "eu"), null);
  on = true;
  assert.match(text(ig.matchPing(p)), /EU · \d+ ms.*just for show/);
  assert.match(text(ig.homePing({}, "eu")), /EU · \d+ ms.*just for show/);
  assert.equal(ig.matchPing({ ...p, coop: { stage: null } }), null);
  assert.equal(ig.matchPing(p, { host: "zen" }), null, "a friend's screen");
  assert.equal(ig.homePing({ party: { mates: [{ name: "zen", coop: true }] } }, "eu"), null);
  assert.equal(ig.homePing({ coopFriend: { kind: "ranked" } }, "eu"), null);
});
