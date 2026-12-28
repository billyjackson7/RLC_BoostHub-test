"use strict";

/**
 * Item shop & inventory (main process).
 *
 * A career has everything in the garage ("all", as always) or an inventory of its own ("own", the setting "mode" of the
 * save). The rest of BoostHub asks the service "inventory":
 *
 *   mode(state)                "all" | "own"
 *   owns(state, item)          may this career drive it? always true in "all", and for a decal the player made
 *   add(state, item, { from }) { ok, twice }: it is theirs now (twice: it already was)
 *   items(state)               what was started with, bought or won
 *   worth(item)                its price in the money of the open career
 *   pool()                     every item that can be sold or dropped, with its grade
 *
 * An item is { kind: "game", slot, id, paint? } or { kind: "decal", id: "<16 digits>" }. Paint does not count: who owns
 * an item has it in every colour. What Rocket League has comes from car-presets (service "car-items").
 */

const M = require("./model");

const DECAL = /^[a-f0-9]{16}$/;

module.exports = function activate(ctx) {
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      seed: "", // the shop's own dice
      own: {}, // "<product id>" -> { slot, date, from: "start" | "worn" | "kept" | "shop" | ... }
      decals: {}, // "<decal id>" -> { date, from }
      picked: false, // the player said what to keep when they switched over
    }),
  });
  const service = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);
  const isCareer = (/** @type {any} */ s) => !!s && typeof s === "object" && !s.kickoff && Array.isArray(s.teams);
  const mode = (/** @type {any} */ state) => (isCareer(state) && ctx.settings.get("mode", state) === "own" ? "own" : "all");

  // ------------------------------------------------------------------ what Rocket League has

  let from = /** @type {any} */ (null);
  let byId = new Map();
  /** @type {any[]} */
  let pool = [];
  /** the pool as other plugins get it: the same array until the item list changes, so they can keep what they make of it
   *  @type {any[]} */
  let given = [];
  /** @type {any} */
  let shelf = {};
  /** the item list, read when somebody asks and again when Rocket League's changed */
  function catalogue() {
    const items = service("car-items");
    const list = (items && items.list()) || from || [];
    if (list === from) return;
    const same = !!from && from.length === list.length && list.every((/** @type {any} */ x, /** @type {number} */ i) => ["id", "slot", "name", "quality"].every((k) => x[k] === from[i][k]));
    from = list;
    if (same) return;
    byId = new Map(list.map((/** @type {any} */ x) => [x.id, x]));
    pool = M.poolOf(list);
    given = pool.map(({ kind, slot, id, name, grade }) => ({ kind, slot, id, name, grade }));
    shelf = M.shelves(pool);
  }

  // ------------------------------------------------------------------ what a career owns

  /** the career's own data; the first time with the start set and what its presets wear */
  function dataOf(/** @type {any} */ state) {
    const d = store.get(state);
    if (d.seed || mode(state) !== "own") return d;
    d.seed = `${state.startDate || state.currentDate || ""}:${state.userPlayerId || state.userTeamId || 0}:${Math.floor(Math.random() * 1e9)}`;
    start(state, d);
    const items = service("car-items");
    for (const x of items ? items.worn(state) : []) put(state, d, x.slot, x.id, "worn");
    return d;
  }
  function put(/** @type {any} */ state, /** @type {any} */ d, /** @type {string} */ slot, /** @type {number} */ id, /** @type {string} */ by) {
    if (!d.own[id]) d.own[id] = { slot: M.slotOf(slot), date: state.currentDate || "", from: by };
  }
  function start(/** @type {any} */ state, /** @type {any} */ d) {
    for (const [slot, ids] of Object.entries(M.START)) for (const id of ids) put(state, d, slot, id, "start");
  }
  const isDecal = (/** @type {any} */ item) => !!item && (item.kind === "decal" || DECAL.test(String(item.id)));
  /** the decals that belong to the player, not to a career: made, earned, redeemed with a code, and the free ones */
  const theirs = (/** @type {string} */ id) => {
    const lib = service("car-decals");
    return !!lib && lib.list().some((/** @type {any} */ x) => x.id === id);
  };

  function owns(/** @type {any} */ state, /** @type {any} */ item) {
    if (mode(state) !== "own") return true;
    if (!item) return false;
    if (isDecal(item)) {
      const id = String(item.id);
      return DECAL.test(id) && (!!dataOf(state).decals[id] || theirs(id));
    }
    const id = item.id == null ? NaN : Math.floor(Number(item.id));
    return id === 0 || !!dataOf(state).own[id]; // 0: the player's own item in Rocket League
  }

  function add(/** @type {any} */ state, /** @type {any} */ item, /** @type {{ from?: string }} */ o = {}) {
    if (!isCareer(state) || !item) return { ok: false, twice: false };
    const d = dataOf(state);
    const by = String(o.from || "gift").slice(0, 40);
    if (isDecal(item)) {
      const id = String(item.id);
      if (!DECAL.test(id)) return { ok: false, twice: false };
      const twice = !!d.decals[id] || theirs(id);
      if (!twice) d.decals[id] = { date: state.currentDate || "", from: by };
      return { ok: true, twice };
    }
    const id = Math.floor(Number(item.id)) || 0;
    const slot = M.slotOf(item.slot);
    if (id <= 0 || !Number.isSafeInteger(id) || !M.SLOTS.includes(slot)) return { ok: false, twice: false };
    const twice = !!d.own[id];
    put(state, d, slot, id, by);
    return { ok: true, twice };
  }

  function items(/** @type {any} */ state) {
    if (!isCareer(state) || (mode(state) !== "own" && !store.has(state))) return []; // (asking writes nothing into an old save)
    const d = dataOf(state);
    return [
      ...Object.entries(d.own).map(([id, x]) => ({ kind: "game", slot: x.slot, id: Number(id), from: x.from, date: x.date })),
      ...Object.entries(d.decals).map(([id, x]) => ({ kind: "decal", slot: "decal", id, from: x.from, date: x.date })),
    ];
  }

  // ------------------------------------------------------------------ money

  /** what a dollar is in this career: the prospect economy pays far more, a manager pays from the club's budget */
  function economy(/** @type {any} */ state) {
    if (!isCareer(state)) return {};
    const real = ctx.game.get("league", "realMoney");
    let isReal = state.economy === "real";
    try {
      if (typeof real === "function") isReal = !!real(state);
    } catch (e) {
      ctx.log.warn("realMoney failed: " + (/** @type {any} */ (e).message));
    }
    const manager = !ctx.career.isPlayer(state);
    if (isReal) return { scale: 1, manager };
    const factor = manager ? Number(ctx.game.get("league", "FACILITY_LEGACY_SCALE")) : 0; // the game's own, as in club-business
    return { scale: !manager ? M.PROSPECT.player : factor > 0 ? factor : M.PROSPECT.club, manager };
  }
  const priceIn = (/** @type {any} */ state, /** @type {any} */ item) => M.priceOf(item.slot, item.grade, economy(state));
  function worth(/** @type {any} */ item) {
    if (!item) return 0;
    const state = ctx.game.state();
    if (isDecal(item)) return DECAL.test(String(item.id)) ? priceIn(state, { slot: "decal", grade: "very-rare" }) : 0;
    catalogue();
    const x = byId.get(Math.floor(Number(item.id)));
    return x ? priceIn(state, { slot: x.slot, grade: M.gradeOf(x) }) : 0;
  }
  const balance = (/** @type {any} */ state) => {
    if (ctx.career.isPlayer(state)) return Number(state.wallet && state.wallet.balance) || 0;
    const club = ctx.career.team(state);
    return Number(club && club.budget) || 0;
  };

  ctx.services.provide("inventory", {
    mode,
    owns,
    add,
    items,
    worth,
    pool() {
      catalogue();
      return given;
    },
    /** a new career's choice (career-setup): it starts with the start set, there is nothing to keep */
    configureNew(/** @type {any} */ state, /** @type {any} */ o) {
      if (!isCareer(state) || !o || o.mode !== "own") return false;
      ctx.settings.set("mode", "own", state);
      dataOf(state).picked = true;
      return true;
    },
  });

  // ------------------------------------------------------------------ the shop

  let today = { key: "", shop: /** @type {any} */ (null) };
  function shop(/** @type {any} */ state) {
    catalogue();
    const { seed } = dataOf(state);
    const key = [seed, state.currentDate, pool.length].join("|");
    if (today.key !== key) today = { key, shop: M.shopOn(shelf, seed, state.currentDate) };
    return today.shop;
  }

  function view() {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { mode: "all" };
    const d = dataOf(state);
    const s = shop(state);
    const offer = (/** @type {any} */ x) => ({ ...x, price: priceIn(state, x), owned: !!d.own[x.id] });
    return {
      mode: "own",
      key: d.seed,
      picked: d.picked,
      starters: d.picked ? null : [...M.STARTERS],
      own: Object.keys(d.own).map(Number),
      balance: balance(state),
      club: !ctx.career.isPlayer(state),
      featured: s.featured.map(offer),
      daily: s.daily.map(offer),
    };
  }
  const changed = () => ctx.ui.push("changed", null);

  ctx.actions.register("view", view, { duringMatch: true });

  ctx.actions.register("buy", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const s = shop(state);
    const x = [...s.featured, ...s.daily].find((y) => y.id === Number(p && p.id));
    if (!x) return { ok: false, why: "gone" };
    if (owns(state, x)) return { ok: false, why: "twice" };
    const price = priceIn(state, x);
    const shopName = { de: "Item-Shop", en: "Item shop" };
    const note = `${typeof ctx.t === "function" ? ctx.t(shopName) : shopName.en}: ${x.name}`;
    // (ctx.career.money lets a club go into debt)
    if (balance(state) < price || !ctx.career.money(-price, note, state)) return { ok: false, why: "money" };
    add(state, x, { from: "shop" });
    ctx.game.save();
    changed();
    return { ok: true, view: view() };
  });

  /** switched over in a running career: { ids: [{ slot, id }] } is what the player keeps, on top of the start set */
  ctx.actions.register("keep", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const d = dataOf(state);
    if (d.picked) return { ok: false, why: "twice" };
    catalogue();
    if (!byId.size) return { ok: false, why: "list" }; // nothing could be kept without Rocket League's list
    for (const id of Object.keys(d.own)) if (d.own[id].from === "worn" && byId.has(Number(id))) delete d.own[id];
    for (const x of (p && Array.isArray(p.items) && p.items) || []) if (byId.has(Number(x && x.id))) put(state, d, byId.get(Number(x.id)).slot, Number(x.id), "kept");
    d.picked = true;
    ctx.game.save();
    changed();
    return { ok: true, view: view() };
  });

  ctx.ui.snapshot((/** @type {any} */ state) => ({ mode: mode(state) }));
  ctx.settings.onChange(changed);
  return {};
};