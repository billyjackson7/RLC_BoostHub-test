"use strict";

/** The pictures of the ten themes, each about 20 wide with its middle at 0/0. p: colours, track: which recipe moves them. */
const K = require("./layers");
const { c, rng, f, path, line, circle, group, brush, lerp, inside, poly, spline, see, rect } = K;
const TAU = Math.PI * 2;
const pt = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
const turned = (n, fn) => Array.from({ length: n }, (_, i) => `<g transform="rotate(${f((i * 360) / n)})">${fn(i)}</g>`).join("");
const flipx = (s) => s + `<g transform="scale(-1 1)">${s}</g>`;

// ------------------------------------------------------------------ nature

/** a leaf from its stem at 0/8 to its tip at 0/-10 */
function leaf([a, b, vein], track = 0, w = 6) {
  let v = "M0 9V-8";
  for (let i = 0; i < 6; i++) { const y = 5 - i * 2.2, l = w * 0.72 * Math.sin(((i + 1.4) / 7.4) * Math.PI); v += `M0 ${f(y)}L${f(l)} ${f(y - 2.4)}M0 ${f(y)}L${f(-l)} ${f(y - 2.4)}`; }
  return path(`M0 8C${w} 5 ${w * 1.1} -4 0 -10C${-w * 1.1} -4 ${-w} 5 0 8Z`, c(a, track)) + path(`M0 8C${w} 5 ${w * 1.1} -4 0 -10Z`, c(b, track)) + line(v, c(vein), 0.4);
}
/** the big leaf with holes */
function monstera([a, b, vein], track = 0) {
  let half = "M0 10", s = "";
  const R = [[3.5, 10], [8.5, 8.5], [5, 6.2], [10.6, 4.6], [5.8, 2.6], [11, 0], [5.6, -1], [9.8, -4.6], [4.6, -4], [6.6, -8], [0, -11.5]];
  R.forEach(([x, y], i) => (half += i % 2 ? `Q${x + 1.6} ${y + 1.8} ${x} ${y}` : `L${x} ${y}`));
  s += path(half + "Z", c(a, track)) + `<g transform="scale(-1 1)">${path(half + "Z", c(b, track))}</g>`;
  let v = "M0 15V-10";
  for (const [x, y] of [[7, 7.6], [8.6, 3.8], [9, -0.4], [7.6, -4.6]]) v += `M0 ${y + 2.4}L${x} ${y}M0 ${y + 2.4}L${-x} ${y}`;
  return s + line(v, c(vein), 0.45);
}
function fern([a, b], track = 0, n = 15) {
  let s = "";
  for (let i = 0; i < n; i++) {
    const t = i / n, y = 11 - t * 21, l = 9.5 * Math.pow(1 - t, 0.75) * Math.min(1, 0.45 + t * 3), up = 3.4 * (1 - t * 0.4);
    s += path(`M0 ${f(y)}Q${f(l * 0.55)} ${f(y - 2.3)} ${f(l)} ${f(y - up)}Q${f(l * 0.45)} ${f(y + 0.2)} 0 ${f(y + 0.9)}Z`, c(a, track)) + path(`M0 ${f(y)}Q${f(-l * 0.55)} ${f(y - 2.3)} ${f(-l)} ${f(y - up)}Q${f(-l * 0.45)} ${f(y + 0.2)} 0 ${f(y + 0.9)}Z`, c(b, track));
  }
  return s + line("M0 14Q-0.6 0 0 -11", c(b), 0.6);
}
/** mountains from tail to nose; ridge heights around y */
const range = (seed, y, high, [colour, snow, shade], { n = 9, x0 = -70, x1 = 84, base = 66, track = 0, snowTrack = 0 } = {}) => {
  const R = rng(seed), p = [];
  for (let i = 0; i <= n; i++) p.push([lerp(x0, x1, (i + (i && i < n ? (R() - 0.5) * 0.5 : 0)) / n), y - (i % 2 ? lerp(0.6, 1, R()) : lerp(0, 0.35, R())) * high]);
  let s = path(poly([[x0, base], ...p, [x1, base]]) + "Z", c(colour, track));
  for (let i = 1; i < n; i += 2) {
    const [a, m, b] = [p[i - 1], p[i], p[i + 1] || p[i]], k = 0.42, l = [lerp(m[0], a[0], k), lerp(m[1], a[1], k)], r = [lerp(m[0], b[0], k), lerp(m[1], b[1], k)], w = r[0] - l[0];
    if (shade) s += path(`M${f(m[0])} ${f(m[1])}L${f(b[0])} ${f(b[1])}L${f(b[0])} ${base}L${f(lerp(m[0], b[0], 0.3))} ${base}L${f(m[0] - 1.5)} ${f(lerp(m[1], base, 0.4))}Z`, c(shade));
    if (snow) s += path(poly([m, r, [l[0] + w * 0.78, r[1] - high * 0.1], [l[0] + w * 0.62, Math.max(l[1], r[1]) + high * 0.05], [l[0] + w * 0.46, l[1] - high * 0.09], [l[0] + w * 0.28, l[1] + high * 0.06], l]) + "Z", c(snow, snowTrack));
  }
  return s;
};
const pine = (colour, track = 0) => path("M0 -12L3 -7H1.700L4.700 -2.500H2.600L6.200 3H3.400L7.600 8.500H1V12H-1V8.500H-7.600L-3.400 3H-6.200L-2.600 -2.500H-4.700L-1.700 -7H-3Z", c(colour, track));
const woods = (seed, y, n, colour, { x0 = -70, x1 = 84, size = [0.5, 1.1], track = 0, deep = 70 } = {}) => {
  const R = rng(seed);
  let s = rect(x0, y + 5, x1 - x0, deep, colour, track);
  for (let i = 0; i < n; i++) { const k = lerp(size[0], size[1], R()); s += group(lerp(x0, x1, (i + R() * 0.8) / n), y + 8 - k * 9, k, 0, pine(colour, track)); }
  return s;
};
function mushroom([cap, spot, stem, dark], track = 0) {
  return path("M-2.600 0C-2.200 5 -3 8 -4 10H4C3 8 2.200 5 2.600 0Z", c(stem)) + path("M0.600 0C1 5 1.500 8 1 10H4C3 8 2.200 5 2.600 0Z", c(dark), "none", 0, see(0.25)) + path("M-4.600 2.200C-2 3.400 2 3.400 4.600 2.200L3.200 0.500H-3.200Z", c(stem)) +
    path("M-10 0.500C-10.500 -7 -4 -10.500 0 -10.500C4 -10.500 10.500 -7 10 0.500C6 2.500 -6 2.500 -10 0.500Z", c(cap)) + path("M3 -10C7 -9 10.500 -6 10 0.500C8.500 1.300 7 1.600 5 1.800C8 -2 7 -7 3 -10Z", c(dark), "none", 0, see(0.3)) +
    [[-5.500, -3, 1.700], [0, -6.500, 1.900], [4.800, -2.500, 1.500], [-0.800, -1.400, 1.200], [-3.600, -7.400, 0.900], [7.900, -0.800, 0.800], [-8.300, -0.400, 0.900]].map(([x, y, r]) => circle(x, y, r, c(spot, track))).join("");
}
function butterfly([a, b, ink, spot], track = 0) {
  const w = path("M0.500 -1C2 -8 7 -11 11.500 -10C13 -7 11.500 -1.500 7 0.500C10 1.500 10.500 5.500 8 8.500C5 10.500 1.500 6 0.500 1.500Z", c(ink)) + path("M1.800 -1.200C3.200 -6.500 7 -9.200 10.600 -8.900C11.200 -6.500 9.800 -2.400 6.200 -0.600C4.200 0 2.600 -0.300 1.800 -1.200Z", c(a, track)) + path("M1.800 1.400C4 0.800 7.500 1.800 8.200 4C8.400 6 7 7.800 6.200 8C4 7.600 2.200 4.200 1.800 1.400Z", c(b, track)) +
    line("M2 -1.200L9.800 -7.600M2.200 -1L9.900 -4M2.200 1.600L7.400 6.600", c(ink), 0.45) + circle(9.700, -8.200, 0.6, c(spot)) + circle(10.500, -5.800, 0.5, c(spot)) + circle(7.300, 6.700, 0.55, c(spot));
  return flipx(w) + path("M0 -4.500C1 -3 0.900 4 0 7.500C-0.900 4 -1 -3 0 -4.500Z", c(ink)) + line("M0 -4C-0.600 -7 -2 -8.500 -3 -9M0 -4C0.600 -7 2 -8.500 3 -9", c(ink), 0.3);
}
/** a fox from the front, cut in planes */
function fox([a, b, white, ink], track = 0) {
  return flipx(path("M0 -4L4.500 -5.500L9.500 -12L10.500 -2L8 3L0 11Z", c(a)) + path("M5.800 -6L9.200 -10.500L9.600 -3.500Z", c(ink)) + path("M0 -4L4.500 -5.500L3 1L0 4Z", c(b)) + path("M8 3L10.500 -2L6.200 1L2.600 6.500L0 11Z", c(white)) + path("M2.300 0.200L6.300 -1.900L5.600 0.500L3.300 1.500Z", c(ink)) + circle(4.500, -0.300, 0.65, c(track ? "#ffd76a" : white, track))) + path("M-1.700 7.800H1.700L0 10.800Z", c(ink));
}
function stag([a, ink], track = 0) {
  const horn = brush([[1.6, -3], [4, -6.500], [8.500, -8], [10.500, -13]], (t) => 0.75 - t * 0.5, c(ink, track), 24) + brush([[4.200, -6.600], [4, -9], [5, -12]], (t) => 0.5 - t * 0.35, c(ink, track), 12) + brush([[7, -7.600], [7.500, -10], [7.400, -12.500]], (t) => 0.45 - t * 0.3, c(ink, track), 12) + brush([[9, -8.700], [11.500, -8.500], [13, -10]], (t) => 0.42 - t * 0.3, c(ink, track), 12);
  return flipx(horn + path("M0 -4.500L2.200 -3.600L7.200 -4.200L4.500 -0.700L3.200 0.500L2.400 6.500L1.600 9.800L0 10.800Z", c(a)) + path("M1.500 0.700L3 -0.300L2.900 0.900Z", c(ink))) + path("M-1.500 8.600H1.500L0.800 10.400H-0.800Z", c(ink));
}
function flower([petal, inner, heart], track = 0, n = 12) {
  return turned(n, () => path("M0 -3C2.400 -5 2.200 -9 0 -11C-2.200 -9 -2.400 -5 0 -3Z", c(petal, track))) + `<g transform="rotate(${180 / n})">${turned(n, () => path("M0 -2C1.600 -4 1.500 -7 0 -8.400C-1.500 -7 -1.600 -4 0 -2Z", c(inner, track)))}</g>` + circle(0, 0, 3.4, c(heart)) + turned(8, () => circle(0, -2.1, 0.42, c(inner)) + circle(1, -0.9, 0.35, c(inner)));
}
const rings = (colour, n, wide, { seed = 1, r = 10, track = 0 } = {}) => {
  const q = K.noise(seed, 2);
  return Array.from({ length: n }, (_, i) => { const k = (r * (i + 1)) / n; return line(poly(Array.from({ length: 60 }, (_, j) => { const a = (j / 60) * TAU, z = k * (0.86 + 0.3 * q(Math.cos(a) * 1.3 + 5 + i * 0.09, Math.sin(a) * 1.3 + 5)); return [Math.cos(a) * z, Math.sin(a) * z]; })) + "Z", c(colour, track), wide * (0.6 + 0.8 * ((i * 7) % 5) / 5)); }).join("");
};
function bee([a, ink, wing], track = 0) {
  return group(-1, -5, 1, -20, path("M0 0C-3 -3 -4 -8 -1 -9C2 -9 2 -3 0 0Z", c(wing, track), "none", 0, see(0.85))) + group(2, -5, 1, 25, path("M0 0C-3 -3 -4 -8 -1 -9C2 -9 2 -3 0 0Z", c(wing, track), "none", 0, see(0.85))) + inside(path("M-9 0C-9 -5 -3 -6 1 -5.500C6 -5 9 -3 9 0C9 3 6 5 1 5.500C-3 6 -9 5 -9 0Z", "#fff"), rect(-10, -7, 20, 14, a) + rect(-6, -7, 2.4, 14, ink) + rect(-1.4, -7, 2.6, 14, ink) + rect(4, -7, 6, 14, ink)) + circle(7, -1, 0.8, c(wing)) + path("M-9 -0.800L-11.500 0L-9 0.800Z", c(ink)) + line("M8 -3C9 -5 10 -5.500 11 -5.500", c(ink), 0.4);
}

