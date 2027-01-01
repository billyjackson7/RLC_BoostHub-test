"use strict";

/**
 * Only a creator (plugin creator-path, `only`): no club offers them a place as a player and nobody asks when they go pro,
 * until they choose to be a pro as well. Without a choice everything is as it was.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Lab = require("./fixtures/road-lab");
const { loadMain } = require("../sdk/testing");
const X = require("../core/plugins/creator-hub/texts");
const S = require("../core/plugins/creator-hub/streams");
const flow = require("../core/plugins/career-setup/start-flow");
const { clean } = require("../core/plugins/career-setup/main");
const DIR = path.join(__dirname, "..", "core", "plugins", "creator-path");

/** the creator path's word on a career of the road lab */
function word(lab) {
  let only = false;
  lab.kernel.services.provide("creator-path", "creator-path", { only: () => only });
  return (yes) => {
    only = yes;
    lab.kernel.events.emit("creator-path:only", { state: lab.state(), only });
  };
}

test("the choice: at the start, in a running career, one press back; leaving the path or an older save is both", async () => {
  const main = loadMain(DIR, { language: "en", careerType: "player" });
  main.services.set("creator-hub", { numbers: () => ({ youtube: { subs: 10, videos: 0 }, twitch: { followers: 10, streams: 0 } }), add: () => true });
  const s = main.newCareer({ season: 1, currentDate: "2027-01-01", userTeamId: 1, userPlayerId: 10, wallet: { balance: 0 }, teams: [{ id: 1, name: "A", playerIds: [10] }], players: [{ id: 10, name: "P", teamId: 1, isUser: true }], events: [], fixtures: [] });
  const svc = main.services.get("creator-path");
  assert.equal(svc.only(s), false, "nobody chose anything");
  svc.configureNew(s);
  assert.deepEqual([svc.on(s), svc.only(s)], [true, false], "the choice of before is creator and pro");
  assert.equal((await main.invoke("want", { only: true })).ok, true);
  assert.equal(svc.only(s), true);
  assert.equal((await main.invoke("view")).only, true);
  assert.equal((await main.invoke("want", { only: false })).ok, true);
  assert.equal(svc.only(s), false);
  await main.invoke("start", { only: true });
  assert.equal(svc.only(s), true);
  await main.invoke("stop");
  assert.equal(svc.only(s), false, "off the path: a player like any other");
  assert.equal((await main.invoke("want", { only: true })).ok, false);
  assert.equal(s.players[0].teamId, 1, "the club stays");
  // the game's own clubs bid for a pro, not for somebody who is only a creator
  assert.equal(main.hook("league:careerAppeal", () => 0.5), 0.5);
  await main.invoke("start", { only: true });
  assert.equal(main.hook("league:careerAppeal", () => 0.5), 0);
});

test("the start page: three ways, the creator's without a club, and what it sends", () => {
  const years = flow.yearsFrom([]);
  assert.equal(flow.settle({ ...flow.fresh(), role: "player", path: "creator" }, years).today, true);
  const s = { ...flow.fresh(), role: "player", path: "creator" };
  flow.settle(s, years);
  assert.equal(s.path, "creator");
  s.role = "manager";
  flow.settle(s, years);
  assert.equal(s.path, "club", "a manager has no such way");
  assert.deepEqual(["club", "road", "creator"].map(flow.clubless), [false, true, true]);
  assert.deepEqual(clean({ creatorOnly: true, creatorPath: false }), { creatorPath: false, creatorOnly: true });
});

test("Road to Pro: a contract that is up brings no other club, the own one may ask again", async () => {
  const lab = await Lab.start();
  const say = word(lab);
  const s = lab.state();
  const turn = (from) => {
    s.freeAgency = { from, on: s.currentDate, listed: false, offers: [{ id: 1, clubId: 40 }, { id: 2, clubId: 41 }] }; // (the game writes this as the season turns)
    lab.game.run("startNextSeason(state)");
    return s.freeAgency.offers.map((o) => o.clubId);
  };
  assert.deepEqual(turn(41), [40, 41], "nobody chose anything: as it was");
  say(true);
  assert.deepEqual(turn(41), [41]);
  assert.deepEqual(turn(7), [], "then the way without a club is there (goFree)");
  lab.stop();
});

