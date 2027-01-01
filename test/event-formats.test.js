"use strict";
// The fixed events of a career with a format of their own (plugin event-formats): what can be chosen, the places of the
// regions, the events played out, the same for the EWC and for the seasons of RLCS History, and that a career nobody
// edits has nothing of it.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadMain } = require("../sdk/testing");
const F = require("../core/plugins/event-formats/formats");
const P = require("../core/plugins/event-formats/places");
const Play = require("../core/plugins/event-formats/play");
const Past = require("../core/plugins/event-formats/past");
const EWC = require("../core/plugins/ewc/ewc");
const E = require("../core/plugins/ewc/engine");
const V = require("../core/plugins/historical/view");
const records = require("../core/plugins/historical/records");

const REGIONS = ["eu", "na", "sam", "oce", "mena", "apac", "ssa"];
const RLCS = { eu: 5, na: 4, sam: 2, oce: 1, mena: 2, apac: 1, ssa: 1 };
const BO = { qualifier: 1, groups: 3, swiss: 3, playoffs: 5, semi: 5, final: 7 };
const TYPES = [{}, { type: "swiss" }, { type: "swiss", playoff: "de", reset: true }, { type: "swiss", playoff: "rlcs" }, { type: "swiss", wins: 2, losses: 2 }, { type: "de", reset: true }, { type: "de", reset: false }, { type: "se", third: true }, { type: "groups", groupKind: "rr", groups: 4, advance: 2, playoff: "rlcs" }, { type: "groups", groupKind: "gsl", groups: 8, playoff: "se" }, { type: "open", cutTo: 16, playoff: "rlcs" }, { type: "league" }];

// ------------------------------------------------------------------ formats

test("event formats: the RLCS format is known as such, whatever else is set", () => {
  const c = F.clean("major", { size: 16, format: null, bo: BO });
  assert.equal(F.isBase("major", c.format, c.size), true);
  // settings that count only for another format do not make it another one
  assert.equal(F.isBase("major", { ...c.format, wins: 4, cutTo: 32, third: true }, 16), true);
  assert.equal(F.isBase("major", c.format, 20), false);
  assert.equal(F.isBase("major", { ...c.format, playoff: "se" }, 16), false);
  assert.equal(F.isBase("ewc", F.baseOf("ewc"), 16), true);
  assert.deepEqual(F.stagesOf(c, 16).map((s) => [s.t, s.expect, s.adv]), [["gsl", 16, 8], ["hybrid", 8, 1]]);
});

test("event formats: a playoff that does not fit becomes a knockout, another size gets groups that suit it", () => {
  assert.equal(F.clean("major", { size: 32, format: { type: "groups", groupKind: "gsl", groups: 8, playoff: "rlcs" }, bo: BO }).format.playoff, "se");
  for (const size of F.SIZES) {
    const c = F.clean("major", { size, format: F.fit(F.baseOf("major"), size), bo: BO });
    assert.ok(F.check("major", c, { days: 5, clubs: [] }).ok, `${size} teams at a Major`);
    assert.ok(F.playoffSize(c.format, size) >= 4, `${size} teams: playoffs`);
  }
});

test("event formats: too many rounds for the days and too few clubs are refused with a reason", () => {
  const long = F.clean("open", { size: 16, format: { type: "swiss", playoff: "de" }, bo: { ...BO, swiss: 5, playoffs: 7, semi: 7 } });
  const r = F.check("open", long, { days: 3, clubs: [] });
  assert.deepEqual([r.ok, r.why, r.vars.d], [false, "days", 3]);
  const big = F.clean("open", { size: 20, format: { type: "se" }, bo: BO });
  const few = F.check("open", big, { days: 3, clubs: [{ id: "eu", name: "Europe", clubs: 40 }, { id: "ssa", name: "Sub-Saharan Africa", clubs: 16 }] });
  assert.deepEqual([few.ok, few.why, few.vars], [false, "clubs", { region: "Sub-Saharan Africa", n: 16 }]);
});

test("event formats: the stages share the days in order, the last round is on the last day", () => {
  for (const size of F.SIZES)
    for (const format of TYPES) {
      const c = F.clean("worlds", { size, format, bo: BO });
      const { stages } = F.schedule(F.stagesOf(c, size), size, 6);
      let at = 0;
      for (const s of stages) {
        assert.ok(s.days[0] >= at && s.days[1] >= s.days[0] && s.days[1] <= 5, JSON.stringify([size, format, s.days]));
        at = s.days[0];
      }
      assert.equal(stages[stages.length - 1].days[1], 5);
    }
});

// ------------------------------------------------------------------ an event played out

