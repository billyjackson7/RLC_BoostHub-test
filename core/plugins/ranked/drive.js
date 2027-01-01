// @ts-check
"use strict";

/**
 * Free play while a match is searched, from the hub's own windows (the menu inside Rocket League stands in free play and
 * has its own way: ingame/ui/free.js). The open Rocket League goes to free play, a closed one is opened first; the search
 * goes on meanwhile. The window finds no match while this loads (ui.js), so a match never starts into a loading screen.
 *
 * @param {{
 *   status: () => any,                      our plugin's word: { alive, where }
 *   running: () => Promise<boolean | null>, is Rocket League open (null: cannot be told)
 *   open: () => void,                       opens it the hub's way
 *   closed: () => boolean,                  surely closed, and nobody opens it
 *   opening: () => boolean,                 the hub still opens it: its menu is not there yet
 *   front: () => void,
 *   send: (cmd: string) => Promise<any>,    a command for Rocket League's console
 *   sleep?: (ms: number) => Promise<void>,
 *   log: { info: Function, warn: Function },
 * }} io
 */
const FREE = "start Park_P?Game=TAGame.GameInfo_Tutorial_TA?GameTags=Freeplay";
const STEP = 500;
/** how long it may take: an open game answers and loads quickly, a closed one starts first */
const ANSWER = 15000, OPENS = 150000, LOADS = 45000;
/** after this long without a game nobody opened it (it was not found, BakkesMod is missing) */
const GIVE_UP = 12000;

module.exports = function makeDrive(io) {
  const sleep = io.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  /** @type {Promise<{ ok: boolean, why?: string }> | null} */ let going = null;

  async function go(/** @type {() => boolean} */ may) {
    const wasOpen = (await io.running()) !== false;
    if (!may()) return { ok: false, why: "over" };
    const where = () => {
      const s = io.status() || {};
      return s.alive ? String(s.where || "") : "";
    };
    const away = () => where() === "online" || where() === "replay";
    // (said here, where the player is: nobody is taken out of an online match)
    if (wasOpen && away()) return { ok: false, why: "elsewhere" };
    if (wasOpen) io.front();
    else io.open();
    for (let t = 0; !where() || io.opening(); t += STEP) {
      if (t >= (wasOpen && !io.opening() ? ANSWER : OPENS) || (!wasOpen && t >= GIVE_UP && io.closed())) return { ok: false, why: wasOpen ? "silent" : "closed" };
      await sleep(STEP);
      if (!may()) return { ok: false, why: "over" };
    }
    // driving already (or in a training pack): nothing to load
    if (where() === "freeplay" || where() === "training") return { ok: true };
    if (away()) return { ok: false, why: "elsewhere" };
    if (!may()) return { ok: false, why: "over" };
    await io.send(FREE);
    for (let t = 0; where() !== "freeplay"; t += STEP) {
      if (t >= LOADS) return { ok: false, why: "silent" };
      await sleep(STEP);
    }
    return { ok: true };
  }

  return {
    /** pressed twice it is one way there. may: the search still runs @param {() => boolean} may */
    go(may) {
      if (!going)
        going = go(may)
          .catch((e) => (io.log.warn("free play while a match is searched:", e), { ok: false, why: "silent" }))
          .finally(() => (going = null));
      return going;
    },
    busy: () => !!going,
  };
};
module.exports.FREE = FREE;
