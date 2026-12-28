"use strict";

/**
 * Decals of your own, the part without a page: what a drawing is, how it is painted, what a car's parts are called on
 * the picture, and the text for somebody (or an AI) who paints one elsewhere.
 *
 * A drawing is a list of layers over the car's own paint, in the picture's own measure (2048 x 2048):
 *   { t: "image", src, x, y, w, h, r }                 a picture; src: a data URL
 *   { t: "rect" | "ellipse" | "triangle", x, y, w, h, r, fill, line, lw }
 *   { t: "line", x, y, x2, y2, line, lw }
 *   { t: "text", x, y, w, h, r, text, font, fill, line, lw }   as big as its box
 *   { t: "stroke", pts: [x, y, x, y ...], line, lw, off }       off: rubs out what is under it
 *   { t: "edges", segs: [x, y, x2, y2 ...], line, lw, glow }   the edges of the car's parts (edges()); glow: 0..100
 * and { o } (0..1, how solid) on each. `base`: a colour under everything, or null: the car's own paint.
 * A layer that moves has { anim }: a recipe (decal-fx.js); the drawing's own `anim` moves the base colour. Up to three
 * different ones in a drawing. A picture whose pattern is itself (tile "picture") is not painted at its place: it runs
 * over the whole car, over what lies under it and under what lies over it. A drawing where nothing moves is version 1, as before, and the same byte for byte.
 *
 * In the game window this file hands its functions to the others as ctx.decalKit; Node loads it directly (tests).
 */

const SIDE = 2048;
/** the effects (decal-fx.js), handed over by whoever loads this file: ctx in the game window, use() in Node */
/** @type {any} */ let FX = null;
const MAX_LAYERS = 400;
const MAX_POINTS = 6000; // numbers of one stroke
const MAX_EDGES = 24000; // numbers of the car's edges
const HEX = /^#[0-9a-f]{6}$/i;
const PIC = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const FONTS = [
  ["Impact", "Impact, 'Arial Black', sans-serif"],
  ["Bahnschrift", "Bahnschrift, 'Segoe UI', sans-serif"],
  ["Arial Black", "'Arial Black', Arial, sans-serif"],
  ["Georgia", "Georgia, serif"],
  ["Comic Sans", "'Comic Sans MS', cursive"],
  ["Consolas", "Consolas, monospace"],
];
const fontOf = (name) => (FONTS.find((f) => f[0] === name) || FONTS[0])[1];

const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Math.max(lo, Math.min(hi, Math.round(Number(v) * 10) / 10)) : d);
const colour = (v, d) => (typeof v === "string" && HEX.test(v) ? v.toLowerCase() : d);

/** one layer, checked; null when there is nothing to paint */
function cleanLayer(x) {
  const y = cleanStill(x);
  const anim = FX && y && !y.off && x.anim ? movable(FX.clean(x.anim), y) : null;
  return anim ? { ...y, anim } : y;
}
/** a pattern of the player's own picture needs one: anything else gets a tile of ours */
const movable = (anim, layer) => (anim && anim.tile === "picture" && (!layer || layer.t !== "image") ? FX.clean({ ...anim, tile: null }) : anim);
function cleanStill(x) {
  if (!x || typeof x !== "object") return null;
  const o = num(x.o === undefined ? 100 : Number(x.o) * 100, 0, 100, 100) / 100; // solid unless it says otherwise
  if (x.t === "stroke") {
    const pts = (Array.isArray(x.pts) ? x.pts : []).slice(0, MAX_POINTS).map((v) => num(v, -SIDE, SIDE * 2, 0));
    if (pts.length < 2) return null;
    if (pts.length % 2) pts.pop();
    return { t: "stroke", pts, line: colour(x.line, "#ffffff"), lw: num(x.lw, 1, 600, 20), off: !!x.off, o };
  }
  if (x.t === "line") return { t: "line", x: num(x.x, -SIDE, SIDE * 2, 0), y: num(x.y, -SIDE, SIDE * 2, 0), x2: num(x.x2, -SIDE, SIDE * 2, 0), y2: num(x.y2, -SIDE, SIDE * 2, 0), line: colour(x.line, "#ffffff"), lw: num(x.lw, 1, 600, 20), o };
  if (x.t === "edges") {
    const segs = (Array.isArray(x.segs) ? x.segs : []).slice(0, MAX_EDGES).map((v) => num(v, -SIDE, SIDE * 2, 0));
    segs.length -= segs.length % 4;
    return segs.length ? { t: "edges", segs, line: colour(x.line, "#ffffff"), lw: num(x.lw, 1, 60, 8), glow: num(x.glow, 0, 100, 50), o } : null;
  }
  const box = { x: num(x.x, -SIDE * 2, SIDE * 2, 0), y: num(x.y, -SIDE * 2, SIDE * 2, 0), w: num(x.w, 1, SIDE * 4, 100), h: num(x.h, 1, SIDE * 4, 100), r: num(x.r, -360, 360, 0), o };
  if (x.t === "image") return PIC.test(String(x.src || "")) ? { t: "image", src: x.src, ...box } : null;
  const look = { fill: colour(x.fill, null), line: colour(x.line, null), lw: num(x.lw, 0, 300, 0) };
  if (x.t === "text") {
    const text = String(x.text || "").replace(/[\x00-\x1f]+/g, " ").slice(0, 60);
    return text.trim() ? { t: "text", text, font: FONTS.some((f) => f[0] === x.font) ? x.font : FONTS[0][0], ...box, ...look } : null;
  }
  return ["rect", "ellipse", "triangle"].includes(x.t) ? { t: x.t, ...box, ...look } : null;
}
function clean(doc) {
  const d = doc && typeof doc === "object" ? doc : {};
  const base = colour(d.base, null);
  let layers = (Array.isArray(d.layers) ? d.layers : []).slice(0, MAX_LAYERS).map(cleanLayer).filter(Boolean);
  const anim = FX && base && d.anim ? movable(FX.clean(d.anim), null) : null;
  if (!anim && !layers.some((x) => x.anim)) return { v: 1, base, layers };
  // one picture as a tile in a decal: the lowest one; what is above it with another stays still, as with a fourth recipe
  const own = tileOf({ layers });
  layers = layers.map((x) => (x.anim && x.anim.tile === "picture" && x.src !== own ? still(x) : x));
  const kinds = tracks({ anim, layers });
  layers = layers.map((x) => (x.anim && !kinds.some((k) => FX.same(k, x.anim)) ? still(x) : x));
  return { v: 2, base, ...(anim ? { anim } : {}), layers };
}
const still = (x) => {
  const { anim, ...rest } = x;
  return rest;
};
/** the picture that is this drawing's tile (its data URL), or null */
const tileOf = (doc) => (doc.layers.find((x) => x.anim && x.anim.tile === "picture") || { src: null }).src;
/** the different recipes in a drawing, the lowest first; layers with the same one move as one */
function tracks(doc) {
  const out = [];
  for (const a of [doc.base === null ? null : doc.anim, ...doc.layers.map((x) => x.anim)]) if (a && out.length < FX.MAX_TRACKS && !out.some((b) => FX.same(a, b))) out.push(a);
  return out;
}
/** a drawing out of an uploaded picture: the picture, as big as the whole car, however it was shaped */
const fromPicture = (src) => clean({ base: null, layers: [{ t: "image", src, x: 0, y: 0, w: SIDE, h: SIDE }] });

