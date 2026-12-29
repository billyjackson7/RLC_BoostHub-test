// @ts-check
"use strict";

/**
 * Challenge matches with creators: the formats, the tasks, who invites whom and what a video is worth (no career, no
 * hub: only numbers in and out, so the tests can check them).
 *
 * A task is { k, n }: the number `k` of the match (metricsOf) has to reach n, for "ground" stay at or below it.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/**
 * `set`: the rules in the names of the mutators plugin; `mode`: a mode of Rocket League instead. `tasks`: what the video is
 * about first, the hardest last; a promise of two tasks takes the first two.
 * The time on the ground is counted by our BakkesMod plugin; on the walls does not count as ground being left.
 */
const FORMATS = [
  { id: "lava", size: 1, name: L("Der Boden ist Lava", "The floor is lava"), line: L("Tiefe Schwerkraft und unbegrenzte Sprünge: bleib in der Luft", "Low gravity and unlimited jumps: stay in the air"), set: { gravity: "low", jumps: true }, tasks: [{ k: "ground", n: 50 }, { k: "goals", n: 1 }, { k: "ground", n: 35 }] },
  { id: "speed", size: 1, name: L("Vollgas", "Full speed"), line: L("Unbegrenzter Boost und ein schneller Ball", "Unlimited boost and a fast ball"), set: { boost: "unlimited", ballSpeed: "fast" }, tasks: [{ k: "supersonic", n: 25 }, { k: "goals", n: 2 }, { k: "supersonic", n: 40 }] },
  { id: "giant", size: 2, name: L("Riesenball", "Giant ball"), line: L("Der Ball ist riesig, die Tore sind es nicht", "The ball is gigantic, the goals are not"), set: { ballSize: "gigantic" }, tasks: [{ k: "shots", n: 2 }, { k: "win", n: 1 }, { k: "goals", n: 2 }] },
  { id: "pinball", size: 2, name: L("Flipper", "Pinball"), line: L("Der Ball springt überallhin und wird sehr schnell", "The ball bounces everywhere and gets very fast"), set: { bounce: "superHigh", ballSpeed: "superFast" }, tasks: [{ k: "saves", n: 1 }, { k: "goals", n: 1 }, { k: "saves", n: 3 }] },
  { id: "demo", size: 2, name: L("Demo-Jagd", "Demo hunt"), line: L("Unbegrenzter Boost, und die Zuschauer wollen Demos sehen", "Unlimited boost, and the viewers want to see demos"), set: { boost: "unlimited" }, tasks: [{ k: "demos", n: 2 }, { k: "win", n: 1 }, { k: "demos", n: 5 }] },
  { id: "tiny", size: 1, name: L("Mini-Ball", "Tiny ball"), line: L("Ein kleiner, schneller Ball: hier zählt jeder Schuss", "A small, fast ball: every shot counts"), set: { ballSize: "small", ballSpeed: "fast" }, tasks: [{ k: "goals", n: 1 }, { k: "shots", n: 4 }, { k: "goals", n: 3 }] },
  { id: "rumble", size: 3, name: L("Rumble-Chaos", "Rumble chaos"), line: L("Rumble im 3v3, mit Power-ups", "3v3 Rumble, with power-ups"), mode: "Rumble", set: null, tasks: [{ k: "points", n: 200 }, { k: "win", n: 1 }, { k: "goals", n: 2 }] },
];
const formatOf = (/** @type {any} */ id) => FORMATS.find((f) => f.id === id) || null;

/** @type {Record<string, { de: string, en: string }>} */
const TASKS = {
  goals: L("Schiess {n} Tore", "Score {n} goals"),
  goals1: L("Schiess ein Tor", "Score a goal"),
  saves: L("Halte {n} Schüsse", "Make {n} saves"),
  saves1: L("Halte einen Schuss", "Make a save"),
  shots: L("Schiess {n}-mal aufs Tor", "Take {n} shots on goal"),
  demos: L("Zerstöre {n} Gegner", "Demolish {n} opponents"),
  points: L("Hol {n} Punkte", "Get {n} points"),
  win: L("Gewinn das Match", "Win the match"),
  ground: L("Höchstens {n} % der Zeit am Boden", "At most {n}% of the time on the ground"),
  supersonic: L("{n} % der Zeit mit Überschall", "{n}% of the time at supersonic speed"),
};
const textOf = (/** @type {any} */ x) => TASKS[x.k + (x.n === 1 ? "1" : "")] || TASKS[x.k];

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));

/** how strong a creator plays, by the rank (0 Bronze I ... 21 Supersonic Legend) */
const ratingOf = (/** @type {any} */ c) => Math.round(46 + clamp(Number(c && c.tier) || 15, 0, 21) * 1.85);

/**
 * May this creator invite somebody with this reach? Big channels ask people who are known; whoever fell out with a creator
 * hears nothing from them. @param {any} c @param {number} reach @param {number} rel -100..100
 */
