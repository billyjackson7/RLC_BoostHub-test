"use strict";

/**
 * Plays made-up hosted tournaments from the announcement to the final account, without the game, and shows what they
 * cost and bring: for tuning the numbers in core/plugins/tournaments (logic.js, big.js).
 *
 *   node scripts/tournament-balance.js [how many per size, 50] [--all]
 *
 * Prints a table for the pull request (real dollars). --all adds the sizes that were there before.
 */

const E = require("../core/plugins/ewc/engine");
const T = require("../core/plugins/tournaments/logic");
const { addDays } = E.dates;

const COUNT = Number(process.argv[2]) || 50;
const REGIONS = { eu: 40, na: 34, sam: 22, mena: 20, oce: 16, apac: 18, ssa: 14 };

/** hosts: followers and money; `renown` is what logic.js reputation says for them */
const HOSTS = [
  { name: "small", followers: 30000, money: 3e6 },
  { name: "known", followers: 300000, money: 2e7 },
  { name: "star", followers: 2000000, money: 1e8 },
  { name: "legend", followers: 12000000, money: 5e8 },
];

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s) => [...String(s)].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

function career(host) {
  const teams = [];
  const players = [];
  const ranking = {};
  for (const [region, n] of Object.entries(REGIONS))
    for (let i = 0; i < n; i++) {
      const id = teams.length + 1;
      const t = { id, name: `${region.toUpperCase()} ${i + 1}`, abbrev: `${region[0]}${i}`, region, playerIds: [], budget: 1e6, followers: Math.round((region === "eu" || region === "na" ? 420000 : 200000) * Math.pow(0.86, i) + 4000) };
      for (let k = 0; k < 3; k++) {
        const pid = players.length + 1;
        players.push({ id: pid, name: `P${pid}`, teamId: id, rating: 90 - i * 0.8 - k, form: 0, followers: 1000 });
        t.playerIds.push(pid);
      }
      ranking[id] = 1000 - i * 20;
      teams.push(t);
    }
  // the host's club: in the middle of the ranking
  const own = teams[12];
  Object.assign(own, { followers: host.followers, budget: host.money });
  return { mode: "manager", season: 1, currentDate: "2026-02-01", userTeamId: own.id, teams, players, ranking, regions: [], events: [{ id: 1, kind: "worlds", name: "Worlds", startDate: "2026-12-01", endDate: "2026-12-06" }], fixtures: [], nextId: 1, wallet: { balance: 0 }, inbox: [] };
}

/**
 * One tournament from the announcement to the account: { t, state, data, env } or { error, warnings }.
 * more: { fx, env, ctx } in place of ours, day(t, state, data, env) after each day (the tests use them)
 */
function play(host, cfg, seed, more = {}) {
  const state = career(host);
  const data = T.newData();
  const own = state.teams.find((t) => t.id === state.userTeamId);
  const say = (x, v) => T.fill(typeof x === "string" ? x : x.en, v);
  const none = () => null;
  const fx = {
    say, money: (n) => `$${n}`, date: (d) => d, ordinal: String, stage: String, format: () => "",
    canPay: (a) => own.budget >= a, pay: (a) => ((own.budget += a), true),
    mail: none, news: none, post: none, remember: none, relate: none, fans: none, note: none, prize: none, hostLoad: none, hostFame: none, wonOwn: none, board: none, host: { name: own.name },
  };
  const rand = (key) => random(hash(key) + seed * 7919);
  const cands = T.candidates(state, cfg.teamSize || 3);
  const map = new Map(cands.map((c) => [c.id, c]));
  const env = {
    fx, rand, scale: 1, sponsorMails: false, internal: () => true,
    info: () => ({ cands: () => cands, cand: (id) => map.get(id) || null, name: (id) => (map.get(id) || {}).name || "?", card: (id) => ({ id }), rel: () => 0, hostFollowers: host.followers, hostRegion: "eu", busy: () => null, lineup: () => [], budget: () => own.budget, manager: true }),
    simulate: (t, s) => {
      const need = (s.bestOf + 1) / 2;
      const p = 1 / (1 + Math.exp((map.get(s.teamB).level - map.get(s.teamA).level) / 6));
      const win = rand(`${t.id}:${s.id}`)() < p;
      return { winner: win ? s.teamA : s.teamB, score: win ? [need, 0] : [0, need] };
    },
    mark: () => ({}),
    ...more.env,
  };
  Object.assign(fx, more.fx);
  const ctx = { state, cands, today: state.currentDate, calendar: [], scale: 1, easy: false, hostFollowers: host.followers, hostRegion: "eu", hostName: own.name, ownId: own.id, career: "manager", ownTours: [], rand: rand("plan"), funds: own.budget, renown: T.reputation({ followers: host.followers, rankPct: 0.9 }).rep, official: null, ...more.ctx };
  const r = T.announce(state, data, Object.assign({ startDate: "2026-03-01" }, cfg), ctx, env);
  if (!r.ok) return { error: r.error, state };
  // the user takes every big brand that comes
  for (let i = 0; i < 80 && data.list.length && !["done", "cancelled"].includes(r.tournament.status); i++) {
    state.currentDate = addDays(state.currentDate, 1);
    T.daily(state, data, env);
    for (const s of r.tournament.sponsors) if (s.status === "offered") T.answerSponsor(state, data, r.id, s.id, true);
    T.progress(state, data, env);
    if (more.day) more.day(r.tournament, state, data, env);
  }
  return { t: r.tournament, state, data, env };
}

