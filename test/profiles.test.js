"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { tempDir } = require("./fixtures/temp");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const H = require("../core/plugins/profiles/history");
const archive = require("../core/plugins/archives/lib");

// ---------------------------------------------------------------- a small career

const stats = (games = 0, goals = 0) => ({ games, wins: games, losses: 0, goals, assists: 1, saves: 2, shots: 9, mvps: 0 });
const person = (id, teamId, over = {}) => ({ id, name: `P${id}`, teamId, rating: 70 + id, age: 20, retired: false, season: stats(5, id), career: stats(), ...over });
const clubs = () => [0, 1, 2].map((id) => ({ id, name: `Club ${id}`, abbrev: `C${id}`, region: "eu", playerIds: [] }));
const event = (id, name, kind, end, places) => ({ id, name, kind, stage: "done", startDate: end, endDate: end, slots: [], standings: places.map((teamId, i) => ({ teamId, placement: i + 1, points: 10 - i, prize: 100 - i })) });

function career(over = {}) {
  return {
    mode: "manager",
    season: 1,
    startDate: "2025-10-01",
    currentDate: "2025-10-01",
    userTeamId: 0,
    userRegion: "eu",
    regions: [{ id: "eu", name: "Europe" }],
    teams: clubs(),
    players: [person(1, 0), person(2, 1), person(3, -1), person(4, 2)],
    fixtures: [],
    events: [],
    regionEvents: {},
    ranking: {},
    seasonHistory: [],
    news: [],
    ...over,
  };
}
const by = (state, id) => state.players.find((p) => p.id === id);
const club = (state, id) => state.teams.find((t) => t.id === id);
/** as the game does it: the player is moved, then we hear of it */
function move(state, data, id, to, fee) {
  const p = by(state, id);
  const was = H.clubNow(p);
  p.teamId = to == null ? -1 : to;
  return H.transfer(state, data, p, was, to == null ? null : club(state, to), fee);
}
/** the season ends: the game's archive, new numbers, everybody a point better */
function nextSeason(state, end, start) {
  state.seasonHistory.push(structuredClone({ season: state.season, startDate: state.startDate, endDate: end, userTeamId: state.userTeamId, regions: state.regions, teams: state.teams, players: state.players.map(({ rating, ...p }) => p), events: state.events, regionEvents: {}, ranking: state.ranking, fixtures: [] }));
  state.season++;
  state.currentDate = start;
  state.events = [];
  for (const p of state.players) Object.assign(p, { season: stats(), rating: p.rating + 1 });
}
const opts = (state) => ({ season: (n) => archive.season(state, n) });

// ---------------------------------------------------------------- the history

test("profiles: every season with its club, the overall it began with, and its numbers", () => {
  const state = career();
  const data = H.defaults();
  H.sync(state, data);
  by(state, 1).rating = 75; // better during the season: the start counts
  state.currentDate = "2026-01-10";
  H.sync(state, data);
  move(state, data, 1, 1, 250000);
  nextSeason(state, "2026-09-20", "2026-10-01");
  H.sync(state, data);

  const p = H.player(state, data, 1, opts(state));
  assert.deepEqual(p.seasons.map((s) => [s.season, s.ovr, s.clubs.map((c) => c.abbrev).join(">"), s.stats.goals, s.now]), [[2, 76, "C1", 0, true], [1, 71, "C0>C1", 1, false]]);
  assert.deepEqual(p.moves.map((m) => [m.date, m.fromName, m.toName, m.fee]), [["2026-01-10", "Club 0", "Club 1", 250000]]);
  assert.equal(p.late, false, "written down from the first day");
});

test("profiles: titles and places belong to the club a player had on that day", () => {
  const state = career();
  const data = H.defaults();
  H.sync(state, data);
  state.events.push(event(1, "Open 1", "open", "2025-11-20", [0, 1, 2]));
  state.currentDate = "2026-01-10";
  move(state, data, 1, 1, 1000);
  state.events.push(event(2, "Paris Major", "major", "2026-05-20", [2, 1, 0]), event(3, "Open 5", "open", "2026-04-01", [0, 2, 1]));
  state.currentDate = "2026-06-01";
  const p = H.player(state, data, 1, opts(state));
  assert.deepEqual(p.honours.map((x) => [x.name, x.club, x.label, x.title]), [["Paris Major", "Club 1", "2", false], ["Open 1", "Club 0", "1", true]], "the Open his old club won later is not his, a third place in an Open is no line");
  assert.deepEqual(p.titles, { all: 1, worlds: 0, major: 0, open: 1, other: 0 });

  const t = H.team(state, data, 0, opts(state));
  assert.equal(t.titles.open, 2);
  assert.deepEqual(t.results.map((x) => x.name), ["Paris Major", "Open 5", "Open 1"]);
  assert.deepEqual(t.moves.map((m) => [m.name, m.in, m.toName, m.fee]), [["P1", false, "Club 1", 1000]]);
});

