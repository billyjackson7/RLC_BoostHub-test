"use strict";

/**
 * The career's menu: a few big entries; each slides away to the left and brings its own list. Play is two presses. The
 * first screen, with those entries, is a file of its own (ui/root.js): each design has its own one.
 */

/** as many rows as a list shows without scrolling */
const SHORT = 8;
/**
 * How a list is cut: what it shows, and what waits behind "More". One place for both: "More" once counted for itself, without
 * the folders in the first list (Money, Stats), came to "all of it fits there" and stood empty.
 * There are never less than three behind "More": one or two still fit in the list.
 * @template T @param {T[]} pages @param {number} inside folders and places that stand in the list too
 * @returns {{ first: T[], rest: T[] }}
 */
function cutList(pages, inside) {
  const cut = pages.length + inside > SHORT + 1 ? Math.max(0, SHORT - inside - 1) : pages.length;
  return { first: pages.slice(0, cut), rest: pages.slice(cut) };
}

/** as many ways to play as there is room for above the bar */
const WAYS = 4;
/**
 * The ways to play, in their order. Never more than four: nothing is cut off, nobody has to scroll.
 * What comes first: today's match, the cup of a Road to Pro day, else the next match (on a cup day the bar at the bottom
 * still names it). On the rare day with a match and a cup the friends give way: they are at the top right on every screen.
 * @template T @param {{ next?: T | null, today?: boolean, cup?: T | null, ranked?: T | null, training?: T | null, friends?: T | null }} o
 * @returns {T[]}
 */
