"use strict";

/**
 * The recorded seasons in the game's own World editor. A world of the game is a file with the year of its rosters and
 * what was changed over them; the game knows 2026 and 2027. Here the years before are added, out of the records: the
 * editor, the check, the pictures, the file to share and the list of worlds stay the game's, there is no second kind.
 *
 *   rosterYear   2025, 2024, 2023, 2022, 2021 (Season X), 2020 (Season 9), and where a year had two seasons the season
 *                behind the point: 2017.3 and 2017.4. (2026 and 2027 are the game's own rosters, as they always were.)
 *
 * A career that starts in such a world is made by start.js; from there on the squads go their own way (rosters.js).
 */

const R = require("./records");
const pictures = require("./pictures");
const { REGION, REGION_ORDER } = require("./squads");
const { yearOf } = require("../career-setup/start-flow");

/** from here on the rosters are the game's own */
const TODAY = 2026;

let codes = null;
/** the years with a recorded season: number -> season, oldest first */
function years() {
  if (codes) return codes;
  const by = new Map();
  for (const era of R.read().eras) {
    const y = yearOf(era);
    if (y < TODAY) by.set(y, [...(by.get(y) || []), era]);
  }
  codes = new Map([...by].flatMap(([y, list]) => list.map((era) => [list.length > 1 ? Math.round(y * 10 + Number(era.key)) / 10 : y, era])));
  return codes;
}
const eraOf = (code) => years().get(Number(code)) || null;
const codeOf = (key) => ([...years()].find(([, era]) => era.key === String(key)) || [null])[0];
/** a year as people say it: "2024", "2017 Season 3" */
const label = (code) => (Number.isInteger(Number(code)) ? String(code) : `${Math.floor(code)} ${eraOf(code) ? eraOf(code).label : ""}`.trim());

/** the clubs of a season that had a line-up when it began */
const clubsOf = (era) => era.clubs.filter((c) => c.by[0] && c.by[0][0] === 0);
const strengthOf = (era, c) => Math.round(c.by[0][1].reduce((n, id) => n + era.ratings[id], 0) / 3);

/**
 * A season as the league the game makes a career from: its regions with their clubs, strongest first. names: the name a
 * club has in it -> the club on record (two clubs of a season may have one name; they are told apart by their region).
 * @param {any} era @param {(c: any) => string[]} [idsOf] who is at a club, when it is not the line-up of the time
 */
function leagueOf(era, idsOf) {
  const data = R.read();
  const all = clubsOf(era);
  const names = new Map();
  for (const c of all) {
    const two = `${c.name} (${(REGION[c.region] || [0, c.region])[1]})`;
    names.set(!names.has(c.name) ? c.name : !names.has(two) ? two : `${c.name} [${c.key}]`, c);
  }
  const nameOf = new Map([...names].map(([n, c]) => [c, n]));
  const people = new Map(all.map((c) => [c, (idsOf ? idsOf(c) : c.by[0].slice(1).flat().slice(0, 4)).map((id) => R.person(id, era.season))]));
  const strong = (c) => people.get(c).slice(0, 3).reduce((n, p) => n + p.rating, 0);
  const regions = REGION_ORDER.filter((r) => all.some((c) => c.region === r)).map((id) => ({
    id,
    name: (REGION[id] || [id])[0],
    short: (REGION[id] || [0, id.toUpperCase()])[1],
    teams: all
      .filter((c) => c.region === id)
      .sort((a, b) => strong(b) - strong(a))
      .map((c, i) => ({
        name: nameOf.get(c),
        abbrev: data.looks[c.key].tag,
        colors: data.looks[c.key].colors,
        seed: i + 1,
        custom: true,
        logo: null,
        strength: Math.round(strong(c) / 3),
        players: people.get(c).map((p) => ({ name: p.name, nation: p.nation, rating: p.rating, age: p.age, potential: p.potential, custom: true, historyKey: p.key })),
      })),
  }));
  return { names, nameOf, regions };
}

const made = new Map();
/** the league of a year as the game's World editor reads one (kept: the records never change), null for the game's years */
function baseOf(code) {
  const era = eraOf(code);
  if (!era) return null;
  if (!made.has(era.key)) {
    const { names, regions } = leagueOf(era);
    // who was around that season without a club when it began: the free agents of this world
    const at = new Set(regions.flatMap((r) => r.teams.flatMap((t) => t.players.map((p) => p.historyKey))));
    const free = Object.keys(era.ratings).filter((id) => !at.has(id)).map((id) => R.person(id, era.season)).sort((a, b) => b.rating - a.rating);
    const entry = (p) => ({ name: p.name, nation: p.nation, rating: p.rating, age: p.age, potential: p.potential, custom: true, historyKey: p.key });
    made.set(era.key, {
      era,
      names,
      // (World plus knows by rlcPast that this is no league of today: it leaves it alone)
      real: { season: 2027, rlcPast: Number(code), regions },
      market: { built: null, players: free.map((p) => ({ handle: p.name, age: p.age, nation: p.nation, rating: p.rating, past: entry(p) })) },
    });
  }
  return made.get(era.key);
}

/** the small letters and digits of a name, the way the game compares them in a world */
const nameKey = (s) => String(s || "").normalize("NFKD").toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The lists of the editor for a year: the same the game makes for its own.
 * @param {any} base @param {{ stars: (strength: number) => number, photo: (key: string) => any }} game
 */
