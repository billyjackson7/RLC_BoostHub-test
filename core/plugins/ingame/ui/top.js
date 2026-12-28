"use strict";

/** The bar at the top right: who, when, how much; friends, mails, settings. The standard design's one. */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;
  const { h, L, t, safe, keys, screens, top } = ig;
  const shell = RLC.shell;

  /** things in the old look's header that have another place here: the home screen, and Rocket League itself (with the
   *  menu in its own window it has a button here, own-window.js) */
  const HEADER_OF_THE_WINDOW = /^(career-ui\.|keep-rl-open\.|road-to-pro\.|coop\.)/;
  let rightSig = "";
  function draw(c) {
    // in a friend's career: who one is there, not at home
    const there = ig.abroad ? ig.abroad() : null;
    const own = c ? ig.facts() : null;
    // (the crest is the own club's: never beside a friend's club)
    const f = there ? { avatar: "", ...own, crest: "", ...there } : own;
    const side = shell.sideAvailable ? shell.sideBadgeTotal() : 0;
    const mail = shell.tabs.has("hub.inbox") ? safe(() => shell.tabBadge(shell.tabs.get("hub.inbox")), 0) : 0;
    const extra = [...shell.headerItems.values()].filter((x) => !HEADER_OF_THE_WINDOW.test(x.id)).sort((a, b) => a.order - b.order);
    const nodes = extra.map((x) => safe(() => x.render(), null)).filter(Boolean);
    const rl = ig.only("header:rocket-league") && ig.rocketLeagueNow ? ig.rocketLeagueNow() : null;
    const sig = JSON.stringify([rl, f && [f.name, f.ovr, f.avatar.slice(-40), f.date, f.money, f.crest], there && [there.club, there.moneyIs], !!c, side, mail, shell.mode, ig.state.front, nodes.map((n) => n.outerHTML)]);
    if (sig === rightSig) return;
    rightSig = sig;
    top.replaceChildren();
    const s = ig.state.front ? screens.get(ig.state.front) : null;
    top.style.display = ig.state.front === "title" || (s && s.bare) || !f ? "none" : "";
    if (top.style.display) return;
    const btn = (icon, key, label, run, badge) => h("button", { class: "ig-ib rlc-no-focus", tabindex: "-1", title: label, "aria-label": label, onclick: run }, ...keys(key), ctx.icon(icon, 22), badge ? h("em", null, badge === "dot" ? "" : String(badge)) : null);
    top.append(
      h("button", { class: "g-cell rlc-no-focus", tabindex: "-1", onclick: () => c && ig.system && ig.system() }, h("span", { class: "g-pic", style: f.avatar ? { backgroundImage: `url("${f.avatar}")` } : null }, f.avatar ? null : f.crest ? h("img", { src: f.crest, alt: "" }) : ctx.icon("user", 24)), h("span", null, h("b", null, f.name), h("small", null, there ? [f.ovr ? "OVR " + f.ovr : "", f.club].filter(Boolean).join(" · ") : f.ovr ? "OVR " + f.ovr : f.club))),
      h("div", { class: "g-cell" }, ctx.icon("calendar", 29), h("span", null, h("small", null, t(L("Datum", "Date"))), h("b", null, f.date))),
      typeof f.money === "number" ? h("div", { class: "g-cell coin" }, ctx.icon("coin", 29), h("span", null, h("small", null, t(there ? there.moneyIs : f.player ? L("Vermögen", "Wealth") : L("Budget", "Budget"))), h("b", null, ctx.ui.money(f.money, { full: true })))) : "",
      // (without a career of one's own there is nothing to open from here)
      !c ? "" : h(
        "div",
        { class: "end" },
        ...nodes,
        rl ? h("button", { class: "ig-ib rlc-no-focus", tabindex: "-1", title: t(rl.say), "aria-label": t(rl.say), onclick: rl.run }, ctx.icon("car", 22), rl.open ? null : h("em", null, "")) : "",
        shell.sideAvailable ? h("button", { class: "ig-ib rlc-no-focus", tabindex: "-1", onclick: () => ig.side() }, "+ " + t(L("Einladen", "Invite"))) : "",
        shell.sideAvailable ? btn("users", "menuR", t(L("Freunde und Nachrichten", "Friends and messages")), () => ig.side(), side) : "",
        shell.tabs.has("hub.inbox") ? h("button", { class: "ig-ib rlc-no-focus", tabindex: "-1", onclick: () => ig.openPage("hub.inbox") }, ctx.icon("inbox", 22), mail ? h("em", null, mail === "dot" ? "" : String(mail)) : null) : "",
        btn("gear", "options", t(L("Einstellungen", "Settings")), () => ig.settings())
      )
    );
  }
  ig.drawTop = draw;
};
