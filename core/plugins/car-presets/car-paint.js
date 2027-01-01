"use strict";

/**
 * Designs painted around the car instead of onto one car's picture: the same drawing for every body it names. Where the
 * bonnet, the doors and the roof lie on a decal's picture is read from the player's own Rocket League (body-mesh.js),
 * so nothing of the game is shipped, and the picture is made on this PC the first time somebody wears the design.
 *
 *   <folder>\<name>\paint.json   { v: 1, name, bodies: [body ids], tracks?: [recipes of decal-fx.js, at most 3] }
 *   <folder>\<name>\sides.png    2048 x 2048: the right side (seen from the right, nose to the right), below it the left
 *                                side (seen from the left, nose to the left)
 *   <folder>\<name>\top.png      2048 x 2048: from above (nose to the right, the car's right side below), below it the
 *                                front and the back, each as somebody standing there sees it
 *   <folder>\<name>\masks.png    2048 x 1024, only with tracks: both pictures again at half the size, side by side; red,
 *                                green and blue say where the first, second and third recipe shows
 *   <folder>\<name>\thumb.png    for the lists
 *
 * The drawing is in centimetres of the car (VIEW). No game access here: test/car-paint.test.js.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const zlib = require("zlib");
const png = require("./png");
const FX = require("./decal-fx");
const map = require("./decal-map");

const SIDE = 2048;
/** counts up when the same files give another picture: friends and Rocket League go by the hash */
const PAINTER = 1;
const EDGE = 12;

/** the drawing's measures: x tail to nose, y up, z to the right, all in cm from the car's own middle */
const VIEW = { x0: -66, x1: 80, y1: 50, z: 43, cm: 14, endCm: 11.8, left: 868, ends: 1204 };
const [RIGHT, LEFT, TOP, FRONT, BACK] = [0, 1, 2, 3, 4];

/** a place on the car as a point of the drawing: [picture (0 sides, 1 top), x, y] */
function project(view, x, y, z, out) {
  const V = VIEW;
  const keep = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const cx = keep(x, V.x0 + 0.2, V.x1 - 0.2), cz = keep(z, -V.z + 0.2, V.z - 0.2), cy = keep(y, -11.8, V.y1 - 0.2);
  if (view === RIGHT) (out[0] = 0), (out[1] = (cx - V.x0) * V.cm), (out[2] = (V.y1 - cy) * V.cm);
  else if (view === LEFT) (out[0] = 0), (out[1] = (V.x1 - cx) * V.cm), (out[2] = V.left + (V.y1 - cy) * V.cm);
  else if (view === TOP) (out[0] = 1), (out[1] = (cx - V.x0) * V.cm), (out[2] = (cz + V.z) * V.cm);
  else if (view === FRONT) (out[0] = 1), (out[1] = (V.z - cz) * V.endCm), (out[2] = V.ends + (V.y1 - cy) * V.endCm);
  else (out[0] = 1), (out[1] = 1024 + (cz + V.z) * V.endCm), (out[2] = V.ends + (V.y1 - cy) * V.endCm);
  return out;
}

/** from where each triangle is painted: where it looks to, and what most of its piece does as long as that is not too slanted */
function views(skin) {
  const { normal: N, uv, index } = skin;
  const n = uv.length / 2;
  const root = new Int32Array(n), place = new Int32Array(n), places = new Map();
  for (let i = 0; i < n; i++) {
    const key = Math.round(uv[i * 2] * 4096) * 8192 + Math.round(uv[i * 2 + 1] * 4096);
    const had = places.get(key);
    place[i] = had === undefined ? i : had;
    if (had === undefined) places.set(key, i);
    root[i] = i;
  }
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  for (let k = 0; k < index.length; k += 3) {
    const a = find(place[index[k]]);
    root[find(place[index[k + 1]])] = a;
    root[find(place[index[k + 2]])] = a;
  }
  const count = index.length / 3;
  const looks = new Float32Array(count * 3), first = new Uint8Array(count), whole = new Map();
  const score = (v, x, y, z) => (v === RIGHT ? z : v === LEFT ? -z : v === TOP ? Math.abs(y) : v === FRONT ? x * 0.9 : -x * 0.9);
  for (let t = 0; t < count; t++) {
    const [a, b, c] = [index[t * 3], index[t * 3 + 1], index[t * 3 + 2]];
    const v = [0, 1, 2].map((o) => N[a * 3 + o] + N[b * 3 + o] + N[c * 3 + o]);
    const l = Math.hypot(v[0], v[1], v[2]) || 1;
    for (let o = 0; o < 3; o++) looks[t * 3 + o] = v[o] / l;
    let best = TOP, most = -1;
    for (let w = 0; w < 5; w++) {
      const s = score(w, v[0] / l, v[1] / l, v[2] / l);
      if (s > most) (most = s), (best = w);
    }
    first[t] = best;
    const area = Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1]));
    const id = find(place[a]);
    let p = whole.get(id);
    if (!p) whole.set(id, (p = [0, 0, 0, 0, 0]));
    p[best] += area;
  }
  const out = new Uint8Array(count);
  for (let t = 0; t < count; t++) {
    const p = whole.get(find(place[index[t * 3]]));
    const most = p.indexOf(Math.max(...p));
    const all = p.reduce((a, b) => a + b, 0);
    out[t] = p[most] >= all * 0.6 && score(most, looks[t * 3], looks[t * 3 + 1], looks[t * 3 + 2]) > 0.42 ? most : first[t];
  }
  return out;
}

