"use strict";
// Who one is in a friend's world (issue 100): the club, the overall and the money on the screen are the ones there, never
// those of one's own career, and they follow what happens there.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { install, text } = require("../sdk/testing/fake-dom");
const { h } = require("../core/renderer/dom");
const W = require("../core/plugins/together/world.js");
const { Member } = require("../core/plugins/together/session.js");
const D = require("../core/plugins/together/delta.js");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const L = (de, en) => ({ de, en });
const say = (x, v) => String(x == null ? "" : typeof x === "string" ? x : x.en).replace(/\{(\w+)\}/g, (_, k) => (v || {})[k]);
const safe = (fn, d) => {
  try {
    return fn() ?? d;
  } catch (e) {
    return d;
  }
};
/** whatever a page asks for that the test does not care about: a function that gives nothing */
const loose = (o) => new Proxy(o, { get: (x, k) => (k in x ? x[k] : () => ""), has: () => true });

/** the page with one of the menu's files on it; clocks of the file never start */
function page(o) {
  const dom = install();
  const was = { RLC: global.RLC, setInterval: global.setInterval, window: global.window };
  if (!global.window) global.window = { addEventListener() {} };
  dom.document.documentElement.classList.add("rlc-ingame");
  if (!dom.document.head) dom.document.head = dom.document.createElement("head");
  global.setInterval = () => 0;
  global.RLC = o.RLC;
  const ig = o.ig;
  const ctx = { ig, dom: { h }, t: say, icon: () => null, on() {}, invoke: async () => null, log: { warn() {}, error() {} }, events: { on() {} }, input: { pointer: true }, focus: { current: null, onMark() {} }, i18n: { language: () => "en", locale: () => "en" }, ui: { money: (n) => "$" + n, asset: () => "", toast() {}, notify() {}, addStyle() {} }, game: { snapshot: () => null, has: () => false, get: () => undefined }, ...(o.ctx || {}) };
  for (const f of o.files) {
    const file = require.resolve("../core/plugins/ingame/" + f);
    delete require.cache[file];
    require(file)(ctx);
  }
  return { ctx, ig, close: () => (Object.assign(global, was), dom.restore()) };
}

/** a bar of a design over what the menu knows; read() draws it as the menu does, several times a second */
function bar(file, ig) {
  return page({
    files: [file],
    ig: Object.assign(ig, { h, L, t: say, safe, keys: () => ["", ""], screens: new Map(), only: () => false, rootItems: () => [], pageNow: () => ({}), state: { front: "tab/over.road" } }),
    RLC: { shell: { sideAvailable: false, tabs: new Map(), headerItems: new Map(), mode: "" } },
  });
}

const OWN = { name: "zen", ovr: "71", club: "Home FC", tag: "HOM", crest: "own.png", avatar: "", date: "1 Jan", money: 555, player: true };
const THERE = { name: "zen", ovr: 88, club: "Away United", date: "9 May", money: 1200, moneyIs: L("Lohn pro Woche", "Wage per week") };

for (const file of ["ui/top.js", "broadcast/top.js"])
  test(`the bar at the top (${file}): in a friend's career everything is from there, and every change shows`, () => {
    let there = { ...THERE };
    const dom = install();
    const top = dom.document.createElement("div");
    dom.restore();
    const p = bar(file, { top, facts: () => OWN, abroad: () => there });
    try {
      const read = () => (p.ig.drawTop({ mode: "player" }), text(top));
      let s = read();
      for (const x of ["OVR 88", "Away United", "9 May", "$1200", "Wage per week"]) assert.ok(s.includes(x), `${x} in ${s}`);
      for (const x of ["71", "Home FC", "555", "1 Jan"]) assert.ok(!s.includes(x), `${x} is from home: ${s}`);
      // each of them alone is enough to draw it again
      for (const [k, v, sees] of [["club", "Third Club", "Third Club"], ["ovr", 90, "OVR 90"], ["money", 9, "$9"]]) {
        there = { ...there, [k]: v };
        s = read();
        assert.ok(s.includes(sees), `${sees} in ${s}`);
      }
      // without a club there: nobody's, not the one from home
      there = { ...there, club: "" };
      assert.ok(!read().includes("Home FC"));
      there = null;
      assert.ok(read().includes("OVR 71"), "back home");
    } finally {
      p.close();
    }
  });

