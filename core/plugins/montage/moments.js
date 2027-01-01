// @ts-check
"use strict";

/**
 * The best moments of a replay, out of what the editor wrote down while it played it once (scan.csv, plugin.cpp scan()):
 * goals out of the air, flip resets, double taps, hard shots. Pure functions.
 */

/** @typedef {{ name: string, team: number, x: number, y: number, z: number, up: number[], boost: number }} Car */
/** @typedef {{ t: number, b: number[], v: number[], cars: Car[] }} Row */

/** @param {string} text @returns {Row[]} */
function parse(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    if (!line || line[0] === "#") continue;
    const p = line.split(";");
    const t = Number(p[0]);
    const n = (p[1] || "").split(",").map(Number);
    if (!Number.isFinite(t) || n.length < 6 || n.some((x) => !Number.isFinite(x))) continue;
    const cars = [];
    for (const c of p.slice(2)) {
      const q = c.split(",");
      if (q.length < 12) continue;
      const k = q.slice(1).map(Number);
      cars.push({ name: q[0], team: k[0], x: k[1], y: k[2], z: k[3], up: [k[7], k[8], k[9]], boost: k[10] });
    }
    out.push({ t, b: n.slice(0, 3), v: n.slice(3, 6), cars });
  }
  return out;
}

const len = (/** @type {number[]} */ a) => Math.hypot(a[0], a[1], a[2]);

/** every touch: the ball flies on differently than gravity alone would have it, and a car is there @param {Row[]} rows */
function touches(rows) {
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    const dt = b.t - a.t;
    if (dt <= 0 || dt > 0.3) continue;
    const jump = [b.v[0] - a.v[0], b.v[1] - a.v[1], b.v[2] - a.v[2] + 650 * dt];
    if (len(jump) < 180 + 600 * dt) continue;
    let best = null;
    let near = 400;
    for (const c of [...a.cars, ...b.cars]) {
      const r = c === a.cars[0] || a.cars.includes(c) ? a : b;
      const d = Math.hypot(c.x - r.b[0], c.y - r.b[1], c.z - r.b[2]);
      if (d < near) (near = d), (best = { c, r });
    }
    if (!best) continue;
    const { c, r } = best;
    const to = [(r.b[0] - c.x) / near, (r.b[1] - c.y) / near, (r.b[2] - c.z) / near];
    const wheels = -(to[0] * c.up[0] + to[1] * c.up[1] + to[2] * c.up[2]);
    const last = out[out.length - 1];
    const air = c.z > 160 && Math.abs(c.x) < 3950 && Math.abs(c.y) < 5000;
    const x = { t: b.t, player: c.name, team: c.team, z: Math.round(r.b[2]), air, reset: air && c.z > 280 && near < 230 && wheels > 0.72, hard: Math.round(len(jump)) };
    // one long contact is one touch
    if (last && last.player === x.player && x.t - last.t < 0.14) (last.reset = last.reset || x.reset), (last.hard = Math.max(last.hard, x.hard));
    else out.push(x);
  }
  return out;
}

/** the ball comes back off the wall over a goal @param {Row[]} rows */
function boards(rows) {
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    if (Math.abs(b.b[1]) > 4800 && b.b[2] > 650 && a.v[1] * b.v[1] < 0 && Math.sign(a.v[1]) === Math.sign(b.b[1]) && (!out.length || b.t - out[out.length - 1].t > 0.3)) out.push({ t: b.t, side: Math.sign(b.b[1]), z: Math.round(b.b[2]) });
  }
  return out;
}

/**
 * Every goal with what made it: { second, goal, player (last touch), scorer, team, speed, height, touches, kinds, score, from, to, key }, the best
 * first. key: the seconds of the touches that matter (a cut or a beat belongs there).
 * @param {Row[]} rows @param {{ second: number, player?: string }[]} [goals] as the game has them (state.json)
 */
