"use strict";

// The drawing tools of our designs (from scripts/car-paints/kit.mjs): everything is our own, worked out here.
// Lengths are centimetres on the car (core/plugins/car-presets/car-paint.js), y goes down.

/** true while the masks are drawn: every colour is black, but what moves is red, green or blue */
const mode = { mask: false };
const TRACK = ["#000", "#f00", "#0f0", "#00f"];
/** a colour; track 1 to 3: this part moves with that recipe */
const c = (colour, track = 0) => (colour === "none" ? "none" : mode.mask ? TRACK[track] : colour);

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 1 | s) + 0x6d2b79f5) >>> 0), ((s ^ (s >>> 14)) >>> 0) / 4294967296);
}
const f = (v) => Math.round(v * 100) / 100;
const path = (d, fill, line = "none", wide = 0, more = "") => `<path d="${d}" fill="${fill}"${wide ? ` stroke="${line}" stroke-width="${wide}" stroke-linejoin="round" stroke-linecap="round"` : ""} ${more}/>`;
const line = (d, colour, wide, more = "") => path(d, "none", colour, wide, more);
const circle = (x, y, r, fill, more = "") => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}" ${more}/>`;
const group = (x, y, s, turn, inner, flip = 1) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(turn)}) scale(${f(s * flip * 1000) / 1000} ${f(s * 1000) / 1000})">${inner}</g>`;
const poly = (pts) => "M" + pts.map((p) => `${f(p[0])} ${f(p[1])}`).join("L");
const lerp = (a, b, k) => a + (b - a) * k;

