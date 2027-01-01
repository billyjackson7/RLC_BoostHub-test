// @ts-check
"use strict";

/**
 * What the academy can do on top of its levels (model.js): long searches all over the world, specialisations, bills it
 * cannot pay, and the monthly book of who got how much better. Pure functions, money is real money.
 *
 * All of it comes from the add-on "Youth Academy" by Billy (MIT, THIRD_PARTY_NOTICES.md), with his numbers. Two things are
 * left to our academy: places are bought here (so there is no specialisation for more places), and the bill comes weekly.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const between = (/** @type {() => number} */ rand, /** @type {number} */ lo, /** @type {number} */ hi) => lo + Math.floor(rand() * (hi - lo + 1));

// ------------------------------------------------------------------ long searches

/** months a scout is away: what it costs at home and elsewhere, and how many he brings */
const LONG = {
  2: { home: 20000, abroad: 40000, count: [0, 1] },
  4: { home: 35000, abroad: 70000, count: [1, 2] },
  6: { home: 50000, abroad: 100000, count: [1, 3] },
};
const MONTHS = [2, 4, 6];
/** how good they are, by the scout's tier: potential up to 79, 80 to 89, 90 and more */
const ODDS = [
  { standard: 0.7, promising: 0.25, prodigy: 0.05 },
  { standard: 0.55, promising: 0.35, prodigy: 0.1 },
  { standard: 0.45, promising: 0.4, prodigy: 0.15 },
];
/** another region has more of the best; a point of the scout's eye; his own region, by tier; the setting "talent" */
const SHIFT = { abroad: 0.05, eye: 0.005, region: [0.03, 0.04, 0.05], talent: 0.05, floor: 0.2 };
/** how wide the estimates are, by tier */
const WIDTH = { potential: [30, 20, 15], rating: [15, 10, 5] };

const tierOf = (/** @type {any} */ t) => clamp(Math.floor(Number(t) || 1), 1, 3);

/**
 * The chances of one search. @param {{ tier: number, abroad?: boolean, eye?: number, own?: boolean, talent?: string }} o
 * own: he looks in the region he knows best
 */
function oddsOf(o) {
  const t = tierOf(o.tier);
  const out = { ...ODDS[t - 1] };
  if (o.abroad) (out.standard -= SHIFT.abroad), (out.prodigy += SHIFT.abroad);
  const eye = clamp(Number(o.eye) || 0, 0, 5) * SHIFT.eye;
  (out.standard -= eye), (out.promising += eye * 0.7), (out.prodigy += eye * 0.3);
  if (o.own) (out.standard -= SHIFT.region[t - 1]), (out.promising += SHIFT.region[t - 1]);
  const luck = o.talent === "high" ? SHIFT.talent : o.talent === "low" ? -SHIFT.talent : 0;
  (out.standard -= luck), (out.promising += luck * 0.7), (out.prodigy += luck * 0.3);
  if (out.standard < SHIFT.floor) (out.promising -= SHIFT.floor - out.standard), (out.standard = SHIFT.floor);
  out.promising = Math.max(0, out.promising);
  out.prodigy = Math.max(0, out.prodigy);
  const sum = out.standard + out.promising + out.prodigy;
  for (const k of /** @type {const} */ (["standard", "promising", "prodigy"])) out[k] = Math.round((out[k] / sum) * 1000) / 1000;
  return out;
}

/** a window of this width with the value somewhere in it: moved at the ends, never cut, so its middle gives nothing away */
function windowOf(/** @type {() => number} */ rand, /** @type {number} */ value, /** @type {number} */ width, /** @type {number} */ lo, /** @type {number} */ hi) {
  let from = value - between(rand, 0, width);
  from = Math.min(Math.max(from, lo), hi - width);
  return [Math.max(lo, from), Math.min(hi, from + width)];
}

