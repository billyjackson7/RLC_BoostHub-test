// @ts-check
"use strict";

/**
 * Pure domain models for pro-circuit-ops:
 * #8 Silly Season Dominoes, #9 Meta Eras, #10 Race Engineer Pit-Stop,
 * #13 Deep Contracts & Contract Jail, #14 Loans & Strictly-Gated Emergency Sub,
 * #15* Dynamic Derby Heat (0..100), #20 Targeted Scrims,
 * #22 Wealth/Star-Weighted LAN Bootcamps (no visas), #23 Bootcamp Ranked Queue,
 * #24 Personality-Driven Secret Tryouts, #27 Wealth-Weighted Org Crisis/Orgless,
 * #28 Teamhouse vs Home Living.
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ #9 Meta Eras
const META_ERAS = [
  { id: "balanced", favors: [], counters: [], botBias: {}, label: { en: "Balanced Era", ru: "Сбалансированная эпоха", de: "Ausgeglichene Ära" } },
  { id: "demo_press", favors: ["aggressive"], counters: ["positional"], botBias: { aggression: 0.35 }, label: { en: "Demo-Press Era", ru: "Эпоха демо-прессинга", de: "Demo-Pressing-Ära" } },
  { id: "tiki_taka", favors: ["playmaker"], counters: ["boost-greedy"], botBias: { passHelp: true }, label: { en: "Tiki-Taka Passing Era", ru: "Эпоха пасовой тики-таки", de: "Tiki-Taka-Pass-Ära" } },
  { id: "aerial_reset", favors: ["mechanical"], counters: ["defensive"], botBias: { aggression: 0.2 }, label: { en: "Aerial & Flip-Reset Era", ru: "Эпоха воздушек и флип-ресетов", de: "Aerial- & Reset-Ära" } },
  { id: "boost_control", favors: ["positional"], counters: ["aggressive"], botBias: { boostDiscipline: true }, label: { en: "Boost-Control Era", ru: "Эпоха тотального контроля буста", de: "Boost-Kontroll-Ära" } },
];

function eraForSeason(/** @type {number} */ season, /** @type {number} */ seed = 1) {
  const block = Math.floor(Math.max(0, (Number(season) || 1) - 1) / 2);
  return META_ERAS[(block + Math.abs(seed)) % META_ERAS.length];
}

function eraRatingDelta(/** @type {any} */ era, /** @type {string} */ playstyle) {
  if (!era || !playstyle) return 0;
  const st = String(playstyle).toLowerCase();
  if ((era.favors || []).includes(st)) return 1.5;
  if ((era.counters || []).includes(st)) return -1.0;
  return 0;
}

// ------------------------------------------------------------------ #10 Race Engineer Pit-Stop
const PITSTOP_DIRECTIVES = {
  aggressive_demos: {
    id: "aggressive_demos",
    label: { en: "Heavy Demo & Bump Pressure", ru: "Жёсткий демо-прессинг", de: "Harter Demo-Druck" },
    botMod: { rating: 0.9, aggression: 0.6, boostDiscipline: false, label: "Pit-Stop: Demo Press" },
  },
  passing_lanes: {
    id: "passing_lanes",
    label: { en: "Open Passing Triangles", ru: "Широкая пасовая ротация", de: "Pass-Dreiecke öffnen" },
    botMod: { rating: 1.0, passHelp: true, boostDiscipline: true, label: "Pit-Stop: Passing Lanes" },
  },
  defensive_shell: {
    id: "defensive_shell",
    label: { en: "Compact Counter-Attack Shell", ru: "Глухой блок и контратаки", de: "Kompakter Konter-Block" },
    botMod: { rating: 0.8, oppRating: -0.6, boostDiscipline: true, label: "Pit-Stop: Counter Shell" },
  },
  boost_starve: {
    id: "boost_starve",
    label: { en: "Mid-Boost Starvation", ru: "Тотальный контроль мид-буста", de: "Mid-Boost-Kontrolle" },
    botMod: { rating: 0.7, oppRating: -0.7, boostDiscipline: true, label: "Pit-Stop: Boost Starve" },
  },
};

