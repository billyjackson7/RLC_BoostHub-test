// @ts-check
"use strict";

/**
 * The career as a creator (main process, path.js): whoever chooses it plays the same world for other goals. The channels are the
 * ones there are (creator-hub, creator-career); this gives them a way up: contracts with real clubs that do not need a place in
 * the line-up, the RLCS as a co-stream, an invitation to a Major, the award at the season's end. It can be begun and left at any
 * time, also beside a career as a player.
 *
 * only: the user wants to be a creator and no pro. Then nobody offers them a place as a player and nobody asks when they go
 * pro; whoever makes such an offer or writes such a line asks the service for it (only). Ranked, cups, the contracts on this
 * path and a contract with a club that is there already stay. Without a choice (every older save) it is both, as it was.
 */
const C = require("./path");
const { L } = C;
const DAY = 864e5;
const OFFERS = 2;

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ on: false, only: false, since: "", step: 0, offers: [], deal: null, seen: {}, last: "", week: { from: "", streams: 0, posts: 0 }, base: null, casts: [], guest: [], awards: [], season: 0, sizes: {}, earned: 0 }) });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => (typeof ctx.t === "function" ? ctx.t(x, v) : String(x.en).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? v[k] : m)));
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const svc = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);
  const alive = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players) && ctx.career.isPlayer(s);
  const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
  const plus = (/** @type {string} */ iso, /** @type {number} */ n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const me = (/** @type {any} */ s) => s.players.find((/** @type {any} */ p) => p && p.id === s.userPlayerId) || null;
  const teamOf = (/** @type {any} */ s, /** @type {any} */ id) => (s.teams || []).find((/** @type {any} */ x) => x && x.id === id) || null;
  const real = (/** @type {any} */ s, /** @type {number} */ n) => {
    const f = safe("economy", () => ctx.game.get("league", "realMoney"), null);
    return Math.round(n * (typeof f === "function" ? (f(s) ? 1 : 10) : s.economy === "real" ? 1 : 10));
  };
  const no = (/** @type {any} */ x) => ({ ok: false, message: t(x) });

  /** the channels now: { youtube, twitch, tiktok, total, streams, posts } or null */
  function size(/** @type {any} */ s) {
    const h = svc("creator-hub"), b = svc("boostok");
    const n = h && typeof h.numbers === "function" ? h.numbers(s) : null;
    if (!n) return null;
    const tk = b && typeof b.numbers === "function" ? safe("BoosTok", () => b.numbers(s), null) : null;
    const tiktok = C.num(tk && tk.followers);
    return { youtube: n.youtube.subs, twitch: n.twitch.followers, tiktok, total: n.youtube.subs + n.twitch.followers + tiktok, streams: n.twitch.streams, posts: n.youtube.videos + C.num(tk && tk.posts) };
  }

  // ------------------------------------------------------------------ contracts

  function offer(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ z, /** @type {() => number} */ rand) {
    d.offers = d.offers.filter((/** @type {any} */ x) => x.open >= s.currentDate && teamOf(s, x.team));
    if (d.deal || d.offers.length >= OFFERS || rand() > 0.12) return;
    const u = me(s);
    const list = (s.teams || []).filter((/** @type {any} */ x) => x && !x.national && !x.duelSide && !x.rlcFreeAgent && !x.rlcClosed && x.id !== (u && u.teamId) && C.wants(z.total, C.num(x.followers)) && !d.offers.some((/** @type {any} */ y) => y.team === x.id));
    if (!list.length) return;
    // the bigger ones among those who would take one are more likely to ask
    const club = list.sort((/** @type {any} */ a, /** @type {any} */ b) => C.num(b.followers) - C.num(a.followers))[Math.floor(Math.pow(rand(), 1.5) * list.length)];
    const pay = real(s, C.payOf(z.total, C.num(club.followers), rand()));
    d.offers.push({ id: `${club.id}:${s.currentDate}`, team: club.id, name: club.name, pay, open: plus(s.currentDate, 9) });
    ctx.career.mail({ title: t(L("{club} will dich als Creator", "{club} want you as a creator"), { club: club.name }), body: t(L("Kein Platz im Kader, sondern vor der Kamera: {club} bietet dir einen Content-Vertrag. Du findest ihn unter Creator-Weg.", "Not a place in the squad, but in front of the camera: {club} offer you a content contract. You find it under Creator path."), { club: club.name }), type: "news" }, s);
  }
  function sign(/** @type {any} */ s, /** @type {any} */ q) {
    const d = store.get(s);
    const x = d.offers.find((/** @type {any} */ y) => y.id === (q && q.id));
    if (!x) return no(L("Dieses Angebot gibt es nicht mehr.", "This offer is gone."));
    if (q.no) return (d.offers = d.offers.filter((/** @type {any} */ y) => y !== x)), { ok: true };
    const z = size(s);
    if (!z) return no(L("Deine Kanäle sind gerade nicht da.", "Your channels are not there right now."));
    d.deal = { team: x.team, name: x.name, pay: x.pay, from: s.currentDate, until: plus(s.currentDate, C.TERM), missed: 0 };
    d.offers = [];
    d.week = { from: s.currentDate, streams: z.streams, posts: z.posts };
    const u = me(s);
    const club = teamOf(s, x.team);
    ctx.career.post({ kind: "club", authorId: -1, clubId: x.team, name: x.name, handle: (club && club.handle) || String(x.name).replace(/\W+/g, "").toLowerCase(), followers: C.num(club && club.followers), verified: true, text: t(L("Willkommen in der Familie, {name}! Unser neuer Creator 🎥", "Welcome to the family, {name}! Our new creator 🎥"), { name: u.name }), targetId: u.id }, s);
    ctx.career.remember({ type: "creator:signed", text: `${u.name} signed with ${x.name} as a creator`, players: [u.id], teams: [x.team], data: { pay: x.pay } }, s);
    return { ok: true, text: t(L("Unterschrieben: {club}", "Signed: {club}"), { club: x.name }) };
  }
  /** the week on a contract: paid when enough was made, warned when not, out after three */
  function week(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ z) {
    if (!d.week.from) d.week = { from: s.currentDate, streams: z.streams, posts: z.posts };
    if (days(d.week.from, s.currentDate) < 7) return;
    const made = { streams: z.streams - d.week.streams, posts: z.posts - d.week.posts };
    d.week = { from: s.currentDate, streams: z.streams, posts: z.posts };
    const k = d.deal;
    if (!k) return;
    const club = teamOf(s, k.team);
    if (!club) return void (d.deal = null);
    const did = made.streams >= C.DUTY.streams && made.posts >= C.DUTY.posts;
    if (did) {
      k.missed = 0;
      ctx.career.money(k.pay, t(L("Content-Vertrag: {club}", "Content contract: {club}"), { club: k.name }), s);
      d.earned += k.pay;
      club.followers = Math.round(C.num(club.followers) + z.total * 0.0015 + 5);
    } else {
      k.missed++;
      // (half of it for half the work)
      if (made.streams + made.posts > 0) ctx.career.money(Math.round(k.pay / 2), t(L("Content-Vertrag: {club}", "Content contract: {club}"), { club: k.name }), s), (d.earned += Math.round(k.pay / 2));
      const out = k.missed >= 3;
      ctx.career.mail({ title: t(out ? L("{club} beendet deinen Content-Vertrag", "{club} end your content contract") : L("{club}: Diese Woche kam zu wenig", "{club}: too little this week"), { club: k.name }), body: t(out ? L("Drei Wochen in Folge ohne die abgemachten Streams und Beiträge. Schade.", "Three weeks in a row without the streams and posts that were agreed. A pity.") : L("Abgemacht sind {a} Streams und {b} Videos oder Clips pro Woche.", "Agreed were {a} streams and {b} videos or clips a week."), { a: C.DUTY.streams, b: C.DUTY.posts }), type: "news" }, s);
      if (out) return void (d.deal = null);
    }
    if (s.currentDate >= k.until) {
      d.deal = null;
      const again = real(s, C.payOf(z.total, C.num(club.followers), 0.8));
      if (did) d.offers.push({ id: `${club.id}:${s.currentDate}`, team: club.id, name: club.name, pay: Math.max(again, k.pay), open: plus(s.currentDate, 14), again: true });
    }
  }

  // ------------------------------------------------------------------ the RLCS on the own channel

  const EVENTS = new Set(["major", "worlds", "open", "lcq"]);
  /** the event one can co-stream today: { e, big } or null */
  function onAir(/** @type {any} */ s) {
    const e = (s.events || []).filter((/** @type {any} */ x) => x && EVENTS.has(String(x.kind)) && x.stage !== "done" && String(x.startDate) <= s.currentDate && String(x.endDate) >= s.currentDate).sort((/** @type {any} */ a, /** @type {any} */ b) => Number(["major", "worlds"].includes(b.kind)) - Number(["major", "worlds"].includes(a.kind)))[0];
    return e ? { e, big: ["major", "worlds"].includes(String(e.kind)) } : null;
  }
  const castKey = (/** @type {any} */ s, /** @type {any} */ e) => `${s.season}:${e.id}:${s.currentDate}`;
  function cast(/** @type {any} */ s) {
    const d = store.get(s);
    const z = size(s);
    const a = onAir(s);
    if (!d.on || !z || z.total < C.STEPS[2].at) return no(L("Co-Streams gibt es ab 15'000 Followern.", "Co-streams come with 15,000 followers."));
    if (!a) return no(L("Heute läuft nichts.", "Nothing is on today."));
    if (d.casts.includes(castKey(s, a.e))) return no(L("Für heute bist du durch.", "You are done for today."));
    const u = me(s);
    const playing = (s.fixtures || []).some((/** @type {any} */ f) => f && !f.played && f.date === s.currentDate && u && (f.homeId === u.teamId || f.awayId === u.teamId) && f.eventId === a.e.id);
    if (playing) return no(L("Heute spielst du selbst.", "You play yourself today."));
    const r = C.costream({ twitch: z.twitch, total: z.total, big: a.big, dice: ctx.career.rand(`path:cast:${castKey(s, a.e)}`)() });
    const money = real(s, r.money);
    svc("creator-hub").add(s, { twitch: r.follows });
    ctx.career.money(money, t(L("Co-Stream: {ev}", "Co-stream: {ev}"), { ev: a.e.name }), s);
    d.earned += money;
    d.casts = [castKey(s, a.e), ...d.casts].slice(0, 40);
    if (u) ctx.career.nudge(u, { fatigue: 3 }, "co-stream");
    ctx.career.remember({ type: "creator:costream", text: `${u && u.name} co-streamed ${a.e.name}`, players: [s.userPlayerId], data: { viewers: r.viewers } }, s);
    return { ok: true, text: t(L("{n} Leute haben mitgeschaut: +{f} Follower", "{n} people watched along: +{f} followers"), { n: r.viewers.toLocaleString("en-US"), f: r.follows.toLocaleString("en-US") }) };
  }
  /** a known name gets an invitation to every Major, once: a creator match on the big stage */
  function guest(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ z) {
    if (z.total < C.STEPS[3].at) return;
    for (const e of s.events || []) {
      if (!e || !["major", "worlds"].includes(String(e.kind)) || e.stage === "done" || days(s.currentDate, String(e.startDate)) !== 5) continue;
      const key = `${s.season}:${e.id}`;
      if (d.guest.includes(key)) continue;
      d.guest = [key, ...d.guest].slice(0, 12);
      const f = Math.round(400 + z.total * 0.004);
      svc("creator-hub").add(s, { youtube: Math.round(f / 2), twitch: Math.round(f / 2) });
      const fee = real(s, Math.round(500 + z.total * 0.01));
      ctx.career.money(fee, t(L("Gast bei {ev}", "Guest at {ev}"), { ev: e.name }), s);
      d.earned += fee;
      ctx.career.mail({ title: t(L("Du bist Gast bei {ev}", "You are a guest at {ev}"), { ev: e.name }), body: t(L("Du spielst im Creator-Match auf der grossen Bühne. Reise und Gage sind bezahlt, {n} neue Leute folgen dir schon jetzt.", "You play in the creator match on the big stage. Travel and fee are paid, {n} new people follow you already."), { n: f.toLocaleString("en-US") }), type: "news" }, s);
    }
  }

  // ------------------------------------------------------------------ the season's award

  function turn(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ z) {
    if (!d.season) return void Object.assign(d, { season: s.season, base: z.total });
    if (d.season === s.season) return;
    const all = ctx.career.creators ? ctx.career.creators.list({}) : [];
    const rand = ctx.career.rand(`path:award:${d.season}`);
    const others = all.filter((/** @type {any} */ c) => C.num(c.followers) > 20000).slice(0, 40).map((/** @type {any} */ c) => ({ name: c.name, now: C.num(c.followers) * (1 + rand() * 0.35), then: C.num(c.followers) }));
    const u = me(s);
    const mine = z.total >= C.STEPS[4].at || (z.total >= C.STEPS[3].at && z.total > C.num(d.base) * 2.5) ? [{ name: u.name, now: z.total, then: Math.max(500, C.num(d.base)), me: true }] : [];
    const list = C.award([...others, ...mine]);
    const place = list.findIndex((/** @type {any} */ x) => x.me) + 1;
    d.awards = [{ s: d.season, first: (list[0] || {}).name || "", place, list: list.map((/** @type {any} */ x) => ({ name: x.name, me: !!x.me })) }, ...d.awards].slice(0, 12);
    if (list[0]) ctx.career.news({ headline: t(L("Creator des Jahres: {name}", "Creator of the year: {name}"), { name: list[0].name }), body: t(L("Die Szene hat gewählt. Dahinter: {rest}.", "The scene has voted. Behind them: {rest}."), { rest: list.slice(1, 4).map((/** @type {any} */ x) => x.name).join(", ") }), category: "league", ...(place === 1 ? { playerId: u.id } : {}) }, s);
    if (place === 1) {
      ctx.career.money(real(s, 15000), t(L("Creator des Jahres", "Creator of the year")), s);
      ctx.career.remember({ type: "creator:award", text: `${u.name} is creator of the year`, players: [u.id], data: { season: d.season } }, s);
    }
    Object.assign(d, { season: s.season, base: z.total });
  }

  // ------------------------------------------------------------------ day by day

  function day(/** @type {any} */ s) {
    if (!alive(s) || !ctx.store.has(s)) return;
    const d = store.get(s);
    const z = d.on ? size(s) : null;
    if (!z) return;
    const step = C.stepOf(z.total);
    if (step > d.step) {
      d.step = step;
      const x = C.STEPS[step];
      ctx.career.mail({ title: t(L("Neue Stufe: {name}", "New step: {name}"), { name: t(x.name) }), body: t(x.gives), type: "news" }, s);
      ctx.ui.push("step", { name: t(x.name), text: t(x.gives) });
    }
    offer(s, d, z, ctx.career.rand(`path:${s.currentDate}`));
    week(s, d, z);
    guest(s, d, z);
    turn(s, d, z);
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  const only = (/** @type {any} */ s) => alive(s) && ctx.store.has(s) && ((/** @type {any} */ d) => !!d.on && d.only === true)(store.get(s));
  /** only a creator, or a pro as well: told to the others, who take back what they have offered */
  function choose(/** @type {any} */ s, /** @type {boolean} */ yes) {
    const d = store.get(s);
    if (yes === (d.only === true)) return;
    d.only = yes;
    ctx.events.emit("creator-path:only", { state: s, only: yes });
  }
  // the game's own clubs that bid for the player: for somebody who is only a creator none of them comes up with a new one.
  // What is under way goes on (a club's answer, a contract with the own club)
  if (ctx.hooks.has("league:careerAppeal")) ctx.hooks.around("league:careerAppeal", (/** @type {Function} */ next, /** @type {any[]} */ ...args) => (only(ctx.game.state()) ? 0 : next(...args)), { priority: 1000 });
  else ctx.log.warn("league:careerAppeal was not found: clubs still bid for somebody who is only a creator");

  function start(/** @type {any} */ s, on = true, /** @type {any} */ q = {}) {
    if (!alive(s)) return no(L("Das geht nur in einer Spielerkarriere.", "This is for player careers only."));
    const d = store.get(s);
    d.on = on;
    if (on) {
      const z = size(s);
      Object.assign(d, { since: d.since || s.currentDate, step: z ? C.stepOf(z.total) : 0, season: s.season, base: z ? z.total : 0, week: { from: "", streams: 0, posts: 0 } });
    } else Object.assign(d, { offers: [], deal: null });
    choose(s, on && !!q.only);
    return { ok: true };
  }
  /** the other way on the way: one press, and back again with one */
  function want(/** @type {any} */ s, /** @type {any} */ q) {
    if (!alive(s) || !store.get(s).on) return no(L("Das geht nur auf dem Creator-Weg.", "This is for the creator path only."));
    choose(s, !!q.only);
    return { ok: true };
  }
  function view(/** @type {any} */ s) {
    if (!alive(s)) return null;
    const has = ctx.store.has(s);
    const d = has ? store.get(s) : null;
    const z = size(s);
    if (!z) return { on: false, off: true };
    const step = C.stepOf(z.total);
    const a = onAir(s);
    const next = C.STEPS[step + 1] || null;
    return {
      on: !!(d && d.on), only: only(s), name: (me(s) || {}).name, size: z, step, earned: d ? d.earned : 0,
      steps: C.STEPS.map((x, i) => ({ id: x.id, at: x.at, name: t(x.name), gives: t(x.gives), done: i <= step, now: i === step })),
      next: next ? { name: t(next.name), left: next.at - z.total } : null,
      offers: d ? d.offers.map((/** @type {any} */ x) => ({ id: x.id, name: x.name, pay: x.pay, again: !!x.again, days: Math.max(0, days(s.currentDate, x.open)) })) : [],
      deal: d && d.deal ? { name: d.deal.name, pay: d.deal.pay, days: Math.max(0, days(s.currentDate, d.deal.until)), missed: d.deal.missed, streams: Math.max(0, z.streams - d.week.streams), posts: Math.max(0, z.posts - d.week.posts), duty: C.DUTY, left: d.week.from ? Math.max(0, 7 - days(d.week.from, s.currentDate)) : 7 } : null,
      air: a ? { name: a.e.name, big: a.big, done: !!d && d.casts.includes(castKey(s, a.e)), able: z.total >= C.STEPS[2].at } : null,
      awards: d ? d.awards : [],
    };
  }
  ctx.actions.register("view", () => safe("view", () => view(ctx.game.state()), null));
  for (const [id, f] of /** @type {[string, Function][]} */ (Object.entries({ start: (/** @type {any} */ s, /** @type {any} */ q) => start(s, true, q), want, stop: (/** @type {any} */ s) => start(s, false), sign, cast }))) ctx.actions.register(id, (/** @type {any} */ q) => f(ctx.game.state(), q || {}), { saves: true });
  // the start of a career chose it: at once, or as soon as the game has made a player career of it
  /** @type {{ s: any, q: any } | null} */ let waits = null;
  const configureNew = (/** @type {any} */ s, /** @type {any} */ q) => {
    waits = alive(s) ? null : { s, q };
    return start(s, true, q || {});
  };
  ctx.events.on("game:career-loaded", (/** @type {any} */ e) => {
    const w = waits;
    waits = null;
    if (w && e && e.state === w.s) safe("new career", () => start(w.s, true, w.q || {}), null);
  });
  ctx.services.provide("creator-path", { configureNew, only, on: (/** @type {any} */ s) => alive(s) && ctx.store.has(s) && store.get(s).on, day });
};
