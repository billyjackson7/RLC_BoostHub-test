"use strict";

const H = require("./history");
const archive = require("../archives/lib");
const site = require("./site");

/**
 * Profiles (main process): writes down who moves where and for how much, and everybody's rating as a season begins,
 * and answers the window's question for one player or club (history.js does the work). The Wiki, the site about all of it
 * in the browser, asks for its pages here too (site.js makes them, site-ui.js draws them).
 */
module.exports = function activate(ctx) {
  const store = ctx.store.define({ version: 1, defaults: H.defaults });
  const safe = (what, fn, or) => {
    try {
      return fn();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const tick = (state) =>
    H.isCareer(state)
      ? safe(
          "history",
          () => {
            const data = H.sync(state, store.get(state));
            if ((state.seasonHistory || []).some((h) => h && h.season !== state.season && !(data.past || {})[h.season])) H.keepPast(state, data, seasonsOf(state));
            return data;
          },
          null
        )
      : null;

  // The game's club page shows what each player would ask for in its old money ("$159K"), not what he is paid ("$4.9K / wk",
  // as his own page says). Nothing else reads that list.
  if (ctx.hooks.has("main:snapshot"))
    ctx.hooks.after("main:snapshot", (snap) => {
      safe("wages", () => snap && snap.wages && H.realWages(snap.wages, (ctx.game.state() || {}).players), null);
      return snap;
    });
  else ctx.log.warn("main:snapshot not found: the club page keeps the game's own wages");

  ctx.events.on("game:career-loaded", ({ state }) => tick(state));
  ctx.events.on("game:day-advanced", ({ state }) => tick(state));

  // every transfer goes through this one function of the game, ours too
  try {
    ctx.hooks.around("league:completeTransfer", (next, ...args) => {
      const [state, p, , to, fee] = args;
      const ok = H.isCareer(state) && p && p.id != null;
      const data = ok ? safe("history", () => (store.get(state).since == null ? H.sync(state, store.get(state)) : store.get(state)), null) : null;
      const was = ok ? H.clubNow(p) : null;
      const out = next(...args);
      if (data) safe("transfer", () => H.transfer(state, data, p, was, to, fee || 0), null);
      return out;
    });
  } catch (e) {
    ctx.log.warn("game part not found: completeTransfer (moves have no fee)");
  }

  // ---- the seasons as the archive shapes them; a finished one never changes

  let shaped = new Map();
  let shapedFor = null;
  function seasonsOf(state) {
    const tour = ctx.services.has("tournaments") ? ctx.services.get("tournaments") : null;
    const done = tour && typeof tour.finished === "function" ? safe("tournaments", () => tour.finished(state), []) || [] : [];
    const tours = { list: [], archive: done.map((t) => ({ ...t, status: "done", circuit: t.tier === "own" || t.tier === "region" ? null : { tier: t.tier, short: t.short }, ai: t.tier === "region", result: { placings: t.placings } })) };
    const played = (state.fixtures || []).reduce((n, f) => n + (f && f.played ? 1 : 0), 0);
    const key = [state.season, state.currentDate, played, (state.seasonHistory || []).length, done.length].join("|");
    if (!shapedFor || shapedFor.state !== state || shapedFor.key !== key) {
      const keep = shapedFor && shapedFor.state === state && shapedFor.tours === done.length && shapedFor.season === state.season ? [...shaped].filter(([n]) => n !== state.season) : [];
      shaped = new Map(keep);
      shapedFor = { state, key, season: state.season, tours: done.length };
    }
    return (n) => {
      if (!shaped.has(n)) shaped.set(n, safe(`season ${n}`, () => archive.season(state, n, tours), null));
      return shaped.get(n);
    };
  }
  function ask(what, id) {
    const state = ctx.game.state();
    const data = tick(state);
    if (!data || id == null || !Number.isFinite(Number(id))) return null;
    const past = ctx.services.has("historical-career") ? ctx.services.get("historical-career") : null;
    const opts = { season: seasonsOf(state), typeOf: past && past.typeOf, label: past && past.label ? (n) => past.label(state, n) : undefined };
    const out = what === "team" ? H.team(state, data, Number(id), opts) : H.player(state, data, Number(id), opts);
    // trivia, as on a wiki page (plugin legend)
    const lg = ctx.services.has("legend") ? ctx.services.get("legend") : null;
    if (out && lg) out.trivia = safe("trivia", () => lg.trivia(state, what === "team" ? "t" : "p", Number(id)).map((x) => ({ record: x.record, text: ctx.t(x.t, x.v) })), []);
    return out;
  }

  /** every move of a season, for the page "Moves" */
  ctx.actions.register("moves", (q) => {
    const state = ctx.game.state();
    const data = tick(state);
    if (!data) return null;
    const past = ctx.services.has("historical-career") ? ctx.services.get("historical-career") : null;
    const x = q || {};
    return H.moves(state, data, { season: Number(x.season) || undefined, kind: String(x.kind || ""), region: x.region ? String(x.region) : "", mine: x.mine === true, query: String(x.query || "").slice(0, 60), limit: x.limit }, { label: past && past.label ? (n) => past.label(state, n) : undefined });
  });

  // ------------------------------------------------------------------ the Wiki (site.js)

  const svc = (name) => (ctx.services.has(name) ? ctx.services.get(name) : null);
  /** the recorded RLCS, for the years before this career; without its file the Wiki begins with the career */
  const records = () => safe("records", () => { const r = require("../historical/records"); return r.read() && r; }, null);
  /** the awards of every season with what they are called */
  const awardsOf = (all) =>
    safe("awards", () => {
      const names = new Map(require("../awards/logic").CATEGORIES.map((c) => [c.key, c.one || c.label]));
      return (Array.isArray(all) ? all : []).filter(Boolean).map((a) => ({ ...a, name: names.has(a.c) ? ctx.t(names.get(a.c)) : a.c }));
    }, []);
  /** the car a pro really drives, from the game's own list of their looks (what the garage offers as pro looks), or null */
  const carOf = (name) =>
    safe("cars", () => {
      const pm = ctx.game.get("main", "presets");
      const pro = pm && typeof pm.players === "function" ? (pm.players() || {})[String(name || "").normalize("NFD").toLowerCase().replace(/[^a-z0-9]/g, "")] : null;
      const looks = (pro && pro.presets) || [];
      const last = [...looks].sort((a, b) => String(b.posted || "").localeCompare(String(a.posted || "")))[0];
      // ("Fennec / Defrag / Zomba / Dev Boost / Laser Wave III": the car, its decal, wheels, boost and trail)
      return last && last.body ? { body: last.body, look: String(last.look || "").split(" / ").slice(1, 4).map((x) => x.replace(/^[^:]+: /, "")).filter((x) => x && !/^none$/i.test(x)) } : null;
    }, null);
  let made = { key: "", state: null, wiki: null };
  function wikiOf(state, data) {
    const played = (state.fixtures || []).reduce((n, f) => n + (f && f.played ? 1 : 0), 0);
    const key = [state.season, state.currentDate, played, (state.fixtures || []).length, (state.seasonHistory || []).length, data.moves.length, (state.players || []).length, (state.teams || []).length, state.userTeamId].join("|");
    if (made.wiki && made.state === state && made.key === key) return made.wiki;
    const shapedOf = seasonsOf(state);
    const tour = svc("tournaments");
    const past = svc("historical-career");
    const lg = svc("legend");
    const own = svc("staff");
    const box = (id) => ((((state.rlcCore || {}).plugins || {})[id] || {}).data || null);
    /** this season with the cups that run and the ones to come, which a profile does not need */
    let now = null;
    const short = new Map(H.past(state, data).filter((h) => h.short).map((h) => [h.season, h]));
    const season = (n) => {
      if (short.has(n)) return { ...H.unfold(short.get(n).short), season: n, start: "", end: short.get(n).endDate || "", userRegion: state.userRegion };
      if (n !== state.season) return shapedOf(n);
      if (!now) {
        const cups = tour && typeof tour.list === "function" ? safe("cups", () => tour.list(), []) || [] : [];
        const done = tour && typeof tour.finished === "function" ? safe("cups", () => tour.finished(state), []) || [] : [];
        now = safe("season", () => archive.season(state, n, { list: cups.filter((t) => t.status !== "done" && !t.openQual), archive: done.map((t) => ({ ...t, status: "done", circuit: t.tier === "own" || t.tier === "region" ? null : { tier: t.tier, short: t.short }, ai: t.tier === "region", result: { placings: t.placings } })) }), null);
      }
      return now;
    };
    const say = (kind, id) => (lg ? safe("trivia", () => lg.trivia(state, kind, id).map((x) => ({ record: x.record, text: ctx.t(x.t, x.v) })), []) : []);
    const wiki = site.wiki({
      state, data, season,
      label: past && past.label ? (n) => past.label(state, n) : undefined,
      typeOf: past ? past.typeOf : undefined,
      ewc: box("ewc"),
      cup: tour && typeof tour.page === "function" ? (id) => safe("cup", () => tour.page(state, id), null) : undefined,
      awards: awardsOf((box("awards") || {}).awards),
      trivia: say,
      records: records(),
      car: carOf,
      staff: own && own.roles && own.members ? safe("staff", () => own.roles().flatMap((r) => own.members(state, r.key).map((m) => ({ role: ctx.t(r.name), name: m.name }))), []) : [],
    });
    made = { key, state, wiki };
    return wiki;
  }
  const wikiNow = () => {
    const state = ctx.game.state();
    const data = tick(state);
    return data ? wikiOf(state, data) : null;
  };
  /** a page of the Wiki by its address; null when there is none */
  ctx.actions.register("wikiPage", (q) => {
    const w = wikiNow();
    return w ? w.page(String((q && q.path) || "").slice(0, 200)) : null;
  });
  /** what its search field looks through */
  ctx.actions.register("wikiIndex", () => {
    const w = wikiNow();
    return w ? w.index() : null;
  });
  ctx.events.on("game:career-loaded", () => (made = { key: "", state: null, wiki: null }));
  ctx.actions.register("player", (q) => ask("player", q && q.id));
  ctx.actions.register("team", (q) => ask("team", q && q.id));
};
