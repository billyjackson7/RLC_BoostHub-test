// @ts-check
"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { windowCodeError } = require("../core/boot/window");
const { loadWindow, text } = require("../sdk/testing");
const { tempDir } = require("./fixtures/temp");
const Discord = require("../core/plugins/road-to-pro/discord");

const PLUGINS_DIR = path.join(__dirname, "..", "core", "plugins");
const MEGAPACK_IDS = [
  "career-sync",
  "lifestyle-plus",
  "pro-circuit-ops",
  "media-agents-drama",
  "legacy-pro-arc",
  "live-meta-politics",
];

function createTestCareer(overrides = {}) {
  const state = {
    mode: "player",
    season: 1,
    currentDate: "2026-03-10",
    economy: "real",
    userPlayerId: 1,
    userTeamId: 10,
    wallet: { balance: 400000 },
    nextId: 1000,
    inbox: [],
    news: [],
    social: { posts: [], follows: [], followedBy: [] },
    fixtures: [],
    events: [],
    teams: [
      { id: 10, name: "Midline Esports", region: "eu", budget: 90000, prestige: 42, color: "#38bdf8" },
      { id: 20, name: "Team Falcons", region: "mena", budget: 900000, prestige: 95, color: "#4fd48b" },
      { id: 30, name: "Gentle Mates", region: "eu", budget: 750000, prestige: 92, color: "#f472b6" },
      { id: 40, name: "Tiny Stack Org", region: "eu", budget: 40000, prestige: 25, color: "#94a3b8" },
    ],
    players: [
      { id: 1, name: "Slipz", teamId: 10, rating: 84, potential: 92, age: 17, wage: 2400, followers: 180000, nation: "RU", playstyle: "mechanical", season: { goals: 28, assists: 15, saves: 22, wins: 8, mvps: 4 } },
      { id: 2, name: "MateA", teamId: 10, rating: 82, potential: 88, age: 18, wage: 1100, followers: 15000, nation: "FR", playstyle: "playmaker", season: { goals: 14, assists: 24, saves: 19, wins: 8, mvps: 1 } },
      { id: 3, name: "MateB", teamId: 10, rating: 81, potential: 85, age: 21, wage: 2200, followers: 12000, nation: "DE", playstyle: "positional", season: { goals: 10, assists: 12, saves: 32, wins: 8, mvps: 0 } },
      { id: 4, name: "StarOpp", teamId: 20, rating: 92, potential: 95, age: 19, wage: 8500, followers: 320000, nation: "SA", playstyle: "mechanical", season: { goals: 40, assists: 20, saves: 20, wins: 12, mvps: 6 } },
      { id: 5, name: "YoungRU", teamId: -1, rating: 71, potential: 82, age: 16, wage: 0, followers: 800, nation: "RU", playstyle: "aggressive", season: {} },
    ],
    rlcCore: {
      v: 1,
      settings: {},
      world: { condition: {}, relations: {}, timeline: [], wallet: [] },
      plugins: {
        lifestyle: { v: 1, data: { home: { id: "villa", mode: "own", rooms: { setup: 2, lounge: 2 } }, lux: { car: "hyper", watch: "gold" } } },
        "road-to-pro": {
          v: 2,
          data: {
            day: "2026-03-10",
            name: "Slipz",
            region: "EU",
            mmr: 1820,
            chem: 75,
            teamName: "Midline Stack",
            stack: ["MateA", "MateB"],
            friends: ["MateA", "MateB"],
            contacts: [
              { id: "c:MateA", playerId: 2, name: "MateA", mmr: 1800, type: "loyal" },
              { id: "c:MateB", playerId: 3, name: "MateB", mmr: 1790, type: "quiet" },
            ],
            friendMeta: {
              MateA: { since: "2026-01-01", chem: 78, talks: 2 },
              MateB: { since: "2026-01-01", chem: 72, talks: 1 },
            },
            feed: [],
            usedReplies: [],
          },
        },
        social: { v: 1, data: { threads: {}, seq: 0, day: { date: null, inbound: 0 }, done: {}, team: 10, chals: {} } },
      },
    },
    ...overrides,
  };
  return state;
}