// ------------------------------------------------------------------ space

function planet([a, b, d, light], track = 0, { ring = "", turn = -18, seed = 2, ringTrack = 0, r = 8 } = {}) {
  const q = K.noise(seed, 2);
  let bands = "";
  for (let i = 0; i < 9; i++) { const y = -r + (i * r) / 4.5; bands += path(poly([...Array.from({ length: 17 }, (_, j) => [-r - 1 + j * ((r + 1) / 8), y + (q(j * 0.6, i) - 0.5) * 2]), [r + 1, y + 1.7], [-r - 1, y + 1.5]]) + "Z", c(i % 3 === 1 ? light : i % 2 ? b : a, i % 2 ? track : 0)); }
  const ball = circle(0, 0, r, c(a)) + inside(circle(0, 0, r, "#fff"), bands + path(`M${-r} ${-r}H${r * 2}V${r * 2}H${-r}C${r * 0.9} ${r * 1.2} ${r * 1.1} ${-r * 0.4} ${-r} ${-r * 1.6}Z`, c(d), "none", 0, see(0.42)));
  if (!ring) return group(0, 0, 1, turn, ball);
  const o = (k, w, col, up) => `<path d="M${-r * k} 0A${r * k} ${r * k * 0.3} 0 0 ${up ? 1 : 0} ${r * k} 0" fill="none" stroke="${c(col, ringTrack)}" stroke-width="${w}"/>`;
  return group(0, 0, 1, turn, o(1.75, 1.5, ring, true) + o(1.42, 0.7, light, true) + ball + o(1.75, 1.5, ring, false) + o(1.42, 0.7, light, false));
}
function galaxy(colours, { seed = 4, arms = 3, n = 620, track = 0, r = 12, flat = 0.62, heart = "#fff6dc" } = {}) {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const t = Math.pow(R(), 0.7), a = t * 5.6 + (i % arms) * (TAU / arms) + (R() - 0.5) * (0.35 + 0.5 * (1 - t)), l = t * r;
    s += circle(Math.cos(a) * l, Math.sin(a) * l, lerp(0.42, 0.12, t) * lerp(0.6, 1.8, R() * R()), c(colours[Math.min(colours.length - 1, Math.floor(t * colours.length + (R() - 0.5)) < 0 ? 0 : Math.floor(t * colours.length))], track));
  }
  return `<g transform="scale(1 ${flat})">${s}${circle(0, 0, r * 0.13, c(heart, track))}</g>`;
}
function rocket([body, trim, glass, dark, fire], track = 0) {
  return path("M-2.600 8C-3.200 11 -1.500 13.500 0 17C1.500 13.500 3.200 11 2.600 8Z", c(fire[0], track)) + path("M-1.400 8C-1.700 10 -0.800 11.500 0 13.500C0.800 11.500 1.700 10 1.400 8Z", c(fire[1], track)) + flipx(path("M3.500 1C6 2.500 7.600 5.500 7.200 9.500L3 7Z", c(trim))) + path("M0 -13C4 -9.500 5 -4 4.200 2C4 4.500 3.400 6.500 2.800 8H-2.800C-3.400 6.500 -4 4.500 -4.200 2C-5 -4 -4 -9.500 0 -13Z", c(body)) + path("M0 -13C4 -9.500 5 -4 4.200 2C4 4.500 3.400 6.500 2.800 8H0.800C2.500 1 2.500 -7 0 -13Z", c(dark), "none", 0, see(0.22)) + path("M0 -13C1.900 -11.300 3.100 -9.200 3.800 -7H-3.800C-3.100 -9.200 -1.900 -11.300 0 -13Z", c(trim)) + circle(0, -2.600, 2.3, c(dark)) + circle(0, -2.600, 1.7, c(glass)) + path("M-1 -3.600C-0.600 -4.200 0.200 -4.300 0.800 -4", "none", c("#ffffff"), 0.4) + rect(-3.500, 4.500, 7, 1, trim) + rect(-0.500, 2, 1, 7, trim);
}
function helmet([shell, dark, visor, shine, trim], track = 0) {
  return path("M-6 8C-9 10 -9.500 12 -9 14H9C9.500 12 9 10 6 8Z", c(shell)) + rect(-6.500, 7, 13, 2.2, dark) + circle(0, 0, 9.4, c(shell)) + path("M4 -8.500C9 -6 11 2 6.500 6.800C4 9 1 9.600 -1 9.300C5 7 7 -2 4 -8.500Z", c(dark), "none", 0, see(0.22)) + path("M-7 -1.500C-7 -6 -3 -7 0 -7C3 -7 7 -6 7 -1.500C7 3.500 4 5.500 0 5.500C-4 5.500 -7 3.500 -7 -1.500Z", c(dark)) + path("M-6.100 -1.500C-6.100 -5.300 -2.600 -6.200 0 -6.200C2.600 -6.200 6.100 -5.300 6.100 -1.500C6.100 2.900 3.500 4.700 0 4.700C-3.500 4.700 -6.100 2.900 -6.100 -1.500Z", c(visor, track)) + path("M-5 -1.800C-4.800 -4.200 -3 -5 -1 -5.200C-2.800 -3.600 -3.600 -1 -3.200 2.200C-4.500 1.200 -5.100 0 -5 -1.800Z", c(shine), "none", 0, see(0.7)) + circle(-8.900, 0.500, 1.700, c(trim)) + circle(8.900, 0.500, 1.700, c(trim)) + rect(-1, -9.600, 2, 2, trim);
}
function comet([core, tail, tail2], track = 0, len = 40) {
  let s = "";
  const R = rng(8);
  for (let i = 0; i < 15; i++) { const y = lerp(-4.2, 4.2, i / 14), l = len * lerp(0.45, 1, R()) * (1 - Math.abs(y) / 9); s += path(`M0 ${f(y * 0.62)}Q${f(-l * 0.5)} ${f(y * 1.1)} ${f(-l)} ${f(y * 1.9)}Q${f(-l * 0.5)} ${f(y * 0.9 - 0.3)} 0 ${f(y * 0.62 - 0.7)}Z`, c(i % 2 ? tail : tail2, track)); }
  return s + circle(0, 0, 3.4, c(tail, track)) + circle(0.6, 0, 2.6, c(core)) ;
}
function moon([a, d, light], { seed = 3, r = 10, n = 16, track = 0 } = {}) {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) { const p = pt(R() * TAU, Math.sqrt(R()) * r), z = lerp(0.5, 2.6, R() * R()); s += circle(p[0], p[1], z, c(d, track)) + circle(p[0] + z * 0.16, p[1] + z * 0.18, z * 0.8, c(a)) ; }
  return circle(0, 0, r, c(light)) + inside(circle(0, 0, r, "#fff"), circle(r * 0.06, r * 0.05, r * 0.985, c(a)) + s);
}
/** a sun covered by a dark ball */
function eclipse([hot, mid, black], track = 0) {
  const R = rng(5);
  let s = "";
  for (let i = 0; i < 72; i++) { const a = (i / 72) * TAU, l = lerp(9.4, 15, R() * R()), b = a + 0.05; s += `M${pt(a - 0.05, 7.6).map(f).join(" ")}L${pt(a, l).map(f).join(" ")}L${pt(b, 7.6).map(f).join(" ")}Z`; }
  return path(s, c(mid, track)) + circle(0, 0, 8.7, c(hot, track)) + circle(0, 0, 7.6, c(black)) + circle(-5.300, -5.700, 1.200, c("#ffffff"));
}
/** gas that falls around a black hole */
function hole([a, b, d, black], track = 0) {
  const arc = (r, k, w, col, up) => `<path d="M${-r} 0A${r} ${r * k} 0 0 ${up ? 1 : 0} ${r} 0" fill="none" stroke="${c(col, track)}" stroke-width="${w}" stroke-linecap="round"/>`;
  return arc(8, 0.95, 1.6, a, true) + arc(9.8, 0.9, 1, b, true) + arc(11.200, 0.85, 0.5, d, true) + arc(7.6, 0.7, 0.8, b, false) + circle(0, 0, 6.2, c(black)) + [[13.5, 0.2, 1.8, a], [15.8, 0.19, 1.1, b], [18, 0.18, 0.7, d], [11.500, 0.2, 1.1, "#ffffff"]].map(([r, k, w, col]) => arc(r, k, w, col, false)).join("");
}
function ufo([a, d, glass, lamp], track = 0) {
  return path("M-3 3L-9 16H9L3 3Z", c(lamp, track), "none", 0, see(0.4)) + path("M-5 -2C-5 -7 5 -7 5 -2Z", c(glass)) + path("M-3.500 -3.500C-3 -5 -1.500 -5.500 -0.500 -5.500", "none", c("#ffffff"), 0.5) + path("M-12 1C-9 -2.500 9 -2.500 12 1C9 4.500 -9 4.500 -12 1Z", c(a)) + path("M-12 1C-9 4.500 9 4.500 12 1C8 2.600 -8 2.600 -12 1Z", c(d)) + [-7.500, -3.800, 0, 3.800, 7.500].map((x) => circle(x, 1.600 - Math.abs(x) * 0.05, 0.8, c(lamp, track))).join("");
}
function constellation(seed, n, colour, node, track = 0) {
  const R = rng(seed);
  let x = -20, y = 0, d = "", s = "";
  for (let i = 0; i < n; i++) {
    d += `${i ? "L" : "M"}${f(x)} ${f(y)}`;
    const r = lerp(0.6, 1.5, R());
    s += path(`M0 ${f(-r * 2)}Q0 0 ${f(r * 2)} 0Q0 0 0 ${f(r * 2)}Q0 0 ${f(-r * 2)} 0Q0 0 0 ${f(-r * 2)}Z`, c(node, track), "none", 0, `transform="translate(${f(x)} ${f(y)})"`);
    x += lerp(5, 9, R()); y = Math.max(-9, Math.min(9, y + (R() - 0.5) * 15));
  }
  return line(d, c(colour), 0.28) + s;
}

