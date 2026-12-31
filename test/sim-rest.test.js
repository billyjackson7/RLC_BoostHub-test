"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { GameAdapter } = require("../core/game/adapter");
const { tempDir } = require("./fixtures/temp");

const PLUGIN = path.join(__dirname, "..", "core", "plugins", "sim-rest");
const logic = require(path.join(PLUGIN, "logic.js"));
const ui = require(path.join(PLUGIN, "ui.js"));

/** a reading as read_live.py prints it: you on orange, 2-1 up with 2:30 left */
function packet(over = {}) {
  return {
    ok: true,
    phase: "Active",
    secondsLeft: 150.4,
    overtime: false,
    unlimited: false,
    blue: 1,
    orange: 2,
    players: [
      { name: "You", team: 1, bot: false, goals: 1, assists: 0, saves: 2, shots: 3, score: 250, demos: 0 },
      { name: "Mate A", team: 1, bot: true, goals: 1, assists: 1, saves: 0, shots: 2, score: 180, demos: 1 },
      { name: "Mate B", team: 1, bot: true, goals: 0, assists: 0, saves: 1, shots: 0, score: 60, demos: 0 },
      { name: "Opp A", team: 0, bot: true, goals: 1, assists: 0, saves: 1, shots: 2, score: 170, demos: 0 },
      { name: "Opp B", team: 0, bot: true, goals: 0, assists: 1, saves: 0, shots: 1, score: 90, demos: 0 },
      { name: "Opp C", team: 0, bot: true, goals: 0, assists: 0, saves: 2, shots: 0, score: 80, demos: 0 },
    ],
    ...over,
  };
}

const code = (fn) => {
  try {
    fn();
  } catch (e) {
    return e.message;
  }
  return null;
};

// ---------------------------------------------------------------- the pure part

test("sim-rest logic: a reading becomes your score, their score and the time left", () => {
  const live = logic.readingFrom(packet());
  assert.equal(live.myTeam, 1);
  assert.equal(live.us, 2);
  assert.equal(live.them, 1);
  assert.equal(live.secondsLeft, 151);
  assert.equal(live.overtime, false);
  assert.equal(live.players.filter((p) => p.me).length, 1);
  assert.equal(live.players.find((p) => p.me).name, "You");
});

test("sim-rest logic: readings that can't be simulated", () => {
  assert.equal(code(() => logic.readingFrom(null)), "simrest:read-failed");
  assert.equal(code(() => logic.readingFrom({ ok: false, why: "connect" })), "simrest:read-failed");
  assert.equal(code(() => logic.readingFrom({ ok: false, why: "python" })), "simrest:no-python");
  assert.equal(code(() => logic.readingFrom(packet({ phase: "Inactive" }))), "simrest:inactive");
  assert.equal(code(() => logic.readingFrom(packet({ phase: "Ended" }))), "simrest:ended");
  assert.equal(code(() => logic.readingFrom(packet({ unlimited: true }))), "simrest:unlimited");
  assert.equal(code(() => logic.readingFrom(packet({ players: packet().players.map((p) => ({ ...p, bot: true })) }))), "simrest:no-human");
  assert.equal(code(() => logic.readingFrom(packet({ players: packet().players.map((p) => ({ ...p, bot: false })) }))), "simrest:no-human");
  assert.equal(code(() => logic.readingFrom(packet({ overtime: true }))), "simrest:ot-decided");
  assert.equal(code(() => logic.readingFrom(packet({ secondsLeft: 0 }))), "simrest:ended");
  // level at 0:00 or in overtime: there is something left to play
  assert.equal(logic.readingFrom(packet({ secondsLeft: 0, blue: 2 })).secondsLeft, 0);
  assert.equal(logic.readingFrom(packet({ overtime: true, blue: 2 })).overtime, true);
});

