"use strict";

/**
 * The stage of BoosTok's films (window): a small pitch in three dimensions, drawn on a plain 2D canvas. It knows nothing of
 * time or of a story (film-plays.js, clip.js): it is given a camera, cars, a ball and lights, and draws that one picture.
 * No files, no WebGL: a picture costs a few hundred simple shapes, so it runs on every PC.
 *
 * x to the right, y up, z towards the goal that is attacked; one unit is about a car's length. Angles in degrees.
 */
const W = 360;
const H = 640;
/** the pitch: half as wide, to the goal line, the goal's half width, its height and depth, the walls */
const F = { x: 30, z: 40, gx: 8.9, gy: 6.4, gd: 6, wall: 15 };
const R = 0.95; // the ball
const NEAR = 0.25;
const rad = Math.PI / 180;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
/** the same n always gives the same number from 0 to 1 */
const noise = (n) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};
function rgb(c) {
  const s = String(c || "#888").replace("#", "");
  const f = s.length === 3 ? [...s].map((x) => x + x).join("") : s.padEnd(6, "0");
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0);
}
/** a colour lighter (k > 1) or darker */
const lit = (c, k, a = 1) => `rgba(${c.map((v) => Math.round(clamp(k > 1 ? v + (255 - v) * (k - 1) : v * k, 0, 255))).join(",")},${a})`;

/** where a film plays: sky (top, horizon), floor (two stripes), lines, the far hills, light on things, and what falls from the sky */
const PLACES = {
  night: { sky: ["#070b1f", "#27336e"], floor: ["#1f5a38", "#1a4e31"], far: "#0c1230", light: 0.92, lamps: 1 },
  day: { sky: ["#2f7fd6", "#cfe9fb"], floor: ["#4f9a3c", "#458c35"], far: "#7fa6bd", light: 1.16, lamps: 0 },
  dusk: { sky: ["#2b1b52", "#ff9a62"], floor: ["#4a6a34", "#40602f"], far: "#47264f", light: 1, lamps: 0.6 },
  neon: { sky: ["#090318", "#3b0f5c"], floor: ["#1b1636", "#16122e"], far: "#1c0b3a", light: 0.95, lamps: 1, line: "#ff4fd8", glow: "#31e7ff" },
  snow: { sky: ["#8ea6bf", "#e6eef5"], floor: ["#dfe8ef", "#d2dde6"], far: "#a9bccb", light: 1.1, lamps: 0.2, line: "#4b7fb5", fall: "snow" },
  rain: { sky: ["#1b2530", "#4d5f6e"], floor: ["#2e5a41", "#294f3a"], far: "#26323c", light: 0.88, lamps: 1, fall: "rain" },
  desert: { sky: ["#3a78b8", "#ffe2ac"], floor: ["#c99757", "#be8c4e"], far: "#a8683c", light: 1.14, lamps: 0, line: "#fff3d6" },
  beach: { sky: ["#3c2a72", "#ffa98a"], floor: ["#d8a579", "#cd9a70"], far: "#5a3a78", light: 1.02, lamps: 0.8, line: "#ffffff" },
  space: { sky: ["#03040c", "#141a3d"], floor: ["#2b3350", "#262d47"], far: "#05060f", light: 1, lamps: 0.7, line: "#8fd0ff", glow: "#7f9bff", stars: true },
  temple: { sky: ["#3b1230", "#e5566b"], floor: ["#3f6b3a", "#386034"], far: "#3a1330", light: 1, lamps: 0.5, line: "#ffe6c2" },
};

/** the cars: length, width, heights of the body, where the cabin sits, wheels. None is a real one's copy, each has its own shape */
const BODIES = {
  buggy: { l: 0.78, w: 0.42, low: 0.2, mid: 0.48, nose: 0.36, cab: [-0.62, -0.34, 0.1, 0.5], top: 0.8, in: 0.7, r: 0.25, wide: 0.13, wing: 0.86 },
  wedge: { l: 0.95, w: 0.45, low: 0.13, mid: 0.36, nose: 0.2, cab: [-0.6, -0.36, 0.02, 0.5], top: 0.56, in: 0.72, r: 0.19, wide: 0.02, wing: 0.52 },
  box: { l: 0.82, w: 0.46, low: 0.15, mid: 0.48, nose: 0.42, cab: [-0.74, -0.58, 0.06, 0.36], top: 0.8, in: 0.84, r: 0.2, wide: 0.03, wing: 0.9 },
  van: { l: 0.88, w: 0.45, low: 0.18, mid: 0.56, nose: 0.5, cab: [-0.94, -0.9, 0.4, 0.66], top: 1.02, in: 0.9, r: 0.21, wide: 0.02, wing: 0 },
};