function editorBase(base, game) {
  const data = R.read();
  return base.real.regions.map((r) => ({
    id: r.id,
    name: r.name,
    short: r.short,
    teams: r.teams.map((t) => {
      const c = base.names.get(t.name);
      return { name: t.name, logo: pictures.crest(c.name, data.looks[c.key], base.era.key), colors: t.colors, abbrev: t.abbrev, strength: t.strength, stars: game.stars(t.strength), players: t.players.map((p) => ({ ref: `r:${t.name}|${p.name}`, ...card(p, game) })) };
    }),
  }));
}
function card(p, game) {
  const key = pictures.photo(p.name, p.nation);
  const face = key ? game.photo(key) : null;
  return { name: p.name, age: p.age || null, nation: p.nation || null, rating: p.rating, face: face ? face.src : null, x: face ? face.x : 50, y: face ? face.y : 34 };
}
/** ... and its free agents @param {any} base @param {any} game */
function editorFree(base, game) {
  const at = new Set(base.real.regions.flatMap((r) => r.teams.flatMap((t) => t.players.map((p) => nameKey(p.name)))));
  const seen = new Set();
  return base.market.players
    .filter((p) => !at.has(nameKey(p.handle)) && !seen.has(nameKey(p.handle)) && seen.add(nameKey(p.handle)))
    .map((p) => ({ ref: "f:" + p.handle, freeAgent: true, ...card(p.past, game) }));
}

/** after the game applied a world: a free agent of the time in a squad is his own entry again */
function finish(out) {
  for (const r of out.regions || []) for (const t of r.teams || []) t.players = (t.players || []).map((p) => (p && p.marketSource && p.marketSource.past ? { ...p.marketSource.past } : p));
  return out;
}

/**
 * Put the years into the game's World editor. Everything for 2026 and 2027 goes through untouched.
 * @param {any} ctx @param {{ own: Function, drawing: () => void }} deps
 */
function attach(ctx, deps) {
  const PARTS = ["main:pickRosterYear", "main:realFor", "main:worldEditorBase", "main:worldEditorFreeAgents", "main:worldContext", "world:rosterYearOf", "world:applyWorld"];
  const missing = PARTS.filter((id) => !ctx.hooks.has(id));
  if (missing.length) {
    ctx.log.warn(`the game's World editor has changed (${missing.join(", ")}): worlds for its own years only`);
    return false;
  }
  // (the innermost: what World plus and the attributes do with a world comes after this)
  const o = { anyCareer: true, priority: -50 };
  const main = (name) => ctx.game.get("main", name);
  const league = (name) => ctx.game.get("league", name);
  const game = {
    stars: (n) => league("clubStars")(n),
    photo: (key) => {
      const all = main("playerPhotos");
      const x = typeof all === "function" ? (all() || {})[key] : null;
      return x ? { src: "players/" + x.file, x: x.x, y: x.y } : null;
    },
  };
  ctx.hooks.around("main:pickRosterYear", (next, y, ...a) => (eraOf(y) ? Number(y) : next(y, ...a)), o);
  ctx.hooks.around("world:rosterYearOf", (next, w, ...a) => (w && eraOf(w.rosterYear) ? Number(w.rosterYear) : next(w, ...a)), o);
  ctx.hooks.around("main:realFor", (next, y, ...a) => (eraOf(y) ? baseOf(y).real : next(y, ...a)), o);
  ctx.hooks.around("main:worldEditorBase", (next, y, ...a) => {
    if (!eraOf(y)) return next(y, ...a);
    deps.drawing();
    return editorBase(baseOf(y), game);
  }, o);
  ctx.hooks.around("main:worldEditorFreeAgents", (next, y, ...a) => (eraOf(y) ? editorFree(baseOf(y), game) : next(y, ...a)), o);
  ctx.hooks.around("main:worldContext", (next, w, ...a) => {
    const c = next(w, ...a);
    const b = w && baseOf(w.rosterYear);
    if (!b) return c;
    // (only the names of that season are taken, not today's)
    const reserved = new Set([...b.real.regions.flatMap((r) => r.teams.flatMap((t) => t.players.map((p) => p.name))), ...b.market.players.map((p) => p.handle)].map(nameKey));
    return { ...c, base: b.real, bases: { ...c.bases, [Number(w.rosterYear)]: b.real }, market: b.market, reserved, fixedAbbrevs: {} };
  }, o);
  ctx.hooks.around("world:applyWorld", (next, real, ...a) => (real && real.rlcPast ? finish(next(real, ...a)) : next(real, ...a)), o);
  return true;
}

/**
 * A saved world, checked and applied: { code, era, names, real, art, name }, or { error } in the game's own words.
 * @param {any} ctx @param {string} id
 */
function open(ctx, id) {
  const store = ctx.game.get("main", "worlds")();
  const raw = store.read(String(id || ""));
  const base = raw && baseOf(raw.rosterYear);
  if (!base) return { error: { de: "Diese Welt gibt es nicht mehr.", en: "That world is gone." } };
  const rules = ctx.game.get("main", "worldRules");
  const context = ctx.game.get("main", "worldContext");
  const { world, errors } = rules.checkWorld(raw, context(raw));
  if (errors.length) return { error: { de: errors[0], en: errors[0] } };
  store.materialize(world.art);
  return { code: Number(raw.rosterYear), era: base.era, names: base.names, real: rules.applyWorld(base.real, world, base.market), art: world.art || {}, name: world.name };
}

module.exports = { years, eraOf, codeOf, label, clubsOf, strengthOf, leagueOf, baseOf, editorBase, editorFree, finish, attach, open, nameKey, TODAY };
