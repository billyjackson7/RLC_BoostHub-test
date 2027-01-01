"use strict";

/**
 * The esports shop (pure, slipz): every season each club puts a home and an away decal on sale, and the world buys them. How
 * many depends on its fans, how it plays, a LAN title and what its players show in their clips. Real-looking numbers come
 * out of that: a big club sells a hundred thousand in a season, a newcomer a few hundred.
 */
const num = (/** @type {any} */ x) => Number(x) || 0;
const MILES = [1000, 10000, 50000, 100000, 250000, 500000];
/** what one sale brings, in dollars of the real economy: the club, and each player of the squad */
const SHARE = { club: 0.3, player: 0.04 };

/**
 * What a club sells in a week. o: { fans, form: series won of the last ten 0..1, title: weeks since a LAN title (or null), star: followers of its
 * best known player, clips: 0..1, week: of the season from 0, own: the user drew it, dice 0..1 }
 */
function week(o) {
  const crowd = Math.pow(Math.max(200, num(o.fans) + num(o.star) * 0.35), 0.62);
  const launch = o.week === 0 ? 3.2 : o.week === 1 ? 2 : o.week < 5 ? 1.25 : 1;
  const title = o.title == null || o.title > 5 ? 1 : 3.4 - 0.48 * o.title;
  const form = 0.55 + 0.9 * Math.max(0, Math.min(1, num(o.form)));
  return Math.round(crowd * form * launch * title * (1 + 0.35 * Math.max(0, Math.min(1, num(o.clips)))) * (o.own ? 1.15 : 1) * (0.85 + 0.3 * num(o.dice)));
}
/** home sells more, unless the away one is the prettier one this season (the same all season) */
const split = (/** @type {number} */ n, /** @type {number} */ dice) => ((h) => [h, n - h])(Math.round(n * (0.44 + 0.3 * dice)));
/** @param {Record<string, number[]>} sold club -> [home, away] @returns {{ id: number, kind: 0|1, n: number }[]} the best selling decals */
const top = (sold, n = 10) =>
  Object.entries(sold)
    .flatMap(([id, x]) => /** @type {(0|1)[]} */ ([0, 1]).map((kind) => ({ id: Number(id), kind, n: num(x[kind]) })))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, n);
/** the milestone that was just passed, 0 for none */
const mile = (/** @type {number} */ before, /** @type {number} */ now) => MILES.filter((m) => before < m && now >= m).pop() || 0;
/** how many of the strangers in ranked drive with the user's decal: 0 to 12 % */
const seen = (/** @type {number} */ sold) => (sold < 5000 ? 0 : Math.min(0.12, 0.02 + Math.log10(sold / 5000) * 0.05));

module.exports = { MILES, SHARE, week, split, top, mile, seen };
