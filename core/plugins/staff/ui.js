"use strict";

/**
 * Staff (window): Team › Staff. Built like the player's own staff page (plugin player-staff), so both feel like
 * one system:
 *  - Home: the staff in one line in the page head (who is on it, wages, wage room, HQ), one even card per role.
 *  - One page per role (kit.subpages): who works there, upgrading and letting go (left), the three tiers (right),
 *    and for some of them what they do by themselves.
 *  - Duties: all of that in one place. Reports: every mail of the staff, by who wrote it.
 * Manager careers only: the tab hides itself in player careers.
 * All texts about roles and effects come from the main part (action "view"), so they exist only once.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const t = (de, en, vars) => ctx.t({ de, en }, vars);
  const TIER = ["I", "II", "III"];
  const TAB = "staff.overview";

  ctx.i18n.add({
    de: { "staff.section.difficulty": "Schwierigkeit", "staff.section.costs": "Kosten", "staff.section.reports": "Berichte" },
    en: { "staff.section.difficulty": "Difficulty", "staff.section.costs": "Costs", "staff.section.reports": "Reports" },
  });

  const isManager = () => {
    const s = ctx.game.snapshot();
    return !!(s && s.career && Array.isArray(s.career.teams) && s.career.mode !== "player");
  };

  let cache = null;
  let busy = false;
  /** the reports: the list, whose are shown and which one is open */
  let mails = null;
  let whose = "all";
  let open = null;
  /** the game's own words for a region and a playstyle */
  const word = (name, id) => {
    try {
      const f = ctx.game.get(name);
      return (typeof f === "function" && f(id)) || id;
    } catch (e) {
      return id;
    }
  };

  async function load() {
    try {
      const v = await ctx.invoke("view");
      cache = v && v.manager ? v : null;
    } catch (e) {
      ctx.log.warn("staff view failed:", e);
    }
    return cache;
  }
  function toast(msg, kind) {
    const st = ctx.game.get("showToast");
    if (typeof st === "function") st(msg, kind);
    else ctx.ui.toast(msg, kind);
  }
  async function reloadGame() {
    try {
      const api = window.hub;
      if (api && typeof api.getState === "function") ctx.game.set("S", await api.getState());
    } catch (e) {
      ctx.log.warn("could not refresh the game state:", e);
    }
    ctx.game.render();
    ctx.ui.update();
  }
  /** what somebody thinks of you in one word, the same words as for a player's own staff; whoever asked to leave says so */
  const opinionWord = (m) => {
    const o = Number(m.opinion) || 0;
    if (m.asked) return t("Möchte gehen", "Wants to leave");
    return t("Meinung von dir", "Opinion of you") + ": " + (o >= 40 ? t("Sehr gut", "Very good") : o >= 10 ? t("Gut", "Good") : o > -10 ? t("Neutral", "Neutral") : o > -30 ? t("Angespannt", "Strained") : t("Kurz vor dem Absprung", "About to leave"));
  };
  const contract = (m) => (m.left == null ? t("Unbefristet", "Open-ended") : m.left === 1 ? t("Vertrag bis Saisonende", "Contract to the end of the season") : t("Vertrag: noch {n} Saisons", "Contract: {n} more seasons", { n: m.left }));
  /** a new contract in its last season: for how long, at the wage the person asks for */
  async function renew(m) {
    const s = cache.seasons;
    const list = Array.from({ length: s.max - s.min + 1 }, (_, i) => s.min + i);
    const years = await ctx.ui.choice({
      title: t("{name}: neuer Vertrag", "{name}: new contract", { name: m.name }),
      text: t("{money} pro Woche. So lange bleibt der Lohn gleich.", "{money} a week. The wage stays the same that long.", { money: money(m.ask) }),
      options: list.map((n) => ({ label: n === 1 ? t("1 Saison", "1 season") : t("{n} Saisons", "{n} seasons", { n }), value: n })),
    });
    if (years) run("renew", { id: m.id, seasons: years }, () => t("Verlängert", "Renewed"));
  }
  async function run(action, payload, ok) {
    if (busy) return;
    busy = true;
    try {
      const res = await ctx.invoke(action, payload);
      if (res && res.ok) toast(ok(res));
      else toast((res && res.error) || t("Das hat nicht geklappt.", "That did not work."), "error");
    } catch (e) {
      toast(t("Fehler: {msg}", "Error: {msg}", { msg: e.message }), "error");
    }
    busy = false;
    await reloadGame();
    await load();
    ctx.ui.refresh();
  }

  /** whom the playstyle coach teaches, or how one starts it */
  const lessonText = (l) =>
    !l
      ? t("Er bringt gerade niemandem etwas Neues bei. Im Profil eines Spielers unter «Spielstil» fängst du damit an.", "He is teaching nobody anything new. You start it in a player's profile under \"Playstyle\".")
      : l.paused
        ? t("{name} lernt {style}, ohne Coach geht es nicht weiter.", "{name} is learning {style}, without a coach nothing moves on.", { name: l.player, style: l.name })
        : l.left === 1
          ? t("{name} lernt {style}, noch 1 Woche.", "{name} is learning {style}, 1 week to go.", { name: l.player, style: l.name })
          : t("{name} lernt {style}, noch {n} Wochen.", "{name} is learning {style}, {n} weeks to go.", { name: l.player, style: l.name, n: l.left });

  // ------------------------------------------------------------------ pages

  const loading = (body) => body.append(kit.empty({ size: "inline", text: { de: "Lädt …", en: "Loading …" } }));
  const notManager = (body) => body.append(kit.empty({ size: "inline", text: { de: "Nur in einer Manager-Karriere.", en: "Only in a manager career." } }));

  const nav = kit.subpages({
    tab: TAB,
    home(body, nav, api) {
      const root = h("div", { class: "stf-root" });
      body.append(
        h(
          "div",
          { class: "stf-top" },
          kit.button(t("Aufgaben", "Duties"), { key: "stf/duties", icon: "gear", onClick: () => nav.open("duties") }),
          kit.button(t("Berichte", "Reports"), { key: "stf/reports", icon: "inbox", onClick: () => nav.open("reports") })
        ),
        root
      );
      if (cache) draw(root, cache, api);
      else loading(root);
      const before = JSON.stringify(cache);
      load().then((v) => {
        if (!root.isConnected) return;
        if (!v) {
          root.textContent = "";
          notManager(root);
          return;
        }
        if (JSON.stringify(v) === before) return;
        ctx.dom.keepFocus(root, () => {
          root.textContent = "";
          draw(root, v, api);
        });
        ctx.focus.ensure();
      });
    },
    pages: {
      duties: {
        title: () => t("Aufgaben", "Duties"),
        render(body, p, nav, api) {
          if (api && api.head) api.head({ sub: t("Was dein Staff von selbst erledigt", "What your staff does by itself") });
          if (!cache) {
            loading(body);
            load().then((v) => v && ctx.ui.refresh());
            return;
          }
          dutiesPage(body, cache);
        },
      },
      reports: {
        title: () => t("Berichte", "Reports"),
        render(body, p, nav, api) {
          if (api && api.head) api.head({ sub: t("Alle Mails deines Staffs", "All mails of your staff") });
          const box = h("div", null);
          body.append(box);
          if (mails) reportsPage(box);
          else loading(box);
          const before = JSON.stringify(mails);
          ctx.invoke("reports").then((l) => {
            mails = Array.isArray(l) ? l : [];
            if (!box.isConnected || JSON.stringify(mails) === before) return;
            ctx.dom.keepFocus(box, () => {
              box.textContent = "";
              reportsPage(box);
            });
            ctx.focus.ensure();
          });
        },
      },
      role: {
        title: (p) => {
          if (p.role === "others") return t("Weitere", "Others");
          const r = cache && cache.roles.find((x) => x.key === p.role);
          return r ? ctx.t(r.name) : t("Staff", "Staff");
        },
        render(body, p, nav, api) {
          if (!cache) {
            loading(body);
            load().then((v) => v && ctx.ui.refresh());
            return;
          }
          if (p.role === "others") othersPage(body, cache, api);
          else rolePage(body, cache, p.role, api);
        },
      },
    },
  });

  ctx.ui.addTab({
    id: TAB,
    section: "team",
    title: { de: "Staff", en: "Staff" },
    subtitle: { de: "Scouts, Trainer und Spezialisten deines Clubs.", en: "Your club's scouts, coaches and specialists." },
    order: 30,
    visible: isManager,
    render: (el, api) => nav.render(el, api),
  });

  /** the page's state in one line in the head: who is on the staff, what it costs, the wage room and the HQ */
  function headLine(v) {
    const filled = v.roles.filter((r) => r.hired.length).length;
    const people = v.roles.reduce((n, r) => n + r.hired.length, 0) + v.others.length;
    return h(
      "span",
      { class: "stf-meta" },
      h("b", null, `${filled}/${v.roles.length}`),
      ` ${t("Rollen besetzt", "roles filled")} · `,
      h("b", null, String(people)),
      ` ${people === 1 ? t("Person", "person") : t("Personen", "people")} · `,
      h("b", null, money(v.staffWages)),
      ` ${t("Löhne pro Woche", "wages a week")} · ${t("Spielraum Löhne", "wage room")} `,
      h("b", { class: v.wageRoom < 0 ? "stf-bad" : null }, money(v.wageRoom)),
      " · ",
      v.hq.tier ? `${t("HQ", "HQ")} ${v.hq.name} (${t("Stufe {n}", "level {n}", { n: v.hq.tier })})` : t("Kein HQ: höhere Stufen brauchen eins", "No HQ: higher tiers need one")
    );
  }

  function draw(root, v, api) {
    if (api && api.head) api.head({ sub: headLine(v) });
    const cards = v.roles.map((r) => {
      const top = r.hired.reduce((m, x) => (x.tier > (m ? m.tier : 0) ? x : m), null);
      const chip = r.max > 1 ? (r.hired.length ? `${r.hired.length} / ${r.max}` : null) : top ? t("Stufe {n}", "Tier {n}", { n: TIER[top.tier - 1] }) : null;
      const wage = r.hired.reduce((n, x) => n + x.wage, 0);
      const away = r.hired.map(busyText).filter(Boolean)[0];
      return h(
        "button",
        { class: ["stf-role", r.hired.length ? "on" : "free"], "data-focus-key": "stf/role/" + r.key, onclick: () => nav.open("role", { role: r.key }) },
        h("div", { class: "stf-role-h" }, ctx.icon(r.icon, 18), h("span", null, ctx.t(r.name)), chip ? h("em", null, chip) : h("em", { class: "free" }, t("Frei", "Open"))),
        r.hired.length
          ? [
              h("b", { class: "stf-role-n" }, r.hired.map((x) => x.name).join(", ")),
              h("span", { class: "stf-line" }, t("{money} pro Woche", "{money} a week", { money: money(wage) })),
              away ? h("span", { class: "stf-line stf-busy" }, away) : null,
              h("span", { class: "stf-effect" }, ctx.t(top.effect)),
            ]
          : [h("span", { class: "stf-line stf-clamp" }, ctx.t(r.summary)), h("span", { class: "stf-go" }, t("Stufen ansehen", "See the tiers"))]
      );
    });
    if (v.others.length) {
      cards.push(
        h(
          "button",
          { class: "stf-role on", "data-focus-key": "stf/role/others", onclick: () => nav.open("role", { role: "others" }) },
          h("div", { class: "stf-role-h" }, ctx.icon("users", 18), h("span", null, t("Weitere", "Others")), h("em", null, String(v.others.length))),
          h("span", { class: "stf-line stf-clamp" }, t("Aus einer älteren Staff-Mod: kosten Lohn, wirken hier nicht.", "From an older staff mod: they cost wages but have no effect here.")),
          h("span", { class: "stf-go" }, t("Ansehen", "View"))
        )
      );
    }
    root.append(h("div", { class: "stf-roles" }, cards));
  }

  // ------------------------------------------------------------------ one role

  function rolePage(body, v, key, api) {
    const r = v.roles.find((x) => x.key === key);
    if (!r) return notManager(body);
    const wage = r.hired.reduce((n, x) => n + x.wage, 0);
    if (api && api.head) {
      api.head({
        sub: r.max > 1
          ? t("{a} von {b} Plätzen besetzt · {money} pro Woche", "{a} of {b} places taken · {money} a week", { a: r.hired.length, b: r.max, money: money(wage) })
          : r.hired.length
            ? t("Besetzt · {money} pro Woche", "Filled · {money} a week", { money: money(wage) })
            : t("Frei · eine Person", "Open · one person"),
      });
    }

    // left: what the role does, who works there, its settings
    const left = h(
      "div",
      { class: "stf-card" },
      h("div", { class: "stf-card-h" }, ctx.icon(r.icon, 18), h("b", null, ctx.t(r.name)), h("small", null, r.max > 1 ? t("Bis zu {n} Personen", "Up to {n} people", { n: r.max }) : t("Eine Person", "One person"))),
      h("p", { class: "stf-text" }, ctx.t(r.summary)),
      h("div", { class: "stf-sec" }, r.max > 1 ? t("Angestellt", "Employed") : t("Aktuell", "Current"))
    );
    if (!r.hired.length) left.append(h("p", { class: "stf-line" }, t("Niemand. Wähle rechts eine Stufe.", "Nobody. Pick a tier on the right.")));
    else
      left.append(
        h(
          "div",
          { class: "stf-rows" },
          r.hired.map((m) => {
            const next = r.max > 1 && m.tier < 3 ? r.tiers[m.tier] : null;
            const away = busyText(m);
            return h(
              "div",
              { class: "stf-member" },
              h("span", { class: "stf-tier num" }, TIER[m.tier - 1]),
              h("div", { class: "stf-member-text" }, h("b", null, m.name), h("span", null, ctx.t(m.effect)), valuesText(m) ? h("span", null, valuesText(m)) : null, h("span", null, `${contract(m)} · `, h("span", { class: m.asked || m.opinion <= -10 ? "stf-bad" : null }, opinionWord(m))), away ? h("span", { class: "stf-busy" }, away) : null),
              h("span", { class: "stf-wage num" }, money(m.wage)),
              next
                ? kit.button(next.locked ? t("Stufe {n}: HQ fehlt", "Tier {n}: no HQ", { n: TIER[next.tier - 1] }) : t("Auf Stufe {n}", "To tier {n}", { n: TIER[next.tier - 1] }), {
                    small: true,
                    key: "stf/up/" + m.id,
                    disabled: busy || next.locked,
                    onClick: () => hire(r, next, m.id),
                  })
                : null,
              m.ready
                ? m.values.filter((x) => x.value < x.max).map((x) => kit.button("+1 " + ctx.t(x.name), { small: true, kind: "primary", key: `stf/train/${m.id}/${x.i}`, disabled: busy, onClick: () => run("train", { id: m.id, value: x.i }, () => t("{name} hat dazugelernt", "{name} has learned something", { name: m.name })) }))
                : null,
              m.left === 1 && !v.autoRenew
                ? kit.button(t("Verlängern", "Renew"), { small: true, key: "stf/renew/" + m.id, disabled: busy, onClick: () => renew(m) })
                : null,
              kit.button(t("Entlassen", "Let go"), { small: true, kind: "ghost", key: "stf/fire/" + m.id, disabled: busy || !!m.busy, onClick: () => fire(m) })
            );
          })
        )
      );
    // (as in the menu inside Rocket League: contracts could only be renewed there)
    if (r.hired.some((m) => m.left != null))
      left.append(
        kit.field({
          label: t("Von selbst verlängern", "Renew automatically"),
          text: t("Gilt für alle Mitarbeiter", "Counts for all staff"),
          control: kit.toggle({ value: v.autoRenew, key: "stf/autorenew", disabled: busy, onChange: () => run("autoRenew", { on: !v.autoRenew }, () => t("Gespeichert", "Saved")) }),
        })
      );

    if (r.hired.some((m) => m.values.length))
      left.append(
        kit.field({
          label: t("Lernt von selbst", "Learns by himself"),
          text: t("Gilt für alle Mitarbeiter. Aus: Du wählst, was sie lernen", "Counts for all staff. Off: you choose what they learn"),
          control: kit.toggle({ value: v.autoPoints, key: "stf/autopoints", disabled: busy, onChange: () => run("autoPoints", { on: !v.autoPoints }, () => t("Gespeichert", "Saved")) }),
        })
      );
    if (dutyFields(v, r).length) left.append(h("div", { class: "stf-sec" }, t("Aufgaben", "Duties")), ...dutyFields(v, r));

    // right: the three tiers as rows
    const current = r.max === 1 && r.hired[0] ? r.hired[0].tier : 0;
    const full = r.max > 1 && r.hired.length >= r.max;
    const right = h(
      "div",
      { class: "stf-card" },
      h("div", { class: "stf-card-h" }, h("b", null, r.max > 1 ? t("Neu einstellen", "Hire") : t("Stufen", "Tiers")), h("small", null, v.hq.tier ? t("Dein HQ: {name}", "Your HQ: {name}", { name: v.hq.name }) : t("Noch kein HQ", "No HQ yet"))),
      h(
        "div",
        { class: "stf-rows" },
        r.tiers.map((x) => {
          const isNow = current === x.tier;
          const label = isNow
            ? t("Aktuelle Stufe", "Current tier")
            : x.locked
              ? t("Braucht HQ «{hq}»", 'Needs the "{hq}" HQ', { hq: x.needName })
              : full
                ? t("Alle Plätze besetzt", "All places taken")
                : current
                  ? x.tier > current
                    ? t("Aufsteigen", "Upgrade")
                    : t("Zurückstufen", "Downgrade")
                  : t("Einstellen", "Hire");
          return h(
            "div",
            { class: ["stf-tierrow", isNow && "now", x.locked && "locked"] },
            h("span", { class: "stf-tier num" }, TIER[x.tier - 1]),
            h(
              "div",
              { class: "stf-member-text" },
              h("b", null, ctx.t(x.effect)),
              h(
                "span",
                null,
                t("{wage} pro Woche", "{wage} a week", { wage: money(x.wage) }) +
                  (x.fee ? t(" · Handgeld {fee}", " · signing fee {fee}", { fee: money(x.fee) }) : "") +
                  (x.needHq ? ` · ${t("HQ {name}", "HQ {name}", { name: x.needName })}` : ` · ${t("ohne HQ", "no HQ")}`)
              )
            ),
            kit.button(label, { small: true, kind: isNow ? "ghost" : "", key: `stf/hire/${r.key}/${x.tier}`, disabled: busy || isNow || x.locked || full, onClick: () => hire(r, x) })
          );
        })
      )
    );
    body.append(h("div", { class: "stf-cols" }, left, right));
  }

  /** "Efficiency 5 of 8 · Eye for talent 4 of 8 · knows Europe" */
  function valuesText(m) {
    const out = (m.values || []).map((x) => t("{name} {n} von {max}", "{name} {n} of {max}", { name: ctx.t(x.name), n: x.value, max: x.max }));
    if (m.spec) out.push(specText(m.spec));
    return out.join(" · ");
  }
  const specText = (spec) => (cache && cache.styles.some((s) => s.key === spec) ? t("Fachgebiet {name}", "speciality {name}", { name: word("playstyleName", spec) }) : t("kennt {name}", "knows {name}", { name: word("regionName", spec) }));

  /** choices as a drop-down: what is picked, what there is */
  const pickOne = (key, value, items, set) => h("select", { class: "stf-select", "data-focus-key": key, disabled: busy ? true : null, onchange: (e) => set(e.target.value) }, items.map(([id, label]) => h("option", { value: id, selected: id === value ? true : null }, label)));
  const duty = (p) => run("duties", p, () => t("Gespeichert", "Saved"));

  /** what this role does by itself, as fields; nothing while nobody has the job */
  function dutyFields(v, r) {
    const m = r.hired[0];
    if (!m) return [];
    const onoff = (key, label, text, value, set) => kit.field({ label, text, control: kit.toggle({ value, key, disabled: busy, onChange: set }) });
    if (r.key === "assistant_coach") {
      const learn = (v.kickoffs || []).filter((k) => !k.learned);
      return [
        onoff("stf/auto", t("Auto-Training", "Auto training"), t("Trainiert, sobald die Pause von {n} Tagen vorbei ist.", "Trains as soon as the {n}-day break is over.", { n: v.cooldown }), v.autoTrain, () =>
          run("autoTrain", { autoTrain: !v.autoTrain }, () => (v.autoTrain ? t("Auto-Training aus", "Auto training off") : t("Auto-Training an", "Auto training on")))),
        m.tier >= 2
          ? onoff("stf/fill", t("Leere Plätze füllen", "Fill empty slots"), t("Er stellt die Trainingsgruppe selbst zusammen.", "He picks the training group himself."), v.autoFill, () => run("autoTrain", { autoFill: !v.autoFill }, () => t("Gespeichert", "Saved")))
          : h("p", { class: "stf-line" }, t("Ab Stufe II stellt er die Trainingsgruppe selbst zusammen.", "From tier II he picks the training group himself.")),
        m.tier >= 3 && v.autoFill
          ? kit.field({ label: t("Wer trainiert", "Who trains"), text: t("Wen er in die leeren Plätze setzt.", "Whom he puts into the empty places."), control: pickOne("stf/mode", v.trainMode, [["varied", t("Alle mit viel Potenzial", "Everybody with potential")], ["repeat", t("Nur der mit am meisten", "Only the one with the most")], ["random", t("Zufällig", "At random")]], (x) => duty({ trainMode: x })) })
          : null,
        !v.kickoffs
          ? null
          : m.tier < 3
            ? h("p", { class: "stf-line" }, t("Ab Stufe III bringt er dem Team neue Kickoffs bei.", "From tier III he teaches the team new kickoffs."))
            : !learn.length
              ? h("p", { class: "stf-line" }, t("Das Team kann alle Kickoffs.", "The team knows every kickoff."))
              : kit.field({
                  label: t("Kickoff lernen", "Learn a kickoff"),
                  text: t("Kommt vor dem Training der Spieler, bis das Team ihn kann. Braucht Auto-Training.", "Comes before the players' training until the team knows it. Needs auto training."),
                  control: pickOne("stf/kick", v.kickoff || "", [["", t("Keinen", "None")], ...learn.map((k) => [k.id, `${word("kickStratName", k.id)} (${k.done}/${k.weeks})`])], (x) => duty({ kickoff: x || null })),
                }),
      ].filter(Boolean);
    }
    if (r.key === "playstyle_coach") {
      if (!v.stylesOn) return [h("p", { class: "stf-line" }, t("Spielstile gibt es nur mit dem Bot-System V2 oder V3 und den Community-Bots.", "Playstyles exist only with bot system V2 or V3 and the community bots."))];
      return [
        kit.pills({
          key: "stf/style",
          className: "stf-styles",
          value: v.styleFocus,
          items: v.styles.map((st) => ({ id: st.key, title: st.name })),
          onSelect: (id) => {
            if (busy || id === v.styleFocus) return;
            const st = v.styles.find((x) => x.key === id);
            run("styleFocus", { style: id }, () => t("Schwerpunkt: {name}", "Focus: {name}", { name: st ? st.name : id }));
          },
        }),
        h("p", { class: "stf-line" }, (v.styleCount === 1 ? t("Ein Spieler im Kader passt zu diesem Stil.", "One player in the squad matches this style.") : t("{n} Spieler im Kader passen zu diesem Stil.", "{n} players in the squad match this style.", { n: v.styleCount })) + (m.spec === v.styleFocus ? " " + t("Es ist sein Fachgebiet: etwas mehr Chance.", "It is his speciality: a little more chance.") : "")),
        // whom he teaches a new playstyle (plugin "playstyles")
        v.lesson !== undefined ? h("div", { class: "stf-sec" }, t("Neuer Spielstil", "New playstyle")) : null,
        v.lesson !== undefined ? h("p", { class: "stf-line" }, lessonText(v.lesson)) : null,
      ].filter(Boolean);
    }
    if (r.key === "media_trainer")
      return [
        kit.field({
          label: t("Medienangebote", "Media offers"),
          text: t("Er nimmt nur, was zu keinem Match und keinem Event passt, bei dem der Spieler fehlen würde.", "He only takes what costs the player no match and no event."),
          control: pickOne("stf/media", v.media, [["manual", t("Mache ich selbst", "I do it myself")], ["recommend", t("Per Mail empfehlen", "Recommend by mail")], ["accept", t("Bestes annehmen", "Take the best one")]], (x) => duty({ media: x })),
        }),
        v.media === "manual" ? null : onoff("stf/medianote", t("Auch melden, was nicht passt", "Also tell me what does not fit"), t("Mit dem Match oder Event, das im Weg steht.", "With the match or event in the way."), v.mediaNote, () => duty({ mediaNote: !v.mediaNote })),
      ].filter(Boolean);
    if (r.key === "financial_director")
      return [
        v.canFinance
          ? kit.field({
              label: t("Geld aufteilen", "Split the money"),
              text: v.financeLast ? t("Zuletzt am {date}: {a} → {b} für Transfers.", "Last on {date}: {a} → {b} for transfers.", { date: fmtDate(v.financeLast.date), a: money(v.financeLast.from), b: money(v.financeLast.to) }) : t("Zwischen Transfers und Löhnen, die Löhne bleiben immer gedeckt.", "Between transfers and wages; the wages always stay covered."),
              control: pickOne("stf/finance", v.finance, [["off", t("Mache ich selbst", "I do it myself")], ["shortfall", t("Nur wenn Löhne fehlen", "Only when wages are short")], ["transfers", t("Was übrig ist zu den Transfers", "What is left to transfers")], ["wages", t("Alles zu den Löhnen", "Everything to wages")]], (x) => duty({ finance: x })),
            })
          : null,
        onoff("stf/bills", t("Offene Rechnungen bezahlen", "Pay open bills"), t("Fehlt Geld für die Akademie, bezahlt er, sobald es da ist.", "When there is no money for the academy, he pays as soon as there is."), v.payBills, () => duty({ payBills: !v.payBills })),
      ].filter(Boolean);
    return [];
  }

  /** everything they do by themselves in one place */
  function dutiesPage(body, v) {
    const cards = ["assistant_coach", "playstyle_coach", "media_trainer", "financial_director"].map((key) => {
      const r = v.roles.find((x) => x.key === key);
      const m = r.hired[0];
      return h(
        "div",
        { class: "stf-card" },
        h("div", { class: "stf-card-h" }, ctx.icon(r.icon, 18), h("b", null, ctx.t(r.name)), m ? h("small", null, `${m.name} · ${t("Stufe {n}", "Tier {n}", { n: TIER[m.tier - 1] })}`) : null),
        m ? dutyFields(v, r) : [h("p", { class: "stf-line" }, t("Niemand hat diesen Job.", "Nobody has this job.")), h("div", null, kit.button(t("Einstellen", "Hire"), { small: true, key: "stf/to/" + key, onClick: () => nav.open("role", { role: key }) }))]
      );
    });
    cards.push(
      h(
        "div",
        { class: "stf-card" },
        h("div", { class: "stf-card-h" }, ctx.icon("users", 18), h("b", null, t("Alle Mitarbeiter", "All staff"))),
        kit.field({ label: t("Verträge von selbst verlängern", "Renew contracts by themselves"), text: t("Aus: Du verlängerst in der letzten Saison selbst.", "Off: you renew them yourself in the last season."), control: kit.toggle({ value: v.autoRenew, key: "stf/autorenew", disabled: busy, onChange: () => run("autoRenew", { on: !v.autoRenew }, () => t("Gespeichert", "Saved")) }) }),
        kit.field({ label: t("Lernen von selbst", "Learn by themselves"), text: t("Aus: Du wählst, was sie lernen.", "Off: you choose what they learn."), control: kit.toggle({ value: v.autoPoints, key: "stf/autopoints", disabled: busy, onChange: () => run("autoPoints", { on: !v.autoPoints }, () => t("Gespeichert", "Saved")) }) })
      )
    );
    body.append(h("div", { class: "stf-duties" }, cards));
  }

  /** the staff's mails: who wrote them, the list, the open one */
  function reportsPage(box) {
    const names = { contracts: t("Verträge und Schulung", "Contracts and training") };
    for (const r of (cache && cache.roles) || []) names[r.key] = ctx.t(r.name);
    const from = [...new Set(mails.map((m) => m.who))];
    if (whose !== "all" && !from.includes(whose)) whose = "all";
    const list = mails.filter((m) => whose === "all" || m.who === whose);
    const again = () =>
      ctx.dom.keepFocus(box, () => {
        box.textContent = "";
        reportsPage(box);
      });
    if (!mails.length) return void box.append(kit.empty({ size: "inline", text: { de: "Noch keine Berichte. Scouts, Datenanalyst, Trainer und die anderen schreiben dir hierher.", en: "No reports yet. Scouts, the data analyst, coaches and the others write to you here." } }));
    const m = list.find((x) => x.id === open) || list[0];
    box.append(
      kit.pills({ key: "stf/whose", className: "stf-styles", value: whose, items: [{ id: "all", title: `${t("Alle", "All")} · ${mails.length}` }, ...from.map((id) => ({ id, title: `${names[id] || id} · ${mails.filter((x) => x.who === id).length}` }))], onSelect: (id) => ((whose = id), again()) }),
      h(
        "div",
        { class: "stf-cols" },
        h("div", { class: "stf-card" }, h("div", { class: "stf-rows" }, list.map((x) => h("button", { class: ["stf-mail", x === m && "on"], "data-focus-key": "stf/mail/" + x.id, onclick: () => ((open = x.id), again()) }, h("b", null, x.title), h("span", null, `${names[x.who] || x.who} · ${fmtDate(x.date)}`))))),
        h("div", { class: "stf-card" }, h("div", { class: "stf-card-h" }, h("b", null, m.title)), h("p", { class: "stf-line" }, `${names[m.who] || m.who} · ${fmtDate(m.date)}`), h("p", { class: "stf-body" }, m.body))
      )
    );
  }

  function othersPage(body, v, api) {
    if (api && api.head) api.head({ sub: t("Rollen, die dieses Plugin nicht kennt", "Roles this plugin does not know") });
    body.append(
      h(
        "div",
        { class: "stf-cols one" },
        h(
          "div",
          { class: "stf-card" },
          h("p", { class: "stf-text" }, t("Diese Leute stammen aus einer älteren Staff-Mod. Sie kosten Lohn, haben hier aber keine Wirkung.", "These people come from an older staff mod. They cost wages but have no effect here.")),
          v.others.length
            ? h(
                "div",
                { class: "stf-rows" },
                v.others.map((m) =>
                  h(
                    "div",
                    { class: "stf-member" },
                    h("div", { class: "stf-member-text" }, h("b", null, m.name), h("span", null, m.role)),
                    h("span", { class: "stf-wage num" }, money(m.wage)),
                    kit.button(t("Entlassen", "Let go"), { small: true, kind: "ghost", key: "stf/fire/" + m.id, disabled: busy, onClick: () => fire(m) })
                  )
                )
              )
            : h("p", { class: "stf-line" }, t("Niemand mehr.", "Nobody left."))
        )
      )
    );
  }

  function busyText(m) {
    if (m.busy === "job") return m.watching ? t("Beobachtet {name} bis {date}", "Watching {name} until {date}", { name: m.watching, date: fmtDate(m.until) }) : t("Unterwegs bis {date}", "Away until {date}", { date: fmtDate(m.until) });
    if (m.busy === "reserved") return t("Talentsuche bis {date}", "Talent search until {date}", { date: fmtDate(m.until) });
    return null;
  }

  /** a free place: who of this month's people, and for how long? */
  async function hireSomebody(role, tier) {
    const c = await ctx.ui.choice({
      title: t("{role}, Stufe {n}", "{role}, tier {n}", { role: ctx.t(role.name), n: TIER[tier.tier - 1] }),
      text: tier.fee ? t("Handgeld {money}", "Signing fee {money}", { money: money(tier.fee) }) : "",
      options: [...tier.people.map((x) => ({ label: x.name, tag: t("{money} pro Woche", "{money} a week", { money: money(x.wage) }), hint: [valuesText(x), x.back ? t("war schon bei dir", "worked for you before") : ""].filter(Boolean).join(" · "), value: x })), { label: t("Abbrechen", "Cancel"), value: null }],
    });
    if (!c) return;
    const s = cache.seasons;
    const years = await ctx.ui.choice({
      title: t("{name}: wie lange?", "{name}: for how long?", { name: c.name }),
      text: t("Der Lohn bleibt gleich, solange der Vertrag läuft.", "The wage stays the same as long as the contract runs."),
      options: Array.from({ length: s.max - s.min + 1 }, (_, i) => s.min + i).map((n) => ({ label: n === 1 ? t("1 Saison", "1 season") : t("{n} Saisons", "{n} seasons", { n }), value: n, first: n === s.default })),
    });
    if (years) run("hire", { role: role.key, tier: tier.tier, candidate: c.i, name: c.name, seasons: years }, (r) => t("{name} arbeitet jetzt für dich", "{name} works for you now", { name: r.name }));
  }
  function hire(role, tier, memberId) {
    if (memberId == null && role.hired.length < role.max && (tier.people || []).length) return void hireSomebody(role, tier);
    const fee = tier.fee ? t(" · Handgeld {money}", " · signing fee {money}", { money: money(tier.fee) }) : "";
    run("hire", { role: role.key, tier: tier.tier, memberId }, (r) => t("{name} arbeitet jetzt auf Stufe {n}{fee}", "{name} now works at tier {n}{fee}", { name: r.name, n: TIER[tier.tier - 1], fee: r.fee ? fee : "" }));
  }
  /** letting someone go asks first in the menu's own dialog, like on the player's own staff page */
  async function fire(m) {
    if (busy) return;
    const ok = await kit.confirm({
      title: t("{name} entlassen?", "Let {name} go?", { name: m.name }),
      text: t("{name} verlässt den Club sofort.", "{name} leaves the club straight away.", { name: m.name }),
      yes: { de: "Entlassen", en: "Let go" },
      danger: true,
    });
    if (ok) run("fire", { id: m.id }, () => t("{name} wurde entlassen", "{name} was let go", { name: m.name }));
  }

  function money(v) {
    return ctx.ui.money(v || 0);
  }
  function fmtDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
    if (!m) return iso || "";
    const lang = typeof RLC !== "undefined" && RLC.i18n ? RLC.i18n.language : "en";
    try {
      return new Intl.DateTimeFormat(lang === "de" ? "de-CH" : lang === "en" ? "en-GB" : lang, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])));
    } catch (e) {
      return iso.slice(0, 10);
    }
  }

  ctx.ui.addStyle(CSS);
  // the menu inside Rocket League draws the staff its own way
  if (typeof RLC !== "undefined") RLC.staff = { view: () => ctx.invoke("view"), reports: () => ctx.invoke("reports"), invoke: (name, payload) => ctx.invoke(name, payload), busy: busyText, lesson: lessonText, opinion: opinionWord };
};