/** a smooth line through points, `n` places on it: [x, y, dx, dy] with the way it goes */
function spline(pts, n) {
  const at = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  const out = [];
  for (let k = 0; k <= n; k++) {
    const t = (k / n) * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(t)), u = t - i;
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const v = [0, 1].map((o) => 0.5 * (2 * p1[o] + (p2[o] - p0[o]) * u + (2 * p0[o] - 5 * p1[o] + 4 * p2[o] - p3[o]) * u * u + (3 * p1[o] - p0[o] - 3 * p2[o] + p3[o]) * u * u * u));
    out.push(v);
  }
  return out.map((p, k) => {
    const a = out[Math.max(0, k - 1)], b = out[Math.min(n, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0], p[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
}
/** a stroke that is wide here and thin there: wide(0..1) is half its width */
function brush(pts, wide, fill, n = 40, more = "") {
  const s = spline(pts, n);
  const l = s.map((p, i) => [p[0] - p[3] * wide(i / n), p[1] + p[2] * wide(i / n)]);
  const r = s.map((p, i) => [p[0] + p[3] * wide(i / n), p[1] - p[2] * wide(i / n)]);
  return path(poly([...l, ...r.reverse()]) + "Z", fill, "none", 0, more);
}

let ids = 0;
/** the same drawing is the same text, however often it is made */
const restart = () => void (ids = 0);
/** a colour that runs: stops [[0..1, colour]] */
function fade(stops, turn = 0, track = 0, round = false) {
  const id = "g" + ++ids;
  const inner = stops.map(([o, col, a = 1]) => `<stop offset="${o}" stop-color="${c(col, track)}" stop-opacity="${mode.mask ? 1 : a}"/>`).join("");
  return [`url(#${id})`, `<defs>${round ? `<radialGradient id="${id}">${inner}</radialGradient>` : `<linearGradient id="${id}" gradientTransform="rotate(${turn} .5 .5)">${inner}</linearGradient>`}</defs>`];
}
/** only inside a shape */
function inside(shape, inner) {
  const id = "c" + ++ids;
  return `<defs><clipPath id="${id}">${shape}</clipPath></defs><g clip-path="url(#${id})">${inner}</g>`;
}

// ------------------------------------------------------------------ flowers

/** a cherry blossom */
function blossom(x, y, r, turn, [light, deep, heart, ink], track = 0) {
  let s = "";
  for (let i = 0; i < 5; i++) {
    const d = "M0 0C-5.2 -2.4 -5.6 -8 -1.8 -10.2L0 -8.6L1.8 -10.2C5.6 -8 5.2 -2.4 0 0Z";
    s += `<g transform="rotate(${i * 72})">${path(d, c(light, track), c(ink, track), 0.45)}${path("M0 0C-2.4 -2 -2.6 -5 0 -6.6C2.6 -5 2.4 -2 0 0Z", c(deep, track), "none", 0, 'opacity=".55"')}</g>`;
  }
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698 + 0.3, l = 2.6 + (i % 3) * 0.6;
    s += line(`M0 0L${f(Math.cos(a) * l)} ${f(Math.sin(a) * l)}`, c(heart, track), 0.22) + circle(Math.cos(a) * l, Math.sin(a) * l, 0.42, c(heart, track));
  }
  return group(x, y, r / 10, turn, s);
}
const bud = (x, y, r, turn, [light, deep, , ink]) => group(x, y, r / 10, turn, path("M0 4C-5 2 -4.6 -6 0 -9C4.6 -6 5 2 0 4Z", c(light), c(ink), 0.5) + path("M0 4C-2 1 -1.6 -4 0 -9C2 -5 3 1 0 4Z", c(deep), "none", 0, 'opacity=".6"') + path("M-2.6 3L0 -0.4L2.6 3L0 5.4Z", c("#6b2b35")));
const petal = (x, y, r, turn, colour) => group(x, y, r / 10, turn, path("M0 9C-6 4 -6 -5 -1.4 -9L0 -7L1.4 -9C6 -5 6 4 0 9Z", c(colour)));
function petals(n, seed, [x0, y0, x1, y1], colours, [r0, r1] = [0.5, 1.2]) {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) s += petal(lerp(x0, x1, R()), lerp(y0, y1, R()), lerp(r0, r1, R()), R() * 360, colours[i % colours.length]);
  return s;
}
/** a gnarled branch with twigs, blossoms and buds on it. main: its points; flowers: how many of them get one */
function branch(main, thick, bark, colours, { seed = 1, twigs = 9, size = 2.6, flowers = 0.8, light = "" } = {}) {
  const R = rng(seed);
  const s = spline(main, 60);
  let wood = brush(main, (t) => lerp(thick, thick * 0.18, t) * (0.86 + 0.28 * Math.abs(Math.sin(t * 17 + seed))), c(bark), 80), shine = "", bloom = "";
  if (light) shine += brush(main.map(([x, y]) => [x - thick * 0.15, y - thick * 0.3]), (t) => lerp(thick, thick * 0.1, t) * 0.18, c(light), 60);
  const put = (x, y, k) => {
    if (R() > flowers) return;
    bloom += R() < 0.24 ? bud(x, y, size * 0.62 * k, R() * 360, colours) : blossom(x, y, size * k * lerp(0.75, 1.2, R()), R() * 72, colours);
  };
  for (let i = 0; i < twigs; i++) {
    const t = lerp(0.12, 0.98, (i + R() * 0.6) / twigs), p = s[Math.floor(t * 60)], way = i % 2 ? 1 : -1;
    const a = Math.atan2(p[3], p[2]) + way * lerp(0.5, 1.15, R()), l = thick * lerp(4, 8, R()) * (1.15 - t * 0.55);
    const q = [p[0] + Math.cos(a) * l * 0.5, p[1] + Math.sin(a) * l * 0.5], e = [p[0] + Math.cos(a - way * 0.35) * l, p[1] + Math.sin(a - way * 0.35) * l];
    wood += brush([[p[0], p[1]], [q[0], q[1]], e], (u) => lerp(thick * 0.34, thick * 0.07, u), c(bark), 16);
    put(e[0], e[1], 1);
    if (R() < 0.75) put(q[0] + (R() - 0.5) * 2, q[1] + (R() - 0.5) * 2, 0.85);
    if (R() < 0.5) {
      const b = a + way * 0.7, z = [q[0] + Math.cos(b) * l * 0.4, q[1] + Math.sin(b) * l * 0.4];
      wood += brush([[q[0], q[1]], z], (u) => lerp(thick * 0.18, thick * 0.05, u), c(bark), 8);
      put(z[0], z[1], 0.7);
    }
  }
  const e = s[60];
  put(e[0], e[1], 1);
  return wood + shine + bloom;
}

// ------------------------------------------------------------------ clouds, waves

/** a cloud curl of the old prints */
function curl(x, y, r, turn, colour, wide, track = 0, flip = 1) {
  const pts = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 3.4, l = r * (1 - i / 50);
    pts.push([Math.cos(a) * l, Math.sin(a) * l]);
  }
  return group(x, y, 1, turn, line(poly(pts), c(colour, track), wide), flip);
}
function cloud(x, y, s, colour, wide, track = 0, fill = "none") {
  const base = "M-14 3C-17 2 -16 -2 -12.500 -1.500C-12.500 -6 -6.500 -7 -4.500 -3.500C-3 -8.500 5 -8.500 5.500 -3C9 -5.500 13 -2.500 11.500 0.500C15 0.500 15.500 3 13.500 3Z";
  return group(x, y, s, 0, path(base, c(fill), c(colour, track), wide / s) + curl(-8, -2.3, 2.4, 20, colour, wide / s, track) + curl(1, -3.5, 3, 40, colour, wide / s, track) + curl(9, -0.9, 1.8, 10, colour, wide / s, track));
}
/** the scales of the sea, row by row */
function seigaiha(x0, y0, x1, y1, r, colour, wide, back) {
  let s = "";
  let row = 0;
  for (let y = y0; y < y1 + r; y += r * 0.5, row++)
    for (let x = x0 + (row % 2 ? r : 0); x < x1 + r; x += r * 2) {
      s += circle(x, y, r, c(back));
      for (const k of [1, 0.72, 0.44]) s += `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * k)}" fill="none" stroke="${c(colour)}" stroke-width="${wide}"/>`;
    }
  return s;
}
/** the fingers of foam on a breaking wave: each ends in smaller ones */
function foam(x, y, a, l, R, [white, ink], deep = 2, bend = 1) {
  let s = "";
  const n = deep ? 3 : 0;
  const e = [x + Math.cos(a + bend * 0.35) * l, y + Math.sin(a + bend * 0.35) * l], m = [x + Math.cos(a - bend * 0.1) * l * 0.55, y + Math.sin(a - bend * 0.1) * l * 0.55];
  const arm = (k, col) => brush([[x, y], m, e, [e[0] + Math.cos(a + bend * 1.5) * l * 0.28, e[1] + Math.sin(a + bend * 1.5) * l * 0.28]], (t) => l * lerp(0.23, 0.07, t) + k, col, 14);
  s += arm(l * 0.045, c(ink)) ;
  for (let i = 0; i < n; i++) s += foam(lerp(m[0], e[0], i / 2), lerp(m[1], e[1], i / 2), a + (i - 1) * 0.75 + (R() - 0.5) * 0.4, l * lerp(0.42, 0.56, R()), R, [white, ink], deep - 1, bend);
  return s + arm(0, c(white));
}
/** a breaking wave between two lines, with its stripes and its foam. outer, inner: points from its foot to its tip */
function wave(outer, inner, tones, { seed = 3, lines = 7, claws = 26, size = 4, from = 0.3, bend = 1, track = 0 } = {}) {
  const R = rng(seed), n = 60;
  const o = spline(outer, n), i = spline(inner, n);
  const between = (k) => o.map((p, j) => [lerp(p[0], i[j][0], k), lerp(p[1], i[j][1], k)]);
  let s = path(poly([...between(0), ...between(1).reverse()]) + "Z", c(tones.deep), c(tones.ink), 0.3);
  for (let l = 0; l < lines; l++) {
    const k = (l + 0.5) / lines, half = 0.24 / lines;
    s += path(poly([...between(k - half), ...between(k + half).map((p, j) => [p[0], p[1]]).reverse()]) + "Z", c(l % 3 === 1 ? tones.white : l % 3 ? tones.light : tones.mid, l % 3 === 1 ? 0 : track));
  }
  let back = "", front = "";
  for (let q = 0; q < claws; q++) {
    const t = lerp(from, 1, q / (claws - 1)), p = o[Math.round(t * n)], a = Math.atan2(p[3], p[2]);
    const l = size * lerp(0.55, 1.1, Math.sin(Math.PI * Math.min(1, (t - from) / (1 - from) * 0.8 + 0.2))) * lerp(0.8, 1.2, R());
    back += foam(p[0], p[1], a - bend * lerp(0.9, 0.1, (t - from) / (1 - from)), l, R, [tones.white, tones.ink], 2, bend);
    front += circle(p[0] + (R() - 0.5) * size * 0.7, p[1] + (R() * 0.8) * size * 0.5, size * lerp(0.16, 0.34, R()), c(tones.white));
  }
  s += back + front;
  for (let q = 0; q < claws * 3; q++) {
    const t = lerp(from + 0.15, 1, R()), p = o[Math.round(t * n)];
    s += circle(p[0] + p[2] * size * R() * 2 + p[3] * size * lerp(0.6, 2.4, R()) * bend, p[1] + p[3] * size * R() * 2 - p[2] * size * lerp(0.6, 2.4, R()) * bend, lerp(0.1, 0.32, R()), c(tones.white));
  }
  return s;
}

