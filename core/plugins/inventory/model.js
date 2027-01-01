"use strict";

/**
 * Item shop & inventory: grades, prices, the start set and what the shop offers on a day. No game access here, so it
 * can be tested on its own.
 *
 * An item of Rocket League is { slot, id }: slot is the garage's (car-presets), "accent" shares the finishes. Its paint
 * is free: who owns the wheels has them in every colour.
 */

const GRADES = ["uncommon", "rare", "very-rare", "import", "exotic", "black-market"];

/** dollars of the real economy in a player career; see README.md for what that is in weeks of wage */
const PRICE = { uncommon: 50, rare: 150, "very-rare": 400, import: 1200, exotic: 4000, "black-market": 15000 };
/** what one sees most on the car costs more, what one hardly sees less */
const SLOT_PRICE = { body: 1.5, goal: 1.25, finish: 0.8, antenna: 0.6, topper: 0.6, engine: 0.6, anthem: 0.6 };
/** the prospect economy pays a player about ten times the real one (lifestyle/model.js SCALE), a club's staff about thirty (staff/main.js) */
const PROSPECT = { player: 10, club: 30 };
/** a club's budget is not one player's wage */
const MANAGER = 5;

const SLOTS = ["body", "decal", "wheels", "boost", "antenna", "topper", "finish", "engine", "trail", "goal", "anthem"];
const slotOf = (slot) => (slot === "accent" ? "finish" : String(slot || ""));

/** what everybody has from the first day */
const START = {
  body: [23, 4284, 403],
  decal: [302, 303, 306, 4286, 4291, 4292, 504, 508, 510],
  wheels: [376, 368, 380, 381, 382, 360],
  boost: [63, 64, 65, 66, 67, 1319, 33, 36],
  finish: [270, 273, 274, 277],
  trail: [1948],
  goal: [1903],
};
const STARTERS = new Set(Object.values(START).flat());

/** the cars most people drive: decals are made for one car, and most of the shop's should fit one of these */
const POPULAR = [23, 4284, 403];

