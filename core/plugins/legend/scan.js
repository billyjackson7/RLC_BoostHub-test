"use strict";

/**
 * The scene's memory (pure): goes through every played series once, in the order they were played, and keeps short numbers
 * for every player and club. Facts, nicknames, LAN types and "at your age" are all read from here, so they never disagree.
 *
 * Only whole days that are over are read (a day in progress can still change). A career that starts with this plugin later
 * is read from its finished seasons on, in silence.
 */
const book = require("../records/book");

const LAN = new Set(["major", "worlds", "worldcup", "championship", "lan", "international"]);
const BIG = new Set(["major", "worlds"]);
const num = (/** @type {any} */ x) => Number(x) || 0;
const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);

/** a number from 0 to 1 out of a text, the same every time */
function dice(/** @type {string} */ text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** how long an overtime was, in seconds: as it was measured, else (a simulated game) the same believable length every time */
const overtimeOf = (/** @type {any} */ g, /** @type {string} */ key) => (num(g.rlcOt) > 0 ? num(g.rlcOt) : Math.min(1500, 4 + Math.round(-Math.log(1 - 0.9995 * dice("ot:" + key)) * 68)));

const empty = () => ({ v: 1, day: "", season: 0, ev: [], p: {}, t: {}, facts: {} });

/**
 * A player: g/s games and score [online, LAN], o goals [online, LAN], w series won, l lost, ot overtime games [won, lost],
 * d games decided in the last game of a full series [won, lost], ft finals [won, lost, lost in a row], m Majors, W Worlds, L other LAN titles,
 * c clubs with a title, r regions with a title, hat hat tricks, run goals in a row [now, best], dry games without [now, best],
 * lan LAN events, mvp, a the ages with what was reached by then: { age: [titles, goals, wins] }
 */
const player = (/** @type {any} */ idx, /** @type {any} */ id) =>
  (idx.p[id] = idx.p[id] || { g: [0, 0], s: [0, 0], o: [0, 0], w: 0, l: 0, ot: [0, 0], d: [0, 0], ft: [0, 0, 0], m: 0, W: 0, L: 0, c: [], r: [], hat: 0, run: 0, dry: 0, lan: 0, mvp: 0, sv: 0, a: {} });
/** a club: run series in a row (won: above 0), ft as above, m Majors in a row, by who knocked it out last [club, times in a row], s sweeps, rs reverse sweeps, g7 full series won */
const club = (/** @type {any} */ idx, /** @type {any} */ id) => (idx.t[id] = idx.t[id] || { run: 0, ft: [0, 0, 0], m: 0, by: [0, 0], s: 0, rs: 0, g7: 0, ot: 0 });

/**
 * @param {any} idx @param {any} state
 * @param {(id: string, v: number, who: { kind: "p"|"t", id: any, name: string }, x: any) => void} cand somebody did something: maybe a record
 * @param {(m: any) => void} [mine] a series of the user's club, for its story (story.js)
 * @returns {number} how many series were new
 */
function update(idx, state, cand, mine) {
  let n = 0;
  const today = String(state.currentDate || "");
  for (const s of book.seasons(state)) {
    s.userTeam = s.src ? s.src.userTeamId : state.userTeamId;
    s.userPlayer = state.userPlayerId;
    if (s.season < idx.season) continue;
    const teams = new Map(s.teams.map((/** @type {any} */ t) => [t.id, t]));
    const people = new Map(s.players.map((/** @type {any} */ p) => [p.id, p]));
    const events = [...s.events];
    for (const [r, evs] of Object.entries(s.regionEvents || {})) if (r !== s.userRegion) events.push(...list(evs));
    const evs = new Map(events.filter(Boolean).map((e) => [e.id, e]));
    const from = s.season === idx.season ? idx.day : "";
    const fixtures = s.fixtures
      .filter((/** @type {any} */ f) => f && f.played === true && f.wcId == null && f.duelId == null && f.mode == null && !f.rlcRanked && !f.rlcShow && !f.rlcTrial && list(f.games).length && teams.has(f.homeId) && teams.has(f.awayId) && String(f.date) >= from && (!s.current || String(f.date) < today))
      .sort((/** @type {any} */ a, /** @type {any} */ b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : num(a.id) - num(b.id)));
    for (const f of fixtures) {
      n++;
      series(idx, s, f, evs.get(f.eventId), teams, people, cand, s.userTeam === f.homeId || s.userTeam === f.awayId ? mine : null);
    }
    for (const e of events) {
      const key = `${s.season}:${e && e.id}`;
      if (!e || e.stage !== "done" || e.championId == null || !teams.has(e.championId) || e.mode || idx.ev.includes(key)) continue;
      if (s.current && String(e.endDate || "") >= today) continue;
      idx.ev.push(key);
      if (LAN.has(String(e.kind))) title(idx, s, e, teams, people, cand);
    }
    idx.season = s.season;
    idx.day = s.current ? today : "";
    if (!s.current) idx.ev = idx.ev.filter((/** @type {string} */ k) => k.startsWith(s.season + ":")).slice(-400);
  }
  return n;
}

function series(/** @type {any} */ idx, /** @type {any} */ s, /** @type {any} */ f, /** @type {any} */ e, /** @type {Map<any, any>} */ teams, /** @type {Map<any, any>} */ people, /** @type {any} */ cand, /** @type {any} */ mine) {
  const lan = !!e && LAN.has(String(e.kind)) ? 1 : 0;
  const ev = (e && e.name) || (f.rlcEvent && f.rlcEvent.name) || "";
  const games = list(f.games);
  let h = 0, a = 0, worst = 0;
  const order = [];
  for (const g of games) {
    if (num(g.homeGoals) === num(g.awayGoals)) continue;
    order.push(num(g.homeGoals) > num(g.awayGoals));
    num(g.homeGoals) > num(g.awayGoals) ? h++ : a++;
  }
  if (h === a) return;
  const home = h > a;
  const [win, lose] = home ? [f.homeId, f.awayId] : [f.awayId, f.homeId];
  const W = teams.get(win), O = teams.get(lose);
  const score = `${Math.max(h, a)}-${Math.min(h, a)}`;
  const x = { date: f.date, ev, score };
  const T = (/** @type {any} */ t) => ({ kind: /** @type {"t"} */ ("t"), id: t.id, name: t.name });
  let up = 0;
  for (const homeWon of order) (up += homeWon === home ? 1 : -1), (worst = Math.min(worst, up));
  const full = games.length >= num(f.bestOf) && num(f.bestOf) >= 5 && Math.abs(h - a) === 1;
  const final = f.stage === "final" && !!e && String(e.kind) !== "lcq";

  // ---- the two clubs
  const cw = club(idx, win), cl = club(idx, lose);
  cw.run = Math.max(0, cw.run) + 1;
  cl.run = Math.min(0, cl.run) - 1;
  cand("t.run", cw.run, T(W), x);
  cand("t.slump", -cl.run, T(O), x);
  if (Math.min(h, a) === 0 && Math.max(h, a) >= 3) cand("t.sweeps", ++cw.s, T(W), x);
  if (worst <= -3) (cw.rs++, cand("t.reverse", cw.rs, T(W), { ...x, opp: O.name }));
  if (full && num(f.bestOf) >= 7) cand("t.seven", ++cw.g7, T(W), x);
  if (final) {
    cw.ft[0]++, (cw.ft[2] = 0), cl.ft[1]++, cl.ft[2]++;
    cand("t.finals", cw.ft[0] + cw.ft[1], T(W), x);
    cand("t.finals", cl.ft[0] + cl.ft[1], T(O), x);
    cand("t.finalslost", cl.ft[2], T(O), x);
  }
  if (f.stage !== "group" && e && num(f.round) >= 0 && f.stage !== "upper") {
    // out of a tournament: by whom, and how often in a row by the same club
    cl.by = cl.by[0] === win ? [win, cl.by[1] + 1] : [win, 1];
    if (cl.by[1] >= 2) cand("t.curse", cl.by[1], T(O), { ...x, opp: W.name });
  }
  let total = 0, against = 0;
  /** @type {Map<any, any>} */ const line = new Map();
  games.forEach((g, i) => {
    const hg = num(g.homeGoals), ag = num(g.awayGoals);
    total += hg + ag;
    against += home ? ag : hg;
    const wt = hg > ag ? f.homeId : f.awayId, lt = hg > ag ? f.awayId : f.homeId;
    const gx = { ...x, score: `${Math.max(hg, ag)}-${Math.min(hg, ag)}`, opp: teams.get(lt).name };
    if (g.overtime) {
      const len = overtimeOf(g, `${s.season}:${f.id}:${i}`);
      club(idx, wt).ot++;
      cand("t.ot", club(idx, wt).ot, T(teams.get(wt)), gx);
      cand("t.longot", len, T(teams.get(wt)), gx);
    }
    if (lan) cand("t.margin", Math.abs(hg - ag), T(teams.get(wt)), gx);
    const best = [...list(g.homeLines), ...list(g.awayLines)].reduce((m, l) => (l && num(l.points) > num(m && m.points) ? l : m), null);
    for (const [lines, tid] of [[g.homeLines, f.homeId], [g.awayLines, f.awayId]])
      for (const l of list(lines)) {
        if (!l || l.id == null) continue;
        const p = player(idx, l.id);
        const who = { kind: /** @type {"p"} */ ("p"), id: l.id, name: l.name || (people.get(l.id) || {}).name || "?" };
        const o = { ...gx, opp: teams.get(tid === f.homeId ? f.awayId : f.homeId).name };
        const won = tid === wt;
        p.g[lan]++, (p.s[lan] += num(l.points)), (p.o[lan] += num(l.goals)), (p.sv += num(l.saves));
        if (g.overtime) p.ot[won ? 0 : 1]++, won && cand("p.ot", p.ot[0], who, o);
        if (num(l.goals) > 0) (p.run++, (p.dry = 0), cand("p.run", p.run, who, o));
        else (p.dry++, (p.run = 0), cand("p.dry", p.dry, who, o));
        if (num(l.goals) >= 3) cand("p.hat", ++p.hat, who, o);
        if (best === l) (p.mvp++, cand("p.mvp", p.mvp, who, o));
        if (lan) {
          cand("p.lansaves", num(l.saves), who, o);
          cand("p.lanscore", num(l.points), who, o);
          if (final) cand("p.finalgoals", num(l.goals), who, o);
          cand("p.langoals", p.o[1], who, o);
        }
        const goals = p.o[0] + p.o[1];
        for (const m of [100, 250, 500, 1000]) if (goals >= m && goals - num(l.goals) < m) cand("p.first" + m, 1, who, { ...o, goals: m });
        const t = line.get(l.id) || { who, tid, g: 0, a: 0, s: 0, sh: 0 };
        (t.g += num(l.goals)), (t.a += num(l.assists)), (t.s += num(l.saves)), (t.sh += num(l.shots));
        line.set(l.id, t);
      }
  });
  if (Math.max(h, a) >= 3 && games.length <= 7) cand("t.wild", total, T(W), { ...x, opp: O.name });
  if (against === 0 && Math.max(h, a) >= 3) cand("t.clean", Math.max(h, a), T(W), { ...x, opp: O.name });

  if (mine) {
    const own = home === (s.userTeam === f.homeId);
    const l = line.get(s.userPlayer) || { g: 0, s: 0 };
    let lead = 0, at = 0;
    for (const homeWon of order) (at += homeWon === (s.userTeam === f.homeId) ? 1 : -1), (lead = Math.max(lead, at));
    const live = f.rlcLive || {};
    mine({ d: f.date, w: own, lan: lan === 1, ot: !!(games[games.length - 1] || {}).overtime, z: !!live.z, g: l.g, s: l.s, k: num(live.k), fin: final, back: own ? -worst : 0, down: own ? 0 : lead, opp: (own ? O : W).name, oppId: own ? lose : win, ev, score });
  }

  // ---- the players over the series
  for (const [id, t] of line) {
    const p = player(idx, id);
    const won = t.tid === win;
    const o = { ...x, opp: (won ? O : W).name };
    const age = num((people.get(id) || {}).age);
    won ? p.w++ : p.l++;
    cand("p.seriesgoals", t.g, t.who, o);
    cand("p.seriessaves", t.s, t.who, o);
    cand("p.seriesassists", t.a, t.who, o);
    cand("p.wins", p.w, t.who, o);
    if (won && worst <= -3) cand("p.reversegoals", t.g, t.who, o);
    if (full) p.d[won ? 0 : 1]++, won && cand("p.decider", p.d[0], t.who, o);
    if (lan && age) (cand("p.younglan", age, t.who, { ...o, age }), cand("p.oldlan", age, t.who, { ...o, age }));
    if (final) {
      won ? (p.ft[0]++, (p.ft[2] = 0)) : (p.ft[1]++, p.ft[2]++);
      cand("p.finals", p.ft[0] + p.ft[1], t.who, o);
      cand("p.finalslost", p.ft[1], t.who, o);
      cand("p.bridesmaid", p.ft[2], t.who, o);
    }
    if (age) p.a[age] = [p.m + p.W + p.L, p.o[0] + p.o[1], p.w];
  }
}

function title(/** @type {any} */ idx, /** @type {any} */ s, /** @type {any} */ e, /** @type {Map<any, any>} */ teams, /** @type {Map<any, any>} */ people, /** @type {any} */ cand) {
  const T = teams.get(e.championId);
  const kind = String(e.kind);
  const own = s.fixtures.filter((/** @type {any} */ f) => f && f.played && f.eventId === e.id && (f.homeId === T.id || f.awayId === T.id));
  const lost = own.reduce((/** @type {number} */ n, /** @type {any} */ f) => n + (f.homeId === T.id ? num(f.awayWins) : num(f.homeWins)), 0);
  const x = { date: e.endDate || e.startDate, ev: e.name, opp: "" };
  const who = { kind: /** @type {"t"} */ ("t"), id: T.id, name: T.name };
  const c = club(idx, T.id);
  if (own.length >= 3) cand("t.perfect", 100 - lost, who, { ...x, lost });
  if (kind === "major") {
    for (const [id, y] of Object.entries(idx.t)) if (Number(id) !== T.id) /** @type {any} */ (y).m = 0;
    cand("t.majors", ++c.m, who, x);
  }
  // who was in it: every line of the club in this event
  const ids = new Map();
  for (const f of own) for (const g of list(f.games)) for (const l of list(f.homeId === T.id ? g.homeLines : g.awayLines)) if (l && l.id != null) ids.set(l.id, l.name);
  for (const [id, name] of ids) {
    const p = player(idx, id);
    const P = people.get(id) || {};
    const age = num(P.age);
    const w = { kind: /** @type {"p"} */ ("p"), id, name: name || P.name || "?" };
    const o = { ...x, age, team: T.name };
    kind === "major" ? p.m++ : kind === "worlds" ? p.W++ : p.L++;
    if (!p.c.includes(T.id)) p.c.push(T.id);
    if (T.region && !p.r.includes(T.region)) p.r.push(T.region);
    if (kind === "major") cand("p.majors", p.m, w, o);
    if (kind === "worlds") cand("p.worlds", p.W, w, o);
    cand("p.titles", p.m + p.W + p.L, w, o);
    cand("p.clubs", p.c.length, w, o);
    cand("p.regions", p.r.length, w, o);
    if (age && BIG.has(kind)) {
      cand("p.young" + kind, age, w, o);
      cand("p.old" + kind, age, w, o);
    }
    if (age) p.a[age] = [p.m + p.W + p.L, p.o[0] + p.o[1], p.w];
  }
}

module.exports = { empty, update, dice, overtimeOf, LAN };
