// @ts-check
"use strict";

/**
 * The crowd at LAN events (issue 128). Rocket League has a crowd of its own in every offline match: it murmurs, gets
 * louder at chances, cheers goals, match point, overtime and the winner. Off by default: then it is as the player set
 * it in Rocket League and nothing is sent. Switched on, a match at a LAN is told how loud it is; "only": in the
 * career's other matches it is silent. Our BakkesMod plugin sets it for the match (command "crowd", bakkesmod/src/
 * crowd.h) and gives the player's own volume back after it. No sound is ours, so pause, a minimised game and the
 * music do what Rocket League does anyway.
 */

const { atLan } = require("./rules");

module.exports = function activate(/** @type {any} */ ctx) {
  const log = ctx.log;
  /** the plugin still has an order that is not "as in Rocket League" */
  let told = false;
  /** @type {number | null} the match being played */ let playing = null;

  /** percent of the loudest Rocket League's own slider gives; null: as the player set it there */
  function volumeFor(/** @type {any} */ state, /** @type {any} */ f) {
    const mode = ctx.settings.get("mode");
    if ((mode !== "louder" && mode !== "only") || !f) return null;
    const ev = (state.events || []).find((/** @type {any} */ e) => e && f.eventId != null && e.id === f.eventId);
    if (atLan(f, ev)) return Math.max(25, Math.min(300, Number(ctx.settings.get("volume")) || 150));
    // Kick Off is no part of a career (ranked is played as one)
    return mode === "only" && !(f.kickoff && !f.rlcRanked && !f.rlcSixMans) ? 0 : null;
  }
  function tell(/** @type {any} */ state, /** @type {any} */ id) {
    const f = state && Array.isArray(state.fixtures) ? state.fixtures.find((/** @type {any} */ x) => x && x.id === Number(id)) : null;
    const volume = volumeFor(state, f);
    if (volume == null && !told) return;
    const bm = ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null;
    if (!bm || typeof bm.send !== "function" || !bm.send("crowd", { match: Number(id), volume: volume == null ? -1 : volume })) return;
    told = volume != null;
    log.info(`crowd in match ${id}: ${volume == null ? "as in Rocket League" : volume + " %"}`);
  }

  ctx.events.on("game:match-starting", (/** @type {any} */ e) => {
    try {
      playing = e && e.args ? e.args[0] : null;
      tell((e && e.state) || ctx.game.state(), playing);
    } catch (x) {
      log.error("crowd:", x);
    }
  });
  // heard at once in a running match
  ctx.settings.onChange(() => {
    if (playing != null && ctx.game.matchRunning()) tell(ctx.game.state(), playing);
  });
  return { deactivate: () => told && ctx.services.has("bm-plugin") && ctx.services.get("bm-plugin").send("crowd", { match: -1, volume: -1 }) };
};
