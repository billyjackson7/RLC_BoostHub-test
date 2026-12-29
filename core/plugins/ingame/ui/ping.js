"use strict";

/**
 * A ping for the region a ranked match is played in, as Rocket League shows one (issue 164). It is made up: the opponents
 * are bots on this PC and nothing is measured. So it is off by default, always says that it is for show, and never shows in
 * a match with a real friend, where a number like this could be taken for the real connection.
 */

const REGIONS = ["eu", "na", "sam", "mena", "oce", "apac", "ssa"];
/** about what a player of one region has on the servers of another (ms), in the order of REGIONS; both ways alike */
const FAR = [
  [24, 98, 205, 88, 285, 210, 165],
  [98, 32, 135, 175, 185, 165, 225],
  [205, 135, 30, 265, 290, 295, 310],
  [88, 175, 265, 34, 230, 145, 190],
  [285, 185, 290, 230, 28, 125, 330],
  [210, 165, 295, 145, 125, 36, 285],
  [165, 225, 310, 190, 330, 285, 30],
];

/** the same text gives the same number from 0 to 1 @param {string} s */
function roll(s) {
  let x = 2166136261;
  for (const c of s) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0;
  return ((x ^ (x >>> 13)) >>> 0) / 4294967296;
}

/** @param {any} home where the player is based @param {any} played the region of the match @param {any} seed the match: it keeps its number */
function pingOf(home, played, seed) {
  const a = REGIONS.indexOf(String(home || "").toLowerCase());
  const b = REGIONS.indexOf(String(played || "").toLowerCase());
  if (a < 0 || b < 0) return null;
  const base = FAR[a][b];
  return Math.round(base + (roll(`${seed}|${a}|${b}`) - 0.4) * Math.max(14, base * 0.12));
}

/** where a match is played: where most of its players are from; on a tie the player's own region, if it is one of them @param {any} p the ranked plugin's match */
function regionOf(p) {
  const home = String((p && p.me && p.me.region) || "").toLowerCase();
  const n = new Map();
  for (const e of [p && p.me, ...((p && p.mates) || []), ...((p && p.opps) || [])]) {
    const r = String((e && e.region) || "").toLowerCase();
    if (REGIONS.includes(r)) n.set(r, (n.get(r) || 0) + 1);
  }
  const most = Math.max(0, ...n.values());
  const first = [...n.keys()].filter((r) => n.get(r) === most);
  return first.includes(home) ? home : first[0] || home;
}

/** a real friend plays along: their connection is a real one @param {any} p a match, or the Ranked page's state */
const withFriend = (p) => !!(p && (p.coop || p.coopFriend || ((p.party && p.party.mates) || []).some((/** @type {any} */ x) => x.coop)));

module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;
  const on = () => ctx.settings.get("showPing") === true;
  const line = (/** @type {string} */ region, /** @type {number | null} */ ms) =>
    ms == null ? null : h("span", { class: "ig-ping" }, h("i", { class: ms < 60 ? "good" : ms < 130 ? "mid" : "far", "aria-hidden": "true" }, h("i"), h("i"), h("i")), h("span", null, `${region.toUpperCase()} · ${ms} ms`), h("small", null, t(L("nur Deko", "just for show"))));

  /** the found match (ui/versus.js) @param {any} p @param {any} guest the screen of a friend in somebody's match */
  ig.matchPing = (p, guest) => {
    if (!on() || guest || !p || withFriend(p) || !p.me) return null;
    const region = regionOf(p);
    return line(region, pingOf(p.me.region, region, p.id));
  };
  /** the Ranked page: the home region's, the same all day @param {any} v @param {any} region */
  ig.homePing = (v, region) => {
    if (!on() || !region || withFriend(v)) return null;
    const c = ig.career();
    return line(String(region), pingOf(region, region, (c && c.currentDate) || ""));
  };
};
Object.assign(module.exports, { REGIONS, FAR, pingOf, regionOf, withFriend });
