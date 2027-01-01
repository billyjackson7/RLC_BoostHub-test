"use strict";
// season 10, racing: it changes with every goal the player scores in this match (fxScored: 0, 1, 2, 3 and more)
module.exports = [
  ["Barn Find", `
float G = min(fxScored(), 4.0) / 4.0;
float r = dF(dQ(q, 0.055) + vec3(3.0, 1.0, 2.0)) * 0.7 + dN(dQ(q, 0.35)) * 0.2 + 0.22 * smoothstep(1.3, 0.0, q.e) + 0.10 * smoothstep(14.0, 0.0, q.p.y);
float bad = smoothstep(0.0, 0.055, r - 0.46 - 0.55 * G), blister = smoothstep(-0.06, 0.0, r - 0.46 - 0.55 * G) * (1.0 - bad);
vec3 paint = mix(vec3(0.04, 0.17, 0.12), vec3(0.055, 0.26, 0.17), G) * (0.80 + 0.35 * dSat(q.up));
float st = abs(q.p.z) - 7.0; if (q.up > 0.3) paint = mix(paint, vec3(0.90, 0.86, 0.72), dIn(abs(st + 1.5) - 2.2, soft));
vec2 d = dSide(q, 6.0, 10.5); float rl = length(d) - 8.4;
paint = mix(paint, vec3(0.92, 0.88, 0.75), dIn(rl, soft)); paint = mix(paint, vec3(0.04, 0.05, 0.05), dLine(abs(rl + 0.7), 0.16, soft));
vec4 star = dPic(d / 5.6, 48.0); paint = mix(paint, vec3(0.05, 0.16, 0.11), smoothstep(-0.02, 0.04, star.x) * step(rl, 0.0));
paint = mix(paint * (0.62 + 0.25 * dN(dQ(q, 0.9))), dGloss(paint, q, t, 0.30), G);
vec3 rust = mix(vec3(0.16, 0.055, 0.025), vec3(0.58, 0.25, 0.085), dF(dQ(q, 0.42))) * (0.75 + 0.45 * dN(dQ(q, 1.9)));
vec3 c = mix(paint, rust, bad); c = mix(c, vec3(0.80, 0.70, 0.52), blister * 0.5);
return c;`],
  ["Silver Arrow", `
float G = fxScored();
float br = dN(vec3(q.p.x * 0.035, q.s.y * 3.4, q.pid * 7.0)) * 0.6 + dN(vec3(q.p.x * 0.10, q.s.y * 7.0, 2.0)) * 0.4;
float m = dMirror(dQ(q, 0.020) + dRound(t, 0.0, 0.35), 0.5);
vec3 c = mix(vec3(0.42, 0.44, 0.47), vec3(0.86, 0.88, 0.91), 0.45 * br + 0.55 * m);
float seam = abs(fract((q.p.x + 18.0) / 31.0) - 0.5) * 31.0; c = c * (1.0 - 0.55 * dLine(abs(seam - 15.0), 0.07, soft));
vec2 rv = vec2(15.0 - seam - 1.3, fract(q.s.y / 2.4) * 2.4 - 1.2); c = mix(c, vec3(0.30, 0.31, 0.33), (1.0 - smoothstep(0.24, 0.32, length(rv))) * step(0.5, q.dim));
for (int k = 0; k < 5; k++) { float fk = float(k), on = step(fk + 0.5, G), x = q.p.x + 0.42 * q.p.y - 30.0 + fk * 6.6; c = mix(c, vec3(0.82, 0.035, 0.05) * (0.75 + 0.45 * m), dIn(abs(x) - 2.1, soft) * on * step(q.up, 0.97)); }
return c;`],
  ["Trophy", `
float G = fxScored();
float m = dMirror(dQ(q, 0.022) + dRound(t, 0.0, 0.5), 1.0), gl = exp(-abs(dSlash(q, 100.0 - 240.0 * fract(t * 2.0), 0.75, 0.0)) * 0.13);
vec3 c = dGold(0.22 + 0.70 * m + 0.25 * gl);
float band = q.az > 9.0 && q.up < 0.8 ? abs(q.p.y - 8.0) : 99.0;
float flute = dWave(q.p.x / 2.6); if (band > 10.5 && band < 30.0) c = c * (0.70 + 0.42 * flute);
c = mix(c, dGold(0.30 + 0.5 * m) * 0.55, dIn(band - 9.6, soft) * 0.75);
c = mix(c, dGold(0.95), dLine(abs(band - 9.9), 0.16, soft));
vec2 d = vec2((q.p.x - 4.0) * (q.p.z > 0.0 ? 1.0 : -1.0), q.p.y - 8.0);
if (band < 9.5) for (int k = 0; k < 5; k++) {
  float fk = float(k), on = step(fk + 0.5, G); vec4 s = dPic((d - vec2((fk - 2.0) * 10.5, 0.0)) / 5.4, 50.0);
  float in1 = smoothstep(-0.02, 0.05, s.x);
  c = mix(c, dGold(0.20), in1 * (1.0 - on) * 0.55); c = mix(c, mix(dGold(0.80 + 0.2 * m), vec3(1.0, 1.0, 1.0), 0.35 * s.y), in1 * on);
  c = c + vec3(1.0, 0.86, 0.45) * (on * exp(-max(-s.x, 0.0) * 8.0) * step(-0.99, s.x) * 0.25 * (1.0 - in1));
}
return c;`],
  ["Endurance", `
float G = fxScored();
vec3 w = vec3(0.93, 0.94, 0.94), te = vec3(0.0, 0.43, 0.45), or1 = vec3(0.98, 0.36, 0.07);
vec3 c = w;
float y = q.s.y - 10.0 - 0.30 * q.p.x * step(0.0, q.p.x) * 0.6, cut = q.s.y - 9.0 - 9.0 * dEase((q.p.x + 40.0) / 90.0);
c = mix(c, te, dIn(cut, soft)); c = mix(c, or1, dIn(abs(cut - 1.5) - 0.8, soft)); c = mix(c, te, dIn(abs(cut - 3.6) - 0.35, soft));
c = mix(c, te, dIn(abs(q.p.z) - 5.0, soft) * step(0.4, q.up)); c = mix(c, or1, dLine(abs(abs(q.p.z) - 6.1), 0.34, soft) * step(0.4, q.up));
float dirt = dN(vec3(q.p.x * 0.05, q.s.y * 0.55, 3.0)) * smoothstep(20.0, -4.0, q.p.y) + smoothstep(0.60, 0.80, dF(dQ(q, 0.12))) * 0.35 * smoothstep(-70.0, 60.0, q.p.x); c = mix(c, vec3(0.13, 0.11, 0.095), dSat(dirt) * 0.62);
c = dGloss(c, q, t, 0.10);
vec2 d = dSide(q, -2.0, 14.0);
for (int k = 0; k < 5; k++) { float fk = float(k), x = d.x + 11.0 - fk * 4.4; float l = k < 4 ? max(abs(x) - 0.55, abs(d.y) - 4.0) : max(abs(d.y + 0.36 * (d.x + 4.4)) - 0.62, abs(d.x + 4.4) - 9.5); float in1 = dIn(l, soft) * step(fk + 0.5, G); c = mix(c, vec3(1.0, 0.93, 0.35), in1); c = c + vec3(0.5, 0.42, 0.08) * (exp(-max(l, 0.0) * 1.0) * step(fk + 0.5, G) * (1.0 - in1) * 0.45); }
return c;`],
  ["Wind Tunnel", `
float G = min(fxScored(), 5.0) / 5.0;
vec3 v = vec3(q.p.x * 0.011, q.p.y * 0.030, q.p.z * 0.026);
float pr = dSat(0.16 + 0.36 * smoothstep(20.0, 74.0, q.p.x) * (1.0 - 0.6 * dSat(q.up)) + 0.42 * (dF(v * 1.4) - 0.35) + 0.22 * smoothstep(0.9, 0.0, q.e) + 0.52 * G), st = floor(pr * 13.0) / 13.0;
vec3 c = st < 0.25 ? mix(vec3(0.02, 0.05, 0.42), vec3(0.0, 0.42, 0.95), st * 4.0) : st < 0.5 ? mix(vec3(0.0, 0.42, 0.95), vec3(0.06, 0.82, 0.50), (st - 0.25) * 4.0) : st < 0.75 ? mix(vec3(0.06, 0.82, 0.50), vec3(1.0, 0.85, 0.10), (st - 0.5) * 4.0) : mix(vec3(1.0, 0.85, 0.10), vec3(0.95, 0.08, 0.05), (st - 0.75) * 4.0);
float f = fract(pr * 13.0); c = c * (1.0 - 0.30 * smoothstep(0.07, 0.0, min(f, 1.0 - f)));
float ln = q.s.y + 5.0 * (dN(vec3(q.p.x * 0.022, q.s.y * 0.05, 4.0)) - 0.5) * 2.0, id = floor(ln / 3.3), h = dH1(vec2(id, 2.0)), z = fract(q.p.x / 88.0 + h + 2.0 * t);
c = c + vec3(1.0, 1.0, 1.0) * (dLine(abs(fract(ln / 3.3) - 0.5) * 3.3, 0.07, soft) * smoothstep(0.55, 0.0, z) * 0.75);
return c * (0.78 + 0.26 * dSat(q.up));`],
  ["Nightshade", `
float G = min(fxScored(), 5.0) / 5.0;
dC k = dFacet(q, t, vec3(0.018, 0.016, 0.024), vec3(0.055, 0.045, 0.085), vec3(0.13, 0.10, 0.20), vec3(0.16, 0.12, 0.24));
vec3 c = k.col * 0.9;
float on = step(k.id, 0.05 + 0.75 * G), pul = 0.65 + 0.35 * dWave(t * 2.0 + k.id * 3.0);
vec3 lit = mix(vec3(0.34, 0.04, 0.86), vec3(1.0, 0.16, 0.62), dSat(k.id / 0.8 + k.lean * 0.8));
c = mix(c, lit * (0.55 + 0.9 * k.sheen) * pul + vec3(1.0, 0.7, 1.0) * k.sheen * 0.35, on * smoothstep(0.05, 0.28, k.rim));
c = c + lit * (on * exp(-k.rim * 1.6) * 0.25);
return c;`],
  ["Redline", `
float G = min(fxScored(), 5.0) / 5.0;
vec3 c = vec3(0.020, 0.021, 0.024) * (0.8 + 1.5 * dCarbon(q.s, 1.5));
vec2 d = dSide(q, 2.0, -7.0);
float r = length(d), a = fxAngle(d.y, -d.x) / 3.14159265, R = 30.0, val = 0.10 + 0.82 * G + 0.008 * sin(t * 300.0);
if (abs(d.x) < 60.0 && d.y > 0.0) {
  float seg = fract(a * 40.0), sid = floor(a * 40.0) / 40.0, ring = dIn(abs(r - R) - 3.2, soft) * step(0.14, seg);
  vec3 col = sid < 0.60 ? vec3(0.93, 0.94, 0.96) : sid < 0.78 ? vec3(1.0, 0.62, 0.05) : vec3(1.0, 0.045, 0.045);
  c = mix(c, mix(col * 0.10, col, step(sid, val)), ring); c = c + col * (exp(-max(abs(r - R) - 3.2, 0.0) * 0.5) * 0.20 * step(sid, val));
  float tick = dIn(abs(fract(a * 10.0 + 0.5) - 0.5) * r * 0.314 - 0.22, soft) * step(R - 9.5, r) * step(r, R - 5.0); c = mix(c, vec3(0.9, 0.9, 0.92), tick);
  float na = val * 3.14159265; vec2 nd = vec2(-cos(na), sin(na)); float al = dot(d, nd), ac = abs(d.x * nd.y - d.y * nd.x);
  c = mix(c, vec3(1.0, 0.10, 0.06), dIn(ac - 0.95 * (1.0 - al / 34.0), soft) * step(0.0, al) * step(al, 27.0));
}
float fl = smoothstep(0.55, 1.0, G); vec3 s = dSmoke(q, t, 0.05, 2.0);
c = c + dRamp(dSat(s.z * 1.1 + s.y * 0.5 - 0.25), vec3(0.0, 0.0, 0.0), vec3(0.65, 0.05, 0.0), vec3(1.0, 0.45, 0.06), vec3(1.0, 0.95, 0.7)) * fl * smoothstep(10.0, -50.0, q.p.x);
return mix(c, vec3(0.92, 0.05, 0.05), dLine(q.e, 0.10, soft) * 0.85);`],
  ["Living Marble", `
float G = min(fxScored(), 5.0) / 5.0;
float a = dMarbled(q, 0.034, 1.0), b = dMarbled(q, 0.075, 4.0), cl = dF(dQ(q, 0.025));
vec3 c = mix(vec3(0.80, 0.80, 0.82), vec3(0.985, 0.98, 0.97), cl); c = mix(c, vec3(0.44, 0.45, 0.50), a * 0.55 + b * 0.18);
float cut = min(dVine(q, 0.026, 3.0), dVine(q, 0.040, 8.0) * 1.35), wide = 0.16 + 3.6 * G * dP2(dF(dQ(q, 0.05) + vec3(1.0, 2.0, 3.0))) * 1.6, in1 = dIn(cut - wide, soft);
float m = dMirror(dQ(q, 0.04) + dRound(t, 0.0, 0.5), 0.9);
vec3 au = dGold(0.35 + 0.65 * m); vec3 op = dHue(m * 0.8 + q.p.x / 120.0 - t) * 0.75 + vec3(0.25, 0.25, 0.28);
vec3 vein = mix(au, op, smoothstep(0.55, 1.0, G) * smoothstep(0.6, 1.6, wide - cut));
c = c * (1.0 - 0.22 * smoothstep(1.1, 0.0, cut - wide)); c = mix(c, vein, in1);
c = dGloss(c, q, t, 0.20);
return c;`],
];
