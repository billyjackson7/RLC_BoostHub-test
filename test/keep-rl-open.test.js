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

const PLUGIN = path.join(__dirname, "..", "core", "plugins", "keep-rl-open");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// the hub comes back at once here (in the game it waits for the celebration and the scoreboard)
process.env.RLC_KEEP_HUB_DELAY_MS = "0";

/** a fake main.js scope: top-level names the plugin reaches, and a caller that uses them by name like the game */
function fakeGame() {
  const watchers = [];
  const watchMod = {
    watchGame(onUpdate, onError) {
      const handle = { closed: false, close() { handle.closed = true; } };
      watchers.push({ onUpdate, onError, handle });
      return handle;
    },
  };
  const boardsMod = {
    cleaned: [],
    cleanup(reason) {
      boardsMod.cleaned.push(reason);
      return { removed: 2, stuck: 0 };
    },
  };
  const sandbox = vm.createContext({
    require: (p) => (p === "./setup/drill-game-watch" ? watchMod : p === "./boards" ? boardsMod : null),
    boards: boardsMod,
  });
  vm.runInContext(
    `var state = { mode: "player", pendingMatch: null };
     var calls = [];
     var drills = null;
     async function closeGameAfterSeries() { calls.push("exit"); }
     function lowerCurtain() { calls.push("curtain"); }
     function hubBack() { calls.push("hub"); }
     function seriesOver() { boards.cleanup("series over"); return closeGameAfterSeries(); }
     function snapshot() { return {}; }`,
    sandbox
  );
  const run = (code, value) => {
    sandbox.__v = value;
    return vm.runInContext(code, sandbox);
  };
  return { sandbox, run, watchMod, watchers, boardsMod };
}

function start(game) {
  const base = tempDir("rlc-krl-");
  const builtin = path.join(base, "builtin");
  fs.cpSync(PLUGIN, path.join(builtin, "keep-rl-open"), { recursive: true });
  // what it takes from BoostHub around it
  fs.mkdirSync(path.join(builtin, "..", "boot"), { recursive: true });
  fs.copyFileSync(path.join(PLUGIN, "..", "..", "boot", "first-setup.js"), path.join(builtin, "..", "boot", "first-setup.js"));
  const logger = new Logger({ console: false });
  const kernel = new Kernel({
    coreVersion: "0.1.0",
    gameVersion: "0.2.0-beta.38",
    dataDir: path.join(base, "data"),
    logger,
    pluginDirs: [{ path: builtin, source: "builtin" }],
  });
  new GameAdapter({ kernel, scopes: { main: game.run }, engine: {}, logger: logger.child("game") }).attach();
  kernel.start();
  return kernel;
}

test("keep-rl-open: starts and declares its settings", () => {
  const game = fakeGame();
  const kernel = start(game);
  assert.equal(kernel.plugins.get("keep-rl-open").status, "active");
  assert.equal(kernel.settings.get("keep-rl-open", "enabled"), true);
  assert.equal(kernel.settings.get("keep-rl-open", "afterSeries"), true);
  assert.equal(kernel.settings.get("keep-rl-open", "afterTraining"), true);
  kernel.stop();
});

test("keep-rl-open: after a series the game stays open, the curtain still goes down", async () => {
  const game = fakeGame();
  const kernel = start(game);
  await game.run("seriesOver()");
  assert.deepEqual([...game.sandbox.calls], ["curtain", "hub"]);

  // while a series is still going nothing happens (the game's own guard)
  game.run("calls.length = 0; state.pendingMatch = 12");
  await game.run("seriesOver()");
  assert.deepEqual([...game.sandbox.calls], []);

  // switched off: the game's own close runs
  game.run("calls.length = 0; state.pendingMatch = null");
  kernel.settings.set("keep-rl-open", "afterSeries", false);
  await game.run("seriesOver()");
  assert.deepEqual([...game.sandbox.calls], ["exit", "hub"], "Rocket League is closed first, then the hub is there");

  game.run("calls.length = 0");
  kernel.settings.set("keep-rl-open", "afterSeries", true);
  kernel.settings.set("keep-rl-open", "enabled", false);
  await game.run("seriesOver()");
  assert.deepEqual([...game.sandbox.calls], ["exit"]);
  kernel.stop();
});

test("keep-rl-open: event posters stay up after a series, other cleanups still run, kept ones go on quit", async () => {
  const game = fakeGame();
  const kernel = start(game);
  await game.run("seriesOver()");
  assert.deepEqual(game.boardsMod.cleaned, [], "the series-over cleanup is skipped");
  game.run("boards.cleanup('game closed')");
  assert.deepEqual(game.boardsMod.cleaned, ["game closed"]);

  // kept again, then the hub quits: the plugin takes them down
  game.boardsMod.cleaned.length = 0;
  await game.run("seriesOver()");
  kernel.stop();
  assert.equal(game.boardsMod.cleaned.length, 1);
  assert.match(game.boardsMod.cleaned[0], /hub closing/);

  // switched off: the game's own series-over cleanup runs
  const g2 = fakeGame();
  const k2 = start(g2);
  k2.settings.set("keep-rl-open", "afterSeries", false);
  await g2.run("seriesOver()");
  assert.deepEqual(g2.boardsMod.cleaned, ["series over"]);
  k2.stop();
});

test("keep-rl-open: the hub is not pulled forward once a new match is pending", async () => {
  const game = fakeGame();
  const kernel = start(game);
  kernel.settings.set("keep-rl-open", "hubToFront", false);
  await game.run("seriesOver()");
  assert.deepEqual([...game.sandbox.calls], ["curtain"]);
  kernel.settings.set("keep-rl-open", "hubToFront", true);
  game.run("calls.length = 0");
  await game.run("seriesOver()");
  game.run("state.pendingMatch = 7");
  await wait(1600);
  assert.deepEqual([...game.sandbox.calls], ["curtain", "hub"], "the later tries see the pending match");
  kernel.stop();
});

test("keep-rl-open: when the plugin stops, the game's close comes back", async () => {
  const game = fakeGame();
  const kernel = start(game);
  kernel.stop();
  await game.run("seriesOver()");
  assert.deepEqual([...game.sandbox.calls], ["exit"]);
});

