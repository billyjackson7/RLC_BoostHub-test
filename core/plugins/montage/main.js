// @ts-check
"use strict";

/**
 * The montage editor (main process). The editor itself is a BakkesMod plugin of its own, BoostHubMontage.dll (source in
 * bakkesmod/montage): it plays replays in Rocket League, changes what they show and films them. Here:
 *
 *  - the DLL goes into BakkesMod and out again, by the same rules as our other one (car-presets/bm-install.js)
 *  - what lies in Documents\BoostHub Montage is listed: clips (replays kept with a key), films, projects
 *  - "open it in the game" is an order in a file the DLL looks at (data\boosthubmontage\do.txt)
 *
 * Nothing is uploaded, nothing leaves the PC.
 */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { pathToFileURL } = require("url");
const { installer } = require("../car-presets/bm-install");
const firstSetup = require("../../boot/first-setup");

const I = installer("BoostHubMontage.dll");
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const CLIPS = 60;

/** files of a folder, the newest first @param {string} dir @param {RegExp} kind */
function list(dir, kind) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch (e) {
    return []; // not there yet
  }
  const out = [];
  for (const name of names) {
    if (!kind.test(name)) continue;
    try {
      const st = fs.statSync(path.join(dir, name));
      if (st.isFile() && st.size > 0) out.push({ name, file: path.join(dir, name), at: st.mtimeMs, mb: Math.round(st.size / 1e5) / 10 });
    } catch (e) {
      /* it is just being written */
    }
  }
  return out.sort((a, b) => b.at - a.at).slice(0, CLIPS);
}
/** which part of a kept replay is the clip (written beside it) */
function partOf(/** @type {string} */ file) {
  try {
    const j = JSON.parse(fs.readFileSync(file + ".json", "utf8"));
    const from = Number(j.from);
    const to = Number(j.to);
    return Number.isFinite(from) && to > from ? { from, to, where: j.where === "freeplay" ? "freeplay" : "match" } : null;
  } catch (e) {
    return null;
  }
}

