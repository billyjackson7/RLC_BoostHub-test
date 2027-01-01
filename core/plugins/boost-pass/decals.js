"use strict";

/**
 * The pass's own decals on this PC: which ones the player has (for every career), what a car needs for them, and the files
 * the garage and Rocket League take. Drawing needs a graphics card, so the window does it (show.js) and hands the pictures
 * back; everything is made once for each car a decal is worn on and kept.
 *
 *   <filesDir>/decals.json                 { have: { key: { date, from } } }
 *   <filesDir>/cars/<body>-<stamp>/N.z     the maps of a car (car-maps.js), packed
 *   <filesDir>/made/<key>/<body>.png|webp  the decal standing still on that car; thumb.png: it on the car, for the lists
 *
 * A decal of ours has one number for every car: 10 signs for the design and 6 for the car's product id, so the garage can
 * offer it on any car without asking.
 */

const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const ART = require("./art");
const MAPS = require("./car-maps");

const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");
const hex6 = (n) => Number(n).toString(16).padStart(6, "0");
const preOf = (key) => sha("boost pass:" + key).slice(0, 10);
const idOf = (key, body) => preOf(key) + hex6(body);
/** another drawing is another decal for Rocket League and for friends */
const hashOf = (key, body) => sha(`boost pass:${key}:${ART.EDITION}:${MAPS.EDITION}`).slice(0, 14) + hex6(body);
const KINDS = [0, 1, 2, 3, 4].map((i) => ({ file: `map${i}.bin`, side: i === 3 ? 512 : 1024, kind: i === 3 ? "rgba16" : "rgba8" }));
const SIDE = 1024;
const KEEP = 80; // pictures that stay on the disk