/** Derive real telemetry findings from previous game stats */
function analyzeGameTelemetry(/** @type {{ ourGoals: number, oppGoals: number, ourShots: number, oppShots: number, ourSaves: number, demos?: number }} */ g) {
  const findings = [];
  let recommended = "passing_lanes";
  if ((g.oppShots || 0) >= (g.ourShots || 0) + 3) {
    findings.push({
      en: `Opponent outshot us ${g.oppShots}-${g.ourShots} — midfield gap is wide open.`,
      ru: `Соперник перебросал нас ${g.oppShots}–${g.ourShots} — провисает центр поля.`,
      de: `Gegner führte bei Schüssen ${g.oppShots}:${g.ourShots} – Mittelfeld zu offen.`,
    });
    recommended = "defensive_shell";
  }
  if ((g.ourGoals || 0) <= 1 && (g.ourShots || 0) >= 5) {
    findings.push({
      en: `High shot volume (${g.ourShots}) but low conversion — their keeper is reading solo shots.`,
      ru: `Много ударов (${g.ourShots}), но мало голов — их вратарь читает сольные попытки.`,
      de: `Viele Schüsse (${g.ourShots}), wenig Tore – Gegner liest Soloversuche.`,
    });
    recommended = "passing_lanes";
  }
  if ((g.oppGoals || 0) >= 4) {
    findings.push({
      en: `Conceded ${g.oppGoals} goals — break their rhythm with physical bump/demo pressure or boost control.`,
      ru: `Пропустили ${g.oppGoals} голов — нужно сбить их темп жёсткими демо или контролем буста.`,
      de: `${g.oppGoals} Gegentore – Rhythmus mit Demos oder Boost-Kontrolle brechen.`,
    });
    recommended = "aggressive_demos";
  }
  if (!findings.length && (g.ourGoals || 0) - (g.oppGoals || 0) >= 3) {
    findings.push({
      en: `Clear win (${g.ourGoals}-${g.oppGoals}). Keep the passing game going, they will press harder now.`,
      ru: `Уверенная победа (${g.ourGoals}–${g.oppGoals}). Продолжаем играть в пас, теперь они будут давить сильнее.`,
      de: `Klarer Sieg (${g.ourGoals}:${g.oppGoals}). Weiter passen, jetzt werden sie mehr Druck machen.`,
    });
  }
  if (!findings.length) {
    findings.push({
      en: `Tight game (${g.ourGoals}-${g.oppGoals}). Controlling mid-boosts will tilt the next map.`,
      ru: `Плотная карта (${g.ourGoals}–${g.oppGoals}). Контроль мид-бустов переломит следующую игру.`,
      de: `Enges Spiel (${g.ourGoals}:${g.oppGoals}). Mid-Boost-Kontrolle entscheidet die nächste Map.`,
    });
    recommended = "boost_starve";
  }
  return { findings, recommended };
}

// ------------------------------------------------------------------ #13 Deep Contracts & Contract Jail
function defaultClauses(/** @type {{ wage: number, rating: number, scale?: number }} */ o) {
  const scale = Number(o.scale) || 1;
  const marketVal = Math.round(Math.max(15000, ((Number(o.rating) || 72) - 55) * 4500) * scale);
  return {
    buyout: Math.round(marketVal * 1.4),
    marketValue: marketVal,
    missedLanExit: false,
    prizeSplit: 90, // % to players (80..100)
    kpiGoalBonus: Math.round(150 * scale),
    kpiMvpBonus: Math.round(1200 * scale),
    playtimeGuarantee: false,
    benchedEventsInRow: 0,
    streamClause: "none", // "none" | "min_streams" | "blackout_48h"
  };
}

function isContractJailed(/** @type {{ benched: boolean, clauses: any, rating: number, scale?: number }} */ o) {
  if (!o.benched || !o.clauses) return false;
  const scale = Number(o.scale) || 1;
  const estVal = Math.max(15000 * scale, ((Number(o.rating) || 72) - 55) * 4500 * scale);
  return Number(o.clauses.buyout) > estVal * 2.1;
}

// ------------------------------------------------------------------ #14 Strictly-Gated Emergency Sub (Author Requirement!)
/**
 * Strict multi-gate eligibility check for Emergency Sub requests:
 * 1. Target org's official reserve/sub MUST also be unavailable (rare!).
 * 2. Calling team MUST be clearly stronger than candidate's current team/stack.
 * 3. Candidate skill (OVR and/or MMR) MUST realistically match the calling team's tier (no low-OVR/low-MMR getting Top-1 calls!).
 * 4. Calling team MUST know the candidate (good relation / pal) OR candidate has clear scene recognition (fame/rating).
 * 5. If candidate is already in a Top-16 regional org: BLOCKED, except elite star (OVR >= 86) on #10-#16 called by Top-1..#3 giant!
 */