/** goes over every point of a picture side x side that the car's skin covers: each(point, view, x, y, z) */
function cover(skin, from, side, each) {
  const { position: P, uv, index } = skin;
  const high = new Float32Array(side * side).fill(-1e9);
  for (let k = 0; k < index.length; k += 3) {
    const [i0, i1, i2] = [index[k], index[k + 1], index[k + 2]];
    const ax = uv[i0 * 2] * side - 0.5, ay = uv[i0 * 2 + 1] * side - 0.5;
    const bx = uv[i1 * 2] * side - 0.5 - ax, by = uv[i1 * 2 + 1] * side - 0.5 - ay;
    const cx = uv[i2 * 2] * side - 0.5 - ax, cy = uv[i2 * 2 + 1] * side - 0.5 - ay;
    const d = bx * cy - cx * by;
    if (Math.abs(d) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))), x1 = Math.min(side - 1, Math.ceil(ax + Math.max(0, bx, cx)));
    const y0 = Math.max(0, Math.floor(ay + Math.min(0, by, cy))), y1 = Math.min(side - 1, Math.ceil(ay + Math.max(0, by, cy)));
    const view = from[k / 3];
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const b = ((x - ax) * cy - cx * (y - ay)) / d;
        const c = (bx * (y - ay) - (x - ax) * by) / d;
        const a = 1 - b - c;
        if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
        const o = y * side + x;
        const up = a * P[i0 * 3 + 1] + b * P[i1 * 3 + 1] + c * P[i2 * 3 + 1];
        if (up < high[o]) continue; // two parts on one place: the upper one is what is looked at (decal-map.js does the same)
        high[o] = up;
        each(o, view, a * P[i0 * 3] + b * P[i1 * 3] + c * P[i2 * 3], up, a * P[i0 * 3 + 2] + b * P[i1 * 3 + 2] + c * P[i2 * 3 + 2]);
      }
  }
}

/** a point between four, 4 bytes each, into out[to..to+2] */
function sample(px, wide, tall, x, y, out, to) {
  x = Math.max(0, Math.min(wide - 1.001, x - 0.5));
  y = Math.max(0, Math.min(tall - 1.001, y - 0.5));
  const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi;
  const o = (yi * wide + xi) * 4, u = o + wide * 4;
  for (let j = 0; j < 3; j++) {
    const s = px[o + j] + (px[o + 4 + j] - px[o + j]) * fx, t = px[u + j] + (px[u + 4 + j] - px[u + j]) * fx;
    out[to + j] = s + (t - s) * fy + 0.5;
  }
}

/** the colours carried on past the edges of the pieces, so no line shows where they meet */
function beyond(px, side, had) {
  let rim = [];
  const WAYS = [-1, 1, -side, side];
  const ask = (i) => {
    const x = i % side;
    for (let w = 0; w < 4; w++) {
      const n = i + WAYS[w];
      if (n < 0 || n >= had.length || (w === 0 && x === 0) || (w === 1 && x === side - 1) || had[n]) continue;
      had[n] = 2;
      px.copy(px, n * 4, i * 4, i * 4 + 3);
      rim.push(n);
    }
  };
  for (let i = 0; i < had.length; i++) if (had[i] === 1) ask(i);
  for (let round = 1; round < EDGE; round++) {
    const now = rim;
    rim = [];
    for (const i of now) ask(i);
  }
}

/** the drawing on a car: 4 bytes a point, in the order of the drawing's own */
function paint(skin, sides, top) {
  const from = views(skin);
  const out = Buffer.alloc(SIDE * SIDE * 4, 0);
  const had = new Uint8Array(SIDE * SIDE);
  const at = [0, 0, 0];
  cover(skin, from, SIDE, (o, view, x, y, z) => {
    project(view, x, y, z, at);
    sample(at[0] ? top : sides, SIDE, SIDE, at[1], at[2], out, o * 4);
    had[o] = 1;
  });
  beyond(out, SIDE, had);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  return out;
}
/** where the recipes show, on a car: as decal-map.js takes it */
function paintMasks(skin, masks) {
  const from = views(skin);
  const side = FX.MASK_SIDE;
  const out = Buffer.alloc(side * side * 4, 0);
  const had = new Uint8Array(side * side);
  const at = [0, 0, 0], one = [0, 0, 0];
  const half = SIDE / 2;
  cover(skin, from, side, (o, view, x, y, z) => {
    project(view, x, y, z, at);
    sample(masks, SIDE, half, at[1] / 2 + (at[0] ? half : 0), at[2] / 2, one, 0);
    for (let j = 0; j < 3; j++) out[o * 4 + j] = one[j];
    had[o] = 1;
  });
  beyond(out, side, had);
  return out;
}

