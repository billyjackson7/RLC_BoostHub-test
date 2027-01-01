"use strict";

/**
 * Road to Pro 2.0 — Evaluated Rating, Dual-Axis Scene Standing, Smart Legacy Decay,
 * Team Prestige, and Fast Track / Realistic Grind Anti-Cheese Lock.
 */

const { seeded, daysBetween } = require("./logic");
const Film = require("./film");

const SCENE_LEVELS = Object.freeze([
  { level: 1, id: "unknown", label: "Unknown", layer: "none" },
  { level: 2, id: "local_grinder", label: "Local Grinder", layer: "ranked" },
  { level: 3, id: "grassroots_name", label: "Grassroots Name", layer: "grassroots" },
  { level: 4, id: "bubble_prospect", label: "Bubble Prospect", layer: "d_tier" },
  { level: 5, id: "rlcs_contender", label: "RLCS Contender", layer: "rlcs_open" },
  { level: 6, id: "tier2_threat", label: "Tier-2 Threat", layer: "c_tier" },
  { level: 7, id: "main_event_pro", label: "Main Event Pro", layer: "main_event" },
  { level: 8, id: "global_elite", label: "Global Elite", layer: "global" },
]);

const TEAM_PRESTIGE = Object.freeze([
  { level: 1, id: "pickup_stack", label: "Pickup Stack" },
  { level: 2, id: "regular_mix", label: "Regular Mix" },
  { level: 3, id: "serious_roster", label: "Serious Roster" },
  { level: 4, id: "bubble_squad", label: "Bubble Squad" },
  { level: 5, id: "org_ready", label: "Org-Ready Contender" },
  { level: 6, id: "pro_roster", label: "Pro Roster" },
]);

const REALISTIC_DAILY_RANKED_CAP = 6;

const LAYER_CEILING = {
  ranked: 2,
  sixmans_low: 2,
  grassroots: 3,
  sixmans_mid: 4,
  d_tier: 5,
  rlcs_open: 5,
  c_tier: 6,
  b_tier: 6,
  main_event: 7,
  global: 8,
};

function createPacing(mode = "realistic") {
  const realistic = mode !== "fast";
  return {
    mode: realistic ? "realistic" : "fast",
    locked: realistic,
    dailyRankedCap: REALISTIC_DAILY_RANKED_CAP,
    rankedPlayedToday: 0,
    lastRankedDate: null,

    sixMansMultiplier: 1,
    unlockedFromRealistic: false,
  };
}

/** may another ranked game be played today? cap: the career's own limit (setting "rankedCap"), else the usual 6 */
function canPlayRanked(pacing, currentDate, cap = pacing && pacing.dailyRankedCap) {
  if (!pacing || !pacing.locked) return { ok: true, remaining: 999 };
  const played = pacing.lastRankedDate === currentDate ? Number(pacing.rankedPlayedToday) || 0 : 0;
  const remaining = Math.max(0, cap - played);
  if (remaining <= 0) {
    return { ok: false, remaining: 0, of: cap, reason: `Realistic Grind daily limit reached (${cap} ranked games/day).` };
  }
  return { ok: true, remaining, of: cap };
}

function recordRankedGame(pacing, currentDate) {
  if (!pacing) return;
  if (pacing.lastRankedDate !== currentDate) {
    pacing.lastRankedDate = currentDate;
    pacing.rankedPlayedToday = 0;
  }
  pacing.rankedPlayedToday++;
}

function unlockRealistic(pacing) {
  if (!pacing) return pacing;
  if (pacing.locked) pacing.unlockedFromRealistic = true;
  pacing.mode = "fast";
  pacing.locked = false;
  return pacing;
}

function setSpeedMultipliers(pacing, { mmrMultiplier, sixMansMultiplier } = {}) {
  if (!pacing) return { ok: false, why: "invalid" };
  if(mmrMultiplier!=null && Number(mmrMultiplier)!==1) return {ok:false,why:"rankedControlsMmr"};
  const nextSix = sixMansMultiplier != null ? Number(sixMansMultiplier) : pacing.sixMansMultiplier;
  if (pacing.locked && (nextSix > 1)) {
    return { ok: false, why: "locked", message: "Unlock Realistic Grind in Settings to raise multipliers above 1x." };
  }
  delete pacing.mmrMultiplier;
  if (Number.isFinite(nextSix) && nextSix >= 1 && nextSix <= 3) pacing.sixMansMultiplier = nextSix;
  return { ok: true };
}

