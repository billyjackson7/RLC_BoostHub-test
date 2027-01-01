"use strict";
// The limits of the ranks and their divisions (core/plugins/ranked/limits.js): one table, and everybody reads it.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const LIM = require("../core/plugins/ranked/limits");
const R = require("../core/plugins/ranked/rating");
const PL = require("../core/plugins/ranked/playlists");
const Road = require("../core/plugins/road-to-pro/ranks");

const CORE = path.join(__dirname, "..", "core");
const named = (mmr, mode) => R.rankName(R.rankOf(mmr, mode), "en", true);

test("rank limits: 1,601 MMR in 2v2 is Grand Champion II Div II, as in Rocket League (Ripss)", () => {
  assert.equal(named(1601, 2), "Grand Champion II · Div II");
  assert.equal(named(1599, 2), "Grand Champion II · Div I");
  assert.equal(Road.rankInfo(1601, 2).full, "Grand Champion II · Div II", "Road to Pro says the same");
  // the first MMR of some divisions, as the trackers have them (docs/research/rank-divisions-today.md)
  for (const [mmr, mode, want] of [
    [1638, 2, "Grand Champion II · Div III"], [1677, 3, "Grand Champion II · Div IV"], [1460, 2, "Grand Champion I · Div II"], [1744, 3, "Grand Champion III · Div II"], [1832, 2, "Grand Champion III · Div IV"],
    [1095, 2, "Champion I · Div II"], [1162, 3, "Champion I · Div IV"], [835, 2, "Diamond I · Div I"], [844, 2, "Diamond I · Div II"], [1180, 1, "Grand Champion I · Div II"], [995, 1, "Champion I · Div I"],
  ]) {
    assert.equal(named(mmr, mode), want);
    assert.notEqual(named(mmr - 1, mode), want, `${mmr} is the first`);
  }
});

test("rank limits: every table has 22 ranks in order, each with four divisions that begin one after the other", () => {
  for (const [name, table] of [["team", LIM.TEAM], ["solo", LIM.SOLO], ...PL.LISTS.map((p) => [p.id, p.limits])]) {
    assert.equal(table.length, 22, name);
    table.forEach((row, i) => assert.equal(row.length, i < 21 ? 4 : 1, `${name} ${i}`));
    const all = table.flat();
    for (let k = 1; k < all.length; k++) assert.ok(all[k] > all[k - 1], `${name}: ${all[k - 1]} < ${all[k]}`);
  }
  for (const p of PL.LISTS) assert.deepEqual(p.bounds, LIM.starts(p.limits));
});

test("rank limits: the ranks that titles, rewards, cups and Discord roles ask for did not move", () => {
  const at = (name) => R.BOUNDS.team[["d1", "d2", "d3", "c1", "c2", "c3", "gc1", "gc2", "gc3", "ssl"].indexOf(name) + 12];
  assert.deepEqual(["d1", "c1", "c2", "c3", "gc1", "gc2", "gc3", "ssl"].map(at), [835, 1075, 1195, 1315, 1435, 1575, 1715, 1860]);
  assert.deepEqual(R.BOUNDS.solo.slice(16), [1050, 1110, 1170, 1230, 1290, 1350]);
});

test("rank limits: a running career keeps its rank, only where the real limits are a few points higher is it the division below", () => {
  const was = {
    team: [0, 160, 225, 290, 350, 410, 470, 530, 590, 655, 715, 775, 835, 915, 995, 1075, 1195, 1315, 1435, 1575, 1715, 1860],
    solo: [0, 150, 210, 270, 330, 390, 450, 510, 570, 630, 690, 750, 810, 870, 930, 990, 1050, 1110, 1170, 1230, 1290, 1350],
  };
  for (const [mode, old] of [[1, was.solo], [2, was.team], [3, was.team]])
    for (let mmr = 0; mmr < 2000; mmr++) {
      const before = old.filter((b) => b <= mmr).length - 1;
      const now = R.rankOf(mmr, mode);
      if (now.i === before) continue;
      assert.deepEqual([now.i, now.div], [before - 1, 4], `${mmr} in ${mode}`);
      assert.ok(mmr - old[before] < 15 && mmr < (mode === 1 ? 995 : 595), `${mmr} in ${mode}: only low and only just`);
    }
});

test("rank limits: everybody reads the one table, nobody has a copy", () => {
  // the row of numbers every copy would have; the old rank systems (eras.js) have their own
  const copy = /1075,\s*1195,\s*1315,\s*1435|990,\s*1050,\s*1110,\s*1170/;
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : e.name.endsWith(".js") ? [path.join(dir, e.name)] : []));
  assert.deepEqual(walk(CORE).filter((f) => copy.test(fs.readFileSync(f, "utf8"))).map((f) => path.relative(CORE, f)), []);
  for (const mode of [1, 2, 3])
    for (let mmr = 1; mmr < 2000; mmr += 1) {
      const a = R.rankOf(mmr, mode), b = Road.rankInfo(mmr, mode);
      assert.deepEqual([b.tier, a.i === R.SSL ? 0 : b.div], [a.i, a.div], `${mmr} in ${mode}`);
    }
});

test("rank limits: the window has the table under RLC.rankLimits", () => {
  const { coreRendererModules } = require("../core/kernel/bundle");
  assert.ok(coreRendererModules(CORE).some((m) => m.id === "plugins/ranked/limits"));
  assert.match(fs.readFileSync(path.join(CORE, "renderer", "main.js"), "utf8"), /RLC\.rankLimits = require\("\.\.\/plugins\/ranked\/limits"\)/);
  // without Node, as in the window: Road to Pro's file takes it from there
  const vm = require("vm");
  const ctx = {};
  vm.runInNewContext(fs.readFileSync(path.join(CORE, "plugins", "road-to-pro", "ranks.js"), "utf8"), { ctx, RLC: { rankLimits: LIM }, module: { exports: {} } });
  assert.equal(ctx.roadRanks.rankInfo(1601, 2).short, "GC2 Div II");
});
