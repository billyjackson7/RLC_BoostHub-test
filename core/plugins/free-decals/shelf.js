// @ts-check
"use strict";

/**
 * New decals of ours without a BoostHub update (docs/DECAL-CODES.md, "The shelf"): a list on the internet, signed by us.
 *
 *   <address>/shelf.json   { v: 1, n, made, list: [{ id, name, kind: "design" | "still", body, by, since, key, file, size,
 *                            sha256, thumb: { file, size, sha256 } }] }      n: counts up with every change
 *   <address>/shelf.sig    our signature (Ed25519) over "BHSHELF1\n" and the list, as base64
 *   <address>/<file>       the packages (gift-package.js) and their small pictures
 *
 * Only what our key signed is ever shown or opened: the list, and once more every package. An older list than the one that
 * was here already is refused, so nobody can bring something back that we took off. The list and the small pictures come when
 * the page is opened, a decal only when the player takes it. Nothing about the player is sent.
 * What somebody took stays theirs: also without internet, and when it is no longer on the list.
 *
 *   <plugin folder>\shelf\shelf.json, shelf.sig     the last good list
 *                         have.json                 { v: 1, list: [{ id, key, size, sha256 }] }: what was taken
 *                         <id>.bhg, <sha>.png       the packages and the small pictures
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const HEAD = Buffer.from("BHSHELF1\n", "latin1");
const MAX = { list: 512 * 1024, sig: 400, thumb: 512 * 1024, file: 48 * 1024 * 1024, many: 400 };
/** the list is asked for again after this long (ms) */
const FRESH = 30 * 60 * 1000;
const DER = Buffer.from("302a300506032b6570032100", "hex"); // what stands before the 32 bytes of an Ed25519 key
const publicKey = (/** @type {string} */ raw) => crypto.createPublicKey({ key: Buffer.concat([DER, Buffer.from(raw, "base64")]), format: "der", type: "spki" });
const sha256 = (/** @type {Buffer} */ b) => crypto.createHash("sha256").update(b).digest("hex");
const ID = /^[a-f0-9]{16}$/, SHA = /^[a-f0-9]{64}$/, FILE = /^[a-z0-9][a-z0-9-]{3,80}\.(bhg|png)$/;

const sign = (/** @type {Buffer} */ list, /** @type {any} */ key) => crypto.sign(null, Buffer.concat([HEAD, list]), key).toString("base64");

/** the list, or a throw: signed by one of `keys`, and every line as it must be. A kind we do not know yet is left out @param {Buffer} data @param {string} sig @param {string[]} keys */
function read(data, sig, keys) {
  const s = Buffer.from(String(sig).trim(), "base64");
  if (s.length !== 64 || !keys.some((k) => crypto.verify(null, Buffer.concat([HEAD, data]), publicKey(k), s))) throw new Error("the list is not signed by BoostHub");
  const j = JSON.parse(data.toString("utf8"));
  if (!j || j.v !== 1 || !Number.isInteger(j.n) || !Array.isArray(j.list) || j.list.length > MAX.many) throw new Error("the list needs a newer BoostHub");
  const size = (/** @type {any} */ n, /** @type {number} */ most) => Number.isInteger(n) && n > 0 && n <= most;
  const good = (/** @type {any} */ x) =>
    x && ID.test(x.id) && ["design", "still"].includes(x.kind) && typeof x.name === "string" && x.name && Number.isInteger(x.body) && x.body > 0 && FILE.test(x.file) && size(x.size, MAX.file) && SHA.test(x.sha256) && typeof x.key === "string" && Buffer.from(x.key, "base64").length === 32 && x.thumb && FILE.test(x.thumb.file) && size(x.thumb.size, MAX.thumb) && SHA.test(x.thumb.sha256);
  return { n: j.n, made: String(j.made || "").slice(0, 10), list: j.list.filter(good).map((/** @type {any} */ x) => ({ ...x, name: x.name.slice(0, 32), by: String(x.by || "").slice(0, 32), since: String(x.since || "").slice(0, 10) })) };
}

/**
 * dir: () => the folder; url: the address, "" = there is no shelf; keys: ours; fetchFile(url, max) -> Buffer;
 * open(file, key) -> the opened package (gift-package.js, with our keys); asWrap(package) -> a decal as wraps.js takes it
 * @param {{ dir: () => string, url: string, keys: string[], fetchFile: (url: string, max: number) => Promise<Buffer>, open: (file: string, key: Buffer) => any, asWrap: (p: any) => any, log?: any, now?: () => number }} o
 */
