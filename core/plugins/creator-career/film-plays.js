"use strict";

/**
 * What happens in BoosTok's films (window): every play is a few marks in space and time, for the cars and the ball. What
 * lies between them is worked out here (at): a car glides through its marks, a ball flies as a thrown thing flies. Pure:
 * the same play at the same time is always the same picture, so a film can stand still, go on or run slowly.
 *
 * A play: (side -1|1, k 0..1, how much it differs) => {
 *   len, cars: [{ k: marks, boost: [[from, to]], foe, mate }], ball: marks, hit: [times], goal, bang (two cars meet),
 *   say: [[time, words]], own: the goal is the user's own one, hud: "match" | "training" | "clock", speed: [time, km/h] }
 * A car's mark: [t, x, y, z, yaw, pitch, roll]; yaw left out (null): where it drives. A ball's: [t, x, y, z, how] with how
 * "roll" (no flight) or "on" (it lies on the first car, x y z are from there); nothing: it flies to the next mark.
 */
const FALL = 6.5;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (k) => k * k * (3 - 2 * k);

/** the plays on the pitch */
const PLAYS = {
  /** on the ground, then hard into the corner */
  power: (s, k) => ({ len: 4, hit: [1.5], goal: 2.35, hud: "match", ball: [[0, s * 1, 0.95, 4, "roll"], [1.5, s * 1.2, 0.95, 15], [2.35, s * (-5.5 - k), 4.6 + k, 41]], cars: [{ boost: [[0.1, 1.5]], k: [[0, s * -3, 0, -9], [0.8, s * -0.4, 0, 3], [1.5, s * 1, 0.2, 13.4, null, 8, 0], [2.1, s * 0.4, 0.5, 20, null, -10, s * 200], [2.7, 0, 0, 26, null, 0, s * 360], [4, s * -4, 0, 33, null, 0, s * 360]] }, { foe: true, k: [[0, s * 4, 0, 36, 180], [1.6, s * 1, 0, 38, 200], [2.3, s * -2, 1.6, 38.6, 235, 20, 0], [3, s * -5, 0, 38, 235]] }] }),
  /** up into the air for a cross */
  aerial: (s, k) => ({ len: 4.4, hit: [2], goal: 2.85, hud: "match", ball: [[0, s * 25, 1, 14], [2, s * 2, 9 + k * 2, 22], [2.85, s * -5, 4.2, 41]], cars: [{ boost: [[0.3, 2]], k: [[0, s * -4, 0, -6], [0.7, s * -2.4, 0, 2.4], [1.3, s * -0.6, 3.2, 10.5, null, 42, 0], [2, s * 1.5, 8.2 + k * 2, 20.7, null, 30, s * 20], [2.7, s * 1, 7, 27, null, -10, s * 180], [3.5, s * -1, 0.6, 32, null, 0, s * 360], [4.4, s * -3, 0, 36, null, 0, s * 360]] }, { foe: true, k: [[0, s * -3, 0, 37, 180], [2, s * 1, 0, 37, 170], [2.8, s * -2, 2.4, 38.4, 240, 30, 0], [3.6, s * -5, 0, 38, 240]] }] }),
  /** off the backboard, and once more */
  double: (s, k) => ({ len: 4.6, hit: [0.8, 2.5], goal: 3.05, hud: "match", ball: [[0, 0, 5.5, 12], [0.8, s * 0.6, 6, 17], [1.65, s * -1, 11.5, 39], [2.5, s * -1.4, 9 + k, 29], [3.05, s * 4, 2.6, 41]], cars: [{ boost: [[0, 0.8], [1, 2.5]], k: [[0, s * -1, 2.4, 6, 0, 38, 0], [0.8, s * 0.3, 5.3, 15.6, 0, 28, 0], [1.7, s * -1.2, 7.4, 22, 0, 16, s * 120], [2.5, s * -1.3, 8.3 + k, 27.6, 0, 12, s * 360], [3.2, s * -0.6, 5.5, 33, 0, -18, s * 500], [4, 0, 0.3, 37, 0, 0, s * 720], [4.6, s * 2, 0, 38, 60, 0, s * 720]] }, { foe: true, k: [[0, s * -4, 0, 38, 90], [1.6, s * 2, 0, 38.4, 90], [2.6, s * -1, 1.4, 38.6, 200, 20, 0], [3.4, s * -4, 0, 38, 220]] }] }),
  /** up the wall, over the head and down */
  ceiling: (s, k) => ({ len: 5, hit: [2.9], goal: 3.65, hud: "training", ball: [[0, s * 27, 3, 2], [1.3, s * 24, 13.5, 13], [2.9, s * 7, 9.5 + k, 26], [3.65, s * -4.5, 3.5, 41]], cars: [{ boost: [[0, 1.2], [2.2, 2.9]], k: [[0, s * 24, 0, -12, null, 0, 0], [0.5, s * 28.6, 2.5, -4, 0, 30, s * 88], [1.2, s * 27.6, 14, 7, 0, 30, s * 96], [1.9, s * 18, 17, 15, null, 4, s * 180], [2.5, s * 11, 14, 21, null, -12, s * 300], [2.9, s * 7.6, 10.6 + k, 24.8, null, -22, s * 360], [3.6, s * 4, 5, 31, null, -30, s * 480], [4.3, s * 2, 0, 35, null, 0, s * 720], [5, 0, 0, 38, null, 0, s * 720]] }] }),
  /** all four wheels on the ball, and a second jump for it */
  reset: (s, k) => ({ len: 4.8, hit: [1.9, 2.8], goal: 3.45, hud: "training", say: [[1.95, "RESET"]], ball: [[0, s * 3, 2, 3], [1.9, s * 1, 11.4 + k, 20], [2.8, s * 0.2, 11, 28], [3.45, s * -5.5, 4, 41]], cars: [{ boost: [[0, 1.6], [2.1, 2.8]], k: [[0, s * -1, 0, -7], [0.6, s * 0, 1.2, 1, null, 48, 0], [1.3, s * 0.8, 7, 11, null, 30, s * 130], [1.9, s * 1, 9.95 + k, 19.6, 0, 6, s * 180], [2.4, s * 0.8, 10.6, 23.8, 0, 2, s * 300], [2.8, s * 0.5, 10.4, 26.4, 0, -120, s * 360], [3.3, s * 0.2, 8, 31, 0, -360, s * 360], [4.1, 0, 0, 36, 0, -360, s * 360], [4.8, s * -2, 0, 38, 0, -360, s * 360]] }] }),
  /** the ball on the roof, through the air into the goal */
  carry: (s, k) => ({ len: 4.8, hit: [3.05], goal: 3.6, hud: "match", ball: [[0, 0, 1.95, 0.25, "on"], [1.1, 0, 1.95, 0.3, "on"], [1.9, 0, 1.75, 0.8, "on"], [3.05, s * 0.5, 11, 32], [3.6, s * -4, 3 + k, 41]], cars: [{ boost: [[0.2, 3.05]], k: [[0, s * -7, 0, -8], [0.7, s * -5.4, 0, -1], [1.2, s * -4, 0.5, 5, null, 26, 0], [1.9, s * -2, 4.6, 14, null, 42, s * 30], [2.6, s * 0, 8.6, 25, null, 26, s * -20], [3.05, s * 0.4, 9.9, 30.6, null, 4, 0], [3.6, 0, 7.5, 35, null, -30, s * 160], [4.3, s * -1, 0, 37.6, null, 0, s * 360], [4.8, s * -2, 0, 38.4, null, 0, s * 360]] }, { foe: true, k: [[0, s * 2, 0, 30, 180], [1.4, s * -2, 0, 22, 190], [2.2, s * -3, 3, 17, 200, 40, 0], [3, s * -4, 0, 12, 200]] }] }),
  /** over the head with a backflip */
  musty: (s, k) => ({ len: 4.2, hit: [1.75], goal: 2.75, hud: "training", ball: [[0, 0, 1.95, 0.35, "on"], [1.2, 0, 1.95, 0.5, "on"], [1.6, 0, 2.3, 0.75, "on"], [1.75, s * 0.2, 3.6, 13], [2.75, s * (4 + k), 3.6, 41]], cars: [{ boost: [[0.1, 1.1]], k: [[0, s * -2, 0, -6], [1.2, s * -0.4, 0, 6.6], [1.45, s * 0, 1, 9.3, null, -12, 0], [1.75, s * 0.2, 1.9, 12.2, 0, 90, 0], [2.1, s * 0.3, 1.9, 15, 0, 270, 0], [2.5, s * 0.4, 0, 18, 0, 360, 0], [4.2, s * 3, 0, 31, null, 360, 0]] }, { foe: true, k: [[0, s * -2, 0, 38, 180], [1.9, s * -1, 0, 37, 160], [2.7, s * 2, 1.4, 38, 120, 10, 0], [3.4, s * 4, 0, 38, 120]] }] }),
  /** squeezed against the wall: gone */
  pinch: (s, k) => ({ len: 3.6, hit: [1.25], goal: 1.75, hud: "match", speed: [1.27, 171 + Math.round(k * 58)], ball: [[0, s * 18, 0.95, 2, "roll"], [1.25, s * 28.6, 1, 6, "roll"], [1.75, s * 2, 3.4, 41]], cars: [{ boost: [[0, 1.25]], k: [[0, s * 2, 0, -9], [0.7, s * 15, 0, -1], [1.25, s * 27, 0.3, 5.2, null, 6, 0], [1.6, s * 28.2, 2.6, 8, null, 20, s * 70], [2.4, s * 27, 4, 15, 0, 0, s * 80], [3.1, s * 24, 0, 22, null, 0, 0], [3.6, s * 21, 0, 26, null, 0, 0]] }, { foe: true, k: [[0, s * 12, 0, 30, 200], [1.3, s * 10, 0, 22, 150], [3, s * 20, 0, 18, 120]] }] }),
  /** straight from the kickoff */
  kickoff: (s, k) => ({ len: 4.2, hit: [1.3], goal: 2.7, hud: "match", ball: [[0, 0, 0.95, 0, "roll"], [1.3, 0, 0.95, 0], [2.1, s * 2.4, 0.95, 22], [2.7, s * (4 + k * 2), 2.4, 41]], cars: [{ boost: [[0, 1.3]], k: [[0, s * -14, 0, -22], [0.6, s * -7.5, 0, -12.4, null, 0, 0], [0.95, s * -4, 0.7, -7, null, -40, s * 180], [1.3, s * -0.9, 0.15, -1.4, null, -20, s * 360], [1.9, s * 2, 0.4, 6, null, 0, s * 360], [4.2, s * 4, 0, 30, null, 0, s * 360]] }, { foe: true, boost: [[0, 1.35]], k: [[0, s * 14, 0, 22], [0.8, s * 6.6, 0, 11], [1.38, s * 1.4, 0.2, 1.4], [2.1, s * -5, 0.6, -5, null, 0, 200], [3, s * -9, 0, -12, null, 0, 360]] }] }),
  /** a pass out of the corner, first time */
  pass: (s, k) => ({ len: 4.4, hit: [0.9, 2.1], goal: 2.9, hud: "match", ball: [[0, s * 24, 0.95, 25, "roll"], [0.9, s * 25, 0.95, 31], [2.1, s * 1, 2.6 + k, 24], [2.9, s * -6, 3.8, 41]], cars: [{ boost: [[0.4, 2.1]], k: [[0, s * -9, 0, -4], [1.2, s * -3.6, 0, 11], [1.8, s * -0.2, 0.9, 19.4, null, 20, 0], [2.1, s * 0.7, 1.7, 22.6, null, 4, s * -60], [2.8, s * 1, 0.8, 29, null, -6, s * -300], [3.4, 0, 0, 33, null, 0, s * -360], [4.4, s * -3, 0, 37, null, 0, s * -360]] }, { mate: true, boost: [[0, 0.9]], k: [[0, s * 17, 0, 15], [0.9, s * 24, 0, 29.6], [1.5, s * 23, 0.4, 33, null, 0, 0], [2.6, s * 15, 0, 36, null, 0, 0], [4.4, s * 2, 0, 34, null, 0, 0]] }, { foe: true, k: [[0, s * 5, 0, 37, 120], [1, s * 9, 0, 35, 130], [2.4, s * 1, 0.8, 37.8, 250], [3.2, s * -4, 0, 38, 250]] }] }),
  /** three cars, three touches */
  team: (s, k) => ({ len: 5, hit: [0.7, 1.7, 2.9], goal: 3.6, hud: "match", ball: [[0, s * -16, 0.95, -4, "roll"], [0.7, s * -15, 0.95, 2], [1.7, s * 13, 2.2, 15], [2.9, s * -3, 5 + k * 2, 27], [3.6, s * 5, 2.4, 41]], cars: [{ boost: [[1, 2.9]], k: [[0, s * -6, 0, -12], [1.5, s * -7, 0, 6], [2.3, s * -4.8, 2, 19, null, 34, 0], [2.9, s * -3.2, 4.3 + k * 2, 25.6, null, 16, s * 40], [3.6, s * -2, 3, 31, null, -10, s * 300], [4.2, s * -1, 0, 35, null, 0, s * 360], [5, s * 1, 0, 38, null, 0, s * 360]] }, { mate: true, boost: [[0, 0.7]], k: [[0, s * -20, 0, -12], [0.7, s * -15.6, 0, 0.6], [1.6, s * -12, 0.3, 9], [5, s * -6, 0, 24]] }, { mate: true, boost: [[0.4, 1.7]], k: [[0, s * 20, 0, -8], [1.2, s * 15, 0.4, 8, null, 12, 0], [1.7, s * 13.4, 1.4, 13.8, null, 0, 0], [2.4, s * 10, 0.2, 19, null, 0, s * -360], [5, s * 6, 0, 33, null, 0, s * -360]] }, { foe: true, k: [[0, 0, 0, 34, 200], [1.6, s * 4, 0, 32, 120], [2.9, s * 2, 1.2, 37, 250], [3.8, s * 2, 0, 38, 250]] }] }),
  /** out of the corner of the goal */
  save: (s, k) => ({ len: 4, own: true, hit: [0.9, 1.95], hud: "match", say: [[2, "WHAT A SAVE!"]], ball: [[0, s * -6, 1.4, 6], [0.9, s * -4, 1.6, 12], [1.95, s * 5.4, 4.6 + k, 38.2], [3.2, s * 25, 4, 24], [4, s * 27, 0.95, 12]], cars: [{ boost: [[1, 1.95]], k: [[0, s * -7, 0, 38.6, s * 80], [0.9, s * -4.4, 0, 38.4, s * 84], [1.4, s * 0.4, 1.2, 38, s * 88, 34, 0], [1.95, s * 4.3, 4 + k, 37.8, s * 92, 24, s * 40], [2.5, s * 6.6, 3.6, 37, s * 90, -10, s * 240], [3.1, s * 9, 0, 36, s * 100, 0, s * 360], [4, s * 14, 0, 32, s * 130, 0, s * 360]] }, { foe: true, boost: [[0, 0.9]], k: [[0, s * -7, 0, -2], [0.9, s * -4.4, 0.5, 10.6, null, 6, 0], [1.6, s * -1, 0.9, 18, null, -20, 180], [2.4, s * 2, 0, 25, null, 0, 360], [4, s * 8, 0, 32, null, 0, 360]] }] }),
  /** it was over already */
  line: (s, k) => ({ len: 4.2, own: true, hit: [2.2], hud: "match", say: [[2.3, "NO WAY!"]], ball: [[0, s * -10, 5, 14], [1.1, s * -4, 0.95, 28], [2.2, s * (2 + k), 1.3, 39.4], [3, s * 15, 5, 30], [4.2, s * 26, 0.95, 14]], cars: [{ boost: [[0.2, 2.2]], k: [[0, s * 24, 0, 20, null], [0.9, s * 18, 0, 31], [1.6, s * 9, 0, 38.4, null, 0, 0], [2.2, s * (3.1 + k), 0.4, 39.2, s * -92, 0, s * 70], [2.8, s * -1, 0.9, 38.6, s * -92, 0, s * 260], [3.4, s * -5, 0, 38, s * -90, 0, s * 360], [4.2, s * -10, 0, 36, s * -120, 0, s * 360]] }, { foe: true, k: [[0, s * -14, 0, 4], [1.2, s * -7, 0, 20], [2.2, s * -2, 0, 31], [4.2, s * 6, 0, 36]] }] }),
  /** he stood in the way */
  demo: (s, k) => ({ len: 3.6, bang: 1.7, hud: "match", say: [[1.74, "DEMO!"]], ball: [[0, s * -12, 0.95, 22, "roll"], [3.6, s * -8, 0.95, 27, "roll"]], cars: [{ boost: [[0, 2.2]], fast: true, k: [[0, s * -5, 0, -14], [0.9, s * -1.6, 0, 1], [1.7, s * 1, 0, 16], [2.6, s * 3, 0, 32], [3.6, s * 12, 0, 37, null]] }, { foe: true, until: 1.7, k: [[0, s * (15 + k * 4), 0, 20], [1.7, s * 1.2, 0, 17.4]] }] }),
  /** an open goal */
  miss: (s, k) => ({ len: 4.6, hud: "match", say: [[2.3, "OOPS"]], ball: [[0, s * 0.3, 0.95, 31, "roll"], [4.6, s * 0.7, 0.95, 33.4, "roll"]], cars: [{ boost: [[0.1, 1.7]], k: [[0, s * -1, 0, -2], [1.2, s * -0.4, 0, 20], [1.6, s * (1 + k * 0.4), 0.8, 27, null, 16, 0], [2.1, s * 2.6, 2.4, 35, null, -30, s * 200], [2.7, s * 4, 0.6, 41.5, null, -40, s * 360], [3.4, s * 4.6, 0, 44, null, 0, s * 540], [4.6, s * 4.6, 0, 44.4, s * 20, 0, s * 540]] }] }),
  /** up, and past it */
  whiff: (s, k) => ({ len: 4.4, hud: "match", say: [[2.5, "???"]], ball: [[0, s * 14, 1, 20], [2, s * 1, 8, 22], [3.4, s * -9, 0.95, 24], [4.4, s * -14, 2, 25]], cars: [{ boost: [[0.3, 2.3]], k: [[0, s * -3, 0, -4], [0.8, s * -1.4, 0, 5], [1.4, s * -0.2, 4.6, 13, null, 46, 0], [2, s * 0.6, 10.6 + k, 20.4, null, 36, s * 60], [2.8, s * 2, 13, 29, null, 6, s * 420], [3.8, s * 3, 3, 37, null, -50, s * 700], [4.4, s * 3, 0.3, 38, null, 0, s * 720]] }, { mate: true, k: [[0, s * -14, 0, 6], [2, s * -12, 0, 14], [3, s * -11, 0, 17, s * 30], [4.4, s * -11, 0, 17.4, s * 60]] }] }),
  /** the right shot, the wrong goal */
  wrong: (s, k) => ({ len: 4.2, own: true, hit: [1.5], goal: 2.3, hud: "match", say: [[2.9, "OUR GOAL?"]], ball: [[0, s * 9, 6, 16], [1.5, s * 2, 2, 24], [2.3, s * (-3 - k * 3), 3, 41]], cars: [{ boost: [[0, 1.5]], k: [[0, s * -3, 0, -2], [0.9, s * 0, 0, 13], [1.5, s * 1.6, 1.2, 22.6, null, 12, 0], [2.2, s * 2, 0.6, 30, null, -10, s * 180], [2.8, s * 1, 0, 34, null, 0, s * 360], [4.2, s * -1, 0, 36.6, null, 0, s * 360]] }, { mate: true, k: [[0, s * -7, 0, 37, 180], [1.6, s * -3, 0, 37.5, 180], [2.3, s * -1, 1.4, 38.4, 180, 10, 0], [3, s * -1, 0, 38, 180], [4.2, s * -1, 0, 38, 150]] }] }),
  /** the bar, and still in */
  bar: (s, k) => ({ len: 5, hit: [1.2, 1.95], goal: 3.9, hud: "match", ball: [[0, s * 1, 0.95, 6, "roll"], [1.2, s * 1, 0.95, 16], [1.95, s * -2, 6.6, 39], [2.8, s * -1.4, 0.95, 32], [3.3, s * -1, 0.95, 36, "roll"], [3.9, s * (-0.6 + k), 0.95, 41]], cars: [{ boost: [[0, 1.2]], k: [[0, 0, 0, -8], [1.2, s * 0.9, 0.2, 14.5, null, 6, 0], [1.8, s * 0.6, 0.6, 20, null, -10, s * 200], [2.4, 0, 0, 24, null, 0, s * 360], [5, s * -3, 0, 33, null, 0, s * 360]] }, { foe: true, k: [[0, s * 3, 0, 38, 180], [1.9, s * -2, 2.5, 38.4, 240, 40, 0], [2.7, s * -6, 0, 37, 240], [3.9, s * -4, 0, 37.6, 80], [5, s * -4, 0, 37.6, 80]] }] }),
  /** the clock has run out, the ball must not touch the floor */
  zero: (s, k) => ({ len: 5, hit: [0.9, 2.2], goal: 3.1, hud: "clock", ball: [[0, s * -8, 6, 4], [0.9, s * -5, 3, 11], [2.2, s * 1, 3.4, 25], [3.1, s * (4 + k), 1.2, 41]], cars: [{ boost: [[0, 2.2]], k: [[0, s * -10, 0.4, -4, null, 10, 0], [0.9, s * -5.4, 2.2, 9.5, null, 16, 0], [1.5, s * -2.4, 0.4, 16, null, -4, s * 360], [1.9, s * -0.4, 1.3, 21, null, 24, s * 360], [2.2, s * 0.7, 2.6, 23.5, null, 4, s * 400], [2.9, s * 2, 1, 29, null, -10, s * 620], [3.5, s * 2, 0, 33, null, 0, s * 720], [5, s * 3, 0, 37, null, 0, s * 720]] }, { foe: true, k: [[0, s * 6, 0, 30, 200], [1.5, s * 2, 0, 33, 190], [2.3, s * 0, 3.4, 34, 190, 30, 0], [3, s * -1, 1, 33, 190], [3.6, s * -2, 0, 33, 190]] }] }),
  /** nothing but show */
  twist: (s, k) => ({ len: 5, hit: [2.7], goal: 3.5, hud: "training", ball: [[0, s * 2, 1, 2], [2.7, s * 0.5, 9 + k * 2, 25], [3.5, s * -5, 4.8, 41]], cars: [{ boost: [[0.3, 2.7]], k: [[0, s * -4, 0, -8], [0.7, s * -2.6, 0.6, 1, null, 40, 0], [1.2, s * -1.6, 4.5, 8, 10, 50, s * 300], [1.9, s * -0.4, 8.4, 16, -14, 30, s * 900], [2.7, s * 0.3, 8.1 + k * 2, 23.6, 0, 18, s * 1440], [3.4, 0, 6, 30, 0, -20, s * 1700], [4.2, s * -1, 0, 35, 0, 0, s * 1800], [5, s * -2, 0, 37, 0, 0, s * 1800]] }] }),
  /** who is first at the ball */
  race: (s, k) => ({ len: 4, hit: [2.5], goal: 3.2, hud: "training", ball: [[0, 0, 0.95, 21, "roll"], [2.5, 0, 0.95, 21], [3.2, s * -3, 2.6, 41]], cars: [{ boost: [[0, 2.5]], fast: true, k: [[0, s * 2, 0, -30], [0.5, s * 2, 0, -25], [0.75, s * 2, 0.8, -20, null, -30, s * 120], [1.1, s * 1.8, 0.1, -12, null, -60, s * 360], [2.5, s * 0.4, 0, 19.4, null, 0, s * 360], [3.3, 0, 0, 30, null, 0, s * 360], [4, s * -1, 0, 36, null, 0, s * 360]] }, { mate: true, boost: [[0, 2.8]], k: [[0, s * -2.4, 0, -30], [1, s * -2.4, 0, -18.5], [2.5, s * -2, 0, 9 - k * 3], [4, s * -2, 0, 26]] }] }),
  /** everybody dances */
  party: (s, k) => ({ len: 6, hud: "", ball: [[0, 0, 5, 12], [0.75, 0, 0.95, 12], [1.5, 0, 5, 12], [2.25, 0, 0.95, 12], [3, 0, 5, 12], [3.75, 0, 0.95, 12], [4.5, 0, 5, 12], [5.25, 0, 0.95, 12], [6, 0, 5, 12]], cars: Array.from({ length: 5 }, (_, i) => {
    const a = (i / 5) * 360;
    const at = (d) => [Math.sin(((a + d) * Math.PI) / 180) * 5.4, Math.cos(((a + d) * Math.PI) / 180) * 5.4 + 12];
    return { foe: i % 2 === 1, mate: i === 2, k: Array.from({ length: 13 }, (_x, n) => {
      const [x, z] = at(s * n * 20);
      return [n / 2, x, n % 2 ? 1.5 + k * 0.4 : 0, z, a + s * n * 20 + 180, 0, n % 4 === 1 || n % 4 === 2 ? 0 : 0].map((v, j) => (j === 6 ? s * Math.floor((n + 1) / 4) * 360 : v));
    }) };
  }) }),
};

