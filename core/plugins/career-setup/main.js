"use strict";

/**
 * Career setup (main process): a new career set up in steps, like a sports game's career setup.
 *
 * The game's own new-career screens stay (mode, world, region and club, the start form); this plugin leads through
 * them (a step bar, ui.js), lets you make your own team on the club step (your friends and you: an org of "My
 * world", world-plus), and puts the most important career settings on the start step, beside the game's own:
 *
 *   calendar        the season calendar (tournaments: realistic, denser with more events, or only the RLCS)
 *   money           normal or easy (tournaments)
 *   startMoney      a start budget once, on top (career-settings)
 *   rosterLock      no transfers before the first split is over (career-settings "firstSplitLock")
 *   matchLength     how long a career match lasts (career-settings)
 *   humanBots       weaker bots play like people (bot-tuning; every career)
 *   items           everything in the garage, or an inventory of your own (inventory)
 *   rtpHype         Road to Pro: the start strength, what the scouts expect of you (road-to-pro standing.js)
 *   roadToPro       a player career starts without a club, as a free agent (road-to-pro)
 *   creatorPath     the path as a creator beside it; creatorOnly: nothing but that, no offers as a player (creator-path)
 *
 * The choices wait here ("pending") from the start button until the game makes the career (engine:generateLeague),
 * then go to the plugins that own them, once. A career made without the setup changes nothing.
 */

const SETTINGS = {
  calendar: ["realistic", "advanced", "off"],
  money: ["normal", "easy"],
  startMoney: [0, 25000, 100000, 250000],
  rosterLock: [false, true],
  matchLength: [3, 4, 5, 10],
  humanBots: [true, false],
  rlBots: ["off", "gold", "platinum", "diamond"],
  items: ["all", "own"],
  roadToPro: [false, true],
  creatorPath: [false, true],
  creatorOnly: [false, true],
  titlesLock: [false, true],
  rtpHype: [0, ...Array.from({ length: 43 }, (_, i) => 50 + i)], // the start strength: 0 "Unranked", 50 to 92
  rtpPacing: ["realistic", "fast"],
  rtpAge: [13, 14, 15],
  rtpSubRegion: ["UK", "France", "CIS", "DACH", "Iberia", "Nordics", "US-East", "US-West", "Canada", "Mexico", "Brazil", "Argentina", "Chile", "Saudi Arabia", "UAE", "Egypt", "Australia", "New Zealand", "Japan", "Korea", "SEA", "South Africa", "Kenya", "Nigeria"],
};
const PENDING_MS = 10 * 60 * 1000;
const P = require("./profiles");

/** the choices as they may be: anything unknown is left out (the plugins keep their own defaults) */
function clean(q) {
  const out = {};
  for (const [k, allowed] of Object.entries(SETTINGS)) {
    if (!q || q[k] === undefined) continue;
    const v = typeof allowed[0] === "number" ? Number(q[k]) : typeof allowed[0] === "boolean" ? q[k] === true || q[k] === "true" : String(q[k]);
    if (allowed.includes(v)) out[k] = v;
  }
  for (const mk of ["rtpMmr1", "rtpMmr2", "rtpMmr3"]) {
    if (q && Number.isFinite(Number(q[mk]))) {
      out[mk] = Math.max(0, Math.min(2800, Math.round(Number(q[mk]))));
    }
  }
  return out;
}

/** a team of your own as the setup form sends it, for world-plus ("My world") */
function teamInput(q) {
  const players = (Array.isArray(q && q.players) ? q.players : [])
    .map((p) => ({ handle: String((p && p.name) || "").trim().slice(0, 24), rating: Math.max(40, Math.min(99, Math.round(Number(p && p.rating) || 70))), new: true }))
    .filter((p) => p.handle);
  return {
    name: String((q && q.name) || "").trim().slice(0, 32),
    tag: String((q && q.tag) || "").trim().slice(0, 4),
    region: String((q && q.region) || "").toLowerCase(),
    colors: Array.isArray(q && q.colors) ? q.colors.slice(0, 2) : [],
    roster: players,
  };
}

