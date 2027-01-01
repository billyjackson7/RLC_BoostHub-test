// @ts-check
"use strict";

const fs = require("fs");
const path = require("path");
const M = require("./model");
const R = require("../ranked/rating");
const { REGION_OF_NATION } = require("../ranked/texts");
/** the region of a host city; without that plugin nobody travels @type {Map<string, string>} */
let REGION_OF = new Map();
try {
  REGION_OF = require("../major-hosts/hosts").REGION_OF;
} catch (e) {
  /* then everybody plays at home */
}

const HEATSEEKER_SCRIPT = path.join(__dirname, "rlbot", "heatseeker_match.py");
const SKIP_PRIORITY = 1e6;

/**
 * ranked-tournaments (main process):
 * Full Rocket League Ranked Tournaments (2v2, 3v3, 2v2 Heatseeker, 3v3 Heatseeker)
 * with independent Tournament MMR, strict XX:00 hourly schedule (synced to Host clock in Co-op),
 * early registration + Ranked queue lock + cancel/re-register anytime before XX:00,
 * 32-team bracket (Bo1 R32/R16/QF, Bo3 Semis/Finals), season-synced colored Titles (S26 Pink SSL, Red GC, Lime),
 * rare Pro/Creator fame & collabs, and Dominant SSL Org Scouting Interest.
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      seeded: false,
      tournMmr: 1200,
      tournUncertainty: 0.35,
      tournPeakMmr: 1200,
      tournGames: 0,
      tournWins: 0,
      tournTitlesCount: 0,
      seasonNum: null,
      seasonWins: {}, // seasonNum -> { bronze..ssl, sslDominant }
      earnedTitles: [], // [{ code, text, look, colored, season, family, date }]
      registration: null, // { slotId, startsAtMs, modeId, teamSize, gameMode, heatseeker, clock, registeredAt }
      activeBracket: null,
      activeMatch: null, // { id, matchId, fixtureId?, mode, gameMode, coop?, startedAt }
      history: [],
      aiWinners: [], // Recent autonomous AI Ranked Tournament winners (Player + Manager scouting radar!)
      aiTourneyMmr: {}, // playerId -> independent AI tournament MMR
      aiSeasonWins: {}, // seasonNum -> playerId -> { family -> count }
      lastAiDay: null,
      pendingCollab: null,
      lastCollabDate: null,
      lastOrgInterestDate: null,
      scheduleSeed: "rl-tourney-v1",
      day: null, // { date, used, second }: started today (start at once), and the second chance after a loss in round 1
    }),
  });

  const JOIN_WINDOW_MS = 30 * 60 * 1000; // 30-min real-time join window; missing it (or quitting BoostHub) counts as Round 1 forfeit!
  const cleanHandle = (/** @type {string} */ s) => String(s || "pro").toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "") || "pro";
  const inGameWeekOf = (/** @type {string} */ iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return 0;
    const days = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
    // ISO Monday-based in-game career week (1970-01-01 was Thursday -> +3 aligns Monday to 0)
    return Math.floor((days + 3) / 7);
  };
  const PLACEMENT_META = {
    CHAMPION: { order: 1, short: "1st" },
    FINALS: { order: 2, short: "2nd" },
    "TOP 4": { order: 3, short: "Top 4" },
    "TOP 8": { order: 5, short: "5–8th" },
    "TOP 16": { order: 9, short: "9–16th" },
    "TOP 32": { order: 17, short: "17–32nd" },
  };
  const placementMetaOf = (/** @type {string} */ finish) => {
    const k = String(finish || "TOP 32").toUpperCase();
    return PLACEMENT_META[/** @type {keyof typeof PLACEMENT_META} */ (k)] || PLACEMENT_META["TOP 32"];
  };

  // Ephemeral runtime state (co-op sync + live match hooks)
  /** friends in my party who want to play against me, for the tournaments I start by hand @type {Map<string, { name: string, mmr: number }>} */
  const rivals = new Map();
  let asRival = false; // my own wish, in a friend's party
  const peerRegs = new Map(); // slotId -> Map<peerId, { peerId, pid, name, mmr, separateTeam }>
  let guestSync = null; // { hostId, hostName, hostClockOffsetMs, tzOffsetMinutes, scheduleMode, slotRegs, activeBracket, updatedAt }
  let liveHooksOff = null;
  const activeGhosts = new Map();
  let inTourneyStats = 0;

  const safe = (/** @type {string} */ what, /** @type {() => any} */ fn, /** @type {any} */ fallback) => {
    try { return fn(); } catch (e) { ctx.log.warn(`ranked-tournaments ${what}:`, e); return fallback; }
  };
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => {
    try { return ctx.settings.get(k, s); } catch { return undefined; }
  };
  const syncSvc = () => (ctx.services.has("career-sync") ? safe("sync", () => ctx.services.get("career-sync"), null) : null);
  const rankedSvc = () => (ctx.services.has("ranked") ? safe("ranked", () => ctx.services.get("ranked"), null) : null);
  const titlesSvc = () => (ctx.services.has("titles") ? safe("titles", () => ctx.services.get("titles"), null) : null);
  const coopSvc = () => (ctx.services.has("coop") ? safe("coop", () => ctx.services.get("coop"), null) : null);
  const lpSvc = () => (ctx.services.has("lifestyle-plus") ? safe("lp", () => ctx.services.get("lifestyle-plus"), null) : null);
  const league = (/** @type {string} */ name) => safe("league", () => {
    const f = ctx.game.get("league", name);
    return typeof f === "function" ? f : null;
  }, null);
  const mainFn = (/** @type {string} */ name) => safe("main", () => {
    const f = ctx.game.get("main", name);
    return typeof f === "function" ? f : null;
  }, null);

  const tr = (/** @type {any} */ entry, /** @type {Record<string, any>} */ vars) => {
    const s = syncSvc();
    if (s) return s.tr(entry, vars);
    const raw = typeof entry === "string" ? entry : (entry?.en || "");
    return String(raw).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
  };
  const isCareer = (/** @type {any} */ s) => !!s && !s.kickoff && Array.isArray(s.players) && Array.isArray(s.teams);
  const isPlayerCareer = (/** @type {any} */ s) => isCareer(s) && ctx.career.isPlayer(s);
  const enabled = (/** @type {any} */ s) => isCareer(s) && setting("enabled", s) !== false;
  const saveQuietly = () => safe("save", () => ctx.game.save && ctx.game.save(), null);

  function data(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!d.seasonWins || typeof d.seasonWins !== "object") d.seasonWins = {};
    if (!Array.isArray(d.earnedTitles)) d.earnedTitles = [];
    if (!Array.isArray(d.history)) d.history = [];
    if (!Array.isArray(d.aiWinners)) d.aiWinners = [];
    if (!d.aiTourneyMmr || typeof d.aiTourneyMmr !== "object") d.aiTourneyMmr = {};
    if (!d.aiSeasonWins || typeof d.aiSeasonWins !== "object") d.aiSeasonWins = {};
    if (!d.scheduleSeed) d.scheduleSeed = `rl-t:${s.startDate || "2026-10-01"}`;
    return d;
  }

  /** Record a Round-1 / active bracket forfeit (MMR deduction + Last Results entry) so quitting or missing the 30-min window always counts! */
  function forfeitActiveBracket(/** @type {any} */ state, /** @type {"leave"|"timeout"|"missed_slot"} */ reason = "leave", /** @type {any} */ missedReg = null) {
    const d = data(state);
    const u = me(state);
    if (!d || !u) return { ok: false, error: "career" };
    ensureSeeded(state, d);
    const today = state.currentDate || "2026-10-01";
    const weekKey = inGameWeekOf(today);

    if (missedReg) {
      const seasonNum = currentSeasonNum(state, d);
      const tRank = M.tourneyRankOf(d.tournMmr);
      const famKey = tRank.family || M.familyOfTier(tRank.i).family;
      const mmrLoss = missedReg.heatseeker ? 0 : -Math.max(14, Math.round(16 + (d.tournUncertainty || 0.25) * 14));
      if (mmrLoss) d.tournMmr = Math.round(R.clamp(d.tournMmr + mmrLoss, 0, 3200));
      d.tournGames = (d.tournGames || 0) + 1;
      d.history.unshift({
        slotId: missedReg.slotId,
        date: today,
        inGameWeek: weekKey,
        season: seasonNum,
        modeId: missedReg.modeId,
        heatseeker: !!missedReg.heatseeker,
        finish: "TOP 32",
        placementOrder: 17,
        placementShort: "17–32nd",
        won: false,
        forfeited: true,
        forfeitReason: reason,
        rankTier: tRank.i,
        rankShort: R.rankShort(tRank),
        rankFamily: famKey,
        rankLabel: R.rankName(tRank, "en", false),
        mmrDelta: mmrLoss,
        dominant: false,
        awardedTitles: [],
      });
      if (d.history.length > 35) d.history.length = 35;
      d.registration = null;
      saveQuietly();
      return { ok: true, mmrDelta: mmrLoss, finish: "TOP 32", forfeited: true };
    }

    const b = d.activeBracket;
    if (!b) return { ok: false, error: "none" };
    const wasLive = b.status === "active" && !b.userEliminated;
    let mmrLoss = 0;
    if (wasLive) {
      const seasonNum = Number(b.seasonNum) || currentSeasonNum(state, d);
      const rankAtStart = b.rankInfo || M.tourneyRankOf(d.tournMmr);
      const famKey = rankAtStart.family || M.familyOfTier(rankAtStart.i).family;
      const finish = ["TOP 32", "TOP 16", "TOP 8", "TOP 4", "FINALS"][b.round] || "TOP 32";
      const pm = placementMetaOf(finish);
      mmrLoss = b.heatseeker ? 0 : -Math.max(14, Math.round(16 + (d.tournUncertainty || 0.25) * 14));
      if (mmrLoss) d.tournMmr = Math.round(R.clamp(d.tournMmr + mmrLoss, 0, 3200));
      d.tournGames = (d.tournGames || 0) + 1;
      b.mmrDeltaTotal = (b.mmrDeltaTotal || 0) + mmrLoss;
      b.userEliminated = true;
      b.userFinish = finish;
      b.forfeited = true;
      b.status = "done";
      d.activeMatch = null;
      d.history.unshift({
        slotId: b.slotId,
        date: today,
        inGameWeek: weekKey,
        season: seasonNum,
        modeId: b.modeId,
        heatseeker: !!b.heatseeker,
        finish,
        placementOrder: pm.order,
        placementShort: pm.short,
        won: false,
        forfeited: true,
        forfeitReason: reason,
        rankTier: rankAtStart.i,
        rankShort: R.rankShort(rankAtStart),
        rankFamily: famKey,
        rankLabel: R.rankName(rankAtStart, "en", false),
        mmrDelta: b.mmrDeltaTotal || mmrLoss,
        dominant: false,
        awardedTitles: [],
      });
      if (d.history.length > 35) d.history.length = 35;
      uninstallLiveHooks();
    }
    d.activeBracket = null;
    broadcastSync(state);
    saveQuietly();
    ctx.ui.push("updated", { cleared: true, forfeited: wasLive, reason });
    return { ok: true, mmrDelta: mmrLoss, forfeited: wasLive };
  }

  /** Enforce 30-min join window & offline quit forfeit persistence! */
  function pruneStaleRegistration(/** @type {any} */ state, /** @type {number} */ overrideNowMs) {
    const d = data(state);
    if (!d) return false;
    const clock = nowInfo(state, overrideNowMs);
    let changed = false;

    // 1) Active bracket started, player NEVER joined within 30 minutes (or quit BoostHub and reopened later) -> auto-forfeit Round 1!
    if (d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated && !d.activeBracket.joinedOnce) {
      const deadline = Number(d.activeBracket.joinDeadlineMs) || 0;
      if (deadline > 0 && clock.nowMs >= deadline) {
        forfeitActiveBracket(state, "timeout");
        changed = true;
      }
    }

    // 2) Registration slot started > 30 minutes ago (player closed BoostHub before XX:00 and came back after the 30-min window) -> forfeit loss counted!
    if (d.registration) {
      const startsAt = Number(d.registration.startsAtMs || 0);
      if (startsAt > 0 && clock.nowMs > startsAt + JOIN_WINDOW_MS) {
        forfeitActiveBracket(state, "missed_slot", d.registration);
        changed = true;
      }
    }
    return changed;
  }

  /** Compute Rocket League style Top 3 Best Weekly Placements for the current IN-GAME career week! */
  function weeklyTop3Of(/** @type {any} */ state, /** @type {any} */ d) {
    const curWeek = inGameWeekOf(state?.currentDate || "2026-10-01");
    const list = (d?.history || [])
      .filter((x) => x && (x.inGameWeek != null ? x.inGameWeek === curWeek : inGameWeekOf(x.date) === curWeek))
      .map((x) => {
        const pm = placementMetaOf(x.finish);
        const tier = Number.isFinite(Number(x.rankTier)) ? Number(x.rankTier) : M.tourneyRankOf(d.tournMmr).i;
        return {
          slotId: x.slotId,
          finish: x.finish,
          placementOrder: Number(x.placementOrder) || pm.order,
          placementShort: x.placementShort || pm.short,
          rankTier: tier,
          rankShort: x.rankShort || R.rankShort(R.rankOf(M.tourneyRankOf(d.tournMmr).lo || 1200, 2)),
          rankLabel: x.rankLabel || "",
          modeId: x.modeId || "3v3",
          date: x.date || "",
          forfeited: !!x.forfeited,
        };
      })
      .sort((a, b) => a.placementOrder - b.placementOrder || b.rankTier - a.rankTier);
    return list.slice(0, 3);
  }

  /** Seed independent Tournament MMR ONCE near user's initial 2v2/3v3 level (thereafter 100% independent!) */
  function ensureSeeded(/** @type {any} */ state, /** @type {any} */ d) {
    if (d.seeded) return;
    const rkData = state?.rlcCore?.plugins?.ranked?.data;
    const m2 = Number(rkData?.me?.modes?.[2]?.mmr);
    const m3 = Number(rkData?.me?.modes?.[3]?.mmr);
    const u = me(state);
    let initial = 1200;
    if (Number.isFinite(m2) && m2 > 0) initial = m2;
    else if (Number.isFinite(m3) && m3 > 0) initial = m3;
    else if (u && Number(u.rating) > 0) initial = R.skillOfRating(Number(u.rating), 2);
    // Slight organic offset (-35..+25) so tournament rank naturally starts slightly detached
    const offset = (M.hash32(`seed-tmmr:${u?.id || 1}:${state.startDate || ""}`) % 61) - 35;
    d.tournMmr = Math.round(R.clamp(initial + offset, 200, 2200));
    d.tournPeakMmr = d.tournMmr;
    d.seeded = true;
  }

  /** ranked's running season (n) and the number the tournaments count it with (num) */
  function seasonNow(/** @type {any} */ state) {
    const rk = rankedSvc();
    const rkInfo = rk && typeof rk.getSeasonInfo === "function" ? safe("seasonInfo", () => rk.getSeasonInfo(state), null) : null;
    const n = rkInfo?.n || state?.rlcCore?.plugins?.ranked?.data?.season?.n || 1;
    return { n, num: M.resolveSeasonNumber({ currentDate: state?.currentDate, startDate: state?.startDate, rankedSeasonN: n }) };
  }
  /**
   * How a season of the tournaments is called: { no, tag }. In RLCS History as the Ranked page says it (Ripss: "S15" stood
   * under "Season 1"): Rocket League began to count at 1 again when it became free, and a career that starts in 2021
   * counts from somewhere else here. So it goes by the distance to ranked's running season. Everywhere else it is the number.
   */
  function seasonCalled(/** @type {any} */ state, /** @type {any} */ season) {
    const k = Number(season) || 1;
    const rk = state && state.historical ? rankedSvc() : null;
    const then = rk && typeof rk.seasonThen === "function" ? safe("seasonThen", () => rk.seasonThen(state), null) : null;
    if (!then) return { no: k, tag: `S${k}` };
    const now = seasonNow(state);
    return then(Math.max(1, now.n - (now.num - k)));
  }
  /** something with a title's text as the save has it, as it is shown; tour: the season of Rocket League's own title, 0: it has none */
  function titleCalled(/** @type {any} */ state, /** @type {any} */ x) {
    if (!x || !state || !state.historical) return x;
    const k = Number((/^rtour:(\d+):[a-z]+:\d$/.exec(String(x.code || "")) || /^S(\d+) /.exec(String(x.text || x.title || x.titleText || "")) || [])[1]) || 0;
    if (!k) return x;
    const then = seasonCalled(state, k);
    const out = { ...x, tour: then.tag === `S${then.no}` ? then.no : 0 };
    for (const f of ["text", "title", "titleText", "src"]) if (out[f]) out[f] = M.calledThen(out[f], k, then);
    return out;
  }

  /** Sync season number with Ranked season + calendar date (S24 -> S25 -> S26...) */
  function currentSeasonNum(/** @type {any} */ state, /** @type {any} */ d) {
    const { num } = seasonNow(state);
    if (d.seasonNum == null) {
      d.seasonNum = num;
    } else if (num > d.seasonNum && !(d.activeBracket && d.activeBracket.status === "active")) {
      // New RL season! Soft reset independent Tournament MMR + fresh seasonal title win counts (never mid-active-bracket!)
      d.tournMmr = M.softResetTourneyMmr(d.tournMmr);
      d.tournUncertainty = Math.max(d.tournUncertainty || 0.2, 0.45);
      d.seasonNum = num;
    }
    return d.seasonNum;
  }

  /** Wall-clock time (strictly Host's clock when guest in Co-op/Multiplayer!) */
  function nowInfo(/** @type {any} */ state, /** @type {number} */ overrideNowMs) {
    const cs = coopSvc();
    const fp = cs && typeof cs.friendParty === "function" ? safe("fp", () => cs.friendParty(), null) : null;
    const isGuest = !!(fp && guestSync && guestSync.hostId === fp.id);
    const localNow = Number.isFinite(overrideNowMs) ? overrideNowMs : Date.now();
    if (isGuest) {
      return {
        nowMs: localNow + (guestSync.hostClockOffsetMs || 0),
        tzOffsetMinutes: guestSync.tzOffsetMinutes ?? null,
        scheduleMode: guestSync.scheduleMode || "hourly",
        clockSource: "host",
        hostName: guestSync.hostName || fp.host || "Host",
        isGuest: true,
        hostId: fp.id,
      };
    }
    return {
      nowMs: localNow,
      tzOffsetMinutes: new Date(localNow).getTimezoneOffset(),
      scheduleMode: String(setting("scheduleMode", state) || "now") === "15min" ? "15min" : "hourly",
      clockSource: "local",
      hostName: null,
      isGuest: false,
      hostId: null,
    };
  }

  function getSchedule(/** @type {any} */ state, /** @type {number} */ overrideNowMs) {
    const d = data(state);
    const clock = nowInfo(state, overrideNowMs);
    const sched = M.buildSchedule(clock.nowMs, {
      scheduleMode: clock.scheduleMode,
      seed: d?.scheduleSeed || "rl-tourney-v1",
      tzOffsetMinutes: clock.tzOffsetMinutes,
    });
    return { ...sched, clock };
  }

  /** Check whether user is blocked from queuing regular Ranked right now */
  function isRegisteredBlockingQueue(/** @type {any} */ state, /** @type {number} */ overrideNowMs) {
    if (!isPlayerCareer(state) || setting("enabled", state) === false) return null;
    const d = data(state);
    if (!d) return null;
    pruneStaleRegistration(state, overrideNowMs);
    if (d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated) {
      return {
        active: true,
        slotId: d.activeBracket.slotId,
        modeId: d.activeBracket.modeId,
        message: tr({
          en: "You are currently playing in an active Ranked Tournament — finish or leave the bracket first.",
          ru: "Ты сейчас участвуешь в активном Ранкед-турнире — сначала доиграй или выйди из сетки.",
          de: "Du spielst gerade in einem aktiven Ranked-Turnier.",
        }),
      };
    }
    if (d.registration) {
      const clock = nowInfo(state, overrideNowMs);
      const msLeft = Math.max(0, d.registration.startsAtMs - clock.nowMs);
      const mins = Math.floor(msLeft / 60000);
      const secs = Math.floor((msLeft % 60000) / 1000);
      const mmss = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      return {
        active: false,
        slotId: d.registration.slotId,
        modeId: d.registration.modeId,
        clock: d.registration.clock,
        secondsUntil: Math.ceil(msLeft / 1000),
        message: tr({
          en: `Registered for ${d.registration.clock} Ranked Tournament (${mmss}) — cancel registration to queue Ranked.`,
          ru: `Ты зарегистрирован на турнир в ${d.registration.clock} (${mmss}) — отмени регистрацию, чтобы пойти в Ranked.`,
          de: `Für das ${d.registration.clock}-Turnier angemeldet (${mmss}) – abmelden für Ranked.`,
        }),
      };
    }
    return null;
  }

  // ------------------------------------------------------------------ Co-op / Multiplayer Sync

  function broadcastSync(/** @type {any} */ state) {
    const cs = coopSvc();
    if (!cs || typeof cs.peers !== "function" || typeof cs.send !== "function") return;
    const d = data(state);
    if (!d) return;
    const clock = nowInfo(state);
    if (clock.isGuest) return;
    const peers = safe("peers", () => cs.peers(), []) || [];
    // (who is in my party stands with the friends, not with the peers: with five friends or more nobody in it heard of the bracket)
    const party = new Set((typeof cs.friends === "function" ? safe("friends", () => cs.friends(), []) || [] : []).filter((/** @type {any} */ f) => f && f.inParty).map((/** @type {any} */ f) => f.id));
    const slotId = d.registration?.slotId || getSchedule(state).current.slotId;
    const regsMap = peerRegs.get(slotId);
    const slotRegs = regsMap ? [...regsMap.values()] : [];
    const u = me(state);
    const payload = {
      hostNowMs: Date.now(),
      hostName: u?.name || "Host",
      tzOffsetMinutes: new Date().getTimezoneOffset(),
      scheduleMode: clock.scheduleMode,
      scheduleSeed: d.scheduleSeed,
      slotId,
      hostRegistered: !!d.registration,
      slotRegs,
      activeBracket: d.activeBracket
        ? {
            slotId: d.activeBracket.slotId,
            modeId: d.activeBracket.modeId,
            teamSize: d.activeBracket.teamSize,
            gameMode: d.activeBracket.gameMode,
            heatseeker: d.activeBracket.heatseeker,
            seasonNum: d.activeBracket.seasonNum,
            round: d.activeBracket.round,
            status: d.activeBracket.status,
            userTeamId: d.activeBracket.userTeamId,
            userEliminated: d.activeBracket.userEliminated,
            userWon: d.activeBracket.userWon,
            userFinish: d.activeBracket.userFinish,
            mmrDeltaTotal: d.activeBracket.mmrDeltaTotal,
            teams: d.activeBracket.teams,
            rounds: d.activeBracket.rounds,
          }
        : null,
    };
    const regPeerIds = new Set([...(regsMap?.keys() || [])]);
    for (const p of peers) {
      if (p && p.online && p.id && (party.has(p.id) || regPeerIds.has(p.id) || peers.length <= 4)) {
        safe("coop send", () => cs.send(p.id, "rtour:sync", payload), null);
      }
    }
  }

  // Automatic Co-op sync handshake when peers connect or join party!
  ctx.events.on("coop:peer", () => { const s = ctx.game.state(); if (s && enabled(s)) broadcastSync(s); });
  ctx.events.on("coop:party", () => { const s = ctx.game.state(); if (s && enabled(s)) broadcastSync(s); });

  ctx.events.on("coop:message", (/** @type {any} */ ev) => {
    if (!ev || typeof ev.type !== "string" || !ev.type.startsWith("rtour:")) return;
    const state = ctx.game.state();
    const d = data(state);
    if (!state || !d) return;

    if (ev.type === "rtour:sync" && ev.body) {
      const b = ev.body;
      const offset = Number(b.hostNowMs) ? Number(b.hostNowMs) - Date.now() : 0;
      guestSync = {
        hostId: ev.id,
        hostName: b.hostName || null,
        hostClockOffsetMs: offset,
        tzOffsetMinutes: b.tzOffsetMinutes ?? null,
        scheduleMode: b.scheduleMode || "hourly",
        slotRegs: Array.isArray(b.slotRegs) ? b.slotRegs : [],
        activeBracket: b.activeBracket || null,
        updatedAt: Date.now(),
      };
      // A friend who is only connected plays tournaments of his own: just the host of the party I am in may change mine
      const inTheirParty = nowInfo(state).isGuest;
      if (inTheirParty && b.scheduleSeed) d.scheduleSeed = b.scheduleSeed;
      // Clear stale Guest registration once Host starts or moves past the registered slot!
      if (inTheirParty && d.registration && (b.activeBracket?.slotId === d.registration.slotId || (b.slotId && b.slotId !== d.registration.slotId))) {
        d.registration = null;
      }
      ctx.ui.push("updated", { guest: true });
      return;
    }

    if (ev.type === "rtour:reward" && ev.body) {
      // Credit winning Co-op Guest's OWN career with MMR, real colored Title, Trophy Room & history!
      const u = me(state);
      if (!u) return;
      ensureSeeded(state, d);
      const b = ev.body;
      // only from the host whose bracket I was in, and once for each tournament
      if (!guestSync || guestSync.hostId !== ev.id || guestSync.activeBracket?.slotId !== b.slotId || d.lastRewardSlot === b.slotId) return;
      d.lastRewardSlot = b.slotId;
      // (one of RLCS History, here or there, says nothing in the other career: then it counts for the season it is here)
      const seasonNum = (!b.past && !state.historical && Number(b.seasonNum)) || currentSeasonNum(state, d);
      const famKey = String(b.family || M.tourneyRankOf(d.tournMmr).family);
      if (Number(b.mmrDelta)) {
        d.tournMmr = Math.round(R.clamp(d.tournMmr + Number(b.mmrDelta), 0, 3200));
        d.tournPeakMmr = Math.max(d.tournPeakMmr || 0, d.tournMmr);
      }
      d.tournGames++;
      if (b.won) {
        d.tournWins++;
        d.tournTitlesCount = (d.tournTitlesCount || 0) + 1;
        if (!d.seasonWins[seasonNum]) d.seasonWins[seasonNum] = { sslDominant: 0 };
        d.seasonWins[seasonNum][famKey] = (Number(d.seasonWins[seasonNum][famKey]) || 0) + 1;
        const newTitles = M.tournamentTitleForWin({ seasonNum, tierIdx: Number.isFinite(Number(b.tierIdx)) ? Number(b.tierIdx) : M.tourneyRankOf(d.tournMmr).i, winsAtFamilyInSeason: d.seasonWins[seasonNum][famKey] });
        const ts = titlesSvc();
        for (const tObj of newTitles) {
          if (!d.earnedTitles.some((x) => x.code === tObj.code)) d.earnedTitles.unshift({ ...tObj, date: state.currentDate });
          if (ts && typeof ts.award === "function") safe("guest title", () => ts.award(state, u.id, { code: tObj.code, text: tObj.text, look: tObj.look, rank: tObj.rank, src: tObj.src }), false);
        }
        const lp = lpSvc();
        if (lp && typeof lp.awardTrophy === "function" && newTitles.length) {
          const topT = newTitles[newTitles.length - 1];
          safe("guest trophy", () => lp.awardTrophy(state, { id: `rtour:${b.slotId}`, title: `${topT.text} (${b.modeId || "Tourney"})`, date: state.currentDate, kind: topT.colored ? "colored-tourney" : "tourney" }), null);
        }
      }
      // everybody has BoostPoints of their own: the friend's hub pays them here
      if (b.finish) {
        const over = /** @type {any} */ ({ state, family: famKey, finish: String(b.finish).slice(0, 12), forfeited: false, real: (Array.isArray(b.real) ? b.real : []).slice(0, 15).map(Boolean), mode: Number(b.mode) || 0 });
        safe("over", () => ctx.events.emit("ranked-tournament:over", over), null);
        if (over.paid) d.guestPaid = { slotId: b.slotId, ...over.paid };
      }
      saveQuietly();
      ctx.ui.push("updated", { guestReward: true });
      return;
    }

    if (ev.type === "rtour:rival" && ev.body) {
      if (ev.body.on) rivals.set(ev.id, { name: String(ev.body.name || "Friend").slice(0, 24), mmr: Math.round(Number(ev.body.mmr) || d.tournMmr || 1200) });
      else rivals.delete(ev.id);
      ctx.ui.push("updated", { rival: ev.id });
      return;
    }

    if (ev.type === "rtour:reg" && ev.body) {
      const slotId = String(ev.body.slotId || "");
      if (!slotId) return;
      if (!peerRegs.has(slotId)) peerRegs.set(slotId, new Map());
      // Map pairing ev.id to Host career's actual co-op player ID (prevents Guest's local u.id === 1 collision!)
      const cs = coopSvc();
      const peerEntry = cs && typeof cs.peers === "function" ? (safe("peers", () => cs.peers(), []) || []).find((p) => p && p.id === ev.id) : null;
      const hostU = me(state);
      let mappedPid = peerEntry?.pid ?? null;
      if (mappedPid == null && ev.body.pid != null && (!hostU || ev.body.pid !== hostU.id)) mappedPid = ev.body.pid;
      peerRegs.get(slotId).set(ev.id, {
        peerId: ev.id,
        pid: mappedPid,
        name: String(ev.body.name || peerEntry?.name || "Friend").slice(0, 24),
        mmr: Math.round(Number(ev.body.mmr) || d.tournMmr || 1200),
        separateTeam: !!ev.body.separateTeam,
      });
      broadcastSync(state);
      ctx.ui.push("updated", { peerReg: ev.id });
      return;
    }

    if (ev.type === "rtour:unreg" && ev.body) {
      const slotId = String(ev.body.slotId || "");
      if (slotId && peerRegs.has(slotId)) peerRegs.get(slotId).delete(ev.id);
      broadcastSync(state);
      ctx.ui.push("updated", { peerUnreg: ev.id });
    }
  });

  // ------------------------------------------------------------------ Registration & Cancellation

  function registerForTournament(/** @type {any} */ state, /** @type {{ separateTeam?: boolean, nowMs?: number }} */ q = {}) {
    if (!enabled(state)) return { ok: false, error: "disabled", message: tr({ en: "Ranked Tournaments are disabled.", ru: "Ранкед-турниры отключены.", de: "Ranked-Turniere sind aus." }) };
    const d = data(state);
    const u = me(state);
    if (!d || !u) return { ok: false, error: "career" };
    // a broken PC or a ban keeps the player out of every ranked match (career-events)
    const closed = ctx.services.has("career-events") ? ctx.services.get("career-events").rankedBlock(state) : null;
    if (closed) return { ok: false, error: "closed", message: closed.message };
    ensureSeeded(state, d);
    currentSeasonNum(state, d);

    if (d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated) {
      return { ok: false, error: "active", message: tr({ en: "Finish your current tournament bracket first.", ru: "Сначала заверши текущий турнир.", de: "Beende zuerst dein laufendes Turnier." }) };
    }
    // Auto-clear any previous finished bracket so it never deadlocks starting the new tournament at XX:00!
    if (d.activeBracket && (d.activeBracket.status === "done" || d.activeBracket.userEliminated)) {
      d.activeBracket = null;
    }
    // Block registration while actively searching or playing a Ranked match!
    const rkData = state?.rlcCore?.plugins?.ranked?.data;
    if (rkData && rkData.pending) {
      return { ok: false, error: "in-ranked", message: tr({ en: "Cancel your Ranked search or finish your active match before registering.", ru: "Отмени поиск Ranked или заверши текущий матч перед регистрацией.", de: "Beende zuerst deine Ranked-Suche oder dein Match." }) };
    }

    const sched = getSchedule(state, q.nowMs);
    const cur = sched.current;

    // Validate Co-op party size vs tournament teamSize (e.g., 3-stack cannot register for 2v2!)
    const partyMates = getPartyMates(state);
    if (!q.separateTeam && partyMates.length + 1 > cur.teamSize) {
      return {
        ok: false,
        error: "party-size",
        message: tr({
          en: `Your party (${partyMates.length + 1} players) is too big for a ${cur.teamSize}v${cur.teamSize} tournament.`,
          ru: `Твоя пати (${partyMates.length + 1} чел.) слишком велика для турнира ${cur.teamSize}v${cur.teamSize}.`,
          de: `Deine Party (${partyMates.length + 1}) ist zu gross für ein ${cur.teamSize}v${cur.teamSize}-Turnier.`,
        }),
      };
    }

    d.registration = {
      slotId: cur.slotId,
      startsAtMs: cur.startsAtMs,
      modeId: cur.modeId,
      teamSize: cur.teamSize,
      gameMode: cur.gameMode,
      heatseeker: cur.heatseeker,
      clock: cur.clock,
      registeredAt: sched.nowMs,
      separateTeam: !!q.separateTeam,
      partyMemberIds: partyMates.map((m) => m.id),
    };

    // If guest in a Co-op session, notify host so we join the EXACT same bracket (same team OR opposing team!)
    const cs = coopSvc();
    if (sched.clock.isGuest && cs && typeof cs.send === "function") {
      safe("guest reg", () => cs.send(sched.clock.hostId, "rtour:reg", {
        slotId: cur.slotId,
        pid: u.id,
        name: u.name,
        mmr: d.tournMmr,
        separateTeam: !!q.separateTeam,
      }), null);
    } else {
      broadcastSync(state);
    }

    saveQuietly();
    ctx.ui.push("updated", { registered: cur.slotId });
    return { ok: true, registration: d.registration };
  }

  /** no waiting for a full hour (the default): how many are left today, one and a second chance */
  const instant = (/** @type {any} */ state) => String(setting("scheduleMode", state) || "now") === "now";
  function dayOf(/** @type {any} */ state, /** @type {any} */ d) {
    if (!d.day || d.day.date !== state.currentDate) d.day = { date: state.currentDate, used: 0, second: false };
    const limit = setting("onePerDay", state) !== false;
    const left = !limit ? 1 : d.day.used === 0 ? 1 : d.day.used === 1 && d.day.second ? 1 : 0;
    return { left, second: limit && d.day.used === 1 && d.day.second, limit };
  }
  /** pick a mode and play: the bracket stands at once, the friends of the party are in it */
  function startNow(/** @type {any} */ state, /** @type {{ modeId?: string }} */ q = {}) {
    const no = (/** @type {string} */ error, /** @type {any} */ message) => ({ ok: false, error, message: tr(message) });
    if (!enabled(state)) return no("disabled", { en: "Ranked Tournaments are disabled.", ru: "Ранкед-турниры отключены.", de: "Ranked-Turniere sind ausgeschaltet." });
    const d = data(state);
    const u = me(state);
    if (!d || !u) return { ok: false, error: "career" };
    const mode = M.MODES[/** @type {keyof typeof M.MODES} */ (String(q.modeId || "3v3"))];
    if (!mode) return { ok: false, error: "mode" };
    const clock = nowInfo(state);
    if (clock.isGuest) return no("host", { en: `${clock.hostName} starts the tournament for your party.`, ru: `${clock.hostName} запускает турнир для вашей пати.`, de: `${clock.hostName} startet das Turnier für eure Party.` });
    const closed = ctx.services.has("career-events") ? ctx.services.get("career-events").rankedBlock(state) : null;
    if (closed) return { ok: false, error: "closed", message: closed.message };
    if (d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated) return no("active", { en: "Finish your current tournament bracket first.", ru: "Сначала заверши текущий турнир.", de: "Beende zuerst dein laufendes Turnier." });
    const rkData = state?.rlcCore?.plugins?.ranked?.data;
    if (rkData && rkData.pending) return no("in-ranked", { en: "Cancel your Ranked search or finish your match first.", ru: "Сначала отмени поиск Ranked или доиграй матч.", de: "Brich zuerst die Ranked-Suche ab oder spiel das Match zu Ende." });
    const against = rivalsNow();
    const isAgainst = (/** @type {any} */ m) => m.coop && against.some((r) => (r.pid != null ? r.pid === m.id : r.name.toLowerCase() === String(m.name).toLowerCase()));
    const size = getPartyMates(state).filter((m) => !isAgainst(m)).length + 1;
    if (size > mode.teamSize) return no("party-size", { en: `Your party has ${size} players. Pick 3v3 or make it smaller.`, ru: `В пати ${size} игрока. Выбери 3v3 или уменьши пати.`, de: `Eure Party hat ${size} Spieler. Nimm 3v3 oder mach sie kleiner.` });
    if (!dayOf(state, d).left) return no("tomorrow", { en: "That was today's tournament. The next one opens tomorrow.", ru: "Турнир на сегодня сыгран. Следующий откроется завтра.", de: "Das war das Turnier für heute. Das nächste öffnet morgen." });
    d.activeBracket = null;
    const n = d.day.used + 1;
    d.registration = { slotId: `now:${state.currentDate}:${n}:${clock.nowMs}`, startsAtMs: clock.nowMs, modeId: mode.id, teamSize: mode.teamSize, gameMode: mode.gameMode, heatseeker: mode.heatseeker, clock: "", registeredAt: clock.nowMs, separateTeam: false, partyMemberIds: getPartyMates(state).map((m) => m.id) };
    // a friend who wants to play against us has a team of their own in the same bracket
    if (against.length) peerRegs.set(d.registration.slotId, new Map(against.map((r) => [r.peerId, { ...r, separateTeam: true }])));
    const r = startTournamentBracket(state, { nowMs: clock.nowMs, instant: true });
    if (!r.ok) d.registration = null;
    // counted at the start: no bracket is thrown away for a better one
    else (d.day.used = n), saveQuietly();
    return r;
  }

  function unregisterTournament(/** @type {any} */ state, /** @type {{ nowMs?: number }} */ q = {}) {
    const d = data(state);
    if (!d || !d.registration) return { ok: false, error: "not-registered" };
    const oldSlot = d.registration.slotId;
    const clock = nowInfo(state, q.nowMs);
    if (d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated) {
      return { ok: false, error: "already-started", message: tr({ en: "Tournament has already started — use Leave Bracket.", ru: "Турнир уже начался — используй выход из сетки.", de: "Turnier läuft bereits." }) };
    }
    d.registration = null;
    const cs = coopSvc();
    if (clock.isGuest && cs && typeof cs.send === "function") {
      safe("guest unreg", () => cs.send(clock.hostId, "rtour:unreg", { slotId: oldSlot }), null);
    } else {
      broadcastSync(state);
    }
    saveQuietly();
    ctx.ui.push("updated", { unregistered: oldSlot });
    return { ok: true };
  }

  /** the friends of my party who play against me: [{ peerId, pid, name, mmr }] */
  function rivalsNow() {
    const cs = coopSvc();
    if (!rivals.size || !cs || typeof cs.friends !== "function") return [];
    return (safe("friends", () => cs.friends(), []) || []).filter((/** @type {any} */ f) => f && f.inParty && rivals.has(f.id)).map((/** @type {any} */ f) => ({ peerId: f.id, pid: f.pid ?? null, .../** @type {any} */ (rivals.get(f.id)) }));
  }
  /** a guest of a party: with the host or against them @param {any} state @param {boolean} yes */
  function setRival(state, yes) {
    const clock = nowInfo(state), cs = coopSvc(), d = data(state);
    if (!clock.isGuest || !cs || typeof cs.send !== "function") return { ok: false, error: "party", message: tr({ en: "Only in a friend's party.", ru: "Только в пати друга.", de: "Nur in der Party eines Freundes." }) };
    asRival = yes;
    safe("rival", () => cs.send(clock.hostId, "rtour:rival", { on: yes, name: me(state)?.name, mmr: d?.tournMmr }), null);
    ctx.ui.push("updated", { rival: true });
    return { ok: true, on: yes };
  }

  function getPartyMates(/** @type {any} */ state) {
    const rkData = state?.rlcCore?.plugins?.ranked?.data;
    const party = rkData?.me?.party;
    if (!party || !Array.isArray(party.mates)) return [];
    if (party.since && state?.currentDate && party.since !== state.currentDate) return [];
    const out = [];
    for (const m of party.mates) {
      const p = (state.players || []).find((/** @type {any} */ x) => x && !x.retired && x.id === Number(m.pid));
      if (p) out.push({ id: p.id, name: p.name, coop: !!(m.coop || p.rlcCoop), mmr: Number(m.mmr) || null });
    }
    return out;
  }

  /** Build pool of real career pros, creators, and ranked world randoms for 32-team bracket seeding */
  /**
   * Who is where today: a player plays the tournaments of the region they are in. Around a Major or Worlds (four days before
   * until the last day) the clubs that play there are in the host's region, and missing at home.
   */
  function places(/** @type {any} */ state) {
    const day = (/** @type {any} */ iso) => Date.parse(String(iso || "").slice(0, 10) + "T12:00:00Z") / 864e5;
    const now = day(state.currentDate);
    /** @type {Map<any, string>} */ const away = new Map();
    for (const e of state.events || []) {
      if (!e || !["major", "worlds"].includes(String(e.kind)) || !e.city || e.stage === "done") continue;
      if (!(now >= day(e.startDate) - 4 && now <= day(e.endDate))) continue;
      const host = REGION_OF.get(e.city);
      if (host) for (const x of [...(e.field || []), ...(e.teamIds || [])]) away.set(x && typeof x === "object" ? x.teamId ?? x.id : x, host);
    }
    // the EWC is played in Riyadh (the plugin ewc, in a manager's and in a player's career)
    const cup = ctx.services.has("esports-world-cup") ? safe("ewc", () => ctx.services.get("esports-world-cup").travel(state), null) : null;
    if (cup && now >= day(cup.from) - 4 && now <= day(cup.to)) for (const id of cup.teams) away.set(id, cup.region);
    const teams = new Map((state.teams || []).map((/** @type {any} */ t) => [t && t.id, t]));
    return (/** @type {any} */ p) => {
      const t = teams.get(p.teamId);
      return away.get(p.teamId) || (t && !t.rlcFreeAgent && t.region) || p.home || REGION_OF_NATION[p.nation] || "eu";
    };
  }
  /** Build pool of real career pros, creators, and ranked world randoms for 32-team bracket seeding */
  function buildWorldPool(/** @type {any} */ state, /** @type {number} */ targetMmr, /** @type {number} */ size = 2) {
    const u = me(state);
    const pool = [];
    const rk = rankedSvc();
    const rkData = state?.rlcCore?.plugins?.ranked?.data;
    const worldSnap = rk && typeof rk.getWorldSnapshot === "function" ? safe("worldSnap", () => rk.getWorldSnapshot(state, size === 3 ? 3 : 2), null) : null;
    const where = places(state);
    const here = u ? where(u) : "eu";
    const guestRand = ctx.career.rand(`rtour:guests:${state.currentDate}`);
    // now and then one or two from another region farm a title here
    let guests = guestRand() < 0.15 ? 1 + Math.floor(guestRand() * 2) : 0;
    const clubs = new Map((state.teams || []).map((/** @type {any} */ t) => [t && t.id, t]));

    // 1) Career pros (with independent realistic tournament MMR variance!)
    for (const p of state.players || []) {
      if (!p || p.retired || (u && p.id === u.id) || p.rlcCoop) continue;
      if (where(p) !== here && !(guests > 0 && Number(p.rating) >= 80 && guestRand() < 0.02 && guests--)) continue;
      const club = clubs.get(p.teamId);
      const baseMmr = (worldSnap?.proMmr && worldSnap.proMmr[p.id]) || R.skillOfRating(Number(p.rating) || 62, 2);
      // Realistic tourney MMR independence: some pros barely play tourneys (-180), grinders sit higher (+90)
      const shift = ((M.hash32(`ptm:${p.id}:${state.season || 1}`) % 270) - 180);
      pool.push({
        key: `p${p.id}`,
        kind: "p",
        id: p.id,
        name: p.name,
        tournMmr: Math.round(R.clamp(baseMmr + shift, 600, 2350)),
        real: Math.round(baseMmr),
        ...(club && !club.rlcFreeAgent && !club.national ? { club: club.id, tag: String(club.abbrev || club.tag || club.name || "").slice(0, 12) } : {}),
        isPro: true,
        isCreator: false,
      });
    }

    // 2) Scene creators (from ctx.career.creators)
    const creatorsRaw = safe("creators", () => (typeof ctx.career.creators?.list === "function" ? ctx.career.creators.list() : ctx.career.creators?.list), []);
    const creators = Array.isArray(creatorsRaw) ? creatorsRaw : [];
    for (const c of creators) {
      if (!c || !c.name) continue;
      const cMmr = Number(c.mmr) || (c.tier != null ? R.mmrOfTier(c.tier, 2) : 1450 + (M.hash32(c.name) % 420));
      pool.push({
        key: `c:${c.id || c.name}`,
        kind: "c",
        id: c.id || c.name,
        name: c.name,
        tournMmr: Math.round(R.clamp(cMmr, 800, 2200)),
        isPro: false,
        isCreator: true,
      });
    }

    // 3) Ranked world random players near targetMmr
    if (worldSnap && Array.isArray(worldSnap.randoms)) {
      for (const r of worldSnap.randoms) {
        if (!r || !r.name) continue;
        pool.push({
          key: `r${r.id}`,
          kind: "r",
          id: r.id,
          name: r.name,
          tournMmr: Math.round(R.clamp((Number(r.mmr) || targetMmr) - M.skew(M.makeRand(`skew:${r.id}:${state.season || 1}`)), 180, 2600)),
          real: Math.round(Number(r.mmr) || targetMmr),
          isPro: false,
          isCreator: false,
        });
      }
    }
    void rkData;
    return pool;
  }

  // ------------------------------------------------------------------ Start Bracket Strictly at XX:00

  /** the friend behind a player of the party: without it the reward of the tournament never went to their own career */
  function friendId(/** @type {any} */ pid) {
    const cs = coopSvc();
    const f = cs && typeof cs.friendOfPlayer === "function" ? safe("friend", () => cs.friendOfPlayer(pid), null) : null;
    return f && f.id ? { peerId: f.id } : {};
  }

  function startTournamentBracket(/** @type {any} */ state, /** @type {{ nowMs?: number, forceForTest?: boolean, instant?: boolean }} */ opts = {}) {
    const d = data(state);
    const u = me(state);
    if (!d || !u || !d.registration) return { ok: false, error: "not-registered" };
    const clock = nowInfo(state, opts.nowMs);
    if (!opts.forceForTest && clock.nowMs < d.registration.startsAtMs) {
      const waitSec = Math.ceil((d.registration.startsAtMs - clock.nowMs) / 1000);
      return { ok: false, error: "too-early", waitSec, message: tr({ en: `Tournament starts strictly at ${d.registration.clock} (${waitSec}s left).`, ru: `Турнир стартует строго в ${d.registration.clock} (осталось ${waitSec}с).`, de: `Turnier startet genau um ${d.registration.clock}.` }) };
    }
    ensureSeeded(state, d);
    const seasonNum = currentSeasonNum(state, d);
    const reg = d.registration;
    if (!opts.forceForTest && clock.nowMs > reg.startsAtMs + JOIN_WINDOW_MS) {
      forfeitActiveBracket(state, "missed_slot", reg);
      return { ok: false, error: "expired", message: tr({ en: "Join window expired (30 min) — Round 1 forfeit recorded. Register for the next XX:00 slot.", ru: "Окно входа (30 мин) истекло — засчитано тех. поражение в 1 раунде. Зарегистрируйся на следующий слот.", de: "Beitrittszeit (30 Min.) abgelaufen – Niederlage gewertet." }) };
    }
    const mode = M.MODES[/** @type {keyof typeof M.MODES} */ (reg.modeId)] || M.MODES["3v3"];
    const apart = [...(peerRegs.get(reg.slotId)?.values() || [])].filter((r) => r.separateTeam);
    const partyMates = getPartyMates(state)
      .filter((m) => !(m.coop && apart.some((r) => (r.pid != null ? r.pid === m.id : String(r.name).toLowerCase() === String(m.name).toLowerCase()))))
      .slice(0, mode.teamSize - 1);
    const userPlayers = [
      { key: `p${u.id}`, kind: "p", id: u.id, name: u.name, mmr: d.tournMmr, isPro: false, isCreator: false, isHuman: true, isUser: true },
      ...partyMates.map((m) => ({ key: `p${m.id}`, kind: "p", id: m.id, name: m.name, mmr: m.mmr || d.tournMmr, isPro: !m.coop, isCreator: false, isHuman: !!m.coop, ...(m.coop ? friendId(m.id) : {}) })),
    ];

    // Independent Co-op / Multiplayer friends who registered for the SAME slot as separate teams (play AGAINST them!)
    const rivalHumanTeams = [];
    const slotMap = peerRegs.get(reg.slotId);
    if (slotMap) {
      for (const pr of slotMap.values()) {
        if (pr.pid != null && userPlayers.some((x) => x.id === pr.pid)) continue;
        if (!pr.separateTeam && userPlayers.length < mode.teamSize) {
          userPlayers.push({ key: `p${pr.pid ?? pr.peerId}`, kind: "p", id: pr.pid, name: pr.name, mmr: pr.mmr, isPro: false, isCreator: false, isHuman: true, peerId: pr.peerId });
        } else if (pr.separateTeam) {
          rivalHumanTeams.push({
            name: "",
            ownerPeerId: pr.peerId,
            ownerPid: pr.pid,
            players: [{ key: `p${pr.pid ?? pr.peerId}`, kind: "p", id: pr.pid, name: pr.name, mmr: pr.mmr, isPro: false, isCreator: false, isHuman: true, peerId: pr.peerId }],
          });
        }
      }
    }

    const partyMmr = Math.round(R.avg(userPlayers.map((p) => p.mmr || d.tournMmr)));
    const pool = buildWorldPool(state, partyMmr, mode.teamSize);
    const bracket = M.generateBracket({
      slotId: reg.slotId,
      mode,
      // a full party has its own name, strangers get one from the game
      userTeam: { name: userPlayers.length === mode.teamSize && userPlayers.every((p) => p.isHuman) ? M.NAMES.typed(setting("teamName", state)) : "", players: userPlayers },
      rivalHumanTeams,
      poolPlayers: pool,
      targetMmr: partyMmr,
      seed: `${state.currentDate}:${d.tournGames}`,
    });
    // Freeze season number & 30-min real-time join window at kickoff!
    bracket.seasonNum = seasonNum;
    bracket.startedAtMs = reg.startsAtMs || clock.nowMs;
    bracket.joinDeadlineMs = (reg.startsAtMs || clock.nowMs) + JOIN_WINDOW_MS;
    bracket.joinedOnce = false;
    // started by hand: it waits for the player, there is no window to miss
    if (opts.instant) Object.assign(bracket, { instant: true, joinedOnce: true, joinDeadlineMs: 0 });

    d.activeBracket = bracket;
    d.registration = null;
    d.activeMatch = null;
    broadcastSync(state);
    saveQuietly();
    // Alert player even if currently inside Freeplay / Training in Rocket League!
    safe("rl notice start", () => {
      if (!opts.instant && ctx.rl && typeof ctx.rl.notice === "function") {
        ctx.rl.notice(
          tr({
            en: `Ranked Tournament STARTED (${tr(mode.label)})! Open Ranked → Join the Match within 30 min.`,
            ru: `Ранкед-турнир НАЧАЛСЯ (${tr(mode.label)})! Открой Ranked → Войти в матч (30 мин).`,
            de: `Ranked-Turnier GESTARTET (${tr(mode.label)})! Öffne Ranked → Match beitreten (30 Min.).`,
          })
        );
      }
    }, null);
    ctx.ui.push("started", { slotId: bracket.slotId, modeId: bracket.modeId, label: tr(mode.label), instant: !!opts.instant, joinDeadlineMs: bracket.joinDeadlineMs });
    return { ok: true, bracket };
  }

  // ------------------------------------------------------------------ Live RL Match Hooks (Solo + Heatseeker + Co-op)

  function isTourneyFx(/** @type {any} */ fx) {
    return !!(fx && fx.rlcTourney);
  }

  function installLiveHooks() {
    if (liveHooksOff) return true;
    const offs = [];
    const any = { anyCareer: true };
    const top = { anyCareer: true, priority: SKIP_PRIORITY };

    // Resolve synthetic ghost players for tournament opponents/teammates
    offs.push(
      ctx.hooks.around("league:playerById", (next, s, id, ...rest) => {
        const r = next(s, id, ...rest);
        if (r || !(Number(id) >= 1000000)) return r;
        return activeGhosts.get(Number(id)) || r;
      }, any)
    );

    // Stats sink: tournament matches never pollute RLCS club stats or form
    offs.push(
      ctx.hooks.around("league:withIntlStats", (next, s, fx, lineups, fn, ...rest) => {
        if (!isTourneyFx(fx)) return next(s, fx, lineups, fn, ...rest);
        const swapped = [];
        const byId = league("playerById");
        for (const id of new Set([].concat(...(lineups || [])))) {
          const p = byId ? byId(s, id) : (s.players || []).find((x) => x && x.id === id);
          if (!p) continue;
          swapped.push([p, p.season]);
          p.season = { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 };
        }
        inTourneyStats++;
        try { return fn(); } finally {
          inTourneyStats--;
          for (const [p, old] of swapped) p.season = old;
        }
      }, any)
    );

    offs.push(ctx.hooks.around("league:applySeriesResult", (next, ...a) => (inTourneyStats > 0 ? undefined : next(...a)), top));
    offs.push(ctx.hooks.around("league:adjustUserStrength", (next, ...a) => (inTourneyStats > 0 ? undefined : next(...a)), top));
    offs.push(ctx.hooks.around("league:socialAfterMatch", (next, s, rand, fx, ...a) => (isTourneyFx(fx) ? undefined : next(s, rand, fx, ...a)), top));
    offs.push(ctx.hooks.around("league:openUserPostPrompt", (next, s, rand, fx, ...a) => (isTourneyFx(fx) ? undefined : next(s, rand, fx, ...a)), top));
    offs.push(
      ctx.hooks.around("league:nextUserSeries", (next, s, rand, fid, ...a) => {
        const fx = (s?.fixtures || []).find((f) => f && f.id === fid);
        return isTourneyFx(fx) ? null : next(s, rand, fid, ...a);
      }, top)
    );

    // Exact per-bot difficulty from Tournament MMR (uses effRating so pro form never stacks on top of Tournament MMR!)
    if (ctx.hooks.has("main:botTomlFor")) {
      offs.push(
        ctx.hooks.around("main:botTomlFor", (next, player, points, ...rest) => {
          const s = ctx.game.state();
          const fx = s && s.pendingMatch != null ? (s.fixtures || []).find((f) => f && f.id === s.pendingMatch) : null;
          const want = isTourneyFx(fx) && player ? fx.rlcTourney.bots?.[player.id] : null;
          if (!Number.isFinite(want)) return next(player, points, ...rest);
          const effFn = league("effRating");
          const cur = (effFn ? Number(effFn(player)) : NaN) || Number(player.rating) || 65;
          return next(player, (Number(points) || 0) + (want - cur), ...rest);
        }, any)
      );
    }

    // Scorebug banner: "2V2 HEATSEEKER TOURNAMENT · SEMIFINALS"
    if (ctx.hooks.has("main:scoreBugSpec")) {
      offs.push(
        ctx.hooks.after("main:scoreBugSpec", (spec, args) => {
          const fx = args && args[0];
          if (!isTourneyFx(fx) || !spec) return spec;
          return {
            ...spec,
            style: "regional",
            header: [fx.rlcTourney.banner || "RANKED TOURNAMENT", fx.rlcTourney.roundLabel || ""].filter(Boolean),
            left: { ...(spec.left || {}), name: fx.rlcTourney.teamName || "YOU", abbrev: "YOU", logoPath: null, color: "#2f74d8" },
            right: { ...(spec.right || {}), name: fx.rlcTourney.oppName || "OPP", abbrev: "OPP", logoPath: null, color: "#e07b2c" },
          };
        }, any)
      );
    }

    if (ctx.hooks.has("main:raiseCurtain")) {
      offs.push(ctx.hooks.around("main:raiseCurtain", (next, fx, kind, ...a) => (isTourneyFx(fx) && (kind === "game" || kind === "series") ? Promise.resolve() : next(fx, kind, ...a)), top));
    }

    // Heatseeker launcher hook: swaps RLBot starter to rlbot/heatseeker_match.py ONLY for Heatseeker tournament fixtures!
    if (ctx.hooks.has("main:launchBotMatch")) {
      offs.push(
        ctx.hooks.around("main:launchBotMatch", (next, file, ...rest) => {
          const s = ctx.game.state();
          const fx = s && s.pendingMatch != null ? (s.fixtures || []).find((f) => f && f.id === s.pendingMatch) : null;
          if (!isTourneyFx(fx) || fx.rlcTourney.gameMode !== "Heatseeker") {
            // Clean up any stale Heatseeker keys on shared spec file for non-Heatseeker matches!
            safe("cleanSpec", () => {
              if (file && fs.existsSync(String(file))) {
                const sp = JSON.parse(fs.readFileSync(String(file), "utf8"));
                if ("rlcTourneyGameMode" in sp || "rlcRlbotDir" in sp) {
                  delete sp.rlcTourneyGameMode;
                  delete sp.rlcRlbotDir;
                  fs.writeFileSync(String(file), JSON.stringify(sp, null, 1));
                }
              }
            }, null);
            return next(file, ...rest);
          }
          const paths = safe("paths", () => ctx.game.get("main", "paths"), null);
          if (!paths || typeof paths.startMatch !== "string" || !fs.existsSync(HEATSEEKER_SCRIPT)) return next(file, ...rest);
          try {
            const spec = JSON.parse(fs.readFileSync(String(file), "utf8"));
            spec.rlcTourneyGameMode = "Heatseeker";
            spec.rlcRlbotDir = path.dirname(paths.startMatch);
            fs.writeFileSync(String(file), JSON.stringify(spec, null, 1));
          } catch (e) {
            ctx.log.warn("heatseeker spec inject failed:", e);
            return next(file, ...rest);
          }
          const orig = paths.startMatch;
          paths.startMatch = HEATSEEKER_SCRIPT;
          try { return next(file, ...rest); } finally { paths.startMatch = orig; }
        }, any)
      );
    }

    // Capture live match completion!
    offs.push(
      ctx.hooks.after("league:applyUserResult", (r, args) => {
        const s = args[0];
        const fx = args[1];
        if (isTourneyFx(fx) && fx.played && !fx.rlcTourney.done) {
          fx.rlcTourney.done = true;
          const g = (fx.games || [])[0] || {};
          const uG = Number(g.homeGoals) || 0;
          const oG = Number(g.awayGoals) || 0;
          safe("finishTourneyLive", () => resolveMatchGame(s, fx.rlcTourney.matchId, { userGoals: uG, oppGoals: oG, ot: !!g.overtime, how: "rl" }));
          // Purge temporary fixture cleanly
          const later = typeof queueMicrotask === "function" ? queueMicrotask : (f) => Promise.resolve().then(f);
          later(() => safe("purgeFx", () => {
            if (Array.isArray(s.fixtures)) s.fixtures = s.fixtures.filter((x) => x && x.id !== fx.id);
            saveQuietly();
          }));
        }
        return r;
      }, any)
    );

    liveHooksOff = offs;
    return true;
  }

  function uninstallLiveHooks() {
    if (!liveHooksOff) return;
    for (const off of liveHooksOff) safe("unhook", off, null);
    liveHooksOff = null;
    activeGhosts.clear();
  }

  /** Play the current round's match (in Rocket League — Solo RLBot or Co-op Multiplayer!) */
  let soloStartedAt = 0;
  function playRoundMatch(/** @type {any} */ state, /** @type {{ how?: "rl"|"sim" }} */ q = {}) {
    const d = data(state);
    const u = me(state);
    // in a friend's party the bracket is theirs: they start the matches, for us too
    if (d && u && !d.activeBracket && nowInfo(state).isGuest && guestSync?.activeBracket) return { ok: false, error: "host", message: tr({ en: `${guestSync.hostName || "Your friend"} starts the matches of this tournament.`, ru: `Матчи этого турнира запускает ${guestSync.hostName || "твой друг"}.`, de: `${guestSync.hostName || "Dein Freund"} startet die Matches dieses Turniers.` }) };
    if (!d || !u || !d.activeBracket) return { ok: false, error: "no-bracket" };
    const b = d.activeBracket;
    const match = M.findUserMatch(b);
    if (!match) return { ok: false, error: "no-match", message: tr({ en: "No active match left in this bracket.", ru: "В этой сетке не осталось активных матчей.", de: "Kein aktives Match im Bracket." }) };

    const userIsA = match.aId === b.userTeamId;
    const myTeam = b.teams[b.userTeamId];
    const oppTeam = b.teams[userIsA ? match.bId : match.aId];
    if (!myTeam || !oppTeam) return { ok: false, error: "invalid-match" };

    const humanMates = myTeam.players.filter((p) => p.isHuman && !p.isUser && p.id != null);
    const humanOpps = oppTeam.players.filter((p) => p.isHuman && p.id != null);
    const hasCoopHumans = humanMates.length > 0 || humanOpps.length > 0;

    if (q.how === "sim") {
      if (hasCoopHumans) {
        return { ok: false, error: "coop-no-sim", message: tr({ en: "Co-op / Multiplayer tournament matches must be played in Rocket League.", ru: "Кооп / мультиплеер матчи турнира играются в Rocket League.", de: "Co-op-Turnierspiele müssen in Rocket League gespielt werden." }) };
      }
      b.joinedOnce = true;
      const rand = ctx.career.rand(`rtour:sim:${b.slotId}:r${b.round}:g${match.games.length}`);
      const g = M.simSingleGame(myTeam, oppTeam, b.heatseeker, rand);
      return resolveMatchGame(state, match.id, { userGoals: g.a, oppGoals: g.b, ot: g.ot, how: "sim" });
    }

    // Play LIVE in Rocket League!
    if (ctx.game.matchRunning()) return { ok: false, error: "match-running", message: tr({ en: "Another match is already running.", ru: "Другой матч уже запущен.", de: "Ein anderes Match läuft bereits." }) };
    b.joinedOnce = true;

    const rk = rankedSvc();
    const top = (rk && typeof rk.topAnchor === "function" ? safe("topAnchor", () => rk.topAnchor(state, b.teamSize), null) : null) || { mmr: 2200, rating: 90, top: "compact" };
    // as in ranked, without a floor: below 40 every Bronze to Gold bot played alike
    // (what they play like is their ranked MMR in this mode, not what they reached in tournaments)
    const botRatingOf = (/** @type {any} */ p) => Math.round(R.botRatingFor(p.real || p.mmr || b.targetMmr, b.teamSize, top, top.top) * 10) / 10;
    /** a made-up player's own rating stays one the game knows; the rest goes on top as points */
    const bodyRating = (/** @type {number} */ want) => Math.round(R.clamp(want, 40, 99));
    const eff = league("effRating");
    /** what is on top of how strong the player is today (rating and form, as in ranked), so nobody's form counts twice */
    const pointsOf = (/** @type {any} */ pl, /** @type {number} */ want) => Math.round((want - ((typeof eff === "function" ? Number(safe("rating", () => eff(pl), NaN)) : NaN) || Number(pl.rating) || want)) * 10) / 10;

    // Co-op / Multiplayer live launch (with friends on your team AND/OR against friends on the opposing team!)
    if (hasCoopHumans) {
      const cs = coopSvc();
      const carFor = mainFn("botCarFor");
      if (!cs || typeof cs.startMatch !== "function" || !carFor) {
        return { ok: false, error: "coop-unavailable", message: tr({ en: "Co-op match service is unavailable right now.", ru: "Сервис кооп-матчей сейчас недоступен.", de: "Co-op-Service nicht verfügbar." }) };
      }
      const engine = safe("engine", () => ctx.game.get("main", "engine"), null);
      const diff = engine ? { ...engine.difficultyOf(state), botSystem: engine.botSystemOf(state).id, rlcRanked: true } : { rlcRanked: true };
      // every bot's rank: the lower ranks play with Rocket League's own bots (bot-tuning, lowRanked)
      if (b.gameMode !== "Heatseeker")
        /** @type {any} */ (diff).rlcRanks = Object.fromEntries([...myTeam.players, ...oppTeam.players].filter((p) => !p.isUser && !p.isHuman).map((p) => [p.id, M.tourneyRankOf(Number(p.real) || Number(p.mmr) || b.targetMmr).i]));
      const homeClub = (state.teams || []).find((t) => t && t.id === state.userTeamId) || (state.teams || [])[0];
      const awayClub = (state.teams || []).find((t) => t && t.id !== homeClub?.id && !t.national) || homeClub;
      const friends = [];
      const cars = [];
      const pids = [];
      for (const p of humanMates) {
        const f = safe("fop", () => cs.friendOfPlayer(p.id), null);
        if (f) friends.push({ id: f.id, pid: p.id, name: f.name || p.name, team: 0 });
      }
      for (const p of humanOpps) {
        const f = safe("fop", () => cs.friendOfPlayer(p.id), null);
        if (f) friends.push({ id: f.id, pid: p.id, name: f.name || p.name, team: 1 });
      }
      let seat0 = 1;
      for (const p of myTeam.players) {
        if (p.isUser || p.isHuman) continue;
        const want = botRatingOf(p);
        const plObj = (state.players || []).find((x) => x && x.id === p.id) || { id: p.id, name: p.name, rating: bodyRating(want), age: 20 };
        const car = carFor(plObj, 0, pointsOf(plObj, want), homeClub, true, diff, seat0++, 0);
        if (car) cars.push({ ...car, name: String(p.name).slice(0, 32) });
        if (Number.isInteger(Number(p.id))) pids.push(Number(p.id));
      }
      let seat1 = 0;
      for (const p of oppTeam.players) {
        if (p.isHuman) continue;
        const want = botRatingOf(p);
        const plObj = (state.players || []).find((x) => x && x.id === p.id) || { id: p.id, name: p.name, rating: bodyRating(want), age: 20 };
        const car = carFor(plObj, 1, pointsOf(plObj, want), awayClub, false, diff, seat1++, 0);
        if (car) cars.push({ ...car, name: String(p.name).slice(0, 32) });
        if (Number.isInteger(Number(p.id))) pids.push(Number(p.id));
      }

      const mid = `rtour:${b.slotId}:${match.id}:g${match.games.length + 1}`;
      const rDef = M.ROUNDS[b.round] || M.ROUNDS[0];
      const label = `${tr(M.MODES[b.modeId]?.label || b.modeId)} · ${tr(rDef.label)}`;
      d.activeMatch = { id: mid, matchId: match.id, mode: b.teamSize, gameMode: b.gameMode, coop: true, startedAt: Date.now() };
      // the opponents may give up here too (career-settings asks the setting and tells our BakkesMod plugin); not with a
      // friend among them, and not in Heatseeker, where goals come fast
      if (!humanOpps.length && !b.heatseeker) ctx.events.emit("forfeits:coop", { id: mid, mode: b.teamSize, players: oppTeam.players.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, rating: botRatingOf(p) })) });
      // the scoreboard of this match (a start with friends has no fixture, so nobody sent one), and the length for ranked
      safe("coop board", () => {
        const bm = ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null;
        const event = `${tr(M.MODES[b.modeId]?.label || b.modeId)} · ${tr({ en: "Tournament", ru: "Турнир", de: "Turnier" })}`;
        if (bm && typeof bm.sendRankedBoard === "function") bm.sendRankedBoard({ mode: b.teamSize, people: [], side: { event, round: tr(rDef.label), my: myTeam.name, opp: oppTeam.name } });
      }, null);
      const cs2 = ctx.services.has("career-settings") ? ctx.services.get("career-settings") : null;
      const seconds = (cs2 && typeof cs2.togetherSeconds === "function" && safe("match length", () => cs2.togetherSeconds({ rlcSide: true }, null), 0)) || 300;
      const tags = b.heatseeker ? "Heatseeker,UnlimitedBooster,Max7" : undefined;
      Promise.resolve(cs.startMatch({
        id: mid,
        mode: b.teamSize,
        kind: "ranked",
        label,
        friends,
        cars,
        seconds,
        pids,
        blueName: myTeam.name,
        orangeName: oppTeam.name,
        ...(tags ? { tags, mutators: { boost: "unlimited", goals: "7" } } : {}),
      }))
        .then((res) => {
          if (res && res.ok === false) {
            ctx.log.warn("ranked-tournaments coop start refused:", res.why || res.error);
            d.activeMatch = null;
            ctx.ui.push("updated", { coopFailed: true });
          }
        })
        .catch((e) => {
          ctx.log.warn("ranked-tournaments coop start failed:", e);
          d.activeMatch = null;
          ctx.ui.push("updated", { coopFailed: true });
        });
      return { ok: true, started: true, coop: true, matchId: mid };
    }

    // Solo live launch via hub's playMatch + our Heatseeker/Bot hooks!
    const play = mainFn("playMatch");
    if (!play) return { ok: false, error: "no-rl", message: tr({ en: "Rocket League launcher unavailable — try Simulate.", ru: "Запуск Rocket League недоступен — попробуй симуляцию.", de: "Rocket League Starter nicht verfügbar." }) };

    installLiveHooks();
    activeGhosts.clear();
    const bots = {};
    const tiers = {};
    /** @type {any[]} */
    const ghosts = []; // (a list, as every match with made-up players has it: titles and Set result read it)
    const meta = {};
    const regPlayer = (/** @type {any} */ p, /** @type {number} */ idx) => {
      const want = botRatingOf(p);
      const pMmr = Math.round(Number(p.real) || Number(p.mmr) || b.targetMmr); // (their title tells who they are in ranked)
      const real = (state.players || []).find((x) => x && x.id === p.id);
      if (real) {
        bots[real.id] = want;
        tiers[real.id] = M.tourneyRankOf(pMmr).i;
        meta[real.id] = { mmr: pMmr, peakMmr: pMmr + 45 };
        return real.id;
      }
      const gid = 2800000 + ((M.hash32(`${b.slotId}:${match.id}:${idx}:${p.name}`) % 800000));
      bots[gid] = want;
      tiers[gid] = M.tourneyRankOf(pMmr).i;
      meta[gid] = { mmr: pMmr, peakMmr: pMmr + 45 };
      const gObj = { id: gid, name: String(p.name || "Player").slice(0, 20), rating: bodyRating(want), age: 20, career: {}, season: {} };
      ghosts.push(gObj);
      activeGhosts.set(gid, gObj);
      return gid;
    };

    const mateIds = myTeam.players.filter((p) => !p.isUser).map((p, i) => regPlayer(p, i + 1));
    const oppIds = oppTeam.players.map((p, i) => regPlayer(p, i + 10));
    const home = (state.teams || []).find((t) => t && t.id === state.userTeamId) || (state.teams || [])[0];
    const away = (state.teams || []).find((t) => t && t.id !== home?.id && !t.national && !t.duelSide) || { id: -9001, name: oppTeam.name };
    if (!home) return { ok: false, error: "club" };

    const fid = state.nextId++;
    const rDef = M.ROUNDS[b.round] || M.ROUNDS[0];
    const modeTitle = String(M.MODES[b.modeId]?.label?.en || b.modeId).toUpperCase();
    const fx = {
      id: fid,
      kickoff: true,
      teamSize: b.teamSize,
      lineups: { [home.id]: [u.id, ...mateIds], [away.id]: oppIds },
      homeId: home.id,
      awayId: away.id,
      date: state.currentDate,
      played: false,
      overtime: false,
      userPlayed: false,
      bestOf: 1,
      games: [],
      homeWins: 0,
      awayWins: 0,
      homeGoals: 0,
      awayGoals: 0,
      scorerIds: [],
      assistIds: [],
      stage: "ranked",
      mode: "ranked",
      round: b.round,
      rlcTourney: {
        id: `${b.slotId}:${match.id}`,
        matchId: match.id,
        gameMode: b.gameMode,
        banner: `${modeTitle} TOURNAMENT`,
        roundLabel: String(rDef.short || "R32"),
        teamName: myTeam.name,
        oppName: oppTeam.name,
        bots,
        tiers,
        ghosts,
        myMmr: Math.round(d.tournMmr),
        meta,
        done: false,
      },
      // what the scoreboard, the casters and the stream call it: the two clubs of the fixture only stand in
      rlcSide: { event: `${tr(M.MODES[b.modeId]?.label || b.modeId)} · ${tr({ en: "Tournament", ru: "Турнир", de: "Turnier" })}`, round: tr(rDef.label), my: myTeam.name, opp: oppTeam.name, mine: [u.name, ...myTeam.players.filter((p) => !p.isUser).map((p) => p.name)], theirs: oppTeam.players.map((p) => p.name) },
    };
    state.fixtures.push(fx);
    d.activeMatch = { id: fx.rlcTourney.id, matchId: match.id, fixtureId: fid, mode: b.teamSize, gameMode: b.gameMode, coop: false, startedAt: Date.now() };
    const cleanupFailedSolo = () => {
      if (Array.isArray(state.fixtures)) state.fixtures = state.fixtures.filter((x) => x && x.id !== fid);
      d.activeMatch = null;
      uninstallLiveHooks();
    };
    try {
      soloStartedAt = Date.now();
      const r = play(fid, false);
      if (r && typeof r.then === "function") {
        r.catch((e) => {
          ctx.log.warn("tourney playMatch rejected:", e);
          cleanupFailedSolo();
          ctx.ui.push("updated", { matchFailed: true });
        });
      }
    } catch (e) {
      cleanupFailedSolo();
      return { ok: false, error: "launch-failed", message: String(e?.message || e) };
    }
    return { ok: true, started: true, fixtureId: fid, gameMode: b.gameMode };
  }

  // Cleanup orphaned tournament fixtures/hooks if RL match aborted/crashed or career switched!
  function purgeOrphanTourneyFixtures(/** @type {any} */ state) {
    if (!state) return;
    if (Array.isArray(state.fixtures)) {
      state.fixtures = state.fixtures.filter((f) => !(f && f.rlcTourney && (!f.played || f.rlcTourney.done)));
    }
    const d = data(state);
    if (d && d.activeMatch) d.activeMatch = null;
    uninstallLiveHooks();
  }
  // somebody gave up and the game recorded no result (as in ranked): it counts with our BakkesMod plugin's score
  /** @type {any} */
  let gaveUp = null; // the plugin's last report { match, team, score }
  /** @type {any} */
  let gaveUpWait = null;
  const GAVE_UP_MS = 2000; // the plugin's events are read every 0.8 s
  /** the solo match that is open, its fixture not played @param {any} s */
  const openSolo = (s) => {
    const d = data(s);
    if (!s || !d || !d.activeMatch || d.activeMatch.coop) return null;
    return (s.fixtures || []).find((/** @type {any} */ f) => isTourneyFx(f) && f.id === d.activeMatch.fixtureId && !f.played) || null;
  };
  function countGaveUp(/** @type {any} */ s) {
    const fx = openSolo(s);
    if (!fx || !gaveUp || gaveUp.match !== fx.id || !Array.isArray(gaveUp.score) || s.pendingMatch != null) return false;
    const [mine, theirs] = gaveUp.score.map((/** @type {any} */ n) => Math.max(0, Math.round(Number(n) || 0)));
    if (gaveUp.team === "orange" ? mine <= theirs : theirs <= mine) return false; // (only a side that is behind can)
    ctx.log.info(`ranked tournament: ${gaveUp.team === "orange" ? "the opponents" : "you"} gave up and the game recorded no result: counted ${mine}:${theirs} (fixture ${fx.id})`);
    const id = fx.rlcTourney.matchId;
    fx.rlcTourney.done = true;
    gaveUp = null;
    resolveMatchGame(s, id, { userGoals: mine, oppGoals: theirs, how: "rl" });
    purgeOrphanTourneyFixtures(s);
    saveQuietly();
    return true;
  }
  const dropWait = () => {
    if (gaveUpWait) clearTimeout(gaveUpWait);
    gaveUpWait = null;
  };
  ctx.events.on("bm:forfeit", (/** @type {any} */ ev) => {
    if (!ev || ev.match == null) return;
    gaveUp = { match: Number(ev.match), team: ev.team, score: ev.score };
    if (gaveUpWait && countGaveUp(ctx.game.state())) dropWait();
  });
  ctx.events.on("game:match-finished", (/** @type {any} */ ev) => {
    const s = ev?.state || ctx.game.state();
    const d = data(s);
    if (!s || !d || !d.activeMatch || d.activeMatch.coop) return;
    if (ev && ev.ok === false) {
      if (countGaveUp(s)) return;
      const fx = openSolo(s);
      const failed = () => {
        gaveUpWait = null;
        // (closed, another career or another match since then: nothing of it is ours to clear)
        if (ctx.game.state() !== s || (fx && openSolo(s) !== fx)) return;
        if (countGaveUp(s)) return;
        purgeOrphanTourneyFixtures(s);
        ctx.ui.push("updated", { matchAborted: true });
      };
      dropWait();
      if (!fx) return failed();
      gaveUpWait = setTimeout(failed, GAVE_UP_MS);
      if (typeof gaveUpWait.unref === "function") gaveUpWait.unref();
    }
  });
  ctx.events.on("coop:failed", () => {
    const s = ctx.game.state();
    const d = data(s);
    if (d && d.activeMatch && d.activeMatch.coop) {
      d.activeMatch = null;
      ctx.ui.push("updated", { coopFailed: true });
    }
  });
  ctx.events.on("game:career-loaded", (/** @type {any} */ ev) => {
    peerRegs.clear(), rivals.clear(), (asRival = false);
    guestSync = null;
    purgeOrphanTourneyFixtures(ev?.state || ctx.game.state());
  });
  ctx.events.on("game:career-closed", () => {
    dropWait();
    peerRegs.clear();
    guestSync = null;
    uninstallLiveHooks();
  });

  // Capture Co-op tournament match result
  ctx.events.on("coop:result", (/** @type {any} */ ev) => {
    const state = ctx.game.state();
    const d = data(state);
    if (!state || !d || !d.activeMatch || !d.activeMatch.coop || !ev || ev.match !== d.activeMatch.id) return;
    const score = Array.isArray(ev.score) ? ev.score : [Number(ev.blue) || 0, Number(ev.orange) || 0];
    safe("coopTourneyResult", () => resolveMatchGame(state, d.activeMatch.matchId, { userGoals: score[0], oppGoals: score[1], ot: !!ev.ot, how: "coop" }));
  });

  // ------------------------------------------------------------------ Resolve Game, Series, Independent MMR, Titles & Fallout

  function resolveMatchGame(/** @type {any} */ state, /** @type {string} */ matchId, /** @type {{ userGoals: number, oppGoals: number, ot?: boolean, how?: string }} */ res) {
    const d = data(state);
    const u = me(state);
    if (!d || !u || !d.activeBracket) return { ok: false, error: "no-bracket" };
    const b = d.activeBracket;
    const match = (b.rounds[b.round] || []).find((m) => m.id === matchId);
    if (!match) return { ok: false, error: "match-not-found" };

    const userIsA = match.aId === b.userTeamId;
    const aGoals = userIsA ? res.userGoals : res.oppGoals;
    const bGoals = userIsA ? res.oppGoals : res.userGoals;
    const oppTeam = b.teams[userIsA ? match.bId : match.aId];
    const myTeam = b.teams[b.userTeamId];

    const out = M.recordGameResult(b, matchId, { aGoals, bGoals, ot: !!res.ot }, `${state.currentDate}:${d.tournGames}`);
    d.activeMatch = null;
    if (!out.ok) return out;
    if (res.how !== "sim") b.real = [...(b.real || []), res.userGoals > res.oppGoals]; // what was really played of it, won or lost

    let mmrDelta = 0;
    const applyMmr = !b.heatseeker || setting("heatseekerMmr", state) === true;
    if (out.seriesFinished) {
      // out in the first round: a second chance on the same day
      if (b.instant && !out.userWonSeries && match.round === 0) dayOf(state, d), (d.day.second = true);
      d.tournGames++;
      if (out.userWonSeries) d.tournWins++;
      if (applyMmr && oppTeam && myTeam) {
        mmrDelta = M.tourneyMmrDelta(myTeam.mmr, oppTeam.mmr, out.userWonSeries, d.tournUncertainty);
        d.tournMmr = Math.round(R.clamp(d.tournMmr + mmrDelta, 0, 3200));
        d.tournPeakMmr = Math.max(d.tournPeakMmr || 0, d.tournMmr);
        d.tournUncertainty = Math.max(0.08, (d.tournUncertainty || 0.35) * 0.88);
        myTeam.mmr = Math.round(myTeam.mmr + mmrDelta * 0.5);
        b.mmrDeltaTotal = (b.mmrDeltaTotal || 0) + mmrDelta;
      }
    }

    let awardedTitles = [];
    let fallout = null;
    if (out.tournamentDone) {
      const seasonNum = Number(b.seasonNum) || currentSeasonNum(state, d);
      const rankAtStart = b.rankInfo || M.tourneyRankOf(d.tournMmr);
      const famKey = rankAtStart.family || M.familyOfTier(rankAtStart.i).family;
      if (!d.seasonWins[seasonNum]) d.seasonWins[seasonNum] = { sslDominant: 0 };

      const daysSince = (iso) => {
        const s = syncSvc();
        return iso && s ? s.model.daysBetween(iso, state.currentDate || "2026-10-01") : 999;
      };
      fallout = M.evaluateTournamentFallout({
        bracket: b,
        seasonSslWins: Number(d.seasonWins[seasonNum].ssl) || 0,
        seasonSslDominantWins: Number(d.seasonWins[seasonNum].sslDominant) || 0,
        daysSinceLastCollab: daysSince(d.lastCollabDate),
        daysSinceLastOrgInterest: daysSince(d.lastOrgInterestDate),
        rand: ctx.career.rand(`rtour:fallout:${b.slotId}:${state.currentDate}`),
      });

      if (out.userWonTournament) {
        d.tournTitlesCount = (d.tournTitlesCount || 0) + 1;
        d.seasonWins[seasonNum][famKey] = (Number(d.seasonWins[seasonNum][famKey]) || 0) + 1;
        if (fallout.dominantSslWin) {
          d.seasonWins[seasonNum].sslDominant = (Number(d.seasonWins[seasonNum].sslDominant) || 0) + 1;
        }
        const newTitles = M.tournamentTitleForWin({
          seasonNum,
          tierIdx: rankAtStart.i,
          winsAtFamilyInSeason: d.seasonWins[seasonNum][famKey],
        });
        const ts = titlesSvc();
        for (const tObj of newTitles) {
          const already = d.earnedTitles.some((x) => x.code === tObj.code);
          if (!already) {
            d.earnedTitles.unshift({ ...tObj, date: state.currentDate });
            awardedTitles.push(tObj);
          }
          if (ts && typeof ts.award === "function") {
            safe("award title", () => ts.award(state, u.id, { code: tObj.code, text: tObj.text, look: tObj.look, rank: tObj.rank, src: tObj.src }), false);
            // Also award title to winning Co-op teammates on Host save AND push rtour:reward to Guests' own careers!
            for (const pid of myTeam.humanPids || []) {
              if (pid !== u.id) safe("award coop title", () => ts.award(state, pid, { code: tObj.code, text: tObj.text, look: tObj.look, rank: tObj.rank, src: tObj.src }), false);
            }
          }
        }
        // Record in MegaPack Trophy Room (B1) if installed!
        const lp = lpSvc();
        if (lp && typeof lp.awardTrophy === "function") {
          const topT = newTitles[newTitles.length - 1];
          safe("trophy", () => lp.awardTrophy(state, { id: `rtour:${b.slotId}`, title: `${topT ? topT.text : "Ranked Tournament"} (${M.MODES[b.modeId]?.label?.en || b.modeId})`, date: state.currentDate, kind: topT?.colored ? "colored-tourney" : "tourney" }), null);
        }
        ctx.career.remember({
          type: "ranked-tournament:win",
          text: `${u.name} won a ${M.MODES[b.modeId]?.label?.en || b.modeId} Ranked Tournament (S${seasonCalled(state, seasonNum).no} ${rankAtStart.familyMeta?.display?.en || ""})`,
          players: [u.id],
          data: { seasonNum, family: famKey, colored: newTitles.some((x) => x.colored), heatseeker: b.heatseeker },
        });
      }

      // the friends in the team: their own careers count the tournament too, won or lost (a lost one never reached them)
      const cs = coopSvc();
      if (cs && typeof cs.send === "function") {
        for (const pl of myTeam.players || []) {
          if (pl.isHuman && !pl.isUser && pl.peerId) {
            safe("guest reward push", () => cs.send(pl.peerId, "rtour:reward", { slotId: b.slotId, real: b.real || [], mode: b.heatseeker ? 0 : b.teamSize, finish: b.userFinish, modeId: b.modeId, seasonNum, ...(state.historical ? { past: true } : {}), family: famKey, tierIdx: rankAtStart.i, won: !!out.userWonTournament, mmrDelta: b.mmrDeltaTotal || 0 }), null);
          }
        }
      }

      // Apply modest fame & recognition from beating Pros/Creators or deep runs
      if (fallout.followerGain > 0) {
        u.followers = (Number(u.followers) || 0) + fallout.followerGain;
      }
      if (fallout.recognitionGain > 0) {
        const rtp = state?.rlcCore?.plugins?.["road-to-pro"]?.data;
        if (rtp && typeof rtp.rep === "number") rtp.rep = Math.min(100, rtp.rep + fallout.recognitionGain);
      }

      // Rare Pro respect Y post
      if (fallout.proMention) {
        ctx.career.post({
          name: fallout.proMention.name,
          handle: cleanHandle(fallout.proMention.name),
          text: tr({
            en: `Ran into ${u.name} in the ${M.MODES[b.modeId]?.label?.en || "Ranked"} Tournament and took the L. Actually cracked, GGs.`,
            ru: `Попался на ${u.name} в Ранкед-турнире и отлетел. Очень жёстко катает, GG.`,
            de: `Gegen ${u.name} im Ranked-Turnier gespielt und verloren – richtig stark, GGs.`,
          }),
        }, state);
      }

      // Very Rare Creator Collab Invite
      if (fallout.collabOffer && !d.pendingCollab) {
        d.lastCollabDate = state.currentDate;
        d.pendingCollab = { id: `col:${b.slotId}`, ...fallout.collabOffer, date: state.currentDate };
        ctx.career.mail({
          title: tr({ en: `Creator Collab Invite from ${fallout.collabOffer.creatorName}!`, ru: `Приглашение на совместное видео от ${fallout.collabOffer.creatorName}!`, de: `Video-Collab-Einladung von ${fallout.collabOffer.creatorName}!` }),
          body: tr({
            en: `${fallout.collabOffer.creatorName} was impressed by your Ranked Tournament match and wants to film a joint video (+${fallout.collabOffer.rewardFollowers} followers, $${fallout.collabOffer.rewardCash}). Open Ranked → Tournaments to accept or decline.`,
            ru: `${fallout.collabOffer.creatorName} впечатлён вашей игрой в Ранкед-турнире и зовёт снять совместное видео (+${fallout.collabOffer.rewardFollowers} фолловеров, $${fallout.collabOffer.rewardCash}). Открой Ranked → Турниры, чтобы принять или отказаться.`,
            de: `${fallout.collabOffer.creatorName} möchte nach eurem Turniermatch ein gemeinsames Video drehen (+${fallout.collabOffer.rewardFollowers} Follower, $${fallout.collabOffer.rewardCash}).`,
          }),
        }, state);
      }

      // Dominant SSL Org Scouting Interest ("если ты без шансов выносишь SSL-турниры")
      if (fallout.orgInterest) {
        d.lastOrgInterestDate = state.currentDate;
        const scouts = (state.teams || []).filter((t) => t && !t.national && !t.rlcFreeAgent && t.id !== u.teamId);
        const scoutOrg = scouts[M.hash32(`scout:${b.slotId}`) % Math.max(1, scouts.length)];
        if (scoutOrg) {
          ctx.career.relate(`club:${scoutOrg.id}`, u.id, 14, "ssl-tourney-dominance");
          ctx.career.mail({
            title: tr({ en: `Org Scout Watch: ${scoutOrg.name}`, ru: `Интерес организации: скауты ${scoutOrg.name}!`, de: `Org-Scouting: ${scoutOrg.name}` }),
            body: tr({
              en: `Scouts from ${scoutOrg.name} noticed you dismantling SSL Ranked Tournaments without dropping maps. Keep this form up and expect serious roster talks.`,
              ru: `Скауты ${scoutOrg.name} заметили, как ты без шансов выносишь SSL-турниры. Продолжай в том же духе — интерес орг растёт!`,
              de: `Scouts von ${scoutOrg.name} haben deine Dominanz in SSL-Turnieren bemerkt.`,
            }),
          }, state);
          ctx.career.post({
            name: "ShiftPulseRL",
            handle: "ShiftPulseRL",
            kind: "rumor",
            text: tr({
              en: `SCOUTING NOTE: ${u.name} has been stomping SSL Ranked Tournaments — hearing ${scoutOrg.name} scouts have added them to their shortlist 👀`,
              ru: `ИНСАЙД: ${u.name} без шансов выносит SSL-турниры — по слухам, скауты ${scoutOrg.name} уже внесли его в шорт-лист 👀`,
              de: `SCOUTING: ${u.name} dominiert SSL-Turniere – ${scoutOrg.name} hat ihn auf dem Zettel 👀`,
            }),
          }, state);
        }
      }

      const pm = placementMetaOf(b.userFinish);
      d.history.unshift({
        slotId: b.slotId,
        date: state.currentDate,
        inGameWeek: inGameWeekOf(state.currentDate),
        season: seasonNum,
        modeId: b.modeId,
        heatseeker: b.heatseeker,
        finish: b.userFinish,
        placementOrder: pm.order,
        placementShort: pm.short,
        won: b.userWon,
        forfeited: false,
        rankTier: rankAtStart.i,
        rankShort: R.rankShort(rankAtStart),
        rankFamily: famKey,
        rankLabel: R.rankName(rankAtStart, "en", false),
        mmrDelta: b.mmrDeltaTotal || 0,
        dominant: fallout.dominantSslWin,
        awardedTitles: awardedTitles.map((x) => ({ text: x.text, look: x.look, colored: x.colored })),
      });
      if (d.history.length > 35) d.history.length = 35;
      uninstallLiveHooks();
      // (the item shop pays BoostPoints for it)
      const over = /** @type {any} */ ({ state, family: famKey, finish: b.userFinish, forfeited: false, real: b.real || [], mode: b.heatseeker ? 0 : b.teamSize });
      safe("over", () => ctx.events.emit("ranked-tournament:over", over), null);
      if (over.paid) (b.paid = over.paid), (d.history[0].bp = over.paid.total);
    }

    broadcastSync(state);
    saveQuietly();
    ctx.ui.push("updated", { matchDone: true, tournamentDone: out.tournamentDone });
    return { ok: true, ...out, mmrDelta, tournMmr: d.tournMmr, awardedTitles: awardedTitles.map((x) => titleCalled(state, x)), fallout };
  }

  function respondCollab(/** @type {any} */ state, /** @type {"accept"|"decline"} */ decision) {
    const d = data(state);
    const u = me(state);
    if (!d || !u || !d.pendingCollab) return { ok: false, error: "none" };
    const c = d.pendingCollab;
    d.pendingCollab = null;
    if (decision === "accept") {
      u.followers = (Number(u.followers) || 0) + c.rewardFollowers;
      ctx.career.money(c.rewardCash, `Creator collab video with ${c.creatorName}`, state);
      ctx.career.post({
        name: c.creatorName,
        handle: cleanHandle(c.creatorName),
        text: tr({
          en: `NEW VIDEO LIVE with ${u.name} after that insane Ranked Tournament run! Go watch 🎥🔥`,
          ru: `НОВОЕ ВИДЕО с ${u.name} после того самого безумного Ранкед-турнира! Бегом смотреть 🎥🔥`,
          de: `NEUES VIDEO mit ${u.name} nach dem krassen Turnier-Run! 🎥🔥`,
        }),
      }, state);
      saveQuietly();
      return { ok: true, accepted: true, ...c };
    }
    saveQuietly();
    return { ok: true, accepted: false };
  }

  function dismissBracket(/** @type {any} */ state) {
    return forfeitActiveBracket(state, "leave");
  }

  // Autonomous AI World Simulation: real career pros & top free agents play daily Ranked Tournaments,
  // climb independent Tournament MMR, and earn real S24/S25/S26 colored titles (BOTH Player & Manager careers!)
  function simulateAiWorldTournaments(/** @type {any} */ state) {
    const d = data(state);
    if (!state || state.kickoff || !d || !state.currentDate || d.lastAiDay === state.currentDate) return;
    d.lastAiDay = state.currentDate;
    const seasonNum = currentSeasonNum(state, d);
    const u = me(state);
    const pool = (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && (!u || p.id !== u.id) && Number(p.rating) >= 72);
    if (pool.length < 3) return;
    const rand = ctx.career.rand(`ai-rtour:${state.currentDate}:${seasonNum}`);
    // ~45% chance each in-game day a notable career pro/FA wins an SSL/GC/Champ Ranked Tournament!
    if (rand() > 0.45) return;
    const modeKeys = ["2v2", "3v3", "2v2_heatseeker", "3v3_heatseeker"];
    const modeId = modeKeys[Math.floor(rand() * modeKeys.length)];
    const winner = pool[Math.floor(rand() * pool.length)];
    const curMmr = Number(d.aiTourneyMmr[winner.id]) || Math.round(R.clamp(R.skillOfRating(Number(winner.rating) || 80, 2) + ((M.hash32(`ai-tm:${winner.id}`) % 240) - 120), 800, 2250));
    const nextMmr = Math.round(R.clamp(curMmr + (modeId.includes("heatseeker") ? 0 : 18 + Math.round(rand() * 14)), 800, 2400));
    d.aiTourneyMmr[winner.id] = nextMmr;
    const tRank = M.tourneyRankOf(nextMmr);
    const famKey = tRank.family;
    if (!d.aiSeasonWins[seasonNum]) d.aiSeasonWins[seasonNum] = {};
    if (!d.aiSeasonWins[seasonNum][winner.id]) d.aiSeasonWins[seasonNum][winner.id] = {};
    const cnt = (d.aiSeasonWins[seasonNum][winner.id][famKey] || 0) + 1;
    d.aiSeasonWins[seasonNum][winner.id][famKey] = cnt;
    const newTitles = M.tournamentTitleForWin({ seasonNum, tierIdx: tRank.i, winsAtFamilyInSeason: cnt });
    const ts = titlesSvc();
    if (ts && typeof ts.award === "function") {
      for (const tObj of newTitles) {
        safe("ai tourney title", () => ts.award(state, winner.id, { code: tObj.code, text: tObj.text, look: tObj.look, rank: tObj.rank, src: tObj.src }), false);
      }
    }
    const topT = newTitles[newTitles.length - 1];
    d.aiWinners.unshift({
      id: `aiw:${state.currentDate}:${winner.id}`,
      date: state.currentDate,
      season: seasonNum,
      playerId: winner.id,
      playerName: winner.name,
      teamId: winner.teamId,
      rating: winner.rating,
      modeId,
      tournMmr: nextMmr,
      rankShort: R.rankShort(tRank),
      titleText: topT?.text || `S${seasonNum} ${tRank.familyMeta?.titleRank || "GC"} TOURNAMENT WINNER`,
      titleLook: topT?.look || "white",
      colored: !!topT?.colored,
    });
    if (d.aiWinners.length > 20) d.aiWinners.length = 20;
  }

  /** Manager Career action: scout a standout AI Ranked Tournament winner for your club! */
  function scoutTourneyWinner(/** @type {any} */ state, /** @type {any} */ playerId) {
    const d = data(state);
    if (!state || !d || state.userTeamId == null || Number(state.userTeamId) < 0) {
      return { ok: false, error: "no-club", message: tr({ en: "Manage a club to scout tournament winners.", ru: "Нужен клуб для скаутинга победителей турниров.", de: "Club erforderlich." }) };
    }
    const p = (state.players || []).find((/** @type {any} */ x) => x && String(x.id) === String(playerId) && !x.retired);
    if (!p) return { ok: false, error: "not-found" };
    ctx.career.relate(`club:${state.userTeamId}`, p.id, 10, "tourney-scouting");
    ctx.career.mail({
      title: tr({ en: `Tournament Scout Report: ${p.name}`, ru: `Отчёт скаута по турниру: ${p.name}`, de: `Turnier-Scoutbericht: ${p.name}` }),
      body: tr({
        en: `${p.name} (${p.rating} OVR, ${d.aiTourneyMmr[p.id] || 1800} Tourney MMR) caught our scouts' eye after dominating Ranked Tournaments. Club interest registered (+10 relation).`,
        ru: `${p.name} (${p.rating} OVR, ${d.aiTourneyMmr[p.id] || 1800} Tourney MMR) привлёк внимание скаутов доминацией в Ранкед-турнирах. Интерес клуба зафиксирован (+10 отношений).`,
        de: `${p.name} (${p.rating} OVR) beeindruckte unsere Scouts in Ranked-Turnieren (+10 Beziehung).`,
      }),
    }, state);
    return { ok: true, playerId: p.id, playerName: p.name };
  }

  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const s = ev?.state || ctx.game.state();
    if (s && enabled(s)) simulateAiWorldTournaments(s);
  });

  ctx.events.on("game:career-loaded", (/** @type {any} */ ev) => {
    const s = ev?.state || ctx.game.state();
    if (isPlayerCareer(s) && setting("enabled", s) !== false) {
      if (pruneStaleRegistration(s)) saveQuietly();
    }
  });

  // Real-time XX:00 wall-clock ticker (checks every second when registered OR waiting on 30-min join window!)
  const ticker = setInterval(() => {
    safe("ticker", () => {
      const s = ctx.game.state();
      if (!isPlayerCareer(s) || setting("enabled", s) === false) return;
      const d = data(s);
      if (!d) return;
      if (pruneStaleRegistration(s)) {
        saveQuietly();
        ctx.ui.push("updated", { expired: true });
        return;
      }
      if (!d.registration) return;
      if (d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated) return;
      const clock = nowInfo(s);
      if (!clock.isGuest && clock.nowMs >= d.registration.startsAtMs) {
        if (d.activeBracket) d.activeBracket = null;
        startTournamentBracket(s);
      }
    }, null);
  }, 1000);
  if (ticker.unref) ticker.unref();

  // Build full UI payload (works cleanly in BOTH Player Career AND Manager Career!)
  function viewOf(/** @type {any} */ state, /** @type {number} */ overrideNowMs) {
    if (!enabled(state)) return { active: false };
    const d = data(state);
    if (!d) return { active: false };
    const u = me(state);
    const seasonNum = currentSeasonNum(state, d);
    const sched = getSchedule(state, overrideNowMs);

    // Manager Career: Tournament Watch & Scouting Radar (live XX:00 schedule + AI Tournament Winners!)
    if (!u) {
      return {
        active: true,
        careerMode: "manager",
        seasonNum,
        seasonNo: seasonCalled(state, seasonNum).no,
        schedule: sched,
        registration: null,
        blockedQueue: null,
        tournMmr: 1860,
        tournPeakMmr: 1860,
        tournRank: { i: R.SSL, t: "ssl", n: 0, div: 0, family: "ssl", label: "Supersonic Legend", short: "SSL", lo: 1860, hi: null },
        rankedCompare: null,
        tournGames: 0,
        tournWins: 0,
        tournTitlesCount: 0,
        titleProgress: titleCalled(state, M.seasonTitleProgress({ seasonNum, tierIdx: R.SSL, winsByFamily: {} })),
        sslDominantWins: 0,
        sslWins: 0,
        earnedTitles: [],
        bracket: null,
        userMatch: null,
        activeMatch: null,
        roundsMeta: M.ROUNDS,
        partyMates: [],
        peerRegistrations: [],
        pendingCollab: null,
        history: [],
        aiWinners: d.aiWinners.slice(0, 12).map((x) => titleCalled(state, x)),
      };
    }

    ensureSeeded(state, d);
    pruneStaleRegistration(state, overrideNowMs);
    const tRank = M.tourneyRankOf(d.tournMmr);
    const winsByFamily = d.seasonWins[seasonNum] || {};
    const titleProg = titleCalled(state, M.seasonTitleProgress({ seasonNum, tierIdx: tRank.i, winsByFamily }));

    // Grab regular Ranked 2v2/3v3 rank purely for side-by-side comparison (proving independence!)
    const rkModes = state?.rlcCore?.plugins?.ranked?.data?.me?.modes || {};
    const rk2 = rkModes[2]?.mmr != null ? R.rankOf(rkModes[2].mmr, 2) : null;
    const rk3 = rkModes[3]?.mmr != null ? R.rankOf(rkModes[3].mmr, 3) : null;
    const bestRk = rk2 && rk3 ? (rk2.i >= rk3.i ? { mode: 2, mmr: Math.round(rkModes[2].mmr), ...rk2 } : { mode: 3, mmr: Math.round(rkModes[3].mmr), ...rk3 }) : rk2 ? { mode: 2, mmr: Math.round(rkModes[2].mmr), ...rk2 } : rk3 ? { mode: 3, mmr: Math.round(rkModes[3].mmr), ...rk3 } : null;

    // Auto-start if wall-clock crossed XX:00 while viewing (and previous bracket wasn't still live)!
    if (!sched.clock.isGuest && d.registration && !(d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated) && sched.nowMs >= d.registration.startsAtMs) {
      if (d.activeBracket) d.activeBracket = null;
      startTournamentBracket(state, { nowMs: sched.nowMs });
    }

    let bracket = sched.clock.isGuest && guestSync?.activeBracket ? guestSync.activeBracket : d.activeBracket;
    if (sched.clock.isGuest && bracket && bracket.teams) {
      // If Guest joined as separateTeam (VS Host), point Guest's view to THEIR OWN team instead of Host's!
      // (the pairing has one id on both sides; by name only for a host with an older version, whose bracket does not say it)
      const teams = /** @type {any[]} */ (Object.values(bracket.teams));
      const has = (/** @type {(p: any) => boolean} */ fn) => teams.find((t) => t && (t.players || []).some((/** @type {any} */ p) => p.isHuman && !p.isUser && fn(p)));
      const myGuestTeam = has((p) => p.peerId != null && p.peerId === guestSync.hostId) || has((p) => String(p.name || "").toLowerCase() === String(u.name || "").toLowerCase());
      if (myGuestTeam && myGuestTeam.id !== bracket.userTeamId) {
        bracket = { ...bracket, userTeamId: myGuestTeam.id };
      }
    }
    if (sched.clock.isGuest && bracket && d.guestPaid && d.guestPaid.slotId === bracket.slotId) bracket = { ...bracket, paid: d.guestPaid };
    const userMatch = bracket ? M.findUserMatch(bracket) : null;
    const slotRegs = sched.clock.isGuest
      ? guestSync?.slotRegs || []
      : [...(peerRegs.get(d.registration?.slotId || sched.current.slotId)?.values() || [])];

    return {
      active: true,
      careerMode: "player",
      seasonNum,
      seasonNo: seasonCalled(state, seasonNum).no,
      schedule: sched,
      registration: d.registration,
      instant: instant(state) ? { ...dayOf(state, d), guest: sched.clock.isGuest, host: sched.clock.hostName, rival: sched.clock.isGuest && asRival, against: rivalsNow().map((r) => r.name), teamName: M.NAMES.typed(setting("teamName", state)), full: getPartyMates(state).filter((m) => m.coop).length } : null,
      blockedQueue: isRegisteredBlockingQueue(state, overrideNowMs),
      tournMmr: d.tournMmr,
      tournPeakMmr: d.tournPeakMmr,
      tournRank: { i: tRank.i, t: tRank.t, n: tRank.n, div: tRank.div, family: tRank.family, label: R.rankName(tRank, "en", true), short: R.rankShort(tRank), lo: tRank.lo, hi: tRank.hi },
      rankedCompare: bestRk ? { mode: bestRk.mode, mmr: bestRk.mmr, label: R.rankName(bestRk, "en", false), short: R.rankShort(bestRk), tier: bestRk.i } : null,
      tournGames: d.tournGames,
      tournWins: d.tournWins,
      tournTitlesCount: d.tournTitlesCount,
      titleProgress: titleProg,
      sslDominantWins: Number(winsByFamily.sslDominant) || 0,
      sslWins: Number(winsByFamily.ssl) || 0,
      earnedTitles: d.earnedTitles.slice(0, 20).map((x) => titleCalled(state, x)),
      bracket,
      userMatch,
      activeMatch: d.activeMatch,
      roundsMeta: M.ROUNDS,
      partyMates: getPartyMates(state),
      peerRegistrations: slotRegs,
      pendingCollab: d.pendingCollab,
      weeklyTop3: weeklyTop3Of(state, d),
      history: d.history.slice(0, 15).map((x) => ({ ...x, no: seasonCalled(state, x.season).no, ...(x.awardedTitles ? { awardedTitles: x.awardedTitles.map((/** @type {any} */ a) => titleCalled(state, a)) } : {}) })),
      aiWinners: d.aiWinners.slice(0, 12).map((x) => titleCalled(state, x)),
    };
  }

  // Expose service for ranked/main.js queue lock + tests
  const api = {
    model: M,
    isRegisteredBlockingQueue,
    getSchedule,
    registerForTournament,
    unregisterTournament,
    startTournamentBracket,
    startNow,
    playRoundMatch,
    resolveMatchGame,
    respondCollab,
    dismissBracket,
    forfeitActiveBracket,
    weeklyTop3Of: (/** @type {any} */ s) => weeklyTop3Of(s, data(s)),
    simulateAiWorldTournaments,
    scoutTourneyWinner,
    viewOf,
    currentSeasonNum: (/** @type {any} */ s) => currentSeasonNum(s, data(s)),
    /** a stored title or trophy of a tournament with its season as it was called (titles, lifestyle-plus) */
    titleCalled,
  };
  ctx.services.provide("ranked-tournaments", api);
  ctx.plugins.share(api);

  // Publish compact snapshot slice on game:snapshot so Ranked UI & In-Game screen always know lock/countdown state!
  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core || !enabled(s)) return;
    // a cancelled match tells nobody: its open fixture would keep the day from ending. The bracket waits, it can be joined again
    if (s.pendingMatch == null && !ctx.game.matchRunning() && Date.now() - soloStartedAt > 30000 && (s.fixtures || []).some((/** @type {any} */ f) => f && f.rlcTourney && !f.played)) purgeOrphanTourneyFixtures(s);
    const d = data(s);
    if (!d) return;
    const u = me(s);
    if (u) {
      ensureSeeded(s, d);
      pruneStaleRegistration(s);
    }
    const seasonNum = currentSeasonNum(s, d);
    const sched = getSchedule(s);
    const tRank = M.tourneyRankOf(u ? d.tournMmr : 1860);
    ev.core.plugins["ranked-tournaments"] = {
      active: true,
      careerMode: u ? "player" : "manager",
      instant: instant(s),
      seasonNum,
      seasonNo: seasonCalled(s, seasonNum).no,
      tournMmr: u ? d.tournMmr : 1860,
      tier: tRank.i,
      rankShort: R.rankShort(tRank),
      registered: !!(u && d.registration),
      regSlotId: u ? d.registration?.slotId || null : null,
      regClock: u ? d.registration?.clock || null : null,
      regStartsAtMs: u ? d.registration?.startsAtMs || null : null,
      regModeId: u ? d.registration?.modeId || null : null,
      liveBracket: !!(u && d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.userEliminated),
      liveRound: u && d.activeBracket ? M.ROUNDS[d.activeBracket.round]?.short || "" : "",
      liveModeId: u && d.activeBracket ? d.activeBracket.modeId || "" : "",
      liveJoinDeadlineMs: u && d.activeBracket && d.activeBracket.status === "active" && !d.activeBracket.joinedOnce ? d.activeBracket.joinDeadlineMs || null : null,
      liveJoinedOnce: !!(u && d.activeBracket && d.activeBracket.joinedOnce),
      nextClock: sched.current.clock,
      nextStartsAtMs: sched.current.startsAtMs,
      nextModeId: sched.current.modeId,
      nextLabel: sched.current.label,
      nextHeatseeker: sched.current.heatseeker,
      pendingCollab: !!(u && d.pendingCollab),
      aiWinnersCount: (d.aiWinners || []).length,
    };
  });

  // UI Actions (with { saves: true } for mutating actions!)
  const SAVES = { saves: true };
  ctx.actions.register("view", () => viewOf(ctx.game.state()), { duringMatch: true }); // (the page is still open while the match loads)
  ctx.actions.register("register", (q) => registerForTournament(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("startNow", (q) => startNow(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("rival", (q) => setRival(ctx.game.state(), !!(q && q.on)));
  ctx.actions.register("unregister", () => unregisterTournament(ctx.game.state()), SAVES);
  ctx.actions.register("play", (q) => playRoundMatch(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("collab", (q) => respondCollab(ctx.game.state(), q?.decision || "decline"), SAVES);
  ctx.actions.register("dismiss", () => dismissBracket(ctx.game.state()), SAVES);
  ctx.actions.register("scoutWinner", (q) => scoutTourneyWinner(ctx.game.state(), q?.playerId), SAVES);

  return {
    deactivate() {
      clearInterval(ticker);
      uninstallLiveHooks();
    },
  };
};
