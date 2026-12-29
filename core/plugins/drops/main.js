"use strict";

/**
 * Drops (main process): who gets one for what, and opening them. The rules are in model.js, the page in ui.js.
 *
 * Only what the player did in Rocket League counts: a series they won there, a weekly training goal they played for, the
 * place in a tournament they played in, the reward level of a ranked season they played in. Simulated days give nothing.
 * Somebody who lives in a friend's career (plugin together) has drops of their own, in their own save.
 *
 * The items are the inventory's (service "inventory"). Without it, or while somebody owns everything anyway, there are no
 * drops: nothing is counted and no page shows. Drops that wait stay in the save and are back when it is on again.
 */
const M = require("./model");

module.exports = function activate(ctx) {
  const store = ctx.store.define({ version: 1, defaults: M.empty });
  const safe = (what, fn, other) => {
    try {
      return fn();
    } catch (e) {
      ctx.log.error(`${what} failed:`, e);
      return other;
    }
  };

  const inventory = () => (ctx.services.has("inventory") ? ctx.services.get("inventory") : null);
  const on = (state) => {
    const inv = state && inventory();
    return !!inv && ctx.settings.get("on", state) !== false && safe("inventory mode", () => inv.mode(state), "all") === "own";
  };

  function give(state, grade, from) {
    const d = store.get(state);
    seedOf(state, d);
    const x = M.give(d, grade, from, state.currentDate);
    ctx.log.info(`a ${grade} drop (${from})`);
    ctx.ui.push("got", { grade, from });
    return x;
  }
  /** for others: a collection that grew (inventory), a clip that went around (creator-career) */
  ctx.services.provide("drops", { give: (state, grade, from) => (on(state) ? !!safe("a drop from elsewhere", () => give(state, grade, from), null) : false) });
  const weekly = (state, grade, from) => M.takeWeek(store.get(state), state.currentDate, from) && give(state, grade, from);

  // ------------------------------------------------------------------ series and tournaments

  /** the fixtures that were started in Rocket League: some (Road to Pro's) are gone from the save when they are over */
  const started = new Map();

  /** the user's side of a fixture: the club, their own 1v1 or 2v2, their nation; null: not theirs */
  function sideOf(state, f) {
    const fn = ctx.game.get("league", "userSideId");
    const s = typeof fn === "function" ? safe("userSideId", () => fn(state, f), null) : null;
    const sides = [f.homeId, f.awayId];
    if (s != null && sides.includes(s)) return s;
    if (sides.includes(state.userTeamId)) return state.userTeamId;
    return sides.find((id) => f.lineups && Array.isArray(f.lineups[id]) && f.lineups[id].includes(state.userPlayerId)) ?? null;
  }
  const counts = (f) => !f.rlcRanked && !f.rlcSixMans && !f.rlcTrial && !f.rlcShow && !f.spectating;
  const cupOf = (f) => (f.rlcRoadCup ? `road:${f.rlcRoadCup.eventId}` : f.rlcEvent && f.rlcEvent.owner === "tournaments" ? `cup:${f.rlcEvent.event}` : f.eventId != null ? `event:${f.eventId}` : null);

  ctx.events.on("game:match-starting", ({ state, args }) =>
    safe("match starting", () => {
      if (!on(state)) return;
      const [id, watch] = Array.isArray(args) ? args : [];
      const f = (state.fixtures || []).find((x) => x && x.id === (id ?? state.pendingMatch));
      if (!f || watch === true || !counts(f)) return;
      started.set(f.id, f);
      const d = store.get(state);
      if (!d.open.includes(f.id)) d.open = [...d.open, f.id].slice(-10);
    })
  );

  /** the started series that are over */
  function settle(state) {
    const d = store.get(state);
    if (!d.open.length) return;
    d.open = d.open.filter((id) => {
      const f = (state.fixtures || []).find((x) => x && x.id === id) || started.get(id);
      const team = f ? sideOf(state, f) : null;
      if (team == null) return false;
      const s = M.series(f, team);
      if (!s.over) return true;
      started.delete(id);
      if (!s.real) return false;
      const cup = cupOf(f);
      if (cup) {
        d.cups[cup] = team;
        for (const old of Object.keys(d.cups).slice(0, -20)) delete d.cups[old];
      }
      if (s.won) weekly(state, "uncommon", "series");
      return false;
    });
  }

  function placed(state, key, place, small) {
    const d = store.get(state);
    if (!(key in d.cups)) return;
    delete d.cups[key];
    const grade = M.forPlace(Number(place), small);
    if (grade) weekly(state, grade, "cup");
  }
  /** the tournaments the player played in that are decided now */
  function cups(state) {
    const open = Object.entries(store.get(state).cups);
    if (!open.length) return;
    const hosted = ctx.services.has("tournaments") ? ctx.services.get("tournaments") : null;
    const done = hosted && open.some(([k]) => k.startsWith("cup:")) ? hosted.finished(state) : [];
    for (const [key, team] of open) {
      const [kind, id] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
      if (kind === "event") {
        const ev = (state.events || []).find((x) => x && String(x.id) === id);
        if (!ev || ev.stage !== "done" || !Array.isArray(ev.standings)) continue;
        const row = ev.standings.find((x) => x && x.teamId === team);
        placed(state, key, row && row.placement, ev.standings.length < 8);
      } else if (kind === "cup") {
        const t = done.find((x) => String(x.id) === id);
        if (!t) continue;
        const row = t.placings.find((x) => x.teamId === team);
        placed(state, key, row && row.place, t.placings.length < 8 && t.tier !== "rlcs");
      }
    }
  }
  const look = (state) =>
    safe("drops", () => {
      if (!on(state)) return;
      settle(state);
      cups(state);
    });
  ctx.events.on("game:match-finished", ({ state }) => look(state));
  ctx.events.on("game:day-advanced", ({ state }) => look(state));
  ctx.events.on("game:career-loaded", () => started.clear());
  /** a series played along in a friend's Rocket League, in the career they share: it was never started here */
  const heard = new Set();
  ctx.events.on("coop:friend-result", (r) =>
    safe("a series with a friend", () => {
      const state = ctx.game.state();
      if (!on(state) || !r) return;
      const d = store.get(state);
      if (r.kind !== "career") return void d.ranked++; // ranked with a friend: it counts in this save too
      const t = (((state.rlcCore || {}).plugins || {}).together || {}).data;
      if (!t || t.role !== "member" || t.link !== r.pair || !r.series || !r.series.over) return;
      // (a result can come twice, over the link and the relay)
      const key = `${r.pair}|${r.match}`;
      if (heard.has(key)) return;
      heard.add(key);
      const cupsNow = new Map();
      for (const f of state.fixtures || []) {
        const team = f && f.date === state.currentDate && counts(f) && cupOf(f) ? sideOf(state, f) : null;
        if (team != null) cupsNow.set(cupOf(f), team);
      }
      if (cupsNow.size === 1) for (const [cup, team] of cupsNow) d.cups[cup] = team;
      if (r.series.us > r.series.them) weekly(state, "uncommon", "series");
    })
  );
  ctx.events.on("road-to-pro:cup", ({ state, id, place, small }) =>
    safe("a cup's place", () => {
      if (!on(state)) return;
      settle(state);
      placed(state, `road:${id}`, place, small);
    })
  );

  // ------------------------------------------------------------------ weekly goals, ranked seasons

  // (the third goal, the club's drill, can be simulated)
  ctx.events.on("training:goal", ({ state, goal }) => safe("weekly goal", () => on(state) && ["freeplay", "heat"].includes(goal) && weekly(state, "rare", "goal")));

  ctx.events.on("ranked:game", ({ how }) =>
    safe("ranked game", () => {
      const state = ctx.game.state();
      if (how === "rl" && on(state)) store.get(state).ranked++;
    })
  );
  ctx.events.on("ranked:season-over", ({ state, level }) =>
    safe("ranked season", () => {
      if (!on(state)) return;
      const d = store.get(state);
      const grade = d.ranked > 0 ? M.forLevel(level) : null;
      d.ranked = 0;
      if (grade) give(state, grade, "ranked");
    })
  );

  // ------------------------------------------------------------------ for the window

  // (a career where everything is theirs sees the page too: it says what drops are and how to get them)
  const rests = (state) => !!state && !state.kickoff && Array.isArray(state.teams) && !!inventory() && ctx.settings.get("on", state) !== false;
  ctx.ui.snapshot((state) => (!on(state) ? (rests(state) ? { waiting: 0, off: true } : null) : { waiting: store.has(state) ? store.get(state).waiting.length : 0 }));

  const career = () => {
    const state = ctx.game.state();
    if (!on(state)) throw new Error(ctx.t ? ctx.t({ de: "Drops sind aus", en: "Drops are off" }) : "Drops are off");
    return state;
  };
  const bare = ({ kind, slot, id, paint }) => ({ kind, slot, id, ...(paint ? { paint } : {}) });

  /** the drops for sale: [{ grade, price }] */
  function shop(inv, pool) {
    const means = new Map();
    return M.RULES.shop.map((grade) => ({ grade, price: M.price(grade, pool, (it) => inv.worth(bare(it)), means) })).filter((x) => x.price > 0);
  }

  ctx.actions.register("view", () => {
    const state = career();
    const inv = inventory();
    const d = store.get(state);
    const pool = M.byGrade(inv.pool());
    const holds = {};
    for (const g of M.GRADES) holds[g] = M.odds(g, pool).map((x) => ({ grade: x.grade, chance: x.chance, n: x.items.length }));
    return {
      waiting: [...d.waiting].reverse(),
      log: d.log,
      holds,
      twice: Math.round(M.RULES.twice * 100),
      shop: shop(inv, pool),
      left: M.weekLeft(d, state.currentDate, "shop"),
      perWeek: M.RULES.week.shop,
    };
  });

  /** every item a drop can hold: thousands, so only when somebody looks at them */
  ctx.actions.register("items", (p) => {
    const state = career();
    const inv = inventory();
    return M.odds(p && p.grade, inv.pool()).map((x) => ({ grade: x.grade, chance: x.chance, items: x.items.map((it) => ({ ...bare(it), name: it.name, owned: !!inv.owns(state, bare(it)) })) }));
  });

  /**
   * What makes this career's dice its own. Taken once and kept in the save: another name or club later changes nothing.
   * The game's name of the save says it; without one, what stands in the career on the day of the first drop.
   */
  function seedOf(state, d) {
    if (!d.seed) {
      const me = ctx.career.player(state) || {};
      const save = String(safe("the save's name", () => ctx.game.get("main", "saveId"), "") || "");
      d.seed = [save || [state.currentDate, state.nextId, purse(state), (state.fixtures || []).length].join("/"), state.startDate, state.userPlayerId, state.userTeamId, me.name].map((x) => x ?? "").join("|");
    }
    return d.seed;
  }
  /** the same drop of the same career always holds the same */
  const rndOf = (state, d, drop) => ctx.career.rand(["drops", seedOf(state, d), drop.id, drop.grade].join(":"));

  /** the player's wallet, a manager's club */
  const purse = (state) => Number(ctx.career.isPlayer(state) ? (state.wallet || {}).balance : (ctx.career.team(state) || {}).budget) || 0;
  /** moves money; true when it did, also when something behind it went wrong after that */
  function pay(state, amount, note) {
    const before = purse(state);
    try {
      return ctx.career.money(amount, ctx.t ? ctx.t(note) : note.en, state) !== false;
    } catch (e) {
      ctx.log.error("money for a drop:", e);
      return purse(state) !== before;
    }
  }

  // Both steps below run in one go: a second press finds them done. A drop goes only when everything it gives is there.
  ctx.actions.register(
    "open",
    (p) => {
      const state = career();
      const inv = inventory();
      const d = store.get(state);
      const drop = d.waiting.find((x) => x.id === Number(p && p.id));
      if (!drop) return { ok: false, why: "gone" };
      const got = M.draw(drop.grade, inv.pool(), rndOf(state, d, drop));
      if (!got) return { ok: false, why: "empty" };
      const item = bare(got);
      const share = M.refund(inv.worth(item));
      const r = safe("the inventory", () => inv.add(state, item, { from: "drop" }), null);
      if (!r || (!r.ok && !r.twice)) return { ok: false, why: "inventory" };
      const money = r.twice ? share : 0;
      if (money && !pay(state, money, { de: "Doppeltes Item aus einem Drop", en: "Item you already had, from a drop" })) return { ok: false, why: "inventory" };
      d.waiting = d.waiting.filter((x) => x !== drop);
      const entry = { item: { ...item, ...(got.name ? { name: got.name } : {}) }, grade: got.grade, drop: drop.grade, from: drop.from, date: state.currentDate, twice: !!r.twice, money };
      d.log = [entry, ...d.log].slice(0, M.RULES.keep);
      const past = safe("what runs past", () => M.strip(drop.grade, inv.pool(), 44, Math.random).map((x) => ({ ...bare(x), name: x.name, grade: x.grade })), []);
      return { ok: true, id: drop.id, ...entry, past };
    },
    { saves: true }
  );

  /** p: { grade, price, left } as the page showed them */
  ctx.actions.register(
    "buy",
    (p) => {
      const state = career();
      const inv = inventory();
      const d = store.get(state);
      const x = shop(inv, M.byGrade(inv.pool())).find((y) => y.grade === (p && p.grade));
      if (!x) return { ok: false, why: "gone" };
      if (x.price !== Number(p.price)) return { ok: false, why: "price" };
      const left = M.weekLeft(d, state.currentDate, "shop");
      if (left < 1) return { ok: false, why: "week" };
      if (left !== Number(p.left)) return { ok: false, why: "again" };
      // (a club's budget may go below zero, the game allows that; not for this)
      if (purse(state) < x.price || !pay(state, -x.price, { de: "Drop aus dem Shop", en: "Drop from the shop" })) return { ok: false, why: "money" };
      M.takeWeek(d, state.currentDate, "shop");
      seedOf(state, d);
      return { ok: true, drop: M.give(d, x.grade, "shop", state.currentDate) };
    },
    { saves: true }
  );
};
