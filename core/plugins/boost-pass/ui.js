"use strict";

/**
 * The Boost Pass (window): the row of levels under the car, what the one that is looked at brings, claiming, the missions
 * and the ten themes. One page for every menu: the menu inside Rocket League, the one in its own window, the classic one.
 * Our own decals turn on a car of their own (show.js) where Rocket League does not show the real one.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const L = (/** @type {any} */ de, /** @type {any} */ en) => ({ de, en });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const TAB = "boost-pass.main";
  const G = /** @type {any} */ (typeof RLC !== "undefined" ? RLC : {});
  const cp = () => G.carPresets || null;
  const IC = () => G.itemCards || null;
  const show = () => G.passDecals || null;
  const cash = (/** @type {number} */ n) => ctx.ui.money(n, { full: true });

  const GRADE = {
    uncommon: L("Ungewöhnlich", "Uncommon"), rare: L("Selten", "Rare"), "very-rare": L("Sehr selten", "Very rare"), import: L("Import", "Import"), exotic: L("Exotisch", "Exotic"), "black-market": L("Schwarzmarkt", "Black market"),
    static: L("Von BoostHub", "By BoostHub"), animated: L("Von BoostHub, animiert", "By BoostHub, animated"),
  };
  const COLOR = { uncommon: "#6cb7e6", rare: "#4d7dff", "very-rare": "#9a63ff", import: "#ea4a48", exotic: "#f2a81d", "black-market": "#ff2fc8", animated: "#ff7a1f", static: "#28d3b4", money: "#5fd38d" };
  const DROP = { uncommon: L("Ungewöhnlicher Drop", "Uncommon Drop"), rare: L("Seltener Drop", "Rare Drop"), "very-rare": L("Sehr seltener Drop", "Very Rare Drop"), import: L("Import-Drop", "Import Drop"), exotic: L("Exotischer Drop", "Exotic Drop"), "black-market": L("Schwarzmarkt-Drop", "Black Market Drop") };
  const WHY = { gone: L("Das ist schon abgeholt", "That is claimed already"), money: L("Dafür reicht das Geld nicht", "Not enough money for this"), price: L("Der Preis hat sich geändert", "The price has changed"), twice: L("Der Pass gehört dir schon", "The pass is yours already"), list: L("Die Item-Liste von Rocket League fehlt noch. Starte Rocket League einmal aus BoostHub.", "Rocket League's item list is not there yet. Start Rocket League from BoostHub once.") };
  const PART = { series: L("Serie", "Series"), match: L("Match", "Match"), win: L("Sieg", "Win"), ranked: L("Ranked", "Ranked"), first: L("Erster Sieg des Tages", "First win of the day"), title: L("Titel", "Title"), goal: L("Wochenziel", "Weekly goal"), sim: L("Simulierte Serie", "Simulated series"), streak: L("Siegesserie", "Win streak"), wind: L("Rückenwind", "Tailwind"), premium: L("Pass-Bonus", "Pass bonus") };
  const M = {
    "series-play": L("Spiele {of} Serien in Rocket League", "Play {of} series in Rocket League"), "series-win": L("Gewinne {of} Serien in Rocket League", "Win {of} series in Rocket League"), "series-sweep": L("Gewinne Serien ohne ein verlorenes Spiel: {of}", "Win series without losing a game: {of}"),
    "ranked-play": L("Spiele {of} Ranked-Matches in Rocket League", "Play {of} ranked matches in Rocket League"), "ranked-win": L("Gewinne {of} Ranked-Matches in Rocket League", "Win {of} ranked matches in Rocket League"), "ranked-1v1": L("Spiele {of} 1v1-Ranked-Matches in Rocket League", "Play {of} 1v1 ranked matches in Rocket League"), "ranked-2v2": L("Spiele {of} 2v2-Ranked-Matches in Rocket League", "Play {of} 2v2 ranked matches in Rocket League"), "ranked-3v3": L("Spiele {of} 3v3-Ranked-Matches in Rocket League", "Play {of} 3v3 ranked matches in Rocket League"),
    streak: L("Gewinne {of} Mal hintereinander", "Win {of} times in a row"), "any-win": L("Gewinne {of} Mal, egal wo", "Win {of} times, anywhere"), training: L("Wochenziele im Training: {of}", "Weekly goals in training: {of}"), days: L("Gewinne an {of} Tagen", "Win on {of} days"),
    "s-series": L("Gewinne {of} Serien", "Win {of} series"), "s-ranked": L("Gewinne {of} Ranked-Matches in Rocket League", "Win {of} ranked matches in Rocket League"), "s-title": L("Hol einen Titel", "Win a title"), "s-streak": L("Gewinne {of} Mal hintereinander", "Win {of} times in a row"), "s-weekly": L("Schaffe {of} Wochenmissionen", "Finish {of} weekly missions"), "s-wins": L("Gewinne {of} Mal, egal wo", "Win {of} times, anywhere"),
  };
  const missionText = (/** @type {any} */ m) => t(/** @type {any} */ (M)[m.id] || L("Mission", "Mission"), { of: m.of });
  const slotName = (/** @type {string} */ slot) => (cp() ? cp().slotLabel(slot) : slot);
  const listOf = (/** @type {string} */ slot) => (slot === "accent" ? "finish" : slot);
  const nameOf = (/** @type {any} */ x) =>
    x.kind === "money" ? cash(x.money) : x.kind === "drop" ? t(/** @type {any} */ (DROP)[x.grade] || DROP.rare) : x.kind === "season" ? t(L("{theme}-Drop", "{theme} Drop"), { theme: t(themeOf(x.theme).title) }) : x.kind === "decal" ? x.name : (x.id && cp() && cp().itemName(listOf(x.slot), x.id)) || x.name || slotName(x.slot);
  const whatOf = (/** @type {any} */ x) =>
    x.kind === "money" ? t(L("Karrieregeld", "Career money")) : x.kind === "season" ? t(x.grade === "animated" ? L("Nur animierte Aufkleber dieses Themas", "Only animated decals of this theme") : L("Nur stehende Aufkleber dieses Themas", "Only still decals of this theme")) : x.kind === "drop" ? t(L("Ein Item aus Rocket League", "An item from Rocket League")) : x.kind === "decal" ? t(x.anim ? L("Animierter Aufkleber", "Animated decal") : L("Aufkleber", "Decal")) : slotName(x.slot);
  const gradeOf = (/** @type {any} */ x) => (x.kind === "money" ? "money" : x.grade || "uncommon");
  const colour = (/** @type {any} */ x) => /** @type {any} */ (COLOR)[gradeOf(x)] || COLOR.uncommon;

  /**
   * One build, three designs (look()): the classic hub, Standard and Broadcast (plugins/ingame). Each has its own surfaces,
   * type and order; what is the same is the calm: dark tiles, the item's picture, the grade as a thin line. No colour
   * behind the pictures, one filled button at a time, and nothing that beats or glows.
   */
  const CSS = `
.bpa { --ac: var(--coral, #ff8266); --pan: var(--glass); --ln: var(--edge); --ln2: var(--edge-2); --dm: var(--dim); --rd: 9px; --tile: rgba(17, 25, 38, .8); --num: inherit; height: 100%; min-height: 540px; }
.bpa.broadcast { --rd: 10px; --tile: rgba(12, 14, 19, .84); --num: "BH-Mono", monospace; }
.bpa.classic { --ac: var(--rlc-gold); --pan: var(--rlc-surface); --ln: var(--rlc-line); --ln2: var(--rlc-line); --dm: var(--rlc-text-dim); --rd: 14px; --tile: rgba(16, 19, 26, .92); }
.bpa h2, .bpa h3, .bpa p { margin: 0; } .bpa b { font-weight: 600; }
.bpa-pan { padding: 22px 24px; border-radius: var(--rd); background: var(--pan); border: 1px solid var(--ln); }
.bpa-num { font-family: var(--num); font-variant-numeric: tabular-nums; }
.bpa-dim { color: var(--dm); }

.bpa-pass { display: grid; grid-template-rows: minmax(0, 1fr) auto; gap: 10px; }
.bpa-top { position: relative; min-height: 0; display: grid; grid-template-columns: 400px minmax(0, 1fr) 380px; gap: 24px; }
.bpa-l, .bpa-r { position: relative; z-index: 2; min-height: 0; display: flex; flex-direction: column; gap: 12px; } .bpa-r { justify-content: flex-end; } .bpa-l > *, .bpa-r > * { flex-shrink: 0; }
.bpa-when { display: flex; justify-content: space-between; font-size: 17px; color: var(--dm); }
.bpa-lvl { display: flex; align-items: baseline; gap: 12px; margin: 10px 0 14px; } .bpa-lvl b { font-size: 92px; line-height: .86; font-weight: 400; letter-spacing: -.02em; font-variant-numeric: tabular-nums; } .bpa-lvl span { font-size: 21px; color: var(--dm); }
.bpa-bar { position: relative; display: block; height: 4px; border-radius: 4px; overflow: hidden; background: rgba(255, 255, 255, .13); } .bpa-bar > i { position: absolute; inset: 0 auto 0 0; border-radius: inherit; background: var(--ac); transition: width .9s cubic-bezier(.2, .8, .2, 1); }
.bpa-xp { display: flex; justify-content: space-between; margin-top: 9px; font-size: 17px; color: var(--dm); }
.bpa-facts { display: grid; gap: 7px; margin-top: 16px; padding-top: 15px; border-top: 1px solid var(--ln2); font-size: 17px; } .bpa-facts > div { display: flex; justify-content: space-between; gap: 14px; } .bpa-facts span { color: var(--dm); }

.bpa-b { width: 100%; min-height: 56px; display: flex !important; align-items: center; justify-content: space-between; gap: 14px; padding: 0 20px !important; border-radius: var(--rd) !important; font: inherit; font-size: 20px !important; font-weight: 600 !important; text-align: left; cursor: pointer; color: inherit; background: var(--pan) !important; border: 1px solid var(--ln) !important; transition: border-color .15s, background .15s; } .bpa-b small { font-size: 18px; font-weight: 600; color: var(--dm); }
.bpa-b.main { color: #241008 !important; background: var(--cta) !important; border-color: transparent !important; } .bpa-b.main small { color: inherit; opacity: .75; } .standard .bpa-b { text-transform: uppercase; }
.broadcast .bpa-b { min-height: 54px; font-family: "BH-Grotesk", sans-serif; font-size: 18.5px !important; } .broadcast .bpa-b.main { color: #181003 !important; }
.classic .bpa-b { min-height: 50px; font-size: 16.5px !important; background: rgba(255, 255, 255, .05) !important; } .classic .bpa-b.main { color: #17130a !important; background: linear-gradient(180deg, #f3cd72, #d9a943) !important; }
.bpa-b:is(:hover, :focus-visible, .rlc-gp-focus, .gp-focus) { border-color: var(--ac) !important; outline: 1px solid var(--ac); outline-offset: 0; } .bpa-b.main:is(:hover, :focus-visible, .rlc-gp-focus, .gp-focus) { border-color: #fff !important; outline-color: #fff; }

.bpa-hero { position: absolute; z-index: 1; left: 300px; right: 280px; top: -40px; bottom: -30px; pointer-events: none; display: grid; place-items: center; } .bpa-hero > * { grid-area: 1 / 1; min-width: 0; min-height: 0; }
.bpa-stage { position: relative; width: 100%; height: 100%; opacity: 0; transition: opacity .3s; } .bpa-stage.on.there { opacity: 1; } .bpa-stage canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.bpa-pic { width: 290px; height: 290px; animation: bpa-in .3s cubic-bezier(.2, .8, .2, 1) both; } .bpa-pic .ic-pic { filter: drop-shadow(0 26px 26px rgba(0, 0, 0, .6)); -webkit-mask: linear-gradient(90deg, transparent, #000 9%, #000 91%, transparent), linear-gradient(transparent, #000 9%, #000 91%, transparent); -webkit-mask-composite: source-in; mask: linear-gradient(90deg, transparent, #000 9%, #000 91%, transparent), linear-gradient(transparent, #000 9%, #000 91%, transparent); mask-composite: intersect; }
@keyframes bpa-in { from { opacity: 0; transform: translateY(10px); } } :is(html.rlc-lite, .lite) :is(.bpa-pic, .bpa-sum1, .bpa-some) { animation: none; }
.bpa-sum1 { font-size: 104px; line-height: 1; font-weight: 400; letter-spacing: -.02em; font-variant-numeric: tabular-nums; animation: bpa-in .3s both; } .broadcast .bpa-sum1 { font: 700 76px/1 "BH-Unbounded", sans-serif; } .classic .bpa-sum1 { font-size: 80px; font-weight: 700; }
.bpa-some { display: grid; grid-template-columns: repeat(3, 138px); gap: 22px 30px; animation: bpa-in .3s both; } .bpa-some > * { height: 118px; } .bpa-some.cars { grid-template-columns: repeat(2, 250px); gap: 8px 20px; } .bpa-some.cars > * { height: 160px; }

.bpa-now { --line: color-mix(in srgb, var(--ic) 78%, #fff); } .bpa-now .bpa-g { display: flex; justify-content: space-between; font-size: 17px; color: var(--dm); } .bpa-now .bpa-g em { font-style: normal; color: var(--line); } .bpa-now h3 { margin: 10px 0 4px; font-size: 31px; line-height: 1.1; font-weight: 500; overflow-wrap: anywhere; } .bpa-now p { font-size: 17px; line-height: 1.42; color: var(--dm); } .bpa-now .bpa-st { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--ln2); color: inherit; }
.standard .bpa-now h3 { text-transform: uppercase; } .broadcast .bpa-now h3 { font-family: "BH-Grotesk", sans-serif; font-weight: 700; font-size: 29px; } .classic .bpa-now h3 { font-size: 27px; font-weight: 700; }

.bpa-row { position: relative; display: flex; overflow: auto hidden; padding: 8px 0 10px; scrollbar-width: none; -webkit-mask-image: linear-gradient(90deg, transparent, #000 26px, #000 calc(100% - 26px), transparent); mask-image: linear-gradient(90deg, transparent, #000 26px, #000 calc(100% - 26px), transparent); } .bpa-row::-webkit-scrollbar { display: none; }
.bpa-it { position: relative; flex: 0 0 166px; padding: 14px 5px 0; } .bpa-it.wide { flex-basis: 226px; } .bpa-it::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 2px; background: rgba(255, 255, 255, .14); } .bpa-it::after { content: ""; position: absolute; left: 0; top: 0; height: 2px; width: var(--w, 0%); background: var(--ac); } .bpa-it:first-child { margin-left: 22px; } .bpa-it:last-child { margin-right: 22px; }
.bpa-t { position: relative; display: block !important; width: 100%; height: 206px; padding: 11px 13px 13px !important; overflow: hidden; border-radius: var(--rd) !important; font: inherit; color: inherit; text-align: left; cursor: pointer; background: var(--tile) !important; border: 1px solid var(--ln2) !important; transition: border-color .15s, background .15s; }
.bpa-t::after { content: ""; position: absolute; left: 13px; bottom: 0; width: 34px; height: 2px; background: var(--ic); }
.bpa-t .n { position: absolute; left: 13px; right: 13px; top: 11px; display: flex; align-items: center; gap: 9px; height: 20px; font-size: 16px; color: var(--dm); } .bpa-t .n > b { color: var(--text, inherit); font-family: var(--num); } .bpa-t .n > svg { margin-left: auto; } .bpa-t .n > .go { margin-left: auto; font-weight: 600; color: var(--ac); }
/* (a place of its own: as a row of the button it had no height in the hub's Chromium, only in newer ones) */
.bpa-t .a { position: absolute; left: 17px; right: 17px; top: 14px; bottom: 60px; display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); place-items: center; } .bpa-t .n ~ .a { top: 38px; } .bpa-t .a > * { width: 100%; height: 100%; min-height: 0; } .bpa-t .a .ic-pic { filter: none; } .bpa-t .a > .bpa-cash { width: auto; height: auto; font-size: 27px; font-weight: 500; font-variant-numeric: tabular-nums; } .broadcast .bpa-t .a > .bpa-cash { font: 700 21px "BH-Unbounded", sans-serif; } .bpa-t .four { display: grid; grid-template: 1fr 1fr / 1fr 1fr; gap: 4px 10px; opacity: .8; } .bpa-t .four > * { min-width: 0; min-height: 0; }
.bpa-t .s { position: absolute; left: 13px; right: 13px; bottom: 13px; } .bpa-t .s > * { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .bpa-t .s b { font-size: 16.5px; line-height: 1.25; } .bpa-t .s small { font-size: 16px; color: var(--dm); }
.bpa-t.dim .a { opacity: .36; } .bpa-t.off .a { opacity: .62; } .bpa-t.dim .s b { color: var(--dm); }
.bpa-t:hover { background: color-mix(in srgb, var(--tile), #fff 6%) !important; } .bpa-t:is(.on, :focus-visible, .rlc-gp-focus, .gp-focus) { border-color: var(--ac) !important; outline: 1px solid var(--ac); outline-offset: 0; box-shadow: none !important; }

.broadcast .bpa-l { gap: 22px; } .broadcast .bpa-l .bpa-pan { padding: 2px 0 2px 22px; border: 0; border-left: 2px solid var(--ac); border-radius: 0; background: none; } .broadcast .bpa-lvl b { font: 700 96px/.9 "BH-Unbounded", sans-serif; letter-spacing: -.05em; } .broadcast :is(.bpa-when, .bpa-lvl span, .bpa-xp) { font-family: "BH-Mono", monospace; font-size: 16px; } .broadcast .bpa-top { grid-template-columns: 360px minmax(0, 1fr) 380px; } .broadcast .bpa-it { padding: 14px 4px 0; }

.classic.bpa-pass { gap: 18px; height: max(540px, calc(100vh - 452px)); } .classic .bpa-top { grid-template-columns: 330px minmax(0, 1fr) 330px; padding: 24px 28px; border-radius: 20px; border: 1px solid var(--ln); background: linear-gradient(180deg, #161a22, #0e1117); overflow: hidden; } .classic .bpa-top .bpa-pan { padding: 0; border: 0; background: none; } .classic .bpa-hero { left: 330px; right: 330px; top: 0; bottom: 0; } .classic .bpa-pic { width: 230px; height: 230px; } .classic .bpa-l { justify-content: space-between; } .classic :is(.bpa-when, .bpa-xp, .bpa-facts, .bpa-now p, .bpa-now .bpa-g) { font-size: 15px; } .classic .bpa-facts { margin-top: 12px; padding-top: 11px; gap: 5px; } .classic .bpa-lvl { margin: 8px 0 12px; } .classic .bpa-lvl b { font-size: 68px; font-weight: 700; } .classic .bpa-lvl span { font-size: 17px; } .classic .bpa-t { height: 188px; } .classic .bpa-t .s b { font-size: 15px; } .classic .bpa-t .s small { font-size: 13px; } .classic .bpa-some { grid-template-columns: repeat(3, 110px); gap: 14px 24px; } .classic .bpa-some > * { height: 92px; } .classic .bpa-some.cars { grid-template-columns: repeat(2, 210px); } .classic .bpa-some.cars > * { height: 130px; }

.bpa-crate { display: block; width: 100%; height: 100%; }
.bpa-box { display: grid; justify-items: center; align-content: center; gap: 0; animation: bpa-in .3s both; } .bpa-box > .bpa-crate { width: min(330px, 34vh); height: min(330px, 34vh); margin: 0 0 14px; filter: drop-shadow(0 30px 28px rgba(0, 0, 0, .5)); } .bpa-box > div { display: grid; grid-template-columns: repeat(5, 104px); gap: 6px; } .bpa-box > div > span { height: 58px; padding: 3px; border-radius: 6px; background: var(--tile); } .bpa-box > div > .have { opacity: .38; } .bpa-box .ic-pic { filter: none; } .classic .bpa-hero:has(.bpa-box) { top: 0; bottom: 0; } .classic.bpa-pass .bpa-box > .bpa-crate { width: min(210px, 21vh); height: min(210px, 21vh); margin-bottom: 8px; } .classic.bpa-pass .bpa-box > div { grid-template-columns: repeat(5, 84px); } .classic.bpa-pass .bpa-box > div > span { height: 44px; }
.bpa-two { position: absolute; z-index: 3; right: 0; top: 0; display: grid; gap: 8px; width: 168px; } .bpa-two .bpa-t { height: 158px; }
.bpa-mis { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 40px; align-items: start; overflow: hidden auto; } .bpa .bpa-h { margin: 0 0 12px; font-size: 21px; font-weight: 500; } .standard .bpa-h { text-transform: uppercase; } .broadcast .bpa-h { font: 700 19px "BH-Grotesk", sans-serif; } .classic .bpa-h { font-size: 18px; font-weight: 650; } * + .bpa-h { margin-top: 22px !important; } .classic * + .bpa-h { margin-top: 30px !important; }
.bpa-list { border-radius: var(--rd); background: var(--pan); border: 1px solid var(--ln); } .bpa-m { display: grid; grid-template-columns: minmax(0, 1fr) 76px 92px 116px; gap: 4px 18px; align-items: center; min-height: 64px; padding: 6px 14px 8px 22px; } .bpa-m + .bpa-m { border-top: 1px solid var(--ln2); } .bpa-m b { font-size: 19.5px; font-weight: 500; } .bpa-m .bpa-num { text-align: right; font-size: 17px; color: var(--dm); } .bpa-m .x { color: inherit; } .bpa-m .bpa-bar { grid-column: 1; height: 3px; } .bpa-m.done { opacity: .55; } .classic .bpa-m { min-height: 66px; } .classic .bpa-m b { font-size: 16.5px; } .classic .bpa-m .bpa-num { font-size: 15px; } .bpa-m > :is(.bpa-num, .bpa-re) { grid-row: 1 / 3; }
.bpa-m > .bpa-num:nth-of-type(1) { grid-column: 2; } .bpa-m > .x { grid-column: 3; } .bpa-m > .bpa-re { grid-column: 4; }
.bpa-re { justify-self: end; padding: 7px 15px !important; border-radius: calc(var(--rd) - 2px) !important; font: inherit; font-size: 16px !important; color: inherit; cursor: pointer; background: transparent !important; border: 1px solid var(--ln) !important; } .bpa-re:is(:focus-visible, .rlc-gp-focus, .gp-focus, :hover) { border-color: var(--ac) !important; outline: 1px solid var(--ac); } .classic .bpa-re { font-size: 14px !important; }
.bpa-how { display: grid; margin: 0; padding: 4px 22px; list-style: none; font-size: 17.5px; } .bpa-how li { display: flex; justify-content: space-between; gap: 18px; padding: 9px 0; } .bpa-how li + li { border-top: 1px solid var(--ln2); } .bpa-how span { color: var(--dm); } .bpa-how b { font-weight: 500; font-variant-numeric: tabular-nums; } .classic .bpa-how { font-size: 15px; } .bpa .bpa-note { margin-top: 14px; font-size: 16px; line-height: 1.5; color: var(--dm); } .classic .bpa-note { font-size: 14px; }

.bpa-col { display: grid; grid-template-columns: 290px minmax(0, 1fr); gap: 26px; } .bpa-ths { display: grid; gap: 2px; align-content: start; } .bpa-th { position: relative; display: flex !important; justify-content: space-between; align-items: center; width: 100%; min-height: 56px; padding: 0 16px 0 20px !important; border-radius: calc(var(--rd) - 2px) !important; font: inherit; font-size: 20px !important; font-weight: 500 !important; text-align: left; color: var(--dm); cursor: pointer; background: transparent !important; border: 1px solid transparent !important; } .bpa-th::before { content: ""; position: absolute; left: 6px; top: 17px; bottom: 17px; width: 3px; border-radius: 3px; background: var(--th); opacity: .5; } .bpa-th small { font-size: 16px; font-family: var(--num); font-variant-numeric: tabular-nums; }
.bpa-th.on { color: var(--text, #f3f3f5); background: var(--pan) !important; border-color: var(--ln) !important; } .bpa-th.on::before { opacity: 1; } .bpa-th:is(:focus-visible, .rlc-gp-focus, .gp-focus, :hover) { color: var(--text, #f3f3f5); border-color: var(--ac) !important; } .classic .bpa-th { min-height: 46px; font-size: 16px !important; } .classic .bpa-th::before { top: 13px; bottom: 13px; }
.bpa-see { min-height: 0; display: grid; grid-template-rows: minmax(230px, 1fr) auto; gap: 8px; } .bpa-in { position: relative; min-height: 0; } .bpa-in .bpa-hero { inset: -20px 0 0; } .bpa-cap { position: absolute; z-index: 2; left: 4px; top: 0; } .bpa .bpa-cap h3 { font-size: 34px; line-height: 1.1; font-weight: 500; } .standard .bpa-cap h3 { text-transform: uppercase; } .broadcast .bpa-cap h3 { font: 700 30px/1.15 "BH-Unbounded", sans-serif; letter-spacing: -.02em; } .classic .bpa-cap h3 { font-size: 28px; font-weight: 700; } .bpa-cap p { margin-top: 5px !important; font-size: 17px; color: var(--dm); } .classic .bpa-cap p { font-size: 15px; }
.bpa-set { display: grid; grid-template-columns: repeat(10, minmax(0, 1fr)); gap: 8px; } .bpa-set .bpa-t { height: 122px; padding: 6px 9px 9px !important; } .bpa-set .bpa-t .a { left: 9px; right: 9px; top: 7px; bottom: 33px; } .bpa-set .bpa-t .s { left: 9px; right: 9px; bottom: 9px; } .bpa-set .bpa-t .s b { font-size: 16px; line-height: 1.08; letter-spacing: -.02em; white-space: normal; } .bpa-set .bpa-t::after { left: 9px; width: 22px; } .bpa-set .bpa-t > svg { position: absolute; right: 8px; top: 8px; color: var(--ac); } .classic.bpa-col { height: max(540px, calc(100vh - 452px)); min-height: 0; } .classic .bpa-set .bpa-t { height: 108px; } .classic .bpa-set .bpa-t .s b { font-size: 12.5px; }
.bpa.bpa-got { height: auto; min-height: 0; display: grid; grid-template-columns: repeat(auto-fill, 176px); justify-content: center; gap: 12px; } .bpa-got .bpa-t { height: 196px; }
.bpa-tabs { margin-bottom: 16px; } #ig-backdrop.bpa-mine .ig-bd-car { opacity: 0 !important; }
@media (max-width: 1500px) { .bpa-top { grid-template-columns: 340px minmax(0, 1fr) 320px !important; } .bpa-hero { left: 240px; right: 220px; } .bpa-set { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
`;
  ctx.ui.addStyle(CSS);
  if (ctx.ingame && ctx.ingame.addStyle) ctx.ingame.addStyle(CSS);

  // ------------------------------------------------------------------ data

  /** @type {any} */ let v = null;
  /** the level and the decal that are looked at; the page's part, the theme of the collection */
  let at = 0, part = "pass", theme = "", key = "";
  /** the XP the page showed last: the bar runs from there */
  let seen = /** @type {any} */ (null);
  const names = async () => void (cp() && (await cp().catalogue().catch(() => null)));
  async function load() {
    const [next] = await Promise.all([ctx.invoke("view"), names()]);
    if (!v || v.n !== next.n) (at = 0), (theme = ""), (key = "");
    v = next;
    if (!at) at = (v.levels.find((/** @type {any} */ x) => x.state === "open") || v.levels[Math.min(v.level, v.levels.length - 1)]).level;
    if (!theme) theme = v.theme.id;
    return v;
  }
  const themeOf = (/** @type {string} */ id) => v.collection.find((/** @type {any} */ c) => c.id === id) || v.collection[0];
  /** is Rocket League itself behind the menu? Then the real car wears it */
  const real = () => document.documentElement.classList.contains("rlc-ingame") && !document.getElementById("ig-backdrop");
  /** a goal explosion goes off, a boost burns, a trail runs (ingame/ui/p-garage.js, demo), where the menu can do that */
  const demo = (/** @type {any} */ x) => G.ingame && G.ingame.demo && G.ingame.demo(x);
  const tryOn = (/** @type {any} */ x) => G.ingame && G.ingame.tryOn && G.ingame.tryOn(x);

  /** which of the three designs this is drawn in */
  const look = () => (!document.documentElement.classList.contains("rlc-ingame") ? "classic" : getComputedStyle(document.documentElement).getPropertyValue("--gold-edge").trim() ? "broadcast" : "standard");

  // ------------------------------------------------------------------ pictures

  /** a decal's small picture, there as soon as it is drawn */
  function thumb(/** @type {string} */ k) {
    const el = h("i", { class: "ic-pic" });
    if (show()) show().thumb(k).then((/** @type {any} */ url) => url && (el.style.backgroundImage = `url("${url}")`), () => null);
    return el;
  }
  const picture = (/** @type {any} */ x) => (x.id && IC() ? IC().item(x.slot, x.id) : ctx.icon("car", 48));
  /** what can be in one of Rocket League's drops: a few real ones of the grade */
  const inside = (/** @type {any} */ x, /** @type {number} */ max) => (v.samples[x.grade] || []).slice(0, max).map(picture);
  /** a season's own drop (crates.js) */
  const crate = (/** @type {any} */ x) => /** @type {any} */ (ctx).passCrate(x.theme, x.grade, themeOf(x.theme).colours[0]);
  const holds = (/** @type {any} */ x) => themeOf(x.theme).decals.filter((/** @type {any} */ d) => d.anim === (x.grade === "animated"));
  const art = (/** @type {any} */ x) =>
    x.kind === "money" ? h("span", { class: "bpa-cash" }, cash(x.money)) : x.kind === "decal" ? thumb(x.key) : x.kind === "season" ? crate(x) : x.kind === "drop" ? h("span", { class: "four" }, inside(x, 4)) : picture(x);
  /** a tile: the number and how it stands, the picture, the name. o: { key, on, first, head, run, onPick } */
  const cardOf = (/** @type {any} */ x, /** @type {any} */ o) =>
    h("button", { class: ["bpa-t", o.on && "on", o.cls], style: { "--ic": colour(x) }, "data-focus-key": o.key, "data-focus-default": o.first ? "1" : null, onclick: o.run || null, onfocus: o.onPick || null },
      o.head ? h("span", { class: "n" }, o.head) : null, h("span", { class: "a" }, art(x)),
      h("span", { class: "s" }, h("b", null, x.kind === "money" ? whatOf(x) : nameOf(x)), o.bare ? null : h("small", null, x.kind === "money" ? "\u00a0" : x.kind === "season" ? t(x.grade === "animated" ? L("Animiert", "Animated") : L("Stehend", "Still")) : x.kind === "drop" ? t(L("Ein Item daraus", "One of these")) : whatOf(x))));

  /** the big picture in the middle: our decals on a car that turns, everything else as big as it gets */
  const large = (/** @type {any} */ x) => (x.kind === "money" ? h("div", { class: "bpa-sum1" }, cash(x.money)) : x.kind === "season" ? h("div", { class: "bpa-box" }, crate(x), part === "themes" ? null : h("div", null, holds(x).map((/** @type {any} */ d) => h("span", { class: d.have && "have", title: d.name }, thumb(d.key))))) : x.kind === "drop" ? h("div", { class: "bpa-some" }, inside(x, 6)) : h("div", { class: "bpa-pic" }, art(x)));
  /** @type {any} */ let stage = null;
  const stageBox = h("div", { class: "bpa-stage" });
  let heroFor = "";
  function hero(/** @type {HTMLElement} */ box, /** @type {any} */ x) {
    const now = JSON.stringify([x.kind, x.key, x.slot, x.id, x.grade, x.money, x.theme]);
    const same = heroFor === now && box.childNodes.length > 1;
    heroFor = now;
    mine();
    if (real()) {
      // the car behind the menu wears it; what cannot be worn is a picture
      box.replaceChildren();
      if (x.kind !== "item" || !x.id) demo(null);
      if (x.kind === "decal") return void ctx.invoke("peek", { key: x.key, body: driven() }).then((/** @type {any} */ r) => r && heroFor === now && tryOn({ slot: "decal", id: 0, bodies: [], wrap: r.id, body: driven() }));
      ctx.invoke("peek", null).catch(() => null);
      if (x.kind === "item" && x.id) return tryOn({ slot: x.slot, id: x.id, bodies: x.bodies || [] }), void demo({ slot: x.slot, id: x.id });
      tryOn(null);
      return void box.append(large(x));
    }
    if (same) return;
    const wants = x.kind === "decal" && show();
    if (wants && (!stage || !stage.on())) stage = show().stage(stageBox);
    stageBox.classList.toggle("on", !!wants);
    if (wants) stage.tint(((v.collection.find((/** @type {any} */ c) => c.decals.some((/** @type {any} */ d) => d.key === x.key)) || v.theme).colours || [])[0] || "#8892a6");
    box.replaceChildren(stageBox);
    if (wants) {
      const flat = () => heroFor === now && !stageBox.classList.contains("there") && box.append(h("div", { class: "bpa-pic", style: { "--ic": colour(x) } }, thumb(x.key)));
      if (stage.ok) stage.show(x.key, driven()).then((/** @type {boolean} */ ok) => ok || stage.show(x.key, show().OCTANE)).then((/** @type {boolean} */ ok) => ok || flat());
      else flat();
    } else box.append(large(x));
  }
  /** the car of the active preset, else an Octane: our decals are shown on what somebody drives */
  let car = 23;
  const driven = () => car;
  const findCar = () =>
    cp() && G.invoke("car-presets", "state").then((/** @type {any} */ s) => {
      const p = s && s.data && (s.data.presets[s.data.active] || s.data.presets[0]);
      const b = (p && p.items && p.items.body && p.items.body.id) || (s && s.drivenBody) || 23;
      car = b > 0 && show() && show().fits(b) ? b : 23;
    }, () => null);
  /** the menu's own car makes room while the page is open, and comes back when it is gone */
  let watch = 0;
  function mine() {
    const backdrop = document.getElementById("ig-backdrop");
    if (backdrop) backdrop.classList.add("bpa-mine");
    if (!watch) watch = Number(setInterval(() => {
      if (document.querySelector(".bpa, .bpa-col, .bpa-mis")) return;
      clearInterval(watch);
      watch = 0;
      leave();
    }, 250));
  }
  function leave() {
    heroFor = "";
    const backdrop = document.getElementById("ig-backdrop");
    if (backdrop) backdrop.classList.remove("bpa-mine");
    if (real()) demo(null);
    ctx.invoke("peek", null).catch(() => null);
  }

  /** one of our decals that is no part of the pass (plugin season-rewards), shown and put on the same way */
  let looks = 0;
  G.boostPass = {
    /** the car our decals are shown on */
    car: async () => (await findCar(), driven()),
    /** on the real car behind the menu, before it is theirs; "" their own look again */
    look: async (/** @type {string} */ k) => {
      const mine = ++looks;
      if (k) await findCar();
      if (mine !== looks) return;
      const r = await ctx.invoke("peek", k ? { key: k, body: driven() } : null).catch(() => null);
      if (mine === looks) tryOn(r ? { slot: "decal", id: 0, bodies: [], wrap: r.id, body: driven() } : null);
    },
    /** on the active preset */
    wear: (/** @type {string} */ k, /** @type {string} */ name) => wear({ kind: "decal", key: k, name }),
    /** the name of the one the active preset wears, "" none of ours */
    worn: async () => {
      const [s, d] = await Promise.all([G.invoke("car-presets", "state"), G.invoke("car-presets", "decals", null)]).catch(() => []);
      const p = s && s.data && (s.data.presets[s.data.active] || s.data.presets[0]), id = String((p && p.wrap && p.wrap.blue) || "");
      const f = id && d && (d.families || []).find((/** @type {any} */ x) => id.startsWith(x.pre));
      return f ? f.name : "";
    },
    /** off the active preset again */
    off: async () => {
      const own = cp() && cp().own, s = await G.invoke("car-presets", "state").catch(() => null);
      const p = s && s.data && (s.data.presets[s.data.active] || s.data.presets[0]);
      if (!p || !own) return;
      own.setWrap(p, "blue", "");
      await G.invoke("car-presets", "save", { active: s.data.active, presets: s.data.presets });
      own.load();
    },
  };

  // ------------------------------------------------------------------ taking what is there

  let busy = false;
  const once = async (/** @type {() => Promise<any>} */ fn) => {
    if (busy) return;
    busy = true;
    try {
      await fn();
    } catch (e) {
      ctx.ui.toast(/** @type {any} */ (e).message || String(e), "error");
    } finally {
      busy = false;
    }
  };
  const reelOf = (/** @type {any} */ x) => ({ name: nameOf(x), grade: x.grade, gradeName: t(/** @type {any} */ (GRADE)[x.grade] || GRADE.rare), type: whatOf(x), art: () => (x.kind === "item" ? picture(x) : h("i", { style: { display: "block", width: "100%", height: "100%" } }, thumb(x.key))) });
  /** what deserves a moment of its own: cars, our decals, what is exotic or better */
  const big = (/** @type {any} */ x) => x.from === "season" || (x.kind === "decal" && x.anim) || (x.kind === "item" && (x.slot === "body" || ["exotic", "black-market"].includes(x.grade)));
  /** @param {any} got @param {() => any} done */
  function moment(got, done) {
    const reel = G.dropReel;
    if (!reel || !big(got)) return ctx.ui.toast(t(got.kind === "drop" ? L("{name}: Er liegt bei deinen Drops", "{name}: it is with your drops") : got.kind === "money" ? L("{name} für dich", "{name} for you") : L("{name} gehört jetzt dir", "{name} is yours now"), { name: nameOf(got) }), "success");
    const items = (got.past || []).map((/** @type {any} */ x) => reelOf({ ...x, kind: "decal" }));
    const place = got.past && got.past.length > 40 ? 39 : 0;
    items[place] = reelOf(got);
    const wearable = got.kind === "decal" || got.kind === "item";
    reel.play({
      title: got.from === "season" ? nameOf({ kind: "season", theme: got.theme }) : L("Boost Pass", "Boost Pass"), ...(got.from === "season" ? { crate: () => crate({ theme: got.theme, grade: got.grade }) } : {}), grade: got.grade, items, at: place, instant: !got.past,
      note: { text: t(got.kind === "decal" ? L("Für immer deins, in jeder Karriere und auf jedem Auto, das es kann", "Yours for good, in every career and on every car that can wear it") : L("Liegt in deiner Garage", "It is in your garage")), good: true },
      onClose: done, next: wearable ? { label: L("Aufs Auto", "Put it on"), run: () => wear(got).then(done) } : null,
    });
  }
  /** on the active preset, right away */
  async function wear(/** @type {any} */ x) {
    const own = cp() && cp().own;
    const s = await G.invoke("car-presets", "state").catch(() => null);
    const p = s && s.data && (s.data.presets[s.data.active] || s.data.presets[0]);
    if (!p) return void ctx.ui.select("car-presets.editor");
    if (x.kind === "decal") {
      if (own) await own.load();
      const has = p.items && p.items.body ? p.items.body.id : 0, body = has && show().fits(has) ? has : driven();
      const r = await ctx.invoke("peek", { key: x.key, body });
      if (!own || !r) return;
      if (!(await show().make(r.id))) return void ctx.ui.toast(t(L("Auf diesem Auto geht er nicht: Rocket League gibt seine Form nicht heraus.", "Not on this car: Rocket League keeps its shape to itself.")), "error");
      own.wear(p, "blue", r.id, s.useBody);
    } else {
      p.items = { ...p.items, [x.slot]: { id: x.id, paint: 0 } };
      if (x.slot === "decal") {
        delete p.wrap;
        const b = x.bodies || [];
        if (b.length && !b.includes(p.items.body && p.items.body.id)) p.items.body = { id: b[0], paint: 0 };
      }
    }
    await G.invoke("car-presets", "save", { active: s.data.active, presets: s.data.presets });
    if (own) own.load();
    ctx.ui.toast(t(L("{name} ist auf deinem Auto", "{name} is on your car"), { name: nameOf(x) }), "success");
  }
  const after = async (/** @type {() => any} */ draw) => {
    await load();
    await Promise.resolve(ctx.game.refresh()).catch(() => null);
    if (cp() && cp().own) cp().own.load();
    draw();
  };
  const claim = (/** @type {any} */ x, /** @type {() => any} */ draw) =>
    once(async () => {
      const r = await ctx.invoke("claim", { level: x.level });
      if (!r || !r.ok) throw new Error(t(/** @type {any} */ (WHY)[(r && r.why) || "gone"]));
      moment(r.got, draw);
      // on to the next one that waits
      const now = x.level;
      await after(() => {
        const next = v.levels.find((/** @type {any} */ y) => y.state === "open" && y.level > now) || v.levels.find((/** @type {any} */ y) => y.state === "open");
        if (next) at = next.level;
        draw();
      });
    });
  const claimAll = (/** @type {() => any} */ draw) =>
    once(async () => {
      const r = await ctx.invoke("claimAll");
      const got = ((r && r.got) || []).filter(Boolean);
      await after(draw);
      if (!got.length) return void ctx.ui.toast(t(WHY.list), "error");
      if (got.length === 1) return void moment(got[0], draw);
      ctx.ui.overlay({
        kind: "full", kicker: L("Boost Pass", "Boost Pass"), title: t(L("{n} Belohnungen", "{n} rewards"), { n: got.length }),
        render: (/** @type {HTMLElement} */ el) => el.append(h("div", { class: ["bpa bpa-got", look()] }, [...got].sort((a, b) => Number(big(b)) - Number(big(a)) || b.level - a.level).map((x, i) => cardOf(x, { key: "bp/got/" + x.level, i, first: !i })))),
      });
    });
  /** the filled one as long as there is nothing to claim */
  const buyButton = (/** @type {() => any} */ draw) =>
    v.premium ? null : h("button", { class: ["bpa-b", !v.open && "main"], "data-focus-key": "bp/buy", onclick: () => buy(draw) }, t(L("Boost Pass holen", "Get the Boost Pass")), h("small", null, cash(v.price)));
  const buy = (/** @type {() => any} */ draw) =>
    once(async () => {
      if (v.balance < v.price) return void ctx.ui.toast(t(WHY.money), "error");
      const yes = await ctx.ui.choice({
        kicker: t(v.theme.title), title: L("Boost Pass holen?", "Get the Boost Pass?"),
        text: [t(v.club ? L("Der Verein zahlt {price}.", "The club pays {price}.") : L("Kostet {price} Karrieregeld, dir bleiben {rest}.", "Costs {price} of career money, you keep {rest}."), { price: cash(v.price), rest: cash(v.balance - v.price) }), v.waiting ? t(L("Du bekommst sofort {n} Belohnungen, die du schon erreicht hast.", "You get {n} rewards at once that you have reached already."), { n: v.waiting }) : t(L("28 weitere Belohnungen und 15 % mehr XP. Wer ihn durchspielt, hat den Preis wieder drin.", "28 more rewards and 15 % more XP. Whoever plays it through has the price back."))].join(" "),
        options: [{ label: L("Holen", "Get it"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }],
      });
      if (!yes) return;
      const r = await ctx.invoke("buy", { price: v.price });
      if (!r || !r.ok) throw new Error(t(/** @type {any} */ (WHY)[(r && r.why) || "gone"]));
      ctx.ui.toast(t(L("Der Pass gehört dir. Viel Spass!", "The pass is yours. Have fun!")), "success");
      await after(draw);
    });

  // ------------------------------------------------------------------ the row of levels

  const icon = (/** @type {string} */ n, /** @type {number} */ s) => ctx.icon(n, s);
  function passPart(/** @type {() => any} */ draw) {
    const x0 = v.levels.find((/** @type {any} */ x) => x.level === at) || v.levels[0];
    const box = h("div", { class: "bpa-hero" }), side = h("div", { class: "bpa-r" });
    /** @type {Map<number, HTMLElement>} */ const tiles = new Map();
    const see = (/** @type {any} */ x) => {
      at = x.level;
      tiles.forEach((el, l) => el.classList.toggle("on", l === at));
      hero(box, x);
      side.replaceChildren(about(x, draw));
    };
    const head = (/** @type {any} */ x) => [h("b", null, String(x.level).padStart(2, "0")), x.bonus ? t(L("Bonus", "Bonus")) : x.free ? t(L("Gratis", "Free")) : null, x.state === "open" ? h("span", { class: "go" }, t(L("Abholen", "Claim"))) : x.state === "done" ? icon("check", 17) : x.state === "premium" ? icon("lock", 15) : null];
    const row = h("div", { class: "bpa-row", "data-scroll": "bp/row" }, v.levels.map((/** @type {any} */ x) => {
      const tile = cardOf(x, { key: "bp/lv/" + x.level, first: x.level === at, head: head(x), cls: x.state === "done" ? "dim" : x.state === "open" ? "" : "off", onPick: () => at !== x.level && see(x), run: () => (x.state === "open" ? claim(x, draw) : x.state === "premium" ? (see(x), buy(draw)) : see(x)) });
      tiles.set(x.level, tile);
      const it = h("div", { class: ["bpa-it", (x.kind === "season" || x.kind === "decal") && "wide"], "data-level": String(x.level), style: { "--w": x.level <= v.level ? "100%" : x.level === v.level + 1 ? Math.round((v.into / v.need) * 100) + "%" : "0%" } }, tile);
      tile.addEventListener("focus", () => middle(row, it, true));
      return it;
    }));
    row.addEventListener("wheel", (/** @type {WheelEvent} */ e) => Math.abs(e.deltaY) > Math.abs(e.deltaX) && ((row.scrollLeft += e.deltaY * 1.4), e.preventDefault()), { passive: false });
    requestAnimationFrame(() => {
      const it = row.querySelector(`[data-level="${at}"]`);
      if (it) middle(row, it, false);
    });
    see(x0);
    return h("div", { class: ["bpa bpa-pass", look()] }, h("div", { class: "bpa-top" }, status(draw), h("div"), side, box), row);
  }
  function middle(/** @type {any} */ row, /** @type {any} */ it, /** @type {boolean} */ soft) {
    const to = it.offsetLeft - (row.clientWidth - it.offsetWidth) / 2;
    if (soft) row.scrollTo({ left: to, behavior: "smooth" });
    else (row.style.scrollBehavior = "auto"), (row.scrollLeft = to), (row.style.scrollBehavior = "");
  }
  /** left: the theme, the level, what there is to do */
  function status(/** @type {() => any} */ draw) {
    const p = v.into / v.need, was = seen && seen.n === v.n && seen.xp < v.xp ? (seen.level === v.level ? seen.p : 0) : p;
    seen = { n: v.n, xp: v.xp, level: v.level, p };
    const bar = h("i", { style: { width: Math.round(was * 100) + "%" } });
    if (was !== p) requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = Math.round(p * 100) + "%")));
    const facts = [
      v.streak > 1 ? [t(L("Siege in Folge", "Wins in a row")), `${v.streak}, +${Math.round(v.streakBonus * 100)} %`] : null,
      v.wind ? [t(L("Rückenwind", "Tailwind")), `+${Math.round(v.wind * 100)} %`] : null,
      v.first ? null : [t(L("Erster Sieg heute", "First win today")), "+120 XP"],
    ].filter(Boolean);
    return h("div", { class: "bpa-l" },
      h("div", { class: "bpa-pan" },
        h("div", { class: "bpa-when" }, h("span", null, v.season != null ? t(L("Saison {n}", "Season {n}"), { n: v.season }) : t(L("Boost Pass", "Boost Pass"))), v.days != null ? h("span", null, t(v.days === 1 ? L("noch 1 Tag", "1 day left") : L("noch {n} Tage", "{n} days left"), { n: v.days })) : null),
        h("div", { class: "bpa-lvl" }, h("b", null, String(v.level)), h("span", null, v.level >= v.max ? t(L("Bonusstufen", "Bonus levels")) : `/ ${v.max}`)),
        h("div", { class: "bpa-bar" }, bar), h("div", { class: "bpa-xp" }, h("span", null, t(L("Nächste Stufe", "Next level"))), h("span", null, `${v.into} / ${v.need} XP`)),
        facts.length ? h("div", { class: "bpa-facts" }, facts.map((/** @type {any} */ f) => h("div", null, h("span", null, f[0]), h("b", null, f[1])))) : null),
      h("div", { style: { display: "grid", gap: "10px" } },
        v.open ? h("button", { class: "bpa-b main", "data-focus-key": "bp/all", onclick: () => claimAll(draw) }, t(v.open === 1 ? L("1 Belohnung abholen", "Claim 1 reward") : L("{n} Belohnungen abholen", "Claim {n} rewards"), { n: v.open })) : null,
        buyButton(draw))
    );
  }
  /** right: the level that is looked at */
  function about(/** @type {any} */ x, /** @type {() => any} */ draw) {
    const left = () => { let n = v.need - v.into; for (let l = v.level + 1; l < x.level; l++) n += l >= v.max ? 1200 : 600 + 20 * l; return n; };
    const text = x.kind === "season" ? (holds(x).every((/** @type {any} */ d) => d.have) ? L("Du hast schon alles daraus. Dafür gibt es Karrieregeld.", "You have everything in it already. You get career money instead.") : L("Drin ist einer der zehn Aufkleber, die du unten siehst. Doppelt gibt es keinen.", "One of the ten decals below is in it. None comes twice."))
      : x.kind === "decal" ? L("Unser eigener, passend zum Thema. Er geht auf rund 130 Autos und gehört dir in jeder Karriere.", "Our own, made for the theme. It goes on about 130 cars and is yours in every career.")
        : x.kind === "drop" ? (v.own ? L("Er kommt zu deinen Drops. Drin ist ein Item, nie unter dieser Stufe.", "It goes to your drops. One item is in it, never below this grade.") : L("Dir gehören schon alle Items. Statt des Drops gibt es Karrieregeld.", "Every item is yours already. You get career money instead of the drop."))
          : x.wait ? WHY.list : x.kind === "item" && !v.own ? L("Dir gehören schon alle Items. Mit eigenem Inventar (Item-Shop) lohnt sich diese Stufe erst richtig.", "Every item is yours already. With an inventory of your own (item shop) this level is worth much more.") : null;
    const state = { done: L("Abgeholt", "Claimed"), premium: x.level <= v.level ? L("Erreicht. Mit dem Boost Pass gehört es dir.", "Reached. It is yours with the Boost Pass.") : L("Mit dem Boost Pass, noch {n} XP", "With the Boost Pass, {n} XP to go"), later: L("Noch {n} XP", "{n} XP to go"), open: L("Bereit zum Abholen", "Ready to claim") };
    return h("div", { class: "bpa-pan bpa-now", style: { "--ic": colour(x) } },
      h("div", { class: "bpa-g" }, h("span", null, t(L("Stufe {n}", "Level {n}"), { n: x.level })), x.kind === "money" ? null : h("em", null, t(/** @type {any} */ (GRADE)[x.grade] || GRADE.rare))),
      h("h3", null, nameOf(x)), h("p", null, whatOf(x)), text ? h("p", { style: { marginTop: "8px" } }, t(text)) : null, h("p", { class: "bpa-st" }, t(/** @type {any} */ (state)[x.state], { n: x.level > v.level ? left().toLocaleString("en-US") : 0 })),
      x.state === "open" ? h("button", { class: "bpa-b", style: { marginTop: "14px" }, "data-focus-key": "bp/claim", onclick: () => claim(x, draw) }, t(L("Abholen", "Claim"))) : null,
      x.state === "done" && (x.kind === "decal" || (x.kind === "item" && x.id)) ? h("button", { class: "bpa-b", style: { marginTop: "14px" }, "data-focus-key": "bp/wear", onclick: () => once(() => wear(x)) }, t(L("Aufs Auto", "Put it on"))) : null
    );
  }

  // ------------------------------------------------------------------ missions

  function missionPart(/** @type {() => any} */ draw) {
    const one = (/** @type {any} */ m, /** @type {boolean} */ again) =>
      h("div", { class: ["bpa-m", m.done && "done"] }, h("b", null, missionText(m)), h("div", { class: "bpa-bar" }, h("i", { style: { width: Math.round((m.n / m.of) * 100) + "%" } })), h("span", { class: "bpa-num" }, m.done ? icon("check", 20) : `${m.n} / ${m.of}`), h("span", { class: "bpa-num x" }, `+${m.xp} XP`),
        again && !m.done ? h("button", { class: "bpa-re", "data-focus-key": "bp/re/" + m.id, onclick: () => once(async () => { const r = await ctx.invoke("reroll", { id: m.id }); if (!r || !r.ok) throw new Error(t(WHY.gone)); await after(draw); }) }, t(L("Tauschen", "Swap"))) : null);
    const how = [[PART.series, 110], [L("Serie gewonnen", "Series won"), "+150"], [L("Ranked-Match", "Ranked match"), 55], [L("Ranked gewonnen", "Ranked won"), "+45"], [PART.first, "+120"], [PART.goal, 250], [PART.title, "+500"], [L("Ab dem zweiten Sieg in Folge", "From the second win in a row"), "+10–50 %"]];
    const head = (/** @type {any} */ x) => h("h3", { class: "bpa-h" }, t(x)), list = (/** @type {any[]} */ rows) => h("div", { class: "bpa-list" }, h("ul", { class: "bpa-how" }, rows.map(([a, b]) => h("li", null, h("span", null, a), h("b", null, String(b))))));
    const title = (/** @type {string} */ id) => t((v.collection.find((/** @type {any} */ c) => c.id === id) || {}).title || "");
    return h("div", { class: ["bpa bpa-mis", look()] },
      h("div", null, head(L("Diese Woche", "This week")), h("div", { class: "bpa-list" }, v.week.list.map((/** @type {any} */ m) => one(m, v.week.reroll))), head(L("Diese Saison", "This season")), h("div", { class: "bpa-list" }, v.goals.map((/** @type {any} */ m) => one(m, false)))),
      h("div", null, head(L("So gibt es XP", "How you get XP")), list(how.map(([a, b]) => [t(a), b])),
        h("p", { class: "bpa-note" }, t(L("Gezählt wird, was du in Rocket League spielst. Wer der Saison hinterherhängt, bekommt Rückenwind. Was du erreicht und nicht abgeholt hast, kommt am Saisonende von selbst.", "What you play in Rocket League counts. Whoever is behind the season gets a tailwind. What you reached and did not claim comes by itself when the season ends."))),
        v.old.length ? [head(L("Frühere Pässe", "Earlier passes")), list(v.old.slice(0, 8).map((/** @type {any} */ x) => [[x.season != null ? t(L("Saison {n}", "Season {n}"), { n: x.season }) : "", title(x.theme)].filter(Boolean).join(", "), t(L("Stufe {n}", "Level {n}"), { n: x.level })]))] : null)
    );
  }

  // ------------------------------------------------------------------ the ten themes

  function themePart(/** @type {() => any} */ draw) {
    const now = v.collection.find((/** @type {any} */ x) => x.id === theme) || v.collection[0];
    if (!now.decals.some((/** @type {any} */ d) => d.key === key)) key = now.decals[0].key;
    const box = h("div", { class: "bpa-hero" }), cap = h("div", { class: "bpa-cap" });
    const see = (/** @type {any} */ d) => {
      key = d.key;
      tiles.forEach((el, k) => el.classList.toggle("on", k === key));
      hero(box, { kind: "decal", key: d.key, anim: d.anim, name: d.name, grade: d.anim ? "animated" : "static" });
      cap.replaceChildren(h("h3", null, d.name), h("p", null, [t(d.anim ? L("Animiert", "Animated") : L("Ohne Bewegung", "Stands still")), t(d.have ? L("Gehört dir", "Yours") : d.here ? L("In diesem Pass", "In this pass") : d.anim ? L("Im animierten Drop dieses Themas", "In this theme's animated drop") : L("Im stehenden Drop dieses Themas", "In this theme's still drop"))].join(". ")));
    };
    /** @type {Map<string, HTMLElement>} */ const tiles = new Map();
    const set = h("div", { class: "bpa-set" }, now.decals.map((/** @type {any} */ d) => {
      const el = cardOf({ kind: "decal", key: d.key, name: d.name, anim: d.anim, grade: d.anim ? "animated" : "static" }, { bare: true, key: "bp/set/" + d.key, first: d.key === key, onPick: () => key !== d.key && see(d), run: () => (d.have ? once(() => wear({ kind: "decal", ...d })) : see(d)) });
      if (d.have) el.append(icon("check", 17));
      tiles.set(d.key, el);
      return el;
    }));
    // the theme's own two drops, to be looked at like the decals
    const drops = h("div", { class: "bpa-two" }, ["static", "animated"].map((grade) => {
      const x = { kind: "season", theme: now.id, grade };
      const look = () => {
        tiles.forEach((el, k) => el.classList.toggle("on", k === "drop:" + grade));
        hero(box, x);
        cap.replaceChildren(h("h3", null, nameOf(x)), h("p", null, whatOf(x)));
        key = "";
      };
      const el = cardOf(x, { key: "bp/drop/" + grade, onPick: look, run: look });
      tiles.set("drop:" + grade, el);
      return el;
    }));
    see(now.decals.find((/** @type {any} */ d) => d.key === key));
    return h("div", { class: ["bpa bpa-col", look()] },
      h("div", { class: "bpa-ths" }, v.collection.map((/** @type {any} */ x) => h("button", { class: ["bpa-th", x.id === now.id && "on"], style: { "--th": x.colours[0] }, "data-focus-key": "bp/theme/" + x.id, onclick: () => ((theme = x.id), (key = ""), draw()) }, t(x.title), h("small", null, `${x.decals.filter((/** @type {any} */ d) => d.have).length} / ${x.decals.length}`)))),
      h("div", { class: "bpa-see" }, h("div", { class: "bpa-in" }, box, cap, drops), set)
    );
  }

  const PARTS = [{ id: "pass", title: L("Pass", "Pass") }, { id: "missions", title: L("Missionen", "Missions") }, { id: "themes", title: L("Themen", "Themes") }];
  const build = (/** @type {string} */ p, /** @type {() => any} */ draw) => (p === "missions" ? (tryOn(null), demo(null), leave(), mine(), missionPart(draw)) : p === "themes" ? themePart(draw) : passPart(draw));

  // ------------------------------------------------------------------ the page

  /** what makes the page draw again */
  const sig = () => v && [v.xp, v.open, v.premium, v.balance, v.week, v.goals, v.days, theme, v.levels.map((/** @type {any} */ x) => x.state + (x.id || "")).join()];
  const there = () => !!(ctx.game.snapshot() || {}).career && !!ctx.snapshot();
  ctx.ingame.page(TAB, () => ({
    place: "pass",
    title: L("Boost Pass", "Boost Pass"),
    when: there,
    every: 9000,
    load: () => Promise.all([load(), findCar()]).then(([x]) => x),
    sub: (/** @type {any} */ x) => (x ? t(x.theme.title) : ""),
    parts: (/** @type {any} */ x) => (x ? PARTS.map((p) => ({ ...p, badge: p.id === "pass" ? x.open || null : p.id === "missions" ? x.week.list.filter((/** @type {any} */ m) => !m.done).length || null : null })) : []),
    sig,
    view: (/** @type {any} */ _x, /** @type {string} */ p, /** @type {any} */ page) => ({ full: build(p, () => page.draw()) }),
  }));

  ctx.ui.addTab({
    id: TAB, section: "garage", title: L("Boost Pass", "Boost Pass"), order: 12, visible: there,
    badge: () => (ctx.snapshot() || {}).open || 0,
    ingame: { sub: L("Belohnungen für diese Saison", "Rewards for this season"), icon: "star" },
    render(/** @type {HTMLElement} */ el) {
      const kit = ctx.ui.kit;
      const root = h("div", { class: "bpa-old" });
      el.append(root);
      const draw = () => {
        if (!root.isConnected || !v) return;
        const put = () => root.replaceChildren(h("div", { class: "bpa-tabs" }, kit.pills({ key: "bp/part", value: part, items: PARTS, onSelect: (/** @type {string} */ id) => ((part = id), draw()) })), build(part, draw));
        if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
        else put();
      };
      // (the hub draws its tabs again and again: what is known stands there at once)
      const now = ctx.snapshot() || {}, had = v && v.theme.id === now.theme && v.level === now.level ? JSON.stringify(sig()) : "";
      if (had) draw();
      Promise.all([load(), findCar()]).then(() => JSON.stringify(sig()) !== had && draw(), (e) => root.replaceChildren(kit.empty({ size: "inline", text: e.message })));
    },
  });

  // ------------------------------------------------------------------ what a match brought

  ctx.on("gain", (/** @type {any} */ x) => {
    if (x.quiet) return;
    const next = x.next ? t(L("Als Nächstes, Stufe {n}: {what}", "Next, level {n}: {what}"), { n: x.next.level, what: nameOf(x.next) }) : "";
    const done = x.done.map((/** @type {any} */ m) => t(L("Mission geschafft: {what} (+{xp} XP)", "Mission done: {what} (+{xp} XP)"), { what: missionText(m), xp: m.xp }));
    const parts = x.parts.map((/** @type {any} */ p) => `${t(/** @type {any} */ (PART)[p.why] || PART.series)} +${p.n}`).join(" · ");
    ctx.ui.notify({
      kicker: x.ups ? L("Boost Pass", "Boost Pass") : t(L("Boost Pass, Stufe {n}", "Boost Pass, level {n}"), { n: x.after.level }),
      title: x.ups ? t(L("Stufe {n} erreicht!", "Level {n} reached!"), { n: x.after.level }) : x.xp ? `+${x.xp} XP` : done[0] || "",
      text: [x.ups && x.xp ? `+${x.xp} XP` : parts, ...done.slice(x.xp ? 0 : 1), x.ups ? next : `${t(L("noch {n} XP bis Stufe {l}", "{n} XP to level {l}"), { n: x.after.need - x.after.into, l: x.after.level + 1 })}. ${next}`].filter(Boolean).join("\n"),
      action: { label: x.open ? L("Abholen", "Claim") : L("Ansehen", "View"), run: () => ((at = 0), ctx.ui.select(TAB)) },
    });
    ctx.ingame.update();
  });
  ctx.on("season", () => {
    at = 0;
    ctx.ingame.update();
  });
};
