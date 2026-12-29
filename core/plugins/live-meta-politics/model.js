// @ts-check
"use strict";

/**
 * Pure models for live-meta-politics:
 * #50 Series Momentum / Reverse Sweep / Timeout, #53 All-Star 50/50 Voting & Snubbed Drama,
 * #54 Pick'Em & Fantasy RLCS, #55 Live ctx.rl Micro-Bounties, B2 Media Org Co-Owner, B3 Players Association.
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ #50 Series Momentum & Reverse Sweep
function updateSeriesMomentum(/** @type {{ momentum: number, ourWins: number, oppWins: number, bestOf: number }} */ cur, /** @type {{ wonGame: boolean, overtime?: boolean, margin?: number }} */ game) {
  let m = Number(cur.momentum) || 0;
  const ourWins = (Number(cur.ourWins) || 0) + (game.wonGame ? 1 : 0);
  const oppWins = (Number(cur.oppWins) || 0) + (game.wonGame ? 0 : 1);
  const wasDownTwo = (Number(cur.oppWins) || 0) - (Number(cur.ourWins) || 0) >= 2;

  if (game.wonGame) {
    m += 22 + (game.overtime ? 16 : 0) + (wasDownTwo ? 24 : 0) + Math.min(12, Math.max(0, (Number(game.margin) || 1) - 1) * 4);
  } else {
    m -= 22 + (game.overtime ? 14 : 0) + Math.min(12, Math.max(0, (Number(game.margin) || 1) - 1) * 4);
  }
  m = clamp(Math.round(m), -100, 100);
  const reverseSweep = m >= 45 && oppWins >= 2 && ourWins >= 1;
  const botMod = m >= 40
    ? { rating: reverseSweep ? 1.4 : 0.9, oppRating: reverseSweep ? -0.9 : -0.4, label: reverseSweep ? "Reverse Sweep Momentum" : "Hot Streak Momentum" }
    : m <= -45
      ? { rating: -0.9, oppRating: 0.6, label: "Series Tilt Momentum" }
      : null;

  return { momentum: m, ourWins, oppWins, reverseSweep, botMod };
}

// ------------------------------------------------------------------ #53 All-Star 50/50 Voting & Snubbed Drama
function computeAllStarRanking(/** @type {any[]} */ players, /** @type {any} */ userId, /** @type {boolean} */ campaignBoost) {
  const active = (players || []).filter((p) => p && !p.retired);
  const top60 = [...active].sort((a, b) => (Number(b.rating) || 60) - (Number(a.rating) || 60)).slice(0, 60);
  const userObj = userId != null ? active.find((p) => String(p.id) === String(userId)) : null;
  if (userObj && !top60.some((p) => String(p.id) === String(userId))) top60.push(userObj);
  const list = top60;
  const scored = list.map((p) => {
    const isUser = String(p.id) === String(userId);
    const fanRaw = Math.sqrt(Math.max(0, Number(p.followers) || 0)) * (isUser && campaignBoost ? 1.25 : 1.0);
    const statRaw = (Number(p.rating) || 68) * 1.3 + (Number(p.season?.goals) || 0) * 0.4 + (Number(p.season?.assists) || 0) * 0.3 + (Number(p.season?.saves) || 0) * 0.25;
    return { id: p.id, name: p.name, rating: p.rating, isUser, fanRaw, statRaw };
  });
  const maxFan = Math.max(1, ...scored.map((x) => x.fanRaw));
  const maxStat = Math.max(1, ...scored.map((x) => x.statRaw));
  const ranked = scored
    .map((x) => {
      const fanScore = Math.round((x.fanRaw / maxFan) * 100);
      const proScore = Math.round((x.statRaw / maxStat) * 100);
      const total = r1(fanScore * 0.5 + proScore * 0.5);
      return { ...x, fanScore, proScore, total };
    })
    .sort((a, b) => b.total - a.total);

  const userIdx = ranked.findIndex((x) => x.isUser);
  const userRow = userIdx >= 0 ? ranked[userIdx] : null;
  const selected = userIdx >= 0 && userIdx < 6;
  const snubbed = selected && userRow && userRow.fanScore > userRow.proScore + 25
    ? ranked.slice(6).sort((a, b) => b.proScore - a.proScore)[0] || null
    : null;
  return { top: ranked.slice(0, 10), userRank: userIdx + 1, userRow, selected, snubbed };
}