/** the menu's own page of a friend's road, with these friends in the co-op view */
function roadPage(mates) {
  const own = { state: { front: "tab/over.road" }, h, L, t: say, safe, date: (x) => "on " + x, more: loose({}), screens: new Map(), career: () => null };
  return page({ files: ["ui/p-road.js"], ig: loose(own), RLC: { coop: { v: { mates } }, shell: { tabs: new Map() } } });
}
test("a friend's Road to Pro: club, overall and money come from the friend's career", () => {
  const road = { date: "2026-05-09", host: "nova", me: { ovr: 88, wage: 1200 }, team: { name: "Away United", club: true, inTeam: true, people: [{ name: "zen", you: true }] }, duo: { you: { cash: 300 } } };
  const mate = { id: "h1", name: "nova", online: true, theirParty: true, road, path: { player: { rating: 60, wage: 5 }, team: { name: "Old Club" } } };
  const p = roadPage([mate]);
  try {
    const f = p.ig.abroad();
    assert.deepEqual([f.name, f.club, f.ovr, f.money, say(f.moneyIs), f.date], ["zen", "Away United", 88, 1200, "Wage per week", "on 2026-05-09"]);
    mate.road = { ...road, me: { ovr: 89, wage: 0 }, team: { ...road.team, inTeam: false } };
    const g = p.ig.abroad();
    assert.deepEqual([g.club, g.ovr, g.money, say(g.moneyIs)], ["", 89, 300, "Prize money"], "out of the team: no club, what was won so far");
    p.ig.state.front = "home/root";
    assert.equal(p.ig.abroad(), null, "at home it is one's own career again");
  } finally {
    p.close();
  }
});

const club = (id, name, ids) => ({ id, name, region: "eu", playerIds: ids, lineup: ids });
const worldState = () => ({
  mode: "player", schemaVersion: 1, currentDate: "2026-04-04", season: 1, userPlayerId: 1, userTeamId: 10, wallet: { balance: 99999 }, nextId: 50, events: [], fixtures: [],
  players: [{ id: 1, name: "nova", teamId: 10, rating: 80, isUser: true }, { id: 2, name: "zen", teamId: 11, rating: 66 }],
  teams: [club(10, "Host Club", [1]), club(11, "Away United", [2])],
});

/** the menu's facts of a career, the hub's own header drawn from it as the hub does */
function factsOf(s) {
  const me = () => s.players.find((x) => x.id === s.userPlayerId);
  const p = page({
    files: ["ui/base.js"], ig: {},
    RLC: { career: { ident: () => ({ name: me().name, ovr: String(me().rating), club: s.teams.find((x) => x.id === s.userTeamId).name }) }, shell: {}, ui: {} },
    ctx: { game: { snapshot: () => ({ career: s }), has: () => false, get: () => undefined } },
  });
  try {
    const f = p.ctx.ig.facts();
    return [f.name, f.club, f.ovr, f.money];
  } finally {
    p.close();
  }
}
test("a career together: the member is the user of it, with their own club, overall and wallet, and stays it when the world moves on", () => {
  const host = worldState();
  const s = { mode: "player", schemaVersion: 1, wallet: { balance: 250 }, inbox: [] };
  W.settle(s, W.worldOf(host), 2, { mine: false });
  assert.deepEqual(factsOf(s), ["zen", "Away United", "66", 250]);
  // the host moves them to another club
  const m = new Member({ state: () => s, tell() {}, engine: {}, rand: Math.random, schema: 1 });
  m.resume({ pid: 2, rev: 1 });
  host.players[1].teamId = 10;
  host.teams[0].playerIds.push(2);
  host.teams[1].playerIds = [];
  m.parcel("world", D.pack(W.worldOf(host)), { pid: 2, rev: 2, sign: "" });
  assert.deepEqual(factsOf(s), ["zen", "Host Club", "66", 250]);
});

