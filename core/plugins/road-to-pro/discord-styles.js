"use strict";

/**
 * The look of what the Discord got with its living chat: rank signs, filters, the pause bar, and the column on the right
 * that no longer cuts anything off. The owner picks one of three looks (docs/discord-ui-variants.html): change LOOK.
 */

const LOOK = "discord"; // "discord": like the real one · "gold": BoostHub's gold · "calm": quiet and tight

module.exports = (ctx) => {
  ctx.roadLook = LOOK;
  return ctx.ui.addStyle(`
.role-plat { color: #5eead4 !important; }
.rtp-discord { height: calc(100vh - 384px); max-height: 800px; min-height: 340px; --dc-hot: #5865f2; --dc-hot-text: #fff; --dc-chip: #1e1f22; --dc-line: #1f2023; grid-template-columns: 66px 216px minmax(0, 1fr) 300px; }
@media (max-width: 1220px) { .rtp-discord { grid-template-columns: 58px 180px minmax(0, 1fr) 286px; } }
.bc.guest .rtp-discord.rtp-discord:not(.no-right) { grid-template-columns: minmax(190px, 240px) minmax(0, 1fr) 300px !important; }

/* the column on the right: nothing is cut, nothing scrolls sideways */
.rtp-members { min-width: 0; }
.rtp-dm-prof { overflow-x: hidden; }
.rtp-dm-prof .rp-person { min-width: 0; }
.rtp-dm-prof .rp-person-h > div { min-width: 0; max-width: 100%; }
.rtp-dm-prof .rp-person-h b { overflow-wrap: anywhere; }
.rtp-dm-prof .rp-acts { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.rtp-dm-prof .rp-acts:empty { display: none; }
.rtp-dm-prof .rp-acts :is(.rlc-btn, .rtp-danger-btn) { width: 100%; min-width: 0; height: auto; min-height: 38px; padding: 8px 10px; justify-content: center; text-align: center; white-space: normal; line-height: 1.2; letter-spacing: 0; text-transform: none; font-size: 14px; box-sizing: border-box; }
.rtp-dm-prof .rp-ratings { gap: 4px; }
.rtp-dm-prof .rp-ratings > div { min-width: 0; }
.rtp-dm-prof .rp-ratings span { overflow-wrap: anywhere; line-height: 1.25; }

/* the rank beside a name */
.rtp-sign { position: relative; display: inline-flex; flex: none; width: 16px; height: 16px; }
.rtp-sign img, .rtp-sign svg { display: block; width: 16px; height: 16px; object-fit: contain; }
.rtp-sign-s { display: block; line-height: 0; }
.rtp-tip { position: absolute; left: -12px; bottom: calc(100% + 8px); z-index: 5; padding: 7px 11px; border-radius: 6px; background: #111214; color: #dbdee1; font-weight: 600; font-size: 13px; line-height: 1.25; font-family: inherit; white-space: nowrap; pointer-events: none; box-shadow: 0 6px 16px rgba(0,0,0,.4); }
.rtp-tip::after { content: ""; position: absolute; left: 15px; top: 100%; border: 5px solid transparent; border-top-color: #111214; }
.rtp-tip.under { bottom: auto; top: calc(100% + 8px); }
.rtp-tip.under::after { top: auto; bottom: 100%; border-top-color: transparent; border-bottom-color: #111214; }

/* #lft */
.rtp-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 9px 16px; border-bottom: 1px solid rgba(255,255,255,.05); }
.rtp-chips button { padding: 5px 12px; border: 0; border-radius: 8px; background: var(--dc-chip); color: #b5bac1; font-weight: 500; font-size: 13px; line-height: 1.3; font-family: inherit; cursor: pointer; }
.rtp-chips button:hover { color: #fff; }
.rtp-chips button.on { background: var(--dc-hot); color: var(--dc-hot-text); }
.rtp-mini-btn.dm { border-color: transparent; background: #4e5058; color: #fff; }
.rtp-mini-btn.dm:hover { background: #6d6f78; }

/* who is typing, the pause, the ways through older posts */
.rtp-writes { flex: none; display: flex; align-items: center; gap: 7px; height: 20px; padding: 0 16px 4px; color: #dbdee1; font-size: 12.5px; overflow: hidden; white-space: nowrap; }
.rtp-pause { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 14px 6px; padding: 7px 14px; border-radius: 8px; background: var(--dc-hot); color: var(--dc-hot-text); font-size: 13.5px; font-weight: 500; }
.rtp-pause button { border: 0; background: none; color: inherit; font-weight: 700; font-size: 13.5px; line-height: 1.3; font-family: inherit; cursor: pointer; }
.rtp-pause button:hover { text-decoration: underline; }
.rtp-pause.hidden, .rtp-jump.hidden { display: none; }
.rtp-more { align-self: center; flex: none; padding: 5px 14px; border: 0; border-radius: 99px; background: rgba(255,255,255,.07); color: #cfd5e2; font-weight: 600; font-size: 12.5px; line-height: 1.3; font-family: inherit; cursor: pointer; }
.rtp-more:hover { background: rgba(255,255,255,.14); color: #fff; }
.rtp-log { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.rtp-jump { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); z-index: 3; box-shadow: 0 5px 14px rgba(0,0,0,.35); background: #3b3d44; }
.rtp-msg { flex: none; }

/* the answers of a talk */
.rtp-reply-bar { grid-template-columns: minmax(0, 1fr); }
.rtp-says { display: flex; flex-wrap: wrap; gap: 6px; }
.rtp-says button { padding: 7px 12px; border: 0; border-radius: 8px; background: #4e5058; color: #fff; font-weight: 500; font-size: 13.5px; line-height: 1.3; font-family: inherit; text-align: left; cursor: pointer; }
.rtp-says button:hover { background: var(--dc-hot); color: var(--dc-hot-text); }
.rtp-m-row { content-visibility: auto; contain-intrinsic-size: auto 42px; }
html.rlc-lite .rtp-dots i, .rlc-lite .rtp-dots i { animation: none; }
/* in Rocket League every moving picture costs the game: three steps a second instead of sixty */
html.rlc-ingame .rtp-writes .rtp-dots i { animation-timing-function: steps(1); }

/* look: like the real one (the browser's Discord has these colours already, browser/style.js) */
.look-discord { background: #313338; }
.look-discord :is(.rtp-side, .rtp-members) { background: #2b2d31; border-color: #1f2023; }
.look-discord .rtp-rail { background: #1e1f22; border-color: transparent; }
.look-discord :is(.rtp-chat, .rtp-comp) { background: #313338; }
.look-discord .rtp-me-bar { background: #232428; }
.look-discord .rtp-inp { background: #383a40; border-color: transparent; }
.look-discord :is(.rtp-stack-mini, .rtp-m-search) { background: #1e1f22; }
.look-discord :is(.rtp-ann-rich, .rtp-inv-card, .rtp-reg-card, .rtp-brk-card) { background: #2b2d31; border-color: #1f2023; }
.look-discord .rtp-date-div span { background: #313338; color: #949ba4; }
.look-discord .rtp-msg-dt { font-weight: 500; color: #949ba4; }

/* look: BoostHub's gold */
.look-gold { --dc-hot: rgba(242,207,131,.17); --dc-hot-text: #f2cf83; --dc-chip: rgba(255,255,255,.05); }
.look-gold .rtp-chips button { border-radius: 99px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
.look-gold .rtp-chips button.on, .look-gold .rtp-pause { box-shadow: inset 0 0 0 1px rgba(242,207,131,.5); }
.look-gold .rtp-mini-btn.dm { border-color: rgba(242,207,131,.45); background: rgba(242,207,131,.14); color: #f2cf83; }

/* look: quiet and tight */
.look-calm { --dc-hot: #4e5058; --dc-chip: transparent; }
.look-calm .rtp-stream { gap: 7px; }
.look-calm .rtp-chips { gap: 18px; padding: 0 16px; }
.look-calm .rtp-chips button { padding: 9px 0; border-radius: 0; }
.look-calm .rtp-chips button.on { background: none; box-shadow: inset 0 -2px #fff; }
.look-calm .rtp-pause { justify-content: center; background: none; color: #949ba4; }
.look-calm .rtp-pause button { padding: 5px 14px; border-radius: 99px; background: #4e5058; color: #fff; }
`);
};
