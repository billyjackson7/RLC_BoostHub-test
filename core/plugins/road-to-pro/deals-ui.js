"use strict";

/**
 * Invitations, trials and contract offers as a page shows them: what each menu needs to draw them is in road.deals, so the
 * hub's page (dealsView below) and the menu in Rocket League (ingame/ui/p-road.js) say the same and look alike. A menu
 * brings only its list, its panel and its buttons. The numbers come from scout-card.js and trial.js.
 */

module.exports = function dealsUi(ctx) {
  const road = ctx.road;
  const { h, L, t, X, kit, act, money, fmtNum, fmtDay, daysTo, inDays, snap, gameFn, note, empty, offerButton } = road;
  const T = (de, en, vars) => t(L(de, en), vars);
  const SVG = "http://www.w3.org/2000/svg";

  // ------------------------------------------------------------------ what is open

  const HOT_DAYS = 2;
  const KIND = { invite: L("Einladung zum Probetraining", "Trial invitation"), trial: L("Probetraining", "Trial"), offer: L("Vertragsangebot", "Contract offer") };

  /**
   * Everything that waits for an answer, in the order of the list. kind "other": an organisation, a partner, staying free:
   * no club of the save stands behind it. best: of several clubs the one that stands highest in the RLCS. hot: it ends soon.
   */
  function items(v) {
    const list = (v.scene?.board?.offers || []).map((o) => (o.id === "club" && v.offer ? { k: "oclub", kind: "offer", deal: v.offer, o } : { k: "o" + o.id, kind: "other", o }));
    if (v.trial) list.unshift({ k: "trial", kind: "trial", deal: v.trial });
    if (v.invite) list.unshift({ k: "invite", kind: "invite", deal: v.invite });
    for (const x of list) if (x.deal) x.card = x.deal.card || { clubId: x.deal.clubId, club: x.deal.club, region: "", ovr: x.deal.evalOvr || null, avg: null, starters: [], rlcs: null, power: null };
    return marked(list, (iso) => daysTo(iso, v.date));
  }
  /** the two marks of the list @param {any[]} list @param {(iso: string) => number | null} days */
  function marked(list, days) {
    const clubs = list.filter((x) => x.deal), ranked = clubs.filter((x) => x.card?.rlcs).sort((a, b) => a.card.rlcs[1] - b.card.rlcs[1]);
    for (const x of clubs) {
      const left = x.deal.expires != null ? days(x.deal.expires) : null;
      x.hot = x.kind !== "trial" && left != null && left >= 0 && left <= HOT_DAYS;
      x.best = clubs.length > 1 && ranked[0] === x;
    }
    return list;
  }

  const row = (x) => {
    if (!x.deal) return { title: X(x.o.name), sub: x.o.kind ? X(x.o.kind) : "", when: x.o.until ? `${fmtDay(x.o.until)}, ${inDays(daysTo(x.o.until))}` : "", ovr: "" };
    const now = x.deal.now;
    return {
      title: x.deal.club,
      sub: x.kind === "trial" && now ? (now.passed ? T("Bestanden", "Passed") : `${t(KIND.trial)} · ${T("{n} von 2 Siegen", "{n} of 2 wins", { n: now.wins })}`) : t(KIND[x.kind]),
      when: x.kind === "trial" ? T("bis {d}", "until {d}", { d: fmtDay(x.deal.expires) }) : inDays(daysTo(x.deal.expires)),
      ovr: x.card.ovr ? `${x.card.ovr} OVR` : "",
    };
  };
  const hotPill = () => h("em", { class: "rpd-pill amber" }, t(L("Endet <48 Std.", "Expiring <48h")));
  const bestPill = () => h("em", { class: "rpd-pill gold" }, t(L("RLCS-Bester", "Top RLCS club")));

  // ------------------------------------------------------------------ parts, the same in every menu

  const svg = (tag, attrs) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    return el;
  };
  /** the club's own picture; without one its initials */
  function crest(card) {
    const team = (snap().career?.teams || []).find?.((x) => x && x.id === card.clubId);
    let src = "";
    try {
      src = team?.logo ? String(gameFn("logoSrc")?.(team.logo) || "") : "";
    } catch {
      src = "";
    }
    const box = h("span", { class: "ig-crest rpd-crest" });
    const letters = () => h("b", null, String(card.club || "?").split(/\s+/).map((w) => w[0]).join("").slice(0, 3).toUpperCase());
    box.append(src ? h("img", { src, alt: "", draggable: "false", onerror: (e) => e.target.replaceWith(letters()) }) : letters());
    return box;
  }
  const head = (card, kicker, title, sub, side) => h("div", { class: "rpd-head" }, crest(card), h("div", { class: "rpd-head-t" }, h("small", null, kicker), h("b", null, title), sub ? h("span", { class: "num" }, sub) : null), side || null);

  /** an OVR as a ring; with a tip it can be selected, and the tip shows while it is */
  function gauge(value, title, tone, tip, key) {
    const C = 2 * Math.PI * 34, part = value ? Math.max(0, Math.min(1, value / 100)) : 0;
    const ring = svg("svg", { viewBox: "0 0 80 80", class: "rpd-ring", "aria-hidden": "true" });
    ring.append(svg("circle", { cx: 40, cy: 40, r: 34, class: "rpd-ring-b" }), svg("circle", { cx: 40, cy: 40, r: 34, class: "rpd-ring-v", "stroke-dasharray": `${(C * part).toFixed(1)} ${C.toFixed(1)}`, transform: "rotate(-90 40 40)" }));
    const body = [h("span", { class: "rpd-ring-box" }, ring, h("span", { class: "rpd-ring-n" }, h("b", { class: "num" }, value ? String(value) : "–"), h("small", null, "OVR"))), h("span", { class: "rpd-gauge-t" }, title)];
    return tip
      ? h("button", { class: ["rpd-gauge", tone], type: "button", "data-focus-key": key, "aria-label": `${title}: ${value || "–"}. ${tip}` }, body, h("span", { class: "rpd-tip", role: "tooltip" }, tip))
      : h("div", { class: ["rpd-gauge", tone] }, body);
  }
  /** why the clubs do not agree about you, with the public estimate to compare it to */
  function estimateTip() {
    const d = road.view?.desk, est = (String(d?.est || "").match(/\d+/g) || []).filter((x, i, all) => !i || x !== all[0]).join("–");
    if (d?.rated) return T("Jeder Verein schätzt dich selbst, nach Ranked, 6Mans und Cups.", "Every club makes its own estimate, from Ranked, 6Mans and cups.") + (est ? " " + T("Dein OVR: {n}.", "Your OVR: {n}.", { n: est }) : "");
    return T("Dein echter OVR bleibt geheim, bis du bei einem Verein unterschreibst. Bis dahin schätzt dich jeder Verein selbst, nach Ranked, 6Mans und Cups.", "Your true OVR stays hidden until you sign with a club. Until then every club makes its own estimate, from Ranked, 6Mans and cups.") + (est ? " " + T("Öffentlich geschätzt: {n}.", "Public estimate: {n}.", { n: est }) : "");
  }
  const gauges = (card, key) =>
    h("div", { class: "rpd-gauges" },
      gauge(card.ovr, T("Welchen OVR sie dir geben", "What OVR they think you are"), "gold", estimateTip(), key),
      gauge(card.avg, T("OVR der Startspieler im Schnitt", "Club Starter Avg OVR"), "steel"));
  const team = (card) =>
    card.starters.length
      ? h("div", { class: "rpd-team" }, h("small", null, T("Startspieler", "Active starters")), h("div", null, card.starters.map((p) => h("span", { class: p.name.length > 11 ? "long" : "" }, h("b", null, p.name), h("em", { class: "num" }, p.ovr ? String(p.ovr) : "–")))))
      : null;
  const tile = (label, place, region) => h("div", { class: "rpd-tile" }, h("small", null, label), place ? h("b", { class: "num" }, `#${fmtNum(place[0])} ${region}`, h("span", null, ` / #${fmtNum(place[1])} W`)) : h("b", { class: "none" }, T("Ohne Rang", "Unranked")));
  const tiles = (card) => h("div", { class: "rpd-tiles" }, tile(T("RLCS-Rang", "RLCS standing"), card.rlcs, card.region), tile(T("Rang nach OVR", "OVR power rank"), card.power, card.region));
  const strip = (left, right) => h("div", { class: "rpd-strip" }, h("span", null, left), right ? h("span", { class: "rpd-no" }, right) : null);
  const LOCK = () => T("Absage: 30 Tage Pause", "Decline: 30d lock");

  /** the contract in one line */
  const terms = (o) => [T("{money}/Woche", "{money} a week", { money: money(o.wage) }), o.seasons === 1 ? T("1 Saison", "1 season") : T("{n} Saisons", "{n} seasons", { n: o.seasons }), o.role === "starter" ? T("Startplatz", "Starter") : T("Reserve", "Reserve")].join(" · ");

  function invitation(x, key) {
    const offer = x.kind === "offer", o = x.deal;
    const due = `${T("Endet am {d}", "Expires {d}", { d: fmtDay(o.expires) })} · ${inDays(daysTo(o.expires))}`;
    return [
      head(x.card, offer ? T("Vertragsangebot", "Club contract offer") : T("Einladung zum Probetraining", "Club trial offer"), o.club, due, x.hot || (offer && o.bonus > 0) ? h("div", { class: "rpd-pills" }, offer && o.bonus > 0 ? h("em", { class: "rpd-pill green num" }, `+${money(o.bonus)} ${T("Bonus", "bonus")}`) : null, x.hot ? hotPill() : null) : null),
      // (two halves: a low window puts them side by side)
      h("div", { class: "rpd-half" }, gauges(x.card, key + "/ovr")),
      h("div", { class: "rpd-half" }, team(x.card), tiles(x.card),
      offer
        ? strip(terms(o), LOCK())
        : strip([h("b", null, T("4 Tests", "4 tests")), ` · ${T("2 Siege nötig", "2 wins needed")}`], LOCK()),
      // who signs besides the player; nothing when it is only him
      offer && x.o && (o.buyout || (x.deal.along || []).length || / & |, /.test(X(x.o.who))) ? h("p", { class: "rpd-note" }, `${T("Mit dabei", "Signing together")}: ${X(x.o.who)}`) : null,
      !offer && o.along?.length ? h("p", { class: "rpd-note" }, T("Ein Vertrag ist für euch beide oder für keinen.", "A contract is for both of you or for nobody.")) : null),
    ];
  }

  const STEPS = [
    [L("Scrim mit der ersten Mannschaft", "First Team Scrim"), L("Halte mit den Startspielern mit.", "Keep pace with the club's starters.")],
    [L("Test in der Rotation", "Rotation Test"), L("Zeig Boost, Position und Abwehr.", "Show boost control, positioning and defence.")],
    [L("Match unter Druck", "Under Pressure Match"), L("Der schwerste Test, wie ein K.-o.-Spiel.", "The hardest test, like an elimination match.")],
    [L("Geplante Aufstellung", "Projected Line-Up"), L("Mit dem Team, zu dem du kämst.", "With the roster you would join.")],
  ];
  const STATE = { won: [L("Gewonnen", "Won"), "check"], lost: [L("Verloren", "Lost"), "close"], played: [L("Gespielt", "Played"), null], next: [L("Als Nächstes", "Next"), "play"], wait: [L("Offen", "Pending"), null] };
  const stepState = (now, i) => (i < now.step ? (now.results[i] === true ? "won" : now.results[i] === false ? "lost" : "played") : i === now.step ? "next" : "wait");
  const stepper = (now) =>
    h("ol", { class: "rpd-steps" }, STEPS.map(([title, text], i) => {
      const s = stepState(now, i);
      return h("li", { class: s }, h("i", { class: "rpd-dot num" }, STATE[s][1] ? ctx.icon(STATE[s][1], 16) : `0${i + 1}`), h("div", null, h("b", null, t(title)), h("span", null, t(text))), h("em", { class: "rpd-pill" }, t(STATE[s][0])));
    }));
  const meter = (now) => h("div", { class: ["rpd-meter", now.passed && "done"] }, h("b", { class: "num" }, `${Math.min(now.wins, now.need)} / ${now.need} ${T("Siege", "wins")}`), h("span", { class: "rpd-seg" }, Array.from({ length: now.need }, (_, i) => h("i", { class: i < now.wins ? "on" : "" }))), h("small", null, T("Vertrag ab 2 Siegen", "Contract offer at 2 wins")));

  function trial(x) {
    const tr = x.deal, now = tr.now;
    const badge = now.passed ? h("em", { class: "rpd-pill green" }, T("Bestanden", "Passed")) : now.mustWin ? h("em", { class: "rpd-pill red" }, T("Nur Siege zählen", "Must win")) : h("em", { class: "rpd-pill gold" }, now.left === 1 ? T("Noch 1 Test", "1 test left") : T("Noch {n} Tests", "{n} tests left", { n: now.left }));
    return [
      head(x.card, `${T("Probetraining", "Active trial")} · ${T("bis {d}", "until {d}", { d: fmtDay(tr.expires) })}`, T("Probetraining bei {club}", "Trial with {club}", { club: tr.club }), null, badge),
      h("div", { class: "rpd-half" }, now.passed ? h("div", { class: "rpd-passed" }, ctx.icon("check", 26), h("div", null, h("b", null, T("Bestanden: Der Vertrag ist dir sicher", "Trial passed — contract unlocked")), now.left && upside(tr) ? h("span", { class: "num" }, upside(tr)) : null)) : meter(now),
      now.passed ? null : team(x.card)),
      h("div", { class: "rpd-half" }, stepper(now)),
    ];
  }

  // ------------------------------------------------------------------ what can be done

  const WHY = {
    match: L("Es läuft noch ein Match", "A match is still running"), off: L("In den Einstellungen ausgeschaltet", "Switched off in the settings"),
    bots: L("Die Bots für Rocket League fehlen", "The bots for Rocket League are missing"), game: L("Rocket League ist nicht bereit", "Rocket League is not ready"),
  };
  /** what playing on is good for, in one line; the contract itself is safe */
  const upside = (tr) => [tr.per ? T("Pro Sieg +{money}", "+{money} per win", { money: money(tr.per) }) : "", tr.starter ? T("mit 3 Siegen Startplatz", "starting place with 3 wins") : ""].filter(Boolean).join(" · ");

  /**
   * The buttons: [{ id, icon, label, sub?, hint?, look: "main" | "soft" | "half" | "low", off?, ask?, run }]. run() does it and
   * gives back the answer; ask: { title, text, yes } has to be confirmed first, in the menu's own way.
   */
  function actions(x) {
    if (x.kind === "invite")
      return [
        { id: "invite/yes", icon: "check", label: L("Annehmen", "Accept"), look: "main", run: () => act("accept") },
        { id: "invite/no", icon: "close", label: L("Ablehnen", "Decline"), look: "low", run: () => act("decline") },
      ];
    if (x.kind === "offer")
      return x.o.actions.map((a, i) => ({
        id: a.main ? "offer/sign" : `offer/${a.action}/${i}`, icon: a.main ? "check" : a.action === "refuse" ? "close" : "user", label: a.label, look: a.main ? "main" : "low",
        ask: a.ask ? { title: T("{club}: unterschreiben?", "{club}: sign?", { club: x.deal.club }), text: X(x.o.duty), yes: X(a.label) } : null, run: () => act(a.action, a.payload || {}),
      }));
    const tr = x.deal, now = tr.now, busy = tr.fixtureId != null, n = now.step + 1;
    const rl = { icon: "play", off: !tr.canPlay || busy, run: () => act("play", { how: "rl" }) };
    const why = rl.off ? t(WHY[busy ? "match" : tr.why] || WHY.game) : "";
    const sims = [
      { id: "trial/step", icon: "forward", label: L("Test simulieren", "Simulate this test"), look: "half", off: busy, run: () => act("play", { how: "sim", step: true }) },
      { id: "trial/all", icon: "forward", label: L("Rest simulieren", "Simulate remaining"), look: "half", off: busy, run: () => act("play", { how: "sim" }) },
    ];
    if (now.passed)
      return [
        { id: "trial/claim", icon: "check", label: L("Vertrag jetzt holen", "Claim contract offer now"), look: "main", off: busy, run: () => act("claim") },
        { ...rl, id: "trial/rl", label: L("Für den Bonus weiterspielen", "Play on for the bonus"), look: "soft", sub: why, hint: T("Der Vertrag ist dir sicher, auch wenn du verlierst.", "The contract is safe, even if you lose.") },
        ...sims,
      ];
    return [
      { ...rl, id: "trial/rl", label: T("Test {n} in Rocket League spielen", "Play test {n} in Rocket League", { n }), look: "main", sub: why },
      ...sims,
      { id: "trial/no", icon: "close", label: L("Abbrechen", "Walk away"), look: "danger", off: busy, run: () => act("decline"), ask: { title: T("Probetraining abbrechen?", "Walk away from the trial?"), text: T("{club} meldet sich danach 30 Tage nicht.", "{club} will stay away for 30 days.", { club: tr.club }), yes: T("Ja, abbrechen", "Walk away"), danger: true } },
    ];
  }
  /** the panel of something with a club behind it */
  const detail = (x, key) => h("div", { class: "rpd" }, x.kind === "trial" ? trial(x) : invitation(x, key));
  /** the key the friends' opinions stand under */
  const voteKey = (x) => `deal:${x.kind}:${x.deal.id}`;

  // ------------------------------------------------------------------ the hub's own page

  const ROWS = [["kind", L("Was es ist", "What it is")], ["evalOvr", L("Club-Einschätzung (OVR)", "Club OVR Evaluation")], ["sure", L("Sicher", "Guaranteed")], ["bonus", L("Bonus", "Bonus")], ["role", L("Rolle", "Role")], ["term", L("Laufzeit", "Term")], ["who", L("Wer mitkommt", "Who comes along")], ["duty", L("Bedingung", "Condition")], ["orgless", L("Cups ohne Organisation", "Cups without an organisation")]];
  const ask = (o, a) => ({ ...a, askTitle: L(`${X(o.name)}: unterschreiben?`, `${X(o.name)}: sign?`), askText: o.duty });
  /** every offer beside the others */
  function table(list) {
    const cells = `190px repeat(${list.length}, minmax(180px, 1fr))`;
    return h("div", { class: "rp-offers" },
      h("div", { class: "rp-offer-r head", style: { gridTemplateColumns: cells } }, h("span"), list.map((o) => h("div", null, h("b", null, X(o.name)), h("small", null, o.until ? T("bis {d}", "until {d}", { d: fmtDay(o.until) }) + `, ${inDays(daysTo(o.until))}` : T("ohne Frist", "no deadline"))))),
      ROWS.map(([k, label]) => h("div", { class: "rp-offer-r", style: { gridTemplateColumns: cells } }, h("span", null, X(label)), list.map((o) => h("div", null, o[k] ? X(o[k]) : "–")))));
  }
  const compare = () => ctx.ui.overlay({ kind: "wide", className: "rp-ov", kicker: "Road to Pro", title: T("Deine Angebote im Vergleich", "Your offers side by side"), render: (body) => body.append(table(road.board()?.offers || [])), buttons: [{ label: L("Fertig", "Done"), kind: "gold" }] });

  let picked = "";
  const button = (a) => kit.button(a.label, {
    icon: a.icon, kind: a.look === "main" ? "gold" : a.look === "danger" ? "danger" : "", small: a.look !== "main", disabled: Boolean(a.off), title: a.hint, key: "rp/" + a.id, className: "rpd-b " + a.look,
    onClick: async () => {
      if (!a.ask || (await kit.confirm(a.ask))) await a.run();
    },
  });
  function dealsView(v, b) {
    const list = items(v);
    if (!list.length) return h("section", { class: "rp-card" }, empty(b.club ? L("Du stehst unter Vertrag. Neue Angebote kommen über den Verein.", "You are under contract. New offers come through the club.") : L("Gerade liegt kein Angebot vor. Vereine achten auf Ranked, 6Mans und vor allem auf Cups.", "There is no offer right now. Clubs watch Ranked, 6Mans and above all cups."), b.club ? null : kit.button(L("Cups ansehen", "Look at the cups"), { small: true, key: "rp/offers/cups", onClick: () => road.go({ tab: "cups" }) })));
    const x = list.find((i) => i.k === picked) || list[0];
    const line = (i) => {
      const r = row(i);
      return h("button", { class: ["rpd-row", i === x && "on", i.best && "best"], "data-focus-key": "rp/deal/" + i.k, "aria-pressed": String(i === x), onclick: () => ((picked = i.k), ctx.ui.refresh()) },
        i.deal ? crest(i.card) : h("span", { class: "rpd-crest" }, ctx.icon("briefcase", 26)),
        h("span", { class: "rpd-row-t" }, h("b", null, r.title), h("small", null, r.sub), i.best ? bestPill() : null),
        h("span", { class: "rpd-row-s num" }, i.hot ? hotPill() : h("b", null, r.when), r.ovr ? h("small", null, r.ovr) : null));
    };
    const friends = x.kind === "trial" ? road.duoLine((road.scene().duo?.mates || []).filter((m) => m.inTeam && m.online).map((m) => m.name), "rp/trial/party") : null;
    const acts = x.deal ? actions(x) : [];
    return h("div", { class: "rpd-page" },
      h("div", { class: "rpd-list" }, list.map(line), x.deal ? road.duoVote(voteKey(x)) : null, friends, b.offers.length > 1 ? h("div", { class: "rp-acts" }, kit.button(L("Nebeneinander vergleichen", "Compare side by side"), { small: true, key: "rp/offers/compare", onClick: compare })) : null),
      x.deal
        ? h("section", { class: "rp-card rpd-card deal" }, detail(x, "rp/deal"), h("div", { class: ["rpd-acts", x.kind] }, acts.map(button), acts.filter((a) => a.sub).map((a) => h("p", { class: "rpd-note" }, a.sub))))
        : h("section", { class: "rp-card rpd-card" }, h("div", { class: "rp-card-h" }, h("h3", null, X(x.o.name))), ROWS.filter(([k]) => x.o[k]).map(([k, label]) => road.kv(label, X(x.o[k]))), h("div", { class: "rp-acts" }, x.o.actions.map((a, i) => offerButton(ask(x.o, a), `rp/offer/${x.o.id}/${i}`))), x.o.actions.length ? null : note(L("Dafür musst du nichts tun.", "There is nothing to do for this."))));
  }

  Object.assign(road, { dealsView, deals: { items, marked, row, crest, detail, actions, voteKey, hotPill, bestPill, stepState, ROWS, ask } });
};
