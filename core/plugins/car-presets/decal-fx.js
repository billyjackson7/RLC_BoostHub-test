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
 *     fx     the effect's number, for a pattern + a tenth of its tile's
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

// three numbers without an order, 0..1, the same for the same cell: two corners of the noise, stirred
vec3 fxAny(vec3 cell) {
  float m = fxNoise(cell), n = fxNoise(cell * 0.73 + vec3(2.4, 2.4, 2.4));
  return fract(vec3(m * 5.31 + n * 13.7, m * 11.9 + n * 3.7, m * 3.3 + n * 17.1));
}
// the car's side and its top rolled out into one plane, both sides alike
vec2 fxSheet(vec3 p) { return vec2(p.x, p.y - 0.9 * p.z); }

// thick liquid: two slow currents bend the noise that is looked at, its heights are the colours
vec3 fxLiquid(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 q = p * how.y;
  float at = how.x * 8.0;
  float one = fxNoise(q * 2.6 + vec3(at, 0.0, 3.0)) - 0.5;
  float two = fxNoise(q * 2.6 + vec3(5.0, at, 0.0)) - 0.5;
  vec3 w = q + vec3(one, two, one - two) * 0.42;
  float v = fxNoise(w * 4.8 + vec3(0.0, 0.0, at)) * 0.66 + fxNoise(w * 11.0 + vec3(at, 4.0, 0.0)) * 0.34;
  float fine = soft * how.y * 9.0 + 0.012;
  vec3 col = mix(under, a, smoothstep(0.36 - fine, 0.36 + fine + 0.05, v));
  col = mix(col, b, smoothstep(0.49 - fine, 0.49 + fine + 0.04, v));
  col = mix(col, c, smoothstep(0.62 - fine, 0.62 + fine + 0.03, v));
  // the light on its surface
  float light = fxVein(v, 0.018, fine) * smoothstep(0.40, 0.62, v);
  return mix(under, col + vec3(0.22, 0.22, 0.22) * light, how.z);
}

// the colours wander over the car one after the other. Without a shape (how.y 0) the whole car changes at once
vec3 fxShift(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 q = fxAlong(p, how.w) * how.y;
  float t = fract(q.x * 0.55 + q.y * 0.18 + how.x) * 3.0;
  float k = fract(t);
  k = k * k * (3.0 - 2.0 * k);
  vec3 col = mix(c, a, k);
  if (t < 1.0) col = mix(a, b, k);
  else if (t < 2.0) col = mix(b, c, k);
  float light = dot(under, vec3(0.30, 0.59, 0.11));
  return mix(under, col * (0.82 + 0.36 * light), how.z);
}

// a gloss goes over the car, slanted, with a thin line behind it; then a rest
vec3 fxShine(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 q = fxAlong(p, how.w);
  float go = clamp(how.x / 0.62, 0.0, 1.0);
  go = go * go * (3.0 - 2.0 * go);
  float x = q.x + 0.38 * q.y - 0.22 * q.z - (1.75 - 2.35 * go);
  float wide = 0.085 / how.y;
  float body = exp(-x * x / (wide * wide));
  float trail = x - wide * 2.1;
  float thin = wide * 0.22 + soft;
  trail = exp(-trail * trail / (thin * thin));
  vec3 col = mix(under, a, clamp(body * 0.62 + trail * 0.75, 0.0, 1.0));
  return mix(under, col + a * body * 0.22, how.z);
}

