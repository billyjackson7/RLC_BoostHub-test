"use strict";

/**
 * Drops in the real Kernel with the real plugins that say what was played: training (weekly goals), ranked (a season's
 * end) and road-to-pro (a cup's place). Only the inventory is a stand-in, and the game itself (test/fixtures/road-lab.js).
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");

const PLUGINS = ["ranked", "road-to-pro", "training", "drops"];

async function start(o = {}) {
  const lab = await Lab.start({ live: true, plugins: PLUGINS });
  if (!o.none) {
    const item = { kind: "game", slot: "wheels", id: 1, grade: "uncommon" };
    lab.kernel.services.provide("inventory", "test", { mode: () => o.mode || "own", owns: () => false, add: () => ({ ok: true, twice: false }), items: () => [], worth: () => 100, pool: () => [item] });
  }
  lab.drops = () => ((((lab.state().rlcCore.plugins.drops || {}).data || {}).waiting || [])).map((x) => [x.grade, x.from]);
  return lab;
}
/** plays a small cup until the user is out: how "rl" loses the first series, "sim" goes on as far as it goes */
async function cup(lab, how) {
  let e = null;
  for (let day = 0; !e && day < 40; day++) {
    e = (await lab.view()).scene.events.find((x) => x.mode === 1 && !x.kind && x.state.code === "open" && !x.eligibility);
    if (!e) lab.advance();
  }
  assert.ok(e, "a cup to enter");
  assert.equal((await lab.act("cup", { type: "register", eventId: e.id })).ok, true);
  while (lab.state().currentDate < e.start) lab.advance();
  const said = [];
  lab.kernel.events.on("road-to-pro:cup", (x) => said.push(x));
  for (let n = 0; !said.length && n < 14; n++) {
    const en = lab.scene().entries[e.id];
    const r = await lab.act("cup", { type: "play", eventId: e.id, how, round: en.rounds.length, stageIdx: en.stageIdx });
    assert.equal(r.ok, true, JSON.stringify(r));
    if (how !== "rl") continue;
    const need = Math.floor(lab.state().fixtures.find((f) => f.id === r.fixtureId).bestOf / 2) + 1;
    lab.game.run(`applyUserResult(state, state.fixtures.find(function (f) { return f.id === ${r.fixtureId}; }), { homeWins: __v.length, awayWins: 0, games: __v })`, Array.from({ length: need }, () => ({ homeGoals: 2, awayGoals: 0 })));
    await new Promise((x) => setTimeout(x, 30));
  }
  assert.equal(said.length, 1, "said once");
  assert.equal(said[0].id, e.id);
  assert.ok(said[0].place >= 1);
  return said[0];
}

test("road to pro: a cup won in Rocket League gives its drops, a simulated one none", async () => {
  const lab = await start();
  await cup(lab, "sim");
  assert.deepEqual(lab.drops(), []);
  const c = await cup(lab, "rl");
  assert.equal(c.place, 1);
  const got = lab.drops();
  assert.ok(got.some(([, from]) => from === "series"), JSON.stringify(got));
  assert.deepEqual(got.filter(([, from]) => from === "cup"), [[c.small ? "very-rare" : "import", "cup"]]);
  lab.stop();
});

test("training: a weekly goal won at Heatseeker gives one drop", async () => {
  const lab = await start();
  const tr = lab.kernel.services.get("training");
  for (let i = 0; i < 5; i++) tr._applyHeat(lab.state(), "easy", { completed: true, for: 3, against: 1 });
  assert.deepEqual(lab.drops(), [["rare", "goal"]]);
  lab.stop();
});

test("ranked: the season's reward gives a drop when something of it was played, not for simulated games", async () => {
  const lab = await start();
  const said = [];
  lab.kernel.events.on("ranked:season-over", (x) => said.push(x));
  const season = async () => {
    lab.state().rlcCore.plugins.ranked.data.me.reward = { level: 3, wins: 0 };
    assert.equal((await lab.ranked("seasonNow")).ok, true);
  };
  await lab.ranked("queue", { mode: 2 });
  assert.ok((await lab.ranked("play", { how: "sim" })).ok);
  await season();
  assert.deepEqual([said.length, said[0].level, lab.drops()], [1, 3, []]);
  lab.kernel.events.emit("coop:friend-result", { kind: "ranked", match: "rk1", mode: 2, won: true, score: [2, 1], lines: [] });
  await season();
  assert.deepEqual(lab.drops(), [["rare", "ranked"]]);
  lab.stop();
});

test("without the inventory, or owning everything: the same evening leaves nothing behind", async () => {
  for (const o of [{ none: true }, { mode: "all" }]) {
    const lab = await start(o);
    await cup(lab, "rl");
    const tr = lab.kernel.services.get("training");
    for (let i = 0; i < 5; i++) tr._applyHeat(lab.state(), "easy", { completed: true, for: 3, against: 1 });
    await lab.ranked("seasonNow");
    assert.equal(lab.state().rlcCore.plugins.drops, undefined);
    lab.stop();
  }
});
