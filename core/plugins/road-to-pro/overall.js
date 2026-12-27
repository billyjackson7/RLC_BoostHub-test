"use strict";

/**
 * The overall (OVR) of the people in the user's team, Road to Pro.
 *
 * Whoever is a player of the career has a rating of the game, and it stays: joining the team changes nothing about it.
 * Only somebody of the community gets one when he becomes a player of the save, once, and a co-op friend as he starts on
 * the road: the estimate everybody else in the scene is shown with (handles.js).
 *
 * Before 2.1.9 the whole team was written over every day with the strength their bots play at in a match
 * (ranked/rating.js botRatingFor, cut at 92). That is a scale of its own: flat at the top, and 2v2 MMR was read on the
 * 3v3 ladder. From about 2000 MMR on everybody was a 92, pros of the career too. repair() puts that right in a save.
 */

const fs = require("fs");
const path = require("path");
const Handles = require("./handles");

const LOW = 40; // the game's own scale ends there
const HIGH = 95;
/** a rating this close to the right one may be the player's own growth, and stays */
const SLACK = 5;
const low = (s) => String(s || "").trim().toLowerCase();
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** the overall somebody starts with who has none yet: his own of a known team, else what his MMR stands for */
function startRating(m) {
  const r = Handles.rating(m, 8);
  return Math.max(LOW, Math.min(HIGH, r ? r.ovr : 55));
}

/** a new overall onto a player, the way the game keeps it */
function write(p, rating) {
  p.rating = rating;
  if (p.ratingExact != null) p.ratingExact = rating;
}

/**
 * Is this a player of the career (a co-op friend too), with a rating of their own? The people of the community in the save carry
 * rlcDiscordFriend; careers from before 2.1.9 put that mark on a free agent of the game too, when he joined the team.
 */
const isCareers = (p) => Boolean(p) && (!p.rlcDiscordFriend || p.real === true);

// ------------------------------------------------------------------ careers from before

let known = null;
/** the game's own ratings of its players: "name" -> rating, for a career of that roster year (2026, 2027) */
function gameRatings(year, dir = gameData()) {
  const key = `${year}|${dir}`;
  if (known && known.key === key) return known.map;
  const map = new Map();
  const add = (name, rating) => {
    if (low(name) && num(rating) > 0 && !map.has(low(name))) map.set(low(name), Math.round(num(rating)));
  };
  const read = (file) => {
    try {
      return JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    } catch {
      return null; // another version of the game
    }
  };
  const files = [["free-agents-2027.json", "rlcs-2027.json"], ["free-agents.json", "rlcs.json"]];
  if (Number(year) <= 2026) files.reverse(); // the career's own year first
  for (const [free, clubs] of dir ? files : []) {
    for (const p of (read(free) || {}).players || []) add(p.handle, p.rating);
    for (const t of ((read(clubs) || {}).regions || []).flatMap((r) => r.teams || [])) for (const p of t.players || []) add(p.name, p.baseStrength || t.strength);
  }
  known = { key, map };
  return map;
}
/** the game's data folder, found from its own engine; null outside the hub */
function gameData() {
  const engine = Object.keys(require.cache).find((f) => /[\\/]engine[\\/]league\.js$/.test(f));
  return engine ? path.join(path.dirname(engine), "..", "data") : null;
}

/**
 * Once per career: the ratings the old rule wrote. It touched everybody who was ever in the team (r.mateStats) and the
 * community's players in the save, nobody else. A pro gets the game's own rating back, somebody of the community the estimate, a friend the estimate and every
 * point he trained since (trained: pid -> points). What lies above the old rule's own number (wrote: stat -> rating) was
 * earned after it, at a club or by training, and stays on top. Only down, and only what is clearly wrong. Returns what
 * changed.
 */
function repair(state, r, { find, trained = () => 0, wrote = () => 92, ratings = null }) {
  if (!r || r.overallFixed) return [];
  r.overallFixed = true;
  const out = [];
  // whoever was in the team, and the friends of the community: a list of friends gave up to 92 as well
  const people = new Map(Object.entries(r.mateStats || {}));
  for (const p of state.players || []) if (p?.rlcDiscordFriend && !people.has(p.name)) people.set(p.name, (r.contacts || []).find((c) => c.playerId === p.id || c.name === p.name) || null);
  for (const [name, stat] of people) {
    const p = find(name);
    if (!stat || !p || p.isUser || p.id === state.userPlayerId || (p.rlcCoop && !p.roadRated)) continue;
    const guess = startRating({ mmr: stat.mmr2 || stat.mmr, mmr2: stat.mmr2, mmr3: stat.mmr3, sixRank: stat.sixRank?.id || stat.sixRank });
    const was = Math.round(num(p.rating));
    const since = Math.max(0, was - Math.round(num(wrote(stat))));
    let right = guess;
    if (p.rlcCoop) right = guess + Math.max(num(trained(p.id)), since);
    else {
      if (p.real === true) {
        right = (ratings || gameRatings(state.rosterYear)).get(low(p.name)) || guess;
        delete p.rlcDiscordFriend; // he is a player of the game, nobody of the community
      }
      right += since;
      if (num(p.potential) >= LOW) right = Math.min(right, Math.round(num(p.potential)));
    }
    if (was - right < SLACK) continue;
    write(p, right);
    out.push({ name: p.name, was, now: right });
  }
  return out;
}

module.exports = { startRating, write, isCareers, repair, gameRatings, SLACK };
