"use strict";

/**
 * Event formats (game window): the words for a format and the way to the main side, as RLC.eventFormats. The page is the
 * menu's (../ingame/ui/p-formats.js, opened from the season page).
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const T = ctx.eventTree;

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

  // ------------------------------------------------------------------ the game's own pages (the classic menu)

  const get = (n) => (ctx.game.has(n) ? ctx.game.get(n) : undefined);
  const call = (n, ...a) => { const f = get(n); return typeof f === "function" ? f(...a) : undefined; };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const career = () => (ctx.game.snapshot() || {}).career || {};
  /** an event with a format the game does not know (its stages are ours) */
  const own = (ev) => !!(ev && ev.fmt && !ev.key && Array.isArray(ev.stages));
  /** how an event that is not drawn yet will look, null when it is the game's own way */
  const shape = (ev) => (ev && ev.stage === "pending" && !ev.key && !ev.mode && !ev.duel && ctx.snapshot() && (ctx.snapshot().shapes || {})[ev.kind]) || null;
  /** the playoffs of an event that are not drawn yet, with this event's names; [] when there is nothing to say */
  function coming(ev) {
    const s = shape(ev) || (own(ev) && ctx.snapshot() && (ctx.snapshot().shapes || {})[ev.id]) || null;
    if (!s || (ev.slots || []).some((m) => m.id.startsWith(`E${ev.id}P-`))) return [];
    const id = (x) => x.replace(/^E\d+P-/, `E${ev.id}P-`);
    const ref = (r) => (r && r.from ? { ...r, from: id(r.from) } : r);
    return s.slots.map((m) => ({ ...m, id: id(m.id), a: ref(m.a), b: ref(m.b) }));
  }
  const missing = [];
  const around = (name, fn) => {
    try {
      ctx.hooks.around("hub:" + name, (next, ...a) => {
        try {
          return fn(next, ...a);
        } catch (e) {
          ctx.log.warn(`${name}: ${e && e.stack}`);
          return next(...a);
        }
      });
    } catch (e) {
      missing.push(name);
    }
  };
  // the bracket: the game knows its own four, by the names of their matches. Of any other it found the final only (issue 207)
  around("bracketSlotsFor", (next, ev) => {
    const list = coming(ev);
    return list.length || (own(ev) && !(ev.slots || []).some((m) => m.id.startsWith(`E${ev.id}P-`))) ? list : next(ev);
  });
  // (the game colours by the half a seed is in; with four of twelve in the upper bracket that is wrong)
  around("bracketZone", (next, ev, m) => {
    const zone = next(ev, m);
    return zone && (own(ev) || shape(ev)) && m ? (m.stage === "lower" ? "low" : m.stage === "upper" ? "up" : zone) : zone;
  });
  around("bracketPlanFor", (next, ev) => {
    if (!own(ev) && !shape(ev)) return next(ev);
    const plan = T.planOf(ev, (call("bracketSlotsFor", ev) || []).filter((m) => !m.bye));
    return plan.length ? plan : next(ev);
  });
  around("bracketArtHtml", (next, ev, ...rest) => {
    const html = next(ev, ...rest);
    if (typeof html !== "string" || (!own(ev) && !shape(ev))) return html;
    const plan = call("bracketPlanFor", ev) || [];
    const last = (ev.stages || [])[(ev.stages || []).length - 1];
    if (own(ev) && !plan.length) return `<div class="gfx-none">${esc(t(L("Dieses Format hat keine Playoffs: Die Tabelle entscheidet.", "This format has no playoffs: the table decides.")))}</div>`;
    const cols = plan.length ? Math.max(...plan.map((x) => x.col)) + 1 : 1;
    const wide = html.replace('class="brk-board"', `class="brk-board rlcf-board" style="--rlcf-cols:${cols}"`);
    return last && last.t !== "hybrid" ? wide.replace(/(<div class="gfx-title">)[^<]*/, (_, a) => a + esc(t(L("PLAYOFF-BAUM", "PLAYOFF BRACKET")))) : wide;
  });
  // the groups: how many go through, a Swiss stage is no "Group A", and the draw's shape before it is made
  around("groupZone", (next, ev, i) => (own(ev) ? T.zoneOf(ev, i) : next(ev, i)));
  around("groupPlan", (next, ev) => {
    const s = shape(ev);
    return s ? { count: Math.max(1, s.groups), size: Math.ceil(s.size / Math.max(1, s.groups)) } : next(ev);
  });
  around("placeholderField", (next, ev) => {
    const s = shape(ev);
    const field = next(ev);
    if (!s || !Array.isArray(field) || field.length >= s.size) return s && Array.isArray(field) ? field.slice(0, s.size) : field;
    return [...field, ...Array.from({ length: s.size - field.length }, (_, i) => t(L("Setzplatz {n}", "Seed {n}"), { n: field.length + i + 1 }))];
  });
  const swiss = (ev) => (own(ev) ? ev.stages.some((s) => s.t === "swiss") && ev.groups.length === 1 : !!(shape(ev) || {}).swiss);
  around("groupsArtHtml", (next, ev, ...rest) => {
    const html = next(ev, ...rest);
    return typeof html === "string" && swiss(ev) ? html.replace(/(<div class="gfx-grouphead"><span>)[^<]*/, (_, a) => a + "SWISS") : html;
  });
  around("standGroupsTableHtml", (next, ev, ...rest) => {
    const html = next(ev, ...rest);
    if (typeof html !== "string") return html;
    return (swiss(ev) ? html.replace(/(<div class="sb-grouphead">)[^<]*/, (_, a) => a + "Swiss") : html) + below(ev);
  });
  around("userPath", (next, ev) => {
    if (!own(ev) || ev.stage !== "playoffs") return next(ev);
    const st = ev.stages[ev.stages.length - 1];
    return next({ ...ev, playoffSeeds: (((st || {}).parts || [])[0] || {}).seeds || [] });
  });

  // ------------------------------------------------------------------ whom you can meet next (issue 208)

  const teamOf = (id) => call("teamById", id) || (career().teams || []).find((x) => x.id === id) || { id, name: "?" };
  const crest = (x) => { try { return call("crest", x, "small") || ""; } catch (e) { return ""; } };
  /** a list of clubs in a sentence: "A or B" @param {string[]} names */
  const or = (names) => (names.length < 2 ? names[0] || "" : names.slice(0, -1).join(", ") + t(L(" oder ", " or ")) + names[names.length - 1]);
  const END = {
    through: L("Weiter in die Playoffs", "Through to the playoffs"),
    title: L("Turniersieg", "You win the event"),
    second: L("Platz 2", "Second place"),
    thirdPlace: L("Platz 3", "Third place"),
    out: L("Ausgeschieden", "Knocked out"),
  };
  /**
   * What is ahead of a club, ready for a page: [{ key, title, opp: [club ids], text, bestOf }]
   * key: "now" | "win" | "lose" | "left"
   */
  function aheadOf(ev, me) {
    const a = T.ahead(ev, me);
    if (!a) return [];
    if (a.kind === "table")
      return a.left.map((x, i) => ({ key: i ? "left" : "now", title: i ? (i === 1 ? t(L("Danach", "After that")) : t(L("Dann", "Then"))) : t(L("Als Nächstes", "Next")), opp: x.opp == null ? [] : [x.opp], text: x.opp == null ? t(L("Noch offen", "Not known yet")) : "", bestOf: x.bestOf }));
    const step = (key, title, x) => ({ key, title, opp: x.opp || [], text: END[x.to] ? t(END[x.to]) : (x.opp || []).length ? (x.to === "third" ? t(L("Spiel um Platz 3", "Match for third place")) : "") : t(L("Noch offen", "Not known yet")), bestOf: x.bestOf || null });
    return [
      { key: "now", title: t(L("Als Nächstes", "Next")), opp: a.now.opp, text: a.now.opp.length ? "" : t(L("Noch offen", "Not known yet")), bestOf: a.now.bestOf },
      step("win", t(L("Wenn du gewinnst", "If you win")), a.win),
      step("lose", t(L("Wenn du verlierst", "If you lose")), a.lose),
    ];
  }

  const chip = (id) => { const x = teamOf(id); return `<span class="rlcf-club" data-action="club-detail" data-team="${id}">${crest(x)}<b>${esc(x.name)}</b></span>`; };
  function aheadHtml(ev) {
    const rows = aheadOf(ev, career().userTeamId);
    if (!rows.length) return "";
    const or1 = `<i>${esc(t(L("oder", "or")))}</i>`;
    return `<div class="rlcf-ahead">${rows.map((r) => `<div class="rlcf-step ${r.key}"><small>${esc(r.title)}${r.bestOf ? ` · Bo${r.bestOf}` : ""}</small><div>${r.opp.length ? r.opp.slice(0, 4).map(chip).join(or1) : ""}${r.text ? `<em>${esc(r.text)}</em>` : ""}</div></div>`).join("")}</div>`;
  }

  /** who will stand in an empty place: "Winner A / B", "Loser A / B" */
  function waits(ev, slots, ref) {
    if (!ref || !ref.from) return "–";
    const m = slots.find((x) => x.id === ref.from);
    const known = m && m.teamA != null && m.teamB != null ? [m.teamA, m.teamB].map((id) => { const x = teamOf(id); return x.abbrev || x.name; }).join(" / ") : "";
    return t(ref.take === "winner" ? L("Sieger {n}", "Winner {n}") : L("Verlierer {n}", "Loser {n}"), { n: known }).trim();
  }
  const ROW = 62;
  /** the bracket of a group, as Liquipedia draws it: upper rounds, lower rounds, who is through */
  function groupTreeHtml(ev, g) {
    const tree = T.groupTree(ev, g.prefix);
    if (!tree) return "";
    const slots = tree.matches.map((x) => x.m);
    const me = career().userTeamId;
    const n = tree.cols + 1;
    const x = (c) => (c / n) * 100;
    const w = 100 / n - 3;
    const side = (m, id, ref) => {
      const team = id == null ? null : teamOf(id);
      const s = m.winner != null && team ? call("tieScore", m, id) : null;
      return `<div class="rlcf-side${m.winner != null && m.winner === id ? " won" : m.winner != null ? " lost" : ""}${id != null && id === me ? " mine" : ""}">${team ? crest(team) : "<u></u>"}<b>${esc(team ? team.name : waits(ev, slots, ref))}</b><em>${s ? s.won : ""}</em></div>`;
    };
    const mid = (r) => (r + 0.5) * ROW;
    const lines = [];
    for (const a of tree.matches) {
      const to = tree.matches.find((b) => b !== a && [b.m.a, b.m.b].some((r) => r && r.from === a.m.id && r.take === "winner"));
      const x1 = x(a.col) + w;
      const x2 = x(to ? to.col : n - 1);
      const y1 = mid(a.row);
      const y2 = to ? mid(to.row) : y1;
      lines.push(`<path d="M${x1} ${y1}H${x2 - 1.5}V${y2}H${x2}" vector-effect="non-scaling-stroke"/>`);
    }
    const heads = [];
    for (const low of [false, true]) {
      const list = tree.matches.filter((b) => b.low === low);
      if (!list.length) continue;
      const top = Math.min(...list.map((b) => b.row));
      const words = low ? L("Lower Bracket, Runde {n}", "Lower bracket, round {n}") : L("Upper Bracket, Runde {n}", "Upper bracket, round {n}");
      for (const c of [...new Set(list.map((b) => b.col))]) heads.push([x(c), top, t(words, { n: c + 1 })]);
      heads.push([x(n - 1), top, t(L("Weiter", "Through"))]);
    }
    const box = (a) => `<div class="rlcf-m${a.m.winner == null && a.m.teamA != null && a.m.teamB != null ? " open" : ""}" style="left:${x(a.col)}%;width:${w}%;top:${a.row * ROW + 6}px">${side(a.m, a.m.teamA, a.m.a)}${side(a.m, a.m.teamB, a.m.b)}</div>`;
    const on = tree.matches.filter((a) => a.on).map((a) => {
      const team = a.m.winner == null ? null : teamOf(a.m.winner);
      return `<div class="rlcf-m rlcf-on" style="left:${x(n - 1)}%;width:${w}%;top:${mid(a.row) - 13}px"><div class="rlcf-side${team ? " won" : ""}${team && team.id === me ? " mine" : ""}">${team ? crest(team) : "<u></u>"}<b>${esc(team ? team.name : "–")}</b></div></div>`;
    });
    const tall = tree.rows * ROW;
    return `<div class="rlcf-group"><div class="rlcf-head">${esc(t(L("Gruppe {g}", "Group {g}"), { g: g.letter }))}</div><div class="rlcf-tree" style="height:${tall}px"><svg viewBox="0 0 100 ${tall}" preserveAspectRatio="none" aria-hidden="true">${lines.join("")}</svg>${heads.map(([l, r, s]) => `<span class="rlcf-round" style="left:${l}%;width:${w}%;top:${r * ROW - 20}px">${esc(s)}</span>`).join("")}${tree.matches.map(box).join("")}${on.join("")}</div></div>`;
  }
  const below = (ev) => {
    const groups = ev && !ev.key ? T.groupsOf(ev) : [];
    const me = career().userTeamId;
    // (your own group first; nobody reads eight of them at once)
    const mine = groups.filter((g) => g.seeds.includes(me));
    const show = [...mine, ...groups.filter((g) => !mine.includes(g))].slice(0, 4);
    return show.length ? `<div class="rlcf-groups">${show.map((g) => groupTreeHtml(ev, g)).join("")}</div>` : "";
  };
  // (only on the event's own page: the small pictures of the home page and the news keep the tables alone)
  around("eventPanelHtml", (next, ev, ...rest) => {
    const html = next(ev, ...rest);
    if (typeof html !== "string" || !ev || ev.duel || ev.key) return html;
    const at = html.indexOf('<div class="ev-gfx tall">');
    const first = html.indexOf('<div class="ev-gfx">');
    if (at < 0 || first < 0) return html;
    return html.slice(0, first) + aheadHtml(ev) + html.slice(first, at) + below(ev) + html.slice(at);
  });
  if (missing.length) ctx.log.warn(`game part not found: ${missing.join(", ")} (an event with a format of its own is not drawn in full there)`);
  // (these are the game's own pages, outside of our windows: a style of the document)
  const css = document.createElement("style");
  css.id = "rlcf-style";
  css.textContent = `
.rlcf-board { min-width: calc(var(--rlcf-cols, 4) * 190px); }
.gfx-bracket:has(.rlcf-board) { overflow-x: auto; }
.rlcf-ahead { display: grid; grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); gap: 10px; margin-top: 14px; }
.rlcf-step { padding: 10px 14px; border-radius: 10px; background: rgba(127,140,160,.12); border-left: 4px solid rgba(127,140,160,.6); }
.rlcf-step.win { border-left-color: #2fbf71; } .rlcf-step.lose { border-left-color: #e5534b; } .rlcf-step.now { border-left-color: #387aff; }
.rlcf-step small { display: block; margin-bottom: 6px; opacity: .75; }
.rlcf-step > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.rlcf-step i { font-style: normal; opacity: .6; } .rlcf-step em { font-style: normal; font-weight: 700; }
.rlcf-club { display: inline-flex; align-items: center; gap: 7px; cursor: pointer; }
.rlcf-groups { display: grid; grid-template-columns: repeat(auto-fit, minmax(620px, 1fr)); gap: 26px 34px; margin: 20px 0 6px; }
.rlcf-head { font-weight: 800; margin-bottom: 30px; }
.rlcf-tree { position: relative; }
.rlcf-tree svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; } .rlcf-tree path { fill: none; stroke: currentColor; stroke-opacity: .4; stroke-width: 1.5; }
.rlcf-round { position: absolute; font-size: 11px; font-weight: 700; opacity: .65; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rlcf-m { position: absolute; border-radius: 6px; overflow: hidden; background: rgba(127,140,160,.16); } .rlcf-m.open { box-shadow: 0 0 0 1px rgba(56,122,255,.7); }
.rlcf-side { display: flex; align-items: center; gap: 7px; height: 25px; padding: 0 8px; } .rlcf-side + .rlcf-side { border-top: 1px solid rgba(127,140,160,.25); }
.rlcf-side b { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; font-size: 13px; } .rlcf-side em { font-style: normal; font-weight: 800; }
.rlcf-side.won b { font-weight: 800; } .rlcf-side.lost { opacity: .55; } .rlcf-side.mine { background: rgba(96,165,250,.28); opacity: 1; }
.rlcf-side u { width: 16px; height: 16px; } .rlcf-side .crest, .rlcf-side img { width: 16px; height: 16px; }
`;
  const old = document.getElementById(css.id);
  if (old) old.remove();
  document.head.append(css);

  if (typeof RLC !== "undefined")
    RLC.eventFormats = {
      /** the pages in Rocket League: the bracket of a group and what is ahead of a club */
      groupsOf: T.groupsOf,
      /** the event with the playoffs it will have, before they are drawn */
      whole: (ev) => {
        const list = own(ev) ? coming(ev) : [];
        const last = list.length ? ev.stages[ev.stages.length - 1] : null;
        return last ? { ...ev, slots: (ev.slots || []).concat(list), stages: ev.stages.map((s) => (s === last && !s.key ? { ...s, key: "P" } : s)) } : ev;
      },
      groupTree: T.groupTree,
      zoneOf: T.zoneOf,
      aheadOf,
      or,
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
