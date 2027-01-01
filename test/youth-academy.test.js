"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const M = require("../core/plugins/youth-academy/model");
// the fake manager career and game from the staff tests (its own tests do not run from here)
const { boot, day, between } = require("./staff.test.js");

const { SAVE_KEY, SAVE_SCHEMA } = require("../core/kernel/storage");

const start = () => boot(["staff", "youth-academy"]);
const ya = (g, action, payload) => g.call("youth-academy", action, payload);

/** wait for the next search window if needed, send the game's scout, and advance to the intake day */
async function intakeRound(g, focus = "talent") {
  let v = await ya(g, "view");
  assert.ok(v.plan, "an intake is left this season");
  if (!v.plan.open) {
    g.advance(Math.max(0, between(g.state.currentDate, v.plan.opens)));
    v = await ya(g, "view");
  }
  const s = await ya(g, "search", { scoutId: 1, focus });
  assert.equal(s.ok, true, s.error);
  g.advance(v.plan.days);
  return s;
}

/** build, run one search with the game's scout and take every prospect into the academy */
async function withProspects(g) {
  assert.equal((await ya(g, "build")).ok, true);
  await intakeRound(g);
  const v = await ya(g, "view");
  for (const p of v.prospects) await ya(g, "enroll", { id: p.id });
  return (await ya(g, "view")).prospects;
}

/** draws `n` searches and returns every potential */
function potentials(o, n = 4000) {
  const rand = M.rng("pots" + JSON.stringify(o));
  let id = 1;
  const out = [];
  for (let i = 0; i < n; i++) for (const p of M.makeProspects(rand, { focus: "balanced", width: 5, ...o, name: () => "x", nation: () => null, nextId: () => id++ })) out.push(p.potential);
  return out;
}
const share = (list, f) => list.filter(f).length / list.length;

test("model: prospects follow the focus and the scout, estimates contain the truth", () => {
  let id = 1;
  for (const tier of [1, 2, 3]) {
    const width = [8, 5, 3][tier - 1];
    for (let seed = 0; seed < 40; seed++) {
      const list = M.makeProspects(M.rng(seed * 7 + tier), { level: 3, focus: "talent", scoutTier: tier, width, name: () => "x", nation: () => null, nextId: () => id++ });
      assert.ok(list.length >= 1 && list.length <= 3);
      for (const p of list) {
        assert.ok(p.rating >= 40 && p.rating <= 52, "talent focus rating");
        assert.ok(p.potential >= p.rating + 3 && p.potential <= 97);
        assert.ok(p.estLo <= p.potential && p.estHi >= p.potential, "the range holds the truth");
        assert.ok(p.estHi - p.estLo <= width * 2);
        assert.ok(p.age === 15 || p.age === 16);
      }
    }
  }
  for (const focus of ["ready", "balanced"]) {
    for (const p of M.makeProspects(M.rng(focus), { level: 8, focus, scoutTier: 3, coachTier: 3, width: 3, name: () => "x", nation: () => null, nextId: () => id++ })) {
      assert.ok(p.rating >= M.FOCUS[focus].rating[0] - 0 && p.rating <= M.FOCUS[focus].rating[1] && p.rating <= p.potential - 3);
    }
  }
});

test("model: realistic potentials, most 70-85, 90+ only with a high level, a good scout and a youth coach", () => {
  const low = potentials({ level: 1, scoutTier: 1, coachTier: 0 });
  assert.ok(share(low, (x) => x >= 70 && x <= 85) > 0.7, "most between 70 and 85");
  assert.equal(Math.max(...low), 85, "level 1, tier I scout, no coach: never above 85");
  assert.ok(share(low, (x) => x < 65) < 0.1);

  const mid = potentials({ level: 4, scoutTier: 2, coachTier: 1 });
  assert.ok(share(mid, (x) => x >= 70 && x <= 85) > 0.8);
  assert.ok(Math.max(...mid) <= 90);
  assert.ok(share(mid, (x) => x >= 90) < 0.002, "90+ is all but impossible in the middle");

  const top = potentials({ level: 8, scoutTier: 3, coachTier: 3 });
  const elite = share(top, (x) => x >= 90);
  assert.ok(elite > 0 && elite < 0.03, `90+ is rare even when maxed (${elite})`);
  assert.ok(share(top, (x) => x >= 70 && x <= 85) > 0.6);
  assert.ok(Math.max(...top) <= 97);

  assert.equal(M.potentialCap(1, 0, 1), 85);
  assert.equal(M.potentialCap(8, 3, 3), 97);
  assert.equal(M.potentialCap(5, 2, 2), 92);
  assert.ok(M.potentialCap(8, 3, 3, "low") < M.potentialCap(8, 3, 3), "talent setting moves the cap");
  // a full four-week search finds two prospects more often than a late one
  const count = (days) => {
    const rand = M.rng("count" + days);
    let n = 0;
    for (let i = 0; i < 2000; i++) n += M.makeProspects(rand, { level: 1, focus: "balanced", scoutTier: 1, width: 8, days, name: () => "x", nation: () => null, nextId: () => 0 }).length;
    return n / 2000;
  };
  assert.ok(count(28) > count(7) + 0.2);
});

test("model: weekly growth stops at the potential and grows with level and coach", () => {
  const run = (level, bonus) => {
    const p = { rating: 50, potential: 80 };
    const rand = M.rng("grow" + level + bonus);
    for (let w = 0; w < 30; w++) M.growWeek(p, level, bonus, 1, rand);
    return p.rating;
  };
  assert.ok(run(8, 0.3) > run(1, 0), "level 8 with a coach beats level 1");
  const p = { rating: 60, potential: 60.5 };
  for (let w = 0; w < 50; w++) M.growWeek(p, 8, 0.3, 1.3, () => 0);
  assert.ok(Math.abs(p.rating - 60.5) < 1e-9);
  assert.equal(M.playtimeAt(70, [80, 75, 68, 60]), "starter");
  assert.equal(M.playtimeAt(64, [80, 75, 68]), "rotation");
  assert.equal(M.playtimeAt(50, [80, 75, 68]), "bench");
});

