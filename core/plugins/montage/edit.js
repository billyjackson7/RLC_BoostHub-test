// @ts-check
"use strict";

/**
 * An edit out of a few words: what somebody (a script, an AI agent) wants becomes a project the editor can open. Pure.
 *
 *   build({ name, music, beats, tall, shots: [ { replay, from, to, key: [..], player, word, style, into, ... } ] })
 *
 * A shot is cut at its key touches: the way there as the arena is (or in `before`), from the first key touch on another
 * world, the last touch in slow motion. With beats every cut falls on one: the speed gives way.
 */
const LOOKS = {
  real: { light: 0.95, sat: 1.15, contrast: 1.12, vignette: 0.4, rim: 0.25 },
  dark: { light: 0.3, sat: 0, contrast: 1.25, carSat: 0.6, rim: 0.7, ballRim: 0.5, vignette: 0.6 },
  red: { light: 0.4, sat: 0.1, contrast: 1.4, tint: 0.85, tintColor: [1, 0.05, 0.04], rim: 1.3, rimColor: [1, 0.1, 0.08], ballRim: 0.8, vignette: 0.7, carSat: 0.5 },
  hole: { world: 2, ahead: true, c2: [0.9, 0.97, 1], c3: [0.45, 0.7, 0.85], dive0: 0.12, dive1: 0.45, carSat: 0.4, rim: 0.6, ballRim: 0.4, vignette: 0.45 },
  dive: { world: 2, ahead: true, c2: [1, 0.78, 0.45], c3: [1, 0.3, 0.08], dive0: 0.35, dive1: 1, shake: 0.25, chroma: 0.4, rim: 0.8, rimColor: [1, 0.6, 0.3], ballRim: 0.4 },
  worm: { world: 5, ahead: true, c1: [0.02, 0, 0.08], c2: [0.3, 0.8, 1], c3: [0.8, 0.2, 1], speed: 1.6, rim: 0.8, rimColor: [0.5, 0.8, 1], ballRim: 0.5, chroma: 0.3 },
  white: { world: 1, c1: [1, 1, 1], c2: [0.86, 0.88, 0.92], carSat: 0, carLight: 0.75, ballSkin: 1, b1: [0.35, 0.35, 0.37], vignette: 0, keep: 0 },
  room: { world: 3, c1: [0.01, 0.01, 0.04], c2: [0.1, 0.9, 1], c3: [0.9, 0.15, 1], rim: 0.8, rimColor: [0.3, 0.9, 1], ballRim: 0.5 },
  space: { world: 4, c1: [0.01, 0.01, 0.03], c2: [0.35, 0.2, 0.9], c3: [1, 0.35, 0.55], rim: 0.7, rimColor: [0.7, 0.6, 1], ballRim: 0.5 },
  sunset: { world: 6, ahead: true, c1: [0.05, 0.01, 0.15], c2: [1, 0.35, 0.6], c3: [1, 0.85, 0.3], dive0: 0.3, dive1: 0.5, rim: 0.7, rimColor: [1, 0.5, 0.8], ballRim: 0.4 },
  inferno: { world: 7, c1: [0.03, 0, 0], c2: [0.62, 0.1, 0.01], c3: [0.95, 0.4, 0.06], rim: 1, rimColor: [1, 0.4, 0.1], ballRim: 0.7 },
  aurora: { world: 8, c1: [0.01, 0.02, 0.06], c2: [0.15, 1, 0.6], c3: [0.4, 0.3, 1], rim: 0.7, rimColor: [0.5, 1, 0.9], ballRim: 0.4 },
  rain: { world: 9, c1: [0, 0.02, 0.01], c2: [0.1, 1, 0.4], c3: [0.8, 1, 0.9], rim: 0.9, rimColor: [0.2, 1, 0.5], ballRim: 0.5 },
  lines: { world: 10, c1: [0.01, 0.01, 0.03], c2: [0.15, 0.9, 1], c3: [1, 0.2, 0.8], rim: 0.6, ballRim: 0.4 },
};
const TRANS = { cut: 0, flash: 1, fade: 2, portal: 3, swirl: 4, slide: 5, glitch: 6 };
const between = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));
const round = (/** @type {number} */ x) => Math.round(x * 1000) / 1000;

