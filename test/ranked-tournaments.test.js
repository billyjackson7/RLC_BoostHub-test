// @ts-check
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { objectTarget } = require("../core/kernel/hooks");
const { windowCodeError } = require("../core/boot/window");
const { loadWindow, text } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");
const M = require("../core/plugins/ranked-tournaments/model");

const PLUGINS_DIR = path.join(__dirname, "..", "core", "plugins");

function makeCareer(overrides = {}) {
  return {
    mode: "player",
    season: 1,
    startDate: "2026-10-01",
    currentDate: "2026-10-15",
    economy: "real",
    userPlayerId: 1,
    userTeamId: 10,
    wallet: { balance: 25000 },
    nextId: 2000,
    inbox: [],
    news: [],
    social: { posts: [], follows: [], followedBy: [] },
    fixtures: [],
    events: [],
    teams: [
      { id: 10, name: "Midline Esports", region: "eu", budget: 150000, prestige: 55, color: "#38bdf8" },
      { id: 20, name: "Team Vitality", region: "eu", budget: 900000, prestige: 96, color: "#facc15" },
      { id: 30, name: "Karmine Corp", region: "eu", budget: 880000, prestige: 95, color: "#60a5fa" },
    ],
    players: [
      { id: 1, name: "Slipz", teamId: 10, rating: 86, potential: 94, age: 17, wage: 2000, followers: 12000, nation: "RU", season: {} },
      { id: 2, name: "Zen", teamId: 20, rating: 96, potential: 98, age: 19, wage: 9000, followers: 400000, nation: "FR", season: {} },
      { id: 3, name: "Vatira", teamId: 30, rating: 95, potential: 97, age: 20, wage: 8800, followers: 360000, nation: "FR", season: {} },
      { id: 4, name: "Alpha54", teamId: 20, rating: 91, potential: 93, age: 22, wage: 7000, followers: 220000, nation: "FR", season: {} },
      { id: 50, name: "CoopBuddy", teamId: -1, rating: 85, potential: 90, age: 18, wage: 0, followers: 5000, nation: "RU", rlcCoop: true, season: {} },
      { id: 51, name: "RivalFriend", teamId: -1, rating: 87, potential: 91, age: 18, wage: 0, followers: 8000, nation: "RU", rlcCoop: true, season: {} },
    ],
    rlcCore: {
      v: 1,
      settings: {},
      world: { condition: {}, relations: {}, timeline: [], wallet: [] },
      plugins: {
        "road-to-pro": { v: 2, data: { rep: 20, mmr: 1620, stack: [], friends: [] } },
      },
    },
    ...overrides,
  };
}

function bootTournaments(state, opts = {}) {
  const base = tempDir("rlc-rtour-");
  const builtin = path.join(base, "builtin");
  const wanted = ["career-sync", "titles", "ranked", "lifestyle-plus", "ranked-tournaments"];
  for (const id of wanted) {
    fs.cpSync(path.join(PLUGINS_DIR, id), path.join(builtin, id), { recursive: true });
  }
  const logger = new Logger({ console: false });
  const kernel = new Kernel({
    coreVersion: "0.3.0-beta.30",
    gameVersion: "0.2.0-beta.38",
    dataDir: path.join(base, "data"),
    logger,
    pluginDirs: [{ path: builtin, source: "builtin" }],
  });

  const coopSent = [];
  const coopStarted = [];
  const mockCoop = {
    peers: () => opts.peers || [],
    friends: () => opts.friends || [],
    friendParty: () => (opts.friendParty ? opts.friendParty() : null),
    friendOfPlayer: (pid) => (opts.friendsByPid && opts.friendsByPid[pid]) || null,
    send: (id, type, body) => {
      coopSent.push({ id, type, body });
      return true;
    },
    startMatch: async (spec) => {
      coopStarted.push(spec);
      return { ok: true };
    },
  };

  const fakeTitlesObj = {
    TIER: { worlds_champion: 14 },
    KINDS: { worlds_champion: { id: () => "RLCS_2026_World_Champion", text: "RLCS {year} World Champion" } },
    best: () => null,
    choices: () => [],
    chosen: () => null,
    matchLines: () => [],
    exportTitles: () => "",
    describe: (x) => x,
    seasonYear: () => 2026,
    keyOf: (n) => String(n || "").toLowerCase(),
  };
  if (opts.playMatch) {
    const league = { playerById: () => null };
    for (const n of ["withIntlStats", "applySeriesResult", "adjustUserStrength", "socialAfterMatch", "openUserPostPrompt", "nextUserSeries", "applyUserResult"]) league[n] = () => null;
    kernel.addHookResolver("league", (n) => (league[n] ? objectTarget(league, n) : null));
  }
  kernel.addHookResolver("titles", (n) => (typeof fakeTitlesObj[n] === "function" ? objectTarget(fakeTitlesObj, n) : null));
  kernel.game = {
    state: () => state,
    careerType: (s) => (s && s.mode === "manager" ? "manager" : "player"),
    matchRunning: () => false,
    scopeGet: (scope, name) => {
      if (name === "isPlayerCareer") return (s) => s.mode === "player";
      if (scope === "titles" && name in fakeTitlesObj) return fakeTitlesObj[name];
      if (scope === "main" && name === "playMatch" && opts.playMatch) return opts.playMatch;
      if (scope === "main" && name === "botCarFor") return (pl, team, _d, _c, _h, _df, seat) => ({ name: pl.name, team, seat });
      return null;
    },
    language: () => "en",
    save: () => {},
  };
  kernel.language = () => "en";
  if (opts.withCoop !== false) kernel.services.provide("coop", "coop", mockCoop);
  kernel.start();
  return { kernel, coopSent, coopStarted };
}

