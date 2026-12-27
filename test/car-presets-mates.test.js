"use strict";

/** What the team mates drive (core/plugins/car-presets/mates.js): from the garage to the cars of a match. */

const test = require("node:test");
const assert = require("node:assert/strict");
const mates = require("../core/plugins/car-presets/mates");
const model = require("../core/plugins/car-presets/model");

const LISTS = { body: [[23, "Octane"], [4284, "Fennec"]], decal: [[102, "Fennec Dots", 4284]], wheels: [[1580, "Zomba"]], topper: [[5, "Halo"]] };
const cat = { slots: model.slotsFrom(null), has: (list, id) => (LISTS[list] || []).find((x) => x[0] === id) || null };
const W = "0123456789abcdef";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function setup(crew, over = {}) {
  const state = {
    mode: "player", userTeamId: 1, userPlayerId: 7, pendingMatch: 55, fixtures: [{ id: 55, homeId: 1, awayId: 2 }],
    teams: [{ id: 1, name: "Us", playerIds: [7, 8, 9, 10], lineup: [7, 8, 9] }, { id: 2, name: "Them", playerIds: [20] }],
    players: [{ id: 7, name: "Me", teamId: 1 }, { id: 8, name: "zen", teamId: 1 }, { id: 9, name: "ExoTiiK", teamId: 1 }, { id: 10, name: "Sub", teamId: 1 }, { id: 20, name: "Foe", teamId: 2 }],
    ...over,
  };
  const data = model.normalise({ active: 0, crew, presets: [{ id: "p1", name: "A", items: { body: { id: 4284, paint: 3 }, topper: { id: 5 } } }, { id: "p2", name: "B", items: { body: { id: 23 } }, wrap: { blue: W } }] }, cat);
  let hook = null;
  const sent = [];
  const seen = [];
  const ctx = {
    game: { state: () => state, get: () => (s, fx) => (fx.homeId === 1 || fx.homeId === 9 ? fx.homeId : fx.awayId) },
    settings: { get: () => false },
    hooks: { has: () => true, after: (id, fn) => (hook = fn) },
    log: { info() {}, warn: (...a) => assert.fail(a.join(" ")) },
  };
  const m = mates(ctx, { isCareer: () => true, dataOf: () => data, cat: () => cat, crewCode: (p, kit, body, livery) => (seen.push({ id: p.id, primary: livery && livery.primary }), { code: "CODE:" + p.id, wrap: p.wrap ? { blue: { hash: "h" }, orange: { hash: "h" } } : null }), wrapFits: (id, body) => id === W && body === 23, send: (p, id) => sent.push({ ...p, match: id }) });
  const player = (id) => state.players.find((p) => p.id === id);
  const build = (id, team = 0, club = state.teams[0], type = "rlbot") => hook({ type, name: player(id) ? player(id).name : "x", livery: type === "rlbot" ? { carId: 4284, decalId: 102, primary: [1, 2, 3] } : undefined }, [player(id), team, 0, club]);
  return { m, state, sent, seen, build, hook };
}

test("each team mate gets their preset, the others and the opponents keep their cars", async () => {
  const { build, sent, seen } = setup({ players: { 8: "p1", 9: "p2" } });
  const zen = build(8);
  const exo = build(9);
  const sub = build(10);
  const foe = build(20, 1, { id: 2 });
  assert.deepEqual([zen.livery.carId, zen.livery.bodyPaintId, zen.livery.kitLocked], [4284, 3, true]);
  assert.deepEqual([exo.livery.carId, exo.livery.decalId, exo.livery.kitLocked], [23, 0, true]);
  assert.deepEqual(seen.map((x) => [x.id, Array.isArray(x.primary)]), [["p1", true], ["p2", true]], "their own colours go along");
  assert.equal(sub.livery.kitLocked, undefined);
  assert.equal(foe.livery.kitLocked, undefined);
  await wait(320);
  // one list for the match, with what the match file cannot say (the topper, the decal of your own)
  assert.equal(sent.length, 1);
  assert.equal(sent[0].match, 55);
  assert.deepEqual(sent[0].list.map((x) => [x.name, x.code, !!x.wrap]), [["zen", "CODE:p1", false], ["ExoTiiK", "CODE:p2", true]]);
});

test("one car for the whole team: not for you, not for strangers the ranked search put beside you", () => {
  const { m, state } = setup({ all: "p1", players: { 9: "own" } });
  const home = state.teams[0];
  assert.equal(m.presetFor(state, { id: 8, teamId: 1 }, home).id, "p1");
  assert.equal(m.presetFor(state, { id: 9, teamId: 1 }, home), null);
  assert.equal(m.presetFor(state, { id: 7, teamId: 1 }, home), null);
  assert.equal(m.presetFor(state, { id: 2000001 }, home), null, "a ladder player in your club's colours");
  assert.equal(m.presetFor(state, { id: 20, teamId: 2 }, state.teams[1]), null);
});

test("Road to Pro: the mates of a cup team without a club drive the team's car, the other side does not", () => {
  const { m, state } = setup({ all: "p1" }, { pendingMatch: { homeId: 9, awayId: 12 } });
  assert.equal(m.presetFor(state, { id: 900 }, { id: 9 }).id, "p1");
  assert.equal(m.presetFor(state, { id: 901 }, { id: 12 }), null);
});

test("Rocket League's own bots have no paint in the match file: the plugin gets their look all the same", async () => {
  const { build, sent } = setup({ players: { 8: "p2" } });
  const car = build(8, 0, undefined, "psyonix");
  assert.equal(car.livery, undefined);
  await wait(320);
  assert.equal(sent[0].list[0].code, "CODE:p2");
});

test("the next match starts with an empty list, also when nobody has a preset any more", async () => {
  const { m, sent } = setup({ players: { 8: "p1" } });
  assert.deepEqual(m.squad(setup(null).state).map((p) => p.name), ["ExoTiiK", "zen", "Sub"], "starters first");
  assert.deepEqual(m.looks(), []);
  assert.equal(sent.length, 0);
});
