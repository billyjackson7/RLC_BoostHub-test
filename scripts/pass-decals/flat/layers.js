"use strict";

/**
 * What the designs of the pass are put together from: fields, cuts and patterns that lie on the car's side, on its top and
 * on both ends alike. A layer is (V) => SVG text; V says which part is drawn (views()). Lengths are centimetres on the car,
 * x tail to nose, y down; the same call always gives the same drawing.
 */
const D = require("./draw");
const { c, rng, f, path, line, circle, group, brush, lerp, inside, poly, mode, fade } = D;

const SIDE = { side: true, x0: -66, y0: 0, x1: 80, y1: 62 };
const TOP = { top: true, x0: -66, y0: 0, x1: 80, y1: 86 };
const END = { end: true, x0: 0, y0: 0, x1: 86, y1: 72 };
const views = { side: (flip) => ({ ...SIDE, flip }), top: () => ({ ...TOP }), end: (front) => ({ ...END, front }) };

const rect = (x, y, w, h, colour, track = 0, more = "") => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c(colour, track)}" ${more}/>`;
/** @param {any} V @param {string} paint @param {string} [more] */
const whole = (V, paint, more = "") => `<rect x="${V.x0 - 4}" y="${V.y0 - 8}" width="${V.x1 - V.x0 + 8}" height="${V.y1 - V.y0 + 16}" fill="${paint}" ${more}/>`;
/** the lower half of the top drawn twice, so both sides of the car are the same */
const twice = (inner) => inner + `<g transform="translate(0 86) scale(1 -1)">${inner}</g>`;
const see = (o) => (mode.mask || o == null ? "" : `opacity="${o}"`);

// ------------------------------------------------------------------ noise and the lines of equal height in it

function noise(seed, octaves = 3) {
  const R = rng(seed * 7919 + 13), g = Array.from({ length: 1024 }, () => R());
  const at = (x, y) => g[((x * 73 + y * 151) % 1024 + 1024) % 1024];
  const one = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return lerp(lerp(at(xi, yi), at(xi + 1, yi), a), lerp(at(xi, yi + 1), at(xi + 1, yi + 1), a), b);
  };
  return (x, y) => {
    let s = 0, w = 0, k = 1;
    for (let i = 0; i < octaves; i++, k /= 2) (s += one(x / k + i * 17.3, y / k + i * 9.1) * k), (w += k);
    return s / w;
  };
}
/** the edge of where fn(x, y) is above `level`, as one path; everything outside of the box counts as below */
function contour(V, step, fn, level) {
  const nx = Math.ceil((V.x1 - V.x0) / step) + 3, ny = Math.ceil((V.y1 - V.y0) / step) + 3;
  const X = (i) => V.x0 - step + i * step, Y = (j) => V.y0 - step + j * step;
  const v = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[j * nx + i] = i && j && i < nx - 1 && j < ny - 1 ? fn(X(i), Y(j)) - level : -1e-3;
  const next = new Map(), place = new Map();
  const edge = (i, j, k) => {
    const id = (j * nx + i) * 2 + k;
    if (!place.has(id)) {
      const a = v[j * nx + i], b = k ? v[(j + 1) * nx + i] : v[j * nx + i + 1], t = a / (a - b);
      place.set(id, k ? [X(i), Y(j) + t * step] : [X(i) + t * step, Y(j)]);
    }
    return id;
  };
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const [a, b, d, e] = [v[j * nx + i] > 0, v[j * nx + i + 1] > 0, v[(j + 1) * nx + i + 1] > 0, v[(j + 1) * nx + i] > 0];
      const n = (a ? 1 : 0) | (b ? 2 : 0) | (d ? 4 : 0) | (e ? 8 : 0);
      if (!n || n === 15) continue;
      const T = () => edge(i, j, 0), B = () => edge(i, j + 1, 0), L = () => edge(i, j, 1), R = () => edge(i + 1, j, 1);
      const go = (p, q) => next.set(p, q);
      if (n === 1) go(L(), T()); else if (n === 2) go(T(), R()); else if (n === 3) go(L(), R()); else if (n === 4) go(R(), B());
      else if (n === 5) go(L(), T()), go(R(), B()); else if (n === 6) go(T(), B()); else if (n === 7) go(L(), B()); else if (n === 8) go(B(), L());
      else if (n === 9) go(B(), T()); else if (n === 10) go(T(), R()), go(B(), L()); else if (n === 11) go(B(), R()); else if (n === 12) go(R(), L());
      else if (n === 13) go(R(), T()); else if (n === 14) go(T(), L());
    }
  let d = "";
  while (next.size) {
    const first = next.keys().next().value, pts = [];
    let at = first;
    while (at !== undefined && next.has(at)) {
      pts.push(place.get(at));
      const to = next.get(at);
      next.delete(at);
      at = to;
    }
    if (pts.length < 4) continue;
    const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const s = mid(pts[pts.length - 1], pts[0]);
    d += `M${f(s[0])} ${f(s[1])}` + pts.map((p, i) => { const m = mid(p, pts[(i + 1) % pts.length]); return `Q${f(p[0])} ${f(p[1])} ${f(m[0])} ${f(m[1])}`; }).join("") + "Z";
  }
  return d;
}