test("profiles: a cup of one or two is the club's, not everybody's in it", () => {
  const state = career();
  const data = H.defaults();
  H.sync(state, data);
  const tour = (id, teamSize) => ({ id, name: `Cup ${id}`, season: 1, startDate: "2025-12-01", endDate: "2025-12-02", status: "done", teamSize, ai: true, result: { placings: [{ teamId: 0, place: 1 }, { teamId: 1, place: 2 }] } });
  state.currentDate = "2026-01-01";
  const o = { season: (n) => archive.season(state, n, { list: [], archive: [tour(1, 1), tour(2, 3)] }) };
  assert.deepEqual(H.player(state, data, 1, o).honours.map((x) => x.name), ["Cup 2"]);
  assert.equal(H.team(state, data, 0, o).titles.other, 2);
});

test("profiles: let go and signed on one day is one move; who is moved without a transfer is found the same day", () => {
  const state = career();
  const data = H.defaults();
  H.sync(state, data);
  state.currentDate = "2025-11-01";
  move(state, data, 1, null, 0);
  move(state, data, 3, 2, 0);
  move(state, data, 1, 2, 0);
  assert.deepEqual(data.moves.map((m) => m.slice(2)), [[3, -1, 2, 0], [1, 0, 2, 0]]);
  move(state, data, 1, 0, 0); // and back again
  by(state, 2).teamId = 0; // the editor
  by(state, 4).retired = true;
  state.currentDate = "2025-11-02";
  H.sync(state, data);
  H.sync(state, data);
  assert.deepEqual(data.moves.slice(3).map((m) => m.slice(2)), [[2, 1, 0, null], [4, 2, H.RETIRED, null]], "no fee is known, and once is enough");
});

test("profiles: a career that was running already tells what its seasons and news still know", () => {
  const state = career({ season: 1 });
  nextSeason(state, "2026-09-20", "2026-10-01"); // P1 at club 0
  by(state, 1).teamId = 1;
  nextSeason(state, "2027-09-20", "2027-10-01"); // at club 1
  state.currentDate = "2027-12-24";
  by(state, 1).teamId = 2;
  state.news = [{ category: "transfer", date: "2027-11-05", playerId: 1, teamId: 2, fromTeamId: 1, data: { kind: "signing", fee: 90000 } }];
  const data = H.defaults();
  H.sync(state, data);
  const p = H.player(state, data, 1, opts(state));
  assert.equal(p.late, true);
  assert.deepEqual(p.seasons.map((s) => [s.season, s.ovr, s.clubs.map((c) => c.abbrev).join(">")]), [[3, 73, "C1>C2"], [2, null, "C1"], [1, null, "C0"]], "no overall is made up");
  assert.deepEqual(p.moves.map((m) => [m.date, m.season, m.fromName, m.toName, m.fee]), [["2027-11-05", 3, "Club 1", "Club 2", 90000], [null, 2, "Club 0", "Club 1", null]]);
});

test("profiles: a club that is gone keeps its name, and forgotten people take no room", () => {
  const state = career();
  const data = H.defaults();
  H.sync(state, data);
  state.currentDate = "2025-11-01";
  move(state, data, 1, 2, 500);
  move(state, data, 1, 1, 700);
  state.teams = state.teams.filter((t) => t.id !== 2);
  assert.deepEqual(H.player(state, data, 1, opts(state)).moves.map((m) => m.fromName), ["Club 2", "Club 0"]);
  state.players = state.players.filter((p) => p.id !== 3);
  nextSeason(state, "2026-09-20", "2026-10-01");
  H.sync(state, data);
  assert.equal(data.at[3], undefined);
  assert.equal(data.ovr[1][3], undefined);
  assert.equal(H.player(state, data, 99, opts(state)), null);
});

