// @ts-check
"use strict";

/**
 * Pure model for lifestyle-plus (#1, #2, #3, #5, #6, B1).
 */

const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

// ------------------------------------------------------------------ #1 Home Events (Tiered, Group-Wide Effects)

const HOST_TIERS = {
  flat: {
    id: "flat",
    maxGuests: 3,
    allowBootcamp: false,
    allowCrossClub: false,
    cost: 600,
    cooldown: 10,
    label: { en: "Apartment Hangout", ru: "Ламповый вечер в квартире", de: "Wohnungs-Abend" },
  },
  house: {
    id: "house",
    maxGuests: 5,
    allowBootcamp: true,
    allowCrossClub: false,
    cost: 2200,
    cooldown: 12,
    label: { en: "House BBQ / Home Bootcamp", ru: "Барбекю / Домашний буткемп", de: "Haus-BBQ / Home-Bootcamp" },
  },
  villa: {
    id: "villa",
    maxGuests: 8,
    allowBootcamp: true,
    allowCrossClub: true,
    cost: 7500,
    cooldown: 14,
    label: { en: "Villa Afterparty / Cross-Club Gala", ru: "Гранд-вечеринка на вилле", de: "Villa-Afterparty" },
  },
};

const EVENT_VIBES = {
  chill: { id: "chill", costMult: 0.7, effMult: 0.85, fatigueMult: 0.72, leakMult: 0.55, label: { en: "Low-Key", ru: "Спокойный", de: "Entspannt" } },
  standard: { id: "standard", costMult: 1.0, effMult: 1.0, fatigueMult: 1.0, leakMult: 1.0, label: { en: "Standard", ru: "Стандарт", de: "Standard" } },
  vip: { id: "vip", costMult: 1.6, effMult: 1.28, fatigueMult: 1.25, leakMult: 1.5, label: { en: "VIP All-Out", ru: "VIP Размах", de: "VIP All-Out" } },
};

const EVENT_DILEMMAS = {
  late_push: {
    id: "late_push",
    title: { en: "2:30 AM Curveball: Keep Going?", ru: "2:30 ночи: Продолжаем?", de: "2:30 Uhr: Weitermachen?" },
    desc: {
      en: "The squad is hyped and wants to run late-night 2v2 wagers until sunrise. Tomorrow's practice is at noon.",
      ru: "Состав на кураже и зовёт катать ночные 2v2 на интерес до рассвета. Завтра праки в полдень.",
      de: "Das Team ist hyped und will bis zum Morgen 2v2 spielen. Morgen Mittag ist Training.",
    },
    choices: [
      { id: "cut_early", label: { en: "Call it a night (Protect form)", ru: "Закончить вовремя (Беречь форму)", de: "Früh beenden (Form schützen)" }, chem: 0, form: +0.6, mind: -1, fatigue: -4, coachRel: +3, fans: 0 },
      { id: "one_more", label: { en: "One final Bo3 wager", ru: "Один финальный Bo3", de: "Ein letztes Bo3" }, chem: +4, form: -0.3, mind: +3, fatigue: +4, coachRel: 0, fans: 120 },
      { id: "all_nighter", label: { en: "All-nighter until 5 AM!", ru: "Тусим до 5 утра!", de: "Bis 5 Uhr durchmachen!" }, chem: +9, form: -1.4, mind: +7, fatigue: +12, coachRel: -6, fans: 380 },
    ],
  },
  rival_camera: {
    id: "rival_camera",
    title: { en: "Phone Cameras Out at Your Place!", ru: "Кто-то снимает тусу на камеру!", de: "Handykameras auf deiner Party!" },
    desc: {
      en: "A visiting creator pulls out a phone to film your squad off-guard for a viral clip.",
      ru: "Заглянувший креатор достаёт телефон, чтобы заснять вашу тусу для вирусного ролика.",
      de: "Ein Creator filmt dein Team heimlich für einen viralen Clip.",
    },
    choices: [
      { id: "shut_down", label: { en: "Politely ask for no cameras", ru: "Вежливо попросить убрать камеры", de: "Höflich um Kameraverbot bitten" }, chem: +2, form: +0.2, mind: +2, fatigue: 0, coachRel: +4, fans: 0 },
      { id: "join_clip", label: { en: "Lean in & make a viral bit", ru: "Подхватить и снять угарный клип", de: "Mitmachen für viralen Clip" }, chem: +4, form: -0.2, mind: +4, fatigue: +2, coachRel: -4, fans: 950 },
      { id: "kick_out", label: { en: "Show them the door (Squad first)", ru: "Выставить за дверь (Состав важнее)", de: "Vor die Tür setzen" }, chem: +7, form: 0, mind: +1, fatigue: 0, coachRel: +2, fans: 240, drama: true },
    ],
  },
  watch_hype: {
    id: "watch_hype",
    title: { en: "LAN Watch Party: Live Analysis?", ru: "Просмотр LAN: Стрим-разбор?", de: "LAN Watch-Party: Live-Analyse?" },
    desc: {
      en: "Your teammates are breaking down rival kickoffs live on the couch — open the mic to chat or keep strats private?",
      ru: "Тиммейты вживую разбирают кикоффы соперников на диване — подрубить микрофон или оставить тактику при себе?",
      de: "Dein Team analysiert gegnerische Kickoffs – live teilen oder geheim halten?",
    },
    choices: [
      { id: "private_vod", label: { en: "Keep strats private (+Form)", ru: "Оставить тактику внутри (+Форма)", de: "Taktiken geheim halten" }, chem: +4, form: +0.9, mind: +2, fatigue: +1, coachRel: +5, fans: 0 },
      { id: "live_hot_take", label: { en: "Drop live hot-takes on Y", ru: "Выдать горячие тейки в Y", de: "Live-Hot-Takes auf Y posten" }, chem: +3, form: +0.2, mind: +4, fatigue: +1, coachRel: -2, fans: 720 },
    ],
  },
};