function waysToPlay(o) {
  const first = o.cup ? [o.today ? o.next : null, o.cup] : [o.next];
  return /** @type {T[]} */ ([...first, o.ranked, o.training, o.friends].filter(Boolean)).slice(0, WAYS);
}
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t, safe, menuList, crest } = ig;
  const career = () => RLC.career;
  let level = "root";
  ig.level = (x) => (level = x);

  const go = (to) => {
    // [MEGAPACK-FIX] When clicking top-bar sections from any open tab/* page or overlay, return to home/<to> cleanly
    const tab = RLC.shell.activeTab();
    if ((tab && tab.section !== "home") || ig.over) return ig.home(to);
    level = to;
    ig.sync();
  };
  const up = (to) => {
    ig.back = "home/" + to;
    level = to;
    ig.sync();
  };

  /** today's place in the calendar: the buttons of a match day, else the way to the next match */
  function day() {
    const d = safe(() => career().home(), null);
    const s = safe(() => career().state(), {});
    return { d, s, over: !!safe(() => career().seasonOver(), false), choices: (ig.notMine && ig.notMine() ? null : d && d.choices) || [], busy: !!(s.next || s.running) };
  }

  /** is there a calendar in this career? (the season's page with its part "Calendar") */
  const hasCalendar = () => {
    const tab = RLC.shell.tabs.get("hub.season");
    return !!(ig.calendarAt && tab && (!tab.visible || safe(() => tab.visible(), false)));
  };
  /** the calendar, on this day ("": today) @param {string} [iso] */
  ig.toCalendar = (iso) => {
    ig.calendarAt(iso || (ig.career() || {}).currentDate);
    ig.openPage("hub.season", "cal");
    if (ig.state.opened) ig.state.opened.stay = true; // (also from the first screen of Broadcast: Back leads there again)
  };
  ig.hasCalendar = hasCalendar;

  let lastWeek = { now: "", days: /** @type {any[]} */ ([]) };
  /** the week in five small days; it runs while the calendar moves. All of it opens the calendar, a day opens it there */
  function week(d) {
    // (read off the hub's own home: back from another page it is not drawn yet, and the day that was pressed would be gone)
    const now = [ig.world(), (ig.career() || {}).currentDate].join("|");
    const fresh = (d.d && d.d.advance && d.d.advance.days) || [];
    if (fresh.length) lastWeek = { now, days: fresh };
    const days = lastWeek.now === now ? lastWeek.days : [];
    if (!days.length) return null;
    const opens = hasCalendar();
    const from = Date.parse(String((ig.career() || {}).currentDate || "").slice(0, 10) + "T12:00:00Z");
    const first = Math.max(0, days.findIndex((x) => x.today));
    const iso = (/** @type {number} */ i) => (Number.isFinite(from) ? new Date(from + (i - first) * 864e5).toISOString().slice(0, 10) : "");
    const to = (/** @type {string} */ x) => (/** @type {any} */ e) => (e.stopPropagation(), ig.toCalendar(x));
    return h(
      "div",
      { class: ["ig-week g-glass mv", d.busy && "run", opens && "opens"], onclick: opens ? to("") : null },
      days.map((x, i) => h(opens ? "button" : "div", { class: ["d", x.today && "today", x.match && "match", x.event && "event"], "data-focus-key": opens ? "play/week/" + i : null, onclick: opens ? to(iso(i)) : null }, h("small", null, x.dow), h("b", null, x.num), x.crests.length ? h("span", null, x.crests.map((src) => h("img", { src, alt: "" }))) : null)),
      opens ? h("button", { class: "all", "data-focus-key": "play/calendar", onclick: to("") }, h("span", null, t(L("Kalender", "Calendar"))), ctx.icon("chevron", 20)) : null
    );
  }

  const menuHints = (back) => () => [["confirm", L("Auswählen", "Select")], ["back", back], ...(RLC.shell.sideAvailable ? [["menuR", L("Freunde", "Friends")]] : [])];

  // ------------------------------------------------------------------ where the menus stand

  /** menus that stand inside another one's list, so the first list stays short; alone they stand on their own */
  const INSIDE = { wealth: "career", stats: "career" };
  const parentOf = (/** @type {string} */ id, /** @type {any[]} */ all) => {
    const p = INSIDE[/** @type {keyof typeof INSIDE} */ (id)];
    return p && all.some((g) => g.id === p && g.tabs.length) ? p : "";
  };
  /** what stands on top in a list */
  const FIRST = {
    career: ["coop.guide", "hub.agency", "hub.objectives", "wellbeing.main", "career-events.main", "rivals.main", "club-offers.main", "hub.inbox"],
    team: ["hub.squad", "hub.transfers", "career-ui.training", "staff.overview", "player-staff.staff", "youth-academy.main", "pro-circuit-ops.hub"],
    competitions: ["hub.season", "tournaments.main", "ewc.view", "live-meta-politics.hub"],
    wealth: ["lifestyle.overview", "club-business.main", "lifestyle.home", "lifestyle.lux", "lifestyle-plus.hub", "media-agents-drama.hub", "lifestyle.invest"],
    stats: ["stats.me", "ranked.boards", "career-history.main", "legend.main", "records.main", "awards.history", "archives.main", "rl-boom.main"],
    garage: ["car-presets.editor", "boost-pass.main", "inventory.shop", "drops.main", "esports-shop.main", "free-decals.rewards", "titles.pick", "clan-tag.garage", "goal-explosions.main", "goal-music.main"],
  };
  /** one place for each menu: its list and all its pages stand there (Play has its own for ranked and training) */
  const PLACE = { "road-to-pro": "career", career: "career", team: "team", garage: "garage", competitions: "cups", wealth: "money", social: "social", stats: "stats" };
  /** the car keeps its spot in the picture from the list to every page of a menu; the garage has its own cameras */
  ig.midOf = (place) => (place && place !== "garage" ? 0.05 : null);
  /** the place of the menu a page belongs to, "" when the page decides @param {string} tab */
  ig.placeOf = (tab) => {
    const g = ig.groups().find((x) => x.tabs.some((y) => y.id === tab));
    return placeOf(g);
  };
  /** a group's place: the menu's own, or the one a plugin asked for with its section @param {any} g */
  const placeOf = (g) => (g && (PLACE[/** @type {keyof typeof PLACE} */ (g.id)] || g.place)) || "";

  /** Play: the car drives off and in again at the kickoff spot */
  function toPlay() {
    if (level !== "play") ig.car("go");
    go("play");
  }

  /**
   * The entries of the first screen: every menu, the club as a place, what plugins build in. Every design shows these.
   * @param {any} [f] the career's facts @param {any} [d] today
   */
  ig.rootItems = (f = ig.facts() || {}, d = day()) => {
    const all = ig.groups();
    const own = all.filter((g) => !parentOf(g.id, all)).map((g) => ({
      id: g.id,
      title: g.id === "play" ? L("Spielen", "Play") : g.title,
      icon: g.id === "play" ? "play" : null,
      hero: g.id === "play",
      sub: g.id === "play" ? (d.over ? L("Saison beendet", "Season complete") : f.next ? "vs " + f.next.name : L("Match, Ranked, Training", "Match, ranked, training")) : null,
      tag: g.tag ? f.tag : "",
      badge: g.id === "play" ? 0 : ig.badgeOf([...g.tabs, ...all.filter((x) => parentOf(x.id, all) === g.id).flatMap((x) => x.tabs)]) || (g.id === "team" && ig.clubOn && ig.clubOn() ? ig.clubBadge() : 0),
      on: g.id === (ig.lastGroup || "play"),
      run: () => {
        ig.lastGroup = g.id;
        // (as it is now: the button may be from before the career was there, when more pages stood in the group)
        const now = ig.groups().find((x) => x.id === g.id) || g;
        if (g.id !== "play" && now.tabs.length === 1 && !ig.listed(now) && !all.some((x) => parentOf(x.id, all) === g.id)) return ig.openPage(now.tabs[0].id);
        if (g.id === "play") toPlay();
        else go(g.id);
      },
    }));
    // the club as a place, right after the matches
    if (ig.clubOn && ig.clubOn() && !all.some((g) => g.id === "team")) own.splice(1, 0, { id: "club", title: L("Vereinsheim", "Clubhouse"), icon: null, hero: false, sub: null, tag: "", badge: ig.clubBadge(), on: ig.lastGroup === "club", run: () => ((ig.lastGroup = "club"), ig.club()) });
    return ig.withEntries("root", own, (x) => ({ id: x.id, title: x.title, icon: null, hero: false, sub: x.sub, tag: "", badge: x.badge, on: ig.lastGroup === x.id, run: () => ((ig.lastGroup = x.id), x.run()) }));
  };

  /** straight into what is next: today's match, else the way to the next one */
  function quick() {
    const d = day();
    const duo = ig.shared && ig.shared(!!d.choices.length, { run: () => kick(d.choices[0]) });
    if (d.over) return go("play");
    if (duo) return toPlay(), duo.main.busy || duo.main.off ? undefined : duo.main.run();
    if (d.choices.length) return kick(d.choices[0]);
    toPlay();
    career().next();
  }
  function kick(x) {
    ig.car("go");
    setTimeout(() => career().play(x.index), 420);
  }

  // ------------------------------------------------------------------ Play: the ways to a match, today's one selected

  /** what one can do with friends: into one career, or a match for fun when there is somebody to play with */
  const invite = () => (ig.clubOn && ig.clubOn() ? ig.club("invite") : ctx.ui.openSide("coop.side"));
  const canInvite = () => RLC.shell.sideTabs.has("coop.side");
  const fun = () => (ig.privateMatch ? ig.privateMatch() : null);
  ig.screens.set("home/friends", {
    shot: "play",
    bareNow: () => !canInvite() && !fun(),
    sig: () => JSON.stringify([canInvite(), !!fun()]),
    draw(el) {
      const items = [];
      if (canInvite()) items.push({ id: "invite", icon: "users", title: L("Einladen", "Invite"), sub: L("Zusammen in eine Karriere", "One career together"), run: invite });
      if (fun()) items.push({ id: "private", icon: "play", title: L("Privates Match", "Private match"), sub: L("Zum Spass mit Freunden", "For fun with friends"), run: () => (fun() || (() => {}))() });
      el.append(ig.levelHead(L("Mit Freunden", "With friends"), () => up("play")), menuList(items, { id: "friends" }));
    },
    back: () => up("play"),
    hints: menuHints(L("Zurück", "Back")),
  });
  ig.screens.set("home/play", {
    shot: "play",
    sig: () => {
      const d = day();
      return JSON.stringify([ig.facts(), !!fun(), canInvite(), hasCalendar(), d.choices.map((x) => [x.title, x.sub]), d.busy, d.over, ig.companySig && ig.companySig(), ig.roadToday ? (ig.roadToday() || {}).title : 0, d.s, d.d && d.d.advance && d.d.advance.days.map((x) => x.num + (x.today ? "*" : "")), (ig.groups()[0] || { tabs: [] }).tabs.map((x) => x.id)]);
    },
    draw(el) {
      const f = ig.facts();
      if (!f) return;
      const d = day();
      const today = d.choices[0];
      const n = f.next;
      const alone = d.over
        ? { title: career().seasonLabel(), icon: "trophy", sub: t(L("Die Saison ist vorbei", "The season is over")), run: () => career().nextSeason() }
        : today
          ? { title: L("Match spielen", "Play match"), icon: "play", sub: n ? "vs " + n.name : "", run: () => kick(today) }
          : { title: d.s.next ? L("Anhalten", "Stop") : L("Zum Match", "To the match"), icon: d.s.next ? "pause" : "forward", busy: !!d.s.next, sub: d.s.note || (n ? `${ig.when(n.days)} · vs ${n.name}` : ""), run: () => career().next() };
      // friends are here: the match and the calendar are everybody's
      const duo = !d.over && ig.shared ? ig.shared(!!today, alone) : null;
      // the new season is the host's to start; it comes to everybody
      const main = duo ? duo.main : d.over && ig.guestOf && ig.guestOf() ? { title: alone.title, icon: "trophy", off: true, sub: t(L("{n} startet die neue Saison", "{n} starts the new season"), { n: ig.guestOf() }), run: () => {} } : alone;
      const next = n || d.over ? { key: "play/next", on: true, art: d.over || !n ? ctx.icon("trophy", 80) : crest(n.logo, n.name), title: d.over ? L("Saison beendet", "Season complete") : "vs " + n.name, lines: d.over ? [t(L("Neue Saison, neue Titel", "New season, new titles"))] : [n.event, today ? t(L("Heute", "Today")) : `${ig.when(n.days)} · ${n.date}`], side: [ig.tag(today ? L("Matchtag", "Match day") : L("Als Nächstes", "Up next"))], run: main.run } : null;
      // Road to Pro: the cup of the day
      const due = ig.roadToday ? ig.roadToday() : null;
      const cup = due ? { key: "play/road", on: !(next && today), art: ctx.icon("trophy", 78), title: due.title, lines: [due.sub], side: [ig.tag(L("Spieltag", "Match day"))], run: due.run } : null;
      const tabs = (ig.groups()[0] || { tabs: [] }).tabs;
      const way = (/** @type {string} */ id, /** @type {string} */ icon) => {
        const tab = tabs.find((/** @type {any} */ x) => x.id === id);
        return tab ? { key: "play/" + id, art: ctx.icon(icon, 78), title: ig.nameOf(tab), lines: [ig.subOf(tab)], side: [ctx.icon("chevron", 26)], run: () => ig.openPage(id) } : null;
      };
      const both = canInvite() && !!fun();
      const friends = canInvite() || fun() ? { key: "play/coop", art: ctx.icon("users", 78), title: L("Mit Freunden", "With friends"), lines: [both ? L("Karriere oder Privates Match", "Career or private match") : canInvite() ? L("Zusammen in eine Karriere", "One career together") : L("Zum Spass mit Freunden", "For fun with friends")], side: both ? ctx.icon("chevron", 26) : canInvite() ? t(L("Einladen", "Invite")) : ctx.icon("chevron", 26), run: () => (both ? go("friends") : canInvite() ? invite() : (fun() || (() => {}))()) } : null;
      const cards = waysToPlay({ next, today: !!today || d.over, cup, ranked: way("ranked.play", "medal"), training: way("career-ui.training", "dumbbell"), friends });
      el.classList.add("g-two");
      el.append(ig.head(L("Spielen", "Play"), [f.club, f.date].join(" • "), () => up("root")));
      el.append(h("div", { class: "g-left" }, ig.sec(L("Wie willst du spielen?", "How do you want to play?")), h("div", { class: ["g-cards", cards.length > 3 && "g-tight"] }, cards.map((c, i) => ig.card({ ...c, i, first: !i })))));
      const mates = (today || (ig.guest && ig.guest())) && ig.withYou ? ig.withYou() : null;
      if (mates) el.append(mates);
      const w = d.over || mates ? null : week(d);
      if (w) el.append(h("div", { class: "g-right g-low" }, ig.sec(L("Deine Woche", "Your week")), w));
      const sim = d.choices[1];
      const b = ig.bar(duo && duo.say ? duo.say : d.over ? [[t(L("Saison", "Season")) + " ", h("strong", null, String(f.season))], f.club] : [today ? [t(L("Heute gegen ", "Today against ")), h("strong", null, n ? n.name : "")] : n ? [t(L("Nächstes Match: ", "Next match: ")), h("strong", null, n.name)] : null, n && n.event ? [n.event] : null], { key: "play/go", ...main });
      if (duo && duo.more) for (const x of duo.more) b.insertBefore(x, b.lastChild);
      else if (sim) b.insertBefore(ig.btn2("play/sim", "forward", L("Simulieren", "Simulate"), () => career().play(sim.index)), b.lastChild);
      else if (!today && !d.over) b.insertBefore(ig.btn2("play/day", d.s.running ? "pause" : "calendar", d.s.running ? L("Anhalten", "Stop") : L("Tage", "Days"), () => career().advance()), b.lastChild);
      el.append(b);
    },
    back: () => up("root"),
    action: (a) => {
      if (a === "aux") return RLC.shell.contextHints.has("rlc.note") ? false : (quick(), true);
      // while the calendar runs, back stops it first
      if (a !== "back" || !day().busy) return false;
      const s = day().s;
      if (s.next) career().next();
      else career().advance();
      return true;
    },
    hints: () => (day().busy ? [["confirm", L("Auswählen", "Select")], ["back", L("Anhalten", "Stop")]] : menuHints(L("Zurück", "Back"))()),
  });

  /** the head of a second list: the way back and its name */
  ig.levelHead = (title, back) => ig.head(title, null, back, L("Zurück", "Back"));

  // ------------------------------------------------------------------ the other lists: the pages of a group

  function groupScreen(level_) {
    const key = "home/" + level_;
    if (ig.screens.has(key)) return;
    const more = level_.endsWith("+"); // the second page of a long list
    const id = more ? level_.slice(0, -1) : level_;
    const group = () => ig.groups().find((g) => g.id === id);
    const folders = () => {
      const all = ig.groups();
      return all.filter((g) => parentOf(g.id, all) === id);
    };
    const back = () => up(more ? id : parentOf(id, ig.groups()) || "root");
    /** what stands in it now */
    const list = () => {
      const g = group();
      if (!g) return [];
      const last = RLC.shell.lastTabOf;
      const page = (/** @type {any} */ tab) => ({ id: tab.id, title: ig.nameOf(tab), sub: ig.subOf(tab), badge: ig.tabBadge(tab), on: last.get(tab.section) === tab.id, run: () => ig.openPage(tab.id, undefined, true) });
      const inside = folders().map((x) => ({ id: "in-" + x.id, title: x.title, sub: x.sub, badge: ig.badgeOf(x.tabs), on: false, run: () => go(x.id) }));
      if (id === "team" && ig.clubOn && ig.clubOn()) inside.push({ id: "club", title: L("Vereinsheim", "Clubhouse"), sub: L("Mit deinen Freunden", "With your friends"), badge: ig.clubBadge(), on: false, run: () => ig.club() });
      // the pages people use every day first; what does not fit a short list waits behind "More"
      const order = FIRST[/** @type {keyof typeof FIRST} */ (id)] || [];
      const rank = (/** @type {any} */ x) => (order.includes(x.id) ? order.indexOf(x.id) : 100);
      const pages = g.tabs.map((tab, i) => ({ tab, i })).sort((x, y) => rank(x.tab) - rank(y.tab) || x.i - y.i).map((x) => x.tab);
      const { first, rest } = cutList(pages, inside.length);
      if (more) return rest.map(page);
      const rows = [...first.map(page), ...inside, ...(rest.length ? [{ id: id + "+", title: L("Mehr", "More"), sub: rest.slice(0, 3).map((x) => t(ig.nameOf(x))).join(", "), badge: ig.badgeOf(rest), on: false, run: () => go(id + "+") }] : [])];
      return ig.withEntries(id, rows, (x) => ({ id: x.id, title: x.title, sub: x.sub, badge: x.badge, on: false, run: x.run }));
    };
    ig.screens.set(key, {
      shot: () => placeOf(group()) || "home",
      mid: () => ig.midOf(placeOf(group())),
      bareNow: () => !list().length,
      sig: () => JSON.stringify([(group() || { tabs: [] }).tabs.map((x) => [x.id, t(x.title), ig.tabBadge(x)]), ig.entriesSig(id), folders().map((g) => [g.id, ig.badgeOf(g.tabs)]), !!(ig.clubOn && ig.clubOn())]),
      draw(el) {
        const g = group();
        if (!g) return;
        el.append(ig.levelHead(more ? { de: `${t(g.title)}: ${t(L("Mehr", "More"))}`, en: `${t(g.title)}: ${t(L("Mehr", "More"))}` } : g.title, back), menuList(list(), { id: level_, fit: 10, cls: "" }));
      },
      back,
      hints: menuHints(L("Zurück", "Back")),
    });
  }

  // ------------------------------------------------------------------ the game menu (back on the first list, or your picture)

  ig.system = () => {
    if (!ig.state.front) ig.home("system");
    else go("system");
  };
  ig.screens.set("home/system", {
    shot: "menu",
    sig: () => JSON.stringify(ig.entriesSig("system")),
    draw(el) {
      // a long list of everything was hard to read: what belongs together has a list of its own (home/sys-*)
      const sub = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {any} */ title, /** @type {any} */ text) => ({ id, icon, title, sub: text, run: () => go("sys-" + id) });
      let items = [{ id: "on", icon: "play", hero: true, title: L("Weiterspielen", "Continue"), run: () => up("root") }];
      items.push({ id: "settings", icon: "gear", title: L("Einstellungen", "Settings"), run: () => ig.settings() });
      items.push(sub("world", "edit", L("Editor und Welt", "Editor and world"), L("Spieler und Clubs ändern, World plus, meine Welt", "Change players and clubs, World plus, my world")));
      items.push(sub("saves", "save", L("Spielstände", "Saves"), L("Laden, Backups, Karriere löschen", "Load, backups, delete the career")));
      items.push(sub("look", "globe", L("Menü wechseln", "Change the menu"), L("Standard, Broadcast oder klassisch", "Standard, Broadcast or classic")));
      items.push(...systemRest(""));
      items = ig.withEntries("system", items, (x) => ({ id: x.id, icon: x.icon, title: x.title, sub: x.sub, badge: x.badge, run: x.run }));
      el.append(ig.levelHead(L("Spielmenü", "Game menu"), () => up("root")), menuList(items, { id: "system", cls: items.length > 8 ? "long" : "" }));
    },
    back: () => up("root"),
    hints: menuHints(L("Zurück", "Back")),
  });
  /** which list of the game menu an entry stands in; anything new a plugin brings stays on the first one */
  const LIST_OF = { "world-plus.packs": "world", "world-plus.mine": "world", "save-backups.open": "saves", "career-ui.saves": "saves", "career-ui.reset": "saves" };
  function systemRest(/** @type {string} */ list) {
    const items = [];
    for (const it of [...RLC.shell.menuItems.values()].sort((a, b) => a.order - b.order)) {
      if (it.id === "career-ui.settings" || (it.visible && !safe(() => it.visible(), false))) continue;
      if ((LIST_OF[/** @type {keyof typeof LIST_OF} */ (it.id)] || "") !== list) continue;
      items.push({ id: it.id, icon: it.icon, title: it.title, quiet: !!it.danger, run: () => (it.id === "career-ui.quit" ? ig.quit() : safe(() => it.run(), null)) });
    }
    return items;
  }
  const systemList = (/** @type {string} */ id, /** @type {any} */ title, /** @type {() => any[]} */ make) =>
    ig.screens.set("home/sys-" + id, {
      shot: "menu",
      sig: () => JSON.stringify(make().map((x) => [x.id, t(x.title)])),
      draw: (/** @type {any} */ el) => el.append(ig.levelHead(title, () => up("system")), menuList(make(), { id: "sys-" + id })),
      back: () => up("system"),
      hints: menuHints(L("Zurück", "Back")),
    });
  systemList("world", L("Editor und Welt", "Editor and world"), () => {
      const items = [];
      const ed = RLC.shell.tabs.get("editor.main");
      if (ed && !(ed.visible && !ed.visible())) items.push({ id: "editor", icon: "edit", title: L("Editor", "Editor"), sub: L("Spieler, Clubs und Regionen dieser Karriere", "Players, clubs and regions of this career"), run: () => ig.openPage("editor.main") });
      return [...items, ...systemRest("world")];
  });
  systemList("saves", L("Spielstände", "Saves"), () => systemRest("saves"));
  /** the three menus, and where the new one runs: all of it in one list */
  const design = () => (safe(() => ctx.settings.get("design"), "") === "broadcast" ? "broadcast" : "standard");
  ig.menus = () => [
    { id: "standard", icon: design() === "standard" ? "check" : "menu", title: L("Standard", "Standard"), sub: design() === "standard" ? L("Das hast du gerade", "This is the one you have") : L("Ruhig, mit einer kurzen Liste", "Calm, with one short list"), run: () => ig.toDesign("standard") },
    { id: "broadcast", icon: design() === "broadcast" ? "check" : "menu", title: L("Broadcast", "Broadcast"), sub: design() === "broadcast" ? L("Das hast du gerade", "This is the one you have") : L("Alle Menüs oben, Kacheln auf dem Start", "All menus at the top, tiles on the first screen"), run: () => ig.toDesign("broadcast") },
    { id: "classic", icon: "home", title: L("Klassisch, ausserhalb von Rocket League", "Classic, outside Rocket League"), sub: L("Das frühere Menü im eigenen Fenster, mit allen neuen Funktionen", "The earlier menu in its own window, with everything new"), run: () => ig.toPlace("classic") },
    ig.place === "window"
      ? { id: "window", icon: "globe", title: L("Menü in Rocket League", "Menu in Rocket League"), sub: L("Dasselbe Menü, direkt im Spiel", "The same menu, right in the game"), run: () => ig.toPlace("ingame") }
      : { id: "window", icon: "globe", title: L("Menü im eigenen Fenster", "Menu in its own window"), sub: L("Dasselbe Menü, in einem eigenen Fenster", "The same menu, in a window of its own"), run: () => ig.toPlace("window") },
  ];
  systemList("look", L("Menü wechseln", "Change the menu"), ig.menus);
  /** the end, as in every game: inside Rocket League the game closes and the hub with it; the window closes only itself */
  ig.quit = async () => {
    const ok = await ctx.ui.choice({
      title: L("Spiel beenden?", "Quit the game?"),
      text: ig.place === "window" ? L("BoostHub wird geschlossen. Rocket League bleibt offen.", "BoostHub closes. Rocket League stays open.") : L("Rocket League und BoostHub werden geschlossen.", "Rocket League and BoostHub close."),
      options: [{ label: L("Beenden", "Quit"), value: true, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: false }],
    });
    if (ok) ctx.invoke("quit").catch((e) => ctx.ui.toast(e.message, "error"));
  };

  const NEEDS = {
    plugin: L("Dafür muss das Plugin «Auto-Presets» an sein: Es bringt BoostHubs Teil in BakkesMod.", "This needs the \"Car presets\" plugin: it puts BoostHub's part into BakkesMod."),
    bakkesmod: L("Dafür brauchst du BakkesMod. Unter Einstellungen → Einrichtung siehst du, wie du es bekommst.", "This needs BakkesMod. Settings → Setup shows how to get it."),
    match: L("Nicht während eines Matches", "Not during a match"),
  };
  /** the same menu in its other place (asks first: the hub restarts for it, the career and the page come along) @param {"ingame" | "window" | "classic"} to */
  ig.toPlace = async (to) => {
    if (to !== "classic" && (to === "window") === (ig.place === "window")) return;
    const s = await ctx.invoke("state").catch(() => null);
    if (to === "ingame" && s && s.needs) return ctx.ui.toast(NEEDS[/** @type {keyof typeof NEEDS} */ (s.needs)], "error");
    const ok = await ctx.ui.choice({
      title: to === "classic" ? L("Klassisches Menü öffnen?", "Open the classic menu?") : to === "window" ? L("Menü im eigenen Fenster öffnen?", "Open the menu in its own window?") : L("Menü in Rocket League öffnen?", "Open the menu in Rocket League?"),
      text: to === "classic" ? L("Der Hub startet kurz neu und zeigt das frühere Menü in einem eigenen Fenster. In Rocket League ist dann kein Menü. Zurück geht es dort im Menü hinter deinem Bild.", "The hub restarts for a moment and shows the earlier menu in a window of its own. There is no menu inside Rocket League then. The menu behind your picture there brings you back.") : to === "window" ? L("Der Hub startet kurz neu und zeigt dasselbe Menü in einem eigenen Fenster.", "The hub restarts for a moment and shows the same menu in a window of its own.") : L("Der Hub startet kurz neu, öffnet Rocket League und zeigt dasselbe Menü dort.", "The hub restarts for a moment, opens Rocket League and shows the same menu there."),
      options: [{ label: L("Wechseln", "Switch"), value: true, kind: "primary" }, { label: L("Hier bleiben", "Stay here"), value: false }],
    });
    if (!ok) return;
    const tab = RLC.shell.activeTab();
    const front = ig.state.front;
    const page = (ig.screens.get(front) || {}).page;
    const r = await ctx.invoke("place", { to, tab: tab && tab.section !== "home" ? tab.id : "", part: (page && page.part) || "", level: front.startsWith("home/") ? front.slice(5) : "" }).catch((e) => ({ ok: false, why: e.message }));
    if (r && r.ok === false) ctx.ui.toast(NEEDS[/** @type {keyof typeof NEEDS} */ (r.why)] || r.why, "error");
  };

  /** for the first screen */
  Object.assign(ig, { day, quick, toPlay, toLevel: go, menuHints });

  /** which front screen a career shows: the menu, unless a page or a window of the game is up */
  ig.homeFront = ({ win }) => {
    if (win) return "";
    const tab = RLC.shell.activeTab();
    if (tab && tab.section !== "home") return "";
    if (!["root", "play", "system"].includes(level)) groupScreen(level);
    // what a list was about can be gone by now (a plugin was switched off, a friend left): never an empty one
    const bare = (/** @type {any} */ s) => !!(s && s.bareNow && s.bareNow());
    if (bare(ig.screens.get("home/" + level))) level = level === "friends" ? "play" : level.endsWith("+") ? level.slice(0, -1) : "root";
    return ig.screens.has("home/" + level) ? "home/" + level : "home/root";
  };
};

module.exports.cutList = cutList;
module.exports.waysToPlay = waysToPlay;
