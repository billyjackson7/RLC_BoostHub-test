"use strict";

/**
 * Item shop & inventory (window): the shop in the garage's menu. Left what is on offer, in the middle your own car with
 * the item on it, right its price. A running career that switches over first says here what it keeps.
 * RLC.inventory is for the garage (ingame/ui/p-garage.js): what is owned, and what the shop has today.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const L = (/** @type {any} */ de, /** @type {any} */ en) => ({ de, en });
  const t = (/** @type {any} */ x, /** @type {any} */ vars) => ctx.t(x, vars);
  const TAB = "inventory.shop";

  const GRADE = {
    uncommon: [L("Ungewöhnlich", "Uncommon"), "#7fc4ec"],
    rare: [L("Selten", "Rare"), "#6f8dff"],
    "very-rare": [L("Sehr selten", "Very rare"), "#a472ff"],
    import: [L("Import", "Import"), "#ee5a56"],
    exotic: [L("Exotisch", "Exotic"), "#f2d95c"],
    "black-market": [L("Schwarzmarkt", "Black market"), "#ff3fd8"],
  };
  const WHY = {
    money: L("Dafür reicht das Geld nicht", "Not enough money for this"),
    gone: L("Das Angebot ist vorbei", "This offer is over"),
    twice: L("Gehört dir schon", "You own this already"),
    one: L("Du hast dir schon eins davon geholt", "You already took one of these"),
    again: L("Das ist schon passiert", "That has happened already"),
  };
  const gradeOf = (/** @type {any} */ x) => t((GRADE[/** @type {keyof typeof GRADE} */ (x.grade)] || GRADE.uncommon)[0]);
  const dot = (/** @type {any} */ x) => h("i", { class: "gr-dot", style: { background: (GRADE[/** @type {keyof typeof GRADE} */ (x.grade)] || GRADE.uncommon)[1] } });

  const cash = (/** @type {number} */ n) => ctx.ui.money(n, { full: true });

  const cp = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).carPresets) || null;
  const slotName = (/** @type {string} */ slot) => (cp() ? cp().slotLabel(slot) : slot);
  const on = () => (ctx.snapshot() || {}).mode === "own";
  const there = () => !!(ctx.game.snapshot() || {}).career && !!ctx.snapshot();
  const WHAT = L("Mit eigenem Inventar fährst du nur, was dir gehört. Neue Items gibt es hier im Shop und in Drops, die du dir erspielst.", "With an inventory of your own you only drive what you own. New items come from this shop and from drops you earn by playing.");
  const WHILE_OFF = L("Jetzt ist es aus: Alle Items gehören dir, Shop und Drops ruhen. Du kannst jederzeit zurück.", "It is off now: every item is yours, shop and drops rest. You can go back at any time.");
  const switchOn = async () => {
    await ctx.settings.set("mode", "own");
    await load();
    await ctx.game.refresh();
    ctx.ui.refresh();
    ctx.ingame.update();
  };

  const LOOK = `
.sh { height: 100%; display: grid; grid-template-columns: minmax(0, 1fr) 470px; gap: 30px; } .sh-l { min-height: 0; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 14px; } .sh-l .g-scroll { height: 100%; max-height: none !important; padding: 4px 10px 8px 4px; }
.sh-h { display: flex; align-items: baseline; justify-content: space-between; gap: 20px; } .sh-h p { margin: 0; font-size: 20px; } .sh-h em { flex: none; padding: 6px 16px; border-radius: 9px; font-style: normal; font-size: 18px; font-weight: 600; color: var(--amber); background: var(--glass); border: 1.5px solid var(--edge); }
.sh-r { align-self: end; padding: 22px 26px 24px !important; } .sh-r .sh-k { display: block; font-size: 18px; font-weight: 700; text-transform: uppercase; filter: brightness(1.3); } .sh-r h2 { margin: 2px 0 12px; font-size: 36px; line-height: 1.05; font-weight: 700; text-transform: uppercase; overflow-wrap: anywhere; } .sh-r .sh-go { width: 100%; margin-top: 16px; } .sh-r .g-btns { display: grid; gap: 10px; margin-top: 12px; } .sh-r .g-btn2 { width: 100%; min-width: 0; justify-content: center;  padding: 0 12px !important; font-size: 18px !important; }
.sh-old { margin: 0 0 34px; } .sh-old header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px 16px; margin: 0 0 12px; } .sh-old h2 { margin: 0; font-size: 28px; font-weight: 800; text-transform: uppercase; } .sh-old header span { opacity: .75; } .sh-old header em { margin-left: auto; font-style: normal; font-weight: 700; color: #f0c83c; }
.sh-purse { display: flex; justify-content: flex-end; align-items: baseline; gap: 12px; margin-bottom: 8px; } .sh-purse span { opacity: .75; } .sh-purse b { font-size: 24px; font-variant-numeric: tabular-nums; }
`;
  ctx.ui.addStyle(LOOK);
  if (ctx.ingame.addStyle) ctx.ingame.addStyle(LOOK);

  // ------------------------------------------------------------------ data

  /** @type {any} */
  let v = null;
  let own = new Set();
  let shop = new Set();
  let told = false;
  function take(/** @type {any} */ next) {
    v = next || { mode: "all" };
    own = new Set(v.own || []);
    shop = new Set([...(v.limited || []), ...(v.weekly || []), ...(v.daily || [])].map((x) => x.id));
    return v;
  }
  const load = async () => take(await ctx.invoke("view"));

  if (typeof RLC !== "undefined")
    /** @type {any} */ (RLC).inventory = {
      on,
      load: () => (on() ? load() : null),
      owns: (/** @type {number} */ id) => !on() || !v || v.mode !== "own" || own.has(id),
      offered: (/** @type {number} */ id) => shop.has(id),
      open: () => ctx.ingame.open(TAB),
    };

  ctx.on("changed", async () => {
    await load().catch(() => null);
    await ctx.game.refresh();
    ctx.ui.refresh();
    ctx.ingame.update();
    if (v.mode !== "own") told = false;
    else if (!v.picked && !told) {
      told = true;
      ctx.ui.toast(t(L("Wähle jetzt in der Garage im Shop, was du behältst", "Now choose what you keep: Garage, Shop")), "success");
    }
  });

  async function run(/** @type {string} */ action, /** @type {any} */ payload) {
    const r = await ctx.invoke(action, payload).catch(() => null);
    if (r && r.ok) return take(r.view), true;
    await load().catch(() => null); // (the day went on: what is shown is not what there is)
    ctx.ui.toast(t((r && WHY[/** @type {keyof typeof WHY} */ (r.why)]) || L("Das hat nicht geklappt", "That did not work")), "error");
    return false;
  }
  async function buy(/** @type {any} */ x) {
    if (x.owned) return ctx.ui.toast(t(WHY.twice));
    if (x.taken) return ctx.ui.toast(t(WHY.one));
    if (v.balance < x.price) return ctx.ui.toast(t(WHY.money), "error");
    const special = x.before != null;
    const yes = await ctx.ui.choice({
      title: x.name,
      text: [
        t(v.club ? L("Der Verein zahlt {price}.", "The club pays {price}.") : L("Kostet {price}. Dir bleiben {rest}.", "Costs {price}. You keep {rest}."), { price: cash(x.price), rest: cash(v.balance - x.price) }),
        special ? t(L("Die anderen vier sind danach weg.", "The other four are gone after that.")) : "",
      ].filter(Boolean).join(" "),
      options: [{ label: special ? L("Dieses nehme ich", "I take this one") : L("Kaufen", "Buy"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }],
    });
    if (!yes || !(await run("buy", { id: x.id }))) return;
    const show = special && typeof RLC !== "undefined" && /** @type {any} */ (RLC).dropReel;
    // the one out of five gets its moment, like something out of a drop
    if (show) show.play({ title: L("Limited", "Limited"), instant: true, items: [{ name: x.name, grade: x.grade, gradeName: gradeOf(x), type: slotName(x.slot), art: () => IC().item(x.slot, x.id) }], at: 0, note: { text: t(L("Gehört jetzt dir", "Yours now")), good: true } });
    else ctx.ui.toast(t(L("{name} gehört jetzt dir", "{name} is yours now"), { name: x.name }), "success");
  }
  /** other items on the daily shelf */
  async function refresh() {
    if (v.balance < v.refresh) return ctx.ui.toast(t(WHY.money), "error");
    const yes = await ctx.ui.choice({ title: L("Neue Auswahl für heute?", "A new selection for today?"), text: t(L("Kostet {price}. Beim nächsten Mal heute wird es teurer.", "Costs {price}. It gets dearer the next time today."), { price: cash(v.refresh) }), options: [{ label: L("Neue Auswahl", "New selection"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }] });
    if (yes) await run("refresh", { price: v.refresh });
  }

  // ------------------------------------------------------------------ the shelves, for every menu

  /** the cards (car-presets/cards.js); plain buttons where the garage is not there */
  const plain = {
    card: (/** @type {any} */ o) => h("button", { "data-focus-key": o.key, "data-focus-default": o.first ? "1" : null, onclick: o.run, onfocus: o.onPick || null }, h("b", null, t(o.title)), " ", o.sub ? h("small", null, t(o.sub)) : null, " ", o.tag ? t(o.tag) : o.price || ""),
    grid: (/** @type {any[]} */ cards) => h("div", null, cards),
    item: () => null,
    crate: () => null,
  };
  const IC = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).itemCards) || plain;
  const drops = () => (typeof RLC !== "undefined" && /** @type {any} */ (RLC).dropShop) || null;
  const left = (/** @type {any} */ x) => (x && x.days > 1 ? t(L("noch {n} Tage", "{n} more days"), { n: x.days }) : t(L("nur heute", "today only")));
  const SHELVES = [
    { id: "limited", grid: "tall", title: L("Limited", "Limited"), text: L("Fünf Items zum Sonderpreis. Du bekommst nur eins davon.", "Five items at a special price. You only get one of them.") },
    { id: "weekly", grid: "wide", title: L("Weekly", "Weekly"), text: L("Neu an jedem Montag. Das erste Item will gerade die ganze Szene.", "New every Monday. The whole scene wants the first item right now.") },
    { id: "daily", grid: "wide", title: L("Daily", "Daily"), text: L("Jeden Karriere-Tag acht andere Items.", "Eight other items every career day.") },
  ];
  /** an offer as a card @param {any} x @param {string} key */
  const cardOf = (x, key) => ({
    x, key: key + x.id, grade: x.grade, title: x.name, sub: `${gradeOf(x)} · ${slotName(x.slot)}`, art: IC().item(x.slot, x.id),
    price: x.owned || x.taken ? "" : cash(x.price), before: x.before != null && !x.owned && !x.taken ? cash(x.before) : "",
    tag: x.owned ? L("Deins", "Yours") : x.taken ? L("Weg", "Gone") : null, off: !!x.taken,
  });

  // ------------------------------------------------------------------ what a running career keeps

  /** product id -> slot */
  const keep = new Map();
  /** @type {any} */
  let cat = null;
  let query = "";
  /** the career this choice is for: another one starts again */
  let begun = "";
  const starters = () => new Set(v.starters || []);
  const slots = () => cp().ORDER.filter((/** @type {string} */ k) => k !== "accent" && cat && cat.sorted[k]);
  async function ready() {
    const next = await load();
    if (next.mode !== "own" || next.picked || !cp()) return;
    cat = await cp().catalogue().catch(() => null);
    if (!cat || begun === next.key) return;
    begun = next.key;
    query = "";
    keep.clear();
    const free = starters();
    for (const slot of slots()) for (const x of cat.sorted[slot]) if (own.has(x.id) && !free.has(x.id)) keep.set(x.id, slot);
  }
  const toggle = (/** @type {number} */ id, /** @type {string} */ slot) => void (keep.delete(id) || keep.set(id, slot));
  const count = (/** @type {string} */ slot) => [...keep.values()].filter((x) => x === slot).length;
  async function done() {
    const yes = await ctx.ui.choice({ title: L("Mit diesen Items starten?", "Start with these items?"), text: t(L("{n} Items und das Startset. Das wählst du nur einmal.", "{n} items and the start set. You choose this only once."), { n: keep.size }), options: [{ label: L("Fertig", "Done"), value: 1, kind: "primary" }, { label: L("Weiter wählen", "Keep choosing"), value: 0 }] });
    if (yes) await run("keep", { items: [...keep].map(([id, slot]) => ({ id, slot })) });
  }

  // ------------------------------------------------------------------ the page

  ctx.ingame.page(TAB, (/** @type {any} */ ui) => {
    const pic = (/** @type {string} */ slot, /** @type {number} */ id, /** @type {string} */ cls = "") => (cp() ? cp().withPic(h("i", { class: ["gr-pic", cls] }), slot, id, true) : null);
    const tryOn = (/** @type {any} */ x) => {
      const f = /** @type {any} */ (RLC).ingame && /** @type {any} */ (RLC).ingame.tryOn;
      if (f) f(x ? { slot: x.slot, id: x.id, bodies: x.bodies || [] } : null);
    };
    const big = (/** @type {any} */ x, /** @type {any[]} */ ...more) => ui.panel(slotName(x.slot), h("div", { class: "gr-now" }, pic(x.slot, x.id, "big"), h("b", null, x.name), x.grade ? h("small", null, dot(x), " ", gradeOf(x)) : null), more);
    const fits = (/** @type {any} */ x) => x.slot === "decal" && (x.bodies || []).map((/** @type {number} */ b) => cp() && cp().itemName("body", b)).filter(Boolean).slice(0, 3).join(", ");

    /** the card that is looked at, by its key: its side stays when the page is drawn again */
    let looked = "";
    /** cards on the left, on the right (under the car) what is said about the one that is looked at @param {any} shelf @param {any[]} list @param {(o: any) => any[]} say */
    function shelves(shelf, list, say) {
      const side = h("div", { class: "sh-r g-panel g-glass" });
      const now = list.find((o) => o.key === looked) || list[0];
      const pick = (/** @type {any} */ o) => {
        looked = o.key;
        tryOn(o.x || null);
        side.replaceChildren(...say(o).flat().filter(Boolean));
      };
      const cards = list.map((o, i) => IC().card({ ...o, i, first: o === now, onPick: () => pick(o), run: () => o.run() }));
      pick(now);
      return {
        full: h("div", { class: "sh" }, h("div", { class: "sh-l" }, h("div", { class: "sh-h" }, h("p", null, t(shelf.text)), h("em", null, shelf.till || "")), ui.scroll("inv/" + shelf.id, IC().grid(cards, shelf.grid + " fix"))), side),
      };
    }
    const go = (/** @type {string} */ key, /** @type {any} */ label, /** @type {string} */ price, /** @type {() => void} */ run) => h("button", { class: "g-cta sh-go", "data-focus-key": key, onclick: run }, h("b", null, t(label)), price ? h("small", null, price) : null);
    const purse = (/** @type {number} */ price) => [v.club ? L("Vereinsbudget", "Club budget") : L("Dein Geld", "Your money"), cash(v.balance), v.balance < price ? "bad" : ""];

    const EMPTY = () => ({ left: { nodes: ui.empty("car", L("Der Shop ist noch leer", "The shop is still empty"), L("Die Item-Liste von Rocket League fehlt noch.", "Rocket League's item list is not there yet.")) } });
    function offers(/** @type {string} */ part) {
      if (part === "drops" && drops()) return dropShelf();
      const shelf = SHELVES.find((s) => s.id === part) || SHELVES[0];
      const list = v[shelf.id] || [];
      if (!list.length) return EMPTY();
      const buyIt = (/** @type {any} */ x) => buy(x).then(() => page.draw());
      return shelves({ ...shelf, till: left(list[0]) }, list.map((/** @type {any} */ x) => ({ ...cardOf(x, "inv/shop/"), run: () => buyIt(x) })), ({ x }) => [
        h("small", { class: "sh-k", style: { color: (GRADE[/** @type {keyof typeof GRADE} */ (x.grade)] || GRADE.uncommon)[1] } }, `${gradeOf(x)} · ${slotName(x.slot)}`),
        h("h2", null, x.name),
        ui.kv([purse(x.owned || x.taken ? 0 : x.price), [L("Im Shop", "In the shop"), left(x)], fits(x) ? [L("Für", "For"), fits(x)] : null]),
        x.owned ? ui.line(L("Gehört dir schon. Du findest es in der Garage.", "You own this already. It is in the garage."), "g-up") : x.taken ? ui.line(t(L("Du hast dir ein anderes geholt. In {n} Tagen kommen fünf neue.", "You took another one. Five new ones come in {n} days."), { n: x.days }), "dim") : go("inv/buy", x.before != null ? L("Dieses nehme ich", "I take this one") : L("Kaufen", "Buy"), cash(x.price), () => buyIt(x)),
        shelf.id === "daily" ? ui.buttons(ui.button("inv/refresh", t(L("Neue Auswahl ({price})", "New selection ({price})"), { price: cash(v.refresh) }), () => refresh().then(() => page.draw()), "refresh")) : null,
      ]);
    }
    /** what the drops cost (plugin drops) */
    function dropShelf() {
      const list = drops().cards(() => load().then(() => page.draw()));
      if (!list.length) return EMPTY();
      return shelves({ id: "drops", grid: "three", text: L("Ein Item pro Drop, nie schlechter als seine Stufe. Bezahlt wird mit Karrieregeld.", "One item in each drop, never below its grade. You pay with career money."), till: drops().till() }, list, (o) => [
        h("small", { class: "sh-k", style: { color: (GRADE[/** @type {keyof typeof GRADE} */ (o.grade)] || GRADE.uncommon)[1] } }, t(L("Das kann drin sein", "What can be in it"))),
        h("h2", null, t(o.title)),
        o.odds(ui),
        ui.kv([purse(o.cost)]),
        go("inv/buy", L("Kaufen", "Buy"), o.price, o.run),
        ui.buttons(ui.button("inv/look", L("Alle Items ansehen", "See every item"), o.look, "search")),
      ]);
    }

    const doneButton = () => ui.buttons(ui.button("inv/done", L("Fertig", "Done"), () => done().then(() => page.draw()), "check"));

    function choose() {
      if (!cat) return { left: { nodes: ui.empty("car", L("Der Shop ist noch leer", "The shop is still empty"), L("Die Item-Liste von Rocket League fehlt noch.", "Rocket League's item list is not there yet.")) } };
      tryOn(null);
      return {
        title: L("Was behältst du?", "What do you keep?"),
        sub: L("Einmal wählen, der Rest kommt in den Shop", "Choose once, the rest goes to the shop"),
        left: { nodes: ui.scroll("inv/slots", h("div", { class: "g-cards g-rows" }, slots().map((/** @type {string} */ k, /** @type {number} */ i) => ui.row({ key: "inv/slot/" + k, i, first: !i, title: slotName(k), side: [String(count(k)), ctx.icon("chevron", 24)], run: () => ((query = ""), page.open(k)) })))) },
        right: { nodes: [ui.panel(L("Dein Inventar", "Your inventory"), ui.big([{ label: L("Behalten", "Kept"), value: keep.size }, { label: L("Startset", "Start set"), value: starters().size }]), ui.line(L("Was deine Presets tragen, ist schon gewählt.", "What your presets wear is chosen already."), "dim")), doneButton()] },
      };
    }
    function chooseIn(/** @type {string} */ slot) {
      const free = starters();
      const q = cp().fold(query).trim();
      const items = cat.sorted[slot].filter((/** @type {any} */ x) => !q || x.find.includes(q));
      const ld = ui.listDetail({
        id: "inv/keep/" + slot,
        items,
        high: 80,
        key: (/** @type {any} */ x) => String(x.id),
        onPick: (/** @type {any} */ x) => tryOn({ slot, id: x.id, bodies: x.bodies || (x.body ? [x.body] : []) }),
        row: (/** @type {any} */ x) => ({ cls: "gr-item", art: pic(slot, x.id), title: x.name, side: free.has(x.id) ? ui.tag(L("Startset", "Start set")) : keep.has(x.id) ? ctx.icon("check", 26) : null }),
        run: (/** @type {any} */ x) => {
          if (free.has(x.id)) return;
          toggle(x.id, slot);
          page.draw();
        },
        detail: (/** @type {any} */ x) => big({ slot, id: x.id, name: x.name }, ui.kv([[L("Behalten", "Kept"), String(count(slot))]])),
      });
      return { title: slotName(slot), sub: query ? `"${query}"` : L("Drücken zum Behalten", "Press to keep"), left: { nodes: items.length ? ui.scroll("inv/keep/" + slot, ld.list) : ui.empty("search", L("Nichts gefunden", "Nothing found")) }, right: { nodes: ld.detail } };
    }
    const search = () => ui.ask({ type: "text", label: L("Suchen", "Search"), value: query, set: (/** @type {any} */ x) => ((query = String(x || "")), page.draw()) });

    /** @type {any} the page itself, known once it draws */
    let page = { draw() {} };
    return {
      place: "shop",
      title: L("Item-Shop", "Item shop"),
      when: there,
      every: 8000,
      load: () => ready().then(() => (drops() && on() ? drops().load() : null)).then(() => ({ ready: true })),
      parts: () => (v && v.mode === "own" && v.picked ? [...SHELVES.map((s) => ({ id: s.id, title: s.title })), ...(drops() ? [{ id: "drops", title: L("Drops", "Drops") }] : [])] : []),
      sig: () => [v && v.own && v.own.length, v && v.balance, v && v.picked, v && v.limited, v && v.weekly, v && v.daily, v && v.refresh, drops() && drops().sig(), keep.size, query, !!cat],
      view(/** @type {any} */ _v, /** @type {string} */ part, /** @type {any} */ p) {
        page = p;
        if (!v || v.mode !== "own")
          return {
            left: { nodes: [ui.panel(L("Eigenes Inventar", "An inventory of your own"), ui.line(WHAT), ui.line(WHILE_OFF, "dim")), ui.buttons(ui.button("inv/on", L("Einschalten", "Switch on"), () => page.do(switchOn), "check"))] },
            right: { nodes: [ui.empty("car", L("Im Moment gehört dir alles", "Everything is yours at the moment"))] },
          };
        if (v.picked) return offers(part);
        return p.sub && cat ? chooseIn(p.sub) : choose();
      },
      action: (/** @type {string} */ a, /** @type {any} */ p) => a === "aux" && (p.sub ? (search(), true) : p.part === "daily" && !!v && v.picked && (refresh().then(() => page.draw()), true)),
      hints: (/** @type {any} */ _v, /** @type {string} */ part) => (page.sub ? [["aux", L("Suchen", "Search"), search]] : part === "daily" && v && v.picked ? [["aux", L("Neue Auswahl", "New selection"), () => refresh().then(() => page.draw())]] : []),
    };
  });

  // ------------------------------------------------------------------ the tab (its own page is only for the old look)

  ctx.ui.addTab({
    id: TAB,
    section: "garage",
    title: L("Item-Shop", "Item shop"),
    order: 15,
    visible: there,
    ingame: { sub: L("Neue Items für dein Auto", "New items for your car") },
    render(/** @type {HTMLElement} */ el) {
      const kit = ctx.ui.kit;
      const box = h("div");
      el.append(box);
      /** one shelf: its name, how long it is there, the cards */
      const shelf = (/** @type {any} */ s, /** @type {any[]} */ cards, /** @type {string} */ till, /** @type {any} */ more) =>
        cards.length ? h("section", { class: "sh-old" }, h("header", null, h("h2", null, t(s.title)), h("span", null, t(s.text)), h("em", null, till), more || null), IC().grid(cards.map((o, i) => IC().card({ ...o, i })), s.grid)) : null;
      const offers = () => [
        h("div", { class: "sh-purse" }, h("span", null, t(v.club ? L("Vereinsbudget", "Club budget") : L("Dein Geld", "Your money"))), h("b", null, cash(v.balance))),
        ...SHELVES.map((s) => shelf(s, (v[s.id] || []).map((/** @type {any} */ x) => ({ ...cardOf(x, "inv/old/"), run: () => buy(x).then(draw) })), left((v[s.id] || [])[0]), s.id === "daily" ? kit.button(t(L("Neue Auswahl ({price})", "New selection ({price})"), { price: cash(v.refresh) }), { key: "inv/old/refresh", onClick: () => refresh().then(draw) }) : null)),
        drops() ? shelf({ title: L("Drops", "Drops"), text: L("Ein Item pro Drop, nie schlechter als seine Stufe. Bezahlt wird mit Karrieregeld.", "One item in each drop, never below its grade. You pay with career money."), grid: "small" }, drops().cards(() => load().then(draw)), drops().till(), null) : null,
      ];
      /** what they keep: found by name, pressed to keep or not */
      function chooser() {
        const list = h("div");
        const show = () => {
          const q = cp().fold(query).trim();
          const free = starters();
          const hit = slots().flatMap((/** @type {string} */ slot) => cat.sorted[slot].filter((/** @type {any} */ x) => !free.has(x.id) && (q ? x.find.includes(q) : keep.has(x.id))).map((/** @type {any} */ x) => ({ ...x, slot })));
          list.replaceChildren(...hit.slice(0, 40).map((/** @type {any} */ x) => kit.button(`${x.name} · ${slotName(x.slot)}`, { key: "inv/old/keep/" + x.id, icon: keep.has(x.id) ? "check" : null, onClick: () => (toggle(x.id, x.slot), show()) })));
        };
        show();
        return kit.card({
          title: L("Was behältst du?", "What do you keep?"),
          body: [h("p", null, t(L("Einmal wählen, der Rest kommt in den Shop", "Choose once, the rest goes to the shop"))), kit.input({ key: "inv/old/find", value: query, placeholder: L("Suchen", "Search"), onInput: (/** @type {string} */ x) => ((query = x), show()) }), list],
          actions: [kit.button(L("Fertig", "Done"), { key: "inv/old/done", kind: "primary", onClick: () => done().then(draw) })],
        });
      }
      const draw = () => {
        if (!v || v.mode !== "own") return void box.replaceChildren(kit.card({ title: L("Eigenes Inventar", "An inventory of your own"), body: [h("p", null, t(WHAT)), h("p", null, t(WHILE_OFF))], actions: [kit.button(L("Einschalten", "Switch on"), { key: "inv/old/on", kind: "primary", onClick: () => switchOn().then(draw, (/** @type {any} */ e) => ctx.ui.toast(e.message, "error")) })] }));
        const nodes = !v || v.mode !== "own" ? [] : v.picked ? ((v.weekly || []).length ? offers() : []) : cat ? [chooser()] : [];
        box.replaceChildren(...(nodes.some(Boolean) ? nodes.filter(Boolean) : [kit.empty({ size: "inline", text: L("Der Shop ist noch leer", "The shop is still empty") })]));
      };
      ready().then(() => (drops() && on() ? drops().load() : null)).then(draw, (e) => ctx.log.warn("the shop:", e));
    },
  });
};
