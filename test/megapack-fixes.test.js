"use strict";

/** What was found when the career MegaPack came in: each of these was wrong before. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { objectTarget } = require("../core/kernel/hooks");
const { tempDir } = require("./fixtures/temp");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");

function career(more = {}) {
  return {
    mode: "player", season: 1, startDate: "2026-10-01", currentDate: "2026-10-15", economy: "real", userPlayerId: 1, userTeamId: 10,
    wallet: { balance: 25000 }, nextId: 2000, inbox: [], news: [], fixtures: [], events: [],
    social: { posts: [], follows: [], followedBy: [] },
    teams: [
      { id: 10, name: "Midline", region: "eu", budget: 150000, prestige: 55 },
      { id: 20, name: "Rivals", region: "eu", budget: 900000, prestige: 70 },
      { id: 30, name: "Third", region: "eu", budget: 900000, prestige: 60 },
    ],
    players: [
      { id: 1, name: "Me", teamId: 10, rating: 80, potential: 90, age: 19, wage: 2000, followers: 12000, nation: "DE", season: { games: 7 } },
      { id: 2, name: "Mate", teamId: 10, rating: 79, potential: 85, age: 20, wage: 1500, followers: 9000, nation: "DE", season: { games: 7 } },
      { id: 3, name: "Third", teamId: 10, rating: 78, potential: 85, age: 20, wage: 1500, followers: 9000, nation: "DE", season: { games: 7 } },
      { id: 4, name: "Them", teamId: 20, rating: 79, potential: 85, age: 20, wage: 1500, followers: 9000, nation: "FR", season: { games: 7 } },
    ],
    rlcCore: { v: 1, settings: {}, world: { condition: {}, relations: {}, timeline: [], wallet: [] }, plugins: {} },
    ...more,
  };
}

/** a hub with these plugins; league: the game's functions that can be hooked */
function boot(state, ids, { coop = null, league = {} } = {}) {
  const base = tempDir("rlc-mega-");
  const builtin = path.join(base, "builtin");
  for (const id of ids) fs.cpSync(path.join(PLUGINS, id), path.join(builtin, id), { recursive: true });
  const kernel = new Kernel({ coreVersion: "0.3.0-beta.40", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: builtin, source: "builtin" }] });
  kernel.addHookResolver("league", (n) => (typeof league[n] === "function" ? objectTarget(league, n) : null));
  kernel.game = {
    state: () => state,
    careerType: (s) => (s && s.mode === "manager" ? "manager" : "player"),
    matchRunning: () => false,
    scopeGet: (_scope, name) => (name === "isPlayerCareer" ? (s) => s.mode === "player" : null),
    language: () => "en",
    save: () => {},
  };
  kernel.language = () => "en";
  if (coop) kernel.services.provide("coop", "coop", coop);
  kernel.start();
  return kernel;
}

test("auto-posts: the choice of the setting really decides what goes on Y", () => {
  const state = career();
  const kernel = boot(state, ["career-sync"]);
  const post = (more) => kernel.career.post({ name: "Me", text: "hello " + JSON.stringify(more), mine: true, ...more }, state);
  assert.equal(post({}), true);
  kernel.settings.set("career-sync", "autoPostMode", "major", state);
  assert.equal(post({}), false, "only milestones");
  assert.equal(post({ major: true }), true);
  kernel.settings.set("career-sync", "autoPostMode", "manual", state);
  assert.equal(post({ major: true }), false);
  assert.equal(post({ explicit: true }), true, "what the player writes always goes out");
  assert.equal(kernel.career.post({ name: "Else", text: "not mine" }, state), true, "others post as ever");
});

test("tournaments: a connected friend's own tournament leaves mine alone, the host of my party decides", () => {
  let party = null;
  const state = career();
  const coop = { peers: () => [], friendParty: () => party, friendOfPlayer: () => null, send: () => true, startMatch: async () => ({ ok: true }) };
  const kernel = boot(state, ["career-sync", "titles", "ranked", "lifestyle-plus", "ranked-tournaments"], { coop });
  const rt = kernel.services.get("ranked-tournaments");
  assert.equal(rt.registerForTournament(state).ok, true);
  const data = () => state.rlcCore.plugins["ranked-tournaments"].data;
  const slot = data().registration.slotId;
  const say = (type, body) => kernel.events.emit("coop:message", { id: "friend", type, body });
  say("rtour:sync", { hostNowMs: Date.now(), slotId: "another", activeBracket: null, scheduleSeed: "theirs" });
  assert.equal(data().registration.slotId, slot, "still registered");
  assert.notEqual(data().scheduleSeed, "theirs");
  // a reward for a tournament nobody saw me in
  const wins = data().tournWins;
  say("rtour:reward", { slotId: "made-up", seasonNum: 24, family: "ssl", tierIdx: 21, won: true, mmrDelta: 900 });
  assert.equal(data().tournWins, wins);
  // in the friend's party it counts, once
  party = { id: "friend", host: "Friend" };
  say("rtour:sync", { hostNowMs: Date.now(), slotId: "real", activeBracket: { slotId: "real" }, scheduleSeed: "theirs" });
  assert.equal(data().registration, null, "the host has moved on");
  say("rtour:reward", { slotId: "real", seasonNum: 24, family: "gc", tierIdx: 19, won: true, mmrDelta: 40 });
  say("rtour:reward", { slotId: "real", seasonNum: 24, family: "gc", tierIdx: 19, won: true, mmrDelta: 40 });
  assert.equal(data().tournWins, wins + 1);
  kernel.stop?.();
});

