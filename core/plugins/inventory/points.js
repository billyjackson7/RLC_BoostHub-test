"use strict";

/**
 * BoostPoints (BP) and the market, pure rules. The payout table for ranked tournaments and the one-way exchange are slipz'.
 *
 *  - Everything in the shop costs BP, and an item costs the same BP in every career. What differs is what a career earns, so
 *    only the exchange differs: 100 BP for a dollar of the real economy.
 *  - Money becomes BP, never the other way round. BP do not expire.
 *  - The market: every item's price moves slowly up and down, its own way in every career. Other players offer items there,
 *    and the player sells what he does not drive. Whoever sells much of one grade pushes its price down for a while.
 */

const M = require("./model");

/** what an item is worth in BP for each dollar of its price in model.js */
const WORTH = 10;
/** BP for a dollar of the real economy: ten times cheaper than an item's worth (owner, 2026-12-31: they were too dear) */
const RATE = 100;
const PACKS = [1000, 5000, 25000, 100000];
/** a club's budget is not one player's wage (as its prices were before) */
const MANAGER = 5;
const MIN_BUY = 100;
const MAX = 99999999;

const whole = (n) => Math.max(0, Math.floor(Number(n) || 0));
/** a price in BP on a round number */
const round = (n) => {
  const step = n >= 100000 ? 1000 : n >= 10000 ? 500 : n >= 1000 ? 50 : 10;
  return Math.max(10, Math.round(n / step) * step);
};
/** what an item is worth in BP, the same in every career */
const worthOf = (slot, grade) => round(M.priceOf(slot, grade) * WORTH);
/** what so many BP cost in the money of a career @param {number} bp @param {{ scale?: number, manager?: boolean }} [eco] */
const costOf = (bp, eco = {}) => Math.ceil((whole(bp) / RATE) * (eco.scale || 1) * (eco.manager ? MANAGER : 1));
/** how many BP a purse can buy, in hundreds */
const canBuy = (money, eco = {}) => Math.floor((Math.max(0, Number(money) || 0) * RATE) / ((eco.scale || 1) * (eco.manager ? MANAGER : 1)) / 100) * 100;

// ------------------------------------------------------------------ the market

const DAY = 86400000;
const WAVE = 28; // days from one turning point to the next
const LOW = 0.8, HIGH = 1.3;
/** what everybody wants right now costs more */
const WANTED = 0.2;
/** the seller gets this much of the price: the rest is the market's */
const SHARE = 0.75;
/** what was bought has to stay so many days before it can be sold */
const HOLD = 7;
/** one sale pushes a grade's price down by this, a day gives a part of it back */
const PUSH = 0.04, BACK = 0.01, PUSH_MAX = 0.3;
const OFFERS = [["black-market", "exotic"], ["exotic"], ["exotic", "import"], ["import"], ["import", "very-rare"], ["very-rare", "rare"]];

const dayNo = (date) => Math.floor(Date.parse(`${String(date).slice(0, 10)}T00:00:00Z`) / DAY);
const weekOf = (date) => Math.floor((dayNo(date) + 3) / 7); // Monday to Sunday

/** an item's price on a day as a part of its worth, LOW to HIGH: a slow wave of its own */
function trend(seed, id, day) {
  if (!Number.isFinite(day)) return 1;
  const at = (day + Math.floor(M.chance(`${seed}:mk:${id}`) * WAVE)) / WAVE;
  const n = Math.floor(at), k = at - n, ease = k * k * (3 - 2 * k);
  const a = M.chance(`${seed}:mk:${id}:${n}`), b = M.chance(`${seed}:mk:${id}:${n + 1}`);
  return LOW + (HIGH - LOW) * (a + (b - a) * ease);
}
/** how much a grade is pushed down now. pressed: { grade: { p, day } } */
const pressure = (pressed, grade, day) => {
  const x = pressed && pressed[grade];
  return x ? Math.max(0, Math.min(PUSH_MAX, Number(x.p) || 0) - BACK * Math.max(0, day - x.day)) : 0;
};
const press = (pressed, grade, day) => ({ ...(pressed || {}), [grade]: { p: Math.min(PUSH_MAX, pressure(pressed, grade, day) + PUSH), day } });

/**
 * What an item costs on the market today and which way it goes.
 * @param {{ slot: string, id: number, grade: string }} x @param {{ seed: string, date: string, wanted?: boolean, pressed?: any }} o
 * @returns {{ price: number, sell: number, way: -1|0|1 }} way: against a week ago
 */
