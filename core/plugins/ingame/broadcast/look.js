// @ts-check
"use strict";

/** The colours of the Broadcast design, made by slipz (core/renderer/ingame-skin.js uses them): obsidian glass and brushed gold. */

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
  // gold stays authentic BoostHub brushed gold (Championship Paddock Atelier)
  if (h >= 32 && h <= 52 && s >= 0.35) {
    return null;
  }
  if (s > 0.3) return null;
  // graphite: obsidian glass. An opaque surface lets a little of the arena through
  if (l > 0.02 && l < 0.26 && !text) {
    const glass = a === 1 && /background/.test(prop) ? 0.9 : a;
    return [...toRgb(220, 0.2, clamp(l * 0.82 + 0.015, 0.04, 0.16)), glass];
  }
  // grey text and lines: neutral cool obsidian silver
  if (l > 0.3 && l < 0.86) return [...toRgb(220, 0.08, clamp(l + 0.02, 0, 0.9)), a];
  return null;
}

/**
 * The menu's own style sheets, written in the standard's coral on navy: coral becomes gold, navy glass becomes obsidian.
 * Red (bad), orange (the opponent), green and blue say something and stay.
 * @param {number[]} c @param {string} prop @param {any} tools
 */
function own(c, prop, { toHsl, toRgb, clamp }) {
  const [r, g, b, a] = c;
  const [h, s, l] = toHsl(r, g, b);
  if (h >= 1.5 && h <= 21 && s > 0.5) {
    // a filled one has light writing on it: dark enough for that. Dark writing on coral stays dark
    if (l < 0.2) return [...toRgb(41, 0.6, l), a];
    if (/background/.test(prop) && a > 0.55) return [...toRgb(40, 0.58, clamp(l * 0.55, 0.22, 0.36)), a];
    return [...toRgb(41, clamp(s, 0, 0.78), clamp(l, 0.55, 0.88)), a];
  }
  if (h >= 200 && h <= 235 && s >= 0.14 && s <= 0.6 && l < 0.3) return [...toRgb(220, 0.24, clamp(l * 0.62, 0.02, 0.15)), a];
  // the thin lines and soft fills between them
  if (h >= 200 && h <= 220 && s >= 0.2 && s <= 0.45 && l >= 0.4 && l < 0.75 && a < 0.5) return [255, 255, 255, Math.round(a * 45) / 100];
  return null;
}

