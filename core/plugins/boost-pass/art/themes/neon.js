"use strict";
module.exports = {
  id: "neon", title: { de: "Neon-Stadt", en: "Neon City" }, text: { de: "Lichter, Leitungen und Regen auf Chrom.", en: "Lights, wires and rain on chrome." }, colours: ["#ff3fa4", "#170f3a"],
  moves: [
    ["Night Circuit", `
vec3 k = dWire(q.s, 5.2, 2.0), u = dWire(q.s + vec2(1.3, 2.0), 2.6, 7.0);
float p = dP8(dWave(q.p.x / 120.0 + k.y - 2.0 * t)), p2 = dP8(dWave(q.p.x / 60.0 - u.y - 2.0 * t));
vec3 c = mix(#05060c, #10131f, dCarbon(q.s, 1.6));
vec3 hue = mix(#ff2fa0, #20d8ff, smoothstep(0.35, 0.65, dN(dQ(q, 0.03))));
c = c + hue * (exp(-k.x * 1.6) * (0.20 + 1.1 * p)) + mix(hue, #ffffff, 0.35 + 0.5 * p) * (dLine(k.x, 0.13, soft) * (0.55 + 0.6 * p));
c = c + hue * (dLine(u.x, 0.05, soft) * (0.20 + 0.9 * p2) * 0.75);
c = c + #ffffff * (dLine(abs(k.z - 0.55), 0.10, soft) * 0.9);
return dTrim(c, q, t, soft, #ffe0f4, #ff30a8, 0.15, 0.85);`],
    ["Chrome Dreams", `
vec3 v = dQ(q, 0.026) + dRound(t, 0.0, 0.5);
float m = dMirror(v, 1.8), n = dF(v * 1.3 + vec3(1.0, 2.0, 3.0));
vec3 c = dRamp(m * 0.9 + 0.15 * n, #0a0618, #3a1a80, #ff50b0, #fff0ff);
c = mix(c, dRamp(m, #02142a, #0a70c0, #50f0ff, #ffffff), smoothstep(0.40, 0.62, dN(v * 0.9 + vec3(3.0, 0.0, 1.0))));
c = c + #ffffff * (dP8(dWave(n * 3.0 + m)) * 0.25);
return dTrim(c, q, t, soft, #ffffff, #ff40c0, 0.17, 0.6);`],
    ["Synthwave Coast", `
vec3 h = dSeat(q, 11.0);
float hor = 22.0;
float y = q.s.y;
vec3 sky = dRamp(dSat((y - 8.0) / 60.0), #ff4a80, #a01c90, #3a0c70, #0a0428);
vec3 c = sky + #ffffff * (dStars(q.s, 3.4, t, 0.28, 2.0) * dSat((y - 30.0) / 20.0));
float fl = smoothstep(hor + 0.2, hor - 0.2, y);
float z = 1.0 / max(hor + 3.0 - y, 1.0);
float gl = min(abs(fract((q.s.x - 10.0) * z * 0.9) - 0.5) / max(z * 0.9, 0.001), 9.0), gr = abs(fract(12.0 * z + 4.0 * t) - 0.5) / max(12.0 * z * z, 0.001);
float g = min(0.5 / max(z * 0.9, 0.001) - gl, 0.5 / max(12.0 * z * z, 0.001) - gr);
vec3 ground = #0c0224 + #ff30d0 * (exp(-max(g, 0.0) * 1.4) * 0.55) + #ffb0ff * dLine(max(g, 0.0), 0.12, soft);
c = mix(c, ground, fl);
float bar = step(0.0, h.y * 11.0) + step(0.22 + 0.05 * (-h.y * 11.0), fract(-h.y * 11.0 / 2.4 + 0.1));
float sun = smoothstep(8.6, 8.3, h.z) * dSat(bar);
c = mix(c, mix(#ff2f8e, #ffe060, dSat(h.y * 0.75 + 0.55)), sun) + #ff4090 * (exp(-max(h.z - 8.5, 0.0) * 0.30) * 0.40);
return dTrim(c, q, t, soft, #ffe0ff, #ff40d0, 0.16, 0.8);`],
    ["Datastream", `
float col = floor(q.s.x / 2.1), r = dH1(vec2(col, 2.0)), row = floor(q.s.y / 2.7);
float fall = fract(q.s.y / 54.0 + (1.0 + floor(r * 2.0)) * t + r * 5.0);
float ch = floor(dH1(vec2(col, row + 7.0 * floor(t * 8.0 + r * 8.0))) * 7.0) + 24.0;
vec2 f = vec2(fract(q.s.x / 2.1) - 0.5, 0.5 - fract(q.s.y / 2.7)) * 2.3;
vec4 m = dPic(f, ch);
float on = smoothstep(-0.05, 0.10, m.x);
float b = dP4(1.0 - fall);
vec3 c = #010805 + #04381c * (0.5 * dF(dQ(q, 0.06)));
c = c + #10ff70 * (on * (0.10 + b * 1.15)) + #e0ffe8 * (on * dP8(1.0 - fall) * 0.9) + #08a040 * (b * 0.18);
return dTrim(c, q, t, soft, #d0ffe0, #10e060, 0.15, 0.8);`],
    ["Holo Shift", `
dC k = dFacet(q, t, #101018, #606070, #ffffff, #ffffff);
float x = q.p.x * 0.012 + q.s.y * 0.018 + k.id * 0.5 + k.lean * 0.7 - t;
vec3 h = dHue(x) * 0.85 + #181820;
vec3 c = mix(h * 0.35, h, 0.35 + 0.65 * k.sheen) + #ffffff * (dP4(k.sheen) * 0.55);
c = c * (0.90 + 0.10 * dWave(q.s.y * 0.9));
c = mix(c, #ffffff, dLine(k.rim, 0.05, soft) * 0.8);
return dTrim(c, q, t, soft, #ffffff, #c080ff, 0.16, 0.6);`],
    ["Tokyo Drip", `
vec3 v = vec3(q.s.x * 0.10, q.s.y * 0.012, q.p.z * 0.02);
float n = dN(v) * 0.7 + dN(v * vec3(2.6, 1.0, 1.0) + vec3(1.0, 3.0, 0.0)) * 0.4;
float edge1 = q.s.y - 20.0 - 38.0 * (1.0 - n) + 5.0 * sin(6.2831853 * t + n * 9.0);
float in1 = smoothstep(-0.12, 0.12, edge1), body = dSat(edge1 / 9.0);
float m = dMirror(dQ(q, 0.045) + dRound(t, 0.0, 0.3), 1.5);
vec3 paint = mix(mix(#ff1f8e, #ff7ac0, m), #7a30ff, dSat((q.p.x + 20.0) / 120.0));
paint = paint * (0.55 + 0.55 * body) + #ffffff * (dP8(1.0 - dSat(abs(body - 0.35) * 2.5)) * 0.7);
vec3 k = dWire(q.s, 4.0, 3.0);
vec3 dark1 = #07070f + #20d0ff * (dLine(k.x, 0.07, soft) * (0.18 + 0.8 * dP8(dWave(q.p.x / 100.0 + k.y - 2.0 * t))));
vec3 c = mix(dark1 * (1.0 - 0.6 * smoothstep(-5.0, 0.0, edge1)), paint, in1) + #ff30a0 * (exp(edge1 * 0.4) * step(edge1, 0.0) * 0.30);
return dTrim(c, q, t, soft, #ffe0f0, #ff30a0, 0.16, 0.7);`],
    ["Overclock", `
vec4 k = dHex(q.s, 5.2);
float w = dP4(dWave(length(vec2(q.p.x - 10.0, q.p.y - 10.0)) / 60.0 - 2.0 * t + 0.1 * k.y));
vec3 plate = #0b0d12 + #303848 * (dSat(0.5 + k.w) * 0.55 + 0.25 * k.y);
vec3 c = plate * (0.55 + 0.6 * smoothstep(0.04, 0.14, k.x));
vec3 hot = mix(#a0ff20, #20ffb0, k.y);
c = c + hot * (exp(-k.x * 22.0) * (0.22 + 1.3 * w)) + hot * (step(0.80, k.y) * smoothstep(0.08, 0.12, k.x) * (0.25 + 0.9 * w));
c = c + #ffffff * (dLine(k.x * 5.2, 0.05, soft) * w * 0.8);
return dTrim(c, q, t, soft, #f0ffc0, #90f010, 0.15, 0.8);`],
    ["Glitchcore", `
float beat = floor(t * 24.0), band = floor(q.s.y / 3.2), jump = dH1(vec2(band, beat));
float dx = step(0.72, jump) * (dH1(vec2(beat, band + 3.0)) - 0.5) * 26.0;
dP a = q; a.p.x = q.p.x + dx; a.s.x = q.s.x + dx;
vec3 s = dSmoke(a, 0.0, 0.07, 0.0);
float d = dSlash(a, 5.0, 0.6, 14.0), e = dSlash(a, 5.0 + 1.6, 0.6, 14.0), g = dSlash(a, 5.0 - 1.6, 0.6, 14.0);
vec3 c = mix(#08080c, #1a1a24, s.x);
c = c + vec3(smoothstep(-0.1, 0.1, d) * (0.5 + 0.5 * s.x), 0.0, 0.0) * 1.0 + vec3(0.0, smoothstep(-0.1, 0.1, e) * (0.35 + 0.6 * s.x), 0.0) + vec3(0.0, 0.0, smoothstep(-0.1, 0.1, g) * (0.55 + 0.5 * s.x));
vec2 px = floor(a.s / vec2(5.0, 1.6)); float bit = step(0.90, dH1(px + vec2(beat, 0.0)));
c = mix(c, mix(#ff1f6e, #10f0ff, step(0.5, dH1(px))), bit * 0.95);
c = c * (0.84 + 0.16 * step(0.5, fract(q.s.y * 1.1)));
return dTrim(c, q, t, soft, #ffffff, #10e0ff, 0.15, 0.7);`],
    ["Neon Oni", `
vec3 s = dSmoke(q, t, 0.045, 1.0);
vec3 c = dRamp(s.y * 0.5, #06020c, #2a0630, #a01060, #ff70a0);
vec3 h = dSeat(q, 15.0);
vec4 m = dPic(h.xy, 19.0);
float in1 = smoothstep(0.0, 0.03, m.x), flick = 0.82 + 0.18 * step(0.25, dH1(vec2(floor(t * 22.0), 3.0)));
c = c * (1.0 - 0.85 * smoothstep(24.0, 9.0, h.z));
c = c + #ff1f70 * (exp(-abs(m.x) * 11.0) * step(-0.95, m.x) * 0.95 * flick) + #ffc0e0 * (dLine(abs(m.x) * 9.0, 0.16, soft) * step(-0.9, m.x) * flick);
c = c + #20e0ff * (in1 * m.z * 1.1 * flick) + #20a0ff * (in1 * smoothstep(0.1, 0.0, abs(m.y - 0.5)) * 0.15);
c = c + #ffffff * (in1 * smoothstep(0.93, 0.99, m.y) * m.a * 0.14);
return dTrim(c, q, t, soft, #ffd0e8, #ff2080, 0.15, 0.9);`],
    ["Laser Lounge", `
vec3 c = mix(#06040e, #181030, dF(dQ(q, 0.045) + vec3(8.0 * t, 0.0, 0.0)));
float haze = dF(dQ(q, 0.06) + vec3(8.0 * t, 2.0, 0.0));
for (int i = 0; i < 11; i++) {
  float f = float(i), a = 0.55 * sin(6.2831853 * t + f * 1.9) + f * 0.7;
  vec2 o = vec2(-64.0 + 15.0 * f, 12.0 + 36.0 * dWave(f * 0.37));
  vec2 d = q.s - o;
  float k = abs(d.x * sin(a) - d.y * cos(a));
  vec3 h = dHue(f / 11.0 + 0.1);
  c = c + h * (exp(-k * 0.40) * 0.55 * (0.35 + haze)) + (h * 0.5 + #808080) * dLine(k, 0.16, soft);
}
return dTrim(c, q, t, soft, #ffffff, #8040ff, 0.15, 0.6);`],
  ],
  still: [
    ["Black Chrome", `
float m = dMirror(dQ(q, 0.026), 1.8);
vec3 c = dRamp(m, #020204, #14141e, #6a6a80, #ffffff);
c = c + #ff2090 * (dP4(dWave(m * 1.3 + 0.3)) * 0.35) + #20c0ff * (dP4(dWave(m * 1.3 + 0.7)) * 0.30);
return dTrim(c, q, 0.1, soft, #ff70c0, #ff2090, 0.15, 0.55);`],
    ["Graffiti King", `
vec3 c = mix(#101014, #24242c, dCarbon(q.s, 1.5));
for (int i = 0;
i < 6;
i++) { float f = float(i);
float n = dN(dQ(q, 0.040) + vec3(f * 2.3, f * 1.1, 1.0)) + 0.13 * dN(dQ(q, 0.3) + vec3(f, 0.0, 0.0));
float in1 = smoothstep(0.66, 0.68, n);
vec3 h = dHue(f * 0.17 + 0.08);
c = mix(c * (1.0 - 0.6 * smoothstep(0.60, 0.67, n)), h * (0.75 + 0.35 * dWave(q.s.x * 0.4)), in1);
c = mix(c, #ffffff, smoothstep(0.012, 0.004, abs(n - 0.70)) * 0.9);
}
c = mix(c, #ffffff, smoothstep(0.90, 0.94, dN(dQ(q, 0.45))) * 0.8);
return dTrim(c, q, 0.2, soft, #ffffff, #ff40c0, 0.19, 0.25);`],
    ["Vaporwave Marble", `
float v = dMarbled(q, 0.030, 1.0), n = dF(dQ(q, 0.045));
vec3 c = mix(mix(#ff9ad8, #9ae8ff, smoothstep(0.3, 0.7, dN(dQ(q, 0.025)))), #ffffff, n * 0.5) * 0.85;
c = mix(c, #5a30a8, dSat(v * 1.1));
vec2 g = abs(fract(q.s / 9.0) - vec2(0.5, 0.5));
c = mix(c, #ffffff, step(0.485, max(g.x, g.y)) * 0.6);
return dTrim(c, q, 0.3, soft, #ffffff, #ff70d0, 0.20, 0.35);`],
    ["Midnight Drift", `
float d = dSlash(q, 24.0, 0.75, 0.0);
vec3 c = mix(#0a0c1c, #1c2a6a, dMirror(dQ(q, 0.028), 1.1));
float z = d / 9.0, i = floor(z), f = fract(z);
float on = step(0.0, i) * step(i, 3.0) * step(f, 0.30 + 0.16 * (3.0 - i));
c = mix(c, i < 0.5 ? #ff2f8e : i < 1.5 ? #ff7ac0 : i < 2.5 ? #50e0ff : #d0f8ff, on);
c = c * (0.9 + 0.1 * dCarbon(q.s, 1.4));
return dTrim(c, q, 0.4, soft, #70e8ff, #2070ff, 0.16, 0.45);`],
    ["Circuit Gold", `
vec3 k = dWire(q.s, 6.0, 5.0), u = dWire(q.s + vec2(2.0, 1.0), 3.0, 8.0);
vec3 c = mix(#04060a, #0f1c28, dF(dQ(q, 0.08)));
c = mix(c, dGold(0.45), dLine(u.x, 0.07, soft) * 0.55);
c = mix(c * (1.0 - 0.5 * exp(-k.x * 1.8)), dGold(0.35 + 0.6 * dMirror(dQ(q, 0.05), 1.1)), dLine(k.x, 0.30, soft));
c = mix(c, dGold(0.9), dLine(abs(k.z - 0.8), 0.18, soft));
return dTrim(c, q, 0.1, soft, #ffe8a0, #2080a0, 0.20, 0.25);`],
    ["Candy Paint", `
float m = dMirror(dQ(q, 0.024), 1.4), fl = smoothstep(0.80, 0.95, dN(dQ(q, 1.8)));
vec3 c = dRamp(0.12 + 0.75 * m, #2a0030, #b00878, #ff50a0, #ffe0f0) + #ffc0f0 * (fl * 0.35);
float d = q.s.y - 27.0 - 0.10 * q.s.x - 5.0 * sin(q.s.x * 0.035);
c = mix(c, dRamp(0.2 + 0.7 * m, #1a0c50, #5030d0, #60a0ff, #ffffff) + #ffffff * (fl * 0.3), smoothstep(0.1, -0.1, d));
c = mix(c, dSteel(0.85), dLine(abs(d), 0.35, soft));
return dTrim(c, q, 0.2, soft, #ffe0f8, #d030a0, 0.18, 0.30);`],
    ["Hologrid", `
vec4 k = dHex(q.s, 3.4);
float x = k.y * 0.5 + q.p.x / 130.0 + q.up * 0.35;
vec3 c = mix(dHue(x) * 0.8, #ffffff, 0.12) * (0.30 + 1.0 * dSat(0.5 + k.w * 0.9 + k.z * 0.4));
c = c * smoothstep(0.01, 0.05, k.x);
return dTrim(c, q, 0.3, soft, #ffffff, #b060ff, 0.18, 0.35);`],
    ["Toxic Sprawl", `
float n = dF(dQ(q, 0.075)), d = smoothstep(0.50, 0.53, dN(dQ(q, 0.05)) + 0.3 * (n - 0.5)), e = dN(dQ(q, 0.05)) + 0.3 * (n - 0.5);
vec3 c = mix(#0c0e0a + #3a4030 * dForged(q), dRamp(0.4 + 0.6 * dMirror(dQ(q, 0.06), 1.3), #1a3000, #60b008, #c8ff30, #ffffe0), d);
c = c * (1.0 - 0.7 * exp(-abs(e - 0.505) * 40.0) * (1.0 - d));
vec2 h = fract((q.s.x + q.s.y) / 9.0) < 0.5 ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
float bar = step(abs(q.s.y - 14.0), 2.4);
c = mix(c, mix(#141414, #ffd810, h.x), bar * (1.0 - d));
return dTrim(c, q, 0.1, soft, #e8ff90, #80d010, 0.17, 0.40);`],
    ["Arcade Carpet", `
vec3 c = mix(#0c0628, #1c0f50, dN(dQ(q, 0.4)));
for (int i = 0;
i < 3;
i++) { float f = float(i), sz = 11.0 + 4.0 * f;
vec2 g = q.s / sz + vec2(f * 0.37, f * 0.61), j = floor(g);
vec2 d = dTurn(g - j - vec2(0.5, 0.5), dH1(j + vec2(f, 2.0)) * 6.28);
float r = dH1(j + vec2(3.0, f));
vec3 h = dHue(r + 0.1);
float s1 = r < 0.33 ? abs(length(d) - 0.24) - 0.045 : r < 0.66 ? max(abs(d.y - 0.10 * sin(d.x * 24.0)) - 0.045, abs(d.x) - 0.36) : max(abs(d.x), abs(d.y)) - 0.17;
c = mix(c, h, smoothstep(0.012, -0.004, s1));
c = c + h * (exp(-max(s1, 0.0) * 26.0) * 0.30);
} return dTrim(c, q, 0.2, soft, #ffe0ff, #8030ff, 0.18, 0.40);`],
    ["Skyline Lacquer", `
float col = floor(q.s.x / 5.6), h = 10.0 + 30.0 * dH1(vec2(col, 2.0)), c2 = floor((q.s.x + 2.0) / 8.0), h2 = 20.0 + 26.0 * dH1(vec2(c2, 6.0));
vec3 c = dRamp(dSat(q.s.y / 62.0), #ff5a9a, #8a2ab0, #2a1070, #0a0428);
c = mix(c, #2a0f5c, step(q.s.y, h2));
vec2 w = floor(q.s / vec2(1.0, 1.5));
c = mix(c, #0a0618, step(q.s.y, h));
float lit = step(0.62, dH1(w)) * step(0.25, fract(q.s.x)) * step(0.3, fract(q.s.y / 1.5)) * step(q.s.y, h - 1.0);
c = mix(c, dH1(w + vec2(4.0, 1.0)) < 0.6 ? #ffd070 : #60e8ff, lit);
c = c + #ffffff * (dP8(dMirror(dQ(q, 0.024), 1.2)) * 0.25);
return dTrim(c, q, 0.3, soft, #ffc0e8, #e030a0, 0.17, 0.45);`],
  ],
};
