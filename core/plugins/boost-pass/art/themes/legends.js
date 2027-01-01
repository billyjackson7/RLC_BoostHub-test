"use strict";
module.exports = {
  id: "legends", title: { de: "Legenden", en: "Legends" }, text: { de: "Drachen, Götter und Waffen, von denen man noch erzählt.", en: "Dragons, gods and weapons people still talk about." }, colours: ["#d9a441", "#2a1833"],
  moves: [
    ["Stormcaller", `
vec3 s = dSmoke(q, t, 0.045, 1.0);
vec3 c = dRamp(s.x * 0.85 - 0.12, #03060f, #0e1c38, #2c4a78, #9ab8e0);
float b1 = dBolt(q, t, 0.036, soft, 1.0), b2 = dBolt(q, t + 0.41, 0.065, soft, 5.0);
c = c + #4080ff * b1 * 0.9 + #ffffff * (b1 * b1 * 0.8) + #80b8ff * b2 * 0.6;
vec4 r = dStrew(q.s, 7.5, 24.0, 30.0, 0.26, t, 0.0, 3.0);
c = c + #60b0ff * (max(-r.z, 0.0) * (0.35 + 0.9 * b1));
c = mix(c, dGold(0.55 + 0.4 * dWave(2.0 * t + r.w)), max(r.z, 0.0));
return dTrim(c, q, t, soft, #ffe8a8, #4090ff, 0.18, 0.8);`],
    ["Elder Wyrm", `
vec4 f = dScale(q.s, 8.5, 6.4, 1.5708);
float run = dP4(dWave(q.p.x / 120.0 + 0.1 * f.y + t));
float n = dN(dQ(q, 0.035));
vec3 c = mix(mix(#0c0418, #5a18a0, f.z), mix(#1a0308, #b81838, f.z), smoothstep(0.35, 0.65, n)) * (0.55 + 0.8 * f.y);
c = c * smoothstep(-0.05, 0.15, f.x) + #ffc0ff * (dP4(f.z) * 0.28 * smoothstep(0.1, 0.4, f.x));
c = mix(c, dGold(0.30 + 0.45 * f.z + 0.45 * run), smoothstep(0.17, 0.12, f.x) * smoothstep(0.02, 0.05, f.x));
c = c + #ff50c0 * (exp(-f.x * 18.0) * run * 0.9);
float keel = 1.0 - smoothstep(0.02, 0.06, abs(f.w));
c = c + dGold(0.6) * (keel * 0.20 * smoothstep(0.1, 0.3, f.x));
return dTrim(c, q, t, soft, #fff0b8, #d030a0, 0.19, 0.6);`],
    ["Valhalla", `
float w = dCarbon(q.s, 2.4);
float d = dSlash(q, 14.0, 0.7, 0.0), z = abs(fract(d / 50.0) - 0.5) * 50.0 - 12.0;
float m = dMirror(dQ(q, 0.032) + dRound(t, 0.0, 0.3), 1.3);
vec3 steel = dSteel(0.12 + 0.50 * m) * #b8c8e8;
vec3 night = #060812 + #2a3a6a * (w * 0.4);
vec3 c = mix(night, steel, smoothstep(-0.1, 0.1, z));
vec2 g = vec2(fract(q.s.y / 5.6) - 0.5, z + 5.0);
float row = floor(q.s.y / 5.6);
vec4 r = dPic(vec2(-g.x * 2.5, g.y / 2.3), 24.0 + floor(dH1(vec2(row, floor(d / 25.0))) * 6.99));
float p = dP4(dWave(q.s.y / 60.0 - 2.0 * t));
c = c + #40c0ff * (exp(-max(-r.x, 0.0) * 7.0) * step(-0.95, r.x) * (0.25 + 0.7 * p)) + #ffffff * (smoothstep(0.0, 0.06, r.x) * (0.55 + 0.5 * p));
c = mix(c, dGold(0.45 + 0.5 * dRun(q, t, 1.0)), dLine(abs(z), 0.42, soft));
return dTrim(c, q, t, soft, #fff0b8, #3090f0, 0.18, 0.6);`],
    ["Kitsune Fire", `
float up = dSat((q.p.x + 60.0) / 140.0);
vec3 v = vec3(q.p.x * 0.05 + 8.0 * t, q.p.y * 0.07, q.p.z * 0.07);
float w = dN(v * 1.2) - 0.5, f = dF(v * vec3(0.9, 1.7, 1.7) + vec3(0.0, w * 1.6, w)), g = dF(v * vec3(2.0, 3.4, 3.4) + vec3(w, -w, 2.0));
float h = f * 1.0 + g * 0.35 - up * 0.62 + 0.12;
vec3 c = mix(#07030f, #1c0a30, dN(dQ(q, 0.1)));
c = mix(c, #4a0c90, smoothstep(0.32, 0.42, h));
c = mix(c, #b030e8, smoothstep(0.44, 0.51, h));
c = mix(c, #ff80e0, smoothstep(0.54, 0.62, h));
c = mix(c, #fff0ff, smoothstep(0.66, 0.80, h));
vec3 e = dSeat(q, 13.0);
vec4 m = dPic(e.xy, 19.0);
c = c * (1.0 - 0.6 * smoothstep(20.0, 9.0, e.z)) + #d040ff * (exp(-max(-m.x, 0.0) * 6.0) * step(-0.95, m.x) * 0.55);
c = mix(c, dRamp(m.y, #2a0620, #c02048, #ffd8e0, #ffffff), smoothstep(0.0, 0.03, m.x));
return dTrim(c, q, t, soft, #ffe0b0, #c040ff, 0.17, 0.75);`],
    ["Excalibur", `
vec3 s = dSmoke(q, t, 0.035, 1.0);
float n = dN(vec3(q.s.x * 0.05, q.s.y * 1.1, 1.0)), m = dMirror(dQ(q, 0.026) + dRound(t, 0.0, 0.35), 1.1);
vec3 c = mix(dSteel(0.45 + 0.45 * m + 0.12 * n), #ffffff, 0.12);
float a = abs(q.s.y - 30.0 - 0.05 * q.s.x), fuller = smoothstep(3.6, 3.3, a);
c = mix(c, mix(#0a1c50, #2a6af0, s.x) + #a0e0ff * dP4(s.z), fuller);
float x = q.s.x / 7.2, i = floor(x);
vec4 r = dPic(vec2(q.s.y - 30.0 - 0.05 * q.s.x, (x - i - 0.5) * 7.2) / 3.0, 24.0 + floor(dH1(vec2(i, 4.0)) * 6.99));
c = c + #e8ffff * (smoothstep(0.0, 0.08, r.x) * fuller * (0.6 + 0.5 * dP4(dWave(q.p.x / 80.0 - 2.0 * t)))) + #40a0ff * (exp(-max(-r.x, 0.0) * 6.0) * step(-0.9, r.x) * fuller * 0.6);
c = mix(c, dGold(0.40 + 0.55 * dRun(q, t, 1.0)), dLine(abs(a - 3.7), 0.30, soft));
c = c + #ffffff * (dP8(dWave(q.p.x / 150.0 + q.s.y / 90.0 - t)) * 0.45);
return dTrim(c, q, t, soft, #ffe8a0, #60a0ff, 0.20, 0.35);`],
    ["Medusa's Gaze", `
vec4 k = dCells(q);
float stone = dF(dQ(q, 0.2)), turn1 = smoothstep(0.42, 0.56, dN(dQ(q, 0.032) + dRound(t, 0.0, 0.5)) + 0.25 * (k.w - 0.5));
vec4 f = dHex(q.s, 2.7);
vec3 skin = mix(#04281a, #30b060, f.y * 0.5 + 0.5 * dSat(0.5 + f.w)) * (0.35 + 0.9 * smoothstep(0.0, 0.25, f.x)) + #d0ff80 * (exp(-f.x * 18.0) * 0.25);
vec3 rock = mix(#2c2f30, #a8aca4, stone) * (0.6 + 0.4 * smoothstep(0.0, 0.35, k.z));
vec3 c = mix(skin, rock, turn1) + #a0ff40 * (exp(-abs(turn1 - 0.5) * 7.0) * 0.75 * step(0.02, turn1) * step(turn1, 0.98));
vec3 h = dSeat(q, 11.0);
float eye1 = length(vec2(h.x * 1.0, h.y * 1.9)) ;
float in1 = smoothstep(1.0, 0.94, eye1);
vec3 iris = dRamp(1.15 - eye1 + 0.25 * dN(vec3(fxAngle(h.y, h.x) * 5.0, 2.0, 1.0)), #1a4008, #80d010, #f0ff50, #ffffff);
iris = mix(iris, #020402, smoothstep(0.20, 0.15, abs(h.x) + 0.25 * abs(h.y * 1.9)));
c = c * (1.0 - 0.6 * smoothstep(1.7, 1.0, eye1));
c = mix(c, iris, in1) + #c0ff30 * (exp(-abs(eye1 - 1.0) * 7.0) * (0.45 + 0.4 * dWave(2.0 * t)) * step(h.z, 40.0));
return dTrim(c, q, t, soft, #f0ffc0, #90e020, 0.18, 0.6);`],
    ["Runebound", `
vec3 h = dSeat(q, 14.0);
float a = fxAngle(h.y, h.x) / 6.2831853;
float n = dF(dQ(q, 0.13));
vec3 c = mix(#05060a, #20242e, n);
vec4 k = dCells(q);
float p = dP4(dWave(q.p.x / 100.0 - 2.0 * t));
c = c + #20ffc8 * (exp(-k.x * 2.2) * (0.16 + 0.5 * p)) + #d0fff4 * (dLine(k.x, 0.05, soft) * (0.25 + 0.7 * p));
float seg = 12.0, b = fract(a + 1.0 + t / 3.0 * 0.0) * seg, i = floor(b);
vec4 r = dPic(vec2((b - i - 0.5) * 6.2, (h.z - 10.6) / 1.9 * -1.0) / vec2(1.05, 1.0) * vec2(0.55, 1.0), 24.0 + floor(dH1(vec2(i, 2.0)) * 6.99));
float ring = exp(-abs(h.z - 13.4) * 2.4) + exp(-abs(h.z - 7.9) * 2.4) + exp(-abs(h.z - 3.0) * 1.6);
c = c * (1.0 - 0.6 * smoothstep(16.0, 13.0, h.z));
c = c + #30ffd0 * (ring * 0.55) + #ffffff * (dLine(abs(h.z - 13.4), 0.12, soft) + dLine(abs(h.z - 7.9), 0.12, soft));
c = c + #b0fff0 * (smoothstep(0.0, 0.08, r.x) * (0.45 + 0.6 * dP2(dWave(i / 12.0 - 2.0 * t)))) * step(abs(h.z - 10.6), 2.0);
c = c + #60ffe0 * (dP8(dWave(a * 3.0 + h.z * 0.09 - 3.0 * t)) * smoothstep(7.6, 2.0, h.z) * 0.9);
return dTrim(c, q, t, soft, #e0fff8, #10d8b0, 0.16, 0.75);`],
    ["Seraph", `
vec4 f = dScale(q.s, 10.5, 9.0, 1.35);
float quill = 1.0 - smoothstep(0.015, 0.04, abs(f.w)), barb = dWave(f.w * 15.0 + f.z * 4.0);
float run = dP4(dWave(q.p.x / 110.0 + 0.12 * f.y + t));
vec3 c = mix(#8a90b0, #ffffff, dSat(f.z * 0.95 + 0.12 * barb)) * (0.62 + 0.42 * smoothstep(0.0, 0.30, f.x));
c = mix(c, dGold(0.35 + 0.6 * f.z), smoothstep(0.55, 0.95, f.y) * (1.0 - 0.55 * smoothstep(0.1, 0.5, f.x)));
c = mix(c, dGold(0.65), quill * 0.7) + #ffd880 * (run * 0.35);
c = c * (0.50 + 0.30 * dN(dQ(q, 0.04))) + #80a0ff * (exp(-f.x * 14.0) * 0.30) + #ffe0a0 * (run * 0.25);
return dTrim(c, q, t, soft, #fff0b0, #ffc040, 0.21, 0.5);`],
    ["River Styx", `
vec3 s = dSmoke(q, t, 0.042, 1.0);
float g = dP2(s.y) * 0.8 + dP4(s.z) * 0.55;
vec3 c = dRamp(g, #020406, #06303a, #18a0a0, #d8fff0);
vec4 a = dStrew(q.s, 11.5, 16.0, 16.0, 0.42, t, 0.05, 4.0);
c = c * (1.0 + min(a.z, 0.0) * 0.75) + #20f0d0 * (max(-a.z, 0.0) * 0.22);
c = mix(c, dRamp(a.x * 0.85, #010404, #1c4a4a, #90b8a8, #f0fff0) * (0.65 + 0.5 * g), max(a.z, 0.0));
c = c + #40ffe0 * (g * 0.25);
return dTrim(c, q, t, soft, #d8fff0, #10c8a8, 0.16, 0.8);`],
    ["Midas", `
vec4 k = dCells(q);
float n = dN(dQ(q, 0.032) + dRound(t, 0.0, 0.6)), front = n + 0.22 * (k.w - 0.5);
float gold = smoothstep(0.44, 0.50, front);
float m = dMirror(dQ(q, 0.04) + dRound(t, 1.0, 0.25), 1.5);
vec3 marble = mix(#101018, #34343f, dF(dQ(q, 0.06))) + #c0c0d0 * (dP8(1.0 - dSat(abs(dN(dQ(q, 0.075)) - 0.5) * 6.0)) * 0.55);
vec3 c = mix(marble, dGold(0.20 + 0.80 * m) * (0.78 + 0.25 * smoothstep(0.0, 0.3, k.z)), gold);
c = c + #ffb020 * (exp(-abs(front - 0.47) * 32.0) * 0.8);
c = mix(c, dGold(0.55 + 0.4 * dRun(q, t, 1.0)), dLine(k.x, 0.10, soft) * (1.0 - gold) * 0.85);
return dTrim(c, q, t, soft, #fff0b0, #ffa818, 0.20, 0.5);`],
  ],
  still: [
    ["Dragon Porcelain", `
vec3 c = mix(#d0d8e0, #ffffff, dMirror(dQ(q, 0.028), 1.0) * 0.5 + 0.5);
float n = dVine(q, 0.040, 2.0), u = dVine(q, 0.075, 6.0);
vec3 bl = mix(#0a1c70, #3068e0, dN(dQ(q, 0.2)));
c = mix(c, bl, smoothstep(0.75, 0.55, n));
c = mix(c, bl, smoothstep(0.30, 0.18, u) * 0.75 * smoothstep(0.8, 1.6, n));
vec4 a = dStrew(q.s, 19.0, 0.0, 0.0, 0.38, 0.0, 0.0, 3.0);
c = mix(c, mix(#081450, #e8f0ff, a.x), max(a.z, 0.0));
vec4 d = dStrew(q.s + vec2(6.0, 4.0), 30.0, 17.0, 17.0, 0.24, 0.0, 0.0, 9.0);
c = mix(c, mix(#081450, #f0f4ff, d.x), max(d.z, 0.0));
return dTrim(c, q, 0.1, soft, #ffe0a0, #b08030, 0.22, 0.15);`],
    ["Golden Repair", `
vec4 k = dCells(q);
vec3 a = mix(#0a0c10, #22262e, dMirror(dQ(q, 0.03), 1.1)), b = mix(#c8c0b0, #fffaf0, dN(dQ(q, 0.06))), e = mix(#081a60, #2a5ad8, dF(dQ(q, 0.10)));
vec3 c = k.y < 0.45 ? a : k.y < 0.82 ? b : e;
vec4 p = dStrew(q.s, 9.0, 0.0, 0.0, 0.8, 0.0, 0.0, 4.0);
c = mix(c, #e8f0ff, max(p.z, 0.0) * step(0.82, k.y) * (0.4 + 0.6 * p.x));
c = c * (0.72 + 0.28 * smoothstep(0.0, 0.9, k.x));
c = mix(c, dGold(0.35 + 0.6 * dMirror(dQ(q, 0.09), 1.0)), dLine(k.x, 0.32 + 0.2 * dN(dQ(q, 0.2)), soft));
return dTrim(c, q, 0.2, soft, #ffe8a0, #c08820, 0.21, 0.22);`],
    ["Damascus Blade", `
float d = dDamast(q, 11.0), m = dMirror(dQ(q, 0.026), 1.1);
vec3 c = mix(dSteel(0.55 + 0.4 * m), dSteel(0.08 + 0.2 * m), d);
float s1 = dSlash(q, -12.0, 0.55, 0.0);
vec3 l = mix(#1a0c06, #5a3018, dN(dQ(q, 0.6))) * (0.6 + 0.5 * smoothstep(0.1, 0.35, abs(fract((q.s.x + q.s.y) / 4.0) - 0.5)) * smoothstep(0.1, 0.35, abs(fract((q.s.x - q.s.y) / 4.0) - 0.5)) + 0.1);
c = mix(c, l, smoothstep(-0.1, 0.1, s1));
c = mix(c, dGold(0.35 + 0.6 * m), smoothstep(0.1, -0.1, abs(s1) - 1.3));
return dTrim(c, q, 0.3, soft, #ffe8b0, #806030, 0.20, 0.15);`],
    ["Olympian", `
float v = dMarbled(q, 0.028, 1.0), u = dMarbled(q, 0.06, 5.0);
vec3 c = mix(#c8c4c0, #ffffff, dF(dQ(q, 0.05))) * 0.95;
c = mix(c, #58545c, dSat(v * 0.9) * 0.8);
c = mix(c, dGold(0.65), smoothstep(0.35, 0.6, u) * 0.85);
vec2 g = vec2(fract(q.s.x / 7.0), q.s.y - 12.0 - 0.05 * q.s.x) ;
float y = g.y / 7.0;
float me = step(0.0, y) * step(y, 1.0);
float x = g.x;
float k = 0.0;
if (y > 0.88 || y < 0.12) k = 1.0;
else if (x < 0.13) k = 1.0;
else if (y > 0.62 && x > 0.28) k = 0.0;
if (x > 0.72 && x < 0.86 && y > 0.25) k = 1.0;
if (y > 0.25 && y < 0.38 && x > 0.32 && x < 0.86) k = 1.0;
if (x > 0.32 && x < 0.45 && y > 0.25 && y < 0.65) k = 1.0;
c = mix(c, mix(#101828, dGold(0.65), k), me);
return dTrim(c, q, 0.1, soft, #ffe8a8, #c09030, 0.22, 0.15);`],
    ["Raven Feather", `
vec4 f = dScale(q.s, 8.5, 8.0, 1.35);
float b = dWave(f.w * 17.0 + f.z * 4.0), sh = dSat(f.z * 0.8 + 0.2 * b);
vec3 c = mix(#04040a, dHue(0.55 + 0.25 * f.y + q.up * 0.15) * vec3(0.35, 0.45, 0.8), dP2(sh) * 0.85) * (0.4 + 0.7 * smoothstep(0.0, 0.25, f.x));
c = c + #8090c0 * (dP8(sh) * 0.35);
c = mix(c, #a0a8c0, (1.0 - smoothstep(0.012, 0.03, abs(f.w))) * 0.45);
return dTrim(c, q, 0.4, soft, #c8d0f0, #3040a0, 0.17, 0.35);`],
    ["Round Table", `
float m = dMirror(dQ(q, 0.030), 1.2), n = dN(vec3(q.s.x * 0.08, q.s.y * 0.9, 1.0));
vec2 g = abs(fract(vec2(q.s.x / 26.0, (q.s.y - 6.0) / 26.0)) - vec2(0.5, 0.5));
float qd = step(0.5, fract((floor(q.s.x / 26.0 + 0.0) + floor((q.s.y - 6.0) / 26.0)) * 0.5) * 2.0);
vec3 c = mix(mix(#6a0c18, #d0283a, 0.3 + 0.5 * m), mix(#0c1c5a, #3058c8, 0.3 + 0.5 * m), qd);
c = c * (0.85 + 0.15 * n);
vec4 a = dPic(vec2(fract(q.s.x / 26.0) - 0.5, 0.5 - fract((q.s.y - 6.0) / 26.0)) * 2.6, qd > 0.5 ? 49.0 : 31.0);
c = c * (1.0 - 0.5 * exp(-abs(a.x) * 9.0) * step(-0.9, a.x));
c = mix(c, dGold(0.15 + 0.7 * a.y), smoothstep(0.0, 0.04, a.x));
c = mix(c, dSteel(0.35 + 0.6 * m), smoothstep(0.462, 0.468, max(g.x, g.y)));
return dTrim(c, q, 0.2, soft, #ffe8b0, #a08040, 0.21, 0.18);`],
    ["Obsidian Rune", `
vec3 c = mix(#050508, #1e2028, dForged(q)) + #ffffff * (dP8(dMirror(dQ(q, 0.026), 1.2)) * 0.20);
vec4 r = dStrew(q.s, 11.0, 24.0, 30.0, 0.42, 0.0, 0.0, 6.0);
c = c * (1.0 + min(r.z, 0.0) * 0.6) + #ff3a20 * (max(-r.z, 0.0) * 0.35);
c = mix(c, #ffb090, max(r.z, 0.0));
vec4 k = dCells(q);
c = c + #ff3010 * (exp(-k.x * 4.0) * 0.28);
return dTrim(c, q, 0.3, soft, #ffc8b0, #ff3818, 0.16, 0.50);`],
    ["Samurai Silk", `
float w = dN(dQ(q, 0.05));
vec3 c = mix(#1a0a3a, #48208a, 0.35 + 0.6 * dWave(w * 4.0));
vec4 f = dScale(q.s, 9.0, 4.5, 0.0);
float l = length(vec2(f.w * 9.0, 0.0));
float ring = abs(fract((1.0 - f.x) * 3.0) - 0.5);
c = mix(c, dGold(0.5), smoothstep(0.38, 0.46, ring) * step(0.45, w) * 0.85) + #000000 * l;
vec4 a = dStrew(q.s, 22.0, 0.0, 0.0, 0.30, 0.0, 0.0, 8.0);
c = mix(c * (1.0 + min(a.z, 0.0) * 0.7), dRamp(a.x, #5a0818, #e03048, #ff98a0, #fff0f0), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(9.0, 3.0), 30.0, 19.0, 19.0, 0.18, 0.0, 0.0, 4.0);
c = mix(c * (1.0 + min(b.z, 0.0) * 0.7), dRamp(b.x, #180818, #c02030, #ffe8d8, #ffffff), max(b.z, 0.0));
return dTrim(c, q, 0.1, soft, #ffe0a0, #a040c0, 0.21, 0.22);`],
    ["Minotaur Bronze", `
float m = dMirror(dQ(q, 0.032), 1.3), n = dF(dQ(q, 0.10));
vec3 c = dRamp(0.10 + 0.72 * m, #180a04, #5a3014, #b87a38, #ffe0a0);
c = mix(c, #0a3a34, smoothstep(0.52, 0.72, n) * 0.75);
vec2 g = q.s / 5.0, i = floor(g), f = fract(g);
float k = dH1(i) < 0.5 ? min(abs(f.x - 0.5), 9.0) : abs(f.y - 0.5);
float w = smoothstep(0.17, 0.13, k);
c = c * (1.0 - 0.6 * w) + #ffd890 * (smoothstep(0.03, 0.0, abs(k - 0.18)) * 0.35);
return dTrim(c, q, 0.2, soft, #ffe0a8, #b07030, 0.21, 0.22);`],
    ["Crown Jewels", `
vec4 k = dHex(q.s, 8.5);
float r = length(k.zw), a = fxAngle(k.w, k.z), fc = abs(fract(a / 6.2831853 * 8.0) - 0.5) * 2.0;
vec3 h = k.y < 0.3 ? #e01030 : k.y < 0.55 ? #1040e8 : k.y < 0.8 ? #08a850 : #8a20d0;
float in1 = smoothstep(0.345, 0.335, r);
float ta = smoothstep(0.20, 0.19, r);
float li = dSat(0.45 + 0.8 * dot(k.zw / max(r, 0.01), vec2(-0.5, 0.8)) * (1.0 - ta) + 0.35 * fc * (1.0 - ta) + ta * (0.3 + 1.2 * (k.w - k.z)));
vec3 gem = h * (0.20 + 1.1 * li) + #ffffff * (dP8(li) * 0.75);
vec3 bed = dGold(0.12 + 0.62 * dMirror(dQ(q, 0.05), 1.4)) * (0.6 + 0.5 * smoothstep(0.0, 0.07, k.x));
vec3 c = mix(bed, gem, in1);
c = mix(c, dGold(0.85), dLine(abs(r - 0.37) * 8.5, 0.14, soft));
return dTrim(c, q, 0.3, soft, #fff0b8, #d09020, 0.22, 0.22);`],
  ],
};
