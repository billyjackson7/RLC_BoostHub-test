// @ts-check
"use strict";

/**
 * The MMR limits of today's ranks and their divisions: the one table of BoostHub. Everybody who turns an MMR into a rank
 * reads it, in the main process and in the window (RLC.rankLimits), with ranked switched on or off: ranked (rating.js),
 * Road to Pro (ranks.js) and the start of a career (career-setup/ui.js). Pure data and maths, no game access.
 *
 * Psyonix publishes no limits. These are the ones community trackers agree on (December 2026); the sources, what they
 * disagree on and why a limit is what it is: docs/research/rank-divisions-today.md. The extra modes have theirs in
 * ranked/playlists.js, the ranks of earlier years in ranked/eras.js.
 *
 * One row per rank, Bronze I to Grand Champion III: the MMR at which its divisions I, II, III and IV begin for somebody
 * who climbs; then Supersonic Legend, which has none. The divisions of a rank are NOT equally wide: Division I is narrow,
 * because in Rocket League one drops out of a rank about 15 MMR below the point where one gets into it.
 */

/** 2v2 and 3v3: the two differ by 3 MMR at most, so they share a row */
const TEAM = [
  [0, 119, 138, 157], [175, 179, 198, 217], [235, 239, 258, 277], // Bronze
  [295, 299, 318, 337], [355, 359, 378, 397], [415, 419, 438, 457], // Silver
  [475, 479, 498, 517], [535, 539, 558, 577], [595, 599, 618, 637], // Gold
  [655, 659, 678, 697], [715, 719, 738, 757], [775, 779, 798, 817], // Platinum
  [835, 844, 868, 892], [915, 924, 948, 972], [995, 1004, 1028, 1052], // Diamond
  [1075, 1095, 1128, 1162], [1195, 1214, 1248, 1282], [1315, 1335, 1368, 1402], // Champion
  [1435, 1460, 1498, 1537], [1575, 1600, 1638, 1677], [1715, 1744, 1788, 1832], // Grand Champion
  [1860],
];

/** 1v1. From Champion II on the sources differ by up to 14 MMR: there the rank begins where it always did in BoostHub */
const SOLO = [
  [0, 114, 128, 143], [155, 159, 178, 197], [215, 219, 238, 257],
  [275, 279, 298, 317], [335, 339, 358, 377], [395, 399, 418, 437],
  [455, 459, 478, 497], [515, 519, 538, 557], [575, 579, 598, 617],
  [635, 639, 658, 677], [695, 699, 718, 737], [755, 759, 778, 797],
  [815, 819, 838, 857], [875, 879, 898, 917], [935, 939, 958, 977],
  [995, 999, 1018, 1037], [1050, 1059, 1078, 1097], [1110, 1119, 1138, 1157],
  [1170, 1180, 1198, 1217], [1230, 1240, 1258, 1277], [1290, 1300, 1318, 1337],
  [1350],
];

/** @param {any} mode 1, 2 or 3 */
const rows = (mode) => (Number(mode) === 1 ? SOLO : TEAM);
/** where every rank of a table begins @param {number[][]} table */
const starts = (table) => table.map((r) => r[0]);

/**
 * The place of an MMR in a table: the rank's number, its division (1 to 4, 0 for the top rank), where the rank begins,
 * where the next one does (null: there is none) and where its divisions II to IV begin.
 * @param {number[][]} table @param {any} mmr
 * @returns {{ i: number, div: number, lo: number, hi: number | null, cuts: number[] }}
 */
function place(table, mmr) {
  const m = Number(mmr) || 0;
  let i = table.length - 1;
  while (i > 0 && m < table[i][0]) i--;
  const row = table[i];
  let div = row.length > 1 ? 1 : 0;
  while (div && div < row.length && m >= row[div]) div++;
  return { i, div, lo: row[0], hi: i + 1 < table.length ? table[i + 1][0] : null, cuts: row.slice(1) };
}

module.exports = { TEAM, SOLO, rows, starts, place };