test("model: academy growth is steady and a bit slower, a loan with game time is faster", () => {
  const months5 = 21.7;
  // level 1-2 with a youth coach I: well under 3 points in five months (was about 3)
  assert.ok(M.expectedAcademyWeek(1, 0.1, 1) * months5 < 2);
  assert.ok(M.expectedAcademyWeek(2, 0.1, 1) * months5 < 2);
  // more levels, more growth
  for (let lv = 2; lv <= M.MAX_LEVEL; lv++) assert.ok(M.expectedAcademyWeek(lv, 0, 1) > M.expectedAcademyWeek(lv - 1, 0, 1));
  // the youth coach adds his share of the chance: +10 % = × 1.1
  assert.ok(Math.abs(M.academyChance(1, 0.1) - 0.242) < 1e-9);
  // a loan as starter or in the rotation (about two games a week) beats the academy up to level 8, as a starter all of it
  const best = M.expectedAcademyWeek(8, 0.3, 1);
  const lm = { chance: 0.25, gain: 0.2 };
  for (const playtime of ["starter", "rotation"]) {
    const perWeek = M.expectedLoan({ weeks: 8, games: 16, playtime, lm, mult: 1 }) / 8;
    assert.ok(perWeek > best, `${playtime} on loan grows faster than the academy`);
  }
  assert.ok(M.expectedLoan({ weeks: 8, games: 16, playtime: "starter", lm, mult: 1 }) / 8 > M.expectedAcademyWeek(M.MAX_LEVEL, 0.3, 1));
  // compared with a normal academy (level 3, coach I) even the bench is faster with a few games
  assert.ok(M.expectedLoan({ weeks: 8, games: 8, playtime: "bench", lm, mult: 1 }) / 8 > M.expectedAcademyWeek(3, 0.1, 1));
  // starter > rotation > bench
  const e = (pt) => M.expectedLoan({ weeks: 4, games: 8, playtime: pt, lm, mult: 1 });
  assert.ok(e("starter") > e("rotation") && e("rotation") > e("bench"));

  // simulated weeks match the expectation
  const sim = (fn, weeks = 4000) => {
    const rand = M.rng("sim" + fn);
    let sum = 0;
    for (let w = 0; w < weeks; w++) sum += fn({ rating: 50, potential: 90 }, rand);
    return sum / weeks;
  };
  const acad = sim((p, r) => M.growWeek(p, 3, 0.1, 1, r));
  assert.ok(Math.abs(acad - M.expectedAcademyWeek(3, 0.1, 1)) < 0.01);
  const loan = sim((p, r) => M.loanWeek(p, "rotation", 1, r));
  assert.ok(Math.abs(loan - M.expectedLoan({ weeks: 1, games: 0, playtime: "rotation", lm: null, mult: 1 })) < 0.01);
  // a loan week stops at the potential too
  const p = { rating: 70, potential: 70.2 };
  for (let w = 0; w < 20; w++) M.loanWeek(p, "starter", 1.3, () => 0);
  assert.ok(Math.abs(p.rating - 70.2) < 1e-9);
});

test("model: 10 levels, places bought with money, weekly upkeep", () => {
  assert.equal(M.MAX_LEVEL, 10);
  for (let i = 1; i < M.LEVELS.length; i++) {
    assert.ok(M.LEVELS[i].price > M.LEVELS[i - 1].price * 1.15, "every step clearly dearer");
    assert.ok(M.LEVELS[i].upkeep > M.LEVELS[i - 1].upkeep);
    assert.ok(M.LEVELS[i].places >= M.LEVELS[i - 1].places);
  }
  assert.equal(M.priceOf(0), 60000);
  assert.equal(M.priceOf(7), 2500000);
  assert.equal(M.priceOf(9), 5000000);
  assert.equal(M.priceOf(10), null);
  assert.equal(M.placesOf(0, 5), 0, "no academy, no places");
  assert.equal(M.placesOf(1, 0), 3);
  assert.equal(M.placesOf(8, 10), 16);
  // each place dearer than the last
  assert.equal(M.placePrice(0), 25000);
  for (let k = 1; k < M.PLACE.max; k++) assert.ok(M.placePrice(k) > M.placePrice(k - 1));
  assert.equal(M.placePrice(M.PLACE.max), null);
  const u = M.upkeepOf({ level: 3, extraPlaces: 2, enrolled: 5 });
  assert.deepEqual(u, { facility: 900, places: 400, prospects: 1750, total: 3050 });
  assert.equal(M.upkeepOf({ level: 0, extraPlaces: 3, enrolled: 2 }).total, 0);
});

test("model: intake days, 2-4 a season, the first four weeks in, the others after events", () => {
  const start = "2025-10-01";
  for (const count of [2, 3, 4]) {
    const dates = M.intakeDates({ start, end: "2026-08-30", count });
    assert.equal(dates.length, count);
    assert.equal(dates[0], M.addDaysIso(start, M.FIRST_INTAKE_DAYS));
    for (let i = 1; i < dates.length; i++) assert.ok(M.daysIso(dates[i - 1], dates[i]) >= M.MIN_INTAKE_GAP);
    assert.ok(dates.every((d) => d > start && d < "2026-08-30"));
  }
  assert.equal(M.intakeDates({ start, count: 9 }).length, 4, "at most 4");
  assert.equal(M.intakeDates({ start, count: 1 }).length, 2, "at least 2");
  assert.equal(M.intakeDates({ start, count: "x" }).length, 3, "default 3");
  // without events: a normal season length; with events: the day after one ends soon after the slot
  const plain = M.intakeDates({ start, end: "2026-08-30", count: 3 });
  const snapped = M.intakeDates({ start, end: "2026-08-30", count: 3, eventEnds: [M.addDaysIso(plain[1], 6)] });
  assert.equal(snapped[1], M.addDaysIso(plain[1], 7), "the day after the event");
  assert.deepEqual(M.intakeDates({ start: "nope" }), []);

  // the search window: four weeks up to one week before the intake day
  const dates = ["2025-10-29", "2026-01-19", "2026-05-09"];
  assert.deepEqual(M.searchPlan(dates, "2026-01-05"), { intake: "2026-01-19", days: 14, open: true, opens: "2025-12-22" });
  assert.equal(M.searchPlan(dates, "2025-12-01").open, false);
  assert.equal(M.searchPlan(dates, "2025-12-01").opens, "2025-12-22");
  assert.equal(M.searchPlan(dates, "2026-01-15").intake, "2026-05-09", "too late for this one: the next");
  assert.equal(M.searchPlan(dates, "2026-01-15").open, false);
  assert.equal(M.searchPlan(dates, "2026-05-05"), null, "nothing left this season");
});

test("model: old saves (levels 1-5) keep their level, places and prospects", () => {
  const prospects = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, status: i < n - 1 ? "academy" : "report", rating: 50 }));
  const five = M.migrateV1({ level: 5, prospects: prospects(8), searches: [] });
  assert.equal(five.level, 5);
  assert.equal(M.placesOf(five.level, five.extraPlaces), 8, "the old 8 places stay");
  assert.equal(five.prospects.length, 8);
  const two = M.migrateV1({ level: 2, prospects: prospects(2) });
  assert.equal(M.placesOf(two.level, two.extraPlaces), 4);
  const full = M.migrateV1({ level: 1, prospects: prospects(6) }); // more enrolled than places (should not happen): nobody leaves
  assert.equal(M.placesOf(full.level, full.extraPlaces), 5);
  const none = M.migrateV1({ level: 0, prospects: [] });
  assert.equal(none.level, 0);
  assert.equal(none.extraPlaces, 0);
  assert.equal(M.migrateV1({ level: 9 }).level, 5);
});

