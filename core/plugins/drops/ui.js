"use strict";

/**
 * Drops (window): the page in the garage's menu (what waits, the shop, what was in the last ones), and opening one.
 * How many wait stands on the garage's entry of the first screen (the tab's badge).
 */
module.exports = function activate(ctx) {
  const PAGE = "drops.main";
  const SHOW_MS = 3000;
  /** so long the item stays on the car at most, when nobody leaves the page */
  const WEAR_MS = 180000;
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);

  const GRADE = {
    uncommon: L("Ungewöhnlich", "Uncommon"),
    rare: L("Selten", "Rare"),
    "very-rare": L("Sehr selten", "Very Rare"),
    import: L("Import", "Import"),
    exotic: L("Exotisch", "Exotic"),
    "black-market": L("Schwarzmarkt", "Black Market"),
  };
  const DROP = {
    uncommon: L("Ungewöhnlicher Drop", "Uncommon Drop"),
    rare: L("Seltener Drop", "Rare Drop"),
    "very-rare": L("Sehr seltener Drop", "Very Rare Drop"),
    import: L("Import-Drop", "Import Drop"),
    exotic: L("Exotischer Drop", "Exotic Drop"),
    "black-market": L("Schwarzmarkt-Drop", "Black Market Drop"),
  };
  const FROM = {
    goal: L("Für ein Wochenziel", "For a weekly goal"),
    series: L("Für eine gewonnene Serie", "For a won series"),
    cup: L("Für deinen Platz in einem Turnier", "For your place in a tournament"),
    ranked: L("Für deine Ranked-Saison", "For your ranked season"),
    shop: L("Aus dem Shop", "From the shop"),
  };
  const WHY = {
    gone: L("Diesen Drop gibt es nicht mehr", "This drop is no longer there"),
    empty: L("Im Moment gibt es keine Items für Drops", "There are no items for drops at the moment"),
    inventory: L("Das Item liess sich nicht ins Inventar legen. Der Drop bleibt dir.", "The item could not be put into the inventory. You keep the drop."),
    price: L("Der Preis hat sich geändert", "The price has changed"),
    again: L("Das ist schon gekauft", "That is bought already"),
    week: L("Diese Woche hast du schon alle gekauft", "You have bought all of them this week"),
    money: L("Dafür reicht dein Geld nicht", "You do not have enough money"),
  };

  const waiting = () => (ctx.snapshot() || {}).waiting || 0;
  const visible = () => !!ctx.snapshot();
  const ready = () => t(waiting() === 1 ? L("1 Drop zum Öffnen", "1 drop to open") : L("{n} Drops zum Öffnen", "{n} drops to open"), { n: waiting() });
  // (ui.lite keeps what it was at the start)
  const lite = () => document.documentElement.classList.contains("rlc-lite");
  const money = (n) => ctx.ui.money(n, { full: true });
  const percent = (chance) => String(chance / 10) + " %";
  const box = (grade) => h("span", { class: `dr-box dr-tier-${grade}` }, ctx.icon("star", 44));
  const call = async (action, p) => {
    const r = await ctx.invoke(action, p);
    if (r && r.ok === false) throw new Error(t(WHY[r.why] || WHY.gone));
    return r;
  };

  // ------------------------------------------------------------------ items: names and pictures come from the garage

  const garage = () => (typeof RLC !== "undefined" && RLC.carPresets) || null;
  let cat = null;
  async function loadNames() {
    const g = garage();
    if (!g) return;
    if (!cat) cat = await g.catalogue().catch(() => null);
    if (g.own) await Promise.resolve(g.own.load()).catch(() => null);
  }
  const listOf = (slot) => ((cat && cat.slots.find((s) => s.key === slot)) || { list: slot }).list;
  const ownDecal = (it) => (it.kind === "decal" && garage() && garage().own && garage().own.get(it.id)) || null;
  function nameOf(it) {
    const g = garage();
    const d = ownDecal(it);
    const name = d ? d.name : (g && it.kind !== "decal" && g.itemName(listOf(it.slot), it.id)) || it.name || "#" + it.id;
    return it.paint && g ? `${name} (${g.paintName(it.paint)})` : name;
  }
  const slotName = (it) => (garage() ? garage().slotLabel(it.slot || "decal") : it.slot || "");
  function pic(it) {
    const g = garage();
    const el = h("i", { class: "dr-pic" });
    const d = ownDecal(it);
    if (d) return g.own.pic(d, "dr-pic");
    return g && it.kind !== "decal" ? g.withPic(el, listOf(it.slot), it.id, true) : el;
  }

  // ------------------------------------------------------------------ the item on the player's car

  let worn = 0;
  /** counts the changes: a slow one never comes after a newer one */
  let change = 0;
  const stage = () => document.querySelector("#ig-backdrop .ig-bd-car");
  async function carLook(it) {
    const g = garage();
    const v = await RLC.invoke("car-presets", "state");
    if (!v || !v.data) return null;
    const p = v.data.presets[v.data.active] || v.data.presets[0] || { name: "", items: {}, colors: {} };
    const items = { ...g.LOOK.sideItems(p, "blue") };
    // (as the garage does it: the club's look goes over a decal of one's own)
    let wrap = p.wrap && p.wrap.blue && !(v.clubKit && v.club) ? { blue: p.wrap.blue } : null;
    const d = it && ownDecal(it);
    if (d) {
      wrap = { blue: it.id };
      items.body = { id: d.body, paint: 0 };
    } else if (it && it.kind !== "decal") {
      items[it.slot] = { id: it.id, paint: it.paint || 0 };
      if (it.slot === "decal") {
        wrap = null;
        const x = cat && cat.byId.decal && cat.byId.decal.get(it.id);
        const bodies = x ? (Array.isArray(x[3]) && x[3].length ? x[3] : x[2] ? [x[2]] : []) : [];
        // a decal of another car: on that one
        const now = (items.body && items.body.id) || v.drivenBody || 0;
        if (bodies.length && !bodies.includes(now)) items.body = { id: bodies[0], paint: 0 };
      }
    }
    return { v, none: !v.data.presets.length, look: { preset: { name: p.name, items, orange: null, colors: { ...(p.colors || {}) }, ...(wrap ? { wrap } : {}) }, team: "blue" } };
  }
  async function dress(it) {
    if (!garage()) return;
    const mine = ++change;
    try {
      const x = await carLook(it);
      if (!x || mine !== change) return;
      // (without a preset the car in Rocket League is the player's own there)
      if (!it && x.none) await RLC.invoke("car-presets", "liveStop");
      else await RLC.invoke("car-presets", "live", x.look);
      if (mine === change && stage()) await garage().showCar(stage(), x.look, it ? { ...x.v, clubKit: false, useBody: true } : x.v);
    } catch (e) {
      ctx.log.debug("the item on the car: " + (e && e.message));
    }
  }
  const here = () => (ctx.ui.activeTab() || {}).id === PAGE;
  /** the item is on while its card is on screen, the player's own car is back as soon as they are somewhere else */
  function wear(page, sub) {
    clearInterval(worn);
    dress(sub.got.item);
    const till = Date.now() + WEAR_MS;
    worn = setInterval(() => {
      const shows = page.sub === sub && here() && (!sub.card || sub.card.isConnected);
      if (shows && Date.now() < till) return;
      clearInterval(worn);
      dress(null);
      if (!shows && page.sub === sub) page.sub = null; // it is under "Latest" from now on
    }, 700);
  }

  // ------------------------------------------------------------------ the page

  ctx.ui.addTab({
    id: PAGE,
    section: "garage",
    title: L("Drops", "Drops"),
    order: 60,
    visible,
    badge: waiting,
    ingame: { sub: L("Öffnen, was du erspielt hast", "Open what you earned by playing"), icon: "star" },
    render(el) {
      el.append(ctx.ui.empty({ title: L("Drops", "Drops"), text: L("Drops öffnest du im neuen Menü von BoostHub.", "You open drops in BoostHub's new menu.") }));
    },
  });

  ctx.ingame.page(PAGE, (ui) => {
    let timer = 0;
    let busy = false;
    let at = null;
    let inside = false;

    const end = (page) => {
      clearTimeout(timer);
      const sub = page.sub;
      if (!sub || !sub.got || sub.done) return;
      if (!here()) return void (page.sub = null);
      sub.done = true;
      page.draw();
      wear(page, sub);
    };
    async function open(page, drop) {
      if (busy || !drop) return;
      busy = true;
      try {
        const got = await call("open", { id: drop.id });
        page.open({ got, done: false, at: Date.now(), card: null });
        if (lite()) end(page);
        else timer = setTimeout(() => end(page), SHOW_MS);
        ctx.game.refresh();
      } catch (e) {
        ctx.ui.toast(e.message, "error");
      }
      busy = false;
      page.load();
    }
    let asking = false;
    function buy(page, x, left) {
      if (asking) return;
      if (left < 1) return void ctx.ui.toast(WHY.week);
      asking = true;
      ctx.ui
        .choice({ title: DROP[x.grade], text: t(L("Für {price} Karrieregeld kaufen?", "Buy it for {price} of career money?"), { price: money(x.price) }), options: [{ label: L("Kaufen", "Buy"), value: true, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: false }] })
        .then((yes) => yes && page.do(() => call("buy", { ...x, left }).then(() => void ctx.game.refresh()), L("Gekauft. Der Drop liegt bei deinen Drops.", "Bought. The drop is with your drops.")))
        .finally(() => (asking = false));
    }

    const openAll = (page, grade) =>
      ctx.invoke("items", { grade }).then(
        (list) => page.open({ all: grade, list }),
        (e) => ctx.ui.toast(e.message, "error")
      );

    /** what can be in a drop, how likely (the whole list: openAll) */
    const holds = (v, grade) => [
      ui.panel(
        L("Das kann drin sein", "What can be in it"),
        h("div", { class: "dr-odds" }, v.holds[grade].map((x) => h("div", { class: `dr-tier-${x.grade}` }, h("b", null, t(GRADE[x.grade])), h("span", null, t(x.n === 1 ? L("1 Item", "1 item") : L("{n} Items", "{n} items"), { n: x.n })), h("em", null, percent(x.chance))))),
        ui.line(L("Innerhalb einer Stufe ist jedes Item gleich wahrscheinlich.", "Within a grade every item is equally likely."), "dim"),
        ui.line(t(L("Hast du es schon, bekommst du {n} % vom Wert als Karrieregeld.", "If you already own it, you get {n}% of its worth as career money."), { n: v.twice }), "dim")
      ),
    ];

    function all({ all: grade, list }) {
      const rows = list.flatMap((x) => [{ head: `${t(GRADE[x.grade])} · ${percent(x.chance)}`, key: "h" + x.grade }, ...x.items.map((it) => ({ it, grade: x.grade, key: [it.kind, it.slot, it.id, it.paint || 0].join("-") }))]);
      const ld = ui.listDetail({
        id: "drops/items",
        items: rows,
        key: (x) => x.key,
        head: (x) => x.head,
        high: 80,
        row: (x) => ({ title: nameOf(x.it), sub: slotName(x.it), art: pic(x.it), side: x.it.owned ? ctx.icon("check", 26) : null }),
        detail: (x) => ui.panel(null, card(x.it, x.grade), x.it.owned ? ui.line(L("Hast du schon", "You already own it"), "dim") : null),
      });
      return { title: t(DROP[grade]), sub: L("Alles, was drin sein kann", "Everything that can be in it"), left: { nodes: ui.scroll("drops/items", ld.list) }, right: { nodes: ld.detail } };
    }
    const card = (it, grade) => h("div", { class: `dr-item dr-tier-${grade}` }, pic(it), h("b", null, nameOf(it)), h("span", null, `${t(GRADE[grade])} · ${slotName(it)}`));

    function show(page) {
      const { got, done, at: began } = page.sub;
      if (!done) return { title: t(DROP[got.drop]), full: h("div", { class: `dr-show dr-tier-${got.drop}`, style: { "--at": `${began - Date.now()}ms` } }, box(got.drop), h("b", { class: "g-glass" }, t(DROP[got.drop]))), bar: { cta: { key: "drops/skip", title: L("Überspringen", "Skip"), icon: "forward", first: true, run: () => end(page) } } };
      const close = () => {
        page.sub = null;
        page.draw();
      };
      const shown = (page.sub.card = card(got.item, got.grade));
      return {
        title: t(DROP[got.drop]),
        left: { nodes: ui.panel(null, shown, ui.line(got.twice ? (got.money ? t(L("Hattest du schon: {n} Karrieregeld dafür", "You already had it: {n} of career money for it"), { n: money(got.money) }) : L("Hattest du schon", "You already had it")) : L("Neu in deinem Inventar", "New in your inventory"), got.twice ? "dim" : "g-up")) },
        bar: { cta: { key: "drops/ok", title: L("Fertig", "Done"), icon: "check", first: true, run: close } },
      };
    }

    function mine(v, page) {
      if (!v.waiting.length) return { left: { nodes: ui.empty("star", L("Gerade kein Drop da", "No drop here right now"), L("Drops gibt es fürs Spielen in Rocket League. Sie warten hier, so lange du willst.", "You get drops for playing in Rocket League. They wait here for as long as you like.")) }, right: { title: L("Wofür es Drops gibt", "What gives you drops"), nodes: ways() } };
      const ld = ui.listDetail({
        id: "drops/mine",
        items: v.waiting,
        key: (x) => String(x.id),
        onPick: (x) => (at = x),
        row: (x) => ({ title: DROP[x.grade], sub: FROM[x.from], art: box(x.grade), side: ui.date(x.date) }),
        run: (x) => open(page, x),
        detail: (x) => holds(v, x.grade),
      });
      return { left: { nodes: ui.scroll("drops/mine", ld.list) }, right: { nodes: ld.detail }, bar: { say: [ready()], cta: { key: "drops/go", title: L("Öffnen", "Open"), icon: "star", run: () => open(page, ld.at()) } } };
    }
    const ways = () => [
      ui.panel(
        null,
        ui.kv([
          [L("Wochenziel im Training", "Weekly goal in training"), L("1 pro Woche", "1 a week")],
          [L("Gewonnene Serie", "Won series"), L("bis zu 2 pro Woche", "up to 2 a week")],
          [L("Platz 1 bis 4 in einem Turnier", "Place 1 to 4 in a tournament"), L("1 pro Woche", "1 a week")],
          [L("Belohnung der Ranked-Saison", "Ranked season reward"), L("1 pro Saison", "1 a season")],
        ]),
        ui.line(L("Was du simulierst, zählt nicht. Als Wochenziel zählen Freeplay und Heatseeker.", "What you simulate does not count. Free play and Heatseeker count as weekly goals."), "dim")
      ),
    ];

    function shop(v, page) {
      if (!v.shop.length) return { left: { nodes: ui.empty("coin", L("Der Shop hat gerade keine Drops", "The shop has no drops right now")) } };
      const ld = ui.listDetail({
        id: "drops/shop",
        items: v.shop,
        key: (x) => x.grade,
        onPick: (x) => (at = x),
        row: (x) => ({ title: DROP[x.grade], sub: L("Für Karrieregeld", "For career money"), art: box(x.grade), side: money(x.price) }),
        run: (x) => buy(page, x, v.left),
        detail: (x) => holds(v, x.grade),
      });
      return { left: { nodes: [ld.list, ui.panel(null, ui.line(t(L("Du kannst {n} Drops pro Woche kaufen, diese Woche noch {left}.", "You can buy {n} drops a week, {left} more this week."), { n: v.perWeek, left: v.left }), "dim"))] }, right: { nodes: ld.detail } };
    }

    function log(v) {
      if (!v.log.length) return { left: { nodes: ui.empty("star", L("Noch keinen Drop geöffnet", "No drop opened yet")) } };
      const ld = ui.listDetail({
        id: "drops/log",
        items: v.log.map((x, i) => ({ ...x, i })),
        key: (x) => String(x.i),
        row: (x) => ({ title: nameOf(x.item), sub: `${t(GRADE[x.grade])} · ${slotName(x.item)}`, art: pic(x.item), side: x.money ? money(x.money) : ui.date(x.date) }),
        detail: (x) => ui.panel(null, card(x.item, x.grade), ui.kv([[L("Aus", "From"), DROP[x.drop]], [L("Geöffnet", "Opened"), ui.date(x.date)], x.twice ? [L("Hattest du schon", "You already had it"), money(x.money)] : null])),
      });
      return { left: { nodes: ui.scroll("drops/log", ld.list) }, right: { nodes: ld.detail } };
    }

    return {
      title: L("Drops", "Drops"),
      place: "garage",
      when: visible,
      load: async () => {
        await loadNames();
        return ctx.invoke("view");
      },
      parts: (v) => [{ id: "mine", title: L("Deine Drops", "Your drops"), badge: v.waiting.length || null }, { id: "shop", title: L("Shop", "Shop") }, { id: "log", title: L("Zuletzt", "Latest") }],
      view(v, part, page) {
        inside = !!page.sub;
        at = null;
        if (page.sub && page.sub.got) return show(page);
        if (page.sub && page.sub.all) return all(page.sub);
        return part === "shop" ? shop(v, page) : part === "log" ? log(v) : mine(v, page);
      },
      action(a, page) {
        // any button ends the show
        if (page.sub && page.sub.got && !page.sub.done) return end(page), true;
        if (a !== "aux" || page.sub || !at || page.part === "log") return false;
        openAll(page, at.grade);
        return true;
      },
      hints: (v, part) => (inside || part === "log" || (part === "mine" && !v.waiting.length) ? [] : [["aux", L("Alle Items", "All items")]]),
    };
  });

  ctx.on("got", (x) => {
    ctx.ui.toast(`${t(DROP[x.grade])}: ${t(FROM[x.from])}`, "success");
    ctx.ingame.update();
  });
};
