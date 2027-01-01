"use strict";

/** Your legend (window): what the scene remembers of you, the record book in sentences, "at your age", who shines on a stage. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const who = (kind, id) => async () => {
    const I = typeof RLC !== "undefined" ? RLC.ingame : null;
    const action = kind === "t" ? { action: "club-detail", team: id } : { action: "player-detail", pid: id };
    if (I && typeof I.act === "function") return void I.act(action);
    const f = ctx.game.has && ctx.game.has(kind === "t" ? "openClub" : "openPlayer") ? ctx.game.get(kind === "t" ? "openClub" : "openPlayer") : null;
    if (typeof f === "function") f(id);
  };
  const stat = (x) => t(L("{a} Titel · {b} Tore · {c} Seriensiege", "{a} titles · {b} goals · {c} series won"), { a: x[0], b: x[1], c: x[2] });
  const dateOf = (d) => {
    const x = new Date(String(d || "").slice(0, 10) + "T12:00:00Z");
    const lang = ctx.i18n && ctx.i18n.language ? ctx.i18n.language() : "en";
    return Number.isNaN(x.getTime()) ? "" : x.toLocaleDateString(lang === "en" ? "en-GB" : lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  };
  const board = (list) => () => h("div", { class: "lg-signs" }, list.map((x) => h("span", { class: "lg-sign " + x.tone }, x.text)));
  const { draw } = ctx.deskScene || (typeof require === "function" ? require("./scene") : {});
  const MOOD = {
    sun: L("Draussen scheint die Sonne. Dir geht es gut.", "The sun is out. You feel good."),
    clouds: L("Ein paar Wolken. Alles normal.", "A few clouds. All normal."),
    rain: L("Es regnet. Ein Sieg oder eine Pause würde guttun.", "It is raining. A win or a break would do you good."),
    storm: L("Draussen stürmt es. Du brauchst Ruhe.", "There is a storm outside. You need some rest."),
  };
  const deskOf = (v) => () => {
    const el = h("div", { class: "lg-desk" });
    el.innerHTML = draw({ ...v.desk, name: v.name, nick: v.nick ? v.nick.name : "", signs: v.signs.map((x) => x.text) });
    return el;
  };
  page(ctx, {
    tab: {
      id: "legend.main", section: "stats", title: L("Deine Legende", "Your legend"), order: 12,
      visible: () => !!(ctx.game.snapshot() || {}).career,
      ingame: { group: "stats", sub: L("Rekorde, Spitzname, in deinem Alter", "Records, nickname, at your age"), icon: "star" },
    },
    css: `
.lg-signs { display: flex; flex-wrap: wrap; gap: 12px; padding: 6px 0 10px; } .lg-sign { padding: 12px 16px; border-radius: 4px; background: #f4efe2; color: #1b2233 !important; font-weight: 800; font-size: 18px; letter-spacing: .02em; box-shadow: 0 6px 14px rgba(0,0,0,.35); } .lg-sign:nth-child(odd) { transform: rotate(-2deg); } .lg-sign:nth-child(even) { transform: rotate(1.6deg); background: #ffe9a8; } .lg-sign.bad { background: #ffd3cc; color: #7c1511; }
`,
    load: () => ctx.invoke("view"),
    none: L("Hier steht etwas, sobald die ersten Serien gespielt sind.", "Something stands here once the first series are played."),
    sub: (v) => (v.nick ? `${v.name} · "${v.nick.name}"` : v.name || ""),
    spec(v) {
      const mine = v.mine.length
        ? v.mine.map((x) => ({ text: x.text, tone: x.record ? "good" : "" }))
        : [{ text: L("Noch steht nichts auf deiner Seite. Der erste Satz kommt mit dem ersten Rekord oder Titel.", "Nothing on your page yet. The first line comes with your first record or title."), tone: "dim" }];
      const out = [
        {
          id: "me", title: L("Du", "You"),
          left: [
            v.desk ? { title: L("Dein Platz", "Your place"), node: deskOf(v), lines: [{ text: MOOD[v.desk.kind] || "", tone: "dim" }] } : null,
            v.nick ? { title: L("Die Szene nennt dich", "The scene calls you"), big: [{ label: t(L("seit {d}: {why}", "since {d}: {why}"), { d: dateOf(v.nick.since), why: v.nick.why }), value: v.nick.name }] } : null,
            { title: L("Trivia", "Trivia"), lines: mine },
          ].filter(Boolean),
          right: [
            v.signs.length ? { title: L("Was die Fans hochhalten", "What the fans hold up"), node: board(v.signs) } : null,
            { title: L("So funktioniert es", "How it works"), lines: [
              { text: L("Einen Spitznamen kündigt niemand an. Er kommt aus deinen letzten 30 Serien und geht wieder, wenn er nicht mehr passt.", "Nobody announces a nickname. It comes out of your last 30 series and goes when it no longer fits."), tone: "dim" },
              { text: L("Jeder Rekord gehört genau einem. Wer ihn bricht, übernimmt den Satz.", "Every record belongs to exactly one. Who breaks it takes the line over."), tone: "dim" },
            ] },
          ].filter(Boolean),
        },
        {
          id: "book", title: L("Rekorde", "Records"),
          left: [{ title: t(L("{n} Rekorde der Szene", "{n} records of the scene"), { n: v.book.length }), lines: v.book.length ? null : [L("Noch keine.", "None yet.")], rows: v.book.map((x) => ({ key: "b-" + x.id, icon: x.kind === "t" ? "users" : "user", title: x.name + (x.mine ? " ★" : ""), sub: x.text, side: dateOf(x.date), run: who(x.kind, x.who) })) }],
          right: v.types.filter((x) => x.list.length).map((x) => ({
            title: x.k === "lan" ? L("Auf der Bühne besser", "Better on stage") : L("Online besser", "Better online"),
            rows: x.list.map((y) => ({ key: "t-" + y.id, icon: "user", title: y.name, sub: x.k === "lan" ? L("LAN-Spieler", "LAN player") : L("Online-Held", "Online merchant"), side: `${y.by > 0 ? "+" : "−"}${Math.abs(y.by)} %`, run: who("p", y.id) })),
          })).concat([{ title: L("Bühne oder Kinderzimmer", "Stage or bedroom"), lines: [{ text: L("Verglichen wird mit dem, was auf einem LAN normal ist. Es braucht 25 Spiele online und 15 auf der Bühne.", "Compared with what is normal at a LAN. It takes 25 games online and 15 on stage."), tone: "dim" }] }]),
        },
      ];
      if (v.pace && v.pace.list.length)
        out.splice(1, 0, {
          id: "age", title: L("In deinem Alter", "At your age"),
          left: [{ title: t(L("Die Grossen mit {n} Jahren", "The big names at {n}"), { n: v.pace.age }), rows: v.pace.list.map((x) => ({ key: "a-" + x.id, icon: "user", title: x.name, sub: stat(x.then), side: x.now[0] > x.then[0] ? t(L("heute {n} Titel", "{n} titles today"), { n: x.now[0] }) : "", run: who("p", x.id) })) }],
          right: [
            { title: t(L("Du mit {n} Jahren", "You at {n}"), { n: v.pace.age }), big: [{ label: L("LAN-Titel", "LAN titles"), value: v.pace.me[0] }, { label: L("Tore", "Goals"), value: v.pace.me[1] }, { label: L("Seriensiege", "Series won"), value: v.pace.me[2] }],
              lines: [{ text: t(L("Weiter als {a} von {b} Profis in deinem Alter.", "Further than {a} of {b} pros at your age."), { a: v.pace.ahead, b: v.pace.of }), tone: v.pace.ahead * 2 >= v.pace.of ? "good" : "" },
                { text: L("Gezählt wird, was in dieser Karriere gespielt wurde.", "What was played in this career counts."), tone: "dim" }] },
          ],
        });
      return out;
    },
  });
};