/** the moment a ball is at, and how fast it turns @param {any[]} marks @param {number} t @param {(t: number) => any} [car] */
function ballAt(marks, t, car) {
  let i = 0;
  while (i < marks.length - 2 && t >= marks[i + 1][0]) i++;
  const a = marks[i];
  const b = marks[Math.min(i + 1, marks.length - 1)];
  const len = Math.max(0.001, b[0] - a[0]);
  const k = clamp((t - a[0]) / len, 0, 1);
  const on = (m, at) => {
    const c = car && car(at);
    return c ? [c.p[0] + m[1], c.p[1] + m[2] - 0.4, c.p[2] + m[3]] : [m[1], m[2], m[3]];
  };
  if (a[4] === "on") {
    if (b[4] === "on") return on([0, lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)], t);
    // it leaves the roof: first still on it, at the end where the next mark is
    const p = on(a, t);
    const q = ease(k);
    return [lerp(p[0], b[1], q), lerp(p[1], b[2], q), lerp(p[2], b[3], q)];
  }
  const x = lerp(a[1], b[1], k);
  const z = lerp(a[3], b[3], k);
  if (a[4] === "roll") return [x, lerp(a[2], b[2], k), z];
  // thrown: as fast upwards as it takes to be there in time
  const up = (b[2] - a[2]) / len + (FALL * len) / 2;
  const s = k * len;
  return [x, Math.max(0.95, a[2] + up * s - (FALL * s * s) / 2), z];
}
/** where a car is, and how it lies */
function carAt(marks, t) {
  let i = 0;
  while (i < marks.length - 2 && t >= marks[i + 1][0]) i++;
  const b = marks[i];
  const c = marks[Math.min(i + 1, marks.length - 1)];
  const a = marks[Math.max(0, i - 1)];
  const d = marks[Math.min(marks.length - 1, i + 2)];
  const len = Math.max(0.001, c[0] - b[0]);
  const k = clamp((t - b[0]) / len, 0, 1);
  // a curve through the marks, as fast in each as from the one before to the one after
  const along = (n, kk) => {
    const m0 = ((c[n] - a[n]) / Math.max(0.001, c[0] - a[0])) * len;
    const m1 = ((d[n] - b[n]) / Math.max(0.001, d[0] - b[0])) * len;
    const k2 = kk * kk;
    const k3 = k2 * kk;
    return (2 * k3 - 3 * k2 + 1) * b[n] + (k3 - 2 * k2 + kk) * m0 + (-2 * k3 + 3 * k2) * c[n] + (k3 - k2) * m1;
  };
  const p = [along(1, k), Math.max(0, along(2, k)), along(3, k)];
  if (b[2] === 0 && c[2] === 0) p[1] = 0;
  const q = [along(1, k + 0.02), 0, along(3, k + 0.02)];
  const drive = (Math.atan2(q[0] - p[0], q[2] - p[2]) * 180) / Math.PI;
  const still = Math.hypot(q[0] - p[0], q[2] - p[2]) < 0.0005;
  const yawOf = (m) => (m[4] == null ? null : m[4]);
  const [y0, y1] = [yawOf(b), yawOf(c)];
  const near = (from, to) => from + ((((to - from) % 360) + 540) % 360) - 180;
  const way = still ? (y0 == null ? 0 : y0) : drive;
  const yaw = y0 != null && y1 != null ? lerp(y0, near(y0, y1), ease(k)) : y0 != null ? lerp(y0, near(y0, way), ease(k)) : y1 != null ? lerp(way, near(way, y1), ease(k)) : way;
  return { p, yaw, pitch: lerp(b[5] || 0, c[5] || 0, ease(k)), roll: lerp(b[6] || 0, c[6] || 0, ease(k)) };
}