// ------------------------------------------------------------------ whole fields

const fill = (colour, track) => (V) => whole(V, c(colour, track));
/** a colour that runs along the car, or from its roof down (turn 90) */
const grad = (stops, turn = 0) => (V) => {
  const [g, d] = fade(stops, V.top && turn === 90 ? 0 : turn);
  return d + whole(V, mode.mask ? "#000" : g);
};
/** a round light */
const glow = (x, y, r, colour, a = 0.9, track = 0, ty = 43) => (V) => {
  if (V.end) return "";
  const [g, d] = fade([[0, colour, a], [1, colour, 0]], 0, 0, true);
  return mode.mask ? (track ? circle(x, V.top ? ty : y, r * 0.8, c(colour, track)) : "") : d + circle(x, V.top ? ty : y, r, g);
};
/** clouds of colour in steps, or a map's lines: levels [[height, colour, track, opacity]] */
const heights = (seed, size, levels, { lines = 0, stretch = 1, octaves = 3, step = 1.6, lean = 0, tilt = 0 } = {}) => (V) => {
  const n = noise(seed, octaves), m = V.top ? 43 : 0;
  const fn = (x, y) => { const yy = V.top ? Math.abs(y - m) + 7 : y; return n((x + yy * lean) / (size * stretch), yy / size) + tilt * ((x - 7) / 73); };
  return levels.map(([h, colour, track = 0, o]) => {
    const d = contour(V, step, fn, h);
    return lines ? path(d, "none", c(colour, track), lines, see(o)) : path(d, c(colour, track), "none", 0, `fill-rule="evenodd" ${see(o)}`);
  }).join("");
};
const topo = (seed, size, colour, { from = 0.25, to = 0.75, n = 11, wide = 0.35, track = 0, o, ...more } = {}) => heights(seed, size, Array.from({ length: n }, (_, i) => [lerp(from, to, i / (n - 1)), colour, track, o]), { lines: wide, ...more });

// ------------------------------------------------------------------ cuts: the tail in one colour, the nose in another

