// The free designs: each says what is on the car's sides, from above, in front and at the back, and what of it moves.
// Drawn once with the nose to the right; the left side is the same turned round, only words stay readable.
import { c, rng, f, path, line, circle, group, brush, lerp, fade, inside, blossom, petals, branch, curl, cloud, seigaiha, wave, serpent, dragonHead, talon, spline, poly, mode } from "./kit.mjs";

const BOTH = [23, 4284]; // Octane, Fennec
const box = (colour, track) => `<rect x="-70" y="-10" width="220" height="120" fill="${c(colour, track)}"/>`;
const FONT = { sans: "Inter Display, Inter", cjk: "WenQuanYi Zen Hei" };
/** words, their middle at x/y; flip: the left side, which is turned round */
export const word = (flip, x, y, text, size, fill, { font = "sans", weight = 900, turn = 0, slant = 0, space = 0, more = "", track = 0 } = {}) =>
  `<g transform="translate(${x} ${y}) scale(${flip ? -1 : 1} 1) rotate(${turn}) skewX(${slant})"><text text-anchor="middle" font-family="${FONT[font]}" font-weight="${weight}" font-size="${size}" letter-spacing="${space}" fill="${c(fill, track)}" ${mode.mask ? "" : more}>${text}</text></g>`;
/** on the bonnet or the roof, to be read from in front of the car */
const onTop = (x, y, text, size, fill, o = {}) => word(false, x, y, text, size, fill, { ...o, turn: -90 });
const stripes = (x0, y0, x1, y1, step, lean, colour, k = 0.5) => {
  let d = "";
  for (let x = x0 - Math.abs(y1 - y0) * Math.abs(lean); x < x1 + Math.abs(y1 - y0) * Math.abs(lean); x += step) d += `M${f(x)} ${y1}L${f(x + (y1 - y0) * lean)} ${y0}h${f(step * k)}L${f(x + step * k)} ${y1}Z`;
  return inside(`<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>`, path(d, c(colour)));
};
const band = (pts, colour, track) => path(poly(pts) + "Z", c(colour, track));
const mirrorTop = (inner) => inner + `<g transform="translate(0 86) scale(1 -1)">${inner}</g>`;

// ------------------------------------------------------------------ 1. Neon Rain

function hair(x, y, l, n, seed, spread, sway) {
  const R = rng(seed), tones = ["#ff2f8e", "#25d3ee", "#7a4bff", "#38a5ff", "#ff5aa8"];
  let s = "";
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), y0 = y + (k - 0.5) * 11, y1 = y + (k - 0.5) * spread, a = sway * (0.6 + 0.6 * R());
    s += brush([[x, y0], [x - l * 0.25, lerp(y0, y1, 0.35) - a], [x - l * 0.55, lerp(y0, y1, 0.7) + a * 0.8], [x - l * 0.8, y1 - a * 0.5], [x - l * lerp(0.9, 1.08, R()), y1 + a * 0.3]], (t) => (0.34 + 0.5 * R() * 0.3) * Math.sin(Math.PI * Math.min(0.97, t * 0.9 + 0.08)) + 0.06, c(tones[i % 5], 1), 40);
  }
  return s;
}
function face() {
  const ink = c("#0b0a12"), pink = c("#ff2f7d"), hot = c("#ff6fae"), cyan = c("#4fe3f5"), white = c("#eafcff");
  const head = "M-7.500 -9C-8.500 -3 -8.200 2.500 -5.600 6.800C-3.800 9.600 -1.500 11.900 0.600 12.100C3.400 12 6 9.200 7.300 5.600C8.900 1.200 8.900 -5 7.800 -9.500C5 -14.500 -4.500 -14.500 -7.500 -9Z";
  let s = path("M-4 7L-5.500 18L6 18L4.300 8Z", c("#b3134f")) + path("M-4 7C-1 12 2 12 4.300 8L5 13C1 15 -3 13 -4.600 11Z", ink);
  s += path(head, pink, ink, 0.35);
  // the light from the right, hard edged
  s += inside(path(head, "#fff"), path("M9 -14L3.600 -10C4.400 -6 3.200 -3.600 3.800 -1.500C4.600 0.500 5.200 1.600 4 3C5 4.600 3.600 6 3.400 8C2.800 10 1.500 11.500 0.500 13H10Z", cyan) + path("M-9 -14C-6.800 -9 -7.300 -2 -5.800 2.500C-4.800 6 -2.600 9 0 13H-10Z", c("#a80f4c")) + path("M-1.300 -1C-1.800 1.200 -2.600 2.600 -2.200 3.700C-1.300 4.700 0.300 4.600 1.400 4C0.600 3.400 0.400 1.500 0.800 -1.500Z", hot));
  // the eyes: lids, lashes, light in them
  const eye = path("M-2.900 0C-1.500 -1.900 1.400 -2 3.100 -0.200C1.800 1.100 -1.300 1.300 -2.900 0Z", white, ink, 0.22) + circle(0.35, -0.35, 1.25, c("#1b7fd6")) + circle(0.4, -0.35, 0.62, ink) + circle(0.85, -0.85, 0.32, white) + path("M-3.300 0.200C-1.700 -2.500 1.600 -2.700 3.500 -0.200L4.700 -1.100L3.600 0.300C1.700 -1.500 -1.500 -1.500 -3.300 0.200Z", ink) + line("M-2.200 0.900C-0.800 1.500 1 1.400 2.200 0.800", ink, 0.18) + line("M-2.600 -2.300C-1 -3.500 1.300 -3.600 3 -2.500", ink, 0.2);
  s += group(4.4, -2.2, 0.8, 4, eye) + group(-3.6, -2, 0.86, -3, eye, -1);
  s += path("M-7 -5.600C-5.500 -7.300 -2.800 -7.300 -1 -5.900L-1.200 -5.200C-3 -6.300 -5.300 -6.300 -7 -5.600ZM2.200 -6C3.900 -7.400 6.300 -7.300 7.700 -5.800C6 -6.400 4 -6.300 2.300 -5.300Z", ink);
  s += line("M0.600 3.900C1.300 4.300 2 4.200 2.600 3.600M-0.900 4.200C-0.600 4.500 -0.200 4.600 0.100 4.500", ink, 0.26);
  // the lips
  s += path("M-2.300 7.200C-1.300 6.300 -0.200 6 0.500 6.500C1.200 6 2.500 6.300 3.500 7.200C2.500 8.900 -0.800 9.200 -2.300 7.200Z", c("#c40d3f"), ink, 0.18) + line("M-2.300 7.200C-0.800 7.500 0 7.200 0.500 7.400C1.200 7.200 2.200 7.500 3.500 7.200", ink, 0.24) + line("M-0.100 8.300C0.600 8.500 1.200 8.400 1.700 8.200", hot, 0.22);
  // the fringe over one eye
  s += path("M-9.500 -8C-9 -16 4 -18 9.500 -9.500C10 -6 9.600 -2 9 1C8.600 -3 7.800 -6.500 5.600 -9C5.600 -7.500 5 -6.400 4.300 -5.400C4.300 -7.500 3.600 -9 2.600 -10.200C1 -6 -1.600 -1.500 -4.600 4.800C-4.600 1.500 -4.300 -0.500 -4 -2.500C-5.600 1.800 -6.600 6 -6.400 11C-8.600 6 -9.600 -1 -9.500 -8Z", ink);
  s += line("M-8.500 -7C-7 -12 1 -14.500 6.500 -10.500M-7.800 -3C-6.500 -8.500 -2 -11.500 2 -11.700M-7.300 2C-6.500 -4 -3.300 -8.500 0.800 -10.500", c("#ff4d9d", 2), 0.4) + line("M-8.900 -4C-8 -10 -3 -14.200 3.500 -13.300", c("#46dcf2", 2), 0.35);
  return s;
}
const rainLines = (seed, n, x0, y0, x1, y1) => {
  const R = rng(seed);
  let a = "", b = "";
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, R()), y = lerp(y0, y1, R()), l = lerp(3, 11, R());
    const d = `M${f(x)} ${f(y)}l${f(-l * 0.35)} ${f(l)}`;
    if (i % 2) a += d;
    else b += d;
  }
  return line(a, c("#ff2f8e", 2), 0.28) + line(b, c("#36dff4", 2), 0.22);
};
const circuit = (x, y, w, colour, k) => line(`M${x} ${y}h${w * 0.3}l${3 * k} ${3 * k}h${w * 0.25}l${2 * k} ${-2 * k}h${w * 0.3}M${x + 4} ${y + 1.6 * k}h${w * 0.3 - 5}l${3 * k} ${3 * k}h${w * 0.2}`, c(colour, 2), 0.5);
const neon = {
  key: "neon-rain", name: "Neon Rain", bodies: BOTH,
  tracks: [
    { fx: "shift", speed: 100, scale: 70, strength: 85, dir: "back", colours: ["#ff2f8e", "#7a4bff", "#22d9f0"] },
    { fx: "pulse", speed: 70, strength: 60, colours: ["#ffffff"] },
  ],
  side(flip) {
    const [g, d] = fade([[0, "#141225"], [0.55, "#0d0c16"], [1, "#17131f"]]);
    let s = d + box("#0f0e19") + `<rect x="-66" width="146" height="62" fill="${mode.mask ? "#000" : g}"/>`;
    // torn white paper behind her, with halftone dots
    s += path("M-66 21L-34 24L-26 20L-12 26L4 22L15 27L34 24L40 31L30 35L39 40L22 43L31 49L14 50L8 57L-8 54L-16 62H-66Z", c("#dff3f8"));
    let dots = "";
    for (let i = 0; i < 46; i++) for (let j = 0; j < 15; j++) dots += circle(-62 + i * 2.1 + (j % 2), 24 + j * 2.1, 0.78 * Math.max(0.12, 1 - Math.abs(i - 6) / 30), c("#7fd4ea"));
    s += inside(path("M-66 21L-34 24L-26 20L-12 26L4 22L15 27L34 24L40 31L30 35L39 40L22 43L31 49L14 50L8 57L-8 54L-16 62H-66Z", "#fff"), dots);
    s += path("M-66 27C-40 20 -18 24 2 30L10 56C-14 60 -40 62 -66 58Z", c("#0d0c16"));
    s += hair(8, 40, 74, 34, 5, 40, 6) + group(9, 42.5, 1.02, 6, face());
    s += rainLines(8, 60, 22, 20, 78, 60) + circuit(33, 33, 36, "#ff2f8e", 1) + circuit(28, 52, 40, "#25d3ee", -1);
    s += path("M40 24L78 27V29L41 26.500Z", c("#e9fbff"));
    return s + word(flip, 32, 54.5, "NEON RAIN", 3.2, "#dff8ff", { space: 0.8 }) + word(flip, 27, 35, "雨", 8, "#0d0c16", { font: "cjk" });
  },
  top() {
    let s = box("#0f0e19") + mirrorTop(path("M80 20L50 24L36 18L20 24L6 20L-20 26L-66 18V6L80 2Z", c("#dff3f8")) + path("M80 14L48 19L30 13L8 17L-24 21L-66 12V0H80Z", c("#0d0c16")) + circuit(24, 28, 44, "#ff2f8e", 1) + circuit(28, 24, 40, "#25d3ee", 1) + line("M-40 30H-6l5 5H14M-36 33H-8l5 5H10", c("#25d3ee", 2), 0.5));
    return s + rainLines(4, 90, -60, 2, 76, 84) + onTop(47, 43, "雨", 14, "#e9fbff", { font: "cjk", track: 2 }) + onTop(54, 43, "NEON RAIN", 4.2, "#ff2f8e", { space: 0.8, track: 2 }) + line("M-60 38H-46M-60 48H-46", c("#ff2f8e", 1), 1.2);
  },
  ends: (front) => box("#0f0e19") + line("M0 30H30l4 4H52l4 -4H86M0 33H28l5 5H53l5 -5H86", c(front ? "#25d3ee" : "#ff2f8e", 2), 0.6),
};

