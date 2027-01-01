"use strict";

/**
 * "Cups & RLCS" as every menu shows it: one cup fills the picture, with its tier, its format and all its stages, and all the
 * cups stand in one row below it, the locked ones behind a lock with the reason. road.cups draws it; the hub's page
 * (pages.js) and the menu in Rocket League (ingame/ui/p-road.js) bring the title, the way back and the steps:
 *
 *   o = { key, wide, hub, run(fn), bracket(e, stage), more(e), open(run), table(), ended(e), mark(el) }
 *
 * Everything shown comes from the page data (main.js cupInfo, cups.js, board.js): no rule stands here.
 */

module.exports = function cupsUi(ctx) {
  const road = ctx.road, Cups = ctx.roadCups, Ranks = ctx.roadRanks;
  const { h, L, t, X, act, money, fmtNum, fmtDay, daysTo, inDays } = road;
  const T = (de, en, vars) => t(L(de, en), vars);
  const SVG = "http://www.w3.org/2000/svg";
  /** what is chosen and filtered, the same in every menu */
  const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : () => 0; // (the tests draw without a picture)
  const S = { mode: 0, only: false, sel: { cups: "", rlcs: "", archive: "" } };

  // ------------------------------------------------------------------ words

  const TIER = { G: [L("Community", "Community"), 1], D: [L("Stufe D", "D-Tier"), 2], C: [L("Stufe C", "C-Tier"), 3], B: [L("Stufe B", "B-Tier"), 4], A: ["RLCS", 5], S: [L("Stufe S", "S-Tier"), 6] };
  const tierWord = (e) => t((TIER[e.tier] || TIER.G)[0]);
  const RULE = {
    one: L("ein Match", "one match"), ko: L("1 Niederlage = raus", "1 loss = out"), rec2: L("2 Niederlagen = raus", "2 losses = out"), rec3: L("3 Niederlagen = raus", "3 losses = out"), gsl: L("2 Niederlagen = raus", "2 losses = out"),
    groups: L("4 Gruppen, die besten {n} weiter", "4 groups, top {n} go on"), hybrid: L("oben verzeiht 1 Niederlage", "the upper side forgives 1 loss"),
  };
  const formatWord = (f) => {
    const rules = f.parts.map((p) => p.rule);
    return rules.some((x) => x === "gsl" || x === "groups") ? T("Gruppen + Playoffs", "Groups + playoffs") : rules.length > 1 ? T("Quali + Playoffs", "Qualifier + playoffs") : T("Nur Playoffs", "Playoffs only");
  };
  const NAME = { "Open Qualifiers": L("Qualifikation", "Qualifier"), "Swiss Stage": L("Swiss", "Swiss"), "Group Stage": L("Gruppen", "Groups"), "Round of 32": L("Runde der 32", "Round of 32"), "Grand Final": L("Finale", "Grand Final") };
  const stageName = (n) => (NAME[n] ? t(NAME[n]) : X(n));
  const teamsWord = (n, mode) => (mode === 1 ? T("{n} Spieler", "{n} players", { n }) : T("{n} Teams", "{n} teams", { n }));
  const ranksWord = (f) => {
    const s = String(f || "Open");
    if (s === "Open") return T("alle", "all");
    if (s === "Orgless") return T("ohne Organisation", "no organisation");
    if (/^≤/.test(s)) return T("bis {r}", "up to {r}", { r: s.slice(1).trim() });
    if (/^≥/.test(s)) return T("ab {r}", "{r} and up", { r: s.slice(1).trim() });
    return /^U\d+$/.test(s) ? T("unter {n} Jahren", "under {n}", { n: s.slice(1) }) : X(s);
  };
  /** the reason of a lock in a word or two: [text, short text for the row] */
  function lockWord(x, e) {
    const mode = Number(e.mode) || 3;
    if (x.k === "team") return [T(x.need - x.have > 1 ? "{n} fehlen" : "1 fehlt", "{n} missing", { n: x.need - x.have }), ""];
    if (x.k === "tier") return [T("Erst Stufe {t}", "{t}-Tier first", { t: x.tier }), T("erst {t}", "{t} first", { t: x.tier })];
    if (x.k === "rank") {
      const r = Ranks.rankShort(x.low ? x.from : x.to, mode), s = x.low ? T("ab {r}", "{r}+", { r }) : T("bis {r}", "up to {r}", { r });
      return [s, s];
    }
    if (x.k === "soon") return [T("Anmeldung ab {d}", "Entries from {d}", { d: fmtDay(x.date) }), T("ab {d}", "from {d}", { d: fmtDay(x.date) })];
    const why = String(x.why || "");
    const one = {
      age: () => T("unter {n} Jahren", "under {n}", { n: x.under }), student: () => T("Studierende", "Students"), region: () => T("Nur {r}", "{r} only", { r: x.region }), orgless: () => T("ohne Organisation", "no organisation"),
      club: () => T("Dein Verein", "Your club"), closed: () => T("Anmeldung zu", "Entries closed"), over: () => T("Vorbei", "Over"), day: () => T("Gleicher Tag", "Same day"), roster: () => T("Freigabe fehlt", "Permit missing"),
      rlcs: () => (/three Opens$/.test(why) && /^Waiting/.test(why) ? "" : /^Waiting for all/.test(why) ? T("Erst alle Opens", "After the Opens") : /^Waiting/.test(why) ? T("Erst die Majors", "After the Majors") : /points/.test(why) ? T("Punkte fehlen", "Points missing") : /EWC Qualifier/.test(why) ? T("Erst die Quali", "Qualify first") : /^Win the/.test(why) ? T("Erst das Open", "Win the Open") : /^Already/.test(why) ? T("Schon dabei", "Already in") : T("Andere Region", "Other region")),
    }[x.k];
    const s = one ? one() : X(why);
    return [s, s];
  }
  /** the lock a mate does not open says more than the missing mate */
  const mainLock = (e) => e.locks.find((x) => x.k !== "team") || e.locks[0] || null;
  const byMate = (e) => e.locks.length === 1 && e.locks[0].k === "team";

  // ------------------------------------------------------------------ small drawings

  const svg = (tag, attrs, ...kids) => {
    const el = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) el.setAttribute(k, String(v));
    el.append(...kids.flat(3).filter(Boolean));
    return el;
  };
  const MAN = "M10 11a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9ZM2 22c0-5 3-8.5 8-8.5s8 3.5 8 8.5Z";
  /** the places of a team: who is there, and who is missing */
  const men = (have, need, s = 24) => h("span", { class: "rcp-men", role: "img", "aria-label": T("{a} von {b} Spielern", "{a} of {b} players", { a: have, b: need }) }, Array.from({ length: need }, (_, i) => svg("svg", { viewBox: "0 0 20 24", width: s * 0.83, height: s, "aria-hidden": "true" }, svg("path", { d: MAN, class: i < have ? null : "no" }))));
  /** how a stage is played, in a small drawing */
  function glyph(kind) {
    const line = (d, go) => svg("path", { d, class: go ? "go" : null }), box = (x, y, w, go) => svg("rect", { x, y, width: w, height: 7, rx: 2, class: go ? "go" : null });
    const tree = (m) => Array.from({ length: m }, (_, i) => {
      const step = 64 / m, y = 5 + step * (i + 0.5);
      return [line(`M6 ${y}h16`), i % 2 === 0 && m > 1 ? line(`M22 ${y}v${step}M22 ${y + step / 2}h16`) : null];
    });
    const art = {
      ko8: () => [tree(8), line("M38 13v16M38 45v16M38 21h12M38 53h12M50 21v32"), line("M50 37h18", true)], ko4: () => [tree(4), line("M38 21v32"), line("M38 37h28", true)], ko2: () => [tree(2), line("M38 37h28", true)],
      ko1: () => line("M26 14h22v10a11 11 0 0 1-22 0zM26 17h-9v3a9 9 0 0 0 9 9M48 17h9v3a9 9 0 0 1-9 9M37 35v12M26 58h22M29 47h16v11h-16z", true),
      one: () => [[8, 26, 44].flatMap((y) => [box(6, y, 26), box(6, y + 9, 26)]), line("M40 34h22M54 26l8 8-8 8", true)],
      rec: () => [line("M8 37h12M20 37l12-15M20 37l12 15M32 22h10M32 52h10M42 52l10-15M42 22l10 15"), line("M42 22l12-12h12M52 37l14-14", true)],
      groups: () => [[4, 4], [40, 4], [4, 40], [40, 40]].flatMap(([x, y]) => [box(x, y, 30, true), box(x, y + 10, 30, true), box(x, y + 20, 30)]),
    };
    return svg("svg", { class: "rcp-glyph", viewBox: "0 0 74 74", width: 70, height: 70, fill: "none", "stroke-width": 2.6, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }, art[kind]());
  }
  const glyphOf = (s, p) => (p.rule === "one" ? "one" : /^rec/.test(p.rule) ? "rec" : /gsl|groups/.test(p.rule) ? "groups" : "ko" + (s.in > 8 ? 8 : s.in > 4 ? 4 : s.in > 2 ? 2 : 1));
  const logo = (spec, px) => h("span", { class: "rcp-logo", style: { "--s": px + "px" } }, road.tournamentLogoEl(spec, px));
  const rankPic = (mmr, mode) => h("img", { src: road.rankIconUrlForMmr(mmr, mode), alt: Ranks.rankShort(mmr, mode) });

  // ------------------------------------------------------------------ parts

  const mineOf = (e) => road.board()?.mine.find((x) => x.id === e.id) || null;
  const isOpen = (e) => e.state?.code === "open" && !e.eligibility && !e.soon;
  const firstDay = (e) => e.from || e.start;
  const under = (e) => daysTo(firstDay(e)) < 0 && daysTo(e.end || e.start) >= 0;
  const when = (e, short) => {
    const n = daysTo(firstDay(e));
    return n === 0 ? T("Heute", "Today") : n === 1 ? T("Morgen", "Tomorrow") : under(e) ? (short ? T("läuft", "on now") : `${fmtDay(firstDay(e))}, ${T("läuft", "under way")}`) : short ? fmtDay(firstDay(e)) : `${fmtDay(firstDay(e))}, ${inDays(n)}`;
  };
  const near = (e) => { const n = daysTo(firstDay(e)); return n >= 0 && n < 2; };
  const why = (x, e) => h("span", { class: "rcp-why" }, x.k === "team" ? men(x.have, x.need) : x.k === "rank" ? rankPic(x.low ? x.from : x.to, e.mode) : ctx.icon(x.k === "soon" || x.k === "day" ? "calendar" : x.k === "tier" || x.k === "rlcs" ? "trophy" : "lock", 21), lockWord(x, e)[0]);
  const eye = (e) => h("span", { class: "rcp-eye", title: T("Wie genau Scouts hinschauen", "How closely scouts look") }, ctx.icon("eye", 25), "Scouts", h("i", { role: "img", "aria-label": T("{n} von 3", "{n} of 3", { n: e.eye || 1 }) }, [1, 2, 3].map((i) => h("u", { class: i <= (e.eye || 1) ? "on" : "" }))));
  const who = (e) => {
    const f = e.field;
    if (!f || !f.top.length) return null;
    return h("span", { class: "rcp-who" },
      h("span", null, f.top.map((x) => { const n = e.mode === 1 ? x.name : typeof x.player === "string" ? x.player : x.name; const el = road.avatarEl(road.memberOf(n) || { name: n }, 46); el.title = x.name; return el; })),
      h("span", { class: "num" }, f.top.map((x) => x.name)[0], f.teams > 1 ? ` +${f.teams - 1}` : ""),
      h("span", { title: T("Im Schnitt", "On average") }, "Ø", rankPic(f.avg, e.mode)));
  };
  const vs = (m) => (m.opponent ? h("span", { class: "rcp-vs" }, h("small", null, X(m.stage)), h("b", null, T("gegen {n}", "vs {n}", { n: m.opponent }), m.resume ? h("span", { class: "num" }, `  ${m.resume.mine}–${m.resume.theirs}`) : null)) : h("span", { class: "rcp-vs" }, h("small", null, X(m.stage)), h("b", null, T("Gegner noch offen", "Opponent to be decided"))));
  const say = (x, tone) => (x ? h("p", { class: ["rcp-say", tone] }, X(x)) : null);

  /** the friends from co-op: what they say to this cup, and whether they play it too */
  function friends(e, m) {
    const out = [...(road.duo?.votesOf?.("cup:" + e.id) || []).map((x) => [x.text, x.up ? "ok" : "bad"]), ...(m?.friend && road.duoFoe(m.opponent) ? [[road.duoFoe(m.opponent).text, ""]] : []), ...road.soloLines(e.id).map((x) => [x.stage && !x.out ? `${x.text} (${x.stage})` : x.text, ""])];
    return out.length ? h("p", { class: "rcp-say rcp-with" }, out.map(([text, tone]) => h("span", { class: tone }, text))) : null;
  }

  // ------------------------------------------------------------------ what one can do

  /** the steps of a cup: [{ id, label, icon, cls, run, off, small }], and a line that has to be said */
  function steps(e, o) {
    const sc = road.scene(), b = sc.board, m = mineOf(e), out = [], lines = [];
    const add = (id, icon, label, run, more) => out.push({ id, icon, label, run, ...more });
    const wide = m || isOpen(e);
    if (m) {
      const play = (how) => o.run(async () => {
        if (how === "sim" && !(await road.duoSim(m.friend ? [m.opponent] : m.roster || []))) return;
        await act("cup", { type: "play", round: m.round, stageIdx: m.stageIdx, eventId: e.id, how });
        // the last series closes the cup: its report opens, with the way through it
        if (!road.board()?.mine.some((x) => x.id === e.id) && road.board()?.runs.some((x) => x.id === e.id)) o.ended(e);
      });
      if (m.live) add("cancel", "close", L("Abbrechen", "Cancel"), o.run(() => act("cancelLive", undefined, L("Abgebrochen. Nichts wurde gewertet.", "Cancelled. Nothing counted."))), { cls: "danger" });
      else if (m.due && m.ready) {
        add("play", "play", m.resume ? L("Weiterspielen", "Resume") : L("Spielen", "Play"), play("rl"), { cls: "main", off: !b.live.ok });
        // a friend who plays this one and is not in the party yet
        const f = (sc.duo?.mates || []).find((x) => (m.friend ? x.name === m.opponent : (m.roster || []).includes(x.name)) && x.online && !x.inParty && !x.invited);
        if (f && road.duo?.invite) add("party", "users", T("{name} in die Party holen", "Bring {name} into the party", { name: f.name }), o.run(() => road.duo.invite(f)), { cls: "find" });
        add("sim", "forward", L("Simulieren", "Simulate"), play("sim"));
        if (m.lastDay) lines.push([L("Heute ist der letzte Tag. Ohne Spiel giltst du als nicht angetreten.", "Today is the last day. Without a match you count as a no-show."), "bad"]);
        else if (!b.live.ok) lines.push([b.live.why === "match" ? L("Es läuft schon ein Match.", "A match is already running.") : L("Rocket League ist gerade nicht erreichbar. Simulieren geht.", "Rocket League cannot be reached right now. Simulating works."), ""]);
        else if (b.today.energy < 40) lines.push([L(`Du hast nur noch ${b.today.energy} Energie. Unter 40 spielt ihr schwächer.`, `You are down to ${b.today.energy} energy. Below 40 your team plays worse.`), "bad"]);
        else if (m.clash) lines.push([L(`Läuft an denselben Tagen wie ${m.clash}. Du kannst beide spielen, jede Serie kostet Energie.`, `Runs on the same days as ${m.clash}. You can play both, every series costs energy.`), ""]);
      } else if (m.due && m.waits) {
        lines.push([`${T("Du bist eine Runde weiter.", "You are through to the next round.")} ${X(m.why || "")}`, "ok"]);
        if (!road.soloBusy(e.id)) add("goon", "forward", road.goOnText, o.run(() => road.goOn(e.id)), { cls: "find" });
      } else if (m.due) {
        lines.push([m.why, "bad"]);
        add("team", "users", L("Team ansehen", "Open the team"), () => road.go({ tab: "team" }), { cls: "find" });
      } else if (m.rounds.length && m.days > 0) lines.push([T("Weiter geht es am {d}.", "Your next match is on {d}.", { d: fmtDay(m.start) }), "ok"]);
      else if (m.prepared) lines.push([L("Ihr seid auf diesen Gegner vorbereitet.", "You are prepared for this opponent."), "ok"]);
    } else if (isOpen(e)) {
      if (e.auto) lines.push([L("Euer Team wird von selbst angemeldet.", "Your team is entered by itself."), ""]);
      else add("enter", "check", L("Anmelden", "Enter"), o.run(() => act("cup", { type: "register", eventId: e.id }, L(`Angemeldet: ${e.title}`, `Entered: ${e.title}`))), { cls: "main" });
    } else {
      if (e.state?.code === "refused") lines.push([e.state.why, "bad"]);
      const x = mainLock(e);
      if (x && byMate(e)) add("find", "chat", L("Mitspieler finden", "Find a mate"), () => road.go({ tab: "discord", server: "hub", channel: "lft" }), { cls: "find", small: "#lft" });
      else if (x && e.locks.length === 1 && x.k === "rank" && x.low) add("ranked", "chart", L("Ranked spielen", "Play Ranked"), () => ctx.ui.select("ranked.play"), { cls: "find" });
      else if (x && x.k === "roster") add("team", "users", L("Team ansehen", "Open the team"), () => road.go({ tab: "team" }), { cls: "find" });
      if (x && ["rlcs", "day", "club", "roster"].includes(x.k) && e.state?.code !== "refused") lines.push([x.why, ""]);
    }
    add("bracket", "bracket", L("Turnierbaum", "Bracket"), () => o.bracket(e, m ? m.stageIdx || 0 : 0));
    if (wide || (e.access?.allowed !== false && !e.soon)) add("more", "menu", L("Mehr", "More"), () => o.more(e));
    return { out, line: lines[0] || null };
  }
  const button = (x, o) => h("button", { class: ["rcp-b", x.cls], "data-focus-key": `${o.key}/${x.id}`, disabled: x.off ? true : null, onclick: x.run }, x.icon ? ctx.icon(x.icon, 25) : null, X(x.label), x.small ? h("small", null, x.small) : null);

  // ------------------------------------------------------------------ the chosen cup

  const big = (title) => (title.length > 30 ? 52 : title.length > 22 ? 62 : title.length > 15 ? 74 : 86);
  /** a cup's name without its edition, which stands beside the day */
  const nameOf = (e) => (e.kind ? String(e.title).replace(/^(RLCS|EWC) S\d+ · /, "$1 ") : e.name || e.title);
  const edition = (e) => (e.kind || !e.name || !String(e.title).startsWith(e.name) ? "" : e.title.slice(e.name.length).replace(/^\s*[-–·]?\s*/, ""));
  const BIG = (s) => s.split(/(\s+)/).map((w) => (/^\dv\d$|^\ds$/.test(w) ? w : w.toLocaleUpperCase("en-US"))).join("");

  function hero(e, o) {
    const m = mineOf(e), open = isOpen(e), s = steps(e, o), name = nameOf(e), ed = edition(e);
    const state = m
      ? h("span", { class: ["rcp-dot own", m.due && !m.ready && !m.live && !m.waits && "bad"] }, m.live ? T("Läuft gerade", "Running") : m.due && !m.ready && !m.waits ? T("Blockiert", "Blocked") : T("Angemeldet", "Entered"))
      : e.state?.code === "refused" ? h("span", { class: "rcp-dot bad" }, T("Nicht angemeldet", "Not entered")) : open ? h("span", { class: "rcp-dot" }, e.auto ? T("Automatisch", "Automatic") : T("Offen", "Open")) : null;
    return h("div", { class: "rcp-hero", style: { "--t": big(name) + "px" } },
      h("span", { class: "rcp-big" }, logo(e.logo, 230)),
      h("div", { class: "rcp-tags" }, state, state ? null : e.locks.map((x) => why(x, e)), h("span", { class: m?.due || near(e) ? "hot" : "" }, m?.due ? T("Heute", "Today") : when(e)), h("span", { class: "rcp-chip" }, `${e.mode}v${e.mode}`), ed ? h("span", { class: "rcp-chip num" }, ed) : null),
      h("h2", null, BIG(name)),
      h("div", { class: "rcp-row" }, e.prize ? h("b", { class: "rcp-prize num" }, money(e.prize)) : null, m ? vs(m) : who(e), eye(e)),
      friends(e, m), m?.live ? road.runningLine("rcp-say") : s.line ? say(...s.line) : null,
      h("div", { class: "rcp-acts" }, m?.live ? road.without(button({ id: "without", label: " ", icon: "play", run: road.playWithout }, o)) : null, s.out.map((x) => button(x, o))));
  }

  const ladder = (e) => h("span", { class: "rcp-ladder", "aria-hidden": "true" }, [1, 2, 3, 4, 5, 6].map((i) => h("u", { class: i <= (TIER[e.tier] || TIER.G)[1] ? "on" : "", style: { height: 7 + i * 3 + "px" } })));
  const fact = (k, ...v) => h("div", null, h("small", null, k), h("b", { class: "num" }, v));
  const span = (e) => {
    const a = firstDay(e), b = e.end || e.start, last = fmtDay(b);
    if (a === b) return last;
    // "6–9 Oct" says it all when it is one month
    return a.slice(0, 7) === b.slice(0, 7) && /^\d/.test(last) ? `${Number(a.slice(8, 10))}${/^\d+\./.test(last) ? "." : ""}–${last}` : `${fmtDay(a)} – ${last}`;
  };
  const placeWord = (p) => (p.from === p.to ? T("{n}.", "#{n}", { n: p.to }) : `${p.from}–${p.to}`);
  function facts(e) {
    const f = e.format, last = f.stages[f.stages.length - 1].bestOf, first = mineOf(e)?.bestOf || f.stages[0].bestOf;
    return h("div", { class: "rcp-facts" },
      fact(T("Stufe", "Tier"), tierWord(e), ladder(e)), fact("Format", formatWord(f)), fact(e.mode === 1 ? T("Spieler", "Players") : "Teams", String(f.teams)),
      fact("Best of", String(first), last !== first ? h("em", null, T("Finale {n}", "final {n}", { n: last })) : null), fact(T("Ränge", "Ranks"), ranksWord(e.filter)), fact(T("Tage", "Dates"), span(e)),
      fact(T("Preisgeld", "Prize money"), (e.prizes || []).length ? e.prizes.slice(0, 3).map((p) => h("span", null, h("em", null, placeWord(p) + " "), money(p.amount))) : T("keins", "none")));
  }

  const score = (r) => (r.score ? r.score.join("–") : "");
  /** every stage in its order; the line over them says which belong together and how one is out */
  function rail(e, o, look = -1) {
    const f = e.format, m = mineOf(e), b = m && e.entry?.draw ? Cups.bracket(e.entry.draw, e.entry.rounds) : null, now = m ? m.stageIdx || 0 : -1;
    return h("div", { class: "rcp-rail", style: { "--n": f.stages.length } },
      f.parts.map((p) => h("div", { class: ["rcp-part", now >= p.from && now <= p.to && "now"], style: { gridColumn: `${p.from + 1} / ${p.to + 2}`, gridRow: "1" } }, p.from === p.to ? null : stageName(p.name), h("span", null, t(RULE[p.rule], { n: p.top })))),
      f.stages.map((s, i) => {
        const p = f.parts.find((x) => i >= x.from && i <= x.to), own = b?.mine[i], past = i < now;
        const line = past
          ? own ? (own.won != null ? [`${own.won ? T("Gewonnen", "Won") : T("Verloren", "Lost")} ${score(own)}`, own.won ? "won" : "lost"] : [`${own.w}–${own.l}`, "won"]) : [T("Freilos", "Bye"), ""]
          : i === now ? [own && own.w != null && own.w + own.l ? T("Du stehst {r}", "You are {r}", { r: `${own.w}–${own.l}` }) : m.due ? T("Heute", "Today") : `Best of ${m.bestOf || s.bestOf}`, "own"] : [`Best of ${s.bestOf}`, ""];
        return h("button", { class: ["rcp-stage", past && "past", i === now && "now", look === i && i !== now && "look"], style: { gridRow: "2" }, "data-focus-key": `${o.key}/st/${i}`, onclick: () => o.bracket(e, i) },
          glyph(glyphOf(s, p)), h("span", null, h("b", null, stageName(s.name)), h("i", { class: "num" }, `${s.in} → ${s.out === 1 ? T("Sieger", "winner") : s.out}`), h("i", { class: ["num", line[1]] }, line[0])));
      }));
  }

  // ------------------------------------------------------------------ the row of cups, and the page

  const cell = (key, on, cls, o, parts, pick) => {
    const el = h("button", { class: ["rcp-cell", cls, on && "on"], "data-focus-key": `${o.key}/c/${key}`, "data-focus-default": on ? "1" : null, "aria-pressed": String(on) }, parts);
    el.addEventListener("click", () => pick(key, true));
    el.addEventListener("focus", () => pick(key, false));
    return el;
  };
  function cellOf(e, on, o, pick) {
    const m = mineOf(e), open = isOpen(e), x = m || open ? null : mainLock(e), word = x ? lockWord(x, e)[1] : "";
    const line = m ? (m.due ? T("Heute", "Today") : when(e, true)) : open ? when(e, true) : x?.k === "team" ? men(x.have, x.need, 23) : x ? [x.k === "rank" ? rankPic(x.low ? x.from : x.to, e.mode) : null, word] : when(e, true);
    const small = e.kind ? nameOf(e).replace(/^(RLCS) | Major$/g, "").replace(/World Championship/, T("WM", "Worlds")).replace(/Last Chance Qualifier/, "LCQ") : `${e.mode}v${e.mode}${e.tier === "G" ? "" : " · " + e.tier}`;
    const el = cell(e.id, on, [m ? "own" : open ? (near(e) ? "hot" : "") : "shut"], o, [logo(e.logo, m || open ? 54 : 48), h("span", { class: "num" }, line), h("em", { class: "num" }, small)], pick);
    el.title = e.title;
    return el;
  }

  const empty = (text, ...more) => h("div", { class: "rcp-none" }, h("b", null, X(text)), more);
  const PAST = L("Die RLCS dieser Zeit spielen die Vereine. Unterschreibe bei einem, dann bist du dabei.", "The clubs play the RLCS of this time. Sign with one and you are in it.");

  /** the cups of a part: yours first, then what is open, then what is locked */
  function listOf(part) {
    const v = road.view, sc = v.scene, all = part === "rlcs" ? [...sc.events.filter((e) => e.kind), ...(sc.rlcsAhead || [])] : sc.events;
    const list = all.filter((e) => mineOf(e) || e.start >= v.date || (part === "rlcs" && e.end >= v.date) || sc.soloCups?.[e.id]).filter((e) => part === "rlcs" || !S.mode || e.mode === S.mode);
    const day = (a, b) => (firstDay(a) < firstDay(b) ? -1 : firstDay(a) > firstDay(b) ? 1 : 0);
    const mine = list.filter((e) => mineOf(e)).sort((a, b) => Number(mineOf(b).due) - Number(mineOf(a).due) || day(a, b));
    const open = list.filter((e) => !mineOf(e) && isOpen(e)).sort(day);
    const shut = S.only && part !== "rlcs" ? [] : list.filter((e) => !mineOf(e) && !isOpen(e)).sort(day);
    return { mine, open, shut, all: [...mine, ...open, ...shut] };
  }

  /** what fills the page for the chosen one; the row stays as it stands, so a step to the next one costs nothing */
  function stageFor(part, items, idOf, draw, film, o) {
    const top = h("div", { class: "rcp-top" }), info = h("div", { class: "rcp-info" });
    let at = items.find((x) => idOf(x) === S.sel[part]) || items[0];
    S.sel[part] = idOf(at);
    const fill = () => {
      const [a, b] = draw(at);
      top.replaceChildren(a);
      info.replaceChildren(...b.filter(Boolean));
    };
    const cells = new Map();
    const pick = (id, pressed) => {
      const again = S.sel[part] === id;
      if (!again) {
        S.sel[part] = id;
        at = items.find((x) => idOf(x) === id);
        cells.forEach((el, k) => (el.classList.toggle("on", k === id), el.setAttribute("aria-pressed", String(k === id)), k === id ? el.setAttribute("data-focus-default", "1") : el.removeAttribute("data-focus-default")));
        fill();
      }
      // pressed a second time (or with a controller, where it is chosen already): on to what one can do
      if (pressed && again && !ctx.input?.pointer) {
        const el = top.querySelector("button:not(:disabled)");
        if (el) o.mark(el);
      }
    };
    fill();
    const row = h("div", { class: "rcp-film" }, film((id) => S.sel[part] === id, pick, (id, el) => (cells.set(id, el), el)));
    // more cups than there is room for: the end that goes on fades
    const edges = () => {
      const over = (row.scrollWidth || 0) - (row.clientWidth || 0);
      row.classList.toggle("more-l", over > 4 && row.scrollLeft > 4);
      row.classList.toggle("more-r", over > 4 && row.scrollLeft < over - 4);
    };
    row.addEventListener("scroll", edges);
    later(() => {
      const el = cells.get(S.sel[part]), end = el ? el.offsetLeft + el.offsetWidth - (row.offsetLeft || 0) : 0;
      if (end > row.clientWidth) row.scrollLeft = end - row.clientWidth / 2;
      edges();
    });
    return h("div", { class: ["rcp", o.hub && "hub", o.wide < 1500 && "slim"] }, top, info, row);
  }

  function cupsPage(part, o) {
    const L1 = listOf(part);
    if (!L1.all.length) {
      if (part === "rlcs") return h("div", { class: ["rcp", o.hub && "hub"] }, empty(road.board()?.past ? PAST : L("Die Saison hat noch keine Termine.", "The season has no dates yet.")));
      return h("div", { class: ["rcp", o.hub && "hub"] }, empty(S.only ? L("Gerade ist für dich nichts offen", "Nothing is open to you right now") : S.mode ? L("In diesem Modus ist kein Cup ausgeschrieben.", "No cup is announced in this mode.") : L("Gerade ist kein Cup ausgeschrieben.", "No cup is announced right now.")));
    }
    return stageFor(part, L1.all, (e) => e.id, (e) => [hero(e, o), [facts(e), rail(e, o)]], (isOn, pick, keep) => [
      [...L1.mine, ...L1.open].map((e) => keep(e.id, cellOf(e, isOn(e.id), o, pick))),
      L1.shut.length ? h("span", { class: "rcp-wall" }, ctx.icon("lock", 25)) : null,
      L1.shut.map((e) => keep(e.id, cellOf(e, isOn(e.id), o, pick))),
    ], o);
  }

  // ------------------------------------------------------------------ the archive

  const placed = (x) => (x.won || x.place === 1 ? T("Gewonnen", "Won") : x.place ? `Top ${x.place}` : X(x.stage));
  /** a played cup is kept by its whole title: the series, and which edition of it */
  const split = (title) => { const m = /^(.+?)\s+(?:[-–·]\s+)?(S\d+\b.*|Season \d+.*)$/.exec(String(title || "")); return m && !/^(RLCS|EWC)$/.test(m[1]) ? [m[1], m[2]] : [String(title || "").replace(/^(RLCS|EWC) S\d+ · /, "$1 "), ""]; };
  // (every edition of a series has the same sign)
  const emblemOf = (x) => ctx.roadEmblems.specOf(split(x.title)[0], x.tier);
  function archivePage(o) {
    const runs = road.board()?.runs || [];
    if (!runs.length) return h("div", { class: ["rcp", o.hub && "hub"] }, empty(L("Du hast noch keinen Cup zu Ende gespielt.", "You have not finished a cup yet.")));
    const top = (x) => h("div", { class: "rcp-hero", style: { "--t": big(split(x.title)[0]) + "px" } },
      h("span", { class: "rcp-big" }, logo(emblemOf(x), 230)),
      h("div", { class: "rcp-tags" }, x.won ? h("span", { class: "rcp-dot own" }, T("Cup gewonnen", "Cup won")) : null, h("span", null, fmtDay(x.date)), h("span", { class: "rcp-chip" }, `${x.mode}v${x.mode}`), split(x.title)[1] ? h("span", { class: "rcp-chip num" }, split(x.title)[1]) : null),
      h("h2", null, BIG(split(x.title)[0])),
      h("div", { class: "rcp-row" }, h("b", { class: "rcp-prize num" }, placed(x)), x.money ? h("span", { class: "rcp-vs" }, h("small", null, T("Dein Preisgeld", "Your prize money")), h("b", { class: "num" }, money(x.money))) : null, x.points != null ? h("span", { class: "rcp-vs" }, h("small", null, T("RLCS-Punkte", "RLCS points")), h("b", { class: "num" }, fmtNum(x.points))) : null),
      h("div", { class: "rcp-acts" }, button({ id: "way", icon: "bracket", label: L("Dein Weg", "Your way"), cls: "find", run: () => o.open(x) }, o)));
    const under2 = (x) => [
      h("div", { class: "rcp-facts", style: { gridTemplateColumns: "1fr 1.2fr 2.4fr 2fr" } }, fact(T("Stufe", "Tier"), tierWord(x), ladder(x)), fact(T("Team", "Team"), x.team || x.roster[0]), fact(T("Aufstellung", "Line-up"), x.roster.join(", ")), fact(T("Sieger", "Winner"), x.champion || (x.won ? x.team || x.roster[0] : "–"))),
      x.rounds.length
        ? h("div", { class: "rcp-rail", style: { "--n": Math.min(6, x.rounds.length), gridTemplateRows: "none", rowGap: "8px", paddingTop: "12px" } }, x.rounds.slice(-6).map((r) => h("div", { class: "rcp-stage", style: { gridTemplateColumns: "1fr" } }, h("span", null, h("i", null, X(r.stage)), h("b", null, r.opponent || "–"), h("i", { class: ["num", r.won ? "won" : "lost"] }, `${r.won ? T("Gewonnen", "Won") : T("Verloren", "Lost")} ${String(r.score || "").replace("-", "–")}`)))))
        : h("p", { class: "rcp-say", style: { padding: "22px" } }, T("Hier wurde kein Spiel ausgetragen.", "No match was played here.")),
    ];
    return stageFor("archive", runs, (x) => x.id, (x) => [top(x), under2(x)], (isOn, pick, keep) => runs.map((x) => { const el = keep(x.id, cell(x.id, isOn(x.id), [x.won && "won"], o, [logo(emblemOf(x), 54), h("span", { class: "num" }, placed(x)), h("em", { class: "num" }, fmtDay(x.date))], pick)); el.title = x.title; return el; }), o);
  }

  // ------------------------------------------------------------------ the bracket

  const line = (d, cls) => svg("path", { d, class: cls || null });
  const sheet = (w, hh, lines) => svg("svg", { width: w, height: hh, viewBox: `0 0 ${w} ${hh}`, "aria-hidden": "true" }, lines);
  /** one match at a place of the sheet; x: what is known of it, else two empty lines */
  function matchBox(x, at, words) {
    const side = (who, i) => {
      if (!x) return h("div", null, h("span", null, words ? words[i] : "–"));
      const mine = who.me, cls = mine ? "me" : x.win == null ? "" : x.win === i ? "in" : "out";
      return h("div", { class: [cls, who.name.length > 21 && "long"] }, h("span", null, mine ? T("Du", "You") + (road.scene().club || (mineOfName() && mineOfName() !== road.scene().name) ? ` · ${road.scene().club || mineOfName()}` : "") : who.name), x.score ? h("span", { class: "num" }, String(x.score[i])) : x.win === i ? ctx.icon("check", 17) : null);
    };
    return h("div", { class: ["rcp-m", !x && "none", x?.me && "own", x?.me && x.win == null && "next"], style: at }, side(x?.a, 0), side(x?.b, 1));
  }
  const mineOfName = () => { const sc = road.scene(); return sc.stack?.length && sc.teamName && !/^(free agent|independent)$/i.test(sc.teamName) ? sc.teamName : ""; };
  const px = (x, y, w, hh) => ({ left: Math.round(x) + "px", top: Math.round(y - hh / 2) + "px", width: Math.round(w) + "px", height: hh + "px" });
  const winner = (e, b, x, y, w) => h("div", { class: "rcp-win", style: { left: x + "px", top: y + "px", width: w + "px" } }, ctx.icon("trophy", 54), b?.winner ? h("b", null, b.winner.me ? T("Du", "You") : b.winner.name) : null, e.prize ? h("span", { class: "num" }, money(e.prizes?.[0]?.amount || e.prize)) : null);

  /** single elimination: every match, the lines to the next one, your way in colour */
  function tree(e, b, W, H) {
    const st = e.format.stages, n = st.length, w = W / n, ko = e.format.parts[e.format.parts.length - 1].from, boxes = [], lines = [];
    const most = Math.max(...st.map((s) => s.in / 2)), hh = Math.min(72, Math.floor(H / most) - 8), y = (i, m) => (H * (i + 0.5)) / m;
    st.forEach((s, k) => {
      const m = s.in / 2, real = b?.stages[k]?.type === "ko" ? b.stages[k].matches : [], x = k * w + 8, bw = w - 48;
      for (let i = 0; i < m; i++) {
        boxes.push(matchBox(real[i] || null, px(x, y(i, m), bw, hh)));
        if (k >= ko && k < n - 1) lines.push([line(`M${x + bw} ${y(i, m)}h20V${y(i >> 1, m / 2)}h20`, real[i]?.me && real[i].win != null ? "own" : ""), real[i]?.me]);
      }
    });
    // (your way lies over the others)
    return [sheet(W, H, lines.sort((a, c) => Number(!!a[1]) - Number(!!c[1])).map((x) => x[0])), boxes, winner(e, b, (n - 1) * w + 8, H / 2 + hh / 2 + 22, w - 48)];
  }
  /** by record: how many are through and how many are out after every round, and where you stand */
  function records(e, b, i, W, H) {
    const s = e.format.stages[i], real = b?.stages[i]?.type === "rec" ? b.stages[i] : null, win = s.win, loss = win, cols = win + loss, w = W / cols, lh = H / (win + loss + 1), hh = Math.min(86, lh - 8), bw = Math.min(188, w - 40);
    const n = { "0-0": s.in }, boxes = [], lines = [], at = (a, c) => [(a + c) * w + w / 2, H / 2 - (a - c) * lh], me = real?.records.find((x) => x.me);
    for (let r = 0; r < cols; r++) for (let a = Math.min(win, r); a >= 0; a--) {
      const c = r - a, k = n[a + "-" + c];
      if (c > loss || !k) continue;
      const [x, y] = at(a, c), go = a === win, out = c === loss;
      boxes.push(h("div", { class: ["rcp-rec", go && "go", out && "out", me && me.w === a && me.l === c && "me"], style: px(x - bw / 2, y, bw, hh) }, h("b", { class: "num" }, `${a}–${c}`), h("span", { class: "num" }, me && me.w === a && me.l === c ? T("Du", "You") : go ? T("{n} weiter", "{n} go on", { n: k }) : out ? T("{n} raus", "{n} out", { n: k }) : teamsWord(k, e.mode))));
      if (go || out) continue;
      for (const [a2, c2] of [[a + 1, c], [a, c + 1]]) {
        n[a2 + "-" + c2] = (n[a2 + "-" + c2] || 0) + k / 2;
        const [nx, ny] = at(a2, c2), x1 = x + bw / 2, x2 = nx - bw / 2;
        lines.push(line(`M${x1} ${y}C${x1 + 36} ${y} ${x2 - 36} ${ny} ${x2} ${ny}`, a2 > a ? "go" : ""));
      }
    }
    return [sheet(W, H, lines), boxes, yours(real)];
  }
  const yours = (real) => (real?.matches?.length ? h("div", { class: "rcp-mine" }, h("small", null, T("Dein Match", "Your match")), real.matches.slice(0, 1).map((x) => matchBox(x, {}))) : null);
  function groups(e, b, i) {
    const s = e.format.stages[i], top = e.format.parts.find((p) => i >= p.from && i <= p.to).top, real = b?.stages[i]?.type === "groups" ? b.stages[i].tables : null;
    return h("div", { class: "rcp-groups" }, ["A", "B", "C", "D"].map((g, k) => h("div", { class: "rcp-group" }, h("h3", null, T("Gruppe {g}", "Group {g}", { g })), Array.from({ length: s.in / 4 }, (_, n) => { const x = real?.[k]?.[n]; return h("div", { class: [n < top && "go", x?.me && "me"] }, h("span", { class: "num" }, `${n + 1}.`), h("b", null, x ? (x.me ? T("Du", "You") : x.name) : ""), h("span", { class: "num" }, x ? `${x.w}–${x.l}` : n < top ? T("weiter", "goes on") : T("raus", "out"))); }))));
  }
  /** the RLCS playoffs for 8 or 12: a loss in the upper half is forgiven once */
  function second(e, b, i, W, H) {
    const real = b?.stages[i]?.type === "hybrid" ? b.stages[i] : null, at = real?.at || {}, twelve = e.format.stages[i - (i - e.format.parts.find((p) => i >= p.from && i <= p.to).from)].in === 12;
    const cols = twelve ? 5 : 4, w = W / cols, bw = w - 76, hh = 68, boxes = [], lines = [], X0 = (k) => k * w + 8, k2 = twelve ? 2 : 1;
    const ys = { up: [H * 0.13, H * 0.31], low1: twelve ? [0.53, 0.66, 0.79, 0.92].map((n) => n * H) : [H * 0.66, H * 0.86], low2: [H * 0.6, H * 0.86], low: [H * 0.66, H * 0.86], semi: [H * 0.32, H * 0.62], final: [H * 0.47] };
    const put = (name, k, words) => ys[name].forEach((y, n) => boxes.push(matchBox(at[name]?.[n] || null, px(X0(k), y, bw, hh), words?.[n])));
    const link = (k, y, to, y2, cls) => { const x1 = X0(k) + bw, x2 = X0(to); lines.push(line(`M${x1} ${y}C${x1 + 60} ${y} ${x2 - 60} ${y2} ${x2} ${y2}`, cls)); };
    const loser = T("Verlierer oben", "Loser above"), low = T("Sieger unten", "Winner below"), upper = T("Sieger oben", "Winner above");
    const seed = (list) => list.map((p) => p.map((n) => T("Platz {n}", "Seed {n}", { n })));
    put("up", 0, seed([[1, 4], [2, 3]]));
    put("low1", 0, seed(twelve ? [[5, 11], [6, 12], [7, 9], [8, 10]] : [[5, 8], [6, 7]]));
    if (twelve) put("low2", 1, [[low, low], [low, low]]);
    put("low", k2, [[loser, low], [loser, low]]);
    put("semi", k2 + 1, [[upper, low], [upper, low]]);
    put("final", k2 + 2, [["–", "–"]]);
    if (twelve) ys.low1.forEach((y, n) => link(0, y, 1, ys.low2[n === 0 || n === 3 ? 0 : 1], ""));
    (twelve ? ys.low2 : ys.low1).forEach((y, n) => link(k2 - 1, y, k2, ys.low[1 - n], ""));
    ys.up.forEach((y, n) => (link(0, y, k2, ys.low[n], "dash"), link(0, y, k2 + 1, ys.semi[n], "go")));
    ys.low.forEach((y, n) => link(k2, y, k2 + 1, ys.semi[1 - n], ""));
    ys.semi.forEach((y) => link(k2 + 1, y, k2 + 2, ys.final[0], "go"));
    return [sheet(W, H, lines), boxes, h("span", { class: "rcp-lane", style: { left: "8px", top: "0px" } }, T("Oben", "Upper side")), h("span", { class: "rcp-lane", style: { left: "8px", top: Math.round(ys.low1[0] - 68) + "px" } }, T("Unten", "Lower side")), winner(e, b, X0(k2 + 2), ys.final[0] + 56, bw)];
  }

  /** the bracket of a cup at one of its stages. o.wide: how wide the picture is, o.high: what is left below the stages */
  function bracketPage(e, i, o) {
    const at = Math.max(0, Math.min(Number(i) || 0, e.format.stages.length - 1)), part = e.format.parts.find((p) => at >= p.from && at <= p.to), W = o.wide, H = o.high || 660;
    const b = e.entry?.draw ? Cups.bracket(e.entry.draw, e.entry.rounds) : null;
    const body = part.rule === "ko" || part.rule === "one" ? tree(e, b, W, H) : part.rule === "groups" ? groups(e, b, at) : part.rule === "hybrid" ? second(e, b, at, W, H) : records(e, b, at, W, H);
    return h("div", { class: ["rcp screen", o.hub && "hub", o.wide < 1500 && "slim"] }, rail(e, o, at), h("div", { class: "rcp-view" }, part.rule === "groups" ? body : sized(body, W)));
  }
  /** a bracket is laid out for one width; when the window gets narrower while it is open, it gets smaller as a whole */
  function sized(body, W) {
    const box = h("div", { class: "rcp-sheet" }, body);
    if (typeof ResizeObserver === "function") new ResizeObserver(() => { const w = box.clientWidth; box.style.transform = w && w < W - 2 ? `scale(${w / W})` : ""; }).observe(box);
    return box;
  }
  const bracketSub = (e) => [tierWord(e), `${e.mode}v${e.mode}`, e.entry?.draw ? "" : e.soon || !isOpen(e) ? "" : T("Ausgelost wird mit deiner Anmeldung", "The draw is made when you enter")].filter(Boolean).join("  ·  ");

  // ------------------------------------------------------------------ the filter

  const only = (o, draw) => h("button", { class: ["rcp-only", S.only && "on"], "data-focus-key": `${o.key}/only`, "aria-pressed": String(S.only), onclick: () => ((S.only = !S.only), draw()) }, h("s"), T("Nur offene", "Open only"));
  const MODES = [["0", L("Alle", "All")], ["1", "1v1"], ["2", "2v2"], ["3", "3v3"]].map(([id, title]) => ({ id, title }));

  road.showCup = (id, view) => {
    road.pageView.cups = view || "cups";
    road.cupBack?.(); // (a bracket that is open would hide it)
    if (!id) return;
    S.sel[road.pageView.cups] = id;
    // a link leads to its cup, whatever was filtered before
    S.mode = 0;
    S.only = false;
  };
  road.cups = { S, MODES, only, page: (part, o) => (part === "archive" ? archivePage(o) : cupsPage(part, o)), bracket: bracketPage, bracketSub, nameOf, find: (id) => [...(road.scene()?.events || []), ...(road.scene()?.rlcsAhead || [])].find((e) => e.id === id) || null, placed };
};
