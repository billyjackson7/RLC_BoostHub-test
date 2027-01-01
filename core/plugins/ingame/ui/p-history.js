"use strict";

/**
 * RLCS History inside Rocket League: starting a career in one of the recorded seasons (season, club, your player), and
 * the events of such a career with their groups, Swiss tables and brackets. The data and the start are the plugin
 * "historical" (RLC.historical); the bracket, the match boxes and the matches' own pages are the season's (ig.comp).
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig || !ig.kit || !ig.tools) return;
  const { h, L, t, g, safe } = ig;
  const H = () => RLC.historical;
  const day = (/** @type {string} */ iso) => (iso ? safe(() => g("fmtDate")(iso), iso) : "–");
  const crest = (/** @type {any} */ x) => (x && x.logo ? H().crestImg(x.logo) : ctx.icon("shield", 34));

  // ------------------------------------------------------------------ a new career

  let step = "club";
  /** @type {any} */ let info = null;
  /** @type {any} */ let f = null;
  /** @type {any[]} */ let clubs = [];
  let rev = 0;
  /** @type {any} */ let picked = null;
  let making = false;
  const seasonOf = () => info.seasons.find((/** @type {any} */ x) => x.key === f.era) || info.seasons[0];
  const region = (/** @type {string} */ r) => H().text.REGION[r] || r;
  const draw = () => (rev++, page.draw());

  /** where the line of steps stands (career-setup): 2 the club or region, 3 the details */
  function stand() {
    const F = RLC.careerStart;
    const now = ig.over === "tab/over.history" ? step : null;
    if (!F || (F.past || null) === now) return;
    F.past = now;
    F.draw();
  }
  function to(/** @type {string} */ next) {
    step = next;
    ctx.focus.unmark();
    draw();
    stand();
  }
  async function loadClubs() {
    const want = f.era + f.region;
    const list = await H().clubsOf(f);
    if (want !== f.era + f.region) return;
    clubs = list;
    draw();
  }
  async function start() {
    if (making) return;
    making = true;
    draw();
    const r = await H().create(f);
    making = false;
    if (!r) return draw();
    ig.leaveOver();
    ig.openSave(r.id);
  }
  /** the Road to Pro: the region decides who watches you */
  const regionView = () => {
    const ld = ig.listDetail({
      id: "hist/region",
      items: seasonOf().regions.map((/** @type {string} */ r) => ({ r })),
      key: (x) => x.r,
      onPick: (x) => f.region !== x.r && ((f.region = x.r), (clubs = []), loadClubs()),
      row: (x) => ({ art: ctx.icon("globe", 32), title: t(region(x.r)), side: t(L("Wählen", "Select")) }),
      run: (x) => ((f.region = x.r), to("form")),
      detail: () => [
        ig.panel(L("So läuft es", "How it goes"), ...H().text.way(f).map((/** @type {any[]} */ [title, text], /** @type {number} */ i) => h("p", { class: "hs-way" }, h("i", null, String(i + 1)), h("b", null, t(title)), h("span", null, t(text))))),
        clubs.length ? ig.panel(t(H().text.creator(f) ? L("{n} Vereine", "{n} clubs") : L("{n} Vereine schauen dir zu", "{n} clubs are watching you"), { n: clubs.length }), h("div", { class: "hs-watch" }, clubs.slice(0, 12).map(crest))) : null,
      ],
    });
    return { left: { title: L("Region wählen", "Choose your region"), nodes: ig.scroll("hist/region", ld.list) }, right: { nodes: ld.detail } };
  };

  const clubView = () => {
    const items = clubs.map((c) => ({ ...c }));
    if (!items.length) return { left: { nodes: ig.empty("shield", L("Clubs werden geladen …", "Loading the clubs …")) } };
    const ld = ig.listDetail({
      id: "hist/club/" + f.era + f.region,
      items,
      key: (c) => c.key,
      onPick: (c) => (f.club = c.key),
      row: (c) => ({ art: crest(c), title: c.name, sub: c.players.slice(0, 3).map((/** @type {any} */ p) => p.name).join(", "), side: h("b", null, String(c.strength)) }),
      run: (c) => ((f.club = c.key), to("form")),
      detail: (c) => ig.panel(null, h("div", { class: "hs-club" }, crest(c), h("div", null, h("b", null, c.name), h("small", null, `${t(region(f.region))} · ${seasonOf().label}`))), ig.kv(c.players.map((/** @type {any} */ p) => [p.name + (p.age ? ` (${p.age})` : ""), String(p.rating)])), c.qualifier ? ig.line(L("Startet in den offenen Qualifikationen.", "Starts in the open qualifiers."), "dim") : null),
    });
    return { left: { nodes: ig.scroll("hist/club", ld.list) }, right: { nodes: ld.detail } };
  };

  const formView = () => {
    const o = H().options(info, !!f.road);
    const c = clubs.find((x) => x.key === f.club) || {};
    const set = (/** @type {string} */ k) => (/** @type {any} */ v) => ((f[k] = v), draw());
    const nations = Object.keys(safe(() => g("preFlags"), null) || {}).sort();
    const nat = (/** @type {string} */ n) => String(safe(() => g("nationText")(n), n) || n);
    const player = f.mode === "player";
    const road = f.road;
    const setRoad = (/** @type {string} */ k) => (/** @type {any} */ v) => ((road[k] = v), draw());
    const subs = road ? H().subRegions(f) : [];
    const head = (/** @type {string} */ id, /** @type {any} */ title) => ({ id, head: title });
    const v = ig.tools.values("hist/form", [
      H().people && H().people(info, f).length ? { id: "profile", type: "pick", label: L("Profil", "Profile"), value: f.carry || "", options: H().people(info, f), set: (/** @type {any} */ v) => (H().useProfile(info, f, v), draw()), about: L("Nimmt Name, Angaben und Auto-Presets aus einer anderen Karriere.", "Takes name, details and car presets from another career.") } : null,
      { id: "name", type: "text", max: 24, label: L("Dein Name", "Your name"), value: f.playerName, set: set("playerName"), hold: player ? L("Du", "You") : L("Manager", "Manager") },
      nations.length ? { id: "nation", type: "pick", label: L("Land", "Country"), value: f.playerNation, options: [{ value: "", label: L("Keine Angabe", "Not set") }, ...nations.map((n) => ({ value: n, label: nat(n) }))], set: set("playerNation") } : null,
      player ? { id: "age", type: "num", label: L("Alter", "Age"), min: road ? 13 : 15, max: road ? 25 : 30, step: 1, value: f.playerAge, set: set("playerAge") } : null,
      player && !road ? { id: "rating", type: "num", label: L("Startstärke", "Starting rating"), min: info.rating.min, max: info.rating.max, step: 1, jump: 5, value: f.playerRating, set: set("playerRating"), about: c.strength ? t(L("Dein Club spielt etwa auf {n}.", "Your club plays at about {n}."), { n: c.strength }) : null } : null,
      subs.length ? { id: "sub", type: "pick", label: L("Herkunft", "Where from"), value: road.rtpSubRegion, options: subs.map((/** @type {string} */ x) => ({ value: x, label: x })), set: setRoad("rtpSubRegion") } : null,
      ...(road ? H().text.RANKS.map((/** @type {any[]} */ [k, label, mode, min, max]) => ({ id: k, type: "num", label, min, max, step: 5, jump: 60, value: road[k], fmt: (/** @type {number} */ n) => H().setup().mmrLabel(n, mode).split(" · ")[1], set: setRoad(k), about: L("Dein Rang in Ranked am ersten Tag. Danach zählt nur, was du spielst.", "Your rank in ranked on the first day. After that only what you play counts.") })) : []),
      road && !road.creatorOnly && H().setup().startLabel ? { id: "start", type: "num", label: L("Startstärke", "Starting rating"), min: H().setup().NO_START, max: 92, step: 1, jump: 5, value: road.rtpHype || H().setup().NO_START, fmt: (/** @type {number} */ n) => H().setup().startLabel(H().setup().startOf(n)), set: (/** @type {number} */ n) => ((road.rtpHype = H().setup().startOf(n)), draw()), about: H().setup().startNote(road.rtpHype) } : null,
      road && !road.creatorOnly ? { id: "pace", type: "pick", label: L("Tempo", "Pace"), value: road.rtpPacing, options: o.pacing, set: setRoad("rtpPacing") } : null,
      head("h2", L("Die Saisons und Matches", "The seasons and matches")),
      f.world ? null : { id: "rosters", type: "pick", label: L("Kader", "Rosters"), value: f.rosters, options: o.rosters, set: set("rosters"), about: H().text.ROSTERS[f.rosters] },
      { id: "len", type: "pick", label: L("Serienlänge", "Series length"), value: f.seriesLength, options: o.seriesLength, set: set("seriesLength"), about: L("«Wie damals»: jede Runde so lang wie in der echten Saison.", "\"As it was\": every round as long as in the real season.") },
      { id: "diff", type: "pick", label: L("Schwierigkeit", "Difficulty"), value: f.difficulty, options: o.difficulty, set: set("difficulty") },
      o.botSystem.length ? { id: "system", type: "pick", label: L("Bot-System", "Bot system"), value: f.botSystem, options: o.botSystem, set: set("botSystem"), about: (o.botSystem.find((/** @type {any} */ x) => x.value === f.botSystem) || {}).about } : null,
      { id: "bots", type: "pick", label: L("Bots", "Bots"), value: f.eraBots, options: o.eraBots, set: set("eraBots"), about: L("«Niveau der Zeit»: in den frühen Saisons spielen die Bots schwächer und werden von Saison zu Saison besser.", "\"Level of the time\": the bots play weaker in the early seasons and get better from season to season.") },
      { id: "min", type: "pick", label: L("Spiellänge", "Match length"), value: f.matchLength, options: o.matchLength, set: set("matchLength") },
    ]);
    return { ...v, bar: { say: [road ? [h("strong", null, t(H().text.wayName(f)) + " · " + t(region(f.region)))] : [t(L("Club: ", "Club: ")), h("strong", null, c.name || "")], [t(L("Start: ", "Start: ")), h("strong", null, seasonOf().label)]], cta: { key: "hist/go", icon: "play", title: L("Karriere starten", "Start the career"), busy: making, off: making, run: start } } };
  };

  const page = ig.own("over.history", {
    over: true,
    place: "page",
    title: () => (f && f.road ? (step === "form" ? L("Dein Spieler", "Your player") : H().text.wayName(f)) : step === "form" ? L("Deine Karriere", "Your career") : L("Verein wählen", "Choose a club")),
    sub: () => (info ? [seasonOf().label, f.worldName].filter(Boolean).join(" · ") : ""),
    load: async () => {
      if (!info) {
        info = await H().call("seasons");
        info.profiles = await Promise.resolve(H().call("profiles")).catch(() => []);
        f = H().defaults(info, picked);
        const s = seasonOf();
        if (!s.regions.includes(f.region)) f.region = s.regions[0];
        loadClubs();
      }
      return { ok: true };
    },
    every: 600000,
    sig: () => [step, rev, making],
    parts: () => (info && !f.road && step === "club" ? seasonOf().regions.map((/** @type {string} */ r) => ({ id: r, title: r.toUpperCase() })) : []),
    view: (v, part) => {
      if (step === "club" && part && part !== f.region) {
        f.region = part;
        clubs = [];
        loadClubs();
      }
      return step === "form" ? formView() : f.road ? regionView() : clubView();
    },
    back: () => {
      if (step !== "form") return false;
      to("club");
      return true;
    },
    action: (a, p) => (step === "form" ? ig.tools.turn(a, p) : false),
  });
  // the line of steps goes on over these pages, and is given back when they close
  const before = ig.preFront;
  ig.preFront = () => {
    stand();
    return before ? before() : "";
  };
  if (RLC.careerStart)
    /** a press on the line of steps @param {number} i */
    RLC.careerStart.toStep = (i) => {
      if (i === 2) return to("club");
      RLC.careerStart.s.step = i ? "year" : "role";
      ig.leaveOver();
    };
  RLC.ingame = Object.assign(RLC.ingame || {}, {
    /** what the start page picked: { mode, road, era } @param {any} at */
    historyNew: (at) => {
      picked = at || null;
      step = "club";
      info = null;
      clubs = [];
      page.show();
    },
  });

  // ------------------------------------------------------------------ an event of such a career

  const X = () => ig.comp;
  /** is this one of the recorded events (they have a key of their own), or an event whose format the player changed */
  const is = (/** @type {any} */ e) => !!(e && (e.key || e.fmt) && H() && !e.duel && !e.rlcEvent);
  const roundName = (/** @type {any} */ col, /** @type {number} */ i) => t(H().text.ROUND[col.key] || H().text.ROUND.round, { n: i + 1 });

  const EF = () => (RLC.eventFormats && RLC.eventFormats.groupsOf ? RLC.eventFormats : null);
  /** are the groups of this event brackets (GSL), not tables */
  const inGroups = (/** @type {any} */ e) => !!(EF() && EF().groupsOf(e).length);
  /** which places of a group go on, for an event of today with a format of its own */
  const zones = (/** @type {any} */ e, /** @type {string} */ key) => (EF() && e.fmt && !e.key && ((e.stages || [])[0] || {}).key === key ? (/** @type {number} */ i) => EF().zoneOf(e, i) : null);
  /**
   * The pages of an event: a part for every stage, then the standings.
   * @param {any} p the season's page @param {any} e the event
   * @param {{ fixtures: any[], team: (id: number) => any, me: any, events: any[], now?: () => any }} src where it is looked up (this season or an earlier one)
   */
  function eventPage(p, e, src2) {
    const ev = () => (src2.now && src2.now()) || e;
    const fixtures = () => (typeof src2.fixtures === "function" ? src2.fixtures() : src2.fixtures);
    // (with the playoffs that are still to come, in an event of today with a format of its own)
    const whole = () => (EF() && EF().whole ? EF().whole(ev()) : ev());
    const stages = () => H().stages(whole(), fixtures());
    const word = (/** @type {any} */ s, /** @type {number} */ i, /** @type {any[]} */ all) => {
      const same = all.filter((x) => (x.name || x.kind) === (s.name || s.kind));
      return t(H().text.STAGE[s.name] || H().text.STAGE[s.kind]) + (same.length > 1 ? " " + (same.indexOf(s) + 1) : "");
    };
    // an empty place says who comes: "Winner M8 / GEN"
    const waits = (/** @type {any} */ m, /** @type {number} */ k) => {
      const raw = (whole().slots || []).find((/** @type {any} */ x) => x.id === m.id);
      const ref = raw && (k ? raw.b : raw.a);
      return (ref && (X().feed(ev(), ref) || (ref.seed != null && ev().fmt && !ev().key && X().seedName(ev(), ref)))) || "–";
    };
    const box = (/** @type {any} */ m) => {
      const side = (/** @type {any} */ id, /** @type {number} */ k) => ({ team: id == null ? null : src2.team(id), me: id != null && id === src2.me ? id : null, label: id == null ? waits(m, k) : "–", score: m.score ? m.score[k] : null, win: m.winner != null && m.winner === id });
      const fx = m.fixtureId == null ? null : fixtures().find((/** @type {any} */ x) => x.id === m.fixtureId);
      return { key: "comp/hm/" + m.id, id: m.id, from: m.from || [], done: m.winner != null, a: side(m.a, 0), b: side(m.b, 1), meta: [m.sets ? t(L("Sätze", "Sets")) : `Bo${m.bestOf || 5}`, m.date ? X().day(m.date) : null].filter(Boolean).join(" · "), run: fx && fx.played ? () => p.open(X().matchPage(fx)) : null };
    };
    const table = (/** @type {any[]} */ rows, /** @type {boolean} */ short, /** @type {any} */ zone) =>
      ig.table(
        [{ label: "#", w: "34px" }, { label: L("Team", "Team"), left: true, w: "1fr" }, { label: L("Serien", "Series"), w: "84px" }, ...(short ? [] : [{ label: L("Spiele", "Games"), w: "84px" }])],
        rows.map((r, i) => {
          const x = src2.team(r.id) || {};
          return { me: r.id === src2.me, first: r.id === src2.me, key: "comp/hg/" + r.id, run: () => X().showClub(r.id), cells: [zone && zone(i) ? h("b", { class: "c-in" + (zone(i) === "up" ? " c-up" : "") }, String(i + 1)) : i + 1, h("span", null, X().mark(x), X().nameOf(x)), `${r.w}:${r.l}`, ...(short ? [] : [`${r.gw}:${r.gl}`])] };
        })
      );
    const mine = (/** @type {any[]} */ list) => list.filter((m) => m.a === src2.me || m.b === src2.me);
    return {
      title: e.name,
      wiki: ig.wikiKey(e),
      parts: () => {
        const all = stages();
        const trees = inGroups(ev());
        return [...all.flatMap((s, i) => [{ id: s.key, title: word(s, i, all) }, s.kind === "groups" && trees ? { id: s.key + "-tree", title: L("Gruppen-Baum", "Group bracket") } : null]).filter(Boolean), (ev().standings || []).length || (ev().field || []).length ? { id: "table", title: ev().stage === "done" ? L("Endstand", "Final standings") : L("Teilnehmer", "Field") } : null].filter(Boolean);
      },
      part: (() => {
        const all = stages();
        const s = all.find((x) => x.live) || all.find((x) => !x.done) || all[all.length - 1];
        return s ? s.key : "table";
      })(),
      view: (/** @type {any} */ v, /** @type {string} */ part) => {
        const now = ev();
        const sub = X().days(now.startDate, now.endDate);
        if (/-tree$/.test(part)) {
          const all = stages().flatMap((x) => (x.groups || []).flatMap((/** @type {any} */ g) => g.matches));
          return { title: e.name, sub, full: X().groupBracket(p, now, (/** @type {any} */ m) => box(all.find((x) => x.id === m.id) || { id: m.id, a: m.teamA, b: m.teamB, winner: m.winner, bestOf: m.bestOf })) || [] };
        }
        const s = stages().find((x) => x.key === part);
        if (part === "table" || !s) {
          if (!(now.standings || []).length && !(now.field || []).length) return { title: e.name, sub, left: { nodes: [ig.empty("bracket", L("Noch nicht ausgelost", "Not drawn yet"), sub)] }, right: { nodes: about(now, src2) } };
          return { title: e.name, sub, left: { nodes: [ig.scroll("comp/ev/table", X().standing(now, src2.team, src2.me))] }, right: { nodes: about(now, src2) } };
        }
        if (s.kind === "groups") {
          const n = s.groups.length;
          const own = mine(s.groups.flatMap((/** @type {any} */ x) => x.matches));
          return { title: e.name, sub, full: [ig.scroll("comp/hg/" + part, h("div", { class: ["c-groups", n > 2 && "four"] }, s.groups.map((/** @type {any} */ x) => ig.panel(n > 1 ? t(L("Gruppe {g}", "Group {g}"), { g: x.name }) : null, table(x.table, n > 2, zones(now, part))))), own.length ? h("div", { class: "c-mine mv" }, h("span", { class: "g-k" }, t(L("Deine Spiele", "Your matches"))), h("div", null, own.slice(0, 7).map((m) => X().match(box(m))))) : null)] };
        }
        if (s.kind === "swiss") {
          const own = mine(s.rounds.flatMap((/** @type {any} */ r) => r.list));
          return { title: e.name, sub, wide: true, left: { nodes: [ig.scroll("comp/hs/" + part, ig.panel(null, table(s.table, false)))] }, right: { nodes: own.length ? [h("div", { class: "c-mine hs-own mv" }, h("span", { class: "g-k" }, t(L("Deine Spiele", "Your matches"))), h("div", null, own.map((m) => X().match(box(m)))))] : [] } };
        }
        const cols = s.cols.map((/** @type {any} */ c, /** @type {number} */ i) => ({ title: roundName(c, i), list: c.list.map(box) }));
        return { title: e.name, sub, full: [cols.length > 6 ? long(part, cols) : X().bracket({ id: "comp/htree/" + e.id + part, cols })] };
      },
    };
  }
  /** a qualifier has up to fourteen rounds: shown six at a time, the one that is played now first */
  const from = new Map();
  function long(/** @type {string} */ key, /** @type {any[]} */ cols) {
    const live = cols.findIndex((c) => c.list.some((/** @type {any} */ m) => !m.done));
    const start = from.has(key) ? from.get(key) : live < 0 ? cols.length - 6 : live - 1;
    const at = Math.max(0, Math.min(cols.length - 6, start));
    const go = (/** @type {number} */ n) => (from.set(key, Math.max(0, Math.min(cols.length - 6, at + n))), ig.redraw());
    return [
      h("div", { class: "g-btns hs-turn" }, at > 0 ? ig.btn2("comp/hl/prev", "back", L("Frühere Runden", "Earlier rounds"), () => go(-5)) : null, at < cols.length - 6 ? ig.btn2("comp/hl/next", "chevron", L("Spätere Runden", "Later rounds"), () => go(5)) : null),
      X().bracket({ id: "comp/hlong/" + key + at, cols: cols.slice(at, at + 6) }),
    ];
  }
  /** what an event leads to, and how big its qualifier was */
  function about(/** @type {any} */ e, /** @type {any} */ src2) {
    const go = H().leadsTo(e, src2.events);
    return [
      e.championId != null ? ig.panel(e.noTitle ? L("Platz 1", "First place") : L("Sieger", "Champion"), h("div", { class: "c-champ" }, X().mark(src2.team(e.championId)), h("b", null, X().nameOf(src2.team(e.championId))))) : null,
      H().realWinner(src2.season, e) ? ig.panel(L("So war es damals", "Back then"), ig.line(H().realWinner(src2.season, e))) : null,
      go.length || e.open ? ig.panel(go.length ? L("Wie es weitergeht", "Where it leads") : null, ig.kv([...go.map((x) => [x.name, x.from ? t(L("Platz {a}–{b}", "Places {a}–{b}"), { a: x.from, b: x.take }) : x.take ? `Top ${x.take}` : t(L("Punkte", "Points"))]), e.open ? [L("Angemeldete Teams", "Teams entered"), String(e.open.field)] : null])) : null,
    ].filter(Boolean);
  }

  ig.history = { is, eventPage, about, on: () => !!(ig.career() && ig.career().historical && H()) };
};