test("a career together: training together can raise the overall, the window takes the career anew", async () => {
  const on = {};
  let S = { career: { rating: 66 } }, drawn = 0;
  const was = { window: global.window, document: global.document, RLC: global.RLC };
  global.window = { hub: { getState: async () => ({ career: { rating: 67 } }) } };
  global.document = { querySelector: () => null };
  global.RLC = {};
  try {
    const file = require.resolve("../core/plugins/together/ui.js");
    delete require.cache[file];
    require(file)({ on: (n, f) => (on[n] = f), t: say, log: { warn: (...a) => assert.fail(a.join(" ")) }, invoke: async () => null, hooks: { around() {} }, i18n: { locale: () => "en" }, ui: { toast() {}, notify() {}, money: String }, game: { set: (_n, v) => (S = v), get: () => undefined, render: () => drawn++, refresh: async () => { S = await global.window.hub.getState(); drawn++; } } });
    on.trained({ xp: 40 });
    await wait(20);
    assert.deepEqual([S.career.rating, drawn], [67, 1]);
  } finally {
    Object.assign(global, was);
  }
});

/** together/main.js on a friend's hub, in their life in the career of "h1" */
function friendHub(s, data, peers) {
  const actions = {}, on = {}, bad = [];
  const box = { v: { role: "member", link: "h1", host: "nova", keep: { rev: 1, sign: "", pid: 2 }, book: null, talk: null, fresh: false } };
  const lg = { addDays: (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10), SCHEMA_VERSION: 1, sideLineup: () => [], lineupFor: () => [], advance: (x) => (x.currentDate = lg.addDays(x.currentDate, 1)) };
  const coop = { peers: () => peers, fast: () => true, send: async () => true, seat: () => true, introduction: () => "", me: () => ({ name: "zen" }) };
  const off = require("../core/plugins/together/main.js")({
    menu: require("../core/kernel/menu-place"), log: { info() {}, warn: (...a) => bad.push(a), error: (...a) => bad.push(a) },
    store: { define: () => ({ get: () => box.v, has: () => true }) }, data: { get: () => data, save() {}, saveNow() {} },
    services: { has: (n) => n === "coop", get: () => coop, provide() {} }, settings: { get: () => 30 },
    game: { state: () => s, get: (a, b) => (a === "league" ? lg[b] : undefined), save() {}, matchRunning: () => false },
    career: { modify() {}, money: () => true, train() {}, news() {}, post() {} },
    hooks: { has: () => true, around() {}, after() {} }, events: { on: (n, f) => (on[n] = on[n] || []).push(f), emit() {} },
    actions: { register: (n, f) => (actions[n] = f) }, ui: { push() {} }, t: say,
  });
  return { actions, on, bad, off };
}
test("a career together: the entry to it says our club there, also after a move, not the host's", () => {
  const before = globalThis.__rlcIngameHost;
  globalThis.__rlcIngameHost = {};
  const s = worldState();
  s.userPlayerId = 2;
  s.userTeamId = 11;
  s.currentDate = "2026-04-20";
  // as they joined: at the host's club
  const data = { lives: { h1: { save: "x", club: "Host Club", date: "2026-04-04" }, other: { save: "y", club: "Elsewhere", date: "2026-01-01" } } };
  const peers = [{ id: "h1", mine: false, name: "nova", online: true, open: true, you: true, life: true, together: true, home: { club: "Host Club", date: "2026-04-21", season: 1 } }];
  const hub = friendHub(s, data, peers);
  try {
    hub.on["game:career-loaded"].forEach((f) => f({ state: s }));
    assert.deepEqual(data.lives, { h1: { save: "x", club: "Away United", date: "2026-04-20" }, other: { save: "y", club: "Elsewhere", date: "2026-01-01" } });
    const careers = hub.actions.view().careers;
    const p = page({ files: ["ui/p-together.js"], ig: loose({ h, L, t: say, safe, date: (x) => "on " + x, screens: new Map(), state: { front: "title" } }), RLC: { together: { v: { careers } }, shell: { tabs: new Map() } } });
    try {
      assert.equal(p.ig.friendCareers()[0].sub, "Away United  ·  on 2026-04-21", "our club, the day of the world");
      careers[0].mine = null;
      assert.equal(p.ig.friendCareers()[0].sub, "Host Club  ·  on 2026-04-21", "nobody there yet: whose career it is");
    } finally {
      p.close();
    }
    assert.deepEqual(hub.bad, []);
  } finally {
    hub.off();
    if (before === undefined) delete globalThis.__rlcIngameHost;
    else globalThis.__rlcIngameHost = before;
  }
});
