"use strict";

// Decals that move: the recipe and its limits, what is kept on the disk, what the plugin in Rocket League gets.

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const fx = require("../core/plugins/car-presets/decal-fx");
const kit = require("../core/plugins/car-presets/decal-kit");
kit.use(fx);
const map = require("../core/plugins/car-presets/decal-map");
const png = require("../core/plugins/car-presets/png");
const wraps = require("../core/plugins/car-presets/wraps");
const { tempDir } = require("./fixtures/temp");

const quiet = { warn() {}, info() {} };
const plain = (side, c) => {
  const px = new Uint8Array(side * side * 4);
  for (let i = 0; i < px.length; i++) px[i] = c[i % 4];
  return png.encode(side, side, px);
};
const RED = plain(wraps.SIDE, [200, 10, 10, 255]);
const MASKS = plain(fx.MASK_SIDE, [255, 10, 0, 255]);
const box = (o = {}) => ({ t: "rect", x: 0, y: 0, w: 100, h: 100, fill: "#ff0000", ...o });

test("a drawing where nothing moves is the same as before, byte for byte", () => {
  const old = { v: 1, base: "#102030", layers: [box(), { t: "line", x: 1, y: 2, x2: 3, y2: 4, line: "#ffffff", lw: 5 }] };
  const was = '{"v":1,"base":"#102030","layers":[{"t":"rect","x":0,"y":0,"w":100,"h":100,"r":0,"o":1,"fill":"#ff0000","line":null,"lw":0},{"t":"line","x":1,"y":2,"x2":3,"y2":4,"line":"#ffffff","lw":5,"o":1}]}';
  assert.equal(JSON.stringify(kit.clean(old)), was);
  assert.equal(JSON.stringify(kit.clean({ ...old, anim: null, layers: old.layers.map((x) => ({ ...x, anim: { fx: "nothing we have" } })) })), was);
  assert.equal(JSON.stringify(kit.clean(null)), '{"v":1,"base":null,"layers":[]}');
});

test("a recipe: every value within its limits, whatever comes", () => {
  assert.deepEqual(fx.clean({ fx: "flow" }), { fx: "flow", speed: 100, dir: "back", scale: 100, strength: 100, phase: 0, colours: ["#1a5cd9", "#59f2ff", "#ff8cf2"], loop: 6 });
  assert.deepEqual(fx.clean({ fx: "flow", speed: 1e9, dir: "sideways", scale: -5, strength: 1e9, phase: 7, loop: 0, colours: ["#ABCDEF", "red", { a: 1 }, "#111111", "#222222"] }), { fx: "flow", speed: 66, dir: "back", scale: 25, strength: 100, phase: 1, colours: ["#abcdef", "#59f2ff", "#ff8cf2"], loop: 1 });
  for (const bad of [null, 5, "flow", {}, { fx: "constructor" }, { fx: "__proto__" }, { fx: ["flow"] }, { fx: "void main(){}" }]) assert.equal(fx.clean(bad), null);
  for (const v of [NaN, Infinity, "80", null, {}]) assert.equal(fx.clean({ fx: "flow", speed: v }).speed, 100);
  const c = fx.clean({ fx: "pulse", speed: 55, strength: 12.345, phase: 0.333, more: "text" });
  assert.deepEqual(fx.clean(c), c, "clean stays clean");
  assert.deepEqual(Object.keys(c), ["fx", "speed", "dir", "scale", "strength", "phase", "colours", "loop"]);
});

test("nothing flashes: never more than three changes a second", () => {
  for (const loop of [0, 1, 1.7, 2.8, 30])
    for (const speed of [1, 100, 283, 1e6]) {
      const c = fx.clean({ fx: "pulse", loop, speed });
      const changes = (2 * c.speed) / 100 / c.loop; // up and down again
      assert.ok(changes <= 3, `${changes} a second at ${loop} s and ${speed} %`);
    }
});

test("where in its loop: wraps, never trembles after hours, starts where it is told to", () => {
  const a = fx.clean({ fx: "flow", phase: 0.25 });
  assert.equal(fx.phase(a, 0), 0.25);
  assert.ok(Math.abs(fx.phase(a, 6 * 1e6 + 1.5) - 0.5) < 1e-6);
  assert.ok(fx.phase(a, -1) >= 0 && fx.phase(a, -1) < 1);
  assert.deepEqual(fx.numbers(fx.clean({ fx: "flow", dir: "up", scale: 200, strength: 50 }), 0), { fx: 1, how: [0, 0.5, 0.5, 2], a: [26 / 255, 92 / 255, 217 / 255], b: [89 / 255, 242 / 255, 1], c: [1, 140 / 255, 242 / 255] });
});

test("three different recipes in a drawing; layers with the same one move as one; an eraser does not move", () => {
  const recipe = (speed) => ({ fx: "flow", speed });
  const doc = kit.clean({ base: "#000000", anim: recipe(10), layers: [box({ anim: recipe(20) }), box({ anim: recipe(20) }), box({ anim: recipe(30) }), box({ anim: recipe(40) }), { t: "stroke", pts: [1, 1, 50, 50], off: true, anim: recipe(20) }] });
  assert.equal(doc.v, 2);
  assert.deepEqual(kit.tracks(doc).map((k) => k.speed), [10, 20, 30]);
  assert.deepEqual(doc.layers.map((x) => (x.anim ? x.anim.speed : 0)), [20, 20, 30, 0, 0]);
  assert.deepEqual(kit.clean(doc), doc, "clean stays clean");
  // the car's own paint is no picture of ours: there is nothing to move
  assert.equal(kit.clean({ base: null, anim: recipe(10), layers: [] }).v, 1);
  assert.deepEqual(kit.still(doc.layers[0]), kit.cleanLayer(box()));
});

