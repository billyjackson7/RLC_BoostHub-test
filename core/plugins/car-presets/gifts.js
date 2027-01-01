"use strict";

/**
 * Special decals somebody got a code for (docs/DECAL-CODES.md): redeeming one, and having it afterwards without internet.
 *
 *   <plugin folder>\gifts\account.json   { v: 1, list: [{ id, secret, open? }] }: the accounts of this PC, the first is the
 *                                         one new codes go to. secret: the 16 bytes (gift-codes.js), locked by Windows for
 *                                         this user, so the file is worth nothing on another PC
 *   <plugin folder>\gifts\owned.json     { v: 1, list: [{ id, account, box, size, sha256, n? }] }: box: the package's key, for
 *                                         that account only; n: how many codes brought it (a drop can be had again)
 *   <plugin folder>\gifts\<id>.bhg       the package (gift-package.js), as sealed as it came
 *
 * gifts.json beside this file ships with the app: { server: its address ("" = there are no codes, nothing is shown),
 * keys: [our public keys] }. The server is asked when the player redeems, and never otherwise.
 *
 * No Electron here: what is needed of it comes in (test/gifts.test.js).
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const codes = require("./gift-codes");
const packages = require("./gift-package");
const designs = require("./decal-designs");

const MAX = 48 * 1024 * 1024;
const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;
const allowed = (url) => typeof url === "string" && (url.startsWith("https://") || LOCAL.test(url));

function put(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
/** an opened package (a design or a still one) as wraps.js takes our own decals */
function asWrap(p) {
  const may = (name) => (p.has(name) ? p.read(name) : null);
  const still = p.kind === "still";
  return { id: p.id, name: p.name, body: p.body, hash: p.hash, anim: !still, picture: () => p.read(still ? "picture.png" : "still.png"), thumb: () => may("thumb.png"), share: () => may("share.webp"), rld: still ? null : () => designs.pack(designs.read(p)) };
}
const readList = (file) => {
  try {
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    return j && j.v === 1 && Array.isArray(j.list) ? j.list.filter((x) => x && typeof x.id === "string") : [];
  } catch (e) {
    return [];
  }
};

/**
 * dir: () => the folder; config: { server, keys }; lock: { ready(), can(), close(Buffer) -> Buffer, open(Buffer) -> Buffer }
 * (Windows' own, Electron safeStorage: not there before the app is ready); ask(url, body) -> { status, json }; fetchFile(url, max) -> Buffer; online() -> is there any
 * internet; log. ask and fetchFile throw when nobody answers.
 */
