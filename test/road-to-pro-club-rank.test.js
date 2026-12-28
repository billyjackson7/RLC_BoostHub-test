"use strict";

// Road to Pro: a contract with a big club brings Rank S in 6Mans (issue 125). The rule alone (pro.js), then whole
// careers with the real plugins: signing for a big and for a small club, a career that is at a big club already, a
// transfer, leaving the club, and the days after it.

const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");
const Pro = require("../core/plugins/road-to-pro/pro");
const SixMans = require("../core/plugins/road-to-pro/sixmans");

const six = (over = {}) => ({ ...SixMans.createSixMansState(1500, "2026-10-01"), rank: "B", peakRank: "B", points: 1080, wins: 4, losses: 2, streak: 2, ...over });
const scene = (over = {}) => ({ region: "EU", club: "Karmine Corp", six: six(), ...over });
const power = (place, ovr = 82, key = "EU:karmine corp") => ({ of: { [key]: [place * 3, place, null, null, ovr] } });

test("club rank: only one of the region's strongest clubs, with pros in it, counts as big", () => {
  assert.equal(Pro.bigClub(scene(), power(24)), true);
  assert.equal(Pro.bigClub(scene(), power(25)), false, "a small club of a big region");
  assert.equal(Pro.bigClub(scene(), power(5, 71)), false, "high up in a thin region, but no pros");
  assert.equal(Pro.bigClub(scene({ region: "OCE" }), power(13, 82, "OCE:karmine corp")), false);
  assert.equal(Pro.bigClub(scene({ region: "OCE" }), power(12, 82, "OCE:karmine corp")), true);
  assert.equal(Pro.bigClub(scene({ club: null, teamName: "Karmine Corp" }), power(1)), false, "a team without a club");
  assert.equal(Pro.bigClub(scene(), null), false);
});

test("club rank: Rank S once per contract, never down, it holds there and is a rank like any other afterwards", () => {
  const r = scene();
  r.six.ranks = { "p:7": "C", "p:8": "S" };
  r.six.table = { C: { "p:7": { id: "p:7" } } };
  assert.equal(Pro.clubRank(r, power(3), [7, 8, 9]), true);
  assert.deepEqual([r.six.rank, r.six.peakRank, r.six.points, r.six.wins, r.six.floor], ["S", "S", 1000, 0, "S"]);
  assert.deepEqual(r.six.ranks, { "p:7": "S", "p:8": "S", "p:9": "S" }, "who came with you as well");
  assert.deepEqual(r.six.table.C, {}, "no row left in the old table");
  assert.equal(Pro.clubRank(r, power(3)), false, "once");
  const lose = (n) => {
    for (let i = 0; i < n; i++) SixMans.guestSeries(r.six, { id: "x" + i, won: false, myGames: 0, oppGames: 3, date: "2027-01-01" });
  };
  lose(20);
  assert.equal(r.six.rank, "S", "not lost while the contract runs");
  r.club = null;
  Pro.floor(r);
  assert.equal(r.six.rank, "S", "leaving the club takes nothing away");
  r.six.points = 1000;
  lose(7);
  assert.equal(r.six.rank, "X", "but from then on it has to be held");
  // back at the same club: a new contract
  r.club = "Karmine Corp";
  assert.equal(r.six.contract, null, "the old contract is over");
  assert.equal(Pro.clubRank(r, power(3)), true);
  assert.equal(r.six.rank, "S");
});

test("club rank: a small club changes nothing, a running series is finished first, a Rank S that was won stays as it is", () => {
  const small = scene(), before = JSON.stringify(small);
  assert.equal(Pro.clubRank(small, power(60)), false);
  assert.equal(JSON.stringify(small), before);
  const busy = scene({ six: six({ lobby: { id: "l", fixtureId: 5, blue: [], orange: [] } }) });
  assert.equal(Pro.clubRank(busy, power(3)), false);
  assert.equal(busy.six.rank, "B");
  busy.six.lobby = null;
  assert.equal(Pro.clubRank(busy, power(3)), true, "the day after");
  const won = scene({ six: six({ rank: "S", peakRank: "S", points: 1090 }) });
  assert.equal(Pro.clubRank(won, power(3)), false, "no news");
  assert.deepEqual([won.six.points, won.six.wins, won.six.given, won.six.floor], [1090, 4, undefined, "S"]);
});