function bootMegaKernel(state, extraPlugins = []) {
  const base = tempDir("rlc-megapack-");
  const builtin = path.join(base, "builtin");
  for (const id of [...MEGAPACK_IDS, ...extraPlugins]) {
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
  // Minimal mock game adapter backed by `state`
  const bmSent = [];
  kernel.game = {
    state: () => state,
    careerType: (s) => (s && s.mode === "manager" ? "manager" : "player"),
    scopeGet: (_scope, name) => {
      if (name === "isPlayerCareer") return (s) => s.mode === "player";
      return null;
    },
    language: () => "en",
    save: () => {},
  };
  kernel.language = () => "en";
  kernel.services.provide("bm-plugin", {
    send: (cmd) => { bmSent.push(cmd); return true; },
    status: () => ({ alive: true }),
  });
  kernel.start();
  return { kernel, bmSent };
}

test("MegaPack manifests, kernel boot, window bundler & EN/RU/DE i18n all pass cleanly", () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  for (const id of MEGAPACK_IDS) {
    const rec = kernel.plugins.get(id);
    assert.ok(rec, `plugin ${id} discovered`);
    assert.equal(rec.status, "active", `plugin ${id} active (problems: ${(rec.problems || []).join("; ")})`);
    const m = JSON.parse(fs.readFileSync(path.join(PLUGINS_DIR, id, "plugin.json"), "utf8"));
    const files = (m.renderer || []).map((f) => ({ name: `${id}/${f}`, code: fs.readFileSync(path.join(PLUGINS_DIR, id, f), "utf8") }));
    assert.equal(windowCodeError(files), "", `window code compiles cleanly for ${id}`);
  }
  const sync = kernel.services.get("career-sync");
  assert.equal(sync.tr({ en: "Hello", ru: "Привет", de: "Hallo" }, {}, "ru"), "Привет");
  assert.equal(sync.tr({ en: "Hello", ru: "Привет", de: "Hallo" }, {}, "de"), "Hallo");
  assert.equal(sync.tr({ en: "Hello", ru: "Привет", de: "Hallo" }, {}, "en"), "Hello");
  kernel.stop();
});

test("G2 Unified World Sync: Teamhouse fight (#28) immediately syncs into RtP Discord, Discord tone & stack chemistry", () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  const sync = kernel.services.get("career-sync");
  const ops = kernel.services.get("pro-circuit-ops");

  // Start with warm relationship (56 & 42 => avg 49 => RtP chem 75)
  sync.setRelationBoth(state, 2, 1, 56, "warmup");
  assert.equal(state.rlcCore.plugins["road-to-pro"].data.friendMeta.MateA.chem, 75);

  // Move to teamhouse & trigger fight with MateA
  ops.setHousingMode(state, "teamhouse");
  const ev = ops.triggerTeamhouseEvent(state, "vod_argument");
  assert.ok(ev);
  ev.mateId = 2;
  ev.mateName = "MateA";
  const res = ops.resolveTeamhouseEvent(state, "clap_back");
  assert.equal(res.ok, true);
  assert.equal(res.conflict, true);

  // 1) Core relation dropped & active tag registered
  assert.ok(sync.hasTag(state, "teamhouse_fight", 2), "teamhouse_fight tag active");
  // 2) Road to Pro Discord friendMeta.MateA.chem mirrored down automatically!
  const r = state.rlcCore.plugins["road-to-pro"].data;
  assert.ok(r.friendMeta.MateA.chem < 74, `RtP chem should drop immediately, got ${r.friendMeta.MateA.chem}`);

  // 3) Tone resolver returns conflict override & tense/icy/hostile mood
  const tone = sync.resolveTone(state, 2, "rtp-discord", "en");
  assert.ok(["tense", "icy", "hostile"].includes(tone.mood), `expected negative mood, got ${tone.mood}`);
  assert.match(tone.overrideLine, /teamhouse|house/i);

  // 4) RtP Discord `askPlans` and `freeTalk` REFUSE cheerful reply when conflict is active!
  const syncCtx = { resolveTone: (nm) => sync.resolveTone(state, nm, "rtp-discord", "en") };
  const plans = Discord.handleAction(r, { type: "askPlans", name: "MateA" }, [], [], syncCtx);
  assert.equal(plans.commitment, "wandering", "MateA must not say 100% locked in after teamhouse fight!");
  assert.match(plans.reply, /teamhouse|house/i);

  const talk = Discord.handleAction(r, { type: "freeTalk", to: "MateA", text: "yo wanna q 2s?" }, [], [], syncCtx);
  assert.equal(talk.conflict, true);
  assert.match(talk.reply, /teamhouse|house/i);

  // 5) Discord thread received the synced conflict DM in real social/main.js `th.m` array!
  const socThread = state.rlcCore.plugins.social.data.threads["2"];
  assert.ok(socThread && Array.isArray(socThread.m) && socThread.m.length >= 1, "Discord DM pushed on teamhouse fight into th.m");
  kernel.stop();
});