/** a career with clubs and an event; a club with a small number is the stronger one */
const career = (n) => ({ currentDate: "2027-02-19", nextId: 5000, fixtures: [], teams: Array.from({ length: n }, (_, i) => ({ id: i, name: "Club " + i })) });
const strength = (id) => 100 - id;
function playOut(state, ev, c, own, mark) {
  Play.draw(ev, c, own);
  let over = false;
  for (let day = 0; day < 12 && !over; day++) {
    for (let pass = 0; pass < 40; pass++) {
      const by = new Map(state.fixtures.map((f) => [f.id, f]));
      over = Play.progress(state, ev, { fixture: (id) => by.get(id) || null, made: (f) => (by.set(f.id, f), f), strength, ...(mark ? { mark } : {}) });
      const due = state.fixtures.filter((f) => !f.played && f.date <= state.currentDate);
      if (over || !due.length) break;
      for (const f of due) {
        // (mostly the better club, sometimes not: every path through a bracket is used)
        const up = (f.homeId * 7 + f.awayId * 13 + f.id) % 5 === 0;
        const home = f.homeId < f.awayId !== up;
        f.homeWins = home ? Math.ceil(f.bestOf / 2) : 0;
        f.awayWins = home ? 0 : Math.ceil(f.bestOf / 2);
        f.played = true;
      }
    }
    if (!over) state.currentDate = E.dates.addDays(state.currentDate, 1);
  }
  return over;
}

test("event formats: every format ends within its days, with every club placed once", () => {
  for (const size of F.SIZES)
    for (const format of TYPES) {
      const c = F.clean("major", { size, format, bo: BO });
      if (!F.check("major", c, { days: 5, clubs: [] }).ok) continue;
      const state = career(size);
      const ev = { id: 1003, kind: "major", startDate: "2027-02-19", endDate: "2027-02-23", field: state.teams.map((t) => t.id) };
      const what = `${size} ${F.shapeOf(c.format, size)}`;
      assert.ok(playOut(state, ev, c), what + " is over");
      assert.ok(state.currentDate <= ev.endDate, what + " fits its days: " + state.currentDate);
      assert.equal(new Set(ev.order).size, size, what);
      assert.ok(state.fixtures.every((f) => f.played && f.eventId === 1003 && f.homeId !== f.awayId), what);
      assert.equal(ev.tiers[ev.order[0]], 1, what);
      // no club has two matches at once: every match of a round waits for the ones before
      assert.ok(ev.stages.every((s) => !s.parts || s.parts.every((p) => !p.out && !p.slots)), "a small save");
      // the pages know every stage
      const pages = V.stages(ev, state.fixtures);
      assert.equal(pages.length, ev.stages.length, what);
      assert.ok(pages.every((s) => s.done), what);
    }
});

test("event formats: other regions are played at once, without fixtures", () => {
  const c = F.clean("open", { size: 12, format: { type: "groups", groupKind: "rr", groups: 4, advance: 2, playoff: "rlcs" }, bo: BO });
  const ev = { id: 1200, kind: "open", startDate: "2027-01-16", endDate: "2027-01-18", field: Array.from({ length: 12 }, (_, i) => i) };
  Play.draw(ev, c, false);
  const order = Play.atOnce(ev, (m) => ({ winner: Math.min(m.teamA, m.teamB), winsW: 2, winsL: 1 }), strength);
  assert.equal(order.length, 12);
  assert.equal(order[0], 0);
  assert.ok(ev.slots.every((m) => m.winner != null && !m.fixtureId && !("a" in m)));
});

test("event formats: the career's series length follows into the stages to come, own lengths stay", () => {
  const c = F.clean("major", { size: 16, format: { type: "swiss", playoff: "se" }, bo: BO });
  const ev = { id: 1, startDate: "2027-02-19", endDate: "2027-02-23", field: Array.from({ length: 16 }, (_, i) => i) };
  Play.draw(ev, c, false);
  Play.relength(ev, { ...c, bo: { ...BO, playoffs: 7, semi: 7 } });
  assert.deepEqual([ev.stages[1].bo, ev.stages[1].late], [7, 7]);
  Play.draw(ev, c, true);
  Play.relength(ev, { ...c, bo: { ...BO, playoffs: 7 } });
  assert.equal(ev.stages[1].bo, 5);
});

// ------------------------------------------------------------------ places

test("places: the sum is always the event's, nobody is left without one", () => {
  for (const total of [8, 12, 14, 16, 20, 24, 28, 32]) {
    const s = P.spread(RLCS, REGIONS, total);
    assert.equal(P.sum(s), total);
    assert.ok(REGIONS.every((r) => s[r] >= 1 && s[r] <= P.mostOf(total, 99, 7)));
  }
  assert.deepEqual(P.spread(RLCS, REGIONS, 16), RLCS);
  let s = { ...RLCS };
  for (let i = 0; i < 60; i++) {
    const next = P.move(s, REGIONS[i % 7], i % 3 ? 1 : -1, RLCS);
    if (!next) continue;
    assert.equal(P.sum(next), 16);
    assert.ok(Object.values(next).every((n) => n >= 1));
    s = next;
  }
  assert.equal(P.move(RLCS, "ssa", -1, RLCS), null, "the last place stays");
  assert.equal(P.valid({ ...RLCS, eu: 6 }, REGIONS, 16), null);
  assert.equal(P.valid({ ...RLCS, eu: 4.5, na: 4.5 }, REGIONS, 16), null);
});

