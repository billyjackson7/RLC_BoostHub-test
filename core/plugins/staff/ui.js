"use strict";

/**
 * Staff (window): Team › Staff. Built like the player's own staff page (plugin player-staff), so both feel like
 * one system:
 *  - Home: the staff in one line in the page head (who is on it, wages, wage room, HQ), one even card per role.
 *  - One page per role (kit.subpages): who works there, XP training, contracts, renewal and letting go (left),
 *    the three tiers with candidates (right), and for the assistant coach / playstyle coach their settings.
 * Manager careers only: the tab hides itself in player careers.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const t = (de, en, vars) => ctx.t({ de, en }, vars);
  const TAB = "staff.overview";

  const TIER_ORDER = ["bad", "mid", "best"];
  const TIER_ROMAN = { bad: "I", mid: "II", best: "III" };
  const TIER_IDX = { bad: 1, mid: 2, best: 3 };
  const XP_BAR_SIZES = { bad: 100, mid: 150, best: 200 };
  const XP_TIER_CAPS = { bad: 8, mid: 14, best: 20 };

  const ROLE_ICONS = {
    scout: "search",
    mental_coach: "pulse",
    media_trainer: "chat",
    assistant_coach: "dumbbell",
    engineer: "settings",
    physio: "check",
    youth_coach: "users",
    playstyle_coach: "target",
    loan_manager: "swap",
    financial_director: "chart",
    data_analyst: "chart",
  };

  const ATTR_TITLES = {
    efficiency: { de: "Effizienz", en: "Efficiency" },
    eye_for_talent: { de: "Talentauge", en: "Eye for Talent" },
    composure: { de: "Fassung", en: "Composure" },
    marketing: { de: "Marketing", en: "Marketing" },
    training: { de: "Training", en: "Training" },
    cost_control: { de: "Kostenkontrolle", en: "Cost Control" },
    treatment: { de: "Behandlung", en: "Treatment" },
    teaching: { de: "Unterrichten", en: "Teaching" },
    tactics: { de: "Taktik", en: "Tactics" },
    mentoring: { de: "Mentoring", en: "Mentoring" },
    negotiation: { de: "Verhandlung", en: "Negotiation" },
  };

  const REGION_LABELS = {
    eu: "EU", na: "NA", sam: "SAM", oce: "OCE", mena: "MENA", apac: "APAC", ssa: "SSA",
  };

  ctx.i18n.add({
    de: { "staff.section.difficulty": "Schwierigkeit", "staff.section.costs": "Kosten", "staff.section.reports": "Berichte" },
    en: { "staff.section.difficulty": "Difficulty", "staff.section.costs": "Costs", "staff.section.reports": "Reports" },
  });

  const isManager = () => {
    const s = ctx.game.snapshot();
    return !!(s && s.career && Array.isArray(s.career.teams) && s.career.mode !== "player");
  };

  const money = (v) => ctx.ui.money(v, { full: true });
  const tierRoman = (tier) => TIER_ROMAN[tier] || ["I", "II", "III"][(Number(tier) || 1) - 1] || "I";
  const tierNum = (tier) => TIER_IDX[tier] || (Number(tier) || 1);
  const roleIcon = (r) => r.icon || ROLE_ICONS[r.key] || "users";
  const effText = (eff) => {
    if (!eff) return "";
    if (typeof eff === "string") return eff;
    if (eff.de || eff.en) return ctx.t(eff);
    if (eff.desc) return ctx.t(eff.desc);
    return "";
  };
  const attrTitle = (key) => (ATTR_TITLES[key] ? ctx.t(ATTR_TITLES[key]) : key);
  const attributeLine = (attrs) =>
    Object.entries(attrs || {})
      .filter(([, v]) => Number.isFinite(Number(v)))
      .map(([k, v]) => `${attrTitle(k)} ${v}`)
      .join(" · ");
  const busyText = (m) => {
    if (!m || !m.busy) return "";
    if (m.busy === "job") {
      return m.watching
        ? t("Beobachtet {name}", "Watching {name}", { name: m.watching })
        : t("Auf Scouting-Auftrag", "On a scouting job");
    }
    if (m.busy === "reserved") {
      return m.until
        ? t("Akademie-Suche bis {date}", "Academy search until {date}", { date: m.until })
        : t("Akademie-Suche", "Academy search");
    }
    return "";
  };
  const contractText = (m) => {
    if (m.contractSeasons == null) return t("Unbefristet", "Open-ended");
    return m.contractSeasons === 1
      ? t("Vertrag: 1 Saison", "Contract: 1 season")
      : t("Vertrag: {n} Saisons", "Contract: {n} seasons", { n: m.contractSeasons });
  };

  let cache = null;
  let busy = false;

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

  async function hire(r, tierObj, memberId, candidate) {
    const payload = { role: r.key, tier: tierObj.tier };
    if (memberId != null) payload.memberId = memberId;
    if (candidate) {
      payload.candidate = candidate.i;
      payload.name = candidate.name;
    }
    const cost = candidate ? candidate.wage : tierObj.wage;
    const fee = tierObj.fee || 0;
    const label = candidate ? candidate.name : ctx.t(r.name);
    const ok = await kit.confirm({
      title: memberId != null
        ? t("{name} auf Stufe {t}?", "{name} to tier {t}?", { name: label, t: tierRoman(tierObj.tier) })
        : t("{name} einstellen?", "Hire {name}?", { name: label }),
      text: fee > 0
        ? t("{wage} pro Woche · Handgeld {fee}", "{wage} a week · signing fee {fee}", { wage: money(cost), fee: money(fee) })
        : t("{wage} pro Woche", "{wage} a week", { wage: money(cost) }),
      yes: { de: memberId != null ? "Befördern" : "Einstellen", en: memberId != null ? "Promote" : "Hire" },
    });
    if (ok) run("hire", payload, (res) => t("{name} eingestellt", "{name} hired", { name: res.name || label }));
  }

  async function fire(m) {
    const pay = Number(m.severance) || 0;
    const ok = await kit.confirm({
      title: t("{name} entlassen?", "Let {name} go?", { name: m.name }),
      text: pay > 0
        ? t("Abfindung: {money}. Diese Person verlässt den Club.", "Severance pay: {money}. This person leaves the club.", { money: money(pay) })
        : t("Diese Person verlässt den Club.", "This person leaves the club."),
      yes: { de: "Entlassen", en: "Let go" },
      danger: true,
    });
    if (ok) run("fire", { id: m.id }, () => t("{name} entlassen", "{name} let go", { name: m.name }));
  }

  async function renew(m) {
    const s = (cache && cache.seasons) || { min: 1, max: 5 };
    const list = Array.from({ length: s.max - s.min + 1 }, (_, i) => s.min + i);
    const years = await ctx.ui.choice({
      title: t("{name}: neuer Vertrag", "{name}: new contract", { name: m.name }),
      text: t("{money} pro Woche. So lange bleibt der Lohn gleich.", "{money} a week. The wage stays the same that long.", { money: money(m.wage) }),
      options: list.map((n) => ({ label: n === 1 ? t("1 Saison", "1 season") : t("{n} Saisons", "{n} seasons", { n }), value: n })),
    });
    if (years) run("renew", { id: m.id, seasons: years }, () => t("Verlängert", "Renewed"));
  }

  // ------------------------------------------------------------------ pages

  const loading = (body) => body.append(kit.empty({ size: "inline", text: { de: "Lädt …", en: "Loading …" } }));
  const notManager = (body) => body.append(kit.empty({ size: "inline", text: { de: "Nur in einer Manager-Karriere.", en: "Only in a manager career." } }));

  const nav = kit.subpages({
    tab: TAB,
    home(body, _nav, api) {
      const root = h("div", { class: "stf-root" });
      body.append(root);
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
      role: {
        title: (p) => {
          if (p.role === "others") return t("Weitere", "Others");
          const r = cache && cache.roles.find((x) => x.key === p.role);
          return r ? ctx.t(r.name) : t("Staff", "Staff");
        },
        render(body, p, _nav, api) {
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
      const top = r.hired.reduce((m, x) => (tierNum(x.tier) > (m ? tierNum(m.tier) : 0) ? x : m), null);
      const chip = r.max > 1 ? (r.hired.length ? `${r.hired.length} / ${r.max}` : null) : top ? t("Stufe {n}", "Tier {n}", { n: tierRoman(top.tier) }) : null;
      const wage = r.hired.reduce((n, x) => n + x.wage, 0);
      const away = r.hired.map(busyText).filter(Boolean)[0];
      const readyPts = r.hired.reduce((n, x) => n + (Number(x.xpPoints) || 0), 0);
      return h(
        "button",
        { class: ["stf-role", r.hired.length ? "on" : "free"], "data-focus-key": "stf/role/" + r.key, onclick: () => nav.open("role", { role: r.key }) },
        h("div", { class: "stf-role-h" }, ctx.icon(roleIcon(r), 18), h("span", null, ctx.t(r.name)), chip ? h("em", null, chip) : h("em", { class: "free" }, t("Frei", "Open"))),
        r.hired.length
          ? [
              h("b", { class: "stf-role-n" }, r.hired.map((x) => x.name).join(", ")),
              h("span", { class: "stf-line" }, t("{money} pro Woche", "{money} a week", { money: money(wage) })),
              readyPts > 0 ? h("span", { class: "stf-line stf-busy" }, t("{n} Trainingspunkt(e) bereit", "{n} training point(s) ready", { n: readyPts })) : null,
              away ? h("span", { class: "stf-line stf-busy" }, away) : null,
              h("span", { class: "stf-effect" }, effText(top.effect)),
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

    // left: what the role does, who works there, XP training, contracts, settings
    const left = h(
      "div",
      { class: "stf-card" },
      h("div", { class: "stf-card-h" }, ctx.icon(roleIcon(r), 18), h("b", null, ctx.t(r.name)), h("small", null, r.max > 1 ? t("Bis zu {n} Personen", "Up to {n} people", { n: r.max }) : t("Eine Person", "One person"))),
      h("p", { class: "stf-text" }, ctx.t(r.summary)),
      h("div", { class: "stf-sec" }, r.max > 1 ? t("Angestellt", "Employed") : t("Aktuell", "Current"))
    );

    if (!r.hired.length) {
      left.append(h("p", { class: "stf-line" }, t("Niemand. Wähle rechts eine Stufe.", "Nobody. Pick a tier on the right.")));
    } else {
      const scoutById = new Map((v.scouts || []).map((s) => [String(s.id), s]));
      left.append(
        h(
          "div",
          { class: "stf-rows" },
          r.hired.map((m) => {
            const mTierIdx = tierNum(m.tier);
            const nextTierObj = r.max > 1 && mTierIdx < 3 ? r.tiers[mTierIdx] : null;
            const away = busyText(m);
            const attrs = m.attributes && typeof m.attributes === "object" ? m.attributes : {};
            const attrKeys = Object.keys(attrs);
            const barSize = XP_BAR_SIZES[m.tier] || 100;
            const cap = XP_TIER_CAPS[m.tier] || 8;
            const xp = Number(m.xp) || 0;
            const pts = Number(m.xpPoints) || 0;
            const scoutInfo = key === "scout" ? scoutById.get(String(m.id)) : null;
            const specRegion = scoutInfo && scoutInfo.specialismRegion ? REGION_LABELS[scoutInfo.specialismRegion] || scoutInfo.specialismRegion.toUpperCase() : null;

            const block = h(
              "div",
              { class: "stf-member-wrap" },
              h(
                "div",
                { class: "stf-member" },
                h("span", { class: "stf-tier num" }, tierRoman(m.tier)),
                h(
                  "div",
                  { class: "stf-member-text" },
                  h("b", null, m.name),
                  h("span", null, effText(m.effect)),
                  h("span", null, contractText(m) + (specRegion ? ` · ${t("Region", "Region")}: ${specRegion}` : "")),
                  attrKeys.length ? h("span", { class: "stf-attrs" }, attributeLine(attrs)) : null,
                  away ? h("span", { class: "stf-busy" }, away) : null
                ),
                h("span", { class: "stf-wage num" }, money(m.wage)),
                nextTierObj
                  ? kit.button(nextTierObj.locked ? t("Stufe {n}: HQ fehlt", "Tier {n}: no HQ", { n: tierRoman(nextTierObj.tier) }) : t("Auf Stufe {n}", "To tier {n}", { n: tierRoman(nextTierObj.tier) }), {
                      small: true,
                      key: "stf/up/" + m.id,
                      disabled: busy || nextTierObj.locked,
                      onClick: () => hire(r, nextTierObj, m.id),
                    })
                  : null,
                kit.button(t("Verlängern", "Renew"), { small: true, key: "stf/renew/" + m.id, disabled: busy, onClick: () => renew(m) }),
                kit.button(t("Entlassen", "Let go"), { small: true, kind: "ghost", key: "stf/fire/" + m.id, disabled: busy || !!m.busy, onClick: () => fire(m) })
              )
            );

            if (attrKeys.length) {
              const xpBox = h(
                "div",
                { class: "stf-xp-box" },
                h(
                  "div",
                  { class: "stf-xp-head" },
                  h("span", null, t("XP {a} / {b}", "XP {a} / {b}", { a: xp, b: barSize })),
                  pts > 0
                    ? kit.chip(t("{n} Punkt(e) bereit", "{n} point(s) ready", { n: pts }), "gold")
                    : kit.chip(t("Max {cap}", "Cap {cap}", { cap }), "")
                ),
                kit.progress(Math.min(1, xp / Math.max(1, barSize))),
                h(
                  "div",
                  { class: "stf-attr-rows" },
                  attrKeys.map((ak) => {
                    const val = Number(attrs[ak]) || 0;
                    const maxed = val >= cap;
                    return kit.row({
                      title: attrTitle(ak),
                      text: t("{v} / {cap}", "{v} / {cap}", { v: val, cap }),
                      right: kit.button(t("Train +1", "Train +1"), {
                        small: true,
                        kind: pts > 0 && !maxed ? "primary" : "",
                        key: `stf/train/${m.id}/${ak}`,
                        disabled: busy || pts <= 0 || maxed,
                        onClick: () => run("train", { id: m.id, attribute: ak }, (res) => t("{name}: {attr} auf {v}", "{name}: {attr} raised to {v}", { name: res.name || m.name, attr: attrTitle(res.attribute || ak), v: res.value })),
                      }),
                    });
                  })
                )
              );
              block.append(xpBox);
            }
            return block;
          })
        )
      );
    }

    if (r.hired.length) {
      left.append(
        kit.field({
          label: t("Von selbst verlängern", "Renew automatically"),
          text: t("Gilt für alle Mitarbeiter", "Counts for all staff"),
          control: kit.toggle({
            value: !!v.autoRenew,
            key: "stf/autorenew",
            disabled: busy,
            onChange: () => run("autoRenew", { autoRenew: !v.autoRenew }, () => t("Gespeichert", "Saved")),
          }),
        })
      );
    }

    if (key === "assistant_coach" && r.hired.length) {
      const tier = tierNum(r.hired[0].tier);
      left.append(
        h("div", { class: "stf-sec" }, t("Training", "Training")),
        kit.field({
          label: t("Auto-Training", "Auto training"),
          text: t("Trainiert, sobald die Pause von {n} Tagen vorbei ist.", "Trains as soon as the {n}-day break is over.", { n: v.cooldown }),
          control: kit.toggle({
            value: !!v.autoTrain,
            key: "stf/auto",
            disabled: busy,
            onChange: () => run("autoTrain", { autoTrain: !v.autoTrain }, () => (v.autoTrain ? t("Auto-Training aus", "Auto training off") : t("Auto-Training an", "Auto training on"))),
          }),
        }),
        tier >= 2
          ? kit.field({
              label: t("Leere Plätze füllen", "Fill empty slots"),
              text: t("Setzt Spieler mit dem meisten Potenzial ein.", "Puts in the players with the most potential."),
              control: kit.toggle({ value: !!v.autoFill, key: "stf/fill", disabled: busy, onChange: () => run("autoTrain", { autoFill: !v.autoFill }, () => t("Gespeichert", "Saved")) }),
            })
          : h("p", { class: "stf-line" }, t("Ab Stufe II stellt er die Trainingsgruppe selbst zusammen.", "From tier II he picks the training group himself."))
      );
    }

    if (key === "playstyle_coach") {
      left.append(
        h("div", { class: "stf-sec" }, t("Schwerpunkt", "Focus")),
        kit.pills({
          key: "stf/style",
          className: "stf-styles",
          value: v.styleFocus,
          items: (v.styles || []).map((st) => ({ id: st.key, title: st.name })),
          onSelect: (id) => {
            if (busy || id === v.styleFocus) return;
            const st = (v.styles || []).find((x) => x.key === id);
            run("styleFocus", { style: id }, () => t("Schwerpunkt: {name}", "Focus: {name}", { name: st ? st.name : id }));
          },
        }),
        h("p", { class: "stf-line" }, t("{n} Spieler im Kader passen zu diesem Stil.", "{n} players in the squad match this style.", { n: v.styleCount || 0 }))
      );
    }

    // right: the three tiers with their candidates
    const currentIdx = r.max === 1 && r.hired[0] ? tierNum(r.hired[0].tier) : 0;
    const full = r.max > 1 && r.hired.length >= r.max;
    const right = h(
      "div",
      { class: "stf-card" },
      h("div", { class: "stf-card-h" }, h("b", null, r.max > 1 ? t("Neu einstellen", "Hire") : t("Stufen", "Tiers")), h("small", null, v.hq.tier ? t("Dein HQ: {name}", "Your HQ: {name}", { name: v.hq.name }) : t("Noch kein HQ", "No HQ yet"))),
      h(
        "div",
        { class: "stf-rows" },
        r.tiers.map((x) => {
          const xIdx = tierNum(x.tier);
          const isNow = currentIdx === xIdx;
          const label = isNow
            ? t("Aktuelle Stufe", "Current tier")
            : x.locked
              ? t("Braucht HQ «{hq}»", 'Needs the "{hq}" HQ', { hq: x.needName })
              : full
                ? t("Alle Plätze besetzt", "All places taken")
                : currentIdx
                  ? xIdx > currentIdx
                    ? t("Aufsteigen", "Upgrade")
                    : t("Zurückstufen", "Downgrade")
                  : t("Einstellen", "Hire");
          const cands = Array.isArray(x.candidates) ? x.candidates : [];
          return h(
            "div",
            { class: ["stf-tier-wrap", isNow && "now", x.locked && "locked"] },
            h(
              "div",
              { class: "stf-tierrow" },
              h("span", { class: "stf-tier num" }, tierRoman(x.tier)),
              h(
                "div",
                { class: "stf-member-text" },
                h("b", null, effText(x.effect)),
                h(
                  "span",
                  null,
                  x.fee > 0
                    ? t("{wage} pro Woche · Handgeld {fee}", "{wage} a week · signing fee {fee}", { wage: money(x.wage), fee: money(x.fee) })
                    : t("{wage} pro Woche", "{wage} a week", { wage: money(x.wage) })
                )
              ),
              kit.button(label, {
                small: true,
                kind: !isNow && !x.locked && !full ? "primary" : "",
                key: `stf/tier/${r.key}/${x.tier}`,
                disabled: busy || isNow || x.locked || full,
                onClick: () => hire(r, x, r.max === 1 && r.hired[0] ? r.hired[0].id : null, null),
              })
            ),
            !x.locked && !full && cands.length
              ? h(
                  "div",
                  { class: "stf-cands" },
                  cands.map((c) =>
                    kit.row({
                      title: c.name,
                      text: t("{wage} pro Woche", "{wage} a week", { wage: money(c.wage) }),
                      right: kit.button(t("Einstellen", "Hire"), {
                        small: true,
                        key: `stf/cand/${r.key}/${x.tier}/${c.i}`,
                        disabled: busy || isNow,
                        onClick: () => hire(r, x, null, c),
                      }),
                    })
                  )
                )
              : null
          );
        })
      )
    );

    body.append(h("div", { class: "stf-cols" }, left, right));
  }

  function othersPage(body, v, api) {
    if (api && api.head) api.head({ sub: t("Aus einer älteren Staff-Mod: kosten Lohn, wirken hier nicht.", "From an older staff mod: they cost wages but have no effect here.") });
    const card = h(
      "div",
      { class: "stf-card" },
      h("div", { class: "stf-card-h" }, ctx.icon("users", 18), h("b", null, t("Weitere", "Others"))),
      v.others.length
        ? h(
            "div",
            { class: "stf-rows" },
            v.others.map((m) =>
              kit.row({
                title: m.name,
                text: `${m.role} · ${money(m.wage)}`,
                right: kit.button(t("Entlassen", "Let go"), { small: true, kind: "ghost", key: "stf/fire/" + m.id, disabled: busy, onClick: () => fire(m) }),
              })
            )
          )
        : kit.empty({ size: "inline", text: t("Keine weiteren Mitarbeiter.", "No other staff.") })
    );
    body.append(h("div", { class: "stf-cols one" }, card));
  }

  ctx.ui.addStyle(CSS);
  if (typeof RLC !== "undefined") RLC.staff = { view: () => ctx.invoke("view"), invoke: (name, payload) => ctx.invoke(name, payload), busy: busyText };
};

const CSS = `
.stf-meta b { color: var(--rlc-text); font-family: var(--rlc-font-num); font-weight: 700; }
.stf-meta b.stf-bad { color: var(--rlc-bad); }

.stf-roles { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 18px; }
.stf-role, .stf-card { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 20px 22px 18px; border-radius: 22px;
  background: linear-gradient(180deg, rgba(22,25,33,.86), rgba(14,16,22,.86)); border: 1px solid rgba(255,255,255,.08);
  box-shadow: 0 18px 40px rgba(0,0,0,.25); color: var(--rlc-text); text-align: left; font: inherit; }
.stf-role { cursor: pointer; min-height: clamp(190px, 27vh, 260px); align-items: stretch; justify-content: flex-start; transition: border-color var(--rlc-speed), background var(--rlc-speed); }
.stf-role > * { align-self: stretch; width: auto; }
.stf-role:hover, .stf-role:focus-visible, .stf-role.gp-focus { border-color: rgba(240,199,104,.55); }
.stf-role.free .stf-role-name, .stf-role.free h3 { color: var(--rlc-text-dim); }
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

.stf-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: 22px; align-items: start; }
.stf-cols.one { grid-template-columns: minmax(0, 820px); }
.stf-card { cursor: default; }
.stf-card-h b { color: var(--rlc-text); font-size: 19px; }
.stf-card-h small { margin-left: auto; color: var(--rlc-text-faint); font-size: 13px; font-weight: 500; }
.stf-text { margin: 0 0 4px; color: var(--rlc-text-dim); font-size: 14.5px; line-height: 1.5; }
.stf-sec { margin: 14px 0 2px; color: var(--rlc-text-dim); font-size: 12.5px; font-weight: 650; letter-spacing: .06em; text-transform: uppercase; }
.stf-card .rlc-row { padding: 8px 0; }
.stf-card .rlc-pills { margin: 6px 0 4px; align-self: flex-start; }

.stf-rows { display: flex; flex-direction: column; max-height: calc(100vh - 500px); min-height: 0; overflow: auto; }
.stf-rows::-webkit-scrollbar { width: 8px; }
.stf-rows::-webkit-scrollbar-thumb { background: rgba(255,255,255,.1); border-radius: 4px; }
.stf-member-wrap, .stf-tier-wrap { border-top: 1px solid var(--rlc-line); padding: 8px 0; }
.stf-member-wrap:first-child, .stf-tier-wrap:first-child { border-top: 0; }
.stf-member, .stf-tierrow { display: flex; align-items: center; gap: 12px; padding: 6px 0; flex-wrap: wrap; }
.stf-tier { flex: none; min-width: 34px; height: 24px; display: inline-grid; place-items: center; border-radius: 999px; border: 1px solid rgba(229,180,83,.55); color: var(--rlc-gold-2); font-size: 12px; font-weight: 750; }
.stf-member-text { flex: 1; min-width: 160px; display: flex; flex-direction: column; gap: 3px; text-align: left; }
.stf-member-text b { font-weight: 650; font-size: 15px; }
.stf-member-text span { color: var(--rlc-text-dim); font-size: 13px; }
.stf-wage { color: var(--rlc-text-dim); font-size: 14px; min-width: 76px; text-align: right; }
.stf-attrs { color: var(--rlc-text-faint); font-size: 11.5px; margin-top: 2px; display: block; }
.stf-xp-box { margin: 6px 0 4px 46px; padding: 10px 12px; border-radius: 12px; background: rgba(255,255,255,.03); border: 1px solid rgba(255,255,255,.06); display: flex; flex-direction: column; gap: 6px; }
.stf-xp-head { display: flex; align-items: center; justify-content: space-between; font-size: 12.5px; color: var(--rlc-text-dim); }
.stf-attr-rows { display: flex; flex-direction: column; gap: 2px; }
.stf-cands { margin: 4px 0 2px 46px; padding-top: 4px; border-top: 1px dashed rgba(255,255,255,.08); }
.stf-tier-wrap.now { box-shadow: inset 3px 0 0 var(--rlc-gold); padding-left: 14px; background: rgba(229,180,83,.06); border-radius: 10px; }
.stf-tier-wrap.locked .stf-member-text { opacity: .6; }
@media (max-width: 1500px) { .stf-roles { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
@media (max-width: 1300px) { .stf-roles { grid-template-columns: repeat(3, minmax(0, 1fr)); } .stf-cols { grid-template-columns: 1fr; } }
`;
