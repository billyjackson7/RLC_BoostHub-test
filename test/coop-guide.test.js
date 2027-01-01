"use strict";

/** "Play together" (core/plugins/coop/guide.js): the steps for a friend, the one thing to do next, how the line feels. */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const G = require("../core/plugins/coop/guide");
const { Link } = require("../core/plugins/coop/link");
const { loadWindow, text } = require("../sdk/testing");

// (the window looks after its friends every few seconds: that must not keep the tests alive)
const every = global.setInterval;
global.setInterval = /** @type {any} */ ((...a) => ((t) => (t.unref && t.unref(), t))(every(...a)));

const me = { version: "v0.3.0-beta.40" };
const all = { name: "Jalon", met: true, online: true, version: "v0.3.0-beta.40", linked: true, inParty: true, game: "ready" };

test("every step in its order: the first that is missing is what to do next", () => {
  const next = (o) => G.steps({ ...all, ...o }, me).next;
  assert.equal(next({}).id, "play");
  assert.equal(next({ game: "off" }).id, "play", "the match opens Rocket League");
  assert.equal(next({ inParty: false }).id, "invite");
  assert.match(next({ inParty: false, invited: true }).text.en, /Invited/);
  assert.match(next({ linked: false, inParty: false }).text.en, /found a way/);
  assert.match(next({ version: "v0.3.0-beta.39" }).text.en, /Restart BoostHub there/);
  assert.match(next({ version: "v0.3.0-beta.41" }).text.en, /Restart your BoostHub/);
  assert.match(next({ version: "" }).text.en, /older version/, "one that does not say its version is older");
  assert.match(next({ online: false, linked: false }).text.en, /has to run/);
  assert.equal(next({ met: false, online: false }).id, "code");
});

test("versions are compared as numbers, unknown ones never block", () => {
  assert.equal(G.compare("v0.3.0-beta.9", "v0.3.0-beta.10"), -1);
  assert.equal(G.compare("v0.3.0", "v0.3.0-beta.99"), 1);
  assert.equal(G.compare("dev", "v0.3.0"), 0);
});

test("how the line feels: far away, uneven, or fine", () => {
  assert.equal(G.feel({ ms: 20, uneven: 4 }).tone, "good");
  assert.equal(G.feel({ ms: 80, uneven: 5 }).tone, "");
  assert.match(G.feel({ ms: 30, uneven: 70 }).help.en, /cable/);
  assert.match(G.feel({ ms: 180, uneven: 5 }).help.en, /host/);
  assert.equal(G.feel(null), null);
});

test("the link measures the way: the middle of the last round trips, nothing while it is new", () => {
  const link = new Link({ port: 0 });
  const trips = [30, 32, 31, 90, 30, 33, 30, 31, 32, 30];
  link.linked = () => true;
  link.peers.set("a", { id: "a", trips: trips.slice(0, 3) });
  assert.equal(link.quality("a"), null);
  link.peers.set("a", { id: "a", trips });
  assert.deepEqual(link.quality("a"), { ms: 31, uneven: 60 });
  assert.equal(link.quality("b"), null);
});

test("the page: a friend with what is missing, nobody at all, the Road to Pro", async () => {
  const DIR = path.join(__dirname, "..", "core", "plugins", "coop");
  const one = { id: "f1", name: "Jalon", quality: { ms: 31, uneven: 3 }, feel: G.feel({ ms: 31, uneven: 3 }), ...G.steps({ ...all, inParty: false }, me) };
  for (const v of [{ road: false, full: true, mates: [one] }, { road: true, full: false, mates: [] }]) {
    const win = loadWindow(DIR, { ingame: true, language: "en", snapshot: { career: {} }, invoke: (a) => (a === "guide" ? v : null) });
    try {
      const said = text(await win.ingame.render("coop.guide", "now"));
      assert.ok(said.includes(v.mates.length ? "Invite your friend." : "Copy my code"), said.slice(0, 300));
      assert.ok(!/undefined|\{\w+\}/.test(said));
      for (const part of ["world", "feel"]) assert.ok(text(await win.ingame.render("coop.guide", part)).length > 100);
    } finally {
      win.restore();
    }
  }
});
