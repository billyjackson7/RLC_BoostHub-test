// @ts-check
"use strict";

/**
 * Keep Rocket League open (main process).
 *
 * After a series the game calls closeGameAfterSeries() (main.js): it sends "exit" to Rocket League, stops the
 * RLBot server and kills the game if it is still there. We take that call over: the in-game curtain is lowered
 * as usual, but the game and RLBot stay up, so the next match starts in the open game the way the next game of
 * a series does. The game's own match start (playMatchRlbot) already accepts an open Rocket League with RLBot
 * running, and still restarts it when it must (event posters in the arena).
 *
 * After a drill the game's drills.js shows "Heading back to your career", asks Rocket League to close (taskkill,
 * then taskkill /F) and finishes once its game-window watcher reports the game gone. drills.js is created when
 * the hub window opens and takes its watcher from setup/drill-game-watch.js at that moment, so we wrap that
 * export: while a drill is in its "closing" phase we tell the drill the game has gone, before the first
 * taskkill (600 ms in). The drill ends straight away and nothing closes Rocket League.
 *
 * Event posters: when a series ends the game also takes its arena posters down (boards.cleanup("series over")).
 * The next match puts them back, sees that the files changed and restarts the open Rocket League so it loads
 * them. While Rocket League stays open we leave the posters up instead: the next match of the same event finds
 * them in place and starts in the open game. A series in another arena or of another event would make the game
 * restart for its posters too: while Rocket League is open we leave the poster files as they are then (see
 * keepPosters), unless "posterRestart" is on. When the hub quits we take any posters we kept down again, the way
 * the game would have.
 *
 * Back to the hub: the game shows the hub when a series ends, but Rocket League stays in front with its
 * series card and podium. Once the card is done (where the game would have closed Rocket League) we bring
 * the hub to the front again, so the career menu is what you see. The game's own way (`hubBack`: show, "always
 * on top" for a moment, focus) is not enough while Rocket League holds the foreground: Windows refuses the
 * focus, and when "always on top" goes off the hub drops behind the game again (it flashes up and is gone).
 * So the hub's window gets the foreground the way the game gets it at a match start. front.js has every switch of
 * windows and the moments in which there is none; the game's own calls of hubBack go through it too.
 */

const FRONT = require("./front");

const CLOSING_POLL_MS = 100;
/** an interrupted match is called off some seconds after the start: looked at this often, this many times */
const PENDING_MS = 1000;
const PENDING_LOOKS = 20;
/** a game window that is gone while a drill loads: looked at after this long, again after that long, at most so often */
const HIDDEN_MS = 1500;
const HIDDEN_AGAIN_MS = 5000;
const HIDDEN_TRIES = 6;
/** after a series, wait this long before the hub comes back (celebration and scoreboard first); the tests set 0 */
const hubDelayMs = () => {
  const v = Number(process.env.RLC_KEEP_HUB_DELAY_MS);
  return Number.isFinite(v) && v >= 0 ? v : 6000;
};

/**
 * Wrap a drill-game-watch style `watchGame(onUpdate, onError)`: the wrapped one reports `running: false`
 * once `isClosing()` says the drill is heading back, so the drill ends without closing the game.
 *
 * A drill is only ready once the game's window can be seen: with a minimised one it waited its three minutes and gave
 * up. So while `isLoading()` and the running game has no window to be seen, `onHidden()` is asked to bring it back.
 * @param {Function} watchGame the game's watcher
 * @param {{ isClosing: () => boolean, keep: () => boolean, onKept?: () => void, pollMs?: number, isLoading?: () => boolean, onHidden?: () => void, hiddenMs?: number, againMs?: number }} opts
 */
function wrapWatchGame(watchGame, opts) {
  const pollMs = opts.pollMs || CLOSING_POLL_MS;
  /** @this {any} */
  const wrapped = function (/** @type {any} */ onUpdate, /** @type {any} */ onError) {
    if (typeof onUpdate !== "function") return watchGame.apply(this, arguments);
    let released = false;
    /** @type {any} */
    let timer = null;
    let hiddenSince = 0;
    let askedAt = 0;
    let asked = 0;
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const hidden = () => {
      if (!hiddenSince || !opts.onHidden || asked >= HIDDEN_TRIES) return;
      const now = Date.now();
      if (now - hiddenSince < (opts.hiddenMs ?? HIDDEN_MS) || now - askedAt < (opts.againMs ?? HIDDEN_AGAIN_MS)) return;
      try {
        if (!opts.isLoading || !opts.isLoading()) return;
        askedAt = now;
        asked++;
        opts.onHidden();
      } catch (e) {
        /* the window is a nicety, the drill says itself what is wrong */
      }
    };
    const handle = watchGame.call(
      this,
      function (/** @type {any} */ info) {
        // once we said the game is gone, the drill is over: later window reports would only confuse it
        if (released) return undefined;
        hiddenSince = info && info.running && !info.bounds ? hiddenSince || Date.now() : 0;
        // @ts-ignore
        return onUpdate.apply(this, arguments);
      },
      onError
    );
    timer = setInterval(() => {
      let closing = false;
      try {
        closing = opts.keep() && opts.isClosing();
      } catch (e) {
        closing = false;
      }
      if (!released) hidden();
      if (!closing || released) return;
      released = true;
      stop();
      if (opts.onKept) opts.onKept();
      try {
        onUpdate({ running: false, bounds: null });
      } catch (e) {
        /* the drill is already gone */
      }
    }, pollMs);
    if (timer && typeof timer.unref === "function") timer.unref();
    if (handle && typeof handle.close === "function") {
      const close = handle.close;
      handle.close = function () {
        stop();
        return close.apply(this, arguments);
      };
    } else {
      stop();
    }
    return handle;
  };
  // @ts-ignore
  wrapped.__keepRlOpen = true;
  return wrapped;
}

