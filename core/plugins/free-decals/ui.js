"use strict";

/** The decal rewards (window): three themes, what is earned and how far the next one is. Drawn by page.js in every menu. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const TAB = "free-decals.rewards";
  const pic = (x, open, said) => h("div", { class: "fd-one" + (open ? "" : " shut") }, h("div", { class: "fd-pic" }, x.thumb ? h("img", { src: x.thumb, alt: "" }) : null, open ? null : h("span", null, "🔒")), h("b", null, x.name), h("small", null, said));
  const theme = (x) => ({
    title: x.title,
    lines: [x.task],
    node: () => h("div", { class: "fd-row" }, x.steps.map((s) => h("div", null, pic(s, s.open, s.open ? t(L("Gehört dir", "Yours")) : s.said), h("div", { class: "fd-bar" }, h("i", { style: { width: Math.min(100, (x.n / s.at) * 100) + "%" } }))))),
  });
  page(ctx, {
    tab: { id: TAB, section: "garage", title: L("Belohnungen", "Rewards"), order: 18, visible: () => !!(ctx.game.snapshot() || {}).career, ingame: { sub: L("Aufkleber, die du dir verdienst", "Decals you earn by playing"), icon: "trophy" } },
    load: () => ctx.invoke("view"),
    none: L("Gerade nicht da.", "Not there right now."),
    sub: (v) => t(L("{n} von {all} verdient", "{n} of {all} earned"), { n: v.themes.flatMap((x) => x.steps).filter((s) => s.open).length, all: v.themes.flatMap((x) => x.steps).length }),
    css: ".fd-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 220px)); gap: 16px; margin: 8px 0 12px; } .fd-one { display: grid; gap: 4px; } .fd-pic { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; background: rgba(0, 0, 0, .3); } .fd-pic img { width: 100%; height: 100%; object-fit: cover; display: block; } .fd-one.shut img { filter: grayscale(.85) brightness(.45) !important; } .fd-pic span { position: absolute; inset: 0; display: grid; place-items: center; font-size: 30px; } .fd-one b { font-size: 17px; } .fd-one small { font-size: 14px; opacity: .75; } .fd-bar { height: 6px; margin-top: 6px; border-radius: 3px; overflow: hidden; background: rgba(255, 255, 255, .16); } .fd-bar i { display: block; height: 100%; background: #ff8a5c; }",
    spec(v) {
      const count = L("Es zählt, was du wirklich in Rocket League spielst, in allen Karrieren zusammen.", "What you really play in Rocket League counts, all careers together.");
      const free = { title: L("Für alle frei", "Free for everybody"), node: () => h("div", { class: "fd-row" }, v.free.map((x) => pic(x, true, t(L("Gehört dir", "Yours"))))), lines: [{ text: L("In der Garage unter Aufkleber, für Octane und Fennec.", "In the garage under Decal, for the Octane and the Fennec."), tone: "dim" }] };
      return v.themes.map((x, i) => ({ id: x.id, title: x.title, left: [{ ...theme(x), lines: [x.task, { text: count, tone: "dim" }] }], right: [free] }));
    },
  });
  ctx.on("earned", (x) => {
    ctx.ui.notify({ kicker: t(L("Belohnung", "Reward")), title: t(L("Neuer Aufkleber: {name}", "New decal: {name}"), { name: x.name }), text: t(L("Er liegt in deiner Garage.", "It is in your garage.")), action: { label: L("Ansehen", "View"), run: () => ctx.ui.select(TAB) } });
    ctx.ingame.update();
  });
};
