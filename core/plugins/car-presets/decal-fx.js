"use strict";

/**
 * Moving decals: what moves, and how. A layer that moves carries a recipe ("anim"), never a film: the name of an effect
 * from the list here and numbers within limits. The graphics card works the picture out for every moment, in the editor
 * (WebGL) and in Rocket League (Direct3D, bakkesmod/src/anim_gpu.cpp).
 *
 * The mathematics of the effects stands here once (SHADER, between the two marks): the plugin's build takes the very
 * same text (bakkesmod/CMakeLists.txt), and both only put their own words for "vec3", "mix" and the noise in front. So
 * what the editor shows is what the game shows. Only words both languages have: no loops, no matrices, floats with a dot.
 *
 *   vec3 decalFx(float fx, vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c)
 *     under  the still decal's colour at this place, as a screen has it (not linear)
 *     p      the place on the car: x tail 0 .. nose 1, y how high, z how far from the middle; all in car lengths
 *     soft   how big one point of the picture is there: lines are never finer than that
 *     how    where in its loop it is (0..1), how fine the pattern is, how strong, which way (DIRS)
 *     a b c  the recipe's colours
 *
 * In the game window this file hands its functions to the others as ctx.decalFx; Node loads it directly.
 */

const SHADER = /*FX-BEGIN*/ `
float fxVein(float n, float wide, float aa) { return 1.0 - smoothstep(wide * 0.35, wide + aa, abs(n - 0.5)); }

// the car turned so that what moves always goes towards x = 0
vec3 fxAlong(vec3 p, float way) {
  if (way < 0.5) return p;
  if (way < 1.5) return vec3(1.0 - p.x, p.y, p.z);
  if (way < 2.5) return vec3(1.0 - p.y, p.x, p.z);
  return vec3(p.y, p.x, p.z);
}

// energy running over the car: a slow glow, bright lines in it, and fine quick ones over them. The noise repeats after
// 8 cells and every layer moves by whole repeats in one loop: the end is the beginning
vec3 fxFlow(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 q = fxAlong(p, how.w) * how.y;
  float at = how.x * 8.0;
  float fine = soft * how.y;
  float bend = fxNoise(vec3(q.x * 3.0 + at, q.y * 5.0, q.z * 5.0)) - 0.5;
  q = q + vec3(0.0, bend * 0.10, bend * 0.12);
  float deep = fxNoise(vec3(q.x * 4.0 + at, q.y * 7.0, q.z * 7.0));
  float middle = fxNoise(vec3(q.x * 5.0 + at * 2.0, q.y * 13.0 + 7.0, q.z * 13.0));
  float quick = fxNoise(vec3(q.x * 7.0 + at * 4.0, q.y * 22.0 + 3.0, q.z * 22.0 + 5.0));
  float halo = 1.0 - smoothstep(0.0, 0.16, abs(middle - 0.5));
  vec3 col = under * mix(0.62, 1.12, smoothstep(0.25, 0.8, deep));
  col = mix(col, a, halo * halo * (0.30 + 0.55 * deep));
  col = mix(col, b, fxVein(middle, 0.035, fine * 13.0) * (0.45 + 0.55 * deep));
  col = mix(col, c, fxVein(quick, 0.022, fine * 22.0) * 0.8 * smoothstep(0.35, 0.7, deep));
  return mix(under, col, how.z);
}

// breathing: the colour goes down and comes back, and at the top of it the light shines through. In faster than out
vec3 fxPulse(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  float turn = pow(how.x, 0.8);
  float breath = 0.5 - 0.5 * cos(turn * 6.2831853);
  breath = breath * breath * (3.0 - 2.0 * breath);
  vec3 col = under * mix(1.0 - 0.65 * how.z, 1.0, breath);
  return mix(col, a, how.z * 0.75 * breath * breath);
}

vec3 decalFx(float fx, vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  if (fx < 0.5) return under;
  if (fx < 1.5) return clamp(fxFlow(under, p, soft, how, a, b, c), 0.0, 1.0);
  return clamp(fxPulse(under, p, soft, how, a, b, c), 0.0, 1.0);
}
` /*FX-END*/;

