"use strict";

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");

const P = require("../core/renderer/page-settings.js");

test("settings by topic: every built-in plugin has one topic, the core first, unknown plugins under More", () => {
  const dir = path.join(__dirname, "..", "core", "plugins");
  const plugins = fs.readdirSync(dir).filter((d) => fs.existsSync(path.join(dir, d, "plugin.json")));
  const listed = P.CATEGORIES.flatMap((c) => c.plugins);
  for (const p of plugins) assert.ok(listed.includes(p), `${p} has a topic`);
  assert.equal(new Set(listed).size, listed.length, "no plugin in two topics");
  for (const c of P.CATEGORIES) assert.ok(c.title.de && c.title.en, `${c.id}: both languages`);
  assert.ok(!JSON.stringify(P.CATEGORIES).includes("ß"), "German with ss");

  const g = (owner) => ({ owner, settings: [{ key: "x" }] });
  const cats = P.byCategory([g("ranked"), g("core"), g("someone-elses"), g("car-presets")]);
  assert.deepEqual(cats.map((c) => c.id), ["boosthub", "rl", "online", "more"], "in the topics' order, empty ones left out");
  assert.deepEqual(cats[3].groups.map((x) => x.owner), ["someone-elses"]);
});

test("settings of other plugins stand under Performance, once, and still belong to their plugin", () => {
  const groups = [
    { owner: "core", settings: [{ key: "lite" }, { key: "x" }] },
    { owner: "ingame", settings: [{ key: "still" }, { key: "motion", section: "a" }, { key: "menu" }] },
    { owner: "performance", settings: [{ key: "level" }] },
  ];
  const cats = P.byCategory(groups);
  const of = (id) => cats.find((c) => c.id === id).groups.flatMap((g) => g.settings.map((s) => `${s.of || g.owner}/${s.key}`));
  assert.deepEqual(of("perf"), ["performance/level", "core/lite", "ingame/still", "ingame/motion"]);
  assert.deepEqual(of("rl"), ["ingame/menu"]);
  assert.deepEqual(of("boosthub"), ["core/x"]);
  // the plugin is switched off: they are where they always were
  assert.equal(P.byCategory(groups.slice(0, 2)).some((c) => c.id === "perf"), false);
});
