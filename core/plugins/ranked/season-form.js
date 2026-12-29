"use strict";

/**
 * Ranked: how good a player of the world is this season (issue 140), next to his rating or his ceiling. Pure functions,
 * tested in test/ranked-season-form.test.js; world.js adds what they say to a player's skill of the day.
 *
 *   wave      better and worse stretches of about two months, everybody has them
 *   peak      a few players have the time of their lives: it begins at 14 to 25 (younger is likelier), lasts one to a few
 *             years, longer after good ranked seasons. Who was a Supersonic Legend at ten has the longest and highest one
 *   results   this season's RLCS results lift a pro in the mode they were played in, and fade when no new ones come
 *
 * Nothing of it is in the save: it all comes from the world's seed, the player's id and what the career knows anyway.
 * Every number is in skill points on the compact team scale (rating.js: 18 points are one rating point of the hub).
 * The course of a season (harder at its start) needs nothing here: the reset at its start does it (scripts/ranked-seasons.js).
 */

const LEVELS = { off: null, normal: { wave: 45, peak: 1, results: 120 }, strong: { wave: 75, peak: 1.5, results: 170 } };
/** the setting's value as a level; everything unknown is "off" */
const levelOf = (/** @type {any} */ v) => (v === "normal" || v === "strong" ? v : "off");

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 0 to 1 without a kink at either end */
const smooth = (x) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

// ------------------------------------------------------------------ better and worse stretches

const STRETCH_DAYS = 60;
/** peaks and results only ever add: the months take as much from everybody, so the ladder as a whole stays where it was */
const LOW = 0.25;
/**
 * -1 to 1 on a day: from one value of the player to the next every 60 days, each player on days of his own.
 * @param {(key: string) => number} roll a number 0..1 that is always the same for a key
 * @param {{ at?: number, a?: number, b?: number, phase?: number }} memo the two values of the running stretch
 */
function wave(roll, day, memo = {}) {
  if (memo.phase == null) memo.phase = roll("phase") * STRETCH_DAYS;
  const x = (day + memo.phase) / STRETCH_DAYS;
  const at = Math.floor(x);
  if (memo.at !== at) {
    const value = (k) => roll(`w${k}a`) + roll(`w${k}b`) - 1; // mostly near 0
    memo.at = at;
    memo.a = value(at);
    memo.b = value(at + 1);
  }
  return memo.a + (memo.b - memo.a) * smooth(x - at);
}

// ------------------------------------------------------------------ the peak of a career

/**
 * What somebody was at ten years old, the best first. share: how many of all players; chance: of a peak at all;
 * from: the ages it can begin at; years: how long it lasts; height: points above his usual best; reach: how good an
 * unknown player gets in it at least, whatever his usual best is.
 */
const GIFTS = [
  { id: "ssl", share: 0.0015, chance: 0.9, from: [14, 17], years: [4, 8], height: [90, 180], reach: [2300, 2460] },
  { id: "gc", share: 0.006, chance: 0.6, from: [14, 18], years: [2, 4.5], height: [50, 130], reach: [2180, 2370] },
  { id: "champion", share: 0.03, chance: 0.35, from: [14, 20], years: [1.5, 3], height: [30, 100], reach: null },
  { id: null, share: 1, chance: 0.1, from: [14, 25], years: [1, 2.5], height: [15, 100], reach: null },
];
const RISE = 1.2; // years on the way up
const FALL = 1; // and down again
const GOOD = { place: 50, years: 0.25, most: 4 }; // a season finished in the top 50 lengthens it by a quarter of a year

const between = ([a, b], x) => a + (b - a) * x;
/** a player's peak { gift, from, years, height, reach } or null (most have none). `talent`: a pro's potential, if known */
function peakOf(roll, talent) {
  let g = roll("gift");
  const gift = GIFTS.find((x) => (g -= x.share) < 0) || GIFTS[GIFTS.length - 1];
  const more = !Number.isFinite(talent) ? 1 : talent >= 90 ? 1.5 : talent < 80 ? 0.5 : 1;
  if (roll("peak") >= gift.chance * more) return null;
  return {
    gift: gift.id,
    from: between(gift.from, Math.pow(roll("from"), 1.6)),
    years: between(gift.years, roll("years")),
    height: between(gift.height, Math.pow(roll("height"), 2)),
    reach: gift.reach ? between(gift.reach, roll("reach")) : 0,
  };
}
/** how much of the peak there is at an age, 0 to 1. good: ranked seasons he finished near the top (of the last ones) */
function peakAt(peak, age, good = 0) {
  if (!peak || !Number.isFinite(age)) return 0;
  const end = peak.from + peak.years + Math.min(GOOD.most, good) * GOOD.years;
  return age <= peak.from ? smooth(1 - (peak.from - age) / RISE) : age <= end ? 1 : smooth(1 - (age - end) / FALL);
}
/**
 * An unknown player's skill with his peak: `usual` is what his age gives without it (world.js randomSkill). A teenager's
 * peak takes him above his best years ago; when it is over he has not unlearnt the game and stays near his best.
 */