// ------------------------------------------------------------------ the sea

function fish([a, b, fin, ink], track = 0) {
  return path("M-6 0C-9 -4 -12 -5.500 -13.500 -5C-12.500 -2 -12.500 2 -13.500 5C-12 5.500 -9 4 -6 0Z", c(fin, track)) + path("M-3 -4C-1 -7.500 3 -8 5 -7C4 -5.500 4 -4.500 4.500 -3.800ZM-1 4C0 6.500 2 7.500 4 7C3.200 5.800 3 4.800 3.200 4Z", c(fin, track)) + path("M-7.500 0C-4 -5.500 4 -6.500 8 -3.500C10 -2 11 -0.800 11 0C11 0.800 10 2 8 3.500C4 6.500 -4 5.500 -7.500 0Z", c(a)) + path("M-7.500 0C-4 5.500 4 6.500 8 3.500C10 2 11 0.800 11 0C5 2.500 -2 2.500 -7.500 0Z", c(b)) + path("M-1 -4.800C0.800 -2 0.800 2 -1 4.800L1.300 5.200C3 2 3 -2 1.300 -5.200Z", c(fin)) + circle(7.200, -1.200, 1.1, c("#ffffff")) + circle(7.500, -1.200, 0.6, c(ink));
}
function koi([a, spot, ink], track = 0, bend = 1) {
  const pts = [[-12, 3 * bend], [-6, -1.5 * bend], [0, -2.2 * bend], [6, 0.4 * bend], [11, 2.6 * bend]], s = spline(pts, 40), W = (t) => 0.3 + 2.9 * Math.pow(Math.sin(Math.PI * Math.min(0.96, 0.08 + t * 0.92)), 0.8) * (0.45 + 0.75 * t);
  const e = (t, k) => { const p = s[Math.round(t * 40)]; return [p[0] - p[3] * W(t) * k, p[1] + p[2] * W(t) * k]; };
  const P = (list) => poly(list) + "Z";
  let o = path(`M${e(0, 0).map(f).join(" ")}Q-16 ${-1 + 3 * bend} -20 ${-4 + 3 * bend}Q-17 ${1 + 3 * bend} -19 ${6 + 3 * bend}Q-15 ${3 + 3 * bend} ${e(0, 0).map(f).join(" ")}Z`, c(a, track), c(ink), 0.25);
  for (const k of [1, -1]) { const p = e(0.7, k * 0.9); o += path(`M${p.map(f).join(" ")}q${-3} ${3.4 * k} ${-7} ${4.4 * k}q${1} ${-3} ${3.4} ${-5.400 * k}Z`, c(a, track), c(ink), 0.25); }
  o += path(P([...Array.from({ length: 41 }, (_, i) => e(i / 40, 1)), ...Array.from({ length: 41 }, (_, i) => e(1 - i / 40, -1))]), c(a), c(ink), 0.3);
  for (const [t0, t1, u, v] of [[0.12, 0.3, -0.9, 0.5], [0.4, 0.62, -0.95, 0.2], [0.74, 0.92, -0.6, 0.85]]) o += path(P([e(t0, (u + v) / 2), e((t0 * 2 + t1) / 3, u), e((t0 + t1 * 2) / 3, u * 0.9), e(t1, (u + v) / 2), e((t0 + t1 * 2) / 3, v), e((t0 * 2 + t1) / 3, v * 0.8)]), c(spot, track), c(spot, track), 0.7);
  return o + circle(e(0.93, 0.6)[0], e(0.93, 0.6)[1], 0.35, c(ink)) + circle(e(0.93, -0.6)[0], e(0.93, -0.6)[1], 0.35, c(ink));
}
function jelly([a, b, arm], track = 0, seed = 3) {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < 9; i++) { const x = lerp(-6, 6, i / 8), l = lerp(9, 17, R()), w = lerp(1, 2.6, R()) * (i % 2 ? 1 : -1); s += brush([[x, 0], [x + w, l * 0.33], [x - w, l * 0.66], [x + w * 0.6, l]], (t) => (i % 3 ? 0.28 : 0.75) * (1 - t * 0.8), c(i % 3 ? arm : b, track), 26, see(0.9)); }
  return s + path("M-9 0.500C-9.500 -7 -5 -10.500 0 -10.500C5 -10.500 9.500 -7 9 0.500C7.500 2.200 6 -0.200 4.500 1.200C3 2.600 1.500 0 0 1.400C-1.500 0 -3 2.600 -4.500 1.200C-6 -0.200 -7.500 2.200 -9 0.500Z", c(a)) + path("M-6.500 -1.500C-6.800 -6 -3 -8.600 0 -8.600C3 -8.600 6.800 -6 6.500 -1.500C4 -3 -4 -3 -6.500 -1.500Z", c(b, track), "none", 0, see(0.75)) + circle(-3, -5.600, 1, c("#ffffff"), see(0.6));
}
function shark([a, belly, ink, eye], track = 0) {
  return path("M-13 0C-16 -4 -18 -7.500 -18.500 -9.500C-14.500 -8 -11.500 -5 -10 -2ZM-13 0C-15.500 2.500 -16.500 5 -16.500 7C-13.500 5.500 -11.500 3.500 -10 1.500Z", c(a)) + path("M-2 -4.500C-1 -9.500 1 -12.500 4 -13C3.500 -9.500 4 -6.500 6 -4Z", c(a)) + path("M-14 0C-7 -5.500 3 -7 10 -5C14.500 -3.800 17.500 -1.800 19 0C16 1 14 1.600 12.500 3.200C6 7.500 -5 5 -14 0Z", c(a)) + path("M-13 0.300C-6 2 4 2.500 12.500 3.200C6 7.500 -5 5 -13 0.300Z", c(belly)) + path("M3 3C1.500 7 -1.500 10.500 -5 11.500C-4.500 8 -3.500 5 -2.500 3Z", c(a)) + path("M8.500 3L18.500 0.400L16.500 1.300L15.600 3L14.600 1.900L13.500 3.900L12.300 2.500L11.200 4.200L10.100 2.800Z", c(ink)) + path("M10 2.900L11 3.900L11.900 2.500L13.200 3.500L14.300 1.900L15.300 2.600L16 1.300L17 1.200", "none", c("#ffffff"), 0.35) + line("M4 -2.500C3.200 -1 3.200 0.600 3.800 2M2.200 -2.300C1.500 -1 1.500 0.400 2 1.700M0.500 -2C-0.100 -1 -0.100 0.200 0.300 1.300", c(ink), 0.4) + circle(12.500, -2, 0.75, c(ink)) + circle(12.700, -2.100, 0.35, c(eye, track));
}
function tentacle(pts, wide, [a, sucker], track = 0, side = 1) {
  const s = spline(pts, 60);
  let o = brush(pts, (t) => wide * Math.pow(1 - t, 0.75) + 0.12, c(a), 60);
  for (let i = 2; i < 56; i += 3) { const t = i / 60, w = wide * Math.pow(1 - t, 0.75), p = s[i]; o += circle(p[0] - p[3] * w * 0.58 * side, p[1] + p[2] * w * 0.58 * side, Math.max(0.12, w * 0.3), c(sucker, track)); }
  return o;
}
function coral([a, b], track = 0, seed = 2, deep = 5) {
  const R = rng(seed);
  let s = "", ends = "";
  const go = (x, y, a0, l, w, n) => {
    const e = [x + Math.cos(a0) * l, y + Math.sin(a0) * l];
    s += line(`M${f(x)} ${f(y)}Q${f(x + Math.cos(a0 + 0.3) * l * 0.5)} ${f(y + Math.sin(a0 + 0.3) * l * 0.5)} ${f(e[0])} ${f(e[1])}`, c(a, track), w);
    if (n <= 0) return void (ends += circle(e[0], e[1], w * 0.75, c(b, track)));
    for (let i = 0; i < (R() < 0.35 ? 3 : 2); i++) go(e[0], e[1], a0 + (i - 0.6) * lerp(0.5, 0.95, R()), l * lerp(0.68, 0.9, R()), w * 0.78, n - 1);
  };
  go(0, 11, -Math.PI / 2, 5.4, 1.7, deep);
  return s + ends;
}
function turtle([shell, plate, skin, ink], track = 0) {
  return path("M5 -5C9 -10 14 -11.500 16 -10.500C15 -7 11 -3.500 7 -2.500ZM5 5C9 10 14 11.500 16 10.500C15 7 11 3.500 7 2.500ZM-6 -5C-9 -8 -12 -8.500 -13 -7.500C-12 -5 -9 -3.500 -7.500 -3ZM-6 5C-9 8 -12 8.500 -13 7.500C-12 5 -9 3.500 -7.500 3Z", c(skin), c(ink), 0.35) + path("M8 -2.200C11 -3.500 15 -2.500 15.500 0C15 2.500 11 3.500 8 2.200Z", c(skin), c(ink), 0.35) + path("M-11 0C-10 -6.500 -3 -8.500 2 -7.500C7 -6.500 9.500 -3 9.500 0C9.500 3 7 6.500 2 7.500C-3 8.500 -10 6.500 -11 0Z", c(shell), c(ink), 0.5) +
    [[0, 0], [-5.600, 0], [5.200, 0], [-2.800, -4.400], [2.800, -4.300], [-2.800, 4.400], [2.800, 4.300]].map(([x, y]) => path(poly(Array.from({ length: 6 }, (_, i) => { const p = pt((i / 6) * TAU, 2.45); return [x + p[0], y + p[1]]; })) + "Z", c(plate, track))).join("") + circle(13, -1.300, 0.4, c(ink)) + circle(13, 1.300, 0.4, c(ink));
}
function whale([a, belly, ink], track = 0) {
  let l = "";
  for (let i = 0; i < 6; i++) l += `M${14 - i * 0.6} ${2.2 + i * 0.9}Q${5} ${3.6 + i * 1.1} ${-3 + i * 0.8} ${2.4 + i * 0.7}`;
  return path("M-13 -1C-15.500 -5 -19 -7 -21 -6.500C-19.500 -4.500 -18.500 -3 -18.200 -1.600C-19.600 -1.200 -21 -0.200 -21.800 1.600C-19 2 -16 1.600 -13 -1Z", c(a)) + path("M-15 -1.800C-8 -2 -4 -7.500 4 -8.500C11 -9 16 -5 16.500 0C16.800 4 13 8.500 6 8.500C-3 8.500 -9 2.500 -15 -1.800Z", c(a)) + path("M16.500 0.500C16.500 4.500 13 8.500 6 8.500C0 8.500 -5 5.500 -9 2C0 3.500 10 3.500 16.500 0.500Z", c(belly)) + line(l, c(ink), 0.28) + path("M3 4C1.500 8 -1.500 11 -5 12C-5 8.500 -3.500 5.500 -1.500 3.500Z", c(a), c(ink), 0.25) + circle(10.500, -0.300, 0.6, c(ink)) + brush([[7, -9], [6.500, -12], [4, -14], [1.800, -13]], (t) => 0.5 * (1 - t * 0.6), c(belly, track), 14) + brush([[7, -9], [7.500, -12], [10, -14], [12.200, -13]], (t) => 0.5 * (1 - t * 0.6), c(belly, track), 14);
}
const shell = ([a, b], track = 0) => { let s = path("M0 9C-3 8.500 -4 7 -3.500 5.500C-9 3 -11.500 -2 -10 -5.500C-7 -10.500 7 -10.500 10 -5.500C11.500 -2 9 3 3.500 5.500C4 7 3 8.500 0 9Z", c(a)); for (let i = -4; i <= 4; i++) s += line(`M${i * 0.5} 5.500Q${i * 1.6} 0 ${i * 2.250} ${-8.300 + Math.abs(i) * 0.75}`, c(b, track), 0.7); return s; };
const bubbles = (n, seed, colour, track = 0) => K.scatter(n, seed, [0.4, 2.4], (x, y, r) => circle(x, y, r, "none", `stroke="${c(colour, track)}" stroke-width="${f(0.16 + r * 0.09)}"`) + path(`M${f(x - r * 0.55)} ${f(y - r * 0.15)}A${f(r * 0.6)} ${f(r * 0.6)} 0 0 1 ${f(x - r * 0.1)} ${f(y - r * 0.6)}`, "none", c(colour, track), 0.16 + r * 0.1));

