"use strict";

// The numbers of a simulated rest and of "Set result" on the hub's match screen (core/plugins/sim-rest/stats.js).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const X = require("../core/plugins/sim-rest/stats.js");
const logic = require("../core/plugins/sim-rest/logic.js");
const ui = require("../core/plugins/sim-rest/ui.js");

/** a repeatable random number */
const rng = (seed) => () => ((seed = (seed * 16807 + 11) % 2147483647) / 2147483647);
const row = (name, team, more = {}) => ({ name, team, bot: name !== "me", me: name === "me", goals: 0, assists: 0, saves: 0, shots: 0, score: 0, demos: 0, ...more });
const six = (more = {}) => [row("me", 0, more), row("a", 0), row("b", 0), row("x", 1), row("y", 1), row("z", 1)];
const sum = (rows, key, team) => rows.filter((p) => team == null || p.team === team).reduce((n, p) => n + p[key], 0);
const base = (p) => p.goals * 100 + p.assists * 50 + p.saves * 50 + p.shots * 10;
/** what every result has to keep */
function sound(d, why) {
  for (const team of [0, 1]) {
    const side = d.players.filter((p) => p.team === team);
    assert.ok(sum(side, "goals") <= d.score[team], why);
    assert.ok(sum(side, "assists") <= d.score[team], why);
    for (const p of side) {
      assert.ok(p.shots >= p.goals && p.assists <= d.score[team] - p.goals, why);
      assert.equal(p.score, base(p) + p.bonus, why);
    }
  }
}

test("sim the rest: with no time left nothing else happens, with a whole game left it is a game", () => {
  const none = logic.scoreboardAfter(six(), 0, { ours: 0, theirs: 0 }, rng(3), 0.6, { secondsLeft: 0, overtime: false });
  assert.deepEqual(none, six());
  const mean = (secondsLeft, key) => {
    let n = 0;
    for (let i = 0; i < 400; i++) n += sum(logic.scoreboardAfter(six(), 0, { ours: 0, theirs: 0 }, rng(i + 1), 0.6, { secondsLeft, overtime: false }), key);
    return n / 400;
  };
  const [full, half, last] = [300, 150, 6].map((s) => mean(s, "shots"));
  assert.ok(full > 9 && full < 16, `shots of both teams in a whole game: ${full}`);
  assert.ok(Math.abs(half - full / 2) < 1, `half the time, half of it: ${half}`);
  assert.ok(last < 0.6, `six seconds: ${last}`);
  assert.ok(mean(300, "saves") < full && mean(300, "saves") > full / 2);
});

test("sim the rest: what was played stays, saves are of the other side's shots, points fit the numbers", () => {
  for (let i = 1; i < 60; i++) {
    const was = six({ goals: 1, shots: 3, saves: 2, score: 250 });
    const rows = logic.scoreboardAfter(was, 0, { ours: 2, theirs: 1 }, rng(i), 0.6, { secondsLeft: 200, overtime: false });
    assert.equal(sum(rows, "goals", 0), 3);
    assert.equal(sum(rows, "goals", 1), 1);
    rows.forEach((p, k) => {
      for (const key of ["goals", "assists", "saves", "shots", "score"]) assert.ok(p[key] >= was[k][key], key);
      assert.ok(p.score - was[k].score >= base(p) - base(was[k]));
      assert.ok(!("mmr" in p), "nothing of ours goes into the game's file");
    });
    for (const team of [0, 1]) {
      const wide = sum(rows, "shots", 1 - team) - sum(was, "shots", 1 - team) - (sum(rows, "goals", 1 - team) - sum(was, "goals", 1 - team));
      assert.ok(sum(rows, "saves", team) - sum(was, "saves", team) <= wide);
    }
  }
});

test("sim the rest: the better player does more of it; a name without an MMR counts like their side", () => {
  const mmr = { me: 1900, a: 1300, x: 1600, y: 1600, z: 1600 };
  let me = 0;
  let a = 0;
  for (let i = 1; i < 300; i++) {
    const rows = logic.scoreboardAfter(six(), 0, { ours: 3, theirs: 0 }, rng(i), 0.6, { secondsLeft: 300, overtime: false, mmrOf: (n) => mmr[n] ?? null });
    me += rows[0].goals;
    a += rows[1].goals;
  }
  assert.ok(me > a * 2.5, `${me} to ${a}`);
  const w = X.weightsOf(six().map((p) => ({ ...p, mmr: mmr[p.name] })));
  const rows = [{ team: 0, mmr: 2000 }, { team: 0, mmr: null }, { team: 1, mmr: 1200 }];
  assert.equal(X.weightsOf(rows)(rows[1]), X.weightsOf(rows)(rows[0]));
  assert.equal(typeof w, "function");
});

