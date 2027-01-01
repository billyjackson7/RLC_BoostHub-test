"use strict";

/**
 * "Simulate to a day" (window, days.js): takes over the game's button "Sim to ..." and the one of our own calendar, shows
 * how far it is, and what came of the matches. Where the fast way is not possible the game's own runs as before.
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const { h } = ctx.dom;
  const t = ctx.t;
  const g = (n) => (ctx.game.has(n) ? ctx.game.get(n) : null);
  const date = (iso) => {
    const f = g("fmtDateShort") || g("fmtDate");
    try {
      return typeof f === "function" ? String(f(iso)).replace(/&[a-z]+;/g, " ") : iso;
    } catch (e) {
      return iso;
    }
  };
  const gap = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
  const END = {
    arrived: L("Angekommen", "Arrived"),
    stopped: L("Angehalten", "Stopped"),
    "season-end": L("Die Saison ist vorbei", "The season is over"),
    scrim: L("Heute ist dein Scrim", "Your scrim is today"),
    sacked: L("Du wurdest entlassen", "You have been sacked"),
    error: L("Hier ging es nicht weiter", "It could not go on from here"),
  };

  let box = null; // the open window: { fill, close }
  let running = false;

  function rows(results) {
    const team = g("teamById");
    return results.slice(-6).reverse().map((r) => {
      const o = typeof team === "function" ? team(r.oppId) : null;
      return h("div", { class: "sd-row" + (r.won ? " won" : "") }, h("b", null, `${r.us}:${r.them}`), h("span", null, (o && o.name) || "?"), h("small", null, date(r.date)));
    });
  }
  function open() {
    const now = h("b", { class: "sd-now" }, "");
    const bar = h("i", null);
    const text = h("small", null, "");
    const list = h("div", { class: "sd-list" });
    const o = ctx.ui.overlay({
      title: L("Tage werden simuliert", "Simulating the days"),
      dismiss: false,
      render: (el) => el.append(h("style", null, CSS), h("div", { class: "sd" }, now, h("div", { class: "sd-bar" }, bar), text, list)),
      buttons: [{ label: L("Anhalten", "Stop"), kind: "primary", onClick: () => (ctx.invoke("daysStop").catch(() => null), running ? false : undefined) }],
    });
    return {
      close: () => o.close(),
      fill(x) {
        const all = Math.max(1, gap(x.from, x.to));
        const gone = Math.max(0, Math.min(all, gap(x.from, x.now)));
        now.textContent = date(x.now);
        bar.style.width = (gone / all) * 100 + "%";
        text.textContent = t(L("{a} von {n} Tagen", "{a} of {n} days"), { a: gone, n: all });
        list.replaceChildren(...rows(x.results || []));
      },
    };
  }
  ctx.on("days", (x) => box && box.fill(x));

  /** @param {string} iso */
  async function to(iso) {
    if (running) return;
    running = true;
    const career = (ctx.game.snapshot() || {}).career || {};
    box = open();
    box.fill({ from: career.currentDate || iso, to: iso, now: career.currentDate || iso, results: [] });
    let r = null;
    try {
      r = await ctx.invoke("days", { to: iso });
    } catch (e) {
      r = { ok: false, why: "error" };
      ctx.log.warn("simulating to a day:", e);
    }
    running = false;
    box.close();
    box = null;
    if (!r || !r.ok) return classic(iso);
    try {
      if (r.snapshot) ctx.game.set("S", r.snapshot);
      for (const k of ["calOffset"]) if (ctx.game.has(k)) ctx.game.set(k, 0);
    } catch (e) {
      /* the game refreshes itself as well */
    }
    ctx.game.render();
    const won = r.results.filter((x) => x.won).length;
    ctx.ui.overlay({
      title: END[r.end] || END.stopped,
      text: date(r.now) + (r.results.length ? " · " + t(L("{n} Matches, {w} gewonnen", "{n} matches, {w} won"), { n: r.results.length, w: won }) : ""),
      render: r.results.length ? (el) => el.append(h("style", null, CSS), h("div", { class: "sd" }, h("div", { class: "sd-list" }, rows(r.results)))) : undefined,
      buttons: [{ label: L("Fertig", "Done"), kind: "primary" }],
    });
  }

  let letThrough = false;
  /** the game's own way, day after day */
  function classic(iso) {
    const b = h("button", { "data-action": "sim-to", "data-day": iso, style: "display:none" });
    (document.querySelector("#app") || document.body).append(b);
    letThrough = true;
    b.click();
    letThrough = false;
    b.remove();
  }
  document.addEventListener(
    "click",
    (e) => {
      const el = e.target && e.target.closest ? e.target.closest('[data-action="sim-to"]') : null;
      if (!el || letThrough || ctx.settings.get("days") === false) return;
      const iso = el.dataset.day;
      if (!iso) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      to(iso);
    },
    true
  );

  // ---- the game's calendar: back to today
  const TODAY = L("Heute", "Today");
  const today = (html) => {
    const off = g("calOffset");
    if (typeof html !== "string" || typeof off !== "number" || !off || html.includes("data-rlc-today")) return html;
    return html.replace(/(<button[^>]*data-action="cal-next")/, `<button class="btn ghost sm" data-rlc-today data-focus-key="cal/today">${t(TODAY)}</button>$1`);
  };
  try {
    ctx.hooks.after("hub:calendarCardHtml", today);
  } catch (e) {
    ctx.log.warn("no way back to today in the calendar: calendarCardHtml not found");
  }
  document.addEventListener("click", (e) => {
    if (!(e.target && e.target.closest && e.target.closest("[data-rlc-today]"))) return;
    try {
      ctx.game.set("calOffset", 0);
      ctx.game.render();
    } catch (err) {
      ctx.log.warn("the calendar stays on its month:", err);
    }
  });
  if (typeof RLC !== "undefined") RLC.simDays = { to };
};

const CSS = ".sd{display:grid;gap:10px;min-width:380px}.sd-now{font-size:26px}.sd-bar{height:10px;border-radius:5px;background:rgba(130,160,200,.25);overflow:hidden}.sd-bar i{display:block;height:100%;width:0;border-radius:5px;background:var(--coral,var(--gold,#e5b453));transition:width .2s linear}.sd small{opacity:.75}.sd-list{display:grid;gap:5px;min-height:30px}.sd-row{display:grid;grid-template-columns:56px 1fr auto;gap:10px;align-items:baseline;font-size:17px}.sd-row b{color:#ff9c9c}.sd-row.won b{color:#7fdca4}";
