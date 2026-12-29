"use strict";

/**
 * Drops (window): the page in the garage's menu (what waits, the shop, what was in the last ones), and opening one.
 * How many wait stands on the garage's entry of the first screen (the tab's badge).
 */
module.exports = function activate(ctx) {
  const PAGE = "drops.main";
  /** so long the item stays on the car at most, when nobody leaves the page */
  const WEAR_MS = 180000;
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);

  const GRADE = {
    uncommon: L("Ungewöhnlich", "Uncommon"),
    rare: L("Selten", "Rare"),
    "very-rare": L("Sehr selten", "Very rare"),
    import: L("Import", "Import"),
    exotic: L("Exotisch", "Exotic"),
    "black-market": L("Schwarzmarkt", "Black market"),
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
    collection: L("Für deine Sammlung", "For your collection"),
    viral: L("Für einen viralen Clip", "For a viral clip"),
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
  /** a career without an inventory of its own: nothing drops there */
  const off = () => !!(ctx.snapshot() || {}).off;
  const OFF = L("Drops brauchen ein eigenes Inventar. Dann bekommst du sie fürs Spielen: nach Matches, Ranked-Saisons und Titeln.", "Drops need an inventory of your own. Then you get them for playing: after matches, ranked seasons and titles.");
  const toShop = () => ctx.ui.select("inventory.shop");
  const ready = () => t(waiting() === 1 ? L("1 Drop zum Öffnen", "1 drop to open") : L("{n} Drops zum Öffnen", "{n} drops to open"), { n: waiting() });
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

  // ------------------------------------------------------------------ opening it: the reel (reel.js)

  /** an item as the reel shows it */
  const reelItem = (it, grade) => ({ name: nameOf(it), grade, gradeName: t(GRADE[grade]), type: slotName(it), art: () => pic(it) });
  /** the drawn one stands a few places before the end: some more are on their way when it stops */
  const PLACE = 39;
  const lined = (got) => {
    const items = (got.past || []).map((x) => reelItem(x, x.grade));
    const at = Math.min(PLACE, items.length);
    items[at] = reelItem(got.item, got.grade);
    return { items, at };
  };
  const noteOf = (got) =>
    got.twice
      ? { text: got.money ? t(L("Hattest du schon: {n} Karrieregeld dafür", "You already had it: {n} of career money for it"), { n: money(got.money) }) : L("Hattest du schon", "You already had it") }
      : { text: L("Neu in deinem Inventar", "New in your inventory"), good: true };
  /** @param {any} got what the drop held @param {{ next?: any, onShown?: () => void, onClose?: () => void }} [more] */
  const reel = (got, more) => RLC.dropReel.play({ title: DROP[got.drop], grade: got.drop, ...lined(got), note: noteOf(got), ...(more || {}) });
  if (typeof RLC !== "undefined" && RLC.dropReel)
    /** five items for one (inventory): the same reel */
    RLC.dropReel.trade = async (got) => {
      await loadNames();
      RLC.dropReel.play({ title: L("Fünf gegen eins", "Five for one"), label: L("Wird getauscht", "Trading up"), grade: got.grade, ...lined(got), note: noteOf(got) });
    };

  // ------------------------------------------------------------------ the page

  ctx.ui.addTab({
    id: PAGE,
    section: "garage",
    title: L("Drops", "Drops"),
    order: 60,
    visible,
    badge: waiting,
    ingame: { sub: L("Öffnen, was du erspielt hast", "Open what you earned by playing"), icon: "star" },
    render: classic,
  });

  // (its pages stand in a root of their own, where the plugin's style sheet does not reach)
  const OLD_LOOK = `
.dr-tier-uncommon { --dr: #7fc4e8; } .dr-tier-rare { --dr: #5b8cff; } .dr-tier-very-rare { --dr: #a87bff; } .dr-tier-import { --dr: #ff6464; } .dr-tier-exotic { --dr: #f4d35e; } .dr-tier-black-market { --dr: #ff4fd8; }
.dr-old { display: grid; gap: 16px; }
.dr-old-row { display: grid; grid-template-columns: 52px 1fr auto; align-items: center; gap: 14px; padding: 10px 0; border-top: 1px solid rgba(146, 178, 208, .14); }
.dr-old-row > div { grid-column: 2; } .dr-old-row b { display: block; color: var(--dr); } .dr-old-row small { opacity: .7; }
.dr-old-row :is(.dr-box, .dr-pic) { grid-column: 1; width: 44px; height: 44px; display: grid; place-items: center; color: var(--dr); background: center / contain no-repeat; }
.dr-old-row .dr-box svg { width: 34px; height: 34px; }`;

  /** the classic menu's page: the same three parts under each other */
  function classic(/** @type {any} */ el) {
    const kit = ctx.ui.kit;
    const root = h("div", { class: "dr-old" });
    if (off()) return void el.append(kit.card({ title: L("Drops", "Drops"), body: [h("p", null, t(OFF))], actions: [kit.button(L("Zum Item-Shop", "To the item shop"), { key: "dr/shop", kind: "primary", onClick: toShop })] }));
    el.append(h("style", null, OLD_LOOK), root);
    let v = null;
    let busy = false;
    /** the drop that was opened last, on top until the page is left */
    let got = null;
    const act = (/** @type {() => Promise<any>} */ fn) => async () => {
      if (busy) return;
      busy = true;
      try {
        await fn();
        await ctx.game.refresh();
      } catch (e) {
        ctx.ui.toast(e.message, "error");
      }
      busy = false;
      await load();
    };
    async function openOld(/** @type {any} */ x) {
      const r = await call("open", { id: x.id });
      const more = v.waiting.find((/** @type {any} */ y) => y.id !== x.id);
      reel(r, { onClose: () => ((got = r), draw()), next: more ? { label: L("Nächster Drop", "Next drop"), run: act(() => openOld(more)) } : null });
    }
    const buy = (/** @type {any} */ x) =>
      act(async () => {
        const yes = await ctx.ui.choice({ title: DROP[x.grade], text: t(L("Für {price} Karrieregeld kaufen?", "Buy it for {price} of career money?"), { price: money(x.price) }), options: [{ label: L("Kaufen", "Buy"), value: true, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: false }] });
        if (!yes) return;
        await call("buy", { ...x, left: v.left });
        ctx.ui.toast(L("Gekauft. Der Drop liegt bei deinen Drops.", "Bought. The drop is with your drops."), "success");
      });
    const chances = (/** @type {string} */ grade) => v.holds[grade].map((/** @type {any} */ x) => `${t(GRADE[x.grade])} ${percent(x.chance)}`).join(" · ");
    const row = (/** @type {any} */ art, /** @type {string} */ grade, /** @type {any} */ title, /** @type {any} */ sub, /** @type {any} */ side) => h("div", { class: `dr-old-row dr-tier-${grade}` }, art, h("div", null, h("b", null, title), h("small", null, sub)), side);
    const result = () => row(pic(got.item), got.grade, nameOf(got.item), `${t(GRADE[got.grade])} · ${slotName(got.item)} · ${got.twice ? (got.money ? t(L("Hattest du schon: {n} Karrieregeld dafür", "You already had it: {n} of career money for it"), { n: money(got.money) }) : t(L("Hattest du schon", "You already had it"))) : t(L("Neu in deinem Inventar", "New in your inventory"))}`, null);
    function draw() {
      if (!v) return;
      const nodes = [
        got ? kit.card({ title: DROP[got.drop], body: [result()] }) : null,
        kit.card({
          title: L("Deine Drops", "Your drops"),
          chip: v.waiting.length ? String(v.waiting.length) : null,
          body: v.waiting.length
            ? v.waiting.slice(0, 30).map((/** @type {any} */ x) => row(box(x.grade), x.grade, t(DROP[x.grade]), `${t(FROM[x.from])} · ${chances(x.grade)}`, kit.button(L("Öffnen", "Open"), { key: "drops/old/open/" + x.id, kind: "primary", onClick: act(() => openOld(x)) })))
            : [h("p", null, t(L("Drops gibt es fürs Spielen in Rocket League. Sie warten hier, so lange du willst.", "You get drops for playing in Rocket League. They wait here for as long as you like.")))],
        }),
        v.shop.length
          ? kit.card({
              title: L("Shop", "Shop"),
              body: [h("p", null, t(L("Du kannst {n} Drops pro Woche kaufen, diese Woche noch {left}.", "You can buy {n} drops a week, {left} more this week."), { n: v.perWeek, left: v.left })), ...v.shop.map((/** @type {any} */ x) => row(box(x.grade), x.grade, t(DROP[x.grade]), chances(x.grade), kit.button(money(x.price), { key: "drops/old/buy/" + x.grade, disabled: v.left < 1, onClick: buy(x) })))],
            })
          : null,
        v.log.length ? kit.card({ title: L("Zuletzt", "Latest"), body: v.log.slice(0, 12).map((/** @type {any} */ x) => row(pic(x.item), x.grade, nameOf(x.item), `${t(GRADE[x.grade])} · ${slotName(x.item)}`, x.money ? money(x.money) : null)) }) : null,
      ].filter(Boolean);
      const put = () => root.replaceChildren(...nodes);
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
    }
    async function load() {
      await loadNames();
      v = await ctx.invoke("view").catch((/** @type {any} */ e) => (ctx.log.warn("drops:", e), v));
      draw();
    }
    load();
  }

  ctx.ingame.page(PAGE, (ui) => {
    let busy = false;
    let at = null;
    let inside = false;

    async function open(page, drop) {
      if (busy || !drop) return;
      busy = true;
      try {
        const got = await call("open", { id: drop.id });
        const more = ((page.v && page.v.waiting) || []).find((x) => x.id !== drop.id);
        // behind the show its page is there already, and the item is on the car as soon as it is out
        reel(got, {
          onShown: () => {
            if (!here()) return;
            page.sub = null; // (after "next": the one before is put away)
            page.open({ got, card: null });
            wear(page, page.sub);
          },
          next: more ? { label: L("Nächster Drop", "Next drop"), run: () => open(page, more) } : null,
        });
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
      const { got } = page.sub;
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
        if (off()) return { off: true };
        await loadNames();
        return ctx.invoke("view");
      },
      parts: (v) => v.off ? [] : [{ id: "mine", title: L("Deine Drops", "Your drops"), badge: v.waiting.length || null }, { id: "shop", title: L("Shop", "Shop") }, { id: "log", title: L("Zuletzt", "Latest") }],
      view(v, part, page) {
        inside = !!page.sub;
        at = null;
        if (v.off) return { left: { nodes: [ui.panel(L("Drops", "Drops"), ui.line(OFF)), ui.buttons(ui.button("dr/shop", L("Zum Item-Shop", "To the item shop"), toShop, "car"))] } };
        if (page.sub && page.sub.got) return show(page);
        if (page.sub && page.sub.all) return all(page.sub);
        return part === "shop" ? shop(v, page) : part === "log" ? log(v) : mine(v, page);
      },
      action(a, page) {
        if (a !== "aux" || page.sub || !at || page.part === "log") return false;
        openAll(page, at.grade);
        return true;
      },
      hints: (v, part) => ((v && v.off) || inside || part === "log" || (part === "mine" && !v.waiting.length) ? [] : [["aux", L("Alle Items", "All items")]]),
    };
  });

  ctx.on("got", (x) => {
    ctx.ui.toast(`${t(DROP[x.grade])}: ${t(FROM[x.from])}`, "success");
    ctx.ingame.update();
  });
};