const EDGES = {
  clean: () => () => 0,
  wave: (R, k) => (y) => Math.sin(y / (4.5 * k)) * 3.2 * k,
  swoosh: (R, k) => (y, t) => 26 * k * t * t - 10 * k * t,
  torn: (R, k) => () => (R() - 0.5) * 3.4 * k,
  shards: (R, k) => (y, t, i) => (i % 2 ? 1 : -1) * lerp(2, 11, R()) * k,
  bolt: (R, k) => (y, t, i) => [0, 13, 5, 18][i % 4] * k,
  steps: (R, k) => () => Math.round((R() - 0.5) * 8) * 2.4 * k,
  rough: (R, k) => (y, t, i) => (i % 2 ? lerp(4, 22, R() * R()) : -lerp(0, 3, R())) * k,
};
/** style: one of EDGES, "flame" or "drops"; tail = false: the nose is painted instead */
const cut = (at, colour, { style = "clean", lean = 0.5, seed = 1, k = 1, track = 0, tail = true, n, o, top = at } = {}) => (V) => {
  if (V.end) return tail !== !!V.front ? whole(V, c(colour, track)) : "";
  const R = rng(seed + 5), far = tail ? V.x0 - 6 : V.x1 + 6;
  const y1 = V.top ? 43.2 : V.y1 + 3, y0 = -4;
  const lay = (d) => { const s = path(d, c(colour, track), "none", 0, see(o)); return V.top ? twice(s) : s; };
  const base = (y) => (V.top ? top : at) - lean * (y - (V.top ? 22 : 38)) * (V.top ? -0.8 : 1);
  if (style === "flame") {
    const m = n || (V.top ? 5 : 7), h = (y1 - y0) / m, w = tail ? 1 : -1;
    let d = `M${far} ${y0}L${f(base(y0))} ${y0}`;
    for (let i = 0; i < m; i++) {
      const a = y0 + i * h, b = a + h, l = lerp(14, 34, R()) * k * w, x = base((a + b) / 2);
      d += `C${f(x + l * 0.35)} ${f(a + h * 0.05)} ${f(x + l * 0.55)} ${f(a + h * 0.62)} ${f(x + l)} ${f(a + h * 0.3)}C${f(x + l * 0.75)} ${f(a + h * 0.95)} ${f(x + l * 0.2)} ${f(a + h * 1.05)} ${f(x - 3 * w)} ${f(b)}`;
    }
    return lay(d + `L${far} ${y1}Z`);
  }
  if (style === "drops") {
    const m = n || (V.top ? 7 : 9), h = (y1 - y0) / m, w = tail ? 1 : -1;
    let d = `M${far} ${y0}`, dots = "";
    for (let i = 0; i < m; i++) {
      const a = y0 + i * h, l = lerp(3, 26, R()) * k * w, x = base(a + h / 2), r = h * 0.3;
      d += `L${f(x)} ${f(a)}Q${f(x + 2 * w)} ${f(a + h * 0.2)} ${f(x + l)} ${f(a + h * 0.2)}A${f(r)} ${f(r)} 0 0 ${tail ? 1 : 0} ${f(x + l)} ${f(a + h * 0.8)}Q${f(x + 2 * w)} ${f(a + h * 0.8)} ${f(x)} ${f(a + h)}`;
      if (R() < 0.6) dots += circle(x + l + lerp(4, 9, R()) * w, a + h / 2, r * lerp(0.4, 0.9, R()), c(colour, track), see(o));
    }
    return lay(d + `L${far} ${y1}Z`) + (V.top ? twice(dots) : dots);
  }
  const m = n || { shards: 9, bolt: 6, steps: 16, rough: 34, torn: 40, clean: 1, wave: 60, swoosh: 30 }[style] || 30, e = EDGES[style](R, k);
  const pts = [];
  for (let i = 0; i <= m; i++) {
    const y = lerp(y0, y1, i / m), x = base(y) + e(y, i / m, i);
    if (style === "steps") pts.push([x, y], [x, lerp(y0, y1, (i + 1) / m)]);
    else pts.push([x, y]);
  }
  return lay(poly([[far, y0], ...pts, [far, y1]]) + "Z");
};
/** a cut in several colours, one behind the other */
const cuts = (at, list, step, o = {}) => (V) => list.map((x, i) => cut(at - i * step, Array.isArray(x) ? x[0] : x, { ...o, track: (Array.isArray(x) && x[1]) || 0, seed: (o.seed || 1) + (o.same ? 0 : i), top: (o.top == null ? at : o.top) - i * step })(V)).join("");

// ------------------------------------------------------------------ bands along the car

