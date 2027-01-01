"use strict";

/**
 * A car's skin laid on its picture, for everything that works a design out for a car (every-car.js, boost-pass/car-maps.js):
 * where each point of the picture is on the car, which way it looks, where the car's own edges run. Pure, no game access.
 */

/** every car as long, high and wide as the Octane the designs are drawn on */
const BOX = { x: [-61, 74.5], y: [-10.5, 44], z: 40 };
/** how sharp a fold is an edge */
const FOLD = Math.cos((38 * Math.PI) / 180);
/** less than this many points of 2048 in one piece is no edge of the car */
const SHORT = 200;

/** the shape moved into BOX: positions and normals */
function framed(skin) {
  const P = skin.position, n = P.length / 3, out = new Float32Array(P.length);
  let [x0, x1, y0, y1, z1] = [1e9, -1e9, 1e9, -1e9, 1];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [P[i * 3], P[i * 3 + 1], Math.abs(P[i * 3 + 2])];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z > z1) z1 = z;
  }
  const [kx, ky, kz] = [(BOX.x[1] - BOX.x[0]) / Math.max(1, x1 - x0), (BOX.y[1] - BOX.y[0]) / Math.max(1, y1 - y0), BOX.z / z1];
  for (let i = 0; i < n; i++) {
    out[i * 3] = BOX.x[0] + (P[i * 3] - x0) * kx;
    out[i * 3 + 1] = BOX.y[0] + (P[i * 3 + 1] - y0) * ky;
    out[i * 3 + 2] = P[i * 3 + 2] * kz;
  }
  return out;
}

/** the car's skin laid on the picture: place and normal of every point, had: 1 where the car is */
function lay(skin, P, side) {
  const { normal: N, uv, index } = skin;
  const pos = new Float32Array(side * side * 3), nor = new Float32Array(side * side * 3), had = new Uint8Array(side * side);
  for (let k = 0; k + 2 < index.length; k += 3) {
    const [i0, i1, i2] = [index[k], index[k + 1], index[k + 2]];
    const ax = uv[i0 * 2] * side - 0.5, ay = uv[i0 * 2 + 1] * side - 0.5;
    const bx = uv[i1 * 2] * side - 0.5 - ax, by = uv[i1 * 2 + 1] * side - 0.5 - ay, cx = uv[i2 * 2] * side - 0.5 - ax, cy = uv[i2 * 2 + 1] * side - 0.5 - ay;
    const d = bx * cy - cx * by;
    if (Math.abs(d) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(ax + Math.min(0, bx, cx))), x1 = Math.min(side - 1, Math.ceil(ax + Math.max(0, bx, cx)));
    const y0 = Math.max(0, Math.floor(ay + Math.min(0, by, cy))), y1 = Math.min(side - 1, Math.ceil(ay + Math.max(0, by, cy)));
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const b = ((x - ax) * cy - cx * (y - ay)) / d, c = (bx * (y - ay) - (x - ax) * by) / d, a = 1 - b - c;
        if (a < -1e-4 || b < -1e-4 || c < -1e-4) continue;
        const o = y * side + x;
        const up = a * P[i0 * 3 + 1] + b * P[i1 * 3 + 1] + c * P[i2 * 3 + 1];
        // two parts on one place: the upper one is what is looked at; left and right of the car on one: always the right one
        if (had[o]) {
          const over = up - pos[o * 3 + 1];
          if (over < -0.25 || (over < 0.25 && a * P[i0 * 3 + 2] + b * P[i1 * 3 + 2] + c * P[i2 * 3 + 2] <= pos[o * 3 + 2])) continue;
        }
        had[o] = 1;
        for (let j = 0; j < 3; j++) {
          pos[o * 3 + j] = a * P[i0 * 3 + j] + b * P[i1 * 3 + j] + c * P[i2 * 3 + j];
          nor[o * 3 + j] = a * N[i0 * 3 + j] + b * N[i1 * 3 + j] + c * N[i2 * 3 + j];
        }
      }
  }
  return { pos, nor, had };
}