/**
 * Compute per-attendee buffs & debuffs for BOTH the host (user) and EVERY guest!
 * Author requirement (#1): buffs AND debuffs apply not only to the user, but to ALL players attending the party/bootcamp.
 * @param {{ tier: "flat"|"house"|"villa", style: "party"|"bootcamp"|"watch_party", vibe?: "chill"|"standard"|"vip", attendees: any[], dramaFactor?: number }} o
 */
function computeHostEventEffects(o) {
  const tierDef = HOST_TIERS[o.tier] || HOST_TIERS.flat;
  const vibeDef = EVENT_VIBES[/** @type {keyof typeof EVENT_VIBES} */ (o.vibe)] || EVENT_VIBES.standard;
  const style = o.style === "bootcamp" && tierDef.allowBootcamp ? "bootcamp" : o.style === "watch_party" ? "watch_party" : "party";
  const baseMult = o.tier === "villa" ? 1.35 : o.tier === "house" ? 1.15 : 0.9;
  const mult = baseMult * vibeDef.effMult;
  const attendees = Array.isArray(o.attendees) ? o.attendees.slice(0, tierDef.maxGuests) : [];

  const perPlayer = attendees.map((p) => {
    const isLazy = Number(p.workEthic ?? 65) < 50 || Number(p.mind ?? 70) < 48;
    if (style === "party") {
      return {
        playerId: p.id,
        name: p.name,
        crossClub: !!p.crossClub,
        condition: {
          mind: r1(7.5 * mult),
          fitness: r1(-4.5 * mult * vibeDef.fatigueMult),
          fatigue: r1(9 * mult * vibeDef.fatigueMult),
        },
        formDelta: r1(-1.4 * (o.tier === "villa" ? 1.2 : 1.0) * vibeDef.fatigueMult),
        formDays: 2,
        chemDelta: r1((p.crossClub ? 11 : 9.5) * mult),
      };
    }
    if (style === "watch_party") {
      return {
        playerId: p.id,
        name: p.name,
        crossClub: !!p.crossClub,
        condition: {
          mind: r1(5.5 * mult),
          fitness: r1(-1.5 * vibeDef.fatigueMult),
          fatigue: r1(4.5 * vibeDef.fatigueMult),
        },
        formDelta: r1(0.5 * baseMult),
        formDays: 2,
        chemDelta: r1(8.0 * mult),
      };
    }
    // Home bootcamp: sharper form/prep + chem, higher fatigue, slight mind hit for burnt/lazy mates
    return {
      playerId: p.id,
      name: p.name,
      crossClub: !!p.crossClub,
      condition: {
        mind: isLazy ? -4.5 : 2.0,
        fitness: -2.0,
        fatigue: r1(13 * mult * vibeDef.fatigueMult),
      },
      formDelta: r1(1.3 * mult),
      formDays: 3,
      chemDelta: r1(7.0 * mult),
    };
  });

  const crossCount = perPlayer.filter((x) => x.crossClub).length;
  const leakChance = style === "party" && crossCount > 0
    ? clamp((0.2 + crossCount * 0.1) * vibeDef.leakMult * (Number(o.dramaFactor) || 1), 0.05, 0.82)
    : style === "party" && o.tier === "villa"
      ? clamp(0.18 * vibeDef.leakMult * (Number(o.dramaFactor) || 1), 0.05, 0.6)
      : 0.06;

  return {
    tier: tierDef.id,
    style,
    vibe: vibeDef.id,
    cost: Math.round(tierDef.cost * vibeDef.costMult),
    cooldown: tierDef.cooldown,
    perPlayer,
    crossCount,
    leakChance: r1(leakChance * 100) / 100,
  };
}

