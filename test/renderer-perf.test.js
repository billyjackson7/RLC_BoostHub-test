"use strict";
// What keeps the window quick: refreshes that are shared, long lists that hold only the rows in sight, the MMRs of a
// ladder without the ladder.

const test = require("node:test");
const assert = require("node:assert/strict");
const { sharedRun } = require("../core/renderer/shared-run");
const { offsets, rowAt, rangeOf } = require("../core/renderer/windowed");
const { Lru } = require("../core/renderer/measure");
const W = require("../core/plugins/ranked/world");

test("refresh: many who ask at once share one run after the one under way, and nobody gets an old one", async () => {
  const once = sharedRun();
  let change = 0;
  let runs = 0;
  const run = async () => {
    runs++;
    const seen = change;
    await new Promise((r) => setTimeout(r, 5));
    return seen;
  };
  const first = once(run);
  await Promise.resolve();
  const later = [1, 2, 3, 4].map((n) => ((change = n), once(run)));
  assert.equal(await first, 0);
  assert.deepEqual(await Promise.all(later), [4, 4, 4, 4], "the shared run began after the last change");
  assert.equal(runs, 2);
  runs = 2;
  const together = [once(run), once(run), once(run)];
  await Promise.all(together);
  assert.equal(runs, 3, "asked in the same breath: one run for all");
  runs = 2;
  change = 5;
  assert.equal(await once(run), 5, "and it starts anew when nothing runs");
  assert.equal(runs, 3);
});

test("refresh: one that fails tells those who asked for it and does not stop the next", async () => {
  const once = sharedRun();
  const bad = once(async () => {
    throw new Error("no career");
  });
  bad.catch(() => {});
  await Promise.resolve(); // it is under way
  const good = once(async () => "ok");
  await assert.rejects(bad, /no career/);
  assert.equal(await good, "ok");
  assert.equal(await once(async () => "again"), "again");
});

test("long lists: the rows for every place in the list, with rows of different heights", () => {
  const tops = offsets([80, 80, 50, 80, 80]);
  assert.deepEqual(tops, [0, 80, 160, 210, 290, 370]);
  assert.deepEqual([0, 79, 80, 209, 210, 9999].map((y) => rowAt(tops, y)), [0, 0, 1, 2, 3, 4]);
  assert.deepEqual(rangeOf(tops, 0, 100, 0), [0, 2]);
  const long = offsets(Array(200).fill(80));
  assert.deepEqual(rangeOf(long, 0, 560, 8), [0, 16]);
  assert.deepEqual(rangeOf(long, 8000, 560, 8), [92, 116]);
  assert.deepEqual(rangeOf(long, 99999, 560, 8), [191, 200], "past the end: the last rows");
  assert.deepEqual(rangeOf(offsets([]), 0, 560, 8), [0, 0]);
  for (let y = 0; y < 16000; y += 37) {
    const [a, b] = rangeOf(long, y, 560, 8);
    assert.ok(a * 80 <= y && b * 80 >= Math.min(16000, y + 560) && b - a <= 25, `no gap at ${y}`);
  }
});

test("ranked: the MMRs of a ladder are the ladder's own, for the world and for one region", () => {
  const pros = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, rating: 60 + (i % 40), region: ["eu", "na", "sam"][i % 3], age: 20 }));
  const world = W.seedWorld({ seed: "perf", size: "small", today: "2026-01-10", season: 1, pros });
  for (const mode of [1, 2, 3]) assert.deepEqual(W.mmrs(world, mode), W.ladder(world, mode).map((e) => e.mmr));
  assert.ok(W.mmrs(world, 2).length > 100);
  const eu = (e) => e.kind === "r" && e.region === "eu";
  assert.deepEqual(W.mmrs(world, 3, eu), W.ladder(world, 3).filter(eu).map((e) => e.mmr));
  world.only = new Set([1, 2, 3]); // without free agents
  assert.deepEqual(W.mmrs(world, 2), W.ladder(world, 2).map((e) => e.mmr));
});

test("measured texts: asked once, a bounded list, the one not used for the longest goes first", () => {
  const seen = new Lru(3);
  let asked = 0;
  const get = (k) => seen.get(k, () => (asked++, k.toUpperCase()));
  assert.deepEqual(["a", "b", "c", "a"].map(get), ["A", "B", "C", "A"]);
  assert.equal(asked, 3);
  get("d"); // "b" goes: "a" was used after it
  assert.equal(seen.map.size, 3);
  get("a");
  assert.equal(asked, 4);
  get("b");
  assert.equal(asked, 5);
  seen.clear();
  assert.equal(seen.map.size, 0);
});