// ------------------------------------------------------------------ painting

/** @param {CanvasRenderingContext2D} g @param {any} x @param {(src: string) => any} picture a loaded picture, or null */
function paintLayer(g, x, picture) {
  if (x.anim && x.anim.tile === "picture") return;
  g.save();
  g.globalAlpha = x.o;
  g.lineCap = g.lineJoin = "round";
  if (x.t === "stroke") {
    if (x.off) g.globalCompositeOperation = "destination-out";
    g.strokeStyle = g.fillStyle = x.line;
    g.lineWidth = x.lw;
    g.beginPath();
    const p = x.pts;
    if (p.length < 6 && Math.hypot(p[0] - (p[2] ?? p[0]), p[1] - (p[3] ?? p[1])) < 1) {
      g.arc(p[0], p[1], x.lw / 2, 0, Math.PI * 2);
      g.fill();
    } else {
      // through the middle of every two points: a hand's line is round, not a row of corners
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2);
      g.lineTo(p[p.length - 2], p[p.length - 1]);
      g.stroke();
    }
  } else if (x.t === "edges") {
    const s = x.segs;
    g.beginPath();
    for (let i = 0; i < s.length; i += 4) {
      if (!i || s[i] !== s[i - 2] || s[i + 1] !== s[i - 1]) g.moveTo(s[i], s[i + 1]);
      g.lineTo(s[i + 2], s[i + 3]);
    }
    g.strokeStyle = x.line;
    // the glow first: wide and faint, then narrower
    for (const [wide, part] of [[5.2, 0.09], [3.2, 0.15], [1.9, 0.3]]) {
      if (!x.glow) break;
      g.globalAlpha = (x.o * part * x.glow) / 60;
      g.lineWidth = x.lw * wide;
      g.stroke();
    }
    g.globalAlpha = x.o;
    g.lineWidth = x.lw;
    g.stroke();
  } else if (x.t === "line") {
    g.strokeStyle = x.line;
    g.lineWidth = x.lw;
    g.beginPath();
    g.moveTo(x.x, x.y);
    g.lineTo(x.x2, x.y2);
    g.stroke();
  } else {
    g.translate(x.x + x.w / 2, x.y + x.h / 2);
    g.rotate((x.r * Math.PI) / 180);
    const w = x.w;
    const h = x.h;
    if (x.t === "image") {
      const p = picture(x.src);
      if (p) g.drawImage(p, -w / 2, -h / 2, w, h);
    } else if (x.t === "text") {
      g.font = `400 200px ${fontOf(x.font)}`;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      const m = g.measureText(x.text);
      const left = m.actualBoundingBoxLeft;
      const tw = Math.max(1, left + m.actualBoundingBoxRight);
      const up = m.actualBoundingBoxAscent;
      const th = Math.max(1, up + m.actualBoundingBoxDescent);
      g.scale(w / tw, h / th);
      if (x.line && x.lw) {
        g.strokeStyle = x.line;
        g.lineWidth = (x.lw * 2) / Math.max(0.01, (w / tw + h / th) / 2);
        g.strokeText(x.text, left - tw / 2, up - th / 2);
      }
      if (x.fill) {
        g.fillStyle = x.fill;
        g.fillText(x.text, left - tw / 2, up - th / 2);
      }
    } else {
      g.beginPath();
      if (x.t === "rect") g.rect(-w / 2, -h / 2, w, h);
      else if (x.t === "ellipse") g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2);
      else {
        g.moveTo(0, -h / 2);
        g.lineTo(w / 2, h / 2);
        g.lineTo(-w / 2, h / 2);
        g.closePath();
      }
      if (x.fill) {
        g.fillStyle = x.fill;
        g.fill();
      }
      if (x.line && x.lw) {
        g.strokeStyle = x.line;
        g.lineWidth = x.lw;
        g.stroke();
      }
    }
  }
  g.restore();
}
/** the whole drawing on a canvas of the picture's size (see-through where the car's own paint shows) */
function paint(g, doc, picture) {
  g.clearRect(0, 0, SIDE, SIDE);
  if (doc.base) {
    g.fillStyle = doc.base;
    g.fillRect(0, 0, SIDE, SIDE);
  }
  for (const x of doc.layers) paintLayer(g, x, picture);
}