// ------------------------------------------------------------------ #2 Car Media & Rookie Gift

const CAR_TIERS = { compact: 1, coupe: 2, hyper: 3 };

const VLOG_CONCEPTS = {
  tour: { id: "tour", viewMult: 1.0, chemBonus: 0, fatigue: 2, relRisk: 0, label: { en: "Car Tour & Q&A", ru: "Обзор тачки и Q&A", de: "Auto-Tour & Q&A" }, desc: { en: "Clean, safe episode with steady views and chemistry.", ru: "Чистый безопасный выпуск со стабильными просмотрами и химией.", de: "Saubere Folge mit stabilen Aufrufen & Chemie." } },
  roadtrip: { id: "roadtrip", viewMult: 1.38, chemBonus: 3, fatigue: 6, relRisk: 0, label: { en: "24h Roadtrip Challenge", ru: "24ч Роудтрип-челлендж", de: "24h Roadtrip-Challenge" }, desc: { en: "+38% views & stronger teammate bond, slightly tiring (+6 fatigue).", ru: "+38% просмотров и сильный буст химии, лёгкая усталость.", de: "+38 % Aufrufe & starke Chemie, etwas ermüdend." } },
  hottakes: { id: "hottakes", viewMult: 1.72, chemBonus: 1, fatigue: 2, relRisk: -6, label: { en: "Hot-Takes & Roster Rumors", ru: "Жаркие тейки и инсайды", de: "Hot-Takes & Gerüchte" }, desc: { en: "+72% viral views & fans, but rival pros won't like your takes (-6 rel).", ru: "+72% вирусных просмотров, но про-игроки обидятся (-6 отн.).", de: "+72 % virale Aufrufe, aber -6 bei Rivalen." } },
};

