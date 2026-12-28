"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../core/plugins/ranked/rating");
const W = require("../core/plugins/ranked/world");
const PL = require("../core/plugins/ranked/playlists");
const X = require("../core/plugins/ranked/extra");

const pros = (n) => Array.from({ length: n }, (_, k) => ({ id: k + 1, rating: 50 + (k % 45), name: `Pro ${k + 1}` }));
const worldOf = (o = {}) => W.seedWorld({ seed: "extra", size: "normal", today: "2026-03-01", season: 1, pros: pros(200), top: "real", ...o });

test("extra modes: the playlists have Rocket League's team sizes, limits for all 22 ranks, and nobody sees one without a bot", () => {
  assert.deepEqual(Object.fromEntries(PL.LISTS.map((p) => [p.id, p.size])), { rumble: 3, heatseeker: 2, hoops: 2, dropshot: 3 });
  for (const p of PL.LISTS) {
    assert.equal(p.bounds.length, R.TIERS.length, p.id);
    for (let i = 1; i < p.bounds.length; i++) assert.ok(p.bounds[i] > p.bounds[i - 1], `${p.id} ${i}`);
    for (let i = 0; i < R.TIERS.length; i++) assert.equal(R.rankOf(p.bounds[i], p.id).i, i, `${p.id}: rank ${i} starts at its limit`);
  }
  assert.deepEqual(PL.open().map((p) => p.id), PL.LISTS.filter((p) => p.bots).map((p) => p.id));
  assert.ok(!PL.open().some((p) => p.id === "hoops" || p.id === "dropshot"), "no bot yet: not shown");
});

test("extra modes: the usual playlists keep their limits, and an old rank system does not touch the extra modes", () => {
  assert.equal(R.rankOf(1435, 3).i, R.GC1);
  assert.equal(R.rankOf(1195, "rumble").i, R.GC1);
  R.useSystem("nothing");
  assert.equal(R.rankOf(1303, "heatseeker").i, R.SSL);
  R.useSystem(null);
});

test("extra modes: a level keeps its rank on the way to the mode's MMR and back", () => {
  for (const p of PL.LISTS) {
    for (let i = 0; i < R.TIERS.length; i++) assert.equal(X.fromUsual(p, R.BOUNDS.team[i]), p.bounds[i]);
    for (const v of [300, 900, 1500, 1860, 2300]) assert.ok(Math.abs(X.toUsual(p, X.fromUsual(p, v)) - v) <= 3, `${p.id} ${v}`);
  }
});

test("extra modes: the ladder is a part of the ranked world, always the same one, and leaves the world alone", () => {
  const w = worldOf();
  const before = JSON.stringify(W.pack(w));
  for (const p of PL.open()) {
    const a = X.ladderOf(w, p);
    const list = W.ladder(a, p.size);
    assert.deepEqual(list, W.ladder(X.ladderOf(w, p), p.size), "the same each time");
    const all = W.ladder(w, p.size).length;
    assert.ok(list.length > all * (p.plays - 0.08) && list.length < all * (p.plays + 0.08), `${p.id}: ${list.length} of ${all}`);
    assert.ok(list.length > X.TOP * 2, "more than the leaderboard");
    assert.ok(R.rankOf(list[0].mmr, p.id).i === R.SSL, "the best of the mode is a Supersonic Legend");
    assert.ok(list[0].mmr < p.bounds[21] + 500, `${p.id}: #1 at ${list[0].mmr}`);
    // not simply the order of normal ranked
    const usual = W.ladder(w, p.size).slice(0, 10).map((e) => e.key);
    assert.notDeepEqual(list.slice(0, 10).map((e) => e.key), usual);
  }
  assert.equal(JSON.stringify(W.pack(w)), before);
});

test("extra modes: a match is made from the mode's ladder, near the user's MMR", () => {
  const w = worldOf();
  for (const p of PL.open()) {
    const a = X.ladderOf(w, p);
    for (const mmr of [p.bounds[13], p.bounds[17], p.bounds[20]]) {
      const m = W.makeMatch(a, p.size, mmr, W.rng(`m${mmr}`), { salt: "1", searching: 0.3 });
      assert.equal(m.mates.length, p.size - 1);
      assert.equal(m.opps.length, p.size);
      const gap = Math.abs(R.avg([...m.mates, ...m.opps].map((e) => e.mmr)) - mmr);
      assert.ok(gap < 160, `${p.id} at ${mmr}: ${gap}`);
    }
  }
});

test("extra modes: places up to 100, none below; the reset keeps ranked's rule", () => {
  const w = worldOf();
  const p = PL.get("rumble");
  const a = X.ladderOf(w, p);
  const list = W.mmrs(a, p.size);
  assert.equal(X.placeOf(a, p.size, list[0] + 5), 1);
  assert.equal(X.placeOf(a, p.size, list[9]), 10);
  assert.equal(X.placeOf(a, p.size, list[150]), null);
  assert.equal(X.resetOf(p, 1000), 1000, "below Grand Champion nothing changes");
  assert.equal(X.resetOf(p, 1495), 1435);
  assert.equal(X.resetOf(p, 1495, "none"), 1495);
  assert.equal(R.rankOf(X.resetOf(p, 1900, "strong"), "rumble").i, R.GC1 + 1);
});

test("extra modes: a better rank and a harder difficulty make a better bot of ours, over the whole scale", () => {
  const professional = [52.1, 54.1, 56.1, 58.8, 61.3, 71.4, 74.1].map(X.skillOf);
  for (let i = 1; i < professional.length; i++) assert.ok(professional[i] > professional[i - 1]);
  assert.ok(professional[0] > 0.1 && professional[6] > 0.6 && professional[6] < 0.8);
  assert.equal(X.skillOf(40), 0, "Beginner");
  assert.equal(X.skillOf(97.7), 1, "Legendary");
});

test("extra modes: a season of them alone: only the mode's numbers are in it, the reward level by ranked's rule", () => {
  const u = W.newUser();
  const p = PL.get("heatseeker");
  const m = W.userMode(u, p.id);
  m.mmr = 1000;
  for (let i = 0; i < 25; i++) W.applyUserGame(u, p.id, { won: true, teamMmr: m.mmr, oppMmr: m.mmr, placements: 10, streak: "off", rewardWins: 10 });
  assert.ok(R.placement(m.placed, 10).done && u.reward.level >= 0, "fifteen wins once placed: a level");
  const e = W.userSeasonEnd(u, 3, { heatseeker: 40 }, 10, null, false, "real", PL.LISTS.map((x) => x.id));
  assert.deepEqual(Object.keys(e.m), ["heatseeker"]);
  assert.ok(e.rewards.some((r) => r.kind === "top100" && r.mode === "heatseeker"));
  assert.equal(m.placed, 0);
});