/** @param {any} ctx */
module.exports = function activate(ctx) {
  const setting = (/** @type {string} */ key) => {
    try {
      return ctx.settings.get(key) !== false;
    } catch (e) {
      return true;
    }
  };
  const keepAfter = (/** @type {string} */ when) => setting("enabled") && setting(when);
  const mainFn = (/** @type {string} */ name) => {
    const v = ctx.game.get("main", name);
    return typeof v === "function" ? v : null;
  };
  const undo = [];

  // ---- after a series ----
  if (mainFn("closeGameAfterSeries")) {
    ctx.hooks.around("main:closeGameAfterSeries", async (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      if (!keepAfter("afterSeries")) {
        const done = await next(...args);
        if (setting("enabled") && setting("hubToFront")) toHub();
        return done;
      }
      const state = ctx.game.state();
      // the game's own guard: nothing to do while a series is still going (or without a career)
      if (!state || state.pendingMatch != null) return undefined;
      ctx.log.info("series over: Rocket League stays open, RLBot keeps running for the next match");
      const lower = mainFn("lowerCurtain");
      try {
        if (lower) lower();
      } catch (e) {
        ctx.log.warn("could not lower the in-game curtain:", e);
      }
      if (setting("hubToFront")) toHub();
      return undefined;
    });
  } else {
    ctx.log.warn("closeGameAfterSeries not found in this game version: Rocket League still closes after a series");
  }

  // ---- a match with Rocket League's own bots: the game signed in ----
  // Without community bots the game starts Rocket League itself as "RocketLeague.exe -noeac -EpicPortal": offline,
  // not signed in to Epic. Such a game has no account for your player, and the scoreboard leaves your own row out
  // (RL Career Hub's plugin logs "account_ready=0" and cannot restore it). An open Rocket League is used as it is, so
  // before that start we open the game the way the community bots get it (openGameInMenu: through Epic, signed in,
  // then again without anti-cheat, BakkesMod in it). If that fails the game starts it its own way, as before.
  if (mainFn("prepareCareerLaunch")) {
    ctx.hooks.around("main:prepareCareerLaunch", async (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      const ok = await next(...args);
      if (!ok || !setting("enabled") || !setting("signedIn")) return ok;
      const current = typeof args[0] === "function" ? args[0] : () => true;
      try {
        const state = ctx.game.state();
        const bots = mainFn("rlbotAvailable");
        const machine = ctx.game.get("main", "machine");
        const open = mainFn("openGameInMenu");
        if (!state || state.pendingMatch == null || !open || (bots && bots()) || !machine || !machine.rl || machine.rl.platform !== "epic") return ok;
        if (module.exports.rlRunning() && !(await dropGuest("the match"))) return ok;
        ctx.log.info("a match with Rocket League's own bots: Rocket League opens through Epic first (signed in, so your row is on the scoreboard)");
        const opened = await open(() => current(), { steam: false, plugin: true });
        ctx.log.info(opened ? "Rocket League is open and signed in: the match starts in it" : "Rocket League did not open through Epic: the game starts it its own way");
      } catch (e) {
        ctx.log.warn("opening Rocket League through Epic failed:", e);
      }
      return ok;
    });
  }

  // ---- Rocket League on its guest profile ----
  // Started without an account ("RocketLeague.exe -noeac -EpicPortal", what RL Career Hub falls back to when Epic does not
  // open the game; Steam before it is signed in) Rocket League does not load the player's settings but a guest's:
  // at most 60 pictures a second, field of view 90, the standard camera, sensitivity and keys. The physics are the same
  // (measured 2026-12-25), but it feels slow ("way faster" in normal Rocket League), in everything, until it is closed.
  // So a guest game is never taken over quietly: it is closed and opened again with the account, once in a hub's run
  // (where Epic does not work at all it would go round and round), and never while the player is in a match in it.
  let guestDropped = false;
  /** @param {string} why @returns {Promise<boolean>} true: it was on the guest profile and is closed now */
  async function dropGuest(why) {
    if (guestDropped || !setting("enabled") || !setting("signedIn") || process.env.BOOSTHUB_TWIN) return false;
    const st = bmStatus();
    if (st && st.alive && (st.where === "offline-match" || st.where === "online")) return false;
    if ((await module.exports.guestGame()) !== true) return false;
    guestDropped = true;
    ctx.log.warn(`Rocket League is open without your account (its guest profile: at most 60 pictures a second, the standard camera): opened again, signed in, for ${why}`);
    again = true;
    try {
      await module.exports.closeRocketLeague();
    } finally {
      again = false;
    }
    return true;
  }

  // ---- every opening through Epic: really signed in? ----
  // openGameInMenu starts the game twice: through Epic (with anti-cheat), then, with the sign-in code from that start,
  // again without it. Epic takes such a code only once. The first start is closed after about 10 to 17 s; when it got
  // as far as signing in by then, the code is used up and the second one stays signed out ("ExchangeCodeNotFound" in
  // Rocket League's log): your own row is missing from the scoreboard, in every match until the game is closed (a
  // showmatch, 2026-12-21). So its log is read after every opening, and in that case it is opened once more, with a
  // new code. Here all ways come together: with the hub, for a match, training and co-op.
  if (mainFn("openGameInMenu")) {
    ctx.hooks.around("main:openGameInMenu", async (/** @type {Function} */ next, /** @type {any} */ current, /** @type {any} */ opts, /** @type {any[]} */ ...rest) => {
      const wanted = () => typeof current !== "function" || !!current();
      const steam = !!(opts && opts.steam);
      if (steam && setting("enabled")) {
        // the game only waits until steam.exe runs: a Rocket League opened before Steam is signed in gets the guest profile
        try {
          const start = mainFn("ensureSteamRunning");
          if (start) await start();
          if (wanted() && (await module.exports.steamSignedIn(wanted)) === false) ctx.log.warn("Steam is not signed in: Rocket League may open without your settings");
        } catch (e) {
          ctx.log.warn("Steam's sign-in could not be checked:", e);
        }
      }
      const since = Date.now();
      let opened = await next(current, opts, ...rest);
      if (!opened && !steam && setting("enabled") && wanted() && (await module.exports.rlRunningAsync()) === false && wanted()) {
        // Epic did not get it open (seen 2026-12-25: its copy ended right after the start). Without a second try the game
        // starts it without an account, on the guest profile
        // (only while none is open: an open one may be fine, opened by somebody else meanwhile)
        ctx.log.warn("Rocket League did not open through Epic: once more");
        opened = await next(current, opts, ...rest);
      }
      if (!opened || !setting("enabled")) return opened;
      if (steam) {
        // only said: nobody has seen Steam's log yet
        module.exports.signIn(since, wanted).then(
          async (/** @type {any} */ is) => ctx.log.info(`Rocket League's sign-in through Steam: ${is || "unknown"}, profile: ${profileWord(await module.exports.guestGame())}`),
          () => {}
        );
        return opened;
      }
      try {
        if (!wanted() || (await module.exports.signIn(since, wanted)) !== "code used" || !wanted()) return opened;
        ctx.log.warn("Rocket League is open but not signed in (Epic's sign-in code was used up by its first start): opening it once more, so your row is on the scoreboard");
        await module.exports.closeRocketLeague();
        if (!wanted()) return null;
        const again = Date.now();
        const second = await next(current, opts, ...rest);
        if (second) {
          const is = await module.exports.signIn(again, wanted);
          if (is === "ok") ctx.log.info("Rocket League is signed in now");
          else ctx.log.warn(`Rocket League's sign-in after the second opening: ${is || "unknown"}`);
        }
        return second;
      } catch (e) {
        ctx.log.warn("Rocket League's sign-in could not be checked:", e);
        return opened;
      }
    });
  }

  // ---- Rocket League with the hub ----
  // The hub opens Rocket League as soon as it is up, the way every match needs it (openGameInMenu: through Epic,
  // signed in, RLBot's link on, no anti-cheat, BakkesMod in it), and it stays open: the first match, a drill or a
  // co-op lobby start in it without the launch in between. The game only trusts an open Rocket League it opened
  // itself in this run (rlbotSession, false at every hub start), so the hub marks it: one it opened now, or one
  // that was started for RLBot before (its command line has -rlbot: a hub restart while the game stays open).
  // Never in a test run; never a second copy; an open game started by hand (anti-cheat) is left alone.
  const testRun = () => !!process.env.NODE_TEST_CONTEXT || process.env.RLC_KEEP_RL_RUNNING != null;
  const trust = (why) => {
    try {
      ctx.game.set("main", "rlbotSession", true);
      ctx.log.info(`Rocket League with the hub: ${why}`);
    } catch (e) {
      ctx.log.warn("Rocket League with the hub: the game's session flag could not be set:", e);
    }
  };
  /** force: the player asked for it (the header's Rocket League chip), so "start with the hub" being off does not stop it */
  /** @param {boolean} [force] @param {"hub" | "game"} [then] who is in front once it is open: the hub, or the game the player asked for */
  async function openWithHub(force = false, then = "hub") {
    if (testRun() || opening) return;
    if (!force && (!setting("enabled") || setting("withHub") === false)) return;
    // an update of BoostHub goes in first, while the game is closed (core/boot/self-update.js)
    const update = ctx.services && ctx.services.has("start-update") ? ctx.services.get("start-update") : null;
    if (update && typeof update.first === "function" && (await update.first()) === "restart") return;
    if (opening) return;
    // Rocket League or the PC went off in the middle of a match: the career still has it as running for the first
    // seconds, until the hub has called it off. Without this look the game was not opened at all after a crash, and the
    // menu that lives in it never showed. A match that really starts opens the game its own way
    await module.exports.calledOff(() => (ctx.game.state() || {}).pendingMatch != null);
    if (opening) return;
    const machine = ctx.game.get("main", "machine");
    const open = mainFn("openGameInMenu");
    if (!machine || !machine.rl || !open) return;
    if (!machine.bmDir) return ctx.log.info("Rocket League with the hub: BakkesMod is not set up yet, the hub waits for the first match");
    const bots = mainFn("rlbotAvailable");
    // the menu inside Rocket League is nowhere without the game: it opens whatever is still missing
    const inGame = !!ctx.menu?.inGame;
    if (!inGame && !force && bots && !bots()) return ctx.log.info("Rocket League with the hub: the community bots are not installed yet, the hub waits for the first match");
    let there = module.exports.rlRunning();
    if (there) {
      // held while it is looked at and closed: whoever sees it gone in between must not open a second one
      opening = "launching";
      try {
        there = !(await dropGuest("the hub"));
      } finally {
        opening = null;
      }
    }
    if (there) {
      if (await module.exports.startedForRlbot()) trust("it is open already, started for RLBot: the hub uses it");
      else ctx.log.info("Rocket League with the hub: it is open already without RLBot's link (started by hand or for basic bots): left as it is");
      return;
    }
    const state = ctx.game.state();
    if (state && state.pendingMatch != null) return void ctx.log.info("Rocket League with the hub: a match is being started, it opens the game itself");
    let ok = false;
    opening = "launching";
    rlTick();
    // after an update of BoostHub its plugin goes in now, while the game is closed. The hub's own look at it comes some
    // seconds later: then Rocket League ran already, and the plugin had to be swapped in the running game
    const bm = ctx.services && ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null;
    if (bm && bm.installNow) await Promise.race([Promise.resolve().then(() => bm.installNow()).catch((/** @type {any} */ e) => ctx.log.warn("Rocket League with the hub: BoostHub's plugin:", e)), new Promise((r) => setTimeout(r, 5000))]);
    ctx.log.info("Rocket League with the hub: opening it now (signed in, RLBot's link, BakkesMod)");
    try {
      const said = (/** @type {string} */ msg, /** @type {string} */ phase) => {
        ctx.log.info(`Rocket League with the hub: ${msg}`);
        opening = phase === "waiting" ? "waiting" : "launching";
        rlTick();
      };
      // Steam: the game's own opening starts BakkesMod only on Epic, on Steam it notices 20 s later that it is missing
      if (machine.rl.platform !== "epic") {
        try {
          const make = mainFn("bakkesProcess");
          const proc = make ? make("BoostHub: Rocket League opens through Steam") : null;
          if (proc && (await proc.isRunning("BakkesMod.exe")) === false) await proc.start();
        } catch (e) {
          ctx.log.warn("Rocket League with the hub: BakkesMod could not be started:", e);
        }
      }
      ok = await open(() => !(ctx.game.state() && ctx.game.state().pendingMatch != null), module.exports.openOptions(machine.rl.platform, said));
    } catch (e) {
      ctx.log.warn("Rocket League with the hub: opening failed:", e);
    } finally {
      opening = null;
      rlTick();
    }
    if (!ok) return ctx.log.info("Rocket League with the hub: it did not open; the first match opens it as before");
    ctx.log.info(`Rocket League with the hub: profile ${profileWord(await module.exports.guestGame())}`);
    // it can end on its own right after the start (seen 2026-12-22): then it is not ready
    if ((await module.exports.rlRunningAsync()) === false) {
      rlTick();
      return ctx.log.warn("Rocket League with the hub: it closed again right after it opened; the next match opens it");
    }
    if (bots && !bots()) ctx.log.info("Rocket League with the hub: open for the menu (the community bots are not installed yet)");
    else trust("open and ready for every match");
    if (then === "game") return void svcFocus("game", "the player asked for it", [500, 3000], true);
    // the hub is where the player is now: back in front of the game that just opened
    if (setting("hubToFront") !== false) setTimeout(() => toHub("Rocket League is open behind the hub", { quiet: true }), 1500);
  }
  /**
   * The hub's page gets the keyboard focus too. Windows puts the window in front (focusWindow), but the page inside
   * stays without focus until a mouse click, and the window reads the controller only while its page has the focus
   * (renderer input.js: document.hasFocus()): after a match the match report and the menus did not react to the pad,
   * only to the mouse.
   */
  function focusHubPage() {
    const w = ctx.game.get("main", "win");
    try {
      if (!w || (typeof w.isDestroyed === "function" && w.isDestroyed())) return;
      w.focus();
      if (w.webContents && typeof w.webContents.focus === "function") w.webContents.focus();
      // (Windows said so: the menu in its own window may listen to the controller again, boot/menu-window.js)
      const host = ctx.menu && ctx.menu.host;
      if (host && typeof host.sure === "function") host.sure();
    } catch (e) {
      /* the window is gone */
    }
  }

  // Bring the hub window to the front immediately (e.g. "Back to the hub" or "Next match" search in hub)
  function bringHubFront(reason) {
    leaveHub();
    if (!(ctx.menu && ctx.menu.inGame)) hubBack(); // at once, the player just pressed it; Windows' yes follows
    askHub({ why: reason, may: () => true, delays: [0, 1200] });
  }
  // "Back to the hub" in our menu in Rocket League: the hub to the front at once (the player asked for it)
  ctx.events.on("bm:game-menu", (ev) => {
    if (!ev || ev.action !== "hub") return;
    bringHubFront("the game menu asked for the hub");
  });
  /**
   * The hub's page searches the next match and starts it. Behind a Rocket League in full screen Windows calls it covered,
   * and Chromium lets the clocks of a page that was covered for minutes tick once a minute: awake while it searches.
   */
  /** @type {any} */
  let awakeTimer = null;
  const pageSleeps = (/** @type {boolean} */ on) => {
    const w = ctx.game.get("main", "win");
    try {
      if (w && !(w.isDestroyed && w.isDestroyed()) && w.webContents && typeof w.webContents.setBackgroundThrottling === "function") w.webContents.setBackgroundThrottling(on);
    } catch (e) {
      /* the window is gone */
    }
  };
  function stayAwake(ms = 120000) {
    if (ctx.menu && ctx.menu.inGame) return; // (drawn inside Rocket League it never sleeps)
    clearTimeout(awakeTimer);
    pageSleeps(false);
    awakeTimer = setTimeout(() => pageSleeps(true), ms);
    if (awakeTimer.unref) awakeTimer.unref();
  }
  undo.push(() => {
    if (awakeTimer) clearTimeout(awakeTimer), pageSleeps(true);
  });
  // "Next match" on our screen after a ranked match, or the hold for it: the search and "match found" show in the game.
  // It used to fetch the hub each time: out of a full-screen Rocket League, and back in as the match started (jalon)
  ctx.events.on("bm:next-match", (ev) => {
    if (!ev || ev.action !== "queue") return;
    stayAwake();
    if (setting("searchInGame")) return ctx.log.info("the next match is searched from the game: the hub stays behind it");
    bringHubFront("the next match is searched from the game menu");
  });

  const startTimer = setTimeout(() => openWithHub().catch((e) => ctx.log.warn("Rocket League with the hub:", e)), 6000);
  if (startTimer.unref) startTimer.unref();

  // ---- Rocket League's state for the hub's header (ui.js): closed, starting, waiting for BakkesMod, ready, in a match.
  // Our BakkesMod plugin's heartbeat (status.json, a file read) says "ready" and where the game is; the process list is
  // asked only while it does not, and at most every few seconds.
  /** @type {null|"launching"|"waiting"} the step while the hub opens Rocket League itself */
  let opening = null;
  let rlShown = "";
  let rlNow = module.exports.rlView({});
  let running = /** @type {boolean|null} */ (null);
  let runningAt = 0;
  let asking = false;
  const bmStatus = () => {
    const bm = ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null;
    if (!bm || typeof bm.state !== "function" || typeof bm.status !== "function") return null;
    try {
      const st = bm.state();
      return st && st.enabled && st.dll ? bm.status() : null;
    } catch (e) {
      return null;
    }
  };
  // is the open one on the guest profile? asked once for each start of the game (its log, a file read)
  let guest = false;
  let guestPid = 0;
  const askGuest = (/** @type {any} */ plugin) => {
    const pid = plugin && plugin.alive ? Number(plugin.pid) || 0 : 0;
    if (!pid || pid === guestPid) return;
    guestPid = pid;
    guest = false;
    module.exports.guestGame({ waitMs: 30000 }).then(
      (/** @type {any} */ is) => {
        if (pid !== guestPid || is !== true) return;
        guest = true;
        ctx.log.warn("Rocket League runs without your account: at most 60 pictures a second and the standard camera, it feels slow. The header's Rocket League button opens it again, signed in");
        rlTick();
      },
      () => {}
    );
  };
  function rlTick() {
    const plugin = bmStatus();
    askGuest(plugin);
    const st = ctx.game.state();
    const view = module.exports.rlView({ opening, running, plugin, pending: !!(st && st.pendingMatch != null), hasPlugin: plugin !== null, guest: guest && !opening });
    rlNow = view;
    const key = JSON.stringify(view);
    if (key !== rlShown) {
      rlShown = key;
      try {
        ctx.ui.push("rl", view);
      } catch (e) {
        /* no window yet: the header asks when it opens */
      }
    }
    // the process list: only while the plugin's heartbeat does not say it all, never two at once
    if ((plugin && plugin.alive) || asking || Date.now() - runningAt < 5000 || testRun()) return;
    asking = true;
    module.exports
      .rlRunningAsync()
      .then((r) => {
        running = r;
      })
      .catch(() => {
        running = null;
      })
      .finally(() => {
        asking = false;
        runningAt = Date.now();
      });
  }
  ctx.actions.register("rl", () => rlNow, { duringMatch: true });
  ctx.actions.register("open", () => {
    if (rlNow.state === "ready" && rlNow.guest) {
      // on the guest profile: closed, and opened again with the account
      again = true;
      module.exports
        .quitRocketLeague()
        .finally(() => (again = false))
        .then(() => openWithHub(true))
        .catch((/** @type {any} */ e) => ctx.log.warn("Rocket League with the hub:", e));
      return { ok: true };
    }
    if (rlNow.state !== "closed") return { ok: false, state: rlNow.state };
    openWithHub(true).catch((e) => ctx.log.warn("Rocket League with the hub:", e));
    return { ok: true };
  });
  const rlWatch = setInterval(rlTick, 2000);
  if (rlWatch && typeof rlWatch.unref === "function") rlWatch.unref();
  undo.push(() => {
    clearInterval(rlWatch);
    clearTimeout(startTimer);
  });

  // An open Rocket League with RLBot running keeps the match it has: after a 3v3 series the next 2v2 or 1v1 (a ranked
  // game) would load into the old 3v3 lobby with the club's players (the loading screen already showing the new
  // match). So when the team size changes we close Rocket League and RLBot first, the way the game would have after
  // the series, and the game starts them again for the new match.
  let lastSize = null;
  let lastMapEndAt = 0;
  ctx.events.on("bm:match-report", () => {
    lastMapEndAt = Date.now();
  });
  ctx.events.on("game:match-finished", () => {
    lastMapEndAt = Date.now();
  });
  /**
   * The game refuses a match in a Rocket League it did not open itself ("open in normal mode. Close the game"). One that
   * has RLBot's link is fine: it is used. One without it (a shortcut without anti-cheat, started by hand) that shows this
   * hub's own menu cannot be closed by the player without closing the hub: it is closed here and the match opens it anew.
   * In the window the game's message stays: that one may be a game the player is online with.
   */
  async function openGameFits() {
    if ((await module.exports.rlRunningAsync()) === true && (await dropGuest("the match"))) return;
    if (!setting("enabled") || testRun() || ctx.game.get("main", "rlbotSession") === true || !(await module.exports.rlRunningAsync())) return;
    if (await module.exports.startedForRlbot()) return trust("it is open already, started for RLBot: the match uses it");
    if (!ctx.menu?.inGame) return;
    ctx.log.info("the match needs Rocket League with RLBot's link, the open one has none: it is opened again for it");
    const status = mainFn("sendStatus");
    try {
      if (status) status("starting", "Restarting Rocket League for the bots...", "arena");
    } catch (e) {
      /* only a status line */
    }
    again = true;
    try {
      await module.exports.closeRocketLeague();
    } finally {
      again = false;
    }
  }
  if (mainFn("playMatchRlbot")) {
    ctx.hooks.around("main:playMatchRlbot", async (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      // Give Rocket League ~3 seconds after a map win so the Ivory Dark map/series winner animation finishes before the next game starts
      const sinceEnd = Date.now() - lastMapEndAt;
      if (lastMapEndAt && sinceEnd >= 0 && sinceEnd < 3000 && !testRun()) {
        await new Promise((r) => setTimeout(r, 3000 - sinceEnd));
      }
      await openGameFits();
      const size = module.exports.sizeOf(ctx.game.get("league", "teamSizeOf"), args[1]);
      const was = lastSize;
      lastSize = size;
      if (was != null && size != null && size !== was && setting("enabled") && module.exports.rlRunning() && setting("sizeRestart") !== true) {
        // without a restart: back to the menu first, then RLBot finds no match and starts one of the new size (its
        // "Restart" only keeps the lobby it finds). Only when that fails, the restart as before.
        const rcon = mainFn("rconSend");
        let left = false;
        if (typeof rcon === "function" && !testRun()) {
          try {
            await rcon(["rcon_refresh_allowed", 'unreal_command "disconnect"'], 3000);
            left = true;
          } catch (e) {
            left = false;
          }
        }
        if (left) {
          ctx.log.info(`next match is ${size}v${size} after ${was}v${was}: the open game goes to its menu and the match starts in it (no restart)`);
          await new Promise((r) => setTimeout(r, 3500));
          return next(...args);
        }
      }
      if (was != null && size != null && size !== was && setting("enabled") && module.exports.rlRunning()) {
        ctx.log.info(`next match is ${size}v${size} after ${was}v${was}: Rocket League and RLBot restart for it`);
        const status = mainFn("sendStatus");
        try {
          if (status) status("starting", size === 1 ? "Restarting Rocket League for a 1v1..." : `Restarting Rocket League for a ${size}v${size}...`, "arena");
        } catch (e) {
          /* only a status line */
        }
        await module.exports.closeRocketLeague();
      }
      return next(...args);
    });
  } else {
    ctx.log.warn("playMatchRlbot not found in this game version: a new team size may load into the open match");
  }

  // ---- bots that Windows did not let start ----
  if (mainFn("launchBotMatch")) {
    const AGAIN = require("./again");
    ctx.hooks.around(
      "main:launchBotMatch",
      async (/** @type {Function} */ next, /** @type {any} */ file, /** @type {any} */ append, /** @type {any[]} */ ...rest) => {
        const where = mainFn("rlbotLogPath");
        const log = where ? String(where()) : "";
        const from = append && log ? AGAIN.sizeOf(log) : 0; // without "append" the start empties the file
        const match = (ctx.game.state() || {}).pendingMatch;
        const first = await next(file, append, ...rest);
        if (!first || first.ok || !log || !setting("enabled")) return first;
        const bots = AGAIN.notStarted(AGAIN.since(log, from));
        const stillOn = () => match != null && (ctx.game.state() || {}).pendingMatch === match;
        if (!bots.length || !stillOn()) return first;
        ctx.log.warn(`Windows did not let ${bots.length} bot(s) start (0xC0000142: ${bots.join(", ")}): RLBotServer is started anew and the match once more`);
        const status = mainFn("sendStatus");
        try {
          const german = ctx.game.language() === "de";
          if (status) status("starting", german ? "Windows hat die Bots nicht starten lassen. Neuer Versuch..." : "Windows did not let the bots start. Trying once more...", "bots");
        } catch (e) {
          /* only a status line */
        }
        // the game's own way to end its match starter and RLBotServer; the starter then opens a new one
        const end = mainFn("shutDownMatchProcesses");
        if (end) end();
        await new Promise((r) => setTimeout(r, testRun() ? 0 : AGAIN.WAIT_MS));
        if (!stillOn()) return first;
        const second = await next(file, true, rest[0], rest[1], AGAIN.SECOND_MS);
        ctx.log.info(`the second start ${second && second.ok ? "worked" : "failed too"}`);
        return second;
      },
      { priority: 1000 } // around every other change to the start: the second one is a whole start again
    );
  }

  // ---- back to the hub after a series ----
  /** @type {any[]} */
  const hubTimers = [];
  /** the hub's window handle as a number string (null: no window, drawn inside Rocket League, or not on Windows) */
  const hubHandle = () => {
    try {
      const w = ctx.game.get("main", "win");
      if (!w || typeof w.getNativeWindowHandle !== "function" || (w.isDestroyed && w.isDestroyed())) return null;
      const b = w.getNativeWindowHandle();
      if (!b || !b.length) return null;
      const n = b.length >= 8 ? b.readBigUInt64LE(0) : BigInt(b.readUInt32LE(0));
      return n > 0n ? n.toString() : null;
    } catch (e) {
      return null;
    }
  };
  /** our own call of the game's hubBack: it runs as it is (see main:hubBack below) */
  let ours = false;
  const hubBack = () => {
    const back = mainFn("hubBack");
    ours = true;
    try {
      if (back) back();
    } catch (e) {
      /* the window is gone */
    } finally {
      ours = false;
    }
    return !!back;
  };
  /** the hub asked for once (front.js). alone: a second way when Windows says no, at most one time */
  const askHub = (/** @type {any} */ o) => {
    let alone = false;
    return FRONT.wish({
      name: "the hub",
      log: ctx.log,
      timers: hubTimers,
      ...o,
      ask: (/** @type {any} */ done, /** @type {any} */ how) => {
        const h = hubHandle();
        if (h) return module.exports.focusWindow(h, done, how);
        // no window of its own: the menu inside Rocket League opens, or this is no Windows
        hubBack();
        if (!(ctx.menu && ctx.menu.inGame)) done("ok");
      },
      got: () => hubHandle() && focusHubPage(),
      // the game's own way (on top for a moment) sometimes works where Windows refused ours
      failed: () => {
        if (!alone) hubBack();
        alone = true;
      },
    });
  };
  const leaveHub = () => {
    for (const t of hubTimers.splice(0)) clearTimeout(t);
  };
  /** @param {string} [why] @param {any} [how] */
  const toHub = (why = "series over", how = {}) => {
    if (!mainFn("hubBack")) return;
    leaveHub();
    let held = false;
    const may = () => {
      const st = ctx.game.state();
      // a new match was started in the meantime: Rocket League is where the player wants to be
      if (!st || st.pendingMatch != null) return false;
      // or they play something else there already
      const bm = bmStatus();
      if (bm && bm.alive && /^(online|training)$/.test(String(bm.where))) return false;
      // the game shows the next ranked match (hold to search again) or searches it: the player stays in the game
      const ranked = ctx.services.has("ranked") ? ctx.services.get("ranked") : null;
      let holds = false;
      try {
        holds = !!(ranked && typeof ranked.nextHolds === "function" && ranked.nextHolds());
      } catch (e) {
        holds = false;
      }
      if (holds && !held) ctx.log.info(`${why}: the next ranked match shows in the game, the hub stays behind it`);
      if (holds) held = true;
      return !holds;
    };
    // Not at once: after the final whistle Rocket League has its own moment (the winners celebrate and drive
    // around, then the scoreboard). The hub comes after it, once. The later moments are for a try that did not work:
    // Windows refused it, or the player holds Tab and reads the scoreboard.
    const delay = hubDelayMs();
    askHub({ why, may, how: { polite: true, ...how }, delays: [delay, delay + 2500, delay + 5500, delay + 9500] });
  };
  undo.push(() => {
    for (const t of hubTimers.splice(0)) clearTimeout(t);
  });

  // ---- the next match: Rocket League to the front ----
  // The hub is in front after a series (see above). When the next match starts in the open Rocket League, no
  // new game window opens that would take the focus, so the game would stay behind the hub. We bring it
  // forward: a short PowerShell call (started by the hub, which is the foreground app at that moment, so
  // Windows lets it hand the focus over), a few times while the match loads, and only while a match is on.
  // When Rocket League has to start first (it was closed), it is not there yet in those first seconds, and a
  // game started through its launcher and RLBot does not take the focus by itself: then the hub's own
  // "match loaded" status (step "tracking") is the moment, just before the countdown, and we try again there.
  /** @type {any[]} */
  const gameTimers = [];
  let focusSeq = 0;
  /** @param {number[]} delays @param {string} why */
  const bringGame = (delays, why) => {
    if (!setting("enabled") || !setting("gameToFront")) return;
    for (const t of gameTimers.splice(0)) clearTimeout(t);
    leaveHub();
    const seq = ++focusSeq;
    FRONT.wish({
      name: "Rocket League",
      why,
      delays,
      log: ctx.log,
      timers: gameTimers,
      may: () => {
        if (seq !== focusSeq) return false;
        const st = ctx.game.state();
        if (!st || st.pendingMatch == null) return false; // the match is over or was cancelled: leave the focus alone
        // the intro before a final runs in the hub's window while the match loads (walkout): Rocket League comes to the
        // front when it is through, at the latest with "match loaded"
        const intro = ctx.services.has("walkout") ? ctx.services.get("walkout") : null;
        return !(intro && intro.covers());
      },
      ask: (done, how) => module.exports.focusRocketLeague(done, how),
    });
  };
  // ---- the windows for other plugins (co-op: the search on every hub, then the game on every PC) ----
  // toGame: Rocket League to the front (a few tries while it loads: it may take the focus back once); toHub: the hub
  // now (no waiting for a podium, no "the game holds it": the caller knows the player wants the hub). Each answer
  // goes to the log once. The player's own focus is never fought: a few tries, then it is left as it is.
  /** @type {any[]} */
  const svcTimers = [];
  let svcSeq = 0;
  let endSeq = 0;
  /** @param {"game"|"hub"} to @param {string} why @param {number[]} delays @param {boolean} [asked] by the player */
  /** Rocket League is being closed to be opened again: nobody takes it for "the player closed it" */
  let again = false;
  const svcFocus = (to, why, delays, asked = false) => {
    if (!asked && (!setting("enabled") || (to === "game" && !setting("gameToFront")))) return false;
    for (const t of svcTimers.splice(0)) clearTimeout(t);
    leaveHub();
    if (to !== "game") for (const t of gameTimers.splice(0)) clearTimeout(t);
    const seq = ++svcSeq;
    const o = { why, delays, may: () => seq === svcSeq, timers: svcTimers };
    if (to === "game") FRONT.wish({ ...o, name: "Rocket League", log: ctx.log, ask: (done, how) => module.exports.focusRocketLeague(done, how) });
    else askHub({ ...o, how: { polite: !asked } });
    return true;
  };

  // ---- the base game's own "hub to the front" ----
  // The game calls its hubBack the moment a result is read, right at the final whistle, and whenever a match start is
  // called off or fails. That is a window on top of a full-screen Rocket League: the player is thrown out while the
  // winners still celebrate, whatever "Back to the career menu afterwards" says and whatever key is held (jalon, after
  // two fixes of ours that only looked at our own switches). With Rocket League open these go our way.
  /** what the game is doing while it calls hubBack: a status it sends, a result it reads */
  let status = /** @type {{ phase: any } | null} */ (null);
  let result = /** @type {{ paused: boolean } | null} */ (null);
  const during = (/** @type {string} */ id, /** @type {(args: any[]) => void} */ set, /** @type {() => void} */ reset) => {
    if (!ctx.hooks.has(id)) return;
    ctx.hooks.around(id, (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      set(args);
      try {
        return next(...args);
      } finally {
        reset();
      }
    });
  };
  during("main:sendStatus", (a) => (status = { phase: a[0] }), () => (status = null));
  during("main:tryApplyResultFile", (a) => (result = { paused: !!(a[0] && a[0].paused) }), () => (result = null));
  const gameOpen = () => {
    const bm = bmStatus();
    return !!(bm && bm.alive) || running !== false;
  };
  if (ctx.hooks.has("main:hubBack")) {
    ctx.hooks.around("main:hubBack", (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      const w = ctx.game.get("main", "win");
      const there = !!(w && typeof w.isFocused === "function" && w.isFocused());
      if (ours || there || !(status || result) || (ctx.menu && ctx.menu.inGame) || !setting("enabled") || !gameOpen()) return next(...args);
      if (status && status.phase === "error") {
        // the hub says what went wrong: the player has to see it
        leaveHub();
        askHub({ why: "the match has a problem", may: () => true, how: { polite: true }, delays: [0, 2500, 5500] });
      } else if (!setting("hubToFront")) ctx.log.info("the game wanted the hub in front: it stays behind (switched off in the settings)");
      else if (status || (result && result.paused)) toHubSoon("the match was called off");
      else {
        // the series is over: its card and the celebration come first, then closeGameAfterSeries brings the hub. If that
        // does not come, the hub does after a while
        ctx.log.info("result read: the hub waits behind Rocket League for the series card");
        const seq = ++endSeq;
        const t = setTimeout(() => seq === endSeq && toHub(), hubDelayMs() + 9000);
        if (t && typeof t.unref === "function") t.unref();
        hubTimers.push(t);
      }
      return undefined;
    });
  } else ctx.log.warn("hubBack not found in this game version: the game brings the hub to the front by itself after a match");
  function toHubSoon(/** @type {string} */ why) {
    leaveHub();
    askHub({ why, may: () => (ctx.game.state() || {}).pendingMatch == null, how: { polite: true }, delays: [0, 2500, 5500] });
  }
  ctx.services.provide("rl-window", {
    toGame: (/** @type {string} */ why) => svcFocus("game", String(why || "asked"), [0, 1500, 4000]),
    /** the player pressed a button for it: also when "Rocket League to the front" is off */
    front: (/** @type {string} */ why) => svcFocus("game", String(why || "asked"), [0, 1200], true),
    toHub: (/** @type {string} */ why) => svcFocus("hub", String(why || "asked"), [0, 1200]),
    /** the process list, asked now: true, false, null (cannot be told) */
    running: () => module.exports.rlRunningAsync(),
    /** the player quits: it may close by itself first, then it is closed */
    close: () => module.exports.quitRocketLeague(),
    /** surely not running, and nobody opens it right now */
    closed: () => running === false && !opening && !again && rlNow.state === "closed",
    /** the hub opens it right now: its menu is not there yet */
    opening: () => !!opening || again,
    /** the hub's page keeps its pace behind a full-screen game for so long (it searches a match there) */
    awake: (/** @type {number} */ ms) => stayAwake(ms),
    /** was the open one started for the hub (with RLBot's link, so without EAC, and BakkesMod loads)? null: cannot be told */
    forUs: () => module.exports.startedForRlbot(),
    /** closes it and opens it the hub's way: a new version of our plugin only gets in while it is closed */
    restart: async (/** @type {{ bakkes?: boolean }} */ o) => {
      if (again || opening) return false;
      again = true;
      try {
        ctx.log.info(o && o.bakkes ? "Rocket League with the hub: once more, with a fresh BakkesMod (the open one does not answer)" : "Rocket League with the hub: once more, for BoostHub's new plugin");
        await module.exports.quitRocketLeague();
        if (o && o.bakkes) await module.exports.closeBakkesMod();
      } finally {
        openWithHub(true).catch((e) => ctx.log.warn("Rocket League with the hub:", e));
        again = false;
      }
      return true;
    },
    /** closes one that has no RLBot link and opens it with the link; true once it is there */
    relink: async (/** @type {string} */ why) => {
      if (again || opening) return false;
      again = true;
      try {
        ctx.log.info(`Rocket League with the hub: once more, with RLBot's link (${why || "asked"})`);
        await module.exports.quitRocketLeague();
        await openWithHub(true);
      } finally {
        again = false;
      }
      return (await module.exports.startedForRlbot()) === true;
    },
    /** opens Rocket League the way the hub does (nothing when it is open) */
    open: (/** @type {{ front?: boolean }} */ o) => {
      openWithHub(true, o && o.front ? "game" : "hub").catch((e) => ctx.log.warn("Rocket League with the hub:", e));
    },
  });
  undo.push(() => {
    for (const t of svcTimers.splice(0)) clearTimeout(t);
  });

  const onEvent = ctx.events && typeof ctx.events.on === "function" ? ctx.events.on.bind(ctx.events) : () => null;
  // A match waits for its last bot, and until then Rocket League shows a loading screen or an empty arena: "it froze"
  // is what a player says then. So the log names who is missing, while it lasts (a killed hub writes nothing after).
  /** @type {any[]} */
  const waitTimers = [];
  const waitOver = () => {
    for (const t of waitTimers.splice(0)) clearTimeout(t);
  };
  const watchStart = () => {
    waitOver();
    for (const s of module.exports.WAIT_LOG_S) {
      const t = setTimeout(() => {
        try {
          const st = ctx.game.state();
          if (!st || st.pendingMatch == null) return waitOver();
          const fs = require("fs");
          const app = ctx.game.get("main", "app");
          const file = app && typeof app.getPath === "function" ? require("path").join(app.getPath("userData"), "rlbot-last-run.log") : "";
          const text = file && fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
          ctx.log.warn(`the match has not loaded after ${s} s: ${waitingFor(text)}`);
        } catch (e) {
          ctx.log.debug("what the match waits for is unknown:", e);
        }
      }, s * 1000);
      if (t && typeof t.unref === "function") t.unref();
      waitTimers.push(t);
    }
  };
  const offMatch = onEvent("game:match-starting", () => {
    bringGame([400, 2500, 6000], "next match");
    watchStart();
  });
  undo.push(() => {
    waitOver();
    for (const t of gameTimers.splice(0)) clearTimeout(t);
    if (typeof offMatch === "function") offMatch();
  });
  if (mainFn("sendStatus")) {
    ctx.hooks.around("main:sendStatus", (/** @type {Function} */ next, /** @type {any[]} */ ...args) => {
      const out = next(...args);
      if (args[0] === "error" || isMatchLoadedStatus(args)) waitOver();
      // why a match did not start stands in the log: a report "it does not start" says nothing else
      if (args[0] === "error") ctx.log.warn(`the match did not start: ${String(args[1] || "no reason given").replace(/\s+/g, " ").slice(0, 300)}`);
      try {
        const st = ctx.game.state();
        if (isMatchLoadedStatus(args) && st && st.pendingMatch != null) bringGame([0, 1500, 4000], "match loaded");
      } catch (e) {
        /* the status itself went out: the focus is a nicety */
      }
      return out;
    });
  } else {
    ctx.log.warn("sendStatus not found in this game version: a freshly started Rocket League may stay behind the hub");
  }

  // ---- event posters stay up while Rocket League stays open ----
  const boardsMod = gameModule(ctx, "./boards");
  let postersKept = false;
  if (boardsMod && typeof boardsMod.cleanup === "function" && !boardsMod.cleanup.__keepRlOpen) {
    const originalCleanup = boardsMod.cleanup;
    /** @this {any} */
    const wrappedCleanup = function (/** @type {any} */ reason) {
      if (reason === "series over" && keepAfter("afterSeries")) {
        postersKept = true;
        ctx.log.info("series over: the event posters stay up, so the next match needs no Rocket League restart");
        return { removed: 0, stuck: 0 };
      }
      if (typeof reason === "string" && reason !== "series over") postersKept = false;
      return originalCleanup.apply(this, arguments);
    };
    // @ts-ignore
    wrappedCleanup.__keepRlOpen = true;
    boardsMod.cleanup = wrappedCleanup;
    undo.push(() => {
      if (boardsMod.cleanup === wrappedCleanup) boardsMod.cleanup = originalCleanup;
      // the hub quits (or the plugin is switched off): take kept posters down, as the game would have
      if (postersKept) {
        postersKept = false;
        try {
          originalCleanup.call(boardsMod, "series over (kept open, hub closing)");
        } catch (e) {
          /* best effort: the game cleans up at its next start */
        }
      }
    });
  } else if (!boardsMod) {
    ctx.log.warn("the event poster module was not found: a new series may still restart Rocket League");
  }

  // ---- a new series in another arena (or of another event): no restart for the posters ----
  // The game builds the posters for the arenas of the new series and restarts an open Rocket League when the
  // poster files change (another arena, another event, or none at all). Rocket League only knows the files that
  // were there when it started, so a file put in later is not seen without that restart, and one taken away
  // while it runs could be missed when that arena loads. While Rocket League stays open we leave the files alone:
  // arenas that have a poster keep it, the others show the stock boards, and the new posters come with the next
  // fresh start. "posterRestart" lets the game restart for them as before.
  if (boardsMod && typeof boardsMod.prepareForMatch === "function" && !boardsMod.prepareForMatch.__keepRlOpen) {
    const originalPrepare = boardsMod.prepareForMatch;
    let toldFor = null;
    /** @this {any} */
    const wrappedPrepare = function (/** @type {any} */ opts) {
      if (!postersWanted(ctx)) {
        // none go in; those that are there go, as soon as Rocket League lets go of them
        if (!module.exports.rlRunning()) boardsMod.cleanup("no posters wanted");
        return { slug: null, changed: false, stuck: false, rcon: [] };
      }
      if (!keepAfter("afterSeries") || ctx.settings.get("posterRestart") === true || !module.exports.rlRunning()) {
        return originalPrepare.apply(this, arguments);
      }
      const kept = keepPosters(boardsMod, opts);
      const fxId = opts && opts.fx ? opts.fx.id : null;
      if (!kept.exact && toldFor !== fxId) {
        toldFor = fxId;
        ctx.log.info(
          `next match: Rocket League stays open, the arena posters stay as they are (${kept.wanted || "none"} wanted, ` +
            `${kept.kept || "none"} up${kept.missing.length ? `; no poster in ${kept.missing.join(", ")}` : ""}): ` +
            "the new ones come with the next fresh start of the game"
        );
      }
      return kept.result;
    };
    // @ts-ignore
    wrappedPrepare.__keepRlOpen = true;
    boardsMod.prepareForMatch = wrappedPrepare;
    undo.push(() => {
      if (boardsMod.prepareForMatch === wrappedPrepare) boardsMod.prepareForMatch = originalPrepare;
    });
  }

  // ---- after training ----
  const watchMod = gameModule(ctx, "./setup/drill-game-watch");
  if (watchMod && typeof watchMod.watchGame === "function" && !watchMod.watchGame.__keepRlOpen) {
    const original = watchMod.watchGame;
    const wrapped = wrapWatchGame(original, {
      keep: () => keepAfter("afterTraining"),
      isClosing: () => {
        const drills = ctx.game.get("main", "drills");
        const st = drills && typeof drills.status === "function" ? drills.status() : null;
        return !!(st && st.phase === "closing");
      },
      onKept: () => ctx.log.info("drill over: Rocket League stays open"),
      isLoading: () => {
        const drills = ctx.game.get("main", "drills");
        const st = drills && typeof drills.status === "function" ? drills.status() : null;
        return !!(st && setting("enabled") && (st.phase === "launching" || st.phase === "loading"));
      },
      onHidden: () =>
        module.exports.showRocketLeague((/** @type {string} */ res) => {
          if (res === "ok" || res === "fail") ctx.log.info(`Rocket League was minimised while a drill loads: brought back (${res})`);
        }),
    });
    watchMod.watchGame = wrapped;
    undo.push(() => {
      if (watchMod.watchGame === wrapped) watchMod.watchGame = original;
    });
    if (ctx.game.get("main", "drills")) {
      // drills.js read the watcher already (the core was started late): our wrapper only reaches the next start
      ctx.log.warn("the drills were set up before this plugin: after training takes effect after a restart");
    }
  } else if (!watchMod) {
    ctx.log.warn("the drill window watcher was not found: Rocket League still closes after training");
  }

  // ---- a drill in the open game: Rocket League to the front ----
  // The first drill starts Rocket League, and the new game window takes the focus by itself. A later one runs in
  // the game that stayed open: nothing takes the focus, and the hub (with its loading cover) stays in front of the
  // ready drill. When the drill turns "ready", we bring the game forward, a few times while it settles.
  let drillPhase = null;
  /** @type {any[]} */
  const drillTimers = [];
  const bringDrill = () => {
    for (const t of drillTimers.splice(0)) clearTimeout(t);
    FRONT.wish({
      name: "Rocket League",
      why: "drill ready",
      delays: [0, 1200, 3000],
      log: ctx.log,
      timers: drillTimers,
      may: () => {
        const drills = ctx.game.get("main", "drills");
        const st = drills && typeof drills.status === "function" ? drills.status() : null;
        return !!st && st.phase === "ready"; // else the drill ended or was cancelled: leave the focus alone
      },
      ask: (done, how) => module.exports.focusRocketLeague(done, how),
    });
  };
  const drillWatch = setInterval(() => {
    try {
      const drills = ctx.game.get("main", "drills");
      const st = drills && typeof drills.status === "function" ? drills.status() : null;
      const phase = (st && st.phase) || null;
      if (phase === drillPhase) return;
      // the hub says why in its own log only; the one a player sends is this one
      if (drillPhase && !phase && st && st.error) ctx.log.warn(`the drill (${st.kind || "?"}) did not start, stopped while "${drillPhase}": ${String(st.error).replace(/\s+/g, " ").slice(0, 300)}`);
      drillPhase = phase;
      if (phase === "ready" && setting("enabled") && setting("gameToFront")) bringDrill();
    } catch (e) {
      /* no drills in this game version */
    }
  }, 700);
  if (drillWatch && typeof drillWatch.unref === "function") drillWatch.unref();
  undo.push(() => {
    clearInterval(drillWatch);
    for (const t of drillTimers.splice(0)) clearTimeout(t);
  });

  return {
    deactivate() {
      for (const fn of undo.splice(0)) {
        try {
          fn();
        } catch (e) {
          /* best effort */
        }
      }
    },
  };
};