/** along the door sill or the shoulder: y at the tail, y at the nose, how wide */
const band = (y0, y1, wide, colour, track = 0, { bow = 0, taper = 1, o } = {}) => (V) => {
  if (V.end) return "";
  const b = (a, d, w) => path(`M${V.x0 - 3} ${f(a - w)}Q7 ${f((a + d) / 2 - w + bow)} ${V.x1 + 3} ${f(d - w * taper)}V${f(d + w * taper)}Q7 ${f((a + d) / 2 + w + bow)} ${V.x0 - 3} ${f(a + w)}Z`, c(colour, track), "none", 0, see(o));
  return V.side ? b(y0, y1, wide / 2) : "";
};
/** the two stripes over bonnet and roof; gap 0: one */
const racing = (wide, gap, colour, track = 0, { off = 0, pin = 0, pinColour = colour } = {}) => (V) => {
  const mid = V.end ? 43 : 43 + off;
  const s = V.side ? [] : (gap ? [mid - gap / 2 - wide, mid + gap / 2] : [mid - wide / 2]).map((y) => (V.end ? rect(y, -4, wide, 90, colour, track) : rect(-70, y, 156, wide, colour, track)));
  if (pin && !V.side) for (const y of [mid - gap / 2 - (gap ? wide : wide / 2) - pin * 2.4, mid + gap / 2 + (gap ? wide : wide / 2) + pin * 1.4]) s.push(V.end ? rect(y, -4, pin, 90, pinColour, track) : rect(-70, y, 156, pin, pinColour, track));
  return s.join("");
};
const slashes = (x, y, w, h, n, colour, { lean = 0.6, k = 0.5, track = 0 } = {}) => (V) => {
  if (!V.side) return "";
  const s = w / n;
  let d = "";
  for (let i = 0; i < n; i++) d += `M${f(x + i * s)} ${f(y + h)}l${f(h * lean)} ${f(-h)}h${f(s * k)}l${f(-h * lean)} ${f(h)}Z`;
  return path(d, c(colour, track));
};

// ------------------------------------------------------------------ patterns

/** how much of a pattern is there: from the tail (1) to the nose (0), or the other way round */
const along = (V, x, way) => (way === "all" ? 1 : way === "nose" ? (x - V.x0) / (V.x1 - V.x0) : way === "ends" ? Math.abs((2 * (x - V.x0)) / (V.x1 - V.x0) - 1) : 1 - (x - V.x0) / (V.x1 - V.x0));
const far = (V, x, y) => (V.top ? Math.abs(y - 43) : y);