// the role cards are built like the player's own staff page (.ps-role in plugin player-staff)
const CSS = `
.stf-meta b { color: var(--rlc-text); font-family: var(--rlc-font-num); font-weight: 700; }
.stf-meta b.stf-bad, .stf-member-text span.stf-bad { color: var(--rlc-bad); }

.stf-roles { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 18px; }
.stf-role, .stf-card { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 20px 22px 18px; border-radius: 22px;
  background: linear-gradient(180deg, rgba(22,25,33,.86), rgba(14,16,22,.86)); border: 1px solid rgba(255,255,255,.08);
  box-shadow: 0 18px 40px rgba(0,0,0,.25); color: var(--rlc-text); text-align: left; font: inherit; }
.stf-role { cursor: pointer; min-height: clamp(190px, 27vh, 260px); align-items: stretch; justify-content: flex-start; transition: border-color var(--rlc-speed), background var(--rlc-speed); }
.stf-role > * { align-self: stretch; width: auto; }
.stf-role:hover, .stf-role:focus-visible, .stf-role.gp-focus { border-color: rgba(240,199,104,.55); }
.stf-role.free .stf-role-name, .stf-role.free h3 { color: var(--rlc-text-dim); } /* an open role is the same card as a filled one, like the player's own staff */
.stf-role-h, .stf-card-h { display: flex; align-items: center; gap: 10px; margin-bottom: 6px; color: var(--rlc-text-dim); font-size: 14px; font-weight: 650; min-width: 0; }
.stf-role-h > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.stf-role-h .rlc-icon, .stf-card-h .rlc-icon { color: var(--rlc-gold); flex: none; }
.stf-role-h em { margin-left: auto; flex: none; font-style: normal; padding: 3px 10px; border-radius: 999px; background: rgba(240,199,104,.12); color: var(--rlc-gold); font-size: 11.5px; font-weight: 700; letter-spacing: .04em; }
.stf-role-h em.free { background: rgba(255,255,255,.06); color: var(--rlc-text-faint); }
.stf-role-n { font-size: 20px; font-weight: 800; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.stf-line { display: block; color: var(--rlc-text-dim); font-size: 13.5px; line-height: 1.45; margin: 2px 0; }
.stf-clamp { overflow: hidden; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; }
.stf-busy { color: var(--rlc-gold) !important; }
.stf-effect { margin-top: auto; padding-top: 8px; border-top: 1px solid var(--rlc-line); color: var(--rlc-text); font-size: 13px; line-height: 1.4; }
.stf-go { margin-top: auto; color: var(--rlc-gold); font-size: 14px; font-weight: 650; }

.stf-top { display: flex; gap: 10px; margin-bottom: 16px; }
.stf-duties { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 520px), 1fr)); gap: 18px; align-items: start; }
.stf-select { max-width: 280px; height: 36px; padding: 0 10px; border-radius: 9px; border: 1px solid rgba(255,255,255,.16); background: rgba(255,255,255,.07); color: inherit; font: inherit; font-size: 14px; }
.stf-select option { background: #15181f; color: #e9edf3; }
.stf-mail { flex: none; display: grid; gap: 3px; width: 100%; padding: 11px 12px; border: 0; border-top: 1px solid var(--rlc-line); border-radius: 10px; background: none; color: var(--rlc-text); font: inherit; text-align: left; }
.stf-mail:first-child { border-top-color: transparent; }
.stf-mail:hover, .stf-mail:focus-visible, .stf-mail.gp-focus { background: var(--rlc-gold-soft); }
.stf-mail.on { background: rgba(229,180,83,.12); box-shadow: inset 3px 0 0 var(--rlc-gold); }
.stf-mail b { font-size: 15px; font-weight: 650; }
.stf-mail span { color: var(--rlc-text-dim); font-size: 13px; }
.stf-body { margin: 6px 0; white-space: pre-line; font-size: 15px; line-height: 1.55; max-height: calc(100vh - 480px); overflow: auto; }
.stf-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 22px; align-items: start; }
.stf-cols.one { grid-template-columns: minmax(0, 820px); }
.stf-card { cursor: default; }
.stf-card-h b { color: var(--rlc-text); font-size: 19px; }
.stf-card-h small { margin-left: auto; color: var(--rlc-text-faint); font-size: 13px; font-weight: 500; }
.stf-text { margin: 0 0 4px; color: var(--rlc-text-dim); font-size: 14.5px; line-height: 1.5; }
.stf-sec { margin: 14px 0 2px; color: var(--rlc-text-dim); font-size: 12.5px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; }
.stf-card .rlc-row { padding: 10px 0; }
.stf-card .rlc-pills { margin: 6px 0 4px; align-self: flex-start; }

.stf-rows { display: flex; flex-direction: column; max-height: calc(100vh - 560px); min-height: 0; overflow: auto; }
.stf-rows::-webkit-scrollbar { width: 8px; }
.stf-rows::-webkit-scrollbar-thumb { background: rgba(255,255,255,.1); border-radius: 4px; }
.stf-member, .stf-tierrow { display: flex; align-items: center; gap: 14px; padding: 12px 0; border-top: 1px solid var(--rlc-line); }
.stf-member:first-child, .stf-tierrow:first-child { border-top: 0; }
.stf-tier { flex: none; min-width: 34px; height: 24px; display: inline-grid; place-items: center; border-radius: 999px; border: 1px solid rgba(229,180,83,.55); color: var(--rlc-gold-2); font-size: 12px; font-weight: 750; }
.stf-member-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; text-align: left; }
.stf-member-text b { font-weight: 650; font-size: 15px; }
.stf-member-text span { color: var(--rlc-text-dim); font-size: 13px; }
.stf-wage { color: var(--rlc-text-dim); font-size: 14px; min-width: 76px; text-align: right; }
.stf-tierrow.now { box-shadow: inset 3px 0 0 var(--rlc-gold); padding-left: 14px; background: rgba(229,180,83,.06); border-radius: 10px; }
.stf-tierrow.locked .stf-member-text { opacity: .6; }
@media (max-width: 1500px) { .stf-roles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (max-width: 1300px) { .stf-roles { grid-template-columns: repeat(3, minmax(0, 1fr)); } .stf-cols { grid-template-columns: 1fr; } }
`;
