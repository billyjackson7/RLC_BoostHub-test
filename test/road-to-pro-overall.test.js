"use strict";
// Road to Pro: the overall of the people in the user's team (core/plugins/road-to-pro/overall.js). A co-op friend and a
// free agent of the career both stood at 92 (Discord, 1ocal, 2026-12-27).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Lab = require("./fixtures/road-lab");
const Duo = require("./fixtures/road-duo");
const Overall = require("../core/plugins/road-to-pro/overall");
const { tempDir } = require("./fixtures/temp");

const TOP = { mmr1: 1500, mmr2: 2100, mmr3: 2000 }; // a Supersonic Legend: from here on everybody was a 92
/** the team into the save, as at every opening of the career */
const sync = (lab) => lab.kernel.events.emit("game:career-loaded", { state: lab.state(), type: "player" });
const byName = (lab, name) => lab.state().players.find((p) => p.name === name);
/** a player of the career into the user's team, the way the Discord page does it */
function recruit(lab, name) {
  const p = byName(lab, name), r = lab.scene();
  r.friends.push(name);
  r.contacts.push({ id: "p:" + p.id, playerId: p.id, name, ...TOP, mmr: TOP.mmr2, pro: false });
  r.stack.push(name);
  sync(lab);
  return p;
}

test("a free agent of the career keeps his own overall in the team, whatever his MMR", async () => {
  const lab = await Lab.start({ start: TOP });
  try {
    const p = byName(lab, "mirow"), own = p.rating;
    assert.equal(own, 58);
    recruit(lab, "mirow");
    assert.equal(p.teamId, lab.state().userTeamId, "he is in the team");
    assert.equal(p.rating, own);
    assert.ok(!p.rlcDiscordFriend, "he stays a player of the career, nobody of the community");
    lab.advance(10);
    assert.equal(p.rating, own, "and no day changes it");
    // what he learns is his: the old rule wrote over it every day
    p.rating = 61;
    lab.advance(2);
    assert.equal(p.rating, 61);
  } finally {
    lab.stop();
  }
});

test("somebody of the community gets the overall the app shows for him, once", async () => {
  const lab = await Lab.start({ start: TOP });
  try {
    const r = lab.scene(), who = { id: "r:1", playerId: null, name: "Quillby", ...TOP, mmr: TOP.mmr2, pro: false };
    r.contacts.push(who);
    r.stack.push(who.name);
    sync(lab);
    const p = byName(lab, "Quillby");
    assert.equal(p.rating, Overall.startRating({ ...who, sixRank: r.mateStats.Quillby.sixRank }));
    assert.ok(p.rating >= 74 && p.rating <= 82, `a strong player without a club, no world champion: ${p.rating}`);
    assert.ok(p.rlcDiscordFriend);
    const was = p.rating;
    lab.advance(10);
    assert.equal(byName(lab, "Quillby").rating, was);
  } finally {
    lab.stop();
  }
});

test("a player of a known team of the community comes with that team's overall", () => {
  assert.equal(Overall.startRating({ name: "x", ovr: 63, ...TOP }), 63);
  assert.equal(Overall.startRating({ name: "x", mmr2: 900, mmr3: 900 }), 40, "the game's scale ends at 40");
  assert.ok(Overall.startRating({ name: "x", mmr2: 2900 }) <= 82);
  assert.equal(Overall.startRating(null), 55);
});

test("a co-op friend starts at the road's level, trains up from there and is never a 92 for his rank", async () => {
  const duo = await Duo.start();
  try {
    const zen = duo.zen(), r = duo.scene();
    const level = () => Overall.startRating({ mmr2: r.mateStats.zen.mmr2, mmr3: r.mateStats.zen.mmr3 });
    assert.equal(zen.rating, level());
    zen.rating += 4; // trained
    duo.advance(3);
    assert.equal(zen.rating, level() + 4, "own training stays, also while the level still moves with the user's");
    r.duo.series = 1; // from here on their rank is their own
    Object.assign(r.mateStats.zen, TOP);
    duo.host.events.emit("game:career-loaded", { state: duo.state(), type: "player" });
    assert.ok(zen.rating > 60 && zen.rating <= 82, `the MMR of a Supersonic Legend is no 92: ${zen.rating}`);
  } finally {
    await duo.stop();
  }
});

