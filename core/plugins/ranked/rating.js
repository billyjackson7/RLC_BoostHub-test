"use strict";

/**
 * Ranked: the rating maths, without any game access (tested in test/ranked.test.js).
 *
 *  - MMR per mode (1 = 1v1, 2 = 2v2, 3 = 3v3) with an uncertainty u (0 = settled .. 1 = unknown): Elo with a K that
 *    grows with the uncertainty. Settled, an even game moves ±9 (like Rocket League); a fresh account ±36.
 *  - The rank ladder: Bronze I … Grand Champion III, Supersonic Legend, each rank below SSL in divisions I–IV.
 *    The limits of the ranks and of their divisions are the real game's (limits.js); 1v1 is compressed.
 *  - Placements, the soft reset at a season start, the rating → skill mapping of the game's player ratings,
 *    and the population curve that turns an MMR into a position among "all Rocket League players".
 */

const K = require("./ranks");
const E = require("./eras");
const PL = require("./playlists");
const LIM = require("./limits");

const MODES = [1, 2, 3];
const MODE_KEYS = { 1: "1v1", 2: "2v2", 3: "3v3" };

/** the ranks of today, lowest first; `t` = tier family (for the emblem), `n` = I/II/III. Every rank there ever was: RANKS */
const TIERS = K.RANKS.slice(0, 22).map(({ i, t, n }) => ({ i, t, n }));

/** lower MMR bound of every rank (same order as TIERS) */
const BOUNDS = { team: LIM.starts(LIM.TEAM), solo: LIM.starts(LIM.SOLO) };
const SSL = TIERS.length - 1;
const GC1 = 18;
const CHAMP1 = 15;

/**
 * The rank system everything here answers in: null is today's, else one of eras.js (RLCS History, a career in the
 * past). It belongs to the ranked world (world.top) and main.js sets it whenever it takes a career's ranked data, so
 * nobody who asks for a rank has to know the date.
 * @type {any}
 */
let system = null;
/** the world's top ("real", "compact" or a system of eras.js) @param {any} top */
function useSystem(top) {
  system = E.systemOf(top);
  return system;
}

/** the limits of today's ranks, whatever system is in use (an old one: eras.js rankIn, or lo and hi of rankOf) */
const bounds = (mode) => (Number(mode) === 1 ? BOUNDS.solo : (PL.get(mode) || { bounds: BOUNDS.team }).bounds);
/** the extra modes ("rumble", ...: playlists.js) have limits of their own and only today's ranks */
const isExtra = (mode) => !!PL.get(mode);
/** the same ranks with their divisions (limits.js) */
const limitsOf = (mode) => (PL.get(mode) || { limits: LIM.rows(mode) }).limits;
/** how much an MMR gap means: Elo scale per mode (1v1 is compressed) */
const scaleOf = (mode) => (Number(mode) === 1 ? 320 : 400);

const RULES = {
  kSettled: 18, // even game, settled: ±9
  kUncertain: 3, // K = kSettled * (1 + kUncertain * u)
  uDecay: 0.82, // per game
  uFloor: 0.02,
  uIdle: 0.004, // per day without a game
  uIdleCap: 0.35,
  uSeason: 0.6, // after the soft reset
  placements: 10,
  resetKeep: 0.8, // above the anchor, 80 % of the distance stays
  resetAnchor: { team: 1435, solo: 1110 },
  resetAt: 0.607, // the strong reset: how far into Grand Champion II the highest start is (2v2 and 3v3: 1660)
  minMmr: 0,
  maxMmr: 3600,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);

// ------------------------------------------------------------------ ranks

/**
 * the rank of an MMR: { i, t, n, div (1-4, 0 for SSL), lo, hi, cuts (where its divisions II to IV begin) }; in an old
 * system no cuts (its divisions are equally wide) and `at`, its place in the system from 0
 */
function rankOf(mmr, mode) {
  if (system && !isExtra(mode)) return E.rankIn(system, num(mmr, 0), Number(mode));
  const { i, div, lo, hi, cuts } = LIM.place(limitsOf(mode), num(mmr, 0));
  return { ...TIERS[i], div, lo, hi, cuts };
}

