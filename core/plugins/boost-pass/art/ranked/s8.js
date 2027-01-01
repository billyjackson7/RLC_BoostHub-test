"use strict";
// season 8, the arcade: nothing but eight ideas
module.exports = [
  ["Cardboard", `
float fl = dN(vec3(q.s.x * 2.4, q.s.y * 0.05, q.pid * 9.0));
vec3 c = mix(vec3(0.60, 0.43, 0.27), vec3(0.74, 0.55, 0.36), 0.5 * fl + 0.5 * dF(dQ(q, 0.10)));
c = c * (0.94 + 0.08 * dWave(q.s.x / 0.75));
c = c * (1.0 - 0.35 * smoothstep(0.9, 0.0, q.e)) + vec3(0.20, 0.16, 0.10) * dLine(q.e, 0.05, soft);
float tp = min(abs(q.p.x + 22.0 + 2.0 * (dN(vec3(q.s.y * 0.2, 1.0, 2.0)) - 0.5)) - 3.1, abs(q.p.x - 36.0) - 3.1), in1 = dIn(tp, soft);
vec3 tape = mix(vec3(0.70, 0.49, 0.22), vec3(0.95, 0.78, 0.48), dP2(dMirror(dQ(q, 0.05), 0.8)));
c = mix(c, tape, in1 * 0.86);
c = mix(c, c * 0.72, dLine(abs(tp), 0.06, soft));
vec2 d = dSide(q, 8.0, 10.0);
if (abs(d.x) < 30.0) {
  float w1 = (dN(vec3(q.s * 0.45, 2.0)) - 0.5) * 0.9, ink = 9.0;
  ink = min(ink, abs(length(d - vec2(0.0, 1.0)) - 6.4 + w1));
  ink = min(ink, max(abs(length(d - vec2(0.0, 1.6)) - 3.6 + w1 * 0.6), d.y - 0.4));
  ink = min(ink, min(length((d - vec2(-2.3, 3.2)) * vec2(1.0, 0.6)), length((d - vec2(2.3, 3.2)) * vec2(1.0, 0.6))) - 0.42);
  c = mix(c, vec3(0.07, 0.07, 0.09), (1.0 - smoothstep(0.28, 0.42 + 0.08 * soft, ink)) * (0.72 + 0.28 * dN(dQ(q, 2.2))));
}
return dMatt(c, q);`],
  ["Pocket LCD", `
float u = 1.5;
vec2 i = floor(q.s / u), f = fract(q.s / u);
float X = i.x + floor(t * 96.0), Y = i.y, g = 0.0;
float hill = floor(7.0 + 3.0 * sin(X * 0.13) + 2.0 * sin(X * 0.31)), far1 = floor(13.0 + 4.0 * sin((i.x + floor(t * 24.0)) * 0.26179939));
if (Y < far1) g = 1.0;
if (Y < hill) g = step(0.5, fract((X + Y) * 0.5)) + 1.0;
if (Y < 4.0) g = 3.0;
if (Y < 3.0) g = step(0.5, fract(floor((X + step(0.5, fract(Y * 0.5)) * 2.0) / 4.0) * 0.5)) + 1.0;
vec2 cl = vec2(i.x + floor(t * 24.0) - 24.0 * floor((i.x + floor(t * 24.0)) / 24.0), Y - 24.0);
if (length((cl - vec2(8.0, 0.0)) * vec2(0.55, 1.2)) < 3.0 || length((cl - vec2(13.0, 1.0)) * vec2(0.7, 1.0)) < 2.6) g = 1.0;
float px = i.x - 6.0, hop = floor(9.0 * abs(sin(6.2831853 * 3.0 * t))), py = Y - 4.0 - hop;
if (px >= 0.0 && px < 7.0 && py >= 0.0 && py < 8.0) { float m = min(px, 6.0 - px); g = (py > 6.5 && m < 1.5) || (py < 1.5 && m > 1.5) ? g : 3.0; if (py > 3.5 && py < 5.5 && m > 0.5 && m < 1.5) g = 0.0; }
vec3 c = g < 0.5 ? vec3(0.60, 0.70, 0.22) : g < 1.5 ? vec3(0.44, 0.56, 0.19) : g < 2.5 ? vec3(0.19, 0.36, 0.17) : vec3(0.055, 0.17, 0.085);
float gr = smoothstep(0.02, 0.10, min(f.x, f.y));
c = c * (0.86 + 0.14 * gr);
return dMatt(c, q);`],
  ["Pinball", `
vec3 c = mix(vec3(0.16, 0.022, 0.035), vec3(0.34, 0.045, 0.06), dF(dQ(q, 0.03)));
float ray1 = dWave(fxAngle(q.s.y - 12.0, q.s.x - 8.0) / 6.2831853 * 14.0);
c = mix(c, vec3(0.90, 0.60, 0.12), step(0.5, ray1) * 0.16);
vec2 g = (q.s + vec2(4.0, 2.0)) / 15.5, i = floor(g), h = dH2(i + vec2(1.0, 3.0)), o = (g - i - vec2(0.5, 0.5) - (h - vec2(0.5, 0.5)) * 0.28) * 15.5;
float r = length(o), hit = dP4(dWave(h.x * 3.0 - 4.0 * t)), on = step(0.18, h.y), R = 4.6 + 0.5 * hit;
float lt = dSat(0.5 + dot(o / max(r, 0.01), vec2(-0.5, 0.7)) * 0.6);
c = mix(c, c * 0.35, on * smoothstep(R + 2.2, R, length(o + vec2(-0.8, 1.2))));
c = mix(c, mix(vec3(0.95, 0.93, 0.88), dGold(lt), step(0.5, h.x)), on * dIn(r - R, soft));
c = mix(c, vec3(0.82, 0.06, 0.07), on * dIn(abs(r - R * 0.72) - R * 0.12, soft));
c = mix(c, vec3(1.0, 0.86, 0.35) * (0.45 + 0.9 * hit), on * dIn(r - R * 0.46, soft));
c = c + vec3(1.0, 0.72, 0.25) * (on * hit * exp(-max(r - R, 0.0) * 0.45) * 0.75);
vec4 st = dPic(o / (R * 0.44), 50.0);
c = mix(c, vec3(0.45, 0.10, 0.03), smoothstep(-0.02, 0.06, st.x) * on);
float bx = -30.0 + 90.0 * dTri(t * 3.0), by = 14.0 + 22.0 * (dTri(t * 5.0 + 0.2) - 0.5); vec2 ball = q.s - vec2(bx, by);
float br = length(ball); c = mix(c, dSteel(dSat(0.35 + 0.35 * (ball.y - ball.x) / 2.6)), dIn(br - 2.6, soft)); c = c + vec3(1.0, 1.0, 1.0) * exp(-length(ball - vec2(-0.9, 1.0)) * 2.4) * step(br, 2.6);
return c;`],
  ["Falling Blocks", `
float u = 3.1;
vec2 s = q.s + vec2(0.0, 2.0), i = floor(s / u), f = fract(s / u);
float fill = floor(2.0 + 5.5 * dN(vec3(i.x * 0.16, 2.0, 5.0)));
float drop = i.y + floor(t * 72.0), id = 0.0, on = step(i.y, fill);
if (on > 0.5) id = dH1(vec2(floor((i.x + step(0.5, fract(i.y * 0.5)) * 2.0) / 3.0), floor(i.y / 1.0)));
else { vec2 b = vec2(floor(i.x / 5.0), floor(drop / 14.0)), l = vec2(i.x - b.x * 5.0, drop - b.y * 14.0); float h = dH1(b + vec2(3.0, 1.0)); id = h;
  float w = h < 0.25 ? step(0.5, l.x) * step(l.x, 2.5) * step(l.y, 1.5) : h < 0.5 ? step(l.x, 2.5) * step(l.y, 0.5) + step(abs(l.x - 1.0), 0.4) * step(abs(l.y - 1.0), 0.4) : h < 0.75 ? step(abs(l.x - 1.0), 0.4) * step(l.y, 3.5) : step(l.x, 1.5) * step(l.y, 0.5) + step(abs(l.x - 1.5), 0.6) * step(abs(l.y - 1.0), 0.4);
  on = step(0.5, w) * step(0.25, dH1(b)); }
vec3 k = id < 0.2 ? vec3(0.98, 0.30, 0.34) : id < 0.4 ? vec3(0.16, 0.74, 0.94) : id < 0.6 ? vec3(1.0, 0.77, 0.20) : id < 0.8 ? vec3(0.40, 0.82, 0.42) : vec3(0.66, 0.42, 0.96);
float bev = (f.y > 1.0 - f.x ? 1.0 : 0.0) * 0.5 + (f.y > f.x ? 1.0 : 0.0) * 0.5, m = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
vec3 bl = k * (m < 0.15 ? 0.60 + 0.65 * bev : 0.94 + 0.10 * f.y);
bl = bl * smoothstep(0.0, 0.05, m);
vec3 bg = vec3(0.93, 0.925, 0.90) * (1.0 - 0.07 * smoothstep(0.07, 0.03, m));
return dMatt(mix(bg, bl, on), q);`],
  ["Maze", `
float u = 5.2;
vec2 s = q.s + vec2(0.0, 1.0), i = floor(s / u), f = (fract(s / u) - vec2(0.5, 0.5)) * u;
float h = dH1(i + vec2(7.0, 3.0)), hr = dH1(i + vec2(8.0, 3.0)), hu = dH1(i + vec2(7.0, 4.0)), d = 9.0, H = u * 0.5;
float wl = step(h, 0.5), wr = step(hr, 0.5), wd = step(0.5, h), wu = step(0.5, hu);
if (wl > 0.5) d = min(d, abs(f.x + H)); if (wr > 0.5) d = min(d, abs(f.x - H));
if (wd > 0.5) d = min(d, abs(f.y + H)); if (wu > 0.5) d = min(d, abs(f.y - H));
d = min(d, min(length(f - vec2(H, H)), min(length(f + vec2(H, H)), min(length(f - vec2(H, -H)), length(f - vec2(-H, H))))));
vec3 c = vec3(0.004, 0.005, 0.020);
c = mix(c, vec3(0.13, 0.28, 1.0), dLine(abs(d - 0.52), 0.13, soft)) + vec3(0.04, 0.10, 0.60) * exp(-abs(d - 0.52) * 1.6) * 0.5;
float way = fract(t * 2.0) * 130.0 - 62.0, eaten = step(s.x, way);
float dt = length(f), big = step(0.93, dH1(i + vec2(1.0, 1.0)));
c = mix(c, vec3(1.0, 0.82, 0.66), dIn(dt - 0.42 - big * 0.9 * (0.6 + 0.4 * dWave(t * 8.0)), soft) * (1.0 - eaten));
vec2 m = vec2(s.x - way, s.y - (floor(14.0 / u) + 0.5) * u); float a = abs(fxAngle(m.y, m.x)), mo = 0.10 + 0.62 * dTri(t * 24.0);
c = mix(c, vec3(1.0, 0.86, 0.10), dIn(length(m) - 2.05, soft) * step(mo, a));
for (int k = 0; k < 3; k++) { float fk = float(k); vec2 g = vec2(s.x - way - 10.0 - 7.0 * fk, m.y); float b = g.y > 0.0 ? length(g) - 1.95 : max(abs(g.x) - 1.95, -g.y - 1.5 - 0.45 * step(0.5, fract(g.x * 0.77 + 0.5)));
  vec3 gc = k < 1 ? vec3(1.0, 0.22, 0.26) : k < 2 ? vec3(0.30, 0.92, 0.95) : vec3(1.0, 0.60, 0.85);
  c = mix(c, gc, dIn(b, soft)); vec2 ey = vec2(abs(g.x) - 0.8, g.y - 0.35); c = mix(c, vec3(1.0, 1.0, 1.0), dIn(length(ey) - 0.56, soft)); c = mix(c, vec3(0.05, 0.08, 0.5), dIn(length(ey - vec2(0.0, -0.05)) - 0.26, soft)); }
return c;`],
  ["Invaders", `
float u = 1.3;
vec2 i = floor(q.s / u), f = fract(q.s / u); float beat = floor(t * 24.0), dir = step(0.5, fract(beat / 16.0)), sh = dir > 0.5 ? 8.0 - fract(beat / 8.0) * 8.0 : fract(beat / 8.0) * 8.0;
vec2 a = vec2(i.x - floor(sh), i.y - 6.0), cell = vec2(15.0, 12.0), n = floor(a / cell), b = a - n * cell - vec2(2.0, 2.0);
vec3 c = vec3(0.020, 0.010, 0.032) + vec3(1.0, 1.0, 1.0) * step(0.9965, dH1(i + vec2(5.0, 1.0)));
if (b.x >= 0.0 && b.x < 11.0 && b.y >= 0.0 && b.y < 8.0) {
  float mx = min(b.x, 10.0 - b.x), leg = step(0.5, fract(beat * 0.5)), on = 0.0, k = n.y - 3.0 * floor(n.y / 3.0);
  if (b.y > 6.5) on = step(1.5, mx) * step(mx, 2.5) * step(k, 0.5) + step(3.5, mx) * step(0.5, k);
  else if (b.y > 5.5) on = step(2.5, mx);
  else if (b.y > 4.5) on = step(1.5, mx);
  else if (b.y > 3.5) on = step(0.5, mx) * (1.0 - step(2.5, mx) * step(mx, 3.5));
  else if (b.y > 2.5) on = 1.0;
  else if (b.y > 1.5) on = step(1.5, mx) * step(mx, 3.5) + step(mx, 0.5) * leg;
  else if (b.y > 0.5) on = leg > 0.5 ? step(1.5, mx) * step(mx, 2.5) : step(0.5, mx) * step(mx, 1.5);
  else on = leg > 0.5 ? step(2.5, mx) * step(mx, 3.5) : step(mx, 0.5);
  vec3 col = k < 0.5 ? vec3(0.80, 0.42, 1.0) : k < 1.5 ? vec3(0.42, 0.95, 0.62) : vec3(1.0, 0.45, 0.72);
  c = mix(c, col, dSat(on));
}
float sx = i.x - 10.0 - floor(20.0 * sin(6.2831853 * t)), sy = i.y - 1.0;
if (abs(sx) < 5.5 && sy >= 0.0 && sy < 4.0) c = mix(c, vec3(0.95, 0.97, 1.0), step(abs(sx), sy < 1.5 ? 5.5 : sy < 2.5 ? 1.5 : 0.5));
float by = fract(t * 6.0) * 46.0; if (abs(i.x - 10.0) < 0.6 && abs(i.y - 5.0 - by) < 2.0) c = vec3(1.0, 1.0, 1.0);
return c * (0.84 + 0.16 * step(0.16, f.y));`],
  ["Pop Art", `
vec3 red = vec3(0.90, 0.075, 0.10), yel = vec3(1.0, 0.82, 0.08), ink = vec3(0.025, 0.022, 0.030);
vec2 o = vec2(q.s.x - 10.0, q.s.y - 14.0);
float a = fxAngle(o.y, o.x) / 6.2831853, r = length(o * vec2(0.80, 1.0)), sp = dTri(a * 11.0), sp2 = dTri(a * 11.0 + 0.11);
float e1 = r - 11.0 - 7.5 * sp, e2 = r - 16.5 - 12.0 * sp2;
float ray1 = step(0.5, fract(a * 18.0));
vec2 g = dTurn(q.s, 0.52) / 1.75; float ht = length(fract(g) - vec2(0.5, 0.5));
float tone = dSat((r - 14.0) / 52.0);
vec3 c = mix(yel, mix(yel, red, 1.0 - smoothstep(0.10 + 0.52 * tone - 0.06, 0.10 + 0.52 * tone + 0.06, ht)), 1.0);
c = mix(c, vec3(0.10, 0.55, 0.92), ray1 * step(0.55, tone) * 0.0);
c = mix(c, ink, dIn(e2 - 0.9, soft)); c = mix(c, red, dIn(e2, soft));
c = mix(c, ink, dIn(e1 - 0.8, soft)); c = mix(c, vec3(0.99, 0.985, 0.96), dIn(e1, soft));
vec2 d = vec2(o.x * (q.p.z > 0.0 ? 1.0 : -1.0), o.y); float z2 = d.y > 0.0 ? max(abs(d.x - 1.6 - d.y * 0.42) - 2.5, d.y - 9.0) : max(abs(d.x - 1.1 + 0.28 * d.y) - (9.5 + d.y) * 0.30, -d.y - 9.5);
c = mix(c, ink, dIn(z2 - 0.85, soft) * step(e1, 0.0)); c = mix(c, yel, dIn(z2, soft) * step(e1, 0.0));
float sh = dSat((q.dim < 0.5 ? 1.0 : 0.0) + smoothstep(8.0, -2.0, q.p.y)); c = mix(c, ink, step(0.5, fract((q.s.x - q.s.y) / 1.7)) * step(0.55, sh) * step(0.0, e2));
return mix(c, ink, dLine(q.e, 0.17, soft));`],
  ["Voxel", `
vec3 v = dVoxel(q, 3.6, t, 0.045);
vec3 hue = dHue(v.x * 0.55 + q.p.x / 170.0 - t);
vec3 c = mix(vec3(0.035, 0.035, 0.055), hue, smoothstep(0.22, 0.62, v.x));
c = c * (0.70 + 0.9 * v.x + 0.55 * v.y);
c = mix(c, vec3(1.0, 1.0, 1.0), step(0.80, v.x) * 0.55);
c = c + hue * step(0.965, v.z) * dP4(dWave(2.0 * t + v.z * 40.0)) * 0.9;
return c;`],
];
