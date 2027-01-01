"use strict";

/**
 * The page of a player without a club, in place of the contract page: where he stands, what is open, who looks, what comes in
 * without a wage, and "looking for team". road.desk has the words and steps for every menu (the hub's page here, the menu inside
 * Rocket League in ingame/ui/p-road.js, the tile of the game's agency in career-ui); the data is main.js deskOf.
 */

module.exports = function desk(ctx) {
  const road = ctx.road;
  const { h, L, t, kit, X, money, fmtDay, daysTo, inDays, card, kv, bar, note, act } = road;

  const data = () => (road.view && road.view.desk) || null;
  /** another part of the career page, also from that page itself */
  const part = (view) => (road.go({ tab: "career", view }), ctx.ui.refresh());
  /** the page itself, in whatever menu */
  const show = () => part("desk");

  const SEEN = [[60, L("Sehr gut sichtbar", "Very visible")], [30, L("Gut sichtbar", "Well visible")], [10, L("Etwas sichtbar", "Somewhat visible")], [1, L("Kaum sichtbar", "Hardly visible")], [0, L("Noch nicht auf dem Radar", "Not on the radar yet")]];
  const seenWord = (d) => d.creator ? L("Nur Creator", "Only a creator") : SEEN.find(([from]) => d.seen.pct >= from)[1];
  /** why the clubs look or do not: sentences, ready to show */
  const seenWhy = (d) => {
    const s = d.seen, out = [];
    if (d.creator) return [t(L("Du bist nur Creator: Kein Verein fragt dich als Spieler an.", "You are only a creator: no club asks for you as a player."))];
    if (s.why === "rank") out.push(t(L("Ohne Rang in Ranked sieht dich kein Verein. Spiel zuerst die Platzierungsspiele.", "Without a rank in Ranked no club sees you. Play your placement matches first.")));
    else if (s.why === "film") out.push(t(L("Die Scouts haben noch nichts von dir gesehen. Fünf Matches in Ranked, eine Serie 6Mans oder ein Cup reichen.", "The scouts have not seen anything of you yet. Five matches in Ranked, one 6Mans series or one cup is enough.")));
    else if (s.busy) out.push(t(L("Solange etwas offen ist, meldet sich kein weiterer Verein.", "While something is open, no other club will write.")));
    else if (s.pct > 0) out.push(t(L("So wahrscheinlich ist es, dass dir innert einer Woche ein Verein schreibt.", "This is how likely it is that a club writes to you within a week.")));
    else out.push(t(L("Dein Niveau reicht den Vereinen deiner Region noch nicht. Cups, 6Mans und ein höherer Rang helfen.", "The clubs of your region want to see more first. Cups, 6Mans and a higher rank help.")));
    if (s.watchers.length) out.push(t(L("Schauen genau hin: {clubs}.", "Watching closely: {clubs}."), { clubs: s.watchers.join(", ") }));
    if (s.streams) out.push(t(L("Deine Streams und Videos helfen dabei.", "Your streams and videos help with that.")));
    if (d.lft.until) out.push(t(L("Dein Beitrag wird bis {d} gelesen: die Scouts schauen öfter hin.", "Your post is being read until {d}: scouts look more often."), { d: fmtDay(d.lft.until) }));
    return out;
  };

  const estimate = (d) => (d.rated ? `${d.est} OVR` : /\d/.test(d.est) ? `OVR ${d.est}` : t(L("Noch nicht bewertet", "Unrated")));
  /** who he is right now: [[label, value]] */
  const status = (d) => [
    [L("Status", "Status"), t(L("Vereinslos", "Free agent"))],
    d.team ? [L("Dein Team ohne Org", "Your team without an org"), d.team] : null,
    [L("Lohn", "Wage"), t(L("{money} pro Woche", "{money} a week"), { money: "$0" })],
    [L("Region", "Region"), d.region + (d.sub ? ` (${d.sub})` : "")],
    d.creator ? null : [L("Einschätzung der Scouts", "What the scouts think"), estimate(d)],
  ].filter(Boolean);

  const OPEN = {
    invite: [L("Einladung zum Probetraining", "Invitation to a trial"), "inbox"], trial: [L("Probetraining läuft", "Trial under way"), "target"],
    offer: [L("Vertragsangebot", "Contract offer"), "briefcase"], org: [L("Eine Organisation will euer Team", "An organisation wants your team"), "users"],
  };
  /** what waits for an answer: [{ id, icon, title, sub, view: the part of the career page it opens, run }] */
  const open = (d) => d.open.map((x, i) => ({
    id: x.id + i, icon: OPEN[x.id][1], title: x.club,
    sub: [t(OPEN[x.id][0]), x.wage ? t(L("{money} pro Woche", "{money} a week"), { money: money(x.wage) }) : "", x.until ? t(L("bis {d}", "until {d}"), { d: fmtDay(x.until) }) + `, ${inDays(daysTo(x.until))}` : ""].filter(Boolean).join(" · "),
    view: "offers", run: () => part("offers"),
  }));

  const tabOf = (...ids) => ids.find((id) => { try { const x = RLC.shell.tabs.get(id); return x && (!x.visible || x.visible()); } catch { return false; } });
  /** what comes in without a club, over the last 30 days: [{ id, icon, title, sub, amount, run }] */
  const earn = (d) => {
    const e = d.earn, creator = tabOf("creator-career.main", "creator-hub.hub");
    return [
      { id: "prize", icon: "trophy", title: L("Preisgeld und Prämien", "Prize money and bonuses"), sub: t(L("{money} seit dem Start", "{money} since the start"), { money: money(e.total) }), amount: e.prize, run: () => road.go({ tab: "cups" }) },
      { id: "partner", icon: "briefcase", title: L("Partner", "Partner"), sub: e.partner && e.partner !== "partner" ? e.partner : t(e.partner ? L("Partner ohne Bindung: $200 für einen 3v3-Cup", "Independent partner: $200 for one 3v3 cup") : L("Kein Partner. Teams zu dritt bekommen nach dem ersten Cup einen angeboten.", "No partner. Teams of three are offered one after their first cup.")), amount: null, view: e.partner ? "money" : "offers", run: () => part(e.partner ? "money" : "offers") },
      { id: "creator", icon: "star", title: L("Streams und Videos", "Streams and videos"), sub: t(L("YouTube, Twitch und BoosTok", "YouTube, Twitch and BoosTok")), amount: e.creator, run: creator ? () => ctx.ui.select(creator) : null },
      e.other > 0 ? { id: "other", icon: "coin", title: L("Alles andere", "Everything else"), sub: "", amount: e.other, run: null } : null,
    ].filter(Boolean);
  };

  let n = 0; // which wording is shown
  const lft = {
    /** the text the player would send now, or the one that is out */
    text: (d) => (d.lft.until ? d.lft.last || "" : d.lft.texts[n % Math.max(1, d.lft.texts.length)] || ""),
    other: () => void (n = (n + 1) % 6),
    said: (d) => (d.lft.until ? t(L("Sichtbar bis {d}, {when}. Danach kannst du den nächsten schreiben.", "Visible until {d}, {when}. After that you can write the next one."), { d: fmtDay(d.lft.until), when: inDays(daysTo(d.lft.until)) }) : t(L("Geht auf Y und in #lft im Discord. {n} Tage lang schauen die Scouts öfter hin, erst danach geht der nächste.", "Goes on Y and into #lft in the Discord. Scouts look more often for {n} days, only then can you write the next one."), { n: d.lft.days })),
    async post(d) {
      const res = await act("lft", { n: n % Math.max(1, d.lft.texts.length) }, L("Gepostet. Antworten kommen als Direktnachricht.", "Posted. Answers arrive as direct messages."));
      if (res && res.ok) n = 0;
      return res;
    },
  };

  /** where a creator says that they want to be a pro after all */
  const creatorPath = () => ctx.ui.select("creator-path.main");
  /** the hub's page */
  function deskView() {
    const d = data();
    if (!d) return road.empty(L("Du stehst unter Vertrag. Deinen Vertrag findest du in der Karriere unter Agentur.", "You are under contract. You find it in your career, under Agency."));
    const list = open(d);
    const row = (key, x, right) => h(x.run ? "button" : "div", { class: "rp-line two", ...(x.run ? { "data-focus-key": key, onclick: x.run } : {}) }, h("span", null, h("b", null, X(x.title)), x.sub ? h("small", { class: "dim", style: { display: "block" } }, x.sub) : null), right);
    const income = card(L("Einnahmen ohne Verein", "Income without a club"), L("letzte 30 Tage", "last 30 days"), earn(d).map((x) => row("rp/desk/earn/" + x.id, x, h("b", { class: ["num", x.amount > 0 && "up"] }, x.amount == null ? "" : money(x.amount)))));
    if (d.creator)
      return h("div", { class: "rp-two" },
        h("div", { class: "rp-col" }, card(L("Nur Creator", "Only a creator"), null, status(d).slice(1).map(([a, b]) => kv(a, b)), seenWhy(d).map((x) => note(x)), h("div", { class: "rp-acts" }, kit.button(L("Zum Creator-Weg", "To the creator path"), { kind: "gold", key: "rp/desk/creator", onClick: creatorPath })))),
        h("div", { class: "rp-col" }, income));
    return h(
      "div",
      { class: "rp-two" },
      h(
        "div",
        { class: "rp-col" },
        card(L("Vereinslos", "Free agent"), null, status(d).slice(1).map(([a, b]) => kv(a, b)), h("h4", null, t(L("Wie gut die Scouts dich sehen", "How well scouts see you"))), kv(seenWord(d), `${d.seen.pct} %`, "gold"), bar(d.seen.pct / 100), seenWhy(d).map((x) => note(x))),
        card(L("Offen für dich", "Open for you"), null, list.length ? list.map((x) => row("rp/desk/open/" + x.id, x, ctx.icon("chevron", 16))) : note(L("Keine Einladung, kein Probetraining, kein Angebot. Was kommt, steht hier und unter Angebote.", "No invitation, no trial, no offer. Whatever comes is shown here and under Offers.")))
      ),
      h(
        "div",
        { class: "rp-col" },
        card(
          L("Team gesucht", "Looking for team"), d.lft.until ? t(L("bis {d}", "until {d}"), { d: fmtDay(d.lft.until) }) : null,
          h("p", { class: "rp-say" }, `“${lft.text(d)}”`), note(lft.said(d)),
          d.lft.until ? null : h("div", { class: "rp-acts" }, h("button", { class: "rp-go", "data-focus-key": "rp/desk/lft", "data-focus-default": "", onclick: () => lft.post(d) }, t(L("LFT posten", "Post LFT"))), kit.button(L("Anders formulieren", "Word it differently"), { small: true, key: "rp/desk/other", onClick: () => (lft.other(), ctx.ui.refresh()) }))
        ),
        income
      )
    );
  }

  Object.assign(road, { deskView, desk: { data, show, status, estimate, seenWord, seenWhy, open, earn, lft, creatorPath } });
};
