"use strict";

/**
 * Draws the chat's emotes into core/assets/emotes/7tv (see its README) and writes their list, emotes.json:
 *
 *   node scripts/emotes.js [sheet.html]
 *
 * The names are the ones a Twitch chat uses with 7TV; the pictures are our own (the ones on 7TV belong to whoever made
 * them). Whoever has real ones puts them into the hub's data folder (data/emotes/KEKW.webp): they take the place of
 * ours, and any other name works as a new emote. Files in the pack folder that this script did not draw stay.
 */

const fs = require("fs");
const path = require("path");

const DIR = path.join(__dirname, "..", "core", "assets", "emotes", "7tv");
const MARK = "<!-- BoostHub emote -->";

// ------------------------------------------------------------------ parts (a square of 64)

const eye = (x, y, r = 6, px = 0, py = 0, p = r * 0.5) => `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r}" fill="#fff"/><circle cx="${x + px}" cy="${y + py}" r="${p}" fill="#17130f"/>`;
const shut = (x, y, w = 7, up = 1, c = "#17130f") => `<path d="M${x - w} ${y + 3 * up} Q${x} ${y - 6 * up} ${x + w} ${y + 3 * up}" fill="none" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/>`;
const brow = (x1, y1, x2, y2, c = "#17130f") => `<path d="M${x1} ${y1} L${x2} ${y2}" stroke="${c}" stroke-width="3.6" stroke-linecap="round"/>`;
const laugh = (x, y, w, h, tongue = "#ff7a86") => `<path d="M${x - w} ${y} Q${x} ${y - 4} ${x + w} ${y} Q${x + w * 0.8} ${y + h} ${x} ${y + h} Q${x - w * 0.8} ${y + h} ${x - w} ${y} Z" fill="#3a0f14"/><path d="M${x - w * 0.86} ${y + 0.6} Q${x} ${y - 2.6} ${x + w * 0.86} ${y + 0.6} L${x + w * 0.78} ${y + 4.6} Q${x} ${y + 2} ${x - w * 0.78} ${y + 4.6} Z" fill="#fff"/><ellipse cx="${x}" cy="${y + h * 0.82}" rx="${w * 0.5}" ry="${h * 0.24}" fill="${tongue}"/>`;
const line = (d, w = 3.4, c = "#17130f") => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const tear = (x, y, s = 1) => `<path d="M${x} ${y} q${4 * s} ${6 * s} 0 ${9 * s} q${-4 * s} ${-3 * s} 0 ${-9 * s} Z" fill="#6fd0ff" stroke="#2f8fd0" stroke-width=".8"/>`;
/** a round head: light from above, a rim */
const head = (id, c1, c2, rim, o = {}) => `<defs><radialGradient id="${id}" cx=".38" cy=".28" r=".85"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient></defs><path d="${o.d || "M32 5 C49 5 59 16 59 33 C59 50 48 60 32 60 C16 60 5 50 5 33 C5 16 15 5 32 5 Z"}" fill="url(#${id})" stroke="${rim}" stroke-width="2.6"/>`;
const YEL = ["#ffe27a", "#f2a92b", "#a5650f"], BLU = ["#9ed4ff", "#3f7fd8", "#1c3f86"], GRN = ["#a9e88c", "#4c9f4a", "#22582a"], SKIN = ["#ffdcb8", "#e2a26f", "#8a5128"], GREY = ["#dfe5ee", "#8d9ab0", "#475368"], RED = ["#ffb0a0", "#e2523f", "#7e1d15"], PUR = ["#dcc0ff", "#8a5ae0", "#432285"], ORG = ["#ffcf9c", "#ef7f2e", "#8a3c0d"];

