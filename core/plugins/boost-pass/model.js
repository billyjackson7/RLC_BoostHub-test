"use strict";

/**
 * The Boost Pass, its rules without the game: levels and XP, what each level holds, the missions, what a match is worth.
 *
 * Every season has a pass of 40 levels: 12 rewards for everybody, 28 more for who buys it with career money (never real
 * money). After level 40 it goes on without an end. A season's theme decides our own decals and which of Rocket League's
 * items come first; what somebody has already never comes again.
 */

const LEVELS = 40;
/** what the way to the next level takes: a little more each time */
const need = (level) => (level >= LEVELS ? 1200 : 600 + 20 * level);
/** all the XP a level takes from nothing */
function total(level) {
  let n = 0;
  for (let i = 0; i < level; i++) n += need(i);
  return n;
}
/** { level, into, need } of so much XP; levels after the last one count on */
function at(xp) {
  let left = Math.max(0, Math.floor(Number(xp) || 0)), level = 0;
  while (left >= need(level)) (left -= need(level)), level++;
  return { level, into: left, need: need(level) };
}

// ------------------------------------------------------------------ what a level holds

/**
 * [level, free, kind, what]: "item" slot and grade; "for" a decal of Rocket League's for the pass's first or second car;
 * "drop" its grade; "money" a share of the pass's price; "still", "moving" our own decals; "season" one of the season's
 * own two drops, "static" or "animated".
 */
const TRACK = [
  [1, 0, "item", "body", "rare", 1], [2, 1, "item", "boost", "rare"], [3, 0, "item", "finish", "very-rare"], [4, 0, "item", "wheels", "very-rare"],
  [5, 1, "drop", "rare"], [6, 0, "money", 0.15], [7, 0, "item", "trail", "very-rare"], [8, 0, "for", 1, "very-rare"],
  [9, 1, "item", "antenna", "rare"], [10, 0, "still"], [11, 0, "item", "wheels", "import"], [12, 1, "money", 0.1],
  [13, 0, "item", "engine", "rare"], [14, 0, "item", "boost", "import"], [15, 1, "drop", "very-rare"], [16, 0, "item", "topper", "import"],
  [17, 0, "drop", "import"], [18, 1, "item", "wheels", "very-rare"], [19, 0, "money", 0.2], [20, 0, "item", "body", "import", 2],
  [21, 1, "item", "trail", "import"], [22, 0, "for", 2, "import"], [23, 0, "item", "anthem", "very-rare"], [24, 0, "item", "finish", "exotic"],
  [25, 1, "season", "static"], [26, 0, "item", "wheels", "exotic"], [27, 0, "item", "boost", "exotic"], [28, 1, "drop", "import"],
  [29, 0, "money", 0.25], [30, 0, "moving"], [31, 0, "item", "trail", "exotic"], [32, 1, "item", "topper", "very-rare"],
  [33, 0, "item", "wheels", "black-market"], [34, 0, "drop", "exotic"], [35, 1, "money", 0.15], [36, 0, "item", "goal", "exotic"],
  [37, 0, "money", 0.4], [38, 1, "item", "boost", "black-market"], [39, 0, "item", "goal", "black-market"], [40, 0, "season", "animated"],
];
const step = (level) => TRACK[level - 1] || null;
/** after the last level: a drop or money every time, something bigger every fifth */
const bonus = (level) => ((level - LEVELS) % 5 === 0 ? { kind: "drop", grade: "import" } : (level - LEVELS) % 2 ? { kind: "money", share: 0.05 } : { kind: "drop", grade: "uncommon" });

