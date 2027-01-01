"use strict";

/**
 * Analysis (window): one page of the menu, built with the menu's own blocks (ctx.ingame, sdk/docs/ingame.md), so it looks
 * right in both designs. Its parts: the last five matches, the talk with the coach, the club against the region, every
 * player, and comparisons as pictures. All numbers come from the main part (action "view").
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const TAB = "analysis.main";
  const career = () => (ctx.game.snapshot() || {}).career || null;

  const get = () => ctx.invoke("view");
  let last = null; // what was loaded last, for the badge

  // ------------------------------------------------------------------ numbers and names

  const dec = (x, n = 1) => (Number(x) || 0).toLocaleString(t(L("de-DE", "en-US")), { minimumFractionDigits: n, maximumFractionDigits: n });
  const pc = (x) => Math.round((Number(x) || 0) * 100) + " %";
  const whole = (x) => Math.round(Number(x) || 0).toLocaleString(t(L("de-DE", "en-US")));
  const day = (iso) => {
    const f = ctx.game.get("fmtDateShort");
    try {
      return (typeof f === "function" && f(iso)) || iso || "";
    } catch (e) {
      return iso || "";
    }
  };
  const plain = (code) => {
    const d = document.createElement("template");
    d.innerHTML = String(code || "");
    return d.content.textContent.trim();
  };

  /** every number the page can show: its name, how it is written, whether less is better */
  const M = {
    wins: { name: L("Gewonnene Serien", "Series won"), show: pc },
    gf: { name: L("Tore pro Spiel", "Goals per game"), show: (x) => dec(x) },
    ga: { name: L("Gegentore pro Spiel", "Goals against per game"), show: (x) => dec(x), low: true },
    sf: { name: L("Schüsse pro Spiel", "Shots per game"), show: (x) => dec(x) },
    sa: { name: L("Schüsse gegen uns", "Shots against us"), show: (x) => dec(x), low: true },
    acc: { name: L("Trefferquote", "Shot accuracy"), show: pc },
    stop: { name: L("Bälle gehalten", "Balls saved"), show: pc },
    points: { name: L("Punkte pro Spiel", "Points per game"), show: whole },
    goals: { name: L("Tore pro Spiel", "Goals per game"), show: (x) => dec(x, 2) },
    assists: { name: L("Vorlagen pro Spiel", "Assists per game"), show: (x) => dec(x, 2) },
    saves: { name: L("Paraden pro Spiel", "Saves per game"), show: (x) => dec(x, 2) },
    shots: { name: L("Schüsse pro Spiel", "Shots per game"), show: (x) => dec(x, 2) },
    conceded: { name: L("Gegentore des Teams", "Team's goals against"), show: (x) => dec(x, 2), low: true },
    rating: { name: L("Rating", "Rating"), show: whole },
    part: { name: L("Anteil an den Toren des Teams", "Part in the team's goals"), show: pc },
    svga: { name: L("Paraden pro Gegentor", "Saves per goal against"), show: (x) => dec(x, 2) },
  };

  // ------------------------------------------------------------------ the tab

  // the hub's page behind it is only seen when the menu's own look is switched off for support: the plain numbers
  function render(el) {
    const kit = ctx.ui.kit;
    const box = h("div");
    el.append(box);
    get().then((v) => {
      const list = (v && v.matches) || [];
      box.replaceChildren(list.length ? kit.card({ title: L("Letzte Matches", "Last matches"), body: list.map((m) => h("p", null, `${day(m.date)}  ${m.score[0]}:${m.score[1]}  ${m.foe.name}`)) }) : kit.empty({ size: "inline", text: L("Noch kein Match gespielt.", "No match played yet.") }));
    }, (e) => ctx.log.warn("analysis:", e));
  }
  ctx.ui.addTab({
    id: TAB,
    section: "stats",
    order: 5,
    title: L("Analyse", "Analysis"),
    visible: () => !!career(),
    badge: () => (last && last.talk && !last.talk.seen && last.talk.list.length ? "dot" : 0),
    ingame: { group: "stats", sub: L("Die letzten Matches, Club und Spieler", "The last matches, club and players") },
    render,
  });
  if (typeof RLC !== "undefined") RLC.analysis = { view: get };

  // the people who do it work on the staff page: the way from there
  ctx.ingame.extend("staff.overview", (ui) => ({ buttons: () => ui.button("an/from-staff", L("Analyse", "Analysis"), () => ui.openPage(TAB), "chart") }));

  ctx.ingame.addStyle(CSS);
  ctx.ingame.page(TAB, (ui) => {
    // ---------------------------------------------------------------- pieces

    const photoOf = (id, name) => {
      const f = ctx.game.get("faceHtml");
      const d = document.createElement("template");
      try {
        d.innerHTML = typeof f === "function" ? String(f(name, id, "") || "") : "";
      } catch (e) {
        d.innerHTML = "";
      }
      const img = d.content && d.content.querySelector ? d.content.querySelector("img") : null;
      if (img && img.getAttribute("src")) return h("span", { class: "ig-photo", style: { backgroundImage: `url("${img.getAttribute("src")}")`, backgroundPosition: img.style.objectPosition || "50% 30%" } });
      const letters = String(name || "?").replace(/[^\p{L}\p{N} ]/gu, "").split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
      return h("span", { class: "ig-photo an-noface" }, h("b", null, letters || "?"));
    };
    const crestOf = (id, name) => {
      const c = ui.career();
      return ui.crest(ui.logo(c ? ui.team(c, id) : null), name);
    };
    const head = (art, name, ...lines) => h("div", { class: "an-who" }, art, h("div", null, h("b", null, name), lines.filter(Boolean).map((x) => h("small", null, x))));
    const res = (won) => h("i", { class: ["an-res", won ? "w" : "l"] }, t(won ? L("S", "W") : L("N", "L")));
    const legend = (...items) => h("div", { class: "an-legend" }, items.map(([cls, x]) => h("span", null, h("i", { class: cls }), t(x))));

    /** a number with the region's average as a mark on its bar */
    const against = (key, us, avg, place, of) => {
      const m = M[key];
      const top = Math.max(us, avg, 1e-9) * 1.15;
      const good = avg ? (m.low ? us < avg : us > avg) : null;
      return h("div", { class: "an-bar" },
        h("span", null, h("span", null, t(m.name)), h("b", { class: Math.abs(us - avg) < avg * 0.04 || good == null ? "" : good ? "up" : "down" }, m.show(us))),
        h("i", { class: "an-line" }, h("i", { style: { width: Math.min(100, (100 * us) / top) + "%" } }), avg ? h("u", { style: { left: (100 * avg) / top + "%" } }) : null),
        h("small", null, h("span", null, avg ? t(L("Schnitt der Region {n}", "Region's average {n}"), { n: m.show(avg) }) : ""), place ? h("span", null, t(L("Platz {n} von {of}", "Place {n} of {of}"), { n: place, of }) ) : null));
    };

    /** two sides of a match against each other */
    const versus = (label, a, b, show = String) => {
      const sum = a + b || 1;
      return h("div", { class: "an-vs" }, h("b", null, show(a)), h("div", null, h("small", null, t(label)), h("i", null, h("u", { class: "us", style: { width: (100 * a) / sum + "%" } }), h("u", { class: "foe", style: { width: (100 * b) / sum + "%" } }))), h("b", null, show(b)));
    };
    /** what became of a side's shots */
    const shotBar = (title, s) =>
      h("div", { class: "an-shots" },
        h("span", null, h("span", null, title), h("b", null, t(s.shots === 1 ? L("1 Schuss", "1 shot") : L("{n} Schüsse", "{n} shots"), { n: s.shots }))),
        s.shots ? h("i", null, [["goal", s.goals], ["saved", s.saved], ["miss", s.missed]].filter((x) => x[1]).map(([cls, n]) => h("u", { class: cls, style: { flexGrow: n } }, String(n)))) : null);
    const shotLegend = () => legend(["goal", L("Tor", "Goal")], ["saved", L("Gehalten", "Saved")], ["miss", L("Geblockt oder daneben", "Blocked or wide")]);

    const sheet = (lines, me) =>
      ui.table([{ label: L("Spieler", "Player"), left: true }, { label: L("Pkt", "Pts"), w: "74px" }, { label: L("Tore", "G"), w: "56px" }, { label: L("Vorl.", "A"), w: "56px" }, { label: L("Par.", "Sv"), w: "56px" }, { label: L("Sch.", "Sh"), w: "56px" }],
        lines.map((l) => ({ me: l.id === me, cells: [h("span", null, l.name, l.mvp ? h("em", { class: "an-mvp" }, "MVP") : null), whole(l.points), l.goals, l.assists, l.saves, l.shots].map((c) => (typeof c === "number" ? String(c) : c)) })));

    const noMatches = () => ({ left: { nodes: ui.empty("chart", L("Noch kein Match gespielt", "No match played yet"), L("Nach der ersten Serie stehen hier die Zahlen.", "The numbers are here after the first series.")) } });

    // ---------------------------------------------------------------- the last matches

    const foeOf = (m) => t(L("gegen {n}", "vs {n}"), { n: m.foe.name });
    function matches(v, page) {
      if (!v.matches.length) return noMatches();
      const f = v.five;
      const ld = ui.listDetail({
        id: "an/m", items: v.matches, key: (m) => m.season + "-" + m.id,
        row: (m) => ({ art: crestOf(m.foe.id, m.foe.name), title: m.foe.name, sub: [day(m.date), m.event].filter(Boolean).join(" · "), side: h("span", { class: "an-end" }, h("b", null, `${m.score[0]}:${m.score[1]}`), res(m.won)) }),
        detail: (m) => [
          h("div", { class: "g-panel g-glass" },
            head(crestOf(m.foe.id, m.foe.name), foeOf(m), [t(m.won ? L("Sieg", "Win") : L("Niederlage", "Loss")) + ` ${m.score[0]}:${m.score[1]}`, m.event].filter(Boolean).join(" · ")),
            h("div", { class: "an-gap" }, versus(L("Tore", "Goals"), m.us.goals, m.them.goals), versus(L("Schüsse", "Shots"), m.us.shots, m.them.shots), versus(L("Paraden", "Saves"), m.us.saves, m.them.saves))),
          h("div", { class: "g-panel g-glass" }, shotBar(t(L("Unsere Schüsse", "Our shots")), m.us), shotBar(t(L("Ihre Schüsse", "Their shots")), m.them), shotLegend()),
        ],
        run: (m) => page.open({ kind: "match", id: m.id, season: m.season }),
      });
      const n = v.matches.length;
      const open = () => page.open({ kind: "match", id: ld.at().id, season: ld.at().season });
      return {
        sub: n === 1 ? t(L("Das letzte Match", "The last match")) : t(L("Die letzten {n} Matches", "The last {n} matches"), { n }),
        left: { nodes: [
          h("div", { class: "g-panel g-glass mv an-five" }, ui.big([
            { label: L("Serien", "Series"), value: `${f.seriesWon}:${f.series - f.seriesWon}` },
            { label: L("Ø Tore", "Goals per game"), value: dec(f.rates.gf), sub: t(L("dagegen {n}", "against {n}"), { n: dec(f.rates.ga) }) },
            { label: L("Ø Schüsse", "Shots per game"), value: dec(f.rates.sf), sub: t(L("dagegen {n}", "against {n}"), { n: dec(f.rates.sa) }) },
            { label: L("Trefferquote", "Shot accuracy"), value: pc(f.rates.acc) },
          ])),
          ui.scroll("an/m", ld.list),
        ] },
        right: { nodes: ui.scroll("an/md", ld.detail) },
        bar: v.coach
          ? { say: [t(L("Co-Trainer", "Assistant coach")) + ": " + v.coach.name], more: [ui.button("an/open", L("Spieler", "Players"), open, "users")], cta: { key: "an/talk", title: L("Besprechen", "Talk it through"), icon: "chat", run: () => page.go("coach") } }
          : { say: [t(L("{a} Tore aus {b} Schüssen", "{a} goals from {b} shots"), { a: f.goals, b: f.shots })], cta: { key: "an/open", title: L("Spieler", "Players"), icon: "users", run: open } },
      };
    }

    /** one match: every player, and where the user drove when it was played in Rocket League */
    function match(v, sub) {
      const m = v.matches.find((x) => x.id === sub.id && x.season === sub.season);
      if (!m) return noMatches();
      const field = m.heat && typeof RLC !== "undefined" && RLC.matchReport && RLC.matchReport.field ? RLC.matchReport.field(m.heat) : null;
      const games = h("div", { class: "an-games" }, m.games.map((g, i) => h("div", { class: g.us > g.them ? "w" : "l" }, h("small", null, t(L("Spiel {n}", "Game {n}"), { n: i + 1 })), h("b", null, `${g.us}:${g.them}`), g.ot ? h("em", null, t(L("n.V.", "OT"))) : null)));
      const x = m.heat;
      return {
        title: foeOf(m),
        sub: [day(m.date), m.event].filter(Boolean).join(" · "),
        left: { nodes: ui.scroll("an/one", h("div", { class: "g-panel g-glass mv" }, games), ui.panel(L("Dein Team", "Your team"), sheet(m.lines, v.userId)), ui.panel(m.foe.name, sheet(m.theirs))) },
        right: { nodes: field
          ? [h("div", { class: "g-panel g-glass mv an-heat" }, h("span", { class: "g-k" }, t(L("Wo du gefahren bist", "Where you drove"))), field, ui.kv([[L("Tempo", "Speed"), whole(x.avgSpeed * 0.036) + " km/h"], [L("Überschall", "Supersonic"), x.supersonicPct + " %"], [L("In der Luft", "In the air"), x.airPct + " %"], x.boostAvg == null ? null : [L("Boost im Schnitt", "Average boost"), String(x.boostAvg)]]))]
          : [h("div", { class: "g-panel g-glass mv" }, shotBar(t(L("Unsere Schüsse", "Our shots")), m.us), shotBar(t(L("Ihre Schüsse", "Their shots")), m.them), shotLegend()), ui.panel(null, ui.line(m.hub ? L("Zu diesem Match gibt es keine Heatmap.", "There is no heatmap of this match.") : L("Eine Heatmap gibt es von Matches, die du in Rocket League spielst.", "Matches you play in Rocket League have a heatmap."), "dim"))] },
      };
    }

    // ---------------------------------------------------------------- the talk

    /** nobody there who does it: who it is, what he brings, and one press to hire him */
    function missing(page, role, title, text) {
      const hire = () => page.do(async () => {
        const s = typeof RLC !== "undefined" && RLC.staff;
        if (!s) throw new Error(t(L("Das ging nicht", "That did not work")));
        const w = await s.view();
        const r = w && w.roles.find((x) => x.key === role);
        if (!r) throw new Error(t(L("Das ging nicht", "That did not work")));
        const one = r.tiers[0];
        const ok = await ui.choice({ title: t(L("{n} einstellen?", "Hire: {n}?"), { n: t(r.name) }), text: t(L("Stufe I, {m} pro Woche. Du kannst ihn jederzeit entlassen.", "Tier I, {m} a week. You can let him go at any time."), { m: ctx.ui.money(one.wage, { full: true }) }), options: [{ label: L("Einstellen", "Hire"), value: true, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: false }] });
        if (!ok) return;
        const done = await s.invoke("hire", { role, tier: 1 });
        if (!done || !done.ok) throw new Error(plain((done && done.error) || t(L("Das ging nicht", "That did not work"))));
        ui.toast(t(L("{n} arbeitet jetzt für dich", "{n} works for you now"), { n: done.name }), "success");
        await ctx.game.refresh();
      });
      return { left: { nodes: [ui.empty("users", title, text), ui.buttons(ui.button("an/hire", L("Einstellen", "Hire"), hire, "check"), ui.button("an/staff", L("Zum Staff", "To the staff"), () => ui.openPage("staff.overview"), "users"))] } };
    }

    /** advice that has a page of its own */
    const WAY = { overtime: { title: L("Zu den Kickoffs", "To the kickoffs"), icon: "dumbbell", to: ["career-ui.training", "kick"] }, waiting: { title: L("Zum Kader", "To the squad"), icon: "users", to: ["hub.squad"] } };
    const ICON = { train: "dumbbell", start: "users" };
    function coach(v, page) {
      if (!v.coach) return missing(page, "assistant_coach", L("Du hast keinen Co-Trainer", "You have no assistant coach"), L("Er geht nach jeder Serie mit dir die Matches durch und sagt, was ihr ändern könnt.", "After every series he goes through the matches with you and says what you can change."));
      if (!v.talk) return noMatches();
      const list = v.talk.list;
      if (!v.talk.seen && list.length) ctx.invoke("seen").then(() => ((v.talk.seen = true), ctx.ui.update()), () => {});
      const auto = h("div", { class: "g-panel g-glass mv" },
        head(ctx.icon("user", 54), v.coach.name, t(L("Co-Trainer", "Assistant coach"))),
        h("div", { class: "g-cards g-rows an-gap" }, ui.row({ key: "an/auto", title: L("Automatisch", "Automatic"), sub: L("Er setzt seinen Vorschlag selbst um", "He does his suggestion himself"), side: v.auto ? L("An", "On") : L("Aus", "Off"), run: () => page.do(() => ctx.invoke("auto", { on: !v.auto })) })));
      if (!list.length) return { sub: t(L("Die letzten Matches", "The last matches")), left: { nodes: ui.empty("check", L("Nichts Auffälliges", "Nothing stands out"), L("Die Zahlen der letzten Matches sind im Rahmen.", "The numbers of the last matches are as they should be.")) }, right: { nodes: auto } };
      const take = (f) => (f.can ? page.do(async () => {
        const r = await ctx.invoke("take", { i: f.i });
        if (r && r.ok) await ctx.game.refresh();
        return r;
      }, f.act === "train" ? L("Er bekommt mehr Training", "He gets more training") : L("Die Aufstellung ist geändert", "The line-up is changed")) : undefined);
      const wayOf = (f) => (f.kind === "waiting" && v.loans ? { title: L("Leihen", "Loans"), icon: "forward", to: ["youth-academy.main", "grad"] } : WAY[f.kind]);
      const barOf = (f) => ({ say: [f.taken ? t(L("Umgesetzt", "Done")) : f.act === "train" ? t(L("2 Einheiten mehr", "2 more sessions")) : f.act === "start" ? t(L("Ab dem nächsten Match", "From the next match on")) : v.coach.name],
        cta: { key: "an/take", ...(wayOf(f) ? { ...wayOf(f), run: () => ui.openPage(...wayOf(f).to) } : f.act ? { title: f.taken ? L("Umgesetzt", "Done") : L("So machen wir es", "Let's do that"), icon: "check", off: !f.can, run: () => take(f) } : { title: L("Verstanden", "Got it"), icon: "check", run: () => page.go("matches") }) } });
      const ld = ui.listDetail({
        id: "an/c", items: list, key: (f) => f.i,
        row: (f) => ({ cls: "an-say" + (f.taken ? " done" : ""), art: f.pid != null ? photoOf(f.pid, nameOf(v, f.pid)) : ctx.icon(f.good ? "check" : ICON[f.act] || "info", 34), title: f.says, sub: f.todo, side: f.taken ? ctx.icon("check", 28) : null }),
        detail: () => [],
        onPick: (f) => barNow(barOf(f)),
        run: (f) => barOf(f).cta.off || barOf(f).cta.run(),
      });
      return {
        sub: v.talk.auto ? t(L("Seinen ersten Vorschlag hat er schon umgesetzt", "He has already done his first suggestion")) : v.talk.taken != null ? t(L("Ein Vorschlag ist umgesetzt", "One suggestion is done")) : t(L("Einen Vorschlag könnt ihr pro Serie umsetzen", "You can take one suggestion per series")),
        left: { nodes: ui.scroll("an/c", ld.list) },
        right: { nodes: auto },
        bar: barOf(ld.at()),
      };
    }
    const nameOf = (v, id) => ((ui.career().players || []).find((p) => p && p.id === id) || {}).name || "?";
    /** what the bar says about the selected line, without drawing the page again */
    const barNow = (b) => {
      const el = document.querySelector("#ig .ig-screen[data-screen=\"tab/" + TAB + "\"] .g-bar");
      if (!el) return;
      el.querySelector(".g-say").replaceChildren(...b.say.map((x) => h("b", null, x)));
      const go = el.querySelector(".g-cta");
      go.disabled = !!b.cta.off;
      go.onclick = b.cta.run;
      go.replaceChildren(h("b", null, ctx.icon(b.cta.icon, 26), h("span", null, t(b.cta.title))));
    };

    // ---------------------------------------------------------------- the club

    const seasonOf = (v) => (v.now ? "" : t(L("Zahlen der letzten Saison", "Last season's numbers")));
    function club(v) {
      const c = v.club;
      if (!c) return noMatches();
      const row = (k) => c.rows.find((r) => r.key === k);
      const bars = (keys) => keys.map(row).map((r) => against(r.key, r.us, r.avg, c.of > 1 ? r.place : 0, c.of));
      return {
        sub: seasonOf(v) || t(L("Gegen den Schnitt der Region", "Against the region's average")),
        left: { title: L("Angriff", "Attack"), nodes: h("div", { class: "g-panel g-glass mv" }, ui.big([{ label: L("Serien", "Series"), value: `${c.record[0]}:${c.record[1]}` }, { label: L("Spiele", "Games"), value: whole(c.games) }, { label: L("Platz nach Siegen", "Place by wins"), value: c.of > 1 ? "#" + row("wins").place : "–" }]), h("div", { class: "an-gap" }, bars(["gf", "sf", "acc"]))) },
        right: { title: L("Abwehr", "Defence"), nodes: [h("div", { class: "g-panel g-glass mv" }, bars(["ga", "sa", "stop"])), ui.panel(null, ui.line(v.verdict || verdict(c)))] },
      };
    }
    /** the club's best and weakest side in one line, from its places */
    function verdict(c) {
      if (c.of < 4) return L("Für einen Vergleich haben noch zu wenige Clubs gespielt.", "Too few clubs have played for a comparison.");
      const list = c.rows.filter((r) => ["gf", "sf", "acc", "ga", "sa", "stop"].includes(r.key)).sort((a, b) => a.place - b.place);
      const a = list[0];
      const b = list[list.length - 1];
      return a.place === b.place ? t(L("Ihr seid überall gleich gut.", "You are equally good everywhere.")) : t(L("Am besten: {a}, Platz {n}. Am schwächsten: {b}, Platz {m}.", "Best: {a}, place {n}. Weakest: {b}, place {m}."), { a: t(M[a.key].name), n: a.place, b: t(M[b.key].name), m: b.place });
    }

    // ---------------------------------------------------------------- the players

    function players(v) {
      const list = v.people.filter((p) => p.line);
      if (!list.length || !v.average) return noMatches();
      const ld = ui.listDetail({
        id: "an/p", items: list, key: (p) => p.id, at: v.manager ? null : v.userId,
        row: (p) => ({ art: photoOf(p.id, p.name), title: p.name, sub: [t(p.line.games === 1 ? L("1 Spiel", "1 game") : L("{n} Spiele", "{n} games"), { n: p.line.games }), trend(p)].filter(Boolean).join(" · "), side: h("span", { class: "an-end" }, h("b", null, whole(p.line.points)), p.places.points ? h("small", null, "#" + p.places.points) : null) }),
        detail: (p) => [
          h("div", { class: "g-panel g-glass" }, head(photoOf(p.id, p.name), p.name), h("div", { class: "an-pair" }, ["points", "goals", "assists", "saves", "shots", "acc", "part", "svga"].map((k) => against(k, p.line[k], v.average[k], p.places[k], p.of)))),
          ui.panel(null, ui.table([{ label: L("Pro Spiel", "Per game"), left: true, w: "1.5fr" }, { label: L("Letzte 5", "Last 5") }, { label: L("Davor", "Before") }, { label: L("Siege", "Wins") }, { label: L("Niederl.", "Losses") }],
            ["points", "goals", "saves", "acc"].map((k) => ({ cells: [t({ points: L("Punkte", "Points"), goals: L("Tore", "Goals"), saves: L("Paraden", "Saves"), acc: L("Trefferquote", "Accuracy") }[k]), ...[p.last, p.before, p.won, p.lost].map((x) => (x ? M[k].show(x[k]) : "–"))] })))),
        ],
      });
      return { sub: seasonOf(v) || t(L("Punkte pro Spiel und Platz in der Region", "Points per game and place in the region")), left: { nodes: ui.scroll("an/p", ld.list) }, right: { nodes: ui.scroll("an/pd", ld.detail) } };
    }
    const trend = (p) => {
      if (!p.last || !p.before || p.last.games < 5 || p.before.games < 5) return "";
      const d = p.last.points / Math.max(1, p.before.points) - 1;
      return Math.abs(d) < 0.08 ? t(L("gleichmässig", "steady")) : t(d > 0 ? L("im Aufwind", "on the rise") : L("lässt nach", "fading"));
    };

    // ---------------------------------------------------------------- comparisons as pictures

    const viewOf = (id) => {
      const f = ctx.game.get("viewOf");
      try {
        return (typeof f === "function" && f(id)) || {};
      } catch (e) {
        return {};
      }
    };
    const own = (list) => list.filter((p) => p.own);
    const top = (list, key, low) => list.slice().sort((a, b) => (low ? a[key] - b[key] : b[key] - a[key]))[0];
    /**
     * The pictures: which dots, what is right and up, what the list beside them is sorted by, and one line about the club.
     * A player's rating is only used where the player of this career knows it.
     */
    const CHARTS = [
      { id: "attack", icon: "shield", title: L("Angriff und Abwehr", "Attack and defence"), x: "gf", y: "ga", by: "gf", clubs: true, items: (v) => v.clubs,
        says: (v, l) => { const u = own(l)[0]; return u && t(L("Ihr schiesst {a} und kassiert {b} Tore pro Spiel.", "You score {a} and concede {b} goals a game."), { a: dec(u.gf), b: dec(u.ga) }); } },
      { id: "finish", icon: "target", title: L("Abschluss", "Finishing"), x: "shots", y: "acc", by: "acc", items: (v) => v.pool,
        says: (v, l) => { const p = top(own(l), "acc"); return p && t(L("{n} trifft bei euch am besten: {a} der Schüsse.", "{n} finishes best for you: {a} of the shots."), { n: p.name, a: pc(p.acc) }); } },
      { id: "saves", icon: "pulse", title: L("Paraden", "Saves"), x: "saves", y: "conceded", by: "saves", items: (v) => v.pool,
        says: (v, l) => { const p = top(own(l), "saves"); return p && t(L("{n} hält bei euch am meisten: {a} pro Spiel.", "{n} saves the most for you: {a} a game."), { n: p.name, a: dec(p.saves, 2) }); } },
      { id: "value", icon: "star", title: L("Rating und Punkte", "Rating and points"), x: "rating", y: "points", by: "over", line: true,
        items: (v) => {
          const known = v.pool.map((p) => ({ p, r: viewOf(p.id) })).filter((x) => x.r.ratingKnown !== false && Number(x.r.rating) > 0).map(({ p, r }) => ({ ...p, rating: Number(r.rating) }));
          const f = fit(known.map((p) => ({ x: p.rating, y: p.points })));
          return f ? known.map((p) => ({ ...p, over: p.points - (f.a + f.b * p.rating) })) : [];
        },
        says: (v, l) => { const p = top(own(l), "over"); return p && t(p.over >= 3 ? L("{n} holt {a} Punkte mehr pro Spiel, als das Rating erwarten lässt.", "{n} gets {a} more points a game than the rating suggests.") : L("Bei euch holt jeder etwa, was sein Rating erwarten lässt.", "Each of you gets about what the rating suggests."), { n: p.name, a: whole(Math.abs(p.over)) }); } },
    ];
    CHARTS.splice(3, 0, { id: "both", icon: "users", title: L("Beide Enden", "Both ends"), x: "part", y: "svga", by: "part", items: (v) => v.pool,
      says: (v, l) => { const p = top(own(l), "part"); return p && t(L("{n} ist an {a} eurer Tore beteiligt.", "{n} has a part in {a} of your goals."), { n: p.name, a: pc(p.part) }); } });
    /** and one whose axes you choose yourself */
    const AXES = ["points", "goals", "assists", "saves", "shots", "acc", "part", "svga", "conceded"];
    const mine = { id: "mine", icon: "gear", title: L("Eigene Grafik", "Your own picture"), x: "goals", y: "saves", by: "goals", items: (v) => v.pool, says: () => t(L("{x} und {y}", "{x} and {y}"), { x: t(M[mine.x].name), y: t(M[mine.y].name) }) };
    CHARTS.push(mine);
    async function axis(page, k) {
      const other = k === "x" ? "y" : "x";
      const to = await ctx.ui.choice({ title: k === "x" ? L("Nach rechts", "To the right") : L("Nach oben", "Upwards"), options: AXES.filter((a) => a !== mine[other]).map((a) => ({ label: M[a].name, value: a, first: a === mine[k] })) });
      if (!to) return;
      mine[k] = to;
      mine.by = mine.x;
      page.draw();
    }
    function fit(pts) {
      if (pts.length < 5) return null;
      const mean = (f) => pts.reduce((s, p) => s + f(p), 0) / pts.length;
      const mx = mean((p) => p.x), my = mean((p) => p.y);
      const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
      if (sxx < 1e-9) return null;
      const b = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
      return { a: my - b * mx, b };
    }
    const middle = (xs) => {
      const s = xs.slice().sort((a, b) => a - b);
      const m = s.length >> 1;
      return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
    };

    /** dots on two axes: right and up are always the better side; the dashed lines are the region's middle @param {any} c @param {any[]} list @param {any} [on] the id of the selected one */
    function scatter(c, list, on) {
      const W = 548, H = 366, P = { l: 12, r: 12, t: 12, b: 12 };
      const X = list.map((p) => p[c.x]), Y = list.map((p) => p[c.y]);
      const span = (v) => { const lo = Math.min(...v), hi = Math.max(...v), d = hi - lo || 1; return [lo - d * 0.07, hi + d * 0.07]; };
      const [x0, x1] = span(X), [y0, y1] = span(Y);
      const flip = !!M[c.y].low;
      const px = (v) => P.l + ((v - x0) / (x1 - x0)) * (W - P.l - P.r);
      const py = (v) => { const k = (v - y0) / (y1 - y0); return P.t + (flip ? k : 1 - k) * (H - P.t - P.b); };
      const n = (v) => Math.round(v * 10) / 10;
      const dot = (p, cls, r) => `<circle class="${cls}" cx="${n(px(p[c.x]))}" cy="${n(py(p[c.y]))}" r="${r}"/>`;
      const f = c.line ? fit(list.map((p) => ({ x: p[c.x], y: p[c.y] }))) : null;
      const guides = f
        ? `<line x1="${n(px(x0))}" y1="${n(py(f.a + f.b * x0))}" x2="${n(px(x1))}" y2="${n(py(f.a + f.b * x1))}"/>`
        : `<line x1="${n(px(middle(X)))}" y1="${P.t}" x2="${n(px(middle(X)))}" y2="${H - P.b}"/><line x1="${P.l}" y1="${n(py(middle(Y)))}" x2="${W - P.r}" y2="${n(py(middle(Y)))}"/>`;
      const sel = list.find((p) => p.id === on);
      const box = h("div", { class: "an-plot" });
      box.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${guides}${list.filter((p) => !p.own && p !== sel).map((p) => dot(p, "o", 5.5)).join("")}${list.filter((p) => p.own && p !== sel).map((p) => dot(p, "me", 7.5)).join("")}${sel ? dot(sel, sel.own ? "me sel" : "o sel", 9.5) : ""}</svg>`;
      // names of one's own, beside their dots; a name that would lie on another one is left out (it stands in the list)
      const placed = [];
      for (const p of [sel, ...list.filter((q) => q.own && q !== sel)].filter(Boolean)) {
        const x = px(p[c.x]), y = py(p[c.y]);
        const w = p.name.length * 10 + 16;
        const left = x + w + 12 > W;
        const r = { x: left ? x - w - 12 : x + 12, y: y - 13, w, h: 26 };
        if (placed.some((q) => r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.h && q.y < r.y + r.h)) continue;
        placed.push(r);
        box.append(h("b", { class: ["an-name", p === sel && "sel"], style: { left: (100 * r.x) / W + "%", top: (100 * Math.max(0, Math.min(H - 26, r.y))) / H + "%", width: (100 * w) / W + "%", textAlign: left ? "right" : "left" } }, p.name));
      }
      return [
        h("div", { class: "an-ax" }, h("span", null, "↑ " + t(M[c.y].name) + (flip ? t(L(", wenig ist oben", ", fewer is up")) : ""))),
        box,
        h("div", { class: "an-ax r" }, h("span", null, t(M[c.x].name) + " →")),
        legend(["me", c.clubs ? L("Dein Club", "Your club") : L("Deine Spieler", "Your players")], ["o", L("Andere", "Others")], ["ln", f ? L("Üblich für das Rating", "Usual for the rating") : L("Mitte der Region", "The region's middle")]),
      ];
    }
    /** who has how much of the team's numbers */
    function shares(v) {
      const list = v.people.filter((p) => p.line && p.line.games);
      const KEYS = [["goals", L("Tore", "Goals")], ["assists", L("Vorlagen", "Assists")], ["saves", L("Paraden", "Saves")], ["shots", L("Schüsse", "Shots")]];
      return h("div", { class: "an-share", style: { "--n": KEYS.length } }, h("span", null), KEYS.map(([k, n]) => h("small", null, t(n), h("em", null, whole(v.sums[k])))),
        list.flatMap((p) => [h("b", null, p.name), ...KEYS.map(([k]) => { const x = v.sums[k] ? p.line.sums[k] / v.sums[k] : 0; return h("i", null, h("u", { style: { width: 100 * x + "%" } }), h("span", null, Math.round(100 * x) + " %")); })]));
    }
    const shareSays = (v) => {
      const p = v.people.filter((x) => x.line && x.line.games).sort((a, b) => b.line.sums.goals - a.line.sums.goals)[0];
      return p && v.sums.goals ? t(L("{n} schiesst {a} eurer Tore.", "{n} scores {a} of your goals."), { n: p.name, a: pc(p.line.sums.goals / v.sums.goals) }) : "";
    };

    function compare(v, page) {
      const list = CHARTS.map((c) => ({ ...c, list: c.items(v).filter((p) => Number.isFinite(p[c.x]) && Number.isFinite(p[c.y])) })).filter((c) => c.list.length >= 5);
      const items = [...list.map((c) => ({ ...c, line1: c.says(v, c.list) })), v.people.some((p) => p.line) ? { id: "share", icon: "users", title: L("Anteile im Team", "Shares in the team"), line1: shareSays(v) } : null].filter(Boolean);
      if (!items.length) return noMatches();
      if (page.sub) {
        const c = items.find((x) => x.id === page.sub.id);
        if (c && c.list) return c.id === "mine" ? { ...ranking(v, c), bar: { say: [t(M[c.x].name), t(M[c.y].name)], more: [ui.button("an/ay", L("Nach oben", "Upwards"), () => axis(page, "y"), "chart")], cta: { key: "an/ax", title: L("Nach rechts", "To the right"), icon: "forward", run: () => axis(page, "x") } } } : ranking(v, c);
      }
      const ld = ui.listDetail({
        id: "an/x", items, key: (c) => c.id,
        row: (c) => ({ art: ctx.icon(c.icon, 34), title: c.title, sub: c.line1, side: c.list ? ctx.icon("chevron", 24) : null, cls: "an-tall" }),
        detail: (c) => h("div", { class: "g-panel g-glass an-chart" }, c.list ? scatter(c, c.list) : shares(v)),
        run: (c) => c.list && page.open({ kind: "chart", id: c.id }),
      });
      return { sub: seasonOf(v) || t(L("Dein Club unter den Clubs der Region", "Your club among the clubs of the region")), left: { nodes: ui.scroll("an/x", ld.list) }, right: { nodes: ld.detail } };
    }
    /** one picture with its list: whoever is selected in the list is marked in the picture */
    function ranking(v, c) {
      const low = M[c.by] && M[c.by].low;
      const list = c.list.slice().sort((a, b) => (low ? a[c.by] - b[c.by] : b[c.by] - a[c.by]));
      const show = (p) => (c.by === "over" ? (p.over >= 0 ? "+" : "−") + whole(Math.abs(p.over)) : M[c.by].show(p[c.by]));
      const ld = ui.listDetail({
        id: "an/r" + c.id, items: list, key: (p) => p.id, high: 80, at: (list.find((p) => p.own) || {}).id,
        row: (p, i) => ({ cls: p.own ? "me an-own" : "", art: h("em", { class: "an-no" }, String(i + 1)), title: p.name, sub: c.clubs ? t(L("{a}:{b} Serien", "{a}:{b} series"), { a: p.won, b: p.series - p.won }) : p.clubName, side: h("b", { class: "an-n" }, show(p)) }),
        detail: (p) => [h("div", { class: "g-panel g-glass an-chart" }, scatter(c, c.list, p.id)), ui.panel(null, ui.kv([[M[c.x].name, M[c.x].show(p[c.x])], [M[c.y].name, M[c.y].show(p[c.y])], [L("Spiele", "Games"), whole(p.games)]]))],
      });
      return { title: c.title, sub: c.by === "over" ? t(L("Punkte pro Spiel über oder unter dem, was das Rating erwarten lässt", "Points a game above or below what the rating suggests")) : t(M[c.by].name), left: { nodes: ui.scroll("an/r", ld.list) }, right: { nodes: ld.detail } };
    }

    // ---------------------------------------------------------------- the page

    return {
      place: "stats",
      mid: true,
      title: L("Analyse", "Analysis"),
      load: async () => {
        const v = await get();
        const was = last && last.talk && last.talk.seen;
        last = v;
        if (!v || (v.talk && v.talk.seen) !== was) ctx.ui.update();
        return v || { none: true, matches: [] };
      },
      every: 8000,
      parts: (v) => {
        if (v.none) return [];
        return [
          { id: "matches", title: L("Matches", "Matches") },
          v.manager ? { id: "coach", title: L("Co-Trainer", "Coach"), badge: v.talk && !v.talk.seen && v.talk.list.length ? v.talk.list.length : null } : null,
          { id: "club", title: L("Club", "Club") },
          v.open ? { id: "players", title: L("Spieler", "Players") } : null,
          v.open ? { id: "compare", title: L("Vergleich", "Comparison") } : null,
        ].filter(Boolean);
      },
      view: (v, part, page) => {
        if (v.none) return { left: { nodes: ui.empty("chart", L("Du hast noch keinen Club", "You have no club yet"), L("Mit einem Club stehen hier seine Matches.", "With a club its matches are here.")) } };
        if (page.sub && page.sub.kind === "match") return match(v, page.sub);
        if (part === "coach") return coach(v, page);
        if (part === "club" && !v.open) return missing(page, "data_analyst", L("Du hast keinen Datenanalysten", "You have no data analyst"), L("Er vergleicht Club und Spieler mit der ganzen Region und zeigt, wo ihr stark seid und wo nicht.", "He compares the club and the players with the whole region and shows where you are strong and where not."));
        if (part === "club") return club(v);
        if (part === "players") return players(v);
        if (part === "compare") return compare(v, page);
        return matches(v, page);
      },
    };
  });
};

const CSS = `
.an-gap { margin-top: 16px; } .an-end { display: flex; align-items: center; gap: 14px; } .an-end b { font-size: 26px !important; font-weight: 550; font-variant-numeric: tabular-nums; } .an-end small { min-width: 46px; font-size: 19px !important; color: var(--dim); text-align: right; }
.an-res { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 7px; font: 600 18px/1 Bahnschrift, sans-serif; } .an-res.w { background: rgba(95, 211, 141, .22); color: var(--green); } .an-res.l { background: rgba(255, 139, 139, .2); color: #ff8b8b; }
.an-five { margin-bottom: 14px; padding: 14px 10px 12px !important; } .an-five .g-big small { font-size: 16px; } .an-five .g-big b { font-size: 38px; }
.an-who { display: flex; align-items: center; gap: 18px; } .an-who > :is(.ig-crest, .ig-photo) { flex: none; width: 72px; height: 72px; border-radius: 9px; object-fit: contain; } .an-who > svg { flex: none; color: #b9c8d8; } .an-who > div { min-width: 0; } .an-who b { display: block; font-size: 28px; line-height: 1.15; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .an-who small { display: block; margin-top: 3px; font-size: 18px; color: var(--dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.an-noface { display: grid !important; place-items: center; background: rgba(130, 160, 192, .16); } .an-noface b { font-size: 20px !important; font-weight: 550; color: #c9d5e2; }
.an-vs { display: grid; grid-template-columns: 58px 1fr 58px; align-items: center; gap: 12px; padding: 6px 0; } .an-vs > b { font-size: 25px; font-weight: 550; text-align: center; font-variant-numeric: tabular-nums; } .an-vs small { display: block; text-align: center; font-size: 17px; color: var(--dim); } .an-vs i { display: flex; gap: 3px; height: 8px; margin-top: 4px; } .an-vs u { height: 8px; border-radius: 3px; } .an-vs .us { background: #58a8e8; } .an-vs .foe { background: #f09a4e; }
.an-shots + .an-shots { margin-top: 14px; } .an-shots > span { display: flex; justify-content: space-between; font-size: 18.5px; } .an-shots > span > span { color: var(--dim); } .an-shots b { font-weight: 550; } .an-shots > i { display: flex; gap: 3px; height: 32px; margin-top: 7px; } .an-shots u { display: grid; place-items: center; min-width: 26px; border-radius: 5px; text-decoration: none; font: 600 18px/1 Bahnschrift, sans-serif; } .an-shots .goal { background: #74dcec; color: #0b2027; } .an-shots .saved { background: #2f7f9b; color: #fff; } .an-shots .miss { background: rgba(140, 162, 188, .32); color: #fff; }
.an-legend { display: flex; flex-wrap: wrap; gap: 6px 22px; margin-top: 13px; font-size: 17px; color: var(--dim); } .an-legend span { display: flex; align-items: center; gap: 9px; } .an-legend i { width: 14px; height: 14px; border-radius: 4px; } .an-legend .goal { background: #74dcec; } .an-legend .saved { background: #2f7f9b; } .an-legend .miss { background: rgba(140, 162, 188, .5); } .an-legend .me { border-radius: 50%; background: var(--cyan); } .an-legend .o { border-radius: 50%; border: 2px solid #8fa3b8; } .an-legend .ln { height: 0; width: 22px; border-radius: 0; border-top: 2px dashed #8fa3b8; } .an-legend .avg { width: 3px; height: 16px; background: #fff; }
.an-games { display: flex; gap: 8px; } .an-games > div { flex: 1; display: grid; justify-items: center; align-content: start; padding: 8px 4px; border-radius: 8px; background: var(--glass-2); border-bottom: 3px solid #e8665f; } .an-games > .w { border-bottom-color: var(--green); } .an-games small { font-size: 16px; color: var(--dim); white-space: nowrap; } .an-games b { font-size: 23px; font-weight: 550; } .an-games em { font-style: normal; font-size: 16px; color: var(--dim); }
.an-mvp { margin-left: 10px; padding: 0 7px; border-radius: 6px; font: 600 16px/1.3 Bahnschrift, sans-serif; background: rgba(240, 182, 83, .2); color: var(--amber); }
.an-heat .mr-field { position: relative; width: 300px; margin: 0 auto 12px; border-radius: 12px; overflow: hidden; background: linear-gradient(180deg, #0f2a1c, #0b2016); } .an-heat canvas { display: block; width: 100%; height: auto; } .an-heat .lab { position: absolute; left: 0; right: 0; text-align: center; font-size: 16px; color: rgba(255, 255, 255, .7); } .an-heat .lab.top { top: 16px; } .an-heat .lab.bot { bottom: 16px; }
.g-row.an-say { min-height: 118px; } .an-say b { font-size: 20.5px !important; line-height: 1.35 !important; font-weight: 450 !important; white-space: normal !important; } .an-say small { margin-top: 7px; font-size: 19px !important; color: var(--cyan) !important; white-space: normal !important; } .an-say .an-noface b { font-size: 20px !important; } .an-say.done small { color: var(--green) !important; } .an-say .g-end { color: var(--green); }
.g-row.an-tall { min-height: 92px; } .an-tall small { white-space: normal !important; }
.an-bar { padding: 9px 0; } .an-bar > span { display: flex; justify-content: space-between; align-items: baseline; font-size: 19px; } .an-bar > span > span { color: #d3dce7; } .an-bar b { font-size: 25px; font-weight: 550; font-variant-numeric: tabular-nums; } .an-bar b.up { color: var(--green); } .an-bar b.down { color: #ff8b8b; } .an-line { position: relative; display: block; height: 8px; margin: 6px 0 7px; border-radius: 4px; background: rgba(140, 162, 188, .2); } .an-line > i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 4px; background: linear-gradient(90deg, #4d86dd, #63c5f0); } .an-line > u { position: absolute; top: -5px; width: 3px; height: 18px; margin-left: -1px; border-radius: 2px; background: #fff; } .an-bar > small { display: flex; justify-content: space-between; font-size: 17px; color: var(--dim); }
.an-who:has(+ .an-pair) > .ig-photo { width: 56px; height: 56px; } .an-pair { margin-top: 10px; display: grid; grid-template-columns: 1fr 1fr; gap: 0 28px; } .an-pair .an-bar > small span:first-child { display: none; } .an-pair .an-bar { padding: 7px 0; } .an-pair .an-bar > small { justify-content: flex-start; } .an-pair .an-bar > span { font-size: 17.5px; white-space: nowrap; } .an-pair .an-bar b { font-size: 22px; }
.an-chart { padding: 16px 18px 16px !important; } .an-plot { position: relative; border-radius: 8px; background: rgba(9, 14, 24, .42); } .an-plot svg { display: block; width: 100%; height: auto; } .an-plot line { stroke: #8fa3b8; stroke-width: 1.5; stroke-dasharray: 6 6; opacity: .75; } .an-plot .o { fill: rgba(143, 163, 184, .16); stroke: #8fa3b8; stroke-width: 1.8; } .an-plot .me { fill: var(--cyan); stroke: #10202c; stroke-width: 2; } .an-plot .sel { stroke: var(--coral); stroke-width: 4; }
.an-name { position: absolute; font-size: 17px; line-height: 26px; font-weight: 500; color: #e6eef6; white-space: nowrap; text-shadow: 0 1px 4px #000, 0 0 3px #000; } .an-name.sel { color: #fff; font-weight: 600; }
.an-ax { font-size: 17px; color: var(--dim); margin: 0 2px 8px; } .an-ax.r { margin: 8px 2px 0; text-align: right; }
.an-no { font-style: normal; font-size: 24px; color: var(--dim); font-variant-numeric: tabular-nums; } .an-n { font-size: 25px !important; font-variant-numeric: tabular-nums; } .an-own b { color: var(--cyan); }
.an-share { display: grid; grid-template-columns: 1.35fr repeat(var(--n), 1fr); gap: 14px 12px; align-items: center; } .an-share > small { font-size: 16px; text-align: center; color: var(--dim); } .an-share em { display: block; font-style: normal; font-size: 21px; color: var(--text); } .an-share > b { font-size: 19px; font-weight: 550; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .an-share > i { position: relative; display: block; height: 34px; border-radius: 6px; background: rgba(140, 162, 188, .16); overflow: hidden; } .an-share u { position: absolute; left: 0; top: 0; bottom: 0; background: linear-gradient(90deg, #3f6fb8, #4d9ccc); } .an-share > i span { position: absolute; inset: 0; display: grid; place-items: center; font: 550 18px/1 Bahnschrift, sans-serif; color: #fff; text-shadow: 0 1px 3px rgba(0, 0, 0, .7); }
`;