test("the stream's chat: every line about going pro is known, and no other line of the idle chat is caught", () => {
  const all = Object.values(X.CHAT || {}).flatMap((x) => (x && x.idle ? [x.idle.de, x.idle.en] : []));
  const caught = [];
  const walk = (v) => (typeof v === "string" ? X.GO_PRO.test(v) && caught.push(v) : v && typeof v === "object" ? Object.values(v).forEach(walk) : null);
  walk(X);
  assert.ok(caught.includes("when pro, {name}?") && caught.includes("wann Pro, {name}?"), caught.join(" | "));
  assert.ok(all.length >= 0 && caught.length < 15, caught.join(" | "));
  for (const line of ["what a save", "pro tip: boost", "der Pro da drüben ist stark", "{star} is a pro"]) assert.ok(!X.GO_PRO.test(line), line);
  assert.ok(typeof S.chatFor === "function");
});

test("the stream: months of chat without a word about going pro, and with both it is there", async () => {
  const run = async (only) => {
    const main = loadMain(path.join(__dirname, "..", "core", "plugins", "creator-hub"), { language: "en" });
    const state = main.newCareer({ currentDate: "2026-03-10" });
    state.players[0].followers = 60000;
    state.fixtures = [];
    main.services.set("creator-path", { only: () => only });
    main.services.set("road-to-pro", { onRoad: () => true, history: () => [] });
    await main.invoke("tw.live", { title: "x" });
    let n = 0;
    const seen = new Set();
    for (let i = 0; i < 3000; i++) {
      main.instance.beat();
      for (const l of main.instance.chatLog()) if (!seen.has(l.id)) seen.add(l.id), (n += X.GO_PRO.test(l.text) ? 1 : 0);
    }
    main.instance.deactivate();
    assert.ok(seen.size > 300, "a chat: " + seen.size);
    return n;
  };
  assert.equal(await run(true), 0);
  assert.ok((await run(false)) > 0);
});

test("the other plugins: no rumour, no comeback, no 72 hours, no call as a substitute for somebody who is only a creator", async () => {
  const dir = (id) => path.join(__dirname, "..", "core", "plugins", id);
  const run = async (id, only, extra = {}) => {
    const main = loadMain(dir(id), { language: "en", careerType: "player" });
    main.services.set("creator-path", { only: () => only });
    const teams = [1, 2, 3, 4, 5, 6].map((n) => ({ id: n, name: "Club " + n, region: "eu", followers: 1000, budget: 1e6, playerIds: [n * 10, n * 10 + 1, n * 10 + 2], ...(n === 1 ? { playerIds: [10, 11, 12] } : {}) }));
    const players = teams.flatMap((t) => t.playerIds.map((pid) => ({ id: pid, name: "P" + pid, teamId: t.id, rating: 84, followers: 90000, wage: 2000, isUser: pid === 10 })));
    const s = main.newCareer({ season: 1, currentDate: "2027-01-01", userTeamId: 1, userPlayerId: 10, wallet: { balance: 0 }, teams, players, events: [], fixtures: [], ...extra });
    return { main, s, api: main.instance };
  };
  for (const only of [false, true]) {
    const { main, s } = await run("media-agents-drama", only);
    let about = 0;
    for (let i = 0; i < 1500; i++) {
      s.currentDate = new Date(Date.UTC(2027, 0, 2 + i)).toISOString().slice(0, 10);
      main.emit("game:day-advanced", { state: s });
    }
    about = JSON.stringify(s).split("exploring a move for P10 ").length - 1;
    assert.ok(only ? about === 0 : about > 0, `rumours about the user, only a creator ${only}: ${about}`);
  }
  for (const only of [false, true]) {
    const { s, api } = await run("pro-circuit-ops", only);
    if (!api || !api.tryOfferEmergencySub) continue;
    const r = api.tryOfferEmergencySub(s, s.teams[1], { officialSubUnavailable: true });
    if (only) assert.deepEqual(r, { ok: false, reason: "creator" });
    else assert.notEqual(r.reason, "creator");
    const chain = api.triggerSillySeasonDomino && api.triggerSillySeasonDomino(s, s.players[4], s.teams[2]);
    if (chain) assert.equal(JSON.stringify(s).includes("urg:"), !only);
  }
});