/**
 * Where each recipe of a drawing shows, as one picture: red, green and blue are the first, second and third one
 * (tracks()), 255 where it is all there. What lies over a moving layer covers it, also in here.
 * makeCanvas(w, h) -> a canvas. Returns one of FX.MASK_SIDE a side, or null when nothing moves.
 */
function paintMasks(doc, picture, makeCanvas) {
  const kinds = tracks(doc);
  if (!kinds.length) return null;
  const n = FX.MASK_SIDE;
  const into = makeCanvas(n, n).getContext("2d");
  const all = into.createImageData(n, n);
  for (let i = 3; i < all.data.length; i += 4) all.data[i] = 255;
  const g = makeCanvas(n, n).getContext("2d", { willReadFrequently: true });
  kinds.forEach((kind, k) => {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, n, n);
    g.setTransform(n / SIDE, 0, 0, n / SIDE, 0, 0);
    if (doc.base && doc.anim && FX.same(doc.anim, kind)) g.fillRect(0, 0, SIDE, SIDE);
    for (const x of doc.layers) {
      // (paintLayer keeps what it finds here: a layer that is not of this kind takes its place away)
      const its = !!x.anim && FX.same(x.anim, kind);
      g.globalCompositeOperation = its ? "source-over" : "destination-out";
      if (its && kind.tile === "picture") g.fillRect(0, 0, SIDE, SIDE);
      else paintLayer(g, x, picture);
    }
    g.globalCompositeOperation = "source-over";
    const px = g.getImageData(0, 0, n, n).data;
    for (let i = 0; i < px.length; i += 4) all.data[i + k] = px[i + 3];
  });
  into.putImageData(all, 0, 0);
  return into.canvas;
}

/** the drawing's tile as a square picture, whole and in the middle of it; null for none, or while it is not loaded */
function paintTile(doc, picture, makeCanvas) {
  const src = tileOf(doc);
  const p = src ? picture(src) : null;
  if (!p) return null;
  const n = FX.TILE_SIDE;
  const c = makeCanvas(n, n);
  const [w, h] = [p.naturalWidth || p.width, p.naturalHeight || p.height];
  // a square one is made to be laid side by side; anything else gets a little room around it
  const k = (n / Math.max(w, h)) * (w === h ? 1 : 0.86);
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(p, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k);
  return c;
}

/**
 * The drawing kept on one canvas while a hand works on it. Painting all of it again for every bit of a stroke is what
 * made the brush stutter: 2048 x 2048 points, once a layer. Here only the piece that changed is painted: while something
 * is drawn, or one layer is pulled about, the rest lies ready on canvases of its own.
 *
 *   const p = painter(makeCanvas);      makeCanvas() -> a canvas of SIDE x SIDE
 *   p.paint(doc, draft, picture)        draft: the layer being drawn (it may grow in place), or null.
 *                                       Returns the piece that changed, { x, y, w, h }, or null for none
 *   p.reset()                           what a layer looks like changed by itself (a picture is loaded now)
 *
 * The result is the same as paint() makes.
 */
