"use strict";

/**
 * The little film of a BoosTok post (window), drawn live: a play (film-plays.js) on a pitch in three dimensions
 * (film-stage.js), cut from several cameras with slow motion, or one of the films that are no play (a garage, a new
 * rank, a desk at night ...). Nothing is recorded or loaded; the same post always gives the same film.
 *
 * clip(post) -> canvas, with canvas.film: { len, time, playing, toggle(), play(), pause(), marks, tune, onTick, onState }.
 * It rests while nobody sees it and goes on where it was, also when its canvas is put somewhere else on the page; with
 * "fewer animations" (rlc-lite) it waits for a press. post.still: one small picture for a grid.
 *
 * post: { id, kind, name, play?, colors?, place?, over?: words in the picture, rank?, tries?, still? }
 */
const S = typeof ctx === "object" && ctx && ctx.boostStage ? ctx.boostStage : typeof require === "function" ? require("./film-stage") : null;
const Y = typeof ctx === "object" && ctx && ctx.boostPlays ? ctx.boostPlays : typeof require === "function" ? require("./film-plays") : null;
const { W, H, F, noise, clamp, lerp, rgb, lit } = S;
const ease = (k) => k * k * (3 - 2 * k);
const PI2 = Math.PI * 2;

const PAINT = [["#e5322e", "#15171c"], ["#1f7cf2", "#f4f6fa"], ["#f2b705", "#15171c"], ["#16a765", "#eafff3"], ["#8b3ff5", "#f6f0ff"], ["#f2f4f8", "#e0392f"], ["#1b1e27", "#ff7a1a"], ["#ff5fa8", "#fff4fa"], ["#0fb5c9", "#10202a"], ["#ff7a1a", "#1b1e27"], ["#3a4664", "#7fe0ff"], ["#c9f24b", "#1d2410"]];
const FIRE = ["#ff8a2b", "#39b6ff", "#ff5fd2", "#7dff8a", "#ffd34a", "#b07bff"];
const BOOM = ["burst", "rings", "confetti", "star"];
const OPEN = ["night", "day", "dusk", "neon", "snow", "rain", "desert", "beach", "space", "temple"];
const RANKS = ["platinum", "diamond", "champion", "grand-champion", "supersonic-legend"];

/** a number of a post's own: letters to one big number */
function numberOf(x) {
  let n = [...String(x)].reduce((a, c) => (a * 33 + c.charCodeAt(0)) >>> 0, 11);
  // (names that differ by one letter would give films that look alike)
  n = Math.imul(n ^ (n >>> 15), 0x85ebca6b) >>> 0;
  n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35) >>> 0;
  return (n ^ (n >>> 16)) >>> 0;
}
/** which play a post shows */
function playOf(post, n) {
  if (post.play && (Y.PLAYS[post.play] || Y.ROOMS.includes(post.play))) return post.play;
  const list = Y.KINDS[post.kind] || Y.KINDS[Y.OWN[post.kind]] || Y.KINDS.goals;
  return list[n % list.length];
}

/** a post after another one: when both would show the same play, this one takes the next of its kind @param {any} post @param {any} before */
function unlike(post, before) {
  const of = (p) => playOf(p, numberOf(`${p.id}${p.kind}${p.name || ""}`));
  const name = of(post);
  if (!before || post.play || name !== of(before)) return post;
  const list = Y.KINDS[post.kind] || Y.KINDS[Y.OWN[post.kind]] || Y.KINDS.goals;
  return list.length > 1 ? { ...post, play: list[(list.indexOf(name) + 1) % list.length] } : post;
}

// ------------------------------------------------------------------ words in the picture

function rounded(g, x, y, w, h, r) {
  g.beginPath();
  if (g.roundRect) g.roundRect(x, y, w, h, r);
  else g.rect(x, y, w, h);
  g.fill();
}
/** one big word that jumps in; k: seconds since then */
function shout(g, text, k, y, size) {
  const s = 1 + 0.55 * Math.max(0, 1 - k * 7);
  g.save();
  g.translate(W / 2, y);
  g.rotate(-0.045);
  g.globalAlpha = Math.min(1, k * 9);
  g.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
  const wide = g.measureText(text).width || 1;
  g.scale(s * Math.min(1, (W - 50) / wide), s * Math.min(1, (W - 50) / wide));
  g.textAlign = "center";
  g.lineJoin = "round";
  g.lineWidth = 9;
  g.strokeStyle = "#05070d";
  g.strokeText(text, 0, 0);
  g.fillStyle = "#fff";
  g.fillText(text, 0, 0);
  g.restore();
}
/** words broken into lines that fit */
function linesOf(g, text, wide) {
  const out = [""];
  for (const w of String(text).split(/\s+/)) {
    const next = out[out.length - 1] ? `${out[out.length - 1]} ${w}` : w;
    if (g.measureText(next).width > wide && out[out.length - 1]) out.push(w);
    else out[out.length - 1] = next;
  }
  return out.slice(0, 3);
}
/** the words a post writes into its film, in one of the three ways people do that */
function hook(g, text, look, y) {
  g.save();
  g.textAlign = "center";
  g.font = `800 25px "Segoe UI", Arial, sans-serif`;
  const list = linesOf(g, text, W - 64);
  list.forEach((l, i) => {
    const at = y + i * 35;
    if (look === 0) {
      g.lineJoin = "round";
      g.lineWidth = 6;
      g.strokeStyle = "rgba(0,0,0,.85)";
      g.strokeText(l, W / 2, at);
      g.fillStyle = "#fff";
    } else {
      const w = g.measureText(l).width + 24;
      g.fillStyle = look === 1 ? "#fff" : "#fe2c55";
      rounded(g, W / 2 - w / 2, at - 26, w, 36, 7);
      g.fillStyle = look === 1 ? "#111" : "#fff";
    }
    g.fillText(l, W / 2, at);
  });
  g.restore();
}
const pill = (g, x, y, w, h, fill) => ((g.fillStyle = fill), rounded(g, x, y, w, h, 6));
/** the score and the clock, as over a match */
function board(g, o) {
  g.save();
  g.font = "800 17px Arial, sans-serif";
  g.textAlign = "center";
  pill(g, W / 2 - 76, 18, 152, 30, "rgba(6,9,18,.72)");
  pill(g, W / 2 - 76, 18, 38, 30, o.mine);
  pill(g, W / 2 + 38, 18, 38, 30, o.other);
  g.fillStyle = "#fff";
  g.fillText(String(o.score[0]), W / 2 - 57, 39);
  g.fillText(String(o.score[1]), W / 2 + 57, 39);
  g.fillStyle = o.hot ? "#ff6a5f" : "#fff";
  g.fillText(o.clock, W / 2, 39);
  g.restore();
}

// ------------------------------------------------------------------ a play, filmed

