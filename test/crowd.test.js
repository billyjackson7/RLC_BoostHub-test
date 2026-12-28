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
