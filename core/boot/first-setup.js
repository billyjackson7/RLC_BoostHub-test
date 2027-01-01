// @ts-check
"use strict";

/**
 * A new install puts only BoostHub itself and its shortcut on the PC. Everything else is asked in the setup, one thing at
 * a time (plugins/setup), and until it is answered it does not happen. The installer writes what there is to ask:
 *
 *   <data>\rlc-core\first-setup.json
 *     { v: 1, at, from: the folder with the careers and bots of RL Career Hub or null, saves: how many, savesMb, bots: { mb, files } | null,
 *       answers: { <key>: null | "yes" | "no" | "later" },
 *       todo: { saves: true }                          taken over at the next start, before the game reads its folder
 *       did: { <key>: { at, count?, mb?, error? } } }  what came of it
 *
 * NO FILE = an install from before this, or one the player told to do it all at once: everything is as it always was, and
 * nothing here says "wait". A key that is not in `answers` was not asked, and does not wait either.
 */

const fs = require("fs");
const path = require("path");

const NAME = "first-setup.json";
const KEYS = ["saves", "bots", "bm", "posters", "voices", "plugins", "desktop", "updates"];
const ANSWERS = ["yes", "no", "later"];

/** @param {string} dataDir <data>\rlc-core @returns {any} the file, or null */
function read(dataDir) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dataDir, NAME), "utf8"));
    return j && j.v === 1 && j.answers && typeof j.answers === "object" ? { ...j, todo: j.todo || {}, did: j.did || {} } : null;
  } catch (e) {
    return null;
  }
}
/** @param {string} dataDir @param {any} j */
function write(dataDir, j) {
  const file = path.join(dataDir, NAME);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file + ".new", JSON.stringify(j, null, 2));
  fs.renameSync(file + ".new", file);
  return j;
}
/** "yes", "no", "later", null = asked and open, undefined = never asked @param {string} dataDir @param {string} key */
const answerOf = (dataDir, key) => {
  const j = read(dataDir);
  return j && Object.prototype.hasOwnProperty.call(j.answers, key) ? j.answers[key] : undefined;
};
/** may this not happen (yet)? Only when it was asked and there is no clear yes or no @param {string} dataDir @param {string} key */
const waits = (dataDir, key) => {
  const a = answerOf(dataDir, key);
  return a === null || a === "later";
};
/** @param {string} dataDir @param {string} key @param {string} value */
function answer(dataDir, key, value) {
  const j = read(dataDir);
  if (!j || !Object.prototype.hasOwnProperty.call(j.answers, key) || !ANSWERS.includes(value)) return null;
  j.answers[key] = value;
  if (key === "saves") value === "yes" ? (j.todo.saves = true) : delete j.todo.saves;
  return write(dataDir, j);
}
/** a word about what was done @param {string} dataDir @param {string} key @param {any} what */
function did(dataDir, key, what) {
  const j = read(dataDir);
  if (!j) return;
  j.did[key] = { at: new Date().toISOString(), ...what };
  write(dataDir, j);
}
/** the data folder of a plugin (its files lie in <data>\rlc-core\plugins\<id>) @param {any} ctx */
function dirOf(ctx) {
  try {
    return typeof ctx.filesDir === "string" ? path.resolve(ctx.filesDir, "..", "..") : "";
  } catch (e) {
    return "";
  }
}

/** what the browser part of the game holds open or makes anew; never taken over */
const BROWSER = ["local storage", "session storage", "sharedstorage", "indexeddb", "preferences", "local state", "cookies"];

/**
 * The careers of RL Career Hub, when the player said yes: copied at a start, before the game reads its folder. Without a
 * career here yet, the settings of RL Career Hub come along as they are there. With one, only what is missing is added:
 * a file that is here is never written over. The original is only read.
 * @param {string} userData @param {(level: string, text: string) => void} [log]
 */
function takeSaves(userData, log = () => {}) {
  const dataDir = path.join(userData, "rlc-core");
  const j = read(dataDir);
  if (!j || !j.todo.saves || typeof j.from !== "string") return false;
  const lib = require("../../installer/lib");
  const count = (/** @type {string} */ d) => {
    try {
      return fs.readdirSync(d).filter((n) => /\.json$/i.test(n)).length;
    } catch (e) {
      return 0;
    }
  };
  const saves = path.join(userData, "saves");
  const fresh = !count(saves);
  let files = 0;
  try {
    if (!fs.existsSync(path.join(j.from, "saves"))) throw new Error(`${j.from} is not there any more`);
    (function walk(/** @type {string} */ rel) {
      for (const ent of fs.readdirSync(path.join(j.from, rel), { withFileTypes: true })) {
        const r = rel ? path.join(rel, ent.name) : ent.name;
        const top = r.split(/[\\/]/)[0].toLowerCase();
        if (lib.skipData(r) || lib.isBots(r) || BROWSER.includes(top)) continue;
        if (ent.isDirectory()) walk(r);
        else if (ent.isFile()) {
          const to = path.join(userData, r);
          if (fs.existsSync(to) && (!fresh || top === "rlc-core")) continue;
          fs.mkdirSync(path.dirname(to), { recursive: true });
          fs.copyFileSync(path.join(j.from, r), to);
          files++;
        }
      }
    })("");
    delete j.todo.saves;
    j.did.saves = { at: new Date().toISOString(), count: count(saves) };
    log("info", `the careers of RL Career Hub were taken over from ${j.from}: ${files} files, ${j.did.saves.count} saves`);
  } catch (e) {
    j.did.saves = { at: new Date().toISOString(), error: String((e && /** @type {any} */ (e).message) || e) };
    log("warn", `the careers of RL Career Hub were not taken over: ${j.did.saves.error}`);
  }
  write(dataDir, j);
  return files > 0;
}

module.exports = { NAME, KEYS, read, write, answerOf, waits, answer, did, dirOf, takeSaves };
