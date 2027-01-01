"use strict";
module.exports = {
  id: "space", title: { de: "Weltall", en: "Space" }, text: { de: "Galaxien, schwarze Löcher und das, was dazwischen liegt.", en: "Galaxies, black holes and what lies between." }, colours: ["#6f7bff", "#0d1030"],
  moves: [
    ["Event Horizon", `
vec3 h = dSeat(q, 12.0);
float r = h.z, a = fxAngle(h.y * 1.6, h.x) / 6.2831853;
vec3 c = dGalaxy(q, t, soft, #1a1050, #5a2a9a, #ff9a60);
float el = length(vec2(h.x, h.y * 1.75)) * 12.0;
float disc = smoothstep(18.0, 9.0, el) * smoothstep(5.6, 7.0, el);
float gas = 0.5 + 0.5 * cos(6.2831853 * (a * 3.0 - 3.0 * t + el * 0.16)) * dN(vec3(el * 0.4, a * 8.0, 2.0));
c = c * (1.0 - 0.9 * smoothstep(20.0, 8.0, el) * step(r, 60.0));
c = c + dRamp(gas * 0.7 + 0.35 * smoothstep(13.0, 6.5, el), #300800, #c8400a, #ffa040, #fff4d8) * disc * 1.25;
c = mix(c, #000000, smoothstep(6.6, 5.8, r));
c = c + #ffe8c0 * exp(-dP2((r - 6.7) * 2.2)) + #ff8030 * (exp(-max(r - 6.7, 0.0) * 0.3) * 0.25);
return dTrim(c, q, t, soft, #ffd8a0, #ff7a20, 0.13, 0.5);`],
    ["Andromeda", `
vec3 c = dGalaxy(q, t, soft, #2a1a90, #c040d0, #ffb0f0);
vec3 g = dSmoke(q, t, 0.030, 1.0);
c = c + #3050ff * (dP4(g.z) * 0.6) + #ff60c0 * (dP8(g.z) * 0.8);
return dTrim(c, q, t, soft, #f0c8ff, #a050ff, 0.15, 0.75);`],
    ["Supermassive", `
vec3 m = dMarble(q, t, 0.030, soft);
vec3 st = #ffffff * (dStars(q.s, 3.0, t, 0.35, 2.0));
vec3 c = mix(#04040a + st * 0.9, #0b0b16, m.x);
c = c + dRamp(m.z, #000000, #3018a0, #30c0ff, #ffffff) * dP2(m.z);
c = mix(c, dSteel(0.4 + 0.6 * dRun(q, t, 1.0)), m.y * 0.75);
return dTrim(c, q, t, soft, #c8f0ff, #2060ff, 0.16, 0.8);`],
    ["Starforge", `
vec4 k = dHex(q.s, 7.5);
float p = dP4(dWave(t * 2.0 + k.y)) ;
float lift = smoothstep(0.0, 0.10, k.x);
vec3 g = dGalaxy(q, t, soft, #102a80, #2a90e0, #c0ffff);
vec3 plate = dSteel(0.08 + 0.30 * k.y + 0.35 * dSat(k.w + 0.3) + 0.25 * dRun(q, t, 1.0)) * mix(#7088c0, #ffffff, 0.3);
float open1 = step(0.52, k.y);
vec3 c = mix(plate * (0.6 + 0.6 * smoothstep(0.03, 0.12, k.x)), g * 1.25, open1 * lift);
c = c + #40c8ff * (exp(-k.x * 26.0) * (0.35 + 1.0 * p)) + #ffffff * (dLine(k.x * 7.5, 0.10, soft) * 0.55 * p);
c = c + #60d0ff * (open1 * exp(-abs(k.x - 0.11) * 60.0) * 0.6);
return dTrim(c, q, t, soft, #d0f4ff, #2090ff, 0.15, 0.7);`],
    ["Wormhole", `
vec3 h = dSeat(q, 12.0);
float r = min(h.z, 60.0) + 0.001, a = fxAngle(h.y, h.x) / 6.2831853;
float far1 = 26.0 / (r + 2.5);
float n = dN(vec3(far1 * 2.0 + 8.0 * t, a * 8.0, 1.0)), rays = dP4(dWave(a * 12.0 + far1 * 0.35 - t * 2.0 + n));
vec3 s = dSmoke(q, t, 0.05, 1.0);
vec3 c = dRamp(s.y * 0.6 + s.z * 0.25, #03020a, #1a0a50, #5a30d8, #b0a0ff);
float in1 = smoothstep(18.0, 6.0, r);
c = mix(c, dRamp(rays * 0.75 + n * 0.35 + 0.05 * far1, #05021a, #3a10b0, #20c0ff, #ffffff), in1);
c = c + #ffffff * (exp(-r * 0.55) * 1.1) + #7040ff * (exp(-abs(r - 13.0) * 0.6) * 0.5) + vec3(1.0, 1.0, 1.0) * (dStars(q.s, 3.4, t, 0.3, 3.0) * (1.0 - in1));
return dTrim(c, q, t, soft, #c8d0ff, #6040ff, 0.15, 0.85);`],
    ["Nova Prime", `
dC k = dFacet(q, t, #04061a, #1028a0, #20b0ff, #ffffff);
vec3 g = dGalaxy(q, t, soft, #1a2a90, #30a0ff, #e0ffff);
vec3 c = k.col * 0.72 + g * (0.35 + 0.6 * step(0.55, k.id));
c = c + #60e0ff * (dLine(k.rim, 0.06, soft) * (0.35 + 0.9 * dP4(dWave(k.id - 2.0 * t))));
return dTrim(c, q, t, soft, #e8ffff, #20a0ff, 0.14, 0.75);`],
    ["Red Giant", `
vec3 h = dSeat(q, 16.0);
vec3 v = dQ(q, 0.075) + dRound(t, 0.0, 0.8);
float n = dRidge(v + vec3(dN(v * 1.4), 0.0, 1.0)) , m = dF(v * 1.3 + vec3(8.0 * t, 1.0, 2.0));
float sun = smoothstep(64.0, -30.0, q.p.x - 14.0 * (m - 0.5));
vec3 star = dRamp(n * 0.62 + m * 0.42, #3a0402, #b01c04, #ff7a18, #fff0b0);
vec3 sky = #06040e + #ffffff * dStars(q.s, 3.2, t, 0.35, 6.0) + #7a1a30 * (dP2(dSat(m * 1.4 - 0.4)) * 0.6);
vec3 c = mix(sky, star, smoothstep(0.46, 0.52, sun));
c = c + #ff6a20 * (exp(-abs(sun - 0.47) * 13.0) * 0.8);
float arc = dP8(1.0 - dSat(abs(dN(dQ(q, 0.06) + dRound(t, 1.0, 0.4)) - 0.5) * 5.0)) * smoothstep(0.52, 0.42, sun) * smoothstep(0.22, 0.4, sun);
c = c + #ff9040 * arc;
return dTrim(c, q, t, soft, #ffd0a0, #ff4a10, 0.15, 0.7);`],
    ["Warp Drive", `
float lane = floor(q.s.y / 1.6), r = dH1(vec2(lane, 3.0)), v = 1.0 + floor(r * 3.0);
float x = fract(q.s.x / 170.0 + v * t + r * 7.0);
float str = dP4(x) * exp(-dP2((q.s.y / 1.6 - lane - 0.5) * 3.2));
float lane2 = floor(q.s.y / 4.3), r2 = dH1(vec2(lane2, 9.0)), x2 = fract(q.s.x / 170.0 + (1.0 + floor(r2 * 2.0)) * t + r2 * 5.0);
float str2 = dP8(x2) * exp(-dP2((q.s.y / 4.3 - lane2 - 0.5) * 3.0));
vec3 s = dSmoke(q, t, 0.035, 2.0);
vec3 c = dRamp(s.y * 0.7, #02030c, #0a1450, #2048c8, #70b0ff);
c = c + mix(#3070ff, #ff40c0, r) * (str * 1.2) + #ffffff * (dP8(x) * str * 0.9 + str2) + #40c0ff * (str2 * 0.8);
return dTrim(c, q, t, soft, #e0f0ff, #3070ff, 0.15, 0.85);`],
    ["Cosmic Koi", `
vec3 c = dGalaxy(q, t, soft, #0a3a70, #20b0c0, #fff0c0) * 0.75;
vec2 a = q.p.z > 0.0 || q.up > 0.5 ? q.s : q.s;
float sw = sin(6.2831853 * t);
for (int i = 0; i < 4; i++) {
  float f = float(i);
  vec2 o = vec2(52.0 - f * 30.0 + 2.0 * sw, 22.0 + 17.0 * dWave(f * 0.41 + 0.1) + 2.0 * sin(6.2831853 * t + f));
  vec2 d = dTurn(a - o, 0.45 * sin(f * 2.4) + 0.10 * sin(6.2831853 * t + f * 1.7));
  vec4 m = dPic(vec2(d.x, -d.y) / 15.0, 12.0);
  float in1 = smoothstep(0.0, 0.05, m.x);
  vec3 body = mix(dRamp(m.y, #100830, #ff5a30, #ffb060, #fff8e8), dGold(0.5 + 0.5 * m.w), 0.25);
  c = mix(c + #ff9a50 * (exp(m.x * 9.0) * step(m.x, 0.0) * step(-0.95, m.x) * 0.45), body + #ffffff * (m.z * 0.15), in1);
}
return dTrim(c, q, t, soft, #ffe8b0, #30c0d0, 0.15, 0.6);`],
    ["Total Eclipse", `
vec3 h = dSeat(q, 10.0);
float r = h.z, a = fxAngle(h.y, h.x) / 6.2831853;
vec3 s = dSmoke(q, t, 0.045, 1.0);
vec3 c = dRamp(s.y * 0.55 + dP4(s.z) * 0.4, #030306, #101426, #38425e, #a8b8d8);
c = c + #ffffff * (dStars(q.s, 3.6, t, 0.22, 5.0) * 0.7);
float cor = dN(vec3(a * 8.0, 2.0, 1.0) + dRound(t, 0.0, 0.5)) * 0.6 + dN(vec3(a * 24.0, 4.0, 3.0) + dRound(t, 1.0, 0.5)) * 0.4;
c = c + mix(#ffffff, #a0c8ff, dSat((r - 7.0) / 8.0)) * (exp(-max(r - 6.8, 0.0) * (0.75 - 0.5 * cor)) * smoothstep(6.2, 6.9, r) * 1.1);
c = mix(c, #020204, smoothstep(6.9, 6.5, r));
vec2 ring = vec2(cos(2.3 + 0.3 * sin(6.2831853 * t)), sin(2.3 + 0.3 * sin(6.2831853 * t))) * 0.67;
c = c + #ffffff * (exp(-length(h.xy - ring) * 10.0 * 0.55) * 1.3 * step(r, 40.0));
return dTrim(c, q, t, soft, #ffffff, #7090d0, 0.15, 0.7);`],
  ],
  still: [
    ["Meteorite", `
vec2 a = dTurn(q.s, 0.55), b = dTurn(q.s, -0.50), e = dTurn(q.s, 1.62);
float w = dN(dQ(q, 0.045)) * 3.0;
float l = max(max(smoothstep(0.72, 0.80, dWave(a.y / 3.1 + w * 0.3)), smoothstep(0.78, 0.85, dWave(b.y / 3.7 + w * 0.4))), smoothstep(0.82, 0.88, dWave(e.y / 4.3 + w * 0.2)));
vec3 c = dSteel(0.18 + 0.42 * l + 0.28 * dMirror(dQ(q, 0.03), 1.1) + 0.10 * dN(dQ(q, 0.9)));
float d = dMarbled(q, 0.020, 5.0);
c = mix(c, #0a0a10, smoothstep(0.15, 0.4, d)); c = c + #ff7020 * (dP4(d) * 0.9);
return dTrim(c, q, 0.1, soft, #ffe0c8, #ff7020, 0.18, 0.40);`],
    ["Pillars", `
vec3 c = dGalaxy(q, 0.35, soft, #0a4a58, #d07a30, #ffe8b0);
vec3 s = dSmoke(q, 0.2, 0.055, 0.0);
c = c * (0.6 + 0.8 * s.x) + #20b0b0 * (dP2(dSat(0.5 - s.x) * 2.0) * 0.35);
return dTrim(c, q, 0.2, soft, #fff0c8, #d08030, 0.17, 0.45);`],
    ["Lunar Module", `
float w = dN(vec3(q.s.x * 0.2, q.s.y * 0.2, 1.0)), fo = dMirror(dQ(q, 0.09), 2.4);
vec3 foil = dGold(0.10 + 0.9 * fo);
vec2 g = q.s / vec2(17.0, 13.0), f = abs(fract(g) - vec2(0.5, 0.5));
float e = min((0.5 - f.x) * 17.0, (0.5 - f.y) * 13.0), id = dH1(floor(g));
vec3 white1 = mix(#b8bcc4, #f8f8f6, 0.5 + 0.5 * w), dark1 = #14161c + #3a3e48 * (dCarbon(q.s, 1.4) * 0.5);
vec3 c = id < 0.45 ? white1 : id < 0.75 ? foil : dark1;
c = c * (0.55 + 0.45 * smoothstep(0.0, 0.35, e)); c = c * (1.0 - 0.5 * smoothstep(0.35, 0.25, length((vec2(0.5, 0.5) - f) * vec2(17.0, 13.0) - vec2(1.0, 1.0))));
return dTrim(c, q, 0.4, soft, #ff8a30, #c06020, 0.18, 0.22);`],
    ["Void Marble", `
float v = dMarbled(q, 0.026, 1.0), u = dMarbled(q, 0.055, 6.0), n = dF(dQ(q, 0.05));
vec3 c = mix(#030308, #14142a, n) + #6a50ff * (u * 0.35) + #ffffff * (dStars(q.s, 2.6, 0.1, 0.25, 3.0) * 0.6);
c = mix(c, mix(#8a70ff, #ffffff, v), dSat(v * 1.5));
return dTrim(c, q, 0.3, soft, #f0e8ff, #7050ff, 0.18, 0.45);`],
    ["Saturn Rings", `
vec3 h = dSeat(q, 12.0);
float r = length(vec2(q.s.x - 54.0, (q.s.y - 44.0) * 1.35));
float b = dN(vec3(r * 0.35, 1.0, 2.0)) * 0.6 + dN(vec3(r * 1.1, 4.0, 1.0)) * 0.4;
vec3 c = #05060e + #ffffff * (dStars(q.s, 3.0, 0.1, 0.3, 7.0) * 0.8);
float in1 = smoothstep(17.0, 17.4, r) * smoothstep(118.0, 90.0, r) * smoothstep(0.24, 0.40, b);
c = mix(c, dRamp(b, #2a1a14, #8a6040, #e0b880, #fff4dc), in1);
c = mix(c, dRamp(dN(vec3(1.0, q.p.x * 0.25, 1.0)) * 0.7 + 0.3 - 0.35 * dSat(h.x), #4a2a14, #b07a40, #f0cc88, #fff4d8), smoothstep(13.0, 12.7, h.z) * step(34.0, q.p.x));
return dTrim(c, q, 0.1, soft, #fff0d0, #d09850, 0.18, 0.35);`],
    ["Opal Nebula", `
vec4 k = dCells(q);
float x = k.w * 0.9 + k.y * 0.5 + dN(dQ(q, 0.045)) * 1.3;
vec3 c = mix(#12183a, dHue(x), 0.62) * (0.45 + 0.75 * dN(dQ(q, 0.12) + vec3(k.w * 4.0, 0.0, 0.0)));
c = c + dHue(x + 0.4) * (exp(-k.z * 5.0) * 0.30) + #ffffff * (dP8(dMirror(dQ(q, 0.05), 1.4)) * 0.45);
return dTrim(c, q, 0.4, soft, #ffffff, #a090ff, 0.18, 0.40);`],
    ["Dark Horizon", `
vec4 k = dHex(q.s, 9.0), u = dHex(q.s + vec2(2.0, 1.0), 3.0);
float n = dN(dQ(q, 0.035));
vec3 c = #050509 + #2a2a38 * (0.6 * dForged(q)) ;
c = c * (0.55 + 0.6 * smoothstep(0.02, 0.08, k.x)) + #8040ff * (smoothstep(0.035, 0.0, k.x) * smoothstep(0.35, 0.75, n) * 1.2);
c = c + #ff40a0 * (smoothstep(0.05, 0.02, u.x) * smoothstep(0.62, 0.85, n) * 0.6);
return dTrim(c, q, 0.2, soft, #e0c8ff, #7030ff, 0.16, 0.50);`],
    ["Moonwalk", `
float n = dF(dQ(q, 0.12));
vec3 c = mix(#6a6c74, #d8dade, n);
for (int j = 0; j < 3; j++) {
  float sz = j == 0 ? 17.0 : j == 1 ? 8.0 : 3.6;
  vec2 g = q.s / sz, i = floor(g), o = dH2(i + vec2(float(j) * 7.0, 3.0));
  vec2 d = g - i - vec2(0.5, 0.5) - (o - vec2(0.5, 0.5)) * 0.4;
  float r = 0.14 + 0.18 * dH1(i + vec2(9.0, float(j))), l = length(d) / r;
  float lit = dot(d / max(length(d), 0.001), vec2(0.6, 0.8));
  c = c * (1.0 - 0.45 * smoothstep(1.0, 0.8, l) * (0.6 + 0.5 * lit)) + #ffffff * (exp(-dP2((l - 1.05) * 7.0)) * dSat(0.15 - lit * 0.5) * 0.7);
}
float d2 = dSlash(q, -18.0, 0.4, 3.0);
c = mix(c, #0a0b10 + #30343e * (dCarbon(q.s, 1.6) * 0.5), smoothstep(-0.1, 0.1, d2)); c = mix(c, #ff6a20, dLine(abs(d2), 0.35, soft));
return dTrim(c, q, 0.3, soft, #ffffff, #ff7a30, 0.17, 0.20);`],
    ["Constellation Atlas", `
vec3 c = mix(#070d22, #14265a, dF(dQ(q, 0.045)));
vec4 k = dCells(q);
c = c + dGold(0.7) * (dLine(k.x, 0.07, soft) * 0.55) + #ffffff * (dStars(q.s, 2.4, 0.1, 0.35, 1.0) * 0.5);
float r = length(vec2(q.s.x - 10.0, q.s.y - 30.0)), ring = abs(fract(r / 13.0) - 0.5) * 13.0;
c = mix(c, dGold(0.55), dLine(6.5 - ring, 0.09, soft) * 0.7);
float a = fxAngle(q.s.y - 30.0, q.s.x - 10.0) / 6.2831853, tick = abs(fract(a * 72.0) - 0.5);
c = mix(c, dGold(0.8), step(0.44, tick) * smoothstep(1.6, 1.4, 6.5 - ring) * 0.8);
c = c + dGold(0.95) * (exp(-dP2(k.x - 3.8) * 2.0) * 0.5);
return dTrim(c, q, 0.4, soft, #fff0b8, #4060c0, 0.19, 0.35);`],
    ["Solar Sail", `
vec4 f = dScale(q.s, 14.0, 11.0, 1.1);
float m = dMirror(dQ(q, 0.045) + vec3(f.y * 3.0, 0.0, 0.0), 1.6);
vec3 c = mix(dGold(0.10 + 0.9 * m), dRamp(m, #1a0830, #7a2090, #f060a0, #ffe8f0), smoothstep(0.55, 0.60, f.y));
c = c * (0.55 + 0.5 * smoothstep(0.0, 0.10, f.x)); c = mix(c, #0a0a12, smoothstep(0.035, 0.015, f.x));
return dTrim(c, q, 0.2, soft, #fff4d0, #ff9040, 0.18, 0.30);`],
  ],
};
