// @ts-check
"use strict";

/**
 * My Plugin (game logic): counts the goals, saves and demos of your team while a match runs (ctx.rl), shows them in a
 * panel inside Rocket League and keeps them in the career save.
 *
 * @param {import("../../types/boosthub").MainContext} ctx
 */
module.exports = function activate(ctx) {
  /** @typedef {{ goals: number, saves: number, demos: number }} Count */
  const zero = () => ({ goals: 0, saves: 0, demos: 0 });
  const store = ctx.store.define({ version: 1, defaults: () => ({ matches: 0, all: zero() }) });
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

  /** the match that runs now, or null @type {Count | null} */
  let now = null;

  /** the panel in Rocket League: an id of yours, what it shows; null takes it away */
  function show() {
    if (!now || !ctx.settings.get("panel")) return ctx.rl.panel("live", null);
    return ctx.rl.panel("live", {
      title: L("Dein Team", "Your team"),
      color: "#ff7054",
      position: ctx.settings.get("position"),
      where: "matches",
      lines: [
        { text: L("Tore", "Goals"), value: now.goals },
        { text: L("Paraden", "Saves"), value: now.saves },
        { text: L("Demos", "Demos"), value: now.demos },
      ],
    });
  }

  const count = (/** @type {keyof Count} */ what) => (/** @type {any} */ moment) => {
    if (!moment.my) return; // the other team's
    now = now || zero();
    now[what]++;
    show();
  };
  ctx.rl.on("kickoff", () => {
    now = zero();
    show();
  });
  ctx.rl.on("goal", count("goals"));
  ctx.rl.on("save", count("saves"));
  ctx.rl.on("epic-save", count("saves"));
  ctx.rl.on("demo", count("demos"));
  ctx.rl.on("end", () => {
    const state = ctx.game.state();
    if (now && state && ctx.game.runsFor(state)) {
      const d = store.get(state);
      d.matches++;
      for (const k of /** @type {(keyof Count)[]} */ (Object.keys(now))) d.all[k] += now[k];
      ctx.ui.push("changed", {});
    }
    now = null;
    show();
  });
  ctx.settings.onChange(show);

  // the window's pages draw from this
  ctx.ui.snapshot((state) => store.get(state));
  ctx.actions.register("reset", () => {
    const state = ctx.game.state();
    if (state) store.clear(state);
    return true;
  }, { saves: true });
};
