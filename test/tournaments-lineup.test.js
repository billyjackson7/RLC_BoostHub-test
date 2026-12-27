"use strict";

// Who plays a 1v1 or 2v2 (core/plugins/tournaments/lineup.js): the own choice for a tournament, and the pairs of two
// clubs in the RLCS 2v2 (issue 111). And the club with the number 0, which the bracket took for "not known yet" (113).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const LINE = require("../core/plugins/tournaments/lineup");

const player = (id, teamId, rating, o) => ({ id, teamId, name: "P" + id, rating, form: 0, ...o });
function career(o = {}) {
  const teams = [
    { id: 0, name: "Zero", region: "eu", playerIds: [1, 2, 3] },
    { id: 1, name: "One", region: "eu", playerIds: [4, 5, 6] },
    { id: 2, name: "Two", region: "eu", playerIds: [7, 8, 9, 10] },
    { id: 3, name: "Far", region: "na", playerIds: [11, 12, 13] },
    { id: 90, name: "France", region: "eu", national: true, playerIds: [1, 4, 7] },
  ];
  const players = [90, 88, 87, 85, 84, 83, 80, 79, 78, 77, 95, 94, 93].map((r, i) => player(i + 1, teams.findIndex((t) => t.playerIds.includes(i + 1)), r));
  return { mode: "manager", userTeamId: 0, userPlayerId: null, teams, players, ...o };
}
const rating = (p) => Number(p.rating) || 0;
const cup = (o) => ({ id: "c", status: "announced", cfg: { teamSize: 2 }, invites: [{ teamId: 0, status: "accepted" }], ...o });

test("RLCS 2v2: whoever is left over pairs up with somebody of another club of the region", () => {
  const s = career();
  const duos = [[1, 2], [4, 5], [7, 8]];
  const all = LINE.withMixed(s, duos, "eu", new Set(), rating);
  assert.deepEqual(all, [[1, 2], [3, 6], [4, 5], [7, 8]], "the strongest first; 9 and 10 are of one club and stay at home");
  assert.deepEqual(duos.length, 3, "the game's own list stays as it was");
  // whoever is entered already, has stopped, is the user or a friend's player is in no pair
  s.players[2].retired = true;
  assert.deepEqual(LINE.withMixed(s, duos, "eu", new Set(), rating), [[1, 2], [4, 5], [6, 9], [7, 8]]);
  assert.deepEqual(LINE.withMixed(s, duos, "eu", new Set([6]), rating).length, 3);
  s.players[5].rlcCoop = "friend";
  assert.deepEqual(LINE.withMixed(s, duos, "eu", new Set(), rating).length, 3);
});

test("own line-up: a manager chooses until the tournament starts, a player only his partner", () => {
  const s = career();
  const t = cup();
  const v = LINE.pickView(s, t, [1, 2]);
  assert.deepEqual([v.size, v.open, v.players.map((p) => [p.id, p.in])], [2, true, [[1, true], [2, true], [3, false]]]);
  assert.equal(LINE.setPick(s, t, [3, 1]), "");
  assert.deepEqual(t.cfg.lineup, [3, 1]);
  for (const bad of [[3], [3, 3], [3, 4], [1, 2, 3], null]) assert.equal(LINE.setPick(s, t, bad), "players");
  assert.deepEqual(t.cfg.lineup, [3, 1], "a wrong choice changes nothing");
  t.status = "running";
  assert.equal(LINE.setPick(s, t, [1, 2]), "started");
  assert.equal(LINE.pickView(s, t, [3, 1]).open, false);
  // a player career: he plays himself
  const p = career({ mode: "player", userPlayerId: 3 });
  const own = cup();
  assert.equal(LINE.setPick(p, own, [2]), "");
  assert.deepEqual(own.cfg.lineup, [3, 2]);
  assert.equal(LINE.pickView(p, cup({ cfg: { teamSize: 1 } }), [3]).open, false, "nobody to choose in a 1v1");
});

test("own line-up: not in a 3v3, with drafted players or nations, or without an invitation", () => {
  const s = career();
  for (const t of [cup({ cfg: { teamSize: 3 } }), cup({ mixed: {} }), cup({ cfg: { teamSize: 2, nations: true } }), cup({ invites: [] }), cup({ invites: [{ teamId: 0, status: "declined" }] }), cup({ status: "done" }), null]) {
    assert.equal(LINE.pickView(s, t, []), null);
    assert.equal(LINE.setPick(s, t, [1, 2]), "gone");
  }
});

test("bracket: the club with the number 0 is a club (issue 113)", () => {
  const ui = fs.readFileSync(path.join(__dirname, "..", "core", "plugins", "tournaments", "ui.js"), "utf8");
  assert.match(ui, /const known = id != null && id >= 0;/);
  assert.doesNotMatch(ui, /\bs\.[ab] > 0\b|!\w*\.?setup\.hostTeamId|!st\.hostTeamId/);
});
