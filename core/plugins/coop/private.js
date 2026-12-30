// @ts-check
"use strict";

/**
 * A private match with friends, just for fun (jalon, issue 212): you against each other or together, 1v1 to 3v3, as long
 * as you like, with bots in the empty seats if you want them. It runs like every match together (the host's Rocket League
 * is the lobby, match.js), but nothing of the career hears of it: no result, no stats, no MMR, no day that passes. Only a
 * small book is kept with each friend: how often who won.
 */

const PREPARE_MS = 3 * 60 * 1000;
const POLL_MS = 1000;
const ASK_AGAIN_MS = 20 * 1000;
const MINUTES = [3, 5, 7, 10];

/**
 * What was picked, checked: { mode, seconds, fill, rules, blue: [ids], orange: [ids] } or { error }.
 * @param {any} q { mode, minutes, fill, rules, against: [ids], out: [ids] } @param {string[]} party the friends who are there
 */
function planOf(q, party) {
  const o = q && typeof q === "object" ? q : {};
  const out = new Set(Array.isArray(o.out) ? o.out : []);
  const against = new Set(Array.isArray(o.against) ? o.against : []);
  const people = party.filter((id) => !out.has(id));
  if (!people.length) return { error: "alone" };
  const orange = people.filter((id) => against.has(id));
  const blue = people.filter((id) => !against.has(id));
  const need = Math.max(blue.length + 1, orange.length, 1);
  const mode = [1, 2, 3].includes(Number(o.mode)) ? Number(o.mode) : 0;
  if (need > 3 || (mode && need > mode)) return { error: "sides" };
  const size = mode || need;
  const fill = o.fill === true;
  // nobody to play against, and no bots wanted
  if (!orange.length && !fill) return { error: "nobody" };
  return { mode: size, seconds: (MINUTES.includes(Number(o.minutes)) ? Number(o.minutes) : 5) * 60, fill, rules: o.rules === true, blue, orange };
}

/** the book with a friend after a match: how often each of you won against each other, and how often you won together */
function count(book, { with: together, won }) {
  const b = { you: 0, them: 0, won: 0, lost: 0, ...(book || {}) };
  if (together) b[won ? "won" : "lost"]++;
  else b[won ? "you" : "them"]++;
  return b;
}

/**
 * @param {{ ctx: any, log: any, safe: Function, state: () => any, isCareer: (s: any) => boolean, partyFriends: () => any[], busy: () => boolean, guest: () => boolean,
 *   tell: (id: string, type: string, body: any) => void, startMatch: (m: any) => Promise<any>, cancelMatch: (id: string) => boolean,
 *   setPhase: (ph: string) => void, whoIs: (id: string) => string, data: () => any, save: () => void, changed: () => void, pollMs?: number, prepareMs?: number }} api
 */
