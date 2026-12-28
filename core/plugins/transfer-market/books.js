// @ts-check
"use strict";

/**
 * The other clubs' money, once a year as the new season's budgets are set. In the base game a club only ever takes in
 * (an allocation, sponsors, all of its prize money) and fees go from one club to the next, so everybody gets richer and
 * nobody has a reason to spend. Here, for every club but the user's:
 *
 *   1. the players' share: what came in over the season without transfer fees is shared with the squad (SHARE)
 *   2. what lies above a comfortable balance (about one and a half times what a club of its size begins with) is put to
 *      use, a part of it every summer: better wages for the starters, a building, more room for wages
 *
 * A club with a small balance pays its share and is left alone. Nobody ends a season below zero (`cover`): the base game
 * takes wages above the wage budget from the balance every month, however little is there.
 *
 * data: { book: { teamId: [balance as the season began, transfer fees since] }, built: { teamId: 1..3 } }
 */

const { num, clamp, isClub } = require("./market");

const SHARE = 0.6;
const COMFORT = 1.5;
/** the part of the surplus used in a summer: an old career's millions go over years, not at once */
const USE = 0.3;
const RAISE = 0.2;
const BUILD_MAX = 3;
const FLOOR = 40000;

const comfort = (/** @type {any} */ state, /** @type {any} */ g, /** @type {any} */ t, /** @type {number} */ strength) => Math.max(FLOOR * g.scale(state), COMFORT * num(g.size(state, t, strength)));

/** a transfer fee: not income to share, not a cost of the season */
function fee(/** @type {any} */ data, /** @type {any} */ from, /** @type {any} */ to, /** @type {number} */ sum) {
  if (!data.book || !sum) return;
  if (from && data.book[from.id]) data.book[from.id][1] += sum;
  if (to && data.book[to.id]) data.book[to.id][1] -= sum;
}

/** a club that did well keeps its people: contracts that end next summer are made longer, for a signing bonus */
function extend(/** @type {import("./market").World} */ w, /** @type {any} */ g, /** @type {Map<number, string>} */ how) {
  let n = 0;
  for (const t of w.clubs) {
    if (t.id === w.state.userTeamId || how.get(t.id) !== "good" || !g.manages(w.state, t)) continue;
    for (const p of w.info(t).line) {
      if (p.isUser || p.rlcCoop != null || p.wantsOut || p.legend || num(p.contractSeasons) !== 1) continue;
      const bonus = Math.round(num(p.wage) * 6);
      if (bonus > num(t.budget) * 0.25) continue;
      t.budget = Math.round(num(t.budget) - bonus);
      p.contractSeasons = 3;
      n++;
    }
  }
  return n;
}

/** the new season's budgets are set: share, use, note down. Returns what was built: [{ team, level }] */
function summer(/** @type {import("./market").World} */ w, /** @type {any} */ data, /** @type {any} */ g) {
  const s = w.state;
  const was = data.book || {};
  /** @type {any} */ const book = {};
  const built = [];
  data.built = data.built || {};
  for (const t of w.clubs) {
    if (t.id === s.userTeamId || !g.manages(s, t)) continue;
    const old = was[t.id];
    if (old) t.budget = Math.round(num(t.budget) - Math.max(0, num(t.budget) - old[0] - old[1]) * SHARE);
    const enough = comfort(s, g, t, w.info(t).strength);
    let pot = Math.max(0, num(t.budget) - enough) * USE;
    if (pot > 0) {
      const rich = clamp((num(t.budget) - enough) / enough, 0, 1);
      // better wages for the starters: paid for a year, as the game's own way from the balance to the wages
      for (const p of w.info(t).line) {
        if (p.isUser || p.rlcCoop != null) continue;
        const more = g.roundWage(s, g.wage(s, p) * (1 + RAISE * rich)) - num(p.wage);
        if (more <= 0 || more * 52 > pot) continue;
        p.wage = num(p.wage) + more;
        t.wageBudget = num(t.wageBudget) + more;
        t.budget = Math.round(num(t.budget) - more * 52);
        pot -= more * 52;
      }
      const level = num(data.built[t.id]);
      const cost = Math.round((enough / COMFORT) * 0.35 * (level + 1));
      if (level < BUILD_MAX && pot >= cost) {
        t.budget = Math.round(num(t.budget) - cost);
        pot -= cost;
        data.built[t.id] = level + 1;
        t.followers = Math.round(num(t.followers) * 1.06);
        built.push({ team: t, level: level + 1 });
      }
      // the rest makes room for wages, so there is something to offer in the next window
      const room = g.roundWage(s, pot / 52);
      if (room > 0) {
        t.wageBudget = num(t.wageBudget) + room;
        t.budget = Math.round(num(t.budget) - room * 52);
      }
    }
    book[t.id] = [Math.round(num(t.budget)), 0];
  }
  data.book = book;
  return built;
}

/** the month's wages took more than a club had: its owner pays them until the season is over */
function cover(/** @type {any} */ state, /** @type {any} */ g) {
  let n = 0;
  for (const t of state.teams || []) {
    if (!isClub(t) || t.id === state.userTeamId || !(num(t.budget) < 0) || !g.manages(state, t)) continue;
    t.wageBudget = Math.max(num(t.wageBudget), num(g.wages(state, t)));
    t.budget = 0;
    n++;
  }
  return n;
}

module.exports = { summer, cover, extend, fee, comfort, SHARE, COMFORT, USE };
