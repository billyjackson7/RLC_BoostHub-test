"use strict";

/**
 * The sound of a watched match (game window), made here from noise and tones, no files: the crowd, boost, a hit on the
 * ball, a goal. One small graph per stream; quiet by default, off with the volume at 0.
 *
 * ctx.streamSound = (volume 0..100) => { set, boost, hit, goal, whistle, crowd, hush, close }
 */
module.exports = function activate(ctx) {
  const silent = { set() {}, boost() {}, hit() {}, goal() {}, whistle() {}, crowd() {}, hush() {}, close() {} };
  ctx.streamSound = function (volume) {
    const A = window.AudioContext;
    if (!A) return silent;
    let a;
    try {
      a = new A();
    } catch (e) {
      return silent;
    }
    const out = a.createGain();
    out.connect(a.destination);
    const level = (v) => Math.max(0, Math.min(1, v / 100)) ** 1.6 * 0.5;
    out.gain.value = level(volume);
    const noise = a.createBuffer(1, a.sampleRate * 2, a.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    /** noise through a filter, for ever: { gain, filter } */
    const loop = (type, freq, q) => {
      const s = a.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      const f = a.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      const g = a.createGain();
      g.gain.value = 0;
      s.connect(f).connect(g).connect(out);
      s.start();
      return { g: g.gain, f: f.frequency };
    };
    const crowd = loop("bandpass", 620, 0.6);
    const burn = loop("bandpass", 1500, 0.8);
    let base = 0.10;
    crowd.g.value = base;
    let burning = false;
    let closed = false;
    const now = () => a.currentTime;
    const burst = (freq, q, v, len, to) => {
      const s = a.createBufferSource();
      s.buffer = noise;
      const f = a.createBiquadFilter();
      f.type = "lowpass";
      f.Q.value = q;
      f.frequency.setValueAtTime(freq, now());
      f.frequency.exponentialRampToValueAtTime(to, now() + len);
      const g = a.createGain();
      g.gain.setValueAtTime(v, now());
      g.gain.exponentialRampToValueAtTime(0.0008, now() + len);
      s.connect(f).connect(g).connect(out);
      s.start(0, Math.random());
      s.stop(now() + len + 0.05);
    };
    const tone = (from, to, v, len, type) => {
      const o = a.createOscillator();
      o.type = type || "sine";
      o.frequency.setValueAtTime(from, now());
      o.frequency.exponentialRampToValueAtTime(to, now() + len);
      const g = a.createGain();
      g.gain.setValueAtTime(v, now());
      g.gain.exponentialRampToValueAtTime(0.0008, now() + len);
      o.connect(g).connect(out);
      o.start();
      o.stop(now() + len + 0.05);
    };
    const run = (fn) => (...x) => {
      if (!closed && out.gain.value > 0.0005 && a.state !== "suspended") fn(...x);
    };
    return {
      set(v) {
        if (closed) return;
        out.gain.setTargetAtTime(level(v), now(), 0.05);
        if (v > 0 && a.state === "suspended") void a.resume();
      },
      boost: run((on) => {
        if (on === burning) return;
        burning = on;
        burn.g.setTargetAtTime(on ? 0.13 : 0, now(), 0.05);
      }),
      hit: run((power, near) => {
        const v = Math.min(1, power / 30) * near;
        tone(170, 55, 0.5 * v, 0.14);
        burst(1800, 0.5, 0.3 * v, 0.09, 300);
      }),
      goal: run(() => {
        tone(120, 28, 0.9, 1.3);
        burst(5200, 0.4, 0.8, 1.5, 90);
        crowd.g.cancelScheduledValues(now());
        crowd.g.setTargetAtTime(0.75, now(), 0.12);
        crowd.g.setTargetAtTime(base, now() + 3, 1.6);
      }),
      crowd: run((v) => {
        crowd.g.setTargetAtTime(base + v, now(), 0.15);
        crowd.g.setTargetAtTime(base, now() + 0.7, 0.9);
      }),
      whistle: run((last) => tone(last ? 1175 : 784, last ? 1170 : 780, 0.12, last ? 0.5 : 0.16, "triangle")),
      hush() {
        if (closed) return;
        burning = false;
        burn.g.setTargetAtTime(0, now(), 0.03);
        crowd.g.cancelScheduledValues(now());
        crowd.g.setTargetAtTime(0, now(), 0.1);
      },
      wake() {
        if (!closed) crowd.g.setTargetAtTime(base, now(), 0.3);
      },
      close() {
        if (closed) return;
        closed = true;
        void a.close().catch(() => {});
      },
    };
  };
};
