// @ts-check
"use strict";

/**
 * Pure domain models for legacy-pro-arc:
 * Hype Cycle, Public Guarantees, Accurate All-Time GOAT Index, Playstyle Synergy & Retraining,
 * Declinable Off-Season Festivals (Playable in RL + Sim), Scene Influence, School/Uni Balance,
 * The Last Dance & Unretirement.
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ UFC-Style Hype Cycle
const HYPE_STYLES = {
  cold_killer: {
    id: "cold_killer",
    hypeAdd: 22,
    backfire: false,
    relDelta: -2,
    label: { en: "Cold Killer", ru: "Холодный киллер", de: "Eiskalter Killer" },
  },
  cocky_trash: {
    id: "cocky_trash",
    hypeAdd: 40,
    backfire: true,
    relDelta: -12,
    label: { en: "Cocky Trash-Talker", ru: "Дерзкий трэштокер", de: "Frecher Trashtalker" },
  },
  respectful: {
    id: "respectful",
    hypeAdd: 16,
    backfire: false,
    relDelta: +6,
    label: { en: "Respectful Champ", ru: "Уважительный чемпион", de: "Respektvoller Champion" },
  },
};

function hypeMultipliers(/** @type {number} */ hypeMeter) {
  const h = clamp(Number(hypeMeter) || 0, 0, 100) / 100;
  return {
    viewerMult: r1(1 + h * 1.4),
    prizeMult: r1(1 + h * 0.65),
    followerMult: r1(1 + h * 1.2),
  };
}

// ------------------------------------------------------------------ Public Guarantees
const GUARANTEES = [
  {
    id: "win_lan",
    clubRequired: true,
    label: { en: "We will win the next LAN", ru: "Мы выиграем следующий LAN", de: "Wir gewinnen das nächste LAN" },
    fameReward: 18000,
    trustReward: 12,
    failTrust: -8,
  },
  {
    id: "make_playoffs",
    clubRequired: true,
    label: { en: "We are locking Top 8 Playoffs", ru: "Мы гарантированно выходим в плей-офф", de: "Wir erreichen sicher die Playoffs" },
    fameReward: 8500,
    trustReward: 7,
    failTrust: -6,
  },
  {
    id: "top_scorer",
    clubRequired: true,
    label: { en: "I will finish Split Top Scorer", ru: "Я стану лучшим бомбардиром сплита", de: "Ich werde Top-Torjäger des Splits" },
    fameReward: 12000,
    trustReward: 8,
    failTrust: -5,
  },
  {
    id: "sweep_rival",
    clubRequired: true,
    label: { en: "We will sweep our rival cleanly", ru: "Мы закроем соперника всухую", de: "Wir sweepen unseren Rivalen" },
    fameReward: 10000,
    trustReward: 9,
    failTrust: -7,
  },
  {
    id: "win_1v1",
    clubRequired: false,
    label: { en: "I won't drop my next 1v1 challenge", ru: "Я выиграю следующий 1v1 вызов", de: "Ich gewinne mein nächstes 1v1" },
    fameReward: 9000,
    trustReward: 6,
    failTrust: -5,
  },
];

function scaleGuaranteeReward(/** @type {number} */ baseFame, /** @type {number} */ followers, /** @type {number} */ ovr) {
  // Rookie / semi-pro (50-70 OVR, <20K fans) gets realistic ~350-2,000 fans; 88+ OVR superstars with 200K+ fans get full 9K-18K!
  const o = Number(ovr) || 55;
  const f = Math.max(0, Number(followers) || 0);
  const ovrFactor = clamp(0.08 + Math.max(0, (o - 52) / 38) * 0.72, 0.08, 1.0);
  const folFactor = clamp(0.18 + Math.sqrt(f / 260000) * 0.92, 0.18, 1.15);
  return Math.max(150, Math.round((Number(baseFame) || 8000) * ovrFactor * folFactor));
}

