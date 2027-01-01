// @ts-check
"use strict";

/**
 * What a ranked season gives (no game, no files). The first season gives its titles alone, as always; from the second on
 * there are nine sets, one a season, and after the tenth they come round again, from the second one.
 *
 *   2 4 6 8   a decal for each rank     3 5 7 9   a goal explosion for each     10   both
 */

const RANKS = ["bronze", "silver", "gold", "platinum", "diamond", "champion", "gc", "ssl"];
const SETS = [2, 3, 4, 5, 6, 7, 8, 9, 10];
const decals = (/** @type {number} */ set) => set % 2 === 0;
const booms = (/** @type {number} */ set) => set % 2 === 1 || set === 10;
const decalKey = (/** @type {number} */ set, /** @type {number} */ rank) => `rk-${set}-${RANKS[rank]}`;
const boomId = (/** @type {number} */ set, /** @type {number} */ rank) => `rk-${set}-${rank}`;

/** the set of a season by its number, 0: none */
const setOf = (/** @type {any} */ season) => {
  const n = Math.floor(Number(season));
  return n >= 2 ? ((n - 2) % SETS.length) + 2 : 0;
};
/** everything a level (0 bronze .. 7 Supersonic Legend) gives in a set: its own rank's and all below it */
function gives(/** @type {number} */ set, /** @type {number} */ level) {
  const out = [];
  if (SETS.includes(set)) for (let r = 0; r <= Math.min(7, Math.floor(level)); r++) {
    if (decals(set)) out.push({ kind: "decal", rank: r, id: decalKey(set, r) });
    if (booms(set)) out.push({ kind: "boom", rank: r, id: boomId(set, r) });
  }
  return out;
}
/** what the file says: the best level in each set @param {any} x @returns {{ got: Record<string, { level: number, at: number, season: number }> }} */
function clean(x) {
  /** @type {Record<string, { level: number, at: number, season: number }>} */ const got = {};
  for (const s of SETS) {
    const g = x && x.got && x.got[s];
    const level = g ? Math.floor(Number(g.level)) : -1;
    if (level >= 0 && level <= 7) got[s] = { level, at: Number(g.at) || 0, season: Math.floor(Number(g.season)) || s };
  }
  return { got };
}

module.exports = { RANKS, SETS, decals, booms, decalKey, boomId, setOf, gives, clean };
