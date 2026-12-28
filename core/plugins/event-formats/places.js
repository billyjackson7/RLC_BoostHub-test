"use strict";

/**
 * How many places every region has at an international event (pure). The sum is always the event's: what one region
 * gets, another gives up.
 *
 * "By strength": after a season the results of the international events are looked at. A region whose clubs made clearly
 * more of their places than the average gets one more, one whose clubs made clearly less gives one up. One place a
 * season at most, never below the region's lower limit.
 */

/** places for 12 at the World Championship (four more come from the Last Chance Qualifier), and for 14 at the EWC */
const WORLDS = { eu: 3, na: 3, mena: 2, sam: 1, oce: 1, apac: 1, ssa: 1 };
const EWC = { eu: 3, na: 3, mena: 3, sam: 2, oce: 1, apac: 1, ssa: 1 };
/** clearly more or less than the average place earns */
const UP = 1.15;
const DOWN = 0.85;
/** so many places may move in one season */
const MOVES = 2;

const sum = (slots) => Object.values(slots).reduce((a, b) => a + (Number(b) || 0), 0);

/** nobody has more than three of eight places (one more than its share with few regions), and no more than it has clubs */
const mostOf = (total, clubs, regions) => Math.max(1, Math.min(clubs == null ? 99 : clubs, Math.max(Math.ceil(total * 0.375), Math.ceil(total / (regions || 7)) + 1)));
/** half of what the RLCS gives, at least one */
const leastOf = (base) => Math.max(1, Math.ceil((Number(base) || 1) / 2));

/**
 * Spread `total` places like `base` spreads its own, at least one for everybody.
 * @param {Record<string, number>} base @param {string[]} regions @param {number} total @param {(r: string) => number} [clubsOf]
 */
function spread(base, regions, total, clubsOf) {
  const out = {};
  const most = (r) => mostOf(total, clubsOf ? clubsOf(r) : undefined, regions.length);
  const all = regions.reduce((a, r) => a + (base[r] || 1), 0) || 1;
  const share = (r) => ((base[r] || 1) / all) * total;
  for (const r of regions) out[r] = Math.min(most(r), Math.max(1, Math.floor(share(r))));
  for (let guard = 0; guard < 200 && sum(out) !== total; guard++) {
    const up = sum(out) < total;
    const list = regions.filter((r) => (up ? out[r] < most(r) : out[r] > 1)).sort((a, b) => (up ? share(b) - out[b] - (share(a) - out[a]) : share(a) - out[a] - (share(b) - out[b])) || (base[b] || 1) - (base[a] || 1));
    if (!list.length) break;
    out[list[0]] += up ? 1 : -1;
  }
  return out;
}

/**
 * One place more (dir 1) or less (-1) for a region; another region makes up for it, so the sum stays. More: from the
 * region with the most places. Less: to the one that is furthest below what the RLCS gives it, else to the biggest.
 * The new places, or null when nobody can give or take.
 */
function move(slots, region, dir, base, o) {
  const regions = Object.keys(slots);
  const total = sum(slots);
  const most = (r) => mostOf(total, o && o.clubsOf ? o.clubsOf(r) : undefined, regions.length);
  const others = regions.filter((r) => r !== region);
  if (dir > 0) {
    if (slots[region] >= most(region)) return null;
    const [from] = others.filter((r) => slots[r] > 1).sort((a, b) => slots[b] - (base[b] || 1) - (slots[a] - (base[a] || 1)) || slots[b] - slots[a]);
    return from ? { ...slots, [region]: slots[region] + 1, [from]: slots[from] - 1 } : null;
  }
  if (slots[region] <= 1) return null;
  const [to] = others.filter((r) => slots[r] < most(r)).sort((a, b) => slots[a] - (base[a] || 1) - (slots[b] - (base[b] || 1)) || slots[b] - slots[a]);
  return to ? { ...slots, [region]: slots[region] - 1, [to]: slots[to] + 1 } : null;
}

/** places somebody sends in: the regions there are, whole numbers, the right sum; else null */
function valid(slots, regions, total, clubsOf) {
  if (!slots || typeof slots !== "object") return null;
  const out = {};
  for (const r of regions) {
    const n = Number(slots[r]);
    if (!Number.isInteger(n) || n < 1 || n > mostOf(total, clubsOf ? clubsOf(r) : undefined, regions.length)) return null;
    out[r] = n;
  }
  return sum(out) === total ? out : null;
}

/**
 * What the regions' clubs made of their places: { region: { points, places } }
 * events: [{ standings: [{ teamId, placement }] }]; regionOf(teamId); pointsOf(place)
 */
function results(events, regionOf, pointsOf) {
  const out = {};
  for (const e of events)
    for (const r of e.standings || []) {
      const region = regionOf(r.teamId);
      if (!region) continue;
      const x = (out[region] = out[region] || { points: 0, places: 0 });
      x.points += pointsOf(r.placement) || 0;
      x.places++;
    }
  return out;
}

/**
 * The places of the next season by strength.
 * @returns {{ slots: Record<string, number>, moves: { to: string, from: string, more: number, less: number }[] }}
 *   more / less: points per place of the two regions
 */
function byStrength(slots, res, base, clubsOf) {
  const regions = Object.keys(slots);
  const total = sum(slots);
  const per = (r) => (res[r] && res[r].places ? res[r].points / res[r].places : null);
  const all = regions.reduce((a, r) => ({ points: a.points + ((res[r] || {}).points || 0), places: a.places + ((res[r] || {}).places || 0) }), { points: 0, places: 0 });
  const mean = all.places ? all.points / all.places : 0;
  const out = { ...slots };
  const moves = [];
  if (!(mean > 0)) return { slots: out, moves };
  const known = regions.filter((r) => per(r) != null);
  const up = known.filter((r) => per(r) >= mean * UP && slots[r] < mostOf(total, clubsOf ? clubsOf(r) : undefined, regions.length)).sort((a, b) => per(b) - per(a) || slots[a] - slots[b]);
  const down = known.filter((r) => per(r) <= mean * DOWN && slots[r] > leastOf(base[r])).sort((a, b) => per(a) - per(b) || slots[b] - slots[a]);
  for (let i = 0; i < Math.min(MOVES, up.length, down.length); i++) {
    out[up[i]]++;
    out[down[i]]--;
    moves.push({ to: up[i], from: down[i], more: per(up[i]), less: per(down[i]) });
  }
  return { slots: out, moves };
}

module.exports = { WORLDS, EWC, MOVES, sum, mostOf, leastOf, spread, move, valid, results, byStrength };
