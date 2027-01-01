"use strict";

/**
 * Our decals that were made for one car, on every other car. The new car's skin is laid into the same box as the old
 * one's; every point of its picture takes what lies on the nearest place of the old car that looks the same way. That goes
 * for the picture and for everything a moving design reads (its maps), so the design itself runs on unchanged.
 * A design painted around the car (car-paint.js) needs no such way: it is painted on the new car, brought to the same size.
 *
 * Both shapes come from the player's own Rocket League (body-mesh.js). It takes about three seconds, once for each decal and
 * car, in a worker; the window draws the standing picture of a moving one (every-car-draw.js). The result is kept:
 *
 *   <dir>/lookup/<from>-<to>-<stamps>.z        for 1024 x 1024 points of the new car: the place on the old one, 2 x 16 bits
 *   <dir>/made/<hash>.png|.maps|.rla|.webp     the decal on that car. maps: a moving design's maps alone; its text always
 *                                              comes out of its own package, never from here
 *
 * The number of such a decal is 10 signs for the design and 6 for the car, as the pass's are (boost-pass/decals.js).
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const EDITION = 1;
const LOOK = 1024;
const PICTURE = 2048;
/** a piece of the old car with fewer points than this (7 a centimetre) in a view is left out */
const SMALL = 2600;
const KEEP = 120;
const BYTES = /** @type {Record<string, number>} */ ({ r8: 1, rg8: 2, rgba8: 4, rgba16: 8 });

const sha = (/** @type {string} */ s) => crypto.createHash("sha256").update(s).digest("hex");
const hex6 = (/** @type {number} */ n) => Number(n).toString(16).padStart(6, "0");

// ---------------------------------------------------------------------------- the way from one car to the other (pure)

/** the glass of a car is on its picture too, and Rocket League keeps it dark: nothing is taken from there. [u0, v0, u1, v1] */
const GLASS = /** @type {Record<number, number[]>} */ ({ 23: [0.812, 0.644, 0.914, 0.77] });

/**
 * For LOOK x LOOK points of the car `to`: the place on the picture of `from`, 0..65535 each; both are skins. `glass`: see
 * GLASS. The old car is looked at from its two sides, from above, in front and behind (car-paint.js VIEW), and the new one
 * is painted from there. Where the old one has a gap (a wheel, a window, its outline), its skin goes on the other way round,
 * as in a mirror.
 */
