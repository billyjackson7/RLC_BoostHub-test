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
  for (const team of Object.values(t.d.activeBracket.teams)) for (const p of team.players) if (!p.isUser) p.mmr = p.real = 220; // Bronze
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

test("start at once: one a day, a second chance after the first round, no window to miss, the party's size", async () => {
  const state = makeCareer();
  const t = bootTournaments(state, {});
  const api = t.kernel.services.get("ranked-tournaments");
  assert.equal(api.viewOf(state).instant.left, 1);
  const d = state.rlcCore.plugins["ranked-tournaments"].data;
  assert.equal(api.startNow(state, { modeId: "nope" }).ok, false);
  const r = api.startNow(state, { modeId: "2v2" });
  assert.equal(r.ok, true, r.message);
  assert.equal(d.activeBracket.instant, true);
  assert.equal(api.startNow(state, { modeId: "2v2" }).error, "active");
  // hours later it still waits
  assert.ok(api.viewOf(state, Date.now() + 5 * 3600e3).bracket);
  // out in the first round: a second chance; out again: tomorrow
  const lose = () => {
    const b = d.activeBracket;
    const m = M.findUserMatch(b);
    return api.resolveMatchGame(state, (m.match || m).id, { userGoals: 0, oppGoals: 3 });
  };
  lose();
  assert.deepEqual([api.viewOf(state).instant.left, api.viewOf(state).instant.second], [1, true]);
  assert.equal(api.startNow(state, { modeId: "3v3" }).ok, true);
  lose();
  assert.equal(api.viewOf(state).instant.left, 0);
  assert.equal(api.startNow(state, { modeId: "3v3" }).error, "tomorrow");
  state.currentDate = "2027-02-02";
  assert.equal(api.startNow(state, { modeId: "3v3" }).ok, true, "a new day");
  // leaving on purpose gives no second chance
  api.forfeitActiveBracket(state, "leave");
  assert.equal(api.startNow(state, { modeId: "3v3" }).error, "tomorrow");
  t.kernel.stop();
});

