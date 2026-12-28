"use strict";

/**
 * Rocket League's ranked play by date, for careers in the past (RLCS History, issues 121 and 129): which season it was,
 * which ranks it had, from which MMR on. The one table everything asks; docs/research/ranks-by-date.md has the sources and says
 * which numbers are documented and which are estimates. Without any game access.
 *
 * A system (id "s1", "s2", ...) is what the ranked world stores as its top (world.top), next to today's "real" and
 * "compact":
 *   from     the first day of the first season with it
 *   ranks    its ranks from the lowest to the highest, by their number (ranks.js)
 *   divs     divisions in a rank (the highest rank has none)
 *   limits   { mode: [the lowest MMR of every rank] }
 *   map      { mode: [[today's MMR on the compact scale, the MMR of the same place then], ...] }: rating.js stretch
 *            and unstretch. Everybody keeps the place he has, only the numbers are the ones of the time.
 *   rewards  the first rank of every season reward level
 *   titles   what each of these levels counts as for the season titles (titles/rewards.js LEVELS), -1: nothing
 *   picks    the three ranks one can choose to start at
 *   later    a system that takes over in the middle of the season, on the same MMR
 */

const K = require("./ranks");

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const GC16 = 37;

/** the first day of every ranked season: 14 before the game was free, then the count began again */
const BEFORE_FREE = 14;
const FREE = "2020-09-23";
const SEASONS = [
  "2015-09-08", "2016-02-11", "2016-06-20", "2017-03-22", "2017-07-05", "2017-09-28", "2018-02-07",
  "2018-05-29", "2018-09-24", "2019-02-19", "2019-05-13", "2019-08-27", "2019-12-04", "2020-03-25",
  FREE, "2020-12-09", "2021-04-07", "2021-08-11", "2021-11-17", "2022-03-09", "2022-06-15", "2022-09-07", "2022-12-07",
  "2023-03-08", "2023-06-07", "2023-09-06", "2023-12-06", "2024-03-06", "2024-06-05", "2024-09-04", "2024-12-04",
  "2025-03-14", "2025-06-18", "2025-09-17", "2025-12-10", "2026-03-11", "2026-06-10", "2026-09-23", "2026-12-14",
];
const first = (/** @type {number} */ n) => SEASONS[n - 1];

// ------------------------------------------------------------------ the systems

/** the same numbers in every playlist */
const all = (/** @type {number[]} */ x) => ({ 1: x, 2: x, 3: x });

// Seasons 2 and 3: Prospect I to Grand Champion, five divisions. The limits are what the tracker saw in July 2016 and,
// after Psyonix had moved them on 11 October 2016, two days later (the lowest playlist: taken for 1v1, the others 7 % above).
const FIFTEEN = range(23, GC16);
const JULY_2016 = [0, 102, 204, 305, 407, 508, 609, 711, 812, 914, 1015, 1116, 1219, 1320, 1422];
const OCT_2016 = [0, 102, 188, 262, 340, 420, 503, 580, 650, 722, 794, 860, 930, 1004, 1081];
const OCT_2016_TEAM = [0, 102, 201, 280, 363, 449, 537, 619, 694, 771, 848, 918, 993, 1072, 1155];
const MAP_2016 = {
  1: [[0, 0], [400, 340], [870, 650], [1010, 860], [1060, 930], [1110, 1004], [1180, 1081], [1490, 1250], [1850, 1520], [2400, 2000]],
  2: [[0, 0], [400, 352], [990, 694], [1290, 918], [1430, 993], [1526, 1072], [1600, 1155], [1836, 1422], [2100, 1660], [2360, 1880], [3200, 2500]],
  3: [[0, 0], [430, 363], [800, 694], [1102, 918], [1205, 993], [1303, 1072], [1374, 1155], [1574, 1422], [2100, 1600], [2360, 1760], [3200, 2300]],
};
const fifteen = (/** @type {string} */ id, /** @type {any} */ more) => ({ id, ranks: FIFTEEN, divs: 5, map: MAP_2016, rewards: [23, 27, 31, 35, GC16], titles: [0, 2, 4, 5, 6], picks: [30, 32, 34], ...more });

