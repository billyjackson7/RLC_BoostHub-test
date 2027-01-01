"use strict";

/**
 * Decals of your own: the library on this PC (all careers share it).
 *
 *   decals\<id>\decal.json   { id, name, body, hash, at, made, from, layers }
 *   decals\<id>\decal.png    the picture as Rocket League gets it, 2048 x 2048: see-through is the car's own paint
 *   decals\<id>\share.webp   the same, small, for a friend's PC
 *   decals\<id>\thumb.png    for the lists
 *   decals\<id>\layers.json  what the editor drew (missing for a picture that was only uploaded)
 *   decals\<id>\anim.json   { v, tracks }: what moves on it and how (decal-fx.js); missing on a still decal
 *   decals\<id>\anim.png    where it moves (decal-kit.js paintMasks), 1024 x 1024
 *   decals\<id>\tile.png    the picture a pattern on it is made of, 512 x 512; mostly missing
 *   decals\friends\<hash>.png   decals friends wear in matches together; not in the lists. <hash>.webp: as it came
 *   decals\designs\          whole designs of our own while they are made (decal-designs.js, developer installs only)
 *   decals\game\<hash>.rlw      a worn decal unpacked for Rocket League (bakkesmod/src/wraps.h), so the game does not
 *                               wait for that; the last few, made again when they are needed
 *   decals\game\<hash>.rla      its recipe with the masks (decal-map.js), for one that moves
 *   decals\game\<hash>.rld, .png, .thumb.png, .webp   one of our own special decals (gifts.js), opened out of its package
 *                               anew every time the app runs: what lies there from before is not trusted
 *
 * A preset names a decal by its id, which stays when the decal is painted on; `hash` is the picture itself: Rocket
 * League and friends go by it, so a changed decal is a new picture to them. What moves on it is noted in the picture, so another
 * recipe over the same drawing is another decal too. decal.png is always the whole decal standing still.
 *
 * No game access here: tested on its own (test/car-presets-wraps.test.js).
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const png = require("./png");
const { WRAP_ID } = require("./model");
const FX = require("./decal-fx");
const map = require("./decal-map");
const designs = require("./decal-designs");

const SIDE = 2048;
const MAX = 200;
const NAME_MAX = 32;
const FROM = ["editor", "upload", "reward", "design"];
const MAX_LAYERS = 30 * 1024 * 1024;
const MAX_SHARE = 4 * 1024 * 1024;
const FRIENDS = 40;
const UNPACKED = 12; // 16 MB each

const hashOf = (buf) => crypto.createHash("sha256").update(buf).digest("hex").slice(0, 20);
const HASH = /^[a-f0-9]{20}$/;
const cleanName = (v) => String(v == null ? "" : v).replace(/[\x00-\x1f\x7f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);

/** a file written so nobody ever sees half of it */
function put(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, file);
}
/** is this what a canvas makes of a picture for the web ("RIFF….WEBP")? */
const isWebp = (b) => Buffer.isBuffer(b) && b.length > 16 && b.length <= MAX_SHARE && b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP";

/**
 * dir: the library's folder, or a function that says it (asked for when it is needed); gifts: () => the special decals
 * this player has (gifts.js list); more: () => [{ resolve(id or hash), ready() }], designs that go on every car and are made when
 * one is worn (plugin boost-pass); dev: a developer install, where the designs in decals\\designs count too
 */