// ------------------------------------------------------------------ fire

function volcano([rock, dark, lava, hot], track = 0) {
  return path("M-4 -6C-6 -10 -3 -11 -4.500 -15C-1 -13 -1.500 -10.500 0 -10.500C1 -13 3 -13.500 2.500 -16.500C6 -13 3 -10 4.500 -6Z", c(lava, track)) + path("M-1.800 -6C-3 -8.500 -1 -9.500 -0.800 -11.500C1 -9.500 2.300 -9 1.800 -6Z", c(hot, track)) + path("M-4.500 -6H4.500L17 10H-17Z", c(rock)) + path("M4.500 -6L17 10H3L5 4L2.500 0Z", c(dark)) + path("M-4.500 -6H4.500L3 -4L3.600 0L1.500 2.500L2 7L0 10L-1.200 5L-3 3L-2.200 -1.500L-3.800 -3.500Z", c(lava, track)) + path("M-1.500 -6H1.500L0.700 -2L0 4L-1 -1Z", c(hot, track)) + path("M-8 -1L-6.500 3L-9 6L-8.300 10H-11L-9.800 5.500L-8.800 3Z", c(lava, track));
}
/** a flame, its foot at 0/10 */
const flame = ([a, b, d], track = 0) => path("M0 10C-7 9 -9 3 -6 -2C-5 1 -3.500 1 -3.500 -1C-4.500 -5 -1 -8 -1.500 -13C3 -10 3 -6 3.500 -4C4.500 -4.500 5 -6 4.800 -7.500C8.500 -3 9 7 0 10Z", c(a, track)) + path("M0 10C-4.500 9 -5.500 5 -3.800 2C-3 4 -1.800 3 -1.800 1.500C-2 -1.500 0.500 -3 0.500 -6C3 -3 2.500 -0.500 3.200 1C4 0.600 4.200 -0.500 4.200 -1.500C6 2 5.500 8.500 0 10Z", c(b, track)) + path("M0 10C-2.500 9.300 -3 7 -1.500 5C-0.500 4 0.300 3 0.300 1C2.500 3.500 3.800 8.500 0 10Z", c(d, track));
function bird([a, b, d, eye], track = 0) {
  let w = "";
  for (let i = 0; i < 9; i++) w += group(2 + i * 0.4, -1 + i * 0.35, 1, 18 + i * 13, path(`M0 0C2.200 -4 2 ${-12 + i * 0.5} 0 ${-19 + i * 1.1}C-2 ${-12 + i * 0.5} -2.200 -4 0 0Z`, c([a, b, d][i % 3], track)));
  let t = "";
  for (let i = 0; i < 5; i++) t += brush([[0, 5], [(i - 2) * 1.6, 10], [(i - 2) * 3.6, 14], [(i - 2) * 3.2, 20 - Math.abs(i - 2) * 1.500]], (k) => 0.9 * Math.sin(Math.PI * Math.min(0.96, k + 0.1)) + 0.1, c([a, b, d][i % 3], track), 22);
  return t + flipx(w) + path("M0 -7C2.400 -6 3.600 -3 3 1C2.600 4 1.400 6.500 0 8C-1.400 6.500 -2.600 4 -3 1C-3.600 -3 -2.400 -6 0 -7Z", c(b)) + path("M0 -12C2 -11.500 2.400 -8.500 1.800 -6H-1.800C-2.200 -8 -1.600 -9.500 -4.500 -9C-3 -11 -1.800 -12.300 0 -12Z", c(b)) + circle(-0.900, -9.400, 0.5, c(eye)) + brush([[1, -11.500], [3, -14], [5.500, -14.500]], (k) => 0.4 * (1 - k) + 0.05, c(d, track), 10) + brush([[0.500, -11.800], [1.500, -15], [3.500, -16.800]], (k) => 0.4 * (1 - k) + 0.05, c(a, track), 10);
}
function skull([bone, shade, dark, glowc], track = 0) {
  return path("M-8 -1C-9.500 -8.500 -4 -12 0 -12C4 -12 9.500 -8.500 8 -1C8.300 1.500 6.500 3 5 3.500L4.500 7.500H-4.500L-5 3.500C-6.500 3 -8.300 1.500 -8 -1Z", c(bone)) + path("M4 -11C9.500 -8.500 9 -3 8 -1C8.300 1.500 6.500 3 5 3.500L4.500 7.500H2.500C4.500 1 7 -4 4 -11Z", c(shade)) + flipx(path("M1.500 -1.500C2.500 -4 6 -4 6.500 -1.500C6.500 1 4.500 2 3 1.600C1.800 1.200 1.300 0 1.500 -1.500Z", c(dark)) + circle(4, -1, 1.1, c(glowc, track))) + path("M0 1.500L1.400 4.200H-1.400Z", c(dark)) + line("M-3 5.200V7.500M-1 5.200V7.500M1 5.200V7.500M3 5.200V7.500", c(dark), 0.5) + path("M-4.500 9H4.500L3.800 12C2 13 -2 13 -3.800 12Z", c(bone)) + line("M-2 9V11M0 9V11.200M2 9V11", c(dark), 0.5);
}
const meteor = ([rock, dark, a, b], track = 0) => comet([rock, a, b], track, 32) + circle(0.800, 0, 3.600, c(rock)) + circle(2, 1.200, 1, c(dark)) + circle(-0.400, -1.400, 0.800, c(dark)) + circle(0, 1.800, 0.500, c(dark));

// ------------------------------------------------------------------ ice