function computeCarVlog(/** @type {{ carId: string, followers: number, mateChem: number, concept?: string, sponsorPlug?: boolean }} */ o) {
  const tier = CAR_TIERS[/** @type {keyof typeof CAR_TIERS} */ (o.carId)] || 1;
  const concept = VLOG_CONCEPTS[/** @type {keyof typeof VLOG_CONCEPTS} */ (o.concept)] || VLOG_CONCEPTS.tour;
  const chemBonus = clamp(1 + (Number(o.mateChem) || 0) * 0.004, 0.85, 1.3);
  const views = Math.round((7000 + (Number(o.followers) || 0) * 0.42) * (1 + tier * 0.42) * concept.viewMult * chemBonus);
  const newFollowers = Math.round(views * (o.sponsorPlug ? 0.014 : 0.018));
  const baseRev = Math.round(views * 0.0042);
  const sponsorBonus = o.sponsorPlug ? Math.round(baseRev * 0.45) : 0;
  return {
    concept: concept.id,
    chemDelta: 5 + tier + concept.chemBonus,
    fatigue: concept.fatigue,
    relRisk: concept.relRisk,
    views,
    newFollowers,
    revenue: baseRev + sponsorBonus,
    sponsorBonus,
  };
}

function isRookieGiftEligible(/** @type {any} */ mate, /** @type {any} */ user) {
  if (!mate || !user || mate.id === user.id) return false;
  const age = Number(mate.age) || 20;
  const mateWage = Number(mate.wage) || 0;
  const userWage = Number(user.wage) || 1500;
  return age <= 20 || (mateWage > 0 && mateWage <= userWage * 0.65);
}

// ------------------------------------------------------------------ #3 LAN Tunnel Fits

const TUNNEL_STYLES = {
  luxury: {
    id: "luxury",
    label: { en: "Luxury Paddock Fit", ru: "Люксовый образ (часы и бренд)", de: "Luxus-Paddock-Look" },
    brandDealMult: 1.35,
    merchBoost: 0,
    coachTrust: 0,
    pressureMult: 1.45,
    followersBonus: 1800,
    stylistCost: 2500,
  },
  merch: {
    id: "merch",
    label: { en: "Signature Own Merch", ru: "Собственный мерч", de: "Eigener Merch" },
    brandDealMult: 1.1,
    merchBoost: 0.28,
    coachTrust: 0,
    pressureMult: 1.1,
    followersBonus: 900,
    stylistCost: 0,
  },
  hoodie: {
    id: "hoodie",
    label: { en: "Org Hoodie (Locked In)", ru: "Аскетичное худи орги", de: "Org-Hoodie (Fokus)" },
    brandDealMult: 0.95,
    merchBoost: 0,
    coachTrust: 4,
    pressureMult: 0.7,
    followersBonus: 250,
    stylistCost: 0,
  },
};

// ------------------------------------------------------------------ #5 Real Business Ventures

const VENTURES = {
  cafe: {
    id: "cafe",
    cost: 45000,
    baseWeekly: 1450,
    upkeep: 420,
    label: { en: "Esports Café & Arena", ru: "Киберспортивный клуб / арена", de: "Esports-Café & Arena" },
    desc: {
      en: "Steady weekly profit from local tournaments and PC rentals, plus community events.",
      ru: "Стабильный еженедельный доход от локальных турниров и аренды ПК + местные ивенты.",
      de: "Stabile Wocheneinnahmen durch lokale Turniere und PC-Vermietung.",
    },
  },
  peripherals: {
    id: "peripherals",
    cost: 80000,
    baseWeekly: 1200,
    upkeep: 550,
    label: { en: "Signature Peripherals Brand", ru: "Бренд девайсов (геймпады/коврики)", de: "Eigene Peripherie-Marke" },
    desc: {
      en: "Revenue scales dynamically with your follower base and recent match victories.",
      ru: "Доход растёт от твоей базы фанатов и свежих побед на турнирах.",
      de: "Umsatz wächst mit deinen Followern und aktuellen Turniersiegen.",
    },
  },
  bootcamp_center: {
    id: "bootcamp_center",
    cost: 160000,
    baseWeekly: 2200,
    upkeep: 800,
    label: { en: "Pro Bootcamp Facility", ru: "Буткемп-центр в аренду", de: "Pro-Bootcamp-Zentrum" },
    desc: {
      en: "Rival orgs rent your rooms before LANs — earning cash, cross-club relations & free scrims.",
      ru: "Другие команды снимают твой центр перед LAN — деньги, дружба с игроками и бесплатные скримы.",
      de: "Andere Teams mieten deine Räume vor LANs – Geld, Kontakte & Scrims.",
    },
  },
  tier2_stake: {
    id: "tier2_stake",
    cost: 120000,
    baseWeekly: 1100,
    upkeep: 300,
    label: { en: "Tier-2 Org Minority Stake", ru: "Миноритарная доля в тир-2 орге", de: "Tier-2-Org-Anteil" },
    desc: {
      en: "Equity in a rising Tier-2 org. Triggers a real Conflict of Interest if you face them in a bracket!",
      ru: "Доля в растущей тир-2 орге. Если пересечётесь в сетке или они выйдут в тир-1 — конфликт интересов!",
      de: "Anteil an einer Tier-2-Org – echter Interessenkonflikt bei direktem Duell!",
    },
  },
};