test("academy: starts after staff and is hidden behind the manager career", async () => {
  const g = start();
  assert.equal(g.kernel.plugins.records.get("youth-academy").status, "active", g.kernel.plugins.records.get("youth-academy").problems.join("; "));
  const order = g.kernel.plugins.order;
  assert.ok(order.indexOf("staff") < order.indexOf("youth-academy"));
  g.state.mode = "player";
  assert.deepEqual(await ya(g, "view"), { manager: false });
  assert.equal((await ya(g, "build")).ok, false);
});

test("academy: building costs money, the engineer makes it cheaper", async () => {
  const g = start();
  const budget = g.state.teams[0].budget;
  let v = await ya(g, "view");
  assert.equal(v.level, 0);
  assert.equal(v.nextPrice, 60000);
  await g.call("staff", "hire", { role: "engineer", tier: 1 });
  v = await ya(g, "view");
  assert.equal(v.nextPrice, 54000);
  const r = await ya(g, "build");
  assert.equal(r.ok, true);
  assert.equal(g.state.teams[0].budget, budget - 54000);
  assert.equal(g.state.ledger.at(-1).kind, "facility");
  g.state.teams[0].budget = 10;
  assert.equal((await ya(g, "build")).ok, false, "no money, no upgrade");
  // legacy money uses the game's scale
  g.state.economy = "legacy";
  v = await ya(g, "view");
  assert.equal(v.nextPrice, Math.round((120000 * 0.9 * 35) / 10000) * 10000);
});