// ------------------------------------------------------------------ #54 CS-Style Playoff Pick'Em & Fantasy RLCS
/**
 * Light career-achievement pedigree bonus (strictly capped at 3.0 pts).
 * Current OVR + Ranked MMR MUST dominate — e.g. a 2× World Champion with lower current OVR/MMR
 * still trails a higher-OVR/higher-MMR superstar with 1 Worlds ring.
 */
function playerAchievementBonus(/** @type {any} */ player) {
  const titles = Array.isArray(player?.titles) ? player.titles : [];
  let worlds = 0;
  let majors = 0;
  let ewc = 0;
  let regionals = 0;
  for (const t of titles) {
    const k = String(t?.k || "").toLowerCase();
    if (!k || k.startsWith("mx_") || /contender|finalist|elite|challenger/.test(k)) continue;
    if (k === "worlds_champion" || k === "world_champion") worlds++;
    else if (k === "major_champion") majors++;
    else if (k === "ewc_champion" || k === "worldcup_champion") ewc++;
    else if (k === "regional_champion") regionals++;
  }
  const raw = Math.min(1.5, worlds * 0.75) + Math.min(1.0, majors * 0.4) + Math.min(0.8, ewc * 0.4) + Math.min(0.6, regionals * 0.12);
  return {
    bonus: r1(clamp(raw, 0, 3.0)),
    worlds,
    majors,
    ewc,
    regionals,
    totalTitles: worlds + majors + ewc + regionals,
  };
}

/**
 * Computes a team's live Bo7 Playoff power score from its starting 3 players:
 *  - ~64% Player OVR (current pro level — strongest signal)
 *  - ~28% Ranked 2v2 MMR (current mechanical ladder peak; falls back to OVR-anchored MMR)
 *  - ~8%  Recent form + light capped career-achievement pedigree (<= 3.0 pts)
 */
function computeTeamPower(/** @type {any} */ team, /** @type {any[]} */ rosterPlayers, /** @type {Record<string, number>} */ proMmrMap) {
  const active = (rosterPlayers || []).filter((p) => p && !p.retired);
  const starters = [...active]
    .sort((a, b) => (Number(b.ratingExact || b.rating) || 60) - (Number(a.ratingExact || a.rating) || 60))
    .slice(0, 3);

  if (!starters.length) {
    const fallbackOvr = Math.round(clamp(62 + (Number(team?.prestige) || 60) * 0.3, 62, 90));
    const fallbackMmr = Math.round(1450 + (fallbackOvr - 65) * 28);
    return {
      power: r1(fallbackOvr),
      avgOvr: fallbackOvr,
      avgMmr: fallbackMmr,
      titlesCount: 0,
      worldsCount: 0,
      rosterNames: [],
    };
  }

  let powerSum = 0;
  let ovrSum = 0;
  let mmrSum = 0;
  let titlesCount = 0;
  let worldsCount = 0;

  for (const p of starters) {
    const ovr = Number(p.ratingExact || p.rating) || 74;
    const rawMmr = proMmrMap && (proMmrMap[p.id] ?? proMmrMap[String(p.id)]);
    const mmr = Number.isFinite(Number(rawMmr)) && Number(rawMmr) > 0
      ? Number(rawMmr)
      : Math.round(1450 + (ovr - 65) * 28);
    const mmrNorm = clamp(60 + (mmr - 1400) / 24, 50, 102);
    const formNudge = clamp((Number(p.form) || 0) * 0.45, -2.5, 2.5);
    const ach = playerAchievementBonus(p);

    const pPower = ovr * 0.64 + mmrNorm * 0.28 + 6.5 + formNudge + ach.bonus;
    powerSum += pPower;
    ovrSum += ovr;
    mmrSum += mmr;
    titlesCount += ach.totalTitles;
    worldsCount += ach.worlds;
  }

  const n = starters.length;
  return {
    power: r1(powerSum / n),
    avgOvr: Math.round(ovrSum / n),
    avgMmr: Math.round(mmrSum / n),
    titlesCount,
    worldsCount,
    rosterNames: starters.map((p) => p.name),
  };
}

