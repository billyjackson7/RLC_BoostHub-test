"use strict";

/**
 * Some tests read a real career ("Documents/RL Career Core/data/saves/team-vitality.json" of the home folder) and need
 * one in which something has happened: finished Opens, their champions, games of every region. An older copy of the same
 * save lies around as well (%APPDATA%/rl-career-hub, 2025-11-15, nothing finished yet): with that they failed and looked
 * like a bug. They say what they need now.
 */
const finished = (state) => ((state && state.events) || []).filter((e) => e && e.kind === "open" && e.stage === "done" && e.championId != null).length;

/** node:test options: skipped, with the reason, unless the save has a finished Open */
function needFinishedOpen(state) {
  if (!state) return { skip: "player save not found" };
  return { skip: finished(state) ? false : `the player save is too early (${state.currentDate}): no Open is finished, take a later copy` };
}

module.exports = { needFinishedOpen };