const VENTURE_STRATEGIES = {
  conservative: { id: "conservative", profitMult: 0.84, eventChance: 0.06, label: { en: "Conservative", ru: "Осторожная", de: "Konservativ" }, desc: { en: "Lower risk, steady safe cash flow (-16% profit, rare crises).", ru: "Минимальный риск кризисов, стабильный спокойный доход (-16%).", de: "Geringes Risiko, stabiles Einkommen (-16 %)." } },
  balanced: { id: "balanced", profitMult: 1.0, eventChance: 0.14, label: { en: "Balanced", ru: "Баланс", de: "Ausgewogen" }, desc: { en: "Standard margin and healthy organic growth.", ru: "Стандартная маржа и здоровый органический рост.", de: "Standard-Marge und gesundes Wachstum." } },
  aggressive: { id: "aggressive", profitMult: 1.32, eventChance: 0.28, label: { en: "Aggressive Growth", ru: "Агрессивный рост", de: "Aggressives Wachstum" }, desc: { en: "+32% weekly revenue, but sparks frequent business crises & buyout offers!", ru: "+32% дохода в неделю, но чаще прилетают кризисы и офферы на выкуп!", de: "+32 % Wochengewinn, aber mehr Krisen & Angebote!" } },
};

const VENTURE_DILEMMAS = {
  cafe: {
    id: "cafe_rigs",
    ventureId: "cafe",
    title: { en: "Esports Café: GPU Failure Before Local LAN!", ru: "Клуб: Поломка ПК перед локальным турниром!", de: "Café: PC-Ausfall vor lokalem Turnier!" },
    desc: { en: "8 tournament rigs overheated 24 hours before a sold-out weekend LAN at your arena.", ru: "8 турнирных ПК сгорели за сутки до полностью раскупленного локального LAN.", de: "8 Turnier-PCs sind kurz vor dem ausverkauften LAN ausgefallen." },
    choices: [
      { id: "upgrade_rigs", label: { en: "Install Pro 360Hz Rigs (-$6,500 · +15% permanent ROI)", ru: "Поставить топ-ПК 360Hz (-$6,500 · +15% доход навсегда)", de: "Pro-PCs einbauen (-$6.500 · +15 % ROI)" }, cash: -6500, roiMod: +0.15, fans: 650 },
      { id: "rent_patch", label: { en: "Rent Backup PCs (-$1,800 · Safe)", ru: "Арендовать подменные ПК (-$1,800 · Без риска)", de: "Ersatz-PCs mieten (-$1.800)" }, cash: -1800, roiMod: 0, fans: 120 },
      { id: "cancel_lan", label: { en: "Cancel LAN ($0 · -10% ROI & bad Y reviews)", ru: "Отменить LAN ($0 · -10% доход и хейт на Y)", de: "LAN absagen ($0 · -10 % ROI)" }, cash: 0, roiMod: -0.1, fans: -350, backlash: true },
    ],
  },
  peripherals: {
    id: "periph_viral",
    ventureId: "peripherals",
    title: { en: "Peripherals Brand: Viral Pro Co-Sign!", ru: "Бренд девайсов: Топ-про засветил твой пад!", de: "Peripherie: Pro-Spieler nutzt deinen Controller!" },
    desc: { en: "A Major finalist won a series using your controller on main stream — pre-orders just exploded 4×!", ru: "Финалист Мейджора выиграл серию на твоём геймпаде в прямом эфире — предзаказы взлетели в 4 раза!", de: "Ein Major-Finalist gewann mit deinem Controller – Bestellungen vervierfachen sich!" },
    choices: [
      { id: "rush_factory", label: { en: "Express Air-Freight Batch (-$9,000 · +$16K cash & +12% ROI)", ru: "Срочная партия авиа (-$9,000 · +$16K выручки и +12% ROI)", de: "Express-Produktion (-$9.000 · +$16K)" }, cash: +7000, roiMod: +0.12, fans: 1200 },
      { id: "strict_qc", label: { en: "Strict QC Waitlist ($0 · +8% permanent ROI)", ru: "Строгий контроль качества ($0 · +8% доход навсегда)", de: "Strenge Qualität ($0 · +8 % ROI)" }, cash: 0, roiMod: +0.08, fans: 450 },
      { id: "cheap_factory", label: { en: "Cheap Rush Clone (+$11,000 · Backlash risk!)", ru: "Дешёвая фабрика (+$11,000 · Риск брака и скандала!)", de: "Billig-Fabrik (+$11.000 · Skandalrisiko!)" }, cash: +11000, roiMod: -0.14, fans: -600, backlash: true },
    ],
  },
  bootcamp_center: {
    id: "bc_buyout",
    ventureId: "bootcamp_center",
    title: { en: "Bootcamp Center: Exclusive Major Booking!", ru: "Буткемп-центр: Запрос на закрытую бронь!", de: "Bootcamp: Exklusive Major-Buchung!" },
    desc: { en: "A wealthy foreign org wants to rent your entire facility exclusively for 3 weeks ahead of the Major.", ru: "Богатая зарубежная орга хочет выкупить весь твой центр целиком на 3 недели перед Мейджором.", de: "Eine reiche Org will dein gesamtes Zentrum für 3 Wochen mieten." },
    choices: [
      { id: "exclusive_cash", label: { en: "Take Exclusive Fee (+$14,000 cash)", ru: "Взять эксклюзивный чек (+$14,000)", de: "Exklusiv-Honorar (+$14.000)" }, cash: +14000, roiMod: +0.04, fans: 300 },
      { id: "cobrand_promo", label: { en: "Discount for Co-Branded Y Series (+$6,000 & +1,400 fans)", ru: "Скидка ради совместного контента (+$6,000 и +1,400 фанов)", de: "Co-Branding-Deal (+$6.000 & +1.400 Fans)" }, cash: +6000, roiMod: +0.1, fans: 1400 },
    ],
  },
  tier2_stake: {
    id: "t2_investor",
    ventureId: "tier2_stake",
    title: { en: "Tier-2 Org: Academy Wonderkid Buyout!", ru: "Тир-2 орга: Топ-клуб выкупает вашего таланта!", de: "Tier-2-Org: Top-Club kauft Talent raus!" },
    desc: { en: "A Tier-1 org just triggered a transfer bid for your Tier-2 org's 16-year-old star.", ru: "Тир-1 клуб прислал крупный оффер за 16-летнюю звезду твоей тир-2 орги.", de: "Ein Tier-1-Club bietet für das 16-jährige Talent deiner Tier-2-Org." },
    choices: [
      { id: "take_dividend", label: { en: "Cash Dividend (+$18,000)", ru: "Забрать дивиденды (+$18,000)", de: "Dividende auszahlen (+$18.000)" }, cash: +18000, roiMod: 0, fans: 250 },
      { id: "reinvest_roster", label: { en: "Reinvest Into Roster (+18% permanent ROI)", ru: "Реинвестировать в состав (+18% доход навсегда)", de: "Reinvestieren (+18 % ROI)" }, cash: 0, roiMod: +0.18, fans: 550 },
    ],
  },
};

