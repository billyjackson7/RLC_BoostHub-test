"use strict";

/**
 * What the shaders of the pass ask about a car (art/lib.js says what each map holds), worked out from its shape in the
 * player's own Rocket League (car-presets/body-mesh.js): the same designs on every car whose shape can be read. Nothing of
 * the game is shipped. The numbers are the same on every PC.
 *
 *   make(skin) -> [map0, map1, map2: 1024 x 1024 x 4 bytes, map3: 512 x 512 x 4 numbers of 16 bits]   about a second
 *
 * No game access here: test/boost-pass-decals.test.js. As a worker it takes { skin } and answers with the maps.
 */

const { framed, lay, nearest, edges, parts } = require("../car-presets/body-lay");
const SIDE = 1024;
const FINE = 2048;
const rng = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const ease = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

/** cells around points that stand in a jittered grid: how far to the border (cm) and the cell's number */
function cells(q, step, seed) {
  const [nx, ny, nz] = [Math.ceil(170 / step) + 2, Math.ceil(80 / step) + 2, Math.ceil(64 / step) + 2];
  const g = new Float32Array(nx * ny * nz * 4), R = rng(seed);
  for (let x = 0, o = 0; x < nx; x++) for (let y = 0; y < ny; y++) for (let z = 0; z < nz; z++, o += 4) {
    g[o] = -78 + (x + R() - 0.5) * step; g[o + 1] = -22 + (y + R() - 0.5) * step; g[o + 2] = -8 + (z + R() - 0.5) * step; g[o + 3] = R();
  }
  const n = q.length / 3, far = new Float32Array(n), id = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [q[i * 3], q[i * 3 + 1], Math.abs(q[i * 3 + 2])];
    const [cx, cy, cz] = [Math.round((x + 78) / step), Math.round((y + 22) / step), Math.round((z + 8) / step)];
    let [d1, d2, b1, b2] = [1e9, 1e9, 0, 0];
    for (let a = Math.max(0, cx - 1); a <= Math.min(nx - 1, cx + 1); a++) for (let b = Math.max(0, cy - 1); b <= Math.min(ny - 1, cy + 1); b++) for (let c = Math.max(0, cz - 1); c <= Math.min(nz - 1, cz + 1); c++) {
      const o = ((a * ny + b) * nz + c) * 4, [u, v, w] = [g[o] - x, g[o + 1] - y, g[o + 2] - z], d = u * u + v * v + w * w;
      if (d < d1) (d2 = d1), (b2 = b1), (d1 = d), (b1 = o);
      else if (d < d2) (d2 = d), (b2 = o);
    }
    far[i] = (d2 - d1) / (2 * Math.hypot(g[b1] - g[b2], g[b1 + 1] - g[b2 + 1], g[b1 + 2] - g[b2 + 2]) + 1e-6);
    id[i] = g[b1 + 3];
  }
  return { far, id };
}