function createStanding() {
  return {
    level: 1,
    peakLegacy: 1,
    points: 0,
    form: 65,
    buzz: 0,
    lastCompetitiveDate: null,
    formTag: "",
  };
}

function gainStanding(standing, { layer, points = 0, currentDate }) {
  const ceil = LAYER_CEILING[layer] || 2;
  standing.points = Math.max(0, (standing.points || 0) + points);
  if (currentDate) standing.lastCompetitiveDate = currentDate;
  standing.form = Math.min(100, (standing.form || 60) + Math.min(18, Math.round(points / 3)));
  const thresholds = [0, 0, 20, 65, 140, 240, 380, 560, 780];
  let nextLevel = standing.level;
  for (let lv = Math.max(2, standing.level); lv <= ceil; lv++) {
    if (standing.points >= thresholds[lv]) nextLevel = lv;
  }
  // A lower-tier activity (e.g. Ranked or G-Tier) can only raise up to its ceiling; NEVER demote a higher earned level!
  standing.level = Math.max(standing.level, Math.min(ceil, nextLevel));
  standing.peakLegacy = Math.max(standing.peakLegacy || 1, standing.level);
  return standing;
}

function applyDailyDecay(standing, { currentDate, age = 15, rankedRegionRank = null, sixRank = "E", hasClub = false }) {
  const idle = standing.lastCompetitiveDate ? Math.max(0, daysBetween(standing.lastCompetitiveDate, currentDate)) : 0;
  const rankedDemon = (rankedRegionRank != null && rankedRegionRank <= 50) || sixRank === "S";
  standing.buzz = Math.max(0, (standing.buzz || 0) - 1);

  if (rankedDemon) {
    standing.form = Math.max(82, standing.form || 82);
    standing.peakLegacy = Math.max(standing.peakLegacy, 4);
    standing.formTag = !hasClub && idle >= 14 ? "Still Got It / Ranked Demon" : "Ranked Demon";
    return standing;
  }

  if (idle >= 10) {
    const drop = idle >= 30 ? 2 : 1;
    standing.form = Math.max(20, (standing.form || 60) - drop);
  }

  if (!hasClub && standing.peakLegacy >= 5 && idle >= 21 && standing.form < 70) {
    standing.formTag = age >= 24 && idle >= 30 && standing.form < 60 ? "Washed?" : "Rusty / Needs Team";
  } else if (standing.form >= 85) {
    standing.formTag = "In Prime Form";
  } else {
    standing.formTag = "";
  }
  return standing;
}

function evaluateTeamPrestige({ stackSize = 0, gWins = 0, rebranded = false, dTierPlayed = false, regionalRank = 400, hasOrg = false }) {
  if (hasOrg) return TEAM_PRESTIGE[5];
  if (dTierPlayed && regionalRank <= 48) return TEAM_PRESTIGE[4];
  if (dTierPlayed || (rebranded && regionalRank <= 128)) return TEAM_PRESTIGE[3];
  if (rebranded) return TEAM_PRESTIGE[2];
  if (stackSize >= 3 && gWins >= 1) return TEAM_PRESTIGE[1];
  return TEAM_PRESTIGE[0];
}

/**
 * Realistic Evaluated Rating:
 * - Anchored against real pro & semi-pro peers at matching MMR (±100 MMR) so raw ranked MMR alone
 *   never overtakes proven RLCS veterans.
 * - Proven D/C/B/A-Tier results lift the anchor ceiling naturally (no artificial 72 hard cap for proven players).
 * - Selective potential spotting: ~35% of clubs notice hot streaks / debut G-Tier wins / hard carries and
 *   add +2..+4 OVR with a +10..+14 OVR ceiling.
 */
