"use strict";

const nodeTest = require("node:test");
// test/youth-academy.test.js borrows the fake game below; only run these tests when this file is run itself
const test = require.main === module ? nodeTest : () => {};
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { objectTarget } = require("../core/kernel/hooks");
const R = require("../core/plugins/staff/roles");
const { tempDir } = require("./fixtures/temp");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");

// ---------------------------------------------------------------- a small manager career and game

function day(date, n) {
  const d = new Date(date + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const between = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

function makeState() {
  const players = [];
  const add = (id, teamId, rating, age, extra) => players.push({ id, name: "P" + id, teamId, rating, ratingExact: rating, potential: rating + 10, age, morale: 70, followers: 1000, wage: 1000, contractSeasons: 2, ...extra });
  [1, 2, 3, 4].forEach((id, i) => add(id, 0, 70 + i, 19 + i));
  for (let t = 1; t <= 4; t++) [1, 2, 3].forEach((n) => add(t * 10 + n, t, 65 + n + t, 22));
  return {
    mode: "manager",
    economy: "real",
    currentDate: "2026-01-05",
    lastProcessedDate: null,
    startDate: "2025-10-01",
    userTeamId: 0,
    nextId: 1000,
    teams: [
      { id: 0, name: "Home", region: "eu", playerIds: [1, 2, 3, 4], lineup: [1, 2, 3], budget: 1000000, wageBudget: 20000 },
      { id: 1, name: "Alpha", region: "eu", playerIds: [11, 12, 13] },
      { id: 2, name: "Bravo", region: "eu", playerIds: [21, 22, 23] },
      { id: 3, name: "Charlie", region: "eu", playerIds: [31, 32, 33] },
      { id: 4, name: "Delta", region: "na", playerIds: [41, 42, 43] },
    ],
    players,
    staff: [{ id: 1, role: "scout", name: "Game Scout", wage: 300 }],
    scouts: { jobs: [], reports: {}, partial: {} },
    training: { lastDate: null, slots: [] },
    facility: null,
    fixtures: [],
    inbox: [],
    ledger: [],
  };
}

/** the game functions the plugins use, written like the game: inner calls go through `L` */
function makeLeague(get) {
  const L = {
    TRAIN_COOLDOWN_DAYS: 7,
    ROSTER_MAX: 7,
    FACILITY_LEGACY_SCALE: 35,
    FACILITIES: [1, 2, 3, 4, 5, 6].map((tier) => ({ tier, price: tier * 10000 })),
    facilityName: (f) => "HQ-" + f.tier,
    addDays: day,
    daysBetween: between,
    realMoney: (s) => s.economy === "real",
    teamById: (s, id) => s.teams.find((t) => t.id === id) || null,
    playerById: (s, id) => s.players.find((p) => p.id === id) || null,
    wageBill: (s) => {
      const team = L.teamById(s, s.userTeamId);
      const players = team.playerIds.reduce((sum, id) => sum + (L.playerById(s, id).wage || 0), 0);
      const staff = (s.staff || []).reduce((sum, m) => sum + (m.wage || 0), 0);
      return { players, staff, total: players + staff };
    },
    wageRoom: (s) => L.teamById(s, s.userTeamId).wageBudget - L.wageBill(s).total,
    pushLedger: (s, kind, amount, note) => s.ledger.push({ date: s.currentDate, kind, amount, note }),
    pushInbox: (s, m) => s.inbox.push({ id: s.nextId++, date: s.currentDate, ...m }),
    facilityTier: (s) => (s.facility && s.facility.tier) || 0,
    facilityUpgradeCost: (s, tier) => tier * 10000,
    scoutWage: () => 300,
    trainingReady: (s) => !s.training.lastDate || L.daysBetween(s.training.lastDate, s.currentDate) >= L.TRAIN_COOLDOWN_DAYS,
    trainingDaysLeft: (s) => (L.trainingReady(s) ? 0 : L.TRAIN_COOLDOWN_DAYS - L.daysBetween(s.training.lastDate, s.currentDate)),
    trainableIds: (s) => L.teamById(s, s.userTeamId).playerIds.slice(),
    trainingPlan: (s) => [0, 1, 2].map((i) => ({ pid: (s.training.slots[i] && s.training.slots[i].pid) ?? null })),
    setTrainingSlot: (s, i, pid) => {
      const plan = L.trainingPlan(s);
      plan[i].pid = pid;
      s.training.slots = plan;
      return { ok: true };
    },
    trainingHeld: () => ({}),
    trainingGain: (s) => Object.fromEntries(L.trainingPlan(s).filter((x) => x.pid != null).map((x) => [x.pid, 0.1])),
    runTraining: (s) => {
      if (!L.trainingReady(s)) return { ok: false, error: "not ready" };
      const plan = L.trainingPlan(s).filter((x) => x.pid != null);
      if (!plan.length) return { ok: false, error: "empty" };
      for (const x of plan) {
        const p = L.playerById(s, x.pid);
        p.ratingExact += 0.1;
        p.rating = Math.floor(p.ratingExact);
      }
      s.training.lastDate = s.currentDate;
      return { ok: true };
    },
    startScouting: (s, pid) => {
      if (s.scouts.jobs.length >= 3) return { ok: false, error: "busy" };
      const busy = new Set(s.scouts.jobs.map((j) => j.scoutId));
      const free = s.staff.filter((m) => m.role === "scout").find((m) => !busy.has(m.id));
      s.scouts.jobs.push({ id: s.nextId++, playerId: pid, scoutId: free ? free.id : null, startDate: s.currentDate, endDate: day(s.currentDate, 10) });
      return { ok: true, days: 10 };
    },
    SCOUT_SLOTS: 3,
    scoutSlotsUsed: (s) => s.scouts.jobs.length,
    scoutRoster: (s) => s.staff.filter((m) => m.role === 'scout').map((m) => ({ id: m.id, name: m.name, out: s.scouts.jobs.some((j) => j.scoutId === m.id), watching: null })),
    reachableCeiling: (p) => p.potential,
    processScouting: (s) => {
      const due = s.scouts.jobs.filter((j) => j.endDate <= s.currentDate);
      s.scouts.jobs = s.scouts.jobs.filter((j) => j.endDate > s.currentDate);
      for (const j of due) {
        const p = L.playerById(s, j.playerId);
        const c = L.reachableCeiling(p);
        s.scouts.reports[p.id] = { rating: p.rating, potLo: c - 1, potHi: c + 5, date: s.currentDate };
        L.pushInbox(s, { type: "scout_report", title: "Scout report: " + p.name, body: `${p.name}: ceiling ${c - 1}-${c + 5}.` });
      }
    },
    adjustMorale: (p, delta) => {
      p.morale = Math.max(0, Math.min(100, p.morale + delta));
    },
    startAbsence: (s, rand, p, reason, days) => {
      p.absence = { reason: reason.t, cat: reason.cat || "injury", since: s.currentDate, until: day(s.currentDate, days), days };
    },
    sponsorIncome: (s, team) => (team ? 10000 : 0),
    bumpFollowers: (s, target, amount) => {
      target.followers += amount;
      return amount;
    },
    seedStaff: (s) => {
      if (s.staff.length) return;
      for (let i = 1; i <= 3; i++) s.staff.push({ id: i, role: "scout", name: "Seed " + i, wage: 300 });
    },
    processDailyEvents: (s, rand) => {
      if (s.lastProcessedDate === s.currentDate) return;
      s.lastProcessedDate = s.currentDate;
      L.processScouting(s, rand);
    },
    fixtureHomeWon: (f) => f.homeWins > f.awayWins,
    seasonComplete: () => false,
    usedNamesSet: (s) => new Set(s.players.map((p) => p.name)),
    proHandle: (rand) => "kid" + Math.floor(rand() * 100000),
    nationPool: () => ["Switzerland", "Germany"],
    wageFor: (p) => Math.max(100, (p.rating - 40) * 20),
    makePlayer: (rand, used, o) => ({ id: o.id, name: o.name || "x", teamId: o.teamId, rating: o.rating, age: o.age, nation: o.nation || null, form: 0, morale: 72, potential: o.rating + 5, ratingExact: o.rating, contractSeasons: 1, wage: 0, season: {}, career: {} }),
    startNextSeason: (s) => {
      for (const p of s.players) p.age += 1;
      for (const [id, n] of Object.entries(s.fade || {})) L.playerById(s, Number(id)).ratingExact -= n;
      return "season";
    },
    // a series is settled: form up for the winners, applyFormLoss (an inner call) for the losers
    applySeriesResult: (s, ids, won) => {
      for (const id of ids) {
        const p = L.playerById(s, id);
        if (won) p.form = Math.min(5, (p.form || 0) + 1);
        else L.applyFormLoss(s, p);
      }
    },
    applyFormLoss: (s, p) => {
      p.form = Math.max(-5, (p.form || 0) - 1);
    },
    mediaRestDays: () => 7,
    roundWage: (s, x) => (s.economy === "real" ? Math.round(x / 50) * 50 : Math.round(x / 500) * 500),
    negotiationKey: (s, kind, id) => kind + ":" + id,
    contractInfo: (s, kind, id) => {
      s.negotiations = s.negotiations || {};
      const key = L.negotiationKey(s, kind, id);
      if (!s.negotiations[key]) s.negotiations[key] = { demand: 1000, attempts: 0 };
      const neg = s.negotiations[key];
      return { player: L.playerById(s, id), neg, key, demand: neg.demand };
    },
    creatorDemand: () => 2000,
  };
  // the engine exports the same functions (the core keeps the exported copy in step with "league:" hooks)
  const engine = {};
  for (const k of Object.keys(L)) if (typeof L[k] === "function") engine[k] = L[k];
  engine.advanceDay = (s, rand) => {
    s.currentDate = day(s.currentDate, 1);
    L.processDailyEvents(s, rand);
  };
  return { L, engine };
}

function boot(ids = ["staff"]) {
  const base = tempDir("rlc-staff-");
  const builtin = path.join(base, "builtin");
  for (const id of ids) fs.cpSync(path.join(PLUGINS, id), path.join(builtin, id), { recursive: true });
  const kernel = new Kernel({
    coreVersion: "0.1.0",
    gameVersion: "0.2.0-beta.38",
    dataDir: path.join(base, "data"),
    logger: new Logger({ console: false }),
    pluginDirs: [{ path: builtin, source: "builtin" }],
  });
  let state = makeState();
  const { L, engine } = makeLeague();
  // the game's setup/player-bots.js: a player's playstyles (here from p.style / p.extra)
  const playerBots = {
    load: () => ({ playstyleNames: { bruiser: "Bruiser", technical: "Technical", trickster: "Trickster" } }),
    playstyleFor: (p) => (p && p.style ? { main: p.style, plus: false, extra: p.extra || [] } : null),
  };
  const gameRequire = (m) => {
    if (m === "./setup/player-bots") return playerBots;
    throw new Error("not in the fake game: " + m);
  };
  const scopes = { league: L, main: { engine, I18N: { getLanguage: () => "de" }, require: gameRequire } };
  kernel.game = {
    state: () => state,
    careerType: (s) => (s ? (s.mode === "player" ? "player" : "manager") : null),
    scopeGet: (scope, name) => (scopes[scope] ? scopes[scope][name] : undefined),
    scopeSet: (scope, name, v) => {
      scopes[scope][name] = v;
    },
    scopes: { main: () => {}, league: () => {} },
    save: () => true,
    status: () => ({}),
  };
  // like the core's game adapter: league's top-level function and the engine's exported copy are one hook point
  const linked = new Set(Object.keys(L).filter((n) => typeof L[n] === "function" && engine[n] === L[n]));
  kernel.addHookAlias((id) => (id.startsWith("engine:") && linked.has(id.slice(7)) ? "league:" + id.slice(7) : null));
  kernel.addHookResolver("engine", (n) => (typeof engine[n] === "function" ? objectTarget(engine, n) : null));
  kernel.addHookResolver("league", (n) =>
    typeof L[n] === "function"
      ? {
          label: "league " + n,
          get: () => L[n],
          set: (fn) => {
            L[n] = fn;
            if (linked.has(n)) engine[n] = fn;
          },
        }
      : null
  );
  kernel.start();
  const inst = (id) => kernel.plugins.records.get(id).instance;
  const call = (id, action, payload) => kernel.invoke(id, action, payload);
  /** advance n days the way the game does: date + daily events */
  const advance = (n, rand = () => 0) => {
    for (let i = 0; i < n; i++) engine.advanceDay(state, rand);
  };
  return {
    kernel,
    L,
    engine,
    get state() {
      return state;
    },
    set state(s) {
      state = s;
    },
    inst,
    call,
    advance,
  };
}

// ---------------------------------------------------------------- tests

test("staff: plugin starts, provides the service and hooks the game", () => {
  const g = boot();
  const rec = g.kernel.plugins.records.get("staff");
  assert.equal(rec.status, "active", rec.problems.join("; "));
  assert.ok(g.kernel.services.get("staff"));
  const hooked = g.kernel.hooks.list().filter((h) => h.handlers.some((x) => x.owner === "staff")).map((h) => h.id);
  for (const id of ["league:processDailyEvents", "engine:startScouting", "league:adjustMorale", "league:startAbsence", "engine:runTraining", "league:facilityUpgradeCost", "league:applyFormLoss", "league:applySeriesResult", "league:mediaRestDays", "league:contractInfo", "league:creatorDemand"]) {
    assert.ok(hooked.includes(g.kernel.canonicalHook(id)), id);
  }
});

test("roles: tiers, strength and the older mod's tier words", () => {
  assert.equal(R.ROLES.length, 12);
  assert.equal(R.effectOf("media_trainer", 3, 1.25).rest, 3, "whole days do not scale");
  assert.equal(R.effectOf("financial_director", 2, 1).report, true);
  assert.equal(R.effectOf("data_analyst", 1, 1).preview, false);
  assert.equal(R.effectOf("physio", 3, 1).shorten, 0.4);
  assert.equal(R.effectOf("physio", 3, 1.25).shorten, 0.5);
  assert.ok(Math.abs(R.effectOf("physio", 1, 0.75).shorten - 0.1125) < 0.001);
  assert.equal(R.effectOf("loan_manager", 2, 1.25).capacity, 2, "whole numbers do not scale");
  assert.equal(R.tierOf({ tier: "mid" }), 2);
  assert.equal(R.tierOf({}), 1, "the game's own scouts are tier I");
  assert.equal(R.effectOf("nope", 1), null);
  const name = R.pickName(["Lena Keller"], () => 0.01);
  assert.notEqual(name, "Lena Keller");
});

test("staff: hiring checks HQ, wage room and budget; upgrades charge the fee", async () => {
  const g = boot();
  let r = await g.call("staff", "hire", { role: "assistant_coach", tier: 2 });
  assert.equal(r.ok, false);
  assert.match(r.error, /HQ-2/);

  r = await g.call("staff", "hire", { role: "assistant_coach", tier: 1 });
  assert.equal(r.ok, true, r.error);
  const coach = g.state.staff.find((m) => m.role === "assistant_coach");
  assert.equal(coach.tier, 1);
  assert.equal(coach.wage, 350, "300 × 1.2, rounded to 50");
  assert.equal(r.fee, 0);

  g.state.facility = { tier: 4 };
  const before = g.state.teams[0].budget;
  r = await g.call("staff", "hire", { role: "assistant_coach", tier: 3 });
  assert.equal(r.ok, true, r.error);
  assert.equal(coach.tier, 3, "the same person, upgraded");
  assert.equal(g.state.staff.filter((m) => m.role === "assistant_coach").length, 1);
  assert.ok(r.fee > 0);
  assert.equal(g.state.teams[0].budget, before - r.fee);
  assert.equal(g.state.ledger.at(-1).kind, "staff");

  // the wage budget is the game's: no room, no hire
  g.state.teams[0].wageBudget = 0;
  r = await g.call("staff", "hire", { role: "physio", tier: 1 });
  assert.equal(r.ok, false);
  assert.match(r.error, /Lohnbudget/);

  // scouts: up to three, each its own person
  g.state.teams[0].wageBudget = 100000;
  assert.equal((await g.call("staff", "hire", { role: "scout", tier: 1 })).ok, true);
  assert.equal((await g.call("staff", "hire", { role: "scout", tier: 1 })).ok, true);
  r = await g.call("staff", "hire", { role: "scout", tier: 1 });
  assert.equal(r.ok, false);
  r = await g.call("staff", "hire", { role: "scout", tier: 2, memberId: 1 });
  assert.equal(r.ok, true, r.error);
  assert.equal(g.state.staff.find((m) => m.id === 1).tier, 2, "the game's scout was upgraded");
});

test("staff: hires, promotions and departures go into the career memory, like the player's own staff", async () => {
  const g = boot();
  g.state.facility = { tier: 4 };
  let r = await g.call("staff", "hire", { role: "social_media", tier: 1 });
  assert.equal(r.ok, true, r.error);
  r = await g.call("staff", "hire", { role: "social_media", tier: 2 });
  assert.equal(r.ok, true, r.error);
  const hired = g.kernel.career.memory({ type: "staff.hired" });
  assert.equal(hired.length, 2);
  assert.equal(hired[0].data.promoted, true, "the newest: moved up");
  assert.equal(hired[1].data.role, "social_media");
  assert.deepEqual(hired[1].teams, [g.state.userTeamId]);
  const m = g.state.staff.find((x) => x.role === "social_media");
  assert.equal((await g.call("staff", "fire", { id: m.id })).ok, true);
  const gone = g.kernel.career.memory({ type: "staff.fired" });
  assert.equal(gone.length, 1);
  assert.equal(gone[0].data.role, "social_media");
  assert.match(gone[0].text, new RegExp(m.name));
});

test("staff: firing, busy scouts and the game's scout seeding", async () => {
  const g = boot();
  g.engine.startScouting(g.state, 11);
  let r = await g.call("staff", "fire", { id: 1 });
  assert.equal(r.ok, false, "a scout on a job cannot be fired");
  g.state.scouts.jobs = [];
  r = await g.call("staff", "fire", { id: 1 });
  assert.equal(r.ok, true);
  assert.equal(g.state.staff.length, 0);
  // loading the save again: the game would hire three scouts; not after the player fired them
  g.engine.seedStaff(g.state);
  assert.equal(g.state.staff.length, 0);
  // an unknown role from an older mod can be fired too
  g.state.staff.push({ id: 9, role: "kit_manager", name: "Old", wage: 500 });
  const view = await g.call("staff", "view");
  assert.equal(view.others.length, 1);
  assert.equal((await g.call("staff", "fire", { id: 9 })).ok, true);
});

test("scout: better scouts are quicker, only free scouts start, reports get closer", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  await g.call("staff", "hire", { role: "scout", tier: 3, memberId: 1 });
  const r = g.engine.startScouting(g.state, 11);
  assert.equal(r.ok, true);
  const job = g.state.scouts.jobs[0];
  assert.equal(between(job.startDate, job.endDate), 7, "10 days, 35 % shorter");
  const busy = g.engine.startScouting(g.state, 12);
  assert.equal(busy.ok, false, "the only scout is busy");
  g.advance(7);
  const rep = g.state.scouts.reports[11];
  assert.ok(rep, "report written");
  const truth = g.state.players.find((p) => p.id === 11).potential;
  assert.ok(rep.potHi - rep.potLo <= 2, "tier III: within ±1");
  assert.ok(rep.potLo <= truth + 1 && rep.potHi >= truth - 1);
  const mail = g.state.inbox.find((m) => m.type === "scout_report");
  assert.ok(mail.body.includes(`${rep.potLo}-${rep.potHi}`), "the game's mail shows the new range");
});

test("assistant coach: shorter break, bigger gains, auto training", async () => {
  const g = boot();
  g.state.facility = { tier: 4 };
  g.state.training.lastDate = "2026-01-01";
  g.state.currentDate = "2026-01-06";
  assert.equal(g.engine.trainingReady(g.state), false);
  await g.call("staff", "hire", { role: "assistant_coach", tier: 3 });
  assert.equal(g.engine.trainingReady(g.state), true, "7 − 2 days");
  assert.equal(g.engine.trainingDaysLeft(g.state), 0);
  assert.equal(g.L.trainingReady(g.state), true, "the game's inner calls see it too");

  g.L.setTrainingSlot(g.state, 0, 1);
  const p = g.state.players.find((x) => x.id === 1);
  const was = p.ratingExact;
  assert.equal(g.engine.runTraining(g.state).ok, true);
  assert.ok(Math.abs(p.ratingExact - was - 0.115) < 1e-9, "0.1 + 15 %");
  assert.ok(Math.abs(g.engine.trainingGain(g.state)[1] - 0.115) < 1e-9);

  // auto training: tier III fills the empty slots and trains when ready
  const view = await g.call("staff", "view");
  assert.equal(view.autoTrain, true, "on when the first coach is hired");
  const others = [2, 3, 4].map((id) => g.state.players.find((x) => x.id === id).ratingExact);
  g.advance(5);
  assert.equal(g.state.training.lastDate, g.state.currentDate, "trained again after 5 days");
  const after = [2, 3, 4].map((id) => g.state.players.find((x) => x.id === id).ratingExact);
  assert.ok(after.filter((v, i) => v > others[i]).length >= 2, "empty slots were filled");
  await g.call("staff", "autoTrain", { autoTrain: false });
  const last = g.state.training.lastDate;
  g.advance(6);
  assert.equal(g.state.training.lastDate, last, "off: no training");
});

test("mental coach, physio, media trainer, engineer", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const p = g.state.players.find((x) => x.id === 2);
  const foe = g.state.players.find((x) => x.id === 11);
  for (const role of ["mental_coach", "physio", "media_trainer", "engineer"]) {
    const r = await g.call("staff", "hire", { role, tier: 3 });
    assert.equal(r.ok, true, role + ": " + r.error);
  }
  g.L.adjustMorale(p, -10);
  assert.equal(p.morale, 63.5, "35 % of the loss cushioned");
  g.L.adjustMorale(p, 10);
  assert.equal(p.morale, 75);
  g.L.adjustMorale(foe, -10);
  assert.equal(foe.morale, 60, "other clubs are not helped");

  g.L.startAbsence(g.state, () => 0, p, { t: "wrist", cat: "injury" }, 10);
  assert.equal(p.absence.days, 6, "40 % shorter");
  assert.equal(p.absence.until, day(g.state.currentDate, 6));
  g.L.startAbsence(g.state, () => 0, p, { t: "holiday", cat: "life" }, 10);
  assert.equal(p.absence.days, 10, "only injuries and illness");

  assert.equal(g.L.sponsorIncome(g.state, g.state.teams[0]), 12500);
  assert.equal(g.engine.sponsorIncome(g.state, g.state.teams[0]), 12500, "the finance screen shows the same");
  assert.equal(g.L.sponsorIncome(g.state, g.state.teams[1]), 10000);
  const f = p.followers;
  assert.equal(g.L.bumpFollowers(g.state, p, 100), 130);
  assert.equal(p.followers, f + 130);

  assert.equal(g.L.facilityUpgradeCost(g.state, 3), 21000);
  assert.equal(g.kernel.services.get("staff").engineerDiscount(g.state), 0.3);
});

