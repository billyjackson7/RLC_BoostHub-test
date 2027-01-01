"use strict";

/** Worlds of the user's own for the recorded seasons (historical/worlds.js), copies and resets of any world (editor/worlds.js). */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");

const DIR = path.join(__dirname, "..", "core", "plugins");
const W = require(path.join(DIR, "historical", "worlds"));
const R = require(path.join(DIR, "historical", "records"));
const Q = require(path.join(DIR, "historical", "squads"));
const starter = require(path.join(DIR, "historical", "start"));
const rosters = require(path.join(DIR, "historical", "rosters"));
const flow = require(path.join(DIR, "career-setup", "start-flow"));
const files = require(path.join(DIR, "editor", "worlds"));
const M = require(path.join(DIR, "attributes", "model"));

test("world years: every recorded season before the game's own rosters is a year, two in a year are told apart", () => {
  const years = [...W.years()];
  assert.deepEqual(years.map(([y]) => y), [2016.1, 2016.2, 2017.3, 2017.4, 2018.5, 2018.6, 2019.7, 2019.8, 2020, 2021, 2022, 2023, 2024, 2025]);
  assert.deepEqual([W.label(2017.3), W.label(2024), W.label(2026)], ["2017 Season 3", "2024", "2026"]);
  assert.deepEqual([W.eraOf("2024").key, W.eraOf(2021).key, W.eraOf(2026), W.eraOf(2027), W.eraOf(undefined)], ["2024", "X", null, null, null], "the game's own years stay the game's");
  assert.equal(W.codeOf("4"), 2017.4);
  // the year survives the way through a file
  for (const [y] of years) assert.equal(W.eraOf(JSON.parse(JSON.stringify({ y })).y), W.eraOf(y));
});

test("world years: a year is a league the game's World editor can read, everybody in it once", () => {
  for (const [year, era] of W.years()) {
    const b = W.baseOf(year);
    const teams = b.real.regions.flatMap((r) => r.teams);
    assert.equal(b.real.rlcPast, year);
    assert.equal(new Set(teams.map((t) => t.name.toLowerCase())).size, teams.length, `${year}: every club has a name of its own`);
    assert.ok(teams.every((t) => t.players.length >= 3 && b.names.get(t.name)), String(year));
    const ids = [...teams.flatMap((t) => t.players.map((p) => p.historyKey)), ...b.market.players.map((p) => p.past.historyKey)];
    assert.deepEqual([...ids].sort(), Object.keys(era.ratings).sort(), `${year}: who was around is there, at a club or without one`);
    assert.equal(W.baseOf(year), b, "kept");
  }
  const list = W.editorBase(W.baseOf(2024), { stars: () => 3, photo: () => null });
  assert.deepEqual(Object.keys(list[0].teams[0]).sort(), ["abbrev", "colors", "logo", "name", "players", "stars", "strength"]);
  assert.match(list[0].teams[0].players[0].ref, /^r:.+\|.+/);
  const free = W.editorFree(W.baseOf(2024), { photo: () => null });
  assert.ok(free.length > 100 && free.every((p) => p.freeAgent && p.ref === "f:" + p.name));
});

test("world years: the game's own years go through untouched, a recorded one is answered", () => {
  const points = new Map();
  const ctx = { log: { warn: assert.fail }, hooks: { has: () => true, around: (id, fn) => points.set(id, fn) }, game: { get: () => () => null } };
  assert.equal(W.attach(ctx, { drawing() {} }), true);
  const ask = (id, ...a) => points.get(id)((...x) => ["game", ...x], ...a);
  for (const y of [2026, 2027, undefined]) for (const id of ["main:pickRosterYear", "main:realFor", "main:worldEditorBase", "main:worldEditorFreeAgents"]) assert.deepEqual(ask(id, y), ["game", y]);
  assert.deepEqual(ask("world:rosterYearOf", { rosterYear: 2026 })[0], "game");
  assert.deepEqual(ask("world:applyWorld", { season: 2027 }, 1)[0], "game");
  assert.deepEqual([ask("main:pickRosterYear", 2017.3), ask("world:rosterYearOf", { rosterYear: 2024 }), ask("main:realFor", 2025)], [2017.3, 2024, W.baseOf(2025).real]);
  const c = points.get("main:worldContext")(() => ({ base: "x", bases: { 2027: 1 }, reserved: new Set(["today"]), fixedAbbrevs: { A: 1 } }), { rosterYear: 2016.1 });
  assert.deepEqual([c.base, c.bases[2016.1], c.bases[2027], c.reserved.has("kronovi"), c.reserved.has("today"), c.fixedAbbrevs], [W.baseOf(2016.1).real, W.baseOf(2016.1).real, 1, true, false, {}]);
  // a game that has changed: nothing is put in
  const said = [];
  assert.equal(W.attach({ log: { warn: (x) => said.push(x) }, hooks: { has: (id) => id !== "main:realFor", around: assert.fail } }, {}), false);
  assert.match(said[0], /main:realFor/);
});

