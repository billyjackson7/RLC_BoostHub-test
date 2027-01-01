// @ts-check
"use strict";

/**
 * BoostHub's own goal explosions (main process): whose they are, and whether Rocket League shows one.
 *
 * Our BakkesMod plugin draws it (bakkesmod/src/goalfx*.cpp) and keeps what it was told, also when Rocket League starts
 * without the hub. What somebody has belongs to the player on this PC, not to a career (like the decals).
 */

const fs = require("fs");
const path = require("path");
const R = require("./rules");

module.exports = function activate(/** @type {any} */ ctx) {
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const service = (/** @type {string} */ name) => (ctx.services.has(name) ? ctx.services.get(name) : null);
  const now = () => Date.now();

  // ------------------------------------------------------------------ what the player has

  const file = () => path.join(ctx.filesDir, "owned.json");
  /** @type {ReturnType<typeof R.clean> | null} */ let had = null;
  function data() {
    if (had) return had;
    let x = null;
    try {
      x = JSON.parse(fs.readFileSync(file(), "utf8"));
    } catch (e) {
      /* nothing yet */
    }
    return (had = R.clean(x));
  }
  function keep() {
    try {
      fs.mkdirSync(path.dirname(file()), { recursive: true });
      fs.writeFileSync(file() + ".new", JSON.stringify(data()));
      fs.renameSync(file() + ".new", file());
    } catch (e) {
      ctx.log.warn("the goal explosions could not be written:", e);
    }
  }
  const has = (/** @type {string} */ id) => !!data().own[id];
  /** one more for the player, for good; false: there is no such one, or it was theirs already */
  function give(/** @type {string} */ id, from = "gift") {
    if (!R.ITEMS.includes(id) || has(id)) return false;
    data().own[id] = { at: now(), from: String(from).slice(0, 40) };
    keep();
    ctx.log.info(`a goal explosion is theirs now: ${id} (${from})`);
    ctx.ui.push("got", { id });
    return true;
  }

  // ------------------------------------------------------------------ the gift of January 1 to 3, 2027

  /** when the saves of this PC were written last: by them one sees who played on the days of the gift */
  function saveTimes() {
    /** @type {number[]} */ const out = [];
    // (saves\*.json, and the game's own copies in saves\backups\<save>\)
    const look = (/** @type {string} */ dir, below = 2) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const at = path.join(dir, e.name);
        if (e.isDirectory()) below && look(at, below - 1);
        else if (/\.json(\.bak|\.gz)?$/.test(e.name)) out.push(fs.statSync(at).mtimeMs);
      }
    };
    try {
      const dir = ctx.game.get("main", "savesDir");
      if (typeof dir === "function") look(String(dir()));
    } catch (e) {
      ctx.log.warn("the saves could not be looked at:", e);
    }
    return out;
  }
  /** @type {any} */ let timer = null;
  function gift() {
    clearTimeout(timer);
    if (has(R.GIFT.id)) return;
    const phase = R.phase(now());
    if (phase === "open") return void give(R.GIFT.id, "new year 2027");
    if (phase === "over") {
      if (data().looked) return;
      data().looked = true;
      return void ((R.played(saveTimes()) && give(R.GIFT.id, "new year 2027")) || keep());
    }
    // the hub stays open over midnight: then it comes by itself
    const wait = R.GIFT.from() - now() + 500;
    if (wait < 2e9) (timer = setTimeout(gift, wait)), timer.unref && timer.unref();
  }

  // ------------------------------------------------------------------ to Rocket League

  /** the one that is put on; "" none of ours is theirs */
  const picked = () => (data().pick && has(data().pick) ? data().pick : has(R.GIFT.id) ? R.GIFT.id : R.ITEMS.find(has) || "");
  const worn = () => !!picked() && ctx.settings.get("on") === true;
  let sent = "";
  function send() {
    const on = worn(), light = ctx.settings.get("detail") === "light";
    // (never on so far: our plugin in Rocket League need not hear of it)
    if (!on && !data().told) return true;
    const kind = picked() || R.GIFT.id, sig = `${on} ${light} ${kind}`;
    if (sig === sent) return true;
    const bm = service("bm-plugin");
    if (!bm || typeof bm.send !== "function" || !bm.send("goal-fx", { on, light, pick: kind })) return false;
    sent = sig;
    if (data().told !== on) (data().told = on), keep();
    return true;
  }
  ctx.settings.onChange(() => (send(), ctx.ui.push("changed", {})));
  ctx.events.on("game:match-starting", () => void send());
  ctx.events.on("game:career-loaded", () => void send());

  ctx.services.provide("goal-explosions", {
    has,
    /** for codes and drops @param {string} id @param {string} [from] */
    give: (id, from) => give(id, from),
    list: () => R.ITEMS.map((id) => ({ id, have: has(id) })),
  });

  // ------------------------------------------------------------------ for the window

  const both = { duringMatch: true };
  const alive = () => {
    const bm = service("bm-plugin");
    try {
      return !!(bm && typeof bm.state === "function" && bm.state().alive);
    } catch (e) {
      return false;
    }
  };
  ctx.actions.register("view", () => ({ ok: true, have: !!picked(), gifted: has(R.GIFT.id), pick: picked(), list: R.ITEMS.filter(has), on: worn(), light: ctx.settings.get("detail") === "light", seen: data().seen, gift: R.phase(now()), alive: alive() }), both);
  /** the player has looked at it: nobody has to be told any more */
  ctx.actions.register("seen", () => {
    if (has(R.GIFT.id) && !data().seen) (data().seen = true), keep();
    return { ok: true };
  }, both);
  ctx.actions.register("wear", (/** @type {any} */ p) => {
    const on = !!(p && p.on), id = String((p && p.id) || picked());
    if (on && !has(id)) return { ok: false, error: ctx.t(L("Diese Torexplosion gehört dir nicht.", "This goal explosion is not yours.")) };
    if (on && data().pick !== id) (data().pick = id), keep();
    ctx.settings.set("on", on);
    send();
    return { ok: true, on };
  }, both);
  /**
   * Our menu in Rocket League looks at one: it goes off in the goal behind the menu, again and again. The page says it
   * every few seconds (the plugin ends it after 12 without a word); without an id it is over.
   */
  ctx.actions.register("look", (/** @type {any} */ p) => {
    const id = String((p && p.id) || ""), bm = service("bm-plugin");
    if (id && !has(id) && !R.RANKED.includes(id)) return { ok: false };
    return { ok: !!(alive() && bm && bm.send("goal-fx", { look: id })) };
  }, both);
  /** once, in the goal ahead, while the player is in free play: from the hub's own window */
  ctx.actions.register("show", (/** @type {any} */ p) => {
    const id = String((p && p.id) || picked());
    // (a season's may be looked at before it is earned)
    if (!has(id) && !R.RANKED.includes(id)) return { ok: false, error: ctx.t(L("Diese Torexplosion gehört dir nicht.", "This goal explosion is not yours.")) };
    const bm = alive() && service("bm-plugin");
    if (!bm || !bm.send("goal-fx", { show: true, pick: id })) return { ok: false, error: ctx.t(L("Öffne zuerst Rocket League und geh ins freie Spiel.", "Open Rocket League first and go to free play.")) };
    return { ok: true };
  }, both);

  gift();
  send();
  return {
    deactivate() {
      clearTimeout(timer);
      const bm = service("bm-plugin");
      if (data().told && bm && typeof bm.send === "function") bm.send("goal-fx", { on: false });
    },
  };
};
