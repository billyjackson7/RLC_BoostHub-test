"use strict";
// A friend's own 1v1 cups on the Road to Pro (solo.js): the draw with more than one person in it, and two real hubs
// over a relay on 127.0.0.1 (test/fixtures/road-duo.js) in which both enter, play and meet each other.

const { describe, it, test } = require("node:test");
const assert = require("node:assert/strict");
const Duo = require("./fixtures/road-duo");
const B = require("../core/plugins/road-to-pro/bracket");
const Circuit = require("../core/plugins/road-to-pro/circuit");
const Solo = require("../core/plugins/road-to-pro/solo");
const ROAD = require("../core/plugins/coop/road");
const P = require("../core/plugins/coop/party");
const { open } = require("./fixtures/road-window");
const { friendWindow, say: clean } = require("./fixtures/road-friend-window");
const { byKey, text } = require("../sdk/testing/fake-dom");
const { until } = Duo;

// ------------------------------------------------------------------ the draw

const team = (key, mmr, o) => ({ key, name: key, mmr, ...o });
const eight = (...people) => B.create({ region: "EU", phases: [{ type: "ko", drawn: true }], teams: Array.from({ length: 8 }, (_, i) => people.find((p) => p.at === i)?.row || team("t" + i, 1200)) });
const me = team("user", 1200), zen = team("friend:7", 1200, { human: 7 }), kim = team("friend:8", 1200, { human: 8 });

test("a round waits for every person in it, and only for them", () => {
  const t = eight({ at: 0, row: me }, { at: 2, row: zen });
  assert.deepEqual(B.open(t).sort(), ["friend:7", "user"]);
  B.report(t, "user", true);
  B.settle(t, "s");
  assert.equal(t.round, 0, "zen has not played");
  assert.deepEqual(B.open(t), ["friend:7"]);
  B.report(t, "friend:7", true);
  B.settle(t, "s");
  assert.equal(t.round, 1);
  assert.equal(B.opponent(t).key, "friend:7", "winners of neighbouring matches meet");
  assert.equal(t.pend, undefined);
});

test("whoever is out has a place at once, the others play on", () => {
  const t = eight({ at: 0, row: me }, { at: 6, row: zen });
  B.report(t, "user", false);
  B.settle(t, "s");
  assert.equal(B.placeOf(t, "user"), 8);
  assert.deepEqual(B.alive(t), ["friend:7"]);
  B.report(t, "friend:7", true);
  B.settle(t, "s");
  assert.equal(B.placeOf(t, "user"), 8, "the same place after the round is over");
  assert.equal(t.alive.length, 4);
});

test("one result decides a match between two people, and the last one wins the cup", () => {
  const t = eight({ at: 0, row: me }, { at: 1, row: zen }, { at: 4, row: kim });
  B.report(t, "friend:7", true);
  assert.equal(t.pend.user, false);
  B.report(t, "friend:8", true);
  B.settle(t, "s");
  B.report(t, "friend:7", true);
  B.report(t, "friend:8", true);
  B.settle(t, "s");
  assert.equal(B.opponent(t, "friend:7").key, "friend:8");
  B.report(t, "friend:8", true);
  B.settle(t, "s");
  assert.equal(t.winner, "friend:8");
  assert.deepEqual([B.placeOf(t, "friend:8"), B.placeOf(t, "friend:7"), B.placeOf(t, "user")], [1, 2, 8]);
});

test("a cup with one person is drawn and played exactly as before", () => {
  const e = { id: "x:1", stages: ["Round of 16", "Quarterfinals", "Semifinals", "Grand Final"], bestOf: 3 };
  const row = (i) => team("t" + i, 1100 + i * 9);
  const t = B.create({ region: "EU", phases: [{ type: "ko", drawn: true }], teams: [me, ...Array.from({ length: 15 }, (_, i) => row(i))] });
  const w = Circuit.where(t, e);
  assert.deepEqual([w.stageIdx, w.label, w.opponent.key, w.waits], [0, "Round of 16", "t0", null]);
  const n = Circuit.next(t, e, true);
  assert.deepEqual([n.stageIdx, n.label, n.waits], [1, "Quarterfinals", null]);
  assert.ok(n.opponent);
  assert.equal(Circuit.next(t, e, false), null);
  assert.equal(B.placeOf(t, "user"), 8);
});

// ------------------------------------------------------------------ what travels