/** which of Rocket League's items belong to a theme: words of their package names, which are English in every language */
const WORDS = {
  nature: /leaf|leaves|tree|wood|forest|flower|floral|petal|rose|bee|honey|wolf|fox|bear|deer|animal|jungle|vine|mushroom|butterfl|bamboo|sakura|blossom|frog|snake|bird|camo/i,
  space: /star|galax|planet|nebula|cosm|space|orbit|moon|lunar|alien|ufo|astro|comet|meteor|solar|eclipse|rocket|saturn|neutron|void|singular/i,
  ocean: /fish|shark|water|wave|bubble|ocean|sea|aqua|tide|pirate|anchor|octop|kraken|shell|coral|whale|surf|hydro|jelly|trident/i,
  volcano: /fire|flame|lava|inferno|hell|burn|ember|magma|heat|blaze|dragon|phoenix|ignite|volcan|molten|hot/i,
  arctic: /ice|frost|snow|cold|frozen|winter|glacier|penguin|polar|crystal|flake|chill|arctic|yeti|freez/i,
  neon: /neon|cyber|holo|glitch|synth|laser|circuit|digital|tron|grid|electr|volt|pulse|city|tokyo|equal|disco|retro/i,
  desert: /sand|desert|cactus|pharaoh|egypt|pyramid|scarab|gold|sun|western|cowboy|bandit|dust|camel|mummy|ankh|rattle/i,
  arcade: /pixel|8bit|arcade|game|joystick|block|coin|heart|power|retro|robot|dice|toy|voxel|cube|tetra|bit/i,
  legends: /dragon|knight|sword|samurai|viking|rune|king|crown|wizard|myth|zeus|spartan|ninja|skull|ghost|demon|angel|phoenix|hero|titan|shield/i,
  racing: /rac|carbon|turbo|drift|stripe|checker|speed|nitro|tire|sport|engine|track|formula|trophy|champion|spinner|rally|pit/i,
};

/**
 * One item for a level. pool: [{ id, slot, grade, name, asset, bodies }], not: ids that are taken, rnd: 0..1. The theme's
 * come first, then any; the grade asked for, then the nearest one.
 */
const GRADES = ["uncommon", "rare", "very-rare", "import", "exotic", "black-market"];
function pick(pool, { slot, grade, body = 0, theme = "", not, rnd, wears = null }) {
  const words = /** @type {Record<string, RegExp>} */ (WORDS)[theme];
  const at0 = GRADES.indexOf(grade);
  const all = pool.filter((x) => x.slot === slot && !not.has(x.id) && (!body || (x.bodies || []).includes(body)));
  if (slot === "body") return carFor(pool, all, rnd, wears);
  const order = [...GRADES].sort((a, b) => Math.abs(GRADES.indexOf(a) - at0) - Math.abs(GRADES.indexOf(b) - at0) || GRADES.indexOf(b) - GRADES.indexOf(a)).map((g) => all.filter((x) => x.grade === g));
  const list = order.find((l) => l.length);
  if (!list) return null;
  const near = words ? list.filter((x) => words.test(String(x.asset || "") + " " + String(x.name || ""))) : [];
  const from = (near.length ? near : list).slice().sort((a, b) => a.id - b.id);
  return from[Math.min(from.length - 1, Math.floor(rnd() * from.length))];
}
/** a car for the pass: one with decals of its own (four and more, else the most there are) that wears ours too */
function carFor(pool, cars, rnd, wears) {
  const count = (id) => pool.reduce((s, x) => s + (x.slot === "decal" && (x.bodies || []).includes(id) ? 1 : 0), 0);
  const all = cars.map((x) => ({ x, n: count(x.id) })).sort((a, b) => b.n - a.n || a.x.id - b.x.id);
  const rich = all.filter((c) => c.n >= 4), from = (rich.length ? rich : all.slice(0, 12)).map((c) => c.x);
  let first = null;
  for (let i = 0; from.length && i < 8; i++) {
    const got = from.splice(Math.min(from.length - 1, Math.floor(rnd() * from.length)), 1)[0];
    if (!wears || wears(got.id)) return got;
    first = first || got;
  }
  return first;
}

// ------------------------------------------------------------------ XP

