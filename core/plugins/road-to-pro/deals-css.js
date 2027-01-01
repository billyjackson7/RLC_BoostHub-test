"use strict";

/**
 * The look of invitations, trials and contract offers on the hub's own page (deals-ui.js). The menu in Rocket League has the
 * same rules for a TV-size picture in ingame/css/p-deals.css: a change belongs in both.
 */

module.exports = (ctx) => ctx.ui.addStyle(`
.rpd-page { display: grid; grid-template-columns: minmax(300px, 1fr) minmax(0, 560px); gap: 24px; align-items: start; }
.rpd-list { display: grid; gap: 9px; align-content: start; min-width: 0; }
.rpd-row { position: relative; display: flex; align-items: center; gap: 14px; width: 100%; padding: 12px 18px 12px 14px; border-radius: 14px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(18, 21, 28, .78); color: inherit; font: inherit; text-align: left; cursor: pointer; transition: border-color 180ms cubic-bezier(.16, 1, .3, 1), background 180ms cubic-bezier(.16, 1, .3, 1); }
.rpd-row:hover { border-color: rgba(255, 255, 255, .24); } .rpd-row.on { border-color: var(--rlc-gold); background: linear-gradient(110deg, rgba(229, 180, 83, .14), rgba(18, 21, 28, .82) 60%); } .rpd-row.best { box-shadow: inset 4px 0 0 var(--rlc-gold); }
.rpd-row .rpd-crest { width: 44px; height: 44px; } .rpd-row-t { flex: 1; min-width: 0; display: grid; justify-items: start; gap: 2px; } .rpd-row b { font-size: 16.5px; line-height: 1.2; overflow-wrap: anywhere; } .rpd-row small { font-size: 13.5px; color: var(--rlc-text-dim); } .rpd-row-s { flex: none; display: grid; justify-items: end; gap: 3px; } .rpd-row-s b { font-size: 14.5px; } .rpd-row-s small { color: var(--rlc-gold); }
.rp-card.rpd-card { padding: 18px 24px; overflow: visible; }
.rpd-acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 12px; } .rpd-acts .rpd-b { width: 100%; margin: 0; justify-content: center; } .rpd-acts :is(.main, .soft, .danger), .rpd-acts .low:last-child:nth-child(even) { grid-column: 1 / -1; } .rpd-acts .main { min-height: 48px; font-size: 16px; } .rpd-acts .rpd-note { grid-column: 1 / -1; }
.rpd { --d-gold: var(--rlc-gold); --d-gold-edge: color-mix(in srgb, var(--rlc-gold) 46%, transparent); --d-gold-soft: color-mix(in srgb, var(--rlc-gold) 13%, transparent); --d-steel: #7db6f5; --d-red: #ff8b8b; --d-move: 180ms cubic-bezier(.16, 1, .3, 1); position: relative; display: grid; gap: 10px; }
.rpd-half { display: contents; } .rpd-pills { flex: none; display: grid; justify-items: end; gap: 4px; }
.rpd .num { font-variant-numeric: tabular-nums; }
.rpd-head { display: flex; align-items: center; gap: 13px; margin: -18px -24px 0; padding: 16px 24px 14px; border-radius: 21px 21px 0 0; border-bottom: 1px solid var(--d-gold-edge); background: linear-gradient(110deg, var(--d-gold-soft), transparent 62%); }
.rpd-head-t { flex: 1; min-width: 0; } .rpd-head small { display: block; font-size: 13px; line-height: 1.25; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: var(--d-gold); } .rpd-head b { display: block; font-size: 21.5px; line-height: 1.15; font-weight: 600; overflow-wrap: anywhere; } .rpd-head-t > span { display: block; font-size: 14px; line-height: 1.3; color: var(--rlc-text-dim); }
.rpd-crest { flex: none; width: 51px; height: 51px; display: grid; place-items: center; } .rpd-crest img { width: inherit; height: inherit; object-fit: contain; } .rpd .rpd-crest > b { font-size: 18px; }
.rpd-pill { flex: none; padding: 2px 8px; border-radius: 5.5px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(255, 255, 255, .04); font: inherit; font-style: normal; font-size: 13px; line-height: 1.35; font-weight: 600; white-space: nowrap; color: var(--rlc-text-dim); }
.rpd-pill.gold { border-color: rgba(240, 190, 100, .5); background: rgba(240, 190, 100, .13); color: var(--rlc-gold); } .rpd-pill.amber { border-color: rgba(255, 168, 60, .6); background: rgba(255, 150, 40, .16); color: #ffb968; } .rpd-pill.green { border-color: rgba(95, 211, 141, .5); background: rgba(95, 211, 141, .14); color: var(--rlc-ok); } .rpd-pill.red { border-color: rgba(240, 101, 101, .55); background: rgba(240, 101, 101, .15); color: #ff9c9c; }

.rpd-gauges, .rpd-tiles { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
.rpd-gauge { display: flex; flex-direction: column; align-items: center; gap: 5px; padding: 10px 8px 8px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(255, 255, 255, .04); color: inherit; font: inherit; text-align: center; transition: border-color var(--d-move), background var(--d-move); }
.rpd-gauge.gold { border-color: var(--d-gold-edge); } button.rpd-gauge:is(:hover, :focus) { border-color: var(--d-gold); background: var(--d-gold-soft); }
.rpd-ring-box { position: relative; width: 75.5px; height: 75.5px; } .rpd-ring { width: 100%; height: 100%; display: block; } .rpd-ring circle { fill: none; stroke-width: 7; } .rpd-ring-b { stroke: rgba(255, 255, 255, .1); } .rpd-ring-v { stroke-linecap: round; transition: stroke-dasharray var(--d-move); } .rpd-gauge.gold .rpd-ring-v { stroke: var(--d-gold); } .rpd-gauge.steel .rpd-ring-v { stroke: var(--d-steel); }
.rpd-ring-n { position: absolute; inset: 0; display: grid; place-content: center; } .rpd-ring-n b { font-size: 26px; line-height: 1; font-weight: 650; } .rpd-ring-n small { font-size: 13px; line-height: 1.1; color: var(--rlc-text-dim); } .rpd-gauge.gold .rpd-ring-n b { color: var(--d-gold); } .rpd-gauge.steel .rpd-ring-n b { color: #a9d0ff; }
.rpd-gauge-t { font-size: 15px; line-height: 1.2; font-weight: 550; text-wrap: balance; }
.rpd-gauges { position: relative; } .rpd-tip { position: absolute; z-index: 5; left: 0; right: 0; top: calc(100% + 6.5px); padding: 10px 13px; border-radius: 8px; border: 1px solid var(--d-gold-edge); background: #10141d; box-shadow: 0 10px 24.5px rgba(0, 0, 0, .55); font-size: 15px; line-height: 1.38; font-weight: 400; text-align: left; color: var(--rlc-text); opacity: 0; visibility: hidden; transform: translateY(-3.5px); transition: opacity var(--d-move), transform var(--d-move), visibility var(--d-move); pointer-events: none; }
.rpd-gauge:is(:hover, :focus) > .rpd-tip { opacity: 1; visibility: visible; transform: none; }

.rpd-team > small, .rpd-tile > small { display: block; margin-bottom: 3.5px; font-size: 13px; line-height: 1.25; text-transform: uppercase; letter-spacing: .03em; color: var(--rlc-text-dim); }
.rpd-team > div { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6.5px; } .rpd-team span { display: flex; align-items: center; justify-content: space-between; gap: 5px; min-width: 0; padding: 4px 5.5px 4px 9px; border-radius: 6.5px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(255, 255, 255, .04); } .rpd-team b { min-width: 0; font-size: 15px; line-height: 1.15; font-weight: 550; overflow-wrap: anywhere; } .rpd-team .long b { font-size: 13px; } .rpd-team em { flex: none; padding: 1px 5.5px; border-radius: 5px; background: rgba(125, 182, 245, .15); font-style: normal; font-size: 14px; font-weight: 600; color: #a9d0ff; }
.rpd-tile { padding: 7.5px 11.5px 8px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(255, 255, 255, .04); } .rpd-tile b { font-size: 19px; line-height: 1.2; font-weight: 600; white-space: nowrap; } .rpd-tile b > span { font-size: 15px; font-weight: 500; color: var(--rlc-text-dim); } .rpd-tile b.none { color: var(--rlc-text-dim); }
.rpd-strip { display: flex; align-items: center; justify-content: space-between; gap: 11.5px; padding: 6.5px 11.5px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, .09); font-size: 14px; line-height: 1.3; } .rpd-strip .rpd-no { flex: none; color: var(--d-red); } .rpd-strip b { font-weight: 600; }
.rpd-note { margin: 0; font-size: 14px; line-height: 1.35; color: var(--rlc-text-dim); }

.rpd-meter { display: flex; align-items: center; gap: 11.5px; padding: 7.5px 11.5px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(255, 255, 255, .04); } .rpd-meter b { font-size: 16.5px; line-height: 1.2; font-weight: 600; white-space: nowrap; } .rpd-meter small { font-size: 13px; color: var(--rlc-text-dim); white-space: nowrap; }
.rpd-seg { flex: 1; display: flex; gap: 5px; } .rpd-seg i { flex: 1; height: 7.5px; border-radius: 7.5px; background: rgba(255, 255, 255, .11); } .rpd-seg i.on { background: linear-gradient(90deg, #4fd48b, #86f2b8); box-shadow: 0 0 10px rgba(79, 212, 139, .45); }
.rpd-passed { display: flex; align-items: center; gap: 11.5px; padding: 10.5px 13px; border-radius: 8px; border: 1px solid var(--d-gold); background: linear-gradient(110deg, rgba(240, 190, 100, .28), rgba(240, 190, 100, .08)); color: var(--d-gold); } .rpd-passed b { font-size: 17px; line-height: 1.2; font-weight: 650; text-transform: uppercase; } .rpd-passed span { display: block; margin-top: 2px; font-size: 14px; line-height: 1.3; color: var(--rlc-text); } .rpd-passed svg { flex: none; }
.rpd-steps { display: grid; gap: 5px; margin: 0; padding: 0; list-style: none; } .rpd-steps li { position: relative; display: flex; align-items: center; gap: 10.5px; padding: 5.5px 10px 5.5px 9px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, .09); background: rgba(255, 255, 255, .04); } .rpd-steps li > div { flex: 1; min-width: 0; } .rpd-steps b { display: block; font-size: 15.5px; line-height: 1.2; font-weight: 600; } .rpd-steps div > span { display: block; font-size: 13px; line-height: 1.25; color: var(--rlc-text-dim); }
.rpd-steps li + li::before { content: ""; position: absolute; left: 21.5px; top: -5.5px; width: 2px; height: 5.5px; background: rgba(255, 255, 255, .16); }
.rpd-dot { flex: none; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 7.5px; background: rgba(255, 255, 255, .08); font-style: normal; font-size: 13px; font-weight: 650; color: var(--rlc-text-dim); }
.rpd-steps .won { border-color: rgba(95, 211, 141, .42); } .rpd-steps .won .rpd-dot { background: var(--rlc-ok); color: #07200f; } .rpd-steps .won .rpd-pill { border-color: rgba(95, 211, 141, .45); color: var(--rlc-ok); }
.rpd-steps .lost { border-color: rgba(240, 101, 101, .42); } .rpd-steps .lost .rpd-dot { background: #f06565; color: #2a0707; } .rpd-steps .lost .rpd-pill { border-color: rgba(240, 101, 101, .5); color: #ff9c9c; }
.rpd-steps .next { border-color: var(--d-gold-edge); background: linear-gradient(110deg, var(--d-gold-soft), rgba(255, 255, 255, .04)); } .rpd-steps .next .rpd-dot { background: var(--d-gold); color: #1c1303; } .rpd-steps .next .rpd-pill { border-color: var(--d-gold-edge); color: var(--d-gold); }
/* a low window: the two halves side by side, the buttons under the left one */
@media (min-width: 1101px) and (max-height: 1000px) {
  .rpd-page { grid-template-columns: minmax(240px, 300px) minmax(0, 1fr); gap: 18px; } .rpd { display: contents; }
  .rp-card.rpd-card.deal { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: auto auto 1fr; gap: 10px 16px; padding: 12px 18px; }
  .rpd-half { display: grid; gap: 8px; align-content: start; min-width: 0; } .rpd-half + .rpd-half { grid-column: 2; grid-row: 2 / span 2; }
  .rpd-head { grid-column: 1 / -1; margin: -12px -18px 0; padding: 8px 18px; } .rpd-head .rpd-crest { width: 42px; height: 42px; }
  .rpd-acts { margin: 0; align-self: start; grid-template-columns: repeat(6, minmax(0, 1fr)); } .rpd-acts .main { min-height: 42px; }
  .rpd-acts.trial .rpd-b { grid-column: span 2; padding-left: 8px; padding-right: 8px; } .rpd-acts.trial :is(.main, .soft) { grid-column: 1 / -1; } .rpd-acts.trial .soft ~ .half { grid-column: span 3; }
  .rpd-acts:not(.trial) .rpd-b, .rpd-acts:not(.trial) .low:last-child:nth-child(even) { grid-column: span 2; } .rpd-acts:not(.trial) .main { grid-column: span 4; } .rpd-acts:not(.trial) .main ~ .low:nth-last-child(2), .rpd-acts:not(.trial) .low:nth-last-child(2) ~ .low { grid-column: span 3; }
  .rpd-acts:has(.low ~ .low) .main { grid-column: 1 / -1; } .rpd-steps { gap: 4px; } .rpd-steps li { padding-top: 4px; padding-bottom: 4px; }
  .rpd-row { gap: 10px; padding-right: 12px; }
}
@media (min-width: 1101px) and (max-height: 800px) {
  .rpd-page { margin-bottom: -24px; } .rp-card.rpd-card.deal { gap: 8px 16px; padding-top: 10px; padding-bottom: 10px; } .rpd-head { margin-top: -10px; padding: 5px 18px; } .rpd-head .rpd-crest { width: 38px; height: 38px; } .rpd-head b { font-size: 19px; } .rpd-head-t > span { font-size: 13px; line-height: 1.2; }
  .rpd-ring-box { width: 60px; height: 60px; } .rpd-ring-n b { font-size: 21px; } .rpd-ring-n small { font-size: 11px; } .rpd-gauge { padding: 7px 8px 6px; gap: 3px; } .rpd-half { gap: 6px; }
  .rpd-steps li { padding-top: 2px; padding-bottom: 2px; } .rpd-steps b { line-height: 1.15; } .rpd-steps div > span { line-height: 1.2; } .rpd-passed { padding: 6px 12px; } .rpd-passed b { font-size: 15.5px; } .rpd-meter { padding-top: 5px; padding-bottom: 5px; } .rpd-tile { padding-top: 5px; padding-bottom: 5px; } .rpd-strip { padding-top: 4px; padding-bottom: 4px; }
  .rpd-acts { gap: 6px; } .rpd-acts:not(.trial) .rpd-b:not(.main) { height: auto; align-self: stretch; } .rpd-acts .main { min-height: 37px; } .rpd-acts.trial .rpd-b:not(.main) { min-height: 31px; height: 31px; } .rpd-acts .rpd-note { font-size: 13px; line-height: 1.2; }
}
@media (max-width: 1100px) { .rpd-page { grid-template-columns: minmax(0, 1fr); } }
`);