test("the messages of a friend's own cups are read field by field", () => {
  assert.deepEqual(ROAD.clean("road:solo", { do: "play", id: "EU:3:2:Cup:1", x: 1 }), { do: "play", id: "EU:3:2:Cup:1" });
  for (const bad of [{ do: "win", id: "a" }, { do: "play" }, { do: "play", id: "__proto__" }, null]) assert.equal(ROAD.clean("road:solo", bad), null);
  assert.deepEqual(ROAD.clean("road:answer", { what: "solo", do: "enter", id: "a", yes: true, why: "" }), { what: "solo", do: "enter", id: "a", yes: true, why: "" });
  const v = ROAD.view({ team: {}, solo: { mmr: 1180, mine: [{ id: "a", title: "Cup", vs: "nobody", live: "x", score: [1, 99], rounds: [{ score: "no" }], round: [["a", "b", 1], ["c", "d"]] }, { title: "no id" }], open: "x" } }).solo;
  assert.equal(v.mine.length, 1);
  assert.deepEqual([v.mine[0].vs, v.mine[0].live, v.mine[0].score, v.mine[0].round], ["", "", [1, 9], [["a", "b", 1], ["c", "d", null]]]);
  assert.deepEqual(v.open, []);
  assert.equal(ROAD.view({ team: {} }).solo, null, "an older host has none");
  const q = P.clean("q:match", { match: "rc1", mode: 1, kind: "cup", label: "Cup", bots: [], seconds: 300 });
  assert.deepEqual([q.kind, q.label], ["cup", "Cup"]);
  assert.equal(P.clean("q:match", { match: "rq1", mode: 1, bots: [] }).kind, undefined, "the shared queue's matches stay what they were");
  // the friend hears of a match once: not again between two games of the same series
  const seen = (c) => ({ key: "k", team: { club: false, inTeam: true, name: "" }, next: null, deal: null, solo: { mine: [{ id: "a", title: "Cup", due: true, opp: "x", live: "", calls: false, ...c }] } });
  const news = (a, b) => ROAD.news(seen(a), seen(b)).map((x) => x.kind);
  assert.deepEqual(news({ due: false }, {}), ["solo"]);
  assert.deepEqual(news({ live: "playing" }, {}), []);
  assert.deepEqual(news({}, { opp: "y" }), ["solo"]);
  assert.deepEqual(news({}, { calls: true }), ["calls"]);
});

test("a series is played out from the score it stands at", () => {
  for (const score of [null, [1, 0], [0, 1], [1, 1]]) {
    const [a, b] = Solo.playOut("s" + score, 1200, 1200, 3, score);
    assert.ok(Math.max(a, b) === 2 && Math.min(a, b) < 2 && a >= (score?.[0] || 0) && b >= (score?.[1] || 0), `${score} -> ${a}-${b}`);
  }
  const wins = (a, b) => Array.from({ length: 300 }, (_, i) => Solo.playOut("w" + i, a, b, 3)).filter(([x, y]) => x > y).length;
  assert.ok(wins(1500, 1100) > 270 && wins(1100, 1500) < 30);
});

// ------------------------------------------------------------------ two friends who meet (the user is not in it)

