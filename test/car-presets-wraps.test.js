"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const png = require("../core/plugins/car-presets/png");
const wraps = require("../core/plugins/car-presets/wraps");
const model = require("../core/plugins/car-presets/model");
const { tempDir } = require("./fixtures/temp");

const quiet = { warn() {}, info() {} };
const room = (t) => {
  const dir = tempDir("rlcc-wraps-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
/** a plain picture in one colour */
const plain = (side, c) => {
  const px = new Uint8Array(side * side * 4);
  for (let i = 0; i < px.length; i++) px[i] = c[i % 4];
  return png.encode(side, side, px);
};
const RED = plain(wraps.SIDE, [200, 10, 10, 255]);
const BLUE = plain(wraps.SIDE, [10, 10, 200, 128]);
const webp = Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"), Buffer.alloc(40)]);

test("a picture for Rocket League: the right size, plain, complete", () => {
  assert.deepEqual(png.check(RED, 2048), { w: 2048, h: 2048, alpha: true });
  assert.throws(() => png.check(plain(64, [1, 2, 3, 4]), 2048), /64 x 64/);
  assert.throws(() => png.check(Buffer.from("no picture at all, but long enough to be looked at by the reader"), 2048), /not a PNG/);
  assert.throws(() => png.check(RED.subarray(0, RED.length - 30), 2048), /cut off/);
  const bad = Buffer.from(RED);
  bad[60] ^= 0xff;
  assert.throws(() => png.check(bad, 2048), /damaged/);
  // a head that promises more than there is: every row has to be there
  const small = plain(16, [1, 1, 1, 1]);
  const lie = Buffer.from(small);
  lie.writeUInt32BE(2048, 16);
  lie.writeUInt32BE(2048, 20);
  lie.writeUInt32BE(require("zlib").crc32(lie.subarray(12, 29)), 29);
  assert.throws(() => png.check(lie, 2048), /not complete/);
});

test("the picture says which car it is for, in any language, and stays the same picture", () => {
  const f = png.withNote(RED, { v: 1, name: "Zürich ★", body: 23 });
  assert.deepEqual(png.note(f), { v: 1, name: "Zürich ★", body: 23 });
  assert.deepEqual(png.check(f, 2048), { w: 2048, h: 2048, alpha: true });
  assert.equal(png.note(RED), null);
  assert.equal(png.note(png.withNote(f, null)), null);
});

test("the library: saved, painted on, renamed, there after a restart, gone when removed", (t) => {
  const dir = room(t);
  let clock = 1000;
  const lib = wraps.create({ dir, log: quiet, now: () => clock++ });
  const a = lib.save({ name: "  My   first ", body: 23, picture: RED, share: webp, layers: { v: 1, items: [] }, from: "editor" });
  assert.match(a.id, model.WRAP_ID);
  assert.equal(a.name, "My first");
  const b = lib.save({ name: "", body: 4284, picture: BLUE });
  assert.deepEqual(lib.list().map((x) => x.id), [b.id, a.id]);
  const again = lib.save({ id: a.id, name: "", body: 23, picture: BLUE, layers: { v: 1, items: [1] } });
  assert.equal(again.id, a.id);
  assert.equal(again.name, "My first");
  assert.notEqual(again.hash, a.hash);
  assert.equal(again.from, "editor");
  assert.equal(lib.file(a.id, "share.webp"), null, "the small copy of the old picture is not sent on");
  assert.equal(lib.rename(b.id, "Second").name, "Second");

  const later = wraps.create({ dir, log: quiet });
  assert.deepEqual(later.list().map((x) => x.name).sort(), ["My first", "Second"]);
  assert.deepEqual(later.layers(a.id), { v: 1, items: [1] });
  assert.equal(later.remove(a.id), true);
  assert.equal(later.get(a.id), null);
  assert.equal(fs.existsSync(path.join(dir, a.id)), false);
  assert.throws(() => later.save({ id: a.id, name: "x", body: 23, picture: RED }), /gone/);
});

test("nothing wrong gets in, and no path leads out of the library", (t) => {
  const lib = wraps.create({ dir: room(t), log: quiet });
  assert.throws(() => lib.save({ name: "x", body: 0, picture: RED }), /no car/);
  assert.throws(() => lib.save({ name: "x", body: 23, picture: Buffer.from("x") }), /PNG/);
  assert.equal(lib.list().length, 0);
  assert.equal(lib.get("../../x"), null);
  assert.equal(lib.remove(".."), false);
  assert.throws(() => lib.keepFriend("../x", RED), /no hash/);
  assert.equal(lib.byHash("../x"), null);
});

test("a friend's decal is kept beside the library, and our own one is found by its picture", (t) => {
  const lib = wraps.create({ dir: room(t), log: quiet });
  const mine = lib.save({ name: "a", body: 23, picture: RED });
  assert.equal(lib.byHash(mine.hash), lib.file(mine.id, "decal.png"));
  const hash = "ab".repeat(10);
  assert.equal(lib.byHash(hash), null);
  const f = lib.keepFriend(hash, BLUE, webp);
  assert.equal(lib.byHash(hash), f);
  assert.equal(lib.list().length, 1);
  assert.deepEqual(fs.readFileSync(lib.friendSmall(hash)), webp, "to hand on to the third one");
  assert.equal(lib.friendSmall("../x"), null);
});

test("unpacked for Rocket League: every pixel, blue first, whatever way the PNG was packed", (t) => {
  const lib = wraps.create({ dir: room(t), log: quiet });
  const m = lib.save({ name: "a", body: 23, picture: BLUE });
  const f = lib.unpacked(m.hash);
  const b = fs.readFileSync(f);
  assert.equal(b.toString("latin1", 0, 4), "RLW1");
  assert.equal(b.length, 12 + 2048 * 2048 * 4);
  assert.deepEqual([...b.subarray(12, 16)], [200, 10, 10, 128]);
  assert.equal(lib.unpacked("0".repeat(20)), null);
  // all five ways a row can be packed, against the plain picture
  const side = 16;
  const px = new Uint8Array(side * side * 4).map((_, i) => (i * 37 + (i >> 5) * 11) % 251);
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  const zlib = require("zlib");
  const step = side * 4;
  const rows = Buffer.alloc(side * (step + 1));
  const at = (y, i) => (y < 0 || i < 0 ? 0 : px[y * step + i]);
  for (let y = 0; y < side; y++) {
    const kind = y % 5;
    rows[y * (step + 1)] = kind;
    for (let i = 0; i < step; i++) {
      const [a, up, c] = [i >= 4 ? at(y, i - 4) : 0, at(y - 1, i), i >= 4 ? at(y - 1, i - 4) : 0];
      const p = a + up - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - up), Math.abs(p - c)];
      const guess = [0, a, up, (a + up) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? up : c][kind];
      rows[y * (step + 1) + 1 + i] = px[y * step + i] - guess;
    }
  }
  const plainPng = png.encode(side, side, px);
  const cut = plainPng.indexOf("IDAT") - 4;
  const data = zlib.deflateSync(rows);
  const part = Buffer.alloc(data.length + 12);
  part.writeUInt32BE(data.length, 0);
  part.write("IDAT", 4, "latin1");
  data.copy(part, 8);
  part.writeUInt32BE(zlib.crc32(part.subarray(4, 8 + data.length)), 8 + data.length);
  const packed = Buffer.concat([plainPng.subarray(0, cut), part, plainPng.subarray(plainPng.length - 12)]);
  const out = png.pixels(packed, side);
  for (let i = 0; i < px.length; i += 4) assert.deepEqual([out[i + 2], out[i + 1], out[i], out[i + 3]], [...px.subarray(i, i + 4)]);
});