/**
 * One of the game's main-process modules (setup/drill-game-watch.js, boards/), loaded through the game's own
 * require: the same module instance the game's main.js and drills.js use.
 * @param {any} ctx
 * @param {string} id
 */
function gameModule(ctx, id) {
  try {
    const req = ctx.game.get("main", "require");
    if (typeof req !== "function") return null;
    const mod = req(id);
    return mod && typeof mod === "object" ? mod : null;
  } catch (e) {
    return null;
  }
}

/** may the event posters go into Rocket League's folder? The setting, and on a new install the setup asks first @param {any} ctx */
function postersWanted(ctx) {
  const first = require("../../boot/first-setup");
  return ctx.settings.get("eventPosters") !== false && !first.waits(first.dirOf(ctx), "posters");
}

/**
 * What the posters of the next match are while Rocket League stays open: the files in the game's poster folder
 * are left as they are. An arena of the series that has a file keeps that poster (the ads stay off so it shows);
 * the result has the shape of boards.prepareForMatch's, never "changed", so nothing restarts the game.
 * `exact`: the files are the ones the game would have put up anyway (same event, every arena of the series).
 * @param {any} boardsMod the game's boards module
 * @param {any} opts prepareForMatch's argument: { state, fx, upks } (older: { upk })
 */
function keepPosters(boardsMod, opts) {
  const fs = require("fs");
  const path = require("path");
  let dir = null;
  try {
    const cfg = typeof boardsMod.cfg === "function" ? boardsMod.cfg() : null;
    dir = cfg && typeof cfg.modsDir === "string" ? cfg.modsDir : null;
  } catch (e) {
    dir = null;
  }
  /** @type {string[]} */
  let present = [];
  /** @type {any} */
  let manifest = null;
  if (dir) {
    try {
      present = fs.readdirSync(dir).filter((n) => /\.upk$/i.test(n));
    } catch (e) {
      present = [];
    }
    try {
      manifest = JSON.parse(fs.readFileSync(path.join(dir, "MANIFEST.json"), "utf8"));
    } catch (e) {
      manifest = null;
    }
  }
  /** @type {string[]} */
  const upks = Array.isArray(opts && opts.upks) ? opts.upks.map(String) : opts && opts.upk ? [String(opts.upk)] : [];
  const has = new Set(present.map((n) => n.toLowerCase()));
  const covered = upks.filter((u) => has.has(`${u}.upk`.toLowerCase()));
  let wanted = null;
  try {
    wanted = typeof boardsMod.posterSlugFor === "function" ? boardsMod.posterSlugFor(opts && opts.state, opts && opts.fx) || null : null;
  } catch (e) {
    wanted = null;
  }
  const kept = manifest && typeof manifest.slug === "string" && present.length ? manifest.slug : null;
  const on = !!kept && covered.length > 0;
  return {
    result: { slug: on ? kept : null, changed: false, stuck: false, rcon: on && Array.isArray(boardsMod.AD_SUPPRESS) ? boardsMod.AD_SUPPRESS.slice() : [] },
    exact: (wanted || null) === kept && covered.length === upks.length && (!kept || present.length === covered.length),
    wanted,
    kept,
    missing: kept ? upks.filter((u) => !covered.includes(u)) : [],
  };
}

