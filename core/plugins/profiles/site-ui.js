"use strict";

/**
 * The Wiki in the browser (../browser/ui.js, tab "wiki"): a site about this career's own world. site.js, in the main process,
 * makes its pages; here they are drawn. A page is an address ("player/zen"), and everything that is a name leads to one.
 *
 * RLC.profiles.site:  mount(body, { go, put, close }) for the browser, open({ player | team | event | path }) for everybody else,
 * button(...) the one link every other page shows.
 */
module.exports = function activate(ctx) {
  const P = () => (typeof RLC !== "undefined" ? RLC.profiles : null);
  if (!P() || !ctx.dom) return;
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const css = ctx.profilesSiteStyle || (typeof require === "function" ? require("./site-style") : "");
  // (past the look of the menu inside Rocket League, which dresses every colour that comes through ctx.ui.addStyle)
  for (const at of [RLC.shell, RLC.shell && RLC.shell.overlays]) if (at && at.addStyle) at.addStyle(css);
  const list = (x) => (Array.isArray(x) ? x : []);
  const get = (n) => (ctx.game.has(n) ? ctx.game.get(n) : undefined);
  const safe = (fn, or) => {
    try {
      const x = fn();
      return x == null ? or : x;
    } catch (e) {
      return or;
    }
  };
  const snap = () => safe(() => ctx.game.snapshot(), null) || {};
  const fold = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

  // ------------------------------------------------------------------ words

  const W = {
    nav: { players: L("Spieler", "Players"), teams: L("Teams", "Teams"), events: L("Turniere", "Events"), transfers: L("Wechsel", "Transfers"), seasons: L("Saisons", "Seasons") },
    find: L("Spieler, Team, Turnier", "Player, team, event"),
    none: L("Diese Seite gibt es nicht", "There is no such page"),
    kind: { worlds: L("Weltmeisterschaft", "World Championship"), major: L("Major", "Major"), open: L("Open", "Open"), lcq: L("Qualifikation", "Qualifier"), ewc: L("Esports World Cup", "Esports World Cup"), worldcup: L("World Cup", "World Cup"), finals: L("Finals", "Finals"), cup: L("Cup", "Cup"), rlcs: L("RLCS", "RLCS"), league: L("Liga", "League") },
    round: { final: L("Final", "Final"), semi: L("Halbfinals", "Semi-finals"), quarter: L("Viertelfinals", "Quarter-finals"), third: L("Spiel um Platz 3", "Third place"), upfinal: L("Upper Final", "Upper final"), lowfinal: L("Lower Final", "Lower final"), up: L("Upper Runde {n}", "Upper round {n}"), low: L("Lower Runde {n}", "Lower round {n}"), round: L("Runde {n}", "Round {n}") },
    stage: { playoffs: L("Playoffs", "Playoffs"), groups: L("Gruppen", "Groups"), swiss: L("Swiss", "Swiss stage"), open: L("Qualifikation", "Qualifier") },
    at: { group: L("Gruppen", "Groups"), final: L("Final", "Final"), semi: L("Halbfinal", "Semi-final"), quarter: L("Viertelfinal", "Quarter-final"), third: L("Spiel um Platz 3", "Third place"), upper: L("Upper Bracket", "Upper bracket"), lower: L("Lower Bracket", "Lower bracket") },
  };
  const seasonText = (s) => (!s ? "" : s.label || t(L("Saison {n}", "Season {n}"), { n: s.n }));
  const num = (n) => ctx.ui.number(n);
  const money = (n) => (n ? ctx.ui.money(n) : "–");
  const date = (iso) => (!iso ? "" : /^\d{4}$/.test(iso) ? iso : P().date(iso));
  const lang = () => (typeof RLC !== "undefined" && RLC.i18n ? RLC.i18n.language : "en");
  function short(iso, year) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return "";
    return safe(() => new Intl.DateTimeFormat(lang() === "de" ? "de-CH" : lang() === "en" ? "en-GB" : lang(), { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))), iso);
  }
  /** "18 to 22 Feb 2027", in as few signs as it takes */
  const span = (a, b) => (!b || a === b ? short(a, true) : `${a.slice(0, 7) === b.slice(0, 7) ? String(Number(a.slice(8, 10))) + (lang() === "de" ? "." : "") : short(a, a.slice(0, 4) !== b.slice(0, 4))} – ${short(b, true)}`);
  /** somebody was there when the career began, and nobody knows since when */
  const earlier = (began) => t(L("vor {y}", "before {y}"), { y: String(began || "").slice(0, 4) });
  const nationText = (n) => (n ? safe(() => get("nationText")(n), n) || n : "");
  const regionText = (id) => {
    const r = id && P().page ? P().page.regionName(id) : "";
    return r && r !== "–" ? r : String(id || "").toUpperCase();
  };
  const evName = (n) => {
    const A = typeof RLC !== "undefined" && RLC.archives;
    return A && A.evName ? A.evName(n) : t({ en: String(n || "") });
  };

  // ------------------------------------------------------------------ pictures

  const logoSrc = (logo) => (logo ? safe(() => get("logoSrc")(logo), "") : "");
  /** the user's own picture is the one of their profile */
  const avatar = () => { const s = snap(); const c = s.career || {}; return (s.social && s.social.profile && s.social.profile.avatar) || (c.profile && c.profile.avatar) || ""; };
  const face = (id) => (id == null ? "" : id === (snap().career || {}).userPlayerId && avatar() ? avatar() : safe(() => { const f = (snap().photoById || {})[id]; return f ? f.src || "players/" + f.file : ""; }, ""));
  const flagOf = (n) => { const f = n && (snap().flags || {})[n]; return f ? "flags/" + encodeURI(f) : ""; };
  const flag = (n) => { const src = flagOf(n); return src ? h("img", { class: "wk-flag", src, alt: "", title: nationText(n), loading: "lazy" }) : null; };
  function crest(c, size) {
    const box = h("span", { class: ["wk-crest", size], "aria-hidden": "true" });
    const letters = () => ((box.textContent = String((c && (c.a || c.n)) || "?").slice(0, 3).toUpperCase()), box.classList.add("txt"));
    const src = c ? (c.nation ? flagOf(c.nation) : logoSrc(c.l)) : "";
    if (!src) return letters(), box;
    const img = h("img", { src, alt: "", draggable: "false", loading: "lazy" });
    img.addEventListener("error", letters);
    box.append(img);
    return box;
  }

  // ------------------------------------------------------------------ the site in a place of the browser

  /** @param {HTMLElement} body @param {{ go: (page: string) => void, put: (page: string) => void }} nav */
  function mount(body, nav) {
    const root = h("div", { class: "wk" });
    const bar = h("div", { class: "wk-bar" });
    const page = h("div", { class: "wk-page" });
    root.append(bar, page);
    let path = "";
    let asked = 0;
    let last = "";
    /** what a page was left with: its place, its tab, its filters */
    const kept = new Map();
    const view = (/** @type {string} */ p) => kept.get(p) || (kept.set(p, { top: 0 }), kept.get(p));
    const scroller = () => /** @type {HTMLElement | null} */ (root.closest(".bb-view"));

    // ---- names that lead somewhere

    let n = 0;
    const key = (to) => `wk/${to || "x"}/${++n}`;
    const go = (to) => (remember(), nav.go(to));
    /** where a page is left: its place, and the link that was pressed, so that Back stands on it again */
    const remember = () => {
      const el = scroller();
      const on = ctx.focus && ctx.focus.current;
      if (el) view(path).top = el.scrollTop;
      if (on && page.contains(on)) view(path).on = on.getAttribute("data-focus-key");
    };
    /** @param {string | null | undefined} to @param {any} kids @param {any} [cls] */
    const a = (to, kids, more2) => { const cls = [more2].flat().filter(Boolean).join(" "); return to ? h("button", { class: ["wk-a", cls], type: "button", "data-focus-key": key(to), onclick: () => go(to) }, kids) : h("span", { class: ["wk-a", cls] }, kids); };
    /** who and clubs of the page that is drawn */
    let D = /** @type {any} */ ({ who: {}, clubs: {} });
    const player = (id, o = {}) => {
      const x = typeof id === "object" && id ? { ...(id.p != null ? D.who[id.p] : {}), n: id.n || (D.who[id.p] || {}).n, ...(id.p == null && id.to ? { to: id.to } : {}) } : D.who[id];
      if (!x) return h("span", { class: "wk-dim" }, "–");
      return a(x.to, [o.bare ? null : flag(x.f), h("span", null, x.n)], [x.me && "me", o.cls]);
    };
    const club = (id, o = {}) => {
      const x = id == null ? (o.name ? { n: o.name, to: o.to } : null) : id < 0 ? null : D.clubs[id];
      if (!x) return h("span", { class: "wk-dim" }, o.none || "–");
      // the side of a 1v1 or 2v2: its people
      if (x.duel && x.duel.length === 1 && D.who[x.duel[0]]) return player(x.duel[0], o);
      return a(x.to, [x.pair ? null : crest(x, o.size), h("span", null, o.tag && x.a ? x.a : o.name || x.n)], [x.me && "me", o.cls]);
    };
    /** the biggest ones stand out in every list */
    const BIG = ["worlds", "major", "ewc", "worldcup"];
    const event = (e, o = {}) => (e ? a(e.to, h("span", null, evName(e.n)), [o.cls, BIG.includes(e.k) && !e.m && "big"]) : h("span", { class: "wk-dim" }, "–"));
    const place = (p, l) => h("span", { class: ["wk-p", p === 1 && (!l || l === "1") && "p1", p === 2 && "p2", p === 3 && "p3"] }, l || String(p));
    /** what the name of an event does not say by itself */
    const kindText = (e) => [e.k === "lcq" && e.r && !/quali|play-in|grid/i.test(e.n) ? t(W.kind.lcq) : "", e.m && !new RegExp(`${e.m}v${e.m}`).test(e.n) ? `${e.m}v${e.m}` : "", e.r ? regionText(e.r) : ""].filter(Boolean).join(" · ");

    // ---- blocks

    const sec = (title, kids, o = {}) => h("section", { class: "wk-sec" }, title ? h("h2", null, t(title), o.small ? h("small", null, o.small) : null, o.link || null) : null, kids);
    const kv = (rows) => h("div", { class: "wk-kv" }, rows.filter((r) => r && r[1] != null && r[1] !== "").map(([k, v]) => h("div", null, h("span", null, t(k)), typeof v === "string" || typeof v === "number" ? h("span", null, String(v)) : v)));
    /** @param {any[]} heads [words, class] @param {any[]} rows { cells, cls } */
    const table = (heads, rows) =>
      h("table", { class: "wk-t" }, heads.some((x) => x[0]) ? h("thead", null, h("tr", null, heads.map(([x, c, w]) => h("th", { class: c || null, style: w ? { width: w } : null }, x ? t(x) : "")))) : null,
        h("tbody", null, rows.map((r) => h("tr", { class: r.cls || null }, r.cells.map((c, i) => h("td", { class: heads[i][1] || null, style: heads[i][2] ? { "--w": heads[i][2] } : null }, c))))));
    /** a list that begins with a few lines @param {string} id @param {any[]} rows @param {number} first @param {(rows: any[]) => any} draw */
    function some(id, rows, first, draw, step = 100) {
      const v = view(path);
      const box = h("div", null);
      const fill = (focus) => {
        const max = (v.more || {})[id] || first;
        const was = box.querySelectorAll("button").length;
        box.replaceChildren(draw(rows.slice(0, max)), rows.length > max ? h("div", { class: "wk-more" }, h("button", { class: "wk-btn", type: "button", "data-focus-key": `wk/more/${id}`, onclick: () => ((v.more = { ...(v.more || {}), [id]: max === first && rows.length <= step ? rows.length : max + step }), fill(true)) }, t(rows.length - max > step ? L("Mehr zeigen", "Show more") : L("Alle {n} zeigen", "Show all {n}"), { n: num(rows.length) }))) : "");
        // the selection goes on with the first line that is new
        const next = focus && box.querySelectorAll("button")[Math.max(0, was - 1)];
        if (next && ctx.focus && !(ctx.input && ctx.input.pointer)) ctx.focus.mark(next, true);
      };
      fill();
      return box;
    }
    const top = (color, kids, more) => h("div", { class: "wk-top", style: color ? { "--wk-club": tint(color) } : null }, h("div", { class: "wk-in" }, kids), more || null);
    /** the colour of a club behind the head of a page */
    const ground = (color) => h("div", { class: "wk-ground", style: color ? { "--wk-club": tint(color) } : null, "aria-hidden": "true" });
    /** a photo fills the box, a cut-out stands in it */
    const portrait = (src, name) => { const img = h("img", { src, alt: "" }); img.addEventListener("error", () => img.replaceWith(letter(name))); img.addEventListener("load", () => img.classList.toggle("fill", img.naturalWidth > img.naturalHeight * 1.15)); return img; };
    const letter = (name) => h("span", { class: "wk-none" }, String(name || "?").slice(0, 1).toUpperCase());
    const inner = (...kids) => h("div", { class: "wk-in" }, kids);
    const credit = (on) => (on ? h("p", { class: "wk-credit" }, t(L("Daten der echten RLCS: Liquipedia Rocket League, CC BY-SA 3.0, gekürzt.", "Data of the real RLCS: Liquipedia Rocket League, CC BY-SA 3.0, shortened."))) : null);

    /** a series in a line: sides with the result between them */
    function series(m, o = {}) {
      const sc = m.s ? [h("b", null, m.s[0]), h("i", null, ":"), h("b", null, m.s[1])] : short(m.d);
      const cls = ["wk-sc", m.s ? (m.w === 0 ? "w" : "l") : "soon", o.mine && m.s && (m.w === 0 ? "won" : "lost")];
      return h("div", { class: "wk-s" }, club(m.a, { cls: m.s && m.w !== 0 && "lose", tag: o.tag }), m.to ? h("button", { class: cls, type: "button", "data-focus-key": key(m.to), "aria-label": t(L("Die Serie", "The series")), onclick: () => go(m.to) }, sc) : h("span", { class: cls }, sc), club(m.b, { cls: m.s && m.w !== 1 && "lose", tag: o.tag }));
    }
    const res = (m, mine) => { const c = ["wk-sc", m.w === 0 ? "w" : "l", mine && (m.w === 0 ? "won" : "lost")]; return h("button", { class: c, type: "button", "data-focus-key": key(m.to), onclick: () => go(m.to) }, h("b", null, m.s[0]), h("i", null, ":"), h("b", null, m.s[1])); };
    /** the last series of somebody: day, event, result, opponent */
    const matches = (rows, me) =>
      table([[L("Tag", "Day"), "d fit"], [L("Turnier", "Event"), "", "46%"], ["", "fit"], [L("Gegner", "Opponent")], ...(me ? [[L("Tore", "Goals"), "r fit"], [L("Vorl.", "Assists"), "r fit"], [L("Paraden", "Saves"), "r fit"]] : [])],
        rows.map((m) => ({ cells: [short(m.d, true), event(m.ev), res(m, true), club(m.b), ...(me ? [m.me.goals, m.me.assists, m.me.saves] : [])] })));
    const wins = (rows) => table([["", "fit"], [L("Turnier", "Event"), "", "60%"], [L("Team", "Team")], [L("Preis", "Prize"), "r fit"]], rows.map((w) => ({ cells: [place(1, "1"), a(w.year, h("span", null, `${w.event}`)), club(w.t, { name: w.team, to: w.to }), money(w.prize)] })));

    // ------------------------------------------------------------------ pages

    const PAGE = {
      home(d) {
        const row = (e) => ({ cells: [span(e.s, e.e), event(e), h("span", { class: "wk-dim" }, kindText(e)), e.win != null ? club(e.win) : e.st === "live" ? h("span", { class: "wk-tag live" }, t(L("Läuft", "Live"))) : ""] });
        const cols = [["", "d fit"], ["", "", "42%"], ["", "d"], ["", "", "26%"]];
        // before the first cup nothing is played: what comes next takes the wide side, or that stood empty
        const bare = !d.live.length && !d.last.length && !d.done.length;
        const mine = d.me.p != null || d.me.t != null ? sec(L("Deine Seiten", "Your pages"), h("div", { class: "wk-big" }, d.me.p != null ? player(d.me.p) : null, d.me.t != null ? club(d.me.t) : null)) : null;
        const next = d.next.length ? sec(L("Als Nächstes", "Coming up"), table([["", "d fit"], ["", "", "100%"], ["", "d fit"]], d.next.map((e) => ({ cells: [short(e.s), event(e), e.r ? regionText(e.r) : ""] }))), { link: a("events", h("span", null, t(L("Alle Turniere", "All events")))) }) : null;
        return [
          inner(h("div", { class: "wk-start" }, finder(true), h("p", null, [t(L("{p} Spieler", "{p} players"), { p: num(d.counts[0]) }), t(L("{n} Teams", "{n} teams"), { n: num(d.counts[1]) }), seasonText(d.season)].join("  ·  ")))),
          inner(h("div", { class: "wk-body half" },
            h("div", { class: "wk-main" },
              d.live.length ? sec(L("Läuft gerade", "On now"), table(cols, d.live.map(row))) : null,
              d.last.length ? sec(L("Letzte Ergebnisse", "Latest results"), table([["", "", "100%"], ["", "d r fit"]], d.last.map((m) => ({ cells: [series(m), event(m.ev, { cls: "dim" })] })))) : null,
              d.done.length ? sec(L("Letzte Sieger", "Latest winners"), table([["", "d fit"], ["", "", "56%"], [""]], d.done.map((e) => ({ cells: [short(e.e), event(e), winner(e)] })))) : null, bare ? [mine, next] : null),
            h("div", { class: "wk-side" },
              bare ? null : mine, bare ? null : next,
              d.top.length ? sec(L("Rangliste", "Ranking"), table([["", "n"], ["", "", "100%"], ["", "r fit"]], d.top.map((r, i) => ({ cls: (D.clubs[r.t] || {}).me && "me", cells: [i + 1, club(r.t), num(r.pts)] }))), { link: a("teams", h("span", null, t(L("Alle Teams", "All teams")))) }) : null,
              d.moves.length ? sec(L("Wechsel", "Transfers"), table([["", "", "44%"], [""]], d.moves.map((m) => ({ cells: [player(m.p), to(m.to)] }))), { link: a("transfers", h("span", null, t(L("Alle Wechsel", "All transfers")))) }) : null))),
        ];
      },

      player(d) {
        const c = d.club != null ? D.clubs[d.club] : null;
        const src = face(d.id);
        const titles = d.titles ? P().titleList(d.titles) : [];
        const way = [...d.way.map((w) => ({ c: club(w.t), y: `${w.from ? date(w.from) : earlier(d.began)} – ${w.to ? date(w.to) : t(L("heute", "today"))}` })), ...d.before.map((w) => ({ c: club(w.t, { name: w.name, to: w.link }), y: w.from === w.to ? w.from : `${w.from} – ${w.to}` }))];
        const ovr = d.id != null && P().page ? P().page.ratingOf(d.id) : "";
        return [
          ground(c && c.c), inner(h("div", { class: "wk-body" },
            h("div", { class: "wk-main" }, h("div", { class: "wk-head" }, h("h1", null, d.title), h("div", { class: "wk-sub" }, d.nation ? h("span", null, flag(d.nation), nationText(d.nation)) : null, d.club != null ? club(d.club) : h("span", null, t(d.status === "past" ? L("Spielt in dieser Karriere nicht mit", "Plays no part in this career") : d.status === "retired" ? L("Karriereende", "Retired") : L("Vereinslos", "Free agent"))), d.sub ? h("span", null, t(L("Ersatz", "Substitute"))) : null)),
              titles.length || d.awards.length ? h("div", { class: "wk-big" }, titles.map(([k, l]) => h("div", { class: "gold" }, h("b", null, k), h("span", null, l))), d.awards.length ? h("div", null, h("b", null, d.awards.length), h("span", null, t(L("Auszeichnungen", "Awards")))) : null) : null,
              d.results.length ? sec(L("Ergebnisse", "Results"), some("res", d.results, 10, (rows) => results(rows, true))) : null,
              d.seasons.length ? sec(L("Saison für Saison", "Season by season"), table([[L("Saison", "Season"), "fit"], [L("Team", "Team"), "", "34%"], ["OVR", "r"], [L("Spiele", "Games"), "r"], [L("Tore", "Goals"), "r"], [L("Vorl.", "Assists"), "r"], [L("Paraden", "Saves"), "r"], ["MVP", "r"]], d.seasons.map((r) => ({ cells: [a(r.n.to, h("span", null, seasonText(r.n))), h("span", { class: "wk-sub", style: { margin: 0 } }, r.t.length ? r.t.map((x) => club(x, { tag: r.t.length > 1 })) : "–"), P().ovrText(r, d.id), r.games, r.goals, r.assists, r.saves, r.mvps] })))) : null,
              d.last.length ? sec(L("Letzte Serien", "Latest series"), matches(d.last, true)) : null,
              d.won.length ? sec(L("Titel vor dieser Karriere", "Titles before this career"), some("won", d.won, 10, wins)) : null,
              d.awards.length ? sec(L("Auszeichnungen", "Awards"), table([[L("Saison", "Season"), "fit"], [L("Auszeichnung", "Award")]], d.awards.map((x) => ({ cells: [a(x.n.to, h("span", null, seasonText(x.n))), [x.name, x.r ? ` (${regionText(x.r)})` : ""].join("")] })))) : null,
              d.mates.length || d.foes.length ? h("div", { class: "wk-two" }, d.mates.length ? sec(L("Spielte mit", "Played with"), versus(d.mates)) : null, d.foes.length ? sec(L("Spielte gegen", "Played against"), versus(d.foes)) : null) : null,
              trivia(d.trivia)),
            h("aside", { class: "wk-box", style: c ? { "--wk-club": tint(c.c) } : null },
              h("div", { class: "wk-art" }, src ? portrait(src, d.title) : letter(d.title)),
              kv([[L("Nation", "Nation"), d.nation ? h("span", { class: "wk-a" }, flag(d.nation), h("span", null, nationText(d.nation))) : null], [L("Alter", "Age"), d.age], [L("Region", "Region"), d.region ? regionText(d.region) : null], [L("Overall", "Overall"), ovr && d.status !== "past" ? ovr : null], [L("Auto", "Car"), d.car && d.car.body], [L("Look", "Look"), d.car && d.car.look.length ? h("span", { style: { whiteSpace: "normal", padding: "8px 0" } }, d.car.look.join(", ")) : null], [L("Preisgeld", "Winnings"), d.earned ? ctx.ui.money(d.earned) : null]]),
              way.length ? [h("h3", null, t(L("Teams", "Teams"))), h("div", { class: "wk-way" }, way.map((w) => h("div", null, w.c, h("small", null, w.y))))] : null))),
        ];
      },

      team(d) {
        const c = D.clubs[d.id] || { n: d.title };
        const titles = d.titles ? P().titleList(d.titles) : [];
        return [
          ground(c.c), inner(h("div", { class: "wk-body" },
            h("div", { class: "wk-main" }, h("div", { class: "wk-head" }, h("h1", null, d.title), h("div", { class: "wk-sub" }, d.region ? h("span", null, regionText(d.region)) : null, d.gone ? h("span", null, t(L("Gibt es nicht mehr", "No longer exists"))) : d.past ? h("span", null, t(L("Spielt in dieser Karriere nicht mit", "Plays no part in this career"))) : null, d.world ? h("span", null, t(L("Platz {n} der Welt", "World no. {n}"), { n: d.world })) : null)),
              titles.length ? h("div", { class: "wk-big" }, titles.map(([k, l]) => h("div", { class: "gold" }, h("b", null, k), h("span", null, l)))) : null,
              d.roster.length ? sec(L("Kader", "Roster"), table([[L("Spieler", "Player"), "", "40%"], ["", ""], [L("Alter", "Age"), "r fit"], ["OVR", "r fit"], [L("Dabei seit", "Joined"), "r"]], d.roster.map((r) => ({ cells: [player(r.p), h("span", { class: "wk-dim" }, r.sub ? t(L("Ersatz", "Substitute")) : ""), r.age || "–", P().page ? P().page.ratingOf(r.p) : "–", r.from ? date(r.from) : earlier(d.began)] })))) : null,
              d.next.length ? sec(L("Nächste Serien", "Next series"), table([["", "d fit"], ["", "", "50%"], [""]], d.next.map((m) => ({ cells: [short(m.d, true), event(m.ev), club(m.b)] })))) : null,
              d.results.length ? sec(L("Ergebnisse", "Results"), some("res", d.results, 10, (rows) => results(rows, false))) : null,
              d.last.length ? sec(L("Letzte Serien", "Latest series"), matches(d.last)) : null,
              d.former.length ? sec(L("Frühere Spieler", "Former players"), some("former", d.former, 10, (rows) => table([[L("Spieler", "Player"), "", "30%"], [L("Dabei", "From"), ""], [L("Weg", "Left"), ""], [L("Heute", "Today"), "", "30%"]], rows.map((r) => ({ cells: [player(r.p), h("span", { class: "wk-dim" }, r.from ? date(r.from) : earlier(d.began)), h("span", { class: "wk-dim" }, date(r.to)), club(r.now)] }))))) : null,
              d.lineups ? sec(L("Line-ups", "Line-ups"), table([[L("Saison", "Season"), "fit"], [""]], d.lineups.map((x) => ({ cells: [a(x.to, h("span", null, x.label)), h("span", { class: "wk-sub", style: { margin: 0 } }, x.who.map((p) => player(p)))] })))) : null,
              d.won.length ? sec(d.past ? L("Titel", "Titles") : L("Titel vor dieser Karriere", "Titles before this career"), some("won", d.won, 10, (rows) => table([["", "fit"], [L("Turnier", "Event"), "", "44%"], [L("Line-up", "Line-up")]], rows.map((w) => ({ cells: [place(1, "1"), a(w.year, h("span", null, w.event)), h("span", { class: "wk-sub", style: { margin: 0 } }, w.who.map((p) => player(p, { bare: true })))] }))))) : null,
              trivia(d.trivia)),
            h("aside", { class: "wk-box", style: { "--wk-club": tint(c.c) } },
              h("div", { class: "wk-art crest" }, crest(c, "xl")),
              kv([[L("Region", "Region"), d.region ? regionText(d.region) : null], [L("Coach", "Coach"), d.coach ? a(d.coach.to, h("span", null, d.coach.n)) : null], [L("Weltrang", "World rank"), d.world ? "#" + d.world : null], [L("In der Region", "In the region"), d.place ? "#" + d.place : null], [L("Punkte", "Points"), d.points ? num(d.points) : null], [L("Preisgeld", "Winnings"), d.earned ? ctx.ui.money(d.earned) : null], ...d.staff.map((s) => [{ en: s.role }, s.name])]),
              d.seasons.length ? [h("h3", null, t(L("Saisons", "Seasons"))), h("div", { class: "wk-way" }, d.seasons.map((s) => h("div", null, a(s.n.to, h("span", null, seasonText(s.n))), h("small", null, [s.world ? "#" + s.world : "", s.titles ? t(s.titles === 1 ? L("1 Titel", "1 title") : L("{n} Titel", "{n} titles"), { n: s.titles }) : ""].filter(Boolean).join("  ·  ") || "–"))))] : null,
              d.foes.length ? [h("h3", null, t(L("Häufigste Gegner", "Most played opponents"))), h("div", { class: "wk-way" }, d.foes.map((f) => h("div", null, club(f.t), h("small", null, `${f.w} : ${f.g - f.w}`))))] : null))),
        ];
      },

      event(d) {
        const v = view(path);
        const c = d.champion != null ? D.clubs[d.champion] : null;
        const facts = [
          [L("Datum", "Date"), span(d.start, d.end)], d.city ? [L("Ort", "Place"), d.city] : d.host ? [L("Veranstalter", "Host"), d.host] : null,
          [L("Teams", "Teams"), d.size ? String(d.size) : null], [L("Preisgeld", "Prize pool"), d.prize ? ctx.ui.money(d.prize) : null], [L("Modus", "Mode"), d.mode !== 3 ? `${d.mode}v${d.mode}` : null], [L("MVP", "MVP"), d.mvp != null ? player(d.mvp) : null],
        ].filter((x) => x && x[1]);
        const champ = d.teams.find((x) => x.t === d.champion);
        const head = h("div", { class: "wk-ev", style: { flex: 1 } },
          h("div", null, h("h1", null, evName(d.title)), h("div", { class: "wk-sub" }, a(d.season.to, h("span", null, seasonText(d.season))), d.region ? h("span", null, regionText(d.region)) : null, d.stage === "live" ? h("span", { class: "wk-tag live" }, t(L("Läuft", "Live"))) : null),
            h("div", { class: "wk-facts" }, facts.map(([k, x]) => h("div", null, h("span", null, t(k)), typeof x === "string" ? h("b", null, x) : x)))),
          d.champion != null || d.championName ? h("div", { class: "wk-champ" }, c && !c.pair ? crest(c, "l") : null, h("div", null, h("small", null, t(L("Sieger", "Winner"))), c ? a(c.to || (c.duel && c.duel.length === 1 ? (D.who[c.duel[0]] || {}).to : null), h("span", null, c.n)) : h("b", null, d.championName), champ && champ.who.length && !(c && c.duel && c.duel.length === 1) ? h("div", { class: "wk-who" }, champ.who.slice(0, d.mode).map((p) => player(p, { bare: true }))) : null)) : null);
        // the parts of the event: a bracket first, it says the most
        const tree = d.stages.filter((s) => s.kind === "tree");
        const rest = d.stages.filter((s) => s.kind !== "tree");
        const parts = [
          ...tree.map((s, i) => ({ id: "tree" + i, title: tree.length > 1 && i < tree.length - 1 ? W.stage.open : W.stage.playoffs, draw: () => bracket(s.tree, "tree" + i) })),
          ...(rest.length ? [{ id: "groups", title: rest.every((s) => s.kind === "swiss") ? W.stage.swiss : W.stage.groups, draw: () => rest.map((s) => stage(s, rest.length > 1)) }] : []),
          d.standings.length ? { id: "places", title: L("Platzierungen", "Placings"), draw: () => places(d) } : null,
          d.teams.length ? { id: "teams", title: L("Teams", "Teams"), draw: () => h("div", { class: "wk-teams" }, d.teams.map((x) => h("div", { class: ["wk-team", x.t === d.champion && "first"] }, h("div", { class: "wk-h" }, club(x.t), ((s) => (s ? place(s.p, s.l) : null))(d.standings.find((s) => s.t === x.t))), h("div", null, x.who.map((p) => player(p)))))) } : null,
          d.best.length ? { id: "best", title: L("Beste Spieler", "Best players"), draw: () => table([["#", "n"], [L("Spieler", "Player"), "", "26%"], [L("Team", "Team"), "", "26%"], [L("Score pro Spiel", "Score a game"), "r"], [L("Tore", "Goals"), "r"], [L("Vorl.", "Assists"), "r"], [L("Paraden", "Saves"), "r"], [L("Spiele", "Games"), "r"]], d.best.map((x, i) => ({ cells: [i + 1, player(x.p), club(x.t), h("b", null, num(x.avg)), x.goals, x.assists, x.saves, x.g] }))) } : null,
          d.winners.length ? { id: "winners", title: L("Frühere Sieger", "Past winners"), draw: () => table([[L("Saison", "Season"), "fit"], [L("Turnier", "Event"), "", "44%"], [L("Sieger", "Winner")]], d.winners.map((w) => ({ cells: [a(w.y.to, h("span", null, seasonText(w.y))), event(w), winner(w)] }))) } : null,
        ].filter(Boolean);
        const box = h("div", null);
        const tabs = h("div", { class: "wk-tabs" });
        const show = (id, first) => {
          const now = parts.find((p) => p.id === id) || parts[0];
          if (!now) return box.replaceChildren(h("div", { class: "wk-empty" }, h("b", null, t(L("Noch nicht ausgelost", "Not drawn yet"))), h("span", null, t(L("Beginnt am {d}.", "Begins on {d}."), { d: date(d.start) }))));
          v.part = now.id;
          for (const b of tabs.querySelectorAll("button")) b.classList.toggle("on", b.dataset.part === now.id);
          const x = now.draw();
          box.replaceChildren(...(Array.isArray(x) ? x : [x]));
          if (!first) box.dispatchEvent(new Event("wk-drawn"));
        };
        tabs.append(...parts.map((p) => h("button", { class: "wk-btn", type: "button", "data-part": p.id, "data-focus-key": "wk/part/" + p.id, onclick: () => show(p.id) }, t(p.title))));
        show(v.part, true);
        return [top(c && c.c, head), h("div", { class: "wk-in tree" }, parts.length > 1 ? tabs : null, box, d.was ? h("p", { class: "wk-credit" }, t(L("In Wirklichkeit gewann {c}", "In reality it was won by {c}"), { c: d.was.team }), " (", d.was.who.flatMap((p, i) => [i ? ", " : "", player(p, { bare: true })]), ").") : null, d.prev || d.next ? h("div", { class: "wk-tabs", style: { margin: "34px 0 0" } }, d.prev ? a(d.prev.to, [ctx.icon("back", 18), h("span", null, evName(d.prev.n))], "dim") : null, h("span", { class: "gap" }), d.next ? a(d.next.to, [h("span", null, evName(d.next.n)), ctx.icon("chevron", 18)], "dim") : null) : null)];
      },

      match(d) {
        const v = view(path);
        const A = D.clubs[d.a];
        const B = D.clubs[d.b];
        const box = h("div", { class: "wk-two" });
        const tabs = h("div", { class: "wk-tabs", style: { justifyContent: "center" } });
        const stats = (rows, c) => sec(null, table([[{ en: c.n }, "", "40%"], [L("Score", "Score"), "r"], [L("Tore", "Goals"), "r"], [L("Vorl.", "Assists"), "r"], [L("Paraden", "Saves"), "r"], [L("Schüsse", "Shots"), "r"]], [...rows].sort((x, y) => y.pt - x.pt).map((x) => ({ cells: [x.p != null ? player(x.p) : h("span", null, x.n), h("b", null, num(x.pt)), x.g, x.a, x.s, x.sh] }))));
        const show = (i) => {
          v.game = i;
          [...tabs.children].forEach((b, k) => b.classList.toggle("on", k === i));
          const g = i ? d.games[i - 1] : null;
          box.replaceChildren(stats(g ? g.a : d.total[0], A), stats(g ? g.b : d.total[1], B));
        };
        tabs.append(...[null, ...d.games].map((g, i) => h("button", { class: "wk-btn", type: "button", "data-focus-key": "wk/game/" + i, onclick: () => show(i) }, g ? [h("span", { class: "wk-dim" }, t(L("Spiel {n}", "Game {n}"), { n: i })), ` ${g.s[0]}:${g.s[1]}`, g.ot ? h("span", { class: "wk-dim" }, t(L("n. V.", "OT"))) : null] : t(L("Ganze Serie", "Whole series")))));
        show(v.game && d.games[v.game - 1] ? v.game : 0);
        return [
          h("div", { class: "wk-top", style: { "--wk-club": tint((d.w === 0 ? A : B).c) } }, h("div", { class: "wk-in", style: { display: "block" } },
            h("div", { class: "wk-vs" }, club(d.a, { size: "l", cls: d.w !== 0 && "lose" }), h("b", null, h("span", { class: d.w !== 0 ? "l" : null }, d.s[0]), h("i", null, ":"), h("span", { class: d.w !== 1 ? "l" : null }, d.s[1])), club(d.b, { size: "l", cls: d.w !== 1 && "lose" })),
            h("div", { class: "wk-mid" }, event(d.ev), W.at[d.st] ? h("span", null, t(W.at[d.st])) : null, h("span", null, date(d.d)), d.bo ? h("span", null, t(L("Best of {n}", "Best of {n}"), { n: d.bo })) : null, d.mvp != null ? [h("span", null, "MVP"), player(d.mvp)] : null))),
          inner(d.games.length ? [tabs, box] : null, d.met.length ? h("div", { style: { marginTop: "40px" } }, sec(L("Gegeneinander", "Head to head"), table([["", "d fit"], ["", "", "50%"], ["", ""]], d.met.map((m) => ({ cells: [short(m.d, true), event(m.ev), series(m, { tag: true })] }))), { small: `${d.record[0]} : ${d.record[1]}` })) : null),
        ];
      },

      players: () => people(),
      rankings(d) {
        const v = view(path);
        const rows = d.rows.filter((r) => !v.region || r.r === v.region);
        return [inner(filters(W.nav.teams, [regions([...new Set(d.rows.map((r) => r.r))]), seasonSelect(d, "teams")]), some("rank", rows, 60, (x) => table([["#", "n"], [L("Team", "Team"), "", "46%"], [L("Region", "Region"), "d"], [L("Titel", "Titles"), "r fit"], [L("Punkte", "Points"), "r"]], x.map((r, i) => ({ cls: (D.clubs[r.t] || {}).me && "me", cells: [r.pts ? i + 1 : "–", club(r.t), regionText(r.r), r.ti || "–", h("b", null, num(r.pts))] })))))];
      },
      events(d) {
        const v = view(path);
        const big = (e) => e.k !== "cup" && e.k !== "lcq";
        const rows = d.rows.filter((e) => (!v.region || (v.region === "world" ? !e.r : e.r === v.region)) && (v.all || v.region ? true : big(e) && !e.m));
        const won = (x) => table([[L("Datum", "Date"), "d", "190px"], [L("Turnier", "Event"), "", "34%"], ["", "d"], [L("Teams", "Teams"), "r fit"], [L("Preisgeld", "Prize pool"), "r fit"], [L("Sieger", "Winner"), "", "26%"]], x.map((e) => ({ cells: [span(e.s, e.e), event(e), kindText(e), e.size || "–", money(e.prize), e.win != null || e.winName ? winner(e) : ""] })));
        const line = (x) => table([["", "d", "190px"], ["", "", "34%"], ["", "d"]], x.map((e) => ({ cells: [span(e.s, e.e), event(e), kindText(e)] })));
        const live = rows.filter((e) => e.st === "live");
        const next = rows.filter((e) => e.st === "pending");
        const done = rows.filter((e) => e.st === "done").reverse();
        return [inner(filters(W.nav.events, [regions(["world", ...new Set(d.rows.map((r) => r.r).filter(Boolean))]), h("button", { class: ["wk-btn", v.all && "on"], type: "button", "data-focus-key": "wk/all", onclick: () => ((v.all = !v.all), redraw()) }, t(L("Auch Cups und Qualis", "Cups and qualifiers too"))), h("span", { class: "gap" }), seasonSelect(d, "events")]),
          h("div", { class: "wk-main" }, live.length ? sec(L("Läuft gerade", "On now"), line(live)) : null, next.length ? sec(L("Als Nächstes", "Coming up"), some("next", next, 8, line)) : null, done.length ? sec(L("Gespielt", "Played"), some("done", done, 40, won)) : null, live.length + next.length + done.length ? null : empty()))];
      },
      transfers(d) {
        const v = view(path);
        const kinds = [["", L("Alle", "All")], ["clubs", L("Von Team zu Team", "Team to team")], ["signed", L("Neu verpflichtet", "Free agents signed")], ["left", L("Ohne Team", "Left without a team")]];
        const is = { clubs: (m) => m.from >= 0 && m.to >= 0, signed: (m) => m.from < 0 && m.to >= 0, left: (m) => m.to < 0 };
        const rows = d.rows.filter((m) => (!v.kind || is[v.kind](m)) && (!v.region || m.r === v.region));
        return [inner(filters(W.nav.transfers, [select("kind", W.nav.transfers, v.kind || "", kinds), regions([...new Set(d.rows.map((r) => r.r).filter(Boolean))]), h("span", { class: "gap" }), seasonSelect(d, "transfers")]), rows.length ? some("moves", rows, 60, (x) => table([[L("Tag", "Day"), "d fit"], [L("Spieler", "Player"), "", "24%"], [L("Von", "From"), "", "28%"], [L("Zu", "To"), "", "28%"], [L("Ablöse", "Fee"), "r"]], x.map((m) => ({ cls: m.mine && "me", cells: [short(m.d, true), player(m.p), to(m.from), to(m.to), P().feeText(m)] })))) : empty())];
      },
      seasons: (d) => [
        inner(filters(W.nav.seasons, []),
          h("div", { class: "wk-main" },
            sec(L("Diese Karriere", "This career"), table([[L("Saison", "Season"), "", "22%"], ["", "d", "26%"], [L("Weltmeister", "World champion"), "", "28%"], [L("Erster der Rangliste", "Top of the ranking")]], d.mine.map((s) => ({ cells: [a(s.y.to, h("b", null, seasonText(s.y))), span(s.start, s.end), s.win != null ? club(s.win) : s.now ? h("span", { class: "wk-dim" }, t(L("Läuft", "Running"))) : "–", club(s.top)] })))),
            d.old.length ? sec(L("Die echte RLCS", "The real RLCS"), table([[L("Saison", "Season"), "", "22%"], ["", "d", "26%"], [L("Weltmeister", "World champion"), "", "28%"], [L("Line-up", "Line-up")]], d.old.map((s) => ({ cells: [a(s.year, h("b", null, s.label)), span(s.start, s.end), s.team ? club(s.t, { name: s.team, to: s.to }) : "–", h("span", { class: "wk-sub", style: { margin: 0 } }, s.who.map((p) => player(p, { bare: true })))] })))) : null)),
      ],
      season(d) {
        const best = (title, rows) => (rows.length ? sec(title, table([["", "", "56%"], [""], ["", "r fit"]], rows.map((x) => ({ cells: [player(x.p), club(x.t, { tag: true }), h("b", null, num(x.v))] })))) : null);
        const row = (e) => ({ cells: [span(e.s, e.e), event(e), h("span", { class: "wk-dim" }, kindText(e)), money(e.prize), winner(e)] });
        const cols = [["", "d fit"], ["", "", "36%"], ["", "d"], ["", "r fit"], ["", "", "28%"]];
        return [
          top(null, [h("div", null, h("h1", null, seasonText(d.season)), h("div", { class: "wk-sub" }, h("span", null, span(d.start, d.end)), d.was ? a(d.was, h("span", null, t(L("So war es wirklich", "How it really was")))) : null)), h("div", { class: "wk-go" }, d.prev ? h("button", { class: "wk-btn", type: "button", "data-focus-key": "wk/prev", onclick: () => go(d.prev.to) }, ctx.icon("back", 18), seasonText(d.prev)) : null, d.next ? h("button", { class: "wk-btn", type: "button", "data-focus-key": "wk/next", onclick: () => go(d.next.to) }, seasonText(d.next), ctx.icon("chevron", 18)) : null)]),
          inner(h("div", { class: "wk-body half" },
            h("div", { class: "wk-main" },
              d.events.length ? sec(L("Die grossen Turniere", "The big events"), table(cols, d.events.map(row))) : null,
              d.regional.length ? sec(L("In deiner Region", "In your region"), table(cols.filter((_, i) => i !== 2), d.regional.map((e) => ({ cells: row(e).cells.filter((_, i) => i !== 2) })))) : null,
              d.awards.length ? sec(L("Auszeichnungen", "Awards"), table([["", "", "44%"], [""], [""]], [...(d.squad != null ? [{ cells: [d.squadName || "", club(d.squad), ""] }] : []), ...d.awards.map((x) => ({ cells: [x.name + (x.r ? ` (${regionText(x.r)})` : ""), x.p != null ? player(x.p) : h("span", null, x.n || "–"), club(x.t)] }))])) : null),
            h("div", { class: "wk-side" },
              d.top.length ? sec(L("Rangliste", "Ranking"), table([["", "n"], ["", "", "100%"], ["", "r fit"]], d.top.map((r, i) => ({ cells: [i + 1, club(r.t), num(r.pts)] }))), { link: a(d.now ? "teams" : `teams/${d.season.to.slice(7)}`, h("span", null, t(L("Alle", "All")))) }) : null,
              best(L("Tore", "Goals"), d.goals), best(L("Vorlagen", "Assists"), d.assists), best(L("Paraden", "Saves"), d.saves), best(L("MVPs", "MVPs"), d.mvps)))),
        ];
      },
      rlcs(d) {
        const row = (e) => ({ cells: [span(e.s, e.e), h("span", null, e.n), h("span", { class: "wk-dim" }, [e.city, e.r ? regionText(e.r) : ""].filter(Boolean).join(" · ")), money(e.prize), club(e.t, { name: e.team, to: e.to }), h("span", { class: "wk-sub", style: { margin: 0 } }, e.who.map((p) => player(p, { bare: true })))] });
        const cols = [[L("Datum", "Date"), "d fit"], [L("Turnier", "Event"), "", "26%"], ["", "d"], [L("Preisgeld", "Prize pool"), "r fit"], [L("Sieger", "Winner"), "", "18%"], [L("Line-up", "Line-up"), "", "26%"]];
        return [
          top(null, [h("div", null, h("h1", null, d.title), h("div", { class: "wk-sub" }, h("span", null, span(d.start, d.end)), h("span", null, t(L("Die echte Saison", "The real season"))))), h("div", { class: "wk-go" }, d.prev ? h("button", { class: "wk-btn", type: "button", "data-focus-key": "wk/prev", onclick: () => go(d.prev.to) }, ctx.icon("back", 18), d.prev.label) : null, d.next ? h("button", { class: "wk-btn", type: "button", "data-focus-key": "wk/next", onclick: () => go(d.next.to) }, d.next.label, ctx.icon("chevron", 18)) : null)]),
          inner(h("div", { class: "wk-main" },
            d.big.length ? sec(L("Weltweit", "Worldwide"), table(cols, d.big.map(row))) : null,
            d.regional.length ? sec(L("In den Regionen", "In the regions"), some("reg", d.regional, 14, (x) => table(cols, x.map(row)))) : null,
            d.field && d.field.teams.length ? sec({ en: d.field.n }, h("div", { class: "wk-teams" }, d.field.teams.map((x) => h("div", { class: "wk-team" }, club(x.t, { name: x.n, to: x.to }), h("div", null, x.who.map((p) => player(p))))))) : null)),
        ];
      },
      coach: (d) => [
        top((D.clubs[d.club] || {}).c, [h("div", null, h("h1", null, d.title), h("div", { class: "wk-sub" }, h("span", null, "Coach"), club(d.club)))]),
        inner(h("div", { class: "wk-body" },
          h("div", { class: "wk-main" }, sec(L("Kader", "Roster"), table([["", "", "100%"], ["OVR", "r fit"]], d.roster.map((p) => ({ cells: [player(p), P().page ? P().page.ratingOf(p) : ""] })))), d.last.length ? sec(L("Letzte Serien", "Latest series"), matches(d.last)) : null),
          h("aside", { class: "wk-box", style: { "--wk-club": tint((D.clubs[d.club] || {}).c) } }, h("div", { class: "wk-art crest" }, crest(D.clubs[d.club], "xl")), kv([[L("Team", "Team"), club(d.club)], [L("Seit", "Since"), d.since ? date(d.since) : null], [L("Region", "Region"), d.region ? regionText(d.region) : null], [L("Art", "Style"), P().page ? h("span", { style: { whiteSpace: "normal", padding: "8px 0" } }, P().page.styleText(d.style)) : null]])))),
      ],
      search(d) {
        const all = hits(d.q, 60);
        const part = (k, title) => { const rows = all.filter((x) => x[0] === k); return rows.length ? sec(title, some(k, rows, 12, (x) => table([["", "", "46%"], ["", "d"]], x.map((r) => ({ cells: [a(r[2], [k === "p" ? flag(r[4]) : k === "t" ? lonely(r[5]) : null, h("span", null, k === "e" ? evName(r[1]) : r[1])]), more(r)] }))))) : null; };
        return [inner(filters({ en: `«${d.q}»` }, []), all.length ? h("div", { class: "wk-main" }, part("p", W.nav.players), part("t", W.nav.teams), part("e", W.nav.events), part("c", L("Coaches", "Coaches"))) : empty(L("Nichts gefunden", "Nothing found")))];
      },
    };
    const to = (id) => (id >= 0 ? club(id) : h("span", { class: "wk-dim" }, P().clubText(id)));
    const winner = (e) => (e.win != null ? club(e.win, { ...(e.winName ? { name: e.winName } : {}) }) : h("span", null, e.winName || ""));
    const results = (rows, withTeam) => table([[L("Datum", "Date"), "d fit"], [L("Platz", "Place"), "fit"], [L("Turnier", "Event"), "", withTeam ? "38%" : "56%"], ["", "d"], ...(withTeam ? [[L("Team", "Team"), "", "24%"]] : []), [L("Preis", "Prize"), "r fit"]], rows.map((r) => ({ cells: [short(r.d, true), place(r.p, r.l), event(r.ev), kindText(r.ev), ...(withTeam ? [club(r.t, { none: " " })] : []), money(r.$)] })));
    const versus = (rows) => table([["", "", "48%"], [""], ["", "r fit"]], rows.map((m) => ({ cells: [player(m.p), club(m.t, { tag: true }), h("span", null, h("span", { class: "wk-win" }, m.w), " : ", h("span", { class: "wk-loss" }, m.g - m.w))] })));
    const trivia = (rows) => (list(rows).length ? sec(P().WORD.trivia, h("ul", { class: "wk-tri" }, rows.map((x) => h("li", { class: x.record ? "rec" : null }, x.text)))) : null);
    const empty = (x) => h("div", { class: "wk-empty" }, h("b", null, t(x || L("Hier ist noch nichts", "Nothing here yet"))));
    const places = (d) => table([["", "fit"], [L("Team", "Team"), "", "34%"], [L("Line-up", "Line-up"), "", "40%"], ...(d.standings.some((s) => s.pts) ? [[L("Punkte", "Points"), "r"]] : []), [L("Preisgeld", "Prize"), "r"]], d.standings.map((s) => ({ cls: (D.clubs[s.t] || {}).me && "me", cells: [place(s.p, s.l), club(s.t), h("span", { class: "wk-sub", style: { margin: 0 } }, ((d.teams.find((x) => x.t === s.t) || {}).who || []).slice(0, d.mode).map((p) => player(p, { bare: true }))), ...(d.standings.some((y) => y.pts) ? [s.pts || "–"] : []), money(s.$)] })));

    // ---- filters

    const filters = (title, kids) => h("div", { class: "wk-f" }, h("h1", null, t(title)), kids);
    /** a choice as a button with what is chosen on it; the list is the hub's own (a list of the browser does not open inside Rocket League) */
    const pick = (key2, title, value, options, done) => {
      const now = options.find((x) => x[0] === value) || options[0];
      return h("button", { class: "wk-btn wk-pick", type: "button", "data-focus-key": "wk/sel/" + key2, onclick: async () => {
        const i = await ctx.ui.choice({ title, options: options.map(([v, l], k) => ({ label: l, tag: v === now[0] ? L("Aktuell", "Current") : null, value: k + 1 })) });
        if (i && options[i - 1] && options[i - 1][0] !== now[0]) done(options[i - 1][0]);
      } }, h("span", null, t(now[1])), ctx.icon("chevron", 16));
    };
    const select = (id, title, value, options) => pick(id, title, value, options, (v) => ((view(path)[id] = v), (view(path).more = null), redraw()));
    const regions = (ids) => select("region", L("Region", "Region"), view(path).region || "", [["", L("Alle Regionen", "All regions")], ...ids.filter(Boolean).map((r) => [r, r === "world" ? L("Weltweit", "Worldwide") : { en: regionText(r) }])]);
    const seasonSelect = (d, base) => (d.seasons.length > 1 ? pick("season", L("Saison", "Season"), d.season.n, d.seasons.map((s) => [s.n, { en: seasonText(s) }]), (n2) => { const s = d.seasons.find((x) => x.n === n2); go(s === d.seasons[0] ? base : `${base}/${s.to.slice(7)}`); }) : null);

    /** everybody, from the list the window has anyway (pages.js): a rating nobody has scouted stays a question mark */
    function people() {
      const v = view(path);
      const pg = P().page;
      const coaches = v.part === "coaches";
      const all = pg.people[coaches ? "coaches" : "players"]({ region: v.region || "", query: v.query || "" });
      const adr = index.byId;
      const two = pg.parts().some((x) => x.id === "coaches");
      const draw = (rows) => coaches
        ? table([[L("Coach", "Coach"), "", "34%"], [L("Team", "Team"), "", "40%"], [L("Region", "Region"), "d"]], rows.map((c) => ({ cells: [a(`coach/${slug(c.name)}`, h("span", null, c.name)), lone(c.club), regionText(c.region)] })))
        : table([[L("Spieler", "Player"), "", "34%"], [L("Team", "Team"), "", "34%"], [L("Alter", "Age"), "r fit"], ["OVR", "r"]], rows.map((p) => ({ cls: p.me && "me", cells: [a(adr.p.get(p.id) || `player/~${p.id}`, [flag(p.nation), h("span", null, p.name)], p.me && "me"), p.club != null ? lone(p.club) : h("span", { class: "wk-dim" }, t(p.retired ? L("Karriereende", "Retired") : L("Vereinslos", "Free agent"))), p.age || "–", h("b", null, pg.ratingOf(p.id))] })));
      return [inner(filters(W.nav.players, [two ? [["players", W.nav.players], ["coaches", L("Coaches", "Coaches")]].map(([id, l]) => h("button", { class: ["wk-btn", (v.part || "players") === id && "on"], type: "button", "data-focus-key": "wk/part/" + id, onclick: () => ((v.part = id), (v.more = null), redraw()) }, t(l))) : null, regions(pg.regions().map((r) => r.id))]), all.length ? some("all", all, 60, draw) : empty())];
    }
    /** a club the page's data does not name: from the career the window has */
    function lone(id) {
      const x = ((snap().career || {}).teams || []).find((y) => y && y.id === id);
      return x ? a(index.byId.t.get(id) || `team/~${id}`, [crest({ n: x.name, a: x.abbrev, l: x.logo }), h("span", null, x.name)], id === (snap().career || {}).userTeamId && "me") : h("span", { class: "wk-dim" }, "–");
    }

    // ------------------------------------------------------------------ groups and brackets

    function stage(s, titled) {
      const head = titled ? h("h3", null, t(W.stage[s.name] || W.stage.groups)) : null;
      const tab = (rows, half) => table([["#", "n"], [L("Team", "Team"), "", "100%"], [L("Serien", "Series"), "r fit"], [L("Spiele", "Games"), "r fit"]], rows.map((r, i) => ({ cls: [i < half ? "up" : "", (D.clubs[r.id] || {}).me ? "me" : ""].filter(Boolean).join(" "), cells: [i + 1, club(r.id), `${r.w}–${r.l}`, h("span", { class: "wk-dim" }, `${r.gw}–${r.gl}`)] })));
      const rounds = (all) => h("div", { class: "wk-rounds" }, all.map((ms, i) => h("div", null, h("h3", null, t(W.round.round, { n: i + 1 })), ms.map((m) => series(m)))));
      if (s.kind === "swiss") return h("div", { class: "wk-stage" }, head, tab(s.table, 0), rounds(s.rounds));
      const big = s.groups.length > 1;
      return h("div", { class: "wk-stage" }, head, h("div", { class: "wk-groups", style: big ? null : { gridTemplateColumns: "1fr" } }, s.groups.map((g) => h("div", null, big ? h("h3", null, t(L("Gruppe {g}", "Group {g}"), { g: g.name })) : null, tab(g.table, 0), g.tree ? h("div", { style: { marginTop: "18px" } }, bracket(g.tree, "g" + g.name, true)) : rounds(g.rounds)))));
    }

    const NODE = { w: 246, h: 66, x: 306, y: 82, top: 34 };
    /** @param {any} tree layout() of bracket.js with names @param {string} id @param {boolean} [small] inside a group: no zoom, it fits by itself */
    function bracket(tree, id, small) {
      const v = view(path);
      // (two brackets in one: a round has several names from top to bottom, and each needs room above its match)
      const NY = tree.halves ? 100 : NODE.y;
      const W0 = (tree.cols - 1) * NODE.x + NODE.w;
      const H0 = NODE.top + tree.rows * NY;
      const at = (m) => ({ x: m.c * NODE.x, y: NODE.top + m.r * NY });
      const by = new Map(tree.m.map((m) => [m.i, m]));
      const svg = [];
      const wire = (m, from) => {
        const a0 = at(from);
        const b0 = at(m);
        const x1 = a0.x + NODE.w;
        const y1 = a0.y + NODE.h / 2;
        const y2 = b0.y + NODE.h / 2;
        const mx = b0.x - 30;
        const r = Math.min(8, Math.abs(y2 - y1) / 2);
        const s = y2 > y1 ? 1 : -1;
        return Math.abs(y2 - y1) < 1 ? `M${x1} ${y1}H${b0.x}` : `M${x1} ${y1}H${mx - r}q${r} 0 ${r} ${s * r}V${y2 - s * r}q0 ${s * r} ${r} ${s * r}H${b0.x}`;
      };
      for (const m of tree.m) for (const f of m.in || []) { const x = by.get(f); if (x) svg.push(`<path data-in="${x.w != null ? (x.w ? x.b : x.a) : ""}" d="${wire(m, x)}"/>`); }
      const side = (m, w) => {
        const tid = w ? m.b : m.a;
        const c = tid == null ? null : D.clubs[tid];
        return h("span", { class: ["wk-mr", m.w != null && (m.w === w ? "w" : "l"), !c && "tbd"], "data-t": tid == null ? null : String(tid) }, c && !c.pair ? crest(c) : c ? null : h("span"), h("span", c && c.pair ? { class: "two" } : null, c ? c.n : t(L("offen", "open"))), h("b", null, m.s ? m.s[w] : ""));
      };
      const box = h("div", { class: "wk-br", style: { width: W0 + "px", height: H0 + "px" } });
      box.innerHTML = `<svg width="${W0}" height="${H0}" viewBox="0 0 ${W0} ${H0}" aria-hidden="true">${svg.join("")}</svg>`;
      // a round says its name over its first match, and again where another one begins under it
      const order = [...tree.m].sort((x, y) => x.c - y.c || x.r - y.r);
      order.forEach((m, i) => {
        const o = order[i - 1];
        if (o && o.c === m.c && o.nm.join() === m.nm.join()) return;
        const p = at(m);
        const first = !o || o.c !== m.c;
        box.append(h("span", { class: "wk-rh", style: { left: p.x + "px", top: (first && !tree.halves ? 0 : p.y - 27) + "px" } }, t(W.round[m.nm[0]] || W.round.round, { n: m.nm[1] || 1 }) + (m.bo ? `  ·  Bo${m.bo}` : "")));
      });
      const mine = (x) => x != null && (D.clubs[x] || {}).me;
      for (const m of order) {
        const p = at(m);
        const cls = ["wk-m", m.nm[0] === "final" && !small && "final", (mine(m.a) || mine(m.b)) && "mine"];
        const pos = { left: p.x + "px", top: p.y + "px" };
        const goes = tree.m.find((x) => (x.in || []).includes(m.i));
        const came = (m.in || []).map((x) => by.get(x)).filter(Boolean).find((x) => (x.w ? x.b : x.a) === (m.w ? m.b : m.a)) || by.get((m.in || [])[0]);
        box.append(m.to ? h("button", { class: cls, type: "button", style: pos, "data-i": m.i, "data-right": goes ? goes.i : null, "data-left": came ? came.i : null, "data-focus-key": `wk/m/${id}/${m.i}`, onclick: () => !moved && go(m.to) }, side(m, 0), side(m, 1)) : h("div", { class: cls, style: pos }, side(m, 0), side(m, 1)));
      }
      // the way of a club through the bracket, as long as the pointer is on it
      const light = (tid) => {
        for (const e of box.querySelectorAll("[data-t]")) e.classList.toggle("hi", tid != null && e.dataset.t === tid);
        for (const e of box.querySelectorAll("path")) e.classList.toggle("hi", tid != null && e.dataset.in === tid);
      };
      box.addEventListener("pointerover", (e) => { const r = e.target.closest && e.target.closest("[data-t]"); light(r ? r.dataset.t : null); });
      box.addEventListener("pointerleave", () => light(null));
      box.addEventListener("focusin", (e) => { const r = e.target.querySelector && e.target.querySelector(".wk-mr.w[data-t]"); light(r ? r.dataset.t : null); });

      const hold = h("div", { class: "wk-brs" }, box);
      let moved = false;
      const zoomTo = (z) => { v.zoom = z; box.style.zoom = String(z); hold.classList.toggle("fits", W0 * z <= hold.clientWidth + 1); for (const b of tools.querySelectorAll("button")) b.disabled = (b.dataset.z === "-" && z <= 0.36) || (b.dataset.z === "+" && z >= 1.25) || false; };
      const fit = () => Math.max(0.35, Math.min(1, (hold.clientWidth - 64) / W0));
      /** all of it in one look, in its height too */
      const whole = () => { const el = scroller(); const z = Number(getComputedStyle(body).zoom) || 1; return Math.max(0.35, Math.min(fit(), el ? (el.clientHeight / z - 90) / H0 : 1)); };
      const tools = h("div", { class: "wk-brt" }, [["-", "−", L("Kleiner", "Smaller"), () => zoomTo(Math.max(0.35, (v.zoom || 1) - 0.15))], ["+", "+", L("Grösser", "Bigger"), () => zoomTo(Math.min(1.25, (v.zoom || 1) + 0.15))], ["f", null, L("Ganzes Bracket", "Whole bracket"), () => { zoomTo(whole()); hold.scrollIntoView({ block: "center" }); }]].map(([z, sign, l, run]) => h("button", { class: "wk-btn", type: "button", "data-z": z, "data-focus-key": `wk/zoom/${id}/${z}`, "aria-label": t(l), title: t(l), onclick: run }, sign || t(l))));
      // (the width is only known once it stands on the page)
      setTimeout(() => { if (!hold.isConnected) return; const f = fit(); zoomTo(small ? f : v.zoom || (f >= 0.72 ? f : Math.max(f, 0.8))); if (small || (f >= 1 && whole() >= 0.95)) tools.remove(); }, 0);
      hold.addEventListener("pointerdown", (e) => {
        if (e.button !== 0 || hold.classList.contains("fits") && hold.scrollHeight <= hold.clientHeight) return;
        const from = { x: e.clientX, y: e.clientY, l: hold.scrollLeft, el: scroller(), t: scroller() ? scroller().scrollTop : 0 };
        moved = false;
        const move = (ev) => { const dx = ev.clientX - from.x; const dy = ev.clientY - from.y; if (!moved && Math.abs(dx) + Math.abs(dy) < 6) return; moved = true; hold.classList.add("drag"); hold.scrollLeft = from.l - dx; if (from.el) from.el.scrollTop = from.t - dy; };
        const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); hold.classList.remove("drag"); setTimeout(() => (moved = false), 0); };
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", up);
      });
      return h("div", { class: "wk-brw" }, small ? null : tools, hold);
    }

    // ------------------------------------------------------------------ finding

    const index = { day: "", rows: /** @type {any[]} */ ([]), byId: { p: new Map(), t: new Map() }, seasons: new Map(), ask: /** @type {any} */ (null) };
    const stamp = () => { const c = snap().career || {}; return [c.startDate, c.season, c.currentDate, c.userTeamId, lang()].join("|"); };
    function loadIndex() {
      if (index.day === stamp()) return Promise.resolve();
      const day = stamp();
      index.ask = index.ask || ctx.invoke("wikiIndex").then((r) => {
        index.ask = null;
        if (!r) return;
        index.day = day;
        index.rows = r.rows.map((x) => [...x, fold(x[0] === "e" ? `${x[1]} ${evName(x[1])}` : x[1])]);
        index.seasons = new Map(r.seasons.map(([k, l]) => [k, { n: k, label: l }]));
        index.byId = { p: new Map(), t: new Map() };
        for (const x of r.rows) if (x[5] != null && index.byId[x[0]]) index.byId[x[0]].set(x[5], x[2]);
      }, (e) => ((index.ask = null), ctx.log.warn("wiki:", e)));
      return index.ask;
    }
    function hits(q, max) {
      const w = fold(q).trim();
      if (!w) return [];
      const words = w.split(/\s+/);
      const score = (x) => (x[7] === w ? 0 : x[7].startsWith(w) ? 1 : x[7].split(/[^\p{L}\p{N}]+/u).some((y) => y.startsWith(words[0])) ? 2 : 3);
      const now = (snap().career || {}).season;
      return index.rows.filter((x) => words.every((y) => x[7].includes(y) || (x[0] === "t" && fold(x[3]) === y))).map((x) => [score(x) * 100 + (x[0] === "e" ? 4 + x[6] + Math.min(9, (now - x[3]) * 2) : x[6] * 20 + (x[0] === "t" ? 1 : x[0] === "c" ? 8 : 2)), x]).sort((x, y) => x[0] - y[0]).slice(0, max).map((x) => x[1]);
    }
    const more = (r) => (r[0] === "p" ? r[3] || nationText(r[4]) : r[0] === "t" ? regionText(r[4]) : r[0] === "c" ? `Coach · ${r[3]}` : [seasonText(index.seasons.get(r[3])), r[4] ? regionText(r[4]) : ""].filter(Boolean).join(" · "));
    /** the field with what fits under it */
    function finder(big) {
      const box = h("div", { class: "wk-hits" });
      const field = h("input", {
        class: "wk-q", type: "text", spellcheck: "false", autocomplete: "off", maxlength: 60, placeholder: t(W.find), "aria-label": t(W.find), "data-focus-key": big ? "wk/find/big" : "wk/find", ...(big ? { "data-focus-default": "1" } : {}),
        onfocus: () => loadIndex(),
        oninput: () => loadIndex().then(draw),
        onkeydown: (/** @type {KeyboardEvent} */ e) => {
          if (e.key === "Escape" && field.value) { e.preventDefault(); e.stopPropagation(); field.value = ""; return void draw(); }
          if (e.key !== "Enter") return;
          e.preventDefault();
          e.stopPropagation();
          loadIndex().then(() => { const q = field.value.trim(); if (!q) return; const x = hits(q, 1)[0]; field.value = ""; draw(); go(x && (fold(x[1]) === fold(q) || hits(q, 2).length === 1) ? x[2] : `search/${q}`); });
        },
      });
      const draw = () => box.replaceChildren(...hits(field.value, 8).map((r, i) => h("button", { class: "wk-hit", type: "button", "data-focus-key": `wk/hit/${i}`, onclick: () => ((field.value = ""), box.replaceChildren(), go(r[2])) }, r[0] === "p" ? flag(r[4]) : r[0] === "t" ? lonely(r[5]) : null, h("b", null, r[0] === "e" ? evName(r[1]) : r[1]), h("small", null, more(r)))));
      const wrapEl = h("div", { class: ["wk-find", big && "big"] }, ctx.icon("search", 18), field, box);
      wrapEl.addEventListener("focusout", () => setTimeout(() => { const r = /** @type {any} */ (wrapEl.getRootNode()); if (!wrapEl.contains(r.activeElement)) box.replaceChildren(); }, 150));
      return wrapEl;
    }
    const lonely = (id) => { const x = ((snap().career || {}).teams || []).find((y) => y && y.id === id); return x ? crest({ n: x.name, a: x.abbrev, l: x.logo }) : null; };

    // ------------------------------------------------------------------ drawing

    const NAV = ["players", "teams", "events", "transfers", "seasons"];
    const PART = { player: "players", coach: "players", players: "players", team: "teams", rankings: "teams", event: "events", events: "events", match: "events", transfers: "transfers", season: "seasons", seasons: "seasons", rlcs: "seasons" };
    function drawBar(kind) {
      bar.replaceChildren(h("div", { class: "wk-in" }, h("button", { class: "wk-brand", type: "button", "data-focus-key": "wk/home", onclick: () => go("") }, "Wiki"), NAV.map((x) => h("button", { class: PART[kind] === x ? "on" : null, type: "button", "data-focus-key": "wk/nav/" + x, onclick: () => go(x) }, t(W.nav[x]))), kind === "home" ? null : finder(false)));
    }
    let data = /** @type {any} */ (null);
    function draw() {
      n = 0;
      D = data || { who: {}, clubs: {} };
      const kind = data ? data.kind : "";
      drawBar(kind);
      const x = data && PAGE[kind] ? PAGE[kind](data) : [inner(h("div", { class: "wk-empty" }, h("b", null, t(W.none)), h("button", { class: "wk-btn", type: "button", "data-focus-key": "wk/start", onclick: () => go("") }, t(L("Zur Startseite", "To the start page")))))];
      const c = data && credit(data.real || (snap().career || {}).historical);
      page.replaceChildren(...x.flat().filter(Boolean), ...(c ? [inner(c)] : []));
      // the selection begins in the page, not in the bar over it
      const was = view(path).on && [...page.querySelectorAll("[data-focus-key]")].find((e) => e.getAttribute("data-focus-key") === view(path).on);
      const first = was || page.querySelector("[data-focus-default]") || page.querySelector("button");
      for (const e of page.querySelectorAll("[data-focus-default]")) if (e !== first) e.removeAttribute("data-focus-default");
      if (first) first.setAttribute("data-focus-default", "1");
    }
    const redraw = () => { const el = scroller(); const y = el ? el.scrollTop : 0; ctx.dom.keepFocus(root, draw); if (el) el.scrollTop = y; };

    return {
      /** @param {string} to the address without the host */
      async show(to) {
        if (root.parentNode !== body) body.replaceChildren(root);
        const mine = ++asked;
        const p = String(to || "");
        // (the lists of everybody and a search come from what the window has)
        let d;
        const own = /^(players|search)(?:\/(.*))?$/.exec(p);
        if (own) {
          await loadIndex();
          d = own[1] === "search" ? { kind: "search", path: p, q: own[2] || "", who: {}, clubs: {} } : { kind: "players", path: "players", who: {}, clubs: {} };
        } else d = await ctx.invoke("wikiPage", { path: p.replace(/^teams(?=\/|$)/, "rankings") }).catch((e) => (ctx.log.warn("wiki:", e), null));
        if (mine !== asked) return;
        const same = JSON.stringify(d);
        const again = p === path && last === same && data;
        last = same;
        path = p;
        data = d;
        if (d && d.kind !== "search" && d.path != null) {
          const real = d.path.replace(/^rankings/, "teams");
          if (real !== p) { kept.set(real, kept.get(real) || view(p)); path = real; nav.put(real); }
        }
        if (again) return;
        ctx.dom.keepFocus(root, draw);
        const el = scroller();
        if (el) el.scrollTop = view(path).top || 0;
      },
      leave: remember,
      /** a typed word is looked for */
      find: (q) => `search/${q}`,
      action(act) {
        // in a bracket left and right follow the lines, however far up or down the next match stands
        const on = ctx.focus && ctx.focus.current;
        if ((act === "left" || act === "right") && on && on.classList && on.classList.contains("wk-m")) {
          const next = on.parentNode.querySelector(`[data-i="${CSS.escape(on.dataset[act] || "-")}"]`);
          if (next && next.matches("button")) return ctx.focus.mark(next, true), true;
          return false;
        }
        if (act !== "aux") return false;
        const field = /** @type {any} */ (root.querySelector(".wk-q"));
        if (field) ctx.focus ? ctx.focus.mark(field, true) : field.focus();
        return !!field;
      },
    };
  }
  /** the address of somebody, as site.js makes them */
  const slug = (x) => fold(x).replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "x";
  /** a club's colour as a ground: a black one and a white one become a quiet grey-blue */
  function tint(hex) {
    const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || "");
    if (!m) return "#2a3342";
    const [r, g, b] = m.slice(1).map((x) => parseInt(x, 16));
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max < 48 || max - min < 18) return "#3a4656";
    return `rgb(${[r, g, b].map((x) => Math.round(x * Math.min(1, 200 / max))).join()})`;
  }

  // ------------------------------------------------------------------ the way in from every other page

  /** @param {{ player?: number, team?: number, event?: string, match?: number, season?: number, path?: string }} at event: its key in the archive ("g1003") */
  const pathOf = (at) => (at.path != null ? at.path : at.match != null ? `match/s${at.season != null ? at.season : (snap().career || {}).season}/${at.match}` : at.player != null ? `player/~${at.player}` : at.team != null ? `team/~${at.team}` : at.event != null ? `event/~${at.event}${at.season != null ? "/" + at.season : ""}` : "");
  const there = () => typeof RLC !== "undefined" && !!RLC.browser && typeof RLC.browser.open === "function";
  const open = (at) => there() && RLC.browser.open("wiki", pathOf(at || {}));
  /** the key of an event in the archive, from the event itself: the game's, a cup, the World Cup of the nations */
  const keyOf = (e) => {
    const x = e.rlcEvent || null;
    if (x) return (x.owner === "ewc" ? "x" : "t") + (x.event != null ? x.event : x.id);
    return (e.duelId != null ? "d" + e.duelId : (e.mode ? "d" : e.kind === "worldcup" || e.id === "wc" ? "w" : "g") + e.id);
  };
  /** the button a page of the hub's window shows, or null without the browser @param {any} at see pathOf */
  const button = (at) => (there() ? h("button", { class: "rlc-btn secondary small pf-wiki", type: "button", "data-focus-key": "wiki/" + pathOf(at), onclick: (e) => (e.stopPropagation(), open(at)) }, "Wiki") : null);
  /** a name on a scoreboard: a link when it is somebody of this career, else null */
  const name = (who) => {
    const p = there() && who ? ((snap().career || {}).players || []).find((x) => x && x.name === who) : null;
    return p ? h("button", { class: "pf-name", type: "button", "data-focus-key": "wiki/p" + p.id, onclick: (e) => (e.stopPropagation(), open({ player: p.id })) }, who) : null;
  };
  ctx.ui.addStyle(".pf-name { padding: 0; border: 0; background: none; color: inherit; font: inherit; font-weight: 700; cursor: pointer; text-align: left; } .pf-name:hover { text-decoration: underline; }");
  Object.assign(P(), { site: { mount, open, there, pathOf, keyOf, button, name } });
};