test("keep-rl-open: a drill heading back is told the game is gone, before it closes Rocket League", async () => {
  const game = fakeGame();
  const original = game.watchMod.watchGame;
  const kernel = start(game);
  assert.notEqual(game.watchMod.watchGame, original, "the watcher is wrapped");

  let phase = "ready";
  game.sandbox.drills = { status: () => ({ phase }) };
  const seen = [];
  // what drills.js does when a drill starts
  const handle = game.watchMod.watchGame((info) => seen.push(info), () => {});
  const inner = game.watchers[0];
  inner.onUpdate({ running: true, bounds: { x: 0, y: 0, width: 10, height: 10 } });
  await wait(250);
  assert.equal(seen.length, 1, "nothing is said while the drill runs");

  phase = "closing";
  await wait(250);
  assert.equal(seen.length, 2);
  assert.deepEqual(seen[1], { running: false, bounds: null });
  inner.onUpdate({ running: true, bounds: null });
  assert.equal(seen.length, 2, "later window reports no longer reach the finished drill");

  handle.close();
  assert.equal(inner.handle.closed, true);
  kernel.stop();
  assert.equal(game.watchMod.watchGame, original, "the game's watcher is back after the plugin stops");
});

test("keep-rl-open: after training switched off, the drill closes the game as usual", async () => {
  const game = fakeGame();
  const kernel = start(game);
  kernel.settings.set("keep-rl-open", "afterTraining", false);
  game.sandbox.drills = { status: () => ({ phase: "closing" }) };
  const seen = [];
  const handle = game.watchMod.watchGame((info) => seen.push(info), () => {});
  await wait(250);
  assert.equal(seen.length, 0);
  handle.close();
  kernel.stop();
});

test("keep-rl-open: missing game parts are logged, not thrown", () => {
  const sandbox = vm.createContext({});
  vm.runInContext(`var state = null;`, sandbox);
  const run = (code, value) => {
    sandbox.__v = value;
    return vm.runInContext(code, sandbox);
  };
  const kernel = start({ run });
  assert.equal(kernel.plugins.get("keep-rl-open").status, "active");
  kernel.stop();
});

test("keep-rl-open: wrapWatchGame on its own", async () => {
  const { wrapWatchGame } = require(path.join(PLUGIN, "main.js"));
  let closing = false;
  let kept = 0;
  const inner = [];
  const w = wrapWatchGame((cb) => {
    inner.push(cb);
    return { close() {} };
  }, { keep: () => true, isClosing: () => closing, onKept: () => kept++, pollMs: 10 });
  const seen = [];
  const h = w((i) => seen.push(i));
  closing = true;
  await wait(60);
  assert.equal(kept, 1);
  assert.deepEqual(seen, [{ running: false, bounds: null }]);
  h.close();
  // a watcher without a callback is passed through untouched
  const plain = w(null);
  assert.equal(typeof plain.close, "function");
  assert.equal(inner[inner.length - 1], null);
});

test("keep-rl-open: a game minimised while a drill loads is brought back, before the drill gives up", async () => {
  const { wrapWatchGame } = require(path.join(PLUGIN, "main.js"));
  let loading = true;
  let asked = 0;
  /** @type {any} */
  let say = null;
  const w = wrapWatchGame((cb) => ((say = cb), { close() {} }), { keep: () => true, isClosing: () => false, isLoading: () => loading, onHidden: () => asked++, pollMs: 5, hiddenMs: 30, againMs: 40 });
  const seen = [];
  const h = w((i) => seen.push(i));
  const bounds = { x: 0, y: 0, width: 1920, height: 1080 };
  say({ running: true, bounds });
  await wait(80);
  assert.equal(asked, 0, "it can be seen");
  say({ running: false, bounds: null });
  await wait(80);
  assert.equal(asked, 0, "not open yet");
  say({ running: true, bounds: null });
  await wait(15);
  say({ running: true, bounds });
  await wait(60);
  assert.equal(asked, 0, "gone for a moment only");
  loading = false;
  say({ running: true, bounds: null });
  await wait(80);
  assert.equal(asked, 0, "the drill is on: whoever minimises the game now means it");
  loading = true;
  await wait(60);
  assert.ok(asked >= 1);
  say({ running: true, bounds });
  const n = asked;
  await wait(80);
  assert.equal(asked, n, "back again");
  say({ running: true, bounds: null });
  await wait(600);
  assert.equal(asked, 6, "not for ever, when it does not help");
  assert.equal(seen.length, 7, "the drill hears every word of its watcher");
  h.close();
});

test("keep-rl-open: opening Rocket League with the hub keeps the match status bar empty", () => {
  const { openOptions } = require(path.join(PLUGIN, "main.js"));
  const logged = [];
  const epic = openOptions("epic", (m) => logged.push(m));
  assert.equal(epic.steam, false);
  assert.equal(epic.plugin, true);
  assert.equal(typeof epic.say, "function");
  epic.say("waiting", "Rocket League is open. Waiting for BakkesMod and the career plugin...", "bakkesmod");
  epic.say("launching", undefined);
  assert.deepEqual(logged, ["Rocket League is open. Waiting for BakkesMod and the career plugin...", ""]);
  assert.equal(openOptions("steam", () => {}).steam, true);
});

test("keep-rl-open: the header's Rocket League state", () => {
  const { rlView } = require(path.join(PLUGIN, "main.js"));
  assert.deepEqual(rlView({}), { state: "closed" });
  assert.deepEqual(rlView({ opening: "launching" }), { state: "starting", step: "launching" });
  assert.deepEqual(rlView({ opening: "waiting", running: true, hasPlugin: true }), { state: "starting", step: "waiting" });
  // open, our plugin not answering yet: waiting for BakkesMod; with a match being started it is still starting
  assert.deepEqual(rlView({ running: true, hasPlugin: true }), { state: "waiting", step: "waiting" });
  assert.deepEqual(rlView({ running: true, hasPlugin: true, pending: true }), { state: "starting", step: "waiting" });
  // the plugin switched off: open is all there is to know
  assert.deepEqual(rlView({ running: true, hasPlugin: false }), { state: "open" });
  // the plugin's heartbeat wins over everything (also over a stale "opening")
  assert.deepEqual(rlView({ opening: "waiting", plugin: { alive: true, where: "menu" }, hasPlugin: true }), { state: "ready", where: "menu" });
  assert.deepEqual(rlView({ plugin: { alive: true, where: "freeplay" }, hasPlugin: true }), { state: "ready", where: "freeplay" });
  assert.deepEqual(rlView({ plugin: { alive: true, where: "unknown" }, hasPlugin: true }), { state: "ready", where: "menu" });
  assert.deepEqual(rlView({ plugin: { alive: true, where: "offline-match" }, hasPlugin: true }), { state: "match", where: "offline-match" });
  assert.deepEqual(rlView({ plugin: { alive: true, where: "online" }, hasPlugin: true }), { state: "match", where: "online" });
  // a stale heartbeat is no answer
  assert.deepEqual(rlView({ plugin: { alive: false, where: "menu" }, hasPlugin: true, running: false }), { state: "closed" });
  assert.deepEqual(rlView({ pending: true }), { state: "starting", step: "launching" });
});