/** which way it runs; the place in the list is the number in the shader */
const DIRS = ["back", "front", "up", "down"];
/**
 * The effects. nr: the number in the shader; loop: seconds at full speed 100; least: no loop is shorter (nothing flashes
 * more than three times a second); shape: it needs to know the car's shape; dir, scale: it has them; colours: how many
 */
const EFFECTS = {
  flow: { nr: 1, loop: 6, least: 1.5, shape: true, dir: true, scale: true, colours: ["#1a5cd9", "#59f2ff", "#ff8cf2"], strength: 100 },
  pulse: { nr: 2, loop: 2.8, least: 0.7, shape: false, dir: false, scale: false, colours: ["#ffffff"], strength: 70 },
};
/** so many different recipes in one decal: each takes a colour of the mask picture, and the graphics card's time */
const MAX_TRACKS = 3;
const MASK_SIDE = 1024;

const HEX = /^#[0-9a-f]{6}$/i;
const within = (v, lo, hi, d) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v * 100) / 100)) : d);

/**
 * A recipe, every value within its limits; null when it is none (an effect we do not have, too: from a newer version).
 * { fx, speed: 10..400 %, dir, scale: 25..400 %, strength: 0..100, phase: 0..1, colours: ["#rrggbb"], loop: 1..30 s }
 */
function clean(x) {
  const e = x && typeof x === "object" && typeof x.fx === "string" && Object.prototype.hasOwnProperty.call(EFFECTS, x.fx) ? EFFECTS[x.fx] : null;
  if (!e) return null;
  const loop = within(x.loop, 1, 30, e.loop);
  const given = Array.isArray(x.colours) ? x.colours : [];
  return {
    fx: x.fx,
    speed: Math.min(within(x.speed, 10, 400, 100), Math.floor((loop / e.least) * 100)),
    dir: e.dir && DIRS.includes(x.dir) ? x.dir : DIRS[0],
    scale: e.scale ? within(x.scale, 25, 400, 100) : 100,
    strength: within(x.strength, 0, 100, e.strength),
    phase: within(x.phase, 0, 1, 0),
    colours: e.colours.map((c, i) => (typeof given[i] === "string" && HEX.test(given[i]) ? given[i].toLowerCase() : c)),
    loop,
  };
}
/** the recipes of a whole decal as a file or a friend brings them */
const cleanTracks = (list) => (Array.isArray(list) ? list : []).slice(0, MAX_TRACKS).map(clean).filter(Boolean);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** where in its loop a recipe is at this moment (seconds, any clock): 0..1. The plugin counts the same way (anim.cpp) */
function phase(track, seconds) {
  const v = (seconds * track.speed) / 100 / track.loop + track.phase;
  return v - Math.floor(v);
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** a recipe as the shader takes it */
function numbers(track, seconds) {
  const e = EFFECTS[track.fx];
  const [a, b, c] = [0, 1, 2].map((i) => rgb(track.colours[Math.min(i, track.colours.length - 1)]));
  return { fx: e.nr, how: [phase(track, seconds), 100 / track.scale, track.strength / 100, DIRS.indexOf(track.dir)], a, b, c };
}

/** smooth noise of 8 x 8 x 8 cells that goes on at its end, 64 points a side, 0..65535; the plugin makes the same one */
function noiseBox() {
  const N = 64, CELLS = 8;
  const hash = (x, y, z) => {
    let v = (Math.imul(x & 7, 374761393) + Math.imul(y & 7, 668265263) + Math.imul(z & 7, 2246822519) + 99) >>> 0;
    v = Math.imul(v ^ (v >>> 13), 1274126177) >>> 0;
    v = Math.imul(v ^ (v >>> 15), 2246822519) >>> 0;
    return ((v ^ (v >>> 16)) & 0xffff) / 65535;
  };
  const corner = [];
  for (let z = 0; z < 8; z++) for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) corner.push(hash(x, y, z));
  const at = (x, y, z) => corner[((z & 7) * 8 + (y & 7)) * 8 + (x & 7)];
  const mix = (a, b, k) => a + (b - a) * k;
  const cell = [], inside = [];
  for (let i = 0; i < N; i++) {
    const p = ((i + 0.5) * CELLS) / N, f = p - Math.floor(p);
    cell.push(Math.floor(p));
    inside.push(f * f * f * (f * (f * 6 - 15) + 10));
  }
  const out = new Uint16Array(N * N * N);
  for (let z = 0; z < N; z++)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const [a, b, c] = [cell[x], cell[y], cell[z]];
        const layer = (k) => mix(mix(at(a, b, c + k), at(a + 1, b, c + k), inside[x]), mix(at(a, b + 1, c + k), at(a + 1, b + 1, c + k), inside[x]), inside[y]);
        out[(z * N + y) * N + x] = Math.floor(mix(layer(0), layer(1), inside[z]) * 65535 + 0.5);
      }
  return out;
}

