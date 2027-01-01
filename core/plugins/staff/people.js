// @ts-check
"use strict";

/**
 * The people behind the staff roles: their values, training, contracts and the candidates one can choose from. Pure.
 *
 * Every person has a value for what he does (3 to 8 at tier I, 9 to 14 at tier II, 15 to 20 at tier III), a scout two. In
 * the save it is how far he is above the lowest value of his tier: `exp` (0 to 5), a scout's second one is `eye`. Each
 * point makes what he does 4 % stronger and his next contract 4 % dearer. Whoever is hired without a word about it starts
 * at 0, which is exactly the tier's effect as it always was.
 *
 * Experience comes with the work (a series of the club, a report, a week in the academy, a loan that brings something).
 * A full bar is one training point. By default it is spent by itself; a manager who wants to do it himself gets a mail and
 * the bar waits. Some have a speciality as well: a scout a region, a playstyle coach a style.
 *
 * Contracts count seasons, like the players': `ends` is the last season they are for. A member without one (from before
 * there were contracts, or the game's own first scout) stays for as long as the club wants him, at his wage.
 *
 * Values, bars, training points, specialities and what work is worth come from the add-on "Staff Rework" by Billy (MIT,
 * THIRD_PARTY_NOTICES.md). There a point is 3 %; here it stays at the 4 % running careers know.
 */

const MAX = 5;
const PER_POINT = 0.04;
/** the lowest value of a tier */
const ANCHOR = [3, 9, 15];
/** experience a point costs, by tier */
const BAR = [100, 150, 200];
const XP = { series: 5, report: 15, academy: 5, loan: 5 };
const SEASONS = { min: 1, max: 5, default: 2 };
/** letting somebody go before his contract ends: weeks of wage for every season left, at most */
const SEVERANCE = { perSeason: 4, max: 12 };
/** candidates per role and tier, new ones every month (scouts: up to three are hired, so there are more) */
const CANDIDATES = 3;
const MORE = { scout: 4 };
/** somebody who left can be hired again for this many days */
const BACK_DAYS = 30;

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
/** what each role's value is called; the data analyst has none: his reports do not get better */
const VALUES = {
  scout: [L("Tempo", "Efficiency"), L("Auge für Talente", "Eye for talent")],
  assistant_coach: [L("Trainingslehre", "Training")],
  mental_coach: [L("Ruhe", "Composure")],
  playstyle_coach: [L("Taktik", "Tactics")],
  physio: [L("Behandlung", "Treatment")],
  media_trainer: [L("Vermarktung", "Marketing")],
  engineer: [L("Kostenkontrolle", "Cost control")],
  financial_director: [L("Verhandlung", "Negotiation")],
  data_analyst: [],
  youth_coach: [L("Vermittlung", "Teaching")],
  loan_manager: [L("Betreuung", "Mentoring")],
  social_media: [L("Gespür für Trends", "Feel for trends")],
};
/** where the values are kept in a member */
const FIELD = ["exp", "eye"];

const REGIONS = ["eu", "na", "sam", "mena", "oce", "apac", "ssa"];
const STYLES = ["bruiser", "relentless", "tiki_taka", "anticipate", "technical", "trickster"];
/** which specialities a role has */
const SPECIAL = { scout: REGIONS, playstyle_coach: STYLES };

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const above = (/** @type {any} */ m, /** @type {number} */ i) => clamp(Math.floor(Number(m && m[FIELD[i]]) || 0), 0, MAX);
/** his first value above the lowest of his tier, 0 for everybody who has none written down @param {any} m */
const expOf = (m) => above(m, 0);
/** a scout's second one: his eye for talent @param {any} m */
const eyeOf = (m) => above(m, 1);
/** how much stronger (and dearer) that makes him @param {number} exp */
const factor = (exp) => 1 + PER_POINT * clamp(Number(exp) || 0, 0, MAX);
const barOf = (/** @type {number} */ tier) => BAR[clamp(tier, 1, 3) - 1];
const seasonsOf = (/** @type {any} */ n) => (n == null || !Number.isFinite(Number(n)) ? SEASONS.default : clamp(Math.round(Number(n)), SEASONS.min, SEASONS.max));
const namesOf = (/** @type {string} */ role) => /** @type {Record<string, any[]>} */ (VALUES)[role] || [];

/** what he costs because of his values: a scout's two count half each @param {any} m */
function priceOf(m) {
  const n = Math.max(1, namesOf(m && m.role).length);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += above(m, i);
  return factor(Math.min(MAX, sum / n));
}