/** a world of 2024 the way the game applies one: an own club in the place of the third of Europe */
function applied() {
  const base = W.baseOf(2024);
  const real = structuredClone(base.real);
  const eu = real.regions.find((r) => r.id === "eu").teams;
  const spot = eu[2].name;
  Object.assign(eu[2], { name: "Alpen FC", origName: spot, abbrev: "ALP", colors: ["#c0392b", "#ffffff"], logo: "custom:abc" });
  eu[2].players = [{ name: "Edel", age: 17, nation: "Switzerland", custom: true, customId: "c1", rating: 88, potential: 95, photo: null }, { name: "x", marketSource: base.market.players[0] }, eu[2].players[0]];
  return { base, spot, world: { era: base.era, names: base.names, real: W.finish(real), art: {}, name: "Mine" } };
}

test("world years: a world's clubs are the ones to pick, the own one in its place with its people", () => {
  const { base, spot, world } = applied();
  assert.equal(world.real.regions.find((r) => r.id === "eu").teams[2].players[1].historyKey, base.market.players[0].past.historyKey, "a free agent of the time is himself again");
  const was = starter.clubs("2024", "eu");
  const now = starter.clubs("2024", "eu", world);
  assert.equal(now.length, was.length);
  const own = now.find((c) => c.name === "Alpen FC");
  assert.deepEqual([own.key, own.tag, own.logo, own.players[0].name], [base.names.get(spot).key, "ALP", "custom:abc", "Edel"]);
  const same = (c) => was.some((x) => JSON.stringify(x) === JSON.stringify(c));
  assert.deepEqual(now.filter((c) => !same(c)).map((c) => c.name), ["Alpen FC"], "everybody else as they were");
});

test("world years: a changed overall goes for every season, and only for who was changed", () => {
  const game = { wageFor: () => 1 };
  const state = { historical: { shift: { "a": 20 } } };
  const rec = (key, rating) => ({ key, name: key, rating, potential: rating + 2, age: 20, nation: null });
  const p = { name: "a", historyKey: "a", historyBaseline: 90, rating: 90, historyName: "a" };
  Q.setPerson(p, rec("a", 75), state, game, false);
  assert.deepEqual([p.rating, p.historyBaseline], [95, 95]);
  const b = { name: "b", historyKey: "b", historyBaseline: 70, rating: 70, historyName: "b" };
  Q.setPerson(b, rec("b", 75), state, game, false);
  assert.equal(b.rating, 75);
  assert.equal(Q.shifted(state, rec("a", 90)).rating, 99, "never over the top");
  const r = rec("b", 70);
  assert.equal(Q.shifted({ historical: {} }, r), r);
});