/**
 * Who a long search (or a trial day) brings. The same random numbers bring the same people.
 * @param {() => number} rand
 * @param {{ count: number[], tier: number, odds: { standard: number, promising: number, prodigy: number }, coach?: number,
 *           name: (rand: () => number) => string, nation: (rand: () => number) => string | null, nextId: () => number }} o
 *   coach: what the youth coach adds to the potential
 */
function findLong(rand, o) {
  const t = tierOf(o.tier);
  const out = [];
  for (let n = between(rand, o.count[0], o.count[1]); n > 0; n--) {
    const rating = between(rand, 40, 69);
    const r = rand();
    const base = r >= o.odds.standard + o.odds.promising ? between(rand, 90, 99) : r >= o.odds.standard ? between(rand, 80, 89) : between(rand, Math.max(rating + 1, 60), 79);
    const potential = Math.min(99, base + (Number(o.coach) || 0));
    const [ratingLo, ratingHi] = windowOf(rand, rating, WIDTH.rating[t - 1], 40, 69);
    const [estLo, estHi] = windowOf(rand, potential, WIDTH.potential[t - 1], ratingLo, 99);
    out.push({ id: o.nextId(), name: o.name(rand), nation: o.nation(rand), age: 15, rating, potential, estLo, estHi, ratingLo, ratingHi, status: "report", ...(o.coach ? { coached: Number(o.coach) } : {}) });
  }
  return out;
}