// ------------------------------------------------------------------ Accurate All-Time GOAT Index
// Transparent weights:
//   Worlds Championship: 55 pts | Wheel d'Or / Worlds MVP: 24 pts | RLCS Major / LAN: 22 pts
//   EWC / FIFAe World Cup: 16 pts | LAN/Major MVP: 10 pts (cap 30) | Worlds Finalist: 9 pts
//   Regional Title: 2.5 pts (cap 35) | Peak MMR: up to 20 pts | Longevity: 1.5 pts/season (cap 15)
function computeGoatScore(/** @type {{ worlds?: number, majors?: number, wheelDOr?: number, ewcWc?: number, worldsFinals?: number, regionals?: number, peakMmr?: number, seasons?: number, mvps?: number, comebackPenalty?: number, comebackBonus?: number }} */ s) {
  const worlds = (Number(s.worlds) || 0) * 55;
  const majors = (Number(s.majors) || 0) * 22;
  const wheel = (Number(s.wheelDOr) || 0) * 24;
  const ewc = (Number(s.ewcWc) || 0) * 16;
  const wf = (Number(s.worldsFinals) || 0) * 9;
  const reg = clamp((Number(s.regionals) || 0) * 2.5, 0, 35);
  const mmrPts = clamp(((Number(s.peakMmr) || 1600) - 1600) / 30, 0, 20);
  const longPts = clamp((Number(s.seasons) || 1) * 1.5, 0, 15);
  const mvpPts = clamp((Number(s.mvps) || 0) * 10, 0, 30);
  const adj = (Number(s.comebackBonus) || 0) - (Number(s.comebackPenalty) || 0);
  return r1(Math.max(0, worlds + majors + wheel + ewc + wf + reg + mmrPts + longPts + mvpPts + adj));
}

// Accurate historical RLCS baselines (through 2025/2026) — merged seamlessly with live career titles!
const RLCS_LEGENDS = [
  { id: "leg:turbopolsa", name: "Turbopolsa", worlds: 4, majors: 2, wheelDOr: 2, ewcWc: 0, worldsFinals: 1, regionals: 6, seasons: 8, mvps: 1, peakMmr: 2100 },
  { id: "leg:kaydop", name: "Kaydop", worlds: 3, majors: 2, wheelDOr: 2, ewcWc: 0, worldsFinals: 3, regionals: 10, seasons: 8, mvps: 1, peakMmr: 2100 },
  { id: "leg:m0nkeym00n", name: "M0nkey M00n", worlds: 2, majors: 2, wheelDOr: 2, ewcWc: 1, worldsFinals: 1, regionals: 11, seasons: 6, mvps: 1, peakMmr: 2220 },
  { id: "leg:dralii", name: "dralii", worlds: 2, majors: 1, wheelDOr: 1, ewcWc: 2, worldsFinals: 0, regionals: 6, seasons: 3, mvps: 2, peakMmr: 2260 },
  { id: "leg:zen", name: "zen", worlds: 1, majors: 2, wheelDOr: 2, ewcWc: 1, worldsFinals: 1, regionals: 8, seasons: 4, mvps: 2, peakMmr: 2290 },
  { id: "leg:vatira", name: "Vatira", worlds: 0, majors: 4, wheelDOr: 1, ewcWc: 0, worldsFinals: 0, regionals: 12, seasons: 5, mvps: 1, peakMmr: 2250 },
  { id: "leg:garrettg", name: "GarrettG", worlds: 1, majors: 1, wheelDOr: 1, ewcWc: 0, worldsFinals: 2, regionals: 11, seasons: 9, mvps: 1, peakMmr: 2120 },
  { id: "leg:atomic", name: "Atomic", worlds: 1, majors: 2, wheelDOr: 0, ewcWc: 0, worldsFinals: 2, regionals: 10, seasons: 6, mvps: 1, peakMmr: 2180 },
  { id: "leg:violentpanda", name: "ViolentPanda", worlds: 2, majors: 0, wheelDOr: 0, ewcWc: 0, worldsFinals: 1, regionals: 5, seasons: 6, mvps: 0, peakMmr: 2050 },
  { id: "leg:squishymuffinz", name: "SquishyMuffinz", worlds: 1, majors: 1, wheelDOr: 1, ewcWc: 0, worldsFinals: 0, regionals: 7, seasons: 8, mvps: 0, peakMmr: 2100 },
  { id: "leg:rw9", name: "Rw9", worlds: 1, majors: 1, wheelDOr: 0, ewcWc: 1, worldsFinals: 0, regionals: 7, seasons: 4, mvps: 0, peakMmr: 2240 },
  { id: "leg:beastmode", name: "BeastMode", worlds: 1, majors: 1, wheelDOr: 0, ewcWc: 0, worldsFinals: 0, regionals: 7, seasons: 5, mvps: 0, peakMmr: 2200 },
  { id: "leg:daniel", name: "Daniel", worlds: 1, majors: 1, wheelDOr: 0, ewcWc: 0, worldsFinals: 0, regionals: 6, seasons: 4, mvps: 0, peakMmr: 2210 },
].map((l) => ({ ...l, score: computeGoatScore(l) }));

