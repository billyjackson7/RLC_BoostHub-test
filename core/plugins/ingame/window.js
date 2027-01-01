// @ts-check
"use strict";

/**
 * The menu in a window of its own, the part that runs it (boot/menu-window.js makes the window). It answers the same
 * calls as the menu inside Rocket League (main.js), so a page does not have to know where it stands:
 *
 *   shot, car, item  no camera and no car here: the page draws its own background (ui/backdrop.js)
 *   free             free play while a match is searched: Rocket League opens it and comes to the front (plugin "ranked")
 *   rocketLeague     the same, for Rocket League's own settings
 *   rumble           the page shakes the controller itself (ui/pad.js)
 *   quit             only the hub ends; Rocket League is a window of the player's
 *
 * Nothing here needs BakkesMod or Rocket League to be there. What needs them answers { ok: false, why }, and the page
 * offers the way to it.
 */

const menu = require("../../boot/menu");
const { shotOf } = require("./scene");

/** @param {any} ctx @param {any} host @param {{ needs: () => string }} o */
module.exports = function inWindow(ctx, host, o) {
  const service = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);

  /** what is missing for Rocket League: "" nothing, "rl" it was not found, "bakkesmod", "off" the plugin that opens it is off */
  function missing() {
    const rl = service("rl-window");
    if (!rl || typeof rl.open !== "function") return "off";
    const machine = ctx.game.get("main", "machine");
    if (machine && !machine.rl) return "rl";
    return o.needs() === "bakkesmod" || (machine && !machine.bmDir) ? "bakkesmod" : "";
  }

  /** Rocket League to the front, opened first when it is closed @param {string} why */
  async function front(why) {
    const rl = service("rl-window");
    const running = rl && typeof rl.running === "function" ? await rl.running() : null;
    if (running !== false && rl) {
      if (typeof rl.front === "function") rl.front(why);
      return { ok: true };
    }
    const no = missing();
    if (no) return { ok: false, why: no };
    rl.open({ front: true }); // it comes to the front once it is really open (the first start on Epic is a short one)
    return { ok: true, opening: true };
  }

  const both = { duringMatch: true };
  // the place's own light and side, for the page's background
  ctx.actions.register("glides", () => true, both);
  ctx.actions.register("shot", (/** @type {any} */ p) => shotOf(p, "") || false, both);
  ctx.actions.register("car", () => true, both);
  ctx.actions.register("item", () => true, both);
  ctx.actions.register("rumble", () => false, both);
  ctx.actions.register("rocketLeague", (/** @type {any} */ p) => (p && p.close ? { ok: true } : front("asked for in the window")), both);
  ctx.actions.register("free", async (/** @type {any} */ p) => {
    if (!p || !p.on) return true;
    const r = /** @type {any} */ (await front("free play while a match is searched"));
    // (not waited for: a closed game takes its time, and the ranked page says when it did not work. A friend's match is the
    // host's: there Rocket League only comes to the front)
    const ranked = r.ok && service("ranked");
    if (ranked && typeof ranked.drive === "function") ranked.drive();
    return { ...r, window: true };
  }, both);
  // (training's free play starts through the training plugin here, which opens Rocket League and the arena that is picked:
  // only whether it can)
  ctx.actions.register("drive", () => (missing() ? { ok: false, why: missing(), window: true } : { ok: true, window: true }), both);
  ctx.actions.register("quit", () => {
    ctx.log.info("quit: the hub in its window");
    try {
      if (ctx.game.state()) ctx.game.save();
    } catch (e) {
      ctx.log.warn("quit: the career could not be saved:", e);
    }
    host.electron.app.quit();
    return true;
  }, both); // (a window in full screen has no other way out)

  // full screen: a setting, and F11
  host.on.full = (/** @type {boolean} */ on) => ctx.settings.get("fullScreen") !== on && ctx.settings.set("fullScreen", on);
  const off = ctx.settings.onChange((/** @type {any} */ e) => {
    if (e && e.key === "fullScreen") host.setFull(ctx.settings.get("fullScreen") !== false);
  });

  return () => {
    if (typeof off === "function") off();
    host.on.full = null;
  };
};

/**
 * From one place to the other: the choice is kept, the career is saved, and the next start opens it on the same page.
 * @param {any} ctx @param {any} electron @param {string} dataDir @param {"ingame" | "window" | "classic"} to @param {any} [at] { tab, part, level }
 */
module.exports.change = function change(ctx, electron, dataDir, to, at) {
  const st = ctx.game.state();
  ctx.settings.set("menu", to);
  let save = "";
  try {
    if (st) {
      ctx.game.save();
      save = String(ctx.game.get("main", "saveId") || "");
    }
    menu.leaveNote(dataDir, { ...(at || {}), save });
  } catch (e) {
    ctx.log.warn("the way back to the same page:", e);
  }
  // (out of the classic menu: without what asked for it for one start)
  delete process.env.BOOSTHUB_OLD_MENU;
  electron.app.relaunch({ args: process.argv.slice(1).filter((a) => a !== "--old-menu") });
  electron.app.quit();
  return { ok: true };
};
