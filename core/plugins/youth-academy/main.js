"use strict";

const M = require("./model");
const P = require("./prodigies");
const CR = require("./country-regions");

const L = (de, en) => ({ de, en });

// ------------------------------------------------------------------ academy specialisations (Level 5 unlock, Rank II at Level 10, Residence excluded)
const SPEC_UNLOCK_LEVEL = 5;
const SPEC_UPGRADE_LEVEL = 10;
const SPEC_SWITCH_COST = 2000000;
const ACADEMY_SPECS = {
  training_ground: {
    name: L("Trainingsgelande", "Training Ground"),
    prices: [1500000, 2500000],
    chancePercentPoints: [5, 10],
  },
  performance_lab: {
    name: L("Performance-Labor", "Performance Lab"),
    prices: [1500000, 2500000],
    amountHundredths: [10, 15],
  },
  second_chance: {
    name: L("Zweite-Chance-Programm", "Second Chance Programme"),
    prices: [1500000, 2500000],
    retryChance: [0.25, 0.5],
  },
  open_trials: {
    name: L("Offene Deutungen", "Open Trials"),
    prices: [500000, 1000000],
    prospects: [[1, 2], [2, 3]],
    scoutTier: ["bad", "mid"],
  },
  scouting_hub: {
    name: L("Scouting-Hub", "Scouting Hub"),
    prices: [1500000, 2500000],
    globalReach: [true, true],
  },
};
const SPEC_IDS = Object.keys(ACADEMY_SPECS);

/**
 * Youth academy (manager careers).
 *
 * - The club builds the academy itself (its own price, levels 1-8; the staff's engineer makes it cheaper).
 *   Extra places are bought one by one; facility, places and prospects cost upkeep every week (model.js).
 * - New prospects come on the season's intake days only (2-4, setting): scouts of the staff plugin search
 *   the club's region in the four weeks before an intake day; the found prospects come as a report on that day.
 * - Prospects in the academy are not game players yet: they live in this plugin's career data and grow weekly
 *   (level, youth coach, setting). Signing one makes a real game player with the game's own makePlayer.
 * - The squad can be loaned out while a loan manager is hired: graduates, and first-team players, who learn less there
 *   (SQUAD_GAIN) but whose wage the host pays a share of. Both share his places. Whoever played comes back content.
 *   A loan is a game absence ("on loan at X"):
 *   the player stays registered with the club, cannot be picked, and develops every week (playing time)
 *   and with the host club's results, faster than in the academy.
 *
 * - Young prodigies (prodigies.js): children of 7 to 12 with a ranked MMR and nothing else, too young for the RLCS. New
 *   names every month, the club pins the ones it follows; at 15 a pinned one comes as a report like a scout's find.
 *
 * Game parts: league:processDailyEvents (the day), engine:startNextSeason (ageing, loans back),
 * league makePlayer, usedNamesSet, proHandle, nationPool, wageFor, pushInbox, pushLedger, fixtureHomeWon.
 */
