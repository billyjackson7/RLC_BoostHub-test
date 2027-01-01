"use strict";

/** "Play together" (window): the three ways to do it in plain words, and for every friend what is still missing (guide.js). */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const R = () => (typeof RLC !== "undefined" ? RLC : null);
  const side = async () => ctx.ui.openSide("coop.side");
  const full = () => !!(R() && R().ingame && R().ingame.full);
  const code = async () => {
    const r = await ctx.invoke("setupCode").catch(() => null);
    const c = r && (r.code || (r.v && r.v.code));
    if (!c) return void side();
    try {
      await navigator.clipboard.writeText(c);
      ctx.ui.toast(t(L("Code kopiert: {c}. Schick ihn deinem Freund.", "Code copied: {c}. Send it to your friend."), { c }), "success");
    } catch (e) {
      ctx.ui.toast(c);
    }
  };
  const invite = (id) => async () => {
    const r = await ctx.invoke("partyInvite", { id });
    if (!r || r.ok === false) throw new Error((r && r.message) || t(L("Das hat nicht geklappt", "That did not work")));
    ctx.ui.toast(t(L("Einladung ist unterwegs", "The invitation is on its way")), "success");
  };
  const list = (m) => () => h("ul", { class: "cg-steps" }, m.steps.map((s) => h("li", { class: s.ok ? "ok" : m.next && s.help === m.next.text ? "now" : "" }, ctx.icon(s.ok ? "check" : "info", 20), h("span", null, t(s.text)))));
  page(ctx, {
    tab: {
      id: "coop.guide", section: "career", title: L("Zusammen spielen", "Play together"), order: 8,
      visible: () => !!(ctx.game.snapshot() || {}).career,
      ingame: { group: "career", sub: L("Was geht, und was noch fehlt", "What you can do, and what is missing"), icon: "users" },
    },
    css: `
.cg-steps { list-style: none; margin: 8px 0 12px; padding: 0; display: grid; gap: 7px; } .cg-steps li { display: flex; align-items: center; gap: 11px; opacity: .55; } .cg-steps li.ok { opacity: 1; } .cg-steps li.ok svg { color: #5fe39a; } .cg-steps li.now { opacity: 1; font-weight: 700; } .cg-steps li.now svg { color: #ffc65c; }
`,
    load: () => ctx.invoke("guide"),
    none: L("Öffne zuerst eine Karriere.", "Open a career first."),
    sub: (v) => t(v.mates.length ? L("{a} von {b} Freunden bereit", "{a} of {b} friends ready") : L("Noch kein Freund verbunden", "No friend connected yet"), { a: v.mates.filter((m) => m.next && m.next.id === "play").length, b: v.mates.length }),
    spec(v) {
      const friends = v.mates.slice(0, 8).map((m) => ({
        title: m.name || t(L("Dein Freund", "Your friend")),
        node: list(m),
        lines: [
          m.next ? { text: t(m.next.text, m.next.vars), tone: m.next.id === "play" ? "good" : "" } : null,
          m.feel ? { text: `${t(m.feel.word)} · ${m.quality.ms} ms`, tone: m.feel.tone } : null,
          m.feel && m.feel.help ? { text: m.feel.help, tone: "dim" } : null,
        ].filter(Boolean),
        rows: m.next && m.next.id === "invite" ? [{ key: "inv-" + m.id, icon: "plus", title: L("Einladen", "Invite"), run: invite(m.id) }] : m.next && m.next.id === "play" ? [{ key: "play-" + m.id, icon: "play", title: L("Zu Ranked", "To ranked"), sub: L("Oder starte das nächste Match der Karriere", "Or start the career's next match"), run: async () => ctx.ui.select("ranked.play") }] : null,
      }));
      return [
        {
          id: "now", title: L("Jetzt spielen", "Play now"), badge: v.mates.some((m) => m.next && m.next.id === "play") ? "!" : null,
          left: friends.length ? friends : [{ title: L("Noch niemand da", "Nobody here yet"), lines: [L("Kopiere deinen Code und schick ihn einem Freund. Er gibt ihn einmal ein, danach seht ihr euch immer.", "Copy your code and send it to a friend. They enter it once, after that you always see each other.")], rows: [{ key: "code", icon: "copy", title: L("Meinen Code kopieren", "Copy my code"), run: code }, { key: "enter", icon: "edit", title: L("Code eingeben", "Enter a code"), run: side }] }],
          right: [
            { title: L("Einfach und schnell", "Quick and easy"), lines: [
              L("Einer lädt ein, der andere nimmt an. Ihr spielt Ranked, die Matches der Karriere oder ein privates Match.", "One invites, the other accepts. You play ranked, the career's matches or a private match."),
              { text: L("Der Host drückt auf Start. Rocket League öffnet sich bei allen von selbst.", "The host presses start. Rocket League opens by itself for everybody."), tone: "dim" },
            ], rows: friends.length ? [{ key: "code2", icon: "copy", title: L("Noch jemanden dazuholen", "Bring somebody else"), sub: L("Kopiert deinen Code", "Copies your code"), run: code }, { key: "side", icon: "users", title: L("Alle Freunde", "All friends"), run: side }] : null },
          ],
        },
        {
          id: "world", title: L("Eine Karriere zu zweit", "One career for two"),
          left: [{ title: L("Jeder mit eigenem Leben", "Everybody with a life of their own"), lines: [
            L("Dein Freund lebt in deiner Karriere, mit eigenem Menü, eigenem Geld, eigenem Ranked und eigenem Verein. Ihr spielt am gleichen Tag, zusammen oder gegeneinander.", "Your friend lives in your career, with a menu, money, ranked and a club of their own. You play the same day, together or against each other."),
            { text: v.road ? L("Auf dem Road to Pro geht es noch nicht: Dort spielt ihr im gleichen Team, und jeder behält sein eigenes Ranked. Mit dem ersten Vertrag könnt ihr zusammenziehen.", "Not on the Road to Pro yet: there you play in the same team, and everybody keeps their own ranked. With the first contract you can move in together.") : v.full ? L("Der Code dafür ist ein anderer als der für die Party.", "The code for it is another one than the party's.") : L("Das geht nur im BoostHub-Menü. Im alten Fenster fehlen die Seiten dafür.", "This only works in the BoostHub menu. The old window does not have the pages for it."), tone: "dim" },
          ], rows: v.road ? null : v.full ? [{ key: "together", icon: "users", title: L("Freund einziehen lassen", "Let a friend move in"), run: async () => (R().ingame.club ? R().ingame.club("invite") : side()) }] : [{ key: "menu", icon: "settings", title: L("Zum BoostHub-Menü wechseln", "Switch to the BoostHub menu"), sub: L("Einstellungen, Wo das Menü läuft", "Settings, Where the menu runs"), run: async () => ctx.ui.select("core.settings") }] }],
          right: [{ title: L("Was der Unterschied ist", "What the difference is"), lines: [
            L("Party: Dein Freund ist zu Gast. Es zählt deine Karriere.", "Party: your friend is a guest. Your career counts."),
            L("Gemeinsame Karriere: Beide haben einen eigenen Spielstand in derselben Welt. Ranked spielt jeder, wann er will.", "Career together: both have a save of their own in the same world. Everybody plays ranked whenever they like."),
          ] }],
        },
        {
          id: "feel", title: L("Wenn es sich komisch anfühlt", "When it feels off"),
          left: [{ title: L("Das hilft wirklich", "What really helps"), lines: [
            L("Kabel statt WLAN, bei beiden. Das macht am meisten aus.", "A cable instead of Wi-Fi, on both sides. It makes the biggest difference."),
            L("Der mit dem schnelleren PC und der besseren Leitung hostet: Auf seinem PC laufen die Bots und das Match.", "The one with the faster PC and the better line hosts: the bots and the match run on their PC."),
            L("Keine Downloads und kein Stream in voller Qualität während des Matches.", "No downloads and no stream in full quality during the match."),
            L("Bots mit weniger Rechenarbeit: Einstellungen, Bots, «Leichte Bots».", "Bots that need less of the PC: Settings, Bots, \"Light bots\"."),
          ], rows: [{ key: "set", icon: "settings", title: L("Zu den Einstellungen", "To the settings"), run: async () => ctx.ui.select("core.settings") }] }],
          right: [{ title: L("Warum es anders ist als online", "Why it differs from online"), lines: [
            { text: L("Es gibt keinen Server von Psyonix dazwischen. Der Host spielt ohne Verzögerung, der Freund mit dem Weg zwischen euren zwei PCs.", "There is no Psyonix server in between. The host plays without a delay, the friend with the way between your two PCs."), tone: "dim" },
          ] }],
        },
      ];
    },
  });
};
