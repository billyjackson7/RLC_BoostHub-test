"use strict";
// season 2, space: the player's goals, each time in another place and made of something else
module.exports = [
  ["Sputnik", `
float pan = floor((q.p.x + 70.0) / 15.0), row = floor((q.s.y + 20.0) / 13.0), h = dH1(vec2(pan, row) + vec2(q.pid * 9.0, 2.0));
vec2 f = vec2(fract((q.p.x + 70.0) / 15.0) * 15.0, fract((q.s.y + 20.0) / 13.0) * 13.0), e = min(f, vec2(15.0, 13.0) - f);
float br = 0.5 + 0.5 * dN(vec3(q.p.x * 0.05, q.s.y * 2.6, h * 7.0));
vec3 cu = mix(vec3(0.36, 0.155, 0.075), vec3(0.68, 0.34, 0.19), br * 0.7 + 0.3 * h);
float pat = smoothstep(0.52, 0.70, dF(dQ(q, 0.075) + vec3(2.0, 5.0, 1.0)) + 0.10 * (1.0 - dSat(min(e.x, e.y) / 3.0)));
vec3 c = mix(cu, mix(vec3(0.16, 0.38, 0.33), vec3(0.40, 0.62, 0.52), dN(dQ(q, 0.6))), pat * 0.85);
float seam = min(e.x, e.y);
c = c * (1.0 - 0.62 * dLine(seam, 0.07, soft)) + vec3(0.9, 0.62, 0.42) * dLine(abs(seam - 0.34), 0.03, soft) * 0.25;
vec2 rv = vec2(fract(f.x / 2.5) - 0.5, fract(f.y / 2.6) - 0.5) * 2.5;
float rr = length(rv), rim = step(seam, 1.9) * step(0.55, seam);
c = mix(c, cu * (0.75 + 0.9 * dSat(0.5 + rv.y - rv.x * 0.4)), (1.0 - smoothstep(0.36, 0.44, rr)) * rim);
c = c * (1.0 - 0.45 * rim * dLine(abs(rr - 0.46), 0.03, soft));
c = dMatt(c, q);
vec2 d = dSide(q, 16.0, 13.5);
if (abs(d.x) < 16.0 && abs(d.y) < 5.5 && dKnown() > 0.5) {
  float box = max(abs(d.x) - 11.5, abs(d.y) - 3.6);
  c = mix(c, vec3(0.05, 0.045, 0.04), dIn(box, soft));
  c = mix(c, cu * 1.25, dIn(abs(box - 0.45) - 0.45, soft));
  float i = floor((d.x + 11.0) / 5.5), x = fract((d.x + 11.0) / 5.5) - 0.5, drum = cos(d.y / 3.6 * 1.25);
  c = mix(c, vec3(0.90, 0.86, 0.76) * drum * drum, dIn(max(abs(x) * 5.5 - 2.5, abs(d.y) - 3.3), soft));
  vec3 n = dCount(d, 7.86 * 0.80, 0.46, 0.0, 1.0);
  c = mix(c, vec3(0.06, 0.05, 0.05), dIn(n.x, soft));
}
return c;`],
  ["Lunar", `
vec3 v = dQ(q, 0.055);
float g = dF(v) * 0.55 + dF(v * 3.1) * 0.30 + dN(v * 11.0) * 0.15;
vec3 c = mix(vec3(0.36, 0.365, 0.38), vec3(0.86, 0.855, 0.84), smoothstep(0.25, 0.75, g));
for (int k = 0; k < 3; k++) {
  float size = k < 1 ? 19.0 : k < 2 ? 8.5 : 3.8;
  vec2 u = q.s / size + vec2(float(k) * 3.7, 1.3), i = floor(u), h = dH2(i + vec2(float(k), 4.0));
  vec2 o = (u - i - vec2(0.5, 0.5) - (h - vec2(0.5, 0.5)) * 0.5) * size;
  float R = size * (0.16 + 0.20 * dH1(i + vec2(7.0, 1.0))), r = length(o) / R, on = step(0.35, dH1(i + vec2(2.0, float(k))));
  float l = dot(o / max(length(o), 0.01), vec2(-0.6, 0.8));
  c = c * (1.0 - on * (1.0 - smoothstep(0.82, 1.0, r)) * (0.34 + 0.34 * l)) + vec3(0.30, 0.30, 0.29) * (on * exp(-dP2((r - 1.03) * 9.0)) * (0.55 - 0.75 * l));
  c = c + vec3(0.16, 0.16, 0.16) * (on * smoothstep(3.2, 1.0, r) * step(1.0, r) * dP4(dWave(fxAngle(o.y, o.x) * 1.9 + h.x)) * (k < 1 ? 1.0 : 0.3));
}
c = dMatt(c * vec3(0.99, 1.0, 1.02), q);
vec2 d = dAbove(q, -8.0, 27.0);
if (abs(d.x) < 22.0 && abs(d.y) < 12.0 && dKnown() > 0.5) {
  vec3 n = dCount(d, 13.0, 1.55, 0.0, 0.0);
  float sten = step(0.10, abs(fract(d.y / 6.5 + 0.5) - 0.5));
  c = mix(c, vec3(0.055, 0.055, 0.06) + 0.08 * dN(dQ(q, 1.4)), dIn(n.x, soft) * sten * smoothstep(0.20, 0.34, dN(dQ(q, 0.9))));
}
return c;`],
  ["Gold Foil", `
vec4 kk = dCells(q);
vec3 v = dQ(q, 0.05);
float a = kk.y, b = dN(v + vec3(kk.y * 5.0, 3.0, 1.0));
vec4 k = fxMap2(q.uv);
float cr = 1.0, tilt = fract(a * 2.0 + b * 1.6 + kk.w * 0.35 + 0.35 * q.up);
float sh = dP2(dWave(tilt - t)) * 0.75 + dP8(dWave(tilt * 2.0 + 0.3 + t)) * 0.7;
vec3 c = dGold(0.10 + 0.82 * sh);
c = c * (0.62 + 0.38 * smoothstep(0.0, 0.5, kk.x)) + vec3(1.0, 0.93, 0.70) * (exp(-kk.x * 5.0) * 0.30);
float quilt = min(dTri(q.s.x / 17.0), dTri(q.s.y / 17.0));
c = c * (0.70 + 0.30 * smoothstep(0.0, 0.22, quilt));
float belt = dIn(abs(q.p.z) - 9.5, soft) * step(0.35, q.up);
vec3 black = vec3(0.022, 0.022, 0.026) + vec3(0.09, 0.09, 0.10) * dMirror(dQ(q, 0.03), 0.6);
c = mix(c, black, belt);
c = mix(c, dGold(0.8), dLine(abs(abs(q.p.z) - 8.9), 0.16, soft) * step(0.35, q.up));
vec2 d = dAbove(q, 50.0, 2.0);
if (abs(d.x) < 11.0 && abs(d.y) < 12.0 && dKnown() > 0.5) {
  vec3 n = dCount(d, 7.4, 0.78, 0.0, 0.0);
  c = mix(c, dGold(0.55 + 0.40 * sh), dIn(n.x, soft));
}
return c;`],
  ["Blueprint", `
vec3 paper = mix(vec3(0.020, 0.16, 0.27), vec3(0.035, 0.235, 0.36), dN(dQ(q, 0.05)));
vec3 ink = vec3(0.80, 0.97, 1.0);
vec2 g1 = abs(fract(q.s / 2.5 + vec2(0.5, 0.5)) - vec2(0.5, 0.5)) * 2.5, g2 = abs(fract(q.s / 12.5 + vec2(0.5, 0.5)) - vec2(0.5, 0.5)) * 12.5;
vec3 c = paper + ink * (0.045 * dLine(min(g1.x, g1.y), 0.02, soft) + 0.13 * dLine(min(g2.x, g2.y), 0.035, soft));
c = mix(c, ink, dLine(q.e, 0.055, soft) * 0.92);
c = mix(c, ink, dLine(abs(q.e - 1.25), 0.02, soft) * 0.40 * step(0.45, fract((q.s.x + q.s.y) / 2.2)));
for (int k = 0; k < 2; k++) {
  vec2 o = vec2(q.p.x - (k < 1 ? 41.0 : -37.0), q.p.y + 2.0);
  float r = length(o), a = fxAngle(o.y, o.x) / 6.2831853;
  if (q.az > 11.0) {
    c = mix(c, ink, max(dLine(abs(r - 21.5), 0.05, soft), dLine(abs(r - 24.0), 0.035, soft) * step(0.4, fract(a * 40.0))) * 0.85);
    c = mix(c, ink, dLine(abs(r - 25.6), 0.5, soft) * step(0.86, fract(a * 72.0 + t)) * 0.7);
    c = mix(c, ink, dLine(min(abs(o.x), abs(o.y)), 0.03, soft) * step(r, 28.0) * step(0.3, fract(r / 3.0)) * 0.6);
  }
}
float scan = q.p.x - (88.0 - 170.0 * fract(t));
c = c + ink * (exp(-max(scan, 0.0) * 0.16) * step(0.0, scan) * 0.14 + dLine(abs(scan), 0.05, soft) * 0.55);
vec2 d = dSide(q, 3.0, 12.0);
if (abs(d.x) < 22.0 && abs(d.y) < 8.0 && dKnown() > 0.5) {
  vec3 n = dCount(d, 9.5, 0.95, 0.0, 0.0);
  float ha = dLine(abs(fract((d.x + d.y) / 0.9) - 0.5) * 0.9, 0.06, soft);
  c = mix(c, paper, dIn(n.y - 0.7, soft) * 0.9);
  c = mix(c, ink, max(dLine(abs(n.x), 0.06, soft), dIn(n.x, soft) * ha * 0.75));
  c = mix(c, ink, dLine(abs(abs(d.y) - 6.1), 0.03, soft) * 0.8);
}
return c;`],
  ["Deep Field", `
vec3 v = dQ(q, 0.026);
float w = dF(v * 1.6), a = dF(v * 2.2 + vec3(w * 1.9, w, 1.0) + dRound(t, 0.0, 0.10)), b = dF(v * 3.3 + vec3(3.0, w * 2.2, 4.0));
vec3 c = vec3(0.003, 0.004, 0.012);
c = c + vec3(0.03, 0.10, 0.34) * dP2(dSat((a - 0.34) * 2.5)) * 1.5 + vec3(0.60, 0.16, 0.34) * dP4(dSat((b - 0.36) * 2.3)) * 1.1 + vec3(0.95, 0.60, 0.30) * dP8(dSat((a - 0.32) * 2.3)) * 1.2;
c = c * (1.0 - 0.72 * smoothstep(0.50, 0.66, dF(v * 4.1 + vec3(7.0, 1.0, w))));
vec3 st = vec3(1.0, 0.86, 0.70) * dStars(q.s, 1.7, t, 0.55, 1.0) + vec3(0.72, 0.84, 1.0) * dStars(q.s + vec2(3.0, 1.0), 3.1, t, 0.5, 5.0) + vec3(1.0, 1.0, 1.0) * dStars(q.s + vec2(1.7, 4.2), 9.0, t, 0.34, 8.0) * 1.5;
vec2 gi = floor(q.s / 6.5), gh = dH2(gi + vec2(3.0, 1.0)), go = dTurn((q.s / 6.5 - gi - vec2(0.5, 0.5) - (gh - vec2(0.5, 0.5)) * 0.6) * 6.5, gh.x * 6.28);
float gr = length(go * vec2(1.0, 1.6 + 2.0 * gh.y)), ga = fxAngle(go.y, go.x);
float gal = step(0.62, dH1(gi)) * (exp(-gr * 1.5) * 1.1 + exp(-gr * 0.85) * 0.5 * dWave(ga / 3.14159 - gr * 0.55));
c = c + st + mix(vec3(0.5, 0.7, 1.0), vec3(1.0, 0.72, 0.45), gh.y) * gal;
vec2 d = dSide(q, 4.0, 11.5);
if (abs(d.x) < 23.0 && abs(d.y) < 9.0 && dKnown() > 0.5) {
  vec3 n = dCount(d, 11.0, 1.25, 0.12, 0.0);
  float in1 = dIn(n.x, soft);
  c = c * (1.0 - 0.78 * dIn(n.y - 2.4, soft * 9.0));
  vec2 pi1 = floor(d / 0.62), pd = (fract(d / 0.62) - vec2(0.5, 0.5) - (dH2(pi1) - vec2(0.5, 0.5)) * 0.5) * 0.62;
  c = c + mix(vec3(0.65, 0.80, 1.0), vec3(1.0, 1.0, 1.0), dH1(pi1)) * (in1 * (exp(-length(pd) * 6.0) * 1.7 * (0.55 + 0.45 * dWave(dH1(pi1 + vec2(2.0, 2.0)) + 2.0 * t)) + 0.10));
}
return c;`],
  ["Lens", `
vec2 o = vec2(q.p.x + 34.0, q.p.y - 16.0);
float r = length(o) + 0.01, a = fxAngle(o.y, o.x), R = 9.5;
float def = R * R * 2.2 / r;
vec2 s = o * (1.0 - def / r);
vec2 g = s / 7.5; float sw = 0.25 * dN(vec3(s * 0.05, 1.0));
vec2 ga = abs(fract(g + vec2(0.5, 0.5)) - vec2(0.5, 0.5)) * 7.5;
float line1 = min(ga.x, ga.y) * (1.0 + 1.5 * R / r);
vec3 c = mix(vec3(0.016, 0.008, 0.036), vec3(0.11, 0.035, 0.24), dSat(0.9 - r / 90.0) * (0.6 + sw));
c = c + vec3(0.62, 0.36, 1.0) * (dLine(line1, 0.05, soft) * 0.62 * smoothstep(R * 0.9, R * 1.6, r));
vec2 wv = s * 1.0;
c = c + vec3(1.0, 0.92, 1.0) * (dStars(wv, 4.3, t, 0.35, 2.0) * 1.3 * smoothstep(R, R * 1.5, r));
c = mix(c, vec3(0.0, 0.0, 0.0), smoothstep(R * 1.02, R * 0.96, r));
float arc = exp(-dP2((r - R * 1.16) * 1.35)), tw = dN(vec3(a * 1.2, r * 0.3 - 8.0 * t, 1.0));
c = c + mix(vec3(0.72, 0.30, 1.0), vec3(1.0, 0.90, 1.0), dP4(dWave(a / 6.2831853 - t))) * (arc * (0.7 + 0.9 * dWave(a / 6.2831853 - t)));
float el = length(o * vec2(0.55, 2.4)), disc1 = smoothstep(R * 1.55, R * 1.05, el) * smoothstep(R * 0.55, R * 0.72, el) * (o.y > 0.0 ? step(R, r) : 1.0);
c = c + vec3(1.0, 0.70, 0.95) * (disc1 * (0.35 + 0.85 * tw));
vec2 d = dAbove(q, 48.0, 2.0);
if (abs(d.x) < 20.0 && abs(d.y) < 12.0 && dKnown() > 0.5) {
  vec3 n = dCount(d, 9.0, 0.62, 0.0, 1.0);
  c = c * (1.0 - 0.5 * dIn(n.y - 1.5, soft * 6.0));
  c = mix(c + vec3(0.6, 0.2, 1.0) * exp(-max(n.x, 0.0) * 1.1) * 0.55, vec3(0.97, 0.90, 1.0), dIn(n.x, soft));
}
return c;`],
  ["Red Planet", `
float x = q.s.x, y = q.s.y;
vec3 c = mix(vec3(0.97, 0.66, 0.42), vec3(0.50, 0.13, 0.12), dSat((y - 6.0) / 52.0));
vec2 sn = vec2(x - 14.0, y - 31.0);
c = mix(c, vec3(1.0, 0.91, 0.72), dIn(length(sn) - 7.5, soft));
c = c + vec3(1.0, 0.55, 0.25) * (exp(-max(length(sn) - 7.5, 0.0) * 0.11) * 0.28);
vec2 m2 = vec2(x + 31.0, y - 45.0);
c = mix(c, vec3(0.86, 0.50, 0.38), dIn(length(m2) - 3.0, soft));
c = c + vec3(1.0, 0.9, 0.8) * (dStars(q.s, 5.0, t, 0.25, 4.0) * smoothstep(34.0, 52.0, y));
for (int k = 0; k < 5; k++) {
  float fk = float(k), h = 25.0 - 5.4 * fk + 9.0 * (dN(vec3(x * (0.020 + 0.006 * fk), fk * 1.7, 2.0)) - 0.5) * 2.0 + (k < 3 ? 4.5 * max(0.0, 1.0 - dTri(x / (38.0 + 9.0 * fk) + fk * 0.37) * 1.6) : 1.2 * sin(x * 0.16 + fk * 2.0 - 6.2831853 * t));
  float in1 = dIn(y - h, soft);
  vec3 lay = mix(vec3(0.80, 0.33, 0.20), vec3(0.16, 0.030, 0.045), fk / 4.0);
  lay = lay * (1.0 + 0.16 * smoothstep(5.0, 0.0, h - y)) * (0.92 + 0.10 * dN(vec3(x * 0.3, y * 1.9, fk)));
  c = mix(c, lay, in1);
}
c = dMatt(c, q);
vec2 d = dSide(q, -6.0, 6.0);
if (abs(d.x) < 18.0 && abs(d.y) < 6.5 && dKnown() > 0.5) { vec3 n = dCount(d, 8.2, 0.92, 0.18, 0.0); c = mix(c, vec3(1.0, 0.90, 0.74), dIn(n.x, soft)); }
return c;`],
  ["Supercluster", `
vec3 hue = dHue(q.p.x / 150.0 + 0.10 * q.p.y / 40.0 - t);
vec3 g = dGalaxy(q, t, soft, hue * 0.9 + vec3(0.05, 0.05, 0.10), dHue(q.p.x / 150.0 + 0.22 - t), vec3(1.0, 0.96, 0.92));
vec3 shell = vec3(0.009, 0.009, 0.012) + vec3(0.14, 0.145, 0.16) * dP2(dMirror(dQ(q, 0.02) + dRound(t, 0.0, 0.3), 0.5));
vec3 c = shell + g * 0.05;
vec2 d = vec2((q.p.x + 2.0) * (q.p.z > 0.0 ? 1.0 : -1.0), q.p.y - 10.5);
if (dKnown() > 0.5 && q.az > 9.0 && q.up < 0.85) {
  vec3 n = dCount(d, 21.0, 2.5, 0.20, 0.0);
  float in1 = dIn(n.x, soft);
  c = mix(c, g * 1.55 + hue * 0.10, in1);
  c = c + (hue * 0.5 + vec3(0.5, 0.5, 0.5)) * dLine(abs(n.x), 0.10, soft) * 0.95 + hue * (exp(-max(n.x, 0.0) * 0.8) * 0.20 * (1.0 - in1));
} else if (dKnown() < 0.5) c = mix(c, g * 1.5, smoothstep(0.47, 0.50, dF(dQ(q, 0.022) + vec3(1.0, 2.0, 3.0))));
return c;`],
];