test("profiles: a friend who comes into a career later sees its earlier seasons too", () => {
  const state = career({ ranking: { 0: 30, 1: 20, 2: 10 } });
  const data = H.defaults();
  H.sync(state, data);
  state.events.push(event(1, "Open 1", "open", "2025-11-20", [0, 1, 2]), event(2, "Paris Major", "major", "2026-05-20", [2, 0, 1]));
  state.currentDate = "2026-01-10";
  move(state, data, 1, 1, 90000);
  state.duels = { season: 1, sides: [], events: [] };
  nextSeason(state, "2026-09-20", "2026-10-01");
  H.sync(state, data);
  H.keepPast(state, data, opts(state).season);
  assert.deepEqual(Object.keys(data.past), ["1"]);
  // what goes to the friend: the world without the game's archive
  const theirs = structuredClone({ ...state, seasonHistory: [] });
  const shared = JSON.parse(JSON.stringify(data));
  for (const id of [1, 2, 4]) {
    const host = H.player(state, data, id, opts(state));
    const friend = H.player(theirs, shared, id, opts(theirs));
    for (const p of [host, friend]) for (const s of p.seasons) for (const k of ["wins", "losses", "shots"]) delete s.stats[k]; // (not shown)
    assert.deepEqual(friend, host, "player " + id);
  }
  for (const id of [0, 1, 2]) assert.deepEqual(H.team(theirs, shared, id, opts(theirs)), H.team(state, data, id, opts(state)), "club " + id);
  assert.ok(JSON.stringify(data.past).length < 700, "and it stays small");
});

test("profiles: every move of a season on one page, by kind, region, club and name (issue 98)", () => {
  const state = career({ regions: [{ id: "eu", name: "Europe" }, { id: "na", name: "North America" }] });
  club(state, 2).region = "na";
  by(state, 4).name = "Kaydóp";
  const data = H.defaults();
  H.sync(state, data);
  state.currentDate = "2025-11-01";
  move(state, data, 1, 1, 250000); // our club to club 1
  state.currentDate = "2025-11-03";
  move(state, data, 3, 2, 0); // signed without a club
  move(state, data, 4, null, 0); // let go
  state.currentDate = "2025-11-05";
  move(state, data, 2, 2, 40000);
  const show = (q) => H.moves(state, data, q).rows.map((m) => m.name);
  const all = H.moves(state, data);
  assert.deepEqual(all.rows.map((m) => [m.date, m.name, m.fromName, m.toName, m.fee]), [["2025-11-05", "P2", "Club 1", "Club 2", 40000], ["2025-11-03", "Kaydóp", "Club 2", null, 0], ["2025-11-03", "P3", null, "Club 2", 0], ["2025-11-01", "P1", "Club 0", "Club 1", 250000]]);
  assert.deepEqual([all.total, all.spent, all.season, all.seasons.map((s) => s.season)], [4, 290000, 1, [1]]);
  assert.deepEqual(show({ kind: "clubs" }), ["P2", "P1"]);
  assert.deepEqual(show({ kind: "signed" }), ["P3"]);
  assert.deepEqual(show({ kind: "left" }), ["Kaydóp"]);
  assert.deepEqual(show({ kind: "constructor" }), show({}), "an unknown kind is no filter");
  assert.deepEqual(show({ region: "na" }), ["P2", "Kaydóp", "P3"], "a move belongs to the regions of both clubs");
  assert.deepEqual(show({ mine: true }), ["P1"]);
  assert.deepEqual(show({ query: "kaydop" }), ["Kaydóp"]);
  assert.deepEqual(show({ query: "club 1" }), ["P2", "P1"]);
  by(state, 1).retired = true;
  state.currentDate = "2025-11-06";
  H.sync(state, data);
  assert.equal(H.moves(state, data).rows[0].to, H.RETIRED);
  state.historical = { version: 2 }; // there he only plays for nobody until he is back
  assert.deepEqual([H.moves(state, data).rows[0].to, H.player(state, data, 1, opts(state)).moves[0].to], [H.FREE, H.FREE]);
  delete state.historical;
  data.moves.pop();
  const short = H.moves(state, data, { limit: 1 });
  assert.deepEqual([short.rows.length, short.total], [1, 4]);
  assert.equal(all.rows.find((m) => m.name === "P1").mine, true);
  nextSeason(state, "2026-09-20", "2026-10-01");
  H.sync(state, data);
  assert.deepEqual(show({}), [], "a new season begins empty");
  const old = H.moves(state, data, { season: 1 }, { label: (n) => (n === 1 ? "2021/22" : null) });
  assert.deepEqual([old.total, old.seasons], [4, [{ season: 2, seasonLabel: null }, { season: 1, seasonLabel: "2021/22" }]]);
});