function snowflake(colour, { wide = 0.7, kind = 0, track = 0 } = {}) {
  const arm = ["M0 0V-11M0 -4L2.800 -6.600M0 -4L-2.800 -6.600M0 -6.800L2.300 -9M0 -6.800L-2.300 -9", "M0 0V-10.500M0 -3L3.600 -5M0 -3L-3.600 -5M0 -5.500L3 -7.300M0 -5.500L-3 -7.300M0 -8L1.800 -9.200M0 -8L-1.800 -9.200", "M0 0V-7M0 -7L1.800 -9L0 -11L-1.800 -9ZM0 -3.500L3 -5.200M0 -3.500L-3 -5.200M1.500 -4.300L2.200 -7M-1.500 -4.300L-2.200 -7"][kind % 3];
  return turned(6, () => line(arm, c(colour, track), wide)) + path(poly(Array.from({ length: 6 }, (_, i) => pt((i / 6) * TAU, 1.8))) + "Z", "none", c(colour, track), wide * 0.7);
}
/** crystals that grow from one place */
function crystals([a, b, d, light], { seed = 1, n = 9, track = 0, spread = 1.15, long = [7, 17] } = {}) {
  const R = rng(seed), list = Array.from({ length: n }, (_, i) => ({ a: lerp(-spread, spread, (i + R() * 0.5) / n) , l: lerp(long[0], long[1], R()), w: lerp(1.2, 2.7, R()) })).sort((x, y) => Math.abs(y.a) - Math.abs(x.a));
  return list.map(({ a: t, l, w }, i) => group(t * 3.5, 8, 1, (t * 180) / Math.PI, path(`M${f(-w)} 0L${f(-w * 1.05)} ${f(-l * 0.76)}L${f(-w * 0.1)} ${f(-l)}L0 0Z`, c(a)) + path(`M0 0L${f(-w * 0.1)} ${f(-l)}L${f(w)} ${f(-l * 0.7)}L${f(w)} 0Z`, c(i % 3 ? b : d, i % 2 ? track : 0)) + path(`M${f(-w)} 0L${f(-w * 1.05)} ${f(-l * 0.76)}L${f(-w * 0.1)} ${f(-l)}L${f(-w * 0.35)} ${f(-l * 0.72)}L${f(-w * 0.4)} 0Z`, c(light, track), "none", 0, see(0.75)))).join("");
}
/** icicles along the upper edge */
const icicles = (seed, n, y, [a, b], { long = [4, 18], track = 0 } = {}) => (V) => {
  const R = rng(seed);
  const row = (x0, x1, at, m) => { let s = ""; for (let i = 0; i < m; i++) { const x = lerp(x0, x1, i / m), w = ((x1 - x0) / m) * lerp(0.7, 1.25, R()), l = lerp(long[0], long[1], R() * R()); s += path(`M${f(x)} ${at}Q${f(x + w * 0.42)} ${f(at + l * 0.4)} ${f(x + w * 0.5)} ${f(at + l)}Q${f(x + w * 0.6)} ${f(at + l * 0.4)} ${f(x + w)} ${at}Z`, c(a, track)) + path(`M${f(x + w * 0.52)} ${at}Q${f(x + w * 0.55)} ${f(at + l * 0.4)} ${f(x + w * 0.5)} ${f(at + l)}Q${f(x + w * 0.6)} ${f(at + l * 0.4)} ${f(x + w)} ${at}Z`, c(b)); } return s; };
  return V.end ? "" : V.side ? rect(-70, -4, 156, y + 4.2, a) + row(-68, 82, y, n) : K.twice(rect(-70, -4, 156, 13, a) + row(-68, 82, 9, n));
};
/** a wolf from the front, cut in planes */
function wolf([a, b, light, ink, eye], track = 0) {
  return flipx(path("M0 -6L3.500 -7L7.500 -13.500L9 -5L11 -1L9 1L10 4.500L7 5L6.500 8.500L3.500 8L0 13Z", c(a)) + path("M4.700 -7L7.200 -11.200L7.900 -5Z", c(ink)) + path("M0 -6L3.500 -7L5 -3L2 0L1.800 6L0 8Z", c(b)) + path("M2 0L9 -1.500L7 3L4.500 5.500L3.500 8L0 13V8L1.800 6Z", c(light)) + path("M2.400 -0.500L6.800 -2.800L5.800 -0.300L3.600 0.900Z", c(ink)) + path("M3.500 -0.500L5.900 -1.800L5.300 -0.300L4 0.200Z", c(eye, track))) + path("M-1.900 7.500H1.900L1 10H-1Z", c(ink));
}
function bear([a, shade, ink, eye], track = 0) {
  return flipx(circle(7, -7.500, 3, c(a)) + circle(7.200, -7.300, 1.6, c(shade))) + path("M-9.500 -1C-9.500 -8 -4.500 -10 0 -10C4.500 -10 9.500 -8 9.500 -1C9.500 6 5 10 0 10C-5 10 -9.500 6 -9.500 -1Z", c(a)) + path("M3 -9.700C8 -8.500 9.500 -4 9.500 -1C9.500 6 5 10 0 10C5 6 6 -3 3 -9.700Z", c(shade), "none", 0, see(0.6)) + path("M-4.500 4.500C-4.500 0.500 -2 -0.500 0 -0.500C2 -0.500 4.500 0.500 4.500 4.500C4.500 7.500 2 9 0 9C-2 9 -4.500 7.500 -4.500 4.500Z", c(shade)) + path("M-2 1.500H2C2.200 3 0.800 4 0 4C-0.800 4 -2.200 3 -2 1.500Z", c(ink)) + line("M0 4V5.800M0 5.800C-0.800 6.900 -2 6.900 -2.600 6.300M0 5.800C0.800 6.900 2 6.900 2.600 6.300", c(ink), 0.5) + circle(-4.200, -2.300, 1.1, c(ink)) + circle(4.200, -2.300, 1.1, c(ink)) + circle(-3.900, -2.600, 0.4, c(eye, track)) + circle(4.500, -2.600, 0.4, c(eye, track));
}
/** northern lights: curtains over the car */
const aurora = (seed, colours, { track = 0, n = 5, y = 10, high = 26 } = {}) => (V) => {
  if (V.end) return "";
  const R = rng(seed), Y = V.top ? 8 : y;
  let s = "";
  for (let i = 0; i < n; i++) {
    const q = R() * 6, a = lerp(2, 6, R()), y0 = Y + i * (V.top ? 13 : 5), up = [], lo = [], hh = high * lerp(0.5, 1, R());
    for (let x = -70; x <= 84; x += 3) { const v = y0 + Math.sin(x / 17 + q) * a + Math.sin(x / 7 + q * 3) * a * 0.3; up.push([x, v]); lo.push([x, v + hh * (0.55 + 0.45 * Math.sin(x / 11 + q * 2))]); }
    const [g, d] = K.fade([[0, colours[i % colours.length], 0.95], [1, colours[(i + 1) % colours.length], 0]], 90);
    s += path(poly([...up, ...lo.reverse()]) + "Z", K.mode.mask ? c("#fff", track) : g) + (K.mode.mask ? "" : d);
  }
  return s;
};

// ------------------------------------------------------------------ the city at night

function skyline(seed, y, [wall, ...lamps], { n = 26, high = [8, 30], x0 = -68, x1 = 82, track = 0, base = 66, share = 0.35 } = {}) {
  const R = rng(seed);
  let s = "", l = lamps.map(() => ""), x = x0;
  while (x < x1) {
    const w = lerp(3.5, 8.5, R()), h = lerp(high[0], high[1], R() * R() * 0.7 + R() * 0.3), top = y - h, k = Math.floor(R() * 5);
    s += k === 0 ? `M${f(x)} ${base}V${f(top)}L${f(x + w / 2)} ${f(top - 4)}L${f(x + w)} ${f(top)}V${base}Z` : k === 1 ? `M${f(x)} ${base}V${f(top)}H${f(x + w * 0.3)}V${f(top - 2.500)}H${f(x + w * 0.45)}V${f(top - 8)}H${f(x + w * 0.52)}V${f(top - 2.500)}H${f(x + w * 0.7)}V${f(top)}H${f(x + w)}V${base}Z` : k === 2 ? `M${f(x)} ${base}V${f(top)}L${f(x + w)} ${f(top + 3)}V${base}Z` : `M${f(x)} ${base}V${f(top)}H${f(x + w)}V${base}Z`;
    for (let b = top + 4; b < base - 2; b += 1.7) for (let a = x + 0.8; a < x + w - 1; a += 1.3) if (R() < share) l[Math.floor(R() * lamps.length)] += `M${f(a)} ${f(b)}h.75v.9h-.75Z`;
    x += w + (R() < 0.2 ? lerp(0.5, 2, R()) : 0);
  }
  return path(s, c(wall)) + l.map((d, i) => path(d, c(lamps[i], i ? track : 0))).join("");
}
/** a low sun cut into bars */
function lowSun([a, b], { r = 11, bars = 6, track = 0 } = {}) {
  const [g, d] = K.fade([[0, a], [1, b]], 90, track);
  let cut = "";
  for (let i = 0; i < bars; i++) { const y0 = -r * 0.1 + (i * r * 1.05) / bars, h = 0.35 + i * 0.28; cut += `<rect x="${-r - 1}" y="${f(y0)}" width="${2 * r + 2}" height="${f((r * 1.05) / bars - h)}"/>`; }
  return d + inside(`<rect x="${-r - 1}" y="${-r - 1}" width="${2 * r + 2}" height="${f(r * 0.9 + 1 - h0(r, bars))}"/>${cut}`, circle(0, 0, r, g));
}
const h0 = (r, bars) => 0.3;
function palm([a, trunk], track = 0) {
  let s = brush([[0, 13], [1.200, 6], [0.600, 0], [2.400, -6]], (t) => 0.95 - t * 0.45, c(trunk), 20);
  for (const [x, y, k] of [[-9, -5, 1], [-8, -10, 1], [-3, -13, 1], [6, -13.500, -1], [11, -10, -1], [12.500, -5, -1], [10, -1, -1], [-5, -1, 1]]) {
    const m = [2.400 + (x - 2.4) * 0.5, -6 + (y + 6) * 0.5 - 3.4], pts = spline([[2.400, -6], m, [x, y + 1.500]], 12);
    s += path(poly([...pts.map((p, i) => [p[0], p[1] - Math.sin((i / 12) * Math.PI) * 0.7]), ...pts.map((p, i) => [p[0] - 0.2 * k, p[1] + (i % 2 ? 2.5 : 0.7) * Math.sin(Math.PI * Math.min(1, i / 12 + 0.1))]).reverse()]) + "Z", c(a, track));
  }
  return s;
}
const triangles = (colours, wide, track = 0) => colours.map((x, i) => path(poly([pt(-Math.PI / 2, 11 - i * 2.6), pt(-Math.PI / 2 + TAU / 3, 11 - i * 2.6), pt(-Math.PI / 2 + (2 * TAU) / 3, 11 - i * 2.6)]) + "Z", "none", c(x, i % 2 ? 0 : track), wide)).join("");
/** a picture that has slipped in strips */
const glitch = (inner, [a, b], seed = 1, n = 9, h = 24) => {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) { const y = -h / 2 + (i * h) / n, dx = R() < 0.45 ? (R() - 0.5) * 4 : 0; const bar = `<rect x="-60" y="${f(y)}" width="120" height="${f(h / n + 0.05)}"/>`; s += inside(bar, `<g transform="translate(${f(dx - 0.7)} 0)">${inner(a, 1)}</g><g transform="translate(${f(dx + 0.7)} 0)">${inner(b, 2)}</g><g transform="translate(${f(dx)} 0)">${inner("", 0)}</g>`); }
  return s;
};
function tape([a, b, ink, light], track = 0) {
  return `<rect x="-12" y="-7.500" width="24" height="15" rx="1.4" fill="${c(ink)}"/><rect x="-11" y="-6.500" width="22" height="9.500" rx="1" fill="${c(light)}"/>` + rect(-11, -5.500, 22, 1.6, a) + rect(-11, -3.900, 22, 1.6, b) + `<rect x="-7.500" y="-2.500" width="15" height="4.600" rx="2.300" fill="${c(ink)}"/>` + [-4.800, 4.800].map((x) => circle(x, -0.200, 1.700, c(light)) + `<g transform="translate(${x} -.2)">${turned(6, () => rect(-0.25, -1.700, 0.5, 0.8, ink))}</g>`).join("") + rect(-2.400, -1.400, 4.800, 2.400, a, track) + path("M-7 7.500L-5.800 4H5.800L7 7.500Z", c(light), c(ink), 0.4) + circle(-3.500, 6, 0.5, c(ink)) + circle(3.500, 6, 0.5, c(ink));
}
/** a mask of the future: visor and vents */
function visor([shellc, dark, lamp, trim], track = 0) {
  return path("M-8 -9C-4 -12 4 -12 8 -9L9.500 -2L7.500 6L3.500 11H-3.500L-7.500 6L-9.500 -2Z", c(shellc)) + path("M3 -11.200C5 -10.900 7 -10 8 -9L9.500 -2L7.500 6L3.500 11H1.500L5 4Z", c(dark), "none", 0, see(0.4)) + path("M-9 -3.500L9 -3.500L7.500 1.200L2 2.200L0 0.800L-2 2.200L-7.500 1.200Z", c(dark)) + path("M-7.600 -2.500H7.600L6.600 0.300L2 1L0 -0.400L-2 1L-6.600 0.300Z", c(lamp, track)) + line("M-3 5H3M-3.300 6.600H3.300M-2.800 8.200H2.800", c(dark), 0.6) + path("M-1 -11.800H1L0.600 -4.500H-0.600Z", c(trim)) + flipx(line("M4 -9L6.500 -5.500", c(trim, track), 0.5));
}

