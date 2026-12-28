"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { tempDir } = require("./fixtures/temp");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");

const DIR = path.join(__dirname, "..", "core", "plugins", "attributes");
const M = require(path.join(DIR, "model.js"));
const STYLES = Object.keys(M.SHAPES);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const mean = (o) => sum(o) / 6;

test("attributes: the six values average to the overall, for every style and rating", () => {
  for (const s of STYLES) assert.equal(M.SHAPES[s].reduce((a, b) => a + b, 0), 0, s);
  for (let i = 0; i < 600; i++) {
    const style = { main: STYLES[i % 6], plus: i % 2 === 0, extra: i % 3 ? [] : [STYLES[(i * 5 + 1) % 6]] };
    const shape = M.shapeOf({ name: `Player ${i}` }, { style });
    assert.ok(Math.abs(sum(shape)) < 0.05, "adds up to nothing");
    for (const k of M.KEYS) assert.ok(Math.abs(shape[k]) <= M.MAX);
    const v = M.valuesOf(45 + (i % 40), shape);
    assert.equal(mean(v), 45 + (i % 40), "whole numbers, still the overall");
  }
  const top = M.valuesOf(97, M.shapeOf({ name: "Zen" }, { style: { main: "trickster", plus: true, extra: ["technical"] } }));
  assert.equal(top.mec, 99, "a value stops at 99");
});

test("attributes: the same player has the same shape everywhere, two players of a style differ, the styles stand out", () => {
  const style = { main: "trickster", plus: true, extra: ["technical"] };
  assert.deepEqual(M.shapeOf({ id: 4, name: "Zen" }, { style }), M.shapeOf({ id: 900, name: " zen" }, { style }), "by name, not by the career's number");
  assert.notDeepEqual(M.shapeOf({ name: "Zen" }, { style }), M.shapeOf({ name: "Joyo" }, { style }));
  // the wishes of issue 119, on average over many players
  const avg = (st) => {
    const all = Array.from({ length: 300 }, (_, i) => M.shapeOf({ name: `x${i}` }, { style: st }));
    return Object.fromEntries(M.KEYS.map((k) => [k, all.reduce((a, s) => a + s[k], 0) / all.length]));
  };
  const trick = avg(style);
  assert.ok(trick.mec > 5 && trick.off > 3 && trick.def < -4, JSON.stringify(trick));
  const bruiser = avg({ main: "bruiser", plus: true, extra: ["relentless"] });
  assert.ok(bruiser.dem > 5 && bruiser.com > 1.5, JSON.stringify(bruiser));
  const ant = avg({ main: "anticipate", plus: true, extra: ["technical"] });
  assert.ok(ant.def > 5 && ant.com > 1.5, JSON.stringify(ant));
});

test("attributes: training moves one value and never the overall; there is a limit", () => {
  const p = { name: "Pal", rating: 70 };
  let g = {};
  const before = M.shapeOf(p, {});
  for (let i = 0; i < 100; i++) g = M.grow(g, "pas", 0.3);
  assert.equal(g.pas, M.GROWN_MAX);
  const after = M.shapeOf(p, { grown: g });
  assert.ok(after.pas - before.pas > 4 && after.pas - before.pas <= M.GROWN_MAX);
  assert.equal(mean(M.valuesOf(70, after)), 70);
  assert.deepEqual(M.grow(g, "nonsense", 1), g);
  assert.equal(M.mainOf("anticipate"), "def");
  assert.equal(M.mainOf("bruiser"), "dem");
  assert.equal(M.mainOf("nonsense"), null);
});

test("attributes: the user's own come from how he plays", () => {
  const league = [];
  for (let i = 1; i <= 20; i++) league.push({ season: { games: 10, goals: i, assists: 10, saves: 21 - i } });
  const table = M.leagueTable(league.concat([{ retired: true, season: { games: 90, goals: 900 } }, { season: { games: 2, goals: 9 } }]));
  assert.equal(table.size, 20, "retired players and too few games stay out");
  const scorer = M.shapeOf({ name: "me", season: { games: 10, goals: 25, assists: 10, saves: 1 } }, { user: true, table });
  assert.ok(scorer.off > 5 && scorer.def < -5, JSON.stringify(scorer));
  assert.ok(Math.abs(sum(scorer)) < 0.05);
  const flat = M.shapeOf({ name: "me", season: { games: 0 } }, { user: true, table });
  assert.ok(Object.values(flat).every((x) => x === 0), "no games yet: all at the overall");
  assert.deepEqual(M.totalsOf({ career: { games: 3, goals: 2 }, season: { games: 4, goals: 1, saves: 5 } }), { games: 7, goals: 3, assists: 0, saves: 5, shots: 0 });
});

