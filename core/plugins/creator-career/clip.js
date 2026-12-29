"use strict";

/**
 * The little film of a BoosTok post (window): a short scene drawn live, seen from behind the car, for each kind of post.
 * Nothing is recorded or loaded; the same post always gives the same scene. clip(post) -> canvas. It rests while nobody
 * sees it, and stands still with "fewer animations" (rlc-lite).
 */
const W = 360;
const H = 560;
const LONG = 5.2; // seconds of a scene, then again
const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);
/** where something is at a time: [[t, x, y, z, turn?], ...] (x -1..1, y height, z 0 near .. 1 goal line) */
function at(track, t) {
  let i = 0;
  while (i < track.length - 2 && t > track[i + 1][0]) i++;
  const [a, b] = [track[i], track[Math.min(i + 1, track.length - 1)]];
  const k = ease(Math.max(0, Math.min(1, (t - a[0]) / Math.max(0.001, b[0] - a[0]))));
  return { x: lerp(a[1], b[1], k), y: lerp(a[2], b[2], k), z: lerp(a[3], b[3], k), r: lerp(a[4] || 0, b[4] || 0, k) };
}
const spot = (p) => {
  const s = 1 / (1 + 2.3 * p.z);
  const ground = H * 0.34 + H * 0.6 * s;
  return { x: W / 2 + p.x * W * 0.62 * s, y: ground - p.y * H * 0.62 * s, s, ground };
};

/** the scenes: ball, cars, when a goal falls, words that pop up. side: -1 or 1, k: a little different every time */
const SCENES = {
  goals: (side, k) => ({ ball: [[0, side * 0.9, 0.05, 0.55], [1.5, side * 0.3, 0.42 + k * 0.1, 0.42], [2.1, -side * 0.02, 0.5, 0.45], [3, -side * 0.1, 0.13, 1.02]], cars: [{ me: true, path: [[0, 0, 0, 0.05], [1, 0, 0, 0.18], [2.05, 0, 0.44, 0.36, side * 0.7], [3.1, -side * 0.1, 0.1, 0.6, side * 6.2], [4, -side * 0.2, 0, 0.7, side * 6.28]] }], hit: 2.05, goal: 3 }),
  hattrick: () => ({ cuts: 3, ball: [[0, 0.5, 0.05, 0.4], [0.7, 0.08, 0.25, 0.45], [1.25, -0.1, 0.12, 1.02]], cars: [{ me: true, path: [[0, 0, 0, 0.06], [0.66, 0.04, 0.2, 0.36, 0.4], [1.5, -0.05, 0, 0.6, 0]] }], hit: 0.7, goal: 1.25, count: true }),
  overtime: (side) => ({ slow: [2.2, 3.4], ball: [[0, side * 0.2, 0.9, 0.6], [2.4, 0, 0.34, 0.4], [3.3, side * 0.14, 0.2, 1.02]], cars: [{ me: true, path: [[0, -side * 0.5, 0, 0], [1.2, -side * 0.2, 0, 0.14], [2.4, 0, 0.28, 0.34, -side * 3.1], [3.6, side * 0.1, 0.02, 0.62, -side * 6.28]] }], hit: 2.4, goal: 3.3, clock: "+0:00", word: [3.35, "OVERTIME!"] }),
  passes: (side) => ({ ball: [[0, side * 0.5, 0.04, 0.24], [1.1, side * 0.55, 0.06, 0.3], [2.2, -side * 0.35, 0.36, 0.55], [3, side * 0.06, 0.1, 1.02]], cars: [{ me: true, path: [[0, side * 0.7, 0, 0.02], [1.05, side * 0.55, 0, 0.22], [3, side * 0.3, 0, 0.4]] }, { path: [[0, -side * 0.8, 0, 0.2], [2.15, -side * 0.36, 0.3, 0.48, -side * 0.5], [3.2, -side * 0.1, 0, 0.7]] }], hit: 1.05, goal: 3, word: [1.15, "PASS"] }),
  saves: (side) => ({ ball: [[0, -side * 0.3, 0.1, 0.95], [1.9, side * 0.12, 0.42, 0.12], [2.6, side * 1.1, 0.8, 0.3], [4, side * 1.7, 0.1, 0.6]], cars: [{ me: true, path: [[0, -side * 0.9, 0, 0.12], [1.1, -side * 0.5, 0, 0.1], [1.85, side * 0.06, 0.38, 0.1, side * 1.4], [3, side * 0.4, 0, 0.14, side * 6.28]] }, { foe: true, path: [[0, -side * 0.3, 0, 1], [1.8, -side * 0.1, 0, 0.6]] }], hit: 1.88, word: [1.95, "WHAT A SAVE!"] }),
  grind: (side) => ({ cuts: 3, ball: [[0, side * 0.4, 0.05, 0.4], [0.8, 0.02, 0.4, 0.44], [1.4, side * 0.5, 0.62, 1.02]], cars: [{ me: true, path: [[0, 0, 0, 0.06], [0.78, 0, 0.34, 0.36, 1.2], [1.5, 0, 0, 0.5, 3]] }], hit: 0.8, tries: true }),
  demo: (side) => ({ bang: 1.9, ball: [[0, -side * 0.7, 0.04, 0.6], [4, -side * 0.6, 0.04, 0.64]], cars: [{ me: true, path: [[0, -side * 0.2, 0, 0], [1.9, side * 0.2, 0, 0.42], [3.6, side * 0.5, 0, 0.9]] }, { foe: true, path: [[0, side * 1, 0, 0.7], [1.9, side * 0.22, 0, 0.46]] }], word: [1.95, "DEMO!"] }),
  fail: (side) => ({ ball: [[0, 0.02, 0.02, 0.72], [2.3, 0.02, 0.02, 0.74], [5, 0.06, 0.02, 0.78]], cars: [{ me: true, path: [[0, 0, 0, 0.02], [1.7, 0, 0, 0.45], [2.1, side * 0.16, 0.12, 0.66, side], [3.2, side * 0.62, 0, 1.0, side * 5.4]] }], word: [2.5, "..."] }),
};

