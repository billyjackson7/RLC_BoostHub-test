// @ts-check
"use strict";

/**
 * Who gets which of BoostHub's own goal explosions (no game, no files).
 *
 * "boosthub" is a gift: whoever opens BoostHub from January 1 to 3, 2027 has it for good. The days are those of the
 * player's own clock, so everybody has three whole days wherever they live. Whoever played on one of these days with an
 * older version and updates later gets it too (`played`): their saves say so.
 */

/** the ranked seasons' (plugin season-rewards gives them): rk-<set>-<rank, 0 bronze .. 7 Supersonic Legend> */
const RANKED = [3, 5, 7, 9, 10].flatMap((set) => [0, 1, 2, 3, 4, 5, 6, 7].map((rank) => `rk-${set}-${rank}`));
const ITEMS = ["boosthub", ...RANKED];
/** the first moment, and the first one after it (local time) */
const GIFT = { id: "boosthub", from: () => new Date(2027, 0, 1).getTime(), to: () => new Date(2027, 0, 4).getTime() };

/** "before", "open" or "over" @param {number} now */
const phase = (now) => (now < GIFT.from() ? "before" : now < GIFT.to() ? "open" : "over");
/** did one of these files change on the days of the gift? @param {number[]} times ms */
const played = (times) => times.some((t) => t >= GIFT.from() && t < GIFT.to());

/** what the file says, without anything that does not belong there @param {any} x @returns {{ own: Record<string, { at: number, from: string }>, looked: boolean, told: boolean, seen: boolean, pick: string }} */
function clean(x) {
  /** @type {Record<string, { at: number, from: string }>} */
  const own = {};
  const had = x && typeof x === "object" && x.own && typeof x.own === "object" ? x.own : {};
  for (const id of ITEMS) if (had[id]) own[id] = { at: Number(had[id].at) || 0, from: String(had[id].from || "gift").slice(0, 40) };
  return { own, looked: !!(x && x.looked), told: !!(x && x.told), seen: !!(x && x.seen), pick: x && own[String(x.pick)] ? String(x.pick) : "" };
}

module.exports = { ITEMS, RANKED, GIFT, phase, played, clean };