/** Logistic Bo7 win probability split from two team power scores (clamped 14..86% so upsets remain realistic). */
function computeMatchWinProb(/** @type {any} */ teamA, /** @type {any} */ teamB) {
  const pAVal = Number(teamA?.power);
  const pBVal = Number(teamB?.power);
  if (!Number.isFinite(pAVal) || !Number.isFinite(pBVal)) return [50, 50];
  const probA = Math.round(clamp(100 / (1 + Math.exp(-(pAVal - pBVal) * 0.24)), 14, 86));
  return [probA, 100 - probA];
}

/**
 * Realistic Pick'Em payouts:
 *  - Cash comes from community / watch-party fan donations (NOT unrealistic $15K-$28K prizes!):
 *    Diamond (perfect/near-perfect) = $300, Gold = $150, Silver = $60, Bronze = $0.
 *  - Fan growth scales organically with the player's current fanbase/popularity!
 */
const PICKEM_CASH_TIPS = { Diamond: 300, Gold: 150, Silver: 60, Bronze: 0 };

function computePickemRewards(/** @type {string} */ coin, /** @type {number} */ playerFollowers) {
  const tier = PICKEM_CASH_TIPS[coin] != null ? coin : "Bronze";
  const prizeCash = PICKEM_CASH_TIPS[tier];
  const fol = Math.max(0, Number(playerFollowers) || 0);
  const mult = { Diamond: 1.0, Gold: 0.55, Silver: 0.25, Bronze: 0.06 }[tier] || 0.06;
  // Sublinear popularity scaling: 0 fans -> ~140 (Diamond), 10K fans -> ~1,190, 150K fans -> ~4,200 (cap 8,500)
  const reachBase = clamp(Math.round(140 + Math.sqrt(fol) * 10.5), 140, 8500);
  const fanGain = Math.max(10, Math.round(reachBase * mult));
  return { prizeCash, fanGain };
}

function scorePickEm(/** @type {{ qfWinners?: string[], sfWinners?: string[], champion?: string, threeZero?: string, zeroThree?: string }} */ picks, /** @type {{ qfWinners?: string[], sfWinners?: string[], champion?: string, threeZero?: string, zeroThree?: string }} */ actual) {
  let pts = 0;
  let hits = 0;
  // New CS-style Playoff Bracket scoring (4 QFs × 10 = 40, 2 SFs × 15 = 30, Champion = 30 -> 100 pts!)
  if (Array.isArray(picks.qfWinners) && Array.isArray(actual.qfWinners)) {
    for (let i = 0; i < Math.min(4, picks.qfWinners.length); i++) {
      if (picks.qfWinners[i] && picks.qfWinners[i] === actual.qfWinners[i]) {
        pts += 10;
        hits++;
      }
    }
    if (Array.isArray(picks.sfWinners) && Array.isArray(actual.sfWinners)) {
      for (let i = 0; i < Math.min(2, picks.sfWinners.length); i++) {
        if (picks.sfWinners[i] && picks.sfWinners[i] === actual.sfWinners[i]) {
          pts += 15;
          hits++;
        }
      }
    }
    if (picks.champion && picks.champion === actual.champion) {
      pts += 30;
      hits++;
    }
  } else {
    // Backwards-compatible Swiss/3-pick scoring
    if (picks.threeZero && picks.threeZero === actual.threeZero) { pts += 30; hits++; }
    if (picks.zeroThree && picks.zeroThree === actual.zeroThree) { pts += 25; hits++; }
    if (picks.champion && picks.champion === actual.champion) { pts += 45; hits++; }
  }
  const coin = pts >= 85 ? "Diamond" : pts >= 60 ? "Gold" : pts >= 35 ? "Silver" : "Bronze";
  return { pts, hits, coin };
}

