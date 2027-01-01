"use strict";
module.exports = {
  id: "racing", title: { de: "Motorsport", en: "Motorsport" }, text: { de: "Karbon, Neonlinien und Gold für den Sieg.", en: "Carbon, neon lines and gold for the win." }, colours: ["#e8343f", "#15171c"],
  moves: [
    ["Redline GT", `
float w = dCarbon(q.s, 1.7);
float d = dSlash(q, 12.0, 0.65, 0.0), z = abs(fract(d / 64.0) - 0.5) * 64.0;
vec3 c = #0a0b0e + #4a4e58 * (w * 0.42 * (0.7 + 0.5 * dRun(q, t, 1.0)));
float m = dMirror(dQ(q, 0.03) + dRound(t, 0.0, 0.3), 1.2);
vec3 red = dRamp(0.25 + 0.6 * m, #3a0208, #c80a18, #ff3a30, #ffd0c0);
c = mix(c, red, smoothstep(0.1, -0.1, z - 8.0)) ;
c = mix(c, red, smoothstep(0.1, -0.1, abs(z - 10.6) - 0.8));
c = c + #ff2030 * (exp(-abs(z - 12.6) * 1.4) * (0.35 + 0.9 * dP4(dWave(q.s.y / 70.0 - 2.0 * t)))) + #ffffff * (dLine(abs(z - 12.6), 0.10, soft) * 0.7);
return dTrim(c, q, t, soft, #ffd0c8, #ff1828, 0.16, 0.75);`],
    ["Champion's Gold", `
float m = dMirror(dQ(q, 0.030) + dRound(t, 0.0, 0.45), 1.6);
vec4 k = dHex(q.s, 5.6);
float d = dSlash(q, 4.0, 0.5, 9.0);
vec3 gold = dGold(0.14 + 0.86 * m);
vec3 dark1 = mix(#0a0806, #1c1812, dCarbon(q.s, 1.8)) + dGold(0.55) * (exp(-k.x * 28.0) * (0.25 + 0.9 * dP4(dWave(k.y * 0.4 + q.p.x / 100.0 - 2.0 * t))));
vec3 c = mix(dark1, gold, smoothstep(-0.1, 0.1, d));
c = dSeam(c, d, soft, #fff8d0, #ffb020, 0.30);
c = mix(c, dGold(0.7), dLine(abs(d + 2.4), 0.18, soft));
c = c + #fff8d8 * (dStars(q.s, 5.0, t * 2.0, 0.22, 2.0) * 0.9);
return dTrim(c, q, t, soft, #fff4c0, #ffa810, 0.20, 0.5);`],
    ["Slipstream Blue", `
vec3 v = vec3(q.p.x * 0.016 + 8.0 * t, q.s.y * 0.11 + 1.3 * dN(vec3(q.p.x * 0.02, 1.0, 2.0)), 1.0);
float n = dN(v), l = dP8(dWave(n * 4.0 + q.s.y * 0.03)), l2 = dP8(dWave(dN(v * vec3(1.0, 2.4, 1.0) + vec3(0.0, 1.0, 3.0)) * 5.0));
vec3 c = dRamp(n * 0.6, #04070e, #0c2240, #1a5aa8, #60c0ff);
c = c + #40d0ff * (l * 0.9) + #ffffff * (dP2(l) * 0.55) + #ff5a20 * (l2 * 0.75 * smoothstep(40.0, -50.0, q.p.x));
return dTrim(c, q, t, soft, #e0f8ff, #20a0ff, 0.16, 0.7);`],
    ["Nitro Overload", `
float w = dCarbon(q.s, 1.8);
vec3 c = #07090f + #38405a * (w * 0.35);
float b = dBolt(q, t, 0.034, soft, 2.0), b2 = dBolt(q, t + 0.31, 0.060, soft, 6.0);
vec3 s = dSmoke(q, t, 0.05, 3.0);
float tail = smoothstep(50.0, -50.0, q.p.x);
c = c + dRamp(s.y * tail * 1.1, #000000, #0a20a0, #2080ff, #c0f0ff);
c = c + #3060ff * b * 0.9 + #ffffff * (b * b * 0.8) + #40e0ff * b2 * 0.7;
return dTrim(c, q, t, soft, #e8ffff, #2070ff, 0.16, 0.95);`],
    ["Checkered Haze", `
vec2 u = dTurn(q.s, 0.32) + vec2(2.6 * sin(q.s.y * 0.10 + 6.2831853 * t), 2.0 * sin(q.s.x * 0.08 - 6.2831853 * t));
vec2 g = floor(u / 5.6), f = fract(u / 5.6);
float k = fract((g.x + g.y) * 0.5) * 2.0;
float e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)) * 5.6;
float lit = dMirror(dQ(q, 0.03) + dRound(t, 0.0, 0.3), 1.2);
float tail = smoothstep(-60.0, 70.0, q.p.x + 18.0 * (dN(dQ(q, 0.05)) - 0.5));
vec3 whitee = mix(#a0a8b4, #ffffff, lit * 0.7 + 0.3), black = #08090c + #50586a * (0.35 * dCarbon(q.s, 1.5));
vec3 c = mix(black, whitee, step(0.5, k));
c = mix(c, black, smoothstep(0.45, 0.70, tail + 0.25 * (dH1(g) - 0.5)) );
c = c + #ff2a30 * (exp(-e * 2.6) * smoothstep(0.35, 0.7, tail) * (0.30 + 0.9 * dP4(dWave(q.p.x / 90.0 - 2.0 * t + 0.1 * dH1(g)))));
return dTrim(c, q, t, soft, #ffffff, #ff2030, 0.17, 0.65);`],
    ["Turbo Core", `
vec3 h = dSeat(q, 13.0);
float a = fxAngle(h.y, h.x) / 6.2831853, r = h.z;
float bl = fract(a * 14.0 + r * 0.10 - 4.0 * t);
vec3 body = dSteel(0.08 + 0.30 * dMirror(dQ(q, 0.03) + dRound(t, 0.0, 0.25), 1.2) + 0.12 * dN(vec3(q.s.x * 0.07, q.s.y * 1.4, 1.0))) * #90a8c8;
vec3 fan = dSteel(0.12 + 0.75 * smoothstep(0.0, 0.8, bl) * smoothstep(1.0, 0.9, bl));
fan = mix(fan, dSteel(0.35 + 0.55 * dSat(0.6 - h.y)), smoothstep(3.6, 3.3, r));
float heat = smoothstep(13.0, 6.0, r);
fan = fan + #ff5a10 * (heat * (0.25 + 0.35 * dWave(2.0 * t)) * (1.0 - smoothstep(0.0, 0.8, bl)));
vec3 c = mix(body, fan, smoothstep(12.2, 12.0, r));
c = mix(c, dSteel(0.75 + 0.2 * h.y), smoothstep(0.75, 0.65, abs(r - 12.8)));
c = c + #ff6a20 * (exp(-abs(r - 14.2) * 0.9) * 0.55);
c = c + #ff7a20 * (dP8(dWave(q.p.x / 130.0 - t)) * 0.22);
return dTrim(c, q, t, soft, #ffe0c0, #ff6a18, 0.17, 0.6);`],
    ["Neon Apex", `
vec3 c = #08090d + #3a4050 * (dCarbon(q.s, 1.8) * 0.36);
float p = 0.0;
for (int i = 0; i < 5; i++) {
  float f = float(i);
  float y = 14.0 + f * 4.6 + q.s.x * (0.10 + 0.05 * f) + 9.0 * smoothstep(-10.0, 40.0, q.s.x) * (0.4 + 0.2 * f);
  float d = abs(q.s.y - y), go = dP4(dWave(q.p.x / 120.0 - 2.0 * t + f * 0.13));
  c = c + mix(#d8ff10, #10ffa0, f / 5.0) * (exp(-max(d - 0.3, 0.0) * 1.0) * (0.22 + 0.8 * go)) + #ffffff * (dLine(d, 0.26, soft) * (0.45 + 0.5 * go));
}
return dTrim(c, q, t, soft, #f4ffc0, #b0f010, 0.16, 0.75);`],
    ["Titanium Burn", `
float n = dN(vec3(q.s.x * 0.06, q.s.y * 1.5, 1.0)) * 0.5 + dN(vec3(q.s.x * 0.2, q.s.y * 3.0, 4.0)) * 0.5;
float x = dSat((q.p.x + 70.0) / 150.0 + 0.10 * (dN(dQ(q, 0.05) + dRound(t, 0.0, 0.5)) - 0.5) * 3.0);
vec3 burn = x < 0.25 ? mix(#2a4ad8, #20b0e8, x * 4.0) : x < 0.45 ? mix(#20b0e8, #8a30d0, (x - 0.25) * 5.0) : x < 0.65 ? mix(#8a30d0, #f0a030, (x - 0.45) * 5.0) : mix(#f0a030, #c8ccd4, dSat((x - 0.65) * 5.0));
float m = dMirror(dQ(q, 0.03) + dRound(t, 0.0, 0.35), 1.2);
vec3 c = burn * (0.40 + 0.75 * m + 0.15 * n) + #ffffff * (dP4(m) * 0.40);
vec4 k = dHex(q.s, 9.0);
c = c * (0.72 + 0.28 * smoothstep(0.02, 0.05, k.x)) + #ffffff * (smoothstep(0.03, 0.0, abs(k.x - 0.055)) * 0.22);
return dTrim(c, q, t, soft, #ffffff, #7a60ff, 0.18, 0.4);`],
    ["Podium", `
vec3 h = dSeat(q, 13.5);
vec3 c = mix(#06081a, #14205a, dF(dQ(q, 0.05) + dRound(t, 0.0, 0.3)));
float a = fxAngle(q.s.y - 20.0, q.s.x - 10.0) / 6.2831853;
c = c + #3050d0 * (dP4(dWave(a * 14.0 + t)) * 0.30);
vec2 g = (q.s + vec2(0.0, 54.0 * t)) / 3.4, i = floor(g), f = dTurn(g - i - vec2(0.5, 0.5) - (dH2(i) - vec2(0.5, 0.5)) * 0.4, dH1(i) * 6.28 + 6.2831853 * 2.0 * t);
float r = dH1(i + vec2(3.0, 1.0));
float con = step(r, 0.42) * smoothstep(0.30, 0.26, abs(f.x)) * smoothstep(0.16, 0.12, abs(f.y) / (0.35 + 0.65 * dWave(r * 9.0 + 2.0 * t)));
c = mix(c, r < 0.14 ? dGold(0.8) : r < 0.28 ? #ff3060 : #30c0ff, con);
vec4 m = dPic(h.xy, 48.0), l = dPic(h.xy * 0.80, 49.0);
c = c * (1.0 - 0.8 * smoothstep(20.0, 11.0, h.z)) + #ffb020 * (exp(-max(-m.x, 0.0) * 7.0) * step(-0.95, m.x) * 0.55);
float run = dP4(dWave(h.x * 0.4 + h.y * 0.3 - 2.0 * t));
c = mix(c, dGold(0.15 + 0.75 * m.y + 0.4 * run), smoothstep(0.0, 0.04, m.x));
return dTrim(c, q, t, soft, #fff0b0, #ffa820, 0.20, 0.6);`],
    ["Burnout Smoke", `
vec3 s = dSmoke(q, t, 0.045, 2.0), u = dSmoke(q, t, 0.10, 2.0);
float d = s.x * 0.65 + u.x * 0.4, tail = smoothstep(60.0, -40.0, q.p.x);
vec3 c = #0a0b0e + #404450 * (dCarbon(q.s, 1.8) * 0.35);
float y = q.s.y - 26.0 - 6.0 * sin(q.s.x * 0.05), tr = abs(abs(y) - 9.0) - 3.4;
float tread = step(0.42, fract(q.s.x / 3.4 + 0.18 * abs(abs(y) - 9.0) + 12.0 * t));
c = mix(c, mix(#1c1d22, #ff5a10, tail * 0.85), smoothstep(0.1, -0.1, tr) * tread);
c = c + #ff4a08 * (exp(-max(tr, 0.0) * 0.8) * tail * 0.35);
c = mix(c, mix(#5a5e6a, #f0f2f6, d), smoothstep(0.48, 0.78, d + 0.35 * tail - 0.12) * 0.9);
c = c + #ff7a20 * (smoothstep(0.55, 0.45, d) * smoothstep(0.40, 0.5, d) * tail * 0.5);
return dTrim(c, q, t, soft, #ffe0c0, #ff5a10, 0.17, 0.6);`],
  ],
  still: [
    ["Forged Carbon", `
float f = dForged(q);
vec3 c = mix(#060608, #5a5c66, f) + #ffffff * (dP8(dMirror(dQ(q, 0.026), 1.1)) * 0.22);
float d = dSlash(q, 6.0, 0.7, 0.0);
c = mix(c, #ff2a20 * (0.7 + 0.4 * dMirror(dQ(q, 0.03), 1.1)), smoothstep(0.1, -0.1, abs(d) - 2.2));
c = mix(c, #ff2a20, dLine(abs(d - 5.0), 0.40, soft));
return dTrim(c, q, 0.1, soft, #ff8070, #ff2018, 0.16, 0.35);`],
    ["Titanium GT", `
float g = dN(vec3(q.s.x * 0.05, q.s.y * 2.0, 1.0)), m = dMirror(dQ(q, 0.026), 1.0);
vec3 c = dSteel(0.30 + 0.45 * m + 0.14 * g) * #d8d0c8;
float y = abs(q.s.y - 62.0) , st = step(y, 9.0) * step(1.4, y);
vec3 o = mix(#d84a08, #ff9a40, m);
c = mix(c, o, st * step(0.3, q.up));
float d = dSlash(q, -10.0, 0.6, 0.0);
c = mix(c, o, smoothstep(-0.1, 0.1, d));
c = mix(c, #14161c, smoothstep(0.1, -0.1, abs(d) - 0.9));
return dTrim(c, q, 0.2, soft, #202228, #000000, 0.20, 0.0);`],
    ["Emerald GT", `
float m = dMirror(dQ(q, 0.024), 1.2), fl = smoothstep(0.84, 0.95, dN(dQ(q, 1.8)));
vec3 c = dRamp(0.10 + 0.70 * m, #01140c, #06502e, #20a868, #d0ffe0) + #a0ffc8 * (fl * 0.18);
float y = abs(q.s.y - 60.8 + 0.0 * q.s.x);
c = mix(c, dGold(0.3 + 0.6 * m), step(y, 5.0) * step(1.2, y) * step(0.25, q.up));
float b = q.p.y - 7.0 - 0.06 * q.p.x;
c = mix(c, dGold(0.3 + 0.6 * m), dLine(abs(b), 0.55, soft));
c = mix(c, dGold(0.6), dLine(abs(b - 1.8), 0.14, soft));
return dTrim(c, q, 0.4, soft, #ffe8a0, #907020, 0.20, 0.15);`],
    ["Hazard Line", `
float d = q.s.x + 0.9 * q.s.y, n = dF(dQ(q, 0.13));
vec3 y = mix(#c88a00, #ffd818, 0.45 + 0.5 * n), k = #0c0c0e + #44464e * dForged(q);
vec3 c = mix(y, k, step(0.5, fract(d / 17.0)));
float z = dSlash(q, 26.0, 0.35, 0.0);
c = mix(c, k, smoothstep(-0.1, 0.1, -z));
c = mix(c, y, dLine(abs(z + 1.6), 0.45, soft));
c = mix(c, #3a3632, smoothstep(0.66, 0.74, n + 0.15 * exp(-q.e * 0.8)) * 0.8);
return dTrim(c, q, 0.1, soft, #ffe860, #c08000, 0.17, 0.15);`],
    ["Checkmate", `
vec2 g = dTurn(q.s, 0.35) / 6.6, i = floor(g), f = fract(g);
float k = step(0.5, fract((i.x + i.y) * 0.5) * 2.0), m = dMirror(dQ(q, 0.030), 1.2), e = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
vec3 a = mix(#c4c0b8, #ffffff, 0.5 + 0.5 * m), b = #08080a + #50525c * (dP2(m) * 0.7);
a = mix(a, #807c80, dMarbled(q, 0.05, 1.0) * 0.5);
b = mix(b, dGold(0.5), dMarbled(q, 0.05, 4.0) * 0.6);
vec3 c = mix(a, b, k) * (0.75 + 0.25 * smoothstep(0.0, 0.05, e));
c = mix(c, dGold(0.55), smoothstep(0.022, 0.012, e));
return dTrim(c, q, 0.2, soft, #ffe8a8, #a07820, 0.21, 0.18);`],
    ["Rally Mud", `
float m = dMirror(dQ(q, 0.028), 1.0), d = dSlash(q, 18.0, 0.55, 0.0);
vec3 c = mix(#d8dce4, #ffffff, m);
c = mix(c, mix(#0a7a78, #30d0c0, m), smoothstep(-0.1, 0.1, d));
c = mix(c, mix(#e05a08, #ffa040, m), smoothstep(-0.1, 0.1, d - 9.0));
c = mix(c, mix(#10141c, #3a4454, m), smoothstep(-0.1, 0.1, d - 18.0));
float n = dF(dQ(q, 0.11)) + 0.35 * dN(dQ(q, 0.6)) - 0.15, h = smoothstep(26.0, -8.0, q.p.y + 0.10 * q.p.x);
float mu = smoothstep(0.86, 0.92, n * 0.8 + h * 0.62);
c = mix(c * (1.0 - 0.3 * smoothstep(0.76, 0.90, n * 0.8 + h * 0.62)), mix(#2c1a0c, #8a6238, dN(dQ(q, 0.5))), mu);
return dTrim(c, q, 0.3, soft, #ffffff, #000000, 0.14, 0.0);`],
    ["Pit Lane", `
vec3 c = #0a0c12 + #38404e * (dCarbon(q.s, 1.9) * 0.55);
float d = dSlash(q, 30.0, 0.8, 0.0), z = d / 7.0, i = floor(z), f = fract(z);
vec3 h = i < 0.5 ? #20e0c8 : i < 1.5 ? #1890d8 : i < 2.5 ? #3040c0 : #6a28c0;
float on = step(0.0, i) * step(i, 3.0) * step(f, 0.72);
c = mix(c, h * (0.65 + 0.5 * dMirror(dQ(q, 0.03), 1.1)), on);
float b = q.p.y - 5.0;
c = mix(c, #20e0c8, dLine(abs(b), 0.25, soft));
return dTrim(c, q, 0.4, soft, #a0fff0, #18b0c0, 0.16, 0.35);`],
    ["Gold Leaf", `
vec4 k = dCells(q);
float m = dMirror(dQ(q, 0.06) + vec3(k.w * 2.0, 0.0, 0.0), 1.8), on = smoothstep(0.45, 0.50, dN(dQ(q, 0.036)) + 0.30 * (k.w - 0.5));
vec3 c = mix(mix(#070709, #1c1c22, dMirror(dQ(q, 0.024), 1.0)), dGold(0.12 + 0.85 * m) * (0.8 + 0.25 * smoothstep(0.0, 0.15, k.z)), on);
c = mix(c, dGold(0.8), smoothstep(0.90, 0.94, dN(dQ(q, 0.35))) * (1.0 - on));
return dTrim(c, q, 0.1, soft, #ffe8a8, #c08818, 0.20, 0.25);`],
    ["Heat Haze", `
float x = dSat((q.p.x + 66.0) / 140.0 + 0.22 * (dN(dQ(q, 0.045)) - 0.5)), m = dMirror(dQ(q, 0.030), 1.3);
vec3 a = x < 0.33 ? mix(#ff2a10, #ff9a10, x * 3.0) : x < 0.66 ? mix(#ff9a10, #c030a0, (x - 0.33) * 3.0) : mix(#c030a0, #2030c0, (x - 0.66) * 3.0);
vec3 c = a * (0.40 + 0.70 * m) + #ffffff * (dP4(m) * 0.40);
vec4 k = dHex(q.s, 3.2);
c = c * (0.55 + 0.45 * smoothstep(0.02, 0.10, k.x));
return dTrim(c, q, 0.2, soft, #fff0d0, #ff5a30, 0.18, 0.28);`],
    ["Victory Laurel", `
float m = dMirror(dQ(q, 0.024), 1.1);
vec3 c = mix(#08091a, #1c2458, m) + #ffffff * (dP8(m) * 0.15);
vec4 a = dStrew(q.s, 17.0, 49.0, 50.0, 0.46, 0.0, 0.0, 5.0);
c = c * (1.0 + min(a.z, 0.0) * 0.7);
c = mix(c, dGold(0.18 + 0.55 * a.x + 0.25 * m), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(7.0, 3.0), 25.0, 48.0, 48.0, 0.22, 0.0, 0.0, 9.0);
c = c * (1.0 + min(b.z, 0.0) * 0.8);
c = mix(c, dGold(0.08 + 0.78 * b.x), max(b.z, 0.0));
return dTrim(c, q, 0.3, soft, #ffe8a8, #a07820, 0.22, 0.25);`],
  ],
};
