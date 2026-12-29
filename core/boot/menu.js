// @ts-check
"use strict";

/**
 * The menu (plugins/ingame) has two places: inside Rocket League (boot/ingame.js) and in a window of its own
 * (boot/menu-window.js). Here is decided which one it is this time, and what goes along from one to the other. Who wants
 * to know where it is asks kernel/menu-place.js, a plugin asks ctx.menu.
 *
 * The page knows it from its classes: "rlc-ingame" (the name is older than the window) is the full menu, "rlc-window"
 * says that it stands in its own window. For plugins: ctx.ingame.active and ctx.ingame.place.
 */

const fs = require("fs");
const path = require("path");

/** for this one start: BOOSTHUB_OLD_MENU=1, or --old-menu behind the program in the shortcut */
const oldLook = (/** @type {string[]} */ argv = process.argv) => process.env.BOOSTHUB_OLD_MENU === "1" || argv.includes("--old-menu");

/** the classic menu is chosen (the setting "Where the menu runs"): the hub's own look, never inside Rocket League @param {string} dataDir */
function classic(dataDir) {
  try {
    return ((JSON.parse(fs.readFileSync(path.join(dataDir, "settings.json"), "utf8")).values || {}).ingame || {}).menu === "classic";
  } catch (e) {
    return false;
  }
}

/** is the plugin that draws the menu switched off? (a file that cannot be read says nothing) @param {string} dataDir */
function pluginOff(dataDir) {
  try {
    return (JSON.parse(fs.readFileSync(path.join(dataDir, "plugins.json"), "utf8")).enabled || {}).ingame === false;
  } catch (e) {
    return false;
  }
}

/**
 * Where the menu runs this time. Read before the kernel is up.
 * @param {string} dataDir @param {string} [bakkes] BakkesMod's folder @returns {"game" | "window" | "old"} old: the classic menu
 */
function place(dataDir, bakkes) {
  if (process.env.BOOSTHUB_INGAME === "1") return "game";
  if (oldLook() || classic(dataDir) || pluginOff(dataDir)) return "old";
  return require("./ingame").wanted(dataDir, bakkes) ? "game" : "window";
}

/**
 * From one place to the other the hub starts once more (its window is made in another way). The career and the page come
 * along: written down here, read once by the next start. An old note counts for nothing.
 */
const NOTE = "menu-return.json";
const NOTE_MS = 3 * 60 * 1000;
/** @param {string} dataDir @param {{ save?: any, tab?: any, part?: any, level?: any }} at */
function leaveNote(dataDir, at) {
  const text = (/** @type {any} */ v) => (typeof v === "string" ? v.slice(0, 120) : "");
  fs.writeFileSync(path.join(dataDir, NOTE), JSON.stringify({ at: Date.now(), save: text(at.save), tab: text(at.tab), part: text(at.part), level: text(at.level) }));
}
/** @param {string} dataDir @returns {{ save: string, tab: string, part: string, level: string } | null} */
function takeNote(dataDir) {
  const file = path.join(dataDir, NOTE);
  try {
    const x = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.rmSync(file, { force: true });
    const age = Date.now() - Number(x && x.at);
    return age >= 0 && age < NOTE_MS ? { save: String(x.save || ""), tab: String(x.tab || ""), part: String(x.part || ""), level: String(x.level || "") } : null;
  } catch (e) {
    return null;
  }
}

module.exports = { place, oldLook, leaveNote, takeNote };
