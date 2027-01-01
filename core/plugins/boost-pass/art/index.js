"use strict";

/**
 * The ten themes of the pass in the order of the seasons, ten designs that move and ten that stand still in each. A design
 * is a shader (lib.js, themes\); nothing is drawn before somebody asks for it.
 */
const FILES = ["nature", "space", "ocean", "volcano", "arctic", "neon", "desert", "arcade", "legends", "racing"];
const BODIES = [23, 4284]; // Octane, Fennec
const RANKED = require("./ranked");
const PRE = "bp-";
const keyOf = (name) => PRE + name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** @type {any[] | null} */ let all = null;
const themes = () => all || (all = FILES.map((id) => require("./themes/" + id)));
/** @type {Map<string, any> | null} */ let byKey = null;
/** every design by its key: { key, name, code, at, loop, theme, anim } */
function designs() {
  if (byKey) return byKey;
  byKey = new Map();
  for (const t of themes()) for (const [list, anim] of [[t.moves, true], [t.still, false]]) for (const [name, code, o = {}] of list) byKey.set(keyOf(name), { loop: 10, ...o, key: keyOf(name), name, code, theme: t.id, anim });
  for (const d of RANKED.designs()) byKey.set(d.key, d);
  return byKey;
}
const design = (key) => designs().get(String(key)) || null;
const keysOf = (id, moving) => [...designs().values()].filter((d) => d.theme === id && d.anim === moving).map((d) => d.key);
/** counts up when a design is drawn differently: Rocket League and friends go by it */
const EDITION = 1;
module.exports = { themes, designs, design, keysOf, keyOf, PRE, BODIES, EDITION, text: (d) => require("./lib").text(d) };
