"use strict";

/**
 * The sound of BoosTok's films (window), made here from tones and noise, no files: a little track for every film in one of
 * seven kinds, and what happens in the picture (boost, a hit, a goal). Everything hangs on the film's own pictures: a film
 * that rests, is paused or is not seen makes no sound, and there is only ever one that is heard.
 *
 * ctx.boostSound = { follow(film), stop(), volume(0..100), nameOf(tune) }
 */
const NAMES = ["Night Drive", "Third Man", "Golden Boost", "Left Goal", "No Brakes", "Kickoff", "Ceiling", "Orbit", "Pad Path", "Overtime Blues", "Supersonic", "Slow Roll", "Backboard", "Late Bus", "Full Send", "Neon Rain", "Corner Cut", "Zero Seconds", "Soft Touch", "Wave Dash"];
const MORE = ["", "", "", " (sped up)", " (slowed)", " Pt. 2", " (live)"];
/** steps are sixteenths; k kick, s snare, h hat: one sign each; bass and lead: steps of the scale, "." for nothing */
const KINDS = [
  { bpm: 142, k: "x.....x...x.....", s: "........x.......", h: "x.x.x.xxx.x.x.xx", bass: "0.....0...3.....", lead: "..4..5..7..5..4.", wave: "square", low: "sawtooth", cut: 900, scale: [0, 2, 3, 5, 7, 8, 10] },
  { bpm: 84, k: "x......x..x.....", s: "....x.......x...", h: "x.x.x.x.x.x.x.x.", bass: "0.......4.......", lead: "4...2...5...4.2.", wave: "triangle", low: "sine", cut: 600, scale: [0, 2, 4, 5, 7, 9, 11], swing: 0.16 },
  { bpm: 126, k: "x...x...x...x...", s: "....x.......x...", h: "..x...x...x...x.", bass: "..0...0...0...2.", lead: "0..4..7..4..2..4", wave: "sawtooth", low: "sawtooth", cut: 700, scale: [0, 2, 3, 5, 7, 8, 10] },
  { bpm: 104, k: "x...x...x...x...", s: "....x.......x...", h: "x.x.x.x.x.x.x.x.", bass: "0.0.0.0.0.0.0.0.", lead: "7...5...4...2...", wave: "sawtooth", low: "sawtooth", cut: 520, scale: [0, 2, 3, 5, 7, 8, 10] },
  { bpm: 150, k: "x...x...x...x...", s: "....x.......x...", h: "x.xxx.xxx.xxx.xx", bass: "0..0..0.3..3..3.", lead: "0247024713571357", wave: "square", low: "square", cut: 1500, scale: [0, 2, 4, 5, 7, 9, 11] },
  { bpm: 174, k: "x.........x.....", s: "....x.......x...", h: "x.x.x.x.x.x.x.x.", bass: "0.......0..3....", lead: "4.......7.......", wave: "triangle", low: "sawtooth", cut: 460, scale: [0, 2, 3, 5, 7, 8, 10] },
  { bpm: 96, k: "x..x..x.x..x..x.", s: "...x..x....x..x.", h: "x.x.x.x.x.x.x.x.", bass: "0..0..0.3..3..4.", lead: "4.5.7...5.4.2...", wave: "triangle", low: "triangle", cut: 1100, scale: [0, 2, 3, 5, 7, 9, 10] },
];
const ROADS = [[0, 5, 3, 4], [0, 3, 4, 3], [5, 3, 0, 4], [0, 0, 3, 5], [0, 4, 5, 3]];

/** the name of a film's track, and how it is played: always the same for the same number @param {number} tune */
function trackOf(tune) {
  const n = Math.abs(Math.floor(tune || 0));
  const kind = KINDS[n % KINDS.length];
  const more = MORE[Math.floor(n / 977) % MORE.length];
  return { kind, name: NAMES[Math.floor(n / 7) % NAMES.length] + more, root: 41 + (Math.floor(n / 131) % 10), road: ROADS[Math.floor(n / 53) % ROADS.length], bpm: kind.bpm * (/sped/.test(more) ? 1.14 : /slowed/.test(more) ? 0.84 : 1) };
}

