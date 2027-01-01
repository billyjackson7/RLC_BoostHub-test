"use strict";

/**
 * A new historical career: what the start page offers, and the career itself. The game makes the league out of the clubs
 * and players on record (its own generateLeague), then the season engine (season.js) begins the season.
 */

const R = require("./records");
const pictures = require("./pictures");
const { REGION_ORDER, lineupFrom } = require("./squads");
const { clubsOf, strengthOf, leagueOf, nameKey } = require("./worlds");
const { PRESEASON } = require("./season");
const { draft } = require("./rosters");
const { addDays } = require("../ewc/engine").dates;

/** the seasons a career can start in */
function seasons() {
  return R.read().eras.map((era) => {
    const open = new Set(era.events.map((e) => e.region));
    const regions = new Set(clubsOf(era).map((c) => c.region));
    const worlds = era.events.find((e) => e.kind === "worlds" && e.region === "world" && e.won);
    return { key: era.key, season: era.season, champion: worlds ? worlds.won[0] : null, label: era.label, start: era.start, end: era.end, events: era.events.length, rivals: era.events.some((e) => e.div === "rlrs"), regions: REGION_ORDER.filter((r) => open.has(r) && regions.has(r)) };
  });
}

/** the clubs of a region, the big ones first @param {any} [world] as they are in a world of the user's (worlds.js open) */
function clubs(eraKey, region, world) {
  const data = R.read();
  const era = data.eras.find((e) => e.key === eraKey);
  if (!era) throw new Error(`unknown season ${eraKey}`);
  const league = era.events.some((e) => e.key === `${region}/league`);
  if (world)
    return ((world.real.regions.find((r) => r.id === region) || {}).teams || [])
      .map((t) => {
        const c = world.names.get(t.origName || t.name);
        const own = !!t.origName;
        return {
          key: c.key,
          name: own ? t.name : c.name,
          tag: t.abbrev,
          colors: t.colors,
          logo: t.logo || pictures.crest(own ? t.name : c.name, { tag: t.abbrev, colors: t.colors }, era.key),
          strength: Math.round(t.players.slice(0, 3).reduce((n, p) => n + p.rating, 0) / Math.max(1, Math.min(3, t.players.length))),
          qualifier: c.level === 0 || (league && c.level < 2),
          players: t.players.map((p) => ({ name: p.name, nation: p.nation, rating: p.rating, age: p.age })),
        };
      })
      .sort((a, b) => Number(a.qualifier) - Number(b.qualifier) || b.strength - a.strength || a.name.localeCompare(b.name));
  return clubsOf(era)
    .filter((c) => c.region === region)
    .map((c) => {
      const look = data.looks[c.key];
      return {
        key: c.key,
        name: c.name,
        tag: look.tag,
        colors: look.colors,
        logo: pictures.crest(c.name, look, era.key),
        strength: strengthOf(era, c),
        qualifier: c.level === 0 || (league && c.level < 2),
        players: c.by[0]
          .slice(1)
          .flat()
          .map((id) => R.person(id, era.season))
          .map((p) => ({ name: p.name, nation: p.nation, rating: p.rating, age: p.age })),
      };
    })
    .sort((a, b) => Number(a.qualifier) - Number(b.qualifier) || b.strength - a.strength || a.name.localeCompare(b.name));
}

/** Road to Pro begins without a club: the career is made at the region's weakest one and leaves it at once (road-to-pro) */
function weakest(eraKey, region, world) {
  const list = clubs(eraKey, region, world).filter((c) => c.players.length >= 3);
  return list.length ? list.reduce((a, b) => (b.strength < a.strength ? b : a)).key : null;
}

/** how much stronger or weaker than on record somebody is in a world, for every season to come: { <player>: +7 } */
function shifts(world, era) {
  const out = {};
  const set = world.real.rlcOverall || {};
  const all = [...leagueOf(era).regions.flatMap((r) => r.teams.flatMap((t) => t.players)), ...Object.keys(era.ratings).map((id) => ({ historyKey: id, name: R.person(id, era.season).name }))];
  for (const p of all) {
    const n = Object.hasOwn(set, nameKey(p.name)) ? set[nameKey(p.name)] : null;
    if (n != null && n !== era.ratings[p.historyKey]) out[p.historyKey] = n - era.ratings[p.historyKey];
  }
  return out;
}

/**
 * @param {{ generateLeague: Function, makeRand: Function, begin: (state: any) => void, ensureObjectives: Function }} game
 * @param {any} q what the start page sent (main.js clean)
 */