const KINDS = ["hall", "arena", "bigarena", "dome", "stadium"];
const FORMATS = [{ type: "se", third: true }, { type: "swiss", wins: 3, losses: 3, playoff: "se" }, { type: "groups", groups: 4, advance: 2, playoff: "se" }];
const bo = { groups: 3, swiss: 3, playoffs: 5, semi: 7, final: 7, qualifier: 1 };

/** a made-up plan of this size: a prize pool, a venue and a production like a host with that name would pick */
function plan(size, quali, host, seed) {
  const r = random(seed * 31 + size + (quali || 0));
  const pick = (a) => a[Math.floor(r() * a.length)];
  const lan = r() < 0.7;
  const level = HOSTS.indexOf(host);
  const kind = KINDS[Math.min(4, Math.max(0, level + Math.floor(r() * 3) - 1))];
  const region = pick(["eu", "eu", "na", "mena", "apac", "sam"]);
  const format = pick(FORMATS);
  const base = [40000, 250000, 1500000, 6000000][level] * (0.5 + 1.5 * r()) * Math.sqrt(size / 32);
  const cfg = { preset: pick(["major", "worlds", "custom"]), size, format, bo, lan, production: pick(["basic", "pro", "premium"]), dist: "balanced", ...(quali ? { quali } : {}), ...(lan ? { site: `${region}-${kind}` } : {}) };
  cfg.prize = Math.max(T.minPrize(T.normalize(cfg).cfg, 1), Math.round(base / 1000) * 1000);
  return cfg;
}

/** what the planning window forecasts for a plan: the share of its costs that is left over (the middle of the forecast) */
const clubs = new Map(); // the same made-up career every time: its clubs are listed once per host
function forecast(host, cfg) {
  const key = `${host.name}:${cfg.teamSize || 3}`;
  if (!clubs.has(key)) clubs.set(key, T.candidates(career(host), cfg.teamSize || 3));
  const cands = clubs.get(key);
  const c = T.normalize(cfg).cfg;
  const field = cands.slice(0, c.size);
  const days = T.schedule(c, c.size).days;
  const eco = T.economics(c, { field, hostRegion: "eu", hostFollowers: host.followers, scale: 1, days, lead: 28 });
  return { share: eco.netExp / Math.max(1, eco.cost), deposit: eco.deposit };
}

/**
 * A host who plans well: draws up six big plans, looks at each with its prize pool, half and a quarter of it, and takes
 * the one with the best forecast that leaves a fifth of the money.
 */
function goodPlan(size, quali, host, seed) {
  const list = [];
  for (let i = 0; list.length < 18 && i < 40; i++) {
    const cfg = plan(size, quali, host, seed * 100 + i);
    if (!T.BIG.isBig(T.normalize(cfg).cfg)) continue;
    for (const part of [1, 0.5, 0.25]) {
      const c = { ...cfg, prize: Math.max(T.minPrize(T.normalize(cfg).cfg, 1), Math.round((cfg.prize * part) / 1000) * 1000) };
      list.push({ cfg: c, f: forecast(host, c) });
    }
  }
  const can = list.filter((x) => x.f.deposit < host.money * 0.8).sort((x, y) => y.f.share - x.f.share);
  return (can[0] || list[0]).cfg;
}

