// @ts-check
"use strict";

/**
 * Social media of the people in a career together. Everybody's accounts are their own and stay on their own PC (posts,
 * videos, streams, money). Two things travel:
 *
 *   what somebody posts on Y      member -> host -> the others (c:post, s:post), like the messages of talk.js: it waits
 *                                 with its sender until the other side has it (s:posted, w:posted)
 *   the size of their channels    with the member's own numbers (w:me); the host keeps everybody's in the book of the
 *                                 world: book.reach = { [player id]: { youtube, twitch, y } }, y: their followers then,
 *                                 gone: they do not live here any more
 *
 * Whoever is in book.reach has a hub that speaks for them: the game does not write in their name any more. A hub of
 * before this is not in it, and everything stays as it was with it.
 */

const MAX_TEXT = 280;
/** a post waits this many days of the career for somebody who is not here */
const DAYS = 14;
/** so many posts are remembered by both of their numbers: the one here, and the one everybody has */
const IDS = 300;

const book = () => ({ out: /** @type {any[]} */ ([]), post: /** @type {any} */ ({}), ids: /** @type {any} */ ({}) });

const line = (/** @type {any} */ v) => [...String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, " ").replace(/\s+/g, " ").trim()].slice(0, MAX_TEXT).join("");
const count = (/** @type {any} */ v) => Math.max(0, Math.min(1e9, Math.round(Number(v) || 0)));
const isDate = (/** @type {any} */ v) => /^\d{4}-\d\d-\d\d$/.test(String(v));

function hash(/** @type {string} */ s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
/** the number a post has for everybody (the save's own number can come twice: an older save opened again) */
const idOf = (/** @type {number} */ pid, /** @type {any} */ post) => `${pid}-${post.id}-${hash(`${post.date} ${post.text}`)}`;

function know(/** @type {any} */ b, /** @type {string} */ id, /** @type {number} */ local) {
  b.ids[id] = local;
  for (const k of Object.keys(b.ids).slice(0, -IDS)) delete b.ids[k];
}
const idHere = (/** @type {any} */ b, /** @type {any} */ local) => Object.keys(b.ids).find((k) => b.ids[k] === local) || "";

/** does a text speak to this @handle @param {any} text @param {string} handle */
const tags = (text, handle) => !!handle && (String(text).toLowerCase().match(/@[\p{L}\p{N}_]+/gu) || []).includes("@" + handle.toLowerCase());

/** an own post as it travels @param {number} pid @param {any} p @param {string} re the post it answers */
function pack(pid, p, re) {
  const n = p.target && typeof p.target === "object" ? p.target : p;
  const both = p.ylang && p.textDe && p.textEn && p.text === (p.ylang === "de" ? p.textDe : p.textEn);
  return { id: idOf(pid, p), text: line(p.text), date: p.date, n: ["views", "likes", "reposts", "replies"].map((k) => count(n[k])), ...(re ? { re } : {}), ...(both ? { l: p.ylang, o: line(p.ylang === "de" ? p.textEn : p.textDe) } : {}) };
}
/** what came over the line, cleaned; null: nothing to read in it @param {any} x */
function read(x) {
  const text = line(x && x.text);
  if (!text || !x.id) return null;
  const other = x.l === "de" || x.l === "en" ? line(x.o) : "";
  return {
    id: String(x.id).slice(0, 60),
    text,
    date: isDate(x.date) ? String(x.date) : "",
    n: [0, 1, 2, 3].map((i) => count(Array.isArray(x.n) ? x.n[i] : 0)),
    ...(x.re ? { re: String(x.re).slice(0, 60) } : {}),
    ...(other ? { l: x.l, o: other } : {}),
  };
}
/** the languages of a post, as Y keeps them */
const langs = (/** @type {any} */ x) => (x.o ? { ylang: x.l, textDe: x.l === "de" ? x.text : x.o, textEn: x.l === "en" ? x.text : x.o } : {});

/** a post that comes later than it was written stands where it belongs: newest first @param {any[]} posts @param {any} post */
function place(posts, post) {
  const at = posts.indexOf(post);
  if (at < 0) return;
  posts.splice(at, 1);
  const to = posts.findIndex((p) => p && String(p.date) <= String(post.date));
  posts.splice(to < 0 ? posts.length : to, 0, post);
}

const old = (/** @type {any} */ x, /** @type {string} */ today) => !isDate(x.date) || (Date.parse(today) - Date.parse(x.date)) / 864e5 > DAYS;

/** the size of somebody's channels, into the book; false: it is in there already @param {any} b @param {number} pid @param {any} r @param {number} y their followers on Y */
function note(b, pid, r, y) {
  const all = b.reach || (b.reach = {});
  const was = all[pid];
  const now = r && r.youtube != null && r.twitch != null ? { youtube: count(r.youtube), twitch: count(r.twitch) } : {};
  if (was && !was.gone && was.youtube === now.youtube && was.twitch === now.twitch) return false;
  all[pid] = { ...now, ...(now.youtube == null ? {} : { y: count(y) }) };
  return true;
}
/** who does not live here any more is a player like any other again @param {any} b @param {(pid: number) => boolean} lives */
function leave(b, lives) {
  for (const [pid, e] of Object.entries(b.reach || {})) if (!lives(Number(pid))) e.gone = true;
}
/** @param {any} e from the book @param {number} y their followers now: with nobody to tell their channels any more these grow with Y */
function reach(e, y) {
  if (!e || e.youtube == null) return null;
  const k = e.gone && e.y > 0 ? Math.max(0, Number(y) || 0) / e.y : 1;
  return { youtube: Math.round(e.youtube * k), twitch: Math.round(e.twitch * k) };
}

module.exports = { MAX_TEXT, DAYS, book, idOf, know, idHere, tags, pack, read, langs, place, old, note, leave, reach };
