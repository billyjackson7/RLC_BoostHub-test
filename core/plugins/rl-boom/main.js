// @ts-check
"use strict";

/**
 * Rocket League today (issue 165): how many people play, and what happens when a really big streamer discovers the game.
 *
 *  - The number of players goes with the season and the weekend. A boom multiplies it for weeks (curve).
 *  - During a boom every channel of the user and of the pros grows faster, and once a sponsor pays on top.
 *  - The streamer is made up. The user can coach them on stream (from Bronze up), play a show for the new ones, or joke
 *    about them. The services: factor(state) for others who grow with it (own-server), star(state) for the start pages of
 *    YouTube and Twitch (creator-hub/world.js).
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const DAY = 864e5;
const LEN = 38;
const KEEP = 42;
const BASE = 92000;
const WAIT = /** @type {Record<string, [number, number]>} */ ({ rare: [220, 200], normal: [95, 130], often: [40, 55] });
/** made up, like everything they say */
const STARS = [
  { id: "kaylo", name: "Kaylo", size: 9400000 }, { id: "bigtuna", name: "BIGTUNA", size: 7100000 }, { id: "mellowjay", name: "mellowjay", size: 5200000 }, { id: "noxi", name: "Noxi", size: 11800000 },
  { id: "ottomatic", name: "OttoMatic", size: 4300000 }, { id: "pixelpapa", name: "PixelPapa", size: 6600000 }, { id: "daisyqueue", name: "daisyqueue", size: 8200000 },
];
const RANKS = [["bronze-1", "Bronze I"], ["silver-2", "Silver II"], ["gold-1", "Gold I"], ["gold-3", "Gold III"], ["platinum-2", "Platinum II"], ["diamond-1", "Diamond I"], ["diamond-3", "Diamond III"], ["champion-1", "Champion I"]].map((x) => x[1]);
const DOES = { coach: 3, show: 0, joke: 0 };

