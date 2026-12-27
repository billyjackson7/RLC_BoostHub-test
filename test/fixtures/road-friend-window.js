"use strict";

/**
 * The friend's window on the road of a host's career: the co-op plugin's road-ui.js alone, as ui.js uses it, on the
 * stand-in for the page. Used by test/road-to-pro-duo-ui.test.js and test/road-to-pro-solo.test.js.
 */

const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { install } = require("../../sdk/testing/fake-dom");
const { createKit } = require("../../core/renderer/kit");
const { icon } = require("../../core/renderer/icons");
const { h } = require("../../core/renderer/dom");

const BROKEN = /undefined|\bnull\b|NaN|\[object|Infinity|\$\{|\{\w+\}|\b\d{4}-\d{2}-\d{2}\b/;
const say = (where, s) => assert.ok(!BROKEN.test(s), `${where}: ${s.slice(Math.max(0, (BROKEN.exec(s)?.index || 0) - 60), (BROKEN.exec(s)?.index || 0) + 60)}`);

/** the friend's window: the co-op plugin's road-ui.js alone, as ui.js uses it */
function friendWindow(duo, lang) {
  const dom = install(), dialogs = [], notes = [], toasts = [], on = {};
  const t = (x, v) => String(x == null ? "" : typeof x === "string" ? x : x[lang] ?? x.en).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
  const ui = {
    addStyle() {}, notify: (n) => notes.push(n), toast: (m) => toasts.push(t(m)),
    overlay(def) {
      const body = dom.document.createElement("div");
      const o = { def, body, close: () => (dialogs.splice(dialogs.indexOf(o), 1), def.onClose?.()), update: () => ((body.textContent = ""), def.render(body, o)) };
      dialogs.push(o);
      def.render(body, o);
      return o;
    },
  };
  ui.kit = createKit({ t, h, icon, choice: async () => true, log: { error: (e) => assert.fail(e) } });
  const ctx = { ui, t, icon, dom: { h }, on: (n, fn) => (on[n] = fn), invoke: (a, q) => duo.coop(a, q) };
  const module = { exports: {} };
  new Function("module", "exports", "ctx", "require", fs.readFileSync(path.join(__dirname, "..", "..", "core", "plugins", "coop", "road-ui.js"), "utf8"))(module, module.exports, ctx, require);
  module.exports(ctx);
  return { ctx, dialogs, notes, toasts, on, close: () => dom.restore(), refresh: async () => ctx.coopRoad.update(await duo.coop("view")), page: () => dialogs.at(-1)?.body };
}

module.exports = { friendWindow, say };
