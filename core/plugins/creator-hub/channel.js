// @ts-check
"use strict";

/**
 * Creator hub: how big the Twitch channel is, and what that brings, as on Twitch itself.
 *
 *  new        a handful of people. No subs, bits, channel points, polls or predictions, and nobody who moderates
 *  affiliate  50 followers, 3 streams, 3 viewers on average: all of that opens
 *  partner    12 streams with 75 viewers on average: the badge, more emotes, more mods
 *
 * A level once reached stays. A channel from before this (or a known pro's) starts where its numbers put it.
 */

const num = (/** @type {any} */ x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

const LEVELS = ["new", "affiliate", "partner"];
const NEED = { affiliate: { followers: 50, streams: 3, avg: 3 }, partner: { streams: 12, avg: 75 } };

/** the average of the last streams, the running one with them. @param {any} tw */
function average(tw) {
  const list = (Array.isArray(tw.streams) ? tw.streams : []).slice(0, 10).map((/** @type {any} */ s) => num(s && s.avg));
  if (tw.live) list.push(num(tw.live.sumViewers) / Math.max(1, num(tw.live.samples)));
  return list.length ? list.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0) / list.length : 0;
}

/** where a channel without a level starts. @param {any} tw */
function first(tw) {
  const f = num(tw.followers);
  if (f >= 20000) return "partner";
  return f >= 1000 || num(tw.subs) > 0 || (num(tw.count) >= 3 && f >= 50) ? "affiliate" : "new";
}
const levelOf = (/** @type {any} */ tw) => (LEVELS.includes(tw.status) ? tw.status : first(tw));

/** what is still missing for the next level, or null at the top. @param {any} tw */
function next(tw) {
  const now = levelOf(tw);
  const to = now === "new" ? "affiliate" : now === "affiliate" ? "partner" : null;
  if (!to) return null;
  const need = /** @type {any} */ (NEED)[to];
  const have = { followers: num(tw.followers), streams: num(tw.count) + (tw.live ? 1 : 0), avg: Math.round(average(tw) * 10) / 10 };
  const steps = Object.keys(need).map((id) => ({ id, have: /** @type {any} */ (have)[id], need: need[id] }));
  return { to, steps, done: steps.every((s) => s.have >= s.need) };
}

/** the channel moves up when it is time. Returns the new level or "". @param {any} tw changed in place */
function rise(tw) {
  if (!LEVELS.includes(tw.status)) tw.status = first(tw);
  const n = next(tw);
  if (!n || !n.done) return "";
  tw.status = n.to;
  return n.to;
}

/** how many people moderate a channel of this size */
const modsFor = (/** @type {number} */ followers) => [50, 1000, 10000, 100000, 500000].filter((x) => num(followers) >= x).length;
/** how many people come back every time */
const regularsFor = (/** @type {number} */ followers) => (num(followers) < 15 ? 1 : num(followers) < 50 ? 2 : num(followers) < 200 ? 3 : 12);

/**
 * The regulars as this channel has them: fewer on a small one, as many mods as it needs, nobody with a sub badge where
 * there are no subs, and who bought a VIP badge with channel points wears it.
 * @param {{ name: string, role: string, badges: string[] }[]} list streams.js regulars()
 * @param {{ followers: number, level: string, folk?: Record<string, any> }} o
 */
function staff(list, o) {
  const mods = modsFor(o.followers);
  const out = list.slice(0, regularsFor(o.followers)).map((c) => ({ ...c, badges: c.badges.slice() }));
  // the first one is the channel's oldest friend: the first mod, a fan as long as there is none
  if (out[0] && !mods) out[0] = { ...out[0], role: "hype", badges: ["sub"] };
  let n = out.filter((c) => c.role === "mod").length;
  for (let i = 2; i < out.length && n < mods; i++) {
    if (out[i].role !== "hype" && out[i].role !== "backseat") continue;
    out[i] = { ...out[i], role: "mod", badges: ["mod", "sub"] };
    n++;
  }
  for (const c of out) {
    const p = o.folk && o.folk[c.name];
    if (p && p.v && c.role !== "mod" && !c.badges.includes("vip")) c.badges.unshift("vip");
    if (o.level === "new") c.badges = c.badges.filter((b) => b !== "sub" && b !== "vip");
  }
  return out;
}

/** the next round number of followers, the bar under the stream. @param {number} followers */
function goalOf(followers) {
  const f = num(followers);
  const steps = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000, 250000, 500000, 1000000, 2500000, 5000000, 10000000];
  const i = steps.findIndex((x) => x > f);
  return i < 0 ? null : { have: f, need: steps[i], from: i ? steps[i - 1] : 0 };
}

module.exports = { LEVELS, NEED, average, levelOf, next, rise, modsFor, regularsFor, staff, goalOf };
