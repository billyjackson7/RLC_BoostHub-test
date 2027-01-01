// @ts-check
"use strict";

/**
 * Player attributes: the numbers, without the game (test/attributes.test.js). The same file runs in the main process
 * and in the window, so a card, a bot and a simulated game always speak of the same values.
 *
 *   OFF offence   DEF defence   PAS passing   COM communication   DEM demolitions   MEC mechanics
 *
 * A player's six values lie around his overall and average exactly to it: nobody gets better or worse by having them.
 * What moves a value away from the overall is his "shape" (offsets that add up to zero):
 *   - his playstyle in the game (main, "+" and extra: SHAPES), the same six styles the bots are named by,
 *   - a little of his own, drawn from his name: two players of a style are not clones,
 *   - what he trained (the main side stores only that: "grown"),
 *   - for the user, who is no bot: how he really plays, from his goals, assists and saves against the league.
 * Nothing is stored for a player who never trained: the same player has the same shape in every career, old or new.
 *
 * Changed by hand (the career's editor, the World editor): the player carries his six offsets himself (p[EDITED]), and
 * they stand in place of all of the above. They add up to zero like every shape, so an edit moves the balance and never
 * the overall. On the player and not in the plugin's own data: so they are there in Kick Off, travel with a career
 * played together, and go when he goes. A world file keeps them by name (WORLD, worldOf).
 */

const KEYS = ["off", "def", "pas", "com", "dem", "mec"];
/** what a playstyle is good and bad at (every row adds up to 0) */
const SHAPES = /** @type {Record<string, number[]>} */ ({
  bruiser: [1, -1, -3, 2, 5, -4],
  relentless: [4, -3, -2, 1, 2, -2],
  tiki_taka: [-2, 0, 6, 2, -4, -2],
  anticipate: [-4, 6, 1, 3, -3, -3],
  technical: [1, -1, 0, -2, -2, 4],
  trickster: [4, -5, -2, -1, -1, 5],
});
const PLUS = 1.35; // a "+" player is more of his style
const EXTRA = 0.45; // an extra style counts this much
const OWN = 1.5; // what is his own, on average, up or down
const MAX = 10; // no value is further from the overall than this
const GROWN_MAX = 6; // what training can add to one value
const LO = 1;
const HI = 99;
/** the user's shape from his numbers: this far at the top and bottom of the league, in full from FULL games */
const PLAYED = 8;
const FULL_GAMES = 10;
const POOL_GAMES = 5;

/** the field of a player with values set by hand, and the one of a world file */
const EDITED = "rlcAttrs";
const WORLD = "attributes";
const WORLD_MAX = 5000;
/** ... and the one of a world file with the overall of players who are not the user's own; the same on the league made from it */
const OVERALL = "overall";
const RATED = "rlcOverall";

const num = (/** @type {any} */ v) => typeof v === "number" && isFinite(v);
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));

