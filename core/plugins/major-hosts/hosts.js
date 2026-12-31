// @ts-check
"use strict";

/**
 * Where the Majors of a season take place (issue 204): the cities, the rules and the looks. Pure, no game access.
 *
 * RL Career knows three pairs of cities and repeats them in the same order in every career. Here a season's Majors go
 * to two different regions, a city waits LOCK years, and a region with strong clubs is drawn more often. One of the two
 * is always in Europe or North America (unless every region shall host as often).
 */

/** cities with an arena for a Major, by region */
const CITIES = {
  eu: ["Paris", "London", "Birmingham", "Copenhagen", "Stockholm", "Amsterdam", "Rotterdam", "Madrid", "Barcelona", "Valencia", "Lisbon", "Lyon", "Nice", "Berlin", "Cologne", "Hamburg", "Munich", "Vienna", "Zurich", "Milan", "Rome", "Katowice", "Warsaw", "Prague", "Budapest", "Antwerp", "Manchester", "Dublin", "Oslo", "Helsinki", "Bucharest", "Athens"],
  na: ["Boston", "Raleigh", "Dallas", "Arlington", "Los Angeles", "San Diego", "Las Vegas", "Atlanta", "Chicago", "New York", "Philadelphia", "Miami", "Austin", "Houston", "Denver", "Seattle", "Toronto", "Montreal", "Vancouver", "Mexico City"],
  sam: ["São Paulo", "Rio de Janeiro", "Belo Horizonte", "Curitiba", "Buenos Aires", "Santiago", "Bogotá", "Lima", "Montevideo"],
  mena: ["Riyadh", "Jeddah", "Dubai", "Abu Dhabi", "Doha", "Kuwait City", "Manama", "Cairo", "Casablanca"],
  apac: ["Tokyo", "Osaka", "Seoul", "Busan", "Singapore", "Bangkok", "Kuala Lumpur", "Manila", "Jakarta", "Taipei"],
  oce: ["Sydney", "Melbourne", "Brisbane", "Perth", "Adelaide", "Auckland"],
  ssa: ["Johannesburg", "Cape Town", "Durban", "Nairobi", "Lagos", "Accra"],
};
const REGION_OF = new Map(Object.entries(CITIES).flatMap(([r, list]) => list.map((c) => /** @type {[string, string]} */ ([c, r]))));

/** a city waits this many years after its Major */
const LOCK = 3;
/** what was there before a career begins: the years of the real RLCS */
const BEFORE = [
  { year: 2024, city: "Copenhagen", region: "eu" }, { year: 2024, city: "London", region: "eu" },
  { year: 2025, city: "Birmingham", region: "eu" }, { year: 2025, city: "Raleigh", region: "na" },
  { year: 2026, city: "Boston", region: "na" }, { year: 2026, city: "Paris", region: "eu" },
];
/** Europe and North America have the crowds and the arenas: with equal clubs they are asked a little more often */
const HOME = { eu: 1.25, na: 1.25 };
/** this many rating points behind the best region halve the chance (about) */
const HALF = 4.5;

/** a region's strength: its three best clubs @param {number[]} clubs */
function strengthOf(clubs) {
  const best = clubs.slice().sort((a, b) => b - a).slice(0, 3);
  return best.length ? best.reduce((a, b) => a + b, 0) / best.length : 0;
}

/** how likely each region is @param {Record<string, number>} strength @param {string} where @returns {Record<string, number>} */
function weights(strength, where) {
  const ids = Object.keys(CITIES).filter((r) => (where === "west" ? r === "eu" || r === "na" : strength[r] > 0));
  const top = Math.max(...ids.map((r) => strength[r] || 0), 0);
  return Object.fromEntries(ids.map((r) => [r, where === "even" ? 1 : (HOME[/** @type {"eu"} */ (r)] || 1) * 2 ** (-(top - (strength[r] || top)) / HALF)]));
}

/** @template T @param {T[]} list @param {(x: T) => number} weight @param {() => number} rand @returns {T | null} */
function draw(list, weight, rand) {
  const all = list.reduce((a, x) => a + weight(x), 0);
  if (!(all > 0)) return null;
  let at = rand() * all;
  for (const x of list) if ((at -= weight(x)) < 0) return x;
  return list[list.length - 1];
}

/**
 * The host cities of one season.
 * @param {{ years: number[], strength: Record<string, number>, where?: string, past?: { year: number, city: string, region: string }[], taken?: string[], rand?: () => number }} o
 *   years: the year of each Major; past: who hosted already; taken: cities that cannot be asked (the World Championship's)
 * @returns {{ year: number, city: string, region: string }[]}
 */