test("wiki: players, clubs and coaches are found by name, club and region (issue 83)", () => {
  const W = require("../core/plugins/profiles/wiki");
  const state = career({ userPlayerId: 1, ranking: { 1: 30, 0: 10 } });
  state.regions.push({ id: "na", name: "North America" });
  Object.assign(club(state, 0), { playerIds: [1], manager: { id: 1, name: "Hyrix", style: "youth", since: "2025-10-01" } });
  Object.assign(club(state, 2), { region: "na", manager: { id: 2, name: "Eversax", style: "form" } });
  state.teams.push({ id: 7, name: "France", national: true, playerIds: [] }, { id: 8, name: "P1 & P2", duelSide: true, playerIds: [] }, { id: 9, name: "Free side", rlcFreeAgent: true, playerIds: [] });
  Object.assign(by(state, 2), { name: "Kaydóp" });
  state.players.push(person(5, -1, { name: "Old Hand", retired: true }));
  const names = (q) => W.players(state, q).map((p) => p.name);
  assert.deepEqual(names({}), ["P4", "P3", "Kaydóp", "P1"], "the best first, nobody who has stopped");
  assert.deepEqual(names({ query: "kaydop" }), ["Kaydóp"]);
  assert.deepEqual(names({ query: "old" }), ["Old Hand"], "who has stopped is found by name");
  assert.deepEqual(names({ query: "club 2" }), ["P4"]);
  assert.deepEqual(names({ region: "na", homes: { 3: "na" } }), ["P4", "P3"], "without a club: where he lives");
  assert.deepEqual(W.players(state, { rating: (p) => (p.id === 1 ? 99 : 0) })[0], { id: 1, name: "P1", age: 20, nation: "", region: "eu", club: 0, clubName: "Club 0", retired: false, out: false, me: true, rating: 99 });
  // nobody to suggest to an org: who has stopped (in RLCS History he reads "free agent"), and a friend's own player
  assert.deepEqual(W.players({ ...state, historical: {} }, { query: "old" }).map((p) => [p.retired, p.out]), [[false, true]]);
  by(state, 4).rlcCoop = "friend";
  assert.deepEqual(W.players(state, { query: "p4" }).map((p) => p.out), [true]);
  assert.deepEqual(W.clubs(state).map((c) => [c.name, c.place, c.points, c.coach]), [["Club 1", 1, 30, null], ["Club 0", 2, 10, "Hyrix"], ["Club 2", null, 0, "Eversax"]], "no country, no pair, no team without a club");
  assert.deepEqual(W.clubs(state, { query: "hyr" }).map((c) => c.name), ["Club 0"]);
  assert.deepEqual(W.coaches(state).map((c) => [c.name, c.clubName, c.region]), [["Eversax", "Club 2", "na"], ["Hyrix", "Club 0", "eu"]]);
  assert.deepEqual(W.coaches(state, { region: "na" }).map((c) => c.name), ["Eversax"]);
  for (const odd of [null, {}, { players: [null], teams: [null] }]) assert.deepEqual([W.players(odd), W.clubs(odd), W.coaches(odd)], [[], [], []]);
});

// ---------------------------------------------------------------- in the hub

function scope(globals) {
  const sandbox = vm.createContext(globals);
  return (code, value) => {
    sandbox.__v = value;
    return vm.runInContext(code, sandbox);
  };
}

