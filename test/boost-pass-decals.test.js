"use strict";

// The Boost Pass's own decals (core/plugins/boost-pass/art, decals.js, car-maps.js): ten themes with ten that move and ten
// that stand still, text both graphics languages take, their numbers, and what is kept on the PC.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const ART = require("../core/plugins/boost-pass/art");
const Decals = require("../core/plugins/boost-pass/decals");
const Maps = require("../core/plugins/boost-pass/car-maps");
const { tempDir } = require("./fixtures/temp");

const ASSETS = path.join(__dirname, "..", "core", "plugins", "boost-pass", "assets");
const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const make = (o = {}) => Decals.create({ assets: ASSETS, shape: () => null, log: quiet, now: () => "2026-12-30", ...o, dir: () => o.dir });

test("ten themes, each with ten that move and ten that stand still, no name twice", () => {
  const all = [...ART.designs().values()];
  assert.equal(ART.themes().length, 10);
  assert.equal(all.filter((d) => !d.season).length, 200);
  assert.equal(all.length, 240, "and forty of the ranked seasons");
  for (const th of ART.themes()) {
    const mine = all.filter((d) => d.theme === th.id);
    assert.equal(mine.filter((d) => d.anim).length, 10, th.id);
    assert.equal(mine.filter((d) => !d.anim).length, 10, th.id);
    assert.ok(th.title.de && th.title.en && th.text.de && th.text.en && /^#[0-9a-f]{6}$/i.test(th.colours[0]));
  }
  assert.equal(new Set(all.map((d) => d.name.toLowerCase())).size, 240, all.map((d) => d.name.toLowerCase()).filter((x, i, a) => a.indexOf(x) !== i).join());
});

test("the text works as GLSL and as HLSL: nothing one of them reads differently", () => {
  for (const d of ART.designs().values()) {
    const text = ART.text(d).replace(/\/\/.*$/gm, "");
    assert.ok(/vec3 design\s*\(/.test(text), d.key);
    assert.ok(!/#[0-9a-f]{6}/i.test(text), d.key + ": a colour is left as text");
    for (const bad of [/\bmod\s*\(/, /\bmat[234]\b/, /\bvec[234]\s*\(\s*-?[\d.]+\s*\)/]) assert.ok(!bad.test(text), `${d.key}: ${bad}`);
    assert.ok(text.split("{").length === text.split("}").length && text.split("(").length === text.split(")").length, d.key + ": brackets");
  }
});

test("a decal's number: 16 signs, one per design and car, and back again", () => {
  const D = make({ dir: tempDir("bp-decals-") });
  const seen = new Set();
  for (const k of ART.designs().keys()) for (const body of [23, 4284]) seen.add(D.idOf(k, body));
  assert.equal(seen.size, 480);
  for (const id of seen) assert.match(id, /^[0-9a-f]{16}$/);
  assert.equal(D.resolve("0123456789abcdef"), null);
});

test("what the player has: written down, there after a restart, and from the copy when the file is damaged", () => {
  const dir = tempDir("bp-decals-"), [a, b] = [...ART.designs().keys()];
  const D = make({ dir });
  assert.equal(D.give(a, "pass:nature"), true);
  assert.equal(D.give(a, "again"), false);
  assert.equal(D.give("bp-none", "x"), false);
  D.give(b, "pass:nature");
  assert.deepEqual(Object.keys(make({ dir }).mine()).sort(), [a, b].sort());
  fs.writeFileSync(path.join(dir, "decals.json"), "{ half");
  assert.equal(make({ dir }).owns(a), true);
});

/** a box with a place of its own in the texture for each side */
function box() {
  const P = [], N = [], U = [], I = [];
  [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]].forEach(([axis, s], f) => {
    const base = P.length / 3, [o, q] = [0, 1, 2].filter((k) => k !== axis), half = [60, 20, 35];
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0], n = [0, 0, 0];
      p[axis] = s * half[axis]; p[o] = x * half[o]; p[q] = y * half[q]; n[axis] = s * 127;
      P.push(...p); N.push(...n); U.push(((f % 3) + 0.5 + x * 0.4) / 3, (Math.floor(f / 3) + 0.5 + y * 0.4) / 2);
    }
    I.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  return { position: new Float32Array(P), normal: new Int8Array(N), uv: new Float32Array(U), index: new Uint32Array(I) };
}

test("the maps of a car: from any mesh, all finite, the same every time", () => {
  const one = Maps.make(box()), two = Maps.make(box());
  assert.equal(one.length, 4);
  one.forEach((m, i) => {
    assert.ok(m.length > 0);
    assert.ok(Buffer.from(m.buffer, m.byteOffset, m.byteLength).equals(Buffer.from(two[i].buffer, two[i].byteOffset, two[i].byteLength)), "map " + i);
  });
});

test("a decal that moves does so from the first look after a start: the car's maps of an earlier session are found at once", async () => {
  const dir = tempDir("bp-decals-"), key = [...ART.designs().values()].find((d) => d.anim).key;
  const shape = () => ({ stamp: "s1", read: box });
  const D = make({ dir, shape, work: async (skin) => Maps.make(skin) });
  D.give(key, "pass:nature");
  const id = D.idOf(key, 403);
  assert.equal(D.resolve(id).rld(), undefined, "never made: asked for, the picture stands still until then");
  assert.ok(await D.maps(403));
  assert.ok(D.resolve(id).rld().length > 1000);
  // BoostHub was started again
  const again = make({ dir, shape, work: async () => assert.fail("made a second time") });
  const first = again.resolve(id).rld();
  assert.ok(first && first.length > 1000, "there at once, not only at the second asking");
  // Rocket League got another shape of the car meanwhile: the old maps are not taken
  assert.equal(make({ dir, shape: () => ({ stamp: "s2", read: box }), work: async (skin) => Maps.make(skin) }).resolve(id).rld(), undefined);
});