/** a number from a text, the same every time (FNV-1a) */
function hash(/** @type {string} */ s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/** six numbers of about -2..2, drawn from a text */
function draw(/** @type {string} */ key) {
  return KEYS.map((k) => {
    let sum = 0;
    for (let i = 0; i < 3; i++) sum += (hash(`${k}:${i}:${key}`) % 10007) / 10007;
    return (sum - 1.5) * 2;
  });
}

/** the same offsets, adding up to zero and none beyond MAX */
function level(/** @type {number[]} */ v) {
  let out = v.slice();
  for (let i = 0; i < 6; i++) {
    const mean = out.reduce((a, b) => a + b, 0) / out.length;
    out = out.map((x) => clamp(x - mean, -MAX, MAX));
  }
  return out;
}

/** six offsets from anywhere (a save, a world somebody sent, the window), leveled, or null: not six numbers */
function clean(/** @type {any} */ raw) {
  if (!raw || typeof raw !== "object" || !KEYS.every((k) => num(raw[k]))) return null;
  return round(level(KEYS.map((k) => clamp(raw[k], -MAX, MAX))));
}
const round = (/** @type {number[]} */ v) => /** @type {Record<string, number>} */ (Object.fromEntries(KEYS.map((k, i) => [k, Math.round(v[i] * 100) / 100 || 0]))); // (|| 0: no -0, a save has none)

/** the lowest and the highest one value of a player can be set to */
const range = (/** @type {number} */ rating) => [clamp(Math.round(rating) - MAX, LO, HI), clamp(Math.round(rating) + MAX, LO, HI)];

/**
 * One value set by hand: the other five give or take the difference in equal parts, so the overall stays.
 * @param {Record<string, number>} shape @param {number} rating @param {string} key @param {number} value as shown (1..99)
 */
function shift(shape, rating, key, value) {
  const at = KEYS.indexOf(key);
  const v = KEYS.map((k) => (num(shape && shape[k]) ? shape[k] : 0));
  if (at < 0 || !num(value)) return round(v);
  const [lo, hi] = range(rating);
  v[at] = clamp(Math.round(value), lo, hi) - Math.round(rating);
  for (let left = -v.reduce((a, b) => a + b, 0), i = 0; Math.abs(left) > 1e-9 && i < 10; i++) {
    const room = v.map((x, j) => (j !== at && (left > 0 ? x < MAX : x > -MAX) ? j : -1)).filter((j) => j >= 0);
    if (!room.length) break;
    const each = left / room.length;
    for (const j of room) {
      const x = clamp(v[j] + each, -MAX, MAX);
      left -= x - v[j];
      v[j] = x;
    }
  }
  const out = round(v);
  // what the rounding to hundredths left over goes to one of the five
  const rest = Math.round(-KEYS.reduce((a, k) => a + out[k], 0) * 100) / 100;
  const j = KEYS.find((k) => k !== key && Math.abs(out[k] + rest) <= MAX);
  if (rest && j) out[j] = Math.round((out[j] + rest) * 100) / 100 || 0;
  return out;
}

/** the name a world file keeps a player's values under: wherever he plays, however the name is written */
function nameKey(/** @type {any} */ name) {
  const s = String(name || "").trim().toLowerCase();
  // (a name with no letter of ours in it keeps its own signs)
  return s.normalize("NFD").replace(/[^a-z0-9]/g, "").slice(0, 40) || (s ? "~" + s.slice(0, 40) : "");
}
/** ... and one the world's owner made ("c:c12"): his name still changes while he is made */
const MADE = /^c:c\d{1,6}$/;
const refKey = (/** @type {any} */ ref, /** @type {any} */ name) => (MADE.test(String(ref)) ? String(ref) : nameKey(name));

/**
 * The values set by hand in a world, checked: they come from a file somebody may have sent. `made`: the ids of the
 * players made for that world. null when there are none.
 * @param {any} raw @param {Set<string>} made
 */
function worldOf(raw, made) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = [];
  for (const [k, v] of Object.entries(raw).slice(0, WORLD_MAX)) {
    if (MADE.test(k) ? !made.has(k.slice(2)) : !/^([a-z0-9]{1,40}|~[^\u0000-\u001f<>"]{1,40})$/.test(k)) continue;
    const shape = clean(v);
    if (shape) out.push([k, shape]);
  }
  return out.length ? Object.fromEntries(out) : null;
}

/** the overalls set by hand in a world, checked the same way: { <name>: 87 }, null when there are none @param {any} raw */
function overallOf(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = Object.entries(raw).slice(0, WORLD_MAX).filter(([k, v]) => /^([a-z0-9]{1,40}|~[^\u0000-\u001f<>"]{1,40})$/.test(k) && num(v)).map(([k, v]) => [k, clamp(Math.round(v), 40, 99)]);
  return out.length ? Object.fromEntries(out) : null;
}

/** a player's numbers over his whole career: past seasons (career) and this one (season) */
function totalsOf(/** @type {any} */ p) {
  const a = (p && p.career) || {};
  const b = (p && p.season) || {};
  const sum = (/** @type {string} */ k) => (num(a[k]) ? a[k] : 0) + (num(b[k]) ? b[k] : 0);
  return { games: sum("games"), goals: sum("goals"), assists: sum("assists"), saves: sum("saves"), shots: sum("shots") };
}

/** the league's goals, assists and saves a game, sorted: what the user is measured against */
function leagueTable(/** @type {any[]} */ players) {
  const table = { size: 0, goals: /** @type {number[]} */ ([]), assists: /** @type {number[]} */ ([]), saves: /** @type {number[]} */ ([]) };
  for (const p of players || []) {
    if (!p || p.retired) continue;
    const t = totalsOf(p);
    if (t.games < POOL_GAMES) continue;
    table.size++;
    table.goals.push(t.goals / t.games);
    table.assists.push(t.assists / t.games);
    table.saves.push(t.saves / t.games);
  }
  for (const k of /** @type {("goals"|"assists"|"saves")[]} */ (["goals", "assists", "saves"])) table[k].sort((a, b) => a - b);
  return table;
}

/** where a value stands in a sorted list, 0..1 (ties count half) */
function percentile(/** @type {number[]} */ sorted, /** @type {number} */ v) {
  if (!sorted.length) return 0.5;
  let below = 0;
  let same = 0;
  for (const x of sorted) {
    if (x < v) below++;
    else if (x === v) same++;
  }
  return (below + same / 2) / sorted.length;
}

/** the user's shape from how he plays: goals, saves and assists a game against the league */
function playedShape(/** @type {any} */ p, /** @type {ReturnType<typeof leagueTable>|null} */ table) {
  const t = totalsOf(p);
  if (!table || table.size < 10 || !t.games) return KEYS.map(() => 0);
  const w = Math.min(1, t.games / FULL_GAMES);
  const at = (/** @type {number[]} */ list, /** @type {number} */ v) => (percentile(list, v / t.games) - 0.5) * 2 * PLAYED * w;
  return [at(table.goals, t.goals), at(table.saves, t.saves), at(table.assists, t.assists), 0, 0, 0];
}

/**
 * How far each of a player's values is from his overall (they add up to zero).
 * @param {any} p the game's player
 * @param {{ style?: any, grown?: any, user?: boolean, table?: any }} [o] style: { main, plus, extra, told } (the game's
 *   playstyleFor); grown: what he trained ({ off: 1.2, ... }); user: the person's own player (table: leagueTable)
 * @returns {Record<string, number>}
 */
function shapeOf(p, o = {}) {
  const byHand = clean(p && p[EDITED]);
  if (byHand) return byHand;
  const name = String((p && (p.name || p.id)) || "").trim().toLowerCase();
  let v = draw(name).map((x) => (x * OWN) / 1.2);
  if (o.user) v = playedShape(p, o.table || null);
  else if (o.style && SHAPES[o.style.main]) {
    const main = SHAPES[o.style.main];
    // told: his manager wants him to play just that (plugin "playstyles"), what else he can does not pull against it
    v = v.map((x, i) => x + main[i] * (o.style.plus || o.style.told ? PLUS : 1));
    for (const e of o.style.told ? [] : o.style.extra || []) if (SHAPES[e]) v = v.map((x, i) => x + SHAPES[e][i] * EXTRA);
  }
  const g = o.grown || {};
  v = level(v.map((x, i) => x + (num(g[KEYS[i]]) ? clamp(g[KEYS[i]], -GROWN_MAX, GROWN_MAX) : 0)));
  return round(v);
}

/**
 * The six values as shown, whole numbers that average to the overall (the rounding goes to the values it hurts least).
 * Near the top a value stops at 99.
 */
function valuesOf(/** @type {number} */ rating, /** @type {Record<string, number>} */ shape) {
  const base = Math.round(Number(rating) || 0);
  const raw = KEYS.map((k) => shape[k] || 0);
  const down = raw.map(Math.floor);
  let left = -down.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - down[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (const [, i] of order) {
    if (left <= 0) break;
    down[i]++;
    left--;
  }
  return Object.fromEntries(KEYS.map((k, i) => [k, clamp(base + down[i], LO, HI)]));
}

/** `grown` after training one value: it rises, and the overall stays what it is (level() takes it off the others) */
function grow(/** @type {any} */ grown, /** @type {string} */ key, /** @type {number} */ by) {
  if (!KEYS.includes(key) || !num(by) || !by) return grown || {};
  const g = { ...(grown || {}) };
  g[key] = Math.round(clamp((num(g[key]) ? g[key] : 0) + by, -GROWN_MAX, GROWN_MAX) * 100) / 100;
  return g;
}

/** the value a style stands for: what its coach works on */
function mainOf(/** @type {string} */ style) {
  const s = SHAPES[style];
  return s ? KEYS[s.indexOf(Math.max(...s))] : null;
}

/** a share for a simulated game: who of a line-up gets a goal, an assist, a save (1 = as the game has it) */
const weight = (/** @type {number} */ offset, /** @type {number} */ per) => Math.max(0.2, Math.exp((offset || 0) * per));

const api = { KEYS, SHAPES, MAX, GROWN_MAX, EDITED, WORLD, OVERALL, RATED, clean, range, shift, nameKey, refKey, worldOf, overallOf, hash, totalsOf, leagueTable, percentile, playedShape, shapeOf, valuesOf, grow, mainOf, weight };
if (typeof module !== "undefined" && module.exports) module.exports = api;
// in the game window the files of a plugin share its ctx (there is no require there): ui.js finds this module there
if (typeof ctx === "object" && ctx) ctx.attributesModel = api;