function pick(o) {
  const rand = o.rand || Math.random;
  const w = weights(o.strength, o.where || "strength");
  const past = [...BEFORE, ...(o.past || [])];
  const taken = new Set(o.taken || []);
  /** @type {{ year: number, city: string, region: string }[]} */
  const out = [];
  for (const year of o.years) {
    const closed = new Set(past.filter((x) => year - x.year <= LOCK && year >= x.year).map((x) => x.city));
    const free = (/** @type {string} */ r) => CITIES[/** @type {"eu"} */ (r)].filter((c) => !closed.has(c) && !taken.has(c) && !out.some((x) => x.city === c));
    let open = Object.keys(w).filter((r) => free(r).length && !out.some((x) => x.region === r));
    // by strength the big scenes keep one of a year's two: only one goes further away
    if ((o.where || "strength") === "strength" && out.some((x) => x.year === year && !(x.region in HOME))) open = open.filter((r) => r in HOME);
    // (more Majors than regions: then a region may host again)
    const region = draw(open.length ? open : Object.keys(w).filter((r) => free(r).length), (r) => w[r], rand);
    if (!region) break;
    const cities = free(region);
    out.push({ year, city: cities[Math.floor(rand() * cities.length) % cities.length], region });
  }
  return out;
}

/** the city in a Major's name ("Paris Major"), "" when there is none we know */
const cityIn = (/** @type {any} */ name) => {
  const s = String(name || "");
  return [...REGION_OF.keys()].sort((a, b) => b.length - a.length).find((c) => s.includes(c)) || "";
};

// ------------------------------------------------------------------ how it looks

/** the cities RL Career has a poster for: the picture, the colours, and those of the Opens before it */
const DRAWN = {
  Birmingham: { key: "birmingham", colors: ["#071f1c", "#145345", "#22a886", "#d5e526"], opens: ["#092c28", "#1c6553"] },
  Raleigh: { key: "raleigh", colors: ["#251522", "#5b263e", "#df483d", "#ffbd37"], opens: ["#321b2f", "#743247"] },
  Copenhagen: { key: "copenhagen", colors: ["#0a1728", "#25425f", "#3586c4", "#cfac59"], opens: ["#101f33", "#304d69"] },
  London: { key: "london", colors: ["#100c33", "#362460", "#365ad8", "#ed3779"], opens: ["#20143c", "#51326b"] },
};
/** RL Career finds these two by the name of the Major */
const BY_NAME = new Set(["Boston", "Paris"]);
/** colours for all the others: ground, panel, line, accent */
const PALETTES = [
  ["#0b1a33", "#1d3f75", "#3f8ae0", "#ffb52e"], ["#1c0f2e", "#4a2573", "#a04be0", "#5ff0d0"], ["#0a2420", "#17564a", "#26b590", "#ffd84a"], ["#2a0f14", "#6b2230", "#e2475a", "#ffd0a0"],
  ["#0a2230", "#17506b", "#25a5d4", "#ff7a4a"], ["#241a08", "#5f4715", "#d29b2c", "#f5efd8"], ["#101b12", "#2b5230", "#5fbf5a", "#f2e85c"], ["#25102a", "#612763", "#d645b4", "#ffe07a"],
  ["#131522", "#363c66", "#7280e6", "#ff9d5c"], ["#0d1f29", "#24505c", "#4fc4c0", "#f7638c"],
];
const hash = (/** @type {string} */ s) => [...s].reduce((h, c) => Math.imul(h ^ (c.codePointAt(0) || 0), 16777619) >>> 0, 2166136261);
/** a colour with a little more light (the Opens' ground) */
const lift = (/** @type {string} */ hex, by = 10) => "#" + [1, 3, 5].map((i) => Math.min(255, parseInt(hex.slice(i, i + 2), 16) + by).toString(16).padStart(2, "0")).join("");

/**
 * What RL Career keeps with an event for its picture and colours ("visual").
 * @param {string} city @param {"major" | "open" | "lcq"} kind the Major itself, or the Opens and the qualifier in its colours
 */
function visual(city, kind) {
  if (BY_NAME.has(city)) return null;
  const known = DRAWN[/** @type {"London"} */ (city)];
  const c = known ? known.colors : PALETTES[hash(city) % PALETTES.length];
  const soft = known ? known.opens : [lift(c[0]), lift(c[1], 16)];
  const [ground, panel2] = kind === "major" ? c : soft;
  return {
    poster: known ? `seasons/${known.key}.png` : null,
    host: city,
    palette: { colors: { ground, panel2, line: c[2], accent: c[3] } },
    boardSlug: known && kind !== "lcq" ? (kind === "open" ? "open-" : "") + known.key : null,
    scorebugStyle: known ? known.key : null,
  };
}

module.exports = { CITIES, REGION_OF, LOCK, BEFORE, strengthOf, weights, pick, cityIn, visual };