/** the team size of a fixture, by the game's own teamSizeOf (null when unknown) */
function sizeOf(/** @type {any} */ teamSizeOf, /** @type {any} */ fixture) {
  if (!fixture || typeof fixture !== "object") return null;
  try {
    const n = typeof teamSizeOf === "function" ? Number(teamSizeOf(fixture)) : Number(fixture.teamSize) || 3;
    return [1, 2, 3].includes(n) ? n : null;
  } catch (e) {
    return null;
  }
}

/**
 * Close Rocket League and the RLBot server and wait until they are gone (at most 15 s).
 * Never inside a test run: the node test runner (NODE_TEST_CONTEXT) or a test's forced answer (RLC_KEEP_RL_RUNNING)
 * only counts the close (closeCount), so a test can never end the game someone is playing on the same PC.
 */
async function closeRocketLeague() {
  if (process.env.NODE_TEST_CONTEXT || process.env.RLC_KEEP_RL_RUNNING != null) {
    module.exports.closeCount = (module.exports.closeCount || 0) + 1;
    return;
  }
  if (process.platform !== "win32") return;
  const cp = require("child_process");
  for (const exe of ["RocketLeague.exe", "RLBotServer.exe"]) {
    try {
      cp.execFileSync("taskkill", ["/IM", exe, "/F"], { windowsHide: true, timeout: 5000, stdio: "ignore" });
    } catch (e) {
      /* not running */
    }
  }
  for (let i = 0; i < 30 && module.exports.rlRunning(); i++) await new Promise((r) => setTimeout(r, 500));
  // a moment for Steam / Epic to see the game is gone
  await new Promise((r) => setTimeout(r, 1500));
}

