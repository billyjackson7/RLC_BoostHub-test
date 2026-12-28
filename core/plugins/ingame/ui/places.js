"use strict";

/**
 * The menu is the same in both places, inside Rocket League and in its own window. This is the whole list of what is only
 * in one of them, each with its reason. A page asks ig.only(id); test/menu-places.test.js fails when something is in one
 * place only and does not stand here.
 */
const ONLY = {
  "setting:arena": { in: "game", why: "which arena Rocket League loads behind the menu; the window has one picture" },
  "setting:still": { in: "game", why: "the picture behind the menu always stands still in the window" },
  "setting:fullScreen": { in: "window", why: "in Rocket League the menu is as big as the game" },
  "header:rocket-league": { in: "window", why: "says whether Rocket League is open, and opens it; inside the game it is open" },
  "button:edit-in-game": { in: "window", why: "opens the preset editor inside Rocket League; there this garage itself is on the screen" },
  "file:ui/backdrop.js": { in: "window", why: "inside Rocket League the live arena is behind the menu" },
};

module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  /** is this here? Everything that is not on the list is in both places. @param {string} id */
  ig.only = (id) => !Object.hasOwn(ONLY, id) || ONLY[/** @type {keyof typeof ONLY} */ (id)].in === ig.place;
};
module.exports.ONLY = ONLY;
