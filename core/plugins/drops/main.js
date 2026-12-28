"use strict";

/**
 * Drops (main process): who gets one for what, and opening them. The rules are in model.js, the page in ui.js.
 *
 * Only what the player did in Rocket League counts: a series they won there, a weekly training goal they played for, the
 * place in a tournament they played in, the reward level of a ranked season they played in. Simulated days give nothing.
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
    const x = M.give(store.get(state), grade, from, state.currentDate);
    ctx.log.info(`a ${grade} drop (${from})`);
    ctx.ui.push("got", { grade, from });
    return x;
  }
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

  ctx.ui.snapshot((state) => (on(state) ? { waiting: store.has(state) ? store.get(state).waiting.length : 0 } : null));

  const career = () => {
    const state = ctx.game.state();
    if (!on(state)) throw new Error(ctx.t ? ctx.t({ de: "Drops sind aus", en: "Drops are off" }) : "Drops are off");
    return state;
  };
  const bare = ({ kind, slot, id, paint }) => ({ kind, slot, id, ...(paint ? { paint } : {}) });

  ctx.actions.register("view", () => {
    const state = career();
    const inv = inventory();
    const d = store.get(state);
    const pool = inv.pool();
    const holds = {};
    for (const g of M.GRADES) holds[g] = M.odds(g, pool).map((x) => ({ grade: x.grade, chance: x.chance, n: x.items.length }));
    return {
      waiting: [...d.waiting].reverse(),
      log: d.log,
      holds,
      twice: Math.round(M.RULES.twice * 100),
      shop: M.RULES.shop.map((grade) => ({ grade, price: M.price(grade, pool, (it) => inv.worth(bare(it))) })).filter((x) => x.price > 0),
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

  /** the same drop of the same career always holds the same */
  function rndOf(state, drop) {
    const me = ctx.career.player(state);
    return ctx.career.rand(["drops", state.id ?? "", state.startDate ?? "", state.userPlayerId ?? "", (me && me.name) || "", drop.id, drop.grade].join(":"));
  }

  ctx.actions.register(
    "open",
    (p) => {
      const state = career();
      const inv = inventory();
      const d = store.get(state);
      const drop = d.waiting.find((x) => x.id === Number(p && p.id));
      if (!drop) return { ok: false, why: "gone" };
      const got = M.draw(drop.grade, inv.pool(), rndOf(state, drop));
      if (!got) return { ok: false, why: "empty" };
      const item = bare(got);
      const r = inv.add(state, item, { from: "drop" });
      if (!r || (!r.ok && !r.twice)) return { ok: false, why: "inventory" };
      d.waiting = d.waiting.filter((x) => x !== drop);
      const money = r.twice ? M.refund(inv.worth(item)) : 0;
      if (money) ctx.career.money(money, ctx.t ? ctx.t({ de: "Doppeltes Item aus einem Drop", en: "Item you already had, from a drop" }) : "drop", state);
      const entry = { item: { ...item, ...(got.name ? { name: got.name } : {}) }, grade: got.grade, drop: drop.grade, from: drop.from, date: state.currentDate, twice: !!r.twice, money };
      d.log = [entry, ...d.log].slice(0, M.RULES.keep);
      return { ok: true, id: drop.id, ...entry };
    },
    { saves: true }
  );

  ctx.actions.register(
    "buy",
    (p) => {
      const state = career();
      const inv = inventory();
      const d = store.get(state);
      const grade = p && p.grade;
      if (!M.RULES.shop.includes(grade)) return { ok: false, why: "gone" };
      const price = M.price(grade, inv.pool(), (it) => inv.worth(bare(it)));
      if (!price || price !== Number(p.price)) return { ok: false, why: "price" };
      if (M.weekLeft(d, state.currentDate, "shop") < 1) return { ok: false, why: "week" };
      // (a club's budget may go below zero, the game allows that; not for this)
      const team = ctx.career.isPlayer(state) ? null : ctx.career.team(state);
      if ((team && (Number(team.budget) || 0) < price) || !ctx.career.money(-price, ctx.t ? ctx.t({ de: "Drop aus dem Shop", en: "Drop from the shop" }) : "drop", state)) return { ok: false, why: "money" };
      M.takeWeek(d, state.currentDate, "shop");
      return { ok: true, drop: M.give(d, grade, "shop", state.currentDate) };
    },
    { saves: true }
  );
};