test("sim-rest logic: the rest is the game's rate scaled to the time left; a draw goes to overtime", () => {
  const poisson = (lambda) => Math.round(lambda); // stands in for the game's draw
  const live = { us: 1, them: 0, secondsLeft: 150, overtime: false };
  const r = logic.playRest(live, { ours: 4, theirs: 2, otShare: 0.5 }, poisson, () => 0.9);
  assert.equal(r.teamGoals, 3);
  assert.equal(r.oppGoals, 1);
  assert.equal(r.overtime, false);
  assert.deepEqual(r.from, { us: 1, them: 0, secondsLeft: 150, overtime: false });

  const draw = logic.playRest({ us: 2, them: 2, secondsLeft: 60, overtime: false }, { ours: 0, theirs: 0, otShare: 0.7 }, poisson, () => 0.5);
  assert.deepEqual([draw.teamGoals, draw.oppGoals, draw.overtime], [3, 2, true]);
  const lost = logic.playRest({ us: 2, them: 2, secondsLeft: 60, overtime: false }, { ours: 0, theirs: 0, otShare: 0.3 }, poisson, () => 0.5);
  assert.deepEqual([lost.teamGoals, lost.oppGoals, lost.overtime], [2, 3, true]);

  // in overtime only the next goal is played
  let drawn = 0;
  const ot = logic.playRest({ us: 1, them: 1, secondsLeft: 0, overtime: true }, { ours: 9, theirs: 9, otShare: 0.6 }, () => {
    drawn++;
    return 5;
  }, () => 0.1);
  assert.equal(drawn, 0);
  assert.deepEqual([ot.teamGoals, ot.oppGoals, ot.overtime], [2, 1, true]);
});

test("sim-rest logic: the scoreboard keeps what was played and adds the simulated goals", () => {
  const live = logic.readingFrom(packet());
  let i = 0;
  const seq = [0.1, 0.2, 0.9, 0.5, 0.3, 0.7, 0.05];
  const rand = () => seq[i++ % seq.length];
  const rows = logic.scoreboardAfter(live.players, live.myTeam, { ours: 2, theirs: 1 }, rand, 0.6);
  const goals = (team) => rows.filter((p) => p.team === team).reduce((n, p) => n + p.goals, 0);
  assert.equal(goals(1), 2 + 2);
  assert.equal(goals(0), 1 + 1);
  for (const p of rows) {
    const was = live.players.find((x) => x.name === p.name);
    assert.ok(p.goals >= was.goals && p.assists >= was.assists && p.shots >= was.shots, "nothing played is lost");
    assert.equal(p.saves, was.saves);
  }
  assert.equal(live.players.find((p) => p.me).goals, 1, "the reading itself is not changed");
});

test("sim-rest logic: the result file has a fresh seq, the match id and your own line", () => {
  const live = logic.readingFrom(packet());
  const result = { teamGoals: 3, oppGoals: 1, overtime: false, from: {} };
  const f = logic.resultFile({ matchId: 42, seqFloor: 5_000_000_000, now: 1_000_000, result, players: live.players });
  assert.equal(f.seq, 5_000_000_001);
  assert.equal(f.matchId, "42");
  assert.equal(f.simulated, true);
  assert.equal(f.userGoals, 1);
  assert.equal(f.userSaves, 2);
  assert.equal(f.players.length, 6);
  assert.equal(logic.resultFile({ matchId: 1, seqFloor: 0, now: 9_000_000, result, players: null }).seq, 9000);
});

// ---------------------------------------------------------------- the plugin in a fake game

function fakeGame() {
  const make = (src, extra = {}) => {
    const sandbox = vm.createContext(extra);
    vm.runInContext(src, sandbox);
    const run = (c, value) => {
      sandbox.__v = value;
      return vm.runInContext(c, sandbox);
    };
    return { sandbox, run };
  };
  const league = make(`
    var fixtures = [{ id: 7, homeId: 10, awayId: 20, games: [{}], played: false, spectating: false }];
    var simModel = { rates: function () { return { home: 4, away: 2, share: 0.7 }; }, model: { stats: { assisted: 0.5 } } };
    function simCars(state, lineup) { return lineup.map(function (id) { return { id: id }; }); }
    function poisson(lambda) { return Math.round(lambda); }
    function userSideId() { return 10; }
    function sideLineup() { return [1, 2, 3]; }
    function lineupFor() { return [4, 5, 6]; }
    function teamById(s, id) { return { id: id }; }
    function fixtureById(s, id) { return fixtures.find(function (f) { return f.id === id; }) || null; }
  `);
  const main = make(`
    var state = { mode: "player", pendingMatch: 7, liveGame: true, lastResultSeq: 100, matchResultAfter: 0, userPlayerId: 1 };
    var matchStatus = { phase: "inmatch" };
    var MATCH_SAFE = new Set(["get-state"]);
    var sent = [];
    var applied = [];
    var acceptResults = true;
    var rconFails = false;
    function readMatchResult() { return null; }
    function tryApplyResultFile() {
      var r = readMatchResult();
      if (!r || !(r.seq > state.lastResultSeq) || String(r.matchId) !== String(state.pendingMatch) || r.teamGoals === r.oppGoals) return false;
      if (!acceptResults) return false;
      applied.push(r);
      state.lastResultSeq = r.seq;
      return true;
    }
    async function rconSend(lines) { if (rconFails) throw new Error("timeout"); sent.push(lines.join(" | ")); }
    function rand() { return 0.25; }
    function snapshot() { return { career: { pendingMatch: state.pendingMatch } }; }
  `);
  return { league, main };
}