test("the library: the recipe is part of what the decal is", (t) => {
  const dir = tempDir("rlcc-anim-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const lib = wraps.create({ dir, log: quiet, now: () => 1 });
  const still = lib.save({ name: "A", body: 23, picture: RED });
  assert.equal(still.anim, undefined);
  assert.equal(still.hash, wraps.hashOf(png.withNote(RED, { v: 1, name: "A", body: 23 })), "a still one has the hash it always had");
  assert.equal(lib.animated(still.hash), null);

  const one = lib.save({ name: "A", body: 23, picture: RED, anim: { tracks: [{ fx: "flow" }], masks: MASKS } });
  const other = lib.save({ name: "A", body: 23, picture: RED, anim: { tracks: [{ fx: "flow", speed: 50 }], masks: MASKS } });
  const place = lib.save({ name: "A", body: 23, picture: RED, anim: { tracks: [{ fx: "flow" }], masks: plain(fx.MASK_SIDE, [0, 255, 0, 255]) } });
  assert.equal(new Set([still.hash, one.hash, other.hash, place.hash]).size, 4);
  assert.throws(() => lib.save({ name: "B", body: 23, picture: RED, anim: { tracks: [{ fx: "flow" }], masks: plain(64, [1, 1, 1, 255]) } }), /64 x 64/);

  const f = fs.readFileSync(lib.animated(one.hash));
  assert.equal(f.toString("latin1", 0, 4), "RLA1");
  const [side, length] = [f.readUInt32LE(4), f.readUInt32LE(8)];
  assert.deepEqual(JSON.parse(f.toString("utf8", 12, 12 + length)), { v: 1, tracks: [fx.clean({ fx: "flow" })] });
  assert.equal(f.length, 12 + length + side * side * 4);
  assert.deepEqual([...f.subarray(12 + length, 16 + length)], [0, 10, 255, 255], "blue first, as the picture itself");
  assert.equal(lib.readyAnim(one.hash), lib.animated(one.hash));

  const again = wraps.create({ dir, log: quiet });
  assert.equal(again.get(one.id).anim, true, "there after a restart");
  // painted on, and nothing moves any more
  const calm = lib.save({ id: one.id, body: 23, picture: RED });
  assert.equal(calm.hash, still.hash);
  assert.ok(!fs.existsSync(path.join(dir, one.id, "anim.json")) && !fs.existsSync(path.join(dir, one.id, "anim.png")));
  // damaged by hand: it stands still, nothing throws
  fs.writeFileSync(path.join(dir, other.id, "anim.json"), "{");
  assert.equal(lib.animated(other.hash), null);
});

test("the car's map: every point of the picture knows its place on the car, a little beyond the edges too", () => {
  // one square in the middle of the picture: its left is the tail, its top the roof
  const skin = { position: new Float32Array([0, 0, 40, 100, 0, 40, 100, 50, 40, 0, 50, 40]), uv: new Float32Array([0.25, 0.75, 0.75, 0.75, 0.75, 0.25, 0.25, 0.25]), index: new Uint32Array([0, 1, 2, 0, 2, 3]) };
  const f = map.carMap(skin, 128);
  assert.equal(f.toString("latin1", 0, 4), "RLM1");
  const at = (x, y) => [0, 1, 2, 3].map((k) => f.readUInt16LE(12 + ((y * 128 + x) * 4 + k) * 2) / 32767.5);
  const near = (a, b) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 0.0001, `${a} is not ${b}`));
  near(at(64, 64), [0.5078125, 0.24609375, 0.4, 1]);
  near(at(32, 64), [0.0078125, 0.24609375, 0.4, 1]);
  near(at(98, 64), [1.0390625, 0.24609375, 0.4, 1]); // past the nose, on in the same direction
  assert.deepEqual(at(2, 2), [0, 0, 0, 0]);
});

test("one text for both graphics languages, and the same noise in the plugin (bakkesmod/test/selftest.cpp)", () => {
  const file = fs.readFileSync(path.join(__dirname, "../core/plugins/car-presets/decal-fx.js"), "utf8");
  for (const mark of ["/*FX-BEGIN*/", "/*FX-END*/"]) assert.equal(file.split(mark).length, 2, mark);
  const code = fx.SHADER.replace(/\/\/.*/g, "");
  assert.doesNotMatch(code, /\b(for|while|mat[234]|texture\w*|mod|atan|fwidth|dFdx|int|ivec|bool|precision|in|out)\b(?=\s*[\s(])/, "a word only one of the two knows");
  assert.doesNotMatch(fx.SHADER, /[`\\$]/, "the build takes it out of this file as it is");
  assert.doesNotMatch(code, /(?<![\w.])\d+(?![\w.])(?=\s*[-+*/),;])/, "a number without a dot");
  for (const e of Object.values(fx.EFFECTS)) assert.ok(e.loop / e.least >= 1 && e.colours.length <= 3);
  assert.equal(crypto.createHash("sha1").update(Buffer.from(fx.noiseBox().buffer)).digest("hex"), "2d5e9b8f67165b27ba1e4c0a7004422bdc097476");
  for (const [v, h] of [[0, 0], [1, 0x3c00], [0.5, 0x3800], [0.25, 0x3400], [2, 0x4000], [0.333, 0x3554]]) assert.equal(fx.half(v), h);
});