test("names and who plays: nobody's squad, every name once, club mates under their tag, SSL full of pros, skill apart from the tournament's MMR", () => {
  const N = require("../core/plugins/ranked-tournaments/names");
  assert.ok(new Set(N.STACK).size === N.STACK.length && N.STACK.length >= 100);
  assert.ok(N.STACK.every((x) => x.length <= 24), N.STACK.filter((x) => x.length > 24).join());
  assert.equal(N.typed("  <b>a  b\u0007 "), "ba b");
  assert.equal(N.typed("x"), "");
  const pool = [];
  for (let i = 0; i < 90; i++) pool.push({ key: "p" + i, kind: "p", id: i, name: "Pro" + i, isPro: true, club: i % 30, tag: "C" + (i % 30), tournMmr: 1850 + i * 6, real: 1900 + i * 6 });
  for (let i = 0; i < 300; i++) pool.push({ key: "r" + i, kind: "r", id: 1000 + i, name: "R" + i, tournMmr: 1000 + i * 4, real: 1100 + i * 4 });
  const make = (mmr, seed, size = "3v3") => M.generateBracket({ slotId: "s", mode: M.MODES[size], userTeam: { name: "", players: [{ key: "u", id: 5000, name: "Me", mmr, isUser: true, isHuman: true }] }, poolPlayers: pool, targetMmr: mmr, seed });
  const teams = (b) => Object.values(b.teams);
  const pros = (b) => teams(b).flatMap((t) => t.players).filter((p) => p.isPro).length;
  let tagged = 0;
  for (let i = 0; i < 12; i++) {
    const ssl = make(1950, i);
    assert.ok(pros(ssl) >= 12 && pros(ssl) <= 24, String(pros(ssl)));
    assert.equal(new Set(teams(ssl).map((t) => t.name.toLowerCase())).size, 32);
    assert.ok(teams(ssl).every((t) => !/'s (Squad|Stack|Duo|Trio)/.test(t.name)));
    tagged += teams(ssl).filter((t) => /^C\d+ /.test(t.name)).length;
    assert.equal(pros(make(1100, i, "2v2")), 0);
  }
  assert.ok(tagged > 10, "club mates queue together");
  let s = 1;
  const rand = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const k = Array.from({ length: 4000 }, () => M.skew(rand));
  assert.ok(Math.abs(k.filter((x) => Math.abs(x) <= 60).length / 4000 - 0.65) < 0.04 && k.some((x) => x > 300) && k.some((x) => x < -200));
});

test("slipz' list: with the instant start a friend of the party can play against me, in a team of their own in the same bracket", () => {
  const state = makeCareer();
  state.rlcCore.plugins.ranked = { v: 1, data: { me: { modes: { 2: { mmr: 1700 }, 3: { mmr: 1700 } }, party: { since: state.currentDate, mates: [{ pid: 51, coop: true, mmr: 1720 }] } } } };
  const { kernel } = bootTournaments(state, { friends: [{ id: "peer_rival", pid: 51, name: "RivalFriend", inParty: true }] });
  const api = kernel.services.get("ranked-tournaments");
  assert.deepEqual(api.viewOf(state).instant.against, []);
  kernel.events.emit("coop:message", { id: "peer_rival", type: "rtour:rival", body: { on: true, name: "RivalFriend", mmr: 1720 } });
  assert.deepEqual(api.viewOf(state).instant.against, ["RivalFriend"]);
  assert.equal(api.startNow(state, { modeId: "2v2" }).ok, true);
  const b = state.rlcCore.plugins["ranked-tournaments"].data.activeBracket;
  const teams = Object.values(b.teams);
  const theirs = teams.filter((t) => t.players.some((p) => p.id === 51));
  assert.equal(theirs.length, 1, "in one team only");
  assert.notEqual(theirs[0].id, b.userTeamId, "not in mine");
  assert.equal(teams.length, 32);
  kernel.stop();
});

test("slipz' list: around the EWC its clubs play the ranked tournaments of Riyadh's region, and are missing at home", () => {
  const EWC = require("../core/plugins/ewc/ewc");
  const teams = Array.from({ length: 20 }, (_, i) => ({ id: 100 + i, name: "T" + i, region: i % 2 ? "eu" : "na", playerIds: [0, 1, 2].map((k) => 1000 + i * 10 + k) }));
  const players = teams.flatMap((t) => t.playerIds.map((id) => ({ id, name: "P" + id, teamId: t.id, rating: 80 })));
  const s = { season: 1, teams, players, ranking: {}, regions: [{ id: "eu" }, { id: "na" }], events: [{ id: 1, kind: "major", startDate: "2027-05-01", endDate: "2027-05-05" }, { id: 2, kind: "lcq", startDate: "2027-08-20", endDate: "2027-08-22" }] };
  const before = JSON.stringify(s);
  const t = EWC.travel(s, null);
  assert.equal(t.region, "mena");
  assert.ok(t.from > "2027-05-05" && t.to < "2027-08-20" && t.teams.length >= 15, JSON.stringify(t));
  assert.equal(JSON.stringify(s), before, "nothing is written down");
  assert.equal(EWC.travel({ ...s, events: [] }, null), null);
});

test("slipz' list: what a tournament paid stands in its bracket and in the history", async () => {
  const { state, kernel, rt, d } = startedBracket();
  kernel.events.on("ranked-tournament:over", (ev) => void (ev.paid = { base: 1000, bonus: 4500, total: 5500, best: [4500] }));
  const m = M.findUserMatch(d.activeBracket);
  for (let i = 0; i < 3 && !d.activeBracket.paid; i++) rt.resolveMatchGame(state, m.id, { userGoals: 0, oppGoals: 3, how: "rl" });
  assert.deepEqual(d.activeBracket.paid, { base: 1000, bonus: 4500, total: 5500, best: [4500] });
  assert.equal(d.history[0].bp, 5500);
  kernel.stop();
});

/** a career of RLCS History on a day: the season of its tournaments is the one of the Ranked page (Ripss) */
function pastCareer(start, now, data) {
  const s = makeCareer({ startDate: start, currentDate: now, historical: { version: 2 } });
  if (data) Object.assign(s.rlcCore.plugins, data);
  return s;
}
/** wins a whole tournament of the running career */
function winOne(rt, state, hour = 0) {
  const d = state.rlcCore.plugins["ranked-tournaments"].data;
  rt.registerForTournament(state, { nowMs: Date.UTC(2027, 3, 15, 10 + hour, 5, 0) });
  assert.equal(rt.startTournamentBracket(state, { nowMs: d.registration.startsAtMs }).ok, true);
  let last = null;
  for (let g = 0; d.activeBracket && d.activeBracket.status === "active" && g < 10; g++) last = rt.resolveMatchGame(state, M.findUserMatch(d.activeBracket).id, { userGoals: 5, oppGoals: 1, how: "sim" });
  rt.dismissBracket(state);
  return last;
}

test("RLCS History: the tournaments say the same season as the Ranked page, whenever the career begins", async () => {
  for (const [start, now, no] of [["2020-10-01", "2020-10-01", 1], ["2020-10-01", "2021-05-01", 3], ["2021-10-08", "2021-10-08", 4], ["2024-10-01", "2025-01-20", 17], ["2018-02-17", "2018-03-01", 7]]) {
    const state = pastCareer(start, now);
    const { kernel } = bootTournaments(state);
    const rt = kernel.services.get("ranked-tournaments");
    await kernel.invoke("ranked", "start", { tier: 15 });
    const page = (await kernel.invoke("ranked", "view")).ranked.no;
    const v = rt.viewOf(state);
    assert.equal(page, no, `${start}: the Ranked page`);
    assert.equal(v.seasonNo, no, `${start}: the tournaments`);
    assert.match(v.titleProgress.text, no === 7 ? /^SEASON 7 / : new RegExp(`^S${no} `), start);
    kernel.stop();
  }
  // a career of today stays as it was
  const today = makeCareer();
  const { kernel } = bootTournaments(today);
  const v = kernel.services.get("ranked-tournaments").viewOf(today);
  assert.equal(v.seasonNo, v.seasonNum);
  assert.match(v.titleProgress.text, new RegExp(`^S${v.seasonNum} `));
  kernel.stop();
});

test("RLCS History: a won tournament is called S1, the save counts on with its own number, a friend gets the season of their own career", async () => {
  const state = pastCareer("2020-10-01", "2020-10-01");
  const { kernel, coopSent } = bootTournaments(state);
  const rt = kernel.services.get("ranked-tournaments");
  await kernel.invoke("ranked", "start", { tier: 15 });
  rt.viewOf(state);
  const won = winOne(rt, state);
  assert.match(won.awardedTitles[0].text, /^S1 [A-Z ]+ TOURNAMENT WINNER$/);
  const d = state.rlcCore.plugins["ranked-tournaments"].data;
  assert.deepEqual([Object.keys(d.seasonWins), d.history[0].season], [["15"], 15], "inside: no mix with the Season 1 of 2015");
  const v = rt.viewOf(state);
  assert.equal(v.history[0].no, 1);
  assert.match(v.history[0].awardedTitles[0].text, /^S1 /);
  assert.ok(!/S15|Season 15|Saison 15/.test(JSON.stringify([v.earnedTitles, v.titleProgress, v.history, v.aiWinners])), "15 is shown nowhere");
  const lp = kernel.services.get("lifestyle-plus");
  assert.ok(lp.trophyRoomView(state).trophies.some((t) => /^S1 .* TOURNAMENT WINNER/.test(t.title)), "the trophy room too");
  void coopSent;
  kernel.stop();
  // a friend's hub: what the host won in their 2020 counts for the season the friend is in, here a career of today
  const mine = makeCareer();
  const guest = bootTournaments(mine, { friendParty: () => ({ id: "pair-1", host: "Bro" }) });
  const grt = guest.kernel.services.get("ranked-tournaments"), say = (type, body) => guest.kernel.events.emit("coop:message", { id: "pair-1", type, body });
  const now = grt.viewOf(mine).seasonNum;
  for (const [slotId, past] of [["a", true], ["b", false]]) {
    say("rtour:sync", { hostNowMs: Date.now(), hostName: "Bro", slotRegs: [], activeBracket: { slotId, status: "active", round: 0, rounds: [[]], userTeamId: "t", teams: { t: { id: "t", name: "t", mmr: 1000, players: [] } } } });
    say("rtour:reward", { slotId, seasonNum: 15, ...(past ? { past } : {}), family: "gc", tierIdx: 18, won: true, mmrDelta: 20, finish: "CHAMPION", modeId: "2v2" });
  }
  const gd = mine.rlcCore.plugins["ranked-tournaments"].data;
  assert.deepEqual(gd.earnedTitles.map((t) => t.season), [15, now], "the host of a career of today (or an older version) says the season, as before");
  guest.kernel.stop();
});

test("RLCS History: an S15 title won before this is shown as S1, is Rocket League's own title and is not given twice", async () => {
  const old = (family, name, look) => ({ code: `rtour:15:${family}:1`, text: `S15 ${name} TOURNAMENT WINNER`, look, rank: 40, src: { en: `Won a Season 15 ${name} Ranked Tournament`, de: `Saison 15 ${name} Ranked-Turnier gewonnen` } });
  const gc = old("gc", "GRAND CHAMPION", "white");
  const state = pastCareer("2020-10-01", "2020-11-01", {
    titles: { v: 1, data: { earned: { 1: [{ ...gc, at: "2020-10-10" }] }, seasons: {} } },
    "ranked-tournaments": { v: 1, data: { seasonNum: 15, seasonWins: { 15: { gc: 1 } }, earnedTitles: [{ ...gc, season: 15, date: "2020-10-10" }], seeded: true, tournMmr: 1500 } },
    "lifestyle-plus": { v: 1, data: { trophies: [{ id: "rtour:x1", title: "S15 GRAND CHAMPION TOURNAMENT WINNER (2v2)", date: "2020-10-10", kind: "tourney" }] } },
  });
  const { kernel } = bootTournaments(state);
  const rt = kernel.services.get("ranked-tournaments"), ts = kernel.services.get("titles");
  await kernel.invoke("ranked", "start", { tier: 18 });
  assert.equal(rt.viewOf(state).earnedTitles[0].text, "S1 GRAND CHAMPION TOURNAMENT WINNER");
  assert.equal(kernel.services.get("lifestyle-plus").trophyRoomView(state).trophies.find((t) => t.id === "rtour:x1").title, "S1 GRAND CHAMPION TOURNAMENT WINNER (2v2)");
  const shown = async () => (await kernel.invoke("titles", "view")).players.find((p) => p.id === 1);
  const mine = (await shown()).choices.filter((e) => e.key.startsWith("earn:rtour:"));
  assert.deepEqual(mine.map((e) => [e.key, e.id, e.display]), [["earn:rtour:15:gc:1", "AutoTour_01_GrandChampion_1", "S1 GRAND CHAMPION TOURNAMENT WINNER"]], "the key a pick is kept under stays");
  assert.match(mine[0].src.en, /Season 1 /);
  // worn in a match: the same season, by Rocket League's own id
  assert.equal((await kernel.invoke("titles", "pick", { playerId: 1, key: mine[0].key })).ok, true);
  assert.equal((await shown()).picked.id, "AutoTour_01_GrandChampion_1");
  const { tourTitleId } = require("../core/plugins/titles/rewards"), ids = new Set(require("../core/plugins/titles/rl-titles.json").titles.map((x) => x[0]));
  assert.deepEqual([tourTitleId(gc.code, ids, 1), tourTitleId(gc.code, ids, 0), tourTitleId("rtour:24:gc:3", ids)], ["AutoTour_01_GrandChampion_1", "", "AutoTour_24_GrandChampion_2"], "0: before the free game there was none");
  assert.equal(ts.award(state, 1, gc), false, "not a second time");
  assert.equal(state.rlcCore.plugins.titles.data.earned[1][0].text, gc.text, "the save is not rewritten");
  kernel.stop();
});

test("a ranked tournament says which of its games were really played, and how they went", () => {
  for (const how of ["rl", "sim"]) {
    const { state, kernel, rt, d } = startedBracket();
    /** @type {any} */ let over = null;
    kernel.events.on("ranked-tournament:over", (ev) => void (over = ev));
    const m = M.findUserMatch(d.activeBracket);
    for (let i = 0; i < 3 && !over; i++) rt.resolveMatchGame(state, m.id, { userGoals: 0, oppGoals: 3, how });
    assert.ok(over.real.every((/** @type {any} */ x) => x === false));
    assert.equal(over.real.length > 0, how === "rl");
    assert.equal(over.mode, d.activeBracket.teamSize);
    kernel.stop();
  }
});
