"use strict";

/**
 * The look of the menu, inside Rocket League and in its own window (html.rlc-ingame): navy glass over the arena, one coral accent. Every
 * style sheet of the core and of the plugins goes through `recolour`, so all pages wear it without a second set of
 * styles: gold becomes coral, graphite becomes navy glass, grey text gets a cool tint. Medals, trophies, ranks and
 * coins keep their own gold, and the apps in the game (Y, Road to Pro's Discord) keep their whole look. The old
 * look never uses any of this.
 *
 * Which colour becomes which, and the core's own frame: ingame-look.js. A design of the menu may bring its own one
 * (kernel/designs.js, "modules").
 */

const look = require("./ingame-look");

/** rules about things that are really made of gold (or have a colour of their own) stay as they are */
const KEEP = /medal|trophy|podium|\bcup|coin|star|rank|\bpos|place|gold|laurel|crown|tier|emblem|title-|confetti|xb-|ps-/i;
/** apps with a window of their own look like themselves, not like the menu: Y (the game's xs-*, xm-* ... and our ys-*) and
 *  the Discord client of Road to Pro (rtp-*, but for its 6Mans match screen) */
const APP = /\.(?:xs|xm|xc|xa|ys)(?:-|\b)|\.rtp-(?!(?:ms|ov|6m|ghost|live|row-acts)(?:-|\b))/;

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, v));

/** @returns {[number, number, number]} hue 0-360, saturation and lightness 0-1 */
function toHsl(/** @type {number} */ r, /** @type {number} */ g, /** @type {number} */ b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
/** @returns {number[]} */
function toRgb(/** @type {number} */ h, /** @type {number} */ s, /** @type {number} */ l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255));
}

const tools = { toHsl, toRgb, clamp };
/** one colour in its new dress, or null when it stays (ingame-look.js) @param {number[]} c @param {string} prop */
const shift = (c, prop) => look.shift(c, prop, tools);

const hex2 = (/** @type {number} */ v) => v.toString(16).padStart(2, "0");
const write = (/** @type {number[]} */ c) => (c[3] >= 1 ? "#" + hex2(c[0]) + hex2(c[1]) + hex2(c[2]) : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${Math.round(c[3] * 1000) / 1000})`);

/** @param {string} token a colour as written in CSS @returns {number[]|null} */
function read(token) {
  if (token[0] === "#") {
    let x = token.slice(1);
    if (x.length === 3 || x.length === 4) x = [...x].map((ch) => ch + ch).join("");
    if (x.length !== 6 && x.length !== 8) return null;
    const n = [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16));
    return [...n, x.length === 8 ? parseInt(x.slice(6), 16) / 255 : 1];
  }
  const p = token.slice(token.indexOf("(") + 1, -1).split(/[\s,/]+/).filter(Boolean);
  if (p.length < 3 || p.some((v) => !/^-?[\d.]+%?$/.test(v))) return null;
  const a = p[3] === undefined ? 1 : p[3].endsWith("%") ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
  return [parseFloat(p[0]), parseFloat(p[1]), parseFloat(p[2]), a];
}

const COLOUR = /#[0-9a-f]{3,8}\b|rgba?\([^()]*\)/gi;

/** the colours of one value in their new dress @param {string} value @param {string} prop @param {(c: number[], prop: string) => number[] | null} [dress] */
function value(value, prop, dress = shift) {
  return value.replace(COLOUR, (token) => {
    const c = read(token);
    const next = c && dress(c, prop);
    return next ? write(next) : token;
  });
}

/** a property, its colon, its value (with what stands in brackets) */
const DECLARATION = /([\w-]+)(\s*:\s*)((?:\([^()]*(?:\([^()]*\)[^()]*)*\)|[^;(])+)/g;
/** blue against orange: the two sides of a match keep their colours in every design (css/versus.css, .v and .v-*) */
const TEAMS = /\.orange\b|\.v(?![\w-])|\.v-(?!link|go)/;

/** a whole style sheet @param {string} css */
function recolour(css) {
  // selector { declarations }: at-rules only open a block, their inner rules are matched by themselves
  return css.replace(/([^{}]*)\{([^{}]*)\}/g, (all, sel, body) => {
    const name = String(sel).replace(/\/\*[\s\S]*?\*\//g, "");
    if (APP.test(name) || KEEP.test(name.replace(/rlc-gold/g, ""))) return all;
    const next = body.replace(DECLARATION, (/** @type {string} */ m, /** @type {string} */ prop, /** @type {string} */ sep, /** @type {string} */ v) => (/#|rgb/i.test(v) ? prop + sep + value(v, prop.toLowerCase()) : m));
    return `${sel}{${next}}`;
  });
}

/**
 * The menu's own style sheets are written in the standard design's colours. A design with others says how these change
 * (own in its look), so a page that is added later wears them by itself. The standard one: nothing changes.
 * @param {string} css @returns {string}
 */
function own(css) {
  if (!look.own) return css;
  const dress = (/** @type {number[]} */ c, /** @type {string} */ prop) => look.own(c, prop, tools);
  return css.replace(/([^{}]*)\{([^{}]*)\}/g, (all, sel, body) => {
    if (TEAMS.test(String(sel).replace(/\/\*[\s\S]*?\*\//g, ""))) return all;
    return `${sel}{${body.replace(DECLARATION, (/** @type {string} */ m, /** @type {string} */ prop, /** @type {string} */ sep, /** @type {string} */ v) => (/#|rgb/i.test(v) ? prop + sep + value(v, prop.toLowerCase(), dress) : m))}}`;
  });
}

/** the same for rules the page has loaded already (the game's own sheets) @param {any} rules */
function repaintRules(rules) {
  for (const r of rules) {
    if (r.cssRules && r.cssRules.length) repaintRules(r.cssRules);
    if (!r.style || (r.selectorText && (KEEP.test(r.selectorText) || APP.test(r.selectorText)))) continue;
    for (const prop of [...r.style]) {
      const old = r.style.getPropertyValue(prop);
      const next = /#|rgb/i.test(old) ? value(old, prop.toLowerCase()) : old;
      if (next !== old) r.style.setProperty(prop, next, r.style.getPropertyPriority(prop));
    }
  }
}
/** every sheet of the page that is not ours, now and when one is added later @param {any} doc */
function repaint(doc) {
  const done = new WeakSet();
  const run = () => {
    for (const sheet of doc.styleSheets) {
      const owner = sheet.ownerNode;
      if (done.has(sheet) || (owner && owner.dataset && owner.dataset.rlcStyle != null)) continue;
      try {
        repaintRules(sheet.cssRules);
        done.add(sheet);
      } catch (e) {
        // not loaded yet, or not ours to read: the next run tries again
      }
    }
  };
  run();
  for (const at of [doc.head, doc.body]) if (at) new MutationObserver((list) => list.some((m) => [...m.addedNodes].some((n) => /^(STYLE|LINK)$/.test(n.nodeName))) && setTimeout(run, 30)).observe(at, { childList: true });
}

/** is this page the full menu? (boot/ingame.js and boot/menu-window.js set the class before our script runs) */
const active = () => typeof document !== "undefined" && document.documentElement.classList.contains("rlc-ingame");
/** where it stands: drawn inside Rocket League, or in its own window @returns {"game" | "window"} */
const place = () => (typeof document !== "undefined" && document.documentElement.classList.contains("rlc-window") ? "window" : "game");

module.exports = { recolour, own, repaint, active, place, CSS: look.CSS, shift, read, KEEP, APP };