test("Strict XX:00 hourly schedule: Current + Next 2 upcoming, exact top-of-hour alignment, realistic mode mix & streaks", () => {
  const baseMs = Date.UTC(2026, 9, 15, 14, 23, 17); // 14:23:17 UTC
  const sched = M.buildSchedule(baseMs, { scheduleMode: "hourly", seed: "test-seed", tzOffsetMinutes: 0 });
  assert.equal(sched.current.startsAtMs, Date.UTC(2026, 9, 15, 15, 0, 0), "current tournament starts strictly at 15:00:00");
  assert.equal(sched.current.clock, "15:00");
  assert.equal(sched.upcoming.length, 2, "always previews Next 2 tournaments");
  assert.equal(sched.upcoming[0].startsAtMs, Date.UTC(2026, 9, 15, 16, 0, 0));
  assert.equal(sched.upcoming[0].clock, "16:00");
  assert.equal(sched.upcoming[1].startsAtMs, Date.UTC(2026, 9, 15, 17, 0, 0));
  assert.equal(sched.upcoming[1].clock, "17:00");

  // Verify variety across 48 consecutive hourly slots (all 4 modes appear + occasional consecutive 3v3 streaks)
  const modes = [];
  for (let h = 0; h < 48; h++) {
    const s = M.buildSchedule(baseMs + h * 3600000, { scheduleMode: "hourly", seed: "variety-seed", tzOffsetMinutes: 0 });
    modes.push(s.current.modeId);
  }
  assert.ok(modes.includes("2v2"), "includes 2v2");
  assert.ok(modes.includes("3v3"), "includes 3v3");
  assert.ok(modes.includes("2v2_heatseeker") || modes.includes("3v3_heatseeker"), "includes Heatseeker tournaments");
  const has3v3Streak = modes.some((m, i) => m === "3v3" && modes[i + 1] === "3v3");
  assert.ok(has3v3Streak, "produces realistic consecutive 3v3 blocks");
});

