// @ts-check
"use strict";

/**
 * Mutators for fun matches (main process).
 *
 * Chosen in this plugin's settings, off by default. They only ever apply to Kick Off, to a showmatch, to a creator's challenge (which brings its own) and to a tournament
 * the user hosts (rules.js, kindOf); ranked, 6Mans, the RLCS and every other match of the career never see them.
 *
 *  - When a match starts, its set is written on the fixture (fx.rlcMutators) and stays for the whole series, whatever is
 *    changed in the settings meanwhile. A hosted tournament has its set from the day it is announced, for all its matches
 *    (tournaments/main.js asks chosen("cup")), so nobody wins half a cup by other rules.
 *  - Alone: the hub hands a match file to RLBot's starter (main:launchBotMatch, each game of a series anew). For a fun match
 *    the file gets our fields and rlbot/fun_match.py runs in place of the hub's start_match.py, which it calls itself.
 *  - With friends (a hosted tournament's matches): coop/career-play.js asks tagsFor(fx), and our BakkesMod plugin opens the
 *    lobby with them. The host decides; the friends' hubs get the list with the invitation to the match.
 *  - The length goes the way every length goes: fx.rlcMinutes, career-settings.
 *  - Unlimited jumps: Rocket League gives them back at every kickoff, so our plugin holds them on ("mutators" command).
 *  - Nothing of it counts: the players' numbers go into a sink (as for a showmatch), no form, no rating progress, no season
 *    goals; records and region stats skip a fixture with a `mode`. A showmatch with mutators settles nothing (rivals), a
 *    tournament with them gives no title (tournaments).
 */

const fs = require("fs");
const path = require("path");
const R = require("./rules");

const SCRIPT = path.join(__dirname, "rlbot", "fun_match.py");
/** the setting that lets a kind of match have them */
const WHERE = /** @type {const} */ ({ kickoff: "inKickoff", show: "inShow", cup: "inCups" });
const OUTER = 5000; // before everybody else around the same game part