function evaluateEmergencySubEligibility(/** @type {{
  candidateRating: number,
  candidateMmr?: number,
  candidateFollowers: number,
  currentTeamRank: number|null,
  callingTeamRank: number,
  callingTeamAvgRating: number,
  callingTeamAvgMmr?: number,
  relationScore: number,
  isKnownPal?: boolean,
  officialSubUnavailable: boolean
}} */ o) {
  if (!o.officialSubUnavailable) return { eligible: false, reason: "official-sub-available" };
  const cRank = o.currentTeamRank == null ? 999 : Number(o.currentTeamRank);
  const tRank = Number(o.callingTeamRank) || 99;

  // Must be stepping UP to a meaningfully stronger team
  if (tRank >= cRank - 1) return { eligible: false, reason: "not-stronger-team" };

  // Top-16 regional org gate with narrow elite star -> Top-3 exception
  if (cRank <= 16) {
    const eliteException = Number(o.candidateRating) >= 86 && cRank >= 10 && tRank <= 3;
    if (!eliteException) return { eligible: false, reason: "already-top16-org" };
  }

  // Strict OVR / MMR strength compatibility
  const ovrGap = Number(o.callingTeamAvgRating) - Number(o.candidateRating);
  const mmrGap = o.callingTeamAvgMmr && o.candidateMmr ? Number(o.callingTeamAvgMmr) - Number(o.candidateMmr) : 0;
  if (ovrGap > 6 || (o.callingTeamAvgMmr && o.candidateMmr && mmrGap > 150)) {
    return { eligible: false, reason: "skill-gap-too-wide" };
  }

  // Recognition / familiarity gate: players must KNOW him OR he must be genuinely recognizable
  const known = Number(o.relationScore) >= 25 || !!o.isKnownPal;
  const famous = Number(o.candidateFollowers) >= 25000 || Number(o.candidateRating) >= 84;
  if (!known && !famous) {
    return { eligible: false, reason: "unknown-to-team" };
  }

  return { eligible: true, reason: "ok", prestigeJump: Math.max(1, cRank - tRank) };
}

function evaluateEmergencySubOutcome(/** @type {{ wins: number, losses: number, avgScore: number, callingTeamRank: number }} */ r) {
  const games = Math.max(1, (Number(r.wins) || 0) + (Number(r.losses) || 0));
  const winRate = (Number(r.wins) || 0) / games;
  const exceptional = winRate >= 0.65 && Number(r.avgScore) >= 480;
  const good = winRate >= 0.5 && Number(r.avgScore) >= 360;
  const fameMult = r.callingTeamRank <= 3 ? 2.4 : r.callingTeamRank <= 8 ? 1.7 : 1.1;
  return {
    exceptional,
    good,
    offerType: exceptional ? (winRate >= 0.8 ? "buyout" : "trial") : null,
    followersGain: Math.round((exceptional ? 14000 : good ? 5500 : 1200) * fameMult),
  };
}

// ------------------------------------------------------------------ #15* Dynamic Derby Heat (0..100)
const DEPARTURE_DRAMA = {
  clean_expiry: 0.25,
  mutual_split: 0.35,
  benched_exit: 0.72,
  rival_move: 0.9,
  bitter_kick: 1.05,
  contract_jail_escape: 1.2,
  twitlonger_feud: 1.3,
};

function computeDerbyHeat(/** @type {{ playerRating: number, followers: number, clubPrestige: number, departureType: string }} */ o) {
  const rNorm = clamp(((Number(o.playerRating) || 65) - 62) / 30, 0.1, 1);
  const fNorm = clamp(Math.sqrt(Math.max(0, Number(o.followers) || 0) / 250000), 0.05, 1);
  const playerHype = clamp(rNorm * 0.6 + fNorm * 0.4, 0.1, 1);
  const clubFactor = clamp((Number(o.clubPrestige) || 50) / 100, 0.25, 1.0);
  const drama = DEPARTURE_DRAMA[/** @type {keyof typeof DEPARTURE_DRAMA} */ (o.departureType)] ?? 0.3;
  const heat = clamp(Math.round(playerHype * clubFactor * drama * 125), 0, 100);
  const tier = heat >= 70 ? "mega_derby" : heat >= 35 ? "ex_club" : "none";
  return { heat, tier, mindMult: tier === "mega_derby" ? 2.0 : tier === "ex_club" ? 1.35 : 1.0 };
}