test("Early registration locks Ranked queue, cancel unlocks immediately, and last-second re-registration before XX:00 works", async () => {
  const state = makeCareer();
  const { kernel } = bootTournaments(state);
  const rt = kernel.services.get("ranked-tournaments");

  // Initialize ranked account so queue() runs past start check
  const startRes = await kernel.invoke("ranked", "start", { tier: 18 });
  assert.equal(startRes.ok, true);

  // Use a guaranteed-future XX:00 boundary relative to live Date.now() so live ranked.queue() & game:snapshot agree!
  const nextSlotStart = (Math.floor(Date.now() / 3600000) + 2) * 3600000;
  const tEarly = nextSlotStart - 55 * 60000; // 55 mins before XX:00
  const reg = rt.registerForTournament(state, { nowMs: tEarly });
  assert.equal(reg.ok, true);
  assert.equal(reg.registration.startsAtMs, nextSlotStart);

  // Starting before XX:00 MUST be refused!
  const earlyStart = rt.startTournamentBracket(state, { nowMs: nextSlotStart - 5000 });
  assert.equal(earlyStart.ok, false);
  assert.equal(earlyStart.error, "too-early");

  // Regular Ranked queue MUST be hard-locked while registered!
  const blockedQ = await kernel.invoke("ranked", "queue", { mode: 2, how: "sim" });
  assert.equal(blockedQ.ok, false);
  assert.equal(blockedQ.error, "tournReg");
  assert.ok(rt.isRegisteredBlockingQueue(state, tEarly));

  // Cancel registration -> Ranked queue immediately unlocks!
  assert.equal(rt.unregisterTournament(state, { nowMs: nextSlotStart - 30 * 60000 }).ok, true);
  assert.equal(rt.isRegisteredBlockingQueue(state, nextSlotStart - 30 * 60000), null);
  const okQ = await kernel.invoke("ranked", "queue", { mode: 2, how: "sim" });
  assert.equal(okQ.ok, true, "Ranked queue unlocked right after cancelling registration");
  // Clear ranked pending match before re-registering
  state.rlcCore.plugins.ranked.data.pending = null;

  // Re-register at the VERY LAST SECOND (2s before XX:00)!
  const tLastSec = nextSlotStart - 2000;
  const reReg = rt.registerForTournament(state, { nowMs: tLastSec });
  assert.equal(reReg.ok, true);
  assert.equal(reReg.registration.startsAtMs, nextSlotStart, "still joins the exact XX:00 tournament!");
  assert.ok(rt.isRegisteredBlockingQueue(state, tLastSec), "Ranked locked again on re-register");

  // At +15 min past XX:00, player is STILL inside the 30-min join window; at +31 min (e.g. quit BoostHub!), Round-1 forfeit is recorded and Ranked unlocks!
  assert.ok(rt.isRegisteredBlockingQueue(state, nextSlotStart + 15 * 60000), "15 min past kickoff is still inside the 30-min join window");
  const mmrBeforeMiss = state.rlcCore.plugins["ranked-tournaments"].data.tournMmr;
  assert.equal(rt.isRegisteredBlockingQueue(state, nextSlotStart + 31 * 60000), null, "31 min past kickoff auto-forfeits and unlocks Ranked");
  const dAfterMiss = state.rlcCore.plugins["ranked-tournaments"].data;
  assert.ok(dAfterMiss.history.length >= 1 && dAfterMiss.history[0].forfeited === true, "Missed 30-min window recorded as forfeit in Last Results");
  if (!reReg.registration.heatseeker) {
    assert.ok(dAfterMiss.tournMmr < mmrBeforeMiss, "Missed 30-min window deducted Round-1 Tournament MMR");
  }
  // Re-register cleanly and launch right at XX:00!
  assert.equal(rt.registerForTournament(state, { nowMs: tLastSec }).ok, true);
  const launched = rt.startTournamentBracket(state, { nowMs: nextSlotStart });
  assert.equal(launched.ok, true);
  assert.equal(Object.keys(launched.bracket.teams).length, 32);
  assert.equal(launched.bracket.rounds[0].length, 16, "Round of 32 has 16 matches");
  assert.equal(launched.bracket.joinDeadlineMs, nextSlotStart + 30 * 60000, "Started bracket sets exact 30-min join window");

  // Leaving a started tournament deducts Round-1 MMR, logs in Last Results, and unlocks Ranked immediately!
  const mmrBeforeLeave = dAfterMiss.tournMmr;
  const left = rt.dismissBracket(state);
  assert.equal(left.ok, true);
  assert.equal(left.forfeited, true);
  assert.equal(rt.isRegisteredBlockingQueue(state, nextSlotStart + 60000), null);
  if (!launched.bracket.heatseeker) {
    assert.ok(dAfterMiss.tournMmr < mmrBeforeLeave, "Leaving tournament deducted Round-1 MMR");
  }

  // Weekly Top 3 Placements (In-Game Career Week): [17-32, 17-32, 9-16, 17-32, 2nd, 1st, 5-8] -> [1st, 2nd, 5-8th]!
  dAfterMiss.history = [
    { slotId: "s1", date: state.currentDate, finish: "TOP 32", rankTier: 19, rankShort: "GC2", modeId: "3v3" },
    { slotId: "s2", date: state.currentDate, finish: "TOP 32", rankTier: 19, rankShort: "GC2", modeId: "2v2" },
    { slotId: "s3", date: state.currentDate, finish: "TOP 16", rankTier: 19, rankShort: "GC2", modeId: "3v3" },
    { slotId: "s4", date: state.currentDate, finish: "TOP 32", rankTier: 19, rankShort: "GC2", modeId: "2v2" },
    { slotId: "s5", date: state.currentDate, finish: "FINALS", rankTier: 20, rankShort: "GC3", modeId: "3v3" },
    { slotId: "s6", date: state.currentDate, finish: "CHAMPION", rankTier: 21, rankShort: "SSL", modeId: "2v2" },
    { slotId: "s7", date: state.currentDate, finish: "TOP 8", rankTier: 20, rankShort: "GC3", modeId: "3v3" },
  ];
  const top3 = rt.weeklyTop3Of(state);
  assert.deepEqual(top3.map((x) => x.placementShort), ["1st", "2nd", "5–8th"], "Weekly Top 3 picks 1st, 2nd & 5-8th in-game week!");

  kernel.stop();
});