test("two friends against each other: both say yes, one PC hosts, each gets their own side, the winner goes on", async () => {
  const people = [{ id: 7, name: "zen", age: 20 }, { id: 8, name: "kim", age: 20 }], on = {}, sent = [], here = new Set([7, 8]);
  const event = { id: "EU:1:1:Cup:1", title: "Cup #1", name: "Cup", tier: "G", mode: 1, region: "EU", prize: 100, filter: "Open", start: "2026-10-08", end: "2026-10-10", stages: ["Round of 16", "Quarterfinals", "Semifinals", "Grand Final"], bestOf: 3 };
  const rows = [Solo.guest(people[0], 1200), Solo.guest(people[1], 1200), ...Array.from({ length: 14 }, (_, i) => team("t" + i, 1100))];
  const draw = B.create({ region: "EU", phases: [{ type: "ko", drawn: true }], teams: rows });
  const run = (name) => ({ name, since: "2026-10-01", rounds: [], score: null, live: null, lines: {}, fail: "" });
  const r = { day: "2026-10-08", since: "2026-10-01", region: "EU", name: "nova", entries: {}, archive: [], duo: { people: {}, key: "k" }, solo: { cups: { [event.id]: { event, draw, runs: { 7: run("zen"), 8: run("kim") } } }, done: [], seq: 0 } };
  const svc = { queueMatch: (pid, b) => sent.push(["match", pid, b]), queueGo: (pid, b) => sent.push(["go", pid, b]), queuePeer: (pid, b) => sent.push(["peer", pid, b]), sendResult: (pid, b) => sent.push(["result", pid, b]), roadTell: (pid, type, b) => sent.push([type, pid, b]) };
  const solo = Solo.makeSolo({
    ctx: { events: { on: (n, f) => (on[n] = f) }, ui: { push() {} }, game: { state: () => ({}), matchRunning: () => false, save() {}, get: () => null }, services: { has: () => false } },
    log: { info() {}, warn() {}, error: (e, x) => assert.fail(e + x) }, safe: (what, f) => f(), dataOf: () => ({ scene: r }),
    duo: { svc: () => svc, people: () => people, mmrOf: () => [1200], live: (pid) => ({ online: here.has(pid), inParty: here.has(pid) }) },
    members: () => [], botOf: () => assert.fail("no bot between two people"), refresh() {}, allowed: () => true, nextMs: 5,
  });
  const [zen, kim] = people, take = (kind) => sent.splice(0).filter((x) => x[0] === kind);
  assert.equal(solo.said({}, r, zen, { do: "play", id: event.id }), "");
  assert.equal(sent.length, 0, "nobody's game starts before both want to");
  assert.equal(solo.friendView({}, r, 8).mine[0].calls, true);
  assert.equal(solo.said({}, r, kim, { do: "sim", id: event.id }), "host", "never over the head of somebody real");
  assert.equal(solo.said({}, r, kim, { do: "play", id: event.id }), "");
  const go = take("match");
  assert.deepEqual(go.map((x) => [x[1], x[2].duel.role, x[2].bots.length]), [[8, "host", 0], [7, "join", 0]]);
  assert.equal(go[0][2].duel.peers[0].key, go[1][2].duel.key);
  assert.equal(go[0][2].duel.peers[0].pid, 7);
  for (const [, pid, b] of go) assert.ok(P.clean("q:match", b), `the match of ${pid} travels`);
  const play = async (match, won) => {
    on["coop:queue-run"]({ match, kind: "join", playerId: 8 });
    assert.deepEqual(take("go").map((x) => x[1]), [7]);
    on["coop:queue-run"]({ match, kind: "joined", playerId: 7, name: "zen_rl" });
    assert.deepEqual(take("peer").map((x) => [x[1], x[2].pid, x[2].joined]), [[8, 7, true]]);
    on["coop:queue-run"]({ match, kind: "result", playerId: 8, won, score: won ? [2, 1] : [1, 4], ot: false, me: { goals: won ? 2 : 1 }, friends: { 7: { goals: won ? 1 : 4 } }, bots: [] });
    await new Promise((f) => setTimeout(f, 30));
  };
  await play(go[0][2].match, false);
  let out = sent.splice(0);
  const res = Object.fromEntries(out.filter((x) => x[0] === "result").map((x) => [x[1], x[2]]));
  assert.deepEqual([res[8].won, res[8].score, res[7].won, res[7].score], [false, [1, 4], true, [4, 1]]);
  assert.deepEqual([res[7].series.us, res[7].series.them, res[7].series.over], [1, 0, false]);
  const second = out.filter((x) => x[0] === "match");
  assert.equal(second.length, 2, "game 2 comes by itself");
  await play(second[0][2].match, false);
  const recaps = Object.fromEntries(sent.filter((x) => x[0] === "road:recap").map((x) => [x[1], x[2]]));
  assert.deepEqual([recaps[7].won, recaps[7].score, recaps[7].lines.find((l) => l.you).goals, recaps[7].place], [true, [2, 0], 8, undefined]);
  assert.deepEqual([recaps[8].won, recaps[8].place], [false, 16]);
  assert.equal(r.solo.done[0].name, "kim");
  assert.equal(solo.friendView({}, r, 7).mine[0].stage, "Quarterfinals");
  // gone offline between two games: the series stands and waits
  here.delete(7);
  assert.equal(solo.said({}, r, zen, { do: "play", id: event.id }), "offline");
});

/** one friend in a cup, with a co-op that only writes down what it is asked */
function alone(o = {}) {
  const people = [{ id: 7, name: "zen", age: 20 }], on = {}, sent = [], here = new Set([7]);
  const event = { id: "EU:1:1:Cup:1", title: "Cup #1", name: "Cup", tier: "G", mode: 1, region: "EU", prize: 100, filter: "Open", start: "2026-10-08", end: "2026-10-10", stages: ["Round of 16", "Quarterfinals", "Semifinals", "Grand Final"], bestOf: 3 };
  const rows = [...(o.user ? [team("user", 1200)] : []), Solo.guest(people[0], 1200)];
  const world = Array.from({ length: 16 - rows.length }, (_, i) => team("t" + i, 1100));
  // the two of them in one quarter, each against the world first
  const draw = B.create({ region: "EU", phases: [{ type: "ko", drawn: true }], teams: o.user ? [rows[0], world[0], rows[1], ...world.slice(1)] : [...rows, ...world] });
  const runs = { 7: { name: "zen", since: "2026-10-01", rounds: [], score: null, live: null, lines: {}, fail: "" } };
  const entries = o.user ? { [event.id]: { event, draw, roster: [], rounds: [], fixtureId: null, ...Circuit.where(draw, event) } } : {};
  const r = { day: "2026-10-08", since: "2026-10-01", region: "EU", name: "nova", entries, archive: [], duo: { people: {}, key: "k" }, solo: { cups: { [event.id]: { event, draw, runs } }, done: [], seq: 0 } };
  const svc = { queueMatch: (pid, b) => sent.push(["match", pid, b]), queueGo() {}, queuePeer() {}, sendResult: (pid, b) => sent.push(["result", pid, b]), roadTell() {} };
  const solo = Solo.makeSolo({
    ctx: { events: { on: (n, f) => (on[n] = f) }, ui: { push() {} }, game: { state: () => ({}), matchRunning: () => false, save() {}, get: () => null }, services: { has: () => false } },
    log: { info() {}, warn() {}, error: (e, x) => assert.fail(e + x) }, safe: (what, f) => f(), dataOf: () => ({ scene: r }),
    duo: { svc: () => svc, people: () => people, mmrOf: () => [1200], live: (pid) => ({ online: here.has(pid), inParty: here.has(pid) }) },
    members: () => [], botOf: () => ({ player: { name: "bot" } }), refresh() {}, allowed: () => people.length > 0, nextMs: 100000, silentMs: 100000, ...o,
  });
  const run = runs[7], play = () => solo.said({}, r, { id: 7, name: "zen" }, { do: "play", id: event.id });
  return { on, sent, here, people, event, draw, r, solo, run, play, result: (match) => on["coop:queue-run"]({ match, kind: "result", playerId: 7, won: true, score: [3, 0], ot: false, me: { goals: 3 }, bots: [] }) };
}

