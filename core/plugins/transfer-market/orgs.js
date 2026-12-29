// @ts-check
"use strict";

/**
 * New organisations (issue 148): every summer, after the World Championship, a few clubs change hands.
 *
 *   taken over  an up-and-coming team of a small club is bought by an organisation that comes in: the three go on
 *               together under the new name, with its money and its aims
 *   closed      a club at the end of its region gives up; an organisation of the list comes in and builds a new team
 *               from the region's free players
 *
 * The old club closes and the new one is made the way the editor does it (editor/clubs.js, tried over whole seasons):
 * old matches and titles keep the old name, and a region always has as many clubs as before.
 *
 * The list is orgs.json: names of the packs BoostHub ships and made-up ones, by size: 3 looks for the best and pays for
 * them, 2 wants to play along at the top, 1 begins small. No logos of anybody: World plus draws a crest.
 *
 * data: { orgs: { teamId: { t: size, s: season it came } } }
 */

const C = require("../editor/clubs");
const { num, wouldGo, luck } = require("./market");
const { fold } = require("../editor/logic");
const { crestSpec } = require("../world-plus/lib/crest");
const LIST = require("./orgs.json").orgs;

/** a region's clubs that change hands in a summer, at most this share of it */
const SHARE = 0.04;
const MAX = 8;
/** the strength an organisation's money is made for, by its size, and how much of it */
const MONEY = [null, { level: 68, times: 1 }, { level: 77, times: 1.1 }, { level: 84, times: 1.4 }];
const YOUNG_CLUB = 3; // seasons an organisation stays at least

/** the organisations that are not in this career; without: names that are not to come in either */
function free(/** @type {any} */ state, /** @type {Iterable<string>} */ without = []) {
  const taken = new Set([...without].map(fold));
  for (const t of state.teams || []) if (t) taken.add(fold(t.name));
  for (const t of state.teams || []) if (t && t.origName) taken.add(fold(t.origName));
  return LIST.filter((/** @type {any} */ o) => !taken.has(fold(o.name)));
}

/** the first of the list for this region and size; every career in its own order */
function pickOrg(/** @type {any} */ state, /** @type {string} */ region, /** @type {number[]} */ sizes, /** @type {Iterable<string>} */ without = []) {
  const order = (/** @type {any} */ o) => luck(`org:${o.name}:${state.startDate}:${state.userTeamId}`);
  const all = free(state, without).filter((/** @type {any} */ o) => o.region === region);
  for (const size of sizes) {
    const l = all.filter((/** @type {any} */ o) => o.size === size).sort((/** @type {any} */ a, /** @type {any} */ b) => order(a) - order(b));
    if (l.length) return l[0];
  }
  return null;
}

/** how big a club of the career is by the list, 0 when it is not on it (some of its names play in the world already) */
const SIZES = new Map(LIST.map((/** @type {any} */ o) => [fold(o.name), o.size]));
const sizeOf = (/** @type {any} */ t) => SIZES.get(fold(t.origName || t.name)) || SIZES.get(fold(t.name)) || 0;
/** what an organisation brings along */
const money = (/** @type {any} */ state, /** @type {any} */ g, /** @type {any} */ org) => Math.round(num(g.budget(state, /** @type {any} */ (MONEY)[org.size].level)) * /** @type {any} */ (MONEY)[org.size].times);
/** nobody buys or replaces a club as big as itself, and a buyer has more than the club it buys */
const bigger = (/** @type {any} */ state, /** @type {any} */ g, /** @type {any} */ org, /** @type {any} */ t) => org.size > sizeOf(t) && money(state, g, org) > num(t.budget);

/** a roster by name: every one of them has to be the player the editor finds under that name */
function named(/** @type {any} */ state, /** @type {any[]} */ squad) {
  const best = new Map();
  for (const p of state.players || []) {
    if (!p || p.retired) continue;
    const k = fold(p.name);
    if (!best.has(k) || num(p.rating) > num(best.get(k).rating)) best.set(k, p);
  }
  return squad.every((p) => best.get(fold(p.name)) === p);
}

/** may this club change hands now */
function may(/** @type {any} */ state, /** @type {any} */ data, /** @type {any} */ g, /** @type {any} */ t) {
  if (t.id === state.userTeamId || !g.manages(state, t) || t.rlcMade === state.currentDate) return false;
  if (g.mine(t)) return false; // somebody's own club
  const org = data.orgs && data.orgs[t.id];
  if (org && state.season - org.s < YOUNG_CLUB) return false;
  return C.canClose(state, {}, t).ok && C.busyWith(state, t.id, g.parts) == null;
}

