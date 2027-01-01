// @ts-check
"use strict";

/**
 * The player's own song after a goal (main process, issue 198).
 *
 * The window (ui.js) reads the file, cuts the part out of it and sends its plain samples here. They become a sound bank
 * as Rocket League's sound system loads it (car-presets/anthem-bank.js), which our BakkesMod plugin plays when a goal
 * falls (bakkesmod/src/anthem_game.cpp). Nothing goes into Rocket League's folder, and the song stays on this PC.
 */

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const BANK = require("../car-presets/anthem-bank");
const { EXT, titleOf } = require("../menu-music/files");
const { RATE, LENGTH } = require("./rules");

/** no song is bigger than this (bytes): the window would have to hold all of it */
const MAX_FILE = 80 * 1024 * 1024;

module.exports = function activate(/** @type {any} */ ctx) {
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const fail = (/** @type {any} */ x) => ({ ok: false, error: ctx.t(x) });
  const service = (/** @type {string} */ name) => (ctx.services.has(name) ? ctx.services.get(name) : null);
  const d = () => ctx.data.get();
  const bankFile = (/** @type {string} */ key) => path.join(ctx.filesDir, key + ".bnk");
  const folderSongs = () => {
    try {
      return service("menu-music").files() || [];
    } catch (e) {
      return [];
    }
  };
  /** the folder for songs after goals (music\goal songs), and what lies in it; "" without the menu music plugin */
  const goalDir = () => {
    try {
      return service("menu-music").goalDir() || "";
    } catch (e) {
      return "";
    }
  };
  const goalSongs = () => {
    try {
      return service("menu-music").goalFiles() || [];
    } catch (e) {
      return [];
    }
  };
  /** does the chosen song lie among the menu's songs? */
  const among = (/** @type {any} */ s) => !!s && folderSongs().some((/** @type {any} */ x) => String(x.file).toLowerCase() === s.file.toLowerCase());
  /** @returns {{ file: string, title: string, start: number, length: number, volume: number, key?: string } | null} */
  const song = () => (d().song && typeof d().song.file === "string" ? d().song : null);
  const ready = () => {
    const s = song();
    return !!(s && s.key && /^[0-9a-f]{20}$/.test(s.key) && fs.existsSync(bankFile(s.key)));
  };

  // ------------------------------------------------------------------ to Rocket League

  let sent = "";
  /** the song and whose goals play it, as our BakkesMod plugin keeps them (it reads them when Rocket League starts too) */
  function send() {
    const bm = service("bm-plugin");
    if (!bm || typeof bm.send !== "function") return false;
    const s = song();
    const on = ctx.settings.get("on") !== false && ready() && !!s;
    const p = { song: on && s ? { key: s.key, file: bankFile(String(s.key)) } : null, who: ctx.settings.get("who") || "mine" };
    const sig = JSON.stringify(p);
    if (sig === sent) return true;
    // (nothing was ever set: the plugin need not hear of it)
    if (!on && !sent && !d().told) return true;
    if (!bm.send("goal-music", p)) return false;
    sent = sig;
    if (d().told !== on) {
      d().told = on;
      ctx.data.save();
    }
    return true;
  }
  ctx.events.on("game:match-starting", () => void send());
  ctx.settings.onChange(() => (send(), ctx.ui.push("changed", {})));

  // the menu music leaves this one out: it is for goals, unless the player wants it in both
  if (typeof ctx.services.provide === "function")
    ctx.services.provide("goal-music", { notInMenu: () => (song() && ctx.settings.get("inMenu") !== true ? /** @type {any} */ (song()).file : null) });

  // ------------------------------------------------------------------ what the window asks

  const act = (/** @type {string} */ name, /** @type {Function} */ fn) => ctx.actions.register(name, (/** @type {any} */ p) => fn(p || {}), { duringMatch: true });
  const view = () => {
    const s = song();
    return {
      ok: true,
      on: ctx.settings.get("on") !== false,
      who: ctx.settings.get("who") || "mine",
      song: s && { title: s.title, start: s.start, length: s.length, volume: s.volume, there: fs.existsSync(s.file), ready: ready(), among: among(s) },
      inMenu: ctx.settings.get("inMenu") === true,
      folder: !!goalDir(),
      songs: [...goalSongs().map((/** @type {any} */ x) => ({ id: x.id, title: x.title, own: true })), ...folderSongs().map((/** @type {any} */ x) => ({ id: x.id, title: x.title }))],
      kinds: [...EXT].map((x) => x.slice(1).toUpperCase()),
    };
  };
  act("view", view);
  act("set", (/** @type {any} */ p) => {
    if (typeof p.on === "boolean") ctx.settings.set("on", p.on);
    if (typeof p.inMenu === "boolean") ctx.settings.set("inMenu", p.inMenu);
    if (["mine", "team", "all"].includes(p.who)) ctx.settings.set("who", p.who);
    return { ok: true };
  });
  const take = (/** @type {string} */ file) => {
    d().song = { file, title: titleOf(file), start: 0, length: LENGTH.usual, volume: 100 };
    ctx.data.save();
    return { ok: true };
  };
  /** id: a song of the menu music's folder; without one the player picks a file */
  act("choose", async (/** @type {any} */ p) => {
    if (p.id != null) {
      const x = [...goalSongs(), ...folderSongs()].find((/** @type {any} */ y) => y.id === p.id);
      return x ? take(x.file) : fail(L("Diese Datei gibt es nicht mehr.", "This file is gone."));
    }
    let dialog = null;
    try {
      dialog = require("electron").dialog;
    } catch (e) {
      dialog = null;
    }
    if (!dialog) return fail(L("Das geht nur im Hub.", "This only works in the hub."));
    const win = ctx.game.get("main", "win");
    const o = { title: ctx.t(L("Tor-Musik wählen", "Choose the goal music")), properties: ["openFile"], filters: [{ name: "Audio", extensions: [...EXT].map((x) => x.slice(1)) }] };
    const r = await (win && !win.isDestroyed() ? dialog.showOpenDialog(win, o) : dialog.showOpenDialog(o));
    const file = r && !r.canceled && r.filePaths ? r.filePaths[0] : null;
    if (!file) return { ok: true, none: true };
    if (!EXT.has(path.extname(file).toLowerCase())) return fail(L("Das ist keine Musikdatei.", "This is no music file."));
    return take(file);
  });
  act("openFolder", () => {
    const dir = goalDir();
    if (!dir) return fail(L("Das Plugin Menü-Musik ist aus.", "The menu music plugin is off."));
    let shell = null;
    try {
      shell = require("electron").shell;
    } catch (e) {
      shell = null;
    }
    if (shell) shell.openPath(dir);
    return { ok: true, dir };
  });
  /** the whole file, for the window to read the music out of it */
  act("read", async () => {
    const s = song();
    if (!s) return fail(L("Wähle zuerst ein Lied.", "Choose a song first."));
    try {
      if ((await fs.promises.stat(s.file)).size > MAX_FILE) return fail(L("Diese Datei ist zu gross.", "This file is too big."));
      return { ok: true, bytes: new Uint8Array(await fs.promises.readFile(s.file)) };
    } catch (e) {
      return fail(L("Die Datei wurde verschoben oder gelöscht.", "The file was moved or deleted."));
    }
  });
  /** pcm: the part as it plays, 16 bit, left and right side by side, 48,000 a second */
  act("save", (/** @type {any} */ p) => {
    const s = song();
    const pcm = p.pcm && Buffer.from(p.pcm.buffer || p.pcm, p.pcm.byteOffset || 0, p.pcm.byteLength);
    if (!s || !pcm || pcm.length < RATE * 4 || pcm.length > RATE * 4 * (LENGTH.max + 1)) return fail(L("Das hat nicht geklappt.", "That did not work."));
    const key = crypto.createHash("sha256").update(pcm).digest("hex").slice(0, 20);
    fs.mkdirSync(ctx.filesDir, { recursive: true });
    if (!fs.existsSync(bankFile(key))) {
      const { bank } = BANK.build(pcm, { rate: RATE, channels: 2, key });
      fs.writeFileSync(bankFile(key) + ".tmp", bank);
      fs.renameSync(bankFile(key) + ".tmp", bankFile(key));
    }
    const n = (/** @type {any} */ v, /** @type {number} */ lo, /** @type {number} */ hi) => Math.max(lo, Math.min(hi, Number(v) || 0));
    d().song = { ...s, start: n(p.start, 0, 36000), length: n(p.length, LENGTH.min, LENGTH.max), volume: n(p.volume, 0, 100), key };
    ctx.data.save();
    send();
    // the songs before this one: ours alone, by their names
    for (const f of fs.readdirSync(ctx.filesDir)) if (/^[0-9a-f]{20}\.bnk$/.test(f) && f !== key + ".bnk") fs.rmSync(path.join(ctx.filesDir, f), { force: true });
    return { ok: true };
  });
  act("clear", () => {
    d().song = null;
    ctx.data.save();
    send();
    return { ok: true };
  });

  return {
    deactivate: () => {
      const bm = service("bm-plugin");
      if (d().told && bm && typeof bm.send === "function") bm.send("goal-music", { song: null, who: "mine" });
    },
  };
};