function fantasyCardOf(/** @type {any} */ player) {
  const ovr = Number(player?.rating) || 72;
  const fol = Number(player?.followers) || 0;
  const goals = Number(player?.season?.goals) || 0;
  const price = Math.round(clamp(10000 + (ovr - 65) * 1350 + Math.sqrt(fol) * 12, 10000, 55000) / 500) * 500;
  const ownershipPct = clamp(Math.round(((ovr - 62) * 2.1 + Math.sqrt(fol) * 0.04 + goals * 0.15)), 4, 89);
  return { price, ownershipPct };
}

// ------------------------------------------------------------------ #55 Twitch Live Stream Multi-Match Bounties (Popularity & OVR Tiered!)
const BOUNTY_TIERS = [
  {
    tier: 0,
    minReach: 0,
    minOvr: 0,
    accent: "#64748b",
    badge: "T1",
    name: { en: "Small Stream Donations", ru: "Донаты на маленьком стриме", de: "Kleine Stream-Spenden" },
    desc: { en: "Regular viewers dropping pocket change — grow your Twitch & OVR to attract whales.", ru: "Обычные зрители кидают мелкие челленджи — качай Twitch и OVR ради крупных донатеров.", de: "Kleine Zuschauer-Challenges – baue Twitch & OVR aus für grosse Bounties." },
  },
  {
    tier: 1,
    minReach: 1000,
    minOvr: 68,
    accent: "#38bdf8",
    badge: "T2",
    name: { en: "Rising Grinder Bounties", ru: "Баунти растущего стримера", de: "Aufsteiger-Bounties" },
    desc: { en: "Loyal subscribers funding multi-match win streaks and highlight challenges.", ru: "Постоянные сабы ставят челленджи на серии побед и хайлайты.", de: "Treue Subs finanzieren Siegesserien und Highlight-Challenges." },
  },
  {
    tier: 2,
    minReach: 15000,
    minOvr: 76,
    accent: "#a855f7",
    badge: "T3",
    name: { en: "Pro Streamer VIP Bounties", ru: "VIP-баунти про-стримера", de: "Pro-Streamer VIP-Bounties" },
    desc: { en: "High-stakes VIP donors testing your consistency across 2–3 consecutive games.", ru: "VIP-донатеры проверяют твою стабильность на дистанции 2–3 игр подряд.", de: "VIP-Spender testen deine Konstanz über 2–3 Spiele in Folge." },
  },
  {
    tier: 3,
    minReach: 60000,
    minOvr: 83,
    accent: "#e5b453",
    badge: "WHALE",
    name: { en: "Oil-Prince Whale Bounties", ru: "Китовые баунти ($1.8K–$2.4K)", de: "Whale-Bounties ($1.8K–$2.4K)" },
    desc: { en: "Reserved for RLCS superstars & huge creators. Brutal multi-game streaks for $2,000+ pots.", ru: "Только для звёзд RLCS и крупных стримеров. Жёсткие серии подряд ради $2,000+.", de: "Nur für RLCS-Stars & grosse Creator – harte Serien für $2.000+." },
  },
];

