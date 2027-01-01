"use strict";

/**
 * How a new career begins (game window): first who you are, then the way and the year.
 *
 *   1  manager or player
 *   2  a player's way (in a club, Road to Pro, or only a creator) and the year, 2016 to today
 *   3  the club, or the region without one
 *   4  the details
 *
 * This holds what is picked and starts it. The window draws it as a page (ui.js), the menu inside Rocket League with
 * its own cards (ingame/ui/start.js). Today's year is the game's own new career; every year before is one of the
 * recorded seasons (plugin "historical"; without it there is only today).
 */

const TODAY = 2027;

/** the year a recorded season is known by: 2021/22 is 2022, the way the game counts today's 2026/27 as 2027 */
function yearOf(season) {
  const n = Number(season.key);
  if (n >= 2000) return n;
  return season.key === "X" ? 2021 : Number(String(season.start).slice(0, 4));
}

/** the years to pick from: [{ year, today, seasons }], oldest first; today is always there */
function yearsFrom(seasons) {
  const by = new Map();
  for (const s of seasons || []) {
    const year = yearOf(s);
    if (year >= TODAY) continue; // (the records have only the first weeks of today's season: that is the game's own)
    if (!by.has(year)) by.set(year, []);
    by.get(year).push(s);
  }
  const past = [...by].sort((a, b) => a[0] - b[0]).map(([year, list]) => ({ year, today: false, seasons: list }));
  return [...past, { year: TODAY, today: true, seasons: [] }];
}

/** what is picked; a new object for every new career */
const fresh = () => ({ step: "role", role: "", path: "club", year: TODAY, half: 0, world: "" });

/** a pick that cannot be is brought back to one that can: a manager has no Road to Pro, a year may have one season only */
function settle(s, years) {
  const y = years.find((x) => x.year === s.year) || years[years.length - 1];
  s.year = y.year;
  if (!["club", "road", "creator"].includes(s.path) || s.role !== "player") s.path = "club";
  if (!(s.half >= 0 && s.half < y.seasons.length)) s.half = 0;
  return y;
}

/** without a club: the Road to Pro, and a creator who wants no place in a squad (plugin "creator-path") @param {string} path */
const clubless = (path) => path === "road" || path === "creator";

/**
 * The user's own worlds (World editor) that begin with this pick: of the recorded season, or of that year of the game's
 * own. `number`: what a world of a recorded season calls its year (plugin "historical"), null without one.
 * @param {any[]} list @param {any} year @param {number | null} number
 */
const worldsFor = (list, year, number) => (list || []).filter((w) => w && (Number(w.rosterYear) === year.year || (number != null && Number(w.rosterYear) === number)));

module.exports = { TODAY, yearOf, yearsFrom, fresh, settle, worldsFor, clubless };

