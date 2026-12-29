// @ts-check
"use strict";

/**
 * Mutators for fun matches: what there is to choose, and how each choice is called in Rocket League.
 *
 * A match alone goes through RLBot, which takes a MutatorSettings (`flat`: its field, `value`: the enum's name). A match
 * with friends is opened by our BakkesMod plugin with game tags in the address (`tag`); the names are the ones RLBot's own
 * server puts there. The length has no tag: career-settings plays it (fx.rlcMinutes), in both kinds.
 *
 * A set is a plain object with only what differs from a normal match: { boost: "unlimited", gravity: "low", jumps: true }.
 * An empty set is a normal match.
 *
 * What the bots can do with them was measured in RocketSim on 2026-12-27 (three Nextos against three beginners who only
 * chase the ball, and against each other; the size of each change was assumed, Rocket League's own numbers are not known):
 * normally 4.7 goals a minute, unlimited boost, unlimited jumps, high gravity and any ball speed about the same, strong
 * bounces, a small ball, low gravity and 10x boost strength a third fewer, a gigantic ball half. They never stopped playing.
 * Not offered: reverse gravity (no bot ever touched the ball) and an unlimited clock (no end, no result).
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** @typedef {{ value: any, name: { de: string, en: string }, enum?: string, tag?: string }} Option */
/** @type {{ key: string, flat?: string, options: Option[] }[]} */
const RULES = [
  { key: "boost", flat: "boost_amount", options: [{ value: "unlimited", name: L("Unbegrenzter Boost", "Unlimited boost"), enum: "UnlimitedBoost", tag: "UnlimitedBooster" }] },
  {
    key: "boostPower",
    flat: "boost_strength",
    // (1.5x: its tag has a "_" in it, which our BakkesMod plugin refuses in an address)
    options: [
      { value: "2", name: L("Boost-Stärke 2×", "Boost strength 2×"), enum: "Two", tag: "BoostMultiplier2x" },
      { value: "5", name: L("Boost-Stärke 5×", "Boost strength 5×"), enum: "Five", tag: "BoostMultiplier5x" },
      { value: "10", name: L("Boost-Stärke 10×", "Boost strength 10×"), enum: "Ten", tag: "BoostMultiplier10x" },
    ],
  },
  {
    key: "gravity",
    flat: "gravity",
    options: [
      { value: "low", name: L("Tiefe Schwerkraft", "Low gravity"), enum: "Low", tag: "LowGravity" },
      { value: "high", name: L("Hohe Schwerkraft", "High gravity"), enum: "High", tag: "HighGravity" },
      { value: "superHigh", name: L("Sehr hohe Schwerkraft", "Super high gravity"), enum: "SuperHigh", tag: "SuperGravity" },
    ],
  },
  {
    key: "ballSpeed",
    flat: "ball_max_speed",
    options: [
      { value: "slow", name: L("Langsamer Ball", "Slow ball"), enum: "Slow", tag: "SlowBall" },
      { value: "fast", name: L("Schneller Ball", "Fast ball"), enum: "Fast", tag: "FastBall" },
      { value: "superFast", name: L("Sehr schneller Ball", "Super fast ball"), enum: "SuperFast", tag: "SuperFastBall" },
    ],
  },
  {
    key: "ballSize",
    flat: "ball_size",
    options: [
      { value: "small", name: L("Kleiner Ball", "Small ball"), enum: "Small", tag: "SmallBall" },
      { value: "large", name: L("Grosser Ball", "Large ball"), enum: "Large", tag: "BigBall" },
      { value: "gigantic", name: L("Riesiger Ball", "Gigantic ball"), enum: "Gigantic", tag: "GiantBall" },
    ],
  },
  {
    key: "bounce",
    flat: "ball_bounciness",
    options: [
      { value: "low", name: L("Ball springt wenig", "Low bounce"), enum: "Low", tag: "LowBounciness" },
      { value: "high", name: L("Ball springt stark", "High bounce"), enum: "High", tag: "HighBounciness" },
      { value: "superHigh", name: L("Ball springt sehr stark", "Super high bounce"), enum: "SuperHigh", tag: "SuperBounciness" },
    ],
  },
  {
    key: "goals",
    flat: "max_score",
    options: [
      { value: "1", name: L("Bis 1 Tor", "First to 1 goal"), enum: "OneGoal", tag: "Max1" },
      { value: "3", name: L("Bis 3 Tore", "First to 3 goals"), enum: "ThreeGoals", tag: "Max3" },
      { value: "5", name: L("Bis 5 Tore", "First to 5 goals"), enum: "FiveGoals", tag: "Max5" },
      { value: "7", name: L("Bis 7 Tore", "First to 7 goals"), enum: "SevenGoals", tag: "Max7" },
    ],
  },
  { key: "jumps", flat: "jump", options: [{ value: true, name: L("Unbegrenzte Sprünge", "Unlimited jumps"), enum: "Unlimited", tag: "UnlimitedJumps" }] },
  {
    key: "minutes",
    options: [
      { value: "1", name: L("1 Minute", "1 minute") },
      ...[2, 3, 10, 20].map((n) => ({ value: String(n), name: { de: `${n} Minuten`, en: `${n} minutes` } })),
    ],
  },
];

