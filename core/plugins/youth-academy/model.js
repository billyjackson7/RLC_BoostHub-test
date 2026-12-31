"use strict";

/**
 * The academy's rules: levels, places and upkeep, intake days, prospects, weekly growth and loan offers.
 * Pure functions (no game, no ctx), so they can be tested on their own. Money is real money
 * (legacy economy: × the game's scale, see main.js).
 *
 *  - The facility (levels 1-10) gives quality: weekly growth, better finds, a few base places, weekly upkeep.
 *  - More places are bought one by one (each dearer than the last) and cost upkeep too, as does every
 *    prospect in the academy: the budget is the only limit on how many prospects a club keeps.
 *  - New prospects only come on the intake days of the season (2-4, setting): scouts search in the
 *    four weeks before an intake day and report on it.
 *  - Potential: most finds end up between 70 and 85; 90+ needs a high level, a good scout and a youth coach.
 *  - Growth: steady in the academy, faster on loan (playing time).
 */

const L = (de, en) => ({ de, en });

/** level 1..10: price of the step, facility upkeep a week, base places, weekly growth chance, gain per success.
 * Scouting quality also rises with the level (see POTENTIAL). */
const LEVELS = [
  { price: 200000, upkeep: 400, places: 2, chance: 0.22, gain: 0.3 },
  { price: 500000, upkeep: 600, places: 3, chance: 0.24, gain: 0.315 },
  { price: 1000000, upkeep: 900, places: 4, chance: 0.26, gain: 0.33 },
  { price: 1200000, upkeep: 1300, places: 5, chance: 0.28, gain: 0.345 },
  { price: 1400000, upkeep: 1800, places: 6, chance: 0.3, gain: 0.36 },
  { price: 1600000, upkeep: 2500, places: 7, chance: 0.32, gain: 0.375 },
  { price: 1800000, upkeep: 3400, places: 8, chance: 0.34, gain: 0.39 },
  { price: 2000000, upkeep: 4500, places: 9, chance: 0.36, gain: 0.405 },
  { price: 3000000, upkeep: 6000, places: 10, chance: 0.38, gain: 0.42 },
  { price: 5000000, upkeep: 8000, places: 11, chance: 0.40, gain: 0.435 },
];
const MAX_LEVEL = LEVELS.length;
/** initial cost to build the academy (level 0 -> 1) */
const INITIAL_COST = 200000;
/** upgrade costs: index = level (1..10), value = cost to reach that level */
const UPGRADE_COSTS = [0, 500000, 1000000, 1200000, 1400000, 1600000, 1800000, 2000000, 3000000, 5000000];
/** capacity for prospects: level's base places plus bought ones */
const CAPACITY_BY_TIER = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** weekly growth chance at level 1, in percent */
const ACADEMY_LEVEL_ONE_WEEKLY_CHANCE_PERCENT = 10.25;
/** weekly growth chance per additional tier, in percent */
const ACADEMY_WEEKLY_CHANCE_PER_TIER_PERCENT = 0.75;
/** gain per success, in hundredths of a rating point, per tier */
const ACADEMY_AMOUNT_HUNDREDTHS_PER_TIER = 1;
/** specialisation unlocks at level 5 (Rank I), Rank II at level 10 */
const SPEC_UNLOCK_TIER = 5;
const SPEC_UPGRADE_TIER = 10;
/** base (real-economy) price of switching to a different specialisation. Allowed once per season. */
const SPEC_SWITCH_COST = 2000000;
/** Prices are base (real-economy) values; they get the same legacy scaling and Engineer
 * discount as every other Academy price. Index 0 is Rank I, index 1 is Rank II. */