// ------------------------------------------------------------------ the desert

const dunes = (seed, y, tones, { n = 4, step = 8, track = 0 } = {}) => (V) => {
  if (V.end) return K.whole(V, c(tones[tones.length - 1]));
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const y0 = (V.top ? 20 : y) + i * (V.top ? 6 : step), q = R() * 6, l = lerp(26, 44, R()), pts = [], low = [];
    for (let x = -70; x <= 84; x += 2) { const u = ((x / l + q) % 2 + 2) % 2, v = u < 1.35 ? 0.5 - 0.5 * Math.cos((Math.PI * u) / 1.35) : 0.5 + 0.5 * Math.cos((Math.PI * (u - 1.35)) / 0.65); pts.push([x, y0 - v * 9]); low.push([x, y0 - v * 9 + (u < 1.35 ? 1 + 6 * v : 11 * v)]); }
    s += path(poly(pts) + "L84 90H-70Z", c(tones[(i * 2) % tones.length], i % 2 ? track : 0)) + path(poly([...pts, ...low.reverse()]) + "Z", c(tones[(i * 2 + 1) % tones.length]), "none", 0, see(0.9));
  }
  return V.top ? K.twice(inside(`<rect x="-72" y="-4" width="160" height="47.100"/>`, s)) : s;
};
const pyramid = ([a, b, seam], track = 0) => { let l = ""; for (let i = 1; i < 9; i++) { const y = -10 + i * 2.2; l += `M${f(-(i * 2.2) * 0.86)} ${f(y)}L${f(i * 0.75)} ${f(y + 0.4)}L${f(i * 2.2 * 0.8)} ${f(y - 0.1)}`; } return path("M0 -10L6.600 10H-17Z", c(a)) + path("M0 -10L6.600 10L16 8.500Z", c(b)) + line(l, c(seam, track), 0.3) + path("M0 -10L1.500 -5.600L-3.700 -5.600ZM0 -10L1.500 -5.600L3.600 -5.800Z", c(seam, track)); };
const eye = ([a, ink], track = 0) => path("M-12 0C-7 -6 6 -6.500 12 0C6 5 -6 5 -12 0Z", "none", c(a, track), 1.3) + circle(0.500, -0.600, 3.3, c(a, track)) + circle(0.500, -0.600, 1.5, c(ink)) + line("M-13 -5C-6 -11 7 -11 13.500 -5", c(a, track), 1.4) + line("M-1.500 4C-2 7 -3 9.500 -4.500 11.500M3 4C4.500 9 8 11.500 11 10C13 9 12.500 6 10.500 6C9 6 8.500 7.500 9.300 8.300M12 0L16.500 -0.500", c(a, track), 1.3);
function scarab([a, b, gold, ink], track = 0) {
  let w = "";
  for (let i = 0; i < 8; i++) w += group(3.500, 0.500, 1, 38 + i * 9.500, path(`M0 0C1.600 -5 1.300 -13 0 ${-19 + i * 0.4}C-1.300 -13 -1.600 -5 0 0Z`, c(i % 2 ? a : gold, track), c(ink), 0.25));
  return flipx(w) + flipx(line("M3.500 -4C6 -6 6.500 -9 4.500 -11.500M4.500 5C7 7 7 10 5.500 12.500", c(ink), 0.9)) + circle(0, -11.500, 3.600, c(gold, track)) + path("M0 -8C2.500 -8 3.500 -6.500 3.500 -5H-3.500C-3.500 -6.500 -2.500 -8 0 -8Z", c(b)) + path("M-4.800 -4.800H4.800C6.500 2 5 8.500 0 11C-5 8.500 -6.500 2 -4.800 -4.800Z", c(a), c(ink), 0.4) + line("M0 -2.500V10.500M-4.900 -2.500H4.900", c(gold), 0.6) + line("M-2.500 -1V7M2.500 -1V7", c(b), 0.5);
}
const cactus = ([a, b, bloom], track = 0) => path("M-2 12V-8C-2 -12 2 -12 2 -8V12Z", c(a)) + path("M0.600 12V-10.700C1.500 -10.400 2 -9.400 2 -8V12Z", c(b)) + path("M-2 4H-5C-7.500 4 -8 2 -8 0V-4C-8 -6.500 -5 -6.500 -5 -4V0.800H-2ZM2 1H5C7.500 1 8 -1 8 -3V-6C8 -8.500 5 -8.500 5 -6V-2.200H2Z", c(a)) + circle(0, -11.300, 1.300, c(bloom, track)) + circle(-6.500, -6, 1, c(bloom, track)) + circle(6.500, -8, 1, c(bloom, track)) + line("M-1 -8V11M-6.500 -3V1", c(b), 0.3);
function snake([a, b, ink, eyec], track = 0) {
  const pts = [[-20, 4], [-14, -4], [-8, 4], [-2, -5], [4, 4], [9, -3], [14, -4.500]], s = spline(pts, 100), W = (t) => 2.1 * Math.min(1, 0.12 + t * 2.4);
  let o = brush(pts, (t) => W(t) + 0.28, c(ink), 100) + brush(pts, W, c(a), 100);
  for (let i = 8; i < 94; i += 5) { const p = s[i], w = W(i / 100); o += path(`M${f(p[0] + p[2] * 1.300)} ${f(p[1] + p[3] * 1.300)}L${f(p[0] - p[3] * w * 0.75)} ${f(p[1] + p[2] * w * 0.75)}L${f(p[0] - p[2] * 1.300)} ${f(p[1] - p[3] * 1.300)}L${f(p[0] + p[3] * w * 0.75)} ${f(p[1] - p[2] * w * 0.75)}Z`, c(b, track)); }
  return o + path("M12 -7.500C16 -9 21 -7.500 22 -4.700C20.500 -2 16 -1.200 12 -2Z", c(a), c(ink), 0.4) + path("M17 -6.900L19.600 -6.200L17.300 -5.500Z", c(eyec, track)) + line("M22 -4.600H25L26.500 -5.800M25 -4.600L26.500 -3.600", c("#d3202f"), 0.4);
}
const glyphs = (colour, seed = 1, n = 5, track = 0) => {
  const G = ["M-1.500 -2.500H1.500V2.500H-1.500ZM-0.500 -1.500V1.500H0.500V-1.500Z", "M-2 1C-1 -2 1 -2 2 1L0 2.500Z", "M0 -2.500A1.200 1.200 0 1 1 0 -0.100A1.200 1.200 0 1 1 0 -2.500M-0.300 0H0.300V2.700H-0.300ZM-1.600 0.600H1.600V1.100H-1.600Z", "M-2.200 -0.900L-1.100 0.200L0 -0.900L1.100 0.200L2.200 -0.900V-0.100L1.100 1L0 -0.100L-1.100 1L-2.200 -0.100Z", "M-2 2.500L-1 -2.500H0L-0.500 0H1.500L2 2.500H1.200L0.800 0.900H-0.800L-1.200 2.500Z", "M-2 0A2 2 0 0 1 2 0ZM-2 0.500H2V1.100H-2ZM-2 1.600H2V2.200H-2Z"];
  const R = rng(seed);
  return Array.from({ length: n }, (_, i) => `<g transform="translate(0 ${f((i - (n - 1) / 2) * 6.2)})">${path(G[Math.floor(R() * G.length)], c(colour, track), "none", 0, 'fill-rule="evenodd"')}</g>`).join("");
};
const camels = (colour) => [[-14, 0, 0.9], [-3, 0.4, 1], [9, 0, 0.92]].map(([x, y, s]) => group(x, y, s, 0, path("M-4.500 4.500L-4.200 0.500C-4.800 -0.500 -4.500 -1.500 -3.500 -1.800C-3 -3.800 -1.600 -4.200 -0.800 -2.200C0 -2 0.200 -2.200 0.600 -3.200C1.200 -4.200 2.200 -3.500 2.400 -1.800C3 -1.300 3.300 -1.700 3.500 -2.600L3.900 -4.500C4.200 -5.500 5.200 -5.600 6.300 -5L6.200 -4.300L4.900 -4.100C4.800 -2.500 4.700 -0.800 3.300 0.500L3.500 4.500H2.900L2.300 1.200L1.900 4.500H1.300L1.200 1.100H-2.600L-2.900 4.500H-3.500L-3.400 1.300L-3.900 4.500Z", c(colour)))).join("");
/** the layers of a canyon's wall */
const strata = (seed, tones, { y = 0, step = 5, rough = 2.4, tracks = [] } = {}) => (V) => {
  const q = K.noise(seed, 3), n = Math.ceil((V.top ? 45 : V.y1) / step) + 2;
  let s = "";
  for (let i = 0; i < n; i++) { const pts = []; for (let x = V.x0 - 4; x <= V.x1 + 4; x += 2.5) pts.push([x, y + i * step - 4 + (q(x / 21, i * 0.55) - 0.5) * rough * 5]); s += path(poly(pts) + `L${V.x1 + 4} 90H${V.x0 - 4}Z`, c(tones[i % tones.length], tracks[i % (tracks.length || 1)] || 0)); }
  return V.top ? K.twice(inside(`<rect x="-72" y="-6" width="160" height="49.100"/>`, s)) : s;
};

