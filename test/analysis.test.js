"use strict";

/**
 * Analysis (core/plugins/analysis): the numbers on a small made-up region, what the coach finds and does not find, one
 * press on a suggestion, the heatmaps in the save, and the page as the menu draws it.
 */
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const A = require("../core/plugins/analysis/lib");
const T = require("../core/plugins/analysis/talk");
const HEAT = require("../core/plugins/analysis/heat");
const { loadMain, loadWindow } = require("../sdk/testing");

const DIR = path.join(__dirname, "..", "core", "plugins", "analysis");
const L = (id, goals, assists, saves, shots) => ({ id, name: "P" + id, goals, assists, saves, shots, points: goals * 100 + assists * 50 + saves * 50 + shots * 10 });

let nextId = 1;
/** a series: every game as [home lines, away lines] */
function series(homeId, awayId, date, games, more) {
  const f = {
    id: nextId++, homeId, awayId, date, played: true, eventId: 1, bestOf: 5, userPlayed: false,
    games: games.map(([h, a]) => {
      const sum = (x, k) => x.reduce((n, l) => n + l[k], 0);
      return { simulated: true, homeGoals: sum(h, "goals"), awayGoals: sum(a, "goals"), homeShots: sum(h, "shots"), awayShots: sum(a, "shots"), homeSaves: sum(h, "saves"), awaySaves: sum(a, "saves"), overtime: false, homeLines: h, awayLines: a };
    }),
    ...more,
  };
  return f;
}
const ours = (o = {}) => [L(1, o.g1 ?? 1, 1, 1, o.s1 ?? 3), L(2, o.g2 ?? 1, 1, 1, 3), L(3, o.g3 ?? 1, 0, o.v3 ?? 2, 3)];
const theirs = (t, g = 2) => [L(t * 10 + 1, g, 0, 1, 4), L(t * 10 + 2, 0, 1, 2, 3), L(t * 10 + 3, 0, 1, 1, 2)];

/** four clubs of one region and one of another; club 0 is the user's, with somebody on the bench */
function career(more = {}) {
  nextId = 1;
  const players = [];
  const add = (id, teamId, x) => players.push({ id, name: "P" + id, teamId, rating: 80, form: 0, morale: 70, benchedRun: 0, ...x });
  [1, 2, 3].forEach((id) => add(id, 0));
  add(4, 0, { rating: 79, benchedRun: 2 });
  for (const t of [1, 2, 3, 4]) [1, 2, 3].forEach((n) => add(t * 10 + n, t));
  const teams = [0, 1, 2, 3, 4].map((id) => ({ id, name: "Club " + id, abbrev: "C" + id, region: id === 4 ? "na" : "eu", playerIds: id ? [id * 10 + 1, id * 10 + 2, id * 10 + 3] : [1, 2, 3, 4], lineup: id ? undefined : [1, 2, 3] }));
  const fixtures = [];
  const rest = (date) => {
    const pair = (a, b) => fixtures.push(series(a, b, date, [0, 1, 2].map(() => [theirs(a, 3), theirs(b, 2)])));
    pair(1, 2);
    pair(2, 3);
    pair(3, 1);
  };
  rest("2026-11-01");
  rest("2026-11-08");
  return { mode: "manager", season: 1, currentDate: "2026-12-01", userTeamId: 0, userPlayerId: 1, userRegion: "eu", teams, players, fixtures, events: [{ id: 1, name: "Open 1" }], staff: [], pendingMatch: null, ...more };
}
const own = (state, n, games) => {
  for (let i = 0; i < n; i++) state.fixtures.push(series(i % 2 ? 1 + (i % 3) : 0, i % 2 ? 0 : 1 + (i % 3), `2026-11-${10 + i}`, games(i).map(([a, b]) => (i % 2 ? [b, a] : [a, b]))));
  return state;
};