/** a stable number from 0 up to 1 for a text */
function chance(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Rocket League's own quality number -> our grade; without its list a grade that stays the same for the item */
function gradeOf(item) {
  const q = item.quality;
  if (q >= 1 && q <= 6) return GRADES[q - 1];
  if (q === 0) return "uncommon";
  if (q === 7) return "import"; // premium
  if (q === 8) return ["body", "goal"].includes(item.slot) ? "import" : ["wheels", "boost", "decal"].includes(item.slot) ? "very-rare" : "rare"; // limited
  if (q === 9) return ["wheels", "boost", "goal"].includes(item.slot) ? "black-market" : "import"; // legacy
  const n = chance(`grade:${item.slot}:${item.id}`);
  return n < 0.3 ? "uncommon" : n < 0.55 ? "rare" : n < 0.78 ? "very-rare" : n < 0.92 ? "import" : n < 0.985 ? "exotic" : "black-market";
}

/** @param {string} slot @param {string} grade @param {{ scale?: number, manager?: boolean }} [o] scale: what a dollar of the real economy is */
function priceOf(slot, grade, o = {}) {
  const n = (PRICE[grade] || PRICE.uncommon) * (SLOT_PRICE[slot] || 1) * (o.scale || 1) * (o.manager ? MANAGER : 1);
  const step = n >= 1000 ? 100 : 10;
  return Math.max(10, Math.round(n / step) * step);
}

/** stand-ins of Rocket League's list that are no items ("random item", drops, test entries), by package or else by name */
const NO_ASSET = /generic_?mystery|blackmarkettest/i;
const NO_NAME = /^(zufälliger|random) .*(gegenstand|item)$|[- ]drop$|^geheimnis gegenstand$|^mystery (item|universal decal)$/i;
const sellable = (x) => !!(x && x.id > 0 && SLOTS.includes(x.slot) && x.name && !(x.asset ? NO_ASSET.test(x.asset) : NO_NAME.test(x.name)) && !STARTERS.has(x.id));

/** the catalogue as { kind, slot, id, name, grade, bodies }, without the start set and what is no item */
const poolOf = (list) => list.filter(sellable).map((x) => ({ kind: "game", slot: x.slot, id: x.id, name: x.name, grade: gradeOf(x), bodies: x.bodies || [] }));

// ------------------------------------------------------------------ the shop

const DAY = 86400000;
const WEEK_DAYS = 7;
const LIMITED_DAYS = 14;
const dayNo = (date) => Math.floor(Date.parse(`${date}T00:00:00Z`) / DAY);
const dateOf = (n) => new Date(n * DAY).toISOString().slice(0, 10);

/** five of the best for two weeks, and only one of them can be bought: cheaper than anywhere else */
const LIMITED = [["black-market"], ["black-market"], ["black-market", "exotic"], ["exotic"], ["exotic"]];
const LIMITED_PRICE = 0.7;
/** what is worth a big card: seen on the car or at a goal */
const SHOWY = ["body", "decal", "wheels", "boost", "goal"];
/** what can be seen at all: no sounds on the week's shelf */
const SEEN = [...SHOWY, "trail", "topper", "finish", "antenna"];
const WEEKLY = [["black-market"], ["exotic"], ["exotic", "black-market"], ["import"], ["exotic", "import"], ["import"], ["import", "very-rare"], ["very-rare"]];
const DAILY = [["very-rare", "import"], ["rare"], ["very-rare"], ["uncommon", "rare"], ["import", "very-rare"], ["rare", "uncommon"], ["very-rare", "rare"], ["uncommon"]];
/** another daily shelf on the same day, for money: each time twice as much, up to a point */
const REFRESH = [100, 200, 400, 800];
/** @param {number} n how often today already @param {{ scale?: number, manager?: boolean }} [o] */
const refreshPrice = (n, o = {}) => REFRESH[Math.min(REFRESH.length - 1, Math.max(0, n))] * (o.scale || 1) * (o.manager ? MANAGER : 1);
const WEIGHT = { body: 3, decal: 4, wheels: 4, goal: 2.5, boost: 3, trail: 1.5, topper: 1.5, antenna: 1, finish: 1, engine: 0.5, anthem: 0.5 };

/** the pool by grade and slot, once per pool */
function shelves(pool) {
  /** @type {Record<string, Record<string, any[]>>} */
  const out = {};
  for (const x of pool) {
    if (x.slot === "decal" && x.bodies.length && !x.bodies.some((b) => POPULAR.includes(b)) && chance(`body:${x.id}`) > 0.15) continue;
    const g = (out[x.grade] = out[x.grade] || {});
    (g[x.slot] = g[x.slot] || []).push(x);
  }
  return out;
}

/** one row of offers (only: these slots, per: so many of one slot at most). An item is the one with the lowest number for its place, so a longer catalogue changes little */
function row(shelf, wishes, key, taken, only = null, per = 2) {
  const out = [];
  const used = {};
  wishes.forEach((grades, i) => {
    const k = `${key}:${i}`;
    const grade = grades[Math.floor(chance(`${k}:grade`) * grades.length)];
    for (const g of [grade, ...grades, ...GRADES]) {
      const slots = Object.keys(shelf[g] || {}).filter((s) => (used[s] || 0) < per && (!only || only.includes(s))).sort();
      let left = chance(`${k}:slot`) * slots.reduce((a, s) => a + WEIGHT[s], 0);
      const slot = slots.find((s) => (left -= WEIGHT[s]) < 0) || slots[0];
      let best = null;
      let low = 2;
      for (const x of (slot && shelf[g][slot]) || []) {
        const n = taken.has(x.id) ? 2 : chance(`${k}:${x.id}`);
        if (n < low) (best = x), (low = n);
      }
      if (!best) continue;
      taken.add(best.id);
      used[slot] = (used[slot] || 0) + 1;
      out.push(best);
      return;
    }
  });
  return out;
}

/**
 * What the shop of a career has on a day: limited (two weeks, another start in every career), weekly (Monday to Sunday),
 * daily. The same career and day always give the same offers: nothing is stored. fresh: how often the daily shelf was
 * changed today. until: the last day an offer is there; round: which limited shelf it is.
 */
function shopOn(shelf, seed, date, fresh = 0) {
  const day = dayNo(date);
  if (!Number.isFinite(day)) return { round: "", limited: [], weekly: [], daily: [] };
  const shift = Math.floor(chance(`shift:${seed}`) * LIMITED_DAYS);
  const round = Math.floor((day + shift) / LIMITED_DAYS);
  const lastLimited = (round + 1) * LIMITED_DAYS - shift - 1;
  const week = Math.floor((day + 3) / WEEK_DAYS); // (day 0 was a Thursday)
  const lastWeekly = (week + 1) * WEEK_DAYS - 3 - 1;
  const taken = new Set();
  const offer = (n) => (x) => ({ ...x, until: dateOf(n), days: n - day + 1 });
  const limited = row(shelf, LIMITED, `${seed}:l${round}`, taken, SHOWY, 1).map(offer(lastLimited));
  // (a week may see two limited shelves: what one of them has is left out on that day only)
  const weekly = row(shelf, WEEKLY, `${seed}:w${week}`, taken, SEEN).map(offer(lastWeekly));
  const daily = row(shelf, DAILY, `${seed}:d${day}${fresh ? "." + fresh : ""}`, taken).map(offer(day));
  return { round: `${seed}:${round}`, limited, weekly, daily };
}

module.exports = { GRADES, SLOTS, START, STARTERS, PROSPECT, LIMITED_DAYS, LIMITED_PRICE, SHOWY, SEEN, row, slotOf, chance, gradeOf, priceOf, refreshPrice, sellable, poolOf, shelves, shopOn };
