"use strict";

/**
 * Watching other people's Twitch streams (main process): what they play today (plan.js), the people of every match, and
 * what a finished one does to the leaderboards of Ranked and 6Mans.
 *
 * The window plays the match from a seed (sim.js) and shows it. When it is over, the same match is played here once more
 * from the same seed, and only that result counts: nothing the window says about a score is believed. A match that is
 * left stays as it is, with the moment it was left at. It costs nothing of the day, and going back in goes on from there,
 * so leaving is no way to roll a better result either.
 *
 * Nothing here belongs to the user's own career: no statistics, no form, no fixture, no day limit of theirs.
 */

const P = require("./plan");
const Sim = require("./sim");

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const SLICE = 2500; // steps in one go: about 20 ms, so the hub never stands still for a match

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ day: "", groups: {}, plan: null }) });
  const safe = (/** @type {string} */ what, /** @type {() => any} */ run, /** @type {any} */ or) => {
    try {
      return run();
    } catch (e) {
      ctx.log.error(`${what} failed:`, e);
      return or;
    }
  };
  const ranked = (/** @type {any} */ state) => (ctx.services.has("ranked") ? safe("ranked", () => ctx.services.get("ranked").watch(state), null) : null);
  const six = () => (ctx.services.has("road-to-pro") ? safe("6mans", () => ctx.services.get("road-to-pro").watch(), null) : null);

  /** a friend who lives in somebody else's career: its leaderboards are the host's */
  const guest = () => (ctx.services.has("together") ? safe("together", () => ctx.services.get("together").role() === "member", false) : false);
  const counting = () => ctx.settings.get("count") !== false && !guest();

  /** what was watched today; yesterday's is gone, finished or not */
  function today(/** @type {any} */ state) {
    const d = store.get(state);
    if (d.day !== state.currentDate) (d.day = state.currentDate), (d.groups = {}), (d.plan = null);
    return d;
  }
  const keyOf = (/** @type {any} */ by) => (by.kind === "creator" ? "c:" + by.id : by.kind === "player" ? "p" + by.id : null);

  // ------------------------------------------------------------------ who plays what today

  function planFor(/** @type {any} */ state, /** @type {any[]} */ live) {
    const rk = ranked(state);
    const sx = six();
    const players = new Map((state.players || []).filter(Boolean).map((/** @type {any} */ p) => [p.id, p]));
    const teams = new Map((state.teams || []).filter(Boolean).map((/** @type {any} */ t) => [t.id, t]));
    const known = new Map();
    const info = (/** @type {string} */ key) => {
      if (!known.has(key)) {
        const x = rk.of(state, key);
        const s = x && sx ? safe("6mans rank", () => sx.of(state, key), null) : null;
        known.set(key, x ? { ...x, six: s ? s.rank : null } : null);
      }
      return known.get(key);
    };
    const matesOf = (/** @type {any} */ by) => {
      const p = by.kind === "player" ? players.get(by.id) : null;
      const t = p && teams.get(p.teamId);
      if (!t || t.rlcFreeAgent) return [];
      const ids = [...new Set([...(t.lineup || []), ...(t.playerIds || [])])].filter((id) => id !== p.id && id !== state.userPlayerId).slice(0, 3);
      return ids.map((id) => players.get(id)).filter((x) => x && !x.isUser && !x.rlcCoop && !x.retired).map((x) => {
        const i = info("p" + x.id);
        return i && { ...i, by: { kind: "player", id: x.id, name: x.name, handle: x.name, size: Math.round((Number(x.followers) || 0) * 0.5), club: t.name } };
      }).filter(Boolean);
    };
    const list = live.filter((x) => x.rl && keyOf(x.by)).map((x) => {
      const i = info(keyOf(x.by));
      return i && { ...i, id: x.id, title: x.title, by: x.by, mates: matesOf(x.by) };
    }).filter(Boolean);
    const { plans, more } = P.choose(list, { rand: (salt) => ctx.career.rand(`stream-watch:${state.currentDate}:${salt}`), collabs: ctx.settings.get("collabs"), pairOk: rk.pairOk });
    const extra = more.map((m) => {
      const r = ctx.career.rand(`stream-watch:viewers:${state.currentDate}:${m.key}`)();
      return { key: m.key, id: `player${m.by.id}`, by: m.by, viewers: Math.max(8, Math.round(m.by.size * 0.006 * (0.5 + r))) };
    });
    return { plans: Object.fromEntries(plans), extra };
  }
  /** a plan's title in German, English and the language of the game, or null */
  function titled(/** @type {any} */ p) {
    if (!p.title) return null;
    const code = safe("language", () => String(ctx.game.language() || "en"), "en");
    return Object.fromEntries([...new Set(["de", "en", code])].map((l) => [l, ctx.t(p.title.text, p.title.vars, l)]));
  }
  /** what everybody plays today; from the first match watched on it is written down, so nothing changes under the viewer */
  let memo = /** @type {any} */ (null);
  function planOf(/** @type {any} */ state, /** @type {any[]} */ live) {
    const d = today(state);
    if (d.plan) return d.plan;
    const sig = [state.currentDate, ctx.settings.get("collabs"), live.map((x) => x.id).join()].join("|");
    if (!memo || memo.state !== state || memo.sig !== sig) memo = { state, sig, plan: planFor(state, live) };
    return memo.plan;
  }
  /**
   * The streams of today with their match. live: creator-hub's list ({ id, by, title, viewers, rl }); it comes back with
   * the partners who are live too and with titles that are true, and every stream that has a match carries `watch`.
   */
  function streams(/** @type {any} */ state, /** @type {any[]} */ live) {
    if (!ranked(state)) return live;
    const { plans, extra } = planOf(state, live);
    const out = live.map((x) => {
      const p = x.rl && keyOf(x.by) ? plans[keyOf(x.by)] : null;
      return p ? { ...x, title: titled(p) || x.title, watch: p } : x;
    });
    const have = new Set(live.map((x) => keyOf(x.by)));
    for (const { key, ...x } of extra) if (plans[key] && !have.has(key)) out.push({ ...x, title: titled(plans[key]), rl: true, watch: plans[key] });
    return out;
  }
  /** a stream of today by its id, from the hub that lists them */
  const find = (/** @type {any} */ state, /** @type {any} */ id) => {
    const hub = ctx.services.has("creator-hub") ? ctx.services.get("creator-hub") : null;
    const x = hub && typeof hub.streams === "function" ? hub.streams(state).find((/** @type {any} */ y) => y.id === id) : null;
    return x && x.watch ? x : null;
  };

  // ------------------------------------------------------------------ what the page shows

  function view(/** @type {any} */ state, /** @type {any} */ x) {
    const rk = ranked(state);
    if (!rk) return { ok: false };
    const key = keyOf(x.by);
    const w = x.watch;
    const g = today(state).groups[w.id] || null;
    const sx = six();
    const person = (/** @type {string} */ k) => {
      const i = rk.of(state, k);
      if (!i) return null;
      const s = w.kind === "six" && sx ? sx.of(state, k) : null;
      const sum = g && g.sum[k] ? g.sum[k] : { d: 0, w: 0, l: 0 };
      return { key: k, id: i.id, kind: i.kind, name: i.name, tag: i.tag, ...(i.modes[w.mode] || {}), six: s, delta: sum.d, w: sum.w, l: sum.l, moved: sum.moved || null, live: w.live.includes(k) };
    };
    const people = w.keys.map(person).filter(Boolean);
    const search = w.kind === "ranked" && people.length > 1 ? rk.partyMmr(people.map((p) => p.mmr), w.mode) : null;
    return {
      ok: true, id: x.id, group: w.id, key, name: x.by.name, title: ctx.t(x.title), viewers: x.viewers, kind: w.kind, mode: w.mode, party: w.party, talk: P.hintOf(x.title.en).talk,
      me: people[0], mates: people.slice(1), search,
      games: g ? g.games.map((/** @type {any} */ y) => ({ score: y.score, won: y.won, ot: y.ot })) : [], wins: g ? g.wins : [0, 0], of: w.kind === "six" ? 5 : P.RANKED_GAMES,
      state: g && g.done ? "done" : g && g.now ? "open" : "ready", counts: counting(), guest: guest(),
    };
  }
  const noStream = () => ({ ok: false, error: ctx.t(L("Dieser Stream ist vorbei.", "This stream is over.")) });
  const over = () => ctx.t(L("Weiterschauen kannst du erst am nächsten Tag im Spiel", "You can continue watching on the next in-game day"));

  ctx.actions.register("info", (/** @type {any} */ p) => safe("info", () => {
    const state = ctx.game.state();
    const x = state && find(state, p && p.id);
    return x ? view(state, x) : noStream();
  }, { ok: false }));

  // ------------------------------------------------------------------ a match

  /** when each match was opened in this run of the hub, and at which step: a result has to take as long as it takes */
  /** @type {Map<string, { at: number, step: number }>} */ const opened = new Map();
  let running = false;

  /** the next match of a group: its people and its seed. Nothing of it changes any more until it is over. */
  function make(/** @type {any} */ state, /** @type {any} */ g) {
    const n = g.games.length + 1;
    const salt = `${state.currentDate}:${g.id}:${n}`;
    const seed = Sim.hash(ctx.career.rand(`stream-watch:seed:${salt}`)() + ":" + salt);
    if (g.kind === "six") {
      if (!g.lobby) g.lobby = six() && six().find(state, { keys: g.keys, salt: `${state.currentDate}:${g.id}` });
      if (!g.lobby) return null;
      const mean = g.lobby.players.reduce((/** @type {number} */ s, /** @type {any} */ p) => s + p.mmr, 0) / 6;
      return { n, seed, step: 0, mode: 3, level: Math.max(0.3, Math.min(1, (mean - 700) / 1500)), chance: g.lobby.chance, rank: g.lobby.rank, players: g.lobby.players };
    }
    // other people every time: who was in one of today's matches does not come again
    const m = ranked(state).find(state, { mode: g.mode, keys: g.keys, salt, skip: g.met });
    if (!m) return null;
    g.met = [...new Set([...g.met, ...m.players.filter((/** @type {any} */ p) => p.kind !== "a" && !g.keys.includes(p.key)).map((/** @type {any} */ p) => p.key)])];
    return { n, seed, step: 0, mode: g.mode, level: m.level, chance: m.chance, search: m.search, players: m.players };
  }
  const setup = (/** @type {any} */ m) => ({ seed: m.seed, size: m.mode, level: m.level, edge: Sim.edgeOf(m.chance), players: m.players.map((/** @type {any} */ p) => ({ team: p.team, key: p.key, name: p.name, q: p.q })) });

  ctx.actions.register("start", (/** @type {any} */ p) => {
    const state = ctx.game.state();
    const x = state && find(state, p && p.id);
    if (!x || !ranked(state)) return noStream();
    const { groups } = today(state);
    const w = x.watch;
    let g = groups[w.id];
    if (g && g.done) return { ok: false, done: true, error: over() };
    if (!g) {
      g = { id: w.id, kind: w.kind, mode: w.mode, party: w.party, keys: w.keys, games: [], wins: [0, 0], sum: {}, met: [], now: null, lobby: null, done: false };
    }
    if (!g.now) g.now = make(state, g);
    if (!g.now) return { ok: false, error: ctx.t(L("Gerade finden sich keine Gegner. Versuch es später noch einmal.", "No opponents to be found right now. Try again later.")) };
    groups[w.id] = g;
    const d = today(state);
    if (!d.plan && memo && memo.state === state) d.plan = memo.plan;
    opened.set(state.currentDate + g.id, { at: Date.now(), step: g.now.step });
    return { ok: true, info: view(state, x), match: { ...setup(g.now), n: g.now.n, step: g.now.step, people: g.now.players, search: g.now.search || null, rank: g.now.rank || null, wins: g.wins } };
  }, { saves: true });

  /** the page is left, or looked away from: { id, n, step } */
  ctx.actions.register("leave", (/** @type {any} */ p) => safe("leave", () => {
    const state = ctx.game.state();
    if (!state || !p) return { ok: false };
    const g = today(state).groups[String(p.group)];
    if (!g || !g.now || g.now.n !== p.n) return { ok: false };
    const step = Math.floor(Number(p.step));
    if (step > g.now.step && step < Sim.MOST_TICKS) g.now.step = step;
    opened.set(state.currentDate + g.id, { at: Date.now(), step: g.now.step });
    return { ok: true };
  }, { ok: false }), { duringMatch: true });

  /** a match from its seed to its end, a slice at a time @returns {Promise<any>} */
  function play(/** @type {any} */ m) {
    const s = Sim.create(setup(m));
    return new Promise((done) => {
      const go = () => {
        for (let i = 0; i < SLICE && s.phase !== "done"; i++) s.step();
        if (s.phase === "done") return done({ ...Sim.resultOf(s), ticks: s.tick });
        if (s.tick > Sim.MOST_TICKS) return done(null);
        setImmediate(go);
      };
      go();
    });
  }

  ctx.actions.register("finish", async (/** @type {any} */ p) => {
    const state = ctx.game.state();
    const x = state && find(state, p && p.id);
    if (!x) return noStream();
    const day = state.currentDate;
    const g = today(state).groups[x.watch.id];
    if (!g || !g.now || g.now.n !== p.n || running) return { ok: false, stale: true };
    const m = g.now;
    const since = opened.get(day + g.id);
    running = true;
    let r = null;
    try {
      r = await play(m);
    } finally {
      running = false;
    }
    // (while it was worked out the day may have ended, or another career may be open)
    if (ctx.game.state() !== state || state.currentDate !== day || today(state).groups[g.id] !== g || g.now !== m) return { ok: false, stale: true };
    if (!r) {
      ctx.log.warn(`the match ${g.id} #${m.n} never ends: dropped`);
      g.now = null;
      return { ok: false, stale: true };
    }
    if (!since || (Date.now() - since.at) / 1000 < ((r.ticks - since.step) * Sim.DT) * 0.85) return { ok: false, early: true };
    const counts = counting();
    const won = r.won === 0;
    g.now = null;
    g.games.push({ score: r.score, won, ot: r.ot });
    g.wins[r.won]++;
    const add = (/** @type {string} */ k, /** @type {number} */ d, /** @type {any} */ moved) => {
      const s = (g.sum[k] ||= { d: 0, w: 0, l: 0 });
      s.d += d;
      s[won ? "w" : "l"]++;
      if (moved) s.moved = moved;
    };
    let change = /** @type {any} */ (null);
    let series = null;
    if (g.kind === "ranked") {
      const before = new Map(g.keys.map((/** @type {string} */ k) => [k, (ranked(state).of(state, k) || { modes: {} }).modes[g.mode]]));
      const d = counts ? ranked(state).count(state, { mode: g.mode, players: m.players, won: r.won }) : {};
      change = {};
      for (const k of g.keys) {
        const a = /** @type {any} */ (before.get(k));
        const b = (ranked(state).of(state, k) || { modes: {} }).modes[g.mode];
        const moved = a && b && a.tier !== b.tier ? (b.mmr > a.mmr ? "up" : "down") : null;
        change[k] = { delta: d[k] || 0, moved };
        add(k, d[k] || 0, moved);
      }
      g.done = g.games.length >= P.RANKED_GAMES;
    } else {
      for (const k of g.keys) add(k, 0, null);
      if (Math.max(...g.wins) >= 3) {
        g.done = true;
        const c = counts ? six().count(state, { id: `watch-${day}-${g.id}`, rank: g.lobby.rank, players: g.lobby.players, wins: g.wins, keys: g.keys }) : {};
        change = {};
        for (const k of g.keys) if (c && c[k]) (change[k] = { delta: c[k].delta, moved: c[k].promoted ? "up" : c[k].demoted ? "down" : null }), (g.sum[k].d = c[k].delta), (g.sum[k].moved = change[k].moved);
        series = { won: g.wins[0] > g.wins[1], score: g.wins };
      }
    }
    if (g.done) (g.lobby = null), (g.met = []);
    opened.delete(day + g.id);
    ctx.log.info(`watched ${g.id} ${g.kind} ${g.mode}v${g.mode} #${m.n}: ${r.score.join("-")}${r.ot ? " OT" : ""}${change ? ", " + g.keys.map((/** @type {string} */ k) => `${k} ${change[k] ? change[k].delta : 0}`).join(", ") : ""}${counts ? "" : " (does not count)"}`);
    ctx.events.emit("stream-watch:finished", { state, kind: g.kind, mode: g.mode, keys: g.keys, won, score: r.score });
    return { ok: true, result: r, change, series, done: g.done, message: g.done ? over() : "", info: view(state, x) };
  }, { saves: true });

  /** what the chat writes to a moment of the match: { id, trigger, vars } -> lines with names, badges and emotes */
  ctx.actions.register("chat", (/** @type {any} */ p) => safe("chat", () => {
    const state = ctx.game.state();
    const hub = ctx.services.has("creator-hub") ? ctx.services.get("creator-hub") : null;
    if (!state || !hub || typeof hub.streamChat !== "function" || !p) return { ok: false, lines: [] };
    return { ok: true, lines: hub.streamChat({ trigger: String(p.trigger), viewers: Number(p.viewers) || 50, name: String(p.name || ""), vars: p.vars && typeof p.vars === "object" ? p.vars : {}, stakes: Number(p.stakes) || 0 }) };
  }, { ok: false, lines: [] }), { duringMatch: true });

  ctx.services.provide("stream-watch", { version: 1, streams: (/** @type {any} */ state, /** @type {any[]} */ live) => safe("streams", () => streams(state, live), live) });
};
