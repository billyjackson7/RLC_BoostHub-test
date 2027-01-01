"use strict";
// The Wiki in the browser (core/plugins/profiles: site.js makes the pages, bracket.js the brackets, site-ui.js draws them).

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const S = require("../core/plugins/profiles/site");
const B = require("../core/plugins/profiles/bracket");
const H = require("../core/plugins/profiles/history");
const A = require("../core/plugins/browser/address");
const archive = require("../core/plugins/archives/lib");
const { loadWindow, text } = require("../sdk/testing");

// ---------------------------------------------------------------- brackets

const m = (id, a, b, winner, more = {}) => ({ id, a, b, winner, score: winner == null ? null : [3, 1], ra: null, rb: null, round: 0, side: "upper", ...more });
const w = (from) => ({ from, take: "winner" });
const l = (from) => ({ from, take: "loser" });
const at = (tree, id) => tree.matches.find((x) => x.id === id);
const apart = (tree) => {
  const seen = new Set();
  for (const x of tree.matches) {
    const k = `${x.col}/${x.row}`;
    assert.ok(!seen.has(k), `two matches on one place: ${x.id}`);
    seen.add(k);
  }
};

test("a knockout: every match stands between the two before it, the rounds have their names", () => {
  const tree = B.layout([m("q1", 1, 8, 1), m("q2", 4, 5, 4), m("q3", 2, 7, 2), m("q4", 3, 6, 3), m("s1", 1, 4, 1, { ra: w("q1"), rb: w("q2") }), m("s2", 2, 3, 2, { ra: w("q3"), rb: w("q4") }), m("f", 1, 2, 1, { ra: w("s1"), rb: w("s2"), side: "final" }), m("t", 4, 3, 4, { ra: l("s1"), rb: l("s2"), side: "third" })]);
  assert.equal(tree.cols, 3);
  assert.equal(at(tree, "s1").row, (at(tree, "q1").row + at(tree, "q2").row) / 2);
  assert.equal(at(tree, "f").row, (at(tree, "s1").row + at(tree, "s2").row) / 2);
  assert.deepEqual(["q1", "s1", "f", "t"].map((x) => at(tree, x).name[0]), ["quarter", "semi", "final", "third"]);
  assert.equal(at(tree, "t").col, 2);
  assert.ok(at(tree, "t").row > at(tree, "f").row);
  apart(tree);
});

test("the RLCS bracket: the upper match stands over the lower ones it meets, and both halves are named", () => {
  const tree = B.layout([
    m("ubr1a", 4, 6, 6), m("ubr1b", 1, 0, 1), m("lbr1a", 3, 13, 13, { side: "lower" }), m("lbr1b", 10, 7, 7, { side: "lower" }),
    m("qfa", 13, 4, 4, { side: "quarter", ra: w("lbr1a"), rb: l("ubr1a") }), m("qfb", 0, 7, 0, { side: "quarter", ra: l("ubr1b"), rb: w("lbr1b") }),
    m("sfa", 1, 4, 1, { side: "semi", ra: w("ubr1b"), rb: w("qfa") }), m("sfb", 0, 6, 0, { side: "semi", ra: w("qfb"), rb: w("ubr1a") }), m("final", 0, 1, 1, { side: "final", ra: w("sfb"), rb: w("sfa") }),
  ]);
  assert.equal(tree.halves, true);
  assert.ok(at(tree, "ubr1b").row < at(tree, "lbr1a").row, "upper over lower in the first half");
  assert.ok(at(tree, "ubr1a").row < at(tree, "lbr1b").row, "and in the second");
  assert.deepEqual([at(tree, "ubr1a").name, at(tree, "lbr1a").name, at(tree, "qfa").name, at(tree, "sfa").name, at(tree, "final").name], [["up", 1], ["low", 1], ["quarter"], ["semi"], ["final"]]);
  assert.deepEqual(at(tree, "final").in, ["sfb", "sfa"]);
  apart(tree);
});

