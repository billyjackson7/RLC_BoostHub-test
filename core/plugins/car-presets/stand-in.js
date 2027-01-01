"use strict";

/**
 * Car presets (window): what stands in for an item's picture while there is none. About a third of Rocket League's pictures
 * can only be read by the running game, so a new PC has none of them until it was open once. What it is can be seen all the
 * same: a car for a body, a wheel for wheels. Our own plain drawings, grey on nothing, one for each list of items; the real
 * picture takes their place as soon as it is there (ui.js applyPic).
 *
 *   ctx.standIn(list)   a data URL
 */

/** (light: the shape, dark: what is cut into it) */
const SHAPES = /** @type {Record<string, string>} */ ({
  body:
    '<path fill="url(#l)" d="M7 76c0-7 4-11 12-12l22-3 14-12c4-3 8-4 13-4h19c6 0 11 2 15 6l9 9 9 3c5 2 7 5 7 9v9c0 2-1 3-3 3H10c-2 0-3-1-3-3z"/>' +
    '<path class="d" d="M54 60l9-8c2-2 4-2 6-2h6v10zM80 50h7c5 0 8 1 11 4l6 6H80z"/>' +
    '<g class="d"><circle cx="33" cy="84" r="14"/><circle cx="99" cy="84" r="14"/></g><g fill="url(#l)"><circle cx="33" cy="84" r="10"/><circle cx="99" cy="84" r="10"/></g><g class="d"><circle cx="33" cy="84" r="4"/><circle cx="99" cy="84" r="4"/></g>',
  wheels:
    '<path fill="url(#l)" fill-rule="evenodd" d="M64 14a50 50 0 1 1 0 100 50 50 0 0 1 0-100zm0 13a37 37 0 1 0 0 74 37 37 0 0 0 0-74z"/>' +
    '<g fill="url(#l)"><path id="s" d="M58 62l-4-32h20l-4 32z"/><use href="#s" transform="rotate(72 64 64)"/><use href="#s" transform="rotate(144 64 64)"/><use href="#s" transform="rotate(216 64 64)"/><use href="#s" transform="rotate(288 64 64)"/><circle cx="64" cy="64" r="14"/></g><circle class="d" cx="64" cy="64" r="6"/>',
  boost:
    '<path fill="url(#l)" d="M88 46h14c4 0 7 3 7 7v22c0 4-3 7-7 7H88c-3 0-5-2-5-5V51c0-3 2-5 5-5z"/>' +
    '<path fill="url(#l)" d="M78 46c-12-4-22-3-31 2 3-5 2-9-1-13-3 9-10 12-19 14 4 3 4 5 2 8-6 1-12 4-17 7 5 3 11 6 17 7 2 3 2 5-2 8 9 2 16 5 19 14 3-4 4-8 1-13 9 5 19 6 31 2z"/><path class="d" d="M76 55c-13-3-25 1-35 9 10 8 22 12 35 9z"/>',
  trail:
    '<path fill="url(#l)" d="M116 30c-24-7-46 1-66 9-14 6-27 8-42 5 14 9 30 9 46 4 21-7 41-14 62-8zM116 56c-22-8-44 1-62 8-16 6-31 7-46 1 12 11 31 13 48 8 20-6 40-12 60-5zM116 84c-20-7-38-1-55 5-14 5-27 6-40 2 11 9 27 11 42 7 18-5 35-10 53-3z"/>',
  goal:
    '<path fill="url(#l)" d="M64 6l8 30 20-22-5 30 29-13-20 24 28 9-28 9 20 24-29-13 5 30-20-22-8 30-8-30-20 22 5-30-29 13 20-24-28-9 28-9-20-24 29 13-5-30 20 22z"/><circle class="d" cx="64" cy="64" r="17"/><circle fill="url(#l)" cx="64" cy="64" r="11"/>',
  topper:
    '<path fill="url(#l)" d="M36 30c0-7 56-7 56 0l-3 50c9 1 20 4 20 9 0 8-20 13-45 13s-45-5-45-13c0-5 11-8 20-9z"/><path class="d" d="M38 66c12 5 40 5 52 0l-1 12c-12 5-38 5-50 0z"/>',
  antenna:
    '<path fill="url(#l)" d="M37 20h6v84h-6zM26 102h28c3 0 5 2 5 5v3H21v-3c0-3 2-5 5-5zM47 24c17-8 29 8 54-1-6 12-6 24 0 37-25 9-37-7-54 1z"/><path class="d" d="M58 33c11-1 20 5 32 4-1 4-1 7 0 11-12 1-21-5-32-4z"/>',
  finish: '<circle fill="url(#b)" cx="64" cy="64" r="48"/><ellipse cx="48" cy="42" rx="15" ry="9" fill="#fff" opacity=".6" transform="rotate(-36 48 42)"/>',
  decal:
    '<path fill="url(#l)" d="M42 12h44c9 0 14 7 15 17l3 42c0 12-2 25-5 36-2 6-7 9-13 9H42c-6 0-11-3-13-9-3-11-5-24-5-36l3-42c1-10 6-17 15-17z"/>' +
    '<path class="d" d="M36 48c17-7 39-7 56 0l-5 15c-14-5-32-5-46 0zM42 90c14 4 30 4 44 0l3 10c-15 5-35 5-50 0z"/><path class="d" d="M54 14h7v29h-7zM67 14h7v29h-7zM54 64h7v24h-7zM67 64h7v24h-7z"/>',
  engine:
    '<path fill="url(#l)" d="M14 48h20l26-22c3-3 7-1 7 3v70c0 4-4 6-7 3L34 80H14c-3 0-5-2-5-5V53c0-3 2-5 5-5z"/><path d="M80 46c10 10 10 26 0 36M93 34c17 17 17 43 0 60M106 22c24 24 24 60 0 84" fill="none" stroke="url(#l)" stroke-width="7" stroke-linecap="round"/>',
  anthem: '<path fill="url(#l)" d="M44 30l60-14c3-1 5 1 5 4v66c0 10-9 18-19 18s-17-6-17-14c0-9 9-16 19-16 3 0 5 0 7 1V43L54 53v45c0 10-9 18-19 18s-17-6-17-14c0-9 9-16 19-16 2 0 5 0 7 1z"/>',
});

const made = /** @type {Map<string, string>} */ (new Map());
/** @param {string} list one of the garage's lists ("accent" wears the finishes) */
function standIn(list) {
  const key = list === "accent" ? "finish" : SHAPES[list] ? list : "body";
  const had = made.get(key);
  if (had) return had;
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><style>.d{fill:#262e3b}</style>' +
    '<defs><linearGradient id="l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b3bdcb"/><stop offset="1" stop-color="#6c788c"/></linearGradient>' +
    '<radialGradient id="b" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#c3ccd8"/><stop offset=".55" stop-color="#7d899c"/><stop offset="1" stop-color="#3a4454"/></radialGradient></defs>' +
    SHAPES[key] +
    "</svg>";
  const url = "data:image/svg+xml," + encodeURIComponent(svg).replace(/\(/g, "%28").replace(/\)/g, "%29");
  made.set(key, url);
  return url;
}

module.exports = (/** @type {any} */ ctx) => void (ctx.standIn = standIn);
Object.assign(module.exports, { standIn, SHAPES });