// ------------------------------------------------------------------ in the game: a small match model like the hub's

const LEAGUE = `
  function playerById(s, id) { return s.players.find(function (p) { return p.id === id; }); }
  function effRating(p) { return p.rating; }
  function poisson(m, rand) { var l = Math.exp(-m), k = 0, p = 1; do { k++; p *= rand(); } while (p > l); return k - 1; }
  function weightedPick(s, rand, ids) {
    var w = ids.map(function (id) { return Math.max(5, effRating(playerById(s, id)) - 50); });
    var x = rand() * w.reduce(function (a, b) { return a + b; }, 0);
    for (var i = 0; i < ids.length; i++) { x -= w[i]; if (x <= 0) return ids[i]; }
    return ids[ids.length - 1];
  }
  function attributeGoals(s, fx, ids, n, rand) {
    for (var i = 0; i < n; i++) {
      var a = weightedPick(s, rand, ids), b = -1;
      if (ids.length > 1 && rand() < 0.62) b = weightedPick(s, rand, ids.filter(function (x) { return x !== a; }));
      playerById(s, a).season.goals++;
      if (b >= 0) playerById(s, b).season.assists++;
    }
  }
  function applyAppearance(s, ids, won, rand, rates) {
    rates = rates || { saves: 0, shots: 0 };
    var lines = ids.map(function (id) { var p = playerById(s, id), n = poisson(rates.saves, rand); p.season.games++; p.season.saves += n; return { id: id, saves: n, shots: 0 }; });
    return { saves: lines.reduce(function (a, l) { return a + l.saves; }, 0), shots: 0, lines: lines };
  }
  function simCars(s, ids) { return ids.map(function (id) { return { theta: effRating(playerById(s, id)) }; }); }
  var simModel = { rates: function (a, b) { var d = a.concat([]).reduce(function (x, c) { return x + c.theta; }, 0) - b.reduce(function (x, c) { return x + c.theta; }, 0); var r = Math.exp(d * 0.02); return { home: 1.5 * r, away: 1.5 / r, share: 0.5 }; } };
  function isPlayerCareer(s) { return s.mode === "player"; }
`;
const folders = [];
process.once("exit", () => folders.forEach((f) => fs.rmSync(f, { recursive: true, force: true })));
function boot(settings = {}) {
  const styles = {};
  const pb = { playstyleFor: (p) => styles[p.name] || null };
  const sandbox = vm.createContext({ require: (m) => (m === "./setup/player-bots" ? pb : null) });
  vm.runInContext(LEAGUE, sandbox);
  const run = (c, v) => {
    sandbox.__v = v;
    return vm.runInContext(c, sandbox);
  };
  const player = (id) => ({ id, name: `p${id}`, teamId: id < 4 ? 10 : 20, rating: 80, season: { games: 0, goals: 0, assists: 0, saves: 0, shots: 0 } });
  run("var state = __v", { mode: "manager", currentDate: "2027-01-10", players: [1, 2, 3, 4, 5, 6].map(player), teams: [] });
  const base = tempDir("rlc-at-");
  folders.push(base);
  fs.cpSync(DIR, path.join(base, "builtin", "attributes"), { recursive: true });
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.1.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  const main = (c, v) => run(c, v);
  new GameAdapter({ kernel, scopes: { main, league: run }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  const rec = kernel.plugins.get("attributes");
  assert.equal(rec.status, "active", rec.problems.join("; "));
  for (const [k, v] of Object.entries(settings)) kernel.settings.set("attributes", k, v);
  return { kernel, run, styles, state: run("state"), api: kernel.services.get("attributes") };
}
/** a random source that is the same every time */
function seeded(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** everybody the same but for one value of player 1 (what he trained) */
function strongIn(g, key) {
  for (const p of g.state.players) p.name = "same";
  if (key) for (let i = 0; i < 20; i++) g.api.grow(g.state, 1, key, 0.3);
}
function play(g, games) {
  g.run("rand = __v", seeded(7));
  g.run(`for (var i = 0; i < ${games}; i++) { attributeGoals(state, {}, [1, 2, 3], 2, rand); applyAppearance(state, [1, 2, 3], true, rand, { saves: 1, shots: 1 }); }`);
  return JSON.parse(JSON.stringify(g.state.players.slice(0, 3).map((p) => p.season)));
}

test("attributes: simulated games: OFF scores, PAS assists, DEF saves, and the totals stay the game's", () => {
  for (const [key, stat] of [["off", "goals"], ["pas", "assists"], ["def", "saves"]]) {
    const g = boot();
    strongIn(g, key);
    const s = play(g, 3000);
    const others = (s[1][stat] + s[2][stat]) / 2;
    assert.ok(s[0][stat] > others * 1.25, `${key}: ${s[0][stat]} ${stat} against ${others}`);
    assert.ok(s[0][stat] < others * 2.2, `${key}: not more than that`);
    assert.equal(s[0].goals + s[1].goals + s[2].goals, 6000, "every goal still belongs to one of the three");
    assert.equal(s[0].games, 3000);
    g.kernel.stop();
  }
  const g = boot({ sims: false });
  strongIn(g, "off");
  const s = play(g, 3000);
  assert.ok(Math.abs(s[0].goals - s[1].goals) < 250, "switched off: as the game does it");
  g.kernel.stop();
});

test("attributes: simulated games: attackers open a game, defenders close it, and nobody wins more often for it", () => {
  const rates = (g) => g.run("(function () { var r = simModel.rates(simCars(state, [1, 2, 3]), simCars(state, [4, 5, 6])); return [r.home, r.away]; })()");
  const g = boot();
  strongIn(g, null);
  const [h0, a0] = rates(g);
  for (const [key, more] of [["off", true], ["mec", true], ["pas", true], ["def", false], ["dem", false], ["com", false]]) {
    const x = boot();
    strongIn(x, key);
    const [h, a] = rates(x);
    assert.ok(more ? h > h0 * 1.01 : h < h0 * 0.99, `${key}: ${h} against ${h0}`);
    assert.ok(Math.abs(h / a - h0 / a0) < 1e-9, "the ratio of the two sides stays");
    x.kernel.stop();
  }
  g.kernel.stop();
  assert.deepEqual(Array.from(rates(g)), [1.5, 1.5], "stopped: the game's own model again");
});

test("attributes: a bot gets its player's, the user's own car none, and the switch takes them away", () => {
  const g = boot();
  g.styles.p2 = { main: "anticipate", plus: true, extra: [] };
  const p = g.state.players[1];
  assert.ok(g.api.forMatch(p).def > 4);
  assert.equal(Math.round(mean(g.api.values(p))), 80);
  g.state.userPlayerId = 2;
  assert.equal(g.api.forMatch(p), null);
  g.state.userPlayerId = null;
  g.kernel.settings.set("attributes", "matches", false);
  assert.equal(g.api.forMatch(p), null);
  g.kernel.stop();
});

test("the window's side of every plugin only uses the hooks the window has (attributes did not start: hooks.has is the main process's)", () => {
  const fs = require("fs");
  const path = require("path");
  const root = path.join(__dirname, "../core/plugins");
  const main = fs.readFileSync(path.join(__dirname, "../core/renderer/main.js"), "utf8");
  const given = new Set([...main.slice(main.lastIndexOf("    hooks: {"), main.lastIndexOf("    hooks: {") + 900).matchAll(/^ {6}(\w+): \(/gm)].map((m) => m[1]));
  assert.ok(given.has("around") && given.has("after") && given.has("before"));
  for (const id of fs.readdirSync(root)) {
    const file = path.join(root, id, "plugin.json");
    if (!fs.existsSync(file)) continue;
    for (const f of [].concat(JSON.parse(fs.readFileSync(file, "utf8")).renderer || [])) {
      const src = fs.readFileSync(path.join(root, id, f), "utf8");
      for (const m of src.matchAll(/\bctx\.hooks\.(\w+)\(/g)) assert.ok(given.has(m[1]), `${id}/${f}: ctx.hooks.${m[1]}() is not there in the window`);
    }
  }
});