test("world years: from season to season the own club and the own players go on, also when the club they replaced stops", () => {
  // the last season of a club that is not in the next one
  const eras = R.read().eras;
  const at = eras.findIndex((e) => e.key === "2024");
  const gone = W.clubsOf(eras[at]).find((c) => c.region === "eu" && !eras[at + 1].clubs.some((x) => x.key === c.key));
  const people = W.clubsOf(eras[at]).filter((c) => c.region === "eu").slice(0, 40);
  let id = 1;
  const player = (key, teamId, over) => ({ id: id++, teamId, name: key, rating: 70, age: 20, contractSeasons: 2, ...(key.startsWith("own") ? { historyOwn: key } : { historyKey: key, historyBaseline: 70, historyName: key }), ...over });
  const state = { mode: "manager", season: eras[at + 1].season, currentDate: "2025-01-01", nextId: 10000, userTeamId: 0, players: [], teams: [], historical: { rolled: 1, inactive: [], rosters: "free", shift: {} } };
  [...people.filter((c) => c !== gone), gone].forEach((c, i) => {
    const t = { id: i, region: "eu", name: c.name, historyKey: c.key, historyName: c.name, playerIds: [], lineup: [], abbrev: "X", colors: ["#111111", "#222222"] };
    for (const key of c.by[0][1]) {
      const p = player(key, i);
      state.players.push(p);
      t.playerIds.push(p.id);
    }
    state.teams.push(t);
  });
  const mine = state.teams.at(-1);
  Object.assign(mine, { name: "Alpen FC", historyOwn: 1 });
  const edel = player("own1", mine.id, { rating: 99, age: 17 });
  const old = player("own2", mine.id, { retired: true });
  const free = player("own3", -1, { rating: 80 });
  // somebody of the records who is not in the next season, made a star
  const forgotten = Object.keys(eras[at].ratings).find((k) => eras[at + 1].ratings[k] == null && !state.players.some((p) => p.historyKey === k));
  const star = player(forgotten, state.teams[3].id, { rating: 96 });
  state.historical.shift[forgotten] = 30;
  state.players.push(edel, old, free, star);
  mine.playerIds.push(edel.id, old.id);
  state.teams[3].playerIds.push(star.id);
  const rand = (seed) => () => ((seed = (seed * 16807 + 7) % 2147483647) / 2147483647);
  rosters.apply(state, { makeRand: (n) => rand((n % 2147483646) + 1), makeCustomPlayer: (p, o) => ({ ...p, ...o }), wageFor: () => 1, budget: () => 1 }, { season: true });
  const clubOf = (p) => state.teams.find((t) => t.playerIds.includes(p.id));
  const now = state.teams.find((t) => t.historyOwn);
  assert.ok(now && now.name === "Alpen FC" && !now.resting && now.playerIds.length >= 3, "the own club plays on");
  assert.ok(!state.teams.some((t) => t.name === gone.name), "the club it replaced does not come back");
  assert.ok(clubOf(edel) && clubOf(free), "the own players have a club");
  assert.ok(!clubOf(old), "one who stopped does not");
  assert.ok(clubOf(star) && star.rating >= 90, "the star the records forgot plays on");
  assert.equal(edel.age, 17, "older by the calendar, not by the season");
  assert.equal(new Set(state.teams.flatMap((t) => t.playerIds)).size, state.teams.flatMap((t) => t.playerIds).length, "nobody at two clubs");
});

test("world years: the start page offers the worlds of the picked year and no others", () => {
  const list = [{ id: "a", rosterYear: 2024 }, { id: "b", rosterYear: 2025 }, { id: "c", rosterYear: 2026 }, { id: "d", rosterYear: 2027 }, { id: "e", rosterYear: 2017.3 }, null];
  const ids = (year, number) => flow.worldsFor(list, { year }, number).map((w) => w.id);
  assert.deepEqual([ids(2024, 2024), ids(2025, 2025), ids(2026, null), ids(2027, null), ids(2017, 2017.3), ids(2017, 2017.4)], [["a"], ["b"], ["c"], ["d"], ["e"], []]);
  assert.deepEqual(flow.worldsFor(null, { year: 2024 }, 2024), []);
  assert.equal(flow.fresh().world, "", "the real one is picked at first");
});

test("worlds: a copy has a name of its own, a reset one is as it began", () => {
  assert.equal(files.nextName("My world", ["My world"]), "My world 2");
  assert.equal(files.nextName("My world 2", ["My world", "my world 2", "My world 3"]), "My world 4");
  const all = new Map([["a", { name: "My world", rosterYear: 2024, teams: { X: {} }, players: [], rosters: {}, art: { k: "data" } }]]);
  const store = { read: (id) => structuredClone(all.get(id) || null), write: (id, w) => all.set(id, w), newId: () => "b", list: () => [...all].map(([id, w]) => ({ id, name: w.name })) };
  const actions = new Map();
  files({ actions: { register: (n, f) => actions.set(n, f) }, game: { get: (_, n) => (n === "worlds" ? () => store : { blankWorld: (name, rosterYear) => ({ name, rosterYear, teams: {}, players: [], rosters: {}, art: {} }) }) } });
  assert.equal(actions.get("world.copy")({ id: "a" }).name, "My world 2");
  assert.deepEqual([all.get("b").art.k, all.get("b").rosterYear], ["data", 2024]);
  assert.ok(files.changed(all.get("a")));
  assert.equal(actions.get("world.reset")({ id: "a" }).ok, true);
  assert.deepEqual([files.changed(all.get("a")), all.get("a").name, all.get("a").rosterYear, files.changed(all.get("b"))], [false, "My world", 2024, true]);
  assert.equal(actions.get("world.copy")({ id: "nope" }).ok, false);
});

test("worlds: overalls from a file somebody sent are checked", () => {
  assert.deepEqual(M.overallOf({ zen: 87.4, atow: 200, vatira: -3, "<b>": 80, rise: "90", ok: NaN }), { zen: 87, atow: 99, vatira: 40 });
  for (const x of [null, [], "a", {}, { a: null }]) assert.equal(M.overallOf(x), null);
});
