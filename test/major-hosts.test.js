"use strict";

/** Where the Majors take place (issue 204): the rules of the draw, the events of a career, and what is left alone. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const H = require("../core/plugins/major-hosts/hosts");
const { loadMain } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const DIR = path.join(__dirname, "..", "core", "plugins", "major-hosts");

/** the same numbers every time */
const dice = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
const TODAY = { eu: 88, na: 86, mena: 85, sam: 80, oce: 77, apac: 76, ssa: 75 };
/** many years of Majors, two a year */
function years(n, o = {}) {
  const rand = dice(o.seed || 7);
  const past = [];
  for (let y = 0; y < n; y++) past.push(...H.pick({ years: [2027 + y, 2027 + y], strength: TODAY, past, rand, ...o }));
  return past;
}

test("major hosts manifest: valid, no sharp s; every city once, more than ninety of them", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepEqual(validateManifest(raw).errors, []);
  assert.ok(!JSON.stringify(raw).includes("ß"));
  const all = Object.values(H.CITIES).flat();
  assert.equal(new Set(all).size, all.length);
  assert.ok(all.length > 90, String(all.length));
});

test("major hosts: two regions a year, and a city waits three years, also after the real Majors before the career", () => {
  const list = years(200);
  assert.equal(list.length, 400);
  const all = [...H.BEFORE, ...list];
  for (let i = 0; i < list.length; i += 2) assert.notEqual(list[i].region, list[i + 1].region, `${list[i].year}: ${list[i].city}, ${list[i + 1].city}`);
  for (let i = 0; i < list.length; i += 2) assert.ok([list[i], list[i + 1]].some((x) => x.region === "eu" || x.region === "na"), `${list[i].city}, ${list[i + 1].city}`);
  assert.ok(list.some((x) => x.region === "mena"));
  for (const x of list) {
    assert.equal(H.REGION_OF.get(x.city), x.region);
    assert.ok(!all.some((y) => y !== x && y.city === x.city && Math.abs(y.year - x.year) <= H.LOCK), `${x.city} ${x.year}`);
  }
});

test("major hosts: strong regions host more often, a region that catches up gets its turn, and no two careers are alike", () => {
  const count = (list) => list.reduce((n, x) => ((n[x.region] = (n[x.region] || 0) + 1), n), {});
  const now = count(years(600));
  assert.ok(now.eu > now.mena && now.na > now.mena && now.mena > now.sam && now.sam > (now.ssa || 0), JSON.stringify(now));
  assert.ok(now.ssa > 0, "nobody is left out for good");
  const strong = count(years(600, { strength: { ...TODAY, mena: 92 } }));
  assert.ok(strong.mena > now.mena * 1.5, `${strong.mena} instead of ${now.mena}`);
  const even = count(years(700, { where: "even" }));
  assert.ok(Math.max(...Object.values(even)) < Math.min(...Object.values(even)) * 1.35, JSON.stringify(even));
  assert.deepEqual(Object.keys(count(years(50, { where: "west" }))).sort(), ["eu", "na"]);
  const first = new Set(Array.from({ length: 30 }, (_, i) => H.pick({ years: [2027, 2027], strength: TODAY, rand: dice(i * 977 + 3) }).map((x) => x.city).join()));
  assert.ok(first.size > 20, `${first.size} different first seasons out of 30`);
});

