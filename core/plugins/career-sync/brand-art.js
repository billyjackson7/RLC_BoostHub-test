// @ts-check
"use strict";

/**
 * The marks of our sponsors, businesses and lifestyle pages: paddock plates, one field of colour with two cut corners and
 * one heavy sign on it. This file is the only place they are drawn; media-agents-drama and lifestyle-plus take them from
 * RLC.megapack (brandMark, brandPlate). Every drawing is our own. No gradients, so no ids that could meet on a page.
 *
 * ART: id: [field, [[path, ink, { r: even-odd, w: a line this wide instead of an area, t: transform }], ...]], in a 48 box.
 * A field of "" means the drawing brings its own ground.
 */
const K = "#0c0e13", W = "#f1f2f4"; // ink and paper
const GROUND = "M7 0H48V41L41 48H0V7Z";

/** @type {Record<string, [string, any[][]]>} */
const ART = {
  hyperpad: ["#35b4f2", [
    ["M5.5 12H13V20.4H19.5V12H35C40 12 43 14.8 43 19.6V21.4C43 26.2 40 29 35 29H27V36H19.5V27H13V36H5.5ZM27 18.2V22.8H33.4C34.8 22.8 35.5 22.1 35.5 20.9V20.1C35.5 18.9 34.8 18.2 33.4 18.2Z", K, { r: 1 }],
  ]],
  apexgrip: [W, [
    ["M0 18L6 0H10.8L16.8 18H11.8L10.8 14.6H5.8L4.8 18ZM7 10.8H9.6L8.3 6Z", K, { r: 1, t: "translate(10.5 12.5) skewX(-12)" }],
    ["M3 0H15V4.6H5V13.4H10.4V11.2H7.6V7.2H15V18H3L0 15V3Z", K, { t: "translate(10.5 12.5) skewX(-12) translate(17.4 0)" }],
    ["M7 34.5L30 34.5L28.8 38.5L6 38.5Z", "#06b6d4"],
  ]],
  voltedge: ["#19b9cf", [
    ["M0 0L6 0L10.4 11.4L14.8 0L20.8 0L13 18L7.8 18Z", K, { t: "translate(5 13) scale(1.1)" }],
    ["M24 0L34.5 0L34.5 4.6L22.1 4.6Z", K, { t: "translate(5 13) scale(1.1)" }],
    ["M21.1 6.7L30 6.7L30 11.3L19.1 11.3Z", K, { t: "translate(5 13) scale(1.1)" }],
    ["M18.2 13.4L33 13.4L33 18L16.2 18Z", K, { t: "translate(5 13) scale(1.1)" }],
  ]],
  framezero: ["", [
    ["M7 0H24V48H0V7Z", W],
    ["M24 0H48V41L41 48H24Z", "#2f6fe8"],
    ["M0 0H13V4.6H5V7.2H11.6V11.6H5V18H0Z", K, { t: "translate(5.6 13) scale(1.18)" }],
    ["M3 0H12L15 3V15L12 18H3L0 15V3ZM5 4.6V13.4H10V4.6Z", W, { r: 1, t: "translate(27 13) scale(1.18)" }],
  ]],
  titanmesh: ["#9aa6b6", [
    ["M24 4.5L40.89 14.25L40.89 33.75L24 43.5L7.11 33.75L7.11 14.25Z", K],
    ["M12.5 15.5H35.5V21.5L30.6 24.4V20.9H27.2V38L24 39.9L20.8 38V20.9H17.4V24.4L12.5 21.5Z", "#9aa6b6"],
  ]],
  nebula_silicon: ["#4a43d9", [
    ["M9 10L17 10L17 38L9 38ZM31 10L39 10L39 38L31 38Z", W],
    ["M19 10L21.4 10L29 26.4L29 38L26.6 38L19 21.6Z", "#b9b5ff"],
  ]],
  apex_fuel: ["#93d420", [
    ["M18.6 7H29.4L43 41H5ZM24 17.5C27.4 22.6 30 26.4 30 30.2C30 33.8 27.4 36.2 24 36.2S18 33.8 18 30.2C18 26.4 20.6 22.6 24 17.5Z", K, { r: 1 }],
  ]],
  voltrush: ["#f4c914", [
    ["M5.5 9L15.5 9L21.6 23.6L18.2 34.5ZM30.5 6L44 6L35.3 19.4L42.1 19.4L20.5 43L26.9 25.6L22.3 25.6Z", K],
  ]],
  pulsedrop: ["#0e7f76", [
    ["M24 4.5C31 13.6 38 20.6 38 28.4C38 36.8 31.8 42.5 24 42.5S10 36.8 10 28.4C10 20.6 17 13.6 24 4.5Z", W],
    ["M8 29.5H17.4L21 21.5L26.6 36L30 29.5H40", "#0e7f76", { w: 3 }],
  ]],
  opticshift: [W, [
    ["M23 6.5V14.7A8.3 8.3 0 0 0 23 31.3V39.5A16.5 16.5 0 0 1 23 6.5Z", "#0fa874"],
    ["M25 8.5V16.7A8.3 8.3 0 0 1 25 33.3V41.5A16.5 16.5 0 0 0 25 8.5Z", K],
  ]],
  kuro_wear: ["#07080b", [
    ["M7.6 1.5H46.5V40.4L40.4 46.5H1.5V7.6Z", W, { w: 1.4 }],
    ["M0 0H5V5.2L9 0H15L9.4 7.2L15.2 15H9.2L5 9.3V15H0Z", W, { t: "translate(8 8)" }],
    ["M0 0H5V10.4H10V0H15V15H0Z", W, { t: "translate(25 8)" }],
    ["M0 0H15V9.6H11.6L15.2 15H9.6L6.2 9.6H5V15H0ZM5 4V6.2H10V4Z", W, { r: 1, t: "translate(8 25)" }],
    ["M0 0H15V15H0ZM5 4.6V10.4H10V4.6Z", W, { r: 1, t: "translate(25 25)" }],
  ]],
  stridelab: ["#f4516c", [
    ["M16.4 9H41L38.8 15H21.4L20.4 17.8H33.6C36.4 17.8 37.4 19.4 36.6 21.8L34.6 27.4C33.8 29.6 32.2 30.8 29.6 30.8H8.4L10.6 24.8H28.4L29.2 22.6H15.6C13 22.6 12 21 12.8 18.8L14.4 12C14.8 10 15.2 9 16.4 9Z", W],
    ["M7.2 34L43 34L40.6 40.5L4.8 40.5Z", K],
  ]],
  pinglock: ["#0a2c4f", [
    ["M8 7L15 7L15 41L8 41ZM17.5 15.5A5.5 5.5 0 0 1 17.5 26.5Z", W],
    ["M17.5 6.8A14.2 14.2 0 0 1 17.5 35.2V29.6A8.6 8.6 0 0 0 17.5 12.4ZM30.9 7.2L34.9 3.2A25 25 0 0 1 34.9 38.8L30.9 34.8A19.4 19.4 0 0 0 30.9 7.2Z", "#2fb4ff"],
  ]],
  vaultpay: ["#0aa777", [
    ["M5.5 10L17.5 10L28.2 38.5L16.2 38.5Z", K],
    ["M42.5 10L30.5 10L25 24.6L31 40.6Z", W],
  ]],
  chronovex: ["#efe7d4", [
    ["M34.2 14.8A13.6 13.6 0 1 0 34.2 33.2", "#14281f", { w: 2.4 }],
    ["M17.4 17L22.4 17L27.6 28.4L35.6 11L37.6 11L27.2 33.6L25 33.6Z", "#14281f"],
  ]],
  veloce: ["#d4202a", [
    ["M4 13L11.4 13L16.2 25.6L22.6 13L28.6 13L31 22L37 13L44.5 13L41.6 36L34.6 36L36 25L30.6 33L27.6 33L24.6 23.6L18.2 36L12.4 36Z", W],
  ]],
  aerojet: ["#1d4ed0", [
    ["M0 18L6.6 0H12V18H7.4V15H4.7L3.9 18ZM5.9 11H7.4V5.6Z", W, { r: 1, t: "translate(12.4 12) skewX(-16) scale(1.16 1.3)" }],
    ["M19 0H24V15L21 18H13.6V13.4H19Z", W, { t: "translate(12.4 12) skewX(-16) scale(1.16 1.3)" }],
    ["M7.4 38.6L34.6 38.6L33.4 42L6.4 42Z", "#ff4b3a"],
  ]],
  moonboost: ["#f07a1c", [
    ["M5 34.5L14.4 10.4L18.4 10.4L24.2 22L30.8 6L35.4 6L43 37.4L36.8 37.4L32.4 18L26.6 32L22.4 32L16.6 20.6L11 34.5ZM3.5 41L7.5 41L3.9 48L-0.1 48ZM11.5 41L15.5 41L11.9 48L7.9 48ZM19.5 41L23.5 41L19.9 48L15.9 48ZM27.5 41L31.5 41L27.9 48L23.9 48ZM35.5 41L39.5 41L35.9 48L31.9 48Z", K],
  ]],
  craterush: ["#f0479b", [
    ["M24 3.5L39.6 12.4L33.4 16L24 10.7L14.7 16L14.7 26.6L24 31.9L33.4 26.6L39.6 30.2L24 39L8.4 30.2L8.4 12.4ZM24 15L29.6 18.2L24 21.4L18.4 18.2ZM3.5 41L7.5 41L3.9 48L-0.1 48ZM11.5 41L15.5 41L11.9 48L7.9 48ZM19.5 41L23.5 41L19.9 48L15.9 48ZM27.5 41L31.5 41L27.9 48L23.9 48ZM35.5 41L39.5 41L35.9 48L31.9 48Z", K],
  ]],
  novabet: ["#7d0f30", [
    ["M7 21a17 17 0 1 0 34 0a17 17 0 1 0 -34 0Z", "#ff2e5a"],
    ["M41.78 18.18L41.78 23.82L37.24 23.1L37.24 18.9ZM38.56 31.58L34.58 35.56L31.88 31.84L34.84 28.88ZM26.82 38.78L21.18 38.78L21.9 34.24L26.1 34.24ZM13.42 35.56L9.44 31.58L13.16 28.88L16.12 31.84ZM6.22 23.82L6.22 18.18L10.76 18.9L10.76 23.1ZM9.44 10.42L13.42 6.44L16.12 10.16L13.16 13.12ZM21.18 3.22L26.82 3.22L26.1 7.76L21.9 7.76ZM34.58 6.44L38.56 10.42L34.84 13.12L31.88 10.16ZM24 7.6C24.8 16.4 28.6 20.2 37.4 21C28.6 21.8 24.8 25.6 24 34.4C23.2 25.6 19.4 21.8 10.6 21C19.4 20.2 23.2 16.4 24 7.6ZM3.5 41L7.5 41L3.9 48L-0.1 48ZM11.5 41L15.5 41L11.9 48L7.9 48ZM19.5 41L23.5 41L19.9 48L15.9 48ZM27.5 41L31.5 41L27.9 48L23.9 48ZM35.5 41L39.5 41L35.9 48L31.9 48Z", W],
  ]],
  cafe: ["#e5b453", [
    ["M7 11H34V15.4H38.6C41.6 15.4 43 17 43 19.8C43 25 40 28.6 33.2 29.2L31.6 37.5H9.4ZM33.6 19.6L33 25C37 24.6 39 23 39 20.6C39 19.8 38.6 19.6 38 19.6Z", K, { r: 1 }],
    ["M11.2 24L16.1 24L16.1 28.9L11.2 28.9ZM16.1 28.9L21 28.9L21 33.8L16.1 33.8ZM21 24L25.9 24L25.9 28.9L21 28.9ZM25.9 28.9L30.8 28.9L30.8 33.8L25.9 33.8Z", "#e5b453"],
  ]],
  peripherals: ["#e5b453", [
    ["M22.6 6.5V21H11.5V18C11.5 11.4 15.6 7 22.6 6.5ZM26 6.5C33 7 37 11.4 37 18V21H26V17.4H27.6V10.4H26ZM11.5 23.8H37V29.5C37 37 32 41.6 24.3 41.6S11.5 37 11.5 29.5Z", K],
    ["M30.4 23L33.4 23L21.6 42.6L18.6 42.6ZM35.4 23.8L38.4 23.8L26.6 43.4L23.6 43.4Z", "#e5b453"],
  ]],
  bootcamp_center: ["#e5b453", [
    ["M24 6.5L43 16.5V41H36.4V21.5H11.6V41H5V16.5ZM14.2 24.4L33.8 24.4L33.8 28.6L14.2 28.6ZM14.2 30.4L33.8 30.4L33.8 34.6L14.2 34.6ZM14.2 36.4L33.8 36.4L33.8 40.6L14.2 40.6Z", K],
  ]],
  tier2_stake: ["#e5b453", [
    ["M0 0H14V4.8H9.5V18H4.5V4.8H0Z", K, { t: "translate(7 12.5) skewX(-8) scale(1.28)" }],
    ["M0 0H11L14 3V8.6L11.4 10.8H5V13.4H14V18H0V9.2L2.6 7H9V4.6H0Z", K, { t: "translate(7 12.5) skewX(-8) scale(1.28) translate(15.4 0)" }],
  ]],
  home_cat: [W, [
    ["M24 5.5L44 20.5L44 27L24 12.2L4 27L4 20.5ZM9 26.5L16 21.3V29.5H32V21.3L39 26.5V42H32V36H16V42H9Z", K],
  ]],
  car_cat: [W, [
    ["M3.2 31.2C2.8 28.6 3.8 27.2 6 26.4C9.6 25 13.6 24.2 17 23.8C20.6 20.4 24.4 18.4 28.6 18.4C33.4 18.4 38.4 20.6 44.6 23.4L43.6 25.6L44.8 31.2H42.6A5.8 5.8 0 0 0 31 31.2H18.2A5.8 5.8 0 0 0 6.6 31.2Z", K, { t: "translate(0 1.5)" }],
    ["M21 23.4C23.6 21.2 26 20.6 28.8 20.6L30.6 23.2Z", W, { t: "translate(0 1.5)" }],
    ["M8.5 31.6a3.9 3.9 0 1 0 7.8 0a3.9 3.9 0 1 0 -7.8 0Z", K, { t: "translate(0 1.5)" }],
    ["M32.9 31.6a3.9 3.9 0 1 0 7.8 0a3.9 3.9 0 1 0 -7.8 0Z", K, { t: "translate(0 1.5)" }],
    ["M35.4 10a3.6 3.6 0 1 0 7.2 0a3.6 3.6 0 1 0 -7.2 0Z", "#d8352a"],
  ]],
  lan_cat: ["#2b3347", [
    ["M7 0L48 0L48 15L35 3L24 30L13 3L0 15L0 7Z", W],
    ["M21 5L27 5L28.2 9L26.2 11.6L27.8 21L24 30L20.2 21L21.8 11.6L19.8 9Z", "#c9942f"],
    ["M10.2 5.6L7 20L13 19.4L10.6 24L24 40M37.8 5.6L41 20L35 19.4L37.4 24L24 40", W, { w: 1.3 }],
  ]],
};

