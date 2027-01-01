"use strict";

/**
 * Boost Pass (main process): the career's pass, what brings XP, claiming, buying it with career money. The rules are in
 * model.js, our own decals in decals.js, the page in ui.js.
 *
 * What was played in Rocket League counts in full, a simulated series a little. Each season of the career has its own pass
 * with its own theme; what was reached and not taken comes by itself when the season ends, nothing of it is lost. Our own
 * decals belong to the player, in every career; Rocket League's items go to the career's inventory.
 */

const M = require("./model");
const ART = require("./art");
const Decals = require("./decals");
const P = require("../drops/played");
const path = require("path");

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const MONEY_FOR = { uncommon: 0.01, rare: 0.02, "very-rare": 0.04, import: 0.08, exotic: 0.15, "black-market": 0.3 };

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ seed: "", n: 0, cur: null, old: [], items: [], synced: 0, simDate: "" }) });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => (typeof ctx.t === "function" ? ctx.t(x, v) : x.en);
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or = null) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const service = (/** @type {string} */ id) => (ctx.services.has(id) ? safe(id, () => ctx.services.get(id)) : null);

  // ------------------------------------------------------------------ our own decals

  const garage = service("car-decals");
  const asked = new Map();
  const decals = Decals.create({
    dir: () => ctx.filesDir,
    assets: path.join(__dirname, "assets"),
    shape: (body) => (garage && garage.shape ? garage.shape(body) : null),
    log: ctx.log,
    ask: (id) => {
      if (Date.now() - (asked.get(id) || 0) < 15000) return;
      asked.set(id, Date.now());
      ctx.ui.push("draw", { id });
    },
  });
  const told = () => garage && typeof garage.told === "function" && garage.told();
  const off = garage && typeof garage.family === "function" ? garage.family({ resolve: decals.resolve, ready: decals.ready, families: decals.families }) : null;

  // ------------------------------------------------------------------ the pass of the season

  const isCareer = (/** @type {any} */ s) => !!s && typeof s === "object" && !s.kickoff && Array.isArray(s.teams) && !!s.currentDate;
  const on = (/** @type {any} */ s) => isCareer(s) && ctx.settings.get("on", s) !== false;
  const themes = () => ART.themes();
  const themeOf = (/** @type {string} */ id) => themes().find((/** @type {any} */ x) => x.id === id) || themes()[0];

  function economy(/** @type {any} */ state) {
    const manager = !ctx.career.isPlayer(state);
    const real = ctx.game.get("league", "realMoney");
    const isReal = safe("the economy", () => (typeof real === "function" ? !!real(state) : state.economy === "real"), state.economy === "real");
    if (isReal) return { scale: 1, manager };
    const legacy = Number(ctx.game.get("league", "FACILITY_LEGACY_SCALE"));
    return { scale: manager ? (legacy > 0 ? legacy : 30) : 10, manager };
  }
  const purse = (/** @type {any} */ state) => Number(ctx.career.isPlayer(state) ? (state.wallet || {}).balance : (ctx.career.team(state) || {}).budget) || 0;
  const own = (/** @type {any} */ state) => {
    const inv = service("inventory");
    return inv && safe("the inventory", () => inv.mode(state), "all") === "own" ? inv : null;
  };
  /** Rocket League's items with everything a pick asks for; [] while its list is not there */
  function pool() {
    const inv = service("inventory"), items = service("car-items");
    const list = inv ? safe("the items", () => inv.pool(), []) : [];
    if (!list.length) return [];
    const more = new Map((items ? safe("the item list", () => items.list(), []) : []).map((/** @type {any} */ x) => [x.id, x]));
    return list.map((/** @type {any} */ x) => ({ ...x, asset: (more.get(x.id) || {}).asset, bodies: (more.get(x.id) || {}).bodies }));
  }
  /** the career's own dice for a place */
  const dice = (/** @type {any} */ d, /** @type {string} */ what) => ctx.career.rand(`boost-pass:${d.seed}:${d.cur ? d.cur.n : d.n}:${what}`);

  /** our decals of this pass: one that stands still, one that moves; none the player has, the theme's first */
  function choose(/** @type {any} */ d, /** @type {string} */ theme) {
    const take = (/** @type {boolean} */ moving, /** @type {number} */ n) => {
      const all = [...ART.designs().values()].filter((x) => x.anim === moving && !decals.owns(x.key));
      const mine = all.filter((x) => x.theme === theme), from = (mine.length >= n ? mine : [...mine, ...all.filter((x) => x.theme !== theme)]).map((x) => x.key);
      const rnd = dice(d, "decals" + moving), out = [];
      while (out.length < n && from.length) out.push(from.splice(Math.floor(rnd() * from.length), 1)[0]);
      return out;
    };
    return { still: take(false, 1), moving: take(true, 1) };
  }
  /** the week's training goals are a player's, and only while the training is on */
  const trains = (/** @type {any} */ state) => {
    const tr = ctx.career.isPlayer(state) ? service("training") : null;
    return !!tr && (typeof tr.today !== "function" || safe("the training", () => tr.today(state)) !== null);
  };
  const can = (/** @type {any} */ state) => ({ club: !ctx.career.isPlayer(state) || (ctx.career.player(state) || {}).teamId >= 0 || state.userTeamId >= 0 || ctx.services.has("road-to-pro"), ranked: ctx.services.has("ranked") && ctx.career.isPlayer(state), training: trains(state) });

  function open(/** @type {any} */ state, /** @type {any} */ d) {
    if (!d.seed) d.seed = `${state.startDate || state.currentDate}:${state.userPlayerId || state.userTeamId || 0}:${Math.floor(Math.random() * 1e9)}`;
    const theme = themes()[d.n % themes().length].id;
    d.n++;
    d.cur = { n: d.n, season: state.season ?? null, theme, start: startOf(state), premium: false, past: [...new Set(d.old.map((/** @type {any} */ x) => x.theme))].filter((x) => x !== theme).reverse(), price: M.priceIn(economy(state), (ctx.career.player(state) || {}).wage), xp: 0, claimed: [], plan: {}, week: { key: "", list: [], hard: 1, rerolled: false }, goals: M.season(can(state)), streak: 0, day: { date: "", first: false, ranked: 0 }, done: [] };
    const mine = safe("our decals", () => choose(d, theme), { still: [], moving: [] });
    let still = 0;
    for (const x of M.TRACK) if (x[2] === "still") d.cur.plan[x[0]] = { kind: "decal", key: mine.still[still++] || null };
      else if (x[2] === "moving") d.cur.plan[x[0]] = { kind: "decal", key: mine.moving[0] || null };
    plan(state, d);
    ctx.log.info(`pass ${d.n}: ${theme}`);
  }
  /** the first day of this season, as far as the career says it */
  const startOf = (/** @type {any} */ state) => {
    const days = (state.events || []).map((/** @type {any} */ e) => String((e && e.startDate) || "")).filter((/** @type {string} */ x) => /^\d{4}-\d\d-\d\d/.test(x)).sort();
    const first = days[0] && days[0] < state.currentDate ? days[0] : state.currentDate;
    return state.season == null || Number(state.season) <= 1 ? (state.startDate && state.startDate < state.currentDate ? state.startDate : first) : first;
  };
  /** which of Rocket League's items stand on the levels; filled in as soon as its list is there */
  function plan(/** @type {any} */ state, /** @type {any} */ d) {
    const c = d.cur;
    const open1 = M.TRACK.filter((x) => (x[2] === "item" || x[2] === "for") && !c.plan[x[0]]);
    if (!open1.length) return;
    const list = pool();
    if (!list.length) return;
    const inv = own(state);
    const not = new Set([...d.items.map((/** @type {any} */ x) => x.id), ...Object.values(c.plan).map((/** @type {any} */ x) => x.id).filter(Boolean)]);
    if (inv) for (const x of safe("what they own", () => inv.items(state), [])) not.add(Number(x.id));
    for (const x of [...open1].sort((a, b) => Number(a[2] === "for") - Number(b[2] === "for"))) {
      const [level, , kind] = x;
      const car = kind === "for" ? Object.values(c.plan).find((/** @type {any} */ p) => p.car === x[3]) : null;
      const got = M.pick(list, { slot: kind === "for" ? "decal" : String(x[3]), grade: String(x[4]), body: car ? car.id : 0, theme: c.theme, not, rnd: dice(d, "item" + level), wears: (/** @type {number} */ id) => safe("the car", () => decals.fits(id), true) })
        || (kind === "for" ? M.pick(list, { slot: "decal", grade: String(x[4]), theme: c.theme, not, rnd: dice(d, "item" + level) }) : null);
      if (!got) continue;
      not.add(got.id);
      c.plan[/** @type {any} */ (level)] = { kind: "item", slot: got.slot, id: got.id, name: got.name, grade: got.grade, ...(got.bodies && got.bodies.length ? { bodies: got.bodies.slice(0, 4) } : {}), ...(x[5] ? { car: x[5] } : {}) };
    }
  }

  /** the pass that counts today; another season: the old one is settled, a new one begins */
  function current(/** @type {any} */ state) {
    const d = store.get(state);
    if (d.cur && d.cur.season === (state.season ?? null)) return plan(state, d), d;
    if (d.cur) settle(state, d);
    const again = !!d.cur;
    open(state, d);
    if (again) {
      const th = themeOf(d.cur.theme);
      safe("the mail", () => ctx.career.mail({ title: t(L("Neuer Boost Pass: {theme}", "New Boost Pass: {theme}"), { theme: t(th.title) }), body: t(L("Die Saison beginnt, und mit ihr ein neuer Pass mit 40 Stufen. Du findest ihn in der Garage.", "The season begins, and with it a new pass of 40 levels. You find it in the garage.")) }, state));
      ctx.ui.push("season", { theme: th.id });
    }
    return d;
  }
  /** a season is over: what was reached comes by itself */
  function settle(/** @type {any} */ state, /** @type {any} */ d) {
    const c = d.cur, level = M.at(c.xp).level;
    const got = safe("the rest of the pass", () => claimAll(state, d), []);
    d.old.unshift({ n: c.n, season: c.season, theme: c.theme, level, premium: c.premium, got: c.claimed.length });
    d.old = d.old.slice(0, 60);
    if (got.length) safe("the mail", () => ctx.career.mail({ title: t(L("Boost Pass: deine Belohnungen", "Boost Pass: your rewards")), body: t(L("Die Saison ist vorbei, du hast Stufe {n} erreicht. Was noch offen war, gehört jetzt dir: {list}.", "The season is over, you reached level {n}. What was still open is yours now: {list}."), { n: level, list: got.map((/** @type {any} */ x) => x.name).slice(0, 14).join(", ") + (got.length > 14 ? " …" : "") }) }, state));
  }

  // ------------------------------------------------------------------ the levels

  const isFree = (/** @type {number} */ level) => level > M.LEVELS || !!(M.step(level) || [])[1];
  /** what a level holds, for the page and for claiming */
  function reward(/** @type {any} */ c, /** @type {number} */ level) {
    const x = M.step(level);
    const old = M.earlier(level, c.past);
    if (old) return old;
    if (!x) {
      const b = M.bonus(level);
      return b.kind === "money" ? { kind: "money", money: M.moneyOf(c.price, b.share) } : { kind: "drop", grade: b.grade };
    }
    const kind = x[2];
    if (kind === "money") return { kind, money: M.moneyOf(c.price, Number(x[3])) };
    if (kind === "drop") return { kind, grade: x[3] };
    if (kind === "season") return { kind, theme: c.theme, grade: x[3] };
    const p = c.plan[/** @type {any} */ (level)];
    if (kind === "still" || kind === "moving") {
      const d = p && p.key ? ART.design(p.key) : null;
      return d ? { kind: "decal", key: d.key, name: d.name, anim: d.anim, grade: d.anim ? "animated" : "static" } : { kind: "money", money: M.moneyOf(c.price, kind === "moving" ? 0.5 : 0.2) };
    }
    return p ? { ...p } : { kind: "item", slot: kind === "for" ? "decal" : x[3], grade: x[4], id: 0, name: "", wait: true };
  }
  const stateOf = (/** @type {any} */ c, /** @type {number} */ level, /** @type {number} */ now) => (c.claimed.includes(level) ? "done" : !isFree(level) && !c.premium ? "premium" : level <= now ? "open" : "later");
  const openLevels = (/** @type {any} */ c) => {
    const now = M.at(c.xp).level, out = [];
    for (let l = 1; l <= now; l++) if (stateOf(c, l, now) === "open") out.push(l);
    return out;
  };

  const pay = (/** @type {any} */ state, /** @type {number} */ n, /** @type {any} */ note) => ctx.career.money(n, t(note), state) !== false;
  /** one level's reward goes to the player: what they got, or null (nothing was taken then) */
  function hand(/** @type {any} */ state, /** @type {any} */ d, /** @type {number} */ level) {
    const c = d.cur;
    let r = /** @type {any} */ (reward(c, level));
    const inv = own(state);
    const cash = (/** @type {number} */ n, /** @type {any} */ more = {}) => (pay(state, n, L("Boost Pass", "Boost Pass")) ? { kind: "money", money: n, name: ctx.t ? money(n) : String(n), ...more } : null);
    if (r.kind === "money") return cash(r.money);
    if (r.kind === "drop") {
      const drops = service("drops");
      const ok = inv && drops && typeof drops.give === "function" ? drops.give(state, r.grade, "pass") : false;
      // (where everything is theirs there are no drops: money instead)
      return ok ? { ...r, name: t(L("Drop", "Drop")) } : cash(M.moneyOf(c.price, /** @type {Record<string, number>} */ (MONEY_FOR)[r.grade] || 0.02));
    }
    if (r.kind === "decal" || r.kind === "season") {
      let key = r.key;
      let past = null;
      const drop = r.kind === "season";
      if (drop || decals.owns(key)) {
        // only this theme's, only what moves or only what stands still: whoever has them all gets money
        const from = M.dropPool([...ART.designs().values()], drop ? r.theme : c.theme, drop ? r.grade : r.anim ? "animated" : "static", decals.owns);
        key = M.draw(from, Math.random);
        if (drop) past = Array.from({ length: 44 }, () => M.draw(from, Math.random)).filter(Boolean).map(card);
      }
      if (!key) return cash(M.moneyOf(c.price, 0.5), { all: true });
      decals.give(key, "pass:" + (drop ? r.theme : c.theme));
      told();
      return { ...card(key), kind: "decal", from: r.kind, theme: drop ? r.theme : c.theme, ...(past ? { past } : {}) };
    }
    if (r.wait) return null;
    if (inv && inv.owns(state, { kind: "game", slot: r.slot, id: r.id })) {
      // bought or won meanwhile: another one like it
      const list = pool(), not = new Set([...safe("what they own", () => inv.items(state), []), ...d.items, ...Object.values(c.plan)].map((/** @type {any} */ x) => Number(x.id)));
      const other = M.pick(list, { slot: r.slot, grade: r.grade, theme: c.theme, not, rnd: dice(d, "other" + level) });
      if (!other) return cash(Math.max(10, Math.round((Number(inv.worth({ kind: "game", slot: r.slot, id: r.id })) || 0) * 0.3)));
      r = c.plan[/** @type {any} */ (level)] = { kind: "item", slot: other.slot, id: other.id, name: other.name, grade: other.grade, ...(other.bodies && other.bodies.length ? { bodies: other.bodies.slice(0, 4) } : {}) };
    }
    if (inv) {
      const got = inv.add(state, { kind: "game", slot: r.slot, id: r.id }, { from: "pass" });
      if (!got || !got.ok) return null;
    }
    d.items.push({ slot: r.slot, id: r.id });
    if (inv) d.synced = d.items.length;
    return r;
  }
  const card = (/** @type {string} */ key) => { const x = ART.design(key); return { key, name: x.name, anim: x.anim, grade: x.anim ? "animated" : "static", id: decals.idOf(key, 23) }; };
  const money = (/** @type {number} */ n) => "$" + String(n).replace(/\B(?=(\d{3})+$)/g, ",");
  function claim(/** @type {any} */ state, /** @type {any} */ d, /** @type {number} */ level) {
    const c = d.cur;
    if (stateOf(c, level, M.at(c.xp).level) !== "open") return null;
    const got = hand(state, d, level);
    if (got) c.claimed.push(level);
    return got && { level, ...got };
  }
  const claimAll = (/** @type {any} */ state, /** @type {any} */ d) => openLevels(d.cur).map((l) => safe("level " + l, () => claim(state, d, l))).filter(Boolean);
  /** what the pass gave while everything was theirs goes into an inventory they switched on later */
  function sync(/** @type {any} */ state, /** @type {any} */ d) {
    const inv = d.synced < d.items.length ? own(state) : null;
    if (!inv) return;
    for (const x of d.items.slice(d.synced)) safe("an item of the pass", () => inv.add(state, { kind: "game", ...x }, { from: "pass" }));
    d.synced = d.items.length;
  }

  // ------------------------------------------------------------------ XP and missions

  const share = (/** @type {any} */ state, /** @type {any} */ c) => M.progress(c.start, state.currentDate, (state.events || []).filter((/** @type {any} */ e) => e && e.kind !== "ranked"));
  function weekOf(/** @type {any} */ state, /** @type {any} */ d) {
    const c = d.cur, key = M.weekKey(state.currentDate);
    if (c.week.key === key) {
      // a manager's pass once asked for training goals, which no manager has: another mission stands there instead
      const i = ctx.career.isPlayer(state) ? -1 : c.week.list.findIndex((/** @type {any} */ m) => !m.done && (M.ruleOf(m.id) || {}).need === "training");
      if (i >= 0) c.week.list.splice(i, 1, ...M.week(can(state), dice(d, "instead" + key), c.week.hard, c.week.list.map((/** @type {any} */ m) => m.id)).slice(0, 1));
      return c.week;
    }
    const last = c.week.list;
    const hard = M.moves(c.week.hard, last);
    c.week = { key, hard, rerolled: false, list: M.week(can(state), dice(d, "week" + key), hard, last.map((/** @type {any} */ m) => m.id).slice(0, 2)) };
    return c.week;
  }
  /**
   * Something was played. what: what the missions count; base: [{ why, n }] XP before the extras; o.quiet: no message
   */
  function gain(/** @type {any} */ state, /** @type {any[]} */ base, /** @type {any} */ what, /** @type {{ quiet?: boolean, plain?: boolean }} */ o = {}) {
    const d = current(state), c = d.cur;
    const before = M.at(c.xp);
    const got = M.worth(base, o.plain ? { pace: pace(state) } : { streak: what.win ? c.streak : 0, premium: c.premium, wind: M.wind(before.level, share(state, c).share), pace: pace(state) });
    const week = weekOf(state, d);
    const done = M.tell(week.list, what);
    if (done.length) M.tell(c.goals, { weekly: done.length }).forEach((m) => done.push(m));
    M.tell(c.goals, what).forEach((m) => done.push(m));
    c.xp += got.xp + done.reduce((a, m) => a + Math.round(m.xp * (/** @type {Record<string, number>} */ (M.PACE)[pace(state)] || 1)), 0);
    const after = M.at(c.xp);
    if (c.xp === 0) return;
    if (!o.quiet || after.level > before.level || done.length) {
      const next = [1, 2, 3, 4].map((k) => after.level + k).find((l) => c.premium || isFree(l)) || after.level + 1;
      ctx.ui.push("gain", { xp: got.xp, parts: got.parts, before, after, done: done.map((m) => ({ id: m.id, of: m.of, xp: m.xp })), ups: after.level - before.level, open: openLevels(c).length, next: { level: next, ...reward(c, next) }, theme: c.theme, quiet: !!o.quiet && after.level === before.level });
    }
  }
  const pace = (/** @type {any} */ state) => ctx.settings.get("pace", state) || "normal";

  /** a win or a loss in Rocket League: the row of wins, the first win of the day */
  function result(/** @type {any} */ state, /** @type {any} */ c, /** @type {boolean} */ won) {
    if (c.day.date !== state.currentDate) c.day = { date: state.currentDate, first: false, ranked: 0 };
    c.streak = won ? c.streak + 1 : 0;
    const first = won && !c.day.first;
    if (first) c.day.first = true;
    return { first, what: won ? { win: 1, streak: c.streak, winDay: first ? 1 : 0 } : {} };
  }

  /** the fixtures that were started in Rocket League by this hub */
  const started = new Map();
  // what counts is the drops' rule too (drops/played.js)
  const read = (/** @type {any} */ said, /** @type {any} */ state) => {
    const fn = said && said.fixture ? ctx.game.get("league", "userSideId") : null;
    return P.read(said, state, typeof fn === "function" ? safe("the user's side", () => fn(state, said.fixture)) : null);
  };
  function played(/** @type {any} */ state, /** @type {{ won: boolean, sweep?: boolean, title?: boolean }} */ r) {
    const c = current(state).cur;
    const { first, what } = result(state, c, r.won);
    gain(state, [{ why: "series", n: M.XP.series }, { why: "win", n: r.won ? M.XP.seriesWin : 0 }, { why: "first", n: first ? M.XP.first : 0 }, { why: "title", n: r.title ? M.XP.title : 0 }], { ...what, series: 1, seriesWin: r.won ? 1 : 0, sweep: r.sweep ? 1 : 0, title: r.title ? 1 : 0 });
  }
  /** ranked and everything else outside the calendar share one limit a day: after eight matches the rest counts a third */
  const damp = (/** @type {any} */ c, n = 1) => ((c.day.ranked += n) > M.XP.rankedDay ? 1 / 3 : 1);
  /** a match outside the calendar is worth what ranked is: a series two matches, also for the day's limit, a single one one */
  function beside(/** @type {any} */ state, /** @type {any} */ m) {
    if (m.kind === "boost") return rankedGame(state, m.won, m.mode);
    const c = current(state).cur, series = m.as === "series", n = series ? 2 : 1;
    const { first, what } = result(state, c, m.won);
    const k = damp(c, n) * n;
    gain(state, [{ why: series ? "series" : "match", n: M.XP.ranked * k }, { why: "win", n: m.won ? M.XP.rankedWin * k : 0 }, { why: "first", n: first ? M.XP.first : 0 }], { ...what, ...(series ? { series: 1, seriesWin: m.won ? 1 : 0, sweep: m.sweep ? 1 : 0 } : {}) });
  }
  /** a match that is over and was really played: once, however often it is said */
  function over(/** @type {any} */ state, /** @type {any} */ m) {
    const c = current(state).cur;
    if (!m || !m.over || !m.real || (m.id != null && c.done.includes(m.id))) return;
    if (m.id != null) c.done = [...c.done, m.id].slice(-60);
    if (m.kind === "career") played(state, { won: m.won, sweep: m.sweep, title: m.won && m.final });
    else beside(state, m); // (a cup's title comes from "road-to-pro:cup")
  }
  function rankedGame(/** @type {any} */ state, /** @type {boolean} */ won, /** @type {number} */ mode) {
    const c = current(state).cur;
    const { first, what } = result(state, c, won);
    const k = damp(c);
    gain(state, [{ why: "ranked", n: M.XP.ranked * k }, { why: "win", n: won ? M.XP.rankedWin * k : 0 }, { why: "first", n: first ? M.XP.first : 0 }], { ...what, ranked: 1, rankedWin: won ? 1 : 0, ["ranked" + mode]: 1 });
  }

  ctx.events.on("game:match-starting", (/** @type {any} */ { state, args }) =>
    safe("a match starts", () => {
      if (!on(state)) return;
      const [id, watch] = Array.isArray(args) ? args : [];
      const f = (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === (id ?? state.pendingMatch));
      if (f && watch !== true && P.followed(f)) started.set(f.id, f);
    })
  );
  ctx.events.on("game:match-finished", (/** @type {any} */ { state }) =>
    safe("a match is over", () => {
      if (!on(state)) return;
      for (const [id, was] of [...started]) {
        const f = (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === id) || was;
        const m = read({ fixture: f }, state);
        if (m && !m.over) continue;
        started.delete(id);
        over(state, m);
      }
    })
  );
  // the plugin a match belongs to says that it counts
  ctx.events.on("match:played", (/** @type {any} */ x) => safe("a match was played", () => x && on(x.state) && over(x.state, read(x, x.state))));
  /** a ranked tournament: what was really played of it, game by game, counts like ranked */
  ctx.events.on("ranked-tournament:over", (/** @type {any} */ x) =>
    safe("a ranked tournament", () => {
      const state = x && x.state, games = x && Array.isArray(x.real) ? x.real : [];
      if (!games.length || !on(state)) return;
      const c = current(state).cur, mode = Number(x.mode) || 0;
      const sum = { ranked: 0, win: 0, first: 0 }, what = /** @type {Record<string, number>} */ ({ ranked: games.length, rankedWin: 0, win: 0, streak: 0, winDay: 0, ["ranked" + mode]: games.length });
      for (const won of games) {
        const r = result(state, c, !!won), k = damp(c);
        sum.ranked += M.XP.ranked * k;
        if (!won) continue;
        sum.win += M.XP.rankedWin * k;
        if (r.first) (sum.first = M.XP.first), what.winDay++;
        what.win++, what.rankedWin++;
        what.streak = Math.max(what.streak, c.streak);
      }
      gain(state, Object.entries(sum).map(([why, n]) => ({ why, n })), what);
    })
  );
  /** the user's series that were simulated: a part of the XP, and no missions */
  function simulated(/** @type {any} */ state) {
    const d = current(state), from = d.simDate || state.currentDate;
    d.simDate = state.currentDate;
    if (ctx.settings.get("simulated", state) === false) return;
    for (const f of state.fixtures || []) {
      if (!f || !f.played || !(f.date >= from) || f.date >= state.currentDate || P.kindOf(f) !== "career" || started.has(f.id) || d.cur.done.includes(f.id)) continue;
      const r = read({ fixture: f }, state);
      if (!r || r.real) continue;
      gain(state, [{ why: "sim", n: (M.XP.series + (r.won ? M.XP.seriesWin : 0)) * M.XP.sim }], {}, { quiet: true, plain: true });
    }
  }
  const day = (/** @type {any} */ state) => safe("the pass's day", () => on(state) && (current(state), sync(state, store.get(state)), weekOf(state, store.get(state)), simulated(state)));
  ctx.events.on("game:day-advanced", (/** @type {any} */ { state }) => day(state));
  ctx.events.on("game:career-loaded", (/** @type {any} */ { state }) => (started.clear(), safe("the pass", () => on(state) && (current(state), sync(state, store.get(state))))));
  ctx.events.on("ranked:game", (/** @type {any} */ x) =>
    safe("a ranked match", () => {
      const state = ctx.game.state();
      if (x && x.how === "rl" && on(state)) rankedGame(state, !!x.won, Number(x.mode) || 2);
    })
  );
  ctx.events.on("training:goal", (/** @type {any} */ { state, played }) => safe("a weekly goal", () => on(state) && played === true && gain(state, [{ why: "goal", n: M.XP.goal }], { goal: 1 })));
  ctx.events.on("road-to-pro:cup", (/** @type {any} */ { state, place }) => safe("a cup", () => on(state) && Number(place) === 1 && gain(state, [{ why: "title", n: M.XP.title }], { title: 1 })));
  /** a match played along in a friend's Rocket League (as in drops) */
  const heard = new Set();
  ctx.events.on("coop:friend-result", (/** @type {any} */ r) =>
    safe("a match with a friend", () => {
      const state = ctx.game.state();
      if (!on(state) || !r) return;
      const key = `${r.pair}|${r.match}`;
      if (heard.has(key)) return;
      if (r.kind !== "career") return void (heard.add(key), rankedGame(state, !!(r.won ?? (r.series && r.series.us > r.series.them)), Number(r.mode) || 2));
      if (!r.series || !r.series.over) return;
      heard.add(key);
      played(state, { won: r.series.us > r.series.them, sweep: r.series.us > r.series.them && !r.series.them });
    })
  );

  // ------------------------------------------------------------------ for the window

  ctx.ui.snapshot((/** @type {any} */ state) => {
    if (!on(state)) return null;
    const c = store.has(state) ? store.get(state).cur : null;
    if (!c) return { level: 0, into: 0, need: M.need(0), open: 0, premium: false, theme: "" };
    const now = M.at(c.xp);
    return { level: now.level, into: now.into, need: now.need, open: openLevels(c).length, premium: c.premium, theme: c.theme };
  });
  const career = () => {
    const state = ctx.game.state();
    if (!on(state)) throw new Error(t(L("Der Boost Pass ist aus", "The Boost Pass is off")));
    return state;
  };
  const both = { duringMatch: true };
  const keep = { saves: true };

  /** @type {{ of: number, list: Record<string, any[]> }} */ let samples = { of: 0, list: {} };
  function view() {
    const state = career();
    const d = current(state), c = d.cur, now = M.at(c.xp), th = themeOf(c.theme);
    const p = share(state, c);
    const last = Math.max(M.LEVELS, now.level) + 5;
    const levels = [];
    for (let l = 1; l <= last; l++) levels.push({ level: l, free: isFree(l), bonus: l > M.LEVELS, state: stateOf(c, l, now.level), ...reward(c, l) });
    const have = decals.mine();
    // what can be in the drops: six of each grade, the same ones all season
    if (samples.of !== c.n || !Object.keys(samples.list).length) {
      const list = pool(), rnd = dice(d, "samples"), slots = ["body", "wheels", "boost", "goal", "decal", "topper", "antenna", "trail"];
      samples = { of: c.n, list: list.length ? Object.fromEntries(M.GRADES.map((g) => { const from = list.filter((/** @type {any} */ x) => x.grade === g && slots.includes(x.slot)), out = []; while (out.length < 6 && from.length) { const x = from.splice(Math.floor(rnd() * from.length), 1)[0]; if (out.filter((y) => y.slot === x.slot).length < 2) out.push({ slot: x.slot, id: x.id }); } return [g, out]; })) : {} };
    }
    const inPass = new Set(Object.values(c.plan).map((/** @type {any} */ x) => x.key).filter(Boolean));
    const w = weekOf(state, d);
    return {
      season: c.season, n: c.n, theme: { id: th.id, title: th.title, text: th.text, colours: th.colours },
      xp: c.xp, ...now, max: M.LEVELS, premium: c.premium, price: c.price, balance: purse(state), club: !ctx.career.isPlayer(state),
      days: p.days, wind: M.wind(now.level, p.share), streak: c.streak, streakBonus: M.streakBonus(c.streak + 1), first: c.day.date === state.currentDate && c.day.first,
      levels, open: openLevels(c).length, waiting: levels.filter((x) => x.state === "premium" && x.level <= now.level).length,
      week: { list: w.list, reroll: !w.rerolled }, goals: c.goals,
      samples: samples.list, own: !!own(state), old: d.old,
      collection: themes().map((/** @type {any} */ x) => ({ id: x.id, title: x.title, text: x.text, colours: x.colours, decals: [...ART.designs().values()].filter((y) => y.theme === x.id).map((y) => ({ key: y.key, name: y.name, anim: y.anim, have: !!have[y.key], here: inPass.has(y.key) })) })),
    };
  }
  ctx.actions.register("view", view, both);
  ctx.actions.register("claim", (/** @type {any} */ p) => {
    const state = career(), d = current(state);
    const got = claim(state, d, Math.floor(Number(p && p.level)));
    return got ? { ok: true, got } : { ok: false, why: reward(d.cur, Math.floor(Number(p && p.level)) || 1).wait ? "list" : "gone" };
  }, keep);
  ctx.actions.register("claimAll", () => {
    const state = career(), d = current(state);
    return { ok: true, got: claimAll(state, d) };
  }, keep);
  /** p.price as the page showed it */
  ctx.actions.register("buy", (/** @type {any} */ p) => {
    const state = career(), c = current(state).cur;
    if (c.premium) return { ok: false, why: "twice" };
    if (Number(p && p.price) !== c.price) return { ok: false, why: "price" };
    if (purse(state) < c.price || !pay(state, -c.price, L("Boost Pass", "Boost Pass"))) return { ok: false, why: "money" };
    c.premium = true;
    return { ok: true, open: openLevels(c).length };
  }, keep);
  /** another mission instead of one, once a week */
  ctx.actions.register("reroll", (/** @type {any} */ p) => {
    const state = career(), d = current(state), w = weekOf(state, d);
    const i = w.list.findIndex((/** @type {any} */ m) => m.id === (p && p.id) && !m.done);
    if (w.rerolled || i < 0) return { ok: false, why: "gone" };
    const next = M.week(can(state), dice(d, "again" + w.key), w.hard, w.list.map((/** @type {any} */ m) => m.id))[0];
    if (!next) return { ok: false, why: "gone" };
    w.list[i] = next;
    w.rerolled = true;
    return { ok: true };
  }, keep);

  // ---- the decals: what show.js asks for

  ctx.actions.register("known", () => ({ pres: Object.fromEntries([...ART.designs().keys()].map((k) => [Decals.preOf(k), k])) }), both);
  ctx.actions.register("design", (/** @type {any} */ p) => {
    const d = ART.design(p && p.key);
    return d ? { key: d.key, name: d.name, anim: d.anim, at: d.at, loop: d.loop, text: ART.text(d) } : null;
  }, both);
  ctx.actions.register("atlas", () => decals.atlas().toString("base64"), both);
  ctx.actions.register("car", (/** @type {any} */ p) => decals.forWindow(Math.floor(Number(p && p.body))), both);
  ctx.actions.register("fits", (/** @type {any} */ p) => safe("a car", () => decals.fits(Math.floor(Number(p && p.body))), false), both);
  ctx.actions.register("made", (/** @type {any} */ p) => decals.made(p && p.key, Math.floor(Number(p && p.body))), both);
  ctx.actions.register("thumb", (/** @type {any} */ p) => decals.thumbUrl(String((p && p.key) || "")), both);
  ctx.actions.register("peek", (/** @type {any} */ p) => {
    decals.peek(p && p.key);
    return p && p.key && ART.design(p.key) ? { id: decals.idOf(p.key, Math.floor(Number(p.body)) || 23) } : null;
  }, both);
  const url = (/** @type {any} */ s) => (typeof s === "string" && /^data:image\/(png|webp);base64,/.test(s) ? Buffer.from(s.slice(s.indexOf(",") + 1), "base64") : null);
  ctx.actions.register("keep", (/** @type {any} */ p) => {
    const key = String((p && p.key) || ""), body = Math.floor(Number(p && p.body)) || 0;
    const [picture, thumb] = [url(p && p.picture), url(p && p.thumb)];
    if (!ART.design(key) || (picture && !(body > 0))) return { ok: false };
    const ok = safe("a drawn decal", () => decals.keep({ key, body, picture, share: url(p.share), thumb }), false);
    if (ok && (picture || decals.owns(key))) told();
    return { ok };
  }, both);

  ctx.services.provide("boost-pass", {
    /** decals that are no part of the pass, drawn here all the same (art/ranked; plugin season-rewards gives them) */
    hasDecal: (/** @type {string} */ key) => decals.owns(key),
    giveDecal: (/** @type {string} */ key, /** @type {string} */ from) => decals.give(key, from) && (told(), true),
    nameOf: (/** @type {string} */ key) => (ART.design(key) || { name: "" }).name,
    /** for others: { level, theme, premium } of the open career, or null */
    now: (/** @type {any} */ state) => (on(state) && store.has(state) && store.get(state).cur ? { level: M.at(store.get(state).cur.xp).level, theme: store.get(state).cur.theme, premium: store.get(state).cur.premium } : null),
  });
  return { deactivate: () => off && off() };
};
