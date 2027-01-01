"use strict";

/** The creator path (core/plugins/creator-path): steps, contracts with clubs, weekly duty, co-stream, the award, leaving it. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const P = require("../core/plugins/creator-path/path");
const { loadMain } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const DIR = path.join(__dirname, "..", "core", "plugins", "creator-path");
const day = (n) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);

test("steps, pay and co-streams grow with the channel; big clubs do not ask a small one", () => {
  assert.equal(P.stepOf(0), 0);
  assert.equal(P.stepOf(15000), 2);
  assert.equal(P.stepOf(9e9), P.STEPS.length - 1);
  assert.ok(P.payOf(2000, 5000, 0.5) < P.payOf(100000, 5000, 0.5) && P.payOf(100000, 5000, 0.5) < P.payOf(100000, 900000, 0.5));
  assert.ok(!P.wants(1000, 10) && P.wants(3000, 20000) && !P.wants(3000, 900000));
  assert.ok(P.costream({ twitch: 9000, total: 20000, big: true, dice: 0.5 }).viewers > P.costream({ twitch: 9000, total: 20000, big: false, dice: 0.5 }).viewers);
  const a = P.award([{ name: "Big", now: 1000000, then: 990000 }, { name: "Rising", now: 200000, then: 20000, me: true }]);
  assert.equal(a[0].name, "Rising", "growth beats size");
});

function career(careerType = "player", z = { yt: 9000, tw: 9000 }) {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepEqual(validateManifest(raw).errors, []);
  const main = loadMain(DIR, { language: "en", careerType });
  const ch = { ...z, videos: 0, streams: 0 };
  main.services.set("creator-hub", { numbers: () => ({ youtube: { subs: ch.yt, videos: ch.videos }, twitch: { followers: ch.tw, streams: ch.streams } }), add: (s, d) => ((ch.yt += d.youtube || 0), (ch.tw += d.twitch || 0), true) });
  const s = main.newCareer({
    season: 1, economy: "real", currentDate: day(0), userTeamId: 1, userPlayerId: 10, wallet: { balance: 0 },
    teams: [1, 2, 3].map((id) => ({ id, name: "Club " + id, followers: id * 9000, playerIds: [id * 10], budget: 0 })),
    players: [1, 2, 3].map((t) => ({ id: t * 10, name: "P" + t, teamId: t, followers: 100, isUser: t === 1 })),
    events: [], fixtures: [],
  });
  const go = (n) => ((s.currentDate = day(n)), main.emit("game:day-advanced", { state: s }));
  return { main, s, go, ch };
}

test("nothing happens before it is started; then clubs ask, a week's work is paid, three idle weeks end it", async () => {
  const { main, s, go, ch } = career();
  for (let i = 1; i < 60; i++) go(i);
  assert.equal((await main.invoke("view")).on, false);
  assert.equal((await main.invoke("view")).offers.length, 0);
  assert.equal((await main.invoke("start")).ok, true);
  let n = 60;
  for (; n < 200 && !(await main.invoke("view")).offers.length; n++) go(n);
  const o = (await main.invoke("view")).offers[0];
  assert.ok(o && o.name !== "Club 1", "another club than the user's own asks");
  assert.equal((await main.invoke("sign", { id: o.id })).ok, true);
  const before = s.wallet.balance;
  ch.streams += 2;
  ch.videos += 2;
  const from = n - 1;
  for (let i = 1; i <= 7; i++) go(from + i);
  assert.equal(s.wallet.balance - before, o.pay);
  for (let i = 8; i <= 30; i++) go(from + i);
  assert.equal((await main.invoke("view")).deal, null);
  assert.equal(s.wallet.balance - before, o.pay, "nothing for nothing");
});

test("a co-stream: once a day, from 15,000 on, not while one plays there", async () => {
  const { main, s, ch } = career();
  await main.invoke("start");
  assert.equal((await main.invoke("cast")).ok, false, "nothing is on");
  s.events.push({ id: 5, kind: "major", name: "Major", stage: "groups", startDate: day(-1), endDate: day(3) });
  s.fixtures.push({ id: 1, homeId: 1, awayId: 2, date: day(0), eventId: 5 });
  assert.equal((await main.invoke("cast")).ok, false, "the user plays today");
  s.fixtures[0].played = true;
  const tw = ch.tw;
  assert.equal((await main.invoke("cast")).ok, true);
  assert.ok(ch.tw > tw && s.wallet.balance > 0);
  assert.equal((await main.invoke("cast")).ok, false, "once a day");
  ch.yt = ch.tw = 10;
  s.currentDate = day(1);
  assert.equal((await main.invoke("cast")).ok, false, "too small");
});

test("a new season gives the award, and leaving keeps the channels", async () => {
  const { main, s, go, ch } = career("player", { yt: 60000, tw: 60000 });
  await main.invoke("start");
  go(1);
  ch.yt = 900000;
  s.season = 2;
  go(2);
  const v = await main.invoke("view");
  assert.equal(v.awards.length, 1);
  assert.ok(v.awards[0].place >= 1);
  await main.invoke("stop");
  assert.equal((await main.invoke("view")).on, false);
  assert.equal(ch.yt, 900000);
});

test("no channels, a manager: no crash and no page", async () => {
  const { main } = career();
  main.services.delete("creator-hub");
  assert.equal((await main.invoke("view")).off, true);
  const m = career("manager");
  m.s.userPlayerId = null;
  assert.equal((await m.main.invoke("start")).ok, false);
});
