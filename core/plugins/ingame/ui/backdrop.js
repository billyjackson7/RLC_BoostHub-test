"use strict";

/**
 * The menu in its own window has no arena behind it, so it brings one: a still picture of the arena, with every menu's
 * own part of it and its own light (scene.js, the same places as in Rocket League), and the player's car on it. All of
 * it is drawn once and then stands still: nothing here costs anything while nobody presses a button.
 */
module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig || ig.place !== "window") return;
  const { h } = ig;

  /** which part of the picture a place shows: the middle of it in percent, and how near */
  const VIEW = {
    title: [50, 42, 1.12], menu: [30, 44, 1.3], arena: [50, 50, 1], club: [72, 46, 1.35], home: [36, 48, 1.22], homeTiles: [36, 48, 1.22], play: [50, 56, 1.16],
    ranked: [62, 50, 1.4], search: [50, 46, 1.6], versus: [50, 50, 1.08], won: [66, 38, 1.3], lost: [26, 34, 1.35], training: [50, 62, 1.45],
    career: [76, 50, 1.3], team: [22, 56, 1.35], garage: [50, 66, 1.9], garageSide: [44, 66, 1.95], garageRear: [57, 66, 1.95], garageTop: [50, 74, 2], shop: [50, 66, 1.9], shopSide: [44, 66, 1.95], shopRear: [57, 66, 1.95], shopTop: [50, 74, 2], garageGoal: [66, 38, 1.5], shopGoal: [66, 38, 1.5], garageRun: [40, 60, 1.6], shopRun: [40, 60, 1.6],
    pass: [50, 66, 1.9], passSide: [44, 66, 1.95], passRear: [57, 66, 1.95], passTop: [50, 74, 2], passGoal: [66, 38, 1.5], passRun: [40, 60, 1.6],
    cups: [60, 40, 1.45], cupStage: [66, 46, 1.3], money: [82, 58, 1.45], social: [18, 40, 1.4], stats: [50, 46, 1.02], settings: [68, 60, 1.4], page: [40, 54, 1.25],
  };
  const picture = ctx.ui.asset("ranked/postmatch/arena.jpg");

  const layers = [0, 1].map(() => h("div", { class: "ig-bd-l" }, h("i", { class: "ig-bd-p" }), h("i", { class: "ig-bd-t" })));
  const car = h("div", { class: "ig-bd-car" });
  const el = h("div", { id: "ig-backdrop", "aria-hidden": "true" }, ...layers, car);
  document.body.prepend(el);
  for (const l of layers) /** @type {any} */ (l.firstChild).style.backgroundImage = `url("${picture}")`;

  let top = 0;
  let shown = "";
  /** @type {any} */ let stands = null; // the place the car stands at now
  /** @param {string} name @param {any} s the place's light (ink, tint, glow) and where the car stands in the picture (carX, carY, zoom) */
  function show(name, s) {
    const v = VIEW[/** @type {keyof typeof VIEW} */ (name)] || VIEW.page;
    const key = [name, s.ink, s.glow, s.tint].join();
    stands = s;
    placeCar();
    if (key === shown) return;
    const first = !shown;
    shown = key;
    const next = layers[(top = 1 - top)];
    const [p, light] = /** @type {any} */ (next).children;
    p.style.backgroundPosition = `${v[0]}% ${v[1]}%`;
    p.style.transform = `scale(${v[2]})`;
    p.style.transformOrigin = `${v[0]}% ${v[1]}%`;
    light.style.background = `radial-gradient(58% 34% at 50% 82%, ${s.glow}2e, transparent 70%), linear-gradient(${rgba(s.ink, Math.min(0.92, s.tint + 0.12))}, ${rgba(s.ink, Math.min(0.92, s.tint + 0.12))})`;
    el.classList.toggle("now", first);
    layers[1 - top].classList.remove("on");
    next.classList.add("on");
  }
  function rgba(/** @type {string} */ hex, /** @type {number} */ a) {
    const n = parseInt(String(hex).slice(1), 16) || 0;
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }

  // ------------------------------------------------------------------ the car

  function placeCar() {
    if (!stands) return;
    // carX, carY count from the middle (-1 to 1), as in the game; a bigger zoom is a camera further away
    car.style.setProperty("--x", String(Math.round((50 + (stands.carX || 0) * 50) * 10) / 10) + "%");
    // (never so near that it stands behind the columns: the gap between them is 500 wide)
    el.style.setProperty("--ix", String(Math.round((50 + (stands.carX || 0) * 50) * 10) / 10) + "%");
    car.style.setProperty("--s", String(Math.round(Math.max(0.6, Math.min(1.08, 1 / Math.max(0.6, stands.zoom || 1))) * 100) / 100));
    el.style.setProperty("--glow", stands.glow || "#59c8ff");
  }

  /** in the garage the right stick and the mouse turn the car, as the camera does in the game */
  const inGarage = () => ig.state && ig.state.front === "tab/car-presets.editor" && !!(RLC.carPresets && RLC.carPresets.turnCar);
  const turn = (/** @type {number} */ dx, /** @type {number} */ dy) => (inGarage() && Math.abs(dx) > Math.abs(dy) ? (RLC.carPresets.turnCar(dx * 0.0016, 0), true) : false);
  let held = false;
  window.addEventListener("pointerdown", (e) => (held = inGarage() && e.button === 0 && !(e.target instanceof Element && e.target.closest("button, input, select, .g-left, .g-right, .g-bar, .g-head, .ig-top, .ig-hints, #ig-over"))));
  window.addEventListener("pointerup", () => (held = false));
  window.addEventListener("pointermove", (e) => held && RLC.carPresets.turnCar(e.movementX * 0.011, e.movementY * 0.009));

  // what does nothing on a standing car (a goal explosion, an anthem ...) is only a picture here: big, in its place
  const pic = h("div", { class: "ig-bd-item" });
  el.append(pic);
  const item = (/** @type {any} */ x) => {
    const cp = RLC.carPresets;
    const on = !!(x && x.slot && cp && cp.bigPic);
    el.classList.toggle("item", on);
    pic.replaceChildren(...(on ? [cp.bigPic(h("i"), x.slot, x.id)] : []));
  };

  ig.backdrop = { el, car, show, turn, item };
  /** @param {string} what "go": it drives off and comes back at the next place */
  ig.backdrop.drive = (what) => {
    if (what !== "go" || ig.lite) return;
    car.classList.add("go");
    setTimeout(() => car.classList.remove("go"), 900);
  };
};