test("places by strength: one place a season at most, and never below the lower limit", () => {
  const res = { eu: { points: 40, places: 10 }, na: { points: 60, places: 8 }, sam: { points: 6, places: 4 }, oce: { points: 3, places: 2 }, mena: { points: 100, places: 4 }, apac: { points: 3, places: 2 }, ssa: { points: 3, places: 2 } };
  let s = { ...RLCS };
  for (let season = 0; season < 12; season++) {
    const r = P.byStrength(s, res, RLCS);
    assert.equal(P.sum(r.slots), 16);
    assert.ok(r.moves.length <= P.MOVES);
    for (const x of REGIONS) {
      assert.ok(Math.abs(r.slots[x] - s[x]) <= 1, x);
      assert.ok(r.slots[x] >= P.leastOf(RLCS[x]), x);
    }
    s = r.slots;
  }
  assert.ok(s.mena > RLCS.mena, "the strongest region has more in the end");
  assert.deepEqual(P.byStrength(RLCS, {}, RLCS), { slots: RLCS, moves: [] }, "no results, no change");
});

// ------------------------------------------------------------------ RLCS History

test("RLCS History: without a rule nothing changes, places and lengths keep the format of the time", () => {
  const era = records.read().eras.find((e) => e.key === "2025");
  const plan = era.events.find((e) => e.key === "worlds");
  const before = JSON.stringify(plan);
  assert.equal(Past.edited(plan, null), null);
  assert.equal(Past.edited(plan, { size: null, format: null, bo: null, places: null }), null);
  const slots = P.move(Past.slotsIn(plan), "mena", 1, Past.slotsIn(plan));
  const a = Past.edited(plan, { size: null, format: null, bo: null, places: { mode: "hand", slots } }).plan;
  assert.equal(P.sum(Past.slotsIn(a)), 20);
  assert.equal(a.slots.mena.take, plan.slots.mena.take + 1);
  assert.deepEqual(a.slots.mena.and, plan.slots.mena.and, "the place of its own qualifier stays");
  assert.deepEqual(a.stages, plan.stages);
  const b = Past.edited(plan, { size: 24, format: { type: "groups", groupKind: "rr", groups: 4, advance: 2, playoff: "rlcs" }, bo: null, places: null }).plan;
  assert.deepEqual([P.sum(Past.slotsIn(b)), b.stages.map((s) => s.t).join()], [24, "rr,hybrid"]);
  const c = Past.edited(plan, { size: null, format: null, bo: BO, places: null });
  assert.ok(c.lengths && c.plan.stages.map((s) => s.t).join() === plan.stages.map((s) => s.t).join());
  assert.equal(c.plan.stages[c.plan.stages.length - 1].final, 7);
  assert.equal(JSON.stringify(plan), before, "the records themselves are never touched");
});

test("RLCS History: every international event can be changed, the others in their lengths", () => {
  for (const era of records.read().eras)
    for (const plan of era.events) {
      const r = Past.edited(plan, { size: null, format: { type: "se" }, bo: BO, places: null }).plan;
      if (Past.whole(plan)) assert.equal(r.stages.map((s) => s.t).join(), "se", `${era.label} ${plan.key}`);
      else assert.equal(r.stages.map((s) => s.t).join(), plan.stages.map((s) => s.t).join(), `${era.label} ${plan.key}`);
      assert.ok(Past.lengthKeys(plan.stages).every((k) => BO[k]));
    }
});

// ------------------------------------------------------------------ the Esports World Cup