module.exports = function activate(ctx) {
  const log = ctx.log;
  const store = ctx.store.define({
    version: 3,
    defaults: () => ({ level: 0, extraPlaces: 0, builtOn: null, paid: 0, seed: null, nextId: 1, searches: [], prospects: [], graduates: [], loans: [], history: [], lastWeek: null, seasonStart: null, seasonOf: null, kids: [], kidsMonth: null, rentMonth: null, rentArrears: 0, rentMissedMonths: 0, spec: null, specRank: 0, specSeason: null, nonYouthLoans: [], nonYouthLoanOffers: [], nonYouthLoanSeed: null }),
    // v2: levels 1-8 and bought places (the old places stay as free extra places)
    // v3: levels 1-10 and monthly rent fields
    migrations: { 2: (d) => M.migrateV1(d), 3: (d) => M.migrateV2(d) },
  });
  const staff = () => ctx.services.get("staff");

  // ------------------------------------------------------------------ service API for cross-plugin access (staff plugin pays academy arrears)

  const academyService = {
    /** what rent is due this month: { rent, arrears, missedMonths, suspended } */
    getRentDue(state) {
      const d = data(state);
      if (!d.level) return { rent: 0, arrears: 0, missedMonths: 0, suspended: false };
      const team = teamOf(state);
      const paid = Number(d.paid || 0);
      const rent = Math.round(paid * M.RENT_RATE * (1 - discount(state)));
      const arrears = Math.round(Number(d.rentArrears) || 0);
      const missed = Number(d.rentMissedMonths) || 0;
      const suspended = d.level > 0 && arrears > 0 && missed >= M.RENT_SUSPEND_AFTER_MISSED_MONTHS;
      return { rent, arrears, missedMonths: missed, suspended };
    },
    /** settle all outstanding academy rent at once. Returns { ok, paid } */
    payRentArrears(state) {
      const d = data(state);
      if (!d.level) return { ok: true, paid: 0 };
      const due = Math.round(Number(d.rentArrears) || 0);
      if (due <= 0) return { ok: true, paid: 0 };
      const team = teamOf(state);
      if (!team || (Number(team.budget) || 0) < due) {
        return { ok: false, error: "The club cannot cover the outstanding Youth Academy rent." };
      }
      const wasSuspended = d.level > 0 && due > 0 && (Number(d.rentMissedMonths) || 0) >= M.RENT_SUSPEND_AFTER_MISSED_MONTHS;
      team.budget = Math.round((Number(team.budget) || 0) - due);
      const f = fn("pushLedger");
      if (f) f(state, "facility", -due, "Youth Academy rent and upkeep (arrears)");
      else if (!Array.isArray(state.ledger)) state.ledger = [];
      state.ledger.push({ date: state.currentDate, kind: "facility", amount: -due, note: "Youth Academy rent and upkeep (arrears)" });
      d.rentArrears = 0;
      d.rentMissedMonths = 0;
      return { ok: true, paid: due };
    },
  };
  ctx.services.provide("youth-academy", academyService);

  // ------------------------------------------------------------------ game access (with fallbacks)

  const lg = (name) => ctx.game.get("league", name);
  const fn = (name) => {
    const f = lg(name);
    return typeof f === "function" ? f : null;
  };
  const isManager = (state) => !!state && typeof state === "object" && ctx.game.careerType(state) === "manager";
  function lang() {
    try {
      const i18n = ctx.game.get("main", "I18N");
      const l = i18n && typeof i18n.getLanguage === "function" ? String(i18n.getLanguage() || "") : "";
      return l.startsWith("de") ? "de" : "en";
    } catch (e) {
      return "en";
    }
  }
  const say = (text) => (text && typeof text === "object" ? text[lang()] || text.en : String(text || ""));
  /** "29.01.2026" / "29 Jan 2026" */
  function dayText(iso, l) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return String(iso || "");
    if (l === "de") return `${m[3]}.${m[2]}.${m[1]}`;
    const mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1];
    return `${Number(m[3])} ${mon} ${m[1]}`;
  }
  const L = M.L;
  const fail = (de, en) => ({ ok: false, error: say(L(de, en)) });

  function teamOf(state, id = state.userTeamId) {
    const f = fn("teamById");
    if (f) return f(state, id) || null;
    return (state.teams || []).find((t) => t && t.id === id) || null;
  }
  function playerOf(state, id) {
    const f = fn("playerById");
    if (f) return f(state, id) || null;
    return (state.players || []).find((p) => p && p.id === id) || null;
  }
  function addDays(date, n) {
    const f = fn("addDays");
    if (f) return f(date, n);
    const d = new Date(date + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function daysBetween(a, b) {
    const f = fn("daysBetween");
    if (f) return f(a, b);
    return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
  }
  const isReal = (state) => {
    const f = fn("realMoney");
    return f ? !!f(state) : state.economy === "real";
  };
  const legacyScale = () => Number(lg("FACILITY_LEGACY_SCALE")) || 35;
  function money(state, real, step) {
    const x = real * (isReal(state) ? 1 : legacyScale()) * ((Number(ctx.settings.get("costs", state)) || 100) / 100);
    const s = isReal(state) ? step : step * 10;
    return Math.max(s, Math.round(x / s) * s);
  }
  function ledger(state, amount, note) {
    const f = fn("pushLedger");
    if (f) return f(state, "facility", amount, note);
    if (!Array.isArray(state.ledger)) state.ledger = [];
    state.ledger.push({ date: state.currentDate, kind: "facility", amount: Math.round(amount), note });
  }
  function mail(state, title, body) {
    if (!ctx.settings.get("mails", state)) return;
    const msg = { type: "news", title: say(title), body: say(body) };
    const f = fn("pushInbox");
    if (f) return f(state, msg);
    if (!Array.isArray(state.inbox)) state.inbox = [];
    state.inbox.push({ id: state.nextId++, date: state.currentDate, unread: true, resolved: false, ...msg });
  }
  function wageRoom(state) {
    const f = fn("wageRoom");
    if (f) return Number(f(state)) || 0;
    const team = teamOf(state);
    const bill = fn("wageBill");
    return (Number(team && team.wageBudget) || 0) - (bill ? Number(bill(state).total) || 0 : 0);
  }
  const rosterMax = () => Number(lg("ROSTER_MAX")) || 7;
  /** is the player out today (injury, loan, ...)? */
  const absentToday = (state, p) => !!(p && p.absence && p.absence.until >= state.currentDate && (!p.absence.since || p.absence.since <= state.currentDate));

  // ------------------------------------------------------------------ career data

  function data(state) {
    const d = store.get(state);
    if (d.seed == null) d.seed = M.hash(`${state.userTeamId}:${state.startDate || ""}:${state.currentDate || ""}`);
    if (!/^[0-9a-f]{32}$/i.test(String(d.nonYouthLoanSeed || ""))) d.nonYouthLoanSeed = M.hash(`${d.seed}:nyl`);
    for (const k of ["searches", "prospects", "graduates", "loans", "history", "kids", "nonYouthLoans", "nonYouthLoanOffers"]) if (!Array.isArray(d[k])) d[k] = [];
    d.level = M.clamp(Math.floor(Number(d.level) || 0), 0, M.MAX_LEVEL);
    d.extraPlaces = Math.max(0, Math.floor(Number(d.extraPlaces) || 0));
    return d;
  }
  const nextId = (d) => () => d.nextId++;

  /** once per career: the academy of the Addon Manager's add-on of the same name, when none was built here yet */
  function takeOver(state) {
    const old = state && state.hubPlusData && state.hubPlusData["youth-academy"];
    if (!old || !isManager(state)) return false;
    const d = data(state);
    if (d.fromAddon || d.level || d.prospects.length) return false;
    const got = M.fromAddon(old, { date: state.currentDate || null, players: state.players, teamId: state.userTeamId, nextId: nextId(d) });
    if (!got) return false;
    Object.assign(d, got, { builtOn: state.currentDate || null, fromAddon: state.currentDate || true, idle: true });
    const bill = `$${upkeep(state, d).total.toLocaleString("en-US")}`;
    mail(
      state,
      L("Deine Nachwuchs-Akademie ist wieder da", "Your youth academy is back"),
      L(
        `Die Akademie aus dem Add-on gehört jetzt zu BoostHub: Stufe ${d.level}, ${enrolled(d).length} Talente. Sie ruht und kostet nichts, bis du dort etwas tust (Talente suchen, aufnehmen, ausbauen). Ab dann kostet sie ${bill} pro Woche. Du findest sie unter Team → Akademie.`,
        `The academy of the add-on now belongs to BoostHub: level ${d.level}, ${enrolled(d).length} prospects. It rests and costs nothing until you do something there (search, take in or build). From then on it costs ${bill} a week. You find it under Team → Academy.`
      )
    );
    log.info(`academy of the Youth Academy add-on taken over: level ${got.level}, ${got.prospects.length} prospects, ${got.graduates.length} graduates`);
    return true;
  }
  ctx.events.on("game:career-loaded", ({ state }) => {
    try {
      takeOver(state);
    } catch (e) {
      log.warn("the old add-on's academy could not be taken over:", e);
    }
  });
  const growth = (state) => M.growthMult(ctx.settings.get("growth", state));
  const discount = (state) => {
    const s = staff();
    return s && typeof s.engineerDiscount === "function" ? Number(s.engineerDiscount(state)) || 0 : 0;
  };
  /** what the next level costs right now (with the engineer), or null at the top */
  function nextPrice(state, d) {
    const base = M.priceOf(d.level);
    if (base == null) return null;
    return money(state, base * (1 - discount(state)), 1000);
  }
  const searchFee = (state, duration, isSameRegion) => {
    const months = M.SCOUT_DURATIONS.includes(Number(duration)) ? Number(duration) : 2;
    const costs = M.SCOUT_SEARCH_COSTS[months];
    const base = isSameRegion ? costs.same : costs.different;
    return money(state, base, 100);
  };
  /** what the next extra place costs right now (with the engineer), or null at the limit */
  function placeCost(state, d) {
    const base = M.placePrice(d.extraPlaces);
    return base == null ? null : money(state, base * (1 - discount(state)), 1000);
  }
  /** the weekly upkeep in the save's money: facility, extra places, prospects in the academy */
  function upkeep(state, d, enrolledCount) {
    const u = M.upkeepOf({ level: d.level, extraPlaces: d.extraPlaces, enrolled: enrolledCount == null ? enrolled(d).length : enrolledCount });
    const m = (x) => (x ? money(state, x, 10) : 0);
    const out = { facility: m(u.facility), places: m(u.places), prospects: m(u.prospects), perProspect: d.level ? m(M.PROSPECT_UPKEEP) : 0, perPlace: d.level ? m(M.PLACE.upkeep) : 0 };
    out.total = out.facility + out.places + out.prospects;
    return out;
  }
  const coachTier = (state) => {
    const c = staff() && staff().youthCoach(state);
    return c ? Number(c.tier) || 0 : 0;
  };

  // ------------------------------------------------------------------ the season's intake days

  /** the season being played: its first and last event day (else the day the season began, plus a normal length) */
  function seasonSpan(state, d) {
    const evs = (Array.isArray(state.events) ? state.events : []).filter((e) => e && typeof e.startDate === "string" && typeof e.endDate === "string");
    const starts = evs.map((e) => e.startDate.slice(0, 10)).sort();
    const ends = evs.map((e) => e.endDate.slice(0, 10)).sort();
    const known = d.seasonStart && (d.seasonOf == null || state.season == null || d.seasonOf === state.season) ? d.seasonStart : null;
    let start = starts[0] || known || state.startDate || state.currentDate || null;
    if (known && start && known < start) start = known;
    return { start, end: ends.length ? ends[ends.length - 1] : null, eventEnds: ends };
  }
  const intakeSetting = (state) => M.intakeCount(ctx.settings.get("intakes", state));
  function intakes(state, d) {
    const s = seasonSpan(state, d);
    return M.intakeDates({ start: s.start, end: s.end, count: intakeSetting(state), eventEnds: s.eventEnds });
  }

  // ------------------------------------------------------------------ building and searching

  function build(state) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    const price = nextPrice(state, d);
    if (price == null) return fail("Die Akademie ist schon voll ausgebaut.", "The academy is fully built.");
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.level += 1;
    d.paid = Math.round((Number(d.paid) || 0) + price);
    if (d.level === 1) d.builtOn = state.currentDate || null;
    ledger(state, -price, say(L(`Nachwuchs-Akademie Stufe ${d.level}`, `Youth academy level ${d.level}`)));
    return { ok: true, level: d.level, price };
  }

  /** one more place for a prospect: dearer with every place, and it costs upkeep every week */
  function addPlace(state) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    if (!d.level) return fail("Baue zuerst die Akademie.", "Build the academy first.");
    const price = placeCost(state, d);
    if (price == null) return fail("Mehr Plätze gehen nicht.", "No more places possible.");
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.extraPlaces += 1;
    d.paid = Math.round((Number(d.paid) || 0) + price);
    ledger(state, -price, say(L("Nachwuchs-Akademie: ein Platz mehr", "Youth academy: one more place")));
    return { ok: true, places: places(d), price };
  }

  function search(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    if (!d.level) return fail("Baue zuerst die Akademie.", "Build the academy first.");
    const s = staff();
    if (!s) return fail("Das Staff-Plugin fehlt.", "The staff plugin is missing.");
    const focus = M.FOCUS[p.focus] ? p.focus : "balanced";
    const scout = s.scouts(state).find((x) => String(x.id) === String(p.scoutId));
    if (!scout) return fail("Diesen Scout gibt es nicht mehr.", "This scout no longer exists.");
    const plan = M.searchPlan(intakes(state, d), state.currentDate);
    if (!plan) return fail("Diese Saison gibt es keine Sichtung mehr. Die nächste ist bald nach dem Saisonstart.", "No intake left this season. The next one is soon after the season starts.");
    if (!plan.open) {
      return fail(
        `Die nächste Sichtung ist am ${dayText(plan.intake, "de")}. Scouts können ab dem ${dayText(plan.opens, "de")} losgeschickt werden.`,
        `The next intake is on ${dayText(plan.intake, "en")}. Scouts can be sent from ${dayText(plan.opens, "en")}.`
      );
    }
    const team = teamOf(state);
    const country = String(p.country || "").trim();
    const region = CR.regionForCountry(country) || (team && team.region ? String(team.region) : null);
    const playstyle = String(p.playstyle || "any");
    const duration = M.SCOUT_DURATIONS.includes(Number(p.duration)) ? Number(p.duration) : 2;
    const isSameRegion = region === (team && team.region ? String(team.region) : null);
    const fee = searchFee(state, duration, isSameRegion);
    if (!team || (Number(team.budget) || 0) < fee) return fail("Zu wenig Budget für die Suche.", "Not enough budget for the search.");
    const end = plan.intake;
    const r = s.reserveScout(state, scout.id, "youth-academy", end);
    if (!r || !r.ok) return r || fail("Der Scout ist nicht frei.", "The scout is not free.");
    team.budget = Math.round((Number(team.budget) || 0) - fee);
    ledger(state, -fee, say(L(`Talentsuche: ${scout.name}`, `Talent search: ${scout.name}`)));
    const eyeForTalent = scout && scout.attributes && Number.isFinite(Number(scout.attributes.eye_for_talent))
      ? Number(scout.attributes.eye_for_talent) : null;
    const entry = { id: d.nextId++, scoutId: scout.id, scoutName: scout.name, tier: scout.tier, width: scout.academy, focus, country, region, playstyle, duration, eyeForTalent, startDate: state.currentDate, endDate: end, days: plan.days };
    d.searches.push(entry);
    return { ok: true, search: entry, fee };
  }

  function cancelSearch(state, p) {
    const d = data(state);
    const i = d.searches.findIndex((x) => String(x.id) === String(p.id));
    if (i < 0) return fail("Diese Suche läuft nicht mehr.", "This search is no longer running.");
    const [entry] = d.searches.splice(i, 1);
    const s = staff();
    if (s) s.releaseScout(state, entry.scoutId);
    return { ok: true };
  }

  function prospectName(state, rand, taken) {
    const pro = fn("proHandle");
    for (let i = 0; i < 30; i++) {
      let name = null;
      try {
        name = pro ? String(pro(rand) || "") : "";
      } catch (e) {
        name = "";
      }
      if (!name) name = ownHandle(rand);
      if (!taken.has(name.toLowerCase())) {
        taken.add(name.toLowerCase());
        return name;
      }
    }
    const name = ownHandle(rand) + (taken.size % 100);
    taken.add(name.toLowerCase());
    return name;
  }
  function takenNames(state, d) {
    const set = new Set();
    for (const p of state.players || []) if (p && p.name) set.add(String(p.name).toLowerCase());
    for (const p of d.prospects) if (p && p.name) set.add(String(p.name).toLowerCase());
    for (const p of d.kids) if (p && p.name) set.add(String(p.name).toLowerCase());
    return set;
  }
  function nationFor(state, rand, region) {
    const pool = fn("nationPool");
    const team = teamOf(state);
    const searchRegion = region || (team && team.region ? String(team.region) : null);
    try {
      const list = pool && searchRegion ? pool(state, searchRegion) : null;
      return Array.isArray(list) && list.length ? list[Math.floor(rand() * list.length)] : null;
    } catch (e) {
      return null;
    }
  }

  function finishSearch(state, d, entry) {
    const rand = M.rng(`${d.seed}:search:${entry.id}`);
    const taken = takenNames(state, d);
    const scout = staff() && staff().scouts(state).find((x) => String(x.id) === String(entry.scoutId));
    const specialismRegion = scout && scout.specialismRegion ? String(scout.specialismRegion) : null;
    const found = M.makeProspects(rand, {
      level: d.level,
      focus: entry.focus,
      scoutTier: entry.tier,
      width: entry.width,
      duration: entry.duration,
      coachTier: coachTier(state),
      talent: ctx.settings.get("talent", state),
      name: (r) => prospectName(state, r, taken),
      nation: (r) => nationFor(state, r, entry.region),
      nextId: nextId(d),
      eyeForTalent: entry.eyeForTalent,
      specialismRegion,
      region: entry.region,
    });
    for (const p of found) Object.assign(p, { foundOn: state.currentDate, scoutName: entry.scoutName, focus: entry.focus });
    d.prospects.push(...found);
    const s = staff();
    if (s) s.releaseScout(state, entry.scoutId);
    const names = found.map((p) => p.name).join(", ");
    mail(
      state,
      L(`Talentsuche: ${found.length} gefunden`, `Talent search: ${found.length} found`),
      L(
        `Sichtungstag: ${entry.scoutName} ist zurück und empfiehlt: ${names}. Du findest den Bericht unter Team → Akademie.`,
        `Intake day: ${entry.scoutName} is back and recommends: ${names}. The report is under Team → Academy.`
      )
    );
    return found;
  }

  // ------------------------------------------------------------------ young prodigies

  /** the months from the last one the board had up to today (a long jump: the last twelve are enough) */
  function monthsDue(from, today) {
    const now = String(today || "").slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(now)) return [];
    if (!/^\d{4}-\d{2}$/.test(from || "")) return [now];
    const out = [];
    let [y, m] = from.split("-").map(Number);
    while (out.length < 240) {
      m++;
      if (m > 12) (m = 1), y++;
      const key = `${y}-${String(m).padStart(2, "0")}`;
      if (key > now) break;
      out.push(key);
    }
    return out.slice(-12);
  }
  /** a new month on the ladder: the children play on, new names turn up (the same ones however often it is asked) */
  function kidsTick(state, d) {
    if (!d.level || ctx.settings.get("prodigies", state) === false) return;
    const first = !d.kidsMonth;
    for (const month of monthsDue(d.kidsMonth, state.currentDate)) {
      const rand = M.rng(`${d.seed}:kids:${month}`);
      const taken = takenNames(state, d);
      const before = new Set(d.kids.map((k) => k.id));
      d.kids = P.boardMonth(d.kids, rand, {
        month,
        talent: ctx.settings.get("talent", state),
        name: (r) => prospectName(state, r, taken),
        nation: (r) => nationFor(state, r, null),
        nextId: nextId(d),
        // the first look finds a few more than one month brings
        count: first ? P.PER_MONTH + 4 : P.PER_MONTH,
      });
      d.kidsMonth = month;
      for (const k of d.kids) {
        const s = P.shown(k);
        if (before.has(k.id) || s.level === "low") continue;
        mail(
          state,
          L(`${k.name}, ${k.age} Jahre: ${s.best} MMR`, `${k.name}, aged ${k.age}: ${s.best} MMR`),
          L(
            `Ganz Ranked spricht über ${k.name}: ${k.age} Jahre alt und schon bei ${s.best} im ${s.bestMode}. Für die RLCS ist es noch zu früh, das geht ab ${P.AGE.ofAge}. Unter Team → Akademie → Junge Talente kannst du den Namen auf deine Beobachtungsliste setzen.`,
            `The whole ladder talks about ${k.name}: aged ${k.age} and already at ${s.best} in ${s.bestMode}. Too young for the RLCS, which asks for ${P.AGE.ofAge}. You can put the name on your scouting board under Team → Academy → Young prodigies.`
          )
        );
      }
    }
  }
  /** follow a child on the scouting board, or stop following */
  function pin(state, p) {
    const d = data(state);
    const k = d.kids.find((x) => String(x.id) === String(p.id));
    if (!k) return fail("Dieser Name ist nicht mehr da.", "This name is gone.");
    const on = p.on == null ? !k.pinned : !!p.on;
    if (on && !k.pinned && d.kids.filter((x) => x.pinned).length >= P.PINS) return fail(`Deine Beobachtungsliste ist voll (${P.PINS}).`, `Your scouting board is full (${P.PINS}).`);
    k.pinned = on;
    if (on && k.followed == null) k.followed = 0;
    // taken off: not gone at once, a wrong press can be put right this month
    if (!on) k.months = Math.min(Number(k.months) || 0, P.STAY_MONTHS - 1);
    return { ok: true, pinned: on, name: k.name };
  }
  /** a year older; who is 15 now and was followed comes as a report */
  function kidsYear(state, d) {
    const of = [];
    for (const k of d.kids) {
      k.age = (Number(k.age) || P.AGE.from) + 1;
      if (k.age >= P.AGE.ofAge && k.pinned) of.push(k);
    }
    d.kids = d.kids.filter((k) => k.age < P.AGE.ofAge && (k.pinned || k.age <= P.AGE.prodigy));
    if (!of.length) return;
    for (const k of of) {
      const pr = P.toProspect(k, M.rng(`${d.seed}:kid:${k.id}`), d.nextId++);
      d.prospects.push(Object.assign(pr, { foundOn: state.currentDate, scoutName: say(L("Beobachtungsliste", "Scouting board")), focus: "talent" }));
    }
    const names = of.map((k) => k.name).join(", ");
    mail(
      state,
      L(`Jetzt alt genug: ${names}`, `Old enough now: ${names}`),
      L(
        `Von deiner Beobachtungsliste: ${names}. Mit ${P.AGE.ofAge} ist die RLCS erlaubt. Der Bericht liegt unter Team → Akademie, dort kannst du das Talent aufnehmen.`,
        `From your scouting board: ${names}. At ${P.AGE.ofAge} the RLCS is open. The report is under Team → Academy, where you can take the prospect in.`
      )
    );
  }

  // ------------------------------------------------------------------ prospects

  const findProspect = (d, id) => d.prospects.find((x) => String(x.id) === String(id)) || null;
  const places = (d) => M.placesOf(d.level, d.extraPlaces);
  const enrolled = (d) => d.prospects.filter((x) => x.status === "academy");

  function enroll(state, p) {
    const d = data(state);
    const pr = findProspect(d, p.id);
    if (!pr || pr.status !== "report") return fail("Dieses Talent ist nicht mehr da.", "This prospect is gone.");
    if (enrolled(d).length >= places(d)) return fail("Die Akademie ist voll. Kaufe einen Platz dazu oder gib einem Talent einen Vertrag.", "The academy is full. Buy another place or sign a prospect.");
    pr.status = "academy";
    pr.joinedOn = state.currentDate;
    pr.startRating = pr.rating;
    pr.gained = 0;
    pr.week = 0;
    return { ok: true };
  }

  function release(state, p) {
    const d = data(state);
    const i = d.prospects.findIndex((x) => String(x.id) === String(p.id));
    if (i < 0) return fail("Dieses Talent ist nicht mehr da.", "This prospect is gone.");
    d.prospects.splice(i, 1);
    return { ok: true };
  }

  /** what the club would pay the prospect as a pro (the game's own wage formula) */
  function wageOf(state, pr) {
    const f = fn("wageFor");
    if (!f) return null;
    try {
      return Number(f({ name: pr.name, rating: Math.floor(pr.rating), age: pr.age, followers: 0 }, state)) || 0;
    } catch (e) {
      return null;
    }
  }

  function sign(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    const pr = findProspect(d, p.id);
    if (!pr || pr.status !== "academy") return fail("Nur Talente aus der Akademie bekommen einen Vertrag.", "Only academy prospects can be signed.");
    const team = teamOf(state);
    if (!team || !Array.isArray(team.playerIds)) return fail("Kein Club gefunden.", "No club found.");
    if (team.playerIds.length >= rosterMax()) return fail(`Der Kader ist voll (${rosterMax()} Spieler).`, `The squad is full (${rosterMax()} players).`);
    const make = fn("makePlayer");
    const names = fn("usedNamesSet");
    if (!make) return fail("Diese Spielversion kann keine Spieler anlegen.", "This game version cannot create players.");
    const wage = wageOf(state, pr);
    if (wage != null && wage > wageRoom(state)) return fail("Zu wenig Spielraum im Lohnbudget.", "Not enough room in the wage budget.");

    const id = (state.players || []).reduce((max, x) => Math.max(max, Number(x && x.id) || 0), 0) + 1;
    const used = names ? names(state) : new Set((state.players || []).map((x) => x && x.name));
    const rand = M.rng(`${d.seed}:sign:${pr.id}`);
    let name = pr.name;
    if (used.has(name)) name = `${name}${id % 100}`;
    used.add(name);
    const player = make(rand, used, { id, name, teamId: team.id, age: pr.age, rating: Math.floor(pr.rating), nation: pr.nation || null });
    if (!player || typeof player !== "object") return fail("Der Spieler konnte nicht angelegt werden.", "The player could not be created.");
    player.ratingExact = pr.rating;
    player.rating = Math.floor(pr.rating + 1e-9);
    player.potential = Math.max(player.rating, pr.potential);
    player.contractSeasons = 3;
    player.signedDate = state.currentDate;
    const w = fn("wageFor");
    if (w) player.wage = Number(w(player, state)) || player.wage;
    if (!Array.isArray(state.players)) state.players = [];
    state.players.push(player);
    team.playerIds.push(id);

    d.prospects = d.prospects.filter((x) => x !== pr);
    d.graduates.push({ playerId: id, name: player.name, signedOn: state.currentDate, fromRating: pr.startRating == null ? pr.rating : pr.startRating });
    if (d.graduates.length > 40) d.graduates.splice(0, d.graduates.length - 40);
    return { ok: true, playerId: id, name: player.name, wage: player.wage };
  }

  // ------------------------------------------------------------------ loans

  const loanOf = (d, playerId) => d.loans.find((l) => String(l.playerId) === String(playerId)) || null;
  const exact = (p) => (p.ratingExact == null ? Number(p.rating) : Number(p.ratingExact));

  function hostClubs(state, player) {
    const me = teamOf(state);
    const clubs = (state.teams || []).filter((t) => t && !t.national && t.id !== state.userTeamId && Array.isArray(t.playerIds) && t.playerIds.length >= 3);
    const local = clubs.filter((t) => me && t.region === me.region);
    const list = (local.length >= 3 ? local : clubs).map((t) => ({
      id: t.id,
      name: t.name,
      ratings: t.playerIds.map((id) => playerOf(state, id)).filter((x) => x && !x.retired).map((x) => Number(x.rating) || 0),
    }));
    return list.length ? list : [];
  }

  /** what the hosts pay of our players' wages a week */
  function hostShares(state) {
    const loans = store.get(state).loans;
    let sum = 0;
    for (const l of Array.isArray(loans) ? loans : []) {
      const p = l && l.share > 0 ? playerOf(state, l.playerId) : null;
      if (p && !p.retired && p.teamId === state.userTeamId) sum += Math.round((Number(p.wage) || 0) * l.share);
    }
    return sum;
  }
  const isGraduate = (d, playerId) => d.graduates.some((g) => String(g.playerId) === String(playerId));
  /** this week's offers for a player */
  function offers(state, playerId) {
    const d = data(state);
    const p = playerOf(state, playerId);
    if (!p) return [];
    const week = Math.floor(Math.max(0, daysBetween(state.startDate || state.currentDate, state.currentDate)) / 7);
    const rand = M.rng(`${d.seed}:offers:${playerId}:${week}`);
    const list = M.loanOffers(rand, hostClubs(state, p), Number(p.rating) || 0);
    // (a graduate's offers stay as they always were)
    return isGraduate(d, playerId) ? list : list.map((o) => ({ ...o, share: M.SHARES[Math.floor(rand() * M.SHARES.length)] }));
  }

  /** games of a club on the schedule after `from`, up to `to` */
  function hostGames(state, hostId, from, to) {
    let n = 0;
    for (const f of state.fixtures || []) if (f && f.date && (f.homeId === hostId || f.awayId === hostId) && f.date > from && f.date <= to) n++;
    return n;
  }
  /** what a loan should bring: weekly rolls plus the host's scheduled games */
  function loanExpectation(state, hostId, weeks, playtime, part = 1) {
    const lm = staff() && staff().loanManager(state);
    const games = hostGames(state, hostId, state.currentDate, addDays(state.currentDate, weeks * 7));
    return { games, gain: Math.round(M.expectedLoan({ weeks, games, playtime, lm, mult: growth(state) * part }) * 100) / 100 };
  }

  function canLoan(state, d, playerId) {
    const lm = staff() && staff().loanManager(state);
    if (!lm) return fail("Stelle einen Leihmanager ein (Team → Staff).", "Hire a loan manager (Team → Staff).");
    if (sharedActiveLoanCount(d) >= lm.capacity) return fail(`Dein Leihmanager betreut schon ${lm.capacity} ${lm.capacity === 1 ? "Leihe" : "Leihen"}.`, `Your loan manager already handles ${lm.capacity} loan${lm.capacity === 1 ? "" : "s"}.`);
    const p = playerOf(state, playerId);
    const team = teamOf(state);
    if (p && p.isUser) return fail("Dich selbst kannst du nicht verleihen.", "You cannot loan yourself out.");
    if (!p || p.retired || !team || !team.playerIds.includes(p.id)) return fail("Der Spieler ist nicht mehr in deinem Kader.", "The player is no longer in your squad.");
    if (loanOf(d, p.id)) return fail("Der Spieler ist schon verliehen.", "The player is already on loan.");
    if (absentToday(state, p)) return fail("Der Spieler fällt gerade aus.", "The player is out at the moment.");
    const sc = fn("seasonComplete");
    if (sc && sc(state)) return fail("Die Saison ist vorbei. Leihen gibt es wieder in der neuen Saison.", "The season is over. Loans open again next season.");
    const available = team.playerIds.map((id) => playerOf(state, id)).filter((x) => x && !x.retired && x.id !== p.id && !absentToday(state, x)).length;
    if (available < M.MIN_AVAILABLE) return fail(`Ohne ihn hättest du keine ${M.MIN_AVAILABLE} einsatzbereiten Spieler mehr.`, `Without him you would not have ${M.MIN_AVAILABLE} available players.`);
    return { ok: true, player: p, lm };
  }

  function startLoan(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    const check = canLoan(state, d, p.playerId);
    if (!check.ok) return check;
    const offer = offers(state, p.playerId).find((o) => String(o.hostId) === String(p.hostId) && Number(o.weeks) === Number(p.weeks));
    if (!offer) return fail("Dieses Angebot gilt nicht mehr.", "This offer is no longer valid.");
    const player = check.player;
    const days = offer.weeks * 7;
    const end = addDays(state.currentDate, days);
    player.absence = {
      reason: say(L(`Leihe bei ${offer.hostName}`, `On loan at ${offer.hostName}`)),
      cat: "loan",
      since: state.currentDate,
      until: end,
      days,
    };
    const loan = {
      playerId: player.id,
      name: player.name,
      hostId: offer.hostId,
      hostName: offer.hostName,
      playtime: offer.playtime,
      // from the first team: he learns less, and the host pays its share
      ...(offer.share == null ? {} : { squad: true, share: offer.share }),
      startDate: state.currentDate,
      endDate: end,
      startRating: exact(player),
      games: 0,
      wins: 0,
      gained: 0,
      seen: [],
    };
    d.loans.push(loan);
    return { ok: true, loan: { ...loan, seen: undefined } };
  }

  /** three weeks and more with matches: the time on the bench is forgotten and he is content again (never less than he is) */
  function content(p, loan) {
    if (!p || p.retired || loan.playtime === "bench" || (Number(loan.weeks) || 0) < 3) return;
    if (p.benchedRun) p.benchedRun = 0;
    const f = fn("moraleOf");
    const now = Number(f ? f(p) : p.morale);
    if (Number.isFinite(now) && now < M.HAPPY) p.morale = M.HAPPY;
  }

  function endLoan(state, d, loan, reason) {
    d.loans = d.loans.filter((l) => l !== loan);
    const p = playerOf(state, loan.playerId);
    if (p && p.absence && p.absence.cat === "loan") p.absence = null;
    const end = p ? exact(p) : loan.startRating;
    content(p, loan);
    d.history.unshift({
      name: loan.name,
      hostName: loan.hostName,
      startDate: loan.startDate,
      endDate: state.currentDate,
      games: loan.games,
      wins: loan.wins,
      from: Math.round(loan.startRating * 100) / 100,
      to: Math.round(end * 100) / 100,
      reason,
    });
    if (d.history.length > 12) d.history.length = 12;
    if (reason === "gone") return;
    const why = reason === "recall" ? L("zurückgeholt", "recalled") : reason === "season" ? L("zum Saisonende zurück", "back for the new season") : L("zurück", "back");
    mail(
      state,
      L(`${loan.name} ist ${why.de}`, `${loan.name} is ${why.en}`),
      L(
        `Leihe bei ${loan.hostName}: ${loan.games} Spiele, ${loan.wins} Siege. Rating ${loan.startRating.toFixed(2)} → ${end.toFixed(2)}.`,
        `Loan at ${loan.hostName}: ${loan.games} games, ${loan.wins} wins. Rating ${loan.startRating.toFixed(2)} → ${end.toFixed(2)}.`
      )
    );
  }

  function recall(state, p) {
    const d = data(state);
    const loan = loanOf(d, p.playerId);
    if (!loan) return fail("Der Spieler ist nicht verliehen.", "The player is not on loan.");
    endLoan(state, d, loan, "recall");
    return { ok: true };
  }

  function hostWon(f, hostId) {
    const homeWon = fn("fixtureHomeWon");
    let home;
    if (homeWon) home = !!homeWon(f);
    else {
      const hw = f.homeWins || 0, aw = f.awayWins || 0;
      home = hw || aw ? hw > aw : (f.homeGoals || 0) > (f.awayGoals || 0);
    }
    return f.homeId === hostId ? home : !home;
  }

  /** results of the host club since the last look: each game is a development roll */
  function loanDay(state, d, rand) {
    const lm = staff() && staff().loanManager(state);
    const chance = lm ? lm.chance : 0.15;
    const gain = (lm ? lm.gain : 0.15) * growth(state);
    for (const loan of d.loans.slice()) {
      const p = playerOf(state, loan.playerId);
      if (!p || p.retired || p.teamId !== state.userTeamId) {
        endLoan(state, d, loan, "gone");
        continue;
      }
      // his host has closed or changed hands: he is back at once
      const host = (state.teams || []).find((t) => t && t.id === loan.hostId);
      if (!host || host.rlcClosed) {
        endLoan(state, d, loan, "done");
        continue;
      }
      const seen = new Set(loan.seen);
      for (const f of state.fixtures || []) {
        if (!f || !f.played || seen.has(f.id) || (f.homeId !== loan.hostId && f.awayId !== loan.hostId)) continue;
        if (!f.date || f.date < loan.startDate || f.date > state.currentDate) continue;
        seen.add(f.id);
        loan.seen.push(f.id);
        const won = hostWon(f, loan.hostId);
        loan.games++;
        if (won) loan.wins++;
        const c = M.loanGameChance(chance, loan.playtime, won);
        const part = loan.squad ? M.SQUAD_GAIN : 1;
        if (rand() < c) {
          const now = exact(p);
          const cap = Math.min(99, Math.max(now, Number(p.potential == null ? p.rating : p.potential)));
          const g = Math.max(0, Math.min(gain * part, cap - now));
          if (g > 0) {
            p.ratingExact = now + g;
            p.rating = Math.floor(p.ratingExact + 1e-9);
            loan.gained += g;
          }
        }
      }
      if (state.currentDate >= loan.endDate) endLoan(state, d, loan, "done");
    }
  }

  // ------------------------------------------------------------------ non-youth loans (shared capacity with youth loans)

  const nonYouthLoanOf = (d, playerId) => d.nonYouthLoans.find((l) => String(l.playerId) === String(playerId)) || null;
  const nonYouthLoanOfferOf = (d, playerId) => d.nonYouthLoanOffers.find((o) => String(o.playerId) === String(playerId)) || null;

  /** active loans across both youth and non-youth, against the loan manager's shared capacity */
  function sharedActiveLoanCount(d) {
    const youth = (d.loans || []).filter((l) => l && l.status !== "returned").length;
    const nonYouth = (d.nonYouthLoans || []).filter((l) => l && l.status !== "returned").length;
    return youth + nonYouth;
  }

  /** wage split: parent club share and host club share, 0..100 in 10-point steps */
  function wageSplit(parentPercent) {
    const p = Math.max(0, Math.min(100, Math.round(Number(parentPercent) / 10) * 10));
    return { parentPercent: p, hostPercent: 100 - p };
  }

  /** candidate host clubs for a non-youth loan: not the user's club, has room, import limit respected */
  function nonYouthHostClubs(state, player) {
    const me = teamOf(state);
    const clubs = (state.teams || []).filter((t) => t && !t.national && t.id !== state.userTeamId && Array.isArray(t.playerIds) && t.playerIds.length < rosterMax());
    const local = clubs.filter((t) => me && t.region === me.region);
    const list = (local.length >= 3 ? local : clubs).map((t) => ({
      id: t.id,
      name: t.name,
      ratings: t.playerIds.map((id) => playerOf(state, id)).filter((x) => x && !x.retired).map((x) => Number(x.rating) || 0),
    }));
    return list.length ? list : [];
  }

  /** generate up to 3 non-youth loan offers with wage splits and fixture-based durations */
  function generateNonYouthLoanOffers(state, d, playerId) {
    const p = playerOf(state, playerId);
    if (!p) return [];
    const rand = M.rng(`${d.nonYouthLoanSeed || d.seed}:nyloffers:${playerId}:${Math.floor(daysBetween(state.startDate || state.currentDate, state.currentDate) / 7)}`);
    const clubs = nonYouthHostClubs(state, p);
    if (!clubs.length) return [];
    const weeks = M.shuffle(rand, M.LOAN_WEEKS.slice());
    const out = [];
    for (let i = 0; i < Math.min(3, clubs.length); i++) {
      const c = clubs[i];
      const hostRatings = c.ratings.slice().sort((a, b) => b - a);
      const third = hostRatings[2] == null ? 0 : hostRatings[2];
      const rating = Number(p.rating) || 0;
      const playtime = rating >= third ? "starter" : rating >= third - 5 ? "rotation" : "bench";
      const parentPercent = 50 + Math.floor(rand() * 11) * 10; // 50..100 in 10-pt steps, bias toward parent paying more
      const split = wageSplit(parentPercent);
      out.push({
        hostId: c.id,
        hostName: c.name,
        weeks: weeks[i % weeks.length],
        playtime,
        wageSplit: split,
        fixtures: (Number(weeks[i % weeks.length]) || 4) * 7, // approx fixtures
      });
    }
    return out;
  }

  function canNonYouthLoan(state, d, playerId) {
    const lm = staff() && staff().loanManager(state);
    if (!lm) return fail("Stelle einen Leihmanager ein (Team → Staff).", "Hire a loan manager (Team → Staff).");
    if (sharedActiveLoanCount(d) >= lm.capacity) return fail(`Dein Leihmanager betreut schon ${lm.capacity} ${lm.capacity === 1 ? "Leihe" : "Leihen"}.`, `Your loan manager already handles ${lm.capacity} loan${lm.capacity === 1 ? "" : "s"}.`);
    const p = playerOf(state, playerId);
    const team = teamOf(state);
    if (!p || p.retired || !team || !team.playerIds.includes(p.id)) return fail("Der Spieler ist nicht mehr in deinem Kader.", "The player is no longer in your squad.");
    if (p.youthAcademy || p.isUser) return fail("Nur Spieler aus dem ersten Kader konnen verliehen werden.", "Only first-team squad players can be loaned.");
    if (nonYouthLoanOf(d, p.id)) return fail("Der Spieler ist schon verliehen.", "The player is already on loan.");
    if (nonYouthLoanOfferOf(d, p.id)) return fail("Es liegt schon ein Angebot fur diesen Spieler vor.", "There is already an offer pending for this player.");
    if (absentToday(state, p)) return fail("Der Spieler fallt gerade aus.", "The player is out at the moment.");
    const sc = fn("seasonComplete");
    if (sc && sc(state)) return fail("Die Saison ist vorbei. Leihen gibt es wieder in der neuen Saison.", "The season is over. Loans open again next season.");
    const available = team.playerIds.map((id) => playerOf(state, id)).filter((x) => x && !x.retired && x.id !== p.id && !absentToday(state, x)).length;
    if (available < M.MIN_AVAILABLE) return fail(`Ohne ihn hattenest du keine ${M.MIN_AVAILABLE} einsatzbereiten Spieler mehr.`, `Without him you would not have ${M.MIN_AVAILABLE} available players.`);
    return { ok: true, player: p, lm };
  }

  function startNonYouthLoan(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    const check = canNonYouthLoan(state, d, p.playerId);
    if (!check.ok) return check;
    const offer = generateNonYouthLoanOffers(state, d, p.playerId).find((o) => String(o.hostId) === String(p.hostId) && Number(o.weeks) === Number(p.weeks));
    if (!offer) return fail("Dieses Angebot gilt nicht mehr.", "This offer is no longer valid.");
    const player = check.player;
    const days = offer.weeks * 7;
    const end = addDays(state.currentDate, days);
    player.absence = {
      reason: say(L(`Leihe bei ${offer.hostName}`, `On loan at ${offer.hostName}`)),
      cat: "loan",
      since: state.currentDate,
      until: end,
      days,
    };
    const loan = {
      playerId: player.id,
      name: player.name,
      hostId: offer.hostId,
      hostName: offer.hostName,
      playtime: offer.playtime,
      wageSplit: offer.wageSplit,
      startDate: state.currentDate,
      endDate: end,
      startRating: exact(player),
      games: 0,
      wins: 0,
      gained: 0,
      seen: [],
      nonYouth: true,
    };
    d.nonYouthLoans.push(loan);
    // remove any pending offer for this player
    d.nonYouthLoanOffers = (d.nonYouthLoanOffers || []).filter((o) => String(o.playerId) !== String(player.id));
    return { ok: true, loan: { ...loan, seen: undefined } };
  }

  function recallNonYouthLoan(state, p) {
    const d = data(state);
    const loan = nonYouthLoanOf(d, p.playerId);
    if (!loan) return fail("Der Spieler ist nicht verliehen.", "The player is not on loan.");
    endNonYouthLoan(state, d, loan, "recall");
    return { ok: true };
  }

  function endNonYouthLoan(state, d, loan, reason) {
    d.nonYouthLoans = d.nonYouthLoans.filter((l) => l !== loan);
    const p = playerOf(state, loan.playerId);
    if (p && p.absence && p.absence.cat === "loan") p.absence = null;
    const end = p ? exact(p) : loan.startRating;
    content(p, loan);
    d.history.unshift({
      name: loan.name,
      hostName: loan.hostName,
      startDate: loan.startDate,
      endDate: state.currentDate,
      games: loan.games,
      wins: loan.wins,
      from: Math.round(loan.startRating * 100) / 100,
      to: Math.round(end * 100) / 100,
      reason: reason === "recall" ? "recall" : reason === "season" ? "season" : "done",
    });
    if (d.history.length > 12) d.history.length = 12;
    if (reason === "gone") return;
    const why = reason === "recall" ? L("zurückgeholt", "recalled") : reason === "season" ? L("zum Saisonende zurück", "back for the new season") : L("zurück", "back");
    mail(
      state,
      L(`${loan.name} ist ${why.de}`, `${loan.name} is ${why.en}`),
      L(
        `Leihe bei ${loan.hostName}: ${loan.games} Spiele, ${loan.wins} Siege. Rating ${loan.startRating.toFixed(2)} → ${end.toFixed(2)}.`,
        `Loan at ${loan.hostName}: ${loan.games} games, ${loan.wins} wins. Rating ${loan.startRating.toFixed(2)} → ${end.toFixed(2)}.`
      )
    );
  }

  /** process non-youth loan development: host-club fixtures count as development rolls */
  function nonYouthLoanDay(state, d, rand) {
    const lm = staff() && staff().loanManager(state);
    if (!lm) return;
    const chance = lm.chance;
    const gain = lm.gain * growth(state);
    for (const loan of (d.nonYouthLoans || []).slice()) {
      const p = playerOf(state, loan.playerId);
      if (!p || p.retired || p.teamId !== state.userTeamId) {
        endNonYouthLoan(state, d, loan, "gone");
        continue;
      }
      const host = (state.teams || []).find((t) => t && t.id === loan.hostId);
      if (!host || host.rlcClosed) {
        endNonYouthLoan(state, d, loan, "done");
        continue;
      }
      const seen = new Set(loan.seen || []);
      for (const f of state.fixtures || []) {
        if (!f || !f.played || seen.has(f.id) || (f.homeId !== loan.hostId && f.awayId !== loan.hostId)) continue;
        if (!f.date || f.date < loan.startDate || f.date > state.currentDate) continue;
        seen.add(f.id);
        (loan.seen || (loan.seen = [])).push(f.id);
        const won = hostWon(f, loan.hostId);
        loan.games++;
        if (won) loan.wins++;
        const pt = M.PLAYTIME[loan.playtime] || M.PLAYTIME.rotation;
        const c = chance * pt.mult * (won ? 1 : M.LOAN_LOSS);
        if (rand() < c) {
          const now = exact(p);
          const cap = Math.min(99, Math.max(now, Number(p.potential == null ? p.rating : p.potential)));
          const g = Math.max(0, Math.min(gain, cap - now));
          if (g > 0) {
            p.ratingExact = now + g;
            p.rating = Math.floor(p.ratingExact + 1e-9);
            loan.gained = (Number(loan.gained) || 0) + g;
          }
        }
      }
      if (state.currentDate >= loan.endDate) endNonYouthLoan(state, d, loan, "done");
    }
  }

  // ------------------------------------------------------------------ the day and the week

  function tick(state, rand) {
    if (!isManager(state) || !state.currentDate || !ctx.store.has(state)) return;
    const d = data(state);
    if (!d.level && !d.loans.length && !d.searches.length && !d.nonYouthLoans.length && !d.nonYouthLoanOffers.length) return;
    const random = typeof rand === "function" ? rand : Math.random;
    for (const entry of d.searches.slice()) {
      if (entry.endDate > state.currentDate) continue;
      d.searches = d.searches.filter((x) => x !== entry);
      finishSearch(state, d, entry);
    }
    kidsTick(state, d);
    loanDay(state, d, random);
    nonYouthLoanDay(state, d, random);
    if (!d.lastWeek) d.lastWeek = state.currentDate;
    for (let n = 0; n < 60 && daysBetween(d.lastWeek, state.currentDate) >= 7; n++) {
      d.lastWeek = addDays(d.lastWeek, 7);
      week(state, d, random);
    }
  }

  function week(state, d, random) {
    const mult = growth(state);
    // on loan: training and playing with the host every week (the host's games roll on top, see loanDay)
    for (const loan of d.loans) {
      const p = playerOf(state, loan.playerId);
      if (!p || p.retired) continue;
      const now = exact(p);
      const cap = Math.min(99, Math.max(now, Number(p.potential == null ? p.rating : p.potential)));
      const box = { rating: now, potential: cap };
      const g = M.loanWeek(box, loan.playtime, mult * (loan.squad ? M.SQUAD_GAIN : 1), random);
      if (g > 0) {
        p.ratingExact = box.rating;
        p.rating = Math.floor(p.ratingExact + 1e-9);
        loan.gained = (Number(loan.gained) || 0) + g;
      }
      loan.weeks = (Number(loan.weeks) || 0) + 1;
    }
    if (!d.level || d.idle) return; // (taken over from the add-on and not touched yet: no training, no bill)
    const coach = staff() && staff().youthCoach(state);
    for (const pr of enrolled(d)) {
      const baseChance = M.academyChance(d.level, coach ? coach.academy : 0);
      const effChance = Math.min(0.95, baseChance + specChanceBonus(d));
      let g = 0;
      if (pr.potential - pr.rating > 0 && random() < effChance) {
        const lv = M.LEVELS[M.clamp(d.level, 1, M.MAX_LEVEL) - 1];
        const gain = lv.gain * mult + specGainBonus(d);
        const room = pr.potential - pr.rating;
        const g0 = M.step(pr, gain);
        g = g0;
      }
      // Second Chance: retry a failed growth roll
      if (g === 0 && pr.potential - pr.rating > 0) {
        const retry = specRetryChance(d);
        if (retry > 0 && random() < retry) {
          const effChance2 = Math.min(0.95, baseChance + specChanceBonus(d));
          if (random() < effChance2) {
            const lv = M.LEVELS[M.clamp(d.level, 1, M.MAX_LEVEL) - 1];
            const gain = lv.gain * mult + specGainBonus(d);
            const room = pr.potential - pr.rating;
            g = M.step(pr, gain);
          }
        }
      }
      pr.lastGain = Math.round(g * 1000) / 1000;
      pr.gained = Math.round(((Number(pr.gained) || 0) + g) * 1000) / 1000;
      pr.week = (Number(pr.week) || 0) + 1;
    }
    payUpkeep(state, d);
    processMonthlyRent(state, d);
  }

  /** the weekly bill: facility, extra places and every prospect in the academy */
  function payUpkeep(state, d) {
    const team = teamOf(state);
    const u = upkeep(state, d);
    if (!team || !u.total) return;
    team.budget = Math.round((Number(team.budget) || 0) - u.total);
    ledger(state, -u.total, say(L(`Nachwuchs-Akademie: Unterhalt (${enrolled(d).length} Talente)`, `Youth academy: upkeep (${enrolled(d).length} prospects)`)));
    d.lastUpkeep = { date: state.currentDate, amount: u.total };
  }

  /** process monthly rent: 1.5% of total purchase+upgrade cost, 3-missed-payment suspension */
  function processMonthlyRent(state, d) {
    const team = teamOf(state);
    if (!team || !d.level) return;
    const currentMonth = String(state.currentDate || "").slice(0, 7);
    if (!currentMonth || !/^\d{4}-\d{2}$/.test(currentMonth)) return;
    if (!d.rentMonth) {
      d.rentMonth = currentMonth;
      return;
    }
    let dueMonth = addMonths(d.rentMonth, 1);
    let guard = 0;
    while (dueMonth <= currentMonth && guard++ < M.MAX_RENT_MONTHS) {
      const rent = Math.round((Number(d.paid || 0) * M.RENT_RATE) * (1 - discount(state)));
      const arrears = Math.round(Number(d.rentArrears) || 0);
      const totalDue = rent + arrears;
      const budget = Number(team.budget) || 0;
      if (totalDue > 0 && budget >= totalDue) {
        const wasSuspended = d.level > 0 && arrears > 0 && (Number(d.rentMissedMonths) || 0) >= M.RENT_SUSPEND_AFTER_MISSED_MONTHS;
        team.budget = Math.round(budget - totalDue);
        const f = fn("pushLedger");
        const note = "Youth Academy rent and upkeep";
        if (f) f(state, "facility", -totalDue, note);
        else {
          if (!Array.isArray(state.ledger)) state.ledger = [];
          state.ledger.push({ date: state.currentDate, kind: "facility", amount: -totalDue, note });
        }
        d.rentArrears = 0;
        d.rentMissedMonths = 0;
        if (wasSuspended) {
          mail(state, L("Die Nachwuchs-Akademie ist wieder da", "Your youth academy is back"), L("Die ausstehende Miete der Nachwuchs-Akademie wurde bezahlt. Die Entwicklung, Suchen und Upgrades haben wieder aufgenommen.", "The outstanding Youth Academy rent has been paid. Prospect development, searches and upgrades have resumed."));
        }
      } else if (rent > 0) {
        d.rentArrears = arrears + rent;
        d.rentMissedMonths = (Number(d.rentMissedMonths) || 0) + 1;
        if (d.rentMissedMonths <= M.RENT_SUSPEND_AFTER_MISSED_MONTHS) {
          const owed = Math.round(d.rentArrears).toLocaleString("en-US");
          mail(state,
            L("Nachwuchs-Akademie: Miete nicht bezahlt ({n} von {m})", "Youth Academy rent unpaid ({n} of {m})", { n: d.rentMissedMonths, m: M.RENT_SUSPEND_AFTER_MISSED_MONTHS }),
            L("Der Club konnte die diesmonatige Miete der Nachwuchs-Akademie nicht decken (offen: {owed}). Nach {m} aufeinanderfolgenden ausbleibenden Zahlungen werden Entwicklung, Suchen und Upgrades ausgesetzt, bis die Miete bezahlt ist.", "The club could not cover this month's Youth Academy rent (outstanding: {owed}). After {m} consecutive missed payments, Academy development, searches and upgrades are suspended until the rent is paid.", { owed, m: M.RENT_SUSPEND_AFTER_MISSED_MONTHS }));
        }
      }
      d.rentMonth = dueMonth;
      dueMonth = addMonths(dueMonth, 1);
    }
  }

  /** add months to a YYYY-MM string */
  function addMonths(ym, n) {
    const [y, m] = ym.split("-").map(Number);
    const date = new Date(y, m - 1 + n, 1);
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  }

  // ------------------------------------------------------------------ academy specialisations

  function specOf(d) {
    return d.spec && ACADEMY_SPECS[d.spec] ? d.spec : null;
  }
  function specRank(d) {
    return Math.max(0, Math.min(2, Number(d.specRank) || 0));
  }
  function specPrice(d, rank) {
    const spec = specOf(d);
    if (!spec) return null;
    const prices = ACADEMY_SPECS[spec].prices;
    return rank >= 0 && rank < prices.length ? prices[rank] : null;
  }
  function specUnlocked(d) {
    return d.level >= SPEC_UNLOCK_LEVEL;
  }
  function specUpgradeUnlocked(d) {
    return d.level >= SPEC_UPGRADE_LEVEL;
  }
  function specCanSwitch(state, d) {
    if (!specOf(d)) return { ok: false, error: say(L("Wahlen Sie zuerst eine Spezialisierung.", "Choose a specialisation first.")) };
    const now = String(state.currentDate || "").slice(0, 7);
    if (d.specSeason && d.specSeason === now) return { ok: false, error: say(L("Die Spezialisierung kann erst zur nachsten Saison gewechselt werden.", "The specialisation can be changed again when the next season starts.")) };
    return { ok: true };
  }
  function specChanceBonus(d) {
    const s = specOf(d);
    if (!s) return 0;
    const r = specRank(d);
    const bonus = ACADEMY_SPECS[s].chancePercentPoints;
    return bonus && bonus[r] ? bonus[r] / 100 : 0;
  }
  function specGainBonus(d) {
    const s = specOf(d);
    if (!s) return 0;
    const r = specRank(d);
    const amount = ACADEMY_SPECS[s].amountHundredths;
    return amount && amount[r] ? amount[r] / 100 : 0;
  }
  function specRetryChance(d) {
    const s = specOf(d);
    if (!s) return 0;
    const r = specRank(d);
    const chance = ACADEMY_SPECS[s].retryChance;
    return chance && chance[r] ? chance[r] : 0;
  }
  function specGlobalReach(d) {
    const s = specOf(d);
    if (!s) return false;
    const r = specRank(d);
    const gr = ACADEMY_SPECS[s].globalReach;
    return gr && gr[r] === true;
  }
  function specOpenTrialsProspects(d) {
    const s = specOf(d);
    if (!s || s !== "open_trials") return [0, 0];
    const r = specRank(d);
    const p = ACADEMY_SPECS[s].prospects;
    return p && p[r] ? p[r] : [0, 0];
  }

  function chooseSpecialisation(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    if (!d.level) return fail("Baue zuerst die Akademie.", "Build the academy first.");
    if (!specUnlocked(d)) return fail(`Spezialisierungen schalten sich ab Akademie-Stufe ${SPEC_UNLOCK_LEVEL} frei.`, `Specialisations unlock at Academy Level ${SPEC_UNLOCK_LEVEL}.`);
    if (specOf(d)) return fail("Die Akademie hat bereits eine Spezialisierung.", "The Academy already has a specialisation.");
    const id = String(p && p.id);
    if (!ACADEMY_SPECS[id]) return fail("Unbekannte Akademie-Spezialisierung.", "Unknown Academy specialisation.");
    const price = specPrice(d, 0);
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.spec = id;
    d.specRank = 1;
    d.specSeason = String(state.currentDate || "").slice(0, 7);
    ledger(state, -price, say(L(`Nachwuchs-Akademie: Spezialisierung ${ACADEMY_SPECS[id].name.de} (Rang I)`, `Youth academy: specialisation ${ACADEMY_SPECS[id].name.en} (Rank I)`)));
    mail(state, L(`Spezialisierung gewahlt: ${ACADEMY_SPECS[id].name.de}`, `Specialisation chosen: ${ACADEMY_SPECS[id].name.en}`), say(L(`Deine Akademie hat nun die Spezialisierung ${ACADEMY_SPECS[id].name.de} (Rang I).`, `Your academy now has the ${ACADEMY_SPECS[id].name.en} specialisation (Rank I).`)));
    return { ok: true, spec: id, rank: 1, price };
  }

  function upgradeSpecialisation(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    const id = specOf(d);
    if (!id) return fail("Wahlen Sie zuerst eine Spezialisierung.", "Choose a specialisation first.");
    if (specRank(d) >= 2) return fail("Die Spezialisierung ist schon auf Rang II.", "The specialisation is already at Rank II.");
    if (!specUpgradeUnlocked(d)) return fail(`Rang II schaltet sich ab Akademie-Stufe ${SPEC_UPGRADE_LEVEL} frei.`, `Rank II unlocks at Level ${SPEC_UPGRADE_LEVEL}.`);
    const price = specPrice(d, 1);
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.specRank = 2;
    ledger(state, -price, say(L(`Nachwuchs-Akademie: ${ACADEMY_SPECS[id].name.de} Rang II`, `Youth academy: ${ACADEMY_SPECS[id].name.en} Rank II`)));
    mail(state, L(`Spezialisierung verbessert: ${ACADEMY_SPECS[id].name.de}`, `Specialisation upgraded: ${ACADEMY_SPECS[id].name.en}`), say(L(`Deine ${ACADEMY_SPECS[id].name.de} ist jetzt auf Rang II.`, `Your ${ACADEMY_SPECS[id].name.en} is now at Rank II.`)));
    return { ok: true, spec: id, rank: 2, price };
  }

  function switchSpecialisation(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    const check = specCanSwitch(state, d);
    if (!check.ok) return check;
    const current = specOf(d);
    const id = String(p && p.id);
    if (!ACADEMY_SPECS[id]) return fail("Unbekannte Akademie-Spezialisierung.", "Unknown Academy specialisation.");
    if (id === current) return fail("Die Akademie hat schon diese Spezialisierung.", "The Academy already has this specialisation.");
    const price = SPEC_SWITCH_COST;
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    if (current === "residence") {
      const enrolledCount = enrolled(d).length;
      const basePlaces = d.level ? M.LEVELS[d.level - 1].places : 0;
      if (enrolledCount > basePlaces + d.extraPlaces) return fail(`Liberen Sie ${enrolledCount - (basePlaces + d.extraPlaces)} Akademie-Platze, bevor Sie weg von Residence wechseln.`, `Free up ${enrolledCount - (basePlaces + d.extraPlaces)} Academy places before switching away from Residence.`);
    }
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.spec = id;
    d.specRank = 1;
    d.specSeason = String(state.currentDate || "").slice(0, 7);
    ledger(state, -price, say(L(`Nachwuchs-Akademie: Spezialisierung gewechselt auf ${ACADEMY_SPECS[id].name.de}`, `Youth academy: specialisation switched to ${ACADEMY_SPECS[id].name.en}`)));
    mail(state, L(`Spezialisierung gewechselt: ${ACADEMY_SPECS[id].name.de}`, `Specialisation switched: ${ACADEMY_SPECS[id].name.en}`), say(L(`Deine Akademie hat jetzt die Spezialisierung ${ACADEMY_SPECS[id].name.de} (Rang I). Rang II muss neu gekauft werden.`, `Your academy now has the ${ACADEMY_SPECS[id].name.en} specialisation (Rank I). Rank II must be bought again.`)));
    return { ok: true, spec: id, rank: 1, price };
  }

  // ------------------------------------------------------------------ new season: loans end before the game's rollover; afterwards prospects are a year older */
  function newSeason(state) {
    const d = data(state);
    d.seasonStart = state.currentDate || null;
    d.seasonOf = state.season == null ? null : state.season;
    // recall all active non-youth loans at season end (7 days before season)
    for (const loan of (d.nonYouthLoans || []).slice()) endNonYouthLoan(state, d, loan, "season");
    d.prospects = d.prospects.filter((p) => p.status === "academy");
    kidsYear(state, d);
    const leaving = [];
    for (const p of d.prospects) {
      if (p.status !== "academy") continue; // came of age just now
      p.age = (Number(p.age) || 15) + 1;
      if (p.age >= M.LEAVE_AGE) leaving.push(p);
    }
    if (leaving.length) {
      d.prospects = d.prospects.filter((p) => !leaving.includes(p));
      const names = leaving.map((p) => p.name).join(", ");
      mail(
        state,
        L("Nachwuchs-Akademie: Abgänge", "Youth academy: departures"),
        L(`Ohne Profivertrag verlassen die Akademie mit ${M.LEAVE_AGE}: ${names}.`, `Without a pro contract these prospects leave at ${M.LEAVE_AGE}: ${names}.`)
      );
    }
  }

  // ------------------------------------------------------------------ hooks

  function hook(kind, id, handler) {
    try {
      if (!ctx.hooks.has(id)) {
        log.warn(`game function not found, part skipped: ${id}`);
        return false;
      }
      ctx.hooks[kind](id, handler);
      return true;
    } catch (e) {
      log.warn(`could not hook ${id}:`, e);
      return false;
    }
  }
  const daily = hook("after", "league:processDailyEvents", (_r, args) => tick(args[0], args[1]));
  ctx.events.on("game:day-advanced", ({ state }) => {
    if (!daily) tick(state);
  });
  // the host's share of a wage: the club's wage bill is that much smaller while he is away. (Not money in the bank: the game
  // never takes the weekly wages from the budget, it only holds them against the wage budget.)
  hook("after", "league:wageBill", (bill, args) => {
    const state = args[0];
    if (!bill || typeof bill !== "object" || !isManager(state) || !ctx.store.has(state)) return;
    const paid = hostShares(state);
    if (!(paid > 0)) return;
    const out = { ...bill };
    if (Number.isFinite(out.players)) out.players = Math.max(0, out.players - paid);
    if (Number.isFinite(out.total)) out.total = Math.max(0, out.total - paid);
    return out;
  });
  hook("around", "engine:startNextSeason", (next, state, ...rest) => {
    if (isManager(state) && ctx.store.has(state)) {
      const d = data(state);
      for (const loan of d.loans.slice()) endLoan(state, d, loan, "season");
    }
    const result = next(state, ...rest);
    if (isManager(state) && ctx.store.has(state) && !state.sacked) newSeason(state);
    return result;
  });
  // non-youth loans block transfers while active
  hook("around", "league:completeTransfer", (next, state, playerId, ...rest) => {
    if (!isManager(state)) return next(state, playerId, ...rest);
    const d = data(state);
    const loan = nonYouthLoanOf(d, playerId);
    if (loan) return { ok: false, error: say(L("{name} ist verliehen und kann nicht transferiert werden.", "{name} is on loan and cannot be transferred."), { name: loan.name }) };
    return next(state, playerId, ...rest);
  });

  // ------------------------------------------------------------------ the game window

  function view() {
    const state = ctx.game.state();
    if (!isManager(state)) return { manager: false };
    const d = data(state);
    // the month of the board before the first day passes (seeded: asking again brings nobody else)
    kidsTick(state, d);
    const s = staff();
    const team = teamOf(state);
    const lv = d.level ? M.LEVELS[d.level - 1] : null;
    const coach = s ? s.youthCoach(state) : null;
    const lm = s ? s.loanManager(state) : null;
    const fee = searchFee(state, 2, true);
    const searching = new Map(d.searches.map((x) => [String(x.scoutId), x]));
    const scouts = s
      ? s.scouts(state).map((sc) => ({ ...sc, search: searching.get(String(sc.id)) || null }))
      : [];
    /** what the page says about a loan of this player: on it, possible, or why not */
    const loanView = (p, part) => {
      const loan = loanOf(d, p.id);
      const check = loan ? null : canLoan(state, d, p.id);
      return {
        loan: loan ? { ...loan, seen: undefined } : null,
        canLoan: check ? check.ok : false,
        loanBlock: check && !check.ok ? check.error : null,
        offers: check && check.ok
          ? offers(state, p.id).map((o) => {
              const exp = loanExpectation(state, o.hostId, o.weeks, o.playtime, part);
              return { ...o, playtimeName: (M.PLAYTIME[o.playtime] || M.PLAYTIME.rotation).name, games: exp.games, expected: exp.gain };
            })
          : [],
      };
    };
    const moraleOf = fn("moraleOf");
    const squadLoans = !lm && !d.loans.length ? [] : (team ? team.playerIds : [])
      .map((id) => playerOf(state, id))
      .filter((p) => p && !p.retired && !p.isUser && !isGraduate(d, p.id))
      .sort((a, b) => (Number(b.benchedRun) || 0) - (Number(a.benchedRun) || 0) || exact(a) - exact(b))
      .map((p) => ({ playerId: p.id, name: p.name, here: true, age: p.age, rating: exact(p), wage: p.wage, contract: p.contractSeasons, morale: moraleOf ? moraleOf(p) : p.morale, bench: Number(p.benchedRun) || 0, ...loanView(p, M.SQUAD_GAIN) }));
    const graduates = d.graduates.map((g) => {
      const p = playerOf(state, g.playerId);
      const here = !!(p && !p.retired && team && team.playerIds.includes(p.id));
      return {
        playerId: g.playerId,
        name: p ? p.name : g.name,
        signedOn: g.signedOn,
        fromRating: g.fromRating,
        here,
        age: p ? p.age : null,
        rating: p ? exact(p) : null,
        potential: p ? p.potential : null,
        wage: p ? p.wage : null,
        contract: p ? p.contractSeasons : null,
        absent: p ? absentToday(state, p) : false,
        ...(here ? loanView(p, 1) : { loan: null, canLoan: false, loanBlock: null, offers: [] }),
      };
    });
    const mult = growth(state);
    const coachBonus = coach ? coach.academy : 0;
    const enrolledNow = enrolled(d).length;
    const u = upkeep(state, d, enrolledNow);
    const dates = intakes(state, d);
    const plan = M.searchPlan(dates, state.currentDate);
    /** expected weekly gain of a prospect, from the scout's estimate (the true potential stays hidden) */
    const expWeek = (p) => {
      const lv = d.level || 1;
      const rating = p.status === "academy" ? Number(p.rating) : (Number(p.ratingLo) + Number(p.ratingHi)) / 2;
      return M.expectedAcademyWeek(lv, coachBonus, mult, (Number(p.estLo) + Number(p.estHi)) / 2 - rating);
    };
    return {
      manager: true,
      date: state.currentDate,
      budget: team ? Number(team.budget) || 0 : 0,
      wageRoom: wageRoom(state),
      squad: team ? team.playerIds.length : 0,
      rosterMax: rosterMax(),
      level: d.level,
      maxLevel: M.MAX_LEVEL,
      builtOn: d.builtOn,
      places: places(d),
      basePlaces: lv ? lv.places : 0,
      extraPlaces: d.extraPlaces,
      placePrice: d.level ? placeCost(state, d) : null,
      /** the first extra place, for the build card */
      placeFrom: money(state, M.placePrice(0) * (1 - discount(state)), 1000),
      prospectUpkeep: money(state, M.PROSPECT_UPKEEP, 10),
      levels: M.LEVELS.map((x, i) => ({
        level: i + 1,
        places: x.places,
        chance: x.chance,
        gain: x.gain,
        upkeep: money(state, x.upkeep, 10),
        cap: M.potentialCap(i + 1, coachTier(state), 3, ctx.settings.get("talent", state)),
      })),
      chance: lv ? M.academyChance(d.level, coachBonus) : null,
      gain: lv ? lv.gain * mult : null,
      /** expected weekly gain of a prospect with room to grow, at this level and the next */
      expectedWeek: lv ? M.expectedAcademyWeek(d.level, coachBonus, mult) : M.expectedAcademyWeek(1, coachBonus, mult),
      expectedNext: d.level < M.MAX_LEVEL ? M.expectedAcademyWeek(d.level + 1, coachBonus, mult) : null,
      /** the best potential a search can find now (with the best scout) */
      potentialCap: M.potentialCap(d.level || 1, coachTier(state), 3, ctx.settings.get("talent", state)),
      upkeep: u,
      upkeepNext: d.level < M.MAX_LEVEL ? money(state, M.LEVELS[d.level].upkeep, 10) : null,
      coach,
      nextPrice: nextPrice(state, d),
      discount: discount(state),
      searchFee: fee,
      searchDays: M.SEARCH_DAYS,
      minSearchDays: M.MIN_SEARCH_DAYS,
      durations: M.SCOUT_DURATIONS.map((months) => ({
        months,
        sameRegion: money(state, M.SCOUT_SEARCH_COSTS[months].same, 100),
        differentRegion: money(state, M.SCOUT_SEARCH_COSTS[months].different, 100),
      })),
      intakes: dates.map((x) => ({ date: x, past: x <= state.currentDate })),
      intakeCount: intakeSetting(state),
      plan,
      focus: Object.entries(M.FOCUS).map(([key, f]) => ({ key, name: f.name })),
      scouts,
      searches: d.searches,
      // the true potential stays hidden; a report also hides the exact rating
      prospects: d.prospects.map((p) => {
        const out = { ...p, potential: undefined, wage: p.status === "academy" ? wageOf(state, p) : null, expectedWeek: Math.round(expWeek(p) * 1000) / 1000 };
        if (p.status !== "academy") out.rating = undefined;
        return out;
      }),
      graduates,
      /** the rest of the squad, whoever sits on the bench the longest first (only with a loan manager) */
      squadLoans,
      loans: d.loans.map((l) => ({ ...l, seen: undefined, playtimeName: (M.PLAYTIME[l.playtime] || M.PLAYTIME.rotation).name })),
      loanManager: lm,
      spec: specOf(d),
      specRank: specRank(d),
      specUnlocked: specUnlocked(d),
      specUpgradeUnlocked: specUpgradeUnlocked(d),
      specSwitchCost: SPEC_SWITCH_COST,
      specChanceBonus: specChanceBonus(d),
      specGainBonus: specGainBonus(d),
      specRetryChance: specRetryChance(d),
      specGlobalReach: specGlobalReach(d),
      history: d.history,
      leaveAge: M.LEAVE_AGE,
      /** children of 7 to 12 (and pinned ones up to 14): the followed ones first, then by MMR */
      kids: ctx.settings.get("prodigies", state) === false ? null : d.kids.map((k) => ({ ...P.shown(k), est: k.pinned ? P.estimateWidth(k) : null })).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.best - a.best),
      kidsRules: { pins: P.PINS, pinned: d.kids.filter((k) => k.pinned).length, ofAge: P.AGE.ofAge, from: P.AGE.from, to: P.AGE.prodigy, chances: P.chances(ctx.settings.get("talent", state)) },
    };
  }

  const guard = (fnc) => (p) => {
    const state = ctx.game.state();
    if (!state) return fail("Keine Karriere geladen.", "No career loaded.");
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    try {
      return fnc(state, p || {});
    } catch (e) {
      log.error("action failed:", e);
      return { ok: false, error: String((e && e.message) || e) };
    }
  };
  /** whoever works with an academy taken over from the add-on runs it from then on */
  const runs = (fnc) => (state, p) => {
    const r = fnc(state, p);
    if (r && r.ok && data(state).idle) {
      delete data(state).idle;
      data(state).lastWeek = state.currentDate;
    }
    return r;
  };
  ctx.actions.register("view", () => view());
  ctx.actions.register("build", guard(runs(build)), { saves: true });
  ctx.actions.register("addPlace", guard(runs(addPlace)), { saves: true });
  ctx.actions.register("search", guard(runs(search)), { saves: true });
  ctx.actions.register("cancelSearch", guard(cancelSearch), { saves: true });
  ctx.actions.register("enroll", guard(runs(enroll)), { saves: true });
  ctx.actions.register("release", guard(release), { saves: true });
  ctx.actions.register("sign", guard(runs(sign)), { saves: true });
  ctx.actions.register("loan", guard(startLoan), { saves: true });
  ctx.actions.register("recall", guard(recall), { saves: true });
  ctx.actions.register("pin", guard(pin), { saves: true });
  ctx.actions.register("chooseSpecialisation", guard(chooseSpecialisation), { saves: true });
  ctx.actions.register("upgradeSpecialisation", guard(upgradeSpecialisation), { saves: true });
  ctx.actions.register("switchSpecialisation", guard(switchSpecialisation), { saves: true });
  ctx.actions.register("nonYouthLoanOffers", guard((state, p) => {
    const d = data(state);
    const offers = generateNonYouthLoanOffers(state, d, p.playerId);
    return { ok: true, offers };
  }), { saves: true });
  ctx.actions.register("startNonYouthLoan", guard(startNonYouthLoan), { saves: true });
  ctx.actions.register("recallNonYouthLoan", guard(recallNonYouthLoan), { saves: true });

  return { build, addPlace, search, cancelSearch, enroll, release, sign, startLoan, recall, offers, tick, newSeason, view, data, intakes, pin, chooseSpecialisation, upgradeSpecialisation, switchSpecialisation, specOf, specRank, specChanceBonus, specGainBonus, specRetryChance, specGlobalReach, specOpenTrialsProspects, ACADEMY_SPECS, SPEC_UNLOCK_LEVEL, SPEC_UPGRADE_LEVEL, canNonYouthLoan, startNonYouthLoan, recallNonYouthLoan, generateNonYouthLoanOffers, sharedActiveLoanCount, wageSplit };
};

const SYL = ["ze", "ka", "ri", "vo", "lu", "mi", "ty", "ro", "ne", "sa", "ki", "do", "va", "ly", "jo", "fe"];
const END = ["x", "n", "z", "r", "s", "k", "", "", "o"];
function ownHandle(rand) {
  const n = 1 + Math.floor(rand() * 2);
  let s = "";
  for (let i = 0; i < n; i++) s += SYL[Math.floor(rand() * SYL.length)];
  s += END[Math.floor(rand() * END.length)];
  return s.charAt(0).toUpperCase() + s.slice(1);
}
