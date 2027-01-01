"use strict";

/**
 * The fixed events of a career can be edited: format, playoffs, series lengths, number of teams, and how many places
 * every region has at the Majors, the World Championship and the Esports World Cup.
 *
 *   formats.js   what can be chosen and whether it fits     play.js   an event with a format of its own, played out
 *   places.js    places per region, by hand or by strength  past.js   the same for the seasons of RLCS History
 *
 * In the save (only once something was changed; a career nobody edits has nothing of this):
 *   { now: { <kind>: rule }, next: { <kind>: rule }, told }   the rules of this season and of the ones to come
 *   rule = { size (null in RLCS History: as many as then), format | null, bo | null, places: { mode: "hand" | "strength", slots, lcq? } | null }
 * null means "as in the RLCS" (bo: the career's own series length). An event takes its rule when it is drawn and keeps
 * it: nothing that is drawn or under way ever changes.
 */

const F = require("./formats");
const P = require("./places");
const Play = require("./play");
const Past = require("./past");

const L = (de, en) => ({ de, en });
/** these run around the game's own functions; "deep": other plugins' (World plus' qualifier) go around ours */
const HOOK = { anyCareer: true, priority: 40 };
const DEEP = { anyCareer: true, priority: -50 };
const DAYS = { open: 3, major: 5, lcq: 3, worlds: 6, ewc: 5 };
/** this many of the World Championship's places come from the Last Chance Qualifier */
const LCQ = 4;
const list = (x) => (Array.isArray(x) ? x : []);

const TEXT = {
  drawn: L("{event} ist ausgelost", "{event} is drawn"),
  begins: L("{event}: {n} Teams, ein Pokal.", "{event}: {n} teams, one trophy."),
  wins: L("{club} gewinnt {event}", "{club} win {event}"),
  title: L("{club} holt den Titel.", "{club} take the title."),
  first: L("{event} beginnt am {date}: {n} Teams, {prize} für den Sieger.", "{event} starts on {date}: {n} teams, {prize} for the winner."),
  format: L("So wird gespielt: {format}.", "The format: {format}."),
  days: L("Der letzte Spieltag ist der {date}.", "The last match day is {date}."),
  names: L("Ganz oben auf der Setzliste stehen {a} und {b}.", "{a} and {b} are at the top of the seeding."),
  openTo: L("Die besten {n} der Region nach den Opens dieses Splits fahren zum Major.", "The best {n} of the region after this split's Opens go to the Major."),
  newsHead: L("Die Startplätze der nächsten Saison", "The places of next season"),
  newsOne: L("{event}: {to} bekommt einen Platz mehr ({a}), {from} gibt einen ab ({b}).", "{event}: {to} get one more place ({a}), {from} give one up ({b})."),
  newsWhy: L("Es zählen die Ergebnisse der letzten internationalen Events. Pro Startplatz holten die Clubs aus {to} {x} Punkte, die aus {from} {y}.", "What counts is the results of the last international events. Per place, the clubs from {to} made {x} points, those from {from} {y}."),
  // the format in words, for the news
  gsl: L("{g} GSL-Gruppen", "{g} GSL groups"),
  rr: L("{g} Gruppen, jeder gegen jeden", "{g} round robin groups"),
  league: L("jeder gegen jeden", "a round robin"),
  swiss: L("eine Swiss-Phase", "a Swiss stage"),
  cut: L("eine K.-o.-Qualifikation", "a knockout qualifier"),
  se: L("ein K.-o.-Bracket", "a knockout bracket"),
  de: L("ein Upper und ein Lower Bracket", "an upper and a lower bracket"),
  hybrid: L("das RLCS-Bracket", "the RLCS bracket"),
  then: L("{a}, dann {b}", "{a}, then {b}"),
};

