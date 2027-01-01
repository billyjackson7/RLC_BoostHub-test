// @ts-check
"use strict";

const M = require("./model");

/**
 * Player attributes (main process): the service "attributes" for every other plugin, what a player trained, and the
 * effect in simulated games. In a match the Bots plugin asks forMatch() (bot-tuning, relay/attrs.py).
 *
 * Simulated games. The game draws the goals of both sides from their strength, then the scorers and assists by rating,
 * and gives everybody the same saves. With the attributes
 *   - OFF (and a little MEC) decide who scores, PAS who assists, DEF who saves: the totals stay the game's,
 *   - OFF, MEC and PAS open a game, DEF, DEM and COM close it (opening): more or fewer goals for both sides. The six
 *     offsets add up to zero, so the ratio of the two sides' goals stays exactly what the overalls make it.
 *
 * Values set by hand (edit): kept on the player (model.js, EDITED), so everything above reads them like any others. The
 * editor plugin sets them in a career, the World editor in a world file: from there they get onto the players of a new
 * career, or of a Kick Off, when its league is made.
 */
/** @param {any} ctx */
module.exports = function activate(ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ grown: {} }) });
  const warned = new Set();
  function safe(/** @type {string} */ what, /** @type {() => any} */ run, /** @type {any} */ fallback) {
    try {
      return run();
    } catch (e) {
      if (!warned.has(what)) {
        warned.add(what);
        ctx.log.warn(`${what}: ${(e && /** @type {any} */ (e).message) || e}`);
      }
      return fallback;
    }
  }
  const on = (/** @type {string} */ key) => ctx.settings.get(key) !== false;

  /** the game's player-bots module: a player's playstyle, whatever bot system the career is on */
  let bots = /** @type {any} */ (undefined);
  function styleOf(/** @type {any} */ player) {
    if (bots === undefined) {
      bots = safe("playstyles", () => {
        const req = ctx.game.get("main", "require");
        const m = typeof req === "function" ? req("./setup/player-bots") : null;
        return m && typeof m.playstyleFor === "function" ? m : null;
      }, null);
    }
    return bots ? safe("playstyle", () => bots.playstyleFor(player), null) : null;
  }

  // the league the user is measured against: worked out again when the day or the number of games changes
  let table = /** @type {{ key: string, table: any } | null} */ (null);
  function tableOf(/** @type {any} */ state) {
    const list = state.players || [];
    let games = 0;
    for (const p of list) games += (p && p.season && p.season.games) || 0;
    const key = `${state.currentDate}|${list.length}|${games}`;
    if (!table || table.key !== key) table = { key, table: M.leagueTable(list) };
    return table.table;
  }
  const isUser = (/** @type {any} */ state, /** @type {any} */ p) => !!p && (p.isUser === true || (!!state && state.userPlayerId != null && p.id === state.userPlayerId));
  const grownOf = (/** @type {any} */ state) => (state ? safe("store", () => store.get(state).grown, null) : null) || {};

  function shape(/** @type {any} */ player, /** @type {any} */ s) {
    const state = s || ctx.game.state();
    const user = isUser(state, player);
    return M.shapeOf(player, { style: user ? null : styleOf(player), grown: grownOf(state)[player.id], user, table: user && state ? tableOf(state) : null });
  }
  // a simulated season asks for the same players again and again
  let memo = /** @type {{ state: any, day: any, by: Map<any, any> }} */ ({ state: null, day: null, by: new Map() });
  function cached(/** @type {any} */ state, /** @type {any} */ id) {
    if (memo.state !== state || memo.day !== state.currentDate) memo = { state, day: state.currentDate, by: new Map() };
    let v = memo.by.get(id);
    if (!v) {
      const p = (state.players || []).find((/** @type {any} */ x) => x && x.id === id);
      v = p ? shape(p, state) : Object.fromEntries(M.KEYS.map((k) => [k, 0]));
      memo.by.set(id, v);
    }
    return v;
  }

  ctx.services.provide("attributes", {
    KEYS: M.KEYS,
    shape,
    values: (/** @type {any} */ player, /** @type {any} */ state) => M.valuesOf(player.rating, shape(player, state)),
    /** the offsets a player's bot plays with, or null (switched off; the user's own car has no bot) */
    forMatch: (/** @type {any} */ player) => {
      const state = ctx.game.state();
      return !player || !on("matches") || isUser(state, player) ? null : safe("match", () => shape(player, state), null);
    },
    /** he trained one value (a key, or a playstyle: its strongest value); his overall stays as it is */
    grow: (/** @type {any} */ state, /** @type {any} */ id, /** @type {string} */ what, /** @type {number} */ by) => {
      const key = M.KEYS.includes(what) ? what : M.mainOf(what);
      if (!state || id == null || !key) return false;
      const data = store.get(state);
      if (!data.grown) data.grown = {};
      const was = (data.grown[id] || {})[key] || 0;
      data.grown[id] = M.grow(data.grown[id], key, by);
      // values set by hand go on growing from where they were set
      const p = (state.players || []).find((/** @type {any} */ x) => x && x.id === id);
      const own = p && M.clean(p[M.EDITED]);
      if (own) p[M.EDITED] = M.clean({ ...own, [key]: own[key] + (data.grown[id][key] || 0) - was });
      memo.state = null;
      return key;
    },
    /** a career of a recorded season made from a world of the user's (plugin "historical"): its players' values */
    fromWorld,
    /** for the editor: a player's six offsets, and whether they were set by hand */
    view: (/** @type {any} */ player) => ({ shape: shape(player), edited: !!M.clean(player && player[M.EDITED]) }),
    /** sets a player's values by hand ({ off: 3, ... }), or puts them back to normal (null); false: not six numbers */
    edit: (/** @type {any} */ player, /** @type {any} */ values) => {
      if (!player) return false;
      const own = values == null ? null : M.clean(values);
      if (values != null && !own) return false;
      if (own) player[M.EDITED] = own;
      else delete player[M.EDITED];
      memo.state = null;
      return true;
    },
  });

  // a player got another playstyle (plugin "playstyles"): his values are worked out from it
  ctx.events.on("playstyles:changed", () => (memo.state = null));

  // ------------------------------------------------------------------ the World editor (outside of any career)

  const any = { anyCareer: true };
  /** an overall set by hand @param {any} p @param {number} n */
  function rate(p, n) {
    if (p.rating === n) return;
    p.rating = p.ratingExact = n;
    p.potential = Math.max(p.potential || 0, n);
    const wage = ctx.game.get("league", "wageFor");
    if (typeof wage === "function") p.wage = wage(p);
  }
  /** what a world says about its players, put on those of a new career @param {any} state @param {any} real the league it was made from */
  function fromWorld(state, real) {
    const own = real && real[M.EDITED];
    const overall = real && real[M.RATED];
    if (own || overall)
      safe("new league", () => {
        for (const p of state.players || []) {
          const k = p && !isUser(state, p) ? M.nameKey(p.name) : "";
          const v = k && own && Object.hasOwn(own, k) ? M.clean(own[k]) : null;
          if (v) p[M.EDITED] = v;
          if (k && overall && Object.hasOwn(overall, k) && !p.historyKey && !p.historyOwn) rate(p, overall[k]);
        }
      }, null);
  }
  /** the playstyle of somebody in the World editor: what his values are worked out from there */
  ctx.actions.register("style", (/** @type {any} */ q) => (q && q.name ? styleOf({ name: String(q.name), custom: !!q.made, bot: q.bot || undefined }) : null));
  if (["world:checkWorld", "world:applyWorld", "engine:generateLeague"].every((id) => ctx.hooks.has(id))) {
    // the game builds a world again from the fields it knows, whenever one is opened, saved, sent or read
    ctx.hooks.around("world:checkWorld", (/** @type {Function} */ next, /** @type {any} */ world, /** @type {any[]} */ ...rest) => {
      const out = next(world, ...rest);
      const overall = world && out && out.world && M.overallOf(world[M.OVERALL]);
      if (overall) out.world[M.OVERALL] = overall;
      if (!world || !world[M.WORLD] || !out || !out.world) return out;
      const own = safe("world", () => M.worldOf(world[M.WORLD], new Set((out.world.players || []).map((/** @type {any} */ p) => p.id))), null);
      if (own) out.world[M.WORLD] = own;
      return out;
    }, any);
    // the list of worlds says that one has some
    if (ctx.hooks.has("world:summary")) ctx.hooks.around("world:summary", (/** @type {Function} */ next, /** @type {any} */ world, /** @type {any[]} */ ...rest) => {
      const n = Object.keys((world && world[M.WORLD]) || {}).length;
      const k = Object.keys((world && world[M.OVERALL]) || {}).length;
      return n || k ? { ...next(world, ...rest), ...(n ? { [M.WORLD]: n } : {}), ...(k ? { [M.OVERALL]: k } : {}) } : next(world, ...rest);
    }, any);
    ctx.hooks.around("world:applyWorld", (/** @type {Function} */ next, /** @type {any} */ real, /** @type {any} */ world, /** @type {any[]} */ ...rest) => {
      const out = next(real, world, ...rest);
      const own = world && world[M.WORLD];
      if (own && out) {
        const names = new Map((world.players || []).map((/** @type {any} */ p) => ["c:" + p.id, M.nameKey(p.name)]));
        out[M.EDITED] = Object.fromEntries(Object.entries(own).map(([k, v]) => [names.get(k) || k, v]));
      }
      const overall = out && M.overallOf(world && world[M.OVERALL]);
      if (overall) {
        out[M.RATED] = overall;
        // (a player with numbers of his own gets the new one; one of the game's gets it as he is made, below)
        for (const p of [...(out.regions || []).flatMap((/** @type {any} */ r) => (r.teams || []).flatMap((/** @type {any} */ t) => t.players || [])), ...(out.customFreeAgents || [])]) {
          const n = p && !p.customId ? overall[M.nameKey(p.name)] : undefined;
          if (n === undefined) continue;
          p[M.RATED] = n;
          if (p.custom) Object.assign(p, { rating: n, potential: p.potential == null ? null : Math.max(p.potential, n) });
        }
      }
      return out;
    }, any);
    ctx.hooks.around("engine:generateLeague", (/** @type {Function} */ next, /** @type {any} */ opts, /** @type {any[]} */ ...rest) => {
      const state = next(opts, ...rest);
      if (state && opts && opts.real) fromWorld(state, opts.real);
      return state;
    }, any);
    // one of the game's own players: as strong as the world says from the first moment (wages and budgets follow from it)
    if (ctx.hooks.has("league:makeRealPlayer")) ctx.hooks.around("league:makeRealPlayer", (/** @type {Function} */ next, /** @type {any} */ raw, /** @type {any[]} */ ...rest) => {
      const p = next(raw, ...rest);
      if (raw && raw[M.RATED] && p) rate(p, raw[M.RATED]);
      return p;
    }, any);
  } else ctx.log.warn("the World editor has changed: a world keeps no attributes");

  // ------------------------------------------------------------------ simulated games

  const offset = (/** @type {any} */ state, /** @type {any} */ id, /** @type {string} */ k) => cached(state, id)[k] || 0;
  const SCORE = { off: 0.07, mec: 0.02 };
  const ASSIST = 0.09;
  const SAVE = 0.09;
  const OPEN = 0.012;

  /** one of `ids`, drawn by weight with the game's own random source */
  function pick(/** @type {any[]} */ ids, /** @type {(id: any) => number} */ weight, /** @type {() => number} */ rand) {
    const w = ids.map(weight);
    let x = rand() * w.reduce((a, b) => a + b, 0);
    for (let i = 0; i < ids.length; i++) if ((x -= w[i]) <= 0) return ids[i];
    return ids[ids.length - 1];
  }
  const effRating = () => ctx.game.get("league", "effRating");

  let goals = /** @type {{ size: number } | null} */ (null); // the line-up whose goals are being shared out
  if (ctx.hooks.has("league:attributeGoals") && ctx.hooks.has("league:weightedPick")) {
    ctx.hooks.around("league:attributeGoals", (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      const outer = goals;
      goals = on("sims") && Array.isArray(args[2]) ? { size: args[2].length } : null;
      try {
        return next(...args);
      } finally {
        goals = outer;
      }
    });
    ctx.hooks.around("league:weightedPick", (/** @type {Function} */ next, /** @type {any} */ state, /** @type {any} */ rand, /** @type {any[]} */ ids, /** @type {any[]} */ ...rest) => {
      if (!goals || !Array.isArray(ids) || ids.length < 2 || typeof rand !== "function") return next(state, rand, ids, ...rest);
      const scorer = ids.length === goals.size;
      const eff = effRating();
      const weigh = safe("scorers", () => new Map(ids.map((id) => {
        const p = (state.players || []).find((/** @type {any} */ x) => x && x.id === id);
        const base = Math.max(5, (p ? (typeof eff === "function" ? eff(p) : Number(p.rating) || 60) : 55) - 50);
        const by = scorer ? M.weight(offset(state, id, "off"), SCORE.off) * M.weight(offset(state, id, "mec"), SCORE.mec) : M.weight(offset(state, id, "pas"), ASSIST);
        return [id, base * by];
      })), null);
      return weigh ? pick(ids, (id) => /** @type {number} */ (weigh.get(id)), rand) : next(state, rand, ids, ...rest);
    });
  } else ctx.log.warn("simulated games: scorers and assists stay the game's (attributeGoals not found)");

  if (ctx.hooks.has("league:applyAppearance")) {
    ctx.hooks.around("league:applyAppearance", (/** @type {Function} */ next, /** @type {any} */ state, /** @type {any[]} */ ids, /** @type {any} */ won, /** @type {any} */ rand, /** @type {any[]} */ ...rest) => {
      const out = next(state, ids, won, rand, ...rest);
      // only simulated games: a played one comes without the rates and its saves are real
      if (!on("sims") || !rest.length || !out || !Array.isArray(out.lines) || out.lines.length < 2 || !(out.saves > 0)) return out;
      return safe("saves", () => {
        const who = out.lines.map((/** @type {any} */ l) => l.id);
        const got = new Map(who.map((/** @type {any} */ id) => [id, 0]));
        for (let i = 0; i < out.saves; i++) {
          const id = pick(who, (x) => M.weight(offset(state, x, "def"), SAVE), rand);
          got.set(id, got.get(id) + 1);
        }
        for (const l of out.lines) {
          const p = (state.players || []).find((/** @type {any} */ x) => x && x.id === l.id);
          const n = got.get(l.id);
          if (p && p.season) p.season.saves += n - l.saves;
          l.saves = n;
        }
        return out;
      }, out);
    });
  } else ctx.log.warn("simulated games: saves stay the game's (applyAppearance not found)");

  // how open a side's games are: its line-up's OFF + MEC + PAS (and so, minus, its DEF + DEM + COM)
  const attack = /** @type {WeakMap<any, number>} */ (new WeakMap());
  let undo = () => {};
  const simModel = ctx.game.get("league", "simModel");
  if (simModel && typeof simModel.rates === "function" && ctx.hooks.has("league:simCars")) {
    ctx.hooks.after("league:simCars", (/** @type {any} */ cars, /** @type {any[]} */ [state, ids]) => {
      if (on("sims") && Array.isArray(cars) && cars.length && Array.isArray(ids) && state)
        safe("opening", () => attack.set(cars, ids.reduce((a, id) => a + offset(state, id, "off") + offset(state, id, "mec") + offset(state, id, "pas"), 0) / ids.length), null);
      return cars;
    });
    const original = simModel.rates;
    const wrapped = function (/** @type {any} */ a, /** @type {any} */ b, /** @type {any[]} */ ...rest) {
      const r = original.call(simModel, a, b, ...rest);
      const x = a && typeof a === "object" ? attack.get(a) : undefined;
      const y = b && typeof b === "object" ? attack.get(b) : undefined;
      if (!r || x === undefined || y === undefined || !(r.home >= 0) || !(r.away >= 0)) return r;
      const k = Math.exp(OPEN * (x + y)); // their defence is minus their attack: the same factor for both sides
      return { ...r, home: r.home * k, away: r.away * k };
    };
    simModel.rates = wrapped;
    undo = () => {
      if (simModel.rates === wrapped) simModel.rates = original;
    };
  } else ctx.log.warn("simulated games: the number of goals stays the game's (match model not found)");

  // what the window cannot work out itself: what players trained
  /** players whose team is played by one bot for all three (Bots plugin): none of the six values acts there */
  const asOne = () => {
    try {
      const b = ctx.services.has("bot-ranks") ? ctx.services.get("bot-ranks") : null;
      return b && typeof b.asOne === "function" ? b.asOne() : [];
    } catch (e) {
      return [];
    }
  };
  ctx.ui.snapshot((/** @type {any} */ state) => ({ grown: grownOf(state), asOne: asOne() }));

  return { deactivate: () => undo() };
};
