// @ts-check
"use strict";

/**
 * Where the user drove in a series, kept with the career. Our plugin in Rocket League sends a grid per game (24 x 32,
 * seconds a car was there); the games of a series are added up. In the save a grid is one text, a character per field
 * (36 steps of the warmest one), so ten series are about ten kilobytes.
 */

const KEEP = 10;
const STEPS = 35;

/** @param {number[]} grid */
function pack(grid) {
  const top = Math.max(0, ...grid);
  return { top, text: grid.map((v) => (top ? Math.round((Math.max(0, v) / top) * STEPS) : 0).toString(36)).join("") };
}
/** @param {{ top: number, text: string }} p */
const unpack = (p) => [...String(p.text || "")].map((c) => (parseInt(c, 36) / STEPS) * p.top);

const N = (/** @type {any} */ x) => Number(x) || 0;

/** a game's heat added to a series' @param {any} old what is in the save, or null @param {any} heat what a report has */
function add(old, heat) {
  const grid = (Array.isArray(heat.grid) ? heat.grid : []).map(N);
  const size = N(heat.cols) * N(heat.rows);
  if (!size || grid.length !== size) return old;
  const same = old && old.cols === heat.cols && old.rows === heat.rows ? old : null;
  const before = same ? unpack(same.g) : grid.map(() => 0);
  const n = same ? same.samples : 0;
  const all = n + N(heat.samples);
  // averages of the games, by how long they were
  const mix = (/** @type {string} */ k) => Math.round(((same ? N(same[k]) * n : 0) + N(heat[k]) * N(heat.samples)) / Math.max(1, all));
  return {
    games: (same ? same.games : 0) + 1,
    cols: heat.cols,
    rows: heat.rows,
    g: pack(grid.map((v, i) => v + before[i])),
    samples: all,
    avgSpeed: mix("avgSpeed"),
    supersonicPct: mix("supersonicPct"),
    airPct: mix("airPct"),
    boostAvg: heat.boostAvg == null && !(same && same.boostAvg != null) ? null : mix("boostAvg"),
    thirds: [0, 1, 2].map((i) => Math.round(((same ? N(same.thirds[i]) * n : 0) + N((heat.thirds || [])[i]) * N(heat.samples)) / Math.max(1, all))),
  };
}

/** the career's heatmaps with one more game in them, the newest ten series @param {any} heats @param {string} key @param {any} heat */
function keep(heats, key, heat) {
  const { [key]: old, ...rest } = heats && typeof heats === "object" ? heats : {};
  const x = add(old || null, heat);
  const list = [...Object.entries(rest), ...(x ? [[key, x]] : [])];
  return Object.fromEntries(list.slice(-KEEP));
}

/** as the page draws it @param {any} x */
const open = (x) => ({ ...x, g: undefined, grid: unpack(x.g).map(Math.round) });

module.exports = { KEEP, add, keep, open, pack, unpack };
