"use strict";

/**
 * Decals of your own, the main part: the library (wraps.js) for the window, and what a car wears of it on its way to
 * our plugin in Rocket League. A decal travels with the look it belongs to: { hash, file, body } per team.
 *
 * The service "car-decals" is for the rest of BoostHub: grant() puts a decal somebody earned into the library (a
 * season's reward), once.
 */

const fs = require("fs");
const path = require("path");
const wraps = require("./wraps");
const png = require("./png");
const map = require("./decal-map");
const designs = require("./decal-designs");
const paints = require("./car-paint");
const model = require("./model");
const gifts = require("./gifts");
const everyCar = require("./every-car");
const smallPics = require("./small-pics");
const giftNet = require("./gift-net");
const giftCodes = require("./gift-codes");
const { devInstall } = require("../../boot/apply-update");

const PNG_URL = /^data:image\/png;base64,/;
const WEBP_URL = /^data:image\/webp;base64,/;
const bytes = (url, re) => (typeof url === "string" && re.test(url) ? Buffer.from(url.slice(url.indexOf(",") + 1), "base64") : null);
const dataUrl = (file, mime) => {
  try {
    return `data:${mime};base64,` + fs.readFileSync(file).toString("base64");
  } catch (e) {
    return null;
  }
};

module.exports = function wrapsMain(ctx, api) {
  /** special decals by code (gifts.js) */
  const special = gifts.create({ dir: () => path.join(ctx.filesDir, "gifts"), ...giftNet, config: giftNet.config(), log: ctx.log });
  /** folders of designs that come with BoostHub (plugin free-decals) @type {Set<string>} */
  const free = new Set();
  /** the same for designs painted around the car (car-paint.js), with what says which are not earned yet @type {Map<string, { locked?: (key: string) => boolean }>} */
  const painted = new Map();
  /** decals that came another way (plugin free-decals, its shelf): functions that say which @type {Set<() => any[]>} */
  const others = new Set();
  /** designs that go on every car (plugin boost-pass): { resolve, ready, families } @type {Set<any>} */
  const families = new Set();
  const lib = wraps.create({ dir: () => path.join(ctx.filesDir, "decals"), log: ctx.log, gifts: () => [...[...free].flatMap((d) => designs.shipped(d, ctx.log)), ...[...painted].flatMap(([d, o]) => paints.list(d, (body) => (api.skinOf ? api.skinOf(body) : null), ctx.log).map((x) => (o && o.locked ? { ...x, locked: () => !!o.locked(x.key) } : x))), ...special.list(), ...[...others].flatMap((f) => f())], more: () => [...families], dev: !!devInstall(path.resolve(__dirname, "../../..")) });

  // what was made for one car goes on every other one too, for everybody who has it: free, earned or with a code
  const wide = everyCar.create({
    dir: () => path.join(ctx.filesDir, "every-car"), owned: () => lib.owned(), log: ctx.log,
    shape: (body) => (api.shapeOf ? api.shapeOf(body) : null),
    draw: (m) => ctx.ui.push("drawDecal", m),
    done: () => told(),
  });
  families.add(wide);

  /** the little pictures of the lists: made once for each decal, in the background (small-pics.js) */
  const little = smallPics.create({ dir: () => path.join(ctx.filesDir, "small"), log: ctx.log, done: () => tellWindow() });
  const read = (/** @type {string | null} */ f) => (f ? fs.readFileSync(f) : null);
  const shown = (m) => {
    return { id: m.id, name: m.name, body: m.body, at: m.at, from: m.from, ours: !lib.made(m.id), layers: m.layers, anim: !!m.anim, thumb: little.of(m.hash, () => read(lib.file(m.id, "thumb.png") || lib.file(m.id, "decal.png"))) };
  };
  const list = () => lib.list().map(shown);
  const every = () => [...families].flatMap((f) => f.families()).map(({ pic, big, ...f }) => (pic ? { ...f, thumb: little.of(pic, big) } : f));
  const tellWindow = () => {
    try {
      ctx.ui.push("presets", { kind: "decals", list: list(), families: every(), codes: special.on() });
    } catch (e) {
      ctx.log.warn("the window was not told about the decals:", e);
    }
  };
  const told = () => {
    tellWindow();
    api.changed();
  };

  /**
   * What makes a decal move, for our plugin: its recipe and the car's shape, or one of our own designs; {} when it stands
   * still, or shall: the setting "Animated decals" is for all cars, the player's own, or none. mine: it is on theirs
   */
  function motionFor(hash, body, mine) {
    const who = ctx.settings.get("decalMotion") || "all";
    if (who === "off" || (who === "mine" && !mine)) return {};
    const design = lib.designed(hash);
    if (design) return { design };
    const anim = lib.animated(hash);
    const map = anim && api.mapOf ? api.mapOf(body) : "";
    return anim ? { anim, ...(map ? { map } : {}) } : {};
  }
  /** a decal for our plugin in Rocket League, or null when it is gone; mine: on the player's own car */
  function forGame(id, mine = true) {
    const m = lib.get(id);
    const file = m && lib.unpacked(m.hash);
    return file ? { hash: m.hash, file, body: m.body, ...(m.anim ? motionFor(m.hash, m.body, mine) : {}) } : null;
  }
  /** is this decal there, and made for this car? */
  const fits = (id, body) => {
    const m = lib.get(id);
    return !!m && m.body === Number(body);
  };
  /** decals by their ids, { blue, orange }, as the plugin takes them; null for none */
  function refs(ids, mine = true) {
    const blue = ids && ids.blue ? forGame(ids.blue, mine) : null;
    const orange = ids && ids.orange ? forGame(ids.orange, mine) : null;
    return blue || orange ? { blue, orange } : null;
  }
  /** the library for the editor inside Rocket League (presets.json): its pictures, and the ones ready for the car */
  const forEditor = () => lib.list().map((m) => ({ id: m.id, name: m.name, body: m.body, hash: m.hash, thumb: lib.file(m.id, "thumb.png") || "", file: lib.ready(m.hash), ...(m.anim && lib.ready(m.hash) ? motionFor(m.hash, m.body, true) : {}) }));
  /** what a preset wears of its own on both teams, whatever car it is on (the plugin looks at that) */
  const ofPreset = (preset) => refs({ blue: model.wrapOf(preset, "blue"), orange: model.wrapOf(preset, "orange") });

  const both = { duringMatch: true };
  ctx.actions.register("decals", () => ({ list: list(), families: every(), max: wraps.MAX, side: wraps.SIDE, codes: special.on() }), both);
  ctx.actions.register("decal", (p) => {
    const m = lib.get(p && p.id);
    if (!m) return null;
    return { ...shown(m), layersData: lib.layers(m.id), picture: dataUrl(lib.file(m.id, "decal.png"), "image/png") };
  }, both);
  /** can this car wear what goes on every car? */
  ctx.actions.register("decalFits", (p) => {
    const body = Math.floor(Number(p && p.body)), ok = wide.fits(body);
    if (ok) setTimeout(() => wide.warm(body), 400);
    return ok;
  }, both);
  /** makes a decal for the car its number names -> is it there? */
  ctx.actions.register("decalMake", (p) => wide.make(String((p && p.id) || "")), both);
  ctx.actions.register("drawDecal", (p) => {
    const x = wide.forDrawing(String((p && p.id) || ""));
    return x && (x.rld ? { rld: x.rld.toString("base64") } : { picture: "data:image/png;base64," + x.picture.toString("base64") });
  }, both);
  ctx.actions.register("drawnDecal", (p) => wide.drawn(String((p && p.id) || ""), { picture: bytes(p && p.picture, PNG_URL), share: bytes(p && p.share, WEBP_URL) }), both);
  /** its picture for the 3D car of the garage: the small copy, or the picture itself */
  ctx.actions.register("decalPicture", (p) => {
    const m = lib.get(p && p.id);
    const f = m && lib.file(m.id, "share.webp");
    return m ? { hash: m.hash, url: f ? dataUrl(f, "image/webp") : dataUrl(lib.file(m.id, "decal.png"), "image/png") } : null;
  }, both);
  ctx.actions.register("decalSave", (p) => {
    const picture = bytes(p && p.picture, PNG_URL);
    if (!picture) return { ok: false, error: "picture" };
    const masks = p.anim ? bytes(p.anim.masks, PNG_URL) : null;
    try {
      const m = lib.save({ id: p.id || null, name: p.name, body: Math.floor(Number(p.body)), picture, share: bytes(p.share, WEBP_URL), thumb: bytes(p.thumb, PNG_URL), layers: p.layers && typeof p.layers === "object" ? p.layers : null, from: p.from === "editor" ? "editor" : "upload", anim: masks ? { tracks: p.anim.tracks, masks, tile: bytes(p.anim.tile, PNG_URL) } : null });
      ctx.log.info(`decal "${m.name}" saved (${m.anim ? "it moves, " : ""}${Math.round(picture.length / 1024)} KB, car ${m.body})`);
      told();
      return { ok: true, decal: shown(m), layersLost: !!p.layers && !m.layers };
    } catch (e) {
      const why = String((e && e.message) || e);
      ctx.log.warn("decal not saved: " + why);
      return { ok: false, error: ["full", "gone"].includes(why) ? why : "picture" };
    }
  }, both);
  ctx.actions.register("decalRename", (p) => {
    const m = lib.rename(p && p.id, p && p.name);
    if (m) told();
    return { ok: !!m };
  }, both);
  ctx.actions.register("decalRemove", (p) => {
    const ok = lib.remove(p && p.id);
    if (ok) {
      api.dropWrap(p.id);
      told();
    }
    return { ok };
  });
  /** which car a picture file is made for, when it is a decal somebody handed on ({ name, body }), or null */
  ctx.actions.register("decalNote", (p) => {
    const b = bytes(p && p.picture, PNG_URL);
    const n = b && png.note(b);
    return n && Number(n.body) > 0 ? { name: String(n.name || "").slice(0, 32), body: Number(n.body) } : null;
  }, both);
  /** a file for the player: a decal to hand on ({ id }), or a picture the window made ({ picture, name }: the template) */
  ctx.actions.register("decalExport", async (p) => {
    const m = p && p.id && lib.made(p.id) ? lib.get(p.id) : null;
    if (p && p.id && !m) return { ok: false };
    const text = p && typeof p.text === "string" ? Buffer.from(p.text.slice(0, 20000), "utf8") : null;
    const data = m ? fs.readFileSync(lib.file(m.id, "decal.png")) : text || bytes(p && p.picture, PNG_URL);
    if (!data) return { ok: false };
    const ext = text ? "txt" : "png";
    const name = String((m ? m.name : p.name) || "decal").replace(/[<>:"/\\|?*\x00-\x1f]+/g, " ").trim().slice(0, 60) || "decal";
    const { app, dialog } = require("electron");
    const r = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath("downloads"), `${name}.${ext}`), filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (!r || r.canceled || !r.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(r.filePath, data);
    return { ok: true, file: path.basename(r.filePath) };
  }, both);

  // ---- special decals: a code, or the word that brings them back

  /** -> gifts.js redeem, with the decals that are here now */
  const came = (r) => {
    if (r.ok) lib.again(), told();
    const ids = new Set(r.ids || []);
    return { ...r, drops: r.ok ? special.drops().filter((d) => ids.has(d.id)) : [], decals: r.ok ? list().filter((d) => d.ours && ids.has(d.id)) : [], state: special.state() };
  };
  ctx.actions.register("gifts", () => special.state(), both);
  ctx.actions.register("giftRedeem", async (p) => came(await special.redeem(String((p && p.text) || "").slice(0, 200))), both);
  ctx.actions.register("giftAgain", async () => came(await special.again()), both);
  ctx.actions.register("giftWords", () => special.words(), both);
  /** the word as a file in the downloads: no window that would open behind Rocket League */
  ctx.actions.register("giftWordFile", (p) => {
    const words = special.words();
    if (!words.length) return { ok: false };
    const name = "BoostHub recovery word.txt";
    fs.writeFileSync(path.join(require("electron").app.getPath("downloads"), name), `${ctx.t((p && p.text) || "").slice(0, 1000)}\r\n\r\n${words.join("\r\n")}\r\n`);
    return { ok: true, file: name };
  }, both);
  /** the clipboard, for a code: the page inside Rocket League never has the focus a browser asks for. Only what is a code
   *  or a word of ours comes back, nothing else of what lies there; with { word: true } our own goes in */
  ctx.actions.register("giftClip", (p) => {
    const board = require("electron").clipboard;
    if (p && p.word) return board.writeText(special.words().join("\r\n")), { ok: true };
    const text = giftCodes.inText(board.readText());
    return { ok: !!text, text };
  }, both);

  // ---- friends (the coop plugin carries it): what they wear, and the pictures that are not here yet

  /** window-made pictures of friends' decals: hash -> done(file | null) */
  const waiting = new Map();
  ctx.actions.register("decalFriend", (p) => {
    const done = waiting.get(p && p.hash);
    if (!done) return { ok: false };
    let file = null;
    try {
      const b = bytes(p.picture, PNG_URL);
      if (b) file = lib.keepFriend(p.hash, b, done.small);
    } catch (e) {
      ctx.log.warn("a friend's decal is no picture: " + ((e && e.message) || e));
    }
    done(file);
    return { ok: !!file };
  }, both);
  /** the small picture of a friend's decal as Rocket League needs it: the window makes it (a canvas) */
  function takeFriend(hash, small) {
    const have = lib.byHash(hash);
    if (have) return Promise.resolve(have);
    if (!wraps.HASH.test(String(hash)) || !wraps.isWebp(small)) return Promise.resolve(null);
    return new Promise((resolve) => {
      const done = (file) => {
        clearTimeout(timer);
        waiting.delete(hash);
        resolve(file);
      };
      done.small = small; // goes on to the other friends as it came
      const timer = setTimeout(() => done(null), 20000);
      if (timer.unref) timer.unref();
      waiting.set(hash, done);
      ctx.ui.push("presets", { kind: "friend-decal", hash, picture: "data:image/webp;base64," + small.subarray(0, map.pictureEnd(small)).toString("base64"), side: wraps.SIDE });
    });
  }
  /** the small picture of one of our decals, or of a friend's, for another friend's PC */
  const small = (hash) => lib.forFriend(hash);

  if (ctx.services && typeof ctx.services.provide === "function") {
    ctx.services.provide("car-decals", {
      list: () => lib.list(),
      /** for the people you play with (the coop plugin): the small copy of one of yours, a picture by its hash, one of theirs */
      small,
      fileOf: lib.unpacked,
      /** the drops of ours that came with a code (plugin free-decals opens them) */
      boxes: () => special.drops(),
      /** what makes a decal move in Rocket League, ours or a friend's; {} when it stands still */
      motion: (hash, body, mine) => motionFor(hash, body, !!mine),
      take: takeFriend,
      /** a folder of designs that everybody has (plugin free-decals); returns how to take them away again */
      designs(folder) {
        free.add(folder);
        lib.again(); // (read when somebody asks for the list, not while BoostHub starts)
        return () => void (free.delete(folder) && lib.again());
      },
      /** the same for a folder of designs that are painted on every car they name (car-paint.js) */
      paints(folder, o = {}) {
        painted.set(folder, o);
        lib.again();
        return () => void (painted.delete(folder) && lib.again());
      },
      /** more of ours, as gifts.js asWrap makes them; returns how to take them away again. After a change: told() */
      more(list) {
        others.add(list);
        lib.again();
        return () => void (others.delete(list) && lib.again());
      },
      again: () => lib.again(),
      /** designs that go on every car, made for one when it wears them: { resolve(id or hash), ready(), families() } */
      family(f) {
        families.add(f);
        return () => void families.delete(f);
      },
      /** is this decal the player's? one that goes on every car counts, made or not */
      has: (id) => !!lib.get(id),
      /** the shape of a car: { stamp, read() -> skin }, or null */
      shape: (body) => (api.shapeOf ? api.shapeOf(body) : null),
      /** a locked one was earned: the garage shows it now */
      told,
      /** a decal somebody earned: { key, name, body, picture: Buffer (PNG, 2048 x 2048) }. The same key comes once. */
      grant({ key, name, body, picture, share, thumb }) {
        const had = lib.list().find((m) => m.grant === key);
        if (had) return had;
        const m = lib.save({ name, body, picture, share, thumb, from: "reward", grant: key });
        told();
        return m;
      },
    });
  }

  return { lib, list, forEditor, ofPreset, refs, fits, forGame, takeFriend, small, byHash: lib.byHash };
};