/** the wide plate with the name: field, ink, font, slant */
const WIDE = {
  hyperpad: ["#35b4f2", K, "800 21px", "BH-Unbounded", 0],
  apexgrip: [W, K, "800 21px", "BH-Unbounded", -10],
  voltedge: ["#19b9cf", K, "700 24px", "BH-Grotesk", -8],
  framezero: ["#2f6fe8", W, "700 22px", "BH-Mono", 0],
  titanmesh: ["#9aa6b6", K, "800 23px", "BH-Manrope", 0],
  nebula_silicon: ["#4a43d9", W, "700 24px", "BH-Grotesk", 0],
  apex_fuel: ["#93d420", K, "900 22px", "BH-Unbounded", -6],
  voltrush: ["#f4c914", K, "900 21px", "BH-Unbounded", -14],
  pulsedrop: ["#0e7f76", W, "700 23px", "BH-Manrope", 0],
  opticshift: [W, K, "700 24px", "BH-Grotesk", 0],
  kuro_wear: ["#07080b", W, "800 21px", "BH-Manrope", 0],
  stridelab: ["#f4516c", W, "800 20px", "BH-Unbounded", -14],
  pinglock: ["#0a2c4f", W, "700 22px", "BH-Mono", 0],
  vaultpay: ["#0aa777", K, "700 24px", "BH-Grotesk", 0],
  chronovex: ["#efe7d4", "#14281f", "500 21px", "BH-Manrope", 0],
  veloce: ["#d4202a", W, "700 21px", "BH-Unbounded", -8],
  aerojet: ["#1d4ed0", W, "700 24px", "BH-Grotesk", -14],
  moonboost: ["#f07a1c", K, "900 20px", "BH-Unbounded", -6],
  craterush: ["#f0479b", K, "900 21px", "BH-Unbounded", 0],
  novabet: ["#7d0f30", W, "800 20px", "BH-Unbounded", 0],
};