test("keep-rl-open: the process check never blocks and can be forced in tests", async () => {
  const { rlRunningAsync } = require(path.join(PLUGIN, "main.js"));
  const was = process.env.RLC_KEEP_RL_RUNNING;
  try {
    process.env.RLC_KEEP_RL_RUNNING = "1";
    assert.equal(await rlRunningAsync(), true);
    process.env.RLC_KEEP_RL_RUNNING = "0";
    assert.equal(await rlRunningAsync(), false);
  } finally {
    if (was === undefined) delete process.env.RLC_KEEP_RL_RUNNING;
    else process.env.RLC_KEEP_RL_RUNNING = was;
  }
});

test("keep-rl-open: isMatchLoadedStatus picks the hub's match-loaded status only", () => {
  const { isMatchLoadedStatus } = require(path.join(PLUGIN, "main.js"));
  assert.equal(isMatchLoadedStatus(["waiting", "Match loaded! Connecting result tracking (BakkesMod)...", "tracking"]), true);
  assert.equal(isMatchLoadedStatus(["starting", "Restarting the match so it counts from kickoff...", "tracking"]), true);
  assert.equal(isMatchLoadedStatus(["waiting", "Waiting for Rocket League + BakkesMod", "connect"]), false);
  assert.equal(isMatchLoadedStatus(["launching", "Starting the bots", "bots"]), false);
  assert.equal(isMatchLoadedStatus(["error", "x", "tracking"]), false);
  assert.equal(isMatchLoadedStatus([]), false);
  assert.equal(isMatchLoadedStatus(null), false);
});

test("keep-rl-open: a player who is in the game already is left there, whichever of its windows is in front", () => {
  const cp = require("child_process");
  const mod = require("../core/plugins/keep-rl-open/main.js");
  const [real, os] = [cp.execFile, Object.getOwnPropertyDescriptor(process, "platform")];
  let script = "";
  cp.execFile = (exe, args) => void (script = args[args.length - 1]);
  Object.defineProperty(process, "platform", { ...os, value: "win32" });
  try {
    mod.focusRocketLeague(() => {});
  } finally {
    cp.execFile = real;
    Object.defineProperty(process, "platform", os);
  }
  const at = (x) => script.indexOf(x);
  const asks = at("if ($front -eq $mine) { Say 'ok' 0; exit }");
  assert.ok(script.includes("GetWindowThreadProcessId(System.IntPtr h, out uint p)"));
  const presses = at("[RlcCore.Win]::keybd_event(");
  assert.ok(asks > 0 && asks < presses && asks < at("[RlcCore.Win]::SetForegroundWindow("), "asked before anything is moved");
  // Tab, Alt or the Windows key held: not even a minimised window is brought back
  const held = at("if (Held @(0x09, 0x12, 0x5B, 0x5C))");
  assert.ok(held > asks && held < at("ShowWindowAsync($h, 9)") && held < presses);
  // and no Alt together with Enter, Escape, Space or F4
  const alt = at("if (Held @(0x09, 0x12, 0x0D, 0x1B, 0x20, 0x73, 0x5B, 0x5C))");
  assert.ok(alt > held && alt < presses);
});

test("keep-rl-open: a freshly started game comes to the front once the match is loaded", async () => {
  const game = fakeGame();
  vm.runInContext(
    `var statuses = [];
     function sendStatus(phase, msg, step) { statuses.push(step); return "sent"; }`,
    game.sandbox
  );
  const kernel = start(game);
  const mod = require(path.join(kernel.plugins.get("keep-rl-open").dir, "main.js"));
  const real = mod.focusRocketLeague;
  let focused = 0;
  mod.focusRocketLeague = (done) => {
    focused++;
    done("ok");
  };
  try {
    // no match pending: nothing moves, the status still goes out untouched
    assert.equal(game.run(`sendStatus("waiting", "Match loaded!", "tracking")`), "sent");
    assert.equal(focused, 0);

    game.run("state.pendingMatch = 5");
    // earlier steps of the launch do not move the focus
    game.run(`sendStatus("waiting", "Waiting for Rocket League", "connect")`);
    assert.equal(focused, 0);
    assert.equal(game.run(`sendStatus("waiting", "Match loaded!", "tracking")`), "sent");
    assert.equal(focused, 1, "at once");
    await wait(1700);
    assert.equal(focused, 1, "it worked: the player is not touched again");
    assert.deepEqual([...game.sandbox.statuses], ["tracking", "connect", "tracking"]);

    // nothing more happens in the countdown, though the match is still on
    await wait(2500);
    assert.equal(focused, 1);

    // the match was cancelled meanwhile: the later try leaves the focus alone
    game.run(`sendStatus("waiting", "Match loaded!", "tracking")`);
    assert.equal(focused, 2);
    game.run("state.pendingMatch = null");
    await wait(1700);
    assert.equal(focused, 2);

    // switched off
    game.run("state.pendingMatch = 6");
    kernel.settings.set("keep-rl-open", "gameToFront", false);
    game.run(`sendStatus("waiting", "Match loaded!", "tracking")`);
    assert.equal(focused, 2);
  } finally {
    mod.focusRocketLeague = real;
    kernel.stop();
  }
});

test("keep-rl-open: after a series the hub's own window gets the foreground too", async (t) => {
  const game = fakeGame();
  // the hub's window: a handle like Electron's getNativeWindowHandle (8 bytes on 64-bit Windows)
  const handle = Buffer.alloc(8);
  handle.writeBigUInt64LE(0x2a0b14n);
  vm.runInContext(`var win = { isDestroyed() { return false; }, getNativeWindowHandle() { return __h; } };`, Object.assign(game.sandbox, { __h: handle }));
  const kernel = start(game);
  const mod = require(path.join(kernel.plugins.get("keep-rl-open").dir, "main.js"));
  const real = mod.focusWindow;
  const asked = [];
  mod.focusWindow = (h, done) => {
    asked.push(h);
    done("ok");
  };
  try {
    await game.run("seriesOver()");
    assert.deepEqual([...game.sandbox.calls], ["curtain"], "not the game's own way: it knows no held key");
    assert.deepEqual(asked, [String(0x2a0b14)], "the foreground for that window");
    // the next series: the first try works, so it is one: whoever goes back into the game stays there (jalon)
    asked.length = 0;
    t.mock.timers.enable({ apis: ["setTimeout"] });
    await game.run("seriesOver()");
    t.mock.timers.tick(30000);
    assert.equal(asked.length, 1);
  } finally {
    mod.focusWindow = real;
    kernel.stop();
  }
  // a handle that is not a number is never put into the script
  const res = await new Promise((r) => real("1; Remove-Item x", r));
  assert.equal(res, "none");
});

