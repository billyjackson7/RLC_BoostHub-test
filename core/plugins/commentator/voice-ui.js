"use strict";

/**
 * The casters on air (window part): one after the other, a big goal cuts in on whatever is being said, the arena swells under
 * them at a LAN. Nothing is made here, only played: small files, decoded when they are needed, gone after the match.
 */
module.exports = function activate(ctx) {
  const me = Math.random().toString(36).slice(2);
  /** loud moments that cut in, and what the arena does with them */
  const CUT = new Set(["opener", "goal", "goAhead", "equalizer", "lateEqualizer", "comeback", "bigLead", "consolation", "lateWinner", "otWinner", "title", "fullTime", "comebackWin", "overtime"]);
  const ROAR = new Set(["opener", "goal", "goAhead", "equalizer", "lateEqualizer", "comeback", "bigLead", "lateWinner", "otWinner", "title", "comebackWin", "sample"]);
  const OOH = new Set(["save", "epicSave", "demo"]);
  const BIG = new Set(["lateEqualizer", "comeback", "lateWinner", "otWinner", "title", "comebackWin"]);
  const STALE_MS = 5000;
  /** @type {any} */ let air = null;
  let queue = [];
  let now = null;
  let off = null;
  const volume = () => ((v) => (Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 70) / 100)(Number(ctx.settings.get("voiceVolume")));

  /** the arena's echo: noise that dies away */
  function hall(a) {
    const n = Math.round(a.sampleRate * 1.5), b = a.createBuffer(2, n, a.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) (low += (Math.random() * 2 - 1 - low) * 0.35), (d[i] = low * Math.pow(1 - i / n, 3.2) * (i < 380 ? 0 : 1));
    }
    return b;
  }
  function open() {
    if (air) return air;
    const a = new AudioContext({ sampleRate: 24000 });
    const out = a.createGain();
    out.gain.value = volume();
    const press = a.createDynamicsCompressor();
    press.threshold.value = -16;
    press.ratio.value = 3;
    out.connect(press).connect(a.destination);
    const echo = a.createConvolver();
    echo.buffer = hall(a);
    const wet = a.createGain();
    wet.gain.value = 0.3;
    echo.connect(wet).connect(out);
    const crowd = a.createGain();
    crowd.gain.value = 0;
    crowd.connect(out);
    return (air = { a, out, echo, wet, crowd, bed: null, lan: false, bufs: new Map() });
  }
  function close() {
    clearTimeout(off);
    const x = air;
    air = null;
    queue = [];
    now = null;
    if (x) x.a.close().catch(() => {});
  }
  /** the sounds of these keys, decoded; null for one that is not there. Another window that has the word gets them, not we */
  async function get(keys) {
    const x = open();
    const miss = keys.filter((k) => !x.bufs.has(k));
    if (miss.length) {
      const got = await ctx.invoke("voiceSound", { window: me, keys: miss });
      if (!got) return null;
      await Promise.all(
        miss.map(async (k, i) => {
          const s = got[i];
          if (!s) return void x.bufs.set(k, null);
          const raw = atob(s.data), b = new Uint8Array(raw.length);
          for (let j = 0; j < raw.length; j++) b[j] = raw.charCodeAt(j);
          x.bufs.set(k, await x.a.decodeAudioData(b.buffer).catch(() => null));
        })
      );
    }
    return keys.map((k) => x.bufs.get(k) || null);
  }
  function play(buf, to, gain, loop) {
    const s = air.a.createBufferSource(), g = air.a.createGain();
    s.buffer = buf;
    s.loop = !!loop;
    g.gain.value = gain;
    s.connect(g);
    for (const t of to) g.connect(t);
    s.start();
    return { s, g };
  }
  const swell = (to, s) => air && air.crowd.gain.setTargetAtTime(to, air.a.currentTime, s);

  async function next() {
    if (now || !air) return;
    const l = queue.shift();
    if (!l) return void swell(0.5, 1.2);
    if (Date.now() - l.at > STALE_MS + (l.wait || 0)) return next();
    now = l;
    const got = await get([l.key]).catch(() => null);
    if (now !== l || !air) return;
    if (!got || !got[0]) return (now = null), next();
    // the arena steps back while somebody talks, and not at all when it is loud
    swell(l.heat >= 2 ? 0.55 : 0.32, 0.25);
    const x = play(got[0], air.lan ? [air.out, air.echo] : [air.out], [0.8, 0.88, 0.96, 1][l.heat] || 0.9, false);
    l.stop = () => (x.g.gain.setTargetAtTime(0, air.a.currentTime, 0.03), x.s.stop(air.a.currentTime + 0.15));
    x.s.onended = () => {
      if (now !== l) return;
      now = null;
      setTimeout(next, l.heat >= 2 ? 90 : 220);
    };
  }

  ctx.on("voice", async (m) => {
    if (!m || volume() <= 0) return;
    clearTimeout(off);
    try {
      open();
      air.lan = !!m.lan;
      const kind = m.kinds[0];
      if (m.lan) {
        const got = await get(["murmur", "roar", "ooh", "clap"]);
        if (!got) return close(); // another window has the word
        if (!air) return;
        if (got[0] && !air.bed) (air.bed = play(got[0], [air.crowd], 0.34, true)), swell(0.5, 1.5);
        const hit = m.kinds.find((k) => ROAR.has(k));
        if (hit && got[1]) play(got[1], [air.out], BIG.has(hit) ? 0.6 : 0.4, false);
        else if (m.kinds.some((k) => OOH.has(k)) && got[2]) play(got[2], [air.out], 0.32, false);
        if (m.over && !m.sample && got[3]) setTimeout(() => air && play(got[3], [air.out], 0.4, false), 2600);
      }
      if (m.say.length) {
        if (CUT.has(kind)) {
          queue = [];
          if (now && now.stop) now.stop();
          now = null;
        }
        // (a minor call does not wait behind a long one)
        else if ((now || queue.length) && !m.sample) queue = queue.slice(0, 1);
        const at = Date.now();
        m.say.forEach((l, i) => queue.push({ ...l, at, wait: (m.sample ? 60000 : 4000) * i }));
        if (!now) next();
      }
      // it is over: the arena goes home, the memory too
      off = setTimeout(() => (swell(0, 1.5), (off = setTimeout(close, 6000))), m.over ? 22000 : 8 * 60000);
    } catch (e) {
      ctx.log.warn("the casters are not heard:", e);
      close();
    }
  });
  ctx.events.on("settings:changed", (e) => {
    if (e && e.owner === ctx.id && e.key === "voiceVolume" && air) air.out.gain.setTargetAtTime(volume(), air.a.currentTime, 0.05);
  });
  return { close };
};