function create({ dir, config, lock, ask, fetchFile, online, log = console }) {
  const at = (name) => path.join(dir(), name);
  const on = () => allowed(config && config.server) && Array.isArray(config.keys) && config.keys.length > 0;

  // ---- accounts

  /** @type {any[] | null} */ let people = null;
  /** every account of this PC: { id, secret, me } (me: gift-codes.js account), or { id, shut: true }: made on another PC */
  function accounts() {
    if (people) return people;
    return (people = readList(at("account.json")).map((a) => {
      try {
        const raw = Buffer.from(String(a.secret), "base64");
        const secret = a.open === true ? raw : lock.open(raw);
        const me = codes.account(secret);
        if (me.id !== a.id) throw new Error("another account");
        return { id: a.id, secret, me, raw: a };
      } catch (e) {
        return { id: a.id, shut: true, raw: a };
      }
    }));
  }
  function keepAccounts(list) {
    put(at("account.json"), JSON.stringify({ v: 1, list: list.map((a) => a.raw || (lock.can() ? { id: a.id, secret: lock.close(a.secret).toString("base64") } : { id: a.id, secret: a.secret.toString("base64"), open: true })) }));
    people = null;
  }
  const add = (secret) => {
    const me = codes.account(secret);
    const rest = accounts().filter((a) => a.id !== me.id);
    keepAccounts([{ id: me.id, secret }, ...rest]);
    return accounts()[0];
  };
  /** the one new codes go to; made with the first */
  const mine = () => accounts().find((a) => !a.shut) || add(crypto.randomBytes(16));

  // ---- what they own

  const owned = () => readList(at("owned.json")).filter((g) => packages.ID.test(g.id));
  const times = (/** @type {any} */ g) => Math.max(1, Math.floor(Number(g.n)) || 1);
  const keepOwned = (list) => put(at("owned.json"), JSON.stringify({ v: 1, list }));
  /** the opened package of one, or a throw */
  function openGift(g, file = at(g.id + ".bhg")) {
    const who = accounts().find((a) => a.id === g.account);
    if (!who || who.shut) throw new Error("it belongs to an account that is not on this PC");
    const key = who.me.open(g.box);
    if (!key) throw new Error("its key is damaged");
    const p = packages.open(file, key, config.keys);
    if (p.id !== g.id) throw new Error("it is another decal");
    return p;
  }
  /** the special decals of this player, as wraps.js takes them */
  function list() {
    if (!config || !Array.isArray(config.keys) || !config.keys.length) return [];
    if (!lock.ready()) throw new Error("not yet"); // asked again later (wraps.js)
    const out = [];
    for (const g of owned()) {
      try {
        const p = openGift(g);
        if (p.kind === "drop") continue;
        out.push(asWrap(p));
      } catch (e) {
        log.warn(`a special decal is left out: ${(e && e.message) || e}`);
      }
    }
    return out;
  }

  /** the drops of ours this player has a code for: [{ id, name, kind: "animated" | "static", n }]; n: with how many codes; opened or not is not known here */
  function drops() {
    if (!config || !Array.isArray(config.keys) || !config.keys.length || !lock.ready()) return [];
    const out = [];
    for (const g of owned()) {
      try {
        const p = openGift(g);
        if (p.kind !== "drop") continue;
        const x = JSON.parse(p.read("drop.json").toString("utf8"));
        if (x && x.v === 1 && ["animated", "static"].includes(x.kind)) out.push({ id: p.id, name: p.name, kind: x.kind, n: times(g) });
      } catch (e) {
        /* not here yet, or damaged: list() says so */
      }
    }
    return out;
  }

  // ---- the server

  /** { ok, ... } as the server says it, or { ok: false, why: "net" | "asleep" } when it does not */
  async function server(body) {
    let r;
    try {
      r = await ask(config.server, { v: 1, ...body });
    } catch (e) {
      log.info(`decal codes: no answer (${(e && e.message) || e})`);
      return { ok: false, why: (await online().catch(() => false)) ? "asleep" : "net" };
    }
    // whatever answers in another way is not our server but what stands in front of it while it sleeps
    if (!r || !r.json || r.json.v !== 1 || r.json.why === "trouble") return log.info(`decal codes: the server is not there (HTTP ${r && r.status})`), { ok: false, why: "asleep" };
    return r.json;
  }
  /** the decals in an answer are written down first, then fetched: what is theirs stays theirs when the line breaks */
  async function take(who, box) {
    const plain = who.me.open(box);
    const said = plain && JSON.parse(plain.toString("utf8"));
    if (!said || !Array.isArray(said.gifts)) throw new Error("an answer nobody can read");
    const got = said.gifts.filter((g) => g && packages.ID.test(g.id) && typeof g.key === "string");
    const entry = (g) => ({ id: g.id, account: who.id, box: codes.boxFor(who.me.pub, Buffer.from(g.key, "base64")), size: Number(g.size) || 0, sha256: String(g.sha256 || ""), n: times(g) });
    const keep = (g) => keepOwned([g, ...owned().filter((x) => x.id !== g.id)]);
    let missing = 0;
    for (const g of got) {
      const had = owned().find((x) => x.id === g.id);
      const good = !!had && here(had);
      if (good && had.sha256 === g.sha256) {
        // one more of a drop they have (an old server says no number: it stays)
        const n = had.account !== who.id ? Math.max(times(had), times(g)) : g.n == null ? times(had) : times(g);
        if (n !== times(had)) keep({ ...had, n });
        continue;
      }
      const next = entry(g);
      // one that works stays until the new one is here and right
      if (!good) keep(next);
      const file = at(g.id + ".new");
      try {
        if (!allowed(g.url)) throw new Error("no link");
        if (!(g.size > 0 && g.size <= MAX)) throw new Error("too big");
        const data = await fetchFile(g.url, g.size);
        if (data.length !== g.size || packages.sha256(data) !== g.sha256) throw new Error("not what the server said");
        put(file, data);
        openGift(next, file); // signed, and for us?
        fs.renameSync(file, at(g.id + ".bhg"));
        keep(next);
        log.info(`a special decal came (${Math.round(data.length / 1024)} KB)`);
      } catch (e) {
        if (!good) missing++;
        fs.rmSync(file, { force: true });
        log.warn(`a special decal did not come: ${(e && e.message) || e}`);
      }
    }
    return { ids: got.map((g) => g.id), missing, said };
  }
  /** is its package here, whole? (the opening looks at the signature) */
  const here = (g) => {
    try {
      return fs.statSync(at(g.id + ".bhg")).size === g.size && !!openGift(g);
    } catch (e) {
      return false;
    }
  };

  /**
   * What the player typed: a code, or the word that brings an account back. ->
   * { ok: true, kind: "code" | "word", ids, fresh, spare, missing } or { ok: false, why, wait? }; why:
   * empty, none (no code at all), typo, wrong, used, off, ended, slow, old, net, asleep, nothing (a word without decals)
   */
  async function redeem(text) {
    if (!on()) return { ok: false, why: "asleep" };
    const x = codes.readText(text);
    if (x.kind === "none") return { ok: false, why: String(text || "").trim() ? "none" : "empty" };
    if (x.kind === "typo") return { ok: false, why: "typo" };
    if (x.kind === "word") return restore(codes.secretOf(x.text));
    const who = mine();
    // a drop can be had again, a decal not: for these another code counts (the same one never does)
    const again = drops().map((d) => d.id);
    const r = await server({ do: "redeem", account: who.me.pub, code: x.text, ...(again.length ? { again } : {}) });
    if (!r.ok) return { ok: false, why: r.why === "bad" ? "wrong" : r.why, ...(r.wait ? { wait: Number(r.wait) || 60 } : {}) };
    const t = await take(who, r.box);
    return { ok: true, kind: "code", ids: t.ids, missing: t.missing, fresh: !!t.said.fresh, spare: !!t.said.spare };
  }
  /** an account from its word: its decals come back, and new codes go to it from now on */
  async function restore(secret) {
    if (!secret) return { ok: false, why: "typo" };
    const me = codes.account(secret);
    const r = await server({ do: "mine", account: me.pub });
    if (!r.ok) return { ok: false, why: r.why, ...(r.wait ? { wait: Number(r.wait) || 60 } : {}) };
    // a word nobody ever used a code with: more likely a mistake than an account, so nothing changes here
    const plain = me.open(r.box);
    if (!plain || !(JSON.parse(plain.toString("utf8")).gifts || []).length) return { ok: false, why: "nothing" };
    const t = await take(add(secret), r.box);
    return { ok: true, kind: "word", ids: t.ids, missing: t.missing };
  }
  /** what is theirs and not here (the line broke) is fetched again, because the player asked for it */
  async function again() {
    let missing = 0;
    const ids = [];
    for (const who of accounts().filter((a) => !a.shut && owned().some((g) => g.account === a.id && !here(g)))) {
      const r = await server({ do: "mine", account: who.me.pub });
      if (!r.ok) return { ok: false, why: r.why };
      const t = await take(who, r.box);
      missing += t.missing;
      ids.push(...t.ids);
    }
    return { ok: true, kind: "again", ids, missing };
  }

  /** for the window: { on, has, missing, away }: how many are here, still to come, of an account made on another PC */
  function state() {
    if (!on()) return { on: false, has: 0, missing: 0, away: 0 };
    const all = owned();
    const shut = (g) => !accounts().some((a) => a.id === g.account && !a.shut);
    const has = all.filter((g) => !shut(g) && here(g)).length;
    const away = all.filter(shut).length;
    return { on: true, has, missing: all.length - has - away, away };
  }
  /** the words of the accounts that own something (mostly one) */
  const words = () => accounts().filter((a) => !a.shut && owned().some((g) => g.account === a.id)).map((a) => codes.wordOf(a.secret));

  let line = Promise.resolve();
  /** one at a time, so two presses do not get into each other's files */
  const alone = (fn) => (...a) => {
    const r = line.then(() => fn(...a));
    line = r.then(() => {}, () => {});
    return r;
  };
  return { on, list, drops, state, words, redeem: alone(redeem), again: alone(again) };
}

module.exports = { create, allowed, asWrap };