// Seasons 4 to 14: Bronze I to Champion III like today, and one Grand Champion above them
const NINETEEN = [...range(0, 17), GC16];
const DUEL = [0, 142, 207, 273, 332, 392, 452, 513, 573, 633, 686, 747, 814, 867, 926, 995, 1075, 1153];
const TEAM_2017 = [0, 256, 325, 399, 470, 540, 607, 679, 750, 819, 887, 961, 1025, 1098, 1172, 1241, 1314, 1414, 1514];
const TEAM_2018 = [0, 196, 256, 316, 376, 436, 496, 556, 616, 696, 776, 856, 936, 1016, 1096, 1196, 1296, 1396, 1515];
const DOUBLES_2019 = [0, 185, 248, 310, 369, 429, 491, 549, 613, 695, 773, 852, 935, 1013, 1095, 1195, 1295, 1395, 1501];
const STANDARD_2019 = [0, 190, 248, 308, 368, 429, 489, 549, 612, 695, 773, 853, 933, 1011, 1095, 1195, 1295, 1395, 1501];
const nineteen = (/** @type {string} */ id, /** @type {number} */ a, /** @type {number} */ b, /** @type {any} */ more) => ({ id, from: first(a), until: first(b), ranks: NINETEEN, divs: 4, rewards: [0, 3, 6, 9, 12, 15, GC16], titles: [0, 1, 2, 3, 4, 5, 6], ...more });
const DUEL_GC = [...DUEL, 1223];
const MAP_DUEL_2017 = [[0, 0], [1011, 995], [1110, 1075], [1180, 1153], [1230, 1223], [1490, 1370], [1850, 1620], [2400, 2100]];

