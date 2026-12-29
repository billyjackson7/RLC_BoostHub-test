"use strict";

/** Career events and creator challenges: every choice has to change the career, not only say so. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { objectTarget } = require("../core/kernel/hooks");
const { tempDir } = require("./fixtures/temp");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const plus = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);

function career(more = {}) {
  const p = (id, name, teamId, nation = "France") => ({ id, name, teamId, rating: 80, potential: 85, age: 20, wage: 1500, followers: 9000, nation, morale: 70, season: { games: 7 }, career: {} });
  return {
    mode: "player", season: 1, startDate: "2026-10-01", currentDate: "2026-10-15", userPlayerId: 1, userTeamId: 10,
    wallet: { balance: 25000 }, nextId: 2000, inbox: [], news: [], fixtures: [], events: [], social: { posts: [], follows: [], followedBy: [] },
    teams: [10, 20, 30, 40].map((id) => ({ id, name: "Club " + id, region: "eu", budget: 150000 })),
    players: [p(1, "Me", 10), p(2, "Mate", 10), p(3, "Third", 10), p(4, "A", 20), p(5, "B", 20), p(6, "C", 30), p(7, "D", 40), p(8, "E", 40)],
    rlcCore: { v: 1, settings: {}, world: { condition: {}, relations: {}, timeline: [], wallet: [] }, plugins: {} },
    ...more,
  };
}

function boot(state, { launch = null, coop = null } = {}) {
  const base = tempDir("rlc-events-");
  const builtin = path.join(base, "builtin");
  for (const id of ["career-events", "creator-challenges", "mutators", "career-sync"]) fs.cpSync(path.join(PLUGINS, id), path.join(builtin, id), { recursive: true });
  const seen = {};
  const league = {
    startAbsence(s, _rand, p, reason, len) {
      p.absence = { reason: reason.t, cat: reason.cat, since: s.currentDate, until: plus(s.currentDate, len), days: len };
    },
    realMoney: () => true,
    applyUserResult: (s, f, g) => ((f.games = [g]), (f.played = true)),
    withIntlStats: (_s, _f, _l, fn) => fn(),
    playerById: (s, id) => s.players.find((x) => x.id === id) || null,
  };
  const main = {
    paths: { startMatch: "start_match.py" },
    playMatch(id) {
      seen.fixture = state.fixtures.find((f) => f.id === id);
      state.pendingMatch = id;
      if (launch) return launch();
      return Promise.resolve();
    },
    launchBotMatch: (file) => file,
  };
  const kernel = new Kernel({ coreVersion: "0.3.0-beta.40", gameVersion: "0.2.0-beta.38", dataDir: path.join(base, "data"), logger: new Logger({ console: false }), pluginDirs: [{ path: builtin, builtin: true }] });
  kernel.addHookResolver("league", (n) => (typeof league[n] === "function" ? objectTarget(league, n) : null));
  kernel.addHookResolver("main", (n) => (typeof main[n] === "function" ? objectTarget(main, n) : null));
  kernel.game = {
    state: () => state,
    careerType: (s) => (s && s.mode === "manager" ? "manager" : "player"),
    matchRunning: () => false,
    scopeGet: (scope, name) => (name === "isPlayerCareer" ? (s) => s.mode === "player" : (scope === "league" ? league : main)[name] || null),
    language: () => "en",
    save: () => (seen.saved = true),
  };
  kernel.language = () => "en";
  if (coop) kernel.services.provide("coop", "together", coop);
  kernel.start();
  return { kernel, league, main, seen, ev: kernel.services.get("career-events"), day: () => ((state.currentDate = plus(state.currentDate, 1)), kernel.events.emit("game:day-advanced", { state })) };
}
const invoke = (kernel, id, name, q) => kernel.invoke(id, name, q);
const me = (s) => s.players[0];
const data = (s, id = "career-events") => s.rlcCore.plugins[id].data;

test("a virus breaks the PC: no ranked, less training, until it is replaced", async () => {
  const s = career();
  const { kernel, ev } = boot(s);
  ev.begin(s, "link", { made: true, creator: "x", name: "Somebody", fake: true, handle: "s0mebody", checked: false });
  assert.equal(ev.rankedBlock(s), null);
  await invoke(kernel, "career-events", "choose", { choice: "open" });
  assert.equal(ev.rankedBlock(s).why, "pc");
  assert.equal(data(s).now.kind, "pc", "what to do about it is asked at once");
  const before = s.wallet.balance;
  await invoke(kernel, "career-events", "choose", { choice: "new" });
  assert.equal(s.wallet.balance, before - 1800);
  assert.equal(ev.rankedBlock(s), null, "a new PC opens ranked again");
});

test("a repair costs days, and nobody buys what they cannot pay", async () => {
  const s = career({ wallet: { balance: 500 } });
  const { kernel, ev, day } = boot(s);
  ev.begin(s, "link", { made: true, creator: "x", name: "S", fake: true, handle: "s_" });
  await invoke(kernel, "career-events", "choose", { choice: "open" });
  assert.equal((await invoke(kernel, "career-events", "choose", { choice: "new" })).error, "money");
  assert.equal(data(s).now.kind, "pc", "the choice is still open");
  assert.equal((await invoke(kernel, "career-events", "choose", { choice: "repair" })).ok, true);
  assert.equal(s.wallet.balance, 100);
  day(), day();
  assert.ok(ev.rankedBlock(s));
  day();
  assert.equal(ev.rankedBlock(s), null);
});

test("looking the sender up takes a day and tells the truth", async () => {
  const s = career();
  const { kernel, ev, day } = boot(s);
  ev.begin(s, "link", { made: true, creator: "x", name: "S", fake: true, handle: "s_" });
  await invoke(kernel, "career-events", "choose", { choice: "check" });
  assert.equal(data(s).now, null);
  day();
  assert.match(ev.view(s).now.text, /three days old/);
  assert.ok(!ev.view(s).now.choices.some((c) => c.id === "check"));
});

test("a team-mate away: he is really out, comes back early when pushed, and is weaker then", async () => {
  const s = career();
  const { kernel, ev } = boot(s);
  const e = ev.begin(s, "away");
  const p = s.players.find((x) => x.id === e.pid);
  assert.ok([2, 3].includes(p.id) && p.absence.until > s.currentDate);
  await invoke(kernel, "career-events", "choose", { choice: "push" });
  assert.equal(p.absence.until, s.currentDate, "today was the last day");
  assert.ok(kernel.career.score(p.id, 1, s) < 0);
  s.currentDate = plus(s.currentDate, 1);
  assert.equal(data(s).shift[0].by, -1.5);
});

test("boosting pays, and who is caught is banned from ranked and loses followers", async () => {
  const s = career();
  const { kernel, ev, day } = boot(s);
  ev.begin(s, "boost", { made: true, pay: 900 });
  await invoke(kernel, "career-events", "choose", { choice: "yes" });
  assert.equal(s.wallet.balance, 25900);
  data(s).later = [{ on: plus(s.currentDate, 1), what: "caught" }];
  day();
  assert.equal(ev.rankedBlock(s).why, "ban");
  assert.ok(me(s).followers < 9000);
  for (let i = 0; i < 7; i++) day();
  assert.notEqual((ev.rankedBlock(s) || {}).why, "ban");
});

test("silence is an answer: after three days what was said happens", () => {
  const s = career();
  const { kernel, ev, day } = boot(s);
  kernel.settings.set("career-events", "often", "off", s);
  ev.begin(s, "boost", { made: true, pay: 900 });
  for (let i = 0; i < 4; i++) day();
  assert.equal(data(s).now, null);
  assert.equal(data(s).list[0].idle, true);
  assert.equal(s.wallet.balance, 25000, "silence is a no");
});

test("a heavy loss brings a row in the team, a manager gets one between two players", () => {
  for (const [mode, kind] of [["player", "row"], ["manager", "feud"]]) {
    const s = career({ mode });
    const { kernel } = boot(s);
    s.fixtures.push({ id: 7, homeId: 20, awayId: 10, date: s.currentDate, played: true, homeWins: 4, awayWins: 0, games: [] });
    kernel.events.emit("game:match-finished", { state: s, ok: true });
    assert.equal(data(s).hint.kind, kind);
  }
});

test("bad internet comes right before a series, and the choice counts for that day only", async () => {
  const s = career();
  const { kernel, ev, day } = boot(s);
  kernel.settings.set("career-events", "often", "often", s);
  let on = null;
  for (let i = 0; i < 60 && !on; i++) {
    s.fixtures = [{ id: 9, homeId: 10, awayId: 20, date: plus(s.currentDate, 3), played: false }];
    day();
    if (data(s).now && data(s).now.kind === "lag") on = data(s).now;
    else data(s).now = null;
  }
  assert.ok(on, "it came");
  await invoke(kernel, "career-events", "choose", { choice: "phone" });
  const w = data(s).shift[0];
  assert.deepEqual([w.pid, w.from, w.to, w.by], [on.pid, on.on, on.on, -1.5]);
  assert.match(ev.view(s).lasting[0].text, /plays weaker/);
});

test("a storm takes one player per club at most, never the user's own team, and the opponents miss him", () => {
  const s = career();
  const { ev } = boot(s);
  assert.ok(ev.begin(s, "storm"));
  const out = s.players.filter((p) => p.absence);
  assert.ok(out.length >= 2);
  assert.equal(new Set(out.map((p) => p.teamId)).size, out.length);
  assert.ok(out.every((p) => p.teamId !== 10));
  assert.equal(data(s).now, null, "nothing to decide");
});

test("whole months of events run through in both careers and keep every number sound", () => {
  for (const mode of ["player", "manager"]) {
    const s = career({ mode });
    const { kernel, day } = boot(s);
    for (const id of ["career-events", "creator-challenges"]) if (mode === "player" || id === "career-events") kernel.settings.set(id, "often", "often", s);
    for (let i = 0; i < 240; i++) day();
    assert.ok(data(s).list.length >= 10, `${mode}: ${data(s).list.length}`);
    assert.ok(new Set(data(s).list.map((x) => x.kind)).size >= 3);
    for (const p of s.players) for (const k of ["rating", "followers", "morale"]) assert.ok(Number.isFinite(p[k]), k);
    assert.ok(Number.isFinite(s.wallet.balance) && s.wallet.balance >= 0);
    for (const x of data(s).list) assert.ok(!/[{}]|undefined|NaN/.test(x.title + x.text), x.title + x.text);
    for (const m of s.inbox) assert.ok(!/[{}]|undefined|NaN|\d{4}-\d\d-\d\d/.test(m.title + m.body), m.title + m.body);
  }
});

// ------------------------------------------------------------------ creator challenges

test("creator challenge: the promise decides what it is worth, simulated it changes followers, trust and the diary", async () => {
  const s = career();
  me(s).followers = 150000;
  const { kernel } = boot(s);
  const cc = kernel.services.get("creator-challenges");
  cc.invite(s);
  const o = cc.view(s).offer;
  assert.ok(o.options.length >= 2);
  const [a, b] = o.options.slice(-2);
  assert.ok(b.fans > a.fans && b.fee > a.fee, "more tasks, more reward");
  assert.equal((await invoke(kernel, "creator-challenges", "play", { how: "sim" })).ok, false, "first a promise");
  await invoke(kernel, "creator-challenges", "answer", { tasks: b.n });
  const [f0, w0] = [me(s).followers, s.wallet.balance];
  const { result } = await invoke(kernel, "creator-challenges", "play", { how: "sim" });
  assert.equal(me(s).followers, f0 + result.fans);
  assert.equal(s.wallet.balance, w0 + result.fee);
  assert.equal(kernel.career.score(`creator:${o.creator.id}`, 1, s), result.rel);
  assert.equal(cc.view(s).offer, null);
  assert.equal(cc.view(s).list.length, 1);
  assert.ok(s.social.posts.some((p) => p.name === o.creator.name));
});

test("creator challenge: no fee below 100,000 followers, and who does not come loses trust", async () => {
  const s = career();
  const { kernel, day } = boot(s);
  const cc = kernel.services.get("creator-challenges");
  cc.invite(s);
  const o = cc.view(s).offer;
  assert.ok(o.options.every((x) => x.fee === 0));
  await invoke(kernel, "creator-challenges", "answer", { tasks: 2 });
  kernel.settings.set("creator-challenges", "often", "off", s);
  for (let i = 0; i < 6; i++) day();
  assert.equal(kernel.career.score(`creator:${o.creator.id}`, 1, s), -12);
  assert.equal(cc.view(s).list[0].missed, true);
});

test("creator challenge in Rocket League: own rules, measured tasks, nothing left behind", async () => {
  const s = career();
  const { kernel, league, seen } = boot(s);
  const cc = kernel.services.get("creator-challenges");
  cc.invite(s);
  const d = s.rlcCore.plugins["creator-challenges"].data;
  Object.assign(d.offer, { format: "lava" });
  await invoke(kernel, "creator-challenges", "answer", { tasks: 3 });
  assert.equal((await invoke(kernel, "creator-challenges", "play", { how: "rl" })).launched, true);
  const f = seen.fixture;
  assert.deepEqual(f.rlcChallenge.set, { gravity: "low", jumps: true });
  const R = require("../core/plugins/mutators/rules");
  assert.equal(R.kindOf(s, f), "challenge");
  const opp = kernel.hooks ? f.lineups[f.awayId][0] : null;
  assert.equal(league.playerById(s, opp).rating > 0, true, "the creator is there to play against");
  kernel.events.emit("bm:match-report", { players: [{ you: true, goals: 1, saves: 0, shots: 3, score: 210 }], heat: { samples: 900, groundPct: 41, supersonicPct: 9 } });
  league.applyUserResult(s, f, { homeGoals: 2, awayGoals: 1, homeLines: [{ id: 1, goals: 1, saves: 0, shots: 3, points: 210 }] });
  await new Promise((r) => setTimeout(r, 40));
  const x = cc.view(s).list[0];
  assert.equal(x.of, 3);
  assert.deepEqual(x.tasks.map((y) => y.done), [true, true, false], "41% on the ground: 50 yes, 35 no");
  assert.equal(s.fixtures.length, 0);
  assert.equal(seen.saved, true);
  assert.equal(league.playerById(s, opp), null, "and gone again");
});

test("creator challenge: a cancelled match leaves the promise and no fixture; the measured is what counts", async () => {
  const s = career();
  const { kernel } = boot(s, { launch: () => Promise.reject(new Error("no")) });
  const cc = kernel.services.get("creator-challenges");
  cc.invite(s);
  await invoke(kernel, "creator-challenges", "answer", { tasks: 2 });
  await invoke(kernel, "creator-challenges", "play", { how: "rl" });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(s.fixtures.length, 0);
  assert.equal(cc.view(s).offer.promised, 2);
  const M = require("../core/plugins/creator-challenges/model");
  const r = M.settle([{ k: "ground", n: 50 }, { k: "goals", n: 1 }], M.metricsOf({ won: true, line: { goals: 1 } }), { fans: 100, fee: 100 });
  assert.equal(r.of, 1, "without a report the time on the ground is left out");
  assert.equal(r.all, true);
});