function lookup(from, to, glass = null) {
  const { framed, nearest } = require("./body-lay");
  const { views, cover, project } = require("./car-paint");
  const N = 1024, A = { ...from, position: framed(from) }, B = { ...to, position: framed(to) };
  // the drawing: two pictures N x N (sides; above, front and back). [picture, x0, y0, x1, y1] of each view on it
  const PART = [[0, 0, 0, N, 434], [0, 0, 434, N, N], [1, 0, 0, N, 602], [1, 0, 602, 512, N], [1, 512, 602, N, N]];
  const place = [new Int32Array(N * N).fill(-1), new Int32Array(N * N).fill(-1)], deep = [new Float32Array(N * N).fill(-1e9), new Float32Array(N * N).fill(-1e9)];
  const { position: P, normal: NO, uv, index } = A, q = [0, 0, 0];
  const looks = (/** @type {number} */ v, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) => (v === 0 ? z : v === 1 ? -z : v === 2 ? y : v === 3 ? x : -x);
  for (let k = 0; k < index.length; k += 3) {
    const t = [index[k], index[k + 1], index[k + 2]];
    const [mu, mv] = [(uv[t[0] * 2] + uv[t[1] * 2] + uv[t[2] * 2]) / 3, (uv[t[0] * 2 + 1] + uv[t[1] * 2 + 1] + uv[t[2] * 2 + 1]) / 3];
    if (glass && mu > glass[0] && mu < glass[2] && mv > glass[1] && mv < glass[3]) continue;
    const n = [0, 1, 2].map((o) => NO[t[0] * 3 + o] + NO[t[1] * 3 + o] + NO[t[2] * 3 + o]), l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (let v = 0; v < 5; v++) {
      const faces = looks(v, n[0] / l, n[1] / l, n[2] / l);
      if (faces < 0.18) continue;
      const c = t.map((i) => (project(v, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], q), [q[1] / 2, q[2] / 2, looks(v, P[i * 3], P[i * 3 + 1], P[i * 3 + 2])]));
      const d = (c[1][0] - c[0][0]) * (c[2][1] - c[0][1]) - (c[2][0] - c[0][0]) * (c[1][1] - c[0][1]);
      if (Math.abs(d) < 1e-9) continue;
      const [pic, x0, y0, x1, y1] = PART[v], [to1, far] = [place[pic], deep[pic]];
      for (let y = Math.max(y0, Math.floor(Math.min(c[0][1], c[1][1], c[2][1]) - 0.5)); y <= Math.min(y1 - 1, Math.ceil(Math.max(c[0][1], c[1][1], c[2][1]))); y++)
        for (let x = Math.max(x0, Math.floor(Math.min(c[0][0], c[1][0], c[2][0]) - 0.5)); x <= Math.min(x1 - 1, Math.ceil(Math.max(c[0][0], c[1][0], c[2][0]))); x++) {
          const b = ((x + 0.5 - c[0][0]) * (c[2][1] - c[0][1]) - (c[2][0] - c[0][0]) * (y + 0.5 - c[0][1])) / d;
          const e = ((c[1][0] - c[0][0]) * (y + 0.5 - c[0][1]) - (x + 0.5 - c[0][0]) * (c[1][1] - c[0][1])) / d, a = 1 - b - e;
          if (a < -0.001 || b < -0.001 || e < -0.001) continue;
          const o = y * N + x, near = a * c[0][2] + b * c[1][2] + e * c[2][2] + faces * 4; // (what looks at us counts more than a rim before it)
          if (near <= far[o]) continue;
          far[o] = near;
          const u = Math.max(0, Math.min(4095, (a * uv[t[0] * 2] + b * uv[t[1] * 2] + e * uv[t[2] * 2]) * 4096)) | 0, w = Math.max(0, Math.min(4095, (a * uv[t[0] * 2 + 1] + b * uv[t[1] * 2 + 1] + e * uv[t[2] * 2 + 1]) * 4096)) | 0;
          to1[o] = w * 4096 + u;
        }
    }
  }
  // small things in front of or behind the skin (a vent, a rim, what one sees through a gap) are no part of the design
  for (const [pic, x0, y0, x1, y1] of PART) {
    const had = place[pic], far = deep[pic], seen = new Uint8Array(N * N);
    const joined = (/** @type {number} */ a, /** @type {number} */ b) => had[b] >= 0 && Math.abs(far[a] - far[b]) < 1.6 && Math.abs((had[a] % 4096) - (had[b] % 4096)) < 60 && Math.abs(((had[a] / 4096) | 0) - ((had[b] / 4096) | 0)) < 60;
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const s0 = y * N + x;
        if (had[s0] < 0 || seen[s0]) continue;
        const piece = [s0];
        seen[s0] = 1;
        for (let i = 0; i < piece.length; i++) {
          const o = piece[i], a = o % N, b = (o / N) | 0;
          for (const n of [a > x0 ? o - 1 : -1, a < x1 - 1 ? o + 1 : -1, b > y0 ? o - N : -1, b < y1 - 1 ? o + N : -1]) if (n >= 0 && !seen[n] && joined(o, n)) (seen[n] = 1), piece.push(n);
        }
        if (piece.length < SMALL) for (const o of piece) had[o] = -1;
      }
  }
  // the gaps, each view for itself
  for (const [pic, x0, y0, x1, y1] of PART) {
    const on = new Uint8Array(N * N), had = place[pic];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) on[y * N + x] = had[y * N + x] >= 0 ? 1 : 0;
    const near = nearest(on, N), fill = [];
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const o = y * N + x, e = near[o];
        if (on[o] || e < 0) continue;
        const ex = e % N, ey = (e / N) | 0;
        let m = e;
        // (not further back than its skin goes)
        for (const k of [1, 0.6, 0.3]) {
          const [mx, my] = [Math.round(ex + (ex - x) * k), Math.round(ey + (ey - y) * k)];
          if (mx >= x0 && mx < x1 && my >= y0 && my < y1 && on[my * N + mx]) { m = my * N + mx; break; }
        }
        fill.push(o, had[m]);
      }
    for (let i = 0; i < fill.length; i += 2) had[fill[i]] = fill[i + 1];
  }
  const best = new Float32Array(LOOK * LOOK * 2).fill(-1);
  cover(B, views(B), LOOK, (o, view, x, y, z) => {
    project(view, x, y, z, q);
    const [pic, x0, y0, x1, y1] = PART[view], had = place[pic];
    const fx = Math.max(x0, Math.min(x1 - 1.001, q[1] / 2 - 0.5)), fy = Math.max(y0, Math.min(y1 - 1.001, q[2] / 2 - 0.5)), gx = fx | 0, gy = fy | 0, tx = fx - gx, ty = fy - gy;
    const four = [had[gy * N + gx], had[gy * N + gx + 1], had[gy * N + N + gx], had[gy * N + N + gx + 1]], u = four.map((k) => k % 4096), v = four.map((k) => (k / 4096) | 0);
    // between four points, when they are one piece of the old picture; else the nearest
    if (Math.max(...u) - Math.min(...u) < 48 && Math.max(...v) - Math.min(...v) < 48) {
      const mid = (/** @type {number[]} */ w) => (w[0] * (1 - tx) + w[1] * tx) * (1 - ty) + (w[2] * (1 - tx) + w[3] * tx) * ty;
      (best[o * 2] = mid(u)), (best[o * 2 + 1] = mid(v));
    } else {
      const k = (ty < 0.5 ? 0 : 2) + (tx < 0.5 ? 0 : 1);
      (best[o * 2] = u[k]), (best[o * 2 + 1] = v[k]);
    }
  });
  // past the edges of the pieces: what the nearest point has
  const on = new Uint8Array(LOOK * LOOK);
  for (let i = 0; i < on.length; i++) on[i] = best[i * 2] >= 0 ? 1 : 0;
  const near = nearest(on, LOOK), out = new Uint16Array(on.length * 2);
  for (let i = 0; i < on.length; i++) {
    const k = near[i] >= 0 ? near[i] : i;
    for (const j of [0, 1]) out[i * 2 + j] = ((Math.max(0, best[k * 2 + j]) + 0.5) / 4096) * 65535;
  }
  return out;
}

