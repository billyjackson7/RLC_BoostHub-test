"use strict";

/** The step into the next season must not break off in the middle (Ripss, issue 201). */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const T = require("../core/game/season-turn");
const { tempDir } = require("./fixtures/temp");

/** the game's own turn, cut down to the places where it breaks */
const ENGINE = `
  function teamById(s, id) { return s.teams.find(function (t) { return t.id === id; }) || null; }
  function isPlayerCareer(s) { return s.mode !== "manager"; }
  function startNextSeason(s) {
    var w = s.events.find(function (e) { return e.kind === "worlds" && e.championId != null; });
    var name = w ? teamById(s, w.championId).name : "";
    if (!s.seasonHistory.some(function (h) { return h.season === s.season; })) s.seasonHistory.push({ season: s.season, players: s.players.map(function (p) { return { id: p.id, age: p.age, season: Object.assign({}, p.season) }; }) });
    s.players.forEach(function (p) { Object.keys(p.career).forEach(function (k) { p.career[k] += p.season[k]; }); p.age++; p.season = { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 }; });
    s.players.forEach(function (p) { if (p.teamId < 0 || p.retired) return; p.contractSeasons = Math.max(0, p.contractSeasons - 1); if (!p.contractSeasons) teamById(s, p.teamId).id; });
    s.offersOut = s.offersOut.slice(-30);
    if (s.boom) throw new Error("boom");
    s.season++;
    s.inbox = (s.inbox || []).concat({ type: "board", title: "Budget: " + teamById(s, s.userTeamId).budget }, { type: "news" });
    return name;
  }
`;
function game(t) {
  const base = tempDir("rlc-turn-");
  const box = vm.createContext({ state: null });
  vm.runInContext(ENGINE, box);
  const run = (code, v) => ((box.__v = v), vm.runInContext(code, box));
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.38", dataDir: base, logger, pluginDirs: [] });
  new GameAdapter({ kernel, scopes: { main: run, league: run }, engine: { startNextSeason: run("startNextSeason") }, logger: logger.child("game") }).attach();
  t.after(() => {
    kernel.stop();
    fs.rmSync(base, { recursive: true, force: true });
  });
  return { kernel, logger, next: (s) => run("startNextSeason")(s) };
}
const stats = (o = {}) => ({ games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0, ...o });
const man = (id, teamId, o = {}) => ({ id, teamId, age: 20, rating: 70, contractSeasons: 2, season: stats({ games: 9, goals: 5 }), career: stats({ games: 100, goals: 50 }), form: 0, morale: 72, moraleStage: "happy", wantsOut: false, refusing: false, benchedRun: 0, absence: null, ratingExact: 70, peakAge: 24, followers: 0, wage: 0, ...o });
const world = (o = {}) => ({ season: 1, userTeamId: 1, teams: [{ id: 1, name: "A", budget: 5 }, { id: 2, name: "B" }], players: [man(1, 1), man(2, 2)], events: [{ kind: "worlds", championId: 2 }], seasonHistory: [], offersIn: [], offersOut: [], ...o });
/** a talent as the youth grants made them until v0.3.0-beta.36 */
const talent = () => ({ id: 9, name: "Vex", teamId: -1, age: 16, rating: 70, potential: 85, wage: 0, followers: 1400, retired: false, season: {} });

test("next season: a talent without a career behind him no longer stops it", (t) => {
  const g = game(t);
  const s = world();
  s.players.push(talent());
  assert.equal(g.next(s), "B");
  assert.equal(s.season, 2);
  assert.deepEqual([s.players[0].age, s.players[0].career.games, s.players[2].age, s.players[2].career.games], [21, 109, 17, 0]);
});

test("next season: what presses on the broken button left behind is taken back", (t) => {
  const g = game(t);
  const s = world();
  // three presses in v0.3.0-beta.36: everybody before the talent aged, the season's numbers went into the career, once
  s.seasonHistory.push({ season: 1, players: s.players.map((p) => ({ id: p.id, age: p.age, season: { ...p.season } })) });
  for (const p of s.players) Object.assign(p, { age: 23, career: stats({ games: 109, goals: 55 }), season: stats() });
  s.players.push(talent());
  g.next(s);
  assert.equal(s.season, 2);
  assert.deepEqual(s.players.slice(0, 2).map((p) => [p.age, p.career.games, p.career.goals]), [[21, 109, 55], [21, 109, 55]], "one year older, the season counted once");
  assert.deepEqual([s.seasonHistory.length, s.seasonHistory[0].players[0].season.goals], [1, 5], "the archive still has the season");
});

test("next season: clubs that are gone do not stop it either", (t) => {
  const g = game(t);
  const s = world({ players: [man(1, 1), man(2, 77, { contractSeasons: 1 })], events: [{ kind: "worlds", championId: 88 }], offersOut: undefined });
  g.next(s);
  assert.deepEqual([s.season, s.players[1].teamId, s.offersOut], [2, -1, []]);
});

test("next season: it begins for a player without a club too, and no club writes to him", (t) => {
  const g = game(t);
  const s = world({ userTeamId: -1, inbox: [{ type: "board", title: "old" }] });
  g.next(s);
  assert.equal(s.season, 2);
  assert.deepEqual(s.inbox.map((m) => m.type + (m.title || "")), ["boardold", "news"]);
  assert.equal(g.kernel.game.scopeGet("league", "teamById")(s, -1), null, "only while the season turns");
  const m = world({ userTeamId: -1, mode: "manager", inbox: [] });
  const was = JSON.stringify(m);
  assert.throws(() => g.next(m));
  assert.equal(JSON.stringify(m), was, "a manager without a club: the game's error, nothing changed");
});

test("next season: when it still fails, the career is as it was, the game gets its error and the log says why", (t) => {
  const g = game(t);
  const s = world({ boom: true });
  // what a plugin does around it is taken back too
  g.kernel.hooks.before("league:startNextSeason", "somebody", (x) => void (x.mark = 1), { priority: 900 });
  const was = JSON.stringify(s);
  for (let i = 0; i < 3; i++) assert.throws(() => g.next(s), /boom/);
  assert.equal(JSON.stringify(s), was);
  assert.ok(g.logger.ring.some((r) => r.level === "error" && /the career is as it was/.test(r.msg)));
});

test("next season: a whole career is not touched before it, and nonsense breaks nothing", () => {
  const s = { players: [{ ...man(1, 1), form: 1, morale: 50, moraleStage: "x", wantsOut: false, refusing: false, benchedRun: 0, absence: null, ratingExact: 70.2, peakAge: 22, followers: 5, wage: 9 }], seasonHistory: [{ season: 1, players: [{ id: 1, age: 20, season: stats({ games: 9 }) }] }], season: 1 };
  const was = JSON.stringify(s);
  assert.deepEqual([T.takeBack(s), T.mendPlayers(s)], [0, 0]);
  assert.equal(JSON.stringify(s), was);
  for (const x of [null, {}, { players: [null, 5] }]) assert.equal(T.mendPlayers(x), 0);
});

test("the youth grants give a talent everything the game gives a player", () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "lifestyle-plus", "main.js"), "utf8");
  const made = src.slice(src.indexOf("const regen = {"), src.indexOf("state.players.push(regen)"));
  for (const k of ["season", "career", "contractSeasons", "form", "morale", "moraleStage", "absence", "peakAge", "ratingExact", "wage", "followers"]) assert.match(made, new RegExp(`\\b${k}\\b`), k);
});
