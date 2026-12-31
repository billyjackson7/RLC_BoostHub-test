// @ts-check
"use strict";

/**
 * Creator hub: the emotes and emojis of the stream chat as pictures for Rocket League. Its fonts have no emojis and our
 * BakkesMod plugin reads no SVG, so the hub draws each of them once as a small PNG into the plugin's data folder
 * ("chat"), with this PC's own emoji font. In a line for the overlay the picture stands as ":KEKW:" or ":e_1f525:";
 * a plugin that does not know them (an older one) gets the line in words, as before.
 */

const fs = require("fs");
const path = require("path");
const { fileURLToPath } = require("url");

const SIZE = 64;
const MAX_FILE = 400 * 1024;
const MAX = 260;
const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|[\u{1F3FB}-\u{1F3FF}])*/gu;
const NAME = /^[A-Za-z0-9_-]{2,40}$/;
const MIME = { ".svg": "image/svg+xml", ".webp": "image/webp", ".png": "image/png", ".apng": "image/apng", ".gif": "image/gif", ".avif": "image/avif" };

/** the file name of an emoji: its code points */
const nameOf = (/** @type {string} */ emoji) => "e_" + [...emoji].map((c) => /** @type {number} */ (c.codePointAt(0)).toString(16)).filter((x) => x !== "fe0f").join("_");
/** every emoji in these texts, once */
const emojisIn = (/** @type {string[]} */ texts) => [...new Set(texts.flatMap((t) => String(t).match(EMOJI) || []))].filter((e) => !/^[©®™]/.test(e));

/** a line for the overlay: what has a picture becomes its name between colons, every other emoji goes */
function drawn(/** @type {string} */ text, /** @type {Set<string>} */ have) {
  return String(text || "")
    .replace(EMOJI, (e) => (have.has(nameOf(e)) ? ` :${nameOf(e)}: ` : " "))
    .split(/\s+/)
    .map((w) => (have.has(w) && !w.startsWith("e_") ? `:${w}:` : w))
    .filter(Boolean)
    .join(" ");
}

/**
 * @param {{ folder: () => string | null, emotes: () => { n: string, u: string, a?: string[] }[], emojis: string[], draw: (jobs: any[], size: number) => Promise<(string | null)[]>, log: any }} o
 *   folder: the plugin's data folder, null without BakkesMod; draw: data URLs of PNGs, in the order of the jobs
 */
function makePics(o) {
  /** @type {Set<string>} */ let have = new Set();
  /** @type {Promise<void> | null} */ let busy = null;
  let done = false;
  let triedAt = 0;
  async function make() {
    const root = o.folder();
    if (!root || !fs.existsSync(root)) return;
    const dir = path.join(root, "chat");
    const jobs = [];
    for (const e of o.emotes().slice(0, MAX)) {
      if (!NAME.test(e.n)) continue;
      try {
        const file = fileURLToPath(e.u.split("?")[0]);
        const st = fs.statSync(file);
        const mime = /** @type {any} */ (MIME)[path.extname(file).toLowerCase()];
        if (!mime || st.size > MAX_FILE) continue;
        jobs.push({ name: e.n, stamp: `${st.size}-${Math.round(st.mtimeMs)}`, src: () => `data:${mime};base64,${fs.readFileSync(file).toString("base64")}` });
      } catch (err) {
        /* a picture that is not there: its word stays */
      }
    }
    for (const e of o.emojis) jobs.push({ name: nameOf(e), stamp: "1", emoji: e });
    // drawn before and nothing new since: nothing to do
    const listFile = path.join(dir, "pictures.json");
    /** @type {Record<string, string>} */ let old = {};
    try {
      old = JSON.parse(fs.readFileSync(listFile, "utf8")) || {};
    } catch (err) {
      old = {};
    }
    const there = (/** @type {any} */ j) => old[j.name] === j.stamp && fs.existsSync(path.join(dir, j.name + ".png"));
    const todo = jobs.filter((j) => !there(j));
    if (todo.length) {
      fs.mkdirSync(dir, { recursive: true });
      const out = await o.draw(todo.map((j) => ({ emoji: j.emoji, src: j.src ? j.src() : undefined })), SIZE);
      todo.forEach((j, i) => {
        const m = /^data:image\/png;base64,(.+)$/.exec(String(out[i] || ""));
        if (!m) return void delete old[j.name];
        fs.writeFileSync(path.join(dir, j.name + ".png"), Buffer.from(m[1], "base64"));
        old[j.name] = j.stamp;
      });
      fs.writeFileSync(listFile, JSON.stringify(old));
      o.log.info(`stream chat: ${todo.length} emote(s) and emoji(s) drawn for Rocket League`);
    }
    have = new Set(jobs.filter(there).map((j) => j.name));
    done = have.size > 0;
  }
  return {
    /** draws what is missing, once; again after it failed (BakkesMod was not there yet) */
    ready() {
      if (!done && !busy && Date.now() - triedAt > 30000) (triedAt = Date.now()), (busy = make().catch((e) => o.log.warn("stream chat: the pictures for Rocket League could not be drawn:", e)).then(() => void (busy = null)));
      return done;
    },
    line: (/** @type {string} */ text) => drawn(text, have),
    settled: () => busy || Promise.resolve(),
  };
}

/** runs in a page of its own (see main.js): each job as a PNG of `size`, null for one that does not load */
async function drawInPage(/** @type {any[]} */ jobs, /** @type {number} */ size) {
  const out = [];
  for (const j of jobs) {
    try {
      const c = document.createElement("canvas");
      const g = /** @type {any} */ (c.getContext("2d", { willReadFrequently: true }));
      if (j.emoji) {
        c.width = c.height = size;
        g.font = `${Math.round(size * 0.78)}px "Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji", sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(j.emoji, size / 2, size * 0.54);
      } else {
        const img = new Image();
        img.src = j.src;
        await img.decode();
        const w = img.naturalWidth || size;
        const h = img.naturalHeight || size;
        c.height = size;
        c.width = Math.max(8, Math.min(size * 4, Math.round((w / h) * size)));
        g.drawImage(img, 0, 0, c.width, c.height);
      }
      // nothing on it (a font without this emoji): no picture
      out.push(g.getImageData(0, 0, c.width, c.height).data.some((/** @type {number} */ x, /** @type {number} */ i) => i % 4 === 3 && x > 0) ? c.toDataURL("image/png") : null);
    } catch (e) {
      out.push(null);
    }
  }
  return out;
}

module.exports = { makePics, drawInPage, drawn, nameOf, emojisIn, EMOJI };
