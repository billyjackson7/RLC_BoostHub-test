"use strict";

/**
 * The picture of a stream bounty, drawn here (no file, nothing of the game): what has to be done, in the colour of its
 * tier, with how often on it. picture(bounty) -> element.
 */
const TIERS = [
  { a: "#8fa3bd", b: "#33435a", c: "#121a27", lit: "#dbe7f6" },
  { a: "#38b6ff", b: "#0b5d99", c: "#071a30", lit: "#c9efff" },
  { a: "#b86bff", b: "#5b21a8", c: "#1a0a35", lit: "#ecd8ff" },
  { a: "#ffbe3d", b: "#b35c07", c: "#2b1303", lit: "#fff0c2" },
];
let nr = 0;

/** a ball with its panels, r round x y */
const ball = (x, y, r, id) => {
  const seam = [0, 72, 144, 216, 288].map((d) => {
    const at = (deg, far) => `${(x + Math.sin((deg * Math.PI) / 180) * r * far).toFixed(1)} ${(y - Math.cos((deg * Math.PI) / 180) * r * far).toFixed(1)}`;
    return `<path d="M${at(d, 0.36)}L${at(d, 0.7)}L${at(d - 24, 0.96)}M${at(d, 0.7)}L${at(d + 24, 0.96)}M${at(d, 0.36)}L${at(d + 72, 0.36)}"/>`;
  });
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id}ball)"/><g fill="none" stroke="#33415a" stroke-width="${r * 0.07}" stroke-linejoin="round">${seam.join("")}</g><circle cx="${x}" cy="${y}" r="${r}" fill="url(#${id}shade)"/>`;
};
/** the goal: posts and net, w wide */
const net = (x, y, w, h, t) => {
  const lines = [];
  for (let i = 1; i < 9; i++) lines.push(`M${x + (w / 9) * i} ${y}V${y + h}`);
  for (let i = 1; i < 6; i++) lines.push(`M${x} ${y + (h / 6) * i}H${x + w}`);
  return `<path d="${lines.join("")}" stroke="${t.lit}" stroke-opacity=".28" stroke-width="1.2" fill="none"/><path d="M${x} ${y + h}V${y}H${x + w}V${y + h}" fill="none" stroke="${t.a}" stroke-width="9" stroke-opacity=".35"/><path d="M${x} ${y + h}V${y}H${x + w}V${y + h}" fill="none" stroke="${t.lit}" stroke-width="3.6" stroke-linejoin="round"/>`;
};
const star = (x, y, points, far, near, turn = 0) =>
  Array.from({ length: points * 2 }, (_, i) => {
    const a = (Math.PI * i) / points + turn;
    const r = (i % 2 ? near : far) * (i % 4 ? 1 : 1.16);
    return `${(x + Math.sin(a) * r).toFixed(1)},${(y - Math.cos(a) * r).toFixed(1)}`;
  }).join(" ");

