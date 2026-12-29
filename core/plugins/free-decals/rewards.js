"use strict";

/**
 * Which of our designs are there from the start and which are earned (pure). Three themes, each with a task of its own
 * that goes on over all careers of this PC; only what was really played in Rocket League counts. Apex, Yozakura and
 * Neon Skyline came out free and stay so (designs\).
 */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** paints\ that everybody has */
const FREE = ["vector", "draft-55", "moonflower"];
const THEMES = [
  {
    id: "bloom", count: "series", icon: "star", title: L("Kirschblüte", "Cherry blossom"),
    task: L("Gewinne Serien in Rocket League.", "Win series in Rocket League."), unit: L("{n} von {at} Serien", "{n} of {at} series"),
    steps: [{ key: "sakura-racing", at: 5 }, { key: "petalfall", at: 20 }],
  },
  {
    id: "samurai", count: "titles", icon: "trophy", title: L("Samurai", "Samurai"),
    task: L("Gewinne Turniere, das Finale in Rocket League.", "Win tournaments, with the final in Rocket League."), unit: L("{n} von {at} Titeln", "{n} of {at} titles"),
    steps: [{ key: "raijin", at: 1 }, { key: "katana", at: 3 }, { key: "oni", at: 6 }],
  },
  {
    id: "storm", count: "ranked", icon: "medal", title: L("Sturm", "Storm"),
    task: L("Gewinne Ranked-Matches in Rocket League.", "Win ranked matches in Rocket League."), unit: L("{n} von {at} Siegen", "{n} of {at} wins"),
    steps: [{ key: "great-wave", at: 20 }, { key: "neon-rain", at: 60 }, { key: "red-storm", at: 150 }],
  },
];
const empty = () => ({ series: 0, titles: 0, ranked: 0, have: /** @type {string[]} */ ([]) });
/** what stands in the file, whatever happened to it @param {any} x */
function clean(x) {
  const n = (/** @type {any} */ v) => Math.max(0, Math.floor(Number(v)) || 0);
  const all = THEMES.flatMap((t) => t.steps.map((s) => s.key));
  return { series: n(x && x.series), titles: n(x && x.titles), ranked: n(x && x.ranked), have: x && Array.isArray(x.have) ? all.filter((k) => x.have.includes(k)) : [] };
}
/** a design nobody has to earn, or that is earned; one we do not know (a newer folder) is open */
const open = (/** @type {any} */ d, /** @type {string} */ key) => FREE.includes(key) || d.have.includes(key) || !THEMES.some((t) => t.steps.some((s) => s.key === key));
/** one more of something: the designs that came with it @param {any} d @param {"series" | "titles" | "ranked"} what */
function add(d, what, n = 1) {
  d[what] += n;
  const got = THEMES.filter((t) => t.count === what).flatMap((t) => t.steps).filter((s) => d[what] >= s.at && !d.have.includes(s.key)).map((s) => s.key);
  d.have.push(...got);
  return got;
}
/** a series: over, won, and at least half of it really played @param {any} f @param {any} team */
function result(f, team) {
  const games = (Array.isArray(f && f.games) ? f.games : []).filter(Boolean);
  const home = f.homeId === team;
  const [us, them] = [Number(home ? f.homeWins : f.awayWins) || 0, Number(home ? f.awayWins : f.homeWins) || 0];
  return { over: !!f.played, won: us > them, real: games.length > 0 && games.filter((/** @type {any} */ g) => !g.simulated).length * 2 >= games.length, final: ["final", "grand-final"].includes(f.stage || (f.rlcEvent && f.rlcEvent.stage)) };
}

module.exports = { FREE, THEMES, empty, clean, open, add, result };
