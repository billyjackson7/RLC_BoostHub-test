"use strict";
const { test } = require("node:test");
const assert = require("node:assert");
const { SHOTS } = require("../core/plugins/ingame/scene");
const art = require("../core/plugins/live-meta-politics/bounty-art");
const { BOUNTY_CATALOG } = require("../core/plugins/live-meta-politics/model");

test("the way from the garage into the shop is a flight, not a blink: the same spot, the car looks the same way", () => {
  const way = (s) => ((((s.yaw + s.front) % 360) + 360) % 360);
  for (const id of ["shop", "shopSide", "shopRear", "shopTop"]) {
    const [a, b] = [SHOTS.garage, SHOTS[id]];
    assert.deepEqual([b.x, b.y], [a.x, a.y]);
    assert.ok(Math.abs(way(a) - way(b)) < 1, `${id}: ${way(a)} ${way(b)}`);
    assert.ok(b.carX > a.carX + 0.4, "it moves to the right");
  }
});

test("every bounty has a picture of its own kind", () => {
  assert.ok(BOUNTY_CATALOG.length > 5);
  for (const b of BOUNTY_CATALOG) assert.ok(art.KINDS.includes(b.metric), b.metric);
});