/** pixels (blue first) as a PNG without see-through places, quickly rather than small: it stays on this PC */
function toPng(px, side) {
  const raw = Buffer.alloc(side * (1 + side * 3));
  for (let y = 0, r = 0, i = 0; y < side; y++) {
    raw[r++] = 1; // each point as the difference to the one before it
    for (let x = 0; x < side; x++, i += 4) for (let j = 2; j >= 0; j--) raw[r++] = px[i + j] - (x ? px[i - 4 + j] : 0);
  }
  return png.wrap(side, side, 2, zlib.deflateSync(raw, { level: 1 }));
}

const FILE = /^[\w-]{1,40}$/;
/** what stands behind the key of a moving design that stands still */
const STILL = "~still";

/**
 * The designs of a folder, one entry for every car, as wraps.js takes our own decals. skinOf(body): the car's skin
 * (body-mesh.js) or null when Rocket League keeps it to itself; the design is not worn on that car then.
 */
function list(home, skinOf, log = console) {
  let names = [];
  try {
    names = fs.readdirSync(home).filter((n) => FILE.test(n)).sort();
  } catch (e) {
    return [];
  }
  return names.flatMap((n) => {
    try {
      return read(path.join(home, n), n, skinOf);
    } catch (e) {
      log.warn(`a free decal is left out (${n}): ${(e && e.message) || e}`);
      return [];
    }
  });
}
function read(dir, key, skinOf) {
  const file = (name) => fs.readFileSync(path.join(dir, name));
  const head = file("paint.json");
  const j = JSON.parse(head.toString("utf8"));
  const name = String((j && j.name) || "").trim().slice(0, 32);
  const bodies = Array.isArray(j.bodies) ? j.bodies.filter((b) => Number.isInteger(b) && b > 0) : [];
  if (j.v !== 1 || !name || !bodies.length) throw new Error("paint.json: v, name, bodies");
  const tracks = FX.cleanTracks(j.tracks);
  if (tracks.length !== (j.tracks || []).length || tracks.some((t) => t.tile === "picture")) throw new Error("paint.json: tracks");
  const parts = ["sides.png", "top.png", ...(tracks.length ? ["masks.png"] : [])];
  const all = crypto.createHash("sha256").update(`${PAINTER}\n`).update(head);
  for (const f of parts) all.update(file(f));
  const sum = all.digest("hex");
  const skin = (body) => {
    const s = skinOf(body);
    if (!s) throw new Error(`the shape of car ${body} is not to be had`);
    return s;
  };
  const own = (still) => bodies.map((body) => ({
    key: still ? key + STILL : key,
    id: crypto.createHash("sha256").update(`paint:${key}${still ? STILL : ""}:${body}`).digest("hex").slice(0, 16),
    name: still ? `${name} Static` : name,
    body,
    hash: crypto.createHash("sha256").update(`${sum}${still ? STILL : ""}:${body}`).digest("hex").slice(0, 20),
    anim: !still && tracks.length > 0,
    picture: () => toPng(paint(skin(body), png.pixels(file("sides.png"), SIDE), png.pixels(file("top.png"), SIDE)), SIDE),
    thumb: () => file("thumb.png"),
    share: () => null, // (a friend with BoostHub has the design as well)
    // on any other car (every-car.js): what it is painted from, and what makes it this design
    onCar: { dir, still }, sum: sum + (still ? STILL : ""),
    rla: !still && tracks.length ? () => map.recipe(tracks, paintMasks(skin(body), png.pixels(file("masks.png"), SIDE, SIDE / 2)), FX.MASK_SIDE, null) : null,
  }));
  // one that moves is there standing still as well, as a design of its own (the static drop, plugin free-decals)
  return tracks.length ? [...own(false), ...own(true)] : own(false);
}

/** a design of a folder on a car nobody made it for: { png, rla }. skin: as big as the Octane the drawings are for (every-car.js) */
function onCar(dir, skin, still) {
  const file = (name) => fs.readFileSync(path.join(dir, name));
  const tracks = still ? [] : FX.cleanTracks(JSON.parse(file("paint.json").toString("utf8")).tracks);
  return {
    png: toPng(paint(skin, png.pixels(file("sides.png"), SIDE), png.pixels(file("top.png"), SIDE)), SIDE),
    rla: tracks.length ? map.recipe(tracks, paintMasks(skin, png.pixels(file("masks.png"), SIDE, SIDE / 2)), FX.MASK_SIDE, null) : null,
  };
}

module.exports = { list, onCar, STILL, paint, paintMasks, project, views, cover, toPng, VIEW, SIDE };