/** the boom on its day: 1 is a normal day @param {number} day @param {number} top the highest it gets */
function curve(day, top) {
  if (day < 0 || day > LEN) return 1;
  const up = Math.min(1, (day + 1) / 6);
  const down = day <= 6 ? 1 : Math.pow(1 - (day - 6) / (LEN - 6), 1.3);
  return 1 + (top - 1) * up * down;
}
/** people online at the day's peak @param {string} iso @param {number} luck 0..1 @param {number} factor @param {number} grown what earlier booms left */
function online(iso, luck, factor, grown) {
  const d = new Date(iso + "T00:00:00Z");
  const week = [1.1, 0.95, 0.94, 0.95, 0.97, 1.04, 1.12][d.getUTCDay()];
  const year = 1 + 0.07 * Math.cos(((d.getUTCMonth() + d.getUTCDate() / 31) / 12) * 2 * Math.PI);
  return Math.round((BASE * grown * week * year * (0.96 + luck * 0.08) * factor) / 10) * 10;
}

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ day: "", next: null, now: null, days: [], best: null, grown: 1, past: [], log: [] }) });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const svc = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);
  const plus = (/** @type {string} */ iso, /** @type {number} */ n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
  const alive = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players);
  const often = (/** @type {any} */ s) => ctx.settings.get("often", s);
  const nice = (/** @type {number} */ n) => Math.round(n).toLocaleString("en-US");
  const real = (/** @type {any} */ s, /** @type {number} */ n) => {
    const f = safe("economy", () => ctx.game.get("league", "realMoney"), null);
    return Math.round(n * (typeof f === "function" && !f(s) ? 10 : 1));
  };
  const starOf = (/** @type {any} */ b) => STARS.find((x) => x.id === b.star) || STARS[0];
  const factor = (/** @type {any} */ s) => {
    const b = alive(s) && ctx.store.has(s) && store.get(s).now;
    return b ? curve(days(b.from, s.currentDate), b.top) : 1;
  };
  const note = (/** @type {any} */ s, /** @type {any} */ d, /** @type {string} */ text, tone = "") => {
    d.log.unshift({ date: s.currentDate, text, tone });
    d.log.length = Math.min(d.log.length, 12);
  };
  const me = (/** @type {any} */ s) => s.players.find((/** @type {any} */ p) => p && p.id === s.userPlayerId) || null;
  const hub = (/** @type {any} */ s) => {
    const h = svc("creator-hub");
    const n = h && typeof h.numbers === "function" ? h.numbers(s) : null;
    return n ? { add: (/** @type {any} */ x) => h.add(s, x), reach: n.owner.followers + n.youtube.subs + n.twitch.followers, n } : null;
  };
  /** the next boom after a while @param {any} s */
  const later = (s) => {
    const w = WAIT[often(s)];
    return w ? plus(s.currentDate, w[0] + Math.floor(ctx.career.rand(`rl-boom:next:${s.currentDate}`)() * w[1])) : null;
  };

  function begin(/** @type {any} */ s, /** @type {any} */ d) {
    const rand = ctx.career.rand(`rl-boom:start:${s.currentDate}`);
    const fresh = STARS.filter((x) => !d.past.some((/** @type {any} */ p) => p.star === x.id));
    const x = (fresh.length ? fresh : STARS)[Math.floor(rand() * (fresh.length || STARS.length))];
    d.now = { star: x.id, from: s.currentDate, top: Math.round((1.5 + (x.size / 11800000) * 0.8 + rand() * 0.35) * 100) / 100, rank: 0, did: {}, coached: 0, last: null, paid: false, won: 0 };
    ctx.career.mail({ title: t(L("{name} spielt Rocket League", "{name} plays Rocket League"), { name: x.name }), body: t(L("Mit {n} Followern ist das der grösste Streamer, der das Spiel je angefasst hat. Die Server sind voll mit Neulingen. Wer jetzt Videos macht, streamt oder {name} hilft, wird gesehen.", "With {n} followers this is the biggest streamer who ever touched the game. The servers are full of new players. Whoever makes videos now, streams or helps {name} gets seen."), { name: x.name, n: nice(x.size) }) }, s);
    note(s, d, t(L("{name} spielt zum ersten Mal Rocket League.", "{name} plays Rocket League for the first time."), { name: x.name }), "good");
  }
  function end(/** @type {any} */ s, /** @type {any} */ d) {
    const b = d.now;
    const x = starOf(b);
    d.now = null;
    d.grown = Math.min(1.6, Math.round(d.grown * (1.03 + b.rank * 0.006) * 1000) / 1000);
    d.past.unshift({ star: x.id, name: x.name, from: b.from, to: s.currentDate, rank: RANKS[b.rank], peak: b.peak || 0, won: b.won });
    d.past.length = Math.min(d.past.length, 10);
    d.next = later(s);
    note(s, d, t(L("Der Boom ist vorbei. Ein Teil der Neuen bleibt.", "The boom is over. Some of the new players stay."), {}));
    ctx.career.remember({ type: "rl-boom", text: `${x.name} brought a boom to Rocket League`, players: b.coached && me(s) ? [s.userPlayerId] : [], data: { star: x.id } }, s);
  }

  function day(/** @type {any} */ s) {
    if (!alive(s)) return;
    const d = store.get(s);
    if (d.day === s.currentDate) return;
    d.day = s.currentDate;
    if (!d.next && !d.now) d.next = later(s) && plus(s.currentDate, 25 + Math.floor(ctx.career.rand(`rl-boom:first:${s.currentDate}`)() * 50));
    if (!d.now && d.next && s.currentDate >= d.next && WAIT[often(s)]) begin(s, d);
    const f = factor(s);
    const n = online(s.currentDate, ctx.career.rand(`rl-boom:online:${s.currentDate}`)(), f, d.grown);
    d.days.push({ d: s.currentDate, n });
    d.days = d.days.slice(-KEEP);
    if (d.now) d.now.peak = Math.max(d.now.peak || 0, n);
    if (!d.best || n > d.best.n) {
      if (d.best && n > d.best.n * 1.25 && d.now && !d.now.record) {
        d.now.record = true;
        note(s, d, t(L("Rekord: {n} Leute spielen gleichzeitig.", "Record: {n} people play at the same time."), { n: nice(n) }), "good");
      }
      d.best = { n, d: s.currentDate, by: d.now ? starOf(d.now).name : "" };
    }
    if (!d.now) return;
    const at = days(d.now.from, s.currentDate);
    // new players look for somebody to watch: the user's channels, and the pros they stumble over
    const h = hub(s);
    const more = f - 1;
    if (h && more > 0.05) {
      const by = (3 + h.reach * 0.0012) * more;
      h.add({ youtube: Math.round(by * (h.n.youtube.videos ? 1 : 0.3)), twitch: Math.round(by * (h.n.twitch.streams ? 0.8 : 0.25)) });
      d.now.won += Math.round(by);
      const u = me(s);
      if (u) u.followers = Math.round((Number(u.followers) || 0) + by * 0.6);
    }
    if (more > 0.05) for (const p of s.players) if (p && !p.retired && !p.isUser && p.id !== s.userPlayerId && (Number(p.followers) || 0) > 20000) p.followers = Math.round(p.followers * (1 + 0.0009 * more));
    if (at === 9 && !d.now.paid) {
      d.now.paid = true;
      const pay = real(s, Math.max(250, Math.min(20000, Math.round(((h && h.reach) || 0) * 0.02 * f))));
      if (ctx.career.money(pay, t(L("Sponsoren-Bonus: Boom", "Sponsor bonus: boom")), s)) note(s, d, t(L("Ein Sponsor zahlt wegen des Booms extra: {m}", "A sponsor pays extra because of the boom: {m}"), { m: "$" + nice(pay) }), "good");
    }
    if (at > LEN) end(s, d);
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  /** what the user does with the boom @param {any} s @param {any} q */
  function act(s, q) {
    const d = alive(s) ? store.get(s) : null;
    const b = d && d.now;
    const h = b && hub(s);
    if (!b) return { ok: false, error: t(L("Der Boom ist vorbei.", "The boom is over.")) };
    if (!h) return { ok: false, error: t(L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin.")) };
    const x = starOf(b);
    const u = me(s);
    const f = factor(s);
    const rand = ctx.career.rand(`rl-boom:${q.what}:${s.currentDate}`);
    const get = (/** @type {number} */ base) => {
      const n = Math.max(4, Math.round(Math.min(x.size * 0.0012, base + h.reach * 0.02) * f));
      h.add({ youtube: Math.round(n * 0.5), twitch: n });
      if (u) u.followers = Math.round((Number(u.followers) || 0) + n * 0.6);
      b.won += n;
      return n;
    };
    if (q.what === "coach") {
      if (b.last && days(b.last, s.currentDate) < DOES.coach) return { ok: false, error: t(L("{name} übt noch, was du gezeigt hast. Wieder ab dem {d}.", "{name} is still practising what you showed. Again from {d} on."), { name: x.name, d: plus(b.last, DOES.coach) }) };
      if (b.rank >= RANKS.length - 1) return { ok: false, error: t(L("{name} braucht dich nicht mehr.", "{name} does not need you any more."), { name: x.name }) };
      b.last = s.currentDate;
      b.coached++;
      const good = rand() < 0.78;
      if (good) b.rank++;
      if (u) ctx.career.nudge(u, { fatigue: 3, mind: good ? 1.5 : -0.5 }, "rl-boom: coached the streamer");
      const n = get(good ? 90 : 45);
      const text = good ? t(L("{name} ist jetzt {rank}. Der Chat feiert dich: +{n} Follower", "{name} is {rank} now. The chat celebrates you: +{n} followers"), { name: x.name, rank: RANKS[b.rank], n: nice(n) }) : t(L("{name} trifft den Ball nicht und lacht. Der Chat auch: +{n} Follower", "{name} misses the ball and laughs. So does the chat: +{n} followers"), { name: x.name, n: nice(n) });
      note(s, d, text, "good");
      if (b.rank === RANKS.length - 1) {
        b.top = Math.round((b.top + 0.3) * 100) / 100;
        ctx.career.mail({ title: t(L("{name} ist Champion", "{name} is a Champion"), { name: x.name }), body: t(L("Von Bronze bis Champion, und du hast es {name} beigebracht. Der Clip vom letzten Aufstieg geht um die Welt.", "From Bronze to Champion, and you taught {name}. The clip of the last promotion goes around the world."), { name: x.name }) }, s);
      }
      return { ok: true, text };
    }
    if (b.did[q.what] || !["show", "joke"].includes(q.what)) return { ok: false, error: t(L("Das hast du schon gemacht.", "You have done that already.")) };
    b.did[q.what] = s.currentDate;
    if (q.what === "show") {
      const pay = real(s, Math.max(300, Math.min(15000, Math.round(h.reach * 0.03 * f))));
      const n = get(160);
      ctx.career.money(pay, t(L("Showmatch für die Neuen", "Show match for the new players")), s);
      if (u) ctx.career.nudge(u, { fatigue: 5, mind: 2 }, "rl-boom: a show match");
      for (const p of s.players) if (p && p.teamId === s.userTeamId && s.userTeamId >= 0 && u && p.id !== u.id) ctx.career.relate(p.id, u.id, 1, "rl-boom: a show match together", s);
      const text = t(L("Volle Lobby, viel Lachen: {m} und +{n} Follower", "A full lobby, a lot of laughs: {m} and +{n} followers"), { m: "$" + nice(pay), n: nice(n) });
      note(s, d, text, "good");
      return { ok: true, text };
    }
    const liked = rand() < 0.5;
    if (liked) {
      const n = get(140);
      const text = t(L("{name} antwortet mit einem noch besseren Witz: +{n} Follower", "{name} answers with an even better joke: +{n} followers"), { name: x.name, n: nice(n) });
      note(s, d, text, "good");
      return { ok: true, text };
    }
    if (u) {
      u.followers = Math.max(0, Math.round((Number(u.followers) || 0) * 0.985));
      ctx.career.relate("fans", u.id, -4, "rl-boom: mocked a beginner", s);
    }
    const text = t(L("Das kam schlecht an. «Wir waren alle mal Bronze», schreiben die Fans.", "That went down badly. \"We were all Bronze once\", the fans write."));
    note(s, d, text, "bad");
    return { ok: true, text };
  }

  function view(/** @type {any} */ s) {
    if (!alive(s)) return null;
    const d = store.get(s);
    if (!d.days.length) day(s);
    const b = d.now;
    const x = b && starOf(b);
    const u = me(s);
    const top = s.players.filter((/** @type {any} */ p) => p && !p.retired && (Number(p.followers) || 0) > 0).sort((/** @type {any} */ p, /** @type {any} */ q) => q.followers - p.followers);
    return {
      online: d.days.length ? d.days[d.days.length - 1].n : 0, days: d.days, best: d.best, past: d.past, log: d.log, player: !!u,
      place: u ? top.findIndex((/** @type {any} */ p) => p.id === u.id) + 1 : 0,
      now: b ? { name: x.name, size: x.size, day: days(b.from, s.currentDate) + 1, left: Math.max(0, LEN - days(b.from, s.currentDate)), factor: Math.round(factor(s) * 100) / 100, rank: RANKS[b.rank], top: b.rank >= RANKS.length - 1, coached: b.coached, wait: b.last ? Math.max(0, DOES.coach - days(b.last, s.currentDate)) : 0, did: b.did, won: b.won } : null,
      can: !!hub(s),
    };
  }
  ctx.ui.snapshot((/** @type {any} */ s) => (alive(s) ? { boom: !!(ctx.store.has(s) && store.get(s).now) } : null));
  ctx.actions.register("view", () => safe("view", () => view(ctx.game.state()), null), { duringMatch: true });
  ctx.actions.register("act", (/** @type {any} */ q) => act(ctx.game.state(), q || {}), { saves: true });
  ctx.services.provide("rl-boom", {
    factor,
    star: (/** @type {any} */ s) => {
      const b = alive(s) && ctx.store.has(s) && store.get(s).now;
      return b ? { ...starOf(b), day: days(b.from, s.currentDate) } : null;
    },
    day, begin: (/** @type {any} */ s) => begin(s, store.get(s)),
  });
};
Object.assign(module.exports, { curve, online, STARS, RANKS, LEN });