/** @param {any} post @param {number} n @param {CanvasRenderingContext2D} g */
function pitchFilm(post, n, g) {
  const r = (i) => noise((n % 9973) + i * 17.31);
  const name = playOf(post, n);
  const side = r(1) < 0.5 ? 1 : -1;
  const play = Y.PLAYS[name](side, r(2));
  const blue = r(3) < 0.5;
  const [mine, other] = blue ? ["#2f8dff", "#ff8a2a"] : ["#ff8a2a", "#2f8dff"];
  const stage = S.createStage(g, { place: post.place || OPEN[Math.floor(r(4) * OPEN.length)], seed: 1 + Math.floor(r(5) * 90), orange: play.own ? mine : other, blue: play.own ? other : mine });
  const bodies = Object.keys(S.BODIES);
  const paint = post.colors || PAINT[Math.floor(r(6) * PAINT.length)];
  const fire = FIRE[Math.floor(r(7) * FIRE.length)];
  const look = play.cars.map((c, i) => ({
    body: bodies[Math.floor(Math.pow(r(20 + i), 1.5) * bodies.length)],
    color: i === 0 ? paint[0] : c.foe ? other : mine,
    second: i === 0 ? paint[1] : ["#15171c", "#f2f4f8"][i % 2],
    rim: i === 0 ? fire : "#cfd6e2",
  }));
  const me = (t) => Y.carAt(play.cars[0].k, clamp(t, 0, play.len));
  const ballAt = (t) => Y.ballAt(play.ball, clamp(t, 0, play.len), me);
  const key = play.bang || (play.hit || []).slice(-1)[0] || play.len * 0.45;
  const end = play.goal || play.bang || key;
  const keyAt = play.bang ? me(play.bang).p : ballAt(key);

  // ---------------------------------------------------------------- the cameras

  const CAMS = {
    /** behind the car, the ball in sight: as one plays it */
    chase(t, _k, back = 5.2, up = 2.1) {
      const dir = [0, 0];
      for (const d of [0, 0.1, 0.2, 0.3, 0.42]) {
        const u = clamp(t - d, 0, play.len);
        const [c, b, q] = [me(u).p, ballAt(Math.min(u, play.goal || 99)), me(u + 0.08).p];
        const [bx, bz, vx, vz] = [b[0] - c[0], b[2] - c[2], q[0] - c[0], q[2] - c[2]];
        const [bl, vl] = [Math.hypot(bx, bz) || 1, Math.hypot(vx, vz) || 1];
        const k = clamp((bl - 2.5) / 7, 0, 0.85);
        dir[0] += lerp(vx / vl, bx / bl, k);
        dir[1] += lerp(vz / vl, bz / bl, k);
      }
      const l = Math.hypot(dir[0], dir[1]) || 1;
      const D = [dir[0] / l, dir[1] / l];
      const c = me(t).p;
      const b = ballAt(Math.min(t, play.goal || 99));
      const far = Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]);
      const w = clamp(0.3 + far / 50, 0.3, 0.62);
      const at = [clamp(c[0] - D[0] * back, -F.x + 0.6, F.x - 0.6), Math.max(0.7, c[1] + up - clamp((b[1] - c[1]) * 0.16, -0.6, 1.5)), clamp(c[2] - D[1] * back, -60, F.z - 0.6)];
      stage.look(at, [lerp(c[0] + D[0] * 5, b[0], w), lerp(c[1] + 1, b[1], w), lerp(c[2] + D[1] * 5, b[2], w)], 1.22);
    },
    /** the same from further back: the whole attack */
    high: (t) => CAMS.chase(t, 0, 9, 5),
    /** from the stand, near */
    side(t) {
      const [c, b] = [me(t).p, ballAt(Math.min(t, play.goal || 99))];
      const m = [lerp(c[0], b[0], 0.5), lerp(c[1], b[1], 0.5), lerp(c[2], b[2], 0.5)];
      const at = [-side * (F.x - 3), 4.4, clamp(keyAt[2] - 10, -20, 30)];
      const d = Math.hypot(at[0] - m[0], at[2] - m[2]);
      stage.look(at, [m[0], m[1] + 0.3, m[2]], clamp(d / 13, 1.1, 2.6));
    },
    /** out of the net */
    net(t) {
      const b = ballAt(Math.min(t, play.goal || 99));
      const c = me(t).p;
      stage.look([side * 5.5, 1.3, F.z + 2.2], [lerp(b[0], c[0], 0.35), lerp(b[1], c[1], 0.35) + 1.2, Math.min(38, lerp(b[2], c[2], 0.35))], 1.5);
    },
    /** lying on the grass where it happens */
    low(t) {
      const c = me(t).p;
      const b = ballAt(Math.min(t, play.goal || 99));
      stage.look([keyAt[0] + side * 5, 0.5, Math.min(F.z - 1, keyAt[2] + 3.4)], [lerp(c[0], b[0], 0.45), lerp(c[1], b[1], 0.45) + 0.5, lerp(c[2], b[2], 0.45)], 1.25, side * 5);
    },
    /** once around the moment itself */
    orbit(t, k) {
      const a = (r(8) * 360 + 130 * k) * (Math.PI / 180);
      const c = play.bang ? keyAt : me(key).p;
      const m = [lerp(keyAt[0], c[0], 0.5), lerp(keyAt[1], c[1], 0.5), lerp(keyAt[2], c[2], 0.5)];
      stage.look([m[0] + Math.sin(a) * 5.4, Math.max(0.6, m[1] + 0.9), m[2] + Math.cos(a) * 5.4], m, 1.35);
    },
    /** out of a helicopter */
    sky(t) {
      const b = ballAt(Math.min(t, play.goal || 99));
      const c = me(t).p;
      const m = [lerp(b[0], c[0], 0.5), 0, lerp(b[2], c[2], 0.5)];
      stage.look([m[0] * 0.6, 17, m[2] - 12], m, 1.55);
    },
  };

  // ---------------------------------------------------------------- the cut

  /** the shots: from, to (in the play), how fast, which camera, what stands over it */
  const after = Math.min(play.len, end + 1.15);
  // (from the grass one sees only what happens near it)
  const pick = (list, i) => ((l) => l[Math.floor(r(i) * l.length)])(keyAt[1] > 3.6 ? ["side", "net", "orbit"].filter((x) => list.includes(x) || x === "side") : list);
  /** @type {{ a: number, b: number, v: number, cam: string, tag?: string, miss?: boolean }[]} */
  let shots;
  if (post.kind === "grind" && play.goal && r(9) < 0.75) {
    // the ones that did not go in, always faster, then the one
    const upTo = Math.min(play.len, key + 0.75);
    shots = [{ a: Math.max(0, key - 1.1), b: upTo, v: 1.15, cam: "chase", miss: true }, { a: Math.max(0, key - 0.9), b: upTo, v: 1.5, cam: pick(["side", "low"], 10), miss: true }, { a: Math.max(0, key - 0.7), b: upTo, v: 1.9, cam: "chase", miss: true }, { a: 0, b: after, v: 1, cam: "chase" }, { a: Math.max(0, key - 0.5), b: after, v: 0.5, cam: pick(["low", "side"], 11), tag: "slow" }];
  } else if (name === "party") shots = [{ a: 0, b: 2, v: 1, cam: "ring" }, { a: 2, b: 4, v: 1, cam: "ring2" }, { a: 4, b: 6, v: 1, cam: "ring" }];
  else if (!play.goal && !play.bang && !play.own) shots = [{ a: 0, b: play.len, v: 1, cam: "chase" }, { a: play.len * 0.22, b: play.len * 0.62, v: 0.5, cam: pick(["side", "low"], 10), tag: "slow" }];
  else {
    const e = Math.floor(r(9) * 4);
    const back = Math.max(0, key - 0.75);
    if (e === 0) shots = [{ a: 0, b: after, v: 1, cam: "chase" }, { a: back, b: after, v: 0.55, cam: pick(["side", "net", "low"], 10), tag: "slow" }];
    else if (e === 1) shots = [{ a: 0, b: key, v: 1, cam: "chase" }, { a: key, b: key + 0.24, v: 0.16, cam: "orbit" }, { a: key + 0.24, b: after, v: 1, cam: "chase" }, { a: back, b: after, v: 0.7, cam: pick(["sky", "side"], 11), tag: "slow" }];
    else if (e === 2) shots = [{ a: back, b: key + 0.06, v: 1.1, cam: "chase" }, { a: back, b: key + 0.06, v: 1.1, cam: "side" }, { a: back, b: key + 0.06, v: 1.1, cam: pick(["low"], 10) === "low" ? "low" : "net" }, { a: 0, b: after, v: 1, cam: "chase" }];
    else shots = [{ a: 0, b: Math.max(0.3, key - 0.5), v: 1, cam: "high" }, { a: Math.max(0.3, key - 0.5), b: after, v: 0.85, cam: "chase" }, { a: back, b: after, v: 0.5, cam: pick(["net", "low"], 10), tag: "slow" }];
  }
  let len = 0;
  for (const s of shots) ((s.at = len), (len += (s.b - s.a) / s.v));
  /** what is heard, in the film's own time */
  const marks = [];
  for (const s of shots) {
    const into = (t) => s.at + (t - s.a) / s.v;
    marks.push({ t: s.at, k: "cut" });
    for (const t of play.hit || []) if (t >= s.a && t < s.b) marks.push({ t: into(t), k: "hit" });
    if (play.goal && !s.miss && play.goal >= s.a && play.goal < s.b) marks.push({ t: into(play.goal), k: "goal" });
    if (play.bang && play.bang >= s.a && play.bang < s.b) marks.push({ t: into(play.bang), k: "bang" });
    for (const [a, b] of play.cars[0].boost || []) if (b > s.a && a < s.b) marks.push({ t: into(Math.max(a, s.a)), to: into(Math.min(b, s.b)), k: "boost" });
  }
  marks.sort((a, b) => a.t - b.t);

  const boom = BOOM[Math.floor(r(12) * BOOM.length)];
  const scores = (() => {
    const a = Math.floor(r(13) * 4);
    return post.kind === "hattrick" || post.kind === "hatTrick" ? [2, Math.floor(r(14) * 3)] : play.hud === "clock" || post.kind === "overtime" || post.kind === "otGoal" ? [a, a] : play.own ? [a + 1, a] : [a, Math.floor(r(14) * 4)];
  })();
  const left = 8 + Math.floor(r(15) * 280);
  const tries = post.tries ? Math.max(1, post.tries - 3) : 40 + Math.floor(r(16) * 700);
  const bars = r(17) < 0.16;
  const grey = r(18) < 0.1;
  const words = post.over ? { text: post.over, look: Math.floor(r(19) * 3) } : null;

  function scene(t, s, k, time) {
    if (s.cam.startsWith("ring")) {
      const a = (s.cam === "ring" ? 40 : 200) + time * 26;
      const h = s.cam === "ring" ? 4.2 : 1.5;
      const d = s.cam === "ring" ? 14 : 10.5;
      stage.look([Math.sin((a * Math.PI) / 180) * d, h, 12 + Math.cos((a * Math.PI) / 180) * d], [0, 1.5, 12], 1.5);
    } else CAMS[s.cam](t, k);
    const gone = play.goal && !s.miss && t > play.goal;
    const since = gone ? t - play.goal : play.bang && t > play.bang ? t - play.bang : -1;
    stage.place(time, gone ? 1 : name === "party" ? 0.7 : 0.15);
    const b = s.miss && t > key ? offTarget(t, s) : ballAt(t);
    const list = play.cars.map((c, i) => ({ c, i, x: Y.carAt(c.k, clamp(t, 0, play.len)) })).filter((x) => !(x.c.until && t > x.c.until));
    for (const x of list) stage.shadow(x.x.p, 0.95, 0.42);
    if (!gone) {
      stage.shadow(b, 0.95, 0.4);
      if (b[1] > 2) stage.ring(b, 0.5);
    }
    for (const x of list) {
      const on = (x.c.boost || []).find(([a, z]) => t >= a && t < z + 0.24);
      if (on) {
        const trail = [];
        for (let i = 0; i < 11; i++) {
          const u = t - i * 0.022;
          if (u < on[0] || u > on[1]) continue;
          const y = Y.carAt(x.c.k, Math.max(0, u));
          const A = S.axes(y.yaw, y.pitch, y.roll);
          trail.push([0, 1, 2].map((j) => y.p[j] - A.f[j] * 1.08 + (j === 1 ? 0.42 : 0)));
        }
        if (trail.length) stage.boost(trail, x.i ? (x.c.foe ? "#ff8a2b" : "#39b6ff") : fire);
      }
      if (x.c.fast) wake(x.c, t);
    }
    const eye = stage.spot;
    const things = list.map((x) => ({ d: (eye([x.x.p[0], x.x.p[1] + 0.4, x.x.p[2]]) || { d: 0 }).d, run: () => stage.car({ ...x.x, ...look[x.i] }) }));
    if (!gone) things.push({ d: (eye(b) || { d: 0 }).d, run: () => {
      const hit = (play.hit || []).filter((y) => y <= t).pop();
      if (hit != null && t - hit < 0.9 && !s.miss) tail(t, hit);
      stage.ball(b, b[2] * 0.9 + t * 1.5);
    } });
    things.sort((p, q) => q.d - p.d).forEach((x) => x.run());
    for (const y of play.hit || []) if (t > y && t < y + 0.3) stage.thump(ballAt(y), (t - y) / 0.3);
    if (since > 0) {
      const p = play.bang ? [keyAt[0], 1, keyAt[2]] : ballAt(play.goal);
      stage.bang([p[0], Math.max(1, p[1]), Math.min(p[2], F.z + 1)], since / 1.25, play.bang ? "#ff9a3c" : play.own ? other : fire, play.bang ? "burst" : boom);
    }
    stage.weather(time);
    return since;
  }
  /** light behind a ball that flies */
  function tail(t, hit) {
    g.globalCompositeOperation = "lighter";
    for (let i = 1; i < 9; i++) {
      const u = t - i * 0.03;
      if (u < hit) break;
      stage.glow(ballAt(u), 1.05 - i * 0.07, "#cfe4ff", 0.34 * (1 - i / 9));
    }
    g.globalCompositeOperation = "source-over";
  }
  /** the white lines behind somebody who is as fast as it gets */
  function wake(c, t) {
    for (let i = 1; i < 9; i++) {
      const [p, q] = [Y.carAt(c.k, Math.max(0, t - i * 0.05)), Y.carAt(c.k, Math.max(0, t - i * 0.05 - 0.05))];
      const [A, B] = [S.axes(p.yaw, 0, 0), S.axes(q.yaw, 0, 0)];
      g.globalAlpha = 0.5 * (1 - i / 9);
      for (const s of [-0.5, 0.5]) stage.strip([p.p[0] + A.r[0] * s - A.f[0], p.p[1] + 0.12, p.p[2] + A.r[2] * s - A.f[2]], [q.p[0] + B.r[0] * s - B.f[0], q.p[1] + 0.12, q.p[2] + B.r[2] * s - B.f[2]], 0.12, "#dff1ff");
    }
    g.globalAlpha = 1;
  }
  /** a try that goes past the goal */
  function offTarget(t, s) {
    const a = ballAt(key);
    const k = (t - key) / 0.95;
    return [a[0] + side * (s.at > 2 ? -17 : 15) * k, Math.max(0.95, a[1] + 5 * k - 2.5 * k * k), a[2] + (F.z - a[2]) * k * 0.96];
  }

  return {
    len, marks, name,
    still: () => {
      const s = shots.find((x) => !x.miss && x.b > key && x.a < key) || shots[0];
      return s.at + (clamp(key - 0.14, s.a, s.b) - s.a) / s.v;
    },
    draw(time) {
      let i = shots.length - 1;
      while (i > 0 && time < shots[i].at) i--;
      const s = shots[i];
      const into = time - s.at;
      const t = Math.min(s.b, s.a + into * s.v);
      const gone = play.goal && !s.miss && t > play.goal ? t - play.goal : play.bang && t > play.bang ? t - play.bang : -1;
      const shake = gone > 0 && gone < 0.5 ? (0.5 - gone) * 20 : (play.hit || []).some((x) => Math.abs(t - x) < 0.05) ? 3.5 : 0;
      const zoom = 1 + 0.07 * Math.max(0, 1 - into * 6) + (s.tag ? 0.05 * clamp(into / 3, 0, 1) : 0);
      g.save();
      g.translate(W / 2 + Math.sin(time * 91) * shake, H / 2 + Math.cos(time * 73) * shake);
      g.scale(zoom + shake * 0.002, zoom + shake * 0.002);
      g.translate(-W / 2, -H / 2);
      const since = scene(t, s, clamp(into / Math.max(0.01, (s.b - s.a) / s.v), 0, 1), time);
      g.restore();
      if (since > 0 && since < 0.28) {
        g.globalAlpha = 0.6 * (1 - since / 0.28);
        g.fillStyle = "#fff";
        g.fillRect(0, 0, W, H);
        g.globalAlpha = 1;
      }
      if (i && into < 0.1) {
        g.globalAlpha = 0.75 * (1 - into / 0.1);
        g.fillStyle = "#fff";
        g.fillRect(0, 0, W, H);
        g.globalAlpha = 1;
      }
      if (grey && !(since > 0)) {
        g.globalCompositeOperation = "saturation";
        g.fillStyle = "#777";
        g.fillRect(0, 0, W, H);
        g.globalCompositeOperation = "source-over";
      }
      if (bars) {
        g.fillStyle = "#000";
        g.fillRect(0, 0, W, 62);
        g.fillRect(0, H - 62, W, 62);
      }
      if (post.still) return; // (a small picture in a grid has its own words)
      // over the picture
      const up = play.goal && !s.miss && t > play.goal ? 1 : 0;
      if (play.hud === "match" || play.hud === "clock") {
        const ot = post.kind === "overtime" || post.kind === "otGoal";
        const clock = play.hud === "clock" ? "0:00" : ot ? `+${Math.floor((20 + (left % 90) + t) / 60)}:${String(Math.floor((20 + (left % 90) + t) % 60)).padStart(2, "0")}` : `${Math.floor(Math.max(0, left - t) / 60)}:${String(Math.floor(Math.max(0, left - t) % 60)).padStart(2, "0")}`;
        board(g, { mine, other, score: play.own ? [scores[0], scores[1] + up] : [scores[0] + up, scores[1]], clock, hot: play.hud === "clock" || ot });
      }
      if (s.miss) {
        pill(g, W / 2 - 52, 18, 104, 30, "rgba(6,9,18,.72)");
        g.font = "800 18px Arial, sans-serif";
        g.textAlign = "center";
        g.fillStyle = "#fff";
        g.fillText(`#${tries + i * (post.tries ? 1 : 37)}`, W / 2, 39);
      }
      if (s.tag && name !== "party") {
        g.font = "800 14px Arial, sans-serif";
        g.textAlign = "left";
        g.fillStyle = Math.floor(time * 2) % 2 ? "#ff4b4b" : "rgba(255,75,75,.35)";
        g.beginPath();
        g.arc(24, 33, 5, 0, 7);
        g.fill();
        g.fillStyle = "#fff";
        g.fillText("REPLAY", 35, 38);
      }
      if (words && (time < 3.2 || (name === "party" || i === shots.length - 1))) hook(g, words.text, words.look, 96);
      const top = words && (time < 3.2 || i === shots.length - 1) ? 206 : 150;
      if (play.speed && t > play.speed[0] && !s.miss) shout(g, `${Math.round(play.speed[1] * clamp((t - play.speed[0]) * 3.4, 0.1, 1))} KM/H`, t - play.speed[0], top, 34);
      else if (since > 0.04 && play.goal && !play.own) shout(g, post.kind === "hattrick" || post.kind === "hatTrick" ? "3/3" : post.kind === "grind" ? "FINALLY" : "GOAL!", since, top, 46);
      else for (const [at, text] of play.say || []) if (t > at && !s.miss) shout(g, text, (t - at) / s.v, top, text.length > 8 ? 34 : 46);
    },
  };
}