test("a career from before: every overall the old rule wrote is put right once, nobody else's is touched", async () => {
  const lab = await Lab.start({ start: TOP });
  try {
    const s = lab.state(), r = lab.scene();
    const mate = recruit(lab, "mirow"), gone = recruit(lab, "tessel");
    r.stack = ["mirow"]; // tessel left again
    Object.assign(r.mateStats.tessel, TOP); // a 92 climbs the ladder like one: his MMR says nothing any more
    Object.assign(mate, { rating: 92, ratingExact: 92.4, real: true, rlcDiscordFriend: true, potential: 81 });
    Object.assign(gone, { rating: 92, ratingExact: 92, real: true, potential: 70 });
    const other = byName(lab, "okapi"), otherWas = (other.rating = 93);
    r.overallFixed = undefined;
    const find = (name) => byName(lab, name);
    const done = Overall.repair(s, r, { find, ratings: new Map([["mirow", 61]]) });
    assert.deepEqual([mate.rating, mate.ratingExact], [61, 61], "the game's own rating of him");
    assert.ok(!mate.rlcDiscordFriend);
    assert.equal(gone.rating, 70, "not in the game's data: the estimate, and never above what he can become");
    assert.equal(other.rating, otherWas, "he was never in the team");
    assert.deepEqual(done.map((x) => [x.name, x.was, x.now]), [["mirow", 92, 61], ["tessel", 92, 70]]);
    // once: what he becomes from here on is his
    mate.rating = 80;
    assert.deepEqual(Overall.repair(s, r, { find, ratings: new Map([["mirow", 61]]) }), []);
    assert.equal(mate.rating, 80);
  } finally {
    lab.stop();
  }
});

test("the repair: small differences stay, a friend keeps every trained point, a friend from a club all of it", () => {
  const stat = { ...TOP }, level = Overall.startRating(stat);
  const people = { near: { id: 2, name: "near", rating: 64, real: true }, pal: { id: 3, name: "pal", rating: 92, rlcCoop: "x", roadRated: true }, club: { id: 4, name: "club", rating: 92, rlcCoop: "y" } };
  const r = { mateStats: { near: stat, pal: stat, club: stat } };
  Overall.repair({ players: Object.values(people), userPlayerId: 1 }, r, { find: (n) => people[n], trained: (id) => (id === 3 ? 3 : 0), ratings: new Map([["near", 61]]) });
  assert.equal(people.near.rating, 64, "three points may be his own");
  assert.equal(people.pal.rating, level + 3);
  assert.equal(people.club.rating, 92, "never rated by the road");
});

test("the repair: what was earned after the old rule stays on top", () => {
  const stat = { mmr2: 1550, mmr3: 1500 }, level = Overall.startRating(stat);
  const people = {
    grown: { id: 2, name: "grown", rating: 78, real: true, potential: 90 },
    pal: { id: 3, name: "pal", rating: 88, rlcCoop: "x", roadRated: true },
    still: { id: 4, name: "still", rating: 92, real: true, potential: 90 },
  };
  const r = { mateStats: { grown: stat, pal: stat, still: { mmr2: 2300, mmr3: 2200 } } };
  // the old rule wrote 60 for 1550 MMR and 92 from 2000 on
  Overall.repair({ players: Object.values(people), userPlayerId: 1 }, r, { find: (n) => people[n], trained: () => 2, wrote: (s) => (s.mmr2 >= 2000 ? 92 : 60), ratings: new Map([["grown", 58], ["still", 61]]) });
  assert.equal(people.grown.rating, 78, "58 and the 18 points he made at a club: as good as what he has");
  assert.equal(people.pal.rating, level + 28, "more than the career still remembers of the training");
  assert.equal(people.still.rating, 61, "a 92 nobody earned goes all the way");
});

test("a friend who was at another club or without one brings their own overall into the team", async () => {
  const duo = await Duo.start();
  try {
    const zen = duo.zen(), r = duo.scene();
    r.stack = [];
    delete r.duo.people[zen.id];
    Object.assign(zen, { teamId: -1, rating: 85, roadRated: undefined, roadLevel: undefined });
    duo.advance();
    assert.deepEqual([...r.stack], ["zen"], "they are back in the team");
    duo.advance(3);
    assert.equal(zen.rating, 85);
  } finally {
    await duo.stop();
  }
});

test("a save with the old overalls is put right as the career opens", async () => {
  const base = tempDir("rlc-overall-");
  const lab = await Lab.start({ start: TOP, base });
  try {
    const mate = recruit(lab, "mirow");
    Object.assign(mate, { rating: 92, potential: 66 });
    Object.assign(lab.scene().mateStats.mirow, TOP);
    lab.scene().overallFixed = undefined;
    lab.kernel.events.emit("game:career-loaded", { state: lab.state(), type: "player" });
    assert.equal(byName(lab, "mirow").rating, 66);
    assert.equal(lab.scene().overallFixed, true);
  } finally {
    lab.stop();
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test("the game's own ratings are read from its data, the career's year first", () => {
  const dir = tempDir("rlc-ratings-");
  try {
    const put = (f, v) => fs.writeFileSync(path.join(dir, f), JSON.stringify(v));
    put("free-agents.json", { players: [{ handle: "Jinx", rating: 60 }] });
    put("free-agents-2027.json", { players: [{ handle: "jinx", rating: 66 }, { handle: "New", rating: 58 }] });
    put("rlcs-2027.json", { regions: [{ teams: [{ strength: 80, players: [{ name: "Pro", baseStrength: 84 }, { name: "Sub" }] }] }] });
    const old = Overall.gameRatings(2026, dir), now = Overall.gameRatings(2027, dir);
    assert.deepEqual([old.get("jinx"), old.get("new"), now.get("jinx"), now.get("pro"), now.get("sub")], [60, 58, 66, 84, 80]);
    assert.equal(Overall.gameRatings(2027, null).size, 0, "outside the hub: nothing, and no error");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