test("analysis: a series seen from the club, home or away, and every shot has one end", () => {
  const s = own(career(), 2, () => [[ours(), theirs(1)], [ours({ g1: 0, g2: 0, g3: 0 }), theirs(1)], [ours(), theirs(1)]]);
  const a = A.analyse(s);
  assert.equal(a.matches.length, 2);
  for (const m of a.matches) {
    assert.deepEqual([m.score, m.won, m.event], [[2, 1], true, "Open 1"], "the same at home and away");
    assert.deepEqual([m.us.goals, m.us.shots, m.them.goals, m.them.shots], [6, 27, 6, 27]);
    for (const x of [m.us, m.them]) assert.equal(x.goals + x.saved + x.missed, x.shots, "goals, saved and missed add up to the shots");
    assert.equal(m.us.saved, 12, "what the others saved");
    assert.deepEqual(m.lines.map((l) => l.games), [3, 3, 3]);
  }
  assert.equal(a.five.seriesWon, 2);
  assert.deepEqual(A.shotsOf(3, 4, 5), { shots: 4, goals: 4, saved: 0, missed: 0 }, "more goals than shots in an old save: never below zero");
});

test("analysis: only the club's real 3v3 series count, and the region is the club's own", () => {
  const s = own(career(), 3, () => [[ours(), theirs(1)], [ours(), theirs(1)]]);
  const before = A.analyse(s);
  const g = [[ours({ g1: 9, s1: 9 }), theirs(1)]];
  for (const more of [{ rlcRanked: {} }, { rlcShow: {} }, { duelId: 3 }, { mode: 2 }, { wcId: 1 }, { rlcSixMans: {} }, { played: false }]) s.fixtures.push(series(0, 1, "2026-11-30", g, more));
  assert.deepEqual(A.analyse(s), before);
  for (let i = 0; i < 3; i++) s.fixtures.push(series(4, 1, "2026-11-20", [0, 1, 2].map(() => [theirs(4, 9), theirs(1, 0)])));
  const a = A.analyse(s);
  assert.ok(!a.clubs.some((c) => c.id === 4) && !a.pool.some((p) => p.club === 4), "a club of another region is not in the comparison");
  assert.deepEqual(a.clubs.map((c) => c.id).sort(), [0, 1, 2, 3]);
});

test("analysis: club and players against the region, few against is better", () => {
  const s = own(career(), 3, () => [[ours({ g1: 2, s1: 4 }), theirs(1, 1)], [ours({ g1: 2, s1: 4 }), theirs(1, 1)]]);
  const a = A.analyse(s);
  const row = (k) => a.club.rows.find((r) => r.key === k);
  assert.deepEqual([row("wins").us, row("wins").place, a.club.of, a.club.record], [1, 1, 4, [3, 0]]);
  assert.equal(row("gf").us, 4);
  assert.deepEqual([row("ga").us, row("ga").place], [1, 1], "the fewest goals against is place 1");
  const p1 = a.people.find((p) => p.id === 1);
  assert.deepEqual([p1.line.goals, p1.line.acc, p1.places.goals, p1.last.series], [2, 0.5, 3, 3], "two strikers of the region score more");
  assert.equal(a.people.find((p) => p.id === 4).line, null, "who has not played has no numbers");
  assert.equal(a.team.goals, 24);
});

test("analysis: a new season shows last season's numbers until the club has played three series", () => {
  const s = own(career(), 4, () => [[ours(), theirs(1)], [ours(), theirs(1)]]);
  s.seasonHistory = [{ season: 1, fixtures: s.fixtures, teams: s.teams, players: s.players }];
  Object.assign(s, { season: 2, fixtures: [], currentDate: "2027-10-01" });
  let a = A.analyse(s);
  assert.deepEqual([a.season, a.now, a.matches.length], [1, false, 4]);
  own(s, 3, () => [[ours(), theirs(1)]]);
  a = A.analyse(s);
  assert.deepEqual([a.season, a.now, a.matches.length, a.matches[0].season, a.matches[4].season], [2, true, 5, 2, 1], "the last five go over the turn of the season");
  assert.equal(A.analyse(career()).matches.length, 0, "a career's first day");
});

