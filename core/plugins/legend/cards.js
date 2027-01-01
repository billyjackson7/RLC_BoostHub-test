"use strict";

/**
 * Pictures in posts on Y (window): the field of a Major with every club's logo, a poster of the event, a record. A post
 * carries only what it is about (post.rlcCard); it is drawn here from the open career, in the event's own colours.
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const career = () => (ctx.game.snapshot() || {}).career || {};
  const logo = (x) => {
    const f = ctx.game.has && ctx.game.has("logoSrc") ? ctx.game.get("logoSrc") : null;
    try {
      return typeof f === "function" && x && x.logo ? String(f(x.logo) || "") : "";
    } catch (e) {
      return "";
    }
  };
  const color = (c, or) => (/^#[0-9a-f]{3,8}$/i.test(String(c)) ? c : or);
  const day = (iso, year) => {
    const x = new Date(String(iso).slice(0, 10) + "T12:00:00Z");
    const lang = ctx.i18n && ctx.i18n.language ? ctx.i18n.language() : "en";
    return Number.isNaN(x.getTime()) ? "" : x.toLocaleDateString(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" });
  };
  const dates = (c) => (c.from ? (c.to && c.to !== c.from ? `${day(c.from)} – ${day(c.to, true)}` : day(c.from, true)) : "");
  const DRAW = {
    teams(c) {
      const teams = (c.ids || []).map((id) => (career().teams || []).find((x) => x && x.id === id)).filter(Boolean);
      if (!teams.length) return "";
      const people = (career().players || []).filter((p) => p && !p.retired);
      const cell = (x) => {
        const src = logo(x);
        const names = people.filter((p) => p.teamId === x.id).slice(0, 3).map((p) => p.name).join(", ");
        return `<div class="lgc-t"><div class="lgc-l">${src ? `<img src="${esc(src)}" alt="" onerror="this.remove()">` : ""}<i>${esc(x.abbrev || x.name.slice(0, 3))}</i></div><b>${esc(x.name)}</b><small>${esc(names)}</small></div>`;
      };
      return `<div class="lgc-top">${esc(t(L("Diese Clubs sind dabei", "The qualified clubs")))}</div><div class="lgc-ev">${esc(c.ev)}</div><div class="lgc-grid">${teams.map(cell).join("")}</div><div class="lgc-foot">${esc([dates(c), String(c.ev).includes(c.city) ? "" : c.city].filter(Boolean).join("  |  "))}</div>`;
    },
    poster: (c) => `<div class="lgc-big">${esc(String(c.ev || "").replace(/\s+Major$/i, ""))}</div>${/Major$/i.test(c.ev) ? '<div class="lgc-line">MAJOR</div>' : ""}<div class="lgc-date">${esc(dates(c))}</div>${c.city && !String(c.ev).includes(c.city) ? `<div class="lgc-foot">${esc(c.city)}</div>` : ""}`,
    fact(c) {
      const x = c.team != null ? (career().teams || []).find((y) => y && y.id === c.team) : null;
      const src = x ? logo(x) : "";
      return `<div class="lgc-top">${esc(t(L("Rekord", "Record")))}</div>${src ? `<img class="lgc-mark" src="${esc(src)}" alt="" onerror="this.remove()">` : ""}<div class="lgc-ev">${esc(c.name)}</div><div class="lgc-say">${esc(c.line)}</div>`;
    },
  };
  function draw(c) {
    const f = c && DRAW[c.k];
    const inner = f ? f(c) : "";
    if (!inner) return "";
    const [a, b] = Array.isArray(c.colors) ? c.colors : [];
    return `<div class="lgc lgc-${c.k}" style="--a:${color(a, "#2354e6")};--b:${color(b, "#ffd21f")}">${inner}</div>`;
  }
  try {
    ctx.hooks.around("hub:postTextHtml", (next, post, ...rest) => {
      const html = next(post, ...rest);
      try {
        return post && post.rlcCard && typeof html === "string" ? html + draw(post.rlcCard) : html;
      } catch (e) {
        ctx.log.warn("picture of a post:", e);
        return html;
      }
    });
  } catch (e) {
    ctx.log.warn("game window part not found: postTextHtml (posts have no pictures)");
  }
  const CSS = `
.lgc { position: relative; margin: 12px 0 4px; padding: 18px 18px 14px; border-radius: 16px; overflow: hidden; color: #fff; font-family: "Rajdhani", "Bahnschrift", "Segoe UI", sans-serif; background: linear-gradient(120deg, color-mix(in srgb, var(--a) 70%, #05070d), #070b16 70%), #070b16; border: 1px solid rgba(255,255,255,.12); max-width: 620px; }
.lgc::before { content: ""; position: absolute; inset: -40% -10%; background: repeating-linear-gradient(118deg, transparent 0 60px, color-mix(in srgb, var(--a) 36%, transparent) 60px 64px); opacity: .5; pointer-events: none; } .lgc > * { position: relative; }
.lgc-top { display: inline-block; padding: 2px 12px; background: var(--b); color: #0a0d16; font-weight: 800; font-style: italic; text-transform: uppercase; font-size: 15px; letter-spacing: .04em; } .lgc-ev { margin: 6px 0 12px; font-weight: 800; font-style: italic; text-transform: uppercase; font-size: 26px; line-height: 1.05; }
.lgc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 7px; } .lgc-t { padding: 9px 5px 7px; border-radius: 6px; background: rgba(5, 8, 16, .72); text-align: center; min-width: 0; } .lgc-l { position: relative; height: 44px; display: grid; place-items: center; } .lgc-l img { position: absolute; inset: 0; width: 100%; height: 44px; object-fit: contain; filter: drop-shadow(0 0 1px rgba(255,255,255,.75)); } .lgc-l i { font-style: normal; font-weight: 800; font-size: 19px; opacity: .8; } .lgc-l img + i { opacity: 0; }
.lgc-t b { display: block; margin-top: 5px; font-size: 12.5px; line-height: 1.15; font-weight: 700; color: var(--b); text-transform: uppercase; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .lgc-t small { display: block; font-size: 11px; opacity: .8; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.lgc-foot { margin-top: 12px; font-weight: 700; font-style: italic; text-transform: uppercase; color: var(--b); font-size: 15px; } .lgc-poster { padding: 26px 24px; } .lgc-big { font-weight: 800; font-style: italic; text-transform: uppercase; font-size: 46px; line-height: .95; } .lgc-line { font-weight: 800; font-style: italic; font-size: 46px; line-height: 1; color: transparent; -webkit-text-stroke: 1.5px var(--b); padding-left: 52px; } .lgc-date { margin-top: 14px; font-weight: 700; font-size: 21px; }
.lgc-mark { position: absolute !important; right: 16px; top: 14px; width: 84px; height: 84px; object-fit: contain; opacity: .9; } .lgc-say { font-size: 18px; line-height: 1.3; font-weight: 600; padding-right: 90px; }
`;
  // (Y is the game's own page, outside the menus' shadow roots)
  const style = document.head ? document.head.appendChild(ctx.dom.h("style", { id: "rlc-legend-cards" }, CSS)) : null;
  ctx.legendCard = draw;
  return { deactivate: () => style && style.remove() };
};
