"use strict";

/** The esports shop (core/plugins/esports-shop): sales, the user's share, the season's turn, designs, who drives it in ranked. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const E = require("../core/plugins/esports-shop/model");
const { loadMain, loadWindow, text } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const DIR = path.join(__dirname, "..", "core", "plugins", "esports-shop");
const day = (n) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);

const season = (o, weeks = 40) => Array.from({ length: weeks }, (_, w) => E.week({ form: 0.5, title: null, clips: 0.3, dice: 0.5, ...o, week: w })).reduce((a, b) => a + b, 0);
test("sales: a big club far more than a new one, a LAN title and wins sell, the first weeks most", () => {
  assert.ok(season({ fans: 900000, star: 1500000, form: 0.8 }) > 200000);
  assert.ok(season({ fans: 1500, star: 3000 }) < 12000);
  const one = { fans: 100000, star: 100000, form: 0.5, clips: 0, dice: 0.5, title: null, week: 10 };
  assert.ok(E.week({ ...one, title: 0 }) > E.week(one) * 3);
  assert.equal(E.week({ ...one, title: 9 }), E.week(one), "a title fades");
  assert.ok(E.week({ ...one, week: 0 }) > E.week(one) * 3);
  assert.ok(E.week({ ...one, own: true }) > E.week(one));
  assert.deepEqual(E.split(100, 0), [44, 56]);
  assert.equal(E.mile(9000, 60000), 50000);
  assert.equal(E.mile(9000, 9500), 0);
  assert.equal(E.seen(4000), 0);
  assert.ok(E.seen(20000) > 0.03 && E.seen(9e9) <= 0.12);
});

function career(careerType) {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.deepEqual(validateManifest(raw).errors, []);
  const main = loadMain(DIR, { language: "en", careerType });
  main.services.set("car-decals", { list: () => [{ id: "d1", name: "Blue Fire" }] });
  const ids = (t) => [0, 1, 2].map((i) => t * 10 + i);
  const s = main.newCareer({
    season: 1, economy: "real", currentDate: day(0), userTeamId: 1, userPlayerId: 10, wallet: { balance: 0 },
    teams: [1, 2].map((id) => ({ id, name: "Club " + id, followers: id * 50000, playerIds: ids(id), budget: 0 })),
    players: [1, 2].flatMap((t) => ids(t).map((id) => ({ id, name: "P" + id, teamId: t, followers: 20000, isUser: id === 10 }))),
    events: [], fixtures: [],
  });
  const go = (n) => ((s.currentDate = day(n)), main.emit("game:day-advanced", { state: s }));
  return { main, s, go };
}

test("a week passes: everybody sells, the user gets a share, the next season starts at nothing", async () => {
  const { main, s, go } = career("player");
  go(0);
  go(3);
  assert.equal((await main.invoke("view")).top.length, 0, "not before the week is over");
  go(7);
  let v = await main.invoke("view");
  assert.equal(v.top.length, 4);
  assert.equal(v.top[0].name, "Club 2");
  assert.ok(v.sold[0] + v.sold[1] > 100 && v.money > 0);
  assert.equal(s.wallet.balance, v.money);
  for (let w = 2; w < 20; w++) go(7 * w);
  const sold = (await main.invoke("view")).sold.reduce((a, b) => a + b, 0);
  s.season = 2;
  go(150);
  v = await main.invoke("view");
  assert.deepEqual([v.sold, v.money, v.past.length, v.past[0].n], [[0, 0], 0, 1, sold]);
});

test("a design of one's own: only a decal there is; then strangers in ranked drive it", async () => {
  const { main, s, go } = career("player");
  go(0);
  const svc = main.services.get("esports-shop");
  assert.equal((await main.invoke("design", { side: "home", id: "nope" })).why, "gone");
  for (let w = 1; w < 25; w++) go(7 * w);
  assert.equal(svc.seen(s), 0, "the club's design is not the user's car");
  assert.equal((await main.invoke("design", { side: "home", id: "d1" })).ok, true);
  assert.ok(svc.seen(s) > 0);
  assert.equal((await main.invoke("view")).design.home.name, "Blue Fire");
});

test("the page: with sales, without a club, in both looks", async () => {
  const { main, s, go } = career("player");
  go(0);
  go(7);
  for (const club of [true, false]) {
    if (!club) s.userTeamId = -1;
    const win = loadWindow(DIR, { ingame: true, language: "en", snapshot: main.snapshot(s), invoke: (a, p) => main.invoke(a, p) });
    try {
      const said = text(await win.ingame.render("esports-shop.main", "own"));
      assert.ok(said.includes(club ? "Home decal" : "No club yet"), said.slice(0, 200));
      assert.ok(text(await win.ingame.render("esports-shop.main", "top")).includes("Club 2"));
      assert.ok(!/undefined|NaN|\{\w+\}/.test(said));
    } finally {
      win.restore();
    }
  }
});
