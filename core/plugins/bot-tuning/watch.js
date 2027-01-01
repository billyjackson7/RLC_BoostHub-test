"use strict";

/**
 * The quick chat of the original bots (setting "originalChat"): starts relay/watcher.py once a match is on, one process
 * for the whole match. It joins RLBotServer as a silent guest; no bot gets anything in front of it (the file has the why).
 *
 * makeWatch({ log, python, script, env }):
 *   seen(match, part)   a bot of this match was built: what the chat needs to know from it ({ quick, timeline, tilt, name })
 *   gameBots(match)     the cars of this match are Rocket League's own bots (part.gameBots)
 *   forget()            a bot was built that talks by itself or not at all: nobody talks for this match's bots
 *   start(match, spec)  the match (or the next game of its series) is on
 *   stop()
 */

const cp = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

module.exports = function makeWatch({ log, python, script, env, spawn = (/** @type {any[]} */ ...a) => cp.spawn(...a) }) {
  /** what the bots of one match said about it */
  let match = null;
  let parts = [];
  /** @type {any} */
  let child = null;
  let count = 0;

  function seen(id, part) {
    // (matches with friends share one number: another kind of bots is another match)
    if (id !== match || (parts.length && !!parts[0].gameBots !== !!part.gameBots)) {
      match = id;
      parts = [];
    }
    parts.push(part);
  }

  function forget() {
    match = null;
    parts = [];
  }

  /** the parts as one: every car of a match has the same Quick Chat file, one opponent is marked for ranked's record */
  function together() {
    const marked = parts.find((p) => p.timeline) || {};
    return { quick: (parts.find((p) => p.quick) || {}).quick, timeline: marked.timeline, marked: marked.name, quickTilt: parts.some((p) => p.tilt), ...(parts.some((p) => p.gameBots) ? { gameBots: true } : {}) };
  }

  function stop() {
    const was = child;
    child = null;
    if (!was || was.exitCode != null) return;
    try {
      was.kill(); // our own process, by its handle
    } catch (e) {
      /* gone */
    }
  }

  function start(id, make) {
    stop(); // the last game's, if RLBotServer has not hung up on it yet
    if (id !== match || !parts.length) return false;
    const exe = python();
    if (!exe || !fs.existsSync(script)) return false;
    const file = path.join(os.tmpdir(), `boosthub-watch-${process.pid}-${++count}.json`);
    try {
      fs.writeFileSync(file, JSON.stringify({ v: 1, ...make(together()) }), "utf8");
      // detached: the match goes on when the hub is closed, and so do its bots; it ends with the match
      const p = (child = spawn(exe, [script, file], { cwd: path.dirname(exe), env: env(), detached: true, windowsHide: true, stdio: "ignore" }));
      p.on("error", (/** @type {any} */ e) => {
        if (child === p) child = null;
        log.warn("original bots: their quick chat did not start:", e);
      });
      p.on("exit", () => child === p && (child = null));
      if (typeof p.unref === "function") p.unref();
      return true;
    } catch (e) {
      log.warn("original bots: their quick chat did not start:", e);
      fs.rm(file, { force: true }, () => {});
      return false;
    }
  }

  const gameBots = (/** @type {any} */ id) => id === match && parts.some((p) => p.gameBots);

  return { seen, gameBots, forget, start, stop };
};
