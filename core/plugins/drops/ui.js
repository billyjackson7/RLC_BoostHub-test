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
    pass: L("Aus dem Boost Pass", "From the Boost Pass"),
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
    points: L("Dafür reichen deine BoostPoints nicht", "Not enough BoostPoints for this"),
  };

  const waiting = () => (ctx.snapshot() || {}).waiting || 0;
  const visible = () => !!ctx.snapshot();
  /** a career without an inventory of its own: nothing drops there */
  const off = () => !!(ctx.snapshot() || {}).off;
  const OFF = L("Drops brauchen ein eigenes Inventar. Dann bekommst du sie fürs Spielen: nach Matches, Ranked-Saisons und Titeln.", "Drops need an inventory of your own. Then you get them for playing: after matches, ranked seasons and titles.");
  const toShop = () => ctx.ui.select("inventory.shop");
  const ready = () => ((n) => t(n === 1 ? L("1 Drop zum Öffnen", "1 drop to open") : L("{n} Drops zum Öffnen", "{n} drops to open"), { n }))(waiting() + (ours() ? ours().count() : 0));
  const money = (n) => ctx.ui.money(n, { full: true });
  /** the item shop counts in BoostPoints (inventory/ui.js) */
  const till = () => (typeof RLC !== "undefined" && RLC.inventory && RLC.inventory.bp ? RLC.inventory : null);
  const cost = (n) => (till() ? till().bp(n) : money(n));
  /** what an item was worth that they had already: BoostPoints, money in what was opened before there were any */
  const paid = (x) => (x.bp && till() ? till().bp(x.money) : money(x.money));
  const percent = (chance) => String(chance / 10) + " %";
  const IC = () => (typeof RLC !== "undefined" && RLC.itemCards) || null;
  /** the crates and cards of the shop (car-presets/cards.js), plain buttons where the garage is not there */
  const cardOf = (o) => (IC() ? IC().card(o) : h("button", { "data-focus-key": o.key, "data-focus-default": o.first ? "1" : null, onclick: o.run, onfocus: o.onPick || null }, h("b", null, t(o.title)), " ", o.sub ? h("small", null, t(o.sub)) : null, " ", o.price || ""));
  const gridOf = (cards, kind) => (IC() ? IC().grid(cards, kind) : h("div", null, cards));
  const crate = (grade) => (IC() ? IC().crate(grade) : ctx.icon("star", 44));
  /** our own drops, by code (plugin free-decals): they belong to the player, not to a career */
  const ours = () => (typeof RLC !== "undefined" && RLC.ownDrops) || null;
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
      const demo = RLC.ingame && RLC.ingame.demo;
      if (demo) demo(it && it.kind !== "decal" ? it : null);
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
      ? { text: got.money ? t(L("Hattest du schon: {n} dafür", "You already had it: {n} for it"), { n: paid(got) }) : L("Hattest du schon", "You already had it") }
      : { text: L("Neu in deinem Inventar", "New in your inventory"), good: true };
  /** @param {any} got what the drop held @param {{ next?: any, all?: any, onShown?: () => void, onClose?: () => void }} [more] */
  const reel = (got, more) => RLC.dropReel.play({ title: DROP[got.drop], grade: got.drop, ...lined(got), note: noteOf(got), ...(more || {}) });
  /** the career's own screens catch up, after what was in the drop is on screen */
  const fresh = () => Promise.resolve(ctx.game.refresh()).catch((e) => ctx.log.debug("after a drop: " + (e && e.message)));
  /** the reel's button for all that are left: every one opened in one go, what was in them side by side, the best first
   * @param {any[]} list the drops that wait @param {() => any} done */
  const all = (list, done) =>
    list.length < 2 ? null : {
      label: t(L("Alle öffnen ({n})", "Open all ({n})"), { n: list.length }),
      run: async () => {
        try {
          const { got } = await call("open-all", { ids: list.map((x) => x.id) });
          const sorted = [...got].sort((a, b) => ORDER.indexOf(b.grade) - ORDER.indexOf(a.grade));
          const o = ctx.ui.overlay({
            kind: "full",
            className: "dr-look",
            title: t(L("{n} Drops geöffnet", "{n} drops opened"), { n: got.length }),
            buttons: [{ label: L("Fertig", "Done"), kind: "primary" }],
            render: (el) => el.append(h("div", { class: "dr-look-in" }, gridOf(sorted.map((x, i) => cardOf({ key: "dr/all/" + i, i, grade: x.grade, title: nameOf(x.item), sub: slotName(x.item), art: IC() && x.item.kind !== "decal" ? IC().item(x.item.slot, x.item.id) : pic(x.item), tag: !x.twice ? L("Neu", "New") : x.money ? "+ " + paid(x) : L("Hattest du schon", "You already had it") })), "small"))),
            onClose: done,
          });
          // the way on is selected, not a card
          const ok = o.foot.querySelector(".rlc-btn");
          if (ok) ok.setAttribute("data-focus-default", "1");
          fresh();
        } catch (e) {
          ctx.ui.toast(e.message, "error");
          if (done) done();
        }
      },
    };
  /** opens the first of these, the others one press further */
  async function chain(list, done) {
    try {
      const got = await call("open", { id: list[0].id });
      await loadNames();
      const rest = list.slice(1);
      reel(got, { onClose: done, next: rest.length ? { label: L("Nächster Drop", "Next drop"), run: () => chain(rest, done) } : null, all: all(rest, done) });
      fresh();
    } catch (e) {
      ctx.ui.toast(e.message, "error");
    }
  }
  if (typeof RLC !== "undefined" && RLC.dropReel)
    /** five items for one (inventory): the same reel */
    RLC.dropReel.trade = async (got) => {
      await loadNames();
      RLC.dropReel.play({ title: L("Fünf gegen eins", "Five for one"), label: L("Wird getauscht", "Trading up"), grade: got.grade, ...lined(got), note: noteOf(got) });
    };

  // ------------------------------------------------------------------ what can come out, as pictures

  const STEP = 60;
  /** what one wants to see first stands last here */
  const FIRST = ["anthem", "engine", "antenna", "topper", "finish", "trail", "body", "boost", "goal", "wheels", "decal"];
  /** every item a drop can hold, by grade @param {string} grade */
  async function look(grade) {
    let list;
    try {
      await loadNames();
      list = await ctx.invoke("items", { grade });
    } catch (e) {
      return void ctx.ui.toast(e.message, "error");
    }
    let now = list[0] && list[0].grade;
    let many = STEP;
    ctx.ui.overlay({
      kind: "full",
      className: "dr-look",
      kicker: L("Das kann drin sein", "What can be in it"),
      title: DROP[grade],
      render: (el) => {
        const root = h("div", { class: "dr-look-in" });
        el.append(root);
        const draw = () => {
          const g = list.find((x) => x.grade === now) || { items: [], grade: now, chance: 0 };
          // what is there to win first
          const items = [...g.items].sort((a, b) => Number(!!a.owned) - Number(!!b.owned) || FIRST.indexOf(b.slot) - FIRST.indexOf(a.slot));
          root.replaceChildren(
            h("nav", { class: "dr-look-g" }, list.map((x) => h("button", { class: [`dr-tier-${x.grade}`, x.grade === now && "on"], "data-focus-key": "dr/look/" + x.grade, onclick: () => ((now = x.grade), (many = STEP), draw()) }, h("b", null, t(GRADE[x.grade])), h("em", null, percent(x.chance)), h("small", null, t(x.items.length === 1 ? L("1 Item", "1 item") : L("{n} Items", "{n} items"), { n: x.items.length }))))),
            gridOf(items.slice(0, many).map((it, i) => cardOf({ key: `dr/item/${it.id}`, i, grade: now, title: nameOf(it), sub: slotName(it), art: IC() && it.kind !== "decal" ? IC().item(it.slot, it.id) : pic(it), tag: it.owned ? L("Deins", "Yours") : null })), "small"),
            items.length > many ? h("button", { class: "rlc-btn", "data-focus-key": "dr/look/more", onclick: () => ((many += STEP), draw()) }, t(L("Mehr zeigen ({n})", "Show more ({n})"), { n: items.length - many })) : ""
          );
        };
        draw();
      },
    });
  }

  /** the drops for sale, as cards of the item shop (plugin inventory) */
  let stock = null;
  const best = (list) => `${t(GRADE[list[0].grade])} ${percent(list[0].chance)}`;
  if (typeof RLC !== "undefined")
    RLC.dropShop = {
      load: async () => void (stock = off() ? null : await ctx.invoke("view").catch(() => null)),
      sig: () => stock && [stock.left, stock.shop],
      till: () => (stock ? t(L("noch {n} diese Woche", "{n} more this week"), { n: stock.left }) : ""),
      /** @param {() => any} done called when something was bought or opened */
      cards: (done) =>
        (stock ? stock.shop : []).map((x) => ({
          key: "inv/drop/" + x.grade, grade: x.grade, title: DROP[x.grade], sub: best(stock.holds[x.grade]), art: crate(x.grade), price: till() && till().coin ? till().coin(x.price) : cost(x.price), cost: x.price,
          odds: (ui) => odds(stock.holds[x.grade]),
          look: () => look(x.grade),
          run: () => buyOne(x, stock.left, done),
        })),
    };
  const odds = (list) => h("div", { class: "dr-odds" }, list.map((x) => h("div", { class: `dr-tier-${x.grade}` }, h("b", null, t(GRADE[x.grade])), h("span", null, t(x.n === 1 ? L("1 Item", "1 item") : L("{n} Items", "{n} items"), { n: x.n })), h("em", null, percent(x.chance)))));
  let asking = false;
  /** how many: a slider in the dialog, up to what the week and the purse allow */
  function amount(x, max) {
    let n = 1;
    const text = h("p", { class: "rlc-ov-text" });
    const say = (v) => ((n = v), (text.textContent = v === 1 ? t(L("Für {price} kaufen?", "Buy it for {price}?"), { price: cost(x.price) }) : t(L("{n} für {price} kaufen?", "Buy {n} for {price}?"), { n: v, price: cost(x.price * v) })), "× " + v);
    say(1);
    return { n: () => n, node: h("div", { class: "dr-many" }, text, max > 1 ? ctx.ui.kit.slider({ value: 1, min: 1, max, key: "dr/many", format: say }) : null) };
  }
  /** buy one or several, and open them right away when they like */
  async function buyOne(x, left, done) {
    if (asking) return;
    if (left < 1) return void ctx.ui.toast(WHY.week);
    asking = true;
    try {
      if (till() && !(await till().need(x.price))) return;
      const many = amount(x, Math.min(left, Math.floor((stock.purse || 0) / x.price)));
      const yes = await ctx.ui.choice({ title: DROP[x.grade], above: many.node, options: [{ label: L("Kaufen und öffnen", "Buy and open"), value: 2, kind: "primary", first: true }, { label: L("Nur kaufen", "Only buy"), value: 1 }, { label: L("Abbrechen", "Cancel"), value: 0 }] });
      if (!yes) return;
      const r = await call("buy", { ...x, left, n: many.n() });
      if (yes === 2) await chain(r.drops, done);
      else ctx.ui.toast(r.drops.length > 1 ? t(L("{n} Drops gekauft. Sie liegen bei deinen Drops.", "{n} drops bought. They are with your drops."), { n: r.drops.length }) : L("Gekauft. Der Drop liegt bei deinen Drops.", "Bought. The drop is with your drops."), "success");
      await ctx.game.refresh();
      await RLC.dropShop.load();
      if (done) done();
    } catch (e) {
      ctx.ui.toast(e.message, "error");
    } finally {
      asking = false;
    }
  }

  // ------------------------------------------------------------------ the page

  ctx.ui.addTab({
    id: PAGE,
    section: "garage",
    title: L("Drops", "Drops"),
    order: 60,
    visible,
    badge: () => waiting() + (ours() ? ours().count() : 0),
    ingame: { sub: L("Öffnen, was du erspielt hast", "Open what you earned by playing"), icon: "star" },
    render: classic,
  });

  // (its pages stand in a root of their own, where the plugin's style sheet does not reach)
  const OLD_LOOK = `
.dr-tier-uncommon { --dr: #7fc4e8; } .dr-tier-rare { --dr: #5b8cff; } .dr-tier-very-rare { --dr: #a87bff; } .dr-tier-import { --dr: #ff6464; } .dr-tier-exotic { --dr: #f4d35e; } .dr-tier-black-market { --dr: #ff4fd8; }
.dr-old { display: grid; gap: 16px; }
.dr-old-row { display: grid; grid-template-columns: 52px 1fr auto; align-items: center; gap: 14px; padding: 10px 0; border-top: 1px solid rgba(146, 178, 208, .14); }
.dr-old-row > div { grid-column: 2; } .dr-old-row b { display: block; color: var(--dr); } .dr-old-row small { opacity: .7; }
.dr-old-row .dr-pic { grid-column: 1; width: 44px; height: 44px; display: grid; place-items: center; color: var(--dr); background: center / contain no-repeat; }
.dr-old-code { display: flex; gap: 12px; }`;

  const HINT = L("Drops gibt es fürs Spielen in Rocket League. Sie warten hier, so lange du willst.", "You get drops for playing in Rocket League. They wait here for as long as you like.");
  /** the same drops lie on each other: one card with their number. Ours come first */
  function piles(v) {
    const by = new Map();
    for (const x of (v && v.waiting) || []) by.has(x.grade) ? by.get(x.grade).push(x) : by.set(x.grade, [x]);
    return [...by].sort((a, b) => ORDER.indexOf(b[0]) - ORDER.indexOf(a[0])).map(([grade, list]) => ({ key: "drops/mine/" + grade, grade, title: DROP[grade], sub: FROM[list[0].from], tag: list.length > 1 ? "× " + list.length : null, art: crate(grade), first: false, list, look: () => look(grade), odds: () => odds(v.holds[grade]) }));
  }
  const ORDER = Object.keys(GRADE);

  /** the classic menu's page */
  function classic(/** @type {any} */ el) {
    const kit = ctx.ui.kit;
    const root = h("div", { class: "dr-old" });
    el.append(h("style", null, OLD_LOOK), root);
    let v = null;
    let busy = false;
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
      const rest = v.waiting.filter((/** @type {any} */ y) => y.id !== x.id);
      reel(r, { onClose: load, next: rest.length ? { label: L("Nächster Drop", "Next drop"), run: act(() => openOld(rest[0])) } : null, all: all(rest, load) });
    }
    const row = (/** @type {any} */ art, /** @type {string} */ grade, /** @type {any} */ title, /** @type {any} */ sub, /** @type {any} */ side) => h("div", { class: `dr-old-row dr-tier-${grade}` }, art, h("div", null, h("b", null, title), h("small", null, sub)), side);
    function draw() {
      const mine = ours() ? ours().cards(load) : [];
      const list = v ? piles(v) : [];
      const nodes = [
        kit.card({
          title: L("Deine Drops", "Your drops"),
          body: [
            mine.length || list.length ? gridOf([...mine.map((o) => cardOf({ ...o, key: o.key.replace("drops/", "drops/old/") })), ...list.map((o) => cardOf({ ...o, key: "drops/old/open/" + o.list[0].id, run: act(() => openOld(o.list[0])) }))], "wide") : h("p", null, t(off() ? OFF : HINT)),
          ],
          actions: [off() ? kit.button(L("Zum Item-Shop", "To the item shop"), { key: "dr/shop", kind: "primary", onClick: toShop }) : null, ours() && ours().codes() ? kit.button(L("Code einlösen", "Redeem a code"), { key: "drops/old/code", onClick: () => ours().code(load) }) : null].filter(Boolean),
        }),
        ours() && ours().pools() ? kit.card({ title: L("Nur unsere eigenen Decals", "Only our own decals"), body: [gridOf(ours().pools().map((o) => cardOf({ ...o, key: o.key.replace("drops/", "drops/old/") })), "wide")] }) : null,
        v && v.log.length ? kit.card({ title: L("Zuletzt", "Latest"), body: v.log.slice(0, 12).map((/** @type {any} */ x) => row(pic(x.item), x.grade, nameOf(x.item), `${t(GRADE[x.grade])} · ${slotName(x.item)}`, x.money ? paid(x) : null)) }) : null,
      ].filter(Boolean);
      const put = () => root.replaceChildren(...nodes);
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
    }
    async function load() {
      await loadNames();
      if (ours()) await ours().load();
      v = off() ? null : await ctx.invoke("view").catch((/** @type {any} */ e) => (ctx.log.warn("drops:", e), v));
      if (root.isConnected !== false) draw();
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
        const rest = ((page.v && page.v.waiting) || []).filter((x) => x.id !== drop.id);
        // behind the show its page is there already, and the item is on the car as soon as it is out
        reel(got, {
          onShown: () => {
            if (!here()) return;
            page.sub = null; // (after "next": the one before is put away)
            page.open({ got, card: null });
            wear(page, page.sub);
          },
          next: rest.length ? { label: L("Nächster Drop", "Next drop"), run: () => open(page, rest[0]) } : null,
          all: all(rest, () => {
            page.sub = null;
            page.load();
          }),
        });
        ctx.game.refresh();
      } catch (e) {
        ctx.ui.toast(e.message, "error");
      }
      busy = false;
      page.load();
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
        left: { nodes: ui.panel(null, shown, ui.line(got.twice ? (got.money ? t(L("Hattest du schon: {n} dafür", "You already had it: {n} for it"), { n: paid(got) }) : L("Hattest du schon", "You already had it")) : L("Neu in deinem Inventar", "New in your inventory"), got.twice ? "dim" : "g-up")) },
        bar: { cta: { key: "drops/ok", title: L("Fertig", "Done"), icon: "check", first: true, run: close } },
      };
    }

    /** which card is looked at: its side stays when the page is drawn again */
    let looked = "";
    function mine(v, page) {
      const again = () => page.load();
      const list = [...(ours() ? ours().cards(again) : []), ...(v.off ? [] : piles(v)).map((o) => ({ ...o, run: () => open(page, o.list[0]) }))];
      const codes = ours() && ours().codes() ? ui.button("drops/code", L("Code einlösen", "Redeem a code"), () => ours().code(again), "star") : null;
      if (!list.length) {
        const own = ours() && ours().pools();
        return { left: { nodes: [v.off ? ui.panel(null, ui.line(OFF)) : ui.empty("star", L("Gerade kein Drop da", "No drop here right now"), HINT), ui.buttons(...[v.off ? ui.button("dr/shop", L("Zum Item-Shop", "To the item shop"), toShop, "car") : ui.button("dr/buy", L("Drops kaufen", "Buy drops"), toShop, "coin"), codes].filter(Boolean)), own ? h("div", { class: "dr-own" }, gridOf(own.map((o) => cardOf(o)), "wide fix")) : null] }, right: v.off ? undefined : { title: L("Wofür es Drops gibt", "What gives you drops"), nodes: ways() } };
      }
      const side = h("div", { class: "sh-r g-panel g-glass" });
      const now = list.find((o) => o.key === looked) || list[0];
      const pick = (o) => {
        looked = o.key;
        at = o;
        side.replaceChildren(
          ...[
            h("h2", null, t(o.title)),
            o.odds(),
            h("button", { class: "g-cta sh-go", "data-focus-key": "drops/go", onclick: () => o.run() }, h("b", null, t(L("Öffnen", "Open")))),
            ui.buttons(...[ui.button("drops/look", L("Ansehen, was drin sein kann", "See what can be in it"), () => o.look(), "search"), codes].filter(Boolean)),
          ].filter(Boolean)
        );
      };
      const cards = list.map((o, i) => cardOf({ ...o, i, first: o === now, onPick: () => pick(o) }));
      pick(now);
      return { full: h("div", { class: "sh" }, h("div", { class: "sh-l" }, h("div", { class: "sh-h" }, h("p", null, ready())), ui.scroll("drops/mine", gridOf(cards, "three fix"))), side) };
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
        ui.line(L("Was du simulierst, zählt nicht. Als Wochenziel zählen Freeplay, Lektionen, Heatseeker und der Club-Drill.", "What you simulate does not count. Free play, lessons, Heatseeker and the club's drill count as weekly goals."), "dim")
      ),
    ];

    function log(v) {
      if (!v.log.length) return { left: { nodes: ui.empty("star", L("Noch keinen Drop geöffnet", "No drop opened yet")) } };
      const ld = ui.listDetail({
        id: "drops/log",
        items: v.log.map((x, i) => ({ ...x, i })),
        key: (x) => String(x.i),
        row: (x) => ({ title: nameOf(x.item), sub: `${t(GRADE[x.grade])} · ${slotName(x.item)}`, art: pic(x.item), side: x.money ? paid(x) : ui.date(x.date) }),
        detail: (x) => ui.panel(null, card(x.item, x.grade), ui.kv([[L("Aus", "From"), DROP[x.drop]], [L("Geöffnet", "Opened"), ui.date(x.date)], x.twice ? [L("Hattest du schon", "You already had it"), paid(x)] : null])),
      });
      return { left: { nodes: ui.scroll("drops/log", ld.list) }, right: { nodes: ld.detail } };
    }

    return {
      title: L("Drops", "Drops"),
      place: "garage",
      when: visible,
      load: async () => {
        await loadNames();
        if (ours()) await ours().load();
        if (off()) return { off: true, own: ours() ? ours().count() : 0 };
        return ctx.invoke("view");
      },
      parts: (v) => v.off ? [] : [{ id: "mine", title: L("Deine Drops", "Your drops"), badge: v.waiting.length + (ours() ? ours().count() : 0) || null }, { id: "log", title: L("Zuletzt", "Latest") }],
      view(v, part, page) {
        inside = !!page.sub;
        at = null;
        if (page.sub && page.sub.got) return show(page);
        return part === "log" ? log(v) : mine(v, page);
      },
      action(a, page) {
        if (a !== "aux" || page.sub || !at || page.part === "log") return false;
        at.look();
        return true;
      },
      hints: (v, part) => (inside || part === "log" || !at ? [] : [["aux", L("Alle Items", "All items")]]),
    };
  });

  ctx.on("got", (x) => {
    ctx.ui.toast(`${t(DROP[x.grade])}: ${t(FROM[x.from])}`, "success");
    ctx.ingame.update();
  });
};