/** where RL Career Hub itself is downloaded (its own releases; the installer names the same page) */
const HUB_PAGE = "https://github.com/Elekid123/RLCareerHub-releases/releases/latest";

module.exports = function activate(ctx) {
  const log = ctx.log;
  let pending = null; // { at, settings, profile, carry }

  // ---------------------------------------------------------------- profiles: who one was in another career (profiles.js)

  /** which profile a career belongs to: { id } */
  const mine = ctx.store && ctx.store.define ? ctx.store.define({ version: 1, defaults: () => ({ id: "" }) }) : null;
  const profiles = () => (ctx.data ? P.read(ctx.data.get().profiles) : []);
  const keep = (/** @type {any[]} */ list) => {
    ctx.data.get().profiles = list;
    ctx.data.save();
  };
  const seen = () => profiles().map(({ looks, ...p }) => ({ ...p, presets: P.worth(looks) ? looks.presets.length : 0 }));
  ctx.actions.register("profiles", seen, { duringMatch: true });
  /** a new career begins: who it is, and the garage of the profile that was picked. What was done, for the log */
  function begin(/** @type {any} */ state, /** @type {any} */ profile, /** @type {string} */ from) {
    const done = [];
    const p = P.clean(profile);
    const old = from ? profiles().find((x) => x.id === String(from)) : null;
    const looks = old && P.worth(old.looks) ? JSON.parse(JSON.stringify(old.looks)) : null;
    try {
      if (p && ctx.data && mine) {
        keep(P.put(profiles(), p, Date.now()));
        mine.set(state, { id: p.id });
        done.push("profile");
      }
      const car = looks && svc("car-looks");
      if (car) done.push(`${car.carry(state, looks)} preset(s)`);
    } catch (e) {
      log.warn("career setup: the profile did not reach the new career:", e);
    }
    return done;
  }
  if (ctx.services && typeof ctx.services.provide === "function") ctx.services.provide("career-profiles", { list: seen, begin });
  ctx.actions.register("profileForget", (/** @type {any} */ q) => {
    const all = profiles();
    keep(all.filter((p) => p.id !== String(q && q.id)));
    return { ok: true };
  });
  /** the player of a career that was there before there were profiles */
  const fromCareer = (/** @type {any} */ state) => {
    const u = state && state.mode === "player" && !state.kickoff ? (state.players || []).find((/** @type {any} */ p) => p && p.id === state.userPlayerId && p.isUser) : null;
    return u ? { kind: "player", name: u.name, pronoun: state.pronoun, nation: u.nation, age: null, rating: null } : null;
  };
  if (ctx.data && ctx.events)
    ctx.events.on("car-presets:kept", (/** @type {any} */ { state, looks }) => {
      try {
        if (!mine || !P.worth(looks)) return;
        const id = (mine.get(state) || {}).id;
        const p = id ? profiles().find((x) => x.id === id) : fromCareer(state);
        // (one that was removed does not come back by itself)
        if (!p || (id && JSON.stringify(p.looks) === JSON.stringify(looks))) return;
        const list = P.put(profiles(), { ...p, looks }, Date.now());
        keep(list);
        if (!id && list[0]) mine.set(state, { id: list[0].id });
      } catch (e) {
        log.warn("career setup: the profile was not kept:", e);
      }
    });

  const svc = (id) => (ctx.services.has(id) ? ctx.services.get(id) : null);

  ctx.actions.register("pending", (q) => {
    pending = { at: Date.now(), settings: clean(q), profile: q && q.profile, carry: String((q && q.carry) || "") };
    log.info(`career setup: waiting for the new career (${Object.entries(pending.settings).map(([k, v]) => `${k} ${v}`).join(", ") || "nothing"})`);
    return { ok: true, settings: pending.settings };
  });
  ctx.actions.register("forget", () => {
    pending = null;
    return { ok: true };
  });
  /** the game is too old for the player career (ui.js): its download page, in the player's own browser */
  ctx.actions.register("hubPage", async () => {
    try {
      const { shell } = require("electron");
      await shell.openExternal(HUB_PAGE);
      return { ok: true, url: HUB_PAGE };
    } catch (e) {
      log.warn("career setup: the download page did not open:", e);
      return { ok: false, url: HUB_PAGE };
    }
  });
  /** what each difficulty plays like (bot-tuning: the rank of the bots, an estimate) */
  ctx.actions.register("ranks", () => {
    const b = svc("bot-ranks");
    try {
      return { ok: true, list: b && typeof b.difficultyRanks === "function" ? b.difficultyRanks(null) : [], humanBots: b && typeof b.humanBots === "function" ? b.humanBots() : true };
    } catch (e) {
      return { ok: false, list: [] };
    }
  });
  /** a team of your own: an org of "My world" (world-plus) with your friends (and you, in a manager career) */
  ctx.actions.register("saveTeam", (q) => {
    const w = svc("world-plus");
    if (!w || typeof w.saveOwnOrg !== "function") return { ok: false, error: "world-plus", message: { de: "Dafür braucht es das Plugin «World plus».", en: "This needs the \"World plus\" plugin." } };
    const input = teamInput(q);
    const r = w.saveOwnOrg(input);
    if (r && r.ok !== false) log.info(`career setup: own team "${input.name}" (${input.region}, ${input.roster.length} players)`);
    return r && r.ok === false ? r : { ok: true, name: input.name, region: input.region };
  });

  // the new career: the choices go to the plugins that own them, once
  if (ctx.hooks.has("engine:generateLeague")) {
    ctx.hooks.around(
      "engine:generateLeague",
      (next, ...args) => {
        const state = next(...args);
        if (!pending || Date.now() - pending.at > PENDING_MS || !state || typeof state !== "object") return state;
        const { settings: s, profile, carry } = pending;
        pending = null;
        const done = [];
        const call = (id, fn, arg, label) => {
          const x = svc(id);
          if (!x || typeof x[fn] !== "function") return;
          try {
            x[fn](...arg);
            done.push(label);
          } catch (e) {
            log.warn(`career setup: ${label} not set:`, e);
          }
        };
        if (s.calendar || s.money) call("tournaments", "configureNew", [state, { circuit: s.calendar, money: s.money }], "calendar and money");
        if (s.rosterLock !== undefined || s.matchLength || s.startMoney) call("career-settings", "configureNew", [state, { firstSplitLock: s.rosterLock, matchLength: s.matchLength, startMoney: s.startMoney }], "career settings");
        if (s.humanBots !== undefined) call("bot-ranks", "setHumanBots", [s.humanBots], "bots");
        if (s.rlBots !== undefined) call("bot-ranks", "setRlBots", [s.rlBots], "Rocket League's bots");
        if (s.items === "own") call("inventory", "configureNew", [state, { mode: s.items }], "inventory");
        done.push(...begin(state, profile, carry));
        // a player career that starts without a club (road-to-pro): last, once the rest of the career is set
        if (s.roadToPro === true) {
          call(
            "road-to-pro",
            "armNew",
            [state, { age: s.rtpAge, pacingMode: s.rtpPacing, subRegion: s.rtpSubRegion, mmr1: s.rtpMmr1, mmr2: s.rtpMmr2, mmr3: s.rtpMmr3, hype: s.rtpHype, creator: s.creatorOnly === true }],
            "road to pro"
          );
        }
        if (s.titlesLock === true) call("titles", "configureNew", [state, { locked: true }], "titles");
        // the path as a creator beside it (creator-path); its channels are there on the first day
        if (s.creatorPath === true || s.creatorOnly === true) call("creator-path", "configureNew", [state, { only: s.creatorOnly === true }], "creator path");
        log.info(`career setup: the new career took ${done.join(", ") || "nothing"}`);
        return state;
      },
      { anyCareer: true, priority: 10 }
    );
  } else log.warn("engine:generateLeague not found: the setup's settings do not reach a new career");

  return {};
};

module.exports.clean = clean;
module.exports.teamInput = teamInput;
module.exports.SETTINGS = SETTINGS;
