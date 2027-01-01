"use strict";
module.exports = {
  id: "ocean", title: { de: "Tiefsee", en: "Deep Sea" }, text: { de: "Leuchtende Tiefe, Schuppen, Wellen und was dort unten jagt.", en: "Glowing depths, scales, waves and what hunts down there." }, colours: ["#27a5c9", "#06283f"],
  moves: [
    ["Abyssal Glow", `
vec3 s = dSmoke(q, t, 0.045, 1.0);
vec4 k = dHex(q.s + vec2(3.0 * s.x, 0.0), 4.2);
float cell = dP4(dWave(k.y - t * 2.0));
vec3 c = dRamp(s.y * 0.7, #010812, #04283c, #0a7080, #60f0d8);
float d = dVine(q, 0.050, 2.0);
c = c + #20ffd0 * (exp(-d * 1.1) * 0.55) + #d0fff4 * dLine(d, 0.10, soft) * 0.9;
c = c + #30e8ff * (exp(-length(k.zw) * 8.0) * cell * 1.1) * smoothstep(0.35, 0.6, s.x);
return dTrim(c, q, t, soft, #c8fff0, #10d0b0, 0.15, 0.85);`],
    ["Leviathan's Coil", `
vec4 f = dScale(q.s, 8.0, 6.0, 1.5708);
float run = dP4(dWave(q.p.x / 110.0 + f.y * 0.12 + t)), n = dN(dQ(q, 0.04) + dRound(t, 0.0, 0.4));
vec3 a = mix(#021a2e, #0a7a90, f.z * (0.4 + 0.8 * f.y)), b = mix(#0a0828, #4030a8, f.z);
vec3 c = mix(a, b, smoothstep(0.35, 0.65, n));
c = c * smoothstep(-0.05, 0.16, f.x) + #50ffe8 * (dP4(f.z) * 0.35 * smoothstep(0.0, 0.3, f.x));
c = c + #30f0ff * (exp(-f.x * 16.0) * (0.22 + 1.0 * run)) + #a0ffff * (run * f.z * 0.45);
c = mix(c, dSteel(0.4 + 0.5 * f.z), smoothstep(0.02, 0.05, f.x) * smoothstep(0.11, 0.07, f.x) * 0.55);
return dTrim(c, q, t, soft, #d0ffff, #10a8d0, 0.17, 0.75);`],
    ["Riptide", `
vec3 v = vec3(q.p.x * 0.028 + 0.0, q.s.y * 0.05, 1.0);
float w = dN(v + dRound(t, 0.0, 0.4)) * 2.2 + 0.5 * dN(v * 2.3 + dRound(t, 2.0, 0.3));
float a = q.s.y * 0.075 + w - q.s.x * 0.012, b = fract(a * 1.6 - t);
float crest = smoothstep(0.86, 0.99, b), foam = dF(dQ(q, 0.35) + vec3(8.0 * t, 0.0, 0.0));
vec3 c = dRamp(b, #021428, #06406e, #1288b8, #58d8e8);
c = c * (0.75 + 0.35 * dWave(a * 14.0 + w * 3.0));
c = mix(c, #f4ffff, dSat(crest * (0.4 + 1.2 * foam) + smoothstep(0.55, 0.75, foam) * smoothstep(0.62, 0.9, b) * 0.9));
c = c + #40e0f0 * (dCaustic(q, t, 0.07) * 0.30 * (1.0 - crest));
return dTrim(c, q, t, soft, #ffffff, #20b0e0, 0.16, 0.6);`],
    ["Kraken's Wake", `
vec3 s = dSmoke(q, t, 0.04, 1.0);
vec3 c = dRamp(s.y * 0.65, #03030c, #0c1838, #27488a, #90b8e8);
for (int i = 0; i < 3; i++) {
  float f = float(i);
  float x = q.s.x + 70.0 - f * 6.0, wide = (8.2 - 1.6 * f) * dSat(1.15 - x / 165.0);
  float mid = 12.0 + f * 20.0 + (9.0 - f) * sin(x * 0.055 + f * 2.1 + 6.2831853 * t) + 3.0 * sin(x * 0.12 + f - 6.2831853 * t);
  float d = (q.s.y - mid) / max(wide, 0.3);
  float in1 = 1.0 - smoothstep(0.97, 1.03, abs(d));
  float cup = fract(x / max(wide * 0.95, 0.8)) - 0.5, e = length(vec2(cup, (d + 0.55) * 1.35));
  vec3 skin = dRamp(dSat(0.62 - 0.55 * d) * (0.75 + 0.4 * dN(dQ(q, 0.4))), #1a0430, #6a1464, #d83a86, #ffc0d0);
  skin = mix(skin, #ffd8d0, smoothstep(0.34, 0.28, e)) * (1.0 - 0.75 * smoothstep(0.20, 0.13, e));
  c = c * (1.0 - 0.55 * smoothstep(1.7, 1.0, abs(d)));
  c = mix(c + #e040a0 * (exp(-max(abs(d) - 1.0, 0.0) * 5.0) * 0.4), skin, in1);
}
return dTrim(c, q, t, soft, #ffc8e0, #c03090, 0.16, 0.65);`],
    ["Moon Jelly", `
vec3 s = dSmoke(q, t, 0.05, 1.0);
vec3 c = dRamp(s.y * 0.6 + 0.12, #04041a, #14146a, #5a40d0, #c0a0ff);
c = c + #60a0ff * (dCaustic(q, t, 0.05) * 0.22);
for (int i = 0; i < 5; i++) {
  float f = float(i);
  vec2 o = vec2(58.0 - f * 27.0, 18.0 + 20.0 * dWave(f * 0.38) + 3.5 * sin(6.2831853 * (t + f * 0.23)));
  vec2 d = dTurn(q.s - o, 0.25 * sin(f * 3.0)) / (11.0 + 3.0 * dWave(f * 0.7));
  d.x = d.x * (1.0 + 0.10 * sin(6.2831853 * (2.0 * t + f * 0.3)));
  vec4 m = dPic(vec2(d.x, -d.y), 61.0);
  float in1 = smoothstep(0.0, 0.06, m.x);
  vec3 body = mix(#a040ff, #60e8ff, dSat(0.5 + d.y)) * (0.45 + 0.7 * m.y) + #ffffff * (m.z * 0.7);
  c = c + mix(#8040ff, #40c0ff, dWave(f * 0.3)) * (exp(m.x * 6.0) * step(m.x, 0.0) * step(-0.95, m.x) * 0.75);
  c = mix(c, body, in1 * 0.88);
}
c = c + #ffffff * (dStars(q.s, 4.0, t, 0.25, 3.0) * 0.6);
return dTrim(c, q, t, soft, #e8d8ff, #7050ff, 0.15, 0.8);`],
    ["Mako Strike", `
float d = dSlash(q, 26.0, 0.35, 5.0);
float grain = dN(vec3(q.s.x * 0.12, q.s.y * 1.6, 1.0));
vec3 back = dSteel(0.20 + 0.28 * dMirror(dQ(q, 0.028) + dRound(t, 0.0, 0.35), 1.2) + 0.12 * grain) * #7fa8c8;
float belly = q.p.y - 6.0 - 5.0 * dN(dQ(q, 0.05)) - 0.06 * q.p.x;
vec3 c = mix(mix(#b8c8d0, #f0f6f8, grain), back, smoothstep(-0.8, 0.8, belly));
c = c + #40d0ff * (dCaustic(q, t, 0.06) * 0.40 * smoothstep(-4.0, 10.0, belly));
float g = q.p.x - 26.0 + 0.55 * q.p.y, gill = abs(fract(g / 4.6) - 0.5) * 4.6;
float gi = step(-13.0, g) * step(g, 10.0) * step(2.0, q.p.y) * step(q.p.y, 20.0) * step(14.0, q.az);
c = mix(c, #ff2a3a, dLine(gill, 0.35, soft) * gi) + #ff2030 * (exp(-gill * 1.2) * gi * (0.25 + 0.4 * dWave(2.0 * t)));
c = dSeam(c, belly, soft, #20d0ff, #0890e0, 0.16);
return dTrim(c, q, t, soft, #d8f8ff, #18a0e0, 0.15, 0.55);`],
    ["Sunken Gold", `
vec4 k = dCells(q);
float ca = dCaustic(q, t, 0.055);
float n = dF(dQ(q, 0.11));
vec3 verd = mix(#04302e, #1a8a78, n) * (0.7 + 0.5 * k.w);
float gold = smoothstep(0.40, 0.60, dN(dQ(q, 0.045)) + 0.35 * (n - 0.5));
float m = dMirror(dQ(q, 0.05) + dRound(t, 0.0, 0.2), 1.3);
vec3 c = mix(verd, dGold(0.25 + 0.55 * m + 0.35 * ca) * (0.75 + 0.35 * smoothstep(0.0, 0.5, k.z)), gold);
c = c + #60ffe0 * (ca * 0.40 * (1.0 - 0.5 * gold)) + #fff0b0 * (dP4(ca) * gold * 0.4);
c = c * (0.7 + 0.3 * smoothstep(0.0, 0.7, k.x));
return dTrim(c, q, t, soft, #fff0b8, #e0a020, 0.18, 0.45);`],
    ["Anglerfish", `
vec3 h = dSeat(q, 12.0);
float n = dF(dQ(q, 0.14));
float lamp = exp(-h.z * 0.10) * (0.75 + 0.25 * sin(6.2831853 * 2.0 * t));
vec3 c = mix(#020406, #0c1a22, n) + #20a0a0 * (lamp * (0.25 + 0.9 * n));
float a = fxAngle(h.y, h.x) / 6.2831853, tooth = abs(fract(a * 18.0) - 0.5) * 2.0;
float jaw = h.z - 12.5 + 5.2 * tooth * dWave(floor(a * 18.0) * 0.37);
c = mix(c, mix(#c8e8d8, #ffffff, tooth) * (0.45 + 0.7 * lamp), smoothstep(0.2, -0.1, abs(jaw + 0.8) - 1.6) * step(h.z, 14.0) * step(7.0, h.z));
c = c + #a0fff0 * (exp(-dP2(h.z * 0.36)) * 1.6);
float spot = dStars(q.s, 5.0, t * 2.0, 0.4, 3.0);
c = c + #30f0e0 * (spot * 0.8);
return dTrim(c, q, t, soft, #b0fff0, #10b0a8, 0.13, 0.7);`],
    ["Coral Crown", `
float d = dVine(q, 0.034, 1.0), e = dVine(q, 0.070, 5.0);
float n = dN(dQ(q, 0.03) + dRound(t, 0.0, 0.3));
vec3 deep = mix(#03203a, #0a6a90, dF(dQ(q, 0.05) + dRound(t, 1.0, 0.3))) + #40e0ff * (dCaustic(q, t, 0.06) * 0.30);
vec3 k = mix(mix(#ff3f7a, #ff9a3a, smoothstep(0.3, 0.7, n)), #a050ff, smoothstep(0.6, 0.85, n));
float b1 = 1.0 - smoothstep(1.7, 2.1, d), b2 = (1.0 - smoothstep(0.7, 1.0, e));
float tip = dP4(dWave(d * 0.5 + q.p.x / 40.0));
vec3 c = mix(deep * (1.0 - 0.6 * smoothstep(4.0, 1.8, d)), k * (0.55 + 0.35 * (1.0 - e * 0.5)), b2 * 0.9);
c = mix(c, k * (0.65 + 0.55 * smoothstep(2.0, 0.2, d)) + #ffffff * (smoothstep(0.6, 0.0, d) * 0.30), b1);
c = c + #fff0ff * (dStars(q.s, 2.6, t, 0.25, 2.0) * 0.8);
return dTrim(c, q, t, soft, #ffe0ec, #ff4090, 0.17, 0.6);`],
    ["Tidal Pearl", `
vec3 m = dMarble(q, t, 0.026, soft);
float hue = dN(dQ(q, 0.030) + dRound(t, 0.0, 0.5)) + 0.35 * m.x + q.up * 0.15;
vec3 p = mix(#f0ecf4, dHue(hue * 1.4 + 0.45) * 0.5 + #808890, 0.45);
vec3 c = p * (0.62 + 0.45 * m.x) + #ffffff * (dP4(m.x) * 0.25);
c = mix(c, mix(#0a5a80, #40e0e0, m.x), smoothstep(0.50, 0.62, dN(dQ(q, 0.05) + vec3(2.0, 1.0, 0.0) + dRound(t, 2.0, 0.25))) * 0.88);
c = mix(c, dGold(0.65), m.y * 0.55) + #50e0ff * (m.z * 0.20);
return dTrim(c, q, t, soft, #fff4d8, #60c8e8, 0.18, 0.45);`],
  ],
  still: [
    ["Mother of Pearl", `
float n = dN(dQ(q, 0.034)) * 1.3 + dN(dQ(q, 0.08)) * 0.4;
vec3 c = mix(#e8e4ee, dHue(n * 1.6 + q.up * 0.2) * 0.45 + #90909c, 0.42) * (0.55 + 0.45 * dWave(n * 5.0));
vec4 k = dCells(q);
c = mix(c, #0a1a2c, dLine(k.x, 0.16, soft));
c = c + #ffffff * (dP8(dMirror(dQ(q, 0.05), 1.3)) * 0.30);
return dTrim(c, q, 0.1, soft, #ffe8b0, #60b0d0, 0.20, 0.25);`],
    ["Deep Lapis", `
float n = dF(dQ(q, 0.09)), v = dMarbled(q, 0.040, 2.0);
vec3 c = mix(#030a30, #1c48d0, n * (0.5 + 0.6 * dN(dQ(q, 0.03))));
c = mix(c, #e8ecff, v * 0.20);
c = mix(c, dGold(0.75), smoothstep(0.62, 0.8, v) * 0.9 + smoothstep(0.86, 0.93, dN(dQ(q, 0.8))) * 0.8);
return dTrim(c, q, 0.2, soft, #ffe8a0, #2050e0, 0.21, 0.35);`],
    ["Hammerhead", `
float g = dN(vec3(q.s.x * 0.12, q.s.y * 1.4, 1.0)), y = q.p.y - 8.0 - 3.0 * dN(dQ(q, 0.06)) - 0.05 * q.p.x;
vec3 c = mix(mix(#8fa2ac, #e8eef0, g), dSteel(0.10 + 0.22 * g + 0.22 * dMirror(dQ(q, 0.03), 1.1)) * #86a0b4, smoothstep(-0.6, 0.6, y));
float sc = dStrew(q.s, 9.0, 11.0, 11.0, 0.0, 0.0, 0.0, 1.0).z;
vec2 d = dTurn(q.s - vec2(4.0, 30.0), 0.5);
float cl = abs(fract(d.x / 5.2) - 0.5) * 5.2;
float w = 0.62 * dSat(1.0 - abs(d.y) / 13.0) * step(abs(d.x), 10.4);
c = mix(c, #7a0c14, dLine(cl, w * 0.9, soft) * step(0.02, w));
c = c + #ffffff * (exp(-abs(cl - w - 0.25) * 6.0) * step(0.02, w) * 0.25) + #000000 * sc;
return dTrim(c, q, 0.3, soft, #d0e8f0, #406880, 0.16, 0.25);`],
    ["Ukiyo", `
float w = dN(vec3(q.p.x * 0.026, q.s.y * 0.04, 1.0)) * 2.4, a = q.s.y * 0.070 + w - q.s.x * 0.010;
float b = fract(a * 1.25), foam = dN(dQ(q, 0.30));
vec3 c = mix(#0c2348, #2a5c98, smoothstep(0.0, 0.8, b));
c = mix(c, #8fc0d8, smoothstep(0.60, 0.66, dWave(a * 7.5)) * 0.65);
c = mix(c, #f4ecd8, smoothstep(0.80, 0.84, b + 0.22 * (foam - 0.5)));
c = mix(c, #0a1830, dLine(abs(b - 0.80 - 0.22 * (0.5 - foam)) * 11.0, 0.16, soft));
return dTrim(c, q, 0.1, soft, #ffe4a8, #c0803a, 0.20, 0.22);`],
    ["Coral Bone", `
vec4 k = dCells(q);
float h = smoothstep(0.15, 1.1, k.z), n = dF(dQ(q, 0.16));
vec3 c = mix(#fff0e6, #f07a68, h * 0.75) * (0.62 + 0.45 * n);
c = mix(c, #4a1018, smoothstep(0.75, 1.4, k.z) * 0.9);
float d = dSlash(q, 14.0, 0.5, 9.0);
c = mix(c, mix(#04283a, #0e7f94, dF(dQ(q, 0.06))), smoothstep(-0.1, 0.1, -d));
c = mix(c, dRose(0.75), dLine(abs(d), 0.45, soft));
return dTrim(c, q, 0.2, soft, #ffd8c8, #f07060, 0.19, 0.28);`],
    ["Ink Octopus", `
vec3 s = dSmoke(q, 0.3, 0.036, 0.0);
float ink = smoothstep(0.40, 0.56, s.x + 0.35 * (s.z - 0.4));
vec3 paper = mix(#d8cbb0, #f4ecd8, dN(dQ(q, 0.7))) * (0.88 + 0.12 * dN(dQ(q, 0.05)));
vec3 c = mix(paper, #0c0f18, ink * 0.96);
c = mix(c, #3a4458, ink * dP4(s.z) * 0.8);
vec4 a = dStrew(q.s, 24.0, 63.0, 63.0, 0.34, 0.0, 0.0, 4.0);
c = mix(c, mix(#8a1420, #ff6a50, a.x), max(a.z, 0.0));
return dTrim(c, q, 0.4, soft, #e8443a, #a01820, 0.18, 0.15);`],
    ["Mermaid Scale", `
vec4 f = dScale(q.s, 6.0, 4.6, 1.5708);
float x = q.p.x / 170.0 + f.y * 0.22 + q.up * 0.2;
vec3 c = mix(dRamp(dWave(x), #0a7a88, #20d0b0, #a0ffd0, #ffffff), dRamp(dWave(x + 0.4), #5020a0, #c050d0, #ff90c8, #ffe0f0), 0.5);
c = c * (0.28 + 0.85 * f.z) * smoothstep(-0.05, 0.18, f.x) + #ffffff * (dP8(dSat(1.0 - length(vec2(f.w * 2.0, f.z - 0.75)) * 1.5)) * 0.65);
return dTrim(c, q, 0.1, soft, #ffe8f8, #60c0d0, 0.19, 0.30);`],
    ["Submariner", `
vec2 g = q.s / vec2(15.0, 11.0), f = abs(fract(g) - vec2(0.5, 0.5));
float e = min((0.5 - f.x) * 15.0, (0.5 - f.y) * 11.0), id = dH1(floor(g)), n = dF(dQ(q, 0.10));
vec3 c = mix(#c89018, #ffd040, 0.4 + 0.5 * n) * (0.75 + 0.3 * id);
float rust = smoothstep(0.52, 0.70, n + 0.35 * exp(-e * 0.9) - 0.15 + 0.12 * dSat(1.0 - q.p.y / 20.0));
c = mix(c, mix(#3a140a, #a04818, dN(dQ(q, 0.4))), rust);
c = c * (0.50 + 0.5 * smoothstep(0.0, 0.30, e));
vec2 r = vec2(0.5, 0.5) - f;
float ri = length(vec2(r.x * 15.0 - 1.3, r.y * 11.0 - 1.3));
c = mix(c, #ffe8a0 * 0.8, smoothstep(0.55, 0.45, ri));
c = c * (1.0 - 0.6 * exp(-dP2((ri - 0.65) * 6.0)));
return dTrim(c, q, 0.2, soft, #20242c, #000000, 0.24, 0.0);`],
    ["Abalone", `
float n = dN(dQ(q, 0.030)) * 1.5 + dN(dQ(q, 0.09)) * 0.5, b = dWave(n * 6.0);
vec3 c = dRamp(b * 0.8 + 0.2 * dN(dQ(q, 0.2)), #0a1c48, #1880a0, #60e0b0, #f8c0e0) * (0.55 + 0.55 * dWave(n * 19.0));
c = c + #ffa0f0 * (dP8(dWave(n * 6.0 + 0.4)) * 0.40);
return dTrim(c, q, 0.3, soft, #f8f0ff, #40a0c0, 0.19, 0.30);`],
    ["Pearl Diver", `
vec4 k = dHex(q.s, 4.6);
float r = length(k.zw), in1 = smoothstep(0.40, 0.37, r);
vec3 p = mix(#58606e, #ffffff, dSat(1.0 - length(k.zw - vec2(-0.12, 0.14)) * 2.1)) * mix(#ffffff, dHue(k.y * 0.6 + q.p.x / 200.0) * 0.5 + #909090, 0.4) + #ffffff * exp(-dP2(length(k.zw - vec2(-0.13, 0.15)) * 14.0));
vec3 bed = mix(#02141e, #0a4050, dF(dQ(q, 0.06))) + dGold(0.5) * (exp(-k.x * 24.0) * 0.8);
float on = smoothstep(0.35, 0.65, dN(dQ(q, 0.035)) + 0.3 * (k.y - 0.5));
vec3 c = mix(bed, p, in1 * step(0.5, on));
return dTrim(c, q, 0.4, soft, #ffe8b0, #208898, 0.19, 0.25);`],
  ],
};