test("youth coach: weekly development of young players, never past the potential", async () => {
  const g = boot();
  await g.call("staff", "hire", { role: "youth_coach", tier: 1 });
  const young = g.state.players.find((x) => x.id === 1); // 19
  const old = g.state.players.find((x) => x.id === 4); // 22
  young.potential = 70.3;
  const y0 = young.ratingExact, o0 = old.ratingExact;
  g.advance(1); // starts the week count
  g.advance(7);
  assert.ok(young.ratingExact > y0, "grew");
  assert.equal(old.ratingExact, o0, "22 is too old");
  g.advance(28);
  assert.ok(young.ratingExact <= 71.3 + 1e-9, "stops at the potential, which is one higher with a tier I coach");
});

test("difficulty and costs settings change effects and wages", async () => {
  const g = boot();
  g.kernel.settings.set("staff", "difficulty", "easy", g.state);
  g.kernel.settings.set("staff", "costs", 200, g.state);
  const r = await g.call("staff", "hire", { role: "engineer", tier: 1 });
  assert.equal(r.wage, 550, "300 × 0.9 × 2, rounded to 50");
  assert.equal(g.L.facilityUpgradeCost(g.state, 1), 8750, "10 % × 1.25");
  g.kernel.settings.set("staff", "hqUnlocks", false, g.state);
  assert.equal((await g.call("staff", "hire", { role: "engineer", tier: 3 })).ok, true);
  assert.equal((await g.call("staff", "hire", { role: "physio", tier: 3 })).ok, true, "no HQ needed now");
});