test("keep-rl-open: a new series in another arena or of another event: the poster files stay, no restart", () => {
  const game = fakeGame();
  const mods = tempDir("rlc-krl-mods-");
  const b = game.boardsMod;
  const prepared = [];
  b.AD_SUPPRESS = ["unreal_command ads off"];
  b.cfg = () => ({ modsDir: mods });
  b.posterSlugFor = (state, fx) => fx.slug || null;
  b.prepareForMatch = (o) => {
    prepared.push(o.fx.id);
    return { slug: "theirs", changed: true, stuck: false, rcon: ["x"] };
  };
  // what the last start put up: the open-boston posters in two arenas
  fs.writeFileSync(path.join(mods, "EuroStadium_Night_P.upk"), "x");
  fs.writeFileSync(path.join(mods, "CS_P.upk"), "x");
  fs.writeFileSync(path.join(mods, "MANIFEST.json"), JSON.stringify({ slug: "open-boston", files: [] }));
  const kernel = start(game);
  const prep = (fx, upks) => game.run("boards.prepareForMatch(__v)", { state: {}, fx, upks });
  try {
    process.env.RLC_KEEP_RL_RUNNING = "1";
    // same event, an arena that is up: the poster shows, nothing changes
    let r = prep({ id: 1, slug: "open-boston" }, ["CS_P"]);
    assert.deepEqual(JSON.parse(JSON.stringify(r)), { slug: "open-boston", changed: false, stuck: false, rcon: ["unreal_command ads off"] });
    // another arena of the same event: stock boards there, no restart
    r = prep({ id: 2, slug: "open-boston" }, ["Park_P"]);
    assert.equal(r.changed, false);
    assert.equal(r.slug, null);
    assert.deepEqual([...r.rcon], []);
    // another event: the old files stay, no restart
    r = prep({ id: 3, slug: "major-paris" }, ["CS_P"]);
    assert.equal(r.changed, false);
    // no poster at all (a league match): nothing taken down while the game runs
    r = prep({ id: 4 }, []);
    assert.equal(r.changed, false);
    assert.deepEqual(prepared, [], "the game's own preparation did not run");
    assert.equal(fs.readdirSync(mods).length, 3, "no file touched");

    // Rocket League closed: the game's own (it puts the right posters up before the start)
    process.env.RLC_KEEP_RL_RUNNING = "0";
    assert.equal(prep({ id: 5, slug: "major-paris" }, ["CS_P"]).changed, true);
    assert.deepEqual(prepared, [5]);
    // asked for: the game restarts for the posters as before
    process.env.RLC_KEEP_RL_RUNNING = "1";
    kernel.settings.set("keep-rl-open", "posterRestart", true);
    assert.equal(prep({ id: 6, slug: "major-paris" }, ["CS_P"]).changed, true);
    assert.deepEqual(prepared, [5, 6]);
    // not wanted at all: none go in, and nothing asks for a restart
    kernel.settings.set("keep-rl-open", "eventPosters", false);
    assert.deepEqual(JSON.parse(JSON.stringify(prep({ id: 7, slug: "major-paris" }, ["CS_P"]))), { slug: null, changed: false, stuck: false, rcon: [] });
    assert.deepEqual(prepared, [5, 6]);
    kernel.settings.set("keep-rl-open", "eventPosters", true);
  } finally {
    delete process.env.RLC_KEEP_RL_RUNNING;
    kernel.stop();
  }
  assert.equal(typeof b.prepareForMatch, "function");
  assert.equal(b.prepareForMatch.__keepRlOpen, undefined, "unwrapped on stop");
});

test("keep-rl-open: a match of another team size after a series restarts the open game first (1s/2s ranked after a 3v3)", async () => {
  // the close itself never runs in a test (closeRocketLeague only counts under the test runner): the status line
  // the hub shows before it is what this test sees
  const game = fakeGame();
  game.run(`async function playMatchRlbot(fid, f) { calls.push("play " + f.teamSize + "v" + f.teamSize); }
            function sendStatus(phase, msg, step) { if (step === "arena") calls.push("restart"); }
            function startMatch(fid, f) { return playMatchRlbot(fid, f); }`);
  assert.ok(process.env.NODE_TEST_CONTEXT, "this test only runs under the node test runner");
  const kernel = start(game);
  process.env.RLC_KEEP_RL_RUNNING = "1";
  try {
    await game.run(`startMatch(1, { teamSize: 3 })`);
    await game.run(`startMatch(2, { teamSize: 3 })`);
    await game.run(`startMatch(3, { teamSize: 2 })`);
    await game.run(`startMatch(4, { teamSize: 1 })`);
    assert.deepEqual([...game.sandbox.calls], ["play 3v3", "play 3v3", "restart", "play 2v2", "restart", "play 1v1"], "the same size: straight on; another size: a fresh start");
    // Rocket League not open: nothing to restart
    game.run("calls.length = 0");
    process.env.RLC_KEEP_RL_RUNNING = "0";
    await game.run(`startMatch(5, { teamSize: 3 })`);
    assert.deepEqual([...game.sandbox.calls], ["play 3v3"]);
  } finally {
    delete process.env.RLC_KEEP_RL_RUNNING;
    kernel.stop();
  }
});

