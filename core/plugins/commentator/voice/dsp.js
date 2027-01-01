"use strict";

/**
 * From a calm reading to a caster who loses it (pure): the voice goes up and moves more, gets brighter and louder. The pitch
 * is changed grain by grain (PSOLA), so the voice stays the same person and does not turn into a cartoon.
 */
const RATE = 24000;

/** pitch every 5 ms: period in samples, 0 where there is no voice */
function track(x) {
  const hop = RATE * 0.005, size = Math.round(RATE * 0.034), lo = Math.floor(RATE / 380), hi = Math.floor(RATE / 72);
  const n = Math.max(0, Math.floor((x.length - size - hi) / hop));
  const out = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const s = Math.floor(f * hop);
    let e = 0;
    for (let i = 0; i < size; i += 2) e += x[s + i] * x[s + i];
    if (e / (size / 2) < 0.0004) continue;
    let best = 0, at = 0;
    for (let l = lo; l <= hi; l++) {
      let c = 0, e2 = 0;
      for (let i = 0; i < size; i += 3) (c += x[s + i] * x[s + i + l]), (e2 += x[s + i + l] * x[s + i + l]);
      const r = c / Math.sqrt((e * 2) / 3 * e2 + 1e-9);
      // (the shorter period wins when they are as good as equal: no octave down)
      if (r > best + 0.02) (best = r), (at = l);
    }
    if (best > 0.55) out[f] = at;
  }
  const m = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    const w = [];
    for (let k = -3; k <= 3; k++) if (out[f + k] > 0) w.push(out[f + k]);
    m[f] = out[f] && w.length > 2 ? w.sort((a, b) => a - b)[w.length >> 1] : 0;
  }
  return m;
}

/** @param {Float32Array} x @param {{ pitch?: number, range?: number }} o pitch 1.3: a third higher; range 1.3: it moves more */
function lift(x, o) {
  const p = track(x), hop = RATE * 0.005;
  const voiced = [...p].filter((v) => v > 0).sort((a, b) => a - b);
  if (!voiced.length) return x;
  const mid = voiced[voiced.length >> 1];
  const at = (/** @type {number} */ i) => p[Math.min(p.length - 1, Math.max(0, Math.round(i / hop)))] || 0;
  // where the grains are taken from
  const marks = [];
  for (let i = 0; i < x.length; ) {
    const T = at(i);
    if (!T) {
      marks.push([i, hop, 0]);
      i += hop;
      continue;
    }
    let best = i, v = -1;
    const w = Math.floor(T * 0.22);
    for (let k = Math.max(0, Math.round(i) - w); k <= Math.min(x.length - 1, Math.round(i) + w); k++) if (x[k] > v) (v = x[k]), (best = k);
    marks.push([best, T, 1]);
    i = best + T;
  }
  const y = new Float32Array(x.length), sum = new Float32Array(x.length);
  let m = 0;
  for (let i = 0; i < x.length; ) {
    while (m + 1 < marks.length && Math.abs(marks[m + 1][0] - i) <= Math.abs(marks[m][0] - i)) m++;
    const [c, T, v] = marks[m];
    const k = v ? Math.min(1.9, Math.max(0.7, (o.pitch || 1) * Math.pow(mid / T, (o.range || 1) - 1))) : 1;
    const r = Math.round(T);
    for (let j = -r; j <= r; j++) {
      const a = Math.round(c) + j, b = Math.round(i) + j;
      if (a < 0 || b < 0 || a >= x.length || b >= x.length) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * j) / r);
      y[b] += x[a] * w;
      sum[b] += w;
    }
    i += T / k;
  }
  for (let i = 0; i < y.length; i++) if (sum[i] > 0.3) y[i] /= Math.max(0.6, sum[i]);
  return y;
}

/** one biquad: high shelf or peak or high pass */
function filter(x, type, f, gain, q = 0.7) {
  const A = Math.pow(10, gain / 40), w = (2 * Math.PI * f) / RATE, c = Math.cos(w), s = Math.sin(w) / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === "peak") [b0, b1, b2, a0, a1, a2] = [1 + s * A, -2 * c, 1 - s * A, 1 + s / A, -2 * c, 1 - s / A];
  else if (type === "high") [b0, b1, b2, a0, a1, a2] = [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + s, -2 * c, 1 - s];
  else {
    const r = 2 * Math.sqrt(A) * s;
    [b0, b1, b2, a0, a1, a2] = [A * (A + 1 + (A - 1) * c + r), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - r), A + 1 - (A - 1) * c + r, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - r];
  }
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = (b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    (x2 = x1), (x1 = x[i]), (y2 = y1), (y1 = v), (y[i] = v);
  }
  return y;
}
/** the levels: 0 talking, 1 lively, 2 loud, 3 losing it */
const HEAT = [
  { speed: 1.06, pitch: 1, range: 1, tilt: 1, drive: 1.6 },
  { speed: 1.14, pitch: 1.1, range: 1.15, tilt: 2, drive: 2 },
  { speed: 1.16, pitch: 1.27, range: 1.3, tilt: 4, drive: 2.6 },
  { speed: 1.08, pitch: 1.45, range: 1.4, tilt: 6, drive: 3.4 },
];
/** a line as it goes on air: silence cut, lifted, brighter, even in loudness @param {Float32Array} raw @param {number} heat */
function air(raw, heat) {
  const h = HEAT[Math.max(0, Math.min(3, heat))];
  let a = 0, b = raw.length;
  while (a < b && Math.abs(raw[a]) < 0.012) a++;
  while (b > a && Math.abs(raw[b - 1]) < 0.012) b--;
  let x = raw.slice(Math.max(0, a - 480), Math.min(raw.length, b + 1200));
  if (h.pitch !== 1 || h.range !== 1) x = lift(x, h);
  x = filter(x, "high", 95, 0);
  if (heat >= 2) x = filter(x, "peak", 1250, heat === 3 ? 4 : 2.5, 0.9);
  x = filter(x, "shelf", 2600, h.tilt);
  let e = 0, n = 0;
  for (const v of x) if (Math.abs(v) > 0.01) (e += v * v), n++;
  const k = 0.13 / Math.max(1e-4, Math.sqrt(e / Math.max(1, n)));
  let top = 0;
  for (let i = 0; i < x.length; i++) (x[i] = Math.tanh(x[i] * k * h.drive) / Math.tanh(h.drive)), (top = Math.max(top, Math.abs(x[i])));
  const out = new Float32Array(x.length), g = 0.9 / Math.max(0.2, top);
  for (let i = 0; i < x.length; i++) out[i] = x[i] * g * Math.min(1, i / 60, (x.length - i) / 240);
  return out;
}
module.exports = { RATE, HEAT, track, lift, filter, air };