/** matches the scouts could see: Ranked, 6Mans and cups */
const gamesSeen = (r) =>
  (Number(r.rankedGamesPlayed) || 0) +
  (r.six?.totalPlayed ?? ((r.six?.wins || 0) + (r.six?.losses || 0))) +
  (r.cupGames ?? (r.archive || []).reduce((n, x) => n + (x.rounds?.length || 0), 0));

/**
 * The start strength of a career made since the scouts judge by film (r.scouting 2; r.hype 50 to 92, 0: "Unranked"). `base`:
 * what the results alone are worth. Somebody with a start of 60 who delivers stands about ten points over an unknown with the
 * same results, a 92 near his start. How much of it is left goes by r.hypeForm, -25 (nothing) to +6: whoever keeps losing is
 * judged by the results alone in the end. The name wears off a little with every match seen, too.
 */
function startLift(r, base, games) {
  const start = Number(r.hype) || 0;
  if (!start) return 0;
  const belief = Math.max(0, Math.min(1.15, 1 + (Number(r.hypeForm) || 0) / 25));
  const left = 1 - Math.min(0.45, games * 0.004);
  const most = start + Math.max(2, 13 - (start - 60) * 0.34); // a small name can grow past itself, a big one hardly
  const lift = Math.min(((start - 50) * 0.5 + 5) * left * belief, Math.max(3 * belief, most - base));
  // the fall ends 25 points under the start, or a little above what the results are worth: a name is never quite forgotten
  return Math.max(lift, Math.min(start - 25 - base, 8), 0);
}
/** a name big enough for the top clubs, and still believed in */
const isProdigy = (r) => Boolean(r && r.scouting === 2 && Number(r.hype) >= 87 && !r.club && (Number(r.hypeForm) || 0) > -8);

/**
 * The name somebody starts with ("a wonder of 88", chosen in the career setup, r.hype; 0: nobody has heard of them). Scouts
 * lean towards it until they have seen enough, and what they see moves it: form goes from -25 (the wonder loses everything) to +6.
 */
function hypeOf(r, games, base = 60) {
  if (r.scouting === 2) return startLift(r, base, games);
  const h = Number(r.hype) || 0;
  if (!h) return 0;
  const trust = Math.max(0.22, 0.5 - games * 0.0035);
  return Math.max(-10, Math.min(20, (h + (Number(r.hypeForm) || 0) - 50) * trust));
}
/**
 * a game was played: beating the people one should beat is nothing, losing to them costs a big name a lot
 * @param {number} mmr of the opponents or the own one
 * @param {any} seen what the scouts saw of it (film.js add): the chance one had, the own numbers
 */
function hypeGame(r, won, mmr = 0, seen = null) {
  if (!r || !Number(r.hype)) return;
  // what a name like that should have: 60 -> 1450, 75 -> 1750, 90 -> 2050
  const should = 1450 + (r.hype - 60) * 20;
  const short = Math.max(-1, Math.min(2, (should - (Number(mmr) || Number(r.mmr2) || Number(r.mmr) || should)) / 250));
  let d = won ? 0.35 - Math.max(0, short) * 0.12 : -(0.45 + Math.max(0, short) * 0.35);
  if (seen && r.scouting === 2) {
    // (as many won as lost against equals is no fall, where such a name belongs)
    const b = Number(seen.b) || 0;
    d = won ? (1 - seen.e) * 0.8 * (1 - Math.max(0, short) * 0.12) * (1 + Math.max(0, b) * 0.3) : -(seen.e * 0.8 + Math.max(0, short) * 0.3) * (b > 0 ? 1 - b * 0.5 : 1 - b * 0.4);
  }
  r.hypeForm = Math.round(Math.max(-25, Math.min(6, (Number(r.hypeForm) || 0) + d)) * 100) / 100;
}
/** what the scouts say about it, or null */
function hypeWord(r) {
  if (!Number(r.hype)) return null;
  const f = Number(r.hypeForm) || 0;
  return f <= -12 ? { de: "Der Hype ist vorbei. Die Scouts schauen genauer hin.", en: "The hype is over. The scouts look twice now." }
    : f <= -4 ? { de: "Der Hype kühlt ab nach den letzten Niederlagen.", en: "The hype is cooling after the last losses." }
      : r.hype >= 87 ? { de: "Die Top-Clubs beobachten dich genau.", en: "The top clubs are watching closely." }
        : { de: "Dein Name ist schon gefallen. Jetzt musst du liefern.", en: "Your name has come up already. Now you have to deliver." };
}

