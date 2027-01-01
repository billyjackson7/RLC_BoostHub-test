"use strict";

/**
 * A Rocket League match as numbers: the ball, two to six cars, the walls, boost, shots, saves, demolitions, overtime.
 *
 * It runs in fixed steps from a seed and asks nobody for anything: the same seed and the same players always give the
 * same match, in the window (which draws it, scene.js) and in the main process (which works out the result, main.js).
 * So nobody can roll a match again by leaving it, and what the leaderboard gets is what was seen.
 * Only + - * / and the square root are used in here, which are exact by their standard. Math.sin, exp or pow may differ in
 * the last digit from one version of the engine to the next, and after five minutes that is another result.
 *
 * Metres and seconds, Rocket League's own numbers divided by 100: x across, y along the pitch, z up. Blue (team 0)
 * defends y < 0.
 */

const DT = 1 / 60;
const PI = Math.PI;
/** sine, cosine, arc tangent, arc cosine and e^x from sums and products alone: the same everywhere */
function sin(x) {
  x -= Math.round(x / (2 * PI)) * 2 * PI;
  if (x > PI / 2) x = PI - x;
  else if (x < -PI / 2) x = -PI - x;
  const q = x * x;
  return x * (1 - (q / 6) * (1 - (q / 20) * (1 - (q / 42) * (1 - (q / 72) * (1 - (q / 110) * (1 - q / 156))))));
}
const cos = (x) => sin(x + PI / 2);
function atan2(y, x) {
  if (x === 0 && y === 0) return 0;
  const l = Math.sqrt(x * x + y * y);
  // half the angle, twice: small enough for a short series
  if (x < 0) return y < 0 ? -PI - atan2(-y, -x) * -1 : PI - atan2(y, -x);
  let z = y / (l + x);
  z = z / (1 + Math.sqrt(1 + z * z));
  z = z / (1 + Math.sqrt(1 + z * z));
  const q = z * z;
  return 8 * z * (1 - q * (1 / 3 - q * (1 / 5 - q * (1 / 7 - q * (1 / 9 - q / 11)))));
}
const acos = (x) => atan2(Math.sqrt(Math.max(0, 1 - x * x)), x);
function exp(x) {
  x /= 64;
  let y = 1 + x * (1 + (x / 2) * (1 + (x / 3) * (1 + (x / 4) * (1 + x / 5))));
  for (let i = 0; i < 6; i++) y *= y;
  return y;
}
const F = { X: 40.96, Y: 51.2, Z: 20.44, CUT: 80.64, GX: 8.93, GZ: 6.43, GD: 8.8, R: 0.93, RAMP: 2.9, G: 6.5 };
const CAR = { L: 0.62, W: 0.43, H: 0.19, UP: 0.19, MAX: 23, SUPER: 22, FREE: 14.1 };
const S2 = Math.SQRT1_2;
/** seconds of every part of a match around the play */
const TIMES = { count: 3, goal: 2.6, replay: 5.2, end: 7, respawn: 3 };
const LENGTH = 300;

/** the pads: 6 big ones and 28 small ones, where they are in the game */
const PADS = (() => {
  const half = [[0, -42.4], [-17.92, -41.84], [17.92, -41.84], [-9.4, -33.08], [9.4, -33.08], [0, -28.16], [-35.84, -24.84], [35.84, -24.84], [-17.88, -23], [17.88, -23], [-20.48, -10.36], [0, -10.24], [20.48, -10.36]];
  const small = [...half, [-10.24, 0], [10.24, 0], ...half.map(([x, y]) => [x, -y])];
  const big = [[-35.84, 0], [35.84, 0], [-30.72, -40.96], [30.72, -40.96], [-30.72, 40.96], [30.72, 40.96]];
  return [...big.map(([x, y]) => ({ x, y, big: true })), ...small.map(([x, y]) => ({ x, y, big: false }))];
})();
/** where cars stand at a kickoff, for blue: the first is the nearest to the ball */
const SPAWNS = [[-20.48, -25.6], [20.48, -25.6], [-2.56, -38.4], [2.56, -38.4], [0, -46.08]];

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** a text as a seed */
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const len2 = (x, y) => Math.sqrt(x * x + y * y);
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
/** roughly a bell curve, -3 to 3 */
const bell = (rand) => (rand() + rand() + rand() + rand() - 2) * 1.73;

// ------------------------------------------------------------------ the arena

