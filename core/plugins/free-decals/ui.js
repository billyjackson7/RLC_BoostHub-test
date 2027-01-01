"use strict";

/** The decal rewards (window): three themes, what is earned and how far the next one is. Drawn by page.js in every menu. */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const { page } = ctx.pageKit || (typeof require === "function" ? require("./page") : {});
  const TAB = "free-decals.rewards";
  /** one design: its picture, its name, how far it is. A closed one is dark until it is earned */
  const one = (x, s) =>
    h(
      "div",
      { class: ["fd-one", !s.open && "shut"], style: { backgroundImage: s.thumb ? `url("${s.thumb}")` : "none" } },
      h("span", null, h("b", null, s.name), h("small", null, s.open ? t(L("Gehört dir", "Yours")) : `${Math.min(x.n, s.at)} / ${s.at}`)),
      s.open ? null : h("i", null, h("i", { style: { width: Math.min(100, (x.n / s.at) * 100) + "%" } }))
    );
  page(ctx, {
    tab: { id: TAB, section: "garage", title: L("Belohnungen", "Rewards"), order: 18, visible: () => !!(ctx.game.snapshot() || {}).career, ingame: { sub: L("Aufkleber, die du dir verdienst", "Decals you earn by playing"), icon: "trophy" } },
    load: () => ctx.invoke("view"),
    none: L("Gerade nicht da.", "Not there right now."),
    sub: (v) => t(L("{n} von {all} verdient", "{n} of {all} earned"), { n: v.themes.flatMap((x) => x.steps).filter((s) => s.open).length, all: v.themes.flatMap((x) => x.steps).length }),
    css: ".fd-row { display: grid; grid-template-columns: repeat(3, minmax(0, 200px)); gap: 12px; margin-top: 8px; } .fd-one { position: relative; height: 112px; overflow: hidden; border-radius: 10px; border: 1.5px solid var(--edge, rgba(255, 255, 255, .14)); background: #131820 center / cover; } .fd-one > span { position: absolute; inset: auto 0 0; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding: 22px 11px 9px; background: linear-gradient(180deg, transparent, rgba(8, 11, 16, .92) 62%); } .fd-one b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 17px; font-weight: 600; } .fd-one small { flex: none; font-size: 16px; color: #cfd8e2; } .fd-one > i { position: absolute; inset: auto 0 0; height: 4px; background: rgba(255, 255, 255, .2); } .fd-one > i > i { display: block; height: 100%; background: var(--amber, #e5b453); } .fd-one.shut::before { content: \"\"; position: absolute; inset: 0; background: rgba(10, 13, 19, .5); } .g-panel:has(.fd-row) { padding-top: 14px !important; padding-bottom: 14px !important; }",
    spec: (v) => [{
      id: "all", title: L("Belohnungen", "Rewards"), right: [],
      left: v.themes.map((x) => ({ title: `${x.title} · ${x.task}`, node: () => h("div", { class: "fd-row" }, x.steps.map((s) => one(x, s))) })),
    }],
  });

  // ------------------------------------------------------------------ new decals without an update (shelf.js)

  const CAR = { 23: "Octane", 403: "Dominus", 4284: "Fennec" };
  const WHY = {
    net: L("Gerade ist keine Verbindung da. Was du schon geholt hast, geht weiter.", "There is no connection right now. What you have already goes on working."),
    bad: L("Diese Datei war nicht von BoostHub oder beschädigt. Sie wurde nicht genommen.", "This file was not from BoostHub, or damaged. It was not taken."),
    gone: L("Dieses Decal gibt es nicht mehr.", "This decal is no longer there."),
    off: L("Neue Decals sind in den Einstellungen aus.", "New decals are off in the settings."),
  };
  const mb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
  let coming = "";
  async function take(x) {
    if (coming) return;
    if (x.have) return void ctx.ui.toast(t(L("{name} liegt in deiner Garage unter Decal.", "{name} is in your garage under Decal."), { name: x.name }));
    coming = x.id;
    ctx.ui.toast(t(L("{name} wird geholt ({size})", "Getting {name} ({size})"), { name: x.name, size: mb(x.size) }));
    const r = await ctx.invoke("shelfGet", { id: x.id }).catch(() => ({ ok: false, why: "net" }));
    coming = "";
    if (!r.ok) throw new Error(t(WHY[r.why] || WHY.net));
    x.have = true;
    if (garage()) garage().load();
    ctx.ui.toast(t(L("{name} liegt jetzt in deiner Garage unter Decal.", "{name} is in your garage under Decal now."), { name: x.name }), "success");
  }
  const newest = (v) => () => {
    const IC = cards();
    const all = v.list.map((x, i) => (IC ? IC.card({ key: "shelf/" + x.id, i, first: !i, grade: x.kind === "design" ? "animated" : "static", title: x.name, sub: [CAR[x.body], x.by ? t(L("von {who}", "by {who}"), { who: x.by }) : ""].filter(Boolean).join(" · "), tag: x.have ? L("Gehört dir", "Yours") : null, art: IC.photo(x.thumb), price: x.have ? null : t(L("Gratis · {size}", "Free · {size}"), { size: mb(x.size) }), run: () => take(x).then(() => ctx.ui.update && ctx.ui.update(), (e) => ctx.ui.toast(e.message, "error")) }) : h("button", { "data-focus-key": "shelf/" + x.id, onclick: () => take(x) }, x.name)));
    return IC ? IC.grid(all, "wide") : h("div", null, all);
  };
  page(ctx, {
    tab: { id: "free-decals.shelf", section: "garage", title: L("Neue Decals", "New decals"), order: 17, visible: () => !!(ctx.snapshot() || {}).shelf, ingame: { sub: L("Von uns, ohne Update", "By us, without an update"), icon: "star" } },
    load: () => ctx.invoke("shelf", { look: true }),
    none: L("Gerade nicht da.", "Not there right now."),
    sub: (v) => (v.list.length ? t(L("{n} Decals, {have} davon hast du", "{n} decals, you have {have} of them"), { n: v.list.length, have: v.list.filter((x) => x.have).length }) : ""),
    spec: (v) => [{
      id: "all", title: L("Neue Decals", "New decals"),
      left: [
        v.why || !v.online ? { title: null, lines: [{ text: WHY[v.online ? v.why : "off"] || WHY.net, tone: "dim" }] } : null,
        v.list.length ? { title: L("Drück auf ein Decal, dann wird es geholt", "Press a decal to get it"), node: newest(v) } : { title: null, lines: [L("Hier liegen bald die ersten Decals.", "The first decals come here soon.")] },
      ].filter(Boolean),
      right: [{ title: L("Wie es geht", "How it works"), lines: [
        L("Neue Decals von uns kommen hierher, ohne dass BoostHub ein Update braucht.", "New decals of ours come here without a BoostHub update."),
        { text: L("Geladen wird erst, wenn du eins nimmst. Danach gehört es dir, auch ohne Internet.", "One is only loaded when you take it. After that it is yours, also without internet."), tone: "dim" },
        { text: L("BoostHub öffnet nur Decals, die wir unterschrieben haben.", "BoostHub only opens decals that we have signed."), tone: "dim" },
      ] }],
    }],
  });

  // ------------------------------------------------------------------ our own drops: only our decals, by code

  const KIND = {
    animated: { title: L("Animierter Drop", "Animated Drop"), grade: L("Animiert", "Animated"), sub: L("Nur Decals von uns, die sich bewegen", "Only decals of ours that move") },
    static: { title: L("Statischer Drop", "Static Drop"), grade: L("Statisch", "Static"), sub: L("Nur Decals von uns, ohne Bewegung", "Only decals of ours that stand still") },
  };
  const cards = () => (typeof RLC !== "undefined" && RLC.itemCards) || null;
  const garage = () => (typeof RLC !== "undefined" && RLC.carPresets && RLC.carPresets.own) || null;
  let boxes = null;
  const seen = async () => void (boxes = await ctx.invoke("boxes").catch((e) => (ctx.log.warn("our drops:", e), null)));
  const type = () => t(L("Decal", "Decal"));
  const asItem = (x, kind) => ({ name: x.name, grade: kind, gradeName: t(KIND[kind].grade), type: type(), art: () => h("i", { style: { backgroundImage: `url("${x.thumb}")`, aspectRatio: "1", margin: "auto", width: "auto", borderRadius: "14px" } }) });

  /** what can come out, every one as likely as the next @param {"animated" | "static"} kind */
  function look(kind) {
    const pool = boxes ? boxes.pools[kind] : [];
    const left = pool.filter((x) => !x.open).length;
    ctx.ui.overlay({
      kind: "full",
      className: "dr-look",
      kicker: L("Das kann drin sein", "What can be in it"),
      title: KIND[kind].title,
      text: left ? t(L("Jedes ist gleich wahrscheinlich, und du bekommst nie eins doppelt. Dir fehlen noch {n}.", "Each is equally likely, and you never get one twice. You still miss {n}."), { n: left }) : t(L("Du hast sie alle.", "You have them all.")),
      render: (el) => el.append(h("div", { class: "dr-look-in" }, cards() ? cards().grid(pool.map((x, i) => cards().card({ key: "own/look/" + x.key, i, first: !i, grade: kind, title: x.name, sub: x.open ? null : `${Math.round(1000 / left) / 10} %`, art: cards().photo(x.thumb), tag: x.open ? L("Deins", "Yours") : null })), "wide") : pool.map((x) => h("button", { "data-focus-key": "own/look/" + x.key }, x.name)))),
    });
  }
  let busy = false;
  /** opens one; done: called when the show is over */
  async function open(box, done) {
    if (busy) return;
    busy = true;
    const r = await ctx.invoke("openBox", { id: box.id }).catch(() => null);
    busy = false;
    if (!r || !r.ok) return void ctx.ui.toast(t(r && r.why === "all" ? L("Du hast schon alles aus diesem Drop. Er wartet auf neue Decals.", "You have everything of this drop already. It waits for new decals.") : L("Diesen Drop gibt es nicht mehr", "This drop is no longer there")), "error");
    await seen();
    if (garage()) garage().load();
    const next = boxes && boxes.waiting[0];
    const items = r.past.map((x) => asItem(x, r.kind));
    items[39] = asItem(r.got, r.kind);
    const play = typeof RLC !== "undefined" && RLC.dropReel && RLC.dropReel.play;
    if (!play) return void (ctx.ui.toast(t(L("Neuer Aufkleber: {name}", "New decal: {name}"), { name: r.got.name }), "success"), done && done());
    play({ title: KIND[r.kind].title, grade: r.kind, items, at: 39, note: { text: t(L("Für immer deins, in jeder Karriere", "Yours for good, in every career")), good: true }, onClose: done, next: next ? { label: L("Nächster Drop", "Next drop"), run: () => open(next, done) } : null });
  }
  const chances = (kind) => {
    const pool = boxes.pools[kind], left = pool.filter((x) => !x.open).length;
    return h("p", null, left ? t(L("{n} Decals, {left} davon hast du noch nicht. Du bekommst nie eins doppelt.", "{n} decals, {left} of them you do not have yet. You never get one twice."), { n: pool.length, left }) : t(L("Du hast sie alle.", "You have them all.")));
  };
  if (typeof RLC !== "undefined")
    RLC.ownDrops = {
      load: seen,
      count: () => (boxes ? boxes.waiting.reduce((n, b) => n + (b.left || 1), 0) : 0),
      codes: () => !!(garage() && garage().codes && garage().codes()),
      /** the window for a code (car-presets/gifts-ui.js); a drop out of it can be opened right there */
      code: async (done) => (garage() ? (await garage().redeem(), await seen(), done && done()) : null),
      /** the drops that wait, as cards for the page of the drops (plugin drops) */
      cards: (done) => (boxes ? boxes.waiting : []).map((b) => ({ key: "drops/own/" + b.id, grade: b.kind, title: KIND[b.kind].title, sub: KIND[b.kind].sub, tag: b.left > 1 ? `${b.left}×` : L("Von uns", "Ours"), art: cards() ? cards().crate(b.kind) : null, look: () => look(b.kind), odds: () => chances(b.kind), run: () => open(b, done) })),
      /** both of them to look into, also without one */
      pools: () => boxes && Object.keys(KIND).map((k) => ({ key: "drops/pool/" + k, grade: k, title: KIND[k].title, sub: KIND[k].sub, art: cards() ? cards().crate(k) : null, look: () => look(k), odds: () => chances(k), run: () => look(k) })),
      /** a code just brought it @param {string} id */
      openById: async (id, done) => {
        await seen();
        const b = boxes && boxes.waiting.find((x) => x.id === id);
        return b ? open(b, done) : null;
      },
      crate: (kind) => (cards() ? cards().crate(kind) : null),
    };
  seen();

  ctx.on("earned", (x) => {
    ctx.ui.notify({ kicker: t(L("Belohnung", "Reward")), title: t(L("Neuer Aufkleber: {name}", "New decal: {name}"), { name: x.name }), text: t(L("Er liegt in deiner Garage.", "It is in your garage.")), action: { label: L("Ansehen", "View"), run: () => ctx.ui.select(TAB) } });
    ctx.ingame.update();
  });
};