function quote(x, o) {
  const day = dayNo(o.date);
  const now = trend(o.seed, x.id, day), was = trend(o.seed, x.id, day - 7);
  const factor = (now + (o.wanted ? WANTED : 0)) * (1 - pressure(o.pressed, x.grade, day));
  const worth = worthOf(x.slot, x.grade);
  return { price: round(worth * factor), sell: round(worth * factor * SHARE), way: now > was + 0.02 ? 1 : now < was - 0.02 ? -1 : 0 };
}
/** may it be sold already? the days that are left (0: yes) */
const heldFor = (item, date) => (["shop", "market"].includes(item.from) ? Math.max(0, HOLD - Math.max(0, dayNo(date) - dayNo(item.date || date))) : 0);

/** what others offer this week: [{ ...item, price, way, seller }] @param {any} shelf @param {string[]} sellers */
function offersOn(shelf, o, sellers) {
  const week = weekOf(o.date);
  if (!Number.isFinite(week)) return [];
  const monday = new Date((week * 7 - 3) * DAY).toISOString().slice(0, 10);
  const days = 7 - (dayNo(o.date) - dayNo(monday));
  return M.row(shelf, OFFERS, `${o.seed}:m${week}`, new Set(), M.SEEN).map((x, i) => {
    // (the seller's price stands for the week: what he thinks it is worth on the Monday, a little more or less)
    const q = quote(x, { ...o, date: monday, pressed: null, wanted: false });
    const dice = M.chance(`${o.seed}:ask:${week}:${x.id}`);
    return { ...x, price: round(q.price * (0.95 + 0.15 * dice)), way: quote(x, o).way, days, seller: sellers.length ? sellers[Math.floor(M.chance(`${o.seed}:who:${week}:${i}`) * sellers.length)] : "" };
  });
}

// ------------------------------------------------------------------ ranked tournaments pay BP (slipz' table, as Rocket League's credits)

/** [base, bonus] by rank family: lost in round 1, top 16, top 8, top 4, the final, won */
const TOURNEY = {
  bronze: [[0, 200], [200, 600], [300, 900], [350, 1000], [450, 1100], [550, 1300]],
  silver: [[0, 350], [350, 1200], [500, 1350], [650, 1900], [700, 2200], [800, 2500]],
  gold: [[0, 700], [700, 2500], [800, 3000], [900, 3500], [1100, 4250], [1200, 4500]],
  platinum: [[0, 1000], [1000, 4500], [1200, 5000], [1400, 6500], [1600, 7500], [2000, 8000]],
  diamond: [[0, 1500], [1600, 8000], [2000, 9000], [2500, 10000], [2600, 11000], [3000, 12000]],
  champion: [[0, 3000], [2600, 12000], [3200, 15000], [4000, 18000], [4800, 20000], [5000, 21000]],
  gc: [[0, 5000], [4500, 21000], [5000, 25000], [7000, 27000], [9000, 31000], [10000, 35000]],
  ssl: [[0, 7500], [7000, 30000], [8000, 35000], [11000, 39000], [15000, 45000], [26000, 50000]],
};
const PLACES = ["TOP 32", "TOP 16", "TOP 8", "TOP 4", "FINALS", "CHAMPION"];
const BEST = 3; // so many tournaments a week pay their bonus

/**
 * What a tournament pays, and the week's bonuses after it. The three best of a week pay their bonus; a better fourth one
 * pays the difference to the worst of them.
 * @param {string} family @param {string} finish @param {{ week: number, bonus: number[] }|null} had @param {number} week
 */
function payout(family, finish, had, week) {
  const row = (TOURNEY[family] || TOURNEY.bronze)[Math.max(0, PLACES.indexOf(String(finish || "").toUpperCase()))];
  const [base, bonus] = row;
  const list = had && had.week === week && Array.isArray(had.bonus) ? [...had.bonus] : [];
  let extra = 0;
  if (list.length < BEST) (extra = bonus), list.push(bonus);
  else {
    const low = Math.min(...list);
    if (bonus > low) (extra = bonus - low), (list[list.indexOf(low)] = bonus);
  }
  return { base, bonus: extra, total: base + extra, slots: { week, bonus: list.sort((a, b) => b - a) } };
}

module.exports = { WORTH, RATE, PACKS, MIN_BUY, MAX, SHARE, HOLD, TOURNEY, PLACES, LOW, HIGH, round, worthOf, costOf, canBuy, dayNo, weekOf, trend, pressure, press, quote, heldFor, offersOn, payout };