test("keep-rl-open: bots that Windows did not let start (0xC0000142) get one more start, nothing else does", async () => {
  const game = fakeGame();
  const log = path.join(tempDir("rlc-again-"), "rlbot-last-run.log");
  game.sandbox.fs = fs;
  game.sandbox.LOG = log;
  // like the hub's: "append" adds to the log, without it the start empties it
  game.run(`var plan = [];
            function rlbotLogPath() { return LOG; }
            function sendStatus(phase, msg, step) { calls.push("status " + step); }
            function shutDownMatchProcesses() { calls.push("server ended"); }
            async function launchBotMatch(file, append, epic, onLaunch, timeout) {
              const p = plan.shift();
              calls.push("launch " + append + " " + timeout);
              fs[append ? "appendFileSync" : "writeFileSync"](LOG, p.log || "");
              if (p.after) p.after();
              return p.ok ? { ok: true, error: null } : { ok: false, error: "A community bot crashed while starting." };
            }
            function play(append) { return launchBotMatch("match.json", append, null, null, 60000); }`);
  const line = (name, code) => `\x1b[38;20m02:20:46\x1b[0m \x1b[94;20m INFO\x1b[0m\x1b[32;20m RLBotServer\x1b[0m\x1b[38;20m      LaunchManager:\x1b[0m \x1b[94;20mBot ${name} exited with error code ${code}\x1b[0m\r\n`;
  const five = ["zen", "Vatira", "Atow.", "ExoTiiK", "dralii"].map((n) => line(n, -1073741502)).join("");
  const kernel = start(game);
  const run = async (append, ...plan) => {
    game.run("calls.length = 0; state.pendingMatch = 7");
    game.run("plan = __v", plan);
    const r = await game.run(`play(${append})`);
    return { ok: r.ok, calls: [...game.sandbox.calls] };
  };
  try {
    assert.deepEqual(await run(true, { log: five }, { ok: true }), { ok: true, calls: ["launch true 60000", "status bots", "server ended", "launch true 120000"] }, "a series' next game");
    assert.deepEqual(await run(false, { log: five }, { ok: true }), { ok: true, calls: ["launch false 60000", "status bots", "server ended", "launch true 120000"] }, "a first game: the log keeps what happened");
    assert.match(fs.readFileSync(log, "utf8"), /-1073741502/);
    const twice = await run(false, { log: five }, { log: five }, { ok: true });
    assert.equal(twice.ok, false);
    assert.equal(twice.calls.filter((c) => c.startsWith("launch")).length, 2, "once more, not again and again");
    // the lines of the game before are still in the log: not this start's
    fs.writeFileSync(log, five);
    assert.deepEqual(await run(true, { log: line("zen", 1) }), { ok: false, calls: ["launch true 60000"] }, "another error stays the game's own");
    assert.deepEqual(await run(false, { ok: true, log: five }), { ok: true, calls: ["launch false 60000"] }, "a start that worked is left alone");
    assert.deepEqual(await run(false, { log: five, after: () => game.run("state.pendingMatch = null") }), { ok: false, calls: ["launch false 60000"] }, "called off meanwhile");
  } finally {
    kernel.stop();
  }
  const { notStarted } = require("../core/plugins/keep-rl-open/again");
  assert.deepEqual(notStarted("LaunchManager: Bot El Bot exited with error code 3221225794\nLaunchManager: Bot B exited with error code -1073741819"), ["El Bot"]);
});

test("keep-rl-open: a match with Rocket League's own bots opens the game through Epic first (signed in: your row on the scoreboard)", async () => {
  const game = fakeGame();
  game.run(`var bots = false; var platform = "epic";
            var machine = { rl: { platform: "epic", exe: "RocketLeague.exe" } };
            function rlbotAvailable() { return bots; }
            async function openGameInMenu(current, o) { calls.push("open " + (o.steam ? "steam" : "epic") + " " + current()); return { rconReady: true }; }
            async function prepareCareerLaunch(current) { calls.push("prepare"); return true; }
            async function basicMatch() { if (!await prepareCareerLaunch(() => true)) return; calls.push("start"); }`);
  const kernel = start(game);
  process.env.RLC_KEEP_RL_RUNNING = "0";
  try {
    game.run("state.pendingMatch = 7");
    await game.run(`basicMatch()`);
    assert.deepEqual([...game.sandbox.calls], ["prepare", "open epic true", "start"], "closed, basic bots, Epic: opened signed in before the start");
    // community bots, Steam, an open game, no match waiting, or switched off: the game's own way
    const only = async (setup, why) => {
      game.run("calls.length = 0");
      game.run(setup);
      await game.run(`basicMatch()`);
      assert.deepEqual([...game.sandbox.calls], ["prepare", "start"], why);
      game.run(`bots = false; machine.rl.platform = "epic"`);
    };
    await only(`bots = true`, "community bots: RLBot opens it through Epic itself");
    await only(`machine.rl.platform = "steam"`, "Steam signs in on its own");
    process.env.RLC_KEEP_RL_RUNNING = "1";
    await only(``, "an open game is used as it is");
    process.env.RLC_KEEP_RL_RUNNING = "0";
    game.run("state.pendingMatch = null");
    await only(``, "no match waiting");
    game.run("state.pendingMatch = 7");
    kernel.settings.set("keep-rl-open", "signedIn", false);
    await only(``, "switched off");
  } finally {
    delete process.env.RLC_KEEP_RL_RUNNING;
    kernel.stop();
  }
});

test("keep-rl-open: Epic's sign-in code used up by the first start: opened once more, signed in", async () => {
  const game = fakeGame();
  game.run(`async function openGameInMenu(current, o) { calls.push("open"); return { rconReady: true }; }
            async function anyWay(o, current) { return openGameInMenu(current || (() => true), o); }`);
  const before = new Set(Object.keys(require.cache));
  const kernel = start(game);
  // the plugin runs from a copy: its own module
  const file = Object.keys(require.cache).find((f) => !before.has(f) && /keep-rl-open[\\/]main\.js$/.test(f));
  const M = require(file);
  const real = M.signIn;
  const closes = () => M.closeCount || 0;
  let answers = [];
  M.signIn = async () => answers.shift() ?? null;
  const go = async (list, o, current) => {
    answers = list;
    game.run("calls.length = 0");
    const n = closes();
    const r = await game.sandbox.anyWay(o, current);
    return { opens: game.sandbox.calls.length, closes: closes() - n, ready: !!(r && r.rconReady) };
  };
  try {
    assert.deepEqual(await go(["ok"], {}), { opens: 1, closes: 0, ready: true }, "signed in: nothing more");
    assert.deepEqual(await go(["code used", "ok"], {}), { opens: 2, closes: 1, ready: true }, "once more with a new code");
    assert.deepEqual(await go(["code used", "code used", "ok"], {}), { opens: 2, closes: 1, ready: true }, "never a third time");
    assert.deepEqual(await go(["failed"], {}), { opens: 1, closes: 0, ready: true }, "no internet: opening again would not help");
    assert.deepEqual(await go([null], {}), { opens: 1, closes: 0, ready: true }, "unknown: used as it is");
    assert.deepEqual(await go(["code used"], { steam: true }), { opens: 1, closes: 0, ready: true }, "Steam signs in on its own");
    assert.deepEqual(await go(["code used"], {}, () => false), { opens: 1, closes: 0, ready: true }, "cancelled: left alone");
  } finally {
    M.signIn = real;
    kernel.stop();
  }
});

