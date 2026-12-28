// @ts-check
"use strict";

/** The colours of the menu's standard design (ingame-skin.js uses them): navy glass, one coral accent. */

/**
 * One colour in its new dress, or null when it stays.
 * @param {number[]} c red, green, blue (0-255) and opacity (0-1)
 * @param {string} prop the CSS property it is used in
 * @param {any} tools { toHsl, toRgb, clamp } of ingame-skin.js
 */
function shift(c, prop, { toHsl, toRgb, clamp }) {
  const [r, g, b, a] = c;
  const [h, s, l] = toHsl(r, g, b);
  const text = /(^|-)color$/.test(prop) && !/background|border|outline/.test(prop);
  // gold, and the dark ink that sits on it
  if (h >= 32 && h <= 52 && s >= 0.35) {
    if (l < 0.2) return text || prop.startsWith("--") ? [255, 255, 255, a] : [...toRgb(8, 0.45, clamp(l + 0.05, 0.08, 0.22)), a];
    return [...toRgb(9, clamp(s + 0.24, 0, 1), clamp(l + (l < 0.72 ? 0.03 : 0.04), 0, 0.93)), a];
  }
  if (s > 0.3) return null;
  // graphite: navy glass. An opaque surface lets a little of the arena through
  if (l > 0.02 && l < 0.26 && !text) {
    const glass = a === 1 && /background/.test(prop) ? 0.86 : a;
    return [...toRgb(222, 0.42, clamp(l * 0.95 + 0.035, 0, 0.3)), glass];
  }
  // grey text and lines
  if (l > 0.3 && l < 0.86) return [...toRgb(216, 0.26, clamp(l + 0.03, 0, 0.9)), a];
  return null;
}