function rounded(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
}
function arena(g, tone) {
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, tone.sky);
  sky.addColorStop(0.36, "#101a33");
  sky.addColorStop(1, "#070b16");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // the crowd and the lights
  for (let i = 0; i < 90; i++) {
    g.fillStyle = `rgba(${150 + (i * 37) % 100}, ${160 + (i * 53) % 90}, 255, ${0.1 + ((i * 7) % 10) / 40})`;
    g.fillRect((i * 83) % W, H * 0.13 + ((i * 47) % 90), 2, 2);
  }
  const far = spot({ x: 0, y: 0, z: 1 });
  g.fillStyle = "#12342c";
  g.beginPath();
  for (const [x, z] of [[-1, 1], [1, 1], [1.35, 0], [-1.35, 0]]) {
    const p = spot({ x, y: 0, z });
    g.lineTo(p.x, z ? p.y : H);
  }
  g.fill();
  g.strokeStyle = "rgba(255, 255, 255, .13)";
  g.lineWidth = 1.5;
  for (const z of [0.1, 0.25, 0.45, 0.7, 1]) {
    const [a, b] = [spot({ x: -1.3, y: 0, z }), spot({ x: 1.3, y: 0, z })];
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.stroke();
  }
  // the back wall and the goal
  const [l, r] = [spot({ x: -1, y: 0, z: 1 }), spot({ x: 1, y: 0, z: 1 })];
  g.fillStyle = "rgba(60, 90, 160, .22)";
  g.fillRect(l.x, far.y - 92, r.x - l.x, 92);
  g.fillStyle = tone.goal;
  g.globalAlpha = 0.28;
  g.fillRect(W / 2 - 43, far.y - 38, 86, 38);
  g.globalAlpha = 1;
  g.strokeStyle = tone.goal;
  g.lineWidth = 3;
  g.strokeRect(W / 2 - 43, far.y - 38, 86, 38);
}
function car(g, p, tone, foe, boost, t) {
  const q = spot(p);
  const k = q.s * 1.25;
  g.fillStyle = "rgba(0, 0, 0, .35)";
  g.beginPath();
  g.ellipse(q.x, q.ground, 40 * k, 9 * k, 0, 0, 7);
  g.fill();
  g.save();
  g.translate(q.x, q.y - 16 * k);
  g.rotate(p.r);
  g.scale(k, k);
  if (boost) {
    for (const x of [-13, 13]) {
      const n = 30 + 14 * Math.sin(t * 60 + x);
      const fire = g.createLinearGradient(0, 10, 0, 14 + n);
      fire.addColorStop(0, "#fff6c9");
      fire.addColorStop(0.35, tone.fire);
      fire.addColorStop(1, "rgba(255, 90, 20, 0)");
      g.fillStyle = fire;
      g.beginPath();
      g.moveTo(x - 6, 10);
      g.lineTo(x + 6, 10);
      g.lineTo(x, 14 + n);
      g.fill();
    }
  }
  g.fillStyle = "#0a0c12";
  rounded(g, -37, 2, 12, 18, 3);
  rounded(g, 25, 2, 12, 18, 3);
  g.fillStyle = foe ? "#ff8a2b" : tone.car;
  rounded(g, -33, -9, 66, 21, 7);
  g.beginPath();
  g.moveTo(-23, -8);
  g.lineTo(-15, -25);
  g.lineTo(15, -25);
  g.lineTo(23, -8);
  g.fill();
  g.fillStyle = "#0e1728";
  g.beginPath();
  g.moveTo(-17, -10);
  g.lineTo(-11, -21);
  g.lineTo(11, -21);
  g.lineTo(17, -10);
  g.fill();
  g.fillStyle = "#ff3b3b";
  rounded(g, -30, -4, 12, 4, 2);
  rounded(g, 18, -4, 12, 4, 2);
  g.fillStyle = "rgba(255, 255, 255, .28)";
  g.fillRect(-28, -8, 56, 2);
  g.restore();
}
function ball(g, p, t) {
  const q = spot(p);
  const r = 27 * q.s * 1.25;
  g.fillStyle = "rgba(0, 0, 0, .3)";
  g.beginPath();
  g.ellipse(q.x, q.ground, r * 0.9, r * 0.24, 0, 0, 7);
  g.fill();
  const c = g.createRadialGradient(q.x - r * 0.35, q.y - r * 1.4, r * 0.15, q.x, q.y - r, r * 1.1);
  c.addColorStop(0, "#fff");
  c.addColorStop(0.55, "#aeb9cc");
  c.addColorStop(1, "#4a5468");
  g.fillStyle = c;
  g.beginPath();
  g.arc(q.x, q.y - r, r, 0, 7);
  g.fill();
  g.strokeStyle = "rgba(30, 40, 60, .55)";
  g.lineWidth = Math.max(1, r * 0.09);
  for (const a of [0, 2.1, 4.2]) {
    g.beginPath();
    g.arc(q.x + Math.cos(a + t * 5) * r * 0.45, q.y - r + Math.sin(a + t * 5) * r * 0.45, r * 0.33, 0, 7);
    g.stroke();
  }
  return { x: q.x, y: q.y - r, r };
}
function word(g, text, k, y, size) {
  g.save();
  g.translate(W / 2, y);
  g.scale(1 + 0.5 * Math.max(0, 1 - k * 6), 1 + 0.5 * Math.max(0, 1 - k * 6));
  g.rotate(-0.05);
  g.globalAlpha = Math.min(1, k * 8);
  g.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  g.textAlign = "center";
  g.lineWidth = 8;
  g.lineJoin = "round";
  g.strokeStyle = "#05070d";
  g.strokeText(text, 0, 0);
  g.fillStyle = "#fff";
  g.fillText(text, 0, 0);
  g.restore();
}
/** a desk at night: nobody drives in this one */
function desk(g, t, tone) {
  const hue = (t * 40) % 360;
  g.fillStyle = "#0a0d16";
  g.fillRect(0, 0, W, H);
  const glow = g.createRadialGradient(W / 2, 250, 20, W / 2, 250, 260);
  glow.addColorStop(0, `hsla(${hue}, 90%, 60%, .5)`);
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  g.fillStyle = glow;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#1b2130";
  g.fillRect(0, 370, W, 12);
  g.fillStyle = "#05070c";
  rounded(g, 62, 172, 236, 140, 8);
  g.save();
  g.beginPath();
  g.rect(70, 180, 220, 124);
  g.clip();
  g.translate(70, 170);
  g.scale(220 / W, 220 / W);
  arena(g, tone);
  const s = SCENES.goals(1, 0.5);
  const at1 = (t * 1.2) % 4;
  car(g, at(s.cars[0].path, at1), tone, false, at1 > 0.6 && at1 < 2.4, t);
  ball(g, at(s.ball, at1), t);
  g.restore();
  g.fillStyle = "#05070c";
  g.fillRect(168, 312, 24, 52);
  for (let i = 0; i < 12; i++) {
    g.fillStyle = `hsl(${(hue + i * 24) % 360}, 90%, 58%)`;
    rounded(g, 92 + i * 15, 350, 11, 7, 2);
  }
  g.fillStyle = "#e8edf5";
  rounded(g, 40, 330, 26, 40, 4);
  g.fillStyle = `rgba(255, 255, 255, ${0.25 + 0.15 * Math.sin(t * 3)})`;
  g.fillRect(48, 306 - ((t * 14) % 16), 3, 16);
  g.fillRect(56, 300 - ((t * 11) % 18), 3, 14);
}