test("a finished cup keeps only its series: the lines are read off who won", () => {
  const tree = B.layout([m("a", 1, 4, 1, { side: "r4" }), m("b", 2, 3, 3, { side: "r4" }), m("c", 1, 3, 3, { side: "final", round: 1 })]);
  assert.deepEqual(at(tree, "c").in, ["a", "b"]);
  assert.equal(tree.cols, 2);
  const groups = B.stage({ groups: [{ name: "A", seeds: [1, 2, 3], matches: [m("x", 1, 2, 1, { side: "group" }), m("y", 2, 3, 2, { side: "group", round: 1 })] }] });
  assert.deepEqual(groups.groups[0].table.map((r) => [r.id, r.w, r.l]), [[1, 1, 0], [2, 1, 1], [3, 0, 1]]);
  assert.equal(groups.groups[0].rounds.length, 2);
  assert.equal(B.stage({ matches: [] }).kind, "swiss");
});

test("a circle in the data is no reason to hang", () => {
  assert.equal(B.layout([m("a", 1, 2, 1, { ra: w("b") }), m("b", 1, 3, 1, { ra: w("a") })]).matches.length, 2);
});

// ---------------------------------------------------------------- a small career with two seasons

const line = (id, name, goals) => ({ id, name, goals, assists: 1, saves: 2, shots: 4, points: 100 * goals + 50 });
const NAMES = { 1: "zen", 2: "Vatira", 3: "Atow.", 4: "Fairy Peak!", 5: "dralii", 6: "Kiileerrz", 7: "zen", 8: "Ikwy" };
const stats = { games: 12, wins: 3, losses: 1, goals: 9, assists: 4, saves: 5, shots: 20, mvps: 2 };
const person = (id, teamId, more = {}) => ({ id, name: NAMES[id], teamId, rating: 90 - id, age: 20, nation: "France", retired: false, season: { ...stats }, career: { ...stats }, ...more });
const game = (home, away, hg, ag) => ({ homeGoals: hg, awayGoals: ag, overtime: false, homeLines: home.map((id, i) => line(id, NAMES[id], i === 0 ? hg : 0)), awayLines: away.map((id, i) => line(id, NAMES[id], i === 0 ? ag : 0)) });
const ROSTER = { 0: [1, 2], 1: [3, 4], 2: [5, 6], 3: [7] };
function series(id, eventId, slotId, home, away, [hw, aw], date, more = {}) {
  const games = [...Array(hw).fill(0).map(() => game(ROSTER[home], ROSTER[away], 3, 1)), ...Array(aw).fill(0).map(() => game(ROSTER[home], ROSTER[away], 0, 2))];
  return { id, eventId, slotId, stage: "semi", round: 0, homeId: home, awayId: away, date, played: true, bestOf: 5, games, homeWins: hw, awayWins: aw, mvpId: ROSTER[hw > aw ? home : away][0], ...more };
}
function event(id, name, kind, start, more = {}) {
  const slots = [
    { id: `E${id}P-sfa`, stage: "semi", bestOf: 5, a: { seed: 0 }, b: { seed: 3 }, teamA: 0, teamB: 3, winner: 0, fixtureId: id * 10 + 1 },
    { id: `E${id}P-sfb`, stage: "semi", bestOf: 5, a: { seed: 1 }, b: { seed: 2 }, teamA: 1, teamB: 2, winner: 1, fixtureId: id * 10 + 2 },
    { id: `E${id}P-final`, stage: "final", bestOf: 7, a: w(`E${id}P-sfa`), b: w(`E${id}P-sfb`), teamA: 0, teamB: 1, winner: 0, fixtureId: id * 10 + 3 },
  ];
  return { id, name, kind, startDate: start, endDate: start, international: kind === "worlds", stage: "done", field: [0, 1, 2, 3], slots, groups: [], championId: 0, mvpId: 1, standings: [0, 1, 2, 3].map((teamId, i) => ({ teamId, placement: i + 1, points: 10 - i, prize: [30000, 15000, 6000, 6000][i] })), ...more };
}
const fixturesOf = (id, date) => [series(id * 10 + 1, id, `E${id}P-sfa`, 0, 3, [3, 1], date), series(id * 10 + 2, id, `E${id}P-sfb`, 1, 2, [3, 2], date), series(id * 10 + 3, id, `E${id}P-final`, 0, 1, [4, 1], date, { stage: "final" })];
function career() {
  const teams = [["Team Vitality", "eu"], ["Karmine Corp", "eu"], ["Team Falcons", "mena"], ["Two Zens", "eu"]].map(([name, region], id) => ({ id, name, abbrev: name.slice(0, 3).toUpperCase(), region, logo: null, colors: ["#fae100"], playerIds: ROSTER[id], lineup: ROSTER[id], manager: id === 0 ? { id: 1, name: "Eversax", since: "2026-10-01", style: "form" } : null }));
  const players = [person(1, 0), person(2, 0), person(3, 1), person(4, 1), person(5, 2), person(6, 2), person(7, 3), person(8, -1, { isUser: true })];
  const state = { mode: "player", season: 1, startDate: "2026-10-01", currentDate: "2026-10-01", userTeamId: 0, userPlayerId: 8, userRegion: "eu", regions: [{ id: "eu", name: "Europe" }, { id: "mena", name: "MENA" }], teams, players, fixtures: [], events: [], regionEvents: {}, ranking: {}, seasonHistory: [], news: [] };
  const data = H.defaults();
  H.sync(state, data);
  const past = { ...structuredClone(state), endDate: "2027-09-20", events: [event(100, "Open 1", "open", "2026-11-14"), event(101, "World Championship", "worlds", "2027-09-18")], fixtures: [...fixturesOf(100, "2026-11-14"), ...fixturesOf(101, "2027-09-18")], ranking: { 0: 40, 1: 30 } };
  state.seasonHistory.push(past);
  state.season = 2;
  state.currentDate = "2027-11-20";
  H.sync(state, data);
  // Fairy Peak! moves to Falcons for money
  const p = players[3];
  const was = H.clubNow(p);
  p.teamId = 2;
  teams[1].playerIds = [3];
  teams[2].playerIds = [5, 6, 4];
  H.transfer(state, data, p, was, teams[2], 250000);
  state.events = [event(200, "Open 1", "open", "2027-11-13"), { id: 201, name: "Open 2", kind: "open", startDate: "2028-01-15", endDate: "2028-01-17", stage: "pending", slots: [], standings: [], field: [] }, { id: 202, name: "Open 3", kind: "open", startDate: "2028-01-29", endDate: "2028-01-31", stage: "pending", slots: [], standings: [], field: [] }];
  state.ranking = { 0: 10, 1: 9 };
  state.fixtures = [...fixturesOf(200, "2027-11-13"), { id: 2100, eventId: 201, homeId: 2, awayId: 0, date: "2028-01-15", played: false, bestOf: 5, games: [] },
    // a cup whose sides are pairs from two clubs, kept as series only
    series(900, null, "T7P-final", 0, 1, [3, 0], "2027-10-30", { eventId: undefined, stage: "final", rlcEvent: { owner: "tournaments", event: "T7", name: "Mixed Duos", teamSize: 2, mixed: "draft", sides: { 0: "zen & Atow.", 1: "Vatira & dralii" } } })];
  return { state, data };
}
function wikiOf(x = career(), more = {}) {
  const cups = [{ id: "T7", name: "Mixed Duos", season: 2, status: "done", startDate: "2027-10-30", endDate: "2027-10-30", circuit: { tier: "special", short: "Mixed Duos" }, teamSize: 2, result: { placings: [] } }];
  return S.wiki({ state: x.state, data: x.data, season: (n) => archive.season(x.state, n, { list: [], archive: cups }), awards: [{ s: 1, y: 2027, c: "rookie", p: 1, n: "zen", t: 0, name: "Rookie of the Year" }], ...more });
}