test("Independent Tournament MMR diverges from Ranked MMR (GC2 in Ranked -> SSL in Tourneys, and SSL in Ranked -> GC in Tourneys)", async () => {
  const state = makeCareer();
  const { kernel } = bootTournaments(state);
  const rt = kernel.services.get("ranked-tournaments");
  await kernel.invoke("ranked", "start", { tier: 19 }); // GC2 in Ranked

  // Set Ranked 2v2 MMR to GC2 (1620), Tournament MMR near SSL threshold (1850)
  rt.viewOf(state);
  state.rlcCore.plugins.ranked.data.me.modes[2].mmr = 1620;
  const d = state.rlcCore.plugins["ranked-tournaments"].data;
  d.seeded = true;
  d.tournMmr = 1852;
  d.tournUncertainty = 0.25;

  // Register & start a non-Heatseeker tournament (pick a slot that is 2v2 or 3v3)
  let slotTime = Date.UTC(2026, 9, 15, 14, 10, 0);
  for (let h = 0; h < 24; h++) {
    const sc = rt.getSchedule(state, slotTime + h * 3600000);
    if (!sc.current.heatseeker) {
      slotTime = slotTime + h * 3600000;
      break;
    }
  }
  rt.registerForTournament(state, { nowMs: slotTime });
  const st = rt.startTournamentBracket(state, { nowMs: state.rlcCore.plugins["ranked-tournaments"].data.registration.startsAtMs });
  assert.equal(st.ok, true);

  // Win Round of 32 (Bo1) -> Tournament MMR crosses 1860 (SSL!) while Ranked 2v2 stays 1620 (GC2)!
  const um = M.findUserMatch(st.bracket);
  const res = rt.resolveMatchGame(state, um.id, { userGoals: 4, oppGoals: 1, how: "sim" });
  assert.equal(res.ok, true);
  assert.ok(res.mmrDelta > 0);
  assert.ok(d.tournMmr >= 1860, `Tournament MMR climbed into SSL (${d.tournMmr})`);
  assert.equal(M.tourneyRankOf(d.tournMmr).family, "ssl");
  assert.equal(state.rlcCore.plugins.ranked.data.me.modes[2].mmr, 1620, "Regular Ranked 2v2 MMR untouched!");

  // Converse check: SSL in Ranked (1960), GC1 in Tournaments (1490)
  rt.dismissBracket(state);
  state.rlcCore.plugins.ranked.data.me.modes[2].mmr = 1960;
  d.tournMmr = 1490;
  const view = rt.viewOf(state, slotTime);
  assert.equal(view.tournRank.family, "gc");
  assert.equal(view.rankedCompare.short, "SSL");

  kernel.stop();
});

test("Season sync (S26 future season!) & real colored titles: 1-win White/SSL vs 3-win Glowing Pink SSL, Red GC, Lime Champ via titles plugin", async () => {
  const state = makeCareer({ currentDate: "2027-04-15" }); // S26 calendar date!
  const { kernel } = bootTournaments(state);
  const rt = kernel.services.get("ranked-tournaments");
  const titles = kernel.services.get("titles");

  // Confirm live future season resolution -> S26
  const seasonNum = rt.currentSeasonNum(state);
  assert.equal(seasonNum, 26, `expected S26 for 2027-04-15, got S${seasonNum}`);

  const d = state.rlcCore.plugins["ranked-tournaments"].data;
  d.seeded = true;
  d.tournMmr = 1920; // Supersonic Legend Tournament Rank

  // Helper to run and win a full 32-team bracket (R32 Bo1, R16 Bo1, QF Bo1, SF Bo3, GF Bo3 = 7 game wins!)
  function winFullTournament(baseHourOffset) {
    const now = Date.UTC(2027, 3, 15, 10 + baseHourOffset, 5, 0);
    assert.equal(rt.registerForTournament(state, { nowMs: now }).ok, true);
    const kickoff = d.registration.startsAtMs;
    const started = rt.startTournamentBracket(state, { nowMs: kickoff });
    assert.equal(started.ok, true);
    let last = null;
    let games = 0;
    while (d.activeBracket && d.activeBracket.status === "active") {
      const m = M.findUserMatch(d.activeBracket);
      assert.ok(m);
      last = rt.resolveMatchGame(state, m.id, { userGoals: 5, oppGoals: 1, how: "sim" });
      assert.equal(last.ok, true);
      games++;
      assert.ok(games <= 10, "safety cap");
    }
    assert.equal(games, 7, "Bo1(3) + Bo3(2x2) = 7 straight game wins for 32-team sweep");
    assert.equal(d.activeBracket.userWon, true);
    assert.equal(d.activeBracket.userFinish, "CHAMPION");
    rt.dismissBracket(state);
    return last;
  }

  // Win #1 in S26 at SSL -> White Glowing SSL title ("S26 SUPERSONIC LEGEND TOURNAMENT WINNER", look: "ssl")
  const w1 = winFullTournament(0);
  assert.equal(w1.awardedTitles.length, 1);
  assert.equal(w1.awardedTitles[0].text, "S26 SUPERSONIC LEGEND TOURNAMENT WINNER");
  assert.equal(w1.awardedTitles[0].look, "ssl");
  assert.equal(w1.awardedTitles[0].colored, false);
  const earnedAfter1 = (state.rlcCore.plugins.titles?.data?.earned?.[1] || state.rlcCore.plugins.titles?.data?.earned?.["1"] || []);
  assert.ok(earnedAfter1.some((t) => t.text === "S26 SUPERSONIC LEGEND TOURNAMENT WINNER" && t.look === "ssl"), "1-win SSL title saved in Garage Titles!");

  // Win #2 in S26 at SSL -> 2/3 progress, still no Pink title yet
  const w2 = winFullTournament(1);
  assert.equal(w2.awardedTitles.length, 0);
  assert.equal(d.seasonWins[26].ssl, 2);

  // Dominant SSL Org Interest MUST fire after 2 dominant zero-loss SSL tournament sweeps!
  assert.equal(w2.fallout.dominantSslWin, true);
  assert.equal(w2.fallout.orgInterest, true, "2nd dominant SSL sweep triggers Org Scouting Interest!");
  assert.ok(state.inbox.some((m) => /Org Scout Watch/i.test(m.title)), "Scout mail delivered to inbox");
  assert.ok(state.social.posts.some((p) => p.name === "ShiftPulseRL"), "ShiftPulseRL scouting rumor posted");

  // Win #3 in S26 at SSL -> REAL GLOWING PINK SSL TOURNAMENT WINNER TITLE!
  const w3 = winFullTournament(2);
  assert.equal(w3.awardedTitles.length, 1);
  assert.equal(w3.awardedTitles[0].text, "S26 SUPERSONIC LEGEND TOURNAMENT WINNER");
  assert.equal(w3.awardedTitles[0].look, "pink", "3rd S26 SSL win unlocks Glowing Pink title!");
  assert.equal(w3.awardedTitles[0].colored, true);
  const earnedAfter3 = (state.rlcCore.plugins.titles?.data?.earned?.[1] || state.rlcCore.plugins.titles?.data?.earned?.["1"] || []);
  assert.ok(earnedAfter3.some((t) => t.text === "S26 SUPERSONIC LEGEND TOURNAMENT WINNER" && t.look === "pink"), "Glowing Pink SSL title saved in Garage Titles!");

  // Verify Trophy Room (lifestyle-plus B1) received the tournament trophy!
  const lp = kernel.services.get("lifestyle-plus");
  assert.ok(lp.trophyRoomView(state).trophies.some((t) => /S26 SUPERSONIC LEGEND TOURNAMENT WINNER/.test(t.title)));

  // Verify model title colors for Grand Champion (3 wins -> Red) and Champion (3 wins -> Lime)
  const gc3 = M.tournamentTitleForWin({ seasonNum: 26, tierIdx: 19, winsAtFamilyInSeason: 3 });
  assert.equal(gc3[1].text, "S26 GRAND CHAMPION TOURNAMENT WINNER");
  assert.equal(gc3[1].look, "red");
  const champ3 = M.tournamentTitleForWin({ seasonNum: 26, tierIdx: 16, winsAtFamilyInSeason: 3 });
  assert.equal(champ3[1].text, "S26 CHAMPION TOURNAMENT WINNER");
  assert.equal(champ3[1].look, "lime");

  // Verify season rollover S26 -> S27 soft-resets independent Tournament MMR!
  d.tournMmr = 2100;
  state.currentDate = "2027-07-15";
  const nextSeason = rt.currentSeasonNum(state);
  assert.equal(nextSeason, 27);
  assert.ok(d.tournMmr < 2100, `S26->S27 soft-reset reduced 2100 MMR to ${d.tournMmr}`);

  kernel.stop();
});

