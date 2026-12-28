"use strict";

/**
 * What our plugin in Rocket League needs to move a decal, as files it can read without thinking:
 *
 *   car map  "RLM1" | uint32 side | uint32 side | side x side x 4 numbers of 16 bits, 0..65535 for 0..2: for every point of
 *            the picture its place on the car (decal-fx.js: tail 0 .. nose 1, height, distance from the middle), 1 where
 *            the car is, 0 elsewhere.
 *            A pattern worked out from these runs over the car as a whole; over the picture, which is cut into pieces,
 *            it would jump at every edge
 *   recipe   "RLA1" | uint32 side | uint32 length | { v, tracks, tile? } as text | side x side x 4 bytes: where each track
 *            shows (red, green, blue: the first, second, third; stored blue first) | the player's own picture as a tile,
 *            tile x tile x 4 bytes, red first, when a pattern is made of it
 *
 * No game access here: tested on its own (test/car-presets-decal-anim.test.js).
 */

const KIT = require("./decal-kit");
const FX = require("./decal-fx");

const SIDE = 512;
const EDGE = 8; // points the map goes on beyond a piece: softened edges need them

/** @param {{ position: Float32Array, uv: Float32Array, index: Uint32Array }} skin @param {number} [side] */
function carMap(skin, side = SIDE) {
  const { position: P, uv, index } = skin;
  const f = KIT.carFrame(P);
  const px = new Float32Array(side * side * 4);
  const at = new Float64Array(9);
  for (let k = 0; k < index.length; k += 3) {
    const [i0, i1, i2] = [index[k], index[k + 1], index[k + 2]];
    const ax = uv[i0 * 2] * side - 0.5, ay = uv[i0 * 2 + 1] * side - 0.5;
    const bx = uv[i1 * 2] * side - 0.5 - ax, by = uv[i1 * 2 + 1] * side - 0.5 - ay;
    const cx = uv[i2 * 2] * side - 0.5 - ax, cy = uv[i2 * 2 + 1] * side - 0.5 - ay;
    const d = bx * cy - cx * by;
    if (Math.abs(d) < 1e-9) continue;
    for (let n = 0; n < 3; n++) {
      const i = n === 0 ? i0 : n === 1 ? i1 : i2;
      at[n * 3] = (P[i * 3] - f.x) / f.long;
      at[n * 3 + 1] = (P[i * 3 + 1] - f.y) / f.long;
      at[n * 3 + 2] = P[i * 3 + 2] / f.long;
    }
    const x0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))), x1 = Math.min(side - 1, Math.ceil(ax + Math.max(0, bx, cx)));
    const y0 = Math.max(0, Math.floor(ay + Math.min(0, by, cy))), y1 = Math.min(side - 1, Math.ceil(ay + Math.max(0, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const b = ((x - ax) * cy - cx * (y - ay)) / d;
        const c = (bx * (y - ay) - (x - ax) * by) / d;
        const a = 1 - b - c;
        if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
        const o = (y * side + x) * 4;
        const high = a * at[1] + b * at[4] + c * at[7];
        // two parts of the car on one place of the picture: the upper one is what is looked at
        if (px[o + 3] && high < px[o + 1]) continue;
        px[o] = a * at[0] + b * at[3] + c * at[6];
        px[o + 1] = high;
        px[o + 2] = Math.abs(a * at[2] + b * at[5] + c * at[8]); // left and right often share a place: what counts is how far out it is
        px[o + 3] = 1;
      }
  }
  beyond(px, side);
  const out = new Uint16Array(px.length);
  for (let i = 0; i < px.length; i++) out[i] = Math.round(Math.max(0, Math.min(2, px[i])) * 32767.5);
  const head = Buffer.alloc(12);
  head.write("RLM1", 0, "latin1");
  head.writeUInt32LE(side, 4);
  head.writeUInt32LE(side, 8);
  return Buffer.concat([head, Buffer.from(out.buffer)]);
}

