// @ts-check
"use strict";

/**
 * Pure models for media-agents-drama:
 * Agents, Package Deals, Transfer Insiders, Real Sponsor Brands (Clean & Shady),
 * Invitation-only Scene Podcasts, TwitLonger Builder, and Limited Merch/Controller Drops.
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));

// ------------------------------------------------------------------ Agent Archetypes
const NONE_AGENT = {
  id: "none",
  name: "Self-Represented",
  agency: "Independent",
  monogram: "ME",
  accent: "#64748b",
  fee: 0,
  salaryMult: 1.0,
  orgFriction: 0,
  leakRisk: 0,
  switchCost: 0,
  minOvr: 0,
  minFollowers: 0,
  allowClub: false,
  label: { en: "Self-Represented (0%)", ru: "Без агента (0%)", de: "Selbstvertreten (0%)" },
  desc: {
    en: "No representation yet. Build your OVR, join a stack/club, or grow a following to attract real agents.",
    ru: "Пока без агента. Подними OVR, попади в клуб/стак или набери аудиторию, чтобы тобой заинтересовались агенты.",
    de: "Noch ohne Agent. Steigere OVR oder Follower, um echte Agenten anzuziehen.",
  },
};

const AGENTS = {
  family_friend: {
    id: "family_friend",
    name: "Sam Mercer",
    agency: "Mercer Representation",
    monogram: "SM",
    accent: "#38bdf8",
    fee: 0.03,
    salaryMult: 1.04,
    orgFriction: 0,
    leakRisk: 0.06,
    switchCost: 1500,
    minOvr: 62,
    minFollowers: 1500,
    allowClub: true,
    allowStack: true,
    label: { en: "Family Friend (3%)", ru: "Друг семьи (3%)", de: "Familienfreund (3%)" },
    desc: {
      en: "Cheap & completely loyal, zero drama — modest Tier-2/3 connections, great first step.",
      ru: "Минимальная комиссия 3% и полная верность, без сливов — скромные связи, идеальный старт.",
      de: "Günstig (3 %) und loyal, kaum Kontakte, ideal für den Einstieg.",
    },
  },
  diplomat: {
    id: "diplomat",
    name: "Elena Vance",
    agency: "Vance Pro Sports",
    monogram: "EV",
    accent: "#e5b453",
    fee: 0.08,
    salaryMult: 1.14,
    orgFriction: 2,
    leakRisk: 0.12,
    switchCost: 8000,
    minOvr: 74,
    minFollowers: 15000,
    allowClub: true,
    allowStack: false,
    label: { en: "The Diplomat (8%)", ru: "Дипломат (8%)", de: "Die Diplomatin (8%)" },
    desc: {
      en: "Protects your reputation, secures player-friendly contract clauses & boosts brand deals (+14%).",
      ru: "Бережёт репутацию, выбивает мягкие клаусулы контракта и усиливает спонсорские сделки (+14%).",
      de: "Schützt deinen Ruf, verhandelt faire Klauseln & stärkt Deals (+14 %).",
    },
  },
  shark: {
    id: "shark",
    name: "Viktor Kaine",
    agency: "Kaine Apex Management",
    monogram: "VK",
    accent: "#f43f5e",
    fee: 0.15,
    salaryMult: 1.35,
    orgFriction: -8,
    leakRisk: 0.28,
    switchCost: 20000,
    minOvr: 84,
    minFollowers: 75000,
    allowClub: false,
    allowStack: false,
    allowTitle: true,
    label: { en: "Super-Agent Shark (15%)", ru: "Суперагент-акула (15%)", de: "Super-Agent Hai (15%)" },
    desc: {
      en: "Extracts 1.35× salaries & sponsor retainers, opens Tier-1 doors early & plants insider leaks — orgs dread him.",
      ru: "Выбивает ×1.35 зарплату и спонсоров, вскрывает тир-1 двери и сливает слухи инсайдерам — орги его боятся.",
      de: "Holt 1,35× Gehalt raus, öffnet Tier-1-Türen & streut Insider-Leaks.",
    },
  },
};

function agentEligibility(/** @type {any} */ ag, /** @type {{ ovr: number, followers: number, hasClub: boolean, hasStack: boolean, hasTitle: boolean }} */ p) {
  if (!ag || ag.id === "none") return { ok: true, reason: "" };
  const ok =
    p.ovr >= (ag.minOvr || 0) ||
    p.followers >= (ag.minFollowers || 0) ||
    (ag.allowClub && p.hasClub) ||
    (ag.allowStack && p.hasStack) ||
    (ag.allowTitle && p.hasTitle);
  return {
    ok,
    ovrPct: ag.minOvr ? clamp(p.ovr / ag.minOvr, 0, 1) : 1,
    folPct: ag.minFollowers ? clamp(p.followers / ag.minFollowers, 0, 1) : 1,
  };
}

