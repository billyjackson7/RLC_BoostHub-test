// @ts-check
"use strict";

/**
 * My Plugin (window): one page, twice. The hub's own window shows the tab's render(); the menu inside Rocket League
 * shows the page made for it (ctx.ingame.page). Everything inside ctx.ingame runs only in Rocket League.
 *
 * @param {import("../../types/boosthub").WindowContext} ctx
 */
module.exports = function activate(ctx) {
  const PAGE = "my-plugin.main";
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  /** @typedef {{ matches: number, all: { goals: number, saves: number, demos: number } }} Data */
  const data = () => /** @type {Data | null} */ (ctx.snapshot());
  const numbers = (/** @type {Data} */ d) => [
    { icon: "target", label: L("Tore", "Goals"), value: d.all.goals },
    { icon: "check", label: L("Paraden", "Saves"), value: d.all.saves },
    { icon: "car", label: L("Demos", "Demos"), value: d.all.demos },
  ];

  // ------------------------------------------------------------------ the hub's window

  ctx.ui.addTab({
    id: PAGE,
    section: "stats",
    title: L("Mein Plugin", "My Plugin"),
    order: 60,
    visible: () => !!data(),
    // how the page stands in the menu inside Rocket League: its line in the list (group: another menu than "stats")
    ingame: { sub: L("Tore, Paraden und Demos", "Goals, saves and demos") },
    render(el) {
      const d = data();
      if (!d) return;
      el.append(ctx.ui.kit.stats(numbers(d)));
    },
  });

  // ------------------------------------------------------------------ the menu inside Rocket League

  // the same page, made for the big picture: a column on the left, one on the right, a bar at the bottom
  ctx.ingame.page(PAGE, (ui) => ({
    title: L("Mein Plugin", "My Plugin"),
    load: () => data(),
    sub: L("Die Anzeige im Match: in den Einstellungen", "The panel in the match: in the settings"),
    view: (/** @type {Data} */ d, /** @type {string} */ _part, page) => ({
      left: { title: L("Dein Team", "Your team"), nodes: [d.matches ? ui.panel(null, ui.big(numbers(d))) : ui.empty("chart", L("Noch nichts gezählt", "Nothing counted yet"), L("Spiel ein Match in Rocket League.", "Play a match in Rocket League."))] },
      right: d.matches ? { title: L("Pro Match", "Per match"), nodes: [ui.panel(null, ui.kv(numbers(d).map((x) => [x.label, (x.value / d.matches).toFixed(1)])))] } : null,
      bar: {
        say: [ui.t(L("{n} Matches", "{n} matches"), { n: d.matches })],
        cta: {
          key: "my-plugin/reset",
          title: L("Zurücksetzen", "Reset"),
          off: !d.matches,
          first: true,
          run: async () => {
            if (await ctx.ui.kit.confirm({ title: L("Alles auf null?", "Start again from zero?"), danger: true })) page.do(() => ctx.invoke("reset").then(() => ctx.game.refresh()), L("Zurückgesetzt", "Reset"));
          },
        },
      },
    }),
  }));

  // a section of its own on a page that is there already: L1/R1 on "Your stats" lead to it
  ctx.ingame.extend("stats.me", (ui) => ({
    when: () => !!data() && !!(/** @type {Data} */ (data()).matches),
    parts: [
      {
        id: "team",
        title: L("Mein Plugin", "My Plugin"),
        view: () => ({ left: { title: L("Dein Team", "Your team"), nodes: [ui.panel(null, ui.big(numbers(/** @type {Data} */ (data()))))] } }),
      },
    ],
  }));

  // an entry in a menu: here in the game menu, below "Settings" (the menu's own stand at 10, 20, 30 ...)
  ctx.ingame.addEntry({ id: "my-plugin.open", menu: "system", order: 25, icon: "target", title: L("Mein Plugin", "My Plugin"), visible: () => !!data(), page: PAGE });

  ctx.on("changed", () => ctx.ingame.update());
};