// ------------------------------------------------------------------ #20 Targeted Scrim Blocks (NO random leaks per user choice)
const SCRIM_FOCUSES = {
  kickoffs: { id: "kickoffs", label: { en: "Kickoff Patterns", ru: "Отработка кикоффов", de: "Kickoff-Muster" }, ratingBonus: 1.1, chemBonus: 2 },
  anti_demo: { id: "anti_demo", label: { en: "Anti-Demo Awareness", ru: "Анти-демо позиционирование", de: "Anti-Demo-Positionierung" }, ratingBonus: 1.0, chemBonus: 2 },
  passing_chem: { id: "passing_chem", label: { en: "Passing & Teamplay", ru: "Пасовые комбинации и химия", de: "Passspiel & Chemie" }, ratingBonus: 0.8, chemBonus: 5 },
  tryout_eval: { id: "tryout_eval", label: { en: "Lineup / Role Testing", ru: "Проверка ролей и ротации", de: "Rollen-Test" }, ratingBonus: 0.9, chemBonus: 3 },
};

// ------------------------------------------------------------------ #22 Wealth & Star-Weighted LAN Bootcamp (NO visas!)
const FLAGSHIP_ORG_RE = /falcons|gentle\s*mates|vitality|karmine|kc|nrg|g2|liquid|bds|spacestation|ssg|furia|gen\.?g|dignitas|shopify|complexity|cloud9|moist|nip|ninjas/i;

function isRichFlagshipOrg(/** @type {any} */ team) {
  if (!team) return false;
  if (FLAGSHIP_ORG_RE.test(String(team.name || ""))) return true;
  if (Number(team.budget) >= 450000 || Number(team.prestige) >= 78) return true;
  return false;
}

/**
 * Author requirement (#22): richer orgs (Falcons, Gentle Mates, etc.) OR poorer orgs with a Zen-tier superstar (90+ OVR)
 * almost always fund early 10-day bootcamp to avoid jetlag!
 */
function earlyBootcampFundingChance(/** @type {{ team: any, maxRosterOvr: number }} */ o) {
  const flagship = isRichFlagshipOrg(o.team);
  const wealthScore = flagship ? 1.0 : clamp((Number(o.team?.budget) || 80000) / 400000, 0.1, 0.95);
  const starScore = clamp(((Number(o.maxRosterOvr) || 75) - 82) / 10, 0, 1); // 92 OVR Zen-tier -> 1.0
  if (flagship || Number(o.maxRosterOvr) >= 90) return clamp(0.92 + starScore * 0.07, 0.92, 0.99);
  return clamp(0.18 + wealthScore * 0.55 + starScore * 0.45, 0.15, 0.95);
}

// ------------------------------------------------------------------ #24 Personality-Driven Secret Tryouts (Author Requirement!)
/**
 * Evaluates whether an AI teammate will accept/initiate a secret tryout for another org:
 * - High relations + good results => Loyal = 0, Situational = 0 UNLESS underdog Top-20..30 team gets a Top-3/Top-5 giant call!
 * - Rat => tempted on minor slumps or any step-up offer.
 */
function evaluateAiSecretTryout(/** @type {{
  archetype: "loyal"|"situational"|"rat",
  relationScore: number,
  currentTeamRank: number,
  suitorTeamRank: number,
  recentWinRate: number,
  dramaFactor?: number
}} */ o) {
  const df = Number(o.dramaFactor) || 1;
  const goodRel = Number(o.relationScore) >= 25;
  const strongResults = Number(o.recentWinRate) >= 0.58;
  const giantCallToUnderdog = Number(o.currentTeamRank) >= 16 && Number(o.suitorTeamRank) <= 5;
  const stepUp = Number(o.suitorTeamRank) < Number(o.currentTeamRank) - 2;

  if (!stepUp && goodRel && strongResults) return { willTryout: false, probability: 0, reason: "happy-winner" };

  let prob = 0;
  if (o.archetype === "loyal") {
    if (goodRel && strongResults) prob = 0;
    else if (goodRel) prob = giantCallToUnderdog ? 0.04 : 0.02;
    else prob = strongResults ? 0.08 : 0.22;
  } else if (o.archetype === "situational") {
    if (goodRel && strongResults) {
      // Author's exact nuance: even with good relations & overperforming results for a Top-30 team, a Top-3/Top-5 giant call can tempt them!
      prob = giantCallToUnderdog ? 0.34 : 0.02;
    } else if (goodRel) {
      prob = giantCallToUnderdog ? 0.5 : 0.14;
    } else {
      prob = stepUp ? 0.55 : 0.28;
    }
  } else {
    // rat
    prob = goodRel && strongResults ? (giantCallToUnderdog ? 0.65 : 0.18) : stepUp ? 0.78 : 0.45;
  }

  const finalProb = clamp(r1(prob * df * 100) / 100, 0, 0.92);
  return { willTryout: finalProb >= 0.3, probability: finalProb, giantCallToUnderdog };
}