test("profiles: the game's own transfers are written down with their fee", async (t) => {
  const base = tempDir("rlc-pf-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const builtin = path.join(base, "builtin");
  for (const id of ["profiles", "archives"]) fs.cpSync(path.join(PLUGINS, id), path.join(builtin, id), { recursive: true });
  const state = career();
  const main = scope({ state, saveState() {}, snapshot: () => ({ career: state }) });
  const league = scope({
    completeTransfer(s, p, from, to, fee) {
      p.teamId = to ? to.id : -1;
      return fee;
    },
  });
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: builtin, source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main, league }, engine: { advance: () => ({}) }, logger: logger.child("game") }).attach();
  kernel.start();
  t.after(() => kernel.stop());
  assert.equal(kernel.plugins.get("profiles").status, "active", kernel.plugins.get("profiles").problems.join("; "));
  kernel.events.emit("game:career-loaded", { state, type: "manager" });
  state.currentDate = "2025-11-03";
  assert.equal(kernel.game.scopeGet("league", "completeTransfer")(state, by(state, 2), club(state, 1), club(state, 0), 120000), 120000, "the game gets its answer");
  const p = await kernel.invoke("profiles", "player", { id: 2 });
  assert.deepEqual(p.moves.map((m) => [m.date, m.fromName, m.toName, m.fee]), [["2025-11-03", "Club 1", "Club 0", 120000]]);
  const c = await kernel.invoke("profiles", "team", { id: 0 });
  assert.deepEqual(c.moves.map((m) => [m.name, m.in, m.here]), [["P2", true, true]]);
  assert.equal(await kernel.invoke("profiles", "player", { id: "x" }), null);
  const all = await kernel.invoke("profiles", "moves", { mine: true, season: "x", query: 5 });
  assert.equal(all.total, 0, "odd questions are no error");
  assert.deepEqual((await kernel.invoke("profiles", "moves", { mine: true })).rows.map((m) => [m.name, m.toName]), [["P2", "Club 0"]]);
});

// ---------------------------------------------------------------- the windows

/** run ui.js against a small window; answers(kind, id) is the main part */
async function windows(answer, { known = () => true, user = null } = {}) {
  const hooks = {};
  const marked = [];
  const snap = { career: { startDate: "2025-10-01", season: 1, currentDate: "2026-01-01", fixtures: [], players: [], userTeamId: 0, userPlayerId: user } };
  const fill = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m)) : s);
  const ctx = {
    t: (x, v) => fill(typeof x === "object" ? x.en : String(x), v),
    invoke: async (kind, q) => answer(kind, q.id),
    game: { has: () => true, get: (n) => (n === "S" ? snap : (id) => ({ ratingKnown: known(id) })) },
    ui: { money: (n) => "$" + n },
    hooks: { around: (id, fn) => (hooks[id] = fn) },
    log: { warn() {} },
    focus: { current: null, mark: (el) => marked.push(el), preferStart: () => () => {} },
  };
  const before = { RLC: global.RLC, document: global.document };
  global.RLC = {};
  const clicks = [];
  global.document = { querySelectorAll: () => [], addEventListener: (type, fn) => clicks.push(fn), removeEventListener() {} };
  require("../core/plugins/profiles/ui.js")(ctx);
  const api = global.RLC.profiles;
  return { api, clicks, marked, focus: ctx.focus, open: (hook, x) => hooks[hook](() => '<div class="modal-b"><div class="btnrow">x</div></div>', x), done: async () => (await new Promise((r) => setTimeout(r, 5)), Object.assign(global, before)) };
}
const seasonRow = { season: 1, seasonLabel: null, now: true, ovr: 84, clubs: [{ id: 0, name: "A<b>", abbrev: "A" }], stats: stats(3, 4) };
const none = { all: 0, worlds: 0, major: 0, open: 0, other: 0 };

