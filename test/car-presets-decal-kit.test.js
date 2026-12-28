"use strict";

const test = require("node:test");
const assert = require("node:assert");
const kit = require("../core/plugins/car-presets/decal-kit.js");
const mesh = require("../core/plugins/car-presets/body-mesh.js");

test("a layer is solid unless it says otherwise, an uploaded picture too", () => {
  assert.equal(kit.fromPicture("data:image/png;base64,AAAA").layers[0].o, 1);
  const box = { t: "rect", x: 0, y: 0, w: 10, h: 10, fill: "#ffffff" };
  assert.equal(kit.cleanLayer(box).o, 1);
  for (const o of [0, 0.35, 1]) assert.equal(kit.cleanLayer({ ...box, o }).o, o);
  assert.equal(kit.cleanLayer(kit.cleanLayer({ ...box, o: 0.35 })).o, 0.35);
});

test("a part left and right share has its outline", () => {
  // one square of two triangles, and the same places again for the car's other side
  const uv = new Float32Array([0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5, 0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5]);
  const index = new Uint32Array([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
  const tris = (n) => ({ tris: Array.from({ length: n }, (_, i) => ({ k: i * 3 })) });
  assert.equal(kit.outline({ uv, index }, tris(2)).length, 4);
  assert.equal(kit.outline({ uv, index }, tris(4)).length, 4);
});

/** a body's package with a mesh of our own in it: 100 squares, their places on the picture moved by "shift" */
function reader(shift) {
  const squares = 100, count = squares * 6, points = squares * 4, step = 36;
  const names = ["None", "Mesh", "ObjectProperty", "SkinMaterialIndex", "IntProperty"];
  const asset = Buffer.alloc(4 + 28 * 2 + 8);
  [[1, 2, 2], [3, 4, 0]].forEach(([key, kind, value], i) => {
    const o = 4 + i * 28;
    asset.writeInt32LE(key, o), asset.writeInt32LE(kind, o + 8), asset.writeInt32LE(4, o + 16), asset.writeInt32LE(value, o + 24);
  });
  const b = Buffer.alloc(400 + 17 + 13 + count * 2 + 44 + points * step + 16, 0);
  let o = 400;
  b.writeUInt32LE(1, o), b.writeUInt32LE(count / 3, o + 4 + 8), (o += 17);
  b[o + 4] = 2, b.writeUInt32LE(2, o + 5), b.writeUInt32LE(count, o + 9), (o += 13);
  for (let s = 0; s < squares; s++) [0, 1, 2, 0, 2, 3].forEach((c, k) => b.writeUInt16LE(s * 4 + c, o + (s * 6 + k) * 2));
  o += count * 2;
  b.writeUInt32LE(1, o), b.writeUInt32LE(1, o + 4), b.writeUInt32LE(step, o + 36), b.writeUInt32LE(points, o + 40), (o += 44);
  for (let s = 0; s < squares; s++)
    [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(([x, y], c) => {
      const at = o + (s * 4 + c) * step;
      b.writeFloatLE(x, at + 16), b.writeFloatLE(y, at + 20), b.writeFloatLE(s, at + 24);
      b.writeFloatLE((s % 10) / 10 + x * 0.08 + shift, at + 28), b.writeFloatLE(Math.floor(s / 10) / 10 + y * 0.08, at + 32);
    });
  const exports = [{ name: "Body_Test", classRef: -1, serialSize: 1, data: asset }, { name: "Test_SK", classRef: -2, serialSize: 1, data: b }];
  return { read: () => ({ names, exports, imports: [{ name: "ProductAsset_Body_TA" }, { name: "SkeletalMesh" }] }), exportData: (_p, e) => e.data };
}

test("a car whose places are beside the picture gets the same shape as one with them on it", () => {
  const on = mesh.read(reader(0), "Body_Test_SF.upk"), beside = mesh.read(reader(-1), "Body_Test_SF.upk");
  assert.ok(on && beside);
  assert.equal(on.skin.index.length, 600);
  assert.deepEqual(beside.skin.index, on.skin.index);
  on.skin.uv.forEach((v, i) => assert.ok(Math.abs(v - beside.skin.uv[i]) < 1e-6));
});

/** a drawing area that only notes what was asked of it (Node has no canvas) */
function fakeCanvas() {
  const log = [];
  const g = new Proxy({ measureText: () => ({ actualBoundingBoxLeft: 0, actualBoundingBoxRight: 10, actualBoundingBoxAscent: 5, actualBoundingBoxDescent: 0 }) }, { get: (o, k) => (k in o ? o[k] : (...a) => void log.push([k, ...a])), set: (o, k, v) => ((o[k] = v), true) });
  return { getContext: () => g, log };
}

test("the brush only paints the piece that changed, however many layers there are", () => {
  const made = [];
  const p = kit.painter(() => (made.push(fakeCanvas()), made[made.length - 1]));
  const rect = (x) => kit.cleanLayer({ t: "rect", x, y: 0, w: 50, h: 50, fill: "#ffffff" });
  const doc = { v: 1, base: null, layers: Array.from({ length: 40 }, (_, i) => rect(i * 10)) };
  const full = made[0].log;
  const strokes = () => full.filter((x) => x[0] === "stroke" || x[0] === "fill").length;
  assert.deepEqual(p.paint(doc, null, () => null), { x: 0, y: 0, w: kit.SIDE, h: kit.SIDE });
  assert.equal(strokes(), 40);
  assert.equal(p.paint(doc, null, () => null), null, "nothing new, nothing painted");
  full.length = 0;
  const draft = { t: "stroke", pts: [1000, 1000], line: "#ff0000", lw: 20, off: false, o: 1 };
  for (let i = 1; i <= 30; i++) {
    draft.pts.push(1000 + i * 10, 1000);
    const r = p.paint(doc, draft, () => null);
    assert.ok(i < 5 || r.w * r.h < 5000, "a small piece at the end of the line");
  }
  assert.equal(strokes(), 30, "the line itself, never the 40 layers");
  const done = { ...doc, layers: [...doc.layers, kit.cleanLayer(draft)] };
  assert.equal(p.paint(done, null, () => null), null, "let go: it is there already");
  // one layer pulled about: the piece it left and the piece it is on
  const moved = { ...done, layers: done.layers.map((x, i) => (i === 3 ? kit.moved(x, 100, 0) : x)) };
  const r = p.paint(moved, null, () => null);
  assert.ok(r.x <= 30 && r.x + r.w >= 180 && r.h < 80, JSON.stringify(r));
  p.reset();
  assert.equal(p.paint(moved, null, () => null).w, kit.SIDE, "a picture came late: everything anew");
});

test("wearing a decal of your own sets the car it is made for", () => {
  const said = [];
  const ctx = { invoke: async () => ({ list: [] }), on: (_ch, fn) => (ctx.push = fn), t: (x) => x, ui: { toast: (x) => said.push(x), addStyle() {} }, log: {}, dom: { h: () => ({}) }, icon: () => null, i18n: { language: () => "en" }, input: {}, focus: {} };
  require("../core/plugins/car-presets/decal-kit.js")(ctx);
  require("../core/plugins/car-presets/decals-ui.js")(ctx);
  ctx.push({ kind: "decals", list: [{ id: "aaaaaaaaaaaaaaaa", name: "Merc", body: 30 }] });
  const own = ctx.ownDecals;
  assert.equal(own.codes(), false, "no server for codes: no field for them");
  ctx.push({ kind: "decals", codes: true, list: own.list() });
  assert.equal(own.codes(), true, "also when the list came before anybody asked for it");
  const p = { items: {} };
  assert.equal(own.wear(p, "blue", "aaaaaaaaaaaaaaaa", true), true, "your garage car: now a Merc for good");
  assert.deepEqual([p.items.body, p.wrap], [{ id: 30, paint: 0 }, { blue: "aaaaaaaaaaaaaaaa" }]);
  p.items.body.paint = 4;
  assert.equal(own.wear(p, "blue", "aaaaaaaaaaaaaaaa", true), false);
  assert.equal(p.items.body.paint, 4, "the car it has already keeps its paint");
  const q = { items: { body: { id: 23, paint: 1 } } };
  own.wear(q, "orange", "aaaaaaaaaaaaaaaa", true);
  assert.deepEqual([q.items.body.id, q.orange.body.id, q.wrap], [23, 30, { orange: "aaaaaaaaaaaaaaaa" }]);
  const off = { items: {} };
  assert.equal(own.wear(off, "blue", "aaaaaaaaaaaaaaaa", false), false);
  assert.equal(off.items.body, undefined, "bodies are switched off in the settings");
});
