"use strict";

/**
 * Drops: the rules, without the game. Which drop somebody gets for what, what can be in it, how likely that is, and what
 * comes out. What a page shows as odds is the very list the draw uses (odds).
 */

const GRADES = ["uncommon", "rare", "very-rare", "import", "exotic", "black-market"];

/** how likely each grade is in a drop, in tenths of a per cent; a drop never holds less than its own grade */
const CHANCES = {
  uncommon: { uncommon: 600, rare: 260, "very-rare": 100, import: 30, exotic: 8, "black-market": 2 },
  rare: { rare: 620, "very-rare": 260, import: 90, exotic: 25, "black-market": 5 },
  "very-rare": { "very-rare": 650, import: 270, exotic: 70, "black-market": 10 },
  import: { import: 750, exotic: 220, "black-market": 30 },
  exotic: { exotic: 900, "black-market": 100 },
  "black-market": { "black-market": 1000 },
};

const RULES = {
  /** at most so many drops a week: for a weekly goal, for won series, for a tournament's place, out of the shop */
  week: { goal: 1, series: 2, cup: 1, shop: 20 },
  /** the drops the shop has */
  shop: ["uncommon", "rare", "very-rare", "import", "exotic", "black-market"],
  /** a drop costs this much more than its content is worth on average: buying drops is no way to earn money */
  markup: 1.25,
  /** the share of its worth somebody gets for an item they own already */
  twice: 0.3,
  keep: 20,
};

const whole = (v) => Math.max(0, Math.round(Number(v) || 0));

function weekKey(date) {
  const ms = Date.parse(String(date).slice(0, 10) + "T00:00:00Z");
  if (!Number.isFinite(ms)) return "";
  const day = (new Date(ms).getUTCDay() + 6) % 7;
  return new Date(ms - day * 864e5).toISOString().slice(0, 10);
}

/** the pool by grade, sound items only: { uncommon: [...], ... }. One walk through it, it has thousands (odds and price take either) */
function byGrade(pool) {
  if (!Array.isArray(pool)) return pool || {};
  const out = Object.fromEntries(GRADES.map((g) => [g, /** @type {any[]} */ ([])]));
  for (const x of pool) if (x && x.id != null && Object.hasOwn(out, x.grade)) out[x.grade].push(x);
  return out;
}

/**
 * What a drop holds: [{ grade, chance, items }], chance in tenths of a per cent, 1000 together. A grade nobody has an
 * item for is left out and the others share its part. Without any item of its grades a drop holds the best there is.
 */
function odds(grade, pool) {
  const of = byGrade(pool);
  const has = (g) => !!(of[g] && of[g].length);
  let list = Object.entries(CHANCES[grade] || CHANCES.uncommon).filter(([g]) => has(g)).map(([g, w]) => ({ grade: g, w, items: of[g] }));
  if (!list.length) {
    const best = [...GRADES].reverse().find(has);
    if (!best) return [];
    list = [{ grade: best, w: 1, items: of[best] }];
  }
  const sum = list.reduce((n, x) => n + x.w, 0);
  const out = list.map((x) => ({ grade: x.grade, chance: Math.floor((x.w * 1000) / sum), rest: (x.w * 1000) % sum, items: x.items }));
  let left = 1000 - out.reduce((n, x) => n + x.chance, 0);
  for (const x of [...out].sort((a, b) => b.rest - a.rest)) if (left > 0) x.chance++, left--;
  return out.map(({ rest, ...x }) => x);
}

/** the order the draw counts in: the items' own, whatever order the inventory gives them in */
const keyOf = (x) => [x.kind, x.slot || "", String(x.id).padStart(16, "0"), String(x.paint || 0).padStart(2, "0")].join("|");
function inOrder(items) {
  return items.map((x) => ({ x, k: keyOf(x) })).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0)).map((y) => y.x);
}