test("staff: nothing happens in a player career", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  await g.call("staff", "hire", { role: "mental_coach", tier: 3 });
  g.state.mode = "player";
  const p = g.state.players.find((x) => x.id === 2);
  g.L.adjustMorale(p, -10);
  assert.equal(p.morale, 60);
  assert.deepEqual(await g.call("staff", "view"), { manager: false });
  const r = await g.call("staff", "hire", { role: "physio", tier: 1 });
  assert.equal(r.ok, false);
});

test("staff view: roles, tiers and locks for the window", async () => {
  const g = boot();
  const v = await g.call("staff", "view");
  assert.equal(v.manager, true);
  assert.equal(v.roles.length, 12);
  assert.ok(v.stylesOn);
  assert.deepEqual(v.styles.map((s) => s.key), ["bruiser", "technical", "trickster"]);
  assert.equal(v.styleFocus, "bruiser");
  const scout = v.roles.find((r) => r.key === "scout");
  assert.equal(scout.hired.length, 1);
  assert.equal(scout.tiers[1].locked, true);
  assert.equal(scout.tiers[1].needName, "HQ-2");
  assert.ok(scout.tiers[2].fee > 0);
  assert.equal(typeof scout.tiers[0].effect.de, "string");
  assert.ok(!/ß/.test(JSON.stringify(v)), "Swiss German: no ß");
});