/** which plays tell which kind of post; the first ones of a list are no better than the last */
const KINDS = {
  goals: ["power", "aerial", "pass", "kickoff", "bar", "carry"],
  hattrick: ["aerial", "double", "power", "twist"],
  overtime: ["aerial", "double", "pass", "power"],
  zero: ["zero"],
  passes: ["pass", "team"],
  saves: ["save", "line"],
  grind: ["ceiling", "reset", "musty", "twist", "double"],
  demo: ["demo"],
  fail: ["miss", "whiff", "wrong"],
  setup: ["desk"],
  title: ["trophy"],
  look: ["garage"],
  rank: ["rank"],
  board: ["board"],
  tour: ["tour"],
  quiz: ["quiz"],
  party: ["party"],
  race: ["race"],
};
/** the user's own scenes (logic.js KINDS) are told by the same films */
const OWN = { title: "title", otGoal: "overtime", zeroGoal: "zero", lateGoal: "goals", hatTrick: "hattrick", epicSave: "saves", wall: "saves", goal: "goals", save: "saves", funny: "fail" };
/** the films that are no play on the pitch (clip.js draws them) */
const ROOMS = ["desk", "trophy", "garage", "rank", "board", "tour", "quiz"];

module.exports = { PLAYS, KINDS, OWN, ROOMS, ballAt, carAt };
if (typeof ctx === "object" && ctx) ctx.boostPlays = module.exports; // for clip.js, in the window
