"use strict";

/**
 * Logos on the menu's dark pages (issue 181). A logo of nearly nothing but black is shown in white, as Liquipedia and the
 * clubs themselves do on a dark ground; a dark one with a colour of its own keeps it and gets a clear light edge. All
 * others stay as they are. Read from the picture, so it holds for every pack and for logos people put in themselves.
 */

const SIZE = 48;

/**
 * @param {ArrayLike<number>} d the picture's pixels, four numbers each: red, green, blue (or the other way round) and alpha
 * @returns {"white" | "edge" | ""}
 */
function toneOf(d) {
  let all = 0, dark = 0, colour = 0;
  const px = d.length / 4;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 120) continue;
    all++;
    const hi = Math.max(d[i], d[i + 1], d[i + 2]);
    // (the brightest channel, not the brightness: a pure blue is easy to see and counts as dark in the other)
    if (hi < 90) dark++;
    if (hi - Math.min(d[i], d[i + 1], d[i + 2]) > 45) colour++;
  }
  if (all < px * 0.01 || dark / all < 0.6) return "";
  // a black tile with a small sign on it would become a white tile
  return dark / all >= 0.88 && colour / all < 0.04 && all / px < 0.9 ? "white" : "edge";
}

const FILTER = {
  white: "invert(1) brightness(1.15) drop-shadow(0 2px 5px rgba(0, 0, 0, .5))",
  edge: "drop-shadow(0 0 1px #fff) drop-shadow(0 0 1.5px rgba(255, 255, 255, .85)) drop-shadow(0 0 5px rgba(214, 228, 255, .45))",
};

module.exports = function activate(ctx) {
  if (!ctx.ig) return;
  /** picture -> its tone, or the promise of it @type {Map<string, any>} */
  const known = new Map();

  function read(/** @type {HTMLImageElement} */ img) {
    try {
      const c = document.createElement("canvas");
      c.width = c.height = SIZE;
      const g = /** @type {CanvasRenderingContext2D} */ (c.getContext("2d", { willReadFrequently: true }));
      g.drawImage(img, 0, 0, SIZE, SIZE);
      return toneOf(g.getImageData(0, 0, SIZE, SIZE).data);
    } catch (e) {
      // a page may show a file but not read it: the main process does
      return ctx.invoke("logo.tone", { src: img.src }).then((/** @type {any} */ r) => (r && r.tone) || "", () => "");
    }
  }
  function wear(/** @type {HTMLImageElement} */ img, /** @type {string} */ tone) {
    if (tone) img.style.setProperty("filter", FILTER[tone], "important");
    else if (img.dataset.tone) img.style.removeProperty("filter");
    if (tone || img.dataset.tone) img.dataset.tone = tone;
  }
  function look(/** @type {any} */ e) {
    const img = e.target;
    if (!img || img.tagName !== "IMG" || !img.closest(".ig-crest, .m-crest")) return;
    const src = img.src;
    if (!known.has(src)) {
      if (known.size > 3000) known.clear();
      known.set(src, read(img));
    }
    const tone = known.get(src);
    if (typeof tone === "string") return wear(img, tone);
    tone.then((/** @type {string} */ x) => (known.set(src, x), img.src === src && wear(img, x)));
  }
  // "load" does not bubble, but it is caught on its way down
  document.addEventListener("load", look, true);
  return () => document.removeEventListener("load", look, true);
};
module.exports.toneOf = toneOf;
module.exports.SIZE = SIZE;
