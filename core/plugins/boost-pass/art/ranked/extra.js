"use strict";
module.exports = `
// ---- figures of seven bars. p: cm from the middle, high: how high, w: half a bar, lean: forward, soft1: round ends
float dBar(vec2 p, float l, float w, float round1) { p = abs(p); float a = max(p.x + p.y - l, p.y - w), b = length(vec2(max(p.x - l + w, 0.0), p.y)) - w; return mix(a, b, round1); }
/** how far to the lit bars (x), to all of them (y), in cm, below 0 inside; z: which place from the left */
vec3 dCount(vec2 p, float high, float w, float lean, float round1) {
  float v = floor(max(fxGoals(), 0.0) + 0.5);
  float n = v < 10.0 ? 1.0 : v < 100.0 ? 2.0 : v < 1000.0 ? 3.0 : v < 10000.0 ? 4.0 : v < 100000.0 ? 5.0 : 6.0;
  float shrink = n < 4.5 ? 1.0 : 4.0 / n;
  p = p / shrink;
  p.x = p.x - p.y * lean;
  float step1 = high * 0.70, i = floor(p.x / step1 + n * 0.5);
  if (i < 0.0 || i > n - 0.5) return vec3(9.0, 9.0, -1.0);
  float k = n - 1.0 - i, div = k < 0.5 ? 1.0 : k < 1.5 ? 10.0 : k < 2.5 ? 100.0 : k < 3.5 ? 1000.0 : k < 4.5 ? 10000.0 : 100000.0;
  float g = floor(v / div + 0.0001);
  g = g - 10.0 * floor(g / 10.0);
  int m = g < 0.5 ? 63 : g < 1.5 ? 6 : g < 2.5 ? 91 : g < 3.5 ? 79 : g < 4.5 ? 102 : g < 5.5 ? 109 : g < 6.5 ? 125 : g < 7.5 ? 7 : g < 8.5 ? 127 : 111;
  vec2 q = vec2(p.x - (i - n * 0.5 + 0.5) * step1, p.y);
  float a = high * 0.5 - w, b = high * 0.25 - w * 0.5, x = high * 0.28 - w * 0.2, lx = x - 0.12 * w, ly = b + w * 0.35;
  float d0 = dBar(q - vec2(0.0, a), lx, w, round1), d3 = dBar(q + vec2(0.0, a), lx, w, round1), d6 = dBar(q, lx, w, round1);
  float d1 = dBar(vec2(q.y - b - w * 0.25, q.x - x), ly, w, round1), d5 = dBar(vec2(q.y - b - w * 0.25, q.x + x), ly, w, round1);
  float d2 = dBar(vec2(q.y + b + w * 0.25, q.x - x), ly, w, round1), d4 = dBar(vec2(q.y + b + w * 0.25, q.x + x), ly, w, round1);
  float all1 = min(min(min(d0, d3), min(d6, d1)), min(min(d5, d2), d4)), lit = 9.0;
  if ((m & 1) != 0) lit = min(lit, d0);
  if ((m & 2) != 0) lit = min(lit, d1);
  if ((m & 4) != 0) lit = min(lit, d2);
  if ((m & 8) != 0) lit = min(lit, d3);
  if ((m & 16) != 0) lit = min(lit, d4);
  if ((m & 32) != 0) lit = min(lit, d5);
  if ((m & 64) != 0) lit = min(lit, d6);
  return vec3(vec2(lit, all1) * shrink, i);
}
/** the places a figure can stand, each in cm from its middle and the right way round; 99: not there */
vec2 dSide(dP q, float x, float y) { if (q.az < 11.0 || q.up > 0.70) return vec2(99.0, 99.0); return vec2((q.p.x - x) * (q.p.z > 0.0 ? 1.0 : -1.0), q.p.y - y); }
vec2 dAbove(dP q, float x, float low) { if (q.up < 0.45 || q.p.y < low) return vec2(99.0, 99.0); return vec2(q.p.z, q.p.x - x); }
/** is the number known? nowhere but in Rocket League */
float dKnown() { return fxGoals() > -0.5 ? 1.0 : 0.0; }
float dIn(float d, float soft) { float s = 0.09 + 0.08 * soft; return 1.0 - smoothstep(-s, s, d); }
float dGrey(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }
/** paint that is laid on flat, with the light of a workshop on it: what has no glow */
vec3 dMatt(vec3 c, dP q) { return c * (0.72 + 0.30 * dSat(q.up) + 0.06 * dN(dQ(q, 0.9))); }
vec3 dGloss(vec3 c, dP q, float t, float k) { float m = dMirror(dQ(q, 0.022) + dRound(t, 0.0, 0.35), 0.6); return c * (0.72 + 0.35 * m) + vec3(1.0, 1.0, 1.0) * (dP4(m) * k); }
/** worn through at the edges: 1 where the metal shows */
float dWorn(dP q, float far1) { return smoothstep(0.15, -0.15, q.e - far1 * dP2(dF(dQ(q, 0.30))) * 2.6); }
/** a dark line in the car's own folds, as a model maker draws it */
vec3 dInk(vec3 c, dP q, float soft, float w) { return c * (1.0 - 0.75 * dLine(q.e, w, soft)); }
float dTri(float x) { return abs(fract(x) - 0.5) * 2.0; }
float dEase(float x) { x = dSat(x); return x * x * (3.0 - 2.0 * x); }
`;