// ------------------------------------------------------------------ Sponsor Categories & 20-Brand Catalog
// 18 distinct non-conflicting slots so established pros can stack 15-18 clean/shady deals simultaneously!
const SPONSOR_CATEGORIES = {
  peripherals: { id: "peripherals", payMult: 1.1, scamRisk: 0, label: { en: "Controllers & Peripherals", ru: "Контроллеры и периферия", de: "Controller & Peripherie" } },
  audio: { id: "audio", payMult: 1.25, scamRisk: 0, label: { en: "Audio & Headsets", ru: "Гарнитуры и микрофоны", de: "Audio & Headsets" } },
  monitors: { id: "monitors", payMult: 1.35, scamRisk: 0, label: { en: "360Hz Monitors", ru: "Мониторы 360Hz", de: "360Hz Monitore" } },
  chairs: { id: "chairs", payMult: 1.2, scamRisk: 0, label: { en: "Esports Seating", ru: "Игровые кресла", de: "Gaming-Stühle" } },
  pc_hardware: { id: "pc_hardware", payMult: 1.55, scamRisk: 0, label: { en: "PC Hardware & GPUs", ru: "Железо и ПК", de: "PC-Hardware" } },
  energy: { id: "energy", payMult: 1.4, scamRisk: 0, label: { en: "Energy Drinks", ru: "Энергетики", de: "Energy-Drinks" } },
  hydration: { id: "hydration", payMult: 1.15, scamRisk: 0, label: { en: "Hydration & Nutrition", ru: "Напитки и гидратация", de: "Hydration & Fokus" } },
  apparel: { id: "apparel", payMult: 1.3, scamRisk: 0, label: { en: "Streetwear & Apparel", ru: "Стритвир и одежда", de: "Mode & Streetwear" } },
  footwear: { id: "footwear", payMult: 1.4, scamRisk: 0, label: { en: "Sneakers & Footwear", ru: "Кроссовки и обувь", de: "Sneaker & Schuhe" } },
  eyewear: { id: "eyewear", payMult: 1.1, scamRisk: 0, label: { en: "Gaming Eyewear", ru: "Очки для гейминга", de: "Gaming-Brillen" } },
  telecom: { id: "telecom", payMult: 1.35, scamRisk: 0, label: { en: "Fiber & Low-Ping ISP", ru: "Оптоволокно и провайдер", de: "Glasfaser & Internet" } },
  fintech: { id: "fintech", payMult: 1.5, scamRisk: 0, label: { en: "Fintech & Cards", ru: "Финтех и карты", de: "Fintech & Karten" } },
  watches: { id: "watches", payMult: 1.75, scamRisk: 0, label: { en: "Luxury Timepieces", ru: "Люксовые часы", de: "Luxusuhren" } },
  auto: { id: "auto", payMult: 1.85, scamRisk: 0, label: { en: "Automotive", ru: "Автобренды", de: "Automobil" } },
  airlines: { id: "airlines", payMult: 1.6, scamRisk: 0, label: { en: "Global Airlines", ru: "Авиакомпании", de: "Airlines & Reisen" } },
  shady_crypto: { id: "shady_crypto", payMult: 2.2, scamRisk: 0.42, label: { en: "Shady Crypto Token", ru: "Серый крипто-токен", de: "Riskantes Krypto" } },
  shady_cases: { id: "shady_cases", payMult: 2.05, scamRisk: 0.36, label: { en: "Shady Case Opening", ru: "Серые кейсы", de: "Riskante Cases" } },
  shady_betting: { id: "shady_betting", payMult: 2.4, scamRisk: 0.46, label: { en: "Offshore Sportsbook", ru: "Офшорная букмекерка", de: "Offshore-Buchmacher" } },
};

