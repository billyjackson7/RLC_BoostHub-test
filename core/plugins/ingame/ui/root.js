"use strict";

/** The career's first screen: who one is, the list of the menus, the next match. The standard design's one. */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t, menuList, crest } = ig;

  const brand = (f) => h("div", { class: "g-brand" }, crest(f.crest, f.club), h("div", null, h("b", null, f.name), h("span", null, f.club)));

  ig.screens.set("home/root", {
    // the scene stays as it is while the light goes down the list, whatever is selected
    shot: "home",
    sig: () => JSON.stringify([ig.facts(), ig.groups().map((g) => [g.id, ig.badgeOf(g.tabs)]), ig.entriesSig("root"), ig.day().choices.length, ig.day().busy, ig.day().over, ig.companySig && ig.companySig(), ig.visitingSig && ig.visitingSig(), ig.clubBadge && ig.clubBadge(), ig.clubOn && ig.clubOn()]),
    draw(el) {
      const f = ig.facts();
      if (!f) return;
      const d = ig.day();
      el.append(
        brand(f),
        h("div", { class: "g-hello", style: { "--i": 1 } }, h("i", null, t(ig.firstDay() ? L("Willkommen,", "Welcome,") : L("Willkommen zurück,", "Welcome back,"))), h("b", null, f.name), h("span", null, t(L("Kämpfe um Titel, klettere im Ranking", "Fight for titles, climb the rankings")))),
        menuList(ig.rootItems(f, d), {
          id: "root",
          fit: 10,
          onPick: (it) => (ig.lastGroup = it.id),
        }),
        nextCard(f, d) || "",
        (ig.company && ig.company()) || (ig.visiting && ig.visiting()) || "",
        h("button", { class: "g-quick rlc-no-focus", style: { "--i": 9 }, tabindex: "-1", onclick: ig.quick }, ...ig.keys("aux"), t(L("Schnelles Match", "Quick match"))),
        RLC.browser ? h("button", { class: "g-quick g-browse rlc-no-focus", style: { "--i": 10 }, tabindex: "-1", onclick: () => RLC.browser.open() }, ...(RLC.shell.mode === "keyboard" ? ig.keys("browser") : [ctx.icon("globe", 26)]), t(L("Browser", "Browser")), RLC.browser.unread() ? h("em", null, RLC.browser.unread() > 99 ? "99+" : String(RLC.browser.unread())) : null) : ""
      );
    },
    back: () => ig.system(),
    // a card with a button of its own is up: the press is for it, as the hint says
    action: (a) => (a === "aux" && !RLC.shell.contextHints.has("rlc.note") ? (ig.quick(), true) : false),
    hints: ig.menuHints(L("Spielmenü", "Game menu")),
  });

  /** bottom right: the next match; a click goes to it */
  function nextCard(f, d) {
    const n = f.next;
    if (!n || d.over) return null;
    return h("button", { class: "ig-next g-glass rlc-no-focus", tabindex: "-1", onclick: () => ig.toPlay() }, h("small", null, t(L("Nächstes Match", "Next match")) + (n.event ? " • " + n.event : "")), h("div", null, crest(f.crest, f.club), f.tag, h("i", null, "vs"), crest(n.logo, n.name), n.tag, h("span", { class: "d" }, d.choices.length ? t(L("Heute", "Today")) : n.date)));
  }
};
