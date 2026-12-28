"use strict";

// Attributes set by hand (issue 135): the numbers, the career's editor, a world file from the World editor to the
// players of a new career, and that nothing changes for whoever edits nobody.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { tempDir } = require("./fixtures/temp");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const M = require(path.join(PLUGINS, "attributes", "model.js"));
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const mean = (v) => sum(v) / 6;
const plain = (o) => JSON.parse(JSON.stringify(o));

test("set by hand: the value is the one that was set, the overall stays, the others share the difference", () => {
  let s = M.shapeOf({ name: "M0nkey M00n" }, { style: { main: "tiki_taka", plus: false, extra: [] } });
  assert.deepEqual(M.valuesOf(86, s), { off: 84, def: 87, pas: 93, com: 88, dem: 79, mec: 85 }, "as in the picture of the issue");
  s = M.shift(s, 86, "mec", 96);
  assert.deepEqual(M.valuesOf(86, s), { off: 82, def: 85, pas: 91, com: 85, dem: 77, mec: 96 });
  let n = 0;
  for (let rating = 40; rating <= 99; rating++) {
    const [lo, hi] = M.range(rating);
    assert.ok(lo >= 1 && hi <= 99 && hi - rating <= M.MAX && rating - lo <= M.MAX);
    for (let i = 0; i < 60; i++) {
      const key = M.KEYS[(i * 7 + rating) % 6];
      const to = lo + ((i * 13) % (hi - lo + 1));
      s = M.shift(s, rating, key, to);
      const v = M.valuesOf(rating, s);
      assert.equal(v[key], to, "what the slider says");
      assert.ok(Math.abs(sum(s)) < 1e-6, "adds up to nothing");
      assert.deepEqual(M.clean(s), s, "reading it back changes nothing");
      if (rating <= 89) assert.equal(mean(v), rating, "still the overall");
      n++;
    }
  }
  assert.equal(n, 3600);
  assert.equal(M.valuesOf(70, M.shift(s, 70, "off", 300)).off, 80, "never further than ten from the overall");
});

test("set by hand: a held arrow ends where one jump ends", () => {
  const from = M.shift(M.shapeOf({ name: "x" }, {}), 80, "pas", 80);
  let step = from;
  for (let v = 81; v <= 88; v++) step = M.shift(step, 80, "pas", v);
  const jump = M.shift(from, 80, "pas", 88);
  for (const k of M.KEYS) assert.ok(Math.abs(step[k] - jump[k]) < 0.1, k);
});

test("set by hand: only six real numbers count, from a save or a world somebody sent", () => {
  for (const bad of [null, 5, "x", [], {}, { off: 1 }, { off: "1", def: 0, pas: 0, com: 0, dem: 0, mec: 0 }, { off: NaN, def: 0, pas: 0, com: 0, dem: 0, mec: 0 }]) {
    assert.equal(M.clean(bad), null);
    assert.deepEqual(M.shapeOf({ name: "zen", [M.EDITED]: bad }, {}), M.shapeOf({ name: "zen" }, {}), "as if it was not there");
  }
  const wild = M.clean({ off: 5000, def: -9, pas: 0, com: 0, dem: 0, mec: 0, extra: 3 });
  assert.deepEqual(Object.keys(wild), M.KEYS);
  assert.ok(M.KEYS.every((k) => Math.abs(wild[k]) <= M.MAX) && Math.abs(sum(wild)) < 0.05);
  const v = { off: 5, def: -5, pas: 0, com: 0, dem: 0, mec: 0 };
  const world = M.worldOf(JSON.parse(`{"zen":${JSON.stringify(v)},"c:c1":${JSON.stringify(v)},"c:c9":${JSON.stringify(v)},"__proto__":${JSON.stringify(v)},"<b>":${JSON.stringify(v)},"bad":7}`), new Set(["c1"]));
  assert.deepEqual(Object.keys(world), ["zen", "c:c1"], "nobody who is not in it, no odd names, no odd values");
  for (const none of [undefined, null, [], "x", {}, { zen: 1 }]) assert.equal(M.worldOf(none, new Set()), null);
  // the same player whoever writes his name, also without a letter of ours
  assert.equal(M.nameKey("M0nkey M00n"), M.nameKey(" m0nkeym00n"));
  assert.equal(M.nameKey("Šedou"), "sedou");
  assert.ok(M.nameKey("ッツ") && M.nameKey("ッツ") !== M.nameKey("モン"));
  assert.equal(M.refKey("c:c12", "Whoever"), "c:c12");
  assert.equal(M.refKey("r:Karmine Corp|Vatira", "Vatira"), M.refKey("f:Vatira", "Vatira"), "his values go with him to another club");
});

// ------------------------------------------------------------------ in the game: a small one like the hub's