const SPONSOR_BRANDS = [
  {
    id: "hyperpad",
    brand: "HyperPad Gear",
    monogram: "HP",
    logoKind: "controller",
    accent: "#38bdf8",
    category: "peripherals",
    payMult: 1.0,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 4000,
    minOvr: 70,
    allowClub: true,
    tagline: {
      en: "Esports controllers & low-latency cables. Safe starter sponsor with steady weekly retainer.",
      ru: "Киберспортивные контроллеры и кабели. Надёжный стартовый спонсор со стабильной выплатой.",
      de: "Esports-Controller & Kabel. Sicherer Einstiegs-Sponsor mit stabilem Einkommen.",
    },
  },
  {
    id: "apexgrip",
    brand: "ApexGrip Pro",
    monogram: "AG",
    logoKind: "controller",
    accent: "#06b6d4",
    category: "peripherals",
    payMult: 1.45,
    scamRisk: 0,
    shady: false,
    durationDays: 105,
    minFollowers: 22000,
    minOvr: 80,
    allowClub: false,
    tagline: {
      en: "Hall-effect pro controllers built for LAN finals. Big upgrade over entry peripheral deals.",
      ru: "Про-контроллеры на датчиках Холла для LAN-финалов. Серьёзный апгрейд по девайсам.",
      de: "Hall-Effect Pro-Controller für LAN-Finals.",
    },
  },
  {
    id: "voltedge",
    brand: "VoltEdge Audio",
    monogram: "VE",
    logoKind: "headset",
    accent: "#22d3ee",
    category: "audio",
    payMult: 1.3,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 10000,
    minOvr: 75,
    allowClub: false,
    tagline: {
      en: "LAN-grade headsets & studio broadcast mics. Clean audio slot, stacks with controllers.",
      ru: "Про-гарнитуры и студийные микрофоны. Свободно стакается с контроллерами и креслами.",
      de: "Pro-Headsets & Mikrofone – kombinierbar mit Controller-Deals.",
    },
  },
  {
    id: "framezero",
    brand: "FrameZero 360Hz",
    monogram: "FZ",
    logoKind: "monitor",
    accent: "#60a5fa",
    category: "monitors",
    payMult: 1.35,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 14000,
    minOvr: 76,
    allowClub: false,
    tagline: {
      en: "OLED 360Hz esports monitors trusted on main stages. Zero scandal risk.",
      ru: "OLED-мониторы 360Hz для про-сцены. Чистый имидж и стабильный еженедельный чек.",
      de: "360Hz OLED-Esports-Monitore für die Hauptbühne.",
    },
  },
  {
    id: "titanmesh",
    brand: "TitanMesh Seating",
    monogram: "TM",
    logoKind: "chair",
    accent: "#94a3b8",
    category: "chairs",
    payMult: 1.2,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 8000,
    minOvr: 73,
    allowClub: true,
    tagline: {
      en: "Ergonomic tournament chairs featured behind every pro stream cam.",
      ru: "Эргономичные турнирные кресла в кадре у каждого топ-стримера.",
      de: "Ergonomische Turnier-Stühle für Stream & Bootcamp.",
    },
  },
  {
    id: "nebula_silicon",
    brand: "Nebula Silicon",
    monogram: "NS",
    logoKind: "chip",
    accent: "#818cf8",
    category: "pc_hardware",
    payMult: 1.55,
    scamRisk: 0,
    shady: false,
    durationDays: 105,
    minFollowers: 26000,
    minOvr: 81,
    allowClub: false,
    tagline: {
      en: "Flagship GPU & custom tournament PC partner. Prestigious tech-tier weekly pay.",
      ru: "Флагманский бренд видеокарт и кастомных ПК. Престижный контракт высшего уровня.",
      de: "Flaggschiff-GPU & Turnier-PC-Partner.",
    },
  },
  {
    id: "apex_fuel",
    brand: "Apex Fuel",
    monogram: "AF",
    logoKind: "energy",
    accent: "#84cc16",
    category: "energy",
    payMult: 1.45,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 15000,
    minOvr: 77,
    allowClub: false,
    tagline: {
      en: "High-visibility esports energy drink. Warning: conflicts with most pro club energy sponsors!",
      ru: "Громкий киберспортивный энергетик. Внимание: конфликтует с энергетиком твоего клуба!",
      de: "Bekannter Esports-Energydrink. Achtung: Konflikt mit Club-Sponsoren möglich!",
    },
  },
  {
    id: "voltrush",
    brand: "VoltRush Zero",
    monogram: "VR",
    logoKind: "energy",
    accent: "#facc15",
    category: "energy",
    payMult: 1.7,
    scamRisk: 0,
    shady: false,
    durationDays: 105,
    minFollowers: 42000,
    minOvr: 83,
    allowClub: false,
    tagline: {
      en: "Global motorsport-tier energy giant. Huge pay, but clashes with club energy deals.",
      ru: "Мировой гигант энергетиков уровня Формулы-1. Огромная ставка, но конфликт с клубом.",
      de: "Globaler Energy-Gigant – hohe Gage, aber Club-Konflikt möglich.",
    },
  },
  {
    id: "pulsedrop",
    brand: "PulseDrop Labs",
    monogram: "PD",
    logoKind: "hydration",
    accent: "#2dd4bf",
    category: "hydration",
    payMult: 1.15,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 6000,
    minOvr: 72,
    allowClub: true,
    tagline: {
      en: "Zero-sugar esports electrolytes & focus mixes. Never clashes with energy drinks!",
      ru: "Электролиты и напитки для концентрации без сахара. Не конфликтует с энергетиками!",
      de: "Zuckerfreie Elektrolyte – kein Konflikt mit Energy-Drinks!",
    },
  },
  {
    id: "opticshift",
    brand: "OpticShift Lenses",
    monogram: "OS",
    logoKind: "eyewear",
    accent: "#34d399",
    category: "eyewear",
    payMult: 1.1,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 5000,
    minOvr: 71,
    allowClub: true,
    tagline: {
      en: "Blue-light gaming eyewear & stage glasses. Easy extra income stream.",
      ru: "Очки для долгих праков и яркого света LAN-сцены. Отличный доп. доход.",
      de: "Blaulicht-Gaming-Brillen – leicht kombinierbares Zusatzeinkommen.",
    },
  },
  {
    id: "kuro_wear",
    brand: "Kuro Streetwear",
    monogram: "KS",
    logoKind: "apparel",
    accent: "#a855f7",
    category: "apparel",
    payMult: 1.3,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 18000,
    minOvr: 76,
    allowClub: false,
    tagline: {
      en: "Tokyo-inspired lifestyle label. Clean brand image and strong creator crossover.",
      ru: "Токийский стритвир-бренд. Чистый стиль и сильная синергия с медийкой.",
      de: "Streetwear-Label mit starkem Creator-Image.",
    },
  },
  {
    id: "stridelab",
    brand: "StrideLab Athletics",
    monogram: "SL",
    logoKind: "footwear",
    accent: "#fb7185",
    category: "footwear",
    payMult: 1.4,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 24000,
    minOvr: 79,
    allowClub: false,
    tagline: {
      en: "Limited-edition LAN tunnel sneakers & pro walkout footwear.",
      ru: "Лимитированные кроссовки для выходов на LAN-сцену. Стакается с одеждой.",
      de: "Limitierte Walkout-Sneaker für LAN-Bühnen.",
    },
  },
  {
    id: "pinglock",
    brand: "PingLock Fiber",
    monogram: "PL",
    logoKind: "telecom",
    accent: "#0ea5e9",
    category: "telecom",
    payMult: 1.35,
    scamRisk: 0,
    shady: false,
    durationDays: 90,
    minFollowers: 16000,
    minOvr: 77,
    allowClub: false,
    tagline: {
      en: "Dedicated gaming fiber & routing network. Every pro wants 12ms ping.",
      ru: "Игровое оптоволокно и маршрутизация трафика. Чистый бренд с отличной ставкой.",
      de: "Gaming-Glasfaser & Low-Ping-Routing.",
    },
  },
  {
    id: "vaultpay",
    brand: "VaultPay Digital",
    monogram: "VP",
    logoKind: "fintech",
    accent: "#10b981",
    category: "fintech",
    payMult: 1.5,
    scamRisk: 0,
    shady: false,
    durationDays: 105,
    minFollowers: 32000,
    minOvr: 82,
    allowClub: false,
    tagline: {
      en: "Licensed international banking card for touring pros and prize transfers.",
      ru: "Международная банковская карта для про-игроков и призовых. Надёжный финтех.",
      de: "Lizenzierte Banking-Karte für Profi-Spieler.",
    },
  },
  {
    id: "chronovex",
    brand: "ChronoVex Geneve",
    monogram: "CV",
    logoKind: "watch",
    accent: "#e5b453",
    category: "watches",
    payMult: 1.75,
    scamRisk: 0,
    shady: false,
    durationDays: 120,
    minFollowers: 50000,
    minOvr: 84,
    allowClub: false,
    tagline: {
      en: "Swiss luxury chronographs worn on Major trophy lifts. Pure prestige.",
      ru: "Швейцарские люксовые хронографы для звёзд Мейджоров. Максимальный статус.",
      de: "Schweizer Luxusuhren für Major-Stars.",
    },
  },
  {
    id: "veloce",
    brand: "Veloce Motors",
    monogram: "VM",
    logoKind: "auto",
    accent: "#ef4444",
    category: "auto",
    payMult: 1.85,
    scamRisk: 0,
    shady: false,
    durationDays: 120,
    minFollowers: 65000,
    minOvr: 85,
    allowClub: false,
    tagline: {
      en: "Flagship automotive ambassador contract reserved for elite RLCS stars.",
      ru: "Флагманский автоконтракт только для звёзд уровня топ-RLCS.",
      de: "Flaggschiff-Automobilvertrag für absolute RLCS-Stars.",
    },
  },
  {
    id: "aerojet",
    brand: "AeroJet Global",
    monogram: "AJ",
    logoKind: "airline",
    accent: "#3b82f6",
    category: "airlines",
    payMult: 1.6,
    scamRisk: 0,
    shady: false,
    durationDays: 120,
    minFollowers: 45000,
    minOvr: 83,
    allowClub: false,
    tagline: {
      en: "International business-class airline partner for worldwide LAN travel.",
      ru: "Международная авиакомпания для перелётов на LAN по всему миру.",
      de: "Internationale Airline-Partnerschaft für LAN-Reisen.",
    },
  },
  {
    id: "moonboost",
    brand: "MoonBoost Coin",
    monogram: "MB",
    logoKind: "crypto",
    accent: "#f97316",
    category: "shady_crypto",
    payMult: 2.2,
    scamRisk: 0.42,
    shady: true,
    durationDays: 60,
    minFollowers: 12000,
    minOvr: 73,
    allowClub: false,
    tagline: {
      en: "Unregulated meme-crypto token paying 2.2× market rate. High chance of a rug-pull scandal!",
      ru: "Серый крипто-токен с оплатой ×2.2 от рынка. Высокий риск скама и громкого скандала!",
      de: "Unregulierter Krypto-Token (2,2× Gage). Hohes Rug-Pull-Skandalrisiko!",
    },
  },
  {
    id: "craterush",
    brand: "CrateRush.gg",
    monogram: "CR",
    logoKind: "cases",
    accent: "#ec4899",
    category: "shady_cases",
    payMult: 2.05,
    scamRisk: 0.36,
    shady: true,
    durationDays: 60,
    minFollowers: 15000,
    minOvr: 74,
    allowClub: false,
    tagline: {
      en: "Shady case-opening & skins roulette site. Fast cash, heavy backlash if exposed.",
      ru: "Серый сайт с кейсами и рулеткой. Быстрые деньги, но жёсткий хейт комьюнити при сливе.",
      de: "Fragwürdige Case-/Roulette-Seite. Schnelles Geld, hohes Shitstorm-Risiko.",
    },
  },
  {
    id: "novabet",
    brand: "NovaBet Arena",
    monogram: "NB",
    logoKind: "betting",
    accent: "#e11d48",
    category: "shady_betting",
    payMult: 2.4,
    scamRisk: 0.48,
    shady: true,
    durationDays: 75,
    minFollowers: 28000,
    minOvr: 79,
    allowClub: false,
    tagline: {
      en: "Offshore esports sportsbook paying massive 2.4× retainers — extreme rug-pull & RLCS heat risk.",
      ru: "Офшорная букмекерка с крупной ставкой ×2.4 — экстремальный риск скандала и удара по репутации.",
      de: "Offshore-Buchmacher mit 2,4× Gage – extremes Skandalrisiko.",
    },
  },
];

