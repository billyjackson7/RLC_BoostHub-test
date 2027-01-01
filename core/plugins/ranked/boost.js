"use strict";

/**
 * Ranked on somebody else's account (plugin "boosting"): the user plays, the account's MMR moves.
 *
 * `d.boost` is the account that is signed in: the same record ranked keeps of the user (world.js newUser), with the job
 * it belongs to. A match on it is ranked's own queued match (d.pending) with `boost` on it, as the extra modes do it
 * (extra-play.js): the search, the start in Rocket League, the forfeit and the result are the ones ranked has. The lobby
 * is made for the account's MMR, so the user is better than everybody in it.
 *
 * Nothing of it counts for the user: not his MMR, titles, season reward, friendships or posts. Only the day's load does:
 * a match is a match for the head and the hands, and Road to Pro's daily limit is his time, whoever's account it is.
 *
 * An account climbs faster than a normal one: the game sees at once that it is too good for its rank.
 */
const GAIN = 2.2;
const LOSS = 1.6;
const STEADY = 0.35;

/** @param {any} o ranked's own helpers (main.js) */
module.exports = function makeBoost(o) {
  const { ctx, R, W, X, data, world, userOf, playerOf, regionOf, placements, streakLevel, entryInfo } = o;

  /** the account that is signed in, null: the user's own */
  const on = (/** @type {any} */ d) => (d && d.boost && d.boost.id && d.boost.modes ? d.boost : null);

  /** @param {any} state @param {{ id: any, name: string, region: string, mode: number, mmr: number, record?: any }} q */
  function enter(state, q) {
    const d = data(state);
    if (d.pending && (d.pending.started || d.pending.found)) return X.ERR("busy");
    if (on(d)) return X.ERR("boostOther");
    d.pending = null;
    const a = q.record && q.record.modes ? q.record : W.newUser();
    Object.assign(a, { id: q.id, name: String(q.name).slice(0, 20), region: q.region, mode: q.mode, start: { [q.mode]: q.mmr } });
    const m = W.userMode(a, q.mode);
    if (m.mmr == null) Object.assign(m, { mmr: Math.round(q.mmr), peak: Math.round(q.mmr), placed: 999, u: STEADY });
    d.boost = a;
    return { ok: true };
  }
  /** signs out; the account's record goes back to whoever keeps it @returns {any} { ok, record } */
  function leave(/** @type {any} */ state) {
    const d = data(state);
    const a = on(d);
    if (!a) return { ok: true, record: null };
    if (d.pending && d.pending.boost && d.pending.started) return X.ERR("busy");
    if (d.pending && d.pending.boost) d.pending = null;
    d.boost = null;
    return { ok: true, record: a };
  }
  /** the owner played on it himself: the MMR moves without a match */
  function move(/** @type {any} */ state, /** @type {number} */ by) {
    const a = on(data(state));
    const m = a && a.modes[a.mode];
    if (m) m.mmr = Math.round(R.clamp(m.mmr + by, R.RULES.minMmr, R.RULES.maxMmr));
  }

  function queue(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ q) {
    const a = d.boost;
    const mode = a.mode;
    if (q && q.extra) return X.ERR("boostMode");
    if (Number(q && q.mode) !== mode) return X.ERR("boostMode");
    if (o.inParty(state, d)) return X.ERR("boostParty");
    const w = world(state, d);
    const mm = W.userMode(a, mode);
    const seq = (a.seq = (Number(a.seq) || 0) + 1);
    const salt = `boost:${a.id}:${state.currentDate}:${seq}`;
    const seen = new Map();
    const region = (/** @type {any} */ e) => {
      if (!e || e.kind !== "p") return null;
      if (!seen.has(e.id)) seen.set(e.id, regionOf(state, playerOf(state, e.id)));
      return seen.get(e.id);
    };
    const m = W.makeMatch(w, mode, mm.mmr, ctx.career.rand(`ranked:${salt}`), { salt, region: a.region, regionOf: region, searching: o.searchingShare(state), skip: o.skip(state, d) });
    const roll = ctx.career.rand(`ranked:form:${salt}`);
    const formOf = (/** @type {any} */ e) => {
      const p = e.kind === "p" ? playerOf(state, e.id) : null;
      const c = p ? ctx.career.peekCondition(p) : {};
      return Math.round(W.matchForm(roll, { mind: c.mind, fatigue: c.fatigue }) * 10) / 10;
    };
    const info = (/** @type {any} */ e) => ({ ...entryInfo(state, w, e), form: formOf(e) });
    const c = ctx.career.peekCondition(userOf(state));
    const pos = o.userPosition(state, { ...d, me: a }, w, mode, null);
    d.pending = {
      id: `bo${a.id}x${seq}`,
      boost: a.id,
      mode,
      created: state.currentDate,
      queuedAt: Date.now(),
      userMmr: mm.mmr,
      partyMmr: null,
      myForm: W.matchForm(roll, { mind: c.mind, fatigue: c.fatigue }),
      duo: null,
      party: null,
      met: null,
      group: null,
      mates: m.mates.map(info),
      opps: m.opps.map(info),
      pos,
      how: q.how === "sim" ? "sim" : "rl",
      wait: R.searchTime(pos, new Date().getHours(), roll()),
      found: false,
      failed: false,
      fixtureId: null,
      started: false,
    };
    return { ok: true, match: o.pendingView(state, d) };
  }

  /** a finished match: the account's MMR, the user's evening, and the plugin "boosting" hears of it */
  function resolve(/** @type {any} */ state, /** @type {any} */ d, /** @type {any} */ res) {
    const p = d.pending;
    const a = d.boost;
    const w = world(state, d);
    const u = userOf(state);
    const mode = p.mode;
    const mm = W.userMode(a, mode);
    const as = { ...d, me: a };
    const posBefore = o.userPosition(state, as, w, mode, null);
    mm.u = STEADY;
    const out = W.applyUserGame(a, mode, {
      won: res.won,
      teamMmr: R.avg([mm.mmr, ...p.mates.map((/** @type {any} */ e) => e.mmr)]),
      oppMmr: R.avg(p.opps.map((/** @type {any} */ e) => e.mmr)),
      placements: placements(state),
      air: { gain: GAIN, loss: LOSS },
      streak: streakLevel(state),
      rewardWins: o.rewardWins(state),
    });
    const names = (/** @type {any[]} */ es) => es.map((e) => ({ key: e.key, name: e.name }));
    /** @type {any} */
    const entry = { id: p.id, d: state.currentDate, boost: a.id, mode, won: !!res.won, score: res.score, ot: !!res.ot, delta: out.delta, bonus: out.bonus || 0, mmr: out.after, pl: false, how: res.how, mates: names(p.mates), opps: names(p.opps), line: res.line || null };
    if (res.forfeit && res.forfeit.mine) entry.ffMine = true;
    else if (res.forfeit) entry.ff = res.forfeit.votes || 1;
    a.log.unshift(entry);
    W.pruneUser(a);
    const t = (d.me.today = d.me.today && d.me.today.date === state.currentDate ? d.me.today : { date: state.currentDate, games: 0, sims: 0, real: 0 });
    t.games++;
    if (res.how === "sim") t.sims++;
    else t.real++;
    const fx = o.load(state, d, u, res, mm.streak);
    d.pending = null;
    if (res.how === "rl") ctx.events.emit("match:played", { state, kind: "boost", won: !!res.won, mode });
    const rb = R.rankOf(out.before, mode);
    const ra = R.rankOf(out.after, mode);
    const rated = (/** @type {any} */ e) => ({ key: e.key, name: e.name, mmr: e.mmr, i: R.rankOf(e.mmr, mode).i, div: R.rankOf(e.mmr, mode).div });
    /** @type {any} */
    const result = {
      ok: true,
      ...entry,
      playerName: a.name,
      mates: p.mates.map(rated),
      opps: p.opps.map(rated),
      events: res.events || [],
      mvpId: res.mvpId,
      placed: true,
      placedNow: false,
      placement: R.placement(mm.placed, placements(state)),
      before: out.before,
      rankBefore: { i: rb.i, div: rb.div, lo: rb.lo, hi: rb.hi },
      rankAfter: { i: ra.i, div: ra.div, lo: ra.lo, hi: ra.hi, cuts: ra.cuts },
      lines: res.lines ? { ...res.lines, mine: (res.lines.mine || []).map((/** @type {any} */ l) => (l.me ? { ...l, name: a.name } : l)) } : null,
      forfeit: res.forfeit || null,
      pos: o.userPosition(state, as, w, mode, null),
      posBefore,
      region: a.region,
      regionPos: null,
      regionPosBefore: null,
      peak: mm.peak,
      peakRank: { tier: R.rankOf(mm.peak, mode).i, div: R.rankOf(mm.peak, mode).div },
      streak: mm.streak,
      nextBonus: W.nextStreakBonus(a, mode, placements(state), streakLevel(state)),
      effects: fx,
      milestones: [],
      reward: { ...W.rewardOf(a, o.rewardWins(state)), of: o.rewardWins(state), reached: null },
      party: null,
      today: t.games,
      limit: o.grindLimit(state),
    };
    const pros = [...p.mates, ...p.opps].filter((/** @type {any} */ e) => e.kind === "p").map((/** @type {any} */ e) => e.id);
    const job = o.told(state, { id: a.id, won: !!res.won, score: res.score, how: res.how, line: res.line || null, before: out.before, after: out.after, delta: out.delta, tier: ra.i, div: ra.div, streak: mm.streak, today: t.games, pros, quit: !!(res.forfeit && res.forfeit.mine) });
    if (job) result.job = job;
    return result;
  }

  /** what the window shows of the account that is signed in */
  function view(/** @type {any} */ d) {
    const a = on(d);
    return a ? { on: true, id: a.id, name: a.name, region: a.region, mode: a.mode, log: a.log.slice(0, 12) } : null;
  }

  return { on, enter, leave, move, queue, resolve, view };
};
Object.assign(module.exports, { GAIN, LOSS, STEADY });