/** name: { aliases, say (the tooltip), css (animation of .m), body } */
const EMOTES = {
  LMAO: { css: "shake .28s", body: head("a", ...YEL) + shut(20, 25) + shut(44, 25) + laugh(32, 34, 17, 19) + `<g class="t">${tear(8, 28, 1.2)}${tear(56, 28, 1.2)}</g>` },
  Kappa: { body: head("a", ...GREY) + brow(14, 20, 27, 18) + brow(37, 17, 50, 21) + eye(21, 28, 5, 2.4, 0, 2.6) + eye(43, 28, 5, 2.4, 0, 2.6) + line("M20 44 Q34 48 46 38") + line("M46 38 q3 -1 3 -4", 2.6) },
  OO: { aliases: ["O_O", "oO", "Oo"], css: "pop 1.4s", body: head("a", ...BLU) + eye(20, 29, 11, 0, 0, 4) + eye(44, 29, 11, 0, 0, 4) + `<ellipse cx="32" cy="50" rx="3.6" ry="4.4" fill="#17130f"/>` },
  KEKW: { css: "shake .4s", body: head("a", ...SKIN) + `<path d="M8 24 Q12 3 34 5 Q54 6 57 26 Q48 14 32 15 Q16 14 8 24 Z" fill="#4a3728"/>` + shut(21, 28, 6) + shut(43, 28, 6) + laugh(32, 36, 15, 17) + line("M15 44 Q17 52 24 56", 2, "#8a5128") + line("M49 44 Q47 52 40 56", 2, "#8a5128") },
  OMEGALUL: { css: "zoom .5s", body: head("a", ...ORG, { d: "M32 8 C52 8 60 22 60 36 C60 52 48 60 32 60 C16 60 4 52 4 36 C4 22 12 8 32 8 Z" }) + shut(18, 21, 6) + shut(46, 21, 6) + laugh(32, 27, 24, 28) },
  LUL: { body: head("a", ...SKIN) + `<path d="M7 26 Q10 6 32 6 Q54 6 57 26 L50 20 Q32 12 14 20 Z" fill="#2b2320"/>` + shut(21, 29, 6) + shut(43, 29, 6) + laugh(32, 38, 14, 13) },
  PogU: { css: "pop .9s", body: head("a", ...GRN) + eye(20, 24, 9, 0, -1, 4.4) + eye(44, 24, 9, 0, -1, 4.4) + `<ellipse cx="32" cy="45" rx="10" ry="11" fill="#3a0f14"/><ellipse cx="32" cy="51" rx="6" ry="4" fill="#ff7a86"/>` },
  Sadge: { css: "sink 3s", body: head("a", ...GRN) + brow(12, 21, 25, 17) + brow(39, 17, 52, 21) + eye(20, 29, 7, 0, 2.4, 3.4) + eye(44, 29, 7, 0, 2.4, 3.4) + `<path d="M12 25 Q20 20 28 26 L28 24 Q20 17 12 23 Z M52 25 Q44 20 36 26 L36 24 Q44 17 52 23 Z" fill="#4c9f4a"/>` + line("M22 49 Q32 41 42 49") },
  CatJAM: { css: "bob .5s", body: `<path d="M12 27 L10 5 L25 14 Z M52 27 L54 5 L39 14 Z" fill="#e8e2da" stroke="#77695c" stroke-width="2.2" stroke-linejoin="round"/><path d="M14 20 L13 10 L21 15 Z M50 20 L51 10 L43 15 Z" fill="#ffb1b8"/>` + head("a", "#fffaf2", "#d9cfc2", "#77695c", { d: "M32 11 C49 11 58 20 58 36 C58 51 47 59 32 59 C17 59 6 51 6 36 C6 20 15 11 32 11 Z" }) + shut(20, 33, 6) + shut(44, 33, 6) + `<path d="M29 40 h6 l-3 3.4 Z" fill="#ff8d97"/>` + line("M32 43 q-1 6 -7 5 M32 43 q1 6 7 5", 2.4) + line("M3 38 h10 M4 45 l9 -2 M61 38 h-10 M60 45 l-9 -2", 1.5, "#77695c") },
  CAUGHT: { css: "sweat 1.1s", body: head("a", ...SKIN) + eye(20, 27, 8, -4.4, 0, 3.2) + eye(44, 27, 8, -4.4, 0, 3.2) + line("M22 45 L42 45") + line("M22 45 v-3 M29 45 v3 M36 45 v-3 M42 45 v3", 2) + `<g class="t">${tear(56, 10, 1.3)}</g>` },
  ICANT: { css: "shake .5s", body: head("a", ...YEL) + shut(22, 22, 6, -1) + shut(44, 22, 6, -1) + laugh(33, 30, 11, 10) + `<path d="M10 64 C8 50 14 41 24 42 L46 39 q6 1 3 5 l-10 3 14 0 q5 2 1 5 l-13 1 9 2 q3 3 -1 5 l-13 0 -4 6 Z" fill="#ffd05e" stroke="#a5650f" stroke-width="2.2" stroke-linejoin="round"/>` },
  Clueless: { css: "tilt 3s", body: head("a", ...GRN) + eye(19, 27, 7, -1.6, 0, 3) + eye(45, 27, 7, 1.6, 0, 3) + line("M22 43 Q32 51 42 43") + `<ellipse cx="13" cy="39" rx="5" ry="3" fill="#ff9db0" opacity=".6"/><ellipse cx="51" cy="39" rx="5" ry="3" fill="#ff9db0" opacity=".6"/>` },
  Aware: { body: head("a", ...GREY) + `<circle cx="20" cy="28" r="10" fill="#fff"/><circle cx="44" cy="28" r="10" fill="#fff"/><circle cx="20" cy="28" r="1.8" fill="#17130f"/><circle cx="44" cy="28" r="1.8" fill="#17130f"/>` + line("M10 38 Q20 45 29 39 M35 39 Q44 45 54 38", 1.8, "#475368") + line("M25 50 H39", 3) },
  Cinema: { css: "rise 2.4s", body: head("a", ...SKIN, { d: "M32 6 C46 6 53 16 53 30 C53 45 44 54 32 54 C20 54 11 45 11 30 C11 16 18 6 32 6 Z" }) + shut(23, 27, 5) + shut(41, 27, 5) + line("M25 39 Q32 44 39 39") + `<path d="M13 18 Q18 5 32 5 Q46 5 51 18 Q42 11 32 12 Q22 11 13 18 Z" fill="#6b6f78"/><path d="M2 58 l6 -17 q3 -5 6 -1 l-1 9 5 4 -5 9 Z M62 58 l-6 -17 q-3 -5 -6 -1 l1 9 -5 4 5 9 Z" fill="#e2a26f" stroke="#8a5128" stroke-width="2" stroke-linejoin="round"/>` },
  xdd: { css: "bob .35s", body: head("a", ...RED) + line("M13 20 L26 27 L13 33 M51 20 L38 27 L51 33", 3.6) + laugh(32, 38, 13, 15) },
  peepoClap: { css: "none", body: head("a", ...GRN, { d: "M32 4 C48 4 57 13 57 27 C57 41 47 49 32 49 C17 49 7 41 7 27 C7 13 16 4 32 4 Z" }) + eye(21, 22, 7, 0, 1, 3.4) + eye(43, 22, 7, 0, 1, 3.4) + line("M22 35 Q32 42 42 35") + `<g class="l"><path d="M14 62 q-4 -12 6 -16 q6 -1 8 6 l2 10 Z" fill="#7fc76f" stroke="#22582a" stroke-width="2.2"/></g><g class="r"><path d="M50 62 q4 -12 -6 -16 q-6 -1 -8 6 l-2 10 Z" fill="#7fc76f" stroke="#22582a" stroke-width="2.2"/></g>` },
  NODDERS: { css: "nod .55s", body: head("a", ...GRN) + shut(20, 28, 6) + shut(44, 28, 6) + line("M23 43 Q32 48 41 43") },
  NOPERS: { css: "nope .55s", body: head("a", ...GRN) + shut(20, 28, 6, -1) + shut(44, 28, 6, -1) + line("M23 46 Q32 41 41 46") },
  GIGACHAD: { body: `<path d="M6 64 Q8 50 22 49 L42 49 Q56 50 58 64 Z" fill="#8f97a3" stroke="#30353d" stroke-width="2.2"/>` + head("a", "#dfe3e8", "#878f9b", "#30353d", { d: "M15 12 Q32 2 49 12 L50 34 L44 50 L34 57 H30 L20 50 L14 34 Z" }) + `<path d="M13 20 Q14 3 33 3 Q50 4 51 20 Q42 11 32 12 Q22 11 13 20 Z" fill="#23272e"/>` + brow(18, 25, 28, 26, "#23272e") + brow(36, 26, 46, 25, "#23272e") + line("M20 30 h7 M37 30 h7", 2.6, "#23272e") + line("M32 29 l-3 9 h5", 2, "#5b636f") + line("M25 45 Q33 48 41 43", 2.8, "#23272e") + line("M17 37 L22 47 M47 37 L42 47", 1.8, "#5b636f") },
  MODS: { css: "hammer .8s", body: head("a", ...BLU) + brow(12, 18, 26, 24) + brow(52, 18, 38, 24) + eye(21, 30, 6, 1.6, 0, 3) + eye(43, 30, 6, -1.6, 0, 3) + line("M23 47 Q32 42 41 47") + `<g class="h"><path d="M44 62 L54 34" stroke="#8a5128" stroke-width="5" stroke-linecap="round"/><path d="M42 26 l20 7 -4 12 -20 -7 Z" fill="#49d68b" stroke="#115c36" stroke-width="2.2" stroke-linejoin="round"/></g>` },
  EZ: { body: head("a", ...GRN) + `<path d="M8 23 H56 L54 33 Q46 37 36 32 L32 29 L28 32 Q18 37 10 33 Z" fill="#17130f"/><path d="M14 26 l8 0 -5 5 Z M39 26 l8 0 -5 5 Z" fill="#fff" opacity=".45"/>` + line("M24 45 Q36 49 43 40") },
  monkaS: { css: "shake .18s", body: head("a", ...GRN) + eye(19, 26, 9.5, 0, 0, 2.4) + eye(45, 26, 9.5, 0, 0, 2.4) + line("M22 47 Q27 43 32 47 Q37 51 42 47") + `<g class="t">${tear(10, 8, 1.2)}${tear(54, 8, 1.2)}</g>` },
  Copium: { css: "breathe 2.4s", body: head("a", ...GRN) + eye(19, 23, 7, 0, 1.6, 3.2) + eye(45, 23, 7, 0, 1.6, 3.2) + `<path d="M18 38 Q32 28 46 38 L43 54 Q32 61 21 54 Z" fill="#aeb8c6" stroke="#475368" stroke-width="2.4"/><circle cx="32" cy="45" r="5" fill="#475368"/><path d="M46 44 Q60 46 60 62" fill="none" stroke="#6fd0ff" stroke-width="4"/>` },
  GG: { css: "pop 1.2s", body: `<defs><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe27a"/><stop offset="1" stop-color="#f08a24"/></linearGradient></defs><rect x="3" y="12" width="58" height="40" rx="11" fill="#1c2a4a" stroke="url(#a)" stroke-width="3.4"/><text x="32" y="43" text-anchor="middle" font-family="Bahnschrift,'Arial Black',Arial,sans-serif" font-weight="800" font-size="31" fill="url(#a)">GG</text>` },
};