const halftone = (step, colour, { way = "tail", track = 0, big = 0.75, from = 0.1, to = 0.95, o, turn = 0.5 } = {}) => (V) => {
  let d = "";
  for (let j = 0, y = V.y0; y <= V.y1; y += step * 0.87, j++)
    for (let x = V.x0 + (j % 2 ? step / 2 : 0); x <= V.x1; x += step) {
      const k = Math.max(0, Math.min(1, (along(V, x - (V.top ? 0 : (y - 31) * turn), way) - from) / (to - from))), r = step * big * Math.sqrt(k) * 0.72;
      if (r > 0.14) d += `M${f(x - r)} ${f(y)}a${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0a${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0`;
    }
  return path(d, c(colour, track), "none", 0, see(o));
};
/** honeycomb: some cells filled, all of them drawn */
const hexes = (r, edge, colours, { seed = 1, wide = 0.35, share = 0.5, way = "tail", track = 0, lineTrack = 0, gap = 0.92 } = {}) => (V) => {
  const R = rng(seed), W = r * 1.732;
  let s = "", l = "";
  for (let j = 0, y = V.y0 - r; y < V.y1 + r; y += r * 1.5, j++)
    for (let x = V.x0 - r + (j % 2 ? W / 2 : 0); x < V.x1 + r; x += W) {
      const h = (k) => poly(Array.from({ length: 6 }, (_, i) => [x + Math.sin((i * Math.PI) / 3) * r * k, y + Math.cos((i * Math.PI) / 3) * r * k])) + "Z";
      const a = along(V, x, way);
      if (R() < share * 2 * a * a + (way === "all" ? 0 : 0.02)) { const q = Math.floor(R() * colours.length); s += path(h(gap), c(colours[q], q ? track : 0)); }
      else if (edge && a > 0.12) l += h(gap);
    }
  return s + (edge ? path(l, "none", c(edge, lineTrack), wide) : "");
};
/** a net of triangles, each a tone of the ramp */
const facets = (size, tones, { seed = 1, line: ink = "", wide = 0.25, track = 0, ramp = 0.55, some = 1, lineTrack = 0 } = {}) => (V) => {
  const R = rng(seed), nx = Math.ceil((V.x1 - V.x0) / size) + 2, ny = Math.ceil((V.y1 - V.y0) / (size * 0.86)) + 2;
  const p = Array.from({ length: ny }, (_, j) => Array.from({ length: nx }, (_, i) => [V.x0 - size + (i + (j % 2) * 0.5) * size + (R() - 0.5) * size * 0.6, V.y0 - size * 0.5 + j * size * 0.86 + (R() - 0.5) * size * 0.55]));
  let s = "";
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++)
      for (const t of j % 2 ? [[p[j][i], p[j][i + 1], p[j + 1][i + 1]], [p[j][i], p[j + 1][i + 1], p[j + 1][i]]] : [[p[j][i], p[j][i + 1], p[j + 1][i]], [p[j][i + 1], p[j + 1][i + 1], p[j + 1][i]]]) {
        if (some < 1 && R() > some) continue;
        const x = (t[0][0] + t[1][0] + t[2][0]) / 3, y = (t[0][1] + t[1][1] + t[2][1]) / 3;
        const k = ramp * ((x - V.x0) / (V.x1 - V.x0)) + (1 - ramp) * R() * 0.9 + 0.1 * (y / V.y1), q = Math.max(0, Math.min(tones.length - 1, Math.floor(k * tones.length)));
        const col = tones[q];
        s += path(poly(t) + "Z", c(col, track && R() < 0.4 ? track : 0), ink ? c(ink, lineTrack) : c(col, 0), ink ? wide : 0.12);
      }
  return s;
};
/** cells with gaps between them, as dried mud, lava's crust and ice have: the gaps show what is under it */
const crust = (size, tones, { seed = 1, gap = 0.6, round = 0, track = 0, way = "all", least = 0 } = {}) => (V) => {
  const R = rng(seed), pts = [], nx = Math.ceil((V.x1 - V.x0) / size) + 3, ny = Math.ceil((V.y1 - V.y0) / size) + 3;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) pts.push([V.x0 + (i - 1 + R()) * size, V.y0 + (j - 1 + R()) * size]);
  let s = "";
  pts.forEach((p, q) => {
    let cell = [[p[0] - size * 2, p[1] - size * 2], [p[0] + size * 2, p[1] - size * 2], [p[0] + size * 2, p[1] + size * 2], [p[0] - size * 2, p[1] + size * 2]];
    const i = q % nx, j = Math.floor(q / nx);
    const g = gap * (way === "all" ? 1 : lerp(1, 0.12, 1 - along(V, p[0], way)));
    for (let b = Math.max(0, j - 2); b <= Math.min(ny - 1, j + 2); b++)
      for (let a = Math.max(0, i - 2); a <= Math.min(nx - 1, i + 2); a++) {
        const o = pts[b * nx + a];
        if (o === p) continue;
        const dx = o[0] - p[0], dy = o[1] - p[1], l = Math.hypot(dx, dy) || 1, d = (p[0] * dx + p[1] * dy) / l + l / 2 - g;
        const out = [];
        cell.forEach((u, k) => {
          const v = cell[(k + 1) % cell.length], su = (u[0] * dx + u[1] * dy) / l - d, sv = (v[0] * dx + v[1] * dy) / l - d;
          if (su <= 0) out.push(u);
          if (su < 0 !== sv < 0) out.push([lerp(u[0], v[0], su / (su - sv)), lerp(u[1], v[1], su / (su - sv))]);
        });
        cell = out;
        if (!cell.length) break;
      }
    if (cell.length < 3 || (least && along(V, p[0], way) < least * R())) return;
    const col = tones[Math.floor(R() * tones.length)];
    s += path(poly(cell) + "Z", c(col, track), round ? c(col, track) : "none", round);
  });
  return s;
};
/** something small, many times: draw(x, y, size, turn, i, R) */
const scatter = (n, seed, [r0, r1], draw, { way = "all", low = 0, high = 1, ends = true } = {}) => (V) => {
  if (V.end && !ends) return "";
  const R = rng(seed + (V.top ? 77 : V.end ? 33 : 0));
  let s = "";
  for (let i = 0; i < n * (V.top ? 1.2 : V.end ? 0.6 : 1); i++) {
    const x = lerp(V.x0, V.x1, R()), y = lerp(lerp(V.y0, V.y1, V.side ? low : 0), lerp(V.y0, V.y1, V.side ? high : 1), R()), k = along(V, x, way), r = lerp(r0, r1, R() * R()), t = R() * 360;
    if (way === "all" || R() < k * k * 1.3) s += draw(x, y, r, t, i, R);
  }
  return s;
};
const dots = (n, seed, size, colours, o = {}) => scatter(n, seed, size, (x, y, r, t, i) => circle(x, y, r, c(colours[i % colours.length], o.track)), o);
/** lines along the car, some long, some short */
const speed = (n, seed, colours, { wide = [0.2, 0.9], long = [10, 60], track = 0, lean = 0, way = "all" } = {}) =>
  scatter(n, seed, [0, 1], (x, y, r, t, i, R) => { const l = lerp(long[0], long[1], R()), w = lerp(wide[0], wide[1], R()); return path(`M${f(x - l / 2)} ${f(y - (lean * l) / 2)}L${f(x + l / 2)} ${f(y + (lean * l) / 2 - w / 2)}V${f(y + (lean * l) / 2 + w / 2)}Z`, c(colours[i % colours.length], track)); }, { way });