/** the parts of one shot: [from, to, wanted speed, look, transition, word] */
function parts(/** @type {any} */ s) {
  const key = (s.key || []).map(Number).filter((/** @type {number} */ k) => k > s.from + 0.25 && k < s.to - 0.15).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
  const last = key.length ? key[key.length - 1] : s.to - 0.9;
  const first = key.length > 1 && last - key[0] > 0.35 ? key[0] : null;
  const out = [];
  const before = s.before || "real";
  const style = s.style || "red";
  const slow = between(Number(s.slow) || 0.4, 0.1, 1);
  if (first !== null) out.push([s.from, first, 1.05, before, s.enter || "flash", ""], [first, last, 0.75, style, s.change || "portal", s.word || ""]);
  else out.push([s.from, last - 0.12, 1.05, before, s.enter || "flash", ""]);
  const a = first !== null ? last : last - 0.12;
  out.push([a, s.to, slow, s.into || style, s.into ? s.last || "flash" : first !== null ? "cut" : s.change || "portal", s.end || (first === null ? s.word || "" : "")]);
  return out.filter((p) => p[1] - p[0] > 0.12);
}

/** @param {any} spec */
function build(spec) {
  const beats = (spec.beats || []).map(Number).filter((/** @type {number} */ b) => Number.isFinite(b)).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b);
  const from = Number(spec.musicFrom) || 0;
  const scenes = [];
  let at = 0;
  for (const s of spec.shots || []) {
    for (const [a, b, speed, look, trans, word] of parts(s)) {
      let len = (b - a) / speed;
      if (beats.length) {
        // the cut goes to the beat nearest to where it would fall, as long as the speed stays believable
        let best = null;
        for (const x of beats) {
          const l = x - from - at;
          if (l < 0.25) continue;
          const v = (b - a) / l;
          if (v < speed * 0.6 || v > speed * 1.7) continue;
          if (best === null || Math.abs(l - len) < Math.abs(best - len)) best = l;
        }
        if (best !== null) len = best;
      }
      const v = round((b - a) / len);
      const l = { ...(typeof look === "object" ? look : /** @type {any} */ (LOOKS)[look] || LOOKS.real) };
      if (spec.beat !== false) l.beat = 0.6;
      const cam = { mode: 1, dist: 290, height: 105, angle: -3, fov: 105, stiff: 0.45, ...(s.cam || {}) };
      const layers = word ? [{ text: String(word), font: s.font || "Impact", size: spec.tall === false ? 0.55 : 0.92, y: -0.16, edge: l.rimColor || [1, 1, 1], glow: 0.9, anim: 1, place: 0 }] : [];
      scenes.push({ replay: String(s.replay).replace(/\\/g, "/"), map: s.map || "", star: s.player || "", from: round(a), to: round(b), speed0: v, speed1: v, trans: /** @type {any} */ (TRANS)[trans] || 0, transLen: round(between(len * 0.45, 0.12, 0.7)), look: l, cam, layers, things: s.things || [], tracks: [] });
      at += len;
    }
  }
  const tall = spec.tall !== false;
  return { v: 1, name: String(spec.name || "Edit"), tall, height: Number(spec.height) || (tall ? 1920 : 1080), fps: Number(spec.fps) || 60, music: spec.music ? String(spec.music).replace(/\\/g, "/") : "", musicFrom: from, musicVolume: spec.volume == null ? 0.9 : Number(spec.volume), scenes };
}
/** seconds of a project */
const lengthOf = (/** @type {any} */ p) => p.scenes.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + (s.to - s.from) / ((s.speed0 + s.speed1) / 2), 0);

module.exports = { LOOKS, TRANS, build, lengthOf, parts };
