// @ts-check
"use strict";

// The marks of the sponsors, businesses and lifestyle pages: one file draws them, every page that shows one takes them from it.

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { install } = require("../sdk/testing/fake-dom");
const Art = require("../core/plugins/career-sync/brand-art");
const Media = require("../core/plugins/media-agents-drama/model");
const Life = require("../core/plugins/lifestyle-plus/model");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const SPONSORS = Media.SPONSOR_BRANDS.map((/** @type {any} */ b) => b.id);
const PAGES = ["home_cat", "car_cat", "lan_cat"];

/** every element below @param {any} el @returns {any[]} */
const all = (el) => (el.childNodes || []).filter((/** @type {any} */ c) => c.nodeType !== 3).flatMap((/** @type {any} */ c) => [c, ...all(c)]);
const withDom = (/** @type {() => void} */ run) => {
  const dom = install();
  try { run(); } finally { dom.restore(); }
};

test("every sponsor, business and lifestyle page has a mark of its own", () => {
  const ids = [...SPONSORS, ...Object.keys(Life.VENTURES), ...PAGES];
  assert.equal(ids.length, 27);
  assert.deepEqual(Object.keys(Art.ART).sort(), [...ids].sort(), "no mark is missing, none is left over");
  assert.equal(new Set(ids.map((id) => JSON.stringify(Art.ART[id][1]))).size, 27, "no two have the same sign");
  withDom(() => {
    for (const id of ids) {
      const el = Art.brandMark(id, 40);
      assert.equal(el.getAttribute("data-brand"), id);
      assert.equal(el.getAttribute("viewBox"), "0 0 48 48");
      const parts = all(el);
      assert.ok(parts.length >= 2, `${id}: a field and a sign`);
      for (const p of parts) {
        assert.match(p.getAttribute("d"), /^M[-\d. MLHVACSQZmlhvacsqz]+$/, `${id}: a real path`);
        assert.ok([p.getAttribute("fill"), p.getAttribute("stroke")].some((c) => /^#[0-9a-f]{6}$/i.test(c || "")), `${id}: a colour`);
        assert.equal(p.getAttribute("id"), null, "no ids, so none can meet on a page");
      }
    }
  });
});

test("every sponsor has a wide plate of its own colours that can be read", () => {
  assert.deepEqual(Object.keys(Art.WIDE).sort(), [...SPONSORS].sort());
  const light = (/** @type {string} */ c) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const [id, [field, ink]] of /** @type {any[]} */ (Object.entries(Art.WIDE))) {
    const [a, b] = [light(field), light(ink)].sort((x, y) => y - x);
    assert.ok((a + 0.05) / (b + 0.05) >= 3, `${id}: name on its field`); // (large and heavy letters)
  }
});

test("a sponsor nobody drew gets its letters, one without an id is known by its name", () => {
  withDom(() => {
    const el = Art.brandMark("old_sponsor_7", 48, "Blue Ocean Energy");
    assert.equal(el.getAttribute("data-brand"), "letters");
    assert.equal(all(el).find((x) => String(x.tagName).toLowerCase() === "text").textContent, "BO");
    for (const nothing of [undefined, null, "", "constructor", "__proto__"]) assert.equal(Art.brandMark(nothing).getAttribute("data-brand"), "letters");
    for (const b of Media.SPONSOR_BRANDS) assert.equal(Art.brandMark(undefined, 48, b.brand).getAttribute("data-brand"), b.id, b.brand);
  });
});

test("the shady sponsors have hazard stripes and the tier says how big a brand is", () => {
  const stripes = (/** @type {string} */ id) => JSON.stringify(Art.ART[id][1]).includes("3.5 41");
  for (const b of Media.SPONSOR_BRANDS) assert.equal(stripes(b.id), b.shady, b.id);
  const tiers = Object.fromEntries(Media.SPONSOR_BRANDS.map((/** @type {any} */ b) => [b.id, Media.sponsorTier(b)]));
  assert.deepEqual([tiers.hyperpad, tiers.framezero, tiers.vaultpay, tiers.veloce, tiers.moonboost], ["C", "B", "A", "S", "risk"]);
  assert.deepEqual([...new Set(Object.values(tiers))].sort(), ["A", "B", "C", "S", "risk"]);
});

test("the window gets the drawings without require, before the page that hands them on", () => {
  const dir = path.join(PLUGINS, "career-sync");
  const files = JSON.parse(fs.readFileSync(path.join(dir, "plugin.json"), "utf8")).renderer;
  assert.ok(files.indexOf("brand-art.js") < files.indexOf("ui.js"));
  // as the core runs it: its own function, a ctx, and no require
  const ctx = /** @type {any} */ ({ dom: {} });
  new Function("ctx", "module", "exports", "require", fs.readFileSync(path.join(dir, "brand-art.js"), "utf8"))(ctx, undefined, undefined, undefined);
  assert.equal(typeof ctx.brandArt.brandMark, "function");
  assert.match(fs.readFileSync(path.join(dir, "ui.js"), "utf8"), /ctx\.brandArt \|\|/);
});

test("nobody draws a sponsor a second time", () => {
  for (const f of ["media-agents-drama/ui.js", "lifestyle-plus/ui.js"]) {
    const code = fs.readFileSync(path.join(PLUGINS, f), "utf8");
    assert.match(code, /mp\(\)\.brandMark\(/, f);
    assert.doesNotMatch(code, /innerHTML|logoKind|iconBadge/, f);
  }
});
