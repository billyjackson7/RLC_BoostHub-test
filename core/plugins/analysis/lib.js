// @ts-check
"use strict";

/**
 * The analysis of a club's matches: pure functions over the career, nothing is written and nothing is estimated.
 *
 * The game keeps every game of the user's region and of the international events with a line per player (goals, assists,
 * saves, shots, points), simulated or played in Rocket League. Everything here is counted from those lines. A shot is
 * what Rocket League counts as one: a ball on its way into the goal. So a shot is a goal, or it was saved, or somebody
 * else was in the way or it went off the frame ("missed").
 *
 * What is asked for is a season: the one that is played once the club has some series in it, before that the last one.
 */

/** @typedef {{ games: number, goals: number, assists: number, saves: number, shots: number, points: number, mvps: number, series: number, wins: number }} Line */

const LAST = 5; // "the last matches"
const MIN_SERIES = 3; // of the club in this season, else last season's numbers are shown
const MIN_GAMES = 5; // a club or a player with fewer games says nothing about the region

/** @param {any} x */
const num = (x) => Number(x) || 0;
/** @param {any} x @returns {any[]} */
const list = (x) => (Array.isArray(x) ? x : []);
/** @param {number} a @param {number} b */
const per = (a, b) => (b ? a / b : 0);
const r2 = (/** @type {number} */ x) => Math.round(x * 100) / 100;

/** a finished 3v3 series between clubs: no duel, no national team, no ranked game or showmatch @param {any} f */
const counts = (f) =>
  !!f && f.played === true && f.duelId == null && f.wcId == null && f.mode == null && !f.rlcRanked && !f.rlcSixMans && !f.rlcShow && !f.rlcRoadCup && !f.rlcTrial && f.homeId != null && f.awayId != null && list(f.games).length > 0;

/** one side of a series: the score, and the sums of its games @param {any} f @param {boolean} home */
function sideOf(f, home) {
  const key = home ? ["home", "away"] : ["away", "home"];
  const out = { won: 0, lost: 0, games: 0, gf: 0, ga: 0, sf: 0, sa: 0, saves: 0, theirSaves: 0, ot: 0, otWon: 0, lines: new Map(), theirs: new Map(), hub: 0 };
  for (const g of list(f.games)) {
    if (!g) continue;
    const a = num(g[key[0] + "Goals"]);
    const b = num(g[key[1] + "Goals"]);
    out.games++;
    out.gf += a;
    out.ga += b;
    if (a > b) out.won++;
    else out.lost++;
    if (g.overtime) (out.ot++, a > b && out.otWon++);
    if (!g.simulated) out.hub++;
    for (const [n, to] of /** @type {[string, Map<number, any>][]} */ ([[key[0], out.lines], [key[1], out.theirs]])) {
      const lines = list(g[n + "Lines"]);
      // a team's own numbers where the game has them, else what its players did
      const shots = Math.max(num(g[n + "Shots"]), lines.reduce((s, l) => s + num(l && l.shots), 0), n === key[0] ? a : b);
      const saves = Math.max(num(g[n + "Saves"]), lines.reduce((s, l) => s + num(l && l.saves), 0));
      if (n === key[0]) (out.sf += shots), (out.saves += saves);
      else (out.sa += shots), (out.theirSaves += saves);
      for (const l of lines) {
        if (!l || l.id == null) continue;
        const x = to.get(l.id) || { id: l.id, name: l.name || "", games: 0, goals: 0, assists: 0, saves: 0, shots: 0, points: 0 };
        x.games++;
        for (const k of ["goals", "assists", "saves", "shots", "points"]) x[k] += num(l[k]);
        to.set(l.id, x);
      }
    }
  }
  return out;
}

/** what became of a side's shots: they add up to all of them @param {number} shots @param {number} goals @param {number} saved */
function shotsOf(shots, goals, saved) {
  const s = Math.max(shots, goals);
  const stopped = Math.min(saved, s - goals);
  return { shots: s, goals, saved: stopped, missed: s - goals - stopped };
}

/** the seasons of the career with their fixtures, the one being played last @param {any} state */
function seasonsOf(state) {
  const old = list(state.seasonHistory).filter((h) => h && h.season !== state.season).sort((a, b) => num(a.season) - num(b.season));
  return [...old.map((h) => ({ season: h.season, fixtures: list(h.fixtures), teams: list(h.teams), players: list(h.players) })), { season: state.season, fixtures: list(state.fixtures), teams: list(state.teams), players: list(state.players), now: true }];
}