test("mental coach: a lost series costs form less often, other clubs as always", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  assert.equal((await g.call("staff", "hire", { role: "mental_coach", tier: 3 })).ok, true);
  const p = g.state.players.find((x) => x.id === 2);
  const foe = g.state.players.find((x) => x.id === 11);
  let drops = 0;
  let foeDrops = 0;
  for (let i = 0; i < 200; i++) {
    g.state.currentDate = day("2026-01-05", i);
    p.form = 0;
    foe.form = 0;
    g.L.applySeriesResult(g.state, [2, 11], false);
    if (p.form < 0) drops++;
    if (foe.form < 0) foeDrops++;
  }
  assert.equal(foeDrops, 200);
  assert.ok(drops > 100 && drops < 175, `about 70 % of the losses still cost form (${drops})`);
});

test("playstyle coach: players of his style who played improve after series, up to the potential", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  assert.equal((await g.call("staff", "hire", { role: "playstyle_coach", tier: 3 })).ok, true);
  const fit = g.state.players.find((x) => x.id === 2);
  const extra = g.state.players.find((x) => x.id === 3);
  const other = g.state.players.find((x) => x.id === 4);
  const foe = g.state.players.find((x) => x.id === 11);
  fit.style = "bruiser";
  extra.style = "technical";
  extra.extra = ["bruiser"];
  other.style = "trickster";
  foe.style = "bruiser";
  fit.potential = fit.ratingExact + 0.5;
  const before = { fit: fit.ratingExact, extra: extra.ratingExact, other: other.ratingExact, foe: foe.ratingExact };
  for (let i = 0; i < 60; i++) {
    g.state.currentDate = day("2026-01-05", i);
    g.L.applySeriesResult(g.state, [2, 3, 4], true);
    g.L.applySeriesResult(g.state, [11], false);
  }
  assert.ok(fit.ratingExact > before.fit, "main style grew");
  assert.ok(fit.ratingExact <= fit.potential + 1e-9, "never past the potential");
  assert.ok(extra.ratingExact > before.extra, "extra style counts too");
  assert.equal(other.ratingExact, before.other, "another style does not");
  assert.equal(foe.ratingExact, before.foe, "other clubs do not");
  assert.ok(g.state.inbox.some((m) => /Spielstil-Coach: Bruiser/.test(m.title)), "a mail when someone improved");

  // another focus
  assert.equal((await g.call("staff", "styleFocus", { style: "trickster" })).ok, true);
  assert.equal((await g.call("staff", "styleFocus", { style: "nope" })).ok, false);
  const v = await g.call("staff", "view");
  assert.equal(v.styleFocus, "trickster");
  assert.equal(v.styleCount, 1);

  // the classic bot system has no playstyles
  g.L.botSystemOf = () => ({ id: "classic" });
  const o0 = other.ratingExact;
  for (let i = 0; i < 30; i++) {
    g.state.currentDate = day("2026-04-01", i);
    g.L.applySeriesResult(g.state, [4], true);
  }
  assert.equal(other.ratingExact, o0);
});

