// @ts-check
"use strict";

/**
 * Playstyles (window): a button in the profile of a player of the own club, and its window: what he knows and shall play,
 * what he could learn. The words are here once (rows, tell): the menu inside Rocket League has a page of its own with
 * them (ingame/ui/p-team.js, stylePage).
 */
/** @param {any} ctx */
module.exports = function activate(ctx) {
  const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const esc = (/** @type {any} */ v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => (/** @type {any} */ ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }))[c]);

  const TITLE = L("Spielstil", "Playstyle");
  /** one plain line for each style */
  const LINE = /** @type {Record<string, any>} */ ({
    bruiser: L("Geht auf Demos", "Goes for demos"),
    relentless: L("Greift immer an", "Always attacks"),
    tiki_taka: L("Passt viel", "Passes a lot"),
    anticipate: L("Bleibt hinten", "Stays back"),
    technical: L("Ruhig und genau", "Calm and precise"),
    trickster: L("Spielt in der Luft und allein", "Plays in the air and alone"),
  });
  const WHY = /** @type {Record<string, any>} */ ({
    v1: L("Mit dem Bot-System V1 gibt es im Match keine Spielstile.", "With bot system V1 there are no playstyles in a match."),
    original: L("Die Bots spielen wie im Original, darum wirkt hier keine Wahl (Einstellungen: Bots).", "The bots play as in the original, so a choice has no effect here (settings: Bots)."),
    preset: L("Ein Bot-Preset bestimmt den Bot deiner Mitspieler, darum wirkt hier keine Wahl.", "A bot preset names your side's bot, so a choice has no effect here."),
    off: L("Ohne das Plugin «Bots» wirkt hier keine Wahl.", "Without the \"Bots\" plugin a choice has no effect here."),
  });
  const weeks = (/** @type {number} */ n) => t(n === 1 ? L("1 Woche", "1 week") : L("{n} Wochen", "{n} weeks"), { n });

  /**
   * The rows of the page. do: "play" (style, null: automatic), "learn" (style), "stop"; nothing: only to read.
   * @param {any} v the view @returns {{ id: string, head?: any, title?: string, sub?: string, on?: boolean, off?: boolean, do?: string, style?: string | null }[]}
   */
  function rows(v) {
    const can = v.styles.filter((/** @type {any} */ s) => s.knows);
    const rest = v.styles.filter((/** @type {any} */ s) => !s.knows);
    const line = (/** @type {any} */ s) => String(t(LINE[s.key]));
    const out = /** @type {any[]} */ ([{ id: "h1", head: v.why ? L("Das kann er", "What he knows") : L("So soll er spielen", "How he shall play") }]);
    if (!v.why) out.push({ id: "auto", title: t(L("Automatisch", "Automatic")), sub: t(L("Wie bisher, der Bot richtet sich nach der Stärke", "As before, the bot goes by his strength")), on: !v.play, do: "play", style: null });
    for (const s of can) out.push({ id: s.key, title: s.name, sub: line(s), on: !v.why && v.play === s.key, do: v.why ? undefined : "play", style: s.key });
    if (v.why) return out;
    out.push({ id: "h2", head: L("Das kann er lernen", "What he can learn") });
    const busy = v.lesson && v.lesson.id !== v.id;
    for (const s of rest) {
      const now = v.learning === s.key;
      out.push({
        id: s.key, title: s.name, style: s.key, on: now, do: now ? "stop" : "learn", off: !now && (v.full || !v.tier || busy),
        sub: now && v.lesson ? `${line(s)} · ${v.lesson.paused ? t(L("Pause, kein Coach", "Paused, no coach")) : t(L("Noch {w}", "{w} to go"), { w: weeks(v.lesson.left) })}` : `${line(s)} · ${weeks(s.weeks)}`,
      });
    }
    return out;
  }
  /** what the selected row means, in a few sentences @param {any} v @param {any} row @returns {string[]} */
  function tell(v, row) {
    if (v.why) return [t(WHY[v.why] || WHY.off)];
    const s = v.styles.find((/** @type {any} */ x) => x.key === row.style);
    if (row.do === "play") {
      if (!s) return [t(L("Wer ihn im Match spielt, richtet sich nur nach seiner Stärke, nicht nach seinem Spielstil.", "Who plays him in a match goes by his strength alone, not by his playstyle."))];
      return [
        v.brain ? t(L("Im Match spielt BoostHub Brain ihn so.", "In a match BoostHub Brain plays him that way.")) : s.bot ? t(L("Im Match spielt ihn {bot}, genauso stark wie bisher.", "In a match {bot} plays him, just as strong as before."), { bot: s.bot }) : t(L("Kein installierter Bot mit diesem Spielstil kann ihn so stark spielen. Es ändern sich nur seine Attribute.", "No installed bot with this playstyle can play him that strong. Only his attributes change.")),
        v.byHand ? t(L("Seine Attribute hast du von Hand gesetzt, sie bleiben.", "You set his attributes by hand, they stay.")) : t(L("Seine Attribute folgen dem Spielstil, das Overall bleibt.", "His attributes follow the playstyle, the overall stays.")),
        t(L("Gilt ab dem nächsten Match.", "Counts from the next match.")),
      ];
    }
    if (v.learning === row.style) return [t(L("Er lernt das gerade. Drücke, um es abzubrechen.", "He is learning this. Press to stop it."))];
    if (v.full) return [t(L("Er kann schon drei Spielstile, mehr geht nicht.", "He knows three playstyles already, that is the most."))];
    if (!v.tier) return [t(L("Dafür braucht es einen Spielstil-Coach.", "This needs a playstyle coach."))];
    if (v.lesson && v.lesson.id !== v.id) return [t(L("Der Coach arbeitet gerade mit {name}, danach ist er wieder frei.", "The coach is working with {name} right now, he is free again afterwards."), { name: v.lesson.player })];
    return [
      t(L("Der Spielstil-Coach bringt es ihm in etwa {w} bei. Er unterrichtet immer nur einen Spieler.", "The playstyle coach teaches him this in about {w}. He teaches one player at a time."), { w: weeks(row.style ? s.weeks : 0) }),
      v.learning ? t(L("Was er jetzt lernt, bricht er dafür ab.", "He gives up what he is learning now.")) : "",
    ].filter(Boolean);
  }
  /** one row pressed: the new view, or null after a message why not @param {any} v @param {any} row */
  async function press(v, row) {
    if (!row.do) return null;
    const r = await ctx.invoke(row.do === "play" ? "play" : "learn", { id: v.id, style: row.do === "stop" ? null : row.style }).catch(() => null);
    if (r && r.ok) {
      ctx.game.refresh().catch(() => ctx.game.render());
      return r;
    }
    ctx.ui.toast((r && r.message) || t(L("Das ging nicht.", "That did not work.")), "error");
    return null;
  }
  /** "Tiki Taka" or "Automatic": beside the button that opens the page */
  const short = (/** @type {any} */ v) => (v.play ? (v.styles.find((/** @type {any} */ s) => s.key === v.play) || {}).name : t(L("Automatisch", "Automatic")));

  /** the window of a player */
  async function open(/** @type {number} */ id) {
    const { h } = ctx.dom;
    const first = await ctx.invoke("view", { id }).catch(() => null);
    if (!first || !first.ok) return;
    ctx.ui.overlay({
      title: first.name,
      text: t(TITLE),
      render: (/** @type {HTMLElement} */ el) => {
        const draw = (/** @type {any} */ v) =>
          ctx.dom.keepFocus(el, () => {
            el.replaceChildren(
              ...(v.why ? [h("p", { class: "ps-why" }, tell(v, {})[0])] : []),
              ...rows(v).map((row) =>
                row.head
                  ? h("div", { class: "ps-head" }, t(row.head))
                  : h(
                      "button",
                      { class: ["ps-row", row.on && "on", row.off && "off"], type: "button", "data-focus-key": "ps/" + row.id, onclick: async () => { if (row.off) return ctx.ui.toast(tell(v, row)[0]); const next = await press(v, row); if (next) draw(next); } },
                      h("b", null, row.title),
                      h("span", null, row.sub),
                      row.do && !v.why ? h("small", null, tell(v, row).join(" ")) : null
                    )
              )
            );
          });
        draw(first);
      },
      buttons: [{ label: L("Fertig", "Done"), kind: "primary" }],
    });
  }
  ctx.ui.addStyle(`
    .ps-head { margin: 14px 0 8px; font-weight: 700; } .ps-head:first-child { margin-top: 0; } .ps-why { margin: 0 0 14px; color: var(--rlc-text-dim); }
    .ps-row { display: grid; grid-template-columns: 1fr auto; gap: 3px 14px; width: 100%; margin-bottom: 8px; padding: 12px 16px; text-align: left; border-radius: 12px; border: 1px solid var(--rlc-line-2); background: rgba(255,255,255,.035); color: var(--rlc-text); font: inherit; }
    .ps-row span { color: var(--rlc-text-dim); font-size: 13.5px; } .ps-row small { grid-column: 1 / -1; color: var(--rlc-text-dim); font-size: 12.5px; line-height: 1.4; }
    .ps-row:hover, .ps-row.gp-focus { border-color: var(--rlc-gold); } .ps-row.on { border-color: var(--rlc-gold); background: var(--rlc-gold-soft); } .ps-row.off b { opacity: .55; }
  `);

  // ------------------------------------------------------------------ the button in the hub's own profile window

  const onOpen = (/** @type {any} */ e) => {
    const b = e.target && e.target.closest ? e.target.closest("[data-ps-open]") : null;
    if (b) open(Number(b.getAttribute("data-ps-open")));
  };
  let listening = false;
  try {
    ctx.hooks.after("hub:playerModalHtml", (/** @type {any} */ html, /** @type {any[]} */ [p]) => {
      const c = (ctx.game.snapshot() || {}).career;
      if (typeof html !== "string" || !c || !p || p.isUser || p.teamId !== c.userTeamId || c.mode === "player") return html;
      const at = html.lastIndexOf('<div class="btnrow"');
      const end = at < 0 ? -1 : html.indexOf(">", at) + 1;
      return end > 0 ? html.slice(0, end) + `<button type="button" class="btn ghost" data-ps-open="${esc(p.id)}">${esc(t(TITLE))}</button>` + html.slice(end) : html;
    });
    document.addEventListener("click", onOpen);
    listening = true;
  } catch (e) {
    ctx.log.warn("the hub's profile window has changed: no playstyle button there", e);
  }

  if (typeof RLC !== "undefined") /** @type {any} */ (RLC).playstyles = { TITLE, LINE, view: (/** @type {number} */ id) => ctx.invoke("view", { id }), rows, tell, press, short, open };
  return {
    deactivate() {
      if (listening) document.removeEventListener("click", onOpen);
      if (typeof RLC !== "undefined") delete (/** @type {any} */ (RLC).playstyles);
    },
  };
};