/** Close Rocket League as its own window's X does and give it a few seconds; what is left then goes the hard way. */
async function quitRocketLeague() {
  if (!process.env.NODE_TEST_CONTEXT && process.env.RLC_KEEP_RL_RUNNING == null && process.platform === "win32") {
    await new Promise((done) => require("child_process").execFile("taskkill", ["/IM", "RocketLeague.exe"], { windowsHide: true, timeout: 5000 }, () => done(null)));
    for (let i = 0; i < 10 && (await module.exports.rlRunningAsync()) === true; i++) await new Promise((r) => setTimeout(r, 400));
  }
  return module.exports.closeRocketLeague();
}

/**
 * Ends a BakkesMod that hangs: it stays open for days and then no longer gets into Rocket League, so nothing of ours is
 * to be seen there (issue 220: closing it in the task manager helped). Only when the player pressed for it; the way
 * Rocket League is opened starts it again. Never inside a test run.
 */
async function closeBakkesMod() {
  if (process.env.NODE_TEST_CONTEXT || process.env.RLC_KEEP_RL_RUNNING != null) {
    module.exports.closeBakkesCount = (module.exports.closeBakkesCount || 0) + 1;
    return;
  }
  if (process.platform !== "win32") return;
  await new Promise((done) => require("child_process").execFile("taskkill", ["/IM", "BakkesMod.exe", "/F"], { windowsHide: true, timeout: 5000 }, () => done(null)));
}

