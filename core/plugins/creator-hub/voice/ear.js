// @ts-check
"use strict";

/**
 * The microphone's helper (listen.ps1): a small process of Windows' own speech recognition that runs only while the player
 * streams and has switched it on. It works without the internet; nothing is recorded, written down or sent, what was heard is
 * a few words in this process's memory until the next ones come.
 *
 * Never under node --test: there it says "test" and starts nothing, unless a test brings its own `spawn`.
 */

const fs = require("fs");
const path = require("path");

const SCRIPT = path.join(__dirname, "listen.ps1");
const TRIES = 3;

/**
 * @param {{ dir: string, heard: (h: { text: string, alt: string[], conf: number, by: string, level: number }) => void, changed?: () => void,
 *   log?: { info: Function, warn: Function }, spawn?: any, now?: () => number }} o dir: where the lists of words may lie
 */
function createEar(o) {
  const now = o.now || (() => Date.now());
  const inert = !o.spawn && (!!process.env.NODE_TEST_CONTEXT || process.platform !== "win32");
  /** @type {any} */ let child = null;
  /** @type {any} */ let want = null;
  let state = "off"; // off, starting, on, none (no recognition for the language), nomic, broken, test
  let level = 0;
  let lang = "";
  let have = "";
  let last = { text: "", at: 0 };
  let fails = 0;
  let namesNow = "";
  /** @type {any} */ let again = null;

  const set = (/** @type {string} */ s) => {
    if (s === state) return;
    state = s;
    if (o.changed) o.changed();
  };
  const file = (/** @type {string} */ n) => path.join(o.dir, n);

  function line(/** @type {any} */ x) {
    if (x.t === "ready") ((lang = String(x.lang || "")), (fails = 0), set("on"));
    else if (x.t === "none") ((have = String(x.have || "")), set("none"));
    else if (x.t === "nomic") set("nomic");
    else if (x.t === "level") level = Number(x.v) || 0;
    else if (x.t === "heard" && x.text) {
      last = { text: String(x.text).slice(0, 120), at: now() };
      const alt = (Array.isArray(x.alt) ? x.alt : x.alt ? [x.alt] : []).map(String);
      o.heard({ text: String(x.text), alt, conf: Number(x.conf) || 0, by: String(x.by || "free"), level: Number(x.level) || 0 });
    }
  }
  function open() {
    if (!want || child) return;
    if (inert) return set("test");
    set("starting");
    try {
      fs.mkdirSync(o.dir, { recursive: true });
      fs.writeFileSync(file("words.txt"), want.words.join("\n"), "utf8");
      fs.writeFileSync(file("names.txt"), namesNow, "utf8");
    } catch (e) {
      if (o.log) o.log.warn("voice: the list of words could not be written:", e);
      return set("broken");
    }
    const spawn = o.spawn || require("child_process").spawn;
    const args = ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", SCRIPT, "-Lang", want.lang, "-Words", file("words.txt"), "-Names", file("names.txt"), "-Parent", String(process.pid)];
    const me = spawn("powershell.exe", args, { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    child = me;
    let rest = "";
    me.stdout.setEncoding("utf8");
    me.stdout.on("data", (/** @type {string} */ d) => {
      if (child !== me) return;
      const parts = (rest + d).split(/\r?\n/);
      rest = String(parts.pop()).slice(-4000);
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
    const gone = (/** @type {any} */ code) => {
      if (child !== me) return;
      child = null;
      level = 0;
      if (!want || state === "none") return;
      fails++;
      if (o.log && state !== "nomic") o.log.warn(`voice: the speech recognition ended (${code}) ${err.trim()}`);
      if (fails > TRIES && state !== "nomic") return set("broken");
      // (a microphone that is plugged in later is found by itself)
      again = setTimeout(() => ((again = null), open()), state === "nomic" ? 15000 : 2000 * fails);
      if (again && again.unref) again.unref();
    };
    me.on("error", gone);
    me.on("exit", gone);
  }
  function stop() {
    want = null;
    if (again) clearTimeout(again);
    again = null;
    fails = 0;
    level = 0;
    last = { text: "", at: 0 };
    const c = child;
    child = null;
    if (c) {
      try {
        c.kill();
      } catch (e) {
        /* it is gone already */
      }
    }
    set("off");
  }
  return {
    /** listen in this language ("de", "en") with these words; the same again changes nothing */
    start(/** @type {string} */ language, /** @type {string[]} */ words) {
      if (want && want.lang === language) return;
      stop();
      want = { lang: language, words };
      open();
    },
    /** names of this match and of this chat: taught while it runs */
    names(/** @type {string[]} */ list) {
      const text = [...new Set(list.map((n) => String(n || "").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim()).filter((n) => /\p{L}{2}/u.test(n)))].slice(0, 40).join("\n");
      if (text === namesNow) return;
      namesNow = text;
      if (!child) return;
      try {
        fs.writeFileSync(file("names.txt"), text, "utf8");
      } catch (e) {
        /* the names stay as they were */
      }
    },
    stop,
    view: () => ({ state, level, lang, have, heard: last.text, ago: last.at ? now() - last.at : null }),
  };
}

module.exports = { createEar, SCRIPT };
