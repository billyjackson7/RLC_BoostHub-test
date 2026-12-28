// @ts-check
"use strict";

const A = require("./lib");
const T = require("./talk");
const HEAT = require("./heat");

/**
 * Analysis (main process): the club's matches in numbers (lib.js), the talk about them with the assistant coach
 * (talk.js) and where the user drove in the series played in Rocket League (heat.js). It reads the career; what it
 * writes there is its own (the heatmaps, what the coach said) and, when the user takes a suggestion, the two things
 * they could do themselves: the week's training sessions and the order of the squad.
 *
 * In a manager career the staff open it: the data analyst everything beyond the last matches, the assistant coach the
 * talk. In a player career it is there without anybody, and there is no talk (the user's own coach has chats).
 */
module.exports = function activate(/** @type {any} */ ctx) {
  const log = ctx.log;
  const store = ctx.store.define({ version: 1, defaults: () => ({ heats: {}, talk: null }) });

  const lg = (/** @type {string} */ name) => {
    const f = ctx.game.get("league", name);
    return typeof f === "function" ? f : null;
  };
  const isManager = (/** @type {any} */ state) => !!state && ctx.game.careerType(state) === "manager";
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const fail = (/** @type {string} */ de, /** @type {string} */ en) => ({ ok: false, error: ctx.t(L(de, en)) });
  const teamOf = (/** @type {any} */ state) => (state.teams || []).find((/** @type {any} */ t) => t && t.id === state.userTeamId) || null;
  const playerOf = (/** @type {any} */ state, /** @type {any} */ id) => (state.players || []).find((/** @type {any} */ p) => p && p.id === id) || null;

  // ------------------------------------------------------------------ the numbers, once per change

  /** @type {{ state: any, key: string, data: any } | null} */
  let cache = null;
  /** @param {any} state */
  function data(state) {
    const team = teamOf(state);
    let played = 0;
    for (const f of state.fixtures || []) if (f && f.played) played++;
    const key = [state.season, state.currentDate, state.userTeamId, played, (state.seasonHistory || []).length, team ? team.playerIds.join() : ""].join("|");
    if (!cache || cache.state !== state || cache.key !== key) cache = { state, key, data: A.analyse(state) };
    return cache.data;
  }

  // ------------------------------------------------------------------ the staff who do it

  const staff = () => (ctx.services.has("staff") ? ctx.services.get("staff") : null);
  /** the best one of a role: { name, tier } or null @param {any} state @param {string} role */
  function member(state, role) {
    const s = staff();
    const all = s && typeof s.members === "function" ? s.members(state, role) : [];
    const m = all.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => b.tier - a.tier)[0];
    return m ? { name: m.name, tier: m.tier } : null;
  }

  // ------------------------------------------------------------------ the talk

  /** the club's players as the coach looks at them today @param {any} state */
  function squadNow(state) {
    const team = teamOf(state);
    if (!team) return [];
    const eff = lg("effRating");
    const morale = lg("moraleOf");
    const absent = lg("absenceOf");
    const held = lg("trainingHeld");
    const kept = (held && held(state)) || {};
    const starts = new Set((Array.isArray(team.lineup) && team.lineup.length ? team.lineup : team.playerIds).slice(0, 3));
    return team.playerIds.map((/** @type {any} */ id) => playerOf(state, id)).filter((/** @type {any} */ p) => p && !p.retired).map((/** @type {any} */ p) => ({
      id: p.id,
      name: p.name,
      eff: Number(eff ? eff(p) : p.rating) || 0,
      form: Number(p.form) || 0,
      morale: Number(morale ? morale(p) : p.morale) || 0,
      bench: Number(p.benchedRun) || 0,
      starts: starts.has(p.id),
      fit: !(absent ? absent(state, p) : p.absence) && !p.refusing,
      trains: !p.isUser && kept[p.id] !== "ceiling", // ("past" his potential it only does less)
    }));
  }

  /** what the coach says about the last matches: made once per series, so it stays what he said @param {any} state @param {any} coach */
  function talk(state, coach) {
    const a = data(state);
    const last = a.matches[0];
    if (!last) return null;
    const d = store.get(state);
    if (!d.talk || d.talk.fixture !== last.id || d.talk.season !== last.season) {
      const all = T.pick(T.findings(a, { squad: squadNow(state) }), coach.tier >= 2 ? 3 : 2);
      d.talk = { fixture: last.id, season: last.season, said: all.map((f) => ({ kind: f.kind, vars: f.vars, act: f.act })), taken: null, seen: false };
    }
    return d.talk;
  }
  /** a finding as the page shows it @param {any} f @param {number} i @param {any} t the talk @param {any} state */
  function shown(f, i, t, state) {
    const text = /** @type {any} */ (T.TEXT)[f.kind];
    if (!text) return null;
    return { i, kind: f.kind, good: T.GOOD.has(f.kind), says: ctx.t(text[0], f.vars), todo: ctx.t(text[1], f.vars), pid: f.act ? f.act.pid : null, act: f.act ? f.act.type : null, can: !!f.act && t.taken == null && !stops(state, f.act), taken: t.taken === i };
  }
  /** why a suggestion cannot be taken now, or null @param {any} state @param {any} act */
  function stops(state, act) {
    const team = teamOf(state);
    if (state.pendingMatch != null) return fail("Erst nach dem Match.", "After the match.");
    if (!team || !team.playerIds.includes(act.pid)) return fail("Der Spieler ist nicht mehr in deinem Kader.", "The player is no longer in your squad.");
    if (act.type === "start") {
      const now = squadNow(state);
      const inn = now.find((/** @type {any} */ p) => p.id === act.pid);
      const out = now.find((/** @type {any} */ p) => p.id === act.out);
      if (!inn || !out || !inn.fit || inn.starts || !out.starts) return fail("Die Aufstellung hat sich geändert.", "The line-up has changed.");
    }
    return null;
  }

  /** the suggestion is done: exactly what the user could do by hand @param {any} state @param {any} act */
  function carryOut(state, act) {
    const no = stops(state, act);
    if (no) return no;
    const team = teamOf(state);
    if (act.type === "start") {
      const order = [...(team.lineup || []), ...team.playerIds.filter((/** @type {any} */ id) => !(team.lineup || []).includes(id))];
      const a = order.indexOf(act.pid);
      const b = order.indexOf(act.out);
      [order[a], order[b]] = [order[b], order[a]];
      team.playerIds = order;
      team.lineup = order.slice(0, 3);
      return { ok: true };
    }
    const plan = lg("trainingPlan");
    const set = lg("setTrainingSlot");
    if (!plan || !set) return fail("Training gibt es hier nicht.", "There is no training here.");
    const was = plan(state).map((/** @type {any} */ s) => (s && s.pid != null ? s.pid : null));
    const now = T.moreTraining(was, act.pid);
    for (let i = 0; i < now.length; i++) {
      if (now[i] === was[i]) continue;
      const r = set(state, i, now[i], Math.random);
      if (r && r.ok === false) return { ok: false, error: r.error || ctx.t(L("Das ging nicht.", "That did not work.")) };
    }
    return { ok: true };
  }

  /** @param {any} state @param {number} i */
  function take(state, i) {
    const coach = isManager(state) ? member(state, "assistant_coach") : null;
    if (!coach) return fail("Dafür brauchst du einen Co-Trainer.", "You need an assistant coach for this.");
    const t = talk(state, coach);
    const f = t && t.said[i];
    if (!f || !f.act) return fail("Diesen Vorschlag gibt es nicht mehr.", "This suggestion is gone.");
    if (t.taken != null) return fail("Einen Vorschlag habt ihr schon umgesetzt.", "You already took a suggestion.");
    const r = carryOut(state, f.act);
    if (!r.ok) return r;
    t.taken = i;
    t.seen = true;
    return { ok: true, act: f.act.type };
  }

  /** "Automatic": the coach does his first suggestion himself, once per series @param {any} state */
  function day(state) {
    if (!isManager(state) || !ctx.settings.get("auto", state) || state.pendingMatch != null) return;
    const coach = member(state, "assistant_coach");
    if (!coach) return;
    const t = talk(state, coach);
    if (!t || t.taken != null || t.tried) return;
    t.tried = true;
    const i = t.said.findIndex((/** @type {any} */ f) => f.act && !stops(state, f.act));
    if (i >= 0 && carryOut(state, t.said[i].act).ok) (t.taken = i), (t.auto = true);
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ { state }) => {
    try {
      day(state);
    } catch (e) {
      log.warn("the coach's own suggestion failed:", e);
    }
  });

  // ------------------------------------------------------------------ where the user drove (matches in Rocket League)

  /** the club's match that was started last: its report can come after the career has counted the series */
  let started = { id: /** @type {any} */ (null), at: 0 };
  const clubMatch = (/** @type {any} */ state, /** @type {any} */ id) => {
    const f = id == null ? null : (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === id);
    if (!f || (f.homeId !== state.userTeamId && f.awayId !== state.userTeamId)) return null;
    return A.counts({ ...f, played: true, games: [1] }) ? f : null;
  };
  ctx.events.on("bm:match-report", (/** @type {any} */ r) => {
    try {
      const state = ctx.game.state();
      if (!state || !r || r.online || !r.heat || !(r.heat.samples > 0)) return;
      const id = state.pendingMatch != null ? state.pendingMatch : Date.now() - started.at < 3 * 3600e3 ? started.id : null;
      const f = clubMatch(state, id);
      if (!f) return;
      const d = store.get(state);
      d.heats = HEAT.keep(d.heats, `${state.season}:${f.id}`, r.heat);
      cache = null;
    } catch (e) {
      log.warn("the heatmap of this match was not kept:", e);
    }
  });
  ctx.events.on("game:match-starting", (/** @type {any} */ { state }) => {
    if (state && state.pendingMatch != null) started = { id: state.pendingMatch, at: Date.now() };
  });
  // (the game sets its match a moment after it was asked to start one)
  ctx.events.on("game:snapshot", (/** @type {any} */ { state }) => {
    if (state && state.pendingMatch != null && state.pendingMatch !== started.id) started = { id: state.pendingMatch, at: Date.now() };
  });

  // ------------------------------------------------------------------ the page

  function view() {
    const state = ctx.game.state();
    if (!state) return null;
    const manager = isManager(state);
    if (!teamOf(state)) return { manager, none: true };
    const a = data(state);
    const analyst = manager ? member(state, "data_analyst") : null;
    const coach = manager ? member(state, "assistant_coach") : null;
    const open = !manager || !!analyst || !staff();
    const heats = ctx.store.has(state) ? store.get(state).heats || {} : {};
    const matches = a.matches.map((/** @type {any} */ m) => ({ ...m, heat: heats[`${m.season}:${m.id}`] ? HEAT.open(heats[`${m.season}:${m.id}`]) : null }));
    const t = coach ? talk(state, coach) : null;
    return {
      manager,
      userId: state.userPlayerId,
      season: a.season,
      now: a.now,
      date: a.date,
      team: a.teamId,
      matches,
      five: a.five,
      open,
      analyst,
      coach,
      loans: manager && !!member(state, "loan_manager"),
      // what the page beyond the last matches needs, only when somebody works on it
      ...(open ? { club: a.club, average: a.average, people: a.people, sums: a.team, clubs: a.clubs, pool: a.pool } : {}),
      talk: t ? { seen: !!t.seen, taken: t.taken, auto: !!t.auto, list: t.said.map((/** @type {any} */ f, /** @type {number} */ i) => shown(f, i, t, state)).filter(Boolean) } : null,
      auto: manager ? !!ctx.settings.get("auto", state) : false,
    };
  }

  const guard = (/** @type {(state: any, p: any) => any} */ fn) => (/** @type {any} */ p) => {
    const state = ctx.game.state();
    if (!state) return fail("Keine Karriere geladen.", "No career loaded.");
    try {
      return fn(state, p || {});
    } catch (e) {
      log.error("action failed:", e);
      return { ok: false, error: String((e && /** @type {any} */ (e).message) || e) };
    }
  };
  ctx.actions.register("view", () => view());
  ctx.actions.register("take", guard((state, p) => take(state, Number(p.i))), { saves: true });
  ctx.actions.register("seen", guard((state) => {
    const d = store.get(state);
    if (d.talk) d.talk.seen = true;
    return { ok: true };
  }));
  ctx.actions.register("auto", guard((state, p) => (ctx.settings.set("auto", !!p.on, state), { ok: true })), { saves: true });

  return { view, take, day, data, squadNow, talk };
};