test("a friend whose hub is gone in the middle of a match holds nobody up; the result counts when it still comes", async () => {
  const c = alone({ awayMs: 40, lookMs: 10 });
  assert.equal(c.play(), "");
  const id = c.run.live.id;
  c.on["coop:queue-run"]({ match: id, kind: "stage", stage: "playing", playerId: 7 });
  await Duo.until(() => c.run.live, "still on while they are there");
  c.here.delete(7);
  await Duo.until(() => !c.run.live, "given up", 3000);
  assert.equal(c.run.fail, "offline");
  c.here.add(7);
  c.result(id);
  assert.deepEqual([c.run.score, c.run.live, c.run.fail], [[1, 0], null, ""]);
  c.result(id);
  assert.deepEqual(c.run.score, [1, 0], "counted once");
  c.on["core:stopping"]();
});

test("a match that was slow to answer still counts, but never one that something else has overtaken", async () => {
  const c = alone({ silentMs: 20 });
  c.play();
  let id = c.run.live.id;
  await Duo.until(() => !c.run.live, "no word");
  assert.equal(c.run.fail, "silent");
  c.on["coop:queue-run"]({ match: id, kind: "stage", stage: "kickoff", playerId: 7 });
  assert.equal(c.run.live?.id, id, "it goes on");
  c.result(id);
  assert.deepEqual(c.run.score, [1, 0]);
  // the next one is silent too, and the friend has it simulated meanwhile
  c.play();
  id = c.run.live.id;
  await Duo.until(() => !c.run.live, "no word again");
  assert.equal(c.solo.said({}, c.r, { id: 7, name: "zen" }, { do: "sim", id: c.event.id }), "");
  const now = () => JSON.stringify([c.run.rounds, c.run.score, c.run.live]);
  const was = now();
  c.result(id);
  assert.equal(now(), was);
  c.on["core:stopping"]();
});

test("the user waits for a friend who leaves the career: the cup is not lost with its last day", () => {
  const c = alone({ user: true }), en = c.r.entries[c.event.id];
  Circuit.report(c.draw, c.event, "user", true);
  Object.assign(en, Circuit.where(c.draw, c.event));
  assert.ok(en.waits, "the draw waits for zen");
  c.people.length = 0;
  c.solo.beforeDay({}, c.r, "2026-10-11");
  assert.ok(en.resume, "it can be played after the last day");
  c.on["core:stopping"]();
});

// ------------------------------------------------------------------ two hubs

const solo = async (duo) => (await duo.road())?.solo;
const say = async (duo, act, id) => duo.coop("roadSolo", { pair: (await duo.mate()).id, do: act, id });
const mine = async (duo, id) => (await solo(duo))?.mine.find((c) => c.id === id) || null;
const answers = (duo) => duo.pushes(duo.friend, "road").filter((m) => m.kind === "answer" && m.what === "solo");
/** the friend enters the first open 1v1 cup */
async function enterZen(duo, pick = (c) => c.length) {
  const list = await until(async () => (await solo(duo))?.open.filter((c) => c.start > duo.state().currentDate), "open 1v1 cups");
  const cup = list[0];
  assert.ok(pick(list));
  assert.equal((await say(duo, "enter", cup.id)).ok, true);
  await until(() => mine(duo, cup.id), "zen is entered");
  return cup;
}
const to = (duo, day) => { while (duo.state().currentDate < day) duo.advance(); };
/** the friend's own games on their PC: scores [zen, opponent] */
async function zenGames(duo, scores) {
  for (const [i, score] of scores.entries()) {
    await until(() => duo.rl.friend.coop?.role === "host" && duo.rl.friend.coop.phase === "playing", "zen's game " + (i + 1), 20000);
    await duo.wait(60);
    duo.rl.friend.finish(score, { zen_rl: { goals: score[0], score: 400 } });
    await until(() => !duo.rl.friend.coop, "the game is over");
  }
}
/** puts the two where the test needs them: their first match against each other (meet) or far apart */
function place(duo, id, meet) {
  const draw = duo.scene().solo.cups[id].draw, key = Solo.keyOf(duo.zen().id), pairs = draw.pairs;
  const at = (k) => pairs.findIndex((p) => p.includes(k));
  const put = (k, i, j) => { const a = at(k), b = pairs[a].indexOf(k), old = pairs[i][j]; pairs[a][b] = old; pairs[i][j] = k; };
  put("user", 0, 0);
  if (meet) put(key, 0, 1); else put(key, pairs.length - 1, 0);
  draw.alive = pairs.flat();
  const en = duo.scene().entries[id];
  Object.assign(en, Circuit.where(draw, en.event));
}
const play = (duo, id, how) => { const en = duo.scene().entries[id]; return duo.act("cup", { type: "play", how, eventId: id, round: en.rounds.length, stageIdx: en.stageIdx }); };