function start(game, reading) {
  const base = tempDir("rlc-sim-");
  const builtin = path.join(base, "builtin");
  fs.cpSync(PLUGIN, path.join(builtin, "sim-rest"), { recursive: true });
  // the Rocket League reading: a fake in place of read_live.py
  const reader = require(path.join(builtin, "sim-rest", "reader.js"));
  const reads = [];
  reader.readLive = async (o) => {
    reads.push(o);
    return typeof reading === "function" ? reading() : reading;
  };
  const logger = new Logger({ console: false });
  const kernel = new Kernel({
    coreVersion: "0.1.0",
    gameVersion: "0.2.0-beta.38",
    dataDir: path.join(base, "data"),
    logger,
    pluginDirs: [{ path: builtin, source: "builtin" }],
  });
  new GameAdapter({ kernel, scopes: { main: game.main.run, league: game.league.run }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  return { kernel, reads };
}

test("sim-rest: peek shows the game as it stands", async () => {
  const game = fakeGame();
  const { kernel, reads } = start(game, packet());
  assert.equal(kernel.plugins.get("sim-rest").status, "active");
  const live = await kernel.invoke("sim-rest", "peek");
  assert.deepEqual(live, { us: 2, them: 1, secondsLeft: 151, overtime: false });
  assert.equal(reads.length, 1);
  assert.match(reads[0].script, /read_live\.py$/);
  kernel.stop();
});

test("sim-rest: finish leaves the match and hands the result to the game's own result path", async () => {
  const game = fakeGame();
  const { kernel } = start(game, packet());
  const r = await kernel.invoke("sim-rest", "finish");

  // 2-1 with 151 s left, rates 4 / 2 for us (home): +2 / +1 -> 4-2
  assert.deepEqual(r.final, [4, 2]);
  assert.equal(r.overtime, false);
  assert.equal(r.gameNo, 2);
  assert.deepEqual(r.from, { us: 2, them: 1, secondsLeft: 151, overtime: false });
  assert.equal(r.snapshot.career.pendingMatch, 7, "the window gets the game's fresh snapshot");

  const sent = [...game.main.sandbox.sent];
  assert.deepEqual(sent, ["rcon_refresh_allowed | rlcareer_disarm", 'rcon_refresh_allowed | unreal_command "disconnect"']);

  const applied = game.main.sandbox.applied;
  assert.equal(applied.length, 1);
  const file = applied[0];
  assert.equal(file.matchId, "7");
  assert.equal(file.teamGoals, 4);
  assert.equal(file.oppGoals, 2);
  assert.equal(file.simulated, true);
  assert.ok(file.seq > 100);
  assert.equal(file.players.filter((p) => p.team === 1).reduce((n, p) => n + p.goals, 0), 4);
  assert.equal(file.players.filter((p) => p.team === 0).reduce((n, p) => n + p.goals, 0), 2);
  assert.equal(file.userSaves, 4, "two played, two in the simulated half (the lab's dice always point at the first one)");

  // the game's reader answers normally again
  assert.equal(game.main.run("readMatchResult()"), null);

  // kept in the career, small
  const box = game.main.sandbox.state.rlcCore.plugins["sim-rest"];
  assert.equal(box.v, 1);
  assert.equal(box.data.count, 1);
  assert.deepEqual(box.data.last.final, [4, 2]);
  assert.deepEqual(await kernel.invoke("sim-rest", "last"), box.data.last);
  kernel.stop();
});

test("sim-rest: nothing is touched when the career plugin does not answer or the game says no", async () => {
  const game = fakeGame();
  const { kernel } = start(game, packet());
  game.main.run("rconFails = true");
  await assert.rejects(kernel.invoke("sim-rest", "finish"), /simrest:plugin-silent/);
  assert.equal(game.main.sandbox.applied.length, 0);

  game.main.run("rconFails = false; acceptResults = false");
  await assert.rejects(kernel.invoke("sim-rest", "finish"), /simrest:rejected/);
  assert.equal(game.main.run("readMatchResult()"), null, "our result is not left in the reader");
  kernel.stop();
});

test("sim-rest: only a live, played career game can be simulated", async () => {
  const game = fakeGame();
  const { kernel } = start(game, packet());
  game.main.run(`matchStatus = { phase: "starting" }`);
  await assert.rejects(kernel.invoke("sim-rest", "peek"), /simrest:not-started/);
  game.main.run(`matchStatus = { phase: "inmatch" }`);
  await assert.rejects(kernel.invoke("sim-rest", "giveUp"), /simrest:not-started|simrest:not-live/, "one's own match is given up in Rocket League");
  game.main.run("state.pendingMatch = null");
  await assert.rejects(kernel.invoke("sim-rest", "peek"), /simrest:not-live/);
  assert.equal(game.main.sandbox.sent.length, 0);
  kernel.stop();
});

test("sim-rest: a match that is only watched: simulated, entered and given up (issue 191)", async () => {
  const bots = () => {
    const p = packet();
    p.players = p.players.map((x) => ({ ...x, bot: true }));
    return p;
  };
  assert.throws(() => logic.readingFrom(bots()), /no-human/);
  const live = logic.readingFrom(bots(), true);
  assert.equal(live.myTeam, 0, "the player's club is always blue");
  assert.ok(live.players.every((p) => !p.me));
  for (const [action, arg] of [["finish"], ["giveUp"], ["set", { match: 7, game: 2, score: [5, 2], players: live.players }]]) {
    const game = fakeGame();
    const { kernel } = start(game, bots());
    game.league.run("fixtures[0].spectating = true");
    await kernel.invoke("sim-rest", action, arg);
    const file = game.main.sandbox.applied[0];
    assert.equal(file.spectating, true, "the game takes it only with this");
    assert.equal(file.userGoals, undefined);
    if (action === "giveUp") assert.ok(file.oppGoals === Math.max(live.them, live.us + 1) && file.teamGoals === live.us);
    if (action === "set") assert.deepEqual([file.teamGoals, file.oppGoals], [5, 2]);
    kernel.stop();
  }
});

test("sim-rest: a reading that fails is reported, nothing is sent", async () => {
  const game = fakeGame();
  const { kernel } = start(game, { ok: false, why: "connect" });
  await assert.rejects(kernel.invoke("sim-rest", "finish"), /simrest:read-failed/);
  assert.equal(game.main.sandbox.sent.length, 0);
  kernel.stop();
});

test("sim-rest: its actions are made for a running match, the core blocks other plugin actions meanwhile", async () => {
  const game = fakeGame();
  const { kernel } = start(game, packet());
  // the game's state has pendingMatch = 7: a match is running
  assert.equal(kernel.matchRunning(), true);
  kernel.registerAction("other", "change", () => "changed");
  await assert.rejects(kernel.invoke("other", "change"), /locked/);
  assert.deepEqual(await kernel.invoke("sim-rest", "peek"), { us: 2, them: 1, secondsLeft: 151, overtime: false });
  // the core's own actions stay reachable
  assert.ok(await kernel.invoke("core", "overview"));
  kernel.settings.set("sim-rest", "enabled", false);
  await assert.rejects(kernel.invoke("sim-rest", "peek"), /simrest:off/);
  game.main.run("state.pendingMatch = null");
  assert.equal(await kernel.invoke("other", "change"), "changed");
  kernel.stop();
});

// ---------------------------------------------------------------- the window part

test("sim-rest ui: the button goes into the match screen's buttons; the panel is controller-ready", () => {
  const t = (x, v) => {
    let s = typeof x === "object" ? x.de : String(x);
    if (v) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
    return s;
  };
  const game = '<div class="ml-actions"><button class="btn danger" data-action="cancel-play">Cancel match</button></div>';
  const withBtn = ui.withButton(t, game);
  assert.match(withBtn, /<div class="ml-actions"><button class="btn simrest-btn" data-action="simrest-open" data-focus-key="simrest.open">Rest simulieren<\/button><button class="btn danger"/);
  assert.equal(ui.withButton(t, "<div>no buttons</div>"), "<div>no buttons</div>");

  const panel = ui.panelHtml(t, { reading: false, error: null, busy: false, live: { us: 2, them: 1, secondsLeft: 151, overtime: false }, names: { mine: "<Vitality>", opp: "Karmine" } });
  assert.match(panel, /&lt;Vitality&gt;/);
  assert.match(panel, /noch 2:31/);
  assert.match(panel, /data-action="simrest-go" data-focus-key="simrest.go"/);
  assert.match(panel, /data-action="simrest-close" data-focus-key="simrest.close"/);
  assert.match(panel, /nicht rückgängig/);
  assert.doesNotMatch(panel, /ß/);
  assert.match(ui.panelHtml(t, { reading: true, error: null, live: null, busy: false, names: { mine: "", opp: "" } }), /simrest-close/);
  assert.match(ui.panelHtml(t, { reading: false, error: "x", live: null, busy: false, names: { mine: "", opp: "" } }), /simrest\.retry/);

  assert.match(ui.errorText(t, new Error("simrest:plugin-silent")), /Karriere-Plugin/);
  assert.match(ui.errorText(t, new Error("A match is in progress.")), /A match is in progress\./);
  assert.equal(ui.clock(65), "1:05");
  assert.match(ui.lastLineHtml(t, { gameNo: 1, from: { us: 1, them: 0, secondsLeft: 240, overtime: false }, final: [3, 1], ot: false }), /Spiel 1 simuliert: von 1–0 \(noch 4:00\) auf 3–1/);

  const S = { career: { pendingMatch: 7, fixtures: [{ id: 7, games: [] }] }, matchStatus: { phase: "inmatch" } };
  assert.equal(ui.liveFixture(S).id, 7);
  assert.equal(ui.liveFixture({ ...S, matchStatus: { phase: "starting" } }), null);
  assert.equal(ui.liveFixture({ ...S, career: { pendingMatch: 7, fixtures: [{ id: 7, spectating: true }] } }).id, 7, "a match that is watched too");
  assert.match(ui.withButton(t, game, true), /data-action="simrest-up"/);
  assert.doesNotMatch(withBtn, /simrest-up/);
});

test("sim-rest ui: open, read, confirm and back on the match screen (fake window)", async () => {
  const listeners = [];
  const prev = { document: global.document, raf: global.requestAnimationFrame };
  global.document = { addEventListener: (type, fn) => listeners.push({ type, fn }), querySelector: () => null };
  global.requestAnimationFrame = (fn) => fn();
  try {
    let hook = null;
    let back = null;
    let renders = 0;
    const invoked = [];
    let S = { career: { pendingMatch: 7, fixtures: [{ id: 7, homeId: 10, awayId: 20, games: [] }] }, matchStatus: { phase: "inmatch" } };
    const globals = { matchCancelling: false, matchExitIntent: null, sideOf: () => 10, mySideTeam: () => ({ name: "Vitality" }), teamById: () => ({ name: "Karmine" }), showToast: () => {} };
    const ctx = {
      t: (x, v) => {
        let s = typeof x === "object" ? x.de : String(x);
        if (v) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
        return s;
      },
      settings: { get: () => true },
      game: { snapshot: () => S, render: () => renders++, get: (n) => globals[n], set: (n, v) => { if (n === "S") S = v; } },
      hooks: { after: (id, fn) => { assert.equal(id, "hub:matchExitHtml"); hook = fn; } },
      ui: { onBack: (fn) => { back = fn; }, toast: () => {} },
      focus: { pointer: true },
      log: { error: () => {} },
      invoke: async (name) => {
        invoked.push(name);
        if (name === "peek") return { us: 2, them: 1, secondsLeft: 151, overtime: false };
        if (name === "finish") return { gameNo: 1, final: [4, 2], overtime: false, from: { us: 2, them: 1, secondsLeft: 151, overtime: false }, fixtureId: 7 };
        return null;
      },
    };
    ui(ctx);
    const game = '<div class="ml-actions"><button class="btn danger" data-action="cancel-play">Cancel match</button></div>';
    assert.match(hook(game), /simrest-open/);
    const click = async (action) => {
      const el = { dataset: { action }, disabled: false };
      const ev = { target: { closest: () => el }, preventDefault() {}, stopPropagation() {} };
      for (const l of listeners) if (l.type === "click") l.fn(ev);
      await new Promise((r) => setTimeout(r, 0));
    };
    await click("simrest-open");
    assert.match(hook(game), /simrest-go/);
    assert.match(hook(game), /2<span class="simrest-dash">–<\/span>1/);
    assert.equal(back("pad"), true, "○ closes the panel");
    assert.match(hook(game), /simrest-open/);
    assert.equal(back("pad"), false, "with the panel closed ○ is the game's own back");

    await click("simrest-open");
    await click("simrest-go");
    assert.deepEqual(invoked.filter((n) => n !== "last"), ["peek", "peek", "finish"]);
    const after = hook(game);
    assert.match(after, /Spiel 1 simuliert: von 2–1 \(noch 2:31\) auf 4–2/);
    assert.match(after, /simrest-open/);

    // not live any more: the game's buttons only
    S = { ...S, matchStatus: { phase: "starting" } };
    assert.doesNotMatch(hook(game), /simrest-open/);
    assert.ok(renders > 0);
  } finally {
    global.document = prev.document;
    global.requestAnimationFrame = prev.raf;
  }
});

// ---------------------------------------------------------------- from the pause menu inside Rocket League

/** the match as the plugin sends it: the user blue with one mate */
const fromMenu = (more = {}) => ({
  match: 7,
  score: [2, 1],
  overtime: false,
  seconds: 150,
  players: [
    { name: "ikwy", team: 0, me: true, bot: false, goals: 1, assists: 0, saves: 2, shots: 3, score: 320 },
    { name: "Zen", team: 0, me: false, bot: true, goals: 1, assists: 1, saves: 0, shots: 2, score: 260 },
    { name: "Atow.", team: 1, me: false, bot: true, goals: 1, assists: 0, saves: 1, shots: 1, score: 180 },
    { name: "vatira", team: 1, me: false, bot: true, goals: 0, assists: 1, saves: 0, shots: 1, score: 60 },
  ],
  ...more,
});
/** the game with the plugin's answers kept */
function withMenu() {
  const game = fakeGame();
  const s = start(game, { ok: false, why: "nothing may be read" });
  const answers = [];
  s.kernel.services.provide("bm-plugin", "test", { send: (cmd, body) => answers.push([cmd, body]) });
  const ask = async (ev) => {
    const n = answers.length;
    s.kernel.events.emit("bm:match-result", ev);
    for (let i = 0; i < 100 && answers.length === n; i++) await new Promise((r) => setTimeout(r, 5));
    return answers[n];
  };
  return { game, ...s, answers, ask };
}

test("set result: the score and everybody's numbers go the game's own way, the plugin gets its yes", async () => {
  const { game, kernel, reads, ask } = withMenu();
  const ev = fromMenu({ action: "set", score: [4, 3], overtime: true });
  ev.players[0].goals = 3;
  assert.deepEqual(await ask(ev), ["match-result", { match: 7, ok: true }]);
  assert.equal(reads.length, 0, "nothing is read from Rocket League: the menu has it all");
  assert.deepEqual([...game.main.sandbox.sent], ["rcon_refresh_allowed | rlcareer_disarm", 'rcon_refresh_allowed | unreal_command "disconnect"']);
  const file = game.main.sandbox.applied[0];
  assert.deepEqual([file.teamGoals, file.oppGoals, file.overtime, file.simulated], [4, 3, true, false]);
  assert.deepEqual([file.userGoals, file.userAssists, file.userSaves], [3, 0, 2]);
  const me = file.players.find((p) => p.me);
  assert.equal(me.shots, 3, "a goal is a shot too");
  assert.equal(me.score, 3 * 100 + 2 * 50 + 3 * 10, "the points of what was entered, not of what was played");
  kernel.stop();
});

test("set result: what does not fit together is put right or refused, and the match goes on", async () => {
  const { game, kernel, ask } = withMenu();
  assert.deepEqual(await ask(fromMenu({ action: "set", score: [2, 2] })), ["match-result", { match: 7, ok: false, why: "draw" }]);
  assert.deepEqual((await ask(fromMenu({ action: "set", match: 8 })))[1].why, "not-live", "the menu of another match ends nothing");
  const two = fromMenu({ action: "set" });
  two.players[1].bot = false;
  assert.equal((await ask(two))[1].why, "no-human", "a friend is in it: not ours alone to end");
  kernel.settings.set("sim-rest", "enabled", false);
  assert.equal((await ask(fromMenu({ action: "set" })))[1].why, "off");
  kernel.settings.set("sim-rest", "enabled", true);
  assert.equal(game.main.sandbox.sent.length + game.main.sandbox.applied.length, 0, "nothing was touched");
  const odd = logic.enteredResult(fromMenu({ score: [1, 0], players: fromMenu().players.map((p) => ({ ...p, goals: p.team ? 0 : 2, assists: 3 })) }));
  assert.deepEqual([odd.result.teamGoals, odd.result.oppGoals], [4, 0], "the score is at least what its players scored");
  assert.ok(odd.players.filter((p) => p.team === 0).reduce((n, p) => n + p.assists, 0) <= 4);
  assert.ok(odd.players.filter((p) => p.team === 1).every((p) => p.assists === 0));
  // only the score was changed (poggerinho): the goals nobody has go to the mates, the player's own numbers stay
  const line = (name, team, goals, extra) => ({ name, team, bot: true, goals, assists: 0, saves: 0, shots: goals, ...extra });
  const mine = { bot: false, assists: 1 };
  const bare = logic.enteredResult({ score: [5, 3], players: [line("me", 0, 1, mine), line("a", 0, 0), line("b", 0, 1), line("x", 1, 0), line("y", 1, 0)] });
  const goals = (r, team) => r.players.filter((p) => p.team === team).reduce((n, p) => n + p.goals, 0);
  assert.deepEqual([bare.result.teamGoals, bare.result.oppGoals, goals(bare, 0), goals(bare, 1)], [5, 3, 5, 3]);
  assert.deepEqual([bare.players[0].goals, bare.players[0].assists], [1, 1]);
  assert.ok(bare.players.every((p) => p.shots >= p.goals && p.score === p.goals * 100 + p.assists * 50 + p.saves * 50 + p.shots * 10));
  const alone = logic.enteredResult({ score: [4, 2], players: [line("me", 0, 1, mine), line("x", 1, 2)] });
  assert.deepEqual(alone.players.map((p) => p.goals), [4, 2], "in a 1v1 they are all the player's");
  kernel.stop();
});

test("sim the rest from the menu: from the score and the clock it was sent with, in a decided match not at all", async () => {
  const { game, kernel, ask } = withMenu();
  assert.deepEqual(await ask(fromMenu({ action: "sim" })), ["match-result", { match: 7, ok: true }]);
  // 2-1 with half of it left, rates 4 / 2: +2 / +1
  const file = game.main.sandbox.applied[0];
  assert.deepEqual([file.teamGoals, file.oppGoals, file.simulated], [4, 2, true]);
  assert.equal(file.players.find((p) => p.me).saves, 3, "what was played stays, the rest brings one more");
  game.main.run("state.pendingMatch = 7; state.lastResultSeq = 0");
  assert.equal((await ask(fromMenu({ action: "sim", overtime: true })))[1].why, "ot-decided");
  kernel.stop();
});

test("set result on the hub's match screen: the match with everybody's MMR, and only for the game it was read from", async () => {
  const game = fakeGame();
  // a ranked match: the MMR stands in it by player id, the user's mate carries a clan tag in Rocket League
  game.main.run(`state.players = [{ id: 1, name: "You", rating: 80 }, { id: 2, name: "Mate A", rating: 70 }];`);
  game.league.run(`fixtures[0].rlcRanked = { ghosts: [{ id: 2000001, name: "Opp A" }], meta: { 2: { mmr: 1712 }, 2000001: { mmr: 1690 } } };`);
  const read = packet();
  read.players[1].name = "[1712] [GG] Mate A";
  const { kernel } = start(game, read);
  const live = await kernel.invoke("sim-rest", "read");
  assert.deepEqual([live.match, live.game, live.myTeam, live.score], [7, 2, 1, [1, 2]]);
  const mmr = Object.fromEntries(live.players.map((p) => [p.name, p.mmr]));
  assert.deepEqual(mmr, { You: null, "[1712] [GG] Mate A": 1712, "Mate B": null, "Opp A": 1690, "Opp B": null, "Opp C": null }, "nothing made up for the others");
  const body = { match: live.match, game: live.game, score: [1, 3], overtime: false, players: live.players };
  await assert.rejects(kernel.invoke("sim-rest", "set", { ...body, game: 1 }), /simrest:not-live/, "the numbers of the game before");
  await assert.rejects(kernel.invoke("sim-rest", "set", { ...body, score: [2, 2], players: [] }), /simrest:/);
  assert.equal(game.main.sandbox.sent.length, 0, "the match goes on");
  const r = await kernel.invoke("sim-rest", "set", body);
  assert.deepEqual(r.final, [3, 1]);
  const file = game.main.sandbox.applied[0];
  assert.equal(file.simulated, false);
  assert.equal(file.players.filter((p) => p.team === 1).reduce((n, p) => n + p.goals, 0), 3, "the goal without a scorer went to a mate");
  assert.equal(file.userGoals, 1);
  kernel.stop();
});

test("a played game without a scoreboard: the career's own numbers for the others are put right as they are drawn", () => {
  const game = fakeGame();
  game.league.run(`function modelledGame(state) {
    var l = function (id, goals, saves, shots) { return { id: id, goals: goals, assists: 0, saves: saves, shots: shots, points: goals * 100 + saves * 50 + shots * 10 }; };
    return { ourLines: [l(1, 1, 7, 2)], theirLines: [l(4, 0, 0, 1), l(5, 0, 1, 0)], ourShots: 2, theirShots: 1, ourSaves: 7, theirSaves: 1 };
  }`);
  const { kernel } = start(game, packet());
  const state = { userPlayerId: 1, players: [1, 4, 5].map((id) => ({ id, season: { shots: 10, assists: 0 } })) };
  const g = game.league.run("modelledGame(__v)", state);
  assert.deepEqual([...g.theirLines].map((p) => p.shots), [4, 3]);
  assert.equal(g.theirShots, 7);
  assert.deepEqual(state.players.map((p) => p.season.shots), [10, 13, 13]);
  kernel.stop();
});

test("ranked: the rest goes by the lobby's win chance, and only a match of the player's own is offered", () => {
  const base = { ours: 2, theirs: 2, otShare: 0.5, assistRate: 0.5 };
  const strong = logic.ratesBy(base, 0.8);
  const weak = logic.ratesBy(base, 0.2);
  assert.ok(strong.ours > strong.theirs && strong.otShare > 0.5);
  assert.ok(Math.abs(strong.ours - weak.theirs) < 1e-9 && Math.abs(strong.ours + strong.theirs - 4) < 1e-9);
  assert.equal(logic.ratesBy(base, null), base);
  const { kernel } = withMenu();
  const s = kernel.services.get("sim-rest");
  assert.deepEqual(s.offers({}, { id: 7 }), { set: true, sim: true });
  assert.equal(s.offers({}, { id: 7, spectating: true }).set, false);
  assert.equal(s.offers({}, null).sim, false);
  kernel.stop();
});

test("set result in a ranked tournament: everybody's MMR stands in the match, not a guess from the ratings (slipz)", async () => {
  const game = fakeGame();
  game.main.run(`state.players = [{ id: 1, name: "You", rating: 80 }, { id: 2, name: "Mate A", rating: 70 }]; state.userPlayerId = 1;`);
  game.league.run(`fixtures[0].rlcTourney = { myMmr: 1433, ghosts: [{ id: 2800001, name: "Opp A", rating: 60 }], meta: { 2: { mmr: 1500 }, 2800001: { mmr: 1466 } } };`);
  const { kernel } = start(game, packet());
  const by = async () => Object.fromEntries((await kernel.invoke("sim-rest", "read")).players.map((p) => [p.name, p.mmr]));
  assert.deepEqual(await by(), { You: 1433, "Mate A": 1500, "Mate B": null, "Opp A": 1466, "Opp B": null, "Opp C": null });
  // a match that was started before this version has them as an object: read without them, never an error
  game.league.run(`fixtures[0].rlcTourney.ghosts = { 2800001: { id: 2800001, name: "Opp A" } };`);
  assert.equal((await by())["Opp A"], null);
  kernel.stop();
});