const ACADEMY_SPECS = {
  training_ground: {
    name: L("Trainingsgelände", "Training Ground"),
    prices: [1500000, 2500000],
    chancePercentPoints: [5, 10],
  },
  performance_lab: {
    name: L("Performance-Labor", "Performance Lab"),
    prices: [1500000, 2500000],
    amountHundredths: [10, 15],
  },
  second_chance: {
    name: L("Zweite-Chance-Programm", "Second Chance Programme"),
    prices: [1500000, 2500000],
    retryChance: [0.25, 0.5],
  },
  open_trials: {
    name: L("Offene Deutungen", "Open Trials"),
    prices: [500000, 1000000],
    prospects: [[1, 2], [2, 3]],
    scoutTier: ["bad", "mid"],
  },
  scouting_hub: {
    name: L("Scouting-Hub", "Scouting Hub"),
    prices: [1500000, 2500000],
    globalReach: [true, true],
    durationReduction: [0, 1],
  },
};
const SPEC_IDS = Object.keys(ACADEMY_SPECS);
/** maximum squad size */
const ROSTER_MAX = 7;
/** youth contract wages (real economy) */
const YOUTH_CONTRACT_WAGES = { starter: 200, sub: 100 };
/** monthly rent = 1.5% of total purchase+upgrade cost (real money) */
const RENT_RATE = 0.015;
/** suspend academy after this many consecutive missed rent payments */
const RENT_SUSPEND_AFTER_MISSED_MONTHS = 3;
/** maximum months of rent to process in one catch-up pass */
const MAX_RENT_MONTHS = 60;
/** extra places: the first costs `price`, each further one `grow` times more; every place costs `upkeep` a week */
const PLACE = { price: 25000, grow: 1.3, upkeep: 200, max: 30 };
/** board, coaching and pocket money of one prospect in the academy, a week */
const PROSPECT_UPKEEP = 350;
/** scouts can be sent at most this many days before an intake day ... */
const SEARCH_DAYS = 28;
/** ... and no later than this many days before it */
const MIN_SEARCH_DAYS = 7;
/** search fee (real money) */
const SEARCH_FEE = 4000;
/** intake days: the first this many days after the season start, then spread over the season */
const FIRST_INTAKE_DAYS = 28;
const MIN_INTAKE_GAP = 42;
const SEASON_FALLBACK_DAYS = 330;
const INTAKES = { min: 2, max: 4, default: 3 };
/** prospects leave the academy at this age if unsigned */
const LEAVE_AGE = 19;
/** loan durations in weeks */
const LOAN_WEEKS = [4, 8, 12];
/** minimum available players needed before a loan can start */
const MIN_AVAILABLE = 3;

/** what a search looks for: rating bounds, room below the potential and a small shift of the potential */
const FOCUS = {
  balanced: { rating: [44, 58], room: [14, 26], pot: 0, name: L("Allrounder", "All-rounder") },
  talent: { rating: [40, 52], room: [20, 32], pot: 1, name: L("Rohdiamant", "Raw talent") },
  ready: { rating: [52, 64], room: [8, 16], pot: -1, name: L("Sofort bereit", "Ready now") },
};

/**
 * Potential of a find: a bell around `base` (+ level, scout, youth coach, talent setting, focus) with spread `sd`;
 * above `soft` it is squeezed, and it never passes the cap: 84 + level + coach tier + scout tier - 1 (max 97).
 */
const POTENTIAL = { base: 74, perLevel: 0.7, perScout: 0.8, perCoach: 0.6, sd: 5, soft: 86, squeeze: 0.5, floor: 60, capBase: 84, top: 97 };

/**
 * playing time at the host club: `mult` on the loan manager's chance per game,
 * `week` = weekly chance of LOAN_GAIN from training and playing with the host
 */
const PLAYTIME = {
  starter: { mult: 1.25, week: 0.5, name: L("Stammspieler", "Starter") },
  rotation: { mult: 1, week: 0.4, name: L("Rotation", "Rotation") },
  bench: { mult: 0.7, week: 0.25, name: L("Ergänzung", "Squad player") },
};
const LOAN_GAIN = 0.3;
/** somebody from the first team learns less on loan than a graduate: he has played as a pro before */
const SQUAD_GAIN = 0.4;
/** the shares of his wage a host may offer to pay (only for them: a graduate's wage stays with the club, as ever) */
const SHARES = [0, 0.25, 0.5, 0.75, 1];
/** back from a loan he played on, a player is content again */
const HAPPY = 70;
/** a lost game of the host counts this much of a won one */
const LOAN_LOSS = 0.5;
/** scout search durations in months */
const SCOUT_DURATIONS = [2, 4, 6];
/** scout search costs by duration: same region vs different region */
const SCOUT_SEARCH_COSTS = {
  2: { same: 20000, different: 40000 },
  4: { same: 35000, different: 70000 },
  6: { same: 50000, different: 100000 },
};
/** prospect counts by search duration */
const SCOUT_PROSPECT_COUNTS_BY_DURATION = {
  2: [0, 1],
  4: [1, 2],
  6: [1, 3],
};
/** quality odds for prospects found by scout tier */
const SCOUT_POTENTIAL_QUALITY_ODDS = {
  bad: { standard: 0.70, promising: 0.25, prodigy: 0.05 },
  mid: { standard: 0.55, promising: 0.35, prodigy: 0.10 },
  best: { standard: 0.45, promising: 0.40, prodigy: 0.15 },
};
/** scout regional specialism: academy searches in the scout's specialism region add points
 * from Standard to Promising by scout tier */
