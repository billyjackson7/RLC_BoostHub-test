"use strict";
// The browser as the one place for everything social: what the others make on YouTube and Twitch (creator-hub/world.js),
// BoosTok's rules, a server of one's own (own-server) and the flood of new players (rl-boom).

const test = require("node:test");
const assert = require("node:assert/strict");
const W = require("../core/plugins/creator-hub/world");
const BT = require("../core/plugins/creator-career/boostok");
const OS = require("../core/plugins/own-server/main");
const RB = require("../core/plugins/rl-boom/main");

const seeded = (salt) => {
  let x = [...String(salt)].reduce((a, c) => (Math.imul(a, 31) + c.charCodeAt(0)) >>> 0, 2166136261) || 1;
  return () => ((x = (Math.imul(x ^ (x >>> 15), 2246822519) + 0x9e3779b9) >>> 0), (x ^ (x >>> 13)) >>> 0) / 4294967296;
};
const state = () => ({
  currentDate: "2027-02-10", userTeamId: 1,
  teams: [1, 2, 3, 4].map((id) => ({ id, name: "Club " + id, followers: id * 50000, logo: id + ".png" })),
  players: Array.from({ length: 24 }, (_, i) => ({ id: i + 1, name: "Pro" + i, teamId: 1 + (i % 4), followers: 20000 + i * 9000, isUser: i === 0 })),
  events: [{ id: 9, name: "Open 3" }],
  fixtures: [
    { id: 5, date: "2027-02-08", played: true, homeId: 1, awayId: 2, homeWins: 3, awayWins: 1, eventId: 9 },
    { id: 6, date: "2027-02-10", played: false, homeId: 3, awayId: 4, homeWins: 0, awayWins: 0, eventId: 9 },
    { id: 7, date: "2027-02-20", played: false, homeId: 3, awayId: 4, homeWins: 0, awayWins: 0, eventId: 9 },
  ],
});
const creators = [{ id: "a", name: "Aye", followers: 900000, focus: "rl", style: "coach" }, { id: "b", name: "Bee", followers: 2000000, focus: "rl", style: "hype" }, { id: "c", name: "Cee", followers: 9000000, focus: "variety", style: "comedy" }];
const opts = (more) => ({ rand: seeded, creators, me: { id: 1, kind: "player", name: "Me", teamId: 1, size: 40000 }, eventName: () => "Open 3", ...more });

test("YouTube and Twitch: the same day gives the same, only real matches, nothing of the user or of what is still to come", () => {
  const a = W.make(state(), opts());
  assert.deepEqual(a, W.make(state(), opts()));
  assert.ok(a.videos.length > 3 && a.live.length > 1);
  assert.equal(new Set(a.videos.map((v) => v.id)).size, a.videos.length, "every video once");
  assert.ok(a.videos.some((v) => v.id === "l5" && /Club 1 vs Club 2/.test(v.title.en)));
  assert.ok(!a.videos.some((v) => v.id === "l6" || v.id === "l7"), "no highlights of a match that was not played");
  assert.match(a.live.find((x) => x.id === "league").title.en, /Club 3 vs Club 4/);
  assert.ok(![...a.videos, ...a.live].some((v) => v.by.kind === "player" && v.by.id === 1), "the user makes their own");
  for (const v of [...a.videos, ...a.live]) assert.doesNotMatch(v.title.de + v.title.en, /[{}ß]/);
});

test("YouTube and Twitch: the big streamer of a boom is on both, from his first day on", () => {
  const a = W.make(state(), opts({ star: { id: "kaylo", name: "Kaylo", size: 9400000, day: 0 } }));
  const mine = a.videos.filter((v) => v.by.kind === "star");
  assert.equal(mine.length, 1);
  assert.match(mine[0].title.en, /first time/);
  assert.ok(a.live.some((x) => x.by.kind === "star"));
});

test("BoosTok: two hashtags on trend a week; a trend, a name and people who follow back get a post further", () => {
  const run = BT.trendOf(seeded("week 3"));
  assert.equal(new Set(run).size, 2);
  const base = BT.pushOf({ tag: null, trend: run, mine: 500, mutual: 0 });
  assert.equal(base, 1);
  assert.ok(BT.pushOf({ tag: run[0], trend: run, mine: 500, mutual: 0 }) > BT.pushOf({ tag: BT.TAGS.find((x) => !run.includes(x)), trend: run, mine: 500, mutual: 0 }));
  assert.ok(BT.pushOf({ tag: run[0], trend: run, tagged: 1e6, mine: 500, mutual: 5 }) < 4, "no post explodes");
});

test("a server of one's own: grows with the reach and the mood, and shrinks when both are gone", () => {
  assert.ok(OS.targetOf(100000, 90) > OS.targetOf(100000, 30));
  let n = 20;
  for (let i = 0; i < 200; i++) n = OS.grow(n, OS.targetOf(100000, 70), 0.5);
  assert.ok(Math.abs(n - OS.targetOf(100000, 70)) < OS.targetOf(100000, 70) * 0.1, String(n));
  assert.ok(OS.grow(5000, 100, 0.5) < 5000);
  assert.ok(OS.grow(3, 0, 0) >= 3);
  assert.deepEqual(OS.CHANNELS.map((c) => c.at), OS.CHANNELS.map((c) => c.at).sort((a, b) => a - b));
});

test("the boom: up within a week, down again until its last day, and a normal day has no factor", () => {
  assert.equal(RB.curve(-1, 2), 1);
  assert.equal(RB.curve(RB.LEN + 1, 2), 1);
  assert.equal(RB.curve(6, 2), 2);
  for (let d = 7; d <= RB.LEN; d++) assert.ok(RB.curve(d, 2) <= RB.curve(d - 1, 2));
  assert.ok(RB.online("2027-02-13", 0.5, 2, 1) > 1.8 * RB.online("2027-02-13", 0.5, 1, 1));
  assert.equal(new Set(RB.STARS.map((x) => x.id)).size, RB.STARS.length);
});

test("nothing twice: every page the browser took over is gone from the menus, whatever opens it lands in the browser", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "core", "plugins", "browser", "ui.js"), "utf8");
  for (const id of ["creator-hub.hub", "creator-career.main", "creator-career.boostok", "creator-challenges.main", "clips.main", "own-server.main", "road-to-pro.discord"]) assert.ok(src.includes(`"${id}": () =>`), id);
});
