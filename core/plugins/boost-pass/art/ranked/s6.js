"use strict";
// season 6, the city at night: it answers to how fast the player drives (fxSpeed: 1 is supersonic)
module.exports = [
  ["Seventies", `
float V = fxSpeed();
float lift = 0.9 * sin(q.p.x * 0.045 + 1.2) * 9.0, y = q.s.y - 15.0 - lift * step(-200.0, q.p.x);
vec3 c = mix(vec3(0.90, 0.82, 0.66), vec3(0.95, 0.88, 0.73), dN(dQ(q, 0.8)));
float n = floor(y / 4.2), f = fract(y / 4.2) * 4.2, edge1 = min(f, 4.2 - f);
if (n > -4.5 && n < 0.5) {
  float k = n + 4.0;
  vec3 s = k < 0.5 ? vec3(0.26, 0.11, 0.06) : k < 1.5 ? vec3(0.55, 0.20, 0.07) : k < 2.5 ? vec3(0.86, 0.38, 0.09) : k < 3.5 ? vec3(0.96, 0.62, 0.16) : vec3(0.13, 0.42, 0.40);
  float end1 = 62.0 - 11.0 * k + 30.0 * V * sin(6.2831853 * (t * 2.0 + k * 0.13));
  c = mix(c, s, smoothstep(0.10, 0.28, edge1) * dIn(q.p.x - end1, soft));
}
return dGloss(c, q, t, 0.05);`],
  ["No Signal", `
float V = fxSpeed();
float beat = floor(t * 120.0), row = floor(q.s.y / 1.15), jump = step(0.90 - 0.55 * V, dH1(vec2(floor(q.s.y / 7.0), beat)));
float x = q.s.x + jump * (dH1(vec2(row, beat)) - 0.5) * (5.0 + 34.0 * V);
float a = dH1(floor(vec2(x, q.s.y) / 1.15) + vec2(beat * 3.1, beat * 1.7));
float shape = smoothstep(0.40, 0.62, dF(vec3(x * 0.035, q.s.y * 0.06, 3.0)) + 0.12 * (a - 0.5));
vec3 c = mix(vec3(0.030, 0.030, 0.034), vec3(0.88, 0.89, 0.92), shape * (0.35 + 0.65 * a) + (1.0 - shape) * step(0.965, a) * 0.5);
c = c + vec3(0.9, 0.0, 0.25) * (jump * shape * step(0.5, a) * 0.5) + vec3(0.0, 0.7, 0.9) * (jump * (1.0 - shape) * step(0.72, a) * 0.5);
float bar = fract(q.s.y / 74.0 + 2.0 * t);
c = c * (0.80 + 0.20 * step(0.5, fract(q.s.y / 1.15))) + vec3(0.20, 0.21, 0.24) * smoothstep(0.90, 1.0, bar);
return c;`],
  ["Night Cab", `
float V = fxSpeed();
vec3 c = vec3(0.98, 0.69, 0.045);
float m = dMirror(dQ(q, 0.02) + dRound(t, 0.0, 0.3), 0.5);
c = c * (0.62 + 0.45 * m);
for (int k = 0; k < 3; k++) {
  float fk = float(k), ln = floor(q.s.y / (3.4 - 0.7 * fk) + fk * 0.4), h = dH1(vec2(ln, fk + 2.0));
  float z = fract(q.p.x / (150.0 - 30.0 * fk) + h + (2.0 + fk) * t), len = 0.03 + 0.30 * V * h, on = step(0.50, h) * smoothstep(0.0, 0.02, z) * smoothstep(len, 0.0, z);
  float yy = fract(q.s.y / (3.4 - 0.7 * fk) + fk * 0.4) - 0.5;
  vec3 l = h < 0.66 ? vec3(1.0, 0.16, 0.12) : h < 0.83 ? vec3(1.0, 0.97, 0.86) : vec3(0.20, 0.85, 0.75);
  c = mix(c, l, on * exp(-dP2(yy * 4.2)) * (0.45 + 0.45 * V));
}
float y = q.p.y - 15.5 - 0.02 * q.p.x;
if (q.az > 9.0 && q.up < 0.75) {
  vec2 i = floor(vec2(q.p.x, y) / 2.3); float chk = step(0.5, fract((i.x + i.y) * 0.5));
  c = mix(c, mix(vec3(0.03, 0.03, 0.035), vec3(0.96, 0.95, 0.90), chk), dIn(abs(y - 2.3) - 2.3, soft));
  c = mix(c, vec3(0.03, 0.03, 0.035), dLine(abs(abs(y - 2.3) - 3.1), 0.18, soft));
}
return c;`],
  ["Foil", `
float V = fxSpeed();
dC k = dFacet(q, t, vec3(0.0, 0.0, 0.0), vec3(1.0, 1.0, 1.0), vec3(1.0, 1.0, 1.0), vec3(1.0, 1.0, 1.0));
vec3 v = dQ(q, 0.024);
float w = dF(v + dRound(t, 0.0, 0.25)), h = q.p.x / 95.0 + q.p.y / 60.0 + w * 1.5 + k.lean * 0.55 + k.id * 0.25 - t * 2.0 - V * 0.8;
vec3 pas = mix(vec3(0.84, 0.87, 0.93), dHue(h), 0.34 + 0.50 * V);
vec3 c = pas * (0.64 + 0.55 * k.sheen + 0.22 * w);
c = c + vec3(1.0, 1.0, 1.0) * (dP4(dWave(h * 2.0)) * 0.22 + dLine(k.rim, 0.05, soft) * 0.55);
c = c + vec3(1.0, 1.0, 1.0) * dStars(q.s, 2.2, t, 0.10 + 0.35 * V, 3.0) * 0.8;
return c;`],
  ["Long Exposure", `
float V = fxSpeed();
vec3 c = vec3(0.006, 0.007, 0.012) + vec3(0.030, 0.045, 0.085) * dSat((q.s.y - 4.0) / 50.0);
for (int k = 0; k < 7; k++) {
  float fk = float(k), side = k < 4 ? 1.0 : -1.0, h = dH1(vec2(fk, 3.0));
  float y = 4.0 + fk * 4.4 + (4.0 + 4.0 * h) * sin(q.p.x * (0.020 + 0.012 * h) + fk * 1.7) + 1.4 * sin(q.p.x * 0.09 + fk);
  float d = abs(q.s.y - y), flow = dN(vec3(q.p.x * 0.045 + side * 8.0 * t * (1.0 + floor(h * 2.0)), fk * 3.0, 1.0));
  float bright = (0.25 + 0.95 * V) * (0.35 + 1.15 * flow), wd = 0.10 + 0.35 * h * (0.4 + V);
  vec3 col = side > 0.0 ? mix(vec3(1.0, 0.10, 0.05), vec3(1.0, 0.45, 0.10), h) : mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.96, 0.84), h);
  c = c + col * (exp(-max(d - wd, 0.0) * 1.15) * bright * 0.62) + mix(col, vec3(1.0, 1.0, 1.0), 0.72) * ((1.0 - smoothstep(wd - 0.08, wd + 0.14, d)) * bright);
}
return c;`],
  ["Rain on Glass", `
float V = fxSpeed();
vec2 s = vec2(q.s.x, q.s.y);
vec3 bk = vec3(0.020, 0.010, 0.045);
vec2 off = vec2(0.0, 0.0); float spec = 0.0;
for (int k = 0; k < 2; k++) {
  float fk = float(k), size = k < 1 ? 5.6 : 2.5;
  vec2 u = vec2(s.x + 70.0 * V * t * (1.0 + fk) * 0.0, s.y) / size + vec2(fk * 3.3, fk * 1.7), i = floor(u), h = dH2(i + vec2(fk * 5.0, 1.0));
  vec2 o = (u - i - vec2(0.5, 0.5) - (h - vec2(0.5, 0.5)) * 0.45) * size;
  o.x = o.x + 0.8 * size * 0.25 * V;
  float str = 1.0 + 2.2 * V, r = length(vec2(o.x < 0.0 ? o.x / str : o.x, o.y * (1.0 + 0.35 * V))) / (size * (0.18 + 0.17 * dH1(i + vec2(9.0, fk))));
  float in1 = 1.0 - smoothstep(0.86, 1.0, r);
  off = mix(off, -o * 2.9, in1 * step(0.25, h.y));
  spec = max(spec, in1 * step(0.25, h.y) * (exp(-dot(o / size - vec2(-0.08, 0.10), o / size - vec2(-0.08, 0.10)) * 260.0) + 0.16 * smoothstep(0.55, 0.95, r)));
}
vec2 b = s + off;
for (int k = 0; k < 2; k++) {
  float fk = float(k), size = 17.0 - 6.0 * fk;
  vec2 u = b / size + vec2(fk * 2.3, fk * 4.1), i = floor(u), h = dH2(i + vec2(2.0, fk));
  vec2 o = (u - i - vec2(0.5, 0.5) - (h - vec2(0.5, 0.5)) * 0.5) * size;
  float R = size * 0.32, l = length(o), tw = 0.55 + 0.45 * dWave(h.x + t * (1.0 + floor(h.y * 2.0)));
  vec3 col = h.x < 0.34 ? vec3(1.0, 0.16, 0.55) : h.x < 0.62 ? vec3(0.46, 0.20, 1.0) : h.x < 0.84 ? vec3(0.10, 0.70, 1.0) : vec3(1.0, 0.66, 0.22);
  bk = bk + col * ((1.0 - smoothstep(R * 0.72, R, l)) * (0.42 + 0.30 * smoothstep(R * 0.5, R * 0.9, l)) * tw * step(0.2, h.y));
}
return bk * (1.0 + 0.25 * dot(off, off) * 0.01) + vec3(1.0, 1.0, 1.0) * spec * 0.85;`],
  ["Arrow Board", `
float V = fxSpeed();
float u = 1.7;
vec2 i = floor(q.s / u), f = fract(q.s / u) - vec2(0.5, 0.5);
float X = (i.x + 0.5) * u, Y = (i.y + 0.5) * u - 17.0;
float a = fract((X - abs(Y) * 0.95) / 34.0 - 3.0 * t), on = step(a, 0.16 + 0.34 * V) * (0.45 + 0.55 * smoothstep(0.0, 0.30, a));
float run = step(dH1(i + vec2(floor(t * 60.0), 1.0)), 0.985);
float top = step(21.0, abs(Y)); float on2 = step(0.5, fract((i.x + floor(t * 48.0)) / 6.0)) * top * step(abs(Y), 24.5);
on = mix(on, 0.0, top) + on2 * 0.8;
float dot1 = 1.0 - smoothstep(0.30, 0.42, length(f));
vec3 led = mix(vec3(1.0, 0.11, 0.035), vec3(1.0, 0.66, 0.24), smoothstep(0.6, 1.0, on * (0.55 + 0.55 * V)));
vec3 c = vec3(0.014, 0.013, 0.014) + vec3(0.085, 0.020, 0.014) * dot1;
c = mix(c, led, dot1 * on * run) + vec3(1.0, 0.09, 0.02) * (on * 0.13 * (1.0 - dot1));
return c;`],
  ["Spectrum", `
float V = fxSpeed();
float back = (40.0 - q.p.x) / 105.0, y = q.p.y - 15.0 + 0.10 * (q.p.x - 20.0);
float fan = 1.2 + max(back, 0.0) * (8.0 + 24.0 * V) * (0.9 + 0.1 * sin(q.p.x * 0.11 + 6.2831853 * 2.0 * t)), h = y / fan * 0.5 + 0.5;
vec3 pearl = mix(vec3(0.86, 0.87, 0.90), vec3(1.0, 1.0, 1.0), dMirror(dQ(q, 0.02) + dRound(t, 0.0, 0.3), 0.6));
float in1 = step(0.0, h) * step(h, 1.0) * step(0.0, back), lines = floor(h * 7.0), lf = fract(h * 7.0);
vec3 hue = lines < 0.5 ? vec3(0.42, 0.18, 0.95) : lines < 1.5 ? vec3(0.10, 0.36, 1.0) : lines < 2.5 ? vec3(0.0, 0.78, 0.90) : lines < 3.5 ? vec3(0.10, 0.86, 0.34) : lines < 4.5 ? vec3(1.0, 0.86, 0.08) : lines < 5.5 ? vec3(1.0, 0.46, 0.05) : vec3(1.0, 0.10, 0.22);
float flow = 0.86 + 0.34 * dN(vec3(q.p.x * 0.05 + 8.0 * t, lines * 2.0, 1.0));
vec3 c = mix(pearl, hue * flow, in1 * step(q.up, 0.93));
float fr = q.p.x - 40.0; c = mix(c, vec3(0.05, 0.05, 0.06), dLine(abs(y), 0.26, soft) * step(0.0, fr));
c = mix(c, vec3(1.0, 1.0, 1.0), in1 * smoothstep(0.10, 0.0, min(lf, 1.0 - lf)) * 0.45);
c = c + vec3(1.0, 1.0, 1.0) * (exp(-length(vec2(fr, y)) * 0.42) * (0.3 + 0.7 * V));
return c;`],
];
