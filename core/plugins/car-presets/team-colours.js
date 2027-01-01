"use strict";

/**
 * The colours of the two teams in a match (issue 162). Two rules, both pure (test/car-presets-team-colours.test.js):
 *
 *   pair()     the setting "Team colours: the clubs'": each team in its club's colour. The home club keeps its main
 *              colour, the away club takes its second one when the two look alike.
 *   kitSide()  "Wear my club's colours" among cars in Rocket League's colours: a club colour that does not say which
 *              team the car is on becomes the accent, and the car is painted in its team's blue or orange.
 *
 * "Alike" is measured as the eye sees it (OKLab), and also as people see it who cannot tell red, green or blue: two
 * colours are only apart when all of them see it.
 */

const { TEAM_DEFAULT, hexToRgb } = require("./model");

const SIDES = ["blue", "orange"];
const other = (side) => (side === "blue" ? "orange" : "blue");

/** two teams at least this far apart are told apart at a glance */
const APART = 0.2;
/** closer than this to the other team's own blue or orange: the car reads as one of theirs */
const MISTAKEN = 0.1;
/** less colour than this is black, grey or white */
const PALE = 0.045;

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** what people see who lack one kind of cone, on linear RGB (Machado, Oliveira and Fernandes 2009, full strength) */
const EYES = [
  null,
  [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
];

/** a colour as the eye takes it: [lightness, green to red, blue to yellow] */
function lab(hex, eye) {
  let c = hexToRgb(hex).map((v) => linear(v / 255));
  if (eye) c = [0, 3, 6].map((i) => Math.max(0, Math.min(1, eye[i] * c[0] + eye[i + 1] * c[1] + eye[i + 2] * c[2])));
  const [r, g, b] = c;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}

const gap = (a, b, eye) => {
  const x = lab(a, eye);
  const y = lab(b, eye);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
/** how far apart two colours are for whoever sees the least difference (0: the same; black to white: 1) */
const distance = (a, b) => Math.min(...EYES.map((eye) => gap(a, b, eye)));

/** the team a colour stands for: "blue" (turquoise to violet), "orange" (red to yellow), or null for anything else */
function family(hex) {
  const [, a, b] = lab(hex);
  if (Math.hypot(a, b) < PALE) return null;
  const hue = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return hue >= 170 && hue <= 310 ? "blue" : hue >= 345 || hue <= 115 ? "orange" : null;
}

/** a club's colours, checked: "#rrggbb" in small letters, the main one first */
const clean = (list) => (Array.isArray(list) ? list : []).filter((c) => typeof c === "string" && hexToRgb(c)).map((c) => c.toLowerCase());

/** an accent beside the main colour: the club's other one, unless it is the other team's main colour */
function accent(own, theirs, list) {
  const free = [...list, "#ffffff", "#101010"].filter((c) => c !== own);
  return free.find((c) => gap(c, theirs) >= MISTAKEN) || free[0];
}

/**
 * Both teams in their clubs' colours: { blue: { primary, secondary }, orange }, always told apart.
 * clubs: { blue: [main, second], orange: [main, second], home: "blue" | "orange" }
 */
function pair(clubs) {
  const home = clubs.home === "orange" ? "orange" : "blue";
  const lists = { blue: clean(clubs.blue), orange: clean(clubs.orange) };
  // a club's main colour, its second one, and what always works: the side's own
  const choice = (side, i) => (i === 2 ? TEAM_DEFAULT[side] : lists[side][i]);
  for (const [h, a] of [[0, 0], [0, 1], [1, 0], [1, 1], [0, 2], [2, 0], [1, 2], [2, 1], [2, 2]]) {
    const c = { [home]: choice(home, h), [other(home)]: choice(other(home), a) };
    if (!c.blue || !c.orange || distance(c.blue, c.orange) < APART) continue;
    if (SIDES.some((s) => gap(c[s], TEAM_DEFAULT[other(s)]) < MISTAKEN)) continue;
    // an orange team on blue against a blue one on orange: the goals and the boost would say the opposite of the cars
    if (family(c.blue) === "orange" && family(c.orange) === "blue") continue;
    return {
      blue: { primary: c.blue, secondary: accent(c.blue, c.orange, lists.blue) },
      orange: { primary: c.orange, secondary: accent(c.orange, c.blue, lists.orange) },
    };
  }
  return null;
}

/** does a colour say by itself that its car is on this team, among cars in Rocket League's colours? */
const reads = (hex, side) => family(hex) === side && distance(hex, TEAM_DEFAULT[other(side)]) >= APART;

/** a club's colours on a car of one team: { primary, secondary } */
function kitSide(colors, side) {
  const [main, second] = clean(colors);
  if (!main) return { primary: TEAM_DEFAULT[side], secondary: "#ffffff" };
  if (reads(main, side)) return { primary: main, secondary: second || "#ffffff" };
  if (second && reads(second, side)) return { primary: second, secondary: main };
  return { primary: TEAM_DEFAULT[side], secondary: main };
}
const kitSides = (colors) => ({ blue: kitSide(colors, "blue"), orange: kitSide(colors, "orange") });

/** a paint for both sides in the item mod code's numbers: { blue: { primary: [r, g, b], secondary }, orange } */
const paintOf = (sides) => {
  const side = (s) => ({ primary: hexToRgb(sides[s].primary), secondary: hexToRgb(sides[s].secondary) });
  return { blue: side("blue"), orange: side("orange") };
};

module.exports = { APART, distance, family, reads, pair, kitSide, kitSides, paintOf };
