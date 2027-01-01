"use strict";

/** The Wiki's look, for the browser's layer (site-ui.js). Calm: one dark ground, thin lines, names in white, the colour of a
 *  page is its club's. Nothing here depends on an animation. */
module.exports = `
.bb-view.wiki { background: #101318; color: #e9ecf1; font-family: "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; --wk-line: rgba(255,255,255,.085); --wk-dim: #9ba5b4; --wk-faint: #78828f; --wk-card: #181c23; --wk-hi: #8db4ff; --wk-win: #62cf93; --wk-loss: #f0827a; --wk-club: #2a3342; }
.bb-view.wiki .bb-page { padding: 0 0 56px; }
.wk { font-size: 16px; line-height: 1.4; container-type: inline-size; }
.wk-in { max-width: 1400px; margin: 0 auto; padding: 0 32px; }
.wk h1, .wk h2, .wk h3, .wk p { margin: 0; }
.wk h1, .wk h2, .wk-brand, .wk-num { font-family: Bahnschrift, "Segoe UI", system-ui, sans-serif; }
.wk img { display: block; }

/* the bar of the site */
.wk-bar { position: sticky; top: 0; z-index: 5; background: #101318; border-bottom: 1px solid var(--wk-line); }
.wk-bar .wk-in { display: flex; align-items: center; gap: 4px; height: 60px; }
.wk-bar button { height: 40px; padding: 0 14px; border: 0; border-radius: 8px; background: none; color: var(--wk-dim); font-size: 16px; white-space: nowrap; }
.wk-bar button:hover { color: #fff; background: rgba(255,255,255,.05); }
.wk-bar button.on { color: #fff; box-shadow: inset 0 -2px 0 var(--wk-hi); border-radius: 8px 8px 0 0; }
.wk-bar button.wk-brand { padding-left: 0; margin-right: 12px; color: #fff; font-size: 24px; font-weight: 650; letter-spacing: -.01em; background: none; box-shadow: none; }
.wk-find { position: relative; margin-left: auto; width: 320px; flex: none; }
.bb-win.bb-win.bb-win .wk-find input.wk-q.wk-q { width: 100%; height: 40px; min-height: 0; padding: 0 16px 0 42px; border: 1px solid transparent !important; border-radius: 10px; background: #1d222b !important; box-shadow: none !important; color: #fff !important; font: inherit; font-size: 16px; outline: none; }
.bb-win.bb-win.bb-win .wk-find input.wk-q.wk-q:focus { border-color: var(--wk-hi) !important; }
.wk-q::placeholder { color: var(--wk-faint); opacity: 1; }
.wk-find > svg { position: absolute; left: 13px; top: 50%; transform: translateY(-50%); color: var(--wk-faint); pointer-events: none; }
.wk-hits { position: absolute; z-index: 9; left: 0; right: 0; top: calc(100% + 6px); min-width: 420px; padding: 6px; border-radius: 12px; background: #1d222b; border: 1px solid rgba(255,255,255,.12); box-shadow: 0 18px 50px rgba(0,0,0,.5); }
.wk-find:not(.big) .wk-hits { left: auto; }
.wk-hits:empty { display: none; }
.wk-hit { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 44px; padding: 4px 12px; border: 0; border-radius: 8px; background: none; text-align: left; }
.wk-hit:hover, .wk-hit.rlc-gp-focus, .wk-hit.gp-focus { background: rgba(255,255,255,.07); }
.wk-hit b { font-weight: 600; } .wk-hit small { margin-left: auto; font-size: 14px; color: var(--wk-dim); }

/* the start: one big field */
.wk-start { display: grid; justify-items: center; gap: 14px; padding: 40px 0 36px; }
.wk-find.big { margin: 0; width: min(720px, 100%); }
.bb-win.bb-win.bb-win .wk-find.big input.wk-q.wk-q { height: 58px; border-radius: 14px; font-size: 20px; padding-left: 54px; }
.wk-find.big > svg { left: 18px; width: 24px; height: 24px; }
.wk-start p { color: var(--wk-dim); }

/* names that lead somewhere */
.wk-a { display: inline-flex; align-items: center; gap: 9px; max-width: 100%; min-width: 0; padding: 2px 0; margin: 0; border: 0; border-radius: 5px; background: none; text-align: left; line-height: 1.3; vertical-align: middle; }
.wk-a > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
button.wk-a:hover > span:not(.wk-crest) { color: var(--wk-hi); }
.wk-a.me > span:not(.wk-crest) { color: #ffd37a; }
.wk-a.big > span { font-weight: 650; }
.wk-a.dim { color: var(--wk-dim); }
.wk-crest { flex: none; display: inline-grid; place-items: center; width: 24px; height: 24px; overflow: visible !important; }
.wk-crest img { max-width: 100%; max-height: 100%; object-fit: contain; filter: drop-shadow(0 0 .7px rgba(255,255,255,.8)); }
.wk-crest.txt { border-radius: 5px; background: #2b323d; color: #c9d1dc; font: 650 9px/1 Bahnschrift, system-ui; }
.wk-crest.m { width: 34px; height: 34px; } .wk-crest.l { width: 74px; height: 74px; } .wk-crest.xl { width: 150px; height: 150px; }
.wk-crest.l.txt { font-size: 22px; border-radius: 12px; } .wk-crest.xl.txt { font-size: 42px; border-radius: 20px; } .wk-crest.m.txt { font-size: 11px; border-radius: 7px; }
.wk-flag { flex: none; width: 22px; height: 15px; object-fit: cover; border-radius: 2px; }
.wk-dim { color: var(--wk-dim); } .wk-win { color: var(--wk-win); } .wk-loss { color: var(--wk-loss); }

/* a page: what it is about on top, its text on the left, the box on the right */
.wk-top { padding: 30px 0 24px; background: linear-gradient(180deg, color-mix(in srgb, var(--wk-club) 26%, transparent), transparent); }
.wk-top .wk-in { display: flex; align-items: center; gap: 24px; }
.wk-top h1 { font-size: 44px; font-weight: 650; line-height: 1.05; letter-spacing: -.02em; }
.wk-sub { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 20px; margin-top: 9px; font-size: 17px; color: var(--wk-dim); }
.wk-sub .wk-a { color: #e9ecf1; } .wk-sub > span { display: inline-flex; align-items: center; gap: 9px; }
.wk-top .wk-go { margin-left: auto; display: flex; gap: 10px; align-self: flex-start; }
.wk-page { position: relative; }
.wk-ground { position: absolute; inset: 0 0 auto; height: 300px; background: linear-gradient(180deg, color-mix(in srgb, var(--wk-club) 26%, transparent), transparent); pointer-events: none; }
.wk-ground + .wk-in { position: relative; padding-top: 32px; }
.wk-head h1 { font-size: 46px; font-weight: 650; line-height: 1.05; letter-spacing: -.02em; }
.wk-body { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 44px; align-items: start; }
.wk-body.one { grid-template-columns: minmax(0, 1fr); } .wk-body.half { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); }
.wk-main, .wk-side { min-width: 0; display: grid; gap: 34px; align-content: start; }
.wk-sec > h2 { display: flex; align-items: baseline; gap: 12px; margin-bottom: 8px; font-size: 21px; font-weight: 600; letter-spacing: -.005em; }
.wk-sec > h2 small { font: 400 15px/1.4 "Segoe UI", system-ui; color: var(--wk-dim); }
.wk-sec > h2 .wk-a { margin-left: auto; font: 400 15px/1.3 "Segoe UI", system-ui; color: var(--wk-hi); }
.wk-credit { margin-top: 44px; padding-top: 14px; border-top: 1px solid var(--wk-line); font-size: 14px; color: var(--wk-faint); }

/* the box */
.wk-box { border-radius: 14px; overflow: hidden; background: var(--wk-card); }
.wk-art { position: relative; display: grid; place-items: end center; height: 250px; background: radial-gradient(120% 100% at 50% 0%, color-mix(in srgb, var(--wk-club) 70%, #1b212b), #181d25 92%); }
.wk-art.crest { place-items: center; height: 210px; }
.wk-art > img { max-width: 92%; max-height: 236px; object-fit: contain; } .wk-art > img.fill { width: 100%; max-width: none; height: 100%; max-height: none; object-fit: cover; object-position: 50% 25%; }
.wk-art .wk-none { align-self: center; font: 650 84px/1 Bahnschrift, system-ui; color: rgba(255,255,255,.2); }
.wk-kv { padding: 8px 20px 16px; }
.wk-kv > div { display: grid; grid-template-columns: 122px minmax(0, 1fr); gap: 12px; align-items: center; min-height: 40px; border-bottom: 1px solid var(--wk-line); }
.wk-kv > div:last-child { border: 0; } .wk-kv > div > span:first-child { color: var(--wk-dim); font-size: 15px; }
.wk-kv > div > :last-child { justify-self: start; max-width: 100%; }
.wk-box h3 { padding: 14px 20px 4px; font-size: 15px; font-weight: 600; color: var(--wk-dim); border-top: 1px solid var(--wk-line); }
.wk-way { padding: 0 20px 14px; } .wk-way > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; min-height: 38px; } .wk-way small { font-size: 14px; color: var(--wk-dim); white-space: nowrap; }

/* numbers that stand for themselves */
.wk-big { display: flex; flex-wrap: wrap; gap: 12px 46px; } .wk-big > div > b { display: block; font: 600 34px/1.1 Bahnschrift, system-ui; letter-spacing: -.01em; } .wk-big > div > span { color: var(--wk-dim); font-size: 15px; } .wk-big > .gold > b { color: #f3c969; }

/* tables */
.wk-t { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.wk-t th { height: 34px; padding: 0 12px 0 0; text-align: left; font-size: 14px; font-weight: 400; color: var(--wk-faint); white-space: nowrap; border-bottom: 1px solid var(--wk-line); }
.wk-t td { height: 44px; padding: 3px 12px 3px 0; border-bottom: 1px solid var(--wk-line); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 0; width: var(--w, auto); }
.wk-t td.fit, .wk-t th.fit { width: 1px; max-width: none; } .wk-t .r { text-align: right; } .wk-t th:last-child, .wk-t td:last-child { padding-right: 4px; }
.wk-t tr:hover td { background: rgba(255,255,255,.022); } .wk-t tr.me td { background: rgba(255, 211, 122, .055); }
.wk-t .d { color: var(--wk-dim); font-size: 15px; }
.wk-p { display: inline-grid; place-items: center; min-width: 46px; height: 28px; padding: 0 8px; border-radius: 6px; background: rgba(255,255,255,.055); color: #c8d0da; font: 600 15px/1 Bahnschrift, system-ui; }
.wk-p.p1 { background: #e8bb52; color: #241a02; } .wk-p.p2 { background: #c3ccd6; color: #1a2027; } .wk-p.p3 { background: #c98a59; color: #241302; }
.wk-tag { display: inline-block; padding: 1px 7px; border-radius: 5px; border: 1px solid rgba(255,255,255,.14); font-size: 13px; color: var(--wk-dim); } .wk-tag.live { border-color: transparent; background: #d7443b; color: #fff; }
.wk-more { margin-top: 12px; }
.wk-btn { display: inline-flex; align-items: center; gap: 9px; height: 40px; padding: 0 16px; border: 0; border-radius: 9px; background: rgba(255,255,255,.07); font-size: 15.5px; color: #e9ecf1; white-space: nowrap; }
.wk-btn:hover { background: rgba(255,255,255,.12); } .wk-btn.on { background: #e9ecf1; color: #101318; } .wk-btn:disabled { opacity: .35; }
.wk-tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 20px; }
.wk-tabs .gap { flex: 1; }
.wk-f { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 24px 0 14px; } .wk-f h1 { margin-right: 18px; font-size: 32px; font-weight: 650; } .wk-f .gap { flex: 1; }
.wk-pick svg { transform: rotate(90deg); color: var(--wk-dim); margin-right: -4px; }

/* a series in a line */
.wk-s { display: grid; grid-template-columns: minmax(0, 1fr) 74px minmax(0, 1fr); align-items: center; gap: 12px; }
.wk-s > :first-child { justify-self: end; flex-direction: row-reverse; } .wk-s .lose { opacity: .55; }
.wk-sc { display: inline-flex; justify-content: center; gap: 7px; min-width: 62px; height: 30px; padding: 0 10px; align-items: center; border: 0; border-radius: 7px; background: rgba(255,255,255,.06); font: 600 16px/1 Bahnschrift, system-ui; }
button.wk-sc:hover { background: rgba(255,255,255,.14); } .wk-sc i { font-style: normal; color: var(--wk-faint); } .wk-sc.w b:first-of-type, .wk-sc.l b:last-of-type { color: #fff; } .wk-sc.w b:last-of-type, .wk-sc.l b:first-of-type { color: var(--wk-dim); font-weight: 500; } .wk-sc.soon { background: none; color: var(--wk-dim); font-weight: 400; }
.wk-sc.won { box-shadow: inset 3px 0 0 var(--wk-win); } .wk-sc.lost { box-shadow: inset 3px 0 0 var(--wk-loss); }

/* line-ups */
.wk-teams { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 12px; }
.wk-team { padding: 14px 18px 12px; border-radius: 12px; background: var(--wk-card); } .wk-team > .wk-a { font-weight: 600; font-size: 17px; } .wk-team > div { display: grid; gap: 1px; margin-top: 8px; justify-items: start; } .wk-team.first { box-shadow: inset 0 2px 0 #e8bb52; } .wk-team > .wk-h { display: flex; justify-content: space-between; align-items: center; margin: 0; gap: 8px; } .wk-team > .wk-h > .wk-a { font-weight: 600; font-size: 17px; }

/* an event */
.wk-ev { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 40px; align-items: center; }
.wk-champ { display: flex; align-items: center; gap: 20px; padding: 16px 26px 16px 20px; border-radius: 14px; background: rgba(9, 12, 16, .42); } .wk-champ small { display: block; margin-bottom: 1px; font-size: 14px; color: #f3c969; } .wk-champ > div > .wk-a { font-size: 23px; font-weight: 600; } .wk-champ .wk-who { display: flex; flex-wrap: wrap; gap: 2px 16px; margin-top: 4px; }
.wk-facts { display: flex; flex-wrap: wrap; gap: 12px 40px; margin-top: 20px; } .wk-facts > div > span { display: block; font-size: 14px; color: var(--wk-dim); } .wk-facts > div > b, .wk-facts > div > .wk-a { font-weight: 550; font-size: 18px; }

/* the bracket */
.wk-brw { position: relative; }
.wk-brt { display: flex; gap: 8px; position: absolute; right: 0; top: -60px; }
.wk-brs { overflow: auto; margin: 0 -32px; padding: 0 32px 18px; scrollbar-width: thin; cursor: grab; } .wk-stage .wk-brs { margin: 0; padding: 0 0 12px; }
/* a bracket wider than the text goes on to the edge of the window */
@container (min-width: 1464px) { .wk-in.tree .wk-brs:not(.fits) { margin-right: calc((1400px - 100cqw) / 2 - 32px); } }
.wk-brs.drag { cursor: grabbing; user-select: none; } .wk-brs.fits { cursor: default; }
.wk-br { position: relative; }
.wk-br svg { position: absolute; left: 0; top: 0; pointer-events: none; fill: none; stroke: rgba(255,255,255,.2); stroke-width: 1.5; }
.wk-br svg .hi { stroke: #fff; stroke-width: 2; }
.wk-rh { position: absolute; height: 26px; font-size: 14.5px; color: var(--wk-dim); white-space: nowrap; }
.wk-m { position: absolute; display: grid; grid-template-rows: 1fr 1fr; width: 246px; height: 66px; padding: 0; border: 0; border-radius: 8px; background: #1c212a; overflow: hidden; text-align: left; }
.wk-m::after { content: ""; position: absolute; left: 0; right: 0; top: 50%; height: 1px; background: rgba(255,255,255,.07); }
button.wk-m:hover { background: #252b36; } .wk-m.final { box-shadow: 0 0 0 1.5px rgba(232,187,82,.65); } .wk-m.mine { box-shadow: 0 0 0 1.5px rgba(255,211,122,.38); }
.wk-mr { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: 9px; padding: 0 0 0 10px; font-size: 15px; } .wk-mr > span:nth-child(2) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .wk-mr .wk-crest { width: 20px; height: 20px; }
.wk-mr > b { display: grid; place-items: center; width: 34px; height: 100%; font: 600 16px/1 Bahnschrift, system-ui; color: var(--wk-dim); } .wk-mr.w { font-weight: 600; } .wk-mr.w > b { color: #fff; background: rgba(255,255,255,.07); } .wk-mr.l > span { opacity: .55; } .wk-mr.tbd { color: var(--wk-faint); }
.wk-mr > .two { grid-column: 1 / 3; }
.wk-mr.hi { background: rgba(141,180,255,.16); } .wk-mr.hi > span { opacity: 1 !important; }
.wk-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 34px 44px; } .wk-groups h3, .wk-stage > h3 { margin-bottom: 4px; font-size: 18px; font-weight: 600; } .wk-stage + .wk-stage { margin-top: 38px; }
.wk-t .up td:first-child { box-shadow: inset 3px 0 0 var(--wk-win); } .wk-t td:first-child.n { padding-left: 12px; width: 1px; max-width: none; color: var(--wk-dim); }
.wk-rounds { display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 24px 44px; margin-top: 18px; } .wk-rounds h3 { font-size: 15px; font-weight: 400; color: var(--wk-dim); margin-bottom: 4px; } .wk-rounds .wk-s { min-height: 40px; border-bottom: 1px solid var(--wk-line); grid-template-columns: minmax(0, 1fr) 66px minmax(0, 1fr); gap: 8px; }

/* a series with its games */
.wk-vs { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 40px; } .wk-vs > .wk-a { font-size: 30px; font-weight: 600; font-family: Bahnschrift, system-ui; gap: 20px; } .wk-vs > .wk-a:first-child { justify-self: end; flex-direction: row-reverse; } .wk-vs .lose { opacity: .6; } .wk-vs > b { font: 650 66px/1 Bahnschrift, system-ui; letter-spacing: -.01em; white-space: nowrap; } .wk-vs > b i { font-style: normal; color: var(--wk-faint); margin: 0 12px; } .wk-vs > b span.l { color: var(--wk-dim); }
.wk-mid { text-align: center; margin-top: 12px; color: var(--wk-dim); display: flex; justify-content: center; align-items: center; gap: 18px; flex-wrap: wrap; }
.wk-two { display: grid; grid-template-columns: 1fr 1fr; gap: 44px; }
.wk-empty { padding: 90px 0; display: grid; justify-items: center; gap: 14px; text-align: center; color: var(--wk-dim); } .wk-empty b { font-size: 24px; color: #fff; font-weight: 600; }
.wk-tri { display: grid; gap: 7px; padding: 0; margin: 0; list-style: none; } .wk-tri li { padding-left: 18px; position: relative; } .wk-tri li::before { content: ""; position: absolute; left: 2px; top: .62em; width: 5px; height: 5px; border-radius: 50%; background: var(--wk-faint); } .wk-tri li.rec { color: #f3c969; } .wk-tri li.rec::before { background: #f3c969; }

@media (max-width: 1250px) { .wk-in { padding: 0 20px; } .wk-body { grid-template-columns: minmax(0, 1fr) 300px; gap: 28px; } .wk-find { width: 230px; } .wk-bar button { padding: 0 10px; } .wk-top h1 { font-size: 36px; } .wk-art { height: 200px; } .wk-art > img { max-height: 190px; } .wk-kv > div { grid-template-columns: 96px minmax(0, 1fr); } .wk-brs { margin: 0 -20px; padding: 0 20px 18px; } .wk-vs > .wk-a { font-size: 22px; } .wk-vs > b { font-size: 48px; } .wk-two { gap: 26px; } .wk-body.half { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } }
/* what the browser puts round the selected thing, close to a name */
.bb-win .wk-a.rlc-gp-focus { outline-offset: 4px; }
`;
if (typeof ctx === "object" && ctx) ctx.profilesSiteStyle = module.exports;
