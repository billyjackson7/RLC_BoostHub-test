"use strict";

/**
 * The ranked extra modes, without any game access (tested in test/ranked-extra.test.js): the ladder of a playlist
 * (playlists.js) and what its MMR means.
 *
 * Nothing of a ladder is saved. It is made each time from the ranked world: who plays the mode at all and how much better
 * or worse he is at it than at normal ranked are fixed by the world's seed, the rest is his MMR in the usual playlist of
 * that team size. So it lives with the world (its days, its season resets, its newcomers), costs a save nothing, and is
 * the same whenever it is asked for. Only the user's own numbers are kept (main.js: d.extra, once he plays one).
 *
 * The result of ladderOf is a ranked world like any other, with the mode's MMR where the usual playlist of that size has
 * its own: everything of world.js that takes (world, team size) works on it.
 */

const R = require("./rating");
const W = require("./world");

/** how far apart one player's level in the mode and in normal ranked are (standard deviation, compact MMR) */
const SPREAD = 110;
/** as in Rocket League: the leaderboard of a playlist has a hundred places, below it nobody knows his */
const TOP = 100;

/** the usual playlists' limits against the mode's: [[MMR of 2v2 and 3v3 on the compact scale, MMR of the mode], ...] */
const pairs = (/** @type {any} */ list) => list.bounds.map((/** @type {number} */ b, /** @type {number} */ i) => [R.BOUNDS.team[i], b]);
/** a level of normal ranked (compact scale) as the mode's MMR: the same rank, the same way through it */
const fromUsual = (/** @type {any} */ list, /** @type {any} */ mmr) => Math.max(0, Math.round(R.mapAlong(pairs(list), mmr, 0, 1)));
/** and back: what an MMR of the mode is worth in normal ranked (compact scale) */
const toUsual = (/** @type {any} */ list, /** @type {any} */ mmr) => Math.max(0, Math.round(R.mapAlong(pairs(list), mmr, 1, 0)));

/** does this player ("p12", "r1000004") play the mode? */
const plays = (/** @type {any} */ world, /** @type {any} */ list, /** @type {string} */ key) => W.h01(`${world.seed}:${list.id}:in:${key}`) < list.plays;

/**
 * The ladder of a playlist as a ranked world of its own.
 * @param {any} world the ranked world
 * @param {any} list the playlist
 * @param {{ level?: (mmr: number) => number }} [o] level: what an MMR is worth in the weeks after a season's reset
 */
function ladderOf(world, list, o = {}) {
  const size = list.size;
  const level = typeof o.level === "function" ? o.level : (/** @type {number} */ v) => v;
  const make = (/** @type {any} */ m, /** @type {string} */ key) => {
    const off = W.gauss(W.rng(`${world.seed}:${list.id}:${key}`)) * SPREAD;
    const at = (/** @type {number} */ v) => fromUsual(list, W.fromWorld(world, size, level(v)) + off);
    return { mmr: at(m.mmr), u: m.u, peak: at(m.peak), prev: at(m.prev), games: Math.max(R.RULES.placements, Math.round(m.games / 5)) };
  };
  /** @type {any} */
  const out = { seed: `${world.seed}:${list.id}`, size: world.size, season: world.season, top: "compact", only: world.only, real: world.real, pros: {}, rnd: [] };
  const width = W.MODE_W * 3;
  for (const id in world.pros) {
    const m = W.modeOf(world.pros[id], 0, size);
    if (!m || !plays(world, list, "p" + id)) continue;
    const row = new Array(width).fill(-1);
    W.setMode(row, 0, size, make(m, "p" + id));
    out.pros[id] = row;
  }
  for (const r of world.rnd) {
    const m = W.modeOf(r, W.RND_HEAD, size);
    if (!m || !plays(world, list, "r" + r[0])) continue;
    const row = r.slice(0, W.RND_HEAD).concat(new Array(width).fill(-1));
    W.setMode(row, W.RND_HEAD, size, make(m, "r" + r[0]));
    out.rnd.push(row);
  }
  return out;
}

/** the place of an MMR on the playlist's leaderboard, null below its last place @param {any} ladder @param {number} size @param {any} mmr */
function placeOf(ladder, size, mmr) {
  const list = W.mmrs(ladder, size);
  let n = 0;
  while (n < list.length && n < TOP && list[n] > Number(mmr)) n++;
  return n < TOP ? n + 1 : null;
}

/**
 * Where a season starts after the last one: the rule of ranked's soft reset, with the mode's own limits. Up to Grand
 * Champion nothing changes, above it four fifths of the way stay. "strong": nobody above Grand Champion II. "none": as it was.
 */
function resetOf(/** @type {any} */ list, /** @type {any} */ mmr, how = "soft") {
  if (how === "none" || mmr == null) return mmr;
  const b = list.bounds;
  const from = b[R.GC1];
  const soft = mmr <= from ? Number(mmr) : from + (mmr - from) * R.RULES.resetKeep;
  const cap = how === "strong" ? b[R.GC1 + 1] + (b[R.GC1 + 2] - b[R.GC1 + 1]) * R.RULES.resetAt : Infinity;
  return Math.round(Math.min(soft, cap));
}

/**
 * How well our own bots play (0 to 1), from the rating on the hub's bot scale (engine.botRating: 40 at the floor, on
 * "Professional" 54 for Platinum, 59 for Champion, 74 for the best, on "World Class" 92 for the best).
 */
const skillOf = (/** @type {any} */ rating) => R.clamp((Number(rating) - 42) / 48, 0, 1);

module.exports = { skillOf, SPREAD, TOP, fromUsual, toUsual, plays, ladderOf, placeOf, resetOf };