module.exports = function activate(/** @type {any} */ ctx) {
  const log = ctx.log;
  const any = { anyCareer: true };
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ fallback) => {
    try {
      return f();
    } catch (e) {
      log.warn(`${what}:`, e);
      return fallback;
    }
  };

  /** the set chosen in the settings for a kind of match, null: a normal one @param {"kickoff"|"show"|"cup"} kind */
  function chosen(kind) {
    if (ctx.settings.get("on") !== true || !WHERE[kind] || ctx.settings.get(WHERE[kind]) === false) return null;
    return R.clean(Object.fromEntries(R.RULES.map((r) => [r.key, ctx.settings.get(r.key)])));
  }

  const fixtureOf = (/** @type {any} */ state, /** @type {any} */ id) => (state && Array.isArray(state.fixtures) && id != null ? state.fixtures.find((/** @type {any} */ f) => f && String(f.id) === String(id)) || null : null);
  const say = (/** @type {any} */ set) => R.namesOf(set).map((n) => n.en).join(", ");

  // ------------------------------------------------------------------ the start of a match

  /** the fixture gets its rules as its first game starts; a series under way keeps what it has */
  function stamp(/** @type {any} */ state, /** @type {any} */ fx) {
    const kind = R.kindOf(state, fx);
    if (!kind) {
      if (fx && fx.rlcMutators) unstamp(fx);
      return null;
    }
    if ((fx.games || []).length) return R.setOf(fx);
    const set = kind === "challenge" ? R.clean(fx.rlcChallenge.set) : kind === "cup" ? R.clean(fx.rlcEvent.mutators) : chosen(kind);
    unstamp(fx);
    if (!set) return null;
    fx.rlcMutators = set;
    const minutes = R.minutesOf(set);
    if (minutes) {
      fx.rlcMutatorsFrom = { minutes: fx.rlcMinutes || null, length: fx.matchLength || null };
      fx.rlcMinutes = minutes;
      // (career-settings leaves the length of a Kick Off match alone from 5 minutes on)
      if (kind === "kickoff") fx.matchLength = minutes >= 20 ? "TwentyMinutes" : minutes >= 10 ? "TenMinutes" : "FiveMinutes";
    }
    log.info(`fixture ${fx.id} (${kind}) with mutators: ${say(set)}; it does not count`);
    return set;
  }
  /** a match that was given up is started again, maybe by other rules: first back to how it came */
  function unstamp(/** @type {any} */ fx) {
    const was = fx.rlcMutatorsFrom;
    if (was) {
      if (was.minutes) fx.rlcMinutes = was.minutes;
      else delete fx.rlcMinutes;
      if (was.length) fx.matchLength = was.length;
      else delete fx.matchLength;
    }
    delete fx.rlcMutatorsFrom;
    delete fx.rlcMutators;
  }

  let jumps = false;
  /** our BakkesMod plugin: does everybody keep unlimited jumps in this match? Said again for every game */
  function tellPlugin(/** @type {any} */ fx, /** @type {any} */ set) {
    const want = !!(set && set.jumps);
    if (!want && !jumps) return;
    const bm = ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null;
    if (bm && typeof bm.send === "function") safe("bm", () => bm.send("mutators", { match: (fx && fx.id) || 0, jumps: want }), false);
    jumps = want;
  }

  // the match is over or was called off (the game says "finished" as soon as one is started, too: then it is pending)
  ctx.events.on("game:match-finished", (/** @type {any} */ e) => {
    const state = (e && e.state) || ctx.game.state();
    if (jumps && !(state && state.pendingMatch != null)) tellPlugin(null, null);
  });

  if (ctx.hooks.has("main:playMatch")) {
    // first of all: career-settings reads the length off the fixture as the match starts
    ctx.hooks.before(
      "main:playMatch",
      (/** @type {any} */ id) => {
        const state = ctx.game.state();
        const fx = fixtureOf(state, id);
        tellPlugin(fx, safe("match start", () => stamp(state, fx), null));
      },
      { ...any, priority: 1e6 + 1 }
    );
  } else log.warn("main:playMatch not found: no mutators in this version of the game");

  // every game of a match alone goes through here, also the next one of a series and a restart
  if (ctx.hooks.has("main:launchBotMatch")) {
    ctx.hooks.around(
      "main:launchBotMatch",
      (/** @type {Function} */ next, /** @type {any} */ file, /** @type {any[]} */ ...rest) => {
        const state = ctx.game.state();
        const fx = fixtureOf(state, state && state.pendingMatch);
        const set = fx && R.kindOf(state, fx) ? R.setOf(fx) : null;
        safe("jumps", () => tellPlugin(fx, set), null);
        const paths = ctx.game.get("main", "paths");
        const ready = safe("match file", () => dress(file, set, paths), false);
        if (!ready) return next(file, ...rest);
        // the starter is read as the call begins, before its first wait: the hub's own is back right after
        const own = paths.startMatch;
        paths.startMatch = SCRIPT;
        try {
          return next(file, ...rest);
        } finally {
          paths.startMatch = own;
        }
      },
      any
    );
  } else log.warn("main:launchBotMatch not found: no mutators in a match alone");

  /** our fields into the match file (or out of it: the hub uses one file for all); true: our starter is needed */
  function dress(/** @type {any} */ file, /** @type {any} */ set, /** @type {any} */ paths) {
    const flat = R.flatOf(set);
    const wanted = Object.keys(flat).length > 0 && !!(paths && typeof paths.startMatch === "string") && fs.existsSync(SCRIPT);
    if (Object.keys(flat).length && !wanted) log.warn("the hub's match starter was not found: this match is played without mutators");
    const spec = JSON.parse(fs.readFileSync(String(file), "utf8"));
    if (!wanted && !spec.rlcMutators) return false;
    delete spec.rlcMutators;
    delete spec.rlcRlbotDir;
    if (wanted) Object.assign(spec, { rlcMutators: flat, rlcRlbotDir: path.dirname(paths.startMatch) });
    fs.writeFileSync(String(file), JSON.stringify(spec, null, 1));
    return wanted;
  }

  // ------------------------------------------------------------------ it does not count

  /** the fixture that is being counted right now, when it is one of ours */
  let counting = 0;
  // (a showmatch keeps its own sink, the rivals plugin's: around ours or inside it, the numbers never arrive)
  const fun = (/** @type {any} */ fx) => !!R.setOf(fx) && !fx.kickoff;
  if (ctx.hooks.has("league:withIntlStats")) {
    ctx.hooks.around(
      "league:withIntlStats",
      (/** @type {Function} */ next, /** @type {any} */ state, /** @type {any} */ fx, /** @type {any} */ lineups, /** @type {Function} */ run, /** @type {any[]} */ ...rest) => {
        if (!fun(fx)) return next(state, fx, lineups, run, ...rest);
        const ids = new Set([].concat(...(lineups || [])));
        const kept = (state.players || []).filter((/** @type {any} */ p) => p && ids.has(/** @type {never} */ (p.id))).map((/** @type {any} */ p) => [p, p.season]);
        for (const [p] of kept) p.season = { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 };
        counting++;
        try {
          return next(state, fx, lineups, run, ...rest);
        } finally {
          counting--;
          for (const [p, season] of kept) p.season = season;
        }
      },
      any
    );
    // wins, losses and form; the user's rating progress; the season's goals (they read the numbers that are in the sink)
    for (const id of ["league:applySeriesResult", "league:adjustUserStrength", "league:settleObjectives"])
      if (ctx.hooks.has(id)) ctx.hooks.around(id, (/** @type {Function} */ next, /** @type {any[]} */ ...args) => (counting > 0 ? undefined : next(...args)), { ...any, priority: OUTER });
      else log.warn(`${id} not found: a tournament with mutators moves it`);
  } else log.warn("league:withIntlStats not found: a tournament with mutators counts in the players' numbers");
  /** can a tournament be kept out of the numbers in this version of the game? */
  const canCup = ctx.hooks.has("league:withIntlStats") && ctx.hooks.has("main:launchBotMatch");

  // ------------------------------------------------------------------ for the others

  const names = (/** @type {any} */ set) => R.namesOf(set).map((n) => ctx.t(n));

  ctx.services.provide("mutators", {
    /** the set a new match of this kind would get ("kickoff", "show", "cup"), null: a normal one */
    chosen: (/** @type {"kickoff"|"show"|"cup"} */ kind) => (kind === "cup" && !canCup ? null : chosen(kind)),
    /** the set a fixture is played by, null: a normal match */
    of: (/** @type {any} */ fx) => R.setOf(fx),
    /** the game tags of a set (a private match with friends has no fixture) */
    tagsOf: (/** @type {any} */ set) => R.tagsOf(R.clean(set)) || "",
    /** the game tags for a lobby with friends, "" for a normal match (and for every match that must be one) */
    tagsFor: (/** @type {any} */ state, /** @type {any} */ fx) => (R.kindOf(state, fx) ? R.tagsOf(R.setOf(fx)) : ""),
    /** what a friend's hub sends or got, made safe */
    clean: (/** @type {any} */ set) => R.clean(set),
    /** the names in the hub's language */
    names,
  });

  /** what the next Kick Off, showmatch and tournament would be played by (the window's lines) */
  // (also during a match: after a crash in one the window starts with it still running, and Kick Off said "none")
  ctx.actions.register("chosen", () => Object.fromEntries(/** @type {const} */ (["kickoff", "show", "cup"]).map((k) => [k, R.namesOf(k === "cup" && !canCup ? null : chosen(k))])), { duringMatch: true });
};