function evaluateForClub(r, clubKey, peers = []) {
  const rand = seeded(`${r.since || "2026"}:eval:${clubKey}`);
  const mmr2 = Number(r.mmr2) || Number(r.mmr) || 1400;
  const mmr1 = Number(r.mmr1) || 0;
  const mmr3 = Number(r.mmr3) || 0;
  const bestTeamMmr = Math.max(mmr2, mmr3 || mmr2);

  // Raw skill signal from MMR (1100 ~ 42 OVR, 1500 GC1 ~ 53 OVR, 1620 GC2 ~ 57 OVR, 1750 GC3 ~ 61 OVR, 2000 SSL ~ 69 OVR, 2250 SSL ~ 76 OVR)
  let raw = 42 + Math.max(0, bestTeamMmr - 1100) * 0.0285;
  if (mmr1 >= 1150) raw += Math.min(2.5, (mmr1 - 1150) / 140);

  // Stability, 6Mans, Grassroots & light capped training nudge (training helps slightly without cheesing!)
  const sixBonus = { E: 0, D: 0.5, C: 1.5, B: 3, A: 4.5, X: 5.5, S: 6.5 }[r.six?.rank || r.sixRank || "E"] || 0;
  const gBonus = Math.min(3.5, (r.gWins || 0) * 1.1);
  const stability = Math.min(2.5, Number(r.consistency) || 0);
  const trainNudge = Math.min(2.5, Math.max(0, Number(r.trainingEstBonus) || 0));
  let estimated = raw + sixBonus + gBonus + stability + trainNudge + Film.points(r);

  // Proven tournament record unlocks higher ceiling beyond pure ranked anchoring
  const provenTier = Number(r.provenTier) || 0; // 0=none, 1=D, 2=C, 3=B, 4=A(RLCS), 5=S
  const provenBonus = [0, 3, 6, 9, 13, 17][Math.min(5, provenTier)] || 0;

  // Realistic Peer Anchoring: compare to real pros/semi-pros around the same 2v2 MMR
  const nearPeers = (peers || []).filter((p) => p && Number.isFinite(p.mmr) && Number.isFinite(p.rating) && Math.abs(p.mmr - bestTeamMmr) <= 120);
  let peerAnchor = null;
  if (nearPeers.length) {
    const pros = nearPeers.filter((p) => p.rating >= 78);
    const semis = nearPeers.filter((p) => p.rating >= 62 && p.rating < 78);
    const avgPro = pros.length ? pros.reduce((s, p) => s + p.rating, 0) / pros.length : null;
    const avgSemi = semis.length ? semis.reduce((s, p) => s + p.rating, 0) / semis.length : null;
    // Unproven player sits realistically near semi-pros and clearly below established pros at matching MMR
    const unprovenCap = avgSemi != null ? avgSemi + 4 : avgPro != null ? avgPro - 9 : 76;
    peerAnchor = unprovenCap + provenBonus;
    estimated = Math.min(estimated + provenBonus * 0.45, peerAnchor);
  } else {
    estimated = Math.min(estimated + provenBonus * 0.45, 75 + provenBonus);
  }

  // Per-club / per-scout variance: wide disagreement (±5.5 OVR -> up to ~10 OVR spread!) when film is sparse,
  // tightening naturally as you build real 6Mans & tournament tape!
  const totalGames = gamesSeen(r);
  const spread = totalGames < 8 ? 5.5 : totalGames < 20 ? 4.0 : 2.8;
  const variance = Math.round((rand() * (spread * 2) - spread) * 10) / 10;
  estimated += hypeOf(r, totalGames, estimated);

  // Selective potential spotting: hot ranked streak, debut G-Tier win, or carry performance
  const qualifiesForPotential = (r.rankedStreak || 0) >= 5 || !!r.debutGWin || !!r.carryFlag;
  const spotsPotential = qualifiesForPotential && rand() < 0.38;
  const upsideBoost = spotsPotential ? 2 + Math.floor(rand() * 3) : 0; // +2..+4 OVR

  const ovr = Math.round(Math.max(35, Math.min(r.scouting === 2 ? 99 : 96, estimated + variance + upsideBoost)));
  const potentialCeiling = spotsPotential ? Math.min(99, ovr + 10 + Math.floor(rand() * 5)) : null;

  return {
    ovr,
    spotsPotential,
    upsideBoost,
    potentialCeiling,
    peerAnchor: peerAnchor != null ? Math.round(peerAnchor) : null,
  };
}

