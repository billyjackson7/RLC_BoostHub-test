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
const P = require("./played");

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

  // what counts is the Boost Pass's rule too (played.js)
  const read = (said, state) => {
    const fn = said && said.fixture ? ctx.game.get("league", "userSideId") : null;
    return P.read(said, state, typeof fn === "function" ? safe("userSideId", () => fn(state, said.fixture), null) : null);
  };
  const cupOf = (f) => (f.rlcRoadCup ? `road:${f.rlcRoadCup.eventId}` : f.rlcEvent && f.rlcEvent.owner === "tournaments" ? `cup:${f.rlcEvent.event}` : f.eventId != null ? `event:${f.eventId}` : null);

  function follow(state, f) {
    started.set(f.id, f);
    const d = store.get(state);
    if (!d.open.includes(f.id)) d.open = [...d.open, f.id].slice(-10);
  }
  ctx.events.on("game:match-starting", ({ state, args }) =>
    safe("match starting", () => {
      if (!on(state)) return;
      const [id, watch] = Array.isArray(args) ? args : [];
      const f = (state.fixtures || []).find((x) => x && x.id === (id ?? state.pendingMatch));
      if (f && watch !== true && P.followed(f)) follow(state, f);
    })
  );

  /** the started series that are over */
  function settle(state) {
    const d = store.get(state);
    if (!d.open.length) return;
    d.open = d.open.filter((id) => {
      const f = (state.fixtures || []).find((x) => x && x.id === id) || started.get(id);
      const s = f ? read({ fixture: f }, state) : null;
      if (!s) return false;
      if (!s.over) return true;
      started.delete(id);
      if (!s.real) return false;
      const cup = cupOf(f);
      if (cup) {
        d.cups[cup] = s.team;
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
  // the plugin a match belongs to says that it counts. What the career follows itself (a cup) goes the way of every series
  ctx.events.on("match:played", (x) =>
    safe("a match was played", () => {
      const state = x && x.state;
      if (!on(state)) return;
      if (P.followed(x.fixture)) return void (follow(state, x.fixture), settle(state));
      const m = read(x, state);
      // (an extra mode and somebody else's account are ranked: that counts for the season's reward, not match by match)
      if (m && m.over && m.real && m.won && !["extra", "boost"].includes(m.kind)) weekly(state, "uncommon", "series");
    })
  );
  // a ranked tournament: a game of it that was really won
  ctx.events.on("ranked-tournament:over", (x) => safe("a ranked tournament", () => x && on(x.state) && Array.isArray(x.real) && x.real.some(Boolean) && weekly(x.state, "uncommon", "series")));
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
        const m = f && f.date === state.currentDate && P.followed(f) && cupOf(f) ? read({ fixture: f }, state) : null;
        if (m) cupsNow.set(cupOf(f), m.team);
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

  ctx.events.on("training:goal", ({ state, played }) => safe("weekly goal", () => on(state) && played === true && weekly(state, "rare", "goal")));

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
      purse: purse(state),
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
  // BoostPoints (inventory/points.js); with an inventory that has none yet the career's money
  const bank = () => ((i) => (i && typeof i.pay === "function" && typeof i.points === "function" ? i : null))(inventory());
  const purse = (state) => bank() ? bank().points(state) : Number(ctx.career.isPlayer(state) ? (state.wallet || {}).balance : (ctx.career.team(state) || {}).budget) || 0;
  /** moves money; true when it did, also when something behind it went wrong after that */
  function pay(state, amount, note) {
    if (bank()) return !!bank().pay(state, amount, note, amount < 0 ? "drop" : "twice");
    const before = purse(state);
    try {
      return ctx.career.money(amount, ctx.t ? ctx.t(note) : note.en, state) !== false;
    } catch (e) {
      ctx.log.error("money for a drop:", e);
      return purse(state) !== before;
    }
  }

  // Both steps below run in one go: a second press finds them done. A drop goes only when everything it gives is there.
  function openOne(state, id) {
    const inv = inventory();
    const d = store.get(state);
    const drop = d.waiting.find((x) => x.id === Number(id));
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
    const entry = { item: { ...item, ...(got.name ? { name: got.name } : {}) }, grade: got.grade, drop: drop.grade, from: drop.from, date: state.currentDate, twice: !!r.twice, money, ...(bank() && money ? { bp: true } : {}) };
    d.log = [entry, ...d.log].slice(0, M.RULES.keep);
    return { ok: true, id: drop.id, ...entry };
  }
  ctx.actions.register(
    "open",
    (p) => {
      const state = career();
      const r = openOne(state, p && p.id);
      if (!r.ok) return r;
      const past = safe("what runs past", () => M.strip(r.drop, inventory().pool(), 44, Math.random).map((x) => ({ ...bare(x), name: x.name, grade: x.grade })), []);
      return { ...r, past };
    },
    { saves: true }
  );

  /** several in one go, p: { ids }; one that cannot be opened stays where it is, and so do those after it */
  ctx.actions.register(
    "open-all",
    (p) => {
      const state = career();
      const got = [];
      for (const id of new Set(Array.isArray(p && p.ids) ? p.ids : [])) {
        const r = openOne(state, id);
        if (r.ok) got.push(r);
        else if (r.why !== "gone") return got.length ? { ok: true, got } : r;
      }
      return got.length ? { ok: true, got } : { ok: false, why: "gone" };
    },
    { saves: true }
  );

  /** p: { grade, price, left } as the page showed them, n: how many (1) */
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
      const n = p.n == null ? 1 : Number(p.n);
      if (!Number.isInteger(n) || n < 1) return { ok: false, why: "gone" };
      if (n > left) return { ok: false, why: "week" };
      // (a club's budget may go below zero, the game allows that; not for this)
      if (purse(state) < x.price * n || !pay(state, -x.price * n, { de: "Drop aus dem Shop", en: "Drop from the shop" })) return { ok: false, why: bank() ? "points" : "money" };
      seedOf(state, d);
      const drops = Array.from({ length: n }, () => (M.takeWeek(d, state.currentDate, "shop"), M.give(d, x.grade, "shop", state.currentDate)));
      return { ok: true, drop: drops[0], drops };
    },
    { saves: true }
  );
};
