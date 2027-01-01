// @ts-check
"use strict";

const M = require("./model");

/**
 * media-agents-drama (main process):
 * Realistic progression-gated Representation, Sponsors, Podcasts, Insiders, TwitLonger & Merch:
 *  - Weak/unknown rookie (50 OVR, 0 fans, FA) starts Self-Represented with ZERO sponsors, ZERO podcast invites, ZERO merch drops.
 *  - Strong unsigned FA prodigy (76–85+ OVR or big creator reach) IS actively courted by pro agents, sponsors, podcasts & merch!
 *  - Full 8-brand Sponsor catalog (Clean & Shady), active contract viewer, Switch/Terminate, Club Category Conflict & 3-option Apology Video.
 *  - Invitation-based Scene Podcasts (Chalked Cast / First Touch / Rizzo Show) with reach-scaled fame & real Y clips.
 *  - Multi-thesis TwitLonger Builder targeting real clubs/teammates/rivals with delayed Counter-TwitLonger.
 *  - Limited Merch & Controller Studio with configurable Batch Size (100/250/600) & Pricing Tier (Budget/Standard/Luxury).
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 2,
    defaults: () => ({
      agentId: "none",
      agentHired: false,
      agentSwitchedSeason: null,
      packageDeal: null,
      rumors: [],
      sponsors: [],
      pendingSponsorConflict: null,
      podcast: null, // { showId, showName, host, accent, qIndex, answers: [], done, invitedDate, reason }
      podcastInvite: null, // { showId, showName, host, accent, date, reason }
      lastPodcastDoneDate: null,
      twitlongers: [],
      merchHistory: [],
    }),
  });

  /** only a creator (plugin "creator-path"): no club is said to want them */
  const creatorOnly = (/** @type {any} */ s) => ctx.services.has("creator-path") && ctx.services.get("creator-path").only?.(s) === true;
  const sync = () => {
    try { return ctx.services.get("career-sync"); } catch { return null; }
  };
  const tr = (/** @type {any} */ e, /** @type {any} */ v) => (sync() ? sync().tr(e, v) : typeof e === "string" ? e : (e?.en || ""));
  const addDays = (/** @type {string} */ d, /** @type {number} */ n) => (sync() ? sync().model.addDays(d, n) : d);
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => {
    try { return ctx.settings.get(k, s); } catch { return undefined; }
  };
  const daysBetween = (/** @type {string} */ a, /** @type {string} */ b) => (sync() ? sync().model.daysBetween(a, b) : 999);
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
  const cleanHandle = (/** @type {string} */ s) => String(s || "pro").toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "") || "pro";
  const pickFresh = (/** @type {any} */ d, /** @type {string} */ key, /** @type {any[]} */ pool) => {
    if (!d.usedPosts || typeof d.usedPosts !== "object") d.usedPosts = {};
    const lastIdx = Number(d.usedPosts[key] ?? -1);
    const nextIdx = (lastIdx + 1) % pool.length;
    d.usedPosts[key] = nextIdx;
    return pool[nextIdx];
  };
  const isoWeekKey = (/** @type {string} */ iso) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ""));
    if (!m) return null;
    return Math.floor(Math.floor(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000) / 7);
  };

  /** Player / Manager standing profile used consistently by EVERY eligibility gate! */
  function profileOf(/** @type {any} */ state) {
    const u = me(state);
    const isMgr = !u && state && state.userTeamId != null && Number(state.userTeamId) >= 0;
    const tid = u ? u.teamId : state?.userTeamId;
    const club = tid != null && Number(tid) >= 0 ? (state?.teams || []).find((/** @type {any} */ t) => t && t.id === Number(tid) && !t.rlcFreeAgent) : null;
    const hasClub = !!club;
    const rtp = state?.rlcCore?.plugins?.["road-to-pro"]?.data;
    const hasStack = !!(rtp && Array.isArray(rtp.stack) && rtp.stack.length >= 2);
    const squad = squadOf(state, false);
    const ovr = u
      ? Number(u.rating) || 50
      : squad.length
        ? Math.round(squad.reduce((a, p) => a + (Number(p.rating) || 75), 0) / squad.length)
        : 78;
    const followers = u
      ? Number(u.followers) || 0
      : squad.reduce((a, p) => a + (Number(p.followers) || 0), 0);
    const titleCount = u
      ? Array.isArray(u.titles)
        ? u.titles.filter((t) => !/contender/i.test(String(t?.k || ""))).length
        : Number(u.titles) || 0
      : 1;
    const formerClubs = state?.rlcCore?.plugins?.["pro-circuit-ops"]?.data?.formerClubs || {};
    const hasFormerClub = Object.keys(formerClubs).length > 0;
    const tags = sync() ? (state?.rlcCore?.plugins?.["career-sync"]?.data?.tags || []) : [];
    const hasHotDrama = tags.some((x) => x && ["package_deal_betrayed", "contract_jail", "scam_sponsor_fallout", "teamhouse_conflict", "secret_tryout_leaked", "allstar_snub_drama"].includes(x.tag));
    const recentWins = u ? Number(u.season?.wins) || 0 : Math.max(0, ...squad.map((p) => Number(p.season?.wins) || 0));
    return {
      u,
      isMgr,
      club,
      hasClub,
      hasStack,
      hasFormerClub,
      ovr,
      followers,
      hasTitle: titleCount >= 1,
      hasHotDrama,
      recentWins,
      actorName: u ? u.name : (club?.name || "Club"),
    };
  }

  function data(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!Array.isArray(d.rumors)) d.rumors = [];
    if (!Array.isArray(d.sponsors)) d.sponsors = [];
    if (!Array.isArray(d.twitlongers)) d.twitlongers = [];
    if (!Array.isArray(d.merchHistory)) d.merchHistory = [];
    // Migrate legacy v1 saves where a 50-OVR rookie auto-got "diplomat" without ever hiring him!
    if (!d.agentId) d.agentId = "none";
    if (!d.agentHired && d.agentId === "diplomat") {
      const p = profileOf(s);
      if (p.u && !M.agentEligibility(M.AGENTS.diplomat, p).ok) d.agentId = "none";
    }
    // Clear legacy in-progress podcast on old saves where a 50-OVR rookie isn't actually invited
    if (d.podcast && !d.podcast.done) {
      const p = profileOf(s);
      const podOk = !p.u || (p.hasClub && p.ovr >= 74) || p.ovr >= 78 || p.followers >= 20000 || p.hasTitle || (p.hasHotDrama && (p.hasClub || p.followers >= 5000));
      if (!podOk) d.podcast = null;
    }
    return d;
  }

  function activeAgentObj(/** @type {any} */ state, /** @type {any} */ d) {
    const id = d?.agentId || "none";
    return M.AGENTS[/** @type {keyof typeof M.AGENTS} */ (id)] || M.NONE_AGENT;
  }

  // ------------------------------------------------------------------ Agent Representation (Hire, Switch, Fire)
  function switchAgent(/** @type {any} */ state, /** @type {"none"|"family_friend"|"diplomat"|"shark"} */ agentId) {
    const p = profileOf(state);
    const d = data(state);
    if (!p.u) return { ok: false, error: "career", message: tr({ en: "Personal agents apply to Player Careers.", ru: "Личные агенты доступны в карьере игрока.", de: "Agenten nur in der Spielerkarriere." }) };
    if (!d) return { ok: false, error: "invalid" };
    if (agentId === "none") return fireAgent(state);

    const ag = M.AGENTS[/** @type {keyof typeof M.AGENTS} */ (agentId)];
    if (!ag) return { ok: false, error: "invalid", message: tr({ en: "Unknown agent.", ru: "Неизвестный агент.", de: "Unbekannter Agent." }) };
    if (d.agentId === agentId && d.agentHired) return { ok: false, error: "same", message: tr({ en: "Already represented by this agent.", ru: "Этот агент уже работает с тобой.", de: "Dieser Agent vertritt dich bereits." }) };

    const elig = M.agentEligibility(ag, p);
    if (!elig.ok) {
      const reqParts = [];
      if (ag.minOvr) reqParts.push(`${ag.minOvr}+ OVR`);
      if (ag.minFollowers) reqParts.push(`${ag.minFollowers.toLocaleString("en-US")}+ ${tr({ en: "fans", ru: "фанатов", de: "Fans" })}`);
      if (ag.allowClub) reqParts.push(tr({ en: "a Pro Club", ru: "про-клуб", de: "Pro-Club" }));
      if (ag.allowStack) reqParts.push(tr({ en: "RtP Stack", ru: "стак RtP", de: "RtP-Stack" }));
      if (ag.allowTitle) reqParts.push(tr({ en: "an RLCS Title", ru: "титул RLCS", de: "RLCS-Titel" }));
      return {
        ok: false,
        error: "not-eligible",
        message: tr({
          en: `${ag.name} won't represent an unproven player yet — needs ${reqParts.join(" or ")}.`,
          ru: `${ag.name} пока не берёт неизвестных игроков — нужно: ${reqParts.join(" или ")}.`,
          de: `${ag.name} vertritt dich noch nicht – benötigt ${reqParts.join(" oder ")}.`,
        }),
      };
    }

    const hadAgent = d.agentId && d.agentId !== "none" && d.agentHired;
    if (hadAgent && d.agentSwitchedSeason === state.season) {
      return { ok: false, error: "once-per-season", message: tr({ en: "You can only switch agents once per season.", ru: "Менять агента можно только раз за сезон.", de: "Agentenwechsel nur einmal pro Saison." }) };
    }
    // First-time signing with Family Friend is free; buying out an existing agency or hiring Diplomat/Shark costs retainer!
    const rawCost = !hadAgent && ag.id === "family_friend" ? 0 : ag.switchCost;
    const fee = Math.round(rawCost * scaleOf(state));
    if (fee > 0 && !ctx.career.money(-fee, `Agent retainer & switch (${ag.name})`, state)) {
      return { ok: false, error: "money", message: tr({ en: `Need $${fee.toLocaleString("en-US")} to sign with ${ag.name}.`, ru: `Нужно $${fee.toLocaleString("en-US")} для подписания ${ag.name}.`, de: `Benötigt $${fee.toLocaleString("en-US")} für ${ag.name}.` }) };
    }
    d.agentId = agentId;
    d.agentHired = true;
    if (hadAgent) d.agentSwitchedSeason = state.season;

    // Real Y social announcement (clean handle, no double @@)!
    ctx.career.post({
      name: ag.agency,
      handle: cleanHandle(ag.agency),
      text: tr(
        p.hasClub
          ? { en: `Proud to welcome ${p.u.name} (${p.club.name}) to ${ag.agency}! Big moves ahead. ✍️`, ru: `Рады приветствовать ${p.u.name} (${p.club.name}) в агентстве ${ag.agency}! Впереди большие сделки. ✍️`, de: `Willkommen ${p.u.name} bei ${ag.agency}! ✍️` }
          : { en: `${ag.agency} officially signs top free-agent talent ${p.u.name} (${p.ovr} OVR). Clubs, our DMs are open. ✍️🔥`, ru: `${ag.agency} подписывает сильного свободного агента ${p.u.name} (${p.ovr} OVR). Клубы, личка открыта! ✍️🔥`, de: `${ag.agency} verpflichtet Free Agent ${p.u.name} (${p.ovr} OVR)! ✍️` }
      ),
    }, state);
    return { ok: true, agent: ag, fee };
  }

  function fireAgent(/** @type {any} */ state) {
    const p = profileOf(state);
    const d = data(state);
    if (!p.u || !d || !d.agentHired || d.agentId === "none") {
      return { ok: false, error: "no-agent", message: tr({ en: "You are already self-represented.", ru: "Ты уже без агента.", de: "Du bist bereits ohne Agent." }) };
    }
    const old = activeAgentObj(state, d);
    d.agentId = "none";
    d.agentHired = false;
    ctx.career.post({
      name: p.u.name,
      handle: cleanHandle(p.u.name),
      mine: true,
      text: tr({
        en: `Officially parting ways with ${old.name} (${old.agency}). Representing myself moving forward.`,
        ru: `Официально прекращаю работу с агентом ${old.name} (${old.agency}). Дальше веду дела сам.`,
        de: `Trenne mich von ${old.name} (${old.agency}). Ab jetzt selbstvertreten.`,
      }),
    }, state);
    return { ok: true, fired: old.name };
  }

  // ------------------------------------------------------------------ Package Deal Pact & Betrayal
  function formPackageDeal(/** @type {any} */ state, /** @type {any} */ partnerId, /** @type {boolean} */ isCoop = false) {
    const u = me(state);
    const d = data(state);
    if (!u || !d) return { ok: false, error: "career", message: tr({ en: "Player career required.", ru: "Доступно в карьере игрока.", de: "Spielerkarriere erforderlich." }) };
    const partner = (state.players || []).find((/** @type {any} */ p) => p && String(p.id) === String(partnerId));
    if (!partner || partner.id === u.id) return { ok: false, error: "no-partner", message: tr({ en: "Pick a valid teammate or friend.", ru: "Выбери тиммейта или друга.", de: "Wähle einen Mitspieler." }) };
    const chem = ((Number(ctx.career.score(partner.id, u.id)) || 0) + (Number(ctx.career.score(u.id, partner.id)) || 0)) / 2;
    if (!isCoop && chem < 20) {
      return { ok: false, error: "low-chem", message: tr({ en: "Need strong chemistry (60%+ synced) or a Co-op friend to form a Package Deal.", ru: "Нужна высокая химия (60%+) или кооп-друг для заключения Пакетной сделки.", de: "Hohe Chemie (60%+) oder Co-op-Freund erforderlich." }) };
    }
    d.packageDeal = { partnerId: partner.id, partnerName: partner.name, isCoop: !!isCoop, since: state.currentDate, active: true };
    if (sync()) sync().addTag(state, { tag: "package_deal_pact", targetId: partner.id, days: 120 });
    return { ok: true, pact: d.packageDeal };
  }

  function breakPackageDealSolo(/** @type {any} */ state) {
    const u = me(state);
    const d = data(state);
    if (!u || !d || !d.packageDeal || !d.packageDeal.active) return { ok: false, error: "none", message: tr({ en: "No active Package Deal to break.", ru: "Нет активной Пакетной сделки.", de: "Kein aktiver Pakt." }) };
    const { partnerId, partnerName } = d.packageDeal;
    d.packageDeal.active = false;
    d.packageDeal.betrayed = true;
    const s = sync();
    const curPartner = Number(ctx.career.score(partnerId, u.id)) || 0;
    const dropToNemesis = Math.min(-95, -82 - curPartner);
    if (s) {
      s.removeTag(state, "package_deal_pact", partnerId);
      s.setRelationBoth(state, partnerId, u.id, dropToNemesis, "package-deal-betrayed", { tag: "package_deal_betrayed", targetId: partnerId, days: 60 });
      const partnerObj = (state.players || []).find((/** @type {any} */ p) => p && p.id === partnerId);
      if (partnerObj) {
        const tone = s.resolveTone(state, partnerObj, "boostcord");
        if (tone.overrideLine) s.pushDirectMessage(state, partnerObj, tone.overrideLine, { tag: "package_deal_betrayed" });
      }
    } else {
      ctx.career.relate(partnerId, u.id, dropToNemesis, "package-deal-betrayed");
      ctx.career.relate(u.id, partnerId, dropToNemesis, "package-deal-betrayed");
    }
    ctx.career.post({
      name: partnerName,
      handle: cleanHandle(partnerName),
      text: tr({
        en: `We shook hands on a package deal and ${u.name} signed solo behind my back. Remember this when we meet in playoffs. 🐍`,
        ru: `Мы ударили по рукам на пакетную сделку, а ${u.name} подписался в соло за моей спиной. Запомни это до плей-офф. 🐍`,
        de: `Wir hatten einen Duo-Pakt und ${u.name} unterschrieb allein. Wir sehen uns in den Playoffs. 🐍`,
      }),
    }, state);
    return { ok: true, betrayedPartner: partnerName };
  }

  // ------------------------------------------------------------------ ShiftPulseRL Insiders
  function publishInsiderRumor(/** @type {any} */ state, /** @type {{ tier?: "Tier 1"|"Tier 2"|"Rumor", text: string, aboutUser?: boolean, targetClubId?: any, selfPlanted?: boolean }} */ q) {
    const d = data(state);
    if (!d) return null;
    d.rumorSeq = (Number(d.rumorSeq) || 0) + 1;
    const item = {
      id: `rum:${state.currentDate}:${d.rumorSeq}`,
      tier: q.tier || "Tier 1",
      text: q.text,
      aboutUser: !!q.aboutUser,
      selfPlanted: !!q.selfPlanted,
      targetClubId: q.targetClubId ?? null,
      deniedDate: null,
      date: state.currentDate,
    };
    d.rumors.unshift(item);
    if (d.rumors.length > 30) d.rumors.length = 30;
    ctx.career.post({ name: "ShiftPulseRL", handle: "ShiftPulseRL", kind: "rumor", text: `[${item.tier}] ${item.text}` }, state);
    return item;
  }

  /**
   * Rumors about the player that still wait for an answer. Denied or left without a comment they are done, and after two
   * weeks nobody asks any more: the number on the page's button counts these, so it always goes away again.
   */
  function openRumors(/** @type {any} */ state, /** @type {any} */ d) {
    const today = state.currentDate || "2026-01-01";
    return (d?.rumors || []).filter((/** @type {any} */ r) => r && r.aboutUser && !r.selfPlanted && !r.deniedDate && !r.silentDate && r.date && daysBetween(r.date, today) < 14);
  }

  /** the invite to a podcast, as long as the hosts would still take the player */
  function openInvite(/** @type {any} */ state, /** @type {any} */ d) {
    return d?.podcastInvite && podcastEligibility(state).ok ? d.podcastInvite : null;
  }

  function reactToRumor(/** @type {any} */ state, /** @type {string} */ rumorId, /** @type {"silent"|"deny"|"managed_leak"} */ action) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    const today = state.currentDate || "2026-01-01";
    if (action === "managed_leak") {
      if (!p.u) return { ok: false, error: "player-only", message: tr({ en: "Managed salary leaks apply to Player Careers.", ru: "Управляемые сливы доступны в карьере игрока.", de: "Nur in der Spielerkarriere." }) };
      const ag = activeAgentObj(state, d);
      // Both pro-club players AND strong unsigned FA prodigies (76+ OVR / 20K+ fans) with an agent can plant leaks!
      const isStrongFa = !p.hasClub && (p.ovr >= 76 || p.followers >= 20000);
      if (!p.hasClub && !isStrongFa) {
        return { ok: false, error: "no-clout", message: tr({ en: "ShiftPulseRL won't print leaks about an unproven rookie — reach 76+ OVR, 20K fans, or sign with a Pro Club.", ru: "ShiftPulseRL не публикует сливы про неизвестного новичка — нужен про-клуб, 76+ OVR или 20K фанатов.", de: "ShiftPulseRL ignoriert unbekannte Rookies – 76+ OVR oder Pro-Club nötig." }) };
      }
      if (ag.id === "none" && p.ovr < 82) {
        return { ok: false, error: "no-agent", message: tr({ en: "Hire an agent first so they can plant leaks to ShiftPulseRL.", ru: "Сначала найми агента — именно он сливает инсайды в ShiftPulseRL.", de: "Stelle zuerst einen Agenten ein." }) };
      }
      if (d.lastManagedLeakDate && daysBetween(d.lastManagedLeakDate, today) < 21) {
        const wait = 21 - daysBetween(d.lastManagedLeakDate, today);
        return { ok: false, error: "cooldown", wait, message: tr({ en: `Next managed leak available in ${wait} days.`, ru: `Следующий управляемый слив через ${wait} дн.`, de: `Nächster Leak in ${wait} Tagen.` }) };
      }
      d.lastManagedLeakDate = today;
      const rivalClub = (state.teams || []).find((/** @type {any} */ t) => t && t.id !== p.u.teamId && !t.national && !t.rlcFreeAgent);
      if (p.hasClub) {
        const raise = Math.round((Number(p.u.wage) || 2000) * (ag.id === "shark" ? 0.22 : 0.1));
        p.u.wage = (Number(p.u.wage) || 2000) + raise;
        publishInsiderRumor(state, {
          tier: "Tier 2",
          aboutUser: true,
          selfPlanted: true,
          targetClubId: rivalClub ? rivalClub.id : null,
          text: tr({
            en: `Sources: ${rivalClub ? rivalClub.name + " and other top orgs" : "Multiple top orgs"} preparing massive bids for ${p.u.name} unless current club raises salary immediately.`,
            ru: `Источники: ${rivalClub ? rivalClub.name + " и другие топ-орги" : "сразу несколько топ-орг"} готовят жирные офферы по ${p.u.name}, если клуб срочно не поднимет ЗП.`,
            de: `Quellen: Mehrere Top-Orgs bieten für ${p.u.name}, falls sein Club das Gehalt nicht erhöht.`,
          }),
        });
        ctx.career.relate(`club:${p.u.teamId}`, p.u.id, -6, "managed-leak-pressure");
        return { ok: true, action, wageRaise: raise };
      }
      // Strong unsigned FA prodigy leak -> sparks bidding hype + follower surge!
      const hypeFans = Math.round(900 + Math.sqrt(Math.max(0, p.followers)) * 8);
      p.u.followers = p.followers + hypeFans;
      publishInsiderRumor(state, {
        tier: "Tier 2",
        aboutUser: true,
        selfPlanted: true,
        targetClubId: rivalClub ? rivalClub.id : null,
        text: tr({
          en: `Sources: Bidding war heating up for unsigned prodigy ${p.u.name} (${p.ovr} OVR) — ${rivalClub ? rivalClub.name : "top RLCS orgs"} pushing hard for tryouts.`,
          ru: `Источники: за сильным свободным агентом ${p.u.name} (${p.ovr} OVR) выстроилась очередь — ${rivalClub ? rivalClub.name : "топ-орги RLCS"} зовут на трайаут!`,
          de: `Quellen: Bieterkampf um Free Agent ${p.u.name} (${p.ovr} OVR)!`,
        }),
      });
      return { ok: true, action, hypeFans };
    }
    const r = d.rumors.find((x) => x.id === rumorId);
    if (!r) return { ok: false, error: "not-found", message: tr({ en: "Rumor not found.", ru: "Инсайд не найден.", de: "Gerücht nicht gefunden." }) };
    if (action === "silent") r.silentDate = today;
    if (action === "deny") {
      r.deniedDate = today;
      const denyLines = [
        { en: "100% fake news. Stop believing every transfer rumor.", ru: "100% фейк-ньюз. Хватит верить каждому сливу.", de: "100 % Fake News. Glaubt nicht jedes Gerücht." },
        { en: "Don't know who fed ShiftPulse that story, completely made up lol.", ru: "Не знаю, кто вбросил эту чушь, но это полная выдумка.", de: "Keine Ahnung, woher das kommt – komplett erfunden." },
        { en: "Zero truth to these reports. Focused on the grind, nothing else.", ru: "В этих слухах ноль правды. Сфокусирован только на игре.", de: "Null Wahrheit an diesen Berichten." },
      ];
      ctx.career.post({
        name: p.actorName,
        handle: cleanHandle(p.actorName),
        mine: !!p.u,
        text: tr(pickFresh(d, "deny", denyLines)),
      }, state);
    }
    return { ok: true, action };
  }

  // ------------------------------------------------------------------ Personal Sponsors (8 Real Brands, Strict Gates, Switch/Terminate, Conflict & Apology!)
  function resolveBrand(/** @type {any} */ q) {
    if (q.brandId) {
      const found = M.SPONSOR_BRANDS.find((b) => b.id === q.brandId);
      if (found) return found;
    }
    if (q.brand) {
      const byName = M.SPONSOR_BRANDS.find((b) => b.brand.toLowerCase() === String(q.brand).toLowerCase());
      if (byName) return byName;
    }
    if (q.category) {
      return M.SPONSOR_BRANDS.find((b) => b.category === q.category) || null;
    }
    return null;
  }

  function signPersonalSponsor(/** @type {any} */ state, /** @type {{ brandId?: string, brand?: string, category?: string, conflictResolution?: "refuse"|"share_cut"|"clash", replaceExisting?: boolean, durationDays?: number, deliverableLoad?: string, askPct?: number, acceptCounter?: boolean }} */ q = {}) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career" };

    if (q.conflictResolution === "refuse") {
      d.pendingSponsorConflict = null;
      return { ok: true, refused: true };
    }

    const brandDef = resolveBrand(q);
    if (!brandDef) return { ok: false, error: "invalid", message: tr({ en: "Unknown sponsor brand.", ru: "Неизвестный бренд спонсора.", de: "Unbekannter Sponsor." }) };

    // Strict progression gate: unknown 50-OVR 0-fan rookie CANNOT sign ANY sponsor!
    const elig = M.sponsorEligibility(brandDef, p);
    if (p.u && !elig.ok) {
      return {
        ok: false,
        error: "not-eligible",
        message: tr({
          en: `${brandDef.brand} rejected your pitch — requires ${brandDef.minFollowers.toLocaleString("en-US")}+ fans or ${brandDef.minOvr}+ OVR${brandDef.allowClub ? " (or a Pro Club)" : ""}.`,
          ru: `${brandDef.brand} не заинтересованы — нужно ${brandDef.minFollowers.toLocaleString("en-US")}+ фанатов или ${brandDef.minOvr}+ OVR${brandDef.allowClub ? " (или контракт с клубом)" : ""}.`,
          de: `${brandDef.brand} hat abgelehnt – benötigt ${brandDef.minFollowers.toLocaleString("en-US")}+ Fans oder ${brandDef.minOvr}+ OVR.`,
        }),
      };
    }

    const today = state.currentDate || "2026-01-01";
    if (!d.brandCooldowns || typeof d.brandCooldowns !== "object") d.brandCooldowns = {};
    const cdUntil = d.brandCooldowns[brandDef.id];
    if (cdUntil && cdUntil > today) {
      const wait = Math.max(1, daysBetween(today, cdUntil));
      return {
        ok: false,
        error: "walked-cooldown",
        wait,
        message: tr({
          en: `${brandDef.brand} walked away from your last negotiation — try again in ${wait} day(s).`,
          ru: `${brandDef.brand} вышли из прошлых переговоров — можно вернуться через ${wait} дн.`,
          de: `${brandDef.brand} hat die letzte Verhandlung abgebrochen – warte ${wait} Tag(e).`,
        }),
      };
    }

    // Already signed to this exact brand?
    if (d.sponsors.some((x) => x && x.active && (x.brandId === brandDef.id || x.brand === brandDef.brand))) {
      return { ok: false, error: "duplicate", message: tr({ en: `You already have an active deal with ${brandDef.brand}.`, ru: `У тебя уже действует контракт с ${brandDef.brand}.`, de: `Du hast bereits einen Vertrag mit ${brandDef.brand}.` }) };
    }

    // Another active sponsor in the same category? Allow clean switch if replaceExisting, else report conflict
    const existingSameCat = d.sponsors.find((x) => x && x.active && x.category === brandDef.category);
    if (existingSameCat && !q.replaceExisting) {
      return {
        ok: false,
        error: "duplicate",
        message: tr({
          en: `You already have ${existingSameCat.brand} in this category — terminate or switch to sign ${brandDef.brand}.`,
          ru: `В этой категории уже подписан ${existingSameCat.brand} — расторгни контракт или нажми «Сменить спонсора».`,
          de: `In dieser Kategorie läuft bereits ${existingSameCat.brand} – zuerst kündigen oder wechseln.`,
        }),
      };
    }

    // Club energy-drink category conflict
    const clubCategory = p.hasClub ? "energy" : null;
    if (clubCategory && brandDef.category === clubCategory && !q.conflictResolution) {
      d.pendingSponsorConflict = { brandId: brandDef.id, brand: brandDef.brand, category: brandDef.category };
      return {
        ok: false,
        error: "club-conflict",
        message: tr({
          en: `Category conflict! ${p.club.name} already has an energy drink sponsor — choose Share Cut (72%), Clash (-14 club rep), or Refuse.`,
          ru: `Конфликт категорий! У ${p.club.name} уже есть энергетик-спонсор — выбери «Поделиться долей» (72%), «Конфликт» (-14 отн.) или «Отказ».`,
          de: `Kategorie-Konflikt mit dem Club-Sponsor von ${p.club.name}!`,
        }),
      };
    }

    const ag = activeAgentObj(state, d);
    const durationDays = [45, 90, 150].includes(Number(q.durationDays)) ? Number(q.durationDays) : (brandDef.durationDays || 90);
    const deliverableLoad = ["light", "standard", "heavy"].includes(String(q.deliverableLoad)) ? String(q.deliverableLoad) : "standard";
    let negotiatedMult = 1.0;

    // Interactive Contract Negotiation Desk when player asks for +15% or +30%!
    if (q.acceptCounter && d.pendingNegotiation && d.pendingNegotiation.brandId === brandDef.id) {
      negotiatedMult = Number(d.pendingNegotiation.finalMult) || 1.0;
      d.pendingNegotiation = null;
    } else if (Number(q.askPct) > 0) {
      const randN = ctx.career.rand(`sp-neg:${today}:${brandDef.id}:${q.askPct}:${d.sponsors.length}`);
      const evalRes = M.evaluateSponsorNegotiation({ brand: brandDef, profile: p, agent: p.u ? ag : null, askPct: Number(q.askPct), roll: randN() });
      if (evalRes.outcome === "walked") {
        d.brandCooldowns[brandDef.id] = addDays(today, 7);
        d.pendingNegotiation = null;
        return {
          ok: false,
          error: "walked",
          outcome: "walked",
          message: tr({
            en: `${brandDef.brand} rejected your +${Math.round(Number(q.askPct) * 100)}% demand and walked away from the table (7d cooldown).`,
            ru: `${brandDef.brand} сочли запрос +${Math.round(Number(q.askPct) * 100)}% слишком наглым и вышли из переговоров (КД 7 дн.).`,
            de: `${brandDef.brand} lehnte deine Forderung ab und brach die Verhandlung ab (7T).`,
          }),
        };
      }
      if (evalRes.outcome === "counter") {
        const counterEst = M.estimateSponsorPay(brandDef, { followers: p.followers, ovr: p.ovr, hasClub: p.hasClub, agentMult: p.u ? ag.salaryMult : 1, scale: scaleOf(state), deliverableLoad, durationDays, negotiatedMult: evalRes.finalMult });
        d.pendingNegotiation = { brandId: brandDef.id, brand: brandDef.brand, finalMult: evalRes.finalMult, durationDays, deliverableLoad, estWeekly: counterEst.weekly, estMonthly: counterEst.monthly, signingBonus: Math.round(counterEst.monthly * 0.2), replaceExisting: !!q.replaceExisting };
        return {
          ok: true,
          outcome: "counter",
          negotiation: d.pendingNegotiation,
          message: tr({
            en: `${brandDef.brand} countered at +${Math.round((evalRes.finalMult - 1) * 100)}% ($${counterEst.weekly.toLocaleString("en-US")}/wk)! Accept or walk away.`,
            ru: `${brandDef.brand} сделали встречный оффер +${Math.round((evalRes.finalMult - 1) * 100)}% ($${counterEst.weekly.toLocaleString("en-US")}/нед)! Принять или отказаться.`,
            de: `${brandDef.brand} macht ein Gegenangebot: $${counterEst.weekly.toLocaleString("en-US")}/W!`,
          }),
        };
      }
      negotiatedMult = evalRes.finalMult;
    }

    // Drop previous sponsor in same category if switching
    if (existingSameCat && q.replaceExisting) {
      existingSameCat.active = false;
      existingSameCat.endedDate = today;
      existingSameCat.endReason = "switched";
    }

    const est = M.estimateSponsorPay(brandDef, { followers: p.followers, ovr: p.ovr, hasClub: p.hasClub, agentMult: p.u ? ag.salaryMult : 1, scale: scaleOf(state), deliverableLoad, durationDays, negotiatedMult });
    const finalMonthly = q.conflictResolution === "share_cut" ? Math.round(est.monthly * 0.72) : est.monthly;
    const finalWeekly = Math.max(20, Math.round(finalMonthly / 4));
    const signingBonus = Math.round(finalMonthly * 0.2);
    if (q.conflictResolution === "clash" && p.hasClub && p.u) {
      ctx.career.relate(`club:${p.u.teamId}`, p.u.id, -14, "sponsor-category-clash");
    }
    if (brandDef.shady && p.hasClub && p.u) {
      ctx.career.relate(`club:${p.u.teamId}`, p.u.id, -4, "shady-sponsor-optics");
    }

    d.sponsorSeq = (Number(d.sponsorSeq) || 0) + 1;
    const sp = {
      id: `sp:${today}:${d.sponsorSeq}`,
      brandId: brandDef.id,
      brand: q.brand || brandDef.brand,
      monogram: brandDef.monogram,
      accent: brandDef.accent,
      category: brandDef.category,
      monthlyPay: finalMonthly,
      weeklyPay: finalWeekly,
      signingBonus,
      deliverableLoad,
      negotiatedMult,
      warnings: 0,
      shady: !!brandDef.shady,
      scamRisk: Number(brandDef.scamRisk) || 0,
      scamTriggered: false,
      apologyDone: false,
      active: true,
      signedDate: today,
      endDate: addDays(today, durationDays),
    };
    d.sponsors.unshift(sp);
    if (d.sponsors.length > 30) d.sponsors.length = 30;
    d.pendingSponsorConflict = null;
    d.pendingNegotiation = null;
    ctx.career.money(signingBonus, `Sponsor signing bonus: ${sp.brand}`, state);

    // Real Y announcement with natural variations (no double @@)!
    const cleanSpLines = [
      { en: `Stoked to team up with ${sp.brand} as an official partner! Clean gear, clean grind. 🤝`, ru: `Рад объявить о партнёрстве с ${sp.brand}! Только вперёд 🤝`, de: `Stolz, neuer Partner von ${sp.brand} zu sein! 🤝` },
      { en: `New chapter: officially powered by ${sp.brand} this season. Appreciate the trust!`, ru: `Новый этап: официально работаем с ${sp.brand} в этом сезоне. Спасибо за доверие!`, de: `Neues Kapitel: offiziell unterstützt von ${sp.brand}!` },
      { en: `Big news — joining the ${sp.brand} roster! Been using their stuff for months already.`, ru: `Отличные новости — присоединяюсь к семье ${sp.brand}! Давно хотел этот коллаб.`, de: `Grosse News – ich bin jetzt Teil von ${sp.brand}!` },
      { en: `Officially partnering with ${sp.brand}. Time to put their name on a main-stage broadcast.`, ru: `Официально партнёры с ${sp.brand}. Пора засветить логотип на большой сцене.`, de: `Offiziell Partner von ${sp.brand}. Auf eine starke Saison!` },
    ];
    const shadySpLines = [
      { en: `Partnering up with ${sp.brand}! Use my code in bio for signup bonuses 🚀 #ad`, ru: `Начинаю работу с ${sp.brand}! Промокод в описании даёт бонус 🚀 #реклама`, de: `Partnerschaft mit ${sp.brand}! Code in der Bio 🚀 #ad` },
      { en: `Secured the bag with ${sp.brand} 💰 Check the pinned link if you want to try it out #ad`, ru: `Подписали крупный контракт с ${sp.brand} 💰 Ссылка в закрепе #реклама`, de: `Neuer Deal mit ${sp.brand} 💰 Link in der Bio #ad` },
      { en: `New sponsor alert: ${sp.brand}! Drop by their site with my code for a welcome pack #ad`, ru: `Новый спонсор — ${sp.brand}! Залетай по моему коду за бонусом #реклама`, de: `Neuer Sponsor: ${sp.brand}! Code in der Bio #ad` },
    ];
    ctx.career.post({
      name: p.actorName,
      handle: cleanHandle(p.actorName),
      mine: !!p.u,
      text: tr(pickFresh(d, sp.shady ? "sp_shady" : "sp_clean", sp.shady ? shadySpLines : cleanSpLines)),
    }, state);

    // Organic Y community skepticism & Discord teammate DM when signing a shady deal!
    if (sp.shady && p.u) {
      const postId = state?.social?.posts?.[0]?.id;
      if (postId != null) {
        ctx.career.post({
          kind: "fan",
          authorId: -1,
          viewer: true,
          name: "RL Community",
          handle: "rlcommunity",
          replyTo: postId,
          text: tr({
            en: `Man I love your gameplay but ${sp.brand} screams rug-pull... please be careful with your fans 😬`,
            ru: `Бро, уважаю твою игру, но ${sp.brand} выглядит максимально мутно... аккуратнее с фанатами 😬`,
            de: `Mag dein Spiel, aber ${sp.brand} wirkt extrem fragwürdig... sei vorsichtig 😬`,
          }),
        }, state);
      }
      const mate = squadOf(state, true)[0];
      if (mate && sync()) {
        sync().pushDirectMessage(state, mate, {
          en: `Yo saw you just signed ${sp.brand} — the bag is huge ngl, just don't get caught in a scandal before playoffs 😅`,
          ru: `Видел, ты подписал ${sp.brand} — чек реально жирный, главное не влететь в скандал перед плей-офф 😅`,
          de: `Hab gesehen dass du bei ${sp.brand} unterschrieben hast – krasses Geld, aber pass auf Skandale auf 😅`,
        });
      }
    }

    return { ok: true, outcome: "accepted", sponsor: sp, signingBonus, switchedFrom: existingSameCat?.brand || null };
  }

  function completeSponsorDeliverable(/** @type {any} */ state, /** @type {"full_shoot"|"quick_post"|"skip"} */ mode) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d || !d.pendingDeliverable) return { ok: false, error: "none" };
    const del = d.pendingDeliverable;
    const sp = d.sponsors.find((x) => x && x.active && x.id === del.sponsorId);
    d.pendingDeliverable = null;
    if (!sp) return { ok: false, error: "expired" };
    const bonus = Math.round((Number(sp.weeklyPay) || 500) * (mode === "full_shoot" ? 0.65 : mode === "quick_post" ? 0.2 : 0));
    if (mode === "full_shoot") {
      if (p.u) ctx.career.nudge(p.u, { fatigue: 4, mind: -1 }, "sponsor-promo-shoot");
      ctx.career.money(bonus, `Sponsor campaign bonus: ${sp.brand}`, state);
      if (p.u) p.u.followers = p.followers + Math.round(120 + Math.sqrt(Math.max(0, p.followers)) * 2.5);
      ctx.career.post({
        name: p.actorName,
        handle: cleanHandle(p.actorName),
        mine: !!p.u,
        text: tr({
          en: `Behind the scenes shooting our new ${sp.brand} campaign! Dropping this week 🎥🔥 #ad`,
          ru: `Закулисье съёмок новой кампании для ${sp.brand}! Скоро релиз 🎥🔥 #реклама`,
          de: `Hinter den Kulissen unseres neuen ${sp.brand}-Shoots! 🎥🔥 #ad`,
        }),
      }, state);
      return { ok: true, mode, bonus };
    }
    if (mode === "quick_post") {
      ctx.career.money(bonus, `Sponsor social post: ${sp.brand}`, state);
      return { ok: true, mode, bonus };
    }
    // Skip deliverable to stay locked in for scrims -> +2 mind, but 1 contract warning (2 warnings = terminated!)
    if (p.u) ctx.career.nudge(p.u, { mind: 2 }, "skipped-sponsor-shoot");
    sp.warnings = (Number(sp.warnings) || 0) + 1;
    if (sp.warnings >= 2) {
      sp.active = false;
      sp.endedDate = state.currentDate;
      sp.endReason = "breach";
      ctx.career.mail({
        title: tr({ en: `${sp.brand} Terminated Contract (Missed Deliverables)`, ru: `${sp.brand} разорвали контракт (срыв обязательств)`, de: `${sp.brand} hat Vertrag gekündigt` }),
        body: tr({ en: `You skipped two consecutive campaign deliverables. ${sp.brand} has ended the partnership.`, ru: `Ты пропустил две рекламные активности подряд. ${sp.brand} прекратил сотрудничество.`, de: `Nach zwei verpassten Kampagnen beendet ${sp.brand} den Vertrag.` }),
      }, state);
      return { ok: true, mode, terminated: true };
    }
    return { ok: true, mode, warning: sp.warnings };
  }

  function terminateSponsor(/** @type {any} */ state, /** @type {string} */ sponsorId) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career" };
    const sp = d.sponsors.find((x) => x && x.active && (x.id === sponsorId || x.brandId === sponsorId));
    if (!sp) return { ok: false, error: "not-found", message: tr({ en: "No active sponsor found to terminate.", ru: "Активный спонсор не найден.", de: "Kein aktiver Sponsor gefunden." }) };
    sp.active = false;
    sp.endedDate = state.currentDate;
    sp.endReason = "terminated";
    ctx.career.post({
      name: p.actorName,
      handle: cleanHandle(p.actorName),
      mine: !!p.u,
      text: tr(
        sp.shady
          ? { en: `Effective immediately, I am terminating my partnership with ${sp.brand}. Putting the community first.`, ru: `С сегодняшнего дня я разрываю контракт с ${sp.brand}. Репутация и фанаты важнее.`, de: `Ich beende die Partnerschaft mit ${sp.brand} mit sofortiger Wirkung.` }
          : { en: `Wrapping up my sponsorship run with ${sp.brand} — thanks for the support! Open to new brand deals.`, ru: `Завершаю сотрудничество с ${sp.brand} — спасибо за поддержку! Открыт к новым брендам.`, de: `Beende meine Partnerschaft mit ${sp.brand} – danke für den Support!` }
      ),
    }, state);
    return { ok: true, terminated: sp.brand };
  }

  function triggerScamScandal(/** @type {any} */ state, /** @type {string} */ sponsorId) {
    const p = profileOf(state);
    const d = data(state);
    const sp = d?.sponsors.find((x) => x.id === sponsorId || (x.shady && !x.scamTriggered));
    if ((!p.u && !p.isMgr) || !sp) return null;
    sp.scamTriggered = true;
    sp.active = false;
    if (sync()) sync().addTag(state, { tag: "scam_sponsor_fallout", scope: "global", days: 18, meta: { brand: sp.brand } });
    if (p.u) ctx.career.nudge(p.u, { mind: -10 }, "scam-sponsor-rugpull");
    ctx.career.post({
      name: "Esports Watchdog",
      handle: "EsportsWatch",
      text: tr({
        en: `SCANDAL: ${sp.brand}, promoted by ${p.actorName}, just rug-pulled thousands of fans! Community demands an apology video.`,
        ru: `СКАНДАЛ: проект ${sp.brand}, который рекламировал ${p.actorName}, соскамился! Комьюнити требует извинительное видео.`,
        de: `SKANDAL: ${sp.brand} (beworben von ${p.actorName}) ist ein Scam! Fans fordern ein Statement.`,
      }),
    }, state);
    return sp;
  }

  function publishApologyVideo(/** @type {any} */ state, /** @type {string} */ sponsorId, /** @type {"sincere_refund"|"corporate_dry"|"ignore"} */ tone) {
    const p = profileOf(state);
    const d = data(state);
    const sp = d?.sponsors.find((x) => x.id === sponsorId || (x.scamTriggered && !x.apologyDone));
    if ((!p.u && !p.isMgr) || !sp) return { ok: false, error: "none", message: tr({ en: "No active sponsor scandal.", ru: "Нет активного спонсорского скандала.", de: "Kein aktiver Skandal." }) };
    if (tone === "sincere_refund") {
      const refund = Math.round(sp.monthlyPay * 0.6);
      if (!ctx.career.money(-refund, `Fan restitution refund (${sp.brand})`, state)) {
        return { ok: false, error: "money", message: tr({ en: `Need $${refund.toLocaleString("en-US")} to refund fans (or choose Corporate Dry / Ignore).`, ru: `Нужно $${refund.toLocaleString("en-US")} для возврата фанатам.`, de: `Benötigt $${refund.toLocaleString("en-US")} für Rückerstattung.` }) };
      }
      sp.apologyDone = true;
      if (sync()) sync().removeTag(state, "scam_sponsor_fallout");
      if (p.u) ctx.career.nudge(p.u, { mind: 5 }, "sincere-apology");
      ctx.career.post({
        name: p.actorName,
        handle: cleanHandle(p.actorName),
        mine: !!p.u,
        text: tr({
          en: `I messed up taking the ${sp.brand} deal. I'm refunding affected fans out of my own pocket ($${refund.toLocaleString("en-US")}). Won't happen again.`,
          ru: `Я ошибся, взяв рекламу ${sp.brand}. Возмещаю фанатам из своего кармана ($${refund.toLocaleString("en-US")}). Больше такого не повторится.`,
          de: `Mein Fehler mit ${sp.brand}. Ich entschädige betroffene Fans ($${refund.toLocaleString("en-US")}).`,
        }),
      }, state);
      return { ok: true, tone, refund, recovered: true };
    }
    sp.apologyDone = true;
    if (tone === "corporate_dry") {
      if (p.u) p.u.followers = Math.max(0, Math.round(p.followers * 0.92));
      return { ok: true, tone, recovered: false };
    }
    if (p.u) p.u.followers = Math.max(0, Math.round(p.followers * 0.84));
    return { ok: true, tone, recovered: false };
  }

  // ------------------------------------------------------------------ Invitation-Only Scene Podcasts!
  function podcastEligibility(/** @type {any} */ state) {
    const p = profileOf(state);
    if (p.isMgr) return { ok: true, reason: "manager", ovrPct: 1, folPct: 1 };
    const ok =
      (p.hasClub && p.ovr >= 74) ||
      p.ovr >= 78 || // Strong unsigned FA prodigy IS invited!
      p.followers >= 20000 ||
      p.hasTitle ||
      (p.hasHotDrama && (p.hasClub || p.followers >= 5000));
    return {
      ok,
      reason: p.hasHotDrama ? "drama" : p.hasTitle ? "champion" : !p.hasClub && p.ovr >= 78 ? "prodigy" : p.followers >= 20000 ? "creator" : p.hasClub ? "pro" : "locked",
      ovrPct: M.clamp(p.ovr / 78, 0, 1),
      folPct: M.clamp(p.followers / 20000, 0, 1),
    };
  }

  function startPodcast(/** @type {any} */ state, /** @type {string} */ showIdOrName = "chalked") {
    const d = data(state);
    if (!d) return null;
    const show = M.PODCAST_SHOWS.find((s) => s.id === showIdOrName || s.name === showIdOrName) || M.PODCAST_SHOWS[0];
    d.podcast = { showId: show.id, showName: show.name, host: show.host, accent: show.accent, qIndex: 0, answers: [], done: false, date: state.currentDate };
    d.podcastInvite = null;
    return d.podcast;
  }

  function requestPodcastInvite(/** @type {any} */ state, /** @type {string} */ showId = "chalked") {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career" };
    const elig = podcastEligibility(state);
    if (!elig.ok) {
      return {
        ok: false,
        error: "not-eligible",
        message: tr({
          en: "Pro podcasts only invite recognized names — reach 78+ OVR, 20,000+ fans, or sign a Pro Club (74+ OVR).",
          ru: "На про-подкасты зовут только известных игроков — нужно 78+ OVR, 20 000+ фанатов или про-клуб (74+ OVR).",
          de: "Podcasts laden nur bekannte Spieler ein – 78+ OVR, 20.000+ Fans oder Pro-Club nötig.",
        }),
      };
    }
    const today = state.currentDate || "2026-01-01";
    const cdDays = Number(setting("podcastCooldownDays", state)) || 14;
    if (d.lastPodcastDoneDate && daysBetween(d.lastPodcastDoneDate, today) < cdDays) {
      const wait = cdDays - daysBetween(d.lastPodcastDoneDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Hosts already had you on recently — next guest spot in ${wait} days.`, ru: `Ты недавно был в эфире — следующее приглашение через ${wait} дн.`, de: `Nächster Auftritt in ${wait} Tagen.` }) };
    }
    if (d.podcast && !d.podcast.done) return { ok: true, podcast: d.podcast };
    const pod = startPodcast(state, showId);
    return { ok: true, podcast: pod };
  }

  function answerPodcast(/** @type {any} */ state, /** @type {string} */ answerId) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    const elig = podcastEligibility(state);
    if (!elig.ok && (!d.podcast || d.podcast.done)) {
      return {
        ok: false,
        error: "not-eligible",
        message: tr({
          en: "No podcast invite yet — build your OVR (78+), fanbase (20K+), or join a Pro Club to get invited on air.",
          ru: "Тебя пока не звали на подкаст — подними OVR (78+), набери 20K фанатов или попади в про-клуб.",
          de: "Noch keine Podcast-Einladung – steigere OVR (78+), Fans (20K+) oder tritt einem Pro-Club bei.",
        }),
      };
    }
    const today = state.currentDate || "2026-01-01";
    const cdDays = Number(setting("podcastCooldownDays", state)) || 14;
    if (!d.podcast || d.podcast.done) {
      if (d.podcastInvite) {
        startPodcast(state, d.podcastInvite.showId);
      } else {
        if (d.lastPodcastDoneDate && daysBetween(d.lastPodcastDoneDate, today) < cdDays) {
          const wait = cdDays - daysBetween(d.lastPodcastDoneDate, today);
          return { ok: false, error: "cooldown", wait, message: tr({ en: `Next podcast appearance available in ${wait} days.`, ru: `Следующий выпуск подкаста через ${wait} дн.`, de: `Nächster Podcast in ${wait} Tagen.` }) };
        }
        startPodcast(state, "chalked");
      }
    }
    const qDef = M.PODCAST_QUESTIONS[d.podcast.qIndex];
    if (!qDef) return { ok: false, error: "done" };
    const ans = qDef.answers.find((a) => a.id === answerId) || qDef.answers[0];
    const scaledFame = M.scalePodcastFame(ans.fame, p.followers, p.ovr);
    d.podcast.answers.push({ qId: qDef.id, answerId: ans.id, fame: scaledFame });
    d.podcast.qIndex++;
    if (p.u) p.u.followers = p.followers + scaledFame;

    const pool = (state.players || []).filter((/** @type {any} */ x) => x && !x.retired && (!p.u || x.id !== p.u.id));
    if (pool.length && p.u) {
      const start = Math.abs((Number(state.season) || 1) * 7 + d.podcast.answers.length * 3) % pool.length;
      for (let i = 0; i < Math.min(3, pool.length); i++) {
        const o = pool[(start + i) % pool.length];
        ctx.career.relate(o.id, p.u.id, ans.relShift, `podcast:${qDef.id}`);
      }
    }
    if (ans.spicy) {
      ctx.career.post({
        name: d.podcast.showName,
        handle: cleanHandle(d.podcast.showName),
        text: tr({
          en: `CLIPPED FROM ${d.podcast.showName.toUpperCase()}: ${p.actorName} just said "${tr(ans.label)}" 🔥 Comments are exploding!`,
          ru: `КЛИП ИЗ ${d.podcast.showName.toUpperCase()}: ${p.actorName} выдал в эфире: «${tr(ans.label)}» 🔥 Комментарии горят!`,
          de: `CLIP AUS ${d.podcast.showName.toUpperCase()}: ${p.actorName} sagt "${tr(ans.label)}" 🔥`,
        }),
      }, state);
    }
    if (d.podcast.qIndex >= M.PODCAST_QUESTIONS.length) {
      d.podcast.done = true;
      d.lastPodcastDoneDate = today;
    }
    return { ok: true, podcast: d.podcast, fameGained: scaledFame, relShift: ans.relShift, episodeDone: !!d.podcast.done };
  }

  // ------------------------------------------------------------------ TwitLonger Builder (Context-Gated + Real Targets!)
  function twitLongerEligibility(/** @type {any} */ state) {
    const p = profileOf(state);
    if (p.isMgr) return { ok: true, targets: [{ id: null, name: "RLCS Community" }] };
    const ok = p.hasClub || p.hasFormerClub || p.hasStack || p.followers >= 5000 || p.hasHotDrama;
    const targets = [];
    if (p.club) targets.push({ id: `club:${p.club.id}`, name: p.club.name });
    const former = state?.rlcCore?.plugins?.["pro-circuit-ops"]?.data?.formerClubs || {};
    for (const fc of Object.values(former)) {
      if (fc && fc.name) targets.push({ id: `club:${fc.teamId}`, name: fc.name });
    }
    for (const m of squadOf(state, true).slice(0, 2)) targets.push({ id: m.id, name: m.name });
    if (!targets.length) targets.push({ id: null, name: "RLCS Scene" });
    return { ok, targets, folPct: M.clamp(p.followers / 5000, 0, 1) };
  }

  function publishTwitLonger(/** @type {any} */ state, /** @type {{ theses: string[], targetId?: any, targetName?: string }} */ q = {}) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    const elig = twitLongerEligibility(state);
    if (!elig.ok) {
      return {
        ok: false,
        error: "not-eligible",
        message: tr({
          en: "Nobody reads a TwitLonger from an unknown rookie with no team — join a stack/club or reach 5,000+ fans first.",
          ru: "Никто не читает TwitLonger от неизвестного новичка без команды — вступи в клуб/стак или набери 5 000+ фанатов.",
          de: "Niemand liest einen TwitLonger ohne Bekanntheit – Club/Stack oder 5.000+ Fans nötig.",
        }),
      };
    }
    const today = state.currentDate || "2026-01-01";
    if (d.lastTwitLongerDate && daysBetween(d.lastTwitLongerDate, today) < 5) {
      const wait = 5 - daysBetween(d.lastTwitLongerDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Wait ${wait} days before another TwitLonger.`, ru: `Подожди ${wait} дн. перед следующим TwitLonger.`, de: `Warte ${wait} Tage.` }) };
    }
    const rep = Number(state.rlcCore?.plugins?.["road-to-pro"]?.data?.rep) || (p.u ? Math.min(90, Math.round(45 + p.ovr * 0.4)) : 60);
    const res = M.evaluateTwitLonger({ theses: q.theses || ["thank_fans"], followers: p.followers, reputationScore: rep });
    if (p.u) p.u.followers = p.followers + res.followersGain;
    const defaultTarget = elig.targets[0] || { id: null, name: "RLCS Scene" };
    const targetName = q.targetName || defaultTarget.name;
    const targetId = q.targetId ?? defaultTarget.id;
    d.tlSeq = (Number(d.tlSeq) || 0) + 1;
    const entry = {
      id: `tl:${today}:${d.tlSeq}`,
      targetId,
      targetName,
      theses: q.theses || [],
      ...res,
      date: today,
      rebuttalAt: res.rebuttalLikely ? addDays(today, 2) : null,
      rebuttalPosted: false,
    };
    d.twitlongers.unshift(entry);
    if (d.twitlongers.length > 30) d.twitlongers.length = 30;
    d.lastTwitLongerDate = today;
    if (p.u && targetId != null && res.heat >= 30) {
      if (sync()) sync().setRelationBoth(state, targetId, p.u.id, -24, "twitlonger-blast");
      else ctx.career.relate(targetId, p.u.id, -24, "twitlonger-blast");
    }
    ctx.career.post({
      name: p.actorName,
      handle: cleanHandle(p.actorName),
      mine: !!p.u,
      text: tr({
        en: `TwitLonger: My side of the story (${targetName}). Community split: ${res.supportPct}% with you / ${res.againstPct}% against.`,
        ru: `TwitLonger: Моя сторона истории (${targetName}). Комьюнити разделилось: ${res.supportPct}% за тебя / ${res.againstPct}% против.`,
        de: `TwitLonger (${targetName}): ${res.supportPct}% Unterstützung / ${res.againstPct}% Kritik.`,
      }),
    }, state);
    return { ok: true, entry };
  }

  // ------------------------------------------------------------------ Limited Merch & Controller Drops (Strict Gating + Batch/Price Choices!)
  function launchMerchDrop(/** @type {any} */ state, /** @type {{ itemId: string, batch?: number, price?: number, priceTier?: "budget"|"standard"|"luxury" }} */ q = {}) {
    const p = profileOf(state);
    const d = data(state);
    if ((!p.u && !p.isMgr) || !d) return { ok: false, error: "career", message: tr({ en: "Open an active career first.", ru: "Открой активную карьеру.", de: "Karriere erforderlich." }) };
    const item = M.MERCH_ITEMS[/** @type {keyof typeof M.MERCH_ITEMS} */ (q.itemId || "hoodie")] || M.MERCH_ITEMS.hoodie;

    // Strict Merch Eligibility! Cannot sell a Pro Player Jersey without a Pro Club, or Merch with 0 fans!
    const elig = M.merchEligibility(item, p);
    if (p.u && !elig.ok) {
      if (elig.reason === "no-club") {
        return {
          ok: false,
          error: "no-club",
          message: tr({
            en: "You need an active Pro Club contract to release a Pro Player Jersey!",
            ru: "Нельзя выпустить именную про-джерси без контракта с клубом!",
            de: "Pro-Spieler-Trikots erfordern einen aktiven Pro-Club-Vertrag!",
          }),
        };
      }
      if (elig.reason === "low-credibility") {
        return {
          ok: false,
          error: "low-credibility",
          message: tr({
            en: `Fans won't buy ${item.label.en} from an unproven semi-pro yet — reach ${elig.ovrNeed}+ OVR with a Pro Club, win a title, or hit ${(elig.creatorScaleNeed || 35000).toLocaleString("en-US")}+ creator reach.`,
            ru: `Люди пока не будут покупать «${item.label.ru}» без громкого имени — нужно ${elig.ovrNeed}+ OVR, титул или ${(elig.creatorScaleNeed || 35000).toLocaleString("en-US")}+ фанатов.`,
            de: `Noch zu wenig Bekanntheit für ${item.label.de} – ${elig.ovrNeed}+ OVR, Titel oder ${(elig.creatorScaleNeed || 35000).toLocaleString("en-US")}+ Fans nötig.`,
          }),
        };
      }
      return {
        ok: false,
        error: "low-fame",
        message: tr({
          en: `Nobody will buy ${item.label.en} yet — grow to ${(elig.folNeed || item.minFollowers).toLocaleString("en-US")}+ fans & ${elig.ovrNeed || 76}+ OVR first.`,
          ru: `Пока некому покупать «${item.label.ru}» — набери ${(elig.folNeed || item.minFollowers).toLocaleString("en-US")}+ фанатов и ${elig.ovrNeed || 76}+ OVR.`,
          de: `Zu wenig Fans für ${item.label.de} – mindestens ${(elig.folNeed || item.minFollowers).toLocaleString("en-US")} Fans & ${elig.ovrNeed || 76}+ OVR nötig.`,
        }),
      };
    }

    const today = state.currentDate || "2026-01-01";
    if (d.lastMerchDropDate && daysBetween(d.lastMerchDropDate, today) < 14) {
      const wait = 14 - daysBetween(d.lastMerchDropDate, today);
      return { ok: false, error: "cooldown", wait, message: tr({ en: `Next merch drop ready in ${wait} days.`, ru: `Следующий дроп мерча через ${wait} дн.`, de: `Nächster Merch-Drop in ${wait} Tagen.` }) };
    }
    const lp = (() => { try { return ctx.services.get("lifestyle-plus"); } catch { return null; } })();
    const wearingAtLan = lp ? lp.getActiveTunnelFit(state)?.style === "merch" : false;
    const priceMult = q.priceTier === "budget" ? 0.85 : q.priceTier === "luxury" ? 1.25 : 1.0;
    const price = q.price ? Number(q.price) : Math.round(item.defaultPrice * priceMult);
    const sim = M.simulateMerchDrop({
      itemId: item.id,
      batch: q.batch || 250,
      price,
      followers: p.followers,
      ovr: p.ovr,
      hasClub: p.hasClub,
      hasTitle: p.hasTitle,
      recentWins: p.recentWins,
      wearingAtLan,
      scale: scaleOf(state),
    });
    if (!ctx.career.money(-sim.upfrontCost, `Merch production (${sim.itemId} ×${sim.batch})`, state)) {
      return { ok: false, error: "money", message: tr({ en: `Need $${sim.upfrontCost.toLocaleString("en-US")} upfront to produce ×${sim.batch} units.`, ru: `Нужно $${sim.upfrontCost.toLocaleString("en-US")} на производство партии ×${sim.batch}.`, de: `Benötigt $${sim.upfrontCost.toLocaleString("en-US")} Produktionskosten.` }) };
    }
    ctx.career.money(sim.revenue, `Merch drop revenue (${sim.sold}/${sim.batch})`, state);
    d.merchSeq = (Number(d.merchSeq) || 0) + 1;
    const record = { id: `md:${today}:${d.merchSeq}`, date: today, wearingAtLan, ...sim };
    d.merchHistory.unshift(record);
    if (d.merchHistory.length > 30) d.merchHistory.length = 30;
    d.lastMerchDropDate = today;

    // Social post reflecting real sold-out vs flop (clean handle, no double @@)!
    ctx.career.post({
      name: p.actorName,
      handle: cleanHandle(p.actorName),
      mine: !!p.u,
      text: tr(
        sim.soldOut
          ? { en: `SOLD OUT! All ${sim.batch} ${item.label.en} units gone in minutes! Thank you guys 🔥🛍️`, ru: `СОЛДАУТ! Вся партия ${item.label.ru} (${sim.batch} шт.) улетела за минуты! Спасибо 🔥🛍️`, de: `AUSVERKAUFT! Alle ${sim.batch} ${item.label.de} weg! 🔥` }
          : sim.net >= 0
            ? { en: `Drop recap: ${sim.sold}/${sim.batch} ${item.label.en} sold (+$${sim.net.toLocaleString("en-US")} net). Appreciate everyone who copped!`, ru: `Итоги дропа ${item.label.ru}: продано ${sim.sold}/${sim.batch} (+$${sim.net.toLocaleString("en-US")} чистыми). Спасибо всем!`, de: `Drop-Bilanz: ${sim.sold}/${sim.batch} verkauft (+$${sim.net.toLocaleString("en-US")}).` }
            : { en: `Over-ordered on the ${item.label.en} drop (${sim.sold}/${sim.batch} sold)... Lesson learned.`, ru: `Переборщил с тиражом ${item.label.ru} (ушло только ${sim.sold}/${sim.batch})... Урок усвоен.`, de: `Zu gross bestellt (${sim.sold}/${sim.batch} verkauft)... Lektion gelernt.` }
      ),
    }, state);
    return { ok: true, drop: record };
  }

  // Daily world loop: Fake-News check, Organic Insiders, Sponsor retainer & expiry & Shady Rug-Pull, Organic Podcast Invites, Counter-TwitLonger
  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const state = ev?.state || ctx.game.state();
    const d = data(state);
    if (!state || state.kickoff || !d) return;
    const p = profileOf(state);
    const today = state.currentDate || "2026-01-01";

    // Fake-news liar check
    if (p.u) {
      for (const r of d.rumors) {
        if (r.aboutUser && r.deniedDate && !r.exposed && r.targetClubId != null && p.u.teamId === r.targetClubId) {
          r.exposed = true;
          const elapsed = Math.max(1, daysBetween(r.deniedDate, today));
          ctx.career.nudge(p.u, { mind: -7 }, "exposed-fake-news-denial");
          ctx.career.post({
            name: "ShiftPulseRL",
            handle: "ShiftPulseRL",
            text: tr({
              en: `"100% fake news" — signed ${elapsed} day(s) later 💀 Never doubt Tier 1 @${p.u.name}`,
              ru: `«100% фейк-ньюз» — и подписался спустя ${elapsed} дн. 💀 Никогда не спорь с Tier 1 инсайдером @${p.u.name}`,
              de: `"100 % Fake News" – ${elapsed} Tag(e) später unterschrieben 💀`,
            }),
          }, state);
        }
      }
    }

    // Organic ShiftPulseRL Transfer Insiders (only link user if user is actually notable!)
    if (setting("insiders", state) !== false && (!d.lastAutoRumorDate || daysBetween(d.lastAutoRumorDate, today) >= 18)) {
      const randR = ctx.career.rand(`ins:${today}`);
      if (randR() < 0.25) {
        d.lastAutoRumorDate = today;
        const clubs = (state.teams || []).filter((/** @type {any} */ t) => t && !t.national && !t.rlcFreeAgent);
        const target = clubs.length ? clubs[Math.floor(randR() * clubs.length)] : null;
        const stars = (state.players || []).filter((/** @type {any} */ x) => x && !x.retired && Number(x.rating) >= 80 && !(x === p.u && creatorOnly(state)));
        const userNotable = !creatorOnly(state) && !!(p.u && (p.ovr >= 76 || p.followers >= 25000 || p.hasClub));
        const subject = userNotable && randR() < 0.35 ? p.u : (stars.length ? stars[Math.floor(randR() * stars.length)] : null);
        if (subject && target && subject.teamId !== target.id) {
          publishInsiderRumor(state, {
            tier: randR() < 0.5 ? "Tier 1" : "Tier 2",
            aboutUser: !!(p.u && subject.id === p.u.id),
            targetClubId: target.id,
            text: tr({
              en: `Sources tell ShiftPulseRL that ${target.name} are exploring a move for ${subject.name} ahead of the next transfer window.`,
              ru: `Источники ShiftPulseRL: ${target.name} прощупывают трансфер ${subject.name} к ближайшему окну.`,
              de: `Quellen: ${target.name} prüft einen Transfer von ${subject.name}.`,
            }),
          });
        }
      }
    }

    // Organic Podcast Invites (ONLY for eligible players — strong FA prodigy, Pro Club star, big creator, or hot drama!)
    const podElig = podcastEligibility(state);
    const cdDays = Number(setting("podcastCooldownDays", state)) || 14;
    if (podElig.ok && !d.podcastInvite && (!d.podcast || d.podcast.done) && (!d.lastPodcastDoneDate || daysBetween(d.lastPodcastDoneDate, today) >= cdDays)) {
      const randP = ctx.career.rand(`pod-inv:${today}`);
      if (randP() < (p.hasHotDrama ? 0.22 : 0.08)) {
        const show = M.PODCAST_SHOWS[Math.floor(randP() * M.PODCAST_SHOWS.length)];
        d.podcastInvite = { showId: show.id, showName: show.name, host: show.host, accent: show.accent, date: today, reason: podElig.reason };
      }
    }

    // Weekly sponsor retainer, contract expiration & shady rug-pull roll!
    const wk = isoWeekKey(today);
    if (wk != null && d.lastSponsorWeek !== wk) {
      d.lastSponsorWeek = wk;
      for (const sp of d.sponsors) {
        if (!sp || !sp.active) continue;
        if (sp.endDate && today >= sp.endDate) {
          sp.active = false;
          sp.endedDate = today;
          sp.endReason = "completed";
          continue;
        }
        const weekly = Number(sp.weeklyPay) || Math.round((Number(sp.monthlyPay) || 0) / 4);
        if (weekly > 0) ctx.career.money(weekly, `Sponsor retainer: ${sp.brand}`, state);
        if (sp.deliverableLoad === "heavy" && p.u) ctx.career.nudge(p.u, { mind: -2 }, "heavy-sponsor-load");
        if (!d.pendingDeliverable && (!d.lastDeliverableDate || daysBetween(d.lastDeliverableDate, today) >= 21)) {
          const randDel = ctx.career.rand(`sp-del:${today}:${sp.id}`);
          if (randDel() < (sp.deliverableLoad === "heavy" ? 0.5 : 0.25)) {
            d.lastDeliverableDate = today;
            d.pendingDeliverable = { sponsorId: sp.id, brand: sp.brand, date: today };
          }
        }
        if (sp.shady && !sp.scamTriggered && setting("scamSponsors", state) !== false) {
          const randSc = ctx.career.rand(`scam:${today}:${sp.id}`);
          const baseRisk = Number(sp.scamRisk) || M.SPONSOR_CATEGORIES.shady_crypto.scamRisk;
          const risk = baseRisk * 0.22 * (sync() ? sync().dramaFactor(state) : 1);
          if (randSc() < risk) triggerScamScandal(state, sp.id);
        }
      }
    }

    // Delayed Opponent Counter-TwitLonger
    for (const tl of d.twitlongers) {
      if (tl.rebuttalLikely && !tl.rebuttalPosted && tl.rebuttalAt && tl.rebuttalAt <= today) {
        tl.rebuttalPosted = true;
        ctx.career.post({
          name: tl.targetName,
          handle: cleanHandle(tl.targetName),
          text: tr({
            en: `Response TwitLonger to ${p.actorName}: Here are the FULL uncropped screenshots. Let the fans judge.`,
            ru: `Ответный TwitLonger для ${p.actorName}: Вот ПОЛНЫЕ необрезанные скрины. Пусть комьюнити само рассудит.`,
            de: `Antwort-TwitLonger an ${p.actorName}: Hier sind die vollständigen Screenshots.`,
          }),
        }, state);
      }
    }
  });

  // Rebalance any pre-patch inflated legacy sponsor contracts on save load so old saves stop printing $25K/2wks!
  ctx.events.on("game:career-loaded", (/** @type {any} */ ev) => {
    const state = ev && ev.state;
    const d = data(state);
    if (!state || !d || !Array.isArray(d.sponsors)) return;
    const p = profileOf(state);
    const ag = activeAgentObj(state, d);
    for (const sp of d.sponsors) {
      if (!sp || !sp.active) continue;
      const brandDef = resolveBrand(sp) || { payMult: sp.shady ? 2.2 : 1.1 };
      const realistic = M.estimateSponsorPay(brandDef, { followers: p.followers, ovr: p.ovr, hasClub: p.hasClub, agentMult: p.u ? ag.salaryMult : 1, deliverableLoad: sp.deliverableLoad || "standard", durationDays: 90, negotiatedMult: sp.negotiatedMult || 1 });
      if ((Number(sp.monthlyPay) || 0) > realistic.monthly * 1.45) {
        sp.monthlyPay = realistic.monthly;
        sp.weeklyPay = realistic.weekly;
      }
    }
  });

  const api = {
    model: M,
    switchAgent,
    fireAgent,
    formPackageDeal,
    breakPackageDealSolo,
    publishInsiderRumor,
    reactToRumor,
    signPersonalSponsor,
    completeSponsorDeliverable,
    terminateSponsor,
    triggerScamScandal,
    publishApologyVideo,
    requestPodcastInvite,
    startPodcast,
    answerPodcast,
    publishTwitLonger,
    launchMerchDrop,
    currentAgent: (/** @type {any} */ s) => activeAgentObj(s, data(s)),
    /** the user's sponsors right now, the longest first; not the ones nobody would call a friend: [{ id, brand }] */
    sponsorsOf: (/** @type {any} */ s) => {
      const d = data(s);
      return (d && Array.isArray(d.sponsors) ? d.sponsors : []).filter((/** @type {any} */ x) => x && x.active && !x.shady && !x.scamTriggered && x.brand).reverse().map((/** @type {any} */ x) => ({ id: x.id, brand: String(x.brand) }));
    },
  };
  ctx.services.provide("media-agents-drama", api);
  ctx.plugins.share(api);

  ctx.actions.register("view", () => {
    const s = ctx.game.state();
    const d = data(s);
    if (!s || s.kickoff || !d) return { active: false };
    const p = profileOf(s);
    const curAgent = activeAgentObj(s, d);
    const scale = scaleOf(s);
    const lp = (() => { try { return ctx.services.get("lifestyle-plus"); } catch { return null; } })();
    const wearingAtLan = lp ? lp.getActiveTunnelFit(s)?.style === "merch" : false;

    const agents = Object.values(M.AGENTS).map((ag) => {
      const el = M.agentEligibility(ag, p);
      return {
        ...ag,
        current: d.agentHired && d.agentId === ag.id,
        eligible: el.ok,
        ovrPct: el.ovrPct,
        folPct: el.folPct,
        costNow: Math.round((!d.agentHired && ag.id === "family_friend" ? 0 : ag.switchCost) * scale),
      };
    });

    const brands = M.SPONSOR_BRANDS.map((b) => {
      const el = M.sponsorEligibility(b, p);
      const est = M.estimateSponsorPay(b, { followers: p.followers, ovr: p.ovr, hasClub: p.hasClub, agentMult: p.u ? curAgent.salaryMult : 1, scale });
      const activeDeal = d.sponsors.find((x) => x && x.active && (x.brandId === b.id || x.brand === b.brand)) || null;
      const sameCatDeal = d.sponsors.find((x) => x && x.active && x.category === b.category && x !== activeDeal) || null;
      return {
        ...b,
        tier: M.sponsorTier(b),
        eligible: p.isMgr ? true : el.ok,
        ovrPct: el.ovrPct,
        folPct: el.folPct,
        estMonthly: est.monthly,
        estWeekly: est.weekly,
        signingBonus: Math.round(est.monthly * 0.2),
        activeDeal,
        sameCatDeal: sameCatDeal ? { id: sameCatDeal.id, brandId: sameCatDeal.brandId, brand: sameCatDeal.brand } : null,
      };
    });

    const podElig = podcastEligibility(s);
    const cdDays = Number(setting("podcastCooldownDays", s)) || 14;
    const podWait = d.lastPodcastDoneDate ? Math.max(0, cdDays - daysBetween(d.lastPodcastDoneDate, s.currentDate || "2026-01-01")) : 0;
    const scaledQuestions = M.PODCAST_QUESTIONS.map((q) => ({
      ...q,
      answers: q.answers.map((a) => ({ ...a, scaledFame: M.scalePodcastFame(a.fame, p.followers, p.ovr) })),
    }));

    const tlElig = twitLongerEligibility(s);
    const merchWait = d.lastMerchDropDate ? Math.max(0, 14 - daysBetween(d.lastMerchDropDate, s.currentDate || "2026-01-01")) : 0;
    const merchItems = Object.values(M.MERCH_ITEMS).map((it) => {
      const el = M.merchEligibility(it, p);
      const preview = M.simulateMerchDrop({ itemId: it.id, batch: 250, price: it.defaultPrice, followers: p.followers, ovr: p.ovr, hasClub: p.hasClub, hasTitle: p.hasTitle, recentWins: p.recentWins, wearingAtLan, scale });
      return {
        ...it,
        eligible: p.isMgr ? true : el.ok,
        lockReason: el.reason,
        folNeed: el.folNeed || it.minFollowers,
        ovrNeed: el.ovrNeed || it.minOvr || 76,
        creatorScaleNeed: el.creatorScaleNeed || 35000,
        folPct: el.folPct,
        ovrPct: el.ovrPct,
        preview250: preview,
      };
    });

    return {
      active: true,
      careerMode: p.u ? "player" : "manager",
      date: s.currentDate,
      profile: {
        name: p.actorName,
        ovr: p.ovr,
        followers: p.followers,
        hasClub: p.hasClub,
        clubName: p.club?.name || null,
        hasStack: p.hasStack,
        isMgr: p.isMgr,
        wearingAtLan,
      },
      agent: curAgent,
      agentHired: !!d.agentHired && d.agentId !== "none",
      agents,
      packageDeal: d.packageDeal,
      rumors: d.rumors,
      openRumors: p.u ? openRumors(s, d) : [],
      canManagedLeak: !!(p.u && (p.hasClub || p.ovr >= 76 || p.followers >= 20000) && (curAgent.id !== "none" || p.ovr >= 82)),
      sponsors: d.sponsors,
      activeSponsors: d.sponsors.filter((x) => x && x.active),
      brands,
      sponsorCategories: Object.values(M.SPONSOR_CATEGORIES),
      deliverableLoads: Object.values(M.SPONSOR_DELIVERABLE_LOADS),
      pendingSponsorConflict: d.pendingSponsorConflict,
      pendingNegotiation: d.pendingNegotiation || null,
      pendingDeliverable: d.pendingDeliverable || null,
      brandCooldowns: d.brandCooldowns || {},
      podcast: d.podcast,
      podcastInvite: openInvite(s, d),
      podcastEligibility: podElig,
      podcastWait: podWait,
      podcastShows: M.PODCAST_SHOWS,
      podcastQuestions: scaledQuestions,
      twitlongers: d.twitlongers,
      twitLongerEligibility: tlElig,
      theses: M.TWITLONGER_THESES,
      merchItems,
      merchWait,
      merchHistory: d.merchHistory,
      friends: squadOf(s, true).map((/** @type {any} */ x) => ({ id: x.id, name: x.name })),
    };
  }, { duringMatch: true });

  const SAVES = { saves: true };
  ctx.actions.register("switchAgent", (q) => switchAgent(ctx.game.state(), q?.agentId), SAVES);
  ctx.actions.register("fireAgent", () => fireAgent(ctx.game.state()), SAVES);
  ctx.actions.register("packageDeal", (q) => (q?.breakSolo ? breakPackageDealSolo(ctx.game.state()) : formPackageDeal(ctx.game.state(), q?.partnerId, !!q?.isCoop)), SAVES);
  ctx.actions.register("rumorAction", (q) => reactToRumor(ctx.game.state(), q?.rumorId, q?.action), SAVES);
  ctx.actions.register("signSponsor", (q) => signPersonalSponsor(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("sponsorDeliverable", (q) => completeSponsorDeliverable(ctx.game.state(), q?.mode), SAVES);
  ctx.actions.register("terminateSponsor", (q) => terminateSponsor(ctx.game.state(), q?.sponsorId), SAVES);
  ctx.actions.register("apology", (q) => publishApologyVideo(ctx.game.state(), q?.sponsorId, q?.tone), SAVES);
  ctx.actions.register("requestPodcast", (q) => requestPodcastInvite(ctx.game.state(), q?.showId), SAVES);
  ctx.actions.register("podcast", (q) => answerPodcast(ctx.game.state(), q?.answerId), SAVES);
  ctx.actions.register("twitlonger", (q) => publishTwitLonger(ctx.game.state(), q || {}), SAVES);
  ctx.actions.register("merchDrop", (q) => launchMerchDrop(ctx.game.state(), q || {}), SAVES);

  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core) return;
    const d = data(s);
    const scamOpen = (d?.sponsors || []).filter((/** @type {any} */ x) => x && x.scamTriggered && !x.apologyDone).length;
    // Only what the page shows and lets the player answer may count here
    const userRumors = me(s) ? openRumors(s, d).length : 0;
    const podInv = openInvite(s, d) ? 1 : 0;
    ev.core.plugins["media-agents-drama"] = {
      active: true,
      agentId: d?.agentId || "none",
      hasPact: !!(d?.packageDeal && d.packageDeal.active),
      activeSponsors: (d?.sponsors || []).filter((/** @type {any} */ x) => x && x.active).length,
      alerts: scamOpen + (d?.pendingSponsorConflict ? 1 : 0) + userRumors + podInv,
    };
  });

  return {
    deactivate() {},
  };
};
