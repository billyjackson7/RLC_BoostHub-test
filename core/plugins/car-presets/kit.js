"use strict";

/**
 * The club's colours on a car (setting "clubKit"), per team (issue 162). Rocket League's two teams are told apart by
 * colour, and the item mod code paints any colour on either: an orange club on the blue team looked like an opponent.
 * So a side wears the club's main colour only where it does not read as the other side's and is not too close to the
 * opponents'; else the club's second colour (the away colours), and when that is no better the side's own colour with
 * the club's as the accent. Pure functions; main.js asks them once for every place that shows the car.
 */

/** the setting "clubAway": auto = away colours only on a clash, main = always the main ones, away = the second first */
const MODES = ["auto", "main", "away"];

/** what a side wears when neither colour of the club will do, best first (Rocket League's own, then lighter, white, black) */
const SAFE = {
  blue: ["#2463c9", "#57b5f0", "#f2f2f0", "#161616"],
  orange: ["#e8761e", "#f3d33b", "#f2f2f0", "#161616"],
};
/** below this distance (CIE76) two cars are hard to tell apart on the pitch */
const CLOSE = 25;

const rgb = (/** @type {string} */ hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** "#abc" or "#aabbcc" -> "#aabbcc", else null */
function clean(/** @type {any} */ v) {
  const s = String(v || "").trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  return /^#[0-9a-f]{3}$/.test(s) ? "#" + [...s.slice(1)].map((c) => c + c).join("") : null;
}

/** the team a colour reads as: "orange" (red to amber, brown too), "blue" (cyan to indigo) or "" (either will do) */
function readsAs(/** @type {string} */ hex) {
  const [r, g, b] = rgb(hex);
  const max = Math.max(r, g, b);
  const chroma = max - Math.min(r, g, b);
  if (chroma < 0.2) return ""; // white, grey, black
  const hue = 60 * (max === r ? ((g - b) / chroma + 6) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4);
  if ((hue >= 340 || hue <= 48) && chroma >= 0.35) return "orange"; // paler: sand, rose
  return hue >= 180 && hue <= 260 ? "blue" : "";
}

function lab(/** @type {string} */ hex) {
  const [r, g, b] = rgb(hex).map((v) => (v > 0.04045 ? ((v + 0.055) / 1.055) ** 2.4 : v / 12.92));
  const f = (/** @type {number} */ v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** how far apart two colours look (0 = the same) */
function apart(/** @type {string} */ a, /** @type {string} */ b) {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * The club's colours on one side.
 * @param {{ primary: string, secondary: string }} club @param {"blue" | "orange"} side
 * @param {{ mode?: string, opp?: string | null }} [o] opp: the opponents' colour, when it is known
 * @returns {{ primary: string, secondary: string, away: boolean }} away: not the club's main colour
 */
function onSide(club, side, o = {}) {
  const main = { primary: club.primary, secondary: club.secondary, away: false };
  if (o.mode === "main") return main;
  const away = { primary: club.secondary, secondary: club.primary, away: true };
  const opp = clean(o.opp);
  const fits = (/** @type {{ primary: string }} */ x) => readsAs(x.primary) !== (side === "blue" ? "orange" : "blue") && (!opp || apart(x.primary, opp) >= CLOSE);
  const safe = SAFE[side].map((primary) => ({ primary, secondary: club.primary, away: true }));
  return [...(o.mode === "away" ? [away, main] : [main, away]), ...safe].find(fits) || main;
}

/**
 * The club's colours for both teams: the main ones, and what each side wears.
 * opp: the opponents' colour in the match it is for (they are orange in the hub's matches, the user is blue).
 * @param {any} club { name, primary, secondary } @param {{ mode?: string, opp?: string | null }} [o]
 */
function sides(club, o = {}) {
  return { ...club, blue: onSide(club, "blue", o), orange: onSide(club, "orange", { mode: o.mode }) };
}

module.exports = { MODES, clean, readsAs, apart, onSide, sides };