test("Co-op & Multiplayer sync: Host clock sync, playing WITH friend (shared title), and playing AGAINST friend in the same 32-team bracket + Heatseeker tags", () => {
  // 1) Guest clock sync via coop:message rtour:sync (Host clock is +45 mins ahead!)
  const guestState = makeCareer();
  const hostNow = Date.UTC(2026, 9, 15, 18, 45, 0);
  const guest = bootTournaments(guestState, {
    friendParty: () => ({ id: "host-peer-1", host: "HostBro" }),
  });
  guest.kernel.events.emit("coop:message", {
    id: "host-peer-1",
    role: "host",
    type: "rtour:sync",
    body: {
      hostNowMs: hostNow,
      hostName: "HostBro",
      tzOffsetMinutes: 0,
      scheduleMode: "hourly",
      scheduleSeed: "shared-seed-1",
      slotRegs: [],
    },
  });
  const guestSched = guest.kernel.services.get("ranked-tournaments").getSchedule(guestState);
  assert.equal(guestSched.clock.isGuest, true);
  assert.equal(guestSched.clock.clockSource, "host");
  assert.equal(guestSched.current.clock, "19:00", "Guest follows Host's XX:00 clock!");
  guest.kernel.stop();

  // 2) Host session: one friend WITH us on our team + one rival friend registered SEPARATE TEAM in the EXACT same Heatseeker bracket!
  const hostState = makeCareer();
  const host = bootTournaments(hostState, {
    peers: [
      { id: "peer-mate", online: true },
      { id: "peer-rival", online: true },
    ],
    friendsByPid: {
      50: { id: "peer-mate", name: "CoopBuddy" },
      51: { id: "peer-rival", name: "RivalFriend" },
    },
  });
  const rt = host.kernel.services.get("ranked-tournaments");

  // Find a Heatseeker slot so we ALSO verify Heatseeker Co-op tags!
  let hsNow = Date.UTC(2026, 9, 15, 14, 10, 0);
  for (let h = 0; h < 48; h++) {
    const sc = rt.getSchedule(hostState, hsNow + h * 3600000);
    if (sc.current.heatseeker) {
      hsNow = hsNow + h * 3600000;
      break;
    }
  }
  assert.equal(rt.registerForTournament(hostState, { nowMs: hsNow }).ok, true);
  const slotId = hostState.rlcCore.plugins["ranked-tournaments"].data.registration.slotId;
  const kickoff = hostState.rlcCore.plugins["ranked-tournaments"].data.registration.startsAtMs;

  // Friend 1 joins WITH us; Friend 2 registers as SEPARATE TEAM (VS us!)
  host.kernel.events.emit("coop:message", {
    id: "peer-mate",
    type: "rtour:reg",
    body: { slotId, pid: 50, name: "CoopBuddy", mmr: 1550, separateTeam: false },
  });
  host.kernel.events.emit("coop:message", {
    id: "peer-rival",
    type: "rtour:reg",
    body: { slotId, pid: 51, name: "RivalFriend", mmr: 1580, separateTeam: true },
  });

  const started = rt.startTournamentBracket(hostState, { nowMs: kickoff });
  assert.equal(started.ok, true);
  const b = started.bracket;
  assert.equal(b.heatseeker, true);
  assert.equal(b.teams[b.userTeamId].players.some((p) => p.name === "CoopBuddy" && p.isHuman), true, "Co-op friend placed on user's team!");
  const rivalTeam = Object.values(b.teams).find((t) => t.id !== b.userTeamId && t.players.some((p) => p.name === "RivalFriend" && p.isHuman));
  assert.ok(rivalTeam, "Rival friend placed as separate human team in the SAME 32-team bracket!");
  const rivalR32Idx = b.rounds[0].findIndex((m) => m.aId === rivalTeam.id || m.bId === rivalTeam.id);
  assert.ok(rivalR32Idx >= 8, `Rival friend placed in opposite bracket half (R32 match #${rivalR32Idx}) for dramatic Finals clash!`);

  // Co-op match MUST refuse Simulate (`coop-no-sim`) and launch via coop.startMatch with Heatseeker tags!
  const simBlocked = rt.playRoundMatch(hostState, { how: "sim" });
  assert.equal(simBlocked.ok, false);
  assert.equal(simBlocked.error, "coop-no-sim");

  const launched = rt.playRoundMatch(hostState, { how: "rl" });
  assert.equal(launched.ok, true);
  assert.equal(launched.coop, true);
  assert.equal(host.coopStarted.length, 1);
  assert.equal(host.coopStarted[0].tags, "Heatseeker,UnlimitedBooster,Max7", "Co-op Heatseeker passes official GameTags!");
  assert.ok(host.coopStarted[0].friends.some((f) => f.pid === 50 && f.team === 0), "Co-op teammate sent on Team 0!");

  host.kernel.stop();
});

