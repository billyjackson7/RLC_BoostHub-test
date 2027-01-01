"use strict";

/**
 * The recorded seasons in the game's World editor (window): the years to pick for a new world, their names in the
 * game's own pages, and where such a world can be picked. It starts a career of its year (career-setup/start-flow.js),
 * so it is not in the lists of today's careers and of Kick Off. The data is the main part's (worlds.js).
 *
 * RLC.worldYears: the same for the menu inside Rocket League (ingame/ui/p-worlds.js).
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const get = (n) => (ctx.game.has(n) ? ctx.game.get(n) : undefined);
  /** @type {{ year: number, era: string, label: string }[]} the recorded years, newest first */
  let years = [];
  /** the one a new world is made for, null: one of the game's */
  let picked = null;
  const of = (year) => years.find((y) => y.year === Number(year)) || null;
  const label = (year) => (of(year) || { label: String(year) }).label;

  ctx.invoke("worldYears").then(
    (r) => {
      years = r || [];
      if (years.length && ["worlds", "world"].includes(get("preStep"))) ctx.game.render();
    },
    (e) => ctx.log.warn("the years for worlds could not be read:", e)
  );
  if (typeof RLC !== "undefined")
    RLC.worldYears = {
      all: () => years,
      of,
      label,
      /** the worlds of a list that are for a year of today (the game's own) */
      today: (list) => (list || []).filter((w) => w && !of(w.rosterYear)),
      pick: (year) => (picked = of(year) ? Number(year) : null),
    };

  const around = (name, fn) => {
    try {
      ctx.hooks.around("hub:" + name, fn, { priority: 40 });
    } catch (e) {
      ctx.log.warn(`game part not found: ${name} (worlds of the recorded seasons)`);
    }
  };
  // a new world is made for the picked year; afterwards the game's own pick counts again
  around("newWorldYear", (next, ...a) => picked || next(...a));
  around("openWorld", (next, ...a) => ((picked = null), next(...a)));

  // beside the game's two years: the ones before
  around("worldYearPickHtml", (next, ...a) => {
    const html = String(next(...a) || "");
    if (!years.length || !html.endsWith("</div>")) return html;
    const box =
      `<select id="rlc-world-year" class="pre-select pick-league-select" data-focus-key="w/year" aria-label="${esc(t(L("Frühere Jahre", "Earlier years")))}">` +
      `<option value="">${esc(t(L("Frühere Jahre", "Earlier years")))}</option>` +
      years.map((y) => `<option value="${y.year}"${y.year === picked ? " selected" : ""}>${esc(y.label)}</option>`).join("") +
      "</select>";
    return html.slice(0, -"</div>".length) + box + "</div>";
  });
  document.addEventListener("change", (e) => {
    const el = /** @type {any} */ (e.target);
    if (!el || el.id !== "rlc-world-year") return;
    picked = el.value ? Number(el.value) : null;
    ctx.game.render();
  });
  // one of the game's own years pressed: that one then
  document.addEventListener("click", (e) => {
    const el = /** @type {any} */ (e.target);
    if (el && el.closest && el.closest("[data-action='w-year']")) picked = null;
  }, true);

  // "2017.3 rosters" -> "2017 Season 3 rosters"
  const named = (next, ...a) => {
    let html = next(...a);
    if (typeof html !== "string" || !years.length) return html;
    const tl = get("tl");
    for (const y of years) if (y.label !== String(y.year)) html = html.split(esc(tl("{year} rosters", { year: y.year }))).join(esc(tl("{year} rosters", { year: y.label })));
    return html;
  };
  around("worldsHtml", named);
  around("worldEdHtml", named);

  // today's careers and Kick Off: the worlds of today
  around("preWorldPickHtml", (next, ...a) => {
    const all = get("worldsList");
    const now = RLC.worldYears.today(all);
    if (!Array.isArray(all) || now.length === all.length) return next(...a);
    ctx.game.set("worldsList", now);
    try {
      return next(...a);
    } finally {
      ctx.game.set("worldsList", all);
    }
  });
  around("koLeaguePickHtml", (next, ...a) => {
    const setup = (get("ko") || {}).setup;
    const all = setup && setup.worlds;
    const now = RLC.worldYears.today(all);
    if (!Array.isArray(all) || now.length === all.length) return next(...a);
    setup.worlds = now;
    try {
      return next(...a);
    } finally {
      setup.worlds = all;
    }
  });
};