// ------------------------------------------------------------------ the coach

const squad = (o = {}) => [1, 2, 3, 4].map((id) => ({ id, name: "P" + id, eff: 80, form: 0, morale: 70, bench: 0, starts: id < 4, fit: true, trains: true, ...(id === 4 ? { eff: 75 } : {}), ...(o[id] || {}) }));
const kinds = (a, sq) => T.findings(a, { squad: sq || squad() }).map((f) => f.kind);

test("coach: ordinary numbers give him nothing to say", () => {
  const s = own(career(), 5, () => [[ours(), theirs(1)], [ours(), theirs(1, 3)], [ours(), theirs(1)]]);
  assert.deepEqual(kinds(A.analyse(s)), []);
  assert.deepEqual(T.findings(A.analyse(career()), { squad: squad() }), [], "nor does a career without a match");
});

test("coach: a striker who does not score, with the numbers it comes from; nobody is sent to training for nothing", () => {
  const s = own(career(), 5, () => [0, 1, 2].map(() => [[L(1, 0, 1, 2, 4), L(2, 1, 1, 1, 3), L(3, 2, 0, 1, 4)], theirs(1)]));
  const a = A.analyse(s);
  const f = T.findings(a, { squad: squad() }).find((x) => x.kind === "cold");
  assert.deepEqual([f.vars.name, f.vars.goals, f.vars.shots, f.vars.p, f.act], ["P1", 0, 60, 0, { type: "train", pid: 1 }]);
  assert.ok(!kinds(a, squad({ 1: { trains: false } })).includes("cold"), "training no longer helps him");
  assert.ok(!kinds(a, squad({ 1: { starts: false } })).includes("cold"), "he does not play any more");
});

test("coach: the bench is stronger only when form makes it so, and only when he can play", () => {
  const a = A.analyse(own(career(), 3, () => [[ours(), theirs(1)], [ours(), theirs(1, 3)]]));
  const out = squad({ 2: { eff: 76, form: -4 }, 4: { eff: 78 } });
  const f = T.findings(a, { squad: out })[0];
  assert.deepEqual([f.kind, f.act, f.vars.a, f.vars.b], ["stronger", { type: "start", pid: 4, out: 2 }, 78, 76]);
  assert.ok(!kinds(a, squad({ 2: { eff: 76, form: 0 }, 4: { eff: 78 } })).includes("stronger"), "a manager who plays the weaker one on purpose hears nothing");
  assert.ok(!kinds(a, squad({ 2: { eff: 76, form: -4 }, 4: { eff: 78, fit: false } })).includes("stronger"));
});

test("coach: at most so many things, nobody twice, one piece of good news", () => {
  const f = (kind, weight, pid) => ({ kind, weight, vars: {}, act: pid ? { type: "train", pid } : null });
  assert.deepEqual(T.pick([f("cold", 9, 1), f("open", 8, 1), f("hot", 7), f("wall", 6), f("blunt", 5)], 3).map((x) => x.kind), ["cold", "hot", "blunt"]);
  for (const kind of Object.keys(T.TEXT)) for (const text of T.TEXT[kind]) assert.ok(text.de && text.en && !/ß/.test(text.de), kind);
});

test("coach: two more sessions take free ones first, then from whoever has the most", () => {
  assert.deepEqual(T.moreTraining([null, 1, null, null, 2], 3), [3, 1, 3, null, 2]);
  assert.deepEqual(T.moreTraining([1, 1, 1, 2, 3], 3).filter((x) => x === 3).length, 3);
  assert.deepEqual(T.moreTraining([3, 3, 3, 3, 3], 3), [3, 3, 3, 3, 3]);
  assert.deepEqual(T.moreTraining([], 3), []);
});

