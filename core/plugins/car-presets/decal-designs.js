"use strict";

/**
 * Whole designs of BoostHub's own: decals whose movement is no recipe out of the list (decal-fx.js) but a shader of its
 * own. They are data, not part of this repository: packages in a folder of the player's files, and one that is not
 * unlocked is nowhere to be seen. `unlocked` below is the one place where that is asked.
 *
 *   decals\designs\<id>\design.json   { v: 1, id: 16 hex, name, body, side: 512 | 1024 | 2048, loop: seconds (2..30),
 *                                       maps: [{ file, side, kind: "r8" | "rg8" | "rgba8" | "rgba16" }] (at most 5) }
 *   decals\designs\<id>\shader.txt    the text, below
 *   decals\designs\<id>\still.png     2048 x 2048, the design standing still: lists, weak PCs, friends without it
 *   decals\designs\<id>\share.webp    may be missing: the same small, for a friend who does not have the design
 *   decals\designs\<id>\<map file>    side x side points, 1, 2 or 4 numbers each, red first, top row first, nothing else in it;
 *                                     what the shader needs ready made: places on the car, distances, cells, noise
 *   decals\designs\open.json          { open: [ids] }: the switch for trying them, until ranks or codes ask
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

/** is this design unlocked for the player? THE place for it: a rank or a code will be asked here (not built yet) */
function unlocked(design, home) {
  try {
    const list = JSON.parse(fs.readFileSync(path.join(home, "open.json"), "utf8")).open;
    return Array.isArray(list) && list.includes(design.id);
  } catch (e) {
    return false;
  }
}

/** one package, checked; throws with what is wrong with it */
function read(dir) {
  const j = JSON.parse(fs.readFileSync(path.join(dir, "design.json"), "utf8"));
  const id = path.basename(dir);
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
    if (fs.statSync(path.join(dir, m.file)).size !== m.side * m.side * BYTES[m.kind]) throw new Error(`${m.file} has not the size of ${m.side} x ${m.side} ${m.kind}`);
  }
  const text = fs.readFileSync(path.join(dir, "shader.txt"), "utf8");
  if (text.length > TEXT_MAX || !/\bvec3\s+design\s*\(\s*vec2\s+\w+\s*,\s*float\s+\w+\s*,\s*float\s+\w+\s*\)/.test(text)) throw new Error("shader.txt has no vec3 design(vec2 uv, float at, float soft)");
  if (/#|\bmain\s*\(|\buniform\b|\bregister\b|"/.test(text)) throw new Error("shader.txt has a word that is not for it");
  const still = path.join(dir, "still.png");
  const share = path.join(dir, "share.webp");
  const hash = crypto.createHash("sha256");
  for (const f of ["design.json", "shader.txt", "still.png", ...maps.map((m) => m.file)]) hash.update(fs.readFileSync(path.join(dir, f)));
  return { id, name, body, side, loop, maps: maps.map((m) => ({ file: path.join(dir, m.file), side: m.side, kind: m.kind })), text, still, share: fs.existsSync(share) ? share : null, dir, hash: hash.digest("hex").slice(0, 20) };
}

/** the designs the player has unlocked; home: decals\designs. What is broken is left out, with a word to the log */
function list(home, log = console) {
  let names = [];
  try {
    names = fs.readdirSync(home).filter((n) => ID.test(n));
  } catch (e) {
    return []; // nobody has any
  }
  const out = [];
  for (const n of names) {
    if (!unlocked({ id: n }, home)) continue;
    try {
      out.push(read(path.join(home, n)));
    } catch (e) {
      log.warn(`a design is left out: ${(e && e.message) || e}`);
    }
  }
  return out;
}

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
  return Buffer.concat([Buffer.from("RLD1", "latin1"), n(head.length), head, n(text.length), text, ...d.maps.map((m) => fs.readFileSync(m.file))]);
}

module.exports = { unlocked, read, list, pack, ID };