const XP = {
  series: 110, seriesWin: 150, // a series in Rocket League, and won
  ranked: 55, rankedWin: 45,
  title: 500,
  goal: 250, // a weekly training goal
  first: 120, // the first win of a career day
  sim: 0.3, // a series that was simulated: so much of it
  rankedDay: 8, // after so many ranked matches on a career day the rest counts a third
};
const STREAK = { each: 0.1, most: 0.5 };
/** wins in a row are worth more, up to half again */
const streakBonus = (n) => Math.min(STREAK.most, Math.max(0, n - 1) * STREAK.each);
const PREMIUM = 0.15;
const PACE = { short: 1.5, normal: 1, long: 0.7 };
/** somebody who is behind the season gets tailwind: from 4 levels on half again, from 10 on twice as much */
function wind(level, share) {
  const behind = Math.min(1, Math.max(0, share)) * LEVELS - level;
  return behind >= 10 ? 1 : behind >= 4 ? 0.5 : 0;
}
/** { xp, parts: [{ why, n }] }. what: base XP with its reason; more: { streak, premium, wind, pace } */
function worth(what, more = {}) {
  const parts = what.filter((x) => x.n > 0).map((x) => ({ why: x.why, n: Math.round(x.n) }));
  const base = parts.reduce((a, x) => a + x.n, 0);
  for (const [why, k] of [["streak", streakBonus(more.streak || 0)], ["wind", more.wind || 0], ["premium", more.premium ? PREMIUM : 0]]) if (/** @type {number} */ (k) > 0) parts.push({ why: String(why), n: Math.round(base * /** @type {number} */ (k)) });
  const pace = /** @type {Record<string, number>} */ (PACE)[more.pace] || 1;
  return { xp: Math.round(parts.reduce((a, x) => a + x.n, 0) * pace), parts };
}

// ------------------------------------------------------------------ missions

/**
 * What can be asked. on: what counts it up (tell() below), n: how often, by how hard; xp by how long it takes. A mission
 * only comes when the career can do it: need "club" a club or a team, "ranked" the ranked plugin, "training" weekly goals.
 */
const MISSIONS = [
  { id: "series-play", on: "series", n: [2, 3, 4], xp: [250, 350, 450], need: "club" },
  { id: "series-win", on: "seriesWin", n: [1, 2, 3], xp: [250, 400, 550], need: "club" },
  { id: "series-sweep", on: "sweep", n: [1, 1, 2], xp: [350, 350, 550], need: "club" },
  { id: "ranked-play", on: "ranked", n: [3, 5, 8], xp: [250, 350, 500], need: "ranked" },
  { id: "ranked-win", on: "rankedWin", n: [2, 4, 6], xp: [250, 400, 550], need: "ranked" },
  { id: "ranked-1v1", on: "ranked1", n: [2, 3, 4], xp: [250, 350, 450], need: "ranked" },
  { id: "ranked-2v2", on: "ranked2", n: [2, 3, 5], xp: [250, 350, 450], need: "ranked" },
  { id: "ranked-3v3", on: "ranked3", n: [2, 3, 5], xp: [250, 350, 450], need: "ranked" },
  { id: "streak", on: "streak", n: [2, 3, 4], xp: [300, 450, 600], best: true },
  { id: "any-win", on: "win", n: [2, 4, 6], xp: [250, 400, 550] },
  { id: "training", on: "goal", n: [1, 2, 2], xp: [250, 400, 400], need: "training" },
  { id: "days", on: "winDay", n: [2, 3, 4], xp: [300, 400, 500] },
];
/** the season's own: open from the first day, no hurry */
const SEASON = [
  { id: "s-series", on: "seriesWin", n: 15, xp: 1500, need: "club" }, { id: "s-ranked", on: "rankedWin", n: 30, xp: 1500, need: "ranked" },
  { id: "s-title", on: "title", n: 1, xp: 1500, need: "club" }, { id: "s-streak", on: "streak", n: 5, xp: 1200, best: true },
  { id: "s-weekly", on: "weekly", n: 20, xp: 1500 }, { id: "s-wins", on: "win", n: 50, xp: 2000 },
];
const PER_WEEK = 3;
/** a week's missions, three different things; hard: 0 to 2, by what somebody does (moves()) */
function week(can, rnd, hard = 1, not = []) {
  const list = MISSIONS.filter((m) => (!m.need || can[m.need]) && !not.includes(m.id));
  const out = [];
  while (out.length < PER_WEEK && list.length) {
    const m = list.splice(Math.floor(rnd() * list.length), 1)[0];
    // no two that the same match counts for in the same way
    for (let i = list.length - 1; i >= 0; i--) if (list[i].id.split("-")[0] === m.id.split("-")[0] && list.length > PER_WEEK - out.length) list.splice(i, 1);
    const k = Math.min(2, Math.max(0, hard + (out.length - 1)));
    out.push({ id: m.id, n: 0, of: m.n[k], xp: m.xp[k], done: false });
  }
  return out;
}
const season = (can) => SEASON.filter((m) => !m.need || can[m.need]).map((m) => ({ id: m.id, n: 0, of: m.n, xp: m.xp, done: false }));
const ruleOf = (id) => MISSIONS.find((m) => m.id === id) || SEASON.find((m) => m.id === id) || null;
/** something happened: { seriesWin: 1, win: 1, streak: 3 }. Counts it for every open mission; returns the ones done now */
function tell(missions, what) {
  const done = [];
  for (const m of missions) {
    const rule = ruleOf(m.id);
    const n = rule && !m.done ? Number(what[rule.on]) || 0 : 0;
    if (!n) continue;
    m.n = Math.min(m.of, rule.best ? Math.max(m.n, n) : m.n + n);
    if (m.n >= m.of) (m.done = true), done.push(m);
  }
  return done;
}
/** next week as hard as this one was: all done -> harder, none -> easier */
const moves = (hard, missions) => (!missions.length ? hard : missions.every((m) => m.done) ? Math.min(2, hard + 1) : missions.some((m) => m.done) ? hard : Math.max(0, hard - 1));

