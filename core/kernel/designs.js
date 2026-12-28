// @ts-check
"use strict";

/**
 * A plugin's window part in more than one design (the menu: "Standard" and "Broadcast"). plugin.json:
 *
 *   "renderer": [...], "styles": [...]          the standard, complete as always
 *   "designs": {
 *     "setting": "design",                      the plugin's setting that holds the choice
 *     "broadcast": {
 *       "instead": { "ui/top.js": "broadcast/top.js" },          this file stands in for that one, at its place in the list
 *       "after": { "css/look.css": ["broadcast/look.css"] },     and these come right after that one
 *       "modules": { "renderer/ingame-look": "broadcast/look.js" }   a module of the core's window part (built-in plugins only)
 *     }
 *   }
 *
 * Everything that is not named is the same file in every design: a page that is added later is in all of them. Only the
 * files of the chosen design are read and put into the window's script; of the others nothing is there.
 */

const NAME = /^[a-z][a-z0-9-]{0,31}$/;
/** no design has these names */
const RESERVED = new Set(["setting", "standard"]);

/** the names a plugin has besides the standard @param {any} manifest @returns {string[]} */
const names = (manifest) => Object.keys((manifest && manifest.designs) || {}).filter((n) => !RESERVED.has(n));

/** every file a design brings @param {any} design @returns {string[]} */
const filesOf = (design) => [...Object.values(design.instead || {}), ...Object.values(design.after || {}).flat(), ...Object.values(design.modules || {})];

/**
 * What is wrong with the "designs" of a manifest (kernel/manifest.js).
 * @param {any} m the manifest, its lists already checked @returns {string[]}
 */
function problems(m) {
  const d = m.designs;
  if (d === undefined) return [];
  if (!d || typeof d !== "object" || Array.isArray(d)) return [`"designs" must be an object`];
  const out = [];
  if (typeof d.setting !== "string" || !d.setting) out.push(`"designs": "setting" names the setting that holds the choice`);
  const known = new Set([...m.renderer, ...m.styles]);
  for (const n of names(m)) {
    const x = d[n];
    if (!NAME.test(n) || !x || typeof x !== "object" || Array.isArray(x)) {
      out.push(`"designs": "${n}" is no design`);
      continue;
    }
    for (const part of ["instead", "after"]) for (const f of Object.keys(x[part] || {})) if (!known.has(f)) out.push(`"designs": ${n} changes "${f}", which is not in the lists`);
    for (const f of filesOf(x)) if (typeof f !== "string" || !f || /(^|[\\/])\.\.([\\/]|$)/.test(f) || /^[a-zA-Z]:|^[\\/]/.test(f)) out.push(`"${f}": files must be inside the plugin folder`);
  }
  return out;
}

/**
 * The window files of a plugin in one design, in the order they run.
 * @param {any} manifest @param {string} [name] "" or an unknown one: the standard
 * @returns {{ name: string, renderer: string[], styles: string[], modules: Record<string, string> }}
 */
function pick(manifest, name) {
  const x = name && names(manifest).includes(name) ? manifest.designs[name] : null;
  if (!x) return { name: "", renderer: manifest.renderer, styles: manifest.styles, modules: {} };
  const list = (/** @type {string[]} */ files) => files.flatMap((f) => [(x.instead || {})[f] || f, ...((x.after || {})[f] || [])]);
  return { name: /** @type {string} */ (name), renderer: list(manifest.renderer), styles: list(manifest.styles), modules: x.modules || {} };
}

module.exports = { names, filesOf, problems, pick };
