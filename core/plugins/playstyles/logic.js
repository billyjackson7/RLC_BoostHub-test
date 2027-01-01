// @ts-check
"use strict";

/**
 * Playstyles chosen by the manager: the rules, without the game (test/playstyles.test.js).
 *
 * The game gives every player a style, by the bot that is his: a main one, maybe extras. What the manager adds is kept on
 * the player (p[FIELD]) and only once there is something:
 *   play   the style he shall play, at: the club that told him so (another club lets him play as before)
 *   knows  what he learnt on top of his own
 *   learn  what the playstyle coach is teaching him: { style, done: 0..1, on: the day it was last counted }
 * On the player, so it travels with a career played together and goes where he goes.
 */

const { SHAPES } = require("../attributes/model");

const FIELD = "rlcStyle";
const KEYS = Object.keys(SHAPES);
const MAX = 3;

const known = (/** @type {any} */ k) => typeof k === "string" && KEYS.includes(k);
const num = (/** @type {any} */ v) => typeof v === "number" && isFinite(v);

/** what is on a player, checked (a save, or the world of somebody else's career), or null @param {any} p */
function read(p) {
  const r = p && p[FIELD];
  if (!r || typeof r !== "object") return null;
  const l = r.learn;
  return {
    play: known(r.play) ? /** @type {string} */ (r.play) : null,
    at: r.at == null ? null : r.at,
    knows: [...new Set((Array.isArray(r.knows) ? r.knows : []).filter(known))].slice(0, MAX),
    learn: l && known(l.style) && num(l.done) ? { style: l.style, done: Math.max(0, Math.min(1, l.done)), on: String(l.on || "") } : null,
  };
}
/** keeps it as small as it can be: nothing at all once nothing is left @param {any} p @param {any} r */
function write(p, r) {
  const out = /** @type {any} */ ({});
  if (r.play) (out.play = r.play), (out.at = r.at);
  if (r.knows && r.knows.length) out.knows = r.knows;
  if (r.learn) out.learn = r.learn;
  if (Object.keys(out).length) p[FIELD] = out;
  else delete p[FIELD];
}

/** the style his club told him to play, or null: as the game has it @param {any} p */
function chosen(p) {
  const r = read(p);
  return r && r.play && r.at === p.teamId ? r.play : null;
}
/** every style he can play: his own (base: the game's { main, plus, extra }), then what he learnt @param {any} p @param {any} base */
function knownBy(p, base) {
  const r = read(p);
  return [...new Set([base && base.main, ...((base && base.extra) || []), ...((r && r.knows) || [])].filter(known))];
}
/** his styles as they are now, in the game's own form (told: his manager chose the main one); the very same object for
 *  whoever nobody touched */
function now(/** @type {any} */ p, /** @type {any} */ base) {
  if (!base || !read(p)) return base;
  const all = knownBy(p, base);
  const pick = chosen(p);
  const told = !!pick && all.includes(pick);
  const main = told ? /** @type {string} */ (pick) : base.main;
  return { main, plus: main === base.main && !!base.plus, extra: all.filter((k) => k !== main), ...(told ? { told } : {}) };
}

// ------------------------------------------------------------------ learning

/** how different two styles are: from about 6 (Trickster, Technical) to 17 (Trickster, Anticipate) */
const far = (/** @type {string} */ a, /** @type {string} */ b) => Math.sqrt(SHAPES[a].reduce((s, v, i) => s + (v - SHAPES[b][i]) ** 2, 0));
const NEAR = 5.5;
const FAR = 17;
/** by the coach's tier */
const COACH = [0, 1, 0.8, 0.65];
const byAge = (/** @type {number} */ age) => (age <= 18 ? 0.75 : age <= 21 ? 0.87 : age <= 25 ? 1 : 1.25);

/** the weeks he needs for a style: 4 to 10 with a coach of tier I at 22 to 25 */
function weeks(/** @type {string} */ main, /** @type {string} */ style, /** @type {number} */ age, /** @type {number} */ tier) {
  if (!known(main) || !known(style)) return 0;
  const way = Math.max(0, Math.min(1, (far(main, style) - NEAR) / (FAR - NEAR)));
  return Math.max(2, Math.round((4 + 6 * way) * (COACH[tier] || COACH[1]) * byAge(num(age) ? age : 23)));
}

/** `days` more with the coach: true once he knows it @param {any} p @param {any} base @param {number} tier @param {number} days @param {string} date */
function study(p, base, tier, days, date) {
  const r = read(p);
  if (!r || !r.learn || !base) return false;
  r.learn.on = date;
  if (tier > 0) r.learn.done = Math.round((r.learn.done + days / (7 * weeks(base.main, r.learn.style, p.age, tier))) * 1e4) / 1e4;
  const done = r.learn.done >= 0.999;
  if (done) {
    r.knows = [...new Set([...r.knows, r.learn.style])];
    r.learn = null;
  }
  write(p, r);
  return done;
}

module.exports = { FIELD, KEYS, MAX, known, read, write, chosen, knownBy, now, far, weeks, study };