describe("a friend's own 1v1 cups", { concurrency: 3 }, () => {
it("enters by themselves, plays every game on their own PC, and the result, the recap and the news follow", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene();
    assert.equal(r.entries[cup.id], undefined, "the user is not in it, and was not asked");
    assert.equal((await duo.act("view")).scene.duo.asks.length, 0);
    assert.ok(duo.pushes(duo.host, "duoSolo").some((m) => m.kind === "enter" && m.name === "zen"));
    assert.equal(r.solo.cups[cup.id].draw.teams.filter((t) => t.human != null).length, 1);
    assert.equal((await say(duo, "play", cup.id)).ok, true);
    await until(() => answers(duo).some((m) => m.do === "play" && !m.yes && m.why === "day"), "not before its day");
    to(duo, cup.start);
    const c = await until(async () => { const x = await mine(duo, cup.id); return x?.due && x.opp ? x : null; }, "match day");
    assert.equal(c.vs, "scene");
    await say(duo, "play", cup.id);
    const need = Math.ceil(c.bestOf / 2);
    await zenGames(duo, Array.from({ length: need }, () => [4, 1]));
    const run = await until(() => { const x = r.solo.cups[cup.id].runs[duo.zen().id]; return x.rounds.length ? x : null; }, "the series counts");
    assert.deepEqual([run.rounds[0].won, run.rounds[0].score, run.rounds[0].opponent], [true, `${need}-0`, c.opp]);
    assert.equal(duo.rl.friend.cars.length, 1, "one bot, the opponent");
    assert.equal(duo.rl.friend.cars[0].name, c.opp);
    assert.equal(duo.rl.host.sent.filter((x) => x.cmd === "coop").length, 0, "the user's Rocket League had nothing to do with it");
    const rec = await until(async () => (await duo.mate()).roadRecap, "the recap");
    assert.deepEqual([rec.won, rec.opp, rec.lines.find((l) => l.you).goals], [true, c.opp, 4 * need]);
    const now = await until(async () => { const x = await mine(duo, cup.id); return x?.rounds.length ? x : null; }, "the next round");
    assert.ok(now.opp && now.opp !== c.opp);
    // lost now: out, on the list of what they played
    await say(duo, "play", cup.id);
    await zenGames(duo, Array.from({ length: need }, () => [0, 2]));
    await until(async () => (await solo(duo)).done.length, "out");
    assert.equal((await solo(duo)).done[0].place, 8);
    assert.equal(r.solo.cups[cup.id], undefined, "the cup is played to its end");
    assert.equal(r.archive.length, 0, "nothing of it is the user's");
  } finally {
    await duo.stop();
  }
});

it("both are in one draw: whoever is through waits, and the user can have the match simulated", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene();
    assert.equal((await duo.act("cup", { type: "register", eventId: cup.id })).ok, true);
    const draw = r.entries[cup.id].draw;
    assert.equal(draw, r.solo.cups[cup.id].draw, "one draw");
    assert.deepEqual(draw.teams.filter((t) => t.key === "user" || t.human != null).length, 2);
    assert.equal(new Set(draw.teams.map((t) => t.name.toLowerCase())).size, draw.teams.length, "nobody twice");
    to(duo, cup.start);
    place(duo, cup.id, false);
    // the user wins round after round until the draw needs zen
    const res = await duo.host.invoke("road-to-pro", "view");
    assert.ok(res.scene.soloCups[cup.id].people.some((p) => p.name === "zen" && p.next));
    r.mmr1 = 4000;
    assert.equal((await play(duo, cup.id, "sim")).won, true);
    const en = r.entries[cup.id];
    assert.deepEqual([en.waits, en.opponent], [["zen"], null]);
    const b = (await duo.act("view")).scene.board.mine.find((m) => m.id === cup.id);
    assert.deepEqual([b.ready, b.waits], [false, ["zen"]]);
    assert.equal((await play(duo, cup.id, "sim")).ok, false, "nothing to play yet");
    assert.equal((await play(duo, cup.id, "rl")).ok, false);
    const go = await duo.act("cup", { type: "goOn", eventId: cup.id });
    assert.deepEqual([go.ok, go.names], [true, ["zen"]]);
    assert.ok(en.opponent && !en.waits, "on to the next round");
    assert.equal(en.label, "Quarterfinals");
  } finally {
    await duo.stop();
  }
});

