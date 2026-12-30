// @ts-check
"use strict";

/**
 * The step into the next season. The game goes through every player and club there and takes for granted that each of them
 * is whole; one that is not, and it breaks off in the middle: "The next season could not be started" (Ripss, issue 201).
 * What it had done by then stayed: every further press made all players a year older.
 *
 *   before   whatever is missing is put right, and what earlier presses left behind is taken back
 *   on error the career is again what it was before the press
 */

const STATS = { games: 0, goals: 0, assists: 0, saves: 0, shots: 0, mvps: 0, wins: 0, losses: 0 };
const isObj = (/** @type {any} */ x) => !!x && typeof x === "object" && !Array.isArray(x);
const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);

/** what every player of the game has; only what is missing is put in @param {any} state @returns {number} how many were not whole */
function mendPlayers(state) {
  let n = 0;
  for (const p of list(state && state.players)) {
    if (!isObj(p)) continue;
    let bad = false;
    for (const k of ["season", "career"]) {
      if (!isObj(p[k])) (p[k] = { ...STATS }), (bad = true);
      else for (const s of Object.keys(STATS)) if (typeof p[k][s] !== "number" || !Number.isFinite(p[k][s])) (p[k][s] = 0), (bad = true);
    }
    const rest = { form: 0, contractSeasons: 0, morale: 72, moraleStage: "happy", wantsOut: false, refusing: false, benchedRun: 0, absence: null, ratingExact: p.rating, peakAge: 24, followers: 0, wage: 0 };
    for (const [k, v] of Object.entries(rest)) if (p[k] === undefined) (p[k] = v), (bad = true);
    if (bad) n++;
  }
  return n;
}

/**
 * A turn that broke off: the season's page in the archive is there already, with everybody's age and numbers as they were.
 * @param {any} state @returns {number} how many players were taken back
 */
function takeBack(state) {
  const at = list(state.seasonHistory).findIndex((h) => h && h.season === state.season);
  if (at < 0) return 0;
  const was = new Map(list(state.seasonHistory[at].players).map((p) => [p.id, p]));
  let n = 0;
  for (const p of list(state.players)) {
    const o = p && was.get(p.id);
    if (!o || !(p.age > o.age)) continue;
    p.age = o.age;
    // the season's numbers were added to the career and wiped
    if (isObj(o.season) && isObj(p.season) && isObj(p.career) && !p.season.games && o.season.games) {
      for (const k of Object.keys(o.season)) p.career[k] = Math.max(0, (Number(p.career[k]) || 0) - (Number(o.season[k]) || 0));
      p.season = { ...o.season };
    }
    n++;
  }
  if (n) state.seasonHistory.splice(at, 1); // (the turn makes it anew)
  return n;
}

/** clubs that are gone: nobody plays there, and nobody is champion any more @param {any} state @param {(s: any, id: any) => any} teamById */
function mendClubs(state, teamById) {
  let n = 0;
  for (const p of list(state.players)) {
    if (!p || p.retired || !(p.teamId >= 0) || teamById(state, p.teamId)) continue;
    p.teamId = -1;
    n++;
  }
  for (const e of list(state.events)) {
    if (!e || e.kind !== "worlds" || e.championId == null || teamById(state, e.championId)) continue;
    e.championId = null;
    n++;
  }
  for (const k of ["offersIn", "offersOut"]) if (!Array.isArray(state[k])) (state[k] = []), n++;
  return n;
}

/** @param {any} k the kernel @param {(name: string) => any} league a function of the engine, as it is now @param {any} log */
function guardSeasonTurn(k, league, log) {
  k.events.on("game:career-loaded", (/** @type {any} */ ev) => {
    try {
      const n = mendPlayers(ev && ev.state);
      if (n) log.info(`career: ${n} player(s) had no numbers of their own, put right`);
    } catch (e) {
      log.warn("mending the players:", e);
    }
  });
  if (typeof league("teamById") !== "function" || !k.ensureHook("league:startNextSeason")) return false;
  const canStandIn = k.ensureHook("league:teamById");
  /** a player without a club, while his season turns. Only for that moment: the game asks for a club all the time @param {any} career */
  const standIn = (career) =>
    k.hooks.around("league:teamById", "core", (/** @type {Function} */ next, /** @type {any} */ state, /** @type {any} */ id, /** @type {any[]} */ ...rest) => {
      const team = next(state, id, ...rest);
      if (team || state !== career || id !== state.userTeamId) return team;
      return { id, name: "", region: state.userRegion, playerIds: [], lineup: [], budget: 0, wageBudget: 0, followers: 0 };
    }, { priority: -1e6 });
  // outermost: the plugins' own work around the new season is taken back with it
  k.hooks.around("league:startNextSeason", "core", (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
    const state = args[0];
    if (!isObj(state) || !Array.isArray(state.players)) return next(...args);
    try {
      const back = takeBack(state);
      const people = mendPlayers(state);
      const clubs = mendClubs(state, league("teamById"));
      if (back || people || clubs) log.info(`next season: put right before it begins: ${back} player(s) taken back after a start that failed, ${people} without numbers, ${clubs} of a club that is gone`);
    } catch (e) {
      log.warn("next season: putting the career right:", e);
    }
    const before = JSON.stringify(state);
    // a player without a club at the season's end: the game writes to his club about its new budget and finds none
    // (only a player: a manager without one gets the game's error, its turn would never end)
    const isPlayer = league("isPlayerCareer");
    const nobody = typeof isPlayer === "function" && isPlayer(state) && !league("teamById")(state, state.userTeamId);
    const mails = new Set(list(state.inbox));
    const off = nobody && canStandIn ? standIn(state) : null;
    try {
      const out = next(...args);
      if (off && Array.isArray(state.inbox)) state.inbox = state.inbox.filter((/** @type {any} */ m) => mails.has(m) || !m || m.type !== "board");
      return out;
    } catch (e) {
      const from = state.season;
      for (const key of Object.keys(state)) delete state[key];
      Object.assign(state, JSON.parse(before));
      log.error(`next season: season ${from} -> ${from + 1} could not be made, the career is as it was:`, e);
      throw e;
    } finally {
      if (off) off();
    }
  }, { priority: 1e7 });
  return true;
}

module.exports = { guardSeasonTurn, mendPlayers, mendClubs, takeBack };