// ------------------------------------------------------------------ in the presets

const LISTS = { body: [[23, "Octane"], [4284, "Fennec"]], decal: [[101, "Octane Stripes", 23], [102, "Fennec Dots", 4284]], wheels: [[1580, "Zomba"]], boost: [[32, "Standard"]], finish: [[270, "Matte"], [271, "Pearl"]], topper: [[5, "Halo"]], antenna: [], engine: [], trail: [], goal: [], anthem: [] };
const cat = { slots: model.slotsFrom(null), has: (list, id) => (LISTS[list] || []).find((x) => x[0] === id) || null };
const W = "0123456789abcdef";
const V = "fedcba9876543210";

test("a preset wears a decal of its own per team; it takes the decal item's place", () => {
  let p = model.cleanPreset({ id: "p1", items: { decal: { id: 101 } }, wrap: { blue: W } }, 0, cat);
  assert.equal(model.wrapOf(p, "blue"), W);
  assert.equal(model.wrapOf(p, "orange"), W);
  const lo = model.loadoutFor(p, { cat, drivenBody: 23 });
  assert.equal(lo.blue.items[1], undefined);
  p = model.withWrap(p, "orange", V);
  assert.deepEqual(p.wrap, { blue: W, orange: V });
  p = model.withWrap(p, "orange", "");
  assert.equal(model.wrapOf(p, "orange"), "");
  assert.deepEqual(model.loadoutFor(p, { cat, drivenBody: 23 }).orange.items[1], { id: 101, paint: 0 });
  assert.deepEqual(model.withWrap(model.withWrap(p, "orange", V), "blue", "").wrap, { orange: V });
  assert.equal("wrap" in model.withWrap(model.cleanPreset({ wrap: { blue: W } }, 0, cat), "blue", ""), false);
  assert.equal("wrap" in model.cleanPreset({ wrap: { blue: "../x" } }, 0, cat), false);
});

