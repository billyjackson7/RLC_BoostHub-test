"use strict";

/**
 * The pages of the Wiki, the site about this career's own world (pure: the career in, plain objects out). main.js asks,
 * site-ui.js draws. Nothing is written down here: everything is worked out from what the career keeps anyway when somebody
 * opens a page, and a finished season is worked out once.
 *
 *   history.js          who was where, every placing of a player and a club
 *   ../archives/lib.js  a season's events, placings and ranking
 *   ../historical       the real RLCS of the years before (data/rlcs.json.gz), for who somebody was before this career
 *   bracket.js          groups, Swiss tables and brackets with their places
 *
 * A page is { kind, path, title, ... }. People and clubs stand in it as ids; `who` and `clubs` say what they are called and
 * which address they have. Every address can be typed: "player/zen", "team/karmine-corp", "event/season-2/eu/open-1".
 */

const A = require("../archives/lib");
const H = require("./history");
const B = require("./bracket");
/** how a recorded season's event is cut into stages; without that plugin there are no such events */
const V = (() => {
  try {
    return require("../historical/view");
  } catch (e) {
    return null;
  }
})();
const { isClub, fold } = require("./wiki");

const list = (x) => (Array.isArray(x) ? x : []);
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const cmp = (a, b) => (String(a || "") < String(b || "") ? -1 : String(a || "") > String(b || "") ? 1 : 0);
/** "Fairy Peak!" -> "fairy-peak"; a name without a letter keeps its signs out of it */
const slug = (x) => fold(x).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "x";
/** how much an event counts, for what stands first */
const WEIGHT = { worlds: 9, ewc: 8, worldcup: 8, major: 7, "rlcs-top": 6, lcq: 4, open: 5, finals: 4, rlcs: 4, intl: 4, cup: 2, own: 2 };
const weight = (e) => (e.mode !== 3 && e.type === "duel" ? 2 : WEIGHT[e.kind] || 2) + (e.international ? 0.5 : 0);

// ------------------------------------------------------------------ a finished season's series, by club and by player

const indexed = new WeakMap();
/** @param {any[]} fixtures @returns {{ event: Map<string, any[]>, team: Map<number, any[]>, player: Map<number, any[]>, id: Map<number, any>, names: Map<number, string> }} */
function indexOf(fixtures) {
  const x = { event: new Map(), team: new Map(), player: new Map(), id: new Map(), names: new Map() };
  const put = (map, k, v) => (map.get(k) || (map.set(k, []), map.get(k))).push(v);
  for (const f of fixtures) {
    if (!f || f.id == null) continue;
    x.id.set(f.id, f);
    const key = eventKey(f);
    if (key) put(x.event, key, f);
    put(x.team, f.homeId, f);
    put(x.team, f.awayId, f);
    if (!f.played) continue;
    const here = new Set();
    for (const g of list(f.games)) for (const l of [...list(g.homeLines), ...list(g.awayLines)]) if (l && l.id != null) (here.add(l.id), l.name && x.names.set(l.id, l.name));
    for (const id of here) put(x.player, id, f);
  }
  return x;
}
/** which event a series belongs to, in the words of the archive ("g12", "d4", "tT7"); regional events carry no series */
function eventKey(f) {
  if (f.rlcEvent && f.rlcEvent.event != null) return f.rlcEvent.owner === "ewc" ? "x" + f.rlcEvent.event : "t" + f.rlcEvent.event;
  if (f.duelId != null) return "d" + f.duelId;
  if (f.wcId != null) return "w" + f.wcId;
  return f.eventId != null ? "g" + f.eventId : null;
}
const score = (f, a) => (f.homeId === a ? [num(f.homeWins), num(f.awayWins)] : [num(f.awayWins), num(f.homeWins)]);
const wonBy = (f) => (num(f.homeWins) > num(f.awayWins) ? f.homeId : num(f.awayWins) > num(f.homeWins) ? f.awayId : null);
/** the clubs of a mixed cup are no clubs: their sides have names of their own */
const mixedSides = (f) => (f.rlcEvent && f.rlcEvent.mixed ? f.rlcEvent.sides || {} : null);

/**
 * @param {{
 *   state: any, data: any, season: (n: number) => any, label?: (n: number) => string | null, typeOf?: (ev: any) => string,
 *   ewc?: any, cup?: (id: any) => any, awards?: any[], trivia?: (kind: "p" | "t", id: number) => any[], records?: any, real?: boolean,
 *   staff?: { role: string, name: string }[], car?: (name: string) => { body: string, look: string[] } | null
 * }} env
 *   season: a season as the archive shapes it, with the cups that run and the ones to come; cup: a running cup's page
 *   (tournaments); records: the recorded RLCS (historical/records.js read()), null when it is not wanted
 */
