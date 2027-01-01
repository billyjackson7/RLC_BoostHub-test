"use strict";
// season 4, fire and stone: the car fills with the player's boost
module.exports = [
  ["Coal", `
float B = fxBoost();
vec4 k = dCells(q);
float lev = mix(-14.0, 52.0, B) + (dN(dQ(q, 0.07) + dRound(t, 0.0, 0.3)) - 0.5) * 12.0, hot1 = smoothstep(7.0, -9.0, q.p.y - lev) * step(0.01, B);
float tilt = dSat(0.35 + 0.5 * (k.y - 0.5) + 0.8 * (dN(dQ(q, 0.45) + vec3(k.y * 9.0, k.w * 5.0, 1.0)) - 0.5) + 0.35 * q.up);
vec3 c = mix(vec3(0.010, 0.010, 0.011), vec3(0.20, 0.195, 0.19), dP2(tilt)) * smoothstep(0.0, 0.5, min(k.x, k.z * 1.5));
float br = 0.55 + 0.45 * dN(dQ(q, 0.12) + dRound(t, k.y * 6.0, 0.9));
c = c + dRamp((exp(-k.x * 1.1) * 0.75 + exp(-k.z * 2.6) * 0.40) * br * hot1, vec3(0.0, 0.0, 0.0), vec3(0.50, 0.05, 0.0), vec3(1.0, 0.36, 0.05), vec3(1.0, 0.86, 0.50));
c = c + vec3(0.34, 0.05, 0.0) * (hot1 * br * dP2(1.0 - tilt) * 0.9);
c = mix(c, vec3(0.42, 0.41, 0.40) * (0.6 + 0.5 * dN(dQ(q, 1.3))), smoothstep(0.58, 0.74, dF(dQ(q, 0.09))) * (1.0 - hot1) * 0.55);
return c;`],
  ["Ash Cloud", `
float B = fxBoost();
vec3 s = dSmoke(q, t, 0.032, -1.0), s2 = dSmoke(q, t, 0.065, -1.0);
float h = s.x * 0.65 + s2.x * 0.35;
vec3 c = mix(vec3(0.20, 0.205, 0.22), vec3(0.93, 0.925, 0.91), smoothstep(0.22, 0.70, h + 0.14 * q.up));
c = c * (0.80 + 0.28 * s2.z);
float in1 = smoothstep(0.50, 0.24, h) * smoothstep(0.02, 0.5, B);
float fl = dBolt(q, t, 0.05, soft, 3.0) * step(0.5, B) * 0.9;
c = mix(c, vec3(1.0, 0.40, 0.10) * (0.35 + 0.9 * s.z), in1 * (0.20 + 0.75 * B));
c = c + vec3(1.0, 0.72, 0.50) * fl;
return dMatt(c, q);`],
  ["Crucible", `
float B = fxBoost();
float br = dN(vec3(q.p.x * 0.05, q.s.y * 3.0, q.pid * 9.0));
vec3 c = mix(vec3(0.050, 0.052, 0.058), vec3(0.17, 0.172, 0.18), br) * (0.75 + 0.4 * dSat(q.up));
float seam = abs(fract((q.p.x + 62.0) / 27.0) - 0.5) * 27.0;
c = c * (1.0 - 0.7 * dLine(abs(seam - 13.0), 0.10, soft));
float x1 = mix(-62.0, 76.0, B), wob = 1.3 * sin(q.p.y * 0.45 + 6.2831853 * 2.0 * t);
float y = q.az > 9.0 && q.up < 0.72 ? q.p.y - 11.0 - 0.03 * q.p.x : 99.0, tube = abs(y) - 3.4;
if (tube < 1.6) {
  float in1 = dIn(tube, soft), lit = dIn(q.p.x - x1 - wob, soft);
  vec3 m = dMarble(q, t, 0.085, soft);
  vec3 gold = dRamp(0.35 + 0.55 * m.x + 0.4 * m.z, vec3(0.45, 0.12, 0.0), vec3(1.0, 0.50, 0.04), vec3(1.0, 0.82, 0.28), vec3(1.0, 1.0, 0.84));
  vec3 glass = mix(vec3(0.010, 0.010, 0.012), gold, lit);
  glass = glass + vec3(1.0, 1.0, 1.0) * (exp(-dP2((y - 1.9) * 1.7)) * 0.16);
  c = mix(c, dGold(0.45 + 0.4 * br), dIn(tube - 1.1, soft));
  c = mix(c, glass, in1);
  c = mix(c, vec3(0.05, 0.05, 0.05), in1 * dLine(abs(fract(q.p.x / 6.9) - 0.5) * 6.9, 0.06, soft) * step(1.4, y) * 0.8);
}
c = c + vec3(1.0, 0.55, 0.12) * (exp(-max(tube, 0.0) * 0.16) * 0.30 * dIn(q.p.x - x1, 30.0) * step(y, 90.0) * step(1.1, tube));
c = mix(c, dGold(0.6), dWorn(q, 0.5) * 0.7);
return c;`],
  ["Terraces", `
float B = fxBoost();
float h = dF(dQ(q, 0.028) + vec3(1.0, 4.0, 2.0)) * 1.1 + q.p.y * 0.006, n = h * 15.0, i = floor(n), f = n - i;
vec3 stone = mix(vec3(0.74, 0.72, 0.68), vec3(0.99, 0.985, 0.965), smoothstep(0.0, 0.9, f));
stone = stone * (0.90 + 0.12 * dN(dQ(q, 1.1)));
float rim = smoothstep(0.90, 0.985, f);
float full = smoothstep(i * 0.068 - 0.10, i * 0.068, B * 1.15 - 0.10);
float ca = dCaustic(q, t, 0.13);
vec3 water = mix(vec3(0.02, 0.40, 0.47), vec3(0.36, 0.90, 0.86), smoothstep(0.10, 0.80, f)) + vec3(0.75, 1.0, 0.95) * (ca * 0.30);
vec3 c = mix(stone, water, full * smoothstep(0.10, 0.20, f) * (1.0 - rim));
c = c * (0.62 + 0.38 * smoothstep(0.0, 0.16, f));
c = mix(c, vec3(1.0, 1.0, 1.0), rim * 0.65);
return dMatt(c, q);`],
  ["Blue Flame", `
float B = fxBoost();
float back = (q.p.x + 62.0) / 138.0;
vec3 v = vec3(q.p.x * 0.032 - 8.0 * t, q.p.y * 0.085, q.p.z * 0.05);
float w = dN(v * 1.1 + vec3(1.0, 2.0, 0.0)), a = dF(v + vec3(0.0, w * 0.9, w)), b = dRidge(v * 1.7 + vec3(-8.0 * t, w * 1.4, 3.0));
float reach = B * 1.25, f = reach - back + (a - 0.5) * 0.85;
vec3 c = vec3(0.008, 0.010, 0.020) + vec3(0.05, 0.065, 0.10) * dP2(dMirror(dQ(q, 0.022), 0.6));
float body = smoothstep(0.0, 0.22, f), core = smoothstep(0.25, 0.75, f);
c = mix(c, vec3(0.005, 0.10, 0.55) + vec3(0.0, 0.34, 0.65) * b, body);
c = mix(c, vec3(0.10, 0.62, 1.0), body * smoothstep(0.45, 0.72, a) * 0.85);
c = mix(c, vec3(0.86, 0.98, 1.0), core * smoothstep(0.52, 0.80, a * 0.7 + b * 0.5));
c = c + vec3(0.05, 0.45, 1.0) * (exp(-abs(f) * 22.0) * 0.75);
c = c + vec3(1.0, 0.45, 0.12) * (exp(-dP2((f + 0.035) * 30.0)) * 0.40 * b);
return c;`],
  ["Geode", `
float B = fxBoost();
float h = dF(dQ(q, 0.020) + vec3(2.0, 1.0, 5.0)) + 0.055 * (dN(dQ(q, 0.14)) - 0.5), n = (h - 0.47) * 15.0;
vec3 rock = mix(vec3(0.15, 0.125, 0.12), vec3(0.40, 0.35, 0.32), dF(dQ(q, 0.33)));
float band = fract(n * 1.3), id = dH1(vec2(floor(n * 1.3), 3.0));
vec3 ag = mix(vec3(0.20, 0.06, 0.34), vec3(0.93, 0.84, 0.97), id) * (0.84 + 0.20 * dWave(n * 5.0));
vec3 c = mix(rock, vec3(0.93, 0.90, 0.88), smoothstep(-0.15, 0.0, n));
c = mix(c, ag, smoothstep(0.05, 0.20, n));
dC k = dFacet(q, t, vec3(0.10, 0.015, 0.22), vec3(0.44, 0.10, 0.80), vec3(0.85, 0.52, 1.0), vec3(1.0, 0.88, 1.0));
vec4 z = dCells(q);
float peak = dSat(0.30 + 0.85 * (z.w - 0.3) + 0.5 * dN(dQ(q, 0.5) + vec3(z.w * 8.0, 0.0, 0.0)));
vec3 cry = k.col * 0.35 + mix(vec3(0.14, 0.02, 0.32), vec3(0.80, 0.50, 1.0), dP2(peak)) * smoothstep(0.0, 0.35, z.z) + vec3(1.0, 0.92, 1.0) * dP8(peak) * 0.7;
float lit = smoothstep(z.w - 0.12, z.w + 0.05, B * 1.1);
cry = cry * (0.55 + 0.35 * lit) + vec3(0.72, 0.28, 1.0) * (lit * (0.16 + 0.42 * dP4(dWave(z.w - 2.0 * t))));
c = mix(c, cry, smoothstep(1.35, 1.55, n));
c = mix(c, vec3(1.0, 0.95, 1.0), exp(-dP2((n - 1.42) * 7.0)) * 0.7);
return c;`],
  ["Eruption", `
float B = fxBoost();
float x = q.s.x + 6.0, y = q.s.y, ax = abs(x);
vec3 c = mix(vec3(0.62, 0.10, 0.07), vec3(0.06, 0.012, 0.035), dSat((y - 4.0) / 42.0));
vec3 pl = dSmoke(q, t, 0.045, -0.4);
float top = 25.0, plume = smoothstep(16.0 + 0.5 * max(y - top, 0.0), 2.0, ax + (pl.x - 0.5) * 22.0) * smoothstep(top - 2.0, top + 4.0, y);
c = mix(c, mix(vec3(0.09, 0.05, 0.06), vec3(0.95, 0.30, 0.10), dP2(pl.y) * smoothstep(60.0, 30.0, y)), plume);
vec2 bt = vec2(x, y - top); float jet = (8.0 + 26.0 * B) * (0.6 + 0.4 * dN(vec3(x * 0.5, t * 8.0, 1.0)));
c = c + vec3(1.0, 0.42, 0.08) * (smoothstep(jet, 0.0, bt.y) * step(0.0, bt.y) * exp(-dP2(x / (1.6 + 0.16 * max(bt.y, 0.0)))) * 1.3 * step(0.03, B));
c = c + vec3(1.0, 0.62, 0.2) * dStars(vec2(x * (1.0 + 0.02 * bt.y), y + 60.0 * t), 4.5, t, 0.20 * B + 0.03, 6.0) * smoothstep(40.0, 10.0, ax);
float cone = y - (top - ax * 0.55 - 5.0 * (dN(vec3(x * 0.07, 2.0, 1.0)) - 0.5)), in1 = dIn(cone, soft) * step(6.0, ax + (top - y) * 3.0);
vec3 rock = mix(vec3(0.030, 0.018, 0.024), vec3(0.17, 0.075, 0.08), dRidge(vec3(x * 0.05, y * 0.10, 1.0)) * (x > 0.0 ? 1.0 : 0.45));
c = mix(c, rock, in1);
float down = (top - y) / 30.0, run = 1.15 * B;
for (int k = 0; k < 4; k++) {
  float fk = float(k), cx = (fk - 1.5) * (2.0 + down * 15.0) + 4.5 * (dN(vec3(y * 0.07, fk * 2.3, 2.0)) - 0.5) * 2.0;
  float wd = 1.0 + 1.3 * dN(vec3(y * 0.16, fk, 5.0)), dd = abs(x - cx) - wd, on = in1 * smoothstep(run + 0.03, run - 0.03, down * (0.8 + 0.3 * dH1(vec2(fk, 1.0))));
  float flow = dN(vec3(x * 0.4, y * 0.16 + 8.0 * t, fk));
  c = c + vec3(1.0, 0.16, 0.02) * (exp(-max(dd, 0.0) * 0.55) * 0.55 * on);
  c = mix(c, mix(vec3(1.0, 0.24, 0.02), vec3(1.0, 0.88, 0.42), flow), dIn(dd, soft) * on);
}
return c;`],
  ["Inner Core", `
float B = fxBoost();
float m = dMirror(dQ(q, 0.020) + dRound(t, 0.0, 0.4), 0.9);
vec3 c = vec3(0.004, 0.004, 0.006) + vec3(0.42, 0.44, 0.50) * dP4(m) + vec3(0.06, 0.06, 0.07) * m;
float cut = min(dVine(q, 0.030, 2.0), dVine(q, 0.046, 6.0) * 1.3), heat1 = smoothstep(0.0, 1.0, B);
float flow = 0.5 + 0.5 * dN(vec3(q.p.x * 0.06 - 8.0 * t, q.p.y * 0.08, 2.0)), wide = 0.10 + 1.5 * heat1 * flow;
vec3 hue = dHue(q.p.x / 105.0 + q.p.y / 90.0 - 2.0 * t);
c = c + hue * (exp(-max(cut - wide, 0.0) * 0.50) * (0.15 + 0.95 * heat1));
c = mix(c, mix(hue, vec3(1.0, 1.0, 1.0), 0.72), (1.0 - smoothstep(wide - 0.12, wide + 0.12 + 0.08 * soft, cut)) * (0.30 + 0.70 * heat1));
c = c + vec3(1.0, 1.0, 1.0) * (dStars(q.s + vec2(70.0 * t, 0.0), 5.0, t, 0.22 * heat1, 3.0) * 1.2);
return c;`],
];