test("a scrim or a festival is no match of the season: no form, no statistics, no next match of a series", () => {
  const seen = { form: 0, strength: 0, next: 0, post: 0 };
  const league = {
    withIntlStats: (s, fx, lineups, fn) => fn(),
    applySeriesResult: () => seen.form++,
    adjustUserStrength: () => seen.strength++,
    socialAfterMatch: () => seen.post++,
    nextUserSeries: () => (seen.next++, { id: 1 }),
  };
  const state = career();
  const kernel = boot(state, ["career-sync"], { league });
  const offs = kernel.services.get("career-sync").keepStatsOut((f) => !!(f && f.rlcOpsScrim));
  const scrim = { id: 90, rlcOpsScrim: {} };
  const real = { id: 91 };
  state.fixtures.push(scrim, real);
  const play = (fx) => {
    league.withIntlStats(state, fx, [[1, 2], [4]], () => {
      league.applySeriesResult(state);
      league.adjustUserStrength(state);
      state.players[0].season.games++;
    });
    league.socialAfterMatch(state, Math.random, fx);
    return league.nextUserSeries(state, Math.random, fx.id);
  };
  assert.equal(play(scrim), null);
  assert.deepEqual(seen, { form: 0, strength: 0, next: 0, post: 0 });
  assert.equal(state.players[0].season.games, 7, "the season's own numbers are back");
  assert.deepEqual(play(real), { id: 1 });
  assert.deepEqual(seen, { form: 1, strength: 1, next: 1, post: 1 });
  assert.equal(state.players[0].season.games, 8);
  offs.forEach((off) => off());
  play(scrim);
  assert.equal(seen.form, 2, "taken off again");
});

test("a match beside the season pays no bonus and starts no derby; one that never ended leaves nothing behind", () => {
  const state = career();
  const kernel = boot(state, ["career-sync", "pro-circuit-ops", "legacy-pro-arc", "lifestyle-plus"]);
  kernel.services.get("pro-circuit-ops").ensureClauses(state);
  const ops = state.rlcCore.plugins["pro-circuit-ops"].data;
  ops.clauses = { ...(ops.clauses || {}), kpiMvpBonus: 1000 };
  const fx = (more) => ({ id: state.nextId++, homeId: 10, awayId: 20, date: state.currentDate, played: true, homeWins: 3, awayWins: 0, homeGoals: 9, awayGoals: 2, ...more });
  state.fixtures.push(fx({ kickoff: true, rlcOpsScrim: { done: true } }));
  kernel.events.emit("game:match-finished", { state, ok: true });
  assert.equal(state.wallet.balance, 25000, "a scrim won is no bonus");
  state.fixtures.push(fx({}));
  kernel.events.emit("game:match-finished", { state, ok: true });
  assert.ok(state.wallet.balance > 25000, "a match of the season is");
  state.fixtures.push(fx({ kickoff: true, played: false, rlcOpsScrim: { done: false } }), fx({ kickoff: true, played: false, rlcFestival: { done: false } }));
  kernel.events.emit("game:match-finished", { state, ok: false });
  assert.equal(state.fixtures.filter((f) => !f.played).length, 0);
});

test("a loan ends at the parent club, unless the player has moved on", () => {
  for (const [at, want] of [[20, 10], [30, 30]]) {
    const state = career();
    const kernel = boot(state, ["career-sync", "pro-circuit-ops"]);
    kernel.services.get("pro-circuit-ops").ensureClauses(state);
    const d = state.rlcCore.plugins["pro-circuit-ops"].data;
    d.loan = { fromTeamId: 10, toTeamId: 20, toTeamName: "Rivals", until: state.currentDate };
    state.players[0].teamId = at;
    state.userTeamId = at;
    kernel.events.emit("game:day-advanced", { state });
    assert.equal(state.players[0].teamId, want);
    assert.equal(d.loan, null);
  }
});