/** goes over a picture side x side of the new car: each(point, place on the old one in points of a picture `wide`: x, y) */
function follow(/** @type {Uint16Array} */ way, /** @type {number} */ side, /** @type {number} */ wide, /** @type {(o: number, x: number, y: number) => void} */ each) {
  const k = wide / 65535, near = (wide / 1024) * 14;
  for (let y = 0, o = 0; y < side; y++) {
    const fy = Math.max(0, Math.min(LOOK - 1.001, ((y + 0.5) / side) * LOOK - 0.5)), y0 = fy | 0, ty = fy - y0;
    for (let x = 0; x < side; x++, o++) {
      const fx = Math.max(0, Math.min(LOOK - 1.001, ((x + 0.5) / side) * LOOK - 0.5)), x0 = fx | 0, tx = fx - x0;
      const a = (y0 * LOOK + x0) * 2, c = a + LOOK * 2;
      const [ax, ay, bx, by, cx, cy, dx, dy] = [way[a] * k, way[a + 1] * k, way[a + 2] * k, way[a + 3] * k, way[c] * k, way[c + 1] * k, way[c + 2] * k, way[c + 3] * k];
      // four that lie together on the old picture are mixed; else the nearest: another piece of it begins there
      if (Math.max(ax, bx, cx, dx) - Math.min(ax, bx, cx, dx) < near && Math.max(ay, by, cy, dy) - Math.min(ay, by, cy, dy) < near) {
        const [ux, uy, vx, vy] = [ax + (bx - ax) * tx, ay + (by - ay) * tx, cx + (dx - cx) * tx, cy + (dy - cy) * tx];
        each(o, ux + (vx - ux) * ty, uy + (vy - uy) * ty);
      } else if (ty < 0.5) tx < 0.5 ? each(o, ax, ay) : each(o, bx, by);
      else tx < 0.5 ? each(o, cx, cy) : each(o, dx, dy);
    }
  }
}

/** a picture or a map of the old car on the new one. n: numbers a point; soft: how far apart four numbers may be to be mixed */
function carry(/** @type {Uint8Array | Uint16Array} */ px, /** @type {number} */ side, /** @type {number} */ n, /** @type {Uint16Array} */ way, soft = Infinity) {
  const out = px instanceof Uint16Array ? new Uint16Array(side * side * n) : new Uint8Array(side * side * n);
  follow(way, side, side, (o, x, y) => {
    const fx = Math.max(0, Math.min(side - 1.001, x - 0.5)), fy = Math.max(0, Math.min(side - 1.001, y - 0.5)), x0 = fx | 0, y0 = fy | 0, tx = fx - x0, ty = fy - y0;
    const a = (y0 * side + x0) * n, b = a + n, c = a + side * n, d = c + n;
    let mix = true;
    if (soft !== Infinity)
      for (let j = 0; j < n && mix; j++) mix = Math.max(px[a + j], px[b + j], px[c + j], px[d + j]) - Math.min(px[a + j], px[b + j], px[c + j], px[d + j]) <= soft;
    if (!mix) {
      const s = ty < 0.5 ? (tx < 0.5 ? a : b) : tx < 0.5 ? c : d;
      for (let j = 0; j < n; j++) out[o * n + j] = px[s + j];
      return;
    }
    for (let j = 0; j < n; j++) {
      const u = px[a + j] + (px[b + j] - px[a + j]) * tx, v = px[c + j] + (px[d + j] - px[c + j]) * tx;
      out[o * n + j] = u + (v - u) * ty + 0.5;
    }
  });
  return out;
}

