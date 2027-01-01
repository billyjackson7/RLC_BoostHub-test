"use strict";
module.exports = {
  id: "nature", title: { de: "Natur", en: "Nature" }, text: { de: "Wald, Blüten, Gift und alles, was darin leuchtet.", en: "Forest, blossom, poison and all that glows in it." }, colours: ["#6fbf5a", "#183522"],
  moves: [
    ["Hanabira", `
vec3 h = dSeat(q, 10.0);
vec3 c = mix(#12040e, #3a1024, dF(dQ(q, 0.05) + dRound(t, 0.0, 0.2)));
c = mix(c, #f6e4b0, smoothstep(9.4, 9.0, h.z)) + #ffb870 * (exp(-max(h.z - 9.0, 0.0) * 0.28) * 0.28);
float th = dSat(0.62 - (q.p.x + 10.0) / 120.0 + 0.7 * (dN(dQ(q, 0.045)) - 0.5));
vec4 a = dStrew(q.s, 10.0, 0.0, 0.0, th, t, 0.12, 3.0);
c = c * (1.0 + min(a.z, 0.0) * 0.6);
c = mix(c, dRamp(a.x, #5a0f2c, #d85a86, #f6a8c4, #fff0f4) * (0.75 + 0.3 * a.w), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(4.0, 7.0), 13.0, 0.0, 0.0, th * 0.95, t, 0.10, 8.0);
c = c * (1.0 + min(b.z, 0.0) * 0.7);
c = mix(c, dRamp(b.x, #6a1230, #e86a92, #ffc0d4, #ffffff), max(b.z, 0.0));
vec4 p = dStrew(q.s + vec2(26.0 * 5.0 * t, 0.0), 6.5, 1.0, 1.0, 0.16, t, 1.6, 4.0);
c = mix(c, #ffc4d6 * 1.0, max(p.z, 0.0) * 0.95) + #ffe0a0 * (dStars(q.s, 4.0, t, 0.2, 2.0) * 0.8);
return dTrim(c, q, t, soft, #ffe0a0, #e88a40, 0.18, 0.4);`],
    ["Venom Bloom", `
vec3 s = dSmoke(q, t, 0.045, 1.0);
float d = dVine(q, 0.042, 3.0);
vec3 c = dRamp(s.y * 0.55, #050a06, #0c2a14, #2a6a20, #a8e040);
c = c + #90ff20 * (exp(-d * 0.9) * 0.45) + #e8ffb0 * (dLine(d, 0.14, soft) * (0.5 + 0.6 * dP4(dWave(q.p.x / 70.0 - 2.0 * t))));
vec4 a = dStrew(q.s, 13.5, 6.0, 6.0, 0.36, t, 0.10, 5.0);
float beat = 0.5 + 0.5 * sin(6.2831853 * (2.0 * t + a.w));
c = c * (1.0 + min(a.z, 0.0) * 0.75) + #a0ff30 * (max(-a.z, 0.0) * 0.30 * (0.6 + 0.6 * beat));
c = mix(c, dRamp(a.x * (0.80 + 0.25 * beat), #14061e, #6a14a0, #c050f0, #f4d8ff), max(a.z, 0.0));
c = c + #d8ff60 * dStars(q.s + vec2(0.0, -24.0 * t), 4.0, t, 0.25, 6.0);
return dTrim(c, q, t, soft, #e0ffa0, #70e010, 0.16, 0.8);`],
    ["Emerald Canopy", `
float th = 0.80;
float dap = dCaustic(q, t, 0.045);
vec3 c = #03140c;
vec4 a = dStrew(q.s, 11.0, 4.0, 5.0, 0.9, t, 0.05, 2.0);
c = mix(c, mix(#06281a, #14603a, a.x), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(5.0, 3.0), 13.0, 4.0, 5.0, 0.72, t, 0.07, 6.0);
c = c * (1.0 + min(b.z, 0.0) * 0.8);
c = mix(c, mix(#0c4226, #38a052, b.x) * (0.75 + 0.4 * b.w), max(b.z, 0.0));
vec4 e = dStrew(q.s + vec2(2.0, 8.0), 15.0, 2.0, 4.0, 0.42, t, 0.10, 9.0);
c = c * (1.0 + min(e.z, 0.0) * 0.8);
c = mix(c, mix(#1f7a34, #b8e860, e.x) * (0.8 + 0.3 * e.w) + #fff0a0 * (e.y * 0.25), max(e.z, 0.0));
c = c * (0.70 + 0.35 * dN(dQ(q, 0.04))) + #e8ff90 * (dap * 0.42);
return dTrim(c, q, t, soft, #fff0b0, #c0d040, 0.18, 0.4);`],
    ["Bioluminescence", `
vec3 s = dSmoke(q, t, 0.035, 1.0);
vec3 c = dRamp(s.y * 0.45, #020810, #062038, #0c5068, #30b0a0);
float p = dP4(dWave(q.p.x / 120.0 - 2.0 * t));
vec4 a = dStrew(q.s, 12.0, 5.0, 5.0, 0.62, t, 0.10, 3.0);
c = c * (1.0 + min(a.z, 0.0) * 0.5) + #10d0c0 * (max(-a.z, 0.0) * 0.38);
c = mix(c, mix(#04283a, #0c9a90, a.x) + #a0fff0 * (a.y * (0.55 + 0.9 * p)), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(6.0, 4.0), 17.0, 7.0, 7.0, 0.34, t, 0.25, 7.0);
c = c * (1.0 + min(b.z, 0.0) * 0.5) + #30a0ff * (max(-b.z, 0.0) * 0.7);
c = mix(c, dRamp(b.x, #061850, #1870ff, #60e0ff, #ffffff) * (0.8 + 0.4 * dWave(t * 2.0 + b.w)), max(b.z, 0.0));
c = c + #80ffe0 * dStars(q.s, 3.2, t, 0.28, 4.0);
return dTrim(c, q, t, soft, #c0fff0, #10b8b0, 0.15, 0.8);`],
    ["Autumn Ember", `
vec3 c = mix(#160806, #4a1a0c, dF(dQ(q, 0.06)));
vec4 a = dStrew(q.s, 11.0, 3.0, 3.0, 0.88, t, 0.08, 1.0);
c = mix(c, mix(#4a0f0a, #b0341a, a.x) * (0.7 + 0.4 * a.w), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(5.0, 6.0), 13.0, 3.0, 3.0, 0.66, t, 0.10, 5.0);
c = c * (1.0 + min(b.z, 0.0) * 0.75);
c = mix(c, mix(mix(#b8301a, #f08a20, b.w), #ffd870, b.x * 0.55), max(b.z, 0.0));
float gold = dP8(dWave(q.p.x / 130.0 + 0.006 * q.s.y - t));
c = c + #ffb040 * (gold * 0.55) + #ffe8a0 * (max(b.z, 0.0) * b.y * 0.35);
vec4 e = dStrew(q.s + vec2(120.0 * t, 14.0 * sin(6.2831853 * t)), 15.0, 3.0, 3.0, 0.13, t, 1.5, 8.0);
c = c * (1.0 + min(e.z, 0.0) * 0.6);
c = mix(c, mix(#ff9a20, #fff0a0, e.x), max(e.z, 0.0));
return dTrim(c, q, t, soft, #ffe0a0, #ff8020, 0.18, 0.45);`],
    ["Jungle Fang", `
vec3 v = vec3(q.s.x * 0.075 + 1.6 * dN(dQ(q, 0.05)), q.s.y * 0.018, 1.0);
float n = dN(v) + 0.35 * (dN(v * vec3(2.0, 3.0, 1.0) + vec3(0.0, 2.0, 1.0)) - 0.5);
float st = smoothstep(0.50, 0.54, abs(fract(n * 3.4) - 0.5) + 0.16 + 0.12 * dN(dQ(q, 0.1)));
float fur = dN(vec3(q.s.x * 0.14, q.s.y * 1.5, 2.0));
vec3 c = mix(mix(#c85a10, #ffb040, fur * 0.7 + 0.3 * dSat(1.0 - q.up)), #fff4e0, smoothstep(9.0, -4.0, q.p.y + 5.0 * fur) * 0.85);
float run = dP4(dWave(q.p.x / 110.0 - t));
c = mix(c, mix(#0a0706, #20ff70, run * 0.75), st);
c = c + #20ff60 * (exp(-abs(abs(fract(n * 3.4) - 0.5) - 0.30) * 18.0) * run * 0.45);
return dTrim(c, q, t, soft, #ffe8a0, #40e060, 0.17, 0.5);`],
    ["Wild Orchid", `
vec3 m = dMarble(q, t, 0.032, soft);
vec3 c = mix(#0c0416, #2a0c40, m.x) + #a030ff * (m.z * 0.25);
vec4 a = dStrew(q.s, 16.0, 0.0, 0.0, 0.50, t, 0.08, 6.0);
c = c * (1.0 + min(a.z, 0.0) * 0.8) + #ff40c0 * (max(-a.z, 0.0) * 0.18);
c = mix(c, dRamp(a.x * 0.95, #2a0840, #a020c0, #ff70d0, #fff0ff) + #ffd060 * (a.y * 0.25), max(a.z, 0.0));
c = mix(c, dGold(0.35 + 0.5 * dRun(q, t, 1.0)), m.y * 0.75 * (1.0 - max(a.z, 0.0)));
return dTrim(c, q, t, soft, #ffe0a8, #d040d0, 0.17, 0.6);`],
    ["Honeyguard", `
vec4 k = dHex(q.s, 6.2);
float fillup = dN(dQ(q, 0.035) + dRound(t, 0.0, 0.5)), full = smoothstep(0.42, 0.50, fillup + 0.35 * (k.y - 0.5));
float d = length(k.zw - vec2(-0.12, 0.16));
vec3 honey = dRamp(0.30 + 0.45 * fillup + 0.25 * k.x, #5a2002, #c86a08, #ffb420, #fff0a0) + #ffffff * (exp(-d * d * 90.0) * 0.75);
vec3 hollow = mix(#140a04, #3a2008, smoothstep(0.1, 0.45, k.x)) ;
vec3 c = mix(hollow, honey, full);
c = mix(dGold(0.32 + 0.35 * k.w + 0.5 * dRun(q, t, 1.0)), c, smoothstep(0.055, 0.085, k.x));
c = c * (0.55 + 0.45 * smoothstep(0.0, 0.02, abs(k.x - 0.07)));
return dTrim(c, q, t, soft, #fff0b0, #ffa010, 0.18, 0.5);`],
    ["Spirit Fox", `
vec3 s = dSmoke(q, t, 0.042, 1.0);
vec3 c = dRamp(s.y * 0.65 + 0.3 * dP4(s.z), #02100a, #0a4030, #2ab080, #e0ffd8);
vec3 h = dSeat(q, 13.5);
vec4 m = dPic(h.xy, 15.0);
float in1 = smoothstep(0.0, 0.03, m.x);
c = c * (1.0 - 0.75 * smoothstep(24.0, 9.0, h.z)) + #40ffb0 * (exp(m.x * 7.0) * step(m.x, 0.0) * step(-0.95, m.x) * 0.8);
c = mix(c, dRamp(m.y * 0.95, #02180f, #0c5a40, #40d8a0, #f0fff0) + #b0ffd8 * (m.z * 0.35), in1);
float d = dVine(q, 0.040, 2.0);
c = c + (#30ffa8 * (exp(-d * 0.8) * 0.40) + #e0fff0 * (dLine(d, 0.12, soft) * (0.5 + 0.6 * dP4(dWave(q.p.x / 80.0 - 2.0 * t)))) + #ffffff * dStars(q.s + vec2(0.0, -30.0 * t), 3.4, t, 0.3, 4.0)) * (1.0 - in1);
return dTrim(c, q, t, soft, #e0ffe0, #20d890, 0.15, 0.85);`],
    ["Yggdrasil", `
float g = dN(vec3(q.s.x * 0.05, q.s.y * 0.42 + 2.5 * dN(dQ(q, 0.045)), 1.0)), g2 = dN(vec3(q.s.x * 0.12, q.s.y * 1.3 + 3.0 * dN(dQ(q, 0.045)), 4.0));
float bark = g * 0.6 + g2 * 0.4;
vec3 c = dRamp(bark, #080503, #24150c, #5a3a20, #a07a48);
float d = dVine(q, 0.036, 6.0), p = dP4(dWave(q.p.x / 90.0 - 2.0 * t));
c = c + #60ff90 * (exp(-d * 0.75) * (0.28 + 0.6 * p)) + #f0ffc0 * (dLine(d, 0.22, soft) * (0.6 + 0.6 * p));
vec4 r = dStrew(q.s, 9.0, 24.0, 30.0, 0.26, t, 0.0, 4.0);
c = c * (1.0 + min(r.z, 0.0) * 0.5) + #60ff90 * (max(-r.z, 0.0) * 0.5 * (0.4 + 0.8 * dWave(2.0 * t + 0.3)));
c = mix(c, #e8ffd0, max(r.z, 0.0));
return dTrim(c, q, t, soft, #ffe8a0, #50e070, 0.17, 0.6);`],
  ],
  still: [
    ["Kintsugi Garden", `
vec4 k = dCells(q);
vec3 c = mix(#0b1a16, #1c4034, dF(dQ(q, 0.05))) * (0.75 + 0.45 * k.y);
vec4 a = dStrew(q.s, 13.0, 0.0, 0.0, 0.40, 0.2, 0.0, 4.0);
c = c * (1.0 + min(a.z, 0.0) * 0.6);
c = mix(c, mix(dRamp(a.x, #1c4a30, #6aa060, #f0c8c0, #fff6ee), dGold(0.7), a.y * 0.4), max(a.z, 0.0));
c = mix(c, dGold(0.45 + 0.5 * dMirror(dQ(q, 0.08), 1.0)), dLine(k.x, 0.28, soft));
return dTrim(c, q, 0.1, soft, #ffe8a8, #c08020, 0.20, 0.30);`],
    ["Jade Emperor", `
float n = dF(dQ(q, 0.045)), v = dMarbled(q, 0.030, 2.0);
vec3 c = dRamp(n * 0.85 + 0.1, #02201a, #0a6a4c, #3cc090, #d8fff0) * 0.9 + #e8fff4 * (v * 0.35);
float d = dSlash(q, -4.0, 0.55, 8.0), z = abs(fract(d / 54.0) - 0.5) * 54.0 - 21.0;
c = mix(c, dGold(0.25 + 0.65 * dMirror(dQ(q, 0.04), 1.3)), smoothstep(-0.1, 0.1, z));
c = mix(c, #04140e, dLine(abs(z), 0.30, soft));
return dTrim(c, q, 0.2, soft, #fff0b8, #30c890, 0.20, 0.30);`],
    ["Midnight Botanica", `
vec3 c = mix(#04060c, #0e1826, dF(dQ(q, 0.05)));
vec4 a = dStrew(q.s, 12.0, 2.0, 5.0, 0.75, 0.0, 0.0, 6.0);
c = c * (1.0 + min(a.z, 0.0) * 0.7); c = mix(c, mix(#0a1c24, #245060, a.x) * (0.6 + 0.6 * a.w), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(5.0, 2.0), 15.0, 6.0, 6.0, 0.40, 0.0, 0.0, 9.0);
c = c * (1.0 + min(b.z, 0.0) * 0.85); c = mix(c, dRamp(b.x, #200818, #8a1c4a, #f07a80, #ffe8d8), max(b.z, 0.0));
vec4 e = dStrew(q.s, 13.0, 7.0, 7.0, 0.14, 0.0, 0.0, 12.0);
c = mix(c * (1.0 + min(e.z, 0.0) * 0.7), dGold(0.15 + 0.8 * e.x), max(e.z, 0.0));
return dTrim(c, q, 0.3, soft, #ffe0a8, #a06830, 0.18, 0.30);`],
    ["Heartwood", `
vec2 w = dWood(q);
vec3 c = dRamp(smoothstep(0.0, 0.9, w.x) * 0.75 + 0.22 * w.y, #1c0a04, #5a260c, #b0662c, #f0c080);
c = c * (0.72 + 0.35 * w.y);
float d = dVine(q, 0.030, 4.0), r = smoothstep(1.35, 1.2, d);
vec3 res = mix(#0a8a70, #60ffd8, smoothstep(1.2, 0.0, d)) + #ffffff * (dP8(dMirror(dQ(q, 0.12), 1.0)) * 0.6);
c = mix(c * (1.0 - 0.5 * smoothstep(2.4, 1.2, d)), res, r);
return dTrim(c, q, 0.4, soft, #ffe0a0, #d08030, 0.20, 0.30);`],
    ["Poison Dart", `
vec4 k = dCells(q);
float n = dN(dQ(q, 0.05));
vec3 body = mix(#0838d8, #20d0ff, dSat(q.p.y / 40.0 + 0.4 * n));
float sp = smoothstep(0.62, 0.78, k.x + 0.9 * (dN(dQ(q, 0.13)) - 0.5) - 1.0 * step(0.75, k.y));
vec3 c = mix(body, #06060c, sp * smoothstep(-0.2, 0.4, 0.9 - 0.4 * k.y));
c = mix(c, #ffe020, step(0.80, k.y) * smoothstep(1.0, 1.2, k.x));
c = c + #ffffff * (dP8(dMirror(dQ(q, 0.05), 1.6)) * 0.35);
return dTrim(c, q, 0.5, soft, #ffff90, #20b0ff, 0.18, 0.35);`],
    ["Malachite", `
float n = dN(dQ(q, 0.034)) * 1.25 + dN(dQ(q, 0.08)) * 0.35, r = dWave(n * 7.0), r2 = dWave(n * 21.0);
vec3 c = dRamp(r * 0.75 + r2 * 0.22, #012a1c, #057a48, #30c880, #b8f8d0);
float d = dSlash(q, 30.0, 0.5, 4.0);
vec3 g = mix(#0a0c0c, #22282a, dForged(q));
c = mix(c, g, smoothstep(-0.1, 0.1, -d)); c = mix(c, dGold(0.7), dLine(abs(d), 0.45, soft));
return dTrim(c, q, 0.6, soft, #fff0b8, #20a870, 0.19, 0.30);`],
    ["Tiger Lily", `
float st = smoothstep(0.52, 0.60, dWave(q.s.x * 0.055 + 2.4 * dN(vec3(q.s.x * 0.05, q.s.y * 0.035, 1.0)) + 0.012 * q.s.y) + 0.22 * dN(dQ(q, 0.12)) - 0.10);
float f = dN(vec3(q.s.x * 0.16, q.s.y * 1.6, 1.0));
vec3 c = mix(dRamp(0.42 + 0.38 * f + 0.2 * dSat(q.p.y / 40.0), #6a1404, #d84a0c, #ffa838, #ffe8b0), #100806, st);
c = c + dGold(0.5) * (exp(-abs(st - 0.5) * 6.0) * 0.35);
vec4 b = dStrew(q.s, 16.0, 6.0, 6.0, 0.22, 0.0, 0.0, 3.0);
c = mix(c * (1.0 + min(b.z, 0.0) * 0.8), dRamp(b.x, #3a0608, #c02010, #ff9040, #fff0d0), max(b.z, 0.0));
return dTrim(c, q, 0.2, soft, #ffe8b0, #e07020, 0.19, 0.30);`],
    ["Moonlit Fern", `
vec3 h = dSeat(q, 10.0);
vec3 c = mix(#060a18, #1a2a50, dF(dQ(q, 0.045))) + #ffffff * (dStars(q.s, 3.0, 0.1, 0.3, 2.0) * 0.7);
c = mix(c, #f4f0dc, smoothstep(9.4, 9.1, h.z)) + #a0b0ff * (exp(-max(h.z - 9.2, 0.0) * 0.22) * 0.30);
vec4 a = dStrew(q.s, 13.0, 5.0, 5.0, 0.70, 0.0, 0.0, 3.0);
c = c * (1.0 + min(a.z, 0.0) * 0.7); c = mix(c, mix(#081830, #4a70b0, a.x) + #b0d0ff * (a.y * 0.4), max(a.z, 0.0));
return dTrim(c, q, 0.1, soft, #e8f0ff, #5070c0, 0.18, 0.40);`],
    ["Beetle Wing", `
vec4 f = dScale(q.s, 7.0, 6.0, 1.35);
float x = f.z * 0.5 + f.y * 0.2 + q.p.x / 190.0 + q.up * 0.25;
vec3 c = mix(dHue(x + 0.35) * vec3(0.55, 1.0, 0.75), #102018, 0.30) * (0.30 + 0.95 * f.z) * smoothstep(-0.02, 0.16, f.x);
c = c + #f0ffe0 * (dP8(dSat(1.0 - length(vec2(f.w * 2.4, f.z - 0.75)) * 1.7)) * 0.7);
return dTrim(c, q, 0.3, soft, #f0ffc0, #60c040, 0.18, 0.35);`],
    ["Amber Relic", `
float n = dF(dQ(q, 0.04)), bub = dStars(q.s, 2.6, 0.1, 0.4, 5.0);
vec3 c = dRamp(n * 0.85 + 0.12 + 0.12 * q.up, #2a0a02, #a04408, #f5a21c, #fff0a8);
vec4 a = dStrew(q.s, 14.0, 2.0, 7.0, 0.32, 0.0, 0.0, 5.0);
c = mix(c, c * 0.32 + #1c0a04 * 0.5, max(a.z, 0.0) * (0.55 + 0.35 * (1.0 - a.x)));
c = c + #ffe8a0 * (bub * 0.35 + dP8(dMirror(dQ(q, 0.055), 1.4)) * 0.7) + #ffc040 * (dMarbled(q, 0.06, 3.0) * 0.18);
return dTrim(c, q, 0.4, soft, #fff4c0, #f09020, 0.19, 0.35);`],
  ],
};