test("major hosts: the looks: RL Career's poster where it has one, colours of its own elsewhere, never another city's poster", () => {
  assert.equal(H.visual("Paris", "major"), null, "found by its name");
  assert.equal(H.visual("London", "major").poster, "seasons/london.png");
  assert.equal(H.visual("London", "open").boardSlug, "open-london");
  const t = H.visual("Tokyo", "major");
  assert.deepEqual([t.poster, t.host, t.boardSlug], [null, "Tokyo", null]);
  for (const c of [...Object.values(t.palette.colors), ...Object.values(H.visual("Tokyo", "open").palette.colors)]) assert.match(c, /^#[0-9a-f]{6}$/i);
});

// ------------------------------------------------------------------ in a career

const ev = (kind, split, index, name, startDate, o) => ({ kind, split, index, name, startDate, stage: "pending", seasonStyleId: "original", visual: null, ...o });
const season = (y, a = "Boston Major", b = "Paris Major") => [
  ev("open", 1, 1, "Open 1", `${y - 1}-11-14`, { stage: "groups" }), ev("open", 1, 2, "Open 2", `${y}-01-16`), ev("major", 1, 1, a, `${y}-02-19`),
  ev("open", 2, 4, "Open 4", `${y}-03-27`), ev("major", 2, 2, b, `${y}-05-20`), ev("lcq", 2, 1, "Last Chance Qualifier", `${y}-08-07`), ev("worlds", 2, 1, "World Championship", `${y}-09-15`),
];
function career(o = {}) {
  const main = loadMain(DIR, { language: "en" });
  const teams = Object.keys(TODAY).flatMap((region, r) => [1, 2, 3].map((k) => ({ id: r * 10 + k, region })));
  const players = teams.flatMap((t) => [0, 1, 2].map((i) => ({ id: t.id * 10 + i, teamId: t.id, rating: TODAY[t.region] - i })));
  const state = main.newCareer({ season: 1, currentDate: "2026-10-01", teams, players, events: season(2027), ...o });
  const majors = () => state.events.filter((e) => e.kind === "major");
  return { main, state, majors };
}

test("major hosts: a new career gets its cities before the first Open, and they stay", () => {
  const { main, state, majors } = career();
  main.emit("game:career-loaded", { state });
  const names = majors().map((e) => e.name);
  for (const n of names) assert.ok(/^.+ Major$/.test(n) && H.cityIn(n) && !/Boston|Paris/.test(n), n);
  assert.ok(majors().every((e) => e.seasonStyleId === undefined));
  const [a, , , open4, , lcq, worlds] = state.events;
  assert.equal(a.visual && a.visual.host, majors()[0].visual ? H.cityIn(names[0]) : undefined);
  assert.deepEqual([open4.visual && open4.visual.host, lcq.visual && lcq.visual.host], [H.cityIn(names[1]), H.cityIn(names[1])]);
  assert.equal(worlds.name, "World Championship");
  main.emit("game:career-loaded", { state });
  assert.deepEqual(majors().map((e) => e.name), names, "once a season");
});

test("major hosts: a season that runs keeps its cities, and they count for the next ones; a recorded season is left alone", () => {
  const run = career({ currentDate: "2027-01-20" });
  run.main.emit("game:career-loaded", { state: run.state });
  assert.deepEqual(run.majors().map((e) => e.name), ["Boston Major", "Paris Major"]);
  assert.deepEqual(run.state.rlcCore.plugins["major-hosts"].data.list.map((x) => x.city), ["Boston", "Paris"]);
  const past = career({ historical: { season: 3 } });
  past.main.emit("game:career-loaded", { state: past.state });
  assert.deepEqual(past.majors().map((e) => e.name), ["Boston Major", "Paris Major"]);
});

test("major hosts: every new season other cities, with a word in the inbox; other languages keep their word for a Major", () => {
  const { main, state, majors } = career();
  main.emit("game:career-loaded", { state });
  const seen = [majors().map((e) => H.cityIn(e.name))];
  for (let s = 2; s <= 6; s++) {
    main.hook("league:startNextSeason", (/** @type {any} */ st) => {
      st.season = s;
      st.currentDate = `${2025 + s}-10-01`;
      st.events = season(2026 + s, "Мейджор London", "Мейджор Copenhagen");
    }, state);
    for (const e of majors()) assert.ok(e.name.startsWith("Мейджор ") && H.cityIn(e.name), e.name);
    seen.push(majors().map((e) => H.cityIn(e.name)));
  }
  for (let i = 0; i < seen.length; i++) for (let k = i + 1; k <= Math.min(seen.length - 1, i + H.LOCK); k++) for (const c of seen[k]) assert.ok(!seen[i].includes(c), JSON.stringify(seen));
});
