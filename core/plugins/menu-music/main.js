// @ts-check
"use strict";

/**
 * Menu music (main part): finds the player's music folder (<RL Career Core>\music, next to data\), lists its
 * files for the window and opens it. Nothing is shipped or downloaded. Or, when the player chose it, the remote control for
 * their Spotify app (spotify/remote.js).
 */

const fs = require("fs");
const path = require("path");
const F = require("./files");
const { createRemote } = require("./spotify/remote");

module.exports = function activate(ctx) {
  // the install (Documents\RL Career Core): the game sits in game\, its resources two folders below; without them
  // (a test) the data folder's grandparent (data\rlc-core\plugins\menu-music)
  const root = () => (process.resourcesPath ? path.resolve(process.resourcesPath, "..", "..") : path.resolve(ctx.filesDir, "..", "..", "..", ".."));
  const folder = () => {
    const dir = path.join(root(), "music");
    try {
      fs.mkdirSync(path.join(dir, F.GOALS), { recursive: true });
    } catch (e) {
      ctx.log.warn(`music folder: ${e.message}`);
    }
    return dir;
  };

  ctx.actions.register("list", () => {
    const dir = folder();
    // the song that plays after goals does not come up between the others, when it lies among them (goal-music says so)
    let goal = null;
    try {
      goal = ctx.services && ctx.services.has("goal-music") ? ctx.services.get("goal-music").notInMenu() : null;
    } catch (e) {
      ctx.log.warn(`the goal song: ${e.message}`);
    }
    const same = (/** @type {string} */ f) => !!goal && path.resolve(dir, f).toLowerCase() === path.resolve(goal).toLowerCase();
    return { dir, tracks: F.list(dir).filter((x) => !same(x.file)) };
  }, { duringMatch: true });

  /** is a match being played (the window pauses then) */
  ctx.actions.register("status", () => ({ match: !!ctx.game.matchRunning() }), { duringMatch: true });

  // ------------------------------------------------------------------ Spotify

  const spotify = createRemote({ log: ctx.log, changed: () => ctx.ui.push("spotify", {}) });
  const chosen = () => ctx.settings.get("source") === "spotify";
  /** on the pitch: in a match of the career, or in one without a fixture here (a friend's career, online) */
  const playing = () => !!ctx.game.matchRunning() || !!(ctx.rl && /^(offline-match|online)$/.test(ctx.rl.where || ""));
  let holds = false;
  const rules = () => spotify.rules({ match: playing(), mode: String(ctx.settings.get("spotifyMatch") || "play"), held: holds });
  /** @type {any} */ let watch = null;
  function follow() {
    clearInterval(watch);
    watch = null;
    if (!chosen()) return spotify.stop({ pause: true });
    rules();
    spotify.start();
    watch = setInterval(rules, 2000); // two values looked up, and only while Spotify is chosen
    if (watch && watch.unref) watch.unref();
  }
  if (ctx.settings.onChange) ctx.settings.onChange(follow);
  follow();

  ctx.actions.register("spotify", (/** @type {any} */ p) => {
    return spotify.view(p && p.have);
  }, { duringMatch: true });
  ctx.actions.register("spotifyPress", (/** @type {any} */ p) => {
    if (p && typeof p.volume === "number") return { ok: spotify.volume(p.volume) };
    const what = String((p && p.what) || "");
    if (what === "connect") return follow(), { ok: true };
    const ok = spotify.press(what);
    // Spotify's window opens over Rocket League: a player whose menu is in there goes on where they were
    if (ok && what === "open" && ctx.menu && ctx.menu.inGame && ctx.rl.running && ctx.services.has("rl-window")) ctx.services.get("rl-window").front("Spotify opens");
    return { ok };
  }, { duringMatch: true });
  /** something of BoostHub's own is to be heard (walkout music, a preview): Spotify is quieter until then */
  ctx.actions.register("spotifyHeld", (/** @type {any} */ p) => {
    holds = !!(p && p.on);
    if (chosen()) rules();
    return { ok: true };
  }, { duringMatch: true });

  ctx.actions.register("openFolder", () => {
    const dir = folder();
    let shell = null;
    try {
      shell = require("electron").shell;
    } catch (e) {
      shell = null;
    }
    if (shell) shell.openPath(dir);
    return { ok: !!shell, dir, toast: { de: `Musikordner: ${dir}`, en: `Music folder: ${dir}` } };
  }, { duringMatch: true });

  // the player's songs for other plugins (a montage's music): { id, title, file } with the whole path
  if (ctx.services && typeof ctx.services.provide === "function")
    ctx.services.provide("menu-music", {
      files: () => {
        const dir = folder();
        return F.list(dir).map((x) => ({ id: x.file, title: x.title, file: path.join(dir, x.file) }));
      },
      /** the songs for goals, in a folder of their own */
      goalDir: () => path.join(folder(), F.GOALS),
      goalFiles: () => {
        const dir = path.join(folder(), F.GOALS);
        return F.list(dir).map((x) => ({ id: path.join(F.GOALS, x.file), title: x.title, file: path.join(dir, x.file) }));
      },
    });

  return { deactivate: () => (clearInterval(watch), spotify.stop()) };
};
