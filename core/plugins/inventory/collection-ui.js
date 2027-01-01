"use strict";

/** The collection (window): what the car is worth outside the garage, the collection's goals, trading up (collection.js). */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const GRADE = {
    uncommon: L("Ungewöhnlich", "Uncommon"), rare: L("Selten", "Rare"), "very-rare": L("Sehr selten", "Very rare"),
    import: L("Import", "Import"), exotic: L("Exotisch", "Exotic"), "black-market": L("Schwarzmarkt", "Black market"),
  };
  const WHY = { few: L("Dafür fehlen dir noch Items", "You do not have enough items for this"), gone: L("Von dieser Stufe hast du schon alles", "You have everything of that grade already"),
    worn: L("Das fährst du gerade", "Your car wears this"), wait: L("Das hast du erst gekauft", "You only just bought this"), again: L("Der Preis hat sich geändert", "The price has changed") };
  const bp = (n) => (typeof RLC !== "undefined" && RLC.inventory && RLC.inventory.bp ? RLC.inventory.bp(n) : `${n} BP`);
  const coin = ctx.bpCoin || bp;
  /** one of the player's own goes to the market */
  const sell = (x) => async () => {
    const yes = await ctx.ui.choice({
      title: t(L("{name} verkaufen?", "Sell {name}?"), { name: x.name }),
      text: t(L("Du bekommst {n}. Das Item ist dann weg.", "You get {n}. The item is gone then."), { n: bp(x.price) }),
      options: [{ label: L("Verkaufen", "Sell"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }],
    });
    if (!yes) return;
    const r = await ctx.invoke("marketSell", { id: x.id, price: x.price });
    if (!r || !r.ok) throw new Error(t((r && WHY[r.why]) || L("Das hat nicht geklappt", "That did not work")));
    ctx.ui.toast(t(L("Verkauft: {n}", "Sold: {n}"), { n: bp(r.got) }), "success");
  };
  const sellRow = (x) => ({
    key: "s-" + x.id, icon: "coin", title: x.name,
    sub: [t(GRADE[x.grade]), x.worn ? t(L("fährst du gerade", "on your car")) : x.wait ? t(L("in {n} Tagen verkäuflich", "can be sold in {n} days"), { n: x.wait }) : ""].filter(Boolean).join(" · "),
    side: coin(x.price, { after: x.way > 0 ? " ▲" : x.way < 0 ? " ▼" : "" }), off: x.worn || x.wait > 0, run: sell(x),
  });
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const trade = (x) => async () => {
    const yes = await ctx.ui.choice({
      title: t(L("5 × {a} gegen 1 × {b}?", "5 × {a} for 1 × {b}?"), { a: t(GRADE[x.grade]), b: t(GRADE[x.to]) }),
      text: t(L("Weg sind dann: {names}. Was dein Auto trägt, bleibt.", "These go: {names}. What your car wears stays."), { names: x.items.map((y) => y.name).join(", ") }),
      options: [{ label: L("Tauschen", "Trade"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }],
    });
    if (!yes) return;
    const r = await ctx.invoke("trade", { grade: x.grade });
    if (!r || !r.ok) throw new Error(t((r && WHY[r.why]) || L("Das hat nicht geklappt", "That did not work")));
    const show = typeof RLC !== "undefined" && RLC.dropReel && RLC.dropReel.trade;
    if (show) return void show({ item: { kind: "item", ...r.got }, grade: r.got.grade, past: r.past.map((y) => ({ kind: "item", ...y })) });
    ctx.ui.toast(t(L("Du bekommst: {name} ({grade})", "You get: {name} ({grade})"), { name: r.got.name, grade: t(GRADE[r.got.grade]) }), "success");
  };
  page(ctx, {
    tab: { id: "inventory.collection", section: "garage", title: L("Sammlung", "Collection"), order: 17, visible: () => !!(ctx.game.snapshot() || {}).career && !!ctx.snapshot(), ingame: { sub: L("Was dein Auto dir bringt", "What your car does for you") } },
    load: () => ctx.invoke("view"),
    none: L("Gerade nicht da.", "Not there right now."),
    sub: (v) => t(L("Stil {n} von 100", "Style {n} of 100"), { n: v.style.score }),
    spec(v) {
      const s = v.style;
      const style = {
        title: L("Dein Auto", "Your car"),
        big: [{ label: L("Stil", "Style"), value: s.score }, { label: L("Mehr Reichweite", "More reach"), value: `+${Math.round((s.push - 1) * 100)} %` }],
        lines: [
          L("Seltene Items an deinem Auto bringen Clips auf BoosTok und deinen Streams mehr Zuschauer.", "Rare items on your car bring your BoosTok clips and your streams more viewers."),
          s.look ? { text: L("Ganzer Look: fünf seltene Teile auf einmal, das fällt auf.", "A whole look: five rare parts at once, people notice."), tone: "good" } : { text: L("Fünf sehr seltene Teile auf einmal ergeben einen Look mit Extrapunkten.", "Five very rare parts at once make a look with extra points."), tone: "dim" },
        ],
      };
      const want = s.wanted ? {
        title: L("Das wollen gerade alle", "What everybody wants right now"),
        lines: [{ text: `${s.wanted.name} (${t(GRADE[s.wanted.grade])})`, tone: s.wears ? "good" : "" }, s.wears ? { text: L("Du fährst es: +15 % Reichweite, bis der Shop wechselt.", "You drive it: +15 % reach until the shop changes."), tone: "good" } : L("Fahr es, solange es im Shop vorne steht: +15 % Reichweite.", "Drive it while it stands first in the shop: +15 % reach.")],
      } : null;
      if (v.mode !== "own") return [{ id: "car", title: L("Dein Auto", "Your car"), left: [style], right: [want, { title: L("Sammeln", "Collecting"), lines: [L("Mit eigenem Inventar sammelst du Items, bekommst Drops fürs Spielen und tauschst sie hoch.", "With an inventory of your own you collect items, get drops for playing and trade them up.")], rows: [{ key: "on", icon: "car", title: L("Zum Item-Shop", "To the item shop"), run: async () => ctx.ui.select("inventory.shop") }] }] }];
      return [
        { id: "car", title: L("Dein Auto", "Your car"), left: [style], right: [want] },
        {
          id: "trade", title: L("Tauschen", "Trade up"), badge: v.trade.some((x) => x.n >= x.need) ? "!" : null,
          left: [{ title: L("Fünf gegen eins", "Five for one"), lines: [L("Fünf Items, die du nicht fährst, werden zu einem der nächsten Stufe.", "Five items you do not drive become one of the next grade.")], rows: v.trade.map((x) => ({ key: "t-" + x.grade, icon: "star", title: `${t(GRADE[x.grade])} → ${t(GRADE[x.to])}`, sub: t(L("{n} von {need} da", "{n} of {need} there"), { n: x.n, need: x.need }), off: x.n < x.need, run: trade(x) })) }],
          right: [{ title: L("Ziele", "Goals"), big: [{ label: L("Gesammelt", "Collected"), value: v.collection.n }], lines: v.collection.goals.map((g) => ({ text: t(g.done ? L("{n} Items: geschafft", "{n} items: done") : L("{n} Items: ein Drop, {grade}", "{n} items: a drop, {grade}"), { n: g.at, grade: t(GRADE[g.drop]) }), tone: g.done ? "good" : "dim" })) }],
        },
        {
          id: "sell", title: L("Verkaufen", "Sell"),
          left: [{ title: L("Deine Items auf dem Markt", "Your items on the market"), lines: v.sell.length ? null : [L("Hier steht, was du kaufst, ziehst oder tauschst. Was du beim Start behalten hast, bleibt bei dir.", "What you buy, draw or trade shows up here. What you kept at the start stays with you.")], rows: v.sell.slice(0, 80).map(sellRow) }],
          right: [{ title: L("Der Markt", "The market"), big: [{ label: L("Deine BoostPoints", "Your BoostPoints"), value: coin(v.points) }], lines: [
            L("▲ teurer als vor einer Woche, ▼ günstiger.", "▲ dearer than a week ago, ▼ cheaper."),
            L("Ein Viertel vom Preis behält der Markt.", "The market keeps a quarter of the price."),
            { text: L("Verkaufst du viel von einer Stufe, fällt ihr Preis für ein paar Tage.", "Sell a lot of one grade and its price drops for a few days."), tone: "dim" },
          ] }],
        },
      ];
    },
  });
};
