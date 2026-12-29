// Draws the free designs for core/plugins/free-decals/paints (what the files are: core/plugins/car-presets/car-paint.js).
//   node scripts/car-paints/draw.mjs [folder] [name ...]      needs Playwright's Chromium and the fonts Inter and WenQuanYi Zen Hei
// The files in the repository went through an optimiser afterwards (the same pictures, two thirds of the size).
import { createRequire } from "module";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { designs } from "./designs.mjs";
import { mode } from "./kit.mjs";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const { VIEW: V } = require("../../core/plugins/car-presets/car-paint.js");

const home = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "../../core/plugins/free-decals/paints"));
const only = process.argv.slice(3);
const ROUGH = `<defs><filter id="rough"><feTurbulence baseFrequency=".9" numOctaves="2" seed="3"/><feDisplacementMap in="SourceGraphic" scale=".5"/></filter></defs>`;
const sheet = (inner, w = 2048, h = 2048, vw = w, vh = h) => `<body style="margin:0;background:#000"><svg width="${w}" height="${h}" viewBox="0 0 ${vw} ${vh}">${ROUGH}${inner}</svg>`;
const cut = (id, x, y, w, h, inner) => `<defs><clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}"/></clipPath></defs><g clip-path="url(#${id})">${inner}</g>`;
const long = (V.x1 - V.x0) * V.cm, high = 62 * V.cm;
const sides = (d) =>
  cut("right", 0, 0, long, high, `<g transform="scale(${V.cm}) translate(${-V.x0} 0)">${d.side(false)}</g>`) +
  cut("left", 0, V.left, long, high, `<g transform="translate(0 ${V.left}) scale(${V.cm}) translate(${V.x1} 0) scale(-1 1)">${d.side(true)}</g>`);
const top = (d) =>
  cut("top", 0, 0, long, V.ends, `<g transform="scale(${V.cm}) translate(${-V.x0} 0)">${d.top()}</g>`) +
  cut("front", 0, V.ends, 1024, 844, `<g transform="translate(0 ${V.ends}) scale(${V.endCm})">${d.ends(true)}</g>`) +
  cut("back", 1024, V.ends, 1024, 844, `<g transform="translate(1024 ${V.ends}) scale(${V.endCm})">${d.ends(false)}</g>`);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 2048, height: 2048 } });
for (const d of designs.filter((x) => !only.length || only.includes(x.key))) {
  const dir = path.join(home, d.key);
  fs.mkdirSync(dir, { recursive: true });
  const shot = async (html, file, w, h) => (await page.setContent(html), await page.screenshot({ path: path.join(dir, file), clip: { x: 0, y: 0, width: w, height: h } }));
  mode.mask = false;
  await shot(sheet(sides(d)), "sides.png", 2048, 2048);
  await shot(sheet(top(d)), "top.png", 2048, 2048);
  // for the lists: the side between the wheels
  await shot(sheet(cut("thumb", 0, 0, 256, 256, `<g transform="scale(6.4) translate(18 -22)">${d.side(false)}</g>`), 256, 256), "thumb.png", 256, 256);
  if (d.tracks.length) {
    mode.mask = true;
    await shot(sheet(sides(d) + `<g transform="translate(2048 0)"><rect width="2048" height="2048"/>${top(d)}</g>`, 2048, 1024, 4096, 2048), "masks.png", 2048, 1024);
  }
  fs.writeFileSync(path.join(dir, "paint.json"), JSON.stringify({ v: 1, name: d.name, bodies: d.bodies, ...(d.tracks.length ? { tracks: d.tracks } : {}) }, null, 1) + "\n");
  console.log(d.key, fs.readdirSync(dir).map((n) => `${n} ${Math.round(fs.statSync(path.join(dir, n)).size / 1024)} KB`).join(", "));
}
await browser.close();