// lightning: fine lines that stand still for a moment and light up in places, with a glow around them
vec3 fxElectric(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 q = fxAlong(p, how.w) * how.y;
  float at = how.x * 8.0;
  float fine = soft * how.y;
  float jag = fxNoise(q * 17.0 + vec3(0.0, at * 2.0, 0.0)) - 0.5;
  vec3 w = q + vec3(jag, -jag, jag) * 0.045;
  float path = fxNoise(w * vec3(7.0, 11.0, 11.0) + vec3(at, 0.0, 2.0));
  float side = fxNoise(w * vec3(13.0, 21.0, 21.0) + vec3(at * 2.0, 6.0, 0.0));
  float lit = smoothstep(0.42, 0.72, fxNoise(q * vec3(3.0, 2.0, 2.0) + vec3(at * 3.0, 0.0, at)));
  float near1 = abs(path - 0.5), near2 = abs(side - 0.5);
  vec3 col = mix(under, a, clamp(exp(-near1 * 26.0) * 0.75 * lit + exp(-near2 * 34.0) * 0.35 * lit, 0.0, 1.0));
  col = mix(col, b, clamp(fxVein(path, 0.020, fine * 12.0) * (0.30 + lit) + fxVein(side, 0.014, fine * 22.0) * (0.08 + lit * 0.8), 0.0, 1.0));
  return mix(under, col, how.z);
}

// flames: hot where they begin (nose, tail, ground, roof), torn into tongues the further they get
vec3 fxFlames(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 q = vec3(p.x, p.y, p.z);
  if (how.w > 2.5) q = vec3(p.y * 2.5, p.x, p.z);
  else if (how.w > 1.5) q = vec3(1.0 - p.y * 2.5, p.x, p.z);
  else if (how.w > 0.5) q = vec3(1.0 - p.x, p.y, p.z);
  float at = how.x * 8.0;
  vec3 w = q * how.y;
  float bend = fxNoise(w * vec3(2.5, 6.0, 6.0) + vec3(at, 0.0, 0.0)) - 0.5;
  w = w + vec3(0.0, bend * 0.10, bend * 0.10);
  float n = fxNoise(w * vec3(2.2, 9.0, 9.0) + vec3(at * 2.0, 0.0, 0.0)) * 0.55 + fxNoise(w * vec3(4.6, 19.0, 19.0) + vec3(at * 3.0, 3.0, 5.0)) * 0.30 + fxNoise(w * vec3(9.0, 38.0, 38.0) + vec3(at * 5.0, 1.0, 2.0)) * 0.15;
  float f = q.x * 1.25 - 0.55 + (n - 0.5) * 2.1;
  float fine = soft * how.y * 20.0;
  vec3 col = mix(under, a, smoothstep(0.0 - fine, 0.16 + fine, f));
  col = mix(col, b, smoothstep(0.20 - fine, 0.52 + fine, f));
  col = mix(col, c, smoothstep(0.56 - fine, 1.0 + fine, f));
  return mix(under, col, how.z);
}

// one sheet of stars: each has its place, its size and its time; how bright it is here
float fxStar(vec2 g, float at, float fine, float seed) {
  vec2 i = floor(g);
  vec3 cell = vec3(i.x, i.y, seed);
  vec3 any = fxAny(cell);
  float r = any.x, s = any.y, u = any.z;
  vec2 d = g - i - vec2(0.5, 0.5) - (vec2(s, u) - vec2(0.5, 0.5)) * 0.56;
  float turn = fract(at * (1.0 + floor(s * 2.0)) + u);
  float shine = smoothstep(0.0, 0.3, turn) * (1.0 - smoothstep(0.42, 0.95, turn));
  float size = 0.030 + 0.055 * r * r;
  float far = length(d);
  float core = 1.0 - smoothstep(size * 0.6, size + fine, far);
  // four rays on the big ones
  float ray = exp(-abs(d.x) / (size * 0.35 + fine)) * exp(-abs(d.y) / (size * 2.6)) + exp(-abs(d.y) / (size * 0.35 + fine)) * exp(-abs(d.x) / (size * 2.6));
  float glow = exp(-far * far / (size * size * 6.0)) * 0.4;
  return step(0.38, r) * shine * clamp(core + glow + ray * smoothstep(0.45, 0.9, r) * 0.7, 0.0, 1.0);
}
vec3 fxStars(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec2 g = fxSheet(p) * how.y;
  float one = fxStar(g * 9.0, how.x, soft * how.y * 9.0, 1.0);
  float two = fxStar(g * 17.0 + vec2(4.0, 2.0), how.x, soft * how.y * 17.0, 3.0);
  float three = fxStar(g * 29.0 + vec2(1.0, 6.0), how.x, soft * how.y * 29.0, 6.0);
  vec3 col = mix(under, b, three * 0.55);
  col = mix(col, b, two * 0.8);
  col = mix(col, a, one);
  return mix(under, col, how.z);
}

