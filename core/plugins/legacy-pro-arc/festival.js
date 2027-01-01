// @ts-check
"use strict";

/**
 * Who plays an off-season festival: two real players of the career on the other side, and a team-mate the user picks
 * (Critical on Discord: the opponents were always called GrandChamp_A and GrandChamp_B, and nobody could choose a mate).
 */

const num = (/** @type {any} */ x, /** @type {number} */ d) => (Number.isFinite(Number(x)) && x != null ? Number(x) : d);
/** a creator's rank as a rating of the career */
const CREATOR = /** @type {Record<string, number>} */ ({ ssl: 84, gc3: 78, gc2: 74, gc1: 70, champ3: 66, champ2: 64, champ1: 62 });
/** creators are no players of the career: their ids start here, by their number in the roster */
const CREATOR_ID = 2950100;

/** how strong somebody is; on the Road to Pro the middle of what the scouts think, as the real number is a secret */
function ratingOf(/** @type {any} */ p) {
  const badge = p && p.roadBadge;
  if (badge && !badge.unlocked) {
    const m = /(\d+)\D+(\d+)/.exec(String(badge.estLabel || ""));
    return m ? (Number(m[1]) + Number(m[2])) / 2 : 70;
  }
  return num(p && p.rating, 70);
}

/** everybody the user could ask, the festival's usual choice first
 * @param {any} state @param {any} fest @param {{ me: any, squad: any[], creators?: any[], rand: () => number }} o */
function mates(state, fest, o) {
  const out = /** @type {any[]} */ ([]);
  const have = new Set([o.me && o.me.id]);
  const add = (/** @type {any} */ p, /** @type {string} */ kind) => {
    if (!p || have.has(p.id) || p.retired) return;
    have.add(p.id);
    out.push({ id: p.id, name: p.name, kind, rating: Math.round(ratingOf(p)), teamId: num(p.teamId, -1) });
  };
  // a mix is played with a creator, so they stand first there
  const pool = (o.creators || []).filter((c) => c && c.focus === "rl" && CREATOR[c.rank] && c.gameId != null).slice();
  const some = [];
  while (pool.length && some.length < (fest.creator ? 5 : 2)) some.push(pool.splice(Math.floor(o.rand() * pool.length), 1)[0]);
  const stars = () => some.forEach((c) => add({ id: CREATOR_ID + Number(c.gameId), name: c.name, rating: CREATOR[c.rank] }, "creator"));
  if (fest.creator) stars();
  for (const p of (o.squad || []).slice().sort((a, b) => ratingOf(b) - ratingOf(a)).slice(0, 5)) add(p, "club");
  const s = state.social || {};
  const mine = new Set((s.follows || []).map((/** @type {any} */ f) => num(f && typeof f === "object" ? f.id ?? f.playerId : f, -1)));
  const both = (s.followedBy || []).map((/** @type {any} */ f) => num(f && typeof f === "object" ? f.id ?? f.playerId : f, -1)).filter((/** @type {number} */ id) => mine.has(id));
  for (const id of both.slice(0, 5)) add((state.players || []).find((/** @type {any} */ p) => p && p.id === id), "friend");
  if (!fest.creator) stars();
  return out;
}

/** two real players for the other side, about as good as the user; for the showcase the best there are
 * @param {any} state @param {any} fest @param {{ me: any, not: Iterable<number>, rand: () => number }} o */
function opponents(state, fest, o) {
  const not = new Set([...o.not, o.me && o.me.id]);
  const clubs = new Map((state.teams || []).filter((/** @type {any} */ t) => t && !t.national && !t.duelSide && !t.rlcFreeAgent).map((/** @type {any} */ t) => [t.id, t]));
  const all = (state.players || []).filter((/** @type {any} */ p) => p && p.name && !p.retired && !p.isUser && !p.rlcCoop && !not.has(p.id));
  const signed = all.filter((/** @type {any} */ p) => clubs.has(p.teamId) && p.teamId !== (o.me && o.me.teamId));
  const from = signed.length >= 2 ? signed : all;
  if (from.length < 2) return from.slice();
  const level = fest.stars ? 99 : ratingOf(o.me);
  const near = from.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => Math.abs(ratingOf(a) - level) - Math.abs(ratingOf(b) - level) || a.id - b.id).slice(0, fest.stars ? 12 : 24);
  const one = near[Math.floor(o.rand() * near.length)];
  // a mix has two who never play together, everywhere else two of one club come, if there are
  const fit = near.filter((/** @type {any} */ p) => p !== one && (p.teamId === one.teamId) === !fest.creator);
  const rest = fit.length ? fit : near.filter((/** @type {any} */ p) => p !== one);
  return [one, rest[Math.floor(o.rand() * rest.length)]];
}

/** the other side does not change from one look to the next, only once a festival was played
 * @param {any} state @param {any} fest @param {{ me: any, squad: any[], creators?: any[], rand: (what: string) => () => number, last?: string|null }} o */
function people(state, fest, o) {
  const what = `festival:${fest.id}:${state.season || 1}:${o.last || "-"}`;
  const team = mates(state, fest, { ...o, rand: o.rand(what + ":mates") });
  return { mates: team, opponents: opponents(state, fest, { me: o.me, not: team.map((m) => m.id), rand: o.rand(what + ":them") }) };
}

/** a creator as the match needs a player */
const asPlayer = (/** @type {any} */ m) => ({ id: m.id, name: m.name, rating: m.rating, potential: m.rating, age: 24, teamId: -1, career: {}, season: {} });

/** the chance to win a simulated festival: both sides against each other */
function chance(/** @type {number[]} */ mine, /** @type {number[]} */ theirs) {
  const avg = (/** @type {number[]} */ l) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
  return Math.max(0.2, Math.min(0.85, 0.52 + (avg(mine) - avg(theirs)) * 0.03));
}

module.exports = { CREATOR_ID, ratingOf, mates, opponents, people, asPlayer, chance };
