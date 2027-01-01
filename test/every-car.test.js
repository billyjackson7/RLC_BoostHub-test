"use strict";

/** what was made for one car on every other one (car-presets/every-car.js) */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const EVERY = require("../core/plugins/car-presets/every-car");
const designs = require("../core/plugins/car-presets/decal-designs");
const wraps = require("../core/plugins/car-presets/wraps");
const png = require("../core/plugins/car-presets/png");
const { tempDir } = require("./fixtures/temp");

const quiet = { info() {}, warn() {} };
/** a box on wheels: five sides, each a field of its own on the picture. order: which field is where */
function box(long, high, wide, order = [0, 1, 2, 3, 4]) {
  const P = [], N = [], U = [], I = [], n = 8;
  const sides = [
    (a, b) => [[(a - 0.5) * long, b * high, wide / 2], [0, 0, 127]],
    (a, b) => [[(a - 0.5) * long, b * high, -wide / 2], [0, 0, -127]],
    (a, b) => [[(a - 0.5) * long, high, (b - 0.5) * wide], [0, 127, 0]],
    (a, b) => [[long / 2, b * high, (a - 0.5) * wide], [127, 0, 0]],
    (a, b) => [[-long / 2, b * high, (a - 0.5) * wide], [-127, 0, 0]],
  ];
  sides.forEach((f, s) => {
    const base = P.length / 3, k = order[s], [u0, v0] = [(k % 3) / 3 + 0.02, ((k / 3) | 0) / 2 + 0.02];
    for (let y = 0; y <= n; y++) for (let x = 0; x <= n; x++) {
      const [p, m] = f(x / n, y / n);
      P.push(...p), N.push(...m), U.push(u0 + (x / n) * 0.29, v0 + (y / n) * 0.45);
      if (x < n && y < n) { const i = base + y * (n + 1) + x; I.push(i, i + 1, i + n + 1, i + 1, i + n + 2, i + n + 1); }
    }
  });
  return { position: new Float32Array(P), normal: new Int8Array(N), uv: new Float32Array(U), index: new Uint32Array(I) };
}
const OLD = box(130, 50, 80), NEW = box(110, 40, 90, [3, 4, 0, 2, 1]);
const S = 512;
const at = (skin, side = S) => require("../core/plugins/car-presets/body-lay").lay(skin, require("../core/plugins/car-presets/body-lay").framed(skin), side);
const TEXT = "// fxMap0 is the place\nvec3 design(vec2 uv, float at, float soft) { return fxMap0(uv).xyz + fxPoint1(uv).xyz + fxWrap2(uv * 4.0).xyz; }";

