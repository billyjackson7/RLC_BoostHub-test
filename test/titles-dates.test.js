"use strict";
// RLCS History has no titles from the future (issue 105): since when a title exists, and what a career offers of them

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const D = require("../core/plugins/titles/dates");
const logic = require("../core/plugins/titles/logic");
const R = require("../core/plugins/titles/rewards");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { tempDir } = require("./fixtures/temp");

const cat = logic.indexCatalog(require("../core/plugins/titles/rl-titles.json"));
const on = (id) => D.since(id, cat.byId.get(id)[1]);

test("titles in time: the year or the season in a title says since when it exists", () => {
  for (const [id, from, to] of [
    ["XP_Veteran", "2015-01-01", "2015-12-31"],
    ["XP_EliteChallenger", "2018-08-01", "2018-10-31"], // the levels past 75
    ["RLCS_01_World_Champion", "2016-08-01", "2016-08-31"],
    ["Season2GrandChampion", "2016-06-01", "2016-07-31"], // the reward at the end of the season
    ["RLCS_05_World_Champion", "2018-06-01", "2018-06-30"],
    ["RP1_BallChaser", "2018-09-01", "2018-09-30"],
    ["AutoTour_01_Bronze_1", "2020-09-01", "2020-09-30"],
    ["RLCS_21_22_World_Champion", "2022-08-01", "2022-08-31"],
    ["RLCS_2024_Major_1_Champion", "2024-03-01", "2024-04-30"],
    ["S31_SuperSonic_Legend", "2025-02-01", "2025-04-30"], // "S17" on the label
    ["Pentathlon_19_Gold_1", "2025-06-01", "2025-07-31"],
    ["I'm_Zen", D.TODAY, D.TODAY], // says nothing: one of today
  ]) assert.ok(cat.byId.has(id) && on(id) >= from && on(id) <= to, `${id}: ${cat.byId.has(id) ? on(id) : "not in the catalog"}`);
});

test("titles in time: every title has a day, and no day has fewer than the one before", () => {
  for (const [id, text] of cat.titles) assert.match(D.since(id, text), /^20[12]\d-\d\d-\d\d$/, id);
  let had = 0;
  for (const day of ["2016-03-12", "2017-02-01", "2019-01-01", "2020-12-01", "2023-01-01", "2026-12-31"]) {
    const then = D.catalogOn(cat, day);
    assert.ok(then.titles.length > had, day);
    assert.equal(then.byId.size, then.titles.length);
    had = then.titles.length;
    // a title that names a later year is never there
    const late = then.titles.filter((x) => Number((/(20[1-3]\d)/.exec(x[0] + " " + x[1]) || [0, 0])[1]) > Number(day.slice(0, 4)));
    assert.deepEqual(late, [], day);
    // and a lobby finds its titles among them, or wears none
    const pools = R.lobbyPools(then);
    for (let tier = 0; tier <= 21; tier++)
      for (let i = 0; i < 12; i++) {
        const t = R.lobbyTitle(`player ${i}`, tier, pools, "en", { mmr: 900 + tier * 60, peakMmr: 900 + tier * 70 });
        if (t && !t.text) assert.ok(then.byId.has(t.id), `${day}, tier ${tier}: ${t.id}`);
      }
  }
});

test("titles in time: a career of 2016 offers and wears none of today, every other career all of them", async (t) => {
  const base = tempDir("rlc-td-");
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  fs.cpSync(path.join(__dirname, "..", "core", "plugins", "titles"), path.join(base, "builtin", "titles"), { recursive: true });
  const me = { id: 1, name: "nova", teamId: 0, isUser: true, titles: [] };
  const state = { mode: "player", season: 1, startDate: "2016-03-12", currentDate: "2016-03-12", userTeamId: 0, userPlayerId: 1, teams: [{ id: 0, name: "Club", playerIds: [1] }], players: [me], fixtures: [], historical: { version: 2 } };
  const scope = (globals) => {
    const box = vm.createContext(globals);
    return (code, value) => ((box.__v = value), vm.runInContext(code, box));
  };
  const titles = scope({ TIER: {}, KINDS: {}, best: () => null, choices: () => [], chosen: () => null, describe: () => null, give() {}, seasonYear: () => 2016, keyOf: (n) => n });
  const main = scope({ state, saveState() {}, snapshot: () => ({ career: state }) });
  const logger = new Logger({ console: false });
  const kernel = new Kernel({ coreVersion: "0.3.0", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger, pluginDirs: [{ path: path.join(base, "builtin"), source: "builtin" }] });
  new GameAdapter({ kernel, scopes: { main, titles, league: scope({ playerById: (s, id) => s.players.find((p) => p.id === id) }) }, engine: { advance: () => ({}) }, logger: logger.child("game") }).attach();
  kernel.start();
  t.after(() => kernel.stop());
  kernel.events.emit("game:career-loaded", { state, type: "player" });
  const find = async (q) => (await kernel.invoke("titles", "catalog", { q, limit: 200 })).items.map((x) => x.id);
  const pick = async (id) => (await kernel.invoke("titles", "pick", { playerId: 1, key: "rl:" + id })).ok;

  assert.deepEqual(await find("2026"), []);
  assert.ok((await find("veteran")).includes("XP_Veteran"));
  assert.equal(await pick("RLCS_2026_Major_1_Champion"), false);
  assert.equal(await pick("RLCS_01_World_Champion"), false, "not before the finals of Season 1");
  state.currentDate = "2016-09-01";
  assert.equal(await pick("RLCS_01_World_Champion"), true, "and after them it is there");

  delete state.historical;
  assert.ok((await find("2026")).length > 10, "a normal career has every title");
  assert.equal(await pick("RLCS_2026_Major_1_Champion"), true);
});