// ------------------------------------------------------------------ the main part

const coachStaff = (roles) => ({ members: (s, role) => (roles[role] ? [{ id: 1, role, name: "Coach " + role, tier: roles[role], wage: 1 }] : []) });
function boot(state, roles, settings) {
  const slots = [null, null, null, null, null];
  const league = {
    effRating: (p) => p.rating + p.form,
    moraleOf: (p) => p.morale,
    absenceOf: (s, p) => p.absence || null,
    trainingHeld: () => ({}),
    trainingPlan: () => slots.map((pid) => ({ pid })),
    setTrainingSlot: (s, i, pid) => ((slots[i] = pid), { ok: true }),
  };
  const main = loadMain(DIR, { state, language: "en" });
  main.services.set("staff", coachStaff(roles));
  main.ctx.t = (x, vars) => String(x.en).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
  main.ctx.game.get = (scope, name) => league[name];
  for (const [k, v] of Object.entries(settings || {})) main.settings.set(k, v, state);
  return { main, slots };
}
const weak = () => own(career(), 5, () => [0, 1, 2].map(() => [[L(1, 0, 1, 2, 4), L(2, 1, 1, 1, 3), L(3, 2, 0, 1, 4)], theirs(1)]));

test("analysis: a manager without an analyst sees the last matches, with one everything; the coach needs a coach", async () => {
  const a = await boot(weak(), {}).main.invoke("view");
  assert.deepEqual([a.manager, a.open, a.matches.length, a.club, a.talk], [true, false, 5, undefined, null]);
  const b = await boot(weak(), { data_analyst: 1 }).main.invoke("view");
  assert.ok(b.open && b.club && b.people.length === 4 && b.talk === null);
  const c = await boot({ ...weak(), mode: "player" }, {}).main.invoke("view");
  assert.ok(!c.manager && c.open && c.club && c.talk === null, "a player career has it without anybody");
});

test("coach: one press on a suggestion, once per series, and it stays what he said", async () => {
  const state = weak();
  const { main, slots } = boot(state, { assistant_coach: 1 });
  const v = await main.invoke("view");
  const i = v.talk.list.findIndex((f) => f.kind === "cold");
  assert.ok(v.talk.list[i].can && /P1/.test(v.talk.list[i].says) && !/[{}]/.test(v.talk.list[i].says));
  assert.equal((await main.invoke("take", { i })).ok, true);
  assert.deepEqual(slots, [1, 1, null, null, null]);
  assert.equal((await main.invoke("take", { i })).ok, false, "not twice");
  const after = await main.invoke("view");
  assert.deepEqual([after.talk.taken, after.talk.list[i].taken, after.talk.list.some((f) => f.can)], [i, true, false]);
  state.fixtures.push(series(0, 2, "2026-11-28", [[ours(), theirs(2)], [ours(), theirs(2)]]));
  assert.equal((await main.invoke("view")).talk.taken, null, "a new series, a new talk");
  state.pendingMatch = 99;
  const w = await main.invoke("view");
  assert.ok(!w.talk.list.some((f) => f.can), "not during a match");
});

test("coach: he puts somebody else in the line-up, and by himself only when he is told to", async () => {
  const make = () => {
    const s = own(career(), 3, () => [[ours(), theirs(1)], [ours(), theirs(1, 3)]]);
    s.players.find((p) => p.id === 2).form = -4;
    return s;
  };
  const a = make();
  const { main } = boot(a, { assistant_coach: 1 });
  await main.emit("game:day-advanced", { state: a });
  assert.deepEqual(a.teams[0].lineup, [1, 2, 3], "nothing by himself");
  assert.equal((await main.invoke("take", { i: 0 })).ok, true);
  assert.deepEqual([a.teams[0].lineup, a.teams[0].playerIds], [[1, 4, 3], [1, 4, 3, 2]]);
  const b = make();
  const auto = boot(b, { assistant_coach: 1 }, { auto: true }).main;
  await auto.emit("game:day-advanced", { state: b });
  assert.deepEqual(b.teams[0].lineup, [1, 4, 3]);
  b.teams[0].lineup = [1, 2, 3];
  await auto.emit("game:day-advanced", { state: b });
  assert.deepEqual(b.teams[0].lineup, [1, 2, 3], "the manager put it back: he leaves it");
});

