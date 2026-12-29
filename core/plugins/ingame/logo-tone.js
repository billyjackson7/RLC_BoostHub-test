"use strict";

const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");
const { toneOf, SIZE } = require("./ui/crest-tone");

/**
 * The tone of a logo the page may show but not read (ui/crest-tone.js). Only the game's logo folders and the folder of its
 * world editor's pictures are read, whatever the page asks for; the answer is one word.
 * @param {any} ctx @param {any} [nativeImage] Electron's
 */
module.exports = function logoTone(ctx, nativeImage) {
  function pictures() {
    if (nativeImage) return nativeImage;
    try {
      return require("electron").nativeImage || null;
    } catch (e) {
      return null; // tests
    }
  }
  function folders(/** @type {string} */ name) {
    const out = [];
    const src = ctx.game.get("main", "LOGO_SRC");
    if (typeof src === "string" && src) out.push(src, path.resolve(src, "..", "..", "renderer", "logos"));
    const worlds = ctx.game.get("main", "worlds");
    const store = typeof worlds === "function" ? worlds() : null;
    const key = name.replace(/\.[a-z]+$/i, "");
    const art = store && typeof store.artFile === "function" && /^[A-Za-z0-9_-]{1,80}$/.test(key) ? store.artFile(key) : null;
    if (art) out.push(path.dirname(String(art)));
    return out;
  }
  ctx.actions.register(
    "logo.tone",
    (/** @type {any} */ q) => {
      try {
        const file = path.normalize(fileURLToPath(String((q && q.src) || "").replace(/[?#].*$/, "")));
        const name = path.basename(file);
        const own = folders(name).some((d) => path.join(path.normalize(d), name) === file);
        const n = own && fs.existsSync(file) ? pictures() : null;
        const img = n && n.createFromPath(file);
        return { tone: img && !img.isEmpty() ? toneOf(img.resize({ width: SIZE, height: SIZE }).toBitmap()) : "" };
      } catch (e) {
        return { tone: "" }; // no file, or none that can be read: it stays as it is
      }
    },
    { duringMatch: true }
  );
};
