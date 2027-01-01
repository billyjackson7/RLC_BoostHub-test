"use strict";

/**
 * What a ranked season gives: from season 2 on, every other season a decal for each rank. Eight ranks are eight designs of
 * their own, not one in eight colours. Every season has something the others do not:
 *
 *   2  the player's goals stand on the car, in another place on each        fxGoals()   below 0: nobody knows them
 *   4  the car fills with their boost                                       fxBoost()   0..1
 *   6  it answers to how fast they drive                                    fxSpeed()   0..1, 1 is supersonic
 *   8  nothing but the design
 *   10 it changes with every goal they score in this match                  fxScored()  0, 1, 2 ...
 *
 * Rocket League gives the numbers while it draws (bakkesmod/src/anim_gpu.cpp); where nobody drives, the standing ones of
 * STILL do. lib.js is the library under all of it, extra.js what these need besides.
 */
const RANKS = ["bronze", "silver", "gold", "platinum", "diamond", "champion", "gc", "ssl"];
const SEASONS = [2, 4, 6, 8, 10];
/** goals, boost, speed, goals in this match: in a picture that stands still */
const STILL = [-1, 0.62, 0.35, 2];

const keyOf = (/** @type {number} */ season, /** @type {number | string} */ rank) => `rk-${season}-${typeof rank === "number" ? RANKS[rank] : rank}`;
/** every design of the sets, as art/index.js has them */
function designs() {
  const out = [];
  for (const season of SEASONS)
    require("./s" + season).forEach((/** @type {any[]} */ [name, code, o = {}], /** @type {number} */ rank) =>
      out.push({ loop: 12, at: 0.12, ...o, key: keyOf(season, rank), name, code, theme: "ranked-" + season, anim: true, season, rank, extra: require("./extra"), live: season !== 8 }));
  return out;
}

module.exports = { RANKS, SEASONS, STILL, designs, keyOf };
