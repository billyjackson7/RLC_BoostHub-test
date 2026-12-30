// @ts-check
"use strict";

/**
 * Real TikToks in BoosTok: the hub's page only allows what ships with it (its Content-Security-Policy), so a frame of
 * TikTok's official player stayed empty. This lets that one site into a frame, and nothing else: no script, picture or
 * request of anybody else gets into the page.
 *
 * The game's index.html is never changed. While it is loaded, and only then, the read of this one file is answered with a
 * copy that has one more rule ("frame-src https://www.tiktok.com"). Everything else of the page is read as always.
 */
const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SITES = ["https://www.tiktok.com"];
const META = /(<meta\s+http-equiv="Content-Security-Policy"\s+content="[^"]*?)\s*;?\s*"/i;

/** the page with the rule, null when there is nothing to change or it looks different than expected @param {string} html */
function open(html) {
  const m = META.exec(html);
  if (!m || /frame-src/i.test(m[1])) return null;
  return html.replace(META, `$1; frame-src ${SITES.join(" ")}"`);
}

/**
 * The next read of the hub's page gets the copy.
 * @param {{ session: any, dir: string, log: any }} o dir: a folder of ours for the copy
 */
function arm({ session, dir, log }) {
  const p = session && session.protocol;
  if (!p || typeof p.interceptFileProtocol !== "function" || p.isProtocolIntercepted("file")) return false;
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    try {
      p.uninterceptProtocol("file");
    } catch (e) {
      /* gone already */
    }
  };
  p.interceptFileProtocol("file", (/** @type {any} */ req, /** @type {Function} */ done) => {
    let file = "";
    try {
      file = fileURLToPath(String(req.url).split(/[?#]/)[0]);
      if (/[\\/]renderer[\\/]index\.html$/i.test(file)) {
        const html = open(fs.readFileSync(file, "utf8"));
        if (html) {
          fs.mkdirSync(dir, { recursive: true });
          const copy = path.join(dir, "hub-page.html");
          fs.writeFileSync(copy, html);
          file = copy;
        }
        setImmediate(end);
      }
    } catch (e) {
      log.warn("TikTok in a frame:", e);
      setImmediate(end);
    }
    done({ path: file });
  });
  // (the page was not read at all: everything back to normal)
  setTimeout(end, 15000).unref();
  return true;
}

/** a window class of the hub: armed before it loads its page, the first time and every time after @param {any} Window @param {{ dir: string, log: any }} o */
function withFrames(Window, o) {
  return class extends Window {
    loadFile(/** @type {any[]} */ ...a) {
      const wc = this.webContents;
      const go = () => {
        try {
          arm({ session: wc.session, ...o });
        } catch (e) {
          o.log.warn("TikTok in a frame:", e);
        }
      };
      if (!this.__rlcFrames) {
        this.__rlcFrames = true;
        for (const k of ["reload", "reloadIgnoringCache"]) {
          const was = wc[k] && wc[k].bind(wc);
          if (was) wc[k] = (/** @type {any[]} */ ...b) => (go(), was(...b));
        }
        wc.on("will-navigate", go);
      }
      go();
      return super.loadFile(...a);
    }
  };
}

module.exports = { open, arm, withFrames, SITES };