function sponsorEligibility(/** @type {any} */ brand, /** @type {{ ovr: number, followers: number, hasClub: boolean }} */ p) {
  if (!brand) return { ok: false, ovrPct: 0, folPct: 0 };
  const ovr = Number(p.ovr) || 50;
  const fol = Math.max(0, Number(p.followers) || 0);
  const minOvr = Number(brand.minOvr) || 70;
  const minFol = Number(brand.minFollowers) || 0;
  // Require real competitive credibility OR genuine breakout creator audience (2.5× minFollowers) —
  // an unknown 50-OVR Free Agent with 13K Y followers cannot sign mid-tier/pro brand retainers!
  const byPro = ovr >= minOvr && (p.hasClub || fol >= Math.round(minFol * 0.4));
  const byClubStarter = !!(brand.allowClub && p.hasClub && ovr >= Math.max(66, minOvr - 4));
  const byCreator = minFol > 0 && fol >= Math.round(minFol * 2.5) && (ovr >= 66 || fol >= 35000);
  const ok = byPro || byClubStarter || byCreator;
  return {
    ok,
    ovrPct: minOvr ? clamp(ovr / minOvr, 0, 1) : 1,
    folPct: minFol ? clamp(fol / minFol, 0, 1) : 1,
  };
}

function estimateSponsorPay(/** @type {any} */ brand, /** @type {{ followers: number, ovr?: number, hasClub?: boolean, agentMult?: number, scale?: number, deliverableLoad?: string, durationDays?: number, negotiatedMult?: number }} */ ctx) {
  const reach = Math.max(0, Number(ctx.followers) || 0);
  const ovr = Number(ctx.ovr) || 68;
  const hasClub = ctx.hasClub !== false;
  const mult = Number(brand?.payMult) || 1;
  const agMult = Number(ctx.agentMult) || 1;
  const delMult = ctx.deliverableLoad === "heavy" ? 1.22 : ctx.deliverableLoad === "light" ? 0.85 : 1.0;
  const durMult = Number(ctx.durationDays) >= 150 ? 1.08 : Number(ctx.durationDays) <= 45 ? 0.94 : 1.0;
  const negMult = clamp(Number(ctx.negotiatedMult) || 1, 0.85, 1.35);
  // Grounded Rocket League personal sponsor retainers (NEVER $6,000/mo for a 50-67 OVR rookie!):
  //  - Semi-pro 67 OVR FA w/ 13K fans: ~$220-$320/mo ($55-$80/wk)
  //  - Bubble/Tier-2 76 OVR in Club w/ 25K fans: ~$650-$1,050/mo ($160-$260/wk)
  //  - RLCS LAN Pro 85 OVR w/ 80K fans: ~$1,400-$2,300/mo ($350-$575/wk)
  //  - World Champ Mega-Star 92 OVR w/ 300K fans: ~$3,000-$5,000/mo ($750-$1,250/wk)
  const folVal = Math.sqrt(reach) * 2.4;
  const ovrVal = Math.max(0, ovr - 64) * 28;
  const clubMult = hasClub ? 1.12 : (reach >= 50000 ? 1.0 : 0.65);
  const monthly = Math.max(80, Math.round((80 + folVal + ovrVal) * clubMult * mult * agMult * delMult * durMult * negMult));
  return { monthly, weekly: Math.max(20, Math.round(monthly / 4)) };
}

