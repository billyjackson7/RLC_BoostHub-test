"use strict";
module.exports = {
  id: "arcade", title: { de: "Spielhalle", en: "Arcade" }, text: { de: "Voxel, Highscores und Bildschirme, die noch glühen.", en: "Voxels, high scores and screens that still glow." }, colours: ["#ffd23f", "#1b1746"],
  moves: [
    ["Voxel Inferno", `
vec3 k = dVoxel(q, 3.6, t, 0.045);
float up = dSat(q.s.y / 62.0), h = dSat(k.x * 1.7 - up * 0.45);
vec3 c = dRamp(h, #14060c, #a81c10, #ff7a18, #fff090);
c = c * (0.80 + 0.35 * k.z) + #ffffff * (max(k.y, 0.0) * 0.38) + min(k.y, 0.0) * 0.45 * c;
return dTrim(c, q, t, soft, #ffe0a0, #ff5010, 0.17, 0.6);`],
    ["Boss Room", `
vec3 k = dVoxel(q, 4.2, t, 0.03);
vec3 c = dRamp(k.x * 0.62, #06040e, #1c1038, #42206a, #9a50d0) + max(k.y, 0.0) * 0.28 * #d0a0ff + min(k.y, 0.0) * 0.05;
vec3 h = dSeat(q, 13.0);
vec4 m = dPic(h.xy, 41.0);
float in1 = step(0.0, m.x), hit = step(0.86, dWave(t * 3.0));
c = c * (1.0 - 0.7 * smoothstep(24.0, 9.0, h.z)) + #ff2050 * (exp(-max(-m.x, 0.0) * 6.0) * step(-0.95, m.x) * 0.8);
c = mix(c, mix(#ff2a55, #ffffff, hit) * (0.75 + 0.35 * m.a), in1);
vec2 g = floor(q.s / 2.1); float p = step(0.965, dH1(g + vec2(floor(t * 30.0), 0.0)));
c = c + #ff60a0 * p * 0.8;
return dTrim(c, q, t, soft, #ffc0d8, #ff2060, 0.17, 0.8);`],
    ["Jackpot", `
vec4 a = dStrew(q.s + vec2(0.0, 54.0 * t), 9.0, 45.0, 45.0, 0.70, t, 0.0, 3.0);
vec3 c = mix(#2a0410, #a01028, dCarbon(q.s, 2.6)) ;
c = c * (1.0 + min(a.z, 0.0) * 0.7);
c = mix(c, dGold(0.02 + 0.66 * a.x + 0.25 * dWave(a.w + 2.0 * t)), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(4.0, 108.0 * t), 13.5, 45.0, 45.0, 0.42, t, 0.0, 8.0);
c = c * (1.0 + min(b.z, 0.0) * 0.8);
c = mix(c, dGold(0.06 + 0.72 * b.x + 0.35 * dP4(dWave(b.w + 2.0 * t))), max(b.z, 0.0));
c = c + #fff8d0 * dStars(q.s, 4.5, t * 2.0, 0.25, 2.0);
return dTrim(c, q, t, soft, #fff4b0, #ffb010, 0.19, 0.5);`],
    ["Hyperlane", `
float z = (q.s.x + 70.0) / 160.0;
float a = abs(q.s.y - 30.0) / (4.0 + 30.0 * z), row = fract(6.0 / (z + 0.16) + 6.0 * t);
float ln = min(abs(fract(a * 3.0) - 0.5), 0.5);
vec3 c = mix(#050212, #1c0838, z);
c = c + dHue(0.62 + 0.30 * z + 0.2 * a) * (smoothstep(0.42, 0.50, ln) * 0.9 + exp(-(0.5 - ln) * 14.0) * 0.45);
c = c + dHue(0.85 - 0.3 * z) * (smoothstep(0.86, 0.96, row) * 0.75 * smoothstep(0.02, 0.2, z));
vec2 g = floor(q.s / 1.8); float s = step(0.955, dH1(g + vec2(-floor(t * 60.0), 0.0) ));
c = c + #ffffff * (s * 0.8);
return dTrim(c, q, t, soft, #ffffff, #7040ff, 0.16, 0.7);`],
    ["Cartridge", `
vec3 k = dWire(q.s, 4.4, 4.0);
float d = dSlash(q, 8.0, 0.55, 0.0), z = abs(fract(d / 52.0) - 0.5) * 52.0 - 14.0;
float px = dH1(floor(q.s / 1.5) + vec2(floor(8.0 * t), 0.0));
vec3 board = mix(#04201a, #0a4a38, dF(dQ(q, 0.1))) + #ffd060 * (dLine(k.x, 0.16, soft) * 0.75) + #a0ffd0 * (exp(-k.x * 1.8) * dP8(dWave(q.p.x / 90.0 + k.y - 2.0 * t)) * 0.8);
vec3 shell = mix(#15151f, #30303e, dCarbon(q.s, 1.2)) + dHue(q.s.y / 40.0 + t) * (step(0.93, px) * 0.65);
vec3 c = mix(shell, board, smoothstep(-0.1, 0.1, z));
c = dSeam(c, z, soft, #fff0a0, #ffa020, 0.24);
return dTrim(c, q, t, soft, #ffe8a0, #20d0a0, 0.16, 0.6);`],
    ["Game Over", `
float tear = step(0.80, dH1(vec2(floor(q.s.y / 2.4), floor(t * 18.0)))) * (dH1(vec2(floor(t * 18.0), floor(q.s.y / 2.4) + 9.0)) - 0.5) * 9.0;
vec2 s = vec2(q.s.x + tear, q.s.y), g = floor(s / 1.7);
float n = dN(vec3(g * 0.09, 1.0) + vec3(0.0, 8.0 * t, 0.0)), r = dH1(g);
vec3 c = mix(#0a0204, #4a0610, step(0.52, n + 0.3 * (r - 0.5))) ;
c = mix(c, #ff2038, step(0.66, n + 0.3 * (r - 0.5)));
c = mix(c, #ffc0b0, step(0.86, n + 0.3 * (r - 0.5)));
c = c * (0.78 + 0.30 * step(0.5, fract(q.s.y * 0.8)));
vec3 h = dSeat(q, 12.5);
vec4 m = dPic(h.xy, 16.0);
c = c * (1.0 - 0.9 * smoothstep(20.0, 9.0, h.z));
c = mix(c, #ff3048 * (0.25 + 0.95 * m.y), step(0.0, m.x)) + #ff1030 * (exp(-max(-m.x, 0.0) * 6.0) * step(-0.95, m.x) * 0.6);
return dTrim(c, q, t, soft, #ffc0c0, #ff1830, 0.16, 0.85);`],
    ["Power-Up", `
float w = fract(length(vec2(q.p.x - 10.0, (q.s.y - 26.0) * 1.2)) / 34.0 - 2.0 * t);
vec3 k = dVoxel(q, 3.0, 0.0, 0.05);
vec3 c = dHue(length(vec2(q.p.x - 10.0, q.s.y - 26.0)) / 120.0 - t) * (0.35 + 0.75 * dP2(1.0 - w));
c = floor(c * 6.0 + 0.5) / 6.0;
c = c * (0.70 + 0.45 * k.z) + max(k.y, 0.0) * 0.30 * #ffffff + min(k.y, 0.0) * 0.12;
vec4 a = dStrew(q.s, 15.0, 42.0, 43.0, 0.26, t, 0.15, 2.0);
c = c * (1.0 + min(a.z, 0.0) * 0.7);
c = mix(c, mix(#e0e8ff, #ffffff, a.x), max(a.z, 0.0));
return dTrim(c, q, t, soft, #ffffff, #ffffff, 0.17, 0.35);`],
    ["CRT Phantom", `
vec3 s = dSmoke(q, t, 0.05, 1.0);
vec2 g = q.s / vec2(0.9, 1.35), f = fract(g);
float lum = dP2(s.y) * 0.8 + dP4(s.z) * 0.7;
vec3 col = dRamp(lum, #020408, #083a5a, #20b0d0, #f0ffff);
vec3 mask = vec3(smoothstep(0.45, 0.2, abs(f.x - 0.17)), smoothstep(0.45, 0.2, abs(f.x - 0.5)), smoothstep(0.45, 0.2, abs(f.x - 0.83)));
vec3 c = col * (0.55 + 0.85 * mask) * (0.55 + 0.55 * sin(f.y * 3.14159));
float roll = exp(-dP2((fract(q.s.y / 70.0 + t) - 0.5) * 9.0));
c = c * (1.0 + 0.9 * roll) + #103040 * roll;
return dTrim(c, q, t, soft, #d8ffff, #20a8d0, 0.17, 0.7);`],
    ["Quest Blade", `
vec3 k = dVoxel(q, 3.2, 0.0, 0.04);
float n = k.x;
vec3 c = n < 0.36 ? #0a2a6a : n < 0.44 ? #2a70d0 : n < 0.50 ? #f0dc98 : n < 0.64 ? #3aa04a : n < 0.74 ? #1c6a38 : #8a90a0;
float wat = step(n, 0.44) * step(0.80, dH1(floor(q.s / 3.2) + vec2(floor(t * 12.0), 0.0)));
c = c * (0.80 + 0.30 * k.z) + #a0e0ff * wat * 0.35 + max(k.y, 0.0) * 0.32 * #ffffff + min(k.y, 0.0) * 0.35 * c;
c = c * 0.72;
vec3 h = dSeat(q, 14.0);
vec4 m = dPic(h.xy, 46.0);
float gl = dP8(dWave((h.x - h.y) * 0.35 - t * 2.0));
c = c * (1.0 - 0.6 * smoothstep(22.0, 8.0, h.z)) + #40c0ff * (exp(-max(-m.x, 0.0) * 6.5) * step(-0.95, m.x) * 0.9);
c = mix(c, dRamp(m.y + 0.3 * gl, #1a1020, #7a5a30, #a0d8ff, #ffffff), step(0.0, m.x));
return dTrim(c, q, t, soft, #fff0b0, #40b0ff, 0.18, 0.5);`],
    ["Glow Stick", `
vec3 c = #07060e + #202038 * (dCarbon(q.s, 1.4) * 0.5);
for (int i = 0; i < 5; i++) {
  float f = float(i);
  float y = 10.0 + f * 11.5 + 5.0 * floor(3.0 * sin(q.s.x * 0.045 + f * 1.3 + 6.2831853 * t) + 0.5) * 0.7;
  float d = abs(q.s.y - y);
  vec3 h = dHue(f * 0.19 + t);
  c = c + h * (exp(-max(d - 1.0, 0.0) * 0.55) * 0.55) + mix(h, #ffffff, 0.6) * dLine(d, 0.75, soft) * (0.8 + 0.3 * dP4(dWave(q.p.x / 70.0 - 2.0 * t + f * 0.2)));
}
return dTrim(min(c, vec3(1.0, 1.0, 1.0)), q, t, soft, #ffffff, #a040ff, 0.16, 0.6);`],
  ],
  still: [
    ["8-Bit Camo", `
vec3 k = dVoxel(q, 3.4, 0.0, 0.040);
float n = k.x;
vec3 c = n < 0.38 ? #14202c : n < 0.52 ? #2a5a78 : n < 0.64 ? #ff4a7a : #ffd84a;
c = c * (0.78 + 0.32 * k.z) + #ffffff * (max(k.y, 0.0) * 0.28) + min(k.y, 0.0) * 0.4 * c;
return dTrim(c, q, 0.1, soft, #ffffff, #ff4a7a, 0.18, 0.20);`],
    ["Brickbreaker", `
vec2 s = vec2(q.s.x + 3.6 * step(0.5, fract(floor(q.s.y / 3.6) * 0.5)), q.s.y), g = s / vec2(7.2, 3.6), i = floor(g), f = fract(g);
float gone = step(0.70, dH1(i + vec2(3.0, 7.0)) + 0.55 * dSat((q.p.x - 5.0) / 90.0));
vec3 h = dHue(i.y * 0.085 + 0.02);
vec2 e = min(f, vec2(1.0, 1.0) - f) * vec2(7.2, 3.6);
float r = min(e.x, e.y);
vec3 br = h * (0.62 + 0.25 * f.y) + #ffffff * (smoothstep(0.55, 0.45, (1.0 - f.y) * 3.6) * 0.30);
br = br * smoothstep(0.05, 0.18, r);
vec3 c = mix(br, #08081a + #2030a0 * (0.35 * dN(dQ(q, 0.05))) + #ffffff * (dStars(q.s, 3.0, 0.1, 0.25, 2.0) * 0.6), gone);
return dTrim(c, q, 0.2, soft, #ffffff, #6040ff, 0.18, 0.25);`],
    ["Coin Hoard", `
vec4 a = dStrew(q.s, 8.0, 45.0, 45.0, 0.95, 0.0, 0.0, 2.0);
vec3 c = dGold(0.05);
c = mix(c, dGold(0.05 + 0.55 * a.x) * (0.6 + 0.5 * a.w), max(a.z, 0.0));
vec4 b = dStrew(q.s + vec2(3.0, 5.0), 9.5, 45.0, 45.0, 0.85, 0.0, 0.0, 7.0);
c = c * (1.0 + min(b.z, 0.0) * 0.8);
c = mix(c, dGold(0.05 + 0.62 * b.x), max(b.z, 0.0));
vec4 e = dStrew(q.s, 13.0, 42.0, 42.0, 0.20, 0.0, 0.0, 9.0);
c = c * (1.0 + min(e.z, 0.0) * 0.8);
c = mix(c, mix(#70081c, #ff5070, e.x), max(e.z, 0.0));
return dTrim(c, q, 0.4, soft, #fff4c0, #e0a010, 0.20, 0.25);`],
    ["Retro Console", `
float y = q.p.y - 10.0 - 0.05 * q.p.x;
vec3 g = mix(#8a8a90, #dcdcd8, 0.6 + 0.4 * dN(dQ(q, 1.4)));
vec3 c = g;
float ri = smoothstep(0.25, 0.40, abs(fract(q.s.x / 2.0) - 0.5));
c = mix(c, g * (0.55 + 0.45 * ri), step(38.0, q.s.y));
c = mix(c, #26262c, smoothstep(0.1, -0.1, abs(y) - 3.4));
c = mix(c, #d02838, dLine(abs(y + 1.4), 0.4, soft));
c = mix(c, #d02838, dLine(abs(y - 1.4), 0.4, soft));
vec3 h = dSeat(q, 11.0);
vec4 m = dPic(h.xy, 47.0);
c = c * (1.0 - 0.45 * exp(-max(-m.x, 0.0) * 9.0) * step(-0.95, m.x));
c = mix(c, dRamp(m.y, #0c0c10, #38383f, #a0a0a8, #ff5a68), smoothstep(0.0, 0.04, m.x));
return dTrim(c, q, 0.3, soft, #3a3a42, #000000, 0.16, 0.0);`],
    ["Scanline Hero", `
vec3 v = dQ(q, 0.034);
float n = floor(dF(v) * 6.0) / 6.0;
vec3 c = dRamp(n * 1.15, #1a0a3a, #6a20c0, #ff40a0, #ffe060);
c = c * (0.55 + 0.55 * smoothstep(0.15, 0.5, abs(fract(q.s.y / 1.5) - 0.5) + 0.12));
float d = dSlash(q, 14.0, 0.0, 0.0);
c = c * (0.9 + 0.2 * step(0.0, d));
return dTrim(c, q, 0.1, soft, #ffffa0, #ff40a0, 0.18, 0.35);`],
    ["Pinball Lounge", `
vec3 c = mix(#0a0c2a, #20308a, dMirror(dQ(q, 0.026), 1.2));
vec4 k = dHex(q.s, 13.0);
float r = length(k.zw) * 13.0;
vec3 h = dHue(k.y);
c = mix(c, h * 0.9, smoothstep(5.0, 4.8, r));
c = mix(c, #ffffff, smoothstep(4.0, 3.8, r));
c = mix(c, h, smoothstep(3.0, 2.8, r));
c = mix(c, #ffffff, smoothstep(1.4, 1.1, length(k.zw * 13.0 - vec2(-0.8, 0.9))));
c = mix(c, dSteel(0.4 + 0.6 * dSat(0.5 + k.w)), dLine(abs(r - 5.2), 0.30, soft));
float d = dVine(q, 0.028, 3.0);
c = mix(c, dSteel(0.85), dLine(abs(d - 1.0), 0.22, soft) * step(5.6, r));
return dTrim(c, q, 0.2, soft, #ffe870, #ff4080, 0.20, 0.35);`],
    ["Tetra Block", `
vec2 g = q.s / 4.0, i = floor(g), f = fract(g);
vec2 b = floor((i + vec2(floor(i.y * 0.5), 0.0)) / vec2(2.0, 2.0));
float r = dH1(b), up = step(q.s.y, 26.0 + 14.0 * dH1(vec2(floor(i.x / 2.0), 4.0)) + 0.12 * (10.0 - q.p.x));
vec3 h = dRamp(fract(r * 3.7), #20c8d8, #8a40e8, #ff7a20, #ffe040);
float bl = f.y > 0.84 || f.x < 0.14 ? 1.35 : f.y < 0.14 || f.x > 0.86 ? 0.50 : 0.92;
vec3 c = mix(#0a0a16 + #2a2a48 * (step(0.94, max(f.x, f.y)) * 0.8), h * bl, up);
return dTrim(c, q, 0.4, soft, #ffffff, #5080ff, 0.18, 0.20);`],
    ["Trophy Room", `
vec3 c = mix(#0a0a10, #282838, dForged(q));
vec4 k = dHex(q.s, 11.0);
vec4 a = dPic(vec2(k.z, -k.w) * 2.5, 40.0 + floor(k.y * 6.99));
c = c * (0.6 + 0.5 * smoothstep(0.0, 0.05, k.x));
vec3 me = k.y < 0.33 ? dGold(0.05 + 0.85 * a.y) : k.y < 0.66 ? dSteel(0.05 + 0.85 * a.y) : dRose(0.05 + 0.85 * a.y);
c = c * (1.0 - 0.6 * exp(-abs(a.x) * 9.0));
c = mix(c, me, smoothstep(0.0, 0.04, a.x));
c = mix(c, dGold(0.55), smoothstep(0.03, 0.015, k.x));
return dTrim(c, q, 0.1, soft, #ffe8a8, #a07828, 0.20, 0.25);`],
    ["Lost Level", `
vec3 k = dVoxel(q, 2.8, 0.0, 0.050);
float n = dN(dQ(q, 0.03));
vec3 c = mix(mix(#3a2a20, #7a5a40, k.x), mix(#1c4a2a, #58b050, k.x), step(0.52, n + 0.2 * (k.z - 0.5))) * (0.75 + 0.35 * k.z);
c = c + #ffffff * (max(k.y, 0.0) * 0.20) + min(k.y, 0.0) * 0.6 * c;
c = mix(c, #50f0ff, step(0.965, k.z));
c = mix(c, #ffc030, step(0.02, k.z) * step(k.z, 0.045));
return dTrim(c, q, 0.2, soft, #ffe090, #60c060, 0.18, 0.18);`],
    ["Pixel Sunset", `
vec2 g = floor(q.s / 2.2) * 2.2;
float x = g.y, di = dH1(floor(q.s / 2.2)) * 7.0;
vec3 c = dRamp(floor((x + di) / 7.0) * 7.0 / 62.0, #1a1040, #c02a70, #ff8a40, #fff080);
c = mix(#2a1a70, c, 0.94);
float w = step(x, 17.0) * step(0.5, fract(floor(q.s.y / 2.2) * 0.5) * 2.0 * 0.5 + 0.5 * dH1(vec2(floor(q.s.x / 6.6), floor(q.s.y / 2.2))));
c = mix(c, #ffd070, w * 0.8 * step(x, 17.0));
c = c * (0.93 + 0.12 * step(0.12, fract(q.s.x / 2.2)) * step(0.12, fract(q.s.y / 2.2)));
return dTrim(c, q, 0.3, soft, #ffe8c0, #ff5a80, 0.18, 0.30);`],
  ],
};