/** what a car's shape says about every point of its picture, for shape() of a design's maps; side: of the picture */
function about(/** @type {any} */ skin) {
  const { framed, lay, nearest, edges } = require("./body-lay");
  const P = framed(skin), FINE = 2048, line = nearest(edges(skin, FINE), FINE), { uv, index } = skin;
  // (how many points of 2048 a centimetre has: a light along an edge is as wide on every car)
  let flat = 0, real = 0;
  for (let k = 0; k < index.length; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]], u = [0, 1, 2].map((j) => P[b * 3 + j] - P[a * 3 + j]), v = [0, 1, 2].map((j) => P[c * 3 + j] - P[a * 3 + j]);
    flat += Math.abs((uv[b * 2] - uv[a * 2]) * (uv[c * 2 + 1] - uv[a * 2 + 1]) - (uv[c * 2] - uv[a * 2]) * (uv[b * 2 + 1] - uv[a * 2 + 1])) * FINE * FINE;
    real += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]);
  }
  const fine = Math.sqrt(flat / Math.max(1, real)) || 7;
  /** @type {Record<number, any>} */ const had = {};
  return (/** @type {number} */ side) => {
    if (had[side]) return had[side];
    const raw = lay(skin, P, side), near = nearest(raw.had, side), n = side * side, f = FINE / side;
    const pos = new Float32Array(n * 3), up = new Float32Array(n), edge = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = near[i] < 0 ? i : near[i], x = ((i % side) * f + f / 2) | 0, y = (((i / side) | 0) * f + f / 2) | 0, e = line[y * FINE + x];
      (pos[i * 3] = raw.pos[k * 3]), (pos[i * 3 + 1] = raw.pos[k * 3 + 1]), (pos[i * 3 + 2] = Math.abs(raw.pos[k * 3 + 2]));
      up[i] = raw.nor[k * 3 + 1] / (Math.hypot(raw.nor[k * 3], raw.nor[k * 3 + 1], raw.nor[k * 3 + 2]) || 1);
      edge[i] = e < 0 ? 99 : Math.hypot((e % FINE) - x, ((e / FINE) | 0) - y) / fine;
    }
    return (had[side] = { had: raw.had, pos, up, edge });
  };
}

const EDGE = 240, UP = 80;
const edgeAt = (/** @type {any} */ g, /** @type {number} */ i) => Math.min(EDGE - 1, (g.edge[i] * 12) | 0);
const upAt = (/** @type {any} */ g, /** @type {number} */ i) => Math.max(0, Math.min(UP - 1, ((g.up[i] + 1) * (UP / 2)) | 0));

/**
 * What one channel of a map says: the place on the car ("place": four numbers), how near an edge is or how far a point looks
 * up ("edge", "up": a table). null: drawn by hand, that one is carried over.
 */
function meaning(/** @type {(i: number) => number} */ v, /** @type {any} */ g) {
  const at = [];
  for (let i = 0; i < g.had.length; i += 11) if (g.had[i]) at.push(i);
  let mid = 0, all = 0;
  for (const i of at) mid += v(i);
  mid /= at.length || 1;
  for (const i of at) all += (v(i) - mid) ** 2;
  if (!(all / (at.length || 1) > 1e-7)) return { kind: "place", k: [mid, 0, 0, 0] };
  // the straight line through it all
  const A = [0, 1, 2, 3].map(() => new Float64Array(5)), row = (/** @type {number} */ i) => [1, g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]];
  for (const i of at) {
    const r = row(i);
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) A[a][b] += r[a] * r[b];
      A[a][4] += r[a] * v(i);
    }
  }
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) if (r !== c) {
    const q = A[r][c] / (A[c][c] || 1e-9);
    for (let j = c; j < 5; j++) A[r][j] -= q * A[c][j];
  }
  const k = A.map((r, i) => r[4] / (r[i] || 1e-9));
  const miss = (/** @type {(i: number) => number} */ f) => 1 - at.reduce((s, i) => s + (v(i) - f(i)) ** 2, 0) / all;
  if (miss((i) => { const r = row(i); return k[0] + k[1] * r[1] + k[2] * r[2] + k[3] * r[3]; }) > 0.99) return { kind: "place", k };
  const table = (/** @type {number} */ n, /** @type {(g: any, i: number) => number} */ where) => {
    const s = new Float64Array(n), c = new Float64Array(n);
    for (const i of at) (s[where(g, i)] += v(i)), c[where(g, i)]++;
    let last = NaN;
    const t = Array.from(s, (x, i) => (c[i] ? (last = x / c[i]) : last)), first = t.find((x) => x === x) || 0;
    return t.map((x) => (x === x ? x : first));
  };
  const edge = table(EDGE, edgeAt), up = table(UP, upAt), [e, u] = [miss((i) => edge[edgeAt(g, i)]), miss((i) => up[upAt(g, i)])];
  return e > 0.5 && e > u ? { kind: "edge", t: edge } : u > 0.85 ? { kind: "up", t: up } : null;
}

