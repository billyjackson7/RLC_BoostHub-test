"use strict";

/**
 * The setup, inside Rocket League: one page instead of the window's guide. Whoever reads it has the game, BakkesMod and
 * our plugin running already, so on the first start it only shows when something really needs a hand. The checks and
 * their fixes are the setup plugin's (RLC.setup).
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t } = ig;
  const S = () => RLC.setup;

  const STATE = {
    ok: [L("In Ordnung", "All good"), "check"],
    fix: [L("Lässt sich beheben", "Can be fixed"), "refresh"],
    you: [L("Braucht dich", "Needs you"), "info"],
    info: [L("Zur Info", "For your information"), "info"],
    off: [L("Noch nicht möglich", "Not possible yet"), "info"],
    ask: [L("Deine Wahl", "Your choice"), "info"],
    work: [L("Läuft", "Working"), "refresh"],
  };
  const MARK = { ok: L("OK", "OK"), warn: L("Prüfen", "Check"), bad: L("Fehlt", "Missing"), info: "" };
  const text = (x) => (x == null ? "" : typeof x === "string" ? x : t(x));

  let busy = "";
  /** what a fix said, by step */
  const said = new Map();
  let at = "";
  /** the list as it stood, so an answered question does not jump away under the player */
  let goTo = "";
  /** look anew at the next load, not at what the last one said */
  let asked = false;

  /** an answer on a new install (setup/ui.js choose); then on to the next open question */
  async function pick(step, value, page) {
    if (busy) return;
    busy = step.id;
    page.draw();
    let r = null;
    try {
      r = await S().choose(step, value);
    } catch (e) {
      r = { ok: false, why: String((e && e.message) || e).replace(/^locked:\s*/, "") };
    }
    busy = "";
    if (r && !r.ok) said.set(step.id, r);
    else {
      said.delete(step.id);
      // "choose myself" shows its switches first
      if (!(step.choice.key === "plugins" && value === "no")) goTo = "next:" + step.id;
    }
    asked = true;
    page.load();
  }

  async function run(step, page) {
    if (busy) return;
    busy = step.id;
    page.draw();
    let r = null;
    try {
      r = await S().fix(step);
    } catch (e) {
      r = { ok: false, why: String((e && e.message) || e).replace(/^locked:\s*/, "") };
    }
    busy = "";
    asked = true;
    if (r) said.set(step.id, r);
    if (r && r.ok) ctx.ui.toast(r.text ? t(r.text) : t(L("Erledigt", "Done")), "ok");
    page.load();
  }

  /** everything one decided, in one place (the last line of the list on a new install) */
  const sum = (v) => ({ id: "sum", title: L("Übersicht", "Overview"), state: asks(v).length ? "info" : "ok", chose: v.summary.chose, works: v.summary.works });
  const overview = (s) =>
    h(
      "div",
      { class: "g-panel g-glass su-d su-new" },
      h("div", { class: ["su-h", s.state] }, h("i", null, ctx.icon("check", 26)), h("div", null, h("b", null, t(L("Das hast du entschieden", "What you decided"))), h("span", null, t(L("Du kannst jeden Punkt links wieder ändern", "You can change every point on the left"))))),
      h("div", { class: "g-kv su-c su-all" }, s.chose.map((c) => h("div", null, h("span", null, text(c.title)), h("b", { class: c.state }, text(c.text)))))
    );
  function detail(s, page) {
    if (s.id === "sum") return [overview(s)];
    const r = said.get(s.id);
    const note = (kind, x) => h("p", { class: ["su-n", kind] }, text(x));
    return [
      h(
        "div",
        { class: ["g-panel g-glass su-d", last && last.first && "su-new"] },
        h("div", { class: ["su-h", s.state] }, h("i", null, ctx.icon((STATE[s.state] || STATE.info)[1], 26)), h("div", null, h("b", null, text(s.title)), h("span", null, text(s.headline || (STATE[s.state] || STATE.info)[0])))),
        h("p", { class: "su-w" }, text(s.what)),
        s.items.length ? h("div", { class: "g-kv su-i" }, s.items.map((it) => h("div", { class: it.state === "ok" ? "good" : it.state === "bad" ? "bad" : "" }, h("span", null, text(it.label)), h("b", null, t(MARK[it.state] || "") || text(it.text).slice(0, 40))))) : null,
        s.part != null && s.state === "work" ? ig.meter("", s.part, Math.round(s.part * 100) + " %") : null,
        s.choice && s.choice.rows.length ? h("div", { class: "g-kv su-c" }, s.choice.rows.map((x) => h("div", null, h("span", null, text(x.label)), h("b", null, text(x.value))))) : null,
        s.notes.map((n) => note(n.kind, n.text)),
        r && !r.ok ? note("bad", r.why || (r.errors || []).join("\n") || L("Das hat nicht geklappt.", "That did not work.")) : null
      ),
      s.choice
        ? h("div", { class: "su-pick" }, s.choice.options.map((o) => h("button", { type: "button", class: ["g-btn su-opt", s.choice.value === o.id && "on"], "aria-pressed": String(s.choice.value === o.id), "data-focus-key": `su/p/${s.id}/${o.id}`, onclick: () => pick(s, o.id, page) }, h("i", null, s.choice.value === o.id ? ctx.icon("check", 18) : null), h("span", null, text(o.label)))))
        : null,
      (s.toggles || []).map((tg) => ig.row({ key: "su/t/" + tg.key, title: text(tg.label), sub: text(tg.text), side: h("span", { class: ["su-sw", tg.value && "on"] }, h("i")), run: async () => (await S().set(tg.key, !tg.value), (asked = true), page.load()) })),
      s.fix && s.fix.blocked ? note("", s.fix.blocked) : null,
      // "check again" is in the bar already
      s.actions.some((a) => a.id !== "recheck") ? h("div", { class: "g-btns" }, s.actions.filter((a) => a.id !== "recheck").map((a) => ig.btn2(`su/a/${s.id}/${a.id}`, "globe", a.label, () => S().action(a)))) : null,
    ];
  }
  const again = (page) => {
    refresh = true;
    page.load();
  };

  let refresh = false;
  /** @type {any} */ let last = null;
  let lookedAt = 0;
  const page = ig.own("over.setup", {
    over: true,
    place: "menu",
    title: L("Einrichtung", "Setup"),
    sub: (v) => (v && asks(v).length ? t(asks(v).length === 1 ? L("Noch 1 Frage. Vorher wird nichts installiert.", "1 question left. Nothing is installed before that.") : L("Noch {n} Fragen. Vorher wird nichts installiert.", "{n} questions left. Nothing is installed before that."), { n: asks(v).length }) : v && v.steps ? (needs(v).length ? t(needs(v).length === 1 ? L("1 Punkt braucht dich", "1 thing needs you") : L("{n} Punkte brauchen dich", "{n} things need you"), { n: needs(v).length }) : L("Alles bereit", "Everything is ready")) : ""),
    load: async () => {
      const r = refresh;
      refresh = false;
      // again and again only while something is on its way; else once a minute
      if (last && !r && !goTo && !busy && !asked && Date.now() - lookedAt < 60000 && !last.steps.some((s) => s.state === "work")) return last;
      asked = false;
      lookedAt = Date.now();
      return (last = await S().look(r));
    },
    every: 3000,
    sig: (v) => JSON.stringify([v, busy, [...said]]),
    view: (v, _part, pg) => {
      // what needs a hand first
      const rank = { you: 0, fix: 1 };
      // a new install goes from top to bottom; else what needs a hand comes first
      const steps = v.first ? [...v.steps, sum(v)] : (v.steps || []).slice().sort((x, y) => (rank[x.state] ?? 2) - (rank[y.state] ?? 2));
      if (v.first && (goTo || !at)) {
        const from = goTo ? steps.findIndex((s) => "next:" + s.id === goTo) : -1;
        const next = steps.slice(from + 1).find((s) => s.state === "ask") || steps.find((s) => s.state === "ask") || steps[steps.length - 1];
        ig.pick("su", (at = next.id));
        goTo = "";
      }
      const ld = ig.listDetail({
        id: "su",
        items: steps,
        key: (s) => s.id,
        onPick: (s) => (at = s.id),
        run: (s) => s.fix && !s.fix.blocked && run(s, pg),
        row: (s) => ({ art: h("span", { class: ["su-dot", s.state] }, ctx.icon((STATE[s.state] || STATE.info)[1], 24)), title: s.title, sub: (STATE[s.state] || STATE.info)[0] }),
        detail: (s) => detail(s, pg),
      });
      const open = needs(v);
      const s = steps.find((x) => x.id === at) || open[0];
      const f = open.find((x) => x.fix && !x.fix.blocked) || null;
      return {
        left: { nodes: ig.scroll("su/list", ld.list) },
        right: { nodes: ig.scroll("su/detail", ld.detail) },
        bar: {
          say: [asks(v).length ? "" : open.length ? t(L("Los geht es auch so", "You can start anyway")) : t(L("Dein PC hat alles, was es braucht", "Your PC has everything it needs"))],
          cta: asks(v).length
            ? { key: "su/later", icon: "check", title: L("Rest später entscheiden", "Decide the rest later"), run: () => (S().skipRest().catch(() => {}), leave(), S().restartNeeded() ? S().done().then(() => RLC.invoke("core", "app.restart")).catch(() => {}) : (S().done().catch(() => {}), ig.leaveOver())) }
            : S().restartNeeded()
            ? { key: "su/restart", icon: "refresh", title: L("Neu starten", "Restart"), first: true, run: () => S().done().then(() => RLC.invoke("core", "app.restart")).catch(() => {}) }
            : f
            ? { key: "su/fix", icon: "refresh", title: busy ? L("Arbeite …", "Working …") : f.fix.label, sub: f !== s ? text(f.title) : null, first: true, busy: !!busy, run: () => run(f, pg) }
            : { key: "su/ok", icon: "check", title: L("Fertig", "Done"), first: true, run: () => (leave(), S().done().catch(() => {}), ig.leaveOver()) },
          more: [ig.btn2("su/again", "refresh", L("Nochmal prüfen", "Check again"), () => again(pg))],
        },
      };
    },
    back: () => (last && last.first && S().skipRest().catch(() => {}), leave(), S().done().catch(() => {}), false),
  });
  /** the questions of a new install that are still open */
  const asks = (v) => (v && v.first ? v.steps.filter((s) => s.state === "ask") : []);
  const leave = () => S().hold && S().hold(false);
  const needs = (v) => ((v && v.steps) || []).filter((s) => s.state === "fix" || s.state === "you");

  RLC.ingame = RLC.ingame || {};
  /** @param {boolean} first nobody asked for it: only when something is missing */
  RLC.ingame.setup = async (first) => {
    asked = true;
    if (S().hold) S().hold(true); // no update while the player decides
    if (!first) return page.show();
    const v = await S().look(false).catch(() => null);
    if (v && !needs(v).length && !asks(v).length) return leave(), S().done().catch(() => {});
    if (!v) return leave();
    // behind the title nothing can stand over the page: once the player is in the menu
    const wait = setInterval(() => {
      if (ig.asking || !ig.state.front || ig.state.front === "title" || /^(match|win)\//.test(ig.state.front) || ig.over || ig.state.window) return;
      clearInterval(wait);
      page.show();
    }, 400);
  };
};