function activate(ctx) {
  /** @type {any} */
  let A = null;
  let out = /** @type {any} */ (null);
  let noise = /** @type {any} */ (null);
  let burn = /** @type {any} */ (null);
  let level = 0;
  /** the film that is heard: { film, track, step: the next sixteenth, next: when it comes, at: where the film was } */
  let on = /** @type {any} */ (null);
  const gain = (v) => Math.pow(Math.max(0, Math.min(100, v)) / 100, 1.6) * 0.55;

  function open() {
    if (A) return true;
    const Make = typeof window !== "undefined" && window.AudioContext;
    if (!Make) return false;
    try {
      A = new Make();
    } catch (e) {
      return false;
    }
    out = A.createGain();
    out.gain.value = 0;
    const soft = A.createDynamicsCompressor();
    out.connect(soft).connect(A.destination);
    noise = A.createBuffer(1, A.sampleRate, A.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return true;
  }
  function tone(at, from, to, v, len, wave, cut) {
    const o = A.createOscillator();
    o.type = wave || "sine";
    o.frequency.setValueAtTime(from, at);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, at + len * 0.8);
    const g = A.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(v, at + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0006, at + len);
    let end = o;
    if (cut) {
      end = A.createBiquadFilter();
      end.type = "lowpass";
      end.frequency.value = cut;
      o.connect(end);
    }
    end.connect(g).connect(out);
    o.start(at);
    o.stop(at + len + 0.02);
  }
  function hiss(at, type, freq, v, len, to) {
    const s = A.createBufferSource();
    s.buffer = noise;
    const f = A.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(freq, at);
    if (to) f.frequency.exponentialRampToValueAtTime(to, at + len);
    const g = A.createGain();
    g.gain.setValueAtTime(v, at);
    g.gain.exponentialRampToValueAtTime(0.0006, at + len);
    s.connect(f).connect(g).connect(out);
    s.start(at, Math.random() * 0.5);
    s.stop(at + len + 0.02);
  }
  const hz = (note) => 440 * Math.pow(2, (note - 69) / 12);
  /** one sixteenth of the track */
  function beat(t, n, at) {
    const { kind, root, road } = t;
    const i = n % 16;
    const bar = Math.floor(n / 16);
    const chord = road[bar % road.length];
    const note = (deg, up) => hz(root + up + kind.scale[(deg + chord) % 7] + 12 * Math.floor((deg + chord) / 7));
    const six = 60 / t.bpm / 4;
    if (kind.k[i] === "x") tone(at, 150, 42, 0.75, 0.2);
    if (kind.s[i] === "x") hiss(at, "highpass", 1400, 0.3, 0.13), tone(at, 220, 130, 0.16, 0.08, "triangle");
    if (kind.h[i] === "x") hiss(at, "highpass", 7500, i % 4 ? 0.06 : 0.1, 0.04);
    if (kind.bass[i] !== ".") tone(at, note(Number(kind.bass[i]), -12), note(Number(kind.bass[i]), -12), 0.3, six * 2.6, kind.low, kind.cut);
    // (the first two bars without it: it comes in)
    if (bar > 0 && kind.lead[i] !== ".") tone(at, note(Number(kind.lead[i]), 12), note(Number(kind.lead[i]), 12), 0.085, six * 2.2, kind.wave, 2600);
    if (i === 0) for (const d of [0, 2, 4]) tone(at, note(d, 0), note(d, 0), 0.05, six * 14, "triangle", 1400);
  }
  function heard(mark) {
    const t = A.currentTime;
    if (mark.k === "hit") tone(t, 190, 58, 0.7, 0.16), hiss(t, "lowpass", 2200, 0.35, 0.1, 300);
    else if (mark.k === "goal") tone(t, 120, 28, 0.95, 1.2), hiss(t, "lowpass", 5200, 0.55, 1.4, 120), hiss(t + 0.08, "bandpass", 900, 0.3, 1.8);
    else if (mark.k === "bang") tone(t, 95, 24, 1, 0.9), hiss(t, "lowpass", 3800, 0.8, 0.9, 90);
    else if (mark.k === "tick") tone(t, 1180, 1180, 0.13, 0.06, "square", 3000);
    else if (mark.k === "cut" && mark.t > 0) hiss(t, "bandpass", 1800, 0.12, 0.12, 5200);
    else if (mark.k === "boost") {
      if (burn) burn.stop();
      const s = A.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const f = A.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = 1300;
      const g = A.createGain();
      const len = Math.max(0.1, mark.to - mark.t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.1, t + 0.06);
      g.gain.setValueAtTime(0.1, t + len);
      g.gain.exponentialRampToValueAtTime(0.0004, t + len + 0.1);
      s.connect(f).connect(g).connect(out);
      s.start(t);
      s.stop(t + len + 0.12);
      burn = s;
    }
  }
  /** with every picture of the film: what comes in the next moment */
  function tick(time) {
    const x = on;
    if (!x || !A || level <= 0) return;
    if (A.state === "suspended") return void A.resume().catch(() => {});
    const now = A.currentTime;
    const six = 60 / x.track.bpm / 4;
    if (x.next < now) x.next = now + 0.03;
    while (x.next < now + 0.16) {
      beat(x.track, x.step, x.next + (x.track.kind.swing && x.step % 2 ? six * x.track.kind.swing : 0));
      x.step++;
      x.next += six;
    }
    const was = x.at;
    x.at = time;
    for (const m of x.film.marks) if (time < was ? m.t >= was || m.t < time : m.t >= was && m.t < time) heard(m);
  }
  const fade = (v, over) => {
    if (!A) return;
    out.gain.cancelScheduledValues(A.currentTime);
    out.gain.setTargetAtTime(v, A.currentTime, over);
  };
  const api = (ctx.boostSound = {
    nameOf: (tune) => trackOf(tune).name,
    /** this film is the one that is heard from now on; the same one again goes on with its track */
    follow(film) {
      if (!film || (on && on.film === film)) return void (on && fade(gain(level), 0.03));
      api.stop();
      on = { film, track: trackOf(film.tune), step: 0, next: 0, at: film.time || 0 };
      const mine = on;
      film.onSound = (time) => on === mine && tick(time);
      if (level > 0 && open()) fade(film.playing === false ? 0 : gain(level), 0.02);
    },
    /** the picture stands still, or runs again */
    hold(film, playing) {
      if (!on || on.film !== film) return;
      if (burn && !playing) burn.stop(), (burn = null);
      fade(playing ? gain(level) : 0, 0.03);
    },
    stop() {
      if (on) on.film.onSound = null;
      on = null;
      if (burn) burn.stop();
      burn = null;
      fade(0, 0.02);
    },
    volume(v) {
      level = Math.max(0, Number(v) || 0);
      if (level > 0 && on && open()) on.next = 0;
      fade(on && on.film.playing !== false ? gain(level) : 0, 0.03);
    },
  });
}
module.exports = activate;
module.exports.trackOf = trackOf;
module.exports.KINDS = KINDS;