/** squares that fall apart towards the nose */
const pixels = (size, colours, { seed = 1, way = "tail", track = 0, share = 1, pow = 2 } = {}) => (V) => {
  const R = rng(seed);
  let s = "";
  for (let y = V.y0; y < V.y1; y += size) for (let x = V.x0; x < V.x1; x += size) {
    const k = along(V, x, way);
    if (R() < share * Math.pow(k, pow) * 1.6) { const q = Math.floor(R() * colours.length); s += rect(x, y, size + 0.04, size + 0.04, colours[q], q ? track : 0); }
  }
  return s;
};
/** boards on a race track, along a line; or the whole field */
const checks = (size, colour, { rows = 0, y = 0, slope = 0, way = "all", track = 0, topToo = true } = {}) => (V) => {
  if (V.top && !topToo) return "";
  let d = "";
  const y0 = rows && V.side ? y : V.y0, n = rows && V.side ? rows : Math.ceil((V.y1 - V.y0) / size);
  for (let j = 0; j < n; j++) for (let i = 0; i < Math.ceil((V.x1 - V.x0) / size); i++) {
    if ((i + j) % 2) continue;
    const x = V.x0 + i * size, k = along(V, x, way), z = size * Math.min(1, k * 1.6), q = (size - z) / 2, up = V.side ? slope * (x - 7) : 0;
    if (z > 0.2) d += `M${f(x + q)} ${f(y0 + j * size + q + up)}h${f(z)}v${f(z)}h${f(-z)}Z`;
  }
  return path(d, c(colour, track));
};
/** rays from a point */
const rays = (x, y, n, colour, { track = 0, k = 0.5, ty = 43, o, r = 220 } = {}) => (V) => {
  if (V.end) return "";
  const cy = V.top ? ty : y;
  let d = "";
  for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, b = a + (6.2832 / n) * k; d += `M${f(x)} ${f(cy)}L${f(x + Math.cos(a) * r)} ${f(cy + Math.sin(a) * r)}L${f(x + Math.cos(b) * r)} ${f(cy + Math.sin(b) * r)}Z`; }
  return path(d, c(colour, track), "none", 0, see(o));
};
/** waves above one another, each a line or a strip */
const swell = (y0, n, step, colours, { high = 2.4, long = 26, wide = 0, track = 0, seed = 1, lean = 0 } = {}) => (V) => {
  const R = rng(seed);
  let s = "";
  const H = V.side ? V.y1 + 4 : 47;
  for (let i = 0; i < n; i++) {
    const y = (V.side ? y0 : 43 - n * step * 0.3 - (62 - y0) * 0.1) + i * step, q = R() * 6.28, pts = [];
    for (let x = V.x0 - 4; x <= V.x1 + 4; x += 2) pts.push([x, y + lean * (x - 7) + Math.sin(x / (long / 6.28) + q) * high + Math.sin(x / (long / 14) + q * 2) * high * 0.25]);
    const col = c(colours[i % colours.length], (Array.isArray(track) ? track[i % track.length] : track) || 0), d = poly(pts);
    const one = wide ? line(d, col, wide) : path(d + `L${V.x1 + 4} ${H}H${V.x0 - 4}Z`, col);
    s += V.end ? "" : one;
  }
  return V.top ? twice(inside(`<rect x="-72" y="-6" width="160" height="${wide ? 49 : 49.1}"/>`, s)) : V.end ? whole(V, c(colours[(n - 1) % colours.length], 0)) : s;
};
/** strokes of a wide brush */
const strokes = (n, seed, box, colours, { wide = 2.4, long = [20, 60], track = 0 } = {}) => (V) => {
  if (V.end) return "";
  const R = rng(seed + (V.top ? 9 : 0)), [x0, y0, x1, y1] = V.side ? box : [box[0], 4, box[2], 82];
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, R()), y = lerp(y0, y1, (i + R()) / n), l = lerp(long[0], long[1], R()), a = lerp(-3, 3, R()), w = wide * lerp(0.4, 1.2, R());
    s += brush([[x - l / 2, y], [x - l / 6, y - a], [x + l / 6, y + a * 0.6], [x + l / 2, y - a * 0.5]], (t) => w * Math.pow(Math.sin(Math.PI * Math.min(0.98, Math.max(0.02, t))), 0.5) * lerp(0.8, 1.1, R()), c(colours[i % colours.length], track), 26);
  }
  return s;
};
/** the woven black of a racing car */
const carbon = (a, b, size = 2) => (V) => {
  const id = "cw" + V.y1 + (V.flip ? "f" : V.front ? "n" : "");
  if (mode.mask) return whole(V, "#000");
  return `<defs><pattern id="${id}" width="${size * 2}" height="${size * 2}" patternUnits="userSpaceOnUse"><rect width="${size * 2}" height="${size * 2}" fill="${a}"/><path d="M0 0h${size}v${size}h${-size}ZM${size} ${size}h${size}v${size}h${-size}Z" fill="${b}"/><path d="M0 ${size * 0.5}h${size}M${size} ${size * 1.5}h${size}" stroke="${a}" stroke-width="${size * 0.12}" opacity=".6"/></pattern></defs>` + whole(V, `url(#${id})`);
};
/** a circuit board's lines */
const wires = (n, seed, colours, { wide = 0.45, track = 0, way = "all" } = {}) =>
  scatter(n, seed, [0, 1], (x, y, r, t, i, R) => {
    const col = c(colours[i % colours.length], track), l = lerp(8, 26, R()), k = (R() < 0.5 ? -1 : 1) * lerp(2, 7, R());
    return line(`M${f(x)} ${f(y)}h${f(l * 0.4)}l${f(Math.abs(k))} ${f(k)}h${f(l * 0.5)}`, col, wide) + circle(x, y, wide * 1.7, col) + circle(x + l * 0.9 + Math.abs(k), y + k, wide * 1.7, col);
  }, { way });
