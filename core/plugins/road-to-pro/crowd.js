"use strict";

/**
 * The people of the big Discord who are on no list yet. Ranked knows the pros and the best one or two thousand unknown
 * players by name; the places below them ("#39,430") are only worked out from a curve. This gives every one of those places
 * a person: always the same one in the same career, made when somebody looks, and never written into the save.
 *
 * A member is a number from 0 to size-1. The best come first, so a rank is a run of numbers, and a list of a rank is sorted
 * without sorting. Pure functions; the main process, Node (tests) and the game window (ctx.roadCrowd) use the same file.
 */

const Ranks = typeof require === "function" ? require("./ranks") : ctx.roadRanks;

function hash(str) {
  let v = 2166136261;
  const s = String(str);
  for (let i = 0; i < s.length; i++) v = Math.imul(v ^ s.charCodeAt(i), 16777619);
  v ^= v >>> 15;
  v = Math.imul(v, 2246822519);
  return (v ^ (v >>> 13)) >>> 0;
}
/** numbers from 0 to 1, always the same ones for the same key */
function rng(key) {
  let a = hash(key);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** one number from 0 to 1 for a member and a question about him */
const roll = (seed, i, what) => {
  let v = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(what + 7, 0x85ebca6b), 0xc2b2ae35);
  v ^= v >>> 15;
  v = Math.imul(v, 0x27d4eb2f);
  return ((v ^ (v >>> 13)) >>> 0) / 4294967296;
};

// ------------------------------------------------------------------ names

/** what thrown together syllables must never spell (the same check as ranked/world.js) */
const RUDE = /(?<![dg])r[a4]pe(?!x)|raping|n[i1]g(?!h)|f[a4]g|kys|p[e3]d[o0]|cum|nazi|anus|cunt|slut|whore|hitl|kike|coon|chink|t[a4]rd|porn|dick|cock|penis|\bsex/i;
const SYL = "ka zo ri vex lu mi dra no sy kai ze ta ro fy jin ak el ny va sk ly ty ar go ix pe ru sha mo zy ha be lo fi dex nu ra vo ky en re so da ma te ne vi sa ko ja".split(" ");
const WORD = (
  "flick ghost nova pixel turbo drift frost echo rapid volt blaze orbit zenith comet rogue aero static vortex spark lunar kinetic rift halo neon storm shadow apex mirage cipher pulse " +
  "saber fable glide hyper jolt karma lynx mako nimbus onyx polar quartz raven slate tempo umbra vapor whiskey yonder zephyr amber birch cobalt dusty ember falcon gizmo harbor indigo jasper " +
  "kettle lemon mango noodle otter pickle quiver rocket salty toast ultra velvet waffle yeti zigzag acorn biscuit cactus domino eclipse feather gravel hazel igloo jungle koala lotus marble " +
  "nugget olive pepper quill rusty sunny tundra urchin violet walnut boost corner bumper ceiling dribble garage hitbox kickoff pinch redirect reset save striker wheel wave dash demo post"
).split(" ");
const FIRST = (
  "leo max noah emil liam finn jonas lukas theo hugo nils oskar milan jan tom ben sam alex chris nick luca marco diego mateo bruno tiago rafa pedro enzo louis jules remi axel antoine " +
  "jack harry ollie alfie mason logan tyler kyle dylan evan cole ryan zach owen omar ali yusuf karim sami tarek ivan pavel kuba filip adam igor nico simon david daniel gabe elias anton " +
  "viktor felix mila lena nora sofi emma lina maja zoe eva ines"
).split(" ");
const PRE = ["its", "not", "real", "im", "the", "lil", "mr", "just", "ok", "hey"];
const TAIL = ["x", "z", "_rl", "rl", "y", "o", "7", "99", "2s", "gg", "tv", "fn", "jr", "1k", "k", "er", "ix", "on", "_", "v2"];
const TAILS = [...TAIL, ...SYL];
const END = ["", "x", "_", "rl", "z", "1", "xd", "77", "tv"];
const SEP = ["", "_", "."];
const WAYS = 49999; // (a prime: every number of a style is another name)
const SPACE = WAYS * 100;

function spell(k) {
  const style = k % 100;
  let j = Math.floor(k / 100);
  const take = (list) => {
    const x = list[j % list.length];
    j = Math.floor(j / list.length);
    return x;
  };
  const num = (n) => {
    const x = j % n;
    j = Math.floor(j / n);
    return x;
  };
  if (style < 22) return take(SYL) + take(SYL) + take(SYL);
  if (style < 36) return take(SYL) + take(SYL) + take(TAIL);
  if (style < 53) {
    const w = take(WORD), n = num(90) + 10, c = num(5);
    return w + (c === 0 ? "_" : c === 1 ? "." : c === 2 ? "x" : c === 3 ? "rl" : "") + n;
  }
  if (style < 66) return take(WORD) + take(SEP) + take(WORD);
  if (style < 79) {
    const f = take(FIRST), c = String.fromCharCode(97 + num(26)), y = num(26);
    return f + c + (y === 25 ? "" : y > 12 ? "0" + (y - 13 || "0") : y + 10);
  }
  if (style < 88) {
    const p = take(PRE), w = take(WORD);
    return p + w + take(TAILS);
  }
  return take(SYL) + take(WORD) + take(END);
}

// ------------------------------------------------------------------ who there is

