// @ts-check
"use strict";
// Off-season festivals (legacy-pro-arc): real players on the other side, and a team-mate one picks oneself
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { objectTarget } = require("../core/kernel/hooks");
const { tempDir } = require("./fixtures/temp");
const F = require("../core/plugins/legacy-pro-arc/festival");
const M = require("../core/plugins/legacy-pro-arc/model");
const PLUGINS = path.join(__dirname, "..", "core", "plugins");

const player = (id, name, teamId, rating, more) => ({ id, name, teamId, rating, potential: 90, age: 20, wage: 1500, followers: 30000, nation: "DE", career: {}, season: {}, ...more });
function career() {
  return {
    mode: "player", season: 1, startDate: "2026-10-01", currentDate: "2026-10-15", economy: "real", userPlayerId: 1, userTeamId: 10,
    wallet: { balance: 25000 }, nextId: 500, inbox: [], news: [], events: [], fixtures: [],
    social: { posts: [], follows: [6], followedBy: [6, 7] },
    teams: [{ id: 10, name: "Midline", region: "eu" }, { id: 20, name: "Rivals", region: "eu" }, { id: 30, name: "Third", region: "eu" }, { id: 90, name: "Germany", national: true }],
    players: [
      player(1, "Me", 10, 80), player(2, "Mate", 10, 79), player(3, "Bench", 10, 70),
      player(4, "Nova", 20, 81), player(5, "Kilo", 20, 79), player(6, "Lumen", 20, 78), player(7, "Fan", 30, 80), player(8, "Ace", 30, 96), player(9, "Apex", 30, 95), player(11, "Old", 30, 80, { retired: true }),
    ],
    rlcCore: { v: 1, settings: {}, world: { condition: {}, relations: {}, timeline: [], wallet: [] }, plugins: {} },
  };
}
function boot(state) {
  const base = tempDir("rlc-fest-"), builtin = path.join(base, "builtin");
  for (const id of ["career-sync", "legacy-pro-arc"]) fs.cpSync(path.join(PLUGINS, id), path.join(builtin, id), { recursive: true });
  const kernel = new Kernel({ coreVersion: "0.3.0-beta.41", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: builtin, source: "builtin" }] });
  const played = [], league = { playerById: (st, id) => st.players.find((p) => p.id === id) || null, applyUserResult: () => null };
  kernel.addHookResolver("league", (n) => (typeof league[n] === "function" ? objectTarget(league, n) : null));
  kernel.game = {
    state: () => state, careerType: () => "player", matchRunning: () => false, language: () => "en", save: () => {},
    scopeGet: (scope, name) => (name === "isPlayerCareer" ? () => true : scope === "main" && name === "playMatch" ? async (id) => void played.push(id) : null),
  };
  kernel.language = () => "en";
  kernel.start();
  return { kernel, played, league };
}
const rand = () => { let n = 11; return () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646; };

test("festivals: the other side are two real players near the user's level, never one's own people, nobody retired", () => {
  const state = career(), me = state.players[0];
  for (const fest of M.FESTIVALS) {
    const r = F.people(state, fest, { me, squad: state.players.filter((p) => p.teamId === 10 && p !== me), creators: [], rand });
    assert.equal(new Set(r.opponents.map((p) => p.id)).size, 2, fest.id);
    for (const p of r.opponents) assert.ok(state.players.includes(p) && p.teamId !== 10 && !p.retired && !r.mates.some((m) => m.id === p.id), `${fest.id}: ${p.name}`);
    if (fest.stars) assert.deepEqual(r.opponents.map((p) => p.teamId), [30, 30], "the best ones, of one club");
    if (fest.creator) assert.notEqual(r.opponents[0].teamId, r.opponents[1].teamId, "a mix: not of one club");
  }
});

test("festivals: one can ask the own club, who follows back, and creators; a mix has the creators first", () => {
  const state = career(), me = state.players[0], squad = state.players.filter((p) => p.teamId === 10 && p !== me);
  const creators = [{ name: "Streamer", rank: "ssl", focus: "rl", gameId: 7 }, { name: "Variety", rank: "gold1", focus: "variety", gameId: 8 }];
  const of = (id) => F.mates(state, M.FESTIVALS.find((f) => f.id === id), { me, squad, creators, rand: rand() });
  assert.deepEqual(of("heatseeker_cup").map((m) => [m.name, m.kind]), [["Mate", "club"], ["Bench", "club"], ["Lumen", "friend"], ["Streamer", "creator"]]);
  assert.deepEqual(of("charity_2v2_mix").map((m) => m.name)[0], "Streamer");
});

test("festivals: the match has the picked mate and the two from the page; afterwards others wait", async () => {
  const state = career(), g = boot(state);
  const view = async () => (await g.kernel.invoke("legacy-pro-arc", "view")).festivals.find((f) => f.id === "charity_2v2_mix");
  const v = await view();
  assert.deepEqual(await view(), v, "the same at every look");
  assert.ok(v.opponents.every((p) => p.name && p.club) && v.mates.length >= 3);
  const bench = v.mates.find((m) => m.name === "Bench");
  const r = await g.kernel.invoke("legacy-pro-arc", "festival", { offerId: v.id, decision: "accept", how: "rl", mateId: bench.id });
  assert.equal(r.ok, true, r.message);
  const fx = state.fixtures.find((x) => x.rlcFestival);
  assert.equal(g.played[0], fx.id);
  assert.deepEqual(fx.lineups[fx.homeId], [1, bench.id]);
  assert.deepEqual(fx.lineups[fx.awayId], v.opponents.map((p) => p.id));
  assert.deepEqual(fx.rlcSide.theirs, v.opponents.map((p) => p.name));
  assert.doesNotMatch(JSON.stringify(fx), /GrandChamp|CreatorMate|HeatseekerPro/);
  // over in Rocket League: said once, for the Boost Pass and the drops
  const said = [];
  g.kernel.events.on("match:played", (x) => said.push(x.fixture.id));
  Object.assign(fx, { played: true, homeWins: 1, games: [{ homeGoals: 3, awayGoals: 1 }] });
  g.league.applyUserResult(state, fx);
  g.league.applyUserResult(state, fx);
  assert.deepEqual(said, [fx.id]);
  g.kernel.stop?.();
});

test("festivals: a creator is found by the match although he is no player of the career", async () => {
  const state = career(), g = boot(state);
  const v = (await g.kernel.invoke("legacy-pro-arc", "view")).festivals.find((f) => f.id === "charity_2v2_mix");
  const star = v.mates.find((m) => m.kind === "creator");
  assert.ok(star && star.id >= F.CREATOR_ID);
  assert.equal((await g.kernel.invoke("legacy-pro-arc", "festival", { offerId: v.id, decision: "accept", how: "rl", mateId: star.id })).ok, true);
  assert.equal(g.league.playerById(state, star.id).name, star.name);
  assert.equal(g.league.playerById(state, 4).name, "Nova", "everybody else as ever");
  g.kernel.stop?.();
});

test("festivals: the chance in a simulated one follows who plays", () => {
  assert.ok(F.chance([85, 85], [75, 75]) > F.chance([80, 80], [80, 80]) && F.chance([80, 80], [80, 80]) > F.chance([70, 70], [90, 90]));
  assert.equal(F.ratingOf({ rating: 50, roadBadge: { unlocked: false, estLabel: "OVR 70-76" } }), 73, "on the Road to Pro what the scouts think");
});