it("they meet: the user's match has the friend on orange, both hubs get their own side of it", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene();
    await duo.act("cup", { type: "register", eventId: cup.id });
    to(duo, cup.start);
    place(duo, cup.id, true);
    duo.host.services.get("road-to-pro");
    await duo.act("duo", { type: "read" }); // the friend sees the draw as it is now
    const c = await until(async () => { const x = await mine(duo, cup.id); return x?.vs === "host" ? x : null; }, "against the host");
    assert.equal(c.opp, "nova");
    assert.equal((await say(duo, "sim", cup.id)).ok, true);
    await until(() => answers(duo).some((m) => m.do === "sim" && m.why === "host"), "never over the user's head");
    // "let's play" is a suggestion here: the match is the user's too
    await duo.coop("roadAsk", { pair: (await duo.mate()).id, what: "cup", id: cup.id });
    const ask = await until(async () => (await duo.act("view")).scene.duo.asks[0], "the suggestion");
    const started = await duo.act("duo", { type: "answer", key: ask.key, yes: true });
    assert.equal(started.ok, true, JSON.stringify(started));
    const need = Math.ceil(c.bestOf / 2);
    for (let i = 0; i < need; i++) {
      await until(() => duo.rl.host.coop?.phase === "playing" && duo.host.services.get("coop").running()?.stage === "playing", "game on");
      const hosted = duo.rl.host.sent.filter((x) => x.cmd === "coop" && x.action === "host").at(-1);
      assert.deepEqual([hosted.teamSize, hosted.humans, hosted.orangeHumans], [1, 2, 1]);
      duo.rl.host.cars = [];
      duo.host.events.emit("bm:coop-result", { match: duo.rl.host.coop.match, blue: 1, orange: 3, overtime: false, players: [{ name: "nova_rl", team: 0, bot: false, goals: 1, score: 200 }, { name: "zen_rl", team: 1, bot: false, goals: 3, score: 500 }] });
      await duo.wait(40);
    }
    await until(() => !r.entries[cup.id], "the user is out");
    assert.equal(r.archive[0].eventId, cup.id);
    assert.equal(r.archive[0].rounds[0].opponent, "zen");
    assert.equal(r.archive[0].result.champion, null, "the cup goes on without the user");
    assert.equal(r.archive[0].result.points.place, 16);
    assert.equal(r.life.rivals["team:zen"], undefined, "a friend is no rival of the scene");
    assert.deepEqual(r.duo.vs[duo.zen().id], { w: 0, l: 1 });
    assert.equal(r.duo.series, 0, "nothing you two did together");
    const rec = await until(async () => { const x = (await duo.mate()).roadRecap; return x?.opp === "nova" ? x : null; }, "zen's recap");
    assert.deepEqual([rec.won, rec.score, rec.lines.find((l) => l.you).goals, rec.lines.find((l) => l.host).goals], [true, [need, 0], 3 * need, need]);
    const next = await until(async () => { const x = await mine(duo, cup.id); return x?.rounds.length ? x : null; }, "zen goes on");
    assert.equal(next.vs, "scene");
    // zen simulates the rest: the cup ends, and the user's report learns who won
    for (let i = 0; i < 4 && r.solo.cups[cup.id]; i++) {
      const n = answers(duo).length;
      await say(duo, "sim", cup.id);
      await until(() => answers(duo).length > n, "simulated");
    }
    assert.equal(r.solo.cups[cup.id], undefined);
    assert.ok(r.archive[0].result.champion);
  } finally {
    await duo.stop();
  }
});

it("days that pass hold nobody up, and a save keeps one draw", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene(), id = cup.id;
    await duo.act("cup", { type: "register", eventId: id });
    to(duo, cup.start);
    place(duo, id, false);
    r.mmr1 = 4000;
    await play(duo, id, "sim");
    assert.deepEqual(r.entries[id].waits, ["zen"]);
    // saved and loaded: the entry and the friend's cup hold the same draw again
    r.entries = JSON.parse(JSON.stringify(r.entries));
    assert.notEqual(r.entries[id].draw, r.solo.cups[id].draw);
    duo.host.events.emit("game:career-loaded", { state: duo.state(), type: "player" });
    assert.equal(r.entries[id].draw, r.solo.cups[id].draw);
    // the night passes: zen's match was simulated, the user has an opponent
    r.solo.cups[id].draw.teams.find((t) => t.human != null).mmr = 4000;
    duo.advance();
    assert.ok(r.entries[id].opponent && !r.entries[id].waits);
    assert.equal(r.solo.cups[id].runs[duo.zen().id].rounds.length, 1);
    // the last day goes by while the draw waits for zen: the user's cup is not lost, the semifinal can still be played
    to(duo, cup.end);
    await play(duo, id, "sim");
    assert.deepEqual(r.entries[id].waits, ["zen"]);
    duo.advance();
    assert.ok(r.entries[id]?.resume && r.entries[id].opponent, "still in it after the last day");
    assert.equal(r.entries[id].label, "Semifinals");
    assert.equal((await play(duo, id, "sim")).ok, true);
    to(duo, require("../core/plugins/road-to-pro/logic").addDays(cup.end, 5));
    assert.equal(r.solo.cups[id], undefined, "nothing is left open");
    assert.equal(r.entries[id], undefined);
    assert.equal(r.solo.done.length, 1);
  } finally {
    await duo.stop();
  }
});

