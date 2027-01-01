"use strict";

const M = require("./market");
const books = require("./books");
const orgs = require("./orgs");
const TEXTS = require("./texts");

/**
 * Transfer market (main process): the other clubs' moves (market.js), their money (books.js) and new organisations
 * (orgs.js), hung into the game's own days. The base game's market goes on as it is; ours comes on top of it.
 *
 *   league:maybeAiTransfer        a day of an open window: after the game's own move come ours
 *   league:resolveTransferRequests, league:bestFreeAgent, league:residencyBlock
 *                                 the game's AI sends nobody to another region without a reason (wouldGo); the import
 *                                 rule stays the game's
 *   league:startSeasonEvents      the points of clubs that ended go to who bought them, once the old season is archived
 *   league:startNextSeason        the new season's budgets are set: the summer's money
 *   league:processWages           the first of a month: no club stays below zero
 *   league:completeTransfer       keeps our picture of the world and the clubs' books right
 *
 * A career that begins with this plugin is lively. One that was running before keeps the market it had (setting "As
 * before") until its player chooses, and hears of it in one mail (`meet`).
 *
 * Off: setting "As before", RLCS History (its recorded seasons have their own rosters), and on a friend's hub in a
 * career together (the host's hub decides for everybody). On the Road to Pro no clubs change hands: its scene knows
 * them by name.
 */