// ------------------------------------------------------------------ 2. Vector Orange

const cross = (x, y, r = 1.6) => line(`M${x - r} ${y}h${2 * r}M${x} ${y - r}v${2 * r}`, c("#2a2d33"), 0.26);
const vector = {
  key: "vector", name: "Vector", bodies: BOTH, tracks: [],
  side(flip) {
    let s = box("#f3f4f5");
    s += band([[-66, 20], [-30, 24], [-16, 34], [-23, 62], [-66, 62]], "#f0641e") + band([[-30, 24], [-27, 24], [-13, 34.4], [-20, 62], [-23, 62], [-16, 34]], "#24272d");
    s += band([[-6, 38], [40, 34], [52, 38.5], [47, 44], [22, 45.5], [14, 53], [-11, 55]], "#f0641e") + band([[50, 32.500], [62, 31.500], [80, 40], [80, 45], [62, 37.500], [56, 39.500]], "#24272d");
    s += band([[17, 55], [24, 48.500], [58, 46], [54, 50], [30, 52]], "#24272d") + band([[60, 47], [80, 50], [80, 54], [57, 51]], "#f0641e");
    for (const [x, y, h] of [[-3, 30, 9], [1.6, 30, 9], [6.200, 30, 9]]) s += band([[x, y + h], [x + 2.800, y], [x + 5, y], [x + 2.200, y + h]], "#24272d");
    s += stripes(24, 36.500, 38, 40.500, 2, 0.5, "#fff") + stripes(-60, 48, -28, 52, 2.6, 0.5, "#24272d") + stripes(-52, 28, -36, 31, 2, 0.5, "#fff");
    s += line("M44 28H66l3 3M-12 58H10l3 -3H30M18 31H36", c("#24272d"), 0.34) + cross(15, 32) + cross(41, 48) + cross(70, 34) + cross(-5, 58) + cross(33, 57);
    s += `<rect x="24" y="54.600" width="3" height="3" fill="${c("#f0641e")}"/><rect x="28" y="54.600" width="3" height="3" fill="${c("#24272d")}"/>`;
    return s + word(flip, -36, 41, "23", 13, "#fff", { slant: -12 }) + word(flip, 2.6, 51, "VECTOR", 4.8, "#fff", { slant: -12, space: 0.5 }) + word(flip, 34, 43, "BH//01", 2.4, "#24272d", { weight: 700 }) + word(flip, 62, 43.8, "BOOSTHUB", 2, "#24272d", { weight: 800, space: 0.3 });
  },
  top() {
    let s = box("#f3f4f5");
    s += mirrorTop(band([[80, 20], [56, 26], [34, 14], [20, 17], [20, 11], [36, 8], [58, 20], [80, 13]], "#f0641e") + band([[78, 24], [57, 29.500], [40, 20], [40, 17.500], [57, 26.500], [78, 21]], "#24272d") + band([[16, 27], [-32, 23], [-32, 32], [16, 33]], "#f0641e") + band([[16, 34.500], [-32, 33.500], [-32, 36], [16, 36.500]], "#24272d") + band([[-66, 0], [-40, 0], [-46, 22], [-66, 22]], "#f0641e") + stripes(-60, 24, -46, 34, 3, 0.4, "#24272d") + band([[60, 0], [46, 0], [40, 12], [52, 12]], "#f0641e") + band([[43, 0], [40, 0], [34, 12], [37, 12]], "#24272d") + cross(48, 37) + cross(26, 23) + line("M26 32H40l4 4M62 34H72", c("#24272d"), 0.34));
    s += band([[74, 43], [64, 34], [60, 34], [69, 43], [60, 52], [64, 52]], "#24272d") + band([[67, 43], [58, 35], [52, 35], [60, 43], [52, 51], [58, 51]], "#f0641e");
    return s + onTop(41, 43, "23", 12, "#24272d", { slant: -10 }) + onTop(45.5, 43, "VECTOR", 2.8, "#f0641e", { space: 0.4 }) + onTop(-8, 43, "BH", 7, "#24272d", { slant: -10 }) + band([[-60, 36], [-46, 36], [-46, 50], [-60, 50]], "#f0641e");
  },
  ends: () => box("#f3f4f5") + stripes(14, 50, 72, 62, 9, 0, "#24272d", 0.33) + stripes(17, 50, 75, 62, 9, 0, "#f0641e", 0.33) + band([[0, 26], [86, 26], [86, 30], [0, 30]], "#f0641e"),
};

// ------------------------------------------------------------------ 3. Raijin (ink and paper)