/** what each kind of bounty shows: 160 x 120 */
const DRAW = {
  win_streak: (t, id) => `<path d="M80 6C94 26 122 34 122 68a42 40 0 0 1-84 0C38 50 50 44 52 28c8 5 11 10 12 16C72 34 78 22 80 6Z" fill="url(#${id}fire)"/>
    <path d="M57 38h46v16c0 17-9 28-23 28S57 71 57 54Z" fill="url(#${id}gold)"/><path d="M57 43H44c0 15 6 23 17 25M103 43h13c0 15-6 23-17 25" fill="none" stroke="url(#${id}gold)" stroke-width="5.5"/>
    <path d="M75 80h10v11H75zM62 91h36l4 11H58z" fill="url(#${id}gold)"/><path d="M64 42h7v16c0 8 2 13 5 17-8-4-12-11-12-21Z" fill="#fff" fill-opacity=".5"/>`,
  goals_streak: (t, id) => `${net(14, 14, 132, 84, t)}<path d="M4 118C30 104 50 88 74 70l18 18C64 102 36 112 4 118Z" fill="url(#${id}trail)"/>${ball(93, 58, 27, id)}`,
  shutout_streak: (t, id) => `${net(14, 14, 132, 84, t)}<path d="M80 18l36 12v26c0 24-15 39-36 48-21-9-36-24-36-48V30Z" fill="url(#${id}shield)" stroke="${t.lit}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M80 26v69c-17-8-28-20-28-39V36Z" fill="#fff" fill-opacity=".17"/><path d="M63 59l13 13 23-26" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>`,
  demos_streak: (t, id) => `<polygon points="${star(80, 56, 11, 56, 30, 0.1)}" fill="url(#${id}boom)"/><polygon points="${star(80, 56, 9, 35, 19, 0.3)}" fill="#ffe27a"/><polygon points="${star(80, 56, 8, 20, 11)}" fill="#fff"/>
    <g fill="#10131c" stroke="${t.a}" stroke-width="2"><circle cx="31" cy="27" r="11"/><circle cx="134" cy="84" r="12"/><path d="M116 14l22 5-8 15-20-6ZM20 82l25-6 5 13-24 9Z"/></g><g fill="${t.lit}"><circle cx="31" cy="27" r="4"/><circle cx="134" cy="84" r="4.4"/></g>`,
  saves_win: (t, id) => `${net(14, 14, 132, 84, t)}<path d="M24 100C40 60 120 60 136 100" fill="none" stroke="${t.a}" stroke-width="13" stroke-opacity=".4"/><path d="M24 100C40 60 120 60 136 100" fill="none" stroke="${t.lit}" stroke-width="5"/>
    ${ball(80, 44, 24, id)}<path d="M46 60l-11-8M114 60l11-8M52 40l-14-3M108 40l14-3" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`,
  dominant_streak: (t, id) => `<g stroke="${t.a}" stroke-opacity=".5" stroke-width="5">${[-60, -36, -12, 12, 36, 60].map((d) => `<path d="M80 62V-4" transform="rotate(${d} 80 74)"/>`).join("")}</g>
    <path d="M36 36l22 20 22-34 22 34 22-20-9 50H45Z" fill="url(#${id}gold)" stroke="#fff3c9" stroke-width="2.5" stroke-linejoin="round"/><path d="M45 90h70v11H45z" fill="url(#${id}gold)"/>
    <g fill="#ff5a52" stroke="#fff3c9" stroke-width="1.5"><circle cx="80" cy="72" r="7"/><circle cx="58" cy="75" r="4.6"/><circle cx="102" cy="75" r="4.6"/></g>`,
};

/** @param {any} b a bounty (model.js) */
function picture(b) {
  const t = TIERS[b.tier] || TIERS[0];
  const id = `lb${++nr}`;
  const lin = (name, stops, turn = "x1='0' y1='0' x2='0' y2='1'") => `<linearGradient id="${id}${name}" ${turn}>${stops.map(([at, c, o]) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${o == null ? 1 : o}"/>`).join("")}</linearGradient>`;
  const rad = (name, stops, extra = "") => `<radialGradient id="${id}${name}" ${extra}>${stops.map(([at, c, o]) => `<stop offset="${at}" stop-color="${c}" stop-opacity="${o == null ? 1 : o}"/>`).join("")}</radialGradient>`;
  const el = document.createElement("span");
  el.className = "lmp-art" + (b.unlocked ? "" : " shut");
  el.style.setProperty("--tone", t.a);
  el.innerHTML = `<svg viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
    ${rad("bg", [[0, t.b], [1, t.c]], 'cx=".5" cy=".4" r=".8"')}${lin("gold", [[0, "#fff1b8"], [0.45, "#ffc637"], [1, "#b06a06"]])}${lin("fire", [[0, "#ffd34d", 0.95], [0.5, "#ff6b1f", 0.95], [1, "#d11f3f", 0.5]])}
    ${lin("trail", [[0, t.a, 0], [1, t.lit, 0.95]], "x1='0' y1='1' x2='1' y2='0'")}${lin("shield", [[0, t.a], [1, t.b]])}${rad("boom", [[0, "#ffb52e"], [0.6, "#ff5a1f"], [1, "#c4173a"]])}
    ${rad("ball", [[0, "#ffffff"], [0.6, "#c3cede"], [1, "#74839c"]], 'cx=".36" cy=".3" r=".8"')}${rad("shade", [[0.55, "#000", 0], [1, "#000", 0.45]], 'cx=".4" cy=".35" r=".75"')}</defs>
    <rect width="160" height="120" fill="url(#${id}bg)"/><path d="M0 120L56 0h26L26 120ZM92 120L148 0h12v24L118 120Z" fill="#fff" fill-opacity=".05"/>${(DRAW[b.metric] || DRAW.win_streak)(t, id)}</svg>`;
  const often = document.createElement("b");
  often.textContent = `×${b.target}`;
  const tier = document.createElement("i");
  tier.textContent = b.tier === 3 ? "VIP" : `T${b.tier + 1}`;
  el.append(often, tier);
  return el;
}

module.exports = { picture, KINDS: Object.keys(DRAW) };
if (typeof ctx === "object" && ctx) ctx.bountyArt = module.exports; // for ui.js, in the window