/** was the open Rocket League started with RLBot's link (-rlbot on its command line); null: unknown */
function startedForRlbot() {
  return new Promise((resolve) => {
    if (process.platform !== "win32" || process.env.NODE_TEST_CONTEXT) return resolve(null);
    require("child_process").execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", "(Get-CimInstance Win32_Process -Filter \"name='RocketLeague.exe'\" | Select-Object -First 1).CommandLine"],
      { windowsHide: true, timeout: 8000 },
      (err, out) => resolve(err ? null : /(^|\s)-rlbot(\s|$)/i.test(String(out || "")))
    );
  });
}

/** is Rocket League running (Windows; asked right now, so the answer is the moment's); the tests set the answer */
function rlRunning() {
  const forced = process.env.RLC_KEEP_RL_RUNNING;
  if (forced === "1" || forced === "0") return forced === "1";
  if (process.platform !== "win32") return false;
  try {
    const out = require("child_process").execFileSync("tasklist", ["/FI", "IMAGENAME eq RocketLeague.exe", "/NH", "/FO", "CSV"], {
      windowsHide: true,
      timeout: 5000,
      encoding: "utf8",
    });
    return /"RocketLeague\.exe"/i.test(String(out));
  } catch (e) {
    return false;
  }
}

/**
 * What the header's Rocket League chip shows. In: opening (the hub opens it now: "launching" | "waiting"), running
 * (the process list: true | false | null unknown), plugin (our BakkesMod plugin's status: { alive, where } or null
 * when it is off or not installed), pending (a match is being started), hasPlugin (the plugin is on and installed).
 * Out: { state, where?, step? } with state
 *   closed    Rocket League is not running
 *   starting  it is being opened (step launching | waiting: open, waiting for BakkesMod)
 *   waiting   it runs, our plugin has not answered yet (BakkesMod is still coming in)
 *   open      it runs and there is no plugin to ask (switched off): nothing more to know
 *   ready     our plugin answers: menu, freeplay, training or replay
 *   match     our plugin answers from a match (offline-match, online)
 * `guest` with "ready": it runs on the guest profile (guestOf), a click opens it again with the account.
 * @param {{ opening?: string|null, running?: boolean|null, plugin?: any, pending?: boolean, hasPlugin?: boolean, guest?: boolean }} p
 */