const inkWash = (seed, x0, y0, x1, y1, n, colour, wide) => {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, R()), y = lerp(y0, y1, i / n), l = lerp(16, 40, R()), a = lerp(1, 5, R());
    s += brush([[x, y], [x + l * 0.3, y - a], [x + l * 0.6, y + a * 0.8], [x + l, y - a * 0.4]], (t) => wide * lerp(0.4, 1.3, R()) * Math.sin(Math.PI * Math.min(0.98, t + 0.03)), c(colour), 26);
  }
  return s;
};
const drum = (x, y, r) => {
  let s = circle(x, y, r, c("#e9dcbf"), `stroke="${c("#15120f")}" stroke-width=".6"`) + circle(x, y, r * 0.8, c("#b3182a"), `stroke="${c("#15120f")}" stroke-width=".3"`);
  for (let i = 0; i < 3; i++) s += group(x, y, r / 10, i * 120, path("M0 -0.600C3.500 -1.600 5.600 -4 4.600 -6.500C3.600 -8 0.800 -7.400 0.600 -5.300C0.700 -4.100 2 -3.900 2.500 -4.700C3 -2.900 1.500 -1.400 0 -0.600Z", c("#e9dcbf")));
  return s;
};
const raijin = {
  key: "raijin", name: "Raijin", bodies: BOTH, tracks: [],
  side(flip) {
    const ink = "#15120f", paper = "#e9dcbf", red = "#b3182a";
    let s = box(red) + inside(`<rect x="-66" y="-2" width="60" height="66"/>`, circleRows(red, "#8d1020"));
    // panels of a picture story, cut by torn ink
    s += path("M-20 24L48 20L80 26V62H-30Z", c(paper));
    const panel = (d, inner) => inside(path(d, "#fff"), inner) + line(d, c(ink), 0.7);
    s += panel("M-14 27L9 25L5 60L-20 62Z", box("#efe5cd") + speed(-6, 44, 60, 5, ink) + group(-5, 46, 1.02, 0, oni({ skin: "#efe5cd", ink, deep: ink, eye: red, w: 0.32 })));
    s += panel("M11 25L36 23L33 41L9 42Z", box("#efe5cd") + seigaiha(8, 36, 40, 44, 3, ink, 0.28, "#efe5cd") + cloud(20, 32, 0.62, ink, 0.4, 0, "#efe5cd") + bolt(30, 23, 1, red, ink));
    s += panel("M8.500 44L33 43L30 62H6Z", box(ink) + drum(18, 52.500, 7.4) + inkWash(6, 2, 45, 26, 62, 8, "#6d6350", 0.3));
    s += wave([[80, 62], [66, 58], [52, 46], [44, 33], [32, 27], [24, 32]], [[60, 66], [50, 62], [43, 52], [38, 42], [32, 36], [24.500, 33]], { deep: ink, ink, mid: "#2b2620", light: "#3b352c", white: "#efe5cd" }, { seed: 9, size: 4.2, bend: -1, claws: 20 });
    s += inkWash(3, 40, 34, 78, 60, 16, ink, 1.1) + inkWash(12, 44, 30, 78, 60, 10, "#efe5cd", 0.35);
    s += brush([[-66, 60], [-44, 50], [-30, 54], [-14, 60], [6, 57]], (t) => 3.4 * Math.sin(Math.PI * t), c(ink)) + inkWash(5, -62, 50, -24, 62, 9, ink, 0.9);
    return s + word(flip, -34, 42, "雷神", 13, "#f5ecd8", { font: "cjk", more: 'filter="url(#rough)"' }) + word(flip, -34, 47, "RAIJIN", 3.2, "#f5ecd8", { space: 1.1 });
  },
  top() {
    const ink = "#15120f", red = "#b3182a";
    let s = box(red) + inside(`<rect x="-66" y="-2" width="88" height="92"/>`, circleRows(red, "#8d1020", 92));
    s += path("M18 0L26 12L20 24L28 34L22 46L29 58L20 70L26 86H80V0Z", c("#e9dcbf")) + inkWash(7, 24, 2, 74, 84, 46, ink, 1.0) + inkWash(17, 22, 2, 74, 84, 24, "#e9dcbf", 0.35);
    s += circle(52, 43, 13, c("#e9dcbf")) + circle(52, 43, 13, "none", `stroke="${c(ink)}" stroke-width="1.1" stroke-dasharray="62 3 13 3"`) + onTop(56.700, 43, "雷", 15, ink, { font: "cjk", more: 'filter="url(#rough)"' });
    return s + brush([[14, 43], [-4, 40], [-18, 46], [-34, 42]], (t) => 2.6 * Math.sin(Math.PI * t), c("#f5ecd8")) + brush([[10, 50], [-10, 47], [-30, 50]], (t) => 0.9 * Math.sin(Math.PI * t), c("#f5ecd8")) + line("M-60 30H-46M-60 56H-46", c("#f5ecd8"), 1);
  },
  ends: () => box("#b3182a") + inkWash(3, 0, 34, 70, 60, 10, "#15120f", 0.9),
};
function circleRows(back, colour, h = 66) {
  let s = `<rect x="-66" y="-4" width="100" height="${h + 6}" fill="${c(back)}"/>`;
  for (const [x, y] of [[-58, 8], [-30, 30], [-60, 48], [-22, 60], [4, 14], [-34, 74], [8, 70]]) for (let r = 1.5; r < 17; r += 1.5) s += `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${c(colour)}" stroke-width=".5"/>`;
  return s;
}
function speed(x, y, n, r, colour) {
  const R = rng(n);
  let d = "";
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.283 + R() * 0.05, l = r + 7 + R() * 7;
    d += `M${f(x + Math.cos(a) * l)} ${f(y + Math.sin(a) * l)}L${f(x + Math.cos(a - 0.014) * 60)} ${f(y + Math.sin(a - 0.014) * 60)}L${f(x + Math.cos(a + 0.014) * 60)} ${f(y + Math.sin(a + 0.014) * 60)}Z`;
  }
  return path(d, c(colour));
}
const bolt = (x, y, s, colour, ink) => group(x, y, s, 0, path("M2 -2L-5 8L-1 7.500L-6 19L4 5.500L0 6L5 -2Z", c(colour), c(ink), 0.4));

// ------------------------------------------------------------------ the mask of a demon, 20 high

function oni({ skin, ink, deep, eye, w = 0.35, track = 0, glow = 0, horn = skin }) {
  const I = c(ink), S = c(skin);
  const half =
    path("M2.400 -7.500C3.600 -11 6.600 -12.500 7.400 -17C9.800 -13.500 9.400 -9 6.600 -5.600Z", c(horn), I, w) + line("M4.100 -9.200L7.600 -7.300M5.500 -11.200L8.400 -9.800M6.700 -13.500L8.700 -12.700", I, w * 0.8) +
    path("M0 -8.500C3.500 -9 7.600 -7 8.400 -3.200C10.200 -4.600 11.300 -4.600 12 -3.600C12 -0.600 10.300 1.600 8.200 2.200C8 6 6 9.600 3.200 11.400C2 12.200 0.800 12.400 0 12.400Z", S, I, w);
  const inner =
    // brow, eye
    path("M0.900 -3.600C2.300 -4.600 5 -6.300 8 -5.400C7 -4.600 6.800 -4 6.900 -3C5 -3.900 3 -3 1.300 -1.900Z", I) + path("M1.900 -1.600C3.300 -2.700 5.700 -2.900 7 -1.700C6.200 -0.200 3.500 0.300 1.900 -1.600Z", c(eye, glow), I, w) + circle(4.300, -1.500, 0.62, I) +
    // nose, cheek
    path("M0 -1C0.800 -0.600 1 0.800 2.300 1.700C2.900 2.500 2.200 3.400 1.300 3.100C0.900 3.600 0.300 3.700 0 3.700Z", c(deep), I, w) + line("M2.900 0.700C4.500 1 6.300 0.600 7.500 -0.600M3.100 2C5 2.900 6.600 2.200 7.600 1.100M1 -5.600C2.500 -6.800 4.500 -7.500 6.300 -7M0.700 -7C1.900 -7.900 3.300 -8.200 4.700 -8", I, w * 0.8) +
    // the mouth: dark, with teeth and tusks
    path("M0 4.600C2.300 4.300 4.600 4.300 6.700 3C7 5 6 8 4 9.200C2.600 10 1 10 0 10Z", c(deep), I, w) + path("M0 4.700C1 4.600 1.500 4.600 1.500 4.600L1.300 5.900C0.900 6.100 0.300 6.100 0 6ZM1.700 4.600L3 4.500L2.700 5.800L1.900 5.900ZM0 9.800V8.700C0.500 8.600 1 8.700 1.300 8.800L1.300 9.900ZM1.500 9.800L1.600 8.800L2.600 8.600L2.800 9.500Z", c("#f7f2e4"), I, w * 0.5) + path("M3.200 4.400L5 4.100C4.900 5.800 4.500 7 3.700 7.900C3.300 6.700 3.100 5.600 3.200 4.400ZM3.300 9.300L4.700 8.500C4.600 7.400 4.300 6.600 3.700 6C3.200 7 3.100 8.100 3.300 9.300Z", c("#f7f2e4"), I, w * 0.7) +
    line("M7.400 3.600C7.400 5.800 6.500 8 5 9.500M10.900 -3C10.600 -1.300 9.700 0 8.700 0.600M0.900 11.200C1.800 11.200 2.600 10.900 3.200 10.500", I, w * 0.8);
  return `<g>${half}${inner}</g><g transform="scale(-1 1)">${half}${inner}</g>` + path("M0 -6.600C0.700 -5.600 0.700 -4.300 0 -3.300C-0.700 -4.300 -0.700 -5.600 0 -6.600Z", c(eye, glow), I, w * 0.8);
}

