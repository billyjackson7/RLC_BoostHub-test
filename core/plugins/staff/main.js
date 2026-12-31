"use strict";

/**
 * Staff plugin for BoostHub.
 * Uses the Addon Manager's staff-rework addon logic via compatibility layer.
 */

const compat = require("./compat");

module.exports = function activate(ctx) {
  // Delegate to the compatibility layer which wraps the addon's logic
  return compat.install(ctx);
};