/** the ranks of the big server, best first. share: of everybody; bend: how many more stand at the lower end */
const GROUPS = [
  { id: "ssl", lo: 1861, hi: 1990, share: 0.018, bend: 2.6 },
  { id: "gc", lo: 1435, hi: 1859, share: 0.222, bend: 1.7 },
  { id: "champ", lo: 1075, hi: 1434, share: 0.34, bend: 1.15 },
  { id: "dia", lo: 835, hi: 1074, share: 0.322, bend: 0.9 },
  { id: "plat", lo: 655, hi: 834, share: 0.098, bend: 0.8 },
];
const SIZE = 38600;
const REGIONS = [["eu", 0.38], ["na", 0.27], ["sam", 0.1], ["mena", 0.08], ["oce", 0.06], ["apac", 0.07], ["ssa", 0.04]];
const groupIdOf = (m) => {
  const v = Number(m.mmr) || Number(m.mmr2) || 0;
  return m.pro ? "pro" : m.semi || v >= 1860 ? "ssl" : v >= 1435 ? "gc" : v >= 1075 ? "champ" : v >= 835 ? "dia" : "plat";
};

/** @param {string} key the career: the same key gives the same people */
function make(key) {
  const seed = hash("crowd:" + key) | 0;
  const size = SIZE + Math.floor(roll(seed, 1, 90) * 1800);
  const step = 2 * Math.floor(roll(seed, 2, 90) * 200000) + 300007, from0 = Math.floor(roll(seed, 3, 90) * SPACE);
  const good = (n) => n % 2 && n % 5 && n % WAYS; // shares no factor with SPACE: a name hardly ever comes twice
  let walk = step;
  while (!good(walk)) walk += 2;
  let at = 0;
  const groups = GROUPS.map((g, k) => {
    const n = k === GROUPS.length - 1 ? size - at : Math.round(size * g.share), from = at;
    at += n;
    return { ...g, from, to: at, size: n };
  });

  const small = (i) => {
    let k = (i * walk + from0) % SPACE, s = spell(k);
    for (let n = 1; RUDE.test(s) && n < 9; n++) s = spell((k = (k + size * walk) % SPACE));
    return s;
  };
  const name = (i) => {
    const s = small(i);
    const c = roll(seed, i, 1);
    return c < 0.62 ? s : c < 0.96 ? s.charAt(0).toUpperCase() + s.slice(1) : s.toUpperCase();
  };
  const groupAt = (i) => groups.find((g) => i < g.to) || groups[groups.length - 1];
  const mmrAt = (i) => {
    const g = groupAt(i), q = (i - g.from + 0.5) / g.size;
    return Math.round(g.lo + (g.hi - g.lo) * Math.pow(1 - q, g.bend));
  };
  const regionAt = (i) => {
    let x = roll(seed, i, 2);
    for (const [id, share] of REGIONS) if ((x -= share) < 0) return id;
    return "eu";
  };
  /** six people keep order, some look for players for a team */
  const roleAt = (i) => {
    if (i < groups[1].from || i >= groups[3].from) return null;
    const x = (i - groups[1].from) % 3607;
    return x === 611 ? "mod" : x % 601 === 42 ? "coach" : null;
  };
  /** a member in full, as the page and the rules know one */
  function member(i) {
    if (!(i >= 0 && i < size)) return null;
    const mmr2 = mmrAt(i), g = groupAt(i), u = (n) => roll(seed, i, n);
    const mmr3 = Math.max(560, mmr2 + Math.round(u(3) * 110 - 75)), mmr1 = Math.max(400, Math.round(mmr2 * (0.64 + u(4) * 0.11)));
    const peak = (v, n) => v + Math.round(Math.pow(u(n), 2) * 110);
    const peak2 = peak(mmr2, 5), peak3 = peak(mmr3, 6), nm = name(i), six = Ranks.rankInfo;
    return {
      id: "c:" + i, crowd: true, name: nm, region: regionAt(i), mmr: mmr2, mmr1, mmr2, mmr3, peak1: peak(mmr1, 7), peak2, peak3, peakMmr: Math.max(peak2, peak3), peakMode: peak3 > peak2 ? "3v3" : "2v2",
      pro: false, semi: g.id === "ssl", club: null, sixRank: null, role: roleAt(i), status: u(8) < 0.5 ? "Online" : u(8) < 0.75 ? "Playing Rocket League" : "Idle",
      rank1Short: six(mmr1, 1).short, rank2Short: six(mmr2, 2).short, rankShort: six(mmr2, 2).short, rank3Short: six(mmr3, 3).short, rank2Full: six(mmr2, 2).full, rank3Full: six(mmr3, 3).full, rankFull: six(mmr2, 2).full,
    };
  }

  /** everybody's name in small letters, made with the first search and kept */
  let low = null;
  const names = () => {
    if (low) return low;
    low = new Array(size);
    for (let i = 0; i < size; i++) low[i] = small(i);
    return low;
  };
  /** the first `most` people with q in their name: those it begins with first. skip(small name): on another list already */
  function search(q, most = 50, skip = null) {
    const x = String(q || "").trim().toLowerCase();
    if (!x) return [];
    const list = names(), first = [], later = [];
    for (let i = 0; i < list.length && first.length < most; i++) {
      const at = list[i].indexOf(x);
      if (at < 0 || (at && later.length >= most) || (skip && skip(list[i]))) continue;
      (at ? later : first).push(i);
    }
    return [...first, ...later].slice(0, most).map(member);
  }
  const find = (who) => {
    const i = names().indexOf(String(who || "").toLowerCase());
    return i < 0 ? null : member(i);
  };
  return { key, seed, size, groups, name, member, search, find, regionAt, mmrAt, roleAt };
}

/** the crowd of a career; only the last one is kept in memory */
let kept = null;
const of = (key) => (kept && kept.key === key ? kept : (kept = make(key)));

module.exports = { of, hash, rng, RUDE, GROUPS, groupIdOf };
if (typeof ctx === "object" && ctx) ctx.roadCrowd = module.exports;
