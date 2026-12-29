// @ts-check
"use strict";

/**
 * Performance: one graphics level for everything (low, medium, high, maximum: the lower, the more pictures a second), and each part of it on its own.
 *
 *  - The levels write the settings of the plugins they belong to ("ingame", "car-presets", "clips", the core's performance mode).
 *    What was set before is kept and comes back with "max". A part changed by hand makes the level "own".
 *  - Rocket League's graphics: its own console takes them while it runs ("scale set", through BakkesMod), at once and without
 *    a restart. It also writes them into TASystemSettings.ini; that file gets the player's own values back every time, so
 *    Rocket League started without BoostHub always looks as the player set it, whatever happens to the hub.
 *  - A match that ran badly is told once, with the way here.
 */

const fs = require("fs");
const path = require("path");
const G = require("./graphics");

const TICK_MS = 4000;
const TRIES = 6;
const PART = 5; // commands in one go: with many at once some got lost
const BAD = { fps: 60, low: 35 };
const wait = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

module.exports = function activate(/** @type {any} */ ctx) {
  const log = ctx.log;
  const data = () => ctx.data.get();
  const save = () => ctx.data.save();

  // ------------------------------------------------------------------ the steps

  let writing = false;
  const other = (/** @type {string} */ id) => /** @type {[string, string]} */ ([id.slice(0, id.indexOf("/")), id.slice(id.indexOf("/") + 1)]);
  const get = (/** @type {string} */ id) => {
    try {
      return ctx.settings.of(...other(id));
    } catch (e) {
      return undefined; // that plugin is switched off
    }
  };
  function put(/** @type {Record<string, any>} */ values) {
    writing = true;
    try {
      for (const [id, v] of Object.entries(values)) {
        if (v === undefined || get(id) === undefined || get(id) === v) continue;
        try {
          ctx.settings.setOf(...other(id), v);
        } catch (e) {
          log.warn(`${id} could not be set:`, e);
        }
      }
    } finally {
      writing = false;
    }
  }
  function toLevel(/** @type {string} */ level) {
    const d = data();
    if (level === "own") return;
    if (level === "max") {
      put(d.before || G.PLAIN);
      d.before = null;
    } else {
      if (!d.before) d.before = Object.fromEntries(Object.keys(G.PLAIN).map((id) => [id, get(id)]).filter((x) => x[1] !== undefined));
      put({ ...d.before, ...G.LEVELS[level] });
    }
    save();
    log.info(`performance: ${level}`);
  }
  ctx.events.on("settings:changed", (/** @type {any} */ e) => {
    if (!e || writing) return;
    if (e.owner === "performance" && e.key === "level") {
      // (from a step of one's own there is nothing to go back to: what is set now is what "max" brings back)
      toLevel(String(e.value));
    } else if (`${e.owner}/${e.key}` in G.PLAIN) {
      const level = ctx.settings.get("level");
      const want = G.LEVELS[level];
      if (level === "max" ? e.owner === "performance" : want && want[`${e.owner}/${e.key}`] !== undefined && want[`${e.owner}/${e.key}`] !== e.value) {
        writing = true;
        try {
          ctx.settings.set("level", "own");
        } finally {
          writing = false;
        }
      }
    }
    soon();
  });

  // ------------------------------------------------------------------ Rocket League's graphics

  const file = () => path.join(require("electron").app.getPath("documents"), "My Games", "Rocket League", "TAGame", "Config", "TASystemSettings.ini");
  const readFile = () => {
    try {
      return fs.readFileSync(file(), "latin1");
    } catch (e) {
      return "";
    }
  };
  const choice = () => ({ effects: ctx.settings.get("effects"), detail: ctx.settings.get("detail"), shadows: ctx.settings.get("shadows"), resolution: ctx.settings.get("resolution") });
  /** the player's own values back into the file, where ours stand in it @param {Record<string, string>} own @param {Record<string, string>} ours */
  function putBack(own, ours) {
    const text = readFile();
    const now = text && G.read(text);
    if (!now) return;
    const back = Object.fromEntries(Object.entries(own).filter(([k, v]) => now[k] != null && !G.same(now[k], v) && G.same(now[k], ours[k])));
    if (!Object.keys(back).length) return;
    try {
      fs.writeFileSync(file(), G.write(text, back), "latin1");
    } catch (e) {
      log.warn("Rocket League's own graphics values could not be put back into its file yet:", /** @type {Error} */ (e).message);
    }
  }

  /** what the running game has: known only for the game that was started last @type {{ pid: any, own: Record<string, string>, live: Record<string, string>, tries: number } | null} */
  let game = null;
  let busy = false;
  let timer = /** @type {any} */ (null);
  const soon = () => {
    if (game) game.tries = 0;
    clearTimeout(timer);
    timer = setTimeout(tick, 300);
    if (timer.unref) timer.unref();
  };

  async function tick() {
    if (busy) return;
    busy = true;
    try {
      await look();
    } catch (e) {
      log.warn("graphics:", e);
    }
    busy = false;
  }
  async function look() {
    const d = data();
    const running = ctx.rl.running;
    if (!running) {
      // the game is gone, or the hub was before it: the file is the player's again
      if (d.own) putBack(d.own, d.ours || {});
      if (game || d.own) (game = null), (d.own = d.ours = null), save();
      return;
    }
    const pid = ctx.rl.pid;
    if (!game || game.pid !== pid) {
      // (the hub was started again beside a running game: what we wrote down is still true)
      if (d.own && d.pid !== pid) putBack(d.own, d.ours || {});
      const now = G.read(readFile());
      if (!now) return;
      const known = d.own && d.pid === pid;
      game = { pid, own: known ? d.own : now, live: known ? { ...d.own, ...(d.ours || {}) } : { ...now }, tries: 0 };
    }
    const g = game;
    const want = G.plan(g.own, choice());
    const todo = Object.keys(want).filter((k) => !G.same(want[k], g.live[k]));
    if (!todo.length || g.tries >= TRIES) return;
    const send = ctx.game.get("main", "rconSend");
    if (typeof send !== "function") return;
    g.tries++;
    // written down first: if everything ends in the next second, the file still finds its way back
    (d.own = g.own), (d.ours = { ...g.live, ...want }), (d.pid = pid), save();
    for (let i = 0; i < todo.length; i += PART) {
      const part = todo.slice(i, i + PART);
      const r = await Promise.resolve(send(["rcon_refresh_allowed", ...part.map((k) => `unreal_command "scale set ${k} ${want[k]}"`)], 4000)).catch((/** @type {any} */ e) => ({ error: e }));
      await wait(400);
      // the game writes every value into its file: there it can be seen which ones arrived
      const now = G.read(readFile()) || {};
      for (const k of part) if (G.same(now[k], want[k])) g.live[k] = want[k];
      if (r && r.error) log.debug("graphics:", r.error);
    }
    d.ours = { ...g.live };
    save();
    putBack(g.own, g.live);
    const left = todo.filter((k) => !G.same(want[k], g.live[k]));
    if (!left.length) log.info(`Rocket League's graphics: ${todo.map((k) => `${k} ${want[k]}`).join(", ")}`);
    else if (g.tries >= TRIES) log.warn(`Rocket League did not take these graphics values: ${left.join(", ")}`);
  }
  const every = setInterval(tick, TICK_MS);
  if (every.unref) every.unref();

  // ------------------------------------------------------------------ a match that ran badly

  ctx.events.on("bm:frames", (/** @type {any} */ f) => {
    if (!f || !(f.seconds >= 40) || ctx.settings.get("level") !== "max" || !(f.fps < BAD.fps || f.low < BAD.low)) return;
    const d = data();
    if (d.told) return;
    d.told = new Date().toISOString().slice(0, 10);
    save();
    ctx.ui.push("slow", { fps: Math.round(f.fps), low: Math.round(f.low) });
  });

  ctx.actions.register("level", (/** @type {any} */ q) => (["low", "medium", "high", "max"].includes(q && q.level) ? (ctx.settings.set("level", q.level), { ok: true }) : { ok: false }), { duringMatch: true });

  return {
    deactivate() {
      clearInterval(every);
      clearTimeout(timer);
      const d = data();
      if (d.own) putBack(d.own, d.ours || {});
    },
  };
};