const WORLD = `
  var exp = {};
  function checkWorld(w, c) {
    var out = { format: "rlcareer-world", name: w.name || "", teams: w.teams || {}, rosters: w.rosters || {}, players: (w.players || []).map(function (p) { return { id: p.id, name: p.name, rating: p.rating }; }), art: {} };
    return { world: out, errors: [] };
  }
  function applyWorld(real, w) {
    var out = JSON.parse(JSON.stringify(real));
    if (w) out.regions[0].teams[0].players = out.regions[0].teams[0].players.concat(w.players.map(function (p) { return { name: p.name, custom: true, rating: p.rating }; }));
    return out;
  }
  function summary(w) { return { name: w.name, clubs: 0, players: (w.players || []).length, squads: 0 }; }
`;
const LEAGUE = `
  function generateLeague(o) {
    var id = 0, s = { mode: o.mode, currentDate: "2027-01-10", userPlayerId: null, teams: [], players: [] };
    o.real.regions[0].teams.forEach(function (t, i) { s.teams.push({ id: i, name: t.name, playerIds: [] }); t.players.forEach(function (p) { s.players.push({ id: ++id, name: p.name, custom: p.custom, teamId: i, rating: p.rating }); }); });
    if (o.playerName) { s.players.push({ id: ++id, name: o.playerName, teamId: 0, rating: 60, isUser: true }); s.userPlayerId = id; }
    return s;
  }
`;
const folders = [];
process.once("exit", () => folders.forEach((f) => fs.rmSync(f, { recursive: true, force: true })));
/** the kernel with the attributes and the editor, and `state` as the open career (null: none yet) */
function boot(state, without = []) {
  const sandbox = vm.createContext({ require: (m) => (m === "./setup/player-bots" ? { playstyleFor: (p) => (p.bot === "tt" || p.name === "Monkey" ? { main: "tiki_taka", plus: false, extra: [] } : null) } : null) });
  const world = vm.createContext({});
  vm.runInContext("var state = null;" + LEAGUE, sandbox);
  vm.runInContext(WORLD, world);
  const run = (box) => (c, v) => {
    box.__v = v;
    return vm.runInContext(c, box);
  };
  const main = run(sandbox);
  main("state = __v", state);
  const base = tempDir("rlc-ate-");
  folders.push(base);
  for (const id of ["attributes", "editor"].filter((x) => !without.includes(x))) fs.cpSync(path.join(PLUGINS, id), path.join(base, "builtin", id), { recursive: true });
  fs.cpSync(path.join(PLUGINS, "world-plus", "lib"), path.join(base, "builtin", "world-plus", "lib"), { recursive: true });
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.2.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  const engine = { generateLeague: main("generateLeague") };
  new GameAdapter({ kernel, scopes: { main, league: main, world: run(world) }, engine, logger: logger.child("game") }).attach();
  kernel.start();
  for (const id of ["attributes", "editor"]) if (!without.includes(id)) assert.equal(kernel.plugins.get(id).status, "active", kernel.plugins.get(id).problems.join("; "));
  return { kernel, engine, main, world: run(world), api: kernel.services.has("attributes") ? kernel.services.get("attributes") : null, inv: (a, q, id = "editor") => kernel.invoke(id, a, q) };
}
const career = () => ({
  mode: "manager",
  currentDate: "2027-01-10",
  userTeamId: 1,
  teams: [{ id: 1, name: "KC", playerIds: [1, 2] }],
  players: [
    { id: 1, name: "Monkey", teamId: 1, rating: 86, potential: 88, age: 23, form: 0, morale: 70 },
    { id: 2, name: "Vatira", teamId: 1, rating: 90, potential: 95, age: 20, form: 0, morale: 70 },
  ],
});

test("the career's editor: set, kept in the save, used where attributes are used, back to normal", async () => {
  const state = career();
  const g = boot(state);
  const untouched = JSON.stringify(state.players[1]);
  const before = plain(g.api.shape(state.players[0]));
  const read = async () => (await g.inv("player", { id: 1 })).player.attrs;
  assert.deepEqual(plain(await read()), { shape: before, edited: false });
  const want = M.shift(M.shift(before, 86, "pas", 76), 86, "mec", 96);
  let r = await g.inv("set", { kind: "player", id: 1, field: "attrs", value: want });
  assert.equal(r.ok, true);
  assert.deepEqual(plain(r.player.attrs), { shape: want, edited: true });
  assert.equal(r.player.rating, 86, "the overall stays");
  // the one place everything asks: a bot in a match, simulated games, the cards (the window reads the same field)
  assert.deepEqual(plain(g.api.forMatch(state.players[0])), want);
  assert.deepEqual(plain(M.shapeOf(plain(state.players[0]), { style: { main: "tiki_taka", plus: true, extra: [] } })), want, "whatever his playstyle is");
  // a career read again from its file
  assert.deepEqual(plain(g.api.shape(plain(state.players[0]))), want);
  // the coach's training goes on from there, and the overall moves all six
  g.api.grow(state, 1, "pas", 1);
  assert.ok(g.api.shape(state.players[0]).pas > want.pas + 0.7);
  await g.inv("set", { kind: "player", id: 1, field: "rating", value: 80 });
  assert.equal(mean(g.api.values(state.players[0])), 80);
  // rubbish changes nothing
  for (const value of [5, {}, { off: 1 }, "x"]) assert.equal((await g.inv("set", { kind: "player", id: 1, field: "attrs", value })).ok, false);
  assert.equal((await g.inv("set", { kind: "player", id: 77, field: "attrs", value: want })).ok, false);
  assert.equal((await read()).edited, true);
  r = await g.inv("set", { kind: "player", id: 1, field: "attrs", value: null });
  assert.equal(r.player.attrs.edited, false);
  assert.ok(!(M.EDITED in state.players[0]), "nothing is left in the save");
  const back = plain(r.player.attrs.shape);
  assert.ok(back.pas > before.pas && back.pas < before.pas + 1.01, "normal again, with what he trained meanwhile");
  assert.equal(JSON.stringify(state.players[1]), untouched, "nobody else's save changed");
  g.kernel.stop();
});

