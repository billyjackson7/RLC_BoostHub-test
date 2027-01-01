"use strict";
module.exports = {
  id: "desert", title: { de: "Wüste", en: "Desert" }, text: { de: "Gold, Sandsturm und Gräber, in denen noch Licht brennt.", en: "Gold, sandstorms and tombs with a light still burning." }, colours: ["#e8b25a", "#3a2417"],
  moves: [
    ["Pharaoh's Curse", `
vec3 h = dSeat(q, 13.0);
float st = abs(fract(q.s.y / 7.4) - 0.5) * 7.4 - 1.55;
float m = dMirror(dQ(q, 0.03) + dRound(t, 0.0, 0.3), 1.2);
vec3 gold = dGold(0.22 + 0.55 * m + 0.30 * dRun(q, t, 1.0)) * (0.80 + 0.2 * dWave(q.s.x / 1.6));
vec3 lapis = mix(#04082a, #1838a8, dF(dQ(q, 0.16))) + #ffe090 * (smoothstep(0.80, 0.9, dN(dQ(q, 0.9))) * 0.6);
vec3 c = mix(gold, lapis, smoothstep(-0.05, 0.12, st)) ;
c = c * (0.55 + 0.45 * smoothstep(0.0, 0.35, abs(st)));
c = mix(c, #04061a, smoothstep(14.0, 12.5, h.z));
c = mix(c, gold, dLine(abs(h.z - 13.6), 0.55, soft));
vec4 k = dPic(h.xy * 1.12, 22.0);
c = c + #20e0ff * (exp(-max(-k.x, 0.0) * 8.0) * step(-0.95, k.x) * (0.30 + 0.45 * dWave(2.0 * t))) + #d8ffff * smoothstep(0.0, 0.05, k.x);
return dTrim(c, q, t, soft, #fff0b0, #e8a020, 0.20, 0.45);`],
    ["Sandstorm Djinn", `
vec3 a = dSmoke(q, t, 0.045, 2.0), b = dSmoke(q, t, 0.11, 3.0);
float n = a.x * 0.62 + b.x * 0.42;
vec3 c = dRamp(smoothstep(0.28, 0.82, n), #1c0c06, #6a3414, #d08a3a, #ffeab0);
float in1 = dP4(a.z);
c = mix(c, dRamp(in1 + 0.1, #04142a, #0860a0, #20d0e8, #ffffff), smoothstep(0.35, 0.75, in1) * 0.92);
c = c + #30d8ff * (in1 * 0.45);
c = c + #ffe0a0 * (dStars(q.s + vec2(120.0 * t, 0.0), 2.6, t, 0.3, 2.0) * 0.8);
return dTrim(c, q, t, soft, #fff0c0, #20b8e0, 0.16, 0.65);`],
    ["Scarab Shell", `
vec4 f = dScale(q.s, 9.5, 8.0, 1.5708);
float hue = f.z * 0.45 + f.y * 0.25 + q.p.x / 260.0 + dN(dQ(q, 0.03) + dRound(t, 0.0, 0.5)) * 0.5;
vec3 iri = mix(dRamp(dWave(hue), #052a30, #0a8a70, #60e060, #f0ff90), dRamp(dWave(hue + 0.3), #1a0840, #5020c0, #2090f0, #80ffe0), 0.45);
vec3 c = iri * (0.35 + 0.95 * f.z) * smoothstep(-0.05, 0.16, f.x);
c = c + #ffffff * (dP8(dSat(1.0 - length(vec2(f.w * 2.2, f.z - 0.72)) * 1.6)) * 0.65);
c = mix(c, dGold(0.35 + 0.5 * f.z + 0.3 * dRun(q, t, 1.0)), smoothstep(0.14, 0.09, f.x));
c = c * (0.6 + 0.4 * smoothstep(0.0, 0.03, abs(f.x - 0.115)));
return dTrim(c, q, t, soft, #fff0b0, #e0a020, 0.18, 0.45);`],
    ["Mirage", `
vec3 v = vec3(q.p.x * 0.024, q.s.y * 0.045 + 0.35 * sin(q.p.x * 0.10 + 6.2831853 * t), 1.0) + dRound(t, 0.0, 0.25);
float n = dN(v) * 0.75 + dN(v * 2.1 + vec3(1.0, 2.0, 0.0)) * 0.3;
float a = q.s.y * 0.020 + n * 1.15;
vec3 c = dRamp(fract(a * 1.5 - t) * 0.999, #ff6a3a, #ffd080, #40d0d8, #1c4aa0);
c = mix(c, #ff6a3a, smoothstep(0.90, 1.0, fract(a * 1.5 - t)));
c = c * (0.75 + 0.35 * dWave(a * 16.0)) + #ffffff * (dP8(dWave(a * 8.0 - t * 2.0)) * 0.30);
return dTrim(c, q, t, soft, #fff8e0, #ff9050, 0.17, 0.5);`],
    ["Tomb Light", `
vec2 g = q.s / vec2(8.4, 8.4), i = floor(g), f = g - i - vec2(0.5, 0.5);
float r = dH1(i), e = 0.5 - max(abs(f.x), abs(f.y));
float stone = dF(dQ(q, 0.22)) * 0.6 + 0.4 * dN(dQ(q, 0.8));
vec3 c = mix(#1c1008, #8a6238, stone) * (0.65 + 0.5 * r) * (0.55 + 0.6 * smoothstep(0.02, 0.10, e)) + #ffdca0 * (smoothstep(0.10, 0.04, abs(e - 0.07)) * step(0.0, f.y) * 0.12);
float lit = dP4(dWave(q.p.x / 110.0 + 0.12 * r - 2.0 * t));
vec4 m = dPic(vec2(f.x, -f.y) * 2.35, 32.0 + floor(r * 5.99));
float in1 = smoothstep(-0.02, 0.05, m.x) * step(0.22, r);
c = mix(c, mix(#140803, #40ffe0, 0.25 + 0.75 * lit), in1) + #20e8d0 * (exp(-max(-m.x, 0.0) * 7.0) * step(-0.95, m.x) * step(0.22, r) * (0.10 + 0.65 * lit));
return dTrim(c, q, t, soft, #ffe8b0, #30d8c0, 0.18, 0.55);`],
    ["Viper Strike", `
vec4 f = dHex(vec2(q.s.x, q.s.y * 0.72), 3.0);
float pat = abs(fract(q.s.x / 34.0) - 0.5) * 2.0 + abs(q.s.y - 46.0) / 26.0;
float dia = smoothstep(0.92, 0.86, pat) , ring = smoothstep(0.14, 0.08, abs(pat - 0.92));
float run = dP4(dWave(q.p.x / 100.0 - t + 0.05 * f.y));
vec3 c = mix(#b87a30, #3a1a0a, dia) * (0.55 + 0.6 * f.y);
c = mix(c, #ffe4a0, ring * 0.9);
c = c * (0.35 + 0.85 * smoothstep(0.0, 0.30, f.x)) + #fff0c0 * (dP4(dSat(0.62 + f.w * 1.2)) * 0.35 * smoothstep(0.1, 0.3, f.x));
c = c + #a0ff20 * (exp(-f.x * 15.0) * run * 1.0);
return dTrim(c, q, t, soft, #fff4c0, #90e020, 0.17, 0.6);`],
    ["Sunstone", `
dC k = dFacet(q, t, #1c0803, #b04808, #ffb830, #fff8d0);
float n = dF(dQ(q, 0.10) + dRound(t, 0.0, 0.2));
vec3 c = k.col * (0.75 + 0.4 * n) + #ff7a10 * (dP4(n) * 0.6);
c = mix(c, dGold(0.45 + 0.55 * dP4(dWave(k.id - t))), dLine(k.rim, 0.13, soft));
return dTrim(c, q, t, soft, #fff4c0, #ff9010, 0.18, 0.55);`],
    ["Oasis Night", `
vec3 h = dSeat(q, 8.0);
float w = dN(vec3(q.p.x * 0.03, 1.0, q.p.z * 0.03)) * 12.0;
float dune = q.s.y - 26.0 - w + 5.0 * sin(q.p.x * 0.06), d2 = q.s.y - 14.0 - w * 0.8 - 5.0 * sin(q.p.x * 0.045 + 2.0);
vec3 c = dRamp(dSat((q.s.y - 20.0) / 40.0), #c05a90, #5a2a90, #1c1450, #080618) + #ffffff * (dStars(q.s, 2.7, t, 0.4, 2.0) * smoothstep(0.0, 14.0, dune));
c = mix(c, #fff4d8, smoothstep(7.4, 7.1, h.z)) + #ffc890 * (exp(-max(h.z - 7.2, 0.0) * 0.30) * 0.30);
float rip = dWave(q.s.y * 0.42 + 2.2 * dN(dQ(q, 0.09)));
c = mix(c, mix(#2a1030, #a0486a, rip * 0.6 + 0.4 * smoothstep(-9.0, 0.0, dune)), smoothstep(0.15, -0.15, dune));
c = c + #ffb0a0 * (exp(-abs(dune) * 1.6) * 0.5);
float ca = dCaustic(q, t, 0.075);
c = mix(c, #041a30 + #30e0e0 * (0.20 + ca * 1.0), smoothstep(0.15, -0.15, d2)) + #a0fff0 * (exp(-abs(d2) * 2.0) * 0.45);
return dTrim(c, q, t, soft, #ffe8d0, #d070b0, 0.16, 0.55);`],
    ["Blood Moon Dunes", `
float w = q.s.y * 0.15 + 3.0 * dN(vec3(q.p.x * 0.026, q.s.y * 0.02, 1.0) + dRound(t, 0.0, 0.22)) + 0.8 * dN(dQ(q, 0.08));
float f = fract(w * 0.85 - t), lit = smoothstep(0.0, 0.70, f) * smoothstep(1.0, 0.92, f);
float grain = dN(dQ(q, 1.6));
vec3 c = dRamp(lit * 0.92 + 0.08 * grain, #0c0206, #45080e, #b82a1c, #ff9a60);
c = c + #ff3a20 * (exp(-abs(f - 0.94) * 24.0) * 0.55);
vec3 h = dSeat(q, 9.0);
vec3 moon = mix(#d01c18, #ff8a60, dF(vec3(h.xy * 1.6, 3.0)));
c = mix(c, moon * (0.75 + 0.35 * dSat(0.5 - 0.6 * h.x)), smoothstep(9.0, 8.7, h.z)) + #ff2a18 * (exp(-abs(h.z - 8.9) * 0.5) * 0.5 * step(8.8, h.z));
return dTrim(c, q, t, soft, #ffd8b0, #ff3018, 0.17, 0.6);`],
    ["Gilded Serpent", `
vec4 f = dScale(q.s, 5.0, 4.0, 1.5708);
float body = sin(q.s.x * 0.075 - 6.2831853 * t) * 9.0 + 32.0, d = abs(q.s.y - body) - 11.0;
float run = dRun(q, t, 1.0), sc = f.z * smoothstep(0.0, 0.2, f.x);
vec3 gold = dGold(0.10 + 0.62 * sc + 0.25 * f.y + 0.25 * run);
gold = mix(gold, #c01828 * (0.4 + 0.9 * sc), step(0.72, f.y));
vec3 back = mix(#06080e, #14202c, dF(dQ(q, 0.08))) * (0.7 + 0.5 * dCarbon(q.s, 1.8));
vec3 c = mix(back, gold * (0.45 + 0.65 * dSat(-d / 7.0)), smoothstep(0.1, -0.1, d));
c = c * (1.0 - 0.6 * smoothstep(5.0, 0.0, d) * step(0.0, d)) + #ffb030 * (exp(-abs(d) * 1.1) * 0.40);
c = mix(c, #fff0b0, dLine(abs(d), 0.16, soft));
return dTrim(c, q, t, soft, #fff0b0, #e0a020, 0.17, 0.5);`],
  ],
  still: [
    ["Tiger's Eye", `
float n = dN(vec3(q.s.x * 0.03, q.s.y * 0.08, 1.0)) * 2.0 + q.s.y * 0.06, f = dN(vec3(q.s.x * 0.5, q.s.y * 0.05, 1.0));
vec3 c = dRamp(dWave(n * 1.6) * 0.8 + 0.2 * f, #1c0a02, #7a3c08, #e8a030, #fff0b0);
c = c * (0.72 + 0.4 * f) + #ffe8a0 * (dP8(dWave(n * 1.6 + 0.1)) * 0.4);
return dTrim(c, q, 0.1, soft, #fff0b8, #d08818, 0.20, 0.30);`],
    ["Royal Sarcophagus", `
float st = abs(fract((q.s.x + 0.25 * q.s.y) / 12.0) - 0.5) * 12.0, m = dMirror(dQ(q, 0.032), 1.2);
vec3 c = mix(mix(#06206a, #2060e0, dF(dQ(q, 0.14))), mix(#0a5a50, #30c0a0, dF(dQ(q, 0.14))), step(0.5, fract(floor((q.s.x + 0.25 * q.s.y) / 12.0) * 0.5) * 2.0));
c = mix(c, #b02818, step(st, 1.6));
c = mix(c, dGold(0.25 + 0.7 * m), dLine(abs(st - 1.6), 0.35, soft));
c = mix(c, dGold(0.25 + 0.7 * m), dLine(abs(st - 6.0), 0.9, soft));
vec4 a = dStrew(q.s, 22.0, 21.0, 22.0, 0.22, 0.0, 0.0, 4.0);
c = mix(c * (1.0 + min(a.z, 0.0) * 0.8), dGold(0.1 + 0.85 * a.x), max(a.z, 0.0));
return dTrim(c, q, 0.2, soft, #fff0b0, #c08020, 0.22, 0.25);`],
    ["Dune Leather", `
float g = dCells(q).z, n = dN(dQ(q, 0.7));
vec3 c = mix(#5a3418, #c88a50, 0.45 + 0.35 * dN(dQ(q, 0.03)) + 0.2 * n) * (0.68 + 0.32 * smoothstep(0.0, 0.35, g));
float s1 = abs(q.e - 1.1), dash = step(fract((q.s.x + q.s.y) / 1.7), 0.62);
c = c * (1.0 - 0.4 * exp(-s1 * 3.0));
c = mix(c, #fff0d0, dLine(s1, 0.09, soft) * dash);
float d = dSlash(q, 24.0, 0.4, 0.0);
c = mix(c, #181412 + #3a302a * (0.5 * n + 0.3 * smoothstep(0.0, 0.35, g)), smoothstep(-0.1, 0.1, -d));
c = mix(c, dGold(0.6), dLine(abs(d), 0.30, soft));
return dTrim(c, q, 0.4, soft, #e8c088, #704020, 0.16, 0.08);`],
    ["Turquoise Vein", `
vec4 k = dCells(q);
float n = dF(dQ(q, 0.10));
vec3 c = mix(#0c7a80, #60e8dc, n) * (0.75 + 0.4 * k.y);
float v = max(dMarbled(q, 0.05, 2.0), smoothstep(0.5, 0.1, k.x) * 0.8);
c = mix(c, mix(#2a160c, #6a4020, n), dSat(v * 1.4));
c = mix(c, dRose(0.7), smoothstep(0.80, 0.95, v));
return dTrim(c, q, 0.3, soft, #ffd8b0, #20a0a0, 0.21, 0.22);`],
    ["Mesa Strata", `
float y = q.s.y + 7.0 * dN(vec3(q.p.x * 0.03, 1.0, q.p.z * 0.03)) + 2.0 * dN(dQ(q, 0.14));
float i = floor(y / 3.3), f = fract(y / 3.3), r = dH1(vec2(i, 3.0));
vec3 c = dRamp(r, #6a2214, #c05a2c, #f0a860, #fff0d0) * (0.62 + 0.45 * smoothstep(0.0, 0.55, f)) * (0.85 + 0.25 * dN(vec3(q.p.x * 0.3, y * 0.8, 1.0)));
c = mix(c, #30d0d8, step(0.92, r));
return dTrim(c, q, 0.1, soft, #ffe0b0, #c06030, 0.19, 0.22);`],
    ["Sidewinder Skin", `
vec4 f = dHex(vec2(q.s.x, q.s.y * 0.75), 2.3);
float z = sin(q.s.x * 0.16 + 1.4 * sin(q.s.y * 0.08)) * 8.0 + 30.0, d = abs(q.s.y - z);
vec3 c = mix(#e8c890, #a87840, dSat(d / 24.0));
c = mix(c, #4a2412, smoothstep(5.6, 5.0, d));
c = mix(c, #f8e8c0, smoothstep(1.6, 1.2, abs(d - 6.4)));
c = c * (0.40 + 0.8 * smoothstep(0.0, 0.28, f.x)) * (0.75 + 0.35 * f.y);
c = c + #ffffff * (dP8(dSat(0.75 + f.w)) * 0.18);
return dTrim(c, q, 0.2, soft, #ffe8b8, #a06828, 0.19, 0.20);`],
    ["Sand Glass", `
float n = dN(dQ(q, 0.05)), m = dMirror(dQ(q, 0.028), 1.5);
vec3 c = dRamp(m * 0.7 + 0.25 * n, #3a1c10, #b87838, #f8d898, #ffffff);
vec4 k = dFacet(q, 0.6, #000000, #000000, #000000, #000000).rim > 0.14 ? vec4(0.0, 0.0, 0.0, 0.0) : vec4(1.0, 1.0, 1.0, 1.0);
c = mix(c, #ffffff, k.x * 0.8);
c = c * (0.7 + 0.35 * fxPoint1(q.uv).a);
return dTrim(c, q, 0.3, soft, #fffff0, #e0a050, 0.20, 0.25);`],
    ["Bazaar Silk", `
float w = q.s.x * 0.10 + 2.0 * dN(dQ(q, 0.045)), v = q.s.y * 0.10 + 1.5 * dN(dQ(q, 0.045) + vec3(3.0, 1.0, 2.0));
vec2 g = vec2(w, v) * 0.95, i = floor(g), f = g - i - vec2(0.5, 0.5);
float r = length(f), a = fxAngle(f.y, f.x), p = 0.30 + 0.09 * cos(a * 8.0);
vec3 c = mix(#5a0c30, #a01848, dWave(q.s.x * 0.05 + q.s.y * 0.07));
c = mix(c, dGold(0.55), smoothstep(0.03, 0.0, r - p));
c = mix(c, #0c6a78, smoothstep(0.03, 0.0, r - p * 0.78));
c = mix(c, #f0a030, smoothstep(0.03, 0.0, r - p * 0.45));
float dd = max(abs(f.x), abs(f.y));
c = mix(c, dGold(0.6), smoothstep(0.455, 0.475, dd));
c = c * (0.70 + 0.35 * dWave(dN(dQ(q, 0.05)) * 5.0));
return dTrim(c, q, 0.1, soft, #ffe0a0, #b03060, 0.21, 0.22);`],
    ["Black Obelisk", `
vec2 g = q.s / vec2(6.4, 6.4), i = floor(g), f = g - i - vec2(0.5, 0.5);
float r = dH1(i);
vec3 c = mix(#0c0c10, #2c2c34, dF(dQ(q, 0.3))) + #ffffff * (dP8(dMirror(dQ(q, 0.03), 1.1)) * 0.18);
vec4 m = dPic(vec2(f.x, -f.y) * 2.3, 32.0 + floor(r * 5.99));
c = c * (1.0 - 0.6 * exp(-abs(m.x) * 9.0));
c = mix(c, dGold(0.30 + 0.6 * dMirror(dQ(q, 0.05), 1.0)), smoothstep(0.0, 0.05, m.x));
c = mix(c, dGold(0.45), smoothstep(0.475, 0.485, abs(f.x)));
return dTrim(c, q, 0.2, soft, #ffe8a8, #a07020, 0.21, 0.25);`],
    ["Desert Rose", `
vec4 f = dScale(q.s, 9.0, 7.5, 0.9), k = dCells(q);
vec3 c = dRose(0.18 + 0.70 * f.z + 0.12 * k.w) * (0.45 + 0.7 * smoothstep(0.0, 0.3, f.x));
c = c + #ffffff * (exp(-abs(f.x - 0.05) * 30.0) * 0.25);
c = mix(c, #3a1220, smoothstep(0.03, 0.0, f.x));
return dTrim(c, q, 0.4, soft, #ffe8d8, #d07060, 0.20, 0.25);`],
  ],
};
