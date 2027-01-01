"use strict";

/**
 * What counts as really played: one rule for the Boost Pass and the drops (no game, no save).
 *
 * A series of the career and a cup on the Road to Pro are fixtures the two plugins see start and end themselves. Every
 * other match has a plugin of its own that alone knows when its result counts. That one says so, once:
 *
 *   "match:played" { state, fixture }          6Mans, try-outs, showmatches, scrims, festivals, creators' videos; also a
 *                                              cup or a career series whose start nobody saw (with friends)
 *   "match:played" { state, kind, won, mode }  a ranked match that is no fixture of the career: an extra mode ("extra"),
 *                                              somebody else's account ("boost")
 *   "ranked:game", "ranked-tournament:over"    ranked and its tournaments, as before
 *
 * Kick Off, a watched match and a simulated one are never said.
 */

/** the mark a match carries on its fixture, and what it is */
const MARKS = { rlcRanked: "ranked", rlcTourney: "tourney", rlcSixMans: "six", rlcTrial: "trial", rlcShow: "show", rlcOpsScrim: "scrim", rlcFestival: "festival", rlcChallenge: "challenge", rlcRoadCup: "cup" };
/** a series, or a single match like one in ranked. What is missing here has an event of its own */
const AS = { career: "series", cup: "series", six: "series", trial: "series", show: "series", scrim: "series", festival: "match", challenge: "match", extra: "match", boost: "match" };

/** what a fixture is, null: nothing that counts @param {any} f @returns {string | null} */
function kindOf(f) {
  if (!f || f.spectating) return null;
  const mark = Object.keys(MARKS).find((k) => f[k]);
  if (mark) return mark === "rlcRanked" && f.rlcRanked.scrim ? "scrim" : /** @type {Record<string, string>} */ (MARKS)[mark];
  return f.kickoff ? null : "career";
}
/** a fixture that is followed from its start: nobody else has to say how it ended @param {any} f */
const followed = (f) => ["career", "cup"].includes(String(kindOf(f)));

/** the user's side of a fixture: the club, their own 1v1 or 2v2, their nation; null: not theirs. userSide: the game's own word */
function sideOf(/** @type {any} */ f, /** @type {any} */ state, /** @type {any} */ userSide = null) {
  const sides = [f.homeId, f.awayId];
  const lined = sides.find((id) => state.userPlayerId != null && f.lineups && Array.isArray(f.lineups[id]) && f.lineups[id].includes(state.userPlayerId));
  // (the clubs of a match of its own only stand in: the line-up says where the user is)
  if (f.kickoff && lined != null) return lined;
  if (userSide != null && sides.includes(userSide)) return userSide;
  if (sides.includes(state.userTeamId)) return state.userTeamId;
  return lined ?? null;
}
/** a series through the user's eyes; real: at least half of its games were played in Rocket League */
function result(/** @type {any} */ f, /** @type {any} */ team) {
  const games = (Array.isArray(f.games) ? f.games : []).filter(Boolean), home = f.homeId === team;
  const us = Number(home ? f.homeWins : f.awayWins) || 0, them = Number(home ? f.awayWins : f.homeWins) || 0;
  const of = Number(f.bestOf) || 0;
  return {
    over: !!f.played || (of > 0 && Math.max(us, them) > of / 2),
    won: us > them,
    sweep: us > them && !them,
    real: games.length > 0 && games.filter((/** @type {any} */ g) => !g.simulated).length * 2 >= games.length,
    final: ["final", "grand-final"].includes(f.stage || (f.rlcEvent && f.rlcEvent.stage)),
  };
}
/**
 * One match as both plugins take it: { id, team, kind, as, mode, over, won, sweep, real, final }, or null when it is nothing of the
 * user's or nothing that counts. said: what "match:played" brings, or { fixture } for a fixture of the save
 */
function read(/** @type {any} */ said, /** @type {any} */ state, /** @type {any} */ userSide = null) {
  const f = said && said.fixture, kind = f ? kindOf(f) : said && said.kind, as = /** @type {Record<string, string>} */ (AS)[kind];
  if (!as) return null;
  if (!f) return { id: null, kind, as, mode: Number(said.mode) || 0, over: true, won: !!said.won, sweep: false, real: true, final: false };
  const team = sideOf(f, state, userSide);
  return team == null ? null : { id: f.id, team, kind, as, mode: Number(f.teamSize) || 0, ...result(f, team) };
}

module.exports = { MARKS, AS, kindOf, followed, sideOf, result, read };
