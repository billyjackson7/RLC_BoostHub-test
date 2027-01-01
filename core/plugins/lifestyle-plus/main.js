// @ts-check
"use strict";

const M = require("./model");

/**
 * lifestyle-plus (main process):
 * #1 Home Parties / BBQ / Home Bootcamp (group-wide buffs & debuffs across all attendees)
 * #2 Car Media (vlogs, hypercar LAN arrival w/ 0-3 sweep backlash, rookie car gift)
 * #3 LAN Tunnel Fits
 * #5 Real Business Ventures (Café, Peripherals, Bootcamp Center, Tier-2 Org Stake + Conflict of Interest)
 * #6 Regional Youth Grants (spawns stronger home-nation talents + Nation Ambassador)
 * B1 Interactive Trophy Room (trophies, jersey wall, media showcase, Pick'Em coins)
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      lastHostDate: null,
      lastHostInfo: null, // { date, style, tier, vibe, attendees: [id] }
      pendingEventDilemma: null, // { id, date, style, vibe, attendeeIds }
      attendeeFormMods: {}, // playerId -> { delta, until, why }
      lastVlogDate: null,
      giftedMates: [],
      hypercarArrivalDate: null,
      tunnelFit: null, // { style, date, lanName }
      ventures: {}, // id -> { level, strategy, roiMod, boughtDate, targetOrgId?, targetOrgName?, totalEarned, conflictActive? }
      pendingVentureDilemma: null, // { id, ventureId, date }
      lastBusinessWeek: null,
      grants: { points: 0, totalSpent: 0, nation: null, lastSeasonSpawned: null, spawnedNames: [] },
      trophies: [], // custom recorded + synced trophies
      jerseys: {}, // teamId -> { teamId, name, color, seasons: [], games, goals, assists, saves, titles }
    }),
  });

  const sync = () => {
    try { return ctx.services.get("career-sync"); } catch { return null; }
  };
  const tr = (/** @type {any} */ entry, /** @type {Record<string, any>} */ vars) => {
    const s = sync();
    if (s) return s.tr(entry, vars);
    return typeof entry === "string" ? entry : (entry?.en || "");
  };
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => {
    try { return ctx.settings.get(k, s); } catch { return true; }
  };
  const addDays = (/** @type {string} */ d, /** @type {number} */ n) => {
    const s = sync();
    return s ? s.model.addDays(d, n) : d;
  };
  const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) => {
    const s = sync();
    return s ? s.model.daysBetween(a, b) : 999;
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
    const days = Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000);
    return Math.floor(days / 7);
  };
  const squadOf = (/** @type {any} */ state, /** @type {boolean} */ excludeUser = false) => {
    const s = sync();
    if (s && typeof s.clubSquad === "function") return s.clubSquad(state, { excludeUser });
    if (!state || state.userTeamId == null || Number(state.userTeamId) < 0) return [];
    const u = me(state);
    return (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.teamId === state.userTeamId && (!excludeUser || !u || p.id !== u.id));
  };

  function lsData(/** @type {any} */ state) {
    return state?.rlcCore?.plugins?.lifestyle?.data || null;
  }

  function data(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!d.attendeeFormMods) d.attendeeFormMods = {};
    if (!d.ventures) d.ventures = {};
    if (!d.grants) d.grants = { points: 0, totalSpent: 0, nation: null, lastSeasonSpawned: null, spawnedNames: [] };
    if (!Array.isArray(d.trophies)) d.trophies = [];
    if (!d.jerseys) d.jerseys = {};
    if (!Array.isArray(d.giftedMates)) d.giftedMates = [];
    return d;
  }

  // Group-wide rating modifier (#1): applies hangover OR bootcamp prep to BOTH user AND every attending teammate!
  ctx.career.modify(
    "rating",
    (player, state) => {
      const d = data(state);
      if (!d || !player || !state?.currentDate) return 0;
      const mod = d.attendeeFormMods[String(player.id)];
      if (!mod || (mod.until && mod.until < state.currentDate)) return 0;
      return Number(mod.delta) || 0;
    },
    "Lifestyle+ Event Form"
  );

  // ------------------------------------------------------------------ #1 Host Party / BBQ / Home Bootcamp / Watch Party + Mid-Night Dilemma!
  function hostEvent(/** @type {any} */ state, /** @type {{ style?: "party"|"bootcamp"|"watch_party", vibe?: "chill"|"standard"|"vip", guestIds?: any[] }} */ q = {}) {
    if (!setting("parties", state)) return { ok: false, error: "disabled", message: tr({ en: "Home events are disabled in settings.", ru: "Домашние ивенты отключены в настройках.", de: "Home-Events sind deaktiviert." }) };
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    const ls = lsData(state);
    if ((!u && !isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Сначала открой активную карьеру.", de: "Öffne zuerst eine Karriere." }) };
    const homeId = isMgr ? "house" : ls?.home?.id;
    if (!homeId || !M.HOST_TIERS[/** @type {keyof typeof M.HOST_TIERS} */ (homeId)]) {
      return { ok: false, error: "no-home", message: tr({ en: "Rent or buy a home first under Wealth → Home.", ru: "Сначала сними или купи жильё в разделе Деньги → Дом.", de: "Miete oder kaufe zuerst ein Zuhause." }) };
    }
    const tierDef = M.HOST_TIERS[/** @type {keyof typeof M.HOST_TIERS} */ (homeId)];
    const vibeId = M.EVENT_VIBES[/** @type {keyof typeof M.EVENT_VIBES} */ (q.vibe)] ? q.vibe : "standard";
    const vibeDef = M.EVENT_VIBES[/** @type {keyof typeof M.EVENT_VIBES} */ (vibeId)];
    const today = state.currentDate || "2026-01-01";
    if (d.lastHostDate && daysBetween(d.lastHostDate, today) < tierDef.cooldown) {
      const wait = tierDef.cooldown - daysBetween(d.lastHostDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next event available in ${wait} days.`, ru: `Следующий ивент доступен через ${wait} дн.`, de: `Nächstes Event in ${wait} Tagen.` }) };
    }

    const squad = squadOf(state, !isMgr);
    const wantedIds = Array.isArray(q.guestIds) && q.guestIds.length
      ? q.guestIds.map(String)
      : squad.map((/** @type {any} */ p) => String(p.id));

    /** @type {any[]} */
    const guestPlayers = [];
    const anchorTeamId = u ? u.teamId : state.userTeamId;
    for (const id of wantedIds) {
      const p = (state.players || []).find((/** @type {any} */ x) => x && String(x.id) === id && !x.retired);
      if (!p || (u && p.id === u.id)) continue;
      const crossClub = anchorTeamId >= 0 ? p.teamId !== anchorTeamId : false;
      if (crossClub && !tierDef.allowCrossClub) continue;
      const cond = ctx.career.peekCondition(p) || {};
      guestPlayers.push({ ...p, mind: Number(cond.mind ?? 70), crossClub });
    }
    if (!guestPlayers.length) {
      return { ok: false, error: "no-guests", message: tr({ en: "No teammates or stack friends available to invite right now.", ru: "Сейчас нет тиммейтов или друзей из стака для приглашения.", de: "Keine Mitspieler zum Einladen verfügbar." }) };
    }

    const scale = scaleOf(state);
    const cost = Math.round(tierDef.cost * vibeDef.costMult * scale);
    const style = q.style === "bootcamp" && tierDef.allowBootcamp ? "bootcamp" : q.style === "watch_party" ? "watch_party" : "party";
    if (!ctx.career.money(-cost, `Lifestyle+: ${style} (${homeId}/${vibeId})`, state)) {
      return { ok: false, error: "money", message: tr({ en: "Not enough funds to host.", ru: "Недостаточно средств.", de: "Nicht genug Geld." }) };
    }

    const cappedGuests = guestPlayers.slice(0, Math.max(1, tierDef.maxGuests - (u ? 1 : 0)));
    const uCond = u ? ctx.career.peekCondition(u) || {} : {};
    const attendees = u ? [{ ...u, mind: Number(uCond.mind ?? 70), crossClub: false }, ...cappedGuests] : cappedGuests;
    const s = sync();
    const res = M.computeHostEventEffects({ tier: homeId, style, vibe: vibeId, attendees, dramaFactor: s ? s.dramaFactor(state) : 1 });

    // Apply effects to EVERY attendee (host AND guests!) — Author requirement #1 (exact 2d party / 3d bootcamp inclusive)
    const until = addDays(today, style === "bootcamp" ? 2 : 1);
    for (const eff of res.perPlayer) {
      const realPl = (state.players || []).find((/** @type {any} */ x) => x && x.id === eff.playerId);
      if (!realPl) continue;
      ctx.career.nudge(realPl, eff.condition, `lifestyle-plus:${style}`);
      ctx.career.morale(realPl, style === "party" ? 4 : style === "watch_party" ? 3 : 2);
      d.attendeeFormMods[String(realPl.id)] = { delta: eff.formDelta, until, why: style };
      if (u && realPl.id !== u.id) {
        if (s) s.setRelationBoth(state, realPl.id, u.id, eff.chemDelta, `home-${style}`, style === "party" ? { tag: "party_hangover", targetId: realPl.id, days: 2 } : null);
        else {
          ctx.career.relate(realPl.id, u.id, eff.chemDelta, `home-${style}`);
          ctx.career.relate(u.id, realPl.id, Math.round(eff.chemDelta * 0.8), `home-${style}`);
        }
      }
    }
    // Pairwise chemistry ONLY between actual attending teammates!
    const teamGuests = cappedGuests.filter((g) => !g.crossClub);
    for (let i = 0; i < teamGuests.length; i++) {
      for (let j = i + 1; j < teamGuests.length; j++) {
        ctx.career.relate(teamGuests[i].id, teamGuests[j].id, style === "party" ? 8 : 5, `home-${style}`);
        ctx.career.relate(teamGuests[j].id, teamGuests[i].id, style === "party" ? 8 : 5, `home-${style}`);
      }
    }

    d.lastHostDate = today;
    d.lastHostInfo = { date: today, style, tier: homeId, vibe: vibeId, attendeeIds: res.perPlayer.map((x) => x.playerId), crossClubNames: res.perPlayer.filter((x) => x.crossClub).map((x) => x.name) };

    // Trigger an authentic Mid-Night Interactive Dilemma for the player to resolve!
    const dilId = style === "watch_party" ? "watch_hype" : (res.crossCount > 0 || vibeId === "vip") ? "rival_camera" : "late_push";
    d.pendingEventDilemma = { id: dilId, date: today, style, vibe: vibeId, attendeeIds: d.lastHostInfo.attendeeIds };

    // Organic Discord DM from the closest attending teammate!
    const firstMate = cappedGuests[0];
    if (u && firstMate && s) {
      s.pushDirectMessage(state, firstMate, style === "bootcamp"
        ? { en: `Good home bootcamp at your place — rotations already feel way cleaner 🔥`, ru: `Топовый домашний буткемп у тебя вышел — ротации уже чувствуются намного чище 🔥`, de: `Starkes Home-Bootcamp bei dir – Rotationen fühlen sich viel besser an 🔥` }
        : style === "watch_party"
          ? { en: `Watching the LAN matches together was sick, we spotted so many habits we can punish`, ru: `Круто посидели на совместном просмотре LAN — кучу фишек соперников подметили`, de: `Die Watch-Party war mega – wir haben viele Gewohnheiten erkannt` }
          : { en: `Yo thanks for hosting tonight! Vibes are immaculate right now 🍕🎉`, ru: `Йо, спасибо что собрал всех у себя! Атмосфера в команде сейчас просто пушка 🍕🎉`, de: `Danke für die Party heute! Die Stimmung im Team ist perfekt 🍕🎉` });
    }

    // Paparazzi / tampering leak on Villa cross-club party
    let leaked = false;
    const hostName = u ? u.name : ((state.teams || []).find((/** @type {any} */ t) => t && t.id === state.userTeamId)?.name || "Club");
    const rand = ctx.career.rand(`party-leak:${today}:${u?.id || state.userTeamId}:${res.crossCount}`);
    if (res.crossCount > 0 && rand() < res.leakChance) {
      leaked = true;
      const names = d.lastHostInfo.crossClubNames.join(", ");
      ctx.career.post({
        name: "ShiftPulseRL",
        handle: "ShiftPulseRL",
        kind: "rumor",
        text: tr({
          en: `SPOTTED: ${hostName} hosted an afterparty at their villa with ${names} in attendance. Superteam talks already heating up? 👀`,
          ru: `ИНСАЙД: ${hostName} закатил вечеринку на вилле, и среди гостей заметили ${names}. Готовится новый супертим? 👀`,
          de: `GESICHTET: ${hostName} feierte in der Villa mit ${names}. Bahnt sich ein Superteam an? 👀`,
        }),
      }, state);
      ctx.events.emit("lifestyle-plus:villa-leak", { state, guests: d.lastHostInfo.crossClubNames });
    }

    ctx.career.remember({
      type: `lifestyle:${style}`,
      text: `${hostName} hosted a ${homeId} ${style} (${res.perPlayer.length} players)`,
      players: res.perPlayer.map((x) => x.playerId),
      teams: anchorTeamId >= 0 ? [anchorTeamId] : [],
      data: { style, tier: homeId, vibe: vibeId, leaked, crossCount: res.crossCount },
    });

    return { ok: true, style, tier: homeId, vibe: vibeId, cost, attendees: res.perPlayer, leaked, dilemma: M.EVENT_DILEMMAS[/** @type {keyof typeof M.EVENT_DILEMMAS} */ (dilId)] };
  }

  function resolveEventDilemma(/** @type {any} */ state, /** @type {string} */ choiceId) {
    const u = me(state);
    const d = data(state);
    if (!d || !d.pendingEventDilemma) return { ok: false, error: "none", message: tr({ en: "No active mid-night dilemma.", ru: "Нет активной дилеммы вечера.", de: "Keine aktive Entscheidung." }) };
    const def = M.EVENT_DILEMMAS[/** @type {keyof typeof M.EVENT_DILEMMAS} */ (d.pendingEventDilemma.id)];
    const choice = def?.choices.find((c) => c.id === choiceId);
    if (!def || !choice) return { ok: false, error: "invalid" };
    const s = sync();
    const ids = d.pendingEventDilemma.attendeeIds || [];
    const today = state.currentDate || "2026-01-01";
    const until = addDays(today, 1);

    for (const pid of ids) {
      const pl = (state.players || []).find((/** @type {any} */ x) => x && x.id === pid);
      if (!pl) continue;
      ctx.career.nudge(pl, { mind: choice.mind || 0, fatigue: choice.fatigue || 0 }, `event-dilemma:${choice.id}`);
      if (choice.form) {
        const cur = d.attendeeFormMods[String(pl.id)];
        d.attendeeFormMods[String(pl.id)] = { delta: M.r1((Number(cur?.delta) || 0) + choice.form), until: cur?.until || until, why: `dilemma:${choice.id}` };
      }
      if (u && pl.id !== u.id && choice.chem) {
        if (s) s.setRelationBoth(state, pl.id, u.id, choice.chem, `dilemma:${choice.id}`);
        else ctx.career.relate(pl.id, u.id, choice.chem, `dilemma:${choice.id}`);
      }
    }
    if (u && u.teamId >= 0 && choice.coachRel) ctx.career.relate(`coach:${u.teamId}`, u.id, choice.coachRel, `dilemma:${choice.id}`);
    if (u && choice.fans) u.followers = (Number(u.followers) || 0) + choice.fans;

    // Emit Y reaction for viral/dramatic night choices!
    if (u && (choice.fans >= 350 || choice.drama)) {
      ctx.career.post({
        name: choice.drama ? "RLCS Drama" : "RLCS Clips",
        handle: choice.drama ? "RLCSDrama" : "RLCSClips",
        text: tr(
          choice.id === "all_nighter"
            ? { en: `Word is ${u.name}'s squad was STILL running 2v2 wagers at 5 AM 😂 Hope they wake up for scrims!`, ru: `Говорят, состав ${u.name} всё ещё катал 2v2 на интерес в 5 утра 😂 Надеемся, на праки встанут!`, de: `${u.name}s Team hat bis 5 Uhr morgens gezockt 😂` }
            : choice.id === "join_clip"
              ? { en: `Viral house clip of ${u.name} and teammates just hit 100K views overnight 🔥 Best vibes in the league!`, ru: `Домашний клип с тусы ${u.name} и тиммейтов набрал 100К просмотров за ночь 🔥 Лучший вайб в лиге!`, de: `Viraler Party-Clip von ${u.name} geht durch die Decke 🔥` }
              : choice.id === "kick_out"
                ? { en: `Creator claims ${u.name} kicked them out of their party for filming teammates — pros backing ${u.name} 100%!`, ru: `Стример жалуется, что ${u.name} выгнал его с вечеринки за съёмку команды — про-игроки на 100% на стороне ${u.name}!`, de: `${u.name} wirft Creator wegen Kameras raus – Profis stehen hinter ihm!` }
                : { en: `${u.name}'s watch party hot-takes just started a full-blown debate across RLCS Y 👀`, ru: `Горячие тейки с совместного просмотра LAN у ${u.name} разнесли ленту Y 👀`, de: `${u.name}s Watch-Party-Hot-Takes sorgen für Diskussionen 👀` }
        ),
      }, state);
    }
    d.pendingEventDilemma = null;
    return { ok: true, choice: choice.id, fans: choice.fans || 0, chem: choice.chem || 0 };
  }

  // ------------------------------------------------------------------ #2 Car Actions (Production Studio: Co-Star + Concept + Sponsor Plug!)
  function filmCarVlog(/** @type {any} */ state, /** @type {any} */ optsOrMateId) {
    const q = optsOrMateId && typeof optsOrMateId === "object" ? optsOrMateId : { mateId: optsOrMateId };
    const u = me(state);
    const d = data(state);
    const ls = lsData(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "Car vlogs are available in Player Career.", ru: "Влоги в тачке доступны в карьере игрока.", de: "Auto-Vlogs nur in der Spielerkarriere." }) };
    const carId = ls?.lux?.car;
    if (!carId) return { ok: false, error: "no-car", message: tr({ en: "Buy a car first under Wealth → Luxury.", ru: "Сначала купи автомобиль в Деньги → Люкс.", de: "Kaufe zuerst ein Auto." }) };
    const today = state.currentDate || "2026-01-01";
    if (d.lastVlogDate && daysBetween(d.lastVlogDate, today) < 21) {
      const wait = 21 - daysBetween(d.lastVlogDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next car vlog ready in ${wait} days.`, ru: `Следующий влог в авто через ${wait} дн.`, de: `Nächster Vlog in ${wait} Tagen.` }) };
    }
    const mate = (state.players || []).find((/** @type {any} */ p) => p && String(p.id) === String(q.mateId) && p.id !== u.id) || squadOf(state, true)[0];
    if (!mate) return { ok: false, error: "no-mate", message: tr({ en: "No teammate available to film a vlog with.", ru: "Нет тиммейта для съёмки влога.", de: "Kein Mitspieler für den Vlog gefunden." }) };

    // Optional Active Sponsor Plug from media-agents-drama!
    const activeSponsors = (state?.rlcCore?.plugins?.["media-agents-drama"]?.data?.sponsors || []).filter((/** @type {any} */ x) => x && x.active);
    const pluggedSp = q.plugSponsor ? (activeSponsors.find((/** @type {any} */ x) => x.id === q.sponsorId) || activeSponsors[0] || null) : null;

    const res = M.computeCarVlog({
      carId,
      followers: u.followers || 0,
      mateChem: ctx.career.score(mate.id, u.id) || 0,
      concept: q.concept || "tour",
      sponsorPlug: !!pluggedSp,
    });
    const s = sync();
    if (s) s.setRelationBoth(state, mate.id, u.id, res.chemDelta, "car-vlog");
    else ctx.career.relate(mate.id, u.id, res.chemDelta, "car-vlog");
    if (res.fatigue) ctx.career.nudge(u, { fatigue: res.fatigue }, "car-vlog");
    if (res.relRisk) {
      const rivals = (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.id !== u.id && p.id !== mate.id && p.teamId !== u.teamId).slice(0, 2);
      for (const rv of rivals) ctx.career.relate(rv.id, u.id, res.relRisk, "car-vlog-hottakes");
    }
    u.followers = (Number(u.followers) || 0) + res.newFollowers;
    ctx.career.money(res.revenue, `Car vlog (${res.concept}) w/ ${mate.name}${pluggedSp ? ` + ${pluggedSp.brand}` : ""}`, state);
    d.lastVlogDate = today;

    const conceptLabel = tr(M.VLOG_CONCEPTS[/** @type {keyof typeof M.VLOG_CONCEPTS} */ (res.concept)]?.label || "Car Vlog");
    ctx.career.post({
      name: u.name,
      handle: String(u.name || "pro").toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "") || "pro",
      mine: true,
      text: tr({
        en: `New ${conceptLabel} with ${mate.name} just dropped${pluggedSp ? ` (powered by ${pluggedSp.brand})` : ""} — ${res.views.toLocaleString("en-US")} views in 24h! 🚗🎥`,
        ru: `Вышел новый ролик «${conceptLabel}» в тачке с ${mate.name}${pluggedSp ? ` (при поддержке ${pluggedSp.brand})` : ""} — ${res.views.toLocaleString("en-US")} просмотров за сутки! 🚗🎥`,
        de: `Neuer ${conceptLabel} mit ${mate.name} ist online – ${res.views.toLocaleString("en-US")} Aufrufe! 🚗🎥`,
      }),
    }, state);
    const postId = state?.social?.posts?.[0]?.id;
    if (postId != null) {
      ctx.career.post({
        kind: "player",
        authorId: mate.id,
        name: mate.name,
        handle: String(mate.name || "mate").toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "") || "mate",
        replyTo: postId,
        text: tr(
          res.concept === "hottakes"
            ? { en: "Bro please tell me you cut the last 2 minutes out 😭🔥", ru: "Бро скажи пожалуйста что ты вырезал последние 2 минуты 😭🔥", de: "Bitte sag mir, du hast die letzten 2 Minuten rausgeschnitten 😭🔥" }
            : res.concept === "roadtrip"
              ? { en: "My back is still recovering from that drive 😂 worth every second though!", ru: "Спина до сих пор отходит от этой поездки 😂 но ролик — пушка!", de: "Mein Rücken spürt die Fahrt immer noch 😂 aber es hat sich gelohnt!" }
              : { en: "Cleanest car in the RLCS parking lot hands down 🙌", ru: "Самая стильная тачка на парковке RLCS без вариантов 🙌", de: "Schickstes Auto auf dem RLCS-Parkplatz 🙌" }
        ),
      }, state);
    }
    if (s) {
      s.pushDirectMessage(state, mate, {
        en: `The car vlog is blowing up! ${res.views.toLocaleString("en-US")} views already — we gotta run part 2 soon 🎥`,
        ru: `Влог в тачке залетел! Уже ${res.views.toLocaleString("en-US")} просмотров — надо обязательно снять вторую часть 🎥`,
        de: `Der Auto-Vlog geht ab! Schon ${res.views.toLocaleString("en-US")} Aufrufe 🎥`,
      });
    }
    return { ok: true, mate: mate.name, sponsorPlugged: pluggedSp?.brand || null, ...res };
  }

  function scheduleHypercarArrival(/** @type {any} */ state) {
    const u = me(state);
    const d = data(state);
    const ls = lsData(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "Player career required.", ru: "Доступно в карьере игрока.", de: "Nur in Spielerkarriere." }) };
    if (!(u.teamId >= 0) && (Number(u.rating) || 50) < 75) {
      return { ok: false, error: "not-pro", message: tr({ en: "Arena LAN arrivals require a Pro Club contract or 75+ OVR.", ru: "Эффектный приезд на LAN доступен с контрактом про-клуба или 75+ OVR.", de: "LAN-Auftritte erfordern einen Pro-Club oder 75+ OVR." }) };
    }
    if (!ls?.lux?.car || (ls.lux.car !== "coupe" && ls.lux.car !== "hyper")) {
      return { ok: false, error: "need-coupe", message: tr({ en: "Requires a Coupe or Hypercar.", ru: "Нужно купе или гиперкар.", de: "Erfordert Coupé oder Hypercar." }) };
    }
    const today = state.currentDate || "2026-01-01";
    if (d.lastHypercarFlexDate && daysBetween(d.lastHypercarFlexDate, today) < 14) {
      const wait = 14 - daysBetween(d.lastHypercarFlexDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next arena car flex available in ${wait} days.`, ru: `Следующий выезд на арену доступен через ${wait} дн.`, de: `Nächster Auftritt in ${wait} Tagen.` }) };
    }
    d.hypercarArrivalDate = today;
    d.lastHypercarFlexDate = today;
    const gain = ls.lux.car === "hyper" ? 2400 : 1100;
    u.followers = (Number(u.followers) || 0) + gain;
    ctx.career.nudge(u, { mind: 3 }, "hypercar-arrival");
    ctx.career.post({
      name: "RLCS Paddock",
      handle: "RLCSPaddock",
      text: tr({
        en: `${u.name} just pulled up to the arena in a ${ls.lux.car === "hyper" ? "hypercar" : "coupe"} — cameras went wild. Better back it up on the pitch!`,
        ru: `${u.name} прикатил на арену на ${ls.lux.car === "hyper" ? "гиперкаре" : "купе"} — камеры в шоке. Главное теперь не слить 0-3!`,
        de: `${u.name} rollt im ${ls.lux.car === "hyper" ? "Hypercar" : "Coupé"} an der Arena vor – jetzt muss Leistung her!`,
      }),
    }, state);
    return { ok: true, followersGained: gain };
  }

  function giftRookieCar(/** @type {any} */ state, /** @type {any} */ mateId) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "Player career required.", ru: "Доступно в карьере игрока.", de: "Nur in Spielerkarriere." }) };
    const mate = squadOf(state, true).find((/** @type {any} */ p) => String(p.id) === String(mateId));
    if (!mate || !M.isRookieGiftEligible(mate, u)) return { ok: false, error: "not-eligible", message: tr({ en: "No eligible young/lower-wage teammate found.", ru: "Нет подходящего молодого тиммейта для подарка.", de: "Kein passender junger Mitspieler." }) };
    if (d.giftedMates.includes(String(mate.id))) return { ok: false, error: "already-gifted", message: tr({ en: "You already gifted a car to this teammate.", ru: "Ты уже подарил машину этому тиммейту.", de: "Diesem Mitspieler bereits geschenkt." }) };
    const cost = 18000 * scaleOf(state);
    if (!ctx.career.money(-cost, `Gifted compact car to ${mate.name}`, state)) return { ok: false, error: "money", message: tr({ en: "Not enough funds for the gift car.", ru: "Недостаточно средств для подарка.", de: "Nicht genug Geld." }) };
    d.giftedMates.push(String(mate.id));
    const s = sync();
    if (s) {
      s.setRelationBoth(state, mate.id, u.id, 26, "car-gift-loyalty");
      s.pushDirectMessage(state, mate, {
        en: `Bro I still can't believe you bought me a car... I've got your back for life, on and off the pitch.`,
        ru: `Бро, я до сих пор не верю, что ты подогнал мне тачку... Я за тебя горой до конца карьеры!`,
        de: `Alter, ich kann nicht glauben, dass du mir ein Auto geschenkt hast – ewige Loyalität!`,
      });
    } else ctx.career.relate(mate.id, u.id, 26, "car-gift-loyalty");
    ctx.career.morale(mate, 12);
    return { ok: true, mate: mate.name, cost };
  }

  // ------------------------------------------------------------------ #3 LAN Tunnel Fit
  function setTunnelFit(/** @type {any} */ state, /** @type {"luxury"|"merch"|"hoodie"} */ styleId) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    const style = M.TUNNEL_STYLES[styleId];
    if ((!u && !isMgr) || !d || !style) return { ok: false, error: "invalid", message: tr({ en: "Invalid tunnel fit style.", ru: "Неверный образ для выхода.", de: "Ungültiger Stil." }) };
    if (u && !(u.teamId >= 0) && (Number(u.rating) || 50) < 75) {
      return { ok: false, error: "not-pro", message: tr({ en: "LAN Tunnel Walk fits unlock once you sign with a Pro Club or reach 75+ OVR.", ru: "Образы «Выход в тоннеле LAN» открываются с про-клубом или на 75+ OVR.", de: "LAN-Outfits ab Pro-Club oder 75+ OVR." }) };
    }
    const today = state.currentDate || "2026-01-01";
    if (d.tunnelFit && d.tunnelFit.date && daysBetween(d.tunnelFit.date, today) < 7 && d.tunnelFit.style === styleId) {
      return { ok: false, error: "cooldown", message: tr({ en: "Tunnel fit already locked for this week.", ru: "Образ на эту неделю уже выбран.", de: "Outfit für diese Woche schon aktiv." }) };
    }
    const ls = lsData(state);
    const hasWatch = !!(ls?.lux?.watch);
    const cost = styleId === "luxury" && !hasWatch ? style.stylistCost * scaleOf(state) : 0;
    if (cost > 0 && !ctx.career.money(-cost, "LAN luxury stylist", state)) return { ok: false, error: "money", message: tr({ en: "Not enough funds for stylist.", ru: "Недостаточно средств на стилиста.", de: "Nicht genug Geld." }) };
    const alreadyGotBonus = !!(d.lastTunnelBonusDate && daysBetween(d.lastTunnelBonusDate, today) < 14);
    d.tunnelFit = { style: styleId, date: today, until: addDays(today, 14) };
    if (!alreadyGotBonus) {
      d.lastTunnelBonusDate = today;
      if (u) u.followers = (Number(u.followers) || 0) + style.followersBonus;
      if (style.coachTrust && u && u.teamId >= 0) ctx.career.relate(`coach:${u.teamId}`, u.id, style.coachTrust, "tunnel-hoodie-focus");
    }
    ctx.events.emit("lifestyle-plus:tunnel-fit", { state, style: styleId, boost: style.merchBoost });
    return { ok: true, style: styleId, cost };
  }

  // ------------------------------------------------------------------ #5 Real Business Ventures (Player OR Manager Club Ventures!)
  function buyVenture(/** @type {any} */ state, /** @type {string} */ id, /** @type {any} */ targetOrgId) {
    if (!setting("businesses", state)) return { ok: false, error: "disabled", message: tr({ en: "Business ventures disabled.", ru: "Бизнес-проекты отключены.", de: "Geschäfte deaktiviert." }) };
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    const def = M.VENTURES[/** @type {keyof typeof M.VENTURES} */ (id)];
    if ((!u && !isMgr) || !d || !def) return { ok: false, error: "invalid", message: tr({ en: "Invalid business venture.", ru: "Неверный бизнес-проект.", de: "Ungültiges Geschäft." }) };
    if (u) {
      const hasClub = u.teamId != null && Number(u.teamId) >= 0;
      const ovr = Number(u.rating) || 50;
      const fol = Number(u.followers) || 0;
      if (id === "peripherals" && !hasClub && ovr < 76 && fol < 15000) {
        return { ok: false, error: "not-eligible", message: tr({ en: "Signature Peripherals Brand requires 15,000+ fans, 76+ OVR, or a Pro Club.", ru: "Свой бренд девайсов требует 15 000+ фанатов, 76+ OVR или про-клуб.", de: "Erfordert 15.000+ Fans, 76+ OVR oder Pro-Club." }) };
      }
      if ((id === "bootcamp_center" || id === "tier2_stake") && !hasClub && ovr < 74) {
        return { ok: false, error: "not-eligible", message: tr({ en: "Requires Pro Club standing or 74+ OVR to invest in pro infrastructure.", ru: "Инвестиции в про-инфраструктуру требуют про-клуба или 74+ OVR.", de: "Erfordert Pro-Club oder 74+ OVR." }) };
      }
    }
    const cur = d.ventures[id];
    const nextLevel = cur ? cur.level + 1 : 1;
    if (nextLevel > 3) return { ok: false, error: "max-level", message: tr({ en: "Already at max level (L3).", ru: "Уже максимальный уровень (L3).", de: "Bereits maximale Stufe (L3)." }) };
    const cost = Math.round(def.cost * (nextLevel === 1 ? 1 : nextLevel === 2 ? 0.75 : 1.1) * scaleOf(state));
    if (!ctx.career.money(-cost, `Venture ${id} L${nextLevel}`, state)) return { ok: false, error: "money", message: tr({ en: "Not enough funds for this venture.", ru: "Недостаточно средств для инвестиции.", de: "Nicht genug Geld." }) };

    let orgMeta = {};
    const myTeamId = u ? u.teamId : state.userTeamId;
    if (id === "tier2_stake" && !cur) {
      const eligible = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== myTeamId && !t.national && !t.rlcFreeAgent);
      const t2 = targetOrgId != null
        ? eligible.find((/** @type {any} */ t) => String(t.id) === String(targetOrgId))
        : [...eligible].sort((a, b) => (Number(a.prestige) || 50) - (Number(b.prestige) || 50))[0];
      if (t2) orgMeta = { targetOrgId: t2.id, targetOrgName: t2.name };
    }
    d.ventures[id] = { ...(cur || {}), level: nextLevel, strategy: cur?.strategy || "balanced", roiMod: Number(cur?.roiMod) || 0, boughtDate: cur?.boughtDate || state.currentDate, totalInvested: (cur?.totalInvested || 0) + cost, totalEarned: cur?.totalEarned || 0, ...orgMeta };
    return { ok: true, id, level: nextLevel, cost, venture: d.ventures[id] };
  }

  function setVentureStrategy(/** @type {any} */ state, /** @type {string} */ id, /** @type {"conservative"|"balanced"|"aggressive"} */ strategy) {
    const d = data(state);
    if (!d || !d.ventures[id] || !M.VENTURE_STRATEGIES[strategy]) return { ok: false, error: "invalid", message: tr({ en: "Invalid venture or strategy.", ru: "Неверный бизнес или стратегия.", de: "Ungültige Strategie." }) };
    d.ventures[id].strategy = strategy;
    return { ok: true, id, strategy };
  }

  function resolveVentureDilemma(/** @type {any} */ state, /** @type {string} */ choiceId) {
    const d = data(state);
    const u = me(state);
    if (!d || !d.pendingVentureDilemma) return { ok: false, error: "none" };
    const vid = d.pendingVentureDilemma.ventureId;
    const def = M.VENTURE_DILEMMAS[/** @type {keyof typeof M.VENTURE_DILEMMAS} */ (vid)];
    const v = d.ventures[vid];
    const ch = def?.choices.find((c) => c.id === choiceId);
    if (!def || !v || !ch) return { ok: false, error: "invalid" };
    const scale = scaleOf(state);
    const cash = Math.round((Number(ch.cash) || 0) * scale);
    if (cash < 0 && !ctx.career.money(cash, `Business decision (${vid}: ${ch.id})`, state)) {
      return { ok: false, error: "money", message: tr({ en: `Need $${Math.abs(cash).toLocaleString("en-US")} for this option.`, ru: `Нужно $${Math.abs(cash).toLocaleString("en-US")} для этого решения.`, de: `Benötigt $${Math.abs(cash).toLocaleString("en-US")}.` }) };
    }
    if (cash > 0) ctx.career.money(cash, `Business payout (${vid}: ${ch.id})`, state);
    if (ch.roiMod) v.roiMod = M.r1(M.clamp((Number(v.roiMod) || 0) + ch.roiMod, -0.4, 0.9));
    if (u && ch.fans) u.followers = Math.max(0, (Number(u.followers) || 0) + ch.fans);
    if (ch.backlash) {
      ctx.career.post({
        name: "Esports Business Daily",
        handle: "EsportsBizDaily",
        text: tr({
          en: `Fans criticizing ${u ? u.name : "club"}'s ${tr(M.VENTURES[/** @type {keyof typeof M.VENTURES} */ (vid)]?.label)} after cutting corners on a major event.`,
          ru: `Фанаты критикуют бизнес ${u ? u.name : "клуба"} (${tr(M.VENTURES[/** @type {keyof typeof M.VENTURES} */ (vid)]?.label)}) за экономию на качестве.`,
          de: `Kritik am Geschäft von ${u ? u.name : "Club"} nach Sparmassnahmen.`,
        }),
      }, state);
    } else if (ch.roiMod > 0 || cash >= 10000) {
      ctx.career.news({
        headline: tr({
          en: `${u ? u.name : "Club"}'s ${tr(M.VENTURES[/** @type {keyof typeof M.VENTURES} */ (vid)]?.label)} scores major business win!`,
          ru: `Бизнес ${u ? u.name : "клуба"} (${tr(M.VENTURES[/** @type {keyof typeof M.VENTURES} */ (vid)]?.label)}) вышел на новый уровень!`,
          de: `Starker Business-Erfolg für ${u ? u.name : "Club"}!`,
        }),
        category: "club",
      }, state);
    }
    d.pendingVentureDilemma = null;
    return { ok: true, choice: ch.id, cash, roiMod: v.roiMod };
  }

  function resolveConflictOfInterest(/** @type {any} */ state, /** @type {"divest"|"recuse"|"fine"} */ choice) {
    const d = data(state);
    const v = d?.ventures?.tier2_stake;
    if (!v || !v.conflictActive) return { ok: false, error: "none", message: tr({ en: "No active conflict of interest.", ru: "Нет активного конфликта интересов.", de: "Kein aktiver Interessenkonflikt." }) };
    const scale = scaleOf(state);
    if (choice === "divest") {
      const invested = Number(v.totalInvested) || Math.round(M.VENTURES.tier2_stake.cost * v.level * scale);
      const payout = Math.round(invested * 0.78);
      ctx.career.money(payout, `Divested Tier-2 stake (${v.targetOrgName || "org"})`, state);
      delete d.ventures.tier2_stake;
      return { ok: true, choice, payout };
    }
    if (choice === "fine") {
      const fine = 15000 * scale;
      if (!ctx.career.money(-fine, "League conflict-of-interest fine", state)) {
        return { ok: false, error: "money", message: tr({ en: "Not enough funds to pay the fine — divest or recuse instead.", ru: "Недостаточно средств на штраф — продай долю или возьми отвод.", de: "Nicht genug Geld für die Strafe." }) };
      }
      v.conflictActive = false;
      v.resolvedFixtures = [...(v.resolvedFixtures || []), ...(v.clashFixtureIds || [])].slice(-20);
      return { ok: true, choice, fine };
    }
    v.conflictActive = false;
    v.resolvedFixtures = [...(v.resolvedFixtures || []), ...(v.clashFixtureIds || [])].slice(-20);
    v.recusedUntil = addDays(state.currentDate, 14);
    return { ok: true, choice };
  }

  // ------------------------------------------------------------------ #6 Regional Youth Grants (Deep National Youth Program!)
  function spawnAcademyGraduates(/** @type {any} */ state, /** @type {number} */ count, /** @type {string} */ seedTag) {
    const d = data(state);
    const u = me(state);
    if (!d || !Array.isArray(state?.players) || count <= 0) return [];
    const impact = M.grantImpact(d.grants.points);
    const nation = d.grants.nation || (u && u.nation) || "FR";
    const focusDef = M.GRANT_FOCUSES[/** @type {keyof typeof M.GRANT_FOCUSES} */ (d.grants.focus)] || M.GRANT_FOCUSES.mechanical;
    const club = state.userTeamId >= 0 ? (state.teams || []).find((/** @type {any} */ t) => t && t.id === state.userTeamId) : null;
    const benefactor = u ? u.name : (club ? club.name : "Club Academy");
    const rand = ctx.career.rand(`grant-grad:${seedTag}:${nation}:${(d.grants.graduateIds || []).length}`);
    const used = new Set(state.players.map((/** @type {any} */ p) => String((p && p.name) || "").toLowerCase()));
    const spawned = [];
    if (!Array.isArray(d.grants.graduateIds)) d.grants.graduateIds = [];

    for (let i = 0; i < count; i++) {
      const nextId = Math.max(Number(state.nextId) || 1000, ...state.players.map((/** @type {any} */ p) => (Number(p?.id) || 0) + 1));
      state.nextId = nextId + 1;
      const rName = M.youthName(rand, used);
      const ovr = Math.min(84, 67 + impact.ratingBoost + Math.floor(rand() * 4));
      const pot = Math.min(96, ovr + 11 + impact.ratingBoost);
      const regen = {
        id: nextId,
        name: rName,
        teamId: -1,
        age: 16 + Math.floor(rand() * 2),
        nation,
        rating: ovr,
        potential: pot,
        wage: 0,
        followers: 1400 + impact.ratingBoost * 800,
        playstyle: focusDef.playstyle,
        retired: false,
        originGrant: benefactor,
        // (all of what the game gives a player: without the career's numbers the next season could not begin)
        ratingExact: ovr,
        form: 0,
        isUser: false,
        absence: null,
        morale: 72,
        moraleStage: "happy",
        wantsOut: false,
        refusing: false,
        benchedRun: 0,
        peakAge: 24,
        contractSeasons: 0,
        season: M.noStats(),
        career: M.noStats(),
      };
      state.players.push(regen);
      d.grants.graduateIds.unshift(regen.id);
      d.grants.spawnedNames.unshift(`${regen.name} (${regen.rating} OVR · ${regen.potential} POT)`);
      // High loyalty to their benefactor in Discord/relations!
      if (u) {
        if (sync()) sync().setRelationBoth(state, regen.id, u.id, 28, "youth-grant-mentor");
        else ctx.career.relate(regen.id, u.id, 28, "youth-grant-mentor");
      }
      spawned.push(regen);
    }
    if (d.grants.graduateIds.length > 30) d.grants.graduateIds.length = 30;
    if (d.grants.spawnedNames.length > 40) d.grants.spawnedNames.length = 40;
    return spawned;
  }

  function setGrantFocus(/** @type {any} */ state, /** @type {string} */ focusId) {
    const d = data(state);
    if (!d || !M.GRANT_FOCUSES[/** @type {keyof typeof M.GRANT_FOCUSES} */ (focusId)]) return { ok: false, error: "invalid" };
    d.grants.focus = focusId;
    return { ok: true, focus: focusId };
  }

  function fundGrant(/** @type {any} */ state, /** @type {string} */ tierId) {
    if (!setting("regionalGrants", state)) return { ok: false, error: "disabled", message: tr({ en: "Regional grants disabled.", ru: "Гранты отключены в настройках.", de: "Jugendförderung deaktiviert." }) };
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const d = data(state);
    const tier = M.GRANT_TIERS.find((x) => x.id === tierId);
    if ((!u && !isMgr) || !d || !tier) return { ok: false, error: "invalid", message: tr({ en: "Invalid grant tier.", ru: "Неверный уровень гранта.", de: "Ungültige Stufe." }) };
    const cost = tier.cost * scaleOf(state);
    if (!ctx.career.money(-cost, `Regional Youth Grant (${tier.id})`, state)) return { ok: false, error: "money", message: tr({ en: "Not enough funds for this youth grant.", ru: "Недостаточно средств для гранта.", de: "Nicht genug Geld." }) };
    d.grants.points = (d.grants.points || 0) + tier.points;
    d.grants.totalSpent = (d.grants.totalSpent || 0) + cost;
    const club = state.userTeamId >= 0 ? (state.teams || []).find((/** @type {any} */ t) => t && t.id === state.userTeamId) : null;
    const firstMate = squadOf(state, false)[0];
    d.grants.nation = (u && u.nation) || d.grants.nation || (firstMate && firstMate.nation) || "FR";
    const impact = M.grantImpact(d.grants.points);
    if (impact.ambassador && sync()) {
      sync().addTag(state, { tag: "ambassador_of_nation", scope: "global", days: 365, meta: { nation: d.grants.nation } });
    }
    const fanGain = Number(tier.fans) || tier.points * 1200;
    if (u) {
      u.followers = (Number(u.followers) || 0) + fanGain;
      ctx.career.nudge(u, { mind: 4 }, "youth-grant-pride");
      // Boost respect across clubs in your region!
      const localClubs = (state.teams || []).filter((/** @type {any} */ t) => t && !t.national && !t.rlcFreeAgent).slice(0, 4);
      for (const lc of localClubs) ctx.career.relate(`club:${lc.id}`, u.id, tier.points >= 3 ? 8 : 4, "national-hero-grant");
    }

    // Immediate visible result: scout & graduate real home-nation protégé(s) right now!
    const graduates = spawnAcademyGraduates(state, tier.graduatesNow || 1, `${state.currentDate}:${tier.id}`);
    const actorName = u ? u.name : (club ? club.name : "Club");
    const firstKid = graduates[0];
    if (firstKid && u) {
      ctx.career.post({
        kind: "player",
        authorId: firstKid.id,
        name: firstKid.name,
        handle: String(firstKid.name).toLowerCase().replace(/[^a-z0-9_]/g, ""),
        text: tr({
          en: `Just won the ${d.grants.nation} Youth Cup funded by @${String(u.name).replace(/^@+/, "")}! Grateful for the chance — next stop RLCS 🏆`,
          ru: `Только что выиграл молодёжный кубок ${d.grants.nation} от @${String(u.name).replace(/^@+/, "")}! Спасибо за шанс — следующая цель RLCS 🏆`,
          de: `Habe gerade den ${d.grants.nation} Jugend-Cup von @${String(u.name).replace(/^@+/, "")} gewonnen! Nächstes Ziel: RLCS 🏆`,
        }),
      }, state);
    }
    ctx.career.news({
      headline: tr({
        en: `${actorName} invests $${cost.toLocaleString("en-US")} into ${d.grants.nation} youth Rocket League${firstKid ? ` — ${firstKid.name} (${firstKid.rating} OVR) breaks out!` : ""}`,
        ru: `${actorName} вложил $${cost.toLocaleString("en-US")} в молодёжный RL в ${d.grants.nation}${firstKid ? ` — засиял талант ${firstKid.name} (${firstKid.rating} OVR)!` : ""}`,
        de: `${actorName} investiert $${cost.toLocaleString("en-US")} in die Jugend (${d.grants.nation})`,
      }),
      category: "club",
      playerId: u ? u.id : undefined,
    }, state);
    return { ok: true, impact, cost, fanGain, graduates: graduates.map((g) => ({ id: g.id, name: g.name, rating: g.rating, potential: g.potential })) };
  }

  /** Spawn/upgrade home-nation youth talents on new season based on #6 grant level */
  function applyRegionalTalentBoost(/** @type {any} */ state) {
    const d = data(state);
    const u = me(state);
    if (!d || !d.grants?.points || d.grants.lastSeasonSpawned === state.season) return;
    const impact = M.grantImpact(d.grants.points);
    if (!impact.extraRegens) return;
    d.grants.lastSeasonSpawned = state.season;
    if (impact.ambassador && sync()) {
      sync().addTag(state, { tag: "ambassador_of_nation", scope: "global", days: 365, meta: { nation: d.grants.nation || "FR" } });
    }
    const nation = d.grants.nation || (u && u.nation) || "FR";
    const club = state.userTeamId >= 0 ? (state.teams || []).find((/** @type {any} */ t) => t && t.id === state.userTeamId) : null;
    const benefactor = u ? u.name : (club ? club.name : "Club Academy");
    const candidates = (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && (!u || p.id !== u.id) && p.nation === nation && Number(p.age) <= 18 && !p.originGrant);
    let boosted = 0;
    if (!Array.isArray(d.grants.graduateIds)) d.grants.graduateIds = [];
    for (const c of candidates.slice(0, impact.extraRegens)) {
      c.rating = Math.min(92, (Number(c.rating) || 68) + impact.ratingBoost);
      c.potential = Math.min(96, (Number(c.potential) || 78) + impact.ratingBoost);
      c.originGrant = benefactor;
      d.grants.graduateIds.unshift(c.id);
      d.grants.spawnedNames.unshift(`${c.name} (${c.rating} OVR)`);
      if (u) ctx.career.relate(c.id, u.id, 22, "youth-grant-mentor");
      boosted++;
    }
    if (boosted < impact.extraRegens) {
      spawnAcademyGraduates(state, impact.extraRegens - boosted, `season:${state.season}`);
    }
  }

  // ------------------------------------------------------------------ Weekly tick & Match finish hooks
  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const u = me(state);
    const myTeamId = u ? u.teamId : state.userTeamId;

    // Expire tunnel fit after 14 days
    if (d.tunnelFit && d.tunnelFit.until && d.tunnelFit.until < state.currentDate) d.tunnelFit = null;

    // Track Jersey Wall stats (Player OR Manager club!)
    if (myTeamId != null && myTeamId >= 0) {
      const tm = (state.teams || []).find((/** @type {any} */ t) => t && t.id === myTeamId);
      if (tm) {
        const j = (d.jerseys[String(tm.id)] = d.jerseys[String(tm.id)] || { teamId: tm.id, name: tm.name, color: tm.color || "#e5b453", seasons: [], titles: 0 });
        if (state.season != null && !j.seasons.includes(state.season)) j.seasons.push(state.season);
      }
    }

    // Prune expired hangover/bootcamp form modifiers
    for (const [pid, mod] of Object.entries(d.attendeeFormMods)) {
      if (mod && mod.until && mod.until < state.currentDate) delete d.attendeeFormMods[pid];
    }

    // Season talent grant rollover (#6)
    applyRegionalTalentBoost(state);

    // Weekly venture revenue (#5) — exact ISO 7-day cycle (52 weeks/yr, zero back-to-back month boundary bugs!)
    const weekNum = isoWeekKey(state.currentDate);
    if (weekNum != null && d.lastBusinessWeek !== weekNum) {
      d.lastBusinessWeek = weekNum;
      const scale = scaleOf(state);
      const squad = squadOf(state, false);
      const refFollowers = u ? Number(u.followers) || 0 : squad.reduce((a, p) => a + (Number(p.followers) || 0), 0);
      const refWins = u ? Number(u.season?.wins) || 0 : Math.max(0, ...squad.map((p) => Number(p.season?.wins) || 0));
      for (const [id, v] of Object.entries(d.ventures)) {
        if (!v) continue;
        const net = M.weeklyVentureProfit(id, { level: v.level, followers: refFollowers, recentWins: refWins, scale, strategy: v.strategy, roiMod: v.roiMod });
        if (net !== 0) {
          ctx.career.money(net, `Business (${id}) weekly net`, state);
          v.totalEarned = (v.totalEarned || 0) + net;
        }
        // Roll interactive business opportunity / crisis dilemma based on strategy risk!
        if (!d.pendingVentureDilemma && M.VENTURE_DILEMMAS[/** @type {keyof typeof M.VENTURE_DILEMMAS} */ (id)]) {
          const strat = M.VENTURE_STRATEGIES[/** @type {keyof typeof M.VENTURE_STRATEGIES} */ (v.strategy)] || M.VENTURE_STRATEGIES.balanced;
          const randV = ctx.career.rand(`vdil:${weekNum}:${id}`);
          if (randV() < strat.eventChance) {
            d.pendingVentureDilemma = { id: M.VENTURE_DILEMMAS[/** @type {keyof typeof M.VENTURE_DILEMMAS} */ (id)].id, ventureId: id, date: state.currentDate };
          }
        }
        // Bootcamp center rental rotates organically across other clubs every week!
        if (id === "bootcamp_center" && u) {
          const otherTeams = (state.teams || []).filter((/** @type {any} */ t) => t && t.id !== myTeamId && !t.national && !t.rlcFreeAgent);
          if (otherTeams.length) {
            const renter = otherTeams[Math.abs(weekNum * 13 + (state.season || 1) * 7) % otherTeams.length];
            const roster = (state.players || []).filter((/** @type {any} */ p) => p && p.teamId === renter.id && !p.retired);
            const renterPlayer = roster.length ? roster[Math.abs(weekNum) % roster.length] : null;
            if (renterPlayer) ctx.career.relate(renterPlayer.id, u.id, 1.5, "bootcamp-center-rental");
          }
        }
      }
    }

    // Check Conflict of Interest on upcoming fixtures (#5 tier2_stake) — skips already-resolved fixtures!
    const stake = d.ventures.tier2_stake;
    if (stake && stake.targetOrgId != null && !stake.conflictActive && myTeamId >= 0) {
      const resolved = new Set(stake.resolvedFixtures || []);
      const clashes = (state.fixtures || []).filter((/** @type {any} */ f) => f && !f.played && !resolved.has(f.id) && ((f.homeId === myTeamId && f.awayId === stake.targetOrgId) || (f.awayId === myTeamId && f.homeId === stake.targetOrgId)));
      if (clashes.length) {
        stake.conflictActive = true;
        stake.clashFixtureIds = clashes.map((f) => f.id);
        ctx.career.mail({
          title: tr({ en: "Conflict of Interest: Your Tier-2 Org!", ru: "Конфликт интересов: твоя тир-2 орга в сетке!", de: "Interessenkonflikt: Deine Tier-2-Org!" }),
          body: tr({
            en: `Your club was drawn against ${stake.targetOrgName}, in which you hold a minority stake. Resolve this under Lifestyle+ → Ventures.`,
            ru: `Твой клуб попал в сетке на ${stake.targetOrgName}, где у тебя есть доля. Реши вопрос в Лайфстайл+ → Бизнес.`,
            de: `Dein Team trifft auf ${stake.targetOrgName}, an der du beteiligt bist. Kläre dies unter Lifestyle+.`,
          }),
        }, state);
      }
    }
  });

  // Match finished: check post-party loss backlash (#1) & hypercar 0-3 sweep backlash (#2) — ignores failed launches & non-career fixtures!
  ctx.events.on("game:match-finished", (/** @type {any} */ ev) => {
    if (ev && ev.ok === false) return;
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    const u = me(state);
    if (!state || state.kickoff || !d || !u || !(u.teamId >= 0)) return;
    const fx = (state.fixtures || [])
      .filter((/** @type {any} */ f) => f && f.played && !f.kickoff && !f.rlcRanked && !f.rlcSixMans && !f.rlcRoadCup && !f.rlcTrial && !f.rlcTourney && (f.homeId === u.teamId || f.awayId === u.teamId) && (!state.currentDate || f.date === state.currentDate))
      .slice(-1)[0];
    if (!fx) return;
    const isHome = fx.homeId === u.teamId;
    const ourWins = isHome ? Number(fx.homeWins) || 0 : Number(fx.awayWins) || 0;
    const oppWins = isHome ? Number(fx.awayWins) || 0 : Number(fx.homeWins) || 0;
    const lost = oppWins > ourWins;

    if (lost && d.lastHostInfo && d.lastHostInfo.style === "party" && daysBetween(d.lastHostInfo.date, state.currentDate) <= 2) {
      ctx.career.relate(`coach:${u.teamId}`, u.id, -8, "lost-after-home-party");
      ctx.career.post({
        name: "RLCS Critic",
        handle: "RLCSCritic",
        text: tr({
          en: `Throwing a house party two days before a series and dropping ${ourWins}-${oppWins}? Zero discipline from ${u.name}.`,
          ru: `Закатить тусу дома за два дня до серии и отлететь ${ourWins}-${oppWins}? Ноль дисциплины у ${u.name}.`,
          de: `Hausparty zwei Tage vor dem Match und dann ${ourWins}:${oppWins} verlieren? Schwach von ${u.name}.`,
        }),
      }, state);
      d.lastHostInfo = null;
    }

    if (lost && ourWins === 0 && oppWins >= 3 && d.hypercarArrivalDate === state.currentDate) {
      ctx.career.nudge(u, { mind: -8 }, "hypercar-0-3-backlash");
      if (sync()) sync().addTag(state, { tag: "car_flex_backlash", scope: "team", days: 7 });
      ctx.career.post({
        name: "RLCS Memes",
        handle: "RLCSMemes",
        text: tr({
          en: `Pulled up in a hypercar just to get swept 0-${oppWins} in 18 minutes 💀 Less car flexing, more freeplay @${u.name}`,
          ru: `Приехал на гиперкаре, чтобы отлететь 0-${oppWins} за 18 минут 💀 Меньше понтов на тачке, больше фриплея @${u.name}`,
          de: `Im Hypercar vorgefahren und 0:${oppWins} gesweept worden 💀 Weniger Show, mehr Freeplay @${u.name}`,
        }),
      }, state);
      d.hypercarArrivalDate = null;
    }

    // Real National Hero / Ambassador passive fan boost after match wins!
    if (!lost && d.grants?.points > 0) {
      const imp = M.grantImpact(d.grants.points);
      if (imp.fanGainBonusPct > 0) {
        const bonusFans = Math.round((80 + Math.sqrt(Math.max(0, Number(u.followers) || 0)) * 1.4) * (imp.fanGainBonusPct / 100));
        u.followers = (Number(u.followers) || 0) + bonusFans;
      }
    }
  });

  // Build B1 Trophy Room snapshot (Player OR Manager Club Cabinet!)
  function trophyRoomView(/** @type {any} */ state) {
    const u = me(state);
    const d = data(state);
    // (a won ranked tournament of RLCS History: with its season as it was called)
    const rt = state?.historical && ctx.services.has("ranked-tournaments") ? ctx.services.get("ranked-tournaments") : null;
    const trophies = (d?.trophies || []).map((/** @type {any} */ t) => (rt && typeof rt.titleCalled === "function" && String(t?.id).startsWith("rtour:") ? rt.titleCalled(state, t) : t));
    // Pull ONLY this player's / club's titles & awards from career memory
    const memFilter = u ? { limit: 120, player: u.id } : { limit: 120 };
    for (const mem of ctx.career.memory(memFilter)) {
      if (!u && state.userTeamId >= 0 && Array.isArray(mem.teams) && mem.teams.length && !mem.teams.includes(state.userTeamId)) continue;
      if (/title|award|champion|worlds|major|ewc|wheel/i.test(String(mem.type || ""))) {
        if (!trophies.some((t) => t.id === `${mem.date}:${mem.type}`)) {
          trophies.push({ id: `${mem.date}:${mem.type}`, title: mem.text || mem.type, date: mem.date, kind: /world/i.test(mem.type) ? "worlds" : /major/i.test(mem.type) ? "major" : "trophy", details: mem.data || {} });
        }
      }
    }
    const pickem = state?.rlcCore?.plugins?.["live-meta-politics"]?.data?.pickemCoins || [];
    for (const coin of pickem) {
      if (!trophies.some((t) => t.id === coin.id)) trophies.push({ ...coin, kind: "pickem" });
    }
    const squad = squadOf(state, false);
    const followers = u ? Number(u.followers) || 0 : squad.reduce((a, p) => a + (Number(p.followers) || 0), 0);
    const creator = state?.rlcCore?.plugins?.["creator-hub"]?.data || {};
    const realYt = Number(creator?.ch?.youtube?.subs);
    const ytSubs = Number.isFinite(realYt) && realYt > 0 ? realYt : Math.round(followers * 0.5);
    const mediaPlaques = [];
    if (ytSubs >= 100000) mediaPlaques.push({ id: "yt-silver", title: tr({ en: "YouTube Silver Play Button (100K)", ru: "Серебряная кнопка YouTube (100K)", de: "YouTube Silver Play Button (100K)" }), tier: "silver" });
    if (ytSubs >= 1000000) mediaPlaques.push({ id: "yt-gold", title: tr({ en: "YouTube Gold Play Button (1M)", ru: "Золотая кнопка YouTube (1M)", de: "YouTube Gold Play Button (1M)" }), tier: "gold" });
    if (followers >= 50000) mediaPlaques.push({ id: "twitch-partner", title: tr({ en: "Twitch Partner Badge", ru: "Статус Twitch Partner", de: "Twitch Partner Badge" }), tier: "violet" });
    const merchDrops = state?.rlcCore?.plugins?.["media-agents-drama"]?.data?.merchHistory || [];
    for (const drop of merchDrops.slice(0, 6)) {
      mediaPlaques.push({ id: `merch:${drop.id}`, title: `${tr(drop.itemLabelObj || drop.itemLabel)} (${drop.sold}/${drop.batch})`, tier: drop.sold >= drop.batch ? "gold" : "cyan" });
    }
    // every sponsor he ever had, each one once, the newest first
    /** @type {any[]} */
    const partners = [];
    for (const sp of state?.rlcCore?.plugins?.["media-agents-drama"]?.data?.sponsors || []) {
      if (sp && !partners.some((x) => x.brand === sp.brand)) partners.push({ brandId: sp.brandId, brand: sp.brand });
    }
    return {
      trophies,
      partners,
      jerseys: Object.values(d?.jerseys || {}),
      mediaPlaques,
      ambassador: M.grantImpact(d?.grants?.points || 0).ambassador,
    };
  }

  // Expose service for cross-plugin integration (#3 -> #49, #6 -> #37, B1 -> #54)
  const api = {
    model: M,
    hostEvent,
    resolveEventDilemma,
    filmCarVlog,
    scheduleHypercarArrival,
    giftRookieCar,
    setTunnelFit,
    buyVenture,
    setVentureStrategy,
    resolveVentureDilemma,
    resolveConflictOfInterest,
    fundGrant,
    setGrantFocus,
    trophyRoomView,
    getActiveTunnelFit: (/** @type {any} */ s) => {
      const tf = data(s)?.tunnelFit;
      if (!tf || (tf.until && s?.currentDate && tf.until < s.currentDate)) return null;
      return tf;
    },
    getNationGrantImpact: (/** @type {any} */ s) => M.grantImpact(data(s)?.grants?.points || 0),
    addGrantPoints: (/** @type {any} */ s, /** @type {number} */ pts) => {
      const d = data(s);
      if (!d || !(Number(pts) > 0)) return 0;
      d.grants.points = (d.grants.points || 0) + Number(pts);
      const imp = M.grantImpact(d.grants.points);
      if (imp.ambassador && sync()) sync().addTag(s, { tag: "ambassador_of_nation", scope: "global", days: 365, meta: { nation: d.grants.nation || "FR" } });
      return d.grants.points;
    },
    awardTrophy: (/** @type {any} */ s, /** @type {any} */ t) => {
      const d = data(s);
      if (!d || !t) return;
      if (!d.trophies.some((/** @type {any} */ x) => x.id === t.id)) {
        d.trophies.unshift(t);
        if (d.trophies.length > 120) d.trophies.length = 120;
        const myTeamId = me(s)?.teamId ?? s?.userTeamId;
        if (myTeamId != null && myTeamId >= 0 && d.jerseys[String(myTeamId)]) {
          d.jerseys[String(myTeamId)].titles = (d.jerseys[String(myTeamId)].titles || 0) + 1;
        }
      }
    },
  };
  ctx.services.provide("lifestyle-plus", api);
  ctx.plugins.share(api);

  // Actions for UI
  ctx.actions.register("view", () => {
    const s = ctx.game.state();
    const d = data(s);
    const ls = lsData(s);
    if (!s || s.kickoff || !d) return { active: false };
    const u = me(s);
    const isMgr = !u && s.userTeamId != null && Number(s.userTeamId) >= 0;
    if (!u && !isMgr) return { active: false };
    const homeId = isMgr ? "house" : ls?.home?.id || null;
    const carId = isMgr ? null : ls?.lux?.car || null;
    const squad = squadOf(s, !isMgr);
    const anchorTeamId = u ? u.teamId : s.userTeamId;
    const crossCandidates = homeId === "villa"
      ? (s.players || []).filter((/** @type {any} */ p) => p && !p.retired && p.teamId !== anchorTeamId && p.teamId >= 0 && Number(p.rating) >= 78).slice(0, 8)
      : [];
    const refFollowers = u ? Number(u.followers) || 0 : squad.reduce((a, p) => a + (Number(p.followers) || 0), 0);
    const refWins = u ? Number(u.season?.wins) || 0 : Math.max(0, ...squad.map((p) => Number(p.season?.wins) || 0));
    return {
      active: true,
      careerMode: isMgr ? "manager" : "player",
      date: s.currentDate,
      balance: Number(isMgr ? (s.teams || []).find((/** @type {any} */ t) => t && t.id === s.userTeamId)?.budget : s.wallet?.balance) || 0,
      scale: scaleOf(s),
      homeId,
      homeTier: homeId ? M.HOST_TIERS[/** @type {keyof typeof M.HOST_TIERS} */ (homeId)] : null,
      eventVibes: Object.values(M.EVENT_VIBES),
      pendingEventDilemma: d.pendingEventDilemma ? { ...d.pendingEventDilemma, def: M.EVENT_DILEMMAS[/** @type {keyof typeof M.EVENT_DILEMMAS} */ (d.pendingEventDilemma.id)] } : null,
      carId,
      vlogConcepts: Object.values(M.VLOG_CONCEPTS),
      activeSponsors: (s?.rlcCore?.plugins?.["media-agents-drama"]?.data?.sponsors || []).filter((/** @type {any} */ x) => x && x.active).map((/** @type {any} */ x) => ({ id: x.id, brandId: x.brandId, brand: x.brand })),
      hasWatch: !!(ls?.lux?.watch),
      tunnelFit: d.tunnelFit,
      lastHostDate: d.lastHostDate,
      squad: squad.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, age: p.age, rating: p.rating, rookieEligible: !!u && M.isRookieGiftEligible(p, u) && !d.giftedMates.includes(String(p.id)) })),
      crossCandidates: crossCandidates.map((/** @type {any} */ p) => ({ id: p.id, name: p.name, rating: p.rating })),
      ventureStrategies: Object.values(M.VENTURE_STRATEGIES),
      pendingVentureDilemma: d.pendingVentureDilemma ? { ...d.pendingVentureDilemma, def: M.VENTURE_DILEMMAS[/** @type {keyof typeof M.VENTURE_DILEMMAS} */ (d.pendingVentureDilemma.ventureId)] } : null,
      ventures: Object.values(M.VENTURES).map((v) => {
        const owned = d.ventures[v.id] || null;
        const nextLvl = owned ? owned.level + 1 : 1;
        const nextCost = nextLvl <= 3 ? Math.round(v.cost * (nextLvl === 1 ? 1 : nextLvl === 2 ? 0.75 : 1.1) * scaleOf(s)) : 0;
        return {
          ...v,
          owned,
          nextCost,
          weeklyEst: M.weeklyVentureProfit(v.id, { level: owned?.level || 1, followers: refFollowers, recentWins: refWins, scale: scaleOf(s), strategy: owned?.strategy, roiMod: owned?.roiMod }),
        };
      }),
      grants: {
        ...d.grants,
        nation: d.grants.nation || (u && u.nation) || "FR",
        focus: d.grants.focus || "mechanical",
        focuses: Object.values(M.GRANT_FOCUSES),
        impact: M.grantImpact(d.grants.points),
        tiers: M.GRANT_TIERS,
        graduates: (d.grants.graduateIds || [])
          .map((/** @type {any} */ gid) => (s.players || []).find((/** @type {any} */ p) => p && p.id === gid))
          .filter(Boolean)
          .slice(0, 8)
          .map((/** @type {any} */ p) => ({
            id: p.id,
            name: p.name,
            age: p.age,
            rating: p.rating,
            potential: p.potential,
            playstyle: p.playstyle || "balanced",
            clubName: (s.teams || []).find((/** @type {any} */ t) => t && t.id === p.teamId)?.name || "Free Agent",
          })),
      },
      museum: trophyRoomView(s),
    };
  }, { duringMatch: true });
  const SAVES = { saves: true };
  ctx.actions.register("host", (q) => hostEvent(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("eventDilemma", (q) => resolveEventDilemma(ctx.game.state(), q?.choiceId), SAVES);
  ctx.actions.register("carVlog", (q) => filmCarVlog(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("hypercarArrival", () => scheduleHypercarArrival(ctx.game.state()), SAVES);
  ctx.actions.register("giftCar", (q) => giftRookieCar(ctx.game.state(), q?.mateId), SAVES);
  ctx.actions.register("tunnelFit", (q) => setTunnelFit(ctx.game.state(), q?.style), SAVES);
  ctx.actions.register("buyVenture", (q) => buyVenture(ctx.game.state(), q?.id, q?.targetOrgId), SAVES);
  ctx.actions.register("ventureStrategy", (q) => setVentureStrategy(ctx.game.state(), q?.id, q?.strategy), SAVES);
  ctx.actions.register("ventureDilemma", (q) => resolveVentureDilemma(ctx.game.state(), q?.choiceId), SAVES);
  ctx.actions.register("resolveConflict", (q) => resolveConflictOfInterest(ctx.game.state(), q?.choice), SAVES);
  ctx.actions.register("fundGrant", (q) => fundGrant(ctx.game.state(), q?.tierId), SAVES);
  ctx.actions.register("grantFocus", (q) => setGrantFocus(ctx.game.state(), q?.focusId), SAVES);

  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core) return;
    const d = data(s);
    const ls = lsData(s);
    const ventures = Object.values(d?.ventures || {});
    const conflicts = ventures.filter((/** @type {any} */ v) => v && v.conflictActive).length + (d?.pendingEventDilemma ? 1 : 0) + (d?.pendingVentureDilemma ? 1 : 0);
    ev.core.plugins["lifestyle-plus"] = {
      active: true,
      homeId: ls?.home?.id || null,
      carId: ls?.lux?.car || null,
      venturesCount: ventures.length,
      conflicts,
      grantPoints: d?.grants?.points || 0,
      trophiesCount: trophyRoomView(s).trophies.length,
    };
  });

  return {
    deactivate() {},
  };
};