test("media trainer: shorter rest after media jobs", async () => {
  const g = boot();
  assert.equal(g.L.mediaRestDays(g.state), 7);
  g.state.facility = { tier: 6 };
  await g.call("staff", "hire", { role: "media_trainer", tier: 3 });
  assert.equal(g.L.mediaRestDays(g.state), 4);
  g.state.mode = "player";
  assert.equal(g.L.mediaRestDays(g.state), 7, "manager careers only");
});

test("financial director: new negotiations and creators ask for less, once", async () => {
  const g = boot();
  const old = g.L.contractInfo(g.state, "renew", 2);
  assert.equal(old.demand, 1000);
  assert.equal((await g.call("staff", "hire", { role: "financial_director", tier: 3 })).ok, true, "no HQ needed");
  assert.equal(g.L.contractInfo(g.state, "renew", 2).demand, 1000, "a talk that was already open stays");
  const neu = g.L.contractInfo(g.state, "free", 11);
  assert.equal(neu.demand, 850);
  assert.equal(g.state.negotiations["free:11"].demand, 850);
  assert.equal(g.L.contractInfo(g.state, "free", 11).demand, 850, "not cut twice");
  assert.equal(g.L.creatorDemand(g.state, { handle: "x" }), 1700);
});

test("data analyst and financial director: monthly reports and an opponent report before the series", async () => {
  const g = boot();
  g.state.fixtures = [
    { id: 500, date: "2026-01-10", homeId: 0, awayId: 1, homeWins: 3, awayWins: 1, played: true, bestOf: 5 },
    { id: 501, date: "2026-02-02", homeId: 2, awayId: 0, homeWins: 0, awayWins: 0, played: false, bestOf: 5 },
  ];
  g.state.players.find((x) => x.id === 3).form = -3;
  assert.equal((await g.call("staff", "hire", { role: "data_analyst", tier: 3 })).ok, true);
  assert.equal((await g.call("staff", "hire", { role: "financial_director", tier: 2 })).ok, true);
  g.advance(1); // Jan 6: the month count starts
  assert.equal(g.state.inbox.length, 0);
  g.advance(26); // Feb 1
  const titles = g.state.inbox.map((m) => m.title);
  const month = g.state.inbox.find((m) => m.title === "Analyse: dein Januar 2026");
  assert.ok(month, titles.join(" | "));
  assert.match(month.body, /1 Serien: 1 Siege, 0 Niederlagen/);
  assert.match(month.body, /gegen Alpha/);
  assert.match(month.body, /P3 ist schwach in Form \(-3\)/);
  assert.ok(titles.includes("Finanzbericht Januar 2026"), titles.join(" | "));
  const prev = g.state.inbox.find((m) => m.title === "Gegner-Analyse: Bravo");
  assert.ok(prev, "the day before the series");
  assert.match(prev.body, /DIREKTVERGLEICH/);
  g.advance(1);
  assert.equal(g.state.inbox.filter((m) => m.title === "Gegner-Analyse: Bravo").length, 1, "once per series");

  // reports off: the effects stay, the mails go
  g.kernel.settings.set("staff", "reports", false, g.state);
  const n = g.state.inbox.length;
  g.advance(30);
  assert.equal(g.state.inbox.length, n);
});

test("small start: a new manager career gets one scout from the game, not three", async () => {
  let g = boot();
  g.state.staff = [];
  g.engine.seedStaff(g.state);
  assert.deepEqual(g.state.staff.map((m) => m.role), ["scout"]);
  g = boot();
  g.kernel.settings.set("staff", "smallStart", false, g.state);
  g.state.staff = [];
  g.engine.seedStaff(g.state);
  assert.equal(g.state.staff.length, 3);
});

module.exports = { makeState, makeLeague, boot, day, between };

// ------------------------------------------------------------------ people: experience, contracts, candidates (issue 149)

const PEOPLE = require("../core/plugins/staff/people");
/** the season that was set begins (the fake game does not count them): the staff's hook on the game's own function */
const turn = (g) => g.engine.startNextSeason(g.state, () => 0);

