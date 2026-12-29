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

  // ------------------------------------------------------------------ data

  /** @type {any} */
  let v = null;
  let own = new Set();
  let shop = new Set();
  let told = false;
  function take(/** @type {any} */ next) {
    v = next || { mode: "all" };
    own = new Set(v.own || []);
    shop = new Set([...(v.featured || []), ...(v.daily || [])].map((x) => x.id));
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
    if (v.balance < x.price) return ctx.ui.toast(t(WHY.money), "error");
    const yes = await ctx.ui.choice({
      title: x.name,
      text: t(v.club ? L("Der Verein zahlt {price}.", "The club pays {price}.") : L("Kostet {price}. Dir bleiben {rest}.", "Costs {price}. You keep {rest}."), { price: cash(x.price), rest: cash(v.balance - x.price) }),
      options: [{ label: L("Kaufen", "Buy"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }],
    });
    if (yes && (await run("buy", { id: x.id }))) ctx.ui.toast(t(L("{name} gehört jetzt dir", "{name} is yours now"), { name: x.name }), "success");
  }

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

  const left = (/** @type {any} */ x) => (x.days > 1 ? t(L("noch {n} Tage", "{n} more days"), { n: x.days }) : t(L("nur heute", "today only")));

  ctx.ingame.page(TAB, (/** @type {any} */ ui) => {
    const pic = (/** @type {string} */ slot, /** @type {number} */ id, /** @type {string} */ cls = "") => (cp() ? cp().withPic(h("i", { class: ["gr-pic", cls] }), slot, id, true) : null);
    const tryOn = (/** @type {any} */ x) => {
      const f = /** @type {any} */ (RLC).ingame && /** @type {any} */ (RLC).ingame.tryOn;
      if (f) f(x ? { slot: x.slot, id: x.id, bodies: x.bodies || [] } : null);
    };
    const big = (/** @type {any} */ x, /** @type {any[]} */ ...more) => ui.panel(slotName(x.slot), h("div", { class: "gr-now" }, pic(x.slot, x.id, "big"), h("b", null, x.name), x.grade ? h("small", null, dot(x), " ", gradeOf(x)) : null), more);
    const fits = (/** @type {any} */ x) => x.slot === "decal" && (x.bodies || []).map((/** @type {number} */ b) => cp() && cp().itemName("body", b)).filter(Boolean).slice(0, 3).join(", ");

    function offers() {
      const list = [
        ...(v.featured.length ? [{ id: "h1", head: `${t(L("Highlights", "Featured"))} · ${left(v.featured[0])}` }] : []),
        ...v.featured,
        ...(v.daily.length ? [{ id: "h2", head: `${t(L("Täglich", "Daily"))} · ${left(v.daily[0])}` }] : []),
        ...v.daily,
      ];
      if (!list.length) return { left: { nodes: ui.empty("car", L("Der Shop ist noch leer", "The shop is still empty"), L("Die Item-Liste von Rocket League fehlt noch.", "Rocket League's item list is not there yet.")) } };
      const ld = ui.listDetail({
        id: "inv/shop",
        items: list,
        key: (/** @type {any} */ x) => String(x.id),
        head: (/** @type {any} */ x) => x.head,
        onPick: tryOn,
        row: (/** @type {any} */ x) => ({ cls: "gr-item", art: pic(x.slot, x.id), title: x.name, sub: `${gradeOf(x)} · ${slotName(x.slot)}`, side: x.owned ? ui.tag(L("Deins", "Yours")) : cash(x.price) }),
        run: (/** @type {any} */ x) => buy(x).then(() => page.draw()),
        detail: (/** @type {any} */ x) => [
          big(x, ui.kv([
            [L("Preis", "Price"), cash(x.price)],
            [v.club ? L("Vereinsbudget", "Club budget") : L("Dein Geld", "Your money"), cash(v.balance), v.balance < x.price && !x.owned ? "bad" : ""],
            [L("Im Shop", "In the shop"), left(x)],
            fits(x) ? [L("Für", "For"), fits(x)] : null,
          ])),
          x.owned ? null : ui.buttons(ui.button("inv/buy", L("Kaufen", "Buy"), () => buy(x).then(() => page.draw()), "coin")),
        ],
      });
      return { sub: L("Du siehst jedes Item an deinem Auto", "You see every item on your car"), left: { nodes: ui.scroll("inv/shop", ld.list) }, right: { nodes: ld.detail } };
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
      place: "garage",
      title: L("Item-Shop", "Item shop"),
      when: there,
      every: 8000,
      load: () => ready().then(() => ({ ready: true })),
      sig: () => [v && v.own && v.own.length, v && v.balance, v && v.picked, v && v.featured, v && v.daily, keep.size, query, !!cat],
      view(/** @type {any} */ _v, /** @type {string} */ _part, /** @type {any} */ p) {
        page = p;
        if (!v || v.mode !== "own")
          return {
            left: { nodes: [ui.panel(L("Eigenes Inventar", "An inventory of your own"), ui.line(WHAT), ui.line(WHILE_OFF, "dim")), ui.buttons(ui.button("inv/on", L("Einschalten", "Switch on"), () => page.do(switchOn), "check"))] },
            right: { nodes: [ui.empty("car", L("Im Moment gehört dir alles", "Everything is yours at the moment"))] },
          };
        if (v.picked) return offers();
        return p.sub && cat ? chooseIn(p.sub) : choose();
      },
      action: (/** @type {string} */ a, /** @type {any} */ p) => a === "aux" && !!p.sub && (search(), true),
      hints: () => (page.sub ? [["aux", L("Suchen", "Search"), search]] : []),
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
      const offers = (/** @type {any} */ title, /** @type {any[]} */ list) =>
        list.length ? kit.card({ title, chip: left(list[0]), body: list.map((x) => kit.button(`${x.name} · ${gradeOf(x)} · ${x.owned ? t(L("Deins", "Yours")) : cash(x.price)}`, { key: "inv/old/" + x.id, disabled: x.owned, onClick: () => buy(x).then(draw) })) }) : null;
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
        const nodes = !v || v.mode !== "own" ? [] : v.picked ? [offers(L("Highlights", "Featured"), v.featured), offers(L("Täglich", "Daily"), v.daily)] : cat ? [chooser()] : [];
        box.replaceChildren(...(nodes.some(Boolean) ? nodes.filter(Boolean) : [kit.empty({ size: "inline", text: L("Der Shop ist noch leer", "The shop is still empty") })]));
      };
      ready().then(draw, (e) => ctx.log.warn("the shop:", e));
    },
  });
};