/**
 * Server invite / Recognition access gate by tournament tier:
 * - G-Tier, RLCS (A-Tier), and EWC (S-Tier) announcement servers are always open to view/join.
 * - D-Tier requires a formed stack or team.
 * - C-Tier requires D-Tier recognition (Bubble Prospect or D-Tier participation).
 * - B-Tier requires C-Tier recognition (RLCS Contender / Tier-2 Threat or C-Tier participation).
 */
function tierAccess(r, tier) {
  const t = String(tier || "G").toUpperCase();
  if (!r || t === "G" || t === "A" || t === "S") return { allowed: true, reason: "" };
  const hasClub = Boolean(r.club);
  if (hasClub) return { allowed: true, reason: "" };
  const stackReady = Boolean((r.stack && r.stack.length >= 2) || r.officialTeam);
  const lv = Number(r.standing?.level) || 1;
  const best = Number(r.bestTierIdx) || 0;
  if (t === "D") {
    if (stackReady || best >= 1) return { allowed: true, reason: "" };
    return { allowed: false, reason: "Locked — Form a 3-man stack or join a team before D-Tier organizers open server invites." };
  }
  if (t === "C") {
    if (lv >= 4 || best >= 1) return { allowed: true, reason: "" };
    return { allowed: false, reason: "Low Recognition — C-Tier organizers only invite proven D-Tier rosters (Bubble Prospect+)." };
  }
  if (t === "B") {
    if (lv >= 5 || best >= 2) return { allowed: true, reason: "" };
    return { allowed: false, reason: "Low Recognition — B-Tier organizers require C-Tier / RLCS Contender standing to join." };
  }
  return { allowed: true, reason: "" };
}

/** Generate 3 independent anonymous scout estimates ONLY once the player has match film (>= 3 games played) */
function buildScoutEvaluations(r, _clubList, peers = []) {
  if (!r) return [];
  const totalGames = gamesSeen(r);
  if (totalGames < 3 && !r.club && !r.wikiUnlocked) return [];
  if (!r.mmr2 && !r.mmr3 && !r.mmr) return [];

  const targets = [
    { id: "scout-1", name: "Scout 1" },
    { id: "scout-2", name: "Scout 2" },
    { id: "scout-3", name: "Scout 3" },
  ];
  return targets.map((t) => {
    const ev = evaluateForClub(r, t.id, peers);
    const index=targets.indexOf(t);
    const focus=["Ranked pace","6Mans consistency","Tournament readiness"][index];
    const sample=[r.rankedGamesPlayed||0,r.six?.totalPlayed||0,r.cupGames||0][index];
    const next=["Play ranked placements","Complete a 6Mans series","Submit a verified 3v3 series"][index];
    const confidence=sample>=12?"High":sample>=4?"Medium":"Low";
    return {club:t.name,...ev,focus,next,confidence};
  });
}

module.exports = {
  SCENE_LEVELS,
  TEAM_PRESTIGE,
  REALISTIC_DAILY_RANKED_CAP,
  createPacing,
  canPlayRanked,
  recordRankedGame,
  unlockRealistic,
  setSpeedMultipliers,
  createStanding,
  gainStanding,
  applyDailyDecay,
  evaluateTeamPrestige,
  evaluateForClub,
  hypeOf,
  hypeGame,
  hypeWord,
  gamesSeen,
  isProdigy,
  tierAccess,
  buildScoutEvaluations,
};