test("a player's page: who he is, where he was, every result with its prize, the series with his own numbers", () => {
  const d = wikiOf().page("player/fairy-peak");
  assert.equal(d.title, "Fairy Peak!");
  assert.equal(d.club, 2);
  assert.deepEqual(d.way.map((x) => [x.t, x.from, x.to]), [[2, "2027-11-20", null], [1, null, "2027-11-20"]]);
  assert.deepEqual(d.results.map((r) => [r.ev.to, r.p, r.$]), [["event/season-2/eu/open-1", 2, 15000], ["event/season-1/world-championship", 2, 15000], ["event/season-1/eu/open-1", 2, 15000]]);
  assert.equal(d.earned, 15000); // three times 15000 for a team of three
  assert.equal(d.last.length, 7, "every series he played, mixed cups too");
  assert.equal(d.mates[0].p, 3);
  assert.equal(d.who[3].to, "player/atow");
  const first = d.last.find((x) => x.ev && x.ev.to === "event/season-1/world-championship" && x.b === 2);
  assert.deepEqual(first.s, [3, 2]);
  assert.equal(first.me.games, 5);
});

test("two people with one name have two addresses, and the better known one keeps the plain one", () => {
  const x = wikiOf();
  assert.equal(x.page("player/zen").id, 1);
  assert.equal(x.page("player/zen-7").id, 7);
  assert.equal(x.page("player/~7").path, "player/zen-7", "by his number the page knows its address");
  assert.equal(x.page("player/nobody"), null);
  assert.equal(x.page("nonsense/at/all"), null);
});