function weeklyVentureProfit(/** @type {string} */ id, /** @type {{ level?: number, followers?: number, recentWins?: number, scale?: number, strategy?: string, roiMod?: number }} */ ctx) {
  const def = VENTURES[/** @type {keyof typeof VENTURES} */ (id)];
  if (!def) return 0;
  const lv = clamp(Number(ctx.level) || 1, 1, 3);
  const scale = Number(ctx.scale) || 1;
  const strat = VENTURE_STRATEGIES[/** @type {keyof typeof VENTURE_STRATEGIES} */ (ctx.strategy)] || VENTURE_STRATEGIES.balanced;
  const roiMult = clamp(1 + (Number(ctx.roiMod) || 0), 0.55, 2.1);
  let gross = def.baseWeekly * (1 + (lv - 1) * 0.45) * strat.profitMult * roiMult;
  if (id === "peripherals") {
    const fMult = 1 + Math.min(2.8, Math.sqrt(Math.max(0, Number(ctx.followers) || 0) / 15000));
    const wMult = 1 + Math.min(0.6, (Number(ctx.recentWins) || 0) * 0.12);
    gross *= fMult * wMult;
  }
  return Math.round((gross - def.upkeep * (1 + (lv - 1) * 0.25)) * scale);
}

// ------------------------------------------------------------------ #6 Regional Youth Grants (Deep National Academy Program!)