test("the career's editor without the attributes plugin: no values, nothing breaks", async () => {
  const g = boot(career(), ["attributes"]);
  assert.equal((await g.inv("player", { id: 1 })).player.attrs, null);
  assert.equal((await g.inv("set", { kind: "player", id: 1, field: "attrs", value: null })).ok, false);
  g.kernel.stop();
});

const real = () => ({ regions: [{ id: "eu", teams: [{ name: "KC", players: [{ name: "Monkey", rating: 86 }, { name: "Vatira", rating: 90 }] }] }] });

test("a world: its values are kept each time it is saved, and are on the players of a new career", async () => {
  const g = boot(null);
  assert.deepEqual(plain(await g.inv("style", { name: "Any", made: true, bot: "tt" }, "attributes")), { main: "tiki_taka", plus: false, extra: [] }, "before any career is open");
  assert.equal(await g.inv("style", {}, "attributes"), null);
  const v = M.clean({ off: 0, def: 0, pas: -10, com: 0, dem: 0, mec: 10 });
  const w = { name: "Mine", players: [{ id: "c1", name: "Own Guy", rating: 70 }], attributes: { monkey: v, "c:c1": v, "c:c7": v } };
  const check = g.world("checkWorld");
  const once = plain(check(w, {}).world);
  assert.deepEqual(once.attributes, { monkey: v, "c:c1": v }, "a deleted player's go");
  assert.deepEqual(plain(check(once, {}).world), once, "saved again: the same");
  assert.equal(g.world("summary")(once).attributes, 2);
  // the made one was renamed after his values were set
  once.players[0].name = "New Name";
  const state = g.engine.generateLeague({ real: g.world("applyWorld")(real(), once), mode: "player", playerName: "Monkey" });
  const by = (n, user) => state.players.find((p) => p.name === n && !!p.isUser === !!user);
  assert.deepEqual(plain(by("Monkey")[M.EDITED]), v);
  assert.deepEqual(plain(by("New Name")[M.EDITED]), v);
  assert.ok(!(M.EDITED in by("Vatira")));
  assert.ok(!(M.EDITED in by("Monkey", true)), "never the user, whatever he calls himself");
  // Kick Off makes its own league, no career is open: the bot plays by the values all the same
  assert.deepEqual(plain(g.api.forMatch(by("Monkey"))), v);
  g.kernel.stop();
});

test("a world without values, old or new: exactly the game's own, file and career", () => {
  const g = boot(null);
  const off = boot(null, ["attributes"]);
  for (const w of [{ name: "Old", players: [] }, { name: "Old", players: [{ id: "c1", name: "A", rating: 60 }], attributes: {} }, { name: "Old", attributes: "x" }]) {
    const a = g.world("checkWorld")(w, {});
    assert.equal(JSON.stringify(a), JSON.stringify(off.world("checkWorld")(w, {})));
    assert.equal(JSON.stringify(g.world("summary")(a.world)), JSON.stringify(off.world("summary")(a.world)));
    const make = (x) => JSON.stringify(x.engine.generateLeague({ real: x.world("applyWorld")(real(), a.world), mode: "manager" }));
    assert.equal(make(g), make(off));
  }
  assert.equal(JSON.stringify(g.engine.generateLeague({ real: real(), mode: "manager" })), JSON.stringify(off.engine.generateLeague({ real: real(), mode: "manager" })), "and without any world");
  g.kernel.stop();
  off.kernel.stop();
});

test("a career played together: the host's values come with the player", () => {
  const W = require(path.join(PLUGINS, "together", "world.js"));
  const v = M.clean({ off: 4, def: -4, pas: 0, com: 0, dem: 0, mec: 0 });
  const host = { ...career(), fixtures: [], events: [], season: 1, userPlayerId: 1, nextId: 9 };
  host.players[1][M.EDITED] = v;
  const member = plain({ ...host, players: career().players });
  // the member changed the same player at home: the host's word counts
  member.players[1][M.EDITED] = M.clean({ off: -9, def: 9, pas: 0, com: 0, dem: 0, mec: 0 });
  assert.ok(W.settle(member, plain(W.worldOf(host)), 1));
  assert.deepEqual(member.players.find((p) => p.id === 2)[M.EDITED], v);
});