// ------------------------------------------------------------------ shapes in space

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** right, up, forward of something that looks along yaw (0: towards the goal), nose up by pitch, leaning by roll */
function axes(yaw, pitch, roll) {
  const [cy, sy, cp, sp, cr, sr] = [Math.cos(yaw * rad), Math.sin(yaw * rad), Math.cos(pitch * rad), Math.sin(pitch * rad), Math.cos(roll * rad), Math.sin(roll * rad)];
  const f = [sy * cp, sp, cy * cp];
  const r0 = [cy, 0, -sy];
  const u0 = cross(f, r0);
  return { r: [0, 1, 2].map((i) => r0[i] * cr + u0[i] * sr), u: [0, 1, 2].map((i) => u0[i] * cr - r0[i] * sr), f };
}
/** a car's faces, once for each shape: { p: points, c: what it is made of } */
const meshes = new Map();
function mesh(name) {
  const got = meshes.get(name);
  if (got) return got;
  const b = BODIES[name] || BODIES.buggy;
  /** @type {{ p: number[][], c: string }[]} */
  const out = [];
  /** a shape cut from the side, pulled from left to right; in: how much narrower a point is */
  const pull = (side, mats, sideMat) => {
    const at = (k, s) => [s * b.w * side[k][2], side[k][1], side[k][0]];
    for (let i = 0; i < side.length; i++) {
      const j = (i + 1) % side.length;
      if (mats[i]) out.push({ p: [at(i, -1), at(j, -1), at(j, 1), at(i, 1)], c: mats[i] });
    }
    out.push({ p: side.map((_, k) => at(k, 1)), c: sideMat }, { p: side.map((_, k) => at(k, -1)).reverse(), c: sideMat });
  };
  const [c0, c1, c2, c3] = b.cab.map((v) => v * b.l);
  // from the back at the bottom, up, over the roof line and down the nose
  pull([[-b.l, b.low, 1], [-b.l, b.mid, 1], [c3, b.mid, 1], [b.l * 0.96, b.nose, 0.94], [b.l, b.low + 0.04, 0.94]], ["back", "deck", "hood", "nose", "under"], "side");
  pull([[c0, b.mid, 0.96], [c1, b.top, b.in], [c2, b.top, b.in], [c3, b.mid, 0.92]], ["glass", "roof", "glass", ""], "window");
  if (b.wing) {
    const z = -b.l * 0.98;
    out.push({ p: [[-b.w, b.wing, z - 0.1], [-b.w, b.wing + 0.03, z + 0.14], [b.w, b.wing + 0.03, z + 0.14], [b.w, b.wing, z - 0.1]], c: "wing" });
    for (const s of [-0.6, 0.6]) out.push({ p: [[s * b.w, b.mid, z + 0.1], [s * b.w, b.wing, z + 0.1], [s * b.w, b.wing, z], [s * b.w, b.mid, z]], c: "dark" });
  }
  for (const s of [-1, 1]) {
    out.push({ p: [[s * b.w * 0.9, b.mid * 0.72, -b.l - 0.01], [s * b.w * 0.9, b.mid * 0.92, -b.l - 0.01], [s * b.w * 0.36, b.mid * 0.92, -b.l - 0.01], [s * b.w * 0.36, b.mid * 0.72, -b.l - 0.01]], c: "red" });
    out.push({ p: [[s * b.w * 0.86, b.nose * 0.72, b.l + 0.012], [s * b.w * 0.86, b.nose * 0.98, b.l + 0.002], [s * b.w * 0.45, b.nose * 0.98, b.l + 0.002], [s * b.w * 0.45, b.nose * 0.72, b.l + 0.012]], c: "lamp" });
  }
  const N = 9;
  for (const [s, z] of [[-1, -0.6], [1, -0.6], [-1, 0.6], [1, 0.6]]) {
    const ring = (x, r) => Array.from({ length: N }, (_, i) => [x, b.r + Math.sin((i / N) * 2 * Math.PI) * r, z * b.l + Math.cos((i / N) * 2 * Math.PI) * r]);
    const x1 = s * (b.w + b.wide + 0.05);
    const x0 = s * (b.w + b.wide - 0.16);
    const [o, n] = [ring(x1, b.r), ring(x0, b.r)];
    for (let i = 0; i < N; i++) out.push({ p: [o[i], o[(i + 1) % N], n[(i + 1) % N], n[i]], c: "tyre" });
    out.push({ p: n, c: "tyre" }, { p: o, c: "tyre" }, { p: ring(x1 + s * 0.012, b.r * 0.66), c: "rim" }, { p: ring(x1 + s * 0.02, b.r * 0.24), c: "dark" });
  }
  // every face knows where it looks: away from the middle of its part
  for (const x of out) {
    x.m = [0, 1, 2].map((i) => x.p.reduce((a, q) => a + q[i], 0) / x.p.length);
    x.n = norm(cross(sub(x.p[1], x.p[0]), sub(x.p[2], x.p[0])));
    const mid = x.c === "tyre" || x.c === "rim" || (x.c === "dark" && Math.abs(x.m[0]) > b.w) ? [Math.sign(x.m[0]) * (b.w + b.wide - 0.06), b.r, Math.sign(x.m[2]) * 0.6 * b.l] : x.c === "glass" || x.c === "roof" || x.c === "window" ? [0, b.mid, ((c0 + c3) / 2)] : x.c === "wing" ? [0, -9, x.m[2]] : [0, (b.low + b.mid) / 2, 0];
    if (dot(x.n, sub(x.m, mid)) < 0) x.n = x.n.map((v) => -v);
    x.both = x.c === "wing" || (x.c === "dark" && Math.abs(x.m[0]) < b.w); // (thin: seen from both sides)
  }
  meshes.set(name, out);
  return out;
}

