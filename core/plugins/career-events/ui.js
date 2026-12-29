"use strict";

/**
 * Career events (window): what happened, the choices, what lasts and what was before. One page for the menu (both designs) and
 * one for the classic menu; RLC.careerEvents.blockReason() tells the ranked pages why there is no ranked now.
 */
module.exports = function activate(ctx) {
  const PAGE = "career-events.main";
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const snap = () => ctx.snapshot() || null;
  const money = (n) => ctx.ui.money(n, { full: true });
  const day = (iso) => {
    const f = ctx.game.get("fmtDateShort");
    try {
      return (typeof f === "function" && f(iso)) || iso || "";
    } catch (e) {
      return iso || "";
    }
  };
  const WHY = { gone: L("Das ist schon entschieden", "That is decided already"), money: L("Dafür reicht dein Geld nicht", "You do not have enough money") };
  const QUIET = L("Gerade ist nichts los. Wenn etwas passiert, bekommst du eine Nachricht.", "Nothing is going on. When something happens you get a message.");

  ctx.ui.addTab({
    id: PAGE,
    section: "career",
    title: L("Ereignisse", "Events"),
    order: 62,
    visible: () => !!snap(),
    badge: () => (snap() && snap().now ? 1 : 0),
    ingame: { group: "career", sub: L("Was passiert ist und was du daraus machst", "What happened and what you make of it"), icon: "alert" },
    render: classic,
  });

  /** @returns {Promise<any>} */
  async function choose(e, c) {
    const r = await ctx.invoke("choose", { id: e.id, choice: c.id });
    if (!r || r.ok === false) throw new Error(t(WHY[(r && r.error) || "gone"] || WHY.gone));
    await ctx.game.refresh();
    if (r.text) ctx.ui.toast(r.text, r.tone === "bad" ? "error" : r.tone === "good" ? "success" : "info");
    return r;
  }
  const until = (e) => t(L("Entscheide dich bis {date}. Sonst passiert: {idle}", "Decide by {date}. Otherwise: {idle}"), { date: day(e.until), idle: e.idle });
  const cls = (tone) => (tone === "bad" ? "g-down" : tone === "good" ? "g-up" : "");

  // ------------------------------------------------------------------ the menu

  ctx.ingame.page(PAGE, (ui) => ({
    title: L("Ereignisse", "Events"),
    load: () => ctx.invoke("view"),
    view: (v, _part, page) => {
      if (!v) return { left: { nodes: [ui.empty("alert", QUIET, "")] } };
      const e = v.now;
      const past = v.list.map((x) => ui.panel(`${day(x.date)} · ${x.title}`, x.chosen ? ui.line(t(x.idle ? L("Keine Antwort: {c}", "No answer: {c}") : L("Du: {c}", "You: {c}"), { c: x.chosen }), "dim") : null, ui.line(x.text, cls(x.tone))));
      return {
        left: {
          title: e ? L("Deine Entscheidung", "Your decision") : L("Gerade", "Right now"),
          nodes: [
            e ? ui.panel(e.title, h("p", { class: "ce-text" }, e.text), ui.line(until(e), "dim")) : v.waiting ? ui.panel(null, ui.line(v.waiting)) : ui.empty("alert", QUIET, v.on ? "" : L("Ereignisse sind in den Einstellungen ausgeschaltet.", "Events are switched off in the settings.")),
            e ? h("div", { class: "g-cards g-rows" }, e.choices.map((c, i) => ui.row({ key: `career-events/${c.id}`, i, first: i === 0, title: c.label, sub: c.sub, side: c.cost ? money(c.cost) : "", run: () => page.do(() => choose(e, c)) }))) : null,
          ].filter(Boolean),
        },
        right: {
          title: v.lasting.length ? L("Das wirkt gerade", "In effect now") : L("Was war", "What happened"),
          nodes: [
            v.lasting.length ? ui.panel(null, ...v.lasting.map((x) => ui.line(x.text, cls(x.tone)))) : null,
            past.length ? ui.scroll("career-events/past", ...past) : v.lasting.length ? null : ui.panel(null, ui.line(L("Noch nichts passiert.", "Nothing has happened yet."), "dim")),
          ].filter(Boolean),
        },
      };
    },
  }));
  ctx.ingame.addStyle(`
    .ce-text { font-size: 21px; line-height: 1.5; margin: 0; white-space: pre-line; }
[data-focus-key^="career-events/"] :is(b, small) { white-space: normal !important; } [data-focus-key^="career-events/"] small { line-height: 1.35; }
  `);

  // ------------------------------------------------------------------ the classic menu

  function classic(el) {
    const kit = ctx.ui.kit;
    const root = h("div", { class: "ce-old" });
    el.append(h("style", null, `.ce-old { display: grid; gap: 16px; } .ce-old p { margin: 0 0 12px; line-height: 1.5; } .ce-old .bad { color: #ff9a94; } .ce-old .good { color: #7fdca4; } .ce-old .dim { opacity: .7; }
.ce-past { padding: 12px 0; border-top: 1px solid rgba(146, 178, 208, .14); } .ce-past:first-child { border-top: 0; } .ce-past b, .ce-past small { display: block; } .ce-past small { opacity: .7; margin: 2px 0 4px; }`), root);
    let busy = false;
    async function load() {
      const v = await ctx.invoke("view").catch((e) => (ctx.log.warn("events:", e), null));
      if (!v) return;
      const e = v.now;
      const nodes = [
        kit.card({
          title: e ? e.title : L("Gerade", "Right now"),
          body: e
            ? [
                h("p", null, e.text),
                ...e.choices.map((c) =>
                  kit.row({
                    title: c.label, text: c.sub, right: c.cost ? money(c.cost) : null, key: `career-events/old/${c.id}`,
                    onClick: async () => {
                      if (busy) return;
                      busy = true;
                      await choose(e, c).catch((x) => ctx.ui.toast(x.message, "error"));
                      busy = false;
                      load();
                    },
                  })
                ),
                h("p", { class: "dim", style: "margin: 12px 0 0" }, until(e)),
              ]
            : [h("p", { class: "dim" }, v.waiting || t(v.on ? QUIET : L("Ereignisse sind in den Einstellungen ausgeschaltet.", "Events are switched off in the settings.")))],
        }),
        v.lasting.length ? kit.card({ title: L("Das wirkt gerade", "In effect now"), body: v.lasting.map((x) => h("p", { class: x.tone }, x.text)) }) : null,
        v.list.length ? kit.card({ title: L("Was war", "What happened"), body: v.list.map((x) => h("div", { class: "ce-past" }, h("b", null, x.title), h("small", null, [day(x.date), x.chosen].filter(Boolean).join(" · ")), h("span", { class: x.tone || "" }, x.text))) }) : null,
      ].filter(Boolean);
      const put = () => root.replaceChildren(...nodes);
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
    }
    load();
  }

  const RL = /** @type {any} */ (RLC);
  RL.careerEvents = { blockReason: () => (snap() && snap().block) || "" };
};