/** his values as numbers from 3 to 20 @param {any} m @param {number} tier @returns {{ i: number, name: any, value: number, max: number }[]} */
const valuesOf = (m, tier) => namesOf(m && m.role).map((name, i) => ({ i, name, value: ANCHOR[clamp(tier, 1, 3) - 1] + above(m, i), max: ANCHOR[clamp(tier, 1, 3) - 1] + MAX }));

/** can he still learn something at this tier? a member without a role (older callers) counts as one value @param {any} m */
const learns = (m) => {
  const n = m && m.role ? namesOf(m.role).length : 1;
  for (let i = 0; i < n; i++) if (above(m, i) < MAX) return true;
  return false;
};
/** a full bar waits for the manager @param {any} m @param {number} tier */
const ready = (m, tier) => learns(m) && (Number(m && m.xp) || 0) >= barOf(tier);

/**
 * Spends a full bar on one value. Without `i` it goes to the lower one. @param {any} m @param {number} tier @param {number} [i]
 */
function train(m, tier, i) {
  if (!ready(m, tier)) return false;
  const n = m.role ? namesOf(m.role).length : 1;
  const at = i == null ? (n > 1 && above(m, 1) < above(m, 0) ? 1 : 0) : i;
  if (!(at >= 0 && at < n) || above(m, at) >= MAX) return false;
  m[FIELD[at]] = above(m, at) + 1;
  m.xp = i == null ? Math.max(0, m.xp - barOf(tier)) : 0;
  if (!learns(m)) m.xp = 0;
  return true;
}

/**
 * Work done. Changes the member. By itself: true when he gained a point. By hand: true when his bar just got full
 * (what he learns past that is lost until the point is spent).
 * @param {any} m @param {number} tier @param {number} xp @param {boolean} [byHand]
 */
function work(m, tier, xp, byHand) {
  if (!learns(m)) return false;
  const before = ready(m, tier);
  m.xp = (Number(m.xp) || 0) + xp;
  if (byHand) {
    m.xp = Math.min(m.xp, barOf(tier));
    return !before && ready(m, tier);
  }
  return train(m, tier);
}

/** a small number from a text, always the same */
function hash(/** @type {string} */ s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
/** his speciality (a scout's region, a playstyle coach's style), null for the others. Whoever has none written down has always had the same one. @param {any} m */
function specialOf(m) {
  const all = /** @type {Record<string, string[]>} */ (SPECIAL)[m && m.role];
  if (!all) return null;
  return all.includes(m.spec) ? m.spec : all[hash(`${m.name}:${m.id}`) % all.length];
}

/** seasons left on his contract with this one, null without a contract @param {any} m @param {number} season */
const left = (m, season) => (m && Number.isFinite(m.ends) ? Math.max(0, m.ends - season + 1) : null);

/** what letting him go costs in weeks of his wage @param {any} m @param {number} season */
function severanceWeeks(m, season) {
  const n = left(m, season);
  // (the season that is on is paid by the week anyway; what counts is the time after it)
  return n == null ? 0 : Math.min(SEVERANCE.max, Math.max(0, n - 1) * SEVERANCE.perSeason);
}

/**
 * The people one can hire for a role and tier this month.
 * @param {() => number} rand the same for the same month
 * @param {{ name: () => string, role?: string }} o
 * @returns {{ name: string, exp: number, eye?: number, spec?: string, ask: number }[]} ask: what he wants, as a factor of the tier's wage
 */
function candidates(rand, o) {
  const roll = () => {
    const r = rand();
    return r < 0.35 ? 0 : r < 0.65 ? 1 : r < 0.87 ? 2 : 3;
  };
  const role = o.role || "";
  const special = /** @type {Record<string, string[]>} */ (SPECIAL)[role];
  const out = [];
  for (let i = 0; i < (/** @type {Record<string, number>} */ (MORE)[role] || CANDIDATES); i++) {
    /** @type {any} */
    const c = { exp: roll() };
    const mood = 0.95 + rand() * 0.1;
    c.name = o.name();
    if (namesOf(role).length > 1) c.eye = roll();
    if (special) c.spec = special[Math.floor(rand() * special.length)];
    c.ask = Math.round(priceOf({ ...c, role }) * mood * 1000) / 1000;
    out.push(c);
  }
  return out;
}

module.exports = {
  MAX, PER_POINT, ANCHOR, BAR, XP, SEASONS, SEVERANCE, CANDIDATES, BACK_DAYS, VALUES, REGIONS, STYLES,
  expOf, eyeOf, factor, priceOf, valuesOf, barOf, seasonsOf, learns, ready, train, work, specialOf, left, severanceWeeks, candidates,
};
