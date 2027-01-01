// @ts-check
"use strict";

/**
 * Rocket League's own graphics values and how light they may get (no hub, no game: the tests run it).
 *
 * Measured on 2026-12-29 in a 2v2 with bots, Rocket League on the built-in graphics of a laptop (Radeon 880M, 1920x1080, no
 * limit): as set 120 pictures a second (slowest 1%: 66), without the picture effects 162 (110), details low as well 199 (151),
 * at 75% resolution 252 (170). Shadows alone changed nothing measurable.
 */

/** @typedef {{ effects: string, detail: string, shadows: string, resolution: string }} Choice */

/** [the choice that takes it, the value in TASystemSettings.ini, how low]; numbers only ever go this way: "min" down, "max" up */
const KEYS = /** @type {[keyof Choice, string, boolean | number, ("min" | "max")?][]} */ ([
  ["effects", "Bloom", false],
  ["effects", "MotionBlur", false],
  ["effects", "DepthOfField", false],
  ["effects", "bAllowLightShafts", false],
  ["effects", "LensFlares", false],
  ["effects", "Distortion", false],
  ["effects", "AmbientOcclusion", false],
  ["detail", "DetailMode", 0, "min"],
  ["detail", "bAllowHighQualityMaterials", false],
  ["detail", "StaticDecals", false],
  ["detail", "DynamicDecals", false],
  ["detail", "ParticleLODBias", 2, "max"],
  ["shadows", "DynamicShadows", false],
  ["shadows", "LightEnvironmentShadows", false],
]);
const NAMES = [...KEYS.map((k) => k[1]), "ScreenPercentage"];

/** the first section of the file, [SystemSettings], is the one the game runs by @param {string} text */
function sectionOf(text) {
  const from = text.search(/^\[SystemSettings\]/m);
  if (from < 0) return null;
  const next = text.slice(from + 1).search(/^\[/m);
  return { from, to: next < 0 ? text.length : from + 1 + next };
}
/** @param {string} text @returns {Record<string, string> | null} the values we know of; null: not that file */
function read(text) {
  const s = sectionOf(text);
  if (!s) return null;
  /** @type {Record<string, string>} */
  const out = {};
  for (const m of text.slice(s.from, s.to).matchAll(/^(\w+)=(.*?)\s*$/gm)) if (NAMES.includes(m[1])) out[m[1]] = m[2];
  return Object.keys(out).length ? out : null;
}
/** the file with these values, everything else in it as it is @param {string} text @param {Record<string, string>} values */
function write(text, values) {
  const s = sectionOf(text);
  if (!s) return text;
  const body = text.slice(s.from, s.to).replace(/^(\w+)=(.*?)([ \t]*\r?)$/gm, (all, k, _v, end) => (NAMES.includes(k) && values[k] != null ? `${k}=${values[k]}${end}` : all));
  return text.slice(0, s.from) + body + text.slice(s.to);
}

const same = (/** @type {any} */ a, /** @type {any} */ b) => String(a).toLowerCase() === String(b).toLowerCase() || (a !== "" && b !== "" && Number(a) === Number(b));
const text = (/** @type {boolean | number} */ v) => (typeof v === "boolean" ? (v ? "True" : "False") : String(v));

/**
 * What the game shall run by: the player's own values, made lighter where the choice says so. Never heavier than he had it.
 * @param {Record<string, string>} own @param {Choice} c @returns {Record<string, string>}
 */
function plan(own, c) {
  const out = { ...own };
  for (const [part, key, low, way] of KEYS) {
    if (own[key] == null || !["off", "low"].includes(c[part])) continue;
    const now = Number(own[key]);
    if (way === "min" && !(now > Number(low))) continue;
    if (way === "max" && !(now < Number(low))) continue;
    out[key] = text(low);
  }
  const p = Number(c.resolution);
  if (own.ScreenPercentage != null && p >= 50 && p < Number(own.ScreenPercentage)) out.ScreenPercentage = `${p}.000000`;
  return out;
}

/** the graphics levels: the lower, the more pictures a second. What each sets, by owner/key; "max" is everything as the player had it */
const LEVELS = /** @type {Record<string, Record<string, any>>} */ ({
  low: { "performance/effects": "off", "performance/detail": "low", "performance/shadows": "off", "performance/resolution": "75", "ingame/still": "on", "ingame/motion": false, "core/lite": true, "car-presets/decalMotion": "off", "clips/record": false, "goal-explosions/detail": "light" },
  medium: { "performance/effects": "off", "performance/detail": "low", "performance/shadows": "off", "performance/resolution": "100", "ingame/still": "on", "ingame/motion": false, "core/lite": true, "car-presets/decalMotion": "off", "clips/record": false, "goal-explosions/detail": "light" },
  high: { "performance/effects": "off", "performance/detail": "as", "performance/shadows": "as", "performance/resolution": "100", "ingame/still": "on", "ingame/motion": false, "car-presets/decalMotion": "mine", "clips/record": false, "goal-explosions/detail": "full" },
});
/** everything a step may touch, with what it is on "max" */
const PLAIN = /** @type {Record<string, any>} */ ({ "performance/effects": "as", "performance/detail": "as", "performance/shadows": "as", "performance/resolution": "100", "ingame/still": "auto", "ingame/motion": true, "core/lite": false, "car-presets/decalMotion": "all", "clips/record": false, "goal-explosions/detail": "full" });

module.exports = { KEYS, NAMES, LEVELS, PLAIN, read, write, plan, same };