function painter(makeCanvas) {
  const full = makeCanvas(), g = full.getContext("2d");
  /** what lies under the layer that changes, and over it (null: an eraser is over it, those are painted again) */
  let under = null, over = null, top = null;
  /** @type {{ base: any, layers: any[] } | null} */ let on = null; // what is on the canvas, without the draft
  /** @type {any} */ let draft = null;
  /** @type {{ box: any, points: number } | null} */ let drawn = null; // the draft as it is on the canvas
  let around = -1; // the layer "under" and "over" were made for
  const all = () => ({ x: 0, y: 0, w: SIDE, h: SIDE });

  const empty = (to) => {
    const c = to.getContext("2d");
    c.clearRect(0, 0, SIDE, SIDE);
    return c;
  };
  /** one piece anew: what is under, the layer, what is over */
  function piece(r, layer, above, picture) {
    if (!r) return null;
    g.save();
    g.beginPath();
    g.rect(r.x, r.y, r.w, r.h);
    g.clip();
    g.clearRect(r.x, r.y, r.w, r.h);
    g.drawImage(under, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    if (layer) paintLayer(g, layer, picture);
    if (over) g.drawImage(over, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    else for (const x of above) paintLayer(g, x, picture);
    g.restore();
    return r;
  }
  function whole(doc, picture) {
    paint(g, doc, picture);
    on = { base: doc.base, layers: doc.layers };
    draft = drawn = null;
    around = -1;
    return all();
  }
  /** the one layer that is another one now; -1: none, -2: more than that */
  function changed(layers) {
    let at = -1;
    for (let i = 0; i < layers.length; i++) {
      if (layers[i] === on.layers[i]) continue;
      if (at >= 0) return -2;
      at = i;
    }
    return at;
  }

  function run(doc, now, picture) {
    if (!on || on.base !== doc.base) {
      const r = whole(doc, picture);
      if (!now) return r;
      return union(r, run(doc, now, picture));
    }
    // what was being drawn is a layer now: it is on the canvas already
    if (draft && !now && doc.layers.length === on.layers.length + 1 && on.layers.every((x, i) => x === doc.layers[i])) {
      on = { base: doc.base, layers: doc.layers };
      draft = drawn = null;
      return null;
    }
    const same = doc.layers === on.layers || (doc.layers.length === on.layers.length && changed(doc.layers) === -1);
    if (now) {
      if (!same || (draft && draft !== now)) {
        const r = whole(doc, picture);
        return union(r, run(doc, now, picture));
      }
      if (!draft) {
        under = under || makeCanvas();
        empty(under).drawImage(full, 0, 0);
        over = null;
        around = -1;
        draft = now;
        drawn = null;
      }
      const r = piece(grown(now, drawn), now, [], picture);
      drawn = { box: reach(now), points: now.t === "stroke" ? now.pts.length : 0 };
      return r;
    }
    if (draft) {
      // given up: what was under it comes back
      if (!same) return whole(doc, picture);
      const r = piece(drawn && drawn.box, null, [], picture);
      draft = drawn = null;
      return r;
    }
    if (same) return (on.layers = doc.layers), null;
    const at = doc.layers.length === on.layers.length ? changed(doc.layers) : -2;
    if (at < 0) return whole(doc, picture);
    const above = doc.layers.slice(at + 1);
    if (around !== at) {
      under = under || makeCanvas();
      paint(under.getContext("2d"), { base: doc.base, layers: doc.layers.slice(0, at) }, picture);
      if (above.some((x) => x.off)) over = null;
      else {
        over = top = top || makeCanvas();
        const c = empty(over);
        for (const x of above) paintLayer(c, x, picture);
      }
      around = at;
    }
    const r = piece(union(reach(on.layers[at]), reach(doc.layers[at])), doc.layers[at], above, picture);
    on = { base: doc.base, layers: doc.layers };
    return r;
  }

  return { canvas: full, paint: run, reset: () => (on = null) };
}
/** two pieces as one */
function union(a, b) {
  if (!a || !b) return a || b;
  const [x, y] = [Math.min(a.x, b.x), Math.min(a.y, b.y)];
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
}
/** a piece on whole points, inside the picture; null when nothing of it is */
function whole4(x0, y0, x1, y1) {
  const [a, b] = [Math.max(0, Math.floor(x0)), Math.max(0, Math.floor(y0))];
  const [w, h] = [Math.min(SIDE, Math.ceil(x1)) - a, Math.min(SIDE, Math.ceil(y1)) - b];
  return w > 0 && h > 0 ? { x: a, y: b, w, h } : null;
}
/** everything a layer can touch: turned, with its line, and a little more for soft edges */
function reach(x) {
  const b = boxOf(x);
  const a = ((b.r || 0) * Math.PI) / 180;
  const [c, s] = [Math.abs(Math.cos(a)), Math.abs(Math.sin(a))];
  const pad = (x.t === "stroke" || x.t === "line" ? x.lw / 2 : x.lw || 0) * (x.t === "text" ? 2 : 1) + 4;
  const [w, h] = [(b.w * c + b.h * s) / 2 + pad, (b.w * s + b.h * c) / 2 + pad];
  const [mx, my] = [b.x + b.w / 2, b.y + b.h / 2];
  return whole4(mx - w, my - h, mx + w, my + h);
}
/** the piece a layer in the making needs anew; of a stroke that grew only its end */
function grown(x, drawn) {
  if (!drawn) return reach(x);
  if (x.t !== "stroke" || x.pts.length < drawn.points || drawn.points < 8) return union(drawn.box, reach(x));
  if (x.pts.length === drawn.points) return null;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  // the line ran straight to its last point; from the one before that on it is a curve now
  for (let i = drawn.points - 6; i < x.pts.length; i += 2) {
    x0 = Math.min(x0, x.pts[i]);
    x1 = Math.max(x1, x.pts[i]);
    y0 = Math.min(y0, x.pts[i + 1]);
    y1 = Math.max(y1, x.pts[i + 1]);
  }
  const p = x.lw / 2 + 4;
  return whole4(x0 - p, y0 - p, x1 + p, y1 + p);
}

// ------------------------------------------------------------------ where a layer is

/** its box before it is turned */
function boxOf(x) {
  if (x.t === "edges") return { x: 0, y: 0, w: SIDE, h: SIDE, r: 0 };
  if (x.t === "stroke") {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i < x.pts.length; i += 2) {
      x0 = Math.min(x0, x.pts[i]);
      x1 = Math.max(x1, x.pts[i]);
      y0 = Math.min(y0, x.pts[i + 1]);
      y1 = Math.max(y1, x.pts[i + 1]);
    }
    const p = x.lw / 2;
    return { x: x0 - p, y: y0 - p, w: x1 - x0 + x.lw, h: y1 - y0 + x.lw, r: 0 };
  }
  if (x.t === "line") return { x: Math.min(x.x, x.x2) - x.lw / 2, y: Math.min(x.y, x.y2) - x.lw / 2, w: Math.abs(x.x2 - x.x) + x.lw, h: Math.abs(x.y2 - x.y) + x.lw, r: 0 };
  return { x: x.x, y: x.y, w: x.w, h: x.h, r: x.r || 0 };
}
const nearLine = (px, py, ax, ay, bx, by) => {
  const l = (bx - ax) ** 2 + (by - ay) ** 2;
  const k = l ? Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (py - ay) * (by - ay)) / l)) : 0;
  return Math.hypot(px - ax - k * (bx - ax), py - ay - k * (by - ay));
};
/** is this place on the layer? `room`: how far beside it still counts */
function hits(x, px, py, room = 0) {
  if (x.t === "edges") return false; // they are everywhere: chosen in the list
  if (x.t === "line") return nearLine(px, py, x.x, x.y, x.x2, x.y2) <= x.lw / 2 + room;
  if (x.t === "stroke") {
    const p = x.pts;
    if (p.length === 2) return Math.hypot(px - p[0], py - p[1]) <= x.lw / 2 + room;
    for (let i = 0; i + 3 < p.length; i += 2) if (nearLine(px, py, p[i], p[i + 1], p[i + 2], p[i + 3]) <= x.lw / 2 + room) return true;
    return false;
  }
  const a = (-(x.r || 0) * Math.PI) / 180;
  const dx = px - x.x - x.w / 2;
  const dy = py - x.y - x.h / 2;
  const u = dx * Math.cos(a) - dy * Math.sin(a);
  const v = dx * Math.sin(a) + dy * Math.cos(a);
  return Math.abs(u) <= x.w / 2 + room && Math.abs(v) <= x.h / 2 + room;
}
/** the layer on top at a place: its number, or -1. Rubbed out places are nobody's */
function at(doc, px, py, room) {
  for (let i = doc.layers.length - 1; i >= 0; i--) if (!doc.layers[i].off && hits(doc.layers[i], px, py, room)) return i;
  return -1;
}
/** a layer moved */
function moved(x, dx, dy) {
  if (x.t === "edges") return x; // they belong where the car has them
  if (x.t === "stroke") return { ...x, pts: x.pts.map((v, i) => Math.round((v + (i % 2 ? dy : dx)) * 10) / 10) };
  if (x.t === "line") return { ...x, x: x.x + dx, y: x.y + dy, x2: x.x2 + dx, y2: x.y2 + dy };
  return { ...x, x: x.x + dx, y: x.y + dy };
}
/** a layer in another box (its corner pulled) */
function fitted(x, b) {
  if (x.t === "edges") return x;
  const old = boxOf(x);
  const w = Math.max(4, b.w);
  const h = Math.max(4, b.h);
  if (x.t !== "stroke" && x.t !== "line") return { ...x, x: b.x, y: b.y, w, h };
  const p = x.lw / 2;
  const sx = (v) => b.x + p + ((v - old.x - p) / Math.max(1, old.w - x.lw)) * Math.max(1, w - x.lw);
  const sy = (v) => b.y + p + ((v - old.y - p) / Math.max(1, old.h - x.lw)) * Math.max(1, h - x.lw);
  if (x.t === "line") return { ...x, x: sx(x.x), y: sy(x.y), x2: sx(x.x2), y2: sy(x.y2) };
  return { ...x, pts: x.pts.map((v, i) => Math.round((i % 2 ? sy(v) : sx(v)) * 10) / 10) };
}