/**
 * A design as our plugin takes it (decal-designs.js pack) with its maps for the new car. What a map says about the car's
 * shape (the place, the edges, what looks at the ground) is worked out from the new shape; only what was drawn is carried.
 * A, B: about() of the old car and of the new one
 */
function carryDesign(/** @type {Buffer} */ rld, /** @type {Uint16Array} */ way, /** @type {any} */ A, /** @type {any} */ B) {
  if (rld.toString("latin1", 0, 4) !== "RLD1") throw new Error("no design");
  const h = rld.readUInt32LE(4), head = JSON.parse(rld.toString("utf8", 8, 8 + h));
  let o = 8 + h;
  const text = rld.toString("utf8", o + 4, o + 4 + rld.readUInt32LE(o));
  o += 4 + rld.readUInt32LE(o);
  const out = [rld.subarray(0, o)];
  for (const [nr, m] of head.maps.entries()) {
    // a map that is read anywhere but at the car's own point is no picture of the car (a pattern that goes on and on)
    const asks = [...text.matchAll(new RegExp(`\\bfx(Map|Point|Wrap)${nr}\\(\\s*(\\w+\\s*\\)|)`, "g"))];
    if (asks.some((a) => !/^uv\s*\)$/.test(a[2]))) {
      out.push(rld.subarray(o, o + m.side * m.side * BYTES[m.kind]));
      o += m.side * m.side * BYTES[m.kind];
      continue;
    }
    // (numbers that are read point by point must not be mixed: two halves of one, or which piece it is)
    const points = asks.some((a) => a[1] === "Point");
    const wide = m.kind === "rgba16", n = wide ? 4 : BYTES[m.kind], top = wide ? 65535 : 255, size = m.side * m.side * BYTES[m.kind];
    const part = Uint8Array.from(rld.subarray(o, o + size)), px = wide ? new Uint16Array(part.buffer) : part, [a, b] = [A(m.side), B(m.side)];
    const says = Array.from({ length: n }, (_, c) => meaning((i) => px[i * n + c] / top, a));
    const made = says.every(Boolean) ? (wide ? new Uint16Array(px.length) : new Uint8Array(px.length)) : carry(px, m.side, n, way, points ? 0 : wide ? 1800 : 40);
    says.forEach((s, c) => {
      if (!s) return;
      for (let i = 0; i < b.up.length; i++) {
        const v = s.kind === "place" ? s.k[0] + s.k[1] * b.pos[i * 3] + s.k[2] * b.pos[i * 3 + 1] + s.k[3] * b.pos[i * 3 + 2] : s.kind === "edge" ? s.t[edgeAt(b, i)] : s.t[upAt(b, i)];
        made[i * n + c] = Math.max(0, Math.min(1, v)) * top + 0.5;
      }
    });
    out.push(Buffer.from(made.buffer, made.byteOffset, made.byteLength));
    o += size;
  }
  return Buffer.concat(out);
}
/** where the maps begin in a packed design */
function mapsAt(/** @type {Buffer} */ rld) {
  const o = 8 + rld.readUInt32LE(4);
  return o + 4 + rld.readUInt32LE(o);
}

/** what the worker still knows of the last cars: the next decal on the same one goes three times as fast @type {Map<string, any>} */
const known = new Map();
function keep(/** @type {string} */ key, /** @type {() => any} */ make) {
  if (!key) return make();
  const had = known.get(key) || make();
  known.delete(key);
  known.set(key, had);
  if (known.size > 4) known.delete(/** @type {string} */ (known.keys().next().value));
  return had;
}
/**
 * One job, in the worker. { to, paint: { dir, still } } paints one; { from, to: skins, way?, rld? } carries a design's maps,
 * { ..., picture: PNG } its picture. fromKey, toKey: the cars' names and files, for what is kept between two jobs
 */