const word = (/** @type {any} */ s) => String(s || "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)[0] || "";

/**
 * The id of a drawing for a sponsor as a save knows it: by its id, and by its name where an old save has no id.
 * "" when there is none. @param {any} id @param {any} [name]
 */
function idOf(id, name) {
  if (Object.prototype.hasOwnProperty.call(ART, String(id))) return String(id);
  const w = word(name);
  return (w && Object.keys(WIDE).find((k) => word(k.replace("_", " ")) === w)) || "";
}

/** the first letters of a name nobody drew a mark for: "Blue Ocean" is BO @param {any} name */
function letters(name) {
  const w = String(name || "").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] || "?").slice(0, 2)).toUpperCase();
}

const NS = "http://www.w3.org/2000/svg";
/** @param {string} tag @param {Record<string, any>} attrs @param {any[]} [kids] */
function svgEl(tag, attrs, kids = []) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
  for (const k of kids) el.appendChild(k);
  return el;
}

/**
 * A mark. A sponsor without a drawing (an old save, somebody's own) gets a grey plate with its letters, never a hole.
 * @param {any} id @param {number} [size] in pixels @param {any} [name] the name as the save has it
 */
function brandMark(id, size = 48, name = "") {
  const key = idOf(id, name);
  const kids = [];
  if (key) {
    const [field, rows] = ART[key];
    if (field) kids.push(svgEl("path", { d: GROUND, fill: field }));
    for (const [d, ink, o = {}] of rows) kids.push(svgEl("path", { d, fill: o.w ? "none" : ink, stroke: o.w ? ink : "none", "stroke-width": o.w || null, "fill-rule": o.r ? "evenodd" : null, transform: o.t || null }));
  } else {
    const t = svgEl("text", { x: 24, y: 32, fill: W, "text-anchor": "middle", "font-size": 22, "font-weight": 800, "font-family": '"BH-Unbounded", Bahnschrift, "Segoe UI", sans-serif' });
    t.textContent = letters(name || id);
    kids.push(svgEl("path", { d: GROUND, fill: "#4b5566" }), t);
  }
  // the size stands on the element itself: the pages of the menu have sizes of their own for every svg in a card
  return svgEl("svg", { viewBox: "0 0 48 48", width: size, height: size, "data-brand": key || "letters", "aria-hidden": "true", focusable: "false", style: `display:block;flex:none;width:${size}px;height:${size}px` }, kids);
}