const FRAMES = `@keyframes shake{0%,100%{transform:rotate(-3deg) translateY(0)}50%{transform:rotate(3deg) translateY(-1.6px)}}
@keyframes pop{0%,60%,100%{transform:scale(1)}30%{transform:scale(1.09)}}
@keyframes zoom{0%,100%{transform:scale(.95)}50%{transform:scale(1.05) rotate(2deg)}}
@keyframes sink{0%,100%{transform:translateY(0)}50%{transform:translateY(2px)}}
@keyframes bob{0%,100%{transform:translateY(-2px) rotate(-4deg)}50%{transform:translateY(2px) rotate(4deg)}}
@keyframes tilt{0%,100%{transform:rotate(-5deg)}50%{transform:rotate(5deg)}}
@keyframes rise{0%,100%{transform:translateY(1px)}50%{transform:translateY(-1.6px)}}
@keyframes nod{0%,100%{transform:translateY(-3px)}50%{transform:translateY(4px) scaleY(.96)}}
@keyframes nope{0%,100%{transform:translateX(-3px) rotate(-3deg)}50%{transform:translateX(3px) rotate(3deg)}}
@keyframes breathe{0%,100%{transform:scale(1)}50%{transform:scale(1.03,1.05)}}
@keyframes sweat{0%{opacity:0;transform:translateY(-2px)}30%{opacity:1}100%{opacity:0;transform:translateY(12px)}}
@keyframes clapl{0%,100%{transform:translateX(-4px)}50%{transform:translateX(3.4px)}}
@keyframes clapr{0%,100%{transform:translateX(4px)}50%{transform:translateX(-3.4px)}}
@keyframes hammer{0%,70%,100%{transform:rotate(0)}35%{transform:rotate(-34deg)}}`.replace(/\n/g, "");