const SPONSOR_DELIVERABLE_LOADS = {
  light: { id: "light", payMult: 0.85, mindCost: 0, label: { en: "Light (0.85×)", ru: "Лёгкий (×0.85)", de: "Leicht (0,85×)" } },
  standard: { id: "standard", payMult: 1.0, mindCost: 1, label: { en: "Standard (1.0×)", ru: "Стандарт (×1.0)", de: "Standard (1,0×)" } },
  heavy: { id: "heavy", payMult: 1.28, mindCost: 3, label: { en: "Heavy (+28% $)", ru: "Плотный (+28% $)", de: "Stark (+28 % $)" } },
};

function evaluateSponsorNegotiation(/** @type {{ brand: any, profile: { ovr: number, followers: number, hasClub?: boolean }, agent?: any, askPct: number, roll?: number }} */ o) {
  const ask = clamp(Number(o.askPct) || 0, 0, 0.35);
  if (ask <= 0.01) return { outcome: "accepted", finalMult: 1.0, leverage: 1 };
  const b = o.brand || {};
  const p = o.profile || { ovr: 70, followers: 0 };
  const agBonus = Number(o.agent?.salaryMult) ? (Number(o.agent.salaryMult) - 1) * 1.4 : 0;
  const ovrEdge = Math.max(0, (Number(p.ovr) || 60) - (Number(b.minOvr) || 70)) * 0.035;
  const folEdge = b.minFollowers ? clamp((Number(p.followers) || 0) / b.minFollowers - 1, 0, 2.5) * 0.14 : 0.1;
  const leverage = clamp(0.42 + ovrEdge + folEdge + agBonus + (p.hasClub ? 0.08 : 0), 0.15, 0.96);
  const acceptChance = clamp(leverage - ask * 1.65, 0.08, 0.92);
  const walkChance = clamp(ask * 1.35 - leverage * 0.45, 0.05, 0.65);
  const r = o.roll != null ? Number(o.roll) : 0.5;
  if (r < acceptChance) return { outcome: "accepted", finalMult: Math.round((1 + ask) * 100) / 100, leverage };
  if (r > 1 - walkChance) return { outcome: "walked", finalMult: 1.0, leverage };
  const counterMult = Math.round((1 + ask * 0.52) * 100) / 100;
  return { outcome: "counter", finalMult: counterMult, leverage };
}

