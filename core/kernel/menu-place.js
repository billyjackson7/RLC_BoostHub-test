// @ts-check
"use strict";

/**
 * Where the menu is (boot/menu.js decides it, a plugin asks ctx.menu). Two different questions:
 *
 *   full     is the full menu on? Its pages are there, inside Rocket League and in its own window.
 *   inGame   is it drawn inside Rocket League? Then Rocket League has to be open for it, nothing else may cover the game,
 *            and the player cannot close Rocket League without closing the menu.
 */
const g = /** @type {any} */ (globalThis);

module.exports = {
  get inGame() {
    return !!g.__rlcIngameHost;
  },
  get inWindow() {
    return !!g.__rlcMenuWindow;
  },
  get full() {
    return !!(g.__rlcIngameHost || g.__rlcMenuWindow);
  },
  /** "game", "window", or "old" with the classic menu */
  get place() {
    return g.__rlcIngameHost ? "game" : g.__rlcMenuWindow ? "window" : "old";
  },
  /** what draws the menu (boot/ingame.js, boot/menu-window.js), null with the classic menu */
  get host() {
    return g.__rlcIngameHost || g.__rlcMenuWindow || null;
  },
};