// ------------------------------------------------------------------ #27 Wealth-Weighted Org Financial Crisis (Author Requirement!)
/**
 * Rich/popular flagship orgs (Falcons, Gentle Mates, Vitality, KC, NRG, etc.) have 0.0% chance of wage delays/bankruptcy!
 * Poor/unknown Tier-2/3 orgs carry realistic low probability scaled by dramaFactor.
 */
function orgCrisisRisk(/** @type {{ team: any, dramaFactor?: number }} */ o) {
  if (!o.team || isRichFlagshipOrg(o.team)) return 0;
  const budget = Number(o.team.budget) || 0;
  const prestige = Number(o.team.prestige) || 40;
  if (budget >= 300000 || prestige >= 72) return 0;
  const poverty = clamp(1 - budget / 250000, 0.15, 1);
  const obscurity = clamp(1 - prestige / 75, 0.1, 1);
  return clamp(r1(0.06 * poverty * obscurity * (Number(o.dramaFactor) || 1) * 1000) / 1000, 0, 0.14);
}

// ------------------------------------------------------------------ #28 Teamhouse Living Events (12 dynamic scenarios)
const TEAMHOUSE_EVENTS = [
  {
    id: "late_grind_noise",
    title: { en: "2 AM Ranked Screaming", ru: "Крики в ранкеде в 2 ночи", de: "Ranked-Geschrei um 2 Uhr" },
    body: { en: "{mate} is tilting loudly in 2v2 voice comms right next to your room before scrim day.", ru: "{mate} орёт в войсе в 2 ночи прямо за стенкой накануне скрим-дня.", de: "{mate} schreit um 2 Uhr morgens nebenan im Ranked." },
    choices: [
      { id: "confront", label: { en: "Confront angrily", ru: "Жёстко наехать", de: "Hart konfrontieren" }, chem: -16, mind: -4, conflict: true },
      { id: "talk_calm", label: { en: "Talk calmly tomorrow", ru: "Спокойно поговорить утром", de: "Ruhig besprechen" }, chem: +3, mind: -2, conflict: false },
      { id: "join_q", label: { en: "Hop in 2s with them", ru: "Залететь с ним в 2v2", de: "Mit in 2s gehen" }, chem: +10, fatigue: +8, conflict: false },
    ],
  },
  {
    id: "vod_argument",
    title: { en: "Heated VOD Review in the Lounge", ru: "Жаркий разбор реплеев в гостиной", de: "Hitzige VOD-Analyse" },
    body: { en: "{mate} blames your third-man rotations for the last scrim loss in front of everyone.", ru: "{mate} при всех обвиняет твои ротации в последнем поражении на скриме.", de: "{mate} gibt deinen Rotationen vor allen die Schuld." },
    choices: [
      { id: "clap_back", label: { en: "Fire back with their stats", ru: "Ответить его статой и ошибками", de: "Mit seinen Fehlern kontern" }, chem: -20, mind: -5, conflict: true },
      { id: "own_it", label: { en: "Own mistakes & reset", ru: "Признать ошибки и сбросить напряжение", de: "Fehler annehmen & Reset" }, chem: +8, mind: +3, conflict: false },
    ],
  },
  {
    id: "kitchen_chores",
    title: { en: "Teamhouse Kitchen Disaster", ru: "Бардак на кухне тимхауса", de: "Küchen-Chaos im Teamhaus" },
    body: { en: "Dishes piled up all week and {mate} refuses to clean up before the org content shoot.", ru: "Гора посуды за всю неделю, а {mate} отказывается убирать перед съёмкой орги.", de: "Geschirr stapelt sich und {mate} weigert sich aufzuräumen." },
    choices: [
      { id: "fight", label: { en: "Argue over house rules", ru: "Устроить скандал по правилам дома", de: "Streit über Hausregeln" }, chem: -14, mind: -3, conflict: true },
      { id: "cleaner", label: { en: "Split a cleaner & laugh it off", ru: "Вызвать клининг и перевести в шутку", de: "Reinigung teilen" }, chem: +6, mind: +4, conflict: false },
    ],
  },
  {
    id: "team_dinner",
    title: { en: "Late-Night Team Dinner", ru: "Совместный ужин после праков", de: "Gemeinsames Abendessen" },
    body: { en: "{mate} suggests cooking together and watching old RLCS LAN finals instead of extra solo queue.", ru: "{mate} предлагает вместе приготовить ужин и пересмотреть старые финалы RLCS вместо соло-ранкеда.", de: "{mate} schlägt gemeinsames Kochen und alte LAN-Finals vor." },
    choices: [
      { id: "join", label: { en: "Join the team night", ru: "Остаться с командой", de: "Mitmachen" }, chem: +11, mind: +6, fatigue: -4, conflict: false },
      { id: "grind", label: { en: "Skip it and grind freeplay", ru: "Отказаться ради фриплея", de: "Lieber Freeplay grinden" }, chem: -5, fatigue: +5, conflict: false },
    ],
  },
];

