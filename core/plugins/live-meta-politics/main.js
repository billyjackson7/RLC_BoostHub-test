// @ts-check
"use strict";

const M = require("./model");
/** a day as people write it: "27 Mar 2027" @param {string} iso @param {string} lang */
const dayOf = (iso, lang) => (/^\d{4}-\d\d-\d\d/.test(String(iso)) ? new Date(`${String(iso).slice(0, 10)}T00:00:00Z`).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : String(iso || ""));

/**
 * live-meta-politics (main process):
 * #50 Bo5/Bo7 Momentum, Reverse Sweep & Tactical Timeout
 * #53 All-Star 50/50 Voting & Snubbed Drama
 * #54 Pick'Em (coins -> Trophy Room B1) & Fantasy RLCS (+ My Fantasy Roster)
 * #55 Live BakkesMod ctx.rl Micro-Bounties (Twitch Donations, Scout Watch, Sponsor Quests — ZERO C++ edits!)
 * B2 Media Org Co-Owner (Kameto/Gotaga/Co-op pooled)
 * B3 RLCS Players Association (Annual League Reform Voting)
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      series: { momentum: 0, ourWins: 0, oppWins: 0, bestOf: 5, timeoutUsed: false, reverseSweep: false },
      allStar: { campaignSeason: null, lastResult: null },
      pickem: { active: null, history: [] },
      pickemCoins: [],
      fantasyRoster: [], // player ids picked by user when missing LAN
      activeBounty: null, // { id, tier, metric, target, matchesReq, matchesDone, progress, reward, fanGain, donor, status: "active"|"claimable"|"failed", doubled?: boolean, doubleStage?: boolean }
      bountyHistory: [],
      mediaOrg: null, // { name, tag, color, foundedDate, budget, sponsorWeekly, divisionConflict?, coopCoOwners: [] }
      pa: { lastVoteSeason: null, enactedLaws: [], history: [] },
    }),
  });

  const sync = () => {
    try { return ctx.services.get("career-sync"); } catch { return null; }
  };
  const tr = (/** @type {any} */ e, /** @type {any} */ v) => (sync() ? sync().tr(e, v) : typeof e === "string" ? e : (e?.en || ""));
  const cleanHandle = (/** @type {string} */ s) => String(s || "pro").toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "") || "pro";
  const twitchStateOf = (/** @type {any} */ state) => {
    const ch = state?.rlcCore?.plugins?.["creator-hub"]?.data?.ch;
    const tw = ch?.twitch;
    const liveObj = tw && tw.live && typeof tw.live === "object" ? tw.live : null;
    const u = me(state);
    const twitchFollowers = Math.max(0, Number(tw?.followers) || 0);
    const viewers = liveObj ? Math.max(0, Number(liveObj.viewers) || 0) : 0;
    const uFollowers = Math.max(0, Number(u?.followers) || 0);
    const reach = Math.max(uFollowers, twitchFollowers, viewers * 20);
    const ovr = Number(u?.rating) || 50;
    const hasClub = !!(u && u.teamId != null && Number(u.teamId) >= 0);
    const hasTitle = !!(u && Array.isArray(u.titles) && u.titles.some((t) => t && /champion|mvp|wheel/i.test(String(t.k || ""))));
    const tier = M.computeBountyTier({ reach, ovr, hasClub, hasTitle, viewers });
    return {
      live: !!liveObj,
      streamTitle: liveObj?.title || "",
      viewers,
      twitchFollowers,
      reach,
      ovr,
      hasClub,
      hasTitle,
      tier,
      tierInfo: M.BOUNTY_TIERS[tier] || M.BOUNTY_TIERS[0],
    };
  };
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => {
    try { return ctx.settings.get(k, s); } catch { return undefined; }
  };
  const scaleOf = (/** @type {any} */ state) => {
    try {
      const rm = ctx.game.get("league", "realMoney");
      if (typeof rm === "function") return rm(state) ? 1 : 10;
    } catch {}
    return state && state.economy && state.economy !== "real" ? 10 : 1;
  };
  const isoWeekKey = (/** @type {string} */ iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return null;
    return Math.floor(Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) / 7);
  };
  const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) => (sync() ? sync().model.daysBetween(a, b) : 999);
  const addDays = (/** @type {string} */ iso, /** @type {number} */ n) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "2026-01-01"));
    if (!m) return iso || "2026-01-01";
    const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + (Number(n) || 0)));
    return dt.toISOString().slice(0, 10);
  };
  const pickScoutOrg = (/** @type {any} */ state) => {
    const myTeamId = me(state)?.teamId ?? state?.userTeamId;
    const clubs = (state?.teams || []).filter((/** @type {any} */ t) => t && t.id !== myTeamId && !t.national && !t.rlcFreeAgent).sort((a, b) => (Number(b.prestige) || 50) - (Number(a.prestige) || 50));
    return clubs.length ? clubs[0].name : "Top RLCS Org";
  };

  function data(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!d.series) d.series = { momentum: 0, ourWins: 0, oppWins: 0, bestOf: 5, timeoutUsed: false, reverseSweep: false };
    if (!d.allStar) d.allStar = { campaignSeason: null, lastResult: null };
    if (!d.pickem) d.pickem = { active: null, history: [] };
    if (!Array.isArray(d.pickemCoins)) d.pickemCoins = [];
    if (!d.pa) d.pa = { lastVoteSeason: null, enactedLaws: [], history: [] };
    return d;
  }

  // ------------------------------------------------------------------ #50 Series Momentum & Tactical Timeout
  function recordSeriesGame(/** @type {any} */ state, /** @type {{ wonGame: boolean, overtime?: boolean, margin?: number, reset?: boolean }} */ q) {
    const d = data(state);
    if (!d) return null;
    if (q.reset) d.series = { momentum: 0, ourWins: 0, oppWins: 0, bestOf: 5, timeoutUsed: false, reverseSweep: false };
    const next = M.updateSeriesMomentum(d.series, q);
    d.series = { ...d.series, ...next };
    if (setting("momentumBots", state) !== false && sync()) {
      sync().setBotMod(state, "momentum", next.botMod);
    }
    drawMomentumHud(d.series);
    return d.series;
  }

  function callTacticalTimeout(/** @type {any} */ state) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    const rtp = state?.rlcCore?.plugins?.["road-to-pro"]?.data;
    const hasSquad = isMgr || (u && u.teamId >= 0) || !!(rtp && Array.isArray(rtp.stack) && rtp.stack.length >= 2);
    if (!hasSquad) return { ok: false, error: "no-squad", message: tr({ en: "Tactical Timeout requires a Pro Club or 3-player squad.", ru: "Тактический тайм-аут доступен только с клубом или стаком из 3 игроков.", de: "Timeout erfordert einen Club oder 3er-Stack." }) };
    if (d.series.timeoutUsed) return { ok: false, error: "used", message: tr({ en: "Tactical timeout already used this series.", ru: "Тактический тайм-аут в этой серии уже использован.", de: "Timeout in dieser Serie bereits genutzt." }) };
    d.series.timeoutUsed = true;
    // Never nerf positive momentum! If behind (< 0), reset tilt toward 0; if already ahead, steady boost +5!
    d.series.momentum = d.series.momentum < 0 ? Math.round(d.series.momentum * 0.25) : Math.min(100, d.series.momentum + 5);
    if (u) ctx.career.nudge(u, { mind: 4 }, "tactical-timeout");
    // Bounded to current match day (`until: state.currentDate`) so it NEVER stays permanent!
    if (sync()) sync().setBotMod(state, "momentum", { rating: 0.6, oppRating: -0.6, until: state.currentDate || "2026-01-01", label: "Tactical Timeout Ice" });
    ctx.rl.notice({ title: tr({ en: "Tactical Timeout", ru: "Тактический тайм-аут", de: "Taktik-Timeout" }), text: tr({ en: "Opponent momentum iced — squad reset!", ru: "Кураж соперника сбит — команда собралась!", de: "Gegner-Momentum gestoppt!" }), color: "#38bdf8", seconds: 4 });
    drawMomentumHud(d.series);
    return { ok: true, series: d.series };
  }

  function drawMomentumHud() {
    // Intentionally cleared: NEVER render persistent right-side in-match panels inside Rocket League matches!
    ctx.rl.panel("momentum", null);
    ctx.rl.panel("bounty", null);
    ctx.rl.panel("scout", null);
  }

  // ------------------------------------------------------------------ #53 All-Star 50/50 Voting & Snubbed Drama (Strict Superstar / Future-GOAT Gate!)
  function allStarEligibility(/** @type {any} */ state, /** @type {any} */ u) {
    if (!u) return { ok: false, reason: "career", ovr: 50, followers: 0, rank: 99, hasTitle: false };
    const isPlayer = !!me(state);
    if (!isPlayer) return { ok: true, reason: "manager", ovr: Number(u.rating) || 80, followers: Number(u.followers) || 0, rank: 1, hasTitle: true };
    const ovr = Number(u.rating) || 50;
    const followers = Number(u.followers) || 0;
    const hasClub = u.teamId != null && Number(u.teamId) >= 0;
    const hasTitle = !!(Array.isArray(u.titles) && u.titles.some((t) => t && /world|major|regional|ewc|wheel/i.test(String(t.k || ""))));
    const preview = M.computeAllStarRanking(state.players, u.id, false);
    const rank = preview.userRank || 99;
    // Must be genuinely in the superstar / "next GOAT" conversation — NOT an unknown 50-OVR Free Agent!
    const ok =
      (hasClub && ovr >= 83) ||
      (ovr >= 85) ||
      (hasTitle && ovr >= 78) ||
      (rank <= 12 && ovr >= 78 && followers >= 25000) ||
      (followers >= 80000 && ovr >= 78);
    return {
      ok,
      ovr,
      followers,
      rank,
      hasClub,
      hasTitle,
      ovrPct: M.clamp(ovr / 83, 0, 1),
      folPct: M.clamp(followers / 80000, 0, 1),
      message: tr({
        en: "All-Star campaigns only unlock once you're in the superstar / future-GOAT conversation (83+ OVR in a Pro Club, 85+ OVR prodigy, Major/Regional title + 78+ OVR, or 80K+ fans + 78+ OVR).",
        ru: "Кампания All-Star открывается только когда о тебе реально говорят как о суперзвезде / будущем GOAT (83+ OVR в про-клубе, 85+ OVR, титул + 78+ OVR или 80K+ фанов + 78+ OVR).",
        de: "All-Star-Kampagne erst als Superstar / GOAT-Kandidat (83+ OVR im Pro-Club, 85+ OVR oder Titel + 78+ OVR).",
      }),
    };
  }

  function runAllStarCampaign(/** @type {any} */ state) {
    const u = me(state) || (state?.userTeamId >= 0 ? (state.players || []).filter((p) => p && p.teamId === state.userTeamId && !p.retired).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))[0] : null);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "No active player found for All-Star campaign.", ru: "Нет игрока для кампании All-Star.", de: "Kein Spieler gefunden." }) };
    const elig = allStarEligibility(state, u);
    if (!elig.ok) return { ok: false, error: "not-eligible", message: elig.message };
    if (d.allStar.campaignSeason === (state.season || 1)) {
      return { ok: false, error: "already-campaigned", message: tr({ en: "All-Star campaign already launched this season.", ru: "Кампания All-Star уже запущена в этом сезоне.", de: "Kampagne diese Saison bereits aktiv." }) };
    }
    d.allStar.campaignSeason = state.season || 1;
    ctx.career.post({
      name: u.name,
      handle: cleanHandle(u.name),
      mine: true,
      explicit: true,
      text: tr({ en: "All-Star voting is LIVE! Drop a vote and let's put on a show 🌟", ru: "Голосование на All-Star ОТКРЫТО! Поддержите голосом — устроим шоу 🌟", de: "All-Star-Voting ist LIVE! Stimmt ab 🌟" }),
    }, state);
    return { ok: true };
  }

  function finalizeAllStarVote(/** @type {any} */ state) {
    const u = me(state) || (state?.userTeamId >= 0 ? (state.players || []).filter((p) => p && p.teamId === state.userTeamId && !p.retired).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))[0] : null);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career" };
    const elig = allStarEligibility(state, u);
    if (!elig.ok) return { ok: false, error: "not-eligible", message: elig.message };
    if (d.allStar.finalizedSeason === (state.season || 1)) {
      return { ok: false, error: "already-finalized", message: tr({ en: "All-Star voting already finalized this season.", ru: "Итоги All-Star в этом сезоне уже подведены.", de: "All-Star diese Saison bereits ausgewertet." }) };
    }
    const res = M.computeAllStarRanking(state.players, u.id, d.allStar.campaignSeason === (state.season || 1));
    d.allStar.lastResult = res;
    d.allStar.finalizedSeason = state.season || 1;
    if (res.snubbed) {
      if (sync()) sync().setRelationBoth(state, res.snubbed.id, u.id, -22, "allstar-snubbed", { tag: "allstar_snub_drama", targetId: res.snubbed.id, days: 21 });
      ctx.career.post({
        name: res.snubbed.name,
        handle: cleanHandle(res.snubbed.name),
        text: tr({
          en: `No way ${u.name} got into All-Star purely off fan hype while I'm beating them in every single stat 🤦`,
          ru: `Не верю, что ${u.name} залетел в All-Star чисто на медийке, когда я обхожу его по всей стате 🤦`,
          de: `Unfassbar, dass ${u.name} nur durch Fan-Hype im All-Star steht 🤦`,
        }),
      }, state);
    }
    return { ok: true, result: res };
  }

  // ------------------------------------------------------------------ CS-Style Playoff Pick'Em (Regionals, Major, Worlds & EWC!)
  function pickemEligibleEvents(/** @type {any} */ state) {
    const evs = Array.isArray(state?.events) ? state.events : [];
    return evs
      .filter((e) => e && (/open|regional|major|world\s*champ|worlds|ewc/i.test(`${e.kind || ""} ${e.name || ""}`)) && !e.duel && !e.mode)
      .sort((a, b) => String(a.startDate || "").localeCompare(String(b.startDate || "")));
  }

  function proMmrMapOf(/** @type {any} */ state) {
    try {
      const rk = ctx.services.get("ranked");
      const snap = rk && typeof rk.getWorldSnapshot === "function" ? rk.getWorldSnapshot(state) : null;
      return (snap && snap.proMmr) || {};
    } catch {
      return {};
    }
  }

  function extractPlayoffTeams(/** @type {any} */ state, /** @type {any} */ ev) {
    const teamById = (id) => (state?.teams || []).find((t) => t && t.id === id);
    const players = Array.isArray(state?.players) ? state.players : [];
    const proMmr = proMmrMapOf(state);
    const out = [];
    const seen = new Set();
    const pushTeam = (id) => {
      if (id == null || seen.has(String(id))) return;
      const t = teamById(id);
      if (!t || t.rlcFreeAgent) return;
      seen.add(String(id));
      const rosterIds = Array.isArray(t.lineup) && t.lineup.length ? t.lineup : Array.isArray(t.playerIds) && t.playerIds.length ? t.playerIds : null;
      const rosterPlayers = rosterIds
        ? rosterIds.map((pid) => players.find((p) => p && String(p.id) === String(pid))).filter(Boolean)
        : players.filter((p) => p && String(p.teamId) === String(t.id) && !p.retired);
      const strength = M.computeTeamPower(t, rosterPlayers, proMmr);
      const colors = Array.isArray(t.colors) && t.colors.length ? t.colors : [t.color || "#e5b453", "#11141c"];
      out.push({
        id: t.id,
        name: t.name,
        abbrev: t.abbrev || t.name.slice(0, 3).toUpperCase(),
        logo: t.logo || null,
        color: colors[0] || t.color || "#e5b453",
        colors,
        region: String(t.region || "").toUpperCase(),
        prestige: Number(t.prestige) || 60,
        seed: out.length + 1,
        power: strength.power,
        avgOvr: strength.avgOvr,
        avgMmr: strength.avgMmr,
        titlesCount: strength.titlesCount,
        worldsCount: strength.worldsCount,
        rosterNames: strength.rosterNames,
      });
    };
    // 1) Prioritize REAL playoff slots (skip stage==="group" so we get the actual 8 playoff qualifiers!)
    const rawSlots = Array.isArray(ev?.playoffs) ? ev.playoffs : Array.isArray(ev?.bracket) ? ev.bracket : Array.isArray(ev?.slots) ? ev.slots : [];
    const playoffSlots = rawSlots.filter((s) => s && s.stage && s.stage !== "group");
    const r1Slots = playoffSlots.filter((s) => /upper|lower|qf|quarter/i.test(String(s.stage || "")));
    for (const s of [...r1Slots, ...playoffSlots]) {
      if (s && s.teamA != null) pushTeam(s.teamA);
      if (s && s.teamB != null) pushTeam(s.teamB);
    }
    // 2) Or read qualified teams from groups / field
    if (out.length < 8 && Array.isArray(ev?.groups)) {
      for (const gr of ev.groups) {
        const tbl = Array.isArray(gr?.table) ? gr.table : [];
        for (const r of tbl.slice(0, 2)) pushTeam(r?.teamId);
      }
    }
    if (out.length < 8 && Array.isArray(ev?.field)) {
      for (const tid of ev.field) pushTeam(tid);
    }
    // 3) Fallback to top clubs by roster power / prestige for clean 8-team playoff bracket
    if (out.length < 8) {
      const top = (state?.teams || []).filter((t) => t && !t.national && !t.rlcFreeAgent && !t.duelSide).sort((a, b) => (Number(b.prestige) || 50) - (Number(a.prestige) || 50));
      for (const t of top) {
        if (out.length >= 8) break;
        pushTeam(t.id);
      }
    }
    return out.slice(0, 8).map((tm, idx) => ({ ...tm, seed: idx + 1 }));
  }

  function buildPlayoffMatchups(/** @type {any} */ ev, /** @type {any[]} */ teams) {
    const byId = Object.fromEntries((teams || []).map((t) => [String(t.id), t]));
    const rawSlots = Array.isArray(ev?.slots) ? ev.slots : [];
    const r1 = rawSlots.filter((s) => s && (s.stage === "upper" || s.stage === "lower") && s.teamA != null && s.teamB != null);
    if (r1.length === 4) {
      const pairs = r1.map((s) => [byId[String(s.teamA)], byId[String(s.teamB)]]).filter((m) => m[0] && m[1]);
      if (pairs.length === 4) return pairs;
    }
    return [
      [teams[0], teams[7]],
      [teams[3], teams[4]],
      [teams[1], teams[6]],
      [teams[2], teams[5]],
    ].filter((m) => m[0] && m[1]);
  }

  function detectPlayoffPickemWindow(/** @type {any} */ state) {
    const today = state?.currentDate || "2026-01-01";
    const evs = pickemEligibleEvents(state);
    // 1) Find an event whose Top-8 playoff bracket is set AND first playoff match hasn't been played yet!
    for (const ev of evs) {
      if (ev.stage === "done") continue;
      const evFixtures = (state?.fixtures || []).filter((f) => f && f.eventId === ev.id);
      const poFixtures = evFixtures.filter((f) => /playoff|qf|quarter|sf|semi|final|upper|lower|bracket/i.test(String(f.round || f.stage || f.label || "")));
      const anyPoPlayed = poFixtures.some((f) => f.played);
      const poTeamsReady = ev.stage === "playoffs" || (poFixtures.length > 0 && poFixtures.every((f) => f.homeId != null && f.awayId != null));
      if (poTeamsReady && !anyPoPlayed) {
        const teams = extractPlayoffTeams(state, ev);
        return {
          open: true,
          status: "open",
          eventId: ev.id,
          eventName: ev.name,
          startDate: ev.startDate || today,
          endDate: ev.endDate || addDays(ev.startDate || today, 4),
          teams,
          matchups: buildPlayoffMatchups(ev, teams),
        };
      }
      if (poTeamsReady && anyPoPlayed) {
        return {
          open: false,
          status: "locked_live",
          eventId: ev.id,
          eventName: ev.name,
          startDate: ev.startDate || today,
          endDate: ev.endDate || addDays(today, 3),
          teams: extractPlayoffTeams(state, ev),
          reason: tr({ en: `${ev.name} playoffs have already started — Pick'Em submissions are closed until the next event's Top-8 playoffs are set.`, ru: `Плей-офф ${ev.name} уже стартовал — приём Pick'Em закрыт до следующего турнира.`, de: `${ev.name} Playoffs laufen bereits – Pick'Em geschlossen.` }),
        };
      }
    }
    // 2) Otherwise find the next upcoming Regional / Major / Worlds / EWC
    const next = evs.find((e) => e.stage !== "done" && (!e.endDate || e.endDate >= today)) || evs.find((e) => e.stage !== "done") || null;
    if (!next) {
      return {
        open: false,
        status: "waiting",
        eventName: `Season ${state?.season || 1} Major`,
        endDate: addDays(today, 14),
        teams: extractPlayoffTeams(state, null),
        reason: tr({ en: "Pick'Em opens automatically once the Top-8 playoff bracket is set for the next Regional, Major, Worlds, or EWC!", ru: "Pick'Em откроется автоматически, как только определятся 8 команд плей-офф ближайшего Regional, Major, Worlds или EWC!", de: "Pick'Em öffnet automatisch, sobald die Playoff-Teams feststehen." }),
      };
    }
    return {
      open: false,
      status: "waiting_groups",
      eventId: next.id,
      eventName: next.name,
      startDate: next.startDate || today,
      endDate: next.endDate || addDays(next.startDate || today, 5),
      teams: extractPlayoffTeams(state, next),
      reason: tr({ en: `Waiting for ${next.name} (${dayOf(next.startDate || today, "en-GB")}) playoff teams to be determined. You'll be notified the moment Pick'Em opens!`, ru: `Ждём определения команд плей-офф ${next.name} (${dayOf(next.startDate || today, "ru-RU")}). Как только сетка будет готова — придёт уведомление!`, de: `Warte auf die Playoff-Teams von ${next.name} (${dayOf(next.startDate || today, "de-DE")}).` }),
    };
  }

  function upcomingMajorEvent(/** @type {any} */ state) {
    const win = detectPlayoffPickemWindow(state);
    return win ? { id: win.eventId ?? null, name: win.eventName, startDate: win.startDate, endDate: win.endDate, stage: win.status } : null;
  }

  function pickemFieldClubs(/** @type {any} */ state) {
    return (state?.teams || [])
      .filter((/** @type {any} */ t) => t && !t.national && !t.rlcFreeAgent && !t.duelSide)
      .sort((a, b) => (Number(b.prestige) || 50) - (Number(a.prestige) || 50))
      .slice(0, 16)
      .map((/** @type {any} */ t) => t.name);
  }

  function submitPickEm(/** @type {any} */ state, /** @type {{ eventName?: string, eventId?: any, endDate?: string, qfWinners?: string[], sfWinners?: string[], threeZero?: string, zeroThree?: string, champion: string, force?: boolean }} */ picks) {
    const d = data(state);
    if (!d) return { ok: false, error: "career" };
    const win = detectPlayoffPickemWindow(state);
    const today = state.currentDate || "2026-01-01";
    const isBracket = Array.isArray(picks.qfWinners) && picks.qfWinners.length === 4;
    if (isBracket) {
      if (!picks.qfWinners.every(Boolean) || !Array.isArray(picks.sfWinners) || picks.sfWinners.length !== 2 || !picks.sfWinners.every(Boolean) || !picks.champion) {
        return { ok: false, error: "incomplete", message: tr({ en: "Pick all 4 Quarterfinalists, 2 Finalists, and the Champion before locking your bracket!", ru: "Выбери всех 4 победителей 1/4, 2 финалистов и Чемпиона перед сохранением!", de: "Wähle erst alle 4 Viertelfinals, 2 Halbfinals und den Champion!" }) };
      }
      if (!win.open && !picks.force) {
        return { ok: false, error: "window-closed", message: win.reason };
      }
      d.pickem.active = {
        id: `pe:${picks.eventId ?? win.eventId ?? today}:${state.season || 1}`,
        eventId: picks.eventId ?? win.eventId ?? null,
        eventName: picks.eventName || win.eventName || `Season ${state.season || 1} Major`,
        endDate: picks.endDate || win.endDate || addDays(today, 5),
        qfWinners: [...picks.qfWinners],
        sfWinners: [...picks.sfWinners],
        champion: picks.champion,
        mode: "bracket",
        date: today,
      };
      return { ok: true, pickem: d.pickem.active };
    }
    // Legacy / API 3-pick support
    if (!picks.threeZero || !picks.zeroThree || !picks.champion) {
      return { ok: false, error: "incomplete", message: tr({ en: "Choose all 3 picks (3-0 Sweep, 0-3 Eliminated, and Champion) before locking.", ru: "Выбери все 3 прогноза (3-0, 0-3 и Чемпион) перед подтверждением.", de: "Wähle erst alle 3 Tipps (3:0, 0:3 und Champion)." }) };
    }
    if (picks.threeZero === picks.zeroThree) {
      return { ok: false, error: "conflict", message: tr({ en: "3-0 Sweep and 0-3 Eliminated cannot be the same team.", ru: "Команды для 3-0 и 0-3 не могут совпадать.", de: "3:0 und 0:3 dürfen nicht dasselbe Team sein." }) };
    }
    d.pickem.active = {
      id: `pe:${picks.eventId ?? win.eventId ?? today}:${state.season || 1}`,
      eventId: picks.eventId ?? win.eventId ?? null,
      eventName: picks.eventName || win.eventName || `Season ${state.season || 1} Major`,
      endDate: picks.endDate || win.endDate || addDays(today, 14),
      threeZero: picks.threeZero,
      zeroThree: picks.zeroThree,
      champion: picks.champion,
      mode: "legacy",
      date: today,
    };
    return { ok: true, pickem: d.pickem.active };
  }

  function gradePickEm(/** @type {any} */ state, /** @type {{ qfWinners?: string[], sfWinners?: string[], threeZero?: string, zeroThree?: string, champion: string }} */ actual) {
    const d = data(state);
    if (!d || !d.pickem.active) return { ok: false, error: "none", message: tr({ en: "No active Pick'Em bracket to grade.", ru: "Нет активного Pick'Em для подсчёта.", de: "Kein aktives Pick'Em." }) };
    const scored = M.scorePickEm(d.pickem.active, actual);
    const u = me(state);
    const { prizeCash, fanGain } = M.computePickemRewards(scored.coin, Number(u?.followers) || 0);
    if (prizeCash > 0) {
      ctx.career.money(prizeCash, `${d.pickem.active.eventName} Pick'Em Fan Donations (${scored.coin})`, state);
    }
    if (u) u.followers = (Number(u.followers) || 0) + fanGain;
    const coin = {
      id: `coin:${d.pickem.active.id}`,
      title: `${d.pickem.active.eventName} Pick'Em (${scored.coin})`,
      date: state.currentDate,
      coin: scored.coin,
      pts: scored.pts,
    };
    d.pickemCoins.unshift(coin);
    if (d.pickemCoins.length > 30) d.pickemCoins.length = 30;
    d.pickem.history.unshift({ ...d.pickem.active, ...scored, actual, prizeCash, fanGain });
    if (d.pickem.history.length > 30) d.pickem.history.length = 30;
    if (u && (scored.coin === "Diamond" || scored.coin === "Gold")) {
      ctx.career.post({
        name: u.name,
        handle: cleanHandle(u.name),
        mine: true,
        major: scored.coin === "Diamond",
        text: scored.coin === "Diamond"
          ? tr({
              en: `DIAMOND PICK'EM COIN for ${d.pickem.active.eventName}! Called the bracket clean — chat even dropped $${prizeCash} in watch-party tips 🏆`,
              ru: `АЛМАЗНАЯ МОНЕТА PICK'EM за ${d.pickem.active.eventName}! Идеально угадал сетку — фанаты накидали $${prizeCash} донатами на вотч-пати 🏆`,
              de: `DIAMANT PICK'EM für ${d.pickem.active.eventName}! Chat hat $${prizeCash} gespendet 🏆`,
            })
          : tr({
              en: `Gold Pick'Em Coin for ${d.pickem.active.eventName} (${scored.pts} pts)! Appreciate the $${prizeCash} in fan tips 🔥`,
              ru: `Золотая монета Pick'Em за ${d.pickem.active.eventName} (${scored.pts} очк.)! Спасибо фанатам за $${prizeCash} донатами 🔥`,
              de: `Gold Pick'Em für ${d.pickem.active.eventName} (${scored.pts} Pkt.)! Danke für $${prizeCash} Spenden 🔥`,
            }),
      }, state);
    }
    d.pickem.active = null;
    return { ok: true, pts: scored.pts, hits: scored.hits, coin: scored.coin, coinObj: coin, actual, prizeCash, fanGain };
  }

  function resolvePickemOutcome(/** @type {any} */ state, /** @type {any} */ active) {
    const ev = active?.eventId != null ? (state?.events || []).find((e) => e && e.id === active.eventId) : null;
    const teamName = (tid) => (state?.teams || []).find((t) => t && t.id === tid)?.name || null;
    const poTeams = extractPlayoffTeams(state, ev);
    const byName = Object.fromEntries(poTeams.map((t) => [t.name, t]));
    const clubs = poTeams.length ? poTeams.map((t) => t.name) : pickemFieldClubs(state);
    const randP = ctx.career.rand(`pe-res:${active?.id || state?.currentDate}`);

    let champion = (ev && ev.championId != null && teamName(ev.championId)) || (ev && ev.champion != null && teamName(ev.champion)) || null;
    if (!champion && ev && Array.isArray(ev.placings) && ev.placings.length) {
      const p1 = ev.placings.find((x) => x && x.place === 1);
      if (p1) champion = teamName(p1.teamId);
    }

    if (active?.mode === "bracket" && Array.isArray(active.qfWinners)) {
      const qfPairs = [
        [poTeams[0], poTeams[7]],
        [poTeams[3], poTeams[4]],
        [poTeams[1], poTeams[6]],
        [poTeams[2], poTeams[5]],
      ];
      const pickSeriesWinner = (a, b, fallbackName) => {
        if (a && b) {
          const [pA] = M.computeMatchWinProb(a, b);
          return randP() * 100 < pA ? a.name : b.name;
        }
        return fallbackName || (a && a.name) || (b && b.name) || clubs[0] || "Team Vitality";
      };
      const qf = qfPairs.map(([a, b], i) => pickSeriesWinner(a, b, active.qfWinners[i]));
      const sf = [
        pickSeriesWinner(byName[qf[0]], byName[qf[1]], qf[0]),
        pickSeriesWinner(byName[qf[2]], byName[qf[3]], qf[2]),
      ];
      if (!champion) champion = pickSeriesWinner(byName[sf[0]], byName[sf[1]], sf[0]);
      else if (!sf.includes(champion)) sf[0] = champion;
      return { qfWinners: qf, sfWinners: sf, champion };
    }

    if (!champion) champion = clubs[randP() < 0.5 ? 0 : Math.min(clubs.length - 1, 1 + Math.floor(randP() * 3))] || "Team Vitality";
    const threeZero = randP() < 0.55 ? champion : (clubs[Math.floor(randP() * Math.min(4, clubs.length))] || champion);
    const bottomPool = clubs.slice(Math.max(1, clubs.length - 5)).filter((n) => n !== threeZero);
    const zeroThree = bottomPool[Math.floor(randP() * bottomPool.length)] || clubs[clubs.length - 1] || "Underdogs";
    return { threeZero, zeroThree, champion };
  }

  function setFantasyRoster(/** @type {any} */ state, /** @type {any[]} */ playerIds) {
    const d = data(state);
    if (!d) return { ok: false, error: "career" };
    d.fantasyRoster = (Array.isArray(playerIds) ? playerIds : []).slice(0, 3);
    return { ok: true, roster: d.fantasyRoster };
  }

  // ------------------------------------------------------------------ #55 Twitch Live Stream Multi-Match Bounties (ZERO right-side in-match panels!)
  let liveMatchState = { goals: 0, saves: 0, demos: 0, oppGoals: 0, ourGoals: 0, ot: false };
  /** a match was really played since the last result: its own end counted it */
  let playedLive = false;
  const liveInGame = () => {
    const was = playedLive;
    playedLive = false;
    return was;
  };
  const resetLiveState = () => {
    liveMatchState = { goals: 0, saves: 0, demos: 0, oppGoals: 0, ourGoals: 0, ot: false };
  };

  function clearInMatchPanels() {
    ctx.rl.panel("bounty", null);
    ctx.rl.panel("scout", null);
    ctx.rl.panel("momentum", null);
  }

  function pushBountySocialReaction(/** @type {any} */ state, /** @type {any} */ b, /** @type {"won"|"failed"} */ outcome) {
    const u = me(state);
    if (!u || !b) return;
    const s = sync();
    const mates = s && typeof s.clubSquad === "function" ? s.clubSquad(state, { excludeUser: true }) : [];
    const friend = mates[0] || null;
    if (outcome === "won") {
      if (b.tier >= 1 || b.doubled) {
        ctx.career.post({
          name: "RLCS Clips",
          handle: "RLCSClips",
          text: tr(
            b.doubled
              ? {
                  en: `NO WAY!! ${u.name} went DOUBLE OR NOTHING on ${b.donor}'s stream bounty and ACTUALLY CASHED $${b.reward.toLocaleString("en-US")} live on Twitch!! 🔥💰`,
                  ru: `НЕВОЗМОЖНО!! ${u.name} пошёл ВА-БАНК на баунти от ${b.donor} и ЗАБРАЛ $${b.reward.toLocaleString("en-US")} прямо на стриме Twitch!! 🔥💰`,
                  de: `UNFASSBAR!! ${u.name} geht ALL-IN bei ${b.donor}s Bounty und holt $${b.reward.toLocaleString("en-US")} live auf Twitch!! 🔥💰`,
                }
              : {
                  en: `${u.name} just completed ${b.donor}'s Twitch stream bounty (${tr(b.label)}) for $${b.reward.toLocaleString("en-US")} live on air! Chat going crazy 🟣`,
                  ru: `${u.name} только что закрыл Twitch-баунти от ${b.donor} («${tr(b.label)}») на $${b.reward.toLocaleString("en-US")} прямо в эфире! Чат взорвался 🟣`,
                  de: `${u.name} schafft ${b.donor}s Twitch-Bounty (${tr(b.label)}) für $${b.reward.toLocaleString("en-US")} live im Stream! 🟣`,
                }
          ),
        }, state);
      }
      if (friend && s) {
        s.pushDirectMessage(state, friend, b.doubled
          ? { en: `BRO YOU ACTUALLY DOUBLED IT FOR $${b.reward.toLocaleString("en-US")}?! Drinks are on you tonight 😂🔥`, ru: `БРО ТЫ РЕАЛЬНО УДВОИЛ ДО $${b.reward.toLocaleString("en-US")}?! Ужин сегодня за твой счёт 😂🔥`, de: `ALTER DU HAST ES WIRKLICH AUF $${b.reward.toLocaleString("en-US")} VERDOPPELT?! 😂🔥` }
          : { en: `Saw chat going wild on your Twitch bounty win — nice clutch 💰`, ru: `Видел как чат взорвался после твоего баунти на стриме — красиво закрыл 💰`, de: `Hab deinen Twitch-Bounty-Clutch gesehen – stark 💰` });
      }
    } else {
      if (b.tier >= 2 || b.doubled) {
        ctx.career.post({
          name: "RLCS Clips",
          handle: "RLCSClips",
          text: tr(
            b.doubled
              ? {
                  en: `PAIN 💀 ${u.name} risked $${Math.round(b.reward / 2).toLocaleString("en-US")} on DOUBLE OR NOTHING live on Twitch and bottled the deciding game! Chat is spamming L`,
                  ru: `БОЛЬ 💀 ${u.name} поставил $${Math.round(b.reward / 2).toLocaleString("en-US")} на ВА-БАНК в прямом эфире Twitch и слил решающую игру! Весь чат в F`,
                  de: `SCHMERZ 💀 ${u.name} riskiert $${Math.round(b.reward / 2).toLocaleString("en-US")} bei Double or Nothing und verliert das Spiel!`,
                }
              : {
                  en: `Streamer curse strikes again 😭 ${u.name} broke the streak on ${b.donor}'s $${b.reward.toLocaleString("en-US")} Twitch bounty (${b.matchesDone}/${b.matchesReq}).`,
                  ru: `Проклятие стримера снова в деле 😭 ${u.name} прервал серию в баунти от ${b.donor} на $${b.reward.toLocaleString("en-US")} (${b.matchesDone}/${b.matchesReq}).`,
                  de: `Streamer-Fluch 😭 ${u.name} verliert die Serie bei ${b.donor}s $${b.reward.toLocaleString("en-US")} Bounty.`,
                }
          ),
        }, state);
      }
      if (friend && s && (b.tier >= 1 || b.doubled)) {
        s.pushDirectMessage(state, friend, b.doubled
          ? { en: `LMAO why did you press Double or Nothing 😭 chat is never letting you live that down`, ru: `АХАХА ну зачем ты нажал Ва-банк 😭 чат тебе это ещё месяц припоминать будет`, de: `HAHAHA warum hast du Double or Nothing gedrückt 😭` }
          : { en: `Unlucky on that stream bounty bro, next streak is yours`, ru: `Не повезло с баунти на стриме бро, следующую серию точно закроешь`, de: `Pech beim Stream-Bounty, beim nächsten Mal klappt's!` });
      }
    }
  }

  function armLiveBounty(/** @type {any} */ state, /** @type {{ templateId?: string }} */ q = {}) {
    const d = data(state);
    if (!d || setting("liveBounties", state) === false) return { ok: false, error: "disabled", message: tr({ en: "Stream Bounties are disabled in settings.", ru: "Стрим-баунти отключены в настройках.", de: "Stream-Bounties deaktiviert." }) };
    const u = me(state);
    if (!u) return { ok: false, error: "career", message: tr({ en: "Twitch Stream Bounties are available in Player Career.", ru: "Twitch-баунти доступны только в карьере игрока.", de: "Nur in der Spielerkarriere verfügbar." }) };

    // HARD GATE: Must be LIVE on Twitch in Creator Hub!
    const tw = twitchStateOf(state);
    if (!tw.live) {
      return {
        ok: false,
        error: "not-live",
        message: tr({
          en: "You must be LIVE on Twitch (Career → Creator → Go Live) to accept viewer stream bounties!",
          ru: "Баунти работают ТОЛЬКО во время прямого эфира на Twitch! Сначала запусти стрим в Карьера → Креатор.",
          de: "Du musst LIVE auf Twitch sein (Karriere → Creator), um Stream-Bounties anzunehmen!",
        }),
      };
    }

    if (d.activeBounty && (d.activeBounty.status === "active" || d.activeBounty.status === "claimable")) {
      return {
        ok: false,
        error: "already-active",
        message: tr({
          en: "Finish, claim, or cancel your current stream bounty first.",
          ru: "Сначала заверши, забери награду или отмени текущее баунти.",
          de: "Schliesse erst dein aktuelles Bounty ab oder brich es ab.",
        }),
      };
    }

    const pool = M.bountiesForTier(tw.tier);
    const tpl = M.BOUNTY_CATALOG.find((t) => t.id === q.templateId) || pool[0];
    if (!tpl) return { ok: false, error: "invalid", message: tr({ en: "Unknown bounty.", ru: "Неизвестное баунти.", de: "Unbekanntes Bounty." }) };

    // STRICT POPULARITY & OVR GATE: unknown 50-OVR GC2 rookie CANNOT accept Tier 2/3 whale bounties!
    if (tpl.tier > tw.tier) {
      const req = M.BOUNTY_TIERS[tpl.tier] || M.BOUNTY_TIERS[3];
      return {
        ok: false,
        error: "tier-locked",
        message: tr({
          en: `${tpl.donor} only drops $${tpl.reward.toLocaleString("en-US")} bounties for Tier ${tpl.tier + 1} streams (${req.minReach.toLocaleString("en-US")}+ fans & ${req.minOvr}+ OVR).`,
          ru: `Донатер ${tpl.donor} кидает $${tpl.reward.toLocaleString("en-US")} только популярным стримерам и про (нужно ${req.minReach.toLocaleString("en-US")}+ фанов и ${req.minOvr}+ OVR).`,
          de: `${tpl.donor} vergibt $${tpl.reward.toLocaleString("en-US")} Bounties erst ab ${req.minReach.toLocaleString("en-US")}+ Fans & ${req.minOvr}+ OVR.`,
        }),
      };
    }

    resetLiveState();
    clearInMatchPanels();
    const scale = scaleOf(state);
    d.activeBounty = {
      id: tpl.id,
      tier: tpl.tier,
      whale: !!tpl.whale,
      metric: tpl.metric,
      target: tpl.target,
      matchesReq: tpl.matchesReq || 1,
      matchesDone: 0,
      progress: 0,
      reward: Math.round(tpl.reward * scale),
      fanGain: tpl.fanGain || 40,
      donor: tpl.donor,
      label: tpl.label,
      desc: tpl.desc,
      status: "active",
      doubled: false,
      doubleStage: false,
      armedDate: state.currentDate || "2026-01-01",
    };
    return { ok: true, bounty: d.activeBounty };
  }

  function applyBountyMatchResult(/** @type {any} */ state, /** @type {{ won: boolean, ourGoals: number, oppGoals: number, myGoals?: number, mySaves?: number, myDemos?: number }} */ m) {
    const d = data(state);
    const u = me(state);
    const b = d?.activeBounty;
    if (!d || !u || !b || b.status !== "active") return null;

    // Must still be live on Twitch (if stream went offline, warn & pause or fail cleanly)
    const tw = twitchStateOf(state);
    if (!tw.live) return null;

    const won = !!m.won;
    const margin = (Number(m.ourGoals) || 0) - (Number(m.oppGoals) || 0);
    const shutout = won && (Number(m.oppGoals) || 0) === 0 && (Number(m.ourGoals) || 0) > 0;
    const myGoals = Math.max(0, Number(m.myGoals ?? m.ourGoals) || 0);
    const mySaves = Math.max(0, Number(m.mySaves) || 0);
    const myDemos = Math.max(0, Number(m.myDemos) || 0);

    // Double-or-Nothing final deciding match!
    if (b.doubleStage) {
      if (won) {
        b.status = "claimable";
        b.doubleStage = false;
        return claimBounty(state);
      }
      b.status = "failed";
      b.doubleStage = false;
      d.bountyHistory = [{ ...b, date: state.currentDate, outcome: "failed" }, ...(d.bountyHistory || [])].slice(0, 20);
      pushBountySocialReaction(state, b, "failed");
      ctx.career.nudge(u, { mind: -5 }, "bounty-double-bottled");
      d.activeBounty = null;
      return { ok: true, outcome: "failed", doubled: true };
    }

    // Any loss breaks the streak immediately!
    let stepOk = won;
    if (won && b.metric === "dominant_streak" && margin < 2) stepOk = false;
    if (won && b.metric === "shutout_streak" && !shutout) stepOk = false;
    if (won && b.metric === "saves_win" && mySaves < b.target) stepOk = false;

    if (!stepOk) {
      b.status = "failed";
      d.bountyHistory = [{ ...b, date: state.currentDate, outcome: "failed" }, ...(d.bountyHistory || [])].slice(0, 20);
      pushBountySocialReaction(state, b, "failed");
      if (b.tier >= 2) ctx.career.nudge(u, { mind: -3 }, "bounty-streak-broken");
      d.activeBounty = null;
      return { ok: true, outcome: "failed" };
    }

    b.matchesDone = (Number(b.matchesDone) || 0) + 1;
    if (b.metric === "win_streak" || b.metric === "dominant_streak" || b.metric === "shutout_streak") {
      b.progress = b.matchesDone;
    } else if (b.metric === "goals_streak") {
      b.progress = (Number(b.progress) || 0) + myGoals;
    } else if (b.metric === "demos_streak") {
      b.progress = (Number(b.progress) || 0) + myDemos;
    } else if (b.metric === "saves_win") {
      b.progress = mySaves;
    }

    // Check if streak target reached (and if matchesReq reached for cumulative stats)
    const statMet = b.progress >= b.target;
    const matchesMet = b.matchesDone >= (b.matchesReq || 1);
    if (statMet && matchesMet) {
      b.status = "claimable";
      ctx.rl.notice({
        title: tr({ en: "TWITCH BOUNTY READY!", ru: "TWITCH-БАУНТИ ВЫПОЛНЕНО!", de: "TWITCH-BOUNTY BEREIT!" }),
        text: `$${b.reward.toLocaleString("en-US")} — ${tr({ en: "Cash out or Double-or-Nothing!", ru: "Забери или рискни Ва-банк!", de: "Auszahlen oder Double or Nothing!" })}`,
        color: "#4fd48b",
        seconds: 4,
      });
      return { ok: true, outcome: "claimable", bounty: b };
    }
    // If matchesReq exhausted for cumulative metric without reaching target -> failed!
    if (matchesMet && !statMet) {
      b.status = "failed";
      d.bountyHistory = [{ ...b, date: state.currentDate, outcome: "failed" }, ...(d.bountyHistory || [])].slice(0, 20);
      pushBountySocialReaction(state, b, "failed");
      d.activeBounty = null;
      return { ok: true, outcome: "failed" };
    }
    return { ok: true, outcome: "progress", bounty: b };
  }

  function claimBounty(/** @type {any} */ state) {
    const d = data(state);
    const u = me(state);
    const b = d?.activeBounty;
    if (!d || !u || !b || b.status !== "claimable") {
      return { ok: false, error: "not-ready", message: tr({ en: "No completed bounty ready to cash out.", ru: "Нет выполненного баунти для получения награды.", de: "Kein abgeschlossenes Bounty bereit." }) };
    }
    ctx.career.money(b.reward, `Twitch Bounty (${b.donor}): ${tr(b.label)}`, state);
    u.followers = (Number(u.followers) || 0) + (Number(b.fanGain) || 0);
    ctx.career.nudge(u, { mind: b.doubled ? 6 : 3 }, "bounty-cashed");
    pushBountySocialReaction(state, b, "won");
    d.bountyHistory = [{ ...b, date: state.currentDate, outcome: "won" }, ...(d.bountyHistory || [])].slice(0, 20);
    d.activeBounty = null;
    clearInMatchPanels();
    return { ok: true, reward: b.reward, fanGain: b.fanGain, doubled: !!b.doubled };
  }

  function doubleOrNothingBounty(/** @type {any} */ state) {
    const d = data(state);
    const b = d?.activeBounty;
    if (!d || !b || b.status !== "claimable" || b.doubled) {
      return { ok: false, error: "not-ready", message: tr({ en: "Double or Nothing is only available right after completing a bounty!", ru: "Ва-банк доступен сразу после выполнения баунти!", de: "Double or Nothing nur nach Abschluss verfügbar!" }) };
    }
    const tw = twitchStateOf(state);
    if (!tw.live) {
      return { ok: false, error: "not-live", message: tr({ en: "Stay LIVE on Twitch to push Double or Nothing!", ru: "Нужно быть в прямом эфире на Twitch для Ва-банка!", de: "Bleibe LIVE auf Twitch für Double or Nothing!" }) };
    }
    b.doubled = true;
    b.doubleStage = true;
    b.status = "active";
    b.reward = Math.round(b.reward * 2);
    b.fanGain = Math.round((b.fanGain || 40) * 2);
    return { ok: true, bounty: b };
  }

  function cancelBounty(/** @type {any} */ state) {
    const d = data(state);
    if (!d || !d.activeBounty) return { ok: false, error: "none" };
    d.activeBounty = null;
    resetLiveState();
    clearInMatchPanels();
    return { ok: true };
  }

  // Subscribe to real BakkesMod live match moments via ctx.rl (TRACKS STATS SILENTLY — ZERO right-side HUD boxes!)
  const onMoment = (/** @type {string} */ kind, /** @type {any} */ m) => {
    const s = ctx.game.state();
    if (!s || s.kickoff) return;
    const d = data(s);
    const u = me(s);
    if (kind === "kickoff") {
      playedLive = true;
      clearInMatchPanels();
      if (!m || !Array.isArray(m.score) || (Number(m.score[0]) === 0 && Number(m.score[1]) === 0)) {
        resetLiveState();
      }
      return;
    }
    const b = d?.activeBounty;
    if (!b || b.status !== "active") return;
    const isMyStat = !!(m && m.my && (!u || !m.player || String(m.player).toLowerCase() === String(u.name || "").toLowerCase()));
    if (kind === "goal") {
      if (m && m.my) {
        liveMatchState.ourGoals++;
        if (isMyStat) liveMatchState.goals++;
      } else {
        liveMatchState.oppGoals++;
      }
    } else if ((kind === "save" || kind === "epic-save") && isMyStat) {
      liveMatchState.saves++;
    } else if (kind === "demo" && isMyStat) {
      liveMatchState.demos++;
    } else if (kind === "overtime") {
      liveMatchState.ot = true;
    } else if (kind === "end") {
      const won = liveMatchState.ourGoals > liveMatchState.oppGoals;
      applyBountyMatchResult(s, {
        won,
        ourGoals: liveMatchState.ourGoals,
        oppGoals: liveMatchState.oppGoals,
        myGoals: liveMatchState.goals,
        mySaves: liveMatchState.saves,
        myDemos: liveMatchState.demos,
      });
      resetLiveState();
      clearInMatchPanels();
    }
  };

  for (const evName of ["kickoff", "goal", "save", "epic-save", "demo", "overtime", "end"]) {
    ctx.rl.on(evName, (m) => onMoment(evName, m));
  }

  // Clear live HUD/state on career switch or close
  ctx.events.on("game:career-loaded", () => { resetLiveState(); clearInMatchPanels(); });
  ctx.events.on("game:career-closed", () => { resetLiveState(); clearInMatchPanels(); });

  // Daily progression: Media Org weekly sponsor revenue (B2), auto-grade Pick'Em (#54), Longer Off-Season PA conditioning (B3)!
  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const today = state.currentDate || "2026-01-01";
    const wk = isoWeekKey(today);

    // B2 Media Org weekly sponsor payout!
    if (d.mediaOrg && wk != null && d.lastMediaOrgWeek !== wk) {
      d.lastMediaOrgWeek = wk;
      const pay = Number(d.mediaOrg.sponsorWeekly) || 0;
      if (pay > 0) {
        ctx.career.money(pay, `Media Org [${d.mediaOrg.tag}] weekly sponsors`, state);
        d.mediaOrg.budget = (Number(d.mediaOrg.budget) || 0) + Math.round(pay * 0.25);
      }
    }

    // #54 Notify player the moment a Regional/Major/Worlds/EWC playoff Pick'Em opens!
    const peWin = detectPlayoffPickemWindow(state);
    if (peWin.open && peWin.eventId != null && d.pickem.notifiedEventId !== peWin.eventId && (!d.pickem.active || d.pickem.active.eventId !== peWin.eventId)) {
      d.pickem.notifiedEventId = peWin.eventId;
      ctx.career.mail({
        title: tr({ en: `Playoff Pick'Em OPEN: ${peWin.eventName}!`, ru: `Открыт Playoff Pick'Em: ${peWin.eventName}!`, de: `Playoff Pick'Em OFFEN: ${peWin.eventName}!` }),
        body: tr({
          en: `All playoff teams for ${peWin.eventName} are locked in! Open Competitions → Pick'Em & Make Your Pick'Em before the first playoff match begins.`,
          ru: `Все команды плей-офф ${peWin.eventName} определены! Открой Турниры → Pick'Em и собери свою сетку до начала первого матча плей-офф.`,
          de: `Alle Playoff-Teams für ${peWin.eventName} stehen fest! Öffne Turniere → Pick'Em vor dem ersten Match.`,
        }),
      }, state);
    }

    // #54 Auto-grade active Pick'Em when linked event finishes OR endDate passes!
    if (d.pickem.active) {
      if (!d.pickem.active.endDate) d.pickem.active.endDate = addDays(d.pickem.active.date || today, 7);
      const linkedEv = d.pickem.active.eventId != null ? (state.events || []).find((e) => e && e.id === d.pickem.active.eventId) : null;
      const evDone = !!(linkedEv && linkedEv.stage === "done");
      const pastEnd = !!(d.pickem.active.endDate && today >= d.pickem.active.endDate);
      if (evDone || pastEnd) {
        gradePickEm(state, resolvePickemOutcome(state, d.pickem.active));
      }
    }

    // B3 Longer Off-Season PA law: extra recovery during off-season months!
    const month = Number(String(today).slice(5, 7)) || 1;
    const u = me(state);
    if (u && [8, 9, 12].includes(month) && d.pa.enactedLaws.includes("longer_offseason")) {
      ctx.career.nudge(u, { fatigue: -4, mind: 1 }, "pa-longer-offseason");
    }
  });

  // Wire #50 Series Momentum + #55 Twitch Stream Bounties automatically on career/ranked match finish!
  ctx.events.on("game:match-finished", (/** @type {any} */ ev) => {
    if (ev && ev.ok === false) return;
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const u = me(state);
    const myTeamId = u?.teamId ?? state.userTeamId;
    const fxAll = (state.fixtures || []).filter((/** @type {any} */ f) => f && f.played && (!state.currentDate || f.date === state.currentDate));

    // Advance active Twitch bounty streak on simulated or played matches (if live on Twitch!)
    // (a match in Rocket League was counted by its own end already, or is about to be)
    const seenLive = liveInGame();
    if (u && !seenLive && d.activeBounty && d.activeBounty.status === "active") {
      const fxLast = fxAll.slice(-1)[0];
      if (fxLast) {
        const isHome = fxLast.homeId === myTeamId || !!fxLast.rlcRanked;
        const ourW = isHome ? Number(fxLast.homeWins ?? fxLast.homeGoals) || 0 : Number(fxLast.awayWins ?? fxLast.awayGoals) || 0;
        const oppW = isHome ? Number(fxLast.awayWins ?? fxLast.awayGoals) || 0 : Number(fxLast.homeWins ?? fxLast.homeGoals) || 0;
        const g0 = Array.isArray(fxLast.games) ? fxLast.games[fxLast.games.length - 1] : null;
        const ourG = g0 ? (isHome ? Number(g0.homeGoals) || 0 : Number(g0.awayGoals) || 0) : ourW;
        const oppG = g0 ? (isHome ? Number(g0.awayGoals) || 0 : Number(g0.homeGoals) || 0) : oppW;
        applyBountyMatchResult(state, { won: ourW > oppW || ourG > oppG, ourGoals: ourG, oppGoals: oppG, myGoals: Math.max(0, Math.round(ourG * 0.6)), mySaves: Math.max(1, oppG + 1), myDemos: 1 });
      }
    }

    if (!(myTeamId >= 0)) return;
    const fx = fxAll
      .filter((/** @type {any} */ f) => !f.kickoff && !f.rlcRanked && !f.rlcSixMans && !f.rlcRoadCup && !f.rlcTrial && !f.rlcTourney && (f.homeId === myTeamId || f.awayId === myTeamId))
      .slice(-1)[0];
    if (!fx) return;
    const isHome = fx.homeId === myTeamId;
    const ourWins = isHome ? Number(fx.homeWins) || 0 : Number(fx.awayWins) || 0;
    const oppWins = isHome ? Number(fx.awayWins) || 0 : Number(fx.homeWins) || 0;
    recordSeriesGame(state, { reset: true, wonGame: ourWins > oppWins, margin: Math.abs(ourWins - oppWins) });
  });

  // ------------------------------------------------------------------ B2 Media Org Co-Owner
  function foundMediaOrg(/** @type {any} */ state, /** @type {{ name: string, tag: string, color?: string, coopBonusFollowers?: number }} */ q) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "Media Org Co-Owner unlocks in Player Career.", ru: "Медийная орга-совладелец доступна в карьере игрока.", de: "Nur in Spielerkarriere verfügbar." }) };
    if (d.mediaOrg) return { ok: false, error: "already-owned", message: tr({ en: "You already own a Media Org.", ru: "У тебя уже есть своя медийная орга.", de: "Du besitzt bereits eine Media-Org." }) };
    const check = M.canFoundMediaOrg({
      balance: Number(state.wallet?.balance) || 0,
      followers: Number(u.followers) || 0,
      coopBonusFollowers: q.coopBonusFollowers || 0,
      scale: scaleOf(state),
    });
    if (!check.ok) {
      return { ok: false, error: "requirements", message: tr({ en: `Requires $${check.needCash.toLocaleString("en-US")} and 150,000+ followers (solo or pooled with Co-op).`, ru: `Нужно $${check.needCash.toLocaleString("en-US")} и 150,000+ фолловеров (соло или вскладчину с кооп-друзьями).`, de: `Erfordert $${check.needCash.toLocaleString("en-US")} und 150.000+ Follower.` }) };
    }
    ctx.career.money(-check.needCash, `Founded Media Org: ${q.name}`, state);
    const sponsorWeekly = Math.round((3500 + Math.sqrt(check.totalReach) * 14) * scaleOf(state));
    d.mediaOrg = {
      name: String(q.name || `${u.name} Esports`).trim(),
      tag: String(q.tag || "MORG").toUpperCase().slice(0, 4),
      color: q.color || "#e5b453",
      foundedDate: state.currentDate,
      budget: Math.round(check.needCash * 0.4),
      sponsorWeekly,
      rosterLevel: 1,
      divisionConflict: false,
    };
    ctx.career.news({
      headline: tr({
        en: `${u.name} launches creator-owned org ${d.mediaOrg.name} [${d.mediaOrg.tag}]!`,
        ru: `${u.name} основал собственную медийную оргу ${d.mediaOrg.name} [${d.mediaOrg.tag}]!`,
        de: `${u.name} gründet eigene Media-Org ${d.mediaOrg.name} [${d.mediaOrg.tag}]!`,
      }),
      category: "club",
    }, state);
    return { ok: true, org: d.mediaOrg };
  }

  // ------------------------------------------------------------------ B3 RLCS Players Association (Player + Manager!)
  function votePlayersAssociation(/** @type {any} */ state, /** @type {string} */ billId) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    const bill = M.PA_BILLS.find((b) => b.id === billId);
    if ((!u && !isMgr) || !d || !bill) return { ok: false, error: "invalid", message: tr({ en: "Invalid RLCS reform bill.", ru: "Неверный законопроект.", de: "Ungültiger Antrag." }) };
    const eligible = isMgr || Number(u.rating) >= 85 || Number(state.season) >= 3;
    if (!eligible) return { ok: false, error: "not-eligible", message: tr({ en: "Need 85+ OVR or 3+ seasons to join the RLCS Players Association.", ru: "Для входа в Совет Игроков нужен 85+ OVR или 3+ сезона на сцене.", de: "Erfordert 85+ OVR oder 3+ Saisons." }) };
    if (d.pa.enactedLaws.includes(bill.id)) return { ok: false, error: "already-enacted", message: tr({ en: "This reform is already enacted.", ru: "Эта реформа уже принята.", de: "Reform bereits aktiv." }) };
    if (d.pa.lastVoteSeason === (state.season || 1)) return { ok: false, error: "already-voted", message: tr({ en: "You already voted on a league reform this season.", ru: "Ты уже голосовал в Совете в этом сезоне.", de: "Diese Saison bereits abgestimmt." }) };

    d.pa.lastVoteSeason = state.season || 1;
    d.pa.enactedLaws.push(bill.id);
    d.pa.history.unshift({ season: state.season || 1, billId: bill.id, label: bill.label, date: state.currentDate });
    if (d.pa.history.length > 20) d.pa.history.length = 20;

    // Real systemic effect of enacted law!
    if (bill.id === "anti_jail_cap") {
      const ops = (() => { try { return ctx.services.get("pro-circuit-ops"); } catch { return null; } })();
      const c = ops ? ops.ensureClauses(state) : null;
      if (c && c.marketValue) c.buyout = Math.min(c.buyout, Math.round(c.marketValue * 1.6));
    }
    if (u && u.teamId >= 0) ctx.career.relate(`club:${u.teamId}`, u.id, bill.topOrgRel, `pa-vote:${bill.id}`);
    // Apply Tier-2 org relation appreciation (`bill.tier2Rel`)!
    if (u && bill.tier2Rel) {
      const tier2s = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== u.teamId && !t.national && !t.rlcFreeAgent && (Number(t.prestige) || 50) <= 65).slice(0, 3);
      for (const t2 of tier2s) ctx.career.relate(`club:${t2.id}`, u.id, bill.tier2Rel, `pa-vote:${bill.id}`);
    }
    ctx.career.news({
      headline: tr({
        en: `RLCS Players Association passes reform: ${tr(bill.label)}`,
        ru: `Совет Игроков RLCS принял реформу: ${tr(bill.label)}`,
        de: `RLCS-Spielerrat beschliesst Reform: ${tr(bill.label)}`,
      }),
      category: "league",
    }, state);
    return { ok: true, bill, enactedLaws: d.pa.enactedLaws };
  }

  const api = {
    model: M,
    recordSeriesGame,
    callTacticalTimeout,
    runAllStarCampaign,
    finalizeAllStarVote,
    submitPickEm,
    gradePickEm,
    setFantasyRoster,
    armLiveBounty,
    applyBountyMatchResult,
    claimBounty,
    doubleOrNothingBounty,
    cancelBounty,
    twitchStateOf,
    foundMediaOrg,
    votePlayersAssociation,
    enactedLaws: (/** @type {any} */ s) => data(s)?.pa?.enactedLaws || [],
  };
  ctx.services.provide("live-meta-politics", api);
  ctx.plugins.share(api);

  ctx.actions.register("view", () => {
    const s = ctx.game.state();
    const u = me(s);
    const isMgr = !u && s && s.userTeamId != null && Number(s.userTeamId) >= 0;
    const d = data(s);
    if (!s || s.kickoff || !d) return { active: false };
    const refPlayer = u || (isMgr ? (s.players || []).filter((p) => p && p.teamId === s.userTeamId && !p.retired).sort((a, b) => (Number(b.rating) || 0) - (Number(a.rating) || 0))[0] : null);
    const clubs = pickemFieldClubs(s);
    const scale = scaleOf(s);
    const pickemWindow = detectPlayoffPickemWindow(s);
    const upcomingMajor = upcomingMajorEvent(s);
    const activePe = d.pickem.active;
    if (activePe && !activePe.endDate) activePe.endDate = addDays(activePe.date || s.currentDate || "2026-01-01", 7);
    const evLinked = activePe?.eventId != null ? (s.events || []).find((e) => e && e.id === activePe.eventId) : null;
    const canGradePickem = !!(activePe && ((evLinked && evLinked.stage === "done") || (activePe.endDate && s.currentDate >= activePe.endDate)));
    const allStarElig = allStarEligibility(s, refPlayer);
    const tw = twitchStateOf(s);
    const bounties = M.BOUNTY_CATALOG.map((b) => ({
      ...b,
      scaledReward: Math.round(b.reward * scale),
      unlocked: b.tier <= tw.tier,
      tierInfo: M.BOUNTY_TIERS[b.tier] || M.BOUNTY_TIERS[0],
    }));
    const pickemRewardPreview = {
      Diamond: M.computePickemRewards("Diamond", Number(refPlayer?.followers) || 0),
      Gold: M.computePickemRewards("Gold", Number(refPlayer?.followers) || 0),
      Silver: M.computePickemRewards("Silver", Number(refPlayer?.followers) || 0),
      Bronze: M.computePickemRewards("Bronze", Number(refPlayer?.followers) || 0),
    };
    return {
      active: true,
      careerMode: u ? "player" : "manager",
      date: s.currentDate,
      season: s.season || 1,
      scale,
      twitch: tw,
      bountyTiers: M.BOUNTY_TIERS,
      series: d.series,
      allStar: { ...d.allStar, eligible: allStarElig, preview: refPlayer ? M.computeAllStarRanking(s.players, refPlayer.id, d.allStar.campaignSeason === (s.season || 1)) : null },
      pickem: d.pickem,
      pickemWindow,
      pickemRewardPreview,
      pickemCoins: d.pickemCoins,
      upcomingMajor,
      canGradePickem,
      clubs,
      fantasyCard: refPlayer ? M.fantasyCardOf(refPlayer) : null,
      fantasyRoster: d.fantasyRoster,
      activeBounty: d.activeBounty,
      bountyHistory: d.bountyHistory || [],
      bounties,
      mediaOrg: d.mediaOrg,
      mediaOrgCheck: u ? M.canFoundMediaOrg({ balance: Number(s.wallet?.balance) || 0, followers: Number(u.followers) || 0, scale }) : null,
      pa: d.pa,
      paBills: M.PA_BILLS,
      paEligible: !!(isMgr || (u && (Number(u.rating) >= 85 || Number(s.season) >= 3))),
    };
  }, { duringMatch: true });
  const SAVES = { saves: true };
  ctx.actions.register("timeout", () => callTacticalTimeout(ctx.game.state()), { duringMatch: true, saves: true });
  ctx.actions.register("allStarCampaign", () => runAllStarCampaign(ctx.game.state()), SAVES);
  ctx.actions.register("allStarFinalize", () => finalizeAllStarVote(ctx.game.state()), SAVES);
  ctx.actions.register("pickem", (q) => submitPickEm(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("gradePickem", () => {
    const s = ctx.game.state();
    const d = data(s);
    if (!d || !d.pickem.active) return { ok: false, error: "none", message: tr({ en: "No active Pick'Em bracket to grade.", ru: "Нет активного Pick'Em для подсчёта.", de: "Kein aktives Pick'Em." }) };
    const ev = d.pickem.active.eventId != null ? (s?.events || []).find((e) => e && e.id === d.pickem.active.eventId) : null;
    const ready = (ev && ev.stage === "done") || (d.pickem.active.endDate && s?.currentDate >= d.pickem.active.endDate);
    if (!ready) {
      return {
        ok: false,
        error: "not-finished",
        message: tr({
          en: `Waiting for ${d.pickem.active.eventName} to finish (${dayOf(d.pickem.active.endDate, "en-GB")}) before grading.`,
          ru: `Ждём завершения ${d.pickem.active.eventName} (${dayOf(d.pickem.active.endDate, "ru-RU")}), после чего Pick'Em подсчитается автоматически.`,
          de: `Warte auf das Ende von ${d.pickem.active.eventName} (${dayOf(d.pickem.active.endDate, "de-DE")}).`,
        }),
      };
    }
    return gradePickEm(s, resolvePickemOutcome(s, d.pickem.active));
  }, SAVES);
  ctx.actions.register("armBounty", (q) => armLiveBounty(ctx.game.state(), q || {}), { duringMatch: true, saves: true });
  ctx.actions.register("claimBounty", () => claimBounty(ctx.game.state()), SAVES);
  ctx.actions.register("doubleBounty", () => doubleOrNothingBounty(ctx.game.state()), SAVES);
  ctx.actions.register("cancelBounty", () => cancelBounty(ctx.game.state()), SAVES);
  ctx.actions.register("foundOrg", (q) => foundMediaOrg(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("paVote", (q) => votePlayersAssociation(ctx.game.state(), q?.billId), SAVES);

  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core) return;
    const d = data(s);
    const u = me(s);
    const isMgr = !u && s.userTeamId != null && Number(s.userTeamId) >= 0;
    const paEligible = !!(isMgr || (u && (Number(u.rating) >= 85 || Number(s.season) >= 3)));
    const paCanVote = paEligible && d?.pa?.lastVoteSeason !== (s.season || 1);
    const abOpen = !!(d?.activeBounty && (d.activeBounty.status === "active" || d.activeBounty.status === "claimable"));
    const peWin = detectPlayoffPickemWindow(s);
    const peOpenAlert = peWin.open && (!d?.pickem?.active || d.pickem.active.eventId !== peWin.eventId) ? 1 : 0;
    ev.core.plugins["live-meta-politics"] = {
      active: true,
      momentum: d?.series?.momentum || 0,
      hasBounty: abOpen,
      pickemOpen: !!peWin.open,
      hasMediaOrg: !!d?.mediaOrg,
      alerts: (paCanVote ? 1 : 0) + (d?.activeBounty?.status === "claimable" ? 1 : 0) + peOpenAlert,
    };
  });

  return {
    deactivate() {
      ctx.rl.panel("momentum", null);
      ctx.rl.panel("bounty", null);
      ctx.rl.panel("scout", null);
    },
  };
};
