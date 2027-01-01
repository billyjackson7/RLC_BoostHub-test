"use strict";
// The browser's address bar, its way back and the groups of Discord (core/plugins/browser).

const test = require("node:test");
const assert = require("node:assert/strict");
const A = require("../core/plugins/browser/address");
const { inGroup, GROUPS } = require("../core/plugins/browser/boostcord");

test("every page has an address, and the address leads back to the page", () => {
  const me = { handle: "Pawel K." };
  const pages = [
    [{ tab: "y", page: "home" }, "y.boost/home"],
    [{ tab: "y", page: "notifications" }, "y.boost/notifications"],
    [{ tab: "youtube", page: "" }, "yt.boost/"],
    [{ tab: "youtube", page: "video", params: { id: 12 } }, "yt.boost/watch?v=12"],
    [{ tab: "youtube", page: "me" }, "yt.boost/@pawelk"],
    [{ tab: "youtube", page: "subs" }, "yt.boost/feed/subscriptions"],
    [{ tab: "youtube", page: "watch", params: { id: "cbob-2027-01-01" } }, "yt.boost/watch?v=cbob-2027-01-01"],
    [{ tab: "twitch", page: "subs" }, "twitch.tv/following"],
    [{ tab: "boostok", page: "" }, "boostok.app/foryou"],
    [{ tab: "studio", page: "clips" }, "studio.boost/clips"],
    [{ tab: "youtube", page: "upload" }, "yt.boost/upload"],
    [{ tab: "youtube", page: "ranking" }, "yt.boost/channels"],
    [{ tab: "twitch", page: "stream" }, "twitch.tv/live"],
    [{ tab: "twitch", page: "golive" }, "twitch.tv/golive"],
    [{ tab: "boostcord", page: "" }, "discord.com/channels"],
    [{ tab: "boostcord", page: "rivals" }, "discord.com/channels/rivals"],
  ];
  for (const [at, url] of pages) {
    assert.equal(A.urlOf(at, me), url);
    const back = A.parse(url, "y");
    assert.equal(back.tab, at.tab, url);
    assert.equal(back.page || "", at.page, url);
    if (at.params) assert.deepEqual(back.params, at.params);
  }
});

test("what people type: a site by its name, with https, words are a search on the open tab", () => {
  assert.deepEqual(A.parse("https://www.youtube.com/", "y"), { tab: "youtube", page: "" });
  assert.equal(A.parse("twitch", "y").tab, "twitch");
  assert.equal(A.parse("discord", "y").tab, "boostcord");
  assert.deepEqual(A.parse("double tap tutorial", "youtube"), { tab: "youtube", find: "double tap tutorial" });
  assert.equal(A.parse("   ", "y"), null);
  // a conversation's address finds the person again
  const dm = A.urlOf({ tab: "boostcord", page: "dm", params: { group: "team", key: "p/7", name: "M0nkey M00n" } });
  assert.equal(dm, "discord.com/channels/team/m0nkey-m00n");
  assert.deepEqual(A.parse(dm, "y"), { tab: "boostcord", page: "team", find: "m0nkey m00n" });
});

test("back and forward: a new page cuts off what lay ahead, the same page is no step", () => {
  const t = A.trail({ page: "" });
  assert.equal(t.canBack(), false);
  assert.equal(t.go({ page: "video", params: { id: 1 } }), true);
  assert.equal(t.go({ page: "video", params: { id: 1 } }), false);
  t.go({ page: "video", params: { id: 2 } });
  assert.deepEqual(t.back(), { page: "video", params: { id: 1 } });
  assert.equal(t.canForward(), true);
  t.go({ page: "upload" });
  assert.equal(t.canForward(), false);
  assert.equal(t.forward(), null);
  assert.equal(t.back().params.id, 1);
  assert.equal(t.back().page, "");
  assert.equal(t.back(), null);
  for (let i = 0; i < 100; i++) t.go({ page: "video", params: { id: i } });
  let n = 0;
  while (t.back()) n++;
  assert.equal(n, 39, "the list stays short");
});

test("Discord: unread first, then the newest; every group has its own people", () => {
  const rows = [
    { key: "a", name: "Zed", group: "team", date: "2027-01-02", unread: 0 },
    { key: "b", name: "Ann", group: "rivals", date: "2027-01-05", unread: 0 },
    { key: "c", name: "Bob", group: "team", date: "2026-12-01", unread: 2 },
    { key: "d", name: "New", group: "team", date: null, unread: 0 },
  ];
  assert.deepEqual(inGroup(rows, "all").map((r) => r.key), ["c", "b", "a", "d"]);
  assert.deepEqual(inGroup(rows, "team").map((r) => r.key), ["c", "a", "d"]);
  assert.deepEqual(inGroup(null, "team"), []);
  for (const g of GROUPS) assert.ok(g.title.de && g.title.en && g.icon);
});

test("the browser does not open over a window of its own (the awards ceremony), by neither of its keys", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "core", "plugins", "browser", "ui.js"), "utf8");
  assert.equal(src.split("(win || !modalUp())").length, 3);
});

test("Esc closes Y and the browser with it: the page under it, which is the browser, does not open it again", () => {
  const src = require("fs").readFileSync(require("path").join(__dirname, "..", "core", "plugins", "browser", "ui.js"), "utf8");
  const select = src.slice(src.indexOf("shell.select = function"), src.indexOf("const redrawn = shell.refresh"));
  const closes = select.search(/if \(win && win\.tab === "y" && seenY && !yWindow\(\)\) return close\(\);/);
  assert.ok(closes > 0 && closes < select.indexOf("MOVED[id]()"), "asked before the browser is opened for the page");
  // who asks for that page: the frame, as soon as a window of the game is gone
  const shell = require("fs").readFileSync(require("path").join(__dirname, "..", "core", "renderer", "shell.js"), "utf8");
  assert.match(shell, /if \(was && !on && !this\.page\) \{\s+const r = this\.replacingScreen\(\);\s+if \(r\) \{\s+this\.select\(r\.id\);/);
});
