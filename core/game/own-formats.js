// @ts-check
"use strict";

/**
 * An event drawn with a format of its own (plugin event-formats) while that plugin is switched off. The game does not
 * know those stages: it would wait for its own group matches for ever, and the career with it. Such an event is drawn
 * again, the way the game draws it, and played from today on. Matches that were played stay in everybody's numbers.
 */

/** @param {any} k the kernel @param {any} log */
function guardFormats(k, log) {
  if (!k.ensureHook("league:progressRlcsEvents")) return false;
  k.hooks.before("league:progressRlcsEvents", "core", (/** @type {any} */ state) => {
    if (!state || state.historical || k.services.has("event-formats")) return;
    for (const ev of state.events || []) {
      if (!ev || !ev.fmt || ev.stage === "done") continue;
      state.fixtures = (state.fixtures || []).filter((/** @type {any} */ f) => !f || f.eventId !== ev.id || f.played || f.id === state.pendingMatch);
      for (const key of ["fmt", "stages", "at", "order", "tiers", "bo", "field", "groupCount", "groupSize", "qualifierCount", "playoffSeeds"]) delete ev[key];
      Object.assign(ev, { stage: "pending", slots: [], groups: [] });
      log.info(`${ev.name}: drawn again in the game's own format, the plugin "event-formats" is off`);
    }
  }, { priority: 1e6 });
  return true;
}

module.exports = { guardFormats };
