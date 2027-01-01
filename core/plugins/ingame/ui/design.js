"use strict";

/**
 * The switch between the menu's designs (the setting "Menu design"; design.js on the main side loads the page again), the
 * one question at the first start, and where the menu stands, for the way back after that. Shared by all designs.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;

  // "Animations in the menu": off, everything stands where it ends up (css/look.css)
  const still = () => document.documentElement.classList.toggle("ig-still", ctx.settings.get("motion") === false);
  ctx.events.on("settings:changed", still);
  still();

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

  // ------------------------------------------------------------------ asked once, at the first start with the choice

  const CHOICES = [
    { id: "standard", title: L("Standard", "Standard"), line: L("Ruhig und schnell, mit einer kurzen Liste", "Calm and quick, with one short list") },
    { id: "broadcast", title: L("Broadcast", "Broadcast"), line: L("Alle Menüs oben, Kacheln auf dem Start. Von slipz", "All menus at the top, tiles on the first screen. By slipz") },
  ];
  /** @param {string[]} there the designs that can be loaded @returns {Promise<string>} */
  const question = (there) =>
    new Promise((resolve) => {
      const o = ctx.ui.overlay({
        kind: "wide",
        className: "ig-designs",
        title: L("Welches Menü möchtest du?", "Which menu would you like?"),
        dismiss: true, // back is an answer: the standard
        onClose: (/** @type {any} */ v) => resolve(v || "standard"),
        render: (/** @type {any} */ body) =>
          body.append(
            h(
              "div",
              { class: "dq-two" },
              CHOICES.filter((x) => there.includes(x.id)).map((x, i) =>
                h("button", { class: ["dq-one", !i && "on"], "data-focus-key": "design/" + x.id, "data-focus-default": i ? null : "1", onclick: () => o.close(x.id) }, h("img", { src: ctx.asset(`img/design-${x.id}.webp`), alt: "", draggable: "false" }), h("b", null, t(x.title)), h("small", null, t(x.line)))
              )
            ),
            h("p", { class: "dq-note" }, t(L("Du kannst es jederzeit ändern: Einstellungen → Rocket League → Menü-Design.", "You can change this at any time: Settings → Rocket League → Menu design.")))
          ),
      });
      // (a click that misses both is no answer)
      o.el.addEventListener("mousedown", (/** @type {MouseEvent} */ e) => e.target === o.el && e.stopImmediatePropagation(), true);
    });
  /** the title and the setup wait for it (start.js, p-setup.js) */
  ig.asking = true;
  async function askOnce() {
    try {
      const pause = () => new Promise((r) => setTimeout(r, 700));
      for (;;) {
        const s = await ctx.invoke("design.ask");
        if (!s || !s.ask) return;
        const there = await RLC.invoke("core", "designs", { id: ctx.id });
        if (!Array.isArray(there) || there.length < 2) return; // nothing to choose
        // never over a match or another window that is up: after it
        const o = RLC.shell.overlays;
        const c = ig.career();
        if (!s.busy && !(c && c.pendingMatch != null) && !(o && o.open) && !(ctx.focus.modals || []).some((/** @type {any} */ x) => x.isConnected) && !ig.state.window) {
          ig.asking = true;
          return void (await ctx.invoke("design.answer", { design: await question(there) }));
        }
        ig.asking = false;
        await pause();
      }
    } catch (e) {
      ctx.log.warn("the question about the design:", e);
    } finally {
      ig.asking = false;
      ig.sync();
    }
  }
  askOnce();

  // ------------------------------------------------------------------ where the menu stands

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
      // (the title, a question of ours or the setup stand in front: nothing else may ask now)
      wait: !!(ig.asking || !front || front === "title" || ig.over),
      busy: !!((shell.overlays && shell.overlays.open) || shell.pickerOpen || ig.state.window || /^(win|match)\//.test(front) || ig.grab),
    };
  }
  RLC.ingame = Object.assign(RLC.ingame || {}, { where });
};