// ------------------------------------------------------------------ the films that are no play

/** a round thing turned on a lathe: [[radius, height], ...] */
function lathe(stage, at, profile, color, turn) {
  const n = 12;
  const c = rgb(color);
  const faces = [];
  for (let j = 0; j < profile.length - 1; j++)
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * PI2 + turn, ((i + 1) / n) * PI2 + turn];
      const [[r0, y0], [r1, y1]] = [profile[j], profile[j + 1]];
      const p = [[Math.sin(a) * r0, y0, Math.cos(a) * r0], [Math.sin(b) * r0, y0, Math.cos(b) * r0], [Math.sin(b) * r1, y1, Math.cos(b) * r1], [Math.sin(a) * r1, y1, Math.cos(a) * r1]].map((q) => [q[0] + at[0], q[1] + at[1], q[2] + at[2]]);
      const mid = stage.spot([(p[0][0] + p[2][0]) / 2, (p[0][1] + p[2][1]) / 2, (p[0][2] + p[2][2]) / 2]);
      const s = Math.sin((a + b) / 2 + 0.8);
      faces.push({ d: mid ? mid.d : 0, p, k: 0.55 + 0.5 * Math.max(0, s) + 0.5 * Math.pow(Math.max(0, s), 10) });
    }
  faces.sort((a, b) => b.d - a.d).forEach((f) => stage.poly(f.p, lit(c, f.k)));
}
/** a dark hall with a round stage and coloured tubes */
function hall(stage, g, hue, time) {
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, `hsl(${hue},45%,7%)`);
  bg.addColorStop(0.45, `hsl(${hue},55%,17%)`);
  bg.addColorStop(1, "#05060b");
  g.fillStyle = bg;
  g.fillRect(-20, -20, W + 40, H + 40);
  const disc = (r, y, fill) => stage.poly(Array.from({ length: 28 }, (_, i) => [Math.sin((i / 28) * PI2) * r, y, Math.cos((i / 28) * PI2) * r]), fill);
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI2 + 0.3;
    const p = [Math.sin(a) * 9, 0, Math.cos(a) * 9];
    g.globalAlpha = 0.6 + 0.3 * Math.sin(time * 2.5 + i);
    stage.poly([[p[0] - 0.08, 0.2, p[2]], [p[0] + 0.08, 0.2, p[2]], [p[0] + 0.08, 6.5, p[2]], [p[0] - 0.08, 6.5, p[2]]], `hsl(${hue + i * 9},95%,66%)`);
    stage.glow([p[0], 3, p[2]], 3.4, i % 2 ? "#6f7dff" : "#ff6fd0", 0.16);
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
  disc(8.6, 0, `hsl(${hue},30%,10%)`);
  disc(2.5, 0.02, `hsl(${hue},90%,64%)`);
  disc(2.42, 0.03, `hsl(${hue},26%,17%)`);
  disc(1.9, 0.04, `hsl(${hue},28%,21%)`);
}

