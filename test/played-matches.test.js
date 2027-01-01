"use strict";

/**
 * What counts as really played: one rule for the Boost Pass and the drops (core/plugins/drops/played.js), and the plugins
 * that say so for their own matches. The pass and the drops run alone on a made-up career; Road to Pro runs in the real
 * Kernel (test/fixtures/road-lab.js). Nothing here opens Rocket League.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const P = require("../core/plugins/drops/played");
const M = require("../core/plugins/boost-pass/model");
const { loadMain } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");
const Lab = require("./fixtures/road-lab");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const wait = (ms = 20) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ the rule

test("the rule: what a fixture is, who follows it, and what never counts", () => {
  const kinds = { rlcSixMans: "six", rlcTrial: "trial", rlcShow: "show", rlcOpsScrim: "scrim", rlcFestival: "festival", rlcChallenge: "challenge", rlcRoadCup: "cup", rlcTourney: "tourney" };
  for (const [mark, kind] of Object.entries(kinds)) assert.equal(P.kindOf({ kickoff: true, [mark]: { id: 1 } }), kind);
  assert.equal(P.kindOf({ kickoff: true, rlcRanked: { mode: 2 } }), "ranked");
  assert.equal(P.kindOf({ kickoff: true, rlcRanked: { scrim: 4 } }), "scrim");
  assert.equal(P.kindOf({ homeId: 1, awayId: 2 }), "career");
  assert.equal(P.kindOf({ rlcEvent: { owner: "tournaments" } }), "career");
  assert.equal(P.kindOf({ kickoff: true }), null, "Kick Off");
  assert.equal(P.kindOf({ spectating: true }), null, "watched");
  assert.deepEqual([{}, { kickoff: true, rlcRoadCup: {} }, { kickoff: true, rlcSixMans: {} }, { kickoff: true }].map(P.followed), [true, true, false, false]);
  const me = { userTeamId: 10, userPlayerId: 1 };
  const f = (o) => ({ id: 5, kickoff: true, rlcSixMans: {}, homeId: 30, awayId: 10, lineups: { 30: [1, 2], 10: [3, 4] }, bestOf: 5, homeWins: 3, awayWins: 0, games: [{}, {}, {}], played: true, ...o });
  const r = P.read({ fixture: f() }, me);
  assert.deepEqual([r.team, r.won, r.sweep, r.real, r.as], [30, true, true, true, "series"], "the line-up says where the user is, not the club that stands in");
  assert.equal(P.read({ fixture: f({ games: [{}, { simulated: true }, { simulated: true }] }) }, me).real, false);
  assert.equal(P.read({ fixture: f({ rlcSixMans: null, rlcRanked: { mode: 2 } }) }, me), null, "ranked has an event of its own");
});

test("every match that is no fixture of the career is said by its own plugin", () => {
  const where = { rlcSixMans: "road-to-pro/main.js", rlcTrial: "road-to-pro/main.js", rlcRoadCup: "road-to-pro/main.js", rlcShow: "rivals/main.js", rlcOpsScrim: "pro-circuit-ops/main.js", rlcFestival: "legacy-pro-arc/main.js", rlcChallenge: "creator-challenges/main.js", rlcRanked: "ranked/main.js", rlcTourney: "ranked-tournaments/main.js" };
  assert.deepEqual(Object.keys(where).sort(), Object.keys(P.MARKS).sort());
  for (const file of ["ranked/extra-play.js", "ranked/boost.js"]) assert.match(fs.readFileSync(path.join(PLUGINS, file), "utf8"), /how === "rl"\) ctx\.events\.emit\("match:played"/, file);
  for (const [mark, file] of Object.entries(where)) assert.match(fs.readFileSync(path.join(PLUGINS, file), "utf8"), mark === "rlcTourney" ? /real: b\.real/ : /emit\("match:played"/, mark);
});

// ------------------------------------------------------------------ the two that listen

let ids = 100;
/** a match the user played for real, home; o: its mark and how it went */
const match = (/** @type {any} */ o = {}) => {
  const [us, them] = o.score || [2, 1];
  return { id: ids++, homeId: 1, awayId: 2, bestOf: 2 * Math.max(us, them) - 1, homeWins: us, awayWins: them, games: Array.from({ length: us + them }, () => ({ simulated: !!o.simulated })), played: true, kickoff: true, ...o.mark };
};
function pass(o = {}) {
  const main = loadMain(path.join(PLUGINS, "boost-pass"), o);
  main.ctx.filesDir = tempDir("played-pass-");
  main.services.set("ranked", {});
  const state = main.newCareer({ economy: "real", startDate: "2026-01-01", season: 1, fixtures: [], events: [] });
  main.settings.set("pace", "normal", state);
  const xp = () => state.rlcCore.plugins["boost-pass"]?.data.cur?.xp || 0;
  /** the XP of one thing, missions left out */
  const of = (/** @type {() => void} */ f) => {
    main.pushed.length = 0;
    f();
    return main.pushed.filter((x) => x.name === "gain").reduce((n, x) => n + x.data.parts.filter((p) => !["streak", "wind", "first"].includes(p.why)).reduce((a, p) => a + p.n, 0), 0);
  };
  return { main, state, xp, of, cur: () => state.rlcCore.plugins["boost-pass"].data.cur, said: (fixture) => main.emit("match:played", { state, fixture }) };
}

