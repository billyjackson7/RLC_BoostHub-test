// @ts-check
"use strict";

const M = require("./model");

/**
 * pro-circuit-ops (main process):
 * Implements #8 Silly Season, #9 Meta Eras, #10 Race Engineer Pit-Stop, #13 Deep Contracts & Contract Jail,
 * #14 Loans & Strictly-Gated Emergency Sub, #15* Dynamic Derby Heat, #20 Targeted Scrims,
 * #22 Wealth/Star-Weighted LAN Bootcamps & Jetlag, #23 Bootcamp Ranked Queue,
 * #24 Personality-Driven Secret Tryouts, #27 Wealth-Weighted Org Crisis & Orgless Stack,
 * #28 Teamhouse vs Home Living (100% synced via career-sync).
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      seed: 1,
      eraId: null,
      eraSeason: 0,
      dominoes: [], // active Silly Season chains
      urgentOffer: null, // { id, clubId, clubName, expires, wage, accepted? }
      pitstop: null, // { findings, recommended, chosen, fixtureId }
      clauses: null, // active player contract clauses (#13)
      loan: null, // { fromTeamId, toTeamId, toTeamName, until, buyOption }
      emergencySub: null, // { id, callingTeamId, callingTeamName, callingTeamRank, status: "offer"|"active"|"done", wins, losses, totalScore }
      formerClubs: {}, // teamId -> { teamId, name, departureType, date, prestige }
      scrimFocus: null, // { focus, until, used }
      bootcamp: null, // { lanName, hostRegion, early, orgFunded, copaid, until, jetlagUntil }
      secretTryout: null, // { kind: "incoming_threat"|"user_covert", mateId?, mateName?, targetClubId?, targetClubName?, date, resolved? }
      orgCrisis: null, // { stage: "delayed"|"orgless", weeksDelayed, orgName, stackName, stackTag, since }
      housingMode: "home", // "home" | "teamhouse"
      activeHouseEvent: null,
      lastHouseEventDate: null,
      lastKnownTeamId: null,
    }),
  });

  /** only a creator (plugin "creator-path"): no club asks for them as a player */
  const creatorOnly = (/** @type {any} */ s) => ctx.services.has("creator-path") && ctx.services.get("creator-path").only?.(s) === true;
  const sync = () => {
    try { return ctx.services.get("career-sync"); } catch { return null; }
  };
  const tr = (/** @type {any} */ e, /** @type {any} */ v) => (sync() ? sync().tr(e, v) : typeof e === "string" ? e : (e?.en || ""));
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => {
    try { return ctx.settings.get(k, s); } catch { return true; }
  };
  const addDays = (/** @type {string} */ d, /** @type {number} */ n) => (sync() ? sync().model.addDays(d, n) : d);
  const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) => (sync() ? sync().model.daysBetween(a, b) : 0);
  const scaleOf = (/** @type {any} */ state) => {
    try {
      const rm = ctx.game.get("league", "realMoney");
      if (typeof rm === "function") return rm(state) ? 1 : 10;
    } catch {}
    return state && state.economy && state.economy !== "real" ? 10 : 1;
  };
  const squadOf = (/** @type {any} */ state, /** @type {boolean} */ excludeUser = false) => {
    const s = sync();
    if (s && typeof s.clubSquad === "function") return s.clubSquad(state, { excludeUser });
    if (!state || state.userTeamId == null || Number(state.userTeamId) < 0) return [];
    const u = me(state);
    return (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.teamId === state.userTeamId && (!excludeUser || !u || p.id !== u.id));
  };
  /** Map vanilla RL Career Hub playstyles (bruiser/relentless/tiki_taka/anticipate/technical/trickster) to canonical MegaPack keys */
  const VANILLA_STYLE_MAP = {
    bruiser: "aggressive",
    relentless: "aggressive",
    tiki_taka: "playmaker",
    anticipate: "positional",
    technical: "mechanical",
    trickster: "mechanical",
    boost_hungry: "boost-greedy",
    anchor: "defensive",
  };
  function canonicalStyleOf(/** @type {any} */ player, /** @type {any} */ state) {
    const raw = player?.playstyle || player?.style || (state?.playstyles && state.playstyles[player?.id]);
    const val = raw && typeof raw === "object" ? (raw.main || raw.id || "") : raw;
    if (val) {
      const k = String(val).toLowerCase();
      return VANILLA_STYLE_MAP[/** @type {keyof typeof VANILLA_STYLE_MAP} */ (k)] || k;
    }
    const keys = ["mechanical", "playmaker", "positional", "aggressive", "defensive", "boost-greedy"];
    const h = Math.abs((Number(player?.id) || 1) * 2654435761) >>> 0;
    return keys[h % keys.length];
  }
  const isBenched = (/** @type {any} */ u, /** @type {any} */ state) => !!(u && (u.benched || u.squadRole === "sub" || Number(u.benchedRun) > 0 || state?.careerRole?.role === "sub"));
  const movePlayerClub = (/** @type {any} */ state, /** @type {any} */ p, /** @type {number} */ toTeamId) => {
    if (!state || !p) return;
    const oldTeam = (state.teams || []).find((/** @type {any} */ t) => t && t.id === p.teamId);
    const newTeam = (state.teams || []).find((/** @type {any} */ t) => t && t.id === toTeamId);
    if (oldTeam && Array.isArray(oldTeam.playerIds)) oldTeam.playerIds = oldTeam.playerIds.filter((/** @type {any} */ id) => id !== p.id);
    if (newTeam && Array.isArray(newTeam.playerIds) && !newTeam.playerIds.includes(p.id)) newTeam.playerIds.push(p.id);
    p.teamId = toTeamId;
    if (p.id === state.userPlayerId) state.userTeamId = toTeamId;
  };

  function data(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!Array.isArray(d.dominoes)) d.dominoes = [];
    if (!d.formerClubs) d.formerClubs = {};
    return d;
  }

  function rankOfTeam(/** @type {any} */ state, /** @type {any} */ teamId) {
    if (teamId == null || teamId < 0) return 999;
    const teams = (state.teams || []).filter((/** @type {any} */ t) => t && !t.national && !t.rlcFreeAgent);
    const ranked = teams
      .map((/** @type {any} */ t) => {
        const pls = (state.players || []).filter((/** @type {any} */ p) => p && p.teamId === t.id && !p.retired);
        const avg = pls.length ? pls.reduce((a, p) => a + (Number(p.rating) || 65), 0) / pls.length : 60;
        return { id: t.id, avg };
      })
      .sort((a, b) => b.avg - a.avg);
    const idx = ranked.findIndex((x) => x.id === teamId);
    return idx >= 0 ? idx + 1 : 99;
  }

  function peekEra(/** @type {any} */ state) {
    const d = data(state);
    if (!state || !d || !setting("metaEras", state)) return M.META_ERAS[0];
    return M.eraForSeason(state.season || 1, d.seed || 1);
  }

  function currentEra(/** @type {any} */ state) {
    const d = data(state);
    if (!state || !d) return M.META_ERAS[0];
    if (!setting("metaEras", state)) {
      if (d.eraId) {
        d.eraId = null;
        if (sync()) sync().setBotMod(state, "meta-era", null);
      }
      return M.META_ERAS[0];
    }
    const era = M.eraForSeason(state.season || 1, d.seed || 1);
    if (d.eraId !== era.id) {
      d.eraId = era.id;
      d.eraSeason = state.season || 1;
      if (sync()) sync().setBotMod(state, "meta-era", { ...era.botBias, label: era.label });
    }
    return era;
  }

  // Rating modifier: Meta Era (#9) + Targeted Scrim (#20) + Jetlag (#22) — strictly read-only & FA-safe!
  ctx.career.modify(
    "rating",
    (player, state) => {
      if (!player || !state || state.kickoff) return 0;
      const d = data(state);
      let delta = 0;
      if (setting("metaEras", state)) {
        const era = peekEra(state);
        delta += M.eraRatingDelta(era, canonicalStyleOf(player, state));
      }
      const myTeamId = state.userTeamId != null && Number(state.userTeamId) >= 0 ? Number(state.userTeamId) : -999;
      const onMyClub = player.teamId === myTeamId || (myTeamId === -999 && player.id === state.userPlayerId);
      if (d && onMyClub) {
        if (d.scrimFocus && !d.scrimFocus.used && (!d.scrimFocus.until || d.scrimFocus.until >= state.currentDate)) {
          const sf = M.SCRIM_FOCUSES[/** @type {keyof typeof M.SCRIM_FOCUSES} */ (d.scrimFocus.focus)];
          if (sf) delta += sf.ratingBonus;
        }
        if (d.bootcamp && d.bootcamp.jetlagUntil && d.bootcamp.jetlagUntil >= state.currentDate) {
          delta -= 1.5;
        }
      }
      return delta;
    },
    "Pro Circuit Ops (Era / Scrim / Jetlag)"
  );

  // ------------------------------------------------------------------ #8 Silly Season Dominoes
  function triggerSillySeasonDomino(/** @type {any} */ state, /** @type {any} */ starPlayer, /** @type {any} */ toTeam) {
    const d = data(state);
    if (!state || !d || !starPlayer || !toTeam) return null;
    const teams = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== toTeam.id && !t.national && !t.rlcFreeAgent).slice(0, 4);
    const chain = {
      id: `dom:${state.currentDate}:${starPlayer.id}`,
      date: state.currentDate,
      catalyst: `${starPlayer.name} → ${toTeam.name}`,
      steps: [
        { step: 1, club: toTeam.name, event: tr({ en: `Signed ${starPlayer.name} — roster slot opened elsewhere`, ru: `Подписали ${starPlayer.name} — запущен эффект домино`, de: `${starPlayer.name} verpflichtet – Dominoeffekt gestartet` }) },
        ...teams.map((/** @type {any} */ t, i) => ({
          step: i + 2,
          club: t.name,
          event: tr({ en: `Scrambling for replacement (buyouts rising +${(i + 1) * 8}%)`, ru: `Срочно ищут замену (выкупы выросли на +${(i + 1) * 8}%)`, de: `Sucht Ersatz (Ablösen +${(i + 1) * 8}%)` }),
        })),
      ],
    };
    d.dominoes.unshift(chain);
    if (d.dominoes.length > 8) d.dominoes.length = 8;

    const u = me(state);
    // (without a club there is nothing to be bought out of: Road to Pro and the free agency bring their own offers)
    if (u && hasProClub(state) && !creatorOnly(state) && teams[0] && teams[0].id !== u.teamId) {
      const expires = addDays(state.currentDate || "2026-01-01", 3);
      d.urgentOffer = { id: `urg:${chain.id}`, clubId: teams[0].id, clubName: teams[0].name, expires, wage: Math.round((Number(u.wage) || 2000) * 1.25), status: "open" };
      ctx.career.mail({
        title: tr({ en: `URGENT 72h Silly Season Window: ${teams[0].name}`, ru: `СРОЧНО 72ч Silly Season: ${teams[0].name}`, de: `DRINGEND 72h Silly Season: ${teams[0].name}` }),
        body: tr({
          en: `${starPlayer.name}'s move triggered a transfer domino! ${teams[0].name} need an answer by ${expires} before signing Plan B.`,
          ru: `Переход ${starPlayer.name} запустил эффект домино! ${teams[0].name} ждут ответа до ${expires}, иначе подпишут план Б.`,
          de: `${starPlayer.name}s Wechsel löste eine Domino-Kette aus! ${teams[0].name} erwartet Antwort bis ${expires}.`,
        }),
      }, state);
    }
    return chain;
  }

  const noClubYet = () => ({ ok: false, error: "no-club", message: tr({ en: "You are a free agent. Sign with a club first, through a trial or an offer.", ru: "Ты свободный агент. Сначала подпиши контракт с клубом: через просмотр или оффер.", de: "Du bist vereinslos. Unterschreib zuerst bei einem Club, über ein Probetraining oder ein Angebot." }) });
  function respondUrgentOffer(/** @type {any} */ state, /** @type {"accept"|"decline"} */ decision) {
    const d = data(state);
    const u = me(state);
    if (!d || !u || !d.urgentOffer || d.urgentOffer.status !== "open") return { ok: false, error: "none", message: tr({ en: "No active 72h Silly Season offer.", ru: "Нет активного срочного оффера.", de: "Kein dringendes Angebot aktiv." }) };
    if (decision === "accept") {
      if (!hasProClub(state)) {
        d.urgentOffer.status = "expired";
        return noClubYet();
      }
      const oldTeam = (state.teams || []).find((/** @type {any} */ t) => t && t.id === u.teamId);
      if (oldTeam) registerFormerClub(state, oldTeam, "rival_move");
      movePlayerClub(state, u, d.urgentOffer.clubId);
      u.wage = Math.max(Number(u.wage) || 0, Number(d.urgentOffer.wage) || 2500);
      d.lastKnownTeamId = u.teamId;
      d.urgentOffer.status = "accepted";
      ctx.career.remember({ type: "transfer:silly-season", text: `${u.name} jumped to ${d.urgentOffer.clubName} during Silly Season Dominoes`, players: [u.id], teams: [d.urgentOffer.clubId] });
      return { ok: true, accepted: true, clubName: d.urgentOffer.clubName };
    }
    d.urgentOffer.status = "declined";
    return { ok: true, accepted: false };
  }

  function respondEmergencySub(/** @type {any} */ state, /** @type {"accept"|"decline"} */ decision) {
    const d = data(state);
    const u = me(state);
    if (!d || !u || !d.emergencySub || d.emergencySub.status !== "offer") return { ok: false, error: "none", message: tr({ en: "No active Emergency Sub call.", ru: "Нет активного вызова стендином.", de: "Kein Notfall-Einsatz offen." }) };
    if (decision === "decline") {
      d.emergencySub.status = "declined";
      return { ok: true, accepted: false };
    }
    d.emergencySub.status = "active";
    const rand = ctx.career.rand(`esub-run:${state.currentDate}:${u.id}`);
    const wins = 1 + Math.floor(rand() * 3);
    const losses = rand() < 0.45 ? 0 : 1;
    const avgScore = Math.round(320 + (Number(u.rating) || 75) * 3.5 + rand() * 90);
    return completeEmergencySub(state, { wins, losses, avgScore });
  }

  // ------------------------------------------------------------------ #10 Race Engineer Pit-Stop
  function preparePitStop(/** @type {any} */ state, /** @type {any} */ telemetry) {
    const d = data(state);
    if (!d || !setting("raceEngineer", state)) return null;
    const analysis = M.analyzeGameTelemetry(telemetry || { ourGoals: 1, oppGoals: 2, ourShots: 4, oppShots: 8, ourSaves: 3 });
    d.pitstop = { ...analysis, chosen: null, date: state.currentDate };
    return d.pitstop;
  }

  function applyPitStopDirective(/** @type {any} */ state, /** @type {string} */ directiveId) {
    const d = data(state);
    const dir = M.PITSTOP_DIRECTIVES[/** @type {keyof typeof M.PITSTOP_DIRECTIVES} */ (directiveId)];
    if (!d || !dir) return { ok: false, error: "invalid", message: tr({ en: "Unknown Race Engineer directive.", ru: "Неизвестная директива инженера.", de: "Unbekannte Anweisung." }) };
    if (!hasScrimSquad(state)) return { ok: false, error: "no-squad", message: tr({ en: "Race Engineer pit-stops unlock once you join a Pro Club or 3-player stack.", ru: "Гоночный инженер открывается в про-клубе или стаке из 3 игроков.", de: "Renningenieur ab Pro-Club oder 3er-Stack." }) };
    if (!d.pitstop) d.pitstop = { findings: [], recommended: directiveId, date: state.currentDate };
    d.pitstop.chosen = directiveId;
    if (sync()) sync().setBotMod(state, "pitstop", { ...dir.botMod, until: addDays(state.currentDate || "2026-01-01", 1) });
    ctx.rl.notice({ title: tr({ en: "Race Engineer", ru: "Гоночный инженер", de: "Renningenieur" }), text: tr(dir.label), color: "#38bdf8", seconds: 4 });
    return { ok: true, directive: directiveId };
  }

  // ------------------------------------------------------------------ #13 Deep Contracts & Contract Jail (Player + Manager Club Star!)
  function ensureClauses(/** @type {any} */ state) {
    const d = data(state);
    const u = me(state) || squadOf(state, false)[0];
    if (!d || !u) return null;
    // Road to Pro's free agent: the stand-in is no club that could write clauses
    if (standIn(state)) return null;
    if (!d.clauses) d.clauses = M.defaultClauses({ wage: u.wage || 2000, rating: u.rating || 75, scale: scaleOf(state) });
    // Enforce RLCS Players Association Anti-Contract-Jail buyout cap (#B3) if enacted!
    const paEnacted = state?.rlcCore?.plugins?.["live-meta-politics"]?.data?.pa?.enactedLaws || [];
    if (paEnacted.includes("anti_jail_cap")) {
      const cap = Math.round((d.clauses.marketValue || 40000) * 1.6);
      if (d.clauses.buyout > cap) d.clauses.buyout = cap;
    }
    return d.clauses;
  }

  function negotiateClauses(/** @type {any} */ state, /** @type {any} */ patch) {
    if (me(state) && !hasProClub(state)) return noClubYet();
    const c = ensureClauses(state);
    if (!c) return { ok: false, error: "career", message: tr({ en: "No active roster contract found.", ru: "Нет активного контракта.", de: "Kein aktiver Vertrag gefunden." }) };
    if (patch.buyout != null && Number.isFinite(Number(patch.buyout))) {
      let nextB = Math.max(5000, Math.round(Number(patch.buyout)));
      const paEnacted = state?.rlcCore?.plugins?.["live-meta-politics"]?.data?.pa?.enactedLaws || [];
      if (paEnacted.includes("anti_jail_cap")) nextB = Math.min(nextB, Math.round((c.marketValue || 40000) * 1.6));
      c.buyout = nextB;
    }
    if (patch.prizeSplit != null && Number.isFinite(Number(patch.prizeSplit))) c.prizeSplit = M.clamp(Math.round(Number(patch.prizeSplit)), 80, 100);
    if (typeof patch.missedLanExit === "boolean") c.missedLanExit = patch.missedLanExit;
    if (typeof patch.playtimeGuarantee === "boolean") c.playtimeGuarantee = patch.playtimeGuarantee;
    if (["none", "min_streams", "blackout_48h"].includes(patch.streamClause)) c.streamClause = patch.streamClause;
    return { ok: true, clauses: c };
  }

  function escapeContractJail(/** @type {any} */ state, /** @type {"insider"|"twitlonger"|"shark"|"self_buyout"} */ route) {
    const u = me(state);
    const d = data(state);
    const c = ensureClauses(state);
    if (u && !hasProClub(state)) return noClubYet();
    if (!u || !d || !c) return { ok: false, error: "career", message: tr({ en: "Player career required.", ru: "Доступно в карьере игрока.", de: "Nur in Spielerkarriere." }) };
    const jailed = M.isContractJailed({ benched: isBenched(u, state), clauses: c, rating: u.rating, scale: scaleOf(state) }) || (sync() && sync().hasTag(state, "contract_jail"));
    if (!jailed) return { ok: false, error: "not-jailed", message: tr({ en: "You are not currently in Contract Jail.", ru: "Ты сейчас не в контрактной тюрьме.", de: "Du bist nicht im Contract Jail." }) };
    const today = state.currentDate || "2026-01-01";
    if (d.lastJailEscapeDate && daysBetween(d.lastJailEscapeDate, today) < 14) {
      return { ok: false, error: "cooldown", message: tr({ en: "Wait 14 days before another buyout campaign.", ru: "Подожди 14 дней перед следующей попыткой снизить выкуп.", de: "14 Tage Abklingzeit." }) };
    }
    if (route === "self_buyout") {
      const pay = Math.round(c.buyout * 0.45);
      if (!ctx.career.money(-pay, "Partial self-buyout from Contract Jail", state)) return { ok: false, error: "money", message: tr({ en: "Not enough funds for partial self-buyout.", ru: "Недостаточно средств для частичного самовыкупа.", de: "Nicht genug Geld." }) };
      c.buyout = Math.round(c.buyout * 0.35);
      d.lastJailEscapeDate = today;
      if (sync()) sync().removeTag(state, "contract_jail");
      return { ok: true, route, newBuyout: c.buyout, paid: pay };
    }
    const cut = route === "shark" ? 0.55 : route === "insider" ? 0.72 : 0.65;
    c.buyout = Math.round(c.buyout * cut);
    d.lastJailEscapeDate = today;
    if (sync()) sync().removeTag(state, "contract_jail");
    if (u.teamId >= 0) ctx.career.relate(`club:${u.teamId}`, u.id, -18, `jail-escape:${route}`);
    ctx.career.post({
      name: "ShiftPulseRL",
      handle: "ShiftPulseRL",
      text: tr({
        en: `#Free${String(u.name || "Pro").replace(/\s+/g, "")} is trending — org forced to slash buyout to $${c.buyout.toLocaleString("en-US")}!`,
        ru: `Тег #Free${String(u.name || "Pro").replace(/\s+/g, "")} в трендах — орге пришлось снизить выкуп до $${c.buyout.toLocaleString("en-US")}!`,
        de: `#Free${String(u.name || "Pro").replace(/\s+/g, "")} trendet – Ablöse auf $${c.buyout.toLocaleString("en-US")} gesenkt!`,
      }),
    }, state);
    return { ok: true, route, newBuyout: c.buyout };
  }

  // ------------------------------------------------------------------ #14 Loans & Strictly-Gated Emergency Sub
  function requestLoan(/** @type {any} */ state, /** @type {any} */ targetTeamId) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !(u.teamId >= 0) || standIn(state)) return { ok: false, error: "no-club", message: tr({ en: "Sign with a pro club first before requesting a loan.", ru: "Сначала подпиши контракт с клубом, чтобы запрашивать аренду.", de: "Unterschreibe zuerst bei einem Club für eine Leihe." }) };
    if (d.loan) return { ok: false, error: "already-loaned", message: tr({ en: `Already on loan at ${d.loan.toTeamName} until ${d.loan.until}.`, ru: `Ты уже в аренде в ${d.loan.toTeamName} до ${d.loan.until}.`, de: `Bereits verliehen an ${d.loan.toTeamName}.` }) };
    const eligible = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== u.teamId && !t.national && !t.rlcFreeAgent);
    const dest = targetTeamId != null
      ? eligible.find((/** @type {any} */ t) => t.id === Number(targetTeamId))
      : eligible[Math.abs((state.season || 1) * 11 + (Number(u.id) || 1)) % Math.max(1, eligible.length)];
    if (!dest) return { ok: false, error: "no-dest", message: tr({ en: "No eligible destination club found.", ru: "Не найден подходящий клуб для аренды.", de: "Kein Zielclub gefunden." }) };
    const parentId = u.teamId;
    d.loan = { fromTeamId: parentId, toTeamId: dest.id, toTeamName: dest.name, until: addDays(state.currentDate || "2026-01-01", 60), buyOption: Math.round((ensureClauses(state)?.buyout || 50000) * 0.8) };
    movePlayerClub(state, u, dest.id);
    d.lastKnownTeamId = dest.id; // Prevent falsely flagging parent club as rival_move derby!
    ctx.career.remember({ type: "transfer:loan", text: `${u.name} loaned to ${dest.name}`, players: [u.id], teams: [parentId, dest.id] });
    return { ok: true, loan: d.loan };
  }

  function tryOfferEmergencySub(/** @type {any} */ state, /** @type {any} */ callingTeam, /** @type {{ officialSubUnavailable?: boolean }} */ opts = {}) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !callingTeam) return { ok: false, reason: "invalid" };
    if (creatorOnly(state)) return { ok: false, reason: "creator" };
    const teamPlayers = (state.players || []).filter((/** @type {any} */ p) => p && p.teamId === callingTeam.id && !p.retired);
    const avgOvr = teamPlayers.length ? teamPlayers.reduce((a, p) => a + (Number(p.rating) || 70), 0) / teamPlayers.length : 78;
    const bestRel = teamPlayers.reduce((best, p) => Math.max(best, Number(ctx.career.score(p.id, u.id)) || 0), -100);
    const cRank = u.teamId >= 0 ? rankOfTeam(state, u.teamId) : null;
    const tRank = rankOfTeam(state, callingTeam.id);

    const check = M.evaluateEmergencySubEligibility({
      candidateRating: Number(u.rating) || 65,
      candidateFollowers: Number(u.followers) || 0,
      currentTeamRank: cRank,
      callingTeamRank: tRank,
      callingTeamAvgRating: avgOvr,
      relationScore: bestRel,
      officialSubUnavailable: opts.officialSubUnavailable !== false,
    });
    if (!check.eligible) return { ok: false, reason: check.reason };

    d.emergencySub = {
      id: `esub:${state.currentDate}:${callingTeam.id}`,
      callingTeamId: callingTeam.id,
      callingTeamName: callingTeam.name,
      callingTeamRank: tRank,
      status: "offer",
      date: state.currentDate,
      wins: 0,
      losses: 0,
      totalScore: 0,
    };
    ctx.career.mail({
      title: tr({ en: `EMERGENCY SUB CALL: ${callingTeam.name} need you!`, ru: `ЭКСТРЕННЫЙ СТЕНДИН: ${callingTeam.name} зовут на LAN!`, de: `NOTFALL-ERSATZ: ${callingTeam.name} ruft dich!` }),
      body: tr({
        en: `Both a starter and official sub are sidelined at ${callingTeam.name} (Rank #${tRank}). Step in as Emergency Sub — a standout run can earn a real trial or buyout offer!`,
        ru: `У ${callingTeam.name} (#${tRank}) выбыли и игрок основы, и запасной. Выйди стендином — мощная игра принесёт реальный оффер на трайаут или выкуп!`,
        de: `${callingTeam.name} (#${tRank}) braucht dringend einen Ersatzspieler – glänze für ein echtes Angebot!`,
      }),
    }, state);
    return { ok: true, offer: d.emergencySub };
  }

  function completeEmergencySub(/** @type {any} */ state, /** @type {{ wins: number, losses: number, avgScore: number }} */ perf) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !d.emergencySub) return { ok: false, error: "none" };
    const out = M.evaluateEmergencySubOutcome({ ...perf, callingTeamRank: d.emergencySub.callingTeamRank });
    u.followers = (Number(u.followers) || 0) + out.followersGain;
    d.emergencySub.status = "done";
    d.emergencySub.outcome = out;
    if (out.offerType && !creatorOnly(state)) {
      ctx.career.mail({
        title: tr({ en: `${d.emergencySub.callingTeamName} want to sign you after Emergency Sub run!`, ru: `${d.emergencySub.callingTeamName} предлагают ${out.offerType === "buyout" ? "выкуп" : "трайаут"} после твоей игры стендином!`, de: `${d.emergencySub.callingTeamName} macht dir nach dem Einsatz ein Angebot!` }),
        body: tr({ en: `Exceptional stand-in performance! Offer type: ${out.offerType.toUpperCase()}.`, ru: `Выдающееся выступление! Тип оффера: ${out.offerType.toUpperCase()}.`, de: `Überragender Einsatz! Angebot: ${out.offerType.toUpperCase()}.` }),
      }, state);
    }
    return { ok: true, outcome: out };
  }

  // ------------------------------------------------------------------ #15* Derby Heat
  function registerFormerClub(/** @type {any} */ state, /** @type {any} */ team, /** @type {string} */ departureType = "clean_expiry") {
    const d = data(state);
    if (!d || !team) return;
    d.formerClubs[String(team.id)] = {
      teamId: team.id,
      name: team.name,
      prestige: Number(team.prestige) || (M.isRichFlagshipOrg(team) ? 90 : 55),
      departureType,
      date: state.currentDate,
    };
  }

  function derbyHeatAgainst(/** @type {any} */ state, /** @type {any} */ oppTeamId) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { heat: 0, tier: "none", mindMult: 1 };
    const rec = d.formerClubs[String(oppTeamId)];
    if (!rec) return { heat: 0, tier: "none", mindMult: 1 };
    return M.computeDerbyHeat({
      playerRating: Number(u.rating) || 70,
      followers: Number(u.followers) || 0,
      clubPrestige: rec.prestige,
      departureType: rec.departureType,
    });
  }

  const hasProClub = (/** @type {any} */ state) => {
    if (!state) return false;
    const u = me(state);
    const tid = u ? u.teamId : state.userTeamId;
    if (tid == null || Number(tid) < 0) return false;
    const tm = (state.teams || []).find((/** @type {any} */ t) => t && t.id === Number(tid));
    return !!(tm && !tm.rlcFreeAgent);
  };
  /** the user's own player on Road to Pro's stand-in team: without a club (road-to-pro) */
  const standIn = (/** @type {any} */ state) => {
    const u = me(state);
    return !!u && (state.teams || []).some((/** @type {any} */ t) => t && t.rlcFreeAgent && t.id === u.teamId);
  };
  const hasScrimSquad = (/** @type {any} */ state) => {
    if (hasProClub(state)) return true;
    const rtp = state?.rlcCore?.plugins?.["road-to-pro"]?.data;
    return !!(rtp && Array.isArray(rtp.stack) && rtp.stack.length >= 2);
  };

  // ------------------------------------------------------------------ Targeted Scrims (Real Invites w/ Accept/Decline + Play in RL or Sim!)
  let scrimHooksOff = null;
  function uninstallScrimHooks() {
    if (scrimHooksOff) {
      for (const off of scrimHooksOff) { try { off(); } catch {} }
      scrimHooksOff = null;
    }
  }

  function avgOvrOfTeam(/** @type {any} */ state, /** @type {number} */ teamId) {
    const pls = (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.teamId === teamId);
    if (!pls.length) return 75;
    return Math.round(pls.reduce((a, p) => a + (Number(p.rating) || 75), 0) / pls.length);
  }

  function listScrimTargets(/** @type {any} */ state, /** @type {number} */ limit = 8) {
    if (!state || !Array.isArray(state.teams)) return [];
    const u = me(state);
    const myTeamId = u ? u.teamId : state.userTeamId;
    const mySquad = squadOf(state, false);
    const myAvg = mySquad.length
      ? Math.round(mySquad.reduce((a, p) => a + (Number(p.rating) || 60), 0) / mySquad.length)
      : Number(u?.rating) || 55;
    const myClub = myTeamId >= 0 ? state.teams.find((t) => t && t.id === myTeamId) : null;
    const myReg = String(myClub?.region || state.userRegion || "eu").toLowerCase();
    const clubs = state.teams.filter((/** @type {any} */ t) => t && t.id !== myTeamId && !t.national && !t.rlcFreeAgent && !t.duelSide);
    const scored = clubs.map((t) => {
      const oppAvg = avgOvrOfTeam(state, t.id);
      const sameReg = String(t.region || "").toLowerCase() === myReg;
      const gap = oppAvg - myAvg;
      const rel = u ? Number(ctx.career.score(`club:${t.id}`, u.id)) || 0 : 0;
      const acceptChance = gap > 14 ? 0 : M.clamp(Math.round((0.88 - Math.max(0, gap - 2) * 0.055 + rel * 0.004) * 100), 12, 96);
      return {
        teamId: t.id,
        name: t.name,
        region: String(t.region || myReg).toUpperCase(),
        sameReg,
        avgOvr: oppAvg,
        prestige: Number(t.prestige) || 50,
        acceptChance,
      };
    });
    return scored
      .sort((a, b) => (b.sameReg ? 1 : 0) - (a.sameReg ? 1 : 0) || Math.abs(a.avgOvr - myAvg) - Math.abs(b.avgOvr - myAvg))
      .slice(0, limit);
  }

  function setScrimFocus(/** @type {any} */ state, /** @type {string} */ focusId) {
    const d = data(state);
    const sf = M.SCRIM_FOCUSES[/** @type {keyof typeof M.SCRIM_FOCUSES} */ (focusId)];
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    if (!d || !sf || (!u && !isMgr)) return { ok: false, error: "invalid", message: tr({ en: "Cannot set scrim focus right now.", ru: "Сейчас нельзя задать фокус скримов.", de: "Scrim-Fokus nicht möglich." }) };
    if (!hasScrimSquad(state)) {
      return {
        ok: false,
        error: "no-squad",
        message: tr({
          en: "Join a Pro Club or form a 3-player Road to Pro stack to book team scrims.",
          ru: "Вступи в про-клуб или собери стак из 3 игроков в Road to Pro, чтобы играть командные скримы.",
          de: "Tritt einem Club oder 3er-Stack bei, um Scrims zu buchen.",
        }),
      };
    }
    const today = state.currentDate || "2026-01-01";
    if (d.lastScrimDate && daysBetween(d.lastScrimDate, today) < 3) {
      const wait = 3 - daysBetween(d.lastScrimDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next targeted scrim ready in ${wait} days.`, ru: `Следующий целевой скрим через ${wait} дн.`, de: `Nächster Scrim in ${wait} Tagen.` }) };
    }
    d.scrimFocus = { focus: focusId, until: addDays(today, 5), used: false };
    d.lastScrimDate = today;
    const squad = squadOf(state, !isMgr);
    if (u) {
      for (const m of squad) {
        if (sync()) sync().setRelationBoth(state, m.id, u.id, sf.chemBonus, `scrim:${focusId}`);
        else ctx.career.relate(m.id, u.id, sf.chemBonus, `scrim:${focusId}`);
      }
    } else {
      for (let i = 0; i < squad.length; i++) {
        for (let j = i + 1; j < squad.length; j++) {
          ctx.career.relate(squad[i].id, squad[j].id, sf.chemBonus, `scrim:${focusId}`);
          ctx.career.relate(squad[j].id, squad[i].id, sf.chemBonus, `scrim:${focusId}`);
        }
      }
    }
    return { ok: true, focus: focusId, bonus: sf.ratingBonus, chemGain: sf.chemBonus };
  }

  function inviteScrim(/** @type {any} */ state, /** @type {{ oppTeamId?: any, focus?: string }} */ q = {}) {
    const d = data(state);
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    if (!d || (!u && !isMgr)) return { ok: false, error: "career" };
    if (!hasScrimSquad(state)) {
      return {
        ok: false,
        error: "no-squad",
        message: tr({
          en: "Sign with a Pro Club or form a 3-player Road to Pro stack before inviting teams to scrim.",
          ru: "Подпиши контракт с клубом или собери стак из 3 игроков в Road to Pro, чтобы звать команды на скрим.",
          de: "Club-Vertrag oder 3er-Stack erforderlich.",
        }),
      };
    }
    const today = state.currentDate || "2026-01-01";
    if (d.activeScrim && d.activeScrim.status === "ready") {
      return { ok: false, error: "already-booked", message: tr({ en: `Scrim vs ${d.activeScrim.oppName} is already booked — play or simulate it first.`, ru: `Скрим против ${d.activeScrim.oppName} уже назначен — сначала сыграй или симулируй его.`, de: `Scrim gegen ${d.activeScrim.oppName} ist schon gebucht.` }) };
    }
    const targets = listScrimTargets(state, 999);
    const target = q.oppTeamId != null ? targets.find((t) => String(t.teamId) === String(q.oppTeamId)) : targets[0];
    if (!target) return { ok: false, error: "no-target", message: tr({ en: "No opponent club available to scrim.", ru: "Нет доступных команд для скрима.", de: "Kein Gegner verfügbar." }) };
    const focusId = M.SCRIM_FOCUSES[/** @type {keyof typeof M.SCRIM_FOCUSES} */ (q.focus)] ? String(q.focus) : (d.scrimFocus?.focus || "passing_chem");
    const rand = ctx.career.rand(`scrim-inv:${today}:${target.teamId}:${d.scrimSeq || 0}`);
    d.scrimSeq = (Number(d.scrimSeq) || 0) + 1;
    const accepted = target.acceptChance > 0 && rand() * 100 < target.acceptChance;
    if (!accepted) {
      return {
        ok: false,
        declined: true,
        error: "declined",
        oppName: target.name,
        message: tr({
          en: `${target.name} (${target.avgOvr} OVR) declined your scrim invite — try a closer-tier team or build club rep.`,
          ru: `${target.name} (${target.avgOvr} OVR) отклонили приглашение на скрим — попробуй команду ближе по уровню.`,
          de: `${target.name} (${target.avgOvr} OVR) hat die Scrim-Einladung abgelehnt.`,
        }),
      };
    }
    d.activeScrim = {
      id: `scrim:${today}:${d.scrimSeq}`,
      oppTeamId: target.teamId,
      oppName: target.name,
      oppAvgOvr: target.avgOvr,
      focus: focusId,
      bestOf: 3,
      date: today,
      status: "ready",
    };
    return { ok: true, accepted: true, scrim: d.activeScrim };
  }

  function settleScrimResult(/** @type {any} */ state, /** @type {{ won: boolean, ourWins: number, oppWins: number, how: "rl"|"sim" }} */ res) {
    const d = data(state);
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    if (!d || !d.activeScrim) return { ok: false, error: "no-scrim" };
    const sc = d.activeScrim;
    const sf = M.SCRIM_FOCUSES[/** @type {keyof typeof M.SCRIM_FOCUSES} */ (sc.focus)] || M.SCRIM_FOCUSES.passing_chem;
    const today = state.currentDate || "2026-01-01";
    const chemGain = sf.chemBonus + (res.won ? 2 : 0);
    const squad = squadOf(state, !isMgr);
    if (u) {
      for (const m of squad) {
        if (sync()) sync().setRelationBoth(state, m.id, u.id, chemGain, `scrim:${sc.focus}`);
        else ctx.career.relate(m.id, u.id, chemGain, `scrim:${sc.focus}`);
        ctx.career.nudge(m, { fatigue: 4, mind: res.won ? 3 : -1 }, "scrim-block");
      }
      ctx.career.nudge(u, { fatigue: 4, mind: res.won ? 4 : -1 }, "scrim-block");
    } else {
      for (let i = 0; i < squad.length; i++) {
        ctx.career.nudge(squad[i], { fatigue: 4, mind: res.won ? 3 : -1 }, "scrim-block");
        for (let j = i + 1; j < squad.length; j++) {
          ctx.career.relate(squad[i].id, squad[j].id, chemGain, `scrim:${sc.focus}`);
          ctx.career.relate(squad[j].id, squad[i].id, chemGain, `scrim:${sc.focus}`);
        }
      }
    }
    d.scrimFocus = { focus: sc.focus, until: addDays(today, 5), used: false };
    d.lastScrimDate = today;
    const entry = { id: sc.id, date: today, oppName: sc.oppName, focus: sc.focus, won: res.won, score: `${res.ourWins}-${res.oppWins}`, chemGain, ratingBonus: sf.ratingBonus, how: res.how };
    d.scrimHistory = [entry, ...(Array.isArray(d.scrimHistory) ? d.scrimHistory : [])].slice(0, 15);
    d.activeScrim = null;
    return { ok: true, ...entry };
  }

  let startedAt = 0;
  function playScrim(/** @type {any} */ state, /** @type {{ how?: "rl"|"sim" }} */ q = {}) {
    const d = data(state);
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    if (!d || (!u && !isMgr) || !d.activeScrim) {
      return { ok: false, error: "no-scrim", message: tr({ en: "Invite a team to scrim first.", ru: "Сначала пригласи команду на скрим.", de: "Lade zuerst ein Team zum Scrim ein." }) };
    }
    const sc = d.activeScrim;
    const how = q.how === "rl" && u ? "rl" : "sim";
    if (how === "rl") {
      const play = (() => { try { return ctx.game.get("main", "playMatch"); } catch { return null; } })();
      if (typeof play !== "function" || ctx.game.matchRunning()) {
        return { ok: false, error: "no-rl", message: tr({ en: "Rocket League launcher is busy or unavailable — use Simulate.", ru: "Запуск Rocket League недоступен — используй Симуляцию.", de: "Rocket League nicht verfügbar." }) };
      }
      uninstallScrimHooks();
      dropOpenScrim(state);
      const myTeamId = u.teamId >= 0 ? u.teamId : (state.teams || [])[0]?.id;
      const oppTeam = (state.teams || []).find((t) => t && t.id === sc.oppTeamId);
      if (myTeamId == null || !oppTeam) return { ok: false, error: "club" };
      const myLineup = [u.id, ...squadOf(state, true).slice(0, 2).map((p) => p.id)];
      const oppLineup = (state.players || []).filter((p) => p && !p.retired && p.teamId === oppTeam.id).slice(0, 3).map((p) => p.id);
      const fid = (Number(state.nextId) || 9500) + 1;
      state.nextId = fid + 1;
      const fx = {
        id: fid,
        kickoff: true,
        teamSize: 3,
        lineups: { [myTeamId]: myLineup, [oppTeam.id]: oppLineup },
        homeId: myTeamId,
        awayId: oppTeam.id,
        date: state.currentDate,
        played: false,
        overtime: false,
        userPlayed: false,
        bestOf: sc.bestOf || 3,
        games: [],
        homeWins: 0,
        awayWins: 0,
        homeGoals: 0,
        awayGoals: 0,
        scorerIds: [],
        assistIds: [],
        stage: "scrim",
        mode: "ranked",
        round: 0,
        rlcOpsScrim: { id: sc.id, done: false },
      };
      state.fixtures = Array.isArray(state.fixtures) ? state.fixtures : [];
      state.fixtures.push(fx);
      const any = { careers: ["player", "manager"] };
      if (ctx.hooks.has("league:applyUserResult")) {
        scrimHooksOff = [
          ...(sync() && typeof sync().keepStatsOut === "function" ? sync().keepStatsOut((/** @type {any} */ f) => !!(f && f.rlcOpsScrim)) : []),
          ctx.hooks.after("league:applyUserResult", (r, args) => {
            const st = args[0];
            const doneFx = args[1];
            if (doneFx && doneFx.id === fid && doneFx.played && !doneFx.rlcOpsScrim.done) {
              doneFx.rlcOpsScrim.done = true;
              const hw = Number(doneFx.homeWins) || 0;
              const aw = Number(doneFx.awayWins) || 0;
              settleScrimResult(st, { won: hw >= aw, ourWins: hw, oppWins: aw, how: "rl" });
              ctx.events.emit("match:played", { state: st, fixture: doneFx });
              uninstallScrimHooks();
              setTimeout(() => {
                if (Array.isArray(st.fixtures)) st.fixtures = st.fixtures.filter((x) => x && x.id !== fid);
                try { ctx.game.save && ctx.game.save(); } catch {}
              }, 0);
            }
            return r;
          }, any),
        ];
      }
      try {
        startedAt = Date.now();
        const pr = play(fid, false);
        if (pr && typeof pr.then === "function") pr.catch(() => { state.fixtures = state.fixtures.filter((x) => x && x.id !== fid); uninstallScrimHooks(); });
      } catch {
        state.fixtures = state.fixtures.filter((x) => x && x.id !== fid);
        uninstallScrimHooks();
        return { ok: false, error: "launch-failed", message: tr({ en: "Failed to launch Rocket League — try Simulate.", ru: "Не удалось запустить Rocket League — попробуй симуляцию.", de: "Rocket League Start fehlgeschlagen." }) };
      }
      return { ok: true, launched: true, how: "rl", oppName: sc.oppName };
    }

    // Realistic Bo3 Scrim Simulation!
    const mySquad = squadOf(state, false);
    const myAvg = mySquad.length ? mySquad.reduce((a, p) => a + (Number(p.rating) || 70), 0) / mySquad.length : Number(u?.rating) || 70;
    const rand = ctx.career.rand(`scrim-sim:${sc.id}`);
    const winProb = M.clamp(0.5 + (myAvg - sc.oppAvgOvr) * 0.032, 0.15, 0.85);
    let ourW = 0;
    let oppW = 0;
    while (ourW < 2 && oppW < 2) {
      if (rand() < winProb) ourW++;
      else oppW++;
    }
    return settleScrimResult(state, { won: ourW > oppW, ourWins: ourW, oppWins: oppW, how: "sim" });
  }

  // ------------------------------------------------------------------ LAN Bootcamp & Foreign Ranked Queue (Pro Club required!)
  function planLanBootcamp(/** @type {any} */ state, /** @type {{ lanName: string, hostRegion: string, copay?: boolean }} */ q) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    if (!hasProClub(state)) {
      return { ok: false, error: "no-club", message: tr({ en: "Sign with a Pro Club to organize an international LAN bootcamp.", ru: "Подпиши контракт с про-клубом, чтобы летать на международный LAN-буткемп.", de: "Pro-Club-Vertrag erforderlich für LAN-Bootcamps." }) };
    }
    // Enforce #40* Parents LAN block when exams were skipped!
    const school = state?.rlcCore?.plugins?.["legacy-pro-arc"]?.data?.school;
    if (u && school && school.lanBlockedByParents) {
      return { ok: false, error: "parents-blocked", message: tr({ en: "Parents blocked early LAN travel due to skipped exams! Study next exam week to lift the restriction.", ru: "Родители запретили ранний вылет на LAN из-за прогулянных экзаменов! Сдай экзамены, чтобы снять запрет.", de: "Eltern haben frühe LAN-Reise wegen geschwänzter Prüfungen gesperrt!" }) };
    }
    const myTeamId = u ? u.teamId : state.userTeamId;
    const team = myTeamId >= 0 ? (state.teams || []).find((/** @type {any} */ t) => t && t.id === myTeamId) : null;
    const squad = squadOf(state, false);
    const maxOvr = squad.reduce((m, p) => Math.max(m, Number(p.rating) || 65), Number(u?.rating) || 65);
    const chance = M.earlyBootcampFundingChance({ team, maxRosterOvr: maxOvr });
    const rand = ctx.career.rand(`lan-boot:${state.currentDate}:${q.lanName}`);
    const orgFunded = rand() < chance;
    let early = orgFunded;
    let copaid = false;
    if (!orgFunded && q.copay) {
      const fee = 6000 * scaleOf(state);
      if (ctx.career.money(-fee, `Co-paid early LAN bootcamp (${q.lanName})`, state)) {
        early = true;
        copaid = true;
      }
    }
    const until = addDays(state.currentDate || "2026-01-01", early ? 10 : 4);
    const jetlagUntil = early ? null : addDays(state.currentDate || "2026-01-01", 2);
    d.bootcamp = { lanName: q.lanName || "International Major", hostRegion: String(q.hostRegion || "na").toLowerCase(), early, orgFunded, copaid, until, jetlagUntil };
    if (!early) {
      for (const p of (u ? [u] : squad)) ctx.career.nudge(p, { fitness: -12 }, "lan-jetlag");
    }
    // #23 Switch Ranked server queue automatically to host LAN region!
    if (sync()) sync().setRankedRegionOverride(state, { region: d.bootcamp.hostRegion, until, lanName: d.bootcamp.lanName });
    const labelName = team?.name || u?.name || "Club";
    ctx.career.post({
      name: "RLCS Travel",
      handle: "RLCSTravel",
      text: tr({
        en: early
          ? `${labelName} arrived 10 days early in ${d.bootcamp.hostRegion.toUpperCase()} for ${d.bootcamp.lanName} bootcamp — already grinding the local Ranked ladder!`
          : `${labelName} flew in late for ${d.bootcamp.lanName} — fighting jetlag ahead of Day 1.`,
        ru: early
          ? `${labelName} прилетели за 10 дней на буткемп в ${d.bootcamp.hostRegion.toUpperCase()} перед ${d.bootcamp.lanName} — уже разносят местный ранкед!`
          : `${labelName} прилетели за 2 дня до ${d.bootcamp.lanName} — борются с джетлагом в первый день.`,
        de: early
          ? `${labelName} reiste 10 Tage früh nach ${d.bootcamp.hostRegion.toUpperCase()} ins Bootcamp – lokales Ranked läuft!`
          : `${labelName} kam spät an – Jetlag vor Tag 1.`,
      }),
    }, state);
    return { ok: true, bootcamp: d.bootcamp, fundingChance: chance };
  }

  // ------------------------------------------------------------------ Secret Tryouts (Pro Club required!)
  function startUserSecretTryout(/** @type {any} */ state, /** @type {any} */ targetTeamId, /** @type {number} */ leakRiskOverride) {
    if (!setting("secretTryouts", state)) return { ok: false, error: "disabled", message: tr({ en: "Secret tryouts disabled in settings.", ru: "Тайные трайауты отключены в настройках.", de: "Geheime Tryouts deaktiviert." }) };
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    if (!hasProClub(state)) {
      return { ok: false, error: "no-club", message: tr({ en: "You are a Free Agent — sign with a Pro Club before holding secret tryouts behind a roster's back.", ru: "Ты свободный агент — тайные трайауты за спиной команды доступны только при наличии контракта с клубом.", de: "Geheime Tryouts sind nur mit aktivem Club-Vertrag möglich." }) };
    }
    const myTeamId = u ? u.teamId : state.userTeamId;
    const eligible = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== myTeamId && !t.national && !t.rlcFreeAgent);
    const target = targetTeamId != null
      ? eligible.find((/** @type {any} */ t) => t.id === Number(targetTeamId))
      : eligible[Math.abs((state.season || 1) * 17 + (d.secretTryout ? 5 : 1)) % Math.max(1, eligible.length)];
    if (!target) return { ok: false, error: "no-target", message: tr({ en: "No rival org available.", ru: "Нет подходящего клуба.", de: "Kein Zielclub verfügbar." }) };
    const s = sync();
    const leakChance = leakRiskOverride != null ? leakRiskOverride : M.clamp(0.32 * (s ? s.dramaFactor(state) : 1), 0.1, 0.75);
    const rand = ctx.career.rand(`secret-try:${state.currentDate}:${target.id}`);
    const leaked = rand() < leakChance;
    d.secretTryout = { kind: "user_covert", targetClubId: target.id, targetClubName: target.name, date: state.currentDate, leaked };
    if (leaked) {
      const mates = squadOf(state, true);
      for (const m of mates) {
        if (u) {
          if (s) s.setRelationBoth(state, m.id, u.id, -28, "secret-tryout-leaked", { tag: "secret_tryout_leaked", targetId: m.id, days: 21 });
          else ctx.career.relate(m.id, u.id, -28, "secret-tryout-leaked");
        } else {
          ctx.career.morale(m, -10);
        }
      }
      if (myTeamId >= 0) ctx.career.money(-2500 * scaleOf(state), "Org breach fine (leaked secret tryout)", state);
      ctx.career.post({
        name: "ShiftPulseRL",
        handle: "ShiftPulseRL",
        text: tr({
          en: `LEAKED (Tier 1): ${u ? u.name : "Club management"} held secret tryouts with ${target.name} behind the roster's back! 🐍`,
          ru: `СЛИВ (Tier 1): ${u ? u.name : "Руководство клуба"} втихаря провёл тайный трайаут с ${target.name} за спиной команды! 🐍`,
          de: `LEAK (Tier 1): ${u ? u.name : "Clubführung"} testete heimlich bei ${target.name} hinter dem Rücken des Teams! 🐍`,
        }),
      }, state);
    } else if (u) {
      // Real upside on clean secret tryout: boosts interest with target org & sends quiet scout feedback!
      ctx.career.relate(`club:${target.id}`, u.id, 18, "clean-secret-tryout");
      ctx.career.mail({
        title: tr({ en: `Secret Tryout Feedback: ${target.name}`, ru: `Отзыв после тайного трайаута: ${target.name}`, de: `Tryout-Feedback: ${target.name}` }),
        body: tr({
          en: `Zero leaks — ${target.name} staff loved your comms and mechanics in the closed lobby. You're now high on their next-window shortlist (+18 club relation).`,
          ru: `Никаких сливов — штаб ${target.name} в восторге от твоей игры в закрытом лобби. Ты в топе их шорт-листа на следующее окно (+18 отношений).`,
          de: `Keine Leaks – ${target.name} war begeistert und setzt dich auf die Shortlist (+18 Beziehung).`,
        }),
      }, state);
    }
    return { ok: true, target: target.name, leaked };
  }

  // ------------------------------------------------------------------ #27 Org Financial Crisis & Orgless Stack
  function resolveOrgCrisis(/** @type {any} */ state, /** @type {"endure"|"sue"|"orgless"} */ choice, /** @type {string} */ customStackName) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d || !d.orgCrisis) return { ok: false, error: "none", message: tr({ en: "No active org crisis.", ru: "Сейчас нет финансового кризиса.", de: "Keine Org-Krise aktiv." }) };
    if (choice === "orgless") {
      const name = (customStackName || `${u ? u.name : "Ex-Org"}'s Stack`).trim();
      d.orgCrisis.stage = "orgless";
      d.orgCrisis.stackName = name;
      if (sync()) sync().addTag(state, { tag: "orgless_run", scope: "team", days: 90, meta: { stackName: name } });
      ctx.career.news({
        headline: tr({
          en: `Roster walks out of ${d.orgCrisis.orgName} over unpaid wages — competing as Orgless stack "${name}"!`,
          ru: `Состав покинул ${d.orgCrisis.orgName} из-за долгов по ЗП и выступает как Orgless-стак «${name}»!`,
          de: `Kader verlässt ${d.orgCrisis.orgName} wegen offener Gehälter – tritt als Orgless "${name}" an!`,
        }),
        category: "club",
      }, state);
      return { ok: true, stage: "orgless", stackName: name };
    }
    if (choice === "sue") {
      const recovery = Math.round((Number(u?.wage) || 2000) * 3);
      ctx.career.money(recovery, "Legal recovery of unpaid wages", state);
      if (u && u.teamId >= 0) ctx.career.relate(`club:${u.teamId}`, u.id, -35, "sued-org");
      d.orgCrisis = null;
      return { ok: true, choice, recovery };
    }
    if (u) ctx.career.nudge(u, { mind: -6 }, "endured-unpaid-wages");
    d.orgCrisis = null;
    return { ok: true, choice };
  }

  // ------------------------------------------------------------------ Teamhouse vs Home Living (Pro Club required!)
  function setHousingMode(/** @type {any} */ state, /** @type {"home"|"teamhouse"} */ mode) {
    const d = data(state);
    if (!d || (mode !== "home" && mode !== "teamhouse")) return { ok: false, error: "invalid" };
    if (mode === "teamhouse" && !hasProClub(state)) {
      return {
        ok: false,
        error: "no-club",
        message: tr({
          en: "Free Agents have no org Teamhouse — sign with a Pro Club first.",
          ru: "У свободного агента нет клубного тимхауса — сначала подпиши контракт с оргой.",
          de: "Free Agents haben kein Org-Teamhaus – zuerst bei einem Club unterschreiben.",
        }),
      };
    }
    d.housingMode = mode;
    return { ok: true, housingMode: mode };
  }

  function triggerTeamhouseEvent(/** @type {any} */ state, /** @type {string} */ forcedEventId) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d || d.housingMode !== "teamhouse") return null;
    // (a manager's own entry among the players is not one of the squad)
    const mates = squadOf(state, !isMgr).filter((m) => !isMgr || (!m.isUser && m.id !== state.userPlayerId));
    if (mates.length < (isMgr ? 2 : 1)) return null;
    const rand = ctx.career.rand(`th:${state.currentDate}:${u?.id || state.userTeamId}`);
    const mate = mates[Math.floor(rand() * mates.length)];
    const others = mates.filter((m) => m.id !== mate.id);
    const other = isMgr ? others[Math.floor(rand() * others.length)] : null;
    const evBase = forcedEventId ? M.TEAMHOUSE_EVENTS.find((e) => e.id === forcedEventId) : M.TEAMHOUSE_EVENTS[Math.floor(rand() * M.TEAMHOUSE_EVENTS.length)];
    if (!evBase) return null;
    const evDef = M.teamhouseEvent(evBase, !!isMgr);
    d.activeHouseEvent = {
      id: evDef.id,
      mateId: mate.id,
      mateName: mate.name,
      ...(other ? { otherId: other.id, otherName: other.name } : {}),
      date: state.currentDate,
      title: evDef.title,
      body: evDef.body,
      choices: evDef.choices,
    };
    d.lastHouseEventDate = state.currentDate;
    return d.activeHouseEvent;
  }

  function resolveTeamhouseEvent(/** @type {any} */ state, /** @type {string} */ choiceId) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    if ((!u && !isMgr) || !d || !d.activeHouseEvent) return { ok: false, error: "none", message: tr({ en: "No active teamhouse event.", ru: "Нет активного события в тимхаусе.", de: "Kein Teamhaus-Event aktiv." }) };
    const ev = d.activeHouseEvent;
    const choice = (ev.choices || []).find((/** @type {any} */ c) => c.id === choiceId);
    if (!choice) return { ok: false, error: "choice" };
    const s = sync();
    const tagDef = choice.conflict ? { tag: "teamhouse_fight", targetId: ev.mateId, days: 12, meta: { eventId: ev.id } } : null;
    if (u) {
      if (choice.chem) {
        if (s) s.setRelationBoth(state, ev.mateId, u.id, choice.chem, `teamhouse:${ev.id}`, tagDef);
        else ctx.career.relate(ev.mateId, u.id, choice.chem, `teamhouse:${ev.id}`);
      }
      if (choice.mind || choice.fatigue) {
        ctx.career.nudge(u, { ...(choice.mind ? { mind: choice.mind } : {}), ...(choice.fatigue ? { fatigue: choice.fatigue } : {}) }, `teamhouse:${ev.id}`);
      }
    } else {
      // Manager career: apply between mate and squadmates!
      const others = squadOf(state, false).filter((m) => m.id !== ev.mateId);
      if (choice.chem) {
        for (const o of others) {
          ctx.career.relate(ev.mateId, o.id, choice.chem, `teamhouse:${ev.id}`);
          ctx.career.relate(o.id, ev.mateId, Math.round(choice.chem * 0.75), `teamhouse:${ev.id}`);
        }
        if (tagDef && s) s.addTag(state, tagDef);
      }
    }
    if (choice.conflict && s) {
      const mateObj = (state.players || []).find((/** @type {any} */ p) => p && p.id === ev.mateId);
      if (mateObj) {
        const tone = s.resolveTone(state, mateObj, "boostcord");
        if (tone.overrideLine) s.pushDirectMessage(state, mateObj, tone.overrideLine, { tag: "teamhouse_fight" });
      }
    }
    d.activeHouseEvent = null;
    return { ok: true, conflict: !!choice.conflict, chemDelta: choice.chem || 0, mateId: ev.mateId };
  }

  // Daily progression hooks (Player Career + Manager Career + AI World Simulation!)
  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const u = me(state);
    const myTeamId = u ? u.teamId : state.userTeamId;

    currentEra(state);

    // Clean up expired bootcamp, scrimFocus & stale pitstop
    if (d.bootcamp && d.bootcamp.until && d.bootcamp.until < state.currentDate) d.bootcamp = null;
    if (d.scrimFocus && d.scrimFocus.until && d.scrimFocus.until < state.currentDate) d.scrimFocus = null;
    if (d.pitstop && d.pitstop.date && daysBetween(d.pitstop.date, state.currentDate) >= 2) d.pitstop = null;

    // Track club changes for #15* Ex-Club Derby & clear stale teamhouse/orgCrisis state
    if (u && d.lastKnownTeamId != null && d.lastKnownTeamId >= 0 && u.teamId !== d.lastKnownTeamId) {
      const oldTeam = (state.teams || []).find((/** @type {any} */ t) => t && t.id === d.lastKnownTeamId);
      if (oldTeam) registerFormerClub(state, oldTeam, "rival_move");
      d.activeHouseEvent = null;
      if (d.orgCrisis && d.orgCrisis.stage === "orgless") d.orgCrisis = null;
    }
    if (u) d.lastKnownTeamId = u.teamId;

    // Expire urgent Silly Season window
    if (d.urgentOffer && d.urgentOffer.status === "open" && (d.urgentOffer.expires < state.currentDate || (u && !hasProClub(state)))) {
      d.urgentOffer.status = "expired";
    }

    // without a club nothing of the last contract is left: the next one starts with clauses of its own
    if (standIn(state)) {
      d.clauses = null;
      d.activeHouseEvent = null;
      if (d.orgCrisis && d.orgCrisis.stage !== "orgless") d.orgCrisis = null;
      if (d.loan && d.loan.toTeamId !== u.teamId) d.loan = null; // (it would take him back to a club he has left)
      if (sync() && sync().hasTag(state, "contract_jail")) sync().removeTag(state, "contract_jail");
    }

    // Check Contract Jail state (#13) using real RL Career Hub bench fields!
    const clauses = ensureClauses(state);
    if (u && clauses && M.isContractJailed({ benched: isBenched(u, state), clauses, rating: u.rating, scale: scaleOf(state) })) {
      if (sync()) sync().addTag(state, { tag: "contract_jail", scope: "global", days: 30 });
    }

    // Return from loan (#14) — safely restores state.userTeamId & playerIds!
    if (u && d.loan && d.loan.until && d.loan.until <= state.currentDate) {
      // (who has moved on to another club meanwhile stays there)
      if (u.teamId === d.loan.toTeamId) movePlayerClub(state, u, d.loan.fromTeamId);
      d.lastKnownTeamId = u.teamId;
      d.loan = null;
    }

    // (an evening from before v0.3.0-beta.37 spoke to a manager as if he played)
    if (!u && d.activeHouseEvent && d.activeHouseEvent.otherId == null) d.activeHouseEvent = null;
    // Periodic Teamhouse living event (#28 — works in BOTH Player & Manager careers!)
    if (d.housingMode === "teamhouse" && setting("teamhouseEvents", state) && !d.activeHouseEvent && myTeamId >= 0 && !standIn(state)) {
      const gap = d.lastHouseEventDate ? daysBetween(d.lastHouseEventDate, state.currentDate) : 99;
      const rand = ctx.career.rand(`th-roll:${state.currentDate}:${u?.id || myTeamId}`);
      if (gap >= 9 && rand() < 0.14 * (sync() ? sync().dramaFactor(state) : 1)) {
        triggerTeamhouseEvent(state);
      }
    }

    // AI World Simulation: Silly Season Dominoes (#8) & AI Secret Tryouts (#24) across clubs!
    const dayNum = Number(String(state.currentDate || "").slice(8, 10)) || 1;
    const monthNum = Number(String(state.currentDate || "").slice(5, 7)) || 1;
    const isWindowMonth = [1, 4, 8, 9, 12].includes(monthNum);
    if (isWindowMonth && dayNum === 10 && (!d.lastDominoDate || daysBetween(d.lastDominoDate, state.currentDate) >= 45)) {
      const starCandidates = (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && (!u || p.id !== u.id) && Number(p.rating) >= 84);
      const bigClubs = (state.teams || []).filter((/** @type {any} */ t) => t && !t.national && !t.rlcFreeAgent && t.id !== myTeamId);
      const randDom = ctx.career.rand(`ai-domino:${state.currentDate}`);
      if (starCandidates.length && bigClubs.length && randDom() < 0.45) {
        const star = starCandidates[Math.floor(randDom() * starCandidates.length)];
        const dest = bigClubs.find((t) => t.id !== star.teamId) || bigClubs[0];
        if (dest) {
          d.lastDominoDate = state.currentDate;
          triggerSillySeasonDomino(state, star, dest);
        }
      }
    }

    // AI Squadmate Secret Tryout check (#24 — driven by persistent loyal/situational/rat archetype!)
    if (setting("secretTryouts", state) && myTeamId >= 0 && (!d.lastAiTryoutCheck || daysBetween(d.lastAiTryoutCheck, state.currentDate) >= 21)) {
      d.lastAiTryoutCheck = state.currentDate;
      const mates = squadOf(state, true);
      const myRank = rankOfTeam(state, myTeamId);
      const bigSuitor = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== myTeamId && !t.national && !t.rlcFreeAgent).sort((a, b) => (Number(b.prestige) || 50) - (Number(a.prestige) || 50))[0];
      const suitorRank = bigSuitor ? rankOfTeam(state, bigSuitor.id) : 10;
      const randTry = ctx.career.rand(`ai-try:${state.currentDate}:${myTeamId}`);
      for (const mate of mates) {
        const arch = sync() ? sync().archetype(mate) : { id: "situational" };
        const chem = u ? Number(ctx.career.score(mate.id, u.id)) || 0 : 15;
        const evalRes = M.evaluateAiSecretTryout({ archetypeId: arch.id, chemWithUser: chem, teamRank: myRank, suitorRank, dramaFactor: sync() ? sync().dramaFactor(state) : 1 });
        if (evalRes.willSneak && randTry() < evalRes.chance * 0.4 && bigSuitor) {
          d.secretTryout = { kind: "incoming_threat", mateId: mate.id, mateName: mate.name, targetClubId: bigSuitor.id, targetClubName: bigSuitor.name, date: state.currentDate, archetype: arch.id };
          if (sync()) sync().addTag(state, { tag: "secret_tryout_leaked", targetId: mate.id, days: 14 });
          ctx.career.mail({
            title: tr({ en: `Insider Alert: ${mate.name} linked to secret tryout!`, ru: `Инсайд: ${mate.name} замечен на тайном трайауте!`, de: `Insider-Alarm: ${mate.name} bei geheimem Tryout!` }),
            body: tr({
              en: `Reports say ${mate.name} (${arch.id}) ran a closed lobby with ${bigSuitor.name}. Chemistry has taken a hit.`,
              ru: `По слухам, ${mate.name} (${arch.id}) сыграл закрытый трайаут с ${bigSuitor.name}. Химия в команде под ударом.`,
              de: `${mate.name} (${arch.id}) soll heimlich mit ${bigSuitor.name} getestet haben.`,
            }),
          }, state);
          break;
        }
      }
    }

    // Organic Emergency Sub offer (#14 — strictly gated!)
    if (u && !d.emergencySub && dayNum === 18 && (!d.lastEsubCheck || daysBetween(d.lastEsubCheck, state.currentDate) >= 40)) {
      d.lastEsubCheck = state.currentDate;
      const topClubs = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== u.teamId && !t.national && !t.rlcFreeAgent);
      const randSub = ctx.career.rand(`esub:${state.currentDate}:${u.id}`);
      if (topClubs.length && randSub() < 0.2) {
        const caller = topClubs[Math.floor(randSub() * topClubs.length)];
        tryOfferEmergencySub(state, caller, { officialSubUnavailable: true });
      }
    }

    // Wealth-weighted Org Crisis check (#27) — 0% on rich flagship orgs!
    if (setting("orgCrises", state) && !d.orgCrisis && myTeamId >= 0 && !standIn(state)) {
      const tm = (state.teams || []).find((/** @type {any} */ t) => t && t.id === myTeamId);
      const risk = M.orgCrisisRisk({ team: tm, dramaFactor: sync() ? sync().dramaFactor(state) : 1 });
      const rand = ctx.career.rand(`org-crisis:${state.currentDate}:${myTeamId}`);
      if (risk > 0 && rand() < risk * 0.08) {
        d.orgCrisis = { stage: "delayed", weeksDelayed: 2, orgName: tm.name, since: state.currentDate };
        ctx.career.mail({
          title: tr({ en: `Wage Delay Crisis at ${tm.name}`, ru: `Задержка зарплаты в ${tm.name}!`, de: `Gehaltsverzug bei ${tm.name}` }),
          body: tr({
            en: `${tm.name} missed two weeks of player salaries. Decide how to respond under Pro Ops.`,
            ru: `${tm.name} задерживает зарплату уже 2 недели. Реши: терпеть, судиться или уйти трио в Orgless-стак!`,
            de: `${tm.name} ist zwei Wochen im Gehaltsverzug. Entscheide unter Pro-Ops.`,
          }),
        }, state);
      }
    }
  });

  // Match finished: consume scrim focus (#20), populate Race Engineer telemetry (#10), apply Derby Heat (#15*) & KPI bonuses (#13)
  // a scrim that never ended (Rocket League closed, a crash) leaves nothing behind: it can be started again
  const dropOpenScrim = (/** @type {any} */ state) => {
    if (!state || !Array.isArray(state.fixtures) || !state.fixtures.some((/** @type {any} */ f) => f && f.rlcOpsScrim && !f.played)) return;
    state.fixtures = state.fixtures.filter((/** @type {any} */ f) => !(f && f.rlcOpsScrim && !f.played));
    uninstallScrimHooks();
  };
  /**
   * A match that was cancelled tells nobody: an open fixture of today would keep the day from ending. So it goes as soon as
   * the hub is seen without a running match (not in the first moments, while the match is only being started).
   */
  const sweepScrim = (/** @type {any} */ state) => {
    if (state && state.pendingMatch == null && !ctx.game.matchRunning() && Date.now() - startedAt > 30000 && !(state.fixtures || []).some((/** @type {any} */ f) => f && f.rlcOpsScrim && !f.played && (f.games || []).length)) dropOpenScrim(state); // (between two games of a series nothing runs either)
  };
  ctx.events.on("game:career-loaded", (/** @type {any} */ ev) => dropOpenScrim(ev?.state || ctx.game.state()));
  ctx.events.on("game:match-finished", (/** @type {any} */ ev) => {
    if (ev && ev.ok === false) return dropOpenScrim(ev.state || ctx.game.state());
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const u = me(state);
    const myTeamId = u ? u.teamId : state.userTeamId;
    if (!(myTeamId >= 0)) return;
    const fx = (state.fixtures || [])
      .filter((/** @type {any} */ f) => f && f.played && !f.kickoff && !f.rlcRanked && !f.rlcSixMans && !f.rlcRoadCup && !f.rlcTrial && !f.rlcTourney && (f.homeId === myTeamId || f.awayId === myTeamId) && (!state.currentDate || f.date === state.currentDate))
      .slice(-1)[0];
    if (!fx) return;
    const isHome = fx.homeId === myTeamId;
    const oppId = isHome ? fx.awayId : fx.homeId;
    const ourGoals = isHome ? Number(fx.homeGoals) || 0 : Number(fx.awayGoals) || 0;
    const oppGoals = isHome ? Number(fx.awayGoals) || 0 : Number(fx.homeGoals) || 0;
    const ourWins = isHome ? Number(fx.homeWins) || 0 : Number(fx.awayWins) || 0;
    const oppWins = isHome ? Number(fx.awayWins) || 0 : Number(fx.homeWins) || 0;
    // Consume one-series scrim focus
    if (d.scrimFocus && !d.scrimFocus.used) d.scrimFocus.used = true;
    // Update Race Engineer telemetry findings from actual match scoreline
    preparePitStop(state, { ourGoals, oppGoals, ourShots: Math.max(ourGoals + 3, 4), oppShots: Math.max(oppGoals + 3, 4), ourSaves: Math.max(2, oppGoals + 1) });
    // #15* Ex-Club Derby emotional stakes
    const derby = derbyHeatAgainst(state, oppId);
    if (derby.heat >= 35 && u) {
      const won = ourWins > oppWins;
      ctx.career.nudge(u, { mind: won ? Math.round(5 * derby.mindMult) : -Math.round(5 * derby.mindMult) }, "ex-club-derby");
      if (sync()) sync().addTag(state, { tag: "ex_club_derby", scope: "team", days: 5, meta: { oppId, heat: derby.heat } });
    }
    // #13 KPI bonus payout on win
    if (u && ourWins > oppWins && d.clauses && d.clauses.kpiMvpBonus > 0) {
      ctx.career.money(Math.round(d.clauses.kpiMvpBonus * 0.5), "Contract KPI match bonus", state);
    }
  });

  // Expose service
  const api = {
    model: M,
    currentEra,
    triggerSillySeasonDomino,
    respondUrgentOffer,
    respondEmergencySub,
    preparePitStop,
    applyPitStopDirective,
    ensureClauses,
    negotiateClauses,
    escapeContractJail,
    requestLoan,
    tryOfferEmergencySub,
    completeEmergencySub,
    registerFormerClub,
    derbyHeatAgainst,
    setScrimFocus,
    inviteScrim,
    playScrim,
    listScrimTargets,
    planLanBootcamp,
    startUserSecretTryout,
    resolveOrgCrisis,
    setHousingMode,
    triggerTeamhouseEvent,
    resolveTeamhouseEvent,
  };
  ctx.services.provide("pro-circuit-ops", api);
  ctx.plugins.share(api);

  // Actions for UI
  ctx.actions.register("view", () => {
    const s = ctx.game.state();
    const u = me(s);
    const d = data(s);
    if (!s || s.kickoff || !d) return { active: false };
    const era = currentEra(s);
    const myTeamId = u ? u.teamId : s.userTeamId;
    const tm = myTeamId != null && myTeamId >= 0 ? (s.teams || []).find((/** @type {any} */ t) => t && t.id === myTeamId) : null;
    const clauses = ensureClauses(s);
    const jailed = !!(u && clauses && (M.isContractJailed({ benched: isBenched(u, s), clauses, rating: u.rating, scale: scaleOf(s) }) || (sync() && sync().hasTag(s, "contract_jail"))));
    const derbies = Object.values(d.formerClubs).map((fc) => ({ ...fc, ...derbyHeatAgainst(s, fc.teamId) }));
    return {
      active: true,
      careerMode: u ? "player" : "manager",
      hasClub: hasProClub(s),
      hasScrimSquad: hasScrimSquad(s),
      date: s.currentDate,
      era,
      dominoes: d.dominoes,
      urgentOffer: d.urgentOffer,
      pitstop: d.pitstop,
      directives: Object.values(M.PITSTOP_DIRECTIVES),
      clauses,
      jailed,
      loan: d.loan,
      emergencySub: d.emergencySub,
      derbies,
      scrimFocus: d.scrimFocus,
      scrimOptions: Object.values(M.SCRIM_FOCUSES),
      activeScrim: d.activeScrim || null,
      scrimTargets: hasScrimSquad(s) ? listScrimTargets(s) : [],
      scrimHistory: Array.isArray(d.scrimHistory) ? d.scrimHistory.slice(0, 6) : [],
      bootcamp: d.bootcamp,
      orgCrisis: d.orgCrisis,
      orgCrisisRisk: tm ? M.orgCrisisRisk({ team: tm, dramaFactor: sync() ? sync().dramaFactor(s) : 1 }) : 0,
      housingMode: hasProClub(s) ? d.housingMode : "home",
      activeHouseEvent: hasProClub(s) ? d.activeHouseEvent : null,
      secretTryout: d.secretTryout,
    };
  }, { duringMatch: true });
  const SAVES = { saves: true };
  ctx.actions.register("pitstop", (q) => applyPitStopDirective(ctx.game.state(), q?.directive), { duringMatch: true, saves: true });
  ctx.actions.register("clauses", (q) => negotiateClauses(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("escapeJail", (q) => escapeContractJail(ctx.game.state(), q?.route), SAVES);
  ctx.actions.register("loan", (q) => requestLoan(ctx.game.state(), q?.teamId), SAVES);
  ctx.actions.register("scrim", (q) => setScrimFocus(ctx.game.state(), q?.focus), SAVES);
  ctx.actions.register("scrimInvite", (q) => inviteScrim(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("scrimPlay", (q) => playScrim(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("bootcamp", (q) => planLanBootcamp(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("secretTryout", (q) => startUserSecretTryout(ctx.game.state(), q?.teamId), SAVES);
  ctx.actions.register("orgCrisis", (q) => resolveOrgCrisis(ctx.game.state(), q?.choice, q?.stackName), SAVES);
  ctx.actions.register("housing", (q) => setHousingMode(ctx.game.state(), q?.mode), SAVES);
  ctx.actions.register("houseChoice", (q) => resolveTeamhouseEvent(ctx.game.state(), q?.choiceId), SAVES);
  ctx.actions.register("dominoDecision", (q) => respondUrgentOffer(ctx.game.state(), q?.decision || "decline"), SAVES);
  ctx.actions.register("emergencySubDecision", (q) => respondEmergencySub(ctx.game.state(), q?.decision || "decline"), SAVES);

  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core) return;
    sweepScrim(s);
    const d = data(s);
    const era = peekEra(s);
    const urgent = d?.urgentOffer && d.urgentOffer.status === "open" ? 1 : 0;
    const alerts = (d?.activeHouseEvent && hasProClub(s) ? 1 : 0) + (d?.orgCrisis && d.orgCrisis.stage === "delayed" ? 1 : 0) + (d?.emergencySub && d.emergencySub.status === "offer" ? 1 : 0) + urgent;
    ev.core.plugins["pro-circuit-ops"] = {
      active: true,
      eraId: era?.id || null,
      housingMode: hasProClub(s) ? (d?.housingMode || "home") : "home",
      bootcampRegion: d?.bootcamp?.hostRegion || null,
      alerts,
    };
  });

  return {
    deactivate() {
      uninstallScrimHooks();
    },
  };
};