test("people: experience comes with the work, makes a role stronger and stops at five", () => {
  const m = { exp: 0 };
  let n = 0;
  while (PEOPLE.expOf(m) < PEOPLE.MAX && n < 1000) (n++, PEOPLE.work(m, 1, PEOPLE.XP.series));
  assert.equal(n, 100, "a tier I member needs a hundred series for all five");
  assert.equal(PEOPLE.work(m, 1, 500), false);
  assert.ok(Math.abs(PEOPLE.factor(5) - 1.2) < 1e-9 && PEOPLE.factor(0) === 1 && PEOPLE.factor(undefined) === 1);
  for (const role of R.ROLES) for (const tier of [1, 2]) for (const k of role.scaled || []) assert.ok(R.effectOf(role.key, tier, PEOPLE.factor(5))[k] < R.effectOf(role.key, tier + 1)[k] + 1e-9, `${role.key} ${k}: a higher tier is worth more than all experience`);
});

test("people: a running career's staff stays as it is: same effect, same wage, no end, nothing to pay", async () => {
  const g = boot();
  g.state.staff.push({ id: 7, role: "physio", name: "Old Friend", wage: 300, tier: 2 });
  const before = JSON.stringify(g.state.staff);
  const v = await g.call("staff", "view");
  const old = v.roles.find((r) => r.key === "physio").hired[0];
  assert.deepEqual([old.left, old.severance, old.exp, old.wage], [null, 0, 0, 300]);
  assert.equal(JSON.stringify(old.effect), JSON.stringify(v.roles.find((r) => r.key === "physio").tiers[1].effect));
  for (let s = 2; s < 9; s++) (g.state.season = s), turn(g);
  assert.equal(JSON.stringify(g.state.staff), before, "seven seasons later still here at the same wage");
  const money = g.state.teams[0].budget;
  assert.equal((await g.call("staff", "fire", { id: 7 })).ok, true);
  assert.equal(g.state.teams[0].budget, money);
});

test("people: three candidates a month, and who is hired is who was chosen", async () => {
  const g = boot();
  const of = async () => (await g.call("staff", "view")).roles.find((r) => r.key === "engineer").tiers[0];
  const x = await of();
  assert.equal(x.people.length, 3);
  assert.equal(new Set(x.people.map((c) => c.name)).size, 3);
  assert.deepEqual((await of()).people, x.people, "the same all month");
  for (const c of x.people) assert.ok(c.wage >= x.wage * 0.9 && c.wage <= x.wage * 1.25, "his price goes with his experience");
  assert.equal((await g.call("staff", "hire", { role: "engineer", tier: 1, candidate: 1, name: "Somebody Else" })).ok, false);
  const c = x.people[1];
  assert.equal((await g.call("staff", "hire", { role: "engineer", tier: 1, candidate: c.i, name: c.name, seasons: 4 })).ok, true);
  const m = g.state.staff.find((y) => y.role === "engineer");
  assert.deepEqual([m.name, m.wage, m.exp || 0, m.ends], [c.name, c.wage, c.exp, (g.state.season || 1) + 3]);
  g.state.currentDate = "2026-02-02";
  assert.notDeepEqual((await g.call("staff", "view")).roles.find((r) => r.key === "physio").tiers[0].people.length, 0);
});

test("people: a contract that ends goes on by itself; without that the manager renews or he leaves", async () => {
  const g = boot();
  g.state.season = 1;
  await g.call("staff", "hire", { role: "physio", tier: 1, seasons: 1 });
  const m = g.state.staff.find((x) => x.role === "physio");
  m.exp = 5;
  g.state.season = 2;
  turn(g);
  assert.deepEqual([m.ends, m.wage], [3, 360], "two more seasons, a fifth dearer");
  g.state.teams[0].wageBudget = 0;
  m.wage = 300;
  g.state.season = 4;
  turn(g);
  assert.deepEqual([m.ends, m.wage, g.state.staff.includes(m)], [4, 300, true], "no room for more: a season at the old wage, he is not lost");

  await g.call("staff", "autoRenew", { on: false });
  g.state.teams[0].wageBudget = 100000;
  assert.equal((await g.call("staff", "renew", { id: m.id, seasons: 3 })).ok, true);
  assert.equal(m.ends, 7);
  assert.equal((await g.call("staff", "renew", { id: m.id })).ok, false, "only in the last season");
  g.state.season = 8;
  turn(g);
  assert.ok(!g.state.staff.includes(m));
});

test("people: letting somebody go early costs weeks of wage, the last season nothing", async () => {
  assert.deepEqual([null, 1, 2, 3, 5].map((n) => PEOPLE.severanceWeeks(n == null ? {} : { ends: 9 + n }, 10)), [0, 0, 4, 8, 12]);
  const g = boot();
  g.state.season = 1;
  await g.call("staff", "hire", { role: "physio", tier: 1, seasons: 3 });
  const m = g.state.staff.find((x) => x.role === "physio");
  const money = g.state.teams[0].budget;
  g.state.teams[0].budget = 100;
  assert.equal((await g.call("staff", "fire", { id: m.id })).ok, false, "the club cannot pay it");
  g.state.teams[0].budget = money;
  assert.equal((await g.call("staff", "fire", { id: m.id })).ok, true);
  assert.equal(g.state.teams[0].budget, money - 8 * m.wage);
});

// ------------------------------------------------------------------ from Billy's Staff Rework: values, duties, reports

const DUTY = require("../core/plugins/staff/duties");

test("values: 3 to 20 by tier, a scout has two, only the data analyst none, and everybody has names for them", () => {
  for (const r of R.ROLES) {
    const n = PEOPLE.valuesOf({ role: r.key }, 1).length;
    assert.equal(n, r.key === "scout" ? 2 : r.key === "data_analyst" ? 0 : 1, r.key);
    if (r.key !== "data_analyst") assert.ok((r.scaled || []).length, `${r.key}: its value does something`);
  }
  assert.deepEqual(PEOPLE.valuesOf({ role: "scout", exp: 5, eye: 1 }, 3).map((v) => [v.value, v.max]), [[20, 20], [16, 20]]);
  const old = { id: 4, role: "scout", name: "Yusuf" };
  assert.ok(PEOPLE.REGIONS.includes(PEOPLE.specialOf(old)));
  assert.equal(PEOPLE.specialOf(old), PEOPLE.specialOf({ ...old }), "somebody from before has always had the same region");
  assert.equal(PEOPLE.specialOf({ role: "physio" }), null);
});