test("set result: the score goes along with the goals, and so do shots and points, down as well", () => {
  let d = X.draftOf({ score: [2, 1], overtime: false, myTeam: 0, players: [row("me", 0, { goals: 2, shots: 4, saves: 1, score: 320 }), row("a", 0, { assists: 2 }), row("x", 1, { goals: 1, shots: 1, score: 110 })] });
  assert.equal(d.players[0].bonus, 30, "what the game had given for touches");
  assert.equal(d.players[0].score, 320);
  d = X.step(d, 0, "goals", -1);
  assert.deepEqual([d.score, d.players[0].shots, d.players[0].score, d.players[1].assists], [[1, 1], 3, 100 + 50 + 30 + 30, 1]);
  assert.equal(X.whyNot(d), "draw");
  // goals of the score nobody has stay on top
  d = X.stepScore(X.stepScore(d, 0, 1), 0, 1);
  assert.deepEqual([d.score[0], X.openGoals(d), X.whyNot(d)], [3, 2, ""], "no scorer yet is no reason to refuse it");
  d = X.step(d, 1, "goals", 1);
  assert.deepEqual([d.score[0], X.openGoals(d)], [4, 2]);
  d = X.stepScore(X.stepScore(X.stepScore(d, 0, -1), 0, -1), 0, -1);
  assert.equal(d.score[0], 2, "not under what the players scored");
  assert.equal(X.step(d, 2, "saves", -1).players[2].saves, 0);
  assert.equal(X.step(d, 9, "goals", 1).score[0], 2, "nobody there");
  sound(d);
});

test("set result: overtime only for a win by one goal, and it comes back with it", () => {
  let d = X.draftOf({ score: [2, 2], overtime: true, myTeam: 1, players: six() });
  assert.equal(X.inOvertime(d), false, "level: not decided yet");
  d = X.stepScore(d, 1, 1);
  assert.equal(X.inOvertime(d), true);
  assert.equal(X.inOvertime(X.stepScore(d, 1, 1)), false);
  assert.equal(X.turnOvertime(X.stepScore(d, 1, 1)).overtime, true, "nothing to turn there");
  assert.equal(X.inOvertime(X.turnOvertime(d)), false);
});

test("set result: realistic keeps the score and who scored, random makes a whole game; both can be handed in", () => {
  for (let i = 1; i < 200; i++) {
    let d = X.draftOf({ score: [3, 1], overtime: false, myTeam: 0, players: six({ goals: 1, shots: 1, mmr: 1500 }) });
    const real = X.realistic(d, rng(i));
    assert.deepEqual(real.score, [3, 1]);
    assert.equal(real.players[0].goals, 1, "the player's own goals stay, their mates get the open ones");
    assert.equal(X.openGoals(real), 0);
    sound(real, "realistic " + i);
    const any = X.random(d, rng(i));
    assert.notEqual(any.score[0], any.score[1]);
    assert.equal(X.openGoals(any), 0);
    sound(any, "random " + i);
    // what the career gets of it is what the panel showed
    const file = logic.enteredResult({ score: any.score, overtime: any.overtime, players: any.players });
    assert.deepEqual([file.result.teamGoals, file.result.oppGoals, file.result.overtime], [any.score[0], any.score[1], X.inOvertime(any)]);
    assert.deepEqual(file.players.map((p) => [p.name, p.goals, p.assists, p.saves, p.shots, p.score]), any.players.map((p) => [p.name, p.goals, p.assists, p.saves, p.shots, p.score]));
    assert.ok(file.players.every((p) => !("bonus" in p) && !("mmr" in p)));
    d = any;
  }
  // the stronger side wins more of them, not all
  const players = six().map((p) => ({ ...p, mmr: p.team ? 1400 : 1800 }));
  let won = 0;
  for (let i = 1; i <= 300; i++) {
    const r = X.random(X.draftOf({ score: [0, 0], myTeam: 0, players }), rng(i * 7));
    won += Number(r.score[0] > r.score[1]);
  }
  assert.ok(won > 200 && won < 300, `${won} of 300`);
});

const t = (x, v) => String(typeof x === "object" ? x.en : x).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));