function work(/** @type {any} */ job) {
  const png = require("./png"), paint = require("./car-paint");
  if (job.paint) {
    const { framed } = require("./body-lay");
    return paint.onCar(job.paint.dir, { ...job.to, position: framed(job.to) }, job.paint.still);
  }
  const both = job.fromKey && job.toKey ? job.fromKey + ">" + job.toKey : "";
  const way = job.way || keep(both, () => lookup(job.from, job.to, job.glass));
  const out = /** @type {any} */ ({ way: job.way ? null : way, png: null, rld: null });
  if (job.picture) {
    const px = carry(png.pixels(Buffer.from(job.picture), PICTURE), PICTURE, 4, way);
    out.png = paint.toPng(Buffer.from(px.buffer, px.byteOffset, px.byteLength), PICTURE);
  }
  if (job.warm) keep(job.fromKey, () => about(job.from)), keep(job.toKey, () => about(job.to));
  if (job.rld) out.rld = carryDesign(Buffer.from(job.rld), way, keep(job.fromKey, () => about(job.from)), keep(job.toKey, () => about(job.to)));
  return out;
}

// ---------------------------------------------------------------------------- what the garage has of it

/**
 * dir: () => the folder; owned: () => our decals as wraps.js has them, locked ones too; shape: (body) => { stamp, read() -> skin } | null;
 * done: told when one is made; run: does a job somewhere else -> Promise;
 * draw: asks the window for the picture of { id }: it takes forDrawing(id) and brings it back with drawn(); null: no window
 */
