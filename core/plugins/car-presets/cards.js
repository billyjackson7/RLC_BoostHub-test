"use strict";

/**
 * Item cards (window): the big cards of the shop and the drops, one look for all of them (RLC.itemCards). A card is a
 * picture on the colour of its grade, a name, and what it costs. The picture is what one sees first.
 *
 *   card({ key, grade, title, sub, art, price, before, tag, off, first, run, onPick, i })
 *     art     a node (item(), crate(), or a picture of one's own), price: the text on the plate, before: what it cost else
 *     off     cannot be had any more: still to be looked at
 *   grid(cards, "tall" | "wide" | "small")
 *   crate(grade)   a drop's box, also for our own two ("animated", "static")
 */
if (typeof ctx === "object" && ctx && ctx.dom && typeof RLC !== "undefined") {
  const { h } = ctx.dom;
  const COLOR = { uncommon: "#6cb7e6", rare: "#4d7dff", "very-rare": "#9a63ff", import: "#ea4a48", exotic: "#f2a81d", "black-market": "#ff2fc8", animated: "#ff7a1f", static: "#28d3b4" };
  const color = (grade) => COLOR[/** @type {keyof typeof COLOR} */ (grade)] || COLOR.uncommon;

  const CSS = `
.ic-grid { display: grid; gap: 14px; } .ic-grid.tall { grid-template-columns: repeat(5, minmax(0, 1fr)); } .ic-grid.wide { grid-template-columns: repeat(4, minmax(0, 1fr)); } .ic-grid.small { grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 12px; } .three > .ic { height: 312px; } .ic-grid.three { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.ic { position: relative; display: block !important; width: 100%; height: 292px; padding: 0 !important; overflow: hidden; border: 0 !important; border-radius: 12px !important; background: #0f131a !important; color: #fff !important; text-align: left; cursor: pointer; isolation: isolate;  box-shadow: 0 8px 22px rgba(0, 0, 0, .32) !important; }
.tall > .ic { height: 470px; } .small > .ic { height: 206px; }
.ic::before { content: ""; position: absolute; inset: 0; z-index: -2; background: radial-gradient(90% 62% at 50% 34%, color-mix(in srgb, var(--ic) 52%, #131820), color-mix(in srgb, var(--ic) 15%, #131820) 72%, #0f131a); }
.ic::after { content: ""; position: absolute; inset: 0; z-index: 3; border-radius: inherit; border: 1.5px solid var(--edge, rgba(255, 255, 255, .14)); box-shadow: inset 0 -4px 0 var(--ic); pointer-events: none; }
.ic-art { position: absolute; left: 0; right: 0; top: 12px; bottom: 84px; display: grid; place-items: center; transition: transform .22s cubic-bezier(.2, .8, .3, 1); } .tall .ic-art { bottom: 132px; } .small .ic-art { bottom: 58px; top: 8px; }
.ic-pic { width: 100%; height: 100%; display: block; border: 0; background: center / contain no-repeat; filter: drop-shadow(0 10px 14px rgba(0, 0, 0, .55)); } .ic-pic.fill { position: absolute; inset: -12px 0 0; height: auto; width: auto; background-size: cover; filter: none; } .ic-pic.nopic { display: grid; place-items: center; }
.ic-pic.nopic:not(.shape)::after { content: ""; width: 34%; aspect-ratio: 1; background: var(--ic); opacity: .55; border-radius: 10px; transform: rotate(45deg) scale(.7); }
.ic-crate { width: 100%; height: 100%; filter: drop-shadow(0 14px 18px rgba(0, 0, 0, .6)); }
.ic-say { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1; padding: 36px 16px 15px; background: linear-gradient(180deg, transparent, rgba(12, 15, 21, .93) 48%); }
.ic-say b { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 23px; line-height: 1.15; font-weight: 700; text-transform: uppercase; letter-spacing: .01em; } .tall .ic-say b { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; white-space: normal; font-size: 27px; } .small .ic-say b { font-size: 17px; }
.ic-say small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-top: 2px; font-size: 16px; color: var(--ic); filter: brightness(1.35); } .small .ic-say small { font-size: 14px; }
.ic-cost { display: flex; align-items: baseline; gap: 10px; margin-top: 7px; font-size: 21px; font-weight: 700; font-variant-numeric: tabular-nums; } .ic-cost s { font-size: 16px; font-weight: 500; opacity: .6; } .tall .ic-cost { font-size: 26px; }
.ic-tag { position: absolute; top: 12px; left: 12px; z-index: 2; padding: 4px 12px; border-radius: 7px; font-size: 15px; font-weight: 700; color: #fff; background: rgba(8, 11, 16, .78); border: 1px solid rgba(255, 255, 255, .22); }
.ic.off .ic-art, .ic.off::before { filter: grayscale(1) brightness(.5); } .ic.off .ic-cost { opacity: .5; } .ic.off::after { box-shadow: inset 0 -4px 0 #5a616c; }
.ic:is(:hover, :focus-visible, .rlc-gp-focus, .gp-focus) .ic-art { transform: scale(1.1); } .ic:is(:focus-visible, .rlc-gp-focus, .gp-focus)::after { border: 3px solid var(--coral, #f2cf83); box-shadow: inset 0 -4px 0 var(--ic), inset 0 0 26px color-mix(in srgb, var(--coral, #f2cf83) 30%, transparent); } .ic:hover:not(.rlc-gp-focus, .gp-focus)::after { border-color: rgba(255, 255, 255, .5); }
.ic:is(:focus-visible, .rlc-gp-focus, .gp-focus) { outline: 0 !important; transform: translateY(-3px); }
:is(html.rlc-lite, .lite) .ic-art { transition: none; }
@media (max-width: 1500px) { .ic-grid.wide:not(.fix), .ic-grid.small:not(.fix) { grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); } .ic-grid.tall:not(.fix) { grid-template-columns: repeat(5, minmax(0, 1fr)); } }
`;
  ctx.ui.addStyle(CSS);
  if (ctx.ingame && ctx.ingame.addStyle) ctx.ingame.addStyle(CSS);

  const cp = () => /** @type {any} */ (RLC).carPresets;
  const listOf = (slot) => (slot === "accent" ? "finish" : slot);
  /** an item's picture, sharp @param {string} slot @param {number} id */
  function item(slot, id) {
    const el = h("i", { class: "ic-pic" });
    return cp() && cp().bigPic ? cp().bigPic(el, listOf(slot), id) : cp() ? cp().withPic(el, listOf(slot), id, true) : el;
  }
  /** a picture of one's own that fills the card @param {string} url */
  const photo = (url) => h("i", { class: "ic-pic fill", style: { backgroundImage: url ? `url("${url}")` : "none" } });

  const NS = "http://www.w3.org/2000/svg";
  let count = 0;
  /** a drop's box: a metal crate with the grade's light in its seams */
  function crate(grade) {
    const c = color(grade), id = "ic" + ++count;
    const el = document.createElementNS ? document.createElementNS(NS, "svg") : h("i");
    if (!el.setAttribute) return el;
    el.setAttribute("viewBox", "0 0 200 200");
    el.setAttribute("class", "ic-crate");
    el.setAttribute("aria-hidden", "true");
    // top, left and right side of a cube seen from the corner; frame, plates, the light, a mark on both sides
    el.innerHTML = `<defs><linearGradient id="${id}t" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b95a3"/><stop offset="1" stop-color="#4a525e"/></linearGradient><linearGradient id="${id}l" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4b5461"/><stop offset="1" stop-color="#1b2028"/></linearGradient><linearGradient id="${id}r" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#333a45"/><stop offset="1" stop-color="#0f1217"/></linearGradient></defs>
<path d="M100 14 182 56 100 98 18 56Z" fill="url(#${id}t)"/><path d="M18 56 100 98V190L18 146Z" fill="url(#${id}l)"/><path d="M182 56 100 98V190L182 146Z" fill="url(#${id}r)"/>
<path d="M100 27 157 56 100 85 43 56Z" fill="#12161c"/><path d="M100 34 143 56 100 78 57 56Z" fill="${c}"/><path d="M100 41 129 56 100 71 71 56Z" fill="#fff" opacity=".55"/>
<path d="M29 73 89 104V171L29 139Z" fill="#12161c"/><path d="M171 73 111 104V171L171 139Z" fill="#0a0d11"/>
<path d="M18 92 29 98V106L18 100ZM182 92 171 98V106L182 100ZM89 129 100 135 111 129V137L100 143 89 137Z" fill="${c}"/>
<path d="M59 98 77 130 59 143 41 111Z" fill="${c}"/><path d="M59 108 69 128 59 134 49 113Z" fill="#fff" opacity=".45"/><path d="M141 98 159 111 141 143 123 130Z" fill="${c}" opacity=".8"/>
<path d="M18 56 100 98 182 56M100 98V190" fill="none" stroke="#a9b4c2" stroke-width="2.5" opacity=".55"/><path d="M100 14 182 56V146L100 190 18 146V56Z" fill="none" stroke="#0a0c10" stroke-width="3"/>
<g fill="#c6ced9" opacity=".75"><circle cx="24" cy="66" r="2.2"/><circle cx="24" cy="138" r="2.2"/><circle cx="94" cy="102" r="2.2"/><circle cx="94" cy="178" r="2.2"/><circle cx="106" cy="102" r="2.2"/><circle cx="106" cy="178" r="2.2"/><circle cx="176" cy="66" r="2.2"/><circle cx="176" cy="138" r="2.2"/></g>`;
    return el;
  }

  /** @param {any} o */
  function card(o) {
    const el = h(
      "button",
      { type: "button", class: ["ic", o.off && "off", o.cls], style: { "--ic": color(o.grade), "--i": Math.min(o.i || 0, 12) }, "data-focus-key": o.key, "data-focus-default": o.first ? "1" : null, onclick: o.run },
      h("span", { class: "ic-art" }, o.art || null),
      o.tag ? h("span", { class: "ic-tag" }, ctx.t(o.tag)) : null,
      h("span", { class: "ic-say" }, h("b", null, ctx.t(o.title)), o.sub ? h("small", null, ctx.t(o.sub)) : null, o.price ? h("span", { class: "ic-cost" }, o.price, o.before ? h("s", null, o.before) : null) : null)
    );
    if (o.onPick) {
      el.addEventListener("focus", o.onPick);
      el.addEventListener("mouseenter", o.onPick);
    }
    return el;
  }
  const grid = (cards, kind) => h("div", { class: ["ic-grid", kind] }, cards);
  /** @type {any} */ (RLC).itemCards = { card, grid, item, photo, crate, color };
}