function makePrivate(api) {
  const { ctx, log, safe } = api;
  const L = (/** @type {string} */ de, /** @type {string} */ en, /** @type {any} */ v) => ctx.t({ de, en }, v);
  /** the match that is being made or played: { id, plan, friends, stage, waits, cancelled } */
  /** @type {any} */ let run = null;
  /** the last one, for "again": { q, score, won, names } */
  /** @type {any} */ let last = null;
  /** @type {any} */ let error = null;

  const book = () => {
    const d = api.data();
    if (!d.fun || typeof d.fun !== "object") d.fun = {};
    return d.fun;
  };
  const mutators = () => (ctx.services.has("mutators") ? ctx.services.get("mutators") : null);

  /** bots for the empty seats: players of the career about as good as the user, nobody twice */
  function bots(/** @type {any} */ s, /** @type {any} */ plan, /** @type {any[]} */ friends) {
    const need = { 0: plan.mode - 1 - plan.blue.length, 1: plan.mode - plan.orange.length };
    if (!plan.fill || need[0] + need[1] <= 0) return [];
    const carFor = ctx.game.get("main", "botCarFor");
    const e = (/** @type {string} */ n) => ctx.game.get("league", n);
    if (typeof carFor !== "function") throw new Error("the game's botCarFor is missing");
    const here = new Set([s.userPlayerId, ...friends.map((f) => f.pid)]);
    const me = (s.players || []).find((/** @type {any} */ p) => p.id === s.userPlayerId);
    const want = Number(me && me.rating) || 75;
    const pool = (s.players || []).filter((/** @type {any} */ p) => p && p.name && !p.retired && !p.rlcCoop && !here.has(p.id) && p.teamId != null).sort((/** @type {any} */ a, /** @type {any} */ b) => Math.abs(a.rating - want) - Math.abs(b.rating - want)).slice(0, 24);
    const diff = { ...e("difficultyOf")(s), botSystem: e("botSystemOf")(s).id, rlcCoop: true };
    const out = [];
    for (const team of [0, 1])
      for (let k = 0; k < need[/** @type {0|1} */ (team)] && pool.length; k++) {
        const p = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
        const car = carFor(p, team, 0, (s.teams || []).find((/** @type {any} */ t) => t.id === p.teamId) || null, team === 0, diff, k, 0);
        if (car) out.push({ ...car, name: String(car.name || p.name).slice(0, 32) });
      }
    return out;
  }

  /** every friend's Rocket League is open and reachable; whoever is not there in time ends it */
  async function ready(/** @type {any} */ mine, /** @type {string} */ label, /** @type {any} */ rules) {
    const ids = new Set(mine.ids);
    const ask = (/** @type {any} */ f, /** @type {boolean} */ again) => api.tell(f.id, "match:prepare", { label, ...(again ? { again: true } : {}), ...(rules ? { mutators: rules } : {}) });
    for (const f of api.partyFriends()) if (ids.has(f.id)) ask(f, false);
    const end = Date.now() + (api.prepareMs || PREPARE_MS);
    let asked = Date.now();
    for (;;) {
      if (mine.cancelled) return null;
      const now = api.partyFriends().filter((f) => ids.has(f.id));
      if (now.length < ids.size) throw new Error("left");
      const missing = now.filter((f) => !f.online || f.game !== "ready" || f.direct === false);
      if (!missing.length) return now;
      if (Date.now() > end) {
        const f = missing[0];
        throw new Error(!f.online ? "offline" : f.game === "ready" ? "link" : "game");
      }
      if (Date.now() - asked >= ASK_AGAIN_MS) {
        asked = Date.now();
        for (const f of missing) if (f.online && f.game !== "ready") ask(f, true);
      }
      const names = missing.map((f) => f.name);
      if (names.join() !== mine.waits.join()) (mine.waits = names), api.changed();
      await new Promise((r) => setTimeout(r, api.pollMs || POLL_MS));
    }
  }

  async function play(/** @type {any} */ mine, /** @type {any} */ q) {
    const { plan } = mine;
    const label = L("Privates Match {n}v{n}", "Private match {n}v{n}", { n: plan.mode });
    try {
      const m = plan.rules ? mutators() : null;
      const set = m ? m.chosen("kickoff") : null;
      const friends = await ready(mine, label, set);
      if (!friends) return;
      mine.waits = [];
      mine.friends = friends;
      const s = api.state();
      const cars = bots(s, plan, friends);
      ctx.events.emit("forfeits:over", null); // nobody gives up here, and what the last match had is gone
      api.setPhase("starting");
      const r = await api.startMatch({
        id: mine.id,
        mode: plan.mode,
        friends: friends.map((/** @type {any} */ f) => ({ id: f.id, name: f.name, team: plan.orange.includes(f.id) ? 1 : 0 })),
        cars,
        blueName: L("Blau", "Blue"),
        orangeName: "Orange",
        seconds: plan.seconds,
        pids: cars.map((/** @type {any} */ c) => Number(c.pid)).filter((/** @type {number} */ n) => n > 0),
        kind: "career", // (never "ranked": no MMR, no search again, no quick chat of ranked)
        label,
        ...(set && m ? { tags: m.tagsOf(set), mutators: set } : {}),
      });
      if (run !== mine) return;
      if (!r || !r.ok) throw new Error((r && r.why) || "error");
      mine.stage = "playing";
      api.setPhase("playing");
      last = { q };
      api.changed();
    } catch (e) {
      if (run !== mine) return;
      const why = String((e && /** @type {Error} */ (e).message) || "error");
      log.warn(`private match: it did not start: ${why}`);
      for (const id of mine.ids) api.tell(id, "match:over", { match: mine.id, why: "not ready" });
      run = null;
      error = why;
      api.setPhase("idle");
      ctx.ui.push("private", { kind: "failed", why });
      api.changed();
    }
  }

  function start(/** @type {any} */ q) {
    const s = api.state();
    if (!api.isCareer(s)) return { ok: false, error: "career" };
    if (api.guest()) return { ok: false, error: "guest" };
    if (run || api.busy() || s.pendingMatch != null) return { ok: false, error: "busy" };
    const there = api.partyFriends().filter((f) => f.online);
    const plan = /** @type {any} */ (planOf(q, there.map((f) => f.id)));
    if (plan.error) return { ok: false, error: plan.error };
    error = null;
    const mine = (run = { id: `p${(Date.now() % 1e9).toString(36)}`, plan, ids: [...plan.blue, ...plan.orange], friends: [], stage: "wait", waits: [], cancelled: false });
    log.info(`private match ${plan.mode}v${plan.mode}, ${plan.seconds / 60} min: with ${plan.blue.length}, against ${plan.orange.length} friend(s)${plan.fill ? ", bots in the empty seats" : ""}`);
    void play(mine, q);
    api.changed();
    return { ok: true };
  }
  function stop() {
    if (!run) return { ok: true };
    const was = run;
    was.cancelled = true;
    run = null;
    if (!api.cancelMatch(was.id)) for (const id of was.ids) api.tell(id, "match:over", { match: was.id, why: "cancelled" });
    api.setPhase("idle");
    api.changed();
    return { ok: true };
  }

  ctx.events.on("coop:stage", (/** @type {any} */ ev) => {
    if (run && ev && ev.match === run.id && ev.stage !== run.stage) (run.stage = ev.stage), api.changed();
  });
  ctx.events.on("coop:result", (/** @type {any} */ ev) =>
    safe("private match", () => {
      const was = run;
      if (!was || !ev || ev.match !== was.id) return;
      run = null;
      api.setPhase("idle");
      const [a, b] = ev.score || [0, 0];
      const won = a > b;
      const all = book();
      for (const f of was.friends) {
        const who = api.whoIs(f.id) || f.id;
        all[who] = count(all[who], { with: !was.plan.orange.includes(f.id), won });
        // the friend's own score first
        api.tell(f.id, "match:over", { match: was.id, why: was.plan.orange.includes(f.id) ? `fun ${b}:${a}` : `fun ${a}:${b}` });
      }
      api.save();
      last = { ...(last || {}), score: [a, b], won, names: was.friends.map((/** @type {any} */ f) => f.name) };
      log.info(`private match: ${a}:${b}`);
      ctx.ui.push("private", { kind: "result", score: [a, b], won });
      api.changed();
    })
  );
  ctx.events.on("coop:failed", (/** @type {any} */ ev) => {
    if (!run || !ev || ev.match !== run.id || run.stage !== "playing") return; // (a start that fails says so in play())
    run = null;
    api.setPhase("idle");
    ctx.ui.push("private", { kind: "gone" });
    api.changed();
  });

  return {
    start,
    stop,
    again: () => (last && last.q ? start(last.q) : { ok: false, error: "alone" }),
    view: () => ({
      run: run ? { stage: run.stage, waits: run.waits, mode: run.plan.mode } : null,
      last: last && last.score ? { score: last.score, won: last.won } : null,
      error,
      minutes: MINUTES,
      rules: mutators() ? mutators().names(mutators().chosen("kickoff")) : [],
      /** the book with a friend */
      book: (/** @type {string} */ id) => book()[api.whoIs(id) || id] || null,
    }),
  };
}

module.exports = { makePrivate, planOf, count, MINUTES };