const GRANT_TIERS = [
  { id: "grassroots", cost: 15000, points: 1, graduatesNow: 1, fans: 1200, label: { en: "Local Youth Cup", ru: "Локальный молодёжный кубок", de: "Lokaler Jugend-Cup" }, desc: { en: "Hosts a grassroots cup in your nation — immediately scouts 1 protégé (16yo), +1,200 local fans & +4 regional club respect.", ru: "Проводит кубок в твоей стране — сразу находит 1 юного таланта (16 лет), даёт +1,200 фанов и +4 уважения местных клубов.", de: "Startet lokalen Cup – bringt sofort 1 Talent, +1.200 Fans & Club-Respekt." } },
  { id: "national", cost: 50000, points: 3, graduatesNow: 2, fans: 3800, label: { en: "National Academy Circuit", ru: "Национальная серия академий", de: "Nationale Jugend-Serie" }, desc: { en: "Funds a full national circuit — immediately graduates 2 high-potential prodigies, +3,800 fans & unlocks Nation Ambassador progress.", ru: "Финансирует национальную лигу академий — сразу выпускает 2 сильных талантов, +3,800 фанов и продвигает к статусу Амбассадора.", de: "Fördert nationale Serie – sofort 2 Top-Talente & +3.800 Fans." } },
  { id: "foundation", cost: 150000, points: 8, graduatesNow: 3, fans: 11000, label: { en: "National Esports Foundation", ru: "Фонд развития киберспорта страны", de: "Nationale Esports-Stiftung" }, desc: { en: "Flagship national talent foundation — spawns 3 elite prodigies (+4 OVR/Pot), +11,000 fans & permanent National Legend perks!", ru: "Флагманский фонд страны — выпускает 3 элитных талантов (+4 OVR/Потенциал), +11,000 фанов и статус Национальной Легенды!", de: "Flaggschiff-Stiftung – 3 Elite-Talente, +11.000 Fans & Legenden-Boni!" } },
];

const GRANT_FOCUSES = {
  mechanical: { id: "mechanical", playstyle: "mechanical", label: { en: "Mechanical Prodigies", ru: "Механики-вундеркинды", de: "Mechanik-Wunderkinder" } },
  playmaker: { id: "playmaker", playstyle: "playmaker", label: { en: "Smart Playmakers", ru: "Умные плеймейкеры", de: "Smarte Spielmacher" } },
  defensive: { id: "defensive", playstyle: "defensive", label: { en: "Defensive Anchors", ru: "Надёжные защитники", de: "Defensiv-Anker" } },
};