const BOUNTY_CATALOG = [
  // Tier 0: Unknown / Semi-pro / Small stream ($25-$45 — NEVER $2,000!)
  { id: "t0_win2", tier: 0, metric: "win_streak", target: 2, matchesReq: 2, reward: 35, fanGain: 40, donor: "xX_BoostEnjoyer", label: { en: "2-Win Streak on Stream", ru: "Серия из 2 побед на стриме", de: "2er-Siegesserie im Stream" }, desc: { en: "Win 2 consecutive matches live on Twitch. Any loss resets and fails the bounty.", ru: "Выиграй 2 матча подряд в эфире Twitch. Любое поражение сжигает баунти.", de: "Gewinne 2 Spiele in Folge live auf Twitch." } },
  { id: "t0_goals4", tier: 0, metric: "goals_streak", target: 4, matchesReq: 2, reward: 45, fanGain: 55, donor: "Mod_Kieran", label: { en: "4 Goals Across 2 Unbeaten Games", ru: "4 гола за 2 игры без поражений", de: "4 Tore in 2 Siegen in Folge" }, desc: { en: "Win 2 straight matches while scoring at least 4 personal goals total.", ru: "Выиграй 2 матча подряд и забей минимум 4 гола суммарно.", de: "Gewinne 2 Spiele in Folge mit mindestens 4 eigenen Toren." } },
  { id: "t0_saves3", tier: 0, metric: "saves_win", target: 3, matchesReq: 1, reward: 25, fanGain: 30, donor: "ChatRegular99", label: { en: "3 Saves + Match Victory", ru: "3 сейва + победа в матче", de: "3 Paraden + Sieg" }, desc: { en: "Make 3 saves AND win the match while live on Twitch.", ru: "Сделай 3 сейва и обязательно выиграй матч в прямом эфире.", de: "3 Paraden und das Match live gewinnen." } },

  // Tier 1: Rising Grinder ($120-$210)
  { id: "t1_win3", tier: 1, metric: "win_streak", target: 3, matchesReq: 3, reward: 190, fanGain: 180, donor: "SubGifter_Leo", label: { en: "3-Game Win Streak", ru: "Серия из 3 побед подряд", de: "3er-Siegesserie" }, desc: { en: "Win 3 consecutive matches live without dropping a single game.", ru: "Выиграй 3 матча подряд без единого поражения.", de: "Gewinne 3 Spiele in Folge ohne Niederlage." } },
  { id: "t1_goals6", tier: 1, metric: "goals_streak", target: 6, matchesReq: 2, reward: 160, fanGain: 150, donor: "AerialAddict", label: { en: "6 Goals in 2 Straight Wins", ru: "6 голов за 2 победы подряд", de: "6 Tore in 2 Siegen in Folge" }, desc: { en: "Score 6 personal goals across 2 consecutive wins on stream.", ru: "Забей 6 личных голов за 2 победных матча подряд на стриме.", de: "6 eigene Tore in 2 aufeinanderfolgenden Siegen." } },
  { id: "t1_shutout1", tier: 1, metric: "shutout_streak", target: 1, matchesReq: 1, reward: 135, fanGain: 140, donor: "BrickWallTV", label: { en: "Clean-Sheet Victory", ru: "Победа всухую (Clean Sheet)", de: "Zu-Null-Sieg" }, desc: { en: "Win a live match without conceding a single goal.", ru: "Выиграй матч на стриме, не пропустив ни одного гола.", de: "Gewinne ein Live-Match ohne Gegentor." } },

  // Tier 2: Known Pro / Established Creator ($440-$820)
  { id: "t2_win3", tier: 2, metric: "win_streak", target: 3, matchesReq: 3, reward: 540, fanGain: 520, donor: "VIP_Kestrel", label: { en: "VIP 3-Win Streak", ru: "VIP: 3 победы подряд", de: "VIP 3er-Siegesserie" }, desc: { en: "Win 3 consecutive games live on Twitch. Chat clips it if you bottle Game 3!", ru: "3 победы подряд в эфире. Если сольёшь третью — чат сделает клип!", de: "3 Siege in Folge live – ein Ausrutscher wird geclippt!" } },
  { id: "t2_shutout2", tier: 2, metric: "shutout_streak", target: 2, matchesReq: 2, reward: 820, fanGain: 780, donor: "DefenseGod_VIP", label: { en: "2 Clean-Sheet Wins in a Row", ru: "2 победы всухую подряд", de: "2 Zu-Null-Siege in Folge" }, desc: { en: "Concede ZERO goals across 2 consecutive live victories.", ru: "Выиграй 2 матча подряд, не пропустив ни одного мяча.", de: "Gewinne 2 Matches hintereinander ohne einziges Gegentor." } },
  { id: "t2_goals9", tier: 2, metric: "goals_streak", target: 9, matchesReq: 3, reward: 690, fanGain: 640, donor: "ClipChaser_RL", label: { en: "9 Goals Across 3-Win Streak", ru: "9 голов за серию из 3 побед", de: "9 Tore in 3er-Siegesserie" }, desc: { en: "Stay undefeated for 3 straight matches and bag 9+ personal goals.", ru: "Пройди 3 матча без поражений и положи 9+ голов.", de: "3 Siege in Folge mit mindestens 9 eigenen Toren." } },
  { id: "t2_demos6", tier: 2, metric: "demos_streak", target: 6, matchesReq: 2, reward: 460, fanGain: 480, donor: "DemoDemonTV", label: { en: "6 Demos in 2 Straight Wins", ru: "6 демо за 2 победы подряд", de: "6 Demos in 2 Siegen in Folge" }, desc: { en: "Win 2 straight matches while landing 6+ demolitions.", ru: "Выиграй 2 матча подряд и оформи 6+ демо.", de: "Gewinne 2 Spiele in Folge mit 6+ Demos." } },

  // Tier 3: RLCS Superstar / Mega-Streamer ($1,850-$2,400 Oil-Prince Whale Bounties!)
  { id: "t3_sweep3", tier: 3, whale: true, metric: "dominant_streak", target: 3, matchesReq: 3, reward: 2000, fanGain: 1850, donor: "OilPrince_RL", label: { en: "Whale Bounty: 3 Dominant Wins (+2 Margin)", ru: "Китовое баунти: 3 разгрома подряд (+2 гола)", de: "Whale-Bounty: 3 klare Siege (+2 Tore)" }, desc: { en: "Win 3 consecutive matches by at least 2 goals each. One close game or loss forfeits $2,000!", ru: "Выиграй 3 матча подряд с разницей минимум в 2 гола. Любой сбой сжигает $2,000!", de: "Gewinne 3 Spiele in Folge mit mindestens +2 Toren Differenz." } },
  { id: "t3_shutout2", tier: 3, whale: true, metric: "shutout_streak", target: 2, matchesReq: 2, reward: 2200, fanGain: 2100, donor: "SheikhOfBoost", label: { en: "Whale Bounty: Back-to-Back Shutouts", ru: "Китовое баунти: 2 сухих матча подряд", de: "Whale-Bounty: 2 Zu-Null-Siege in Folge" }, desc: { en: "Back-to-back clean-sheet wins under massive viewer pressure.", ru: "Две победы подряд без единого пропущенного гола под давлением десятков тысяч зрителей.", de: "Zwei aufeinanderfolgende Zu-Null-Siege vor tausenden Zuschauern." } },
  { id: "t3_goals12", tier: 3, whale: true, metric: "goals_streak", target: 12, matchesReq: 3, reward: 2400, fanGain: 2400, donor: "MegaWhale_99", label: { en: "Whale Bounty: 12 Goals in 3-Win Rampage", ru: "Китовое баунти: 12 голов за 3 победы подряд", de: "Whale-Bounty: 12 Tore in 3er-Serie" }, desc: { en: "Pure mechanical dominance: 3 straight wins + 12 personal goals.", ru: "Тотальное доминирование: 3 победы подряд и 12 личных голов.", de: "3 Siege in Folge und 12 eigene Tore." } },
  { id: "t3_win4", tier: 3, whale: true, metric: "win_streak", target: 4, matchesReq: 4, reward: 1850, fanGain: 1650, donor: "ApexPatron", label: { en: "Whale Bounty: 4-Game Undefeated Streak", ru: "Китовое баунти: 4 победы подряд без осечек", de: "Whale-Bounty: 4 Siege in Folge" }, desc: { en: "Survive 4 straight matches live on Twitch without a single defeat.", ru: "Выдай 4 победы подряд в прямом эфире без единой осечки.", de: "4 Siege hintereinander live auf Twitch." } },
];