test("a club's page: who plays since when, who left and where he is, its opponents", () => {
  const d = wikiOf().page("team/karmine-corp");
  assert.deepEqual(d.roster.map((r) => r.p), [3]);
  assert.deepEqual(d.former.map((r) => [r.p, r.to, r.now, r.fee]), [[4, "2027-11-20", 2, 250000]]);
  assert.equal(d.results.length, 3);
  const top = d.foes[0];
  assert.equal(top.g, 3);
  assert.equal(wikiOf().page("team/team-vitality").next[0].b, 2, "the next series, the other side second");
});

test("an event's page: the bracket with its series, who really played, who won it before", () => {
  const d = wikiOf().page("event/season-2/eu/open-1");
  assert.equal(d.champion, 0);
  assert.equal(d.prize, 57000);
  const final = d.stages[0].tree.m.find((x) => x.nm[0] === "final");
  assert.deepEqual([final.a, final.b, final.s, final.w, final.to], [0, 1, [4, 1], 0, "match/season-2/2003"]);
  assert.deepEqual(d.teams[0], { t: 0, who: [1, 2] });
  assert.deepEqual(d.winners.map((x) => x.to), ["event/season-1/eu/open-1"]);
  assert.equal(d.best[0].avg > 0, true);
  const soon = wikiOf().page("event/season-2/eu/open-3");
  assert.equal(soon.stage, "pending");
  assert.deepEqual(soon.stages, []);
  assert.equal(wikiOf().page("event/~g200/2").path, "event/season-2/eu/open-1", "from a page that only knows its number");
});

test("a mixed cup: its sides are pairs with names of their own, and who won its final won it", () => {
  const d = wikiOf().page("event/season-2/mixed-duos");
  assert.equal(d.clubs[d.champion].n, "zen & Atow.");
  assert.equal(d.clubs[d.champion].to, undefined, "a pair is no club");
});

test("a series' page: every game with everybody's numbers, and how often they met", () => {
  const d = wikiOf().page("match/season-2/2003");
  assert.deepEqual(d.s, [4, 1]);
  assert.equal(d.games.length, 5);
  assert.equal(d.total[0][0].g, 12);
  assert.deepEqual(d.record, [3, 0]);
  assert.equal(wikiOf().page("match/season-2/2100"), null, "nothing to see before it is played");
});

test("every link of every page leads to a page", () => {
  const x = wikiOf();
  const seen = new Set([""]);
  const queue = ["", "events", "events/season-1", "rankings", "rankings/season-1", "transfers", "seasons", "season/season-1", "season/season-2", ...x.index().rows.map((r) => r[2])];
  const walk = (o) => {
    if (!o || typeof o !== "object") return;
    for (const k of ["to", "link", "was"]) if (typeof o[k] === "string" && o[k].includes("/")) queue.push(o[k]);
    Object.values(o).forEach(walk);
  };
  while (queue.length) {
    const p = queue.shift();
    if (seen.has(p) && p) continue;
    seen.add(p);
    const d = x.page(p);
    assert.ok(d, `no page at ${p}`);
    assert.equal(d.path, p);
    const all = JSON.stringify(d);
    assert.ok(!/undefined|NaN/.test(all), p);
    for (const c of Object.values(d.clubs)) assert.notEqual(c.n, "?", `a club without a name on ${p}`);
    walk(d);
  }
  assert.ok(seen.size > 30);
});

test("the day after: a page is right as soon as the series is played", () => {
  const x = career();
  const before = wikiOf(x).page("team/team-falcons").last.length;
  Object.assign(x.state.fixtures.find((f) => f.id === 2100), series(2100, 201, "E201A-1", 2, 0, [0, 3], "2028-01-15"));
  x.state.currentDate = "2028-01-15";
  const d = wikiOf(x).page("team/team-falcons");
  assert.equal(d.last.length, before + 1);
  assert.equal(d.last[0].ev.to, "event/season-2/eu/open-2");
});