test("profiles: the player window shows the history, but no overall you have not scouted", async () => {
  const data = { id: 7, since: "2025-10-01", late: false, seasons: [seasonRow], moves: [{ date: "2025-12-01", season: 1, from: -1, fromName: null, to: 0, toName: "A<b>", fee: 0 }], honours: [], titles: none };
  for (const known of [true, false]) {
    const w = await windows(() => data, { known: () => known });
    try {
      const first = w.open("hub:playerModalHtml", { id: 7 });
      assert.match(first, /data-pf="player7" hidden><\/div><div class="btnrow"/, "its place is kept until the answer is there");
      await w.api.get("player", 7);
      const html = w.open("hub:playerModalHtml", { id: 7 });
      assert.match(html, known ? /<td>84<\/td>/ : /<td>\?<\/td>/);
      if (!known) assert.doesNotMatch(html, /84/);
      assert.match(html, /A&lt;b&gt;/);
      assert.doesNotMatch(html, /A<b>|undefined|NaN|\[object/);
      assert.match(html, /Free agent/);
      assert.match(html, /data-action="club-detail" data-team="0"/);
    } finally {
      await w.done();
    }
  }
  const own = await windows(() => data, { known: () => false, user: 7 });
  try {
    assert.equal(own.api.ovrText(seasonRow, 7), "84", "your own is no secret");
  } finally {
    await own.done();
  }
});

test("profiles: the club window has titles, seasons and who came and went; national teams stay as they are", async () => {
  const data = { id: 0, since: "2025-12-24", late: true, titles: { ...none, all: 1, major: 1 }, seasons: [{ season: 1, seasonLabel: "2021/22", now: true, world: 3, region: 1, points: 40, titles: 1 }], results: [{ season: 1, seasonLabel: "2021/22", name: "Paris Major", place: 1, label: "1", title: true, who: null }], moves: [{ date: "2025-12-30", season: 1, pid: 9, name: "zen", here: true, in: true, from: 1, fromName: "KC", to: 0, toName: "A", fee: 575000 }] };
  const w = await windows(() => data);
  try {
    await w.api.get("team", 0);
    const html = w.open("hub:clubModalHtml", { id: 0 });
    for (const x of ["Paris Major", "2021/22", "#3", "zen", "KC", "$575000", "New arrival", 'data-action="player-detail" data-pid="9"', "24 Dec 2025"]) assert.ok(html.includes(x), x);
    assert.doesNotMatch(html, /undefined|NaN/);
    assert.doesNotMatch(w.open("hub:clubModalHtml", { id: 5, national: true }), /data-pf/);
  } finally {
    await w.done();
  }
});

test("profiles: the page of a club that ended says when, and who bought its team", async () => {
  const state = career();
  const data = H.defaults();
  H.sync(state, data);
  const [a, b] = state.teams;
  assert.equal(H.team(state, data, a.id, opts(state)).ended, null);
  a.rlcClosed = { on: "2027-09-21", region: "eu", by: b.id };
  assert.deepEqual(H.team(state, data, a.id, opts(state)).ended, { on: "2027-09-21", by: b.name });
  a.rlcClosed = { on: "2027-09-21", region: "eu" };
  assert.deepEqual(H.team(state, data, a.id, opts(state)).ended, { on: "2027-09-21", by: null });
  const none2 = { id: 0, since: "2025-12-24", late: false, titles: none, seasons: [], results: [], moves: [] };
  for (const [ended, text] of [[{ on: "2027-09-21", by: "Nordlicht <Neun>" }, /Nordlicht &lt;Neun&gt; bought the team on 21 Sept? 2027/], [{ on: "2027-09-21", by: null }, /This club closed on 21 Sept? 2027/]]) {
    const w = await windows(() => ({ ...none2, ended }));
    try {
      await w.api.get("team", 0);
      assert.match(w.open("hub:clubModalHtml", { id: 0 }), text);
    } finally {
      await w.done();
    }
  }
});

test("profiles: a long list is short first, and one press shows all of it", async () => {
  const results = Array.from({ length: 30 }, (_, i) => ({ season: 1, seasonLabel: null, name: `Cup no. ${i}`, place: 1, label: "1", title: true, who: null }));
  const data = { id: 0, since: "2025-10-01", late: false, titles: { ...none, all: 30, other: 30 }, seasons: [], results, moves: [] };
  const w = await windows(() => data);
  try {
    await w.api.get("team", 0);
    const html = w.open("hub:clubModalHtml", { id: 0 });
    assert.equal(html.match(/Cup no\. /g).length, 12);
    assert.match(html, /<button[^>]* data-pf-more[^>]*>Show all \(30\)</);
    const place = { dataset: { pf: "team0" }, innerHTML: "" };
    const button = { closest: (q) => (q === "[data-pf-more]" ? button : q === "[data-pf]" ? place : null) };
    const press = () => w.clicks[0]({ target: button, preventDefault() {}, stopPropagation() {} });
    press(); // with the mouse: nothing is selected, nothing gets selected
    assert.equal(place.innerHTML.match(/Cup no\. /g).length, 30);
    assert.doesNotMatch(place.innerHTML, /data-pf-more/);
    assert.deepEqual(w.marked, []);
    // with keys or a controller the selection goes to the window's own button, so the list stays where it is
    const close = {};
    place.contains = (x) => x === button;
    place.parentElement = { querySelector: (q) => (q.startsWith(":scope > .btnrow") ? close : null) };
    w.focus.current = button;
    press();
    assert.deepEqual(w.marked, [close]);
  } finally {
    await w.done();
  }
});

test("profiles: a window longer than the screen scrolls between its head and its buttons (issue 85)", () => {
  const css = fs.readFileSync(path.join(PLUGINS, "profiles", "ui.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = (sel) => {
    const at = css.indexOf(sel + " {");
    assert.ok(at >= 0, sel);
    return css.slice(at, css.indexOf("}", at));
  };
  const box = rule("#modal-root .modal:has(> .modal-b)");
  assert.match(box, /display: flex; flex-direction: column/);
  assert.match(box, /max-height: calc\(100vh - \d+px\)/, "never higher than the screen");
  assert.match(rule("#modal-root .modal > .modal-h"), /flex: none/);
  const body = rule("#modal-root .modal > .modal-b");
  assert.match(body, /min-height: 0/, "or it would not get smaller than its text");
  assert.match(body, /overflow: hidden auto/);
  assert.match(rule("#modal-root .modal > .modal-b > .btnrow:last-child"), /position: sticky/, "the button to close it is always there");
});

test("moves and wiki: the window's pages show what there is, open the game's profiles, and go on with a new season", async () => {
  const { install, byKey, text } = require("../sdk/testing/fake-dom");
  const { createKit } = require("../core/renderer/kit");
  const { icon } = require("../core/renderer/icons");
  const { h, clear, keepFocus } = require("../core/renderer/dom");
  const dom = install();
  const before = global.RLC;
  global.RLC = {};
  try {
    const state = career({ userPlayerId: 1 });
    Object.assign(club(state, 0), { manager: { id: 1, name: "Hyrix", style: "youth", since: "2025-10-01" } });
    const data = H.defaults();
    H.sync(state, data);
    state.currentDate = "2025-11-01";
    move(state, data, 2, 2, 40000);
    const tabs = {};
    const pressed = [];
    const t = (x, v) => String(x == null ? "" : typeof x === "string" ? x : x.en).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
    const ui = { money: (n) => "$" + n, number: String, addStyle() {}, addTab: (d) => (tabs[d.id] = d), refresh() {} };
    ui.kit = createKit({ t, h, icon, log: { error: (e) => assert.fail(e) } });
    const snap = { career: state, regions: state.regions, homes: {} };
    const ctx = { t, ui, icon, dom: { h, clear, keepFocus }, log: { warn: (...a) => assert.fail(a.join(" ")) }, events: { on() {} }, hooks: { around() {} }, invoke: async (a, q) => (a === "moves" ? H.moves(state, data, q) : null), game: { has: () => true, get: (n) => (n === "viewOf" ? (id) => ({ ratingKnown: id !== 4 }) : undefined), snapshot: () => snap } };
    global.document.addEventListener ||= () => {};
    global.document.addEventListener("click", (e) => e.target.dataset && e.target.dataset.action && pressed.push({ ...e.target.dataset }));
    require("../core/plugins/profiles/ui.js")(ctx);
    require("../core/plugins/profiles/pages.js")(ctx);
    const open = async (id) => {
      const el = global.document.createElement("div");
      global.document.body.append(el);
      tabs[id].render(el, null);
      await new Promise((r) => setTimeout(r, 10));
      return el;
    };
    let el = await open("profiles.moves");
    for (const x of ["1 Nov 2025", "P2", "Club 1", "Club 2", "$40000"]) assert.ok(text(el).includes(x), x + " in " + text(el));
    assert.doesNotMatch(text(el), /undefined|NaN|\[object|\{\w+\}/);
    nextSeason(state, "2026-09-20", "2026-10-01");
    H.sync(state, data);
    el = await open("profiles.moves");
    assert.match(text(el), /Nobody has changed clubs this season yet/, "the new season, not the one that was on the page");
    el = await open("profiles.wiki");
    assert.match(text(el), /P1.*P2|P2.*P1/);
    assert.match(text(el), /P4[^P]*\?/, "nobody has scouted him");
    byKey(el, "pw/w/part/coaches")[0].click();
    await new Promise((r) => setTimeout(r, 10));
    assert.match(text(el), /Hyrix.*Club 0.*Gives young players a chance/);
  } finally {
    global.RLC = before;
    dom.restore();
  }
});

test("profiles: friends in one career share what was written down", () => {
  const { worldOf } = require("../core/plugins/together/world");
  const state = career({ rlcCore: { plugins: { profiles: { v: 1, data: { since: "2025-10-01" } }, ranked: { v: 1, data: {} } } } });
  const world = worldOf(state);
  assert.ok(world.boost.profiles);
  assert.equal(world.boost.ranked, undefined);
});