function build(game, q) {
  const drafted = q.rosters === "draft" ? draft(q.era, { club: q.club, seed: q.draftSeed, picks: q.picks, auto: true, makeRand: game.makeRand }).squads : null;
  const data = R.read();
  const era = data.eras.find((e) => e.key === q.era);
  if (!era) throw new Error(`unknown season ${q.era}`);
  const all = clubsOf(era);
  const picked = all.find((c) => c.key === q.club);
  if (!picked) throw new Error(`unknown club ${q.club}`);
  const player = q.mode === "player";
  // the league of the time, or the user's own world of that season (q.world: worlds.js open)
  const own = q.world || null;
  const { names, nameOf, regions } = own ? { names: own.names, nameOf: new Map([...own.names].map(([n, c]) => [c, n])), regions: own.real.regions } : leagueOf(era, drafted ? (c) => drafted.get(c.key) || [] : undefined);
  const raws = new Map(regions.flatMap((r) => r.teams).map((t) => [t.name, t]));
  const mineRaw = [...raws.values()].find((t) => (t.origName || t.name) === nameOf.get(picked));
  const preset = q.seriesLength && q.seriesLength !== "historical" ? q.seriesLength : null;
  const state = game.generateLeague(
    {
      historical: true, // World plus leaves this world alone
      leagueName: "RLCS History",
      teamName: mineRaw.name,
      playerName: player ? q.playerName || "You" : q.playerName || "Manager",
      playerNation: q.playerNation || null,
      playerRating: player ? q.playerRating : null,
      playerAge: player && q.playerAge ? q.playerAge : null,
      mode: player ? "player" : undefined,
      // (without the clubs' strength: the game gives every club of these seasons the same money to begin with)
      real: { season: 2027, regions: regions.map((r) => ({ id: r.id, name: r.id, short: r.id.toUpperCase(), teams: r.teams.map(({ strength, ...t }) => t) })), ...(own ? { customFreeAgents: own.real.customFreeAgents || [] } : {}) },
      difficulty: q.difficulty || "professional",
      seriesLength: preset || undefined,
      botSystem: q.botSystem || "switching",
      calendar: "rlcs",
      economy: "real",
      startDate: addDays(era.start, -PRESEASON),
    },
    game.makeRand(Number(era.start.replaceAll("-", "")) + Number(q.seed || 0))
  );

  // the game's clubs and players get their names on record; the squad filler it made up goes
  const byId = new Map(state.players.map((p) => [p.id, p]));
  /** who of the world a player of the game is: somebody on record, or one the user made */
  const known = (p, r) => {
    if (r.historyKey) Object.assign(p, { historyKey: r.historyKey, historyBaseline: r.rating, historyName: r.name });
    else p.historyOwn = r.customId;
  };
  for (const t of state.teams) {
    const raw = raws.get(t.name);
    const c = raw && names.get(raw.origName || raw.name);
    if (!c) continue;
    t.historyKey = c.key;
    t.historyName = c.name;
    if (raw.origName) t.historyOwn = 1; // the user's club in this one's place: it keeps its name, and goes on when the real one stops
    else t.name = c.name;
    const made = t.playerIds.map((id) => byId.get(id)).filter((p) => p && !p.isUser);
    for (const r of raw.players) {
      const p = made.find((x) => x.name === r.name && !x.historyKey && !x.historyOwn);
      if (p) known(p, r);
    }
  }
  for (const r of (own && own.real.customFreeAgents) || []) {
    const p = state.players.find((x) => x.name === r.name && x.freeAgent && !x.historyOwn);
    if (p) known(p, r);
  }
  state.players = state.players.filter((p) => p.isUser || p.historyKey || p.historyOwn);
  const left = new Set(state.players.map((p) => p.id));
  for (const t of state.teams) {
    t.playerIds = t.playerIds.filter((id) => left.has(id));
    t.lineup = lineupFrom(t.lineup.filter((id) => left.has(id)), t.playerIds);
  }
  state.teams = state.teams.filter((t) => t.historyKey);
  state.nextId = Math.max(state.nextId, ...state.players.map((p) => p.id + 1));
  state.fixtures = [];
  state.events = [];
  delete state.intl;
  delete state.duels;
  state.lastResultSeq = 0;
  // (the game draws its World Cup with every new career; a recorded season has none)
  if (Array.isArray(state.news)) state.news = state.news.filter((n) => !n || n.wcId == null);
  state.world = { name: "RLCS History" };
  state.season = era.season;
  state.currentDate = state.startDate;
  state.historical = { version: 2, inactive: [], marked: 1 };
  // (in a world of the user's the squads stay as he made them and go on from there)
  if (own) Object.assign(state.historical, { rosters: "free", world: own.name, shift: shifts(own, era) });
  else if (q.rosters === "free" || q.rosters === "draft") state.historical.rosters = q.rosters;
  if (preset) state.historical.useSeriesPreset = true;
  if (q.eraBots) state.historical.eraBots = true;
  game.begin(state);
  const mine = state.teams.find((t) => t.id === state.userTeamId);
  if (!mine || mine.historyKey !== picked.key) throw new Error("the career did not start at the picked club");
  if (player) {
    delete state.objectives;
    game.ensureObjectives(state);
  }
  return { state, club: mine.name, label: era.label };
}

module.exports = { seasons, clubs, weakest, build };