// ------------------------------------------------------------------ the arcade

/** a picture of squares: rows of letters, each a colour of `key`; "." is empty */
const sprite = (rows, key, size = 1.5, tracks = {}) => {
  const w = rows[0].length, h = rows.length, d = {};
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch !== ".") d[ch] = (d[ch] || "") + `M${f((x - w / 2) * size)} ${f((y - h / 2) * size)}h${size + 0.03}v${size + 0.03}h${-size - 0.03}Z`; }));
  return Object.entries(d).map(([ch, s]) => path(s, c(key[ch], tracks[ch] || 0))).join("");
};
const S = {
  bug: ["a.........a", ".a..aaa..a.", "..aaaaaaa..", ".aaa...aaa.", ".aa..a..aa.", ".aaa...aaa.", "..aaaaaaa..", ".a.a...a.a.", "a..aa.aa..a"],
  squid: ["....a.a....", ".....a.....", "..aaaaaaa..", ".aaaaaaaaa.", "aa..aaa..aa", "aaaaaaaaaaa", ".a.a.a.a.a.", ".aaaaaaaaa.", "..a.....a.."],
  heart: [".aa...aa.", "abba.aaaa", "abaaaaaaa", "aaaaaaaaa", ".aaaaaaa.", "..aaaaa..", "...aaa...", "....a...."],
  sword: ["..........bb", ".........bab", "........bab.", ".......bab..", "......bab...", ".c...bab....", ".cc.bab.....", "..ccab......", "...cc.......", "..d.cc......", ".d...cc.....", "d..........."],
  coin: ["..aaaaa..", ".abbbbba.", "abbcccbba", "abcbbbbba", "abcbbbbba", "abcbbbbba", "abbcccbba", ".abbbbba.", "..aaaaa.."],
  ship: [".....b.....", "....bab....", "....aca....", "...aacaa...", "...aaaaa...", ".a.aabaa.a.", "aa.aabaa.aa", "aaaaaaaaaaa", "aa.aaaaa.aa", "a...d.d...a", "....d.d...."],
  bolt: ["....aaa", "...aaa.", "..aaa..", ".aaaaa.", "...aa..", "..aa...", ".aa....", ".a....."],
  crown: ["a....a....a", "aa..aaa..aa", "aaaaaaaaaaa", "aabaaaaabaa", "aaaaabaaaaa", "aaaaaaaaaaa", "ccccccccccc"],
  bot: ["....b....", "....a....", ".aaaaaaa.", ".aaaaaaa.", ".accacca.", ".aaaaaaa.", "b.aaaaa.b", "ba.aaa.ab", "..a...a..", ".aa...aa."],
  car: ["......aaaa......", ".....accaca.....", "..aaaccaacaaaa..", ".aaaaaaaaaaaaab.", "aaddaaaaaaddaaa.", "..dd......dd...."],
};
function maze(seed, w, h, size, colour, wide, track = 0) {
  const R = rng(seed), seen = new Set(["0,0"]), st = [[0, 0]], open = new Set();
  while (st.length) {
    const [x, y] = st[st.length - 1], go = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !seen.has(a + "," + b));
    if (!go.length) { st.pop(); continue; }
    const n = go[Math.floor(R() * go.length)];
    seen.add(n.join()); open.add([x, y, ...n].join()); open.add([...n, x, y].join()); st.push(n);
  }
  let d = "";
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x < w - 1 && !open.has([x, y, x + 1, y].join())) d += `M${f((x + 1) * size)} ${f(y * size)}v${size}`;
    if (y < h - 1 && !open.has([x, y, x, y + 1].join())) d += `M${f(x * size)} ${f((y + 1) * size)}h${size}`;
  }
  return line(d, c(colour, track), wide);
}
const bricks = (seed, size, colours, { rows = 8, way = "tail", track = 0 } = {}) => (V) => {
  const R = rng(seed);
  let s = "";
  for (let y = V.y0, j = 0; y < V.y1; y += size, j++) for (let x = V.x0 - (j % 2 ? size : 0); x < V.x1; x += size * 2) {
    const k = way === "all" ? 1 : 1 - (x - V.x0) / (V.x1 - V.x0);
    if (way !== "all" && R() > k * 1.5) continue;
    const q = Math.floor(R() * colours.length);
    s += rect(x + 0.15, y + 0.15, size * 2 - 0.3, size - 0.3, colours[q], q % 2 ? track : 0) + (K.mode.mask ? "" : rect(x + 0.15, y + 0.15, size * 2 - 0.3, size * 0.16, "#ffffff", 0, 'opacity=".35"') + rect(x + 0.15, y + size * 0.82, size * 2 - 0.3, size * 0.16, "#000000", 0, 'opacity=".3"'));
  }
  return s;
};
const stick = ([ball, rod, base, button], track = 0) => path("M-10 6L-8 1H8L10 6V11H-10Z", c(base)) + rect(-10, 6, 20, 5, "#000000", 0, see(0.25)) + rect(-3.500, -7, 1.6, 10, rod) + circle(-2.700, -9, 3.6, c(ball, track)) + circle(-3.800, -10.200, 1, c("#ffffff"), see(0.7)) + `<ellipse cx="3.500" cy="3" rx="1.900" ry="1.100" fill="${c(button, track)}"/><ellipse cx="6.800" cy="4.400" rx="1.500" ry=".9" fill="${c(ball, track)}"/>`;
const pad = ([a, dark, b1, b2], track = 0) => path("M-7 -5.500H7C12 -5.500 13.500 2 13.500 5.500C13.500 9.500 9.500 9.500 7.500 6.500L5.500 3.500H-5.500L-7.500 6.500C-9.500 9.500 -13.500 9.500 -13.500 5.500C-13.500 2 -12 -5.500 -7 -5.500Z", c(a)) + path("M-8 -3.500H-6V-1.500H-4V0.500H-6V2.500H-8V0.500H-10V-1.500H-8Z", c(dark)) + circle(7, -3, 1.100, c(b1, track)) + circle(9.200, -0.600, 1.100, c(b2, track)) + circle(4.800, -0.600, 1.100, c(b2, track)) + circle(7, 1.800, 1.100, c(b1, track)) + rect(-1.900, -1.500, 1.400, 0.800, dark) + rect(0.500, -1.500, 1.400, 0.800, dark);

// ------------------------------------------------------------------ legends

