"use strict";

/**
 * What the shaders of the pass share (car-presets/decal-designs.js says what a shader may use). Every design has the same
 * five maps, so one costs a few lines and not a dozen megabytes:
 *
 *   map 0   how far to the next edge of the car (root, 64 points of 2048), how bright, the part's own number, looks up
 *   map 1   straight cuts through the car: the facet's tilt (2), how far to its rim (root, 6 cm), where on it
 *   map 2   cells on the skin: far to the rim (root, 6 cm), its number; small ones: far to the rim (root, 2.5 cm), number
 *   map 3   the place on the car
 *   map 4   64 small pictures (art/atlas.md): how far to its outline, light, inner lines, height
 */
const LIB = `
struct dP { vec3 p; vec2 s; float e; float dim; float pid; float up; float az; vec2 uv; };
float dSat(float v) { return clamp(v, 0.0, 1.0); }
float dWave(float x) { return 0.5 + 0.5 * cos(6.2831853 * x); }
float dP2(float v) { return v * v; }
float dP4(float v) { v = v * v; return v * v; }
float dP8(float v) { v = v * v; v = v * v; return v * v; }
vec3 dRound(float t, float k, float s) { float a = 6.2831853 * t + k; return vec3(cos(a), sin(a), cos(a + 1.9)) * s; }
vec3 dRamp(float v, vec3 a, vec3 b, vec3 c, vec3 d) {
  v = clamp(v, 0.0, 1.0);
  return v < 0.33 ? mix(a, b, v / 0.33) : v < 0.7 ? mix(b, c, (v - 0.33) / 0.37) : mix(c, d, (v - 0.7) / 0.3);
}
vec3 dHue(float h) { return vec3(dWave(h), dWave(h - 0.33), dWave(h - 0.67)); }
float dH1(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.547); }
vec2 dH2(vec2 c) { return vec2(dH1(c), dH1(c + vec2(17.3, 9.1))); }
mat2x2_GONE
vec2 dTurn(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(v.x * c - v.y * s, v.x * s + v.y * c); }
float dN(vec3 v) { return dSat((fxNoise(v) - 0.5) * 1.55 + 0.5); }
float dF(vec3 v) { return dN(v) * 0.54 + dN(v * 2.0 + vec3(3.1, 1.7, 5.2)) * 0.29 + dN(v * 4.0 + vec3(1.3, 6.1, 2.4)) * 0.17; }
float dRidge(vec3 v) { float a = 1.0 - abs(2.0 * dN(v) - 1.0), b = 1.0 - abs(2.0 * dN(v * 2.0 + vec3(2.2, 5.1, 1.4)) - 1.0); return a * a * 0.66 + b * b * a * 0.42; }
vec3 dQ(dP q, float f) { return vec3(q.p.x, q.p.y * 1.25, q.p.z * 1.1) * f; }

// ---- the car's own lines
float dLine(float d, float w, float soft) { return 1.0 - smoothstep(w, w + 0.10 + 0.09 * soft, d); }
float dRun(dP q, float t, float n) { return dP8(dWave(q.p.x / 130.0 + 0.0015 * q.s.y - n * t)); }
/** light in the edges: a hot line, its glow, and something that runs along it */
vec3 dTrim(vec3 c, dP q, float t, float soft, vec3 hot, vec3 glow, float wide, float power) {
  float g = dRun(q, t, 1.0);
  float k = dLine(q.e, wide, soft);
  c = c + glow * (exp(-q.e * 1.15) * power * (0.42 + 0.85 * g));
  return mix(c, mix(hot * 0.82, vec3(1.0, 1.0, 1.0), 0.30 * g) + glow * 0.25, k * (0.80 + 0.2 * g));
}
/** a second fine line inside the first */
vec3 dPin(vec3 c, dP q, float soft, float at, vec3 col, float k) { return mix(c, col, dLine(abs(q.e - at), 0.07, soft) * k); }

// ---- metals: h says how much light falls there
vec3 dGold(float h) { return dRamp(h, vec3(0.13, 0.055, 0.008), vec3(0.55, 0.28, 0.045), vec3(0.97, 0.67, 0.20), vec3(1.0, 0.96, 0.76)); }
vec3 dRose(float h) { return dRamp(h, vec3(0.14, 0.03, 0.035), vec3(0.52, 0.20, 0.17), vec3(0.95, 0.60, 0.50), vec3(1.0, 0.94, 0.88)); }
vec3 dSteel(float h) { return dRamp(h, vec3(0.02, 0.025, 0.035), vec3(0.16, 0.19, 0.24), vec3(0.55, 0.61, 0.70), vec3(0.98, 1.0, 1.0)); }
/** what a polished thing mirrors: a dark room with lamps; n from noise */
float dMirror(vec3 v, float bend) { float n = dF(v); float m = dN(v * 1.7 + vec3(n, n * 1.3, 2.0) * bend); return dSat(dP2(dWave(m * 1.9 + n * 1.1)) * 0.8 + dP8(dWave(m * 2.6 - n * 0.7 + 0.2)) * 0.6); }

// ---- the stone: facets that answer to two lights that go round
struct dC { vec3 col; float rim; float sheen; float lean; float id; };
dC dFacet(dP q, float t, vec3 deep, vec3 a, vec3 b, vec3 hot) {
  vec4 f = fxPoint1(q.uv);
  vec4 r = fxMap1(q.uv);
  vec2 n = (f.rg - vec2(0.5, 0.5)) * 2.0;
  float T = 6.2831853 * t;
  float id = dH1(floor(f.rg * 255.0));
  float f1 = dot(n, vec2(cos(T), sin(T))), f2 = dot(n, vec2(-sin(T * 2.0 + id * 6.0), cos(T * 2.0 + id * 6.0)));
  float e1 = f.a - 0.5;
  float sheen = dSat(0.34 + 0.55 * f1 + 1.5 * e1);
  sheen = sheen * sheen * sheen;
  float low = dSat(0.45 + 0.5 * f2 - 1.2 * e1);
  low = low * low;
  vec3 c = deep + a * (low * 0.42) + mix(a, b, dSat(id + 0.7 * e1)) * (sheen * 0.95);
  float glare = (fract(t + id + 0.35 * e1) - 0.5) * 9.0 - 3.0 * e1;
  c = c + hot * (exp(-glare * glare * 9.0) * 0.55 + sheen * sheen * 0.35);
  dC o;
  o.col = c; o.rim = r.b * r.b * 6.0; o.sheen = sheen; o.lean = e1; o.id = id;
  return o;
}

// ---- cracks: big and small cells, x rim of the big one (cm), y its number, z and w the small ones
vec4 dCells(dP q) { vec4 a = fxMap2(q.uv), b = fxPoint2(q.uv); return vec4(a.r * a.r * 6.0, b.g, a.b * a.b * 2.5, b.a); }
/** what glows in the cracks, 0..1; heat goes over the car */
float dVeins(vec4 k, float heat, float soft) {
  float a = exp(-max(k.x - 0.10 - 0.55 * heat, 0.0) * 3.6) * (0.35 + 0.85 * heat);
  float b = exp(-max(k.z - 0.05, 0.0) * 6.0) * smoothstep(0.35, 0.95, heat) * 0.75;
  return max(a, b);
}

// ---- thick liquid with fine lines of metal in it: x height, y the fine lines, z the glow at their borders
vec3 dMarble(dP q, float t, float f, float soft) {
  vec3 v = dQ(q, f) + dRound(t, 0.0, 0.32);
  float n = dN(v), m = dN(v * 1.9 + vec3(n * 2.2, 1.3, n * 1.6) + dRound(t, 2.0, 0.28));
  float A = (q.s.x * 0.035 + q.s.y * 0.055) * f * 22.0 + n * 5.4 + m * 3.6;
  float b = cos(A - 6.2831853 * t);
  float h = smoothstep(-0.25, 1.0, b);
  float lines = smoothstep(0.90, 0.985, cos(A * 3.0 + m * 4.0)) * 0.8 + smoothstep(0.93, 0.99, cos(A * 7.0 + n * 6.0)) * 0.45;
  float rim = exp(-abs(b - 0.18) * 11.0);
  return vec3(h, lines, rim);
}

// ---- smoke, gas, clouds: x thick, y the lit inside, z threads
vec3 dSmoke(dP q, float t, float f, float dir) {
  vec3 v = dQ(q, f) + vec3(dir * 8.0 * t, 0.0, 0.0);
  float w = dN(v * 0.9 + dRound(t, 1.0, 0.3));
  vec3 u = v + vec3(w * 1.3, w * 0.9 - 0.4, w);
  float a = dF(u);
  float r = dRidge(u * 1.25 + vec3(0.0, 2.0, 1.0));
  return vec3(a, dSat((a - 0.42) * 2.6), r);
}
/** lightning: fine lines that jump */
float dBolt(dP q, float t, float f, float soft, float k) {
  float jump = floor(t * 14.0 + k * 3.0);
  vec3 v = dQ(q, f) + vec3(jump * 1.37, jump * 2.11, k);
  float w = dN(v * 3.1) - 0.5, w2 = dN(v * 7.3) - 0.5;
  float n = fxNoise(v + vec3(w, -w, w2) * 0.55 + vec3(w2, w2, w) * 0.22);
  float d = abs(n - 0.5) / f;
  float lit = smoothstep(0.40, 0.75, dN(v * 0.55 + vec3(4.0, k, 2.0)));
  return (exp(-d * 1.35) * 0.34 + (1.0 - smoothstep(0.10, 0.42 + 0.1 * soft, d)) * 1.1) * lit;
}
/** stars: small points in cells, some with rays; col says how many */
float dStars(vec2 s, float size, float t, float many, float seed) {
  vec2 g = s / size, i = floor(g);
  vec2 h = dH2(i + vec2(seed, seed * 1.7));
  vec2 d = (g - i - vec2(0.5, 0.5) - (h - vec2(0.5, 0.5)) * 0.62) * size;
  float r = dH1(i + vec2(seed + 5.0, 3.0)), l = length(d);
  float tw = 0.45 + 0.55 * dWave(t * (1.0 + floor(r * 3.0)) + h.x);
  float big = smoothstep(0.93, 1.0, r);
  float ray = big * (exp(-abs(d.x) * 7.0) * exp(-abs(d.y) * 1.3) + exp(-abs(d.y) * 7.0) * exp(-abs(d.x) * 1.3)) * tw;
  return step(1.0 - many, r) * ((1.0 - smoothstep(0.05, 0.22 + 0.12 * h.y + 0.1 * big, l)) * tw + exp(-l * 5.0) * 0.18) + ray;
}
vec3 dGalaxy(dP q, float t, float soft, vec3 a, vec3 b, vec3 c) {
  vec3 g = dSmoke(q, 0.0, 0.040, 0.0), h = dSmoke(q, t, 0.070, 1.0);
  float d = dSat((g.x - 0.34) * 1.9);
  vec3 col = mix(vec3(0.006, 0.006, 0.022), a * 0.62, d) + b * (dP2(dSat((g.x - 0.45) * 2.6)) * (0.45 + 0.6 * h.x)) + c * (dP4(dSat((g.x - 0.50) * 3.0)) * 0.9);
  col = col * (0.62 + 0.55 * h.x) + b * (g.z * g.z * 0.28);
  col = col + vec3(1.0, 0.95, 0.92) * (dStars(q.s, 3.1, t, 0.42, 1.0) + dStars(q.s + vec2(1.7, 4.2), 7.5, t, 0.30, 7.0) * 1.1) * (0.4 + 0.7 * d);
  return col;
}

// ---- things that lie over one another like tiles: x far from the rim (0..1), y its number, z light from above, w where along it
vec4 dScale(vec2 s, float w, float h, float turn) {
  s = dTurn(s, turn);
  vec4 best = vec4(0.0, 0.0, 0.0, 0.0);
  float row = floor(s.y / h);
  for (int k = 0; k < 2; k++) {
    float r = row + 1.0 - float(k);
    float off = fract(r * 0.5) * w;
    float col = floor((s.x + off) / w);
    vec2 d = vec2(s.x + off - (col + 0.5) * w, s.y - r * h);
    float l = length(d / vec2(w * 0.56, h * 1.12));
    if (l < 1.0 && best.x <= 0.0) best = vec4(1.0 - l, dH1(vec2(col, r)), dSat(0.5 - d.y / (h * 1.9)), d.x / w);
  }
  return best;
}
/** honeycomb: x to the rim (0..0.5), y number, zw where in it */
vec4 dHex(vec2 s, float size) {
  s = s / size;
  vec2 r = vec2(1.0, 1.7320508);
  vec2 a = s - r * floor(s / r) - r * 0.5, u = s - r * 0.5;
  vec2 b = u - r * floor(u / r) - r * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 id = s - g;
  vec2 p = abs(g);
  float d = 0.5 - max(dot(p, vec2(0.5, 0.8660254)), p.x);
  return vec4(d, dH1(floor(id * 2.0 + vec2(0.5, 0.5))), g.x, g.y);
}

// ---- pictures out of the atlas
/** at: where in the picture (-1..1), n its number: x how far in it (0 outline), y light, z lines, w height */
vec4 dPic(vec2 at, float n) {
  if (abs(at.x) > 0.98 || abs(at.y) > 0.98) return vec4(-1.0, 0.0, 0.0, 0.0);
  vec2 c = vec2(n - 8.0 * floor(n / 8.0), floor(n / 8.0));
  vec4 m = fxMap4((c + at * 0.5 + vec2(0.5, 0.5)) / 8.0);
  return vec4((m.r - 0.5) * 2.0, m.g, m.b, m.a);
}
/** one layer of many of them, thicker where thick is: returns light, lines, how much it covers, its number; shade under it */
vec4 dStrew(vec2 s, float size, float n0, float n1, float thick, float t, float sway, float seed) {
  vec2 g = s / size, base = floor(g);
  vec4 o = vec4(0.0, 0.0, 0.0, 0.0);
  float shade = 0.0;
  for (int k = 0; k < 9; k++) {
    float fk = float(k);
    vec2 i = base + vec2(fk - 3.0 * floor(fk / 3.0) - 1.0, floor(fk / 3.0) - 1.0);
    vec2 h = dH2(i + vec2(seed, seed * 2.3));
    float r = dH1(i + vec2(seed * 3.1, 8.0));
    if (r < thick) {
      float big = 0.50 + 0.34 * dH1(i + vec2(2.0, seed));
      vec2 d = g - i - vec2(0.5, 0.5) - (h - vec2(0.5, 0.5)) * 0.8;
      d = dTurn(d, h.x * 6.2831853 + sway * sin(6.2831853 * (t + h.y))) / big;
      vec4 m = dPic(d, n0 + floor(h.y * (n1 - n0 + 0.999)));
      float a = smoothstep(-0.02, 0.05, m.x);
      shade = max(shade, dSat(1.0 + m.x * 4.5) * (1.0 - a));
      o = mix(o, vec4(m.y, m.z, 1.0, r / max(thick, 0.01)), a * step(-0.9, m.x));
    }
  }
  return vec4(o.x, o.y, o.z > 0.0 ? o.z : -shade, o.w);
}

/** the round place on the bonnet and on each door: xy where (-1..1), z how far from its middle in cm */
vec3 dSeat(dP q, float r) {
  vec2 h = vec2(q.p.x - 54.0, q.p.z);
  vec2 d = vec2(q.p.x - 10.0, 9.0 - q.p.y);
  if (q.up > 0.38 && q.p.x > 34.0) return vec3(vec2(h.y, h.x) / r, length(h));
  if (q.az > 14.0 && q.up < 0.5 && q.p.x > -24.0 && q.p.x < 42.0) return vec3(d / r * vec2(q.p.z > 0.0 ? 1.0 : -1.0, 1.0), length(d));
  return vec3(9.0, 9.0, 99.0);
}
vec3 dRotSeat(vec3 h, float a) { return vec3(dTurn(h.xy, a), h.z); }

// ---- more stuffs
/** light on the ground of a pool, 0..1 */
float dCaustic(dP q, float t, float f) {
  vec3 v = dQ(q, f);
  vec2 w = vec2(dN(v + dRound(t, 0.0, 0.35)), dN(v + vec3(4.0, 2.0, 6.0) + dRound(t, 2.0, 0.35))) - vec2(0.5, 0.5);
  float a = fxNoise(v * 1.9 + vec3(w.x, w.y, 0.0) * 1.6 + dRound(t, 1.0, 0.3)), b = fxNoise(v * 2.7 + vec3(w.y, -w.x, 3.0) * 1.8 + dRound(t, 4.0, 0.3));
  float k = 1.0 - dSat(abs(a - 0.5) * 7.0), l = 1.0 - dSat(abs(b - 0.5) * 8.0);
  return dSat(k * k * k + l * l * l * 0.7 + k * l * 0.6);
}
/** woven carbon: how the light falls on its threads */
float dCarbon(vec2 s, float size) {
  vec2 g = s / size, i = floor(g), f = g - i;
  float k = i.x + i.y - 4.0 * floor((i.x + i.y) / 4.0);
  float a = k < 2.0 ? f.x : f.y, b = k < 2.0 ? f.y : f.x;
  return (0.35 + 0.65 * sin(a * 3.14159)) * (0.72 + 0.28 * dWave(b * 4.0)) * (k < 2.0 ? 1.0 : 0.55);
}
/** blocks that stand out of the car: x how high, y the light on their rims, z a number of its own */
vec3 dVoxel(dP q, float size, float t, float f) {
  vec2 g = q.s / size, i = floor(g), d = g - i;
  vec3 v = vec3(i.x * size * f, i.y * size * f * 1.3, 2.0) + vec3(8.0 * t, 0.0, 0.0);
  float h = floor(dF(v) * 7.0) / 7.0, r = dH1(i);
  float hx = floor(dF(v + vec3(-size * f, 0.0, 0.0)) * 7.0) / 7.0, hy = floor(dF(v + vec3(0.0, size * f * 1.3, 0.0)) * 7.0) / 7.0;
  float lo = step(hx, h - 0.01) * smoothstep(0.16, 0.10, d.x) + step(hy, h - 0.01) * smoothstep(0.84, 0.90, d.y);
  float dark = step(h, hx - 0.01) * smoothstep(0.55, 0.0, d.x) + step(h, hy - 0.01) * smoothstep(0.45, 1.0, d.y);
  float rim = min(min(d.x, 1.0 - d.x), min(d.y, 1.0 - d.y));
  return vec3(h, lo * 0.9 - dark * 0.6 - smoothstep(0.05, 0.0, rim) * 0.35, r);
}
/** wires of a board: x how far to the next (cm), y its number, z a contact */
vec3 dWire(vec2 s, float size, float seed) {
  vec2 g = s / size, i = floor(g), f = g - i - vec2(0.5, 0.5);
  float r = dH1(i + vec2(seed, seed)), d = 9.0;
  if (r < 0.34) d = min(abs(f.y - 0.22), abs(f.y + 0.22));
  else if (r < 0.52) d = min(abs(f.x + f.y - 0.5) * 0.7071, abs(f.x + f.y + 0.5) * 0.7071);
  else if (r < 0.70) d = min(abs(f.x - f.y - 0.5) * 0.7071, abs(f.x - f.y + 0.5) * 0.7071);
  else if (r < 0.85) d = abs(f.y - 0.22);
  float l = length(f - vec2(0.0, 0.22));
  float dot1 = r > 0.70 && r < 0.85 ? l : 9.0;
  return vec3(min(d, max(dot1 - 0.10, 0.0)) * size, dH1(vec2(i.y, seed)), dot1 * size);
}
/** curtains of light: x how bright, y how high in one */
vec2 dCurtain(dP q, float t, float seed) {
  float w = dN(vec3(q.p.x * 0.022 + seed, 1.0, q.p.z * 0.02) + dRound(t, seed, 0.4)) - 0.5;
  float y = q.s.y + w * 46.0;
  float base = 22.0 * dH1(vec2(seed, 2.0)) + 8.0;
  float h = (y - base) / 30.0;
  float ray = 0.45 + 0.55 * dN(vec3(q.p.x * 0.16 + w * 5.0, 0.4, seed) + dRound(t, seed + 1.0, 0.5));
  return vec2(smoothstep(0.0, 0.05, h) * exp(-h * 2.1) * step(0.0, h) * ray * 1.25, h);
}
/** a line at every step of n */
float dSteps(float n, float many, float wide) { float a = abs(fract(n * many) - 0.5); return smoothstep(0.5 - wide, 0.5, a); }
/** how far behind (above 0) or before a slanted cut through the car, in cm */
float dSlash(dP q, float at, float lean, float bend) { return (at - q.s.x) - lean * (q.s.y - 30.0) + bend * (dN(dQ(q, 0.055)) - 0.5) * 2.0; }
/** a cut that glows */
vec3 dSeam(vec3 c, float d, float soft, vec3 hot, vec3 glow, float w) { return mix(c + glow * exp(-max(abs(d) - w, 0.0) * 0.55) * 0.8, hot, dLine(abs(d), w, soft)); }
/** threads that grow: x how far to the next one (0 on it), y where along */
float dVine(dP q, float f, float seed) { vec3 v = dQ(q, f); float w = dN(v * 1.6 + vec3(seed, 2.0, 1.0)) - 0.5; return abs(fxNoise(v + vec3(w * 0.8, -w, seed)) - 0.5) / f; }

/** veins in marble, 0..1 */
float dMarbled(dP q, float f, float seed) {
  vec3 v = dQ(q, f) + vec3(seed, seed * 2.0, 1.0);
  float w = dF(v * 1.3) - 0.5;
  float a = 1.0 - dSat(abs(fxNoise(v + vec3(w, -w, w) * 1.5) - 0.5) * 13.0), b = 1.0 - dSat(abs(fxNoise(v * 2.3 + vec3(-w, w, 2.0) * 1.8) - 0.5) * 15.0);
  return dSat(a * a * a + b * b * b * 0.5);
}
/** forged carbon: chips that lie every way */
float dForged(dP q) {
  vec4 k = dCells(q);
  float a = k.w * 6.2831853, b = dH1(vec2(k.w, 3.0));
  vec2 s = dTurn(q.s, a);
  float th = dN(vec3(s.x * 0.10, s.y * 2.2, k.w * 7.0));
  return dSat(0.12 + 0.75 * b * b + 0.35 * (th - 0.5)) * (0.7 + 0.3 * smoothstep(0.0, 0.25, k.z));
}
/** steel folded a hundred times */
float dDamast(dP q, float many) { float n = dN(dQ(q, 0.045)) * 1.0 + dN(dQ(q, 0.11)) * 0.42; return smoothstep(0.30, 0.70, dWave(n * many + q.s.y * 0.05)); }
/** wood: x rings, y pores */
vec2 dWood(dP q) { float w = dN(vec3(q.s.x * 0.022, q.s.y * 0.07, 2.0)) * 3.2 + q.s.y * 0.045; return vec2(fract(w * 2.6), dN(vec3(q.s.x * 0.10, q.s.y * 2.6, 1.0))); }

/** the ground side is dark, the rest as bright as it lies */
vec3 dEnd(vec3 c, dP q) { return clamp(c, 0.0, 1.0) * (0.10 + 0.90 * q.dim); }
`.replace("mat2x2_GONE\n", "");

const TAIL = `
vec3 design(vec2 uv, float at, float soft) {
  vec4 e = fxPoint0(uv);
  if (e.g < 0.01) return vec3(0.01, 0.01, 0.014);
  vec4 l = fxMap0(uv);
  vec3 m = fxMap3(uv).xyz;
  dP q;
  q.uv = uv;
  q.p = vec3(m.x * 160.0 - 70.0, m.y * 80.0 - 20.0, m.z * 100.0 - 50.0);
  q.az = abs(q.p.z);
  q.s = vec2(q.p.x, q.p.y + 0.9 * (32.0 - q.az));
  q.e = l.r * l.r * 6.4;
  q.dim = l.g; q.pid = e.b; q.up = l.a * 2.0 - 1.0;
  return dEnd(dPaint(q, at, soft), q);
}
`;
/** "#rrggbb" -> vec3 as the shader has it */
const V = (hex) => `vec3(${[1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(4)).join(", ")})`;
/** the text of a design: #rrggbb in it becomes a colour */
const text = (d) => LIB + (d.extra || "") + "vec3 dPaint(dP q, float t, float soft) {\n" + d.code.replace(/#[0-9a-f]{6}\b/gi, V).trim() + "\n}\n" + TAIL;
module.exports = { text };
