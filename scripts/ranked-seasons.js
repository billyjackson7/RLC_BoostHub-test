"use strict";

/**
 * The ranked world over several seasons, without the game: what its top, its ranks and its champions look like.
 * For a change to core/plugins/ranked/world.js: run it before and after.
 *
 *   node scripts/ranked-seasons.js [--form off|normal|strong] [--seasons 10] [--seeds 3] [--size normal]
 *                                  [--mode 2] [--reset soft|strong|none] [--world <folder of another ranked plugin>]
 *
 * Every seed is a world of its own: 300 pros in 100 clubs. Each season has two Opens and a Major, won by strength and
 * luck; the champions are the Major's.
 * Printed per season, taken on its last day and averaged over the seeds: places 1, 10 and 100, players from 2600 and
 * 2700 up (highest number in brackets: the best MMR anybody had during the season), who is new in the top 100, the
 * share of the ranks, and the places of the three champions and of the same players a season before.
 */

const path = require("path");
const arg = (name, d) => {
  const i = process.argv.indexOf("--" + name);
  return i > 0 ? process.argv[i + 1] : d;
};
const DIR = path.resolve(arg("world", path.join(__dirname, "..", "core", "plugins", "ranked")));
const W = require(path.join(DIR, "world.js"));
const R = require(path.join(DIR, "rating.js"));

const FORM = arg("form", "normal");
const SEASONS = Number(arg("seasons", 10));
const SEEDS = Number(arg("seeds", 3));
const SIZE = arg("size", "normal");
const MODE = Number(arg("mode", 2));
const RESET = arg("reset", "soft");
const RANKS = [["Champion and below", 0], ["GC I", 18], ["GC II", 19], ["GC III", 20], ["SSL", 21]];
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);

function run(seed) {
  const rnd = W.rng("pros:" + seed);
  const pros = [...Array(300).keys()].map((i) => ({ id: i + 1, name: "P" + i, rating: Math.round(R.clamp(68 + W.gauss(rnd) * 10, 46, 93)), age: 16 + Math.floor(rnd() * 12) }));
  const ranked = pros.slice().sort((a, b) => b.rating + W.gauss(rnd) * 4 - a.rating);
  const clubs = [...Array(100).keys()].map((i) => ranked.slice(i * 3, i * 3 + 3));
  let day = "2027-01-01";
  const w = W.seedWorld({ seed: "s" + seed, size: SIZE, today: day, season: 1, pros, top: "real" });
  w.form = FORM;
  const out = [];
  let last = null;
  let ms = 0;
  let days = 0;
  /** @type {Map<number, any>} */ let info = new Map();
  for (let s = 1; s <= SEASONS; s++) {
    // the season's RLCS: two Opens and a Major, by the clubs' strength, how their season goes and each event's luck
    const season = clubs.map((c) => ({ c, v: avg(c.map((p) => p.rating)) + W.gauss(rnd) * 4 }));
    const events = [["open", 14], ["open", 35], ["major", 56]].map(([kind, on]) => ({ kind, on, order: season.map((x) => ({ c: x.c, v: x.v + W.gauss(rnd) * 1.5 })).sort((x, y) => y.v - x.v).map((x) => x.c) }));
    const champs = events[2].order[0].map((p) => p.id);
    const before = champs.map((id) => W.ladder(w, MODE).findIndex((e) => e.key === "p" + id) + 1);
    const results = new Map(pros.map((p) => [p.id, []]));
    const start = day;
    const end = W.seasonEndAfter(day, 4);
    const length = W.daysBetween(start, end);
    let best = 0;
    for (let d = 1; d <= length; d++) {
      day = W.addDays(day, 1);
      const today = Math.floor(Date.parse(day + "T12:00:00Z") / 86400000);
      for (const e of events) if (e.on === d) e.order.forEach((c, k) => c.forEach((p) => results.get(p.id).push({ mode: MODE, kind: e.kind, place: k + 1, day: today })));
      info = new Map(pros.map((p) => [p.id, { rating: p.rating, age: p.age, form: 0, cond: {}, results: results.get(p.id) }]));
      const t = process.hrtime.bigint();
      W.simulateDay(w, { today: day, proInfo: (id) => info.get(id) || null });
      ms += Number(process.hrtime.bigint() - t) / 1e6;
      days++;
      best = Math.max(best, W.mmrs(w, MODE)[0]);
    }
    const list = W.ladder(w, MODE);
    const mmr = list.map((e) => e.mmr);
    const top = new Set(list.slice(0, 100).map((e) => e.key));
    const tiers = mmr.map((v) => R.rankOf(v, MODE).i);
    out.push({
      p1: mmr[0], best, p10: mmr[9], p100: mmr[99],
      n2600: mmr.filter((v) => v >= 2600).length, n2700: mmr.filter((v) => v >= 2700).length,
      fresh: last ? [...top].filter((k) => !last.has(k)).length : 0,
      ranks: RANKS.map(([, from], i) => (100 * tiers.filter((t) => t >= from && t < (RANKS[i + 1] ? RANKS[i + 1][1] : 99)).length) / tiers.length),
      champ: avg(champs.map((id) => list.findIndex((e) => e.key === "p" + id) + 1)),
      was: avg(before),
    });
    last = top;
    W.seasonReset(w, s + 1, {}, { reset: RESET !== "none", strong: RESET === "strong" });
  }
  return { out, ms: ms / days, bytes: JSON.stringify(W.pack(w)).length };
}

const runs = [...Array(SEEDS).keys()].map((i) => run(i + 1));
const mean = (s, f) => avg(runs.map((r) => f(r.out[s])));
console.log(`${MODE}v${MODE}, form ${FORM}, ${SEEDS} worlds (${SIZE}), reset ${RESET}`);
console.log("| Season | #1 | best of the season | #10 | #100 | 2600+ | 2700+ | new in top 100 | " + RANKS.map((r) => r[0]).join(" | ") + " | champions' place | a season before |");
console.log("|" + " --- |".repeat(10 + RANKS.length));
const line = (name, f) => {
  const n = (k, d = 0) => f((x) => x[k]).toFixed(d);
  console.log(`| ${name} | ${n("p1")} | ${n("best")} | ${n("p10")} | ${n("p100")} | ${n("n2600", 1)} | ${n("n2700", 1)} | ${n("fresh")} | ${RANKS.map((_, i) => f((x) => x.ranks[i]).toFixed(1) + " %").join(" | ")} | ${n("champ")} | ${n("was")} |`);
};
for (let s = 0; s < SEASONS; s++) line(String(s + 1), (f) => mean(s, f));
line("mean from 2", (f) => avg([...Array(SEASONS - 1).keys()].map((s) => mean(s + 1, f))));
const records = runs.map((r) => Math.max(...r.out.map((x) => x.best)));
console.log(`highest MMR of each world: ${records.join(", ")}; seasons with a new record: ${avg(runs.map((r) => r.out.filter((x, i) => i && x.best > Math.max(...r.out.slice(0, i).map((y) => y.best))).length)).toFixed(1)} of ${SEASONS - 1}`);
console.log(`simulateDay ${avg(runs.map((r) => r.ms)).toFixed(1)} ms, the packed world ${Math.round(avg(runs.map((r) => r.bytes)) / 1024)} KB`);
