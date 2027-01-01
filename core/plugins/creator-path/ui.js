"use strict";

/** Creator path (window): the steps, the contract, tonight's co-stream, the awards. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  // (the start of a career offers this way while the plugin is on: career-setup/start-flow.js)
  if (typeof RLC !== "undefined") RLC.creatorPath = true;
  const t = (x, v) => ctx.t(x, v);
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const n0 = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
  const cash = (n) => ctx.ui.money(n, { full: true });
  const act = (id, q) => async () => {
    const r = await ctx.invoke(id, q);
    if (!r || r.ok === false) throw new Error((r && r.message) || t(L("Das hat nicht geklappt", "That did not work")));
    if (r.text) ctx.ui.toast(r.text, "success");
  };
  const take = (x) => async () => {
    const yes = await ctx.ui.choice({ title: x.name, text: t(L("{pay} pro Woche für 12 Wochen. Dafür jede Woche zwei Streams und zwei Videos oder Clips.", "{pay} a week for 12 weeks. For it two streams and two videos or clips every week."), { pay: cash(x.pay) }), options: [{ label: L("Unterschreiben", "Sign"), value: "yes", kind: "primary" }, { label: L("Ablehnen", "Decline"), value: "no" }, { label: L("Später", "Later"), value: "" }] });
    if (yes) await act("sign", { id: x.id, no: yes === "no" })();
  };
  const quit = async () => {
    const yes = await ctx.ui.choice({ title: L("Den Creator-Weg verlassen?", "Leave the creator path?"), text: L("Dein Content-Vertrag endet. Deine Kanäle bleiben, und du kannst jederzeit zurück.", "Your content contract ends. Your channels stay and you can come back at any time."), options: [{ label: L("Verlassen", "Leave"), value: 1, kind: "danger" }, { label: L("Bleiben", "Stay"), value: 0 }] });
    if (yes) await act("stop")();
  };
  ctx.on("step", (x) => ctx.ui.notify && ctx.ui.notify({ kicker: t(L("Creator-Weg", "Creator path")), title: x.name, text: x.text, timeout: 9000 }));
  page(ctx, {
    tab: {
      id: "creator-path.main", section: "career", title: L("Creator-Weg", "Creator path"), order: 44,
      visible: () => ((c) => !!c && c.mode === "player")((ctx.game.snapshot() || {}).career),
      ingame: { group: "career", sub: L("Vom kleinen Kanal zum Star der Szene", "From a small channel to a star of the scene"), icon: "play" },
    },
    load: () => ctx.invoke("view"),
    none: L("Das gibt es in Spielerkarrieren.", "This is for player careers."),
    sub: (v) => (v.on && v.size ? t(L("{n} Follower auf allen Kanälen", "{n} followers on every channel"), { n: n0(v.size.total) }) : ""),
    spec(v) {
      if (v.off) return [{ id: "off", title: L("Creator", "Creator"), left: [{ title: L("Deine Kanäle sind aus", "Your channels are off"), lines: [L("Schalte das Plugin «Socials» wieder ein, dann geht es hier weiter.", "Switch the plugin \"Socials\" on again and it goes on here.")] }] }];
      const steps = { title: L("Der Weg", "The path"), rows: v.steps.map((x) => ({ key: "s-" + x.id, icon: x.done ? "check" : "star", title: x.name + (x.now ? " ★" : ""), sub: x.gives, side: x.at ? n0(x.at) : "" })) };
      if (!v.on)
        return [{ id: "start", title: L("Creator werden", "Become a creator"),
          left: [{ title: L("Eine andere Karriere", "Another kind of career"), lines: [
            L("Hier zählen nicht Titel, sondern Menschen, die dir zuschauen. Du lädst hoch, gehst live, streamst die RLCS mit und bekommst Verträge bei Clubs, ohne im Kader zu stehen.", "Titles do not count here, people who watch you do. You upload, go live, co-stream the RLCS and get contracts at clubs without being in the squad."),
            { text: L("Du kannst weiter spielen wie bisher. Beides zusammen geht auch.", "You can go on playing as before. Both together works too."), tone: "dim" },
          ], rows: [
            { key: "go", icon: "play", title: L("Creator und Profi", "Creator and pro"), sub: L("Clubs wollen dich auch als Spieler", "Clubs want you as a player too"), run: act("start") },
            { key: "only", icon: "star", title: L("Nur Creator", "Only a creator"), sub: L("Keine Angebote als Spieler", "No offers as a player"), run: act("start", { only: true }) },
          ] }], right: [steps] }];
      const deal = v.deal
        ? { title: L("Dein Content-Vertrag", "Your content contract"), big: [{ label: v.deal.name, value: t(L("{n} / Woche", "{n} / week"), { n: cash(v.deal.pay) }) }], lines: [
            { text: t(L("Diese Woche: {a} von {b} Streams, {c} von {d} Videos oder Clips. Noch {n} Tage.", "This week: {a} of {b} streams, {c} of {d} videos or clips. {n} days left."), { a: v.deal.streams, b: v.deal.duty.streams, c: v.deal.posts, d: v.deal.duty.posts, n: v.deal.left }), tone: v.deal.streams >= v.deal.duty.streams && v.deal.posts >= v.deal.duty.posts ? "good" : "" },
            v.deal.missed ? { text: t(L("{n} Wochen in Folge zu wenig. Nach drei ist Schluss.", "{n} weeks in a row too little. After three it is over."), { n: v.deal.missed }), tone: "bad" } : { text: t(L("Läuft noch {n} Tage.", "Runs for {n} more days."), { n: v.deal.days }), tone: "dim" },
          ], rows: [{ key: "studio", icon: "play", title: L("Zum Studio", "To the studio"), run: async () => ctx.ui.select("creator-career.main") }] }
        : v.offers.length
          ? { title: L("Angebote von Clubs", "Offers from clubs"), rows: v.offers.map((x) => ({ key: "o-" + x.id, icon: "briefcase", title: x.name, sub: x.again ? L("Will verlängern", "Wants to extend") : t(L("Noch {n} Tage", "{n} more days"), { n: x.days }), side: cash(x.pay), run: take(x) })) }
          : { title: L("Noch kein Vertrag", "No contract yet"), lines: [v.size.total < 2000 ? L("Ab 2000 Followern schauen kleine Clubs hin.", "From 2000 followers on small clubs take a look.") : L("Clubs melden sich, wenn sie jemanden suchen. Bleib sichtbar.", "Clubs get in touch when they look for somebody. Stay visible.")] };
      const air = v.air ? { title: t(L("Heute läuft {ev}", "On today: {ev}"), { ev: v.air.name }), lines: [v.air.done ? { text: L("Du hast heute mitgestreamt.", "You co-streamed today."), tone: "good" } : v.air.able ? L("Streame es auf deinem Kanal mit. Es kostet etwas Kraft.", "Co-stream it on your channel. It costs a little energy.") : { text: L("Co-Streams gibt es ab 15'000 Followern.", "Co-streams come with 15,000 followers."), tone: "dim" }], rows: v.air.able && !v.air.done ? [{ key: "cast", icon: "play", title: L("Mitstreamen", "Co-stream"), run: act("cast") }] : null } : null;
      return [
        { id: "now", title: L("Heute", "Today"), badge: v.offers.length && !v.deal ? v.offers.length : null,
          left: [air, deal].filter(Boolean),
          right: [
            { title: L("Deine Kanäle", "Your channels"), big: [{ label: "YouTube", value: n0(v.size.youtube) }, { label: "Twitch", value: n0(v.size.twitch) }, { label: "BoosTok", value: n0(v.size.tiktok) }], lines: [v.next ? t(L("Noch {n} bis «{x}».", "{n} to go to \"{x}\"."), { n: n0(v.next.left), x: v.next.name }) : { text: L("Höher geht es nicht.", "It does not get any higher."), tone: "good" }, { text: t(L("Als Creator verdient: {n}", "Earned as a creator: {n}"), { n: cash(v.earned) }), tone: "dim" }] },
          ] },
        { id: "way", title: L("Der Weg", "The path"), left: [steps], right: [{ title: L("Creator des Jahres", "Creator of the year"), lines: v.awards.length ? null : [L("Am Ende der Saison wählt die Szene. Wer stark wächst, hat die besten Karten.", "At the end of the season the scene votes. Who grows fast has the best chances.")], rows: v.awards.map((x) => ({ key: "w-" + x.s, title: t(L("Saison {n}: {w}", "Season {n}: {w}"), { n: x.s, w: x.first }), side: x.place ? "#" + x.place : "" })) }, { title: L("Lieber anders?", "Rather another way?"), rows: [v.only
          ? { key: "both", icon: "briefcase", title: L("Doch auch Profi werden", "Become a pro as well"), sub: L("Clubs melden sich wieder", "Clubs get in touch again"), run: act("want", { only: false }) }
          : { key: "only", icon: "star", title: L("Nur noch Creator", "Only a creator from now on"), sub: L("Keine Angebote als Spieler", "No offers as a player"), run: act("want", { only: true }) }, { key: "stop", icon: "exit", title: L("Creator-Weg verlassen", "Leave the creator path"), run: quit }] }] },
      ];
    },
  });
};