/** a design for the old car: where each point is, a red stripe over the nose, and a pattern that goes on and on */
function design() {
  const g = at(OLD), place = new Uint16Array(S * S * 4), red = new Uint8Array(S * S * 4), tile = new Uint8Array(S * S);
  for (let i = 0; i < S * S; i++) {
    tile[i] = (i * 7) & 255;
    red[i * 4 + 3] = 255;
    if (!g.had[i]) continue;
    for (const [j, a, b] of [[0, 70, 160], [1, 20, 80]]) place[i * 4 + j] = ((g.pos[i * 3 + j] + a) / b) * 65535;
    place[i * 4 + 2] = (Math.abs(g.pos[i * 3 + 2]) / 100) * 65535;
    red[i * 4] = g.pos[i * 3] > 30 ? 255 : 0;
  }
  const files = { "0": Buffer.from(place.buffer), "1": Buffer.from(red), "2": Buffer.from(tile) };
  return designs.pack({ side: S, loop: 8, text: TEXT, maps: [{ file: "0", side: S, kind: "rgba16" }, { file: "1", side: S, kind: "rgba8" }, { file: "2", side: S, kind: "r8" }], from: { read: (f) => files[f] } });
}
const RLD = design();
const STILL = png.encode(2048, 2048, new Uint8Array(2048 * 2048 * 4).fill(90));
const webp = Buffer.concat([Buffer.from("RIFF\0\0\0\0WEBPVP8 ", "latin1"), Buffer.alloc(40)]);
const decal = (o = {}) => ({ id: "00112233445566aa", name: "Supernova", body: 23, hash: "0123456789abcdef0123", anim: true, picture: () => STILL, thumb: () => Buffer.from("thumb"), share: () => webp, rld: () => RLD, ...o });
const shape = (body) => (body === 23 ? { stamp: "a", read: () => OLD } : body === 99 ? { stamp: "c", read: () => { throw new Error("shut"); } } : body > 0 ? { stamp: "b", read: () => NEW } : null);
const room = (t) => {
  const dir = tempDir("rlcc-every-");
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const here = async (job) => EVERY.work(job);

test("a design on another car: the place is the new car's own, a stripe stays where it was, its text is untouched", () => {
  const out = EVERY.carryDesign(RLD, EVERY.lookup(OLD, NEW), EVERY.about(OLD), EVERY.about(NEW)), head = RLD.length - S * S * (8 + 4 + 1);
  assert.equal(out.length, RLD.length);
  assert.ok(out.subarray(0, head).equals(RLD.subarray(0, head)), "what it is made of and its text");
  const g = at(NEW), place = new Uint16Array(Uint8Array.from(out.subarray(head, head + S * S * 8)).buffer), red = out.subarray(head + S * S * 8, head + S * S * 12);
  let n = 0, right = 0;
  for (let i = 0; i < S * S; i += 13) {
    if (!g.had[i]) continue;
    assert.ok(Math.abs((place[i * 4] / 65535) * 160 - 70 - g.pos[i * 3]) < 0.1 && Math.abs((place[i * 4 + 2] / 65535) * 100 - Math.abs(g.pos[i * 3 + 2])) < 0.1);
    if (Math.abs(g.pos[i * 3] - 30) < 2) continue;
    n++;
    right += (red[i * 4] > 127) === g.pos[i * 3] > 30 ? 1 : 0;
  }
  assert.ok(n > 5000 && right / n > 0.98, `${right} of ${n}`);
  assert.ok(out.subarray(head + S * S * 12).equals(RLD.subarray(head + S * S * 12)), "a pattern that goes on and on is no picture of the car");
});

test("who has a decal has it on every car, old codes too: nothing to redeem again, and what is not earned is not there", async (t) => {
  let owned = [decal(), decal({ id: "ffeeddccbbaa9988", name: "Earned later", locked: () => shut })], shut = true;
  const dir = room(t), ec = EVERY.create({ dir: () => dir, owned: () => owned, shape, log: quiet, run: here });
  const lib = wraps.create({ dir: path.join(dir, "decals"), log: quiet, gifts: () => owned, more: () => [ec] });
  assert.deepEqual(ec.families().map((f) => [f.name, f.of, f.not]), [["Supernova", "00112233445566aa", [23]]]);
  const id = ec.families()[0].pre + (403).toString(16).padStart(6, "0");
  assert.equal(lib.get(id).body, 403);
  assert.equal(lib.get(ec.families()[0].pre + (23).toString(16).padStart(6, "0")), null, "its own car has the real one");
  assert.equal(await ec.make(id), true);
  const m = lib.get(id);
  assert.ok(lib.file(id, "decal.png") && lib.unpacked(m.hash), "the picture, for Rocket League too");
  assert.equal(fs.readFileSync(lib.designed(m.hash)).length, RLD.length, "it moves on that car");
  assert.ok(lib.list().some((x) => x.id === id));
  shut = false;
  assert.equal(ec.families().length, 2, "earned: on every car at once");
  owned = [];
  assert.equal(lib.get(id), null, "without the decal it is gone everywhere");
});

test("which cars: those whose shape can be read, asked once for each file", (t) => {
  const dir = room(t), ec = EVERY.create({ dir: () => dir, owned: () => [decal()], shape, log: quiet, run: here });
  assert.deepEqual([23, 403, 99, 0].map(ec.fits), [true, true, false, false]);
});

test("the window draws it: its picture and the small one for friends; without a window the carried picture does", async (t) => {
  const dir = room(t), BLUE = png.encode(2048, 2048, new Uint8Array(2048 * 2048 * 4).fill(20));
  let asked = 0;
  const ec = EVERY.create({
    dir: () => dir, owned: () => [decal()], shape, log: quiet, run: here, patience: 60,
    draw: ({ id }) => void (asked++ === 0 && setImmediate(() => {
      assert.equal(ec.forDrawing(id).rld.length, RLD.length);
      assert.equal(ec.forDrawing(id), null, "only one window does it");
      assert.equal(ec.drawn("another", { picture: BLUE }), false);
      assert.equal(ec.drawn(id, { picture: BLUE, share: webp }), true);
    })),
  });
  const [a, b] = [403, 625].map((n) => ec.families()[0].pre + n.toString(16).padStart(6, "0"));
  assert.ok((await Promise.all([ec.make(a), ec.make(b), ec.make(a)])).every(Boolean));
  assert.ok(ec.resolve(a).picture().equals(BLUE) && ec.resolve(a).share().equals(webp));
  assert.ok(ec.resolve(b).picture() && !ec.resolve(b).picture().equals(BLUE));
  assert.equal(ec.resolve(b).share(), undefined);
  assert.equal(asked, 2);
});

test("a moving design's text only ever comes out of its own package", async (t) => {
  const dir = room(t), ec = EVERY.create({ dir: () => dir, owned: () => [decal()], shape, log: quiet, run: here });
  const id = ec.families()[0].pre + (403).toString(16).padStart(6, "0");
  await ec.make(id);
  const e = ec.resolve(id), f = path.join(dir, "made", e.hash + ".maps");
  assert.ok(!fs.readFileSync(f).includes("vec3 design"));
  assert.ok(e.rld().includes(TEXT));
  fs.writeFileSync(f, Buffer.concat([fs.readFileSync(f), Buffer.from("more")]));
  assert.equal(e.rld(), null, "maps that do not fit are not used");
});

test("another car in the preset: its decal comes along, and what somebody picked meanwhile stays", async () => {
  const ids = { free: "a".repeat(16), fen: "b".repeat(16), mine: "c".repeat(16) };
  const ctx = {
    dom: { h: () => ({}) }, t: (x) => (x && x.en) || x, decalKit: {}, on() {}, ui: { addStyle() {} },
    invoke: async (a, p) => a === "decals" ? { list: [
      { id: ids.free, name: "Oni", body: 23, ours: true }, { id: ids.fen, name: "Oni", body: 4284, ours: true }, { id: ids.mine, name: "My own", body: 23, ours: false },
    ], families: [{ pre: "0123456789", name: "Oni", of: ids.free, not: [23, 4284] }] } : a === "decalFits" ? p.body !== 99 : null,
  };
  require("../core/plugins/car-presets/decals-ui")(ctx);
  const own = ctx.ownDecals;
  await own.load();
  const go = async (wrap, body, orange) => { const p = { items: { body: { id: body } }, orange: orange ? { body: { id: orange } } : null, wrap }; const yes = await own.follow(() => p); return [yes, p.wrap]; };
  const DOM = "0123456789" + (403).toString(16).padStart(6, "0");
  assert.deepEqual(await go({ blue: ids.free }, 403), [true, { blue: DOM }]);
  assert.deepEqual(await go({ blue: DOM }, 4284), [true, { blue: ids.fen }], "a car with its own one of it gets that");
  assert.deepEqual(await go({ blue: DOM }, 23), [true, { blue: ids.free }]);
  assert.deepEqual(await go({ blue: ids.free }, 403, 23), [true, { blue: DOM, orange: ids.free }], "each team for its own car");
  assert.deepEqual(await go({ blue: ids.mine }, 403), [false, { blue: ids.mine }], "one of their own fits one car");
  assert.deepEqual(await go({ blue: ids.free }, 99), [false, { blue: ids.free }], "a car whose shape is not to be had");
  assert.deepEqual(await go(undefined, 403), [false, undefined]);
  const p = { items: { body: { id: 403 } }, orange: null, wrap: { blue: ids.free } }, later = own.follow(() => p);
  p.wrap = { blue: ids.mine };
  assert.equal(await later, false);
  assert.deepEqual(p.wrap, { blue: ids.mine });
});
