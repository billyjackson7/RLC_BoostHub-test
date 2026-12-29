"use strict";

/**
 * The Broadcast design, made by slipz (PR 124): the bar at the top holds every menu, and on the right who, when and how
 * much. It stands in for ui/top.js. With a controller: up from any page leads into it, L1/R1 turn the menus on their own
 * lists, L2 opens the panel with every page; the bar shows both buttons.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t, safe, keys, screens, top } = ig;
  const shell = RLC.shell;

  // his fonts are the ones of the end screen (core/assets/ranked/postmatch)
  const FONTS = [["BH-Unbounded", "unbounded.ttf", "100 900"], ["BH-Grotesk", "space-grotesk.ttf", "300 700"], ["BH-Manrope", "manrope.ttf", "300 800"], ["BH-Mono", "ibm-plex-mono.ttf", "400 700"]];
  const faces = FONTS.map(([name, file, weight]) => [name, ctx.ui.asset(`ranked/postmatch/${file}`), weight]).filter((x) => x[1]);
  document.head.append(h("style", { id: "ig-broadcast-fonts" }, faces.map(([name, url, weight]) => `@font-face{font-family:"${name}";src:url("${url}") format("truetype");font-weight:${weight};font-display:swap}`).join("\n")));

  /** the short names of the menus: one row holds them all */
  const SHORT = { career: L("Karriere", "Career"), team: L("Team", "Team"), competitions: L("Turniere", "Competitions"), wealth: L("Finanzen", "Wealth"), social: L("Browser", "Browser"), stats: L("Stats", "Stats"), club: L("Club", "Club") };
  /** things in the old look's header that have another place here (as in ui/top.js); the browser is a button of its own */
  const HEADER_OF_THE_WINDOW = /^(career-ui\.|keep-rl-open\.|road-to-pro\.|coop\.|browser\.)/;
  const count = (/** @type {any} */ b) => (b ? h("em", null, b === "dot" ? "" : b > 99 ? "99+" : String(b)) : null);

  /** who the player plays for: a club, the team of Road to Pro, or nobody @param {any} f @param {any} there in a friend's career */
  function side(f, there) {
    const name = String((there || f).club || "").trim();
    if (name && !/^(free agent|ohne verein|independent)$/i.test(name)) return { kind: "club", name, logo: there ? "" : f.crest, badge: there ? "" : f.tag };
    const sc = there ? null : safe(() => RLC.road.scene(), null);
    if (sc && Array.isArray(sc.stack) && sc.stack.length && sc.teamName && !/^(free agent|independent)$/i.test(sc.teamName)) return { kind: "stack", name: sc.teamName, logo: "", badge: t(L("Team", "Team")) };
    return { kind: "fa", name: t(L("Ohne Verein", "Free agent")), logo: "", badge: "" };
  }

  /** the menu that is on screen now: "home", "club", or a group's id */
  function here() {
    const front = ig.state.front;
    if (front === "home/root" || front === "home/system" || front.startsWith("home/sys-")) return "home";
    if (front.startsWith("home/")) return front.slice(5);
    if (/^(tab\/)?over\.(club|training|locker|begin)/.test(front)) return "club";
    return ig.pageNow().group || "";
  }
  const menus = () => [{ id: "home", title: L("Start", "Home"), badge: 0, run: () => ig.home("root") }, ...ig.rootItems()];
  /** L1/R1 on a list: the next menu @param {number} n */
  ig.turnMenu = (n) => {
    const list = menus();
    const i = Math.max(0, list.findIndex((x) => x.id === here()));
    list[(i + n + list.length) % list.length].run();
    return true;
  };

  let armed = 0; // the logo was pressed once: what it does stands there for a moment
  /** @type {any} */ let disarm = null;
  function logo() {
    const c = RLC.community;
    if (!c) return ig.home("root");
    clearTimeout(disarm);
    if (armed) {
      armed = 0;
      c.join();
    } else {
      armed = 1;
      disarm = setTimeout(() => ((armed = 0), ig.sync()), 7000);
    }
    ig.sync();
  }

  let was = "";
  /** @param {any} c the career */
  function draw(c) {
    const there = ig.abroad ? ig.abroad() : null;
    const own = c ? ig.facts() : null;
    const f = there ? { avatar: "", ...own, crest: "", ...there } : own;
    const s = ig.state.front ? screens.get(ig.state.front) : null;
    document.documentElement.classList.toggle("bos-root", ig.state.front === "home/root");
    const hidden = ig.state.front === "title" || !!(s && s.bare) || !f;
    top.style.display = hidden ? "none" : "";
    if (hidden) return void (was = "");
    const friends = shell.sideAvailable ? shell.sideBadgeTotal() : 0;
    const mail = shell.tabs.has("hub.inbox") ? safe(() => shell.tabBadge(shell.tabs.get("hub.inbox")), 0) : 0;
    const news = RLC.browser ? safe(() => RLC.browser.unread(), 0) : 0;
    const at = here();
    const list = c ? menus() : [];
    const team = side(f, there);
    const rl = ig.only("header:rocket-league") && ig.rocketLeagueNow ? ig.rocketLeagueNow() : null;
    // what other plugins put up here: drawn anew when it changes, or their button came late (the creator hub's "LIVE")
    const nodes = [...shell.headerItems.values()].filter((x) => !HEADER_OF_THE_WINDOW.test(x.id)).sort((a, b) => a.order - b.order).map((x) => safe(() => x.render(), null)).filter(Boolean);
    const lists = ig.state.front.startsWith("home/") || !!(ig.split && ig.split()); // L1/R1 turn the menus
    const paged = !!(ig.turns && ig.turns()); // L2/R2 belong to the page
    const sig = JSON.stringify([rl, f.name, f.ovr, f.avatar.slice(-40), f.date, f.money, f.crest, team, there && there.moneyIs, !!c, friends, mail, news, shell.mode, at, lists, paged, armed, list.map((x) => [x.id, t(x.title), x.badge]), nodes.map((n) => n.outerHTML)]);
    if (sig === was) return;
    was = sig;
    const on = ctx.input.pointer ? null : ctx.focus.current;
    const held = on && top.contains(on) ? on.getAttribute("data-focus-key") : null;
    const btn = (/** @type {string} */ id, /** @type {string} */ icon, /** @type {string} */ label, /** @type {() => void} */ run, /** @type {any} */ badge, /** @type {string} */ key) =>
      h("button", { class: "ig-ib", "data-focus-key": "ig/top/" + id, title: label, "aria-label": label, onclick: run }, key ? h("span", { class: "bos-key" }, ...keys(key)) : null, ctx.icon(icon, 19), count(badge));
    top.replaceChildren(
      h(
        "div",
        { class: "ig-top-brand" },
        h("button", { class: ["bos-logo-btn", armed && "discord-arm"], "data-focus-key": "ig/top/logo", "aria-label": armed ? t(RLC.community.say.title) : "BoostHub", title: armed ? t(RLC.community.say.title) : "BoostHub", onclick: logo }, h("img", { class: "ig-top-logo", src: ctx.ui.asset("boosthub.png"), alt: "" }), armed ? h("span", { class: "bos-join-dc" }, t(RLC.community.say.title)) : null),
        !c ? null : h("button", { class: "ig-ib bos-all", "data-focus-key": "ig/top/all", title: t(L("Alle Seiten", "All pages")), "aria-label": t(L("Alle Seiten", "All pages")), onclick: () => ig.drawer(true) }, paged ? null : h("span", { class: "bos-key" }, ...keys("menuL")), h("i", { class: "bos-burger" })),
        h(
          "nav",
          { class: ["bos-top-nav", lists && "turn"] },
          h("span", { class: "bos-key" }, keys("menus")[0]),
          list.map((x) => h("button", { class: ["bos-nav-tab", x.id === at && "on"], "data-focus-key": "ig/nav/" + x.id, onclick: x.run }, h("span", null, t(SHORT[/** @type {keyof typeof SHORT} */ (x.id)] || x.title)), count(x.badge))),
          h("span", { class: "bos-key" }, keys("menus")[1])
        )
      ),
      h(
        "div",
        { class: "ig-top-right" },
        h("div", { class: ["ig-top-team", team.kind] }, team.logo ? h("img", { src: team.logo, alt: "" }) : team.badge ? h("em", null, team.badge) : null, h("span", null, team.name)),
        h("button", { class: "g-cell ig-top-user", "data-focus-key": "ig/top/me", onclick: () => c && ig.system() }, h("span", { class: "g-pic", style: f.avatar ? { backgroundImage: `url("${f.avatar}")` } : null }, f.avatar ? null : f.crest ? h("img", { src: f.crest, alt: "" }) : ctx.icon("user", 18)), h("span", null, h("b", null, f.name), h("small", null, f.ovr ? "OVR " + f.ovr : team.name))),
        h("div", { class: "g-cell ig-top-date" }, ctx.icon("calendar", 17), h("span", null, h("small", null, t(L("Datum", "Date"))), h("b", null, f.date))),
        typeof f.money === "number" ? h("div", { class: "g-cell coin" }, ctx.icon("coin", 17), h("span", null, h("small", null, t(there ? there.moneyIs : f.player ? L("Vermögen", "Wealth") : L("Budget", "Budget"))), h("b", null, ctx.ui.money(f.money, { full: true })))) : null,
        // (without a career of one's own there is nothing to open from here)
        !c ? null : h(
          "div",
          { class: "end" },
          ...nodes,
          rl ? h("button", { class: "ig-ib", "data-focus-key": "ig/top/rl", title: t(rl.say), "aria-label": t(rl.say), onclick: rl.run }, ctx.icon("car", 19), rl.open ? null : h("em", null, "")) : null,
          RLC.browser ? btn("browser", "globe", t(L("Browser", "Browser")) + " (B)", () => RLC.browser.open(), news, "") : null,
          shell.tabs.has("hub.inbox") ? btn("inbox", "inbox", ig.nameOf(shell.tabs.get("hub.inbox")), () => ig.openPage("hub.inbox"), mail, "") : null,
          shell.sideAvailable ? btn("friends", "users", t(L("Freunde und Nachrichten", "Friends and messages")), () => ig.side(), friends, paged ? "" : "menuR") : null,
          btn("settings", "gear", t(L("Einstellungen", "Settings")), () => ig.settings(), 0, "options")
        )
      )
    );
    fit();
    const again = held && top.querySelector(`[data-focus-key="${CSS.escape(held)}"]`);
    if (again) ctx.focus.mark(again, true, true);
  }
  /** more menus, a longer language, a narrower screen: what is least needed goes first, no menu is ever cut off */
  const STEPS = ["fit-1", "fit-2", "fit-3", "fit-4"];
  function fit() {
    top.classList.remove(...STEPS);
    const brand = top.firstElementChild;
    for (const step of STEPS) {
      if (!brand || brand.scrollWidth <= brand.clientWidth + 1) return;
      top.classList.add(step);
    }
  }
  window.addEventListener("resize", fit);
  if (document.fonts) document.fonts.addEventListener("loadingdone", fit);

  ig.drawTop = draw;
  /** the controller reaches the bar from every screen (ui/frame.js) */
  ig.alsoFront = () => (top.style.display === "none" ? null : top);
};