function peakSkill(peak, usual, { age, prime, ceiling, good, level }) {
  const L = LEVELS[level];
  if (!L || !peak) return usual;
  const share = peakAt(peak, age, good);
  const rest = age > peak.from && age < prime + 2 ? Math.max(usual, ceiling - 40) : usual;
  if (!share) return rest;
  const best = Math.max(ceiling + peak.height * L.peak, peak.reach);
  return rest + (Math.max(best, rest) - rest) * share;
}

// ------------------------------------------------------------------ the RLCS

/** what an event's winner plays like (top), and what winning it is worth: add for everybody, lift of the gap to `top` */
const EVENTS = {
  open: { top: 2150, add: 25, lift: 0.3 },
  major: { top: 2280, add: 45, lift: 0.35 },
  worlds: { top: 2330, add: 60, lift: 0.4 },
};
EVENTS.finals = EVENTS.worlds; // the World Championship of the 2v2 circuit
const HALF_LIFE = 75; // days until a result counts half
const FORGOTTEN = 240;
const placeShare = (n) => (n === 1 ? 1 : n === 2 ? 0.75 : n <= 4 ? 0.5 : n <= 8 ? 0.25 : 0);
const dayOf = (iso) => Math.floor(Date.parse(String(iso).slice(0, 10) + "T12:00:00Z") / 86400000);

/**
 * The points a pro's results give him in a mode today. An underdog who wins is lifted more than a favourite: the win says
 * he is better than his rating. results: [{ mode, kind, place, day }], skill: his own without them.
 */
function resultsLift(results, mode, today, skill, level) {
  const L = LEVELS[level];
  if (!L || !results) return 0;
  let v = 0;
  for (const r of results) {
    const e = r.mode === mode ? EVENTS[r.kind] : null;
    const old = today - r.day;
    if (!e || !(old >= 0 && old < FORGOTTEN)) continue;
    v += placeShare(r.place) * Math.pow(0.5, old / HALF_LIFE) * (e.add + e.lift * Math.max(0, e.top - skill));
  }
  return Math.min(L.results, (v * L.results) / LEVELS.normal.results);
}

/**
 * The finished RLCS events of the career's running season as Map(player id -> [{ mode, kind, place, day }]). The 1v1
 * is left out: a career's 1v1 record already is a pro's 1v1 strength (world.js soloFromCareer). A player who came to a
 * club after its result has no share in it.
 */
function resultsOf(state) {
  const out = new Map();
  const own = (Array.isArray(state.events) ? state.events : []).filter(Boolean);
  const start = own.map((e) => e.startDate).filter(Boolean).sort()[0] || "";
  const teams = new Map();
  for (const t of [...(state.teams || []), ...((state.duels && state.duels.sides) || [])]) if (t && t.id != null) teams.set(t.id, t);
  const players = new Map((state.players || []).filter(Boolean).map((p) => [Number(p.id), p]));
  const seen = new Set();
  for (const e of own.concat(...Object.values(state.regionEvents || {}).filter(Array.isArray))) {
    const mode = e && e.mode != null ? Number(e.mode) : 3;
    if (!e || e.stage !== "done" || !EVENTS[e.kind] || (mode !== 2 && mode !== 3) || !Array.isArray(e.standings)) continue;
    const date = e.endDate || e.startDate;
    if (!date || (e.startDate && e.startDate < start)) continue;
    const key = [e.id, e.kind, e.name, e.startDate].join("|");
    if (seen.has(key)) continue; // the own region's events can be in both lists
    seen.add(key);
    for (const s of e.standings) {
      const place = Number(s && s.placement);
      const team = s && teams.get(s.teamId);
      if (!team || !(place >= 1) || !placeShare(place)) continue;
      for (const id of team.playerIds || []) {
        const p = players.get(Number(id));
        if (!p || (p.signedDate && String(p.signedDate) > String(date))) continue;
        if (!out.has(p.id)) out.set(p.id, []);
        out.get(p.id).push({ mode, kind: e.kind, place, day: dayOf(date) });
      }
    }
  }
  return out;
}

module.exports = { LEVELS, levelOf, STRETCH_DAYS, LOW, wave, GIFTS, GOOD, peakOf, peakAt, peakSkill, EVENTS, resultsLift, resultsOf };