// ------------------------------------------------------------------ the car's parts on the picture

/**
 * The pieces a car's skin is cut into on the picture, and what is where on them, found from the car's shape. A piece is
 * what hangs together; most cars have hood, roof and doors in one, so every triangle has its own name: by where it
 * looks to and where on the car it sits.
 * mesh.skin: { position, normal, uv, index }, x forwards, y up, z to the right.
 * Returns the big ones first: { tris: [{ k, name }], area, parts: [{ name, area, cx, cy, front: [dx, dy], box }] }
 *   k: the triangle's place in the index; front: which way on the picture the car's nose is
 *   the name "sides": left and right of the car share this place
 */
function pieces(skin) {
  const { position: P, normal: N, uv, index } = skin;
  const n = uv.length / 2;
  // points at one place on the picture belong together, also where the shape has an edge there
  const root = new Int32Array(n);
  const places = new Map();
  const place = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const key = Math.round(uv[i * 2] * 4096) * 8192 + Math.round(uv[i * 2 + 1] * 4096);
    const had = places.get(key);
    place[i] = had === undefined ? i : had;
    if (had === undefined) places.set(key, i);
    root[i] = i;
  }
  const find = (i) => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  for (let k = 0; k < index.length; k += 3) {
    const a = find(place[index[k]]);
    root[find(place[index[k + 1]])] = a;
    root[find(place[index[k + 2]])] = a;
  }
  let front = -Infinity, back = Infinity, top = -Infinity, low = Infinity;
  for (let i = 0; i < P.length; i += 3) {
    front = Math.max(front, P[i]);
    back = Math.min(back, P[i]);
    top = Math.max(top, P[i + 1]);
    low = Math.min(low, P[i + 1]);
  }
  const long = Math.max(1, front - back);
  const by = new Map();
  for (let k = 0; k < index.length; k += 3) {
    const a = index[k], b = index[k + 1], c = index[k + 2];
    const ux = uv[b * 2] - uv[a * 2], uy = uv[b * 2 + 1] - uv[a * 2 + 1], vx = uv[c * 2] - uv[a * 2], vy = uv[c * 2 + 1] - uv[a * 2 + 1];
    const det = ux * vy - uy * vx;
    const area = Math.abs(det) / 2;
    if (!(area > 0)) continue;
    const id = find(place[a]);
    let p = by.get(id);
    if (!p) by.set(id, (p = { tris: [], area: 0, one: 0, other: 0 }));
    const mid = (v, s, o) => (v[a * s + o] + v[b * s + o] + v[c * s + o]) / 3;
    const [x, y, z, nx, ny, nz] = [mid(P, 3, 0), mid(P, 3, 1), mid(P, 3, 2), mid(N, 3, 0), mid(N, 3, 1), mid(N, 3, 2)];
    const along = (x - back) / long; // 0 the tail, 1 the nose
    const high = (y - low) / Math.max(1, top - low);
    const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
    const name = az > ay && az >= ax ? (z > 0 ? "right" : "left") : ay >= ax * 0.6 ? (ny < 0 ? "under" : along > 0.66 ? "hood" : along < 0.26 ? "tail" : high > 0.55 ? "roof" : along > 0.5 ? "hood" : "tail") : nx > 0 ? "front" : "back";
    const xb = P[b * 3] - P[a * 3], xc = P[c * 3] - P[a * 3];
    p.tris.push({ k, name, area, cx: mid(uv, 2, 0), cy: mid(uv, 2, 1), turn: det > 0, fx: Math.sign(det) * (xb * vy - xc * uy), fy: Math.sign(det) * (xc * ux - xb * vx) });
    p.area += area;
    if (det > 0) p.one += area;
    else p.other += area;
  }
  return [...by.values()]
    .map((p) => {
      // laid over each other the wrong way round: one half of the car is the mirrored other one
      const both = Math.min(p.one, p.other) > p.area * 0.25;
      const parts = new Map();
      for (const t of p.tris) {
        if (both && (t.name === "left" || t.name === "right")) t.name = "sides";
        let q = parts.get(t.name);
        if (!q) parts.set(t.name, (q = { name: t.name, area: 0, cx: 0, cy: 0, fx: 0, fy: 0, box: [1, 1, 0, 0] }));
        q.area += t.area;
        q.cx += t.cx * t.area;
        q.cy += t.cy * t.area;
        q.fx += t.fx;
        q.fy += t.fy;
        for (const i of [index[t.k], index[t.k + 1], index[t.k + 2]]) q.box = [Math.min(q.box[0], uv[i * 2]), Math.min(q.box[1], uv[i * 2 + 1]), Math.max(q.box[2], uv[i * 2]), Math.max(q.box[3], uv[i * 2 + 1])];
      }
      return {
        tris: p.tris,
        area: p.area,
        parts: [...parts.values()].map((q) => {
          let [cx, cy] = [q.cx / q.area, q.cy / q.area];
          // the middle of a part with a hole (around a window) may be beside it: the nearest place on it then
          let near = null, far = Infinity;
          for (const t of p.tris) {
            if (t.name !== q.name) continue;
            const d = Math.hypot(t.cx - cx, t.cy - cy) - Math.sqrt(t.area) * 1.5;
            if (d < far) (far = d), (near = t);
          }
          if (near && far > 0.012) [cx, cy] = [near.cx, near.cy];
          const f = Math.hypot(q.fx, q.fy);
          return { name: q.name, area: q.area, cx, cy, front: f > 1e-6 ? [q.fx / f, q.fy / f] : null, box: q.box };
        }).sort((a, b) => b.area - a.area),
      };
    })
    .sort((a, b) => b.area - a.area);
}
/**
 * How a place on the car becomes one of the effects' (decal-fx.js): tail 0 .. nose 1, height and distance from the middle
 * in the same measure. { x, y: where they begin, long } from the points of the car's skin.
 */
