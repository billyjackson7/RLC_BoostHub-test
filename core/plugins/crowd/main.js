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
const T = require("./techpause");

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
    if (atLan(f, ev)) return Math.max(25, Math.min(200, Number(ctx.settings.get("volume")) || 125));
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

  // ------------------------------------------------------------------ a technical pause (techpause.js)

  /** @type {any} */ let pause = null;
  let clock = /** @type {any} */ (null);
  const bmOf = () => (ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null);
  const partyIsHere = () => {
    const c = ctx.services.has("coop") ? ctx.services.get("coop") : null;
    return !!(c && typeof c.friends === "function" && c.friends().some((/** @type {any} */ x) => x.inParty));
  };
  function armPause(/** @type {any} */ state, /** @type {any} */ id) {
    endPause();
    if (ctx.settings.get("techPause") !== true || !state || partyIsHere()) return;
    const f = (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === Number(id));
    const ev = f && (state.events || []).find((/** @type {any} */ e) => e && f.eventId != null && e.id === f.eventId);
    if (!f || !atLan(f, ev)) return;
    const ids = [f.homeId, f.awayId].flatMap((t) => ((state.teams || []).find((/** @type {any} */ x) => x && x.id === t) || {}).playerIds || []);
    const names = ids.map((i) => ((state.players || []).find((/** @type {any} */ p) => p && p.id === i) || {}).name).filter(Boolean);
    const got = T.roll(ctx.career.rand(`tech:${f.id}:${(f.games || []).length}`), names);
    const bm = got && bmOf();
    // the game's own pause at the first kickoff; it ends by itself, and with any key
    if (!got || !bm || typeof bm.send !== "function" || !bm.send("hold-kickoff", { match: f.id, on: true, release: "focus+input", timeout: got.seconds })) return;
    pause = { ...got, match: f.id, text: ctx.t(got.reason.t, { name: got.name }), until: 0 };
    log.info(`crowd: a technical pause of ${got.seconds} s before match ${f.id} (${got.reason.id})`);
  }
  function drawPause() {
    if (!pause || !pause.until) return;
    const left = Math.ceil((pause.until - Date.now()) / 1000);
    if (left <= 0) return endPause();
    ctx.rl.panel("tech", { title: ctx.t({ de: "Technische Pause", en: "Technical pause" }), color: "#e9b949", position: "top-center", y: 14, size: "medium", where: "matches", lines: [{ text: pause.text, value: `${left} s` }, { bar: left / pause.seconds }] });
  }
  function endPause() {
    if (clock) clearInterval(clock);
    clock = null;
    if (pause && pause.until) ctx.rl.panel("tech", null);
    // (the match never came: the hold must not wait for the next one)
    else if (pause && bmOf()) bmOf().send("hold-kickoff", { match: pause.match, on: false });
    pause = null;
  }
  ctx.events.on("bm:kickoff-held", (/** @type {any} */ e) => {
    if (!pause || pause.until || !e || Number(e.match) !== Number(pause.match)) return;
    pause.until = Date.now() + pause.seconds * 1000;
    drawPause();
    clock = setInterval(drawPause, 1000);
    if (clock.unref) clock.unref();
    const hub = ctx.services.has("creator-hub") ? ctx.services.get("creator-hub") : null;
    const state = ctx.game.state();
    if (hub && typeof hub.chat === "function") hub.chat(state, T.chat(ctx.career.rand(`tech:chat:${pause.match}`)).map((x) => ctx.t(x, { reason: pause.text })));
  });
  ctx.events.on("bm:kickoff-released", endPause);
  ctx.events.on("game:match-finished", endPause);
  ctx.events.on("game:career-closed", endPause);

  ctx.events.on("game:match-starting", (/** @type {any} */ e) => {
    try {
      playing = e && e.args ? e.args[0] : null;
      tell((e && e.state) || ctx.game.state(), playing);
      armPause((e && e.state) || ctx.game.state(), playing);
    } catch (x) {
      log.error("crowd:", x);
    }
  });
  // heard at once in a running match
  ctx.settings.onChange(() => {
    if (playing != null && ctx.game.matchRunning()) tell(ctx.game.state(), playing);
  });
  return { deactivate: () => (endPause(), told) && ctx.services.has("bm-plugin") && ctx.services.get("bm-plugin").send("crowd", { match: -1, volume: -1 }) };
};