it("withdrawing, a second cup on one day, a cup that has begun, and a friend who leaves", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene(), id = cup.id;
    assert.ok(!(await solo(duo)).open.some((c) => c.start === cup.start), "one cup a day");
    await say(duo, "leave", id);
    await until(async () => (await solo(duo)).open.some((c) => c.id === id), "open again");
    assert.equal(r.solo.cups[id], undefined);
    // entered by both, then the user withdraws: the friend stays in a full field
    await say(duo, "enter", id);
    await until(() => mine(duo, id), "in again");
    await duo.act("cup", { type: "register", eventId: id });
    const v = (await duo.act("view")).scene;
    assert.equal((await duo.act("plan", { type: "withdraw", id, version: v.lifeVersion })).ok, true);
    const draw = r.solo.cups[id].draw;
    assert.ok(!draw.teams.some((t) => t.key === "user") && draw.teams.length >= 16);
    to(duo, cup.start);
    await say(duo, "sim", id);
    await until(() => r.solo.done.length || r.solo.cups[id].runs[duo.zen().id].rounds.length, "played");
    // the user cannot join a cup that has begun
    delete r.completed[id];
    if (r.solo.cups[id]) assert.equal((await duo.act("cup", { type: "register", eventId: id })).ok, false);
    // gone from the career: the world plays the rest
    delete duo.zen().rlcCoop;
    duo.advance();
    assert.equal(r.solo.cups[id], undefined);
  } finally {
    await duo.stop();
  }
});

it("a match with a friend that is called off, or left, does not leave anybody \"in a match\"", async () => {
  const duo = await Duo.start();
  try {
    const pid = duo.zen().id, host = duo.host.services.get("coop"), friend = duo.friend.services.get("coop");
    const spec = { mode: 1, kind: "cup", label: "Cup", seconds: 300, diff: {}, bots: [], view: null };
    const tie = { link: "a1b2c3d4e5f6", key: "ab".repeat(32) };
    // it was to join another friend's game, and that one did not come about
    host.queueMatch(pid, { ...spec, match: "rc1xabc", duel: { role: "join", ...tie, team: 1, server: 99 } });
    await until(() => duo.friend.services.get("coop").queueEnter(2) === false, "a match is on its way");
    host.queueGo(pid, { match: "rc1xabc", stop: true });
    await until(() => friend.queueEnter(2), "free to search again");
    friend.queueLeave();
  } finally {
    await duo.stop();
  }
});

it("a match of their own that the friend walks out of is over, with Rocket League still open", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene(), id = cup.id, run = () => r.solo.cups[id].runs[duo.zen().id];
    to(duo, cup.start);
    await until(async () => (await mine(duo, id))?.due, "match day");
    await say(duo, "play", id);
    await until(() => duo.rl.friend.coop?.phase === "playing" && run().live, "on");
    await duo.wait(100);
    duo.rl.friend.coop.phase = "left";
    await until(() => !run().live, "the host hears of it", 30000);
    assert.equal(run().fail, "left");
    assert.equal(await until(async () => (await say(duo, "play", id)).ok, "and they can play again"), true);
  } finally {
    await duo.stop();
  }
});

it("a match that does not come about leaves the friend free to try again", async () => {
  const duo = await Duo.start();
  try {
    const cup = await enterZen(duo), r = duo.scene(), id = cup.id;
    to(duo, cup.start);
    await until(async () => (await mine(duo, id))?.due, "match day");
    // pressed twice, before the first match has reached their hub: one match, and it is the one that counts
    await Promise.all([say(duo, "play", id), say(duo, "play", id)]);
    await until(() => duo.rl.friend.coop?.phase === "playing", "on");
    assert.equal(duo.rl.friend.sent.filter((x) => x.cmd === "coop" && x.action === "host").length, 1);
    assert.equal((await say(duo, "play", id)).error, "busy", "not twice");
    const run = () => r.solo.cups[id].runs[duo.zen().id];
    assert.ok(run().live);
    // one game is won, then the hub of the friend says it is over (Rocket League was closed)
    await duo.wait(60);
    duo.rl.friend.finish([2, 0], { zen_rl: { goals: 2 } });
    await until(() => run().score, "one game counts");
    assert.deepEqual(run().score, [1, 0]);
    await until(() => run().live, "the next game comes by itself", 15000);
    duo.host.events.emit("coop:queue-run", { match: run().live.id, kind: "failed", why: "closed", playerId: duo.zen().id });
    assert.equal(run().live, null);
    assert.deepEqual(run().score, [1, 0], "the score stays");
    const c = await until(async () => { const x = await mine(duo, id); return x?.fail ? x : null; }, "the reason");
    assert.deepEqual([c.fail, c.score, c.live], ["closed", [1, 0], ""]);
    // a result of a match nobody waits for any more changes nothing
    duo.host.events.emit("coop:queue-run", { match: "rc99", kind: "result", won: true, score: [3, 0], playerId: duo.zen().id });
    assert.deepEqual(run().score, [1, 0]);
  } finally {
    await duo.stop();
  }
});