/**
 * The same evenings as a manager sees them: he does not play and does not live there, so it is about two of his players, and
 * the answers are a manager's. The choices keep their ids and what they do.
 */
const TEAMHOUSE_FOR_MANAGERS = {
  late_grind_noise: {
    body: { en: "{mate} is tilting loudly in 2v2 voice comms at 2 AM. {other} in the next room cannot sleep before scrim day.", ru: "{mate} орёт в войсе в 2 ночи. {other} за стенкой не может уснуть накануне скрим-дня.", de: "{mate} schreit um 2 Uhr morgens im Ranked. {other} im Zimmer nebenan findet vor dem Scrim-Tag keinen Schlaf." },
    choices: { confront: { en: "Give a warning", ru: "Сделать выговор", de: "Verwarnen" }, talk_calm: { en: "Talk to both tomorrow", ru: "Поговорить с обоими утром", de: "Morgen mit beiden reden" }, join_q: { en: "Let them play it off together", ru: "Пусть сыграют вместе", de: "Zusammen spielen lassen" } },
  },
  vod_argument: {
    body: { en: "{mate} blames the rotations of {other} for the last scrim loss in front of everyone.", ru: "{mate} при всех обвиняет ротации {other} в последнем поражении на скриме.", de: "{mate} gibt vor allen den Rotationen von {other} die Schuld an der letzten Scrim-Niederlage." },
    choices: { clap_back: { en: "Let them argue it out", ru: "Пусть разберутся сами", de: "Ausstreiten lassen" }, own_it: { en: "Step in & look at it calmly", ru: "Вмешаться и спокойно разобрать", de: "Eingreifen und ruhig anschauen" } },
  },
  kitchen_chores: {
    choices: { fight: { en: "Lay down house rules", ru: "Жёстко ввести правила дома", de: "Hausregeln durchsetzen" }, cleaner: { en: "Pay for a cleaner", ru: "Оплатить клининг", de: "Eine Reinigung bezahlen" } },
  },
  team_dinner: {
    choices: { join: { en: "Give them the evening off", ru: "Дать команде свободный вечер", de: "Den Abend freigeben" }, grind: { en: "No, training comes first", ru: "Нет, тренировка важнее", de: "Nein, Training geht vor" } },
  },
};
/** an evening for this career @param {any} ev @param {boolean} manager */
function teamhouseEvent(ev, manager) {
  const own = manager ? /** @type {any} */ (TEAMHOUSE_FOR_MANAGERS)[ev.id] : null;
  if (!own) return ev;
  return { ...ev, body: own.body || ev.body, choices: ev.choices.map((/** @type {any} */ c) => ({ ...c, label: own.choices[c.id] || c.label })) };
}

module.exports = {
  clamp,
  r1,
  META_ERAS,
  eraForSeason,
  eraRatingDelta,
  PITSTOP_DIRECTIVES,
  analyzeGameTelemetry,
  defaultClauses,
  isContractJailed,
  evaluateEmergencySubEligibility,
  evaluateEmergencySubOutcome,
  DEPARTURE_DRAMA,
  computeDerbyHeat,
  SCRIM_FOCUSES,
  isRichFlagshipOrg,
  earlyBootcampFundingChance,
  evaluateAiSecretTryout,
  orgCrisisRisk,
  TEAMHOUSE_EVENTS,
  teamhouseEvent,
};
