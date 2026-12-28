// @ts-check
"use strict";

/**
 * A bot match whose bots Windows did not let start is started once more, with a new RLBotServer.
 *
 * RLBotServer logs "Bot X exited with error code -1073741502" (0xC0000142, a program that could not set itself up): the
 * process ended before a line of the bot ran, all five in the same moment. Measured: that is what every program gets
 * that is started from a console whose host (conhost.exe) is gone. RLBotServer lives in the hidden console of the match
 * starter that opened it, and serves every match after; once that console is gone it can start no bot any more, and
 * every next match fails with "A community bot crashed while starting", until it is started anew. So it is.
 * Any other failure stays the game's own: it would only fail again.
 */

const fs = require("fs");

/** until the old server's port is free and its last lines are in the log */
const WAIT_MS = 2000;
/** the second start may take this long (the first, with bots to unpack, up to 5 minutes): the player waited once already */
const SECOND_MS = 120000;
const MOST = 256 * 1024;

/** how long the starter's log is now; 0 without one */
function sizeOf(/** @type {string} */ file) {
  try {
    return fs.statSync(file).size;
  } catch (e) {
    return 0;
  }
}

/** what the log got since `from`, without its colours */
function since(/** @type {string} */ file, /** @type {number} */ from) {
  let fd = null;
  try {
    fd = fs.openSync(file, "r");
    const size = fs.fstatSync(fd).size;
    const at = Math.max(from, size - MOST);
    if (at >= size) return "";
    const buf = Buffer.alloc(size - at);
    return buf.toString("utf8", 0, fs.readSync(fd, buf, 0, buf.length, at)).replace(/\x1b\[[0-9;]*m/g, "");
  } catch (e) {
    return "";
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

/** the bots that Windows did not let start, by name (0xC0000142, written with a sign or without) */
function notStarted(/** @type {string} */ text) {
  const out = new Set();
  for (const m of String(text).matchAll(/LaunchManager:\s+Bot ([^\r\n]+?) exited with error code (-1073741502|3221225794)\b/g)) out.add(m[1]);
  return [...out];
}

module.exports = { WAIT_MS, SECOND_MS, sizeOf, since, notStarted };
