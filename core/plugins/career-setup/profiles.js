// @ts-check
"use strict";

/**
 * Who somebody is in their careers, to be picked again for the next one: name, pronouns, nation, age and rating of a
 * career, and its garage (poggerinho, issue 219). Players and managers have their own.
 *
 *   { id, kind: "player" | "manager", name, pronoun, nation, age, rating, at, looks: the garage's data or null }
 *
 * One per kind and name: a new career under the same name writes over it. They lie in the plugin's own data on this PC,
 * a career only knows which one it belongs to. No game here (test/career-profiles.test.js).
 */

const MAX = 12;
const KINDS = ["player", "manager"];
const text = (/** @type {any} */ v, /** @type {number} */ n) => String(v == null ? "" : v).replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, n);
const number = (/** @type {any} */ v, /** @type {number} */ a, /** @type {number} */ b) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Math.max(a, Math.min(b, Math.round(Number(v)))));
const idOf = (/** @type {string} */ kind, /** @type {string} */ name) => `${kind}:${name.toLowerCase()}`;

/** what may be kept, or null: without a name it is nobody @param {any} p */
function clean(p) {
  const kind = p && p.kind;
  const name = text(p && p.name, 24);
  if (!KINDS.includes(kind) || !name) return null;
  return { id: idOf(kind, name), kind, name, pronoun: text(p.pronoun, 12), nation: text(p.nation, 40), age: number(p.age, 13, 99), rating: number(p.rating, 1, 99), at: Number(p.at) || 0, looks: p.looks && Array.isArray(p.looks.presets) ? p.looks : null };
}
/** @param {any} list */
const read = (list) => (Array.isArray(list) ? list : []).map(clean).filter(Boolean);

/** keeps one, the newest first; what is not said stays as it was @param {any} list @param {any} p @param {number} now @returns {any[]} */
function put(list, p, now) {
  const all = /** @type {any[]} */ (read(list));
  const next = clean(p);
  if (!next) return all;
  const had = all.find((x) => x.id === next.id);
  if (had) for (const k of ["pronoun", "nation", "age", "rating", "looks"]) if (next[k] == null || next[k] === "") next[k] = had[k];
  next.at = now;
  return [next, ...all.filter((x) => x !== had)].slice(0, MAX);
}
/** a garage nobody ever did anything in is nothing to keep @param {any} looks */
const worth = (looks) => !!looks && Array.isArray(looks.presets) && looks.presets.some((/** @type {any} */ p) => p && (Object.keys(p.items || {}).length || p.orange || p.wrap || p.colors));

module.exports = { MAX, clean, read, put, worth, idOf };