function computeBountyTier(/** @type {{ reach: number, ovr: number, hasClub?: boolean, hasTitle?: boolean, viewers?: number }} */ p) {
  const reach = Math.max(0, Number(p.reach) || 0);
  const ovr = Number(p.ovr) || 50;
  const viewers = Math.max(0, Number(p.viewers) || 0);
  if ((reach >= 60000 && ovr >= 83) || reach >= 120000 || viewers >= 4000 || (p.hasTitle && reach >= 30000)) return 3;
  if (reach >= 15000 || ovr >= 76 || viewers >= 800 || (p.hasClub && ovr >= 74)) return 2;
  if (reach >= 1000 || ovr >= 68 || viewers >= 80 || p.hasClub) return 1;
  return 0;
}

function bountiesForTier(/** @type {number} */ tier) {
  const t = clamp(Math.floor(Number(tier) || 0), 0, 3);
  const maxTier = t;
  const minTier = Math.max(0, t - 1);
  return BOUNTY_CATALOG.filter((b) => b.tier <= maxTier && b.tier >= minTier);
}

// Backwards-compatible alias for any external callers
const BOUNTY_TEMPLATES = BOUNTY_CATALOG;

// ------------------------------------------------------------------ B2 Media Org Co-Owner
function canFoundMediaOrg(/** @type {{ balance: number, followers: number, coopBonusFollowers?: number, scale?: number }} */ o) {
  const scale = Number(o.scale) || 1;
  const needCash = 250000 * scale;
  const totalReach = (Number(o.followers) || 0) + (Number(o.coopBonusFollowers) || 0);
  return { ok: Number(o.balance) >= needCash && totalReach >= 150000, needCash, needFollowers: 150000, totalReach };
}

