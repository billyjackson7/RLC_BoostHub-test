// @ts-check
"use strict";
// A day the game itself fails on (Plxityyyy, 2026-12-24: "it won't let me advance to the next day"): the game's window
// swallows the error and stays on the date. The reason has to be in core.log, and the game still gets its error.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { GameAdapter } = require("../core/game/adapter");
const { tempDir } = require("./fixtures/temp");

function boot(advance) {
  const lines = [];
  const say = (level) => (...a) => lines.push(level + " " + a.map((x) => (x instanceof Error ? x.message : String(x))).join(" "));
  const logger = { debug: say("debug"), info: say("info"), warn: say("warn"), error: say("error"), child: () => logger };
  const engine = { advance };
  const kernel = new Kernel({ coreVersion: "0.1.0", gameVersion: "0.2.0-beta.38", dataDir: tempDir("rlc-fd-"), logger, pluginDirs: [] });
  new GameAdapter({ kernel, scopes: {}, engine, logger }).attach();
  return { engine, lines, failed: (since) => kernel.actions.get("core").get("advance.failed").fn({ since }) };
}

test("a failed day: the reason is in the log, the game still gets its error", () => {
  const state = { currentDate: "2026-11-14" };
  const g = boot((s) => {
    s.currentDate = "2026-11-15";
    throw new Error("no such team");
  });
  assert.throws(() => g.engine.advance(state, Math.random, "day"), /no such team/);
  const line = g.lines.find((l) => /^error advance failed/.test(l));
  assert.ok(line, g.lines.join("\n"));
  assert.match(line, /after 2026-11-14/);
  assert.match(line, /now 2026-11-15/);
  assert.match(line, /no such team/);
});

test("a good day is not logged as a failure", () => {
  const g = boot(() => ({ stopped: "day" }));
  assert.deepEqual(g.engine.advance({ currentDate: "2026-11-14" }, Math.random, "day"), { stopped: "day" });
  assert.ok(!g.lines.some((l) => /advance failed/.test(l)));
});

test("the menu says that the day failed, not 'Stopped on <the same date>'", () => {
  const src = fs.readFileSync(path.join(__dirname, "../core/plugins/career-ui/ui.js"), "utf8");
  assert.match(src, /case "stuck":\s+case "error": return dayFailed\(\);/);
});

test("the menu can ask whether a day failed since the press", () => {
  let bad = false;
  const g = boot(() => {
    if (bad) throw new Error("no such team");
    return { stopped: "day" };
  });
  const day = () => g.engine.advance({ currentDate: "2026-11-14" }, Math.random, "day");
  const since = Date.now();
  day();
  assert.equal(g.failed(since), false);
  assert.equal(g.failed(0), false, "never failed");
  bad = true;
  assert.throws(day);
  assert.equal(g.failed(since), true);
  assert.equal(g.failed(Date.now() + 1000), false, "an error from before the press does not count");
});

/** the days out of ui.js with a game around them; `day(n)` is what the n-th step does: "ok", "still" or "failed" */
function calendar(day = (/** @type {number} */ n) => "ok") {
  const src = fs.readFileSync(path.join(__dirname, "../core/plugins/career-ui/ui.js"), "utf8").replace(/\r/g, "");
  const cut = (/** @type {string} */ a, /** @type {string} */ b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const body = cut("  let advLastPress = 0;", "  // the same stop for the game's own") + cut("  const daysOn =", "  function advanceLabel") + cut("  const NEXT_STEP_MS", "  const popupOpen") + cut("  const pressNext =", "  /**\n   * Simulate the user's match");
  const g = { date: 1, steps: 0, toasts: 0, clock: 1000, home: true, S: snapshot(1), said: [], onStep: () => {} };
  function snapshot(date, stopped = "day") {
    return { career: { currentDate: "2026-10-" + String(date).padStart(2, "0"), mode: "player" }, player: { week: { key: "w", done: true } }, advance: { stopped } };
  }
  const step = async () => {
    const what = day(++g.steps);
    if (what === "ok") g.S = snapshot(++g.date);
    else if (what !== "still" && what !== "failed") g.S = snapshot(++g.date, what);
    g.failed = what === "failed";
    g.onStep();
  };
  const env = {
    Date: { now: () => g.clock },
    $: () => (g.home ? {} : null),
    NE: require("../core/plugins/career-ui/next-event"),
    L: (de, en) => en,
    ui: { refresh() {}, toast: () => g.toasts++ },
    ctx: { t: (x) => x, settings: { get: () => "both" }, log: { info: (x) => g.said.push(x), warn() {} }, game: { get: (n) => (n === "advanceStep" ? step : n === "decisionIds" ? () => [] : () => false), render() {} } },
    RLC: { invoke: async () => g.failed },
    snap: () => g.S,
    gameState: () => g.S,
    topDate: () => g.S.career.currentDate,
    popupOpen: () => false,
    roadOf: () => null,
    nextNote: (reason) => reason,
    simMyMatch: async () => false,
    setTimeout: (fn) => setImmediate(fn),
  };
  const api = new Function(...Object.keys(env), `let advNote = "", advDrill = false;\n${body}\nreturn { advance: pressAdvance, next: pressNext, note: () => advNote, days: () => daysOn(null) };`)(...Object.values(env));
  const press = (fn) => ((g.clock += 1000), fn());
  return { g, advance: () => press(api.advance), next: () => press(api.next), note: api.note, days: api.days };
}

test("Advance goes on at once and to the match, by the game's own day step", async () => {
  const c = calendar((n) => (n === 3 ? "matchday" : "ok"));
  const run = c.advance();
  assert.ok(c.days(), "the button says so at once");
  await run;
  assert.equal(c.g.steps, 3);
  assert.equal(c.note(), "match");
  assert.ok(!c.days());
});

test("a day the game was not ready for is tried again, and nobody hears of a failed day (Darkau)", async () => {
  const c = calendar((n) => (n <= 2 ? "still" : n === 5 ? "matchday" : "ok"));
  await c.advance();
  assert.equal(c.g.date, 4);
  assert.equal(c.note(), "match");
});

test("a day that never comes: the tries end, without the word of an error", async () => {
  const c = calendar(() => "still");
  await c.advance();
  assert.equal(c.g.steps, 4);
  assert.equal(c.note(), "no-answer");
});

test("a day the game failed on is said at once, not tried again", async () => {
  for (const kind of ["advance", "next"]) {
    const c = calendar((n) => (n === 2 ? "failed" : "ok"));
    await c[kind]();
    assert.equal(c.g.steps, 2);
    assert.equal(c.note(), "error");
  }
});

test("a second press stops the days, and so does another page", async () => {
  const c = calendar();
  c.g.onStep = () => c.g.steps === 3 && c.advance();
  await c.advance();
  assert.equal(c.g.steps, 3);
  assert.equal(c.note(), "stopped");
  const d = calendar();
  d.g.onStep = () => (d.g.home = d.g.steps < 2);
  await d.advance();
  assert.equal(d.g.steps, 2);
  assert.equal(d.note(), "stopped");
});

test("Advance has no last day, To next event stops after 60", async () => {
  const c = calendar((n) => (n === 70 ? "matchday" : "ok"));
  await c.advance();
  assert.equal(c.g.steps, 70);
  const d = calendar();
  await d.next();
  assert.equal(d.g.steps, 60);
  assert.equal(d.note(), "limit");
});
