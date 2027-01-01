// @ts-check
"use strict";

/**
 * ranked-tournaments/model.js (100% pure, deterministic, unit-testable):
 *  - Real-time hourly schedule strictly at XX:00:00 (synced to Host clock in Co-op/Multiplayer)
 *    with realistic RL mode clustering (consecutive 3v3/2v2 streaks AND 2v2/3v3/Heatseeker mixes)
 *  - Real Rocket League F2P season numbering (S24 -> S25 -> S26 -> S27...) synced to game date + Ranked season
 *  - Independent Tournament MMR & Rank math (completely detached from 1v1/2v2/3v3 Ranked MMR!)
 *  - Real colored Tournament Winner Titles (1 win = white / SSL glowing white; 3 wins at same rank = Lime / Red GC / Pink SSL!)
 *  - 32-team single-elimination bracket generator & simulator (R32/R16/QF Bo1, Semifinals/Grand Finals Bo3)
 *  - Fame/Recognition, Rare Creator Collabs, and Dominant SSL Org Interest evaluator
 */

const R = require("../ranked/rating");
const NAMES = require("./names");

const HOUR_MS = 60 * 60 * 1000;
const QUARTER_MS = 15 * 60 * 1000;

/** Supported Ranked Tournament modes */
const MODES = {
  "2v2": { id: "2v2", teamSize: 2, gameMode: "Soccar", heatseeker: false, label: { en: "2v2 Soccar", ru: "2v2 Обычный", de: "2v2 Soccar" } },
  "3v3": { id: "3v3", teamSize: 3, gameMode: "Soccar", heatseeker: false, label: { en: "3v3 Soccar", ru: "3v3 Обычный", de: "3v3 Soccar" } },
  "2v2_heatseeker": { id: "2v2_heatseeker", teamSize: 2, gameMode: "Heatseeker", heatseeker: true, label: { en: "2v2 Heatseeker", ru: "2v2 Heatseeker", de: "2v2 Heatseeker" } },
  "3v3_heatseeker": { id: "3v3_heatseeker", teamSize: 3, gameMode: "Heatseeker", heatseeker: true, label: { en: "3v3 Heatseeker", ru: "3v3 Heatseeker", de: "3v3 Heatseeker" } },
};

/** 5 rounds of a 32-team Rocket League Tournament: R32, R16, QF (Bo1), SF (Bo3), Grand Finals (Bo3) */
const ROUNDS = [
  { idx: 0, id: "r32", bestOf: 1, matches: 16, label: { en: "Round of 32", ru: "1/16 финала", de: "Runde der 32" }, short: "R32" },
  { idx: 1, id: "r16", bestOf: 1, matches: 8, label: { en: "Round of 16", ru: "1/8 финала", de: "Achtelfinale" }, short: "R16" },
  { idx: 2, id: "qf", bestOf: 1, matches: 4, label: { en: "Quarterfinals", ru: "Четвертьфинал", de: "Viertelfinale" }, short: "QF" },
  { idx: 3, id: "sf", bestOf: 3, matches: 2, label: { en: "Semifinals (Bo3)", ru: "Полуфинал (Bo3)", de: "Halbfinale (Bo3)" }, short: "SF" },
  { idx: 4, id: "gf", bestOf: 3, matches: 1, label: { en: "Grand Finals (Bo3)", ru: "Гранд-финал (Bo3)", de: "Finale (Bo3)" }, short: "FINALS" },
];

/** Rank family metadata for official Tournament Winner titles (matches titles/rewards.js LOOK keys!) */
const RANK_FAMILIES = [
  { family: "bronze", name: "BRONZE", display: { en: "Bronze", ru: "Бронза", de: "Bronze" }, minTier: 0, maxTier: 2, baseRank: 10, baseLook: "white", coloredLook: "lime", coloredHex: "#9BFF00", coloredGlow: "" },
  { family: "silver", name: "SILVER", display: { en: "Silver", ru: "Серебро", de: "Silber" }, minTier: 3, maxTier: 5, baseRank: 14, baseLook: "white", coloredLook: "lime", coloredHex: "#9BFF00", coloredGlow: "" },
  { family: "gold", name: "GOLD", display: { en: "Gold", ru: "Золото", de: "Gold" }, minTier: 6, maxTier: 8, baseRank: 18, baseLook: "white", coloredLook: "lime", coloredHex: "#9BFF00", coloredGlow: "" },
  { family: "platinum", name: "PLATINUM", display: { en: "Platinum", ru: "Платина", de: "Platin" }, minTier: 9, maxTier: 11, baseRank: 22, baseLook: "white", coloredLook: "lime", coloredHex: "#9BFF00", coloredGlow: "" },
  { family: "diamond", name: "DIAMOND", display: { en: "Diamond", ru: "Алмаз", de: "Diamant" }, minTier: 12, maxTier: 14, baseRank: 26, baseLook: "white", coloredLook: "lime", coloredHex: "#9BFF00", coloredGlow: "" },
  { family: "champion", name: "CHAMPION", display: { en: "Champion", ru: "Чемпион", de: "Champion" }, minTier: 15, maxTier: 17, baseRank: 32, baseLook: "white", coloredLook: "lime", coloredHex: "#9BFF00", coloredGlow: "" },
  { family: "gc", name: "GRAND CHAMPION", display: { en: "Grand Champion", ru: "Гранд-чемпион", de: "Grand Champion" }, minTier: 18, maxTier: 20, baseRank: 42, baseLook: "white", coloredLook: "red", coloredHex: "#FF2800", coloredGlow: "#FF2800" },
  { family: "ssl", name: "SUPERSONIC LEGEND", display: { en: "Supersonic Legend", ru: "Supersonic Legend", de: "Supersonic Legend" }, minTier: 21, maxTier: 21, baseRank: 52, baseLook: "ssl", coloredLook: "pink", coloredHex: "#FF8DDD", coloredGlow: "#FF8DDD" },
];