test("EWC: another number of clubs, places and format from the invitations on", () => {
  const teams = [];
  const players = [];
  const ranking = {};
  for (const [k, r] of REGIONS.entries())
    for (let i = 0; i < 10; i++) {
      const id = k * 10 + i + 1;
      teams.push({ id, name: `${r} ${i}`, region: r, playerIds: [id * 10, id * 10 + 1, id * 10 + 2], budget: 0, followers: 0 });
      for (let p = 0; p < 3; p++) players.push({ id: id * 10 + p, teamId: id, rating: 80 - i, form: 0 });
      ranking[id] = 300 - i * 20 - k;
    }
  const d = (n) => E.dates.addDays("2026-01-01", n);
  const state = { mode: "manager", season: 1, currentDate: d(192), userTeamId: 1, userRegion: "eu", regions: REGIONS.map((id) => ({ id, name: id })), teams, players, ranking, fixtures: [], nextId: 5000, seriesLength: "shortened", events: [{ kind: "major", startDate: d(187), endDate: d(191), stage: "done" }, { kind: "lcq", startDate: d(266), endDate: d(268), stage: "pending" }] };
  const mails = [];
  const paid = [];
  const fx = { say: (t, v) => String(t.en || t).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)), mail: (a, b) => mails.push(b), news() {}, pay: (id, n) => paid.push([id, n]), fame() {}, board() {}, money: (n) => "$" + n, date: (x) => x, ordinal: String };
  const slots = { eu: 2, na: 2, sam: 2, oce: 3, mena: 3, apac: 3, ssa: 3 };
  const env = { lib: E.bracketLib(null), fx, moneyScale: 1, rule: { size: 20, slots, own: true, format: { type: "swiss", playoff: "se", third: true }, bo: null } };
  const data = EWC.newData();
  for (let day = 0; day < 80; day++) {
    for (let pass = 0; pass < 30; pass++) {
      EWC.progress(state, data, env);
      const due = state.fixtures.filter((f) => !f.played && f.date <= state.currentDate);
      if (!due.length) break;
      for (const f of due) Object.assign(f, { played: true, homeWins: f.homeId < f.awayId ? Math.ceil(f.bestOf / 2) : 0, awayWins: f.homeId < f.awayId ? 0 : Math.ceil(f.bestOf / 2) });
    }
    // (changed in the middle: this one keeps what it was invited by)
    if (data.invites) env.rule = null;
    state.currentDate = E.dates.addDays(state.currentDate, 1);
  }
  const cup = data.events.find((e) => e.key === "ewc");
  assert.equal(cup.stage, "done");
  assert.equal(data.invites.invites.length, 19);
  for (const r of REGIONS) assert.ok(data.invites.invites.filter((x) => x.why === "region" && teams.find((t) => t.id === x.teamId).region === r).length === slots[r], r);
  assert.equal(cup.placings.length, 20);
  assert.equal(new Set(cup.placings.map((x) => x.teamId)).size, 20);
  assert.equal(cup.placings[0].place, 1);
  assert.ok(cup.championId === cup.placings[0].teamId && cup.finalScore);
  assert.ok(mails.some((m) => m.includes("20 teams")));
  const view = EWC.view(state, data, env).events[1];
  assert.deepEqual(V.stages({ ...view, slots: view.matches, groups: view.parts }, state.fixtures).map((s) => s.kind), ["swiss", "tree"]);
  assert.equal(view.pool, EWC.poolFor(20));
  assert.equal(EWC.poolFor(16), EWC.POOL, "sixteen clubs: the million it always was");
});

// ------------------------------------------------------------------ the plugin: rules, and careers without them

const game = (state) => ({
  majorSlots: () => ({ ...RLCS }),
  ev: { bestOfFor: (kind, stage) => (stage === "group" ? 3 : kind === "worlds" && stage === "final" ? 7 : ["major", "worlds"].includes(kind) ? 5 : 3), pointsFor: (kind, n) => (n === 1 ? 60 : n === 2 ? 45 : n <= 4 ? 30 : n <= 8 ? 15 : 3) },
  teamById: (s, id) => s.teams.find((t) => t.id === id),
  teamStrength: (s, ids) => 100 - (ids[0] || 0),
  autoLineup: (s, t) => [t.id],
  regionTeams: (s, r) => s.teams.filter((t) => t.region === r),
  majorRaceOrder: (s, r) => s.teams.filter((t) => t.region === r).map((t) => t.id),
  pushNews: (s, rand, n) => (s.news = [n, ...(s.news || [])]),
  pushInbox: (s, m) => (s.inbox = [...(s.inbox || []), m]),
  makeRand: () => () => 0.5,
});
function career2(clubs = 16) {
  const teams = REGIONS.flatMap((region, k) => Array.from({ length: clubs }, (_, i) => ({ id: k * 100 + i, name: `${region} ${i}`, region, playerIds: [] })));
  const ev = (id, kind, split, start, end, stage) => ({ id, kind, split, name: `${kind} ${id}`, startDate: start, endDate: end, stage: stage || "pending" });
  return { mode: "manager", season: 1, currentDate: "2026-12-01", userTeamId: 0, userRegion: "eu", regions: REGIONS.map((id) => ({ id, name: id.toUpperCase() })), teams, players: [], fixtures: [], ranking: Object.fromEntries(teams.map((t) => [t.id, 500 - t.id])), events: [ev(1, "open", 1, "2026-11-14", "2026-11-16", "done"), ev(2, "open", 1, "2027-01-16", "2027-01-18", "groups"), ev(3, "major", 1, "2027-02-19", "2027-02-23"), ev(4, "lcq", 2, "2027-08-07", "2027-08-09"), ev(5, "worlds", 2, "2027-09-15", "2027-09-20")] };
}
function plugin(state, settings) {
  const main = loadMain(path.join(__dirname, "..", "core", "plugins", "event-formats"), { state });
  for (const [k, v] of Object.entries(settings || {})) main.ctx.settings.set(k, v);
  const league = game(state);
  main.ctx.game.get = (scope, name) => (scope === "league" ? league[name] : undefined);
  main.ctx.t = (x, v) => String((x && x.en) || x || "").replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
  const hook = (id) => main.hooks.filter((h) => h.id === id).map((h) => h.fn)[0];
  return { main, hook };
}