/** the club's finished series of all seasons, the newest first @param {any} state @param {number} teamId @param {number} [n] */
function ownSeries(state, teamId, n = Infinity) {
  /** @type {any[]} */
  const out = [];
  for (const s of seasonsOf(state).reverse()) {
    const own = s.fixtures.filter((f) => counts(f) && (f.homeId === teamId || f.awayId === teamId));
    own.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : num(b.id) - num(a.id)));
    for (const f of own) {
      out.push({ f, season: s.season });
      if (out.length >= n) return out;
    }
  }
  return out;
}

const emptyClub = () => ({ series: 0, seriesWon: 0, games: 0, won: 0, gf: 0, ga: 0, sf: 0, sa: 0, saves: 0, theirSaves: 0 });
/** @returns {Line} */
const emptyLine = () => ({ games: 0, goals: 0, assists: 0, saves: 0, shots: 0, points: 0, mvps: 0, series: 0, wins: 0 });
/** @param {any} into @param {any} l */
const addLine = (into, l) => {
  for (const k of ["games", "goals", "assists", "saves", "shots", "points"]) into[k] += num(l[k]);
  return into;
};

/** the numbers per game that every page shows, from a player's sums @param {any} l */
const rates = (l) => ({
  goals: per(l.goals, l.games),
  assists: per(l.assists, l.games),
  saves: per(l.saves, l.games),
  shots: per(l.shots, l.games),
  points: per(l.points, l.games),
  acc: per(l.goals, l.shots),
});
/** and a club's @param {any} c */
const clubRates = (c) => ({
  wins: per(c.seriesWon, c.series),
  gf: per(c.gf, c.games),
  ga: per(c.ga, c.games),
  diff: per(c.gf - c.ga, c.games),
  sf: per(c.sf, c.games),
  sa: per(c.sa, c.games),
  acc: per(c.gf, c.sf),
  saves: per(c.saves, c.games),
  // of the balls that had to be saved: how many were
  stop: per(c.saves, c.saves + c.ga),
});

const mean = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function median(/** @type {number[]} */ xs) {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
}
/** the average of several sets of numbers, key by key @param {any[]} sets */
function meanOf(sets) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const k of Object.keys(sets[0] || {})) out[k] = mean(sets.map((s) => s[k]));
  return out;
}

/** every club and player of one season's fixtures @param {any[]} fixtures */
function tally(fixtures) {
  /** @type {Map<number, any>} */
  const clubs = new Map();
  /** @type {Map<number, any>} */
  const players = new Map();
  for (const f of fixtures) {
    if (!counts(f)) continue;
    for (const home of [true, false]) {
      const id = home ? f.homeId : f.awayId;
      const s = sideOf(f, home);
      const c = clubs.get(id) || emptyClub();
      c.series++;
      if (s.won > s.lost) c.seriesWon++;
      c.games += s.games;
      for (const k of /** @type {const} */ (["won", "gf", "ga", "sf", "sa", "saves", "theirSaves"])) c[k] += s[k];
      clubs.set(id, c);
      for (const l of s.lines.values()) {
        const p = players.get(l.id) || { ...emptyLine(), name: l.name, club: id, conceded: 0, team: 0 };
        addLine(p, l);
        p.club = id; // the last club he played for
        p.series++;
        p.conceded += per(s.ga, s.games) * l.games;
        p.team += per(s.gf, s.games) * l.games;
        if (s.won > s.lost) p.wins++;
        if (f.mvpId === l.id) p.mvps++;
        players.set(l.id, p);
      }
    }
  }
  return { clubs, players };
}

/** one series as the page shows it @param {any} f @param {number} teamId @param {any} state @param {number} season */
function seriesView(f, teamId, state, season) {
  const home = f.homeId === teamId;
  const s = sideOf(f, home);
  const foe = home ? f.awayId : f.homeId;
  const team = list(state.teams).find((t) => t && t.id === foe);
  const event = f.rlcEvent && f.rlcEvent.name ? String(f.rlcEvent.name) : ((list(state.events).find((e) => e && e.id === f.eventId) || {}).name || "");
  const table = (/** @type {Map<number, any>} */ m) => [...m.values()].map((l) => ({ ...l, mvp: f.mvpId === l.id })).sort((a, b) => b.points - a.points || b.goals - a.goals);
  return {
    id: f.id,
    season,
    date: f.date,
    event,
    foe: { id: foe, name: team ? team.name : "?" },
    won: s.won > s.lost,
    score: [s.won, s.lost],
    games: list(f.games).filter(Boolean).map((g) => ({ us: num(home ? g.homeGoals : g.awayGoals), them: num(home ? g.awayGoals : g.homeGoals), ot: !!g.overtime, hub: !g.simulated })),
    us: { ...shotsOf(s.sf, s.gf, s.theirSaves), saves: s.saves },
    them: { ...shotsOf(s.sa, s.ga, s.saves), saves: s.theirSaves },
    ot: s.ot,
    otWon: s.otWon,
    hub: s.hub,
    lines: table(s.lines),
    theirs: table(s.theirs),
  };
}