// ------------------------------------------------------------------ Scene Podcasts (Invitation-Only!)
const PODCAST_SHOWS = [
  { id: "chalked", name: "Chalked Cast", host: "JohnnyBoi_i & CJCJ", accent: "#f59e0b" },
  { id: "first_touch", name: "First Touch", host: "Roll Dizz, Bates & Dazerin", accent: "#38bdf8" },
  { id: "rizzo_show", name: "The Rizzo Show", host: "Rizzo", accent: "#a855f7" },
];

const PODCAST_QUESTIONS = [
  {
    id: "region_debate",
    q: { en: "Be honest on air: is Europe genuinely deeper than North America this season?", ru: "Честно в эфире: Европа реально глубже Северной Америки в этом сезоне?", de: "Ehrlich live: Ist Europa diese Saison tiefer als Nordamerika?" },
    answers: [
      { id: "diplomat", label: { en: "Both regions have terrifying top teams.", ru: "В обоих регионах есть страшные топы.", de: "Beide Regionen sind stark." }, fame: 300, relShift: +3, spicy: false },
      { id: "witty", label: { en: "Check the LAN trophies and tell me.", ru: "Открой статистику кубков LAN и сам скажи.", de: "Schau auf die LAN-Pokale." }, fame: 620, relShift: -4, spicy: true },
      { id: "burn", label: { en: "Half of the other region wouldn't make our Top 16.", ru: "Половина их региона у нас бы не вышла в топ-16.", de: "Die Hälfte würde bei uns nicht Top 16 schaffen." }, fame: 1050, relShift: -12, spicy: true },
    ],
  },
  {
    id: "org_money",
    q: { en: "Are org buyouts trapping young talent in Contract Jail?", ru: "Высокие выкупы орг реально держат таланты в «контрактной тюрьме»?", de: "Halten hohe Ablösen junge Talente gefangen?" },
    answers: [
      { id: "diplomat", label: { en: "Both sides need fair clauses.", ru: "Обеим сторонам нужны честные клаусулы.", de: "Beide Seiten brauchen faire Klauseln." }, fame: 260, relShift: +2, spicy: false },
      { id: "insider", label: { en: "Two top orgs are literally blocking moves right now.", ru: "Прямо сейчас две топ-орги блокируют трансферы — инсайд.", de: "Zwei Top-Orgs blockieren gerade aktiv Transfers." }, fame: 840, relShift: -7, spicy: true },
    ],
  },
  {
    id: "former_mates",
    q: { en: "Looking back at roster changes — who carried the biggest weight?", ru: "Оглядываясь на решаффлы — кто реально тащил команду?", de: "Rückblickend auf Wechsel – wer trug am meisten?" },
    answers: [
      { id: "diplomat", label: { en: "Every teammate pushed me to improve.", ru: "Каждый тиммейт сделал меня сильнее.", de: "Jeder Teamkollege hat mich besser gemacht." }, fame: 280, relShift: +6, spicy: false },
      { id: "burn", label: { en: "Let's just say some people didn't put in the hours.", ru: "Скажем так — кое-кто вообще не заходил в игру вне матчей.", de: "Manche haben einfach nicht trainiert." }, fame: 960, relShift: -15, spicy: true },
    ],
  },
  {
    id: "lan_prediction",
    q: { en: "Bold prediction for the next Major final?", ru: "Смелый прогноз на финал следующего Мейджора?", de: "Mutige Prognose fürs nächste Major-Finale?" },
    answers: [
      { id: "witty", label: { en: "Us lifting the trophy in Game 7 OT.", ru: "Мы поднимаем кубок в овертайме Game 7.", de: "Wir holen den Pokal in Spiel 7 OT." }, fame: 680, relShift: +2, spicy: true },
      { id: "diplomat", label: { en: "Whoever adapts fastest to the meta wins.", ru: "Победит тот, кто быстрее подстроится под мету.", de: "Wer sich am schnellsten anpasst, gewinnt." }, fame: 250, relShift: +1, spicy: false },
    ],
  },
];