// ------------------------------------------------------------------ a picture

/** soft round lights, one picture for each colour: far cheaper than a gradient for every spark */
const glows = new Map();
function glowOf(color) {
  let c = glows.get(color);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const k = rgb(color);
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.22, lit(k, 1.45, 0.9));
    r.addColorStop(0.55, lit(k, 1, 0.32));
    r.addColorStop(1, lit(k, 1, 0));
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }
  if (glows.size > 40) glows.clear();
  glows.set(color, c);
  return c;
}

/**
 * @param {CanvasRenderingContext2D} g
 * @param {{ place: string, seed: number, blue?: string, orange?: string }} o
 */
function createStage(g, o) {
  const P = PLACES[o.place] || PLACES.night;
  const seed = o.seed || 1;
  const team = { own: o.orange || "#ff8a2a", foe: o.blue || "#2f8dff" };
  const line = P.line || "#ffffff";
  const floor = P.floor.map(rgb);
  const crowd = Array.from({ length: 260 }, (_, i) => {
    const row = noise(i + seed) * 9;
    const back = i % 5 < 3;
    const s = i % 2 ? 1 : -1;
    return { p: back ? [(noise(i * 3.1) - 0.5) * 84, F.wall * 0.42 + row * 1.05, F.z + 12 + row * 1.9] : [s * (F.x + 6 + row * 1.9), F.wall * 0.42 + row * 1.05, (noise(i * 7.7) - 0.4) * 96], c: ["#ffd9a0", "#9fc4ff", "#ff9a7a", "#e8ecff", "#7fe0c0"][i % 5], f: noise(i * 5.3) };
  });
  /** the camera: where it stands, its own right, up and forward, how far it zooms */
  let C = { at: [0, 3, -12], r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], z: 300 };
  /** @param {number[]} at @param {number[]} to @param {number} [zoom] 1: as the eye, 2: twice as near @param {number} [roll] */
  function look(at, to, zoom = 1, roll = 0) {
    const f = norm(sub(to, at));
    let r = norm(cross([0, 1, 0], f));
    if (!Number.isFinite(r[0]) || Math.abs(f[1]) > 0.999) r = [1, 0, 0];
    let u = cross(f, r);
    if (roll) {
      const [c, s] = [Math.cos(roll * rad), Math.sin(roll * rad)];
      const r2 = [0, 1, 2].map((i) => r[i] * c + u[i] * s);
      u = [0, 1, 2].map((i) => u[i] * c - r[i] * s);
      r = r2;
    }
    C = { at, r, u, f, z: 290 * zoom };
  }
  const eye = (p) => {
    const d = sub(p, C.at);
    return [dot(d, C.r), dot(d, C.u), dot(d, C.f)];
  };
  const flat = (e) => [W / 2 + (e[0] / e[2]) * C.z, H * 0.46 - (e[1] / e[2]) * C.z];
  /** a point on the picture: { x, y, s: a unit there in pixels }, null behind the camera */
  function spot(p) {
    const e = eye(p);
    if (e[2] < NEAR) return null;
    const [x, y] = flat(e);
    return { x, y, s: C.z / e[2], d: e[2] };
  }
  /** the sides of what the camera sees, with a margin: a shape is cut off there (far outside it would come out crooked) */
  const SIDES = [(e) => e[2] - NEAR, (e) => e[0] * C.z + 700 * e[2], (e) => -e[0] * C.z + 700 * e[2], (e) => e[1] * C.z + 900 * e[2], (e) => -e[1] * C.z + 900 * e[2]];
  /** a flat shape in space, cut off where the camera does not see it @returns {boolean} drawn */
  function trace(pts) {
    let list = pts.map(eye);
    for (const far of SIDES) {
      const d = list.map(far);
      if (d.every((v) => v >= 0)) continue;
      const cut = [];
      for (let i = 0; i < list.length; i++) {
        const j = (i + 1) % list.length;
        if (d[i] >= 0) cut.push(list[i]);
        if (d[i] >= 0 !== d[j] >= 0) {
          const k = d[i] / (d[i] - d[j]);
          cut.push([lerp(list[i][0], list[j][0], k), lerp(list[i][1], list[j][1], k), lerp(list[i][2], list[j][2], k)]);
        }
      }
      list = cut;
      if (list.length < 3) return false;
    }
    g.beginPath();
    list.forEach((q, i) => {
      const [x, y] = flat(q);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    });
    g.closePath();
    return true;
  }
  const poly = (pts, fill) => {
    if (!trace(pts)) return;
    g.fillStyle = fill;
    g.fill();
  };
  /** a painted line on the floor or a pipe: a thin flat strip from a to b */
  function strip(a, b, w, fill) {
    const d = norm(sub(b, a));
    const side = Math.abs(d[1]) > 0.9 ? [w / 2, 0, 0] : [(-d[2] * w) / 2, 0, (d[0] * w) / 2];
    if (!side[0] && !side[2]) side[0] = w / 2;
    poly([sub(a, side), [a[0] + side[0], a[1], a[2] + side[2]], [b[0] + side[0], b[1], b[2] + side[2]], sub(b, side)], fill);
  }
  /** a soft light; size in units */
  function glow(p, size, color, a) {
    const q = spot(p);
    if (!q || a <= 0.01) return;
    const r = Math.min(900, size * q.s);
    if (q.x < -r || q.x > W + r || q.y < -r || q.y > H + r) return;
    g.globalAlpha = Math.min(1, a);
    g.drawImage(glowOf(color), q.x - r, q.y - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- the place

  /** the sky and everything that stands still. cheer 0..1: how wild the crowd is; time: for what moves by itself */
  function place(time, cheer) {
    const pitch = Math.asin(clamp(C.f[1], -1, 1));
    const horizon = H * 0.46 + Math.tan(clamp(pitch, -1.2, 1.2)) * C.z;
    const sky = g.createLinearGradient(0, horizon - 620, 0, horizon + 20);
    sky.addColorStop(0, P.sky[0]);
    sky.addColorStop(1, P.sky[1]);
    g.fillStyle = sky;
    g.fillRect(-40, -40, W + 80, H + 80);
    const yaw = Math.atan2(C.f[0], C.f[2]);
    if (P.stars || P.light < 0.96) {
      g.fillStyle = "#fff";
      for (let i = 0; i < 46; i++) {
        const x = ((noise(i * 2.3) * 1400 - yaw * 420) % 1400 + 1400) % 1400 - 200;
        g.globalAlpha = 0.25 + 0.5 * noise(i * 9.1);
        g.fillRect(x, horizon - 40 - noise(i * 4.7) * 560, P.stars ? 2 : 1.4, P.stars ? 2 : 1.4);
      }
      g.globalAlpha = 1;
    }
    // the hills, or the town: far away, they only turn with the camera
    g.fillStyle = P.far;
    g.beginPath();
    g.moveTo(-40, horizon + 60);
    for (let x = -40; x <= W + 40; x += 20) {
      const k = Math.floor((x + yaw * 420) / 40 + 500 + seed);
      const m = ((x + yaw * 420) / 40 + 500 + seed) % 1;
      g.lineTo(x, horizon - 26 - 46 * (o.place === "night" || o.place === "neon" ? noise(k) : lerp(noise(k), noise(k + 1), m)));
    }
    g.lineTo(W + 40, horizon + 60);
    g.fill();
    stands(time, cheer);
    ground();
    walls(time);
  }
  function stands(time, cheer) {
    const [lo, hi] = [F.wall * 0.36, F.wall * 1.25];
    const dark = P.light > 1.05 ? "rgba(70,84,112,.95)" : "rgba(16,20,42,.96)";
    const mid = P.light > 1.05 ? "rgba(96,112,142,.95)" : "rgba(26,32,62,.96)";
    poly([[-F.x - 22, hi, F.z + 30], [F.x + 22, hi, F.z + 30], [F.x + 6, lo, F.z + 11], [-F.x - 6, lo, F.z + 11]], mid);
    for (const s of [-1, 1]) poly([[s * (F.x + 24), hi, F.z + 30], [s * (F.x + 24), hi, -60], [s * (F.x + 5), lo, -60], [s * (F.x + 5), lo, F.z + 11]], dark);
    for (const c of crowd) {
      const jump = cheer > 0 ? Math.abs(Math.sin(time * 9 + c.f * 20)) * 0.9 * cheer : 0;
      const q = spot([c.p[0], c.p[1] + jump, c.p[2]]);
      if (!q || q.x < 0 || q.x > W || q.y < 0 || q.y > H) continue;
      const s = clamp(q.s * 0.7, 1.5, 7);
      g.globalAlpha = 0.5 + 0.4 * c.f;
      g.fillStyle = c.c;
      g.fillRect(q.x, q.y, s, s * 1.3);
    }
    g.globalAlpha = 1;
    if (P.lamps) {
      g.globalCompositeOperation = "lighter";
      for (const [x, z] of [[-34, F.z + 20], [34, F.z + 20], [-42, 2], [42, 2]]) {
        const top = [x, 27, z];
        for (const d of [-1.6, 0, 1.6]) glow([top[0] + d, top[1], top[2]], 3.4, P.glow || "#dfe9ff", 0.75 * P.lamps);
        glow(top, 13, P.glow || "#bcd0ff", 0.24 * P.lamps);
      }
      g.globalCompositeOperation = "source-over";
    }
  }
  function ground() {
    poly([[-90, -0.06, 90], [90, -0.06, 90], [90, -0.06, -90], [-90, -0.06, -90]], lit(floor[1], 0.55));
    const n = 16;
    const step = (F.z * 2) / n;
    for (let i = 0; i < n; i++) {
      const z = -F.z + i * step;
      poly([[-F.x, 0, z], [F.x, 0, z], [F.x, 0, z + step], [-F.x, 0, z + step]], lit(floor[i % 2], P.light));
    }
    // each half shines in its team's colour
    g.globalAlpha = 0.11;
    poly([[-F.x, 0, 0], [F.x, 0, 0], [F.x, 0, F.z], [-F.x, 0, F.z]], team.own);
    poly([[-F.x, 0, 0], [F.x, 0, 0], [F.x, 0, -F.z], [-F.x, 0, -F.z]], team.foe);
    g.globalAlpha = 0.72;
    strip([-F.x, 0.01, 0], [F.x, 0.01, 0], 0.3, line);
    for (const [cx, cz, r, n2] of [[0, 0, 7, 22]]) for (let i = 0; i < n2; i++) {
      const [a, b] = [(i / n2) * 2 * Math.PI, ((i + 1) / n2) * 2 * Math.PI];
      strip([cx + Math.cos(a) * r, 0.01, cz + Math.sin(a) * r], [cx + Math.cos(b) * r, 0.01, cz + Math.sin(b) * r], 0.28, line);
    }
    for (const s of [1, -1]) {
      const z = s * F.z;
      for (const [a, b] of [[[-14, 0.01, z], [-14, 0.01, z - s * 10]], [[14, 0.01, z], [14, 0.01, z - s * 10]], [[-14, 0.01, z - s * 10], [14, 0.01, z - s * 10]]]) strip(a, b, 0.28, line);
    }
    g.globalAlpha = 1;
    // the boosts: a golden disc each, the big ones at the walls
    for (const [x, z, big] of [[-24, 0, 1], [24, 0, 1], [-22, 30, 1], [22, 30, 1], [0, 12, 0], [0, 25, 0], [-12, 18, 0], [12, 18, 0], [-9, 6, 0], [9, 6, 0], [0, -12, 0], [-12, -18, 0], [12, -18, 0]]) {
      const q = spot([x, 0.02, z]);
      if (!q || q.d > 55) continue;
      const r = big ? 1 : 0.5;
      poly(Array.from({ length: 10 }, (_, i) => [x + Math.cos((i / 10) * 2 * Math.PI) * r, 0.02, z + Math.sin((i / 10) * 2 * Math.PI) * r]), "rgba(255,190,70,.85)");
      if (big) glow([x, 0.9, z], 1.5, "#ffb23e", 0.8);
    }
  }
  function walls(time) {
    const glass = P.light > 1.05 ? "rgba(214,232,255,.13)" : "rgba(120,160,255,.09)";
    for (const s of [1, -1]) {
      const z = s * F.z;
      const c = s > 0 ? team.own : team.foe;
      if (spot([0, 3, z]) || spot([F.x, 3, z]) || spot([-F.x, 3, z])) {
        poly([[-F.x, 0, z], [-F.gx, 0, z], [-F.gx, F.wall, z], [-F.x, F.wall, z]], glass);
        poly([[F.x, 0, z], [F.gx, 0, z], [F.gx, F.wall, z], [F.x, F.wall, z]], glass);
        poly([[-F.gx, F.gy, z], [F.gx, F.gy, z], [F.gx, F.wall, z], [-F.gx, F.wall, z]], glass);
        g.globalAlpha = 0.85;
        poly([[-F.x, 0, z], [-F.gx, 0, z], [-F.gx, 1.3, z], [-F.x, 1.3, z]], lit(rgb(c), 0.62));
        poly([[F.x, 0, z], [F.gx, 0, z], [F.gx, 1.3, z], [F.x, 1.3, z]], lit(rgb(c), 0.62));
        g.globalAlpha = 1;
        goal(z, s, c);
      }
      // the side walls of this half
      const x = F.x;
      for (const k of [-1, 1]) {
        poly([[k * x, 0, 0], [k * x, 0, z], [k * x, F.wall, z], [k * x, F.wall, 0]], glass);
        g.globalAlpha = 0.85;
        poly([[k * x, 0, 0], [k * x, 0, z], [k * x, 1.3, z], [k * x, 1.3, 0]], lit(rgb(c), 0.55));
        g.globalAlpha = 0.5;
        for (let i = 1; i < 5; i++) poly([[k * x, 1.3, (z * i) / 5], [k * x, F.wall, (z * i) / 5], [k * x, F.wall, (z * i) / 5 + 0.22], [k * x, 1.3, (z * i) / 5 + 0.22]], lit(rgb(c), 1.2));
        g.globalAlpha = 0.9;
        poly([[k * x, F.wall, 0], [k * x, F.wall, z], [k * x, F.wall + 0.28, z], [k * x, F.wall + 0.28, 0]], lit(rgb(c), 1.25));
        g.globalAlpha = 1;
      }
    }
    void time;
  }
  function goal(z, s, c) {
    const back = z + s * F.gd;
    const k = rgb(c);
    poly([[-F.gx, 0, z], [F.gx, 0, z], [F.gx, 0, back], [-F.gx, 0, back]], lit(k, 0.55));
    poly([[-F.gx, 0, back], [F.gx, 0, back], [F.gx, F.gy, back], [-F.gx, F.gy, back]], lit(k, 0.26, 0.92));
    for (const x of [-F.gx, F.gx]) poly([[x, 0, z], [x, 0, back], [x, F.gy, back], [x, F.gy, z]], lit(k, 0.36, 0.9));
    poly([[-F.gx, F.gy, z], [F.gx, F.gy, z], [F.gx, F.gy, back], [-F.gx, F.gy, back]], lit(k, 0.22, 0.9));
    // the net
    g.globalAlpha = 0.34;
    for (let i = 1; i < 9; i++) strip([-F.gx + (i * F.gx * 2) / 9, 0, back - s * 0.05], [-F.gx + (i * F.gx * 2) / 9, F.gy, back - s * 0.05], 0.07, "#fff");
    for (let i = 1; i < 5; i++) poly([[-F.gx, (i * F.gy) / 5, back - s * 0.05], [F.gx, (i * F.gy) / 5, back - s * 0.05], [F.gx, (i * F.gy) / 5 + 0.07, back - s * 0.05], [-F.gx, (i * F.gy) / 5 + 0.07, back - s * 0.05]], "#fff");
    g.globalAlpha = 1;
    const bar = lit(k, 1.35);
    for (const x of [-F.gx, F.gx]) poly([[x - 0.2, 0, z], [x + 0.2, 0, z], [x + 0.2, F.gy, z], [x - 0.2, F.gy, z]], bar);
    poly([[-F.gx - 0.2, F.gy - 0.15, z], [F.gx + 0.2, F.gy - 0.15, z], [F.gx + 0.2, F.gy + 0.25, z], [-F.gx - 0.2, F.gy + 0.25, z]], bar);
    strip([-F.gx, 0.015, z], [F.gx, 0.015, z], 0.4, bar);
  }
  /** snow or rain in front of everything */
  function weather(time) {
    if (!P.fall) return;
    const snow = P.fall === "snow";
    g.fillStyle = "#fff";
    g.strokeStyle = "rgba(200,220,240,.34)";
    g.lineWidth = 1.2;
    if (!snow) g.beginPath();
    for (let i = 0; i < (snow ? 46 : 54); i++) {
      const v = 0.5 + noise(i * 3.3);
      const y = (noise(i * 1.7) * H + time * (snow ? 62 : 900) * v) % (H + 30) - 15;
      const x = (noise(i * 8.9) * W + Math.sin(time * 0.8 + i) * (snow ? 16 : 2) + (snow ? 0 : y * -0.08) + W) % W;
      if (snow) {
        g.globalAlpha = 0.35 + 0.5 * noise(i);
        g.fillRect(x, y, 1.4 + 2.4 * v, 1.4 + 2.4 * v);
      } else {
        g.moveTo(x, y);
        g.lineTo(x - 2, y + 20 * v);
      }
    }
    if (!snow) g.stroke();
    g.globalAlpha = 1;
  }

  // ---------------------------------------------------------------- what moves

  const SUN = norm([-0.45, 0.85, -0.5]);
  function shadow(p, size, a) {
    const k = 1 - clamp(p[1] / 16, 0, 0.75);
    g.globalAlpha = a * k;
    poly(Array.from({ length: 12 }, (_, i) => [p[0] + Math.cos((i / 12) * 2 * Math.PI) * size * (1.2 - k * 0.2), 0.02, p[2] + Math.sin((i / 12) * 2 * Math.PI) * size * (1.2 - k * 0.2)]), "#000");
    g.globalAlpha = 1;
  }
  /**
   * @param {{ p: number[], yaw: number, pitch: number, roll: number, body?: string, color: string, second?: string, rim?: string, size?: number, bare?: boolean }} c
   */
  function car(c) {
    const at = spot([c.p[0], c.p[1] + 0.4, c.p[2]]);
    if (!at || at.d > 120) return;
    const A = axes(c.yaw, c.pitch, c.roll);
    const size = (c.size || 1) * 1.12;
    const mid = 0.4;
    const world = (q) => {
      const [x, y, z] = [q[0] * size, (q[1] - mid) * size, q[2] * size];
      return [0, 1, 2].map((i) => c.p[i] + (i === 1 ? mid * size : 0) + A.r[i] * x + A.u[i] * y + A.f[i] * z);
    };
    const turn = (n) => [0, 1, 2].map((i) => A.r[i] * n[0] + A.u[i] * n[1] + A.f[i] * n[2]);
    const [one, two] = [rgb(c.color), rgb(c.second || "#f2f4f8")];
    const faces = [];
    for (const x of mesh(c.body || "buggy")) {
      const n = turn(x.n);
      const m = world(x.m);
      const to = sub(C.at, m);
      const face = dot(n, to);
      if (face <= 0 && !x.both) continue;
      // (rims and lamps lie on what is behind them: a little nearer)
      faces.push({ x, n: face < 0 ? n.map((v) => -v) : n, to: norm(to), d: Math.hypot(to[0], to[1], to[2]) - (x.c === "rim" || x.c === "red" || x.c === "lamp" ? 0.06 : 0) - (x.c === "dark" ? 0.09 : 0) - (x.c === "wing" ? 0.1 : 0) });
    }
    faces.sort((a, b) => b.d - a.d);
    for (const { x, n, to } of faces) {
      const pts = x.p.map(world);
      if (!trace(pts)) continue;
      const sun = Math.max(0, dot(n, SUN));
      // the gleam: where the light is thrown to the camera
      const h = norm([SUN[0] + to[0], SUN[1] + to[1], SUN[2] + to[2]]);
      const gleam = Math.pow(Math.max(0, dot(n, h)), 14);
      const k = (0.5 + 0.55 * sun + 0.12 * Math.max(0, n[1])) * P.light;
      const mat = x.c === "glass" || x.c === "window" ? [22, 30, 46] : x.c === "tyre" ? [26, 27, 32] : x.c === "rim" ? rgb(c.rim || "#cfd6e2") : x.c === "dark" || x.c === "under" ? [20, 22, 28] : x.c === "hood" || x.c === "wing" || x.c === "roof" ? two : x.c === "red" ? [255, 52, 52] : x.c === "lamp" ? [255, 250, 226] : one;
      if (x.c === "red" || x.c === "lamp") g.fillStyle = lit(mat, 1);
      else if (x.c === "tyre" || x.c === "dark" || x.c === "under") g.fillStyle = lit(mat, k);
      else {
        const q = pts.map(spot).filter(Boolean);
        const top = Math.min(...q.map((y) => y.y));
        const low = Math.max(...q.map((y) => y.y));
        const f = g.createLinearGradient(0, top, 0, Math.max(top + 1, low));
        const more = x.c === "glass" || x.c === "window" ? 1.5 : 1;
        f.addColorStop(0, lit(mat, Math.min(1.75, k * 1.12 + gleam * 0.6 * more)));
        f.addColorStop(1, lit(mat, k * 0.78 + gleam * 0.22 * more));
        g.fillStyle = f;
      }
      g.fill();
      if (at.s > 34 && x.c !== "tyre") {
        g.strokeStyle = "rgba(0,0,0,.22)";
        g.lineWidth = 0.8;
        g.stroke();
      }
    }
  }
  /** the ball: round, with its dark fields turning; @param {number[]} p @param {number} turn @param {string} [tint] */
  function ball(p, turn, tint) {
    const q = spot(p);
    if (!q) return;
    const r = R * q.s;
    if (q.x < -r || q.x > W + r || q.y < -r || q.y > H + r || r > 2000) return;
    const c = g.createRadialGradient(q.x - r * 0.35, q.y - r * 0.45, r * 0.05, q.x, q.y, r);
    const k = P.light;
    c.addColorStop(0, lit([255, 255, 255], Math.min(1, k)));
    c.addColorStop(0.5, lit([196, 204, 218], Math.min(1.1, k)));
    c.addColorStop(0.9, lit([92, 102, 124], k));
    c.addColorStop(1, lit([48, 56, 76], k));
    g.fillStyle = c;
    g.beginPath();
    g.arc(q.x, q.y, r, 0, 7);
    g.fill();
    if (r < 5) return;
    // twelve fields on a sphere that rolls about the camera's right hand
    g.save();
    g.clip();
    g.fillStyle = tint || "rgba(40,48,66,.72)";
    const gold = 1.618;
    for (const [a, b, d] of [[0, 1, gold], [0, -1, gold], [0, 1, -gold], [0, -1, -gold], [1, gold, 0], [-1, gold, 0], [1, -gold, 0], [-1, -gold, 0], [gold, 0, 1], [gold, 0, -1], [-gold, 0, 1], [-gold, 0, -1]]) {
      const l = Math.hypot(1, gold);
      const [x, y0, z0] = [a / l, b / l, d / l];
      const [s, co] = [Math.sin(turn), Math.cos(turn)];
      const [y, z] = [y0 * co - z0 * s, y0 * s + z0 * co];
      if (z > -0.05) continue;
      const [x2, y2] = [x * 0.94 + y * 0.34, y * 0.94 - x * 0.34];
      g.beginPath();
      const flatY = Math.max(0.12, -z);
      g.ellipse(q.x + x2 * r, q.y - y2 * r, r * 0.3 * Math.min(1, 0.35 + flatY), r * 0.3 * flatY, Math.atan2(-y2, x2) + Math.PI / 2, 0, 7);
      g.fill();
    }
    g.restore();
  }
  /** where the ball comes down: the ring on the floor */
  function ring(p, a) {
    const n = 20;
    g.globalAlpha = a;
    for (let i = 0; i < n; i++) {
      const [s, e] = [(i / n) * 2 * Math.PI, ((i + 1) / n) * 2 * Math.PI];
      strip([p[0] + Math.cos(s) * 1.15, 0.03, p[2] + Math.sin(s) * 1.15], [p[0] + Math.cos(e) * 1.15, 0.03, p[2] + Math.sin(e) * 1.15], 0.13, "#fff");
    }
    g.globalAlpha = 1;
  }
  /** fire behind a car: trail is where its tail was, the newest first */
  function boost(trail, color) {
    g.globalCompositeOperation = "lighter";
    for (let i = trail.length - 1; i >= 0; i--) {
      const k = i / trail.length;
      glow(trail[i], 0.34 + k * 0.42, color, 0.85 * (1 - k));
      if (i < 4) glow(trail[i], 0.2, "#fff3c4", 0.8 - i * 0.18);
    }
    g.globalCompositeOperation = "source-over";
  }
  /** a goal, or two cars that hit each other. k 0..1 how far it has come @param {number[]} p @param {number} k @param {string} color @param {string} [kind] burst, rings, confetti, star */
  function bang(p, k, color, kind = "burst") {
    if (k <= 0 || k >= 1) return;
    const out = 1 - Math.pow(1 - k, 3);
    g.globalCompositeOperation = "lighter";
    glow(p, 9 * out + 3, color, 1.1 * (1 - k));
    glow(p, 4 * (1 - k) + 1, "#ffffff", 1.2 * (1 - k * 1.5));
    const n = kind === "rings" ? 26 : 54;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996;
      const y = 1 - (2 * (i + 0.5)) / n;
      const s = Math.sqrt(1 - y * y);
      const v = (kind === "star" ? (i % 5 ? 5 : 15) : 6 + 8 * noise(i * 3.7)) * out;
      const q = [p[0] + Math.cos(a) * s * v, Math.max(0.2, p[1] + y * v * 0.9 + 1.4 * out - (kind === "confetti" ? 9 : 5) * k * k), p[2] + Math.sin(a) * s * v * 0.8];
      if (kind === "confetti") continue;
      glow(q, 0.66 * (1 - k * 0.6), i % 3 ? color : "#ffffff", 1 - k);
    }
    g.globalCompositeOperation = "source-over";
    if (kind === "rings") for (const d of [0, 0.14, 0.28]) {
      const r = Math.max(0, out - d) * 15;
      const q = spot(p);
      if (!q || r <= 0) continue;
      g.globalAlpha = (1 - k) * 0.9;
      g.strokeStyle = lit(rgb(color), 1.4);
      g.lineWidth = Math.max(1, 0.35 * q.s * (1 - k));
      g.beginPath();
      g.ellipse(q.x, q.y, r * q.s, r * q.s * 0.92, 0, 0, 7);
      g.stroke();
      g.globalAlpha = 1;
    }
    if (kind === "confetti") for (let i = 0; i < 90; i++) {
      const a = i * 2.39996;
      const v = (3 + 11 * noise(i * 2.1)) * out;
      const q = spot([p[0] + Math.cos(a) * v, Math.max(0.1, p[1] + 8 * noise(i * 5.9) * out - 7 * k * k), p[2] + Math.sin(a) * v * 0.7]);
      if (!q) continue;
      const s = clamp(q.s * 0.26, 1.5, 9);
      g.globalAlpha = Math.min(1, (1 - k) * 2.5);
      g.fillStyle = ["#ffd23e", "#ff4f6d", "#3fc1ff", "#62e08a", "#ffffff", color][i % 6];
      g.fillRect(q.x, q.y, s, s * (0.3 + 0.7 * Math.abs(Math.sin(k * 22 + i))));
    }
    g.globalAlpha = 1;
  }
  /** smoke of a hit on the ball: a ring that opens */
  function thump(p, k, color = "#fff") {
    const q = spot(p);
    if (!q || k <= 0 || k >= 1) return;
    g.globalAlpha = 1 - k;
    g.strokeStyle = color;
    g.lineWidth = Math.max(1, 0.16 * q.s * (1 - k));
    g.beginPath();
    g.arc(q.x, q.y, (0.8 + 2.6 * k) * q.s, 0, 7);
    g.stroke();
    g.globalAlpha = 1;
  }

  return { look, spot, poly, strip, glow, place, weather, shadow, car, ball, ring, boost, bang, thump, P, team };
}

module.exports = { createStage, PLACES, BODIES, mesh, axes, rgb, lit, noise, clamp, lerp, W, H, F, R };
if (typeof ctx === "object" && ctx) ctx.boostStage = module.exports; // for clip.js, in the window