function find(rows, goals) {
  const all = touches(rows);
  const wall = boards(rows);
  const list = lines(rows);
  // the game counts its goals on another clock than the replay's: only their order can be trusted, and only when none is missing
  const names = goals && goals.length === list.length ? goals.map((g) => g.player || "") : [];
  const out = [];
  for (const [n, at] of list.entries()) {
    const t = at.t;
    const side = Math.sign(at.b[1]);
    const team = side > 0 ? 0 : 1;
    const before = all.filter((x) => x.t > t - 7 && x.t <= t + 0.05);
    const mine = before.filter((x) => x.team === team);
    const last = mine[mine.length - 1];
    if (!last) continue;
    // back to where the same car began to play it in the air
    const own = [];
    for (let i = mine.length - 1; i >= 0 && mine[i].player === last.player && (own.length ? own[0].t - mine[i].t < 2.6 : true); i--) own.unshift(mine[i]);
    const air = own.filter((x) => x.air);
    const board = wall.find((w) => w.side === side && w.t > t - 4 && w.t < last.t && own.concat(mine).some((x) => x.t < w.t && w.t - x.t < 3));
    const resets = air.filter((x) => x.reset);
    const speed = Math.max(...rows.filter((r) => r.t > last.t && r.t <= t).map((r) => len(r.v)), 0);
    const kinds = [];
    if (board && last.air) kinds.push("double tap");
    if (resets.length) kinds.push("flip reset");
    if (air.length > 1) kinds.push("air dribble");
    if (last.air) kinds.push("aerial");
    if (speed > 2900) kinds.push("hard shot");
    const height = last.air ? last.z : 0;
    const score = (board && last.air ? 6 : 0) + Math.min(2, resets.length) * 5 + Math.min(4, air.length) * 1.4 + height / 260 + speed / 1500;
    const first = own.length ? own[0].t : last.t;
    out.push({ second: round(t), goal: true, player: last.player, scorer: names[n] || last.player, team, speed: Math.round(speed * 0.036), height, touches: own.length, kinds, score: round(score), from: round(Math.max(rows[0].t, first - 1.4)), to: round(t + 0.7), key: own.slice(-5).map((x) => round(x.t)), board: board ? round(board.t) : null });
  }
  // resets that led to no goal are worth a look too
  for (const x of all.filter((x) => x.reset)) {
    if (out.some((m) => x.t >= m.from && x.t <= m.to)) continue;
    out.push({ second: round(x.t), goal: false, player: x.player, scorer: "", team: x.team, speed: 0, height: x.z, touches: 1, kinds: ["flip reset"], score: round(5 + x.z / 260), from: round(Math.max(rows[0].t, x.t - 2.2)), to: round(Math.min(rows[rows.length - 1].t, x.t + 1.4)), key: [round(x.t)], board: null });
  }
  return out.sort((a, b) => b.score - a.score);
}
/**
 * Where the ball goes in. In a match the clock jumps to the kickoff after every goal, and the last time the ball was over
 * the line (5120) before a jump was the goal: the ball bursts there, often before all of it is in. In free play there are
 * no jumps: there all of the ball has to be over the line, its middle 92 further. @param {Row[]} rows @returns {Row[]}
 */
function lines(rows) {
  const out = [];
  const free = [];
  let cross = null;
  for (let i = 1; i < rows.length; i++) {
    const a = rows[i - 1];
    const b = rows[i];
    const y = Math.abs(b.b[1]);
    if (b.t - a.t > 2.5) {
      if (cross && a.t - cross.t < 4.5) out.push(cross);
      cross = null;
      continue;
    }
    if (y > 5120 && Math.abs(a.b[1]) <= 5120) cross = b;
    if (y > 5200 && Math.abs(a.b[1]) <= 5200 && (!free.length || b.t - free[free.length - 1].t > 3)) free.push(b);
  }
  if (!out.length) return free;
  const end = rows[rows.length - 1].t;
  if (cross && Math.abs(cross.b[1]) > 5120 && end - cross.t < 4.5) out.push(cross);
  return out;
}
const round = (/** @type {number} */ x) => Math.round(x * 100) / 100;

module.exports = { parse, touches, boards, find };