const PICTURES = new Map();
/** a picture of ours, once it is there */
function picture(file) {
  if (PICTURES.has(file)) return PICTURES.get(file);
  const url = typeof RLC !== "undefined" && RLC.ui && RLC.ui.asset ? RLC.ui.asset(file) : "";
  const box = { ok: false, img: /** @type {any} */ (null) };
  PICTURES.set(file, box);
  if (url && typeof Image === "function") {
    box.img = new Image();
    box.img.onload = () => (box.ok = true);
    box.img.src = url;
  }
  return box;
}

function roomFilm(post, n, g, name) {
  const r = (i) => noise((n % 9973) + i * 17.31);
  const stage = S.createStage(g, { place: name === "tour" ? OPEN[Math.floor(r(4) * OPEN.length)] : "night", seed: 1 + Math.floor(r(5) * 90) });
  const bodies = Object.keys(S.BODIES);
  const look = Math.floor(r(19) * 3);
  const words = () => post.over && hook(g, post.over, look, 74);
  const hue = Math.floor(r(6) * 360);
  const carOf = (i) => ({ body: bodies[(Math.floor(r(7) * 4) + i) % bodies.length], color: (i === 0 && post.colors ? post.colors : PAINT[Math.floor(r(8 + i) * PAINT.length)])[0], second: (i === 0 && post.colors ? post.colors : PAINT[Math.floor(r(8 + i) * PAINT.length)])[1], rim: FIRE[Math.floor(r(30 + i) * FIRE.length)] });
  const cuts = (len, every) => Array.from({ length: Math.ceil(len / every) }, (_, i) => ({ t: i * every, k: "cut" }));

  if (name === "garage") {
    // one car after the other on the round stage
    const cars = [0, 1, 2].map(carOf);
    return { name, len: 8.4, marks: cuts(8.4, 2.8), still: () => 1.2, draw(time) {
      const i = Math.floor(time / 2.8) % 3;
      const k = (time % 2.8) / 2.8;
      const a = ((i * 110 + 205 + k * 75) * Math.PI) / 180;
      const d = [4.3, 3.5, 4.9][i] - k * 0.5;
      stage.look([Math.sin(a) * d, [1.5, 0.55, 2.3][i], Math.cos(a) * d], [0, 0.45, 0], 1.25);
      hall(stage, g, hue + i * 70, time);
      stage.shadow([0, 0.05, 0], 1.15, 0.5);
      stage.car({ p: [0, 0.05, 0], yaw: 0, pitch: 0, roll: 0, size: 1.25, ...cars[i] });
      flash(g, time % 2.8);
      words();
      if (!post.over) shout(g, `${i + 1}/3`, time % 2.8, 110, 40);
    } };
  }
  if (name === "quiz") {
    const cars = [carOf(0), carOf(1)];
    return { name, len: 7, marks: [{ t: 0, k: "cut" }, { t: 2, k: "tick" }, { t: 3, k: "tick" }, { t: 4, k: "tick" }, { t: 5, k: "goal" }], still: () => 1.5, draw(time) {
      [0, 1].forEach((i) => {
        g.save();
        g.beginPath();
        g.rect(0, i * (H / 2), W, H / 2);
        g.clip();
        g.translate(0, i ? 176 : -140);
        const a = ((time * 42 + i * 120 + 200) * Math.PI) / 180;
        stage.look([Math.sin(a) * 4.2, 1.35, Math.cos(a) * 4.2], [0, 0.42, 0], 1.2);
        hall(stage, g, hue + i * 150, time);
        stage.shadow([0, 0.05, 0], 1.15, 0.5);
        stage.car({ p: [0, 0.05, 0], yaw: 0, pitch: 0, roll: 0, size: 1.2, ...cars[i] });
        g.restore();
      });
      g.fillStyle = "#fff";
      g.fillRect(0, H / 2 - 2, W, 4);
      shoutAt(g, "A", 40, H / 2 - 22);
      shoutAt(g, "B", 40, H / 2 + 62);
      const left = clamp(5 - time, 0, 5);
      g.fillStyle = "#0b0d14";
      g.beginPath();
      g.arc(W / 2, H / 2, 31, 0, 7);
      g.fill();
      g.strokeStyle = "#fe2c55";
      g.lineWidth = 6;
      g.beginPath();
      g.arc(W / 2, H / 2, 27, -Math.PI / 2, -Math.PI / 2 + PI2 * (left / 5));
      g.stroke();
      g.font = "900 25px Arial, sans-serif";
      g.textAlign = "center";
      g.fillStyle = "#fff";
      g.fillText(left > 0 ? String(Math.ceil(left)) : "?", W / 2, H / 2 + 9);
      words();
    } };
  }
  if (name === "trophy") {
    const mine = carOf(0);
    return { name, len: 8, marks: [{ t: 0, k: "goal" }, { t: 4, k: "cut" }], still: () => 0.9, draw(time) {
      const a = ((time * 24 + 195 + (time > 4 ? 90 : 0)) * Math.PI) / 180;
      const d = time > 4 ? 6.4 : 8.4 - time * 0.4;
      stage.look([Math.sin(a) * d, time > 4 ? 1.1 : 2.6, Math.cos(a) * d], [0, 1.5, 0], 1.25);
      stage.place(time, 1);
      for (const [rr, y] of [[3.3, 0.25], [2.5, 0.55]]) lathe(stage, [0, 0, 0], [[rr, 0], [rr, y], [0.01, y]], "#2a3350", 0.2);
      stage.car({ p: [1.15, 0.55, -0.5], yaw: 200, pitch: 0, roll: 0, size: 1.25, ...mine });
      lathe(stage, [-1.1, 0.55, 0.35], [[0.62, 0], [0.62, 0.22], [0.2, 0.34], [0.14, 0.85], [0.42, 1.05], [0.74, 1.6], [0.82, 2.2], [0.7, 2.2], [0.5, 1.5]], "#f4bd3a", time * 0.7);
      g.globalCompositeOperation = "lighter";
      stage.glow([-1.1, 2.2, 0.35], 2.2, "#ffd76a", 0.4 + 0.15 * Math.sin(time * 5));
      g.globalCompositeOperation = "source-over";
      // it rains paper
      for (let i = 0; i < 70; i++) {
        const y = H - ((noise(i * 3.3) * H + time * (70 + 90 * noise(i))) % (H + 20));
        g.fillStyle = ["#ffd23e", "#ff4f6d", "#3fc1ff", "#62e08a", "#ffffff"][i % 5];
        g.fillRect((noise(i * 7.1) * W + Math.sin(time * 2 + i) * 14 + W) % W, H - y, 6, 7 * Math.abs(Math.sin(time * 5 + i)) + 1);
      }
      flash(g, time > 4 ? time - 4 : time);
      words();
      if (!post.over) shout(g, "CHAMPIONS", time, 120, 40);
    } };
  }
  if (name === "rank") {
    const to = clamp(post.rank == null ? 1 + Math.floor(r(9) * 4) : post.rank, 1, RANKS.length - 1);
    const [was, now] = [picture(`ranks/${RANKS[to - 1]}.png`), picture(`ranks/${RANKS[to]}.png`)];
    const mmr = [835, 1075, 1435, 1862][to - 1];
    const TONE = ["#4f8dff", "#b06bff", "#ff4b4b", "#f2e6ff"][to - 1];
    const emblem = (box, s, a) => {
      if (box.ok) return (g.globalAlpha = a), g.drawImage(box.img, W / 2 - s / 2, 262 - s / 2, s, s), void (g.globalAlpha = 1);
      // (not loaded yet, or not there)
      g.globalAlpha = a;
      g.fillStyle = TONE;
      g.beginPath();
      for (let i = 0; i < 6; i++) g.lineTo(W / 2 + Math.sin((i / 6) * PI2) * s * 0.42, 262 - Math.cos((i / 6) * PI2) * s * 0.42);
      g.fill();
      g.globalAlpha = 1;
    };
    return { name, len: 6.6, marks: [{ t: 0, k: "cut" }, ...[0.5, 0.9, 1.25, 1.55, 1.8, 2, 2.15, 2.28].map((t) => ({ t, k: "tick" })), { t: 2.5, k: "goal" }], still: () => 3.4, draw(time) {
      const up = time > 2.5;
      const since = time - 2.5;
      const bg = g.createRadialGradient(W / 2, 262, 20, W / 2, 262, 430);
      bg.addColorStop(0, up ? lit(rgb(TONE), 0.62) : "#2b3350");
      bg.addColorStop(1, "#06070d");
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      if (up) {
        g.save();
        g.translate(W / 2, 262);
        g.rotate(time * 0.35);
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = 0.13;
        g.fillStyle = TONE;
        for (let i = 0; i < 12; i++) {
          g.rotate(PI2 / 12);
          g.beginPath();
          g.moveTo(0, 0);
          g.lineTo(-58, 620);
          g.lineTo(58, 620);
          g.fill();
        }
        g.restore();
        g.globalAlpha = 1;
      }
      const s = up ? 210 * (1 + 0.5 * Math.max(0, 1 - since * 5)) + Math.sin(time * 3) * 4 : 170 + Math.sin(time * 40) * clamp(time - 1, 0, 1.5) * 3;
      emblem(up ? now : was, s, 1);
      g.textAlign = "center";
      g.fillStyle = "#fff";
      g.font = "900 46px Arial, sans-serif";
      const points = up ? mmr + 9 : mmr - 9 + Math.round(18 * ease(clamp(time / 2.5, 0, 1)) * 0.5);
      g.fillText(String(points), W / 2, 424);
      g.font = "700 15px Arial, sans-serif";
      g.fillStyle = "rgba(255,255,255,.65)";
      g.fillText("MMR", W / 2, 446);
      pill(g, 70, 462, 220, 9, "rgba(255,255,255,.16)");
      pill(g, 70, 462, Math.max(9, 220 * (up ? 0.06 : 0.8 + 0.2 * ease(clamp(time / 2.5, 0, 1)))), 9, TONE);
      if (up) {
        flash(g, since * 0.6);
        shout(g, "RANK UP!", since, 124, 42);
      } else words();
    } };
  }
  if (name === "board") {
    // a coach's board: who goes where, one arrow after the other
    const flip = r(9) < 0.5 ? 1 : -1;
    const P = (x, y) => [W / 2 + flip * x, y];
    const way = [[P(-90, 420), P(-120, 300), P(-60, 190)], [P(20, 470), P(80, 380), P(70, 270)], [P(95, 400), P(20, 430), P(-50, 400)]];
    const foe = [P(-20, 150), P(60, 205), P(-95, 245)];
    const len = 9;
    return { name, len, marks: [0, 1.4, 3.2, 5].map((t) => ({ t, k: "tick" })), still: () => 5.2, draw(time) {
      g.fillStyle = "#1d2b26";
      g.fillRect(0, 0, W, H);
      g.fillStyle = "rgba(255,255,255,.025)";
      for (let i = 0; i < 40; i++) g.fillRect(noise(i) * W, noise(i * 3) * H, 90 * noise(i * 5), 1.5);
      g.strokeStyle = "rgba(235,245,240,.75)";
      g.lineWidth = 3;
      g.lineJoin = g.lineCap = "round";
      g.strokeRect(34, 104, W - 68, 420);
      g.strokeRect(W / 2 - 46, 84, 92, 20);
      g.strokeRect(W / 2 - 46, 524, 92, 20);
      g.beginPath();
      g.moveTo(34, 314);
      g.lineTo(W - 34, 314);
      g.moveTo(W / 2 + 44, 314);
      g.arc(W / 2, 314, 44, 0, 7);
      g.stroke();
      foe.forEach(([x, y]) => {
        g.strokeStyle = "#ff8a6a";
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(x - 10, y - 10);
        g.lineTo(x + 10, y + 10);
        g.moveTo(x + 10, y - 10);
        g.lineTo(x - 10, y + 10);
        g.stroke();
      });
      const on = (p, k) => [0, 1].map((i) => lerp(lerp(p[0][i], p[1][i], k), lerp(p[1][i], p[2][i], k), k));
      way.forEach((p, i) => {
        const k = ease(clamp((time - 1 - i * 1.8) / 1.5, 0, 1));
        g.strokeStyle = ["#7fd4ff", "#ffe27a", "#9df0a8"][i];
        g.lineWidth = 4.5;
        g.setLineDash(i === 2 ? [9, 9] : []);
        g.beginPath();
        g.moveTo(...p[0]);
        for (let j = 1; j <= 18; j++) if (j / 18 <= k) g.lineTo(...on(p, j / 18));
        g.stroke();
        g.setLineDash([]);
        const [x, y] = on(p, k);
        if (k > 0) {
          const [x2, y2] = on(p, Math.max(0, k - 0.06));
          const a = Math.atan2(y - y2, x - x2);
          g.beginPath();
          g.moveTo(x - Math.cos(a - 0.5) * 16, y - Math.sin(a - 0.5) * 16);
          g.lineTo(x, y);
          g.lineTo(x - Math.cos(a + 0.5) * 16, y - Math.sin(a + 0.5) * 16);
          g.stroke();
        }
        const run = time > 6.4 ? ease(clamp((time - 6.4) / 1.8, 0, 1)) : 0;
        const [cx, cy] = on(p, run);
        g.fillStyle = "#1d2b26";
        g.beginPath();
        g.arc(cx, cy, 15, 0, 7);
        g.fill();
        g.stroke();
        g.fillStyle = g.strokeStyle;
        g.font = "800 17px Arial, sans-serif";
        g.textAlign = "center";
        g.fillText(String(i + 1), cx, cy + 6);
      });
      words();
    } };
  }
  if (name === "tour") {
    // a slow flight through the arena
    const s = r(9) < 0.5 ? 1 : -1;
    const way = [[[s * 26, 3, -34], [0, 3, 10]], [[s * 12, 9, -16], [s * -8, 2, 30]], [[s * -14, 5, 8], [0, 3.5, 44]], [[s * -3, 2.2, 26], [0, 3.6, 46]], [[0, 3.4, 42], [0, 3, 0]]];
    return { name, len: 10, marks: [{ t: 0, k: "cut" }], still: () => 4.2, draw(time) {
      const at = clamp(time / 10, 0, 0.999) * (way.length - 1);
      const i = Math.floor(at);
      const k = ease(at - i);
      const mix = (j) => [0, 1, 2].map((q) => lerp(way[i][j][q], way[i + 1][j][q], k));
      stage.look(mix(0), mix(1), 1.02, Math.sin(time * 0.7) * 2.5);
      stage.place(time, 0.3);
      const b = [Math.sin(time * 0.6) * 3, 2.4 + Math.sin(time * 1.3) * 1.2, 6];
      stage.shadow(b, 0.95, 0.4);
      stage.ball(b, time);
      stage.weather(time);
      words();
    } };
  }
  return deskFilm(post, n, g, r, words);
}
/** a desk at night: nobody drives in this one, but on the screen somebody does */
function deskFilm(post, n, g, r, words) {
  const inner = pitchFilm({ id: `${post.id}/desk`, kind: "goals", name: post.name }, numberOf(`${post.id}desk`), g);
  const hue0 = r(6) * 360;
  const two = r(7) < 0.45;
  return { name: "desk", len: Math.max(8, inner.len), marks: [{ t: 0, k: "cut" }, { t: 2, k: "tick" }, { t: 5, k: "tick" }], still: () => 2, draw(time) {
    const hue = (hue0 + time * 26) % 360;
    const push = 1.02 + 0.13 * ease(clamp(time / 8, 0, 1));
    g.save();
    g.translate(W / 2, 300);
    g.scale(push, push);
    g.rotate(Math.sin(time * 0.6) * 0.008);
    g.translate(-W / 2, -300);
    const wall = g.createLinearGradient(0, -40, 0, 420);
    wall.addColorStop(0, `hsl(${hue},45%,10%)`);
    wall.addColorStop(1, `hsl(${hue},60%,24%)`);
    g.fillStyle = wall;
    g.fillRect(-60, -60, W + 120, 540);
    // the window, and the town behind it
    g.fillStyle = "#0a1026";
    rounded(g, 26, 44, 104, 128, 4);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = i % 3 ? "#ffd98a" : "#8fc4ff";
      g.globalAlpha = 0.35 + 0.6 * noise(i * 3.7);
      g.fillRect(34 + noise(i) * 84, 92 + noise(i * 7) * 70, 3, 4);
    }
    g.globalAlpha = 1;
    g.fillStyle = "rgba(255,255,255,.16)";
    g.fillRect(76, 44, 4, 128);
    // shelf with a cup
    g.fillStyle = "#151a28";
    g.fillRect(224, 128, 110, 8);
    g.fillStyle = "#f4bd3a";
    rounded(g, 246, 98, 22, 20, 7);
    g.fillRect(254, 116, 6, 12);
    g.fillStyle = "#dfe5f0";
    g.beginPath();
    g.arc(300, 114, 14, 0, 7);
    g.fill();
    const light = g.createRadialGradient(W / 2, 290, 20, W / 2, 290, 280);
    light.addColorStop(0, `hsla(${hue},95%,62%,.6)`);
    light.addColorStop(1, `hsla(${hue},95%,62%,0)`);
    g.fillStyle = light;
    g.fillRect(-60, -20, W + 120, 520);
    // the desk
    const top = g.createLinearGradient(0, 404, 0, 660);
    top.addColorStop(0, "#3a3027");
    top.addColorStop(1, "#1a1511");
    g.fillStyle = top;
    g.fillRect(-60, 404, W + 120, 320);
    g.fillStyle = `hsla(${hue},95%,66%,.9)`;
    g.fillRect(-60, 402, W + 120, 3);
    // the screen
    g.fillStyle = "#07080d";
    rounded(g, W / 2 - 15, 360, 30, 46, 3);
    rounded(g, W / 2 - 54, 400, 108, 9, 4);
    rounded(g, 48, 196, 264, 168, 9);
    g.save();
    g.beginPath();
    g.rect(56, 204, 248, 148);
    g.clip();
    g.translate(56, 204 - 120);
    g.scale(248 / W, 248 / W);
    inner.draw(time % inner.len);
    g.restore();
    g.fillStyle = "rgba(255,255,255,.05)";
    g.beginPath();
    g.moveTo(56, 204);
    g.lineTo(190, 204);
    g.lineTo(120, 352);
    g.lineTo(56, 352);
    g.fill();
    // keys, and the controller in front
    g.fillStyle = "#0b0d14";
    rounded(g, 70, 430, 190, 60, 8);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 11; x++) {
      g.fillStyle = `hsl(${(hue + x * 20 + y * 12) % 360},92%,${54 + 10 * Math.sin(time * 4 + x)}%)`;
      rounded(g, 77 + x * 16.2, 437 + y * 16, 13, 12, 2.5);
    }
    if (two) {
      g.fillStyle = "#e9edf5";
      rounded(g, 282, 424, 30, 44, 5);
      g.strokeStyle = "#e9edf5";
      g.lineWidth = 5;
      g.beginPath();
      g.arc(313, 445, 10, -1.2, 1.2);
      g.stroke();
      g.strokeStyle = "rgba(255,255,255,.3)";
      g.lineWidth = 3;
      for (const x of [291, 302]) {
        g.beginPath();
        for (let y = 0; y < 30; y += 3) g.lineTo(x + Math.sin(y * 0.24 + time * 3 + x) * 4, 420 - y);
        g.stroke();
      }
    } else {
      g.fillStyle = "#1b2030";
      rounded(g, 276, 430, 46, 62, 22);
    }
    g.fillStyle = "#e9edf5";
    g.beginPath();
    g.ellipse(132, 556, 34, 42, 0.45, 0, 7);
    g.ellipse(228, 556, 34, 42, -0.45, 0, 7);
    g.fill();
    rounded(g, 122, 516, 116, 54, 24);
    g.fillStyle = "#232838";
    for (const [x, y, q] of [[150, 540, 11], [210, 540, 11]]) {
      const w = Math.sin(time * 5 + x) * 3;
      g.beginPath();
      g.arc(x + w, y + Math.cos(time * 4 + x) * 2, q, 0, 7);
      g.fill();
    }
    g.fillStyle = `hsl(${hue},95%,64%)`;
    rounded(g, 168, 524, 24, 5, 2.5);
    g.restore();
    words();
  } };
}
function flash(g, since) {
  if (since < 0 || since > 0.16) return;
  g.globalAlpha = 0.8 * (1 - since / 0.16);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;
}
function shoutAt(g, text, x, y) {
  g.font = '900 46px "Arial Black", Arial, sans-serif';
  g.textAlign = "center";
  g.lineJoin = "round";
  g.lineWidth = 9;
  g.strokeStyle = "#05070d";
  g.strokeText(text, x, y);
  g.fillStyle = "#fff";
  g.fillText(text, x, y);
}