test("set result: every button of the panel can be reached with a controller and has its own name", () => {
  const draft = X.draftOf({ score: [2, 1], overtime: false, myTeam: 1, players: [...six({ goals: 1, shots: 1 }), row("<b>", 1)] });
  const html = ui.setHtml(t, X, { draft, busy: false, error: null, names: { mine: "Us", opp: "Them" } });
  const buttons = html.match(/<button[^>]*>/g);
  const keys = buttons.map((b) => (/data-focus-key="([^"]+)"/.exec(b) || [])[1]);
  assert.ok(keys.every(Boolean), "no button without a key");
  assert.equal(new Set(keys).size, keys.length);
  assert.equal(buttons.length, 2 * (2 + 7 * 4) + 3 + 2);
  assert.ok(html.includes("&lt;b&gt;") && !html.includes("<b><b>"));
  assert.match(html, /goals have no scorer yet/);
  assert.doesNotMatch(/<button[^>]*simrest-apply[^>]*>/.exec(html)[0], /disabled/);
  assert.ok(html.indexOf(">1</b>") < html.indexOf(">2</b>"), "your own score stands first, also in orange");
  const level = ui.setHtml(t, X, { draft: X.stepScore(draft, 1, 1), busy: false, error: null, names: { mine: "Us", opp: "Them" } });
  assert.match(level, /There is no draw/);
  assert.match(/<button[^>]*simrest-apply[^>]*>/.exec(level)[0], / disabled/);
});

test("set result: read, changed, handed in on the match screen; the answer to a closed panel is dropped (fake window)", async () => {
  const prev = { document: global.document, raf: global.requestAnimationFrame };
  const listeners = [];
  global.document = { addEventListener: (type, fn) => listeners.push(fn), querySelector: () => null };
  global.requestAnimationFrame = (fn) => fn();
  try {
    let hook;
    let back;
    const sent = [];
    let answer = null;
    const S = { career: { pendingMatch: 7, fixtures: [{ id: 7, homeId: 1, awayId: 2, games: [] }] }, matchStatus: { phase: "inmatch" } };
    ui({
      t, simRestStats: X, settings: { get: () => true }, focus: { pointer: true }, log: { error: (...a) => assert.fail(a.join(" ")) },
      game: { snapshot: () => S, render() {}, get: () => null, set() {} },
      hooks: { after: (id, fn) => (hook = fn) }, ui: { onBack: (fn) => (back = fn), toast() {} },
      invoke: (name, body) => {
        if (name === "last") return Promise.resolve(null);
        sent.push([name, body]);
        if (name === "read") return new Promise((ok) => (answer = () => ok({ match: 7, game: 1, myTeam: 0, score: [1, 1], overtime: false, players: six({ goals: 1, shots: 1 }).map((p) => (p.name === "x" ? { ...p, goals: 1, shots: 1 } : p)) })));
        return Promise.resolve({ gameNo: 1, final: [2, 1], overtime: false, from: {}, fixtureId: 7 });
      },
    });
    const game = '<div class="ml-actions"><button data-action="cancel-play">Cancel</button></div>';
    const wait = () => new Promise((r) => setTimeout(r, 0));
    const click = async (action, data = {}) => {
      for (const fn of listeners) fn({ target: { closest: () => ({ dataset: { action, ...data } }) }, preventDefault() {}, stopPropagation() {} });
      await wait();
    };
    assert.match(hook(game), /data-action="simrest-set"/);
    // closed while it reads, and opened again: the first answer is nobody's any more
    await click("simrest-set");
    const old = answer;
    assert.equal(back(), true);
    await click("simrest-open");
    old();
    await wait();
    assert.doesNotMatch(hook(game), /simrest-apply/);
    await click("simrest-close");
    await click("simrest-set");
    answer();
    await wait();
    assert.match(hook(game), /There is no draw/);
    await click("simrest-step", { i: "0", key: "goals", by: "1" });
    await click("simrest-apply");
    const [name, body] = sent.at(-1);
    assert.equal(name, "set");
    assert.deepEqual([body.match, body.game, body.score, body.players[0].goals], [7, 1, [2, 1], 2]);
    assert.match(hook(game), /simrest-set/);
    assert.doesNotMatch(hook(game), /simrest-apply/);
  } finally {
    global.document = prev.document;
    global.requestAnimationFrame = prev.raf;
  }
});

test("set result: the window gets the numbers' file before the panel", () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, "../core/plugins/sim-rest/plugin.json"), "utf8"));
  assert.deepEqual(m.renderer, ["stats.js", "ui.js"]);
});