test("event formats: a career nobody edits has nothing of ours, and every hook lets the game's own answer through", async () => {
  const state = career2();
  const before = JSON.stringify(state);
  const { main } = plugin(state, { realMajors: false });
  await main.invoke("view");
  await main.invoke("preview", { kind: "major", rule: { size: 24, places: { mode: "hand", slots: {} } } });
  assert.equal((await main.invoke("save", { kind: "major", rule: null, now: true })).ok, true);
  assert.equal((await main.invoke("save", { kind: "major", rule: { size: 16, format: F.baseOf("major"), bo: BO && { qualifier: 3, groups: 3, swiss: 3, playoffs: 5, semi: 5, final: 5 }, places: { mode: "hand", slots: RLCS } }, now: true })).ok, true);
  assert.equal(JSON.stringify(state), before, "looking, trying and going back to the RLCS write nothing");
  for (const h of main.hooks.filter((x) => x.kind === "around" && x.id.startsWith("league:"))) {
    const args = h.id === "league:eventPlacings" ? [state.events[2]] : [state, state.events[2], "x"];
    let got = null;
    assert.equal(h.fn((...a) => ((got = a), "the game's"), ...args), "the game's", h.id);
    assert.deepEqual(got, args, h.id);
  }
});

test("event formats: a rule counts for what is not drawn yet, or from the next season on", async () => {
  const state = career2();
  const { main, hook } = plugin(state);
  const rule = { size: 16, format: { type: "swiss", playoff: "rlcs" }, bo: null, places: { mode: "hand", slots: { eu: 4, na: 4, sam: 2, oce: 1, mena: 3, apac: 1, ssa: 1 } } };
  let r = await main.invoke("save", { kind: "major", rule, now: false });
  const kind = (k) => r.view.kinds.find((x) => x.kind === k);
  assert.deepEqual([kind("major").now.changed, kind("major").next.changed, kind("major").open, kind("open").fixed], [false, true, ["major 3"], ["open 1", "open 2"]]);
  assert.equal(hook("league:majorSlots")(() => RLCS, state), RLCS, "this season as before");
  r = await main.invoke("save", { kind: "major", rule, now: true });
  assert.equal(hook("league:majorSlots")(() => RLCS, state).mena, 3);
  assert.equal((await main.invoke("save", { kind: "open", rule: { size: 20, format: { type: "se" } }, now: true })).why, "clubs");
  // once the World Championship's last qualifier is drawn, who plays there is settled
  assert.deepEqual((await main.invoke("view")).kinds.find((x) => x.kind === "worlds").open, ["worlds 5"]);
  state.events[3].stage = "groups";
  assert.deepEqual((await main.invoke("view")).kinds.find((x) => x.kind === "worlds").open, []);
  r = await main.invoke("save", { kind: "all", now: true });
  assert.ok(r.view.kinds.every((k) => !k.next.changed));
});

test("event formats: the World Championship by regions, the Last Chance Qualifier takes the next ones", async () => {
  const state = career2();
  const { main, hook } = plugin(state);
  const slots = { eu: 1, na: 2, sam: 2, oce: 2, mena: 2, apac: 2, ssa: 1 };
  assert.equal((await main.invoke("save", { kind: "worlds", rule: { size: 16, places: { mode: "hand", slots, lcq: 4 } }, now: true })).ok, true);
  const field = hook("league:eventField");
  const no = () => assert.fail("the game's own field");
  const region = (id) => state.teams.find((t) => t.id === id).region;
  const lcq = field(no, state, state.events[3]);
  assert.equal(lcq.length, 16);
  assert.ok(!lcq.includes(0) && lcq.includes(1), "the best of Europe is in already, the second plays the qualifier");
  Object.assign(state.events[3], { stage: "done", field: lcq, standings: lcq.map((teamId, i) => ({ teamId, placement: i + 1 })) });
  const worlds = field(no, state, state.events[4]);
  assert.equal(new Set(worlds).size, 16);
  for (const r of REGIONS) assert.ok(worlds.filter((id) => region(id) === r).length >= slots[r], r);
  for (const id of lcq.slice(0, 4)) assert.ok(worlds.includes(id));
  assert.equal(hook("league:worldsDirectSpots")(() => 12, state), 1, "the race is run in your region");
});

test("event formats: places by strength move after the season, with a word about it", async () => {
  const state = career2();
  const { main, hook } = plugin(state);
  await main.invoke("save", { kind: "major", rule: { size: 16, places: { mode: "strength", slots: RLCS } }, now: true });
  const of = (r, n) => state.teams.filter((t) => t.region === r).slice(0, n).map((t) => t.id);
  const order = [...of("mena", 2), ...of("eu", 5), ...of("sam", 2), ...of("oce", 1), ...of("apac", 1), ...of("ssa", 1), ...of("na", 4)];
  Object.assign(state.events[2], { stage: "done", standings: order.map((teamId, i) => ({ teamId, placement: i + 1 })) });
  const next = hook("league:startNextSeason");
  next((s) => {
    hook("league:startSeasonEvents")(() => (s.events = career2().events), s);
    s.season++;
    return "ok";
  }, state);
  const now = (await main.invoke("view")).kinds.find((k) => k.kind === "major").now.places;
  assert.deepEqual([now.slots.mena, now.slots.na, now.mode, P.sum(now.slots)], [3, 3, "strength", 16]);
  assert.deepEqual(main.logs.filter((l) => l.level === "error"), []);
  assert.equal(state.news.length, 1);
  assert.ok(/MENA/.test(state.news[0].body) && /NA/.test(state.news[0].body));
  assert.equal(state.inbox.length, 1);
});