// a tile, 0..1: stripes, arrows, squares, dots, honeycomb. g: in tiles; fine: how big a point is there
float fxTiled(vec2 g, float kind, float fine) {
  vec2 f = fract(g) - vec2(0.5, 0.5);
  if (kind < 0.5) return clamp((0.25 - abs(fract(g.x + g.y) - 0.5)) / fine + 0.5, 0.0, 1.0);
  if (kind < 1.5) return clamp((0.25 - abs(fract(g.x + abs(f.y)) - 0.5)) / fine + 0.5, 0.0, 1.0);
  if (kind < 2.5) {
    float x = clamp((abs(f.x) - 0.25) / fine + 0.5, 0.0, 1.0), y = clamp((abs(f.y) - 0.25) / fine + 0.5, 0.0, 1.0);
    return x * (1.0 - y) + y * (1.0 - x);
  }
  if (kind < 3.5) return clamp((0.30 - length(f)) / fine + 0.5, 0.0, 1.0);
  vec2 r = vec2(1.0, 1.7320508);
  vec2 q = g;
  vec2 m = q - r * floor(q / r) - r * 0.5;
  vec2 n = q - r * 0.5;
  n = n - r * floor(n / r) - r * 0.5;
  if (dot(n, n) < dot(m, m)) m = n;
  m = abs(m);
  return 1.0 - clamp((0.5 - max(m.x, m.x * 0.5 + m.y * 0.8660254) - 0.055) / fine + 0.5, 0.0, 1.0);
}
// a pattern that runs over the car, turns or grows; the tiles from here, or the player's own picture
vec3 fxPattern(vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c, float kind) {
  vec2 v = fxSheet(p) * how.y * 8.0;
  float fine = max(soft * how.y * 8.0, 0.004);
  float at = how.x;
  // four tiles in a loop; honeycombs are not as high as wide
  float high = 4.0;
  if (kind > 3.5 && kind < 4.5) high = 3.4641016;
  vec2 g = v, g2 = v;
  float other = 0.0;
  if (how.w < 0.5) g = v + vec2(at * 4.0, 0.0);
  else if (how.w < 1.5) g = v - vec2(at * 4.0, 0.0);
  else if (how.w < 2.5) g = v - vec2(0.0, at * high);
  else if (how.w < 3.5) g = v + vec2(0.0, at * high);
  else if (how.w < 4.5) {
    float x = cos(at * 6.2831853), y = sin(at * 6.2831853);
    vec2 d = v - vec2(4.0, 0.0) * how.y;
    g = vec2(d.x * x - d.y * y, d.x * y + d.y * x);
  } else {
    // twice as big in one loop; a second one, half a loop behind, takes over before the end shows
    vec2 d = v - vec2(4.0, 0.0) * how.y;
    float k = fract(at + 0.5);
    g = d * pow(2.0, 0.5 - at);
    g2 = d * pow(2.0, 0.5 - k);
    other = abs(2.0 * at - 1.0);
    other = other * other * (3.0 - 2.0 * other);
  }
  vec4 one, two;
  if (kind > 4.5) {
    float far = log2(max(fine * 512.0, 1.0));
    // a picture's top is where the car's is
    one = fxTile(vec2(g.x, -g.y), far);
    two = fxTile(vec2(g2.x, -g2.y), far);
  } else {
    vec3 ink = mix(a, b, 0.5 - 0.5 * cos((p.x + p.y) * 6.2831853));
    one = vec4(ink, fxTiled(g, kind, fine * 1.4));
    two = one;
    if (other > 0.0) two = vec4(ink, fxTiled(g2, kind, fine * 1.4));
  }
  vec3 col = mix(mix(under, one.rgb, one.a), mix(under, two.rgb, two.a), other);
  return mix(under, col, how.z);
}