test("values: a scout's points go to the lower value by themselves; by hand the bar waits and the manager chooses", async () => {
  const m = { role: "scout", exp: 0, eye: 0 };
  let n = 0;
  while (PEOPLE.learns(m) && n < 1000) (n++, PEOPLE.work(m, 1, PEOPLE.XP.series));
  assert.deepEqual([m.exp, m.eye, m.xp, n], [5, 5, 0, 200]);

  const g = boot();
  g.kernel.settings.set("staff", "autoPoints", false, g.state);
  await g.call("staff", "hire", { role: "physio", tier: 1 });
  const p = g.state.staff.find((x) => x.role === "physio");
  assert.equal((await g.call("staff", "train", { id: p.id })).ok, false, "nothing learned yet");
  for (let i = 0; i < 30; i++) g.L.applySeriesResult(g.state, [1], true);
  assert.deepEqual([p.exp || 0, p.xp], [0, 100], "full, and no further");
  assert.equal(g.state.inbox.filter((x) => x.rlcStaff === "contracts" && /Schulung/.test(x.title)).length, 1, "one mail for a full bar");
  let v = (await g.call("staff", "view")).roles.find((r) => r.key === "physio").hired[0];
  assert.equal(v.ready, true);
  assert.equal((await g.call("staff", "train", { id: p.id, value: 1 })).ok, false, "a physio has one value");
  assert.equal((await g.call("staff", "train", { id: p.id, value: 0 })).ok, true);
  v = (await g.call("staff", "view")).roles.find((r) => r.key === "physio").hired[0];
  assert.deepEqual([v.values[0].value, v.ready, p.xp], [4, false, 0]);
  const scout = g.state.staff.find((x) => x.role === "scout");
  assert.equal((await g.call("staff", "train", { id: scout.id, value: 1 })).ok, true);
  assert.equal(scout.eye, 1);
});

test("values: switched off, everybody is worth his tier", async () => {
  const g = boot();
  await g.call("staff", "hire", { role: "engineer", tier: 1 });
  g.state.staff.find((x) => x.role === "engineer").exp = 5;
  assert.equal(g.kernel.services.get("staff").engineerDiscount(g.state), 0.12);
  g.kernel.settings.set("staff", "values", false, g.state);
  assert.equal(g.kernel.services.get("staff").engineerDiscount(g.state), 0.1);
});

test("market: whoever left can be hired back for thirty days with what he can do", async () => {
  const g = boot();
  await g.call("staff", "hire", { role: "physio", tier: 1 });
  const p = g.state.staff.find((x) => x.role === "physio");
  p.exp = 4;
  await g.call("staff", "fire", { id: p.id });
  const people = async () => (await g.call("staff", "view")).roles.find((r) => r.key === "physio").tiers[0].people;
  let list = await people();
  assert.equal(list.length, 4);
  const back = list.find((c) => c.back);
  assert.deepEqual([back.name, back.values[0].value], [p.name, 7]);
  assert.equal((await g.call("staff", "hire", { role: "physio", tier: 1, candidate: back.i, name: back.name })).ok, true);
  assert.equal(g.state.staff.find((x) => x.role === "physio").exp, 4);
  await g.call("staff", "fire", { id: g.state.staff.find((x) => x.role === "physio").id });
  g.state.currentDate = day(g.state.currentDate, 31);
  list = await people();
  assert.ok(!list.some((c) => c.back));
  assert.equal((await g.call("staff", "view")).roles.find((r) => r.key === "scout").tiers[0].people.length, 4, "four scouts to choose from");
});

const media = (o) => ({ id: 1, pid: 1, kind: "shoot", days: 3, weeks: 0, fee: 1000, brandName: "Brand", short: "Film", expires: "2026-02-01", ...o });
test("media trainer: a job is safe only when nothing is missed, in every calendar there is", () => {
  const today = "2026-01-05"; // a Monday
  const state = { ...makeState(), events: [], duels: { events: [], sides: [] } };
  const p = state.players[0];
  const at = (cal = []) => DUTY.mediaCheck(media(), today, DUTY.datesOf(state, p, cal));
  assert.equal(at().safe, true);
  assert.equal(at().until, "2026-01-07", "three days with today");
  state.fixtures = [{ id: 1, homeId: 2, awayId: 0, date: "2026-01-07", played: false }];
  assert.deepEqual(at().clash, { name: "Bravo", date: "2026-01-07" });
  state.fixtures[0].date = "2026-01-08";
  assert.equal(at().safe, true, "back the day before");
  const ev = (o) => ({ name: "Open 1", startDate: "2026-01-06", endDate: "2026-01-09", stage: "pending", field: [], ...o });
  state.events = [ev()];
  assert.equal(at().safe, false, "an Open that is not drawn yet");
  state.events = [ev({ field: [3, 4] })];
  assert.equal(at().safe, true, "one the club is not in");
  state.events = [ev({ stage: "done" })];
  assert.equal(at().safe, true);
  state.events = [];
  assert.equal(at([ev({ name: "EWC" })]).safe, false, "an event of a plugin");
  assert.equal(at([ev({ mine: false })]).safe, true, "a cup the club is not in");
  assert.equal(at([ev({ mine: false, asked: true })]).safe, false, "an invitation still waits for an answer");
  assert.equal(at([ev({ mine: true })]).safe, false);
  state.duels.events = [ev({ regionId: "na" })];
  assert.equal(at().safe, true);
  state.duels.events = [ev({ regionId: "eu" })];
  assert.equal(at().safe, false, "the 1v1 of his region");
  state.duels.events = [];
  state.intl = { nations: [{ nation: "France" }], cups: [ev({ name: "World Cup" })] };
  p.nation = "France";
  assert.equal(at().safe, false, "his country plays");
  p.nation = "Japan";
  assert.equal(at().safe, true);
  // a campaign takes the weekends only
  const camp = media({ kind: "campaign", days: 0, weeks: 2 });
  assert.equal(DUTY.mediaCheck(camp, today, [{ name: "x", from: "2026-01-07", until: "2026-01-08" }]).safe, true);
  assert.equal(DUTY.mediaCheck(camp, today, [{ name: "x", from: "2026-01-08", until: "2026-01-10" }]).clash.date, "2026-01-10");
  assert.equal(DUTY.mediaCheck(media({ days: 0 }), today, []).safe, false, "an offer nobody can read is never taken");
});

