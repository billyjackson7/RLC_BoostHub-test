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
const designs = require("../core/plugins/car-presets/decal-designs");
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

test("the plugin has the same effects with the same limits (bakkesmod/src/anim.cpp)", () => {
  const cpp = fs.readFileSync(path.join(__dirname, "../bakkesmod/src/anim.cpp"), "utf8");
  const theirs = [...cpp.matchAll(/^ {4}\{"(\w+)", (\d+), ([\d.]+)f, ([\d.]+)f, (\w+), (\d+), (\w+), (\d+), ([\d.]+)f, (\w+)\},$/gm)].map((m) => [m[1], ...m.slice(2, 5).map(Number), m[5] === "true", Number(m[6]), m[7] === "true", Number(m[8]), Number(m[9]), m[10] === "true"]);
  assert.deepEqual(theirs, Object.entries(fx.EFFECTS).map(([k, e]) => [k, e.nr, e.loop, e.least, e.shape, e.dirs.length, e.scale, e.colours.length, e.strength, !!e.tile]));
  const words = (name) => [...new RegExp(`${name}\\[\\] = \\{([^}]*)\\}`).exec(cpp)[1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(words("kDirs"), fx.DIRS);
  assert.deepEqual(words("kTiles"), fx.TILES);
  for (const e of Object.values(fx.EFFECTS)) assert.deepEqual(e.dirs, fx.DIRS.slice(0, e.dirs.length), "a way's place in the list is its number");
});

test("a pattern: only its own tiles, a picture only where there is one, and one picture in a decal", () => {
  const one = "data:image/png;base64,AAAA", two = "data:image/png;base64,BBBB";
  assert.equal(fx.clean({ fx: "pattern", tile: "../../x" }).tile, "stripes");
  assert.equal(fx.clean({ fx: "flow", tile: "dots" }).tile, undefined);
  const img = (src) => ({ t: "image", src, x: 0, y: 0, w: 10, h: 10, anim: { fx: "pattern", tile: "picture" } });
  assert.equal(kit.cleanLayer(box({ anim: { fx: "pattern", tile: "picture" } })).anim.tile, "stripes");
  const doc = kit.clean({ base: "#000000", anim: { fx: "pattern", tile: "picture" }, layers: [img(one), img(two), img(one)] });
  assert.equal(doc.anim.tile, "stripes");
  assert.deepEqual(doc.layers.map((x) => !!x.anim), [true, false, true]);
  assert.equal(kit.tileOf(doc), one);
  assert.equal(fx.numbers(fx.clean({ fx: "pattern", tile: "picture" }), 0).fx, 9.5);
  assert.equal(fx.numbers(fx.clean({ fx: "shift" }), 0, true).how[1], 0, "no shape: the whole car at once");
});

test("nothing flashes: never more than three changes a second", () => {
  for (const loop of [0, 1, 1.7, 2.8, 30])
    for (const speed of [1, 100, 283, 1e6]) {
      const c = fx.clean({ fx: "pulse", loop, speed });
      const changes = (2 * c.speed) / 100 / c.loop; // up and down again
      assert.ok(changes <= 3, `${changes} a second at ${loop} s and ${speed} %`);
    }
});

test("the new effects: how often light passes a place in a loop, at the highest speed there is", () => {
  const passes = { streaks: 2, ice: 4, swirl: 2, glint: 3, lava: 2 }; // read off decal-fx.js: the whole numbers "how.x" is taken by
  for (const [name, n] of Object.entries(passes)) {
    const c = fx.clean({ fx: name, speed: 1e6, loop: 1 });
    assert.ok((2 * n * c.speed) / 100 / c.loop <= 3, `${name}: ${(2 * n * c.speed) / 100 / c.loop} changes a second`);
  }
});

test("the car's edges: folds and borders, not the lines inside a flat side; as a layer they stay where they are", () => {
  // a roof of two flat halves with a fold between them, each half two triangles, and a screw beside it
  const P = [0, 0, 0, 10, 0, 0, 10, 0, 5, 0, 0, 5, 0, 5, 9, 10, 5, 9, 50, 0, 0, 51, 0, 0, 50, 0, 1];
  const uv = [0.1, 0.1, 0.5, 0.1, 0.5, 0.3, 0.1, 0.3, 0.1, 0.5, 0.5, 0.5, 0.8, 0.8, 0.81, 0.8, 0.8, 0.81];
  const skin = { position: P, uv, index: [0, 1, 2, 0, 2, 3, 3, 2, 5, 3, 5, 4, 6, 7, 8] };
  const s = kit.edges(skin);
  assert.equal(s.length % 4, 0);
  assert.equal(s.length / 4, 7, "six sides and the fold; no diagonal, no screw");
  const has = (a, b) => [...Array(s.length / 4).keys()].some((i) => { const e = s.slice(i * 4, i * 4 + 4).join(); return e === [...a, ...b].join() || e === [...b, ...a].join(); });
  assert.ok(has([205, 614], [1024, 614]), "the fold");
  assert.ok(!has([205, 205], [1024, 614]), "not the diagonal");
  assert.equal(kit.edges({ ...skin, index: [...skin.index, ...skin.index] }).length, s.length, "left and right in one place count once");

  const x = kit.cleanLayer({ t: "edges", segs: [...s, 5], line: "#FF0000", lw: 999, glow: -4, anim: { fx: "glint" } });
  assert.deepEqual([x.segs.length, x.line, x.lw, x.glow, x.o, x.anim.fx], [28, "#ff0000", 60, 0, 1, "glint"]);
  assert.deepEqual(kit.cleanLayer(x), x, "clean stays clean");
  assert.equal(kit.cleanLayer({ t: "edges", segs: [] }), null);
  assert.equal(kit.moved(x, 40, 40), x);
  assert.equal(kit.fitted(x, { x: 0, y: 0, w: 10, h: 10 }), x);
  assert.equal(kit.hits(x, 205, 614, 5), false, "chosen in the list, not by a click on the picture");
  assert.equal(kit.clean({ layers: [x] }).v, 2);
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

test("a friend gets the recipe behind the picture they always got; an older BoostHub still finds the picture", (t) => {
  const dir = tempDir("rlcc-anim-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const body = Buffer.concat([Buffer.from("WEBPVP8 ", "latin1"), Buffer.alloc(41, 3)]);
  const webp = Buffer.concat([Buffer.from("RIFF", "latin1"), Buffer.from([body.length, 0, 0, 0]), body, Buffer.alloc(body.length & 1)]);
  const TILE = plain(fx.TILE_SIDE, [1, 2, 3, 200]);
  const mine = wraps.create({ dir: path.join(dir, "a"), log: quiet });
  const theirs = wraps.create({ dir: path.join(dir, "b"), log: quiet });
  const m = mine.save({ name: "A", body: 23, picture: RED, share: webp, anim: { tracks: [{ fx: "pattern", tile: "picture" }], masks: MASKS, tile: TILE } });
  const sent = mine.forFriend(m.hash);
  assert.deepEqual(sent.subarray(0, webp.length), webp);
  assert.ok(wraps.isWebp(sent) && map.pictureEnd(sent) === webp.length);
  theirs.keepFriend(m.hash, RED, sent);
  assert.deepEqual(fs.readFileSync(theirs.animated(m.hash)), fs.readFileSync(mine.animated(m.hash)), "the same file for Rocket League on both sides");
  assert.deepEqual(theirs.forFriend(m.hash), sent, "and it is handed on whole");
  const file = fs.readFileSync(theirs.animated(m.hash));
  assert.deepEqual([...file.subarray(-4)], [1, 2, 3, 200], "the tile, red first");

  // what somebody else makes of it: nothing moves, nothing throws, the picture stays
  const other = (x) => "0".repeat(19) + x;
  const small = plain(64, [1, 1, 1, 255]);
  for (const [x, bad] of [
    ["1", webp],
    ["2", sent.subarray(0, sent.length - 5)],
    ["3", map.withMotion(webp, { tracks: [{ fx: "flow" }], masks: small })],
    ["4", map.withMotion(webp, { tracks: [{ fx: "void main() {}" }], masks: MASKS })],
    ["5", map.withMotion(webp, { tracks: [{ fx: "flow" }], masks: Buffer.from("no picture") })],
    ["6", map.withMotion(webp, { tracks: "x", masks: MASKS })],
  ]) {
    theirs.keepFriend(other(x), RED, bad);
    assert.equal(theirs.animated(other(x)), null, x);
    assert.ok(theirs.byHash(other(x)));
  }
  assert.equal(map.motionOf(null), null);
  assert.equal(map.motionOf(Buffer.alloc(40)), null);
  // more tracks than there are, and numbers past their limits, come back within them
  const wild = map.motionOf(map.withMotion(webp, { tracks: Array(9).fill({ fx: "pulse", speed: 1e9 }), masks: MASKS }));
  assert.equal(wild.tracks.length, fx.MAX_TRACKS);
  assert.equal(wild.tracks[0].speed, 400);
});

test("our own designs in the making: only a developer install sees one, once it is unlocked; worn but not painted on, renamed or deleted", (t) => {
  const dir = tempDir("rlcc-anim-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const id = "00000000000000aa";
  const home = path.join(dir, "designs", id);
  fs.mkdirSync(home, { recursive: true });
  const say = (o = {}) => fs.writeFileSync(path.join(home, "design.json"), JSON.stringify({ v: 1, id, name: "Test", body: 23, side: 1024, loop: 6, maps: [{ file: "a.raw", side: 512, kind: "rgba8" }], ...o }));
  say();
  fs.writeFileSync(path.join(home, "shader.txt"), "vec3 design(vec2 uv, float at, float soft) { return fxMap0(uv).rgb; }");
  fs.writeFileSync(path.join(home, "a.raw"), Buffer.alloc(512 * 512 * 4, 9));
  fs.writeFileSync(path.join(home, "still.png"), RED);
  const lib = (dev = true) => wraps.create({ dir, log: quiet, dev });
  assert.deepEqual(lib().list(), [], "locked: the app shows nothing");
  assert.equal(lib().get(id), null);
  fs.writeFileSync(path.join(dir, "designs", "open.json"), JSON.stringify({ open: [id] }));
  assert.deepEqual(lib(false).list(), [], "a folder nobody signed is nothing on a player's PC");
  const open = lib();
  const [d] = open.list();
  assert.deepEqual([d.id, d.name, d.body, d.from, d.anim, open.made(id)], [id, "Test", 23, "design", true, false]);
  assert.equal(open.get(id).hash, d.hash);
  assert.ok(open.unpacked(d.hash), "its still picture for Rocket League");
  assert.equal(open.animated(d.hash), null, "it has no recipe");
  const f = fs.readFileSync(open.designed(d.hash));
  assert.equal(f.toString("latin1", 0, 4), "RLD1");
  const n = f.readUInt32LE(4);
  assert.deepEqual(JSON.parse(f.toString("utf8", 8, 8 + n)), { v: 1, side: 1024, loop: 6, maps: [{ side: 512, kind: "rgba8" }] });
  assert.equal(f.length, 8 + n + 4 + f.readUInt32LE(8 + n) + 512 * 512 * 4);
  assert.throws(() => open.save({ id, name: "Mine", body: 23, picture: RED }), /gone/);
  assert.equal(open.rename(id, "Mine"), null);
  assert.equal(open.remove(id), false);
  assert.ok(fs.existsSync(home));

  // a package that is not right is left out
  for (const bad of [{ side: 1000 }, { loop: 0 }, { body: "x" }, { name: "" }, { id: "00000000000000ab" }, { maps: [{ file: "../x.raw", side: 512, kind: "rgba8" }] }, { maps: [{ file: "a.raw", side: 1024, kind: "rgba8" }] }]) {
    say(bad);
    assert.deepEqual(lib().list(), [], JSON.stringify(bad));
  }
  say();
  for (const text of ["float x() { return 1.0; }", "#define A 1\nvec3 design(vec2 uv, float at, float soft) { return uv.xyx; }", "vec3 design(vec2 a, float b, float c) { return a.xyx; } void main() {}"]) {
    fs.writeFileSync(path.join(home, "shader.txt"), text);
    assert.deepEqual(lib().list(), [], text);
  }
  assert.throws(() => designs.read(home), /shader\.txt/);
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
  // loops only with a count that is written there: both compilers lay them out flat
  const flat = code.replace(/for \(int (\w) = 0; \1 <= 1; \1\+\+\) \{/g, "{");
  assert.doesNotMatch(flat, /\b(for|while|mat[234]|texture\w*|mod|atan|fwidth|dFdx|int|ivec|bool|precision|in|out)\b(?=\s*[\s(])/, "a word only one of the two knows");
  assert.doesNotMatch(fx.SHADER, /[`\\$]/, "the build takes it out of this file as it is");
  assert.doesNotMatch(flat, /(?<![\w.])\d+(?![\w.])(?=\s*[-+*/),;])/, "a number without a dot");
  for (const e of Object.values(fx.EFFECTS)) assert.ok(e.loop / e.least >= 1 && e.colours.length <= 3);
  assert.equal(crypto.createHash("sha1").update(Buffer.from(fx.noiseBox().buffer)).digest("hex"), "2d5e9b8f67165b27ba1e4c0a7004422bdc097476");
  for (const [v, h] of [[0, 0], [1, 0x3c00], [0.5, 0x3800], [0.25, 0x3400], [2, 0x4000], [0.333, 0x3554]]) assert.equal(fx.half(v), h);
});

test("free decals: Apex comes with BoostHub for everybody, whole, and goes when the plugin is off", (t) => {
  const dir = tempDir("rlcc-anim-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const home = path.join(__dirname, "../core/plugins/free-decals/designs");
  const [apex] = designs.shipped(home, { warn: (m) => assert.fail(m) });
  assert.deepEqual([apex.id, apex.name, apex.body, apex.anim], ["a9b25f86fcb73823", "Apex", 23, true]);
  assert.equal(designs.shipped(home).length, fs.readdirSync(home).length, "none is left out");
  assert.ok(apex.thumb() && apex.share(), "the lists and a friend without it have a picture");
  assert.ok(wraps.isWebp(apex.share()));
  // every free one is whole, and nobody has it twice who also redeemed a code for it
  const free = designs.shipped(home);
  assert.deepEqual(free.map((d) => d.name), ["Apex", "Yozakura", "Neon Skyline"]);
  for (const d of free) assert.ok(d.anim && d.thumb() && wraps.isWebp(d.share()) && d.rld().toString("latin1", 0, 4) === "RLD1", d.name);
  assert.equal(wraps.create({ dir, log: quiet, gifts: () => [...free, ...free] }).list().length, free.length);

  // the plugin tells the garage, on a player's PC, and takes it back
  const folders = new Set();
  const lib = wraps.create({ dir, log: quiet, gifts: () => [...folders].flatMap((d) => designs.shipped(d)) });
  assert.deepEqual(lib.list(), []);
  const decals = { designs: (f) => (folders.add(f), lib.again(), () => void (folders.delete(f), lib.again())) };
  const off = require("../core/plugins/free-decals/main.js")({ services: { has: (n) => n === "car-decals", get: () => decals }, log: quiet, events: { on() {} }, actions: { register() {} } });
  const [d] = lib.list();
  assert.deepEqual([d.name, d.from, d.anim, lib.made(d.id)], ["Apex", "design", true, false]);
  assert.equal(fs.readFileSync(lib.designed(d.hash)).toString("latin1", 0, 4), "RLD1");
  assert.ok(lib.unpacked(d.hash) && lib.forFriend(d.hash).length > 1000);
  off.deactivate();
  assert.deepEqual(lib.list(), []);
  // without the garage it does nothing
  assert.equal(require("../core/plugins/free-decals/main.js")({ services: { has: () => false }, log: quiet }), undefined);
});