test("event formats: a new career's Major places live, a running one keeps what it has; who gained a place pulls players", async () => {
  const fresh = Object.assign(career2(), { season: 1 });
  for (const e of fresh.events) e.stage = "pending";
  const a = plugin(fresh);
  a.main.emit("game:career-loaded", { state: fresh });
  const v = (await a.main.invoke("view")).kinds.find((k) => k.kind === "major").now.places;
  assert.deepEqual([v.mode, P.sum(v.slots)], ["strength", 16]);
  assert.deepEqual(v.slots, RLCS, "the first season as in the RLCS");
  const old = Object.assign(career2(), { season: 3 });
  const b = plugin(old);
  b.main.emit("game:career-loaded", { state: old });
  assert.equal((await b.main.invoke("view")).kinds.find((k) => k.kind === "major").now.places.mode, "rlcs");
  // the season ends with MENA on top
  const of = (r, n) => fresh.teams.filter((t) => t.region === r).slice(0, n).map((t) => t.id);
  const order = [...of("mena", 2), ...of("eu", 5), ...of("sam", 2), ...of("oce", 1), ...of("apac", 1), ...of("ssa", 1), ...of("na", 4)];
  Object.assign(fresh.events[2], { stage: "done", standings: order.map((teamId, i) => ({ teamId, placement: i + 1 })) });
  a.hook("league:startNextSeason")((s) => (a.hook("league:startSeasonEvents")(() => (s.events = career2().events), s), s.season++, "ok"), fresh);
  const svc = a.main.services.get("event-formats");
  assert.deepEqual([svc.pull(fresh).mena, svc.pull(fresh).na], [1, -1]);
  assert.ok(svc.coefficients(fresh)[0].r.mena.points > 0);
  assert.ok(a.main.career.post.length >= 1, "people talk about it");
  assert.deepEqual(a.main.logs.filter((l) => l.level === "error"), []);
});

test("event formats: a club that was bought or closed in the summer still counts for its region", async () => {
  const state = career2();
  const { main, hook } = plugin(state);
  await main.invoke("save", { kind: "major", rule: { size: 16, places: { mode: "strength", slots: RLCS } }, now: true });
  const of = (r, n) => state.teams.filter((t) => t.region === r).slice(0, n).map((t) => t.id);
  const order = [...of("mena", 2), ...of("eu", 5), ...of("sam", 2), ...of("oce", 1), ...of("apac", 1), ...of("ssa", 1), ...of("na", 4)];
  Object.assign(state.events[2], { stage: "done", standings: order.map((teamId, i) => ({ teamId, placement: i + 1 })) });
  // the two best of the Major change hands before the new season (plugin transfer-market)
  for (const id of of("mena", 2)) Object.assign(state.teams.find((t) => t.id === id), { rlcClosed: { region: "mena" }, region: null, playerIds: [] });
  hook("league:startNextSeason")((x) => {
    hook("league:startSeasonEvents")(() => (x.events = career2().events), x);
    x.season++;
    return "ok";
  }, state);
  assert.equal((await main.invoke("view")).kinds.find((k) => k.kind === "major").now.places.slots.mena, 3);
});

test("event formats: in a career together the host decides, a friend only sees it", async () => {
  const state = career2();
  const { main } = plugin(state);
  const { has, get } = main.ctx.services;
  Object.assign(main.ctx.services, { has: (id) => id === "together" || has(id), get: (id) => (id === "together" ? { role: () => "member" } : get(id)) });
  const before = JSON.stringify(state);
  const r = await main.invoke("save", { kind: "major", rule: { size: 24 }, now: true });
  assert.deepEqual([r.ok, r.why], [false, "host"]);
  assert.equal((await main.invoke("view")).member, true);
  assert.equal(JSON.stringify(state), before);
  assert.ok(require("../core/plugins/together/world").WORLD_PLUGINS.includes("event-formats"), "the rules travel with the world");
});