// ------------------------------------------------------------------ B3 RLCS Players Association Bills
const PA_BILLS = [
  {
    id: "broad_prizes",
    label: { en: "Wider Top-16 Prize Split", ru: "Широкое распределение призовых на Топ-16", de: "Breitere Top-16-Preisgeldverteilung" },
    desc: { en: "Shifts prize pool share down to 9th-16th places. Tier-2 loves you (+12), Top Orgs grumble (-8).", ru: "Увеличивает призовые для 9–16 мест. Тир-2 сцена обожает тебя (+12), топ-орги недовольны (-8).", de: "Mehr Preisgeld für Platz 9–16." },
    tier2Rel: +12,
    topOrgRel: -8,
  },
  {
    id: "anti_jail_cap",
    label: { en: "Anti-Contract-Jail Buyout Cap", ru: "Лимит выкупа (Защита от Contract Jail)", de: "Ablöse-Obergrenze (Anti-Contract-Jail)" },
    desc: { en: "Caps org buyout clauses at 1.6× market value across the league.", ru: "Ограничивает максимальный buyout в контрактах до 1.6× рыночной цены по всей лиге.", de: "Begrenzt Ablöseklauseln auf 1,6× Marktwert." },
    tier2Rel: +10,
    topOrgRel: -10,
  },
  {
    id: "longer_offseason",
    label: { en: "Extended Off-Season & Burnout Protection", ru: "Удлинённое межсезонье и защита от выгорания", de: "Längere Off-Season & Burnout-Schutz" },
    desc: { en: "Reduces weekly fatigue buildup by 15% league-wide next season.", ru: "Снижает накопление усталости на 15% по всей лиге в следующем сезоне.", de: "Reduziert Ermüdung ligaweit um 15 %." },
    tier2Rel: +8,
    topOrgRel: -4,
  },
];

module.exports = {
  clamp,
  r1,
  updateSeriesMomentum,
  computeAllStarRanking,
  playerAchievementBonus,
  computeTeamPower,
  computeMatchWinProb,
  PICKEM_CASH_TIPS,
  computePickemRewards,
  scorePickEm,
  fantasyCardOf,
  BOUNTY_TIERS,
  BOUNTY_CATALOG,
  BOUNTY_TEMPLATES,
  computeBountyTier,
  bountiesForTier,
  canFoundMediaOrg,
  PA_BILLS,
};
