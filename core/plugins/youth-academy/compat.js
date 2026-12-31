"use strict";

/**
 * Compatibility layer: Maps BoostHub plugin API to Addon Manager youth-academy addon logic.
 * This file wraps the addon's academy-system.js and adapts its interface
 * to match what BoostHub expects.
 */

const academySystem = require("C:/Users/USER/Documents/RLC Hub Addon Manager/addons/youth-academy/academy-system");

/**
 * Creates a hub-like object that the addon expects from BoostHub's ctx.
 * The addon expects: hub.data(), hub.hooks, hub.events, hub.actions, hub.services, hub.log, hub.engine, hub.scope, hub.get, hub.replace
 */
function createHub(ctx) {
  const engine = ctx.game.get("main", "engine");

  return {
    data: (state) => ctx.store.get(state),
    hooks: {
      has: (id) => ctx.hooks.has(id),
      after: (id, handler) => ctx.hooks.after(id, handler),
      around: (id, handler) => ctx.hooks.around(id, handler),
    },
    events: {
      on: (event, handler) => ctx.events.on(event, handler),
    },
    actions: {
      register: (name, handler, options) => ctx.actions.register(name, handler, options),
    },
    services: {
      provide: (name, api) => ctx.services.provide(name, api),
      get: (name) => ctx.services.get(name),
      has: (name) => ctx.services.has(name),
    },
    log: ctx.log,
    engine: engine,
    scope: (name) => ctx.game.get(name),
    get: (category, name) => ctx.game.get(category, name),
    replace: (category, name, wrapper) => {
      // BoostHub uses hooks.around for wrapping - we can't directly replace functions
      // The addon uses this for wrapping league functions like completeTransfer
      // We'll use hooks.around as the equivalent
      if (category === "league") {
        try {
          if (!ctx.hooks.has(name)) return false;
          ctx.hooks.around(name, wrapper);
          return true;
        } catch (e) {
          ctx.log.warn(`could not hook ${name}:`, e);
          return false;
        }
      }
      return false;
    },
  };
}

/**
 * Installs the addon's logic into BoostHub's plugin system.
 */
function install(ctx) {
  const hub = createHub(ctx);

  // Call the addon's install function with our hub adapter
  // The addon's academy-system.js exports an install(hub) function
  academySystem.install(hub);

  // The addon registers its own actions and hooks via the hub adapter
  // The service API is exposed via hub.services.provide which maps to ctx.services.provide

  // Return the service API for cross-plugin access if needed
  return hub.services.get("youth-academy");
}

module.exports = { install };