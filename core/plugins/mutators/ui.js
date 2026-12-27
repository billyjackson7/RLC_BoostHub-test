"use strict";

/**
 * Mutators (game window): the row on Kick Off's settings screen, and the lines the other pages show before a fun match
 * starts (RLC.mutators). What is chosen comes from the main part; the choosing is done on the settings page.
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  /** kind -> the names of what is on, as the main part has them */
  let chosen = { kickoff: [], show: [], cup: [] };

  async function load() {
    try {
      chosen = (await ctx.invoke("chosen")) || chosen;
    } catch (e) {
      ctx.log.warn("the mutators could not be read:", e);
    }
  }
  const list = (names) => names.map((n) => t(n)).join(", ");
  const sentence = (names) => (names.length ? t(L("Mutators: {list}. Das zählt nicht für MMR, Rekorde, Statistik oder Titel.", "Mutators: {list}. It does not count for MMR, records, stats or titles."), { list: list(names) }) : "");

  const api = {
    /** the sentence for a match of this kind that is about to be made ("kickoff", "show", "cup"), "" for a normal one */
    line: (kind, before) => {
      const s = sentence(chosen[kind] || []);
      return s ? (before || "") + s : "";
    },
    /** the sentence for a set that is fixed already (a tournament's) */
    text: (set) => sentence(ctx.mutatorRules.namesOf(set)),
  };
  if (window.RLC) window.RLC.mutators = api;

  // ---- Kick Off: one row more on the game's own settings screen; it switches them on and off
  const row = () => {
    const on = ctx.settings.get("on") === true && ctx.settings.get("inKickoff") !== false;
    const what = api.line("kickoff");
    return {
      key: "rlcMutators",
      label: t(L("Mutators", "Mutators")),
      value: t(on ? L("An", "On") : L("Aus", "Off")),
      next: () => {
        flip(!on);
        return !on;
      },
      note: on
        ? what || t(L("Noch nichts gewählt: Einstellungen → Mutators.", "Nothing chosen yet: Settings → Mutators."))
        : t(L("Andere Regeln, nur zum Spass. Welche, wählst du unter Einstellungen → Mutators.", "Other rules, just for fun. Choose them under Settings → Mutators.")),
    };
  };
  async function flip(on) {
    try {
      if (on) await ctx.settings.set("inKickoff", true);
      // (off here: the other kinds of match keep theirs)
      await ctx.settings.set(on ? "on" : "inKickoff", on);
    } catch (e) {
      ctx.ui.toast(e && e.message ? e.message : String(e), "error");
    }
    await load();
    ctx.game.render();
  }
  if (ctx.game.has("koSettingRows")) {
    ctx.hooks.after("hub:koSettingRows", (rows) => {
      if (!Array.isArray(rows)) return rows;
      const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
      const r = row();
      return [...rows, { ...r, label: esc(r.label), value: esc(r.value), note: esc(r.note) }];
    });
  } else ctx.log.warn("Kick Off's settings screen was not found: no row for the mutators in it");

  ctx.events.on("settings:changed", (e) => (!e || !e.owner || e.owner === ctx.id ? load() : null));
  load();
};