function create({ dir, assets, shape, log, now = () => new Date().toISOString().slice(0, 10), work = null, ask = () => {} }) {
  const at = (...p) => path.join(dir(), ...p);
  const put = (file, data) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + ".new", data);
    fs.renameSync(file + ".new", file);
  };
  const may = (file) => {
    try {
      return fs.readFileSync(file);
    } catch (e) {
      return null;
    }
  };

  // ---- what the player has

  /** @type {Record<string, { date: string, from: string }> | null} */ let have = null;
  function mine() {
    if (have) return have;
    have = {};
    for (const f of [at("decals.json"), at("decals.json.bak")]) {
      try {
        const j = JSON.parse(fs.readFileSync(f, "utf8"));
        for (const [k, v] of Object.entries((j && j.have) || {})) if (ART.design(k)) have[k] = { date: String((v && v.date) || ""), from: String((v && v.from) || "") };
        break;
      } catch (e) {
        /* none yet, or damaged: the copy */
      }
    }
    return have;
  }
  const owns = (key) => Object.prototype.hasOwnProperty.call(mine(), key);
  /** @returns {boolean} was it new? */
  function give(key, from) {
    if (!ART.design(key) || owns(key)) return false;
    mine()[key] = { date: now(), from: String(from || "") };
    try {
      if (fs.existsSync(at("decals.json"))) fs.copyFileSync(at("decals.json"), at("decals.json.bak"));
      put(at("decals.json"), JSON.stringify({ v: 1, have: mine() }));
    } catch (e) {
      log.warn("a decal could not be written down:", e);
    }
    all = null;
    return true;
  }

  // ---- a car's maps

  /** @type {Map<number, any>} */ const cars = new Map();
  const failed = new Map();
  const dirOf = (body, s) => at("cars", `${body}-${s.stamp}-${MAPS.EDITION}`);
  const whole = (d) => fs.existsSync(path.join(d, "3.z"));
  /**
   * Where the maps of a car lie, or null while there are none. Made in an earlier session they are on the disk: looked
   * for at once, or the first look after a start goes to Rocket League without them and the decal stands still there
   */
  function carDir(body) {
    const had = cars.get(body);
    if (had) return had.dir && whole(had.dir) ? had.dir : null;
    if (failed.has(body)) return null;
    const s = shape(body);
    if (!s || !whole(dirOf(body, s))) return null;
    cars.set(body, { dir: dirOf(body, s) });
    return dirOf(body, s);
  }
  /** the maps of a car, made now when they are not there; null: Rocket League keeps its shape to itself */
  function maps(body) {
    const had = cars.get(body);
    if (had && had.busy) return had.busy;
    if (carDir(body)) return Promise.resolve(carDir(body));
    if (failed.has(body) && Date.now() - failed.get(body) < 60000) return Promise.resolve(null);
    const busy = (async () => {
      const s = shape(body);
      if (!s) return null;
      const to = dirOf(body, s);
      if (!whole(to)) {
        const skin = s.read();
        if (!skin) return null;
        const list = await (work || inWorker)(skin);
        // (the last one says that all are there)
        list.forEach((m, i) => put(path.join(to, i + ".z"), zlib.deflateRawSync(Buffer.from(m.buffer, m.byteOffset, m.byteLength), { level: 3 })));
      }
      return to;
    })().then(
      (d) => (d ? cars.set(body, { dir: d }) : (cars.delete(body), failed.set(body, Date.now())), d),
      (e) => (cars.delete(body), failed.set(body, Date.now()), log.info(`the pass's decals are not to be had on car ${body}: ${(e && e.message) || e}`), null)
    );
    cars.set(body, { busy });
    return busy;
  }
  function inWorker(skin) {
    return new Promise((resolve, reject) => {
      const { Worker } = require("worker_threads");
      const w = new Worker(path.join(__dirname, "car-maps.js"), { workerData: { boostPass: true, skin } });
      const stop = setTimeout(() => (w.terminate(), reject(new Error("too slow"))), 60000);
      w.once("message", (m) => (clearTimeout(stop), resolve(m)));
      w.once("error", (e) => (clearTimeout(stop), reject(e)));
    });
  }
  const atlas = () => fs.readFileSync(path.join(assets, "atlas.z"));
  /** for the window: the maps as they lie there, packed */
  async function forWindow(body) {
    const d = await maps(body);
    return d ? { maps: [0, 1, 2, 3].map((i) => fs.readFileSync(path.join(d, i + ".z")).toString("base64")) } : null;
  }

  // ---- as the garage has them (car-presets/wraps.js)

  const file = (key, body, ext) => at("made", key, `${body}.${ext}`);
  const made = (key, body) => fs.existsSync(file(key, body, "png"));
  /** the design with this car's maps for Rocket League; undefined while they are not there: asked again later */
  function rld(d, body) {
    const from = carDir(body);
    if (!from) return void maps(body);
    const pack = require("../car-presets/decal-designs").pack;
    return pack({ side: SIDE, loop: d.loop, text: ART.text(d), maps: KINDS, from: { read: (name) => { const i = Number(name[3]); return zlib.inflateRawSync(i === 4 ? atlas() : fs.readFileSync(path.join(from, i + ".z"))); } } });
  }
  /** the one that is looked at in the pass right now: on the car before it is theirs @type {string | null} */ let peeked = null;
  const entries = new Map();
  function entry(d, body) {
    const id = idOf(d.key, body);
    if (!entries.has(id))
      entries.set(id, {
        id, name: d.name, body, hash: hashOf(d.key, body), anim: d.anim, key: d.key, later: true,
        locked: () => !owns(d.key) && peeked !== d.key,
        // (not drawn for this car yet: the window is asked to)
        picture: () => may(file(d.key, body, "png")) || (ask(id), undefined),
        thumb: () => may(at("made", d.key, "thumb.png")) || undefined,
        share: () => may(file(d.key, body, "webp")) || undefined,
        ...(d.anim ? { rld: () => rld(d, body) } : {}),
      });
    return entries.get(id);
  }
  const byPre = new Map(), byHash = new Map();
  for (const key of ART.designs().keys()) byPre.set(preOf(key), key), byHash.set(hashOf(key, 0).slice(0, 14), key);
  /** a decal of ours by its id or by the hash of its picture, whoever's it is; null: not ours */
  function resolve(x) {
    const s = String(x || "");
    const key = s.length === 16 ? byPre.get(s.slice(0, 10)) : s.length === 20 ? byHash.get(s.slice(0, 14)) : null;
    const body = key ? parseInt(s.slice(-6), 16) : 0;
    return key && body > 0 ? entry(ART.design(key), body) : null;
  }
  /** what is made already, of what the player has @type {any[] | null} */ let all = null;
  function ready() {
    if (all) return all;
    all = [];
    for (const key of Object.keys(mine())) {
      let names = [];
      try {
        names = fs.readdirSync(at("made", key));
      } catch (e) {
        /* not drawn yet */
      }
      for (const n of names) if (/^\d+\.png$/.test(n)) all.push(entry(ART.design(key), parseInt(n, 10)));
    }
    return all;
  }
  const thumbUrl = (key) => {
    const b = may(at("made", key, "thumb.png"));
    return b ? "data:image/png;base64," + b.toString("base64") : null;
  };
  /** what the garage offers on every car. big: its picture, for the garage to make a small one of; pic: another picture, another word */
  const families = () => Object.keys(mine()).map((key) => {
    let pic = "";
    try {
      pic = `pass-${key}-${Math.round(fs.statSync(at("made", key, "thumb.png")).mtimeMs).toString(36)}`;
    } catch (e) {
      /* not drawn yet */
    }
    return { pre: preOf(key), key, name: ART.design(key).name, anim: ART.design(key).anim, pic, big: () => may(at("made", key, "thumb.png")) };
  });

  /** the window drew it: { key, body, picture, share, thumb } as buffers */
  function keep({ key, body, picture, share, thumb }) {
    const png = require("../car-presets/png");
    if (!ART.design(key)) return false;
    if (thumb && png.size(thumb)) put(at("made", key, "thumb.png"), thumb);
    if (picture) {
      png.check(picture, 2048);
      if (share) put(file(key, body, "webp"), share);
      put(file(key, body, "png"), picture);
      prune();
    }
    all = null;
    return true;
  }
  /** the pictures used last stay; the small ones all do */
  function prune() {
    const list = [];
    for (const key of ART.designs().keys()) {
      let names = [];
      try {
        names = fs.readdirSync(at("made", key));
      } catch (e) {
        continue;
      }
      for (const n of names) if (/^\d+\.png$/.test(n)) list.push({ p: at("made", key, n), t: fs.statSync(at("made", key, n)).mtimeMs });
    }
    for (const x of list.sort((a, b) => b.t - a.t).slice(KEEP)) for (const f of [x.p, x.p.replace(/png$/, "webp")]) fs.rmSync(f, { force: true });
  }

  const peek = (key) => void (peeked = ART.design(key) ? key : null);
  /** can this car's shape be read? */
  const fits = (body) => !!carDir(body) || !!shape(body);
  return { peek, fits, mine, owns, give, maps, forWindow, atlas, resolve, ready, families, made, keep, idOf, thumbUrl, has: (id) => { const e = resolve(id); return !!e && !e.locked(); } };
}

module.exports = { create, idOf, hashOf, preOf, KINDS, SIDE };
