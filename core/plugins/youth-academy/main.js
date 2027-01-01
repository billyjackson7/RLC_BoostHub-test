"use strict";

const M = require("./model");
const P = require("./prodigies");
const X = require("./extras");
const WORLD = require("./countries");
const GRADUATE = require("./graduate");

/**
 * Youth academy (manager careers).
 *
 * - The club builds the academy itself (its own price, levels 1-10; the staff's engineer makes it cheaper).
 *   Extra places are bought one by one; facility, places and prospects cost upkeep every week (model.js).
 * - New prospects come on the season's intake days (2-4, setting): scouts of the staff plugin search in the four weeks
 *   before an intake day; the found prospects come as a report on that day. For something better a scout can be sent away
 *   for 2, 4 or 6 months, to any country, whenever he is free (extras.js).
 * - From level 5 the academy has a specialisation (extras.js). A bill the club cannot pay is owed; after twelve weeks in a
 *   row the academy stands still until it is paid (by the manager, by the next weekly bill or by the financial director).
 * - Prospects in the academy are not game players yet: they live in this plugin's career data and grow weekly
 *   (level, youth coach, setting). Signing one makes a real game player with the game's own makePlayer; the career's
 *   memory, the news and one post of the club on Y say so, with the youth coach's name (graduate.js).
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
    version: 2,
    defaults: () => ({ level: 0, extraPlaces: 0, builtOn: null, seed: null, nextId: 1, searches: [], prospects: [], graduates: [], loans: [], history: [], lastWeek: null, seasonStart: null, seasonOf: null, kids: [], kidsMonth: null }),
    // v2: levels 1-8 and bought places (the old places stay as free extra places)
    migrations: { 2: (d) => M.migrateV1(d) },
  });
  const staff = () => ctx.services.get("staff");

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
  /** `who`: the staff member it comes from, so it stands among the staff's reports */
  function mail(state, title, body, who) {
    if (!ctx.settings.get("mails", state)) return;
    const s = who ? staff() : null;
    const text = s && typeof s.signed === "function" ? s.signed(state, who, say(body)) : say(body);
    const msg = { type: "news", title: say(title), body: text, ...(who ? { rlcStaff: who } : {}) };
    const f = fn("pushInbox");
    if (!Array.isArray(state.inbox)) state.inbox = [];
    const before = state.inbox.length;
    if (f) f(state, msg);
    else state.inbox.push({ id: state.nextId++, date: state.currentDate, unread: true, resolved: false, ...msg });
    const last = state.inbox[state.inbox.length - 1];
    if (who && last && state.inbox.length > before && !last.rlcStaff) last.rlcStaff = who;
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
    for (const k of ["searches", "prospects", "graduates", "loans", "history", "kids"]) if (!Array.isArray(d[k])) d[k] = [];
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
  const searchFee = (state, only) => (X.isHub(data(state)) ? 0 : money(state, M.SEARCH_FEE * M.feeFactor(only || {}, (teamOf(state) || {}).region) * (1 - discount(state)), 100));
  /** a scout away for months: by how long and how far (a scouting hub: free) */
  const longFee = (state, months, abroad) => (X.isHub(data(state)) ? 0 : tripFee(state, months, abroad));
  const tripFee = (state, months, abroad) => money(state, X.LONG[months][abroad ? "abroad" : "home"] * (1 - discount(state)), 100);
  const specPrice = (state, real) => money(state, real * (1 - discount(state)), 1000);
  const seasonOf = (state) => Number(state.season) || 1;
  const standsStill = () => fail("Die Akademie steht still, bis die offene Rechnung bezahlt ist.", "The academy stands still until the open bill is paid.");
  /** something that costs money, taken from the club's budget @returns the error, or null when it is paid */
  function charge(state, price, what) {
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    ledger(state, price ? -price : 0, say(what));
    return null;
  }

  // ------------------------------------------------------------------ who a search looks for (issue 193)

  /** every country of a region the game has players from, once */
  function nationsOf(state, region) {
    const pool = fn("nationPool");
    try {
      const list = pool ? pool(state, region) : null;
      return Array.isArray(list) ? [...new Set(list.filter(Boolean))].sort() : [];
    } catch (e) {
      return [];
    }
  }
  /** the game's playstyle of somebody with this name (its player-bots module works it out from the name) */
  let bots;
  function styleOf(name) {
    if (bots === undefined) {
      const req = ctx.game.get("main", "require");
      try {
        bots = typeof req === "function" ? req("./setup/player-bots") : null;
      } catch (e) {
        bots = null;
      }
    }
    try {
      const s = bots && typeof bots.playstyleFor === "function" ? bots.playstyleFor({ name }) : null;
      return (s && s.main) || null;
    } catch (e) {
      return null;
    }
  }
  /** what the window asked for, checked: { region, nation, style }, only what narrows the search */
  function wanted(state, p) {
    const out = {};
    const home = (teamOf(state) || {}).region;
    const region = M.REGIONS.includes(p.region) ? p.region : home;
    if (region !== home) out.region = region;
    if (p.nation && nationsOf(state, region).includes(p.nation)) out.nation = p.nation;
    if (M.STYLES.includes(p.style)) out.style = p.style;
    return out;
  }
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
    if (X.stopped(d)) return standsStill();
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.level += 1;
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
    if (X.stopped(d)) return standsStill();
    const team = teamOf(state);
    if (!team) return fail("Kein Club gefunden.", "No club found.");
    if ((Number(team.budget) || 0) < price) return fail("Zu wenig Budget.", "Not enough budget.");
    team.budget = Math.round((Number(team.budget) || 0) - price);
    d.extraPlaces += 1;
    ledger(state, -price, say(L("Nachwuchs-Akademie: ein Platz mehr", "Youth academy: one more place")));
    return { ok: true, places: places(d), price };
  }

  function search(state, p) {
    if (!isManager(state)) return fail("Nur in der Manager-Karriere.", "Manager careers only.");
    const d = data(state);
    if (!d.level) return fail("Baue zuerst die Akademie.", "Build the academy first.");
    const s = staff();
    if (!s) return fail("Das Staff-Plugin fehlt.", "The staff plugin is missing.");
    if (X.stopped(d)) return standsStill();
    if (p.months != null) return longSearch(state, d, s, p);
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
    const only = wanted(state, p);
    const fee = searchFee(state, only);
    if (!team || (Number(team.budget) || 0) < fee) return fail("Zu wenig Budget für die Suche.", "Not enough budget for the search.");
    const end = plan.intake;
    const r = s.reserveScout(state, scout.id, "youth-academy", end);
    if (!r || !r.ok) return r || fail("Der Scout ist nicht frei.", "The scout is not free.");
    team.budget = Math.round((Number(team.budget) || 0) - fee);
    ledger(state, -fee, say(L(`Talentsuche: ${scout.name}`, `Talent search: ${scout.name}`)));
    const entry = { id: d.nextId++, scoutId: scout.id, scoutName: scout.name, tier: scout.tier, width: scout.academy, focus, ...only, startDate: state.currentDate, endDate: end, days: plan.days };
    d.searches.push(entry);
    return { ok: true, search: entry, fee };
  }

  /** a scout goes away for months: anywhere, for one country or a whole region, and one playstyle if one likes */
  function longSearch(state, d, s, p) {
    const months = Number(p.months);
    if (!X.MONTHS.includes(months)) return fail("So lange kann kein Scout weg.", "No scout can be away that long.");
    const scout = s.scouts(state).find((x) => String(x.id) === String(p.scoutId));
    if (!scout) return fail("Diesen Scout gibt es nicht mehr.", "This scout no longer exists.");
    const home = (teamOf(state) || {}).region;
    const nation = WORLD.REGION[p.nation] ? p.nation : null;
    const region = nation ? WORLD.REGION[nation] : M.REGIONS.includes(p.region) ? p.region : home;
    const abroad = region !== home;
    const fee = longFee(state, months, abroad);
    if ((Number((teamOf(state) || {}).budget) || 0) < fee) return fail("Zu wenig Budget für die Suche.", "Not enough budget for the search.");
    const end = X.addMonths(state.currentDate, X.monthsOf(d, months));
    const r = s.reserveScout(state, scout.id, "youth-academy", end);
    if (!r || !r.ok) return r || fail("Der Scout ist nicht frei.", "The scout is not free.");
    const no = charge(state, fee, fee ? L(`Talentsuche: ${scout.name}`, `Talent search: ${scout.name}`) : L(`Talentsuche: ${scout.name}, gratis (Scouting-Zentrum)`, `Talent search: ${scout.name}, free (scouting hub)`));
    if (no) return s.releaseScout(state, scout.id), no;
    const entry = { id: d.nextId++, scoutId: scout.id, scoutName: scout.name, tier: scout.tier, months, region, ...(nation ? { nation } : {}), ...(M.STYLES.includes(p.style) ? { style: p.style } : {}), abroad, eye: scout.eye || 0, own: scout.region === region, startDate: state.currentDate, endDate: end };
    d.searches.push(entry);
    return { ok: true, search: entry, fee };
  }

  // ------------------------------------------------------------------ specialisations and trial days

  /** the first specialisation, or another one: that costs the change, once a season, and begins at rank I again */
  function specialise(state, p) {
    const d = data(state);
    const id = String(p.id || "");
    if (!X.SPECS[id]) return fail("Diese Spezialisierung gibt es nicht.", "There is no such specialisation.");
    if (d.level < X.SPEC_FROM) return fail(`Eine Spezialisierung gibt es ab Stufe ${X.SPEC_FROM}.`, `Specialisations open at level ${X.SPEC_FROM}.`);
    const now = X.specOf(d);
    if (now && now.id === id) return fail("Darauf ist die Akademie schon spezialisiert.", "The academy has this specialisation already.");
    if (X.stopped(d)) return standsStill();
    if (now && d.specSeason === seasonOf(state)) return fail("Wechseln geht einmal pro Saison.", "It can be changed once a season.");
    const price = specPrice(state, now ? X.SPEC_SWITCH : X.SPECS[id].prices[0]);
    const name = X.SPECS[id].name;
    const no = charge(state, price, L(`Akademie: ${name.de}`, `Academy: ${name.en}`));
    if (no) return no;
    d.spec = { id, rank: 1 };
    if (now) d.specSeason = seasonOf(state);
    return { ok: true, spec: d.spec, price };
  }
  function specialiseMore(state) {
    const d = data(state);
    const now = X.specOf(d);
    if (!now) return fail("Wähle zuerst eine Spezialisierung.", "Choose a specialisation first.");
    if (now.rank >= 2) return fail("Höher geht es nicht.", "There is no higher rank.");
    if (d.level < X.SPEC_TWO) return fail(`Rang II gibt es ab Stufe ${X.SPEC_TWO}.`, `Rank II opens at level ${X.SPEC_TWO}.`);
    if (X.stopped(d)) return standsStill();
    const price = specPrice(state, X.SPECS[now.id].prices[1]);
    const name = X.SPECS[now.id].name;
    const no = charge(state, price, L(`Akademie: ${name.de} II`, `Academy: ${name.en} II`));
    if (no) return no;
    d.spec = { id: now.id, rank: 2 };
    return { ok: true, spec: d.spec, price };
  }
  /** the trial days of this season that were held: "home", "abroad" */
  const trialsHeld = (state, d) => (d.trials && d.trials.season === seasonOf(state) && Array.isArray(d.trials.used) ? d.trials.used : []);
  /** a trial day: no scout, no waiting, the report is there at once */
  function trial(state, p) {
    const d = data(state);
    const now = X.specOf(d);
    if (!now || now.id !== "trials") return fail("Dafür braucht die Akademie die Spezialisierung Probetage.", "The academy needs the specialisation Open trials for this.");
    if (X.stopped(d)) return standsStill();
    const abroad = p.kind === "abroad";
    if (abroad && now.rank < 2) return fail("Im Ausland geht es ab Rang II.", "Abroad opens with rank II.");
    const used = trialsHeld(state, d);
    if (used.includes(abroad ? "abroad" : "home")) return fail("Diesen Probetag gab es in dieser Saison schon.", "This trial day was held this season already.");
    const home = (teamOf(state) || {}).region;
    const region = abroad ? p.region : home;
    if (!M.REGIONS.includes(region) || (abroad && region === home)) return fail("Wähle eine andere Region als deine eigene.", "Choose another region than your own.");
    const fee = abroad ? tripFee(state, 2, true) : 0;
    const no = fee ? charge(state, fee, L("Akademie: Probetag im Ausland", "Academy: trial day abroad")) : null;
    if (no) return no;
    d.trials = { season: seasonOf(state), used: [...used, abroad ? "abroad" : "home"] };
    const def = X.SPECS.trials;
    const found = finishSearch(state, d, { id: `trial:${seasonOf(state)}:${abroad ? "abroad" : "home"}`, months: 0, count: def.count[now.rank - 1], tier: def.tier[now.rank - 1], region, abroad, scoutName: say(def.name), ...(M.STYLES.includes(p.style) ? { style: p.style } : {}) });
    return { ok: true, found: found.length, fee };
  }

  // ------------------------------------------------------------------ open bills

  /** everything that is owed at once */
  function payOwed(state) {
    const d = data(state);
    const owed = Number(d.owed) || 0;
    if (!(owed > 0)) return fail("Es ist nichts offen.", "Nothing is owed.");
    const no = charge(state, owed, L("Nachwuchs-Akademie: offene Rechnung", "Youth academy: open bill"));
    if (no) return no;
    delete d.owed;
    delete d.missed;
    return { ok: true, paid: owed };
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

  /** a name nobody has; style: one whose player has that playstyle in the game */
  function prospectName(state, rand, taken, style) {
    if (style) {
      // one name in six fits, so this is nearly always found
      for (let i = 0; i < 80; i++) {
        const trial = new Set(taken);
        const name = prospectName(state, rand, trial);
        if (styleOf(name) !== style) continue;
        taken.add(name.toLowerCase());
        return name;
      }
    }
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
    // (nearly everything is taken: longer ones until one is free)
    let name = ownHandle(rand);
    while (taken.has(name.toLowerCase())) name += ownHandle(rand).toLowerCase();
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
  function nationFor(state, rand, only) {
    if (only && only.nation) return only.nation;
    const pool = fn("nationPool");
    const team = teamOf(state);
    try {
      const list = pool && team ? pool(state, (only && only.region) || team.region) : null;
      return Array.isArray(list) && list.length ? list[Math.floor(rand() * list.length)] : null;
    } catch (e) {
      return null;
    }
  }

  function finishSearch(state, d, entry) {
    const rand = M.rng(`${d.seed}:search:${entry.id}`);
    const taken = takenNames(state, d);
    const coach = staff() && staff().youthCoach(state);
    const long = entry.months != null;
    const found = long ? X.findLong(rand, {
      count: entry.count || X.LONG[entry.months].count,
      tier: entry.tier,
      odds: X.oddsOf({ tier: entry.tier, abroad: entry.abroad, eye: entry.eye, own: entry.own, talent: ctx.settings.get("talent", state) }),
      coach: coach ? Number(coach.potential) || 0 : 0,
      name: (r) => prospectName(state, r, taken, entry.style),
      nation: (r) => entry.nation || nationFor(state, r, entry) || WORLD.COUNTRIES[entry.region][Math.floor(r() * WORLD.COUNTRIES[entry.region].length)],
      nextId: nextId(d),
    }) : M.makeProspects(rand, {
      level: d.level,
      focus: entry.focus,
      scoutTier: entry.tier,
      width: entry.width,
      days: entry.days == null ? M.SEARCH_DAYS : entry.days,
      coachTier: coachTier(state),
      talent: ctx.settings.get("talent", state),
      name: (r) => prospectName(state, r, taken, entry.style),
      nation: (r) => nationFor(state, r, entry),
      nextId: nextId(d),
    });
    for (const p of found) Object.assign(p, { foundOn: state.currentDate, scoutName: entry.scoutName, focus: entry.focus || "balanced" });
    d.prospects.push(...found);
    const s = staff();
    if (s && entry.scoutId != null) {
      s.releaseScout(state, entry.scoutId);
      s.work(state, "scout", "report", entry.scoutId);
    }
    const names = found.map((p) => p.name).join(", ");
    if (long) {
      mail(
        state,
        found.length ? L(`Talentsuche: ${found.length} gefunden`, `Talent search: ${found.length} found`) : L("Talentsuche: niemand gefunden", "Talent search: nobody found"),
        !found.length
          ? L(`${entry.scoutName} ist zurück und hat niemanden gefunden, der zu euch passt. Wer länger sucht, bringt sicher jemanden mit.`, `${entry.scoutName} is back and found nobody who fits you. A longer search is sure to bring somebody.`)
          : L(`${entry.scoutName} empfiehlt: ${names}. Du findest den Bericht unter Team → Akademie.`, `${entry.scoutName} recommends: ${names}. The report is under Team → Academy.`),
        "scout"
      );
      return found;
    }
    mail(
      state,
      L(`Talentsuche: ${found.length} gefunden`, `Talent search: ${found.length} found`),
      L(
        `Sichtungstag: ${entry.scoutName} ist zurück und empfiehlt: ${names}. Du findest den Bericht unter Team → Akademie.`,
        `Intake day: ${entry.scoutName} is back and recommends: ${names}. The report is under Team → Academy.`
      ),
      "scout"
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
        nation: (r) => nationFor(state, r),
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

  /** another name for somebody in the academy: it goes with him into the squad */
  function rename(state, p) {
    const d = data(state);
    const pr = findProspect(d, p.id);
    if (!pr || pr.status !== "academy") return fail("Dieses Talent ist nicht mehr da.", "This prospect is gone.");
    const name = X.cleanName(p.name);
    if (!name) return fail("Ein Name hat 2 bis 24 Zeichen.", "A name has 2 to 24 characters.");
    if (name.toLowerCase() !== pr.name.toLowerCase() && takenNames(state, d).has(name.toLowerCase())) return fail("Diesen Namen gibt es schon.", "This name is taken.");
    // (the game reads the playstyle from the name: he keeps the one he has)
    if (!pr.styleKept) pr.styleKept = styleOf(pr.name) || undefined;
    pr.name = name;
    return { ok: true, name };
  }

  /** a substitute earns less: the game's own share */
  const subWage = (state, wage) => {
    const round = fn("roundWage");
    const w = wage * (Number(lg("SUB_WAGE")) || 0.6);
    return round ? Number(round(state, w)) || Math.round(w) : Math.round(w);
  };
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
    const sub = p.role === "sub";
    const full = wageOf(state, pr);
    const wage = full != null && sub ? subWage(state, full) : full;
    if (wage != null && wage > wageRoom(state)) return fail("Zu wenig Spielraum im Lohnbudget.", "Not enough room in the wage budget.");

    const id = (state.players || []).reduce((max, x) => Math.max(max, Number(x && x.id) || 0), 0) + 1;
    const used = names ? names(state) : new Set((state.players || []).map((x) => x && x.name));
    const rand = M.rng(`${d.seed}:sign:${pr.id}`);
    let name = pr.name;
    // somebody else took the name in the meantime: another one in the same style, never a number behind it (issue 217)
    if (used.has(name)) name = prospectName(state, rand, new Set([...used].map((x) => String(x || "").toLowerCase())), styleOf(pr.name));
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
    if (pr.coached) player.rlcCoachPotential = pr.coached;
    const role = fn("setSquadRole");
    if (sub) {
      player.wage = subWage(state, Number(player.wage) || 0);
      if (role) role(player, "sub");
    }
    // a changed name keeps its playstyle, where the career has a place for it
    if (pr.styleKept && state.playstyles && typeof state.playstyles === "object" && !Array.isArray(state.playstyles)) state.playstyles[id] = { main: pr.styleKept, plus: false, extra: [] };
    if (!Array.isArray(state.players)) state.players = [];
    state.players.push(player);
    team.playerIds.push(id);

    d.prospects = d.prospects.filter((x) => x !== pr);
    d.graduates.push({ playerId: id, name: player.name, signedOn: state.currentDate, fromRating: pr.startRating == null ? pr.rating : pr.startRating });
    if (d.graduates.length > 40) d.graduates.splice(0, d.graduates.length - 40);
    d.signed = (Number(d.signed) || d.graduates.length - 1) + 1;
    try {
      celebrate(state, d, team, player);
    } catch (e) {
      log.warn("nobody heard of the graduate:", e);
    }
    return { ok: true, playerId: id, name: player.name, wage: player.wage };
  }

  /** a talent of the academy is a pro now: the career remembers it, the news and the club's Y say it, with the youth coach's name */
  function celebrate(state, d, team, player) {
    const s = staff();
    const coach = s && typeof s.members === "function" ? s.members(state, "youth_coach")[0] || null : null;
    const text = (o, vars) => (typeof ctx.t === "function" ? ctx.t(o, vars, lang() === "de" ? "de" : undefined) : String(say(o)).replace(/\{(\w+)\}/g, (m, k) => (vars[k] == null ? m : String(vars[k]))));
    const vars = { name: player.name, age: player.age, club: team.name, coach: coach ? coach.name : "" };
    const w = GRADUATE.wordsFor((Number(d.seed) || 0) + d.signed, !!coach);
    ctx.career.remember({ type: "academy.graduate", text: `${player.name} came up from the academy of ${team.name}${coach ? ` (youth coach: ${coach.name})` : ""}`, players: [player.id], teams: [team.id], data: { age: player.age, rating: player.rating, coach: coach ? coach.name : null } });
    ctx.career.news({ headline: text(w.headline, vars), body: text(w.body, vars), category: "club", teamId: team.id, playerId: player.id }, state);
    ctx.career.post({ kind: "club", authorId: -1, clubId: team.id, name: team.name, handle: team.handle || String(team.name).replace(/[^A-Za-z0-9]/g, ""), followers: Number(team.followers) || 0, verified: true, text: text(w.post, vars) }, state);
    // (whoever brought the talent up is proud of it)
    if (coach && typeof s.feel === "function") s.feel(state, "youth_coach", 4, `youth-academy: ${player.name} signed`);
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
    if (d.loans.length >= lm.capacity) return fail(`Dein Leihmanager betreut schon ${lm.capacity} ${lm.capacity === 1 ? "Leihe" : "Leihen"}.`, `Your loan manager already handles ${lm.capacity} loan${lm.capacity === 1 ? "" : "s"}.`);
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
      ),
      "loan_manager"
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
            if (staff()) staff().work(state, "loan_manager", "loan");
          }
        }
      }
      if (state.currentDate >= loan.endDate) endLoan(state, d, loan, "done");
    }
  }

  // ------------------------------------------------------------------ the day and the week

  function tick(state, rand) {
    if (!isManager(state) || !state.currentDate || !ctx.store.has(state)) return;
    const d = data(state);
    if (!d.level && !d.loans.length && !d.searches.length) return;
    const random = typeof rand === "function" ? rand : Math.random;
    const s = staff();
    const here = new Set(s ? s.scouts(state).map((x) => String(x.id)) : []);
    for (const entry of d.searches.slice()) {
      // his contract ran out while he was away: nobody comes back with a report
      if (s && !here.has(String(entry.scoutId))) {
        d.searches = d.searches.filter((x) => x !== entry);
        mail(state, L("Talentsuche abgebrochen", "Talent search ended"), L(`${entry.scoutName} arbeitet nicht mehr bei dir. Einen Bericht gibt es nicht.`, `${entry.scoutName} no longer works for you. There is no report.`), "scout");
        continue;
      }
      if (entry.endDate > state.currentDate) continue;
      d.searches = d.searches.filter((x) => x !== entry);
      finishSearch(state, d, entry);
    }
    kidsTick(state, d);
    loanDay(state, d, random);
    if (!d.lastWeek) d.lastWeek = state.currentDate;
    for (let n = 0; n < 60 && daysBetween(d.lastWeek, state.currentDate) >= 7; n++) {
      d.lastWeek = addDays(d.lastWeek, 7);
      week(state, d, random);
    }
    if (d.owed > 0 && s && s.paysBills(state)) payOwed(state);
    monthEnd(state, d);
  }

  /** a new month: how the prospects came on, and how the loans go (after a long jump the last month only) */
  function monthEnd(state, d) {
    const month = String(state.currentDate).slice(0, 7);
    const ended = d.month;
    if (ended === month) return;
    d.month = month;
    if (!ended || ended > month) return;
    const rows = enrolled(d).map((p) => ({ p, m: (p.log || []).filter((x) => x.month >= ended && x.month < month).pop() })).filter((x) => x.m);
    if (rows.length) {
      const text = rows.map(({ p, m }) => `${p.name} (${p.age}): ${m.from.toFixed(2)} → ${m.to.toFixed(2)}, +${Math.max(0, m.to - m.from).toFixed(2)}`).join("\n");
      mail(state, L("Akademie: der Monat deiner Talente", "Academy: your prospects' month"), L(text, text), "youth_coach");
    }
    const loans = d.loans.map((l) => {
      const was = l.at || { games: 0, wins: 0, gained: 0 };
      l.at = { games: l.games, wins: l.wins, gained: l.gained };
      return { l, games: l.games - was.games, wins: l.wins - was.wins, gained: l.gained - was.gained };
    });
    if (loans.length) {
      const text = (/** @type {"de"|"en"} */ g) => loans.map((x) => (g === "de" ? `${x.l.name} bei ${x.l.hostName}: ${x.games} Spiele, ${x.wins} Siege, +${x.gained.toFixed(2)}. Zurück am ${dayText(x.l.endDate, "de")}.` : `${x.l.name} at ${x.l.hostName}: ${x.games} games, ${x.wins} wins, +${x.gained.toFixed(2)}. Back on ${dayText(x.l.endDate, "en")}.`)).join("\n");
      mail(state, L("Leihen: der letzte Monat", "Loans: the last month"), L(text("de"), text("en")), "loan_manager");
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
    // the week passes, but nobody trains where nobody is paid
    if (X.stopped(d)) return void payUpkeep(state, d);
    const coach = staff() && staff().youthCoach(state);
    const extra = X.growth(d);
    if (coach && enrolled(d).length) staff().work(state, "youth_coach", "academy");
    for (const pr of enrolled(d)) {
      const g = M.growWeek(pr, d.level, coach ? coach.academy : 0, mult, random, extra);
      X.note(pr, String(d.lastWeek).slice(0, 7), g);
      pr.lastGain = Math.round(g * 1000) / 1000;
      pr.gained = Math.round(((Number(pr.gained) || 0) + g) * 1000) / 1000;
      pr.week = (Number(pr.week) || 0) + 1;
    }
    payUpkeep(state, d);
  }

  /** the weekly bill: facility, extra places and every prospect in the academy */
  function payUpkeep(state, d) {
    const team = teamOf(state);
    const u = upkeep(state, d);
    if (!team || !u.total) return;
    const r = X.billWeek(d, u.total, Number(team.budget) || 0);
    if (r.pay) {
      team.budget = Math.round((Number(team.budget) || 0) - r.pay);
      ledger(state, -r.pay, say(L(`Nachwuchs-Akademie: Unterhalt (${enrolled(d).length} Talente)`, `Youth academy: upkeep (${enrolled(d).length} prospects)`)));
      d.lastUpkeep = { date: state.currentDate, amount: r.pay };
    }
    const owed = `$${Math.round(Number(d.owed) || 0).toLocaleString("en-US")}`;
    if (r.say === "missed")
      mail(state, L("Akademie: Rechnung nicht bezahlt", "Academy: bill not paid"), L(`Dem Club fehlt das Geld für den Unterhalt. Offen: ${owed}. Nach ${X.BILL.stop} Wochen ohne Zahlung steht die Akademie still, jetzt sind es ${d.missed}. Sobald genug Geld da ist, wird alles bezahlt.`, `The club has no money for the upkeep. Owed: ${owed}. After ${X.BILL.stop} weeks without a payment the academy stands still, now it is ${d.missed}. As soon as there is enough money, all of it is paid.`));
    if (r.say === "stopped")
      mail(state, L("Die Akademie steht still", "The academy stands still"), L(`${X.BILL.stop} Wochen lang wurde nichts bezahlt. Offen: ${owed}. Deine Talente bleiben, aber sie trainieren nicht, und niemand sucht neue. Unter Team → Akademie kannst du bezahlen.`, `Nothing was paid for ${X.BILL.stop} weeks. Owed: ${owed}. Your prospects stay, but they do not train and nobody looks for new ones. You can pay under Team → Academy.`));
    if (r.say === "paid") mail(state, L("Die Akademie ist wieder offen", "The academy is open again"), L("Die offene Rechnung ist bezahlt. Deine Talente trainieren wieder.", "The open bill is paid. Your prospects train again."));
  }

  /** new season: loans end before the game's rollover; afterwards prospects are a year older */
  function newSeason(state) {
    const d = data(state);
    d.seasonStart = state.currentDate || null;
    d.seasonOf = state.season == null ? null : state.season;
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
    const fee = searchFee(state);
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
    const extra = X.growth(d);
    const spec = X.specOf(d);
    const home = (team || {}).region;
    const talent = ctx.settings.get("talent", state);
    /** the chances of a long search for this scout: at home or abroad, in the region he knows best or not */
    const oddsFor = (sc) => Object.fromEntries([false, true].flatMap((abroad) => [false, true].map((own) => [(abroad ? "abroad" : "home") + (own ? "Own" : ""), X.oddsOf({ tier: sc.tier, abroad, eye: sc.eye, own, talent })])));
    /** expected weekly gain of a prospect, from the scout's estimate (the true potential stays hidden) */
    const expWeek = (p) => {
      const lv = d.level || 1;
      const rating = p.status === "academy" ? Number(p.rating) : (Number(p.ratingLo) + Number(p.ratingHi)) / 2;
      return M.expectedAcademyWeek(lv, coachBonus, mult, (Number(p.estLo) + Number(p.estHi)) / 2 - rating, extra);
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
      chance: lv ? M.academyChance(d.level, coachBonus, extra) : null,
      gain: lv ? (lv.gain + extra.gain) * mult : null,
      retry: extra.retry,
      /** expected weekly gain of a prospect with room to grow, at this level and the next */
      expectedWeek: lv ? M.expectedAcademyWeek(d.level, coachBonus, mult, 10, extra) : M.expectedAcademyWeek(1, coachBonus, mult),
      expectedNext: d.level < M.MAX_LEVEL ? M.expectedAcademyWeek(d.level + 1, coachBonus, mult, 10, extra) : null,
      /** the best potential a search can find now (with the best scout) */
      potentialCap: M.potentialCap(d.level || 1, coachTier(state), 3, ctx.settings.get("talent", state)),
      upkeep: u,
      upkeepNext: d.level < M.MAX_LEVEL ? money(state, M.LEVELS[d.level].upkeep, 10) : null,
      coach,
      nextPrice: nextPrice(state, d),
      discount: discount(state),
      searchFee: fee,
      /** a scout away for months: to every country, with the chances of each scout */
      long: {
        months: X.MONTHS.map((n) => ({ months: n, takes: X.monthsOf(d, n), home: d.level ? longFee(state, n, false) : 0, abroad: d.level ? longFee(state, n, true) : 0, count: X.LONG[n].count })),
        regions: M.REGIONS.map((id) => ({ id, nations: WORLD.COUNTRIES[id] })),
        odds: Object.fromEntries(scouts.map((sc) => [sc.id, oddsFor(sc)])),
      },
      /** the specialisation: which one, what each would cost now, and what stands in the way */
      spec: {
        from: X.SPEC_FROM,
        two: X.SPEC_TWO,
        now: spec,
        changed: !!spec && d.specSeason === seasonOf(state),
        list: X.SPEC_IDS.map((id) => ({ id, icon: X.SPECS[id].icon, name: X.SPECS[id].name, ranks: [X.specText(id, 1), X.specText(id, 2)], own: !!spec && spec.id === id, price: specPrice(state, spec ? X.SPEC_SWITCH : X.SPECS[id].prices[0]), more: specPrice(state, X.SPECS[id].prices[1]) })),
        trials: spec && spec.id === "trials" ? { held: trialsHeld(state, d), abroad: spec.rank >= 2, fee: tripFee(state, 2, true) } : null,
      },
      owed: Number(d.owed) || 0,
      missed: Number(d.missed) || 0,
      billStop: X.BILL.stop,
      stopped: X.stopped(d),
      paysBills: !!(s && s.paysBills(state)),
      /** the filters of a search: every region with its countries, the playstyles, and what each makes dearer */
      filters: { home: (teamOf(state) || {}).region, regions: M.REGIONS.map((id) => ({ id, nations: nationsOf(state, id) })), styles: M.STYLES, extra: M.FEE },
      searchDays: M.SEARCH_DAYS,
      minSearchDays: M.MIN_SEARCH_DAYS,
      intakes: dates.map((x) => ({ date: x, past: x <= state.currentDate })),
      intakeCount: intakeSetting(state),
      plan,
      focus: Object.entries(M.FOCUS).map(([key, f]) => ({ key, name: f.name })),
      scouts,
      searches: d.searches,
      // the true potential stays hidden; a report also hides the exact rating
      prospects: d.prospects.map((p) => {
        const out = { ...p, style: p.styleKept || styleOf(p.name), potential: undefined, coached: undefined, wage: p.status === "academy" ? wageOf(state, p) : null, subWage: p.status === "academy" && wageOf(state, p) != null ? subWage(state, wageOf(state, p)) : null, expectedWeek: Math.round(expWeek(p) * 1000) / 1000 };
        if (p.status !== "academy") out.rating = undefined;
        return out;
      }),
      graduates,
      /** the rest of the squad, whoever sits on the bench the longest first (only with a loan manager) */
      squadLoans,
      loans: d.loans.map((l) => ({ ...l, seen: undefined, playtimeName: (M.PLAYTIME[l.playtime] || M.PLAYTIME.rotation).name })),
      loanManager: lm,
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
  ctx.actions.register("specialise", guard(runs(specialise)), { saves: true });
  ctx.actions.register("specialiseMore", guard(runs(specialiseMore)), { saves: true });
  ctx.actions.register("trial", guard(runs(trial)), { saves: true });
  ctx.actions.register("payOwed", guard(payOwed), { saves: true });
  ctx.actions.register("rename", guard(rename), { saves: true });
  ctx.actions.register("enroll", guard(runs(enroll)), { saves: true });
  ctx.actions.register("release", guard(release), { saves: true });
  ctx.actions.register("sign", guard(runs(sign)), { saves: true });
  ctx.actions.register("loan", guard(startLoan), { saves: true });
  ctx.actions.register("recall", guard(recall), { saves: true });
  ctx.actions.register("pin", guard(pin), { saves: true });

  return { build, addPlace, specialise, specialiseMore, trial, payOwed, rename, search, cancelSearch, enroll, release, sign, startLoan, recall, offers, tick, newSeason, view, data, intakes, pin };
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