/** the shader for WebGL 2: the shared text with this language's noise in front of it */
const glsl = () => `uniform highp sampler3D dfNoise;\nfloat fxNoise(vec3 cell) { return texture(dfNoise, cell / 8.0).r; }\n${SHADER}`;

// ------------------------------------------------------------------ pictures of an effect without a car (its tile)

const oneFloat = new Float32Array(1);
const itsBits = new Uint32Array(oneFloat.buffer);
/** @param {number} v a number from 0 on as a half float */
function half(v) {
  if (v < 0.00006103515625) return Math.round(v * 16777216);
  oneFloat[0] = v;
  return (itsBits[0] - 0x38000000 + 0x1000) >>> 13;
}
const halfBox = () => Uint16Array.from(noiseBox(), (v) => half(v / 65535));

/**
 * A small canvas that shows an effect on a flat piece, as if it were the side of a car.
 * draw(track, seconds, under, w, h) paints it and returns the canvas; null when this PC has no WebGL 2.
 */
function flat() {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!g) return null;
  const make = (kind, text) => {
    const s = g.createShader(kind);
    g.shaderSource(s, text);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s) || "shader");
    return s;
  };
  const p = g.createProgram();
  g.attachShader(p, make(g.VERTEX_SHADER, "#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }"));
  g.attachShader(p, make(g.FRAGMENT_SHADER, `#version 300 es\nprecision highp float;\nuniform vec2 size; uniform float fx; uniform vec4 how; uniform vec3 under, a, b, c;\nout vec4 colour;\n${glsl()}\nvoid main() { vec2 s = gl_FragCoord.xy / size; vec3 p = vec3(1.0 - s.x, s.y * size.y / size.x, 0.2) * vec3(0.72, 0.72, 1.0); colour = vec4(decalFx(fx, under, p, 0.72 / size.x, how, a, b, c), 1.0); }`));
  g.linkProgram(p);
  if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || "shader");
  g.useProgram(p);
  const u = Object.fromEntries(["size", "fx", "how", "under", "a", "b", "c", "dfNoise"].map((n) => [n, g.getUniformLocation(p, n)]));
  g.bindTexture(g.TEXTURE_3D, g.createTexture());
  g.texImage3D(g.TEXTURE_3D, 0, g.R16F, 64, 64, 64, 0, g.RED, g.HALF_FLOAT, halfBox());
  for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_3D, k, g.LINEAR);
  return {
    draw(track, seconds, under, w, h) {
      if (canvas.width !== w || canvas.height !== h) (canvas.width = w), (canvas.height = h);
      g.viewport(0, 0, w, h);
      const n = numbers(track, seconds);
      g.uniform2f(u.size, w, h);
      g.uniform1f(u.fx, n.fx);
      g.uniform4fv(u.how, n.how);
      g.uniform3fv(u.under, rgb(under));
      g.uniform3fv(u.a, n.a);
      g.uniform3fv(u.b, n.b);
      g.uniform3fv(u.c, n.c);
      g.drawArrays(g.TRIANGLES, 0, 3);
      return canvas;
    },
    stop() {
      const lose = g.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext();
    },
  };
}

const FX = { EFFECTS, DIRS, MAX_TRACKS, MASK_SIDE, SHADER, clean, cleanTracks, same, phase, numbers, noiseBox, halfBox, half, glsl, flat };

/** game window: share the functions with the plugin's other files */
module.exports = function activate(ctx) {
  ctx.decalFx = FX;
};
Object.assign(module.exports, FX);
