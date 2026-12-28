// @ts-check
"use strict";

/**
 * The crowd at LAN events (issue 128): which matches are played in front of one. Pure functions.
 */

/** the game's own events that are played on a stage; an Open, a regional or the last chance qualifier is online */
const STAGE = new Set(["major", "worlds", "worldcup", "championship", "lan", "international"]);

/**
 * Is this match played at a LAN? Never ranked, 6Mans, a showmatch, a trial or Kick Off.
 * @param {any} f the fixture @param {any} ev its event in the career, when it has one
 */
function atLan(f, ev) {
  if (!f || f.rlcRanked || f.rlcSixMans || f.rlcShow || f.rlcTrial || f.kickoff) return false;
  // Road to Pro: the Majors, the World Championship and the EWC of the road
  if (f.rlcRoadCup) return !!f.rlcRoadCup.ewc || (f.rlcRoadCup.official === true && f.rlcRoadCup.tier === "S");
  const own = f.rlcEvent;
  // a tournament says it itself; of the Esports World Cup only the qualifier is online
  if (own && own.owner === "tournaments") return own.lan === true;
  if (own && own.owner === "ewc") return own.arena === "worlds";
  if (f.wcId != null) return true;
  return !!ev && STAGE.has(String(ev.kind || "").toLowerCase());
}

module.exports = { atLan };
