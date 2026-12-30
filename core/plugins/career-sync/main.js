// @ts-check
"use strict";

const M = require("./model");

/**
 * career-sync (main process): Unified World Sync Bus.
 *
 * Guarantees single source of truth across:
 *  - ctx.career.relations (-100..+100) <-> road-to-pro/discord.js (r.chem & friendMeta[name].chem 5..100)
 *  - Active world/conflict tags (teamhouse fights, missed school scrims, leaked tryouts, broken pacts, ...)
 *  - Contextual tone overrides read by Discord (social), RtP Discord, Y-social, and Commentator
 *  - Tactical / Momentum / Meta Era / Playstyle Synergy modifiers routed cleanly to bot-tuning
 *  - Ranked LAN region override (#23), Influence preset-copy (#38*), School daily ranked cap (#40*)
 */
module.exports = function activate(ctx) {
  /** the user as a player; null for a manager, whose career has a hidden player "You" as well */
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? ctx.career.player(s) : null);
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      tags: [],
      rankedRegionOverride: null,
      influencePreset: null,
      dailyRankedCap: null,
      botMods: {},
      eventLog: [],
      seenConflictSig: "",
    }),
  });

  // Re-entrancy guard preventing infinite ping-pong between career:relation and RtP Discord warm()
  let syncingRelation = false;

  const lang = () => {
    try {
      return M.pickLang(ctx.game.language());
    } catch {
      return "en";
    }
  };
  const other = () => {
    try {
      return !/^(en|de|ru)/i.test(String(ctx.game.language() || "en"));
    } catch {
      return false;
    }
  };
  const tr = (/** @type {any} */ entry, /** @type {Record<string, any>} */ vars, /** @type {string} */ forcedLang) =>
    // (the other languages come from the language packs, as for every plugin)
    !forcedLang && entry && typeof entry === "object" && entry.en != null && typeof ctx.t === "function" && other() ? ctx.t({ en: entry.en, de: entry.de ?? entry.en }, vars) : M.trText(entry, forcedLang || lang(), vars);
  const setting = (/** @type {string} */ key, /** @type {any} */ state) => {
    try {
      return ctx.settings.get(key, state);
    } catch {
      return undefined;
    }
  };
  const data = (/** @type {any} */ state) => {
    const s = state || ctx.game.state();
    if (!s) return null;
    const d = store.get(s);
    if (!Array.isArray(d.tags)) d.tags = [];
    if (!d.botMods || typeof d.botMods !== "object") d.botMods = {};
    if (!Array.isArray(d.eventLog)) d.eventLog = [];
    return d;
  };
  const playerById = (/** @type {any} */ state, /** @type {any} */ id) =>
    state && Array.isArray(state.players) ? state.players.find((/** @type {any} */ p) => p && String(p.id) === String(id)) || null : null;
  const playerByName = (/** @type {any} */ state, /** @type {string} */ name) =>
    state && Array.isArray(state.players)
      ? state.players.find((/** @type {any} */ p) => p && String(p.name || "").toLowerCase() === String(name || "").toLowerCase()) || null
      : null;

  /** Get Road to Pro plugin save state if present in this career */
  function rtpData(/** @type {any} */ state) {
    return state?.rlcCore?.plugins?.["road-to-pro"]?.data || null;
  }

  /** Expire outdated tags & time-bounded modifiers */
  function prune(/** @type {any} */ state) {
    const d = data(state);
    if (!d || !state?.currentDate) return;
    const today = state.currentDate;
    d.tags = d.tags.filter((/** @type {any} */ t) => !t.expires || t.expires >= today);
    if (d.rankedRegionOverride && d.rankedRegionOverride.until && d.rankedRegionOverride.until < today) d.rankedRegionOverride = null;
    if (d.dailyRankedCap && d.dailyRankedCap.until && d.dailyRankedCap.until < today) d.dailyRankedCap = null;
    for (const [k, mod] of Object.entries(d.botMods)) {
      if (mod && mod.until && mod.until < today) delete d.botMods[k];
    }
  }

  function addTag(/** @type {any} */ state, /** @type {{ tag: string, targetId?: any, targetName?: string, scope?: "person"|"team"|"global", severity?: number, days?: number, meta?: any }} */ def) {
    const s = state || ctx.game.state();
    const d = data(s);
    if (!d || !def || !def.tag) return null;
    const spec = M.TAG_DEFS[/** @type {keyof typeof M.TAG_DEFS} */ (def.tag)];
    const today = s.currentDate || "2026-01-01";
    const days = Number(def.days) || (spec ? spec.defaultDays : 14);
    const expires = M.addDays(today, days);
    // Replace existing identical (tag + targetId + scope) so tags refresh cleanly instead of stacking duplicates
    d.tags = d.tags.filter((/** @type {any} */ x) => !(x.tag === def.tag && String(x.targetId ?? "") === String(def.targetId ?? "") && (x.scope || "person") === (def.scope || "person")));
    const item = {
      id: `${def.tag}:${def.targetId ?? def.scope ?? "all"}:${today}`,
      tag: def.tag,
      targetId: def.targetId ?? null,
      targetName: def.targetName || (def.targetId != null ? playerById(s, def.targetId)?.name || "" : ""),
      scope: def.scope || (def.targetId != null ? "person" : "team"),
      severity: Number(def.severity) || 1,
      since: today,
      expires,
      meta: def.meta || {},
    };
    d.tags.unshift(item);
    if (d.tags.length > 80) d.tags.length = 80;
    d.eventLog.unshift({ date: today, kind: "tag", tag: item.tag, target: item.targetName || item.scope });
    if (d.eventLog.length > 100) d.eventLog.length = 100;
    ctx.events.emit("sync:tag", { state: s, item });
    return item;
  }

  function removeTag(/** @type {any} */ state, /** @type {string} */ tag, /** @type {any} */ targetId) {
    const s = state || ctx.game.state();
    const d = data(s);
    if (!d) return false;
    const before = d.tags.length;
    d.tags = d.tags.filter((/** @type {any} */ x) => !(x.tag === tag && (targetId == null || String(x.targetId ?? "") === String(targetId))));
    return d.tags.length !== before;
  }

  function getTags(/** @type {any} */ state, /** @type {{ tag?: string, targetId?: any, scope?: string }} */ filter = {}) {
    const s = state || ctx.game.state();
    prune(s);
    const d = data(s);
    if (!d) return [];
    return d.tags.filter((/** @type {any} */ x) => {
      if (filter.tag && x.tag !== filter.tag) return false;
      if (filter.targetId != null && String(x.targetId ?? "") !== String(filter.targetId)) return false;
      if (filter.scope && x.scope !== filter.scope) return false;
      return true;
    });
  }

  function hasTag(/** @type {any} */ state, /** @type {string} */ tag, /** @type {any} */ targetId) {
    return getTags(state, { tag, targetId }).length > 0;
  }

  /**
   * Synchronize a relation change from core -> Road to Pro Discord + RtP feed when severe conflict hits.
   */
  /**
   * Safe squad lookup that NEVER returns all world Free Agents when userTeamId === -1!
   * - Club Player / Manager Career (userTeamId >= 0): actual club roster players (excluding retired)
   * - Free Agent Road to Pro (userTeamId < 0): resolves only players in rtp.stack (matching state.players)
   */
  function clubSquad(/** @type {any} */ state, /** @type {{ excludeUser?: boolean }} */ opts = {}) {
    const s = state || ctx.game.state();
    if (!s || !Array.isArray(s.players)) return [];
    const u = me(s);
    const excludeId = opts.excludeUser && u ? u.id : null;
    // a manager's own entry among the players never is one of his squad: nobody argues with it, nobody films it
    const manager = !ctx.career.isPlayer(s);
    const hidden = (/** @type {any} */ p) => manager && (p.isUser || p.id === s.userPlayerId);
    if (s.userTeamId != null && Number(s.userTeamId) >= 0) {
      return s.players.filter((/** @type {any} */ p) => p && !p.retired && p.teamId === s.userTeamId && p.id !== excludeId && !hidden(p));
    }
    const r = rtpData(s);
    if (r && Array.isArray(r.stack) && r.stack.length) {
      const out = [];
      for (const nm of r.stack) {
        const p = playerByName(s, nm);
        if (p && !p.retired && p.id !== excludeId && !out.includes(p)) out.push(p);
      }
      if (!opts.excludeUser && u && !out.includes(u)) out.unshift(u);
      return out;
    }
    return !opts.excludeUser && u ? [u] : [];
  }

  /** Find case-insensitive friendMeta entry in RtP state */
  function rtpMetaOf(/** @type {any} */ r, /** @type {string} */ name) {
    if (!r || !r.friendMeta || !name) return null;
    if (r.friendMeta[name]) return { key: name, meta: r.friendMeta[name] };
    const low = String(name).toLowerCase();
    for (const [k, v] of Object.entries(r.friendMeta)) {
      if (k.toLowerCase() === low) return { key: k, meta: v };
    }
    return null;
  }

  function mirrorRelationToRtp(/** @type {any} */ state, /** @type {any} */ fromId, /** @type {any} */ toId, /** @type {string} */ why, /** @type {number} */ explicitDelta) {
    if (syncingRelation || setting("syncDiscord", state) === false) return;
    const s = state || ctx.game.state();
    const u = me(s);
    const r = rtpData(s);
    if (!u || !r) return;
    const otherId = String(fromId) === String(u.id) ? toId : String(toId) === String(u.id) ? fromId : null;
    if (otherId == null || !/^\d+$/.test(String(otherId))) return;
    const other = playerById(s, otherId);
    if (!other || !other.name) return;

    const avgScore = ((Number(ctx.career.score(other.id, u.id)) || 0) + (Number(ctx.career.score(u.id, other.id)) || 0)) / 2;
    const mapped = M.careerToRtp(avgScore);
    const existing = rtpMetaOf(r, other.name);
    // Avoid pulling a warm RtP friend DOWN when a positive core event fires on an unseeded 0-score baseline
    let targetScore = avgScore;
    if (existing && Number.isFinite(Number(existing.meta.chem)) && Number(explicitDelta) > 0 && mapped < Number(existing.meta.chem)) {
      const nudged = M.clamp(Math.round(Number(existing.meta.chem) + Math.max(1, Number(explicitDelta) * 0.45)), 5, 100);
      targetScore = M.rtpToCareer(nudged);
    }
    syncingRelation = true;
    try {
      const mirrored = M.mirrorCareerToRtp(r, other.name, targetScore, s.currentDate);
      if (mirrored && why) {
        r.syncReasons = r.syncReasons || {};
        r.syncReasons[other.name] = { date: s.currentDate, why, chem: M.careerToRtp(targetScore) };
        const keys = Object.keys(r.syncReasons);
        if (keys.length > 40) delete r.syncReasons[keys[0]];
      }
    } finally {
      syncingRelation = false;
    }
  }

  /**
   * Called by road-to-pro/discord.js when Discord chat chemistry changes, propagating back into ctx.career.relations.
   */
  function syncFromRtp(/** @type {any} */ state, /** @type {string} */ targetName, /** @type {number} */ rtpDelta, /** @type {string} */ why) {
    if (syncingRelation || setting("syncDiscord", state) === false) return false;
    const s = state || ctx.game.state();
    const u = me(s);
    if (!u || !targetName || !Number(rtpDelta)) return false;
    const p = playerByName(s, targetName);
    if (!p || p.id === u.id) return false;
    syncingRelation = true;
    try {
      const r = rtpData(s);
      const fm = rtpMetaOf(r, targetName);
      if (fm && Number.isFinite(Number(fm.meta.chem))) {
        const want = M.rtpToCareer(Number(fm.meta.chem));
        const curA = Number(ctx.career.score(p.id, u.id)) || 0;
        const curB = Number(ctx.career.score(u.id, p.id)) || 0;
        const diffA = M.r1(want - curA);
        const diffB = M.r1(want - curB);
        if (Math.abs(diffA) >= 0.5) ctx.career.relate(p.id, u.id, diffA, why || "discord");
        if (Math.abs(diffB) >= 0.5) ctx.career.relate(u.id, p.id, diffB, why || "discord");
      } else {
        const careerDelta = M.r1(Number(rtpDelta) * 2);
        ctx.career.relate(p.id, u.id, careerDelta, why || "discord");
        ctx.career.relate(u.id, p.id, M.r1(careerDelta * 0.7), why || "discord");
      }
      return true;
    } finally {
      syncingRelation = false;
    }
  }

  /**
   * Atomic bidirectional relation update + optional conflict tag + Discord/Discord message broadcast.
   */
  function setRelationBoth(/** @type {any} */ state, /** @type {any} */ actorId, /** @type {any} */ userId, /** @type {number} */ delta, /** @type {string} */ why, /** @type {any} */ tagDef) {
    const s = state || ctx.game.state();
    if (!s || actorId == null || userId == null || !Number(delta)) return null;
    ctx.career.relate(actorId, userId, delta, why);
    ctx.career.relate(userId, actorId, M.r1(delta * 0.75), why);
    if (tagDef && tagDef.tag) addTag(s, { ...tagDef, targetId: tagDef.targetId !== undefined ? tagDef.targetId : actorId });
    mirrorRelationToRtp(s, actorId, userId, why, delta);
    return {
      themToMe: ctx.career.score(actorId, userId),
      meToThem: ctx.career.score(userId, actorId),
      rtpChem: M.careerToRtp(((ctx.career.score(actorId, userId) || 0) + (ctx.career.score(userId, actorId) || 0)) / 2),
    };
  }

  /**
   * Resolve contextual tone & conflict reply for any NPC in Discord, or Y.
   */
  function resolveTone(/** @type {any} */ state, /** @type {any} */ actorOrName, /** @type {string} */ channel = "boostcord", /** @type {string} */ forcedLang) {
    const s = state || ctx.game.state();
    if (!s) return { mood: "neutral", effectiveScore: 0, activeTags: [], overrideLine: null, rtpChemEquivalent: 50 };
    const u = me(s);
    const p = typeof actorOrName === "object" && actorOrName
      ? actorOrName
      : /^\d+$/.test(String(actorOrName))
        ? playerById(s, actorOrName)
        : playerByName(s, String(actorOrName || ""));
    const r = rtpData(s);
    const nameKey = p ? p.name : typeof actorOrName === "string" ? actorOrName : "";
    const inRtpStack = !!(r && Array.isArray(r.stack) && nameKey && r.stack.some((/** @type {string} */ n) => n.toLowerCase() === nameKey.toLowerCase()));
    const actorId = p ? p.id : actorOrName;
    const isTeammate = !!(
      (p && s.userTeamId != null && Number(s.userTeamId) >= 0 && p.teamId === s.userTeamId) ||
      inRtpStack
    );
    let baseScore = 0;
    if (p && u) {
      baseScore = Number(ctx.career.score(p.id, u.id)) || 0;
    } else if (p && !u && s.userTeamId != null && Number(s.userTeamId) >= 0) {
      // Manager career: use average squad chemistry around this player
      const mates = clubSquad(s).filter((/** @type {any} */ m) => m.id !== p.id);
      if (mates.length) {
        const sum = mates.reduce((acc, m) => acc + (Number(ctx.career.score(p.id, m.id)) || 0), 0);
        baseScore = M.r1(sum / mates.length);
      }
    } else if (r && nameKey) {
      const fm = rtpMetaOf(r, nameKey);
      if (fm && Number.isFinite(Number(fm.meta.chem))) baseScore = M.rtpToCareer(Number(fm.meta.chem));
    }
    const tags = setting("contextReplies", s) === false ? [] : getTags(s);
    return M.resolveTone({
      score: baseScore,
      tags,
      actorId,
      isTeammate,
      lang: forcedLang || lang(),
      seed: `${s.currentDate || ""}:${channel}`,
    });
  }

  /**
   * Push a real contextual DM into BOTH Discord (social plugin thread store: `th.m`) and RtP Discord (`r.feed` `channel`/`date`).
   */
  function pushDirectMessage(/** @type {any} */ state, /** @type {any} */ actorOrId, /** @type {any} */ textObj, /** @type {{ channel?: string, tag?: string }} */ opts = {}) {
    const s = state || ctx.game.state();
    const p = typeof actorOrId === "object" && actorOrId ? actorOrId : playerById(s, actorOrId);
    if (!s || !p) return false;
    const text = tr(textObj);
    const today = s.currentDate || "2026-01-01";
    // 1) Inject into social (Discord) thread store using exact social/main.js schema (`th.m` & `th.last = YYYY-MM-DD:00000001`)
    if (ctx.career.isPlayer(s)) {
      s.rlcCore = s.rlcCore || { v: 1, plugins: {} };
      s.rlcCore.plugins = s.rlcCore.plugins || {};
      if (!s.rlcCore.plugins.social || !s.rlcCore.plugins.social.data) {
        s.rlcCore.plugins.social = { v: 1, data: { threads: {}, seq: 0, day: { date: null, inbound: 0 }, done: {}, team: null, chals: {} } };
      }
    }
    const socData = s.rlcCore?.plugins?.social?.data;
    if (socData) {
      socData.threads = socData.threads || {};
      const seq = (Number.isFinite(Number(socData.seq)) ? Number(socData.seq) : 0) + 1;
      socData.seq = seq;
      const key = String(p.id);
      const th = (socData.threads[key] = socData.threads[key] || { m: [], unread: 0, last: "" });
      if (!Array.isArray(th.m)) th.m = [];
      th.m.push({ id: seq, by: "them", key: "sync", rawText: text, rawObj: textObj, date: today, tag: opts.tag || "" });
      if (th.m.length > 60) th.m.splice(0, th.m.length - 60);
      th.unread = (Number(th.unread) || 0) + 1;
      th.last = `${today}:${String(seq).padStart(8, "0")}`;
    }
    // 2) Mirror into Road to Pro Discord DM using exact road-to-pro/discord.js schema (`channel`, `date`, `from`, `text`)
    const r = rtpData(s);
    if (r && ((r.contacts || []).some((/** @type {any} */ c) => c && c.name === p.name) || (r.stack || []).includes(p.name))) {
      r.feed = Array.isArray(r.feed) ? r.feed : [];
      r.feed.push({
        id: `sync:${Date.now()}:${M.hash32(text + p.name)}`,
        channel: `@${p.name}`,
        from: p.name,
        text,
        date: today,
        unread: true,
        syncTag: opts.tag || "",
      });
      if (r.feed.length > 260) r.feed.splice(0, r.feed.length - 260);
    }
    ctx.events.emit("sync:dm", { state: s, playerId: p.id, name: p.name, text, tag: opts.tag || "" });
    return true;
  }

  /** Tactical / bot-tuning modifier registry (for #9 Meta Eras, #10 Race Engineer, #36 Synergy, #50 Momentum) */
  function setBotMod(/** @type {any} */ state, /** @type {string} */ key, /** @type {any} */ mod) {
    const s = state || ctx.game.state();
    const d = data(s);
    if (!d || !key) return;
    if (mod == null) delete d.botMods[key];
    else d.botMods[key] = { ...mod, updated: s.currentDate || "2026-01-01" };
    ctx.events.emit("sync:bot-mods", { state: s, mods: d.botMods });
  }

  function getBotMods(/** @type {any} */ state) {
    const s = state || ctx.game.state();
    if (!s || setting("syncBotBehavior", s) === false) return { rating: 0, oppRating: 0, boostDiscipline: null, passHelp: null, aggression: 0, labels: [] };
    prune(s);
    const d = data(s);
    if (!d) return { rating: 0, oppRating: 0, boostDiscipline: null, passHelp: null, aggression: 0, labels: [] };
    let rating = 0;
    let oppRating = 0;
    let boostDiscipline = null;
    let passHelp = null;
    let aggression = 0;
    const labels = [];
    for (const [k, m] of Object.entries(d.botMods)) {
      if (!m) continue;
      if (Number.isFinite(Number(m.rating))) rating += Number(m.rating);
      if (Number.isFinite(Number(m.oppRating))) oppRating += Number(m.oppRating);
      if (Number.isFinite(Number(m.aggression))) aggression += Number(m.aggression);
      if (typeof m.boostDiscipline === "boolean") boostDiscipline = m.boostDiscipline;
      if (typeof m.passHelp === "boolean") passHelp = m.passHelp;
      if (m.label) labels.push({ key: k, label: tr(m.label), rating: Number(m.rating) || 0 });
    }
    return {
      rating: M.clamp(M.r1(rating), -4, 4),
      oppRating: M.clamp(M.r1(oppRating), -4, 4),
      boostDiscipline,
      passHelp,
      aggression: M.clamp(M.r1(aggression), -1, 1),
      labels,
    };
  }

  /**
   * A match beside the season (a scrim, a festival) is played with the league's own engine: nothing of it may reach the
   * season's statistics, the form or the next match of a series. Ranked tournaments do the same for theirs.
   * @param {(fx: any) => boolean} mine @returns {(() => void)[]} what takes the hooks off again
   */
  function keepStatsOut(mine) {
    const offs = /** @type {(() => void)[]} */ ([]);
    let inside = 0;
    const any = { careers: ["player", "manager"] };
    const top = { ...any, priority: 1e6 }; // outermost, as ranked does it
    const around = (/** @type {string} */ name, /** @type {any} */ fn, /** @type {any} */ o) => {
      if (ctx.hooks.has(name)) offs.push(ctx.hooks.around(name, fn, o));
    };
    around("league:withIntlStats", (/** @type {any} */ next, /** @type {any} */ s, /** @type {any} */ fx, /** @type {any} */ lineups, /** @type {any} */ fn, /** @type {any[]} */ ...rest) => {
      if (!mine(fx)) return next(s, fx, lineups, fn, ...rest);
      const kept = [];
      for (const id of new Set(/** @type {any[]} */ ([]).concat(...(lineups || [])))) {
        const p = playerById(s, id);
        if (!p) continue;
        kept.push([p, p.season]);
        p.season = { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 };
      }
      inside++;
      try {
        return fn();
      } finally {
        inside--;
        for (const [p, season] of kept) p.season = season;
      }
    }, any);
    for (const name of ["league:applySeriesResult", "league:adjustUserStrength"]) around(name, (/** @type {any} */ next, /** @type {any[]} */ ...a) => (inside ? undefined : next(...a)), top);
    for (const name of ["league:socialAfterMatch", "league:openUserPostPrompt"]) around(name, (/** @type {any} */ next, /** @type {any} */ s, /** @type {any} */ rand, /** @type {any} */ fx, /** @type {any[]} */ ...a) => (mine(fx) ? undefined : next(s, rand, fx, ...a)), top);
    around("league:nextUserSeries", (/** @type {any} */ next, /** @type {any} */ s, /** @type {any} */ rand, /** @type {any} */ fid, /** @type {any[]} */ ...a) => (mine((s?.fixtures || []).find((/** @type {any} */ f) => f && f.id === fid)) ? null : next(s, rand, fid, ...a)), top);
    return offs;
  }

  // Hook kernel events
  ctx.events.on("career:relation", (/** @type {any} */ ev) => {
    const s = ctx.game.state();
    if (s && ev) mirrorRelationToRtp(s, ev.from, ev.to, ev.why || "");
  });

  // Backfill existing `mine: true` posts on career load so Y Profile -> Posts immediately shows all past MegaPack posts!
  ctx.events.on("game:career-loaded", (/** @type {any} */ ev) => {
    const s = ev && ev.state ? ev.state : ctx.game.state();
    const u = me(s);
    if (!s || !u || !Array.isArray(s.social?.posts)) return;
    const clubName = (s.teams || []).find((/** @type {any} */ t) => t && t.id === u.teamId)?.name || "";
    for (const p of s.social.posts) {
      if (!p || !p.mine) continue;
      if (!p.kind) p.kind = "player";
      if (p.authorId == null) p.authorId = u.id;
      p.own = true;
      if (!p.club && clubName) p.club = clubName;
      if (p.handle) p.handle = String(p.handle).replace(/^@+/, "");
    }
  });

  ctx.events.on("game:day-advanced", (/** @type {any} */ ev) => {
    const s = ev && ev.state ? ev.state : ctx.game.state();
    if (!s) return;
    prune(s);
    ctx.events.emit("sync:day", { state: s, date: s.currentDate });
  });

  // Expose unified career-sync service
  const api = {
    model: M,
    tr,
    lang,
    clubSquad,
    dramaFactor: (/** @type {any} */ state) => M.dramaFactorOf(setting("dramaIntensity", state || ctx.game.state())),
    archetype: (/** @type {any} */ p, /** @type {string} */ nm) => M.archetypeOf(p, nm),
    careerToRtp: M.careerToRtp,
    rtpToCareer: M.rtpToCareer,
    addTag,
    removeTag,
    getTags,
    hasTag,
    setRelationBoth,
    syncFromRtp,
    resolveTone,
    pushDirectMessage,
    keepStatsOut,
    setBotMod,
    getBotMods,
    setRankedRegionOverride: (/** @type {any} */ state, /** @type {any} */ o) => {
      const d = data(state);
      if (d) d.rankedRegionOverride = o || null;
    },
    getRankedRegionOverride: (/** @type {any} */ state) => {
      prune(state);
      return data(state)?.rankedRegionOverride || null;
    },
    setInfluencePreset: (/** @type {any} */ state, /** @type {any} */ o) => {
      const d = data(state);
      if (d) d.influencePreset = o || null;
    },
    getInfluencePreset: (/** @type {any} */ state) => data(state)?.influencePreset || null,
    setDailyRankedCap: (/** @type {any} */ state, /** @type {any} */ o) => {
      const d = data(state);
      if (d) d.dailyRankedCap = o || null;
    },
    getDailyRankedCap: (/** @type {any} */ state) => {
      prune(state);
      return data(state)?.dailyRankedCap || null;
    },
  };
  ctx.services.provide("career-sync", api);
  ctx.plugins.share(api);

  // Actions for UI
  ctx.actions.register("overview", () => {
    const s = ctx.game.state();
    if (!s || s.kickoff) return { active: false };
    prune(s);
    const d = data(s);
    const mates = clubSquad(s, { excludeUser: true });
    const seenIds = new Set(mates.map((/** @type {any} */ m) => String(m.id)));
    // Also surface Road to Pro stack/friends when Free Agent or playing Road to Pro
    const r = rtpData(s);
    const rtpRows = [];
    if (r) {
      const rtpNames = [...new Set([...(Array.isArray(r.stack) ? r.stack : []), ...(Array.isArray(r.contacts) ? r.contacts.map((/** @type {any} */ c) => c && c.name).filter(Boolean) : [])])];
      for (const nm of rtpNames.slice(0, 8)) {
        const matched = playerByName(s, nm);
        if (matched && seenIds.has(String(matched.id))) continue;
        if (matched) seenIds.add(String(matched.id));
        const fm = rtpMetaOf(r, nm);
        const rawChem = fm?.meta?.chem ?? r.chem ?? 50;
        const rtpChemVal = Number.isFinite(Number(rawChem)) ? Math.round(Number(rawChem)) : 50;
        const tone = matched
          ? resolveTone(s, matched, "overview")
          : M.resolveTone({ score: M.rtpToCareer(rtpChemVal), tags: getTags(s), actorId: nm, isTeammate: (r.stack || []).includes(nm), lang: lang(), seed: `${s.currentDate || ""}:overview` });
        const arch = M.archetypeOf(matched, nm);
        rtpRows.push({
          id: matched ? matched.id : `rtp:${nm}`,
          name: `${nm}${(r.stack || []).includes(nm) ? " (RtP Stack)" : " (RtP)"}`,
          rating: matched ? matched.rating : Number(fm?.meta?.rating) || 60,
          archetype: arch.id,
          archetypeLabel: tr(arch.label),
          mood: tone.mood,
          score: tone.effectiveScore,
          rtpChem: matched ? tone.rtpChemEquivalent : rtpChemVal,
          tags: tone.activeTags,
          overrideLine: tone.overrideLine,
        });
      }
    }
    const squadSync = [
      ...mates.map((/** @type {any} */ m) => {
        const tone = resolveTone(s, m, "overview");
        const arch = M.archetypeOf(m);
        return {
          id: m.id,
          name: m.name,
          rating: m.rating,
          archetype: arch.id,
          archetypeLabel: tr(arch.label),
          mood: tone.mood,
          score: tone.effectiveScore,
          rtpChem: tone.rtpChemEquivalent,
          tags: tone.activeTags,
          overrideLine: tone.overrideLine,
        };
      }),
      ...rtpRows,
    ];
    const conflictTags = (d?.tags || []).filter((/** @type {any} */ x) => (M.TAG_DEFS[/** @type {keyof typeof M.TAG_DEFS} */ (x.tag)]?.domain || "") === "drama");
    if (d) {
      d.seenConflictSig = conflictTags.map((/** @type {any} */ x) => `${x.tag}:${x.targetId ?? ""}:${x.expires || ""}`).sort().join("|");
    }
    return {
      active: true,
      careerMode: ctx.career.isPlayer(s) ? "player" : "manager",
      date: s.currentDate,
      drama: setting("dramaIntensity", s) || "realistic",
      tags: (d?.tags || []).map((/** @type {any} */ x) => ({
        ...x,
        label: tr(M.TAG_DEFS[/** @type {keyof typeof M.TAG_DEFS} */ (x.tag)]?.label || x.tag),
        domain: M.TAG_DEFS[/** @type {keyof typeof M.TAG_DEFS} */ (x.tag)]?.domain || "prestige",
      })),
      botMods: getBotMods(s),
      rankedRegionOverride: d?.rankedRegionOverride || null,
      dailyRankedCap: d?.dailyRankedCap || null,
      squadSync,
    };
  }, { duringMatch: true });

  ctx.events.on("game:snapshot", (/** @type {any} */ ev) => {
    const s = ev && ev.state;
    if (!s || s.kickoff || !ev.core) return;
    prune(s);
    const d = data(s);
    const conflicts = (d?.tags || []).filter((/** @type {any} */ x) => (M.TAG_DEFS[/** @type {keyof typeof M.TAG_DEFS} */ (x.tag)]?.domain || "") === "drama");
    const sig = conflicts.map((/** @type {any} */ x) => `${x.tag}:${x.targetId ?? ""}:${x.expires || ""}`).sort().join("|");
    const unreadConflicts = sig && sig !== String(d?.seenConflictSig || "") ? conflicts.length : 0;
    ev.core.plugins["career-sync"] = {
      active: true,
      tagsCount: (d?.tags || []).length,
      unreadConflicts,
      drama: setting("dramaIntensity", s) || "realistic",
      rankedRegion: d?.rankedRegionOverride?.region || null,
    };
  });

  return {
    deactivate() {},
  };
};