test("Block 1 (#1, #2, #3, #5, #6, B1): Group-wide party effects, car actions, tunnel fit->merch boost, ventures & youth grants", () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  const lp = kernel.services.get("lifestyle-plus");
  const mad = kernel.services.get("media-agents-drama");

  // #1 Party applies buffs AND debuffs to BOTH user AND attending teammates (and cross-club guests on villa!)
  const pRes = lp.hostEvent(state, { style: "party", guestIds: [2, 3, 4] });
  assert.equal(pRes.ok, true);
  assert.equal(pRes.attendees.length, 4);
  const uMods = kernel.career.explainRating(state.players[0], state);
  const mateMods = kernel.career.explainRating(state.players[1], state);
  assert.ok(uMods.some((m) => m.delta < 0), "user gets party hangover form debuff");
  assert.ok(mateMods.some((m) => m.delta < 0), "attending teammate ALSO gets party hangover form debuff!");
  assert.ok(kernel.career.score(4, 1) > 0, "villa cross-club guest gained relation with host");

  // #2 Car vlog & gifting compact car to young/lower-wage teammate
  const vlog = lp.filmCarVlog(state, 2);
  assert.equal(vlog.ok, true);
  assert.ok(vlog.views > 8000);
  const gift = lp.giftRookieCar(state, 2);
  assert.equal(gift.ok, true);
  assert.ok(kernel.career.score(2, 1) >= 25);

  // #3 LAN Tunnel Fit (merch) boosts #49 merch drop sales!
  lp.setTunnelFit(state, "merch");
  const dropWithLan = mad.launchMerchDrop(state, { itemId: "hoodie", batch: 400, price: 65 });
  assert.equal(dropWithLan.ok, true);
  assert.equal(dropWithLan.drop.wearingAtLan, true);

  // #5 Business venture Tier-2 stake -> Conflict of Interest triggers when drawn against them!
  const vBuy = lp.buyVenture(state, "tier2_stake", 40);
  assert.equal(vBuy.ok, true);
  state.fixtures.push({ id: 99, homeId: 10, awayId: 40, played: false, date: "2026-03-11" });
  kernel.events.emit("game:day-advanced", { state });
  assert.equal(state.rlcCore.plugins["lifestyle-plus"].data.ventures.tier2_stake.conflictActive, true);
  assert.equal(lp.resolveConflictOfInterest(state, "divest").ok, true);

  // #6 Regional Youth Grants boost same-nation young talents on new season!
  const gRes = lp.fundGrant(state, "national");
  assert.equal(gRes.ok, true);
  const beforeRating = state.players[4].rating;
  state.season = 2;
  kernel.events.emit("game:day-advanced", { state });
  assert.ok(state.players[4].rating > beforeRating, "YoungRU talent boosted by regional grant");
  assert.equal(state.players[4].originGrant, "Slipz");
  kernel.stop();
});

test("Blocks 2–4 (#8, #9, #10, #13, #14, #15*, #20, #22, #23, #24, #27): Strict author rules & realism", () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  const ops = kernel.services.get("pro-circuit-ops");
  const sync = kernel.services.get("career-sync");
  const M = ops.model;

  // #14 Emergency Sub strict multi-gate checks (Author comment!)
  assert.equal(
    M.evaluateEmergencySubEligibility({ candidateRating: 66, candidateFollowers: 50, currentTeamRank: 45, callingTeamRank: 1, callingTeamAvgRating: 91, relationScore: 0, officialSubUnavailable: true }).eligible,
    false,
    "low-OVR unknown must NEVER get Top-1 emergency sub call"
  );
  assert.equal(
    M.evaluateEmergencySubEligibility({ candidateRating: 88, candidateFollowers: 50000, currentTeamRank: 20, callingTeamRank: 2, callingTeamAvgRating: 90, relationScore: 40, officialSubUnavailable: false }).eligible,
    false,
    "must be blocked when org's official reserve sub is available"
  );
  assert.equal(
    M.evaluateEmergencySubEligibility({ candidateRating: 82, candidateFollowers: 40000, currentTeamRank: 8, callingTeamRank: 4, callingTeamAvgRating: 86, relationScore: 40, officialSubUnavailable: true }).eligible,
    false,
    "Top-16 starter cannot sub for another team outside elite Top-3 exception"
  );
  assert.equal(
    M.evaluateEmergencySubEligibility({ candidateRating: 88, candidateFollowers: 90000, currentTeamRank: 12, callingTeamRank: 2, callingTeamAvgRating: 90, relationScore: 35, officialSubUnavailable: true }).eligible,
    true,
    "elite 88-OVR star on #12 called by #2 giant when reserve is out IS eligible"
  );
  const subOut = M.evaluateEmergencySubOutcome({ wins: 4, losses: 1, avgScore: 540, callingTeamRank: 2 });
  assert.equal(subOut.exceptional, true);
  assert.equal(subOut.offerType, "buyout");

  // #15* Derby Heat scales with player hype & departure drama
  const quiet = M.computeDerbyHeat({ playerRating: 68, followers: 500, clubPrestige: 40, departureType: "clean_expiry" });
  const mega = M.computeDerbyHeat({ playerRating: 92, followers: 300000, clubPrestige: 95, departureType: "twitlonger_feud" });
  assert.equal(quiet.tier, "none");
  assert.equal(mega.tier, "mega_derby");
  assert.equal(mega.mindMult, 2.0);

  // #22 Wealth + Star-Power early bootcamp funding (Author comment!)
  assert.ok(M.earlyBootcampFundingChance({ team: state.teams[1], maxRosterOvr: 84 }) >= 0.92, "Team Falcons almost always funds early bootcamp");
  assert.ok(M.earlyBootcampFundingChance({ team: state.teams[3], maxRosterOvr: 92 }) >= 0.92, "Poor org with Zen-tier 92 OVR star also flies early");
  assert.ok(M.earlyBootcampFundingChance({ team: state.teams[3], maxRosterOvr: 73 }) < 0.4, "Poor org without megastar rarely funds early");

  // #23 Bootcamp Ranked Queue overrides active region
  ops.planLanBootcamp(state, { lanName: "Dallas Major", hostRegion: "na", copay: true });
  assert.equal(sync.getRankedRegionOverride(state).region, "na");

  // #24 Personality-driven AI Secret Tryouts (Author comment!)
  assert.equal(M.evaluateAiSecretTryout({ archetype: "loyal", relationScore: 55, currentTeamRank: 22, suitorTeamRank: 3, recentWinRate: 0.7 }).probability, 0);
  const sitUnderdog = M.evaluateAiSecretTryout({ archetype: "situational", relationScore: 45, currentTeamRank: 24, suitorTeamRank: 3, recentWinRate: 0.68 });
  const sitTopTeam = M.evaluateAiSecretTryout({ archetype: "situational", relationScore: 45, currentTeamRank: 6, suitorTeamRank: 3, recentWinRate: 0.68 });
  assert.ok(sitUnderdog.probability >= 0.3, "Situational mate on Top-24 underdog IS tempted by Top-3 giant even with good chem");
  assert.ok(sitTopTeam.probability < 0.05, "Situational mate on strong Top-6 team with good chem does not sneak tryout");

  // #27 Org Financial Crisis: 0% for Falcons / Gentle Mates, >0 for poor unknown org!
  assert.equal(M.orgCrisisRisk({ team: state.teams[1] }), 0, "Team Falcons must have 0% wage delay risk");
  assert.equal(M.orgCrisisRisk({ team: state.teams[2] }), 0, "Gentle Mates must have 0% wage delay risk");
  assert.ok(M.orgCrisisRisk({ team: state.teams[3] }) > 0, "Poor unknown Tier-3 org has non-zero crisis risk");

  // #10 Race Engineer Pit-Stop routes cleanly to bot-tuning via career-sync
  ops.applyPitStopDirective(state, "passing_lanes");
  assert.equal(sync.getBotMods(state).passHelp, true);

  // #8 Silly Season domino chain & urgent offer
  const chain = ops.triggerSillySeasonDomino(state, state.players[3], state.teams[2]);
  assert.ok(chain && chain.steps.length >= 3);
  kernel.stop();
});

