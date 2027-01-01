"use strict";

/**
 * Who is better alone than in a team: the real 1v1 results the game's own data does not have. Only the finals of RLCS
 * 1v1 events on the world stage (Majors and World Championships), each one public; nothing here is a guess about a player.
 * Whoever is not in the list is as good in 1v1 as his rating says.
 *
 * Sources (read on 1 January 2027, details in docs/research/modes-of-real-players.md): en.wikipedia.org "2025 Rocket
 * League Championship Series" and "2026 Rocket League Championship Series", esportsearnings.com, esports.gg. The 1v1
 * leaderboard of rlstats.net on that day says the same of them: nass #2, Mawkzy #3, Nwpo #9, diaz #14 of the world.
 */
const RESULTS = [
  { name: "nass", nation: "Morocco", date: "2026-09-19", as: "worlds" },
  { name: "Nwpo", nation: "Saudi Arabia", date: "2026-09-19", as: "worldsFinal" },
  { name: "Nwpo", nation: "Saudi Arabia", date: "2025-09-13", as: "worlds" },
  { name: "Mawkzy", nation: "France", date: "2025-09-13", as: "worldsFinal" },
  { name: "Nwpo", nation: "Saudi Arabia", date: "2025-06-28", as: "major" },
  { name: "diaz", nation: "Brazil", date: "2025-06-28", as: "majorFinal" },
  { name: "Mawkzy", nation: "France", date: "2025-03-29", as: "major" },
  { name: "yANXNZ", nation: "Brazil", date: "2025-03-29", as: "majorFinal" },
];
/** the 1v1 MMR of somebody who got that far, at the end of a season: the best of the world have about 1,790 to 1,830 then */
const LEVEL = { worlds: 1790, worldsFinal: 1775, major: 1775, majorFinal: 1715 };
/** it stands for two years, then it fades: nobody is the best alone for ever */
const YEARS = 2;
const FADE = 40; // MMR a year

const key = (/** @type {any} */ s) => String(s || "").normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** @type {Map<string, typeof RESULTS>} */
const BY = new Map();
for (const r of RESULTS) BY.set(key(r.name), [...(BY.get(key(r.name)) || []), r]);

/**
 * The 1v1 MMR a player is good for by these results, 0: none. `then`: a career in the past, where what is still to come
 * does not count yet.
 * @param {any} p the game's player @param {any} today the career's date @param {boolean} [then]
 */
function soloLevel(p, today, then = false) {
  const list = p && BY.get(key(p.name));
  if (!list) return 0;
  let best = 0;
  for (const r of list) {
    if (p.nation && p.nation !== r.nation) continue; // somebody else of that name
    const years = (Date.parse(String(today)) - Date.parse(r.date)) / (365.25 * 86400000);
    if (then && !(years >= 0)) continue;
    best = Math.max(best, LEVEL[/** @type {keyof typeof LEVEL} */ (r.as)] - Math.max(0, (Number.isFinite(years) ? years : 0) - YEARS) * FADE);
  }
  return best;
}

module.exports = { RESULTS, LEVEL, soloLevel };