/** the plane that runs to the horizon, on the side below `y`, on the top everywhere */
const plane = (y, colour, { wide = 0.32, track = 0, back = "" } = {}) => (V) => {
  if (V.end) return back ? whole(V, c(back)) : "";
  let d = "";
  if (V.top) { for (let x = -66; x <= 80; x += 6) d += `M${x} 0V86`; for (let k = 1; k <= 43; k += 5.4) d += `M-66 ${f(43 - k)}H80M-66 ${f(43 + k)}H80`; return (back ? whole(V, c(back)) : "") + line(d, c(colour, track), wide); }
  for (let i = 0; i < 9; i++) d += `M-70 ${f(y + Math.pow(i / 8, 1.9) * (62 - y))}H84`;
  for (let i = -26; i <= 26; i++) d += `M${f(7 + i * 4)} ${y}L${f(7 + i * 17)} 63`;
  return (back ? rect(-70, y, 156, 70, back) : "") + line(d, c(colour, track), wide);
};
const net = (seed, n, colour, node, { reach = 17, wide = 0.22, track = 0, size = [0.3, 0.9] } = {}) => (V) => {
  const R = rng(seed + (V.top ? 3 : 0)), p = Array.from({ length: n }, () => [lerp(V.x0, V.x1, R()), lerp(V.y0, V.y1, R()), lerp(size[0], size[1], R() * R())]);
  let d = "";
  p.forEach((a, i) => p.slice(i + 1).forEach((b) => { if (Math.hypot(a[0] - b[0], a[1] - b[1]) < reach && R() < 0.55) d += `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`; }));
  return line(d, c(colour, track), wide) + p.map((a) => circle(a[0], a[1], a[2], c(node, track))).join("");
};

