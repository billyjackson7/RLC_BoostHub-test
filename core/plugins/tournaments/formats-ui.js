"use strict";

/**
 * The formats of the season's fixed events in the window: what the menu inside Rocket League has on its season page
 * (../ingame/ui/p-formats.js), with the controls of this plugin's host wizard. The rules and what can be played come
 * from the plugin "event-formats" (RLC.eventFormats). Opened from the season calendar (season-ui.js).
 *
 * In the game window the files of a plugin share its ctx: ui.js finds this module at ctx.tourFormatsUi.
 */

function createFormats(kit) {
  const { ctx, h, t, L, icon, btn, headBtn, pageHead, emptyState, stepper, toggle, tiles, seg, section, cols, refresh, text } = kit;
  const E = () => (typeof RLC !== "undefined" ? RLC.eventFormats : null);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const names = (list) => (list.length < 3 ? list.join(t(L(" und ", " and "))) : list.slice(0, -1).join(", ") + t(L(" und ", " and ")) + list[list.length - 1]);

  /** V: what the plugin says; ed: the event being changed { x, now, rule, start, why, seq } */
  const P = { on: false, V: null, err: false, kind: null, ed: null, busy: false };

  const nameOf = (x) => {
    if (!P.V.past) return E().name(x.kind);
    const own = RLC.historical && RLC.historical.text && RLC.historical.text.TYPE[x.kind];
    return x.events.length > 1 && own ? t(own) : x.events[0].name;
  };
  const asThen = (kind) => t(P.V.past ? L("Wie damals", "As it was") : kind === "ewc" ? L("Wie bei der EWC", "As in the EWC") : L("Wie in der RLCS", "As in the RLCS"));
  const regionOf = (r) => {
    const own = RLC.historical && RLC.historical.text && RLC.historical.text.REGION[r.id];
    return own ? t(own) : r.name;
  };
  const MODE = { rlcs: asThen, hand: () => t(L("Von Hand", "By hand")), strength: () => t(L("Nach Stärke", "By strength")) };

  const canOpen = () => !!E();
  /** an event of the calendar whose format can be changed @param {{ kind?: string }} e */
  const isFixed = (e) => canOpen() && !!e && ["open", "major", "lcq", "worlds", "ewc"].includes(e.kind || "");

  function open(e) {
    Object.assign(P, { on: true, V: null, err: false, kind: null, ed: null });
    refresh();
    E()
      .view()
      .catch(() => null)
      .then((V) => {
        P.V = V;
        P.err = !V;
        const x = V && e ? V.kinds.find((k) => k.events.some((y) => `g${y.id}` === e.id || y.name === e.name)) || V.kinds.find((k) => k.kind === e.kind) : null;
        if (x) P.kind = x.kind;
        if (x && !V.member) edit(x);
        refresh();
      });
  }
  function close() {
    if (P.ed) P.ed = null;
    else P.on = false;
    refresh();
  }

  // ------------------------------------------------------------------ what a format means

  const stages = (x) =>
    section(
      t(L("Ablauf", "Stages")),
      h(
        "div",
        { class: "tour-stages" },
        x.stages.map((s, i) => h("div", { class: "tour-stage" }, h("span", { class: "tour-stage-n num" }, String(i + 1)), h("b", null, E().stage(s, i, x.stages)), h("span", { class: "tour-dim" }, E().about(s, i, x.stages))))
      )
    );
  function placesOf(x, kind) {
    const p = x.places;
    if (!p) return null;
    const rows = p.slots ? p.regions.map((r) => [regionOf(r), p.slots[r.id]]) : [[t(L("Weltrangliste", "World ranking")), p.total]];
    if (p.lcq) rows.push(["Last Chance Qualifier", p.lcq]);
    return section([t(L("Startplätze", "Places")), p.mode === "rlcs" ? null : MODE[p.mode](kind)].filter(Boolean).join(" · "), h("div", { class: "tf-kv" }, rows.map(([k, v]) => h("div", null, h("span", null, k), h("b", { class: "num" }, String(v))))));
  }

  // ------------------------------------------------------------------ keeping a change: from when on

  /** @param {any} x the kind, null: all of them @param {any} rule null: as in the RLCS */
  async function save(x, rule) {
    const kinds = x ? [x] : P.V.kinds;
    const free = kinds.flatMap((k) => k.open);
    const fixed = kinds.flatMap((k) => k.fixed);
    const when = await ctx.ui.choice({
      title: x ? nameOf(x) : t(L("Alle Events", "All events")),
      text: [
        free.length ? t(L("Noch nicht ausgelost: {list}.", "Not drawn yet: {list}."), { list: names(free) }) : t(L("Diese Saison ist schon alles ausgelost oder vergeben.", "Everything of this season is drawn or decided already.")),
        free.length && fixed.length ? t(L("Unverändert bleiben: {list}.", "These stay as they are: {list}."), { list: names(fixed) }) : null,
      ].filter(Boolean).join(" "),
      options: [
        free.length ? { label: L("Ab sofort", "From now on"), hint: L("Für die Events, die noch nicht ausgelost sind, und für alle weiteren Saisons", "For the events that are not drawn yet, and for every season after this one"), value: "now", primary: true } : null,
        { label: L("Ab der nächsten Saison", "From the next season on"), hint: L("Diese Saison läuft weiter wie bisher", "This season goes on as it is"), value: "next", primary: !free.length },
        { label: L("Abbrechen", "Cancel"), value: "" },
      ].filter(Boolean),
    });
    if (!when || P.busy) return;
    P.busy = true;
    const r = await E().save({ kind: x ? x.kind : "all", rule, now: when === "now" }).catch(() => null);
    P.busy = false;
    if (!r || !r.ok) {
      if (ctx.ui.toast) ctx.ui.toast(E().why(r) || t(L("Das ging nicht.", "That did not work.")), "error");
      return;
    }
    P.V = r.view;
    P.ed = null;
    if (ctx.ui.toast) ctx.ui.toast(t(when === "now" ? L("Gilt ab sofort", "Counts from now on") : L("Gilt ab der nächsten Saison", "Counts from the next season on")), "success");
    if (kit.changed) kit.changed();
    refresh();
  }

  // ------------------------------------------------------------------ one event

  function edit(x) {
    const f = x.next;
    const rule = { size: f.size, format: f.past && f.then ? null : copy(f.format), bo: f.ownBo ? copy(f.bo) : null, places: f.places ? { mode: f.places.mode, slots: f.places.slots, lcq: f.places.lcq } : null };
    P.kind = x.kind;
    P.ed = { x, now: copy(f), rule, start: JSON.stringify(rule), why: "", seq: 0 };
    refresh();
  }
  /** try a change: what cannot be played is not taken, and says why @param {(r: any) => void} fn @param {any} [more] */
  async function change(fn, more) {
    const d = P.ed;
    if (!d) return;
    const want = copy(d.rule);
    fn(want);
    const n = ++d.seq;
    const got = await E().preview({ kind: d.x.kind, rule: want, ...(more || {}) }).catch(() => null);
    if (P.ed !== d || n !== d.seq || !got) return;
    d.why = got.ok ? (got.stuck ? t(L("Mehr geht nicht: Kein Platz lässt sich verschieben.", "That is the limit: no place can be moved.")) : "") : E().why(got);
    if (got.ok && !got.stuck) {
      d.now = got;
      d.rule = { size: got.size, format: got.past && got.then ? null : got.format, bo: want.bo ? got.bo : null, places: got.places ? { mode: got.places.mode, slots: got.places.slots, lcq: got.places.lcq } : null };
    }
    refresh();
  }

  function editor() {
    const { x, now, rule, start, why } = P.ed;
    const past = !!P.V.past;
    const whole = !now.past || now.whole;
    const f = now.format;
    const base = !!now.base && (now.past || now.size === 16);
    const F = (fn) =>
      change((r) => {
        r.format = copy(now.format);
        fn(r.format);
      });
    const out = [why ? h("div", { class: "tour-note warn", role: "alert" }, why) : null];

    if (whole) {
      const off = (k) => (k === "swiss" && now.size < 8) || (k === "open" && now.size < 32) || (k === "league" && now.size > 10);
      const thenHint = now.past ? L("Das Format der echten Saison", "The format of the real season") : x.kind === "ewc" ? L("2 GSL-Gruppen, dann K.-o.", "2 GSL groups, then knockout") : L("2 GSL-Gruppen, dann das RLCS-Bracket", "2 GSL groups, then the RLCS bracket");
      const types = [{ value: "then", label: asThen(x.kind), hint: thenHint }, ...["se", "de", "groups", "swiss", "open", "league"].map((k) => ({ value: k, label: text.FORMAT[k], hint: text.FORMAT_SHORT[k], disabled: off(k) }))];
      const pick = (v) => (v === "then" ? change((r) => ((r.format = null), now.past || (r.size = 16))) : F((y) => (y.type = v)));
      out.push(section(t(L("Format", "Format")), tiles("tf/type", types, base ? "then" : f.type, pick, { min: 200 })));

      const opts = [];
      const i = now.sizes.indexOf(now.size);
      opts.push(section(t(L("Teams", "Teams")), stepper("tf/size", t(L("Teams", "Teams")), i, String(now.size), (d) => now.sizes[i + d] && change((r) => (r.size = now.sizes[i + d]), { fit: true }), { min: 0, max: now.sizes.length - 1, cls: "big" })));
      if (!(base && now.past)) {
        const max = Math.max(1, Math.floor(now.size / 3));
        if (f.type === "groups")
          opts.push(
            section(
              t(L("Gruppen", "Groups")),
              seg("tf/gk", [{ value: "rr", label: L("Jeder gegen jeden", "Round robin") }, { value: "gsl", label: "GSL" }], f.groupKind, (v) => F((y) => (y.groupKind = v))),
              stepper("tf/gn", t(L("Anzahl Gruppen", "Number of groups")), f.groups, String(f.groups), (d) => F((y) => (y.groups = clamp(y.groups + d, 1, max))), { min: 1, max }),
              f.groupKind === "rr" ? stepper("tf/ga", t(L("Weiter pro Gruppe", "Through per group")), f.advance, String(f.advance), (d) => F((y) => (y.advance = Math.max(1, y.advance + d))), { min: 1, max: Math.max(1, Math.ceil(now.size / f.groups) - 1) }) : null
            )
          );
        if (f.type === "swiss" || f.type === "open")
          opts.push(
            section(
              t(L("Swiss", "Swiss")),
              stepper("tf/sw", t(L("Siege bis weiter", "Wins to go through")), f.wins, String(f.wins), (d) => F((y) => (y.wins = clamp(y.wins + d, 2, 4))), { min: 2, max: 4 }),
              stepper("tf/sl", t(L("Niederlagen bis raus", "Losses to go out")), f.losses, String(f.losses), (d) => F((y) => (y.losses = clamp(y.losses + d, 2, 4))), { min: 2, max: 4 }),
              f.type === "open" ? seg("tf/cut", [8, 16, 32].filter((n) => n < now.size).map((n) => ({ value: n, label: t(L("Quali auf {n}", "Qualifier to {n}"), { n }) })), f.cutTo, (v) => F((y) => (y.cutTo = v))) : null
            )
          );
        const po = ["groups", "swiss", "open"].includes(f.type);
        const rlcs = now.stages.length > 1 && [8, 12].includes(now.stages[now.stages.length - 1].expect);
        const third = () => toggle("tf/third", t(L("Spiel um Platz 3", "Third place match")), f.third, () => F((y) => (y.third = !y.third)));
        const reset = () => toggle("tf/reset", t(L("Bracket-Reset im Grand Final", "Bracket reset in the grand final")), f.reset, () => F((y) => (y.reset = !y.reset)));
        const extra = (po ? f.playoff : f.type) === "se" ? third() : (po ? f.playoff : f.type) === "de" ? reset() : null;
        if (po || extra)
          opts.push(
            section(
              t(L("Playoffs", "Playoffs")),
              po ? seg("tf/po", [{ value: "rlcs", label: "RLCS", disabled: !rlcs }, { value: "se", label: L("K.-o.", "Knockout") }, { value: "de", label: L("Upper + Lower", "Upper + lower") }], f.playoff, (v) => F((y) => (y.playoff = v))) : null,
              extra
            )
          );
      }
      out.push(cols(...opts));
    }

    const boName = { qualifier: L("Qualifikation", "Qualifier"), groups: L("Gruppen", "Groups"), swiss: "Swiss", playoffs: L("Playoff-Runden", "Playoff rounds"), semi: L("Halbfinals", "Semi-finals"), final: L("Final", "Final") };
    const keys = now.lengthKeys || [f.type === "open" ? "qualifier" : null, f.type === "groups" || f.type === "league" ? "groups" : null, f.type === "swiss" || f.type === "open" ? "swiss" : null, ...(f.type === "league" ? [] : ["playoffs", "semi", "final"])].filter(Boolean);
    out.push(
      section(
        t(L("Serien", "Series")),
        toggle("tf/bo", t(past ? L("Wie damals", "As it was") : L("Wie in der Karriere", "As in the career")), !rule.bo, () => change((r) => (r.bo = r.bo ? null : copy(now.bo))), t(past ? L("Jede Runde so lang wie in der echten Saison", "Every round as long as in the real season") : L("Die Serienlänge aus den Einstellungen der Karriere", "The series length from the career's settings"))),
        rule.bo ? h("div", { class: "tf-bo" }, keys.map((k) => h("div", null, h("span", null, t(boName[k])), seg("tf/bo/" + k, [1, 3, 5, 7].map((n) => ({ value: n, label: "Bo" + n })), now.bo[k], (n) => change((r) => ((r.bo = r.bo || copy(now.bo)), (r.bo[k] = n))))))) : null
      )
    );

    const p = now.places;
    if (p) {
      const modes = ["rlcs", "hand", "strength"].map((id) => ({ value: id, label: id === "rlcs" && !p.slots ? L("Weltrangliste", "World ranking") : MODE[id](x.kind) }));
      out.push(
        section(
          t(L("Startplätze pro Region", "Places per region")),
          seg("tf/mode", modes, p.mode, (id) => change((r) => (r.places = { ...r.places, mode: id }))),
          p.mode === "rlcs" && !p.slots
            ? h("div", { class: "tour-dim" }, t(L("Die besten {n} der Weltrangliste sind dabei, dazu {m} aus dem Last Chance Qualifier.", "The best {n} of the world ranking are in, and {m} from the Last Chance Qualifier."), { n: p.total, m: p.lcq }))
            : p.mode === "hand"
              ? cols(...p.regions.map((r) => stepper("tf/r/" + r.id, regionOf(r), p.slots[r.id], String(p.slots[r.id]), (dir) => change(() => {}, { move: { region: r.id, dir } }))))
              : h("div", { class: "tf-kv" }, p.regions.map((r) => h("div", null, h("span", null, regionOf(r)), h("b", { class: "num" }, String(p.slots[r.id]))))),
          p.lcq && p.mode !== "rlcs" ? stepper("tf/lcq", "Last Chance Qualifier", p.lcq, String(p.lcq), (d) => change((r) => (r.places.lcq = clamp(p.lcq + d, 1, 8))), { min: 1, max: 8 }) : null
        )
      );
    }
    out.push(stages(now));
    const same = JSON.stringify(rule) === start;
    out.push(
      h(
        "div",
        { class: "tf-foot" },
        h("span", { class: "tour-dim" }, t(same ? L("Nichts geändert", "Nothing changed") : L("Noch nicht übernommen", "Not applied yet"))),
        btn(t(L("Übernehmen", "Apply")), () => save(x, rule), { kind: "gold", big: true, key: "tf/go", disabled: same || P.busy })
      )
    );
    return h("div", { class: "tour-step tf-edit" }, out);
  }

  // ------------------------------------------------------------------ all of them

  function list() {
    const V = P.V;
    return h(
      "div",
      { class: "tf-list" },
      V.kinds.map((x) =>
        h(
          "section",
          { class: ["tour-block tf-card", x.next.changed && "changed"] },
          h(
            "div",
            { class: "tf-h" },
            h("div", null, h("b", null, nameOf(x)), h("small", null, [x.next.past && !x.next.whole ? null : t(L("{n} Teams", "{n} teams"), { n: x.next.size }), x.next.changed ? t(L("Geändert", "Changed")) : asThen(x.kind)].filter(Boolean).join(" · "))),
            V.member
              ? null
              : h(
                  "div",
                  { class: "tf-btns" },
                  x.next.changed || x.now.changed ? btn(asThen(x.kind), () => save(x, null), { key: `tf/back/${x.kind}` }) : null,
                  btn([icon("edit", 16), t(L("Ändern", "Change"))], () => edit(x), { kind: "gold", key: `tf/edit/${x.kind}` })
                )
          ),
          x.same ? null : h("div", { class: "tour-dim" }, t(L("Gilt ab der nächsten Saison. Diese Saison: {f}", "Counts from the next season on. This season: {f}"), { f: E().words(x.now) })),
          cols(stages(x.next), placesOf(x.next, x.kind))
        )
      )
    );
  }

  function render(el, api) {
    const V = P.V;
    const any = V && !V.member && V.kinds.some((x) => x.next.changed || x.now.changed);
    const back = headBtn(t(L("Zurück", "Back")), close, "tf/back", "back");
    const reset = any && !P.ed ? headBtn(t(V.past ? L("Alle wie damals", "All as they were") : L("Alle wie in der RLCS", "All as in the RLCS")), () => save(null, null), "tf/all") : null;
    const head = pageHead(api, {
      title: P.ed ? nameOf(P.ed.x) : t(L("Event-Formate", "Event formats")),
      sub: !V ? t(P.err ? L("Das ging nicht.", "That did not work.") : L("Wird geladen …", "Loading …")) : P.ed ? [t(L("{n} Teams", "{n} teams"), { n: P.ed.now.size }), E().words(P.ed.now)].join(" · ") : V.member ? E().why({ why: "host" }) : t(L("So spielt die RLCS in deiner Karriere", "How the RLCS is played in your career")),
      action: h("div", { class: "tf-btns" }, reset, back),
    });
    el.append(h("div", { class: "ts-page" }, head, h("div", { class: "tour-body" }, !V ? (P.err ? emptyState(L("Keine Formate", "No formats"), L("Dafür braucht es eine offene Karriere.", "This needs an open career.")) : null) : P.ed ? editor() : list())));
  }

  return { open, close, isFixed, canOpen, render, on: () => P.on };
}