/** @param {{ position: Float32Array, normal: Int8Array, uv: Float32Array, index: Uint32Array }} skin @returns {(Uint8Array | Uint16Array)[]} */
function make(skin) {
  const P = framed(skin), n = SIDE * SIDE;
  const raw = lay(skin, P, SIDE), near = nearest(raw.had, SIDE);
  const q = new Float32Array(n * 3), nn = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const f = near[i] < 0 ? i : near[i];
    const l = Math.hypot(raw.nor[f * 3], raw.nor[f * 3 + 1], raw.nor[f * 3 + 2]) || 1;
    for (let j = 0; j < 3; j++) (q[i * 3 + j] = raw.pos[f * 3 + j]), (nn[i * 3 + j] = raw.nor[f * 3 + j] / l);
  }
  // 0: the edges, brightness, the part, up
  const line = nearest(edges(skin, FINE), FINE);
  const map0 = new Uint8Array(n * 4), part = parts(raw.had, SIDE), R = rng(4), num = Float32Array.from({ length: 4096 }, () => R());
  for (let y = 0, i = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, i++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const [a, b] = [x * 2 + (k & 1), y * 2 + (k >> 1)], f = line[b * FINE + a];
      sum += f < 0 ? 64 : Math.min(64, Math.hypot((f % FINE) - a, ((f / FINE) | 0) - b));
    }
    const up = nn[i * 3 + 1];
    map0[i * 4] = Math.sqrt(sum / 256) * 255 + 0.5;
    map0[i * 4 + 1] = raw.had[i] || (near[i] >= 0 && Math.hypot((near[i] % SIDE) - x, ((near[i] / SIDE) | 0) - y) < 8) ? (1 - 0.85 * ease(-0.3, -0.75, up)) * 255 + 0.5 : 0;
    map0[i * 4 + 2] = num[part[near[i] < 0 ? i : near[i]] & 4095] * 255;
    map0[i * 4 + 3] = (up * 0.5 + 0.5) * 255 + 0.5;
  }
  // 1: straight cuts through the car
  const r = rng(21), planes = [];
  for (let k = 0; k < 24; k++) {
    const a = (0.22 + r() * 0.83) * (k % 2 ? 1 : -1), h = r() * 2 * Math.PI, m = [Math.sin(a), Math.cos(a) * Math.sin(h), Math.cos(a) * Math.cos(h)];
    const c = [-56 + r() * 128, 2 + r() * 28, k % 3 ? 2 + r() * 22 : 20 + r() * 13];
    planes.push([...m, m[0] * c[0] + m[1] * c[1] + m[2] * c[2]]);
  }
  const bits = new Uint32Array(n), rim = new Float32Array(n).fill(99);
  for (let k = 0; k < 24; k++) {
    const [a, b, c, d] = planes[k];
    for (let i = 0; i < n; i++) {
      const z = q[i * 3 + 2], v = q[i * 3] * a + q[i * 3 + 1] * b + Math.abs(z) * c - d;
      if (v > 0) bits[i] |= 1 << k;
      const e = nn[i * 3] * a + nn[i * 3 + 1] * b + (z < 0 ? -nn[i * 3 + 2] : nn[i * 3 + 2]) * c, w = Math.abs(v) / Math.sqrt(clamp(1 - e * e, 0.12, 1));
      if (w < rim[i]) rim[i] = w;
    }
  }
  const facets = new Map();
  for (let i = 0; i < n; i++) {
    const b = bits[i] >>> 0;
    let f = facets.get(b);
    if (!f) {
      const s = rng((Math.imul(b ^ 0x9e3779b9, 0x85ebca6b) >>> 0) + 7), a = s() * 2 * Math.PI, l = Math.sqrt(0.2 + 0.8 * s());
      facets.set(b, (f = { c: Math.cos(a), s: Math.sin(a), l, n: 0, x: 0, y: 0, z: 0 }));
    }
    f.n++; f.x += q[i * 3]; f.y += q[i * 3 + 1]; f.z += Math.abs(q[i * 3 + 2]);
  }
  const map1 = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const f = facets.get(bits[i] >>> 0);
    const lean = clamp(((q[i * 3] - f.x / f.n) * f.c + ((q[i * 3 + 1] - f.y / f.n) * 0.9 + Math.abs(q[i * 3 + 2]) - f.z / f.n) * f.s) / 26 + 0.5, 0, 1);
    map1[i * 4] = (f.c * f.l * 0.5 + 0.5) * 255 + 0.5; map1[i * 4 + 1] = (f.s * f.l * 0.5 + 0.5) * 255 + 0.5;
    map1[i * 4 + 2] = Math.sqrt(Math.min(1, rim[i] / 6)) * 255 + 0.5; map1[i * 4 + 3] = lean * 255 + 0.5;
  }
  // 2: cells, big and small
  const [big, small] = [cells(q, 13, 5), cells(q, 5, 9)], map2 = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    map2[i * 4] = Math.sqrt(clamp(big.far[i] / 6, 0, 1)) * 255 + 0.5; map2[i * 4 + 1] = big.id[i] * 255;
    map2[i * 4 + 2] = Math.sqrt(clamp(small.far[i] / 2.5, 0, 1)) * 255 + 0.5; map2[i * 4 + 3] = small.id[i] * 255;
  }
  // 3: the place; where left and right meet, or two parts, nothing is mixed
  const half = SIDE / 2, map3 = new Uint16Array(half * half * 4);
  for (let y = 0, o = 0; y < half; y++) for (let x = 0; x < half; x++, o += 4) {
    const four = [y * 2 * SIDE + x * 2, y * 2 * SIDE + x * 2 + 1, (y * 2 + 1) * SIDE + x * 2, (y * 2 + 1) * SIDE + x * 2 + 1];
    const first = four[0], v = [0, 0, 0, 0];
    let jump = false;
    for (const i of four) for (let j = 0; j < 3; j++) (v[j] += q[i * 3 + j] / 4), (jump = jump || Math.abs(q[i * 3 + j] - q[first * 3 + j]) > 2.5);
    if (jump) for (let j = 0; j < 3; j++) v[j] = q[first * 3 + j];
    map3[o] = clamp((v[0] + 70) / 160, 0, 1) * 65535; map3[o + 1] = clamp((v[1] + 20) / 80, 0, 1) * 65535; map3[o + 2] = clamp((v[2] + 50) / 100, 0, 1) * 65535;
    map3[o + 3] = (nn[first * 3] * 0.5 + 0.5) * 65535;
  }
  return [map0, map1, map2, map3];
}
module.exports = { make, SIDE, EDITION: 1 };

const wt = require("worker_threads");
if (!wt.isMainThread && wt.workerData && wt.workerData.boostPass) {
  const maps = make(wt.workerData.skin);
  wt.parentPort.postMessage(maps, maps.map((m) => m.buffer));
}