function wiki(env) {
  const { state, data } = env;
  const people = new Map();
  const clubs = new Map();
  const today = state.currentDate;

  // ---------------------------------------------------------------- seasons

  const past = H.past(state, data);
  const label = (n) => (env.label && env.label(n)) || null;
  const seasons = [...past.map((h) => h.season), state.season].map((n) => ({ n, label: label(n), slug: label(n) ? slug(label(n)).replace(/^season-/, "season-") : `season-${n}`, now: n === state.season }));
  const seasonOf = (s) => seasons.find((x) => x.slug === s || String(x.n) === s || `s${x.n}` === s) || null;
  const raws = new Map();
  /** the raw season: its events, series, people @param {number} n */
  function raw(n) {
    if (raws.has(n)) return raws.get(n);
    const h = n === state.season ? state : past.find((x) => x.season === n);
    const fixtures = h && !h.short ? list(h.fixtures) : [];
    let index;
    if (h === state) index = indexOf(fixtures);
    else {
      index = (h && indexed.get(h)) || indexOf(fixtures);
      if (h) indexed.set(h, index);
    }
    const x = { h: h || {}, fixtures, index, now: h === state };
    raws.set(n, x);
    return x;
  }

  // ---------------------------------------------------------------- names and addresses

  /** one address each: the better known one keeps the plain name, the others get their number behind it */
  function address(all, map, kind) {
    const taken = new Set();
    for (const x of all) {
      let s = slug(x.name);
      if (taken.has(s)) s = `${s}-${x.id}`;
      taken.add(s);
      x.slug = s;
      x.to = `${kind}/${s}`;
      map.set(x.id, x);
    }
  }
  const known = new Set(list(state.teams).filter(isClub).map((t) => t.id));
  const rows = list(state.players).filter((p) => p && p.id != null && p.name).map((p) => ({ id: p.id, name: p.name, nation: p.nation || "", team: known.has(p.teamId) ? p.teamId : null, retired: !!p.retired && !state.historical, rating: num(p.rating), p }));
  const here = new Set(rows.map((x) => x.id));
  // (somebody the career has forgotten since: the seasons still know him)
  for (const h of [...past].reverse())
    for (const p of list(h.players))
      if (p && p.id != null && p.name && !here.has(p.id)) {
        here.add(p.id);
        rows.push({ id: p.id, name: p.name, nation: p.nation || "", team: null, retired: true, gone: true, rating: 0, p });
      }
  rows.sort((a, b) => Number(b.id === state.userPlayerId) - Number(a.id === state.userPlayerId) || Number(a.retired) - Number(b.retired) || Number(a.team == null) - Number(b.team == null) || b.rating - a.rating || a.id - b.id);
  address(rows, people, "player");

  const teams = list(state.teams).filter((t) => t && t.id != null && t.name && (isClub(t) || t.resting || t.rlcClosed) && !t.national && !t.duelSide && !t.rlcFreeAgent).map((t) => ({ id: t.id, name: t.name, tag: t.abbrev || "", logo: t.logo || null, color: list(t.colors)[0] || null, region: t.region || (t.rlcClosed && t.rlcClosed.region) || null, gone: !!t.rlcClosed, t }));
  const there = new Set(teams.map((x) => x.id));
  for (const h of [...past].reverse())
    for (const t of list(h.teams))
      if (t && t.id != null && t.name && !t.duelSide && !t.national && !t.rlcFreeAgent && !there.has(t.id)) {
        there.add(t.id);
        teams.push({ id: t.id, name: t.name, tag: t.abbrev || "", logo: t.logo || null, color: list(t.colors)[0] || null, region: t.region || null, gone: true, t });
      }
  const points = state.ranking || {};
  teams.sort((a, b) => Number(a.gone) - Number(b.gone) || num(points[b.id]) - num(points[a.id]) || a.id - b.id);
  address(teams, clubs, "team");

  const nations = new Map(list(state.intl && state.intl.nations).filter((t) => t && t.id != null).map((t) => [t.id, t]));

  /** the sides of every season's 1v1 and 2v2: their numbers never come twice */
  let sides2 = null;
  function sidesOf() {
    if (sides2) return sides2;
    sides2 = new Map();
    const pairs = [...past.flatMap((h) => list(h.teams).filter((t) => t && t.duelSide)), ...list(state.duels && state.duels.sides)];
    for (const s of pairs) {
      if (!s || s.id == null) continue;
      const first = people.get(list(s.playerIds)[0]);
      sides2.set(s.id, { name: s.name, playerIds: list(s.playerIds), club: s.clubId != null ? s.clubId : first ? first.team : null });
    }
    return sides2;
  }

  // ---------------------------------------------------------------- what a page says about people and clubs

  /** collects the names a page needs */
  function book(n) {
    const who = {};
    const names = {};
    const d = n == null ? null : env.season(n);
    return {
      who,
      clubs: names,
      p(id) {
        if (id == null || who[id]) return id;
        const x = people.get(id);
        who[id] = x ? { n: x.name, to: x.to, f: x.nation, ...(x.id === state.userPlayerId ? { me: 1 } : {}), ...(x.gone ? { gone: 1 } : {}) } : { n: seasons.map((s) => raw(s.n).index.names.get(id)).find(Boolean) || "?" };
        return id;
      },
      t(id) {
        if (id == null || id < 0 || names[id]) return id;
        const x = clubs.get(id);
        const old = d && d.teams[id] && d.teams[id].name ? d.teams[id] : null;
        const side = (d && d.sides[id]) || sidesOf().get(id);
        if (side && !x) {
          // a 1v1 or 2v2: the people are the side
          list(side.playerIds).forEach((p) => this.p(p));
          names[id] = { n: side.name, duel: list(side.playerIds), ...(side.club != null && clubs.get(side.club) ? { l: clubs.get(side.club).logo, a: clubs.get(side.club).tag } : {}) };
        } else if (nations.has(id)) names[id] = { n: nations.get(id).name, nation: nations.get(id).nation, a: nations.get(id).abbrev };
        else if (x) names[id] = { n: (old && old.name) || x.name, to: x.to, l: (old && old.logo) || x.logo, a: (old && old.abbrev) || x.tag, c: x.color, ...(id === state.userTeamId ? { me: 1 } : {}) };
        else names[id] = { n: (data.names && data.names[id]) || "?" };
        return id;
      },
      /** a side with a name of its own (a mixed cup) */
      named(id, name) {
        names[id] = { n: name, pair: 1 };
        return id;
      },
    };
  }

  // ---------------------------------------------------------------- events

  const shaped = new Map();
  /** every event of a season with its address @param {number} n @returns {any[]} */
  function eventsOf(n) {
    if (shaped.has(n)) return shaped.get(n);
    const d = env.season(n);
    const s = seasons.find((x) => x.n === n);
    const out = [];
    const taken = new Set();
    for (const e of d ? d.events : []) if (e.stage !== "skipped") out.push(e);
    for (const x of extras(n)) out.push(x);
    out.sort((a, b) => cmp(a.start, b.start) || weight(b) - weight(a));
    const list2 = out.map((e, i) => {
      const own = slug(e.name);
      const region = e.region && !e.international && !e.tier ? String(e.region) : "";
      let at = region && !own.split("-").includes(region) ? `${region}/${own}` : own;
      if (taken.has(at)) at = `${at}-${e.mode !== 3 ? e.mode + "v" + e.mode : String(e.key || i).replace(/^\D+/, "") || i}`;
      while (taken.has(at)) at += "-2";
      taken.add(at);
      return { ...e, n, to: `event/${s ? s.slug : n}/${at}`, slug: at };
    });
    shaped.set(n, list2);
    return list2;
  }
  /** the Esports World Cup and the national teams' World Cup: they keep their events for themselves */
  function extras(n) {
    const out = [];
    const shape = (x, more) => {
      const done = x.stage === "done";
      const rows2 = list(x.placings).filter((p) => p && p.teamId != null).map((p) => ({ teamId: p.teamId, place: num(p.place != null ? p.place : p.placement), prize: p.prize != null ? p.prize : null, points: null })).sort((a, b) => a.place - b.place);
      const standings = done ? A.sharePlaces({ slots: list(x.slots), championId: x.championId }, rows2) : [];
      return { type: "extra", mode: 3, international: true, region: null, name: x.name, start: x.startDate || "", end: x.endDate || "", stage: done ? "done" : list(x.slots).some((s) => s && s.winner != null) ? "live" : "pending", champion: done ? (x.championId != null ? x.championId : standings[0] && standings[0].teamId) : null, standings, size: list(x.field).length || rows2.length, series: [], raw: x, ...more };
    };
    const ewc = env.ewc && env.ewc.season === n ? list(env.ewc.events) : [];
    for (const x of ewc) if (x && x.stage !== "skipped") out.push(shape(x, { key: "x" + x.id, kind: x.key === "ewc" ? "ewc" : "lcq" }));
    // (a finished EWC leaves its series in the season and its winner in the plugin's history)
    if (env.ewc && !ewc.length) {
      const h = list(env.ewc.history).find((y) => y && y.season === n);
      const own = [...raw(n).index.event.keys()].filter((k) => k[0] === "x" && /^xewc\d/.test(k));
      for (const k of own) {
        const fx = raw(n).index.event.get(k);
        const days = fx.map((f) => f.date).sort();
        out.push({ type: "extra", key: k, kind: "ewc", mode: 3, international: true, region: null, name: (fx[0].rlcEvent && fx[0].rlcEvent.name) || "Esports World Cup", start: days[0], end: days[days.length - 1], stage: "done", champion: h ? h.champion : null, standings: h ? [{ teamId: h.champion, from: 1, to: 1, label: "1", prize: null }, { teamId: h.runnerUp, from: 2, to: 2, label: "2", prize: null }].filter((x) => x.teamId != null) : [], size: new Set(fx.flatMap((f) => [f.homeId, f.awayId])).size, series: [] });
      }
    }
    for (const x of list(state.intl && state.intl.cups)) if (x && x.season === n && x.stage !== "cancelled") out.push(shape(x, { key: "w" + x.id, kind: "worldcup", nations: true, city: x.host || null }));
    return out;
  }
  const eventBy = (n, key) => (key == null ? null : eventsOf(n).find((e) => e.key === key) || null);
  /** an event in a line of another page */
  const brief = (e) => (e ? { n: e.name, to: e.to, k: e.type === "tour" ? "cup" : e.kind, ...(e.mode !== 3 ? { m: e.mode } : e.teamSize && e.teamSize !== 3 ? { m: e.teamSize } : {}), r: e.international ? null : e.region } : null);
  const prizeOf = (e) => e.prize || list(e.standings).reduce((s, x) => s + num(x.prize), 0) || null;
  /** an event as a line of a list */
  function row(b, e) {
    return { ...brief(e), s: e.start, e: e.end, st: e.stage, size: e.size || null, prize: prizeOf(e), lan: !!(e.lan || e.international), ...(e.champion != null ? { win: sideOf(b, e, e.champion) } : {}), ...(e.championName && e.type === "duel" ? { winName: e.championName } : {}) };
  }
  /** the id of a side; a mixed pair gets its own name */
  function sideOf(b, e, id) {
    const own = e.names || (e.type === "tour" && cupNames(e));
    if (own && own[id]) return b.named("x" + id, own[id]);
    return b.t(id);
  }
  const mixed = new Map();
  /** the names of the sides of a mixed cup, null for one of clubs */
  function cupNames(e) {
    if (mixed.has(e.to)) return mixed.get(e.to);
    const fx = raw(e.n).index.event.get(e.key) || [];
    const own = fx.map(mixedSides).filter(Boolean);
    const v = own.length ? Object.assign({}, ...own) : null;
    mixed.set(e.to, v);
    return v;
  }

  // ---------------------------------------------------------------- series

  /** a series in a line: sides, result, day, event @param {any} b @param {number} n @param {any} f @param {number} [me] this club stands first */
  function line(b, n, f, me) {
    const own = mixedSides(f);
    const t = (id) => (own && own[id] ? b.named("x" + id, own[id]) : b.t(id));
    const a = me != null && f.awayId === me ? f.awayId : f.homeId;
    const c = a === f.homeId ? f.awayId : f.homeId;
    return { a: t(a), b: t(c), ...(f.played ? { s: score(f, a), w: wonBy(f) === a ? 0 : 1, to: matchTo(n, f) } : {}), d: f.date, bo: f.bestOf || null, ev: brief(eventBy(n, eventKey(f))), st: f.stage };
  }
  const matchTo = (n, f) => `match/${(seasons.find((x) => x.n === n) || {}).slug}/${f.id}`;

  /** the last series of a club or a player, newest first, through the seasons */
  function lastOf(map, id, max) {
    const out = [];
    for (const s of [...seasons].reverse()) {
      const fx = (raw(s.n).index[map].get(id) || []).filter((f) => f.played);
      for (let i = fx.length - 1; i >= 0 && out.length < max; i--) out.push([s.n, fx[i]]);
      if (out.length >= max) break;
    }
    return out.sort((x, y) => cmp(y[1].date, x[1].date));
  }
  /** the numbers of a player in a series: { goals, assists, saves, shots, points, games } */
  function numbers(f, id) {
    const x = { goals: 0, assists: 0, saves: 0, shots: 0, points: 0, games: 0 };
    for (const g of list(f.games)) {
      const l = [...list(g.homeLines), ...list(g.awayLines)].find((y) => y && y.id === id);
      if (!l) continue;
      x.games++;
      for (const k of ["goals", "assists", "saves", "shots", "points"]) x[k] += num(l[k]);
    }
    return x;
  }
  const atHome = (f, id) => list(f.games).some((g) => list(g.homeLines).some((l) => l && l.id === id));
  const peopleIn = (f) => {
    const a = new Set();
    const b = new Set();
    for (const g of list(f.games)) {
      for (const l of list(g.homeLines)) if (l && l.id != null) a.add(l.id);
      for (const l of list(g.awayLines)) if (l && l.id != null) b.add(l.id);
    }
    return [[...a], [...b]];
  };

  // ---------------------------------------------------------------- before this career: the recorded RLCS

  let real = null;
  function realYears() {
    if (real) return real;
    real = { eras: [], keyOf: () => null, clubs: () => [] };
    if (!env.records) return real;
    const { read, nationOf } = env.records;
    const all = read();
    const byName = new Map();
    for (const [key, p] of Object.entries(all.players)) for (const x of new Set([p.n, ...Object.values(p.was || {})].map((y) => fold(y).replace(/[^\p{L}\p{N}]/gu, "")))) if (x) byName.set(x, [...(byName.get(x) || []), key]);
    real = {
      all,
      // (RLCS History plays them itself: there a season's real winners are told once it is over)
      eras: all.eras.filter((e) => e.end < (state.historical ? today : state.startDate || today)),
      /** who of the records this is: by its key in RLCS History, else by name and country */
      keyOf(x) {
        if (!x || !x.p) return null;
        if (x.p.historyKey) return all.players[x.p.historyKey] ? x.p.historyKey : null;
        // (RLCS History: whoever has no key was made up by the user)
        if (state.historical || (x.p.isUser && !x.p.real)) return null;
        const all2 = byName.get(fold(x.name).replace(/[^\p{L}\p{N}]/gu, "")) || [];
        const hit = all2.filter((k) => nationOf(all.players[k].c) === x.p.nation);
        return hit.length === 1 ? hit[0] : x.p.real && all2.length === 1 ? all2[0] : null;
      },
    };
    return real;
  }
  /** the person of the records in this career, if there is one */
  let back = null;
  function inCareer(key) {
    if (!back) {
      back = new Map();
      const R = realYears();
      for (const x of people.values()) {
        const k = R.keyOf(x);
        if (k && !back.has(k)) back.set(k, x.id);
      }
    }
    return back.get(key);
  }
  const realName = (key, era) => {
    const p = realYears().all.players[key];
    return !p ? key : (p.was && era && p.was[era.key]) || p.n;
  };
  /** the years before the career began: [{ year, label, club, clubId? }] newest first, and what was won */
  function before(x) {
    const R = realYears();
    const key = R.keyOf(x);
    return key ? years(key, state.startDate || today) : null;
  }
  /** the clubs and titles of somebody of the records, up to a day @param {string} key @param {string} begin */
  function years(key, begin) {
    const R = realYears();
    const teams2 = [];
    const won = [];
    for (const era of R.eras) {
      if (era.end >= begin) continue;
      const c = era.clubs.filter((y) => list(y.by).some((l) => list(l[1]).includes(key) || list(l[2]).includes(key)));
      for (const y of c) teams2.push({ era, name: y.name });
      for (const ev of era.events) if (list(ev.won).slice(1).includes(key)) won.push({ era, label: era.label, year: `rlcs/${slug(era.label)}`, date: ev.end, event: ev.name, kind: ev.kind, team: ev.won[0], prize: list(ev.prizes).filter((p) => p[0] === 1).map((p) => p[2])[0] || null });
    }
    return teams2.length || won.length ? { teams: teams2, won: won.reverse() } : null;
  }
  /** the club of this career a club of the records is, whatever it was called that year; null when it is not in it */
  let clubKeys = null;
  function clubNamed(name, era) {
    if (!name) return null;
    if (!clubKeys) {
      clubKeys = { key: new Map(), name: new Map() };
      for (const x of clubs.values()) {
        if (x.t.historyKey) clubKeys.key.set(x.t.historyKey, x.id);
        if (!clubKeys.name.has(slug(x.name))) clubKeys.name.set(slug(x.name), x.id);
      }
      // (a key keeps its club through new sponsors: "Renault Vitality" is today's "Team Vitality")
      const eras = [...realYears().all.eras].reverse();
      for (const e of eras) for (const c of e.clubs) if (!clubKeys.key.has(c.key) && clubKeys.name.has(slug(c.name))) clubKeys.key.set(c.key, clubKeys.name.get(slug(c.name)));
      for (const e of eras) for (const c of e.clubs) if (clubKeys.key.has(c.key) && !clubKeys.name.has(slug(c.name))) clubKeys.name.set(slug(c.name), clubKeys.key.get(c.key));
    }
    const c = era && era.clubs.find((y) => y.name === name);
    const id = c && clubKeys.key.has(c.key) ? clubKeys.key.get(c.key) : clubKeys.name.get(slug(name));
    return id == null ? null : id;
  }

  // ---------------------------------------------------------------- a player

  const opts = { season: env.season, typeOf: env.typeOf, label: env.label, every: true };
  const clubEnd = (id) => (id != null && id >= 0 && clubs.has(id) ? id : null);

  function player(id) {
    const x = people.get(id);
    if (!x) return null;
    const b = book();
    const p = x.p;
    const h = H.player(state, data, id, { ...opts, gone: x.gone ? p : null });
    const old = before(x);
    const club = clubEnd(x.team);
    const team = club != null ? clubs.get(club).t : null;

    // the way through the clubs, newest first: what this career knows, and the real years before it
    const way = [];
    const moves = H.movesOf(state, data, id).filter((m) => m.to !== m.from);
    const begin = state.startDate || data.since;
    let at = moves.length ? (moves[0].from >= 0 ? moves[0].from : null) : club;
    let since = null;
    for (const m of moves) {
      if (at != null) way.push({ t: at, from: since, to: m.date || m.after });
      at = m.to >= 0 ? m.to : null;
      since = m.date || m.after;
    }
    if (at != null) way.push({ t: at, from: since, to: null });
    way.forEach((w) => b.t(w.t));
    const oldWay = oldClubs(b, old);
    // (he was in the same club before the career and as it began: one line)
    const first = way[0];
    const lastOld = oldWay[oldWay.length - 1];
    if (first && !first.from && lastOld && lastOld.t != null && lastOld.t === first.t) first.from = oldWay.pop().from;

    const results = h ? h.every.map((r) => ({ d: r.date, p: r.place, l: r.label, ev: brief(eventBy(r.season, r.key)) || { n: r.name }, t: r.clubId != null ? b.t(r.clubId) : null, $: r.prize, size: r.teamSize })) : [];
    const earned = results.reduce((s, r) => s + num(r.$) / (r.size || 3), 0);

    // who he played with and against, and his last series
    const mates = new Map();
    const foes = new Map();
    for (const s of seasons)
      for (const f of raw(s.n).index.player.get(id) || []) {
        const home = atHome(f, id);
        const [pa, pb] = peopleIn(f);
        const won = wonBy(f) === (home ? f.homeId : f.awayId) ? 1 : 0;
        for (const m of home ? pa : pb) if (m !== id) { const y = mates.get(m) || [0, 0]; y[0]++; y[1] += won; mates.set(m, y); }
        for (const m of home ? pb : pa) { const y = foes.get(m) || [0, 0]; y[0]++; y[1] += won; foes.set(m, y); }
      }
    const top = (map, n) => [...map].sort((u, v) => v[1][0] - u[1][0] || u[0] - v[0]).slice(0, n).map(([who, [g, w]]) => ({ p: b.p(who), g, w, t: b.t(clubEnd((people.get(who) || {}).team)) }));
    const last = lastOf("player", id, 10).map(([n, f]) => {
      const home = atHome(f, id);
      return { ...line(b, n, f, home ? f.homeId : f.awayId), me: numbers(f, id) };
    });
    const awards = list(env.awards).filter((a) => a && a.p === id).map((a) => ({ name: a.name || a.c, s: a.s, y: a.y, r: a.r || null })).reverse();

    return {
      kind: "player", path: x.to, title: x.name, id, who: b.who, clubs: b.clubs, me: id === state.userPlayerId,
      nation: x.nation, age: x.gone ? null : p.age || null, status: x.retired ? "retired" : club == null ? "free" : "active",
      car: env.car && (p.real || p.historyKey) && !p.isUser ? env.car(x.name) : null,
      club, sub: !!(team && list(team.lineup).length && !list(team.lineup).includes(id)), region: (team && team.region) || p.home || null,
      since: way.length ? way[way.length - 1].from : null,
      way: way.reverse(), before: oldWay.reverse(), began: begin,
      titles: h ? h.titles : null, results, earned: Math.round(earned),
      won: old ? old.won.map((w) => oldTitle(b, w)) : [],
      seasons: h ? h.seasons.map((r) => ({ n: seasonRef(r.season), t: r.clubs.map((c) => (c.id >= 0 ? b.t(c.id) : null)).filter((c) => c != null), ovr: r.ovr, ...r.stats })) : [],
      awards: awards.map((a) => ({ ...a, n: seasonRef(a.s) })), mates: top(mates, 6), foes: top(foes, 6), last,
      trivia: env.trivia ? env.trivia("p", id) : [], real: !!old,
    };
  }
  /** the clubs of the years before, a club in a row once */
  function oldClubs(b, old) {
    const out = [];
    for (const y of old ? old.teams : []) {
      const last = out[out.length - 1];
      if (last && last.name === y.name) last.to = y.era.end.slice(0, 4);
      else out.push({ name: y.name, t: realClub(b, y.name, y.era).t, link: realClub(b, y.name, y.era).to || null, from: y.era.start.slice(0, 4), to: y.era.end.slice(0, 4) });
    }
    return out;
  }
  const oldTitle = (b, { era, ...w }) => ({ ...w, ...realClub(b, w.team, era) });
  /** a club of the records: the career's own, or a page about what it was */
  function realClub(b, name, era) {
    const id = clubNamed(name, era);
    if (id != null) return { t: b.t(id) };
    const c = era && era.clubs.find((y) => y.name === name);
    return { t: null, ...(c ? { to: `rlcs/team/${slug(c.key)}` } : {}) };
  }
  const seasonRef = (n) => {
    const s = seasons.find((x) => x.n === n);
    return { n, label: s ? s.label : null, to: s ? `season/${s.slug}` : null };
  };

  // ---------------------------------------------------------------- a club

  function team(id) {
    const x = clubs.get(id);
    if (!x) return null;
    const b = book();
    b.t(id);
    const h = H.team(state, data, id, opts);
    const t = x.t;
    const mine = id === state.userTeamId;
    const own = x.gone ? [] : list(t.playerIds).filter((p) => people.has(p));
    const moves = h ? h.moves : []; // (newest first)
    const began = state.startDate || data.since;
    const joined = (p) => {
      const m = moves.find((y) => y.pid === p && y.in);
      if (m) return m.date;
      const old = before(people.get(p));
      if (!old) return null;
      let from = null;
      for (let i = old.teams.length - 1; i >= 0 && clubNamed(old.teams[i].name, old.teams[i].era) === id; i--) from = old.teams[i].era.start.slice(0, 4);
      return from;
    };
    const line3 = list(t.lineup).filter((p) => own.includes(p)).slice(0, 3);
    const roster = [...line3, ...own.filter((p) => !line3.includes(p))].map((p, i) => ({ p: b.p(p), sub: line3.length ? !line3.includes(p) : i > 2, from: joined(p), age: people.get(p).p.age || null }));
    // who was here: every departure once, with the day he had come
    const former = [];
    const names = new Set();
    moves.forEach((m, i) => {
      if (m.in || names.has(m.pid) || own.includes(m.pid)) return;
      names.add(m.pid);
      const came = moves.slice(i + 1).find((y) => y.pid === m.pid && y.in);
      former.push({ p: b.p(m.pid), from: came ? came.date : null, to: m.date, now: b.t(clubEnd((people.get(m.pid) || {}).team)), fee: m.fee });
    });
    const results = h ? h.every.map((r) => ({ d: r.date, p: r.place, l: r.label, ev: brief(eventBy(r.season, r.key)) || { n: r.name }, $: r.prize, who: r.who || null })) : [];
    const s = env.season(state.season);
    const rank = s ? s.ranking.find((r) => r.teamId === id) : null;
    const last = lastOf("team", id, 10).map(([n, f]) => line(b, n, f, id));
    const next = list(state.fixtures).filter((f) => f && !f.played && (f.homeId === id || f.awayId === id) && f.date >= today && !mixedSides(f)).sort((u, v) => cmp(u.date, v.date)).slice(0, 6).map((f) => line(b, state.season, f, id));
    const foes = new Map();
    for (const y of seasons)
      for (const f of raw(y.n).index.team.get(id) || []) {
        if (!f.played || mixedSides(f) || f.duelId != null) continue;
        const o = f.homeId === id ? f.awayId : f.homeId;
        const v = foes.get(o) || [0, 0];
        v[0]++;
        v[1] += wonBy(f) === id ? 1 : 0;
        foes.set(o, v);
      }
    const coach = t.manager && t.manager.name && t.manager.id !== -1 ? { n: t.manager.name, to: `coach/${slug(t.manager.name)}`, from: t.manager.since || null } : null;
    // the real years before the career
    const R = realYears();
    const won = [];
    for (const era of R.eras) {
      if (era.end >= began) continue;
      for (const ev of era.events) if (list(ev.won).length && clubNamed(ev.won[0], era) === id) won.push(oldWin(b, era, ev));
    }
    return {
      kind: "team", path: x.to, title: x.name, id, who: b.who, clubs: b.clubs, me: mine, region: x.region, gone: x.gone, ended: h && h.ended,
      coach, staff: mine ? list(env.staff) : [], world: rank && rank.points ? rank.worldRank : null, place: rank && rank.points ? rank.regionRank : null, points: rank ? rank.points : 0,
      earned: results.reduce((n, r) => n + num(r.$), 0), titles: h ? h.titles : null, roster, former, results, last, next,
      foes: [...foes].filter(([o]) => clubs.has(o)).sort((u, v) => v[1][0] - u[1][0]).slice(0, 6).map(([o, [g, w]]) => ({ t: b.t(o), g, w })),
      seasons: h ? h.seasons.map((r) => ({ n: seasonRef(r.season), world: r.points ? r.world : null, region: r.points ? r.region : null, points: r.points, titles: r.titles })) : [],
      won: won.reverse(), began, trivia: env.trivia ? env.trivia("t", id) : [], real: won.length > 0 || roster.some((r) => r.from && r.from.length === 4),
    };
  }
  /** somebody of the records: in this career with his page, else only the name he had */
  function realRef(b, key, era) {
    const id = inCareer(key);
    return id != null ? { p: b.p(id), n: realName(key, era) } : { n: realName(key, era), to: `rlcs/player/${slug(key)}` };
  }
  /** somebody who plays no part in this career: what the records know of him */
  function oldPlayer(s) {
    const R = realYears();
    const key = R.all && Object.keys(R.all.players).find((k) => slug(k) === s);
    if (!key) return null;
    const id = inCareer(key);
    if (id != null) return player(id);
    const old = years(key, "9999");
    if (!old) return null;
    const b = book();
    return { kind: "player", past: true, path: `rlcs/player/${s}`, title: realName(key), who: b.who, clubs: b.clubs, nation: env.records.nationOf(R.all.players[key].c) || "", age: null, status: "past", club: null, region: null, way: [], before: oldClubs(b, old).reverse(), titles: null, results: [], earned: 0, won: old.won.map((w) => oldTitle(b, w)), seasons: [], awards: [], mates: [], foes: [], last: [], trivia: [], real: true };
  }
  /** a club that is not in this career: its line-ups and titles */
  function oldTeam(s) {
    const R = realYears();
    const hits = R.eras.flatMap((era) => era.clubs.filter((c) => slug(c.key) === s).map((c) => ({ era, c })));
    if (!hits.length) return null;
    const last = hits[hits.length - 1];
    const id = clubNamed(last.c.name, last.era);
    if (id != null) return team(id);
    const b = book();
    const won = R.eras.flatMap((era) => { const own = hits.find((x) => x.era === era); return own ? era.events.filter((e) => list(e.won).length && e.won[0] === own.c.name).map((e) => oldWin(b, era, e)) : []; }).reverse();
    return { kind: "team", past: true, path: `rlcs/team/${s}`, title: last.c.name, who: b.who, clubs: b.clubs, region: last.c.region, coach: null, staff: [], world: null, place: null, points: 0, earned: 0, titles: null, roster: [], former: [], results: [], last: [], next: [], foes: [], seasons: [], won, lineups: hits.reverse().map((x) => ({ label: x.era.label, to: `rlcs/${slug(x.era.label)}`, who: [...new Set(x.c.by.flatMap((l) => list(l[1])))].map((k) => realRef(b, k, x.era)) })), trivia: [], real: true };
  }
  const oldWin = (b, era, ev) => ({ label: era.label, year: `rlcs/${slug(era.label)}`, date: ev.end, event: ev.name, kind: ev.kind, who: ev.won.slice(1).map((k) => realRef(b, k, era)), prize: list(ev.prizes).filter((p) => p[0] === 1).map((p) => p[2])[0] || null });

  // ---------------------------------------------------------------- an event

  const wrap = (s, fixtures) => {
    const f = s.fixtureId != null ? fixtures.get(s.fixtureId) : null;
    const played = f && f.played;
    const sc = s.score || (s.winsW != null ? (s.winner === s.teamA ? [s.winsW, s.winsL] : [s.winsL, s.winsW]) : played ? score(f, s.teamA) : null);
    return { id: s.id, a: s.teamA == null || s.teamA < 0 ? null : s.teamA, b: s.teamB == null || s.teamB < 0 ? null : s.teamB, ra: s.a, rb: s.b, winner: s.winner == null ? null : s.winner, score: s.winner == null ? null : sc, bestOf: s.bestOf || null, round: num(s.round != null ? s.round : s.md), side: s.stage, date: (f && f.date) || s.date || null, fx: played ? f.id : null };
  };
  /** the stages of an event, whoever keeps it */
  function stagesOf(e) {
    const r = raw(e.n);
    const fx = r.index.id;
    const own = (r.index.event.get(e.key) || []).slice();
    const src = e.raw || rawEvent(e, r);
    // a cup: the plugin's own page while it runs, else its series
    if (e.type === "tour") {
      const c = env.cup && e.n === state.season ? env.cup(String(e.key).slice(1)) : null;
      if (c && list(c.stages).some((s) => list(s.slots).length)) {
        return c.stages.filter((s) => list(s.slots).length).map((s) => {
          const ms = s.slots.filter((m) => !m.bye && !m.skipped && !m.internal).map((m) => ({ ...wrap({ ...m, teamA: m.a, teamB: m.b, a: m.ra, b: m.rb }, fx), round: num(m.round), wave: m.wave }));
          const groups = list(s.groups).filter((g) => g.prefix && ms.some((m) => m.id.startsWith(g.prefix + "-")));
          return groups.length ? B.stage({ groups: groups.map((g) => ({ name: g.letter, matches: ms.filter((m) => m.id.startsWith(g.prefix + "-")), seeds: list(g.table).map((y) => (y && y.teamId != null ? y.teamId : null)) })) }) : B.stage({ kind: s.type === "swiss" ? "swiss" : undefined, name: s.type === "swiss" ? "swiss" : undefined, matches: ms });
        });
      }
      return fromSeries(own);
    }
    if (!src || !list(src.slots).length) return fromSeries(own);
    // the recorded RLCS and the formats of the user's own (../historical/stages.js): the stages say what they are
    if (V && src.key && list(src.stages).length && /^[A-Z]+\d+[A-Z]/.test(String(src.slots[0].id)) && (state.historical || src.fmt)) {
      const at = new Map(src.slots.map((s) => [s.id, s]));
      const m2 = (m) => wrap(at.get(m.id), fx);
      return V.stages(src, fx).map((s) => (s.kind === "groups" ? B.stage({ name: s.name || "groups", groups: s.groups.map((g) => ({ name: g.name, matches: g.matches.map(m2), seeds: g.table.map((y) => y.id) })) }) : s.kind === "swiss" ? B.stage({ kind: "swiss", matches: s.rounds.flatMap((y) => y.list.map(m2)) }) : B.stage({ name: s.name === "tree" ? "playoffs" : s.name || "playoffs", matches: s.cols.flatMap((c) => c.list.map(m2)) })));
    }
    const slots = src.slots.filter((s) => s && s.id && !s.bye && !s.internal);
    const ms = slots.map((s) => wrap(s, fx));
    const groups = list(src.groups).map((g, i) => ({ prefix: g.prefix ? g.prefix + "-" : `${g.id}-`, name: g.id || String.fromCharCode(65 + i), seeds: g.seeds || g.teamIds })).filter((g) => ms.some((m) => m.id.startsWith(g.prefix)));
    const out = [];
    if (groups.length) out.push(B.stage({ groups: groups.map((g) => ({ name: g.name, seeds: g.seeds, matches: ms.filter((m) => m.id.startsWith(g.prefix)) })) }));
    const rest = ms.filter((m) => !groups.some((g) => m.id.startsWith(g.prefix)));
    for (const p of [...new Set(rest.map((m) => m.id.slice(0, m.id.indexOf("-"))))]) out.push(B.stage({ matches: rest.filter((m) => m.id.slice(0, m.id.indexOf("-")) === p) }));
    return out;
  }
  function rawEvent(e, r) {
    const id = String(e.key).slice(1);
    const h = r.h;
    const is = (x) => x && String(x.id) === id;
    if (e.type === "duel") return list(r.now ? (state.duels || {}).events : h.events).find((x) => is(x) && x.mode) || null;
    if (e.key[0] === "r") return Object.values(h.regionEvents || {}).flat().find(is) || null;
    return list(h.events).find((x) => is(x) && !x.mode) || null;
  }
  /** a finished cup: its series are all that is left, and they are enough */
  function fromSeries(fx) {
    if (!fx.length) return [];
    const ms = fx.map((f) => ({ id: f.slotId || String(f.id), a: f.homeId, b: f.awayId, ra: null, rb: null, winner: f.played ? wonBy(f) : null, score: f.played ? score(f, f.homeId) : null, bestOf: f.bestOf || null, round: num(f.round), side: f.stage, date: f.date, fx: f.played ? f.id : null, group: (f.rlcEvent && f.rlcEvent.group) || null }));
    const head = (m) => m.id.slice(0, Math.max(0, m.id.indexOf("-")));
    const parts = [...new Set(ms.map((m) => (m.group ? "#" : head(m))))];
    return parts.map((p) => {
      const own = ms.filter((m) => (m.group ? "#" : head(m)) === p);
      if (p === "#") return B.stage({ groups: [...new Set(own.map((m) => m.group))].sort().map((g) => ({ name: g, matches: own.filter((m) => m.group === g) })) });
      return B.stage({ matches: own });
    });
  }

  /** every event of this kind in the other seasons: who won it */
  function winners(b, e) {
    const same = (x) => x.kind === e.kind && x.type === e.type && x.mode === e.mode && (x.international ? null : x.region) === (e.international ? null : e.region);
    const nth = (n) => {
      const all = eventsOf(n).filter(same);
      return { all, at: n === e.n ? all.findIndex((x) => x.to === e.to) : -1 };
    };
    const at = e.type === "tour" ? -1 : nth(e.n).at;
    const bare = (x) => slug(x.label || x.name).replace(/-?(19|20)\d\d$/, "");
    const out = [];
    for (const s of [...seasons].reverse()) {
      if (s.n === e.n) continue;
      const all = nth(s.n).all;
      const x = e.type === "tour" ? all.find((y) => bare(y) === bare(e)) : all[at];
      if (x && x.stage === "done" && x.champion != null) out.push({ ...brief(x), s: x.start, y: seasonRef(s.n), win: sideOf(b, x, x.champion), winName: x.type === "duel" ? x.championName : null });
    }
    return out.slice(0, 8);
  }

  function event(e) {
    const b = book(e.n);
    const r = raw(e.n);
    const fx = r.index.event.get(e.key) || [];
    const src = e.raw || rawEvent(e, r) || {};
    const t = (id) => sideOf(b, e, id);
    const stages = stagesOf(e);
    const give = (m) => ({ i: m.id, a: m.a == null ? null : t(m.a), b: m.b == null ? null : t(m.b), ...(m.score ? { s: m.score } : {}), ...(m.winner != null ? { w: m.winner === m.a ? 0 : 1 } : {}), bo: m.bestOf, d: m.date, ...(m.fx != null ? { to: matchTo(e.n, { id: m.fx }) } : {}), ...(m.col != null ? { c: m.col, r: m.row, low: m.low ? 1 : 0, in: m.in, nm: m.name } : {}) });
    const tree = (x) => ({ cols: x.cols, rows: x.rows, halves: x.halves, m: x.matches.map(give) });
    const tab = (rows2) => rows2.map((y) => ({ ...y, id: t(y.id) }));
    const field = new Set([...list(src.field).map((y) => (y && typeof y === "object" ? y.teamId : y)).filter((y) => y != null && y >= 0), ...e.standings.map((y) => y.teamId)]);
    for (const f of fx) (field.add(f.homeId), field.add(f.awayId));

    // who really played for each side: the three with the most games, from the series; before that the club's own three
    const games = new Map();
    const sum = new Map();
    for (const f of fx) {
      if (!f.played) continue;
      for (const g of list(f.games))
        for (const [side, lines] of [[f.homeId, g.homeLines], [f.awayId, g.awayLines]])
          for (const l of list(lines)) {
            if (!l || l.id == null) continue;
            const m = games.get(side) || games.set(side, new Map()).get(side);
            m.set(l.id, (m.get(l.id) || 0) + 1);
            const q = sum.get(l.id) || sum.set(l.id, { side, g: 0, goals: 0, assists: 0, saves: 0, points: 0 }).get(l.id);
            q.g++;
            for (const k of ["goals", "assists", "saves", "points"]) q[k] += num(l[k]);
          }
    }
    const then = new Map(list(r.h.teams).map((y) => [y && y.id, y]));
    const size = e.mode !== 3 ? e.mode : e.teamSize || 3;
    const lineup = (id) => {
      const m = games.get(id);
      if (m) return [...m].sort((u, v) => v[1] - u[1]).map((y) => y[0]).slice(0, size + 1);
      if (e.nations) return list(nationSquad(src, id)).slice(0, 3);
      const side = env.season(e.n).sides[id];
      if (side) return list(side.playerIds);
      const own = then.get(id);
      const three = list(own && own.lineup).length ? own.lineup : list(own && own.playerIds).slice(0, 3);
      return e.type === "tour" && size !== 3 ? [] : three;
    };
    const ranks = new Map(e.standings.map((y) => [y.teamId, y]));
    const order = [...field].filter((id) => id != null).sort((u, v) => (ranks.get(u) ? ranks.get(u).from : 999) - (ranks.get(v) ? ranks.get(v).from : 999));
    const best = [...sum].filter(([, q]) => q.g >= 3).sort((u, v) => v[1].points / v[1].g - u[1].points / u[1].g).slice(0, 8).map(([p, q]) => ({ p: b.p(p), t: t(q.side), g: q.g, goals: q.goals, assists: q.assists, saves: q.saves, avg: Math.round(q.points / q.g) }));
    // (a cup of mixed teams keeps no winner: who won its final is)
    const last = stages.length && stages[stages.length - 1].tree;
    const final = last && e.stage === "done" && e.champion == null ? last.matches.find((m) => m.name[0] === "final" && m.winner != null) : null;
    const champion = e.champion != null ? e.champion : final ? final.winner : null;
    const around = eventsOf(e.n).filter((x) => x.type === e.type && x.mode === e.mode && (x.international || e.international || x.region === e.region));
    const at = around.findIndex((x) => x.to === e.to);
    const key = src.key && state.historical ? src.key : null;
    const era = key && env.records ? realYears().all.eras[e.n - 1] : null;
    const was = era && e.stage === "done" ? era.events.find((x) => x.key === key) : null;
    return {
      kind: "event", path: e.to, title: e.name, who: b.who, clubs: b.clubs, type: e.type === "tour" ? "cup" : e.kind, mode: size, region: e.international ? null : e.region, international: e.international,
      season: seasonRef(e.n), start: e.start, end: e.end, stage: e.stage, size: e.size || order.length, prize: prizeOf(e), city: e.city || src.city || (src.visual && src.visual.host && (e.kind === "major" || e.kind === "worlds") ? src.visual.host : null), lan: !!(e.lan || src.lan || e.international), host: e.host || null,
      champion: champion != null ? t(champion) : null, championName: e.type === "duel" ? e.championName : null, mvp: src.mvpId != null && src.mvpId >= 0 && people.has(src.mvpId) ? b.p(src.mvpId) : null,
      stages: stages.map((s) => ({ kind: s.kind, name: s.name, done: s.done, ...(s.tree ? { tree: tree(s.tree) } : {}), ...(s.table ? { table: tab(s.table), rounds: s.rounds.map((y) => y.map(give)) } : {}), ...(s.groups ? { groups: s.groups.map((g) => ({ name: g.name, table: tab(g.table), ...(g.tree ? { tree: tree(g.tree) } : { rounds: g.rounds.map((y) => y.map(give)) }) })) } : {}) })),
      records: !!state.historical,
      standings: e.standings.map((y) => ({ t: t(y.teamId), p: y.from, l: y.label, $: y.prize, pts: y.points || null })),
      teams: order.map((id) => ({ t: t(id), who: lineup(id).filter((p) => people.has(p)).map((p) => b.p(p)) })),
      best, winners: winners(b, e),
      prev: at > 0 ? brief(around[at - 1]) : null, next: at >= 0 && at < around.length - 1 ? brief(around[at + 1]) : null,
      was: was && list(was.won).length ? { team: was.won[0], ...realClub(b, was.won[0], era), who: was.won.slice(1).map((k) => realRef(b, k, era)) } : null,
      real: !!(was && list(was.won).length),
    };
  }
  const nationSquad = (src, id) => {
    const s = src && src.squads && src.squads[id];
    return Array.isArray(s) ? s : s && (s.lineup || s.playerIds || s.players);
  };

  // ---------------------------------------------------------------- a series with its games

  function match(n, id) {
    const r = raw(n);
    const f = r.index.id.get(Number(id));
    if (!f || !f.played) return null;
    const b = book(n);
    const own = mixedSides(f);
    const t = (x) => (own && own[x] ? b.named("x" + x, own[x]) : b.t(x));
    const a = t(f.homeId);
    const c = t(f.awayId);
    const e = eventBy(n, eventKey(f));
    const lines = (all) => list(all).map((l) => ({ p: people.has(l.id) ? b.p(l.id) : null, n: l.name, g: num(l.goals), a: num(l.assists), s: num(l.saves), sh: num(l.shots), pt: num(l.points) }));
    const games = list(f.games).map((g) => ({ s: [num(g.homeGoals), num(g.awayGoals)], ot: !!g.overtime, a: lines(g.homeLines), b: lines(g.awayLines) }));
    const sum = (side) => {
      const m = new Map();
      for (const g of games) for (const l of g[side]) { const x = m.get(l.n) || m.set(l.n, { p: l.p, n: l.n, g: 0, a: 0, s: 0, sh: 0, pt: 0 }).get(l.n); for (const k of ["g", "a", "s", "sh", "pt"]) x[k] += l[k]; }
      return [...m.values()].sort((u, v) => v.pt - u.pt);
    };
    // the two before and after this day
    const met = [];
    if (!own && f.duelId == null)
      for (const s of [...seasons].reverse())
        for (const y of [...(raw(s.n).index.team.get(f.homeId) || [])].reverse())
          if (y.played && y !== f && !mixedSides(y) && (y.homeId === f.awayId || y.awayId === f.awayId)) met.push(line(b, s.n, y, f.homeId));
    return {
      kind: "match", path: matchTo(n, f), title: `${b.clubs[a].n} – ${b.clubs[c].n}`, who: b.who, clubs: b.clubs, a, b: c, s: score(f, f.homeId), w: wonBy(f) === f.homeId ? 0 : 1, d: f.date, bo: f.bestOf || null,
      ev: brief(e), season: seasonRef(n), st: f.stage, games, total: [sum("a"), sum("b")], mvp: f.mvpId != null && f.mvpId >= 0 && people.has(f.mvpId) ? b.p(f.mvpId) : null,
      met: met.slice(0, 8), record: [met.filter((x) => x.w === 0).length + (wonBy(f) === f.homeId ? 1 : 0), met.filter((x) => x.w === 1).length + (wonBy(f) === f.homeId ? 0 : 1)],
    };
  }

  // ---------------------------------------------------------------- the lists

  function home() {
    const b = book(state.season);
    const all = eventsOf(state.season);
    const live = all.filter((e) => e.stage === "live").sort((x, y) => weight(y) - weight(x) || cmp(x.end, y.end));
    const next = all.filter((e) => e.stage === "pending" && e.start >= today).sort((x, y) => cmp(x.start, y.start) || weight(y) - weight(x));
    const big = next.filter((e) => weight(e) >= 4);
    const done = [...all].filter((e) => e.stage === "done" && e.champion != null);
    if (done.length < 6 && seasons.length > 1) done.unshift(...eventsOf(seasons[seasons.length - 2].n).filter((e) => e.stage === "done" && e.champion != null));
    done.sort((x, y) => cmp(y.end, x.end) || weight(y) - weight(x));
    // the last results: the two latest days somebody played, the big events and the own matches first
    const played = [];
    for (const s of [...seasons].reverse()) {
      played.push(...raw(s.n).fixtures.filter((f) => f && f.played && !mixedSides(f) && f.duelId == null).slice(-60).map((f) => [s.n, f]));
      if (played.length >= 12) break;
    }
    const me = state.userTeamId;
    const worth = ([n, f]) => (f.homeId === me || f.awayId === me ? 3 : 0) + weight(eventBy(n, eventKey(f)) || {}) / 4;
    played.sort((x, y) => cmp(y[1].date, x[1].date) || worth(y) - worth(x) || y[1].id - x[1].id);
    // (who went to a club; the day a season ends, everybody who stops stands before them)
    const signed = (n) => H.moves(state, data, { limit: 200, season: n }, { label: env.label }).rows.filter((m) => m.to >= 0);
    let moved = signed(state.season);
    if (moved.length < 8 && seasons.length > 1) moved = [...moved, ...signed(seasons[seasons.length - 2].n)];
    const s = env.season(state.season);
    return {
      kind: "home", path: "", title: "Wiki", me: { p: state.userPlayerId != null && people.has(state.userPlayerId) ? b.p(state.userPlayerId) : null, t: clubs.has(me) ? b.t(me) : null },
      live: live.slice(0, 5).map((e) => row(b, e)), next: [...big.slice(0, 5), ...next.filter((e) => !big.includes(e)).slice(0, Math.max(0, 5 - big.length))].sort((x, y) => cmp(x.start, y.start)).map((e) => row(b, e)),
      done: done.slice(0, 6).map((e) => row(b, e)), last: played.slice(0, 8).map(([n, f]) => line(b, n, f)),
      moves: moved.slice(0, 8).map((m) => moveRow(b, m)), top: s ? s.ranking.filter((r) => r.points).slice(0, 8).map((r) => ({ t: b.t(r.teamId), pts: r.points, r: r.region })) : [],
      season: seasonRef(state.season), counts: [rows.filter((x) => !x.gone).length, teams.filter((x) => !x.gone).length], who: b.who, clubs: b.clubs,
    };
  }
  const moveRow = (b, m) => ({ d: m.date, p: b.p(m.pid), from: m.from >= 0 ? b.t(m.from) : m.from, to: m.to >= 0 ? b.t(m.to) : m.to, fee: m.fee, mine: m.mine });

  function events(n) {
    const b = book(n);
    return { kind: "events", path: n === state.season ? "events" : `events/${seasons.find((s) => s.n === n).slug}`, title: "", season: seasonRef(n), seasons: seasons.map((s) => seasonRef(s.n)).reverse(), rows: eventsOf(n).map((e) => row(b, e)), who: b.who, clubs: b.clubs };
  }
  function ranking(n) {
    const b = book(n);
    const s = env.season(n);
    const rows2 = (s ? s.ranking : []).filter((r) => r.region && (clubs.has(r.teamId) || s.teams[r.teamId]));
    // (nobody has points yet: in the order of the last season)
    const before2 = seasons[seasons.findIndex((x) => x.n === n) - 1];
    if (before2 && !rows2.some((r) => r.points)) {
      const old = env.season(before2.n);
      const at = new Map((old ? old.ranking : []).map((r, i) => [r.teamId, i]));
      rows2.sort((x, y) => (at.has(x.teamId) ? at.get(x.teamId) : 999) - (at.has(y.teamId) ? at.get(y.teamId) : 999));
    }
    return { kind: "rankings", path: n === state.season ? "rankings" : `rankings/${seasons.find((x) => x.n === n).slug}`, title: "", season: seasonRef(n), seasons: seasons.map((x) => seasonRef(x.n)).reverse(), rows: rows2.map((r) => ({ t: b.t(r.teamId), r: r.region, pts: r.points, wr: r.worldRank, rr: r.regionRank, ti: r.titles })), who: b.who, clubs: b.clubs };
  }
  function transfers(q) {
    const b = book();
    const s = q.season && seasonOf(q.season);
    const m = H.moves(state, data, { limit: 500, kind: "all", season: s ? s.n : undefined }, { label: env.label });
    return { kind: "transfers", path: s && !s.now ? `transfers/${s.slug}` : "transfers", title: "", season: seasonRef(m.season), seasons: m.seasons.map((x) => seasonRef(x.season)), total: m.total, spent: m.spent, late: m.late ? m.since : null, rows: m.rows.map((x) => ({ ...moveRow(b, x), r: x.region })), who: b.who, clubs: b.clubs };
  }
  /** a season in short: what was won, the best clubs, the best players */
  function season(n) {
    const b = book(n);
    const s = env.season(n);
    const h = raw(n).h;
    const ppl = list(h.players).filter((p) => p && p.season && num(p.season.games) >= 10);
    const best = (k) => [...ppl].sort((x, y) => num(y.season[k]) - num(x.season[k])).slice(0, 5).filter((p) => num(p.season[k])).map((p) => ({ p: b.p(p.id), v: num(p.season[k]), t: p.teamId != null && p.teamId >= 0 && clubs.has(p.teamId) ? b.t(p.teamId) : null }));
    const at = seasons.findIndex((x) => x.n === n);
    const own = list(env.awards).filter((a) => a && a.s === n && a.c !== "squad");
    const squad = list(env.awards).find((a) => a && a.s === n && a.c === "squad");
    const big = eventsOf(n).filter((e) => e.type !== "tour" && (e.international || (e.kind === "major" && e.mode === 3)));
    const R = env.records && state.historical ? realYears().all.eras[n - 1] : null;
    return {
      kind: "season", path: `season/${seasons[at].slug}`, title: "", season: seasonRef(n), now: seasons[at].now, start: s ? s.start : "", end: s ? s.end : "", events: big.map((e) => row(b, e)),
      regional: eventsOf(n).filter((e) => e.type === "rlcs" && !e.international && e.kind !== "major" && e.region === (s && s.userRegion) && e.stage === "done" && e.kind !== "lcq").map((e) => row(b, e)),
      top: s ? s.ranking.filter((r) => r.points).slice(0, 10).map((r) => ({ t: b.t(r.teamId), pts: r.points, r: r.region, ti: r.titles })) : [],
      goals: best("goals"), assists: best("assists"), saves: best("saves"), mvps: best("mvps"),
      awards: own.map((a) => ({ name: a.name || a.c, p: a.p != null && people.has(a.p) ? b.p(a.p) : null, n: a.n, t: a.t != null ? b.t(a.t) : null, r: a.r || null })), squad: squad && squad.t != null ? b.t(squad.t) : null, squadName: squad ? squad.name || squad.c : null,
      prev: at > 0 ? seasonRef(seasons[at - 1].n) : null, next: at < seasons.length - 1 ? seasonRef(seasons[at + 1].n) : null,
      was: R && R.end < today ? `rlcs/${slug(R.label)}` : null, who: b.who, clubs: b.clubs,
    };
  }
  /** all seasons of the career with their world champion, and the real ones before */
  function history() {
    const b = book();
    const mine = [...seasons].reverse().map((s) => {
      const e = eventsOf(s.n).find((x) => x.kind === "worlds" && x.mode === 3);
      const d = env.season(s.n);
      return { y: seasonRef(s.n), now: s.now, start: d ? d.start : "", end: d ? d.end : "", ev: brief(e), win: e && e.champion != null ? b.t(e.champion) : null, top: d && d.ranking[0] && d.ranking[0].points ? b.t(d.ranking[0].teamId) : null };
    });
    const R = realYears();
    const old = [...R.eras].reverse().map((e) => {
      const w = e.events.find((x) => x.kind === "worlds");
      const won = list(w && w.won);
      return { label: e.label, year: `rlcs/${slug(e.label)}`, start: e.start, end: e.end, team: won[0] || null, ...(won[0] ? realClub(b, won[0], e) : {}), who: won.slice(1).map((k) => realRef(b, k, e)) };
    });
    return { kind: "seasons", path: "seasons", title: "", mine, old, real: old.length > 0, who: b.who, clubs: b.clubs };
  }
  /** a real season of the RLCS: who won what, and who played */
  function rlcs(s) {
    const R = realYears();
    const at = R.eras.findIndex((e) => slug(e.label) === s || e.key.toLowerCase() === s);
    if (at < 0) return null;
    const era = R.eras[at];
    const b = book();
    const byKey = new Map(era.clubs.map((c) => [c.key, c]));
    const { lineupOf } = env.records;
    const club = (key, phase) => {
      const c = byKey.get(key);
      if (!c) return null;
      const l = lineupOf(c, phase || 0) || c.by[0];
      return { n: c.name, ...realClub(b, c.name, era), who: list(l && l[1]).map((k) => realRef(b, k, era)) };
    };
    const order = { worlds: 0, major: 1, open: 2, league: 2 };
    const evs = era.events.filter((e) => list(e.won).length && e.kind !== "lcq");
    const pot = (e) => list(e.prizes).reduce((n, p) => n + (p[1] - p[0] + 1) * p[2], 0) || null;
    const show = (e) => ({ n: e.name, k: e.kind, r: e.region === "world" ? null : e.region, s: e.start, e: e.end, city: e.city || null, prize: pot(e), team: e.won[0], ...realClub(b, e.won[0], era), who: e.won.slice(1).map((k) => realRef(b, k, era)) });
    const world = era.events.find((e) => e.kind === "worlds");
    return {
      kind: "rlcs", path: `rlcs/${slug(era.label)}`, title: `RLCS ${era.label}`, start: era.start, end: era.end,
      big: evs.filter((e) => e.region === "world" || e.kind === "worlds").sort((x, y) => cmp(x.start, y.start)).map(show),
      regional: evs.filter((e) => e.region !== "world" && e.kind !== "worlds").sort((x, y) => cmp(x.region, y.region) || (order[x.kind] || 3) - (order[y.kind] || 3) || cmp(x.start, y.start)).map(show),
      field: world ? { n: world.name, teams: list(world.teams).map((k) => club(k, world.phase)).filter(Boolean) } : null,
      prev: at > 0 ? { label: R.eras[at - 1].label, to: `rlcs/${slug(R.eras[at - 1].label)}` } : null, next: at < R.eras.length - 1 ? { label: R.eras[at + 1].label, to: `rlcs/${slug(R.eras[at + 1].label)}` } : null,
      real: true, who: b.who, clubs: b.clubs,
    };
  }
  function coach(s) {
    const t = list(state.teams).find((x) => isClub(x) && x.manager && x.manager.name && slug(x.manager.name) === s);
    if (!t) return null;
    const b = book();
    return { kind: "coach", path: `coach/${s}`, title: t.manager.name, club: b.t(t.id), since: t.manager.since || null, style: t.manager.style || "", region: t.region || null, roster: list(t.playerIds).filter((p) => people.has(p)).map((p) => b.p(p)), last: lastOf("team", t.id, 5).map(([n, f]) => line(b, n, f, t.id)), who: b.who, clubs: b.clubs };
  }

  // ---------------------------------------------------------------- finding

  /** everything there is, for the search field: [kind, name, address, more, weight]; the window keeps it for the day */
  function index() {
    const out = [];
    for (const x of people.values()) out.push(["p", x.name, x.to, x.team != null ? clubs.get(x.team).name : "", x.nation, x.id, x.retired ? 2 : x.team != null ? 0 : 1]);
    for (const x of clubs.values()) out.push(["t", x.name, x.to, x.tag, x.region || "", x.id, x.gone ? 2 : 0]);
    for (const s of [...seasons].reverse()) for (const e of eventsOf(s.n)) out.push(["e", e.name, e.to, s.n, e.international ? "" : e.region || "", null, 9 - weight(e)]);
    for (const t of list(state.teams)) if (isClub(t) && t.manager && t.manager.name && t.manager.id !== -1) out.push(["c", t.manager.name, `coach/${slug(t.manager.name)}`, t.name, t.region || "", null, 0]);
    return { rows: out, seasons: seasons.map((s) => [s.n, s.label]) };
  }
  /** an address by name or number: "zen", "~12" (a link from another page of the hub knows the number only) */
  function find(map, s) {
    if (s[0] === "~") return map.get(Number(s.slice(1))) || null;
    for (const x of map.values()) if (x.slug === s) return x;
    return null;
  }

  /** the page of an address, or null @param {string} path */
  function page(path) {
    const at = String(path || "").toLowerCase().replace(/^\/+|\/+$/g, "").split("/").map((x) => (!x || x[0] === "~" ? x : decode(x)));
    const [kind, one, ...more] = at;
    const s = () => (one ? seasonOf(one) : seasons[seasons.length - 1]);
    switch (kind) {
      case "": return home();
      case "player": { const x = one && find(people, one); return x ? player(x.id) : null; }
      case "team": { const x = one && find(clubs, one); return x ? team(x.id) : null; }
      case "coach": return one ? coach(one) : null;
      case "events": return s() ? events(s().n) : null;
      case "event": {
        // "event/~g1003/2": an event by its key and season, from a page that knows nothing else
        if (one && one[0] === "~") { const n = Number(more[0]) || state.season; const key = one.slice(1); const all = seasons.some((x) => x.n === n) ? eventsOf(n) : [];
          // (another region's event has the same number behind another letter; the nations' World Cup is the one of the season)
          const e = all.find((x) => String(x.key).toLowerCase() === key) || (key[0] === "g" && all.find((x) => x.key === "r" + key.slice(1))) || (key[0] === "w" && all.find((x) => x.kind === "worldcup")) || null;
          return e ? event(e) : null;
        }
        const e = s() ? eventsOf(s().n).find((x) => x.slug === more.join("/")) : null;
        return e ? event(e) : null;
      }
      case "match": return s() && more[0] ? match(s().n, more[0]) : null;
      case "rankings": return s() ? ranking(s().n) : null;
      case "transfers": return transfers({ season: one });
      case "season": return s() ? season(s().n) : null;
      case "seasons": return history();
      case "rlcs": return !one ? history() : one === "player" ? oldPlayer(more[0] || "") : one === "team" ? oldTeam(more[0] || "") : rlcs(one);
      default: return null;
    }
  }
  return { page, index, seasons, people, clubs, eventsOf };
}
const decode = (x) => {
  try {
    return slug(decodeURIComponent(x));
  } catch (e) {
    return slug(x);
  }
};

module.exports = { wiki, slug, eventKey };
