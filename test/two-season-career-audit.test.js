// @ts-check
"use strict";

/**
 * Brutal 2-Full-Season Career Endurance, Multi-Mode (Player, Manager, Road to Pro FA, Kick Off),
 * Cross-System Integration (Boostcord `social`, `bot-tuning`, `ranked`, `titles`, `road-to-pro`),
 * Fuzzing, and Full UI Rendering Audit (Desktop + In-Game across EN / RU / DE) for BoostHub MegaPack.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { objectTarget } = require("../core/kernel/hooks");
const { loadWindow, text } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");
const Discord = require("../core/plugins/road-to-pro/discord");

const PLUGINS_DIR = path.join(__dirname, "..", "core", "plugins");
const MEGAPACK_ALL = [
  "career-sync",
  "lifestyle-plus",
  "pro-circuit-ops",
  "media-agents-drama",
  "legacy-pro-arc",
  "live-meta-politics",
  "ranked-tournaments",
];
const ECOSYSTEM_PLUGINS = [...MEGAPACK_ALL, "ranked", "titles", "social", "bot-tuning"];

function addDays(iso, delta) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

function makeRichWorld({ mode = "player", userTeamId = 10, wallet = 250000, kickoff = false } = {}) {
  const regions = ["eu", "eu", "eu", "na", "na", "mena", "sam", "oce"];
  const nations = ["FR", "GB", "DE", "RU", "US", "SA", "BR", "AU", "ES", "NL"];
  const vanillaStyles = ["bruiser", "relentless", "tiki_taka", "anticipate", "technical", "trickster"];
  const teams = [];
  const players = [];
  let pid = 1;

  // Build 20 realistic clubs with 3-4 players each (total ~72 club players + 12 Free Agents = 84 players!)
  for (let i = 0; i < 20; i++) {
    const tid = (i + 1) * 10;
    const reg = regions[i % regions.length];
    const teamPlayerIds = [];
    for (let slot = 0; slot < 3; slot++) {
      const id = pid++;
      const isUser = mode === "player" && id === 1;
      const rating = isUser ? 86 : Math.min(95, 72 + ((i * 3 + slot * 5) % 22));
      const p = {
        id,
        name: isUser ? "Slipz" : `Pro_${i + 1}_${slot + 1}`,
        teamId: isUser && userTeamId === -1 ? -1 : tid,
        rating,
        potential: Math.min(99, rating + 5),
        age: isUser ? 17 : 16 + ((id * 7) % 10),
        wage: isUser && userTeamId === -1 ? 0 : 1200 + (rating - 70) * 350,
        followers: isUser ? 190000 : 10000 + ((id * 17321) % 340000),
        nation: isUser ? "RU" : nations[id % nations.length],
        playstyle: vanillaStyles[id % vanillaStyles.length],
        titles: isUser ? 1 : (id % 5 === 0 ? 2 : 0),
        retired: false,
        squadRole: "starter",
        season: { goals: 18 + (id % 25), assists: 12 + (id % 18), saves: 15 + (id % 20), wins: 6 + (id % 10), mvps: id % 4 },
      };
      players.push(p);
      if (p.teamId === tid) teamPlayerIds.push(id);
    }
    teams.push({
      id: tid,
      name: i === 0 ? "Midline Esports" : i === 1 ? "Team Vitality" : i === 2 ? "Karmine Corp" : i === 3 ? "Team Falcons" : `RLCS Club ${i + 1}`,
      region: reg,
      budget: i < 4 ? 750000 : 120000 + i * 25000,
      prestige: Math.max(30, 96 - i * 3),
      color: i % 2 === 0 ? "#38bdf8" : "#e5b453",
      playerIds: teamPlayerIds,
    });
  }

  // Add 12 world Free Agents (teamId = -1) to catch any FA-pollution bug!
  for (let f = 0; f < 12; f++) {
    const id = pid++;
    players.push({
      id,
      name: `WorldFA_${f + 1}`,
      teamId: -1,
      rating: 73 + (f % 11),
      potential: 84,
      age: 16 + (f % 6),
      wage: 0,
      followers: 1500 + f * 700,
      nation: nations[f % nations.length],
      playstyle: vanillaStyles[f % vanillaStyles.length],
      titles: 0,
      retired: false,
      season: { goals: 4, assists: 3, saves: 5, wins: 2, mvps: 0 },
    });
  }

  const mate1 = players[1];
  const mate2 = players[2];
  return {
    mode,
    kickoff,
    season: 1,
    startDate: "2026-09-01",
    currentDate: "2026-09-01",
    economy: "real",
    userPlayerId: mode === "player" ? 1 : null,
    userTeamId: mode === "manager" ? 10 : userTeamId,
    wallet: { balance: wallet },
    nextId: 5000,
    inbox: [],
    news: [],
    memories: [],
    playstyles: { 1: "technical", 2: "tiki_taka", 3: "anticipate" },
    social: { posts: [], follows: [], followedBy: [] },
    fixtures: [],
    events: [],
    teams,
    players,
    rlcCore: {
      v: 1,
      settings: {},
      world: { condition: {}, relations: {}, timeline: [], wallet: [] },
      plugins: {
        lifestyle: {
          v: 1,
          data: {
            home: { id: "villa", mode: "own", rooms: { setup: 2, lounge: 2 } },
            lux: { car: "hyper", watch: "gold" },
          },
        },
        "car-presets": {
          v: 1,
          data: {
            active: 0,
            presets: [{ id: "p0", name: "Fennec Gold", body: "Fennec" }],
          },
        },
        "road-to-pro": {
          v: 2,
          data: {
            day: "2026-09-01",
            name: "Slipz",
            region: "EU",
            mmr: 1850,
            chem: 76,
            rep: 45,
            teamName: "Midline Stack",
            stack: [mate1.name, mate2.name],
            friends: [mate1.name, mate2.name],
            contacts: [
              { id: `c:${mate1.name}`, playerId: mate1.id, name: mate1.name, mmr: 1820, type: "loyal" },
              { id: `c:${mate2.name}`, playerId: mate2.id, name: mate2.name, mmr: 1810, type: "quiet" },
            ],
            friendMeta: {
              [mate1.name]: { since: "2026-08-01", chem: 76, talks: 2 },
              [mate2.name]: { since: "2026-08-01", chem: 74, talks: 1 },
            },
            feed: [],
            usedReplies: [],
          },
        },
      },
    },
  };
}

function bootFullEcosystem(state) {
  const base = tempDir("rlc-2season-");
  const builtin = path.join(base, "builtin");
  for (const id of ECOSYSTEM_PLUGINS) {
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

  const bmSent = [];
  const hookedMods = new Map();
  let lang = "en";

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
  const fakeMain = {
    botTomlFor(player, points, _difficulty, _slot) {
      return fakeEngine.botRating(Number(points) || Number(player?.rating) || 75);
    },
  };
  const fakeEngine = {
    botRating(r) {
      return Number(r) || 75;
    },
  };
  kernel.addHookResolver("titles", (n) => (typeof fakeTitlesObj[n] === "function" ? objectTarget(fakeTitlesObj, n) : null));
  kernel.addHookResolver("main", (n) => (typeof fakeMain[n] === "function" ? objectTarget(fakeMain, n) : null));
  kernel.addHookResolver("engine", (n) => (typeof fakeEngine[n] === "function" ? objectTarget(fakeEngine, n) : null));

  kernel.game = {
    state: () => state,
    careerType: (s) => (s && s.mode === "manager" ? "manager" : "player"),
    matchRunning: () => false,
    scopeGet: (scope, name) => {
      if (scope === "league" && name === "isPlayerCareer") return (s) => !!s && s.mode === "player";
      if (scope === "league" && name === "realMoney") return (s) => (s && s.economy === "real" ? 1 : 0.05);
      if (scope === "league" && name === "worldData") return (s) => (s?.rlcCore?.world || {});
      if (scope === "titles" && name in fakeTitlesObj) return fakeTitlesObj[name];
      if (scope === "main" && name === "botCarFor") return (pl, team, _d, _c, _h, _df, seat) => ({ name: pl.name, team, seat });
      return null;
    },
    hook: (_scope, _name, fn) => {
      const key = `${_scope}:${_name}`;
      hookedMods.set(key, fn);
      return () => hookedMods.delete(key);
    },
    language: () => lang,
    setLanguage: (l) => { lang = l; },
    save: () => {},
  };
  kernel.language = () => lang;
  kernel.services.provide("bm-plugin", {
    send: (cmd) => { bmSent.push(cmd); return true; },
    status: () => ({ alive: true }),
  });

  kernel.start();
  return { kernel, bmSent, fakeMain, setLanguage: (l) => { lang = l; } };
}

function assertNoNaN(obj, label) {
  const seen = new WeakSet();
  function walk(val, p) {
    if (typeof val === "number") {
      assert.ok(Number.isFinite(val), `${label}: non-finite number (${val}) at ${p}`);
      return;
    }
    if (!val || typeof val !== "object") return;
    if (seen.has(val)) return;
    seen.add(val);
    if (Array.isArray(val)) {
      for (let i = 0; i < val.length; i++) walk(val[i], `${p}[${i}]`);
    } else {
      for (const [k, v] of Object.entries(val)) walk(v, `${p}.${k}`);
    }
  }
  walk(obj, "root");
}

// ============================================================================================================
// TEST 1: PRO PLAYER CAREER — 2 FULL SEASONS (730 DAYS) ENDURANCE + FULL CROSS-SYSTEM & BOT-TUNING AUDIT
// ============================================================================================================
test("Pro Player Career: 2 full seasons (730 days) exercise every MegaPack mechanic, Boostcord, bot-tuning & Ranked Tournaments with zero bugs", async () => {
  const state = makeRichWorld({ mode: "player", userTeamId: 10, wallet: 350000 });
  const { kernel, bmSent, fakeMain } = bootFullEcosystem(state);

  for (const id of ECOSYSTEM_PLUGINS) {
    assert.equal(kernel.plugins.get(id)?.status, "active", `plugin ${id} active`);
  }

  const cs = kernel.services.get("career-sync");
  const lp = kernel.services.get("lifestyle-plus");
  const ops = kernel.services.get("pro-circuit-ops");
  const mad = kernel.services.get("media-agents-drama");
  const leg = kernel.services.get("legacy-pro-arc");
  const lmp = kernel.services.get("live-meta-politics");
  const rt = kernel.services.get("ranked-tournaments");
  const bt = kernel.services.get("bot-tuning");

  // Initialize Ranked so Ranked queue cap + Tournament lock both run on real Ranked state!
  assert.equal((await kernel.invoke("ranked", "start", { tier: 18 })).ok, true);

  const u = state.players[0];
  const mate1 = state.players[1];
  const mate2 = state.players[2];
  const faSnapshotBefore = state.players.filter((p) => p.teamId === -1).map((p) => ({
    id: p.id,
    cond: state.rlcCore.world.condition[p.id] ? { ...state.rlcCore.world.condition[p.id] } : null,
  }));

  // Track major milestone checks across 730 days
  let sawAiTourneyTitle = false;
  let sawAiDomino = false;
  let sawAiRumor = false;
  let sawPickemAutoGraded = false;
  let sawMediaOrgPayout = false;
  let sawVenturePayout = false;
  let sawRegenSpawn = false;
  let sawLoanReturn = false;
  let sawLastDanceAutoComplete = false;
  let sawShadyRugPull = false;
  let sawBotTuningPlanOk = 0;

  let curDate = state.currentDate;
  let fixSeq = 1;

  for (let day = 1; day <= 730; day++) {
    curDate = addDays(curDate, 1);
    state.currentDate = curDate;

    // Season rollovers at Day 365 (Season 1 -> 2) and Day 730 (Season 2 -> 3)
    if (day === 365 || day === 730) {
      state.season += 1;
      u.age += 1;
      u.titles = (u.titles || 0) + 1;
      state.memories.push({
        id: `mem-s${state.season}`,
        kind: "trophy",
        title: `RLCS Season ${state.season - 1} Major Champion`,
        date: curDate,
        teamId: u.teamId,
        playerId: u.id,
      });
    }

    const balBefore = state.wallet.balance;
    const playersBefore = state.players.length;
    kernel.events.emit("game:day-advanced", { state, date: curDate });

    // Detect passive ecosystem events
    const lpData = state.rlcCore.plugins["lifestyle-plus"].data;
    const opsData = state.rlcCore.plugins["pro-circuit-ops"].data;
    const madData = state.rlcCore.plugins["media-agents-drama"].data;
    const legData = state.rlcCore.plugins["legacy-pro-arc"].data;
    const lmpData = state.rlcCore.plugins["live-meta-politics"].data;
    const rtData = state.rlcCore.plugins["ranked-tournaments"].data;

    if (rtData.aiWinners.length > 0) sawAiTourneyTitle = true;
    if (opsData.dominoes.length > 0) sawAiDomino = true;
    if (madData.rumors.length > 0) sawAiRumor = true;
    if (lmpData.pickemCoins.length > 0) sawPickemAutoGraded = true;
    if (lmpData.mediaOrg && state.wallet.balance > balBefore) sawMediaOrgPayout = true;
    if (Object.keys(lpData.ventures).length > 0 && state.wallet.balance > balBefore) sawVenturePayout = true;
    if (lpData.grants.spawnedNames.length > 0 || state.players.length > playersBefore) sawRegenSpawn = true;
    if (madData.sponsors.some((s) => s.scamTriggered)) sawShadyRugPull = true;

    // --- Scripted Player Lifecycle across 2 Full Seasons ---

    // Day 5: Lifestyle+ (#1 Party, #2 Car Vlog & Rookie Gift, #3 LAN Tunnel Fit -> Merch, #5 Buy Ventures, #6 Fund Youth Grants)
    if (day === 5) {
      assert.equal((await kernel.invoke("lifestyle-plus", "host", { style: "party" })).ok, true);
      // Cooldown prevents spamming party same day
      assert.equal((await kernel.invoke("lifestyle-plus", "host", { style: "party" })).ok, false);
      assert.equal((await kernel.invoke("lifestyle-plus", "carVlog", { mateId: mate1.id })).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "hypercarArrival", {})).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "tunnelFit", { style: "merch" })).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "buyVenture", { id: "cafe" })).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "buyVenture", { id: "peripherals" })).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "buyVenture", { id: "bootcamp_center" })).ok, true);
      state.wallet.balance += 250000;
      assert.equal((await kernel.invoke("lifestyle-plus", "buyVenture", { id: "tier2_stake", targetOrgId: 30 })).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "fundGrant", { tierId: "national" })).ok, true);
      assert.equal((await kernel.invoke("lifestyle-plus", "fundGrant", { tierId: "grassroots" })).ok, true);
      assert.equal(lpData.grants.points >= 4, true, "Reached Nation Ambassador threshold");
    }

    // Day 12: Pro Circuit Ops (#10 Pitstop, #13 Clauses, #20 Scrim, #22/#23 Bootcamp, #28 Teamhouse fight -> Boostcord + RtP Discord!)
    if (day === 12) {
      assert.equal((await kernel.invoke("pro-circuit-ops", "scrim", { focus: "kickoffs" })).ok, true);
      assert.equal((await kernel.invoke("pro-circuit-ops", "pitstop", { directive: "aggressive_demos" })).ok, true);
      assert.equal((await kernel.invoke("pro-circuit-ops", "clauses", { missedLanExit: true, buyout: 180000 })).ok, true);
      assert.equal((await kernel.invoke("pro-circuit-ops", "bootcamp", { lanName: "NA Major", hostRegion: "na", copay: true })).ok, true);
      assert.equal(String(cs.getRankedRegionOverride(state)?.region || "").toLowerCase(), "na", "Foreign Ranked server switched to NA");

      assert.equal((await kernel.invoke("pro-circuit-ops", "housing", { mode: "teamhouse" })).ok, true);
      const thEv = ops.triggerTeamhouseEvent(state);
      assert.ok(thEv && thEv.choices.length >= 2);
      const conflictChoice = thEv.choices.find((c) => c.conflict);
      assert.equal((await kernel.invoke("pro-circuit-ops", "houseChoice", { choiceId: conflictChoice.id })).ok, true);

      // Verify REAL Boostcord (`social` plugin) opens our thread & renders our pushed DM + cold conflict reply!
      const socView = await kernel.invoke("social", "view", {});
      assert.equal(socView.ok, true, "Boostcord social view works after pushDirectMessage");
      assert.ok(Array.isArray(socView.threads) && socView.threads.some((t) => t.pid === thEv.mateId && t.preview && t.preview.text.length > 5), "Boostcord thread list shows non-empty preview of pushed DM!");
      const socThread = await kernel.invoke("social", "thread", { pid: thEv.mateId });
      assert.ok(socThread && Array.isArray(socThread.messages) && socThread.messages.length >= 1 && socThread.messages[0].text.length > 5, "Boostcord thread renders pushed DM text!");
      const msgCountBefore = socThread.messages.length;
      const sendRes = await kernel.invoke("social", "send", { pid: thEv.mateId, key: "smalltalk" });
      assert.equal(sendRes.ok, true, "Boostcord send works during Teamhouse conflict");
      const socAfter = await kernel.invoke("social", "thread", { pid: thEv.mateId });
      assert.ok(socAfter.messages.length >= msgCountBefore + 2, "Teammate replied to smalltalk in Boostcord");
      assert.ok(socAfter.messages[socAfter.messages.length - 1].text.length > 5, "Teammate conflict override reply in Boostcord is non-empty!");

      // Verify REAL RtP Discord respects conflict tone & shows capped chem!
      const rtpData = state.rlcCore.plugins["road-to-pro"].data;
      const syncCtx = { resolveTone: (nm) => cs.resolveTone(state, nm, "rtp-discord", "en") };
      const askRes = Discord.handleAction(rtpData, { type: "askPlans", name: thEv.mateName }, [], [], syncCtx);
      assert.ok(askRes && askRes.reply && askRes.commitment === "wandering", "RtP Discord askPlans reflects conflict & wandering commitment");
      const freeRes = Discord.handleAction(rtpData, { type: "freeTalk", to: thEv.mateName, text: "yo wanna q?" }, [], [], syncCtx);
      assert.ok(freeRes && freeRes.reply && freeRes.conflict === true, "RtP Discord freeTalk reflects conflict reply");
    }

    // Day 25: Media, Agents & Drama (#44 Agents, #45 Package Deal + Betrayal -> Nemesis <= -70, #46 Shady Sponsor, #47 Podcast, #48 TwitLonger, #49 Merch)
    if (day === 25) {
      assert.equal((await kernel.invoke("media-agents-drama", "switchAgent", { agentId: "shark" })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "signSponsor", { category: "peripherals" })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "signSponsor", { category: "shady_crypto" })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "podcast", { answerId: "diplomat" })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "twitlonger", { theses: ["org_mismanagement", "drop_receipts"], targetName: "Management" })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "merchDrop", { itemId: "hoodie", batch: 250, price: 65 })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "rumorAction", { action: "managed_leak" })).ok, true);

      // Boost chem with mate2 to sign Package Deal, then betray solo -> verify real Nemesis (<= -70)!
      cs.setRelationBoth(state, u.id, mate2.id, 60, "test-pact");
      assert.equal((await kernel.invoke("media-agents-drama", "packageDeal", { partnerId: mate2.id })).ok, true);
      assert.equal((await kernel.invoke("media-agents-drama", "packageDeal", { breakSolo: true })).ok, true);
      const relAfter = state.rlcCore.world.relations[`${mate2.id}>${u.id}`]?.score ?? 0;
      assert.ok(relAfter <= -70, `Package Deal betrayal should drop mate relation to Nemesis <= -70 (got ${relAfter})`);
    }

    // Day 40: School Exam Week (#40*) -> Study enforces REAL Ranked daily cap, Skip blocks LAN Bootcamp!
    if (day === 40) {
      legData.school.examActive = true;
      legData.school.examUntil = addDays(curDate, 7);
      assert.equal((await kernel.invoke("legacy-pro-arc", "examChoice", { choice: "study" })).ok, true);
      const cap = cs.getDailyRankedCap(state);
      assert.ok(cap && cap.max <= 3, "Study sets daily Ranked cap");
      // Simulate playing up to daily cap in Ranked, then verify next ranked.queue() is blocked!
      const rkData = state.rlcCore.plugins.ranked.data;
      rkData.me.today = { date: curDate, games: cap.max, sims: cap.max, real: 0 };
      const cappedQ = await kernel.invoke("ranked", "queue", { mode: 2, how: "sim" });
      assert.equal(cappedQ.ok, false, "Ranked queue enforces School dailyRankedCap!");
      assert.equal(cappedQ.error, "roadCap");
      rkData.me.today = { date: curDate, games: 0, sims: 0, real: 0 };
    }

    // Day 55: Test skip_grind as low-wage youth -> lanBlockedByParents blocks LAN Bootcamp!
    if (day === 55) {
      const savedWage = u.wage;
      u.wage = 800;
      legData.school.examActive = true;
      legData.school.examUntil = addDays(curDate, 7);
      assert.equal((await kernel.invoke("legacy-pro-arc", "examChoice", { choice: "skip_grind" })).ok, true);
      const blockedBoot = await kernel.invoke("pro-circuit-ops", "bootcamp", { lanName: "Blocked Major", hostRegion: "na" });
      assert.equal(blockedBoot.ok, false, "Parents grounded youth player — LAN bootcamp blocked!");
      assert.equal(blockedBoot.error, "parents-blocked");
      legData.school.lanBlockedByParents = false;
      u.wage = savedWage;
    }

    // Day 70: Live Meta & Politics (#50 Timeout, #53 All-Star, #54 Pick'Em, #55 Live Bounties, B2 Media Org, B3 PA Law)
    if (day === 70) {
      assert.equal((await kernel.invoke("live-meta-politics", "allStarCampaign", {})).ok, true);
      const asFin = await kernel.invoke("live-meta-politics", "allStarFinalize", {});
      assert.equal(asFin.ok, true);
      assert.ok(asFin.result.userRank >= 1, "User never cut off by All-Star 60-player slice!");
      assert.equal((await kernel.invoke("live-meta-politics", "pickem", { threeZero: "Midline Esports", zeroThree: "RLCS Club 20", champion: "Midline Esports" })).ok, true);
      // Twitch-Live-Only Tiered Multi-Match Bounty + Zero In-Match Right-Side Panels!
      assert.equal((await kernel.invoke("live-meta-politics", "armBounty", { templateId: "t1_shutout1" })).error, "not-live", "Offline player cannot arm Twitch bounties!");
      state.rlcCore.plugins["creator-hub"] = { data: { ch: { twitch: { followers: 8000, live: { title: "RLCS Grind", viewers: 320 } } } } };
      assert.equal((await kernel.invoke("live-meta-politics", "armBounty", { templateId: "t1_shutout1" })).ok, true, "Live Twitch streamer arms Tier-1 Shutout Bounty");
      assert.ok(lmpData.activeBounty && lmpData.activeBounty.id === "t1_shutout1", "Twitch Stream Bounty armed");
      const bBefore = state.wallet.balance;
      kernel.events.emit("bm:match-event", { type: "kickoff", score: [0, 0] });
      kernel.events.emit("bm:match-event", { type: "goal", my: true, player: u.name });
      kernel.events.emit("bm:match-event", { type: "end" });
      assert.equal(lmpData.activeBounty?.status, "claimable", "Shutout win completes bounty and offers Cash Out / Double or Nothing!");
      assert.equal((await kernel.invoke("live-meta-politics", "claimBounty", {})).ok, true, "Claiming Twitch Bounty pays out into wallet!");
      assert.ok(state.wallet.balance > bBefore, "Twitch Bounty paid out into wallet!");

      // Found Media Org (B2) & vote PA Law (B3)
      state.wallet.balance += 300000;
      assert.equal((await kernel.invoke("live-meta-politics", "foundOrg", { name: "Nexus Pulse", tag: "NXP" })).ok, true);
      assert.equal((await kernel.invoke("live-meta-politics", "paVote", { billId: "anti_jail_cap" })).ok, true);
      // Re-voting enacted law or voting twice in same season must fail!
      assert.equal((await kernel.invoke("live-meta-politics", "paVote", { billId: "anti_jail_cap" })).ok, false);
    }

    // Day 400 (Season 2): Vote second PA Law (`broad_prizes`)!
    if (day === 400) {
      assert.equal((await kernel.invoke("live-meta-politics", "paVote", { billId: "broad_prizes" })).ok, true);
    }

    // Day 95: Playstyle Retraining (#36), Scene Influence (#38*), Festival (#37), Hype (#29) & Guarantee (#32)
    if (day === 95) {
      assert.equal((await kernel.invoke("legacy-pro-arc", "retrain", { style: "playmaker" })).ok, true);
      assert.equal((await kernel.invoke("legacy-pro-arc", "publishSettings", {})).ok, true);
      assert.equal((await kernel.invoke("legacy-pro-arc", "festival", { offerId: "heatseeker_cup", decision: "accept" })).ok, true);
      assert.equal((await kernel.invoke("legacy-pro-arc", "hypeStep", { style: "cocky_trash" })).ok, true);
      assert.equal((await kernel.invoke("legacy-pro-arc", "guarantee", { id: "sweep_rival" })).ok, true);
    }

    // Day 140: Request 1-Split Loan (#14) -> moves player & auto-returns after 60 days without fake derby!
    if (day === 140) {
      const origClub = u.teamId;
      const loanRes = await kernel.invoke("pro-circuit-ops", "loan", {});
      assert.equal(loanRes.ok, true);
      assert.notEqual(u.teamId, origClub, "Loan moved user to destination club");
      assert.equal(state.userTeamId, u.teamId, "state.userTeamId updated on loan");
      // Double loan blocked
      assert.equal((await kernel.invoke("pro-circuit-ops", "loan", {})).ok, false);
    }
    if (day === 205 && opsData.loan === null && u.teamId === 10) {
      sawLoanReturn = true;
    }

    // Day 62 (BEFORE PA anti_jail_cap law!): Contract Jail (#13) via real squadRole='sub' + Escape via Insider (#Free)
    if (day === 62) {
      const c = ops.ensureClauses(state);
      c.buyout = c.marketValue * 3;
      u.squadRole = "sub";
      kernel.events.emit("game:day-advanced", { state, date: curDate });
      const vJail = await kernel.invoke("pro-circuit-ops", "view", {});
      assert.equal(vJail.jailed, true, "Contract Jail triggered via real squadRole='sub' + 3x buyout");
      assert.equal(cs.hasTag(state, "contract_jail"), true, "contract_jail tag published to career-sync");
      const esc = await kernel.invoke("pro-circuit-ops", "escapeJail", { route: "insider" });
      assert.equal(esc.ok, true, "Escaped Contract Jail via Insider");
      u.squadRole = "starter";
    }

    // Day 260: Respond to Shady Sponsor Rug-Pull if triggered, or trigger & apologize cleanly
    if (day === 260) {
      const shady = madData.sponsors.find((s) => s.category === "shady_crypto");
      if (shady && !shady.scamTriggered) {
        mad.triggerScamScandal(state, shady.id);
        sawShadyRugPull = true;
      }
      if (shady && !shady.apologyDone) {
        const ap = await kernel.invoke("media-agents-drama", "apology", { sponsorId: shady.id, tone: "sincere_refund" });
        assert.equal(ap.ok, true, "Sincere refund apology resolved rug-pull scandal");
      }
    }

    // Day 310: Announce The Last Dance (#42) -> auto-completes on Season 1->2 rollover (Day 365)!
    if (day === 310) {
      assert.equal((await kernel.invoke("legacy-pro-arc", "lastDance", {})).ok, true);
    }
    if (day === 366 && legData.lastDance.completed && u.retired === true) {
      sawLastDanceAutoComplete = true;
      // Day 366: Unretire (#43) — Full Comeback for Season 2!
      const unret = await kernel.invoke("legacy-pro-arc", "unretire", { kind: "full_comeback" });
      assert.equal(unret.ok, true, "Unretirement comeback succeeded for Season 2!");
      assert.equal(u.retired, false, "u.retired restored to false");
    }

    // Day 420: Play 3x SSL Ranked Tournaments in Season 2 -> earn Glowing Pink SSL Title!
    if (day === 420) {
      rtData.seeded = true;
      rtData.tournMmr = 1960; // SSL
      const baseHour = (Math.floor(Date.now() / 3600000) + 4) * 3600000;
      for (let winRun = 0; winRun < 3; winRun++) {
        const slotStart = baseHour + winRun * 3600000;
        assert.equal(rt.registerForTournament(state, { nowMs: slotStart - 600000 }).ok, true);
        assert.equal(rt.startTournamentBracket(state, { nowMs: slotStart }).ok, true);
        for (let guard = 0; guard < 15 && rtData.activeBracket?.status === "active"; guard++) {
          const um = rt.model.findUserMatch(rtData.activeBracket);
          assert.ok(um, "found user tournament match");
          const r = rt.resolveMatchGame(state, um.id, { userGoals: 5, oppGoals: 1, how: "sim" });
          assert.equal(r.ok, true);
        }
        assert.equal(rtData.activeBracket?.userWon, true);
      }
      const pink = rtData.earnedTitles.find((t) => t.look === "pink" && /SUPERSONIC LEGEND TOURNAMENT WINNER/i.test(t.text));
      assert.ok(pink, "Earned Glowing Pink SSL Tournament Winner title in Season 2!");
    }

    // Every 6 days: simulate a competitive RLCS match + test bot-tuning plan() integration!
    if (day % 6 === 0 && !u.retired) {
      const oppTeam = state.teams[(day / 6) % state.teams.length];
      if (oppTeam && oppTeam.id !== u.teamId) {
        const won = (day % 18) !== 0; // ~67% winrate + occasional 0-3 sweep loss
        const fx = {
          id: `fx-${fixSeq++}`,
          homeId: u.teamId,
          awayId: oppTeam.id,
          homeScore: won ? 3 : 0,
          awayScore: won ? 1 : 3,
          bestOf: 5,
          event: "RLCS Regional",
          played: true,
        };
        state.fixtures.push(fx);

        // Test REAL bot-tuning around-hook (`main:botTomlFor` + `engine:botRating` + `career-sync` botMods) on BOTH RLCS & rlcTourney!
        state.pendingMatch = { fixtureId: fx.id };
        const careerBotRating = fakeMain.botTomlFor(mate1, mate1.rating, { id: "pro" }, "t0_0");
        assert.ok(Number.isFinite(careerBotRating), "bot-tuning main:botTomlFor runs cleanly on RLCS fixture with career-sync active");
        const tourneyFx = { ...fx, id: `${fx.id}-t`, rlcTourney: true };
        state.fixtures.push(tourneyFx);
        state.pendingMatch = { fixtureId: tourneyFx.id };
        const tourneyBotRating = fakeMain.botTomlFor(mate1, mate1.rating, { id: "pro" }, "t0_0");
        assert.ok(Number.isFinite(tourneyBotRating), "bot-tuning main:botTomlFor runs cleanly on rlcTourney fixture (skips career-sync mods)");
        state.fixtures.pop();
        state.pendingMatch = null;
        sawBotTuningPlanOk++;

        // Occasionally test failed match launch (`ok: false`) — must NOT corrupt state!
        if (day % 60 === 0) {
          kernel.events.emit("game:match-finished", { ok: false, state, fixture: fx });
        } else {
          kernel.events.emit("game:match-finished", {
            ok: true,
            state,
            fixture: fx,
            result: { homeScore: fx.homeScore, awayScore: fx.awayScore, bestOf: 5 },
          });
        }
      }
    }

    // Periodic deep invariant check (every 15 days + final day)
    if (day % 15 === 0 || day === 730) {
      assertNoNaN(state.wallet, `Day ${day} wallet`);
      assertNoNaN(state.rlcCore.plugins["career-sync"].data, `Day ${day} career-sync`);
      assertNoNaN(lpData, `Day ${day} lifestyle-plus`);
      assertNoNaN(opsData, `Day ${day} pro-circuit-ops`);
      assertNoNaN(madData, `Day ${day} media-agents-drama`);
      assertNoNaN(legData, `Day ${day} legacy-pro-arc`);
      assertNoNaN(lmpData, `Day ${day} live-meta-politics`);
      assertNoNaN(rtData, `Day ${day} ranked-tournaments`);

      // Array cap enforcement (zero unbounded save bloat!)
      assert.ok(state.rlcCore.plugins["career-sync"].data.tags.length <= 80, "career-sync tags capped");
      assert.ok(lpData.trophies.length <= 120, "trophies capped");
      assert.ok(lpData.grants.spawnedNames.length <= 40, "spawnedNames capped");
      assert.ok(madData.rumors.length <= 30, "rumors capped");
      assert.ok(madData.sponsors.length <= 20, "sponsors capped");
      assert.ok(madData.twitlongers.length <= 30, "twitlongers capped");
      assert.ok(madData.merchHistory.length <= 30, "merchHistory capped");
      assert.ok(rtData.aiWinners.length <= 20, "aiWinners capped");
    }
  }

  // Verify ALL cross-season living-world milestones actually fired organically!
  assert.equal(state.season, 3, "Completed 2 full seasons (Season 1 -> 2 -> 3)");
  assert.equal(sawAiTourneyTitle, true, "Autonomous AI pros won Ranked Tournaments & earned titles");
  assert.equal(sawAiDomino, true, "Autonomous AI Silly Season dominoes triggered");
  assert.equal(sawAiRumor, true, "Autonomous ShiftPulseRL rumors generated");
  assert.equal(sawPickemAutoGraded, true, "Pick'Em auto-graded into Trophy Room coin");
  assert.equal(sawMediaOrgPayout, true, "Media Org paid weekly sponsor income");
  assert.equal(sawVenturePayout, true, "Business Ventures paid weekly passive profit");
  assert.equal(sawRegenSpawn, true, "Regional Youth Grants spawned home-nation regens over 2 seasons");
  assert.equal(sawLoanReturn, true, "1-Split Loan cleanly returned user to parent club");
  assert.equal(sawLastDanceAutoComplete, true, "Last Dance auto-completed on season rollover & Unretirement restored career");
  assert.equal(sawShadyRugPull, true, "Shady Crypto rug-pull scandal exercised");
  assert.ok(sawBotTuningPlanOk >= 50, `bot-tuning plan() ran cleanly ${sawBotTuningPlanOk} times across 2 seasons`);
  assert.equal(state.playstyles[u.id], "playmaker", "3-week playstyle retraining persisted into state.playstyles");

  // Verify original world Free Agents were NEVER polluted by user's club events!
  for (const snap of faSnapshotBefore) {
    const afterCond = state.rlcCore.world.condition[snap.id] || null;
    assert.deepEqual(afterCond, snap.cond, `World FA #${snap.id} condition untouched by user's squad events`);
  }

  // Clean deactivation with ZERO errors (verifies no ctx.services.revoke crash!)
  assert.doesNotThrow(() => kernel.stop(), "kernel.stop() cleanly deactivates all 11 plugins");
});

// ============================================================================================================
// TEST 2: MANAGER CAREER — 2 FULL SEASONS (730 DAYS) + AI WORLD SIM + MANAGER SCOUTING RADAR
// ============================================================================================================
test("Manager Career: 2 full seasons (730 days) work across ALL 7 MegaPack plugins + AI World Sim + Tournament Scouting", async () => {
  const state = makeRichWorld({ mode: "manager", userTeamId: 10, wallet: 0 });
  const { kernel } = bootFullEcosystem(state);

  for (const id of MEGAPACK_ALL) {
    assert.equal(kernel.plugins.get(id)?.status, "active", `Manager career activates ${id}`);
  }

  // Every plugin publishes game:snapshot AND returns active: true from view/overview in Manager Career!
  const snapEv = { state, core: { plugins: {} } };
  kernel.events.emit("game:snapshot", snapEv);
  for (const id of MEGAPACK_ALL) {
    assert.ok(snapEv.core.plugins[id]?.active, `${id} publishes active snapshot in Manager Career`);
  }

  const csView = await kernel.invoke("career-sync", "overview", {});
  assert.equal(csView.active, true);
  assert.equal(csView.squadSync.length, 3, "Manager club squad has all 3 players");

  const lpView = await kernel.invoke("lifestyle-plus", "view", {});
  assert.equal(lpView.active, true);
  assert.equal(lpView.careerMode, "manager");

  // Execute Manager-capable actions across all 7 plugins!
  assert.equal((await kernel.invoke("lifestyle-plus", "host", { style: "party" })).ok, true, "Manager hosts Club Bonding Dinner");
  assert.equal((await kernel.invoke("lifestyle-plus", "tunnelFit", { style: "hoodie" })).ok, true, "Manager picks club LAN walk fit");
  assert.equal((await kernel.invoke("lifestyle-plus", "buyVenture", { id: "cafe" })).ok, true, "Manager invests club budget into venture");
  assert.equal((await kernel.invoke("lifestyle-plus", "fundGrant", { tierId: "grassroots" })).ok, true, "Manager funds youth cup");

  assert.equal((await kernel.invoke("pro-circuit-ops", "scrim", { focus: "anti_demo" })).ok, true, "Manager sets squad scrim focus");
  assert.equal((await kernel.invoke("pro-circuit-ops", "pitstop", { directive: "defensive_shell" })).ok, true, "Manager sends Race Engineer Pit-Stop directive");
  assert.equal((await kernel.invoke("pro-circuit-ops", "bootcamp", { lanName: "EU Major", hostRegion: "eu" })).ok, true, "Manager books club LAN bootcamp");
  assert.equal((await kernel.invoke("pro-circuit-ops", "housing", { mode: "teamhouse" })).ok, true, "Manager moves roster into Teamhouse");
  // Loan is Player-only -> graceful refusal in Manager mode
  assert.equal((await kernel.invoke("pro-circuit-ops", "loan", {})).ok, false);

  assert.equal((await kernel.invoke("media-agents-drama", "podcast", { answerId: "diplomat" })).ok, true, "Manager does scene podcast");
  assert.equal((await kernel.invoke("media-agents-drama", "merchDrop", { itemId: "jersey", batch: 250, price: 70 })).ok, true, "Manager launches club merch drop");
  assert.equal((await kernel.invoke("legacy-pro-arc", "retrain", { style: "positional" })).ok, true, "Manager initiates player playstyle retraining");
  assert.equal((await kernel.invoke("live-meta-politics", "allStarCampaign", {})).ok, true, "Manager runs club All-Star campaign");
  assert.equal((await kernel.invoke("live-meta-politics", "pickem", { threeZero: "Midline Esports", zeroThree: "RLCS Club 20", champion: "Midline Esports" })).ok, true);
  assert.equal((await kernel.invoke("live-meta-politics", "timeout", {})).ok, true, "Manager calls Tactical Timeout");

  // Simulate 2 Full Manager Seasons (730 days!)
  let curDate = state.currentDate;
  for (let day = 1; day <= 730; day++) {
    curDate = addDays(curDate, 1);
    state.currentDate = curDate;
    if (day === 365 || day === 730) state.season += 1;
    kernel.events.emit("game:day-advanced", { state, date: curDate });

    if (day % 10 === 0) {
      const opp = state.teams[((day / 10) % (state.teams.length - 1)) + 1];
      const fx = { id: `mfx-${day}`, homeId: 10, awayId: opp.id, homeScore: 3, awayScore: 2, bestOf: 5, played: true };
      state.fixtures.push(fx);
      kernel.events.emit("game:match-finished", { ok: true, state, fixture: fx, result: { homeScore: 3, awayScore: 2, bestOf: 5 } });
    }
    if (day % 60 === 0 || day === 730) {
      assertNoNaN(state.rlcCore, `Manager Day ${day}`);
    }
  }

  // Manager Tournament Scouting Radar must have real AI Ranked Tournament winners to scout!
  const rtMgrView = await kernel.invoke("ranked-tournaments", "view", {});
  assert.equal(rtMgrView.active, true);
  assert.equal(rtMgrView.careerMode, "manager");
  assert.ok(rtMgrView.aiWinners.length > 0, "AI players won Ranked Tournaments across 2 Manager seasons");
  const scoutRes = await kernel.invoke("ranked-tournaments", "scoutWinner", { playerId: rtMgrView.aiWinners[0].playerId });
  assert.equal(scoutRes.ok, true, "Manager scouted standout AI Ranked Tournament winner!");

  // Verify Titles plugin awarded actual colored S24/S25/S26 tournament titles to AI pros!
  const titlesStore = state.rlcCore.plugins.titles?.data;
  const awardedKeys = Object.keys(titlesStore?.earned || {});
  assert.ok(awardedKeys.length > 0, "AI Ranked Tournament winners received real titles in titles plugin");

  assert.doesNotThrow(() => kernel.stop());
});

// ============================================================================================================
// TEST 3: ROAD TO PRO FA (userTeamId: -1, $0), KICK OFF MODE & ACTION FUZZING
// ============================================================================================================
test("Road to Pro Free Agent ($0 wallet), Kick Off gating & malformed payload fuzzing produce zero crashes or FA pollution", async () => {
  const state = makeRichWorld({ mode: "player", userTeamId: -1, wallet: 0 });
  state.rlcCore.plugins.lifestyle.data = { home: null, lux: {} };
  const { kernel } = bootFullEcosystem(state);

  const cs = kernel.services.get("career-sync");
  // clubSquad must NOT return the 12 unrelated world Free Agents!
  const faSquad = cs.clubSquad(state, { excludeUser: true });
  assert.ok(faSquad.length <= 2, `RtP FA squad should ONLY include RtP stack mates (got ${faSquad.length}, not 12 world FAs!)`);
  assert.ok(!faSquad.some((p) => String(p.name).startsWith("WorldFA_")), "Zero WorldFA pollution in clubSquad!");

  // Fuzz EVERY registered action across ALL 7 plugins with garbage / null / NaN payloads and $0 wallet!
  const badPayloads = [undefined, null, {}, { id: "__bad__", style: "bad", choice: "bad", focus: "bad", batch: -50, price: NaN, buyout: Infinity, mateId: 999999 }];
  for (const pid of MEGAPACK_ALL) {
    const actMap = kernel.actions.get(pid);
    const acts = actMap ? [...actMap.keys()] : [];
    assert.ok(acts.length > 0, `${pid} registered actions`);
    for (const actName of acts) {
      for (const payload of badPayloads) {
        const res = await kernel.invoke(pid, actName, payload);
        assert.notEqual(res, undefined, `${pid}.${actName} returned defined response on fuzz payload`);
      }
    }
  }
  assertNoNaN(state.wallet, "FA wallet after fuzzing");
  assertNoNaN(state.rlcCore, "FA rlcCore after fuzzing");

  // Kick Off mode MUST suppress all 7 MegaPack snapshots & views!
  state.kickoff = true;
  const koSnap = { state, core: { plugins: {} } };
  kernel.events.emit("game:snapshot", koSnap);
  for (const pid of MEGAPACK_ALL) {
    assert.equal(koSnap.core.plugins[pid], undefined, `${pid} suppresses game:snapshot during Kick Off`);
  }
  for (const pid of ["lifestyle-plus", "pro-circuit-ops", "media-agents-drama", "legacy-pro-arc", "live-meta-politics", "ranked-tournaments"]) {
    const v = await kernel.invoke(pid, "view", {});
    assert.equal(v.active, false, `${pid}.view returns active:false during Kick Off`);
  }
  assert.equal((await kernel.invoke("career-sync", "overview", {})).active, false);

  assert.doesNotThrow(() => kernel.stop());
});

// ============================================================================================================
// TEST 4: FULL UI RENDERING AUDIT (DESKTOP ELECTRON + IN-GAME BROADCAST OS, EN / RU / DE, PLAYER + MANAGER)
// ============================================================================================================
test("Full UI Rendering Audit: ALL 7 plugins render cleanly in Desktop & In-Game across EN, RU, DE (Player & Manager) with zero NaN/undefined/errors", async () => {
  for (const mode of ["player", "manager"]) {
    const state = makeRichWorld({ mode, userTeamId: 10, wallet: 250000 });
    const { kernel, setLanguage } = bootFullEcosystem(state);
    // Advance 20 days so AI tournament winners & rumors exist for rich rendering
    for (let i = 1; i <= 20; i++) {
      state.currentDate = addDays(state.currentDate, 1);
      kernel.events.emit("game:day-advanced", { state, date: state.currentDate });
    }

    const snapEv = { state, core: { plugins: {} } };
    kernel.events.emit("game:snapshot", snapEv);

    for (const lang of ["en", "ru", "de"]) {
      setLanguage(lang);
      const prevRlc = global.RLC;
      global.RLC = {};
      const wins = [];
      try {
        for (const id of MEGAPACK_ALL) {
          const w = loadWindow(path.join(PLUGINS_DIR, id), {
            ingame: true,
            language: lang,
            snapshot: snapEv.core.plugins[id] || { active: true },
            gameSnapshot: { career: state },
            invoke: (action, payload) => kernel.invoke(id, action, payload),
          });
          wins.push({ id, w });

          // 1) Check every Desktop Electron tab render!
          for (const [tabId, tab] of w.tabs.entries()) {
            if (typeof tab.visible === "function") {
              assert.equal(tab.visible(), true, `${mode}/${lang} tab ${tabId} must be visible`);
            }
            const host = global.document.createElement("div");
            await tab.render(host);
            const rendered = text(host);
            assert.ok(rendered.length > 20, `${mode}/${lang} Desktop tab ${tabId} rendered content`);
            assert.doesNotMatch(rendered, /\bNaN\b/, `${mode}/${lang} Desktop ${tabId} has NaN`);
            assert.doesNotMatch(rendered, /\bundefined\b/, `${mode}/${lang} Desktop ${tabId} has undefined`);
            assert.doesNotMatch(rendered, /\[object Object\]/, `${mode}/${lang} Desktop ${tabId} has [object Object]`);
            assert.doesNotMatch(rendered, /\{[a-zA-Z_]+\}/, `${mode}/${lang} Desktop ${tabId} leaked raw placeholder`);
            assert.doesNotMatch(rendered, /\(#\d|\(B[123]\)|#[1-9]\d?\*/, `${mode}/${lang} Desktop ${tabId} leaked internal dev ID`);
          }

          // 2) Check every In-Game Broadcast OS page & ALL L1/R1 parts!
          const igPageIds = [...w.tabs.keys()].filter((id) => {
            try { return w.ingame.parts(id) != null; } catch { return false; }
          });
          for (const pageId of igPageIds) {
            const parts = await w.ingame.parts(pageId);
            const partIds = parts.length ? parts.map((p) => p.id) : [undefined];
            for (const partId of partIds) {
              const el = await w.ingame.render(pageId, partId);
              const rendered = text(el);
              assert.ok(rendered.length > 20, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} rendered content`);
              assert.doesNotMatch(rendered, /This page has an error/i, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} threw page error`);
              assert.doesNotMatch(rendered, /\bNaN\b/, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} has NaN`);
              assert.doesNotMatch(rendered, /\bundefined\b/, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} has undefined`);
              assert.doesNotMatch(rendered, /\[object Object\]/, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} has [object Object]`);
              assert.doesNotMatch(rendered, /\{[a-zA-Z_]+\}/, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} leaked raw placeholder`);
              assert.doesNotMatch(rendered, /\(#\d|\(B[123]\)|#[1-9]\d?\*/, `${mode}/${lang} In-Game ${pageId}/${partId || "main"} leaked internal dev ID`);
            }
          }

          // 3) Zero renderer errors!
          assert.deepEqual(
            w.logs.filter((l) => l.level === "error"),
            [],
            `${mode}/${lang} ${id} logged zero renderer errors`
          );
        }
      } finally {
        await new Promise((r) => setImmediate(r));
        for (const { w } of wins.reverse()) w.restore();
        if (prevRlc === undefined) delete global.RLC;
        else global.RLC = prevRlc;
      }
    }

    // Verify Kick Off hides EVERY MegaPack tab!
    state.kickoff = true;
    const prevRlc2 = global.RLC;
    global.RLC = {};
    const koWins = [];
    try {
      for (const id of MEGAPACK_ALL) {
        const w = loadWindow(path.join(PLUGINS_DIR, id), {
          ingame: false,
          language: "en",
          snapshot: null,
          gameSnapshot: { career: state },
          invoke: (action, payload) => kernel.invoke(id, action, payload),
        });
        koWins.push(w);
        for (const [tabId, tab] of w.tabs.entries()) {
          if (typeof tab.visible === "function") {
            assert.equal(tab.visible(), false, `Kick Off hides tab ${tabId}`);
          }
        }
      }
    } finally {
      await new Promise((r) => setImmediate(r));
      for (const w of koWins.reverse()) w.restore();
      if (prevRlc2 === undefined) delete global.RLC;
      else global.RLC = prevRlc2;
    }

    kernel.stop();
  }
});