/** a bracket whose mode is (not) Heatseeker, started, with the friend 50 in the team when asked for */
function startedBracket(opts = {}) {
  const state = makeCareer();
  const t = bootTournaments(state, { peers: [{ id: "peer-mate", online: true }], friendsByPid: { 50: { id: "peer-mate", name: "CoopBuddy" } }, ...opts });
  const rt = t.kernel.services.get("ranked-tournaments");
  let now = Date.UTC(2026, 9, 15, 14, 10, 0);
  for (let h = 0; h < 48 && rt.getSchedule(state, now).current.heatseeker; h++) now += 3600000;
  assert.equal(rt.registerForTournament(state, { nowMs: now }).ok, true);
  const d = state.rlcCore.plugins["ranked-tournaments"].data;
  if (opts.friend) t.kernel.events.emit("coop:message", { id: "peer-mate", type: "rtour:reg", body: { slotId: d.registration.slotId, pid: 50, name: "CoopBuddy", mmr: 1550, separateTeam: false } });
  assert.equal(rt.startTournamentBracket(state, { nowMs: d.registration.startsAtMs }).ok, true);
  return { ...t, state, rt, d };
}

test("with friends the opponents' names go out for their forfeit, before the match starts (issue 206)", () => {
  const t = startedBracket({ friend: true });
  const seen = [];
  t.kernel.events.on("forfeits:coop", (m) => seen.push(m));
  assert.equal(t.rt.playRoundMatch(t.state, { how: "rl" }).coop, true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].id, t.coopStarted[0].id);
  assert.equal(seen[0].players.length, seen[0].mode);
  assert.ok(seen[0].players.every((p) => p.name && p.rating >= 40 && p.rating <= 99));
  t.kernel.stop();
});

test("a tournament match somebody gave up counts, also when the game recorded no result (issue 206)", async () => {
  for (const [team, score, won, first] of [["orange", [6, 0], true, true], ["blue", [1, 7], false, true], ["orange", [6, 0], true, false]]) {
    const t = startedBracket({ playMatch: () => Promise.resolve({ ok: true }) });
    const r = t.rt.playRoundMatch(t.state, { how: "rl" });
    assert.equal(r.ok, true, JSON.stringify(r));
    const b = t.d.activeBracket;
    const id = t.d.activeMatch.matchId;
    const report = () => t.kernel.events.emit("bm:forfeit", { match: r.fixtureId, team, score });
    const ended = () => t.kernel.events.emit("game:match-finished", { state: t.state, ok: false });
    if (first) report(), ended();
    else ended(), assert.ok(t.d.activeMatch, "it waits a moment for the report"), report(); // the report comes a moment later
    const m = b.rounds.flat().find((x) => x && x.id === id);
    const mine = m.aId === b.userTeamId ? m.aId : m.bId;
    assert.equal(m.winnerId === mine, won, JSON.stringify(m));
    assert.equal(t.d.activeMatch, null);
    assert.equal(t.state.fixtures.some((f) => f.rlcTourney), false);
    report(), ended();
    assert.equal(t.d.tournGames, 1, "counted once");
    t.kernel.stop();
  }
});