test("the real RLCS before the career: who somebody was, and a page for those who are not in it", () => {
  const records = require("../core/plugins/historical/records");
  const x = career();
  Object.assign(x.state.players[0], { real: true, name: "zen" });
  x.state.players[6].name = "someone";
  const wiki = wikiOf(x, { records });
  const zen = wiki.page("player/zen");
  assert.equal(zen.way[zen.way.length - 1].from, "2022", "his years before: in today's club since then, one line with the career's");
  assert.ok(zen.won.some((t) => t.kind === "worlds" && t.label === "2022/23"));
  assert.equal(zen.real, true);
  const old = wiki.page("rlcs/season-4");
  assert.equal(old.big[0].team, "Gale Force eSports");
  const who = old.big[0].who.find((p) => p.n === "Turbopolsa");
  assert.equal(wiki.page(who.to).title, "Turbopolsa");
  assert.equal(wiki.page(old.big[0].to).past, true);
  // what the career has not reached is not told
  const early = career();
  Object.assign(early.state, { historical: { on: true }, currentDate: "2018-12-01", startDate: "2018-09-01" });
  assert.ok(!wikiOf(early, { records }).page("seasons").old.some((s) => s.label === "Season 7"));
});

// ---------------------------------------------------------------- the browser and the window

test("the address line: every page has one, and it can be typed", () => {
  for (const page of ["", "player/zen", "team/karmine-corp", "event/season-2/eu/open-1"]) {
    const url = A.urlOf({ tab: "wiki", page });
    assert.equal(url, "wiki.boost/" + page);
    assert.deepEqual(A.parse(url, "y"), { tab: "wiki", page });
  }
  assert.deepEqual(A.parse("karmine corp", "wiki"), { tab: "wiki", find: "karmine corp" });
});

test("every kind of page is drawn, and its names are buttons with an address", async () => {
  const x = career();
  const wiki = wikiOf(x);
  const styles = [];
  global.RLC = { shell: { addStyle: (c) => styles.push(c), overlays: { addStyle: (c) => styles.push(c) } } };
  const calls = [];
  const win = loadWindow(path.join(__dirname, "..", "core", "plugins", "profiles"), { language: "en", snapshot: null, game: { snapshot: () => ({ career: x.state, regions: x.state.regions }) }, invoke: (name, q) => { calls.push(name); return name === "wikiPage" ? wiki.page(q.path) : name === "wikiIndex" ? wiki.index() : null; } });
  try {
    const site = global.RLC.profiles && global.RLC.profiles.site;
    assert.ok(site, "the site is there for the browser");
    const body = win.document ? win.document.createElement("div") : global.document.createElement("div");
    const went = [];
    const put = [];
    const place = site.mount(body, { go: (p) => went.push(p), put: (p) => put.push(p) });
    for (const [p, say] of [["", /Latest results/], ["player/fairy-peak", /Fairy Peak!/], ["team/karmine-corp", /Former players/], ["event/season-2/eu/open-1", /Playoffs/], ["event/season-2/eu/open-3", /Not drawn yet/], ["match/season-2/2003", /Whole series/], ["teams", /Points/], ["events/season-1", /World Championship/], ["transfers", /\$?250/], ["seasons", /This career/], ["season/season-1", /Rookie of the Year/], ["coach/eversax", /Roster/], ["nobody/here", /no such page/]]) {
      await place.show(p);
      assert.match(text(body), say, p);
      assert.ok(!/undefined|NaN|\[object/.test(text(body)), p);
    }
    await place.show("player/~4");
    assert.equal(put.pop(), "player/fairy-peak", "the address line says the readable one");
    const link = body.all().find((e) => e.tagName === "BUTTON" && /Team Falcons/.test(text(e)));
    link.click();
    assert.equal(went.pop(), "team/team-falcons");
    assert.equal(site.pathOf({ team: 4 }), "team/~4");
    assert.equal(site.keyOf({ id: 1003 }), "g1003");
    assert.equal(site.keyOf({ rlcEvent: { owner: "tournaments", id: "T7" } }), "tT7");
    assert.ok(styles.every((c) => !/prefers-reduced-motion|animation/.test(c)), "nothing of it hangs on an animation");
  } finally {
    delete global.RLC;
  }
});