/** the core's own frame and pages in this look (after the recoloured theme) */
const CSS = `
:host {
  --rlc-font: Bahnschrift, "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --rlc-font-num: Bahnschrift, "Segoe UI Variable Display", sans-serif;
  --rlc-bg: #0a1024; --rlc-bg-2: #0d1530;
  --rlc-surface: rgba(20, 31, 58, .74); --rlc-surface-solid: #14203c; --rlc-surface-2: rgba(38, 55, 92, .72); --rlc-surface-3: rgba(58, 80, 124, .78);
  --rlc-line: rgba(150, 182, 232, .16); --rlc-line-2: rgba(150, 182, 232, .3);
  --rlc-text: #f4f8ff; --rlc-text-dim: #b4c4dd; --rlc-text-faint: #8396b6;
  --rlc-gold: #ff7d64; --rlc-gold-2: #ffa895; --rlc-gold-ink: #fff; --rlc-gold-soft: rgba(255, 106, 82, .18);
  --rlc-light: #ff6a52; --rlc-light-ink: #fff;
  --rlc-ok: #4fe0a8; --rlc-warn: #ffc46b; --rlc-bad: #ff5a6e;
  --rlc-radius: 10px; --rlc-radius-sm: 7px; --rlc-gap: 16px;
  --rlc-focus: 0 0 0 2px #ff7d64, 0 0 26px rgba(255, 98, 76, .5);
  --rlc-shadow: 0 18px 50px rgba(3, 7, 20, .55);
  --rlc-speed: 170ms; --rlc-pad-x: 64px; --rlc-hints-h: 72px;
  font-stretch: 90%;
}
/* the frame of the normal window (header, sections, tabs, button bar) has no place here: the "ingame" plugin draws its own */
.rlc-chrome, .rlc-hints, .rlc-quick, .rlc-hold-float { display: none !important; }
.rlc-page-banner, .rlc-page-head-t { display: none !important; }
.rlc-page-head { display: flex; justify-content: flex-end; margin: 0 0 16px; }
.rlc-page-head:not(:has(.rlc-page-head-c > *, .rlc-page-head-r > *)) { display: none; }
.rlc-page-head-c { margin-right: auto; }
.rlc-host, .rlc-host.no-tabs { top: var(--rlc-ui-top, 140px); bottom: var(--rlc-ui-bottom, 72px); padding: 8px var(--rlc-pad-x) 24px;
  -webkit-mask-image: linear-gradient(180deg, transparent 0, #000 10px, #000 calc(100% - 26px), transparent 100%); }
.rlc-host.full { padding: 0; }
.rlc-host:not(.hidden) > * { animation: ig-page 360ms cubic-bezier(.16, .9, .24, 1) both; }
.rlc-host.still > * { animation: none; }
@keyframes ig-page { from { opacity: 0; transform: translateX(46px); } }
.rlc-card { background: linear-gradient(180deg, rgba(27, 41, 74, .8), rgba(15, 24, 47, .84)); border: 1px solid var(--rlc-line); border-radius: 10px;
  box-shadow: 0 10px 34px rgba(3, 7, 20, .34), inset 0 1px 0 rgba(255, 255, 255, .06); }
h1, h2, h3, .rlc-subhead-title { font-stretch: 84%; letter-spacing: 0; }
.rlc-btn { border-radius: 7px; text-transform: uppercase; font-weight: 650; letter-spacing: .02em; font-stretch: 86%; border: 1px solid var(--rlc-line-2); background: rgba(70, 100, 155, .28); color: var(--rlc-text); }
.rlc-btn:hover { background: rgba(96, 132, 196, .42); }
.rlc-btn.primary, .rlc-btn.gold, .rlc-btn.go { background: linear-gradient(180deg, #ff7a61, #d5443a); border-color: #ffab98; color: #fff; box-shadow: 0 6px 24px rgba(255, 90, 70, .34), inset 0 1px 0 rgba(255, 255, 255, .3); }
.rlc-pills { border-radius: 8px; background: rgba(12, 20, 42, .7); }
.rlc-pill { border-radius: 6px; font-stretch: 86%; text-transform: uppercase; letter-spacing: .02em; }
.rlc-pill.active { color: #fff; }
.rlc-key { font-stretch: 86%; }
/* Road to Pro's Discord: its own look, under the title and as big as the picture allows */
.rlc-page:has(.rtp-discord) { padding-top: 82px; } .rlc-page .rtp-discord { zoom: 1.2; height: 548px; max-height: none; min-height: 0; }
/* friends, messages and the rest: a glass panel that comes in from the right */
.rlc-side { background: linear-gradient(270deg, rgba(7, 11, 22, .72), rgba(7, 11, 22, .2) 48%, rgba(7, 11, 22, 0) 70%); }
.rlc-side-panel { top: 40px; right: 40px; bottom: 40px; width: 640px; height: auto; padding: 26px 0 10px; border: 1.5px solid rgba(146, 178, 208, .4); border-radius: 12px; overflow: hidden;
  background: linear-gradient(180deg, rgba(38, 52, 71, .93), rgba(20, 29, 43, .95)); box-shadow: 0 26px 80px rgba(0, 0, 0, .55), inset 0 1px 0 rgba(255, 255, 255, .09); }
.rlc-side-panel.in { animation: ig-side 380ms cubic-bezier(.16, .9, .24, 1); }
@keyframes ig-side { from { opacity: .4; transform: translateX(calc(100% + 40px)); } }
.rlc-side-head { padding: 0 26px; margin-bottom: 18px; }
.rlc-side-title b { font-size: 43px; line-height: 1.05; font-weight: 400; text-transform: uppercase; font-stretch: 88%; } .rlc-side-title span { margin-top: 5px; font-size: 19px; color: #b9c6d6; }
.rlc-side-tabrow { padding: 0 22px 16px; gap: 10px; border-color: rgba(146, 178, 208, .22); }
.rlc-side-tab { height: 56px; border: 1.5px solid rgba(146, 178, 208, .22); border-radius: 8px; background: rgba(16, 24, 37, .5); color: #c3cfdd; } .rlc-side-tab svg { width: 27px; height: 27px; } .rlc-side-tab:hover { background: rgba(70, 90, 116, .5); }
.rlc-side-tab.active { color: #fff; border-color: #ff7d64; background: linear-gradient(180deg, rgba(255, 125, 100, .3), rgba(255, 125, 100, .12)); box-shadow: 0 0 20px rgba(255, 112, 84, .32); } .rlc-side-tab.active::after { display: none; }
.rlc-side-tab .badge { top: -9px; right: -6px; min-width: 25px; height: 23px; padding: 0 6px; border: 0; border-radius: 6px; font-size: 14.5px; font-weight: 600; background: #f0634e; color: #fff; } .rlc-side-tab .badge.dot { top: -4px; right: -4px; min-width: 12px; width: 12px; height: 12px; }
.rlc-side-glyph { font-size: 27px; } .rlc-side-tab-tip { display: none; } .rlc-side-key { display: none; }
.rlc-side-out { height: 45px; gap: 11px; padding: 0 17px 0 14px; border: 1.5px solid rgba(146, 178, 208, .4); border-radius: 8px; background: rgba(16, 24, 37, .5); color: #fff; font-size: 18px; font-weight: 550; text-transform: uppercase; }
.rlc-side-out:hover { border-color: #ff7d64; background: rgba(70, 90, 116, .5); } .rlc-side-out svg { width: 18px; height: 18px; color: #b9c6d6; }
.rlc-side-tabs.few .rlc-side-tab { display: inline-flex; align-items: center; justify-content: center; gap: 10px; } .rlc-side-tabs.few .rlc-side-tab svg { width: 22px; height: 22px; }
.rlc-side-tabs.few .rlc-side-tab-tip { display: block; position: static; transform: none; opacity: 1; padding: 0; border: 0; background: none; box-shadow: none; color: inherit; font-size: 17px; font-weight: 600; } .rlc-side-tabs.few .rlc-side-tab:hover .rlc-side-tab-tip { transform: none; }
.rlc-side-body { padding: 20px 26px 22px; scrollbar-width: thin; scrollbar-color: rgba(146, 178, 208, .4) transparent; } .rlc-side-page { zoom: 1.32; min-height: calc(100% / 1.32); }
.rlc-side-page :is(.sx-row, .sx-btn, .sx-card, .sx-tip, input, textarea, select) { border-radius: 6px; } .rlc-side-page .sx-row { border: 1px solid rgba(146, 178, 208, .18); background: rgba(16, 24, 37, .42); margin-bottom: 5px; }
.rlc-side-page .sx-btn { text-transform: uppercase; font-weight: 600; background: rgba(62, 80, 104, .5); } .rlc-side-page .sx-btn.gold { border: 1px solid #ffc0a4; background: linear-gradient(180deg, #ff9468, #ff6a5e); color: #2b1210; }
.rlc-side-page :is(.sx-row, .sx-btn, .sx-say, input, textarea).gp-focus { border-color: #ff7d64 !important; background: linear-gradient(90deg, rgba(255, 125, 100, .26), rgba(255, 125, 100, .1)) !important; box-shadow: 0 0 0 1px #ff7d64, 0 0 18px rgba(255, 112, 84, .35) !important; } .rlc-side-page .sx-btn.gold.gp-focus { background: linear-gradient(180deg, #ffa57d, #ff786b) !important; box-shadow: 0 0 0 2px #ffe3d6, 0 0 24px rgba(255, 112, 84, .6) !important; }
.rlc-side-page .sx-tip { border-style: solid; border-color: rgba(146, 178, 208, .2); background: rgba(16, 24, 37, .4); }
.rlc-ov { background: radial-gradient(120% 90% at 50% 50%, rgba(6, 10, 26, .62), rgba(5, 8, 22, .9)); }
.rlc-ov-box { border-radius: 12px; background: linear-gradient(180deg, rgba(27, 42, 78, .97), rgba(13, 21, 43, .98)); border: 1px solid var(--rlc-line-2); }
.rlc-ov-title { font-size: 34px; text-transform: uppercase; font-stretch: 82%; font-weight: 700; }
.rlc-ov-opt { border-radius: 8px; }
.rlc-notes { top: 128px; right: 64px; }
.rlc-note { border-radius: 10px; }
.rlc-toasts { bottom: 96px; }
:host(.lite) .rlc-host > *, :host(.lite) .rlc-side-panel.in { animation: none !important; }
`;

module.exports = { shift, CSS };
