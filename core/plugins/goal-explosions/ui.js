"use strict";

/**
 * BoostHub's own goal explosions in the window: the page in the garage with all the player has, the line that says one
 * has got the gift, and RLC.goalExplosions for the garages' list of goal explosions and for what a ranked season gives.
 *
 * Inside Rocket League the one that is looked at goes off in the goal behind the menu, without a press and without a
 * scene (see()). Where there is no Rocket League behind the menu it is a film.
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const TAB = "goal-explosions.main";
  const NAME = "BoostHub";
  const TITLE = L("Torexplosion", "Goal explosion");
  const asset = (f) => (typeof ctx.asset === "function" ? ctx.asset("art/" + f) : "");
  const RANKS = [L("Bronze", "Bronze"), L("Silber", "Silver"), L("Gold", "Gold"), L("Platin", "Platinum"), L("Diamant", "Diamond"), L("Champion", "Champion"), L("Grand Champion", "Grand Champion"), L("Supersonic Legend", "Supersonic Legend")];
  const SETS = { 3: L("Krake", "Kraken"), 5: L("Eiszeit", "Ice age"), 7: L("Pyramide", "Pyramid"), 9: L("Hammer", "Hammer"), 10: L("Bombe", "Bomb") };
  /** { name, sub } of one of ours */
  const nameOf = (id) => { const m = /^rk-(\d+)-(\d)$/.exec(id); return m ? { name: `${t(SETS[m[1]])} · ${t(RANKS[m[2]])}`, sub: t(L("Ranked Saison {n}", "Ranked season {n}"), { n: m[1] }) } : { name: NAME, sub: t(L("Die Arena wird zum Weltall", "The arena becomes space")) }; };
  const G = typeof RLC === "undefined" ? {} : RLC;
  /** is Rocket League itself behind this page? */
  const inGame = () => !!(ctx.ingame && ctx.ingame.active && ctx.ingame.place === "game" && G.ingame && G.ingame.demo && (!G.ingame.motion || G.ingame.motion()));
  /** the camera before a goal: the car in the gap beside the list, the goal behind it to the right (scene.js says what each
   *  means; pictures of it without the game: rlcc_goalfx_bench, camera 3) */
  const PLACE = "goal-explosions.goal";
  if (ctx.ingame && ctx.ingame.addPlace) ctx.ingame.addPlace(PLACE, { at: [200, 1160], to: [820, 5120], elevation: 10, fov: 88, zoom: 1, far: 1.9, carX: 0.08, carY: 0.22, front: 165, tint: 0.1, ink: "#05070d", glow: "#f4f7ff", ms: 1200, sway: 0.3 });

  /** what the main side said last @type {any} */
  let now = null;
  const load = async () => (now = await ctx.invoke("view"));
  const again = () => (ctx.ui.update && ctx.ui.update(), ctx.ingame.update());
  async function wear(on, id) {
    const r = await ctx.invoke("wear", { on, ...(id ? { id } : {}) });
    if (!r || !r.ok) throw new Error((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")));
    await load();
    ctx.ui.toast(t(on ? L("Angelegt: sie kommt nach deinem nächsten Tor.", "It is on: it comes after your next goal.") : L("Abgelegt. Jetzt kommt wieder die Torexplosion von deinem Auto.", "It is off. Your car's own goal explosion plays again.")), "success");
  }
  async function show(id) {
    const r = await ctx.invoke("show", id ? { id } : null);
    if (!r || !r.ok) throw new Error((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")));
    if (!(ctx.ingame && ctx.ingame.active)) ctx.ui.toast(t(L("Schau jetzt in Rocket League auf das Tor.", "Look at the goal in Rocket League now.")));
  }

  /** the film of one; it plays without sound and only while it is seen, whatever Windows says about animations: it is what one looks at */
  function film(id) {
    const v = h("video", { class: "ge-film", poster: asset(id + ".jpg"), src: asset(id + ".webm"), playsinline: "", loop: "", preload: "none" });
    v.muted = true;
    if (typeof v.play === "function") requestAnimationFrame(() => v.isConnected && Promise.resolve(v.play()).catch(() => {}));
    return v;
  }

  // ------------------------------------------------------------------ the page: all the player has, the one that is picked beside it

  /** @type {any} */ let picked = "";
  const mine = () => (now && now.list ? now.list.map((id) => ({ id, ...nameOf(id), on: now.on && now.pick === id, pic: asset(id + ".jpg") })) : []);
  const at = (list) => list.find((x) => x.id === picked) || list.find((x) => x.on) || list[0];
  const WHEN = [
    L("Nach deinen Toren: im freien Spiel, in Karriere-Matches, in Ranked und mit Freunden. Nie auf den Servern von Rocket League.", "After your goals: in free play, career matches, ranked and with friends. Never on Rocket League's servers."),
    L("Im freien Spiel nur, wenn Tore dort zählen (BakkesMod: Freeplay, «Enable goal scoring»).", "In free play only when goals count there (BakkesMod: Freeplay, \"Enable goal scoring\")."),
  ];
  const CSS = `.ge-film { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 12px; background: #0b0a14; }
.ge-see { position: relative; height: 520px; margin-bottom: 14px; } .ge-see .ge-film { height: 100%; aspect-ratio: auto; object-position: 50% 12%; } html:has(.ge-see) #ig-backdrop .ig-bd-car { opacity: 0 !important; }
.ge-pic { display: block; width: 78px; height: 48px; border-radius: 6px; background: center / cover; } .g-art:has(> .ge-pic) { flex: none; width: 78px; }
.ig-screen[data-screen="tab/goal-explosions.main"] .g-right { width: min(1060px, calc(100vw - 184px - min(672px, calc((100vw - 170px) / 2)))); }
.ge-old { display: grid; grid-template-columns: minmax(300px, 1fr) minmax(0, 1.5fr); gap: 20px; align-items: start; } .ge-old > div { display: grid; gap: 12px; } .ge-old p { margin: 6px 0 0; line-height: 1.5; } .ge-old .ge-on { border-color: rgba(229, 180, 83, .55); } .ge-old .dim { color: rgba(255, 255, 255, .66); }`;
  ctx.ui.addStyle(CSS);
  if (ctx.ingame && ctx.ingame.addStyle) ctx.ingame.addStyle(CSS);
  const pressed = (x) => (x.on ? L("Nochmal drücken: ablegen", "Press again: take it off") : x.sub);
  async function load1() {
    await load();
    if (now.gifted && !now.seen) ctx.invoke("seen").catch(() => {});
    return now;
  }
  const PAGE = "tab/" + TAB;

  ctx.ingame.page(TAB, (ui) => ({
    title: TITLE,
    place: PLACE,
    ownPlace: true,
    load: load1,
    sig: (v) => v && [v.list, v.pick, v.on, v.alive],
    sub: (v) => (v.on && v.list.length ? nameOf(v.pick).name : ""),
    view: (_v, _part, p) => {
      const list = mine();
      if (!list.length) return { left: { nodes: [ui.empty("star", L("Noch keine", "None yet"), "")] } };
      const see = h("div", { class: "ge-see" });
      const ld = ui.listDetail({
        id: "ge", items: list, key: (x) => x.id, at: at(list).id,
        row: (x) => ({ art: h("i", { class: "ge-pic", style: { backgroundImage: `url("${x.pic}")` } }), title: x.name, sub: pressed(x), side: x.on ? ctx.icon("check", 26) : null }),
        run: (x) => p.do(() => wear(!x.on, x.id)),
        onPick: (x) => ((picked = x.id), inGame() ? G.ingame.demo({ slot: "goal", boom: x.id, page: PAGE }) : see.replaceChildren(film(x.id))),
        detail: (x) => [
          ui.panel(x.name, ...WHEN.map((w) => ui.line(w, "dim"))),
          ctx.ingame.place === "game" || !now.alive ? null : ui.row({ key: "ge/show", icon: null, art: ctx.icon("play", 28), title: L("In Rocket League ansehen", "See it in Rocket League"), sub: L("Im freien Spiel, am Tor vor dir", "In free play, in the goal before you"), run: () => p.do(() => show(x.id)) }),
        ],
      });
      return { left: { nodes: ui.scroll("ge", ld.list) }, right: { nodes: [see, ld.detail] } };
    },
  }));
  ctx.ui.addTab({
    id: TAB, section: "garage", title: TITLE, order: 19, visible: () => !!(now && now.list && now.list.length), ingame: { sub: L("Deine von BoostHub", "Your own by BoostHub"), icon: "star" },
    render(el) {
      const kit = ctx.ui.kit, root = h("div", { class: "ge-old" });
      el.append(root);
      const act = (f) => async () => (await Promise.resolve(f()).catch((e) => ctx.ui.toast(e.message, "error")), draw());
      function draw() {
        const list = mine();
        if (!root.isConnected) return;
        if (!list.length) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Noch keine", "None yet") }));
        const x = at(list);
        const put = () => root.replaceChildren(
          h("div", null, list.map((y) => kit.row({ title: y.name, text: y.sub, right: y.on ? ctx.icon("check", 22) : null, key: "ge/old/" + y.id, className: y.id === x.id ? "ge-on" : "", onClick: () => ((picked = y.id), draw()) }))),
          h("div", null, film(x.id), kit.card({ title: x.name, body: [
            kit.row({ title: x.on ? L("Ablegen", "Take it off") : L("Anlegen", "Put it on"), key: "ge/old/wear", onClick: act(() => wear(!x.on, x.id)) }),
            now.alive ? kit.row({ title: L("In Rocket League ansehen", "See it in Rocket League"), text: L("Im freien Spiel, am Tor vor dir", "In free play, in the goal before you"), key: "ge/old/show", onClick: act(() => show(x.id)) }) : null,
            ...WHEN.map((w) => h("p", { class: "dim" }, t(w))),
          ].filter(Boolean) })));
        if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
        else put();
      }
      draw();
      load1().then(draw, (e) => ctx.log.warn("goal explosions:", e));
    },
  });

  // ------------------------------------------------------------------ the garages (car-presets/ui.js, ingame/ui/p-garage.js)

  if (typeof RLC !== "undefined")
    RLC.goalExplosions = {
      TAB,
      /** the player's own ones for the lists of goal explosions: [{ id, name, sub, on, pic }] */
      all: mine,
      /** the one that is on, else the first; null: none is theirs */
      mine() { const a = this.all(); return a.find((x) => x.on) || a[0] || null; },
      film,
      name: (id) => nameOf(id).name,
      /** Rocket League is behind the menu: one goes off in the goal there, as long as the page that names it is on screen */
      inGame,
      PLACE,
      look: (id, page) => G.ingame.demo(id ? { slot: "goal", boom: id, page } : null),
      /** the garage's beat (ingame/ui/p-garage.js) passes it on to Rocket League, again and again; "" it is over */
      see: (id) => ctx.invoke("look", id ? { id } : null).catch(() => null),
      load,
      wear: (on, id) => wear(on, id).catch((e) => ctx.ui.toast(e.message, "error")),
      show: (id) => show(id).catch((e) => ctx.ui.toast(e.message, "error")),
      /** one of Rocket League's was chosen: ours makes room, without a word */
      room: async () => {
        if (!now || !now.on) return;
        await ctx.invoke("wear", { on: false }).catch(() => null);
        await load().catch(() => null);
      },
    };

  // ------------------------------------------------------------------ one has got it

  let said = false;
  async function tell() {
    if (said || !now || !now.gifted || now.seen) return;
    said = true;
    // the list of what is off at first (setup/extras.js) is about to offer it: not said twice
    const x = typeof RLC !== "undefined" && RLC.invoke ? await RLC.invoke("setup", "extras").catch(() => null) : null;
    if (x && x.ask && x.ask.includes("goal-explosion")) return void ctx.invoke("seen").catch(() => {});
    ctx.ui.notify({
      kicker: t(L("Geschenk zum neuen Jahr", "A new year's gift")),
      title: t(L("Die BoostHub-Torexplosion gehört dir", "The BoostHub goal explosion is yours")),
      text: t(L("Danke, dass du dabei bist. Leg sie in der Garage an.", "Thank you for being here. Put it on in the garage.")),
      action: { label: L("Ansehen", "View"), run: () => ctx.ui.select(TAB) },
    });
  }
  const look = () => load().then(() => (tell(), again()), (e) => ctx.log.warn("goal explosions:", e));
  ctx.on("got", look);
  ctx.on("changed", look);
  look();
};