test("the pass knows every match that is really played, once each", () => {
  const two = M.XP.ranked * 2 + M.XP.rankedWin * 2;
  for (const [mark, xp] of /** @type {[any, number][]} */ ([
    [{ rlcSixMans: { id: "a" } }, two], [{ rlcTrial: { id: 1 } }, two], [{ rlcShow: { cid: 1 } }, two], [{ rlcOpsScrim: { id: 1 } }, two], [{ rlcRanked: { scrim: 1 } }, two],
    [{ rlcFestival: { id: "x" } }, 100], [{ rlcChallenge: { offer: 1 } }, 100],
    [{ rlcRoadCup: { eventId: "e" } }, two], [{ kickoff: false }, M.XP.series + M.XP.seriesWin],
  ])) {
    const p = pass(), f = match({ mark });
    assert.equal(p.of(() => p.said(f)), xp, JSON.stringify(mark));
    assert.equal(p.of(() => p.said(f)), 0, "twice said, once counted");
    assert.equal(p.of(() => p.said(match({ mark, simulated: true }))), 0, "simulated");
  }
  const p = pass();
  assert.equal(p.of(() => p.said(match())), 0, "Kick Off");
  assert.equal(p.of(() => p.main.emit("match:played", { state: p.state, kind: "extra", won: true })), 100);
  assert.equal(p.of(() => p.main.emit("match:played", { state: p.state, kind: "boost", won: true, mode: 2 })), 100);
});

test("a cup on the Road counts once, seen from its start or said by its plugin, and its title once", () => {
  const p = pass(), f = { ...match({ mark: { rlcRoadCup: { eventId: "e" } } }), stage: "final" };
  p.state.fixtures.push({ ...f, played: false, homeWins: 0, awayWins: 0, games: [] });
  p.main.emit("game:match-starting", { state: p.state, args: [f.id, false] });
  const live = p.state.fixtures[0];
  const xp = p.of(() => {
    Object.assign(live, f);
    p.said(live);
    p.main.emit("road-to-pro:cup", { state: p.state, id: "e", place: 1, small: false });
    p.state.fixtures = [];
    p.main.emit("game:match-finished", { state: p.state, ok: true });
  });
  assert.equal(xp, M.XP.ranked * 2 + M.XP.rankedWin * 2 + M.XP.title);
});