const CSS = `
/* the formats of the season's events (formats-ui.js) */
.tf-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 640px), 1fr)); gap: 18px; align-items: start; }
.tf-card { padding: 20px 22px 16px; border: 1px solid var(--rlc-line); border-radius: 18px; background: rgba(18,21,28,.72); }
.tf-card.changed { box-shadow: inset 3px 0 0 var(--rlc-gold); }
.tf-h { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 10px; }
.tf-h b { display: block; font-size: 20px; font-weight: 750; }
.tf-h small { color: var(--rlc-text-dim); font-size: 13.5px; }
.tf-btns { display: flex; flex-wrap: wrap; gap: 10px; }
.tf-kv { display: grid; gap: 2px 26px; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); }
.tf-kv > div { display: flex; justify-content: space-between; gap: 14px; padding: 6px 0; border-bottom: 1px solid var(--rlc-line); }
.tf-bo { display: grid; gap: 10px; margin-top: 12px; }
.tf-bo > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px 18px; }
.tf-foot { position: sticky; bottom: 0; z-index: 2; display: flex; align-items: center; justify-content: flex-end; gap: 18px; margin-top: 6px; padding: 14px 18px; border: 1px solid var(--rlc-line); border-radius: 16px; background: #10131a; }
`;

module.exports = { createFormats, CSS };
if (typeof ctx === "object" && ctx) ctx.tourFormatsUi = module.exports;