test("Blocks 5–7 (#29, #32, #33, #36, #37, #38*, #40*, #42, #43): School via chemistry, Declinable festivals, Synergy & Unretirement", () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  const leg = kernel.services.get("legacy-pro-arc");
  const sync = kernel.services.get("career-sync");

  // #36 Playstyle Synergy: balanced trio vs 3x boost-greedy
  assert.equal(leg.squadSynergy(state).code, "perfect_rotation");
  assert.equal(leg.model.evaluateTrioSynergy(["boost-greedy", "boost-greedy", "boost-greedy"]).code, "boost_starvation");

  // #37 Off-season festival can be cleanly declined!
  leg.offerFestival(state, "heatseeker_cup");
  const dec = leg.respondFestival(state, "decline");
  assert.equal(dec.ok, true);
  assert.equal(dec.decision, "declined");

  // #38* Influence publishes settings & sets ranked bot car preset adoption
  const pub = leg.publishProSettings(state);
  assert.equal(pub.ok, true);
  assert.ok(pub.influence.score >= 45);
  assert.ok(sync.getInfluencePreset(state).rate > 0);

  // #40* School Exam Week affects chemistry, coach trust & queue cap — ZERO hand-skill nerf!
  const ratingBefore = state.players[0].rating;
  leg.triggerExamWeek(state);
  const studyRes = leg.resolveExamWeek(state, "study");
  assert.equal(studyRes.ok, true);
  assert.equal(state.players[0].rating, ratingBefore, "School must NEVER nerf player's actual skill/rating");
  assert.ok(sync.hasTag(state, "school_missed_scrim", 2), "Missed scrims tag synced to teammates");
  assert.equal(sync.getDailyRankedCap(state).max, 3);

  // #42 Last Dance + #43 Unretirement (both 1-tournament & full comeback)
  assert.equal(leg.announceLastDance(state).ok, true);
  assert.equal(leg.finishLastDance(state, "streamer").ok, true);
  assert.equal(leg.triggerUnretirement(state, "one_tournament", "Team Falcons").ok, true);
  assert.equal(leg.triggerUnretirement(state, "full_comeback").ok, true);
  kernel.stop();
});

