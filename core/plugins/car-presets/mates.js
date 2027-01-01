"use strict";

/**
 * What the player's team mates drive: a preset of yours for each of them, or one for the whole team (model.js "crew").
 *
 * On its way into a match a team mate's car passes the game's botCarFor (every kind of match does: career, series,
 * cups, ranked, matches with friends). There the preset goes over the car the game chose, and the car is locked so the
 * pro look the game draws just before the start does not take its place. What the match file cannot say (a topper, an
 * antenna, a decal of your own, exact colours) our plugin in Rocket League puts on by the player's name.
 */

const model = require("./model");

/** cars built longer apart than this belong to two matches */
const GAP_MS = 4000;

module.exports = function mates(ctx, api) {
  /** the looks of the match being built: name -> { name, also, code, wrap } */
  let looks = new Map();
  let last = 0;
  let timer = null;
  let told = 0; // how many looks the plugin has now
  /** every car of the match being built: name -> also. In the clubs' colours each of them is painted, both teams' */
  let everybody = new Map();

  const sideTeam = (state) => {
    try {
      const fx = (state.fixtures || []).find((f) => f && f.id === state.pendingMatch) || state.pendingMatch;
      const side = ctx.game.get("league", "userSideId");
      return fx && typeof fx === "object" && typeof side === "function" ? side(state, fx) : null;
    } catch (e) {
      return null;
    }
  };

  /**
   * The club's colours are on and this side wears the away ones: a team mate the game built in the club's main colours
   * wears them too, else one team would drive in two colours. Any other look (a pro's own) stays theirs.
   */
  function sameKit(car, state, player, team, club) {
    const old = car && car.type === "rlbot" && car.livery;
    if (!old || !Array.isArray(old.primary) || !api.isCareer(state) || !player || !api.kitNow) return;
    if (Number(team) === 1 || !(player.teamId === state.userTeamId || (club && club.id === sideTeam(state)))) return;
    const kit = api.kitNow(state);
    const worn = kit && kit.blue;
    if (!worn || !worn.away || !kit.primary.every((v, i) => Math.abs(v - Number(old.primary[i])) <= 2)) return;
    car.livery = { ...old, primary: worn.primary, secondary: worn.secondary };
    delete car.livery.teamColorId;
    delete car.livery.customColorId;
  }

  /** a number from 0 to 1 out of a text, the same every time */
  const dice = (text) => {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  /**
   * A stranger in ranked who drives what the user drives: because the user published the settings (legacy-pro-arc, the
   * influence) or because the club's decal sells (esports-shop). Pros keep their own look.
   */
  function fanPreset(state, player, data) {
    const f = (state.fixtures || []).find((x) => x && x.id === state.pendingMatch);
    if (!f || !f.rlcRanked || f.rlcRanked.boost || player.id == null || (state.players || []).some((p) => p && p.id === player.id)) return null;
    const ask = (id, fn) => {
      try {
        return ctx.services.has(id) ? Number(fn(ctx.services.get(id))) || 0 : 0;
      } catch (e) {
        return 0;
      }
    };
    const rate = Math.max(ask("career-sync", (s) => ((s.getInfluencePreset && s.getInfluencePreset(state)) || {}).rate), ask("esports-shop", (s) => s.seen(state)));
    if (!(rate > 0) || dice(`fan:${f.rlcRanked.id}:${player.name}`) >= Math.min(0.5, rate)) return null;
    return (data.presets || []).find((p) => p && p.id === data.active) || null;
  }

  /** the preset a player drives in a match on the user's side, or null */
  function presetFor(state, player, club) {
    if (!api.isCareer(state) || !player || player.id == null || player.id === state.userPlayerId) return null;
    const data = api.dataOf(state);
    if (!data) return null;
    const fan = fanPreset(state, player, data);
    if (fan) return fan;
    if (!data.crew) return null;
    // somebody the ranked search put beside you is no team mate; a road to the top has mates without a club
    const mine = player.teamId != null && player.teamId === state.userTeamId;
    if (!mine && !(club && player.teamId == null && club.id !== state.userTeamId && club.id === sideTeam(state))) return null;
    return model.crewPreset(data, player.id);
  }

  function dress(car, args) {
    const [player, team, , club] = args;
    const state = ctx.game.state();
    const now = Date.now();
    if (now - last > GAP_MS) {
      looks = new Map();
      everybody = new Map();
      if (api.building) api.building();
      if (told) soon(); // nobody may be left who drives a preset: the plugin forgets the last match's
    }
    last = now;
    if (car && typeof car === "object" && player) {
      everybody.set(String(car.name || player.name), String(player.name || ""));
      if (api.painted && api.painted()) soon();
    }
    sameKit(car, state, player, team, club);
    const preset = presetFor(state, player, club);
    if (!preset || !car || typeof car !== "object") return car;
    const cat = api.cat();
    if (!cat) return car;
    const side = Number(team) === 1 ? "orange" : "blue";
    const clubKit = ctx.settings.get("clubKit", state) === true;
    if (car.type === "rlbot") car.livery = model.crewLivery(car.livery, preset, { cat, side, clubKit, wrapFits: api.wrapFits });
    const { code, wrap, bare } = api.crewCode(preset, clubKit ? car.livery : null, car.livery && car.livery.carId, car.livery);
    looks.set(String(car.name || player.name), { name: String(car.name || ""), also: String(player.name || ""), code, wrap, ...(bare ? { bare } : {}) });
    soon();
    return car;
  }
  function soon() {
    clearTimeout(timer);
    timer = setTimeout(send, 250);
    if (timer.unref) timer.unref();
  }
  /** what everybody drives: the presets, and in the clubs' colours (main.js paintLook) the others' cars too */
  function list() {
    if (!api.painted || !api.painted()) return [...looks.values()];
    return [...everybody].map(([name, also]) => {
      const l = looks.get(name) || { name, also, code: "", wrap: null };
      return { ...l, ...api.paintLook(l) };
    });
  }
  function send() {
    const all = list();
    told = all.length;
    const state = ctx.game.state();
    api.send({ list: all }, state && state.pendingMatch != null && typeof state.pendingMatch !== "object" ? state.pendingMatch : null);
    if (looks.size) ctx.log.info(`your presets on ${looks.size} team mate(s): ${[...looks.values()].map((x) => x.also || x.name).join(", ")}`);
  }

  if (ctx.hooks.has("main:botCarFor")) {
    // before every other plugin's: the bots' plugin copies the car it gets for its own bots
    ctx.hooks.after("main:botCarFor", (car, args) => {
      try {
        return dress(car, args);
      } catch (e) {
        ctx.log.warn("a team mate's car stays as it was:", e);
        return car;
      }
    }, { priority: -50 });
  } else ctx.log.warn("main:botCarFor not found: team mates drive their own cars");

  /** the squad for the window: everybody of the club but you */
  function squad(state) {
    const team = (state.teams || []).find((t) => t && t.id === state.userTeamId);
    const ids = new Set((team && team.playerIds) || []);
    return (state.players || [])
      .filter((p) => p && ids.has(p.id) && p.id !== state.userPlayerId)
      .map((p) => ({ id: p.id, name: String(p.name || "?"), starter: ((team && team.lineup) || []).includes(p.id) }))
      .sort((a, b) => Number(b.starter) - Number(a.starter) || a.name.localeCompare(b.name));
  }

  /** the teams' colours changed after the cars were built: the plugin gets them again */
  const repaint = () => {
    if (everybody.size || told) soon();
  };

  return { presetFor, squad, dress, send, repaint, looks: () => (Date.now() - last < 30 * 60 * 1000 ? list() : []) };
};