/** @type {any[]} */
const SYSTEMS = [
  // Season 1 (2015): points in a rank, the MMR hidden. Bronze from 0, Silver from 500, Gold from 1000 (Psyonix), Platinum
  // the 100 best of a playlist. No career begins this early; it is here so that the table is whole.
  { id: "s1", from: first(1), until: first(2), ranks: [...range(0, 8), 22], divs: 0, limits: { 1: [0, 167, 333, 500, 667, 833, 1000, 1050, 1100, 1150], 2: [0, 167, 333, 500, 667, 833, 1000, 1150, 1300, 1600], 3: [0, 167, 333, 500, 667, 833, 1000, 1150, 1300, 1550] }, map: MAP_2016, rewards: [0, 3, 6, 22], titles: [0, 1, 2, 5], picks: [6, 7, 8] },
  fifteen("s2", { from: first(2), until: first(3), limits: all(JULY_2016) }),
  // (later: the limits moved in the middle of the season, nobody's MMR did)
  fifteen("s3", { from: first(3), until: first(4), limits: all(JULY_2016), later: { from: "2016-10-11", id: "s3b" } }),
  fifteen("s3b", { from: "", until: "", limits: { 1: OCT_2016, 2: OCT_2016_TEAM, 3: OCT_2016_TEAM }, picks: [30, 32, 35] }),
  nineteen("s4", 4, 6, {
    limits: { 1: DUEL_GC, 2: TEAM_2017, 3: TEAM_2017 },
    map: {
      1: MAP_DUEL_2017,
      2: [[0, 0], [1541, 1241], [1648, 1314], [1753, 1414], [1835, 1514], [2100, 1790], [2360, 2050], [3200, 2800]],
      3: [[0, 0], [1322, 1241], [1431, 1314], [1520, 1414], [1590, 1514], [2100, 1700], [2360, 1850], [3200, 2400]],
    },
    picks: [9, 12, 15],
  }),
  nineteen("s6", 6, 10, {
    limits: { 1: DUEL_GC, 2: TEAM_2018, 3: TEAM_2018 },
    map: {
      1: MAP_DUEL_2017,
      2: [[0, 0], [1419, 1196], [1567, 1296], [1687, 1396], [1808, 1515], [2100, 1880], [2360, 2200], [3200, 3000]],
      3: [[0, 0], [1190, 1196], [1356, 1296], [1491, 1396], [1606, 1515], [2100, 1780], [2360, 1950], [3200, 2500]],
    },
    picks: [9, 12, 15],
  }),
  nineteen("s10", 10, 13, {
    limits: { 1: DUEL_GC, 2: DOUBLES_2019, 3: STANDARD_2019 },
    map: {
      1: [[0, 0], [871, 995], [929, 1075], [1001, 1153], [1110, 1223], [1490, 1430], [1850, 1700], [2400, 2200]],
      2: [[0, 0], [1160, 1195], [1286, 1295], [1431, 1395], [1588, 1501], [2100, 1980], [2360, 2300], [3200, 3100]],
      3: [[0, 0], [962, 1195], [1076, 1295], [1198, 1395], [1368, 1501], [1860, 1700], [2100, 1850], [2360, 2020], [3200, 2600]],
    },
    picks: [12, 15, 17],
  }),
  nineteen("s13", 13, 15, {
    limits: { 1: DUEL_GC, 2: DOUBLES_2019, 3: STANDARD_2019 },
    map: {
      1: [[0, 0], [879, 995], [938, 1075], [1012, 1153], [1098, 1223], [1490, 1430], [1850, 1700], [2400, 2200]],
      2: [[0, 0], [1137, 1195], [1242, 1295], [1366, 1395], [1508, 1501], [2100, 2050], [2360, 2350], [3200, 3150]],
      3: [[0, 0], [948, 1195], [1042, 1295], [1141, 1395], [1267, 1501], [1860, 1750], [2100, 1890], [2360, 2050], [3200, 2650]],
    },
    picks: [12, 15, GC16],
  }),
  // the first two seasons of the free game: today's ranks at higher limits (moved to today's in April 2021)
  {
    id: "f1", from: first(15), until: first(17), ranks: range(0, 21), divs: 4,
    limits: {
      1: [...DUEL, 1223, 1290, 1350, 1410],
      2: [0, 196, 256, 316, 376, 436, 496, 556, 616, 696, 776, 856, 936, 1016, 1116, 1216, 1316, 1416, 1515, 1636, 1756, 1876],
      3: [0, 196, 256, 316, 376, 436, 496, 556, 616, 696, 776, 856, 936, 1036, 1136, 1236, 1336, 1436, 1556, 1676, 1796, 1916],
    },
    map: {
      1: [[0, 0], [858, 995], [900, 1075], [944, 1153], [1001, 1223], [1118, 1290], [1180, 1350], [1230, 1410], [1490, 1560], [1850, 1780], [2400, 2300]],
      2: [[0, 0], [544, 496], [789, 696], [1024, 936], [1277, 1216], [1600, 1515], [1778, 1636], [1900, 1756], [1974, 1876], [2100, 2060], [2360, 2400], [3200, 3250]],
      3: [[0, 0], [478, 496], [669, 696], [884, 936], [1153, 1236], [1359, 1436], [1471, 1556], [1588, 1676], [1704, 1796], [1782, 1916], [2100, 2010], [2360, 2130], [3200, 2700]],
    },
    rewards: [0, 3, 6, 9, 12, 15, 18, 21], titles: [0, 1, 2, 3, 4, 5, 6, 7], picks: [12, 15, 18],
  },
];
const byId = new Map(SYSTEMS.map((s) => [s.id, s]));
/** the ranks there were are asked with the world's top: today's tops are no system */
const systemOf = (top) => byId.get(top) || null;
/** a world's top as it is stored: "real", the id of an old system, else "compact" */
const topOf = (top) => (top === "real" || byId.has(top) ? top : "compact");
/**
 * the system of a season that began on `start`, null: the ranks of today. now: today, for the one season whose limits
 * moved while it ran (the first system also stands for every day before it)
 */
function systemOn(start, now = start) {
  const day = String(start) < SEASONS[0] ? SEASONS[0] : String(start);
  const s = SYSTEMS.find((x) => x.from && day >= x.from && day < x.until) || null;
  return s && s.later && String(now) >= s.later.from ? byId.get(s.later.id) : s;
}
/** two tops with the same MMR (only the limits of the ranks differ) */
const sameScale = (a, b) => a === b || (!!systemOf(a) && !!systemOf(b) && systemOf(a).map === systemOf(b).map);

