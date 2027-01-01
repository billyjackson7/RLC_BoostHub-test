"use strict";

/**
 * The ways into the Wiki from the hub's own window: one small button, "Wiki", on the game's windows for a player and a club,
 * on an event, a day of the calendar, an article and the preview of a match. It opens the page in the browser, and whatever
 * was open stays under it. The menu inside Rocket League has the same button from ingame/ui/p-profile.js; what it reads out
 * of the game's windows (ingame/ui/windows.js) it gets from here.
 */
module.exports = function activate(ctx) {
  const S = () => (typeof RLC !== "undefined" && RLC.profiles && RLC.profiles.site) || null;
  if (!S()) return;
  const there = () => !!S() && S().there();
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  const career = () => (ctx.game.snapshot() || {}).career || {};
  const html = (at, cls) => (there() ? `<button type="button" class="btn ghost ${cls || "sm"} pf-wiki" data-wiki="${esc(S().pathOf(at))}" data-focus-key="wiki/${esc(S().pathOf(at))}">Wiki</button>` : "");
  const real = (id) => Number.isInteger(id) && id >= 0;

  const onClick = (e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-wiki]") : null;
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (S()) S().open({ path: b.dataset.wiki });
  };
  document.addEventListener("click", onClick, true);

  /** @param {string} point a part of the game's window @param {(html: string, args: any[]) => string} put */
  function add(point, put) {
    try {
      ctx.hooks.around(point, (next, ...args) => {
        const out = next(...args);
        try {
          return typeof out === "string" && there() ? put(out, args) : out;
        } catch (e) {
          ctx.log.warn("wiki link:", e);
          return out;
        }
      });
    } catch (e) {
      ctx.log.warn(`game window part not found: ${point}`);
    }
  }
  /** before the last thing in the row of buttons at the end of a window: "Close" */
  const inRow = (out, link) => {
    const row = out.lastIndexOf('<div class="btnrow"');
    const close = row < 0 ? -1 : out.indexOf('<button class="btn ghost" data-action="close-modal"', row);
    return close < 0 ? out : out.slice(0, close) + link + out.slice(close);
  };
  const after = (out, re, link) => (link ? out.replace(re, (all) => all + link) : out);
  const sides = (f) => { const me = career().userTeamId; return f ? (f.homeId === me ? f.awayId : f.homeId) : null; };

  add("hub:playerModalHtml", (out, [p]) => (p && real(p.id) ? inRow(out, html({ player: p.id }, " ")) : out));
  add("hub:clubModalHtml", (out, [c]) => (c && real(c.id) && !c.national && !c.duelSide ? inRow(out, html({ team: c.id }, " ")) : out));
  // (what an event is about: the season's page and the calendar both show it)
  add("hub:eventMeaningHtml", (out, [ev]) => (ev && ev.id != null ? after(out, /<div class="ev-meaning-r">/, html({ event: S().keyOf(ev) })) : out));
  add("hub:articleHtml", (out, [n]) => {
    if (!n) return out;
    const c = career();
    const f = n.fixtureId != null && (c.fixtures || []).find((x) => x && x.id === n.fixtureId && x.played);
    const at = f ? { match: f.id, season: c.season } : n.category === "transfer" && real(n.playerId) ? { player: n.playerId } : real(n.teamId) ? { team: n.teamId } : real(n.playerId) ? { player: n.playerId } : null;
    return at ? after(out, /<div class="art-by">[\s\S]*?<\/div>/, html(at)) : out;
  });
  add("hub:dayPanelHtml", (out, [iso]) => {
    const c = career();
    const f = (c.fixtures || []).find((x) => x && x.date === iso && (x.homeId === c.userTeamId || x.awayId === c.userTeamId));
    const ev = (c.events || []).find((x) => x && x.startDate && iso >= x.startDate && iso <= (x.endDate || x.startDate));
    const at = f && f.played ? { match: f.id, season: c.season } : ev ? { event: S().keyOf(ev) } : f ? { team: sides(f) } : null;
    return at ? after(out, /<div class="tb-head">[\s\S]*?<\/div>/, html(at)) : out;
  });
  // who waits on the other side; the button stands with the others of the preview
  add("hub:matchPreviewHtml", (out) => {
    const f = ctx.game.has("previewFixture") ? ctx.game.get("previewFixture")() : null;
    const o = f && !(f.rlcEvent && f.rlcEvent.mixed) ? sides(f) : null;
    const i = out.search(/<button[^>]*data-action="launch-match"/);
    return real(o) && i >= 0 ? out.slice(0, i) + html({ team: o }, " ") + out.slice(i) : out;
  });
  return { deactivate: () => document.removeEventListener("click", onClick, true) };
};
