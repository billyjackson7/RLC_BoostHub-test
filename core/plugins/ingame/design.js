// @ts-check
"use strict";

/**
 * The menu has two designs, and only the files of the chosen one are in the page (core/kernel/designs.js). So another
 * choice loads the page again: the hub, the career and Rocket League go on, nothing starts anew. The page comes back
 * where it was (ui/own-window.js, "return").
 *
 * Never while something runs: a match, a drill, a friend's game, a search, an open question. Then the choice is kept and
 * is taken once that is over.
 *
 * Which design one wants is asked once, at the first start with the choice (ui/design.js). The answer belongs to the install,
 * not to a save, and is written down before anything loads again: a crash in that moment asks nobody a second time.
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

  /** hubs that are started for a test know what they show */
  const testing = () => process.env.BOOSTHUB_ASK_DESIGN !== "1" && !!(process.env.BOOSTHUB_TWIN || process.env.BOOSTHUB_INGAME);
  let answered = false; // (this run, should the disk not take it)
  const wasAsked = () => answered || !!(ctx.data.get() || {}).designAsked;
  function answer() {
    if (wasAsked()) return;
    answered = true;
    try {
      ctx.data.get().designAsked = new Date().toISOString();
      ctx.data.saveNow();
    } catch (e) {
      ctx.log.warn("the answer to the menu's design could not be kept:", e);
    }
  }
  const off = ctx.settings.onChange((/** @type {any} */ e) => {
    if (!e || e.key !== "design") return;
    answer(); // chosen in the settings: that is an answer too
    // (a moment later: the page that asked gets its answer first)
    setTimeout(look, 60);
  });
  ctx.actions.register("design.ask", () => ({ ask: !testing() && !wasAsked(), busy: !!o.busy() }), { duringMatch: true });
  /** the one answer; anything but a design that is there is the standard */
  ctx.actions.register("design.answer", (/** @type {any} */ p) => {
    answer();
    const to = String((p && p.design) || "standard");
    if (to !== want()) ctx.settings.set("design", to);
    ctx.log.info(`the menu's design was asked for once: "${want()}"`);
    return { design: want() };
  }, { duringMatch: true });
  /** can another design be taken right now, or only after what runs? */
  ctx.actions.register("design", () => ({ now: shown, chosen: want(), busy: !!o.busy() }), { duringMatch: true });

  return () => {
    stop();
    if (typeof off === "function") off();
  };
};
module.exports.LOOK_MS = LOOK_MS;
