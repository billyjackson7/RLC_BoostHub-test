// @ts-check
"use strict";

/**
 * The menu has two designs, and only the files of the chosen one are in the page (core/kernel/designs.js). So another
 * choice loads the page again: the hub, the career and Rocket League go on, nothing starts anew. The page comes back
 * where it was (ui/own-window.js, "return").
 *
 * Never while something runs: a match, a drill, a friend's game, a search, an open question. Then the choice is kept and
 * is taken once that is over.
 */

const LOOK_MS = 2000;
/** the page answers at once or not at all */
const ASK_MS = 1500;
const WHERE = "(window.RLC && RLC.ingame && RLC.ingame.where) ? RLC.ingame.where() : null";

/** @param {any} ctx @param {{ page: () => any, busy: () => boolean, keep: (at: any) => void }} o page: the menu's webContents */
module.exports = function design(ctx, o) {
  const want = () => String(ctx.settings.get("design") || "standard");
  let shown = want(); // what the page was loaded with
  /** @type {any} */ let timer = null;
  let asking = false;

  const stop = () => {
    clearTimeout(timer);
    timer = null;
  };
  const later = () => {
    stop();
    timer = setTimeout(look, LOOK_MS);
    if (timer && timer.unref) timer.unref();
  };
  /** @returns {Promise<any>} */
  function where(/** @type {any} */ wc) {
    /** @type {any} */ let late;
    return Promise.race([Promise.resolve(wc.executeJavaScript(WHERE)).catch(() => null), new Promise((r) => (late = setTimeout(() => r(null), ASK_MS)))]).finally(() => clearTimeout(late));
  }
  async function look() {
    stop();
    if (asking || want() === shown) return; // (chosen back meanwhile: there is nothing to do)
    const wc = o.page();
    if (!wc || wc.isDestroyed()) return;
    if (o.busy()) return later();
    asking = true;
    const at = await where(wc);
    asking = false;
    if (wc.isDestroyed() || want() === shown) return;
    if ((at && at.busy) || o.busy()) return later();
    shown = want();
    ctx.log.info(`the menu's design is now "${shown}": its page loads again`);
    if (at) o.keep({ tab: String(at.tab || ""), part: String(at.part || ""), level: String(at.level || ""), focus: String(at.focus || ""), save: at.career ? "open" : "" });
    wc.reload();
  }

  const off = ctx.settings.onChange((/** @type {any} */ e) => {
    // (a moment later: the page that asked gets its answer first)
    if (e && e.key === "design") setTimeout(look, 60);
  });
  /** can another design be taken right now, or only after what runs? */
  ctx.actions.register("design", () => ({ now: shown, chosen: want(), busy: !!o.busy() }), { duringMatch: true });

  return () => {
    stop();
    if (typeof off === "function") off();
  };
};
module.exports.LOOK_MS = LOOK_MS;
