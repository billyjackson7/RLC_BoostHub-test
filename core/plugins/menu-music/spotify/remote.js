// @ts-check
"use strict";

/**
 * Spotify's remote control: keeps the helper (spotify.ps1) while the player has chosen Spotify, knows what plays, and
 * decides what a match does to it (keep playing, quieter, pause). Spotify itself plays; BoostHub only presses its buttons
 * through Windows. Nothing goes to the internet and no account is asked for.
 *
 * Never under node --test: there it starts nothing, unless a test brings its own `spawn`.
 */

const path = require("path");

const SCRIPT = path.join(__dirname, "spotify.ps1");
const TRIES = 3;
/** how loud it stays: in a match when "quieter" is chosen, and while BoostHub plays something of its own (walkout, previews) */
const QUIET = 0.35;
const HELD = 0.15;
/** how often the helper looks: in the menu, and while a match is played */
const PACE = 1000;
const PACE_MATCH = 4000;
const BUTTONS = new Set(["toggle", "play", "pause", "next", "prev", "shuffle", "open"]);

const NOTHING = { there: true, open: false, ready: false, playing: false, title: "", artist: "", shuffle: null, volume: null };

/** @param {{ changed: () => void, log?: { info: Function, warn: Function }, spawn?: any }} o */
function createRemote(o) {
  const inert = !o.spawn && (!!process.env.NODE_TEST_CONTEXT || process.platform !== "win32");
  /** @type {any} */ let child = null;
  /** @type {any} */ let again = null;
  let want = false;
  let link = "off"; // off, starting, on, none (Windows has no media controls), broken
  let fails = 0;
  /** @type {any} */ let now = { ...NOTHING };
  let art = { song: "", url: "" };
  let match = false;
  let mode = "play"; // in a match: play, quiet, pause
  let held = false;
  let paused = false; // by us, for this match
  let own = false; // the player pressed a button in this match: theirs from then on
  let ducked = 1;

  const say = (/** @type {any} */ x) => {
    if (!child || link !== "on") return false;
    try {
      child.stdin.write(JSON.stringify(x) + "\n");
      return true;
    } catch (e) {
      return false;
    }
  };
  const songOf = (/** @type {any} */ s) => `${s.title}|${s.artist}`;

  /** quieter or not, and paused or not, as the match and the player's choice want it */
  function settle() {
    if (link !== "on") return;
    const factor = held ? HELD : match && mode === "quiet" ? QUIET : 1;
    if (factor !== ducked && say({ c: "duck", v: factor })) ducked = factor;
    if (match && mode === "pause") {
      if (now.playing && !paused && !own) paused = say({ c: "pause" });
    } else if (paused) {
      // only what we stopped starts again
      paused = false;
      if (!now.playing) say({ c: "play" });
    }
  }

  function line(/** @type {any} */ x) {
    if (x.t === "none") return void (link = "none", o.changed());
    if (x.t === "art") {
      art = { song: String(x.song || ""), url: /^data:image\/(png|jpeg);base64,/.test(x.url) ? x.url : "" };
      return o.changed();
    }
    if (x.t !== "state") return;
    const first = link !== "on";
    now = { there: !!x.there, open: !!x.open, ready: !!x.ready, playing: !!x.playing, title: String(x.title || ""), artist: String(x.artist || ""), shuffle: typeof x.shuffle === "boolean" ? x.shuffle : null, volume: typeof x.volume === "number" ? x.volume : null };
    if (first) {
      link = "on";
      fails = 0;
      ducked = 1;
      if (match) say({ c: "pace", v: PACE_MATCH });
      settle();
    }
    o.changed();
  }

  function open() {
    if (!want || child) return;
    if (inert) return;
    link = "starting";
    const spawn = o.spawn || require("child_process").spawn;
    const me = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    child = me;
    let rest = "";
    me.stdout.setEncoding("utf8");
    me.stdout.on("data", (/** @type {string} */ d) => {
      if (child !== me) return;
      const parts = (rest + d).split(/\r?\n/);
      rest = String(parts.pop());
      if (rest.length > 4e6) rest = "";
      for (const p of parts) {
        let x = null;
        try {
          x = JSON.parse(p);
        } catch (e) {
          continue; // not one of ours
        }
        line(x);
      }
    });
    let err = "";
    me.stderr.setEncoding("utf8");
    me.stderr.on("data", (/** @type {string} */ d) => (err = (err + d).slice(-600)));
    me.stdin.on("error", () => {}); // it went away while we wrote
    const gone = (/** @type {any} */ code) => {
      if (child !== me) return;
      child = null;
      now = { ...NOTHING };
      if (!want || link === "none") return;
      fails++;
      if (o.log) o.log.warn(`Spotify: the helper ended (${code}) ${err.trim()}`);
      link = fails > TRIES ? "broken" : "starting";
      o.changed();
      if (link === "broken") return;
      again = setTimeout(() => ((again = null), open()), 2000 * fails);
      if (again && again.unref) again.unref();
    };
    me.on("error", gone);
    me.on("exit", gone);
    o.changed();
  }

  function stop() {
    want = false;
    if (again) clearTimeout(again);
    again = null;
    fails = 0;
    const c = child;
    child = null;
    if (c) {
      try {
        c.stdin.end(); // it puts the volume back and ends by itself
      } catch (e) {
        /* it is gone already */
      }
      const t = setTimeout(() => {
        try {
          c.kill();
        } catch (e) {
          /* gone */
        }
      }, 5000);
      if (t && t.unref) t.unref();
    }
    link = "off";
    now = { ...NOTHING };
    art = { song: "", url: "" };
    paused = own = false;
    ducked = 1;
  }

  return {
    start() {
      if (want && link !== "broken") return;
      want = true;
      fails = 0;
      open();
    },
    /** @param {{ pause?: boolean }} [p] pause: the player went over to their own music, two at once would be noise */
    stop(p) {
      if (p && p.pause && now.playing) say({ c: "pause" });
      stop();
    },
    /** a button @param {string} what */
    press(what) {
      if (!BUTTONS.has(what)) return false;
      // the player decides: what they do in a match is not undone after it
      if (what !== "shuffle" && what !== "open") {
        paused = false;
        own = match;
      }
      return say({ c: what });
    },
    volume(/** @type {number} */ v) {
      return Number.isFinite(v) && say({ c: "volume", v: Math.max(0, Math.min(100, Math.round(v))) });
    },
    /** @param {{ match?: boolean, mode?: string, held?: boolean }} p */
    rules(p) {
      const was = match;
      if (p.match !== undefined) match = !!p.match;
      if (was !== match) own = false;
      if (p.mode !== undefined) mode = ["quiet", "pause"].includes(p.mode) ? p.mode : "play";
      if (p.held !== undefined) held = !!p.held;
      if (was !== match) say({ c: "pace", v: match ? PACE_MATCH : PACE });
      settle();
    },
    /** @param {string} [have] the song whose cover the window has already */
    view(have) {
      const song = songOf(now);
      const cover = art.url && art.song === song ? (have === song ? { song } : { song, url: art.url }) : null;
      return { link, ...now, paused, cover };
    },
  };
}

module.exports = { createRemote, SCRIPT, QUIET, HELD };