test("event formats: with the plugin off an event of its own format is drawn again, the career goes on", () => {
  const { guardFormats } = require("../core/game/own-formats");
  let before = null;
  let on = true;
  const k = { ensureHook: () => true, services: { has: () => on }, hooks: { before: (id, owner, fn) => (before = fn) } };
  assert.equal(guardFormats(k, { info() {} }), true);
  const state = { pendingMatch: null, fixtures: [{ id: 1, eventId: 3, played: true }, { id: 2, eventId: 3 }, { id: 3, eventId: 4 }], events: [{ id: 3, name: "Major", stage: "groups", fmt: {}, stages: [{}], at: 0, field: [1], slots: [{}], groups: [{}] }, { id: 4, name: "Open", stage: "groups", slots: [{}] }, { id: 5, name: "Old", stage: "done", fmt: {}, slots: [{}] }] };
  before(state);
  assert.equal(state.events[0].stage, "groups", "nothing happens while the plugin is there");
  on = false;
  before(state);
  assert.deepEqual(state.events[0], { id: 3, name: "Major", stage: "pending", slots: [], groups: [] });
  assert.deepEqual(state.fixtures.map((f) => f.id), [1, 3]);
  assert.equal(state.events[1].slots.length + state.events[2].slots.length, 2);
});

// ------------------------------------------------------------------ the real Major (issue 209), brackets (207), whom you meet next (208)

const T = require("../core/plugins/event-formats/tree");

test("event formats: Majors are the real ones without a rule, four groups of four in best of five, twelve in the playoffs", async () => {
  const state = career2();
  const { main, hook } = plugin(state);
  const major = state.events.find((e) => e.kind === "major");
  let r = (await main.invoke("view")).kinds.find((x) => x.kind === "major").next;
  assert.deepEqual([r.changed, r.base, r.format.groupKind, r.format.groups, r.format.advance, r.bo.groups], [false, true, "rr", 4, 3, 5]);
  assert.deepEqual(r.stages.map((x) => [x.type, x.expect, x.advance, x.from, x.to]), [["rr", 16, 12, 0, 1], ["hybrid", 12, 0, 2, 4]]);
  // every other event as the game has it
  for (const k of (await main.invoke("view")).kinds.filter((x) => x.kind !== "major")) assert.equal(k.next.format.groupKind, "gsl", k.kind);
  assert.equal(hook("league:majorSlots")(() => RLCS, state), RLCS, "the places are the game's");
  // the old format can still be chosen, and stays chosen
  r = await main.invoke("save", { kind: "major", rule: { size: 16, format: F.baseOf("major") }, now: true });
  let v = r.view.kinds.find((x) => x.kind === "major").next;
  assert.deepEqual([v.changed, v.base, v.format.groupKind], [true, false, "gsl"]);
  // and the way back is the real one
  r = await main.invoke("save", { kind: "major", rule: { size: 16, format: F.REAL.major }, now: true });
  v = r.view.kinds.find((x) => x.kind === "major").next;
  assert.deepEqual([v.changed, v.base, v.format.groupKind], [false, true, "rr"]);
  assert.ok(major);
  // another number of clubs gets groups that suit it
  r = await main.invoke("save", { kind: "major", rule: { size: 24 }, now: true });
  assert.equal(r.view.kinds.find((x) => x.kind === "major").next.format.groups, 4);
});

test("event formats: a recorded season keeps the Majors of its time, short series stay short", async () => {
  const state = career2();
  state.seriesLength = "quick";
  const { main } = plugin(state);
  main.ctx.game.get = ((get) => (scope, name) => (name === "ev" ? { bestOfFor: () => 1, pointsFor: () => 1 } : get(scope, name)))(main.ctx.game.get);
  assert.equal((await main.invoke("view")).kinds.find((x) => x.kind === "major").next.bo.groups, 1);
  assert.equal(Past.edited({ stages: [{ t: "gsl", adv: 8, bo: 5 }, { t: "se", adv: 1, bo: 7 }] }, null), null);
});

const drawn = (format, size = 16) => {
  const c = F.clean("major", { size, format, bo: BO });
  const ev = { id: 7, kind: "major", field: Array.from({ length: size }, (_, i) => 100 + i), startDate: "2027-01-01", endDate: "2027-01-05", slots: [], stage: "pending" };
  Play.draw(ev, c, false);
  return { ev, c };
};
/** plays every match that is ready, once; the lower number wins */
const round = (ev) => {
  const made = [];
  Play.progress({ currentDate: "2027-01-05", fixtures: [], nextId: 1 }, ev, { fixture: () => null, made: (f) => (made.push(f), f), strength: (id) => -id });
  for (const m of ev.slots) if (m.winner == null && m.teamA != null && m.teamB != null) Object.assign(m, { winner: Math.min(m.teamA, m.teamB), score: m.teamA < m.teamB ? [3, 1] : [1, 3], fixtureId: m.fixtureId });
};