/** the MMR at the start of a rank (for the start-rank choice); in an old system a rank of today that it does not have is the same strength */
function mmrOfTier(i, mode) {
  if (system && !isExtra(mode)) {
    const at = system.ranks.indexOf(Math.round(num(i, 0)));
    if (at >= 0) return E.startIn(system, at, Number(mode));
    return Math.round(mapAlong(system.map[Number(mode)], todayStart(i, mode), 0, 1));
  }
  return todayStart(i, mode);
}
function todayStart(i, mode) {
  const b = bounds(mode);
  const k = clamp(Math.round(num(i, 0)), 0, SSL);
  return k < SSL ? Math.round(b[k] + (b[k + 1] - b[k]) * 0.3) : b[k] + 20;
}

const ROMAN = ["", "I", "II", "III", "IV", "V"];
/** "Grand Champion II", "Supersonic Legend"; with the division: "Diamond III · Div IV" */
function rankName(r, lang = "en", withDiv = false) {
  if (!r) return "";
  const base = K.familyName(r.t, lang);
  const name = r.n ? `${base} ${K.STEPS[r.n]}` : base;
  return withDiv && r.div ? `${name} · Div ${ROMAN[r.div]}` : name;
}

/** "GC3 DIV3", "SSL" */
const rankShort = (r) => (r ? `${K.shortOf(r)}${r.div ? ` DIV${r.div}` : ""}` : "");
/** the rank of an MMR in one playlist (1v1 has bounds of its own), null without a number */
const mmrToRank = (mmr, mode) => (mmr == null || mmr === "" || !Number.isFinite(Number(mmr)) ? null : rankOf(mmr, mode));
/**
 * A peak as every page writes it: the number is never alone, its rank and division stand beside it.
 * "1,795 · Grand Champion III · Div III"; compact: "1,795 · GC3 DIV3". Without a number "–".
 * @param {any} mmr @param {any} mode @param {{ compact?: boolean, lang?: string }} [o]
 */
function formatPeakRank(mmr, mode, o = {}) {
  const r = mmrToRank(mmr, mode);
  return r ? `${Math.round(Number(mmr)).toLocaleString("en-US")} · ${o.compact ? rankShort(r) : rankName(r, o.lang, true)}` : "–";
}

// ------------------------------------------------------------------ Elo with uncertainty

/** the expected score of a side with MMR a against b */
function expected(a, b, mode) {
  return 1 / (1 + Math.pow(10, (num(b) - num(a)) / scaleOf(mode)));
}

const kOf = (u) => RULES.kSettled * (1 + RULES.kUncertain * clamp(num(u, 1), 0, 1));

/**
 * The change of one player's MMR after a game: his own K (uncertainty), his team's average against theirs.
 * @returns {number} rounded change (never 0 for a game that counted: at least ±1)
 */
function delta(teamMmr, oppMmr, won, u, mode, mul) {
  const e = expected(teamMmr, oppMmr, mode);
  const f = Number.isFinite(Number(mul)) && Number(mul) > 0 ? Number(mul) : 1;
  const raw = kOf(u) * ((won ? 1 : 0) - e) * f;
  const d = Math.round(raw);
  if (d === 0) return won ? 1 : -1;
  return d;
}

/** the uncertainty after one more game */
const afterGame = (u) => Math.max(RULES.uFloor, num(u, 1) * RULES.uDecay);
/** the uncertainty after idle days */
function afterIdle(u, days) {
  const now = num(u, 0);
  if (now >= RULES.uIdleCap) return now;
  return Math.min(RULES.uIdleCap, now + RULES.uIdle * Math.max(0, num(days, 0)));
}

const avg = (list) => (list.length ? list.reduce((a, b) => a + num(b), 0) / list.length : 0);

/**
 * One game between two teams of entries { mmr, u }: returns the changes per player (same order).
 * A zero-sum variant for the simulated world: one K for everybody (the average uncertainty), so the
 * world's mean MMR never drifts.
 */
function teamGame(a, b, aWon, mode, opts = {}) {
  const ma = avg(a.map((x) => x.mmr));
  const mb = avg(b.map((x) => x.mmr));
  if (opts.zeroSum) {
    const u = avg([...a, ...b].map((x) => num(x.u, 0)));
    const e = expected(ma, mb, mode);
    const raw = kOf(u) * ((aWon ? 1 : 0) - e);
    // unbiased rounding: a fixed "at least ±1" would hand heavy favourites a little MMR every game and stretch
    // the whole ladder over the seasons
    const lo = Math.floor(raw);
    const r = typeof opts.rand === "function" ? opts.rand() : 0.5;
    const d = lo + (r < raw - lo ? 1 : 0);
    return { a: a.map(() => d), b: b.map(() => -d) };
  }
  return {
    a: a.map((x) => delta(ma, mb, aWon, x.u, mode)),
    b: b.map((x) => delta(mb, ma, !aWon, x.u, mode)),
  };
}