/** the names the player gave, one file for this page and for the editor in the game (bakkesmod/montage/ui.cpp) */
const keyOf = (/** @type {string} */ file) => file.replace(/\\/g, "/").replace(/[A-Z]/g, (c) => c.toLowerCase());
function names(/** @type {string} */ home) {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(home, "names.json"), "utf8"));
    return j && j.names && typeof j.names === "object" && !Array.isArray(j.names) ? j.names : {};
  } catch (e) {
    return {}; // none yet
  }
}
function rename(/** @type {string} */ home, /** @type {string} */ file, /** @type {unknown} */ name) {
  const all = names(home);
  const n = String(name || "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 100);
  if (n) all[keyOf(file)] = n;
  else delete all[keyOf(file)];
  const to = path.join(home, "names.json");
  fs.writeFileSync(to + ".tmp", JSON.stringify({ v: 1, names: all }, null, 1));
  fs.renameSync(to + ".tmp", to);
  return n;
}

module.exports = function activate(/** @type {any} */ ctx) {
  const log = ctx.log;
  const DLL = path.join(__dirname, "bakkesmod", I.DLL);
  // (the same folder the DLL asks Windows for, also when OneDrive or the player moved it)
  const docs = () => {
    try {
      return require("electron").app.getPath("documents");
    } catch (e) {
      return path.join(os.homedir(), "Documents");
    }
  };
  const home = path.join(docs(), "BoostHub Montage");
  const no = (/** @type {any} */ x) => ({ ok: false, error: ctx.t ? ctx.t(x) : x.en });
  const bm = () => (ctx.services && ctx.services.has("bm-plugin") ? ctx.services.get("bm-plugin") : null);
  /** where BakkesMod lies, and whether Rocket League answers */
  const place = () => {
    const s = bm() && bm().state();
    return s && s.bm && s.dir ? { dir: String(s.dir), alive: !!s.alive } : null;
  };

  // ---------------------------------------------------------------- the DLL
  let busy = false;
  let said = "";
  /** how often the file did not go in under the running game: after three times only its next start helps (each try takes
   *  the plugin out of the game and puts it back, and that every twenty seconds is a stutter) */
  let failed = 0;
  async function ensure() {
    // a new install is asked first, and "nothing of ours in BakkesMod" counts for this file too
    if (firstSetup.waits(firstSetup.dirOf(ctx), "bm") || (bm() && bm().state().enabled === false)) return;
    const p = place();
    if (busy || !p || !fs.existsSync(DLL)) return;
    const st = I.state({ bmDir: p.dir, dll: DLL });
    if (!p.alive) failed = 0;
    if (st.same && st.line) return config(p.dir);
    if (p.alive) {
      // as with our other plugin (car-presets/bm.js): never in the middle of a match, the game stands still for a moment
      const s = typeof bm().status === "function" ? bm().status() : null;
      if (failed >= 3 || (s && !["menu", "freeplay", "training"].includes(String(s.where || "")))) return config(p.dir);
    }
    busy = true;
    try {
      const send = ctx.game && ctx.game.get && ctx.game.get("main", "rconSend");
      const where = p.alive && typeof send === "function";
      const r = where ? await I.hotSwap({ bmDir: p.dir, dll: DLL, send: (cmds) => send(cmds, 3000) }) : I.install({ bmDir: p.dir, dll: DLL, running: false });
      failed = where && !r.ok ? failed + 1 : 0;
      const text = r.ok ? r.actions.join("; ") : r.why || "";
      if (text && text !== said) (said = text), log.info(`montage editor: ${r.ok ? "" : "not installed yet: "}${text}`);
      config(p.dir);
    } catch (e) {
      const text = String((e && /** @type {any} */ (e).message) || e);
      if (text !== said) (said = text), log.warn("montage editor: " + text);
    } finally {
      busy = false;
    }
  }
  /** the key for clips: the DLL reads it itself, nothing goes into BakkesMod's binds */
  let wrote = "";
  function config(/** @type {string} */ dir) {
    const text = JSON.stringify({ clipKey: String(ctx.settings.get("clipKey") ?? "F8"), clipSeconds: Number(ctx.settings.get("clipSeconds")) || 20 });
    if (text === wrote) return;
    const d = I.files(dir).data;
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, "config.json"), text);
    wrote = text;
  }
  /** @param {string[]} lines */
  function order(lines) {
    const p = place();
    if (!p) return no(L("BakkesMod wurde nicht gefunden.", "BakkesMod was not found."));
    if (!p.alive) return no(L("Öffne zuerst Rocket League.", "Open Rocket League first."));
    if (!I.state({ bmDir: p.dir, dll: DLL }).dll) return no(L("Der Editor wird beim nächsten Start von Rocket League eingerichtet.", "The editor is set up with the next start of Rocket League."));
    const d = I.files(p.dir).data;
    fs.mkdirSync(d, { recursive: true });
    // whole or not at all: the DLL looks several times a second
    const tmp = path.join(d, "do.tmp");
    fs.writeFileSync(tmp, lines.join("\n") + "\n");
    fs.renameSync(tmp, path.join(d, "do.txt"));
    return { ok: true };
  }

  const timer = setInterval(() => void ensure(), 20000);
  if (timer.unref) timer.unref();
  const first = setTimeout(() => void ensure(), 6000);
  if (first.unref) first.unref();

  // ---------------------------------------------------------------- what the page shows
  /** only files this plugin lists are ever opened, played or thrown away */
  const known = (/** @type {any} */ file) => [...list(path.join(home, "Clips"), /\.replay$/i), ...list(path.join(home, "Films"), /\.mp4$/i), ...list(path.join(home, "Projects"), /\.json$/i)].find((x) => x.file === file) || null;

  ctx.actions.register("view", () => {
    const p = place();
    const st = p ? I.state({ bmDir: p.dir, dll: DLL }) : null;
    const own = names(home);
    return {
      ok: true,
      game: !!(p && p.alive),
      ready: !!(st && st.dll),
      bm: !!p,
      key: String(ctx.settings.get("clipKey") ?? "F8"),
      seconds: Number(ctx.settings.get("clipSeconds")) || 20,
      clips: list(path.join(home, "Clips"), /\.replay$/i).map((x) => ({ ...x, name: String(own[keyOf(x.file)] || x.name.replace(/\.replay$/i, "")), part: partOf(x.file) })),
      films: list(path.join(home, "Films"), /\.mp4$/i).map((x) => ({ ...x, name: x.name.replace(/\.mp4$/i, ""), src: pathToFileURL(x.file).href })),
      projects: list(path.join(home, "Projects"), /\.json$/i).map((x) => ({ ...x, name: x.name.replace(/\.json$/i, "") })),
    };
  });
  ctx.actions.register("open", (/** @type {any} */ q) => {
    const x = q && q.file ? known(q.file) : null;
    if (q && q.file && !x) return no(L("Die Datei ist nicht mehr da.", "The file is gone."));
    if (!x) return order(["montage_open"]);
    // (its orders are split at spaces: the path goes in quotes)
    const file = x.file.replace(/\\/g, "/");
    return order(["montage_open", /\.json$/i.test(x.file) ? `montage_project "${file}"` : `montage_play "${file}"`]);
  });
  /** a name of the player's own, #tags in it if they like; empty: the old one again. The file itself stays as it is: projects know it by its place */
  ctx.actions.register("rename", (/** @type {any} */ q) => {
    const x = q && known(q.file);
    if (!x || !/\.replay$/i.test(x.file)) return no(L("Die Datei ist nicht mehr da.", "The file is gone."));
    return { ok: true, name: rename(home, x.file, q.name) };
  });
  ctx.actions.register("remove", async (/** @type {any} */ q) => {
    const x = q && known(q.file);
    if (!x) return no(L("Die Datei ist nicht mehr da.", "The file is gone."));
    const shell = require("electron").shell;
    // into the recycle bin, never gone for good
    await shell.trashItem(x.file);
    if (fs.existsSync(x.file + ".json")) await shell.trashItem(x.file + ".json");
    return { ok: true };
  });
  ctx.actions.register("folder", async (/** @type {any} */ q) => {
    const d = path.join(home, ["Films", "Music", "Pictures", "Clips"].includes(q && q.which) ? q.which : "Films");
    fs.mkdirSync(d, { recursive: true });
    const why = await require("electron").shell.openPath(d);
    return why ? { ok: false, error: why } : { ok: true };
  });
  if (ctx.settings.onChange) ctx.settings.onChange(() => place() && config(/** @type {any} */ (place()).dir));

  return { deactivate: () => (clearInterval(timer), clearTimeout(first)) };
};
module.exports.list = list;
module.exports.partOf = partOf;
module.exports.names = names;
module.exports.rename = rename;
