"use strict";
module.exports = {
  id: "volcano", title: { de: "Vulkan", en: "Volcano" }, text: { de: "Glut, Asche und Lava, die noch fliesst.", en: "Embers, ash and lava that still flows." }, colours: ["#ff6a2b", "#2a0d0a"],
  moves: [
    ["Molten Core", `
vec4 k = dCells(q);
float heat = dSat(dN(dQ(q, 0.035) + dRound(t, 0.0, 0.7)) * 1.5 - 0.25) * (0.7 + 0.5 * dWave(q.p.x / 150.0 - 2.0 * t));
float v = dVeins(k, heat, soft);
float rock = dF(dQ(q, 0.35));
vec3 c = mix(#0b0808, #2b2220, rock * (0.35 + 0.65 * k.y)) + #ffffff * (dP8(rock) * 0.25);
c = c * (0.55 + 0.45 * smoothstep(0.2, 1.4, k.x));
c = c + #a81c00 * (exp(-k.x * 0.75) * heat * 0.95);
c = max(c, dRamp(v * (0.72 + 0.4 * heat), #000000, #c41e00, #ff7a10, #fff2b0));
return dTrim(c, q, t, soft, #ffb050, #ff3c00, 0.16, 0.95);`],
    ["Ember Wraith", `
vec3 s = dSmoke(q, t, 0.052, 1.0);
vec3 h = dRotSeat(dSeat(q, 13.0), 6.2831853 * t);
float r = h.z, a = fxAngle(h.y, h.x);
float sw = dWave(a / 6.2831853 * 2.0 + r * 0.11 - 0.0) * smoothstep(17.0, 6.0, r);
float d = dSat(s.y * 0.75 + s.z * s.z * 0.55 + sw * 0.55 - 0.14);
vec3 c = dRamp(d, #0a0304, #6e0a08, #f04410, #ffe08a);
c = mix(c, #060102, smoothstep(6.4, 5.2, r));
c = c + #ffb060 * (exp(-dP2((r - 6.4) * 1.3)) * 0.95) + #ff3000 * (exp(-max(r - 6.4, 0.0) * 0.35) * 0.35);
c = c + #ffcf80 * dStars(q.s + vec2(40.0 * t, 0.0), 4.0, t, 0.22, 3.0);
return dTrim(c, q, t, soft, #ffd090, #ff4a08, 0.15, 0.9);`],
    ["Phoenix Plume", `
vec4 f = dScale(vec2(q.s.x + 3.0 * sin(q.s.y * 0.05), q.s.y), 8.5, 7.5, 1.35);
float quill = 1.0 - smoothstep(0.02, 0.05, abs(f.w));
float barb = dWave(f.w * 13.0 + f.z * 3.0);
float run = dP4(dWave(q.p.x / 95.0 + f.y * 0.16 + t));
float tail = dSat((22.0 - q.p.x) / 70.0 + 0.32);
vec3 c = dRamp(f.z * 0.62 + 0.30 * tail + 0.10 * barb + run * 0.35, #2a0308, #9c0f12, #f2551a, #ffd66a);
c = c * (0.45 + 0.75 * smoothstep(0.0, 0.32, f.x));
c = mix(c, dGold(0.45 + 0.5 * run), smoothstep(0.10, 0.02, f.x) * 0.85 + quill * 0.5);
c = c + #ff7a20 * (run * 0.45 * smoothstep(0.0, 0.3, f.x));
return dTrim(c, q, t, soft, #ffe0a0, #ff5a10, 0.17, 0.7);`],
    ["Obsidian Edge", `
dC k = dFacet(q, t, #060508, #3a0a08, #7a1408, #ffb080);
float heat = 0.35 + 0.65 * dP4(dWave(q.p.x / 140.0 + 0.2 * k.id - t));
vec3 c = k.col * 0.75 + #ffffff * (dP4(k.sheen) * 0.25);
c = c + #ff3a00 * (exp(-k.rim * 2.6) * heat * 0.8);
c = mix(c, dRamp(0.55 + 0.5 * heat, #000000, #ff3a00, #ff9020, #fff0b0), dLine(k.rim, 0.07, soft));
return dTrim(c, q, t, soft, #ffc070, #ff4000, 0.14, 0.75);`],
    ["Hellfire Rising", `
float up = dSat((q.p.y + 8.0) / 46.0);
vec3 v = vec3(q.p.x * 0.055, q.p.y * 0.05 - 8.0 * t, q.p.z * 0.07);
float w = dN(v * 1.2) - 0.5;
float f = dF(v * vec3(1.6, 0.9, 1.6) + vec3(w * 1.6, 0.0, w));
float g = dF(v * vec3(3.2, 2.0, 3.2) + vec3(-w, w * 2.0, 2.0));
float h = f * 1.05 + g * 0.35 - up * 0.72 + 0.10;
vec3 c = mix(#070405, #1c0a08, dN(dQ(q, 0.12)));
c = mix(c, #7d0a04, smoothstep(0.30, 0.42, h));
c = mix(c, #f03a08, smoothstep(0.42, 0.50, h));
c = mix(c, #ff9a1c, smoothstep(0.52, 0.60, h));
c = mix(c, #fff0a8, smoothstep(0.64, 0.80, h));
c = c + #ff5a10 * (exp(-abs(h - 0.42) * 26.0) * 0.55);
c = c + #ffb050 * dStars(q.s + vec2(0.0, -48.0 * t), 4.0, t, 0.20, 4.0);
return dTrim(c, q, t, soft, #ffbe60, #ff4208, 0.15, 0.8);`],
    ["Ash and Gold", `
vec3 m = dMarble(q, t, 0.036, soft);
float g = dF(dQ(q, 0.3));
vec3 c = mix(#0c0b0d, #3b3637, m.x * 0.8 + 0.25 * g);
c = mix(c, dGold(0.35 + 0.5 * m.x + 0.3 * dRun(q, t, 1.0)), dSat(m.y));
c = mix(c, dRamp(0.5 + 0.5 * dWave(q.p.x / 90.0 - t), #a02000, #ff5a10, #ffa030, #fff0b0), dP2(m.z));
c = c + #ff4a00 * (m.z * 0.30);
return dTrim(c, q, t, soft, #ffe0a0, #e87010, 0.17, 0.5);`],
    ["Dragonhide", `
vec4 f = dScale(q.s, 7.0, 5.2, 1.5708);
float breath = 0.5 + 0.5 * sin(6.2831853 * (t * 2.0 - q.p.x / 200.0));
float hot = smoothstep(0.62, 1.0, f.y + 0.35 * dN(dQ(q, 0.05) + dRound(t, 1.0, 0.5)));
vec3 c = mix(#12060a, #5a1016, f.z) * (0.55 + 0.75 * f.y);
c = c + #ff8a50 * (dP4(f.z) * 0.35 * smoothstep(0.05, 0.4, f.x));
c = mix(c, dRamp(0.45 + 0.5 * breath, #400000, #d02000, #ff7a10, #ffe080), hot * smoothstep(0.02, 0.3, f.x) * 0.9);
c = c * smoothstep(-0.05, 0.12, f.x) + #ff3a00 * (exp(-f.x * 22.0) * (0.35 + 0.9 * breath));
c = mix(c, dGold(0.4 + 0.5 * f.z), smoothstep(0.03, 0.06, f.x) * smoothstep(0.13, 0.08, f.x) * 0.7);
return dTrim(c, q, t, soft, #ffc878, #ff4a08, 0.17, 0.8);`],
    ["Pyroclast", `
vec3 s = dSmoke(q, t, 0.042, 1.0), u = dSmoke(q, t, 0.095, 1.0);
float d = s.x * 0.65 + u.x * 0.42;
vec3 c = dRamp(smoothstep(0.30, 0.80, d), #0a0809, #292224, #6d5f5c, #cbb9ae);
c = c * (0.55 + 0.75 * u.x);
float in1 = smoothstep(0.52, 0.30, d);
c = c + dRamp(in1 * 1.1, #000000, #9a1600, #ff5a10, #ffd070) * in1;
float b = dBolt(q, t, 0.045, soft, 1.0);
c = c + #ffb0a0 * b * 0.9 + #ff3010 * (b * b * 0.3);
return dTrim(c, q, t, soft, #ffb070, #ff3a08, 0.15, 0.75);`],
    ["Lava Lamp", `
vec3 v = dQ(q, 0.045) + vec3(0.0, -8.0 * t, 0.0);
float n = dN(v * 0.8 + dRound(t, 0.0, 0.5)) * 0.7 + dN(v * vec3(1.7, 0.85, 1.7) + dRound(t, 3.0, 0.4)) * 0.45;
float b = smoothstep(0.60, 0.66, n), in1 = dSat((n - 0.60) * 4.0);
vec3 c = mix(#16021c, #4a0630, dSat(q.p.y / 40.0 + 0.3)) + #ff2a50 * (exp(-max(0.62 - n, 0.0) * 14.0) * 0.55);
vec3 w = dRamp(in1 * 0.9 + 0.12, #b00e3a, #ff3a30, #ff9a2a, #ffe89a);
c = mix(c, w, b);
c = c + #ffffff * (dP8(dSat(1.0 - abs(in1 - 0.62) * 4.0)) * 0.35 * b) + #ffd060 * (exp(-abs(n - 0.625) * 90.0) * 0.6);
return dTrim(c, q, t, soft, #ffd0a0, #ff3a60, 0.16, 0.8);`],
    ["Forgeborn", `
float d = q.s.x - 0.75 * q.s.y + 6.0 * dN(dQ(q, 0.05));
float cut = abs(fract(d / 46.0) - 0.5) * 46.0 - 8.5;
float n = dN(vec3(q.s.x * 0.06, q.s.y * 0.9, 1.0)), m = dMirror(dQ(q, 0.03) + dRound(t, 0.0, 0.3), 1.4);
vec3 steel = dSteel(0.10 + 0.55 * m + 0.22 * n);
float dam = smoothstep(0.35, 0.65, dWave(q.s.y * 0.30 + 3.2 * dN(dQ(q, 0.09)) + 1.4 * dN(dQ(q, 0.25))));
steel = steel * (0.62 + 0.45 * dam);
vec4 k = dCells(q);
float heat = 0.45 + 0.55 * dWave(q.p.x / 80.0 - 2.0 * t);
vec3 fire = max(#1a0504, dRamp(dVeins(k, heat, soft) * 0.6 + 0.42 * dN(dQ(q, 0.08) + vec3(8.0 * t, 0.0, 0.0)), #300500, #c82800, #ff8a18, #fff2b8));
vec3 c = mix(fire, steel, smoothstep(-0.05, 0.1 * soft + 0.1, cut));
c = mix(c, #ffe0a0, dLine(abs(cut), 0.22, soft)) + #ff4a00 * (exp(-max(cut, 0.0) * 0.8) * step(0.0, cut) * 0.7);
return dTrim(c, q, t, soft, #ffd8a0, #ff5a10, 0.15, 0.6);`],
  ],
  still: [
    ["Cold Lava", `
vec4 k = dCells(q);
float n = dF(dQ(q, 0.22)), rope = dWave(dN(dQ(q, 0.05)) * 9.0 + q.s.x * 0.05);
vec3 c = mix(#0a0a0c, #45464c, n * 0.6 + rope * 0.4) * (0.6 + 0.5 * smoothstep(0.0, 0.8, k.x));
c = c + #c0c8d8 * (dP8(rope) * 0.18);
c = c + #ff4a10 * (exp(-k.x * 5.0) * smoothstep(0.45, 0.8, dN(dQ(q, 0.035))) * 1.2);
return dTrim(c, q, 0.1, soft, #ffb070, #ff4a10, 0.16, 0.45);`],
    ["Damascus Red", `
float d = dDamast(q, 9.0), m = dMirror(dQ(q, 0.03), 1.1);
vec3 c = mix(dRamp(0.15 + 0.5 * m, #16020a, #7a0c18, #e03a30, #ffc8b0), #0c0a0c, d * 0.88);
c = c + #ff8060 * (exp(-abs(d - 0.5) * 9.0) * 0.18);
return dTrim(c, q, 0.2, soft, #ffe0b0, #d02820, 0.20, 0.35);`],
    ["Fire Opal", `
vec4 k = dCells(q);
float n = dN(dQ(q, 0.10) + vec3(k.w * 5.0, k.y * 3.0, 0.0));
vec3 c = dRamp(n, #3a0406, #e02a10, #ff8a20, #ffe070);
c = mix(c, dHue(k.w + n * 0.6), smoothstep(0.55, 0.75, k.w) * 0.55) * (0.6 + 0.5 * k.y);
c = c + #ffffff * (dP8(dMirror(dQ(q, 0.05), 1.5)) * 0.55) + #ffd080 * (exp(-k.z * 7.0) * 0.25);
return dTrim(c, q, 0.3, soft, #fff0c0, #ff6010, 0.18, 0.40);`],
    ["Scorched Bronze", `
float m = dMirror(dQ(q, 0.032), 1.4), n = dF(dQ(q, 0.09));
vec3 c = dRamp(0.12 + 0.75 * m, #1a0a06, #6a3018, #d08048, #ffe0b8);
c = mix(c, mix(#0a2024, #38a090, n), smoothstep(0.55, 0.68, n + 0.2 * dSat(-q.up)) * 0.8);
c = c * (0.6 + 0.4 * smoothstep(0.25, 0.45, n));
return dTrim(c, q, 0.4, soft, #ffd8a8, #c06030, 0.20, 0.28);`],
    ["Magma Tiger", `
float s = 0.5 + 0.5 * sin(q.s.x * 0.16 + 5.5 * dN(vec3(q.s.x * 0.04, q.s.y * 0.04, 1.0)) + q.s.y * 0.03), st = smoothstep(0.60, 0.70, s + 0.22 * dN(dQ(q, 0.14)) - 0.08);
vec3 c = mix(#0d0b0c + #302a2a * dForged(q), dRamp(0.35 + 0.6 * dN(dQ(q, 0.07)), #600800, #e02808, #ff8a18, #fff0a0), st);
c = c + #ff3a08 * (exp(-abs(s + 0.22 * dN(dQ(q, 0.14)) - 0.73) * 14.0) * 0.55);
return dTrim(c, q, 0.1, soft, #ffd090, #ff4808, 0.17, 0.55);`],
    ["Garnet Cut", `
dC k = dFacet(q, 0.15, #14020a, #7a0820, #ff3048, #ffd0d0);
vec3 c = k.col + #ff8090 * (dP8(dMirror(dQ(q, 0.045), 1.3)) * 0.25);
c = mix(c, dRose(0.55 + 0.4 * k.id), dLine(k.rim, 0.12, soft));
return dTrim(c, q, 0.2, soft, #ffe0d0, #e02040, 0.19, 0.40);`],
    ["Ashen Samurai", `
vec2 g = q.s / vec2(4.2, 6.4), f = fract(g);
float row = floor(g.y), lace = smoothstep(0.30, 0.24, abs(f.x - 0.5)) * step(0.30, f.y) * step(f.y, 0.92);
vec3 pl = mix(#08080a, #34343c, smoothstep(0.0, 0.9, f.y)) + #ffffff * (dP8(1.0 - abs(f.y - 0.82)) * 0.25);
vec3 c = mix(pl, mix(#7a0c10, #e83028, dWave(q.s.y * 0.8 + q.s.x * 0.5) * 0.5 + 0.4), lace * step(0.5, fract(row * 0.5) * 2.0 + step(0.5, dN(dQ(q, 0.03))) * 0.0));
c = c * (0.45 + 0.55 * smoothstep(0.0, 0.10, f.y));
c = mix(c, dGold(0.65), smoothstep(0.045, 0.02, abs(f.y - 0.03)));
return dTrim(c, q, 0.3, soft, #ffe0a0, #c02020, 0.21, 0.28);`],
    ["Sulphur", `
vec4 k = dCells(q);
float n = dF(dQ(q, 0.12));
vec3 c = mix(#6a5a08, #fff050, n * 0.8 + 0.2 * k.w) * (0.55 + 0.55 * smoothstep(0.0, 0.7, k.z));
float d = smoothstep(0.42, 0.55, dN(dQ(q, 0.032)));
c = mix(c, mix(#0b0b0e, #2c2a30, n), d);
c = c + #ff7a10 * (exp(-abs(d - 0.5) * 6.0) * 0.6);
return dTrim(c, q, 0.4, soft, #ffffa0, #f0a010, 0.18, 0.40);`],
    ["Phoenix Lacquer", `
vec3 c = mix(#0c0406, #300a10, dMirror(dQ(q, 0.03), 1.0));
vec4 f = dScale(vec2(q.s.x + 2.5 * sin(q.s.y * 0.07), q.s.y), 9.0, 8.0, 1.35);
float fa = smoothstep(50.0, -10.0, q.p.x + 16.0 * (f.y - 0.5));
vec3 g = dGold(0.12 + 0.75 * f.z + 0.12 * dWave(f.w * 13.0));
g = mix(g, dRamp(f.z, #3a0408, #b01018, #ff5030, #ffd0a0), step(0.55, f.y));
c = mix(c, g * smoothstep(-0.02, 0.14, f.x), step(0.5, fa));
return dTrim(c, q, 0.1, soft, #ffe8b0, #c03018, 0.20, 0.30);`],
    ["Black Glass", `
float m = dMirror(dQ(q, 0.024), 1.6), c1 = dMarbled(q, 0.030, 4.0);
vec3 c = #030304 + #8a98b0 * (dP4(m) * 0.55) + #ff5018 * (dP2(c1) * 0.85) + #ffe0a0 * (dP8(c1) * 0.7);
return dTrim(c, q, 0.2, soft, #ffc890, #ff5010, 0.15, 0.50);`],
  ],
};