/** for every point the nearest one that counts, in two passes each way: exact enough for soft edges */
function nearest(on, side) {
  const from = new Int32Array(side * side).fill(-1);
  for (let i = 0; i < on.length; i++) if (on[i]) from[i] = i;
  const better = (o, x, y, n) => {
    const f = from[n];
    if (f < 0) return;
    const h = from[o], fx = (f % side) - x, fy = ((f / side) | 0) - y;
    if (h < 0) return void (from[o] = f);
    const hx = (h % side) - x, hy = ((h / side) | 0) - y;
    if (fx * fx + fy * fy < hx * hx + hy * hy) from[o] = f;
  };
  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const o = y * side + x;
      if (x) better(o, x, y, o - 1);
      if (y) better(o, x, y, o - side), x && better(o, x, y, o - side - 1), x < side - 1 && better(o, x, y, o - side + 1);
    }
    for (let x = side - 2; x >= 0; x--) better(y * side + x, x, y, y * side + x + 1);
  }
  for (let y = side - 1; y >= 0; y--) {
    for (let x = side - 1; x >= 0; x--) {
      const o = y * side + x;
      if (x < side - 1) better(o, x, y, o + 1);
      if (y < side - 1) better(o, x, y, o + side), x && better(o, x, y, o + side - 1), x < side - 1 && better(o, x, y, o + side + 1);
    }
    for (let x = 1; x < side; x++) better(y * side + x, x, y, y * side + x - 1);
  }
  return from;
}

/** the car's own edges as lines of points on a picture side x side: folds and open ends, no short bits */
function edges(skin, side) {
  const { position: P, uv, index } = skin;
  const at = (i) => [Math.round(uv[i * 2] * side), Math.round(uv[i * 2 + 1] * side)];
  const all = new Map(), seen = new Set();
  for (let k = 0; k + 2 < index.length; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]], [pa, pb, pc] = [at(a), at(b), at(c)];
    const place = [pa.join(), pb.join(), pc.join()].sort().join("|");
    if (seen.has(place)) continue;
    seen.add(place);
    const u = [0, 1, 2].map((i) => P[b * 3 + i] - P[a * 3 + i]), v = [0, 1, 2].map((i) => P[c * 3 + i] - P[a * 3 + i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n);
    if (!l) continue;
    for (const [q, r] of [[pa, pb], [pb, pc], [pc, pa]]) {
      const [s, e] = q[0] < r[0] || (q[0] === r[0] && q[1] < r[1]) ? [q, r] : [r, q];
      if (s[0] === e[0] && s[1] === e[1]) continue;
      const key = s.join() + "|" + e.join(), had = all.get(key);
      if (had) had.n.push(n.map((w) => w / l));
      else all.set(key, { p: [...s, ...e], n: [n.map((w) => w / l)] });
    }
  }
  const lines = [...all.values()].filter((x) => x.n.length === 1 || x.n[0][0] * x.n[1][0] + x.n[0][1] * x.n[1][1] + x.n[0][2] * x.n[1][2] < FOLD).map((x) => x.p);
  const ends = new Map();
  lines.forEach((p, i) => [p[0] + "," + p[1], p[2] + "," + p[3]].forEach((k) => (ends.has(k) ? ends.get(k).push(i) : ends.set(k, [i]))));
  const on = new Uint8Array(side * side), done = new Uint8Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    if (done[i]) continue;
    const open = [i], group = [];
    let long = 0;
    done[i] = 1;
    while (open.length) {
      const j = open.pop(), p = lines[j];
      group.push(p);
      long += Math.hypot(p[2] - p[0], p[3] - p[1]);
      for (const k of [p[0] + "," + p[1], p[2] + "," + p[3]]) for (const m of ends.get(k)) if (!done[m]) (done[m] = 1), open.push(m);
    }
    if (long < SHORT) continue;
    for (const [x0, y0, x1, y1] of group) {
      const n = Math.max(1, Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let s = 0; s <= n; s++) {
        const x = Math.round(x0 + ((x1 - x0) * s) / n), y = Math.round(y0 + ((y1 - y0) * s) / n);
        if (x >= 0 && y >= 0 && x < side && y < side) on[y * side + x] = 1;
      }
    }
  }
  return on;
}

/** the pieces of the picture, numbered */
function parts(had, side) {
  const id = new Uint16Array(side * side), open = [];
  let n = 0;
  for (let i = 0; i < had.length; i++) {
    if (!had[i] || id[i]) continue;
    id[i] = ++n;
    open.push(i);
    while (open.length) {
      const o = open.pop(), x = o % side;
      for (const m of [x ? o - 1 : -1, x < side - 1 ? o + 1 : -1, o - side, o + side]) if (m >= 0 && m < had.length && had[m] && !id[m]) (id[m] = n), open.push(m);
    }
  }
  return id;
}

module.exports = { BOX, framed, lay, nearest, edges, parts };
