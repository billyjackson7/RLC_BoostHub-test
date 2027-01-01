"use strict";

/**
 * A trial with a club: four tests, two wins are enough. What a trial in the save says, read the same way everywhere (the
 * pages, the rules in main.js, the friend's view), also one from an old version that kept less.
 *
 * With two wins the contract is safe (`passed`). The player takes it, or plays the tests that are left: every further win
 * is a small signing bonus, and a third one can turn the place on the bench into a starting place. Nothing can be lost by
 * playing on: main.js writes down what the club offers at the second win (`terms`) and never goes below it.
 *
 * In the save: d.trial { step, wins, results: [{ goal, met, date }], terms?, … }; d.bonusPaid { clubId: day }.
 */

const { daysBetween } = require("./logic");

const TESTS = 4;
const NEED = 2;
/** weeks of wage for every win beyond the two that were needed: at most two such wins, so at most four weeks */
const BONUS_WEEKS = 2;
/** a club that has paid a signing bonus pays the next one only after a year: signing and leaving again earns nothing */
const BONUS_PAUSE = 365;

/** one entry of `results`: this version's { met }, version 1's "W" and "L", a plain yes or no. null: it does not say */
function won(x) {
  if (typeof x === "boolean") return x;
  if (typeof x === "string") return /^w/i.test(x) ? true : /^l/i.test(x) ? false : null;
  if (x && typeof x === "object") return typeof x.met === "boolean" ? x.met : typeof x.won === "boolean" ? x.won : null;
  return null;
}
const whole = (n) => Math.max(0, Math.floor(Number(n) || 0));

/**
 * Where a trial stands. results: one per test played, true, false, or null when an old save only knows how many were won.
 * @returns {{ step: number, wins: number, left: number, tests: number, need: number, results: (boolean|null)[], passed: boolean, lost: boolean, over: boolean, mustWin: boolean, extra: number }}
 */
function look(tr) {
  const list = Array.isArray(tr?.results) ? tr.results.slice(0, TESTS).map(won) : [];
  const step = Math.min(TESTS, Math.max(whole(tr?.step), list.length));
  const seen = list.filter((x) => x === true).length;
  const wins = Math.min(step, Math.max(seen, whole(tr?.wins)));
  const results = Array.from({ length: step }, (_, i) => list[i] ?? null);
  // what is not written down: clear when all of them or none of them were won, otherwise it stays open
  const open = results.filter((x) => x === null).length, more = wins - seen;
  if (open && (more <= 0 || more >= open)) results.forEach((x, i) => x === null && (results[i] = more > 0));
  const left = TESTS - step, passed = wins >= NEED, lost = !passed && wins + left < NEED;
  return { step, wins, left, tests: TESTS, need: NEED, results, passed, lost, over: lost || left === 0, mustWin: !passed && !lost && NEED - wins === left, extra: Math.max(0, wins - NEED) };
}

/** a trial of an old save gets what the tests need to go on; nothing that is written down changes */
function adopt(tr) {
  const now = look(tr);
  tr.kind ||= "Stand-in & Tryout";
  tr.step = now.step;
  tr.wins = now.wins;
  if (!Array.isArray(tr.results)) tr.results = [];
  // a test without a line of its own gets an empty one: the next result has to land at its own place
  while (tr.results.length < now.step) tr.results.push(typeof now.results[tr.results.length] === "boolean" ? { met: now.results[tr.results.length] } : {});
  return tr;
}

/** may this club pay a signing bonus now? */
const mayPay = (paid, clubId, today) => !paid?.[clubId] || daysBetween(paid[clubId], today) >= BONUS_PAUSE;
/** what one further win is worth, and what was won so far */
const perWin = (wage) => Math.max(0, Math.round(Number(wage) || 0)) * BONUS_WEEKS;
const bonusOf = (tr, wage) => perWin(wage) * Math.min(TESTS - NEED, look(tr).extra);

/**
 * The contract at the end: the better one of what the club said at the second win and what it says now.
 * @param {{ role: string, wage: number, seasons: number, evalOvr: number } | null | undefined} safe
 * @param {{ role: string, wage: number, seasons: number, evalOvr: number }} now
 */
function better(safe, now) {
  if (!safe) return { ...now };
  return {
    role: safe.role === "starter" || now.role === "starter" ? "starter" : "squad",
    wage: Math.max(safe.wage, now.wage), seasons: safe.seasons, evalOvr: Math.max(safe.evalOvr, now.evalOvr),
  };
}

module.exports = { TESTS, NEED, BONUS_WEEKS, BONUS_PAUSE, look, adopt, mayPay, perWin, bonusOf, better };
