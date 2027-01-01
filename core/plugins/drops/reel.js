"use strict";

/**
 * Opening something (window): the reel of the old Rocket League crates. Items run down behind two arrows, slow down and
 * stop on what was drawn, then it comes out big, the rarer the bigger.
 *
 * What it is, is decided before the first item moves (main.js). The reel only shows it: the items that run past are drawn
 * with the drop's real chances (model.js strip), and how long it runs says nothing about what comes.
 *
 *   RLC.dropReel.play({ title, items, at, label, note, next, onShown, onClose })
 *     items   what runs past: [{ name, grade, gradeName, type, art() }], at: the place of the one that was drawn
 *     crate   () => the drop's own picture, in place of the box of its grade
 *     instant it was bought, not drawn: only the end
 *     next    { label, run } a second button at the end, all: the same for a third, note: { text, good }
 */

const RUN_MS = 6800;
const INTRO_MS = 950;
/** how far the reel is, 0 to 1: it is up to speed at once and slows down for a long time */
const ease = (x) => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3.1);
/** which place is behind the arrows, and how far past its middle. last: the drawn one's place, off: where it stops first (-.5 to .5) */
function place(x, first, last, off) {
  const p = first + (last + off - first) * ease(x);
  return { p, i: Math.max(0, Math.round(p)) };
}
const GRADES = ["uncommon", "rare", "very-rare", "import", "exotic", "black-market"];
/** our own two sound like the best there is */
const RANK = { static: 4, animated: 5 };
/** what a grade gets at the end: sparks, rays, a push of the picture, a dark moment before it */
const SHOW = {
  uncommon: { n: 50, rays: 0.35, push: 0, dark: 0 },
  rare: { n: 80, rays: 0.5, push: 0, dark: 0 },
  "very-rare": { n: 120, rays: 0.65, push: 3, dark: 0 },
  import: { n: 170, rays: 0.8, push: 6, dark: 0 },
  exotic: { n: 240, rays: 1, push: 9, dark: 350 },
  "black-market": { n: 340, rays: 1, push: 14, dark: 900 },
  static: { n: 240, rays: 1, push: 9, dark: 350 },
  animated: { n: 340, rays: 1, push: 14, dark: 900 },
};
const COLOR = { uncommon: "#7fc4e8", rare: "#5b8cff", "very-rare": "#a87bff", import: "#ff6464", exotic: "#f4d35e", "black-market": "#ff4fd8", animated: "#ff7a1f", static: "#28d3b4" };

module.exports = { RUN_MS, ease, place, SHOW, GRADES };