test("slipz' list: the made-up players are a list with their MMR, low ranks play low, the friend in the team hears of a lost tournament too", async () => {
  // alone: ghosts as in every other match, the user's MMR beside them
  const t = startedBracket({ playMatch: () => Promise.resolve({ ok: true }) });
  for (const team of Object.values(t.d.activeBracket.teams)) for (const p of team.players) if (!p.isUser) p.mmr = 220; // Bronze
  assert.equal(t.rt.playRoundMatch(t.state, { how: "rl" }).ok, true);
  const x = t.state.fixtures.find((f) => f.rlcTourney).rlcTourney;
  assert.ok(Array.isArray(x.ghosts) && x.ghosts.length && x.ghosts.every((g) => x.meta[g.id].mmr === 220 && g.rating >= 40), "a body the game knows");
  assert.ok(Object.values(x.bots).every((r) => r < 40), "no floor at 40: " + Object.values(x.bots));
  assert.equal(x.myMmr, t.d.tournMmr);
  t.kernel.stop();
  // with a friend of the party: known by their pairing, told when it is over, also when it was lost
  const two = startedBracket({ friend: true });
  two.rt.playRoundMatch(two.state, { how: "rl" });
  const id = two.d.activeMatch.matchId;
  two.kernel.events.emit("coop:result", { match: two.coopStarted[0].id, score: [0, 5] });
  assert.ok(two.d.activeBracket.rounds[0].find((m) => m.id === id).done);
  const said = two.coopSent.filter((m) => m.type === "rtour:reward");
  assert.deepEqual(said.map((m) => [m.id, m.body.won, m.body.mmrDelta < 0]), [["peer-mate", false, true]]);
  two.kernel.stop();
});

test("slipz' list: a party friend hears of the bracket with many friends connected; a guest is told who starts the matches, a rival sees their own team", () => {
  const peers = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id, online: true }));
  const host = bootTournaments(makeCareer(), { peers, friends: [{ id: "f", inParty: true }, { id: "a", inParty: false }] });
  host.kernel.events.emit("coop:party", {});
  assert.deepEqual(host.coopSent.filter((m) => m.type === "rtour:sync").map((m) => m.id), ["f"]);
  host.kernel.stop();
  const state = makeCareer();
  const guest = bootTournaments(state, { friendParty: () => ({ id: "pair-1", host: "Bro" }) });
  const rt = guest.kernel.services.get("ranked-tournaments");
  const team = (id, players) => ({ id, name: id, mmr: 1000, players });
  const sync = (activeBracket) => guest.kernel.events.emit("coop:message", { id: "pair-1", type: "rtour:sync", body: { hostNowMs: Date.now(), hostName: "Bro", slotRegs: [], activeBracket } });
  // the guest's name in the host's career is another one: the pairing says who it is
  sync({ slotId: "s", status: "active", round: 0, rounds: [[]], userTeamId: "t0", teams: { t0: team("t0", [{ name: "Bro", isHuman: true, isUser: true }]), th1: team("th1", [{ name: "Somebody", isHuman: true, peerId: "pair-1" }]) } });
  assert.equal(rt.viewOf(state).bracket.userTeamId, "th1");
  const no = rt.playRoundMatch(state, { how: "rl" });
  assert.deepEqual([no.ok, no.error, /Bro/.test(no.message)], [false, "host", true]);
  guest.kernel.stop();
});

test("Rare Pro/Creator fame & collab invites stay genuinely rare (not every run!) and collab acceptance pays out", () => {
  const fakeBracket = {
    userWon: true,
    userFinish: "CHAMPION",
    mapLosses: 1,
    gamesPlayed: 7,
    goalDiffTotal: 10,
    rankInfo: { i: 19, family: "gc" },
    beatenStars: [
      { kind: "p", id: 2, name: "Zen", mmr: 2200, round: 3 },
      { kind: "c", id: "c:leth", name: "Lethamyr", mmr: 1850, round: 4 },
    ],
  };
  let proMentions = 0;
  let collabs = 0;
  for (let i = 0; i < 200; i++) {
    const r = M.evaluateTournamentFallout({
      bracket: fakeBracket,
      seasonSslWins: 0,
      seasonSslDominantWins: 0,
      daysSinceLastCollab: 99,
      daysSinceLastOrgInterest: 99,
      rand: M.makeRand(`mc:${i}`),
    });
    assert.ok(r.followerGain > 0 && r.followerGain < 800, "modest realistic follower gain");
    if (r.proMention) proMentions++;
    if (r.collabOffer) collabs++;
  }
  assert.ok(proMentions > 0 && proMentions < 55, `pro mentions must be rare (~12%), got ${proMentions}/200`);
  assert.ok(collabs > 0 && collabs < 30, `creator collabs must be very rare (~5%), got ${collabs}/200`);

  // Verify collab cooldown strictly blocks back-to-back collabs
  const cdRes = M.evaluateTournamentFallout({
    bracket: fakeBracket,
    seasonSslWins: 0,
    seasonSslDominantWins: 0,
    daysSinceLastCollab: 5,
    daysSinceLastOrgInterest: 99,
    rand: () => 0.0001,
  });
  assert.equal(cdRes.collabOffer, null, "45-day cooldown blocks spammy collab offers");
});