test("brackets: every playoff of an edited event is in the plan of the game's own page, before, while and after it is played", () => {
  for (const format of TYPES.concat([F.REAL.major, F.baseOf("major")])) {
    const { ev, c } = drawn(format);
    const shape = Play.shapeOf(c);
    const before = T.planOf({ id: 0 }, shape.slots);
    for (let i = 0; i < 40 && ev.stage !== "done" && !ev.order; i++) round(ev);
    const own = ev.slots.filter((m) => m.id.startsWith("E7P-") && !m.bye);
    const plan = T.planOf(ev);
    const what = JSON.stringify(format);
    assert.deepEqual(plan.map((x) => x.id).sort(), own.map((m) => m.id.slice(4)).sort(), what);
    assert.equal(plan.length, before.length, `${what}: the same shape before the draw`);
    if (!own.length) continue; // (a league)
    assert.ok(plan.length > 1, what);
    assert.equal(new Set(plan.map((x) => x.letter)).size, plan.length);
    // a match stands behind the ones its clubs come from
    const col = new Map(plan.map((x) => ["E7P-" + x.id, x.col]));
    for (const m of own) for (const ref of [m.a, m.b]) if (ref && ref.from && col.has(ref.from)) assert.ok(col.get(ref.from) < col.get(m.id), `${what} ${m.id}`);
    assert.equal(plan.filter((x) => x.group === "GRAND FINAL").length >= 1, true, what);
  }
  const { c } = drawn(F.REAL.major);
  const names = [...new Set(T.planOf({ id: 0 }, Play.shapeOf(c).slots).map((x) => x.group))];
  assert.deepEqual(names, ["UPPER BRACKET ROUND 1", "LOWER BRACKET ROUND 1", "LOWER ROUND 2", "QUARTERFINALS", "SEMIFINALS", "GRAND FINAL"]);
  assert.deepEqual([0, 1, 2, 3].map((i) => T.zoneOf(drawn(F.REAL.major).ev, i)), ["up", "low", "low", null]);
});

test("whom you meet next: after a win, after a defeat, in a group of eight; the group's bracket has every match once", () => {
  const m = (id, a, b, x = {}) => ({ id: "E1A-" + id, stage: "group", bestOf: 3, a, b, teamA: null, teamB: null, winner: null, ...x });
  const s = (n) => ({ seed: n });
  const w = (id) => ({ from: "E1A-" + id, take: "winner" });
  const l = (id) => ({ from: "E1A-" + id, take: "loser" });
  // (as the game names them)
  const ev = { id: 1, stage: "groups", groups: [{ prefix: "E1A", seeds: [1, 2, 3, 4, 5, 6, 7, 8] }], slots: [
    m("open1", s(0), s(7), { teamA: 1, teamB: 8 }), m("open2", s(1), s(6), { teamA: 2, teamB: 7 }), m("open3", s(2), s(5), { teamA: 3, teamB: 6 }), m("open4", s(3), s(4), { teamA: 4, teamB: 5 }),
    m("win1", w("open1"), w("open2")), m("win2", w("open3"), w("open4")), m("elim1", l("open1"), l("open2")), m("elim2", l("open3"), l("open4")), m("dec1", l("win1"), w("elim2")), m("dec2", l("win2"), w("elim1")),
  ] };
  // before the first match: who it can be after it
  assert.deepEqual(T.ahead(ev, 1), { kind: "tree", now: { opp: [8], bestOf: 3, id: "E1A-open1" }, win: { to: "match", opp: [2, 7], bestOf: 3 }, lose: { to: "match", opp: [2, 7], bestOf: 3 } });
  const win = (id, team) => Object.assign(ev.slots.find((x) => x.id === "E1A-" + id), { winner: team });
  win("open1", 1);
  win("open2", 7);
  Object.assign(ev.slots[4], { teamA: 1, teamB: 7 });
  Object.assign(ev.slots[6], { teamA: 8, teamB: 2 });
  const a = T.ahead(ev, 1);
  assert.deepEqual([a.now.opp, a.win.to, a.lose.to, a.lose.opp], [[7], "through", "match", [3, 6, 4, 5]]);
  assert.equal(T.ahead(ev, 8).lose.to, "out");
  assert.equal(T.ahead(ev, 99), null);
  const tree = T.groupTree(ev, "E1A");
  assert.equal(tree.cols, 2);
  assert.equal(new Set(tree.matches.map((x) => x.m.id)).size, 10);
  assert.deepEqual(tree.matches.filter((x) => x.on).map((x) => x.m.id), ["E1A-win1", "E1A-win2", "E1A-dec1", "E1A-dec2"]);
  const at = new Set(tree.matches.map((x) => `${x.col}/${x.row}`));
  assert.equal(at.size, 10, "nothing lies on something else");
  assert.deepEqual(T.groupsOf(ev).map((g) => g.letter), ["A"]);
  // a table has the matches that are left, the playoffs end with the title or the way home
  const { ev: major } = drawn(F.REAL.major);
  round(major);
  const me = major.groups[0].seeds[0];
  assert.equal(T.groupsOf(major).length, 0);
  assert.equal((T.ahead(major, me) || { kind: "table" }).kind, "table");
  for (let i = 0; i < 9 && major.stage !== "playoffs"; i++) round(major);
  const first = T.ahead(major, 100);
  if (first) assert.ok(["match", "title"].includes(first.win.to));
});
