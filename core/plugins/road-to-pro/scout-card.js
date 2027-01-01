"use strict";

/**
 * The club behind an invitation, a trial or a contract offer, as the page shows it: what it thinks of you, how good its
 * three starters are, who they are, and where it stands by RLCS points and by that average. Only numbers of the save.
 *
 * Starters are the three the club puts on the pitch (the game's own line-up). Substitutes, reserves and coaches count
 * nowhere in here, unlike in power.js, where a club is as good as its best three.
 */

const Power = require("./power");

const STARTERS = 3;
const num = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null);

/**
 * The three players a club starts with.
 * @param {any} state the career
 * @param {any} club
 * @param {{ auto?: (state: any, club: any) => number[], rating?: (p: any) => number }} [o] auto: the game's line-up for a club
 */
function starters(state, club, o = {}) {
  if (!club) return [];
  const rating = o.rating || ((p) => Number(p.rating) || 0);
  const byId = new Map((state.players || []).filter(Boolean).map((p) => [p.id, p]));
  const mine = new Set(club.playerIds || []);
  const real = (id) => {
    const p = byId.get(id);
    return p && !p.retired && mine.has(id) && id !== state.userPlayerId ? p : null;
  };
  const pick = (ids) => [...new Set(Array.isArray(ids) ? ids : [])].map(real).filter(Boolean).slice(0, STARTERS);
  let list = pick(o.auto ? o.auto(state, club) : null);
  if (list.length < STARTERS) list = [...list, ...pick(club.lineup).filter((p) => !list.includes(p))].slice(0, STARTERS);
  // nobody named a full line-up: the best of the club fill it
  if (list.length < STARTERS) list = [...list, ...pick([...mine].sort((a, b) => rating(byId.get(b) || {}) - rating(byId.get(a) || {}))).filter((p) => !list.includes(p))].slice(0, STARTERS);
  return list;
}

/** the average of ratings, or null when there is none to take it from: never NaN */
function average(ratings) {
  const list = (ratings || []).map(num).filter((x) => x != null);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
}

/**
 * Every club's place by the average of its starters, among all teams of the scene: Map club id -> [region, world].
 * @param {any} r the scene @param {any[]} members everybody in it @param {any} state
 * @param {{ auto?: any, rating?: any }} o
 */
function places(r, members, state, o) {
  const teams = Power.collect(r, members), ids = new Map();
  for (const club of state.teams || []) {
    if (!club || club.rlcFreeAgent || club.national || club.duelSide || !club.playerIds?.length) continue;
    const key = Power.keyOf(club.region, club.name), avg = average(starters(state, club, o).map(o.rating));
    if (avg == null) continue;
    teams.set(key, { name: club.name, region: String(club.region || r.region).toUpperCase(), ovr: avg });
    ids.set(key, club.id);
  }
  const out = new Map(), seen = {};
  [...teams.entries()]
    .sort((a, b) => b[1].ovr - a[1].ovr || (a[0] < b[0] ? -1 : 1))
    .forEach(([key, t], i) => {
      seen[t.region] = (seen[t.region] || 0) + 1;
      if (ids.has(key)) out.set(ids.get(key), [seen[t.region], i + 1]);
    });
  return out;
}

/** a recorded season (RLCS History) has no tables of the scene: the career's own points of the season decide */
function careerPoints(state, club) {
  const total = (id) => Object.values(state.splitRanking || {}).reduce((n, split) => n + (Number(split?.[id]) || 0), 0);
  const mine = total(club.id);
  if (!mine) return null;
  const ahead = (state.teams || []).filter((t) => t && t.id !== club.id && !t.national && !t.duelSide && total(t.id) > mine);
  return [1 + ahead.filter((t) => t.region === club.region).length, 1 + ahead.length];
}

/**
 * What the page shows about a deal's club.
 * @param {any} deal the invitation, trial or offer of the save
 * @param {{ state: any, r: any, members: any[], ranks: any, auto?: any, rating: (p: any) => number, places?: Map<number, number[]> | null }} x ranks: power.js ranks()
 */
function card(deal, x) {
  const club = (x.state.teams || []).find((t) => t && t.id === deal.clubId) || null;
  const list = starters(x.state, club, x), avg = average(list.map(x.rating));
  const table = club && x.r ? x.ranks?.of?.[Power.keyOf(club.region, club.name)] : null;
  const ovr = num(deal.evalOvr) ?? num(deal.level);
  return {
    clubId: deal.clubId, club: deal.club, region: String(club?.region || x.r?.region || "").toUpperCase(),
    ovr: ovr == null ? null : Math.round(ovr),
    avg: avg == null ? null : Math.round(avg),
    starters: list.map((p) => ({ id: p.id, name: p.name, ovr: Math.round(x.rating(p)) || null })),
    // both as [place in the region, place in the world]; null: no points yet
    rlcs: table && table[2] && table[3] ? [table[3], table[2]] : club && x.r?.rlcs?.past ? careerPoints(x.state, club) : null,
    power: (club && x.places?.get(club.id)) || null,
  };
}

module.exports = { STARTERS, starters, average, places, card };