// ------------------------------------------------------------------ the dragon

/** its body along points from the tail to the neck, with scales, a back of spikes and the belly's plates */
function serpent(pts, wide, { fill, ink, glow = ink, n = 170, w = 0.22, track = 0, flip = 1 }) {
  const s = spline(pts, n);
  const W = (t) => wide * Math.min(1, 0.12 + t * 2.1) * (t > 0.86 ? lerp(1, 0.78, (t - 0.86) / 0.14) : 1);
  const at = (i, k) => {
    const p = s[Math.max(0, Math.min(n, Math.round(i)))], h = W(Math.max(0, Math.min(n, i)) / n);
    return [p[0] + p[3] * h * k * flip, p[1] - p[2] * h * k * flip];
  };
  let spikes = "", scales = "", plates = "";
  for (let i = 6; i < n - 4; i += 4) {
    const a = at(i - 2, 0.95), b = at(i + 2, 0.95), e = at(i - 4, 1.62);
    spikes += path(`M${f(a[0])} ${f(a[1])}Q${f(lerp(a[0], e[0], 0.6))} ${f(lerp(a[1], e[1], 0.6))} ${f(e[0])} ${f(e[1])}Q${f(b[0])} ${f(lerp(b[1], e[1], 0.3))} ${f(b[0])} ${f(b[1])}Z`, c(fill), c(ink, track), w);
  }
  const body = path(poly([...s.map((_, i) => at(i, 1)), ...s.map((_, i) => at(i, -1)).reverse()]) + "Z", c(fill), c(ink, track), w * 1.7);
  const step = 3;
  for (let i = step; i < n - 1; i += step)
    for (let j = 0; j < 4; j++) {
      const k0 = 0.98 - j * 0.38 - ((i / step) % 2 ? 0.19 : 0), k1 = k0 - 0.38;
      if (k1 < -0.56) continue;
      const a = at(i, k0), b = at(i, k1), m = at(i - step * 1.25, (k0 + k1) / 2);
      scales += `M${f(a[0])} ${f(a[1])}Q${f(2 * m[0] - (a[0] + b[0]) / 2)} ${f(2 * m[1] - (a[1] + b[1]) / 2)} ${f(b[0])} ${f(b[1])}`;
    }
  for (let i = 2; i < n; i += 3) {
    const a = at(i, -0.6), b = at(i + 1, -0.98);
    plates += `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`;
  }
  return spikes + body + line(scales, c(glow, track), w * 0.8) + line(plates, c(ink, track), w * 0.9) + line(poly(s.map((_, i) => at(i, -0.6))), c(ink, track), w);
}
/** its head, 17 long, looking to the right; the neck comes in at 0/0 */
function dragonHead({ fill, ink, hot, mouth, w = 0.24, track = 0, eye = 0 }) {
  const I = c(ink, track), F = c(fill);
  let s = "";
  // the mane, lock by lock
  for (let i = 0; i < 13; i++) {
    const a = lerp(-2.3, 2.45, i / 12), l = 11 - Math.abs(i - 5) * 0.55 + (i % 2) * 2.2, bx = 2.6 - Math.abs(i - 6) * 0.05, by = lerp(-4.6, 4.8, i / 12);
    const e = [bx - Math.cos(a * 0.42) * l, by + Math.sin(a * 0.42) * l * 1.05], q = [bx - l * 0.45, by + (i < 6 ? -2.6 : 2.2)];
    s += path(`M${bx} ${f(by - 0.95)}Q${f(q[0])} ${f(q[1] - 0.8)} ${f(e[0])} ${f(e[1])}Q${f(q[0] + 1.8)} ${f(q[1] + 1.1)} ${bx} ${f(by + 0.95)}Z`, F, I, w) + line(`M${bx - 0.6} ${f(by)}Q${f(q[0] + 1)} ${f(q[1] + 0.2)} ${f(lerp(e[0], q[0], 0.35))} ${f(lerp(e[1], q[1], 0.35))}`, I, w * 0.6);
  }
  // horns
  for (const [dx, dy, k] of [[1.4, 0.5, 0.86], [0, 0, 1]])
    s += group(dx, dy, k, 0, path("M4.6 -4.2C2 -7.600 -2.500 -8.600 -6 -11.800C-4.500 -11.200 -3.600 -11.300 -2.600 -10.900C-3.300 -12 -3.200 -13 -3.600 -14C-1.800 -11.600 0.400 -10.700 2.400 -9.300C4.600 -7.800 6 -6 6.400 -4.200Z", F, I, w) + line("M4.200 -6.400L5.600 -7M2.600 -7.700L3.800 -8.600M0.600 -8.800L1.600 -9.800", I, w * 0.8));
  // the ear
  s += path("M3.200 -3.400C0.600 -4.600 -1.800 -4.200 -3.600 -5C-2.400 -2.600 0 -1.200 3 -1.400Z", F, I, w);
  // the lower jaw, the mouth, the tongue
  s += path("M3 2.200C4.600 3.400 8.800 4.400 12.400 3.200C13.600 2.800 14.700 3.300 14.300 4.500C13.600 6.200 10.400 7 7.400 6.700C4 6.600 1 5.400 -0.500 3.400Z", F, I, w);
  s += path("M4.600 1.400C6.400 0.600 10.500 0.600 13.800 0.400L12.600 3.200C9.400 4.400 5.800 3.700 4 2.600Z", c(mouth), I, w * 0.8);
  s += path("M5.500 2.900C8 1.600 10.500 2.800 12.600 1.700C13.800 1.100 14.900 1.500 15.900 0.900C15.300 2.400 13.900 2.300 13 2.800C10.700 4 8.400 3.200 5.500 2.900Z", c(hot), I, w * 0.6);
  // the skull: brow, nose, nostril
  s += path("M0 -3.400C2 -5.600 5.400 -5.800 7.600 -4.600C8.600 -5 9.500 -4.700 10 -3.900C11.400 -4 13 -4.200 14.200 -3.200C15.800 -3.500 17 -2.300 16.500 -1C16.200 0.100 15 0.600 14 0.300C12.500 1 10.600 0.600 9 1C7 1.300 5.400 1.300 4.400 2.400C3 3.200 1 3 -0.500 2.200Z", F, I, w * 1.2);
  // teeth
  s += path("M13.700 0.400L13.100 2.500L12.400 0.700ZM11.900 0.800L11.500 1.900L10.900 0.800ZM10.400 0.800L10 1.800L9.400 0.900ZM8.900 1L8.500 1.900L7.900 1.100ZM7.300 1.200L6.900 2L6.300 1.300Z", c("#fff6dc"), I, w * 0.5);
  s += path("M12.500 3.200L12.300 1.300L11.500 3.500ZM10.700 3.700L10.500 2.500L9.800 3.900ZM9 4L8.800 3L8.200 4Z", c("#fff6dc"), I, w * 0.5);
  // the eye under its brow
  s += path("M6.200 -3C7.600 -3.900 9.300 -3.300 9.700 -2.100C8.600 -1.500 7 -1.700 6.200 -3Z", c(hot, eye), I, w) + path("M8 -3.200L8.500 -2.500L8.200 -1.800L7.700 -2.500Z", c("#140404"));
  s += line("M4.800 -4.200C6.200 -5 8.600 -4.700 10.100 -3.200M5 -2C6 -0.800 8.200 -0.700 10 -1.200M3.200 -2.600C3.800 -1 4.600 0 6.200 0.200M1.600 -2.800C1.600 -1 2.200 0.600 3.400 1.400", I, w);
  s += line("M14.300 -1C13.700 -1.900 14.800 -2.700 15.500 -2.100C16 -1.600 15.500 -1 15 -1.200", I, w) + line("M11 -3.200C11.400 -2.300 12.400 -1.900 13.300 -2.200M11.600 -0.900C12.400 -0.500 13.200 -0.600 13.800 -0.900M1 4.200C3 5.300 6 5.500 8.600 5.200", I, w * 0.8);
  // whiskers and beard
  s += brush([[15, 0], [18.500, 1.500], [20, -2.500], [24, -4.500], [27, -2.500]], (t) => 0.26 * (1 - t) + 0.04, I, 40) + brush([[14.200, 0.300], [16.500, 4.500], [20.500, 4], [23.500, 7]], (t) => 0.24 * (1 - t) + 0.04, I, 40);
  for (let i = 0; i < 4; i++) s += path(`M${7.5 + i * 1.4} 6.500Q${6.5 + i * 1.3} ${9 + (i % 2)} ${8.3 + i * 1.2} ${11 - Math.abs(i - 1)}Q${8.4 + i * 1.5} 8.500 ${8.9 + i * 1.4} 6.200Z`, F, I, w * 0.8);
  return s;
}
/** a claw with four talons, 7 wide */
const talon = ({ fill, ink, w = 0.22, track = 0 }) => path("M-6 -1.600C-3.500 -2.600 -1.500 -2.400 0 -1.600C2 -3.200 4.200 -3 6 -0.900C4.400 -1.200 3 -0.900 2 -0.100C4.200 -0.200 5.600 1 6 2.900C4.700 1.800 3.200 1.500 1.700 1.500C3.200 2.500 3.600 3.900 3.200 5.400C2.400 4.100 1.200 3.200 -0.100 2.600C-0.500 3.600 -1.500 4.400 -2.800 4.500C-2 3.400 -1.900 2.600 -2.400 1.600C-3.600 1.500 -5 1.300 -6 1.800Z", c(fill), c(ink, track), w);

module.exports = { mode, c, rng, f, path, line, circle, group, poly, lerp, spline, brush, fade, inside, blossom, bud, petal, petals, branch, curl, cloud, seigaiha, foam, wave, serpent, dragonHead, talon, restart };
