"use strict";

/** Rocket League today (window): the numbers, and the boom while there is one. Drawn by page.js in every menu. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const nice = (n) => ctx.ui.number(Math.round(n || 0));
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const act = (what) => async () => {
    const r = await ctx.invoke("act", { what });
    if (!r || !r.ok) throw new Error((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")));
    if (r.text) ctx.ui.toast(r.text, "success");
  };
  const chart = (days) => () => {
    const max = Math.max(...days.map((x) => x.n), 1);
    return h("div", { class: "rb-chart", role: "img", "aria-label": t(L("Spieler pro Tag", "Players per day")) }, days.map((x, i) => h("i", { class: i === days.length - 1 ? "on" : "", style: { height: Math.max(4, (x.n / max) * 100) + "%" }, title: `${ctx.ui.date ? ctx.ui.date(x.d) : x.d}: ${nice(x.n)}` })));
  };
  page(ctx, {
    tab: { id: "rl-boom.main", section: "stats", title: L("Rocket League heute", "Rocket League today"), order: 5, visible: () => !!(ctx.game.snapshot() || {}).career && !!ctx.snapshot(), badge: () => ((ctx.snapshot() || {}).boom ? "dot" : 0), ingame: { group: "stats", sub: L("Spielerzahlen und Booms", "Player numbers and booms"), icon: "globe" } },
    load: () => ctx.invoke("view"),
    none: L("Gerade keine Zahlen.", "No numbers right now."),
    sub: (v) => t(L("{n} Leute spielen heute gleichzeitig", "{n} people play at the same time today"), { n: nice(v.online) }),
    css: ".rb-chart { display: flex; align-items: flex-end; gap: 4px; height: 170px; margin: 10px 0 14px; } .rb-chart i { flex: 1; min-width: 3px; border-radius: 3px 3px 0 0; background: rgba(140, 175, 220, .42); } .rb-chart i.on { background: #ff8a5c; }",
    spec(v) {
      const b = v.now;
      const world = {
        title: L("Spieler gleichzeitig", "Players at the same time"),
        big: [{ label: L("Heute", "Today"), value: nice(v.online) }, { label: L("Rekord", "Record"), value: nice(v.best && v.best.n) }],
        node: chart(v.days),
        lines: [L("Jeder Balken ist ein Tag.", "Each bar is a day."), v.best && v.best.by ? t(L("Den Rekord brachte {name}.", "{name} brought the record."), { name: v.best.by }) : null].filter(Boolean),
      };
      const news = { title: L("Zuletzt", "Latest"), lines: v.log.length ? v.log.slice(0, 6).map((x) => ({ text: x.text, tone: x.tone })) : [{ text: L("Alles ruhig. Entdeckt ein grosser Streamer das Spiel, steht es hier.", "All quiet. When a big streamer discovers the game, it stands here."), tone: "dim" }] };
      const past = v.past.length ? { title: L("Frühere Booms", "Earlier booms"), lines: v.past.map((x) => t(L("{name}: {n} Spieler, erreichte {rank}", "{name}: {n} players, reached {rank}"), { name: x.name, n: nice(x.peak), rank: x.rank })) } : null;
      if (!b) return [{ id: "world", title: L("Heute", "Today"), left: [world], right: [news, past] }];
      const boom = {
        title: t(L("{name} spielt Rocket League", "{name} plays Rocket League"), { name: b.name }),
        big: [{ label: L("Mehr Spieler", "More players"), value: `×${b.factor}` }, { label: L("Tage noch", "Days left"), value: b.left }, { label: L("Rang", "Rank"), value: b.rank }],
        lines: [t(L("{n} Follower schauen zu. Solange der Boom läuft, wachsen alle deine Kanäle schneller.", "{n} followers are watching. While the boom lasts, all your channels grow faster."), { n: nice(b.size) }), { text: t(L("Dir hat er bisher {n} Follower gebracht.", "It has brought you {n} followers so far."), { n: nice(b.won) }), tone: "good" }],
        rows: !v.can ? [] : [
          { key: "coach", icon: "target", title: t(L("{name} live trainieren", "Coach {name} live"), { name: b.name }), sub: b.top ? L("Champion erreicht. Mehr geht nicht.", "Champion reached. That is all there is.") : b.wait ? t(L("Wieder in {n} Tagen", "Again in {n} days"), { n: b.wait }) : L("Vor dem ganzen Publikum einen Rang höher. Kostet Kraft.", "One rank up in front of the whole audience. Costs energy."), off: b.top || !!b.wait, run: act("coach") },
          { key: "show", icon: "trophy", title: L("Showmatch für die Neuen", "Show match for the new players"), sub: b.did.show ? L("Schon gespielt", "Played already") : L("Einmal pro Boom: Geld und viele Zuschauer.", "Once a boom: money and many viewers."), off: !!b.did.show, run: act("show") },
          { key: "joke", icon: "chat", title: t(L("Über {name} witzeln", "Joke about {name}"), { name: b.name }), sub: b.did.joke ? L("Schon gemacht", "Done already") : L("Kommt super an oder richtig schlecht.", "Goes down great or really badly."), off: !!b.did.joke, run: act("joke") },
        ],
      };
      return [{ id: "boom", title: L("Der Boom", "The boom"), badge: "!", left: [boom], right: [news] }, { id: "world", title: L("Heute", "Today"), left: [world], right: [past, news] }];
    },
  });
};
