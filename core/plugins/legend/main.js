// @ts-check
"use strict";

/**
 * The scene's memory (main process). One index over the career (scan.js) feeds everything here: records with a holder
 * (facts.js), the user's nickname and the fans' signs (story.js), who is better on a stage, "at your age", the doubter's
 * post that comes back after a big title, and transfers that give themselves away. Other plugins ask the service "legend":
 *   nick(state)            { id, name, bad } or null
 *   signs(state)           what the fans hold up now: [{ id, text, tone }]
 *   trivia(state, kind, id)  sentences about a player ("p") or club ("t"): [{ id, record, date, t, v }]
 *   type(state, playerId)  { type: "lan"|"online"|"same", by } or null
 *   stories(state, fixture)  what a caster tells before the match, the best first: [{ kind, vars }] (commentator/lines.js)
 *   last(state, n)         the user's last series, newest first (story.js)
 */
const S = require("./scan");
const F = require("./facts");
const N = require("./story");
const D = require("./scene");
const T = require("./texts");
const H = require("./hype");

const DAY = 864e5;
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({ idx: S.empty(), log: [], nick: "", nickOn: "", doubt: null, leaks: [], traitor: null, hype: { key: "", done: [] } }),
  });
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  // (an older core has no ctx.t: English then)
  const t = (/** @type {any} */ x, /** @type {any} */ v) => (typeof ctx.t === "function" ? ctx.t(x, v) : String((x && x.en) || x || "").replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m)));
  const alive = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players) && Array.isArray(s.fixtures);
  const box = (/** @type {any} */ s) => (alive(s) ? store.get(s) : null);
  const on = (/** @type {string} */ k, /** @type {any} */ s) => ctx.settings.get(k, s) !== false;
  const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
  const playerOf = (/** @type {any} */ s, /** @type {any} */ id) => s.players.find((/** @type {any} */ p) => p && p.id === id) || null;
  const teamOf = (/** @type {any} */ s, /** @type {any} */ id) => (s.teams || []).find((/** @type {any} */ x) => x && x.id === id) || null;
  const handle = (/** @type {any} */ x) => String(x || "").replace(/[^A-Za-z0-9_]+/g, "").toLowerCase() || "player";
  const pick = (/** @type {any[]} */ list, /** @type {() => number} */ rand) => list[Math.floor(rand() * list.length) % list.length];
  const me = (/** @type {any} */ s) => (ctx.career.isPlayer(s) ? playerOf(s, s.userPlayerId) : null);

  const fan = (/** @type {any} */ s, /** @type {string} */ name, /** @type {string} */ text, extra = {}) =>
    ctx.career.post({ kind: "fan", authorId: -1, name, handle: handle(name), text, followers: 3000 + Math.floor(S.dice(name) * 60000), ...extra }, s);
  const asPlayer = (/** @type {any} */ s, /** @type {any} */ p, /** @type {string} */ text, extra = {}) =>
    ctx.career.post({ kind: "player", authorId: p.id, name: p.name, handle: handle(p.name), club: (teamOf(s, p.teamId) || {}).name || "", followers: Number(p.followers) || 0, verified: (Number(p.followers) || 0) > 20000, text, ...extra }, s);

  // ------------------------------------------------------------------ the index

  /** reads what is new. talk: the scene hears of it (not when an old career is read for the first time) */
  function read(/** @type {any} */ s, /** @type {boolean} */ talk) {
    const d = box(s);
    if (!d) return [];
    const first = !d.idx.season;
    /** @type {{ id: string, old: any }[]} */ const broken = [];
    S.update(
      d.idx,
      s,
      (id, v, who, x) => {
        const r = F.claim(d.idx.facts, id, v, who, x);
        if (r && r.old && !broken.some((y) => y.id === id)) broken.push(r);
      },
      (m) => d.log.unshift(m)
    );
    d.log.length = Math.min(d.log.length, N.KEEP);
    if (first || !talk) return [];
    return broken;
  }

  /** a record changed hands: one or two of a day are told, the biggest first */
  function tell(/** @type {any} */ s, /** @type {any} */ d, /** @type {{ id: string, old: any }[]} */ broken) {
    const how = String(ctx.settings.get("talk", s) || "normal");
    if (how === "off") return;
    const mine = (/** @type {any} */ f) => (f.k === "p" ? f.id === s.userPlayerId : f.id === s.userTeamId);
    // (a record of last week is no news: in a young career they change hands every day)
    const list = broken
      .map((b) => ({ ...b, f: d.idx.facts[b.id], loud: F.FACTS[b.id].loud }))
      .filter((b) => b.f && (mine(b.f) || (b.old.d && days(b.old.d, s.currentDate) >= 45)) && (how !== "big" || b.loud >= 2))
      .sort((a, b) => Number(mine(b.f)) - Number(mine(a.f)) || b.loud - a.loud)
      .slice(0, 2);
    for (const b of list) {
      const rand = ctx.career.rand(`legend:${b.id}:${s.currentDate}`);
      const said = F.say(b.id, b.f);
      const line = t(said.t, said.v).replace(/\.$/, "");
      const v = { name: b.f.n, old: b.old.n, line };
      if (b.loud >= 2 || mine(b.f)) ctx.career.news({ headline: t(L("Neuer Rekord: {name}", "New record: {name}"), v), body: t(L("{name}: {line}. Bisher gehörte der Rekord {old}.", "{name}: {line}. The record belonged to {old} until now."), v), category: "league", ...(b.f.k === "p" ? { playerId: b.f.id } : { teamId: b.f.id }) }, s);
      const team = b.f.k === "t" ? b.f.id : (playerOf(s, b.f.id) || {}).teamId;
      fan(s, pick(T.STATS, rand), t(pick(T.RECORD, rand), v), { verified: true, rlcCard: { k: "fact", name: b.f.n, line: t(said.t, said.v), team: team >= 0 ? team : null, colors: (teamOf(s, team) || {}).colors } });
      if (mine(b.f)) ctx.career.remember({ type: "legend:record", text: `${b.f.n}: ${b.id} ${b.f.v}`, players: [s.userPlayerId].filter((x) => x != null), data: { id: b.id, v: b.f.v } }, s);
      const was = b.old.k === "p" ? playerOf(s, b.old.id) : null;
      if (was && !was.isUser && !was.retired && b.loud >= 2 && rand() < 0.6) asPlayer(s, was, t(pick(T.LOST, rand), v));
    }
  }

  // ------------------------------------------------------------------ the user's name

  const lostFinals = (/** @type {any} */ d, /** @type {any} */ s) => {
    const p = ctx.career.isPlayer(s) ? d.idx.p[s.userPlayerId] : d.idx.t[s.userTeamId];
    return p ? p.ft[2] : 0;
  };
  function rename(/** @type {any} */ s, /** @type {any} */ d) {
    const now = N.nameFor(d.log, lostFinals(d, s), d.nick);
    if (now === d.nick) return;
    d.nick = now;
    d.nickOn = s.currentDate;
    const n = nick(s);
    const u = me(s);
    // nobody announces a nickname: somebody just uses it
    if (n && u) {
      const rand = ctx.career.rand(`legend:nick:${s.currentDate}`);
      fan(s, pick(T.FANS, rand), t(pick(n.bad ? T.NICK_BAD : T.NICK, rand), { nick: n.name, name: u.name, why: t(n.why) }), { targetId: u.id });
    }
  }
  function nick(/** @type {any} */ s) {
    const d = box(s);
    if (!d || !d.nick || !on("nickname", s)) return null;
    const n = N.NAMES.find((x) => x.id === d.nick);
    return n ? { id: n.id, name: n.name, bad: !!n.bad, why: n.why } : null;
  }
  function signs(/** @type {any} */ s) {
    const d = box(s);
    if (!d) return [];
    const u = me(s) || {};
    const n = nick(s);
    const c = d.idx.t[s.userTeamId];
    const recent = (/** @type {string} */ day) => !!day && days(day, s.currentDate) <= 60;
    return N.signs({
      name: u.name || (teamOf(s, s.userTeamId) || {}).name || "", list: d.log, lostFinals: lostFinals(d, s), nick: n && n.name, nickBad: n && n.bad,
      champion: recent(d.champ), traitor: d.traitor && recent(d.traitor.d), young: u.age && u.age <= 17 ? u.age : 0,
      curse: c && c.by[1] >= 3 ? (teamOf(s, c.by[0]) || {}).name : "", record: Object.values(d.idx.facts).some((/** @type {any} */ f) => f.k === "p" && f.id === s.userPlayerId && recent(f.d)),
    });
  }

  // ------------------------------------------------------------------ the old post

  /** at the start somebody who counts writes the user off */
  function doubt(/** @type {any} */ s, /** @type {any} */ d) {
    const u = me(s);
    if (!u || d.doubt || (Number(u.followers) || 0) > 15000 || Number(u.rating) > 84) return;
    const rand = ctx.career.rand(`legend:doubt:${s.currentDate}`);
    if (rand() > 0.06) return;
    const who = s.players.filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && !p.rlcCoop && p.teamId !== u.teamId && p.teamId >= 0 && Number(p.rating) >= 82 && (Number(p.followers) || 0) > 5000);
    if (who.length < 3) return;
    const p = pick(who, rand);
    const text = t(pick(T.DOUBT, rand), { name: u.name });
    asPlayer(s, p, text, { targetId: u.id });
    d.doubt = { id: p.id, n: p.name, d: s.currentDate, text, back: "" };
  }
  /** the user won a big one: it comes back */
  function milk(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ e) {
    const u = me(s);
    const x = d.doubt;
    if (!u || !x || x.back || days(x.d, s.currentDate) < 60) return;
    x.back = s.currentDate;
    const rand = ctx.career.rand(`legend:milk:${s.currentDate}`);
    fan(s, "Aged Like Milk RL", `«${x.text}» (${x.n}, ${x.d})\n\n${t(T.MILK, { name: u.name, ev: e.name })}`, { likes: 180000 + Math.floor(rand() * 140000), reposts: 21000, views: 4200000, followers: 412000, verified: true, targetId: u.id });
    const p = playerOf(s, x.id);
    if (p && !p.retired) {
      const sorry = rand() < 0.65;
      asPlayer(s, p, t(pick(sorry ? T.SORRY : T.STUBBORN, rand), { name: u.name }), { targetId: u.id });
      ctx.career.relate(p.id, u.id, sorry ? 14 : -10, "legend: the old post");
    }
    ctx.career.remember({ type: "legend:milk", text: `${x.n} doubted ${u.name}`, players: [u.id, x.id], data: { since: x.d } }, s);
  }
  function champions(/** @type {any} */ s, /** @type {any} */ d) {
    for (const e of s.events || []) {
      if (!e || e.stage !== "done" || e.championId !== s.userTeamId || !["major", "worlds"].includes(String(e.kind)) || String(e.endDate) < String(d.champ || "") || (d.won || []).includes(`${s.season}:${e.id}`)) continue;
      if (days(String(e.endDate || s.currentDate), s.currentDate) > 5) continue;
      d.won = [`${s.season}:${e.id}`, ...(d.won || [])].slice(0, 12);
      d.champ = s.currentDate;
      milk(s, d, e);
    }
  }

  // ------------------------------------------------------------------ the week before a Major

  function hype(/** @type {any} */ s, /** @type {any} */ d) {
    if (!on("hype", s)) return;
    const w = H.next(s.events, s.currentDate);
    if (!w) return;
    const e = w.e;
    const key = `${s.season}:${e.id}`;
    if (!d.hype || d.hype.key !== key) d.hype = { key, done: [] };
    const power = (/** @type {any} */ x) => s.players.filter((/** @type {any} */ p) => p && p.teamId === x.id && !p.retired).map((/** @type {any} */ p) => Number(p.rating) || 0).sort((/** @type {number} */ a, /** @type {number} */ b) => b - a).slice(0, 3).reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0);
    const field = [...new Set(e.field || [])].map((id) => teamOf(s, id)).filter(Boolean).map((x) => ({ id: x.id, name: x.name, power: power(x) }));
    const ids = new Set(field.map((x) => x.id));
    const cursed = field.map((x) => ({ x, c: d.idx.t[x.id] })).find(({ c }) => c && c.by[1] >= 2 && ids.has(c.by[0]));
    const holder = Object.entries(d.idx.facts).filter(([id, f]) => F.FACTS[id] && F.FACTS[id].loud >= 2 && (f.k === "t" ? ids.has(f.id) : ids.has((playerOf(s, f.id) || {}).teamId))).sort((a, b) => S.dice(key + a[0]) - S.dice(key + b[0]))[0];
    const u = me(s);
    const n = nick(s);
    const line = holder ? F.say(holder[0], holder[1]) : null;
    const posts = H.plan({
      left: w.left, field, mine: !!u && ids.has(u.teamId), name: u && u.name, nick: n && n.name, young: u && Number(u.age) <= 18,
      curse: cursed ? { a: cursed.x.name, b: (teamOf(s, cursed.c.by[0]) || {}).name, v: cursed.c.by[1] } : null,
      record: line && holder ? { name: holder[1].n, line: t(line.t, line.v).replace(/\.$/, ""), team: holder[1].k === "t" ? holder[1].id : (playerOf(s, holder[1].id) || {}).teamId } : null,
    });
    // the field may be known later than a week before: its picture comes the day it is
    if (field.length >= 6 && w.left < 7 && !d.hype.done.includes("teams")) posts.unshift({ who: "official", text: H.TEXT.teams[0], vars: { n: field.length }, card: "teams" });
    const rand = ctx.career.rand(`legend:hype:${key}:${w.left}`);
    const city = String((e.visual && e.visual.host) || "");
    const look = { ev: e.name, from: e.startDate, to: e.endDate, city, colors: ((c) => (c ? [c.line || c.panel2, c.accent] : undefined))(e.visual && e.visual.palette && e.visual.palette.colors) };
    for (const x of posts) {
      if (x.card === "teams" && (field.length < 6 || d.hype.done.includes("teams"))) continue;
      if (x.card) d.hype.done.push(x.card);
      const text = t(x.text, { ...x.vars, ev: e.name });
      const card = x.card === "teams" ? { rlcCard: { k: "teams", ...look, ids: field.sort((a, b) => b.power - a.power).map((y) => y.id) } } : x.card === "poster" ? { rlcCard: { k: "poster", ...look } } : x.card === "fact" ? { rlcCard: { k: "fact", name: x.vars.name, line: x.vars.line, team: x.vars.team, colors: (teamOf(s, x.vars.team) || {}).colors } } : {};
      if (x.who === "pro") {
        const p = pick(s.players.filter((/** @type {any} */ y) => y && !y.isUser && !y.retired && ids.has(y.teamId)), rand);
        if (p) asPlayer(s, p, text);
      } else if (x.who === "creator" && ctx.career.creators && ctx.career.creators.size) {
        const c = ctx.career.creators.pick(rand);
        if (c) fan(s, c.name, text, { verified: true });
      } else fan(s, x.who === "official" ? "RL Esports Daily" : pick(x.who === "stats" ? T.STATS : T.FANS, rand), text, { verified: x.who !== "fan", ...card, ...(x.who === "fan" && u && ids.has(u.teamId) ? { targetId: u.id } : {}) });
    }
  }

  // ------------------------------------------------------------------ transfers that give themselves away

  function leak(/** @type {any} */ s, /** @type {any} */ d) {
    d.leaks = d.leaks.filter((/** @type {any} */ x) => days(x.d, s.currentDate) < 60);
    if (!on("leaks", s) || !ctx.career.rand) return;
    const rand = ctx.career.rand(`legend:leak:${s.currentDate}`);
    if (rand() > 0.05) return;
    const free = s.players.filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && !p.rlcCoop && p.teamId >= 0 && p.teamId !== s.userTeamId && Number(p.rating) >= 80 && !d.leaks.some((/** @type {any} */ x) => x.p === p.id));
    // somebody whose contract runs out or who wants away is the likely one
    const p = pick(free.filter((/** @type {any} */ x) => x.wantsOut || Number(x.contractSeasons) <= 1).concat(free.length > 6 ? [] : free), rand);
    const club = p && teamOf(s, p.teamId);
    if (!club) return;
    const near = (s.teams || []).filter((/** @type {any} */ x) => x && !x.national && !x.rlcFreeAgent && x.id !== club.id && x.id !== s.userTeamId && x.region === club.region && (x.playerIds || []).length >= 3);
    const to = pick(near, rand);
    const mate = to && playerOf(s, pick(to.playerIds, rand));
    if (!mate) return;
    fan(s, pick(T.LEAKERS, rand), t(pick(T.LEAK, rand), { name: p.name, club: to.name, mate: mate.name, n: 2 + Math.floor(rand() * 5) }), { kind: "rumor", targetId: p.id });
    d.leaks.push({ p: p.id, t: to.id, d: s.currentDate });
  }
  /** somebody moved: was it one of them? And the user who goes to the enemy hears it from the stands */
  try {
    ctx.hooks.around("league:completeTransfer", (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      const [s, p, , to] = args;
      const from = p && p.teamId;
      const out = next(...args);
      safe("transfer", () => moved(s, p, from, to), null);
      return out;
    });
  } catch (e) {
    ctx.log.warn("game part not found: completeTransfer (leaks are never confirmed)");
  }
  function moved(/** @type {any} */ s, /** @type {any} */ p, /** @type {any} */ from, /** @type {any} */ to) {
    const d = box(s);
    if (!d || !p || !to) return;
    const id = typeof to === "object" ? to.id : to;
    const x = d.leaks.find((/** @type {any} */ y) => y.p === p.id);
    if (x) {
      d.leaks = d.leaks.filter((/** @type {any} */ y) => y !== x);
      const rand = ctx.career.rand(`legend:leaked:${p.id}`);
      fan(s, pick(T.LEAKERS, rand), t(pick(x.t === id ? T.CALLED : T.WRONG, rand), { name: p.name, club: (teamOf(s, id) || {}).name || "?" }), { targetId: p.id });
    }
    if (p.id === s.userPlayerId && from != null && from >= 0 && from !== id) {
      const c = d.idx.t[from];
      const met = s.fixtures.filter((/** @type {any} */ f) => f && f.played && ((f.homeId === from && f.awayId === id) || (f.homeId === id && f.awayId === from))).length;
      if (met >= 3 || (c && c.by[0] === id)) d.traitor = { d: s.currentDate, from, to: id };
    }
  }

  // ------------------------------------------------------------------ on a stage

  /** a hidden number for every pro, the same for his whole career: most are the same everywhere */
  const nerve = (/** @type {any} */ p) => {
    const x = S.dice(`nerve:${p.id}:${p.name}`);
    return x < 0.05 ? -2 : x < 0.16 ? -1 : x > 0.95 ? 2 : x > 0.84 ? 1 : 0;
  };
  /** @type {{ key: string, teams: Set<any> }} */ let stage = { key: "", teams: new Set() };
  function onStage(/** @type {any} */ s) {
    const key = `${s.season}|${s.currentDate}|${(s.events || []).length}`;
    if (stage.key !== key) {
      const teams = new Set();
      for (const e of s.events || []) if (e && S.LAN.has(String(e.kind)) && e.stage !== "done" && String(e.startDate) <= s.currentDate && String(e.endDate) >= s.currentDate) for (const id of e.field || []) teams.add(id);
      stage = { key, teams };
    }
    return stage.teams;
  }
  ctx.career.modify("rating", (/** @type {any} */ p, /** @type {any} */ s) => (p && !p.isUser && !p.rlcCoop && s && onStage(s).has(p.teamId) && on("lanTypes", s) ? nerve(p) : 0), "LAN type");

  // ------------------------------------------------------------------ what happens in Rocket League

  /** @type {any} */ let live = null;
  ctx.events.on("bm:match-event", (/** @type {any} */ e) => {
    if (!e || typeof e.type !== "string") return;
    if (e.type === "kickoff" || !live) live = { k: 0, z: false, ot: 0, len: 0 };
    if (e.type === "overtime") live.ot = e.at;
    if (e.type === "demo" && e.my && me(ctx.game.state()) && sameName(e.player, me(ctx.game.state()).name)) live.k++;
    if (e.type === "goal" && live.ot) live.len = Math.max(1, Math.round((e.at - live.ot) / 1000));
    if (e.type === "goal" && e.my && !e.ot && Number(e.left) <= 10 && Array.isArray(e.score) && e.score[0] - e.score[1] <= 1 && e.score[0] - e.score[1] >= 0) live.z = true;
  });
  const sameName = (/** @type {any} */ a, /** @type {any} */ b) => String(a || "").replace(/^\[[^\]]*\]\s*/, "") === String(b || "");
  ctx.events.on("game:match-finished", (/** @type {any} */ e) =>
    safe("match", () => {
      const s = e && e.state;
      const l = live;
      live = null;
      if (!alive(s) || !l || e.ok === false) return;
      const f = s.fixtures.filter((/** @type {any} */ x) => x && x.played && (x.homeId === s.userTeamId || x.awayId === s.userTeamId)).pop();
      if (!f || f.date !== s.currentDate) return;
      const g = (f.games || [])[(f.games || []).length - 1];
      if (g && g.overtime && l.len) g.rlcOt = Math.min(3600, l.len);
      f.rlcLive = { k: ((f.rlcLive || {}).k || 0) + l.k, z: !!(l.z || (f.rlcLive || {}).z) };
    }, null)
  );

  function day(/** @type {any} */ s, talk = true) {
    const d = box(s);
    if (!d) return;
    const broken = read(s, talk);
    if (!talk) return;
    tell(s, d, broken);
    rename(s, d);
    champions(s, d);
    doubt(s, d);
    leak(s, d);
    safe("hype", () => hype(s, d), null);
  }
  ctx.events.on("game:career-loaded", (/** @type {any} */ e) => safe("career", () => (ctx.store.has(e.state) ? null : day(e.state, false)), null));
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  // ------------------------------------------------------------------ the window

  const base = (/** @type {any} */ d) => F.lanBase(d.idx);
  function trivia(/** @type {any} */ s, /** @type {"p"|"t"} */ kind, /** @type {any} */ id) {
    const d = box(s);
    if (!d) return [];
    const more = kind === "p" ? F.about(d.idx.p[id], base(d)) : F.curse(d.idx.t[id], (x) => (teamOf(s, x) || {}).name || "?");
    const own = F.held(d.idx.facts, kind, id);
    return [...own, ...more.filter((x) => !(x.id === "curse" && own.some((y) => y.id === "t.curse")))].slice(0, 14);
  }
  const type = (/** @type {any} */ s, /** @type {any} */ id) => ((d) => (d ? F.lanType(d.idx.p[id], base(d)) : null))(box(s));
  /** the user's desk (scene.js): the weather of the mood, the titles, the things of the sponsors, the newest signs */
  function desk(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ u) {
    const mind = safe("mood", () => (ctx.career.condition(u, s) || {}).mind, 60);
    const own = ((((s.rlcCore || {}).plugins || {})["media-agents-drama"] || {}).data || {}).sponsors;
    const x = d.idx.p[u.id];
    return {
      kind: D.weather(mind, d.log.slice(0, 5).map((/** @type {any} */ m) => m.w)),
      titles: x ? x.m + x.W + x.L : 0,
      sponsors: (Array.isArray(own) ? own : []).filter((/** @type {any} */ y) => y && y.active && y.brand).slice(0, 3).map((/** @type {any} */ y) => ({ brand: String(y.brand), category: String(y.category || "") })),
    };
  }
  ctx.actions.register("view", () => {
    const s = ctx.game.state();
    const d = box(s);
    if (!d) return null;
    if (!d.idx.season) read(s, false);
    const u = me(s);
    const b = base(d);
    const show = (/** @type {any} */ x) => t(x.t, x.v);
    const names = (/** @type {any} */ id) => (playerOf(s, id) || {}).name || "?";
    const known = s.players.filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && Number(p.rating) >= 80).map((/** @type {any} */ p) => p.id);
    const pace = u ? F.pace(d.idx, u.id, Number(u.age), known) : null;
    const n = nick(s);
    return {
      player: !!u, name: u ? u.name : (teamOf(s, s.userTeamId) || {}).name,
      nick: n ? { name: n.name, bad: n.bad, why: t(n.why), since: d.nickOn } : null,
      mine: trivia(s, u ? "p" : "t", u ? u.id : s.userTeamId).map((x) => ({ id: x.id, record: x.record, text: show(x) })),
      signs: signs(s),
      desk: u ? desk(s, d, u) : null,
      book: Object.entries(d.idx.facts).filter(([id]) => F.FACTS[id]).sort((x, y) => F.FACTS[y[0]].loud - F.FACTS[x[0]].loud).map(([id, f]) => ({ id, kind: f.k, who: f.id, name: f.n, date: f.d, text: show(F.say(id, f)), mine: f.k === "p" ? f.id === s.userPlayerId : f.id === s.userTeamId })),
      types: ["lan", "online"].map((k) => ({ k, list: Object.keys(d.idx.p).map((id) => ({ id: Number(id), x: F.lanType(d.idx.p[id], b) })).filter((y) => y.x && y.x.type === k && playerOf(s, y.id)).sort((x, y) => Math.abs(y.x.by) - Math.abs(x.x.by)).slice(0, 6).map((y) => ({ id: y.id, name: names(y.id), by: y.x.by })) })),
      pace: pace ? { age: pace.age, me: pace.me, ahead: pace.ahead, of: pace.of, list: pace.list.map((x) => ({ ...x, name: names(x.id) })) } : null,
    };
  });
  ctx.actions.register("trivia", (/** @type {any} */ q) => trivia(ctx.game.state(), q && q.kind === "t" ? "t" : "p", q && q.id).map((x) => ({ id: x.id, record: x.record, text: t(x.t, x.v) })));
  ctx.ui.snapshot((/** @type {any} */ s) => {
    if (!alive(s) || !ctx.store.has(s)) return null;
    const n = nick(s);
    return { nick: n ? n.name : "", nickBad: !!(n && n.bad) };
  });
  /** what stands behind a match of the user's club */
  function stories(/** @type {any} */ s, /** @type {any} */ f) {
    const d = box(s);
    if (!d || !f) return [];
    const own = f.awayId === s.userTeamId ? f.awayId : f.homeId;
    const opp = own === f.homeId ? f.awayId : f.homeId;
    const c = d.idx.t[own];
    const u = me(s);
    const n = nick(s);
    const out = [];
    const lost = lostFinals(d, s);
    if (f.stage === "final" && lost >= 2 && u) out.push({ kind: "storyLost", vars: { n: lost } });
    if (c && c.by[0] === opp && c.by[1] >= 2) out.push({ kind: "storyCurse", vars: { n: c.by[1], bogey: (teamOf(s, opp) || {}).name } });
    if (d.doubt && !d.doubt.back && u && (playerOf(s, d.doubt.id) || {}).teamId === opp) out.push({ kind: "storyDoubt", vars: { doubter: d.doubt.n } });
    if (n && u) out.push({ kind: "storyNick", vars: { nick: n.name } });
    const here = new Set([own, opp]);
    const r = Object.entries(d.idx.facts).filter(([id, x]) => F.FACTS[id] && F.FACTS[id].loud >= 2 && (x.k === "t" ? here.has(x.id) : here.has((playerOf(s, x.id) || {}).teamId)));
    if (r.length) {
      const [id, x] = r[Math.floor(S.dice(`story:${f.id}`) * r.length)];
      const line = F.say(id, x);
      out.push({ kind: "storyRecord", vars: { holder: x.n, line: t(line.t, line.v).replace(/\.$/, "") } });
    }
    return out;
  }
  ctx.services.provide("legend", { stories, nick, signs, trivia, type, last: (/** @type {any} */ s, n = 10) => ((d) => (d ? d.log.slice(0, n) : []))(box(s)), doubt: (/** @type {any} */ s) => (box(s) || {}).doubt || null, nerve });
};