const RUNES = ["M-2 5V-5L2 -2V5", "M-1.500 5V-5L2 -2.500L-1.500 0M-1.500 -0.500L2 5", "M-2 5V-5L2 -5M-2 -1.500L2 -1.500", "M-2 -5L2 5M2 -5L-2 5", "M-2 5V-5M-2 -3L2 0L-2 3", "M0 5V-5M-2.500 -1L2.500 -3", "M-2 5V-5M2 5V-5M-2 -1.500L2 1.500", "M-2 5V-5L2 -1.500M2 5V-5L-2 -1.500", "M-2 5V-5L0 -2.500L2 -5V5", "M-2 5V-1L0 -5L2 -1V5"];
const runes = (seed, n, colour, wide = 0.8, track = 0, step = 6.4) => { const R = rng(seed); return Array.from({ length: n }, (_, i) => `<g transform="translate(${f((i - (n - 1) / 2) * step)} 0)">${line(RUNES[Math.floor(R() * RUNES.length)], c(colour, track), wide)}</g>`).join(""); };
// (left out on purpose: the sun, the victory and the homestead rune, which the wrong people took for themselves)
/** bands that go over and under each other */
function knot([a, ink], track = 0, n = 3) {
  const loop = (t) => { const r = 6.4 + 3.6 * Math.cos(n * t * 1.5); return [Math.cos(t) * r, Math.sin(t) * r]; };
  const m = 240, pts = Array.from({ length: m + 1 }, (_, i) => loop((i / m) * TAU * 2)), seg = (i0, i1, col, w, tr) => line(poly(pts.slice(i0, i1 + 1)), c(col, tr), w);
  let s = "";
  for (let k = 0; k < 2; k++) for (let i = 0; i < m; i += 20) if ((i / 20) % 2 === k) s += seg(i, Math.min(m, i + 21), ink, 2.7, 0) + seg(Math.max(0, i - 1), Math.min(m, i + 21), a, 1.8, track);
  return s;
}
function wing([a, b, d], track = 0, n = 11) {
  let s = "";
  for (let j = 2; j >= 0; j--) for (let i = 0; i < n - j; i++) { const t = i / (n - 1), l = lerp(15, 27, Math.sin(t * 2.2 + 0.3)) * [0.42, 0.7, 1][j]; s += group(-t * 7, -t * 5, 1, -28 - t * 82, path(`M0 0C1.900 ${f(-l * 0.3)} 1.700 ${f(-l * 0.8)} 0 ${f(-l)}C-1.500 ${f(-l * 0.7)} -1.600 ${f(-l * 0.3)} 0 0Z`, c([d, b, a][j], j === 2 ? track : 0), c("#000000"), 0.12)); }
  return s;
}
const blade = ([steel, dark, hilt, gem], track = 0) => path("M0 -17L1.500 -14V4H-1.500V-14Z", c(steel, track)) + path("M0 -17L1.500 -14V4H0Z", c(dark)) + path("M-6 4C-4 3.200 4 3.200 6 4L5.500 6H-5.500Z", c(hilt)) + rect(-0.900, 6, 1.8, 6, dark) + circle(0, 13, 1.600, c(hilt)) + circle(0, 5, 1, c(gem, track));
function kitsune([a, red, ink, gold], track = 0) {
  return flipx(path("M0 -5C3 -6 5 -7 7.500 -14C10.500 -9 10 -3 9 1C7.500 5 4 9 0 12Z", c(a), c(ink), 0.35) + path("M5.500 -7C6.500 -8.500 7.200 -10 7.700 -11.500C9 -8.500 8.800 -5.500 8.200 -3.500Z", c(red, track)) + path("M1.600 -0.500C3.500 -2.500 6 -3 8 -3.500C7 -1 5 1 2.600 1.200Z", c(ink)) + path("M2.500 -0.300C4 -1.600 5.500 -2 6.700 -2.200C5.900 -0.900 4.500 0.200 3 0.500Z", c(gold, track)) + line("M8.300 1.500L4 3M7.600 3.500L4 4.300M6.500 5.500L3.600 5.600", c(red, track), 0.55) + path("M0 -4.500L1.500 -7L0 -10Z", c(red, track))) + path("M-1.300 8.300H1.300L0 10Z", c(ink)) + line("M0 10V11.200", c(ink), 0.4);
}
/** a snake's hair around a face of stone */
function gorgon([skin, shade, hair, eyec, ink], track = 0) {
  let s = "";
  for (let i = 0; i < 13; i++) { const a = lerp(-Math.PI * 1.08, Math.PI * 0.08, i / 12), l = 13 + (i % 3) * 2.2, k = i % 2 ? 1 : -1, p = (r, o) => [Math.cos(a + o) * r, Math.sin(a + o) * r - 1], e = p(l, 0.12 * k); s += brush([p(6, 0), p(l * 0.6, 0.22 * k), p(l * 0.82, -0.16 * k), e], (t) => 1.250 - t * 0.45, c(ink), 26) + brush([p(6, 0), p(l * 0.6, 0.22 * k), p(l * 0.82, -0.16 * k), e], (t) => 0.95 - t * 0.35, c(hair, track), 26) + circle(e[0], e[1], 1.250, c(hair, track), `stroke="${c(ink)}" stroke-width=".25"`) + circle(e[0] + Math.cos(a) * 0.4, e[1] + Math.sin(a) * 0.4, 0.3, c(ink)); }
  return s + path("M-6 -3C-6 -8 6 -8 6 -3C6.500 2 4 8.500 0 11C-4 8.500 -6.500 2 -6 -3Z", c(skin), c(ink), 0.35) + path("M2 -6.600C6 -6 6 -4 6 -3C6.500 2 4 8.500 0 11C3 5 4 -1 2 -6.600Z", c(shade)) + flipx(path("M1.200 -0.300C2.500 -1.600 4.200 -1.500 5.200 -0.600C4 0.700 2.300 0.800 1.200 -0.300Z", c(eyec, track), c(ink), 0.25) + line("M1 -2.200C2.500 -3.400 4.300 -3.200 5.500 -2.200", c(ink), 0.55)) + path("M0 0L-1 4.200H1Z", c(shade)) + path("M-2.200 6.700C-0.800 5.900 0.800 5.900 2.200 6.700C0.800 8 -0.800 8 -2.200 6.700Z", c(ink));
}
const temple = ([stone, shade, sky], track = 0) => path("M-14 -5L0 -12L14 -5V-3H-14Z", c(stone)) + path("M-9 -5.200L0 -9.800L9 -5.200Z", c(sky, track)) + [-11.500, -6.900, -2.300, 2.300, 6.900, 11.500].map((x) => rect(x - 1.300, -2.500, 2.600, 11.500, stone) + rect(x + 0.300, -2.500, 1, 11.500, shade)).join("") + rect(-14, 9, 28, 1.600, stone) + rect(-15.500, 10.800, 31, 1.800, shade);
/** a round shield with a boss */
const shield = ([a, b, rim, ink], track = 0) => circle(0, 0, 11, c(rim)) + inside(circle(0, 0, 9.500, "#fff"), Array.from({ length: 8 }, (_, i) => path(`M0 0L${pt((i / 8) * TAU, 12).map(f).join(" ")}L${pt(((i + 1) / 8) * TAU, 12).map(f).join(" ")}Z`, c(i % 2 ? a : b, i % 2 ? track : 0))).join("")) + turned(8, () => circle(0, -10.200, 0.5, c(ink))) + circle(0, 0, 3.400, c(ink)) + circle(0, 0, 2.700, c(rim)) + circle(-0.800, -0.900, 0.800, c("#ffffff"), see(0.6));

// ------------------------------------------------------------------ motorsport

const roundel = (n, [disc, ink, rim], track = 0, V) => circle(0, 0, 10, c(rim, track)) + circle(0, 0, 9, c(disc)) + K.text(!!(V && V.side && V.flip), 0, 4.700, n, 13, ink, { font: "heavy" });
const laurel = (colour, track = 0) => flipx(Array.from({ length: 9 }, (_, i) => { const a = 1.350 - i * 0.29, p = pt(a, 9.500); return group(p[0], p[1], 0.3, (a * 180) / Math.PI + 8, path("M0 8C5 3 5 -5 0 -10C-5 -5 -5 3 0 8Z", c(colour, track))) + group(p[0] * 0.8, p[1] * 0.8, 0.24, (a * 180) / Math.PI - 35, path("M0 8C5 3 5 -5 0 -10C-5 -5 -5 3 0 8Z", c(colour, track))); }).join("") + line(poly(Array.from({ length: 14 }, (_, i) => pt(1.500 - i * 0.19, 8.800))), c(colour, track), 0.4));
const cup = ([a, b, light, ink], track = 0) => flipx(line("M5 -9C9.500 -10 9.500 -2 4.200 -1.500", c(a), 1.2)) + path("M-6 -11H6C6 -3 4 1.500 1.300 2.500V6H-1.300V2.500C-4 1.500 -6 -3 -6 -11Z", c(a)) + path("M1.500 -11H6C6 -3 4 1.500 1.300 2.500V6H0.300C1.500 -1 2 -6 1.500 -11Z", c(b)) + path("M-4.500 -9.800H-3C-3 -5 -2.200 -1.500 -1.200 0.500C-3.400 -1.500 -4.500 -5 -4.500 -9.800Z", c(light, track)) + path("M-4 6H4L4.800 9H-4.800Z", c(ink)) + rect(-5.500, 9, 11, 2, a);
const piston = ([a, d, light], track = 0) => `<rect x="-5" y="-11" width="10" height="9" rx=".8" fill="${c(a)}"/>` + rect(2, -11, 3, 9, d) + line("M-5 -9H5M-5 -7.400H5M-5 -5.800H5", c(d), 0.5) + path("M-1.800 -3H1.800L2.200 6H-2.200Z", c(light)) + circle(0, 8, 3.600, c(a)) + circle(0, 8, 1.900, c(d, track)) + circle(0, -3.600, 1.100, c(d));
/** the mark of a tyre along a line */
const tread = (pts, wide, colour, track = 0) => { const s = spline(pts, 90); let d = ""; for (let i = 0; i < 90; i += 2) { const p = s[i], q = s[i + 1]; for (const k of [-1, 1]) d += poly([[p[0] - p[3] * wide * 0.15 * k, p[1] + p[2] * wide * 0.15 * k], [p[0] - p[3] * wide * k - p[2] * 0.5, p[1] + p[2] * wide * k - p[3] * 0.5], [q[0] - q[3] * wide * k - q[2] * 0.5, q[1] + q[2] * wide * k - q[3] * 0.5], [q[0] - q[3] * wide * 0.15 * k, q[1] + q[2] * wide * 0.15 * k]]) + "Z"; } return path(d, c(colour, track)); };
const flag = (a, b, track = 0) => { let s = ""; for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) { const X = (u) => -11 + u * 2.7, Y = (u, v) => -7 + v * 2.7 + Math.sin(u * 0.9) * 1.1; s += path(poly([[X(i), Y(i, j)], [X(i + 1), Y(i + 1, j)], [X(i + 1), Y(i + 1, j + 1)], [X(i), Y(i, j + 1)]]) + "Z", c((i + j) % 2 ? a : b, (i + j) % 2 ? track : 0)); } return s + rect(-12, -8, 1, 20, "#8a93a0"); };
const wheel = ([rim, dark, tyre], track = 0) => circle(0, 0, 11, c(tyre)) + circle(0, 0, 7.600, c(dark)) + turned(10, () => path("M-0.700 -1.500L-1.100 -7.400H1.100L0.700 -1.500Z", c(rim, track))) + circle(0, 0, 7.500, "none", `stroke="${c(rim, track)}" stroke-width="1"`) + circle(0, 0, 1.900, c(rim)) + circle(0, 0, 0.800, c(dark));

module.exports = { leaf, monstera, fern, range, pine, woods, mushroom, butterfly, fox, stag, flower, rings, bee, planet, galaxy, rocket, helmet, comet, moon, eclipse, hole, ufo, constellation, fish, koi, jelly, shark, tentacle, coral, turtle, whale, shell, bubbles, volcano, flame, bird, skull, meteor, snowflake, crystals, icicles, wolf, bear, aurora, skyline, lowSun, palm, triangles, glitch, tape, visor, dunes, pyramid, eye, scarab, cactus, snake, glyphs, camels, strata, sprite, S, maze, bricks, stick, pad, runes, knot, wing, blade, kitsune, gorgon, temple, shield, roundel, laurel, cup, piston, tread, flag, wheel, flipx, turned };