function create({ dir, owned, shape, log = console, done = () => {}, run = inWorker, draw = null, patience = 8000 }) {
  const at = (/** @type {string[]} */ ...p) => path.join(dir(), ...p);
  const may = (/** @type {string} */ f) => {
    try {
      return fs.readFileSync(f);
    } catch (e) {
      return null;
    }
  };
  const put = (/** @type {string} */ f, /** @type {Buffer} */ data) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f + ".new", data);
    fs.renameSync(f + ".new", f);
  };
  const shut = (/** @type {any} */ d) => typeof d.locked === "function" && !!d.locked();
  const keyOf = (/** @type {any} */ d) => (d.onCar ? "paint:" + d.key : d.id);
  const preOf = (/** @type {any} */ d) => sha("every car:" + keyOf(d)).slice(0, 10);
  const hashOf = (/** @type {any} */ d, /** @type {number} */ body) => sha(`every car:${d.sum || d.hash}:${EDITION}`).slice(0, 14) + hex6(body);

  /** every design once, with the cars it is made for anyway */
  /** @type {any[] | null} */ let seen = null;
  /** @type {Map<string, { d: any, not: number[] }>} */ let groups = new Map();
  function all() {
    const list = owned();
    if (list === seen) return groups;
    seen = list;
    groups = new Map();
    for (const d of list) {
      const pre = preOf(d), g = groups.get(pre);
      if (g) g.not.push(d.body);
      else groups.set(pre, { d, not: [d.body] });
    }
    return groups;
  }

  /** can this car's shape be read? Found out once for every version of Rocket League's file @type {Map<number, { stamp: string, ok: boolean }>} */
  const read = new Map();
  function fits(/** @type {number} */ body) {
    const s = body > 0 ? shape(body) : null;
    if (!s) return false;
    const had = read.get(body);
    if (had && had.stamp === s.stamp) return had.ok;
    let ok = false;
    try {
      ok = !!s.read();
    } catch (e) {
      /* Rocket League keeps this one to itself */
    }
    read.set(body, { stamp: s.stamp, ok });
    return ok;
  }

  /** @type {Map<string, Promise<boolean>>} */ const busy = new Map();
  const file = (/** @type {string} */ hash, /** @type {string} */ ext) => at("made", hash + "." + ext);
  /** makes it when it is not there yet -> is it there? One at a time: each takes a whole core */
  // (one at a time; what was asked for last comes first: that is the one somebody looks at now)
  /** @type {(() => Promise<any>)[]} */ const waiting = [];
  let working = false;
  function inLine(/** @type {() => Promise<any>} */ job) {
    return new Promise((resolve, reject) => {
      waiting.push(() => job().then(resolve, reject));
      if (!working) go();
    });
  }
  async function go() {
    working = true;
    for (let f = waiting.pop(); f; f = waiting.pop()) await f();
    working = false;
  }
  function make(/** @type {string} */ id) {
    const e = resolve(id);
    if (!e) return Promise.resolve(false);
    if (fs.existsSync(file(e.hash, "png"))) return Promise.resolve(true);
    if (!busy.has(e.hash)) {
      const p = inLine(() => one(e)).catch((err) => (log.info(`decal "${e.name}" is not to be had on car ${e.body}: ${(err && err.message) || err}`), false));
      busy.set(e.hash, p.finally(() => busy.delete(e.hash)));
    }
    return /** @type {Promise<boolean>} */ (busy.get(e.hash));
  }
  /** the page with a car's decals was opened: the two seconds that are the same for every one of them are spent now */
  let warmed = "";
  function warm(/** @type {number} */ body) {
    const moving = [...all().values()].find((g) => !shut(g.d) && !g.d.onCar && !g.not.includes(body));
    const from = moving && shape(moving.d.body), to = moving && shape(body);
    if (!from || !to || warmed === `${body}-${to.stamp}`) return;
    warmed = `${body}-${to.stamp}`;
    inLine(async () => {
      const [a, b] = [from.read(), to.read()];
      if (!a || !b) return;
      const w = at("lookup", `${moving.d.body}-${body}-${from.stamp}-${to.stamp}-${EDITION}.z`);
      const r = await run({ warm: true, from: a, to: b, fromKey: `${moving.d.body}-${from.stamp}`, toKey: `${body}-${to.stamp}`, glass: GLASS[moving.d.body] || null, way: unpack(may(w)) });
      if (r.way) put(w, pack(r.way));
    }).catch(() => null);
  }
  const unpack = (/** @type {Buffer | null} */ b) => (b ? new Uint16Array(Uint8Array.from(zlib.inflateRawSync(b)).buffer) : null);
  const pack = (/** @type {Uint16Array} */ w) => zlib.deflateRawSync(Buffer.from(w.buffer, w.byteOffset, w.byteLength), { level: 3 });
  async function one(/** @type {any} */ e) {
    if (fs.existsSync(file(e.hash, "png"))) return true;
    const to = shape(e.body), d = e.of, t = Date.now();
    const skin = to && to.read();
    if (!skin) return false;
    /** @type {any} */ let r, job = null;
    if (d.onCar) r = await run({ to: skin, paint: d.onCar });
    else {
      const from = shape(d.body), old = from && from.read();
      if (!old) return false;
      const w = at("lookup", `${d.body}-${e.body}-${from.stamp}-${to.stamp}-${EDITION}.z`), way = unpack(may(w));
      job = { from: old, to: skin, fromKey: `${d.body}-${from.stamp}`, toKey: `${e.body}-${to.stamp}`, glass: GLASS[d.body] || null, way };
      r = await run({ ...job, ...(d.rld ? { rld: d.rld() } : { picture: d.picture() }) });
      if (r.way) put(w, pack(r.way));
    }
    if (r.rla) put(file(e.hash, "rla"), Buffer.from(r.rla));
    if (r.rld) put(file(e.hash, "maps"), Buffer.from(r.rld).subarray(mapsAt(Buffer.from(r.rld))));
    // the window draws a moving one and makes the small copy for friends; without one the carried picture has to do
    const pic = draw ? await byWindow(e, r.rld ? { rld: Buffer.from(r.rld) } : { picture: Buffer.from(r.png) }) : null;
    if (pic && pic.share) put(file(e.hash, "webp"), pic.share);
    const full = (r.rld && pic && pic.picture) || r.png || (await run({ ...job, way: null, picture: d.picture() })).png;
    put(file(e.hash, "png"), Buffer.from(full)); // (the last one says that all is there)
    prune();
    log.info(`decal "${e.name}" made for car ${e.body} in ${Date.now() - t} ms`);
    made = null;
    done();
    return true;
  }
  /** what the window is drawing now @type {{ id: string, what: any, end: (x: any) => void, out: boolean } | null} */ let desk = null;
  function byWindow(/** @type {any} */ e, /** @type {any} */ what) {
    return new Promise((resolve) => {
      const stop = setTimeout(() => end(null), patience), end = (/** @type {any} */ x) => (clearTimeout(stop), (desk = null), resolve(x));
      desk = { id: e.id, what, end, out: false };
      /** @type {any} */ (draw)({ id: e.id });
    });
  }
  /** for the window: { rld } or { picture }; the first window that asks gets it */
  function forDrawing(/** @type {string} */ id) {
    if (!desk || desk.id !== id || desk.out) return null;
    desk.out = true;
    return desk.what;
  }
  /** ... and back: PNG and WebP, or nothing when it could not */
  function drawn(/** @type {string} */ id, /** @type {any} */ x) {
    if (!desk || desk.id !== id) return false;
    let good = null;
    try {
      if (x && x.picture) require("./png").check(x.picture, PICTURE), (good = x);
      else if (x && x.share) good = { share: x.share };
    } catch (e) {
      /* no picture Rocket League can take */
    }
    desk.end(good);
    return !!good;
  }
  /** the ones used last stay */
  function prune() {
    const names = fs.readdirSync(at("made")).filter((n) => n.endsWith(".png"));
    if (names.length <= KEEP) return;
    for (const x of names.map((n) => ({ n, t: fs.statSync(at("made", n)).mtimeMs })).sort((a, b) => b.t - a.t).slice(KEEP))
      for (const ext of ["png", "maps", "rla", "webp"]) fs.rmSync(at("made", x.n.replace(/png$/, ext)), { force: true });
  }

  /** @type {Map<string, any>} */ const entries = new Map();
  function entry(/** @type {string} */ pre, /** @type {number} */ body) {
    const g = all().get(pre);
    if (!g || g.not.includes(body)) return null;
    const hash = hashOf(g.d, body), had = entries.get(hash);
    if (had && had.of === g.d) return had;
    // (asked for while it is not there: made now, and there when it is asked for again)
    const later = (/** @type {string} */ ext) => () => may(file(hash, ext)) || (fs.existsSync(file(hash, "png")) ? null : (void make(pre + hex6(body)), undefined));
    /** the design's own text with this car's maps */
    const rld = () => {
      const maps = later("maps")();
      if (!maps) return maps;
      const own = g.d.rld(), at0 = mapsAt(own);
      return own.length - at0 === maps.length ? Buffer.concat([own.subarray(0, at0), maps]) : null;
    };
    const e = {
      id: pre + hex6(body), name: g.d.name, body, hash, anim: g.d.anim, of: g.d, later: true, locked: () => shut(g.d),
      picture: () => later("png")() || undefined, thumb: () => g.d.thumb(), share: () => may(file(hash, "webp")) || undefined,
      ...(g.d.onCar ? { rla: g.d.rla ? later("rla") : null } : { rld: g.d.rld ? rld : null }),
    };
    entries.set(hash, e);
    return e;
  }
  /** one of them by its id or by the hash of its picture, whoever's it is; null: none of these */
  function resolve(/** @type {any} */ x) {
    const s = String(x || ""), body = /^[0-9a-f]+$/.test(s) ? parseInt(s.slice(-6), 16) : 0;
    if (!(body > 0)) return null;
    if (s.length === 16) return entry(s.slice(0, 10), body);
    if (s.length === 20) for (const [pre, g] of all()) if (hashOf(g.d, body) === s) return entry(pre, body);
    return null;
  }
  /** what is made already, of what the player has @type {any[] | null} */ let made = null, for_ = null;
  function ready() {
    const g = all();
    if (made && for_ === g) return made;
    let names = [];
    try {
      names = fs.readdirSync(at("made")).filter((n) => /^[0-9a-f]{20}\.png$/.test(n));
    } catch (e) {
      /* none yet */
    }
    for_ = g;
    return (made = names.map((n) => resolve(n.slice(0, 20))).filter(Boolean));
  }
  /** what the garage offers on every car but those it is made for anyway (not) */
  function families() {
    // (its small picture is the one of the decal it comes from, which the garage has already)
    return [...all()].filter(([, g]) => !shut(g.d)).map(([pre, g]) => ({ pre, key: pre, name: g.d.name, anim: g.d.anim, of: g.d.id, not: g.not }));
  }
  return { resolve, ready, families, fits, warm, make, forDrawing, drawn };
}

