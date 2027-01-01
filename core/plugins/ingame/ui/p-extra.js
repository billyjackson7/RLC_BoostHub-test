"use strict";

/**
 * Ranked's extra modes (ranked/extra-play.js) in the menu inside Rocket League: a page behind one button of the Ranked
 * page. The playlists on the left, the numbers of the chosen one on the right, the search at the bottom, as on Ranked
 * itself; L1/R1 to the leaderboard and the last matches. While it searches, the same page with a running clock.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;
  const R = () => RLC.ranked;
  const n0 = (n) => (n == null || !Number.isFinite(Number(n)) ? "–" : Math.round(Number(n)).toLocaleString("en-US"));
  const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
  const placed = (m) => !!(m.placement && m.placement.done);

  let sel = "";
  /** the leaderboards by playlist: { at, rows } */
  const boards = new Map();
  /** @type {any} */ let last = null;

  const chosen = (v) => v.modes.find((m) => m.id === sel) || v.modes.find((m) => v.log[0] && m.id === v.log[0].extra) || v.modes[0];
  function blocked(v, m) {
    if (v.party) return R().errText("extraParty");
    const rl = v.rl[m.id] || { ok: false, why: "game" };
    return rl.ok ? "" : R().errText(rl.why);
  }
  const find = (v) => (v.pending ? R().queue(v.pending.mode, null, "rl", v.pending.extra) : R().queue(chosen(v).size, null, "rl", chosen(v).id));

  function cards(v, live, redraw) {
    const at = chosen(v);
    return h("div", { class: "g-cards" }, v.modes.map((m, i) => {
      const on = m.id === at.id;
      const left = m.placement.of - m.placement.played;
      const streak = m.streak > 1 ? t(L("{n} Siege in Folge", "{n} win streak"), { n: m.streak }) : "";
      return ig.card({
        key: "extra/mode/" + m.id,
        i,
        on,
        first: on,
        art: R().emblem(placed(m) ? m.tier : -1, 104),
        title: `${t(m.name).toUpperCase()}  ${m.size}v${m.size}`,
        plain: true,
        lines: placed(m)
          ? [R().rankLabel(m.tier, m.div), t(L("Bestwert: {p}", "Peak: {p}"), { p: R().peakShort(m.peak, m.peakRank) }), [`MMR: ${n0(m.mmr)}`, m.pos ? `#${m.pos}` : "", streak].filter(Boolean).join(" · ")]
          : [t(m.line), left === 1 ? t(L("Noch 1 Platzierungsspiel", "1 placement match left")) : t(L("Noch {n} Platzierungsspiele", "{n} placement matches left"), { n: left })],
        side: on ? ig.tag(L("Gewählt", "Selected")) : t(L("Wählen", "Select")),
        run: () => {
          if (live) return;
          // chosen already: a second press searches, as on the Ranked page
          if (on) return blocked(v, m) && !v.pending ? ctx.ui.toast(blocked(v, m), "info") : find(v);
          sel = m.id;
          redraw();
        },
      });
    }));
  }

  function overview(v) {
    const m = chosen(v);
    const ok = placed(m);
    const games = m.w + m.l;
    const top = ok ? m.peakRank : null;
    const r = v.reward;
    return h("div", { class: "g-panel g-glass mv", style: { "--i": 1 } },
      h("span", { class: "g-k g-kk" }, `${t(L("Deine Saison · {m}", "Season stats · {m}"), { m: t(m.name) })}`),
      ig.stats([
        { icon: "calendar", label: L("Matches", "Matches"), value: n0(games) },
        { icon: "trophy", label: L("Siege", "Wins"), value: games ? `${m.w} (${Math.round((100 * m.w) / games)}%)` : "0" },
        { icon: "medal", label: L("Bestenliste", "Leaderboard"), value: m.pos ? "#" + m.pos : "–" },
        { art: R().emblem(top ? top.tier : -1, 38), label: L("Bestwert", "Peak rank"), value: top ? R().rankShort(top.tier, top.div) : "–" },
      ]),
      ok
        ? h("div", { class: "g-prog" }, R().emblem(m.tier, 42), h("div", null, h("span", { class: "g-k" }, t(L("Fortschritt", "Rank progress"))), ig.track(m.next ? (m.mmr - m.lo) / (m.next - m.lo) : 1), h("span", { class: "g-ends" }, h("span", null, [`${n0(m.mmr)} MMR`, R().divLabel(m.div)].filter(Boolean).join(" · ")), m.next ? h("span", null, `${R().rankLabel(m.nextTier, 0, false)} · ${n0(m.next)}`) : null)), m.next ? R().emblem(m.nextTier, 42) : h("i"))
        : h("div", { class: "g-prog" }, R().emblem(-1, 42), h("div", null, h("span", { class: "g-k" }, t(L("Platzierungsspiele", "Placement matches"))), ig.track(m.placement.played / m.placement.of), h("span", { class: "g-ends" }, h("span", null, `${m.placement.played} / ${m.placement.of}`), h("span", null, t(L("dann siehst du deinen Rang", "then your rank shows"))))), h("i")),
      h("div", { class: "g-inset" },
        h("b", null, t(L("Belohnungen der Extra-Modi", "Extra Modes rewards"))),
        h("span", null, r.next != null ? t(L("Nächste Stufe: {l}", "Next level: {l}"), { l: R().levelName(r.next) }) : t(L("Höchste Stufe erreicht", "Top level reached"))),
        ig.track(r.next != null ? r.wins / r.of : 1, true),
        h("span", null, r.next != null ? t(L("{a} von {b} Siegen", "{a} of {b} wins"), { a: r.wins, b: r.of }) : ""),
        h("span", { class: "g-thumb" }, R().emblem(r.next != null ? r.next : r.tier, 62))
      )
    );
  }

  /** a playlist's hundred best; asked for when it is looked at, anew after a while and after a match */
  function board(v, page) {
    const m = chosen(v);
    const key = m.id + ":" + v.log.length;
    const b = boards.get(key);
    if (!b) {
      boards.clear();
      boards.set(key, { rows: null });
      R().call("extraBoard", { id: m.id }).then((x) => {
        boards.set(key, { rows: (x && x.rows) || [] });
        page.draw();
      });
    }
    if (!b || !b.rows) return { left: { title: m.name, nodes: ig.line(L("Lädt …", "Loading …"), "dim") } };
    const ld = ig.listDetail({
      id: "xboard/" + m.id,
      items: b.rows,
      high: 80,
      key: (x) => x.key,
      row: (x) => ({ art: R().emblem(x.tier, 46), title: `#${x.pos}  ${x.name}`, sub: [x.org, String(x.region || "").toUpperCase()].filter(Boolean).join("  ·  "), side: n0(x.mmr), cls: x.me ? "c-rk0 me" : "" }),
      detail: (x) => ig.panel(`#${x.pos}`, ig.kit.show(R().emblem(x.tier, 120), x.name, `${R().rankLabel(x.tier, x.div)} · ${n0(x.mmr)} MMR`)),
    });
    return { left: { title: m.name, nodes: ig.scroll("xboard/" + m.id, ld.list) }, right: { nodes: ld.detail } };
  }

  function games(v) {
    if (!v.log.length) return { left: { nodes: ig.empty("calendar", L("Noch keine Spiele", "No games yet")) } };
    const score = (g) => (Array.isArray(g.score) ? `${g.score[0]} – ${g.score[1]}${g.ot ? "  OT" : ""}` : "");
    const sign = (n) => (n >= 0 ? "+" : "−") + Math.abs(n);
    const name = (g) => R().modeTag(g);
    const ld = ig.listDetail({
      id: "xgames",
      items: v.log,
      key: (g) => g.id,
      row: (g) => ({ art: h("b", { class: g.won ? "g-up" : "g-down" }, t(g.won ? L("S", "W") : L("N", "L"))), title: `${name(g)}  ·  ${score(g)}`, sub: g.opps.map((o) => o.name).join(", "), side: h("b", { class: g.delta >= 0 ? "g-up" : "g-down" }, sign(g.delta)) }),
      detail: (g) =>
        ig.panel(name(g), ig.big([{ label: g.won ? L("Sieg", "Win") : L("Niederlage", "Loss"), value: score(g) || "–" }, { label: "MMR", value: sign(g.delta), cls: g.delta >= 0 ? "g-up" : "g-down" }]),
          ig.kv([[L("Gegner", "Opponents"), g.opps.map((o) => o.name).join(", ")], g.mates.length ? [L("Mitspieler", "Team-mates"), g.mates.map((o) => o.name).join(", ")] : null, g.pl ? [L("Rang", "Rank"), L("Platzierung", "Placement")] : ["MMR", n0(g.mmr)],
            ...(g.line ? [[L("Tore", "Goals"), String(g.line.goals)], [L("Vorlagen", "Assists"), String(g.line.assists)], [L("Paraden", "Saves"), String(g.line.saves)]] : [])])),
    });
    return { left: { nodes: ig.scroll("xgames", ld.list) }, right: { nodes: ld.detail } };
  }

  const page = ig.own("over.extras", {
    over: true,
    place: "ranked",
    title: L("Extra-Modi", "Extra Modes"),
    sub: (v) => [`${t(L("Saison", "Season"))} ${v.season.no}`, R().seasonEnds(v.season)].join(" • "),
    load: async () => {
      const v = await R().invoke("extra");
      if (!v || v.ok === false) throw new Error(R().errText((v && v.error) || "game"));
      return (last = v);
    },
    sig: (v) => [v.modes, v.party, v.rl, v.pending, v.log.length, v.season.left, sel],
    parts: () => [{ id: "play", title: L("Spielen", "Play") }, { id: "board", title: L("Bestenliste", "Leaderboard") }, { id: "games", title: L("Letzte Matches", "Match history") }],
    view(v, part, p) {
      if (!v.modes.length) return { left: { nodes: ig.empty("info", L("Gerade keine Extra-Modi", "No extra modes right now")) } };
      if (part === "board") return board(v, p);
      if (part === "games") return games(v);
      const m = chosen(v);
      const why = v.pending ? "" : blocked(v, m);
      return {
        left: { title: L("Playlist wählen", "Choose playlist"), nodes: cards(v, false, () => p.draw()) },
        right: { title: L("Deine Übersicht", "Competitive overview"), nodes: overview(v) },
        bar: {
          say: [v.pending ? [t(L("Dein Match wartet noch", "Your match is still waiting"))] : [t(L("Du spielst mit: ", "Queueing with: ")), h("strong", null, t(L("allein", "solo")))], null],
          cta: { key: "extra/find", title: v.pending ? L("Zum Match", "To the match") : L("Match suchen", "Find match"), icon: v.pending ? "play" : "search", off: !!why, sub: why || (v.pending ? R().modeTag(v.pending) : `${t(m.name)} ${m.size}v${m.size}`), run: () => find(v) },
        },
      };
    },
    action(a, p) {
      if (a !== "aux" || !p.v || p.part !== "play" || !p.v.modes.length) return false;
      const why = p.v.pending ? "" : blocked(p.v, chosen(p.v));
      if (why) ctx.ui.toast(why, "info");
      else find(p.v);
      return true;
    },
    hints: (v, part) => (part === "play" ? [["aux", L("Match suchen", "Find match")]] : []),
  });
  ig.extrasPage = () => page.show();

  /** the search of an extra mode (versus.js): this page with the clock running, as Ranked's page does it */
  ig.extrasSearch = (el, _v, live) => {
    sel = live.extra;
    el.classList.add("g-two");
    const draw = (v) => {
      const m = chosen(v);
      const time = h("span", null, clock(Date.now() - live.t0));
      const tick = setInterval(() => (time.isConnected ? (time.textContent = clock(Date.now() - live.t0)) : clearInterval(tick)), 250);
      const stop = () => R().leaveQueue();
      const b = ig.bar([[t(L("Du spielst mit: ", "Queueing with: ")), h("strong", null, t(L("allein", "solo")))]], { key: "extra/find", title: L("Abbrechen", "Cancel"), icon: "close", busy: true, first: true, sub: h("span", null, t(L("Suche ", "Searching ")), `${t(m.name)} ${m.size}v${m.size}`, " · ", time), run: stop });
      b.insertBefore(ig.freeBtn(), b.lastChild);
      ig.search({ mode: live.mode, name: t(m.name), t0: live.t0, el: b, free: live.free });
      el.replaceChildren(
        ig.head(L("Extra-Modi", "Extra Modes"), `${t(L("Saison", "Season"))} ${v.season.no}`, stop, L("Suche abbrechen", "Cancel search")),
        h("div", { class: "g-left" }, ig.sec(L("Playlist wählen", "Choose playlist")), cards(v, true, () => {})),
        h("div", { class: "g-right" }, ig.sec(L("Deine Übersicht", "Competitive overview")), overview(v)),
        b
      );
    };
    if (last) return draw(last);
    // (the hub was started anew during the search: the numbers come first)
    R().invoke("extra").then((v) => v && v.modes && el.isConnected && draw((last = v)), () => {});
  };
};