if (typeof ctx === "object" && ctx && ctx.ui && ctx.dom) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const CARD = 210; // a card and the gap under it, as in the styles

  ctx.ui.addStyle(`
.dr-reel.rlc-ov.full { overflow: hidden; color: #f4f8ff; background: radial-gradient(60% 90% at 50% 45%, #0b2747 0%, #061529 48%, #020812 100%); animation: dr-in .25s both; }
.dr-reel .rlc-ov-x, .dr-reel .rlc-ov-head { display: none; } .dr-reel.rlc-ov .rlc-ov-box, .dr-reel.rlc-ov .rlc-ov-body { position: static; width: auto; max-width: none; padding: 0; overflow: visible; animation: none; zoom: 1; }
.dr-reel .rlc-ov-foot { position: absolute; left: 0; right: 0; bottom: 44px; z-index: 6; display: flex; justify-content: center; gap: 14px; padding: 0; border: 0; background: none; } .dr-reel .rlc-ov-foot:has(.dr-skip) { justify-content: flex-end; right: 72px; bottom: 96px; opacity: .8; }
@keyframes dr-in { from { opacity: 0; } }
.dr-stage { position: absolute; inset: 0; --dr: #7fc4e8; } .dr-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 4; }
.dr-stage::before { content: ""; position: absolute; inset: 0; opacity: .5; background: repeating-linear-gradient(0deg, rgba(90, 170, 255, .06) 0 1px, transparent 1px 46px), repeating-linear-gradient(90deg, rgba(90, 170, 255, .05) 0 1px, transparent 1px 46px); -webkit-mask-image: radial-gradient(60% 70% at 50% 50%, #000, transparent); mask-image: radial-gradient(60% 70% at 50% 50%, #000, transparent); }

.dr-crate { position: absolute; left: 50%; top: 50%; width: 230px; height: 230px; margin: -115px; display: grid; place-items: center; color: var(--dr); filter: drop-shadow(0 0 40px var(--dr)); animation: dr-slam .95s cubic-bezier(.2, .9, .3, 1) both; }
.dr-crate svg { width: 100%; height: 100%; }
@keyframes dr-slam { 0% { transform: scale(3.4) rotate(-18deg); opacity: 0; } 34% { transform: scale(1); opacity: 1; } 42% { transform: scale(1.09); } 50%, 66% { transform: scale(1) rotate(-3deg); } 58%, 74% { transform: scale(1.04) rotate(3deg); } 84% { transform: scale(1.12); opacity: 1; } 100% { transform: scale(2.2, .02); opacity: 0; } }

.dr-col { position: absolute; left: 50%; top: 0; bottom: 0; width: 286px; margin-left: -143px; overflow: hidden; border: solid rgba(90, 180, 255, .3); border-width: 0 1.5px; background: linear-gradient(90deg, rgba(40, 120, 210, .16), rgba(3, 12, 26, .72) 14% 86%, rgba(40, 120, 210, .16)); animation: dr-col .4s .8s cubic-bezier(.2, .9, .3, 1) both; }
@keyframes dr-col { from { transform: scaleY(0); opacity: 0; } }
.dr-col::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, #030c1a, transparent 30% 70%, #030c1a); }
.dr-strip { position: absolute; left: 20px; top: 50%; width: 246px; will-change: transform; }
.dr-c { position: absolute; left: 0; width: 246px; height: 196px; margin-top: -98px; box-sizing: border-box; display: grid; grid-template-rows: 1fr 40px; place-items: center; border-radius: 10px; border: 1.5px solid rgba(120, 170, 220, .16); background: linear-gradient(180deg, rgba(6, 12, 22, .96) 35%, color-mix(in srgb, var(--dr) 46%, #050b16)); }
.dr-c.on { border-color: #ff9d3c; box-shadow: 0 0 22px rgba(255, 157, 60, .5); }
.dr-c small { max-width: 226px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 18px; font-weight: 600; color: var(--dr); }
.dr-c .dr-a { width: 150px; height: 132px; } .dr-a { position: relative; display: grid; place-items: center; color: var(--dr); } .dr-a > svg { width: 62%; height: 62%; opacity: .8; } .dr-a:has([style*="url"], [data-pic]) > svg { display: none; }
.dr-a > :not(svg) { position: absolute; inset: 0; width: 100% !important; height: 100% !important; background: center / contain no-repeat; } .dr-a > [style*="aspect-ratio"] { inset: 0 !important; width: auto !important; height: 100% !important; justify-self: center; background-size: cover; }
.dr-g-uncommon { --dr: #7fc4e8; } .dr-g-rare { --dr: #5b8cff; } .dr-g-very-rare { --dr: #a87bff; } .dr-g-import { --dr: #ff6464; } .dr-g-exotic { --dr: #f4d35e; } .dr-g-black-market { --dr: #ff4fd8; } .dr-g-animated { --dr: #ff7a1f; } .dr-g-static { --dr: #28d3b4; }

.dr-line { position: absolute; left: 50%; top: 50%; width: 356px; height: 2px; margin: -1px 0 0 -178px; background: linear-gradient(90deg, #8be9ff, rgba(200, 245, 255, .55) 20% 80%, #8be9ff); box-shadow: 0 0 14px #57d6ff; animation: dr-in .3s 1.1s both; z-index: 2; }
.dr-line::before, .dr-line::after { content: ""; position: absolute; top: -17px; border: solid transparent; border-width: 18px 0; filter: drop-shadow(0 0 10px #57d6ff); } .dr-line::before { left: 0; border-left: 24px solid #a9f0ff; } .dr-line::after { right: 0; border-right: 24px solid #a9f0ff; }
.dr-side { position: absolute; top: 50%; width: min(460px, calc(50vw - 244px)); transform: translateY(-50%); } .dr-side.l { right: calc(50% + 226px); text-align: right; animation: dr-from-l .5s .9s both; } .dr-side.r { left: calc(50% + 226px); animation: dr-from-r .5s .9s both; }
@keyframes dr-from-l { from { opacity: 0; translate: -60px 0; } } @keyframes dr-from-r { from { opacity: 0; translate: 60px 0; } }
.dr-side b { display: block; font-size: 54px; line-height: 1.08; font-weight: 300; letter-spacing: .02em; text-transform: uppercase; color: #6fb6ea; overflow-wrap: anywhere; } .dr-side.r b { color: var(--dr); font-size: 44px; font-weight: 400; }
.dr-side span { display: block; margin-top: 8px; font-size: 22px; text-transform: uppercase; } .dr-side.r span { color: var(--dr); }
.dr-side.r::before, .dr-side.r em::before { content: ""; display: block; height: 3px; margin: 0 0 22px; background: linear-gradient(90deg, #8be9ff, transparent); } .dr-side.r em { display: block; margin-top: 26px; font-style: normal; font-size: 17px; letter-spacing: .08em; text-transform: uppercase; color: #a9f0ff; } .dr-side.r em::before { margin-bottom: 14px; }
.dr-stage.slow .dr-side.r em { animation: dr-blink .5s steps(2) infinite; } @keyframes dr-blink { 50% { opacity: .35; } }

.dr-stage.out :is(.dr-col, .dr-line, .dr-side, .dr-crate) { opacity: 0 !important; transition: opacity .28s; animation: none !important; }
.dr-dark { position: absolute; inset: 0; background: #000; opacity: 0; transition: opacity .25s; z-index: 3; } .dr-dark.on { opacity: 1; }
.dr-flash { position: absolute; inset: 0; z-index: 5; pointer-events: none; background: radial-gradient(circle, #fff, var(--dr)); animation: dr-flash .7s ease-out both; } @keyframes dr-flash { 0% { opacity: .95; } 100% { opacity: 0; } }
.dr-win { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 6px; padding-bottom: 70px; text-align: center; z-index: 3; background: radial-gradient(46% 60% at 50% 42%, color-mix(in srgb, var(--dr) 42%, transparent), transparent); }
.dr-rays { position: absolute; left: 50%; top: 42%; width: 1900px; height: 1900px; margin: -950px; border-radius: 50%; opacity: var(--rays); background: repeating-conic-gradient(color-mix(in srgb, var(--dr) 55%, transparent) 0 6deg, transparent 6deg 20deg); -webkit-mask-image: radial-gradient(circle, #000 6%, transparent 58%); mask-image: radial-gradient(circle, #000 6%, transparent 58%); animation: dr-turn 46s linear infinite; } @keyframes dr-turn { to { transform: rotate(1turn); } }
.dr-ring { position: absolute; left: 50%; top: 42%; width: 300px; height: 300px; margin: -150px; border-radius: 50%; border: 6px solid var(--dr); animation: dr-ring .9s ease-out both; } .dr-ring.slam { top: 50%; animation-delay: .3s; } .dr-ring.two { animation-delay: .14s; border-width: 2px; } @keyframes dr-ring { from { transform: scale(.3); opacity: 1; } to { transform: scale(5.4); opacity: 0; } }
.dr-win .dr-a { width: 380px; height: 330px; filter: drop-shadow(0 0 44px var(--dr)); animation: dr-pop .75s cubic-bezier(.16, 1.5, .4, 1) both, dr-float 4.5s .75s ease-in-out infinite; } @keyframes dr-pop { from { transform: scale(.2) rotate(-14deg); opacity: 0; } } @keyframes dr-float { 50% { transform: translateY(-14px); } }
.dr-win > :is(b, strong, .dr-gr, .dr-a, p) { position: relative; } .dr-win > .dr-gr { padding: 7px 24px; border-radius: 9px; font-size: 24px; font-weight: 800; letter-spacing: .2em; text-indent: .2em; text-transform: uppercase; color: #06101e; background: var(--dr); box-shadow: 0 0 34px var(--dr); animation: dr-stamp .4s .3s cubic-bezier(.2, 1.4, .4, 1) both; } @keyframes dr-stamp { from { transform: scale(2.6); opacity: 0; } }
.dr-win > b { margin-top: 12px; max-width: 1200px; font-size: 68px; line-height: 1.05; font-weight: 700; text-transform: uppercase; text-shadow: 0 4px 30px rgba(0, 0, 0, .6); animation: dr-up .45s .45s both; } .dr-win > strong { font-size: 24px; font-weight: 500; opacity: .85; animation: dr-up .45s .55s both; } .dr-win > p { margin: 14px 0 0; font-size: 21px; animation: dr-up .45s .7s both; } .dr-win > p.good { color: #8df0a6; }
@keyframes dr-up { from { transform: translateY(26px); opacity: 0; } }
.dr-many { display: grid; gap: 14px; padding: 0 2px 8px; } .dr-many .rlc-ov-text { margin: 0; } .dr-many .rlc-field-control { width: 100%; gap: 18px; } .dr-many .rlc-range { flex: 1; width: auto; } .dr-many .rlc-value { min-width: 58px; text-align: right; font-size: 22px; font-weight: 700; }
.dr-look.rlc-ov.full { overflow: hidden; background: #05101f; } .dr-look.rlc-ov .rlc-ov-box { height: 100%; min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; } .dr-look .rlc-ov-head { padding: 34px 90px 10px 60px; } .dr-look .rlc-ov-title { font-size: 40px; font-weight: 800; text-transform: uppercase; } .dr-look.rlc-ov .rlc-ov-body { overflow: auto; padding: 10px 60px 70px; }
.dr-look-g { position: sticky; top: -10px; z-index: 5; display: flex; gap: 10px; padding: 12px 0 16px; background: #0a0c10; } .dr-look-g button { flex: 1; display: grid; grid-template-columns: 1fr auto; gap: 0 10px; padding: 12px 16px; text-align: left; color: #fff; background: #14181f; border: 1.5px solid rgba(255, 255, 255, .14); box-shadow: inset 0 -4px 0 var(--dr); border-radius: 12px; font: inherit; cursor: pointer; opacity: .7; } .dr-look-g button.on { opacity: 1; background: color-mix(in srgb, var(--dr) 34%, #14181f); } .dr-look-g button:is(:hover, .rlc-gp-focus, .gp-focus, :focus-visible) { opacity: 1; outline: 3px solid #fff; } .dr-look-g b { font-size: 18px; text-transform: uppercase; } .dr-look-g em { font-style: normal; font-size: 18px; font-weight: 800; } .dr-look-g small { grid-column: 1 / -1; opacity: .7; } .dr-look .rlc-btn { margin: 20px auto 0; display: block; }
.dr-tier-uncommon { --dr: #7fc4e8; } .dr-tier-rare { --dr: #5b8cff; } .dr-tier-very-rare { --dr: #a87bff; } .dr-tier-import { --dr: #ff6464; } .dr-tier-exotic { --dr: #f4d35e; } .dr-tier-black-market { --dr: #ff4fd8; }
.dr-push { animation: dr-push .5s linear both; } @keyframes dr-push { 10%, 50% { transform: translate(var(--by), calc(var(--by) * -.7)); } 30%, 70% { transform: translate(calc(var(--by) * -1), calc(var(--by) * .6)); } 90% { transform: translate(calc(var(--by) * .3), 0); } }
@media (max-width: 1250px) { .dr-side { width: 270px; } .dr-side b { font-size: 34px; } .dr-side.r b { font-size: 28px; } .dr-win > b { font-size: 44px; } }
@media (max-height: 800px) { .dr-win .dr-a { width: 270px; height: 230px; } .dr-win > b { font-size: 46px; } .dr-reel .rlc-ov-foot { bottom: 24px; } }
:host-context(html.rlc-lite) .dr-reel :is(.dr-rays, .dr-a) { animation: none !important; }
`);

  // ------------------------------------------------------------------ the sounds: made here, no files

  /** loud as the menu's own sounds (0: they are off) */
  const volume = () => {
    if (ctx.settings.get("sound") === false) return 0;
    const f = typeof RLC !== "undefined" && RLC.menuSound;
    return typeof f === "function" ? f() : 1;
  };
  function ears() {
    const v = volume();
    if (!v || typeof AudioContext === "undefined") return null;
    let au;
    try {
      au = new AudioContext({ latencyHint: "interactive" });
    } catch (e) {
      return null; // no sound card
    }
    const out = au.createGain();
    const top = au.createDynamicsCompressor();
    top.threshold.value = -12;
    top.ratio.value = 10;
    out.gain.value = 0.5 * v;
    out.connect(top).connect(au.destination);
    const hiss = au.createBuffer(1, au.sampleRate, au.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const env = (at, peak, ms, rise = 0.003) => {
      const g = au.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + rise);
      g.gain.exponentialRampToValueAtTime(0.0001, at + rise + ms / 1000);
      g.connect(out);
      return g;
    };
    const tone = (f, to, ms, peak, at = 0, wave = "sine", rise) => {
      const t0 = au.currentTime + at, o = au.createOscillator();
      o.type = /** @type {any} */ (wave);
      o.frequency.setValueAtTime(f, t0);
      if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t0 + ms / 1000);
      o.connect(env(t0, peak, ms, rise));
      o.start(t0);
      o.stop(t0 + ms / 1000 + (rise || 0) + 0.05);
    };
    const noise = (f, to, ms, peak, at = 0, q = 1, rise) => {
      const t0 = au.currentTime + at, s = au.createBufferSource(), b = au.createBiquadFilter();
      s.buffer = hiss;
      s.loop = true;
      b.type = "bandpass";
      b.Q.value = q;
      b.frequency.setValueAtTime(f, t0);
      b.frequency.exponentialRampToValueAtTime(to, t0 + ms / 1000);
      s.connect(b).connect(env(t0, peak, ms, rise));
      s.start(t0, Math.random() * 0.5);
      s.stop(t0 + ms / 1000 + (rise || 0) + 0.05);
    };
    let last = 0;
    return {
      slam: () => (tone(120, 38, 420, 0.8, 0.28), noise(1800, 160, 260, 0.35, 0.28), noise(300, 4200, 520, 0.16, 0.45, 0.8, 0.3)),
      /** slow: 0 at full speed, 1 at the end */
      tick(slow) {
        if (au.currentTime - last < 0.03) return;
        last = au.currentTime;
        noise(2600 + slow * 900, 1500, 26, 0.16 + slow * 0.2, 0, 2);
        tone(620 + slow * 420, 380, 46, 0.05 + slow * 0.12, 0, "triangle");
      },
      stop: () => (tone(190, 60, 300, 0.7), noise(1200, 300, 120, 0.3)),
      dark: () => [0, 0.36].forEach((at) => (tone(62, 40, 200, 0.9, at), tone(55, 38, 200, 0.5, at + 0.14))),
      win(/** @type {number} */ n) {
        tone(130, 34, 500 + n * 160, 0.6 + n * 0.08);
        noise(500, 6000, 500 + n * 120, 0.12 + n * 0.03, 0, 0.7);
        const notes = [523, 659, 784, 988, 1175, 1568].slice(0, 3 + Math.min(3, Math.floor(n / 1.6)));
        notes.forEach((f, i) => (tone(f, f, 620 + n * 190, 0.15, i * 0.075, "triangle"), tone(f * 2, f * 2, 420 + n * 120, 0.04, i * 0.075 + 0.02)));
        if (n >= 3) [131, 196, 262].forEach((f) => tone(f, f, 1300 + n * 250, 0.09, 0.05, "sawtooth", 0.08));
        if (n >= 5) [2093, 2637, 3136, 2637, 3136, 3951].forEach((f, i) => tone(f, f, 520, 0.045, 0.6 + i * 0.12));
      },
      end: () => setTimeout(() => au.close().catch(() => {}), 2600),
    };
  }

  // ------------------------------------------------------------------ the sparks

  function sparks(canvas, color, many, still) {
    const g = canvas.getContext("2d");
    if (!g || still) return () => {};
    const W = (canvas.width = Math.min(1920, canvas.clientWidth || 1280)), H = (canvas.height = Math.round((W * (canvas.clientHeight || 720)) / (canvas.clientWidth || 1280)));
    const cx = W / 2, cy = H * 0.42;
    const list = Array.from({ length: many }, (_, i) => {
      const a = Math.random() * Math.PI * 2, v = (0.25 + Math.random() ** 2) * W * 0.62;
      return { x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - H * 0.14, r: 1.5 + Math.random() * 4, life: 0.9 + Math.random() * 1.9, c: i % 4 ? color : "#ffffff" };
    });
    let was = performance.now(), age = 0, id = 0;
    const draw = (now) => {
      const dt = Math.min(0.05, (now - was) / 1000);
      was = now;
      age += dt;
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      let alive = 0;
      for (const p of list) {
        const left = 1 - age / p.life;
        if (left <= 0) continue;
        alive++;
        p.vx *= 1 - 1.5 * dt;
        p.vy = p.vy * (1 - 1.5 * dt) + H * 0.42 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        g.globalAlpha = Math.min(1, left * 1.6);
        g.strokeStyle = p.c;
        g.lineWidth = p.r;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(p.x, p.y);
        g.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022);
        g.stroke();
      }
      if (alive) id = requestAnimationFrame(draw);
      else g.clearRect(0, 0, W, H);
    };
    id = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(id);
  }

  // ------------------------------------------------------------------ the show

  /** without the show: BoostHub's own performance mode says so (its setting stands for the whole menu) */
  const still = () => document.documentElement.classList.contains("rlc-lite");
  /** the drop's box (car-presets/cards.js) */
  const box = (grade) => (typeof RLC !== "undefined" && RLC.itemCards ? RLC.itemCards.crate(grade) : ctx.icon("star", 200));
  const art = (x) => h("span", { class: "dr-a" }, ctx.icon("star", 60), x.art());
  let running = null;

  function play(def) {
    if (running) running.close();
    const items = def.items, last = def.at, won = items[last];
    const quiet = still();
    const show = SHOW[won.grade] || SHOW.uncommon;
    const sound = ears();
    const hold = typeof RLC !== "undefined" && RLC.menuMusic;
    if (hold) hold.hold("drops");
    const timers = new Set();
    const later = (fn, ms) => timers.add(setTimeout(fn, ms));
    let frame = 0, shown = false, closed = false, stopSparks = () => {};

    const strip = h("div", { class: "dr-strip" });
    const cards = items.map((x, i) => h("div", { class: `dr-c dr-g-${x.grade}`, style: { top: `${-i * CARD}px` } }, art(x), h("small", null, x.name)));
    strip.append(...cards);
    const name = h("b"), type = h("span"), side = h("div", { class: "dr-side r" }, name, type, h("em", null, t(L("Item wird ermittelt", "Finalising item"))));
    const dark = h("div", { class: "dr-dark" }), canvas = h("canvas");
    const stage = h(
      "div",
      { class: `dr-stage dr-g-${def.grade || "uncommon"}` },
      quiet || def.instant ? null : [h("i", { class: "dr-ring slam" }), h("div", { class: "dr-crate" }, def.crate ? def.crate() : box(def.grade))],
      h("div", { class: "dr-col" }, strip),
      h("div", { class: "dr-line" }),
      h("div", { class: "dr-side l" }, h("b", null, t(def.label || L("Wird geöffnet", "Opening"))), h("span", null, t(def.title))),
      side,
      dark,
      canvas
    );
    const button = (key, label, kind, run) => h("button", { class: `rlc-btn ${kind}`, "data-focus-key": key, onclick: run }, t(label));
    const o = ctx.ui.overlay({
      kind: "full",
      className: "dr-reel",
      render: (el) => el.append(stage),
      onClose: () => {
        closed = true;
        running = null;
        cancelAnimationFrame(frame);
        for (const x of timers) clearTimeout(x);
        stopSparks();
        if (sound) sound.end();
        if (hold) hold.free("drops");
        tell();
        if (def.onClose) def.onClose();
      },
    });
    running = o;
    o.foot.append(button("reel/skip", L("Überspringen", "Skip"), "dr-skip", () => reveal(true)));

    let told = false;
    const tell = () => !told && ((told = true), def.onShown && def.onShown());
    let on = -1;
    function stand(p, slow) {
      strip.style.transform = `translate3d(0, ${p * CARD}px, 0)`;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(p)));
      if (i === on) return;
      if (cards[on]) cards[on].classList.remove("on");
      cards[(on = i)].classList.add("on");
      const x = items[i];
      side.className = `dr-side r dr-g-${x.grade}`;
      name.textContent = x.name;
      type.textContent = [x.gradeName, x.type].filter(Boolean).join(" ");
      if (sound && slow != null) sound.tick(slow);
    }
    function reveal(fast) {
      if (shown || closed) return;
      shown = true;
      cancelAnimationFrame(frame);
      for (const x of timers) clearTimeout(x);
      timers.clear();
      stand(last);
      o.foot.replaceChildren();
      stage.classList.add("out");
      const wait = quiet ? 0 : fast ? Math.min(250, show.dark) : show.dark;
      if (wait) {
        dark.classList.add("on");
        if (sound && !fast) sound.dark();
      }
      later(() => {
        dark.classList.remove("on");
        stage.className = `dr-stage out dr-g-${won.grade}`;
        const note = def.note;
        const win = h(
          "div",
          { class: "dr-win", style: { "--rays": show.rays } },
          h("i", { class: "dr-rays" }),
          quiet ? null : [h("i", { class: "dr-ring" }), h("i", { class: "dr-ring two" })],
          art(won),
          h("span", { class: "dr-gr" }, won.gradeName),
          h("b", null, won.name),
          won.type ? h("strong", null, won.type) : null,
          note ? h("p", { class: note.good ? "good" : null }, t(note.text)) : null
        );
        stage.append(win);
        if (!quiet) {
          const flash = h("i", { class: "dr-flash" });
          stage.append(flash);
          later(() => flash.remove(), 750);
          if (show.push) (stage.style.setProperty("--by", show.push + "px"), stage.classList.add("dr-push"));
          stopSparks = sparks(canvas, COLOR[won.grade], show.n, false);
        }
        if (sound) sound.win(RANK[/** @type {keyof typeof RANK} */ (won.grade)] ?? Math.max(0, GRADES.indexOf(won.grade)));
        tell();
        // the buttons come a moment later: a press that was meant for "skip" does not close it
        later(() => {
          o.foot.append(...[def.next ? button("reel/next", def.next.label, "primary", () => (o.close(), def.next.run())) : null, def.all ? button("reel/all", def.all.label, "", () => (o.close(), def.all.run())) : null, button("reel/ok", L("Fertig", "Done"), def.next ? "" : "primary", () => o.close())].filter(Boolean));
          ctx.focus && ctx.focus.ensure && ctx.focus.ensure();
        }, quiet ? 0 : 650);
      }, wait);
    }

    if (quiet) return reveal(true), o;
    // something that was bought for itself: only its moment, nothing runs
    if (def.instant) {
      stage.classList.add("out");
      later(() => reveal(false), 60);
      return o;
    }
    // it stops a little before or behind the middle, then falls into place
    const off = (Math.random() - 0.5) * 0.7;
    stand(0);
    if (sound) sound.slam();
    let began = 0, thud = false;
    const run = (now) => {
      if (closed || shown) return;
      began = began || now + INTRO_MS;
      const x = (now - began) / RUN_MS;
      if (x > 0 && x <= 1) stand(place(x, 0, last, off).p, Math.min(1, x * x));
      stage.classList.toggle("slow", x > 0.45);
      if (x > 1) {
        if (!thud) (thud = true), sound && sound.stop();
        const y = Math.min(1, (x - 1) / 0.06);
        stand(last + off * (1 - y) ** 2);
        if (y >= 1) return void later(() => reveal(false), 420);
      }
      frame = requestAnimationFrame(run);
    };
    frame = requestAnimationFrame(run);
    return o;
  }
  if (typeof RLC !== "undefined") RLC.dropReel = { play };
}