function rlView({ opening = null, running = null, plugin = null, pending = false, hasPlugin = false, guest = false }) {
  if (plugin && plugin.alive) {
    const where = String(plugin.where || "");
    if (where === "offline-match" || where === "online") return { state: "match", where };
    const view = { state: "ready", where: ["freeplay", "training", "replay"].includes(where) ? where : "menu" };
    return guest && !pending ? { ...view, guest: true } : view;
  }
  if (opening) return { state: "starting", step: opening === "waiting" ? "waiting" : "launching" };
  if (running === true) return hasPlugin ? { state: pending ? "starting" : "waiting", step: "waiting" } : { state: "open" };
  if (pending) return { state: "starting", step: "launching" };
  return { state: "closed" };
}

/** is Rocket League running (the process list, without blocking the hub); null when it cannot be told */
function rlRunningAsync() {
  const forced = process.env.RLC_KEEP_RL_RUNNING;
  if (forced === "1" || forced === "0") return Promise.resolve(forced === "1");
  if (process.platform !== "win32") return Promise.resolve(false);
  return new Promise((resolve) => {
    require("child_process").execFile(
      "tasklist",
      ["/FI", "IMAGENAME eq RocketLeague.exe", "/NH", "/FO", "CSV"],
      { windowsHide: true, timeout: 5000, encoding: "utf8" },
      (/** @type {any} */ err, /** @type {string} */ out) => resolve(err ? null : /"RocketLeague\.exe"/i.test(String(out)))
    );
  });
}