test("In-Game Broadcast OS UI, Electron window bundle & Ranked tab bridge render cleanly with zero errors", async () => {
  // 1) Window bundler check for ranked-tournaments, ranked, and ingame
  for (const id of ["ranked-tournaments", "ranked", "ingame"]) {
    const m = JSON.parse(fs.readFileSync(path.join(PLUGINS_DIR, id, "plugin.json"), "utf8"));
    const files = (m.renderer || []).map((f) => ({ name: `${id}/${f}`, code: fs.readFileSync(path.join(PLUGINS_DIR, id, f), "utf8") }));
    assert.equal(windowCodeError(files), "", `${id} renderer code compiles cleanly`);
  }

  // 2) Full In-Game Broadcast OS overlay render across all 3 L1/R1 parts
  const state = makeCareer();
  const { kernel } = bootTournaments(state);
  const rt = kernel.services.get("ranked-tournaments");
  const snapEv = { state, core: { plugins: {} } };
  kernel.events.emit("game:snapshot", snapEv);
  assert.ok(snapEv.core.plugins["ranked-tournaments"], "ranked-tournaments publishes game:snapshot");

  const prevRlc = global.RLC;
  global.RLC = {};
  const win = loadWindow(path.join(PLUGINS_DIR, "ranked-tournaments"), {
    ingame: true,
    language: "en",
    snapshot: snapEv.core.plugins["ranked-tournaments"],
    invoke: (action, payload) => kernel.invoke("ranked-tournaments", action, payload),
  });
  try {
    const bridge = global.RLC && global.RLC.rankedTournaments;
    assert.ok(bridge, "RLC.rankedTournaments bridge registered");
    assert.equal(typeof bridge.renderIngameCard, "function");
    assert.equal(typeof bridge.renderWindowPanel, "function");
    assert.equal(bridge.blockReason(), "", "not blocked before registering");

    const parts = await win.ingame.parts("ranked-tournaments.hub");
    assert.equal(parts.length, 3, "exposes 3 L1/R1 Broadcast OS tabs (Schedule, Bracket, Titles)");
    for (const pid of ["schedule", "bracket", "titles"]) {
      const el = await win.ingame.render("ranked-tournaments.hub", pid);
      const out = text(el);
      assert.ok(out.length > 30, `part ${pid} renders rich Broadcast OS content`);
      assert.doesNotMatch(out, /This page has an error/i);
    }

    // Register via action and confirm snapshot + blockReason lock immediately
    const futureNow = (Math.floor(Date.now() / 3600000) + 2) * 3600000 - 45 * 60000;
    rt.registerForTournament(state, { nowMs: futureNow });
    const snapEv2 = { state, core: { plugins: {} } };
    kernel.events.emit("game:snapshot", snapEv2);
    assert.equal(snapEv2.core.plugins["ranked-tournaments"].registered, true);

    // cancelling opens ranked at once, although the hub's snapshot still says "registered" (slipz, v0.3.0-beta.35)
    const settle = () => new Promise((r) => setTimeout(r, 30));
    Object.assign(snapEv.core.plugins["ranked-tournaments"], snapEv2.core.plugins["ranked-tournaments"]);
    bridge.refresh();
    await settle();
    assert.match(bridge.blockReason(), /Registered for/);
    assert.match(bridge.blockShort(), /Locked/);
    const locked = bridge.sig();
    assert.equal(rt.unregisterTournament(state, { nowMs: futureNow }).ok, true);
    bridge.refresh();
    await settle();
    assert.deepEqual([bridge.blockReason(), bridge.blockShort()], ["", ""], "ranked is open again");
    assert.notEqual(bridge.sig(), locked, "the page draws itself anew");
    // the same for a bracket that was left
    Object.assign(snapEv.core.plugins["ranked-tournaments"], { registered: false, liveBracket: true, liveModeId: "3v3" });
    assert.deepEqual([bridge.blockReason(), bridge.blockShort(), bridge.liveJoinState()], ["", "", null]);
    assert.deepEqual(win.logs.filter((l) => l.level === "error"), [], "zero renderer errors");
  } finally {
    win.restore();
    if (prevRlc === undefined) delete global.RLC;
    else global.RLC = prevRlc;
  }

  kernel.stop();
});