/** jobs go to one worker, one after the other (create() sees to that); it ends when it had nothing to do for a while */
/** @type {any} */ let helper = null;
function inWorker(/** @type {any} */ job) {
  return new Promise((resolve, reject) => {
    const { Worker } = require("worker_threads");
    const w = helper || (helper = new Worker(__filename, { workerData: { everyCar: true } }));
    clearTimeout(w.rest);
    w.ref();
    const end = (/** @type {() => void} */ f, over = false) => {
      clearTimeout(stop);
      w.off("message", said);
      w.off("error", broke);
      w.unref(); // (resting it holds nobody up)
      const away = () => (helper === w && (helper = null), w.terminate());
      if (over) away();
      else {
        w.rest = setTimeout(away, 60000);
        if (w.rest.unref) w.rest.unref();
      }
      f();
    };
    const said = (/** @type {any} */ m) => end(() => (m.error ? reject(new Error(m.error)) : resolve(m.done)));
    const broke = (/** @type {any} */ e) => end(() => reject(e), true);
    const stop = setTimeout(() => end(() => reject(new Error("too slow")), true), 90000);
    w.on("message", said);
    w.on("error", broke);
    w.postMessage(job);
  });
}

module.exports = { GLASS, create, lookup, follow, carry, carryDesign, meaning, about, work, LOOK, EDITION };

const wt = require("worker_threads");
if (!wt.isMainThread && wt.workerData && wt.workerData.everyCar)
  /** @type {any} */ (wt.parentPort).on("message", (/** @type {any} */ job) => {
    try {
      /** @type {any} */ (wt.parentPort).postMessage({ done: work(job) });
    } catch (e) {
      /** @type {any} */ (wt.parentPort).postMessage({ error: String((e && /** @type {any} */ (e).message) || e) });
    }
  });
