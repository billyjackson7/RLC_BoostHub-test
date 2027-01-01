"use strict";

/** How the bots feel, as the hub keeps it over a series (core/plugins/bot-tuning/mood.js; relay/test_mood.py has the match). */

const test = require("node:test");
const assert = require("node:assert/strict");
const makeMood = require("../core/plugins/bot-tuning/mood");

function match() {
  const m = makeMood();
  let at = 1000;
  for (const [n, my] of [["Mate", true], ["Zen", false], ["Vatira", false]]) m.seen("7", n, my);
  return {
    m,
    go: (type, o = {}, wait = 30000) => m.feed({ type, at: (at += wait), ...o }),
  };
}

test("an equaliser at 0:00 and kickoff goals in a row tip the other side over, and it is told once", () => {
  const { m, go } = match();
  go("kickoff");
  assert.deepEqual(go("goal", { my: true, player: "You", left: 0, score: [1, 1] }), []);
  assert.ok(m.of("Zen") < -30 && m.of("Mate") > 10);
  const told = [...go("goal", { my: true, player: "You", left: 200, score: [2, 1] }, 9000), ...go("goal", { my: true, player: "You", left: 190, score: [3, 1] }, 9000)];
  assert.deepEqual(told.filter((x) => !x.my).map((x) => [x.name, x.state]), [["Zen", "tilt"], ["Vatira", "tilt"]]);
  assert.equal(go("goal", { my: true, player: "You", left: 100, score: [4, 1] }).filter((x) => !x.my).length, 0);
});

test("the next game of the series starts with a part of it, another match with nothing", () => {
  const { m, go } = match();
  for (let i = 1; i < 6; i++) go("goal", { my: true, player: "[ABC] You", left: 100, score: [i, 0] });
  const before = m.of("Zen");
  assert.ok(m.points("Zen") < 0 && m.points("Zen") >= -2);
  assert.ok(m.points("Mate") > 0 && m.points("Mate") <= 2);
  m.between();
  assert.ok(m.of("Zen") > before && m.of("Zen") < 0);
  m.seen("7", "Zen", false);
  assert.ok(m.starts().Zen < 0, "the same match goes on");
  m.seen("8", "Zen", false);
  assert.deepEqual(m.starts(), {});
  assert.equal(m.points("Zen"), 0);
});

test("three demolitions in a row annoy, a goal of its own is medicine; odd events do nothing", () => {
  const { m, go } = match();
  for (let i = 0; i < 3; i++) go("demo", { my: true, player: "You", victim: "Zen" });
  assert.ok(m.of("Zen") <= -28);
  go("goal", { my: false, player: "Zen", left: 100, score: [0, 1] });
  assert.ok(m.of("Zen") > -5);
  assert.deepEqual([m.feed(null), m.feed({}), m.feed({ type: "goal" })].flat().length, 0);
});