// ------------------------------------------------------------------ the season, the price

/**
 * About two weeks of a starting pro's wage (inventory/README.md), five times that for a club's budget. Who earns more pays
 * two weeks of their own wage, at most eight times the price: the money on the pass is a share of it and grows with it.
 */
const PRICE = 2500;
const priceIn = (eco, wage = 0) => {
  const base = PRICE * (eco.scale || 1) * (eco.manager ? 5 : 1), n = eco.manager ? base : Math.min(base * 8, Math.max(base, 2 * (Number(wage) || 0)));
  return Math.round(n / 100) * 100;
};
const moneyOf = (price, share) => Math.max(10, Math.round((price * share) / 10) * 10);

const DAY = 864e5;
const ms = (d) => Date.parse(String(d || "").slice(0, 10) + "T00:00:00Z");
function weekKey(date) {
  const t = ms(date);
  return Number.isFinite(t) ? new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * DAY).toISOString().slice(0, 10) : "";
}
/** how much of the season is over (0..1) and how many days are left, by the season's last event; without one: a year */
function progress(start, today, events) {
  const ends = (events || []).map((e) => ms(e && (e.endDate || e.startDate))).filter((t) => Number.isFinite(t) && t >= ms(start));
  const from = ms(start), now = ms(today), to = Math.max(from + 120 * DAY, ends.length ? Math.max(...ends) : from + 330 * DAY);
  if (!Number.isFinite(from) || !Number.isFinite(now)) return { share: 0, days: null };
  return { share: Math.min(1, Math.max(0, (now - from) / (to - from))), days: Math.max(0, Math.round((to - now) / DAY)) };
}
/**
 * Every theme has two drops of its own: "static" holds its decals that stand still, "animated" the ones that move, and
 * nothing else ever. Each is as likely as the next, and what somebody has does not come again.
 */
const KINDS = ["static", "animated"];
const dropPool = (designs, theme, kind, owns) => designs.filter((d) => d.theme === theme && d.anim === (kind === "animated") && !owns(d.key)).map((d) => d.key);
const draw = (pool, rnd) => (pool.length ? pool[Math.min(pool.length - 1, Math.floor(rnd() * pool.length))] : null);
/**
 * The drops of earlier seasons stay to be had: every fifth level after the last one holds one of them, in turn through the
 * themes somebody has seen, first the still one, then the moving one. null: this is their first season
 */
function earlier(level, past) {
  const n = (level - LEVELS) / 5 - 1;
  if (!(level > LEVELS) || !Number.isInteger(n) || !past || !past.length) return null;
  return { kind: "season", theme: past[Math.floor(n / 2) % past.length], grade: KINDS[n % 2] };
}

module.exports = { LEVELS, TRACK, GRADES, WORDS, XP, PREMIUM, PACE, STREAK, MISSIONS, SEASON, PER_WEEK, need, total, at, step, bonus, pick, worth, wind, streakBonus, week, season, ruleOf, tell, moves, priceIn, moneyOf, weekKey, progress, KINDS, dropPool, earlier, draw };