module.exports = function activate(ctx) {
  const log = ctx.log;
  // pull: { season, by: { region: +1 | -1 } }, who won and who lost a place for this season; past: the regions' points, season by season
  const store = ctx.store.define({ version: 1, defaults: () => ({ now: {}, next: {} }) });
  const league = (name) => ctx.game.get("league", name);
  const svc = (id) => (ctx.services.has(id) ? ctx.services.get(id) : null);
  const told = new Set();

  /** our part of a hook: an error of ours is written down once and the game goes on its own way */
  const safe = (what, run, other) => {
    try {
      return run();
    } catch (e) {
      const line = `${what}: ${(e && e.stack) || e}`;
      if (!told.has(line)) log.error(line);
      told.add(line);
      return typeof other === "function" ? other() : other;
    }
  };

  // ------------------------------------------------------------------ the rules

  /** what a career has of ours, or null (never made just by looking) */
  function peek(state) {
    const box = state && state.rlcCore && state.rlcCore.plugins && state.rlcCore.plugins[ctx.id];
    return box && box.data && typeof box.data === "object" ? box.data : null;
  }
  /** while the other regions play an Open: the event of the user's region it belongs to */
  let source = null;
  const ownRule = (state, kind) => {
    const d = peek(state);
    return (d && d.now && d.now[kind]) || null;
  };
  /**
   * The format a kind of event has without a rule of the player's: null for the game's own. The Majors have the one of
   * the real RLCS (setting "realMajors"); a recorded season keeps the formats of its time.
   */
  const usual = (state, kind) => (kind === "major" && state && !state.historical && safe("setting", () => ctx.settings.get("realMajors"), true) !== false ? F.copy(F.REAL.major) : null);
  /** is this the format an event of that kind has anyway */
  const isUsual = (state, kind, c) => (usual(state, kind) ? F.shapeOf(c.format, c.size) === F.shapeOf(usual(state, kind), 16) : F.isBase(kind, c.format, c.size));
  /** the same for another number of clubs: groups that suit it */
  const usualFor = (state, kind, size) => (size === 16 ? usual(state, kind) : usual(state, kind) && F.fit(usual(state, kind), size));
  const STANDARD = { size: 16, format: null, bo: null, places: null };
  const ruleOf = (state, kind) => ownRule(state, kind) || (usual(state, kind) ? { ...STANDARD } : null);
  /** the rule an event is drawn by */
  function ruleFor(state, ev) {
    if (source && ev && ev !== source && ev.kind === source.kind) return source.fmt ? { size: source.fmt.size, format: source.fmt.format, bo: source.fmt.bo || null } : source.bo ? { size: 16, format: null, bo: source.bo } : null;
    return ruleOf(state, ev && ev.kind);
  }
  /** the career's own series lengths for a kind of event */
  function lengths(state, kind) {
    if (state.historical) return Past.lengthsOf(Past.planOf(state, kind));
    const cup = kind === "ewc" ? svc("esports-world-cup") : null;
    if (cup) return cup.lengths(state);
    const of = (stage) => safe("series length", () => league("ev").bestOfFor(kind === "ewc" ? "worlds" : kind, stage, state.seriesLength), 5) || 5;
    const [g0, p, f] = [of("group"), of("playoff"), of("final")];
    // (the groups of a real Major are best of five; whoever plays short series keeps them short)
    const g = usual(state, kind) && g0 === 3 ? 5 : g0;
    return { qualifier: g, groups: g, swiss: g, playoffs: p, semi: p, final: f };
  }
  const full = (state, kind, rule) => F.clean(kind, { size: (rule && rule.size) || 16, format: (rule && rule.format) || usualFor(state, kind, (rule && rule.size) || 16), bo: (rule && rule.bo) || lengths(state, kind) });
  const sizeOf = (state, ev) => {
    const r = ruleFor(state, ev);
    return (r && r.size) || 16;
  };

  // ------------------------------------------------------------------ regions and places

  const regionsOf = (state) => list(state.regions).map((r) => r.id).filter(Boolean);
  /** the regions that send clubs to an event (in a recorded season the ones of that time) */
  const regionsFor = (state, kind) => (state.historical ? Object.keys(Past.slotsIn(Past.planOf(state, kind) || {})) : regionsOf(state));
  /** the kinds of events with places per region */
  const hasPlaces = (state, kind) => (state.historical ? Past.whole(Past.planOf(state, kind)) : ["major", "worlds", "ewc"].includes(kind));
  const clubsOf = (state) => {
    if (state.historical) return () => 99; // (hundreds of clubs, everywhere enough)
    const n = new Map();
    for (const t of list(state.teams)) if (t && t.region && !t.national && !t.rlcFreeAgent && !t.duelSide) n.set(t.region, (n.get(t.region) || 0) + 1);
    return (r) => n.get(r) || 0;
  };
  let plain = 0; // the game's own majorSlots is asked
  /** what the RLCS gives (the game's own numbers for the Majors) */
  function baseSlots(state, kind) {
    if (state.historical) return Past.slotsIn(Past.planOf(state, kind));
    if (kind === "worlds") return P.WORLDS;
    if (kind === "ewc") return P.EWC;
    const own = safe("places", () => (plain++, league("majorSlots")(state)), null);
    plain--;
    return own || { eu: 5, na: 4, sam: 2, oce: 1, mena: 2, apac: 1, ssa: 1 };
  }
  /** places from the Last Chance Qualifier */
  const lcqSeats = (rule) => (rule && rule.places && rule.places.lcq) || (rule && rule.size === 8 ? 2 : LCQ);
  /** how many places the regions share: the EWC keeps one for the holder and one for its own qualifier */
  const shared = (state, kind, rule) => (state.historical ? (rule && rule.size) || Past.sizeOf(Past.planOf(state, kind)) : ((rule && rule.size) || 16) - (kind === "worlds" ? lcqSeats(rule) : kind === "ewc" ? 2 : 0));
  /** the places of a rule, filled in: a number for every region there is, null where the ranking decides (the World Championship) */
  function slotsOf(state, kind, rule) {
    if (!hasPlaces(state, kind)) return null;
    const regions = regionsFor(state, kind);
    if (!regions.length) return null;
    const total = shared(state, kind, rule);
    const own = rule && rule.places && rule.places.slots;
    if (own) return P.valid(own, regions, total, clubsOf(state)) || P.spread({ ...baseSlots(state, kind), ...own }, regions, total, clubsOf(state));
    if (kind === "worlds" && !state.historical) return null;
    const base = baseSlots(state, kind);
    return total === P.sum(Object.fromEntries(regions.map((r) => [r, base[r] || 1]))) ? Object.fromEntries(regions.map((r) => [r, base[r] || 1])) : P.spread(base, regions, total, clubsOf(state));
  }

  // ------------------------------------------------------------------ who plays

  const points = (state, id) => (state.ranking && state.ranking[id]) || 0;
  const strengthOf = (state) => {
    const kept = new Map();
    return (id) => {
      if (!kept.has(id)) {
        const t = league("teamById")(state, id);
        kept.set(id, t ? league("teamStrength")(state, league("autoLineup")(state, t)) : 50);
      }
      return kept.get(id);
    };
  };
  /** all clubs by ranking points (as the game sorts them) */
  const table = (state) => list(state.teams).filter((t) => t && !t.national).map((t) => t.id).sort((a, b) => points(state, b) - points(state, a));
  /** the World Championship's direct places: by the ranking of all regions, or each region's best */
  function direct(state, rule, not) {
    const all = table(state).filter((id) => !not.includes(id));
    const slots = slotsOf(state, "worlds", rule);
    const want = shared(state, "worlds", rule);
    if (!slots) return all.slice(0, want);
    const left = { ...slots };
    const region = new Map(state.teams.map((t) => [t.id, t.region]));
    const out = all.filter((id) => left[region.get(id)] > 0 && left[region.get(id)]--);
    for (const id of all) if (out.length < want && !out.includes(id)) out.push(id);
    return out;
  }
  function fieldOf(state, ev, regionId, next) {
    const rule = ruleFor(state, ev);
    if (ev.kind === "open") {
      const size = (rule && rule.size) || 16;
      if (size === 16) return next();
      const ids = league("regionTeams")(state, regionId).map((t) => t.id);
      const by = ids.some((id) => points(state, id) > 0) ? (id) => points(state, id) : (id) => (state.lastRanking && state.lastRanking[id]) || 0;
      const out = ids.slice().sort((a, b) => by(b) - by(a) || (by(a) || by(b) ? a - b : 0)).slice(0, size);
      // (World plus plays a qualifier for the last places; without it your club is always in, as there)
      const me = state.userTeamId;
      if (ids.includes(me) && !out.includes(me)) out[out.length - 1] = me;
      return out;
    }
    if (ev.kind === "major") {
      const slots = slotsOf(state, "major", rule);
      if (!rule || rule.size === 16 || !slots) return next(); // (the game asks majorSlots, answered below)
      const out = Object.keys(slots).flatMap((r) => league("majorRaceOrder")(state, r, ev.split).slice(0, slots[r]));
      const str = strengthOf(state);
      out.sort((a, b) => str(b) - str(a) || points(state, b) - points(state, a) || a - b);
      return out.slice(0, rule.size);
    }
    const worlds = ruleOf(state, "worlds");
    if (ev.kind === "lcq") {
      if (!worlds && !(rule && rule.size !== 16)) return next();
      const in1 = direct(state, worlds, []);
      return table(state).filter((id) => !in1.includes(id)).slice(0, (rule && rule.size) || 16);
    }
    if (ev.kind === "worlds") {
      if (!rule || (rule.size === 16 && !rule.places)) return next();
      const lcq = list(state.events).find((e) => e.kind === "lcq" && e.stage === "done" && !e.skipped);
      const out = direct(state, rule, lcq ? lcq.field || [] : []);
      for (const r of lcq ? list(lcq.standings).slice(0, lcqSeats(rule)) : []) if (!out.includes(r.teamId)) out.push(r.teamId);
      for (const id of table(state)) if (out.length < rule.size && !out.includes(id)) out.push(id);
      return out.slice(0, rule.size);
    }
    return next();
  }

  // ------------------------------------------------------------------ hooks: a drawn event

  /** only careers with rules of their own come here, those whose Majors are the real ones, and those with such an event */
  const ours = (state) => !!(peek(state) || usual(state, "major") || list(state && state.events).some((e) => e && e.fmt));
  function around(name, fn, opts) {
    const id = "league:" + name;
    if (!ctx.hooks.has(id)) return void log.warn(`game part not found: ${id}`);
    ctx.hooks.around(id, (next, ...args) => (ours(args[0]) ? fn(next, ...args) : next(...args)), opts || HOOK);
  }
  let dice = Math.random;
  const byId = (state) => {
    let map = null;
    return {
      get: (id) => (map = map || new Map(list(state.fixtures).map((f) => [f.id, f]))).get(id) || null,
      add: (f) => (map && map.set(f.id, f), f),
    };
  };
  /** play one of our events on */
  function step(state, ev) {
    if (ev.order) return true;
    const fx = byId(state);
    return Play.progress(state, ev, {
      fixture: fx.get,
      made: fx.add,
      strength: strengthOf(state),
      // the club's series in the news: only what the game's words fit (a bracket)
      won: (m) => {
        const st = ev.stages.find((s) => s.key === m.k);
        if (st && ["se", "de", "hybrid", "gsl"].includes(st.t) && !m.resetOf && !ev.slots.some((x) => x.resetOf === m.id)) safe("the club's series", () => league("writeClubSeries")(state, ev, m));
      },
    });
  }
  const bestOfNative = (bo, m) => (m.stage === "group" ? bo.groups : m.stage === "final" ? bo.final : m.stage === "semi" ? bo.semi : bo.playoffs);
  /** the game's own format with other series lengths */
  function setLengths(state, ev) {
    const bo = ev.bo;
    Object.assign(ev, { groupBestOf: bo.groups, playoffBestOf: bo.playoffs, finalBestOf: bo.final });
    for (const m of list(ev.slots)) if (m.winner == null && m.fixtureId == null) m.bestOf = bestOfNative(bo, m);
  }

  around("eventField", (next, state, ev, regionId, ...rest) => safe("field", () => fieldOf(state, ev, regionId, () => next(state, ev, regionId, ...rest)), () => next(state, ev, regionId, ...rest)), DEEP);
  around("majorSlots", (next, state) => {
    if (plain || state.historical) return next(state);
    return (ownRule(state, "major") && slotsOf(state, "major", ownRule(state, "major"))) || next(state);
  });
  around("worldsDirectSpots", (next, state) => {
    const rule = ruleOf(state, "worlds");
    if (!rule) return next(state);
    const slots = slotsOf(state, "worlds", rule);
    return slots ? slots[state.userRegion] || 1 : shared(state, "worlds", rule);
  });
  around("seedEvent", (next, state, ev, opts) => {
    const rule = ruleFor(state, ev);
    if (!rule) return next(state, ev, opts);
    const c = full(state, ev.kind, rule);
    if (F.isBase(ev.kind, c.format, c.size)) {
      const out = next(state, ev, opts);
      if (rule.bo && !ev.skipped) {
        ev.bo = F.copy(c.bo);
        setLengths(state, ev);
      }
      return out;
    }
    ev.field = league("eventField")(state, ev, opts && opts.regionId);
    if (ev.field.length < 4) return void Object.assign(ev, { stage: "done", standings: [], championId: null, skipped: true });
    Play.draw(ev, c, !!rule.bo);
    if (!(opts && opts.quiet)) headline(state, ev, "groups", TEXT.drawn, Math.max(6, days(state.currentDate, ev.startDate) + 6));
  });
  around("seedPlayoffs", (next, state, ev, ...rest) => {
    if (ev && ev.fmt) return false;
    const out = next(state, ev, ...rest);
    if (ev && ev.bo) setLengths(state, ev);
    return out;
  });
  around("openEventFixtures", (next, state, ev, ...rest) => {
    if (!ev || !ev.fmt) return next(state, ev, ...rest);
    if (ev.stage !== "done") safe("matches", () => step(state, ev));
    return [];
  });
  around("progressRlcsEvents", (next, state, rand, ...rest) => {
    dice = typeof rand === "function" ? rand : dice;
    return next(state, rand, ...rest);
  });
  around("harvestEventResults", (next, state, ev, ...rest) => {
    if (!ev || !ev.fmt) return next(state, ev, ...rest);
    if (ev.stage !== "done" && step(state, ev)) league("finishEvent")(state, ev, dice);
  });
  around("finishEvent", (next, state, ev, ...rest) => {
    if (!ev || !ev.fmt) return next(state, ev, ...rest);
    if (!ev.order) return; // (the final is played, but a match for third place or a second final is still to come)
    // the game's headline goes by the final: after a second one, and in a league without any, by our order
    const final = list(ev.slots).find((m) => m.id === `E${ev.id}P-final`);
    const was = final && final.winner;
    if (final) final.winner = ev.order[0];
    else headline(state, ev, "title", TEXT.wins, 4, ev.order[0]);
    try {
      return next(state, ev, ...rest);
    } finally {
      if (final) final.winner = was;
      delete ev.order;
      delete ev.tiers;
    }
  });
  if (ctx.hooks.has("league:eventPlacings")) ctx.hooks.around("league:eventPlacings", (next, ev, ...rest) => (ev && ev.fmt ? (ev.order ? ev.order.slice() : list(ev.standings).map((r) => r.teamId)) : next(ev, ...rest)), HOOK);
  around("eventSlotDate", (next, state, ev, m, ...rest) => (ev && ev.fmt ? Play.dateOf(state, ev, m) : next(state, ev, m, ...rest)));
  around("undrawEvent", (next, state, ev, ...rest) => {
    const out = next(state, ev, ...rest);
    if (ev) Play.undraw(ev);
    return out;
  });
  // places beyond the sixteenth: half of the sixteenth's prize money (the game knows none)
  around("prizeOf", (next, state, ev, place, ...rest) => (ev && ev.fmt && place > 16 ? Math.round(next(state, ev, 16, ...rest) / 2) : next(state, ev, place, ...rest)));
  around("updateFutureSeriesLengths", (next, state) => {
    const own = list(state.events).filter((e) => e.stage !== "done" && (e.bo || (e.fmt && e.fmt.bo)));
    const fx = byId(state);
    const keep = own.flatMap((e) => list(e.slots).map((m) => [m, m.bestOf, fx.get(m.fixtureId)])).map(([m, n, f]) => [m, n, f, f && f.bestOf]);
    const out = next(state);
    for (const [m, n, f, fn] of keep) {
      m.bestOf = n;
      if (f) f.bestOf = fn;
    }
    for (const e of own) if (e.bo) Object.assign(e, { groupBestOf: e.bo.groups, playoffBestOf: e.bo.playoffs, finalBestOf: e.bo.final });
    for (const e of list(state.events)) if (e.fmt && !e.fmt.bo) safe("series lengths", () => Play.relength(e, full(state, e.kind, { size: e.fmt.size, format: e.fmt.format, bo: null })));
    return out;
  });

  // the other regions' Opens: the same format as the one of your region
  around("playShadowEvent", (next, state, ev, region, rand, ...rest) => {
    const was = source;
    source = ev;
    try {
      if (!ev || !ev.fmt) return next(state, ev, region, rand, ...rest);
      const g = { id: state.nextId++, name: ev.name, kind: ev.kind, regionId: region.id, regionName: region.name, seasonStyleId: ev.seasonStyleId, visual: F.copy(ev.visual) || null, startDate: ev.startDate, endDate: ev.endDate, groupBestOf: ev.groupBestOf, playoffBestOf: ev.playoffBestOf, finalBestOf: ev.finalBestOf };
      g.field = league("eventField")(state, g, region.id);
      if (g.field.length < 4) return Object.assign(g, { stage: "done", standings: [], championId: null, skipped: true });
      const rule = ruleFor(state, g);
      Play.draw(g, full(state, g.kind, rule), !!rule.bo);
      const str = strengthOf(state);
      // (the game's own dice for these: strength, eighteen points of luck)
      const order = Play.atOnce(
        g,
        (m) => {
          const a = str(m.teamA) + (rand() - 0.5) * 18;
          const b = str(m.teamB) + (rand() - 0.5) * 18;
          const need = Math.max(1, Math.ceil((m.bestOf || 5) / 2));
          const gap = Math.min(1, Math.abs(a - b) / 20);
          return { winner: a >= b ? m.teamA : m.teamB, winsW: need, winsL: Math.min(need - 1, Math.floor(rand() * need * (1 - gap * 0.75))) };
        },
        str
      );
      return Object.assign(g, { stage: "done", championId: order[0], standings: order.map((teamId, i) => ({ teamId, placement: i + 1 })) });
    } finally {
      source = was;
    }
  });

  // ------------------------------------------------------------------ hooks: words

  const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5) || 0;
  const nameOf = (state, id) => ((league("teamById")(state, id) || {}).name || "");
  const regionName = (state, id) => (list(state.regions).find((r) => r.id === id) || {}).name || String(id || "").toUpperCase();
  function headline(state, ev, kind, text, shown, teamId) {
    safe("headline", () => {
      const vars = { event: ev.name, club: teamId == null ? "" : nameOf(state, teamId), n: list(ev.field).length };
      league("pushHeadline")(state, { kind, eventId: ev.id, ...(teamId == null ? {} : { teamId }), days: shown, headline: ctx.t(text, vars), body: teamId == null ? ctx.t(TEXT.format, { format: words(ev.stages) }) : ctx.t(TEXT.title, vars) });
    });
  }
  /** "2 GSL groups, then the RLCS bracket" */
  function words(stages) {
    const one = (st, i) => (st.t === "se" && i < stages.length - 1 ? ctx.t(TEXT.cut) : st.t === "rr" && (st.groups || 1) < 2 ? ctx.t(TEXT.league) : ctx.t(TEXT[st.t], { g: st.groups || 1 }));
    return stages.map(one).reduce((a, b) => ctx.t(TEXT.then, { a, b }));
  }
  around("writeEventPreview", (next, state, ev, ...rest) => {
    if (!ev || !ev.fmt) return next(state, ev, ...rest);
    return safe(
      "preview",
      () => {
        const date = (d) => league("pressDate")(d);
        const field = list(ev.field);
        const str = strengthOf(state);
        const best = field.slice().sort((a, b) => str(b) - str(a));
        const vars = { event: ev.name, n: field.length, date: date(ev.startDate), prize: league("fmtMoney")(league("prizeOf")(state, ev, 1)), format: words(ev.stages), a: nameOf(state, best[0]), b: nameOf(state, best[1]) };
        const first = ctx.t(TEXT.first, vars);
        const major = ev.kind === "open" && list(state.events).some((e) => e.kind === "major" && e.split === ev.split && e.stage === "pending");
        return { standfirst: ctx.t(TEXT.begins, vars), story: [first, ctx.t(TEXT.format, vars) + " " + ctx.t(TEXT.days, { date: date(ev.endDate) }), ctx.t(TEXT.names, vars), major ? ctx.t(TEXT.openTo, { n: league("majorSlotsFor")(state, state.userRegion) }) : null].filter(Boolean) };
      },
      null
    );
  });
  // the board's page: the race to a World Championship with places per region is run in your region
  if (ctx.hooks.has("engine:boardDetail"))
    ctx.hooks.after(
      "engine:boardDetail",
      (d, args) => {
        const state = args[0];
        const rule = d && d.continental && d.continental.worldsRace && ruleOf(state, "worlds");
        if (!rule) return d;
        const slots = slotsOf(state, "worlds", rule);
        const size = ((ruleOf(state, "lcq") || {}).size || 16);
        if (slots) d.continental.worldsRace = { position: d.regionRank, direct: slots[state.userRegion] || 1, lcqTo: (slots[state.userRegion] || 1) + Math.round(size / Math.max(1, regionsOf(state).length)), region: true };
        else d.continental.worldsRace.lcqTo = d.continental.worldsRace.direct + size;
        return d;
      },
      HOOK
    );

  // ------------------------------------------------------------------ from season to season

  /** this season's Esports World Cup, null without one */
  const cupOf = (state) => (svc("esports-world-cup") ? svc("esports-world-cup").event(state) : null);
  /** the international events of the season that is over, the EWC with them */
  function internationals(state) {
    const evs = list(state.events).filter((e) => ["major", "worlds"].includes(e.kind) && e.stage === "done" && !e.skipped && Past.isWorld(e));
    const cup = cupOf(state);
    if (cup && cup.stage === "done") evs.push({ standings: list(cup.placings).map((r) => ({ teamId: r.teamId, placement: r.place })) });
    return evs;
  }
  function roll(state) {
    if (!peek(state)) return;
    const d = store.get(state);
    // (a club that closed or was bought this summer played for its old region)
    const region = new Map(state.teams.map((t) => [t.id, t.region || (t.rlcClosed && t.rlcClosed.region) || null]));
    const evs = internationals(state);
    const moved = [];
    for (const [kind, rule] of Object.entries(d.next)) {
      if (!rule || !hasPlaces(state, kind) || !rule.places || rule.places.mode !== "strength" || !evs.length) continue;
      const slots = slotsOf(state, kind, rule);
      if (!slots) continue;
      const base = P.spread(baseSlots(state, kind), Object.keys(slots), P.sum(slots), clubsOf(state));
      const r = P.byStrength(slots, P.results(evs, (id) => region.get(id), (n) => league("ev").pointsFor("major", n)), base, clubsOf(state));
      rule.places.slots = r.slots;
      for (const m of r.moves) moved.push({ kind, ...m, a: r.slots[m.to], b: r.slots[m.from] });
    }
    d.now = F.copy(d.next);
    if (moved.length) d.told = moved;
    d.pull = { season: state.season + 1, by: {} };
    for (const m of moved) (d.pull.by[m.to] = 1), (d.pull.by[m.from] = -1);
    d.past = [{ s: state.season, r: P.results(evs, (id) => region.get(id), (n) => league("ev").pointsFor("major", n)) }, ...list(d.past)].slice(0, 6);
  }
  around("startSeasonEvents", (next, state, ...rest) => {
    // (state.events are still the ones of the season that is over)
    safe("the new season's rules", () => roll(state));
    return next(state, ...rest);
  }, { anyCareer: true, priority: 950 });
  const EVENT = { major: L("Majors", "Majors"), worlds: L("Weltmeisterschaft", "World Championship"), ewc: L("Esports World Cup", "Esports World Cup") };
  /** a new career of today: the Major places move with what the regions do at the LANs, as the setting says */
  function living(state) {
    if (!state || state.historical || state.kickoff || state.season !== 1 || peek(state) || ctx.settings.get("livingPlaces") === false || !hasPlaces(state, "major")) return;
    const majors = eventsOf(state, "major");
    if (!majors.length || list(state.events).some((e) => e && e.stage === "done")) return;
    const rule = ruleFrom(state, "major", { size: 16, places: { mode: "strength" } });
    if (!rule || !rule.places) return;
    const d = store.get(state);
    d.next.major = rule;
    d.now.major = F.copy(rule);
    log.info(`the regions' Major places move with their results from now on: ${JSON.stringify(rule.places.slots)}`);
  }
  ctx.events.on("game:career-loaded", (e) => safe("living places", () => living(e && e.state)));
  /** what it does to people: panic at home, stars who follow the easier way */
  function drama(state, moves) {
    const m = moves[0];
    if (!ctx.career || typeof ctx.career.post !== "function" || !m) return;
    const to = regionName(state, m.to), from = regionName(state, m.from);
    const rand = league("makeRand")(state.season * 1231);
    ctx.career.post({ kind: "fan", authorId: -1, name: "RL Esports Daily", handle: "rlesportsdaily", verified: true, followers: 210000, text: ctx.t(L("{to} holt sich einen Major-Platz von {from}. Das wird im Sommer noch laut 🍿", "{to} takes a Major place from {from}. This summer is going to be loud 🍿"), { to, from }) }, state);
    const teams = new Map(list(state.teams).map((t) => [t.id, t]));
    const stars = list(state.players).filter((p) => p && !p.isUser && !p.rlcCoop && !p.retired && Number(p.rating) >= 82 && (teams.get(p.teamId) || {}).region === m.from && p.teamId !== state.userTeamId).sort((a, b) => Number(b.rating) - Number(a.rating)).slice(3, 12);
    const p = stars[Math.floor(rand() * stars.length)];
    if (!p) return;
    p.wantsOut = true;
    ctx.career.post({ kind: "player", authorId: p.id, name: p.name, handle: String(p.name).replace(/\W+/g, "").toLowerCase(), club: (teams.get(p.teamId) || {}).name || "", followers: Number(p.followers) || 0, verified: true, text: ctx.t(L("Ein Platz weniger bei uns. Ich hör mir jetzt auch Angebote aus {to} an, ehrlich gesagt.", "One place fewer over here. Honestly, I'm listening to offers from {to} now too."), { to }) }, state);
  }
  around("startNextSeason", (next, state, rand, ...rest) => {
    const out = next(state, rand, ...rest);
    safe("what the places do", () => drama(state, ((peek(state) || {}).told) || []));
    safe("news of the places", () => {
      const d = peek(state);
      if (!d || !d.told) return;
      const say = (x) => Math.round(x * 10) / 10;
      const lines = d.told.map((m) => ctx.t(TEXT.newsOne, { event: ctx.t(EVENT[m.kind]), to: regionName(state, m.to), from: regionName(state, m.from), a: m.a, b: m.b }));
      const m = d.told[0];
      const why = ctx.t(TEXT.newsWhy, { to: regionName(state, m.to), from: regionName(state, m.from), x: say(m.more), y: say(m.less) });
      const head = ctx.t(TEXT.newsHead);
      delete d.told;
      league("pushNews")(state, league("makeRand")(state.season * 977), { category: "result", headline: head, body: lines.join(" ") + " " + why, standfirst: why, story: [...lines, why] });
      league("pushInbox")(state, { type: "news", title: head, body: lines.join("\n") + "\n\n" + why });
    });
    return out;
  });

  // ------------------------------------------------------------------ the page

  const member = () => !!(svc("together") && svc("together").role && svc("together").role() === "member");
  /** a kind's events of this season, in the game's shape */
  const eventsOf = (state, kind) => {
    if (state.historical) return Past.eventsOf(state, kind);
    if (kind !== "ewc") return list(state.events).filter((e) => e && e.kind === kind);
    const cup = cupOf(state);
    return cup ? [{ ...cup, kind, stage: cup.stage === "pending" && cup.invited ? "invited" : cup.stage }] : [];
  };
  const kindsOf = (state) => (state.historical ? Past.kindsOf(state) : F.KINDS.filter((k) => eventsOf(state, k).length));
  const daysFor = (state, kind) => {
    if (state.historical) return Past.daysOf(Past.planOf(state, kind));
    const [e] = eventsOf(state, kind);
    return e ? Play.daysOf(e) : DAYS[kind];
  };
  const regionRows = (state, kind) => {
    const n = clubsOf(state);
    return regionsFor(state, kind).map((id) => ({ id, name: regionName(state, id), clubs: n(id) }));
  };
  /** a rule as the page shows it */
  function show(state, kind, rule) {
    const plan = state.historical ? Past.planOf(state, kind) : null;
    const size = plan ? shared(state, kind, rule) || 16 : 0;
    const c = plan ? F.clean("major", { size, free: true, format: rule && rule.format, bo: (rule && rule.bo) || lengths(state, kind) }) : full(state, kind, rule);
    // (as it was then: the stages of that time, whatever they are)
    const then = plan && !(rule && rule.format);
    const own = then ? Past.edited(plan, rule) : null;
    const k = then ? { ok: true, stages: (own ? own.plan : plan).stages.map((s, i) => ({ ...s, expect: i ? plan.stages[i - 1].adv : 0 })) } : F.check(kind, c, { days: daysFor(state, kind), clubs: kind === "open" ? regionRows(state, kind) : [] });
    const slots = slotsOf(state, kind, rule);
    return {
      ...(plan ? { past: true, whole: Past.whole(plan), then, sizes: [...new Set([Past.sizeOf(plan), ...F.SIZES])].filter(Boolean).sort((a, b) => a - b) } : { sizes: F.SIZES }),
      lengthKeys: then ? Past.lengthKeys(plan.stages) : null,
      size: c.size,
      format: c.format,
      bo: c.bo,
      ownBo: !!(rule && rule.bo),
      base: plan ? then : isUsual(state, kind, c),
      changed: !!rule,
      ok: k.ok,
      why: k.why || null,
      vars: k.vars || null,
      stages: k.stages.map((s, i) => ({ type: s.t, expect: s.expect, advance: i < k.stages.length - 1 ? s.adv : 0, groups: s.groups || 1, wins: s.wins, losses: s.losses, bo: s.bo, final: i === k.stages.length - 1 ? s.final || s.bo : s.bo, from: s.days[0], to: s.days[1] })),
      places: hasPlaces(state, kind) && regionsFor(state, kind).length > 1 ? { mode: (rule && rule.places && rule.places.mode) || "rlcs", slots, lcq: kind === "worlds" && !plan ? lcqSeats(rule) : 0, total: shared(state, kind, rule), regions: regionRows(state, kind) } : null,
    };
  }
  /** the events of a kind that would still take a new rule this season, and the ones that keep theirs */
  function waiting(state, kind) {
    const evs = eventsOf(state, kind);
    // who plays in the World Championship is settled when its last qualifier is drawn
    const late = kind === "worlds" && !state.historical && list(state.events).some((e) => e.kind === "lcq" && e.stage !== "pending");
    const open = evs.filter((e) => e.stage === "pending" && !late);
    return { open: open.map((e) => e.name), fixed: evs.filter((e) => !open.includes(e)).map((e) => e.name) };
  }
  function view(state) {
    if (!state || !list(state.events).length) return null;
    const d = peek(state) || {};
    return {
      season: state.season,
      member: member(),
      past: !!state.historical,
      kinds: kindsOf(state).map((kind) => ({ kind, events: eventsOf(state, kind).map((e) => ({ id: e.id, name: e.name, start: e.startDate, end: e.endDate, stage: e.stage })), days: daysFor(state, kind), now: show(state, kind, (d.now || {})[kind]), next: show(state, kind, (d.next || {})[kind]), same: JSON.stringify((d.now || {})[kind] || null) === JSON.stringify((d.next || {})[kind] || null), ...waiting(state, kind) })),
    };
  }

  /** a rule somebody sends in, checked and as short as it can be: null when nothing of it differs from the RLCS */
  function ruleFrom(state, kind, q) {
    const auto = lengths(state, kind);
    const plan = state.historical ? Past.planOf(state, kind) : null;
    const then = plan ? Past.sizeOf(plan) : 0;
    const size = plan ? (Past.whole(plan) && Number(q.size) >= 4 && Number(q.size) <= 64 ? Math.round(Number(q.size)) : then) : q.size;
    const c = F.clean(plan ? "major" : kind, { size: size || 16, free: !!plan, format: q.format || (plan ? null : usualFor(state, kind, Number(size) || 16)), bo: q.bo || auto });
    const bo = q.bo && JSON.stringify(c.bo) !== JSON.stringify(auto) ? c.bo : null;
    const rule = plan ? { size: size === then ? null : c.size, format: q.format && Past.whole(plan) ? c.format : null, bo, places: null } : { size: c.size, format: isUsual(state, kind, c) ? null : c.format, bo, places: null };
    const p = q.places;
    const regions = regionsFor(state, kind);
    if (p && ["hand", "strength"].includes(p.mode) && hasPlaces(state, kind)) {
      if (kind === "worlds" && !plan) rule.places = { lcq: Math.max(1, Math.min(8, Math.round(Number(p.lcq) || lcqSeats(rule)))) };
      const total = shared(state, kind, rule);
      const slots = P.valid(p.slots, regions, total, clubsOf(state)) || P.spread({ ...baseSlots(state, kind), ...(p.slots || {}) }, regions, total, clubsOf(state));
      rule.places = { ...rule.places, mode: p.mode, slots };
      if (p.mode === "hand" && (plan ? !rule.size : kind === "major" && c.size === 16) && JSON.stringify(slots) === JSON.stringify(slotsOf(state, kind, null))) rule.places = null;
    }
    return (plan ? !rule.size : rule.size === 16) && !rule.format && !rule.bo && !rule.places ? null : rule;
  }
  const no = (why) => ({ ok: false, why });
  const careerNow = () => {
    const state = ctx.game.state();
    return state && list(state.events).length ? state : null;
  };

  ctx.actions.register("view", () => view(careerNow()));
  /** what a change would look like: { kind, rule, fit?: true (the size changed: groups that suit it) } */
  ctx.actions.register("preview", (q) => {
    const state = careerNow();
    if (!state || !q || !kindsOf(state).includes(q.kind)) return null;
    const r = { ...q.rule };
    if (q.fit) r.format = state.historical && !r.format ? null : F.fit(Object.assign(F.baseOf(q.kind), r.format || usual(state, q.kind)), r.size);
    if (q.move && r.places) {
      const slots = P.move(slotsOf(state, q.kind, ruleFrom(state, q.kind, r)) || r.places.slots, q.move.region, q.move.dir, baseSlots(state, q.kind), { clubsOf: clubsOf(state) });
      if (!slots) return { ...show(state, q.kind, ruleFrom(state, q.kind, r)), stuck: true };
      r.places = { ...r.places, slots };
    }
    const out = show(state, q.kind, ruleFrom(state, q.kind, r));
    // ("by hand" and still the numbers of the RLCS: nothing to keep yet, but the page is on it)
    if (out.places && r.places && r.places.mode === "hand" && out.places.mode === "rlcs") out.places.mode = "hand";
    return out;
  });
  /** { kind, rule | null (as in the RLCS), now: true (this season's undrawn events too) } */
  ctx.actions.register(
    "save",
    (q) => {
      const state = careerNow();
      if (!state || !q) return no("career");
      if (member()) return no("host");
      const kinds = q.kind === "all" ? kindsOf(state) : kindsOf(state).includes(q.kind) ? [q.kind] : [];
      if (!kinds.length) return no("kind");
      const rules = kinds.map((kind) => [kind, q.kind === "all" || !q.rule ? null : ruleFrom(state, kind, q.rule)]);
      for (const [kind, rule] of rules) if (rule) {
        const s = show(state, kind, rule);
        if (!s.ok) return { ok: false, why: s.why, vars: s.vars };
      }
      if (!peek(state) && rules.every(([, rule]) => !rule)) return { ok: true, view: view(state) };
      const d = store.get(state);
      for (const [kind, rule] of rules) {
        for (const at of [d.next, q.now && waiting(state, kind).open.length ? d.now : null]) {
          if (!at) continue;
          if (rule) at[kind] = F.copy(rule);
          else delete at[kind];
        }
        log.info(`${kind}: ${rule ? (rule.format ? F.shapeOf(rule.format, rule.size || "as then") : `${rule.size || "as many"} teams, the RLCS format`) + (rule.bo ? " own lengths" : "") + (rule.places ? ` places ${rule.places.mode} ${JSON.stringify(rule.places.slots)}` : "") : "as in the RLCS"}, from ${q.now ? "this season" : "the next season"} on`);
      }
      return { ok: true, view: view(state) };
    },
    { saves: true }
  );
  // the window: how the race to the World Championship is run (only in careers that have rules)
  ctx.events.on("game:snapshot", ({ state, core }) => {
    if (!state || !core || !core.plugins) return;
    // an event that is not drawn yet: how it will look (the game's pages would show their own two groups of eight)
    const shapes = {};
    for (const kind of state.historical ? [] : ["open", "major", "lcq", "worlds"]) {
      const rule = ruleOf(state, kind);
      if (!rule || !list(state.events).some((e) => e.kind === kind && e.stage === "pending")) continue;
      const c = full(state, kind, rule);
      if (!F.isBase(kind, c.format, c.size)) shapes[kind] = safe("the shape of " + kind, () => Play.shapeOf(c), null);
    }
    // the same for one that is drawn, as long as its playoffs are not
    for (const e of state.historical ? [] : list(state.events)) {
      if (!e || !e.fmt || e.stage === "done" || list(e.slots).some((m) => m.id.startsWith(`E${e.id}P-`))) continue;
      shapes[e.id] = safe("the playoffs of " + e.name, () => Play.shapeOf(full(state, e.kind, { size: list(e.field).length, format: e.fmt.format, bo: e.fmt.bo || null })), null);
    }
    const d = peek(state) || (Object.keys(shapes).length ? {} : null);
    if (!d) return;
    const rule = state.historical ? null : ruleOf(state, "worlds");
    core.plugins[ctx.id] = {
      shapes, rules: Object.keys(d.now || {}), next: Object.keys(d.next || {}), worlds: (rule && slotsOf(state, "worlds", rule)) || null };
  });

  ctx.services.provide("event-formats", {
    /** the regions that won (+1) or lost (-1) a Major place for the running season */
    pull: (state) => ((d) => (d && d.pull && d.pull.season === state.season ? d.pull.by : null))(peek(state)),
    /** the regions' points at the LANs of the last seasons, newest first: [{ s, r: { region: { points, places } } }] */
    coefficients: (state) => list((peek(state) || {}).past),
    /** how many clubs an Open has (World plus asks for its qualifier) */
    openSize: (state, ev) => (ours(state) ? sizeOf(state, ev && ev.kind ? ev : { kind: "open" }) : 16),
    rule: ruleOf,
    slots: (state, kind) => slotsOf(state, kind, ruleOf(state, kind)),
    full,
    peek,
    /** an event of a recorded season as the player wants it: { plan, lengths }, null for "as it was" */
    edited(state, ev, plan) {
      const rule = ruleOf(state, Past.typeOf(ev));
      return rule ? safe("a recorded event", () => Past.edited(plan, rule), null) : null;
    },
    /** the Esports World Cup as it is to be drawn: { size, slots, own, c, bo }; null as always */
    cup(state) {
      const rule = ruleOf(state, "ewc");
      if (!rule) return null;
      const c = full(state, "ewc", rule);
      return { size: c.size, slots: slotsOf(state, "ewc", rule), own: !F.isBase("ewc", c.format, c.size), format: c.format, bo: rule.bo ? c.bo : null };
    },
  });
  log.info("ready");
};
