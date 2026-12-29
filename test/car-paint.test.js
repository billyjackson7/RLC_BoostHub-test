"use strict";

// Designs painted around the car (car-presets/car-paint.js) and the ones that come with BoostHub (free-decals/paints).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const C = require("../core/plugins/car-presets/car-paint");
const png = require("../core/plugins/car-presets/png");
const wraps = require("../core/plugins/car-presets/wraps");

const { tempDir } = require("./fixtures/temp");

const HOME = path.join(__dirname, "../core/plugins/free-decals/paints");
const quiet = { info() {}, warn() {}, error() {} };

/** a car like a shoe box: right, left, top, front and back, each a square of its own on the picture */
function shoeBox() {
  const position = [], normal = [], uv = [], index = [];
  const wall = (corners, n, u, v) => {
    const at = position.length / 3;
    corners.forEach((p, i) => {
      position.push(...p);
      normal.push(...n.map((x) => x * 127));
      uv.push(u + [0, 0.25, 0.25, 0][i], v + [0, 0, 0.25, 0.25][i]);
    });
    index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  const [b, f, lo, hi, w] = [-50, 60, 0, 30, 35];
  wall([[b, hi, w], [f, hi, w], [f, lo, w], [b, lo, w]], [0, 0, 1], 0, 0);
  wall([[f, hi, -w], [b, hi, -w], [b, lo, -w], [f, lo, -w]], [0, 0, -1], 0.3, 0);
  wall([[b, hi, -w], [f, hi, -w], [f, hi, w], [b, hi, w]], [0, 1, 0], 0.6, 0);
  wall([[f, hi, w], [f, hi, -w], [f, lo, -w], [f, lo, w]], [1, 0, 0], 0, 0.3);
  wall([[b, hi, -w], [b, hi, w], [b, lo, w], [b, lo, -w]], [-1, 0, 0], 0.3, 0.3);
  return { position: Float32Array.from(position), normal: Int8Array.from(normal), uv: Float32Array.from(uv), index: Uint32Array.from(index) };
}

test("every wall of the car gets its own part of the drawing, the right way round", () => {
  assert.deepEqual([...C.views(shoeBox())], [0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  // the drawing says of every point where it is: red how far right, green how far down, blue which picture
  const sheet = (blue) => {
    const px = Buffer.alloc(2048 * 2048 * 4, 255);
    for (let y = 0, o = 0; y < 2048; y++) for (let x = 0; x < 2048; x++, o += 4) (px[o] = blue), (px[o + 1] = y >> 3), (px[o + 2] = x >> 3);
    return px;
  };
  const out = C.paint(shoeBox(), sheet(0), sheet(200));
  const at = (u, v) => {
    const o = (Math.round(v * 2048) * 2048 + Math.round(u * 2048)) * 4;
    return [out[o + 2] * 8, out[o + 1] * 8, out[o]];
  };
  const near = (u, v, view, x, y, z) => {
    const want = C.project(view, x, y, z, [0, 0, 0]);
    const got = at(u, v);
    assert.equal(got[2], want[0] ? 200 : 0);
    assert.ok(Math.abs(got[0] - want[1]) < 20 && Math.abs(got[1] - want[2]) < 20, `${got} is not ${want}`);
  };
  near(0.05, 0.05, 0, -28, 24, 35);
  near(0.35, 0.05, 1, 38, 24, -35);
  near(0.65, 0.05, 2, -28, 30, -21);
  near(0.05, 0.35, 3, 60, 24, 21);
  near(0.35, 0.35, 4, -50, 24, -21);
  // on both sides one reads from left to right
  assert.ok(at(0.2, 0.1)[0] > at(0.05, 0.1)[0] && at(0.5, 0.1)[0] > at(0.35, 0.1)[0]);
  // a little beyond the edge there is the same colour, far away nothing
  assert.ok(at(0.253, 0.1)[0] > 0);
  assert.deepEqual(at(0.9, 0.9), [0, 0, 0]);
  const file = C.toPng(out, 2048);
  assert.deepEqual(png.check(file, 2048), { w: 2048, h: 2048, alpha: false });
  assert.ok(png.pixels(file, 2048).equals(out), "nothing is lost in the file");
});

test("the designs that come with BoostHub: whole, for the Octane and the Fennec, some of them move", () => {
  const all = C.list(HOME, () => null, { warn: (m) => assert.fail(m) });
  const names = fs.readdirSync(HOME);
  // (what moves is there standing still as well: the static drop)
  const still = all.filter((d) => d.key.endsWith(C.STILL));
  assert.equal(all.length, names.length * 2 + still.length);
  assert.ok(still.every((d) => !d.anim && !d.rla && / Static$/.test(d.name)) && still.length === all.filter((d) => d.anim).length);
  assert.equal(new Set(all.map((d) => d.id)).size, all.length);
  assert.equal(new Set(all.map((d) => d.hash)).size, all.length);
  for (const d of all) {
    assert.match(d.id, /^[a-f0-9]{16}$/);
    assert.match(d.hash, wraps.HASH);
    assert.deepEqual(png.size(d.thumb()), { w: 256, h: 256 });
    assert.ok([23, 4284].includes(d.body));
  }
  for (const n of names) for (const f of ["sides.png", "top.png"]) png.check(fs.readFileSync(path.join(HOME, n, f)), 2048);
  const moving = all.filter((d) => d.anim && d.body === 23).map((d) => d.name).sort();
  assert.deepEqual(moving, ["Great Wave", "Katana", "Neon Rain", "Oni", "Petalfall", "Red Storm"]);
});

test("in the library: worn, moving, all small pictures stay, and painted once", (t) => {
  const dir = tempDir("rlcc-paint-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  let asked = 0;
  const make = () => wraps.create({ dir, log: quiet, gifts: () => C.list(HOME, (body) => (asked++, body === 23 ? shoeBox() : null), quiet) });
  const lib = make();
  const list = lib.list();
  const thumbs = list.map((d) => lib.file(d.id, "thumb.png"));
  assert.ok(thumbs.length > 12 && thumbs.every((f) => fs.existsSync(f)), "more than the few big files that are kept");
  const wave = list.find((d) => d.name === "Great Wave" && d.body === 23);
  assert.deepEqual([wave.anim, wave.from, lib.made(wave.id), lib.designed(wave.hash)], [true, "design", false, null]);
  const file = lib.unpacked(wave.hash);
  assert.equal(fs.statSync(file).size, 12 + 2048 * 2048 * 4);
  const moves = fs.readFileSync(lib.animated(wave.hash));
  assert.equal(moves.toString("latin1", 0, 4), "RLA1");
  assert.ok(moves.subarray(moves.length - 1024 * 1024 * 4).some((v) => v > 0), "it shows somewhere");
  assert.ok(thumbs.every((f) => fs.existsSync(f)), "the big picture does not push the small ones out");
  assert.equal(lib.forFriend(wave.hash), null);
  assert.equal(lib.animated(list.find((d) => d.name === "Vector" && d.body === 23).hash), null, "that one stands still");
  // the next start finds what is there
  asked = 0;
  const next = make();
  assert.equal(next.unpacked(wave.hash), file);
  assert.ok(next.animated(wave.hash));
  assert.equal(asked, 0);
  // a car whose shape is not to be had: the design is not worn, nothing breaks
  const other = list.find((d) => d.name === "Great Wave" && d.body === 4284);
  assert.deepEqual([lib.unpacked(other.hash), lib.animated(other.hash)], [null, null]);
});
