"use strict";

/**
 * Compatibility layer: Maps BoostHub plugin API to Addon Manager staff-rework addon logic.
 */

const staffSystem = require("C:/Users/USER/Documents/RLC Hub Addon Manager/addons/staff-rework/staff-system");
const loanSystem = require("C:/Users/USER/Documents/RLC Hub Addon Manager/addons/staff-rework/loan-system");

/**
 * Creates a hub-like object that the addon expects from BoostHub's ctx.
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
      // The addon uses this for wrapping league functions like completeTransfer
      // BoostHub uses hooks.around for the equivalent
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
  const engine = hub.engine;

  // Call the addon's install functions with our hub adapter
  // The addon's staff-system.js and loan-system.js export install(hub, engine) functions
  staffSystem.install(hub, engine);
  loanSystem.install(hub, engine);

  // The addon provides "staff" service via hub.services.provide
  // This is already handled by the hub adapter

  return hub.services.get("staff");
}

module.exports = { install };