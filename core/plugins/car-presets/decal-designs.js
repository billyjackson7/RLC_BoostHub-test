"use strict";

/**
 * Whole designs of BoostHub's own: decals whose movement is no recipe out of the list (decal-fx.js) but a shader of its
 * own. They are data, not part of this repository. A player gets one with a code (gifts.js): signed by us, sealed for
 * them, opened from its package (gift-package.js) with the same files in it as the folder below.
 *
 * The folder is for making them, and only a developer install looks at it (`unlocked`): nothing unsigned runs on a
 * player's PC. The free ones that come with BoostHub itself (plugin free-decals) have the same folders (`shipped`).
 *
 *   decals\designs\<id>\design.json   { v: 1, id: 16 hex, name, body, side: 512 | 1024 | 2048, loop: seconds (2..30),
 *                                       maps: [{ file, side, kind: "r8" | "rg8" | "rgba8" | "rgba16" }] (at most 5) }
 *   decals\designs\<id>\shader.txt    the text, below
 *   decals\designs\<id>\still.png     2048 x 2048, the design standing still: lists, weak PCs, friends without it
 *   decals\designs\<id>\share.webp    may be missing: the same small, for a friend who does not have the design
 *   decals\designs\<id>\<map file>    side x side points, 1, 2 or 4 numbers each, red first, top row first, nothing else in it;
 *                                     what the shader needs ready made: places on the car, distances, cells, noise
 *   decals\designs\open.json          { open: [ids] }: the switch for trying them
 *
 * A shader's text only ever comes out of these packages: never from a friend, an upload or a recipe.
 *
 * THE TEXT is one for both graphics languages (WebGL 2 here, Direct3D 11 in Rocket League) and has
 *
 *   vec3 design(vec2 uv, float at, float soft)
 *     uv    the place on the picture, 0..1, 0/0 is the top left
 *     at    where in its loop it is, 0..1; 0 and 1 are the same picture
 *     soft  how many points of the picture (side) one point of the screen covers, at least 1: no line finer than that
 *     returns the colour as a screen has it (not linear)
 *
 *   there for it: vec4 fxMap0(vec2 uv) .. fxMap4(vec2 uv)   its maps, 0..1, smooth between the points
 *                 vec4 fxWrap0(vec2 uv) .. fxWrap4(vec2)    the same, and it goes on at its edges
 *                 vec4 fxPoint0(vec2 uv) .. fxPoint4(vec2)  the point itself; where the design is worked out in half the
 *                                                           size (somebody else's car), every second one
 *                 float fxNoise(vec3 cell)                  smooth noise 0..1, the same again after 8 cells (cheap)
 *
 *   Words of both languages only: vec2 vec3 vec4 ivec2 ivec3 mix fract are translated; loops, structs, functions with
 *   out, int, floor, step, smoothstep, dot, length, normalize, sin, cos, pow, exp, sqrt, abs, min, max, clamp as usual.
 *   Not: mod (x - y * floor(x / y)), atan with two numbers (fxAngle(y, x)), vec3(0.0) with one number (vec3(0.0, 0.0, 0.0)),
 *   matrices, #version, uniforms, textures, main, fwidth (soft is for that), pow of something below 0.
 *   Its own names begin with "d" and a capital letter or are `design`, so they meet none of ours.
 *
 * WHAT IT MAY COST, one decal at its `side`: 0.3 ms on an RTX 5070 Laptop, 1 ms on a Radeon 880M.
 *   bakkesmod\build\rlcc_anim_bench.exe design <package folder> <folder for pictures>   says it, and draws it
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ID = /^[a-f0-9]{16}$/;
const FILE = /^[\w-]{1,40}\.\w{1,8}$/;
const SIDES = [512, 1024, 2048];
const MAPS = 5;
const TEXT_MAX = 64 * 1024;
const BYTES = { r8: 1, rg8: 2, rgba8: 4, rgba16: 8 };

/** may this folder be used? Only a developer's own, and only when open.json names it; players have packages (gifts.js) */
function unlocked(design, home, dev) {
  if (!dev) return false;
  try {
    const list = JSON.parse(fs.readFileSync(path.join(home, "open.json"), "utf8")).open;
    return Array.isArray(list) && list.includes(design.id);
  } catch (e) {
    return false;
  }
}

/** a folder as `from` in read() */
const folder = (dir) => ({
  id: path.basename(dir),
  has: (name) => fs.existsSync(path.join(dir, name)),
  sizeOf: (name) => fs.statSync(path.join(dir, name)).size,
  read: (name) => fs.readFileSync(path.join(dir, name)),
});