// ------------------------------------------------------------------ 4. Petalfall (the hummingbird)

function hummingbird() {
  const ink = c("#4a2d63");
  const feathers = (n, a0, a1, l0, l1, tones, wide, track) => {
    let s = "";
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1), a = lerp(a0, a1, k), l = lerp(l0, l1, Math.sin(k * 2.3 + 0.35)), x = Math.cos(a) * l, y = Math.sin(a) * l, w = wide * lerp(1.15, 0.8, k);
      const nx = -Math.sin(a) * w, ny = Math.cos(a) * w, [g, d] = fade([[0, tones[0]], [0.5, tones[1]], [1, tones[2]]], (a * 180) / Math.PI, track);
      s += d + path(`M0 0C${f(x * 0.35 + nx * 1.3)} ${f(y * 0.35 + ny * 1.3)} ${f(x * 0.85 + nx * 1.5)} ${f(y * 0.85 + ny * 1.5)} ${f(x)} ${f(y)}C${f(x * 0.9 - nx * 1.2)} ${f(y * 0.9 - ny * 1.2)} ${f(x * 0.4 - nx)} ${f(y * 0.4 - ny)} 0 0Z`, g, ink, 0.16) + line(`M${f(x * 0.25)} ${f(y * 0.25)}Q${f(x * 0.6 + nx * 0.3)} ${f(y * 0.6 + ny * 0.3)} ${f(x * 0.96)} ${f(y * 0.96)}`, ink, 0.12, 'opacity=".6"');
    }
    return s;
  };
  const wing = (dim) => feathers(11, -2.95, -1.75, 15, 27, dim ? ["#a58fd8", "#8fb7dc", "#9fdcdc"] : ["#8a54c8", "#5c8fd6", "#3fc3c6"], 1.5, 1) + feathers(9, -2.95, -1.7, 9, 16.500, dim ? ["#c9a5e2", "#b1a5e2", "#a5c9e6"] : ["#d14bb8", "#9a5ad0", "#6d8fe0"], 1.35, 1) + feathers(7, -2.9, -1.6, 4.500, 8.500, ["#ef62bf", "#d14bb8", "#a95ad0"], 1.1, 1);
  const body = "M12.500 -5.500C15.500 -7.500 19.500 -7 20.800 -4C21.400 -2 20.400 0.400 18.600 2C16.500 6.500 11 11 3.500 12.600C-1 13.500 -5.500 14.800 -8.500 17.500C-7.500 12.500 -3 5.500 2.500 1C6 -2 9.500 -3.500 12.500 -5.500Z";
  const [g, d] = fade([[0, "#3c5fc4"], [0.3, "#2fb3a8"], [0.55, "#f2c14e"], [0.75, "#f07c6c"], [1, "#d433a8"]], -28, 1);
  let s = group(3, 1, 1, 24, wing(true), -1).replace("<g", '<g opacity=".9"');
  s += group(-6.500, 14.500, 1, 0, feathers(7, 2.2, 2.95, 13, 19, ["#7a4bc8", "#4a63cf", "#2f9fc6"], 1.25, 1));
  s += d + path(body, g, ink, 0.24);
  // little feathers, row by row
  let rows = "";
  for (let i = 0; i < 13; i++) for (let j = 0; j < 7; j++) rows += `M${f(16.500 - i * 1.7 + j * 0.55)} ${f(-3.8 + i * 1.02 + j * 1.45)}q-1.100 .2 -1.300 1.250`;
  s += inside(path(body, "#fff"), line(rows, ink, 0.13, 'opacity=".55"') + path("M12 -6C15.500 -9 22 -7.500 21.500 -3.500C19 -2.600 15.500 -3.200 12.500 -1.500C10 -0.200 7.500 0 6 1.500C7.500 -1.500 9.500 -4 12 -6Z", c("#d92fb0", 1)) + path("M19.800 -1.800C18.600 1.600 15.500 3.500 12.500 4.400C14.800 1.600 16.500 -0.600 19.800 -1.800Z", c("#ff62c4", 1)));
  s += path("M20.600 -5C27 -6.200 34 -6.200 42 -4.400C34 -4.900 27.500 -4.200 20.900 -3Z", c("#234c5c"), ink, 0.14) + circle(17.700, -4.200, 0.95, c("#1d1026")) + circle(18, -4.500, 0.32, c("#fff")) + line("M16.300 -4.600C16.800 -5.600 18.500 -5.700 19.200 -4.500", c("#f7d9f0"), 0.2);
  s += group(6, 1.500, 1, 0, wing(false));
  return s + line("M3 12.600L3.600 14.600M4.700 12.400L5.600 14.300", ink, 0.35);
}
const SAKURA = ["#ffc4d2", "#f0809f", "#b8455f", "#c9607c"];
const petalfall = {
  key: "petalfall", name: "Petalfall", bodies: BOTH,
  tracks: [
    { fx: "shine", speed: 60, scale: 140, strength: 60, dir: "back", colours: ["#d9fff6"] },
    { fx: "stars", speed: 70, scale: 90, strength: 80, colours: ["#ffffff", "#ffe9b8"] },
  ],
  side(flip) {
    const [g, d] = fade([[0, "#e2cdf1"], [0.5, "#f4e6f6"], [1, "#e7d5f3"]], 20);
    let s = d + box("#ecdcf4", 2) + `<rect x="-66" width="146" height="62" fill="${mode.mask ? "#0f0" : g}"/>`;
    s += line("M-60 30C-40 34 -30 26 -12 30S24 24 40 30M-50 56C-30 50 -6 60 20 54S60 58 78 50", c("#d8bfe8", 2), 0.5) + line("M20 34C36 40 50 32 76 38", c("#fbf3fb", 2), 0.8);
    s += path("M-66 57.500H80V62H-66Z", c("#b28a4a", 1)) + path("M-66 56.300H80V57H-66Z", c("#d9b671", 1));
    s += branch([[-66, 38], [-54, 34], [-44, 36], [-34, 31], [-24, 30]], 1.1, "#8a6066", SAKURA, { seed: 4, twigs: 10, size: 2.9 }) + branch([[80, 30], [66, 33], [56, 31], [46, 35]], 0.8, "#8a6066", SAKURA, { seed: 12, twigs: 7, size: 2.3 });
    s += group(-3, 44, 0.86, -4, hummingbird()) + petals(34, 5, [-62, 22, 78, 56], ["#f7a9bd", "#f28ba6", "#ffd0da"]);
    return s + word(flip, 27, 51.5, "petalfall", 4.4, "#6b4a86", { weight: 500, slant: -14, space: 0.3 });
  },
  top() {
    let s = box("#ecdcf4", 2) + line("M-60 20C-30 30 0 14 30 24S60 20 78 28M-60 66C-30 58 0 72 30 62S60 66 78 58", c("#dcc6ea", 2), 0.6);
    s += branch([[20, 18], [32, 24], [44, 22], [56, 28], [68, 27]], 1, "#8a6066", SAKURA, { seed: 21, twigs: 10, size: 3 }) + branch([[14, 70], [0, 64], [-12, 66], [-28, 58]], 1, "#8a6066", SAKURA, { seed: 33, twigs: 9, size: 3 }) + branch([[-64, 22], [-54, 30], [-50, 44]], 0.8, "#8a6066", SAKURA, { seed: 8, twigs: 7, size: 2.6 });
    return s + petals(46, 14, [-60, 4, 76, 82], ["#f7a9bd", "#f28ba6", "#ffd0da"]) + onTop(53, 48, "petalfall", 6, "#6b4a86", { weight: 500, slant: -14, space: 0.3 }) + line("M-66 38H-45M-66 48H-45", c("#b28a4a", 1), 0.8);
  },
  ends: () => box("#ecdcf4", 2) + path("M0 45H86V62H0Z", c("#b28a4a", 1)) + path("M0 43.600H86V44.400H0Z", c("#d9b671", 1)) + petals(16, 3, [4, 20, 82, 42], ["#f7a9bd", "#f28ba6"]),
};