function grantImpact(/** @type {number} */ totalPoints) {
  const pts = Math.max(0, Number(totalPoints) || 0);
  const extraRegens = pts >= 12 ? 3 : pts >= 5 ? 2 : pts >= 1 ? 1 : 0;
  const ratingBoost = pts >= 12 ? 5 : pts >= 6 ? 4 : pts >= 3 ? 3 : pts >= 1 ? 2 : 0;
  const ambassador = pts >= 4;
  const legend = pts >= 10;
  const fanGainBonusPct = legend ? 30 : ambassador ? 20 : pts >= 1 ? 10 : 0;
  const hateShield = legend ? 0.45 : ambassador ? 0.35 : pts >= 1 ? 0.15 : 0;
  const heroRank = legend
    ? { en: "National Legend", ru: "Национальная Легенда", de: "National-Legende" }
    : ambassador
      ? { en: "Nation Ambassador", ru: "Амбассадор страны", de: "Botschafter des Landes" }
      : pts >= 1
        ? { en: "National Patron", ru: "Меценат региона", de: "Regionaler Förderer" }
        : { en: "Not Started", ru: "Не начато", de: "Nicht gestartet" };
  return { points: pts, extraRegens, ratingBoost, ambassador, legend, fanGainBonusPct, hateShield, heroRank };
}

/** a player's numbers before his first match */
const noStats = () => ({ games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 });

/** gamer tags for players out of a youth program; two halves make a new one when all are taken */
const YOUTH_TAGS = ["Vex", "Kairo", "Nox", "Rift", "Zyn", "Luma", "Sol", "Trix", "Aven", "Kova", "Dax", "Miro", "Sora", "Jett", "Lio", "Fenix", "Kael", "Nero", "Tavi", "Orin", "Quill", "Zeph", "Brisk", "Ivo", "Lumen", "Pax", "Remy", "Sable", "Tycho", "Umbra", "Wren", "Yuki", "Cinder", "Drift", "Echo", "Halo", "Indi", "Juno", "Koda", "Lyric", "Mako", "Nyx", "Onyx", "Pyro", "Rune", "Silas", "Talon", "Vanta", "Zuri", "Astro"];
const HALVES = [["Vel", "Kor", "Nim", "Tar", "Lux", "Zan", "Mer", "Fyn", "Ryk", "Sol", "Dra", "Ely"], ["ix", "ari", "on", "eo", "ax", "is", "una", "or", "yn", "ero", "ak", "io"]];
/** a name nobody has, without a number behind it @param {() => number} rand @param {Set<string>} used names in small letters; the new one is added */
function youthName(rand, used) {
  const pick = (/** @type {string[]} */ list) => {
    const from = Math.floor(rand() * list.length);
    for (let i = 0; i < list.length; i++) {
      const name = list[(from + i) % list.length];
      if (!used.has(name.toLowerCase())) return used.add(name.toLowerCase()), name;
    }
    return "";
  };
  const pairs = () => HALVES[0].flatMap((a) => HALVES[1].map((b) => a + b));
  return pick(YOUTH_TAGS) || pick(pairs()) || pick(pairs().flatMap((a) => YOUTH_TAGS.map((b) => a + b.toLowerCase())));
}

module.exports = {
  youthName,
  noStats,
  clamp,
  r1,
  HOST_TIERS,
  EVENT_VIBES,
  EVENT_DILEMMAS,
  computeHostEventEffects,
  CAR_TIERS,
  VLOG_CONCEPTS,
  computeCarVlog,
  isRookieGiftEligible,
  TUNNEL_STYLES,
  VENTURES,
  VENTURE_STRATEGIES,
  VENTURE_DILEMMAS,
  weeklyVentureProfit,
  GRANT_TIERS,
  GRANT_FOCUSES,
  grantImpact,
};
