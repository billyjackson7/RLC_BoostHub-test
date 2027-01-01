"use strict";

/** the little pictures of the decals in the garage's lists (car-presets/small-pics.js) */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const SMALL = require("../core/plugins/car-presets/small-pics");
const png = require("../core/plugins/car-presets/png");
const { tempDir } = require("./fixtures/temp");

const quiet = { info() {}, warn() {} };
/** red on the left, blue on the right, and noise in it */
function picture(side) {
  const px = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) px.set(i % side < side / 2 ? [200 + (i * 7919) % 40, 10, 10, 255] : [10, 10, 200 + (i * 7919) % 40, 255], i * 4);
  return png.encode(side, side, px);
}

test("a picture of five megabytes becomes a little one with the same colours", () => {
  const big = picture(2048), small = Buffer.from(SMALL.work(big));
  assert.deepEqual([png.size(small).w, png.size(small).h], [160, 160]);
  assert.ok(small.length < 20000, String(small.length));
  const px = png.pixels(small, 160); // (blue first)
  assert.ok(px[2] > 200 && px[0] < 20 && px[159 * 4] > 200 && px[159 * 4 + 2] < 20);
});

test("made once in the background, kept for the next start, told when they are there", async (t) => {
  const dir = tempDir("rlcc-small-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let reads = 0, told;
  const there = new Promise((r) => (told = r));
  const a = SMALL.create({ dir: () => dir, log: quiet, done: () => told(null) });
  const read = () => (reads++, picture(256));
  assert.deepEqual([a.of("one", read), a.of("two", read), a.of("one", read)], [null, null, null]);
  await there;
  assert.match(String(a.of("one", read)), /^data:image\/png;base64,/);
  assert.ok(a.of("two", read));
  assert.equal(reads, 2);
  const b = SMALL.create({ dir: () => dir, log: quiet });
  assert.equal(b.of("one", read), a.of("one", read));
  assert.equal(reads, 2, "not made again after a restart");
});

test("a damaged one is left out and asked for only once", async (t) => {
  const dir = tempDir("rlcc-small-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let reads = 0, told;
  const there = new Promise((r) => (told = r));
  const a = SMALL.create({ dir: () => dir, log: quiet, done: () => told(null) });
  const read = () => (reads++, Buffer.from("no picture"));
  a.of("x", read);
  await there;
  assert.equal(a.of("x", read), null);
  assert.equal(reads, 1);
});