test("The number on Agents & merch counts only what the player can answer, and goes away again", async () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  const alerts = () => {
    const core = { plugins: {} };
    kernel.events.emit("game:snapshot", { state, core });
    return core.plugins["media-agents-drama"].alerts;
  };
  const call = (action, q) => kernel.invoke("media-agents-drama", action, q);
  const store = () => state.rlcCore.plugins["media-agents-drama"].data;
  await call("view");
  const rumor = (id, more = {}) => ({ id, tier: "Tier 1", text: "Falcons want Slipz", aboutUser: true, selfPlanted: false, deniedDate: null, date: state.currentDate, ...more });

  assert.equal(alerts(), 0);
  store().rumors = [rumor("a"), rumor("b"), rumor("planted", { selfPlanted: true }), rumor("other", { aboutUser: false })];
  assert.equal(alerts(), 2);
  assert.deepEqual((await call("view")).openRumors.map((r) => r.id), ["a", "b"], "the page shows what the number counts");
  // both menus show each of them with its two answers, and the invite
  store().podcastInvite = { showId: "chalked", showName: "Chalked Cast", host: "Host", date: state.currentDate };
  const win = loadWindow(path.join(PLUGINS_DIR, "media-agents-drama"), { ingame: true, language: "en", snapshot: { alerts: 3 }, invoke: (action, q) => call(action, q) });
  try {
    const page = win.render("media-agents-drama.hub");
    await new Promise((r) => setTimeout(r, 50)); // it asks for its data first
    for (const said of [text(page), text(await win.ingame.render("media-agents-drama.hub", "pr"))]) {
      assert.equal(said.split("Falcons want Slipz").length - 1 >= 2, true, said);
      assert.match(said, /Deny[\s\S]*No comment/);
      assert.match(said, /invited you onto the next episode/);
    }
    assert.deepEqual(win.logs.filter((l) => l.level === "error"), []);
  } finally {
    win.restore();
  }
  store().podcastInvite = null;
  assert.equal((await call("rumorAction", { rumorId: "a", action: "deny" })).ok, true);
  assert.equal(alerts(), 1);
  assert.equal((await call("rumorAction", { rumorId: "b", action: "silent" })).ok, true);
  assert.equal(alerts(), 0);

  store().rumors = [rumor("old", { date: "2026-02-20" })];
  assert.equal(alerts(), 0, "an old save's rumor is over after two weeks");

  store().podcastInvite = { showId: "chalked", showName: "Chalked Cast", host: "x", date: state.currentDate };
  assert.equal(alerts(), 1);
  const u = state.players[0];
  const was = { rating: u.rating, followers: u.followers };
  Object.assign(u, { rating: 60, followers: 10 });
  assert.equal(alerts(), 0, "an invite the hosts would refuse does not count");
  assert.equal((await call("view")).podcastInvite, null);
  Object.assign(u, was);
  assert.equal((await call("requestPodcast", { showId: "chalked" })).ok, true);
  assert.equal(alerts(), 0);
  kernel.stop();
});

