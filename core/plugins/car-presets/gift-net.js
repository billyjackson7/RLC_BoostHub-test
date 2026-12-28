"use strict";

/**
 * What gifts.js needs of the world: the server's address, the internet, and Windows' own lock for the account. Nothing
 * here runs before the player redeems a code, but reading the lock.
 */

const net = require("net");
const { allowed } = require("./gifts");

const electron = () => /** @type {any} */ (require("electron"));

/** gifts.json: { server, keys }; there are no codes while it names no server */
function config() {
  try {
    return require("./gifts.json");
  } catch (e) {
    return { server: "", keys: [] };
  }
}

const lock = {
  ready: () => {
    try {
      return electron().app.isReady();
    } catch (e) {
      return true; // no Electron (tests)
    }
  },
  can: () => {
    try {
      return electron().safeStorage.isEncryptionAvailable();
    } catch (e) {
      return false;
    }
  },
  close: (b) => electron().safeStorage.encryptString(b.toString("base64")),
  open: (b) => Buffer.from(electron().safeStorage.decryptString(b), "base64"),
};

/** a question to the server; nothing of the player's goes with it but what is in the body */
async function ask(url, body) {
  const r = await fetch(url, { method: "POST", redirect: "error", headers: { "content-type": "application/json", "user-agent": "BoostHub" }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) });
  let json = null;
  try {
    json = await r.json();
  } catch (e) {
    /* not our server's words */
  }
  return { status: r.status, json };
}

/** a package, no bigger than it was said to be */
async function fetchFile(url, max) {
  if (!allowed(url)) throw new Error("only https");
  const r = await fetch(url, { redirect: "error", headers: { "user-agent": "BoostHub" }, signal: AbortSignal.timeout(300000) });
  if (!r.ok || !r.body) throw new Error("HTTP " + r.status);
  const parts = [];
  let n = 0;
  for await (const p of r.body) {
    n += p.length;
    if (n > max) throw new Error("longer than it should be");
    parts.push(p);
  }
  return Buffer.concat(parts);
}

/** is there internet at all? A line to GitHub, where the updates come from anyway; nothing is sent over it */
const online = () =>
  new Promise((done) => {
    const s = net.connect({ host: "github.com", port: 443 });
    const say = (v) => (s.destroy(), done(v));
    s.setTimeout(4000, () => say(false));
    s.on("connect", () => say(true));
    s.on("error", () => say(false));
  });

module.exports = { config, lock, ask, fetchFile, online };
