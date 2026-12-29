"use strict";

/**
 * What the items are good for (pure): the style of the car, the item everybody wants right now, the collection's goals
 * and trading up. Career money and time only.
 *
 *  - Style 0..100 comes from what the car wears. It carries clips on BoosTok and streams further.
 *  - The shop's first highlight is the item everybody wants: who drives it gets seen more, until it changes.
 *  - A collection that grows brings a drop at every goal, and the fans notice.
 *  - Five items of a grade make one of the next: what somebody does not drive is worth something too.
 */

const GRADES = ["uncommon", "rare", "very-rare", "import", "exotic", "black-market"];
const POINTS = { uncommon: 4, rare: 8, "very-rare": 12, import: 17, exotic: 22, "black-market": 28 };
/** a whole look: so many places with something good on them */
const LOOK = { slots: 5, from: 2, more: 12 };
const TRADE = 5;
const GOALS = [
  { at: 5, drop: "rare" }, { at: 15, drop: "very-rare" }, { at: 30, drop: "import" }, { at: 60, drop: "exotic" }, { at: 100, drop: "black-market" },
];

/** @param {{ slot: string, grade: string }[]} worn */
function styleOf(worn) {
  /** @type {Record<string, number>} */
  const best = {};
  for (const x of worn || []) if (x && x.slot && GRADES.includes(x.grade)) best[x.slot] = Math.max(best[x.slot] ?? -1, GRADES.indexOf(x.grade));
  const list = Object.values(best);
  const sum = list.reduce((a, i) => a + POINTS[/** @type {keyof typeof POINTS} */ (GRADES[i])], 0);
  const look = list.filter((i) => i >= LOOK.from).length >= LOOK.slots;
  return { score: Math.min(100, sum + (look ? LOOK.more : 0)), look, slots: list.length };
}
/** how much further a clip or a stream gets @param {number} score @param {boolean} wanted */
const pushOf = (score, wanted) => Math.round((1 + (score / 100) * 0.2 + (wanted ? 0.15 : 0)) * 1000) / 1000;
const nextGrade = (/** @type {string} */ g) => GRADES[GRADES.indexOf(g) + 1] || null;
/** the goals reached now that were not reached before @param {number} n @param {number[]} have */
const reached = (n, have) => GOALS.filter((x) => n >= x.at && !have.includes(x.at));

/**
 * What can be traded: by grade, the items nobody drives, the oldest first.
 * @param {{ id: number, slot: string, grade: string, date?: string }[]} own @param {Set<number>} worn
 */
function tradable(own, worn) {
  return GRADES.slice(0, -1).map((grade) => ({ grade, to: nextGrade(grade), items: own.filter((x) => x.grade === grade && !worn.has(x.id)).sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")) || a.id - b.id) }));
}

module.exports = { GRADES, POINTS, TRADE, GOALS, styleOf, pushOf, nextGrade, reached, tradable };