function carFrame(position) {
  let [x0, x1, y0] = [Infinity, -Infinity, Infinity];
  for (let i = 0; i < position.length; i += 3) {
    x0 = Math.min(x0, position[i]);
    x1 = Math.max(x1, position[i]);
    y0 = Math.min(y0, position[i + 1]);
  }
  return { x: x0, y: y0, long: Math.max(1, x1 - x0) };
}
/** names of the parts, [de, en] */
const PART = {
  hood: ["HAUBE", "HOOD"],
  roof: ["DACH", "ROOF"],
  tail: ["HECK OBEN", "REAR DECK"],
  left: ["LINKE SEITE", "LEFT SIDE"],
  right: ["RECHTE SEITE", "RIGHT SIDE"],
  sides: ["BEIDE SEITEN", "BOTH SIDES"],
  front: ["FRONT", "FRONT"],
  back: ["HINTEN", "BACK"],
  under: ["UNTEN", "UNDERSIDE"],
};
const TINT = { hood: "#e8b04a", roof: "#e0d35a", tail: "#c98a4b", left: "#5aa2e8", right: "#62c98f", sides: "#55bdb8", front: "#e07a6a", back: "#b07fd6", under: "#7d8794" };

/** the outer lines of a piece: the edges only one of its triangles has (left and right often share a place: that counts once) */
function outline(skin, piece) {
  const { uv, index } = skin;
  const edges = new Map();
  const key = (i) => Math.round(uv[i * 2] * 4096) + "," + Math.round(uv[i * 2 + 1] * 4096);
  const seen = new Set();
  for (const { k } of piece.tris) {
    const place = [key(index[k]), key(index[k + 1]), key(index[k + 2])].sort().join("|");
    if (seen.has(place)) continue;
    seen.add(place);
    for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) {
      const i = index[k + a], j = index[k + b];
      const ka = key(i), kb = key(j);
      if (ka === kb) continue;
      const e = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      edges.set(e, edges.has(e) ? null : [i, j]);
    }
  }
  return [...edges.values()].filter(Boolean);
}

/**
 * The edges of the car's parts as lines on the picture, for a layer { t: "edges" }: where a piece ends, and where the car
 * has a fold (its faces turn by more than `fold` degrees). Lines that hang together follow each other; the smallest
 * parts (screws, grilles) are left out. Left and right sharing a place count once.
 */