test("heatmaps: the games of a series add up, small in the save, ten series, only the club's own matches", async () => {
  const heat = (v, n = 100) => ({ cols: 2, rows: 2, grid: [v, 0, 0, 10], samples: n, avgSpeed: 1000 + v, supersonicPct: 10, airPct: 20, boostAvg: null, thirds: [50, 30, 20] });
  let h = HEAT.keep({}, "1:5", heat(30));
  h = HEAT.keep(h, "1:5", heat(10));
  const x = HEAT.open(h["1:5"]);
  assert.deepEqual([x.games, x.samples, x.grid, x.avgSpeed, x.boostAvg], [2, 200, [40, 0, 0, 21], 1020, null]);
  for (let i = 0; i < 20; i++) h = HEAT.keep(h, "2:" + i, heat(5));
  assert.deepEqual([Object.keys(h).length, Object.keys(h)[9]], [10, "2:19"]);
  assert.deepEqual(HEAT.keep({}, "1:1", { cols: 2, rows: 2, grid: [1], samples: 4 }), {}, "a broken one is not kept");

  const state = weak();
  const { main } = boot(state, {});
  const last = (await main.invoke("view")).matches[0];
  await main.emit("bm:match-report", { heat: heat(30) });
  assert.equal((await main.invoke("view")).matches[0].heat, null, "no match of the club is on");
  state.pendingMatch = last.id;
  await main.emit("bm:match-report", { heat: heat(30), online: true });
  await main.emit("bm:match-report", { heat: heat(30) });
  assert.equal((await main.invoke("view")).matches[0].heat.games, 1);
});

// ------------------------------------------------------------------ the page

test("analysis page: every part draws in the menu, also with nothing played and without staff", async () => {
  const text = (el) => el.textContent.replace(/\s+/g, " ");
  const open = async (state, roles, part, extra) => {
    const { main } = boot(state, roles);
    const win = loadWindow(DIR, { ingame: true, language: "en", snapshot: { career: { ...state } }, invoke: (name, p) => main.invoke(name, p), ...extra });
    return { el: await win.ingame.render("analysis.main", part), win };
  };
  const all = { data_analyst: 1, assistant_coach: 1 };
  assert.match(text((await open(weak(), all, "matches")).el), /Club [123].*Goals.*Shots.*Saves/);
  assert.match(text((await open(weak(), all, "coach")).el), /P1 hardly scores: 0 goals from 60 shots.*More training for P1/);
  assert.match(text((await open(weak(), all, "club")).el), /Goals per game.*Region's average.*Place \d of 4/);
  assert.match(text((await open(weak(), all, "players")).el), /P3.*Points per game/);
  assert.match(text((await open(weak(), all, "compare")).el), /Shares in the team/);
  assert.match(text((await open(weak(), {}, "coach")).el), /You have no assistant coach/);
  assert.match(text((await open(weak(), {}, "club")).el), /You have no data analyst/);
  assert.match(text((await open(career(), all, "matches")).el), /No match played yet/);
});

test("a player's part in the goals and his saves per goal against come from the matches he played", () => {
  const a = A.analyse(own(career(), 3, () => [[ours(), theirs(1)]]));
  const line = (id) => a.people.find((p) => p.id === id).line;
  assert.deepEqual([line(1).part, line(3).part, line(3).svga], [0.667, 0.333, 1], "a goal and an assist of three goals; two saves, two goals against");
});
