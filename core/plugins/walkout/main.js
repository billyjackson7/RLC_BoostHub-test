// @ts-check
"use strict";

/**
 * The intro before a grand final and the walkout music (main process, issue 108).
 *
 *  - The start of the match is never touched. When the game starts one that is a grand final ("game:match-starting"),
 *    the window gets what to show (ui.js) and shows it over the loading screen. The game's own word on how far it is
 *    (sendStatus) ends it: the moment the match stands, or when it does not come.
 *  - The scenes are the team's clips (plugin "clips"), as they lie on the disk: nothing is cut or written for this. On
 *    a slow PC their pictures are shown instead of the films.
 *  - The song is a file of the player's, from anywhere or from the folder of the menu music. Only its path is kept.
 *  - Not with friends in the party: the host's screen then says whom the match waits for.
 *
 * Other plugins: the service "walkout" ({ covers() }): the intro runs in the hub's own window right now, so Rocket
 * League stays behind it until the match is ready (keep-rl-open).
 */

const fs = require("fs");
const os = require("os");
const path = require("path");
const { fileURLToPath, pathToFileURL } = require("url");
const R = require("./rules");
const { qualityFor } = require("../clips/rules");
const { EXT, titleOf } = require("../menu-music/files");

/** the game has this long to say that a match is on after it was asked for one (ms) */
const COMES_MS = 4000;