/** one design, checked; throws with what is wrong with it. from: folder(dir), or an opened package (gift-package.js) */
function read(from) {
  if (typeof from === "string") from = folder(from);
  const head = from.read("design.json");
  const j = JSON.parse(head.toString("utf8"));
  const id = from.id;
  if (!j || j.v !== 1 || j.id !== id || !ID.test(id)) throw new Error("design.json does not fit its folder");
  const name = String(j.name || "").replace(/[\x00-\x1f\x7f]+/g, " ").trim().slice(0, 32);
  const [body, side, loop] = [Number(j.body), Number(j.side), Number(j.loop)];
  if (!name || !(Number.isInteger(body) && body > 0)) throw new Error("no name, or no car");
  if (!SIDES.includes(side)) throw new Error("side: " + SIDES.join(", "));
  if (!(loop >= 2 && loop <= 30)) throw new Error("loop: 2 to 30 seconds");
  const maps = Array.isArray(j.maps) ? j.maps : [];
  if (maps.length > MAPS) throw new Error(`${MAPS} maps at most`);
  for (const m of maps) {
    if (!m || !FILE.test(String(m.file)) || !SIDES.includes(m.side) || !Object.prototype.hasOwnProperty.call(BYTES, m.kind)) throw new Error("a map: file, side, kind");
    if (from.sizeOf(m.file) !== m.side * m.side * BYTES[m.kind]) throw new Error(`${m.file} has not the size of ${m.side} x ${m.side} ${m.kind}`);
  }
  const shader = from.read("shader.txt");
  const text = shader.toString("utf8");
  if (text.length > TEXT_MAX || !/\bvec3\s+design\s*\(\s*vec2\s+\w+\s*,\s*float\s+\w+\s*,\s*float\s+\w+\s*\)/.test(text)) throw new Error("shader.txt has no vec3 design(vec2 uv, float at, float soft)");
  if (/#|\bmain\s*\(|\buniform\b|\bregister\b|"/.test(text)) throw new Error("shader.txt has a word that is not for it");
  /** what makes it this design and no other: friends and Rocket League go by it. Reads every file */
  const hash = () => {
    const all = crypto.createHash("sha256");
    for (const f of ["design.json", "shader.txt", "still.png", ...maps.map((m) => m.file)]) all.update(from.read(f));
    return all.digest("hex").slice(0, 20);
  };
  return { id, name, body, side, loop, text, maps: maps.map((m) => ({ file: m.file, side: m.side, kind: m.kind })), hash, from };
}

/** the folders in decals\\designs that may be used (dev: is this a developer install?), as wraps.js takes our own decals:
 *  { id, name, body, hash, anim, picture(), thumb(), share(), rld() }. What is broken is left out, with a word to the log */
function list(home, log = console, dev = false) {
  let names = [];
  try {
    names = dev ? fs.readdirSync(home).filter((n) => ID.test(n)) : [];
  } catch (e) {
    return []; // there are none
  }
  const out = [];
  for (const n of names) {
    if (!unlocked({ id: n }, home, dev)) continue;
    try {
      const d = read(path.join(home, n));
      out.push(decal(d, d.hash()));
    } catch (e) {
      log.warn(`a design is left out: ${(e && e.message) || e}`);
    }
  }
  return out;
}
/** the designs that come with BoostHub for everybody (plugin free-decals): a folder of the app, as trusted as its code */
function shipped(home, log = console) {
  let names = [];
  try {
    names = fs.readdirSync(home).filter((n) => ID.test(n)).sort();
  } catch (e) {
    return [];
  }
  return names.flatMap((n) => {
    try {
      const d = read(path.join(home, n));
      return [decal(d, d.hash())];
    } catch (e) {
      log.warn(`a free decal is left out: ${(e && e.message) || e}`);
      return [];
    }
  });
}
/** a design as one of our own decals */
const decal = (d, hash) => {
  const may = (name) => (d.from.has(name) ? d.from.read(name) : null);
  return { id: d.id, name: d.name, body: d.body, hash, anim: true, picture: () => d.from.read("still.png"), thumb: () => may("thumb.png"), share: () => may("share.webp"), rld: () => pack(d) };
};

/**
 * The package as one file for our plugin: "RLD1" | uint32 length | { v, side, loop, maps: [{ side, kind }] } as text |
 * uint32 length | the shader's text | the maps, one after the other.
 */
function pack(d) {
  const head = Buffer.from(JSON.stringify({ v: 1, side: d.side, loop: d.loop, maps: d.maps.map((m) => ({ side: m.side, kind: m.kind })) }), "utf8");
  const text = Buffer.from(d.text, "utf8");
  const n = (v) => {
    const b = Buffer.alloc(4);
    b.writeUInt32LE(v, 0);
    return b;
  };
  return Buffer.concat([Buffer.from("RLD1", "latin1"), n(head.length), head, n(text.length), text, ...d.maps.map((m) => d.from.read(m.file))]);
}

module.exports = { unlocked, read, list, shipped, pack, ID };