vec3 decalFx(float fx, vec3 under, vec3 p, float soft, vec4 how, vec3 a, vec3 b, vec3 c) {
  vec3 col = under;
  if (fx < 0.5) return under;
  if (fx < 1.5) col = fxFlow(under, p, soft, how, a, b, c);
  else if (fx < 2.5) col = fxPulse(under, p, soft, how, a, b, c);
  else if (fx < 3.5) col = fxLiquid(under, p, soft, how, a, b, c);
  else if (fx < 4.5) col = fxShift(under, p, soft, how, a, b, c);
  else if (fx < 5.5) col = fxShine(under, p, soft, how, a, b, c);
  else if (fx < 6.5) col = fxElectric(under, p, soft, how, a, b, c);
  else if (fx < 7.5) col = fxFlames(under, p, soft, how, a, b, c);
  else if (fx < 8.5) col = fxStars(under, p, soft, how, a, b, c);
  else col = fxPattern(under, p, soft, how, a, b, c, floor((fx - 9.0) * 10.0 + 0.5));
  return clamp(col, 0.0, 1.0);
}
` /*FX-END*/;

/** which way it runs; the place in the list is the number in the shader. "turn" and "grow" are for patterns */
const DIRS = ["back", "front", "up", "down", "turn", "grow"];
const FOUR = DIRS.slice(0, 4);
/** the tiles of a pattern; "picture": the layer's own one */
const TILES = ["stripes", "arrows", "squares", "dots", "honeycomb", "picture"];
/**
 * The effects. nr: the number in the shader; loop: seconds at full speed 100; least: no loop is shorter (nothing flashes
 * more than three times a second); shape: it needs to know the car's shape; dirs: the ways it can go (the first unless
 * told otherwise), none: it has none; scale: its size can be set; colours: as many as it has; tile: it is made of tiles.
 * bakkesmod/src/anim.cpp has the same list (test/car-presets-decal-anim.test.js holds them against each other)
 */
const EFFECTS = {
  flow: { nr: 1, loop: 6, least: 1.5, shape: true, dirs: FOUR, scale: true, colours: ["#1a5cd9", "#59f2ff", "#ff8cf2"], strength: 100 },
  liquid: { nr: 3, loop: 14, least: 4, shape: true, dirs: [], scale: true, colours: ["#2b1f8f", "#a02bd6", "#ff9ad5"], strength: 100 },
  pulse: { nr: 2, loop: 2.8, least: 0.7, shape: false, dirs: [], scale: false, colours: ["#ffffff"], strength: 70 },
  shift: { nr: 4, loop: 8, least: 3, shape: false, dirs: FOUR, scale: true, colours: ["#ff3fa4", "#5a2fc2", "#19c8c0"], strength: 100 },
  shine: { nr: 5, loop: 4, least: 1.2, shape: true, dirs: FOUR, scale: true, colours: ["#ffffff"], strength: 85 },
  electric: { nr: 6, loop: 7, least: 4, shape: true, dirs: FOUR, scale: true, colours: ["#1e6bff", "#d9f6ff"], strength: 100 },
  flames: { nr: 7, loop: 5, least: 2, shape: true, dirs: FOUR, scale: true, colours: ["#c81e00", "#ff8a00", "#ffe66b"], strength: 100 },
  stars: { nr: 8, loop: 5, least: 2.8, shape: false, dirs: [], scale: true, colours: ["#ffffff", "#9fd0ff"], strength: 100 },
  pattern: { nr: 9, loop: 6, least: 2, shape: true, dirs: DIRS, scale: true, colours: ["#ffffff", "#57b5f0"], strength: 90, tile: true },
};
/** so many different recipes in one decal: each takes a colour of the mask picture, and the graphics card's time */
const MAX_TRACKS = 3;
const MASK_SIDE = 1024;
/** the player's own picture as a tile: one in a decal */
const TILE_SIDE = 512;

const HEX = /^#[0-9a-f]{6}$/i;
const within = (v, lo, hi, d) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v * 100) / 100)) : d);

/**
 * A recipe, every value within its limits; null when it is none (an effect we do not have, too: from a newer version).
 * { fx, speed: 10..400 %, dir, scale: 25..400 %, strength: 0..100, phase: 0..1, colours: ["#rrggbb"], loop: 1..30 s, tile: TILES }
 */
function clean(x) {
  const e = x && typeof x === "object" && typeof x.fx === "string" && Object.prototype.hasOwnProperty.call(EFFECTS, x.fx) ? EFFECTS[x.fx] : null;
  if (!e) return null;
  const loop = within(x.loop, 1, 30, e.loop);
  const given = Array.isArray(x.colours) ? x.colours : [];
  return {
    fx: x.fx,
    speed: Math.min(within(x.speed, 10, 400, 100), Math.floor((loop / e.least) * 100)),
    dir: e.dirs.includes(x.dir) ? x.dir : e.dirs[0] || DIRS[0],
    scale: e.scale ? within(x.scale, 25, 400, 100) : 100,
    strength: within(x.strength, 0, 100, e.strength),
    phase: within(x.phase, 0, 1, 0),
    colours: e.colours.map((c, i) => (typeof given[i] === "string" && HEX.test(given[i]) ? given[i].toLowerCase() : c)),
    loop,
    ...(e.tile ? { tile: TILES.includes(x.tile) ? x.tile : TILES[0] } : {}),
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
/** a recipe as the shader takes it; shapeless: a car whose shape nobody knows (withMap in the plugin does the same) */
function numbers(track, seconds, shapeless) {
  const e = EFFECTS[track.fx];
  const [a, b, c] = [0, 1, 2].map((i) => rgb(track.colours[Math.min(i, track.colours.length - 1)]));
  return { fx: e.nr + (e.tile ? TILES.indexOf(track.tile) / 10 : 0), how: [phase(track, seconds), shapeless && track.fx === "shift" ? 0 : 100 / track.scale, track.strength / 100, DIRS.indexOf(track.dir)], a, b, c };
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
const glsl = () => `uniform highp sampler3D dfNoise;\nuniform sampler2D dfTile;\nfloat fxNoise(vec3 cell) { return texture(dfNoise, cell / 8.0).r; }\nvec4 fxTile(vec2 uv, float far) { return textureLod(dfTile, uv, far); }\n${SHADER}`;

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
  const u = Object.fromEntries(["size", "fx", "how", "under", "a", "b", "c", "dfNoise", "dfTile"].map((n) => [n, g.getUniformLocation(p, n)]));
  g.bindTexture(g.TEXTURE_3D, g.createTexture());
  g.texImage3D(g.TEXTURE_3D, 0, g.R16F, 64, 64, 64, 0, g.RED, g.HALF_FLOAT, halfBox());
  for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_3D, k, g.LINEAR);
  g.uniform1i(u.dfTile, 1);
  g.activeTexture(g.TEXTURE1);
  g.bindTexture(g.TEXTURE_2D, g.createTexture());
  for (const k of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(g.TEXTURE_2D, k, g.LINEAR);
  g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array(4));
  return {
    /** the picture of a "picture" pattern, a canvas */
    tile(c) {
      g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c);
    },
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

const FX = { EFFECTS, DIRS, TILES, TILE_SIDE, MAX_TRACKS, MASK_SIDE, SHADER, clean, cleanTracks, same, phase, numbers, noiseBox, halfBox, half, glsl, flat };

/** game window: share the functions with the plugin's other files */
module.exports = function activate(ctx) {
  ctx.decalFx = FX;
};
Object.assign(module.exports, FX);
