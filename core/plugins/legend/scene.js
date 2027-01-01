"use strict";

/**
 * Your desk, drawn (pure): the weather outside is how you feel, the shelf holds the titles of this career, the sponsors'
 * things stand on the desk, and the last fan signs hang on the wall. One SVG as text, no pictures from anywhere.
 */
const esc = (x) => String(x == null ? "" : x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const cut = (x, n) => ((s) => (s.length > n ? s.slice(0, n - 1) + "…" : s))(String(x || ""));

/** how it looks outside: 0..100 of the mind and the last series (won or not) @returns {"sun"|"clouds"|"rain"|"storm"} */
function weather(mind, last) {
  const list = (last || []).slice(-5);
  const form = list.length ? (list.filter(Boolean).length / list.length - 0.5) * 40 : 0;
  const x = (Number.isFinite(Number(mind)) ? Number(mind) : 60) + form;
  return x >= 68 ? "sun" : x >= 46 ? "clouds" : x >= 26 ? "rain" : "storm";
}

const SKY = { sun: ["#7cc3f2", "#fbe3b0"], clouds: ["#6f8299", "#a9b7c6"], rain: ["#3c4a5e", "#5f7084"], storm: ["#1d2433", "#3a4358"] };
const cloud = (x, y, k, c) => `<g transform="translate(${x} ${y}) scale(${k})" fill="${c}"><ellipse cx="0" cy="0" rx="26" ry="12"/><ellipse cx="-12" cy="-8" rx="13" ry="11"/><ellipse cx="9" cy="-11" rx="16" ry="14"/></g>`;
function sky(kind) {
  const drops = (n, long) => Array.from({ length: n }, (_, i) => `<line x1="${60 + ((i * 37) % 170)}" y1="${52 + ((i * 53) % 96)}" x2="${55 + ((i * 37) % 170)}" y2="${52 + ((i * 53) % 96) + long}"/>`).join("");
  if (kind === "sun") return `<circle cx="196" cy="76" r="20" fill="#fff3c4"/><circle cx="196" cy="76" r="32" fill="#fff3c4" opacity=".3"/>${cloud(98, 92, 0.8, "#ffffffcc")}`;
  if (kind === "clouds") return cloud(100, 82, 1.1, "#dbe3ea") + cloud(180, 104, 1.3, "#c3cfd9") + cloud(204, 72, 0.7, "#e7edf2");
  const rain = `<g class="lg-rain" stroke="#b9d2ea" stroke-width="1.6" stroke-linecap="round" opacity=".75">${drops(kind === "rain" ? 26 : 44, kind === "rain" ? 11 : 16)}</g>`;
  const dark = kind === "rain" ? "#8795a5" : "#4b566b";
  return cloud(96, 70, 1.3, dark) + cloud(180, 66, 1.6, dark) + rain + (kind === "storm" ? `<path d="M150 74 l-12 26 h11 l-9 26 26 -34 h-12 l9 -18 z" fill="#ffe27a"/>` : "");
}
/** what a sponsor's kind of thing looks like on the desk; its brand stands on it */
const label = (x, y, s, c = "#fff", size = 9) => `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" font-weight="700" text-anchor="middle">${esc(cut(s, 14))}</text>`;
const THINGS = {
  can: (x, b) => `<rect x="${x - 11}" y="194" width="22" height="42" rx="4" fill="#e0483e"/><rect x="${x - 11}" y="194" width="22" height="6" rx="3" fill="#c9d2dc"/><text x="${x + 3}" y="233" fill="#fff" font-size="8" font-weight="700" transform="rotate(-90 ${x + 3} 233)">${esc(cut(b, 8))}</text>`,
  headset: (x, b) => `<path d="M${x - 20} 222 v-8 a20 20 0 0 1 40 0 v8" fill="none" stroke="#2c3546" stroke-width="6"/><rect x="${x - 27}" y="212" width="14" height="24" rx="6" fill="#4a5870"/><rect x="${x + 13}" y="212" width="14" height="24" rx="6" fill="#4a5870"/>${label(x, 190, b)}`,
  box: (x, b) => `<rect x="${x - 34}" y="204" width="68" height="32" rx="3" fill="#33507f"/><rect x="${x - 34}" y="204" width="68" height="7" rx="3" fill="#4b6ea8"/>${label(x, 226, b)}`,
};
const kindOf = (category) => (/fuel|energy|drink|food|nutri|snack/i.test(category) ? "can" : /audio|headset|sound/i.test(category) ? "headset" : "box");

/**
 * @param {{ name: string, nick?: string, kind: string, titles: number, sponsors: { brand: string, category: string }[], signs: string[] }} o
 */
function draw(o) {
  const [a, b] = SKY[o.kind] || SKY.clouds;
  const cups = Math.min(6, o.titles);
  const shelf = Array.from({ length: cups }, (_, i) => `<g transform="translate(${300 + i * 26} 78)"><path d="M-8 -20 h16 v7 a8 8 0 0 1 -16 0 z" fill="#f0c25a"/><rect x="-2" y="-6" width="4" height="5" fill="#d9a63c"/><rect x="-6" y="-2" width="12" height="4" rx="1" fill="#8b6a2a"/></g>`).join("");
  const more = o.titles > 6 ? `<text x="462" y="74" fill="#f0c25a" font-size="13" font-weight="800">+${o.titles - 6}</text>` : "";
  const signs = (o.signs || []).slice(0, 2).map((s, i) => `<g transform="translate(${336 + i * 134} ${112 + i * 5}) rotate(${i ? 3 : -3})"><rect x="-62" y="-14" width="124" height="30" rx="2" fill="${i ? "#ffd9d2" : "#f4efe2"}"/><text x="0" y="6" fill="#1b2233" font-size="${s.length > 17 ? 9 : 12}" font-weight="800" text-anchor="middle">${esc(cut(s, 24))}</text></g>`).join("");
  const spots = [92, 172, 492];
  const things = (o.sponsors || []).slice(0, 3).map((x, i) => THINGS[kindOf(x.category || "")](spots[i], x.brand)).join("");
  return `<svg viewBox="0 0 560 270" role="img" style="display:block;width:100%;height:auto;border-radius:8px" font-family="inherit">
<defs><linearGradient id="lgsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient><clipPath id="lgwin"><rect x="46" y="38" width="196" height="118" rx="4"/></clipPath></defs>
<rect width="560" height="270" fill="#232c3d"/><rect width="560" height="270" fill="${o.kind === "sun" ? "#ffdf9e" : "#7f9cc9"}" opacity="${o.kind === "sun" ? 0.1 : 0.04}"/>
<g clip-path="url(#lgwin)"><rect x="46" y="38" width="196" height="118" fill="url(#lgsky)"/>${sky(o.kind)}<path d="M46 156 v-22 h18 v-14 h22 v20 h16 v-32 h20 v26 h24 v-14 h18 v22 h26 v-28 h20 v18 h32 v24 z" fill="#131a28" opacity=".7"/></g>
<rect x="46" y="38" width="196" height="118" rx="4" fill="none" stroke="#d8dee8" stroke-width="6"/><path d="M144 38 v118" stroke="#d8dee8" stroke-width="4"/><rect x="38" y="156" width="212" height="8" rx="2" fill="#eef2f7"/>
<rect x="282" y="78" width="226" height="6" rx="2" fill="#7a5a3a"/>${shelf}${more}${signs}
<rect x="262" y="146" width="150" height="78" rx="5" fill="#0b101a" stroke="#4a5870" stroke-width="4"/><rect x="270" y="154" width="134" height="62" fill="#17315f"/>
<text x="337" y="184" fill="#fff" font-size="16" font-weight="800" text-anchor="middle">${esc(cut(o.name, 14))}</text><text x="337" y="203" fill="#f0c25a" font-size="10" font-weight="700" text-anchor="middle">${esc(cut(o.nick || "", 22))}</text>
<rect x="328" y="224" width="18" height="10" fill="#4a5870"/><rect x="306" y="232" width="62" height="5" rx="2" fill="#4a5870"/>
${things}<rect x="0" y="236" width="560" height="34" fill="#8a6746"/><rect x="0" y="236" width="560" height="5" fill="#a9825b"/>
</svg>`;
}
const api = { weather, draw, kindOf };
if (typeof module !== "undefined") module.exports = api;
if (typeof ctx === "object" && ctx) ctx.deskScene = api;
