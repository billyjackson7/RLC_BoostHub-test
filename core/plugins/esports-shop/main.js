// @ts-check
"use strict";

/** Esports shop (main process): the season's club decals, their sales and the user's share (shop.js, model.js). */
const makeShop = require("./shop");

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ esports: null }) });
  const isCareer = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players) && Array.isArray(s.teams);
  /** what a dollar of the real economy is in this career: a prospect's is ten times as much, a club's more (inventory/main.js has the same) */
  function economy(/** @type {any} */ s) {
    const real = ctx.game.get("league", "realMoney");
    let isReal = s.economy === "real";
    try {
      if (typeof real === "function") isReal = !!real(s);
    } catch (e) {
      ctx.log.warn("realMoney:", e);
    }
    return { scale: isReal ? 1 : ctx.career.isPlayer(s) ? 10 : 30 };
  }
  const shop = makeShop({ ctx, dataOf: (/** @type {any} */ s) => store.get(s), isCareer, economy });
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => {
    const s = (e && e.state) || ctx.game.state();
    if (!isCareer(s)) return;
    try {
      shop.sell(s);
    } catch (err) {
      ctx.log.error("the week's sales:", err);
    }
  });
  ctx.actions.register("view", () => shop.view(ctx.game.state()));
  ctx.actions.register("design", (/** @type {any} */ q) => shop.design(ctx.game.state(), q || {}), { saves: true });
  ctx.services.provide("esports-shop", { seen: (/** @type {any} */ s) => (isCareer(s) && ctx.store.has(s) ? shop.seen(s) : 0) });
};