/** the sums of some series, seen from the club @param {any[]} series what seriesView gave */
function sumOf(series) {
  const c = emptyClub();
  /** @type {Map<number, any>} */
  const players = new Map();
  for (const s of series) {
    c.series++;
    if (s.won) c.seriesWon++;
    c.games += s.games.length;
    c.won += s.score[0];
    c.gf += s.us.goals;
    c.ga += s.them.goals;
    c.sf += s.us.shots;
    c.sa += s.them.shots;
    c.saves += s.us.saves;
    c.theirSaves += s.them.saves;
    for (const l of s.lines) {
      const p = players.get(l.id) || { ...emptyLine(), name: l.name };
      addLine(p, l);
      p.series++;
      if (s.won) p.wins++;
      if (l.mvp) p.mvps++;
      players.set(l.id, p);
    }
  }
  return { club: c, players };
}

/** place of a value among others, 1 is best @param {number} v @param {number[]} all @param {boolean} [low] less is better */
const placeOf = (v, all, low) => 1 + all.filter((x) => (low ? x < v - 1e-9 : x > v + 1e-9)).length;

/** what is good when it is low */
const LOW = new Set(["ga", "sa"]);

/**
 * Everything the page shows.
 * @param {any} state the career
 * @param {{ teamId?: number }} [opts]
 */