test("everything outside the calendar shares ranked's limit of a day, the calendar itself does not", () => {
  const p = pass();
  for (let i = 0; i < 4; i++) p.main.emit("ranked:game", { how: "rl", won: false, mode: 2 });
  // (a series is two matches there)
  for (let i = 0; i < 2; i++) assert.equal(p.of(() => p.said(match({ mark: { rlcSixMans: { id: i } }, score: [0, 2] }))), M.XP.ranked * 2);
  assert.equal(p.of(() => p.main.emit("ranked:game", { how: "rl", won: false, mode: 2 })), Math.round(M.XP.ranked / 3));
  assert.equal(p.of(() => p.said(match({ mark: { rlcRoadCup: { eventId: "e" } }, score: [0, 2] }))), Math.round((M.XP.ranked * 2) / 3));
  assert.equal(p.of(() => p.said(match({ mark: { kickoff: false }, score: [0, 2] }))), M.XP.series);
  p.state.currentDate = "2030-01-01";
  assert.equal(p.of(() => p.said(match({ mark: { rlcSixMans: { id: 9 } }, score: [0, 2] }))), M.XP.ranked * 2, "a new day");
});

test("a ranked tournament counts game by game like ranked, what was simulated of it and old events not at all", () => {
  const p = pass();
  const over = (more) => p.main.emit("ranked-tournament:over", { state: p.state, family: "gold", finish: "TOP 4", forfeited: false, ...more });
  assert.equal(p.of(() => over({})), 0);
  assert.equal(p.of(() => over({ real: [] })), 0);
  assert.equal(p.of(() => over({ real: [true, true, false], mode: 2 })), 3 * M.XP.ranked + 2 * M.XP.rankedWin);
  assert.equal(p.cur().streak, 0, "the last one was lost");
  assert.equal(p.cur().day.ranked, 3);
  assert.equal(p.cur().goals.find((m) => m.id === "s-ranked").n, 2);
});

test("the missions: a 6Mans is a series, so somebody without a club can do them", () => {
  const p = pass();
  p.said(match({ mark: { rlcSixMans: { id: 1 } }, score: [3, 0] }));
  assert.equal(p.cur().goals.find((m) => m.id === "s-series").n, 1);
});

test("the drops go by the same rule: a series that was won, not each match in an extra mode", () => {
  const start = () => {
    const main = loadMain(path.join(PLUGINS, "drops"), {});
    main.services.set("inventory", { mode: () => "own", pool: () => [], worth: () => 1, owns: () => false, add: () => ({ ok: true }) });
    const state = main.newCareer({ startDate: "2026-01-01", fixtures: [], events: [] });
    return { main, state, got: () => main.ctx.store.get(state).waiting.map((w) => [w.grade, w.from]) };
  };
  for (const mark of [{ rlcSixMans: {} }, { rlcTrial: {} }, { rlcShow: {} }, { rlcOpsScrim: {} }, { rlcFestival: {} }, { rlcChallenge: {} }, { kickoff: false }]) {
    const x = start(), say = (o) => x.main.emit("match:played", { state: x.state, fixture: match({ mark, ...o }) });
    say({ score: [0, 2] });
    say({ simulated: true });
    assert.deepEqual(x.got(), [], JSON.stringify(mark));
    say({});
    assert.deepEqual(x.got(), [["uncommon", "series"]], JSON.stringify(mark));
  }
  const x = start();
  x.main.emit("match:played", { state: x.state, kind: "extra", won: true });
  x.main.emit("match:played", { state: x.state, fixture: match() });
  x.main.emit("ranked-tournament:over", { state: x.state, real: [false] });
  assert.deepEqual(x.got(), []);
  x.main.emit("ranked-tournament:over", { state: x.state, real: [true, false] });
  assert.deepEqual(x.got(), [["uncommon", "series"]]);
  // a cup whose start nobody saw (played with a friend): the series and the place
  const y = start();
  y.main.emit("match:played", { state: y.state, fixture: match({ mark: { rlcRoadCup: { eventId: "c" } } }) });
  y.main.emit("road-to-pro:cup", { state: y.state, id: "c", place: 1, small: true });
  assert.deepEqual(y.got(), [["uncommon", "series"], ["very-rare", "cup"]]);
});