// ------------------------------------------------------------------ 5. Red Storm (the dragon)

const GOLD = "#f0bd62";
const redstorm = {
  key: "red-storm", name: "Red Storm", bodies: BOTH,
  tracks: [
    { fx: "shine", speed: 70, scale: 70, strength: 90, dir: "front", colours: ["#fff1bf"] },
    { fx: "pulse", speed: 60, strength: 85, colours: ["#fff3a0"] },
  ],
  side(flip) {
    const [g, d] = fade([[0, "#0c090a"], [0.3, "#120a0b"], [0.52, "#5d0a12"], [0.72, "#a01019"], [1, "#b8141d"]]);
    let s = d + box("#a01019") + `<rect x="-66" width="146" height="62" fill="${mode.mask ? "#000" : g}"/>`;
    const body = { fill: "#1b0a0c", ink: GOLD, glow: "#d99a3e", track: 1, w: 0.26 };
    s += cloud(44, 36, 0.8, GOLD, 0.3, 1) + cloud(62, 44, 0.6, GOLD, 0.26, 1) + cloud(28, 31, 0.5, GOLD, 0.24, 1) + cloud(-52, 32, 0.7, GOLD, 0.28, 1);
    s += wave([[80, 63], [64, 60], [52, 52], [46, 44], [38, 41], [32, 45]], [[66, 66], [56, 63], [48, 57], [43, 51], [38, 48], [33, 46]], { deep: "#3a070c", ink: GOLD, mid: "#6d0c14", light: "#8d1019", white: "#c98a34" }, { seed: 4, size: 3, bend: -1, claws: 15, lines: 6 });
    s += serpent([[-64, 27], [-52, 24], [-44, 32], [-46, 44], [-36, 54], [-20, 55], [-10, 47], [-15, 37], [-9, 31], [0, 34]], 4.7, body);
    s += group(-31, 53, 1, 24, talon({ fill: "#1b0a0c", ink: GOLD, track: 1 })) + group(-13, 57, 0.95, 10, talon({ fill: "#1b0a0c", ink: GOLD, track: 1 }));
    s += group(0.5, 38, 1.12, 14, dragonHead({ fill: "#2a0b0e", ink: GOLD, hot: "#ffcf5c", mouth: "#c4161f", track: 1, eye: 2 }));
    s += line("M-20 61H34l3 -2H80M-66 58.500H-40", c(GOLD, 1), 0.4);
    return s + word(flip, 13, 56.6, "RED STORM", 4.2, "#fff4e2", { slant: -14, space: 0.2 }) + word(flip, 67, 36, "紅", 6, "#fff4e2", { font: "cjk" });
  },
  top() {
    let s = box("#a01019") + path("M-66 0H-20L-30 86H-66Z", c("#120a0b"));
    const b = { fill: "#1b0a0c", ink: GOLD, glow: "#d99a3e", track: 1, w: 0.26, n: 130 };
    s += mirrorTop(line("M80 26C58 24 40 14 14 14M80 28C58 26 40 16.500 14 16.500", c(GOLD, 1), 0.45) + cloud(40, 7, 0.6, GOLD, 0.28, 1) + line("M10 30C-10 26 -24 27 -36 30M10 32C-10 28.500 -24 29.500 -36 32", c(GOLD, 1), 0.4));
    s += serpent([[30, 34], [36, 30], [42, 34], [43, 46], [50, 54], [58, 50], [59, 42]], 3.8, b) + group(59.500, 42, 0.68, -62, dragonHead({ fill: "#2a0b0e", ink: GOLD, hot: "#ffcf5c", mouth: "#c4161f", track: 1, eye: 2, w: 0.34 }));
    return s + cloud(-8, 43, 1.1, GOLD, 0.35, 1) + cloud(-26, 40, 0.7, GOLD, 0.3, 1) + line("M-60 24H-46M-60 62H-46M-60 43H-46", c(GOLD, 1), 0.6) + onTop(48, 27, "紅", 7, "#fff4e2", { font: "cjk" });
  },
  ends: () => box("#7d0c14") + line("M0 44H86M0 45.400H86", c(GOLD, 1), 0.4) + cloud(22, 34, 0.7, GOLD, 0.3, 1) + cloud(62, 34, 0.7, GOLD, 0.3, 1),
};

// ------------------------------------------------------------------ 6. Katana

const PLUM = ["#d81f33", "#8f0f20", "#ffd9a0", "#3a060d"];
function katana() {
  const ink = c("#15151a");
  const [g, d] = fade([[0, "#f8fbff", 1], [0.45, "#aeb8c4", 1], [0.55, "#5b6572", 1], [1, "#2a3038", 1]], 90, 1);
  let s = d + path("M0 -1.300C20 -1.500 38 -1 54 2.200L51 3.100C36 0.900 20 1.300 0 1.500Z", g, ink, 0.26) + line("M1 0.500C6 0 8 1.100 13 0.300S22 1 27 0.200S38 1.200 50 2.500", c("#ffffff", 1), 0.26);
  s += path("M-2.500 -1.700H0.500V1.900H-2.500Z", c("#c9a24a"), ink, 0.2) + `<ellipse cx="-3.200" cy="0.100" rx="1.100" ry="4.200" fill="${c("#1c1c22")}" stroke="${c("#c9a24a")}" stroke-width=".35"/>`;
  s += path("M-4.200 -1.900C-13 -2.500 -20 -2.200 -27 -1V2.200C-20 1.500 -13 1.500 -4.200 2.200Z", c("#16161b"), ink, 0.2);
  for (let i = 0; i < 9; i++) s += path(`M${-6.4 - i * 2.35} -1.500l1.050 1.550l-1.050 1.550l-1.050 -1.550Z`, c("#eceef2"));
  return s + path("M-27 -1.300L-29 -0.800V2.200L-27 2.500Z", c("#c9a24a"), ink, 0.2) + brush([[-28, 2], [-29.500, 5], [-27.500, 8], [-29.500, 11]], (t) => 0.4 * (1 - t * 0.5), c("#d81f33"), 20);
}
const sun = (x, y, r, seed) => {
  const R = rng(seed);
  let s = circle(x, y, r, c("#d9263a", 2));
  for (let i = 0; i < 150; i++) {
    const a = R() * 6.283, l = r * Math.sqrt(R());
    s += circle(x + Math.cos(a) * l, y + Math.sin(a) * l, lerp(0.08, 0.42, R() * R()), c("#f1ede8"), 'opacity=".55"');
  }
  return s;
};
const katanaDesign = {
  key: "katana", name: "Katana", bodies: BOTH,
  tracks: [
    { fx: "shine", speed: 90, scale: 110, strength: 100, dir: "front", colours: ["#ffffff"] },
    { fx: "flames", speed: 55, scale: 80, strength: 85, dir: "up", colours: ["#b01226", "#ff4a2e", "#ffb45c"] },
  ],
  side() {
    let s = box("#f1ede8") + sun(0, 41, 14.500, 5);
    s += branch([[-24, 63], [-14, 56], [-4, 55], [8, 57], [18, 50], [28, 44], [36, 36]], 2.3, "#17151a", PLUM, { seed: 7, twigs: 15, size: 2.9, light: "#4a444c" });
    s += branch([[-66, 42], [-52, 34], [-42, 36], [-32, 28]], 1.2, "#17151a", PLUM, { seed: 11, twigs: 9, size: 2.6 }) + branch([[80, 52], [68, 50], [58, 44], [50, 45]], 0.9, "#17151a", PLUM, { seed: 14, twigs: 8, size: 2.3 });
    s += group(-1, 41, 0.86, 13, katana()) + blossom(-9, 49, 3.4, 20, PLUM) + blossom(13, 53, 3.2, 50, PLUM) + blossom(24, 45, 2.8, 10, PLUM);
    return s + petals(30, 9, [-60, 22, 78, 60], ["#d81f33", "#b5172a", "#e8495a"], [0.5, 1.1]);
  },
  top() {
    let s = box("#f1ede8") + sun(-10, 43, 12, 8);
    s += branch([[14, 58], [26, 52], [38, 54], [50, 44], [62, 40], [70, 32]], 1.8, "#17151a", PLUM, { seed: 17, twigs: 14, size: 3.1, light: "#4a444c" }) + branch([[16, 30], [2, 32], [-12, 40], [-26, 38]], 1.2, "#17151a", PLUM, { seed: 25, twigs: 9, size: 2.9 }) + branch([[-64, 60], [-54, 52], [-50, 34]], 1, "#17151a", PLUM, { seed: 5, twigs: 8, size: 2.6 });
    return s + petals(40, 19, [-60, 4, 76, 82], ["#d81f33", "#b5172a", "#e8495a"]);
  },
  ends: () => box("#f1ede8") + petals(18, 6, [4, 20, 82, 60], ["#d81f33", "#b5172a"]) + path("M0 47H86V62H0Z", c("#17151a")),
};

