"use strict";

/**
 * A private match with friends (jalon, issue 212) as a page of the menu in Rocket League: who plays where, how many, how
 * long, bots and mutators. What is picked and every step come from the co-op plugin (coop/ui.js, RLC.coop.priv), the same
 * as in the hub's Co-op tab.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig || !ig.own) return;
  const { h, L, t } = ig;
  const X = () => RLC.coop && RLC.coop.priv;
  const face = (x) => ctx.icon(x ? "user" : "plus", 34);
  const next = (list, now) => list[(list.indexOf(now) + 1) % list.length];
  const SIDE = { against: L("Gegen dich", "Against you"), with: L("Mit dir", "With you"), out: L("Nicht dabei", "Not in it") };
  const onOff = (x) => (x ? L("An", "On") : L("Aus", "Off"));

  const page = ig.own("over.private", {
    over: true,
    place: "play",
    title: L("Privates Match", "Private match"),
    sub: L("Nur zum Spass, zählt nicht in der Karriere", "Just for fun, does not count in the career"),
    load: () => RLC.coop.view(),
    every: 2000,
    sig: () => {
      const x = X();
      return JSON.stringify([x.v, x.party().map((m) => [m.id, m.name, m.online, m.game, x.side(m)]), x.others().map((m) => [m.id, m.name, m.online, m.invited]), x.pick.mode, x.pick.minutes, x.pick.fill, x.pick.rules]);
    },
    view: () => {
      const x = X();
      const v = x.v;
      const p = x.pick;
      if (v.run)
        return {
          left: { title: L("Privates Match", "Private match"), nodes: [ig.big([{ label: L("Grösse", "Size"), value: `${v.run.mode}v${v.run.mode}` }]), ig.panel(null, ig.line(x.stage()))] },
          right: { nodes: h("div", { class: "g-cards g-rows" }, ig.row({ key: "pv/stop", first: true, art: ctx.icon("close", 32), title: L("Abbrechen", "Cancel"), run: () => x.act("privateStop").then(() => page.load()) })) },
        };
      const { least, mode, holes } = x.sizes();
      const set = (k, val) => () => ((p[k] = val), page.draw());
      const there = x.party();
      const people = there.map((m, i) => ig.row({ key: "pv/f/" + m.id, i, first: !i, art: face(m), title: m.name || "?", sub: x.bookOf(m) || (m.online ? "Online" : "Offline"), side: SIDE[x.side(m)], cls: x.side(m) === "out" ? "s-off" : "", run: () => (x.move(m, next(there.length > 1 ? ["against", "with", "out"] : ["against", "with"], x.side(m))), page.draw()) }));
      const rest = x.others().map((m, i) => ig.row({ key: "pv/i/" + m.id, i: i + people.length, first: !people.length && !i, art: face(null), title: m.name, sub: m.invited ? L("Eingeladen", "Invited") : m.online ? L("Online: in die Party holen", "Online: bring into the party") : "Offline", side: m.online && !m.invited ? L("Einladen", "Invite") : "", off: !m.online, run: () => x.invite(m).then(() => page.load()) }));
      const sizes = [1, 2, 3].filter((k) => k >= least);
      return {
        left: {
          title: L("Wer spielt wo?", "Who plays where?"),
          nodes: people.length + rest.length ? ig.scroll("pv/people", h("div", { class: "g-cards g-rows" }, people, rest)) : ig.empty("users", L("Noch keine Freunde", "No friends yet"), L("Lade zuerst einen Freund ein: Spielen, «Mit Freunden».", "Invite a friend first: Play, \"With friends\".")),
        },
        right: {
          title: L("Das Match", "The match"),
          nodes: people.length
            ? [
                h(
                  "div",
                  { class: "g-cards g-rows" },
                  ig.row({ key: "pv/go", art: ctx.icon("play", 32), title: L("Match starten", "Start the match"), sub: v.error ? x.err(v.error) : `${mode}v${mode}`, on: true, run: () => x.act("privateStart", x.wanted()).then(() => page.load()) }),
                  v.last ? ig.row({ key: "pv/again", art: ctx.icon("refresh", 32), title: L("Revanche", "Rematch"), sub: v.last.won ? t(L("Zuletzt gewonnen {s}", "Won the last one {s}"), { s: v.last.score.join(":") }) : t(L("Zuletzt verloren {s}", "Lost the last one {s}"), { s: v.last.score.join(":") }), run: () => x.act("privateAgain").then(() => page.load()) }) : null,
                  ig.row({ key: "pv/size", art: ctx.icon("users", 32), title: L("Grösse", "Size"), side: `${mode}v${mode}`, run: set("mode", next(sizes, mode)) }),
                  ig.row({ key: "pv/min", art: ctx.icon("calendar", 32), title: L("Länge", "Length"), side: t(L("{n} Min.", "{n} min"), { n: p.minutes }), run: set("minutes", next(v.minutes || [5], p.minutes)) }),
                  ig.row({ key: "pv/fill", art: ctx.icon("gear", 32), title: L("Bots auf leere Plätze", "Bots in the empty seats"), side: onOff(p.fill && holes > 0), off: holes <= 0, run: set("fill", !p.fill) }),
                  (v.rules || []).length ? ig.row({ key: "pv/rules", art: ctx.icon("star", 32), title: "Mutators", sub: v.rules.join(", "), side: onOff(p.rules), run: set("rules", !p.rules) }) : null
                ),
              ]
            : ig.panel(null, ig.line(L("Zum Spass gegeneinander oder zusammen spielen, 1v1 bis 3v3. Hol links einen Freund in die Party.", "Play against each other or together for fun, 1v1 to 3v3. Bring a friend on the left into the party."))),
        },
      };
    },
  });
  /** the page, when there is somebody to play with; else null (the list "Play" asks) */
  ig.privateMatch = () => (X() && (X().party().length || X().others().length) ? () => page.show() : null);
};
