"use strict";

/** Who sits in a ranked lobby (core/plugins/ranked/lobby.js): streamers, clips against them, strangers who know the user. */

const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../core/plugins/ranked/lobby");

const dice = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

test("on air: only pros and creators with an audience, a creator far more often", () => {
  const rand = dice(5);
  const people = [{ kind: "p", key: "p1", followers: 400000 }, { kind: "c", key: "c1", followers: 400000 }, { kind: "a", key: "a1" }, { kind: "p", key: "p2", followers: 100 }];
  const n = {};
  for (let i = 0; i < 3000; i++) for (const [k, v] of Object.entries(B.onAir(people, rand))) (n[k] = (n[k] || 0) + 1), assert.ok(v >= 20 && v < 40000);
  assert.deepEqual(Object.keys(n).sort(), ["c1", "p1"]);
  assert.ok(n.p1 / 3000 > 0.08 && n.p1 / 3000 < 0.16);
  assert.ok(n.c1 > n.p1 * 2);
  assert.deepEqual(B.onAir(people, rand, 0), {});
});

test("a clip brings an unknown at most 100, more than that at most 150; a star 300 and 400", () => {
  const top = (fans, o) => B.gain({ fans, viewers: 1e6, dice: 1, ...o }).fans;
  const clip = { won: true, line: { goals: 1 }, score: [2, 1] }, cooked = { won: true, line: { goals: 4 }, score: [6, 1] };
  assert.deepEqual([top(300, clip), top(300, cooked)], [100, 150]);
  assert.ok(top(900000, clip) <= 300 && top(900000, clip) > 250);
  assert.ok(top(900000, cooked) <= 400 && top(900000, cooked) > 350);
  assert.equal(B.gain({ ...clip, fans: 300, viewers: 30, dice: 0 }).kind, "clip");
  assert.ok(B.gain({ ...clip, fans: 300, viewers: 30, dice: 0 }).fans < 50, "thirty people are no crowd");
  assert.equal(B.gain({ won: false, line: { goals: 0 }, score: [0, 3], fans: 1, viewers: 9000, dice: 1 }), null);
  assert.equal(B.gain({ won: true, line: null, score: [3, 2], fans: 1, viewers: 9000, dice: 1 }), null, "nothing of one's own to clip");
});

test("a stranger who knows the user: only with a name of one's own, never a pro", () => {
  const rand = dice(9);
  const opps = [{ kind: "p", key: "p1", name: "zen" }, { kind: "a", key: "a1", name: "lukas" }];
  let n = 0;
  for (let i = 0; i < 2000; i++) {
    assert.equal(B.fan(opps, 500, rand), null);
    const f = B.fan(opps, 60000, rand);
    if (f) n++, assert.equal(f.key, "a1"), assert.ok(Math.abs(f.form) === 1.5);
  }
  assert.ok(n > 120 && n < 300);
});