/** the user's own scenes (logic.js KINDS) are told by the same films */
const FILM = { title: "goals", otGoal: "overtime", zeroGoal: "overtime", lateGoal: "goals", hatTrick: "hattrick", epicSave: "saves", wall: "saves", goal: "goals", save: "saves", funny: "fail" };

/** @param {any} post { id, kind, color? } */
function clip(post) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.className = "bt-film";
  const g = /** @type {CanvasRenderingContext2D} */ (canvas.getContext("2d"));
  if (!g || typeof g.roundRect !== "function") return canvas;
  const n = [...`${post.id}${post.kind}${post.name || ""}`].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 11);
  const HUES = [205, 268, 340, 158, 28, 190, 300];
  const hue = HUES[n % HUES.length];
  const tone = { sky: `hsl(${hue}, 55%, 24%)`, car: post.color || `hsl(${hue}, 85%, 58%)`, fire: ["#ff9b2f", "#5cc8ff", "#ff5fd2", "#7dff8a"][n % 4], goal: n % 2 ? "#ff9a3c" : "#4aa8ff" };
  const make = SCENES[post.kind] || SCENES[FILM[/** @type {keyof typeof FILM} */ (post.kind)]];
  const s = make ? make(n % 3 ? 1 : -1, (n % 10) / 10) : null;
  const born = performance.now() - (post.still ? 0 : (n % 700));
  function draw(time) {
    if (!s) return desk(g, time, tone);
    const cuts = s.cuts || 1;
    const part = LONG / cuts;
    const cut = Math.floor(time / part) % cuts;
    let t = time % part;
    if (s.slow && t > s.slow[0]) t = t < s.slow[1] + (s.slow[1] - s.slow[0]) ? s.slow[0] + (t - s.slow[0]) / 2 : t - (s.slow[1] - s.slow[0]);
    const goal = s.tries ? (cut === 2 ? 1.4 : 0) : s.goal;
    const since = goal ? t - goal : -1;
    const boom = s.bang ? t - s.bang : -1;
    const shake = boom > 0 && boom < 0.5 ? (0.5 - boom) * 18 : since > 0 && since < 0.45 ? (0.45 - since) * 16 : s.hit && Math.abs(t - s.hit) < 0.09 ? 4 : 0;
    g.save();
    g.translate(Math.sin(time * 90) * shake, Math.cos(time * 71) * shake);
    if (cuts > 1) {
      g.translate(W / 2, H / 2);
      g.scale(cut === 1 ? -1.04 : 1.04, 1.04); // every cut from the other side
      g.translate(-W / 2, -H / 2);
    }
    arena(g, tone);
    const track = s.tries && cut < 2 ? s.ball : s.tries ? [...s.ball.slice(0, 2), [1.4, 0.02, 0.12, 1.02]] : s.ball;
    const cars = s.cars.filter((c) => !(boom > 0 && c.foe)).map((c) => ({ c, p: at(c.path, t) })).sort((a, b) => b.p.z - a.p.z);
    const where = at(track, t);
    const behind = cars.filter((x) => x.p.z >= where.z);
    const front = cars.filter((x) => x.p.z < where.z);
    const one = (x) => car(g, x.p, tone, x.c.foe, t > 0.25 && (!s.hit || t < s.hit + 0.35), time);
    behind.forEach(one);
    if (since < 0 || !goal) {
      const last = at(track, Math.max(0, t - 0.09));
      const [a, b] = [spot(last), spot(where)];
      if (s.hit && t > s.hit) {
        g.strokeStyle = "rgba(255, 255, 255, .35)";
        g.lineWidth = 18 * b.s;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(a.x, a.y - 30 * a.s);
        g.lineTo(b.x, b.y - 30 * b.s);
        g.stroke();
      }
      ball(g, where, time);
    }
    front.forEach(one);
    if (s.hit && t > s.hit && t < s.hit + 0.28) {
      const p = spot(at(track, s.hit));
      g.strokeStyle = `rgba(255, 255, 255, ${1 - (t - s.hit) / 0.28})`;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(p.x, p.y - 26 * p.s, 14 + (t - s.hit) * 190, 0, 7);
      g.stroke();
    }
    if (since > 0 || boom > 0) {
      const p = spot(boom > 0 ? at(s.cars[1].path, s.bang) : at(track, goal));
      const k = Math.min(1, Math.max(since, boom) / 1.1);
      for (let i = 0; i < 46; i++) {
        const a = i * 2.399;
        const far = (26 + ((i * 29) % 120)) * (1 - Math.pow(1 - k, 3));
        g.fillStyle = i % 3 ? tone.fire : "#fff";
        g.globalAlpha = 1 - k;
        g.beginPath();
        g.arc(p.x + Math.cos(a) * far, p.y - 16 + Math.sin(a) * far * 0.8 + k * k * 40, 4.5 - k * 3, 0, 7);
        g.fill();
      }
      g.globalAlpha = Math.max(0, 0.55 - Math.max(since, boom) * 2.2);
      g.fillStyle = "#fff";
      g.fillRect(0, 0, W, H);
      g.globalAlpha = 1;
    }
    g.restore();
    if (since > 0.05) word(g, s.count ? `${cut + 1}/3` : s.tries ? "FINALLY" : "GOAL!", since, H * 0.3, 46);
    if (s.tries && cut < 2 && t > 1.35) word(g, `#${(n % 300) + cut * 97 + 12}`, t - 1.35, H * 0.3, 40);
    if (s.word && t > s.word[0] && !(since > 0.05)) word(g, s.word[1], t - s.word[0], H * 0.27, s.word[1].length > 8 ? 34 : 46);
    if (s.clock) {
      g.fillStyle = "rgba(4, 7, 14, .75)";
      rounded(g, W / 2 - 44, 20, 88, 30, 8);
      g.fillStyle = "#ff6a5f";
      g.font = "700 20px Arial, sans-serif";
      g.textAlign = "center";
      g.fillText(s.clock, W / 2, 42);
    }
  }
  const still = () => document.documentElement.classList.contains("rlc-lite") || matchMedia("(prefers-reduced-motion: reduce)").matches;
  draw(still() ? 2.05 : (performance.now() - born) / 1000);
  let last = 0;
  let seen = false;
  const tick = (now) => {
    if (!canvas.isConnected) return seen ? undefined : void (now - born < 4000 && requestAnimationFrame(tick)); // (gone for good)
    seen = true;
    if (still()) return;
    if (now - last > 30 && canvas.getClientRects().length) {
      last = now;
      draw((now - born) / 1000);
    }
    requestAnimationFrame(tick);
  };
  if (!still()) requestAnimationFrame(tick);
  return canvas;
}

module.exports = { clip, at, spot, SCENES };
if (typeof ctx === "object" && ctx) ctx.boostClip = module.exports; // for boostok-ui.js, in the window
