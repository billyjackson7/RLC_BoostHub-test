"use strict";
module.exports = {
  id: "arctic", title: { de: "Arktis", en: "Arctic" }, text: { de: "Eis, Schnee und Polarlicht.", en: "Ice, snow and northern lights." }, colours: ["#8fd8ff", "#0e2a44"],
  moves: [
    ["Absolute Zero", `
dC k = dFacet(q, t, #020a18, #0a5aa0, #40d0ff, #f0ffff);
vec4 z = dCells(q);
float n = dF(dQ(q, 0.16));
vec3 c = k.col * 0.85 + #0a3a60 * (n * 0.45);
c = c + #b0f4ff * (exp(-z.z * 7.0) * 0.30 * (0.3 + n)) + #ffffff * (dLine(z.x, 0.05, soft) * 0.55);
c = c + #60d8ff * (dLine(k.rim, 0.07, soft) * (0.4 + 0.7 * dP4(dWave(k.id - t * 2.0))));
c = c + #ffffff * (dStars(q.s, 2.3, t, 0.18, 2.0) * 0.9);
return dTrim(c, q, t, soft, #f0ffff, #30b8ff, 0.16, 0.8);`],
    ["Polar Lights", `
vec3 c = mix(#020814, #061a30, dSat(q.s.y / 60.0)) + #ffffff * (dStars(q.s, 2.8, t, 0.35, 2.0) * 0.9);
for (int i = 0; i < 4; i++) {
  float f = float(i);
  vec2 a = dCurtain(q, t, f * 1.7 + 0.6);
  vec3 k = mix(mix(#20ff9a, #20d0e0, dWave(f * 0.31)), #b040ff, dSat(a.y * 1.3));
  c = c + k * a.x * 0.85;
}
float w = dF(vec3(q.p.x * 0.05, 3.0, q.p.z * 0.05));
float peak = q.p.y - 6.0 - 10.0 * w + 0.10 * q.az;
c = mix(c, mix(#02060e, #9ad0e0, smoothstep(-1.5, -0.2, peak) * smoothstep(0.35, 0.65, dN(dQ(q, 0.3)))), smoothstep(0.2, -0.2, peak) * step(q.up, 0.55));
return dTrim(c, q, t, soft, #d0fff0, #20e0a0, 0.15, 0.8);`],
    ["Frostbite Fang", `
vec3 s = dSmoke(q, t, 0.045, 1.0);
vec3 c = dRamp(s.y * 0.7 + 0.35 * dP4(s.z), #030812, #0c2a4a, #2f7ab0, #c8f0ff);
vec3 h = dSeat(q, 13.5);
vec4 m = dPic(h.xy, 14.0);
float eye1 = smoothstep(0.86, 0.96, m.y);
float in1 = smoothstep(0.0, 0.03, m.x);
c = c * (1.0 - 0.75 * smoothstep(24.0, 9.0, h.z)) + #40b8ff * (exp(m.x * 7.0) * step(m.x, 0.0) * step(-0.95, m.x) * 0.8);
vec3 ice = mix(dSteel(m.y * 0.85 + 0.12), #a8e8ff, 0.30) * (0.8 + 0.3 * dN(dQ(q, 0.5)));
c = mix(c, ice + #60d0ff * (m.z * 0.35), in1);
c = mix(c, #e8ffff, eye1 * in1) + #30c0ff * (eye1 * in1 * (0.3 + 0.7 * dWave(2.0 * t)));
c = c + #ffffff * (dStars(q.s + vec2(30.0 * t, 0.0), 3.0, t, 0.2, 4.0));
return dTrim(c, q, t, soft, #e0faff, #2898f0, 0.15, 0.8);`],
    ["Cryostasis", `
vec4 k = dCells(q);
vec3 v = dQ(q, 0.05);
float deep = dF(v + vec3(k.y * 3.0, k.y * 5.0, 0.0) + dRound(t, 0.0, 0.3));
vec3 c = dRamp(deep * 0.9, #02101e, #0a4a70, #28a0c8, #d8ffff);
c = c * (0.65 + 0.6 * k.y) + #ffffff * (dP8(1.0 - dSat(abs(deep - 0.62) * 6.0)) * 0.35);
c = c + #e8ffff * (exp(-k.x * 2.6) * 0.55 + dLine(k.z, 0.03, soft) * 0.22);
float frost = dN(dQ(q, 0.9)) * smoothstep(1.8, 0.0, k.x);
c = mix(c, #f4ffff, dSat(frost * 1.3 - 0.35));
float bub = dHex(q.s + vec2(0.0, -7.5 * 3.0 * 0.0), 3.0).x;
c = c + #a0f0ff * (dP4(dWave(q.p.x / 160.0 - t)) * 0.30);
return dTrim(c, q, t, soft, #ffffff, #50c8f0, 0.17, 0.65);`],
    ["Blizzard King", `
vec3 a = dSmoke(q, t, 0.05, 2.0), b = dSmoke(q, t, 0.12, 3.0);
vec3 c = dRamp(a.x * 0.7 + b.x * 0.35, #0a1420, #35566e, #9cc4d8, #ffffff);
vec4 f = dStrew(q.s + vec2(68.0 * t, 0.0), 8.5, 8.0, 10.0, 0.45, t, 0.4, 2.0);
c = c * (1.0 + min(f.z, 0.0) * 0.35);
c = mix(c, #ffffff, max(f.z, 0.0) * 0.95);
vec4 g = dStrew(q.s * 1.0 + vec2(56.0 * t, 3.0), 14.0, 8.0, 10.0, 0.42, t, 0.3, 7.0);
c = mix(c * (1.0 + min(g.z, 0.0) * 0.5), mix(#bfeaff, #ffffff, g.x), max(g.z, 0.0));
float d = dSlash(q, -20.0, 0.55, 12.0);
c = mix(c, #061a30 + #2060a0 * b.x, smoothstep(0.0, 12.0, d) * (1.0 - max(max(f.z, g.z), 0.0)));
return dTrim(c, q, t, soft, #ffffff, #70c0f0, 0.17, 0.6);`],
    ["Glacier Heart", `
vec3 m = dMarble(q, t, 0.034, soft);
vec3 c = mix(#03182c, #1a90c0, dP2(m.x));
c = mix(c, #e8fcff, smoothstep(0.72, 0.95, m.x) * 0.85);
c = c + #70e8ff * (m.z * 0.65);
c = mix(c, dSteel(0.75), m.y * 0.6);
vec4 k = dCells(q);
c = c + #ffffff * (exp(-k.z * 9.0) * 0.18);
return dTrim(c, q, t, soft, #ffffff, #30c0f0, 0.16, 0.75);`],
    ["Snow Leopard", `
vec4 k = dCells(q);
float spot = smoothstep(0.55, 0.75, k.z) , hole1 = smoothstep(1.35, 1.6, k.z + 0.3 * k.w);
float fur = dN(vec3(q.s.x * 0.10, q.s.y * 1.3, 2.0)) * 0.6 + dN(vec3(q.s.x * 0.3, q.s.y * 3.0, 5.0)) * 0.4;
vec3 base = mix(#8fa0ae, #f4f8fa, fur * 0.7 + 0.35 * dSat(q.up * 0.5 + 0.4));
float gap = smoothstep(0.32, 0.45, dH1(vec2(floor(k.w * 97.0), floor(fxAngle(q.s.y - 3.0 * k.w, q.s.x) * 9.0))));
vec3 c = mix(base, #12161c, spot * (1.0 - hole1) * (0.75 + 0.25 * gap));
c = mix(c, #7fa2b8, hole1 * 0.55);
float run = dP8(dWave(q.p.x / 140.0 - t + 0.12 * k.w));
c = c + #30c8ff * (run * spot * 0.9) + #b0f0ff * (run * 0.25);
return dTrim(c, q, t, soft, #ffffff, #40b0f0, 0.17, 0.7);`],
    ["Icebreaker", `
float d = dSlash(q, 20.0, 0.8, 0.0);
float z = abs(fract(d / 60.0) - 0.5) * 60.0 - 15.0;
dC k = dFacet(q, t, #041424, #1878b8, #90ecff, #ffffff);
float w = dCarbon(q.s, 1.5);
vec3 dark1 = #0c1218 + #40505e * (w * 0.35) + #2090d0 * (dRun(q, t, 1.0) * 0.12);
vec3 c = mix(dark1, k.col + #a0f0ff * (dLine(k.rim, 0.06, soft) * 0.8), smoothstep(-0.1, 0.1, z));
c = dSeam(c, z, soft, #ffffff, #20a8f0, 0.28);
c = mix(c, #30c0ff, dLine(abs(z + 2.2), 0.10, soft));
return dTrim(c, q, t, soft, #e0ffff, #20a0f0, 0.14, 0.65);`],
    ["Winter Spirit", `
vec3 s = dSmoke(q, t, 0.04, 1.0);
float r = dP4(s.z);
vec3 c = dRamp(s.y * 0.5 + r * 0.65, #04060e, #1a2a5a, #7a9ae8, #ffffff);
vec4 f = dStrew(q.s, 11.0, 8.0, 10.0, 0.50, t, 0.5, 5.0);
c = c * (1.0 + min(f.z, 0.0) * 0.6) + #a8d0ff * (max(-f.z, 0.0) * 0.30);
c = mix(c, mix(#90b8ff, #ffffff, 0.4 + 0.6 * dWave(f.w + 2.0 * t)), max(f.z, 0.0));
c = c + #ffffff * dStars(q.s, 3.0, t, 0.2, 9.0);
return dTrim(c, q, t, soft, #f0f4ff, #6a8aff, 0.16, 0.8);`],
    ["Frozen Lightning", `
vec4 k = dCells(q);
vec3 c = mix(#04101c, #0f3a58, dF(dQ(q, 0.09))) * (0.6 + 0.6 * k.y);
float b1 = dBolt(q, t, 0.040, soft, 1.0), b2 = dBolt(q, t + 0.37, 0.075, soft, 4.0);
c = c + #40b0ff * b1 * 0.8 + #ffffff * (b1 * b1 * 0.7) + #80e0ff * (b2 * 0.7);
c = c + #90e8ff * (exp(-k.x * 3.2) * (0.25 + 0.6 * b1));
return dTrim(c, q, t, soft, #ffffff, #40b0ff, 0.15, 0.95);`],
  ],
  still: [
    ["Ice Queen", `
vec4 k = dCells(q);
float n = dF(dQ(q, 0.07));
vec3 c = dRamp(n, #5a7ab0, #a8d0f0, #e8f8ff, #ffffff) * (0.60 + 0.35 * k.y);
c = c + #ffffff * (exp(-k.z * 6.0) * 0.25);
vec4 f = dStrew(q.s, 14.0, 8.0, 10.0, 0.40, 0.0, 0.0, 3.0);
c = mix(c * (1.0 + min(f.z, 0.0) * 0.55), dSteel(0.80), max(f.z, 0.0));
c = mix(c, #3a5aa0, dLine(k.x, 0.08, soft) * 0.6);
return dTrim(c, q, 0.1, soft, #ffffff, #60a0e0, 0.21, 0.35);`],
    ["Nordic Knit", `
vec2 g = floor(q.s / 1.15), f = fract(q.s / 1.15);
float row = g.y - 24.0 * floor(g.y / 24.0), x = g.x - 14.0 * floor(g.x / 14.0);
float a = abs(x - 7.0), on = 0.0;
if (row < 9.0) { float r = row - 4.0;
on = (abs(r) < 0.5 || a < 0.5 || abs(a - abs(r)) < 0.5) && a < 5.5 ? 1.0 : 0.0;
} else if (row < 11.0) on = 0.0;
else if (row < 12.0) on = 1.0;
else if (row < 16.0) on = abs(a - 2.0 * (row - 12.0)) < 1.2 ? 1.0 : 0.0;
else if (row < 17.0) on = 1.0;
else if (row > 19.0 && row < 22.0) on = fract(g.x * 0.25) < 0.5 ? 1.0 : 0.0;
float st = 0.70 + 0.35 * sin((f.x + abs(f.y - 0.5)) * 6.2831);
vec3 c = mix(#14305c, #f4f4f0, on);
c = mix(c, #c82838, row > 11.0 && row < 17.0 ? 1.0 - on : 0.0) * st;
return dTrim(c, q, 0.2, soft, #ffffff, #5080c0, 0.20, 0.15);`],
    ["Permafrost", `
float n = dF(dQ(q, 0.05)), v = dMarbled(q, 0.036, 3.0), u = dMarbled(q, 0.08, 7.0);
vec3 c = dRamp(n, #04121e, #0f4460, #3f98b8, #c8f0f8);
c = mix(c, #ffffff, dSat(v * 1.2));
c = c + #a0e8ff * (u * 0.35);
return dTrim(c, q, 0.3, soft, #ffffff, #40a8d0, 0.18, 0.40);`],
    ["Arctic Camo", `
vec4 k = fxPoint1(q.uv);
float id = dH1(floor(k.rg * 255.0));
vec4 z = dCells(q);
vec3 c = id < 0.3 ? #f2f6f8 : id < 0.55 ? #b8c8d2 : id < 0.8 ? #6c8494 : #223542;
c = c * (0.88 + 0.16 * dN(dQ(q, 0.5))) * (0.92 + 0.08 * k.a);
float r = fxMap1(q.uv).b;
c = mix(c, #ff5a20, dLine(r * r * 6.0, 0.05, soft) * step(0.86, dH1(vec2(id, 4.0))) );
return dTrim(c, q, 0.1, soft, #ff7a30, #ff5010, 0.14, 0.12) + #000000 * z.x;`],
    ["Star Sapphire", `
dC k = dFacet(q, 0.35, #020820, #1030b0, #3088ff, #e0f0ff);
vec3 c = k.col + #80b0ff * (dP8(dMirror(dQ(q, 0.045), 1.2)) * 0.35);
c = mix(c, dSteel(0.45 + 0.5 * k.id), dLine(k.rim, 0.12, soft));
return dTrim(c, q, 0.2, soft, #ffffff, #2060ff, 0.19, 0.45);`],
    ["Frosted Steel", `
float g = dN(vec3(q.s.x * 0.06, q.s.y * 1.6, 1.0)), m = dMirror(dQ(q, 0.028), 1.2), fr = smoothstep(0.42, 0.62, dN(dQ(q, 0.045)) + 0.35 * (dN(dQ(q, 0.4)) - 0.5) + 0.25 * exp(-q.e * 0.5));
vec3 c = dSteel(0.15 + 0.6 * m + 0.15 * g);
vec4 z = dCells(q);
vec3 ice = mix(#a8dcf4, #ffffff, dN(dQ(q, 0.9))) * (0.75 + 0.3 * smoothstep(0.0, 0.3, z.z));
c = mix(c, ice, fr * 0.9);
return dTrim(c, q, 0.4, soft, #f0fcff, #50a8e0, 0.18, 0.35);`],
    ["Penguin Suit", `
float b = q.p.y - 9.0 - 4.0 * sin(q.p.x * 0.05) , n = dN(vec3(q.s.x * 0.2, q.s.y * 0.7, 1.0));
vec3 coat = #07090e + #3a4458 * (dMirror(dQ(q, 0.03), 1.1) * 0.55);
vec3 c = mix(mix(#c8d0d8, #ffffff, n), coat, smoothstep(-0.1, 0.1, b));
float o = exp(-dP2((q.p.x - 40.0) / 16.0)) * smoothstep(9.0, 0.0, abs(b - 3.0));
c = mix(c, mix(#ff7a10, #ffe040, dSat(o)), smoothstep(0.35, 0.8, o));
c = mix(c, dGold(0.7), dLine(abs(b), 0.28, soft));
return dTrim(c, q, 0.1, soft, #ffd070, #ff9020, 0.18, 0.18);`],
    ["Aurora Marble", `
vec3 m = dMarble(q, 0.3, 0.030, soft);
float v = dMarbled(q, 0.035, 2.0);
vec3 c = dRamp(m.x * 0.9, #061226, #0f5a6a, #30e0a0, #e0ffe8);
c = mix(c, #7030d0, smoothstep(0.5, 0.8, dN(dQ(q, 0.03))) * 0.65);
c = mix(c, #ffffff, v * 0.55);
c = mix(c, dSteel(0.8), m.y * 0.7);
return dTrim(c, q, 0.3, soft, #e8fff8, #30c0b0, 0.19, 0.40);`],
    ["Whiteout Stripe", `
float n = dN(vec3(q.p.x * 0.05, q.s.y * 0.20 + 1.6 * dN(dQ(q, 0.05)), 1.0));
float r = dWave(n * 5.0);
vec3 c = mix(#8fb4d0, #ffffff, smoothstep(0.1, 0.8, r)) * (0.82 + 0.15 * dN(dQ(q, 0.7)));
float d = dSlash(q, 0.0, 0.7, 0.0), z = abs(d) - 9.0;
vec3 k = #0a1220 + #405070 * (dCarbon(q.s, 1.6) * 0.5);
c = mix(c, k, smoothstep(0.1, -0.1, z));
c = mix(c, #20c8ff, dLine(abs(z), 0.32, soft));
c = mix(c, #20c8ff, dLine(abs(z - 1.6), 0.10, soft));
return dTrim(c, q, 0.2, soft, #ffffff, #30b0f0, 0.18, 0.25);`],
    ["Mammoth Ivory", `
float v = dMarbled(q, 0.05, 5.0), n = dN(vec3(q.s.x * 0.05, q.s.y * 0.5, 1.0));
vec3 c = mix(#b89a70, #fff4dc, 0.35 + 0.65 * n);
c = mix(c, #4a3018, dSat(v * 0.9) * 0.75);
vec4 k = dHex(q.s, 12.0);
vec4 a = dPic(k.zw * 2.4, 31.0);
c = mix(c, #2a1a10, smoothstep(0.0, 0.05, a.x) * (1.0 - a.y * 0.5) * 0.85);
c = mix(c, dGold(0.5), smoothstep(0.035, 0.02, k.x));
return dTrim(c, q, 0.4, soft, #ffe0a0, #a07030, 0.21, 0.20);`],
  ],
};
