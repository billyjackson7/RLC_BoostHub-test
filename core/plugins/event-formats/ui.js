"use strict";

/**
 * Event formats (game window): the words for a format and the way to the main side, as RLC.eventFormats. The page is the
 * menu's (../ingame/ui/p-formats.js, opened from the season page).
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);

  const KIND = {
    open: L("Opens", "Opens"),
    major: L("Majors", "Majors"),
    lcq: L("Last Chance Qualifier", "Last Chance Qualifier"),
    worlds: L("Weltmeisterschaft", "World Championship"),
    ewc: L("Esports World Cup", "Esports World Cup"),
  };
  const STAGE = {
    gsl: L("{g} GSL-Gruppen", "{g} GSL groups"),
    gsl1: L("GSL-Gruppe", "GSL group"),
    rr: L("{g} Gruppen", "{g} groups"),
    rr1: L("Jeder gegen jeden", "Round robin"),
    swiss: L("Swiss", "Swiss"),
    cut: L("Qualifikation", "Qualifier"),
    wide: L("Offenes Bracket", "Open bracket"),
    se: L("K.-o.", "Knockout"),
    de: L("Upper + Lower", "Upper + lower"),
    hybrid: L("RLCS-Bracket", "RLCS bracket"),
    page: L("Playoffs", "Playoffs"),
  };
  const WHY = {
    clubs: L("Geht nicht: {region} hat nur {n} Clubs.", "Not possible: {region} has only {n} clubs."),
    days: L("Geht nicht: {n} Runden sind zu viel für {d} Tage. Kürzere Serien oder ein kürzeres Format.", "Not possible: {n} rounds are too many for {d} days. Shorter series or a shorter format."),
    host: L("Die Formate legt der Host fest.", "The host decides the formats."),
    career: L("Dafür braucht es eine offene Karriere.", "This needs an open career."),
    kind: L("Dieses Event gibt es in dieser Saison nicht.", "There is no such event this season."),
  };

  /** the name of a stage: "2 GSL groups" */
  const stage = (s, i, all) => {
    const last = i === all.length - 1;
    const key = s.type === "se" && !last ? "cut" : s.type === "de" && !last ? "wide" : ["gsl", "rr"].includes(s.type) && (s.groups || 1) < 2 ? s.type + "1" : s.type;
    return t(STAGE[key] || STAGE.page, { g: s.groups || 1 });
  };
  /** a format in one line: "2 GSL groups, RLCS bracket" */
  const words = (x) => x.stages.map(stage).join(", ");
  /** what a stage is about: "16 teams, 8 through · Bo5" */
  const about = (s, i, all) => {
    const n = s.expect ? t(L("{n} Teams", "{n} teams"), { n: s.expect }) : "";
    const on = s.advance ? t(L("{n} weiter", "{n} through"), { n: s.advance }) : "";
    const bo = s.final && s.final !== s.bo ? `Bo${s.bo}, ${t(L("Final", "Final"))} Bo${s.final}` : `Bo${s.bo}`;
    return [[n, on].filter(Boolean).join(", "), bo].filter(Boolean).join(" · ");
  };

  // the race to a World Championship with places per region is run in your region, not in the ranking of the world
  try {
    ctx.hooks.around("hub:qualCut", (next, ...args) => {
      const cut = next(...args);
      const slots = cut && cut.world && ctx.snapshot() && ctx.snapshot().worlds;
      if (!slots) return cut;
      const c = (ctx.game.snapshot() || {}).career || {};
      const own = (c.teams || []).find((x) => x.id === c.userTeamId);
      return { n: slots[(own && own.region) || c.userRegion] || 1, target: cut.target };
    });
  } catch (e) {
    ctx.log.warn("game part not found: qualCut (the race to the World Championship is shown for all regions together)");
  }

  if (typeof RLC !== "undefined")
    RLC.eventFormats = {
      view: () => ctx.invoke("view"),
      preview: (q) => ctx.invoke("preview", q),
      save: (q) => ctx.invoke("save", q),
      /** what is changed in this career: { rules, next, worlds }, null in one nobody touched */
      now: () => ctx.snapshot() || null,
      why: (r) => (r && WHY[r.why] ? t(WHY[r.why], r.vars || {}) : ""),
      name: (kind) => (KIND[kind] ? t(KIND[kind]) : ""),
      stage,
      words,
      about,
    };
};