// ------------------------------------------------------------------ 7. Draft 55

const aim = (x, y, r, colour) => {
  const k = r * 0.42;
  return line(`M${x - r} ${y - r + k}V${y - r}h${k}M${x + r - k} ${y - r}h${k}v${k}M${x + r} ${y + r - k}v${k}h${-k}M${x - r + k} ${y + r}h${-k}v${-k}`, c(colour), r * 0.15, 'style="stroke-linecap:butt;stroke-linejoin:miter"') + line(`M${x - r * 0.45} ${y - r * 0.45}L${x + r * 0.45} ${y + r * 0.45}M${x + r * 0.45} ${y - r * 0.45}L${x - r * 0.45} ${y + r * 0.45}`, c(colour), r * 0.2, 'style="stroke-linecap:butt"');
};
const label = (flip, x, y, w, text) => `<rect x="${x - w / 2}" y="${y - 2.1}" width="${w}" height="2.900" fill="${c("#121214")}"/>` + word(flip, x, y, text, 2.1, "#f4f4f2", { weight: 800, space: 0.15 });
const draft = {
  key: "draft-55", name: "Draft 55", bodies: BOTH, tracks: [],
  side(flip) {
    const k = "#121214";
    let s = box("#f4f4f2") + band([[-66, 18], [-28, 24], [-34, 38], [-22, 40], [-32, 62], [-66, 62]], k) + band([[10, 22], [48, 26], [80, 34], [80, 37], [44, 30], [38, 34], [6, 33]], k) + band([[-12, 62], [-6, 54], [18, 53], [28, 46], [36, 46], [24, 58], [14, 62]], k);
    s += band([[-66, 27], [-32, 30], [-35, 37], [-66, 36]], "#f4f4f2") + stripes(-66, 38, -36, 43, 2.4, 0.6, "#f4f4f2") + stripes(12, 27, 40, 31.500, 2.4, 0.6, "#f4f4f2") + stripes(-4, 55.500, 14, 60, 2.4, 0.6, "#f4f4f2") + stripes(52, 47, 80, 53, 2.6, 0.6, k) + stripes(-58, 54, -34, 60, 2.6, 0.6, "#f4f4f2");
    s += aim(29, 41, 5.500, k) + aim(67, 42.500, 2.6, k) + line("M-26 42H-22M38 34H50l3 3H60M-16 35.500H4", c(k), 0.35);
    return s + word(flip, -13, 49, "55", 13.500, k, { space: -0.6 }) + word(flip, 9.500, 43, "“LOGO HERE”", 4.1, k, { weight: 800 }) + label(flip, 10, 48, 15.5, "OTHER INFO") + label(flip, -13, 37.300, 14, "“SPONSOR”") + word(flip, -49.500, 34, "“SECOND SPONSOR”", 2.6, k, { weight: 800 }) + word(flip, 51, 42.500, "BOOSTHUB", 3, k, { weight: 800, space: 0.3 }) + word(flip, 60, 57, "FRONT WHEEL, PROBABLY", 1.9, k, { weight: 700 });
  },
  top() {
    const k = "#121214";
    let s = box("#f4f4f2") + mirrorTop(band([[80, 12], [44, 19], [24, 14], [24, 0], [80, 0]], k) + stripes(28, 3, 64, 9, 2.8, 0.6, "#f4f4f2") + band([[16, 24], [-36, 20], [-36, 28], [16, 30]], k) + stripes(-34, 22, 14, 26, 2.8, 0.6, "#f4f4f2") + band([[-66, 0], [-42, 0], [-42, 24], [-66, 24]], k) + stripes(-62, 4, -44, 20, 3.2, 0.6, "#f4f4f2") + line("M30 24H56l4 4H74", c(k), 0.4));
    return s + onTop(54, 43, "55", 16, k, { space: -0.7 }) + onTop(60, 43, "“LOGO HERE”", 3.8, k, { weight: 800 }) + `<rect x="36" y="35" width="4" height="16" fill="${c(k)}"/>` + onTop(39.1, 43, "“SPONSOR”", 2.7, "#f4f4f2", { weight: 800 }) + aim(68, 43, 3, k) + aim(-10, 43, 7, k) + onTop(-52, 43, "“WING”", 4, k, { weight: 800 });
  },
  ends: () => box("#121214") + stripes(0, 50, 86, 60, 4, 0.6, "#f4f4f2") + word(false, 43, 42, "“THIS WAY”", 5, "#f4f4f2", { weight: 800 }),
};

// ------------------------------------------------------------------ 8. Great Wave

const SEA = { deep: "#17345f", ink: "#0e2142", mid: "#2b5690", light: "#7fa3c4", white: "#f3ecdc" };
const mountain = (x, y, s) => group(x, y, s, 0, path("M-17 0C-9 -3 -4 -9.500 -1.600 -11.600L0 -11L1.600 -11.800C4 -9 9 -3 18 0Z", c("#37608f"), c("#0e2142"), 0.24) + path("M-6.300 -6.600C-4 -9 -2.600 -11 -1.600 -11.600L0 -11L1.600 -11.800C2.800 -10.600 4.500 -8.600 6.600 -6.500L4.600 -7.300L3.900 -5.300L2 -7.400L0.400 -4.600L-1.400 -7.200L-3.400 -5L-4 -7.200Z", c("#f7f2e6")));
const sea = {
  key: "great-wave", name: "Great Wave", bodies: BOTH,
  tracks: [{ fx: "flow", speed: 45, scale: 90, strength: 75, dir: "back", colours: ["#2f6cb0", "#a9d4ee", "#f3fbff"] }],
  side(flip) {
    let s = box("#ece2cc") + `<rect x="-66" y="44" width="146" height="20" fill="${c("#dfd6c2")}"/>`;
    s += line("M-60 30H-34M-56 32H-40M10 27H40M18 29H34M36 33H60", c("#c9bfa8"), 0.35) + mountain(24, 53, 0.72) + circle(48, 33, 3.4, c("#cf4a35"));
    s += path("M8 62C20 52 30 53 40 55C54 58 64 51 80 48V64H6Z", c("#2b5690", 1), c("#0e2142"), 0.3) + path("M20 62C34 57 48 61 60 58C68 56 74 54 80 53V64H18Z", c("#17345f", 1)) + line("M14 60C24 55 34 56 42 57.500C54 60 66 54 80 51", c("#f3ecdc"), 0.7);
    // the far wave behind, then the big one
    s += wave([[-66, 46], [-58, 36], [-46, 29], [-34, 28], [-27, 34]], [[-48, 66], [-46, 52], [-42, 42], [-35, 35.500], [-28, 35]], SEA, { seed: 6, size: 3.6, claws: 16, lines: 6, track: 1 });
    s += wave([[-48, 66], [-34, 56], [-24, 45], [-12, 34], [3, 29.5], [17, 32], [23, 40]], [[14, 67], [2, 63], [-6, 56], [-4, 47], [4, 40], [15, 37.5], [22.500, 41]], SEA, { seed: 3, size: 5.4, claws: 30, lines: 9, from: 0.34, track: 1 });
    s += wave([[4, 67], [14, 60], [26, 56], [36, 57], [41, 61]], [[24, 69], [26, 64], [31, 61], [36, 60], [40, 61.500]], SEA, { seed: 12, size: 2.8, claws: 16, lines: 5, track: 1 });
    return s + word(flip, 66, 40, "波", 6, "#17345f", { font: "cjk" }) + `<rect x="62" y="42" width="8" height="1" fill="${c("#cf4a35")}"/>`;
  },
  top() {
    let s = box("#ece2cc");
    s += mirrorTop(path("M80 0H-66V14C-40 22 -20 8 4 14C26 20 44 6 80 12Z", c("#17345f", 1)) + line("M80 14.500C44 8.500 26 22.500 4 16.500C-20 10.500 -40 24.500 -66 16.500M80 7C48 2 24 15 2 8C-22 2 -42 14 -66 8", c("#f3ecdc"), 0.7) + line("M80 4C48 -1 24 11 2 5", c("#7fa3c4", 1), 0.6));
    s += wave([[82, 60], [70, 57], [60, 50], [52, 40], [43, 33], [34, 36]], [[82, 74], [68, 71], [57, 63], [49, 51], [42, 42], [35, 37.500]], SEA, { seed: 15, size: 4.8, claws: 24, lines: 8, bend: -1, track: 1 });
    s += wave([[-34, 60], [-24, 48], [-12, 38], [2, 34], [11, 40]], [[-16, 66], [-14, 54], [-8, 46], [2, 41], [10, 41.500]], SEA, { seed: 18, size: 4.2, claws: 20, lines: 7, track: 1 });
    return s + circle(60, 30, 4.600, c("#cf4a35")) + path("M-66 30H-44V56H-66Z", c("#17345f", 1)) + seigaiha(-64, 32, -46, 54, 3, "#f3ecdc", 0.28, "#17345f");
  },
  ends: () => box("#17345f", 1) + inside(`<rect x="0" y="40" width="86" height="24"/>`, seigaiha(0, 44, 86, 62, 4, "#f3ecdc", 0.32, "#17345f")) + path("M30 34H56V62H30Z", c("#ece2cc")),
};