function analyse(state, opts) {
  const teamId = opts && opts.teamId != null ? opts.teamId : state.userTeamId;
  const all = seasonsOf(state);
  const team = list(state.teams).find((t) => t && t.id === teamId) || null;
  const own = ownSeries(state, teamId);
  const inSeason = (/** @type {any} */ s) => own.filter((x) => x.season === s.season).length;
  let base = all[all.length - 1];
  if (inSeason(base) < MIN_SERIES) base = all.slice().reverse().find((s) => inSeason(s) >= MIN_SERIES) || base;

  const { clubs, players } = tally(base.fixtures);
  const teams = new Map(base.teams.map((t) => [t && t.id, t]));
  const region = team ? team.region : state.userRegion;
  const inRegion = (/** @type {number} */ id) => !!teams.get(id) && teams.get(id).region === region;
  const nameOf = new Map(list(state.players).map((p) => [p && p.id, p && p.name]));

  // the clubs of the region with enough games (and one's own with any)
  const field = [...clubs].filter(([id, c]) => id === teamId || (inRegion(id) && c.games >= MIN_GAMES)).map(([id, c]) => ({ id, name: (teams.get(id) || {}).name || "?", games: c.games, series: c.series, won: c.seriesWon, ...clubRates(c), own: id === teamId }));
  const us = field.find((c) => c.own) || null;
  const rest = field.filter((c) => !c.own);
  const KEYS = ["wins", "gf", "ga", "sf", "sa", "acc", "saves", "stop"];
  const club = us && {
    record: [us.won, us.series - us.won],
    games: us.games,
    rows: KEYS.map((k) => {
      const mine = /** @type {any} */ (us)[k];
      const theirs = rest.map((c) => /** @type {any} */ (c)[k]);
      return { key: k, us: r3(mine), avg: r3(mean(theirs)), place: rest.length ? placeOf(mine, theirs, LOW.has(k)) : 0, low: LOW.has(k) };
    }),
    of: field.length,
  };

  // its players, and the squad of today
  const squad = new Set(list(team && team.playerIds));
  const pool = [...players].filter(([id, p]) => squad.has(id) || (inRegion(p.club) && p.games >= MIN_GAMES)).map(([id, p]) => ({
    id, name: nameOf.get(id) || p.name || "?", club: p.club, clubName: (teams.get(p.club) || {}).name || "", own: squad.has(id),
    games: p.games, series: p.series, wins: p.wins, mvps: p.mvps, sums: { goals: p.goals, assists: p.assists, saves: p.saves, shots: p.shots },
    ...roundAll(rates(p)), conceded: r3(per(p.conceded, p.games)),
    // (the ideas of these two are from Billy's Staff Rework: a part in his team's goals, and what he saves for every goal against)
    part: r3(Math.min(1, per(p.goals + p.assists, p.team))), svga: r3(per(p.saves, p.conceded)),
  }));
  const others = pool.filter((p) => !p.own && p.games >= MIN_GAMES);
  const average = others.length ? roundAll(meanOf(others.map(rateOf))) : null;

  const recent = own.slice(0, LAST).map((x) => seriesView(x.f, teamId, state, x.season));
  const before = own.slice(LAST, LAST * 2).map((x) => seriesView(x.f, teamId, state, x.season));
  const lastSum = sumOf(recent);
  const beforeSum = sumOf(before);
  const split = { won: sumOf([]), lost: sumOf([]) };
  {
    const season = own.filter((x) => x.season === base.season).map((x) => seriesView(x.f, teamId, state, x.season));
    split.won = sumOf(season.filter((s) => s.won));
    split.lost = sumOf(season.filter((s) => !s.won));
  }
  const some = (/** @type {any} */ sum, /** @type {number} */ id) => (sum.players.get(id) ? { series: sum.players.get(id).series, games: sum.players.get(id).games, ...roundAll(rates(sum.players.get(id))) } : null);
  const teamSums = pool.filter((p) => p.own).reduce((t, p) => ({ goals: t.goals + p.sums.goals, assists: t.assists + p.sums.assists, saves: t.saves + p.sums.saves, shots: t.shots + p.sums.shots }), { goals: 0, assists: 0, saves: 0, shots: 0 });
  const people = [...squad].map((id) => {
    const p = pool.find((x) => x.id === id);
    const place = (/** @type {string} */ k) => (p && p.games >= MIN_GAMES && others.length ? placeOf(/** @type {any} */ (p)[k], others.map((o) => /** @type {any} */ (o)[k])) : 0);
    return {
      id,
      name: nameOf.get(id) || (p && p.name) || "?",
      line: p || null,
      places: p ? Object.fromEntries(RATES.map((k) => [k, place(k)])) : null,
      of: others.length + 1,
      last: some(lastSum, id),
      before: some(beforeSum, id),
      won: some(split.won, id),
      lost: some(split.lost, id),
    };
  }).sort((a, b) => (b.line ? b.line.points * Math.min(1, b.line.games / MIN_GAMES) : -1) - (a.line ? a.line.points * Math.min(1, a.line.games / MIN_GAMES) : -1));

  return {
    season: base.season,
    now: !!(/** @type {any} */ (base).now),
    teamId,
    region,
    date: state.currentDate,
    matches: recent,
    five: { ...lastSum.club, ...shotsOf(lastSum.club.sf, lastSum.club.gf, lastSum.club.theirSaves), rates: roundAll(clubRates(lastSum.club)) },
    club,
    average,
    people,
    team: teamSums,
    clubs: field.map((c) => ({ id: c.id, name: c.name, own: c.own, games: c.games, series: c.series, won: c.won, gf: r3(c.gf), ga: r3(c.ga) })),
    pool: pool.filter((p) => p.games >= MIN_GAMES),
  };
}
const RATES = ["points", "goals", "assists", "saves", "shots", "acc", "part", "svga"];
const rateOf = (/** @type {any} */ p) => Object.fromEntries(RATES.map((k) => [k, p[k]]));
const r3 = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;
/** @param {any} o */
const roundAll = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r3(Number(v))]));

/** the straight line through some points: { a, b } of y = a + b x, null with too few or all on one x @param {{ x: number, y: number }[]} pts */
function fit(pts) {
  if (pts.length < 5) return null;
  const mx = mean(pts.map((p) => p.x));
  const my = mean(pts.map((p) => p.y));
  const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  if (sxx < 1e-9) return null;
  const b = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
  return { a: my - b * mx, b };
}

module.exports = { LAST, MIN_SERIES, MIN_GAMES, RATES, counts, sideOf, shotsOf, seasonsOf, ownSeries, seriesView, sumOf, tally, analyse, median, mean, fit, rates, clubRates, r2 };
if (typeof ctx === "object" && ctx) /** @type {any} */ (ctx).analysisLib = module.exports;