const SCOUT_SPECIALISM_POINTS = { bad: 0.03, mid: 0.04, best: 0.05 };
const SCOUT_SPECIALISM_REGION_LABELS = {
  eu: "EU", na: "NA", sam: "SAM", oce: "OCE", mena: "MENA", apac: "APAC", ssa: "SSA",
};
/** loan development odds by loan manager tier */
const LOAN_DEVELOPMENT_ODDS = {
  bad: { win: 0.30, loss: 0.15 },
  mid: { win: 0.40, loss: 0.20 },
  best: { win: 0.50, loss: 0.25 },
};
/** scout estimate range width by tier */
const SCOUT_RANGE_WIDTHS = { bad: 30, mid: 20, best: 15 };
/** scout rating range width by tier */
const SCOUT_RATING_RANGE_WIDTHS = { bad: 15, mid: 10, best: 5 };
/** youth coach bonuses by tier */
const YOUTH_COACH_BONUSES = { bad: 1, mid: 2, best: 3 };
/** youth coach weekly growth by tier */
const YOUTH_COACH_WEEKLY_GROWTH = {
  bad: { chancePercent: 10, minimumChancePercent: 5, amountHundredths: 25 },
  mid: { chancePercent: 15, minimumChancePercent: 10, amountHundredths: 25 },
  best: { chancePercent: 20, minimumChancePercent: 15, amountHundredths: 25 },
};
const YOUTH_COACH_AGE_BASE = 15;
const YOUTH_COACH_AGE_REDUCTION = 5;
const YOUTH_COACH_AGE_BAND_YEARS = 3;
const YOUTH_COACH_MINIMUM_AMOUNT_HUNDREDTHS = 5;
/** engineer discounts by tier */
const ENGINEER_DISCOUNTS = { bad: 0.15, mid: 0.25, best: 0.40 };

// Phase C: Youth coach age-dependent growth and Teaching attribute scaling
const YOUTH_COACH_MINIMUM_CHANCE_PERCENT = 5;

/** attribute anchor for each tier (shared with staff/roles.js) */
function attributeAnchorForTier(tier) {
  const bands = { 1: 3, 2: 9, 3: 15 };
  return bands[tier] || 10;
}

/** Youth coach growth by tier and age */
function youthCoachGrowthForAge(tier, age) {
  const tierGrowth = YOUTH_COACH_WEEKLY_GROWTH[tier];
  if (!tierGrowth) return null;
  const numericAge = Number(age);
  const ageSteps = Number.isFinite(numericAge)
    ? Math.max(0, Math.floor((numericAge - YOUTH_COACH_AGE_BASE) / YOUTH_COACH_AGE_BAND_YEARS))
    : 0;
  return {
    chance: Math.max(
      YOUTH_COACH_MINIMUM_CHANCE_PERCENT,
      tierGrowth.chancePercent - ageSteps * YOUTH_COACH_AGE_REDUCTION
    ) / 100,
    amount: Math.max(
      YOUTH_COACH_MINIMUM_AMOUNT_HUNDREDTHS,
      tierGrowth.amountHundredths - ageSteps * YOUTH_COACH_AGE_REDUCTION
    ) / 100
  };
}

/** Teaching attribute multiplier for youth coach */
function youthCoachTeachingMultiplier(teachingAttr) {
  const anchor = attributeAnchorForTier(1); // base anchor, will be overridden by tier
  if (!Number.isFinite(Number(teachingAttr))) return 1;
  // Each point above anchor = +3% effect (matching staff system)
  return 1 + (Number(teachingAttr) - anchor) * 0.03;
}

