"use strict";

/**
 * The switch between the menu's designs (the setting "Menu design"; design.js on the main side loads the page again).
 * And where the menu stands, for the way back after that.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { L } = ig;

  /** @param {string} to the value of the setting */
  ig.toDesign = async (to) => {
    const s = await ctx.invoke("design").catch(() => null);
    if (!s || to === s.chosen) return;
    // it is on the screen already: only the change that still waited is called off
    if (to !== s.now) {
      const ok = await ctx.ui.choice({
        title: L("Anderes Menü-Design?", "Another menu design?"),
        text: s.busy
          ? L("Es kommt, sobald das laufende Match vorbei ist. Deine Karriere und Rocket League laufen weiter.", "It comes as soon as the running match is over. Your career and Rocket League go on.")
          : L("Das Menü lädt kurz neu und kommt auf dieser Seite wieder. Deine Karriere und Rocket League laufen weiter.", "The menu loads again for a moment and comes back on this page. Your career and Rocket League go on."),
        options: [{ label: L("Wechseln", "Switch"), value: true, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: false }],
      });
      if (!ok) return;
    }
    try {
      await ctx.settings.set("design", to);
    } catch (e) {
      ctx.ui.toast(e.message, "error");
    }
  };

  /** where the player is; busy: the page must not go away now (a question, a match's screen, a search) */
  function where() {
    const tab = RLC.shell.activeTab();
    const front = ig.state.front;
    const page = (ig.screens.get(front) || {}).page;
    const shell = RLC.shell;
    return {
      career: !!ig.career(),
      tab: tab && tab.section !== "home" ? tab.id : "",
      part: (page && page.part) || "",
      level: front.startsWith("home/") ? front.slice(5) : "",
      focus: (!ctx.input.pointer && ctx.focus.current && ctx.focus.current.getAttribute("data-focus-key")) || "",
      busy: !!((shell.overlays && shell.overlays.open) || shell.pickerOpen || ig.state.window || /^(win|match)\//.test(front) || ig.grab),
    };
  }
  RLC.ingame = Object.assign(RLC.ingame || {}, { where });
};
