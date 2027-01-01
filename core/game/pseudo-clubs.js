// @ts-check
"use strict";

/**
 * Something that is no club: no team at all, the free agent's own side on the Road to Pro (`rlcFreeAgent`, in the save
 * it is called "Free Agent"), or a team that is only named after having none. The game takes every team for a club with
 * an account of its own: when a free agent signed, "Free Agent @freeagent" confirmed with a checkmark that he had left
 * the club. Such a team never posts, nobody comes from it or goes to it in the posts about a transfer, and what it
 * posted in older saves goes away when the career is opened.
 */

const NAMES = new Set(["freeagent", "freeagents", "fa", "orgless", "noclub", "noteam", "retired", "unattached", "vereinslos", "ohneverein"]);
const plain = (/** @type {any} */ name) => String(name == null ? "" : name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** @param {any} team a team of the save, the name of one, or nothing @returns {boolean} true: this is no club */
function isPseudoClub(team) {
  if (team == null || team === "") return true;
  if (typeof team !== "object") return NAMES.has(plain(team));
  if (team.rlcFreeAgent === true) return true;
  // (the national teams and the sides of a 1v1 or 2v2 may have a number below zero too)
  if (team.id != null && Number(team.id) < 0 && !team.national && !team.duelSide) return true;
  return NAMES.has(plain(team.name));
}

/** a post by the account of something that is no club */
const isPseudoPost = (/** @type {any} */ p) => !!p && p.kind === "club" && (NAMES.has(plain(p.name)) || NAMES.has(plain(p.handle)));

/** takes such posts, and what was answered to them, out of the feed and its archive @param {any} state @returns {number} how many */
function cleanFeed(state) {
  const so = state && state.social;
  if (!so || typeof so !== "object") return 0;
  const lists = ["posts", "archive"].filter((k) => Array.isArray(so[k]));
  const gone = new Set();
  for (const k of lists) for (const p of so[k]) if (isPseudoPost(p)) gone.add(p.id);
  if (!gone.size) return 0;
  const away = (/** @type {any} */ p) => !!p && (isPseudoPost(p) || (p.replyTo != null && gone.has(p.replyTo) && !p.mine));
  let n = 0;
  for (const k of lists) {
    const kept = so[k].filter((/** @type {any} */ p) => !away(p));
    n += so[k].length - kept.length;
    so[k] = kept;
    // the user's own answer stays, as a post of its own
    for (const p of kept) if (p && p.replyTo != null && gone.has(p.replyTo)) delete p.replyTo;
  }
  return n;
}

/** @param {any} k the kernel @param {any} log */
function guardPseudoClubs(k, log) {
  // outermost: the plugins that listen to a transfer hear the same as the game
  const first = { priority: 1e6 };
  const real = (/** @type {any} */ team) => (isPseudoClub(team) ? null : team);
  k.events.on("game:career-loaded", (/** @type {any} */ ev) => {
    try {
      const n = cleanFeed(ev && ev.state);
      if (n) log.info(`${n} post(s) of a club that is none taken out of the feed`);
    } catch (e) {
      log.warn("posts of a club that is none:", e);
    }
  });
  const transfer = k.ensureHook("league:socialTransfer"), post = k.ensureHook("league:clubPost");
  if (transfer) k.hooks.around("league:socialTransfer", "core", (/** @type {Function} */ next, /** @type {any} */ state, /** @type {any} */ rand, /** @type {any} */ player, /** @type {any} */ from, /** @type {any} */ to, /** @type {any[]} */ ...rest) => next(state, rand, player, real(from), real(to), ...rest), first);
  if (post) k.hooks.around("league:clubPost", "core", (/** @type {Function} */ next, /** @type {any} */ state, /** @type {any} */ rand, /** @type {any} */ team, /** @type {any[]} */ ...rest) => (isPseudoClub(team) ? null : next(state, rand, team, ...rest)), first);
  return transfer && post;
}

module.exports = { isPseudoClub, isPseudoPost, cleanFeed, guardPseudoClubs };