const STYLE_IDDS = ["bruiser", "relentless", "tiki_taka", "anticipate", "technical", "trickster"];
const STYLE_NAMES = {
  bruiser: "Bruiser",
  relentless: "Relentless",
  tiki_taka: "Tiki Taka",
  anticipate: "Anticipate",
  technical: "Technical",
  trickster: "Trickster",
};
const PLAYSTYLE_PROFILES = [
  { botId: "ripple-1.1", botName: "Ripple 1.1", main: "bruiser", plus: true, extra: ["relentless"] },
  { botId: "ripple-1.0", botName: "Ripple 1.0", main: "bruiser", plus: false, extra: [] },
  { botId: "galactus", botName: "GalactusV2", main: "trickster", plus: true, extra: ["technical"] },
  { botId: "fury", botName: "Fury", main: "anticipate", plus: true, extra: ["technical"] },
  { botId: "megabyte", botName: "Megabyte", main: "tiki_taka", plus: false, extra: ["technical"] },
  { botId: "rain", botName: "Rain", main: "tiki_taka", plus: true, extra: [] },
  { botId: "chronos", botName: "ChronosV2", main: "technical", plus: true, extra: ["trickster", "bruiser"] },
  { botId: "dice", botName: "Dice", main: "bruiser", plus: false, extra: [] },
  { botId: "ducky", botName: "Ducky", main: "relentless", plus: true, extra: ["anticipate"] },
  { botId: "seerv6", botName: "SeerV6", main: "tiki_taka", plus: false, extra: [] },
];

const countryRegions = require("./country-regions");