/** the film of a post, ready to be drawn at any time: { name, len, marks, still(), draw(time) } @param {any} post @param {any} g */
function make(post, g) {
  const n = numberOf(`${post.id}${post.kind}${post.name || ""}`);
  const name = playOf(post, n);
  return { seed: n, ...(Y.ROOMS.includes(name) ? roomFilm(post, n, g, name) : pitchFilm(post, n, g)) };
}

// ------------------------------------------------------------------ on the page

/** is it on the screen? A tab of the browser that lies behind another one still has its size (content-visibility) @param {any} el */
const inSight = (el) => !document.hidden && (typeof el.checkVisibility === "function" ? el.checkVisibility() : el.getClientRects().length > 0);
/** how big a picture is drawn: smaller on a PC that does not keep up */
let sharp = 1.5;
/**
 * "Fewer animations" in our settings: a film waits until somebody presses on it. (Windows' own switch for animations is
 * not asked: many players have it off for speed, and then every video of the app was a picture that stood still.)
 */
const quiet = () => document.documentElement.classList.contains("rlc-lite");

/** @param {any} post */
function clip(post) {
  const canvas = /** @type {any} */ (document.createElement("canvas"));
  canvas.className = "bt-film";
  const g = /** @type {any} */ (canvas.getContext && canvas.getContext("2d"));
  let size = post.still ? 0.55 : sharp;
  canvas.width = Math.round(W * size);
  canvas.height = Math.round(H * size);
  const film = (canvas.film = /** @type {any} */ ({ len: 6, marks: [], tune: 0, time: 0, playing: true, onTick: null, onState: null }));
  const set = (on) => {
    if (film.playing === on) return;
    film.playing = on;
    if (on) start();
    if (film.onState) film.onState(on);
  };
  let last = 0;
  let cost = 0;
  let seen = false;
  let runs = false;
  let born = performance.now();
  let tick = /** @type {((now: number) => void) | null} */ (null); // (none where nothing can be drawn)
  function start() {
    if (runs || !tick) return;
    runs = true;
    requestAnimationFrame((now) => ((runs = false), tick && tick(now)));
  }
  film.play = () => set(true);
  film.pause = () => set(false);
  film.toggle = () => set(!film.playing);
  if (!g || typeof g.roundRect !== "function") return canvas;
  const made = make(post, g);
  film.len = made.len;
  film.marks = made.marks;
  film.tune = made.seed;
  film.name = made.name;
  const draw = (time) => {
    g.setTransform(size, 0, 0, size, 0, 0);
    g.globalAlpha = 1;
    made.draw(time);
  };
  if (post.still) {
    // the moment before it happens; drawn once, nothing runs
    const at = made.still();
    draw(at);
    // (a picture of ours in it comes a moment later)
    if (made.name === "rank") setTimeout(() => draw(at), 400);
    return canvas;
  }
  if (quiet()) {
    film.playing = false;
    film.time = made.still();
  }
  draw(film.time);
  tick = (now) => {
    if (!film.playing) return;
    // (not on the page yet, or off it for a moment while that is drawn anew; gone for good after a while)
    if (!canvas.isConnected) return now - Math.max(born, last) < 1500 ? start() : void (seen = false);
    const gap = now - last;
    const rest = cost > 9 ? 31 : 14;
    if (gap >= rest) {
      // a film nobody saw for a while goes on where it was
      const step = seen && gap < 250 ? gap / 1000 : 0.016;
      last = now;
      if (inSight(canvas)) {
        seen = true;
        film.time = (film.time + step) % film.len;
        const t0 = performance.now();
        draw(film.time);
        cost = cost * 0.92 + (performance.now() - t0) * 0.08;
        if (cost > 13 && size > 1) {
          sharp = size = 1;
          canvas.width = W;
          canvas.height = H;
          cost = 9.5;
          draw(film.time);
        }
        if (film.onTick) film.onTick(film.time);
        if (film.onSound) film.onSound(film.time);
      }
    }
    start();
  };
  start();
  // put back on the page after it was away for longer
  film.wake = () => ((born = performance.now()), film.playing && start());
  return canvas;
}

module.exports = { clip, make, unlike, inSight, playOf, numberOf, W, H, RANKS };
if (typeof ctx === "object" && ctx) ctx.boostClip = module.exports; // for boostok-ui.js, in the window