// ------------------------------------------------------------------ the top of the ladder like the real game

/**
 * The ranked world grows one shape for 2v2 and 3v3, the real game's ladders do not (Season 24, end of 2026):
 *  - 2v2 is higher and wider at the top: #1 about 2,680-2,730, #10 2,537, #50 2,410, #100 about 2,320, SSL 1,861.
 *  - 3v3 is narrow: #1 about 2,050-2,120, #2 2,039, SSL 1,868 and only a few hundred players above it.
 *  - 1v1 already fits (real #1 1,808-1,836, #2 1,787; ours about 1,820-1,850): no map.
 * With the setting "Top of the world: like Rocket League" a mode's top goes along its map (compact MMR -> the real
 * game's MMR at the same rank); below the first point nothing changes.
 * The stored skills (ceilings, the pros' ratings) and everything that measures strength or counts players (the
 * bots' rating, the population curve) stay on the compact scale: stretch and unstretch convert.
 */
const STRETCH = {
  2: [
    [1860, 1860],
    [1900, 1939],
    [2000, 2137],
    [2100, 2314],
    [2200, 2446],
    [2300, 2593],
    [2400, 2730],
    [2600, 2950],
    [3200, 3550],
  ],
  3: [
    [1650, 1650],
    [1760, 1740],
    [1866, 1815],
    [2012, 1885],
    [2077, 1922],
    [2137, 1958],
    [2240, 2010],
    [2300, 2038],
    [2360, 2085],
    [3200, 2700],
  ],
};
function mapAlong(pts, x, from, to) {
  const v = num(x, 0);
  if (v <= pts[0][from]) return v;
  for (let i = 1; i < pts.length; i++) {
    if (v <= pts[i][from]) {
      const a = pts[i - 1];
      const b = pts[i];
      return a[to] + ((v - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
    }
  }
  const a = pts[pts.length - 2];
  const b = pts[pts.length - 1];
  return b[to] + ((v - b[from]) * (b[to] - a[to])) / (b[from] - a[from]);
}
/** the map of a mode for a world's top: today's real one, or the one of an old rank system (eras.js), else none */
const mapOf = (mode, top) => (top === "real" ? STRETCH[Number(mode)] : (E.systemOf(top) || { map: {} }).map[Number(mode)]);
const stretches = (mode, top) => !!mapOf(mode, top);
/** compact MMR -> the world's MMR (top "real": the mode's map, 2v2 higher, 3v3 narrower; else as it is) */
function stretch(mmr, mode, top = "real") {
  return stretches(mode, top) ? Math.round(mapAlong(mapOf(mode, top), mmr, 0, 1)) : num(mmr, 0);
}
/** the world's MMR -> compact MMR (the other way round) */
function unstretch(mmr, mode, top = "real") {
  return stretches(mode, top) ? Math.round(mapAlong(mapOf(mode, top), mmr, 1, 0)) : num(mmr, 0);
}

// ------------------------------------------------------------------ seasons

/** the soft reset at a season start: above the anchor the distance shrinks, below nothing changes (`top`: the
 *  world's top, see stretch: the reset is done on the compact scale) */
function softReset(mmr, mode, top) {
  if (stretches(mode, top)) return stretch(softReset(unstretch(mmr, mode, top), mode), mode, top);
  const a = Number(mode) === 1 ? RULES.resetAnchor.solo : RULES.resetAnchor.team;
  const m = num(mmr, 0);
  if (m <= a) return Math.round(m);
  return Math.round(a + (m - a) * RULES.resetKeep);
}

/**
 * The strong reset (the setting "seasonReset", never on by itself): in 2v2 and 3v3 nobody starts a season above
 * resetCap, in Grand Champion II, about 1660, read from the rank table. Below that and in 1v1 it is the soft reset. The
 * number is a player's, not Psyonix' (docs/ranked-season-reset.md), and it is one of today's ladder (`top` "real" or
 * "compact"): the rank systems of earlier years have no strong reset.
 */
const todays = (top) => top == null || top === "real" || top === "compact";
function resetCap(mode, top) {
  if (Number(mode) === 1 || !todays(top)) return Infinity;
  const b = bounds(mode);
  return Math.round(b[GC1 + 1] + (b[GC1 + 2] - b[GC1 + 1]) * RULES.resetAt);
}
function strongReset(mmr, mode, top) {
  const cap = resetCap(mode, top);
  // on the MMR as it is shown (the compact scale differs from it only above the cap)
  return Number.isFinite(cap) ? Math.min(cap, softReset(mmr, mode)) : softReset(mmr, mode, top);
}
/** the lowest MMR that lands on the cap: whoever was above it is "reset", everybody else keeps his place below */
const resetFrom = (mode, top) => {
  const a = RULES.resetAnchor.team;
  return Math.round(a + (resetCap(mode, top) - a) / RULES.resetKeep);
};
/**
 * What the placement matches of a new season bring on average to a player of this level, who meets the others at the
 * cap in them: the MMR of ten games, each with the K of its game. 0 for whoever is no better than they are, and where
 * there is no cap (1v1, the rank systems of earlier years).
 */
function placementGain(level, mode, top) {
  if (!Number.isFinite(resetCap(mode, top))) return 0;
  const edge = expected(level, resetFrom(mode, top), mode) - 0.5;
  if (!(edge > 0)) return 0;
  let u = RULES.uSeason;
  let k = 0;
  for (let i = 0; i < RULES.placements; i++) {
    k += kOf(u);
    u = afterGame(u);
  }
  return k * edge;
}

/** placement state: { done, played, of } */
function placement(played, of = RULES.placements) {
  const n = Math.max(0, Math.round(num(played)));
  const total = Math.max(0, Math.round(num(of, RULES.placements)));
  return { done: n >= total, played: Math.min(n, total), of: total };
}

// ------------------------------------------------------------------ skill from the game's player rating

/**
 * The game's player rating (about 40-99, real pros 46-92) as a skill on the MMR scale. A rating-46 pro is about
 * Grand Champion I in 2s, a rating-70 one a Supersonic Legend, the very best (90+) at the top of the world.
 */
function skillOfRating(rating, mode) {
  const r = num(rating, 60);
  if (Number(mode) === 1) return 1150 + (r - 46) * 12;
  return 1450 + (r - 46) * 18;
}
/**
 * What a pro is worth on the 2v2 and 3v3 ladder. Below a rating of 80 the real ladder is much flatter than the line above:
 * on rlstats.net's doubles leaderboard of 1 January 2027 stood 44 % of the game's players rated 86 and more, 39 % of those
 * at 80 to 85, 17 % at 74 to 79 and 8 % at 68 to 73, so those are about 2,200 and 2,100, not 2,100 and 1,900 (Kill-You,
 * issue 230; docs/research/modes-of-real-players.md). So a point is worth half as much there. 1v1 fits as it is.
 */
const PRO_KNEE = 80;
const PRO_SLOPE = 9;
function proSkill(rating, mode) {
  const r = num(rating, 60);
  return Number(mode) === 1 || r >= PRO_KNEE ? skillOfRating(r, mode) : skillOfRating(PRO_KNEE, mode) - (PRO_KNEE - r) * PRO_SLOPE;
}
/** the other way round, for the bots of a ranked match (the game clamps its ratings to 40-99) */
function ratingOfSkill(skill, mode) {
  const s = num(skill, 1450);
  const r = Number(mode) === 1 ? 46 + (s - 1150) / 12 : 46 + (s - 1450) / 18;
  return Math.round(r * 10) / 10;
}

/** MMR per career rating point (the slope of skillOfRating) */
const perPoint = (mode) => (Number(mode) === 1 ? 12 : 18);

/**
 * How much weaker than the top a ranked player plays, by how far his MMR is below the #5 of the world. The gap is
 * counted in team MMR (1v1 gaps are scaled up by 18/12, its ladder is compressed). Flat near the top, steeper further
 * down: the top 100-200 still play close to the best pros, the drop gets steep only between the top ~1000 and
 * Grand Champion, and from a 900-point gap on it is the old straight line (1/18 a point), so everything from
 * Champion down plays exactly as before.
 *   gap      0   300   500    900   (then 1/18 a point)
 *   points   0  3.75  11.75   50
 */
const TOP_CURVE = [
  [0, 0],
  [300, 3.75],
  [500, 11.75],
  [900, 50],
];
const ABOVE_TOP = 25; // gap points per rating point above the #5
const ABOVE_CAP = 3; // the #1 plays at most this much above the best pros
function dropBelowTop(gap) {
  const g = Math.max(0, num(gap, 0));
  for (let i = 1; i < TOP_CURVE.length; i++) {
    const [x1, y1] = TOP_CURVE[i];
    if (g <= x1) {
      const [x0, y0] = TOP_CURVE[i - 1];
      return y0 + ((g - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  const [xl, yl] = TOP_CURVE[TOP_CURVE.length - 1];
  return yl + (g - xl) / 18;
}

/**
 * The career rating a player of a ranked match is played at in Rocket League. It is measured from the top of the
 * ranked world, not on an absolute scale: the #5 of the ladder (`top.mmr`) plays like the five best pros of the
 * career (`top.rating`), and below him the strength drops along TOP_CURVE. The game then puts that rating onto the
 * user's difficulty (engine.botRating: the difficulty's bot shift), so on "Professional" the best of ranked play
 * like the best pros do there, and on an easier difficulty the user still meets "the best in the world", at his
 * level. No clamp below: the game's own bot scale has a floor, and points below 40 still make a bot weaker there.
 * `top.usual` (after a season's reset, world.js usualOf): what an MMR is worth once the ladder has climbed back.
 */
function botRatingFor(mmr, mode, top, worldTop = "compact") {
  const t = top && Number.isFinite(top.mmr) && Number.isFinite(top.rating) ? top : { mmr: stretch(skillOfRating(92, mode), mode, worldTop), rating: 92 };
  const usual = typeof t.usual === "function" ? t.usual : num;
  // measured on the compact scale: a stretched top plays exactly as strong as before
  const gap = ((unstretch(usual(t.mmr), mode, worldTop) - unstretch(usual(num(mmr, t.mmr)), mode, worldTop)) * 18) / perPoint(mode);
  const r = gap >= 0 ? t.rating - dropBelowTop(gap) : t.rating + Math.min(ABOVE_CAP, -gap / ABOVE_TOP);
  return Math.round(r * 10) / 10;
}

// ------------------------------------------------------------------ the air at the top

/**
 * Near the top of the world every point is fought for: the user's MMR gains shrink and his losses grow with his
 * worldwide position (before the game), and his opponents come in their better form on average. Nothing changes
 * below the top 3000. Interpolated on log10(position).
 *   position   10    100   200   1000  3000
 *   gain      .55   .65   .70   .85    1
 *   loss = 1 + (1 - gain) / 2           (at #100: 1.18; an even record then loses MMR: the break-even is ~64 %)
 *   form      1.6   1.5   1.2   0.6    0     (rating points added to every opponent's form of the day)
 */
const TOP_AIR = [
  [10, 0.55, 1.6],
  [100, 0.65, 1.5],
  [200, 0.7, 1.2],
  [1000, 0.85, 0.6],
  [3000, 1, 0],
];
function topAir(pos) {
  const p = num(pos, 0);
  if (!(p >= 1)) return { gain: 1, loss: 1, form: 0 };
  const x = Math.log10(p);
  const pts = TOP_AIR.map(([q, g, f]) => [Math.log10(q), g, f]);
  let gain = 1;
  let form = 0;
  if (x <= pts[0][0]) [, gain, form] = pts[0];
  else if (x >= pts[pts.length - 1][0]) [, gain, form] = pts[pts.length - 1];
  else {
    for (let i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) {
        const k = (x - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]);
        gain = pts[i - 1][1] + k * (pts[i][1] - pts[i - 1][1]);
        form = pts[i - 1][2] + k * (pts[i][2] - pts[i - 1][2]);
        break;
      }
    }
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  return { gain: r2(gain), loss: r2(1 + (1 - gain) / 2), form: Math.round(form * 10) / 10 };
}

/**
 * How long the search for opponents takes (ms), like a real queue: 5-9 s for most, longer near the top of the
 * ladder (fewer players of that level) and at night (fewer players online). Never under 5 s, never over 30 s.
 *   position   1     10    100   1000  >=5000
 *   factor     2.2   1.88  1.55  1.24  1
 *   hour       2-6 h x1.4, 0-1 h and 7 h x1.15
 * @param {number|null} pos   the user's position in the mode (null: not placed)
 * @param {number} hour       the local hour, 0-23
 * @param {number} u          a random number 0..1
 */
const SEARCH = { min: 5000, spread: 4000, top: 1.2, topEnd: 3.7, max: 30000 };
function searchTime(pos, hour, u) {
  const p = num(pos, 0);
  const top = p >= 1 ? clamp(1 + SEARCH.top * (1 - Math.log10(p) / SEARCH.topEnd), 1, 1 + SEARCH.top) : 1;
  const hr = ((Math.floor(num(hour, 12)) % 24) + 24) % 24;
  const night = hr >= 2 && hr <= 6 ? 1.4 : hr <= 1 || hr === 7 ? 1.15 : 1;
  const base = SEARCH.min + clamp(num(u, 0.5), 0, 1) * SEARCH.spread;
  return Math.round(clamp(base * top * night, SEARCH.min, SEARCH.max));
}

// ------------------------------------------------------------------ "all Rocket League players"

/**
 * How many players of the whole game have at least this MMR (per mode): a log-linear curve through round
 * anchor points. It is only used below the part of the ladder our ranked world fills completely.
 */
const POPULATION = {
  team: [[0, 3000000], [835, 900000], [1075, 300000], [1435, 40000], [1860, 2500], [2100, 150], [2300, 3], [2500, 0.1]],
  solo: [[0, 1200000], [810, 260000], [990, 70000], [1170, 9000], [1350, 900], [1550, 40], [1750, 1], [1900, 0.05]],
};
function popAbove(mmr, mode) {
  const pts = Number(mode) === 1 ? POPULATION.solo : POPULATION.team;
  const m = num(mmr, 0);
  if (m <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    if (m <= x1) {
      const [x0, y0] = pts[i - 1];
      const f = (m - x0) / (x1 - x0);
      return Math.exp(Math.log(y0) + f * (Math.log(y1) - Math.log(y0)));
    }
  }
  const [xa, ya] = pts[pts.length - 2];
  const [xb, yb] = pts[pts.length - 1];
  const slope = (Math.log(yb) - Math.log(ya)) / (xb - xa);
  return Math.exp(Math.log(yb) + slope * (m - xb));
}

/**
 * The position of an MMR among all players of a mode. `sorted` = the MMRs of the ranked world, highest first.
 * The world is taken as complete for its best `dense` entries; below that the population curve continues from
 * where the world stops being complete, so the numbers grow smoothly into the tens of thousands.
 * `share` scales the curve for a region (the world list is already the region's).
 */
function position(mmr, sorted, mode, opts = {}) {
  // the population curve is on the compact scale (opts.top: the world's top, see stretch), and it knows the ladder of a
  // running season (opts.usual: after a reset, world.js usualOf)
  const usual = typeof opts.usual === "function" ? opts.usual : num;
  const curve = (x) => popAbove(unstretch(usual(x), mode, opts.top), mode);
  const dense = Math.max(1, Math.round(num(opts.dense, 300)));
  const share = clamp(num(opts.share, 1), 0.01, 1);
  const m = num(mmr, 0);
  let above = 0;
  // binary search: entries strictly above m
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] > m) lo = mid + 1;
    else hi = mid;
  }
  above = lo;
  const rank = above + 1;
  const n = Math.min(dense, sorted.length);
  if (rank <= n || !n) return rank;
  const edge = sorted[n - 1];
  const scale = curve(edge) * share;
  if (!(scale > 0)) return rank;
  const est = Math.round((n * curve(m) * share) / scale);
  return Math.max(rank, est);
}

/** the first rank of every season reward level in an old rank system, null today (world.js REWARD) */
const rewardLevels = () => (system ? system.rewards : null);
/** a rank as the closest one of today (0 to 21), for everything that only wants to know how high somebody stands */
const likeToday = (i) => (K.rank(i) ? K.rank(i).like : -1);

module.exports = {
  RANKS: K.RANKS,
  useSystem,
  rewardLevels,
  likeToday,
  STRETCH,
  stretch,
  unstretch,
  perPoint,
  botRatingFor,
  dropBelowTop,
  mapAlong,
  TOP_CURVE,
  topAir,
  TOP_AIR,
  searchTime,
  SEARCH,
  MODES,
  MODE_KEYS,
  TIERS,
  BOUNDS,
  SSL,
  GC1,
  CHAMP1,
  RULES,
  bounds,
  scaleOf,
  rankOf,
  rankName,
  rankShort,
  mmrToRank,
  formatPeakRank,
  mmrOfTier,
  expected,
  kOf,
  delta,
  afterGame,
  afterIdle,
  teamGame,
  softReset,
  strongReset,
  resetCap,
  resetFrom,
  placementGain,
  placement,
  skillOfRating,
  proSkill,
  ratingOfSkill,
  popAbove,
  position,
  clamp,
  num,
  avg,
};