/** what surf() found last: the distance to the nearest surface and the way off it */
const hit = { d: 0, x: 0, y: 0, z: 1 };
/** the nearest surface of the pitch to a point inside it: walls, corners, ramps, floor, ceiling and the goals */
function surf(x, y, z, r) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const sx = x < 0 ? -1 : 1;
  const sy = y < 0 ? -1 : 1;
  if (ay > F.Y) {
    // in a goal
    let d = z;
    hit.x = 0; hit.y = 0; hit.z = 1;
    if (F.GX - ax < d) (d = F.GX - ax), (hit.x = -sx), (hit.z = 0);
    if (F.GZ - z < d) (d = F.GZ - z), (hit.x = 0), (hit.z = -1);
    if (F.Y + F.GD - ay < d) (d = F.Y + F.GD - ay), (hit.x = 0), (hit.z = 0), (hit.y = -sy);
    hit.d = d;
    return hit;
  }
  const mouth = ax < F.GX && z < F.GZ;
  // the nearest upright surface: the sides, the ends (not in front of a goal), the corners
  let w = F.X - ax;
  let nx = -sx;
  let ny = 0;
  if (!mouth && F.Y - ay < w) (w = F.Y - ay), (nx = 0), (ny = -sy);
  const c = (F.CUT - ax - ay) * S2;
  if (c < w) (w = c), (nx = -sx * S2), (ny = -sy * S2);
  const up = F.Z - z;
  const R = F.RAMP;
  if (w < R && z < R) {
    const a = R - w;
    const b = R - z;
    const l = Math.sqrt(a * a + b * b) || 1e-9;
    hit.d = R - l; hit.x = (nx * a) / l; hit.y = (ny * a) / l; hit.z = b / l;
  } else if (w < R && up < R) {
    const a = R - w;
    const b = R - up;
    const l = Math.sqrt(a * a + b * b) || 1e-9;
    hit.d = R - l; hit.x = (nx * a) / l; hit.y = (ny * a) / l; hit.z = -b / l;
  } else if (z <= w && z <= up) (hit.d = z), (hit.x = 0), (hit.y = 0), (hit.z = 1);
  else if (up <= w) (hit.d = up), (hit.x = 0), (hit.y = 0), (hit.z = -1);
  else (hit.d = w), (hit.x = nx), (hit.y = ny), (hit.z = 0);
  // posts and crossbar
  const e = F.Y - ay;
  if (mouth && r && e < r) {
    const px = F.GX - ax;
    const pz = F.GZ - z;
    const p = px < pz ? px : pz;
    const l = Math.sqrt(p * p + e * e) || 1e-9;
    if (l < r && l < hit.d) {
      hit.d = l; hit.y = (-sy * e) / l;
      hit.x = px < pz ? (-sx * p) / l : 0;
      hit.z = px < pz ? 0 : -p / l;
    }
  }
  return hit;
}

// ------------------------------------------------------------------ the ball

/** one step of a ball b = [x, y, z, vx, vy, vz, wx, wy, wz] */
function stepBall(b) {
  const drag = 1 - 0.03 * DT;
  b[5] -= F.G * DT;
  b[3] *= drag; b[4] *= drag; b[5] *= drag;
  b[0] += b[3] * DT; b[1] += b[4] * DT; b[2] += b[5] * DT;
  const ax = Math.abs(b[0]);
  const ay = Math.abs(b[1]);
  if (ax < 37 && ay < 47 && ax + ay < 74 && b[2] > F.R && b[2] < 16.5) return false;
  let touched = false;
  for (let k = 0; k < 2; k++) {
    const s = surf(b[0], b[1], b[2], F.R);
    const deep = F.R - s.d;
    if (deep <= 0) break;
    touched = true;
    const nx = s.x, ny = s.y, nz = s.z;
    b[0] += nx * deep; b[1] += ny * deep; b[2] += nz * deep;
    const p = b[3] * nx + b[4] * ny + b[5] * nz;
    if (p >= 0) continue;
    // along the surface the ball slides and takes spin
    const tx = b[3] - p * nx, ty = b[4] - p * ny, tz = b[5] - p * nz;
    const qx = tx + F.R * (ny * b[8] - nz * b[7]), qy = ty + F.R * (nz * b[6] - nx * b[8]), qz = tz + F.R * (nx * b[7] - ny * b[6]);
    const slip = len3(qx, qy, qz);
    const k2 = slip > 1e-6 ? Math.min(1, (2 * -p) / slip) * 0.285 : 0;
    const dx = -qx * k2, dy = -qy * k2, dz = -qz * k2;
    const bounce = p < -0.6 ? 1.6 : 1;
    b[3] += dx - bounce * p * nx; b[4] += dy - bounce * p * ny; b[5] += dz - bounce * p * nz;
    b[6] += 2.4 * (dy * nz - dz * ny); b[7] += 2.4 * (dz * nx - dx * nz); b[8] += 2.4 * (dx * ny - dy * nx);
    const w = len3(b[6], b[7], b[8]);
    if (w > 6) (b[6] *= 6 / w), (b[7] *= 6 / w), (b[8] *= 6 / w);
  }
  const v = len3(b[3], b[4], b[5]);
  if (v > 60) (b[3] *= 60 / v), (b[4] *= 60 / v), (b[5] *= 60 / v);
  return touched;
}

const AHEAD = 240; // steps the players look ahead

/**
 * @param {{ seed: number, size: 1|2|3, length?: number, level: number, edge: number, players: { team: 0|1, key?: string, name?: string, q?: number }[] }} o
 *   level: how good the lobby is, 0 (Bronze) to 1 (the best); edge: how much better blue is, about -3 to 3 (edgeOf);
 *   q: how much better than their own team a player is, about -1 to 1
 */
