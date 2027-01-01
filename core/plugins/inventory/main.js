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
 *   worth(item)                its price in BoostPoints, the same in every career (points.js)
 *   points(state)              how many BoostPoints this career has
 *   pay(state, n, note, from)  so many more or less (never below 0): true when it went through
 *   pool()                     every item that can be sold or dropped, with its grade
 *
 * An item is { kind: "game", slot, id, paint? } or { kind: "decal", id: "<16 digits>" }. Paint does not count: who owns
 * an item has it in every colour. What Rocket League has comes from car-presets (service "car-items").
 */

const M = require("./model");
const K = require("./collection");
const B = require("./points");

const DECAL = /^[a-f0-9]{16}$/;

module.exports = function activate(ctx) {
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      seed: "", // the shop's own dice
      own: {}, // "<product id>" -> { slot, date, from: "start" | "worn" | "kept" | "shop" | ... }
      decals: {}, // "<decal id>" -> { date, from }
      goals: [], // the collection's goals that were reached: 5, 15 ...
      trades: 0,
      limited: { round: "", id: 0 }, // which one of the limited five was bought
      fresh: { date: "", n: 0 }, // how often the daily shelf was changed today
      bp: { n: 0, log: [] }, // BoostPoints, and what came and went: [{ date, n, note, from }]
      week: null, // the bonuses of this week's ranked tournaments: { week, bonus: [n, n, n] }
      market: { week: 0, bought: [], pressed: {} }, // what was bought from others this week, and the grades sales pushed down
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
    return !!lib && (typeof lib.has === "function" ? lib.has(id) : lib.list().some((/** @type {any} */ x) => x.id === id));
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
    if (!twice) collected(state, d);
    return { ok: true, twice };
  }

  // ------------------------------------------------------------------ what it is good for (collection.js)

  const graded = (/** @type {any} */ id) => {
    catalogue();
    const x = byId.get(Number(id));
    return x ? M.gradeOf(x) : null;
  };
  const wornBy = (/** @type {any} */ state) => {
    const s = service("car-items");
    try {
      return s && isCareer(state) ? s.worn(state) : [];
    } catch (e) {
      return [];
    }
  };
  /** the week's first item is what everybody wants, for as long as it stands there */
  const wanted = (/** @type {any} */ state) => (isCareer(state) ? shop(state).weekly[0] || null : null);
  function style(/** @type {any} */ state) {
    const worn = wornBy(state);
    const s = K.styleOf(worn.map((/** @type {any} */ x) => ({ slot: M.slotOf(x.slot), grade: graded(x.id) })));
    const w = wanted(state);
    const on = !!w && worn.some((/** @type {any} */ x) => Number(x.id) === w.id);
    return { ...s, wanted: w ? { id: w.id, slot: w.slot, name: w.name, grade: w.grade } : null, wears: on, push: K.pushOf(s.score, on) };
  }
  const collection = (/** @type {any} */ d) => Object.entries(d.own).filter(([, x]) => x.from !== "start" && x.from !== "worn" && x.from !== "kept").length;
  /** the collection grew: a goal brings a drop, and the fans see it */
  function collected(/** @type {any} */ state, /** @type {any} */ d) {
    if (!Array.isArray(d.goals)) d.goals = [];
    for (const g of K.reached(collection(d), d.goals)) {
      d.goals.push(g.at);
      const drops = service("drops");
      const got = drops && typeof drops.give === "function" ? drops.give(state, g.drop, "collection") : false;
      const u = ctx.career.isPlayer(state) ? (state.players || []).find((/** @type {any} */ p) => p && p.id === state.userPlayerId) : null;
      if (u) u.followers = Math.round((Number(u.followers) || 0) + g.at * 12);
      const say = (/** @type {any} */ x, /** @type {any} */ v) => (typeof ctx.t === "function" ? ctx.t(x, v) : String(x.en).replace("{n}", v && v.n));
      if (typeof ctx.career.mail === "function") ctx.career.mail({ title: say({ de: "Deine Sammlung: {n} Items", en: "Your collection: {n} items" }, { n: g.at }), body: say(got ? { de: "Dafür gibt es einen Drop, und auf Y zeigen Fans deine Garage herum.", en: "That brings a drop, and fans pass your garage around on Y." } : { de: "Auf Y zeigen Fans deine Garage herum.", en: "Fans pass your garage around on Y." }) }, state);
    }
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
  function worth(/** @type {any} */ item) {
    if (!item) return 0;
    if (isDecal(item)) return DECAL.test(String(item.id)) ? B.worthOf("decal", "very-rare") : 0;
    catalogue();
    const x = byId.get(Math.floor(Number(item.id)));
    return x ? B.worthOf(x.slot, M.gradeOf(x)) : 0;
  }
  const priceIn = (/** @type {any} */ item) => B.worthOf(item.slot, item.grade);
  /** the career's BoostPoints. Everybody has their own: they stand in the own save, also in a career lived together */
  const points = (/** @type {any} */ state) => (isCareer(state) && store.has(state) ? Math.max(0, Math.floor(Number((store.get(state).bp || {}).n) || 0)) : 0);
  const say = (/** @type {any} */ x) => (typeof x === "string" ? x : typeof ctx.t === "function" ? ctx.t(x) : x.en);
  function pay(/** @type {any} */ state, /** @type {number} */ n, /** @type {any} */ note, /** @type {string} */ by) {
    const change = Math.trunc(Number(n) || 0);
    if (mode(state) !== "own" || !change || points(state) + change < 0) return false;
    const d = dataOf(state);
    const log = [{ date: state.currentDate || "", n: change, note: say(note).slice(0, 80), from: String(by || "") }, ...((d.bp && d.bp.log) || [])].slice(0, 30);
    d.bp = { n: Math.min(B.MAX, points(state) + change), log };
    return true;
  }
  /** money */
  const balance = (/** @type {any} */ state) => {
    if (ctx.career.isPlayer(state)) return Number(state.wallet && state.wallet.balance) || 0;
    const club = ctx.career.team(state);
    return Number(club && club.budget) || 0;
  };

  ctx.services.provide("inventory", {
    /** what the car wears is worth something outside the garage: { score 0..100, push, wanted, wears } */
    style,
    mode,
    owns,
    add,
    items,
    worth,
    points,
    pay,
    /** the editor */
    setPoints(/** @type {any} */ state, /** @type {number} */ n) {
      const to = Math.max(0, Math.min(B.MAX, Math.floor(Number(n) || 0)));
      if (!isCareer(state)) return null;
      if (to !== points(state)) pay(state, to - points(state), { de: "Editor", en: "Editor" }, "editor");
      changed();
      return to;
    },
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
    // (asking writes nothing into a save where everything is theirs)
    const seed = mode(state) === "own" || store.has(state) ? dataOf(state).seed : "";
    const n = seed ? freshOf(state) : 0;
    const key = [seed, state.currentDate, pool.length, n].join("|");
    if (today.key !== key) today = { key, shop: M.shopOn(shelf, seed, state.currentDate, n) };
    return today.shop;
  }

  /** how often the daily shelf was changed today */
  const freshOf = (/** @type {any} */ state) => {
    const f = store.has(state) ? store.get(state).fresh : null;
    return f && f.date === state.currentDate ? Number(f.n) || 0 : 0;
  };
  /** the limited price ends on a round number too */
  const limitedPrice = (/** @type {any} */ x) => B.round(priceIn(x) * M.LIMITED_PRICE);
  /** the one that was bought from this limited shelf, 0: none yet */
  const limitedOf = (/** @type {any} */ d, /** @type {any} */ s) => (d.limited && d.limited.round === s.round ? Number(d.limited.id) || 0 : 0);

  // ------------------------------------------------------------------ the market

  const quoteOf = (/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ x) => {
    const w = wanted(state);
    return B.quote(x, { seed: d.seed, date: state.currentDate, wanted: !!w && w.id === x.id, pressed: (d.market || {}).pressed });
  };
  /** what others offer this week. Who bought something here finds it gone */
  function market(/** @type {any} */ state, /** @type {any} */ d) {
    catalogue();
    const sellers = (state.players || []).filter((/** @type {any} */ p) => p && p.name && !p.retired && !p.rlcCoop && p.id !== state.userPlayerId).map((/** @type {any} */ p) => p.name);
    const bought = d.market && d.market.week === B.weekOf(state.currentDate) ? d.market.bought || [] : [];
    return B.offersOn(shelf, { seed: d.seed, date: state.currentDate }, sellers).map((/** @type {any} */ x) => ({ ...x, sold: bought.includes(x.id) }));
  }
  /** what can be sold: collected here, and on no car. What somebody kept when they switched over was never paid for */
  function mineToSell(/** @type {any} */ state, /** @type {any} */ d) {
    const worn = new Set(wornBy(state).map((/** @type {any} */ x) => Number(x.id)));
    return Object.entries(d.own)
      .filter(([id, x]) => !["start", "worn", "kept"].includes(x.from) && byId.has(Number(id)))
      .map(([id, x]) => {
        const item = { slot: x.slot, id: Number(id), grade: graded(id) || "uncommon" };
        const q = quoteOf(state, d, item);
        return { ...item, name: byId.get(item.id).name, price: q.sell, way: q.way, wait: B.heldFor(x, state.currentDate), worn: worn.has(item.id) };
      })
      .sort((a, b) => b.price - a.price);
  }

  function view() {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { mode: "all", style: style(state) };
    const d = dataOf(state);
    const worn = new Set(wornBy(state).map((/** @type {any} */ x) => Number(x.id)));
    const mine = Object.entries(d.own).filter(([, x]) => x.from !== "start").map(([id, x]) => ({ id: Number(id), slot: x.slot, date: x.date, grade: graded(id), name: (byId.get(Number(id)) || {}).name || "" })).filter((x) => x.grade);
    const s = shop(state);
    const offer = (/** @type {any} */ x) => ({ ...x, price: priceIn(x), owned: !!d.own[x.id] });
    return {
      mode: "own",
      style: style(state),
      collection: { n: collection(d), goals: K.GOALS.map((g) => ({ ...g, done: (d.goals || []).includes(g.at) })) },
      trade: K.tradable(mine, worn).map((x) => ({ grade: x.grade, to: x.to, n: x.items.length, need: K.TRADE, items: x.items.slice(0, K.TRADE) })),
      key: d.seed,
      picked: d.picked,
      starters: d.picked ? null : [...M.STARTERS],
      own: Object.keys(d.own).map(Number),
      points: points(state),
      balance: balance(state),
      // BoostPoints for money, one way: the packs with their price in this career, and how much the purse can buy
      packs: B.PACKS.map((bp) => ({ bp, cost: B.costOf(bp, economy(state)) })),
      hundred: B.costOf(100, economy(state)),
      canBuy: B.canBuy(balance(state), economy(state)),
      log: ((d.bp && d.bp.log) || []).slice(0, 12),
      market: market(state, d).map((/** @type {any} */ x) => ({ ...x, owned: !!d.own[x.id] })),
      sell: mineToSell(state, d),
      club: !ctx.career.isPlayer(state),
      // taken: another one of the five was bought, this one is gone
      limited: s.limited.map((/** @type {any} */ x) => ({ ...offer(x), price: limitedPrice(x), before: priceIn(x), taken: !!limitedOf(d, s) && limitedOf(d, s) !== x.id })),
      chosen: limitedOf(d, s),
      weekly: s.weekly.map(offer),
      daily: s.daily.map(offer),
      refresh: M.refreshPrice(freshOf(state)) * B.WORTH,
    };
  }
  const changed = () => ctx.ui.push("changed", null);

  ctx.actions.register("view", view, { duringMatch: true });

  ctx.actions.register("buy", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const s = shop(state);
    const id = Number(p && p.id);
    const special = s.limited.some((/** @type {any} */ y) => y.id === id);
    const x = [...s.limited, ...s.weekly, ...s.daily].find((y) => y.id === id);
    if (!x) return { ok: false, why: "gone" };
    if (owns(state, x)) return { ok: false, why: "twice" };
    const d = dataOf(state);
    if (special && limitedOf(d, s)) return { ok: false, why: "one" };
    const price = special ? limitedPrice(x) : priceIn(x);
    if (!pay(state, -price, x.name, "shop")) return { ok: false, why: "points" };
    if (special) d.limited = { round: s.round, id: x.id };
    add(state, x, { from: "shop" });
    ctx.game.save();
    changed();
    return { ok: true, view: view() };
  });

  /** other items on the daily shelf, today: { price } as the page showed it, so a second press does not pay again */
  ctx.actions.register("refresh", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    if (!shop(state).daily.length) return { ok: false, why: "gone" };
    const n = freshOf(state);
    const price = M.refreshPrice(n) * B.WORTH;
    if (price !== Number(p && p.price)) return { ok: false, why: "again" };
    if (!pay(state, -price, { de: "Neue Auswahl", en: "New selection" }, "refresh")) return { ok: false, why: "points" };
    dataOf(state).fresh = { date: state.currentDate, n: n + 1 };
    ctx.game.save();
    changed();
    return { ok: true, view: view() };
  });

  /** BoostPoints for the career's money (a club's budget for a manager): { bp }. There is no way back */
  ctx.actions.register("points", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const bp = Math.floor(Number(p && p.bp) || 0);
    if (bp < B.MIN_BUY || bp > B.MAX - points(state)) return { ok: false, why: "amount" };
    const cost = B.costOf(bp, economy(state));
    // (ctx.career.money lets a club go into debt)
    if (balance(state) < cost || !ctx.career.money(-cost, "BoostPoints", state)) return { ok: false, why: "money" };
    pay(state, bp, { de: "Gekauft", en: "Bought" }, "bought");
    ctx.game.save();
    changed();
    return { ok: true, view: view() };
  });

  /** an item another player offers on the market: { id, price } as the page showed it */
  ctx.actions.register("marketBuy", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const d = dataOf(state);
    const x = market(state, d).find((/** @type {any} */ y) => y.id === Number(p && p.id));
    if (!x || x.sold) return { ok: false, why: "gone" };
    if (owns(state, x)) return { ok: false, why: "twice" };
    if (x.price !== Number(p.price)) return { ok: false, why: "again" };
    if (!pay(state, -x.price, x.name, "market")) return { ok: false, why: "points" };
    const week = B.weekOf(state.currentDate);
    d.market = { ...(d.market || {}), week, bought: [...(d.market && d.market.week === week ? d.market.bought || [] : []), x.id] };
    add(state, x, { from: "market" });
    ctx.game.save();
    changed();
    return { ok: true, view: view() };
  });

  /** one of the player's own on the market: { id, price } as the page showed it */
  ctx.actions.register("marketSell", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const d = dataOf(state);
    catalogue();
    const x = mineToSell(state, d).find((/** @type {any} */ y) => y.id === Number(p && p.id));
    if (!x) return { ok: false, why: "gone" };
    if (x.worn) return { ok: false, why: "worn" };
    if (x.wait) return { ok: false, why: "wait" };
    if (x.price !== Number(p.price)) return { ok: false, why: "again" };
    delete d.own[x.id];
    d.market = { ...(d.market || {}), pressed: B.press((d.market || {}).pressed, x.grade, B.dayNo(state.currentDate)) };
    pay(state, x.price, x.name, "sold");
    ctx.game.save();
    changed();
    return { ok: true, view: view(), got: x.price };
  });

  /** a ranked tournament is over (ranked-tournaments): it pays BoostPoints, the week's three best their bonus */
  ctx.events.on("ranked-tournament:over", (/** @type {any} */ ev) => {
    const state = ev && ev.state;
    if (!isCareer(state) || mode(state) !== "own" || ev.forfeited) return;
    const d = dataOf(state);
    const r = B.payout(ev.family, ev.finish, d.week, B.weekOf(state.currentDate));
    d.week = r.slots;
    if (r.total) pay(state, r.total, { de: "Ranked-Turnier", en: "Ranked tournament" }, "tournament");
    // (the page of the tournament shows it)
    ev.paid = { base: r.base, bonus: r.bonus, total: r.total, best: r.slots.bonus };
    ctx.log.info(`BoostPoints: a ranked tournament (${ev.family}, ${ev.finish}) paid ${r.base} + ${r.bonus}`);
    changed();
  });

  /** five items nobody drives make one of the next grade: { grade } */
  ctx.actions.register("trade", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (mode(state) !== "own") return { ok: false, why: "mode" };
    const d = dataOf(state);
    const row = view().trade.find((/** @type {any} */ x) => x.grade === (p && p.grade));
    if (!row || row.n < K.TRADE) return { ok: false, why: "few" };
    const free = given.filter((/** @type {any} */ x) => x.grade === row.to && !d.own[x.id]);
    if (!free.length) return { ok: false, why: "gone" };
    d.trades = (d.trades || 0) + 1;
    const got = free[Math.floor(ctx.career.rand(`inventory:trade:${d.seed}:${d.trades}`)() * free.length)];
    for (const x of row.items) delete d.own[x.id];
    // what runs past in the reel (drops): any of the grade, only a picture
    const past = Array.from({ length: 44 }, () => free[Math.floor(Math.random() * free.length)]).map((x) => ({ id: x.id, slot: x.slot, name: x.name, grade: row.to }));
    add(state, got, { from: "trade" });
    ctx.game.save();
    changed();
    return { ok: true, got: { id: got.id, slot: got.slot, name: got.name, grade: row.to }, past, view: view() };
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