test("Blocks 8–10 (#25, #44–#49, #50, #53, #54, #55, B2, B3): Package Deal betrayal, Live ctx.rl Bounties, Pick'Em->Trophy & PA Law", () => {
  const state = createTestCareer();
  const { kernel } = bootMegaKernel(state);
  const sync = kernel.services.get("career-sync");
  const mad = kernel.services.get("media-agents-drama");
  const lmp = kernel.services.get("live-meta-politics");
  const lp = kernel.services.get("lifestyle-plus");
  const ops = kernel.services.get("pro-circuit-ops");

  // #45 Package Deal + Betrayal -> hostile sync everywhere
  sync.setRelationBoth(state, 2, 1, 45, "besties");
  assert.equal(mad.formPackageDeal(state, 2).ok, true);
  assert.equal(mad.breakPackageDealSolo(state).ok, true);
  assert.ok(sync.hasTag(state, "package_deal_betrayed", 2));
  assert.equal(sync.resolveTone(state, 2, "boostcord", "en").mood, "hostile");

  // #46 Shady sponsor rug-pull & sincere apology recovery
  const sp = mad.signPersonalSponsor(state, { category: "shady_crypto", brand: "MoonBoost" });
  assert.equal(sp.ok, true);
  mad.triggerScamScandal(state, sp.sponsor.id);
  assert.ok(sync.hasTag(state, "scam_sponsor_fallout"));
  assert.equal(mad.publishApologyVideo(state, sp.sponsor.id, "sincere_refund").recovered, true);

  // #47 Podcast & #48 TwitLonger + Delayed Rebuttal
  assert.equal(mad.answerPodcast(state, "burn").ok, true);
  const tl = mad.publishTwitLonger(state, { theses: ["expose_mate", "drop_receipts"], targetId: 3, targetName: "MateB" });
  assert.equal(tl.ok, true);
  state.currentDate = "2026-03-13";
  kernel.events.emit("game:day-advanced", { state });
  assert.equal(tl.entry.rebuttalPosted, true, "Opponent Counter-TwitLonger fires 2+ days later");

  // #50 Series Momentum -> Reverse Sweep & Tactical Timeout
  lmp.recordSeriesGame(state, { reset: true, wonGame: false });
  lmp.recordSeriesGame(state, { wonGame: false });
  const rev = lmp.recordSeriesGame(state, { wonGame: true, overtime: true });
  assert.equal(rev.ourWins, 1);
  assert.equal(rev.oppWins, 2);
  assert.equal(lmp.callTacticalTimeout(state).ok, true);

  // #54 Pick'Em Diamond Coin flows straight into B1 Trophy Room + realistic $300 fan tips & OVR/MMR win odds!
  lmp.submitPickEm(state, { eventName: "London Major", threeZero: "Team Falcons", zeroThree: "Tiny Stack Org", champion: "Team Falcons" });
  const graded = lmp.gradePickEm(state, { threeZero: "Team Falcons", zeroThree: "Tiny Stack Org", champion: "Team Falcons" });
  assert.equal(graded.coin, "Diamond");
  assert.equal(graded.prizeCash, 300, "Perfect Diamond Pick'Em pays realistic $300 fan donations (never $15K+)");
  assert.ok(lp.trophyRoomView(state).trophies.some((t) => /London Major.*Diamond/.test(t.title)), "Pick'Em coin appears in B1 Trophy Room");

  // Popularity-scaled fan gains for Pick'Em (0-fan rookie vs 150K-fan superstar)
  const rookieRew = lmp.model.computePickemRewards("Diamond", 0);
  const starRew = lmp.model.computePickemRewards("Diamond", 150000);
  assert.equal(rookieRew.prizeCash, 300);
  assert.equal(lmp.model.computePickemRewards("Bronze", 150000).prizeCash, 0);
  assert.ok(rookieRew.fanGain >= 100 && rookieRew.fanGain <= 250, "Unknown rookie gets modest realistic fan bump");
  assert.ok(starRew.fanGain > rookieRew.fanGain * 10, "Superstar gets much larger popularity-scaled fan bump");

  // Roster win probability: OVR + Ranked MMR decisively outweigh light historical Worlds rings (zen vs M0nkey M00n example)
  const zenTeam = lmp.model.computeTeamPower(
    { name: "Team Zen", prestige: 88 },
    [
      { id: "p_zen", name: "zen", rating: 95, form: 2, titles: [{ k: "worlds_champion", y: 2023 }] },
      { id: "p_z2", name: "MateA", rating: 92, form: 1, titles: [] },
      { id: "p_z3", name: "MateB", rating: 91, form: 1, titles: [] },
    ],
    { p_zen: 2320, p_z2: 2200, p_z3: 2180 }
  );
  const mmTeam = lmp.model.computeTeamPower(
    { name: "Team MM", prestige: 90 },
    [
      { id: "p_mm", name: "M0nkey M00n", rating: 88, form: 0, titles: [{ k: "worlds_champion", y: 2022 }, { k: "worlds_champion", y: 2024 }, { k: "mx_x2_worlds_champion", y: 2024 }] },
      { id: "p_m2", name: "MateC", rating: 86, form: 0, titles: [] },
      { id: "p_m3", name: "MateD", rating: 85, form: 0, titles: [] },
    ],
    { p_mm: 2040, p_m2: 1980, p_m3: 1960 }
  );
  const [pZen, pMm] = lmp.model.computeMatchWinProb(zenTeam, mmTeam);
  assert.ok(pZen >= 70 && pZen + pMm === 100, `Higher OVR+MMR team (${pZen}%) must clearly beat 2x Worlds lower-OVR team (${pMm}%)`);

  // #55 Twitch-Live-Only Tiered Multi-Match Bounties + Double or Nothing (ZERO right-side in-match panels!)
  // 1) Offline -> MUST be blocked!
  assert.equal(lmp.armLiveBounty(state, { templateId: "t0_win2" }).error, "not-live", "Bounties MUST require Twitch to be LIVE!");

  // 2) Unknown 50-OVR 0-fan rookie live on Twitch -> Tier 0 ONLY (blocked from $2,000 Whale bounty!)
  state.rlcCore.plugins["creator-hub"] = { data: { ch: { twitch: { followers: 20, live: { title: "Grind", viewers: 8 } } } } };
  const savedFol = state.players[0].followers;
  const savedOvr = state.players[0].rating;
  const savedTid = state.players[0].teamId;
  state.players[0].followers = 50;
  state.players[0].rating = 52;
  state.players[0].teamId = -1;
  assert.equal(lmp.armLiveBounty(state, { templateId: "t3_sweep3" }).error, "tier-locked", "52-OVR 50-fan rookie NEVER gets $2,000 Whale bounty!");
  assert.equal(lmp.armLiveBounty(state, { templateId: "t0_win2" }).ok, true, "Rookie gets $35 Tier-0 viewer challenge while live!");
  lmp.cancelBounty(state);

  // 3) Superstar (88 OVR, 180K followers) live on Twitch -> unlocks $2,000 Oil-Prince 3-game dominant streak + Double-or-Nothing!
  state.players[0].followers = savedFol;
  state.players[0].rating = savedOvr;
  state.players[0].teamId = savedTid;
  state.rlcCore.plugins["creator-hub"].data.ch.twitch = { followers: 95000, live: { title: "SSL Ranked", viewers: 5200 } };
  const balBefore = state.wallet.balance;
  assert.equal(lmp.armLiveBounty(state, { templateId: "t3_sweep3" }).ok, true, "Superstar unlocks $2,000 3-win dominant whale bounty!");
  // Simulate 3 dominant wins (+2 margin each) via live BakkesMod events
  for (let g = 0; g < 3; g++) {
    kernel.events.emit("bm:match-event", { type: "kickoff", score: [0, 0] });
    kernel.events.emit("bm:match-event", { type: "goal", my: true, player: "Slipz" });
    kernel.events.emit("bm:match-event", { type: "goal", my: true, player: "Slipz" });
    kernel.events.emit("bm:match-event", { type: "goal", my: true, player: "Slipz" });
    kernel.events.emit("bm:match-event", { type: "end" });
  }
  assert.equal(lmp.doubleOrNothingBounty(state).ok, true, "Completed bounty offers Double-or-Nothing!");
  // Win the deciding Double-or-Nothing match -> $4,000 payout!
  kernel.events.emit("bm:match-event", { type: "kickoff", score: [0, 0] });
  kernel.events.emit("bm:match-event", { type: "goal", my: true, player: "Slipz" });
  kernel.events.emit("bm:match-event", { type: "end" });
  assert.equal(state.wallet.balance, balBefore + 4000, "Double-or-Nothing Whale bounty paid out $4,000!");

  // 4) Deep Mechanics Checks: Home Event Mid-Night Dilemma, Car Vlog Studio w/ Sponsor Plug, Business Strategy, Sponsor Negotiation & Targetable Hype!
  state.rlcCore.plugins.lifestyle = { data: { home: { id: "house" }, lux: { car: "hyper" } } };
  const lpData = state.rlcCore.plugins["lifestyle-plus"].data;
  lpData.lastHostDate = null;
  const partyRes = lp.hostEvent(state, { style: "watch_party", vibe: "vip" });
  assert.equal(partyRes.ok, true);
  assert.ok(lpData.pendingEventDilemma, "Home event triggers interactive mid-night dilemma!");
  assert.equal(lp.resolveEventDilemma(state, "live_hot_take").ok, true);

  lpData.lastVlogDate = null;
  const vlogRes = lp.filmCarVlog(state, { mateId: 2, concept: "hottakes", plugSponsor: true });
  assert.equal(vlogRes.ok, true);
  assert.equal(vlogRes.concept, "hottakes");

  assert.equal(lp.buyVenture(state, "cafe").ok, true);
  assert.equal(lp.setVentureStrategy(state, "cafe", "aggressive").ok, true);
  lpData.pendingVentureDilemma = { id: "cafe_rigs", ventureId: "cafe", date: state.currentDate };
  assert.equal(lp.resolveVentureDilemma(state, "upgrade_rigs").ok, true);

  // Sponsor Contract Negotiation Desk (duration + heavy load + counter-offer evaluation)
  const negEval = mad.model.evaluateSponsorNegotiation({ brand: mad.model.SPONSOR_BRANDS[0], profile: { ovr: 86, followers: 180000, hasClub: true }, agent: mad.model.AGENTS.shark, askPct: 0.15, roll: 0.1 });
  assert.equal(negEval.outcome, "accepted");
  const negWalk = mad.model.evaluateSponsorNegotiation({ brand: mad.model.SPONSOR_BRANDS[0], profile: { ovr: 70, followers: 4000, hasClub: false }, askPct: 0.3, roll: 0.99 });
  assert.equal(negWalk.outcome, "walked");

  // B2 Media Org Co-Owner & B3 Players Association Anti-Contract-Jail Law
  assert.equal(lmp.foundMediaOrg(state, { name: "Slipz Corp", tag: "SLP" }).ok, true);
  state.players[0].rating = 88;
  const clauses = ops.ensureClauses(state);
  clauses.buyout = clauses.marketValue * 3;
  const vote = lmp.votePlayersAssociation(state, "anti_jail_cap");
  assert.equal(vote.ok, true);
  assert.ok(clauses.buyout <= Math.round(clauses.marketValue * 1.6), "PA anti-jail law genuinely capped contract buyout!");

  // Road to Pro's stand-in team is no club: no clauses, no way out of them, no urgent offer that would leave it behind (slipz)
  const mine = state.teams.find((t) => t.id === state.players[0].teamId);
  mine.rlcFreeAgent = true;
  assert.deepEqual([ops.negotiateClauses(state, { buyout: 9000 }).error, ops.escapeContractJail(state, "insider").error], ["no-club", "no-club"]);
  const od = state.rlcCore.plugins["pro-circuit-ops"].data;
  od.urgentOffer = null;
  ops.triggerSillySeasonDomino(state, state.players[1], mine);
  assert.equal(od.urgentOffer, null);
  delete mine.rlcFreeAgent;
  ops.triggerSillySeasonDomino(state, state.players[1], mine);
  assert.equal(od.urgentOffer.status, "open", "with a club it comes as before");

  kernel.stop();
});