function scalePodcastFame(/** @type {number} */ baseFame, /** @type {number} */ followers, /** @type {number} */ ovr) {
  // Realistic tier scaling: semi-pros/rising players get ~60-350 fans per answer; 88+ OVR superstars with 150K+ reach get 400-1,500
  const o = Number(ovr) || 60;
  const f = Math.max(0, Number(followers) || 0);
  const ovrFactor = clamp(0.18 + Math.max(0, (o - 58) / 34) * 0.72, 0.18, 1.05);
  const folFactor = clamp(0.28 + Math.sqrt(f / 220000) * 0.95, 0.28, 1.35);
  return Math.max(25, Math.round((Number(baseFame) || 300) * ovrFactor * folFactor));
}

// ------------------------------------------------------------------ TwitLonger Theses
const TWITLONGER_THESES = [
  { id: "blame_coach", label: { en: "Call out coach's rigid decisions", ru: "Обвинить тренера в плохих решениях", de: "Trainer kritisieren" }, heat: 25, repRisk: 10 },
  { id: "org_mismanagement", label: { en: "Call out org management", ru: "Разнести менеджмент орги", de: "Org-Management kritisieren" }, heat: 32, repRisk: 12 },
  { id: "expose_mate", label: { en: "Expose teammate's lack of scrim hours", ru: "Раскрыть лень тиммейта на праках", de: "Fehlendes Training offenlegen" }, heat: 35, repRisk: 15 },
  { id: "drop_receipts", label: { en: "Attach cropped Boostcord receipts", ru: "Приложить скрины переписки из Boostcord", de: "Chat-Screenshots anhängen" }, heat: 45, repRisk: 20 },
  { id: "thank_fans", label: { en: "Thank fans & stay classy", ru: "Поблагодарить фанатов без грязи", de: "Fans danken & seriös bleiben" }, heat: 5, repRisk: -15 },
];

function evaluateTwitLonger(/** @type {{ theses: string[], followers: number, reputationScore: number }} */ o) {
  const picked = (o.theses || []).map((id) => TWITLONGER_THESES.find((t) => t.id === id)).filter(Boolean);
  const heat = picked.reduce((a, t) => a + t.heat, 10);
  const risk = picked.reduce((a, t) => a + t.repRisk, 0);
  const supportPct = clamp(Math.round(52 + ((Number(o.reputationScore) || 50) - 50) * 0.45 - risk * 0.35), 15, 92);
  const rebuttalLikely = heat >= 40;
  const fol = Math.max(0, Number(o.followers) || 0);
  const reachMult = clamp(0.12 + Math.sqrt(fol / 80000), 0.12, 1.4);
  const followersGain = Math.round((heat * 45 + fol * 0.01) * reachMult);
  return { heat, supportPct, againstPct: 100 - supportPct, rebuttalLikely, followersGain };
}

// ------------------------------------------------------------------ Limited Merch & Controller Drops
const MERCH_ITEMS = {
  hoodie: {
    id: "hoodie",
    monogram: "HD",
    accent: "#a855f7",
    unitCost: 22,
    defaultPrice: 68,
    minFollowers: 10000,
    minFollowersClub: 5000,
    minOvr: 78,
    requiresClub: false,
    label: { en: "Signature Hoodie", ru: "Фирменное худи", de: "Signature Hoodie" },
    desc: {
      en: "Heavyweight player-edition hoodie. Needs a real fanbase to sell out.",
      ru: "Лимитированное худи под твоим брендом. Требует реальной базы фанатов.",
      de: "Limitiertes Signature-Hoodie – erfordert echte Fanbase.",
    },
  },
  jersey: {
    id: "jersey",
    monogram: "JR",
    accent: "#38bdf8",
    unitCost: 18,
    defaultPrice: 58,
    minFollowers: 15000,
    minFollowersClub: 6000,
    minOvr: 76,
    requiresClub: true,
    label: { en: "Pro Player Jersey", ru: "Именная про-джерси", de: "Pro-Spieler-Trikot" },
    desc: {
      en: "Official pro team jersey with your gamertag on the back. Requires a Pro Club contract!",
      ru: "Официальная клубная джерси с твоим ником на спине. Доступна только игрокам про-клуба!",
      de: "Offizielles Club-Trikot mit deinem Namen – nur mit Pro-Club-Vertrag!",
    },
  },
  controller: {
    id: "controller",
    monogram: "CT",
    accent: "#e5b453",
    unitCost: 55,
    defaultPrice: 145,
    minFollowers: 40000,
    minFollowersClub: 30000,
    minOvr: 84,
    requiresClub: false,
    label: { en: "Limited Custom Controller", ru: "Лимитированный контроллер", de: "Limitierter Controller" },
    desc: {
      en: "Pro-grade signature pad with custom shell & paddles. Reserved for established stars.",
      ru: "Именной про-контроллер ограниченным тиражом. Только для признанных звёзд сцены.",
      de: "Signature-Controller in Kleinserie – nur für etablierte Stars.",
    },
  },
};

