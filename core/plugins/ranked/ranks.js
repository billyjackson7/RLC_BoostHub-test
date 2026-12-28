"use strict";

/**
 * Every rank Rocket League has ever had, with one number each that never changes: it is what a save, a match and a
 * friend's hub store. 0 to 21 are today's ranks (Bronze I ... Grand Champion III, Supersonic Legend); the ranks that are
 * gone follow behind them. Which of them exist on a day, and from which MMR on, says eras.js. Inside one system a
 * higher number is always the higher rank.
 *
 * Used by the hub (rating.js) and by the window (ui.js reads ctx.rankedRanks), without any game access.
 *
 *   t      the family (its name, colours and emblem)
 *   n      the step: 1 to 3 = I to III, 4 = Elite, 0 = the family has one rank only
 *   like   the rank of today closest to it, for everything that only wants to know how high somebody stands
 */

const TODAY = ["bronze", "silver", "gold", "platinum", "diamond", "champion", "gc"].flatMap((t) => [1, 2, 3].map((n) => [t, n]));
/** the ranks that are gone: [family, step, like]. New ones only at the end: the place in this list is their number */
const GONE = [
  ["platinum15", 0, 18], // 22: Season 1 (2015), the 100 best of a playlist
  ["prospect", 1, 0], // 23
  ["prospect", 2, 1],
  ["prospect", 3, 2],
  ["prospect", 4, 3],
  ["challenger", 1, 5], // 27
  ["challenger", 2, 7],
  ["challenger", 3, 8],
  ["challenger", 4, 10],
  ["risingstar", 0, 11], // 31
  ["shootingstar", 0, 12],
  ["allstar", 0, 13],
  ["superstar", 0, 14],
  ["champion16", 0, 15], // 35: Champion of Seasons 2 and 3
  ["superchampion", 0, 17],
  ["gc16", 0, 18], // 37: Grand Champion as one rank, Seasons 2 to 14
];

const RANKS = [...TODAY, ["ssl", 0], ...GONE].map(([t, n, like], i) => ({ i, t, n, like: like == null ? i : like }));

const FAMILIES = {
  bronze: { de: "Bronze", en: "Bronze", short: "B", icon: "bronze" },
  silver: { de: "Silber", en: "Silver", short: "S", icon: "silver" },
  gold: { de: "Gold", en: "Gold", short: "G", icon: "gold" },
  platinum: { de: "Platin", en: "Platinum", short: "P", icon: "platinum" },
  diamond: { de: "Diamant", en: "Diamond", short: "D", icon: "diamond" },
  champion: { de: "Champion", en: "Champion", short: "C", icon: "champion" },
  gc: { de: "Grand Champion", en: "Grand Champion", short: "GC", icon: "grand-champion" },
  ssl: { de: "Supersonic Legend", en: "Supersonic Legend", short: "SSL", icon: "supersonic-legend" },
  // the ones that are gone, with emblems of our own (ranks/old/); name: Rocket League's own word, the same in every language
  platinum15: { de: "Platin", en: "Platinum", short: "PLAT", icon: "platinum", old: true, colors: ["#8fe6e0", "#2f8f95"] },
  prospect: { name: "Prospect", short: "P", icon: "prospect", old: true, colors: ["#d79a6c", "#7a4a2a"] },
  challenger: { name: "Challenger", short: "CH", icon: "challenger", old: true, colors: ["#dfe5ec", "#79848f"] },
  risingstar: { name: "Rising Star", short: "RS", icon: "rising-star", old: true, colors: ["#f3cf6b", "#a8781f"] },
  shootingstar: { name: "Shooting Star", short: "SHS", icon: "shooting-star", old: true, colors: ["#f6d97e", "#a8781f"] },
  allstar: { name: "All-Star", short: "AS", icon: "all-star", old: true, colors: ["#ffe08a", "#b07c18"] },
  superstar: { name: "Superstar", short: "SUS", icon: "superstar", old: true, colors: ["#ffe9a8", "#b8821a"] },
  champion16: { de: "Champion", en: "Champion", short: "C", icon: "champion", old: true, colors: ["#c79bff", "#6a35c2"] },
  superchampion: { name: "Super Champion", short: "SC", icon: "super-champion", old: true, colors: ["#d2adff", "#5b2bb0"] },
  gc16: { de: "Grand Champion", en: "Grand Champion", short: "GC", icon: "grand-champion", old: true, colors: ["#ff8a80", "#b0262a"] },
};
const STEPS = ["", "I", "II", "III", "Elite"];
const SHORT_STEPS = ["", "1", "2", "3", "E"];

/** a rank by its number (or the rank itself) @param {any} i @returns {{ i: number, t: string, n: number, like: number } | null} */
const rank = (i) => (i && typeof i === "object" ? i : i == null || i === "" ? null : RANKS[Number(i)] || null);

/** the word for a family: "Grand Champion", in German or English */
const familyName = (t, lang) => ((f) => f.name || f[lang === "de" ? "de" : "en"])(FAMILIES[t] || FAMILIES.bronze);
/** "Grand Champion II", "Challenger Elite", "Superstar"; "" for none */
function nameOf(i, lang = "en") {
  const r = rank(i);
  if (!r) return "";
  return familyName(r.t, lang) + (r.n ? ` ${STEPS[r.n]}` : "");
}
/** "GC2", "CHE", "SSL": as players write it, without the division */
function shortOf(i) {
  const r = rank(i);
  return r ? FAMILIES[r.t].short + SHORT_STEPS[r.n] : "";
}
/**
 * The emblem's file under ranks/, without ".png": "rl/champion-1" (the game's), "champion" (own: our picture of the
 * family) or "old/challenger-4" (a rank that is gone: always ours).
 */
function iconOf(i, own = false) {
  const r = rank(i);
  if (!r) return own ? "unranked" : "rl/unranked";
  const f = FAMILIES[r.t];
  const step = r.n ? `-${r.n}` : "";
  if (f.old) return `old/${f.icon}${step}`;
  return own ? f.icon : `rl/${f.icon}${step}`;
}

module.exports = { RANKS, FAMILIES, STEPS, rank, familyName, nameOf, shortOf, iconOf };
// in the game window the files of a plugin share its ctx (there is no require there): ui.js finds this module there
if (typeof ctx === "object" && ctx) ctx.rankedRanks = module.exports;