/** the core's own frame and pages in this look (after the recoloured theme) */
const CSS = `
:host {
  --rlc-font: "BH-Manrope", "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  --rlc-font-num: "BH-Grotesk", "BH-Unbounded", Bahnschrift, sans-serif;
  --rlc-bg: #0b0d11; --rlc-bg-2: #101318;
  --rlc-surface: rgba(16, 19, 24, .88); --rlc-surface-solid: #12161d; --rlc-surface-2: rgba(24, 28, 36, .88); --rlc-surface-3: rgba(34, 40, 52, .9);
  --rlc-line: rgba(255, 255, 255, .10); --rlc-line-2: rgba(255, 255, 255, .18);
  --rlc-text: #f3f3f5; --rlc-text-dim: #a3a6ad; --rlc-text-faint: #6d7179;
  --rlc-gold: #e5b453; --rlc-gold-2: #f2cf83; --rlc-gold-ink: #1c1406; --rlc-gold-soft: rgba(229, 180, 83, .14);
  --rlc-light: #e5b453; --rlc-light-ink: #1c1406;
  --rlc-ok: #4fc883; --rlc-warn: #f2cf83; --rlc-bad: #e8665f;
  --rlc-radius: 12px; --rlc-radius-sm: 8px; --rlc-gap: 16px;
  --rlc-focus: 0 0 0 2px #e5b453, 0 0 24px rgba(229, 180, 83, .38);
  --rlc-shadow: 0 20px 54px rgba(0, 0, 0, .58);
  --rlc-speed: 170ms; --rlc-pad-x: 64px; --rlc-hints-h: 72px;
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
.rlc-card { background: linear-gradient(180deg, rgba(20, 23, 30, .9), rgba(11, 13, 17, .94)); border: 1px solid var(--rlc-line); border-radius: 12px;
  box-shadow: 0 12px 38px rgba(0, 0, 0, .44), inset 0 1px 0 rgba(255, 255, 255, .05); }
h1, h2, h3, .rlc-subhead-title { font-family: "BH-Grotesk", "BH-Unbounded", var(--rlc-font); letter-spacing: -.01em; }
.rlc-btn { border-radius: 8px; text-transform: uppercase; font-weight: 650; letter-spacing: .04em; border: 1px solid var(--rlc-line-2); background: rgba(255, 255, 255, .055); color: var(--rlc-text); }
.rlc-btn:hover { background: var(--rlc-gold-soft); border-color: rgba(229, 180, 83, .45); color: var(--rlc-gold-2); }
.rlc-btn.primary, .rlc-btn.gold, .rlc-btn.go { background: linear-gradient(135deg, #f2cf83, #e5b453 68%, #cfa03e); border-color: #fff2cc; color: #1c1406; box-shadow: 0 8px 26px rgba(229, 180, 83, .32), inset 0 1px 0 rgba(255, 255, 255, .45); }
.rlc-pills { border-radius: 10px; background: rgba(11, 13, 17, .82); border: 1px solid var(--rlc-line); }
.rlc-pill { border-radius: 7px; text-transform: uppercase; letter-spacing: .03em; }
.rlc-pill.active { color: #1c1406; background: #e5b453; }
.rlc-key { font-stretch: 86%; }
/* Road to Pro's Discord: its own look, under the title and as big as the picture allows */
.rlc-page:has(.rtp-discord) { padding-top: 82px; } .rlc-page .rtp-discord { zoom: 1.2; height: 548px; max-height: none; min-height: 0; }
/* friends, messages and the rest: a matte obsidian-gold atelier panel from the right */
.rlc-side { background: linear-gradient(270deg, rgba(8, 10, 14, .78), rgba(8, 10, 14, .22) 48%, rgba(8, 10, 14, 0) 70%); }
.rlc-side-panel { top: 72px; right: 32px; bottom: 36px; width: 640px; height: auto; padding: 26px 0 10px; border: 1px solid rgba(229, 180, 83, .34); border-radius: 16px; overflow: hidden;
  background: linear-gradient(180deg, rgba(20, 23, 30, .96), rgba(11, 13, 17, .98)); box-shadow: 0 26px 80px rgba(0, 0, 0, .65), inset 0 1px 0 rgba(255, 255, 255, .07); }
.rlc-side-panel.in { animation: ig-side 380ms cubic-bezier(.16, .9, .24, 1); }
@keyframes ig-side { from { opacity: .4; transform: translateX(calc(100% + 40px)); } }
.rlc-side-head { padding: 0 26px; margin-bottom: 18px; }
.rlc-side-title b { font-size: 36px; line-height: 1.05; font-weight: 700; text-transform: uppercase; font-family: "BH-Unbounded", var(--rlc-font); } .rlc-side-title span { margin-top: 5px; font-size: 17px; color: #a3a6ad; }
.rlc-side-tabrow { padding: 0 22px 16px; gap: 10px; border-color: rgba(255, 255, 255, .1); }
.rlc-side-tab { height: 54px; border: 1px solid rgba(255, 255, 255, .12); border-radius: 10px; background: rgba(255, 255, 255, .04); color: #a3a6ad; } .rlc-side-tab svg { width: 25px; height: 25px; } .rlc-side-tab:hover { background: rgba(229, 180, 83, .1); border-color: rgba(229, 180, 83, .38); color: #f2cf83; }
.rlc-side-tab.active { color: #f2cf83; border-color: #e5b453; background: linear-gradient(180deg, rgba(229, 180, 83, .22), rgba(229, 180, 83, .08)); box-shadow: 0 0 20px rgba(229, 180, 83, .22); } .rlc-side-tab.active::after { display: none; }
.rlc-side-tab .badge { top: -8px; right: -6px; min-width: 24px; height: 22px; padding: 0 6px; border: 0; border-radius: 6px; font-size: 13.5px; font-weight: 700; background: #e5b453; color: #1c1406; } .rlc-side-tab .badge.dot { top: -4px; right: -4px; min-width: 11px; width: 11px; height: 11px; }
.rlc-side-glyph { font-size: 25px; } .rlc-side-tab-tip { display: none; } .rlc-side-key { display: none; }
.rlc-side-out { height: 44px; gap: 11px; padding: 0 16px 0 14px; border: 1px solid rgba(255, 255, 255, .18); border-radius: 9px; background: rgba(255, 255, 255, .05); color: #f3f3f5; font-size: 16.5px; font-weight: 600; text-transform: uppercase; }
.rlc-side-out:hover { border-color: #e5b453; background: rgba(229, 180, 83, .12); color: #f2cf83; } .rlc-side-out svg { width: 18px; height: 18px; color: #a3a6ad; }
.rlc-side-tabs.few .rlc-side-tab { display: inline-flex; align-items: center; justify-content: center; gap: 10px; } .rlc-side-tabs.few .rlc-side-tab svg { width: 22px; height: 22px; }
.rlc-side-tabs.few .rlc-side-tab-tip { display: block; position: static; transform: none; opacity: 1; padding: 0; border: 0; background: none; box-shadow: none; color: inherit; font-size: 16.5px; font-weight: 600; } .rlc-side-tabs.few .rlc-side-tab:hover .rlc-side-tab-tip { transform: none; }
.rlc-side-body { padding: 20px 26px 22px; scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .24) transparent; } .rlc-side-page { zoom: 1.32; min-height: calc(100% / 1.32); }
.rlc-side-page :is(.sx-row, .sx-btn, .sx-card, .sx-tip, input, textarea, select) { border-radius: 8px; } .rlc-side-page .sx-row { border: 1px solid rgba(255, 255, 255, .1); background: rgba(255, 255, 255, .04); margin-bottom: 5px; }
.rlc-side-page .sx-btn { text-transform: uppercase; font-weight: 600; background: rgba(255, 255, 255, .08); } .rlc-side-page .sx-btn.gold { border: 1px solid #fff2cc; background: linear-gradient(135deg, #f2cf83, #e5b453); color: #1c1406; }
.rlc-side-page :is(.sx-row, .sx-btn, .sx-say, input, textarea).gp-focus { border-color: #e5b453 !important; background: linear-gradient(90deg, rgba(229, 180, 83, .22), rgba(229, 180, 83, .08)) !important; box-shadow: 0 0 0 1px #e5b453, 0 0 18px rgba(229, 180, 83, .3) !important; } .rlc-side-page .sx-btn.gold.gp-focus { background: linear-gradient(135deg, #f7dca0, #e5b453) !important; box-shadow: 0 0 0 2px #fff2cc, 0 0 24px rgba(229, 180, 83, .55) !important; }
.rlc-side-page .sx-tip { border-style: solid; border-color: rgba(255, 255, 255, .12); background: rgba(255, 255, 255, .04); }
.rlc-ov { background: radial-gradient(120% 90% at 50% 50%, rgba(8, 10, 14, .68), rgba(5, 7, 10, .92)); }
.rlc-ov-box { border-radius: 16px; background: linear-gradient(180deg, rgba(20, 23, 30, .98), rgba(11, 13, 17, .99)); border: 1px solid rgba(229, 180, 83, .34); }
.rlc-ov-title { font-size: 30px; text-transform: uppercase; font-weight: 700; font-family: "BH-Unbounded", var(--rlc-font); }
.rlc-ov-opt { border-radius: 10px; }
.rlc-notes { top: 82px; right: 36px; }
.rlc-note { border-radius: 10px; }
.rlc-toasts { bottom: 96px; }
:host(.lite) .rlc-host > *, :host(.lite) .rlc-side-panel.in { animation: none !important; }
`;

module.exports = { shift, own, CSS };