/** @param {any} set the set with only what we know and what is not normal; null when nothing is left */
function clean(set) {
  /** @type {Record<string, any>} */
  const out = {};
  if (set && typeof set === "object") for (const r of RULES) if (r.options.some((o) => o.value === set[r.key])) out[r.key] = set[r.key];
  return Object.keys(out).length ? out : null;
}

/** the chosen options of a set, in the order of RULES */
function optionsOf(/** @type {any} */ set) {
  const c = clean(set);
  if (!c) return [];
  return RULES.filter((r) => r.key in c).map((r) => ({ rule: r, option: /** @type {Option} */ (r.options.find((o) => o.value === c[r.key])) }));
}

/** the names, for a screen: [{ de, en }] */
const namesOf = (/** @type {any} */ set) => optionsOf(set).map((x) => x.option.name);
/** Rocket League's game tags for a lobby with friends, "" without any (the length goes another way) */
const tagsOf = (/** @type {any} */ set) => optionsOf(set).map((x) => x.option.tag).filter(Boolean).join(",");
/** RLBot's MutatorSettings for a match alone: { field: "EnumName" } */
const flatOf = (/** @type {any} */ set) => Object.fromEntries(optionsOf(set).filter((x) => x.rule.flat).map((x) => [x.rule.flat, x.option.enum]));
/** the minutes a set asks for, 0: as always */
const minutesOf = (/** @type {any} */ set) => Number((clean(set) || {}).minutes) || 0;

/**
 * Which kind of fun match a fixture is, or null: everything else is played by the normal rules, whatever is chosen.
 * A list of what may, never of what may not: a new kind of match is a serious one until somebody writes it here.
 * @param {any} state @param {any} fx
 * @returns {"kickoff"|"show"|"cup"|"challenge"|null}
 */
function kindOf(state, fx) {
  if (!state || !fx || typeof fx !== "object") return null;
  if (fx.rlcRanked || fx.rlcSixMans || fx.rlcTrial || fx.rlcRoadCup || fx.duelId != null || fx.wcId != null || fx.eventId != null) return null;
  // a creator's challenge brings the rules of its video along (creator-challenges)
  if (fx.rlcChallenge) return clean(fx.rlcChallenge.set) ? "challenge" : null;
  if (fx.rlcShow) return "show";
  const ev = fx.rlcEvent;
  if (ev && typeof ev === "object") return ev.owner === "tournaments" && !ev.official && clean(ev.mutators) ? "cup" : null;
  // (a Kick Off match with a length of its own is the bot presets' quick test: it shows a bot as it is)
  if (state.kickoff && fx.kickoff) return fx.rlcMinutes && !fx.rlcMutators ? null : "kickoff";
  return null;
}

/** the rules a fixture is or was played by, null for a normal match */
function setOf(/** @type {any} */ fx) {
  return fx ? clean(fx.rlcMutators) || clean(fx.rlcEvent && fx.rlcEvent.mutators) : null;
}

module.exports = { RULES, clean, namesOf, tagsOf, flatOf, minutesOf, kindOf, setOf };
// the window loads this file too (plugin.json, renderer)
// @ts-ignore
if (typeof ctx === "object" && ctx) ctx.mutatorRules = module.exports;