const m = (n) => `${n < 0 ? "-" : ""}$${Math.abs(n) >= 1e6 ? (Math.abs(n) / 1e6).toFixed(2) + "M" : Math.round(Math.abs(n) / 1000) + "k"}`;
const avg = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

function table(title, rowsOf, only) {
  console.log(`\n${title}\n`);
  console.log("| | played | costs | income | result | worst | best | in the black | flops | incidents | big brands paid |");
  console.log("|---|---|---|---|---|---|---|---|---|---|---|");
  for (const [label, cfgOf] of rowsOf) {
    const done = [];
    const errors = {};
    for (let i = 0; i < COUNT; i++) {
      const host = only || HOSTS[i % HOSTS.length];
      const r = play(host, cfgOf(host, i + 1), i + 1);
      if (r.error || r.t.status !== "done") errors[r.error || r.t.status] = (errors[r.error || r.t.status] || 0) + 1;
      else done.push(r.t);
    }
    if (!done.length) {
      console.log(`| ${label} | 0 (${Object.entries(errors).map(([k, n]) => `${n} ${k}`).join(", ")}) | | | | | | | | | |`);
      continue;
    }
    const nets = done.map((t) => t.budget.net);
    const costs = done.map((t) => t.budget.forecast.cost + (t.mishaps ? t.mishaps.cost : 0));
    const brands = done.flatMap((t) => t.sponsors.filter((s) => s.big && s.status === "accepted"));
    console.log(`| ${label} | ${done.length}${Object.keys(errors).length ? ` (${Object.entries(errors).map(([k, n]) => `${n} ${k}`).join(", ")})` : ""} | ${m(avg(costs))} | ${m(avg(done.map((t, i) => nets[i] + costs[i])))} | ${m(avg(nets))} | ${m(Math.min(...nets))} | ${m(Math.max(...nets))} | ${nets.filter((n) => n > 0).length} | ${done.filter((t) => t.result.flop).length} | ${done.filter((t) => t.mishaps).length} | ${brands.filter((s) => s.met).length} of ${brands.length} |`);
  }
}

if (require.main === module) {
  const sizes = [[16], [32], [64], [96], [128], [32, 128], [64, 256], [128, 256], [128, 512]];
  table(`${COUNT} tournaments per size, four hosts in turn (30k, 300k, 2M and 12M followers)`, sizes.map(([n, q]) => [q ? `${q} teams, ${n} in the main event` : `${n} teams`, (h, i) => plan(n, q, h, i)]));
  for (const h of HOSTS) table(`planned well (the best forecast of six plans, each with three prize pools), ${h.name} (${h.followers.toLocaleString("en-US")} followers), ${COUNT} each`, sizes.map(([n, q]) => [q ? `${q} teams, ${n} in the main event` : `${n} teams`, (x, i) => goodPlan(n, q, x, i)]), h);
  table(`${COUNT} per venue kind, 32 teams, the same four hosts, $1M prize pool`, KINDS.map((k) => [k, (h, i) => ({ preset: "major", size: 32, format: FORMATS[1], bo, lan: true, site: `eu-${k}`, production: "pro", dist: "balanced", prize: 1000000, name: `x${i}` })]));
  // the same plan for one host after the other
  for (const h of HOSTS) table(`${h.name} (${h.followers.toLocaleString("en-US")} followers), ${COUNT} each`, [["32 teams, arena, $300k", () => ({ preset: "major", size: 32, format: FORMATS[1], bo, lan: true, site: "eu-bigarena", production: "pro", prize: 300000 })], ["128 teams online, $250k", () => ({ preset: "major", size: 128, format: FORMATS[0], bo, lan: false, production: "pro", prize: 250000 })], ["512 teams, stadium, $2M", () => ({ preset: "worlds", size: 128, quali: 512, format: FORMATS[0], bo, lan: true, site: "eu-stadium", production: "premium", prize: 2000000 })]], h);
  if (process.argv.includes("--all")) table("sizes and venues from before", [16, 32, 64].map((n) => [`${n} teams, plain arena`, () => ({ preset: "major", size: n, format: FORMATS[1], bo, lan: true, venue: "arena", production: "pro", dist: "balanced", prize: 300000 })]));
}

module.exports = { play, plan, goodPlan, career, HOSTS };