/** The mark with the name beside it on one wide plate. @param {any} h ctx.dom.h @param {any} id @param {any} name @param {number} [height] */
function brandPlate(h, id, name, height = 52) {
  const [field, ink, font, family, slant] = WIDE[/** @type {keyof typeof WIDE} */ (idOf(id, name))] || ["#4b5566", W, "700 22px", "BH-Grotesk", 0];
  const cut = "polygon(8px 0, 100% 0, 100% calc(100% - 8px), calc(100% - 8px) 100%, 0 100%, 0 8px)";
  return h(
    "span",
    { class: "bm-plate", style: { display: "inline-flex", alignItems: "center", maxWidth: "100%", height: height + "px", clipPath: cut, background: field, color: ink } },
    brandMark(id, height, name),
    h("b", { style: { display: "block", margin: "0", padding: "0 22px 0 14px", color: ink, font: `${font}/1 "${family}", Bahnschrift, "Segoe UI", sans-serif`, textTransform: "uppercase", whiteSpace: "nowrap", transform: slant ? `skewX(${slant}deg)` : "none" } }, String(name || ""))
  );
}

// (the window runs these files one after the other with one ctx: ui.js finds it there)
const brandArt = { ART, WIDE, idOf, letters, brandMark, brandPlate };
if (typeof ctx === "object" && ctx && ctx.dom) ctx.brandArt = brandArt;
if (typeof module === "object" && module) module.exports = brandArt;
