"use strict";

/**
 * The Broadcast design, made by slipz (PR 124): the career's first screen. The arena stays open in the middle, on the left
 * what happens now with the week under it, at the bottom four tiles: ranked, the next decision, the next tournament, the
 * browser. It stands in for ui/root.js; the menus themselves are in the bar at the top (top.js).
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t, safe } = ig;

  const road = () => (RLC.road && typeof RLC.road.board === "function" ? RLC.road : null);
  const list = (/** @type {any} */ x) => (Array.isArray(x) ? x : []);
  const shows = (/** @type {string} */ id) => {
    const tab = RLC.shell.tabs.get(id);
    return !!tab && (!tab.visible || !!safe(() => tab.visible(), false));
  };
  /** the first of these pages this career has */
  const openFirst = (/** @type {string[]} */ ...ids) => {
    const id = ids.find(shows);
    if (id) ig.openPage(id);
  };

  // ------------------------------------------------------------------ what the tiles tell

  /**
   * The next tournament the player is in, from everywhere: Road to Pro, the hosted ones, their 1v1 and 2v2, the club's
   * next match. And the days of the week something is on. Asked for several times a second: worked out once per state of
   * the career.
   * @type {{ key: string, best: any, days: Map<string, string[]>, board: any, scene: any, season: number, split: any }}
   */
  let known = { key: "", best: null, days: new Map(), board: null, scene: null, season: 1, split: null };
  /** @param {any} c the career @param {any} f its facts (ig.facts) */
  function ahead(c, f) {
    const key = [ig.world(), roadNews, c.currentDate, ctx.i18n.language()].join("|");
    if (known.key === key) return known;
    const r = road();
    const board = r ? safe(() => r.board(), null) : null;
    const scene = r ? safe(() => r.scene(), null) : null;
    const today = c.currentDate || "";
    const inDays = (/** @type {any} */ iso) => (today && iso ? Math.max(0, Math.round((Date.parse(iso) - Date.parse(today)) / 864e5)) : 999);
    const season = (board && board.season) || c.season || 1;
    /** the season belongs to the name, unless it says one already @param {any} name @param {any} n @param {string} [stage] */
    const named = (name, n, stage) => {
      const x = String(name || "").trim();
      const full = x && !/\b(s\d+|season\s*\d+|20\d{2}([/-]\d{2,4})?)\b/i.test(x) ? `${x} S${n}` : x;
      return stage && !full.toLowerCase().includes(stage.toLowerCase()) ? `${full} · ${stage}` : full;
    };
    /** @type {any[]} */ const found = [];
    /** @type {Map<string, string[]>} */ const days = new Map();
    const mark = (/** @type {any} */ iso, /** @type {any} */ name) => {
      if (typeof iso !== "string" || !name) return;
      const k = iso.slice(0, 10);
      const on = days.get(k) || [];
      if (!on.includes(name)) days.set(k, [...on, name]);
    };
    for (const cup of list(board && board.mine)) {
      const full = list(scene && scene.events).find((x) => x && x.id === cup.id);
      const d = typeof cup.days === "number" ? Math.max(0, cup.days) : inDays(cup.start);
      found.push({ source: "road", id: cup.id, title: named(cup.title, season), start: cup.start, days: d, live: !!(cup.due || cup.live || d === 0), ev: { name: cup.title, kind: cup.kind, tier: cup.tier, mode: cup.mode }, prize: full && full.prize });
      mark(cup.start, cup.title);
    }
    for (const e of list(scene && scene.events)) {
      if (!e || !e.auto || e.eligibility || (e.state && e.state.code === "done") || (e.end && e.end < today) || found.some((x) => x.id === e.id)) continue;
      found.push({ source: "road", id: e.id, title: named(e.title || e.name, e.season || season), start: e.start, days: inDays(e.start), live: !!(e.start && e.start <= today), ev: e, prize: e.prize });
    }
    for (const x of list(board && board.next)) mark(x && x.when, x && r.X(x.title));
    const box = safe(() => ctx.game.snapshot().rlcCore.plugins.tournaments, null);
    for (const x of list(box && box.list)) {
      if (!x || !["announced", "running"].includes(x.status) || !(x.userIn || x.userInvite === "accepted" || x.own || (x.mixed && x.mixed.me))) continue;
      found.push({ source: "hosted", id: x.id, title: named(x.name, x.season || season), start: x.startDate, days: inDays(x.startDate), live: x.status === "running", ev: { name: x.name, kind: x.preset || x.kind, tier: x.tier, mode: x.teamSize || 3 }, prize: x.prize });
      mark(x.startDate, x.name);
    }
    const mine = new Set(list(c.duels && c.duels.sides).filter((x) => x && x.entry).map((x) => x.id));
    for (const e of list(c.duels && c.duels.events)) {
      if (!e || !mine.size || e.stage === "done" || !e.startDate || (e.endDate && e.endDate < today) || (Array.isArray(e.teamIds) && !e.teamIds.some((/** @type {any} */ id) => mine.has(id)))) continue;
      found.push({ source: "duels", id: e.id, title: named(e.name || `RLCS ${e.mode}v${e.mode}`, (c.duels && c.duels.season) || season), start: e.startDate, days: inDays(e.startDate), live: e.startDate <= today, ev: { name: e.name || `RLCS ${e.mode}v${e.mode}`, kind: e.kind || "open", mode: e.mode } });
    }
    if (f.next && f.next.event) found.push({ source: "match", id: "next", title: named(f.next.event, season), start: "", days: f.next.days, live: f.next.days === 0, vs: f.next.tag, ev: { name: f.next.event } });
    found.sort((a, b) => Number(b.live) - Number(a.live) || a.days - b.days || (String(a.start) < String(b.start) ? -1 : 1));
    // the matches of the player's own sides in these seven days
    const sides = new Set([c.userTeamId, ...mine]);
    const last = today ? new Date(Date.parse(today + "T12:00:00Z") + 6 * 864e5).toISOString().slice(0, 10) : "";
    for (const m of list(c.fixtures)) if (m && !m.played && m.date >= today && m.date <= last && (sides.has(m.homeId) || sides.has(m.awayId)) && !(ig.theirs && ig.theirs(m, c))) mark(m.date, t(L("Spieltag", "Match day")));
    const now = board && board.chronicle && board.chronicle.now;
    known = { key, best: found[0] || null, days, board, scene, season, split: (now && now.split) || null };
    return known;
  }

  /** Road to Pro's side of it: its pages load it when they open, this screen asks once whenever something changed */
  let roadNews = 0;
  let roadOf = "";
  let roadWas = "";
  function askRoad() {
    const r = RLC.road;
    const now = ig.world();
    if (!r || now === roadOf || typeof r.loadView !== "function" || !shows("road-to-pro.page")) return;
    roadOf = now;
    Promise.resolve(r.loadView()).then(() => {
      const is = JSON.stringify(safe(() => r.board(), null));
      if (is === roadWas) return;
      roadWas = is;
      roadNews++;
      if (ig.state.front === "home/root") ig.sync();
    }, () => {});
  }

  /** the ranked numbers come from the main side: asked for when the screen opens, on a new day and after a match */
  let ladder = /** @type {any} */ (null);
  let ladderKey = "";
  let ladderAt = 0;
  function askLadder(/** @type {any} */ c) {
    const rk = RLC.ranked;
    if (!rk || typeof rk.view !== "function" || !shows("ranked.play")) return void (ladder = null);
    const key = [c.userPlayerId, c.userTeamId, c.currentDate].join("|");
    if (key === ladderKey && Date.now() - ladderAt < 5000) return;
    if (key !== ladderKey) ladder = null;
    ladderKey = key;
    ladderAt = Date.now();
    Promise.resolve(rk.view()).then((v) => {
      if (key !== ladderKey || JSON.stringify(v) === JSON.stringify(ladder)) return;
      ladder = v;
      if (ig.state.front === "home/root") ig.sync();
    }, () => {});
  }
  /** the playlist that says most: a rank that stands (the best one), then one that is being placed, then any */
  function bestMode() {
    /** @type {any[]} */ const list = [];
    for (const m of [2, 3, 1]) {
      const x = ladder && ladder.modes && ladder.modes[m];
      if (!x) continue;
      const done = !!(x.placement && x.placement.done) || (x.placement == null && x.mmr != null);
      list.push({ ...x, mode: m, done, step: done ? 2 : x.placement && x.placement.played ? 1 : 0 });
    }
    return list.sort((x, y) => y.step - x.step || Number(y.mmr || 0) - Number(x.mmr || 0))[0] || null;
  }

  // ------------------------------------------------------------------ the parts

  const go = (/** @type {string} */ key, /** @type {any} */ label, /** @type {() => void} */ run, /** @type {string} */ cls = "") => h("button", { class: ["bos-mini-btn", cls], "data-focus-key": "ig/root/" + key, onclick: run }, h("span", null, t(label)), ctx.icon("chevron", 14));
  const tile = (/** @type {any} */ o) =>
    h(
      "div",
      { class: ["bos-tile mv", o.cls], style: { "--i": o.i } },
      h("div", { class: "bos-t-head" }, h("span", null, t(o.head)), o.tag ? h("span", { class: o.tone || "" }, typeof o.tag === "string" ? o.tag : t(o.tag)) : null),
      h("div", { class: ["bos-t-main", !o.art && "stack"] }, o.art ? h("div", { class: "bos-t-info" }, o.body) : o.body, o.art ? h("div", { class: ["bos-t-art", o.frame && "ev-badge"] }, o.art) : null),
      o.more || null,
      h("div", { class: "bos-t-foot" }, o.foot, o.go)
    );
  const words = (/** @type {any} */ title, /** @type {any} */ copy) => [h("h3", { class: "bos-t-h" }, title), h("p", { class: "bos-t-copy" }, copy)];

  function ranked(/** @type {any} */ f) {
    const x = bestMode();
    if (!x)
      return tile({ i: 0, cls: "featured", head: L("Saison", "Season"), tag: ig.seasonName(f.season), tone: "gold", art: ctx.icon("medal", 40), body: [h("div", { class: "bos-t-big" }, f.ovr ? `OVR ${f.ovr}` : f.tag || f.name), h("div", { class: "bos-t-sub" }, f.club || t(L("Ohne Verein", "Free agent")))], foot: h("span", null, f.date), go: go("tile-1", L("Spielen", "Play"), ig.toPlay) });
    const p = x.done ? null : x.placement || { played: 0, of: 10 };
    // the last five of this playlist, the newest on the right (the log has it first)
    const form = list(ladder.log).filter((r) => r && r.mode === x.mode).slice(0, 5).reverse();
    const label = x.done && x.tier != null ? safe(() => RLC.ranked.rankLabel(x.tier, x.div), "") : t(L("Platzierung", "Placement"));
    return tile({
      i: 0, cls: "featured", head: L("Ranked", "Ranked"), tag: p ? `${x.mode}v${x.mode} ${p.played}/${p.of}` : `${x.mode}v${x.mode}`, tone: "gold",
      art: safe(() => RLC.ranked.emblem(x.done && x.tier != null ? x.tier : -1, 54), null) || ctx.icon("medal", 40),
      body: [h("div", { class: "bos-t-big" }, x.mmr == null ? "–" : Math.round(Number(x.mmr)).toLocaleString("en-US")), h("div", { class: "bos-t-sub" }, `${x.mode}v${x.mode} ${label}`), h("div", { class: "bos-t-mono" }, ig.places({ regionPos: x.regionPos, region: x.region || (ladder && ladder.region), worldPos: x.worldPos != null ? x.worldPos : x.pos }) || "MMR")],
      more: p ? h("div", { class: "bos-place-row" }, h("div", { class: "bos-place-pips" }, Array.from({ length: Math.max(1, Number(p.of) || 10) }, (_, i) => h("i", { class: i < p.played && "on" }))), h("span", { class: "bos-place-lbl" }, `${p.played}/${p.of}`)) : null,
      foot: form.length ? h("div", { class: "bos-wl-wrap" }, h("span", { class: "bos-wl-lbl" }, t(L("Letzte", "Latest"))), h("div", { class: "bos-wl-pips" }, form.map((r) => h("em", { class: r.won ? "w" : "l" }, t(r.won ? L("S", "W") : L("N", "L")))))) : h("span", null, t(L("Noch keine Spiele", "No recent games"))),
      go: go("tile-1", L("Spielen", "Queue"), () => ig.openPage("ranked.play")),
    });
  }

  /** Road to Pro's next decision; in other careers the next match */
  function decision(/** @type {any} */ f, /** @type {any} */ d, /** @type {any} */ a) {
    const r = a.board ? road() : null;
    const x = r ? list(a.board.next)[0] : null;
    const X = (/** @type {any} */ v) => (r ? String(safe(() => r.X(v), "") || "") : "");
    const hot = !!x && x.level >= 2;
    const title = x ? X(x.title) : d.over ? t(L("Saison beendet", "Season complete")) : f.next ? "vs " + f.next.name : t(L("Kein Match angesetzt", "No match scheduled"));
    const copy = x ? X(x.text) : d.over ? t(L("Neue Saison, neue Titel", "New season, new titles")) : f.next ? [f.next.event, d.choices.length ? t(L("Heute", "Today")) : `${ig.when(f.next.days)} · ${f.next.date}`].filter(Boolean).join(" · ") : t(L("Match, Ranked, Training", "Match, ranked, training"));
    const points = r && a.board.race ? a.board.race.points || 0 : null;
    const six = a.scene && a.scene.six && a.scene.six.rank;
    const run = () => {
      if (x && x.act) return r.act(x.act.action, x.act.payload);
      if (x && x.go) return r.go(x.go);
      openFirst("road-to-pro.page", "hub.season");
    };
    return tile({
      i: 1, cls: hot ? "urgent" : "", head: r ? L("Road to Pro", "Road to Pro") : L("Karriere", "Career"),
      tag: hot ? L("Aktion offen", "Action due") : six ? `6Mans ${six}` : a.split ? `Split ${a.split}` : ig.seasonName(f.season), tone: hot ? "gold" : "",
      body: words(title, copy), foot: h("span", null, points != null ? t(L("{n} RLCS-Punkte", "{n} RLCS points"), { n: points.toLocaleString("en-US") }) : f.date),
      go: go("tile-2", x && x.button ? x.button : r ? L("Öffnen", "Open") : L("Saison", "Season"), run, hot ? "solid" : ""),
    });
  }

  function tournament(/** @type {any} */ f, /** @type {any} */ a) {
    const x = a.best;
    const run = () => {
      if (x && x.source === "road" && road()) return RLC.road.go({ tab: "cups", event: x.id });
      if (x && x.source === "hosted") return openFirst("tournaments.main");
      openFirst(...(x ? [] : ["road-to-pro.cups"]), "hub.season", "tournaments.main");
    };
    const when = !x ? "" : x.live ? t(L("Heute", "Today")) : x.days < 999 ? ig.when(x.days) : "";
    return tile({
      i: 2, head: x ? L("Nächstes Turnier", "Next event") : L("Wettbewerbe", "Competitions"), tag: x ? (x.live ? L("Heute", "Today") : L("Gemeldet", "Entered")) : L("Offen", "Open"), tone: x ? (x.live ? "gold" : "green") : "",
      art: x ? ctx.ui.eventLogo(x.ev) : ctx.icon("trophy", 40), frame: true,
      body: words(x ? x.title : t(L("Kein Turnier gemeldet", "No event entered")), x ? (x.prize ? `${t(L("Preisgeld", "Prize money"))}: ${ctx.ui.money(x.prize, { full: true })}` : x.vs ? "vs " + x.vs : when) : t(L("Vom offenen Cup bis zur RLCS", "From the open cup to the RLCS"))),
      foot: h("span", null, x ? when : f.date), go: go("tile-3", x ? L("Turnier", "Event") : L("Ansehen", "Browse"), run),
    });
  }

  function comms(/** @type {any} */ f, /** @type {any} */ a) {
    const has = !!RLC.browser;
    const n = has ? Number(safe(() => RLC.browser.unread(), 0)) || 0 : 0;
    const inbox = RLC.shell.tabs.get("hub.inbox");
    const mails = inbox ? safe(() => ig.tabBadge(inbox), 0) : 0;
    const free = a.board && a.board.today ? a.board.today.free : null;
    const said = [n ? t(n === 1 ? L("1 neue Nachricht", "1 new message") : L("{n} neue Nachrichten", "{n} new messages"), { n }) : "", typeof mails === "number" && mails ? t(mails === 1 ? L("1 Mail im Büro", "1 mail in the office") : L("{n} Mails im Büro", "{n} mails in the office"), { n: mails }) : ""].filter(Boolean).join(" · ");
    return tile({
      i: 3, head: L("Browser", "Browser"), tag: has && RLC.shell.mode === "keyboard" ? "B" : "", tone: "bos-kbd",
      body: words(t(L("Y, Streams und Chats", "Y, streams and chats")), said || t(L("Y, YouTube, Twitch, BoosTok und Discord", "Y, YouTube, Twitch, BoosTok and Discord"))),
      more:
        free != null
          ? h("div", { class: "bos-slots-row" }, h("span", null, t(L("Heute frei", "Free today"))), h("div", { class: "bos-slot-pips" }, [0, 1, 2].map((i) => h("i", { class: i < free && "on" }))), h("b", null, `${free}/3`))
          : typeof f.money === "number" ? h("div", { class: "bos-slots-row" }, h("span", null, t(f.player ? L("Vermögen", "Wealth") : L("Budget", "Budget"))), h("b", { class: "gold" }, ctx.ui.money(f.money, { full: true }))) : null,
      foot: h("span", null, has ? t(L("Browser", "Browser")) : ""),
      go: go("tile-4", L("Öffnen", "Open"), () => (has ? RLC.browser.open() : ig.toLevel("social"))),
    });
  }

  /** seven days from today, a mark on those something is on; a day opens the calendar there, as the week in Play does */
  function week(/** @type {any} */ c, /** @type {any} */ a, /** @type {any} */ d) {
    const from = Date.parse(c.currentDate + "T12:00:00Z");
    if (!Number.isFinite(from)) return null;
    const name = new Intl.DateTimeFormat(ctx.i18n.locale(), { weekday: "short", timeZone: "UTC" });
    const opens = ig.hasCalendar();
    return h(
      "div",
      { class: ["bos-cal-strip", d.busy && "run"] },
      Array.from({ length: 7 }, (_, i) => {
        const day = new Date(from + i * 864e5);
        const iso = day.toISOString().slice(0, 10);
        const on = a.days.get(iso) || [];
        return h(opens ? "button" : "div", { class: ["bos-cal-day", !i && "today", on.length && "has-ev"], "data-focus-key": opens ? "ig/root/day/" + i : null, onclick: opens ? () => ig.toCalendar(iso) : null, title: on.join(" · ") || null }, h("small", null, name.format(day).replace(".", "")), h("b", null, String(day.getUTCDate())), on.length ? h("i", { class: "bos-cal-bang", "aria-label": on.join(", ") }, "!") : null);
      })
    );
  }

  function hero(/** @type {any} */ c, /** @type {any} */ f, /** @type {any} */ d, /** @type {any} */ a) {
    const x = list(a.board && a.board.next)[0];
    const today = d.choices.length > 0;
    const best = a.best;
    const when = !best ? "" : best.live ? t(L("Heute", "Today")) : best.days < 999 ? ig.when(best.days) : "";
    const title = d.over ? L("Saison beendet", "Season complete") : today ? (f.next ? "vs " + f.next.name : L("Es ist Spieltag", "Match day is live")) : x && x.level >= 2 ? L("Entscheidung offen", "Action on the grid") : L("Bereit für die Arena", "Ready for the grid");
    const free = a.board && a.board.today ? a.board.today.free : null;
    const sub = today && f.next ? [f.next.event, f.date, t(L("Heute ist Spieltag", "Match day today"))] : [f.date, free != null ? t(L("{n} von 3 Zeiten frei", "{n} of 3 daily slots open"), { n: free }) : "", best ? best.title : t(L("Kämpfe um Titel, klettere im Ranking", "Fight for titles, climb the rankings"))];
    const running = !!(d.s.next || d.s.running);
    const main = d.over ? L("Neue Saison", "Next season") : today ? L("Match spielen", "Play match") : running ? L("Anhalten", "Stop") : L("Tag vor", "Advance day");
    // friends of a shared career play and decide together: Play knows how (ui/home.js)
    const shared = !!(ig.shared && ig.shared(today, { run: () => {} })) || !!(ig.guestOf && ig.guestOf());
    const press = () => (shared ? ig.toPlay() : d.over || today ? ig.quick() : d.s.next ? RLC.career.next() : RLC.career.advance());
    return h(
      "section",
      { class: "bos-hero mv" },
      h("div", { class: "bos-hero-pill" }, h("span", { class: "bos-pill-stage" }, [ig.seasonName(a.season), a.split ? `Split ${a.split}` : ""].filter(Boolean).join(" · ")), h("i", { class: "bos-pill-sep", "aria-hidden": "true" }), best ? h("span", { class: "bos-pill-logo" }, ctx.ui.eventLogo(best.ev)) : null, h("span", { class: "bos-pill-next" }, best ? [`${t(L("Nächstes", "Next"))}: ${best.title}`, when].filter(Boolean).join(" · ") : t(L("Kein Turnier gemeldet", "No event entered")))),
      h("h1", { class: "bos-hero-title" }, typeof title === "string" ? title : t(title)),
      ig.wornLine("bos-worn"),
      h("p", { class: "bos-hero-sub" }, sub.filter(Boolean).join(" · ")),
      h(
        "div",
        { class: "bos-hero-cta" },
        h("button", { class: "bos-btn-primary", "data-focus-key": "ig/root/main", "data-focus-default": "1", onclick: press }, ctx.icon(shared ? "play" : today ? "play" : d.over ? "trophy" : running ? "pause" : "calendar", 19), h("span", null, t(shared ? L("Spielen", "Play") : main))),
        h("button", { class: "bos-btn-ghost", "data-focus-key": "ig/root/modes", onclick: ig.toPlay }, ctx.icon("medal", 17), h("span", null, t(L("Spielmodi", "Play modes")))),
        h("button", { class: "bos-btn-ghost", "data-focus-key": "ig/root/cups", onclick: () => openFirst("road-to-pro.cups", "hub.season") }, ctx.icon("trophy", 17), h("span", null, t(L("Cups & RLCS", "Cups & RLCS"))))
      ),
      week(c, a, d)
    );
  }

  /** the performance mode, the same setting as in the settings (core/lite) */
  function performance_() {
    const on = RLC.settings.get("core", "lite") === true;
    return h("button", { class: ["bos-perf-pill", on && "on"], "data-focus-key": "ig/root/lite", title: t(L("Weniger Bewegung und Effekte, mehr FPS", "Less motion and effects, more FPS")), onclick: () => RLC.settings.set("core", "lite", !on).then(() => ig.sync(), (/** @type {any} */ e) => ctx.ui.toast(e.message, "error")) }, h("span", null, t(L("Performance-Modus", "Performance mode"))), h("i", { class: ["bos-perf-sw", on && "on"] }));
  }

  ig.screens.set("home/root", {
    cls: "bos-home",
    shot: "homeTiles",
    sig: () => {
      const c = ig.career();
      const f = ig.facts();
      if (!c || !f) return "";
      const d = ig.day();
      const a = ahead(c, f);
      return JSON.stringify([f, ig.worn(), a.key, d.choices.length, d.busy, d.s.running, d.s.next, d.over, ig.companySig && ig.companySig(), ig.visitingSig && ig.visitingSig(), RLC.browser ? safe(() => RLC.browser.unread(), 0) : 0, safe(() => ig.tabBadge(RLC.shell.tabs.get("hub.inbox")), 0), RLC.settings.get("core", "lite") === true, ladder && ladder.modes]);
    },
    draw(el) {
      const c = ig.career();
      const f = ig.facts();
      if (!c || !f) return;
      askLadder(c);
      askRoad();
      const d = ig.day();
      const a = ahead(c, f);
      const party = (ig.company && ig.company()) || (ig.visiting && ig.visiting()) || null;
      el.append(hero(c, f, d, a), performance_(), party ? h("div", { class: "bos-party-slot" }, party) : "", h("div", { class: "bos-bento" }, ranked(f), decision(f, d, a), tournament(f, a), comms(f, a)));
    },
    back: () => ig.system(),
    action: (a) => (a === "aux" && !RLC.shell.contextHints.has("rlc.note") ? (ig.quick(), true) : false),
    hints: () => [["confirm", L("Auswählen", "Select")], ["aux", L("Schnelles Match", "Quick match")], ["menuL", L("Alle Seiten", "All pages")], ["pages", L("Menü wechseln", "Next menu")], ["back", L("Spielmenü", "Game menu")], ...(RLC.shell.sideAvailable ? [["menuR", L("Freunde", "Friends")]] : [])],
  });
};