function edges(skin, fold = 38) {
  const { position: P, uv, index } = skin;
  const limit = Math.cos((fold * Math.PI) / 180);
  const at = (i) => [Math.round(uv[i * 2] * SIDE), Math.round(uv[i * 2 + 1] * SIDE)];
  /** @type {Map<string, { p: number[], n: number[][] }>} */ const all = new Map();
  const seen = new Set();
  for (let k = 0; k + 2 < index.length; k += 3) {
    const [a, b, c] = [index[k], index[k + 1], index[k + 2]];
    const [pa, pb, pc] = [at(a), at(b), at(c)];
    const place = [pa.join(), pb.join(), pc.join()].sort().join("|");
    if (seen.has(place)) continue;
    seen.add(place);
    const u = [0, 1, 2].map((i) => P[b * 3 + i] - P[a * 3 + i]), v = [0, 1, 2].map((i) => P[c * 3 + i] - P[a * 3 + i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    if (!l) continue;
    for (const [q, r] of [[pa, pb], [pb, pc], [pc, pa]]) {
      const [s, e] = q[0] < r[0] || (q[0] === r[0] && q[1] < r[1]) ? [q, r] : [r, q];
      if (s[0] === e[0] && s[1] === e[1]) continue;
      const key = s.join() + "|" + e.join();
      const had = all.get(key);
      if (had) had.n.push(n.map((w) => w / l));
      else all.set(key, { p: [...s, ...e], n: [n.map((w) => w / l)] });
    }
  }
  // every line by its ends, to put those that hang together one after the other
  const lines = [...all.values()].filter((x) => x.n.length === 1 || x.n[0][0] * x.n[1][0] + x.n[0][1] * x.n[1][1] + x.n[0][2] * x.n[1][2] < limit).map((x) => x.p);
  /** @type {Map<string, number[]>} */ const ends = new Map();
  lines.forEach((p, i) => [p.slice(0, 2).join(), p.slice(2).join()].forEach((k) => (ends.has(k) ? ends.get(k).push(i) : ends.set(k, [i]))));
  const done = new Set(), groups = [];
  for (let i = 0; i < lines.length; i++) {
    if (done.has(i)) continue;
    // all that hangs on this one: small things are no edge of the car
    const group = [], open = [i];
    done.add(i);
    let long = 0;
    while (open.length) {
      const j = open.pop(), p = lines[j];
      group.push(j);
      long += Math.hypot(p[2] - p[0], p[3] - p[1]);
      for (const k of [p.slice(0, 2).join(), p.slice(2).join()]) for (const m of ends.get(k)) if (!done.has(m)) done.add(m), open.push(m);
    }
    if (long >= 260) groups.push({ long, group });
  }
  // a car with very many: the longest ones
  const out = [];
  for (const { group } of groups.sort((a, b) => b.long - a.long)) {
    const left = new Set(group);
    while (left.size) {
      const first = left.values().next().value;
      left.delete(first);
      const p = lines[first];
      out.push(...p);
      let end = p.slice(2);
      for (;;) {
        const next = ends.get(end.join()).find((m) => left.has(m));
        if (next === undefined) break;
        left.delete(next);
        const q = lines[next];
        const [s, e] = q[0] === end[0] && q[1] === end[1] ? [q.slice(0, 2), q.slice(2)] : [q.slice(2), q.slice(0, 2)];
        out.push(...s, ...e);
        end = e;
      }
    }
  }
  return out.slice(0, MAX_EDGES);
}

/**
 * The template: every part of the car in its place on the picture, with its name and an arrow to the car's nose.
 * how: "full" for somebody who paints elsewhere (parts filled, names), "lines" over the drawing in the editor
 */
function drawTemplate(g, skin, how, lang) {
  const { uv, index } = skin;
  const at = (i) => [uv[i * 2] * SIDE, uv[i * 2 + 1] * SIDE];
  const list = pieces(skin);
  g.save();
  g.lineJoin = g.lineCap = "round";
  if (how === "full") {
    g.fillStyle = "#20242b";
    g.fillRect(0, 0, SIDE, SIDE);
    const fills = {};
    for (const p of list)
      for (const { k, name, turn } of p.tris) {
        const way = fills[name] || (fills[name] = new Path2D());
        const [a, b, c] = [at(index[k]), at(index[k + (turn ? 1 : 2)]), at(index[k + (turn ? 2 : 1)])]; // all the same way round, or two of them leave a hole
        way.moveTo(a[0], a[1]);
        way.lineTo(b[0], b[1]);
        way.lineTo(c[0], c[1]);
        way.closePath();
      }
    for (const [name, way] of Object.entries(fills)) {
      g.fillStyle = g.strokeStyle = TINT[name];
      g.lineWidth = 1.5;
      g.fill(way);
      g.stroke(way);
    }
  }
  const lines = new Path2D();
  for (const p of list) {
    if (p.area < 0.00004) continue;
    for (const [i, j] of outline(skin, p)) {
      const [a, b] = [at(i), at(j)];
      lines.moveTo(a[0], a[1]);
      lines.lineTo(b[0], b[1]);
    }
  }
  if (how !== "full") {
    g.strokeStyle = "rgba(0,0,0,.55)";
    g.lineWidth = 7;
    g.stroke(lines);
  }
  g.strokeStyle = how === "full" ? "#11141a" : "rgba(255,255,255,.85)";
  g.lineWidth = how === "full" ? 4 : 3;
  g.stroke(lines);
  // the names of what is big enough to read one in
  const named = list.flatMap((p) => p.parts).filter((q) => q.area > 0.005).sort((a, b) => b.area - a.area);
  const taken = [];
  for (const p of named.slice(0, 30)) {
    const [w, h] = [(p.box[2] - p.box[0]) * SIDE, (p.box[3] - p.box[1]) * SIDE];
    const text = PART[p.name][lang === "de" ? 0 : 1];
    const size = Math.max(22, Math.min(64, (Math.max(w, h) / text.length) * 1.1, Math.min(w, h) * 0.42));
    const [x, y] = [p.cx * SIDE, p.cy * SIDE];
    // two names on one place are none: the bigger part keeps it
    const [tw, th] = h > w * 1.6 ? [size, text.length * size * 0.6] : [text.length * size * 0.6, size];
    if (taken.some((b) => Math.abs(b[0] - x) < (b[2] + tw) / 2 && Math.abs(b[1] - y) < (b[3] + th) / 2)) continue;
    taken.push([x, y, tw, th]);
    g.save();
    g.translate(x, y);
    if (h > w * 1.6) g.rotate(-Math.PI / 2);
    g.font = `700 ${size}px Bahnschrift, Arial, sans-serif`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = size / 5;
    g.strokeStyle = how === "full" ? "rgba(255,255,255,.75)" : "rgba(0,0,0,.7)";
    g.fillStyle = how === "full" ? "#11141a" : "#ffffff";
    g.strokeText(text, 0, 0);
    g.fillText(text, 0, 0);
    g.restore();
    if (!p.front) continue;
    // the arrow: towards the car's nose
    const [dx, dy] = p.front;
    const len = Math.min(120, Math.max(50, Math.min(w, h) * 0.35));
    const off = size * 0.95;
    const upright = h > w * 1.6;
    const [ox, oy] = upright ? [off, 0] : [0, off];
    const [sx, sy] = [x + ox - (dx * len) / 2, y + oy - (dy * len) / 2];
    const [ex, ey] = [sx + dx * len, sy + dy * len];
    const head = new Path2D();
    head.moveTo(sx, sy);
    head.lineTo(ex, ey);
    for (const s of [-1, 1]) {
      const a = Math.atan2(dy, dx) + Math.PI + s * 0.55;
      head.moveTo(ex, ey);
      head.lineTo(ex + Math.cos(a) * len * 0.38, ey + Math.sin(a) * len * 0.38);
    }
    g.strokeStyle = how === "full" ? "rgba(255,255,255,.75)" : "rgba(0,0,0,.6)";
    g.lineWidth = 14;
    g.stroke(head);
    g.strokeStyle = how === "full" ? "#11141a" : "#ffffff";
    g.lineWidth = 7;
    g.stroke(head);
  }
  g.restore();
  return list;
}

/** the text to paint from: for an AI that makes pictures, or a friend who is good at it */
function brief(car, lang, wish) {
  const w = String(wish || "").trim();
  if (lang === "de")
    return [
      `Gestalte einen Aufkleber (Lackierung) für das Auto "${car}" in Rocket League.`,
      "",
      "Im Anhang ist die Vorlage: das Auto flach ausgebreitet, 2048 x 2048 Pixel. Jede farbige Fläche ist ein Teil des Autos und trägt seinen Namen. Der Pfeil zeigt zur Nase des Autos.",
      "",
      "Regeln:",
      "- Ergebnis: genau EIN quadratisches Bild, 2048 x 2048 Pixel, PNG.",
      "- Jede Fläche bleibt genau an ihrem Platz, in ihrer Grösse und Richtung. Nichts verschieben, drehen oder spiegeln.",
      "- Male über die Flächen und ein Stück über ihre Ränder hinaus, dann sieht man keine Nähte.",
      "- Die Namen, Pfeile, Linien und Farben der Vorlage dürfen im Ergebnis nicht mehr zu sehen sein.",
      "- Kein Auto, keine 3D-Ansicht, kein Schatten, kein Licht: nur das flache Muster.",
      "- Durchsichtige Stellen zeigen die eigene Farbe des Autos. Ohne durchsichtige Stellen ist das ganze Auto bemalt.",
      "- \"BEIDE SEITEN\" heisst: links und rechts benutzen dieselbe Fläche. Schrift steht dort auf einer Seite spiegelverkehrt.",
      "",
      `Mein Wunsch: ${w || "(hier schreiben, was du willst: Stil, Farben, Motive, Schrift)"}`,
    ].join("\r\n");
  return [
    `Design a decal (a paint job) for the car "${car}" in Rocket League.`,
    "",
    "The attached template is the car laid out flat, 2048 x 2048 pixels. Every coloured area is a part of the car and carries its name. The arrow points to the car's nose.",
    "",
    "Rules:",
    "- The result is exactly ONE square picture, 2048 x 2048 pixels, PNG.",
    "- Every area stays exactly in its place, size and direction. Do not move, turn or mirror anything.",
    "- Paint over the areas and a little past their edges, so no seams show.",
    "- The template's names, arrows, lines and colours must not be visible in the result.",
    "- No car, no 3D view, no shadows, no lighting: only the flat design.",
    "- Transparent places show the car's own colour. Without transparent places the whole car is painted.",
    "- \"BOTH SIDES\" means: left and right use the same area. Lettering there is mirrored on one side.",
    "",
    `My wish: ${w || "(write here what you want: style, colours, motifs, lettering)"}`,
  ].join("\r\n");
}

const KIT = { use: (fx) => (FX = fx), SIDE, MAX_POINTS, FONTS, PART, clean, cleanLayer, tracks, still, tileOf, paintMasks, paintTile, carFrame, fromPicture, paint, paintLayer, painter, union, reach, boxOf, hits, at, moved, fitted, pieces, outline, edges, drawTemplate, brief };

/** game window: share the functions with the plugin's other files */
module.exports = function activate(ctx) {
  FX = ctx.decalFx;
  ctx.decalKit = KIT;
};
Object.assign(module.exports, KIT);
