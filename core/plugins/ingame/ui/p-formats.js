"use strict";

/**
 * The formats of the season's fixed events: a page inside the season page. Left the events with their format in plain
 * words, right what that means; one step deeper the same controls as when hosting a tournament, and the places of the
 * regions. The rules and what is possible come from the plugin "event-formats" (RLC.eventFormats).
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig || !ig.comp || !ig.comp.form) return;
  const { h, L, t } = ig;
  const E = () => RLC.eventFormats;
  const { step, opts, sw } = ig.comp.form;
  const copy = (/** @type {any} */ x) => JSON.parse(JSON.stringify(x));

  /** @type {any} */ let V = null; // what the plugin says: every kind of event with its rule
  const load = async (/** @type {any} */ page, /** @type {string} */ kind) => {
    V = await E().view().catch(() => null);
    if (V && kind) ig.pick("comp/fm/" + V.season, kind);
    page.draw();
    // (the page was on screen before its data: the selection goes to the row it was opened for)
    const row = V && kind && !ctx.input.pointer && [...ig.$$("#ig .ig-screen:not(.out) [data-focus-key]")].find((b) => b.dataset.focusKey === `comp/fm/${V.season}/${kind}`);
    if (row) ctx.focus.mark(row, true, true);
  };
  const kindOf = (/** @type {string} */ k) => V && V.kinds.find((/** @type {any} */ x) => x.kind === k);
  /** a kind's name: in a recorded season the one of its time */
  const nameOf = (/** @type {any} */ x) => (V.past ? (x.events.length === 1 ? x.events[0].name : RLC.historical ? t(RLC.historical.text.TYPE[x.kind] || {}) || x.events[0].name : x.events[0].name) : E().name(x.kind));
  const asThen = (/** @type {string} */ kind) => (V.past ? L("Wie damals", "As it was") : kind === "ewc" ? L("Wie bei der EWC", "As in the EWC") : L("Wie in der RLCS", "As in the RLCS"));
  /** a region in the menu's language (the career has the English names) @param {any} r */
  const regionOf = (r) => { const x = RLC.historical && RLC.historical.text.REGION[r.id]; return x ? t(x) : r.name; };
  const names = (/** @type {string[]} */ list) => (list.length < 3 ? list.join(t(L(" und ", " and "))) : list.slice(0, -1).join(", ") + t(L(" und ", " and ")) + list[list.length - 1]);

  /** the stages of a format under each other, with their days */
  const stagesPanel = (/** @type {any} */ x) =>
    ig.panel(
      L("Ablauf", "Stages"),
      h("div", { class: "c-top" }, x.stages.map((/** @type {any} */ s, /** @type {number} */ i) => h("div", null, h("b", null, E().stage(s, i, x.stages), h("i", null, E().about(s, i, x.stages))), s.from == null ? null : h("small", null, s.to > s.from ? t(L("Tag {a}–{b}", "Days {a}–{b}"), { a: s.from + 1, b: s.to + 1 }) : t(L("Tag {a}", "Day {a}"), { a: s.from + 1 })))))
    );
  const MODE = { rlcs: asThen, hand: () => L("Von Hand", "By hand"), strength: () => L("Nach Stärke", "By strength") };
  const placesPanel = (/** @type {any} */ x) => {
    const p = x.places;
    if (!p) return null;
    // (the regions by their letters, as every bracket has them: two columns fit)
    const rows = p.slots ? p.regions.map((/** @type {any} */ r) => [String(r.id).toUpperCase(), p.slots[r.id]]) : [[L("Weltrangliste", "World ranking"), p.total]];
    if (p.lcq) rows.push(["LCQ", p.lcq]);
    return ig.panel([t(L("Startplätze", "Places")), p.mode === "rlcs" ? null : t(MODE[p.mode](""))].filter(Boolean).join(" · "), h("div", { class: "c-slots" }, ig.kv(rows)));
  };

  // ------------------------------------------------------------------ the list

  const list = () => ({
    title: L("Event-Formate", "Event formats"),
    hints: () => [],
    view: (/** @type {any} */ v, /** @type {string} */ part, /** @type {any} */ p) => page1(p),
  });
  const page1 = (/** @type {any} */ page) => {
    const head = { title: L("Event-Formate", "Event formats"), sub: V && V.member ? E().why({ why: "host" }) : t(L("So spielt die RLCS in deiner Karriere", "How the RLCS is played in your career")) };
    if (!V) return { ...head, left: { nodes: [h("div", { class: "g-empty" })] } };
    const ld = ig.listDetail({
      id: "comp/fm/" + V.season,
      items: V.kinds,
      key: (x) => x.kind,
      row: (x) => ({
        cls: "c-ev",
        art: ig.comp.seasonCup({ kind: x.events[0].kind || x.kind, name: x.events[0].name }),
        title: nameOf(x),
        sub: E().words(x.next),
        side: x.next.changed ? ig.comp.tag(L("Geändert", "Changed"), "hot") : h("span", { class: "c-dim" }, t(asThen(x.kind))),
      }),
      run: (x) => (V.member ? null : edit(page, x)),
      detail: (x) => [
        ig.panel(
          null,
          h("div", { class: "c-evhead" }, ig.comp.seasonCup({ kind: x.events[0].kind || x.kind, name: x.events[0].name }), h("div", null, h("b", null, nameOf(x)), h("small", null, [x.next.past && !x.next.whole ? null : t(L("{n} Teams", "{n} teams"), { n: x.next.size }), t(x.next.changed ? L("Geändert", "Changed") : asThen(x.kind))].filter(Boolean).join(" · ")))),
          x.same ? null : ig.line(t(L("Gilt ab der nächsten Saison. Diese Saison: {f}", "Counts from the next season on. This season: {f}"), { f: E().words(x.now) }), "dim")
        ),
        stagesPanel(x.next),
        placesPanel(x.next),
        V.member ? null : ig.comp.btns([ig.btn2("comp/fm/edit", "edit", L("Ändern", "Change"), () => edit(page, x)), x.next.changed || x.now.changed ? ig.btn2("comp/fm/back", "refresh", asThen(x.kind), () => save(page, x, null)) : null]),
      ],
    });
    const any = V.kinds.some((/** @type {any} */ x) => x.next.changed || x.now.changed);
    return { ...head, left: { nodes: [ig.scroll("comp/fm", ld.list), any && !V.member ? h("div", { class: "g-btns mv" }, ig.btn2("comp/fm/all", "refresh", V.past ? L("Alle wie damals", "All as they were") : L("Alle wie in der RLCS", "All as in the RLCS"), () => save(page, null, null))) : null] }, right: { nodes: [ld.detail] } };
  };

  // ------------------------------------------------------------------ keeping a change: from when on

  /** @param {any} x the kind, null: all of them @param {any} rule null: as in the RLCS @returns {Promise<boolean>} */
  async function save(page, x, rule) {
    const kinds = x ? [x] : V.kinds;
    const open = kinds.flatMap((/** @type {any} */ k) => k.open);
    const fixed = kinds.flatMap((/** @type {any} */ k) => k.fixed);
    const when = await ctx.ui.choice({
      title: x ? nameOf(x) : t(L("Alle Events", "All events")),
      text: [
        open.length ? t(L("Noch nicht ausgelost: {list}.", "Not drawn yet: {list}."), { list: names(open) }) : t(L("Diese Saison ist schon alles ausgelost oder vergeben.", "Everything of this season is drawn or decided already.")),
        open.length && fixed.length ? t(L("Unverändert bleiben: {list}.", "These stay as they are: {list}."), { list: names(fixed) }) : null,
      ].filter(Boolean).join(" "),
      options: [
        open.length ? { label: L("Ab sofort", "From now on"), hint: L("Für die Events, die noch nicht ausgelost sind, und für alle weiteren Saisons", "For the events that are not drawn yet, and for every season after this one"), value: "now", primary: true } : null,
        { label: L("Ab der nächsten Saison", "From the next season on"), hint: L("Diese Saison läuft weiter wie bisher", "This season goes on as it is"), value: "next", primary: !open.length },
        { label: L("Abbrechen", "Cancel"), value: "" },
      ].filter(Boolean),
    });
    if (!when) return false;
    const r = await E().save({ kind: x ? x.kind : "all", rule, now: when === "now" }).catch(() => null);
    if (!r || !r.ok) {
      ctx.ui.toast(E().why(r) || t(L("Das ging nicht.", "That did not work.")), "error");
      return false;
    }
    V = r.view;
    ctx.ui.toast(t(when === "now" ? L("Gilt ab sofort", "Counts from now on") : L("Gilt ab der nächsten Saison", "Counts from the next season on")), "success");
    page.draw();
    return true;
  }

  // ------------------------------------------------------------------ one event

  function edit(/** @type {any} */ page, /** @type {any} */ x) {
    const first = x.next;
    /** what is on the page, always something that can be played */
    let now = copy(first);
    /** the rule as it is being made */
    let rule = { size: first.size, format: first.past && first.then ? null : copy(first.format), bo: first.ownBo ? copy(first.bo) : null, places: first.places ? { mode: first.places.mode, slots: first.places.slots, lcq: first.places.lcq } : null };
    const start = JSON.stringify(rule);
    let why = "";
    let seq = 0;
    /** try a change: what cannot be played is not taken, and says why */
    const change = async (/** @type {(r: any) => void} */ fn, /** @type {any} */ more) => {
      const want = copy(rule);
      fn(want);
      const n = ++seq;
      const got = await E().preview({ kind: x.kind, rule: want, ...(more || {}) }).catch(() => null);
      if (n !== seq || !got) return;
      why = got.ok ? (got.stuck ? t(L("Mehr geht nicht: Kein Platz lässt sich verschieben.", "That is the limit: no place can be moved.")) : "") : E().why(got);
      if (got.ok && !got.stuck) {
        now = got;
        rule = { size: got.size, format: got.past && got.then ? null : got.format, bo: want.bo ? got.bo : null, places: got.places ? { mode: got.places.mode, slots: got.places.slots, lcq: got.places.lcq } : null };
      }
      page.draw();
    };
    const whole = !now.past || now.whole;
    const right = () => [why ? ig.panel(null, ig.line(why, "c-bad")) : null, stagesPanel(now)];
    const base = () => !!now.base && (now.past || now.size === 16);
    const form = ig.comp.form.edit(page, {
      cfg: () => ({ size: now.size, format: now.format, bo: now.bo }),
      set: (/** @type {any} */ _, /** @type {any} */ fn) => {
        const c = copy({ size: now.size, format: now.format, bo: now.bo });
        const was = JSON.stringify(c.bo);
        fn(c);
        change((r) => {
          if (JSON.stringify(c.bo) !== was) r.bo = c.bo;
          else r.format = c.format;
        });
      },
      name: () => nameOf(x),
      whole,
      stages: right,
      rlcs: () => now.stages.length > 1 && [8, 12].includes(now.stages[now.stages.length - 1].expect),
      keys: () => now.lengthKeys,
      then: () => ({
        title: asThen(x.kind),
        sub: now.past ? L("Das Format der echten Saison", "The format of the real season") : x.kind === "ewc" ? L("2 GSL-Gruppen, dann K.-o.", "2 GSL groups, then knockout") : L("2 GSL-Gruppen, dann das RLCS-Bracket", "2 GSL groups, then the RLCS bracket"),
        on: base(),
        alone: now.past,
        run: () => change((r) => ((r.format = null), now.past || (r.size = 16))),
      }),
      bo: () =>
        h("div", { class: "g-cards g-rows" },
          sw("comp/fm/bo", V.past ? L("Wie damals", "As it was") : L("Wie in der Karriere", "As in the career"), V.past ? L("Jede Runde so lang wie in der echten Saison", "Every round as long as in the real season") : L("Die Serienlänge aus den Einstellungen der Karriere", "The series length from the career's settings"), !rule.bo, () => change((r) => (r.bo = r.bo ? null : copy(now.bo))))),
    });

    /** number of teams, and where they come from */
    const teams = () => {
      const sizes = now.sizes;
      const i = sizes.indexOf(now.size);
      const to = (/** @type {number} */ n) => () => sizes[i + n] && change((r) => (r.size = sizes[i + n]), { fit: true });
      const p = now.places;
      const mode = p ? p.mode : "";
      const move = (/** @type {string} */ region, /** @type {number} */ dir) => () => change(() => {}, { move: { region, dir } });
      const nodes = [
        whole ? ig.panel(null, step("comp/fm/size", L("Teams", "Teams"), now.size, to(-1), to(1))) : null,
        !p ? null : h("div", { class: "g-hd" }, t(L("Startplätze pro Region", "Places per region"))),
        !p ? null : ig.panel(null,
          opts("comp/fm/mode", ["rlcs", "hand", "strength"].map((id) => ({ id, title: id === "rlcs" && !p.slots ? L("Weltrangliste", "World ranking") : MODE[id](x.kind) })), mode, (id) => change((r) => (r.places = { ...r.places, mode: id }))),
          mode === "rlcs" && !p.slots
            ? ig.line(t(L("Die besten {n} der Weltrangliste sind dabei, dazu {m} aus dem Last Chance Qualifier.", "The best {n} of the world ranking are in, and {m} from the Last Chance Qualifier."), { n: p.total, m: p.lcq }), "dim")
            : mode === "hand"
              ? p.regions.map((/** @type {any} */ r) => step("comp/fm/r/" + r.id, regionOf(r), p.slots[r.id], move(r.id, -1), move(r.id, 1)))
              : ig.kv(p.regions.map((/** @type {any} */ r) => [regionOf(r), p.slots[r.id]])),
          p.lcq && mode !== "rlcs" ? step("comp/fm/lcq", "Last Chance Qualifier", p.lcq, () => change((r) => (r.places.lcq = Math.max(1, p.lcq - 1))), () => change((r) => (r.places.lcq = Math.min(8, p.lcq + 1)))) : null),
      ];
      const about = !p
        ? x.kind === "open" && !now.past ? L("Mehr Clubs als Plätze in deiner Region: die letzten vier Plätze gehen über eine Qualifikation.", "More clubs than places in your region: the last four places go through a qualifier.") : null
        : mode === "hand"
          ? L("Die Summe bleibt gleich. Was eine Region bekommt, gibt eine andere ab.", "The sum stays the same. What one region gets, another gives up.")
          : mode === "strength"
            ? L("Nach jeder Saison zählen die Ergebnisse der internationalen Events. Eine Region gewinnt oder verliert höchstens einen Platz und behält mindestens die Hälfte ihrer Plätze.", "After every season the results of the international events count. A region gains or loses one place at most and keeps at least half of its places.")
            : null;
      return { title: nameOf(x), left: { nodes: [ig.scroll("comp/fm/teams", nodes)] }, right: { nodes: [why ? ig.panel(null, ig.line(why, "c-bad")) : null, about ? ig.panel(null, ig.line(about, "dim")) : null, stagesPanel(now)] } };
    };
    const has = whole || now.places;
    page.open({
      title: nameOf(x),
      parts: () => [...(whole ? form.parts : form.parts.filter((/** @type {any} */ q) => q.id === "bo")), has ? { id: "teams", title: now.places ? L("Teams und Plätze", "Teams and places") : L("Teams", "Teams") } : null].filter(Boolean),
      part: whole ? "type" : "bo",
      view: (/** @type {any} */ v, /** @type {string} */ part) => ({
        ...(part === "teams" ? teams() : form.view(v, part)),
        title: nameOf(x),
        sub: [whole ? t(L("{n} Teams", "{n} teams"), { n: now.size }) : null, E().words(now)].filter(Boolean).join(" · "),
        bar: {
          say: [JSON.stringify(rule) === start ? t(L("Nichts geändert", "Nothing changed")) : t(L("Noch nicht übernommen", "Not applied yet"))],
          cta: { key: "comp/fm/go", title: L("Übernehmen", "Apply"), off: JSON.stringify(rule) === start, run: async () => { if (await save(page, x, rule)) ((page.sub = null), page.draw()); } },
        },
      }),
    });
  }

  /** the page, on one kind when it is opened from an event @param {any} page the season's page @param {any} [e] */
  function open(page, e) {
    V = null;
    page.open(list());
    load(page, e ? (e.key && RLC.historical ? RLC.historical.typeOf(e) : e.kind) : "");
  }
  ig.formats = {
    /** is there something to change: in a career with events (of this kind) */
    on: (/** @type {string} */ kind) => !!(E() && RLC.tournaments && (ig.career() || {}).events && ig.career().events.length) && (!kind || ["open", "major", "lcq", "worlds"].includes(kind)),
    open,
    kindOf,
  };
};
