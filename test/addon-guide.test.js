"use strict";

/** Add-ons of the RLC Hub Addon Manager (issue 86): what BoostHub has for each, and the academy that comes along. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const G = require("../core/plugins/addon-guide/guide");
const M = require("../core/plugins/youth-academy/model");
const { boot } = require("./staff.test.js");
const { SAVE_KEY } = require("../core/kernel/storage");
const { tempDir } = require("./fixtures/temp");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const has = (id) => fs.existsSync(path.join(PLUGINS, id, "plugin.json"));

test("add-on guide: every plugin it names is there, every line is in both languages, German with ss", () => {
  for (const x of [...Object.values(G.BY_ID), ...G.BY_NAME.map((r) => r[1])]) {
    assert.ok(["yes", "part", "no"].includes(x.has));
    if (x.by) assert.ok(has(x.by), `${x.by} is a plugin of BoostHub`);
    assert.equal(!!x.by, x.has !== "no");
    if (x.note) assert.ok(x.note.de && x.note.en && !x.note.de.includes("ß"));
  }
});

test("add-on guide: a tester's whole list (issue 86) is known", () => {
  const list = ["First Touch Awards", "Staff Rework", "Youth Academy", "Modifier: Betting", "Modifier: Matches", "Modifier: Season tab", "Modifier: Office", "Modifier", "Modifier: Fast sim", "Modifier: Organisation Market", "Modifier: Tournaments", "Modifier: Y feed", "Modifier: Sponsor contracts", "Modifier: Season Almanac", "Modifier: Champion pictures", "Modifier: Ceremonies", "Modifier: Music bar", "Modifier: Settings", "In-game title pick", "Keep Game Open", "Liam's X-tra: Quick Sim", "Liam's X-tra: Away on Orange", "Archives", "Pro camera for the bots", "Club business", "Club offers", "1v1 & 2v2 titles", "Esports World Cup", "Multiple World Champion title", "My career", "RLCS 1v1 & 2v2", "Starting transfer budget", "World editor: automatic replacement", "Sim the Rest"];
  const got = Object.fromEntries(list.map((name, i) => [name, G.find({ id: "x" + i, name })]));
  for (const name of list) assert.ok(got[name], name);
  assert.equal(got["Staff Rework"].by, "staff");
  assert.equal(got["1v1 & 2v2 titles"].by, "titles");
  assert.equal(got["RLCS 1v1 & 2v2"].by, "duo-picks");
  assert.equal(got["Liam's X-tra: Away on Orange"].has, "no");
  assert.equal(got["Modifier: Organisation Market"].has, "no");
  assert.equal(got["Modifier: Betting"].by, "lifestyle");
  assert.equal(G.find({ id: "something-new", name: "Something new" }), null);
  assert.equal(G.find({ id: "constructor" }), null, "no words of JavaScript's own");
});

test("add-on guide: the rows: this career's first, data that came along, a broken or hidden one left out", () => {
  const installed = [
    { id: "records-book", name: "Records Book", version: "1.1.0", author: "Yami", license: "", hidden: false },
    { id: "rlc-events", name: "RLCS events (shared)", version: "1", author: "Milan", license: "", hidden: true },
    { id: "sim-rest", name: "Sim the Rest", version: "1.1.5", author: "r1nnit", license: "MIT", hidden: false },
  ];
  const state = { hubPlus: { on: ["records-book", "archives", 7] }, hubPlusData: { "records-book": {}, "title-pick": {} } };
  const rows = G.rows({ installed, state, plugins: [{ id: "records", enabled: false, title: { de: "Rekorde", en: "Records" } }, { id: "archives", enabled: true, name: "Archive" }, { id: "titles", enabled: true, name: "Titel" }] });
  assert.deepEqual(rows.map((r) => [r.id, r.career]), [["archives", true], ["records-book", true], ["title-pick", true], ["sim-rest", false]]);
  const rec = rows.find((r) => r.id === "records-book");
  assert.equal(rec.data, "yes");
  assert.equal(rec.by.on, false);
  assert.equal(rows.find((r) => r.id === "title-pick").name, "Title pick", "not installed any more: a name from its id");
  assert.equal(rows.find((r) => r.id === "sim-rest").by, null, "a plugin nobody listed");
  // "came along" only where it did: the staff add-on's own notes are not read, an academy built here stays
  const kept = (over) => Object.fromEntries(G.rows({ installed: [], plugins: [], state: { hubPlus: { on: ["club-business", "club-offers"] }, hubPlusData: { "staff-rework": {}, "youth-academy": {} }, ...over } }).map((r) => [r.id, r.data]));
  assert.deepEqual(kept({}), { "club-business": null, "club-offers": null, "staff-rework": null, "youth-academy": null });
  assert.deepEqual(kept({ rlcBiz: {}, rlcJobs: {}, rlcCore: { plugins: { "youth-academy": { data: { fromAddon: "2026-05-01" } } } } }), { "club-business": "yes", "club-offers": "yes", "staff-rework": null, "youth-academy": "yes" });
  assert.deepEqual(G.rows({ installed: [], state: null, plugins: [] }), []);
  assert.equal(G.clean({ id: "../x" }), null);
  assert.equal(G.clean(null), null);
  assert.equal(G.clean({ id: "a", name: "A\u0000\nb" }).name, "A b");
});

test("add-on guide: reads only addon.json files, a broken one never stops the list", () => {
  const dir = tempDir("rlc-addons-");
  const base = path.join(dir, "RLC Hub Addon Manager", "addons");
  const put = (name, text) => (fs.mkdirSync(path.join(base, name), { recursive: true }), fs.writeFileSync(path.join(base, name, "addon.json"), text));
  put("a", "\uFEFF" + JSON.stringify({ id: "archives", name: "Archives", version: "1.3.3", author: "Milan" }));
  put("b", "{ not json");
  fs.mkdirSync(path.join(base, "c"));
  fs.writeFileSync(path.join(base, "d.txt"), "x");
  let actions = {};
  const plugin = require("../core/plugins/addon-guide/main")({ actions: { register: (n, f) => (actions[n] = f) }, game: { state: () => null } });
  assert.deepEqual(plugin.installed([path.join(dir, "nowhere"), dir]).map((a) => a.id), ["archives"]);
  assert.deepEqual(plugin.installed([path.join(dir, "nowhere")]), []);
  assert.equal(typeof actions.view, "function");
  fs.rmSync(dir, { recursive: true, force: true });
});

const OLD = (over = {}) => ({
  youthAcademy: {
    schemaVersion: 6,
    tier: 4,
    academyProspects: [1, 2, 3, 4, 5, 6].map((i) => ({ id: i, name: "Kid" + i, age: 15 + (i % 3), rating: 55 + i, ratingExact: 55.4 + i, potential: 80 + i, potentialMin: 75, potentialMax: 92, nation: "fr", scoutName: "Ada", signedDate: "2026-03-01", status: "academy" })),
    reports: [{ id: 9, date: "2026-04-01", scoutName: "Bob", prospects: [{ id: 20, name: "Open", age: 15, rating: 50, ratingMin: 46, ratingMax: 54, potential: 77, potentialMin: 70, potentialMax: 85, status: "available" }, { id: 21, name: "Gone", age: 15, rating: 50, potential: 70, status: "academy" }] }],
    youthIds: [1, 2, 999],
    ...over,
  },
});

test("academy of the old add-on: level, everybody inside, the open reports and its graduates come along", () => {
  let id = 1;
  const o = { date: "2026-05-01", teamId: 1, players: [{ id: 1, name: "Ann", teamId: 1, rating: 70, ratingExact: 70.5 }, { id: 2, name: "Ben", teamId: 5, rating: 71 }], nextId: () => id++ };
  const r = M.fromAddon(OLD(), o);
  assert.equal(r.level, 4);
  assert.equal(M.placesOf(r.level, r.extraPlaces), 6, "nobody has to leave");
  assert.deepEqual(r.prospects.map((p) => p.status), [...Array(6).fill("academy"), "report"]);
  for (const p of r.prospects) assert.ok(p.rating <= p.potential && p.estLo < p.estHi && p.estHi <= 99 && p.age >= 15 && p.age < M.LEAVE_AGE, JSON.stringify(p));
  assert.equal(r.prospects[0].rating, 56.4);
  assert.deepEqual(r.graduates.map((g) => g.playerId), [1], "only who is still in the club");
  assert.equal(M.fromAddon(OLD({ tier: 10 }), o).level, 10);
  assert.equal(M.fromAddon(OLD({ tier: 0 }), o), null);
  for (const bad of [null, {}, { youthAcademy: 3 }, "x"]) assert.equal(M.fromAddon(bad, o), null);
  assert.deepEqual(M.fromAddon({ youthAcademy: { tier: 2, academyProspects: [null, {}, { name: "x" }], reports: "no", youthIds: null } }, o).prospects, []);
});

test("academy of the old add-on: once per career, never over one built here", async () => {
  const g = boot(["staff", "youth-academy"]);
  const view = () => g.call("youth-academy", "view");
  g.state.hubPlusData = { "youth-academy": OLD() };
  g.kernel.events.emit("game:career-loaded", { state: g.state });
  let v = await view();
  assert.equal(v.level, 4);
  assert.equal(v.prospects.length, 7);
  // it rests and costs nothing until the manager does something there
  const team = g.state.teams.find((t) => t.id === g.state.userTeamId);
  const paid = () => g.state[SAVE_KEY].plugins["youth-academy"].data.lastUpkeep || null;
  g.advance(21);
  assert.equal(paid(), null, "nobody agreed to a bill");
  team.budget = 1e9;
  assert.equal((await g.call("youth-academy", "addPlace")).ok, true);
  g.advance(8);
  assert.ok(paid().amount > 0);
  await g.call("youth-academy", "release", { id: v.prospects[0].id });
  g.kernel.events.emit("game:career-loaded", { state: g.state });
  assert.equal((await view()).prospects.length, 6, "not a second time");

  const h = boot(["staff", "youth-academy"]);
  await h.call("youth-academy", "build");
  h.state.hubPlusData = { "youth-academy": OLD() };
  h.kernel.events.emit("game:career-loaded", { state: h.state });
  assert.equal((await h.call("youth-academy", "view")).level, 1);
});
