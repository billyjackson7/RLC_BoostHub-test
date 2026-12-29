// @ts-check
"use strict";

/**
 * Pure domain logic for career-sync (Unified World Sync Bus).
 * Zero Electron/Node I/O dependencies so it is 100% deterministic and unit-testable.
 */

const DAY_MS = 86400000;
const clamp = (/** @type {number} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, v));
const r1 = (/** @type {number} */ v) => Math.round(v * 10) / 10;

const isDate = (/** @type {any} */ d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d);
function addDays(/** @type {string} */ d, /** @type {number} */ n) {
  if (!isDate(d)) return "2026-01-01";
  const ms = Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * DAY_MS;
  return new Date(ms).toISOString().slice(0, 10);
}
function daysBetween(/** @type {string} */ a, /** @type {string} */ b) {
  if (!isDate(a) || !isDate(b)) return 0;
  const ma = Date.UTC(+a.slice(0, 4), +a.slice(5, 7) - 1, +a.slice(8, 10));
  const mb = Date.UTC(+b.slice(0, 4), +b.slice(5, 7) - 1, +b.slice(8, 10));
  return Math.round((mb - ma) / DAY_MS);
}

/** Deterministic FNV-1a 32-bit hash */
function hash32(/** @type {string} */ str) {
  let h = 2166136261;
  const s = String(str || "");
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Drama intensity multipliers */
const DRAMA_SCALE = { calm: 0.5, realistic: 1.0, chaotic: 1.65 };
const dramaFactorOf = (/** @type {any} */ level) => (level in DRAMA_SCALE ? DRAMA_SCALE[/** @type {keyof typeof DRAMA_SCALE} */ (level)] : 1.0);

/**
 * Bidirectional scale conversion between:
 *  - Core relations: [-100, +100] (0 = neutral)
 *  - Road to Pro Discord chemistry: [5, 100] (50 = neutral)
 */
const careerToRtp = (/** @type {number} */ score) => clamp(Math.round(50 + (Number(score) || 0) * 0.5), 5, 100);
const rtpToCareer = (/** @type {number} */ chem) => {
  const n = Number(chem);
  return clamp(Math.round(((Number.isFinite(n) ? n : 50) - 50) * 2), -100, 100);
};

/**
 * Persistent NPC Loyalty & Ambition Archetype (Author requirement #24):
 * - loyal (35%): values team chemistry & friendship deeply, rarely rats or sneaks tryouts
 * - situational (45%): loyal by default when results/chem are good, but tempted if a Top-3/Top-5 org knocks on a Top-30 underdog
 * - rat (20%): ambitious opportunist, quick to trial behind teammates' backs during minor slumps or for higher pay
 */
const ARCHETYPES = {
  loyal: {
    id: "loyal",
    weight: 35,
    loyalty: 0.9,
    ambition: 0.35,
    label: { en: "Loyal", ru: "Верный", de: "Loyal" },
    desc: {
      en: "Stands by teammates through rough splits; communicates openly before considering a move.",
      ru: "Стоит за тиммейтов даже в спаде; всегда говорит открыто до любых переговоров.",
      de: "Hält auch in schwierigen Phasen zum Team und spricht offen über Wechsel."
    }
  },
  situational: {
    id: "situational",
    weight: 45,
    loyalty: 0.62,
    ambition: 0.7,
    label: { en: "Situational", ru: "Ситуативный", de: "Situativ" },
    desc: {
      en: "Loyal while the roster works, but an elite Top-3/Top-5 org offer can still turn their head.",
      ru: "Лоялен при хороших отношениях и результатах, но оффер от топ-3/топ-5 гранда может перевесить.",
      de: "Loyal solange es läuft, aber ein Top-3/Top-5-Angebot kann ihn dennoch locken."
    }
  },
  rat: {
    id: "rat",
    weight: 20,
    loyalty: 0.22,
    ambition: 0.95,
    label: { en: "Opportunist (Rat)", ru: "Оппортунист (Крыса)", de: "Opportunist" },
    desc: {
      en: "Constantly explores better options behind closed doors after even minor slumps.",
      ru: "Постоянно ищет варианты за спиной команды при малейшем спаде или ради чека.",
      de: "Sucht schon bei kleinen Tiefs heimlich nach besseren Angeboten."
    }
  }
};

function archetypeOf(/** @type {any} */ playerOrId, /** @type {string} */ nameFallback) {
  const key = typeof playerOrId === "object" && playerOrId
    ? `arch:${playerOrId.id ?? ""}:${playerOrId.name || nameFallback || ""}`
    : `arch:${playerOrId ?? ""}:${nameFallback || ""}`;
  const roll = hash32(key) % 100;
  if (roll < ARCHETYPES.loyal.weight) return ARCHETYPES.loyal;
  if (roll < ARCHETYPES.loyal.weight + ARCHETYPES.situational.weight) return ARCHETYPES.situational;
  return ARCHETYPES.rat;
}

/**
 * Canonical Active World Tags — read across Boostcord, RtP Discord, Y, Commentator, Wellbeing & Bots.
 */
const TAG_DEFS = {
  teamhouse_fight: {
    defaultDays: 12,
    tonePenalty: -35,
    domain: "drama",
    label: { en: "Teamhouse Clash", ru: "Ссора в тимхаусе", de: "Teamhaus-Konflikt" },
    replies: {
      en: [
        "Still not over what happened at the teamhouse. Keep it strictly about RL for now.",
        "Honestly I need some space after that teamhouse argument. We'll talk on the pitch.",
        "Don't act like everything's chill after the house blowup. Let's just scrim and get through the week."
      ],
      ru: [
        "Я ещё не отошёл от той ссоры в тимхаусе. Давай пока строго по игре.",
        "Честно, мне нужно остыть после того, что было дома. Поговорим на поле.",
        "Не делай вид, что всё норм после разборки в тимхаусе. Откатаем скримы и разойдёмся."
      ],
      de: [
        "Nach dem Streit im Teamhaus brauche ich erstmal Abstand. Bleiben wir beim Spiel.",
        "Tu nicht so, als wäre nach dem Teamhaus-Krach alles locker. Lass uns einfach spielen."
      ]
    }
  },
  school_missed_scrim: {
    defaultDays: 10,
    tonePenalty: -20,
    domain: "drama",
    label: { en: "Missed Scrims (Exams)", ru: "Пропуск скримов (Экзамены)", de: "Scrims verpasst (Prüfungen)" },
    replies: {
      en: [
        "Bro we had to scramble for a sub all week while you were studying. Vibes are rough rn.",
        "I get exams matter, fr, but missing evening scrims right before quals hurts our chem.",
        "Coach wasn't thrilled about us running 2v2s without you. Let's lock back in once exams finish."
      ],
      ru: [
        "Бро, мы всю неделю искали стендина на вечерние праки, пока ты зубрил. Химия реально просела.",
        "Понимаю, экзамены важны, но пропускать скримы перед квалами — удар по команде.",
        "Тренер недоволен, что мы пракались без тебя. Как сдашь — надо жёстко навёрстывать."
      ],
      de: [
        "Wir mussten die ganze Woche einen Ersatz für Scrims suchen, während du gelernt hast. Das drückt die Stimmung.",
        "Prüfungen sind wichtig, klar, aber fehlende Scrims vor den Qualis kosten uns Chemie."
      ]
    }
  },
  secret_tryout_leaked: {
    defaultDays: 21,
    tonePenalty: -50,
    domain: "drama",
    label: { en: "Leaked Secret Tryout", ru: "Слив тайного трайаута", de: "Geheimes Tryout geleakt" },
    replies: {
      en: [
        "Saw the leak. Running secret tryouts behind our backs? Don't ping me like we're cool.",
        "Crazy how I had to find out from ShiftRLE that you're trialing elsewhere. Zero trust left.",
        "You really snaked the whole squad while still under contract. We're done talking."
      ],
      ru: [
        "Видел слив. Втихаря трайаутишься за нашей спиной? Не пиши мне, будто всё ок.",
        "Офигенно узнавать от инсайдера, что ты уже ищешь другую оргу. Доверия ноль.",
        "Реально поступил как змея с составом. Нам не о чем болтать вне матчей."
      ],
      de: [
        "Hab den Leak gesehen. Heimliche Tryouts hinter unserem Rücken? Schreib mir erstmal nicht.",
        "Stark, über Insider zu erfahren, dass du woanders testest. Vertrauen ist weg."
      ]
    }
  },
  tryout_under_threat: {
    defaultDays: 14,
    tonePenalty: -25,
    domain: "drama",
    label: { en: "Roster Tension", ru: "Напряжение в составе", de: "Kader-Spannung" },
    replies: {
      en: [
        "Look, nothing's signed yet, we just had to explore options after the slump.",
        "It's business, man. If we win this weekend nobody's going anywhere."
      ],
      ru: [
        "Слушай, ничего не подписано, просто после спада пришлось смотреть варианты.",
        "Ничего личного, чисто бизнес. Выиграем этот уик-энд — и состав останется."
      ],
      de: [
        "Noch ist nichts unterschrieben, nach dem Tief mussten wir Optionen prüfen."
      ]
    }
  },
  package_deal_betrayed: {
    defaultDays: 60,
    tonePenalty: -75,
    domain: "drama",
    label: { en: "Broken Package Deal", ru: "Предательство пакта", de: "Gebrochener Pakt" },
    replies: {
      en: [
        "We had a pact to move together and you signed solo the second a bigger check arrived. Never speak to me again.",
        "Enjoy the solo bag, snake. See you on the pitch — I'm not forgetting this."
      ],
      ru: [
        "Мы договаривались переходить вдвоём, а ты свалил в соло при первом жирном оффере. Забудь мой ник.",
        "Наслаждайся чеком, змея. Увидимся в сетке — я тебе это припомню."
      ],
      de: [
        "Wir hatten einen Pakt zusammen zu wechseln und du bist allein abgehauen. Wir sehen uns auf dem Feld."
      ]
    }
  },
  package_deal_pact: {
    defaultDays: 120,
    tonePenalty: +18,
    domain: "prestige",
    label: { en: "Package Deal Pact", ru: "Пакт дуо-перехода", de: "Duo-Wechselpakt" },
    replies: {
      en: [
        "100% riding together into the next window. Told my agent we're a package deal.",
        "Locked in with you bro — wherever we sign, we go as a duo."
      ],
      ru: [
        "100% идём вместе в следующее окно. Уже сказал агенту, что мы только парой.",
        "С тобой до конца, бро — куда бы ни звали, переходим дуэтом."
      ],
      de: [
        "100 % zusammen ins nächste Fenster. Mein Agent weiss, dass wir im Paket wechseln."
      ]
    }
  },
  party_hangover: {
    defaultDays: 2,
    tonePenalty: +8,
    domain: "economy",
    label: { en: "Post-Party Hangover", ru: "После командной тусовки", de: "Nach der Team-Party" },
    replies: {
      en: ["Still recovering from your party haha, legs feel heavy but team vibes are elite."],
      ru: ["Всё ещё отхожу после твоей тусы хаха, руки тяжёлые, но вайб в команде пушка."],
      de: ["Erhole mich noch von deiner Party haha, schwere Beine aber top Stimmung im Team."]
    }
  },
  car_flex_backlash: {
    defaultDays: 7,
    tonePenalty: -10,
    domain: "drama",
    label: { en: "Hypercar Backlash", ru: "Хейт за понты на тачке", de: "Hypercar-Spott" },
    replies: {
      en: ["Y is cooking you for pulling up in the hypercar and going 0-3... shake it off for next series."],
      ru: ["На Y тебя жёстко стебут за приезд на гиперкаре и 0-3... давай сотрём это в следующей серии."],
      de: ["Auf Y gibt es Spott fürs Hypercar nach dem 0:3 – einfach nächste Serie antworten."]
    }
  },
  scam_sponsor_fallout: {
    defaultDays: 18,
    tonePenalty: -20,
    domain: "drama",
    label: { en: "Sponsor Scandal", ru: "Скандал со спонсором", de: "Sponsor-Skandal" },
    replies: {
      en: ["Rough week with that sponsor rug-pull. Hopefully the apology video cools the timeline down."],
      ru: ["Жёсткий залёт с тем скам-спонсором. Надеюсь, извинительное видео потушит пожар на Y."],
      de: ["Harte Woche mit dem Sponsor-Skandal. Hoffentlich beruhigt dein Statement die Lage."]
    }
  },
  humiliated_1v1: {
    defaultDays: 12,
    tonePenalty: -12,
    domain: "drama",
    label: { en: "Hype Backfire (Humiliated)", ru: "Провал раскрутки (Унижен)", de: "Hype-Blamage" },
    replies: {
      en: ["You talked huge before the 1v1 and got clipped... gotta bounce back quiet now."],
      ru: ["Ты громко наобещал перед 1v1 и проиграл... теперь отвечай только игрой."],
      de: ["Grosse Töne vor dem 1v1 und dann verloren – jetzt hilft nur Leistung."]
    }
  },
  public_guarantee_active: {
    defaultDays: 45,
    tonePenalty: 0,
    domain: "prestige",
    label: { en: "Public Guarantee Active", ru: "Активная публичная гарантия", de: "Öffentliches Versprechen" },
    replies: { en: [], ru: [], de: [] }
  },
  public_guarantee_failed: {
    defaultDays: 30,
    tonePenalty: -12,
    domain: "drama",
    label: { en: "Broken Guarantee Meme", ru: "Мем про проваленное обещание", de: "Gebrochenes Versprechen" },
    replies: {
      en: ["People are still screenshotting your guarantee tweet. Let's win something so it dies down."],
      ru: ["Люди всё ещё постят скрин твоего обещания. Надо забрать серию, чтобы тема затихла."],
      de: ["Die Leute teilen dein Versprechen immer noch. Ein Sieg bringt Ruhe rein."]
    }
  },
  ex_club_derby: {
    defaultDays: 90,
    tonePenalty: -18,
    domain: "drama",
    label: { en: "Ex-Club Derby", ru: "Дерби против бывшего клуба", de: "Ex-Klub-Derby" },
    replies: { en: [], ru: [], de: [] }
  },
  last_dance: {
    defaultDays: 365,
    tonePenalty: +15,
    domain: "prestige",
    label: { en: "The Last Dance", ru: "Последний танец", de: "The Last Dance" },
    replies: {
      en: ["Honored to share the pitch on your Last Dance. Let's send you out with a trophy."],
      ru: ["Честь играть с тобой в твой «Последний танец». Проводим тебя с кубком!"],
      de: ["Ehre, bei deinem Last Dance dabei zu sein. Holen wir dir den Abschiedstitel."]
    }
  },
  orgless_run: {
    defaultDays: 90,
    tonePenalty: +10,
    domain: "telemetry",
    label: { en: "Orgless Underdog Run", ru: "Поход Orgless-стака", de: "Orgless-Run" },
    replies: {
      en: ["No org, no problem — if we make Top 8 orgless, every CEO in the scene will be in our DMs."],
      ru: ["Без орги — не проблема. Зайдём в топ-8 стаком — все CEO сцены выстроятся в очередь!"],
      de: ["Ohne Org kein Problem – mit Top 8 klopfen alle grossen Orgs an."]
    }
  },
  ambassador_of_nation: {
    defaultDays: 365,
    tonePenalty: +10,
    domain: "prestige",
    label: { en: "Nation Ambassador", ru: "Амбассадор нации", de: "Botschafter der Nation" },
    replies: { en: [], ru: [], de: [] }
  },
  contract_jail: {
    defaultDays: 120,
    tonePenalty: -15,
    domain: "drama",
    label: { en: "Contract Jail", ru: "Контрактная тюрьма", de: "Vertragsgefängnis" },
    replies: {
      en: ["That buyout is criminal bro, whole scene is tweeting #FreeYou right now."],
      ru: ["Твой выкуп просто грабёж, бро — вся сцена уже спамит тегом #Free!"],
      de: ["Diese Ablöse ist absurd – die ganze Szene postet schon #Free."]
    }
  },
  allstar_snub_drama: {
    defaultDays: 21,
    tonePenalty: -22,
    domain: "drama",
    label: { en: "All-Star Snubbed Drama", ru: "Скандал «Украденный слот All-Star»", de: "All-Star-Kontroverse" },
    replies: {
      en: ["Fan votes carried you into All-Star over my stats, be real with yourself."],
      ru: ["Тебя протащили в All-Star чисто на медийке вместо моей статы, признай это."],
      de: ["Fan-Votes haben dich vor meinen Zahlen ins All-Star gebracht, sei ehrlich."]
    }
  }
};

/** Translate trilingual { en, ru, de } object with {var} interpolation */
function fillVars(/** @type {string} */ s, /** @type {Record<string, any>} */ vars) {
  return String(s || "").replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
}
function pickLang(/** @type {any} */ lang) {
  const s = String(lang || "en").toLowerCase();
  if (s.startsWith("ru")) return "ru";
  if (s.startsWith("de")) return "de";
  return "en";
}
function trText(/** @type {any} */ entry, /** @type {string} */ lang, /** @type {Record<string, any>} */ vars) {
  if (entry == null) return "";
  if (typeof entry === "string") return fillVars(entry, vars);
  const l = pickLang(lang);
  const raw = entry[l] ?? entry.en ?? entry.ru ?? entry.de ?? Object.values(entry)[0] ?? "";
  return fillVars(raw, vars);
}

/**
 * Resolve effective NPC mood & contextual reply override for any chat channel (Boostcord, RtP Discord, Y).
 * Combines base relation score [-100..100] with active conflict/bond tags targeting actorId (or team-wide).
 */
function resolveTone(/** @type {{ score: number, tags: any[], actorId?: any, isTeammate?: boolean, lang?: string, seed?: string }} */ o) {
  const base = clamp(Number(o.score) || 0, -100, 100);
  const tags = Array.isArray(o.tags) ? o.tags : [];
  const matching = tags.filter((t) => {
    if (!t || !TAG_DEFS[/** @type {keyof typeof TAG_DEFS} */ (t.tag)]) return false;
    if (t.targetId != null && o.actorId != null && String(t.targetId) === String(o.actorId)) return true;
    if (t.scope === "team" && o.isTeammate) return true;
    if (t.scope === "global") return true;
    return false;
  });

  let penalty = 0;
  /** @type {any} */
  let strongestConflict = null;
  let strongestConflictWithLine = null;
  let strongestPositive = null;

  const lang = pickLang(o.lang);
  for (const t of matching) {
    const def = TAG_DEFS[/** @type {keyof typeof TAG_DEFS} */ (t.tag)];
    const w = (def.tonePenalty || 0) * (Number(t.severity) || 1);
    penalty += w;
    const pool = (def.replies && (def.replies[lang] || def.replies.en)) || [];
    if (w < 0) {
      if (!strongestConflict || w < strongestConflict.w) strongestConflict = { t, def, w };
      if (pool.length && (!strongestConflictWithLine || w < strongestConflictWithLine.w)) strongestConflictWithLine = { t, def, w };
    }
    if (w > 0 && pool.length && (!strongestPositive || w > strongestPositive.w)) strongestPositive = { t, def, w };
  }

  const effectiveScore = clamp(r1(base + penalty), -100, 100);
  let mood = "neutral";
  if (effectiveScore <= -50) mood = "hostile";
  else if (effectiveScore <= -20) mood = "icy";
  else if (effectiveScore <= -5 || (strongestConflict && strongestConflict.w <= -18)) mood = "tense";
  else if (effectiveScore >= 55) mood = "loyal";
  else if (effectiveScore >= 22) mood = "warm";

  const chosen = strongestConflictWithLine || strongestConflict || (effectiveScore >= 20 ? strongestPositive : null);
  let line = null;
  if (chosen) {
    const pool = (chosen.def.replies && (chosen.def.replies[lang] || chosen.def.replies.en)) || [];
    if (pool.length) {
      const idx = hash32(`${o.seed || ""}:${chosen.t.tag}:${o.actorId || ""}`) % pool.length;
      line = pool[idx];
    }
  }

  return {
    mood,
    baseScore: base,
    effectiveScore,
    penalty: r1(penalty),
    activeTags: matching.map((x) => x.tag),
    primaryTag: chosen ? chosen.t.tag : null,
    overrideLine: line,
    rtpChemEquivalent: careerToRtp(effectiveScore),
  };
}

/**
 * Synchronize a career relation score [-100..+100] into Road to Pro's `r.friendMeta[name].chem` [5..100]
 * and recompute stack average `r.chem`. Pure function operating on RtP state `r`.
 */
function mirrorCareerToRtp(/** @type {any} */ r, /** @type {string} */ playerName, /** @type {number} */ careerScore, /** @type {string} */ today) {
  if (!r || !playerName) return false;
  const targetChem = careerToRtp(careerScore);
  const key = Object.keys(r.friendMeta || {}).find((k) => k.toLowerCase() === String(playerName).toLowerCase()) || playerName;
  const inContacts = (r.contacts || []).some((/** @type {any} */ c) => c && String(c.name || "").toLowerCase() === String(playerName).toLowerCase());
  const inFriends = (r.friends || []).some((/** @type {any} */ n) => String(n || "").toLowerCase() === String(playerName).toLowerCase());
  const inStack = (r.stack || []).some((/** @type {any} */ n) => String(n || "").toLowerCase() === String(playerName).toLowerCase());
  if (!inContacts && !inFriends && !inStack && !(r.friendMeta && r.friendMeta[key])) return false;

  r.friendMeta = r.friendMeta || {};
  const meta = (r.friendMeta[key] = r.friendMeta[key] || { since: today || r.day || "2026-01-01", chem: 50, talks: 0 });
  meta.chem = targetChem;

  if (inStack && Array.isArray(r.stack) && r.stack.length) {
    const vals = r.stack.map((/** @type {string} */ nm) => {
      const k = Object.keys(r.friendMeta).find((x) => x.toLowerCase() === String(nm).toLowerCase());
      return k && Number.isFinite(Number(r.friendMeta[k].chem)) ? Number(r.friendMeta[k].chem) : 50;
    });
    r.chem = clamp(Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), 5, 100);
  }
  return true;
}

module.exports = {
  DAY_MS,
  clamp,
  r1,
  isDate,
  addDays,
  daysBetween,
  hash32,
  DRAMA_SCALE,
  dramaFactorOf,
  careerToRtp,
  rtpToCareer,
  ARCHETYPES,
  archetypeOf,
  TAG_DEFS,
  fillVars,
  pickLang,
  trText,
  resolveTone,
  mirrorCareerToRtp,
};