test("a manager is a manager in every part, although the game keeps a hidden player for him", () => {
  const ids = ["career-sync", "lifestyle-plus", "pro-circuit-ops", "legacy-pro-arc", "media-agents-drama", "live-meta-politics", "ranked-tournaments"];
  const state = career({ mode: "manager", wallet: undefined });
  const kernel = boot(state, [...ids, "ranked", "titles"]);
  return (async () => {
    for (const id of ids.slice(1)) {
      const v = await kernel.invoke(id, "view");
      assert.equal(v.active, true, id);
      assert.equal(v.careerMode, "manager", id);
    }
    const life = await kernel.invoke("lifestyle-plus", "view");
    assert.equal(life.balance, 150000, "the club's money, not a wallet nobody has");
    assert.equal(life.homeId, "house");
  })();
});

test("a tournament's or festival's teams have their own names on the scoreboard, not the clubs that stand in", () => {
  const board = require("../core/plugins/car-presets/board");
  const state = career();
  state.events = [{ id: 5, name: "RLCS Open", kind: "open" }];
  state.fixtures.push({ id: 77, kickoff: true, homeId: 10, awayId: 20, bestOf: 1, games: [], rlcSide: { event: "2v2 Heatseeker · Tournament", round: "Round of 32", my: "Testo's Squad", opp: "Backboard Dragons" } });
  const p = board.profile(state, 77, { lang: "en" });
  assert.deepEqual([p.blue.name, p.orange.name, p.event, p.round], ["Testo's Squad", "Backboard Dragons", "2v2 Heatseeker · Tournament", "Round of 32"]);
  assert.equal(p.blue.logo, undefined, "no club's crest");
  const n = board.teamNames(state, 77, { lang: "en" });
  assert.deepEqual([n.blue, n.orange], ["Testo's Squad", "Backboard Dragons"]);
  state.fixtures.push({ id: 78, homeId: 10, awayId: 20, bestOf: 1, games: [] });
  assert.equal(board.teamNames(state, 78, { lang: "en" }).blue, "Midline", "a match of the season as ever");
});

test("a cancelled scrim or festival does not stay in the calendar; one between two games of its series does", () => {
  const state = career();
  const kernel = boot(state, ["career-sync", "pro-circuit-ops", "legacy-pro-arc", "titles", "ranked", "lifestyle-plus", "ranked-tournaments"]);
  const open = (more) => ({ id: state.nextId++, kickoff: true, homeId: 10, awayId: 20, date: state.currentDate, played: false, games: [], ...more });
  const look = () => kernel.events.emit("game:snapshot", { state, core: { plugins: {} } });
  state.fixtures.push(open({ rlcOpsScrim: { done: false } }), open({ rlcFestival: { done: false } }), open({ rlcTourney: { done: false } }));
  state.pendingMatch = state.fixtures[0].id;
  look();
  assert.equal(state.fixtures.length, 3, "a match runs");
  state.pendingMatch = null;
  look();
  assert.equal(state.fixtures.length, 0);
  state.fixtures.push(open({ rlcOpsScrim: { done: false }, games: [{ homeGoals: 2, awayGoals: 1 }] }));
  look();
  assert.equal(state.fixtures.length, 1);
});

test("teamhouse: a manager hears about two of his players, never about himself (mafe, issue 202)", () => {
  const state = career({ mode: "manager" });
  state.players[0].isUser = true; // the manager's own entry among the players
  const kernel = boot(state, ["career-sync", "pro-circuit-ops"]);
  const ops = kernel.services.get("pro-circuit-ops");
  assert.deepEqual(kernel.services.get("career-sync").clubSquad(state).map((p) => p.id), [2, 3]);
  assert.equal(ops.setHousingMode(state, "teamhouse").ok, true);
  const M = require("../core/plugins/pro-circuit-ops/model.js");
  for (const e of M.TEAMHOUSE_EVENTS) {
    const ev = ops.triggerTeamhouseEvent(state, e.id);
    assert.deepEqual([ev.mateId, ev.otherId].sort(), [2, 3], e.id);
    for (const l of ["en", "de"]) assert.doesNotMatch(ev.body[l], /\byour?\b|\bdeinen?\b/i, `${e.id} ${l}: he does not play`);
    assert.deepEqual(ev.choices.map((c) => c.id), e.choices.map((c) => c.id), "the same choices do the same");
    assert.equal(ops.resolveTeamhouseEvent(state, ev.choices[0].id).ok, true);
  }
  // a player's own evenings stay as they were
  assert.equal(M.teamhouseEvent(M.TEAMHOUSE_EVENTS[1], false), M.TEAMHOUSE_EVENTS[1]);
  kernel.stop();
});
