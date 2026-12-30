"use strict";

/**
 * The goal music's numbers and the cut itself: pure. In the game window this file hands its functions to ui.js as
 * ctx.goalMusic; the main process and the tests load it directly.
 */

/** samples a second, as Rocket League plays */
const RATE = 48000;
/** how long the song plays (s): after a goal there are about 12 seconds until the kickoff ends it, more after the last one */
const LENGTH = { min: 3, max: 20, usual: 15 };
/** as loud as the game's own anthems: the middle loudness every song is brought to, and the loudest it may get */
const LOUD = 0.2;
const PEAK = 0.95;
const FADE_IN = 0.02;
const FADE_OUT = 1;

/**
 * The part of the song as it plays: 16 bit, left and right side by side.
 * @param {Float32Array[]} channels the whole song, one or two channels at RATE
 * @param {{ start: number, length: number, volume: number }} o seconds, and 0 to 100
 * @returns {Int16Array}
 */
function cut(channels, o) {
  const left = channels[0];
  const right = channels[1] || left;
  const n = Math.max(0, Math.min(Math.round(o.length * RATE), left.length - Math.round(o.start * RATE)));
  const from = left.length - n < Math.round(o.start * RATE) ? left.length - n : Math.round(o.start * RATE);
  let sum = 0;
  let top = 0;
  for (let i = from; i < from + n; i++) {
    sum += left[i] * left[i] + right[i] * right[i];
    top = Math.max(top, Math.abs(left[i]), Math.abs(right[i]));
  }
  const middle = Math.sqrt(sum / Math.max(1, 2 * n));
  // (silence stays silence, and a quiet part is not blown up without end)
  const gain = (middle > 1e-4 ? Math.min(LOUD / middle, PEAK / top, 8) : 1) * Math.max(0, Math.min(1, o.volume / 100));
  const out = new Int16Array(n * 2);
  const up = FADE_IN * RATE;
  const down = Math.min(FADE_OUT * RATE, n / 3);
  for (let i = 0; i < n; i++) {
    const g = gain * Math.min(1, i / up, (n - i) / down) * 32767;
    out[2 * i] = Math.round(left[from + i] * g);
    out[2 * i + 1] = Math.round(right[from + i] * g);
  }
  return out;
}

/** where the loudest part of this length begins (s): most songs have there what one wants to hear */
function best(/** @type {Float32Array[]} */ channels, /** @type {number} */ length) {
  const x = channels[0];
  const secs = Math.floor(x.length / RATE);
  const e = [];
  for (let s = 0; s < secs; s++) {
    let sum = 0;
    for (let i = s * RATE; i < (s + 1) * RATE; i += 16) sum += x[i] * x[i];
    e.push(sum);
  }
  const n = Math.round(length);
  if (secs <= n) return 0;
  let now = e.slice(0, n).reduce((a, b) => a + b, 0);
  let top = now;
  let at = 0;
  for (let s = 1; s + n <= secs; s++) {
    now += e[s + n - 1] - e[s - 1];
    if (now > top * 1.02) [top, at] = [now, s];
  }
  return at;
}

/** seconds as 1:05 */
const clock = (/** @type {number} */ s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

const RULES = { RATE, LENGTH, cut, best, clock };

module.exports = function activate(ctx) {
  ctx.goalMusic = RULES;
};
Object.assign(module.exports, RULES);