/** the organisation comes in with these players; returns the club or null */
function enter(/** @type {any} */ state, /** @type {any} */ data, /** @type {any} */ g, /** @type {any} */ old, /** @type {any} */ org, /** @type {any[]} */ squad, /** @type {boolean} */ whole) {
  // the season that is just over is the old club's, also in the archive: its points stay until the new season begins, and
  // go to the new organisation then (newSeason). In a summer that begins with the new season they are last season's already
  const over = [state.ranking, ...Object.values(state.splitRanking || {})].filter((r) => r && typeof r === "object" && r[old.id] != null).map((r) => [r, r[old.id]]);
  const last = (state.lastRanking || {})[old.id];
  // (marked closed for the moment: the players go straight over, nobody signs replacements for a club that ends)
  old.rlcClosed = true;
  const r = C.createClub(state, { name: org.name, tag: org.tag || "", region: org.region, colors: org.colors || crestSpec(org.name).colors, roster: squad.map((p) => ({ handle: p.name })) }, g.parts);
  delete old.rlcClosed;
  if (!r.ok) return null;
  const t = r.team;
  C.closeClub(state, {}, old.id, g.parts);
  for (const [r, n] of over) r[old.id] = n;
  if (over.length) (data.ended = data.ended || []).push([old.id, whole ? t.id : null]);
  else if (whole && last != null) state.lastRanking[t.id] = last;
  if (whole) old.rlcClosed.by = t.id; // whose team it is now
  t.budget = money(state, g, org);
  const fans = state.teams.filter((/** @type {any} */ x) => C.isOpen(x) && x.region === org.region && x !== t).map((/** @type {any} */ x) => num(x.followers)).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
  t.followers = Math.max(whole ? num(old.followers) : 0, Math.round(num(fans[Math.floor(fans.length * [0, 0.3, 0.6, 0.9][org.size])]) || 1000));
  t.rlcOrg = org.size;
  data.orgs = data.orgs || {};
  delete data.orgs[old.id];
  if (data.built) delete data.built[old.id];
  if (data.book) (data.book[t.id] = [t.budget, 0]), delete data.book[old.id];
  data.orgs[t.id] = { t: org.size, s: state.season };
  return t;
}

/**
 * The summer's changes. how: the clubs' season (market.js moods). Returns [{ kind: "bought" | "closed", team, from, size }]
 */
function summer(/** @type {import("./market").World} */ w, /** @type {any} */ data, /** @type {any} */ g, /** @type {Map<number, string>} */ how, /** @type {() => number} */ rand) {
  const s = w.state;
  if (!g.parts.make || !g.parts.manager) return [];
  g = { ...g, mine: g.own(s) };
  const out = [];
  const regions = [...new Set(w.clubs.map((t) => t.region))].sort(() => rand() - 0.5);
  let left = Math.min(MAX, Math.max(1, Math.round(w.clubs.length * SHARE * 0.75)));
  for (const region of regions) {
    const clubs = w.clubs.filter((t) => t.region === region).sort((a, b) => w.info(b).strength - w.info(a).strength);
    let n = Math.max(rand() < 0.5 ? 1 : 0, Math.round(clubs.length * SHARE * (0.5 + rand())));
    n = Math.min(n, left);
    let bought = 0;
    while (n-- > 0 && left > 0) {
      const at = (/** @type {number} */ q) => Math.floor(clubs.length * q);
      let done = null;
      if (bought === 0 && rand() < 0.6) {
        // up and coming: above the middle, not one of the best, a good season, no big club
        const l = clubs.slice(at(0.08), at(0.5)).filter((t) => how.get(t.id) !== "bad" && !g.big(t) && !(data.orgs && data.orgs[t.id]) && w.info(t).squad.length >= 3 && may(s, data, g, t));
        l.sort((a, b) => Number(how.get(b.id) === "good") - Number(how.get(a.id) === "good"));
        const big = rand() < 0.7;
        const [t, org] = l.map((x) => [x, pickOrg(s, region, w.info(x).strength >= 80 && big ? [3, 2] : [2, 1], g.without)]).find(([x, o]) => o && bigger(s, g, o, x)) || [null, null];
        const squad = t ? w.info(t).squad.slice(0, 5) : [];
        if (t && org && named(s, squad)) {
          const from = t.name;
          const team = enter(s, data, g, t, org, squad, true);
          if (team) done = { kind: "bought", team, from, size: org.size, old: t };
        }
        bought++;
      }
      if (!done) {
        const l = clubs.slice(at(0.6)).filter((t) => how.get(t.id) !== "good" && !g.big(t) && sizeOf(t) < 2 && may(s, data, g, t));
        const t = l.length ? l[Math.floor(rand() * l.length)] : null;
        const org = t && pickOrg(s, region, sizeOf(t) ? [2] : rand() < 0.75 ? [1, 2] : [2, 1], g.without);
        if (t && org) {
          // its new team: the best free players who fit its size, the closed club's own among them
          const level = w.mid(region) + (org.size === 1 ? 1 : 5);
          const pool = [...w.players.values()].filter((p) => (p.teamId === -1 || p.teamId === t.id) && !p.retired && !p.isUser && p.rlcCoop == null && !p.legend && num(p.age) < 26 && num(p.rating) <= level && (p.teamId === t.id || wouldGo(w, g, p, t) === "home"));
          pool.sort((a, b) => num(b.rating) - num(a.rating) || a.id - b.id);
          const squad = pool.slice(0, 3);
          if (squad.length === 3 && num(squad[2].rating) >= w.info(t).weakest - 3 && named(s, squad)) {
            const from = t.name;
            const team = enter(s, data, g, t, org, squad, false);
            if (team) done = { kind: "closed", team, from, size: org.size, old: t };
          }
        }
      }
      if (!done) continue;
      left--;
      out.push(done);
      clubs.splice(clubs.indexOf(done.old), 1);
      w.clubs = w.clubs.filter((t) => t !== done.old).concat(done.team);
      w.byId.delete(done.old.id);
      w.byId.set(done.team.id, done.team);
      w.infos.clear();
      w.mids = null;
      how.set(done.team.id, "good"); // it has just begun: no reason to change everything at once
    }
  }
  return out;
}

/** the new season's events are about to be made: the points that seed them go from the clubs that ended to who bought them */
function newSeason(/** @type {any} */ state, /** @type {any} */ data) {
  for (const [from, to] of data.ended || []) {
    if (state.ranking && state.ranking[from] != null && to != null) state.ranking[to] = state.ranking[from];
    for (const r of [state.ranking, ...Object.values(state.splitRanking || {})]) if (r && typeof r === "object") delete r[from];
  }
  delete data.ended;
}

module.exports = { summer, newSeason, free, pickOrg, sizeOf, money, LIST };
