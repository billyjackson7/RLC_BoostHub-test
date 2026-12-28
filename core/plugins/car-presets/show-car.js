"use strict";

/**
 * The player's car for the menu in its own window (ingame/ui/backdrop.js), where no Rocket League draws it: its real shape
 * out of the player's own Rocket League files, in the colours and with the decal of the preset. A shape Rocket League keeps
 * to itself is an Octane when it is one, else the item's own picture; with nothing at all the stage stays empty.
 *
 *   ctx.showCar.put(host, { look, decal }, { picture }) -> Promise<"shape" | "octane" | "picture" | "">
 *   ctx.showCar.turn(dx, dy)   ctx.showCar.stop()
 *
 * It is drawn when it changes, never all the time.
 */
module.exports = function activate(ctx) {
  const STAGE = ctx.carStage;
  const STUDIO = ctx.decalStudio;
  const OCTANE = 23;
  /** as the menu's camera in Rocket League looks at it: low, from the front */
  const EYE = { yaw: 0.62, pitch: 0.17, far: 1.5 };
  /** the car on the stage: { host, body, stage, skin } */
  /** @type {any} */ let now = null;
  let asked = 0;

  const image = (/** @type {string} */ src) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });

  function stop() {
    if (now && now.stage) now.stage.stop();
    if (now && now.host) now.host.replaceChildren();
    now = null;
  }
  function still(/** @type {any} */ host, /** @type {string} */ src) {
    stop();
    const img = document.createElement("img");
    img.alt = "";
    img.src = src;
    host.replaceChildren(img);
    now = { host };
  }

  /**
   * @param {HTMLElement} host @param {{ look: any, decal: any }} car as ui.js carOf gives it
   * @param {{ picture?: () => Promise<string | null> }} [o] picture: the body's own picture
   */
  async function put(host, car, o = {}) {
    const mine = ++asked;
    const { look } = car;
    const body = Number(look.bodyId) || OCTANE;
    const decal = await Promise.resolve(car.decal).catch(() => null);
    // (three.js comes with the game's own car)
    const ready = await STAGE.available().catch(() => false);
    const mesh = ready ? await STUDIO.meshOf(body).catch(() => null) : null;
    if (mine !== asked) return "";
    if (mesh) {
      const src = decal && decal.images && decal.kind !== "season" ? decal.images.diffuse : "";
      const paint = src ? await image(src) : null;
      if (mine !== asked) return "";
      const same = now && now.stage && now.host === host && now.body === body && now.second === look.secondary;
      if (!same) {
        stop();
        const skin = document.createElement("canvas");
        skin.width = skin.height = 1024;
        const stage = STUDIO.stage(mesh, skin, look.primary, look.secondary, EYE);
        host.replaceChildren(stage.el);
        stage.watch(host);
        now = { host, body, stage, skin, second: look.secondary };
      }
      const g = now.skin.getContext("2d");
      g.clearRect(0, 0, 1024, 1024);
      if (paint) g.drawImage(paint, 0, 0, 1024, 1024);
      now.stage.own(look.primary);
      now.stage.texture();
      return "shape";
    }
    if (ready && ctx.carLook.modelFits(look.bodyId)) {
      const url = await STAGE.snapshot(look, decal, 1280, 720).catch(() => null);
      if (mine !== asked) return "";
      if (url) return still(host, url), "octane";
    }
    const url = o.picture ? await o.picture().catch(() => null) : null;
    if (mine !== asked) return "";
    if (url) return still(host, url), "picture";
    stop();
    return "";
  }

  ctx.showCar = { put, stop, turn: (/** @type {number} */ dx, /** @type {number} */ dy) => now && now.stage && now.stage.turn(dx, dy) };
};
