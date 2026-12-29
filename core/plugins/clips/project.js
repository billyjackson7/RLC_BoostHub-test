"use strict";

/**
 * A montage as a project: what the editor works on, what is saved, and what the studio cuts. One format for everything,
 * so that the coming editor inside Rocket League (docs/MONTAGE-EDITOR.md) puts its scenes onto the same timeline.
 *
 *   { v: 1, title, format: "wide" | "tall", size, fps, music, sound, cinema, slow, look, items: [item, ...] }
 *   item { kind: "clip", id, in, out, slow, zoom, text }        a recorded clip; in and out in seconds of the clip
 *   item { kind: "replay", ... }                                a scene out of a replay: kept, shown, not cut yet
 *
 * Pure functions; the window loads this file too (ctx.clipProject).
 */
const FORMATS = ["wide", "tall"];
const LOOKS = ["none", "vivid", "warm", "cold", "film", "mono"];
/** what a look does to the picture: a canvas filter, the same one the preview uses in CSS */
const FILTER = { none: "none", vivid: "saturate(1.35) contrast(1.08)", warm: "sepia(.22) saturate(1.2) contrast(1.04)", cold: "saturate(1.05) hue-rotate(-12deg) brightness(1.03)", film: "contrast(1.18) saturate(.86) brightness(.96)", mono: "grayscale(1) contrast(1.12)" };
/** kinds of items; ready: the studio can cut it */
const KINDS = { clip: { ready: true }, replay: { ready: false } };
const MAX = 30;
const SHORTEST = 0.5;

const num = (x, d) => (Number.isFinite(Number(x)) && x !== null && x !== "" ? Number(x) : d);
const between = (x, a, b) => Math.max(a, Math.min(b, x));
const round = (x) => Math.round(x * 100) / 100;

/** an item as it may be: in and out inside the clip, never shorter than half a second */
function item(x, clip) {
  if (!x || typeof x !== "object") return null;
  const kind = KINDS[x.kind] ? x.kind : "clip";
  if (kind === "replay") return { ...x, kind };
  if (typeof x.id !== "string" || !x.id) return null;
  const dur = clip ? num(clip.dur, 0) : Infinity;
  const from = between(num(x.in, 0), 0, Math.max(0, dur - SHORTEST));
  const to = x.out == null ? (clip ? dur : null) : between(num(x.out, dur), from + SHORTEST, Math.max(from + SHORTEST, dur));
  return { kind, id: x.id, in: round(from), out: to == null ? null : round(to), slow: typeof x.slow === "boolean" ? x.slow : null, zoom: round(between(num(x.zoom, 1), 1, 2)), text: String(x.text || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 60) };
}
/** a project as it may be; find: the clip of an id (items without theirs go) */
function normalise(p, find) {
  const x = p && typeof p === "object" ? p : {};
  const items = [];
  for (const y of Array.isArray(x.items) ? x.items : []) {
    const clip = find && y && (!y.kind || y.kind === "clip") ? find(y.id) : null;
    if (find && y && (!y.kind || y.kind === "clip") && !clip) continue;
    const it = item(y, clip);
    if (it && items.length < MAX) items.push(it);
  }
  return {
    v: 1,
    title: String(x.title || "").slice(0, 60),
    format: FORMATS.includes(x.format) ? x.format : "wide",
    size: num(x.size, 0),
    fps: num(x.fps, 0),
    music: typeof x.music === "string" ? x.music : "",
    sound: x.sound === true,
    cinema: x.cinema !== false,
    slow: x.slow !== false,
    look: LOOKS.includes(x.look) ? x.look : "none",
    items,
  };
}
/** the part of a clip an item takes, as the studio wants it: { dur, peak, parts } */
function take(clip, it) {
  const from = it.in;
  const to = it.out == null ? clip.dur : it.out;
  const parts = [];
  let at = 0;
  for (const p of clip.parts) {
    const len = p.out - p.in;
    const a = Math.max(from, at);
    const b = Math.min(to, at + len);
    if (b - a > 0.05) parts.push({ ...p, in: round(p.in + a - at), out: round(p.in + b - at) });
    at += len;
  }
  return { dur: round(to - from), peak: round(clip.peak - from), parts };
}
/** is the moment itself still in it, so that slow motion makes sense */
const hasPeak = (clip, it) => clip.peak >= it.in && clip.peak <= (it.out == null ? clip.dur : it.out);
/** seconds of an item on the timeline @param {any} M the montage's rules (rules.js MONTAGE) */
function lengthOf(clip, it, slowAll, M) {
  const t = take(clip, it);
  const slow = it.slow == null ? slowAll : it.slow;
  if (!slow || !hasPeak(clip, it)) return t.dur;
  const a = Math.max(0, t.peak - M.slowFrom);
  const b = Math.min(t.dur, t.peak + M.slowTo);
  return t.dur + Math.max(0, b - a) * (1 / M.slow - 1);
}
function move(items, i, by) {
  const to = between(i + by, 0, items.length - 1);
  const out = items.slice();
  out.splice(to, 0, ...out.splice(i, 1));
  return out;
}
/** the clips that are looked at: by kind and mark */
const FILTERS = { all: () => true, goal: (c) => (c.kinds || []).includes("goal"), save: (c) => (c.kinds || []).includes("save"), demo: (c) => (c.kinds || []).includes("demo"), star: (c) => !!c.star };

module.exports = { FORMATS, LOOKS, FILTER, KINDS, MAX, SHORTEST, FILTERS, item, normalise, take, hasPeak, lengthOf, move };
if (typeof ctx === "object" && ctx) ctx.clipProject = module.exports; // for ui.js, in the window
