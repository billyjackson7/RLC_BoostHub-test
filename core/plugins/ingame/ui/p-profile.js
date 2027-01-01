"use strict";

/**
 * The history in the profiles, drawn for this menu: a player's seasons, clubs, titles; a club's players in and out.
 * What it says comes from the plugin "profiles" (RLC.profiles: data and words); without it nothing of this shows.
 * The squad, the transfers (p-team.js) and the stats (p-stats.js) put it into their pages.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;
  const P = () => RLC.profiles;

  /** what we know, or null while it is on its way: the page is drawn again when it is there */
  function ask(kind, id, page) {
    const have = P().peek(kind, id);
    if (have) return have;
    P().get(kind, id).then((d) => d && page.draw());
    return null;
  }
  const place = (x) => (x.title ? h("i", { class: "st-place p1" }, "1") : x.label);
  const note = (s) => (s ? ig.line(s, "dim") : null);
  const chips = (n) => {
    const all = P().titleList(n);
    return all.length ? ig.big(all.map(([value, label]) => ({ value: String(value), label, cls: "st-top" }))) : null;
  };
  const club = (id) => (id >= 0 ? () => ig.act({ action: "club-detail", team: id }) : null);

  /** trivia, as on a wiki page (plugin legend); records in gold */
  const trivia = (d) => ((d.trivia || []).length ? ig.panel(P().WORD.trivia, ...d.trivia.map((x) => ig.line(x.text, x.record ? "pr-rec" : ""))) : null);

  /** a player: seasons and titles on the left (wide), the way through the clubs on the right */
  function player(id, page, key) {
    const d = ask("player", id, page);
    if (!d) return { wide: true, left: { nodes: [] }, right: { nodes: [] } };
    const W = P().WORD;
    const num = (label, w) => ({ label, w });
    const seasons = ig.table(
      [num(W.season, "104px"), { label: W.club, left: true }, num(W.ovr, "70px"), num(L("Spiele", "Games"), "84px"), num(L("Tore", "Goals"), "80px"), num(L("Vorl.", "Assists"), "90px"), num(L("Paraden", "Saves"), "100px"), num("MVP", "70px")],
      d.seasons.map((r, i) => {
        const last = r.clubs[r.clubs.length - 1];
        return { key: `${key}/s${r.season}`, first: !i, me: r.now, run: club(last ? last.id : -1), cells: [P().seasonText(r), P().clubsText(r), h("b", null, P().ovrText(r, id)), r.stats.games, r.stats.goals, r.stats.assists, r.stats.saves, r.stats.mvps] };
      })
    );
    const won = d.honours.length
      ? ig.panel(
          W.honours,
          ig.table(
            [num(W.season, "104px"), { label: W.event, left: true }, { label: W.club, left: true, w: ".6fr" }, num(W.place, "84px")],
            d.honours.map((x, i) => ({ cells: [P().seasonText(x), P().eventText(x), x.club || "–", place(x)], cls: x.title ? "pr-won" : "", key: `${key}/h${i}`, run: club(x.clubId == null ? -1 : x.clubId) }))
          )
        )
      : null;
    const moves = d.moves.length
      ? ig.panel(
          W.moves,
          h("div", { class: "g-cards g-rows" }, d.moves.map((m, i) => ig.row({ key: `${key}/m${i}`, i, title: P().clubText(m.to, m.toName), sub: [P().whenText(m), t(L("von {c}", "from {c}"), { c: P().clubText(m.from, m.fromName) })].join(" · "), side: P().feeText(m), run: club(m.to) || (() => {}) })))
        )
      : null;
    return {
      wide: true,
      left: { nodes: ig.scroll(key + "/l", ig.panel(W.seasons, seasons, note(P().notes(d, true))), won) },
      right: { nodes: ig.scroll(key + "/r", d.titles.all ? ig.panel(W.titles, chips(d.titles)) : null, trivia(d), moves, moves || won ? null : ig.empty("calendar", W.none)) },
    };
  }

  /** a club: who came and who went, a panel for the right side; null when nobody did (or it is not known yet) */
  function transfers(id, page, key) {
    const d = P() ? ask("team", id, page) : null;
    if (!d || (!d.moves.length && !(d.trivia || []).length)) return null;
    const W = P().WORD;
    if (!d.moves.length) return trivia(d);
    const list = ig.panel(
      W.transfers,
      h(
        "div",
        { class: "g-cards g-rows" },
        d.moves.slice(0, 20).map((m, i) =>
          ig.row({
            key: `${key}/t${i}`,
            i,
            title: m.name,
            sub: [t(m.in ? W.in : W.out), P().date(m.date), m.in ? P().clubText(m.from, m.fromName) : P().clubText(m.to, m.toName)].join(" · "),
            side: P().feeText(m),
            run: m.here ? () => ig.act({ action: "player-detail", pid: m.pid }) : () => {},
          })
        )
      ),
      d.late ? note(P().notes(d, false)) : null
    );
    const facts = trivia(d);
    return facts ? [facts, list] : list;
  }

  /** a player's six attributes in one row (plugin "attributes"), or null: nobody, or a rating nobody has scouted */
  ig.attrs = (id) => {
    const A = typeof RLC !== "undefined" ? RLC.attributes : null;
    const v = A ? A.of(id) : null;
    return v ? h("div", { class: "pt-line4" }, A.KEYS.map((k) => h("div", null, h("b", null, v[k]), h("small", null, t(A.LABEL[k].k))))) : null;
  };
  /**
   * The way into the Wiki (plugin profiles, in the browser), the same small button everywhere: { player | team | event | match }.
   * A page about one thing gets it beside "Back" by itself (own.js asks wikiAt), from what it was opened with or `wiki`.
   */
  const site = () => (P() && P().site && P().site.there() ? P().site : null);
  ig.wiki = (at, key) => (at && site() ? ig.btn2("wiki/" + (key || site().pathOf(at)), "globe", "Wiki", () => site().open(at)) : null);
  ig.wikiKey = (e) => (e && P() && P().site ? { event: P().site.keyOf(e) } : null);
  const about = (sub) => {
    if (!sub) return null;
    if (sub.wiki) return sub.wiki;
    if (sub.kind === "event" && sub.key) return { event: sub.key, season: sub.season };
    if (sub.kind === "team" && sub.id >= 0) return { team: sub.id };
    const id = sub.pid != null ? sub.pid : sub.id;
    return ["player", "past"].includes(sub.kind) && Number.isInteger(id) && id >= 0 ? { player: id } : null;
  };
  /** @param {HTMLElement} el the page's screen with its head @param {any} sub the page inside the page @param {any} [out] what it draws */
  ig.wikiAt = (el, sub, out) => {
    const at = (out && out.wiki) || about(sub);
    const head = at && site() && el.querySelector(".g-head");
    if (head) head.append(h("button", { class: "g-chip g-glass g-wiki mv", "data-focus-key": "wiki/head", onclick: () => site().open(at) }, ctx.icon("globe", 18), h("span", null, "Wiki")));
  };
  ig.past = { on: () => typeof RLC !== "undefined" && !!RLC.profiles, player, transfers, title: L("Verlauf", "History") };
};