const offer = (lab, name, over = {}) => {
  const c = lab.state().teams.find((t) => t.name === name);
  for (const k of Object.keys(lab.scene().entries)) delete lab.scene().entries[k];
  lab.data().offer = { id: 900, clubId: c.id, club: name, role: "starter", wage: 900, seasons: 2, expires: "2099-01-01", evalOvr: 74, ...over };
  return c;
};
const posts = (lab) => lab.scene().feed.filter((m) => /promoted to 6Mans Rank S/.test(m.text));

test("club rank: signing for a big club moves you up at once, with one message; it lasts through the weeks and a free agency", async () => {
  const lab = await Lab.start();
  try {
    lab.advance(2);
    const was = lab.scene().six.rank;
    assert.notEqual(was, "S");
    offer(lab, "Northgate");
    assert.equal((await lab.act("sign")).ok, true);
    const r = lab.scene();
    assert.equal(r.six.rank, "S", `${was} -> S on the day of the signing`);
    assert.equal(posts(lab).length, 1);
    assert.match(posts(lab)[0].text, /plays for Northgate/);
    const v = await lab.view();
    assert.equal(v.scene.six.rank, "S");
    assert.ok(v.scene.sixLeaderboard.some((x) => x.isUser), "on the table of Rank S");
    lab.advance(40);
    assert.equal(lab.scene().six.rank, "S");
    assert.ok(!/Ranked Demon/.test(lab.scene().standing.formTag || ""), "the scene does not take you for somebody who won it");
    // a lobby in Rank S can be found and played
    const q = await lab.act("sixmans", { type: "queue" });
    assert.equal(q.ok, true, JSON.stringify(q));
    assert.equal(q.lobby.rank, "S");
    const s = lab.state();
    s.freeAgency = { from: s.userTeamId, on: s.currentDate, listed: false, offers: [] };
    lab.scene().six.lobby = null;
    assert.equal((await lab.act("goFree")).ok, true);
    lab.advance(3);
    assert.deepEqual([lab.scene().club, lab.scene().six.rank, lab.scene().six.floor], [null, "S", null], "without a club: the rank stays, nothing holds it");
    assert.equal(lab.scene().feed.filter((m) => /promoted to 6Mans Rank S/.test(m.text)).length <= 1, true, "told once");
  } finally {
    lab.stop();
  }
});

test("club rank: a small club brings nothing; the transfer from there to a big one does, on the next day", async () => {
  const lab = await Lab.start();
  try {
    lab.advance(2);
    const was = lab.scene().six.rank;
    offer(lab, "Quarry Street");
    assert.equal((await lab.act("sign")).ok, true);
    lab.advance(5);
    assert.deepEqual([lab.scene().six.rank, posts(lab).length], [was, 0], "a small org");
    const s = lab.state(), to = s.teams.find((t) => t.name === "Atlas Union");
    s.freeAgency = { from: s.userTeamId, on: s.currentDate, listed: false, offers: [{ id: 1, clubId: to.id, role: "starter", wage: 900, seasons: 2 }] };
    lab.game.run("joinFreeAgentClub(state, 1)"); // the game's own transfer: the road only sees another club
    lab.advance(1);
    assert.deepEqual([lab.scene().club, lab.scene().six.rank, posts(lab).length], ["Atlas Union", "S", 1]);
  } finally {
    lab.stop();
  }
});

test("club rank: a career from before that is at a big club already gets it with its next day; one on the road does not", async () => {
  const lab = await Lab.start();
  try {
    lab.advance(3);
    const was = lab.scene().six.rank;
    offer(lab, "Riverside RL");
    assert.equal((await lab.act("sign")).ok, true);
    // as the save of an older version has it
    const old = lab.scene().six;
    Object.assign(old, { rank: "B", peakRank: "B", floor: null });
    delete old.contract;
    delete old.given;
    const again = Lab.reload(lab);
    assert.equal(again.scene().six.rank, "B", "loading alone changes nothing");
    again.advance(1);
    assert.equal(again.scene().six.rank, "S");
    again.stop();
    const free = await Lab.start();
    free.advance(8);
    assert.equal(free.scene().six.rank, was);
    assert.equal("contract" in free.scene().six && free.scene().six.contract != null, false);
    free.stop();
  } finally {
    lab.stop();
  }
});