// ============================================================================================================
// TEST 5: PLAYTEST REGRESSION AUDIT — ALL 8 USER-REPORTED GAMEPLAY & UX FIXES
// ============================================================================================================
test("Playtest Regressions: accurate GOAT (dralii/zen/contenders), FA gating, real Scrims, Off-Season Festivals, Pick'Em & Ranked HUD bridge", async () => {
  // 1) Teamless 15yo 50-OVR Free Agent gating (no club, no 3-man stack)
  const faState = makeRichWorld({ mode: "player", userTeamId: -1, wallet: 0 });
  faState.players[0].age = 15;
  faState.players[0].rating = 50;
  faState.players[0].followers = 100;
  faState.players[0].titles = [];
  faState.rlcCore.plugins["road-to-pro"] = { v: 1, data: { active: true, stack: { active: false, mates: [] } } };
  // Inject realistic RLCS events (active Open 1 on Oct 1 -> NOT Off-Season!) and real-save players with contender titles
  faState.currentDate = "2026-10-01";
  faState.events = [
    { id: "open1", name: "RLCS Open 1", startDate: "2026-09-25", endDate: "2026-10-05", stage: "held" },
    { id: "major1", name: "Boston Major", startDate: "2026-11-10", endDate: "2026-11-15", stage: "pending", champion: null },
    { id: "worlds", name: "World Championship", startDate: "2027-06-10", endDate: "2027-06-18", stage: "pending", champion: null },
  ];
  // Add real-format players mirroring RL Career Hub save (`major_contender` MUST NOT inflate GOAT!)
  faState.players.push(
    { id: 901, name: "dralii", teamId: 11, rating: 88, age: 18, followers: 180000, titles: [{ k: "worlds_champion" }, { k: "worlds_champion" }, { k: "major_champion" }, { k: "ewc_champion" }, { k: "regional_champion" }, { k: "regional_champion" }] },
    { id: 902, name: "zen", teamId: 12, rating: 92, age: 19, followers: 420000, titles: [{ k: "worlds_champion" }, { k: "major_champion" }, { k: "regional_champion" }, { k: "regional_champion" }, { k: "regional_champion" }, { k: "major_contender" }, { k: "worlds_contender" }] },
    { id: 903, name: "Vatira", teamId: 11, rating: 91, age: 20, followers: 320000, titles: [{ k: "major_champion" }, { k: "major_champion" }, { k: "major_champion" }, { k: "major_champion" }, { k: "major_contender" }, { k: "major_contender" }, { k: "major_contender" }, { k: "worlds_contender" }, { k: "worlds_contender" }] },
    { id: 904, name: "Atow.", teamId: 11, rating: 90, age: 19, followers: 140000, titles: [{ k: "major_champion" }, { k: "major_contender" }, { k: "major_contender" }, { k: "worlds_contender" }] }
  );

  const { kernel: faKernel } = bootFullEcosystem(faState);

  // GOAT Index check: dralii present & above zen, zen above Atow., Vatira NOT 400 pts, ZERO duplicates!
  const legView = await faKernel.invoke("legacy-pro-arc", "view", {});
  const names = legView.goat.board.map((x) => x.name.toLowerCase());
  assert.equal(new Set(names).size, names.length, "GOAT board has zero duplicate entries");
  const idxDralii = names.indexOf("dralii");
  const idxZen = names.indexOf("zen");
  const idxVatira = names.indexOf("vatira");
  const idxAtow = names.indexOf("atow.");
  assert.ok(idxDralii >= 0 && idxZen >= 0 && idxVatira >= 0 && idxAtow >= 0, "dralii, zen, Vatira, Atow. all present on GOAT board");
  const rowDralii = legView.goat.board[idxDralii];
  const rowZen = legView.goat.board[idxZen];
  const rowVatira = legView.goat.board[idxVatira];
  const rowAtow = legView.goat.board[idxAtow];
  assert.ok(rowDralii.score > rowZen.score, `dralii 2x Worlds (${rowDralii.score}) must rank above zen 1x Worlds (${rowZen.score})`);
  assert.ok(idxZen <= 4, `zen must sit in the All-Time Top 5 (currently #${idxZen + 1} with ${rowZen.score} pts)`);
  assert.ok(rowZen.score > rowAtow.score, `zen 1x Worlds (${rowZen.score}) must rank above Atow. 0x Worlds (${rowAtow.score})`);
  assert.ok(rowVatira.score < 200, `Vatira (${rowVatira.score}) must NOT get inflated to 400+ pts by major_contender tags!`);
  // Guarantee scaling check for weak 50-OVR rookie: realistic small reward (NOT 9,000-18,000!)
  const rookieGuar1v1 = legView.guarantees.find((g) => g.id === "win_1v1");
  assert.ok(rookieGuar1v1 && rookieGuar1v1.fameReward < 1500, `50-OVR rookie 1v1 guarantee reward (${rookieGuar1v1?.fameReward}) must be realistically scaled down`);
  // 20 Sponsor Brands across 18 categories!
  const madSnapView = await faKernel.invoke("media-agents-drama", "view", {});
  assert.ok(madSnapView.brands.length >= 20, `Sponsor catalog expanded to 20 brands (has ${madSnapView.brands.length})`);
  assert.ok(madSnapView.sponsorCategories.length >= 16, `16+ non-conflicting sponsor categories (has ${madSnapView.sponsorCategories.length})`);

  // Strict Free Agent & Rookie gating checks (weak 50-OVR 100-fan FA: NOBODY wants him!)
  assert.equal((await faKernel.invoke("pro-circuit-ops", "housing", { mode: "teamhouse" })).ok, false, "Teamless FA cannot move into Teamhouse");
  assert.equal((await faKernel.invoke("pro-circuit-ops", "secretTryout", {})).ok, false, "Teamless FA cannot run club Secret Tryout");
  assert.equal((await faKernel.invoke("pro-circuit-ops", "bootcamp", { lanName: "Major", hostRegion: "eu" })).ok, false, "Teamless FA cannot book club LAN Bootcamp");
  assert.equal((await faKernel.invoke("pro-circuit-ops", "scrim", { focus: "kickoff" })).ok, false, "Teamless FA without 3-man stack cannot book Team Scrims");
  assert.equal((await faKernel.invoke("pro-circuit-ops", "scrimInvite", { oppTeamId: 11, focus: "kickoff" })).ok, false, "Teamless FA cannot invite pro clubs to scrim");
  assert.equal((await faKernel.invoke("pro-circuit-ops", "pitstop", { directive: "high_press" })).ok, false, "Teamless FA cannot use Race Engineer pit-stop");
  assert.equal((await faKernel.invoke("legacy-pro-arc", "guarantee", { id: "win_lan" })).ok, false, "Teamless FA cannot make team LAN guarantee");
  assert.equal((await faKernel.invoke("legacy-pro-arc", "lastDance", {})).ok, false, "15yo 50-OVR rookie cannot announce The Last Dance");
  assert.equal((await faKernel.invoke("legacy-pro-arc", "hypeStep", { style: "cocky_trash" })).ok, false, "Unknown 50-OVR rookie cannot run UFC hype cycle");
  assert.equal((await faKernel.invoke("legacy-pro-arc", "publishSettings", {})).ok, false, "Unknown 50-OVR rookie cannot drop !camera influence");
  assert.equal((await faKernel.invoke("lifestyle-plus", "tunnelFit", { style: "hoodie" })).ok, false, "Unknown 50-OVR FA cannot pick LAN Tunnel Fit");
  assert.equal((await faKernel.invoke("live-meta-politics", "allStarCampaign", {})).ok, false, "Unknown 50-OVR FA cannot campaign for All-Star");
  assert.equal((await faKernel.invoke("live-meta-politics", "timeout", {})).ok, false, "Teamless FA cannot call Tactical Timeout");

  // Media, Agents, Sponsors, Podcasts & Merch strict gates for weak 50-OVR FA!
  const madFaView = await faKernel.invoke("media-agents-drama", "view", {});
  assert.equal(madFaView.agentHired, false, "50-OVR FA starts self-represented (NOT auto-Diplomat!)");
  assert.equal((await faKernel.invoke("media-agents-drama", "switchAgent", { agentId: "diplomat" })).ok, false, "Diplomat rejects 50-OVR unknown FA");
  assert.equal((await faKernel.invoke("media-agents-drama", "switchAgent", { agentId: "shark" })).ok, false, "Shark rejects 50-OVR unknown FA");
  assert.equal((await faKernel.invoke("media-agents-drama", "signSponsor", { brandId: "hyperpad" })).ok, false, "Clean sponsor rejects 50-OVR 100-fan FA");
  assert.equal((await faKernel.invoke("media-agents-drama", "signSponsor", { brandId: "moonboost" })).ok, false, "Shady crypto rejects 50-OVR 100-fan FA");
  assert.equal((await faKernel.invoke("media-agents-drama", "requestPodcast", { showId: "chalked" })).ok, false, "Pro podcasts reject 50-OVR unknown FA");
  assert.equal((await faKernel.invoke("media-agents-drama", "podcast", { answerId: "burn" })).ok, false, "50-OVR FA cannot farm fans on pro podcast");
  assert.equal((await faKernel.invoke("media-agents-drama", "merchDrop", { itemId: "jersey", batch: 250 })).ok, false, "Teamless FA cannot drop Pro Player Jersey");
  assert.equal((await faKernel.invoke("media-agents-drama", "merchDrop", { itemId: "hoodie", batch: 250 })).ok, false, "100-fan FA cannot drop Signature Hoodie");
  assert.equal((await faKernel.invoke("media-agents-drama", "twitlonger", { theses: ["thank_fans"] })).ok, false, "Unknown 100-fan FA cannot post scene TwitLonger");

  // Opposite realism test: STRONG UNSIGNED FA PRODIGY (86 OVR, 25K fans, still teamId=-1) IS courted by Agents, Sponsors, Podcasts & personal Hoodie — but STILL blocked from Pro Club Jersey!
  faState.players[0].rating = 86;
  faState.players[0].followers = 25000;
  faState.wallet.balance = 50000;
  assert.equal((await faKernel.invoke("media-agents-drama", "switchAgent", { agentId: "shark" })).ok, true, "86-OVR unsigned FA prodigy IS wanted by Super-Agent Shark!");
  const spSign = await faKernel.invoke("media-agents-drama", "signSponsor", { brandId: "hyperpad" });
  assert.equal(spSign.ok, true, "86-OVR 25K-fan FA prodigy can sign HyperPad Gear sponsor");
  const spTerm = await faKernel.invoke("media-agents-drama", "terminateSponsor", { sponsorId: spSign.sponsor.id });
  assert.equal(spTerm.ok, true, "Player can terminate active sponsor cleanly");
  assert.equal((await faKernel.invoke("media-agents-drama", "requestPodcast", { showId: "chalked" })).ok, true, "86-OVR FA prodigy IS invited onto Chalked Cast");
  assert.equal((await faKernel.invoke("media-agents-drama", "merchDrop", { itemId: "jersey", batch: 100 })).ok, false, "Even 86-OVR unsigned FA still cannot drop Pro Club Jersey without a team!");
  assert.equal((await faKernel.invoke("media-agents-drama", "merchDrop", { itemId: "hoodie", batch: 100, priceTier: "budget" })).ok, true, "86-OVR 25K-fan FA prodigy CAN drop personal Signature Hoodie!");
  assert.equal((await faKernel.invoke("media-agents-drama", "fireAgent", {})).ok, true, "Player can part ways with agent cleanly");
  // Restore 50-OVR for Off-Season festival gate test below
  faState.players[0].rating = 50;
  faState.players[0].followers = 100;
  faState.wallet.balance = 0;

  // Off-Season Festival gating: blocked during active season (Oct 1 while Open 1 is held)!
  assert.equal(legView.offSeason.open, false, "Off-Season is CLOSED while RLCS Open 1 is active");
  const inSeasonFest = await faKernel.invoke("legacy-pro-arc", "festival", { offerId: "heatseeker_cup", decision: "accept", how: "sim" });
  assert.equal(inSeasonFest.ok, false, "Cannot play Off-Season Festival during active RLCS event");
  assert.equal(inSeasonFest.error, "in-season");

  // Move to real Off-Season (July 1 after Worlds ended) -> rookie OVR 50 blocked from Creator Challenge, pro OVR 82 plays & earns real cash + followers!
  faState.currentDate = "2027-07-01";
  faState.events.forEach((e) => { e.stage = "done"; });
  const lowOvrFest = await faKernel.invoke("legacy-pro-arc", "festival", { offerId: "creator_1v2", decision: "accept", how: "sim" });
  assert.equal(lowOvrFest.ok, false, "50-OVR unknown rookie needs recognition for 1 Pro vs 2 GC Creator Challenge");
  faState.players[0].rating = 84;
  faState.players[0].followers = 15000;
  const walBefore = faState.wallet.balance;
  const folBefore = faState.players[0].followers;
  const festRes = await faKernel.invoke("legacy-pro-arc", "festival", { offerId: "heatseeker_cup", decision: "accept", how: "sim" });
  assert.equal(festRes.ok, true, "Off-Season Festival simulated cleanly during real Off-Season");
  assert.ok(festRes.score && /\d+-\d+/.test(festRes.score), "Festival returned a real scoreline");
  assert.ok(faState.wallet.balance > walBefore, "Festival credited real cash into wallet");
  assert.ok(faState.players[0].followers > folBefore, "Festival credited real followers");
  faKernel.stop();

  // 2) Real Pro Scrim Invites (Accept/Decline + Bo3 Simulation) & Real Pick'Em Validation + Event-End Grading
  const proState = makeRichWorld({ mode: "player", userTeamId: 10, wallet: 50000 });
  proState.currentDate = "2026-10-01";
  proState.events = [
    { id: "major1", name: "Boston Major", startDate: "2026-11-10", endDate: "2026-11-15", stage: "pending", champion: null },
  ];
  // Create a powerhouse 99-OVR superteam (team 99) and a peer-tier team (team 11)
  proState.teams.push({ id: 99, name: "Godmode Galacticos", short: "GGX", region: "eu", prestige: 99, budget: 1000000 });
  proState.players.push(
    { id: 991, name: "God1", teamId: 99, rating: 99, age: 19, followers: 500000 },
    { id: 992, name: "God2", teamId: 99, rating: 99, age: 19, followers: 500000 },
    { id: 993, name: "God3", teamId: 99, rating: 99, age: 19, followers: 500000 }
  );
  // Make user's team modest (~70 OVR) so 99-OVR team rejects scrim (gap > 14!) and team 20 is peer-tier (72 OVR)
  for (const p of proState.players.filter((x) => x.teamId === 10)) p.rating = 70;
  for (const p of proState.players.filter((x) => x.teamId === 20)) p.rating = 72;

  const { kernel: proKernel } = bootFullEcosystem(proState);
  const declineRes = await proKernel.invoke("pro-circuit-ops", "scrimInvite", { oppTeamId: 99, focus: "anti_demo" });
  assert.equal(declineRes.ok, false, "99-OVR superteam declines scrim against 70-OVR squad");
  assert.equal(declineRes.declined, true);

  const acceptRes = await proKernel.invoke("pro-circuit-ops", "scrimInvite", { oppTeamId: 20, focus: "anti_demo" });
  assert.equal(acceptRes.ok, true, "Peer 72-OVR club accepts scrim invite");
  assert.equal(acceptRes.accepted, true);
  const scrimSim = await proKernel.invoke("pro-circuit-ops", "scrimPlay", { how: "sim" });
  assert.equal(scrimSim.ok, true, "Scheduled scrim simulates real Bo3");
  assert.ok(scrimSim.score && /\d+-\d+/.test(scrimSim.score), "Scrim returned real Bo3 scoreline");
  assert.ok(scrimSim.chemGain > 0, "Scrim improved team chemistry");

  // Pick'Em validation + Day-1 cheat-grade lock + real event-end payout!
  const conflictPe = await proKernel.invoke("live-meta-politics", "pickem", { threeZero: "Midline Esports", zeroThree: "Midline Esports", champion: "Midline Esports" });
  assert.equal(conflictPe.ok, false, "Pick'Em rejects same team for 3-0 and 0-3");
  assert.equal(conflictPe.error, "conflict");

  const validPe = await proKernel.invoke("live-meta-politics", "pickem", { threeZero: "Midline Esports", zeroThree: "RLCS Club 20", champion: "Midline Esports" });
  assert.equal(validPe.ok, true, "Pick'Em locked for upcoming Boston Major");
  const earlyGrade = await proKernel.invoke("live-meta-politics", "gradePickem", {});
  assert.equal(earlyGrade.ok, false, "Pick'Em blocks premature grading before Major ends");
  assert.equal(earlyGrade.error, "not-finished");

  // Finish Boston Major with Midline Esports as champion -> grade pays cash + fans + coin!
  proState.currentDate = "2026-11-16";
  proState.events[0].stage = "done";
  proState.events[0].champion = 10; // Midline Esports
  const peCashBefore = proState.wallet.balance;
  const peFansBefore = proState.players[0].followers;
  const graded = await proKernel.invoke("live-meta-politics", "gradePickem", {});
  assert.equal(graded.ok, true, "Pick'Em graded after Boston Major finished");
  assert.ok(proState.wallet.balance > peCashBefore, "Pick'Em paid real cash reward");
  assert.ok(proState.players[0].followers > peFansBefore, "Pick'Em paid real follower reward");
  assert.ok(graded.coinObj && /Boston Major/i.test(graded.coinObj.title), "Pick'Em coin references real Boston Major event");

  // 3) Ranked HUD bridge: live barNode() + concise blockShort()
  const prevRlc = global.RLC;
  global.RLC = {};
  const rtWin = loadWindow(path.join(PLUGINS_DIR, "ranked-tournaments"), {
    ingame: true,
    language: "en",
    snapshot: { active: true, registered: true, regClock: "22:00", regStartsAtMs: Date.now() + 900000, nextStartsAtMs: Date.now() + 900000 },
    gameSnapshot: { career: proState },
    invoke: (action, payload) => proKernel.invoke("ranked-tournaments", action, payload),
  });
  try {
    const rtBridge = global.RLC.rankedTournaments;
    assert.equal(typeof rtBridge.barNode, "function", "rankedTournaments.barNode() exists for live countdown");
    assert.equal(typeof rtBridge.blockShort, "function", "rankedTournaments.blockShort() exists for 1-line CTA sub");
    const bNode = rtBridge.barNode();
    assert.match(text(bNode), /TOURNAMENTS \(\d{2}:\d{2}\)/i, "barNode renders live MM:SS countdown");
    const shortMsg = rtBridge.blockShort();
    assert.ok(shortMsg && shortMsg.length < 70, `blockShort is concise 1-line text (${shortMsg})`);
  } finally {
    await new Promise((r) => setImmediate(r));
    rtWin.restore();
    if (prevRlc === undefined) delete global.RLC;
    else global.RLC = prevRlc;
  }

  proKernel.stop();
});
