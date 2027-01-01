"use strict";

/**
 * What the ranked season that is played gives for each rank, in the window. It has no page and no entry of its own: it
 * belongs to Ranked's "Rewards" (ingame/ui/p-ranked.js in the menu, ranked/ui.js in the classic window), which asks
 * RLC.seasonRewards. What was earned lies where one puts it on: the decals in the garage, the explosions under Goal explosion.
 *
 * Inside Rocket League the rank that is picked is shown at once by the game itself: the decal on the player's car, the
 * explosion in the goal behind the menu. Elsewhere the decal is on a car of our own (boost-pass/show.js) and the
 * explosion is a film.
 */
module.exports = function activate(ctx) {
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const { h } = ctx.dom;
  const RANKS = [L("Bronze", "Bronze"), L("Silber", "Silver"), L("Gold", "Gold"), L("Platin", "Platinum"), L("Diamant", "Diamond"), L("Champion", "Champion"), L("Grand Champion", "Grand Champion"), L("Supersonic Legend", "Supersonic Legend")];
  const COLOUR = ["#d0702c", "#a9bccd", "#ffae1a", "#16d8c4", "#3b8cff", "#a855ff", "#ff3a48", "#ffffff"];
  const KIND = { decal: L("Aufkleber", "Decal"), boom: L("Torexplosion", "Goal explosion") };
  const KINDS = { decal: L("Aufkleber", "Decals"), boom: L("Torexplosionen", "Goal explosions") };
  const G = typeof RLC === "undefined" ? {} : RLC;
  const booms = () => G.goalExplosions || null;

  /** @type {any} */ let now = null;
  let worn = "";
  const load = async () => {
    const [v, name] = await Promise.all([ctx.invoke("view"), G.boostPass && G.boostPass.worn ? G.boostPass.worn() : ""]);
    worn = name;
    return (now = v);
  };
  const on = () => !!(now && now.now && now.now.set);
  const of = (level) => (on() && now.items[level]) || null;
  /** what this season gives: decals, goal explosions, in the last of the nine both */
  const kinds = () => (on() ? ["decal", "boom"].filter((k) => now.items.some((x) => x[k])) : []);

  const CSS = `.sr-see { position: relative; height: 424px; margin-bottom: 14px; border-radius: 12px; overflow: hidden; } .g-parts .sr-see { height: 366px; }
.sr-see > * { position: absolute; inset: 0; width: 100%; height: 100%; } .sr-see .ge-film { aspect-ratio: auto; } .sr-car canvas { width: 100%; height: 100%; display: block; }
.ig-screen .g-right:has(.sr-see) { width: min(1060px, calc(100vw - 184px - min(672px, calc((100vw - 170px) / 2)))); }
.sr-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.25fr); gap: 34px; align-items: center; min-height: 128px; } .sr-who { display: flex; align-items: center; gap: 20px; } .sr-who > i { flex: none; display: grid; place-items: center; width: 96px; height: 96px; overflow: hidden; font-style: normal; } .sr-who b { display: block; font-size: 28px; line-height: 1.15; font-weight: 550; } .sr-who small { display: block; margin-top: 5px; font-size: 18px; color: var(--dim); } .sr-end .g-line { margin: 0; font-size: 17px; } .sr-who .rx-top { font-size: 46px; }
.sr-end { display: flex; align-items: center; justify-content: space-between; gap: 24px; margin-top: 8px; } .sr-end .g-btn2 { flex: none; height: 50px; padding: 0 24px !important; white-space: nowrap; }
html:has(.sr-see) #ig-backdrop .ig-bd-car { opacity: 0 !important; }`;
  ctx.ui.addStyle(CSS);
  // the car on the right, where the picture stands in the other menus
  const CAR = "season-rewards.car";
  if (ctx.ingame && ctx.ingame.addStyle) {
    ctx.ingame.addStyle(CSS);
    ctx.ingame.addPlace(CAR, { at: [1300, 3300], to: [-2300, -5120], elevation: 6, fov: 52, zoom: 0.98, carX: 0.37, carY: 0.04, front: 52, tint: 0.9, ink: "#05070d", glow: "#f4f7ff", ms: 1700, sway: 0.4 });
  }

  // ------------------------------------------------------------------ what moves

  /** is Rocket League itself behind the menu? then the real car wears it */
  const inGame = () => document.documentElement.classList.contains("rlc-ingame") && !document.getElementById("ig-backdrop");
  /** @type {{ host: HTMLElement, stage: any, key: string } | null} */ let show = null;
  /** the numbers go up and down here, so one sees what the decal does with them */
  const demo = () => { const x = performance.now() / 1000; return [1280 + Math.floor(x / 1.6) % 90, 0.5 + 0.5 * Math.sin(x * 0.9), 0.5 + 0.5 * Math.sin(x * 0.7 - 1), Math.floor(x / 1.8) % 6]; };
  function car(key, rank) {
    if (!G.passDecals) return null;
    if (!show || !show.stage.on()) {
      const host = h("div", { class: "sr-car" });
      const stage = G.passDecals.stage(host);
      if (!stage.ok) return null;
      const timer = setInterval(() => (stage.on() ? stage.live && stage.live(demo()) : clearInterval(timer)), 50);
      show = { host, stage, key: "" };
    }
    if (show.key !== key) (show.key = key), show.stage.tint(COLOUR[rank]), show.stage.show(key);
    return show.host;
  }

  /** the box that is on the page now, and what Rocket League was told for it */
  /** @type {any} */ let box = null;
  let told = "", watch = 0;
  function tell(kind, id, page) {
    const key = id ? `${kind} ${id}` : "";
    if (key === told) return;
    const was = told.split(" ")[0];
    told = key;
    if (was === "boom" && kind !== "boom") booms() && booms().look("");
    if (was === "decal" && kind !== "decal") G.boostPass && G.boostPass.look("");
    if (kind === "boom" && id) booms() && booms().look(id, page);
    if (kind === "decal" && id) G.boostPass && G.boostPass.look(id);
  }
  /** the page is left: the player's own look again, no explosion */
  function guard() {
    if (!watch) watch = Number(setInterval(() => {
      if (box && box.isConnected) return;
      clearInterval(watch);
      watch = 0;
      tell("", "");
    }, 250));
  }
  /**
   * The rank that is picked, in `el` (a .sr-see that is on the page). level: 0 bronze .. 7 Supersonic Legend, null: nothing
   * of ours. page: the screen of the menu it is on.
   */
  function see(el, level, kind, page) {
    box = el;
    guard();
    const x = (of(level) || {})[kind];
    if (inGame()) {
      // (a goal explosion is a film here too when "Items in motion" is off)
      const film = kind === "boom" && x && booms() && !booms().inGame();
      el.replaceChildren(...(film ? [booms().film(x.id)] : []));
      return tell(x && !film ? kind : "", x && !film ? x.key || x.id : "", page);
    }
    el.replaceChildren(...[x ? (kind === "boom" ? booms() && booms().film(x.id) : car(x.key, level)) : null].filter(Boolean));
  }
  /**
   * Ranked's list of rewards with every rank in it: the titles begin with Gold, this begins with Bronze.
   * @param {any[]} list its rows @param {{ level: number, of: number } | null} reward how far the player is
   */
  const rows = (list, reward) => [
    ...[0, 1].filter((l) => !list.some((r) => r.level === l)).map((l) => ({
      id: l ? "silver" : "bronze", level: l, tier: l * 3, title: null, tracker: null, got: !!reward && reward.level >= l,
      need: L(`${(reward && reward.of) || 10} Siege als ${RANKS[l].de}`, `${(reward && reward.of) || 10} wins as ${RANKS[l].en}`),
    })),
    ...list,
  ];
  /** what it gives in words: [[what, name]] */
  const gets = (level) => {
    const x = of(level);
    return x ? [x.decal ? [KIND.decal, x.decal.name] : null, x.boom && booms() ? [KIND.boom, booms().name(x.boom.id).split(" · ")[0]] : null].filter(Boolean) : [];
  };
  /** it is theirs already: put it on, else null */
  const wear = (level, kind) => {
    const x = (of(level) || {})[kind];
    if (!x || !x.have) return null;
    if (kind === "decal") {
      if (!G.boostPass) return null;
      const is = worn === x.name;
      return { on: is, run: async () => (await (is ? G.boostPass.off() : G.boostPass.wear(x.key, x.name)), load()) };
    }
    if (!booms()) return null;
    const is = booms().all().some((y) => y.id === x.id && y.on);
    return { on: is, run: () => booms().wear(!is, x.id) };
  };

  if (typeof RLC !== "undefined") RLC.seasonRewards = { load, on, kinds, label: (k) => KINDS[k], place: (k) => (k === "boom" ? (booms() && booms().PLACE) || "ranked" : CAR), see, rows, gets, wear };

  // ------------------------------------------------------------------ one has got something

  const again = () => load().then(() => ctx.ingame.update(), (e) => ctx.log.warn("season rewards:", e));
  ctx.on("got", (x) => {
    if (!x) return;
    ctx.ui.notify({
      kicker: t(L("Ranked Saison {n}", "Ranked season {n}"), { n: x.season }),
      title: t(x.n === 1 ? L("Eine Belohnung für dich", "A reward for you") : L("{n} Belohnungen für dich", "{n} rewards for you"), { n: x.n }),
      text: t(L("Bis {rank}. Sie gehören dir in jeder Karriere.", "Up to {rank}. They are yours in every career."), { rank: t(RANKS[x.rank]) }),
      // where one puts it on
      action: { label: L("Ansehen", "View"), run: () => ctx.ui.select(x.boom ? "goal-explosions.main" : "car-presets.editor") },
    });
    again();
  });
  ctx.on("changed", again);
  again();
};