/** Deterministic 32-bit hash & seeded PRNG */
function hash32(str) {
  let h = 2166136261 >>> 0;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function makeRand(seedStr) {
  let a = hash32(seedStr) || 1;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------------ Rocket League Season Sync (S24 -> S25 -> S26 -> ...)

/** Known RL F2P season start dates (matches titles/dates.js + ranked/world.js S24 2026-12-14 end) */
const RL_F2P_STARTS = [
  "2020-09-23", "2020-12-09", "2021-04-07", "2021-08-11", "2021-11-17",
  "2022-03-09", "2022-06-15", "2022-09-07", "2022-12-07", "2023-03-08",
  "2023-06-07", "2023-09-06", "2023-12-06", "2024-03-06", "2024-06-05",
  "2024-09-04", "2024-12-04", "2025-03-14", "2025-06-18", "2025-09-17",
  "2025-12-10", "2026-03-11", "2026-06-17", "2026-09-16", "2026-12-14",
  "2027-04-01",
];

/** Compute real Rocket League F2P season number for an ISO date (e.g. Oct 2026 -> 24, Dec 2026 -> 25, Apr 2027 -> 26, ...) */
function rlSeasonForDate(isoDate) {
  const d = String(isoDate || "2026-10-01").slice(0, 10);
  if (d < RL_F2P_STARTS[0]) return 1;
  for (let i = RL_F2P_STARTS.length - 1; i >= 0; i--) {
    if (d >= RL_F2P_STARTS[i]) {
      const baseSeason = i + 1;
      if (i < RL_F2P_STARTS.length - 1) return baseSeason;
      // After 2027-04-01 (S26), 1 season every 3 months (Apr, Jul, Oct, Jan)
      const [y0, m0] = RL_F2P_STARTS[i].split("-").map(Number);
      const [y1, m1] = d.split("-").map(Number);
      const months = Math.max(0, (y1 - y0) * 12 + (m1 - m0));
      return baseSeason + Math.floor(months / 3);
    }
  }
  return 24;
}

/**
 * Unified game-season number synced to BOTH the career's date AND manual Ranked season advances.
 * Example: Career starts Oct 2026 (S24) with rankedSeason=1 -> S24.
 * When career reaches Apr 2027 OR user advances Ranked season twice (rankedSeason=3) -> S26!
 */
function resolveSeasonNumber({ currentDate, startDate, rankedSeasonN }) {
  const byDate = rlSeasonForDate(currentDate || startDate || "2026-10-01");
  if (!startDate) return byDate;
  const startBase = rlSeasonForDate(startDate);
  const rk = Math.max(1, Math.round(Number(rankedSeasonN) || 1));
  const byRanked = startBase + (rk - 1);
  return Math.max(byDate, byRanked);
}

/**
 * A text of a tournament with the season as it was called then ({ no, tag }, ranked's seasonThen): "S15 GRAND CHAMPION
 * TOURNAMENT WINNER" of a career in RLCS History becomes "S1 ...". The save keeps the number it counts with (season), so
 * no two seasons mix; only what is shown goes through here.
 * @param {any} text a string, or one in every language @param {number} season @param {{ no: number, tag: string }} then
 */
function calledThen(text, season, then) {
  if (text && typeof text === "object") return Object.fromEntries(Object.entries(text).map(([k, v]) => [k, calledThen(v, season, then)]));
  if (typeof text !== "string") return text;
  return text.replace(new RegExp(`\\bS${season}\\b`), then.tag).replace(new RegExp(`\\b(Season|Saison) ${season}\\b`), `$1 ${then.no}`);
}

// ------------------------------------------------------------------ Strict XX:00 Hourly Schedule (Host-Clock Relative)

function intervalMsOf(scheduleMode) {
  return scheduleMode === "15min" ? QUARTER_MS : HOUR_MS;
}

/** Ceil epoch ms strictly to local/Host XX:00:00 (or :00/:15/:30/:45 in fast mode), handling half-hour timezones cleanly */
function nextSlotStartMs(nowMs, scheduleMode = "hourly", tzOffsetMinutes = null) {
  const step = intervalMsOf(scheduleMode);
  const offsetMs = tzOffsetMinutes != null ? Number(tzOffsetMinutes) * 60000 : 0;
  const shifted = nowMs - offsetMs;
  const floor = Math.floor(shifted / step) * step;
  const nextShifted = floor === shifted ? floor : floor + step;
  return nextShifted + offsetMs;
}

/** Canonical UTC slot ID so Host and Guest across different timezones ALWAYS match the exact same tournament slot */
function slotIdOf(startsAtMs, scheduleMode = "hourly") {
  const d = new Date(startsAtMs);
  const pad = (n) => String(n).padStart(2, "0");
  const base = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}Z`;
  return scheduleMode === "15min" ? `${base}:15m` : base;
}

/**
 * Deterministic Rocket League-style mode picker for a given slot index:
 * Realistic distribution:
 *   - ~42% 3v3 Soccar (sometimes 2-3 consecutive 3v3s in a row via block-pattern!)
 *   - ~36% 2v2 Soccar (sometimes back-to-back 2v2s or alternating 2v2/3v3)
 *   - ~22% Heatseeker (split ~60% 2v2 Heatseeker, ~40% 3v3 Heatseeker; never 3 Heatseekers in a row)
 */
const SCHEDULE_PATTERNS = [
  ["3v3", "3v3", "2v2", "3v3_heatseeker"],
  ["2v2", "3v3", "2v2_heatseeker", "3v3"],
  ["3v3", "3v3", "3v3", "2v2"],
  ["2v2", "2v2", "3v3", "2v2_heatseeker"],
  ["2v2", "3v3", "2v2", "3v3_heatseeker"],
  ["3v3", "2v2_heatseeker", "3v3", "2v2"],
];

function modeForSlot(startsAtMs, scheduleSeed = "rl-tourney-v1", scheduleMode = "hourly") {
  const step = intervalMsOf(scheduleMode);
  const slotIdx = Math.floor(startsAtMs / step);
  const blockIdx = Math.floor(slotIdx / 4);
  const posInBlock = ((slotIdx % 4) + 4) % 4;
  const h = hash32(`${scheduleSeed}:blk:${blockIdx}`);
  const pat = SCHEDULE_PATTERNS[h % SCHEDULE_PATTERNS.length];
  const modeId = pat[posInBlock] || "3v3";
  return MODES[modeId] || MODES["3v3"];
}

/** Format HH:MM clock label from epoch ms (in local/host timezone or offset) */
function formatClockHM(epochMs, tzOffsetMinutes = null) {
  const d = tzOffsetMinutes != null
    ? new Date(epochMs - tzOffsetMinutes * 60000)
    : new Date(epochMs);
  const hh = tzOffsetMinutes != null ? d.getUTCHours() : d.getHours();
  const mm = tzOffsetMinutes != null ? d.getUTCMinutes() : d.getMinutes();
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

/**
 * Compute the live schedule: current upcoming slot (starts at next XX:00) + next 2 upcoming slots!
 * If nowMs is within the first 2 minutes past XX:00 and user wasn't registered, still exposes the next upcoming slot,
 * while if user IS registered for that slot at XX:00+, `readyToStart` is true!
 */
function buildSchedule(nowMs, opts = {}) {
  const scheduleMode = opts.scheduleMode === "15min" ? "15min" : "hourly";
  const step = intervalMsOf(scheduleMode);
  const seed = opts.seed || "rl-tourney-v1";
  const tzOffset = opts.tzOffsetMinutes != null ? Number(opts.tzOffsetMinutes) : null;
  const firstStart = nextSlotStartMs(nowMs, scheduleMode, tzOffset);

  const makeEntry = (startsAtMs, offsetIdx) => {
    const mode = modeForSlot(startsAtMs, seed, scheduleMode);
    const msUntil = Math.max(0, startsAtMs - nowMs);
    return {
      slotId: slotIdOf(startsAtMs, scheduleMode),
      startsAtMs,
      clock: formatClockHM(startsAtMs, tzOffset),
      msUntil,
      secondsUntil: Math.ceil(msUntil / 1000),
      minutesUntil: Math.ceil(msUntil / 60000),
      modeId: mode.id,
      teamSize: mode.teamSize,
      gameMode: mode.gameMode,
      heatseeker: mode.heatseeker,
      label: mode.label,
      offsetIdx,
    };
  };

  return {
    nowMs,
    scheduleMode,
    current: makeEntry(firstStart, 0),
    upcoming: [makeEntry(firstStart + step, 1), makeEntry(firstStart + step * 2, 2)],
  };
}

// ------------------------------------------------------------------ Independent Tournament MMR & Rank

/** Rank family lookup from tier index (0..21) */
function familyOfTier(tierIdx) {
  const t = R.clamp(Math.round(Number(tierIdx) || 0), 0, R.SSL);
  return RANK_FAMILIES.find((f) => t >= f.minTier && t <= f.maxTier) || RANK_FAMILIES[0];
}

/** Tournament Rank from independent Tournament MMR (uses team bounds like real RL) */
function tourneyRankOf(mmr) {
  const r = R.rankOf(mmr, 2);
  const fam = familyOfTier(r.i);
  return { ...r, family: fam.family, familyMeta: fam };
}

/**
 * Tournament MMR update after ONE bracket match (independent of 1v1/2v2/3v3 Ranked MMR!).
 * Real Rocket League tournaments move ~±20-23 MMR per match (so winning a 5-round tourney = +100..+120 MMR,
 * allowing a GC2/GC3 Ranked player to climb straight into SSL Tournament Rank!).
 */
function tourneyMmrDelta(teamMmr, oppMmr, won, uncertainty = 0.25) {
  const e = R.expected(teamMmr, oppMmr, 2);
  const k = 42 * (1 + 0.45 * R.clamp(Number(uncertainty) || 0, 0, 1));
  const raw = Math.round(k * ((won ? 1 : 0) - e));
  if (raw === 0) return won ? 1 : -1;
  return R.clamp(raw, -38, 38);
}

/** Soft reset Tournament MMR on season transition (just like real RL) */
function softResetTourneyMmr(mmr) {
  return R.softReset(mmr, 2, "compact");
}

// ------------------------------------------------------------------ Colored Season Tournament Winner Titles

/**
 * Evaluate earned title(s) when a player wins a Ranked Tournament in `seasonNum` at `tierIdx`.
 * Real Rocket League rules:
 *  - 1st win at that Rank Family in season S{n}:
 *      Bronze..GC -> White ("S26 GRAND CHAMPION TOURNAMENT WINNER")
 *      SSL        -> Bright White Glowing ("S26 SUPERSONIC LEGEND TOURNAMENT WINNER")
 *  - 3rd win at that Rank Family in season S{n}:
 *      Bronze..Champion -> Lime Green ("S26 CHAMPION TOURNAMENT WINNER", look: "lime")
 *      Grand Champion   -> Red Glowing ("S26 GRAND CHAMPION TOURNAMENT WINNER", look: "red")
 *      Supersonic Legend-> Pink Glowing ("S26 SUPERSONIC LEGEND TOURNAMENT WINNER", look: "pink")
 */
function tournamentTitleForWin({ seasonNum, tierIdx, winsAtFamilyInSeason }) {
  const s = Math.max(1, Math.round(Number(seasonNum) || 24));
  const fam = familyOfTier(tierIdx);
  const wins = Math.max(1, Math.round(Number(winsAtFamilyInSeason) || 1));
  const unlocked = [];
  const baseText = `S${s} ${fam.name} TOURNAMENT WINNER`;

  if (wins >= 1) {
    unlocked.push({
      code: `rtour:${s}:${fam.family}:1`,
      text: baseText,
      look: fam.baseLook,
      rank: fam.baseRank,
      colored: false,
      family: fam.family,
      season: s,
      winsRequired: 1,
      src: {
        en: `Won a Season ${s} ${fam.display.en} Ranked Tournament`,
        ru: `Победа в Ранкед-турнире S${s} (${fam.display.ru})`,
        de: `Saison ${s} ${fam.display.de} Ranked-Turnier gewonnen`,
      },
    });
  }
  if (wins >= 3) {
    unlocked.push({
      code: `rtour:${s}:${fam.family}:3`,
      text: baseText,
      look: fam.coloredLook,
      rank: fam.baseRank + 4,
      colored: true,
      family: fam.family,
      season: s,
      winsRequired: 3,
      src: {
        en: `Won 3 Season ${s} ${fam.display.en} Ranked Tournaments (Colored Title!)`,
        ru: `3 победы в Ранкед-турнире S${s} (${fam.display.ru}) — цветной титул!`,
        de: `3 Siege im Saison ${s} ${fam.display.de} Ranked-Turnier (Farbiger Titel!)`,
      },
    });
  }
  return unlocked;
}

/** Preview of what titles the player can unlock at their current Tournament Rank in `seasonNum` */
function seasonTitleProgress({ seasonNum, tierIdx, winsByFamily = {} }) {
  const s = Math.max(1, Math.round(Number(seasonNum) || 24));
  const fam = familyOfTier(tierIdx);
  const wins = Math.max(0, Number(winsByFamily[fam.family]) || 0);
  const text = `S${s} ${fam.name} TOURNAMENT WINNER`;
  return {
    season: s,
    family: fam.family,
    familyDisplay: fam.display,
    wins,
    text,
    baseUnlocked: wins >= 1,
    coloredUnlocked: wins >= 3,
    baseLook: fam.baseLook,
    coloredLook: fam.coloredLook,
    coloredHex: fam.coloredHex,
    coloredGlow: fam.coloredGlow,
  };
}

// ------------------------------------------------------------------ 32-Team Bracket Generator & Simulator

const TEAM_ADJ = [
  "Boosted", "Aerial", "Flip", "Ceiling", "Turbo", "Supersonic", "Backboard", "Musty",
  "DoubleTap", "Shadow", "Kickoff", "Demo", "Pinch", "WaveDash", "Flick", "Apex",
  "Neon", "Hyper", "Phantom", "Orbit", "Pulse", "Vortex", "Nova", "Solar",
  "Velocity", "Drift", "Clutch", "ZeroSec", "Overtime", "GoldRush", "Frost", "Titan",
];

/**
 * How far somebody's real skill lies from the tournament they are in: most belong there, one in five is better than the lobby
 * (plays few tournaments), some got lucky once and are in over their head.
 */
function skew(rand) {
  const r = rand();
  return r < 0.65 ? (rand() - 0.5) * 120 : r < 0.85 ? 110 + rand() * 230 : -(90 + rand() * 130);
}
/** pros in a bracket at most: hardly any below GC2, a good part of it in SSL */
const prosIn = (mmr, rand) => (mmr >= 1860 ? 14 + Math.floor(rand() * 11) : mmr >= 1715 ? 6 + Math.floor(rand() * 7) : mmr >= 1575 ? 2 + Math.floor(rand() * 3) : mmr >= 1435 ? 1 + Math.floor(rand() * 2) : 0);

/**
 * Build a 32-team Ranked Tournament bracket!
 * Supports:
 *  - User's team (solo with matched random/pro teammates OR Co-op party with friends on same team)
 *  - Independent Co-op / Multiplayer friends registered in the SAME tournament as SEPARATE teams (so you can play AGAINST them!)
 *  - Realistic Pro & Creator cameos matching the Tournament MMR band
 */
function generateBracket({
  slotId,
  mode,
  userTeam,
  rivalHumanTeams = [],
  poolPlayers = [],
  targetMmr = 1450,
  seed = "",
}) {
  const rand = makeRand(`bracket:${slotId}:${mode.id}:${seed}`);
  const teamSize = mode.teamSize || 3;
  const usedKeys = new Set();

  const markPlayers = (players) => {
    for (const p of players || []) {
      if (p && p.key) usedKeys.add(String(p.key));
      if (p && p.name) usedKeys.add("n:" + String(p.name).toLowerCase());
    }
  };
  markPlayers(userTeam.players);
  for (const rt of rivalHumanTeams) markPlayers(rt.players);

  // Filter pool players near targetMmr (±180 for tight tournament rank matching)
  const avail = (poolPlayers || [])
    .filter((p) => p && p.name && !usedKeys.has(String(p.key || "")) && !usedKeys.has("n:" + String(p.name).toLowerCase()))
    .map((p) => ({ ...p, dist: Math.abs((Number(p.tournMmr ?? p.mmr) || targetMmr) - targetMmr) }))
    .sort((a, b) => a.dist - b.dist);

  let prosPlaced = 0;
  let creatorsPlaced = 0;
  const maxPros = prosIn(targetMmr, rand);
  // at the very top everybody meets everybody: 1860 and 2500 are the same tournament
  const open = targetMmr >= 1860;
  const reach = open ? Infinity : 260;
  // the best are not the same four every day: near and far are shuffled a little
  for (const p of avail) p.dist = p.dist * (open ? 0.25 : 1) + rand() * (open ? 320 : 60);
  avail.sort((a, b) => a.dist - b.dist);
  const maxCreators = targetMmr >= 1100 ? 2 : 1;

  const pickMember = (idx, want = null) => {
    for (let i = 0; i < avail.length; i++) {
      const c = avail[i];
      if (want && !want(c)) continue;
      if (c.dist > reach) break; // Never seed Bronze-Platinum brackets with distant SSL randoms!
      if (c.isPro && prosPlaced >= maxPros) continue;
      if (c.isCreator && creatorsPlaced >= maxCreators) continue;
      avail.splice(i, 1);
      if (c.isPro) prosPlaced++;
      if (c.isCreator) creatorsPlaced++;
      return {
        key: c.key || `ai:${idx}`,
        kind: c.kind || (c.isPro ? "p" : c.isCreator ? "c" : "r"),
        id: c.id ?? (3000000 + idx),
        name: c.name,
        mmr: Math.round(Number(c.tournMmr ?? c.mmr) || targetMmr),
        // how good they really are: their ranked MMR, whatever they reached in tournaments
        ...(Number(c.real) ? { real: Math.round(Number(c.real)) } : {}),
        ...(c.club != null ? { club: c.club, tag: c.tag } : {}),
        isPro: !!c.isPro,
        isCreator: !!c.isCreator,
        isHuman: false,
      };
    }
    if (want) return null;
    const mmr = Math.round(R.clamp(targetMmr + (rand() - 0.5) * 140, 180, 2600));
    const real = Math.round(R.clamp(mmr + skew(rand), 180, 2600));
    const genName = `${TEAM_ADJ[Math.floor(rand() * TEAM_ADJ.length)]}${Math.floor(10 + rand() * 89)}`;
    return { key: `g:${slotId}:${idx}`, kind: "r", id: 3500000 + idx, name: genName, mmr, real, isPro: false, isCreator: false, isHuman: false };
  };

  // Fill remaining seats on userTeam if user registered solo or with 1 friend in 3v3
  const filledUserPlayers = [...(userTeam.players || [])];
  let genSeq = 1;
  const usedNames = new Set();
  while (filledUserPlayers.length < teamSize) {
    filledUserPlayers.push(pickMember(genSeq++));
  }
  const finalUserTeam = {
    id: "t0",
    seed: 1,
    name: userTeam.name || NAMES.auto(rand, usedNames),
    isUser: true,
    isHuman: true,
    humanPids: filledUserPlayers.filter((p) => p.isHuman && p.id != null).map((p) => p.id),
    players: filledUserPlayers,
    mmr: Math.round(R.avg(filledUserPlayers.map((p) => p.mmr || targetMmr))),
  };

  const teams = [finalUserTeam];
  if (userTeam.name) usedNames.add(String(userTeam.name).toLowerCase());

  // Add independent Co-op / Multiplayer friend teams (placed in opposite bracket halves so a Grand Finals showdown is possible!)
  for (let rIdx = 0; rIdx < rivalHumanTeams.length && teams.length < 32; rIdx++) {
    const rt = rivalHumanTeams[rIdx];
    const pls = [...(rt.players || [])];
    while (pls.length < teamSize) pls.push(pickMember(genSeq++));
    teams.push({
      id: `th${rIdx + 1}`,
      seed: teams.length + 1,
      name: rt.name || NAMES.stack(rand, usedNames),
      isUser: false,
      isHuman: true,
      ownerPeerId: rt.ownerPeerId || null,
      ownerPid: rt.ownerPid ?? null,
      humanPids: pls.filter((p) => p.isHuman && p.id != null).map((p) => p.id),
      players: pls,
      mmr: Math.round(R.avg(pls.map((p) => p.mmr || targetMmr))),
    });
  }

  // Fill remaining teams up to 32
  while (teams.length < 32) {
    const pls = [];
    for (let k = 0; k < teamSize; k++) {
      // a pro brings a club mate more often than not
      const pro = pls.find((p) => p.isPro && p.club != null);
      const mate = pro && rand() < 0.6 ? pickMember(genSeq, (c) => c.isPro && c.club === pro.club) : null;
      pls.push(mate || pickMember(genSeq));
      genSeq++;
    }
    const tags = pls.filter((p) => p.club != null).map((p) => p.club);
    const same = pls.find((p) => p.tag && tags.filter((x) => x === p.club).length >= 2);
    teams.push({
      id: `t${teams.length}`,
      seed: teams.length + 1,
      name: same ? NAMES.club(same.tag, rand, usedNames) : rand() < NAMES.together(teamSize, targetMmr) ? NAMES.stack(rand, usedNames) : NAMES.auto(rand, usedNames),
      isUser: false,
      isHuman: false,
      humanPids: [],
      players: pls,
      mmr: Math.round(R.avg(pls.map((p) => p.mmr || targetMmr))),
    });
  }

  // Spread teams across 32 bracket slots: user at slot 0; rival human teams spread into slots 16, 8, 24, 4...
  const slots = new Array(32).fill(null);
  slots[0] = teams[0];
  const rivalSlots = [16, 8, 24, 4, 20, 12, 28, 2, 18];
  let rsIdx = 0;
  const aiTeams = [];
  for (let i = 1; i < teams.length; i++) {
    if (teams[i].isHuman && rsIdx < rivalSlots.length) {
      slots[rivalSlots[rsIdx++]] = teams[i];
    } else {
      aiTeams.push(teams[i]);
    }
  }
  // Shuffle AI teams deterministically
  for (let i = aiTeams.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [aiTeams[i], aiTeams[j]] = [aiTeams[j], aiTeams[i]];
  }
  let aiPtr = 0;
  for (let i = 0; i < 32; i++) {
    if (!slots[i]) slots[i] = aiTeams[aiPtr++];
    slots[i].bracketSlot = i;
  }

  // Build Round 0 (16 matches) + empty rounds 1..4
  const rounds = ROUNDS.map((rDef) => {
    const matches = [];
    for (let m = 0; m < rDef.matches; m++) {
      matches.push({
        id: `${rDef.id}_m${m}`,
        round: rDef.idx,
        index: m,
        bestOf: rDef.bestOf,
        aId: rDef.idx === 0 ? slots[m * 2].id : null,
        bId: rDef.idx === 0 ? slots[m * 2 + 1].id : null,
        aWins: 0,
        bWins: 0,
        games: [], // [{ a, b, ot }]
        winnerId: null,
        done: false,
      });
    }
    return matches;
  });

  return {
    slotId,
    modeId: mode.id,
    teamSize,
    gameMode: mode.gameMode,
    heatseeker: mode.heatseeker,
    targetMmr: Math.round(targetMmr),
    rankInfo: tourneyRankOf(targetMmr),
    round: 0, // 0..4 (or 5 = complete)
    status: "active", // "active" | "done"
    teams: Object.fromEntries(slots.map((t) => [t.id, t])),
    rounds,
    userTeamId: "t0",
    userEliminated: false,
    userWon: false,
    userFinish: null, // "CHAMPION" | "FINALS" | "TOP 4" | "TOP 8" | "TOP 16" | "TOP 32"
    mapLosses: 0,
    goalDiffTotal: 0,
    gamesPlayed: 0,
    beatenStars: [], // [{ kind: "p"|"c", id, name, round }]
    mmrDeltaTotal: 0,
  };
}

/** Simulate a single game between two teams (soccar or heatseeker) */
function simSingleGame(teamA, teamB, heatseeker, rand) {
  const pA = R.expected(teamA.mmr, teamB.mmr, 2);
  const aWon = rand() < pA;
  if (heatseeker) {
    const loserGoals = Math.floor(rand() * 7); // First to 7
    return aWon ? { a: 7, b: loserGoals, ot: false } : { a: loserGoals, b: 7, ot: false };
  }
  const margin = rand() < 0.45 ? 1 : rand() < 0.8 ? 2 : 3 + Math.floor(rand() * 2);
  const loserGoals = Math.floor(rand() * 4);
  const ot = margin === 1 && rand() < 0.25;
  return aWon ? { a: loserGoals + margin, b: loserGoals, ot } : { a: loserGoals, b: loserGoals + margin, ot };
}

/** Simulate a full Bo1 or Bo3 match between AI teams */
function simBracketMatch(match, teamsMap, heatseeker, rand) {
  if (match.done || !match.aId || !match.bId) return;
  const need = Math.ceil(match.bestOf / 2);
  const tA = teamsMap[match.aId];
  const tB = teamsMap[match.bId];
  while (match.aWins < need && match.bWins < need) {
    const g = simSingleGame(tA, tB, heatseeker, rand);
    match.games.push(g);
    if (g.a > g.b) match.aWins++;
    else match.bWins++;
  }
  match.winnerId = match.aWins >= need ? match.aId : match.bId;
  match.done = true;
}

/** Find the user's current active match in the bracket (or null if eliminated / done) */
function findUserMatch(bracket) {
  if (!bracket || bracket.status !== "active" || bracket.userEliminated) return null;
  const rMatches = bracket.rounds[bracket.round] || [];
  return rMatches.find((m) => !m.done && (m.aId === bracket.userTeamId || m.bId === bracket.userTeamId)) || null;
}

/** Record one game result for a match (supports Bo1 and Bo3!), propagate winners, and advance rounds when complete */
function recordGameResult(bracket, matchId, { aGoals, bGoals, ot = false }, seedSalt = "") {
  if (!bracket || bracket.status !== "active") return { ok: false, error: "inactive" };
  const rMatches = bracket.rounds[bracket.round] || [];
  const match = rMatches.find((m) => m.id === matchId);
  if (!match || match.done) return { ok: false, error: "match-not-found" };

  let aG = Math.max(0, Math.round(Number(aGoals) || 0));
  let bG = Math.max(0, Math.round(Number(bGoals) || 0));
  let usedOt = !!ot;
  if (aG === bG) {
    // Rocket League has no ties — resolve equal scores via deterministic OT goal!
    const tieRand = makeRand(`ot:${bracket.slotId}:${matchId}:${match.games.length}:${seedSalt}`);
    if (tieRand() < 0.5) aG++;
    else bG++;
    usedOt = true;
  }
  const aWonGame = aG > bG;
  match.games.push({ a: aG, b: bG, ot: usedOt });
  if (aWonGame) match.aWins++;
  else match.bWins++;

  const userIsA = match.aId === bracket.userTeamId;
  const userIsB = match.bId === bracket.userTeamId;
  if (userIsA || userIsB) {
    const uGoals = userIsA ? aG : bG;
    const oGoals = userIsA ? bG : aG;
    const uWonGame = uGoals > oGoals;
    bracket.gamesPlayed++;
    bracket.goalDiffTotal += uGoals - oGoals;
    if (!uWonGame) bracket.mapLosses++;
  }

  const need = Math.ceil(match.bestOf / 2);
  let seriesFinished = false;
  let userWonSeries = false;
  let oppTeam = null;

  if (match.aWins >= need || match.bWins >= need) {
    seriesFinished = true;
    match.winnerId = match.aWins >= need ? match.aId : match.bId;
    match.done = true;

    if (userIsA || userIsB) {
      userWonSeries = match.winnerId === bracket.userTeamId;
      oppTeam = bracket.teams[userIsA ? match.bId : match.aId];
      if (userWonSeries && oppTeam) {
        for (const p of oppTeam.players || []) {
          if (p.isPro || p.isCreator) {
            bracket.beatenStars.push({ kind: p.isCreator ? "c" : "p", id: p.id, name: p.name, round: bracket.round });
          }
        }
      }
      if (!userWonSeries) {
        bracket.userEliminated = true;
        bracket.userFinish = ["TOP 32", "TOP 16", "TOP 8", "TOP 4", "FINALS"][bracket.round] || "TOP 32";
      } else if (bracket.round === ROUNDS.length - 1) {
        bracket.userWon = true;
        bracket.userFinish = "CHAMPION";
      }
    }

    // Simulate all other unfinished matches in this round and propagate to next round
    const rand = makeRand(`sim:${bracket.slotId}:r${bracket.round}:${seedSalt}`);
    for (const other of rMatches) {
      if (!other.done) simBracketMatch(other, bracket.teams, bracket.heatseeker, rand);
    }

    if (bracket.round < ROUNDS.length - 1) {
      const nextMatches = bracket.rounds[bracket.round + 1];
      for (let i = 0; i < rMatches.length; i++) {
        const dest = nextMatches[Math.floor(i / 2)];
        if (i % 2 === 0) dest.aId = rMatches[i].winnerId;
        else dest.bId = rMatches[i].winnerId;
      }
      if (bracket.userEliminated) {
        // Finish simulating rest of bracket so full 32-team results are visible!
        for (let r = bracket.round + 1; r < ROUNDS.length; r++) {
          for (const m of bracket.rounds[r]) simBracketMatch(m, bracket.teams, bracket.heatseeker, rand);
          if (r < ROUNDS.length - 1) {
            for (let i = 0; i < bracket.rounds[r].length; i++) {
              const dest = bracket.rounds[r + 1][Math.floor(i / 2)];
              if (i % 2 === 0) dest.aId = bracket.rounds[r][i].winnerId;
              else dest.bId = bracket.rounds[r][i].winnerId;
            }
          }
        }
        bracket.round = ROUNDS.length;
        bracket.status = "done";
      } else {
        bracket.round++;
      }
    } else {
      bracket.round = ROUNDS.length;
      bracket.status = "done";
    }
  }

  return {
    ok: true,
    seriesFinished,
    userWonSeries,
    oppTeam,
    tournamentDone: bracket.status === "done",
    userWonTournament: bracket.userWon,
    finish: bracket.userFinish,
  };
}

// ------------------------------------------------------------------ Fame, Rare Collabs & Dominant SSL Org Interest

/**
 * Evaluate post-tournament fame, rare pro/creator reactions, VERY rare creator collab invite,
 * and dominant SSL org scouting interest.
 */
function evaluateTournamentFallout({
  bracket,
  seasonSslWins = 0,
  seasonSslDominantWins = 0,
  daysSinceLastCollab = 999,
  daysSinceLastOrgInterest = 999,
  rand,
}) {
  const r = typeof rand === "function" ? rand : Math.random;
  const tierIdx = bracket.rankInfo?.i ?? 0;
  const isSsl = tierIdx >= R.SSL;
  const isGcPlus = tierIdx >= R.GC1;

  // 1) Modest fame & recognition from beating known Pros / Creators + winning deep rounds
  let followerGain = 0;
  let recognitionGain = 0;
  const beatenPros = (bracket.beatenStars || []).filter((s) => s.kind === "p");
  const beatenCreators = (bracket.beatenStars || []).filter((s) => s.kind === "c");

  for (const star of beatenPros) {
    followerGain += 25 + star.round * 22;
    recognitionGain += star.round >= 3 ? 2 : 1;
  }
  for (const star of beatenCreators) {
    followerGain += 35 + star.round * 28;
    recognitionGain += 1;
  }
  if (bracket.userWon) {
    followerGain += isSsl ? 220 : isGcPlus ? 85 : 25;
    recognitionGain += isSsl ? 4 : isGcPlus ? 2 : 0;
  }

  // 2) Dominant SSL check ("без шансов выносишь SSL-турниры")
  const avgGoalDiff = bracket.gamesPlayed > 0 ? bracket.goalDiffTotal / bracket.gamesPlayed : 0;
  const dominantSslWin = !!(bracket.userWon && isSsl && (bracket.mapLosses === 0 || avgGoalDiff >= 2.5));

  // 3) Rare pro respect post (~12% ONLY if you beat a Pro in QF/SF/Finals!)
  let proMention = null;
  const deepPro = beatenPros.find((p) => p.round >= 2);
  if (deepPro && r() < 0.12) {
    proMention = { name: deepPro.name, round: deepPro.round };
  }

  // 4) VERY RARE Creator Collab Invite (~5% ONLY if you beat a Creator in SF/Finals + 45d cooldown!)
  let collabOffer = null;
  const deepCreator = beatenCreators.find((c) => c.round >= 3);
  if (deepCreator && daysSinceLastCollab >= 45 && r() < 0.05) {
    collabOffer = {
      creatorId: deepCreator.id,
      creatorName: deepCreator.name,
      kind: bracket.heatseeker ? "heatseeker_challenge" : "tourney_duo_video",
      rewardFollowers: 450 + Math.round(r() * 450),
      rewardCash: 900 + Math.round(r() * 1100),
    };
  }

  // 5) Org Scouting Interest (ONLY after dominant SSL runs: 2+ dominant SSL wins or 3+ SSL wins this season, 30d cooldown!)
  const nextDom = seasonSslDominantWins + (dominantSslWin ? 1 : 0);
  const nextSsl = seasonSslWins + (bracket.userWon && isSsl ? 1 : 0);
  const orgInterest = !!(
    bracket.userWon &&
    isSsl &&
    daysSinceLastOrgInterest >= 30 &&
    (nextDom >= 2 || nextSsl >= 3)
  );

  return {
    followerGain,
    recognitionGain,
    dominantSslWin,
    proMention,
    collabOffer,
    orgInterest,
  };
}

module.exports = {
  HOUR_MS,
  QUARTER_MS,
  MODES,
  ROUNDS,
  RANK_FAMILIES,
  hash32,
  makeRand,
  rlSeasonForDate,
  resolveSeasonNumber,
  calledThen,
  intervalMsOf,
  nextSlotStartMs,
  skew,
  prosIn,
  NAMES,
  slotIdOf,
  modeForSlot,
  formatClockHM,
  buildSchedule,
  familyOfTier,
  tourneyRankOf,
  tourneyMmrDelta,
  softResetTourneyMmr,
  tournamentTitleForWin,
  seasonTitleProgress,
  generateBracket,
  simSingleGame,
  findUserMatch,
  recordGameResult,
  evaluateTournamentFallout,
};
