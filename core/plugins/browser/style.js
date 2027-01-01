"use strict";

/** The browser's window, for the core's overlay layer (ctx.ui.addStyle); what lies in the page itself: browser.css. */
module.exports = `
.bb-head { position: relative; display: inline-flex; align-items: center; justify-content: center; width: 38px; height: 38px; border: 0; border-radius: 10px; background: transparent; color: inherit; cursor: pointer; }
.bb-head:hover { background: rgba(255, 255, 255, .08); }
.bb-head em { position: absolute; top: 2px; right: 0; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #f0634f; color: #fff; font: 700 10.5px/16px system-ui; text-align: center; }

.rlc-ov.bb-ov { background: none !important; backdrop-filter: none !important; padding: 0 !important; display: block !important; animation: none !important; }
.rlc-ov.bb-ov.y { pointer-events: none !important; }
.bb-ov .rlc-ov-box { position: static !important; width: auto !important; max-width: none !important; height: auto !important; max-height: none !important; padding: 0 !important; margin: 0 !important; border: 0 !important; background: none !important; box-shadow: none !important; animation: none !important; }
.bb-ov :is(.rlc-ov-x, .rlc-ov-foot) { display: none !important; }
.bb-ov .rlc-ov-body { position: static !important; overflow: visible !important; padding: 0 !important; }
.bb-win { position: fixed; inset: var(--bb-y) var(--bb-x); display: grid; grid-template-rows: 54px 58px minmax(0, 1fr); border-radius: 14px; overflow: hidden; contain: layout paint style; color: #eef2f8; font: 400 16px/1.45 Bahnschrift, "Segoe UI", system-ui, sans-serif; background: #10141c; border: 1px solid rgba(160, 185, 215, .28); box-shadow: 0 30px 90px rgba(0, 0, 0, .55); animation: bb-in .2s cubic-bezier(.2, .9, .3, 1); }
.y .bb-win { background: none; }
@keyframes bb-in { from { opacity: 0; transform: translateY(14px); } }
.bb-win *, .bb-win *::before { box-sizing: border-box; }
.bb-win button { font: inherit; color: inherit; cursor: pointer; }

.bb-strip { display: flex; align-items: flex-end; gap: 4px; padding: 8px 10px 0; background: #0a0d13; pointer-events: auto; }
.bb-strip > .ig-key { align-self: center; zoom: .72; margin: 0 6px; }
.bb-tab { position: relative; display: flex; align-items: center; gap: 10px; height: 46px; min-width: 132px; padding: 0 16px; border: 0; border-radius: 10px 10px 0 0; background: transparent; color: #9fabbb !important; font-size: 17px !important; }
.bb-tab:hover { background: rgba(255, 255, 255, .06); color: #fff !important; }
.bb-tab.on { background: #1b212c; color: #fff !important; }
.bb-tab > span:nth-child(2) { flex: 1; text-align: left; }
.bb-gap { flex: 1; }
.bb-x, .bb-nav { display: inline-grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 9px; background: transparent; color: #c5cfdb !important; }
.bb-x { align-self: center; margin-bottom: 6px; } .bb-x:hover { background: #d9463a; color: #fff !important; } .bb-nav:not(:disabled):hover { background: rgba(255, 255, 255, .09); color: #fff !important; } .bb-nav:disabled { opacity: .32; cursor: default; }
.bb-badge { flex: none; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: #f0634f; color: #fff; font: 700 13px/22px Bahnschrift, system-ui; text-align: center; }
.bb-bar { display: flex; align-items: center; gap: 4px; padding: 0 12px; background: #1b212c; border-bottom: 1px solid rgba(255, 255, 255, .07); pointer-events: auto; }
.bb-omni { flex: 1; display: flex; align-items: center; gap: 10px; height: 40px; margin-left: 8px; padding: 0 16px; border-radius: 20px; background: #0d1118; border: 1px solid transparent; }
.bb-omni:focus-within { border-color: #6ea8ff; }
.bb-lock { width: 11px; height: 9px; margin-top: 4px; border-radius: 2px; background: #7f8b9b; position: relative; flex: none; } .bb-lock::before { content: ""; position: absolute; left: 2px; top: -6px; width: 7px; height: 8px; border: 1.8px solid #7f8b9b; border-bottom: 0; border-radius: 4px 4px 0 0; }
.bb-win.bb-win.bb-win .bb-url.bb-url.bb-url { flex: 1; min-width: 0; width: auto; height: 100%; padding: 0; border: 0 !important; border-radius: 0; background: none !important; box-shadow: none !important; color: #dfe6ef !important; font: inherit; font-size: 16.5px; outline: none !important; }
.bb-win :is(button, input, [tabindex="0"]).rlc-gp-focus { outline: 2.5px solid #ff9072 !important; outline-offset: 1px; box-shadow: 0 0 0 5px rgba(255, 130, 102, .22) !important; }

/* the sites' small signs, our own drawings */
.bb-fav { flex: none; width: 22px; height: 22px; border-radius: 6px; display: inline-grid; place-items: center; font: 800 14px/1 Bahnschrift, system-ui; color: #fff; }
.bb-fav.y { background: #0b0b0c; border: 1px solid rgba(255, 255, 255, .35); } .bb-fav.y::before { content: "Y"; }
.bb-fav.youtube { width: 25px; height: 18px; border-radius: 5px; background: #ff0033; } .bb-fav.youtube::before { content: ""; border-left: 8px solid #fff; border-top: 5px solid transparent; border-bottom: 5px solid transparent; margin-left: 2px; }
.bb-fav.twitch { background: #9146ff; border-radius: 5px 5px 5px 1px; } .bb-fav.twitch::before { content: ""; width: 8px; height: 7px; border-left: 2.6px solid #fff; border-right: 2.6px solid #fff; }
.bb-fav.boostcord { background: #5865f2; border-radius: 8px; } .bb-fav.boostcord::before { content: ""; width: 14px; height: 9px; border-radius: 5px; background: radial-gradient(circle at 4px 5px, #5865f2 1.5px, transparent 1.9px), radial-gradient(circle at 10px 5px, #5865f2 1.5px, transparent 1.9px), #fff; }
.bb-fav.boostok { background: #000; border: 1px solid rgba(255, 255, 255, .28); border-radius: 7px; } .bb-fav.boostok::before { content: "B"; color: #fff; text-shadow: -1.6px -1px 0 #25f4ee, 1.6px 1px 0 #fe2c55; }
.bb-fav.wiki { background: #e9ecf1; color: #101318; border-radius: 6px; } .bb-fav.wiki::before { content: "W"; }
.bb-fav.studio { background: linear-gradient(135deg, #5476ff, #a45cff); } .bb-fav.studio::before { content: ""; width: 10px; height: 10px; border-radius: 50%; border: 2.4px solid #fff; }
.bb-fav.big { width: 74px; height: 74px; border-radius: 24px; } .bb-fav.big.boostcord::before { zoom: 3.2; }

.bb-views { position: relative; min-height: 0; }
.bb-view { position: absolute; inset: 0; overflow: auto; visibility: hidden; content-visibility: hidden; contain: layout paint style; scrollbar-width: thin; }
.bb-view :is(.bb-page, .shb-chat, .shb-comments, div) { scrollbar-width: thin; scrollbar-color: rgba(255, 255, 255, .22) transparent; }
.bb-view { scrollbar-color: rgba(255, 255, 255, .22) transparent; }
.bb-view.on { visibility: visible; content-visibility: visible; }
.bb-view.y { pointer-events: none; }
.bb-page { padding: 26px clamp(18px, 2.4vw, 46px) 40px; }
:host-context(html.rlc-ingame) .bb-page { zoom: 1.22; }

/* YouTube and Twitch: the pages of the social hub in the sites' own dress */
.bb-view.youtube { font-family: Roboto, "Segoe UI", Arial, sans-serif; background: #0f0f0f; --rlc-gold: #ff2f4e; --rlc-gold-2: #ff6b80; --rlc-gold-soft: rgba(255, 47, 78, .14); --rlc-text: #f1f1f1; --rlc-text-dim: #aaa; --rlc-text-faint: #8a8a8a; --rlc-line: rgba(255, 255, 255, .11); --rlc-surface: #1b1b1b; --rlc-surface-solid: #1f1f1f; }
.bb-view.twitch { font-family: Inter, "Segoe UI", Arial, sans-serif; background: #0e0e10; --rlc-gold: #a970ff; --rlc-gold-2: #bf94ff; --rlc-gold-soft: rgba(145, 70, 255, .18); --rlc-text: #efeff1; --rlc-text-dim: #adadb8; --rlc-text-faint: #8b8b96; --rlc-line: rgba(255, 255, 255, .1); --rlc-surface: #18181b; --rlc-surface-solid: #1f1f23; }
.bb-view.youtube :is(.rlc-card, .shb-chat, .shb-comments) { background: #181818 !important; border: 1px solid rgba(255, 255, 255, .08) !important; box-shadow: none !important; }
.bb-view.twitch :is(.rlc-card, .shb-chat, .shb-comments) { background: #18181b !important; border: 1px solid rgba(255, 255, 255, .07) !important; border-radius: 8px !important; box-shadow: none !important; }
.bb-win.bb-win.bb-win.bb-win .bb-view.bb-view :is(.rlc-btn, .rlc-pill):is(.gold, .primary, .active) { background: var(--rlc-gold) !important; border-color: transparent !important; color: #fff !important; }
.bb-view.youtube .rlc-btn { border-radius: 999px !important; } .bb-view.twitch .rlc-btn { border-radius: 6px !important; }
.bb-view .shb-vid { content-visibility: auto; contain-intrinsic-size: auto 260px; }
.bb-view.twitch .shb-chat { height: max(420px, calc(100vh - 330px)); }

/* pages of the hub as sites: BoosTok, the studio, a server in Discord */
.bb-view.boostok .bb-page { padding: 0; }
.bb-view.boostok { background: #000; --rlc-gold: #fe2c55; --rlc-gold-2: #ff5c7c; --rlc-gold-soft: rgba(254, 44, 85, .16); --rlc-surface: #121212; --rlc-surface-solid: #161616; --rlc-line: rgba(255, 255, 255, .12); --rlc-text: #fff; --rlc-text-dim: #a8a8ab; --rlc-text-faint: #86868b; }
.bb-view.studio { background: #17171b; --rlc-gold: #7c9dff; --rlc-gold-2: #a4bbff; --rlc-gold-soft: rgba(124, 157, 255, .16); --rlc-surface: #212127; --rlc-surface-solid: #24242b; --rlc-line: rgba(255, 255, 255, .1); --rlc-text: #f1f2f6; --rlc-text-dim: #a9adba; --rlc-text-faint: #868b99; }
.bb-view:is(.boostok, .studio) .rlc-card { background: var(--rlc-surface) !important; border: 1px solid var(--rlc-line) !important; box-shadow: none !important; }
.bb-sub { display: flex; gap: 8px; margin-bottom: 20px; } .bb-sub:empty { display: none; } .bb-sub button { height: 40px; padding: 0 18px; border: 0; border-bottom: 2px solid transparent; background: none; color: #a9adba; font-size: 16.5px; } .bb-sub button.on { color: #fff; border-color: var(--rlc-gold); }
.bb-gtop { display: flex; align-items: center; gap: 18px; color: var(--rlc-text-dim); } .bb-gtop:not(:empty) { margin-bottom: 18px; } .bb-gtop .g-action { margin-left: auto; }
.bc.guest .bb-gtop { display: none; } .bc.guest .rtp-ann-rich, .bc.guest :is(.rtp-inv-card, .rtp-reg-card, .rtp-brk-card) { background: #2b2d31 !important; border-color: #1f2023 !important; }
.bc.guest .bc-talk { padding: 0;  --rlc-gold: #5865f2; --rlc-gold-2: #8b95ff; --rlc-gold-soft: rgba(88, 101, 242, .2); --rlc-surface: #2b2d31; --rlc-surface-solid: #2b2d31; --rlc-line: #404249; } .bc.guest .bc-talk .rlc-card { background: #2b2d31 !important; border: 1px solid #404249 !important; box-shadow: none !important; }
.bc.guest .bb-guest { height: 100%; } .bc.guest .os-win { border-radius: 0; min-height: 100%; }

/* Discord */
.bb-view.boostcord { overflow: hidden; font-family: "gg sans", "Noto Sans", "Segoe UI", system-ui, sans-serif; }
.bc { display: grid; grid-template-columns: 72px 312px minmax(0, 1fr); height: 100%; background: #313338; color: #dbdee1; }
.bc.guest { grid-template-columns: 72px 0 minmax(0, 1fr); } .bc.guest .bc-side { display: none; } .bc.guest .bc-talk { grid-column: 3; }
.bc-servers { display: flex; flex-direction: column; align-items: center; gap: 9px; padding: 12px 0; background: #1e1f22; overflow: hidden auto; scrollbar-width: none; }
.bc-srv { position: relative; flex: none; display: grid; place-items: center; width: 48px; height: 48px; padding: 0; border: 0; border-radius: 24px; background: #313338; color: #dbdee1 !important; transition: border-radius .15s, background .15s; } .bc-srv:hover, .bc-srv.on { border-radius: 15px; background: #5865f2; color: #fff !important; }
.bc-srv::before { content: ""; position: absolute; left: -12px; top: 50%; width: 4px; height: 38px; border-radius: 0 4px 4px 0; background: #fff; transform: translateY(-50%) scaleY(0); transition: transform .15s; } .bc-srv:hover::before { transform: translateY(-50%) scaleY(.5); } .bc-srv.on::before { transform: translateY(-50%) scaleY(1); }
.bc-srv.ping { box-shadow: 0 0 0 2px #f23f43; } .bc-srv > img, .bc-srv > span:not(.bb-fav) { max-width: 40px; max-height: 40px; display: grid; place-items: center; border-radius: 12px; } .bc-srv > .bb-fav { background: none; width: 30px; height: 30px; } .bc-srv > .bb-fav::before { zoom: 1.7; } .bc-srv .bb-badge { position: absolute; right: -5px; bottom: -4px; border: 3px solid #1e1f22; min-width: 24px; height: 24px; line-height: 18px; font-size: 12px; background: #f23f43; } .bc-line { flex: none; width: 32px; height: 2px; border-radius: 1px; background: #35363c; }
.bc-side { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #2b2d31; }
.bc-rail { flex: none; display: flex; flex-wrap: wrap; gap: 4px; padding: 10px 8px; border-bottom: 1px solid #1f2023; }
.bc-g { display: flex; align-items: center; gap: 7px; min-height: 34px; padding: 0 10px; border: 0; border-radius: 6px; background: transparent; color: #949ba4 !important; font-size: 14.5px !important; } .bc-g:hover { background: #35373c; color: #dbdee1 !important; } .bc-g.on { background: #404249; color: #fff !important; } .bc-g .bb-badge { min-width: 18px; height: 18px; line-height: 18px; padding: 0 5px; font-size: 12px; background: #f23f43; }
.bc-me { flex: none; display: flex; align-items: center; gap: 10px; padding: 8px 12px; background: #232428; } .bc-me b, .bc-me small { display: block; line-height: 1.25; font-size: 14px; color: #fff; } .bc-me small { font-size: 12px; color: #949ba4; } .bc-mef { position: relative; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: #5865f2; color: #fff; font-weight: 700; } .bc-mef::after { content: ""; position: absolute; right: -2px; bottom: -2px; width: 10px; height: 10px; border: 3px solid #232428; border-radius: 50%; background: #23a55a; }
/* the scene's servers (road-to-pro/discord-ui.js): the same window, its own server bar is the one on the left */
.bc.guest .rtp-discord { height: 100% !important; max-height: none !important; min-height: 0 !important; zoom: 1 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; grid-template-columns: 250px minmax(0, 1fr) 250px !important; font-family: inherit; font-size: 15px; } .bc.guest .rtp-discord.no-right { grid-template-columns: 250px minmax(0, 1fr) !important; } .bc.guest .rtp-rail { display: none !important; }
.bc.guest :is(.rtp-side, .rtp-members, .rtp-right) { background: #2b2d31 !important; border-color: #1f2023 !important; } .bc.guest .rtp-chat { background: #313338 !important; } .bc.guest .rtp-me-bar { background: #232428 !important; border: 0 !important; } .bc.guest .rtp-comp { background: #313338 !important; }
.bc.guest .rtp-inp { background: #383a40 !important; border-color: transparent !important; min-height: 42px; font-size: 15px; } .bc.guest :is(.rtp-ch.on, .rtp-dm-row.on, .rtp-dm-nav.on) { background: #404249 !important; } .bc.guest :is(.rtp-ch, .rtp-dm-row) { font-size: 15px; } .bc.guest .rtp-cat { color: #949ba4; letter-spacing: 0; text-transform: none; font-size: 13px; font-weight: 600; }
.bc.guest .rtp-tpl { border-color: #4e5058 !important; background: #4e5058 !important; color: #fff !important; font-size: 13.5px; padding: 7px 13px; } .bc.guest .rtp-tpl:is(:hover, .on) { background: #5865f2 !important; border-color: #5865f2 !important; } .bc.guest :is(.rtp-chat-date, .rtp-srv-online) { border: 0; background: #1e1f22; color: #b5bac1; } .bc.guest .rtp-date-div span { background: #313338; color: #949ba4; }
.bc.guest .rtp-msg-txt { font-size: 15.5px; color: #dbdee1; } .bc.guest .rtp-msg-h b { font-size: 15.5px; } .bc.guest .rtp-msg-h b.gold { color: #fff; } .bc.guest .rtp-msg.pinged { background: rgba(240, 178, 50, .1); border: 0; box-shadow: inset 2px 0 0 #f0b232; border-radius: 3px; } .bc.guest .rtp-topic, .bc.guest .rtp-sys { font-size: 14px; color: #949ba4; } .bc.guest .rlc-btn.gold { background: #5865f2 !important; border-color: #5865f2 !important; color: #fff !important; }
.bc-list { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 2px; padding: 12px 8px; overflow: auto; scrollbar-width: thin; }
.bc-p { display: grid; grid-template-columns: 40px minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 8px 10px; border: 0; border-radius: 7px; background: transparent; text-align: left; content-visibility: auto; contain-intrinsic-size: auto 58px; } .bc-p:hover { background: #35373c; } .bc-p.on { background: #404249; }
.bc-p :is(.sx-face, .sx-face img) { width: 40px !important; height: 40px !important; border-radius: 50% !important; }
.bc-pt { min-width: 0; display: grid; } .bc-pt b { font-weight: 550; color: #f2f3f5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .bc-pt small { margin-left: 8px; font-size: 13px; font-weight: 400; color: #949ba4; } .bc-pt > span { font-size: 14.5px; color: #949ba4; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .bc-p.new .bc-pt > span { color: #dbdee1; }
.bc-pt .rlc-emote { height: 18px; margin: -4px 1px; }
.bc-talk.bc-talk { position: relative; padding: 0 0 18px; overflow: auto; background: #313338; scrollbar-width: thin; }
.bc-none { padding: 26px 18px; color: #949ba4; text-align: center; }
.bc-hello { height: 100%; display: grid; place-content: center; justify-items: center; gap: 10px; text-align: center; color: #949ba4; } .bc-hello b { margin-top: 10px; font-size: 26px; color: #f2f3f5; } .bc-hello p { max-width: 420px; margin: 0; }
.bc-talk .sx { max-width: 980px; padding: 0 26px; gap: 6px; } .bc-talk .sx-head { position: sticky; top: 0; z-index: 2; margin: 0 -26px 8px; padding: 14px 26px; background: #313338; border-bottom: 1px solid #26272b; }
.bc-talk .sx-msgs { gap: 6px; } .bc-talk .sx-msg { max-width: 74%; padding: 9px 14px; border: 0; border-radius: 14px 14px 14px 4px; background: #3f4147; color: #dbdee1; font-size: 16.5px; line-height: 1.4; } .bc-talk .sx-msg.me { border-radius: 14px 14px 4px 14px; background: #5865f2; color: #fff; }
.bc-talk .sx-say { border: 1px solid #45474e; border-radius: 9px; background: #383a40; } .bc-talk .sx-say:hover { border-color: #5865f2; }
.bc-talk .sx-btn.gold { background: #248046; border-color: transparent; color: #fff; } .bc-talk .sx-card { border: 1px solid #45474e; background: #2b2d31; }
@media (max-width: 1300px) { .bc { grid-template-columns: 62px 250px minmax(0, 1fr); } .bc.guest { grid-template-columns: 62px 0 minmax(0, 1fr); } .bb-tab { min-width: 120px; } }
`;
if (typeof ctx === "object" && ctx) ctx.browserStyle = module.exports;