test("a decal that is gone, or made for another car, leaves Rocket League's own decal on; so do the club's colours", () => {
  const p = model.cleanPreset({ id: "p1", items: { decal: { id: 101 } }, wrap: { blue: W } }, 0, cat);
  const look = (o) => model.loadoutFor(p, { cat, drivenBody: 23, ...o });
  assert.deepEqual(look({ wrapFits: () => true }).wraps, { blue: W, orange: W });
  assert.deepEqual(look({ wrapFits: () => false }).blue.items[1], { id: 101, paint: 0 });
  assert.equal("wraps" in look({ wrapFits: () => false }), false);
  const kit = look({ wrapFits: () => true, kit: { primary: [1, 2, 3], secondary: [4, 5, 6] } });
  assert.deepEqual([kit.blue.items[1], kit.wraps], [{ id: 101, paint: 0 }, undefined]);
  const mate = { carId: 23, decalId: 101 };
  assert.equal(model.crewLivery(mate, model.withWrap({ id: "p1", items: {} }, "blue", W), { cat, side: "blue", wrapFits: () => false }).decalId, 101);
  assert.equal(model.crewLivery(mate, model.withWrap({ id: "p1", items: {} }, "blue", W), { cat, side: "blue", clubKit: true }).decalId, 101);
});

test("presets keep their id; a copy gets the next number, never one a team mate still drives", () => {
  const d = model.normalise({ active: 0, presets: [{ name: "a" }, { name: "b" }] }, cat);
  assert.deepEqual(d.presets.map((p) => p.id), ["p1", "p2"]);
  const c = model.normalise({ ...d, presets: [d.presets[0], { ...d.presets[0], name: "copy" }, d.presets[1]] }, cat);
  assert.deepEqual(c.presets.map((p) => p.id), ["p1", "p3", "p2"]);
  // p2 is deleted and a new one comes in the same moment: the team mate does not get the new one by accident
  const e = model.normalise({ active: 0, crew: { players: { 7: "p2" } }, presets: [d.presets[0], { name: "new" }] }, cat);
  assert.deepEqual(e.presets.map((p) => p.id), ["p1", "p3"]);
  assert.equal(e.crew, undefined);
});

test("team mates: one car for all, one of them another one, one of them their own", () => {
  const d = model.normalise({ active: 0, presets: [{ id: "p1" }, { id: "p2" }], crew: { all: "p1", players: { 7: "p2", 8: "own", 9: "p9", x: "p1" } } }, cat);
  assert.deepEqual(d.crew, { all: "p1", players: { 7: "p2", 8: "own" } });
  assert.equal(model.crewPreset(d, 5).id, "p1");
  assert.equal(model.crewPreset(d, 7).id, "p2");
  assert.equal(model.crewPreset(d, 8), null);
  assert.equal(model.crewPreset({ presets: d.presets }, 7), null);
});

test("a team mate's car in the match file: the preset on top of theirs, and nobody changes it any more", () => {
  const base = { primary: [1, 2, 3], secondary: [4, 5, 6], preset: "x", carId: 4284, decalId: 102, decalPaintId: 4, wheelsId: 9, paintFinishId: 270, customFinishId: 271, teamColorId: 3, customColorId: 4 };
  const p = model.cleanPreset({ id: "p2", items: { body: { id: 23, paint: 3 }, wheels: { id: 1580, paint: 12 } }, colors: { blue: "#ff0000", accent: "#00ff00" } }, 0, cat);
  const l = model.crewLivery(base, p, { cat, side: "blue" });
  assert.equal(l.kitLocked, true);
  assert.deepEqual([l.carId, l.bodyPaintId, l.wheelsId, l.wheelsPaintId], [23, 3, 1580, 12]);
  assert.equal(l.decalId, 0, "the Fennec's decal does not fit the Octane");
  assert.deepEqual([l.primary, l.secondary, l.teamColorId], [[255, 0, 0], [0, 255, 0], undefined]);
  assert.deepEqual([l.customFinishId, l.paintFinishId], [270, 271], "the game's presets have them the wrong way round");
  assert.equal(base.kitLocked, undefined);
  const club = model.crewLivery(base, p, { cat, side: "blue", clubKit: true });
  assert.deepEqual(club.primary, [1, 2, 3]);
  const w = model.crewLivery({ ...base, carId: 23, decalId: 101 }, model.withWrap({ id: "p3", items: {} }, "blue", W), { cat, side: "blue" });
  assert.equal(w.decalId, 0);
});