/** what comes out: rnd gives numbers from 0 to 1 */
function draw(grade, pool, rnd) {
  const list = odds(grade, pool);
  if (!list.length) return null;
  let at = rnd() * 1000;
  const hit = list.find((x) => (at -= x.chance) < 0) || list[list.length - 1];
  return inOrder(hit.items)[Math.min(hit.items.length - 1, Math.floor(rnd() * hit.items.length))];
}

/** what runs past when a drop opens (reel.js): n items, drawn with the drop's own chances. Only a picture, nobody gets them */
function strip(grade, pool, n, rnd) {
  const list = odds(grade, pool);
  if (!list.length) return [];
  return Array.from({ length: n }, () => {
    let at = rnd() * 1000;
    const x = list.find((y) => (at -= y.chance) < 0) || list[list.length - 1];
    return { ...x.items[Math.min(x.items.length - 1, Math.floor(rnd() * x.items.length))], grade: x.grade };
  });
}

/** what a drop costs in the shop. means: what an item of a grade is worth on average, kept between the drops of one shop */
function price(grade, pool, worth, means = new Map()) {
  const meanOf = (x) => {
    if (!means.has(x.grade)) means.set(x.grade, x.items.reduce((m, it) => m + whole(worth(it)), 0) / x.items.length);
    return means.get(x.grade);
  };
  const mean = odds(grade, pool).reduce((n, x) => n + (x.chance / 1000) * meanOf(x), 0);
  if (!(mean > 0)) return 0;
  const p = mean * RULES.markup;
  const step = p >= 10000 ? 500 : p >= 1000 ? 50 : 5;
  return Math.ceil(p / step) * step;
}

const refund = (worth) => (whole(worth) ? Math.max(1, Math.round(whole(worth) * RULES.twice)) : 0);

/** the ranked season's reward level (0 Bronze to 7 Supersonic Legend) */
const forLevel = (level) => (!(level >= 0) ? null : level <= 1 ? "uncommon" : level <= 3 ? "rare" : level <= 5 ? "very-rare" : level === 6 ? "import" : "exotic");

/** a place in a tournament; a small one gives a grade less */
function forPlace(place, small) {
  const g = place === 1 ? 3 : place === 2 ? 2 : place >= 3 && place <= 4 ? 1 : -1;
  return g < 0 ? null : GRADES[Math.max(0, g - (small ? 1 : 0))];
}

/** a series through the user's eyes: { over, won, real }; real: at least half of it was played in Rocket League */
function series(f, team) {
  const games = (Array.isArray(f && f.games) ? f.games : []).filter(Boolean);
  const mine = Number(f.homeId === team ? f.homeWins : f.awayWins) || 0;
  const theirs = Number(f.homeId === team ? f.awayWins : f.homeWins) || 0;
  const need = Math.floor((Number(f.bestOf) || 1) / 2) + 1;
  return { over: !!f.played || Math.max(mine, theirs) >= need, won: mine > theirs, real: games.length > 0 && games.filter((g) => !g.simulated).length * 2 >= games.length };
}

/** seed: what makes this career's drops its own, set with the first one */
const empty = () => ({ n: 0, seed: "", waiting: [], log: [], week: { key: "" }, open: [], cups: {}, ranked: 0 });

/** counts one for this week; false when the week has had its share */
function takeWeek(d, date, what) {
  const key = weekKey(date);
  if (!d.week || d.week.key !== key) d.week = { key };
  const n = d.week[what] || 0;
  if (n >= RULES.week[what]) return false;
  d.week[what] = n + 1;
  return true;
}
const weekLeft = (d, date, what) => RULES.week[what] - ((d.week && d.week.key === weekKey(date) && d.week[what]) || 0);

function give(d, grade, from, date) {
  const x = { id: ++d.n, grade, from, date };
  d.waiting.push(x);
  return x;
}

module.exports = { GRADES, CHANCES, RULES, weekKey, byGrade, odds, draw, strip, price, refund, forLevel, forPlace, series, empty, takeWeek, weekLeft, give };
