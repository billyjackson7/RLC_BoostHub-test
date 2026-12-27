"use strict";

/**
 * Writes the marks of the big competitions into core/assets/tournaments (see its README):
 *
 *   node scripts/event-logos.js [sheet.html]    with a file name also a page with all of them and a few made emblems
 *
 * They are drawn by core/renderer/event-logo.js. A file that is there already and is not one of ours (no "<title>" of
 * ours in it) stays as it is.
 */

const fs = require("fs");
const path = require("path");
const { SLUGS, brandSvg, eventLogo } = require("../core/renderer/event-logo");

const DIR = path.join(__dirname, "..", "core", "assets", "tournaments");
fs.mkdirSync(DIR, { recursive: true });
for (const slug of SLUGS) {
  const file = path.join(DIR, slug + ".svg");
  if (fs.existsSync(file) && !/viewBox="0 0 128 128" width="256"/.test(fs.readFileSync(file, "utf8"))) {
    console.log("kept: " + file);
    continue;
  }
  fs.writeFileSync(file, brandSvg(slug) + "\n");
}
console.log(`${SLUGS.length} marks in ${DIR}`);
if (process.argv[2]) {
  const some = ["Winter Cup", "New Year 2v2 Cup", "Spring Clash", "Solo Showdown", "Summer Invitational", "Autumn Arena", "Champions Invitational", "Mixed Duos", "Captains Draft", "Nations Showdown", "Next Gen Cup", "All-Star Weekend", "Atlantic Cup", "Last Club Standing", "Legends Cup", "Midweek Series", "Open Bracket Rumble 2v2", "Riverside Classic", "ikwy's Cup"];
  const cell = (/** @type {string} */ name, /** @type {string} */ uri) => `<figure><img src="${uri}"><figcaption>${name}</figcaption></figure>`;
  fs.writeFileSync(process.argv[2], `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:24px;background:#18202e;color:#dfe7f2;font:14px system-ui;display:grid;grid-template-columns:repeat(8,1fr);gap:14px}figure{margin:0;text-align:center}img{width:150px;height:150px}</style>${SLUGS.map((s) => cell(s, "data:image/svg+xml," + encodeURIComponent(brandSvg(s)))).join("")}${some.map((n) => cell(n, eventLogo({ name: n }).uri)).join("")}`);
}
