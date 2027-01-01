"use strict";

/**
 * The World editor (window): "Duplicate" in the list of worlds, beside the game's Export and Delete, and "Reset" on top of
 * an open world. The menu inside Rocket League has both on its own page (ingame/ui/p-worlds.js) and takes them from
 * here (RLC.worldFiles).
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const TEXT = {
    copy: L("Duplizieren", "Duplicate"),
    reset: L("Zurücksetzen", "Reset"),
    ask: L("{name} zurücksetzen?", "Reset {name}?"),
    why: L("Alle Clubs und Spieler sind dann wieder, wie sie wirklich waren.", "All clubs and players are then the way they really were again."),
  };
  /** does a world of the list differ from how it began @param {any} w */
  const changed = (w) => !!w && !!(w.clubs || w.players || w.squads || w.attributes || w.overall);
  async function run(action, id, draw = true) {
    const r = await ctx.invoke(action, { id }).catch((e) => ({ ok: false, message: L(e.message, e.message) }));
    if (!r || !r.ok) return void ctx.ui.toast(r && r.message ? t(r.message) : t(L("Das ging nicht.", "That did not work.")), "error");
    ctx.game.set("worldsList", r.worlds);
    // (the new one is the one that is picked)
    if (action === "world.copy" && ctx.game.has("wListPick")) ctx.game.set("wListPick", r.id);
    if (draw) ctx.game.render();
    return r;
  }
  const api = {
    TEXT,
    changed,
    copy: (/** @type {any} */ w) => run("world.copy", w.id),
    async reset(/** @type {any} */ w, draw = true) {
      const yes = await ctx.ui.choice({ title: t(TEXT.ask, { name: w.name }), text: t(TEXT.why), options: [{ label: L("Abbrechen", "Cancel"), value: 0 }, { label: TEXT.reset, value: 1, kind: "danger" }] });
      return yes ? run("world.reset", w.id, draw) : null;
    },
  };
  if (typeof RLC !== "undefined") RLC.worldFiles = api;
  const of = (/** @type {string} */ id) => (ctx.game.get("worldsList") || []).find((/** @type {any} */ w) => w.id === id);
  try {
    ctx.hooks.after("hub:worldsHtml", (html) =>
      String(html).replace(/<button class="pl-act" data-action="w-export" data-id="([^"]*)"/g, (m, id) => {
        return `<button class="pl-act" data-rlc-world="copy" data-id="${id}">${esc(t(TEXT.copy))}</button>` + m;
      })
    );
    ctx.hooks.after("hub:worldEdHtml", (html) => String(html).replace('<div id="w-status"', `<button class="btn ghost sm" data-rlc-world="open-reset" style="margin-left:auto">${esc(t(TEXT.reset))}</button><div id="w-status" style="margin-left:0"`));
    /** the world that is open: saved first, then put back and opened again */
    api["open-reset"] = async () => {
      const w = ctx.game.get("wEd");
      if (!w) return;
      await ctx.game.get("wSaveNow")();
      if (await api.reset({ id: w.id, name: w.world.name }, false)) await ctx.game.get("openWorld")(w.id);
    };
    document.addEventListener(
      "click",
      (e) => {
        const b = e.target && /** @type {any} */ (e.target).closest ? /** @type {any} */ (e.target).closest("[data-rlc-world]") : null;
        if (!b) return;
        const w = of(b.getAttribute("data-id"));
        e.preventDefault();
        e.stopImmediatePropagation();
        api[b.getAttribute("data-rlc-world")](w);
      },
      true
    );
  } catch (e) {
    ctx.log.warn("the World editor has changed: no Duplicate and Reset in its list", e);
  }
};