// ------------------------------------------------------------------ the ones that say it

test("Road to Pro: a 6Mans, a try-out and a cup in Rocket League are each said once, simulated ones never", async () => {
  const lab = await Lab.start({ live: true });
  const said = [];
  lab.kernel.events.on("match:played", (x) => said.push([P.kindOf(x.fixture), P.read(x, lab.state()).won, x.fixture.id]));
  const end = async (id, n = 3) => {
    lab.game.run(`applyUserResult(state, state.fixtures.find(function (f) { return f.id === ${id}; }), { homeWins: ${n}, awayWins: 0, games: __v })`, Array.from({ length: n }, () => ({ homeGoals: 2, awayGoals: 0 })));
    await wait();
  };
  await lab.act("sixmans", { type: "queue" });
  const six = await lab.act("sixmans", { type: "play", how: "rl" });
  assert.equal(six.ok, true, JSON.stringify(six));
  await end(six.fixtureId);
  assert.deepEqual(said, [["six", true, six.fixtureId]]);
  await lab.act("sixmans", { type: "queue" });
  await lab.act("sixmans", { type: "play", how: "sim" });
  const c = lab.state().teams.find((t) => t.name === "Kestrel");
  lab.data().trial = { id: 7, clubId: c.id, club: c.name, bar: 50, step: 0, wins: 0, evalOvr: 80, results: [], kind: "Stand-in & Tryout", expires: "2026-12-30" };
  await lab.act("play", { how: "sim", step: true });
  assert.equal(said.length, 1);
  const trial = await lab.act("play", { how: "rl" });
  assert.equal(trial.ok, true, JSON.stringify(trial));
  await end(trial.fixtureId || lab.state().fixtures.at(-1).id, 2);
  assert.deepEqual(said.map((x) => x[0]), ["six", "trial"]);
  lab.stop();
});

test("one tiredness: a 6Mans tires the career too, a break on the Road eases it once a day, a rest day gives the Road its energy back", async () => {
  const lab = await Lab.start({ live: true, plugins: ["ranked", "road-to-pro", "wellbeing"] });
  const me = () => lab.kernel.career.condition(lab.state().players[0]);
  const tired = () => Math.round(me().fatigue * 10) / 10;
  await lab.act("sixmans", { type: "queue" });
  const six = await lab.act("sixmans", { type: "play", how: "rl" });
  const energy = lab.scene().life.energy;
  lab.game.run(`applyUserResult(state, state.fixtures.find(function (f) { return f.id === ${six.fixtureId}; }), { homeWins: 3, awayWins: 1, games: __v })`, [1, 0, 1, 1].map((w) => ({ homeGoals: w, awayGoals: 1 - w, homeLines: [{ id: 1, goals: 1 }], awayLines: [] })));
  lab.kernel.events.emit("game:match-finished", { state: lab.state(), ok: true });
  await wait();
  lab.kernel.events.emit("game:match-finished", { state: lab.state(), ok: true });
  assert.equal(tired(), 3.6, "four games, once");
  assert.equal(lab.scene().life.energy, energy - 14, "the Road's own number as ever");
  // a break on the Road
  const rest = () => lab.act("plan", { type: "rest", version: lab.scene().life.version });
  assert.equal((await rest()).ok, true);
  assert.equal(tired(), 0.6);
  me().fatigue = 20;
  assert.equal((await rest()).ok, true);
  assert.equal(me().fatigue, 20, "the second break of the day is the Road's alone");
  // a rest day of the career
  Object.assign(lab.scene().life, { energy: 30, tilt: 4 });
  assert.equal((await lab.kernel.invoke("wellbeing", "help", { key: "rest" })).ok, true);
  assert.deepEqual([lab.scene().life.energy, lab.scene().life.tilt, me().fatigue], [68, 2, 10]);
  lab.stop();
});