test("MegaPack In-Game UI: all 6 plugins publish game:snapshot, stay visible in Road to Pro FA, and render every L1/R1 part cleanly", async () => {
  const state = createTestCareer({ userTeamId: -1, wallet: { balance: 0 } });
  state.players[0].teamId = -1;
  const { kernel } = bootMegaKernel(state);
  state.rlcCore.plugins["road-to-pro"] = {
    data: { stack: ["MateA"], contacts: [{ name: "MateA" }], friendMeta: { MateA: { chem: 64, rating: 72 } }, chem: 64, feed: [] },
  };

  // 1) All 6 plugins MUST publish into ev.core.plugins[id] on game:snapshot!
  const snapEv = { state, core: { plugins: {} } };
  kernel.events.emit("game:snapshot", snapEv);
  for (const id of MEGAPACK_IDS) {
    assert.ok(snapEv.core.plugins[id], `${id} must publish snapshot slice on game:snapshot`);
  }

  const expectedTabs = [
    { plugin: "career-sync", tab: "career-sync.monitor", section: "career", group: "career", parts: ["sync", "mods"] },
    { plugin: "lifestyle-plus", tab: "lifestyle-plus.hub", section: "lifestyle", group: "wealth", parts: ["home", "ventures", "grants"] },
    { plugin: "lifestyle-plus", tab: "lifestyle-plus.museum", section: "lifestyle", group: "wealth", parts: ["trophies", "jerseys"] },
    { plugin: "pro-circuit-ops", tab: "pro-circuit-ops.hub", section: "team", group: "team", parts: ["tactics", "contracts", "backstage"] },
    { plugin: "media-agents-drama", tab: "media-agents-drama.hub", section: "career", group: "career", parts: ["agents", "sponsors", "pr", "merch"] },
    { plugin: "legacy-pro-arc", tab: "legacy-pro-arc.hub", section: "career", group: "career", parts: [] },
    { plugin: "legacy-pro-arc", tab: "legacy-pro-arc.life", section: "career", group: "career", parts: ["festivals", "school"] },
    { plugin: "legacy-pro-arc", tab: "legacy-pro-arc.synergy", section: "team", group: "team", parts: [] },
    { plugin: "live-meta-politics", tab: "live-meta-politics.hub", section: "competitions", group: "competitions", parts: ["live", "fan", "politics"] },
  ];

  // Valid sections in Electron + valid groups in In-Game frame.js
  const VALID_SECTIONS = new Set(["career", "team", "lifestyle", "competitions", "garage", "stats"]);
  const VALID_GROUPS = new Set(["play", "road-to-pro", "career", "team", "garage", "competitions", "wealth", "stats"]);

  for (const spec of expectedTabs) {
    const pluginDir = path.join(PLUGINS_DIR, spec.plugin);
    const win = loadWindow(pluginDir, {
      ingame: true,
      language: "en",
      snapshot: snapEv.core.plugins[spec.plugin],
      invoke: (action, payload) => kernel.invoke(spec.plugin, action, payload),
    });
    try {
      const tabDef = win.tabs.get(spec.tab);
      assert.ok(tabDef, `tab ${spec.tab} registered`);
      assert.equal(tabDef.section, spec.section, `${spec.tab} uses valid Electron section`);
      assert.ok(VALID_SECTIONS.has(tabDef.section));
      assert.equal(tabDef.ingame?.group, spec.group, `${spec.tab} uses valid In-Game group`);
      assert.ok(VALID_GROUPS.has(tabDef.ingame.group));
      assert.equal(tabDef.visible(), true, `${spec.tab} MUST be visible in Road to Pro FA career!`);

      const partTitles = await win.ingame.parts(spec.tab);
      assert.equal(partTitles.length, spec.parts.length, `${spec.tab} exposes all L1/R1 parts`);
      const renderParts = spec.parts.length ? spec.parts : [undefined];
      for (const pId of renderParts) {
        const el = await win.ingame.render(spec.tab, pId);
        const content = text(el);
        assert.ok(content.length > 20, `${spec.tab}#${pId || "main"} rendered meaningful In-Game content`);
        assert.doesNotMatch(content, /This page has an error/i, `${spec.tab}#${pId || "main"} rendered without In-Game page errors`);
        assert.doesNotMatch(content, /\bNaN\b/, `${spec.tab}#${pId || "main"} has zero NaN`);
      }
      assert.deepEqual(win.logs.filter((l) => l.level === "error"), [], `${spec.plugin} produced zero renderer errors`);
    } finally {
      win.restore();
    }
  }

  kernel.stop();
});