// ------------------------------------------------------------------ ranks

/** the rank of an MMR in a system, as rating.js rankOf gives it, with its place in the system (at) and the next rank (up) */
function rankIn(sys, mmr, mode) {
  const b = sys.limits[mode] || sys.limits[2];
  let at = 0;
  while (at < b.length - 1 && mmr >= b[at + 1]) at++;
  const last = at === b.length - 1;
  const lo = b[at];
  const hi = last ? null : b[at + 1];
  const div = last || !sys.divs ? 0 : Math.max(1, Math.min(sys.divs, Math.floor((mmr - lo) / ((hi - lo) / sys.divs)) + 1));
  const { i, t, n } = K.RANKS[sys.ranks[at]];
  return { i, t, n, div, lo, hi, at, up: last ? null : sys.ranks[at + 1] };
}
/** the MMR one starts a rank at (its place `at` in the system), a little above its limit */
function startIn(sys, at, mode) {
  const b = sys.limits[mode] || sys.limits[2];
  return at < b.length - 1 ? Math.round(b[at] + (b[at + 1] - b[at]) * 0.3) : b[at] + 20;
}

// ------------------------------------------------------------------ seasons

/** the season of a day: { n, from } (n goes on after the 14 seasons before the game was free: 15 is "Season 1" again) */
function seasonOn(date) {
  let k = 0;
  while (k < SEASONS.length - 1 && String(date) >= SEASONS[k + 1]) k++;
  return { n: k + 1, from: SEASONS[k] };
}
/** the first day of the season after the one that began on `start`; null when the table ends (then the usual calendar) */
const seasonEndAfter = (start) => SEASONS.find((d) => d > String(start)) || null;
/** a season's number as Rocket League shows it */
const shownNumber = (n) => (Number(n) > BEFORE_FREE ? Number(n) - BEFORE_FREE : Number(n));
/**
 * How the titles call a season of a career in the past, and whether it had a Supersonic Legend. real: the season has
 * Rocket League's own number; else (saves that counted their own) the career's day says which ranks there are.
 */
function seasonThen(n, real, date) {
  const free = real ? n > BEFORE_FREE : String(date) >= FREE;
  const no = real ? shownNumber(n) : n;
  return { no, tag: real && !free ? `SEASON ${no}` : `S${no}`, ssl: free };
}

// ------------------------------------------------------------------ season rewards

const TODAY_LEVELS = [0, 3, 6, 9, 12, 15, 18, 21];
/** the first rank of every reward level of a world's top */
const levelsOf = (top) => (systemOf(top) || { rewards: TODAY_LEVELS }).rewards;
/** the highest reward level of `top` that asks for no higher rank than the level that began at rank `first`; -1: none */
function levelLike(first, top) {
  const high = K.rank(first) ? K.RANKS[first].like : -1;
  return levelsOf(top).filter((i) => K.RANKS[i].like <= high).length - 1;
}
/** a reward level as the titles know them (0 Bronze ... 7 Supersonic Legend) */
function titleLevel(top, level) {
  const sys = systemOf(top);
  if (!sys || !(level >= 0)) return level;
  return Math.max(-1, ...sys.titles.slice(0, level + 1));
}
/** the reward card (titles plugin) with the levels of an old system: the rank of each row and what it asks for */
function rewardCard(top, card) {
  const sys = systemOf(top);
  if (!sys || !Array.isArray(card.rows)) return card;
  const rows = [];
  for (const r of card.rows) {
    if (r.level == null) {
      rows.push(r);
      continue;
    }
    const k = sys.titles.indexOf(r.level);
    if (k < 0) continue;
    const { t } = K.RANKS[sys.rewards[k]];
    rows.push({ ...r, tier: sys.rewards[k], need: { de: `10 Siege als ${K.familyName(t, "de")}`, en: `10 wins as ${K.familyName(t, "en")}` } });
  }
  return { ...card, rows };
}

module.exports = { SYSTEMS, SEASONS, FREE, systemOf, topOf, systemOn, sameScale, rankIn, startIn, seasonOn, seasonEndAfter, shownNumber, seasonThen, levelsOf, levelLike, titleLevel, rewardCard };