// ------------------------------------------------------------------ words and pictures

const FONT = { wide: "Bahnschrift, 'Segoe UI', sans-serif", heavy: "Impact, 'Arial Black', sans-serif" };
const text = (flip, x, y, s, size, colour, { font = "wide", turn = 0, slant = 0, space = 0, track = 0, o, line: ink, lw = 0.4 } = {}) =>
  `<g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1) rotate(${turn}) skewX(${slant})"><text text-anchor="middle" font-family="${FONT[font]}" font-weight="700" font-size="${size}" letter-spacing="${space}" fill="${colour === "none" ? "none" : c(colour, track)}" ${ink ? `stroke="${c(ink, track)}" stroke-width="${lw}" paint-order="stroke"` : ""} ${see(o)}>${s}</text></g>`;
/** a word on the side, and on the bonnet to be read from in front of the car. top: [x, y, size] or null */
const word = (s, x, y, size, colour, o = {}) => (V) => (V.side ? text(V.flip, x, y, s, size, colour, o) : V.top && o.top ? text(false, o.top[0], o.top[1] == null ? 43 : o.top[1], s, o.top[2] || size, colour, { ...o, turn: -90 }) : "");
/**
 * A picture (motifs.js, about 20 wide, its middle at 0/0) on the car. side: [[x, y, size, turn]], top: the same; what is
 * left out of `top` is on the bonnet, to be seen from in front
 */
const put = (inner, side, top = [[50, 43, (side[0] && side[0][2] * 0.8) || 1, -90]]) => (V) => (V.end ? "" : (V.side ? side : top || []).map(([x, y, s = 1, turn = 0, flip = 1]) => group(x, y, s, turn, typeof inner === "function" ? inner(V) : inner, flip)).join(""));
/** the same several times over, on both halves of the top */
const pair = (inner, side, top) => (V) => (V.end ? "" : V.side ? put(inner, side)(V) : twice(top.map(([x, y, s = 1, turn = 0, flip = 1]) => group(x, y, s, turn, inner, flip)).join("")));
/** something else on every part */
const parts = (side, top, end) => (V) => (V.side ? side && side(V) : V.top ? top && top(V) : end && end(V)) || "";
const mirror = (top) => (V) => twice(top(V));

module.exports = { ...D, views, rect, whole, twice, see, noise, contour, fill, grad, glow, heights, topo, cut, cuts, band, racing, slashes, halftone, hexes, facets, crust, scatter, dots, speed, pixels, checks, rays, swell, strokes, carbon, wires, plane, net, text, word, put, pair, parts, mirror, far };