/** "#still" at the end of the address stops all motion (the hub's "less motion") */
function svg(o) {
  const [name, time] = String(o.css || "").split(" ");
  const whole = name && !["none", "sweat", "hammer"].includes(name) ? `.m{animation:${name} ${time} ease-in-out infinite;transform-origin:32px 40px}` : "";
  const parts = `.t{animation:sweat ${name === "sweat" ? time : "1s"} linear infinite}.l{animation:clapl .3s ease-in-out infinite}.r{animation:clapr .3s ease-in-out infinite}.h{animation:hammer .8s ease-in infinite;transform-origin:46px 62px}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" id="still" viewBox="0 0 64 64" width="96" height="96">${MARK}<style>${FRAMES}${whole}${parts}svg:target *{animation:none!important}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style><g class="m">${o.body}</g></svg>`;
}

fs.mkdirSync(DIR, { recursive: true });
const list = {};
for (const [name, o] of Object.entries(EMOTES)) {
  const other = fs.readdirSync(DIR).find((f) => path.parse(f).name === name && /\.(webp|avif|gif|png|svg)$/i.test(f) && !(/\.svg$/i.test(f) && fs.readFileSync(path.join(DIR, f), "utf8").includes(MARK)));
  if (!other) fs.writeFileSync(path.join(DIR, name + ".svg"), svg(o) + "\n");
  list[name] = { file: other || name + ".svg", ...(o.aliases ? { aliases: o.aliases } : null) };
}
fs.writeFileSync(path.join(DIR, "emotes.json"), JSON.stringify({ v: 1, emotes: list }, null, 2) + "\n");
console.log(`${Object.keys(list).length} emotes in ${DIR}`);
if (process.argv[2])
  fs.writeFileSync(process.argv[2], `<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:20px;background:#18181b;color:#efeff1;font:14px system-ui;display:grid;grid-template-columns:repeat(8,1fr);gap:18px}figure{margin:0;text-align:center}.b{width:96px;height:96px}.s{height:26px;vertical-align:middle}</style>${Object.entries(list).map(([n, x]) => { const u = "data:image/svg+xml," + encodeURIComponent(fs.readFileSync(path.join(DIR, x.file), "utf8")); return `<figure><img class="b" src="${u}"><figcaption>${n} <img class="s" src="${u}"></figcaption></figure>`; }).join("")}`);
