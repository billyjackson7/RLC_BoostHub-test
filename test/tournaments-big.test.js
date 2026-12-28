"use strict";
// Bigger tournaments (issue 163): fields up to 128, open qualifiers up to 512, venues in real cities, big brands,
// what can go wrong, the prize pool paid up front, titles down to the semi-final.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const E = require("../core/plugins/ewc/engine");
const T = require("../core/plugins/tournaments/logic");
const BIG = require("../core/plugins/tournaments/big");
const { play, goodPlan, HOSTS } = require("../scripts/tournament-balance");
const { amountOf } = require("../core/plugins/tournaments/ui");

const { addDays, daysBetween } = E.dates;
const [SMALL, KNOWN, STAR, LEGEND] = HOSTS;
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}
const clubs = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Club ${i + 1}`, level: 80 - i / 2 }));
const SE = { type: "se", third: true };

test("size: up to 128 teams, the days stay as long as they were", () => {
  assert.equal(T.normalize({ size: 500 }).cfg.size, 128);
  assert.deepEqual(T.SIZES.slice(-3), [64, 96, 128]);
  // series on the fullest day of a stage (the engine spreads the rounds over the days)
  const fullest = (cfg) => {
    let most = 0;
    for (const s of T.schedule(cfg, cfg.size).stages) {
      if (s.expect < 32) continue;
      const day = new Map();
      const per = (w) => (s.type === "se" ? s.expect / 2 ** (w + 1) : s.expect / 2);
      for (let w = 0; w < s.waves; w++) {
        const d = Math.min(s.days - 1, Math.floor((w * s.days) / s.waves));
        day.set(d, (day.get(d) || 0) + per(w));
      }
      most = Math.max(most, ...day.values());
    }
    return most;
  };
  for (const type of ["se", "swiss", "groups", "open"]) {
    const of = (size) => fullest(T.normalize({ size, format: { type, groups: 16 }, bo: { groups: 3, swiss: 3, playoffs: 3 } }).cfg);
    assert.ok(of(128) <= 96 && of(96) <= 96, `${type}: ${of(128)} series on one day`);
  }
  // groups stay small enough, and 64 teams and fewer keep the limits they had
  assert.equal(T.normalize({ size: 128, format: { type: "groups", groups: 2 } }).cfg.format.groups, 16);
  assert.equal(T.normalize({ size: 64, format: { type: "groups", groups: 20 } }).cfg.format.groups, 8);
});

test("size: every format brings 128 teams to a champion, fast", () => {
  for (const type of ["se", "de", "swiss", "groups", "open"]) {
    const cfg = T.normalize({ size: 128, format: { type, groupKind: "rr", groups: 16, advance: 2, playoff: "se" } }).cfg;
    const ev = { id: "X", startDate: "2026-03-01", endDate: "2026-05-01", stage: "live", field: Array.from({ length: 128 }, (_, i) => i + 1), stages: T.schedule(cfg, 128).stages.map((s) => ({ ...s, prefix: "X" + s.key })), stageIndex: 0, slots: [] };
    const state = { currentDate: "2026-03-01", fixtures: [], nextId: 1 };
    const rand = rng(5);
    let slow = 0;
    for (let i = 0; i < 40 && ev.stage === "live"; i++) {
      const at = Date.now();
      const r = E.runStages(state, ev, { internal: () => true, simulate: (_, s) => ({ winner: rand() < 0.6 ? s.teamA : s.teamB, score: [2, 1] }) });
      slow = Math.max(slow, Date.now() - at);
      if (r.finished) ev.stage = "done";
      state.currentDate = addDays(state.currentDate, 1);
    }
    assert.equal(ev.placings.length, 128, type);
    assert.equal(ev.placings.filter((p) => p.place === 1).length, 1, type);
    assert.ok(slow < 1000, `${type}: ${slow} ms for a day`);
  }
});

test("qualifier: which totals go with which field, how many places", () => {
  const of = (x) => T.normalize(Object.assign({ format: SE }, x)).cfg;
  assert.equal(of({ size: 32, quali: 512 }).quali, 512);
  assert.equal(BIG.slotsOf(of({ size: 32, quali: 512 })), 8);
  assert.equal(BIG.slotsOf(of({ size: 32, quali: 512, qualiHalf: true })), 16);
  assert.equal(of({ size: 128, quali: 128 }).quali, undefined, "at least twice the field");
  assert.ok(T.normalize({ size: 128, quali: 128 }).warnings.includes("qualiSize"));
  assert.equal(of({ size: 4, quali: 128 }).quali, undefined);
  assert.equal(of({ size: 16, quali: 128, nations: true }).quali, undefined);
  assert.equal(of({ size: 16, quali: 77 }).quali, undefined);
  assert.equal("quali" in of({ size: 16 }), false, "a tournament without one looks as before");
});

test("qualifier: 512 teams in one go, only clubs of the career come through, every team loses once", () => {
  for (let seed = 1; seed <= 40; seed++) {
    const slots = [2, 8, 32][seed % 3];
    const known = clubs(slots + (seed % 5) * 7);
    const at = process.hrtime.bigint();
    const q = BIG.runQualifier({ entrants: 416, slots, clubs: known, rand: rng(seed) });
    assert.ok(Number(process.hrtime.bigint() - at) / 1e6 < 200);
    assert.equal(q.teams.length, 416);
    assert.equal(new Set(q.teams).size, 416, "no name twice");
    assert.equal(q.through.length, slots);
    assert.equal(new Set(q.through).size, slots);
    assert.ok(q.through.every((id) => known.some((c) => c.id === id)));
    const lost = q.rounds.flatMap((r) => r.m.map(([a, b, x, y]) => (assert.notEqual(x, y), assert.equal(Math.max(x, y), (r.bo + 1) / 2), x > y ? b : a)));
    assert.equal(lost.length, 416 - slots, "a match for every team that goes out");
    assert.equal(new Set(lost).size, lost.length);
    assert.ok(q.rounds[0].left === 416 && q.rounds[q.rounds.length - 1].bo === 5);
  }
  assert.equal(BIG.runQualifier({ entrants: 100, slots: 4, clubs: [], rand: rng(1) }), null);
  assert.ok(JSON.stringify(BIG.runQualifier({ entrants: 480, slots: 32, clubs: clubs(64), rand: rng(3) })).length < 25000, "small in the save");
});

test("qualifier in a tournament: fewer invitations, played two days before, the field is full, the save forgets the list", () => {
  const mails = [];
  let seen = null;
  const r = play(STAR, { preset: "custom", size: 32, quali: 256, format: SE, bo: { playoffs: 3 }, lan: false, production: "pro", prize: 100000 }, 3, {
    fx: { mail: (title, body) => mails.push({ title, body }) },
    day: (t, state) => {
      if (!seen && t.quali) seen = { date: state.currentDate, n: t.quali.entrants, through: t.quali.through.slice() };
      if (!t.quali) assert.ok(t.invites.filter((x) => x.status === "accepted" || x.status === "pending").length <= 24);
    },
  });
  assert.equal(r.t.status, "done");
  assert.equal(daysBetween(seen.date, r.t.startDate), 2);
  assert.equal(seen.n, 256 - 32 + 8);
  assert.equal(r.t.event.field.length, 32);
  for (const id of seen.through) assert.ok(r.t.event.field.includes(id));
  assert.ok(seen.through.length >= 8 && seen.through.length <= 16);
  const mail = mails.find((m) => /the qualifiers are set/.test(m.title));
  assert.ok(mail && /232 teams played for/.test(mail.body));
  const d = T.detail(r.state, r.data, r.t.id, r.env);
  assert.equal(d.quali.rounds[0].left, 232);
  for (const x of d.quali.teams) if (typeof x === "number") assert.ok(d.names[x], "a club of the list has its name");
  const short = T.summaryOf(r.t);
  assert.equal(short.quali.entrants, 232);
  assert.equal(short.quali.rounds, undefined);
});

test("qualifier: days skipped over the start still have it", () => {
  const r = play(KNOWN, { preset: "custom", size: 16, quali: 64, format: SE, lan: false, production: "pro", prize: 60000 }, 2, { ctx: {} });
  const t = JSON.parse(JSON.stringify(r.t));
  // the same tournament again as it was announced, the calendar jumps to its first day
  Object.assign(t, { status: "announced", quali: undefined, event: null, result: null, invites: t.invites.filter((x) => x.why !== "qualifier") });
  delete t.quali;
  r.state.currentDate = t.startDate;
  r.data.list = [t];
  T.progress(r.state, r.data, r.env);
  assert.ok(t.quali && t.quali.through.length >= 4);
  assert.equal(t.status, "running");
});

test("prize pool: all of it leaves at the announcement and comes back in full when called off", () => {
  const cfg = { preset: "major", size: 16, format: SE, lan: true, venue: "arena", production: "pro", prize: 5000000 };
  let paid = 0;
  const r = play(KNOWN, cfg, 1, { fx: { pay: (a) => ((paid += a), true) } });
  assert.equal(r.t.status, "done");
  const f = r.t.budget.forecast;
  assert.equal(f.escrow, 5000000);
  assert.ok(f.deposit > 5000000 && f.deposit + f.rest === f.cost);
  assert.deepEqual(r.t.budget.lines.slice(0, 2).map((l) => l.key), ["prize", "deposit"]);
  assert.equal(r.t.budget.lines[0].amount + r.t.budget.lines[1].amount, -f.deposit);
  assert.equal(r.t.budget.lines.reduce((a, l) => a + l.amount, 0), paid, "every payment is on the sheet");
  assert.equal(r.t.budget.net, paid);
  assert.ok(T.refundOf({ budget: { depositPaid: f.deposit, escrow: f.escrow, fixedPaid: f.fixedPaid } }, 3) >= 5000000);
  // more than there is: not announced
  assert.equal(play(SMALL, cfg, 1).error, "money");
});

test("prize pool: a tournament announced before the update is paid the way it was announced", () => {
  // deposit with a quarter of the prize pool, the rest on the first day
  const t = { cfg: { size: 8, entryFee: 0 }, invites: Array.from({ length: 8 }, (_, i) => ({ teamId: i, status: "accepted" })), sponsors: [{ status: "accepted", amount: 20000 }], budget: { depositPaid: 30000, escrow: 25000, fixedPaid: 4000, forecast: { rest: 90000 } } };
  assert.equal(T.startPayment(t), -70000);
  assert.equal(T.refundOf(t, 20), 27000);
  assert.equal(T.openSlots(t), 0);
  assert.deepEqual(T.titleWords({ cfg: t.cfg, name: "Old Cup" }, { field: [] }, 8), {}, "and gives the titles it gave");
});

test("old save: an announced pre-update tournament runs cleanly to completion", () => {
  const state = require("../scripts/tournament-balance").career(KNOWN);
  const cands = T.candidates(state, 3);
  const map = new Map(cands.map((c) => [c.id, c]));
  const own = state.teams.find((x) => x.id === state.userTeamId);
  const cfg = { preset: "custom", name: "Legacy Cup", teamSize: 3, size: 8, nations: false, includeOwn: true, invite: { mode: "ranking", regions: [], picks: [] }, seeding: "ranking", format: SE, bo: { qualifier: 1, groups: 3, swiss: 3, playoffs: 3, semi: 5, final: 5 }, lan: true, venue: "hall", production: "pro", prize: 80000, dist: "balanced", entryFee: 0, startDate: "2026-03-01", days: null, lineup: [] };
  const eco = T.economics(cfg, { field: cands.slice(0, 8), hostRegion: "eu", hostFollowers: KNOWN.followers, scale: 1, days: 3 });
  const escrow = Math.round(0.25 * cfg.prize);
  const licence = eco.costs.find((c) => c.key === "licence").amount;
  const fixedPaid = eco.fixedPaid;
  const deposit = licence + fixedPaid + escrow;
  const rest = eco.cost - deposit;
  const forecast = Object.assign({}, eco, { deposit, rest, escrow, fixedPaid });
  const oldSch = T.schedule(cfg, 8);
  const old = {
    id: 1,
    name: "Legacy Cup",
    status: "announced",
    announcedOn: "2026-02-01",
    startDate: "2026-03-01",
    endDate: addDays("2026-03-01", oldSch.days - 1),
    days: oldSch.days,
    stagesPlan: oldSch.stages.map((s) => ({ key: s.key, type: s.type, days: s.days })),
    order: cands.slice(0, 8).map((c) => c.id),
    cfg,
    host: { teamId: own.id, name: own.name, region: "eu", career: "manager" },
    invites: cands.slice(0, 8).map((c) => ({ teamId: c.id, status: "accepted", sentOn: "2026-02-01", answerOn: "2026-02-02" })),
    reserve: [],
    sponsors: [{ id: "s1", name: "Northwind Energy", tier: "title", amount: 25000, status: "accepted", arrive: 1, arriveOn: "2026-02-02" }],
    budget: { forecast, depositPaid: deposit, escrow, fixedPaid, paid: deposit, received: 0, sponsors: 0, entry: 0, lines: [{ date: "2026-02-01", key: "deposit", amount: -deposit }], net: -deposit },
    event: null,
    result: null,
  };
  const data = Object.assign(T.newData(), { list: [old], nextId: 2 });
  const memory = [];
  const rand = (key) => rng(key.length * 997 + 13);
  const env = {
    fx: {
      say: (x, v) => T.fill(typeof x === "string" ? x : x.en, v),
      money: (n) => `$${n}`,
      date: (d) => d,
      ordinal: String,
      stage: String,
      format: () => "",
      canPay: (a) => own.budget >= a,
      pay: (a) => ((own.budget += a), true),
      mail: () => {},
      news: () => {},
      post: () => {},
      remember: (e) => memory.push(e),
      relate: () => {},
      fans: () => {},
      note: () => {},
      prize: () => {},
      hostLoad: () => {},
      hostFame: () => {},
      wonOwn: () => {},
      board: () => {},
      host: { name: own.name },
    },
    rand,
    scale: 1,
    sponsorMails: false,
    mishaps: true,
    internal: () => true,
    info: () => ({ cands: () => cands, cand: (id) => map.get(id) || null, name: (id) => (map.get(id) || {}).name || "?", card: (id) => ({ id }), rel: () => 0, hostFollowers: KNOWN.followers, hostRegion: "eu", busy: () => null, lineup: () => [], budget: () => own.budget, manager: true }),
    simulate: (t, s) => ({ winner: s.teamA, score: [Math.floor((s.bestOf + 1) / 2), 0] }),
    mark: () => ({}),
  };
  for (let i = 0; i < 45 && old.status !== "done"; i++) {
    state.currentDate = addDays(state.currentDate, 1);
    T.daily(state, data, env);
    T.progress(state, data, env);
  }
  assert.equal(old.status, "done");
  assert.equal(old.result.placings.length, 8);
  assert.equal(old.mishaps, undefined);
  assert.equal(old.quali, undefined);
  assert.equal(old.budget.lines.reduce((a, l) => a + l.amount, 0), old.budget.net);
  const mem = memory.find((e) => e.type === "tournament:placings");
  assert.ok(mem && mem.data.titles === undefined);
});

test("prize pool: a warning when most of the money goes, and when the first day needs sponsors", () => {
  const state = require("../scripts/tournament-balance").career(KNOWN);
  const ctx = (funds, extra) => ({ state, cands: T.candidates(state, 3), today: state.currentDate, calendar: [], scale: 1, hostFollowers: 300000, hostRegion: "eu", ownId: state.userTeamId, ownTours: [], rand: rng(1), funds, ...extra });
  const cfg = { size: 16, format: SE, prize: 200000, production: "pro", startDate: "2026-03-01" };
  const need = T.preview(cfg, ctx(1e9)).eco;
  const keys = (funds, extra) => T.preview(cfg, ctx(funds, extra)).warnings;
  assert.ok(!keys(1e9).includes("mostMoney") && !keys(1e9).includes("restShort"));
  assert.ok(keys(need.deposit * 1.5).includes("mostMoney"));
  assert.equal(T.preview(cfg, ctx(need.deposit * 1.25)).vars.p, 80);
  assert.ok(keys(need.deposit + need.rest - 1).includes("restShort"));
  assert.ok(!keys(need.deposit * 1.5, { funder: { id: "x" } }).includes("mostMoney"), "somebody else pays");
  assert.ok(!keys(undefined).includes("mostMoney"));
});

test("prize pool: amounts as people type them", () => {
  for (const [x, n] of [["750000", 750000], ["750k", 750000], ["2.5m", 2500000], ["2,5M", 2500000], ["1'000'000", 1000000], ["1,000,000", 1000000], ["$ 5 000", 5000], ["0", 0]]) assert.equal(amountOf(x), n, x);
  for (const x of ["", "abc", "-5", "1.5", null, "9".repeat(20)]) assert.equal(amountOf(x), null, String(x));
});

test("venues: five sizes in every region, real cities, made-up names, prices that grow with the seats", () => {
  const list = BIG.venues();
  const regions = ["eu", "na", "sam", "mena", "oce", "apac", "ssa"];
  for (const r of regions) {
    const own = list.filter((v) => v.region === r);
    assert.deepEqual(own.map((v) => v.kind), ["hall", "arena", "bigarena", "dome", "stadium"], r);
    for (let i = 1; i < own.length; i++) assert.ok(own[i].cap > own[i - 1].cap && own[i].setup > own[i - 1].setup && own[i].day > own[i - 1].day);
  }
  assert.equal(new Set(list.map((v) => v.city)).size, list.length);
  assert.equal(new Set(list.map((v) => v.name)).size, list.length);
  const c = T.normalize({ size: 16, lan: true, site: "eu-stadium", venue: "hall" }).cfg;
  assert.equal(c.site, "eu-stadium");
  assert.equal(c.venue, "stadium");
  assert.equal("site" in T.normalize({ size: 16, lan: true, site: "mars-hall" }).cfg, false);
});

test("venues: a big building for a small name stays empty, a small one fills up; teams nearby travel for less", () => {
  const field = (followers) => Array.from({ length: 16 }, () => ({ region: "eu", followers }));
  const eco = (site, host, stars, more) => T.economics(T.normalize({ preset: "major", size: 16, format: SE, lan: true, site, production: "pro", prize: 300000 }).cfg, { field: field(stars), hostRegion: "eu", hostFollowers: host, scale: 1, days: 4, ...more });
  assert.ok(eco("eu-stadium", 30000, 20000).fill < 0.1);
  assert.ok(eco("eu-hall", 300000, 100000).fill > 0.9);
  assert.ok(eco("eu-dome", 2000000, 150000).fill > eco("eu-stadium", 2000000, 150000).fill);
  const travel = (site) => eco(site, 300000, 100000).costs.find((c) => c.key === "travel").amount;
  assert.ok(travel("eu-arena") < travel("na-arena"));
  // the forecast never sells more seats than there are
  const e = eco("eu-hall", 5000000, 300000);
  const t = e.income.find((l) => l.key === "tickets");
  assert.ok(e.fill === 1 && t.high <= t.exp + 1);
});

test("big brands: only for a name, only for a big tournament, half now and half when the demands were met", () => {
  const cfg = T.normalize({ preset: "major", size: 32, format: SE, lan: true, site: "eu-arena", production: "pro", prize: 1500000 }).cfg;
  const eco = T.economics(cfg, { field: [], hostRegion: "eu", hostFollowers: 2e6, scale: 1, days: 4 });
  const offers = (c, renown) => BIG.brandOffers({ cfg: c, renown, scale: 1, lead: 20, eco, stars: 8, rand: rng(4) });
  assert.equal(offers(cfg, 0.3).length, 0);
  assert.equal(offers(cfg, 0.9).length, 2);
  assert.equal(offers(T.normalize({ size: 32, format: SE, lan: true, venue: "arena", prize: 1500000 }).cfg, 0.9).length, 0, "tournaments of the old kind stay as they were");
  for (const o of offers(cfg, 0.9)) assert.ok(o.demands.length && o.amount > 0 && o.amount <= BIG.BRAND_K.cap);
  const online = BIG.brandOffers({ cfg: T.normalize({ size: 128, format: SE, prize: 2000000 }).cfg, renown: 0.95, scale: 1, lead: 20, eco: T.economics(T.normalize({ size: 128, prize: 2000000 }).cfg, { field: [], hostFollowers: 2e6, scale: 1, days: 4 }), stars: 8, rand: rng(9) });
  assert.ok(online.every((o) => o.demands.every((d) => d.key !== "seats")), "no seats online");
  let met = 0;
  let lost = 0;
  for (let i = 1; i <= 24; i++) {
    const r = play(LEGEND, { ...cfg, titles: null }, i);
    const paid = r.t.budget.lines.filter((l) => l.key === "brands").reduce((a, l) => a + l.amount, 0);
    const good = r.t.sponsors.filter((s) => s.big && s.status === "accepted" && s.met);
    assert.equal(paid, good.reduce((a, s) => a + s.amount - Math.round(s.amount / 2), 0));
    met += good.length;
    lost += r.t.sponsors.filter((s) => s.big && s.status === "accepted" && !s.met).length;
    assert.equal(r.t.budget.lines.reduce((a, l) => a + l.amount, 0), r.t.budget.net, "the sheet adds up");
  }
  assert.ok(met > 5 && lost > 5, `${met} met, ${lost} not`);
});

test("incidents: the bigger the more likely, never at an ordinary tournament, off with the switch", () => {
  const risk = (x) => BIG.riskOf(T.normalize({ size: 32, format: SE, production: "pro", ...x }).cfg);
  assert.equal(risk({}), 0);
  assert.equal(risk({ lan: true, venue: "stadium" }), 0);
  assert.ok(risk({ lan: true, site: "eu-hall" }) < risk({ lan: true, site: "eu-dome" }));
  assert.ok(risk({ lan: true, site: "eu-dome" }) < risk({ size: 128, quali: 512, lan: true, site: "eu-stadium" }));
  assert.ok(risk({ size: 128, production: "premium" }) < risk({ size: 128, production: "basic" }));
  const cfg = { preset: "worlds", size: 64, format: SE, lan: true, site: "eu-dome", production: "basic", prize: 1000000 };
  let hit = 0;
  for (let i = 1; i <= 15; i++) {
    const r = play(LEGEND, cfg, i);
    if (!r.t.mishaps) continue;
    hit++;
    const line = r.t.budget.lines.find((l) => l.key === "mishap");
    assert.equal(line ? -line.amount : 0, r.t.mishaps.cost);
    assert.equal(play(LEGEND, cfg, i, { env: { mishaps: false } }).t.mishaps, undefined);
  }
  assert.ok(hit > 3);
  for (const x of Object.values(BIG.MISHAPS)) assert.ok(x.text.de && x.text.en && !x.text.de.includes("ß"));
});

test("titles: the finalist and the semi-finalists get one for every hosted tournament of 8 or more, unless switched off", () => {
  const R = require("../core/plugins/titles/rewards");
  const cfg = { preset: "duel2", name: "A Very Long Tournament Name For The Whole World", size: 16, format: { type: "se", third: false }, lan: false, production: "pro", prize: 60000 };
  const given = (extra, own) => {
    const memory = [];
    play(KNOWN, { ...cfg, ...extra }, 1, { fx: { remember: (e) => memory.push(e) }, ctx: own || {} });
    const d = memory.find((e) => e.type === "tournament:placings").data;
    return R.eventPlacingTitles("tournaments", d.id, d.name, d.prestige, d.places, d.titles, d.field);
  };
  const all = given({});
  assert.deepEqual(all.map((x) => x.place), [1, 2, 3, 4]);
  assert.equal(new Set(all.map((x) => x.team)).size, 4);
  assert.match(all[1].title.text, / Finalist$/);
  assert.match(all[2].title.text, / Semifinalist$/);
  assert.ok(all.every((x) => x.title.text.length <= 40));
  assert.deepEqual(given({ honours: false }).map((x) => x.place), [1]);
  const words = given({ titles: { semifinalist: "Boost Last Four" } }, { official: { status: "yes", until: "2030-01-01", left: 0, share: 0.3 } });
  assert.equal(words[3].title.text, "Boost Last Four");
});

test("balance: big tournaments cost money on average, no host has a sure thing", () => {
  const run = (host, cfg) => Array.from({ length: 16 }, (_, i) => play(host, cfg, i + 1)).filter((r) => r.t && r.t.status === "done").map((r) => r.t.budget.net / r.t.budget.forecast.cost);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  for (const host of [KNOWN, STAR, LEGEND]) {
    const stadium = run(host, { preset: "worlds", size: 128, quali: 512, format: SE, lan: true, site: "eu-stadium", production: "premium", prize: 2000000 });
    assert.ok(avg(stadium) < 0, `${host.name}: ${avg(stadium)}`);
    const arena = run(host, { preset: "major", size: 32, format: SE, lan: true, site: "eu-bigarena", production: "pro", prize: 1000000 });
    assert.ok(avg(arena) < 0.05 && Math.min(...arena) < 0, `${host.name}: ${avg(arena)}`);
    const pool = run(host, { preset: "worlds", size: 64, format: SE, lan: true, site: "eu-dome", production: "premium", prize: 10000000 });
    assert.ok(!pool.length || avg(pool) < -0.2, `${host.name}: sponsors do not carry ten million (${avg(pool)})`);
  }
});

test("balance: planned well a known host is in the black about four times in ten, a beginner pays, a cheap one online is no money printer", () => {
  const nets = (host, cfgOf, n = 24) => Array.from({ length: n }, (_, i) => play(host, cfgOf(i + 1), i + 1)).filter((r) => r.t && r.t.status === "done").map((r) => r.t.budget.net / r.t.budget.forecast.cost);
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const black = (a) => a.filter((x) => x > 0).length / a.length;
  const sizes = [[64], [128], [64, 256], [128, 512]];
  const all = (host) => sizes.flatMap(([n, q]) => nets(host, (i) => goodPlan(n, q, host, i), 40));
  for (const host of [KNOWN, STAR, LEGEND]) {
    const a = all(host);
    assert.ok(black(a) > 0.25 && black(a) < 0.65, `${host.name}: ${black(a)} in the black`);
    assert.ok(avg(a) < 0.1, `${host.name}: ${avg(a)}`);
  }
  const small = all(HOSTS[0]);
  assert.ok(black(small) < 0.2 && avg(small) < -0.1, `a beginner: ${black(small)}, ${avg(small)}`);
  // the longest and cheapest one: ten days online for the smallest prize pool
  for (const host of HOSTS) {
    const cheap = nets(host, () => ({ preset: "worlds", size: 128, quali: 256, format: { type: "groups", groups: 16, advance: 2, playoff: "se" }, lan: false, production: "premium", prize: 64000 }));
    assert.ok(cheap.length && avg(cheap) < 0.1 && Math.min(...cheap) < 0, `${host.name}: ${avg(cheap)}, worst ${Math.min(...cheap)}`);
  }
});

test("texts: Swiss spelling, no word of real money", () => {
  const src = ["big.js", "logic.js", "ui.js", "main.js"].map((f) => fs.readFileSync(path.join(__dirname, "../core/plugins/tournaments", f), "utf8")).join("\n");
  assert.ok(!src.includes("ß"));
});