function merchEligibility(/** @type {any} */ item, /** @type {{ ovr: number, followers: number, hasClub: boolean, hasTitle?: boolean }} */ p) {
  if (!item) return { ok: false, reason: "invalid" };
  if (item.requiresClub && !p.hasClub) {
    return {
      ok: false,
      reason: "no-club",
      folNeed: item.minFollowersClub || item.minFollowers,
      ovrNeed: item.minOvr || 76,
      folPct: clamp(p.followers / Math.max(1, item.minFollowersClub || item.minFollowers), 0, 1),
      ovrPct: clamp(p.ovr / Math.max(1, item.minOvr || 76), 0, 1),
    };
  }
  const folNeed = p.hasClub && item.minFollowersClub ? item.minFollowersClub : item.minFollowers;
  const ovrNeed = item.id === "controller" ? 84 : item.id === "jersey" ? 74 : 76;
  // Real credibility gate: nobody buys merch from a 50-60 OVR unknown semi-pro without club/titles/huge creator reach!
  const creatorScaleNeed = item.id === "controller" ? 75000 : 35000;
  const ok =
    (p.hasClub && p.ovr >= ovrNeed && p.followers >= folNeed) ||
    (p.ovr >= ovrNeed + 2 && p.followers >= folNeed) ||
    (!!p.hasTitle && p.followers >= Math.round(folNeed * 0.6)) ||
    p.followers >= creatorScaleNeed;
  const reason = ok ? "" : p.followers >= folNeed && p.ovr < ovrNeed ? "low-credibility" : "low-fame";
  return {
    ok,
    reason,
    folNeed,
    ovrNeed,
    creatorScaleNeed,
    folPct: clamp(p.followers / Math.max(1, folNeed), 0, 1),
    ovrPct: clamp(p.ovr / Math.max(1, ovrNeed), 0, 1),
  };
}

function simulateMerchDrop(/** @type {{ itemId: string, batch: number, price: number, followers: number, ovr?: number, hasClub?: boolean, hasTitle?: boolean, recentWins: number, wearingAtLan?: boolean, scale?: number }} */ o) {
  const item = MERCH_ITEMS[/** @type {keyof typeof MERCH_ITEMS} */ (o.itemId)] || MERCH_ITEMS.hoodie;
  const scale = Number(o.scale) || 1;
  const batch = clamp(Math.round(Number(o.batch) || 250), 50, 5000);
  const price = Math.max(item.unitCost + 5, Math.round(Number(o.price) || item.defaultPrice));
  const upfrontCost = Math.round(batch * item.unitCost * scale);

  const priceFactor = clamp(item.defaultPrice / price, 0.35, 1.45);
  const winFactor = 0.72 + Math.min(0.85, (Number(o.recentWins) || 0) * 0.14);
  const lanFactor = o.wearingAtLan ? 1.28 : 1.0;
  const fol = Math.max(0, Number(o.followers) || 0);
  const ovr = o.ovr != null ? Number(o.ovr) : 78;
  // Conversion depends on REAL credibility (OVR + club/titles) as well as follower count!
  const credFactor = clamp(0.22 + Math.max(0, (ovr - 58) / 34) * 0.78 + (o.hasTitle ? 0.22 : 0) + (o.hasClub ? 0.14 : 0), 0.22, 1.38);
  const baseDemand = (fol * 0.0068 + Math.sqrt(fol) * 0.42) * priceFactor * winFactor * lanFactor * credFactor;
  const sold = Math.min(batch, Math.max(0, Math.round(baseDemand)));
  const revenue = Math.round(sold * price * scale);
  const net = revenue - upfrontCost;
  const soldOut = sold >= batch;
  return { itemId: item.id, itemLabel: item.label.en, itemLabelObj: item.label, batch, price, upfrontCost, sold, revenue, net, soldOut };
}

module.exports = {
  clamp,
  NONE_AGENT,
  AGENTS,
  agentEligibility,
  SPONSOR_CATEGORIES,
  SPONSOR_BRANDS,
  SPONSOR_DELIVERABLE_LOADS,
  sponsorEligibility,
  estimateSponsorPay,
  evaluateSponsorNegotiation,
  PODCAST_SHOWS,
  PODCAST_QUESTIONS,
  scalePodcastFame,
  TWITLONGER_THESES,
  evaluateTwitLonger,
  MERCH_ITEMS,
  merchEligibility,
  simulateMerchDrop,
};