if (typeof ctx === "object" && ctx && ctx.game) {
  const L = (de, en) => ({ de, en });
  const flow = {
    TODAY,
    s: fresh(),
    /** @type {any[]} */ seasons: [],
    asked: false,
    /** drawn again when something was picked (ui.js and ingame/ui/start.js) @type {(() => void)[]} */
    seen: [],
    years: () => yearsFrom(flow.seasons),
    now: () => settle(flow.s, flow.years()),
    /** the user's own worlds for this pick; there is nothing to pick without one */
    worlds: () => {
      const season = flow.season();
      const y = season && typeof RLC !== "undefined" && RLC.worldYears ? RLC.worldYears.all().find((x) => x.era === season.key) : null;
      return worldsFor(ctx.game.has("worldsList") ? ctx.game.get("worldsList") : [], flow.now(), y ? y.year : null);
    },
    /** the picked one of them, null: the real one */
    world: () => flow.worlds().find((w) => w.id === flow.s.world) || null,
    /** the recorded season the career starts in, null when the game's own start makes it (today, or a world of its 2026) */
    recorded: () => (flow.world() && !(typeof RLC !== "undefined" && RLC.worldYears && RLC.worldYears.of(flow.world().rosterYear)) ? null : flow.season()),
    /** the recorded season that is picked, null for today */
    season: () => flow.now().seasons[flow.s.half] || null,
    /** the recorded seasons, asked for once */
    load() {
      const H = typeof RLC !== "undefined" && RLC.historical;
      if (flow.asked || !H) return;
      flow.asked = true;
      H.call("seasons").then(
        (r) => ((flow.seasons = (r && r.seasons) || []), flow.draw()),
        (e) => ((flow.asked = false), ctx.log.warn("the years before today could not be read:", e))
      );
    },
    draw: () => flow.seen.forEach((f) => f()),
    set(p) {
      Object.assign(flow.s, p);
      settle(flow.s, flow.years());
      flow.draw();
    },
    /** a new career from the beginning (not on the way back from a later step) */
    reset() {
      flow.s = fresh();
    },
    role: (role) => flow.set({ role, step: "year" }),
    /** one step back; false on the first one */
    back() {
      if (flow.s.step === "role") return false;
      flow.set({ step: "role" });
      return true;
    },
    /** on to the club or the region: the game's own step for today, the recorded season's for a year before */
    go() {
      const { role, path } = flow.s;
      const season = flow.recorded();
      const world = flow.world();
      if (season) return RLC.historical.openNew({ mode: role, road: clubless(path), creator: path === "creator", era: season.key, world: world ? { id: world.id, name: world.name } : null });
      // (a world picked here is the one the club page shows; one picked there stays until another is picked here)
      const to = world ? world.id : flow.sent && ctx.game.get("preWorld") === flow.sent ? null : undefined;
      if (to !== undefined && to !== ctx.game.get("preWorld")) for (const [k, v] of Object.entries({ preWorld: to, preRegions: null, preRegion: 0, preClub: 0 })) ctx.game.set(k, v);
      flow.sent = world ? world.id : null;
      const app = document.querySelector("#app");
      if (!app) return;
      const b = document.createElement("button");
      b.style.display = "none";
      b.setAttribute("data-action", "pre-mode");
      b.setAttribute("data-mode", role);
      if (clubless(path)) b.setAttribute("data-rlc-rtp", path === "creator" ? "creator" : "1"); // (ui.js sees it before the game does)
      app.append(b);
      b.click();
      b.remove();
    },
    // ---- the words, the same everywhere
    question: () => (flow.s.role === "player" ? L("Wie und wann fängst du an?", "How and when do you start?") : L("In welchem Jahr fängst du an?", "Which year do you start in?")),
    onward: () => (clubless(flow.s.path) ? L("Weiter zur Region", "On to the region") : L("Weiter zum Verein", "On to the club")),
    WORLD: L("Welt", "World"),
    REAL: L("Die echte", "The real one"),
    ROLES: [
      { id: "manager", icon: "briefcase", title: L("Manager", "Manager"), line: L("Du führst den Verein", "You run the club"), text: L("Kader, Transfers, Aufstellung und Geld: Du entscheidest, der Vorstand schaut dir zu.", "Squad, transfers, line-up and money: you decide, and the board is watching.") },
      { id: "player", icon: "user", title: L("Spieler", "Player"), line: L("Du sitzt selbst im Auto", "You are the one in the car"), text: L("Spiel deine Matches selbst: vom Ersatzspieler zum Star, oder ganz ohne Verein von unten.", "Play your own matches: from substitute to star, or from the very bottom without a club.") },
    ],
    /** the next way, for the buttons that turn through them @param {number} by */
    turn(by) {
      const all = flow.PATHS.map((p) => p.id);
      flow.set({ path: all[(all.indexOf(flow.s.path) + by + all.length) % all.length] });
    },
    clubless,
    /** what a career without a club is called on the steps that follow */
    wayName: () => (flow.s.path === "creator" ? L("Creator", "Creator") : L("Road to Pro", "Road to Pro")),
    /** (the creator's way only while its plugin is on) */
    get PATHS() {
      return flow.WAYS.filter((p) => p.id !== "creator" || (typeof RLC !== "undefined" && RLC.creatorPath));
    },
    WAYS: [
      { id: "club", icon: "shield", title: L("Im Verein", "In a club"), line: L("Du hast schon einen Vertrag", "You already have a contract") },
      { id: "road", icon: "star", title: L("Road to Pro", "Road to Pro"), line: L("Ohne Verein, von ganz unten", "No club, from the very bottom") },
      { id: "creator", icon: "play", title: L("Creator", "Creator"), line: L("Nur dein Kanal", "Just your channel") },
    ],
    /** the small line on a year: "Season 1 · 2", "2021/22", "Heute" */
    label(y) {
      if (y.today) return ctx.t(L("Heute", "Today"));
      return y.seasons.length > 1 ? "Season " + y.seasons.map((x) => x.key).join(" · ") : (/^\d/.test(y.seasons[0].label) ? "RLCS " : "") + y.seasons[0].label;
    },
    /** what the picked year is: { title, text, rows: [name, value][], end } */
    about() {
      const y = flow.now(), s = flow.recorded(), road = clubless(flow.s.path), creator = flow.s.path === "creator", own = flow.world();
      const CREATOR = L("Du lebst von Videos, Streams und Content-Verträgen. Ranked und Cups spielst du zum Spass.", "You live from videos, streams and content contracts. Ranked and cups are for fun.");
      const roadLine = creator ? CREATOR : L("Du suchst dir den ersten Verein über Ranked, 6Mans und Cups.", "You find your first club through ranked, 6Mans and cups.");
      const mine = own ? ctx.t(L("Deine Welt: die Clubs und Spieler, wie du sie gemacht hast.", "Your world: the clubs and players the way you made them.")) : "";
      if (y.today || !s)
        return {
          title: y.today ? ctx.t(L("Die Saison von heute", "Today's season")) : (flow.season() || { label: String(y.year) }).label,
          text: mine || ctx.t(L("Die aktuelle RLCS mit den Clubs und Spielern von heute.", "The current RLCS with today's clubs and players.")),
          rows: [[L("Regionen", "Regions"), ctx.t(L("Alle", "All"))], [L("So lange geht es", "How long it goes"), ctx.t(L("Ohne Ende, Saison um Saison", "No end, season after season"))]],
          end: road ? ctx.t(roadLine) : "",
        };
      const H = RLC.historical;
      const month = (iso, year) => new Date(iso + "T12:00:00Z").toLocaleDateString(ctx.i18n.locale(), { month: "long", ...(year ? { year: "numeric" } : {}) });
      return {
        title: s.label,
        text: mine || ctx.t(H.text.ABOUT[s.key]),
        rows: [
          [L("Zeitraum", "Dates"), `${month(s.start, s.start.slice(0, 4) !== s.end.slice(0, 4))} – ${month(s.end, true)}`],
          [L("Regionen", "Regions"), s.regions.length > 4 ? ctx.t(L("Alle", "All")) : s.regions.map((r) => ctx.t(H.text.REGION[r])).join(", ")],
          s.champion ? [L("Damals gewann", "Back then the winner was"), s.champion] : null,
          [L("So lange geht es", "How long it goes"), ctx.t(L("Bis Dezember 2026", "Until December 2026"))],
        ].filter(Boolean),
        end: ctx.t(creator ? CREATOR : road ? L("Die RLCS der Zeit spielst du, sobald du einen Verein hast.", "You play the RLCS of the time as soon as you have a club.") : own ? L("Die Turniere und ihre Formate sind die von damals.", "The tournaments and their formats are those of the time.") : L("Alle Clubs, Spieler und Formate sind so, wie sie damals waren.", "Every club, player and format is the way it was back then.")),
      };
    },
  };
  ctx.startFlow = flow;
  if (typeof RLC !== "undefined") RLC.careerStart = flow;
}