/**
 * openGameInMenu's options when the hub opens Rocket League on its own (no match): its steps go to the log, never to
 * the hub's match status bar. That bar is for a match being started: nothing takes a line there down once the game
 * is open ("Rocket League is open. Waiting for BakkesMod and the career plugin..." stayed, with a Cancel button for
 * a match that does not exist).
 * @param {string} platform @param {(msg: string, phase: string) => void} log
 */
function openOptions(platform, log) {
  return { steam: platform !== "epic", plugin: true, say: (/** @type {string} */ phase, /** @type {string} */ msg) => log(String(msg || ""), phase) };
}

/**
 * What Rocket League's log says about the sign-in to Epic: "ok", "code used" (the one-time code was taken already),
 * "failed" (anything else: no internet, Epic down) or null (nothing yet).
 * @param {string} text
 */
function signInOf(text) {
  const all = [...String(text || "").matchAll(/Eos login result '(\w+)'/g)];
  if (!all.length) return null;
  const last = all[all.length - 1][1];
  return /Success$/.test(last) ? "ok" : /ExchangeCode/.test(last) ? "code used" : "failed";
}

/**
 * Does Rocket League's log say it runs on the guest profile? true: its settings came from "SaveData.save" (an account
 * has a file of its own name) and the sign-in did not work; false: the player's own; null: not said (yet).
 * A used-up sign-in code alone is no guest: the account's own file is loaded all the same.
 * @param {string} text
 */
function guestOf(text) {
  const files = [...String(text || "").matchAll(/SaveFileName=\(([^)\r\n]*)\)/g)];
  if (!files.length) return null;
  if (!/(^|[\\/])SaveData\.save$/i.test(files[files.length - 1][1].trim())) return false;
  const is = signInOf(text);
  return is ? is !== "ok" : null;
}

/** for the log @param {boolean | null} is */
const profileWord = (is) => (is === true ? "the guest's (60 pictures a second, standard camera)" : is === false ? "your own" : "unknown");

/** guestOf for the open Rocket League; asked again for a moment while its log does not say it yet @param {{ file?: string, waitMs?: number, everyMs?: number }} [o] */
async function guestGame(o = {}) {
  if (!o.file && process.env.NODE_TEST_CONTEXT) return null; // never the real log in a test
  const until = Date.now() + (o.waitMs == null ? 4000 : o.waitMs);
  for (;;) {
    const is = guestOf(logHead(o.file || launchLog()));
    if (is !== null || Date.now() >= until) return is;
    await new Promise((r) => setTimeout(r, o.everyMs || 1000));
  }
}

/** Rocket League's log of its last start */
function launchLog() {
  const path = require("path");
  let docs = "";
  try {
    docs = require("electron").app.getPath("documents");
  } catch (e) {
    docs = path.join(require("os").homedir(), "Documents");
  }
  return path.join(docs, "My Games", "Rocket League", "TAGame", "Logs", "Launch.log");
}

/** its start, "" without one: the sign-in and the profile come in the first seconds @param {string} file */
function logHead(file) {
  const fs = require("fs");
  try {
    const fd = fs.openSync(file, "r");
    try {
      const buf = Buffer.alloc(256 * 1024);
      return buf.toString("latin1", 0, fs.readSync(fd, buf, 0, buf.length, 0));
    } finally {
      fs.closeSync(fd);
    }
  } catch (e) {
    return "";
  }
}

/**
 * Is somebody signed in to Steam? Steam writes the account it runs with into the registry (ActiveUser, 0 while it signs
 * in). Waits for it a while; null when it cannot be told (no such value).
 * @param {() => boolean} [wanted] @param {{ ask?: () => Promise<string>, waitMs?: number, everyMs?: number }} [o]
 */
async function steamSignedIn(wanted = () => true, o = {}) {
  if (!o.ask && (process.env.NODE_TEST_CONTEXT || process.platform !== "win32")) return null;
  const ask =
    o.ask ||
    (() =>
      new Promise((resolve) =>
        require("child_process").execFile("reg", ["query", "HKCU\\Software\\Valve\\Steam\\ActiveProcess", "/v", "ActiveUser"], { windowsHide: true, timeout: 5000 }, (err, out) => resolve(err ? "" : String(out || "")))
      ));
  const until = Date.now() + (o.waitMs == null ? 45000 : o.waitMs);
  for (;;) {
    const m = /ActiveUser\s+REG_DWORD\s+0x([0-9a-f]+)/i.exec(await ask());
    if (!m) return null;
    if (parseInt(m[1], 16) !== 0) return true;
    if (Date.now() >= until || !wanted()) return false;
    await new Promise((r) => setTimeout(r, o.everyMs || 1000));
  }
}

/**
 * The sign-in of the Rocket League opened after `since`. Its log is written in blocks, so the answer can come a few
 * seconds late: asked again for a while, then null (unknown: the game is used as it is).
 * @param {number} since @param {() => boolean} [wanted] @param {{ file?: string, waitMs?: number, everyMs?: number }} [o]
 */
async function signIn(since, wanted = () => true, o = {}) {
  if (!o.file && process.env.NODE_TEST_CONTEXT) return null; // never the real log in a test
  const fs = require("fs");
  const file = o.file || launchLog();
  const until = Date.now() + (o.waitMs == null ? 12000 : o.waitMs);
  for (;;) {
    try {
      // the start of the file is enough: the sign-in comes in the first seconds
      const is = fs.statSync(file).mtimeMs >= since ? signInOf(logHead(file)) : null;
      if (is) return is;
    } catch (e) {
      /* no log (yet) */
    }
    if (Date.now() >= until || !wanted()) return null;
    await new Promise((r) => setTimeout(r, o.everyMs || 500));
  }
}

/** how long a match may load before the log says what it waits for (seconds; a normal one is there after 5 to 20) */
const WAIT_LOG_S = [30, 60];

/**
 * What a match that does not load waits for, from the last run's log of RLBot: "4 of 5 bots ready, waiting for
 * bananahead (t0s0)". The names are of the bots behind our relay (bot-tuning): started, but not loaded yet.
 * @param {string} text
 */
function waitingFor(text) {
  // eslint-disable-next-line no-control-regex
  const s = String(text || "").replace(/\u001b\[[0-9;]*m/g, "");
  const ready = [...s.matchAll(/Agents ready: (\d+) \/ (\d+)/g)].pop();
  const names = (/** @type {string} */ word) => [...s.matchAll(new RegExp(`^\\[bots relay \\d+\\] (.+ \\(t\\ds\\d+\\)): ${word}, told the plugin`, "gm"))].map((m) => m[1]);
  const loaded = new Set(names("loaded"));
  const late = [...new Set(names("started"))].filter((n) => !loaded.has(n));
  // the server runs and never reached the game: Rocket League itself stands still (issue 78)
  if (/expecting Rocket League on port/.test(s) && !/Connected to Rocket League/.test(s)) return "Rocket League does not answer RLBot, no bot was started (is it frozen?)";
  if (!ready && !late.length) return "RLBot has not started a bot yet";
  const count = ready ? `${ready[1]} of ${ready[2]} bots ready` : "no bot ready yet";
  if (late.length) return `${count}, waiting for ${late.join(", ")}`;
  return ready && ready[1] === ready[2] ? `${count}, waiting for Rocket League` : count;
}

/**
 * The hub's "match loaded" status: sendStatus(phase, message, step) with step "tracking" ("Match loaded!
 * Connecting result tracking" and "Restarting the match so it counts from kickoff"). Rocket League is up and the
 * match is (about to be) on: the moment to bring the game forward.
 * @param {any[]} args
 */
function isMatchLoadedStatus(args) {
  if (!Array.isArray(args)) return false;
  const [phase, , step] = args;
  return step === "tracking" && (phase === "waiting" || phase === "starting");
}

module.exports.wrapWatchGame = wrapWatchGame;
module.exports.sizeOf = sizeOf;
module.exports.closeRocketLeague = closeRocketLeague;
module.exports.closeBakkesMod = closeBakkesMod;
module.exports.quitRocketLeague = quitRocketLeague;
module.exports.focusRocketLeague = FRONT.game;
module.exports.showRocketLeague = FRONT.shown;
module.exports.focusWindow = FRONT.window;
module.exports.isMatchLoadedStatus = isMatchLoadedStatus;
module.exports.waitingFor = waitingFor;
module.exports.WAIT_LOG_S = WAIT_LOG_S;
module.exports.openOptions = openOptions;
module.exports.signInOf = signInOf;
module.exports.signIn = signIn;
module.exports.guestOf = guestOf;
module.exports.guestGame = guestGame;
module.exports.steamSignedIn = steamSignedIn;
module.exports.rlView = rlView;
module.exports.rlRunningAsync = rlRunningAsync;
module.exports.keepPosters = keepPosters;
module.exports.rlRunning = rlRunning;
module.exports.startedForRlbot = startedForRlbot;

/** waits until no match is pending any more, at most PENDING_LOOKS looks long; true: it was called off */
module.exports.calledOff = async (/** @type {() => boolean} */ pending, looks = PENDING_LOOKS, ms = PENDING_MS) => {
  for (let i = 0; i < looks && pending(); i++) await new Promise((r) => setTimeout(r, ms));
  return !pending();
};