/** the places carried on past the edges of the pieces, the way they were going */
function beyond(px, side) {
  const WAYS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
  const known = (x, y) => x >= 0 && y >= 0 && x < side && y < side && px[(y * side + x) * 4 + 3] > 0;
  const asked = new Uint8Array(side * side);
  let rim = [];
  const ask = (x, y) => {
    for (let w = 0; w < 8; w++) {
      const nx = x + WAYS[w][0], ny = y + WAYS[w][1];
      if (nx < 0 || ny < 0 || nx >= side || ny >= side) continue;
      const i = ny * side + nx;
      if (!asked[i] && !px[i * 4 + 3]) (asked[i] = 1), rim.push(i);
    }
  };
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) if (px[(y * side + x) * 4 + 3]) ask(x, y);
  for (let round = 0; round < EDGE && rim.length; round++) {
    const now = rim;
    const made = new Float32Array(now.length * 3);
    for (let r = 0; r < now.length; r++) {
      const x = now[r] % side, y = Math.floor(now[r] / side);
      let n = 0;
      for (let w = 0; w < 8; w++) {
        const dx = WAYS[w][0], dy = WAYS[w][1];
        if (!known(x + dx, y + dy)) continue;
        const a = ((y + dy) * side + x + dx) * 4;
        const b = known(x + 2 * dx, y + 2 * dy) ? ((y + 2 * dy) * side + x + 2 * dx) * 4 : a;
        for (let j = 0; j < 3; j++) {
          const step = px[a + j] - px[b + j];
          made[r * 3 + j] += px[a + j] + (Math.abs(step) < 0.02 ? step : 0); // (a jump is another part of the car)
        }
        n++;
      }
      for (let j = 0; j < 3; j++) made[r * 3 + j] /= n;
    }
    for (let r = 0; r < now.length; r++) {
      const o = now[r] * 4;
      for (let j = 0; j < 3; j++) px[o + j] = made[r * 3 + j];
      px[o + 3] = 1;
    }
    rim = [];
    if (round + 1 < EDGE) for (const i of now) ask(i % side, Math.floor(i / side));
  }
}

/** a decal's recipe with its masks (pixels, blue first) for the plugin; tile: { side, pixels } red first, or null */
function recipe(tracks, pixels, side, tile) {
  const text = Buffer.from(JSON.stringify({ v: 1, tracks, ...(tile ? { tile: tile.side } : {}) }), "utf8");
  const head = Buffer.alloc(12);
  head.write("RLA1", 0, "latin1");
  head.writeUInt32LE(side, 4);
  head.writeUInt32LE(text.length, 8);
  return Buffer.concat([head, text, pixels, ...(tile ? [tile.pixels] : [])]);
}

/**
 * A recipe on its way to a friend: behind the small picture they always got ("RIFF" says itself where that ends). A
 * BoostHub that knows nothing of it shows the picture, one that hands it on hands all of it on.
 *   the picture | "BHA1" | uint32 length, { v, tracks } as text | uint32 length, the masks (PNG) | uint32 length, the tile (PNG)
 */
const MARK = Buffer.from("BHA1", "latin1");
const pictureEnd = (b) => (Buffer.isBuffer(b) && b.length > 12 && b.toString("latin1", 0, 4) === "RIFF" ? b.readUInt32LE(4) + 8 + (b.readUInt32LE(4) & 1) : 0);
function withMotion(picture, m) {
  const end = pictureEnd(picture);
  if (!end || end > picture.length || !m) return picture;
  const part = (b) => {
    const n = Buffer.alloc(4);
    n.writeUInt32LE(b.length, 0);
    return Buffer.concat([n, b]);
  };
  return Buffer.concat([picture.subarray(0, end), MARK, part(Buffer.from(JSON.stringify({ v: 1, tracks: m.tracks }), "utf8")), part(m.masks), part(m.tile || Buffer.alloc(0))]);
}
/** { tracks, masks, tile } as they came (the pictures are looked at by whoever keeps them), or null */
function motionOf(b) {
  const end = pictureEnd(b);
  if (!end || b.length < end + 16 || !b.subarray(end, end + 4).equals(MARK)) return null;
  const parts = [];
  let at = end + 4;
  for (let i = 0; i < 3; i++) {
    if (at + 4 > b.length) return null;
    const n = b.readUInt32LE(at);
    at += 4;
    if (n > b.length - at) return null;
    parts.push(b.subarray(at, at + n));
    at += n;
  }
  try {
    const tracks = FX.cleanTracks(JSON.parse(parts[0].toString("utf8")).tracks);
    return tracks.length ? { tracks, masks: Buffer.from(parts[1]), tile: parts[2].length ? Buffer.from(parts[2]) : null } : null;
  } catch (e) {
    return null;
  }
}

module.exports = { carMap, recipe, withMotion, motionOf, pictureEnd, SIDE };