/** a small seeded random generator (0 <= x < 1) */
function rng(seed) {
  let a = hash(seed) >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(v) {
  if (typeof v === "number" && Number.isFinite(v)) return v | 0;
  const s = String(v);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h | 0;
}
const between = (rand, lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** the highest potential a search can find */
function potentialCap(level, coachTier, scoutTier, talent) {
  const lv = clamp(Number(level) || 1, 1, MAX_LEVEL);
  const coach = clamp(Number(coachTier) || 0, 0, 3);
  const tier = clamp(Number(scoutTier) || 1, 1, 3);
  const t = talent === "high" ? 1 : talent === "low" ? -1 : 0;
  return Math.min(POTENTIAL.top, POTENTIAL.capBase + lv + coach + (tier - 1) + t);
}

/** the centre of the potential bell */
function potentialMean(o, rand) {
  const lv = clamp(Number(o.level) || 1, 1, MAX_LEVEL);
  const tier = clamp(Number(o.scoutTier) || 1, 1, 3);
  const coach = clamp(Number(o.coachTier) || 0, 0, 3);
  const focus = FOCUS[o.focus] || FOCUS.balanced;
  let potShift = focus.pot;
  // Eye for Talent: each attribute point above the tier anchor shifts the focus potential by +0.1
  if (o.eyeForTalent != null && Number.isFinite(Number(o.eyeForTalent))) {
    const anchor = attributeAnchorForTier(clamp(Number(o.scoutTier) || 1, 1, 3));
    const shift = (Number(o.eyeForTalent) - anchor) * 0.1;
    potShift += shift;
  }
  // Scout specialism: searching in the scout's specialism region adds points
  if (o.specialismRegion && o.region === o.specialismRegion) {
    const tierKey = ["bad", "mid", "best"][tier - 1] || "bad";
    const bonus = SCOUT_SPECIALISM_POINTS[tierKey] || 0;
    potShift += bonus;
  }
  // Quality odds: shift potential based on scout tier and random roll
  const tierKey = ["bad", "mid", "best"][tier - 1] || "bad";
  const odds = SCOUT_POTENTIAL_QUALITY_ODDS[tierKey];
  if (odds && rand) {
    const roll = rand();
    let qualityShift = 0;
    if (roll < odds.prodigy) qualityShift = 8; // Prodigy: +8 potential
    else if (roll < odds.prodigy + odds.promising) qualityShift = 3; // Promising: +3 potential
    // Standard: no shift
    potShift += qualityShift;
  }
  return POTENTIAL.base + POTENTIAL.perLevel * (lv - 1) + POTENTIAL.perScout * (tier - 1) + POTENTIAL.perCoach * coach + talentShift(o.talent) + potShift;
}

/** the tier anchor for the attribute band (shared with staff/roles.js) */
function attributeAnchorForTier(tier) {
  const bands = { 1: 3, 2: 9, 3: 15 };
  return bands[tier] || 10;
}

/** returns active spec {id, rank} or null */
function specOf(d) {
  return d.spec && ACADEMY_SPECS[d.spec] ? { id: d.spec, rank: Number(d.specRank) || 1 } : null;
}

/** one potential: a bell curve (sum of four randoms), squeezed at the top, capped */
function rollPotential(rand, o) {
  const z = (rand() + rand() + rand() + rand() - 2) / Math.sqrt(4 / 12);
  let pot = potentialMean(o, rand) + POTENTIAL.sd * z;
  if (pot > POTENTIAL.soft) pot = POTENTIAL.soft + (pot - POTENTIAL.soft) * POTENTIAL.squeeze;
  return clamp(Math.round(pot), POTENTIAL.floor, potentialCap(o.level, o.coachTier, o.scoutTier, o.talent));
}

/**
 * The prospects one finished search brings.
 * @param {() => number} rand
 * @param {{ level: number, focus: string, scoutTier: number, width: number, talent?: string, coachTier?: number, days?: number,
 *           name: (rand: () => number) => string, nation: (rand: () => number) => string|null, nextId: () => number }} o
 *   days = how long the scout searched (a full four weeks finds more)
 */
function makeProspects(rand, o) {
  const focus = FOCUS[o.focus] || FOCUS.balanced;
  const tier = clamp(Number(o.scoutTier) || 1, 1, 3);
  const level = clamp(Number(o.level) || 1, 1, MAX_LEVEL);
  const duration = o.duration == null ? 2 : Number(o.duration) || 2;
  const counts = SCOUT_PROSPECT_COUNTS_BY_DURATION[duration] || SCOUT_PROSPECT_COUNTS_BY_DURATION[2];
  const count = between(rand, counts[0], counts[1]);
  const out = [];
  while (count-- > 0) {
    const potential = rollPotential(rand, { ...o, level, scoutTier: tier, eyeForTalent: o.eyeForTalent });
    const room = between(rand, focus.room[0], focus.room[1]);
    const rating = Math.min(potential - 3, clamp(potential - room, focus.rating[0], focus.rating[1]));
    const w = Math.max(1, Number(o.width) || 8);
    const centre = potential + Math.round((rand() * 2 - 1) * w * 0.6);
    const rw = [4, 3, 2][tier - 1];
    out.push({
      id: o.nextId(),
      name: o.name(rand),
      nation: o.nation(rand),
      age: rand() < 0.7 ? 15 : 16,
      rating,
      potential,
      estLo: Math.max(rating + 1, centre - w),
      estHi: Math.min(99, centre + w),
      ratingLo: Math.max(40, rating - rw),
      ratingHi: rating + rw,
      status: "report",
    });
  }
  return out;
}

/** close to the potential a success brings less: full gain from 10 points room, half at none */
const roomFactor = (room) => 0.5 + 0.5 * Math.min(1, Math.max(0, Number(room) || 0) / 10);

/** spec bonus helper: returns numeric value for a spec key at current rank */
function specBonus(spec, key) {
  const normalized = spec && Object.prototype.hasOwnProperty.call(ACADEMY_SPECS, spec.id)
    ? { id: spec.id, rank: Number(spec.rank) === 2 ? 2 : 1 }
    : null;
  const values = normalized && ACADEMY_SPECS[normalized.id][key];
  return Array.isArray(values) ? Number(values[normalized.rank - 1]) || 0 : 0;
}

/** development roll with retry chance (Second Chance Programme) */
function developmentRollSucceeds(random, chance, retryChance) {
  if (random() < chance) return true;
  if (retryChance <= 0) return false;
  if (retryChance < 1 && random() >= retryChance) return false;
  return random() < chance;
}

/** weekly chance in the academy: the level's chance, the youth coach adds his share of it (+10 % = × 1.1) */
function academyChance(level, coachBonus) {
  const lv = LEVELS[clamp(Number(level) || 1, 1, MAX_LEVEL) - 1];
  return Math.min(0.9, lv.chance * (1 + (Number(coachBonus) || 0)));
}

/** one success: `gain` scaled by the room left, never past the potential. Changes `p.rating`, returns the gain. */
function step(p, gain) {
  const room = p.potential - p.rating;
  if (room <= 0) return 0;
  const g = Math.min(room, gain * roomFactor(room));
  const before = p.rating;
  p.rating = Math.round((p.rating + g) * 1000) / 1000;
  return p.rating - before; // what was really added (after rounding)
}

/**
 * One week in the academy for one prospect. Changes `p.rating` and returns the gain.
 * @param {{ rating: number, potential: number, age: number }} p
 * @param {number} level 1..10
 * @param {number} coachBonus the youth coach's academy bonus (0.1 = +10 % chance)
 * @param {number} mult growth setting
 * @param {() => number} rand
 * @param {object} spec active specialisation {id, rank} or null
 * @param {number} teachingMultiplier youth coach Teaching attribute multiplier
 */
function growWeek(p, level, coachBonus, mult, rand, spec, teachingMultiplier) {
  const lv = LEVELS[clamp(Number(level) || 1, 1, MAX_LEVEL) - 1];
  if (p.potential - p.rating <= 0) return 0;
  
  // Age-dependent coach growth
  const coachGrowth = youthCoachGrowthForAge(coachBonus, p.age);
  const academyChancePercent = lv.chance * 100 + (specBonus(spec, "chancePercentPoints") || 0);
  const coachChancePercent = coachGrowth ? coachGrowth.chance * 100 * (teachingMultiplier || 1) : 0;
  const totalChance = Math.min(0.95, (academyChancePercent + coachChancePercent) / 100);
  
  const retryChance = specBonus(spec, "retryChance") || 0;
  if (!developmentRollSucceeds(rand, totalChance, retryChance)) return 0;
  
  const amount = (lv.gain * mult) + (coachGrowth ? coachGrowth.amount : 0) + (specBonus(spec, "amountHundredths") || 0) / 100;
  return step(p, amount);
}

/** expected weekly gain in the academy (room = the estimated room to the potential) */
function expectedAcademyWeek(level, coachBonus, mult, room = 10, spec, teachingMultiplier) {
  const lv = LEVELS[clamp(Number(level) || 1, 1, MAX_LEVEL) - 1];
  const coachGrowth = youthCoachGrowthForAge(coachBonus, 16); // assume age 16 for estimate
  const academyChancePercent = lv.chance * 100 + (specBonus(spec, "chancePercentPoints") || 0);
  const coachChancePercent = coachGrowth ? coachGrowth.chance * 100 * (teachingMultiplier || 1) : 0;
  const totalChance = Math.min(0.95, (academyChancePercent + coachChancePercent) / 100);
  const retryChance = specBonus(spec, "retryChance") || 0;
  const effectiveChance = totalChance + (1 - totalChance) * totalChance * retryChance;
  const amount = lv.gain * mult + (coachGrowth ? coachGrowth.amount : 0) + (specBonus(spec, "amountHundredths") || 0) / 100;
  return Math.min(Math.max(0, room), effectiveChance * amount * roomFactor(room));
}

/**
 * One week on loan (training and playing with the host club): a roll by playing time.
 * The host's games add their own rolls (main.js, with the loan manager's chance).
 */
function loanWeek(p, playtime, mult, rand) {
  const pt = PLAYTIME[playtime] || PLAYTIME.rotation;
  if (p.potential - p.rating <= 0 || rand() >= pt.week) return 0;
  return step(p, LOAN_GAIN * mult);
}

/** chance of a development roll for one game of the host club */
function loanGameChance(lmChance, playtime, won) {
  const pt = PLAYTIME[playtime] || PLAYTIME.rotation;
  return (Number(lmChance) || 0) * pt.mult * (won ? 1 : LOAN_LOSS);
}

/**
 * Expected gain of a whole loan (room ignored: the cap is the player's potential).
 * @param {{ weeks: number, games: number, playtime: string, lm: { chance: number, gain: number } | null, mult: number, winRate?: number }} o
 */
function expectedLoan(o) {
  const pt = PLAYTIME[o.playtime] || PLAYTIME.rotation;
  const mult = Number(o.mult) || 1;
  const win = o.winRate == null ? 0.5 : clamp(Number(o.winRate) || 0, 0, 1);
  const weekly = (Number(o.weeks) || 0) * pt.week * LOAN_GAIN * mult;
  const lm = o.lm || { chance: 0, gain: 0 };
  const perGame = (loanGameChance(lm.chance, o.playtime, true) * win + loanGameChance(lm.chance, o.playtime, false) * (1 - win)) * (Number(lm.gain) || 0) * mult;
  return weekly + (Number(o.games) || 0) * perGame;
}

// ------------------------------------------------------------------ places and money

/** places for prospects: the level's base places plus the bought ones */
function placesOf(level, extra) {
  const lv = clamp(Number(level) || 0, 0, MAX_LEVEL);
  return lv ? LEVELS[lv - 1].places + Math.max(0, Number(extra) || 0) : 0;
}

/** price of the next extra place (real money), or null at the limit */
function placePrice(extra) {
  const n = Math.max(0, Number(extra) || 0);
  return n >= PLACE.max ? null : Math.round((PLACE.price * Math.pow(PLACE.grow, n)) / 1000) * 1000;
}

/** what the academy costs a week (real money) */
function upkeepOf(o) {
  const lv = clamp(Number(o.level) || 0, 0, MAX_LEVEL);
  if (!lv) return { facility: 0, places: 0, prospects: 0, total: 0 };
  const facility = LEVELS[lv - 1].upkeep;
  const places = Math.max(0, Number(o.extraPlaces) || 0) * PLACE.upkeep;
  const prospects = Math.max(0, Number(o.enrolled) || 0) * PROSPECT_UPKEEP;
  return { facility, places, prospects, total: facility + places + prospects };
}

// ------------------------------------------------------------------ the season's intake days

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isoOk = (d) => typeof d === "string" && ISO.test(d.slice(0, 10));
function addDaysIso(date, n) {
  const d = new Date(date.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const daysIso = (a, b) => Math.round((Date.parse(b.slice(0, 10) + "T00:00:00Z") - Date.parse(a.slice(0, 10) + "T00:00:00Z")) / 86400000);

/**
 * The intake days of a season: the first four weeks after the start, the others spread over the season,
 * each moved to the day after an event when one ends soon after its slot.
 * @param {{ start: string, end?: string|null, count?: number, eventEnds?: string[] }} o
 * @returns {string[]} ISO dates, ascending
 */
function intakeDates(o) {
  if (!o || !isoOk(o.start)) return [];
  const start = o.start.slice(0, 10);
  const count = intakeCount(o.count == null ? INTAKES.default : o.count);
  let span = isoOk(o.end) ? daysIso(start, o.end) : 0;
  if (!(span >= 120)) span = SEASON_FALLBACK_DAYS;
  const after = (o.eventEnds || []).filter(isoOk).map((e) => addDaysIso(e, 1)).sort();
  const last = addDaysIso(start, span - 7);
  const out = [addDaysIso(start, FIRST_INTAKE_DAYS)];
  for (let i = 1; i < count; i++) {
    const slot = addDaysIso(start, Math.round((span * i) / count));
    const gap = addDaysIso(out[out.length - 1], MIN_INTAKE_GAP);
    const from = slot > gap ? slot : gap;
    const until = addDaysIso(from, Math.round(span / count / 2));
    const date = after.find((e) => e >= from && e <= until) || from;
    if (date > last) break;
    out.push(date);
  }
  return out;
}

/**
 * Where a talent search stands today: the intake day it would report on, and whether scouts can go now.
 * @returns {{ intake: string, days: number, open: boolean, opens: string } | null} null: no intake left this season
 */
function searchPlan(dates, today) {
  for (const d of dates || []) {
    if (!(d > today)) continue;
    const days = daysIso(today, d);
    if (days < MIN_SEARCH_DAYS) continue;
    return { intake: d, days, open: days <= SEARCH_DAYS, opens: addDaysIso(d, -SEARCH_DAYS) };
  }
  return null;
}

// ------------------------------------------------------------------ older saves

/**
 * Save data v1 (levels 1-5, fixed places) -> v2 (levels 1-8, bought places).
 * The level keeps its number (on the new, dearer ladder that is what the money spent buys);
 * the old places are kept as free extra places, so nobody has to leave. Prospects stay as they are.
 */
function migrateV1(d) {
  const out = d && typeof d === "object" ? d : {};
  const OLD_PLACES = [0, 3, 4, 5, 6, 8];
  const level = clamp(Math.floor(Number(out.level) || 0), 0, 5);
  const enrolled = Array.isArray(out.prospects) ? out.prospects.filter((p) => p && p.status === "academy").length : 0;
  const base = level ? LEVELS[level - 1].places : 0;
  out.level = level;
  out.extraPlaces = level ? Math.max(0, Math.max(OLD_PLACES[level], enrolled) - base) : 0;
  if (out.seasonStart === undefined) out.seasonStart = null;
  if (out.seasonOf === undefined) out.seasonOf = null;
  return out;
}

/**
 * Save data v2 (levels 1-8, bought places) -> v3 (levels 1-10, monthly rent fields).
 * The level keeps its number on the new 10-level ladder. Rent fields are initialized:
 * rentMonth = null (first rent charged next month), rentArrears = 0, rentMissedMonths = 0.
 * All existing arrays (searches, prospects, graduates, loans, history, kids) are preserved.
 */
function migrateV2(d) {
  const out = d && typeof d === "object" ? d : {};
  out.level = clamp(Math.floor(Number(out.level) || 0), 0, MAX_LEVEL);
  out.extraPlaces = Math.max(0, Math.floor(Number(out.extraPlaces) || 0));
  if (!/^\d{4}-\d{2}$/.test(String(out.rentMonth || ""))) out.rentMonth = null;
  if (!Number.isFinite(out.rentArrears) || out.rentArrears < 0) out.rentArrears = 0;
  if (!Number.isInteger(out.rentMissedMonths) || out.rentMissedMonths < 0) out.rentMissedMonths = 0;
  for (const k of ["searches", "prospects", "graduates", "loans", "history", "kids"]) {
    if (!Array.isArray(out[k])) out[k] = [];
  }
  return out;
}

/** price of the next level (real money), or null at the top */
function priceOf(level) {
  return level >= 0 && level < MAX_LEVEL ? LEVELS[level].price : null;
}

const growthMult = (setting) => (setting === "slow" ? 0.75 : setting === "fast" ? 1.3 : 1);
const talentShift = (setting) => (setting === "low" ? -3 : setting === "high" ? 3 : 0);
const intakeCount = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(INTAKES.min, Math.min(INTAKES.max, n)) : INTAKES.default;
};

module.exports = {
  L, LEVELS, MAX_LEVEL, INITIAL_COST, UPGRADE_COSTS, CAPACITY_BY_TIER,
  ACADEMY_LEVEL_ONE_WEEKLY_CHANCE_PERCENT, ACADEMY_WEEKLY_CHANCE_PER_TIER_PERCENT, ACADEMY_AMOUNT_HUNDREDTHS_PER_TIER,
  SPEC_UNLOCK_TIER, SPEC_UPGRADE_TIER, SPEC_SWITCH_COST, ACADEMY_SPECS, SPEC_IDS,
  ROSTER_MAX, YOUTH_CONTRACT_WAGES,
  RENT_RATE, RENT_SUSPEND_AFTER_MISSED_MONTHS, MAX_RENT_MONTHS,
  PLACE, PROSPECT_UPKEEP,
  SEARCH_DAYS, MIN_SEARCH_DAYS, SEARCH_FEE,
  FIRST_INTAKE_DAYS, MIN_INTAKE_GAP, SEASON_FALLBACK_DAYS, INTAKES,
  LEAVE_AGE, LOAN_WEEKS, LOAN_GAIN, SQUAD_GAIN, SHARES, HAPPY, MIN_AVAILABLE,
  FOCUS, POTENTIAL, PLAYTIME,
  SCOUT_DURATIONS, SCOUT_SEARCH_COSTS, SCOUT_PROSPECT_COUNTS_BY_DURATION,
  SCOUT_POTENTIAL_QUALITY_ODDS, SCOUT_SPECIALISM_POINTS, SCOUT_SPECIALISM_REGION_LABELS,
  LOAN_DEVELOPMENT_ODDS, SCOUT_RANGE_WIDTHS, SCOUT_RATING_RANGE_WIDTHS,
  YOUTH_COACH_BONUSES, YOUTH_COACH_WEEKLY_GROWTH,
  YOUTH_COACH_AGE_BASE, YOUTH_COACH_AGE_REDUCTION, YOUTH_COACH_AGE_BAND_YEARS, YOUTH_COACH_MINIMUM_AMOUNT_HUNDREDTHS,
  ENGINEER_DISCOUNTS,
  STYLE_IDS, STYLE_NAMES, PLAYSTYLE_PROFILES,
  countryRegions,
  growthMult, talentShift, intakeCount, rng, hash, between, clamp,
  potentialCap, potentialMean, attributeAnchorForTier, rollPotential,
  makeProspects, roomFactor, academyChance, step, growWeek, expectedAcademyWeek,
  loanWeek, loanGameChance, expectedLoan,
  placesOf, placePrice, upkeepOf,
  intakeDates, searchPlan,
  migrateV1, migrateV2,
  priceOf,
  specBonus,
  youthCoachGrowthForAge,
  youthCoachTeachingMultiplier,
  developmentRollSucceeds,
  specOf,
};