test("keep-rl-open: the sign-in read from Rocket League's log", async () => {
  const { signIn, signInOf } = require(path.join(PLUGIN, "main.js"));
  const line = (r) => `[0012.06] AuthEpicCritical: Eos login result '${r}' for player '0'\n`;
  assert.equal(signInOf("[0009.68] AuthEpicCritical: Sending Eos login request"), null);
  assert.equal(signInOf(line("EOS_Success")), "ok");
  assert.equal(signInOf(line("EOS_Auth_ExchangeCodeNotFound")), "code used");
  assert.equal(signInOf(line("EOS_InvalidParameters")), "failed");
  const dir = tempDir("rlc-signin-");
  const file = path.join(dir, "Launch.log");
  try {
    assert.equal(await signIn(Date.now(), () => true, { file, waitMs: 0 }), null, "no log");
    fs.writeFileSync(file, line("EOS_Success"));
    assert.equal(await signIn(Date.now() + 60000, () => true, { file, waitMs: 0 }), null, "an older start's log does not count");
    fs.writeFileSync(file, "Log: Log file open\n");
    setTimeout(() => fs.appendFileSync(file, line("EOS_Auth_ExchangeCodeNotFound")), 60);
    assert.equal(await signIn(Date.now() - 60000, () => true, { file, waitMs: 5000, everyMs: 20 }), "code used", "written a moment later");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("keep-rl-open: Epic does not open the game: a second try, before it starts on the guest profile", async () => {
  const game = fakeGame();
  game.run(`var good = [];
            async function openGameInMenu(current, o) { calls.push("open"); return good.shift() ? { rconReady: true } : null; }
            async function anyWay(list, o, current) { good = list; return openGameInMenu(current || (() => true), o); }`);
  const before = new Set(Object.keys(require.cache));
  const kernel = start(game);
  const M = require(Object.keys(require.cache).find((f) => !before.has(f) && /keep-rl-open[\\/]main\.js$/.test(f)));
  const real = M.steamSignedIn;
  const go = async (list, o, current) => {
    game.run("calls.length = 0");
    const r = await game.sandbox.anyWay(list, o, current);
    return { opens: game.sandbox.calls.length, ready: !!r };
  };
  process.env.RLC_KEEP_RL_RUNNING = "0";
  try {
    assert.deepEqual(await go([true], {}), { opens: 1, ready: true });
    assert.deepEqual(await go([false, true], {}), { opens: 2, ready: true }, "the second one opens it");
    process.env.RLC_KEEP_RL_RUNNING = "1";
    assert.deepEqual(await go([false, true], {}), { opens: 1, ready: false }, "one is open: neither closed nor opened again");
    assert.equal(M.closeCount || 0, 0, "nothing was closed");
    process.env.RLC_KEEP_RL_RUNNING = "0";
    assert.deepEqual(await go([false, false, true], {}), { opens: 2, ready: false }, "never a third time");
    assert.deepEqual(await go([false, true], {}, () => false), { opens: 1, ready: false }, "cancelled: left alone");
    // Steam: signed in first, then the game
    const asked = [];
    M.steamSignedIn = async () => (asked.push([...game.sandbox.calls]), true);
    assert.deepEqual(await go([true], { steam: true }), { opens: 1, ready: true });
    assert.deepEqual(asked, [[]], "asked before the game opens");
    assert.deepEqual(await go([false, true], { steam: true }), { opens: 1, ready: false }, "Steam: one try as before");
  } finally {
    delete process.env.RLC_KEEP_RL_RUNNING;
    M.steamSignedIn = real;
    kernel.stop();
  }
});

test("keep-rl-open: a match does not take over a Rocket League on the guest profile", async () => {
  const game = fakeGame();
  game.run(`var machine = { rl: { platform: "epic", exe: "RocketLeague.exe" } };
            async function openGameInMenu(current, o) { calls.push("open"); return { rconReady: true }; }
            async function prepareCareerLaunch(current) { return true; }
            async function basicMatch() { if (!await prepareCareerLaunch(() => true)) return; calls.push("start"); }`);
  const before = new Set(Object.keys(require.cache));
  const kernel = start(game);
  const M = require(Object.keys(require.cache).find((f) => !before.has(f) && /keep-rl-open[\\/]main\.js$/.test(f)));
  const real = M.guestGame;
  const go = async (is) => {
    M.guestGame = async () => is;
    game.run("calls.length = 0");
    const n = M.closeCount || 0;
    await game.run("basicMatch()");
    return { calls: [...game.sandbox.calls], closes: (M.closeCount || 0) - n };
  };
  process.env.RLC_KEEP_RL_RUNNING = "1";
  try {
    game.run("state.pendingMatch = 7");
    assert.deepEqual(await go(false), { calls: ["start"], closes: 0 }, "the player's own profile: used as it is");
    assert.deepEqual(await go(null), { calls: ["start"], closes: 0 }, "unknown: used as it is");
    assert.deepEqual(await go(true), { calls: ["open", "start"], closes: 1 }, "a guest: opened again, signed in");
    assert.deepEqual(await go(true), { calls: ["start"], closes: 0 }, "once in a hub's run");
  } finally {
    delete process.env.RLC_KEEP_RL_RUNNING;
    M.guestGame = real;
    kernel.stop();
  }
});

test("keep-rl-open: the guest profile in Rocket League's log, Steam's sign-in in the registry", async () => {
  const { guestOf, guestGame, steamSignedIn, rlView } = require(path.join(PLUGIN, "main.js"));
  // as Rocket League wrote them on 2026-12-25
  const save = (f) => `[0013.85] SaveGame: Load Player.ControllerId=(0) SaveFileName=(..\\..\\TAGame\\SaveDataEpic\\DBE_Production\\${f}.save)\r\n`;
  const login = (r) => `[0014.56] AuthEpicCritical: Eos login result '${r}' for player '0'\r\n`;
  const own = "0123456789abcdef0123456789abcdef";
  assert.equal(guestOf(""), null);
  assert.equal(guestOf(save(own) + login("EOS_Success")), false);
  assert.equal(guestOf(save(own) + login("EOS_Auth_ExchangeCodeNotFound")), false, "a used-up code: the own settings all the same");
  assert.equal(guestOf(save("SaveData") + login("EOS_InvalidParameters")), true, "-noeac -EpicPortal");
  assert.equal(guestOf(save("SaveData")), null, "the sign-in is still to come");
  assert.equal(guestOf(save("SaveData") + login("EOS_Success")), false);
  assert.equal(await guestGame(), null, "never the real log in a test");
  const dir = tempDir("rlc-guest-");
  const file = path.join(dir, "Launch.log");
  try {
    assert.equal(await guestGame({ file, waitMs: 0 }), null, "no log");
    fs.writeFileSync(file, save("SaveData"));
    setTimeout(() => fs.appendFileSync(file, login("EOS_InvalidParameters")), 60);
    assert.equal(await guestGame({ file, waitMs: 5000, everyMs: 20 }), true, "written a moment later");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  const reg = (n) => `\r\nHKEY_CURRENT_USER\\Software\\Valve\\Steam\\ActiveProcess\r\n    ActiveUser    REG_DWORD    0x${n}\r\n`;
  const answers = [reg("0"), reg("0"), reg("1f3a2b")];
  assert.equal(await steamSignedIn(() => true, { ask: async () => answers.shift(), waitMs: 5000, everyMs: 5 }), true, "waits until somebody is signed in");
  assert.equal(await steamSignedIn(() => true, { ask: async () => reg("0"), waitMs: 0 }), false);
  assert.equal(await steamSignedIn(() => false, { ask: async () => reg("0"), waitMs: 5000 }), false, "cancelled");
  assert.equal(await steamSignedIn(() => true, { ask: async () => "", waitMs: 5000 }), null, "no such value: not waited for");
  assert.equal(await steamSignedIn(), null, "never the real registry in a test");
  const plugin = { alive: true, where: "menu" };
  assert.deepEqual(rlView({ plugin, guest: true }), { state: "ready", where: "menu", guest: true });
  assert.deepEqual(rlView({ plugin, guest: true, pending: true }), { state: "ready", where: "menu" }, "a match is being started");
  assert.deepEqual(rlView({ plugin: { alive: true, where: "offline-match" }, guest: true }), { state: "match", where: "offline-match" });
});

test("keep-rl-open: the log says which bot a match that does not load waits for", () => {
  const { waitingFor } = require(path.join(PLUGIN, "main.js"));
  const esc = "\u001b[0m";
  const said = (name, word, n) => `[bots relay ${n}] ${name}: ${word}, told the plugin${word === "started" ? " (the first kickoff waits until it has loaded)" : ""}`;
  const all = [said("bananahead (t0s0)", "started", 11), said("Fever (t0s1)", "started", 12), said("Mr. X (2) (t1s0)", "started", 13)];
  const ready = (n) => `\u001b[38;20m16:31:05${esc} INFO MatchStarter:${esc} \u001b[94;20mAgents ready: ${n} / 3${esc}`;
  assert.equal(waitingFor(""), "RLBot has not started a bot yet");
  const server = "\u001b[94;20mServer will use port 23234, expecting Rocket League on port 23233" + esc;
  assert.match(waitingFor(server + "\nWaiting for connections..."), /^Rocket League does not answer RLBot/, "a frozen game, issue 78");
  assert.match(waitingFor([server, "Connected to Rocket League", ...all].join("\n")), /^no bot ready yet, waiting for bananahead/);
  assert.equal(waitingFor(all.join("\n")), "no bot ready yet, waiting for bananahead (t0s0), Fever (t0s1), Mr. X (2) (t1s0)");
  const two = [...all, said("Fever (t0s1)", "loaded", 12), ready(1), said("Mr. X (2) (t1s0)", "loaded", 13), ready(2)];
  assert.equal(waitingFor(two.join("\r\n")), "2 of 3 bots ready, waiting for bananahead (t0s0)");
  assert.equal(waitingFor([...two, said("bananahead (t0s0)", "loaded", 11), ready(3)].join("\n")), "3 of 3 bots ready, waiting for Rocket League");
  assert.equal(waitingFor(ready(1)), "1 of 3 bots ready", "bots without our relay have no names there");
});

test("keep-rl-open: while the intro before a final runs in the hub's window, Rocket League stays behind it", async () => {
  const game = fakeGame();
  vm.runInContext(`function sendStatus() { return "sent"; }`, game.sandbox);
  const kernel = start(game);
  const mod = require(path.join(kernel.plugins.get("keep-rl-open").dir, "main.js"));
  const real = mod.focusRocketLeague;
  let focused = 0;
  mod.focusRocketLeague = (done) => (focused++, done("ok"));
  let covers = true;
  if (!kernel.services.has("walkout")) kernel.services.provide("walkout", "test", { covers: () => covers });
  else kernel.services.get("walkout").covers = () => covers;
  try {
    game.run("state.pendingMatch = 5");
    kernel.events.emit("game:match-starting", { state: game.run("state"), args: [5] });
    await wait(600);
    assert.equal(focused, 0, "the first try finds the intro");
    covers = false; // the match stands: the intro is over with the same word
    game.run(`sendStatus("waiting", "Match loaded!", "tracking")`);
    assert.equal(focused, 1);
  } finally {
    mod.focusRocketLeague = real;
    kernel.stop();
  }
});

test("after a crash in the middle of a match Rocket League is opened once the match is called off", async () => {
  const { calledOff } = require("../core/plugins/keep-rl-open/main.js");
  let looks = 0;
  assert.equal(await calledOff(() => ++looks < 4, 20, 1), true, "called off after some looks: the game may open");
  assert.equal(await calledOff(() => false, 20, 1), true, "none pending: at once");
  let n = 0;
  assert.equal(await calledOff(() => (n++, true), 3, 1), false, "a match that really starts opens the game itself");
  assert.equal(n, 4, "and nobody waits for ever");
});

// ---- being thrown out of Rocket League (jalon, 2026-12-30)

/** a hub with a window, a Rocket League that is open, and front.js answering what the test says */
function windows(o = {}) {
  const game = fakeGame();
  const handle = Buffer.alloc(8);
  handle.writeBigUInt64LE(77n);
  Object.assign(game.sandbox, { __h: handle, __focused: false });
  vm.runInContext(
    `var win = { isDestroyed() { return false; }, isFocused() { return __focused; }, getNativeWindowHandle() { return __h; }, focus() {} };
     function sendStatus(phase) { if (phase === "error" || phase === null) hubBack(); }
     function tryApplyResultFile(p) { state.pendingMatch = null; hubBack(); return true; }
     function closeCareer() { hubBack(); }`,
    game.sandbox
  );
  const kernel = start(game);
  const mod = require(path.join(kernel.plugins.get("keep-rl-open").dir, "main.js"));
  const real = [mod.focusWindow, mod.focusRocketLeague];
  const asked = [];
  const answer = (to) => (...a) => {
    const [done, how] = to === "hub" ? [a[1], a[2]] : a;
    asked.push({ to, how });
    const x = (o.say && o.say.shift()) || ["ok", { from: "RocketLeague", moved: true, input: 5 }];
    done(...x);
  };
  mod.focusWindow = answer("hub");
  mod.focusRocketLeague = answer("game");
  return { game, kernel, asked, calls: game.sandbox.calls, stop: () => (([mod.focusWindow, mod.focusRocketLeague] = real), kernel.stop()) };
}

test("keep-rl-open: at the final whistle the base game no longer throws the player out of Rocket League", async (t) => {
  const w = windows({ say: [["ok", { from: "RocketLeague", moved: true, input: 5 }], ["left", { from: "RocketLeague", input: 9 }]] });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    w.game.run("state.pendingMatch = 4");
    w.game.run("tryApplyResultFile()");
    assert.deepEqual([...w.calls], [], "the game's own hubBack is held back");
    assert.equal(w.asked.length, 0);
    await w.game.run("closeGameAfterSeries()"); // the series card is done
    assert.equal(w.asked.length, 1, "now, and once");
    assert.equal(w.asked[0].how.polite, true, "never over a browser or Discord");
    t.mock.timers.tick(60000);
    // one look a moment later: only if nobody touched anything meanwhile
    assert.deepEqual(w.asked.slice(1).map((x) => x.how), [{ input: 5 }]);
    assert.deepEqual([...w.calls], ["curtain"]);
  } finally {
    w.stop();
  }
});

test("keep-rl-open: with 'back to the career menu' off nothing pulls the hub to the front after a match, an error still does", async (t) => {
  const w = windows();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    w.kernel.settings.set("keep-rl-open", "hubToFront", false);
    w.game.run("state.pendingMatch = 4");
    w.game.run("tryApplyResultFile()");
    await w.game.run("closeGameAfterSeries()");
    w.game.run("sendStatus(null)");
    t.mock.timers.tick(60000);
    assert.equal(w.asked.length, 0);
    assert.deepEqual([...w.calls], ["curtain"]);
    w.game.run('sendStatus("error")');
    assert.deepEqual(w.asked.map((x) => x.to), ["hub"], "the player has to see what went wrong");
  } finally {
    w.stop();
  }
});

test("keep-rl-open: the series card never comes: the hub is there after a while all the same", async (t) => {
  const w = windows();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  try {
    w.game.run("state.pendingMatch = 4");
    w.game.run("tryApplyResultFile()");
    t.mock.timers.tick(8000);
    assert.equal(w.asked.length, 0);
    t.mock.timers.tick(2000);
    assert.equal(w.asked.length, 1);
    t.mock.timers.tick(5000);
    const seen = w.asked.length;
    // another match in between: it stays away
    w.game.run("state.pendingMatch = 4");
    w.game.run("tryApplyResultFile()");
    w.game.run("state.pendingMatch = 5");
    t.mock.timers.tick(30000);
    assert.equal(w.asked.length, seen);
    assert.ok(w.asked.every((x) => x.to === "hub"));
  } finally {
    w.stop();
  }
});

test("keep-rl-open: the hub's own window in front, or a call that has nothing to do with a match: as the game does it", () => {
  const w = windows();
  try {
    w.game.run("closeCareer()");
    w.game.sandbox.__focused = true;
    w.game.run("sendStatus(null)");
    assert.deepEqual([...w.calls], ["hub", "hub"]);
    assert.equal(w.asked.length, 0);
    // the plugin switched off: everything as without it
    w.game.sandbox.__focused = false;
    w.kernel.settings.set("keep-rl-open", "enabled", false);
    w.game.run("tryApplyResultFile()");
    assert.equal(w.calls.length, 3);
  } finally {
    w.stop();
  }
});

test("keep-rl-open: one wish for a window: a held Tab waits, another program is left alone, a success ends it", (t) => {
  const { wish, read } = require("../core/plugins/keep-rl-open/front");
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const go = (say, how = { polite: true }) => {
    const asked = [];
    const lines = [];
    let failed = 0;
    wish({ name: "the hub", why: "x", delays: [0, 1000, 2000, 3000], how, may: () => true, timers: [], log: { info: (l) => lines.push(l) }, failed: () => failed++, ask: (done, h) => (asked.push(h), done(...(say.shift() || ["ok", { moved: false }]))) });
    t.mock.timers.tick(20000);
    return { n: asked.length, lines, failed, asked };
  };
  const held = go([["held", { from: "RocketLeague" }], ["held", { from: "RocketLeague" }], ["ok", { from: "RocketLeague", moved: true, input: 0 }]]);
  assert.equal(held.n, 3);
  assert.equal(held.lines.length, 2, "said once, then that it worked");
  assert.match(held.lines[1], /RocketLeague was/);
  const other = go([["other", { from: "Discord" }]]);
  assert.equal(other.n, 1);
  assert.match(other.lines[0], /another program \(Discord\)/);
  assert.equal(go([["busy", { from: "RocketLeague" }]]).n, 1);
  assert.match(go([["ok", { from: "RocketLeague", moved: false }]]).lines[0], /nothing moved/);
  assert.equal(go([["fail", {}], ["fail", {}], ["fail", {}], ["fail", {}]]).failed, 4);
  // Rocket League took it back by itself (nobody touched anything): once more, and that is all
  const twice = go([["ok", { from: "RocketLeague", moved: true, input: 7 }], ["ok", { from: "RocketLeague", moved: true, input: 7 }]]);
  assert.equal(twice.n, 2);
  assert.deepEqual(twice.asked[1], { input: 7 });
  assert.deepEqual(read("noise\r\nok|RocketLeague|1|123\r\n"), ["ok", { from: "RocketLeague", moved: true, input: 123 }]);
  assert.equal(read("")[0], "fail");
});

test("keep-rl-open: searching the next match from the game leaves the player in the game, and the hub's page awake", (t) => {
  const w = windows();
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sleeps = [];
  w.game.sandbox.__s = (on) => sleeps.push(on);
  w.game.run("win.webContents = { setBackgroundThrottling: __s, focus() {} }");
  try {
    w.kernel.events.emit("bm:next-match", { action: "queue", mode: 2 });
    t.mock.timers.tick(5000);
    assert.equal(w.asked.length, 0, "jalon: tabbed out at every game start");
    assert.deepEqual([...w.calls], []);
    assert.deepEqual(sleeps, [false], "it searches behind the game, at full speed");
    t.mock.timers.tick(130000);
    assert.deepEqual(sleeps, [false, true]);
    // whoever wants the hub for it gets it
    w.kernel.settings.set("keep-rl-open", "searchInGame", false);
    w.kernel.events.emit("bm:next-match", { action: "queue", mode: 2 });
    t.mock.timers.tick(5000);
    assert.ok(w.asked.some((x) => x.to === "hub"));
  } finally {
    w.stop();
  }
});