test("academy: talent search reserves the scout and brings prospects with an inbox mail", async () => {
  const g = start();
  assert.equal((await ya(g, "search", { scoutId: 1 })).ok, false, "build first");
  await ya(g, "build");
  // no events in this fake season: it started on 2025-10-01, intakes on 29 Oct, 19 Jan and 9 May; today is 5 Jan
  let v = await ya(g, "view");
  assert.deepEqual(v.intakes.map((x) => x.date), ["2025-10-29", "2026-01-19", "2026-05-09"]);
  assert.equal(v.plan.intake, "2026-01-19");
  const r = await ya(g, "search", { scoutId: 1, focus: "ready" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.fee, 4000);
  assert.equal(r.search.endDate, "2026-01-19", "the search reports on the intake day");
  // the scout cannot watch players for the game while he searches
  assert.equal(g.engine.startScouting(g.state, 11).ok, false);
  assert.equal(g.engine.scoutSlotsUsed(g.state), 3, "one scout, reserved: no slot left");
  assert.equal(g.engine.scoutRoster(g.state)[0].out, true);
  assert.equal((await g.call("staff", "fire", { id: 1 })).ok, false);
  assert.equal((await ya(g, "search", { scoutId: 1 })).ok, false, "already busy");
  g.advance(13);
  assert.equal((await ya(g, "view")).prospects.length, 0);
  g.advance(1);
  v = await ya(g, "view");
  assert.ok(v.prospects.length >= 1);
  for (const p of v.prospects) {
    assert.equal(p.status, "report");
    assert.equal(p.potential, undefined, "the truth stays hidden");
    assert.equal(p.rating, undefined);
    assert.ok(p.ratingLo >= 40 && p.estHi > p.estLo);
  }
  const mail = g.state.inbox.at(-1);
  assert.equal(mail.type, "news");
  assert.match(mail.title, /Talentsuche/);
  assert.equal(g.engine.startScouting(g.state, 11).ok, true, "scout is free again");
  g.state.scouts.jobs = [];

  // between intakes the scouts wait: the next window opens four weeks before 9 May
  const closed = await ya(g, "search", { scoutId: 1 });
  assert.equal(closed.ok, false);
  assert.match(closed.error, /09\.05\.2026.*11\.04\.2026/);
  g.advance(between(g.state.currentDate, "2026-04-11"));
  assert.equal((await ya(g, "search", { scoutId: 1 })).ok, true, "open from 11 Apr");
  // after the last intake nothing more this season
  g.advance(28);
  v = await ya(g, "view");
  assert.equal(v.plan, null);
  assert.match((await ya(g, "search", { scoutId: 1 })).error, /keine Sichtung mehr/);
});

test("academy: the intake setting and the season's events set the intake days", async () => {
  const g = start();
  await ya(g, "build");
  g.kernel.settings.set("youth-academy", "intakes", 2, g.state);
  let v = await ya(g, "view");
  assert.equal(v.intakes.length, 2);
  g.kernel.settings.set("youth-academy", "intakes", 4, g.state);
  g.state.events = [
    { id: 1, kind: "open", startDate: "2025-10-10", endDate: "2025-11-20" },
    { id: 2, kind: "major", startDate: "2026-03-01", endDate: "2026-03-14" },
    { id: 3, kind: "worlds", startDate: "2026-07-01", endDate: "2026-08-10" },
  ];
  v = await ya(g, "view");
  assert.equal(v.intakes.length, 4);
  assert.equal(v.intakes[0].date, "2025-11-07", "four weeks after the first event starts");
  assert.ok(v.intakes.some((x) => x.date === "2026-03-15"), "the day after the major");
  assert.ok(v.intakes.every((x, i) => i === 0 || x.date > v.intakes[i - 1].date));
  // after the rollover the new season counts from its first day
  g.engine.startNextSeason(g.state, () => 0);
  g.state.events = [];
  v = await ya(g, "view");
  assert.equal(v.intakes[0].date, day(g.state.currentDate, 28));
});

test("academy: search can be cancelled; mails can be turned off", async () => {
  const g = start();
  await ya(g, "build");
  const r = await ya(g, "search", { scoutId: 1 });
  assert.equal((await ya(g, "cancelSearch", { id: r.search.id })).ok, true);
  assert.equal(g.engine.startScouting(g.state, 11).ok, true);
  g.state.scouts.jobs = [];
  g.kernel.settings.set("youth-academy", "mails", false, g.state);
  const inbox = g.state.inbox.length;
  await ya(g, "search", { scoutId: 1 });
  g.advance(M.SEARCH_DAYS);
  assert.equal(g.state.inbox.length, inbox);
  assert.ok((await ya(g, "view")).prospects.length >= 1);
});

test("academy: places, bought places, weekly growth and upkeep, the youth coach and season ageing", async () => {
  const g = start();
  await ya(g, "build");
  // five reports (as an intake day would bring them) for the 3 places of level 1
  const d = g.inst("youth-academy").data(g.state);
  for (let i = 0; i < 5; i++) {
    d.prospects.push({ id: d.nextId++, name: "kid" + i, nation: null, age: 15, rating: 50, potential: 80, estLo: 75, estHi: 85, ratingLo: 48, ratingHi: 52, status: "report", foundOn: g.state.currentDate, scoutName: "Game Scout" });
  }
  let v = await ya(g, "view");
  assert.equal(v.places, 3);
  let enrolled = 0;
  for (const p of v.prospects) {
    const r = await ya(g, "enroll", { id: p.id });
    if (r.ok) enrolled++;
    else assert.match(r.error, /voll/);
  }
  assert.equal(enrolled, 3, "level 1 has 3 places");

  // one more place, bought with money
  const budget = g.state.teams[0].budget;
  const placed = await ya(g, "addPlace");
  assert.equal(placed.ok, true, placed.error);
  assert.equal(placed.price, 25000);
  assert.equal(placed.places, 4);
  assert.equal(g.state.teams[0].budget, budget - 25000);
  v = await ya(g, "view");
  assert.equal(v.extraPlaces, 1);
  assert.equal(v.placePrice, 33000, "the next place is dearer");
  const waiting = v.prospects.find((p) => p.status === "report");
  assert.equal((await ya(g, "enroll", { id: waiting.id })).ok, true);

  await g.call("staff", "hire", { role: "youth_coach", tier: 1 });
  v = await ya(g, "view");
  assert.ok(Math.abs(v.chance - 0.242) < 1e-9, "0.22 × (1 + youth coach 0.10)");
  assert.equal(v.upkeep.total, 400 + 200 + 4 * 350, "facility + one bought place + four prospects");
  const before = v.prospects.filter((p) => p.status === "academy").map((p) => p.rating);
  g.advance(1); // starts the week count
  g.advance(21); // rand() = 0: every roll succeeds
  v = await ya(g, "view");
  const after = v.prospects.filter((p) => p.status === "academy").map((p) => p.rating);
  assert.equal(after.length, 4);
  after.forEach((r, i) => assert.ok(r > before[i], "grew"));
  assert.equal(v.prospects.filter((p) => p.status === "academy")[0].week, 3);
  // the weekly bill: three weeks of 2000
  const bills = g.state.ledger.filter((x) => /Unterhalt/.test(x.note));
  assert.equal(bills.length, 3);
  assert.ok(bills.every((x) => x.amount === -2000 && x.kind === "facility"));

  // new season: reports expire, everyone ages, 19 leaves
  d.prospects.filter((p) => p.status === "academy")[0].age = 18;
  g.engine.startNextSeason(g.state, () => 0);
  v = await ya(g, "view");
  assert.equal(v.prospects.length, 3);
  assert.ok(v.prospects.every((p) => p.status === "academy" && p.age >= 16));
  assert.match(g.state.inbox.at(-1).title, /Abgänge/);
});

test("academy: an old save (v1, level 5 with 8 places) keeps level, places and prospects", async () => {
  const g = start();
  const prospect = (i, status) => ({ id: i, name: "old" + i, nation: null, age: 16, rating: 55, potential: 80, estLo: 75, estHi: 85, ratingLo: 53, ratingHi: 57, status });
  const old = {
    level: 5,
    builtOn: "2025-10-05",
    seed: 1,
    nextId: 20,
    searches: [],
    prospects: [1, 2, 3, 4, 5, 6, 7].map((i) => prospect(i, "academy")).concat([prospect(8, "report")]),
    graduates: [],
    loans: [],
    history: [],
    lastWeek: null,
  };
  const box = g.state[SAVE_KEY] || (g.state[SAVE_KEY] = { v: SAVE_SCHEMA, settings: {}, plugins: {} });
  if (!box.plugins) box.plugins = {};
  box.plugins["youth-academy"] = { v: 1, data: old };
  const v = await ya(g, "view");
  assert.equal(v.level, 5);
  assert.equal(v.maxLevel, 10);
  assert.equal(v.places, 8, "5 places of the new level 5 + 3 free extra places");
  assert.equal(v.extraPlaces, 3);
  assert.equal(v.prospects.length, 8);
  assert.equal(v.prospects.filter((p) => p.status === "academy").length, 7);
  assert.equal(box.plugins["youth-academy"].v, 2);
  assert.equal(v.nextPrice, 1000000, "the next step is level 6");
});

test("academy: signing makes a real game player", async () => {
  const g = start();
  const [p] = await withProspects(g);
  const team = g.state.teams[0];
  const r = await ya(g, "sign", { id: p.id });
  assert.equal(r.ok, true, r.error);
  const player = g.state.players.find((x) => x.id === r.playerId);
  assert.ok(team.playerIds.includes(player.id));
  assert.equal(player.teamId, 0);
  assert.equal(player.contractSeasons, 3);
  assert.ok(player.potential >= player.rating);
  assert.equal(player.wage, Math.max(100, (player.rating - 40) * 20), "the game's wage formula");
  const v = await ya(g, "view");
  assert.equal(v.graduates.length, 1);
  assert.ok(!v.prospects.some((x) => x.id === p.id));
  // a full squad cannot sign
  team.playerIds.push(11, 12);
  const next = v.prospects.find((x) => x.status === "academy");
  if (next) assert.match((await ya(g, "sign", { id: next.id })).error, /voll/);
});

test("loans: need a loan manager, run as an absence, grow with the host's games and come back", async () => {
  const g = start();
  const [p] = await withProspects(g);
  const { playerId } = await ya(g, "sign", { id: p.id });
  let v = await ya(g, "view");
  let grad = v.graduates[0];
  assert.equal(grad.canLoan, false);
  assert.match(grad.loanBlock, /Leihmanager/);

  await g.call("staff", "hire", { role: "loan_manager", tier: 1 });
  v = await ya(g, "view");
  grad = v.graduates[0];
  assert.equal(grad.canLoan, true, grad.loanBlock);
  assert.equal(grad.offers.length, 3);
  assert.ok(grad.offers.every((o) => [1, 2, 3].includes(o.hostId)), "same region clubs");
  const offer = grad.offers.find((o) => o.weeks === 4);
  assert.equal((await ya(g, "loan", { playerId, hostId: offer.hostId, weeks: 99 })).ok, false, "only real offers");
  const r = await ya(g, "loan", { playerId, hostId: offer.hostId, weeks: 4 });
  assert.equal(r.ok, true, r.error);
  const player = g.state.players.find((x) => x.id === playerId);
  assert.equal(player.absence.cat, "loan");
  assert.equal(player.absence.until, day(g.state.currentDate, 28));
  assert.match(player.absence.reason, /Leihe bei/);
  assert.equal((await ya(g, "loan", { playerId, hostId: offer.hostId, weeks: 4 })).ok, false, "already on loan");

  // the host plays: two wins (one before the loan does not count)
  const from = player.ratingExact;
  player.potential = from + 5;
  const host = offer.hostId;
  const foe = host === 3 ? 2 : 3;
  g.state.fixtures.push(
    { id: 901, homeId: host, awayId: foe, date: day(g.state.currentDate, -2), played: true, homeWins: 3, awayWins: 1 },
    { id: 902, homeId: host, awayId: foe, date: day(g.state.currentDate, 3), played: true, homeWins: 3, awayWins: 0 },
    { id: 903, homeId: foe, awayId: host, date: day(g.state.currentDate, 10), played: true, homeWins: 0, awayWins: 3 }
  );
  g.advance(14);
  v = await ya(g, "view");
  assert.equal(v.loans[0].games, 2);
  assert.equal(v.loans[0].wins, 2);
  // rand 0: +0.2 per game, plus the weekly rolls of playing time on top
  assert.ok(v.loans[0].weeks >= 1, "weekly development on loan");
  assert.ok(v.loans[0].gained > 0.4 + 1e-6, "games and weeks: more than the two games alone");
  assert.ok(Math.abs(player.ratingExact - (from + v.loans[0].gained)) < 1e-6);
  g.advance(14);
  v = await ya(g, "view");
  assert.equal(v.loans.length, 0, "back after 4 weeks");
  assert.equal(player.absence, null);
  assert.equal(v.history[0].games, 2);
  assert.match(g.state.inbox.at(-1).title, /zurück/);
});

test("loans: players of the squad too, without an academy: they learn less, the host's share makes room in the wage budget, back content", async () => {
  const g = start();
  assert.equal((await ya(g, "view")).squadLoans.length, 0, "nobody looks after loans: nothing to see");
  await g.call("staff", "hire", { role: "loan_manager", tier: 1 });
  const p = g.state.players.find((x) => x.id === 4);
  Object.assign(p, { benchedRun: 9, morale: 20, wage: 2000 });
  let v = await ya(g, "view");
  assert.deepEqual([v.level, v.squadLoans.length, v.squadLoans[0].playerId, v.squadLoans[0].bench], [0, 4, 4, 9], "whoever waits the longest comes first");
  assert.deepEqual(v.squadLoans[0].offers, (await ya(g, "view")).squadLoans[0].offers, "the same offers all week");
  // an offer that pays half (the offers are drawn by the week)
  let offer = null;
  for (let i = 0; i < 40 && !offer; i++) {
    offer = v.squadLoans.find((x) => x.playerId === 4).offers.find((o) => o.share === 0.5 && o.weeks === 4);
    if (!offer) (g.advance(7), (v = await ya(g, "view")));
  }
  assert.ok(offer, "one of forty weeks");
  const bill = g.L.wageBill(g.state).total;
  const money = g.state.teams[0].budget;
  assert.equal((await ya(g, "loan", { playerId: 4, hostId: offer.hostId, weeks: 4 })).ok, true);
  assert.equal(g.L.wageBill(g.state).total, bill - 1000, "the wage bill is smaller by their half");
  const from = p.ratingExact;
  p.potential = from + 20;
  p.morale = 20;
  g.advance(28);
  assert.equal((await ya(g, "view")).loans.length, 0);
  assert.equal(g.L.wageBill(g.state).total, bill);
  assert.equal(g.state.teams[0].budget, money, "no money comes out of it");
  if (offer.playtime !== "bench") assert.deepEqual([p.morale, p.benchedRun], [70, 0]);
  const gained = p.ratingExact - from;
  assert.ok(gained > 0 && gained <= 4 * M.LOAN_GAIN * M.SQUAD_GAIN + 1e-9, `${gained}: less than half of what a graduate learns`);
});

test("loans: a host that closes sends the player back", async () => {
  const g = start();
  await g.call("staff", "hire", { role: "loan_manager", tier: 1 });
  const x = (await ya(g, "view")).squadLoans.find((y) => y.offers.length);
  assert.equal((await ya(g, "loan", { playerId: x.playerId, hostId: x.offers[0].hostId, weeks: x.offers[0].weeks })).ok, true);
  const player = g.state.players.find((p) => p.id === x.playerId);
  const own = player.teamId;
  assert.equal(player.absence.cat, "loan");
  Object.assign(g.state.teams.find((t) => t.id === x.offers[0].hostId), { rlcClosed: { region: "eu" }, region: null, playerIds: [], lineup: [] });
  g.advance(1);
  assert.equal((await ya(g, "view")).loans.length, 0);
  assert.deepEqual([player.absence, player.teamId], [null, own]);
});

test("loans: capacity, recall, too few players, season end", async () => {
  const g = start();
  const list = await withProspects(g);
  assert.ok(list.length >= 1);
  const { playerId } = await ya(g, "sign", { id: list[0].id });
  await g.call("staff", "hire", { role: "loan_manager", tier: 1 });
  let v = await ya(g, "view");
  const offer = v.graduates[0].offers[0];
  assert.equal((await ya(g, "loan", { playerId, hostId: offer.hostId, weeks: offer.weeks })).ok, true);
  assert.equal((await ya(g, "recall", { playerId })).ok, true);
  assert.equal(g.state.players.find((x) => x.id === playerId).absence, null);
  assert.match(g.state.inbox.at(-1).title, /zurückgeholt/);

  // fewer than 3 available players without him: no loan
  const others = g.state.teams[0].playerIds.filter((id) => id !== playerId);
  for (const id of others.slice(0, others.length - 2)) g.state.players.find((x) => x.id === id).absence = { cat: "injury", since: g.state.currentDate, until: day(g.state.currentDate, 9) };
  v = await ya(g, "view");
  assert.equal(v.graduates[0].canLoan, false);
  for (const id of others) g.state.players.find((x) => x.id === id).absence = null;

  // the loan ends before the game's new season
  v = await ya(g, "view");
  const o2 = v.graduates[0].offers[0];
  assert.equal((await ya(g, "loan", { playerId, hostId: o2.hostId, weeks: o2.weeks })).ok, true);
  g.engine.startNextSeason(g.state, () => 0);
  assert.equal((await ya(g, "view")).loans.length, 0);
  assert.equal(g.state.players.find((x) => x.id === playerId).absence, null);
});

// ---------------------------------------------------------------- young prodigies (issue 102)

const P = require("../core/plugins/youth-academy/prodigies");

test("prodigies: aged 7 to 12, nearly all low ranked, 1 in 100 at 1900+, 1 in 10,000 at 2300+", () => {
  const rand = M.rng("kids");
  const n = 120000;
  let high = 0, top = 0;
  for (let i = 0; i < n; i++) {
    const k = P.makeProdigy(rand, { id: i, name: "x", nation: null, month: "2026-01" });
    const best = P.bestOf(k);
    assert.ok(k.age >= 7 && k.age <= 12 && k.mmr.length === 3 && k.mmr.every((x) => x >= 50 && x <= 2500));
    assert.equal(k.peak, best);
    if (best >= 1900) high++;
    if (best >= 2300) top++;
    // whoever is up there has the talent for it, and nobody low is a hidden star
    if (best >= 2300) assert.ok(k.potential >= 92 && k.potential <= 97);
    else if (best >= 1900) assert.ok(k.potential >= 82 && k.potential <= 91);
    else assert.ok(k.potential <= 81 && best <= 1850);
  }
  assert.ok(Math.abs(high / n - 0.0101) < 0.0015, `1900+: ${high / n}`);
  assert.ok(top / n > 0.00002 && top / n < 0.0003, `2300+: ${top / n}`);
  assert.equal(P.chances("high").high.chance, 0.02);
  assert.equal(P.chances("low").top.chance, 0.00005);
});

test("prodigies: the MMR grows towards the talent, an estimate gets narrower, at 15 a report like a scout's", () => {
  for (let seed = 0; seed < 60; seed++) {
    const rand = M.rng(seed);
    const k = P.makeProdigy(rand, { id: 1, name: "Mika", nation: "de", month: "2026-01", talent: "high" });
    const from = P.bestOf(k);
    k.followed = 0;
    const wide = P.estimateWidth(k);
    while (k.age < 15) {
      for (let m = 0; m < 12; m++) P.growMonth(k, rand), k.followed++;
      k.age++;
    }
    assert.ok(k.log.length <= P.HISTORY);
    assert.ok(Math.abs(P.bestOf(k) - Math.max(P.mmrAt15(k.potential), from)) < 260, `${from} -> ${P.bestOf(k)}, meant ${P.mmrAt15(k.potential)}`);
    assert.ok(P.estimateWidth(k) < wide && P.estimateWidth(k) >= 3);
    const r = P.toProspect(k, rand, 77);
    assert.equal(r.status, "report");
    assert.equal(r.age, 15);
    assert.ok(r.rating < r.potential && r.estLo <= r.potential && r.estHi >= r.potential && r.estLo > r.rating, JSON.stringify(r));
  }
});

test("prodigies: the board fills month by month, a pinned one stays and comes of age, the others are forgotten", async () => {
  const g = start();
  let v = await ya(g, "view");
  assert.deepEqual(v.kids, [], "no academy, nobody to look");
  assert.equal((await ya(g, "build")).ok, true);
  v = await ya(g, "view");
  assert.ok(v.kids.length >= P.PER_MONTH);
  assert.deepEqual((await ya(g, "view")).kids, v.kids, "asking again brings nobody else");
  assert.ok(v.kids.every((k) => k.potential === undefined), "the true potential stays hidden");
  assert.ok(v.kids.every((k) => k.prodigy && k.age <= 12 && k.yearsLeft >= 3));
  const mine = v.kids[0].id;
  assert.equal((await ya(g, "pin", { id: mine })).pinned, true);
  assert.equal((await ya(g, "pin", { id: "nobody" })).ok, false);
  g.advance(150);
  v = await ya(g, "view");
  assert.equal(v.kids[0].id, mine, "followed ones first");
  assert.ok(v.kids[0].followed >= 4 && v.kids[0].log.length >= 5);
  assert.ok(v.kids.length <= P.STAY_MONTHS * P.PER_MONTH + 1, `${v.kids.length} names`);
  // none of them is a player of the game
  const name = v.kids[0].name;
  assert.ok(!g.state.players.some((p) => p.name === name));
  // years go by: 15 now
  const d = g.state[SAVE_KEY].plugins["youth-academy"].data;
  d.kids.find((k) => k.id === mine).age = 14;
  const other = d.kids.find((k) => !k.pinned);
  other.age = 12;
  const mails = g.state.inbox.length;
  g.engine.startNextSeason(g.state, () => 0);
  v = await ya(g, "view");
  assert.ok(!v.kids.some((k) => k.id === mine) && !v.kids.some((k) => k.id === other.id), "15 now, and 13 without a pin");
  const report = v.prospects.find((p) => p.name === name);
  assert.ok(report && report.status === "report" && report.age === 15 && report.rating === undefined);
  assert.ok(g.state.inbox.length > mails && g.state.inbox.some((m) => m.title.includes(name)));
  assert.equal((await ya(g, "enroll", { id: report.id })).ok, true, "from here on like every other prospect");
});

test("prodigies: twelve on the board at most, off in the settings nobody turns up, an older save starts empty", async () => {
  const g = start();
  assert.equal((await ya(g, "build")).ok, true);
  const d = g.state[SAVE_KEY].plugins["youth-academy"].data;
  let pinned = 0;
  for (let i = 0; i < 40 && pinned < P.PINS; i++) {
    for (const k of (await ya(g, "view")).kids) if (!k.pinned && pinned < P.PINS && (await ya(g, "pin", { id: k.id })).ok) pinned++;
    g.advance(31);
  }
  let v = await ya(g, "view");
  assert.equal(v.kidsRules.pinned, P.PINS);
  const free = v.kids.find((k) => !k.pinned);
  assert.equal((await ya(g, "pin", { id: free.id })).ok, false, "the board is full");
  assert.equal((await ya(g, "pin", { id: v.kids[0].id, on: false })).pinned, false);
  assert.equal((await ya(g, "pin", { id: free.id })).ok, true);
  // a save from before has no list at all
  delete d.kids;
  delete d.kidsMonth;
  v = await ya(g, "view");
  assert.ok(v.kids.length > 0 && v.kids.every((k) => !k.pinned));
});

// ------------------------------------------------------------------ from Billy's Youth Academy: long searches, specialisations, bills

const X = require("../core/plugins/youth-academy/extras");
const WORLD = require("../core/plugins/youth-academy/countries");
/** a club with an academy of this level, money and one scout who is free */
function withAcademy(level, budget = 50000000) {
  const g = boot(["staff", "youth-academy"]);
  g.state.season = 1;
  g.state.teams[0].budget = budget;
  g.state.teams[0].wageBudget = 200000;
  g.inst("youth-academy").data(g.state).level = level;
  return g;
}

test("long searches: the chances add up, the scout's eye, his region and abroad move them, never under a fifth of plain ones", () => {
  for (const tier of [1, 2, 3])
    for (const abroad of [false, true])
      for (const own of [false, true])
        for (const eye of [0, 5])
          for (const talent of ["low", "normal", "high"]) {
            const o = X.oddsOf({ tier, abroad, own, eye, talent });
            assert.ok(Math.abs(o.standard + o.promising + o.prodigy - 1) < 0.003);
            assert.ok(o.standard >= 0.199 && o.promising >= 0 && o.prodigy >= 0, JSON.stringify(o));
          }
  assert.deepEqual(X.oddsOf({ tier: 1 }), { standard: 0.7, promising: 0.25, prodigy: 0.05 });
  assert.deepEqual(X.oddsOf({ tier: 1, abroad: true }), { standard: 0.65, promising: 0.25, prodigy: 0.1 });
  assert.ok(X.oddsOf({ tier: 2, own: true }).promising > X.oddsOf({ tier: 2 }).promising);
  assert.ok(X.oddsOf({ tier: 3, eye: 5 }).prodigy > X.oddsOf({ tier: 3 }).prodigy);
});

test("long searches: who is found fits the chances, the truth is inside every estimate and its middle says nothing", () => {
  const rand = M.rng("long");
  const all = [];
  let id = 1;
  while (all.length < 6000) all.push(...X.findLong(rand, { count: [1, 3], tier: 2, odds: X.oddsOf({ tier: 2 }), coach: 0, name: () => "x", nation: () => "France", nextId: () => id++ }));
  const share = (f) => all.filter(f).length / all.length;
  assert.ok(Math.abs(share((p) => p.potential >= 90) - 0.1) < 0.02);
  assert.ok(Math.abs(share((p) => p.potential >= 80 && p.potential < 90) - 0.35) < 0.03);
  for (const p of all) {
    assert.ok(p.rating >= 40 && p.rating <= 69 && p.potential > p.rating && p.potential <= 99);
    assert.ok(p.ratingLo <= p.rating && p.rating <= p.ratingHi && p.ratingHi - p.ratingLo === 10 && p.ratingLo >= 40 && p.ratingHi <= 69);
    assert.ok(p.estLo <= p.potential && p.potential <= p.estHi && p.estHi <= 99 && p.estHi - p.estLo <= 20);
  }
  assert.ok(share((p) => (p.estLo + p.estHi) / 2 === p.potential) < 0.2);
  assert.equal(X.addMonths("2026-08-31", 6), "2027-02-28");
  assert.equal(X.addMonths("2025-12-05", 2), "2026-02-05");
  assert.equal(Object.values(WORLD.COUNTRIES).flat().length, 204);
  assert.deepEqual(Object.keys(WORLD.COUNTRIES).sort(), M.REGIONS.slice().sort());
});

test("long searches: any country at any time, paid at once, the scout is away until then, the same people after loading", async () => {
  const g = withAcademy(1);
  const before = g.state.teams[0].budget;
  const r = await ya(g, "search", { scoutId: 1, months: 4, nation: "Japan" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.search.region, "apac");
  assert.equal(r.search.endDate, "2026-05-05");
  assert.equal(before - g.state.teams[0].budget, 70000, "abroad, four months");
  assert.equal((await ya(g, "search", { scoutId: 1, months: 2 })).ok, false, "he is away");
  assert.equal((await ya(g, "search", { scoutId: 1, months: 3 })).ok, false);
  assert.equal(g.engine.startScouting(g.state, 11).ok, false, "nor can he watch a player");
  const saved = JSON.stringify(g.state);
  g.advance(119);
  assert.equal((await ya(g, "view")).prospects.length, 0);
  g.advance(1);
  const found = (await ya(g, "view")).prospects;
  assert.ok(found.length >= 1 && found.length <= 2);
  assert.ok(found.every((p) => p.nation === "Japan" && p.age === 15 && p.rating === undefined && p.potential === undefined && p.coached === undefined));
  assert.ok(g.state.inbox.some((m) => m.rlcStaff === "scout" && /Talentsuche: \d gefunden/.test(m.title)));
  assert.equal(g.kernel.services.get("staff").scouts(g.state)[0].busy, null, "he is back");
  g.state = JSON.parse(saved);
  g.advance(120);
  assert.deepEqual((await ya(g, "view")).prospects.map((p) => [p.name, p.estLo]), found.map((p) => [p.name, p.estLo]));
});

test("long searches: whose contract ends while he is away comes back with nothing, and there is a word about it", async () => {
  const g = withAcademy(1);
  await ya(g, "search", { scoutId: 1, months: 6 });
  g.state.staff = [];
  g.advance(1);
  assert.equal(g.inst("youth-academy").data(g.state).searches.length, 0);
  assert.ok(g.state.inbox.some((m) => m.title === "Talentsuche abgebrochen"));
});

test("specialisations: from level 5, rank II at 10, another one once a season and from rank I again", async () => {
  let g = withAcademy(4);
  assert.match((await ya(g, "specialise", { id: "lab" })).error, /Stufe 5/);
  g = withAcademy(5);
  assert.equal((await ya(g, "specialise", { id: "residence" })).ok, false, "places are bought here");
  const money = g.state.teams[0].budget;
  assert.equal((await ya(g, "specialise", { id: "lab" })).ok, true);
  assert.equal(money - g.state.teams[0].budget, 1500000);
  assert.match((await ya(g, "specialiseMore")).error, /Stufe 10/);
  g.inst("youth-academy").data(g.state).level = 10;
  assert.equal((await ya(g, "specialiseMore")).ok, true);
  const v = await ya(g, "view");
  assert.deepEqual(v.spec.now, { id: "lab", rank: 2 });
  assert.ok(Math.abs(v.gain - (M.LEVELS[9].gain + 0.15)) < 1e-9);
  assert.equal((await ya(g, "specialise", { id: "hub" })).ok, true, "the first choice does not use up the season's change");
  assert.deepEqual((await ya(g, "view")).spec.now, { id: "hub", rank: 1 });
  assert.match((await ya(g, "specialise", { id: "lab" })).error, /einmal pro Saison/);
  g.state.season = 2;
  assert.equal((await ya(g, "specialise", { id: "lab" })).ok, true);
});

test("specialisations: each does what it says", async () => {
  const e = (id, rank) => M.expectedAcademyWeek(5, 0, 1, 10, X.growth({ spec: { id, rank } }));
  for (const id of ["training", "lab", "second"]) assert.ok(e(id, 1) > e(null, 1) * 1.1 && e(id, 2) > e(id, 1), id);
  assert.equal(e("hub", 2), e(null, 1));
  const extra = X.growth({ spec: { id: "second", rank: 2 } });
  const rand = M.rng("second");
  let sum = 0;
  for (let i = 0; i < 20000; i++) sum += M.growWeek({ rating: 50, potential: 90 }, 5, 0, 1, rand, extra);
  assert.ok(Math.abs(sum / 20000 - e("second", 2)) < 0.004);

  // the hub: free, abroad too, a month sooner at rank II
  const g = withAcademy(10);
  g.inst("youth-academy").data(g.state).spec = { id: "hub", rank: 2 };
  const money = g.state.teams[0].budget;
  const r = await ya(g, "search", { scoutId: 1, months: 6, region: "na" });
  assert.equal(r.search.endDate, "2026-06-05");
  assert.equal(g.state.teams[0].budget, money);
  assert.equal(g.state.ledger.at(-1).amount, 0);
  assert.equal((await ya(g, "view")).searchFee, 0);

  // trial days: one at home for nothing, one abroad with rank II, then not before the next season
  const h = withAcademy(5);
  h.inst("youth-academy").data(h.state).spec = { id: "trials", rank: 1 };
  const t = await ya(h, "trial", { kind: "home" });
  assert.ok(t.ok && t.found >= 1 && t.found <= 2 && t.fee === 0);
  assert.equal((await ya(h, "trial", { kind: "home" })).ok, false);
  assert.match((await ya(h, "trial", { kind: "abroad", region: "na" })).error, /Rang II/);
  h.inst("youth-academy").data(h.state).spec.rank = 2;
  assert.equal((await ya(h, "trial", { kind: "abroad", region: "eu" })).ok, false, "that is home");
  assert.equal((await ya(h, "trial", { kind: "abroad", region: "na" })).ok, true);
  h.state.season = 2;
  assert.equal((await ya(h, "trial", { kind: "home" })).ok, true);
});

test("bills: what the club cannot pay is owed, after twelve weeks the academy stands still, paid it goes on", async () => {
  const g = withAcademy(5, 0);
  const d = g.inst("youth-academy").data(g.state);
  d.prospects = [{ id: 1, name: "Kid", age: 15, rating: 50, potential: 90, estLo: 80, estHi: 95, status: "academy", gained: 0, week: 0 }];
  g.advance(1);
  g.advance(7 * 11);
  assert.equal(g.state.teams[0].budget, 0, "never below nothing");
  assert.ok(d.owed > 0 && d.missed === 11);
  const grown = d.prospects[0].rating;
  assert.ok(grown > 50);
  g.advance(7 * 3);
  assert.equal((await ya(g, "view")).stopped, true);
  const still = d.prospects[0].rating;
  g.advance(7 * 4);
  assert.equal(d.prospects[0].rating, still, "nobody trains");
  assert.match((await ya(g, "search", { scoutId: 1, months: 2 })).error, /steht still/);
  assert.equal((await ya(g, "payOwed")).ok, false);
  g.state.teams[0].budget = 10000000;
  const r = await ya(g, "payOwed");
  assert.equal(r.ok, true);
  assert.equal(g.state.teams[0].budget, 10000000 - r.paid);
  g.advance(14);
  assert.ok(d.prospects[0].rating > still);
  assert.equal(g.state.inbox.filter((m) => m.title === "Die Akademie steht still").length, 1);

  // with a financial director nobody has to think of it; without his payments the next bill takes it along
  g.state.teams[0].budget = 0;
  g.advance(7);
  assert.ok(d.owed > 0);
  await g.call("staff", "hire", { role: "financial_director", tier: 1 });
  g.state.teams[0].budget = 1000000;
  g.advance(1);
  assert.equal(d.owed, undefined);
});

test("academy: a name can be changed and goes with him; a substitute earns the game's share; the month is written down", async () => {
  const g = withAcademy(3);
  const d = g.inst("youth-academy").data(g.state);
  const kid = (id, name) => ({ id, name, age: 16, rating: 60, potential: 90, estLo: 80, estHi: 95, status: "academy", gained: 0, week: 0, coached: 2 });
  d.prospects = [kid(1, "Aaa"), kid(2, "Bbb")];
  d.nextId = 3;
  for (const bad of ["x", "", "a".repeat(25), "P1", "<b>hi</b>"]) assert.equal((await ya(g, "rename", { id: 1, name: bad })).ok, false, bad);
  assert.equal((await ya(g, "rename", { id: 1, name: "  New   Name " })).name, "New Name");
  g.advance(1);
  g.advance(35);
  const v = await ya(g, "view");
  assert.ok(v.prospects[0].log.length >= 1 && v.prospects[0].log[0].hits > 0);
  assert.ok(g.state.inbox.some((m) => m.rlcStaff === "youth_coach" && /New Name \(16\): 60\.00/.test(m.body)));
  const p = v.prospects[0];
  assert.ok(p.subWage < p.wage);
  const r = await ya(g, "sign", { id: 1, role: "sub" });
  assert.equal(r.ok, true, r.error);
  assert.equal(r.wage, p.subWage);
  const pro = g.state.players.find((x) => x.id === r.playerId);
  assert.equal(pro.name, "New Name");
  assert.equal(pro.rlcCoachPotential, 2);
  assert.equal((await ya(g, "sign", { id: 2 })).wage, p.wage, "as before without a word about it");
});

test("the add-on's academy comes with its level up to ten and its specialisation; its residence becomes places", () => {
  const o = { date: "2026-01-05", players: [], teamId: 0, nextId: () => 1 };
  const from = (spec) => M.fromAddon({ youthAcademy: { tier: 10, spec } }, o);
  assert.equal(from(null).level, 10);
  assert.deepEqual(from({ id: "scouting_hub", rank: 2 }).spec, { id: "hub", rank: 2 });
  assert.equal(from({ id: "residence", rank: 2 }).extraPlaces, 5);
  assert.equal(from({ id: "residence", rank: 2 }).spec, undefined);
});

test("loans: a mail a month about how they go, among the staff's reports", async () => {
  const g = withAcademy(1);
  await g.call("staff", "hire", { role: "loan_manager", tier: 1 });
  const v = await ya(g, "view");
  const p = v.squadLoans.find((x) => x.canLoan);
  const long = p.offers.slice().sort((a, b) => b.weeks - a.weeks)[0];
  assert.equal((await ya(g, "loan", { playerId: p.playerId, hostId: long.hostId, weeks: long.weeks })).ok, true);
  g.state.fixtures.push({ id: 900, homeId: long.hostId, awayId: 99, date: "2026-01-10", played: true, homeWins: 3, awayWins: 0 });
  g.advance(28);
  const mails = g.state.inbox.filter((m) => m.rlcStaff === "loan_manager" && m.title === "Leihen: der letzte Monat");
  assert.equal(mails.length, 1);
  assert.match(mails[0].body, new RegExp(`${p.name} bei ${long.hostName}: 1 Spiele, 1 Siege`));
});

test("club business: the staff's engineer builds for less, the media trainer brings more", async () => {
  const L = require("../core/plugins/club-business/logic");
  const g = withAcademy(1);
  const state = g.state;
  const view = (more) => L.view(state, L.defaults(), { money: String, text: String, ...more }, {}).buildings.find((b) => b.key === "store");
  assert.equal(view({ discount: () => 0.3 }).price, view({}).price * 0.7);
  const box = L.defaults();
  const money = state.teams[0].budget;
  assert.equal(L.buy(state, box, { discount: () => 0.3, ledger() {}, mail() {}, text: String, money: String }, "store").ok, true);
  assert.equal(money - state.teams[0].budget, view({}).price * 0.7);
});

test("academy: a name somebody else took in the meantime is exchanged, no number is put behind it (issue 217)", async () => {
  const g = start();
  const [p] = await withProspects(g);
  const was = p.name;
  g.state.players.push({ ...g.state.players[0], id: 987654, name: was, teamId: -1 });
  const r = await ya(g, "sign", { id: p.id });
  assert.equal(r.ok, true, r.error);
  assert.notEqual(r.name, was);
  assert.ok(!r.name.startsWith(was), "not the old one with something behind it: " + r.name);
  assert.equal(g.state.players.filter((x) => x.name.toLowerCase() === r.name.toLowerCase()).length, 1);
});