module.exports = function activate(/** @type {any} */ ctx) {
  const log = ctx.log;
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const safe = (/** @type {Function} */ fn, /** @type {any} */ fallback) => {
    try {
      return fn();
    } catch (e) {
      return fallback;
    }
  };
  const fail = (/** @type {any} */ x) => ({ ok: false, error: ctx.t(x) });
  const service = (/** @type {string} */ name) => (ctx.services.has(name) ? ctx.services.get(name) : null);
  const league = (/** @type {string} */ name, /** @type {any[]} */ ...a) => safe(() => ctx.game.get("league", name)(...a), null);
  /** films only where recording them would run well too: while a match loads the PC has enough to do */
  const strong = qualityFor("auto", { threads: safe(() => os.cpus().length, 0), memGB: safe(() => os.totalmem() / 1024 ** 3, 0) }).id !== "low";

  // ------------------------------------------------------------------ the song

  /** @returns {{ title: string, url: string, there: boolean } | null} */
  function song() {
    const file = ctx.data.get().song;
    return typeof file === "string" && file ? { title: titleOf(file), url: pathToFileURL(file).href, there: fs.existsSync(file) } : null;
  }
  const folderSongs = () => safe(() => service("menu-music").files(), []) || [];
  function keep(/** @type {string | null} */ file) {
    ctx.data.get().song = file;
    ctx.data.save();
    ctx.ui.push("changed", {});
  }

  // ------------------------------------------------------------------ what the intro shows

  /** f: the final; null: a look at the intro from the menu */
  function plan(/** @type {any} */ state, /** @type {any} */ f) {
    const cup = f && f.rlcRoadCup;
    const us = f ? league("userSideId", state, f) ?? (f.awayId === state.userTeamId ? f.awayId : f.homeId) : state.userTeamId;
    const them = f ? (f.homeId === us ? f.awayId : f.homeId) : null;
    // (nations and the sides of the 1v1 and 2v2 are not in the career's list of clubs: the engine knows them)
    const team = (/** @type {any} */ id) => (state.teams || []).find((/** @type {any} */ t) => t && t.id === id) || league("teamById", state, id) || null;
    const side = (/** @type {any} */ id, /** @type {any} */ name) => (id == null || !(name || team(id)) ? null : { id, name: name || team(id).name || "" });
    const event = f && (cup ? cup.eventTitle : f.rlcEvent && f.rlcEvent.name ? f.rlcEvent.name : (state.events || []).find((/** @type {any} */ e) => e && f.eventId != null && e.id === f.eventId)?.name || league("eventNameOf", state, f));
    const mine = side(us, cup && cup.myTeam) || { id: null, name: "" };
    const line = (f && ((f.lineups && f.lineups[us]) || league("sideLineup", state, f))) || (team(us) || {}).playerIds || [];
    const all = safe(() => service("clips").list(), []) || [];
    const still = !strong;
    const list = R.scenes(all, { team: (team(us) || {}).name || mine.name, save: String(safe(() => ctx.game.get("main", "saveId"), "") || ""), event: event || "", still })
      .map((c) => ({ ...R.momentOf(c), title: c.name, player: c.player || "", match: c.match, score: c.score, thumb: c.thumb }))
      .filter((c) => c.src && fs.existsSync(fileURLToPath(c.src)));
    return {
      event: event || "",
      bestOf: f ? Number(f.bestOf) || 1 : 0,
      us: mine,
      them: side(them, cup && cup.oppTeam),
      players: line.slice(0, 3).map((/** @type {any} */ id) => (state.players || []).find((/** @type {any} */ p) => p && p.id === id)).filter(Boolean).map((/** @type {any} */ p) => ({ id: p.id, name: p.name, goals: (p.season && Number(p.season.goals)) || 0, games: (p.season && Number(p.season.games)) || 0 })),
      road: f ? R.road(state.fixtures, f, us).map((x) => ({ ...x, opp: (team(x.opp) || {}).name || "" })).filter((x) => x.opp) : [],
      scenes: list.length >= R.INTRO.min ? list : [],
      still,
      times: R.INTRO,
    };
  }

  // ------------------------------------------------------------------ from the start of the match until it stands

  /** @type {null | { id: number, at: number, covers: boolean, timer: any }} */
  let now = null;
  let count = 0;
  const partyIsHere = () => safe(() => service("coop").friends().some((/** @type {any} */ x) => x.inParty), false);

  function begin(/** @type {any} */ state, /** @type {any} */ fixtureId) {
    over("another match");
    const f = state && (state.fixtures || []).find((/** @type {any} */ x) => x && x.id === fixtureId);
    if (!canTell || !R.isGrandFinal(f) || partyIsHere()) return;
    const tune = ctx.settings.get("music") !== false ? song() : null;
    if (tune && !tune.there) log.warn("walkout: the song's file is gone");
    const music = tune && tune.there ? { url: tune.url, title: tune.title } : null;
    const intro = ctx.settings.get("intro") !== false ? plan(state, f) : null;
    if (!intro && !music) return;
    const mine = (now = { id: ++count, at: Date.now(), covers: false, timer: null });
    mine.timer = setInterval(() => {
      const age = Date.now() - mine.at;
      if (now === mine && (age > R.LONGEST_MS || (age > COMES_MS && !ctx.game.matchRunning()))) over(age > R.LONGEST_MS ? "long enough" : "no match");
    }, 1000);
    if (mine.timer.unref) mine.timer.unref();
    log.info(`walkout: a grand final loads: ${intro ? `${intro.scenes.length} scenes${intro.still ? " (pictures)" : ""}` : "no intro"}, ${music ? "with" : "no"} music`);
    ctx.ui.push("show", { id: mine.id, intro, music });
  }
  function over(/** @type {string} */ why) {
    if (!now) return;
    clearInterval(now.timer);
    log.info(`walkout: over after ${Math.round((Date.now() - now.at) / 1000)} s (${why})`);
    now = null;
    ctx.ui.push("over", {});
  }

  ctx.events.on("game:match-starting", (/** @type {any} */ e) => {
    try {
      begin((e && e.state) || ctx.game.state(), e && e.args ? e.args[0] : null);
    } catch (x) {
      log.error("walkout: the intro did not start:", x);
      over("an error");
    }
  });
  // without the game's word nobody could say when the match stands: then nothing is shown at all
  const canTell = ctx.hooks.has("main:sendStatus");
  if (canTell)
    ctx.hooks.before("main:sendStatus", (/** @type {any} */ phase, /** @type {any} */ _msg, /** @type {any} */ step) => {
      if (now && !R.loads(phase, step)) over(`${phase || "called off"}${step ? "/" + step : ""}`);
    });
  else log.warn("walkout: sendStatus not found in this game version: no intro before a final");
  ctx.events.on("bm:match-event", () => over("it is played"));
  ctx.events.on("game:career-closed", () => over("the career was closed"));
  ctx.events.on("game:match-finished", (/** @type {any} */ e) => e && e.ok === false && over("it failed"));

  // ------------------------------------------------------------------ what the window asks

  const act = (/** @type {string} */ name, /** @type {Function} */ fn) => ctx.actions.register(name, (/** @type {any} */ p) => fn(p || {}), { duringMatch: true });
  act("view", () => {
    const s = song();
    return {
      ok: true,
      intro: ctx.settings.get("intro") !== false,
      music: ctx.settings.get("music") !== false,
      volume: Number(ctx.settings.get("volume")),
      song: s && { title: s.title, there: s.there },
      songs: folderSongs().map((/** @type {any} */ x) => ({ id: x.id, title: x.title })),
      kinds: [...EXT].map((x) => x.slice(1).toUpperCase()),
    };
  });
  act("set", (/** @type {any} */ p) => {
    for (const k of ["intro", "music"]) if (typeof p[k] === "boolean") ctx.settings.set(k, p[k]);
    if (Number.isFinite(p.volume)) ctx.settings.set("volume", Math.max(0, Math.min(100, Math.round(p.volume))));
    return { ok: true };
  });
  /** id: a song of the menu music's folder; without one the player picks a file */
  act("choose", async (/** @type {any} */ p) => {
    if (p.id != null) {
      const x = folderSongs().find((/** @type {any} */ y) => y.id === p.id);
      if (!x) return fail(L("Diese Datei gibt es nicht mehr.", "This file is gone."));
      keep(x.file);
      return { ok: true, title: titleOf(x.file) };
    }
    const electron = safe(() => require("electron"), null);
    if (!electron || !electron.dialog) return fail(L("Das geht nur im Hub.", "This only works in the hub."));
    const win = ctx.game.get("main", "win");
    const o = { title: ctx.t(L("Einlaufmusik wählen", "Choose the walkout music")), properties: ["openFile"], filters: [{ name: "Audio", extensions: [...EXT].map((x) => x.slice(1)) }] };
    const r = await (win && !win.isDestroyed() ? electron.dialog.showOpenDialog(win, o) : electron.dialog.showOpenDialog(o));
    const file = r && !r.canceled && r.filePaths ? r.filePaths[0] : null;
    if (!file) return { ok: true };
    if (!EXT.has(path.extname(file).toLowerCase())) return fail(L("Das ist keine Musikdatei.", "This is no music file."));
    keep(file);
    return { ok: true, title: titleOf(file), toast: ctx.t(L("Einlaufmusik: {name}", "Walkout music: {name}"), { name: titleOf(file) }) };
  });
  act("clear", () => (keep(null), { ok: true }));
  act("preview", () => {
    const s = song();
    const why = !s ? L("Wähle zuerst eine Datei.", "Choose a file first.") : !s.there ? L("Die Datei wurde verschoben oder gelöscht.", "The file was moved or deleted.") : null;
    if (why || !s) return { ...fail(why), toast: ctx.t(why) };
    ctx.ui.push("preview", { url: s.url, title: s.title });
    return { ok: true };
  });
  /** the intro as it would be now, for a look from the menu */
  act("sample", () => {
    const state = ctx.game.state();
    if (!state) return fail(L("Öffne zuerst eine Karriere.", "Open a career first."));
    if (now || ctx.game.matchRunning()) return fail(L("Nicht während einer Partie.", "Not during a match."));
    const s = ctx.settings.get("music") !== false ? song() : null;
    return { ok: true, show: { id: 0, intro: plan(state, null), music: s && s.there ? { url: s.url, title: s.title } : null } };
  });
  /** covers: it runs in the hub's own window, over which Rocket League must not come yet */
  act("began", (/** @type {any} */ p) => {
    if (now && now.id === p.id) now.covers = p.covers === true;
    return { ok: true };
  });
  /** it ran through or was skipped while the match still loads */
  act("done", (/** @type {any} */ p) => {
    if (!now || now.id !== p.id || !now.covers) return { ok: true };
    now.covers = false;
    const rl = service("rl-window");
    if (rl && typeof rl.toGame === "function") rl.toGame("the intro is over");
    return { ok: true };
  });

  ctx.services.provide("walkout", { covers: () => !!(now && now.covers) });

  return { deactivate: () => over("switched off") };
};