function mayInvite(c, reach, rel) {
  if (!c || c.focus !== "rl" || rel <= -25) return false;
  const most = Math.max(120000, reach * 40) * (1 + clamp(rel, 0, 100) / 50);
  return (Number(c.followers) || 0) <= most;
}
/** how likely among all that may: friends first, then creators of about the own size */
function weightOf(/** @type {any} */ c, /** @type {number} */ reach, /** @type {number} */ rel) {
  const far = Math.abs(Math.log10(Math.max(1000, Number(c.followers) || 0)) - Math.log10(Math.max(1000, reach * 6)));
  return Math.max(0.05, 1.4 - far * 0.5) * (1 + clamp(rel, -20, 60) / 40);
}

/** the big ones want more to show: from a million followers on at least two tasks */
const leastTasks = (/** @type {any} */ c) => ((Number(c.followers) || 0) >= 1e6 ? 2 : 1);
/** what so many promised tasks are worth */
const PROMISE = [0, 0.7, 1, 1.45];
/** a fee is only paid to people who bring viewers of their own (issue 139) */
const PAID_FROM = 100000;

/**
 * What a video brings when everything promised is done.
 * @param {any} c @param {{ reach: number, rel: number, tasks: number, scale: number }} o scale: 10 in the game's own economy
 */
function offerOf(c, o) {
  const size = Number(c.followers) || 0;
  const fans = Math.round(clamp(size * 0.0013, 60, 150 + o.reach * 0.2 + 2500) * PROMISE[o.tasks]);
  const fee = o.reach >= PAID_FROM ? Math.round((clamp(450 * Math.sqrt(size / 100000), 250, 3500) * PROMISE[o.tasks] * (1 + clamp(o.rel, 0, 60) / 200) * o.scale) / 10) * 10 : 0;
  return { fans, fee };
}

/**
 * The numbers of a match for the tasks; null: nobody measured it.
 * @param {{ won: boolean, line: any, report?: any, demos?: number|null }} o line: the player's line in the result, report: bm:match-report
 */
function metricsOf(o) {
  const l = o.line || {};
  const you = o.report && Array.isArray(o.report.players) ? o.report.players.find((/** @type {any} */ p) => p && p.you) : null;
  const heat = o.report && o.report.heat && o.report.heat.samples !== 0 ? o.report.heat : null;
  const best = (/** @type {string} */ k, /** @type {string} */ k2) => Math.max(Number(l[k]) || 0, (you && Number(you[k2])) || 0);
  return {
    win: o.won ? 1 : 0,
    goals: best("goals", "goals"),
    saves: best("saves", "saves"),
    shots: best("shots", "shots"),
    points: best("points", "score"),
    demos: o.demos == null ? null : o.demos,
    ground: heat && Number.isFinite(heat.groundPct) ? heat.groundPct : null,
    supersonic: heat && Number.isFinite(heat.supersonicPct) ? heat.supersonicPct : null,
  };
}
/** done, not done, or null: it could not be measured @returns {boolean|null} */
function check(/** @type {any} */ task, /** @type {any} */ m) {
  const v = m ? m[task.k] : null;
  if (v == null) return null;
  return task.k === "ground" ? v <= task.n : v >= task.n;
}

/** the numbers of a match nobody played: by the difference in strength, the format's own thing with some luck */
function simulate(/** @type {any} */ f, /** @type {number} */ mine, /** @type {number} */ theirs, /** @type {() => number} */ rand) {
  const edge = clamp((mine - theirs) / 25, -0.4, 0.4);
  const n = (/** @type {number} */ mean) => Math.max(0, Math.round(mean * rand() * 2 * (1 + edge)));
  const won = rand() < clamp(0.5 + edge, 0.12, 0.88);
  return { win: won ? 1 : 0, goals: n(f.size === 1 ? 2.2 : 1.3), saves: n(1.7), shots: n(3.2), points: n(330), demos: n(f.id === "demo" ? 3.2 : 0.8), ground: clamp(Math.round((f.id === "lava" ? 45 : 62) - edge * 20 + (rand() - 0.5) * 24), 10, 90), supersonic: clamp(Math.round((f.id === "speed" ? 31 : 14) + edge * 16 + (rand() - 0.5) * 22), 2, 70) };
}

/**
 * What came of it. A task nobody could measure is left out, it is not held against the player.
 * @param {any[]} tasks @param {any} m @param {{ fans: number, fee: number }} offer
 */
function settle(tasks, m, offer) {
  const list = tasks.map((x) => ({ ...x, done: check(x, m), got: m ? m[x.k] : null }));
  const seen = list.filter((x) => x.done !== null);
  const done = seen.filter((x) => x.done).length;
  const share = seen.length ? done / seen.length : 0.5;
  return {
    tasks: list,
    done,
    of: seen.length,
    all: seen.length > 0 && done === seen.length,
    // a video goes online either way: some watch it even when it went wrong
    fans: Math.round(offer.fans * (0.2 + 0.8 * share)),
    fee: Math.round(offer.fee * share),
    rel: share >= 1 ? 9 : share >= 0.5 ? 3 : -5,
    mind: share >= 1 ? 5 : share >= 0.5 ? 1 : -3,
  };
}

module.exports = { FORMATS, TASKS, PAID_FROM, PROMISE, formatOf, textOf, ratingOf, mayInvite, weightOf, leastTasks, offerOf, metricsOf, check, simulate, settle };
