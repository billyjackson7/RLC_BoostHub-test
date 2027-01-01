"use strict";
// The crowd at LAN events (issue 128): which matches have one, and what our BakkesMod plugin is told.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadMain } = require("../sdk/testing");
const { atLan } = require("../core/plugins/crowd/rules");

const DIR = path.join(__dirname, "..", "core", "plugins", "crowd");
const FIXTURES = [
  { id: 1, eventId: 10 },
  { id: 2, eventId: 11 },
  { id: 3, kickoff: true, rlcRanked: true },
  { id: 4, kickoff: true },
  { id: 5, rlcEvent: { owner: "tournaments", lan: true } },
];
function hub(settings) {
  const main = loadMain(DIR);
  const state = main.newCareer({ currentDate: "2026-03-10" });
  state.events = [{ id: 10, kind: "major" }, { id: 11, kind: "open" }];
  state.fixtures = FIXTURES.map((f) => ({ ...f }));
  const sent = [];
  main.services.set("bm-plugin", { send: (cmd, p) => (sent.push([cmd, p.match, p.volume]), true) });
  for (const [k, v] of Object.entries(settings)) main.ctx.settings.set(k, v);
  return { main, state, sent, play: (id) => main.ctx.events.emit("game:match-starting", { state, args: [id] }) };
}

test("LAN: Majors, Worlds, the EWC and tournaments in a venue; never online, ranked, a trial or Kick Off", () => {
  for (const kind of ["major", "worlds", "worldcup"]) assert.equal(atLan({}, { kind }), true, kind);
  for (const kind of ["open", "lcq", "regional", undefined]) assert.equal(atLan({}, { kind }), false, String(kind));
  assert.equal(atLan({ stage: "final" }, { kind: "open" }), false, "the final of an online cup is online");
  assert.equal(atLan({ rlcEvent: { owner: "ewc", arena: "worlds" } }), true);
  assert.equal(atLan({ rlcEvent: { owner: "ewc", arena: "open" } }), false, "the EWC's qualifier");
  assert.equal(atLan({ rlcEvent: { owner: "tournaments", lan: true } }), true);
  assert.equal(atLan({ rlcEvent: { owner: "tournaments" } }), false);
  assert.equal(atLan({ rlcRoadCup: { official: true, tier: "S" } }), true);
  assert.equal(atLan({ rlcRoadCup: { official: false, tier: "S" } }), false);
  for (const f of [{ rlcRanked: {} }, { rlcSixMans: {} }, { rlcShow: {} }, { rlcTrial: {} }, { kickoff: true }]) assert.equal(atLan(f, { kind: "major" }), false);
  assert.equal(atLan(null, null), false);
});

test("off by default: nothing is ever sent", () => {
  const h = hub({});
  for (const f of FIXTURES) h.play(f.id);
  assert.deepEqual(h.sent, []);
});

test("louder: only the matches at a LAN; the next other one goes back once", () => {
  const h = hub({ mode: "louder" });
  for (const id of [2, 1, 5, 2, 3, 2]) h.play(id);
  assert.deepEqual(h.sent, [["crowd", 1, 125], ["crowd", 5, 125], ["crowd", 2, -1]]);
});

test("only there: online and ranked are silent, Kick Off stays as in Rocket League; a change is heard in the match", () => {
  const h = hub({ mode: "only", volume: 200 });
  for (const id of [2, 3, 1]) h.play(id);
  assert.deepEqual(h.sent, [["crowd", 2, 0], ["crowd", 3, 0], ["crowd", 1, 200]]);
  h.main.ctx.game.matchRunning = () => true;
  h.main.ctx.settings.set("volume", 75);
  assert.deepEqual(h.sent.at(-1), ["crowd", 1, 75]);
  h.main.ctx.settings.set("mode", "off");
  assert.deepEqual(h.sent.at(-1), ["crowd", 1, -1]);
  h.play(4);
  assert.equal(h.sent.length, 5);
});

const T = require("../core/plugins/crowd/techpause");
test("technical pause: rare, 10 to 30 seconds, and only names where there are some", () => {
  let seed = 5;
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  let n = 0;
  for (let i = 0; i < 20000; i++) {
    const x = T.roll(rand, ["A", "B"]);
    if (!x) continue;
    n++;
    assert.ok(x.seconds >= 10 && x.seconds <= 30);
  }
  assert.ok(n > 300 && n < 500, String(n));
  for (let i = 0; i < 300; i++) assert.ok(!T.roll(rand, [], 1).reason.who);
  assert.equal(new Set(T.chat(rand).map((x) => x.en)).size, 5);
});
test("technical pause: off nothing is held; on the kickoff waits, the panel goes when somebody presses, a match that never came leaves no hold", () => {
  const { main, state } = hub({});
  const sent = [];
  main.services.set("bm-plugin", { send: (cmd, p) => (sent.push([cmd, p]), true) });
  main.ctx.settings.set("techPause", false);
  state.teams = [];
  state.players = [];
  const play = (id) => main.ctx.events.emit("game:match-starting", { state, args: [id] });
  const add = () => state.fixtures.push({ id: 100 + state.fixtures.length, eventId: 10 });
  for (let i = 0; i < 400; i++) add();
  for (const f of state.fixtures) play(f.id);
  assert.equal(sent.length, 0, "switched off");
  main.ctx.settings.set("techPause", true);
  let hit = null;
  for (const f of state.fixtures) {
    play(f.id);
    const x = sent.find(([c, p]) => c === "hold-kickoff" && p.on);
    if (x) {
      hit = x[1];
      break;
    }
  }
  assert.ok(hit && hit.timeout >= 10 && hit.timeout <= 30);
  main.ctx.events.emit("bm:kickoff-held", { match: hit.match });
  assert.match(main.rl.panels().tech.title, /Techni/);
  main.ctx.events.emit("bm:kickoff-released", {});
  assert.equal(main.rl.panels().tech, undefined);
  sent.length = 0;
  play(hit.match);
  play(2);
  assert.deepEqual(sent.filter(([c]) => c === "hold-kickoff").map(([, p]) => p.on), [true, false]);
});
