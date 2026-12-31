// @ts-check
"use strict";

/**
 * The Majors go to other cities every season (issue 204, main process).
 *
 * A season's cities are drawn once, when it begins (or a new career), and are the events' own names from then on: the
 * calendar, the news, the titles and the archive all read them there. A season that runs keeps its cities. In the save:
 *   { list: [{ season, year, city, region }], told: the season that was looked at last }
 * The seasons of RLCS History have the places of their time and are left alone.
 */

const H = require("./hosts");

/** seasons kept in the save: longer than any city waits */
const KEEP = 24;

module.exports = function activate(/** @type {any} */ ctx) {
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const store = ctx.store.define({ version: 1, defaults: () => ({ list: [], told: 0 }) });
  const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
  const yearOf = (/** @type {any} */ ev) => Number(String(ev.startDate || "").slice(0, 4)) || 0;
  const majorsOf = (/** @type {any} */ state) => list(state.events).filter((e) => e && e.kind === "major" && !e.regionId);

  /** the clubs of every region: the average of their three best players */
  function strength(/** @type {any} */ state) {
    const squads = new Map();
    for (const p of list(state.players)) if (p && p.teamId >= 0 && !p.retired) squads.get(p.teamId)?.push(Number(p.rating) || 0) || squads.set(p.teamId, [Number(p.rating) || 0]);
    /** @type {Record<string, number[]>} */
    const by = {};
    for (const t of list(state.teams)) {
      const best = t && t.region && !t.national ? (squads.get(t.id) || []).sort((/** @type {number} */ a, /** @type {number} */ b) => b - a).slice(0, 3) : [];
      if (best.length === 3) (by[t.region] = by[t.region] || []).push(best.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0) / 3);
    }
    return Object.fromEntries(Object.entries(by).map(([r, clubs]) => [r, H.strengthOf(clubs)]));
  }

  /** nobody has played anything of this season yet (its first Open is drawn on the first day) */
  function fresh(/** @type {any} */ state) {
    const events = list(state.events).filter((e) => e && ["open", "major", "lcq", "worlds"].includes(e.kind));
    const first = events.map((e) => String(e.startDate || "")).filter(Boolean).sort()[0];
    return events.every((e) => e.stage === "pending" || (e.kind === "open" && e.startDate === first)) && !!first && String(state.currentDate || "") < first;
  }

  /** the city into the Major, and its colours into what leads up to it */
  function dress(/** @type {any} */ state, /** @type {any} */ major, /** @type {string} */ city) {
    const was = (major.visual && major.visual.host) || H.cityIn(major.name);
    major.name = was && String(major.name).includes(was) ? String(major.name).replace(was, city) : `${city} Major`;
    // (RL Career asks its own three styles first for the place: without the style the event itself says it)
    delete major.seasonStyleId;
    major.visual = H.visual(city, "major");
    for (const e of list(state.events)) if (e && e.split === major.split && (e.kind === "open" || e.kind === "lcq")) e.visual = H.visual(city, e.kind);
  }

  /** @param {any} state @param {boolean} [turn] a season has just begun */
  function look(state, turn) {
    if (!state || state.historical) return;
    const majors = majorsOf(state);
    const season = Number(state.season) || 1;
    if (!majors.length) return;
    const d = store.get(state);
    if (d.told === season) return;
    d.told = season;
    if (!turn && !fresh(state)) {
      // a career in the middle of a season (this came with an update): its cities count as used
      for (const m of majors) if (H.cityIn(m.name)) d.list.push({ season, year: yearOf(m), city: H.cityIn(m.name), region: H.REGION_OF.get(H.cityIn(m.name)) });
      return;
    }
    const worlds = list(state.events).find((e) => e && e.kind === "worlds");
    const taken = [String((worlds && worlds.visual && worlds.visual.host) || "")].filter(Boolean);
    const picked = H.pick({ years: majors.map(yearOf), strength: strength(state), where: ctx.settings.get("where", state) || "strength", past: d.list, taken });
    picked.forEach((x, i) => {
      dress(state, majors[i], x.city);
      d.list.push({ season, ...x });
    });
    d.list = d.list.slice(-KEEP);
    ctx.log.info(`season ${season}: Majors in ${picked.map((x) => `${x.city} (${x.region})`).join(" and ")}`);
    if (turn && picked.length > 1 && ctx.career && typeof ctx.career.mail === "function")
      ctx.career.mail({ title: ctx.t(L("Hier finden die Majors statt", "Where the Majors take place")), body: ctx.t(L("Die Austragungsorte der neuen Saison stehen fest: {a} und {b}.", "The host cities of the new season are set: {a} and {b}."), { a: picked[0].city, b: picked[1].city }), type: "news" }, state);
  }
  const safe = (/** @type {any} */ state, /** @type {boolean} */ turn) => {
    try {
      look(state, turn);
    } catch (e) {
      ctx.log.error("the Majors keep their cities:", e);
    }
  };

  ctx.events.on("game:career-loaded", (/** @type {any} */ e) => safe(e && e.state, false));
  if (ctx.hooks.has("league:startNextSeason")) ctx.hooks.after("league:startNextSeason", (/** @type {any} */ out, /** @type {any[]} */ args) => (safe(args[0], true), out), { anyCareer: true });
  else ctx.log.warn("game part not found: startNextSeason: the Majors keep RL Career's cities");

  return {};
};