// ------------------------------------------------------------------ 9. Moonflower

/** a big open flower in lines, 20 wide */
function moonflower(tone, ink, n = 7, seed = 1) {
  const R = rng(seed);
  let s = "";
  for (const [ring, k, off] of [[n, 1, 0], [n - 1, 0.68, 0.45], [n - 2, 0.4, 0.2]])
    for (let i = 0; i < ring; i++) {
      const a = ((i + off) / ring) * 360, d = "M0 0C-4.800 -2.600 -5.600 -7.800 -2.900 -10.600C-1.800 -10 -1 -10.300 -0.300 -11.200C1 -10.200 2 -10.200 3 -10.500C5.500 -7.600 4.700 -2.600 0 0Z";
      let v = "";
      for (let j = -3; j <= 3; j++) v += `M${f(j * 0.16)} -1.200Q${f(j * 1.05)} ${f(-4.5 - R())} ${f(j * 0.82)} ${f(-8.3 - R() * 1.2 + Math.abs(j) * 0.35)}`;
      s += `<g transform="rotate(${f(a)}) scale(${k})">${path(d, c(tone), c(ink), 0.24 / k)}${line(v, c(ink), 0.12 / k, 'opacity=".75"')}</g>`;
    }
  for (let i = 0; i < 12; i++) {
    const a = i * 0.5236, l = 1.4 + (i % 3) * 0.5;
    s += line(`M0 0L${f(Math.cos(a) * l)} ${f(Math.sin(a) * l)}`, c("#c99a5b"), 0.16) + circle(Math.cos(a) * l, Math.sin(a) * l, 0.26, c("#c99a5b"));
  }
  return s;
}
const leaf = (x, y, r, turn, tone, ink) => group(x, y, r / 10, turn, path("M0 0C-4 -3 -4 -9 0 -14C4 -9 4 -3 0 0Z", c(tone), c(ink), 0.5) + line("M0 0V-12M0 -3L-2 -5.500M0 -3L2 -5.500M0 -6L-2 -8.500M0 -6L2 -8.500", c(ink), 0.35));
/** long feathers one over the other, as on the wing of a crane */
function plumes(pts, n, l, tone, ink, seed) {
  const R = rng(seed), s = spline(pts, n);
  let out = "";
  for (let i = 0; i <= n; i++) {
    const p = s[i], a = (Math.atan2(p[3], p[2]) * 180) / Math.PI + 90 + lerp(-14, 26, i / n), k = l * lerp(0.75, 1.1, Math.sin((i / n) * Math.PI)) * lerp(0.92, 1.08, R());
    let v = "";
    for (let j = 1; j < 9; j++) v += `M0 ${-j * 1.5}l-1.300 -1.300M0 ${-j * 1.5}l1.300 -1.300`;
    out += group(p[0], p[1], k / 16, a, path("M0 0C-2.300 -4 -2.500 -11 0 -16C2.500 -11 2.300 -4 0 0Z", c(tone), c(ink), 0.34) + line("M0 0V-15" + v, c(ink), 0.2, 'opacity=".8"'));
  }
  return out;
}
const PALE = ["#f3b7c0", "#dd7f90", "#fff0d8", "#7a3b48"];
const moon = {
  key: "moonflower", name: "Moonflower", bodies: BOTH, tracks: [],
  side() {
    const k = "#141416", w = "#ece4d6";
    let s = box(k) + line("M80 30C60 27 44 25 24 24.500S-20 24 -66 20M80 31.500C60 28.500 44 26.500 24 26", c(w), 0.5) + path("M80 33C66 30 52 29 42 31C50 34 60 40 66 48C70 42 76 40 80 40Z", c(w));
    s += plumes([[-60, 58], [-50, 44], [-40, 35], [-28, 31]], 13, 21, w, "#6f624f", 4) + plumes([[-52, 60], [-44, 50], [-35, 42], [-25, 38]], 11, 16, "#d9cdb8", "#6f624f", 9);
    const stem = (pts, r) => brush(pts, (t) => lerp(r, r * 0.4, t), c("#8d806c"), 30);
    s += stem([[-18, 62], [-6, 52], [6, 46], [20, 38], [34, 34]], 0.42) + stem([[4, 47], [6, 38], [2, 30]], 0.32) + stem([[16, 40], [26, 48], [38, 50]], 0.32) + stem([[-10, 56], [-20, 50], [-24, 44]], 0.32);
    for (const [x, y, r, t] of [[-1, 40, 5, -60], [13, 36, 5, 10], [22, 43, 5, 130], [30, 49, 5, 60], [-13, 60, 5, 100], [10, 55, 5, 150], [27, 35, 4, 30], [-22, 48, 4, -70]]) s += leaf(x, y, r, t, "#2b2a2b", w);
    s += group(4, 47, 1.05, 8, moonflower(w, "#3b352e", 7, 2)) + group(1, 30.500, 0.42, 30, moonflower(w, "#3b352e", 7, 5)) + group(36, 34, 0.36, 10, moonflower(w, "#3b352e", 7, 6)) + group(-15, 58, 0.5, 0, moonflower(w, "#3b352e", 7, 8));
    s += blossom(38, 50, 3, 10, PALE) + blossom(-24, 43, 3, 40, PALE) + blossom(-20, 39, 2.2, 0, PALE) + blossom(20, 55, 2.6, 20, PALE) + blossom(26, 58, 2, 50, PALE) + blossom(13, 33, 2.1, 5, PALE) + blossom(-54, 34, 2.8, 25, PALE) + blossom(-49, 30, 2, 0, PALE);
    return s + line("M-66 60.500H80", c("#c98a92"), 0.6) + petals(16, 7, [-20, 26, 70, 58], ["#f3b7c0"], [0.35, 0.7]);
  },
  top() {
    const w = "#ece4d6";
    let s = box("#141416") + mirrorTop(path("M80 12C60 10 40 9 20 10C0 11 -30 12 -40 16V20C-30 16 0 15 20 14C40 13 60 15 80 18Z", c(w)) + line("M80 20.500C60 17.500 40 15.500 20 16.500S-30 18.500 -40 22.500", c(w), 0.4) + line("M-60 6H-46M-60 30H-46", c("#c98a92"), 0.7));
    const stem = (pts) => brush(pts, (t) => lerp(0.42, 0.18, t), c("#8d806c"), 30);
    s += stem([[24, 58], [34, 50], [46, 46], [58, 36], [68, 34]]) + stem([[40, 48], [44, 56], [54, 60]]) + stem([[10, 34], [-4, 40], [-16, 46], [-30, 46]]);
    for (const [x, y, r, t] of [[33, 51, 5, -40], [52, 41, 5, 60], [46, 57, 5, 150], [60, 36, 4, 20], [-2, 40, 4, -30], [-20, 47, 5, 200]]) s += leaf(x, y, r, t, "#2b2a2b", w);
    s += group(43, 46, 0.88, 12, moonflower(w, "#3b352e", 7, 3)) + group(66, 34, 0.4, 0, moonflower(w, "#3b352e", 7, 4)) + group(27, 57, 0.42, 0, moonflower(w, "#3b352e", 7, 7)) + group(-10, 43, 0.72, 20, moonflower(w, "#3b352e", 7, 9));
    return s + blossom(55, 60, 3, 0, PALE) + blossom(60, 55, 2.2, 30, PALE) + blossom(33, 40, 2.4, 10, PALE) + blossom(-28, 47, 2.8, 0, PALE) + blossom(6, 34, 2.4, 40, PALE) + blossom(-53, 43, 4, 0, PALE) + blossom(-50, 50, 2.4, 30, PALE);
  },
  ends: () => box("#141416") + path("M28 38H58V62H28Z", c("#ece4d6")) + line("M0 60H28M58 60H86", c("#c98a92"), 0.8),
};

