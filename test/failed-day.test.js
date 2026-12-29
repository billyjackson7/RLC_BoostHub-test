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
  assert.match(src, /if \(gameState\(\) === old\) \{\s+reason = "error";/);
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

/** pressAdvance out of ui.js with a game around it; its look back 3.2 s later runs with later() */
function pressing({ failed = false } = {}) {
  const src = fs.readFileSync(path.join(__dirname, "../core/plugins/career-ui/ui.js"), "utf8").replace(/\r/g, "");
  const from = src.indexOf("  let advLastPress = 0;");
  const body = src.slice(from, src.indexOf("  // the same stop for the plain", from));
  const g = { running: false, toasts: 0, timers: [], clock: 1000 };
  const env = {
    Date: { now: () => g.clock },
    document: { getElementById: () => null },
    $: () => ({ click: () => (g.running = true) }),
    readAdvance: () => ({ running: g.running }),
    topDate: () => "3 OCT 2026",
    gameState: () => ({}),
    NE: require("../core/plugins/career-ui/next-event"),
    L: (de, en) => en,
    ui: { refresh() {}, toast() {} },
    ctx: { t: (x) => x, log: { info() {}, warn() {} }, game: { get: () => () => (g.running = false), render() {} } },
    RLC: { invoke: async () => failed },
    dayFailed: () => (g.toasts++, "failed"),
    setTimeout: (fn) => g.timers.push(fn),
  };
  const api = new Function(...Object.keys(env), `let advPending = 0, advNote = "", advDrill = false, nextRun = null;\n${body}\nreturn { press: () => pressAdvance(), note: () => advNote, pending: () => advPending };`)(...Object.values(env));
  return { g, ...api, press: () => ((g.clock += 1000), api.press()), later: () => g.timers.shift()() };
}

test("started and stopped again within 3 seconds: no word of a failed day (Darkau)", async () => {
  const p = pressing();
  p.press();
  p.press();
  await p.later();
  assert.equal(p.g.toasts, 0);
  assert.equal(p.note(), "Stopped on 3 OCT 2026");
});

test("stopped and started again: the first press no longer ends the second one's \"Starting\"", async () => {
  const p = pressing();
  p.press();
  p.press();
  p.press();
  await p.later();
  assert.ok(p.pending() > 0);
  assert.equal(p.note(), "");
});

test("the date stands still: a failed day only when the game failed", async () => {
  for (const failed of [true, false]) {
    const p = pressing({ failed });
    p.press();
    p.g.running = false; // the game stopped by itself
    await p.later();
    assert.equal(p.g.toasts, failed ? 1 : 0);
    assert.equal(p.note(), failed ? "failed" : "Stopped on 3 OCT 2026");
    assert.equal(p.pending(), 0);
  }
});
