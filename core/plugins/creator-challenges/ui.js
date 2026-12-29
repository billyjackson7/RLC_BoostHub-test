"use strict";

/**
 * Creator challenges (window): the invitation with its tasks, how many to promise, playing or simulating the match, and the
 * videos so far. One page for the menu (both designs) and one for the classic menu.
 */
module.exports = function activate(ctx) {
  const PAGE = "creator-challenges.main";
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const snap = () => ctx.snapshot() || null;
  const money = (n) => ctx.ui.money(n, { full: true });
  const n0 = (n) => Math.round(Number(n) || 0).toLocaleString(t(L("de-DE", "en-US")));
  const day = (iso) => {
    const f = ctx.game.get("fmtDateShort");
    try {
      return (typeof f === "function" && f(iso)) || iso || "";
    } catch (e) {
      return iso || "";
    }
  };
  const WHY = {
    gone: L("Diese Einladung gibt es nicht mehr", "This invitation is gone"),
    promised: L("Du hast schon zugesagt", "You have said yes already"),
    match: L("Es läuft schon ein Match", "A match is running already"),
    rules: L("Diese Regeln gehen gerade nicht. Schau, ob das Add-on «Mutatoren» an ist, oder simuliere das Match.", "These rules do not work right now. See whether the add-on \"Mutators\" is on, or simulate the match."),
    rl: L("Rocket League liess sich nicht starten. Du kannst das Match simulieren.", "Rocket League could not be started. You can simulate the match."),
  };
  const NONE = L("Gerade lädt dich niemand ein. Je mehr Leute dir folgen und je besser deine Videos laufen, desto eher fragt der Nächste.", "Nobody is inviting you right now. The more people follow you and the better your videos go, the sooner the next one asks.");
  const COUNT = [null, L("Eine Aufgabe versprechen", "Promise one task"), L("Zwei Aufgaben versprechen", "Promise two tasks"), L("Drei Aufgaben versprechen", "Promise three tasks")];

  ctx.ui.addTab({
    id: PAGE,
    section: "career",
    title: L("Creator-Challenges", "Creator challenges"),
    order: 63,
    visible: () => !!snap(),
    badge: () => (snap() && snap().offer ? 1 : 0),
    ingame: { group: "career", sub: L("Videos mit Creatorn, mit eigenen Regeln und Aufgaben", "Videos with creators, with rules and tasks of their own"), icon: "play" },
    render: classic,
  });

  async function call(action, q) {
    const r = await ctx.invoke(action, q);
    if (!r || r.ok === false) throw new Error(t(WHY[(r && r.error) || "gone"] || WHY.gone));
    if (r.launched) ctx.ui.toast(L("Das Match startet in Rocket League", "The match starts in Rocket League"), "info");
    else if (r.result) ctx.ui.toast(summary(r.result), r.result.all || r.result.done ? "success" : "error");
    await ctx.game.refresh();
    return r;
  }
  const task = (x) => t(x.text, { n: x.n });
  const worth = (o) => [t(L("bis zu {n} neue Follower", "up to {n} new followers"), { n: n0(o.fans) }), o.fee ? t(L("bis zu {n} Gage", "a fee of up to {n}"), { n: money(o.fee) }) : null].filter(Boolean).join(" · ");
  const summary = (x) => (x.missed ? t(L("Zugesagt und nicht gekommen", "Agreed and did not come")) : [t(L("{a} von {b} Aufgaben", "{a} of {b} tasks"), { a: x.done, b: x.of }), t(L("+{n} Follower", "+{n} followers"), { n: n0(x.fans) }), x.fee ? "+" + money(x.fee) : null].filter(Boolean).join(" · "));
  const PCT = ["ground", "supersonic"];
  const got = (x) => (x.done == null ? t(L("nicht gemessen", "not measured")) : x.k === "win" ? t(x.done ? L("geschafft", "done") : L("verloren", "lost")) : `${n0(x.got)}${PCT.includes(x.k) ? " %" : ""}`);
  const rules = (o) => (o.format.rules.length ? o.format.rules.join(", ") : t(L("Rumble mit Power-ups", "Rumble with power-ups")));
  const who = (o) => (o.mates.length ? t(L("Mit {a} gegen {b}", "With {a} against {b}"), { a: o.mates.join(", "), b: o.opps.join(", ") }) : t(L("1v1 gegen {b}", "1v1 against {b}"), { b: o.opps.join(", ") }));
  const trust = (n) => t(n >= 30 ? L("Mag dich sehr", "Likes you a lot") : n >= 8 ? L("Mag dich", "Likes you") : n > -8 ? L("Kennt dich kaum", "Hardly knows you") : L("Enttäuscht von dir", "Disappointed in you"));
  const feeNote = (v) => (v.reach < v.paidFrom ? t(L("Eine Gage gibt es ab {n} Followern auf einem deiner Kanäle. Du hast {m}.", "There is a fee from {n} followers on one of your channels. You have {m}."), { n: n0(v.paidFrom), m: n0(v.reach) }) : "");
  const mustCome = (o) => t(L("Du hast zugesagt. Kommst du bis {date} nicht, ist {name} enttäuscht.", "You have said yes. If you do not come by {date}, {name} is disappointed."), { date: day(o.until), name: o.creator.name });

  // ------------------------------------------------------------------ the menu

  /** how many tasks are to be promised, until yes is said; for which invitation */
  let pick = { id: "", n: 0 };

  ctx.ingame.page(PAGE, (ui) => ({
    title: L("Creator-Challenges", "Creator challenges"),
    load: () => ctx.invoke("view"),
    parts: (v) => [{ id: "now", title: L("Einladung", "Invitation") }, { id: "past", title: v && v.list.length ? t(L("Deine Videos ({n})", "Your videos ({n})"), { n: v.list.length }) : L("Deine Videos", "Your videos") }],
    view: (v, part, page) => {
      const o = v && v.offer;
      if (part === "past") {
        const list = (v && v.list) || [];
        if (!list.length) return { left: { nodes: [ui.empty("play", L("Noch kein Video. Wer hält, was er verspricht, wird wieder gefragt.", "No video yet. Those who keep their promise get asked again."), "")] } };
        const ld = ui.listDetail({
          id: "creator-challenges/past",
          items: list,
          key: (x) => x.date + x.creator,
          row: (x) => ({ title: `${x.name} · ${t(x.formatName)}`, sub: summary(x), side: day(x.date) }),
          detail: (x) => ui.panel(x.formatName, ui.kv([[L("Creator", "Creator"), x.name], x.score ? [L("Ergebnis", "Result"), x.score] : null, ...x.tasks.map((y) => [task(y), got(y), y.done == null ? "" : y.done ? "good" : "bad"]), [L("Follower", "Followers"), "+" + n0(x.fans)], x.fee ? [L("Gage", "Fee"), money(x.fee), "good"] : null].filter(Boolean)), x.missed ? ui.line(summary(x), "g-down") : null),
        });
        return { left: { nodes: [ld.list] }, right: { nodes: [ld.detail].flat() } };
      }
      if (!o) return { left: { nodes: [ui.empty("play", NONE, v && !v.on ? L("Einladungen sind in den Einstellungen ausgeschaltet.", "Invitations are switched off in the settings.") : "")] }, right: v && v.friends.length ? { title: L("Dein Draht zu Creatorn", "Your standing with creators"), nodes: [ui.panel(null, ui.kv(v.friends.map((x) => [x.name, trust(x.rel), x.rel > 0 ? "good" : "bad"])))] } : undefined };
      if (pick.id !== o.id || !o.options.some((x) => x.n === pick.n)) pick = { id: o.id, n: o.options[0].n };
      const note = feeNote(v) ? ui.panel(null, ui.line(feeNote(v), "dim")) : null;
      return {
        left: {
          title: t(L("Einladung von {name}", "Invitation from {name}"), { name: o.creator.name }),
          nodes: [ui.panel(o.format.name, ui.line(o.format.line), ui.kv([[L("Regeln", "Rules"), rules(o)], [t(L("{name} folgen", "{name}'s followers"), { name: o.creator.name }), n0(o.creator.followers)], [L("Euer Draht", "Your standing"), trust(o.creator.rel)]]), ui.line(who(o), "dim"), o.promised ? null : ui.line(t(L("Die Einladung gilt bis {date}. Absagen kostet nichts.", "The invitation stands until {date}. Saying no costs nothing."), { date: day(o.until) }), "dim")), note].filter(Boolean),
        },
        right: o.promised
          ? { title: L("Das hast du versprochen", "What you promised"), nodes: [ui.panel(null, ...o.options[0].tasks.map((x) => ui.line("• " + task(x))), ui.line(worth(o.options[0]), "g-up"), ui.line(mustCome(o), "dim"))] }
          : { title: L("Wie viel versprichst du?", "How much do you promise?"), nodes: [h("div", { class: "g-cards g-rows" }, o.options.map((x, i) => ui.row({ key: `creator-challenges/${x.n}`, i, first: x.n === pick.n, on: x.n === pick.n, title: COUNT[x.n], sub: `${x.tasks.map(task).join(" · ")}\n${worth(x)}`, side: x.n === pick.n ? ctx.icon("check", 24) : "", run: () => ((pick.n = x.n), page.draw()) })))] },
        bar: o.promised
          ? { say: [t(L("Bis {date}", "Until {date}"), { date: day(o.until) })], more: [ui.button("creator-challenges/sim", L("Simulieren", "Simulate"), () => page.do(() => call("play", { how: "sim" })))], cta: { key: "creator-challenges/play", title: L("In Rocket League spielen", "Play in Rocket League"), icon: "play", first: true, run: () => page.do(() => call("play", { how: "rl" })) } }
          : { say: [t(L("Bis {date}", "Until {date}"), { date: day(o.until) })], more: [ui.button("creator-challenges/no", L("Absagen", "Say no"), () => page.do(() => call("answer", {})))], cta: { key: "creator-challenges/yes", title: L("Zusagen", "Say yes"), icon: "check", run: () => page.do(() => call("answer", { tasks: pick.n })) } },
      };
    },
  }));
  ctx.ingame.addStyle(`[data-focus-key^="creator-challenges/"] small { white-space: pre-line !important; line-height: 1.4; }`);

  // ------------------------------------------------------------------ the classic menu

  function classic(el) {
    const kit = ctx.ui.kit;
    const root = h("div", { class: "cc-old" });
    el.append(h("style", null, `.cc-old { display: grid; gap: 16px; } .cc-old p { margin: 0 0 12px; line-height: 1.5; } .cc-old .dim { opacity: .7; } .cc-old .good { color: #7fdca4; } .cc-old .bad { color: #ff9a94; }
.cc-act { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 14px; }
.cc-past { padding: 12px 0; border-top: 1px solid rgba(146, 178, 208, .14); } .cc-past:first-child { border-top: 0; } .cc-past b, .cc-past small { display: block; } .cc-past small { opacity: .8; margin-top: 3px; }`), root);
    let busy = false;
    const act = (action, q) => async () => {
      if (busy) return;
      busy = true;
      await call(action, q).catch((e) => ctx.ui.toast(e.message, "error"));
      busy = false;
      load();
    };
    async function load() {
      const v = await ctx.invoke("view").catch((e) => (ctx.log.warn("creator challenges:", e), null));
      if (!v) return;
      const o = v.offer;
      const nodes = [
        kit.card({
          title: o ? t(L("Einladung von {name}", "Invitation from {name}"), { name: o.creator.name }) : L("Einladung", "Invitation"),
          body: !o
            ? [h("p", { class: "dim" }, t(v.on ? NONE : L("Einladungen sind in den Einstellungen ausgeschaltet.", "Invitations are switched off in the settings.")))]
            : [
                h("p", null, h("b", null, t(o.format.name)), ": ", t(o.format.line)),
                kit.kv([[L("Regeln", "Rules"), rules(o)], [L("Match", "Match"), who(o)], [t(L("{name} folgen", "{name}'s followers"), { name: o.creator.name }), n0(o.creator.followers)], [L("Euer Draht", "Your standing"), trust(o.creator.rel)]]),
                ...o.options.map((x) => kit.row({ title: o.promised ? L("Das hast du versprochen", "What you promised") : COUNT[x.n], text: `${x.tasks.map(task).join(" · ")} (${worth(x)})`, key: `creator-challenges/old/${x.n}`, ...(o.promised ? {} : { onClick: act("answer", { tasks: x.n }) }) })),
                h("p", { class: "dim", style: "margin: 12px 0 0" }, [o.promised ? mustCome(o) : t(L("Die Einladung gilt bis {date}. Absagen kostet nichts.", "The invitation stands until {date}. Saying no costs nothing."), { date: day(o.until) }), feeNote(v)].filter(Boolean).join(" ")),
                h("div", { class: "cc-act" }, o.promised ? [kit.button(L("In Rocket League spielen", "Play in Rocket League"), { kind: "gold", key: "creator-challenges/old/play", onClick: act("play", { how: "rl" }) }), kit.button(L("Simulieren", "Simulate"), { key: "creator-challenges/old/sim", onClick: act("play", { how: "sim" }) })] : kit.button(L("Absagen", "Say no"), { key: "creator-challenges/old/no", onClick: act("answer", {}) })),
              ],
        }),
        kit.card({
          title: L("Deine Videos", "Your videos"),
          body: v.list.length
            ? v.list.map((x) => h("div", { class: "cc-past" }, h("b", null, `${x.name} · ${t(x.formatName)}`), h("small", null, day(x.date)), h("small", { class: x.missed || !x.done ? "bad" : "good" }, summary(x)), x.tasks.map((y) => h("small", null, `${task(y)}: ${got(y)}`))))
            : [h("p", { class: "dim" }, t(L("Noch kein Video. Wer hält, was er verspricht, wird wieder gefragt.", "No video yet. Those who keep their promise get asked again.")))],
        }),
      ];
      const put = () => root.replaceChildren(...nodes);
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
    }
    load();
  }
};