module.exports = function activate(ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ win: null, wants: {}, orgs: {}, built: {} }) });
  const league = (/** @type {string} */ name) => {
    const f = ctx.game.get("league", name);
    return typeof f === "function" ? f : null;
  };
  const NEEDED = ["transferWindow", "windowKey", "completeTransfer", "aiManages", "playerValue", "wageFor", "homeOf", "residencyBlock", "roundFee", "roundWage", "clubSize", "justSigned", "freeAgentScore", "teamWages"];
  let missing = null;
  function ready() {
    if (!missing) {
      missing = NEEDED.filter((n) => !league(n));
      if (missing.length) ctx.log.warn(`game parts missing, the market stays the game's: ${missing.join(", ")}`);
    }
    return !missing.length;
  }
  const service = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);

  const isCareer = (state) => !!state && typeof state === "object" && Array.isArray(state.teams) && Array.isArray(state.players) && !state.historical && !state.kickoff;
  /** a friend's hub in a career together: the host's career decides (asked of the save too: it opens before the link is up) */
  function isMember(state) {
    const together = service("together");
    if (!together) return false;
    if (typeof together.role === "function" && together.role() === "member") return true;
    const box = ((state.rlcCore || {}).plugins || {}).together;
    return !!(box && box.data && box.data.role === "member");
  }
  function on(state) {
    if (!isCareer(state) || isMember(state)) return false;
    if (!store.has(state)) meet(state);
    if (ctx.settings.get("mode", state) === "before") return false;
    return ready();
  }

  /**
   * A career this plugin has not seen: it was running already (a new one is marked as it is made). Nothing may change in
   * it by itself: its setting becomes "As before", written down like a choice, so it never turns on its own. What the
   * player has set already counts. The box in the save is the mark that it was asked: one mail, however often it loads.
   */
  function meet(state) {
    if (!isCareer(state) || isMember(state) || store.has(state)) return;
    store.get(state).met = state.currentDate || true;
    const chosen = ((state.rlcCore.settings || {})[ctx.id] || {}).mode !== undefined;
    if (chosen) return;
    ctx.settings.set("mode", "before", state);
    ctx.career.mail({ title: ctx.t(TEXTS.meet), body: ctx.t(TEXTS.meetBody), type: "news" }, state);
    ctx.log.info("a running career: the market stays as before, its player has a mail about the lively one");
  }
  const road = (state) => state.teams.some((t) => t && t.rlcFreeAgent) || !!((((state.rlcCore || {}).plugins || {})["road-to-pro"] || {}).data || {}).scene;

  // ------------------------------------------------------------------ the game's own parts

  /** the game's functions for a day (looked up each time: a plugin may have hooked them since) */
  function parts() {
    const f = Object.fromEntries(NEEDED.map((n) => [n, league(n)]));
    const scale = ctx.game.get("league", "FACILITY_LEGACY_SCALE");
    const real = league("realMoney");
    const base = league("budgetForBaseline");
    const big = ctx.game.get("league", "BIG_ORGS") || {};
    /** @type {Set<number>|null} */ let friends = null;
    const isReal = (s) => (real ? !!real(s) : s.economy === "real");
    return {
      key: f.windowKey,
      window: f.transferWindow,
      transfer: (s, p, from, to, fee, seasons, wage) => {
        const tell = told(s, p, from, to);
        f.completeTransfer(s, p, from, to, fee, to ? seasons : 0, to ? wage : null, tell ? dayRand : null);
        if (tell) report(s, p, from, to, fee, wage);
      },
      manages: (s, t) => !!f.aiManages(s, t) && !(friends || (friends = theirs(s))).has(t.id),
      people,
      value: f.playerValue,
      wage: f.wageFor ? (s, p) => f.wageFor(p, s) : null,
      home: f.homeOf,
      block: f.residencyBlock,
      round: f.roundFee,
      roundWage: f.roundWage,
      // what a club of this strength begins with (the game's clubSize, from the strength we know already)
      size: (s, t, strength) => (base ? base(strength, isReal(s)) * (big[t.origName || t.name] || 1) : f.clubSize(s, t)),
      settling: f.justSigned,
      score: f.freeAgentScore,
      wages: f.teamWages,
      scale: (s) => (isReal(s) ? 1 : Number(scale) || 1),
      budget: (s, level) => (base ? base(level, isReal(s)) : 200000),
      big: (t) => !!(big[t.origName || t.name] || 0),
      own: ownClubs,
      parts: editorParts(),
    };
  }
  /** the players somebody real plays in a career together (the user aside), and their clubs */
  function people() {
    const tg = service("together");
    return tg && typeof tg.people === "function" ? safe("the people here", () => tg.people(), new Set()) : new Set();
  }
  function theirs(s) {
    const ids = people();
    return new Set(ids.size ? s.players.filter((p) => p && ids.has(p.id)).map((p) => p.teamId) : []);
  }
  /** organisations that are switched off for the whole world (world-plus: the legendary teams) */
  function unwanted() {
    const wp = service("world-plus");
    return wp && typeof wp.unwanted === "function" ? safe("switched off organisations", () => wp.unwanted(), new Set()) : new Set();
  }
  /** clubs somebody made or changed by hand (the editor, "My world", a world of the World editor): they stay */
  function ownClubs(s) {
    const wp = service("world-plus");
    const box = (((s.rlcCore || {}).plugins || {}).editor || {}).data || {};
    return (t) => {
      if ((t.rlcMade && !t.rlcOrg) || (box.originals && box.originals[t.id])) return true;
      const org = wp && typeof wp.orgProfile === "function" ? wp.orgProfile(t.name) : null;
      return org ? org.pack === "my-world" : !!(s.world && t.custom);
    };
  }
  /** what editor/clubs.js needs to close a club and to make one */
  function editorParts() {
    const transfer = league("completeTransfer"), make = league("makePlayer"), undraw = league("undrawEvent"), redraw = league("drawDueEvents");
    const wp = service("world-plus");
    const others = [service("tournaments"), service("events-engine")];
    return {
      max: Number(ctx.game.get("league", "ROSTER_MAX")) || 7,
      transfer: (s, p, from, to, seasons, wage) => transfer(s, p, from, to, 0, seasons, wage, null),
      lineup: league("autoLineup"),
      wageFor: league("wageFor"),
      manager: league("newClubManager"),
      make: make && (() => null), // (an organisation signs people of this career, never made-up ones)
      undraw: undraw && redraw ? undraw : null,
      redraw,
      crest: wp && wp.crest ? (t) => wp.crest(t) : null,
      qualifier: !!wp,
      busy: (s, id) => {
        for (const x of others) {
          const name = x && typeof x.clubBusy === "function" ? x.clubBusy(s, id) : null;
          if (name != null) return name;
        }
        return null;
      },
      gone: (s, id) => {
        if (others[0] && typeof others[0].clubGone === "function") others[0].clubGone(s, id);
      },
    };
  }

  // ------------------------------------------------------------------ news

  /** a move people hear about: in the user's region, of a strong player, or across regions */
  const told = (s, p, from, to) => !!to && (to.region === s.userRegion || (from && from.region === s.userRegion) || Number(p.rating) >= 80);
  const news = (s, x) => {
    const push = league("pushNews");
    if (push && dayRand) push(s, dayRand, { category: "transfer", ...x });
  };
  function report(s, p, from, to, fee, wage) {
    const tell = league("newsTransfer");
    if (from && tell) return tell(s, dayRand, p, from, to, fee, wage);
    news(s, { playerId: p.id, teamId: to.id, data: { kind: "free-agent" }, headline: ctx.t(TEXTS.signs, { club: to.name, name: p.name }), body: ctx.t(TEXTS.signsBody, { club: to.name, name: p.name, age: p.age }) });
  }
  const heard = (s, c) => c.team.region === s.userRegion || c.size >= 2;
  function reportOrg(s, c) {
    if (!heard(s, c)) return;
    const v = { org: c.team.name, club: c.from, names: c.team.playerIds.map((id) => (s.players.find((p) => p.id === id) || {}).name).filter(Boolean).slice(0, 3).join(", ") };
    const k = c.kind === "bought" ? "bought" : "closed";
    news(s, { teamId: c.team.id, data: { kind: "organisation" }, headline: ctx.t(TEXTS[k], v), body: ctx.t(TEXTS[k + "Body"], v) });
  }

  /** the summer in one mail: the menu has no page for the news */
  function mailOrgs(s, change) {
    const lines = change.filter((c) => heard(s, c)).map((c) => ctx.t(TEXTS[c.kind === "bought" ? "bought" : "closed"], { org: c.team.name, club: c.from }));
    if (lines.length) ctx.career.mail({ title: ctx.t(TEXTS.summer), body: lines.map((x) => `${x}.`).join("\n"), type: "news" }, s);
  }

  // ------------------------------------------------------------------ the world, as the market sees it

  /** @type {M.World|null} */ let world = null;
  /** the game's parts for that world: asked for every club of a list, so made once */
  let kit = null;
  const kitOf = (state) => (worldOf(state), kit || (kit = parts()));
  /** the game's chance generator of the running day */
  let dayRand = null;
  function worldOf(state) {
    if (!world || world.state !== state || world.date !== state.currentDate) {
      world = new M.World(state);
      // (a region that won or lost a Major place this season)
      world.pull = ctx.services.has("event-formats") && typeof ctx.services.get("event-formats").pull === "function" ? ctx.services.get("event-formats").pull(state) : null;
      kit = null;
    }
    return world;
  }
  const safe = (what, fn, or) => {
    try {
      return fn();
    } catch (e) {
      ctx.log.error(`${what}:`, e);
      return or;
    }
  };

  /** the game's AI is choosing a club or a player: moves to another region have to make sense */
  let guard = 0;
  function guarded(fn) {
    guard++;
    try {
      return fn();
    } finally {
      guard--;
    }
  }

  function marketDay(state, rand) {
    const data = store.get(state);
    if (Number(String(state.currentDate).slice(8)) % 7 === 0) world = null, M.order(worldOf(state));
    if (M.quiet(data, league("windowKey")(state))) return;
    dayRand = rand;
    try {
      const g = parts();
      world = null; // the day's matches and training are in it
      const w = worldOf(state);
      const kind = g.window(state).kind;
      // the summer begins in the off-season or, when the World Championship was the season's last day, in the pre-season
      const year = kind === "off-season" ? state.season : kind === "pre-season" ? state.season - 1 : 0;
      if (year > 0 && data.win !== g.key(state) && data.year !== year) {
        data.year = year;
        const how = M.moods(w);
        const n = books.extend(w, g, how);
        const change = ctx.settings.get("orgs", state) !== false && data.seen && !road(state) ? safe("new organisations", () => orgs.summer(w, data, { ...g, without: unwanted() }, how, rand), []) : [];
        for (const c of change) {
          ctx.log.info(`organisation: ${c.team.name} (${c.team.region}, size ${c.size}) for ${c.from}, ${c.kind}`);
          reportOrg(state, c);
        }
        mailOrgs(state, change);
        if (n) ctx.log.debug(`${n} contracts made longer`);
      }
      M.day(w, data, g, rand);
    } finally {
      dayRand = null;
    }
  }

  // ------------------------------------------------------------------ hooks

  const around = (id, fn) => {
    if (ctx.hooks.has(id)) ctx.hooks.around(id, fn);
    else ctx.log.warn(`game part not found: ${id}`);
  };
  // a club that ended is nobody's to manage (the editor's plugin says the same; it may be off)
  around("league:aiManages", (next, state, t, ...rest) => (t && t.rlcClosed ? false : next(state, t, ...rest)));
  around("league:maybeAiTransfer", (next, state, rand, ...rest) => {
    if (!on(state)) return next(state, rand, ...rest);
    const out = guarded(() => next(state, rand, ...rest));
    safe("the market's day", () => marketDay(state, rand));
    return out;
  });
  around("league:resolveTransferRequests", (next, state, ...rest) => (on(state) ? guarded(() => next(state, ...rest)) : next(state, ...rest)));
  around("league:residencyBlock", (next, state, club, p, ...rest) => {
    const block = next(state, club, p, ...rest);
    // a club that ended signs nobody, whoever asks (a bid for the user's player, a legend's comeback)
    if (!block && club && club.rlcClosed && p) return { home: null, region: club.rlcClosed.region || "", imports: [] };
    if (block || !guard || !club || !p || p.isUser) return block;
    if (safe("a move abroad", () => M.wouldGo(worldOf(state), kitOf(state), p, club), "home")) return block;
    return { home: league("homeOf")(state, p), region: club.region, imports: [] };
  });
  around("league:bestFreeAgent", (next, state, club, top, ...rest) => {
    if (!club || !on(state) || !league("aiManages")(state, club) || club.id === state.userTeamId) return next(state, club, top, ...rest);
    return safe("a free agent", () => M.freeAgentFor(worldOf(state), kitOf(state), club, top == null ? null : top), null);
  });
  around("league:completeTransfer", (next, state, p, from, to, fee, ...rest) => {
    const out = next(state, p, from, to, fee, ...rest);
    if (state && state.rlcCore && store.has(state)) books.fee(store.get(state), from, to, Number(fee) || 0);
    if (world && world.state === state) world.touch(from, to);
    return out;
  });
  around("league:processWages", (next, state, ...rest) => {
    const out = next(state, ...rest);
    // (it answers null on every day but the first of a month)
    if (out !== null && on(state)) safe("the owners' money", () => books.cover(state, parts()));
    return out;
  });
  around("league:startSeasonEvents", (next, state, ...rest) => {
    if (state && store.has(state) && store.get(state).ended) safe("the points of clubs that ended", () => orgs.newSeason(state, store.get(state)));
    return next(state, ...rest);
  });
  around("league:startNextSeason", (next, state, rand, ...rest) => {
    const lively = on(state);
    world = null;
    const was = state.season;
    const out = next(state, rand, ...rest);
    if (state.season === was) return out;
    // the game gives every club of its list a budget, the ones that ended too
    for (const t of state.teams) if (t && t.rlcClosed) t.budget = t.wageBudget = 0;
    if (!lively) return out;
    world = null;
    dayRand = rand;
    safe("the summer's money", () => {
      const own = state.teams.find((t) => t && t.id === state.userTeamId);
      for (const b of books.summer(worldOf(state), store.get(state), parts())) if (own && b.team.region === own.region && b.level >= 2) news(state, { teamId: b.team.id, data: { kind: "building" }, headline: ctx.t(TEXTS.built, { club: b.team.name }), body: ctx.t(TEXTS.builtBody, { club: b.team.name }) });
    });
    safe("the players' list", () => M.order(worldOf(state)));
    dayRand = null;
    return out;
  });
  ctx.events.on("game:career-closed", () => (world = null));

  // a career that begins now is lively from its first day; every other one is asked when it opens
  if (ctx.hooks.has("engine:generateLeague"))
    ctx.hooks.after(
      "engine:generateLeague",
      (state, args) => {
        if (isCareer(state) && !(args[0] && args[0].historical)) safe("a new career", () => (store.get(state).born = true));
      },
      { anyCareer: true }
    );
  else ctx.log.warn("game part not found: engine:generateLeague (new careers begin with the market as before)");
  const open = (state) => safe("a running career", () => meet(state));
  ctx.events.on("game:career-loaded", ({ state }) => open(state));
  open(ctx.game.state());
};
