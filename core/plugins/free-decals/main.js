// @ts-check
"use strict";

/**
 * Free decals: whole designs of ours that everybody has (car-presets/decal-designs.js says what such a folder holds).
 * They come with BoostHub, so nothing has to sign or open them. The garage lists them among the player's own decals:
 * worn, given to team mates and seen by friends like those, but not painted on.
 *
 * A plugin of its own because of its size: an update of the garage does not fetch the pictures again.
 */

const path = require("path");

module.exports = function activate(/** @type {any} */ ctx) {
  const decals = ctx.services.has("car-decals") ? ctx.services.get("car-decals") : null;
  if (!decals || typeof decals.designs !== "function") return void ctx.log.warn("the garage is not there: no free decals");
  return { deactivate: decals.designs(path.join(__dirname, "designs")) };
};
