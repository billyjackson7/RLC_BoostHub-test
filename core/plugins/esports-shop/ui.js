"use strict";

/** Esports shop (window): your club's two decals, what they sold, and everybody's best sellers. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const n0 = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
  const SIDE = { home: L("Heim-Decal", "Home decal"), away: L("Auswärts-Decal", "Away decal") };
  const WHY = { club: L("Dafür brauchst du einen Club", "You need a club for this"), gone: L("Dieses Decal gibt es nicht mehr", "This decal is no longer there") };
  const garage = async () => ctx.ui.select("car-presets.editor");
  const choose = (v, side) => async () => {
    if (!v.decals.length) {
      const yes = await ctx.ui.choice({ title: L("Noch kein eigenes Decal", "No decal of your own yet"), text: L("Bau zuerst eins in der Garage, unter Auto, Aufkleber. Danach kannst du es hier in den Verkauf geben.", "Build one in the garage first, under Car, Decals. Then you can put it on sale here."), options: [{ label: L("Zur Garage", "To the garage"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }] });
      return yes ? garage() : undefined;
    }
    const pick = await ctx.ui.choice({ title: t(SIDE[side]), text: L("Welches deiner Decals verkauft der Club diese Saison?", "Which of your decals does the club sell this season?"), options: [...v.decals.slice(0, 12).map((d) => ({ label: d.name, value: d.id })), { label: L("Das Design des Clubs", "The club's design"), value: "club" }] });
    if (!pick) return;
    const r = await ctx.invoke("design", { side, id: pick === "club" ? "" : pick });
    if (!r || !r.ok) throw new Error(t((r && WHY[r.why]) || L("Das hat nicht geklappt", "That did not work")));
    ctx.ui.toast(t(L("Im Verkauf", "On sale")), "success");
  };
  page(ctx, {
    tab: {
      id: "esports-shop.main", section: "garage", title: L("Esports-Shop", "Esports shop"), order: 16,
      visible: () => !!(ctx.game.snapshot() || {}).career,
      ingame: { group: "garage", sub: L("Die Decals deines Clubs und ihre Verkäufe", "Your club's decals and their sales"), icon: "chart" },
    },
    load: () => ctx.invoke("view"),
    none: L("Öffne zuerst eine Karriere.", "Open a career first."),
    sub: (v) => (v.club ? t(L("{club} · Saison {n}", "{club} · Season {n}"), { club: v.club.name, n: v.season }) : ""),
    spec(v) {
      const row = (side, i) => ({ key: "d-" + side, icon: "star", title: SIDE[side], sub: v.design[side] ? t(L("Dein Design: {n}", "Your design: {n}"), { n: v.design[side].name }) : L("Design des Clubs. Drücken, um deins zu nehmen.", "The club's design. Press to use yours."), side: n0(v.sold[i]), run: choose(v, side) });
      return [
        {
          id: "own", title: L("Dein Club", "Your club"),
          left: v.club
            ? [
                { title: L("Diese Saison verkauft", "Sold this season"), big: [{ label: L("Decals", "Decals"), value: n0(v.sold[0] + v.sold[1]) }, { label: L("Letzte Woche", "Last week"), value: "+" + n0(v.fresh) }, { label: L("Platz", "Place"), value: v.place ? "#" + v.place : "–" }] },
                { title: L("Im Regal", "On the shelf"), rows: [row("home", 0), row("away", 1)] },
              ]
            : [{ title: L("Noch kein Club", "No club yet"), lines: [L("Mit deinem ersten Vertrag kommt ein Decal mit deinem Namen dazu.", "Your first contract brings a decal with your name on it.")] }],
          right: [
            { title: v.player ? L("Dein Anteil", "Your share") : L("Einnahmen des Clubs", "The club's income"), big: [{ label: L("Diese Saison", "This season"), value: ctx.ui.money(v.money, { full: true }) }], lines: [
              { text: v.seen ? t(L("Etwa {n} % der Fremden in Ranked fahren dein Auto.", "About {n}% of strangers in ranked drive your car."), { n: v.seen }) : L("Verkauf ein eigenes Design. Ab 5000 Stück siehst du es an Autos in Ranked.", "Sell a design of your own. From 5000 on you see it on cars in ranked."), tone: v.seen ? "good" : "dim" },
              { text: L("Mehr verkauft sich nach Siegen, in den Wochen nach einem LAN-Titel und ganz am Anfang der Saison.", "More is sold after wins, in the weeks after a LAN title and right at the start of the season."), tone: "dim" },
            ] },
            v.past.length ? { title: L("Frühere Saisons", "Past seasons"), rows: v.past.map((x) => ({ key: "p-" + x.s, title: t(L("Saison {n}", "Season {n}"), { n: x.s }), sub: t(L("Bestseller: {c}", "Best seller: {c}"), { c: x.top }), side: n0(x.n) })) } : null,
          ].filter(Boolean),
        },
        {
          id: "top", title: L("Bestseller", "Best sellers"),
          left: [{ title: L("Die meistverkauften Decals", "The best-selling decals"), lines: v.top.length ? null : [L("Die erste Woche läuft noch.", "The first week is still running.")], rows: v.top.map((x, i) => ({ key: `t-${x.id}-${x.kind}`, title: `${i + 1}. ${x.name}${x.mine ? " ★" : ""}`, sub: SIDE[x.kind ? "away" : "home"], side: n0(x.n) })) }],
          right: [{ title: L("So kommt man nach oben", "How to get to the top"), lines: [L("Viele Fans, ein bekannter Spieler und ein LAN-Titel. Ein eigenes Design bringt etwas mehr.", "Many fans, a well-known player and a LAN title. A design of your own brings a little more.")] }],
        },
      ];
    },
  });
};