function create(o) {
  const rand = rng(o.seed);
  const level = clamp(o.level, 0, 1);
  // (the same edge decides more among weak players, who make more mistakes)
  const edge = o.edge * (0.55 + 0.55 * level) * (o.size === 1 ? 1.3 : 1);
  const length = o.length || LENGTH;
  const size = o.size;
  const ball = new Float64Array(9);
  const path = new Float64Array(AHEAD * 3);
  const probe = new Float64Array(9);
  const pads = PADS.map((p) => ({ ...p, wait: 0 }));
  const cars = o.players.map((p, i) => ({
    i, team: p.team, key: p.key || String(i), name: p.name || "", q: clamp((p.team ? -edge : edge) * 0.5 + (p.q || 0) * 0.3, -2.4, 2.4),
    x: 0, y: 0, z: CAR.UP, vx: 0, vy: 0, vz: 0, fx: 0, fy: 1, fz: 0, ux: 0, uy: 0, uz: 1,
    boost: 33, ground: true, air: 0, jumps: 0, flip: 0, flipA: 0, flipB: 0, demo: 0, boosting: false, fast: false, steer: 0, speed: 0,
    score: 0, goals: 0, assists: 0, saves: 0, shots: 0, demos: 0, touches: 0,
    // what the player is about to do
    ai: { role: 0, eta: 9, at: 0, hx: 0, hy: 0, hz: 1, tx: 0, ty: 0, tz: 0, go: false, aerial: false, pad: -1, err: 0, off: 0, plan: -1, wait: 0, late: 0 },
  }));
  const turned = cars.slice().reverse();
  const S = {
    ball, cars, pads, rand, path, pathN: 0, goalIn: 0, goalAt: 0,
    tick: 0, time: 0, phase: "count", left: TIMES.count, clock: length, ot: false, otTime: 0, score: [0, 0], length, over: false,
    touch: null, touches: [], n: 0, shot: null, goal: null, kick: true, zero: false,
    events: /** @type {any[]} */ ([]),
  };
  const say = (type, more) => S.events.push({ type, at: S.time, clock: S.ot ? S.otTime : S.clock, ot: S.ot, ...more });

  function place() {
    ball.fill(0);
    ball[2] = F.R;
    const free = [0, 1, 2, 3, 4];
    for (let i = 0; i < size; i++) {
      const at = free.splice(Math.floor(rand() * free.length), 1)[0];
      for (const team of [0, 1]) {
        const c = cars.filter((x) => x.team === team)[i];
        if (!c) continue;
        const s = team ? -1 : 1;
        Object.assign(c, { x: SPAWNS[at][0] * s, y: SPAWNS[at][1] * s, z: CAR.UP, vx: 0, vy: 0, vz: 0, ux: 0, uy: 0, uz: 1, boost: 33, ground: true, air: 0, jumps: 0, flip: 0, demo: 0, boosting: false, fast: false, steer: 0, speed: 0 });
        const l = len2(c.x, c.y);
        c.fx = at > 1 ? 0 : -c.x / l; c.fy = at > 1 ? s : -c.y / l; c.fz = 0;
        Object.assign(c.ai, { go: false, aerial: false, pad: -1, plan: -1, late: 0.05 + rand() * 0.16 * (1.2 - level) });
      }
    }
    for (const p of pads) p.wait = 0;
    S.touch = null; S.touches = []; S.shot = null; S.kick = true;
    look();
  }

  /** where the ball goes from here, and whether that is into a goal */
  function look() {
    probe.set(ball);
    S.goalIn = 0;
    let n = 0;
    for (; n < AHEAD; n++) {
      stepBall(probe);
      path[n * 3] = probe[0]; path[n * 3 + 1] = probe[1]; path[n * 3 + 2] = probe[2];
      if (Math.abs(probe[1]) > F.Y + F.R) {
        S.goalIn = probe[1] > 0 ? 1 : -1;
        S.goalAt = (n + 1) * DT;
        n++;
        break;
      }
    }
    S.pathN = n;
  }

  // ---------------------------------------------------------------- what the players do

  /** how long a car needs to a point: turning, then getting up to speed */
  function reach(c, x, y, z) {
    const dx = x - c.x, dy = y - c.y;
    const d = len2(dx, dy) || 1e-6;
    const fl = len2(c.fx, c.fy) || 1e-6;
    const cos = clamp((dx * c.fx + dy * c.fy) / (d * fl), -1, 1);
    const turn = (1 - cos) * 0.62;
    const top = c.boost > 12 ? 21.5 : c.boost > 0 ? 17 : 14.5;
    const v0 = Math.max(0, (c.vx * dx + c.vy * dy) / d);
    const acc = c.boost > 0 ? 15 : 7;
    const gap = Math.max(0, d - 1.1);
    const run = Math.max(0, top - v0) / acc;
    const far = v0 * run + 0.5 * acc * run * run;
    const t = far >= gap ? (Math.sqrt(v0 * v0 + 2 * acc * gap) - v0) / acc : run + (gap - far) / top;
    return t + turn + (c.ground ? 0 : 0.35) + (z > 2 ? 0.12 + z * 0.035 : 0);
  }

  /** the first place where a car can meet the ball */
  function meet(c) {
    const high = 2 + level * 14 + c.q * 1.5;
    const ai = c.ai;
    for (let i = 2; i < S.pathN; i += 3) {
      const z = path[i * 3 + 2];
      if (z > high || (z > 3 && c.boost < 14 + z * 2)) continue;
      const t = (i + 1) * DT;
      if (reach(c, path[i * 3], path[i * 3 + 1], z) <= t) {
        ai.eta = t; ai.hx = path[i * 3]; ai.hy = path[i * 3 + 1]; ai.hz = z;
        return;
      }
    }
    const k = Math.max(0, S.pathN - 1) * 3;
    ai.hx = path[k]; ai.hy = path[k + 1]; ai.hz = path[k + 2];
    ai.eta = Math.max(4, reach(c, ai.hx, ai.hy, 0));
  }

  function nearestPad(c, x, y, want) {
    let best = -1;
    let least = 1e9;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p.wait > 0.8) continue;
      const d = len2(p.x - c.x, p.y - c.y) + 0.8 * len2(p.x - x, p.y - y) - (p.big ? want : 0);
      if (d < least) (least = d), (best = i);
    }
    return best;
  }

  /** who goes, who waits behind, who stays back; and where each of them wants to be */
  function think() {
    look();
    // (everybody looks before anybody decides: else the second side would know more)
    for (const c of cars) if (!c.demo) meet(c);
    for (const team of S.tick % 12 ? [0, 1] : [1, 0]) {
      const s = team ? -1 : 1; // (towards the other goal)
      const mates = cars.filter((c) => c.team === team && !c.demo);
      // (a better side sees it coming sooner)
      const danger = S.goalIn === -s && S.goalAt < clamp(2.2 + mates.reduce((n, c) => n + c.q, 0) / Math.max(1, mates.length) * 1.1 - S.otTime * 0.008, 0.5, 3.4);
      // the one who goes: soonest there, better from behind the ball; who is on his way keeps going
      const cost = (c) => c.ai.eta + ((c.y - c.ai.hy) * s > 1.5 ? (danger ? 0.25 : 0.7) : 0) - (c.ai.role === 1 ? 0.22 : 0);
      const order = mates.slice().sort((a, b) => cost(a) - cost(b) || a.i - b.i);
      const them = cars.filter((c) => c.team !== team && !c.demo).reduce((m, c) => Math.min(m, c.ai.eta), 9);
      const rest = order.slice(1).sort((a, b) => b.y * s - a.y * s || a.i - b.i);
      const by = ball[1] * s;
      order.forEach((c) => {
        const ai = c.ai;
        const role = c === order[0] ? 1 : c === rest[0] && rest.length > 1 ? 2 : 3;
        if (ai.role !== role) (ai.role = role), (ai.go = false);
        if (role === 1) {
          // alone, against somebody who is there much sooner: stay between him and the goal
          const shade = size === 1 && !danger && !S.kick && them + 0.45 < ai.eta && by < 25;
          ai.go = !shade;
          if (ai.go) aim(c, s, danger);
          else {
            const x = ball[0] * 0.55, y = Math.max(-47, by - 17) * s;
            goTo(c, x, y);
          }
          return;
        }
        ai.go = false;
        ai.aerial = false;
        if (danger && role === 3) return goTo(c, clamp(ball[0] * 0.2, -5, 5), -49 * s);
        const second = role === 2;
        const back = second ? 15 + 5 * (1 - level) : 31;
        let y = clamp(by - back, second ? -44 : -47.5, second ? 24 : 6) * s;
        let x = second ? ball[0] * 0.35 + (c.i % 2 ? 6 : -6) : ball[0] * -0.12;
        if (c.boost < (second ? 38 : 28) && (ai.pad < 0 || pads[ai.pad].wait > 0)) ai.pad = nearestPad(c, x, y, 16);
        if (c.boost > 60) ai.pad = -1;
        if (ai.pad >= 0) (x = pads[ai.pad].x), (y = pads[ai.pad].y);
        goTo(c, x, y);
      });
    }
  }
  const goTo = (c, x, y) => ((c.ai.tx = x), (c.ai.ty = y), (c.ai.tz = 0));

  /** the way into the ball that sends it where it should go, with the mistakes this player makes */
  function aim(c, s, danger) {
    const ai = c.ai;
    if (ai.plan !== S.n) {
      ai.plan = S.n;
      const bad = clamp((1.05 - level * 0.62) * exp(-0.75 * c.q), 0.08, 2.6);
      ai.err = bell(rand) * 0.34 * bad;
      ai.off = bell(rand) * 0.36 * bad;
      // now and then somebody misses altogether
      if (rand() < clamp((0.17 - level * 0.09) * exp(-1.1 * c.q), 0.01, 0.5) && !S.kick) ai.off = (rand() < 0.5 ? -1 : 1) * (1.5 + rand());
      ai.wait = Math.max(0, bell(rand) * 0.05 * bad);
      ai.side = (rand() - 0.5) * (F.GX * 1.35);
    }
    const hx = ai.hx, hy = ai.hy;
    const own = (hy * s + F.Y) / (2 * F.Y); // 0 at the own goal, 1 at theirs
    let gx, gy;
    if (danger || own < 0.24) {
      // away from here: to the nearer side, up the pitch
      gx = (hx >= 0 ? 1 : -1) * (30 + 8 * own);
      gy = (-F.Y + 42) * s;
    } else (gx = ai.side), (gy = (F.Y + 3) * s);
    let dx = gx - hx, dy = gy - hy;
    let l = len2(dx, dy) || 1e-6;
    dx /= l; dy /= l;
    const ce = cos(ai.err), se = sin(ai.err);
    [dx, dy] = [dx * ce - dy * se, dx * se + dy * ce];
    // no car turns a ball by more than so much from the way it comes
    let ax = hx - c.x, ay = hy - c.y;
    l = len2(ax, ay) || 1e-6;
    ax /= l; ay /= l;
    const cross = ax * dy - ay * dx;
    const dot = ax * dx + ay * dy;
    const most = 0.95;
    const ang = atan2(cross, dot);
    if (Math.abs(ang) > most) {
      const a = ang > 0 ? most : -most;
      const ca = cos(a), sa = sin(a);
      dx = ax * ca - ay * sa; dy = ax * sa + ay * ca;
    }
    const gap = l > 9 ? Math.min(7, l * 0.35) * Math.abs(ang > most || ang < -most ? 0.5 : ang) : 0;
    ai.dx = dx; ai.dy = dy;
    ai.tx = hx - dx * (0.95 + gap) - dy * ai.off;
    ai.ty = hy - dy * (0.95 + gap) + dx * ai.off;
    ai.tz = ai.hz;
    ai.at = S.time + ai.eta + ai.wait;
    ai.aerial = ai.hz > 3 || (ai.hz > 2.1 && !c.ground);
  }

  // ---------------------------------------------------------------- the cars

  function turnTo(c, x, y, z, most) {
    // the nose towards a direction, at most so far in one step
    const l = len3(x, y, z) || 1e-9;
    x /= l; y /= l; z /= l;
    const dot = clamp(c.fx * x + c.fy * y + c.fz * z, -1, 1);
    const ang = acos(dot);
    if (ang < 1e-4) return dot;
    const k = Math.min(1, most / ang);
    let nx = c.fx + (x - c.fx) * k, ny = c.fy + (y - c.fy) * k, nz = c.fz + (z - c.fz) * k;
    if (dot < -0.98) (nx += c.uy * 0.1), (ny -= c.ux * 0.1), (nz += 0.1);
    const m = len3(nx, ny, nz) || 1e-9;
    c.fx = nx / m; c.fy = ny / m; c.fz = nz / m;
    return dot;
  }
  /** the roof square to the nose again */
  function square(c, ux, uy, uz) {
    const d = ux * c.fx + uy * c.fy + uz * c.fz;
    ux -= d * c.fx; uy -= d * c.fy; uz -= d * c.fz;
    const l = len3(ux, uy, uz);
    if (l < 1e-6) return;
    c.ux = ux / l; c.uy = uy / l; c.uz = uz / l;
  }
  const spend = (c, on) => {
    c.boosting = !!on && c.boost > 0;
    if (c.boosting) c.boost = Math.max(0, c.boost - 33.3 * DT);
    return c.boosting;
  };
  function jump(c) {
    c.ground = false; c.air = 0; c.jumps = 1;
    c.vx += c.ux * 3.6; c.vy += c.uy * 3.6; c.vz += c.uz * 3.6;
    c.z += 0.03;
  }
  function flip(c, x, y) {
    const l = len2(x, y) || 1e-6;
    x /= l; y /= l;
    c.jumps = 2; c.flip = 0.62;
    const fl = len2(c.fx, c.fy) || 1e-6;
    // forwards or sideways, as the car sees it
    c.flipA = (x * c.fx + y * c.fy) / fl; c.flipB = (x * c.fy - y * c.fx) / fl;
    c.vx += x * 5; c.vy += y * 5; c.vz *= 0.35;
  }

  function drive(c) {
    const ai = c.ai;
    const live = S.phase === "play";
    if (c.flip > 0) c.flip = Math.max(0, c.flip - DT);
    if (S.kick && live && S.time < ai.late + S.from) return void still(c);
    const left = ai.go ? ai.at - S.time : 1;
    const dx = ai.tx - c.x, dy = ai.ty - c.y;
    const d = len2(dx, dy);
    const bx = ball[0] - c.x, by = ball[1] - c.y, bz = ball[2] - c.z;
    const near = len3(bx, by, bz);

    if (c.ground) {
      const s = surf(c.x, c.y, c.z, 0);
      const nx = s.x, ny = s.y, nz = s.z;
      square2(c, nx, ny, nz);
      // where to: a target beside a wall is reached over the floor
      let gx = dx, gy = dy, gz = nz > 0.8 ? 0 : -0.35 * Math.max(4, d);
      const k = gx * nx + gy * ny + gz * nz;
      gx -= k * nx; gy -= k * ny; gz -= k * nz;
      const gl = len3(gx, gy, gz) || 1e-6;
      const rx = c.fy * nz - c.fz * ny, ry = c.fz * nx - c.fx * nz, rz = c.fx * ny - c.fy * nx; // to the right
      const right = (gx * rx + gy * ry + gz * rz) / gl;
      const ahead = (gx * c.fx + gy * c.fy + gz * c.fz) / gl;
      const v = c.vx * c.fx + c.vy * c.fy + c.vz * c.fz;
      c.speed = v;
      let steer = clamp(right * 3.4, -1, 1);
      if (ahead < 0 && Math.abs(steer) < 0.5) steer = steer < 0 ? -1 : 1;
      const slide = ahead < 0.2 && v > 6;
      // how fast: in time for the ball, or as fast as it takes to be back
      let want = CAR.MAX;
      if (ai.go) want = clamp(d / Math.max(0.06, left), 4, CAR.MAX + 4);
      else if (d < 3) want = 2.5;
      else if (d < 11) want = 9;
      if (ahead < 0.5) want = Math.min(want, 11);
      const pay = ai.go ? want > Math.max(v + 0.6, 13.2) || S.kick : c.boost > 48 && d > 20 && v < 20;
      const burn = spend(c, live && ahead > 0.9 && v < CAR.MAX - 0.2 && pay && nz > -0.5);
      let a = 0;
      if (want > v) a = v < 0 ? 35 : v < 14 ? 16 - v * 1.03 : v < CAR.FREE ? 0.6 : burn ? 0 : -0.25;
      else a = want < v - 3 ? -35 : -5.25;
      if (burn) a += 9.92;
      const abs = Math.abs(v);
      const bend = abs < 5 ? 0.69 - abs * 0.0584 : abs < 10 ? 0.398 - (abs - 5) * 0.0326 : abs < 15 ? 0.235 - (abs - 10) * 0.0195 : 0.1375 - (abs - 15) * 0.0062;
      const turn = steer * bend * v * (slide ? 1.75 : 1) * DT;
      c.steer += (steer - c.steer) * 0.25;
      // the nose to the right by that much
      const ct = cos(turn), st = sin(turn);
      c.fx = c.fx * ct + rx * st; c.fy = c.fy * ct + ry * st; c.fz = c.fz * ct + rz * st;
      let sx = c.vx - v * c.fx, sy = c.vy - v * c.fy, sz = c.vz - v * c.fz;
      const grip = slide ? 0.965 : 0.84;
      sx *= grip; sy *= grip; sz *= grip;
      let nv = v + a * DT;
      if (nv > CAR.MAX) nv = Math.max(CAR.MAX, nv - 8 * DT);
      c.vx = c.fx * nv + sx; c.vy = c.fy * nv + sy; c.vz = c.fz * nv + sz - F.G * DT * (1 - nz);
      const p = c.vx * nx + c.vy * ny + c.vz * nz;
      c.vx -= p * nx; c.vy -= p * ny; c.vz -= p * nz;
      if (nz < 0.4 && abs < 5) (c.ground = false), (c.air = 0.2), (c.jumps = 1);

      if (live && ai.go) {
        if (ai.aerial) {
          // up: early enough to be there, and only with the nose about right
          const need = 0.22 + Math.max(0, ai.hz - 1) * 0.105;
          if (left < need + 0.12 && left > 0.1 && ahead > 0.75 && nz > 0.7) jump(c);
        } else if (ai.hz > 1.75 && left < 0.3 && near < 7 && ahead > 0.7) jump(c);
        else if (near < 3.4 && left < 0.2 && ahead > 0.6 && v > 7 && nz > 0.8 && level > 0.12) jump(c), (c.ai.hop = true);
        else if (S.kick && near < 6.2 && v > 14) jump(c), (c.ai.hop = true);
      } else if (live && !ai.go && d > 24 && v > 11.5 && v < 17 && ahead > 0.985 && nz > 0.99 && c.boost < 45 && level > 0.3 && rand() < 0.03) jump(c), (c.ai.hop = true);
      if (!live) spend(c, false);
    } else {
      c.air += DT;
      c.speed = c.vx * c.fx + c.vy * c.fy + c.vz * c.fz;
      let up = false;
      if (live && ai.go && ai.aerial && left > -0.12 && !c.flip) {
        // the push that is missing to be at the ball in time
        const t = Math.max(0.08, left);
        const ex = ai.tx - c.x - c.vx * t, ey = ai.ty - c.y - c.vy * t, ez = ai.tz - 0.25 - c.z - c.vz * t + 0.5 * F.G * t * t;
        const need = (2 * len3(ex, ey, ez)) / (t * t);
        const dot = turnTo(c, ex, ey, ez, 5.2 * DT);
        up = spend(c, need > 4.5 && dot > 0.78);
        square(c, c.ux, c.uy, c.uz + 0.05);
        if (c.jumps === 1 && c.air > 0.12 && c.air < 0.5 && need > 9) (c.jumps = 2), (c.vx += c.ux * 2.9), (c.vy += c.uy * 2.9), (c.vz += c.uz * 2.9);
        else if (c.jumps === 1 && near < 2.3 && c.air < 1.2) flip(c, bx, by);
      } else {
        // land on the wheels, nose where it goes
        const s = surf(c.x, c.y, c.z, 0);
        const close = s.d < 4 && c.vx * s.x + c.vy * s.y + c.vz * s.z < 0;
        const lx = c.vx, ly = c.vy;
        if (!c.flip && len2(lx, ly) > 1) turnTo(c, lx, ly, close ? 0 : c.vz * 0.3, 3.4 * DT);
        const k = 5 * DT;
        square(c, c.ux + (close ? s.x : 0) * k, c.uy + (close ? s.y : 0) * k, c.uz + (close ? s.z : 1) * k);
        spend(c, false);
        const hop = ai.hop && c.jumps === 1 && c.air > 0.07 && (ai.go ? near < 3 : c.air > 0.1);
        if (hop) (ai.hop = false), ai.go ? flip(c, bx + ai.dx, by + ai.dy) : flip(c, c.fx, c.fy);
        else if (live && ai.go && c.jumps === 1 && near < 2.5 && c.air > 0.1 && c.air < 1.2) flip(c, bx + ai.dx * 1.4, by + ai.dy * 1.4);
      }
      c.vz -= F.G * DT;
      if (up) (c.vx += c.fx * 10.6 * DT), (c.vy += c.fy * 10.6 * DT), (c.vz += c.fz * 10.6 * DT);
      const v = len3(c.vx, c.vy, c.vz);
      if (v > CAR.MAX) (c.vx *= CAR.MAX / v), (c.vy *= CAR.MAX / v), (c.vz *= CAR.MAX / v);
    }

    c.x += c.vx * DT; c.y += c.vy * DT; c.z += c.vz * DT;
    const s = surf(c.x, c.y, c.z, 0);
    if (c.ground) {
      const e = CAR.UP - s.d;
      c.x += s.x * e; c.y += s.y * e; c.z += s.z * e;
    } else if (s.d < CAR.UP) {
      const e = CAR.UP - s.d;
      c.x += s.x * e; c.y += s.y * e; c.z += s.z * e;
      const p = c.vx * s.x + c.vy * s.y + c.vz * s.z;
      if (p < 0) {
        c.vx -= p * s.x; c.vy -= p * s.y; c.vz -= p * s.z;
        if (c.air > 0.06) (c.ground = true), (c.jumps = 0), (c.flip = 0), (ai.hop = false);
      }
    }
    // nobody drives out through the edge of a goal
    c.x = clamp(c.x, -F.X + 0.1, F.X - 0.1);
    c.y = clamp(c.y, -F.Y - F.GD + 0.3, F.Y + F.GD - 0.3);
    if (Math.abs(c.y) > F.Y) (c.x = clamp(c.x, -F.GX + 0.4, F.GX - 0.4)), (c.z = Math.min(c.z, F.GZ - 0.2));
    c.fast = len3(c.vx, c.vy, c.vz) >= CAR.SUPER;
  }
  function still(c) {
    c.vx = c.vy = c.vz = 0;
    c.speed = 0;
    c.boosting = false;
  }
  /** on the ground: roof along the surface, nose in it */
  function square2(c, nx, ny, nz) {
    const d = c.fx * nx + c.fy * ny + c.fz * nz;
    let x = c.fx - d * nx, y = c.fy - d * ny, z = c.fz - d * nz;
    const l = len3(x, y, z);
    if (l < 1e-6) (x = c.uy * nz - c.uz * ny), (y = c.uz * nx - c.ux * nz), (z = c.ux * ny - c.uy * nx);
    const m = len3(x, y, z) || 1e-9;
    c.fx = x / m; c.fy = y / m; c.fz = z / m;
    c.ux = nx; c.uy = ny; c.uz = nz;
  }

  // ---------------------------------------------------------------- who hits what

  function carBall(c) {
    const rx = ball[0] - c.x, ry = ball[1] - c.y, rz = ball[2] - c.z;
    if (rx * rx + ry * ry + rz * rz > 3.2) return;
    const sx = c.fy * c.uz - c.fz * c.uy, sy = c.fz * c.ux - c.fx * c.uz, sz = c.fx * c.uy - c.fy * c.ux;
    const a = clamp(rx * c.fx + ry * c.fy + rz * c.fz, -CAR.L + 0.14, CAR.L + 0.14);
    const b = clamp(rx * sx + ry * sy + rz * sz, -CAR.W, CAR.W);
    const e = clamp(rx * c.ux + ry * c.uy + rz * c.uz, -CAR.H, CAR.H + 0.1);
    let nx = rx - a * c.fx - b * sx - e * c.ux, ny = ry - a * c.fy - b * sy - e * c.uy, nz = rz - a * c.fz - b * sz - e * c.uz;
    const d = len3(nx, ny, nz);
    if (d >= F.R || d < 1e-6) return;
    nx /= d; ny /= d; nz /= d;
    ball[0] += nx * (F.R - d); ball[1] += ny * (F.R - d); ball[2] += nz * (F.R - d);
    const vx = c.vx - ball[3], vy = c.vy - ball[4], vz = c.vz - ball[5];
    const into = vx * nx + vy * ny + vz * nz;
    if (into <= 0) return;
    // the push of two bodies, and the kick Rocket League adds to it: flatter, less along the car's nose
    const push = into * 1.05 * (180 / 210);
    ball[3] += nx * push; ball[4] += ny * push; ball[5] += nz * push;
    c.vx -= nx * push * 0.16; c.vy -= ny * push * 0.16; c.vz -= nz * push * 0.16;
    const dv = Math.min(46, len3(vx, vy, vz));
    const k = dv < 5 ? 0.65 : dv < 23 ? 0.65 - ((dv - 5) / 18) * 0.1 : 0.55 - ((dv - 23) / 23) * 0.25;
    let kx = rx, ky = ry, kz = rz * 0.35;
    const fd = kx * c.fx + ky * c.fy + kz * c.fz;
    kx -= 0.35 * fd * c.fx; ky -= 0.35 * fd * c.fy; kz -= 0.35 * fd * c.fz;
    const kl = len3(kx, ky, kz) || 1e-9;
    ball[3] += (kx / kl) * dv * k; ball[4] += (ky / kl) * dv * k; ball[5] += (kz / kl) * dv * k;
    ball[6] += (ny * vz - nz * vy) * 0.12; ball[7] += (nz * vx - nx * vz) * 0.12; ball[8] += (nx * vy - ny * vx) * 0.12;
    if (S.phase === "play") touched(c, dv);
  }

  function points(c, n) {
    c.score += n;
  }
  function touched(c, power) {
    const s = c.team ? -1 : 1;
    const last = S.touch;
    const fresh = !last || last.c !== c || S.time - last.at > 0.35;
    const was = S.goalIn; // (from before this touch)
    const wasAt = S.goalAt;
    look();
    S.kick = false;
    S.touch = { c, at: S.time };
    if (!fresh) return;
    S.n++;
    c.touches++;
    points(c, 2);
    S.touches.unshift(S.touch);
    if (S.touches.length > 8) S.touches.length = 8;
    say("touch", { who: c.i, power });
    // it was going in at our end and is not any more
    if (was === -s && wasAt < 2.4 && S.goalIn !== -s) {
      if (S.shot && S.shot.team !== c.team) {
        c.saves++;
        const epic = wasAt < 0.45;
        points(c, epic ? 75 : 50);
        say("save", { who: c.i, epic });
      } else points(c, 20);
      S.shot = null;
    }
    if (S.goalIn === s && S.goalAt < 3) {
      if (!S.shot || S.shot.c !== c || S.time - S.shot.at > 2) {
        c.shots++;
        points(c, 20);
        S.shot = { c, team: c.team, at: S.time };
        say("shot", { who: c.i });
      }
    } else if (S.goalIn !== s) S.shot = null;
  }

  function carCar(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    const d = len3(dx, dy, dz);
    if (d > 1.15 || d < 1e-6) return;
    const nx = dx / d, ny = dy / d, nz = dz / d;
    const into = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;
    const hits = (p, q, s) => p.team !== q.team && p.fast && (p.fx * nx + p.fy * ny + p.fz * nz) * s > 0.72 && S.phase === "play";
    const demo = into > 6 ? (hits(a, b, 1) ? [a, b] : hits(b, a, -1) ? [b, a] : null) : null;
    if (demo) {
      const [p, q] = demo;
      q.demo = TIMES.respawn;
      q.boosting = false; q.ai.go = false;
      p.demos++;
      points(p, 25);
      say("demo", { who: p.i, on: q.i, x: q.x, y: q.y, z: q.z });
      return;
    }
    const e = (1.15 - d) / 2;
    a.x -= nx * e; a.y -= ny * e; b.x += nx * e; b.y += ny * e;
    if (into > 0) {
      const k = into * 0.62;
      a.vx -= nx * k; a.vy -= ny * k; b.vx += nx * k; b.vy += ny * k;
      if (into > 5) say("bump", { who: a.i, on: b.i });
    }
  }

  function back(c) {
    const s = c.team ? -1 : 1;
    const side = rand() < 0.5 ? -1 : 1;
    Object.assign(c, { demo: 0, x: side * (23 + rand() * 4), y: -46.08 * s, z: CAR.UP, vx: 0, vy: 0, vz: 0, fx: 0, fy: s, fz: 0, ux: 0, uy: 0, uz: 1, ground: true, jumps: 0, flip: 0, boost: 33, fast: false });
    Object.assign(c.ai, { role: 0, pad: -1, plan: -1 });
  }

  // ---------------------------------------------------------------- the match

  function scored(side) {
    const team = side > 0 ? 0 : 1;
    S.score[team]++;
    const mine = S.touches.filter((x) => x.c.team === team);
    // an own goal counts for the last one of the others who touched the ball, if there was one
    const by = mine[0] ? mine[0].c : null;
    const own = S.touch && S.touch.c.team !== team && (!mine[0] || S.time - mine[0].at > 5) ? S.touch.c : null;
    const help = by && mine.find((x) => x.c !== by && mine[0].at - x.at < 5);
    const speed = Math.round(len3(ball[3], ball[4], ball[5]) * 3.6);
    if (by) {
      by.goals++;
      if (!S.shot || S.shot.c !== by) by.shots++, points(by, 20);
      points(by, 100);
    }
    if (help) help.c.assists++, points(help.c, 50);
    S.goal = { team, by: by ? by.i : -1, assist: help ? help.c.i : -1, own: own ? own.i : -1, speed, x: ball[0], y: ball[1], z: ball[2], clock: S.ot ? S.otTime : S.clock, ot: S.ot };
    say("goal", S.goal);
    S.shot = null;
    // in overtime, or with no time left, that was it
    S.last = S.ot || S.clock <= 0;
    if (S.last && S.score[0] === S.score[1]) S.last = false; // (level at 0:00: overtime comes after it)
    S.phase = "goal";
    S.left = TIMES.goal;
    for (const c of cars) if (!c.demo && len3(c.x - ball[0], c.y - ball[1], c.z - ball[2]) < 14) {
      // the explosion throws everybody who is near
      const dx = c.x - ball[0], dy = c.y - ball[1], l = len2(dx, dy) || 1;
      c.ground = false; c.air = 0; c.jumps = 2;
      c.vx += (dx / l) * 9; c.vy += (dy / l) * 9; c.vz += 7;
    }
  }

  function finish() {
    S.over = true;
    S.phase = "end";
    S.left = TIMES.end;
    const won = S.score[0] > S.score[1] ? 0 : 1;
    const best = cars.filter((c) => c.team === won).sort((a, b) => b.score - a.score || a.i - b.i)[0];
    S.mvp = best ? best.i : -1;
    say("end", { won, score: S.score.slice(), mvp: S.mvp });
  }

  function step() {
    S.tick++;
    S.time = S.tick * DT;
    if (S.phase === "done") return;
    if (S.phase !== "play") {
      S.left -= DT;
      if (S.phase === "goal" || S.phase === "end") {
        for (const c of cars) c.demo ? 0 : drive(c);
        if (S.phase === "end") stepBall(ball);
      }
      if (S.left > 0) return;
      if (S.phase === "goal") (S.phase = "replay"), (S.left = TIMES.replay), say("replay", {});
      else if (S.phase === "replay") {
        if (S.last) return finish();
        if (S.clock <= 0 && !S.ot) (S.ot = true), say("overtime", {});
        place();
        S.phase = "count"; S.left = TIMES.count;
      } else if (S.phase === "count") {
        S.phase = "play";
        S.from = S.time;
        say("kickoff", {});
      } else S.phase = "done";
      return;
    }
    if (S.tick % 6 === 0) think();
    for (const p of pads) if (p.wait > 0) p.wait = Math.max(0, p.wait - DT);
    const turn = S.tick % 2 ? cars : turned; // (who is first changes with every step)
    for (const c of turn) {
      if (c.demo) {
        c.demo -= DT;
        if (c.demo <= 0) back(c);
        continue;
      }
      drive(c);
      if (c.boost < 100 && c.z < 1.2) for (const p of pads) {
        if (p.wait > 0) continue;
        const r = p.big ? 2.1 : 1.5;
        if (Math.abs(p.x - c.x) < r && Math.abs(p.y - c.y) < r) {
          c.boost = p.big ? 100 : Math.min(100, c.boost + 12);
          p.wait = p.big ? 10 : 4;
          if (p.big) say("boost", { who: c.i });
        }
      }
    }
    for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) if (!cars[i].demo && !cars[j].demo) carCar(cars[i], cars[j]);
    // the clock waits for the first touch
    if (!S.kick) {
      if (S.ot) S.otTime += DT;
      else if (S.clock > 0) S.clock = Math.max(0, S.clock - DT);
    }
    const down = stepBall(ball);
    for (const c of turn) if (!c.demo) carBall(c);
    if (Math.abs(ball[1]) > F.Y + F.R) return scored(ball[1] > 0 ? 1 : -1);
    // no time left: the match goes on until the ball is on the ground
    if (!S.ot && S.clock <= 0 && down && ball[2] < F.R + 0.15) {
      if (S.score[0] !== S.score[1]) return finish();
      S.ot = true;
      say("overtime", {});
      place();
      S.phase = "count"; S.left = TIMES.count + 1.5;
    }
  }

  place();
  S.step = step;
  S.place = place;
  return S;
}

// ------------------------------------------------------------------ how much better a side has to be

/** the edge that wins with this chance (measured over many matches, test/stream-watch.test.js holds it) */
const EDGE = 0.7;
function edgeOf(p) {
  const q = clamp(p, 0.04, 0.96);
  return clamp(Math.log(q / (1 - q)) * EDGE, -4, 4);
}

/** the result of a match that has been played to its end */
const resultOf = (S) => ({
  score: S.score.slice(), ot: S.ot, won: S.score[0] > S.score[1] ? 0 : 1, mvp: S.mvp, seconds: Math.round(S.time * 10) / 10,
  players: S.cars.map((c) => ({ key: c.key, team: c.team, score: c.score, goals: c.goals, assists: c.assists, saves: c.saves, shots: c.shots, demos: c.demos })),
});
/** nothing goes on for ever: a match that long is broken (steps) */
const MOST_TICKS = 60 * 60 * 40;

module.exports = { math: { sin, cos, atan2, acos, exp }, DT, F, CAR, PADS, TIMES, LENGTH, MOST_TICKS, create, edgeOf, resultOf, rng, hash, surf, clamp };
if (typeof ctx === "object" && ctx) ctx.streamSim = module.exports;