function foldName(/** @type {any} */ s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// ------------------------------------------------------------------ Playstyle Synergy Matrix
const PLAYSTYLES = ["aggressive", "mechanical", "playmaker", "positional", "boost-greedy", "defensive"];

function evaluateTrioSynergy(/** @type {string[]} */ styles) {
  const norm = (styles || []).slice(0, 3).map((s) => String(s || "balanced").toLowerCase());
  const counts = {};
  for (const s of norm) counts[s] = (counts[s] || 0) + 1;

  if ((counts["boost-greedy"] || 0) >= 3) {
    return {
      code: "boost_starvation",
      ratingDelta: -1.5,
      botMod: { rating: -1.2, boostDiscipline: false, label: "Synergy: Boost Starvation" },
      label: { en: "Boost Starvation (3× Boost-Greedy)", ru: "Дефицит буста (3× жадных до буста)", de: "Boost-Mangel (3× Boost-Gierig)" },
      note: { en: "All three players fight for 100-boost pads — teammates steal each other's boost on the pitch.", ru: "Вся тройка дерётся за сотки буста — боты реально мешают друг другу на поле.", de: "Alle drei kämpfen um 100er-Pads." },
    };
  }
  const hasStriker = norm.some((s) => s === "aggressive" || s === "mechanical");
  const hasMaker = norm.some((s) => s === "playmaker");
  const hasAnchor = norm.some((s) => s === "positional" || s === "defensive");
  if (norm.length === 3 && hasStriker && hasMaker && hasAnchor) {
    return {
      code: "perfect_rotation",
      ratingDelta: 1.5,
      botMod: { rating: 1.3, passHelp: true, boostDiscipline: true, label: "Synergy: Perfect Rotation" },
      label: { en: "Perfect Rotation (Carry + Playmaker + 3rd Man)", ru: "Идеальная ротация (Керри + Плеймейкер + Опорник)", de: "Perfekte Rotation" },
      note: { en: "Clean offensive/defensive spacing unlocks passing lanes and boosts team effectiveness.", ru: "Чёткое разделение ролей открывает пасовые линии и усиливает команду.", de: "Klare Rollenverteilung stärkt Passspiel und Teamstärke." },
    };
  }
  if ((counts.defensive || 0) + (counts.positional || 0) >= 3) {
    return {
      code: "passive_shell",
      ratingDelta: -0.6,
      botMod: { rating: -0.4, boostDiscipline: true, label: "Synergy: Too Passive" },
      label: { en: "Overly Passive Trio", ru: "Слишком пассивное трио", de: "Zu passives Trio" },
      note: { en: "Solid defense, but lacks an explosive first-man scorer.", ru: "Крепкая защита, но не хватает взрывного форварда.", de: "Stark hinten, aber wenig Durchschlagskraft." },
    };
  }
  return {
    code: "neutral",
    ratingDelta: 0,
    botMod: null,
    label: { en: "Standard Composition", ru: "Стандартный баланс", de: "Standard-Aufstellung" },
    note: { en: "No major role clashes — consider retraining one role to unlock Perfect Rotation.", ru: "Нет конфликта ролей — переквалификация одного игрока откроет Идеальную ротацию.", de: "Kein Rollenkonflikt." },
  };
}

// ------------------------------------------------------------------ Declinable Off-Season Festivals (Playable in RL + Sim)
const FESTIVALS = [
  {
    id: "heatseeker_cup",
    mode: "heatseeker",
    teamSize: 2,
    heatseeker: true,
    minOvr: 65,
    minFollowers: 3000,
    prize: 15000,
    followers: 4500,
    label: { en: "Off-Season Heatseeker Cup", ru: "Межсезонный кубок Heatseeker", de: "Off-Season Heatseeker-Cup" },
    desc: { en: "Playable 2v2 Heatseeker exhibition during off-season breaks. Win for full prize pool!", ru: "Живой 2v2 Heatseeker-матч в межсезонье (можно сыграть в RL или симулировать). Победа даёт полный приз!", de: "Spielbares 2v2-Heatseeker-Match in der Off-Season." },
  },
  {
    id: "charity_2v2_mix",
    mode: "2v2",
    teamSize: 2,
    heatseeker: false,
    minOvr: 72,
    minFollowers: 10000,
    prize: 25000,
    followers: 9500,
    charityGrantPoints: 2,
    creator: true, // played with a creator, against two who never play together (festival.js)
    label: { en: "Charity 2v2 Creator Mix", ru: "Благотворительный 2v2 микс с креаторами", de: "Charity-2v2 Creator-Mix" },
    desc: { en: "Playable 2v2 exhibition with a creator partner — huge follower surge + Regional Youth Grant points.", ru: "Живой 2v2 матч в паре с топ-креатором — взрыв подписчиков и очки в молодёжные гранты.", de: "Spielbares 2v2-Charity-Match mit Creator-Partner." },
  },
  {
    id: "handicap_1v2",
    mode: "showmatch",
    stars: true, // against the best
    teamSize: 2,
    heatseeker: false,
    minOvr: 78,
    minFollowers: 20000,
    prize: 10000,
    followers: 14000,
    label: { en: "Creator Challenge: Pro Showcase", ru: "Шоу-матч креатора: Про против топов", de: "Creator-Challenge: Pro-Showcase" },
    desc: { en: "Playable viral YouTube/TikTok challenge match — massive follower boost if you win!", ru: "Живой вирусный шоу-матч для YouTube/TikTok — огромный прирост подписчиков за победу!", de: "Spielbares virales YouTube-/TikTok-Challenge-Match." },
  },
];

// ------------------------------------------------------------------ Scene Influence & Car Preset Copy
function computeInfluenceScore(/** @type {{ rating: number, followers: number, titlesCount: number, settingsPublished?: boolean }} */ o) {
  const rPts = clamp(((Number(o.rating) || 65) - 65) * 1.4, 0, 38);
  const fPts = clamp(Math.sqrt(Math.max(0, Number(o.followers) || 0) / 400000) * 38, 0, 38);
  const tPts = clamp((Number(o.titlesCount) || 0) * 4, 0, 16);
  const sPts = o.settingsPublished ? 8 : 0;
  const score = clamp(Math.round(rPts + fPts + tPts + sPts), 0, 100);
  const botCopyRate = score >= 45 ? clamp(r1(((score - 35) / 65) * 0.35), 0.08, 0.35) : 0;
  return { score, botCopyRate };
}

// ------------------------------------------------------------------ School / University Balance
function canNegotiateHomeschool(/** @type {{ hasContract: boolean, balance: number, monthlyIncome: number, scale?: number }} */ o) {
  const scale = Number(o.scale) || 1;
  return !!o.hasContract || Number(o.balance) >= 12000 * scale || Number(o.monthlyIncome) >= 2200 * scale;
}

module.exports = {
  clamp,
  r1,
  foldName,
  HYPE_STYLES,
  hypeMultipliers,
  GUARANTEES,
  scaleGuaranteeReward,
  RLCS_LEGENDS,
  computeGoatScore,
  PLAYSTYLES,
  evaluateTrioSynergy,
  FESTIVALS,
  computeInfluenceScore,
  canNegotiateHomeschool,
};