function create({ dir, url, keys, fetchFile, open, asWrap, log = console, now = Date.now }) {
  const at = (/** @type {string} */ n) => path.join(dir(), n);
  const base = String(url || "").replace(/\/+$/, "");
  const on = () => /^https:\/\/|^http:\/\/127\.0\.0\.1[:/]/.test(base) && Array.isArray(keys) && keys.length > 0;
  function put(/** @type {string} */ name, /** @type {any} */ data) {
    fs.mkdirSync(dir(), { recursive: true });
    fs.writeFileSync(at(name) + ".new", data);
    fs.renameSync(at(name) + ".new", at(name));
  }
  /** @type {any} */ let known = null;
  let asked = 0;
  /** the last good list, checked again as it is read */
  function last() {
    if (known) return known;
    try {
      known = read(fs.readFileSync(at("shelf.json")), fs.readFileSync(at("shelf.sig"), "utf8"), keys);
    } catch (e) {
      known = null;
    }
    return known;
  }
  const have = () => {
    try {
      const j = JSON.parse(fs.readFileSync(at("have.json"), "utf8"));
      return j && j.v === 1 && Array.isArray(j.list) ? j.list.filter((/** @type {any} */ x) => x && ID.test(x.id) && SHA.test(x.sha256)) : [];
    } catch (e) {
      return [];
    }
  };
  /** the packages of this player, opened; one that is damaged is left out until it is fetched again */
  function taken() {
    const out = [];
    for (const x of have()) {
      try {
        const p = open(at(x.id + ".bhg"), Buffer.from(x.key, "base64"));
        if (p.id !== x.id) throw new Error("it is another decal");
        out.push(asWrap(p));
      } catch (e) {
        log.warn(`a decal from the shelf is left out: ${(e && /** @type {any} */ (e).message) || e}`);
      }
    }
    return out;
  }
  const here = (/** @type {any} */ x) => have().some((/** @type {any} */ y) => y.id === x.id && y.sha256 === x.sha256) && fs.existsSync(at(x.id + ".bhg"));

  /** asks for the list; force: also when it was asked a moment ago -> { ok } or { ok: false, why: "net" | "bad" } */
  async function refresh(force = false) {
    if (!on()) return { ok: false, why: "off" };
    if (!force && last() && now() - asked < FRESH) return { ok: true };
    let data, sig;
    try {
      [data, sig] = await Promise.all([fetchFile(base + "/shelf.json", MAX.list), fetchFile(base + "/shelf.sig", MAX.sig)]);
    } catch (e) {
      log.info(`the shelf did not answer: ${(e && /** @type {any} */ (e).message) || e}`);
      return { ok: false, why: "net" };
    }
    try {
      const next = read(data, sig.toString("utf8"), keys);
      const had = last();
      if (had && next.n < had.n) throw new Error("it is older than the one that is here");
      put("shelf.json", data);
      put("shelf.sig", sig);
      known = next;
      asked = now();
      return { ok: true };
    } catch (e) {
      log.warn(`the shelf's list was not taken: ${(e && /** @type {any} */ (e).message) || e}`);
      return { ok: false, why: "bad" };
    }
  }
  async function file(/** @type {any} */ f) {
    const data = await fetchFile(`${base}/${f.file}`, f.size);
    if (data.length !== f.size || sha256(data) !== f.sha256) throw new Error("not what the list says");
    return data;
  }
  /** a small picture as a file here, fetched once */
  async function thumb(/** @type {any} */ x) {
    const name = x.thumb.sha256.slice(0, 32) + ".png";
    if (!fs.existsSync(at(name))) put(name, await file(x.thumb));
    return at(name);
  }
  /** what lies on it: [{ id, name, body, kind, by, since, size, have, thumb: file | null }], the newest first */
  async function list() {
    const l = last();
    if (!l) return [];
    const out = [];
    for (const x of l.list) out.push({ id: x.id, name: x.name, body: x.body, kind: x.kind, by: x.by, since: x.since, size: x.size, have: here(x), thumb: await thumb(x).catch(() => null) });
    return out.sort((a, b) => (a.since < b.since ? 1 : a.since > b.since ? -1 : a.name.localeCompare(b.name)));
  }
  /** @type {Map<string, Promise<any>>} */ const busy = new Map();
  /** the player takes one -> { ok, id } or { ok: false, why: "gone" | "net" | "bad" } */
  function get(/** @type {string} */ id) {
    const run = busy.get(id);
    if (run) return run;
    const p = (async () => {
      const x = on() && last() && last().list.find((/** @type {any} */ y) => y.id === id);
      if (!x) return { ok: false, why: "gone" };
      if (here(x)) return { ok: true, id };
      let data;
      try {
        data = await fetchFile(`${base}/${x.file}`, x.size);
      } catch (e) {
        return { ok: false, why: "net" };
      }
      const tmp = at(x.id + ".come");
      try {
        if (data.length !== x.size || sha256(data) !== x.sha256) throw new Error("not what the list says");
        fs.mkdirSync(dir(), { recursive: true });
        fs.writeFileSync(tmp, data);
        const got = open(tmp, Buffer.from(x.key, "base64")); // signed by us as well?
        if (got.id !== x.id || got.kind !== x.kind) throw new Error("it is another decal");
        fs.renameSync(tmp, at(x.id + ".bhg"));
        put("have.json", JSON.stringify({ v: 1, list: [...have().filter((/** @type {any} */ y) => y.id !== x.id), { id: x.id, key: x.key, size: x.size, sha256: x.sha256 }] }));
        log.info(`a decal from the shelf: ${x.name} (${Math.round(x.size / 1024)} KB)`);
        return { ok: true, id };
      } catch (e) {
        fs.rmSync(tmp, { force: true });
        log.warn(`a decal from the shelf did not come: ${(e && /** @type {any} */ (e).message) || e}`);
        return { ok: false, why: "bad" };
      }
    })().finally(() => busy.delete(id));
    busy.set(id, p);
    return p;
  }
  return { on, refresh, list, get, taken, count: () => have().length };
}

module.exports = { create, read, sign, MAX };