function create({ dir, log = console, now = Date.now, gifts = () => [], dev = false, more = () => [] }) {
  const home = () => (typeof dir === "function" ? dir() : dir);
  const at = (id, name) => path.join(home(), id, name);
  /** @type {Map<string, any> | null} */ let all = null;

  function read(id) {
    try {
      const m = JSON.parse(fs.readFileSync(at(id, "decal.json"), "utf8"));
      if (!m || m.id !== id || !HASH.test(String(m.hash)) || !(Number(m.body) > 0) || !fs.existsSync(at(id, "decal.png"))) return null;
      return { id, name: cleanName(m.name) || "Decal", body: Number(m.body), hash: m.hash, at: Number(m.at) || 0, made: Number(m.made) || 0, from: FROM.includes(m.from) ? m.from : "upload", grant: typeof m.grant === "string" ? m.grant : undefined, layers: !!m.layers, anim: !!m.anim && fs.existsSync(at(id, "anim.png")) };
    } catch (e) {
      return null;
    }
  }
  function load() {
    if (all) return all;
    all = new Map();
    let names = [];
    try {
      names = fs.readdirSync(home()).filter((n) => WRAP_ID.test(n));
    } catch (e) {
      /* none yet */
    }
    for (const id of names) {
      const m = read(id);
      if (m) all.set(id, m);
      else log.warn(`decal ${id}: its files are damaged, it is not shown`);
    }
    return all;
  }
  /**
   * our own decals, those the player has: { id, name, body, hash, anim, picture(), thumb(), share(), rld() }. One that is
   * painted on this PC (car-paint.js) has rla() in place of rld(), null when it stands still. Read once, and again when
   * one came (`again`)
   */
  /** @type {any[] | null} */ let ours = null;
  function owned() {
    if (ours) return ours;
    try {
      const all = [...designs.list(path.join(home(), "designs"), log, dev), ...gifts()];
      return (ours = all.filter((d, i) => all.findIndex((x) => x.id === d.id) === i));
    } catch (e) {
      return []; // no folder for files (yet)
    }
  }
  const again = () => void (ours = null);
  /** a file of one of ours, taken out of its package the first time it is needed since the app started; null: it has none */
  const out = new Map();
  function taken(d, what, ext) {
    const f = path.join(home(), "game", `${d.hash}.${ext}`);
    if (out.has(f) && (!out.get(f) || fs.existsSync(f))) return out.get(f) ? f : null;
    try {
      const data = what();
      // (the small pictures all stay: the lists show every one of them)
      if (data) fs.mkdirSync(path.dirname(f), { recursive: true }), put(f, data), prune(path.dirname(f), "." + ext, ext === "thumb.png" ? MAX : UNPACKED);
      // (undefined: not made yet, asked again)
      if (data !== undefined) out.set(f, !!data);
      return data ? f : null;
    } catch (e) {
      log.warn(`one of our decals: its .${ext} could not be opened: ${(e && e.message) || e}`);
      return null;
    }
  }
  const asDecal = (d) => ({ id: d.id, name: d.name, body: d.body, hash: d.hash, at: 0, made: 0, from: "design", layers: false, anim: d.anim });
  /** the newest first, our own designs before them */
  /** one that is not earned yet (locked() of its folder): not in the garage and not on the player's own car, but a friend's is seen */
  const shut = (d) => !!(d && typeof d.locked === "function" && d.locked());
  const own2 = (key) => { for (const m of more()) { const d = m.resolve(key); if (d) return d; } return null; };
  const list = () => [...more().flatMap((m) => m.ready()).filter((d) => !shut(d)).map(asDecal), ...owned().filter((d) => !shut(d)).map(asDecal), ...[...load().values()].sort((a, b) => b.at - a.at || a.name.localeCompare(b.name))];
  const design = (key) => owned().find((d) => d.id === key || d.hash === key) || own2(key);
  const get = (id) => load().get(String(id || "")) || (id && design(String(id)) && !shut(design(String(id))) ? asDecal(design(String(id))) : null);
  /** is it one of the player's own making? Ours are worn, not painted on, renamed or handed on */
  const made = (id) => load().has(String(id || ""));

  /**
   * A new decal, or an old one painted on (`id`). picture: the PNG; share, thumb, layers: see above;
   * anim: { tracks, masks: PNG } for one that moves.
   * Throws when the picture is none Rocket League can take, or the library is full.
   */
  function save({ id, name, body, picture, share, thumb, layers, from, grant, anim }) {
    const had = id && made(id) ? get(id) : null;
    if (id && !had) throw new Error("gone");
    if (!had && load().size >= MAX) throw new Error("full");
    if (!(Number.isInteger(body) && body > 0)) throw new Error("no car");
    png.check(picture, SIDE);
    const tracks = anim ? FX.cleanTracks(anim.tracks) : [];
    if (tracks.length) png.check(anim.masks, FX.MASK_SIDE);
    const tile = tracks.some((t) => t.tile === "picture") && anim.tile ? anim.tile : null;
    if (tile) png.check(tile, FX.TILE_SIDE);
    const key = had ? had.id : crypto.randomBytes(8).toString("hex");
    const label = cleanName(name) || (had && had.name) || "Decal";
    const moves = tracks.length ? hashOf(Buffer.concat([Buffer.from(JSON.stringify(tracks)), anim.masks, ...(tile ? [tile] : [])])) : "";
    const file = png.withNote(picture, { v: 1, name: label, body, ...(moves ? { anim: moves } : {}) });
    fs.mkdirSync(path.join(home(), key), { recursive: true });
    put(at(key, "decal.png"), file);
    if (moves) {
      put(at(key, "anim.json"), JSON.stringify({ v: 1, tracks }));
      put(at(key, "anim.png"), png.withNote(anim.masks, null));
      if (tile) put(at(key, "tile.png"), png.withNote(tile, null));
    }
    for (const n of [...(moves ? [] : ["anim.json", "anim.png"]), ...(tile ? [] : ["tile.png"])]) fs.rmSync(at(key, n), { force: true });
    if (isWebp(share)) put(at(key, "share.webp"), share);
    else fs.rmSync(at(key, "share.webp"), { force: true });
    if (thumb && png.size(thumb)) put(at(key, "thumb.png"), thumb);
    else fs.rmSync(at(key, "thumb.png"), { force: true });
    const text = layers ? JSON.stringify(layers) : "";
    const keep = !!text && text.length <= MAX_LAYERS;
    if (keep) put(at(key, "layers.json"), text);
    else fs.rmSync(at(key, "layers.json"), { force: true });
    const meta = { id: key, name: label, body, hash: hashOf(file), at: now(), made: had ? had.made : now(), from: had ? had.from : FROM.includes(from) ? from : "upload", layers: keep, ...(moves ? { anim: true } : {}) };
    if (had ? had.grant : grant) meta.grant = had ? had.grant : String(grant).slice(0, 80);
    put(at(key, "decal.json"), JSON.stringify(meta));
    load().set(key, meta);
    return meta;
  }
  function rename(id, name) {
    const m = made(id) ? get(id) : null;
    const label = cleanName(name);
    if (!m || !label) return null;
    const next = { ...m, name: label };
    put(at(m.id, "decal.json"), JSON.stringify(next));
    load().set(m.id, next);
    return next;
  }
  function remove(id) {
    const m = made(id) ? get(id) : null;
    if (!m) return false;
    fs.rmSync(path.join(home(), m.id), { recursive: true, force: true });
    load().delete(m.id);
    return true;
  }
  function layers(id) {
    const m = get(id);
    if (!m || !m.layers) return null;
    try {
      return JSON.parse(fs.readFileSync(at(m.id, "layers.json"), "utf8"));
    } catch (e) {
      return null;
    }
  }
  const file = (id, name) => {
    const d = made(id) ? null : design(String(id || ""));
    if (d) return name === "decal.png" ? taken(d, d.picture, "png") : name === "thumb.png" ? taken(d, d.thumb, "thumb.png") || taken(d, d.picture, "png") : name === "share.webp" ? taken(d, d.share, "webp") : null;
    const m = get(id);
    const f = m && at(m.id, name);
    return f && fs.existsSync(f) ? f : null;
  };

  // ---- friends' decals

  const friendFile = (hash) => (HASH.test(String(hash)) ? path.join(home(), "friends", hash + ".png") : null);
  /** a friend's decal by its picture: ours when we have the same one, else what came */
  function byHash(hash) {
    for (const m of load().values()) if (m.hash === hash) return at(m.id, "decal.png");
    const d = hash ? design(String(hash)) : null;
    const ours = d && file(d.id, "decal.png");
    if (d && (ours || !d.later)) return ours;
    const f = friendFile(hash);
    return f && fs.existsSync(f) ? f : null;
  }
  /** a friend's decal, made a PNG by the window. It is kept under the friend's own hash: the picture went small and back */
  function keepFriend(hash, picture, small) {
    const f = friendFile(hash);
    if (!f) throw new Error("no hash");
    png.check(picture, SIDE);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    put(f, png.withNote(picture, null));
    if (isWebp(small)) put(f.replace(/png$/, "webp"), small);
    prune(path.dirname(f), ".webp", FRIENDS);
    prune(path.dirname(f), ".png", FRIENDS); // a friend's decal is asked for again when they wear it again
    return f;
  }

  /** a friend's decal as it came, to hand on to another friend */
  const friendSmall = (hash) => {
    const f = friendFile(hash);
    const w = f && f.replace(/png$/, "webp");
    return w && fs.existsSync(w) ? w : null;
  };
  /** the same, only when it is there already; "" when not (making one takes a moment, and 16 MB) */
  function ready(hash) {
    const f = path.join(home(), "game", hash + ".rlw");
    try {
      return HASH.test(String(hash)) && fs.statSync(f).size === 12 + SIDE * SIDE * 4 ? f : "";
    } catch (e) {
      return "";
    }
  }
  /** a decal's picture (ours or a friend's) unpacked for Rocket League; null when there is no such picture */
  function unpacked(hash) {
    // painted on this PC before: not painted again only to find that it is there
    const own = design(String(hash || ""));
    if (own && own.rla !== undefined && ready(hash)) return fs.utimesSync(ready(hash), new Date(), new Date()), ready(hash);
    const from = byHash(hash);
    if (!from) return null;
    const box = path.join(home(), "game");
    const f = path.join(box, hash + ".rlw");
    try {
      if (fs.statSync(f).size === 12 + SIDE * SIDE * 4) return fs.utimesSync(f, new Date(), new Date()), f;
    } catch (e) {
      /* not made yet */
    }
    try {
      const head = Buffer.alloc(12);
      head.write("RLW1", 0, "latin1");
      head.writeUInt32LE(SIDE, 4);
      head.writeUInt32LE(SIDE, 8);
      const px = png.pixels(fs.readFileSync(from), SIDE);
      fs.mkdirSync(box, { recursive: true });
      put(f, Buffer.concat([head, px]));
      prune(box, ".rlw", UNPACKED);
      return f;
    } catch (e) {
      log.warn(`decal ${hash}: not made ready for Rocket League: ${(e && e.message) || e}`);
      return null;
    }
  }
  /** what moves on a decal, ours or a friend's: { tracks, masks, tile } (PNG files), or null for a still one */
  function motion(hash) {
    const m = [...load().values()].find((x) => x.hash === hash && x.anim);
    if (m) {
      const tracks = FX.cleanTracks(JSON.parse(fs.readFileSync(at(m.id, "anim.json"), "utf8")).tracks);
      const tile = at(m.id, "tile.png");
      return tracks.length ? { tracks, masks: fs.readFileSync(at(m.id, "anim.png")), tile: fs.existsSync(tile) ? fs.readFileSync(tile) : null } : null;
    }
    const w = friendSmall(hash);
    const came = w ? map.motionOf(fs.readFileSync(w)) : null;
    if (!came) return null;
    // from another PC: plain pictures of the right size, or nothing moves
    png.check(came.masks, FX.MASK_SIDE);
    if (came.tile) png.check(came.tile, FX.TILE_SIDE);
    return came;
  }
  const redFirst = (px) => {
    for (let i = 0; i < px.length; i += 4) [px[i], px[i + 2]] = [px[i + 2], px[i]];
    return px;
  };
  /** the small copy of one of ours for a friend's PC, with what moves on it behind it; null when there is none */
  function forFriend(hash) {
    const d = design(String(hash || ""));
    if (d) {
      const small = file(d.id, "share.webp");
      if (small || !d.later) return small ? fs.readFileSync(small) : null;
    }
    const m = [...load().values()].find((x) => x.hash === hash);
    const f = m && file(m.id, "share.webp");
    if (!f) return friendSmall(hash) ? fs.readFileSync(friendSmall(hash)) : null;
    const small = fs.readFileSync(f);
    try {
      const all = m.anim ? map.withMotion(small, motion(hash)) : small;
      return all.length <= MAX_SHARE ? all : small;
    } catch (e) {
      return small;
    }
  }
  /** one of our own designs for Rocket League, or null */
  function designed(hash) {
    const d = design(String(hash || ""));
    return d && d.rld ? taken(d, d.rld, "rld") : null;
  }
  /** the recipe of a decal that moves, for Rocket League; null for a still one, or when it is damaged */
  function animated(hash) {
    const box = path.join(home(), "game");
    const f = path.join(box, hash + ".rla");
    if (HASH.test(String(hash)) && fs.existsSync(f)) return fs.utimesSync(f, new Date(), new Date()), f;
    const own = design(String(hash || ""));
    if (own && own.rla !== undefined) return own.rla ? taken(own, own.rla, "rla") : null;
    try {
      const m = motion(hash);
      if (!m) return null;
      const px = png.pixels(m.masks, FX.MASK_SIDE);
      const tile = m.tile ? { side: FX.TILE_SIDE, pixels: redFirst(png.pixels(m.tile, FX.TILE_SIDE)) } : null;
      fs.mkdirSync(box, { recursive: true });
      put(f, map.recipe(m.tracks, px, FX.MASK_SIDE, tile));
      prune(box, ".rla", UNPACKED);
      return f;
    } catch (e) {
      log.warn(`decal ${hash}: it stands still in Rocket League: ${(e && e.message) || e}`);
      return null;
    }
  }
  /** the same, only when it is there already */
  const readyAnim = (hash) => {
    const f = path.join(home(), "game", hash + ".rla");
    return HASH.test(String(hash)) && fs.existsSync(f) ? f : "";
  };
  /** only the files used last stay */
  function prune(box, ext, keep) {
    // (<hash><ext> and no other: ".png" is not ".thumb.png")
    const all = fs.readdirSync(box).filter((n) => n.slice(20) === ext).map((n) => path.join(box, n)).map((p) => ({ p, t: fs.statSync(p).mtimeMs }));
    for (const x of all.sort((a, b) => b.t - a.t).slice(keep)) {
      try {
        fs.rmSync(x.p, { force: true });
      } catch (e) {
        /* Rocket League reads it right now: next time */
      }
    }
  }

  return { list, get, save, rename, remove, layers, file, byHash, keepFriend, friendSmall, unpacked, ready, animated, readyAnim, made, forFriend, designed, again, owned };
}

module.exports = { create, hashOf, isWebp, SIDE, MAX, HASH, MAX_SHARE };
