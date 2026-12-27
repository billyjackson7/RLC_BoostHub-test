"use strict";

/**
 * The intro before a grand final (issue 108): which match gets one, which scenes of the clips are in it, which part of
 * each, and when it has to be over. Pure functions.
 */
const { pickBest } = require("../clips/rules");

/** scenes: how many, how long each (seconds, around the moment itself); team: how long the team's screen stays */
const INTRO = { min: 2, max: 5, before: 3.2, after: 1.6, still: 2.6, team: 7, alone: 10 };
/** nothing of this runs longer, whatever the game says (ms) */
const LONGEST_MS = 120000;

/**
 * Is this match a grand final that gets an intro? Not in the middle of a series (one that is taken up again), not in
 * ranked, a showmatch, a trial or Kick Off. A cup of Road to Pro names its rounds in words.
 */
function isGrandFinal(f) {
  if (!f || f.played || f.rlcRanked || f.rlcSixMans || f.rlcShow || f.rlcTrial) return false;
  if (Number(f.homeWins) || Number(f.awayWins) || (Array.isArray(f.games) && f.games.length)) return false;
  if (f.rlcRoadCup) return /^(grand )?finals?$/i.test(String(f.rlcRoadCup.stage || "").trim());
  if (f.kickoff) return false;
  const stage = String(f.stage || (f.rlcEvent && f.rlcEvent.stage) || "");
  return stage === "final" || stage === "grand-final";
}

/**
 * Does the match still load? The game says how far it is (its sendStatus): everything but these steps means that the
 * match stands, or that it does not come.
 */
const loads = (phase, step) => phase === "launching" || (phase === "waiting" && step !== "tracking") || (phase === "starting" && step === "start");

const sidesOf = (match) => String(match || "").split(" – ").map((x) => x.trim());

/**
 * The scenes of the team for the intro, in the order they happened: the best ones, those of this very event first.
 * Goals against are none, another career's neither. clips: the service "clips", list()
 * @param {any[]} clips @param {{ team: string, save?: string, event?: string, still?: boolean }} o still: only clips with a picture
 */
function scenes(clips, o) {
  const own = clips.filter((c) => c && Array.isArray(c.parts) && c.parts.length && c.my !== false && (!c.save || !o.save || c.save === o.save) && sidesOf(c.match).includes(o.team) && (!o.still || c.thumb));
  const first = own.map((c) => ({ ...c, q: (Number(c.q) || 0) + (o.event && c.event === o.event ? 0.3 : 0) }));
  return pickBest(first, INTRO.max);
}

/** the seconds around a clip's moment, inside the one piece it lies in: { src, in, out } */
function momentOf(clip) {
  let past = 0;
  for (const [i, p] of clip.parts.entries()) {
    const len = p.out - p.in;
    const last = i === clip.parts.length - 1;
    if (clip.peak >= past + len && !last) {
      past += len;
      continue;
    }
    const at = Math.max(p.in, Math.min(p.out, p.in + (Number(clip.peak) || 0) - past));
    const from = Math.max(p.in, at - INTRO.before);
    return { src: p.src, in: Math.round(from * 100) / 100, out: Math.round(Math.min(p.out, at + INTRO.after) * 100) / 100 };
  }
  return null;
}

/** the team's matches of this event so far, oldest first, the last five: [{ opp, score: [mine, theirs], won }] */
function road(fixtures, f, us) {
  const key = (x) => (x.rlcEvent && x.rlcEvent.event != null ? `${x.rlcEvent.owner || ""}:${x.rlcEvent.event}` : x.rlcRoadCup ? `road:${x.rlcRoadCup.eventId}` : x.wcId != null ? `wc:${x.wcId}` : x.duelId != null ? `duel:${x.duelId}` : x.eventId != null ? `e:${x.eventId}` : null);
  const mine = key(f);
  if (mine == null) return [];
  return (fixtures || [])
    .filter((x) => x && x !== f && x.played && key(x) === mine && (x.homeId === us || x.awayId === us))
    .sort((a, b) => (a.date === b.date ? a.id - b.id : a.date < b.date ? -1 : 1))
    .slice(-5)
    .map((x) => {
      const home = x.homeId === us;
      const score = home ? [Number(x.homeWins) || 0, Number(x.awayWins) || 0] : [Number(x.awayWins) || 0, Number(x.homeWins) || 0];
      return { opp: home ? x.awayId : x.homeId, score, won: score[0] > score[1] };
    });
}

module.exports = { INTRO, LONGEST_MS, isGrandFinal, loads, scenes, momentOf, road };
