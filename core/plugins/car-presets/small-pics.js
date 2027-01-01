"use strict";

/**
 * The little pictures of our own decals in the garage's lists. Some decals come with none (their whole 2048 x 2048 picture
 * stood in, 5 MB for a square of 50 points), others with one that is far bigger than it is ever shown: a list of thirty was
 * 60 MB for the window. Every one is made small once, in a worker, one after the other, and kept:
 *
 *   <dir>/<key>.png     SIDE points on its longer side
 */

const fs = require("fs");
const path = require("path");

const SIDE = 160;

/** pixels (four bytes a point) smaller, every new point the middle of the old ones it covers; see-through counts less */
function smaller(/** @type {Uint8Array} */ px, /** @type {number} */ w, /** @type {number} */ h, side = SIDE) {
  const k = Math.max(1, Math.max(w, h) / side), W = Math.max(1, Math.round(w / k)), H = Math.max(1, Math.round(h / k)), out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const [x0, x1, y0, y1] = [Math.floor((x * w) / W), Math.max(Math.floor((x * w) / W) + 1, Math.floor(((x + 1) * w) / W)), Math.floor((y * h) / H), Math.max(Math.floor((y * h) / H) + 1, Math.floor(((y + 1) * h) / H))];
      let [r, g, b, a, n] = [0, 0, 0, 0, 0];
      for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) {
        const i = (v * w + u) * 4, q = px[i + 3];
        (r += px[i] * q), (g += px[i + 1] * q), (b += px[i + 2] * q), (a += q), n++;
      }
      const o = (y * W + x) * 4;
      if (a) (out[o] = r / a + 0.5), (out[o + 1] = g / a + 0.5), (out[o + 2] = b / a + 0.5);
      out[o + 3] = a / n + 0.5;
    }
  return { px: out, w: W, h: H };
}

/** dir: () => the folder; done: told when one more is there (not for each: when the line is empty, or now and then) */
function create({ dir, done = () => {}, log = console, run = inWorker, every = 700 }) {
  const at = (/** @type {string} */ key) => path.join(dir(), key + ".png");
  /** @type {Map<string, string>} */ const urls = new Map();
  /** @type {Map<string, () => Buffer | null | undefined>} */ const line = new Map();
  /** what cannot be made small */ const bad = new Set();
  let busy = false;
  /** the picture as a data URL, or null while it is made. key: changes with the picture; read: () => the big one, a PNG */
  function of(/** @type {string} */ key, /** @type {() => Buffer | null | undefined} */ read) {
    const k = String(key).replace(/[^\w-]/g, "");
    const had = urls.get(k);
    if (had) return had;
    if (!k || bad.has(k)) return null;
    try {
      const url = "data:image/png;base64," + fs.readFileSync(at(k)).toString("base64");
      urls.set(k, url);
      return url;
    } catch (e) {
      /* not made yet */
    }
    line.set(k, read);
    if (!busy) (busy = true), setImmediate(work);
    return null;
  }
  async function work() {
    let told = Date.now();
    while (line.size) {
      const [k, read] = /** @type {any} */ (line.entries().next().value);
      line.delete(k);
      try {
        const big = read();
        if (!big) throw new Error("no picture");
        const small = await run(big);
        fs.mkdirSync(dir(), { recursive: true });
        fs.writeFileSync(at(k) + ".new", Buffer.from(small));
        fs.renameSync(at(k) + ".new", at(k));
      } catch (e) {
        bad.add(k);
        log.info(`no small picture for a decal: ${(e && /** @type {any} */ (e).message) || e}`);
      }
      if (line.size && Date.now() - told > every) (told = Date.now()), done();
    }
    busy = false;
    done();
  }
  return { of };
}

/** a PNG small, as a PNG */
function work(/** @type {Uint8Array} */ big) {
  const png = require("./png"), b = Buffer.from(big), size = png.size(b);
  if (!size || size.w > 2048 || size.h > 2048) throw new Error("no picture of ours");
  const px = png.pixels(b, size.w, size.h);
  for (let i = 0; i < px.length; i += 4) [px[i], px[i + 2]] = [px[i + 2], px[i]]; // (it reads blue first)
  const s = smaller(px, size.w, size.h);
  // each row as what changes from the point before it: half the size
  const n = 4, raw = Buffer.alloc(s.h * (1 + s.w * n));
  for (let y = 0, o = 0; y < s.h; y++) {
    raw[o++] = 1;
    for (let i = 0; i < s.w * n; i++, o++) raw[o] = s.px[y * s.w * n + i] - (i >= n ? s.px[y * s.w * n + i - n] : 0);
  }
  return png.wrap(s.w, s.h, 6, require("zlib").deflateSync(raw, { level: 9 }));
}

/** one worker for the whole line; it ends when nothing came for a while */
/** @type {any} */ let helper = null;
function inWorker(/** @type {Buffer} */ big) {
  return new Promise((resolve, reject) => {
    const { Worker } = require("worker_threads");
    const w = helper || (helper = new Worker(__filename, { workerData: { smallPics: true } }));
    clearTimeout(w.rest);
    w.ref();
    const end = (/** @type {() => void} */ f) => {
      w.off("message", said);
      w.off("error", broke);
      w.unref(); // (resting it holds nobody up)
      w.rest = setTimeout(() => (w.terminate(), helper === w && (helper = null)), 3000);
      if (w.rest.unref) w.rest.unref();
      f();
    };
    const said = (/** @type {any} */ m) => end(() => (m.error ? reject(new Error(m.error)) : resolve(m.png)));
    const broke = (/** @type {any} */ e) => ((helper = null), end(() => reject(e)));
    w.on("message", said);
    w.on("error", broke);
    w.postMessage(big);
  });
}

module.exports = { create, smaller, work, SIDE };

const wt = require("worker_threads");
if (!wt.isMainThread && wt.workerData && wt.workerData.smallPics)
  /** @type {any} */ (wt.parentPort).on("message", (/** @type {any} */ big) => {
    try {
      /** @type {any} */ (wt.parentPort).postMessage({ png: work(big) });
    } catch (e) {
      /** @type {any} */ (wt.parentPort).postMessage({ error: String((e && /** @type {any} */ (e).message) || e) });
    }
  });