// ------------------------------------------------------------------ 10. Oni

const mane = (x, y, n, l, way, open, colour, ink, seed, wide) => {
  const R = rng(seed);
  let s = "";
  for (let i = 0; i < n; i++) {
    const k = (i / (n - 1)) * 2 - 1, far = l * lerp(0.72, 1.05, R()), sway = lerp(2, 4.5, R()) * (i % 2 ? 1 : -1);
    const P = (t, o) => [x + way * far * t, y + k * (8 + open * t ** 0.8) - 7 * Math.sin(t * 2.6) + o];
    s += brush([P(0.08, 0), P(0.3, sway * 0.35), P(0.55, -sway * 0.5), P(0.8, sway * 0.55), P(1, -sway * 0.6)], (t) => wide * Math.sin(Math.PI * Math.min(0.985, t * 0.82 + 0.17)) ** 0.8, c(colour), 40, `stroke="${c(ink)}" stroke-width=".3"`);
  }
  return s;
};
const oniDesign = {
  key: "oni", name: "Oni", bodies: BOTH,
  tracks: [
    { fx: "pulse", speed: 60, strength: 95, colours: ["#ff2a1c"] },
    { fx: "flames", speed: 60, scale: 70, strength: 80, dir: "up", colours: ["#7a0c06", "#ff3a1c", "#ffc46b"] },
  ],
  side(flip) {
    const k = "#101013", w = "#f2f1ee";
    let s = box(w) + path("M-34 62C-40 50 -36 36 -22 29C-8 23 14 24 30 28C44 32 50 42 46 52C44 58 38 61 32 62Z", c(k, 2));
    s += mane(2, 45, 15, 66, -1, 12, k, w, 6, 1.9) + mane(2, 45, 12, 50, -1, 9, w, k, 21, 1.3) + mane(2, 45, 10, 32, -1, 7, k, w, 27, 1);
    s += mane(6, 45, 11, 42, 1, 9, k, w, 12, 1.6) + mane(6, 45, 9, 29, 1, 7, w, k, 31, 1.1);
    s += group(4, 44, 1.18, 0, oni({ skin: w, ink: k, deep: k, eye: "#e3170f", w: 0.42, glow: 1 }));
    s += path("M-66 59H80V62H-66Z", c(k));
    return s + word(flip, 27, 57, "鬼", 8, w, { font: "cjk", more: `stroke="${k}" stroke-width=".5" paint-order="stroke"` });
  },
  top() {
    const k = "#101013", w = "#f2f1ee";
    let s = box(w) + mirrorTop(brush([[80, 14], [58, 20], [36, 10], [12, 16]], (t) => 2.6 * Math.sin(Math.PI * Math.min(0.98, t + 0.05)), c(k)) + brush([[74, 6], [50, 11], [30, 3]], (t) => 1.6 * Math.sin(Math.PI * t), c(k)) + brush([[14, 24], [-8, 20], [-24, 25], [-38, 20]], (t) => 2 * Math.sin(Math.PI * t), c(k)) + path("M-66 0H-42V26H-66Z", c(k)));
    s += path("M28 43C30 30 46 27 60 31C69 34 73 38 74 43C73 48 69 52 60 55C46 59 30 56 28 43Z", c(k, 2)) + `<g transform="translate(52 43) rotate(-90) scale(1.1)">${oni({ skin: w, ink: k, deep: k, eye: "#e3170f", w: 0.42, glow: 1 })}</g>`;
    return s + onTop(-6, 43, "鬼", 15, k, { font: "cjk" });
  },
  ends: () => box("#f2f1ee") + path("M0 44C20 40 30 50 43 44C56 50 66 40 86 44V62H0Z", c("#101013")),
};
// ------------------------------------------------------------------ 11. Sakura Racing

const sakura = {
  key: "sakura-racing", name: "Sakura Racing", bodies: BOTH, tracks: [],
  side(flip) {
    const blue = "#2fbfe3";
    let s = box("#f6f4f5") + path("M-66 0H-6L-2 20L10 24L-2 36L4 38L-10 52L-4 53L-14 62H-66Z", c(blue));
    for (const [x, y, l, w] of [[4, 30, 20, 0.9], [-1, 42, 16, 0.7], [-8, 57, 16, 0.8], [8, 25, 14, 0.5], [-3, 47, 9, 0.5]]) s += path(`M${x} ${y}l${l * 0.62} ${-l * 0.7}l${w * 1.6} 0.300l${-l * 0.6} ${l * 0.72}Z`, c(blue));
    for (const [x, y, l, w] of [[-14, 48, 20, 0.7], [-20, 40, 16, 0.6], [-12, 33, 12, 0.5]]) s += path(`M${x} ${y}l${l * 0.62} ${-l * 0.7}l${w * 1.6} 0.300l${-l * 0.6} ${l * 0.72}Z`, c("#f6f4f5"));
    s += path("M-66 57.800H34L31 62H-66Z", c("#1592b8")) + path("M36 57.800H80V62H33Z", c("#17181c"));
    const tone = ["#ffc0d2", "#ee6f97", "#a93058", "#c2587c"];
    s += branch([[80, 40], [64, 37], [50, 40], [38, 48], [24, 52], [8, 47], [-8, 49], [-24, 42], [-36, 43]], 1.9, "#2c1c1f", tone, { seed: 23, twigs: 22, size: 3.4, light: "#6b4a4c" }) + branch([[-64, 30], [-54, 28], [-46, 32]], 0.9, "#2c1c1f", tone, { seed: 31, twigs: 6, size: 2.5 });
    s += blossom(8, 46, 4.6, 12, tone) + blossom(-7, 48, 4, 40, tone) + blossom(26, 50, 4, 0, tone) + petals(34, 8, [-60, 22, 78, 57], ["#ff9dba", "#ffc6d5", "#ee7fa2"]);
    return s + word(flip, 20, 34, "サクラレーシング", 4, "#d62f55", { font: "cjk", more: 'stroke="#d62f55" stroke-width=".18"' }) + word(flip, 20, 37.500, "SAKURA RACING", 2.7, "#17181c", { slant: -12, space: 0.3 }) + word(flip, -40, 36, "BOOSTHUB", 4.2, "#17181c", { slant: -12 }) + word(flip, -8, 61, "ROCKET STUDIO //", 2.700, "#fff", { slant: -12 }) + word(flip, -46, 54, "11", 9, "#fff", { slant: -12 });
  },
  top() {
    const tone = ["#ffc0d2", "#ee6f97", "#a93058", "#c2587c"];
    let s = box("#f6f4f5") + path("M-66 0H-14L-22 12L-10 20L-24 34L-12 44L-26 56L-14 66L-24 76L-16 86H-66Z", c("#2fbfe3"));
    s += branch([[18, 30], [30, 36], [42, 34], [54, 42], [70, 44]], 1.4, "#2c1c1f", tone, { seed: 41, twigs: 16, size: 3.3 }) + branch([[20, 64], [34, 58], [48, 62], [64, 56]], 1.1, "#2c1c1f", tone, { seed: 43, twigs: 12, size: 3 }) + branch([[70, 14], [54, 18], [40, 12], [26, 16]], 1, "#2c1c1f", tone, { seed: 47, twigs: 10, size: 2.8 }) + branch([[12, 52], [-4, 46], [-18, 50], [-32, 40]], 1.1, "#2c1c1f", tone, { seed: 53, twigs: 11, size: 3 });
    return s + petals(60, 18, [-60, 4, 76, 82], ["#ff9dba", "#ffc6d5", "#ee7fa2"]) + onTop(-52, 43, "SAKURA RACING", 4, "#17181c", { slant: -12 });
  },
  ends: (front) => box(front ? "#f6f4f5" : "#2fbfe3") + petals(26, 4, [4, 18, 82, 48], ["#ff9dba", "#ee7fa2"]) + path("M0 50H86V62H0Z", c("#17181c")) + path("M0 49H86V50H0Z", c("#2fbfe3")),
};

export const designs = [neon, vector, raijin, petalfall, redstorm, katanaDesign, draft, sea, moon, oniDesign, sakura];