it("both windows, in German and English: entering, waiting, meeting, the results", async () => {
  const duo = await Duo.start();
  try {
    const r = duo.scene(), lab = { state: duo.state, view: () => duo.act("view"), act: duo.act };
    const friendPage = async (lang, run) => {
      const f = friendWindow(duo, lang);
      try {
        await f.refresh();
        byKey(f.page(), "coop/road/view/solo")[0].click();
        const page = text(f.page());
        clean(`friend ${lang}`, page);
        await run(page, f);
      } finally {
        f.close();
      }
    };
    const hostPage = async (lang, id, run) => {
      const w = await open(lab, lang);
      try {
        w.road.showCup(id, "cups");
        const page = w.show("cups");
        clean(`host ${lang}`, page);
        await run(page, w);
      } finally {
        w.close();
      }
    };
    await until(async () => (await solo(duo))?.open.length, "open cups");
    for (const lang of ["de", "en"]) await friendPage(lang, (page) => assert.match(page, lang === "de" ? /Dein eigener 1v1-Cup.*Offene Cups.*Anmelden/ : /A 1v1 cup of your own.*Open cups.*Enter/));
    // one click enters
    const cup = (await solo(duo)).open.find((c) => c.start > duo.state().currentDate), id = cup.id;
    await friendPage("en", async (_p, f) => {
      byKey(f.page(), "coop/solo/enter/" + id)[0].click();
      await until(() => r.solo?.cups[id], "entered by the click");
    });
    for (const lang of ["de", "en"]) await hostPage(lang, id, (page) => assert.ok(page.includes(lang === "de" ? "zen ist auch angemeldet" : "zen is entered too"), page));
    await duo.act("cup", { type: "register", eventId: id });
    to(duo, cup.start);
    place(duo, id, true);
    await duo.act("duo", { type: "read" });
    await until(async () => (await mine(duo, id))?.vs === "host", "they meet");
    for (const lang of ["de", "en"]) {
      await friendPage(lang, (page, f) => {
        assert.match(page, lang === "de" ? /Du triffst auf nova/ : /You meet nova/);
        assert.equal(byKey(f.page(), "coop/solo/sim").length, 0);
        assert.equal(byKey(f.page(), "coop/solo/ask").length, 1);
      });
      await hostPage(lang, id, (page) => assert.ok(page.includes(lang === "de" ? "zen spielt selbst gegen dich" : "zen plays against you in person"), page));
    }
    // apart: the user is through and waits
    place(duo, id, false);
    r.mmr1 = 4000;
    await play(duo, id, "sim");
    await duo.act("duo", { type: "read" });
    for (const lang of ["de", "en"]) await hostPage(lang, id, async (page, w) => {
      assert.match(page, lang === "de" ? /Du bist eine Runde weiter.*wartet auf zen.*Simulieren und weiter/ : /You are through to the next round.*waits for zen.*Simulate and go on/);
      // who plays whom stands behind "More" (and in the bracket)
      await w.press("rp/cup/more");
      assert.match(w.show("cups"), lang === "de" ? /Diese Runde/ : /This round/);
      await w.press("rp/cup/back");
    });
    await until(async () => (await mine(duo, id))?.vs === "scene", "the friend's own match");
    await friendPage("en", (page, f) => {
      assert.match(page, /You play on your own PC/);
      assert.equal(byKey(f.page(), "coop/solo/play").length, 1);
    });
    await hostPage("en", id, async (_p, w) => {
      await w.press("rp/cup/goon");
      await until(() => !r.entries[id]?.waits, "goes on");
    });
    to(duo, require("../core/plugins/road-to-pro/logic").addDays(cup.end, 4));
    await until(async () => (await solo(duo)).done.length, "played");
    for (const lang of ["de", "en"]) await friendPage(lang, (page) => assert.match(page, lang === "de" ? /Gespielt/ : /Played/));
    // what the friend is told
    const f = friendWindow(duo, "en");
    try {
      await f.refresh();
      const pair = (await duo.mate()).id;
      f.on.road({ kind: "answer", what: "solo", do: "enter", yes: false, why: "day", id: pair, name: "nova" });
      f.on.road({ kind: "answer", what: "solo", do: "play", yes: false, why: "day", id: pair, name: "nova" });
      f.on.road({ kind: "answer", what: "solo", do: "leave", yes: true, id: pair, name: "nova" });
      f.on.road({ kind: "news", what: "solo", x: "Cup #1", id: pair, name: "nova" });
      assert.deepEqual(f.toasts, ["You already play a cup on that day.", "The cup has not begun yet.", "You have withdrawn."]);
      assert.equal(f.notes[0].title, "Your 1v1 cup: you can play");
    } finally {
      f.close();
    }
  } finally {
    await duo.stop();
  }
});
});