test("media trainer: off until asked, then the best safe offer per player; blocked ones are told once", async () => {
  const g = boot();
  g.state.mediaOffers = [media({ id: 1, fee: 500 }), media({ id: 2, fee: 9000, days: 20 }), media({ id: 3, pid: 2, fee: 700, days: 20 }), media({ id: 4, fee: 800 })];
  g.state.fixtures = [{ id: 1, homeId: 0, awayId: 1, date: "2026-01-15", played: false }];
  const taken = [];
  g.L.acceptMediaOffer = g.engine.acceptMediaOffer = (s, id) => {
    const o = s.mediaOffers.find((x) => x.id === id);
    o.accepted = true;
    s.players.find((p) => p.id === o.pid).absence = { cat: "media", media: true, since: s.currentDate, until: day(s.currentDate, o.days - 1) };
    taken.push(id);
    return { ok: true, fee: o.fee };
  };
  await g.call("staff", "hire", { role: "media_trainer", tier: 1 });
  g.advance(1);
  assert.deepEqual(taken, []);
  await g.call("staff", "duties", { media: "recommend", mediaNote: true });
  g.advance(2);
  assert.deepEqual(taken, []);
  let mails = g.state.inbox.filter((m) => m.rlcStaff === "media_trainer");
  assert.equal(mails.length, 2, "one recommendation, one that does not fit");
  assert.match(mails[0].body, /P1: Brand, Film/);
  assert.match(mails[1].body, /P2: Alpha/);
  await g.call("staff", "duties", { media: "accept", mediaNote: false });
  g.advance(3);
  assert.deepEqual(taken, [4], "the best one that fits, once");
  mails = g.state.inbox.filter((m) => m.rlcStaff === "media_trainer");
  assert.equal(mails.length, 3);
  assert.equal((await g.call("staff", "duties", { media: "nonsense" })).ok, true);
  assert.equal((await g.call("staff", "view")).media, "accept");
});

test("financial director: moves money only the way he was told, wages stay covered, nothing back and forth", async () => {
  const b = { transfer: 1000000, room: 5000, weeks: 52, step: 1000, wageStep: 50 };
  assert.equal(DUTY.budgetGoal("off", b), null);
  assert.equal(DUTY.budgetGoal("shortfall", b), null);
  assert.ok(DUTY.budgetGoal("transfers", b) > b.transfer);
  assert.equal(DUTY.budgetGoal("wages", b), 1000);
  const g = boot();
  const t = g.state.teams[0];
  g.L.budgetSplit = () => ({ transfer: t.budget, wage: t.wageBudget, weeks: 52 });
  let moves = 0;
  g.L.setTransferBudget = (s, x) => {
    moves++;
    t.wageBudget -= Math.round((x - t.budget) / 52 / 50) * 50;
    t.budget = x;
    return { ok: true };
  };
  await g.call("staff", "hire", { role: "financial_director", tier: 1 });
  g.advance(3);
  assert.equal(moves, 0);
  await g.call("staff", "duties", { finance: "transfers" });
  assert.ok(t.budget > 1000000 && g.L.wageRoom(g.state) >= 0);
  const n = moves;
  g.advance(20);
  assert.equal(moves, n, "once is enough");
  await g.call("staff", "duties", { finance: "shortfall" });
  t.wageBudget -= 3000;
  g.advance(1);
  assert.ok(g.L.wageRoom(g.state) >= 0, "the wages are covered again");
});

test("assistant coach III: the chosen kickoff first, then the players again; who trains is up to the manager", async () => {
  const g = boot();
  g.state.facility = { tier: 4 };
  const book = { delay: { weeks: 1, done: 0 }, wall: { weeks: 2, done: 0 } };
  g.L.kickoffBookView = () => ({ strats: Object.entries(book).map(([id, k]) => ({ id, ...k, learned: k.done >= k.weeks })) });
  g.engine.trainKickoffStrat = (s, id) => {
    if (!g.L.trainingReady(s)) return { ok: false, error: "wait" };
    s.training.lastDate = s.currentDate;
    book[id].done++;
    return { ok: true, learned: book[id].done >= book[id].weeks };
  };
  await g.call("staff", "hire", { role: "assistant_coach", tier: 3 });
  assert.deepEqual((await g.call("staff", "view")).kickoffs.map((k) => k.id), ["delay", "wall"]);
  await g.call("staff", "duties", { kickoff: "wall", trainMode: "repeat" });
  const was = g.state.players[0].ratingExact;
  g.advance(1);
  assert.equal(book.wall.done, 1);
  g.advance(5);
  assert.equal(book.wall.done, 2);
  assert.equal(g.state.players[0].ratingExact, was, "nobody trained meanwhile");
  assert.equal((await g.call("staff", "view")).kickoff, null, "learned");
  g.advance(5);
  assert.equal(new Set(g.state.training.slots.map((s) => s.pid)).size, 1, "one player in every place");
  assert.deepEqual(DUTY.trainees("varied", [1, 2, 3, 4], 2, () => 0), [1, 2]);
});

test("youth coach: young players can get further, and whoever fades at the start of a season loses less", async () => {
  const g = boot();
  g.state.facility = { tier: 4 };
  const young = g.state.players[0], old = g.state.players[3], foe = g.state.players.find((p) => p.teamId === 1);
  old.age = 27;
  await g.call("staff", "hire", { role: "youth_coach", tier: 3 });
  assert.equal(g.L.reachableCeiling(young), young.potential + 3);
  assert.equal(g.L.reachableCeiling(old), old.potential);
  assert.equal(g.L.reachableCeiling(foe), foe.potential);
  young.rlcCoachPotential = 3;
  assert.equal(g.L.reachableCeiling(young), young.potential, "he came to the academy with it");
  const [y, o, f] = [young, old, foe].map((p) => p.ratingExact);
  g.state.fade = { [young.id]: 1, [old.id]: 1, [foe.id]: 1 };
  turn(g);
  assert.ok(Math.abs(o - old.ratingExact - 0.5) < 1e-9, "half of it stays");
  assert.ok(Math.abs(y - young.ratingExact - 1) < 1e-9 && Math.abs(f - foe.ratingExact - 1) < 1e-9, "nobody under 24, nobody of another club");
});

test("financial director: new staff is cheaper too, not his own successor", async () => {
  const g = boot();
  const wage = async (role) => (await g.call("staff", "view")).roles.find((r) => r.key === role).tiers[2].wage;
  const [a, b] = [await wage("physio"), await wage("financial_director")];
  await g.call("staff", "hire", { role: "financial_director", tier: 3 });
  assert.ok((await wage("physio")) < a);
  assert.equal(await wage("financial_director"), b);
});

test("reports: every mail of the staff in one list with who it is from", async () => {
  const g = boot();
  g.state.inbox.push({ id: 1, date: "2026-01-01", type: "scout_report", title: "Scout report", body: "x" }, { id: 2, date: "2026-01-02", type: "board", title: "Board", body: "y" });
  await g.call("staff", "hire", { role: "financial_director", tier: 2 });
  g.advance(1);
  g.advance(30);
  const list = await g.call("staff", "reports");
  assert.deepEqual(list.map((m) => m.who), ["financial_director", "scout"]);
  assert.ok(list.every((m) => m.title && m.date));
});