/** a date some months later; the 31st becomes the last day of a short month @param {string} date @param {number} n */
function addMonths(date, n) {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

// ------------------------------------------------------------------ specialisations

const SPEC_FROM = 5;
const SPEC_TWO = 10;
const SPEC_SWITCH = 2000000;
/** [rank I, rank II]. chance: points on the weekly chance; gain: on every success; retry: a missed week may try again */
const SPECS = {
  training: { icon: "dumbbell", prices: [1500000, 2500000], chance: [0.05, 0.1], name: L("Trainingsgelände", "Training ground") },
  lab: { icon: "chart", prices: [1500000, 2500000], gain: [0.1, 0.15], name: L("Leistungslabor", "Performance lab") },
  second: { icon: "pulse", prices: [1500000, 2500000], retry: [0.25, 0.5], name: L("Zweite Chance", "Second chance programme") },
  trials: { icon: "users", prices: [500000, 1000000], count: [[1, 2], [2, 3]], tier: [1, 2], name: L("Probetage", "Open trials") },
  hub: { icon: "globe", prices: [1500000, 2500000], sooner: [0, 1], name: L("Scouting-Zentrum", "Scouting hub") },
};
const SPEC_IDS = Object.keys(SPECS);
const pct = (/** @type {number} */ x) => `${Math.round(x * 100)} %`;
/** what a rank does, for the page: a text and what goes into it @param {string} id @param {number} rank @returns {{ text: any, vars: any }} */
function specText(id, rank) {
  const i = rank === 2 ? 1 : 0;
  const s = /** @type {Record<string, any>} */ (SPECS)[id];
  if (id === "training") return { text: L("+{n} Chance pro Woche für jedes Talent", "+{n} weekly chance for every prospect"), vars: { n: pct(s.chance[i]) } };
  if (id === "lab") return { text: L("+{n} Rating bei jedem Fortschritt", "+{n} rating with every success"), vars: { n: s.gain[i].toFixed(2) } };
  if (id === "second") return { text: L("Klappt eine Woche nicht, gibt es mit {n} Chance einen zweiten Versuch", "A week that brings nothing gets a second try with a {n} chance"), vars: { n: pct(s.retry[i]) } };
  if (id === "trials")
    return i
      ? { text: L("Ein Probetag zu Hause gratis (2 bis 3 Talente) und einer im Ausland pro Saison", "One free trial day at home (2 to 3 prospects) and one abroad every season"), vars: {} }
      : { text: L("Ein Probetag zu Hause gratis pro Saison (1 bis 2 Talente)", "One free trial day at home every season (1 to 2 prospects)"), vars: {} };
  return i
    ? { text: L("Alle Talentsuchen sind gratis, lange dauern einen Monat weniger", "All talent searches are free, long ones take a month less"), vars: {} }
    : { text: L("Alle Talentsuchen sind gratis, auch im Ausland", "All talent searches are free, abroad too"), vars: {} };
}
/** the academy's specialisation as { id, rank }, or null @param {any} d */
const specOf = (d) => (d && d.spec && /** @type {Record<string, any>} */ (SPECS)[d.spec.id] ? { id: String(d.spec.id), rank: d.spec.rank === 2 ? 2 : 1 } : null);
/** a number of the academy's specialisation, 0 when it has nothing of the kind @param {any} d @param {string} key @returns {number} */
function bonus(d, key) {
  const s = specOf(d);
  const v = s && /** @type {Record<string, any>} */ (SPECS)[s.id][key];
  return s && Array.isArray(v) ? Number(v[s.rank - 1]) || 0 : 0;
}
/** what growing in the academy gets on top @param {any} d */
const growth = (d) => ({ chance: bonus(d, "chance"), gain: bonus(d, "gain"), retry: bonus(d, "retry") });
const isHub = (/** @type {any} */ d) => (specOf(d) || {}).id === "hub";
/** how long a search of that many months takes @param {any} d @param {number} months */
const monthsOf = (d, months) => Math.max(1, months - bonus(d, "sooner"));

// ------------------------------------------------------------------ bills

/** weeks in a row the club could not pay before the academy stands still, and how often it is told */
const BILL = { stop: 12, warn: 4 };
/** does the academy stand still? @param {any} d */
const stopped = (d) => (Number(d && d.missed) || 0) >= BILL.stop && (Number(d.owed) || 0) > 0;

/**
 * A week's bill. What the club cannot pay is written down; as soon as it can pay all of it, it does.
 * Changes d. @param {any} d @param {number} bill @param {number} budget
 * @returns {{ pay: number, say: null | "missed" | "stopped" | "paid" }}
 */
function billWeek(d, bill, budget) {
  const owed = (Number(d.owed) || 0) + bill;
  if (budget >= owed) {
    const was = stopped(d);
    delete d.owed;
    delete d.missed;
    return { pay: owed, say: was ? "paid" : null };
  }
  d.owed = owed;
  d.missed = (Number(d.missed) || 0) + 1;
  return { pay: 0, say: d.missed === BILL.stop ? "stopped" : d.missed < BILL.stop && (d.missed === 1 || d.missed % BILL.warn === 0) ? "missed" : null };
}

// ------------------------------------------------------------------ the monthly book

const BOOK = 24;
/** a week of one prospect, written into his month; a new month closes the old one @param {any} p @param {string} month @param {number} gain */
function note(p, month, gain) {
  if (!Array.isArray(p.log)) p.log = [];
  let m = p.log[p.log.length - 1];
  if (!m || m.month !== month) {
    m = { month, from: Math.round((p.rating - gain) * 1000) / 1000, to: p.rating, hits: 0 };
    p.log.push(m);
    if (p.log.length > BOOK) p.log.splice(0, p.log.length - BOOK);
  }
  m.to = p.rating;
  if (gain > 0) m.hits++;
}

/** a name as the manager typed it, or null when it is none @param {any} v */
function cleanName(v) {
  const s = String(v == null ? "" : v).replace(/\s+/g, " ").trim();
  // eslint-disable-next-line no-control-regex
  return s.length >= 2 && s.length <= 24 && !/[\u0000-\u001f\u007f<>]/.test(s) ? s : null;
}

module.exports = {
  LONG, MONTHS, ODDS, WIDTH, oddsOf, windowOf, findLong, addMonths,
  SPECS, SPEC_IDS, SPEC_FROM, SPEC_TWO, SPEC_SWITCH, specText, specOf, bonus, growth, isHub, monthsOf,
  BILL, stopped, billWeek, note, cleanName,
};
