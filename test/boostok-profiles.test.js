"use strict";
// BoosTok's profiles (creator-career/accounts.js, boostok-pages.js, boostok-ui.js): who has one, what stands on it, the
// search, the pinned clips, and the pages in the window. The feed's own rules: social-sites.test.js.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");
const A = require("../core/plugins/creator-career/accounts");
const P = require("../core/plugins/creator-career/boostok-pages");
const C = require("../core/plugins/creator-career/logic");

const DIR = path.join(__dirname, "..", "core", "plugins", "creator-career");
const TODAY = "2026-05-20";

function start(over = {}, language = "en") {
  const main = loadMain(DIR, { language });
  main.services.set("creator-hub", {
    numbers: (st) => ({ owner: { kind: "player", id: st.userPlayerId, name: "Nova", followers: 6000, teamId: st.userTeamId }, youtube: { subs: 900, videos: 2 }, twitch: { followers: 40, streams: 1 } }),
    add: () => true,
  });
  const line = (id, goals, saves = 0, assists = 0) => ({ id, goals, saves, assists });
  const state = main.newCareer({
    currentDate: TODAY,
    teams: [{ id: 1, name: "Your Team", playerIds: [10, 11] }, { id: 2, name: "Rivals", playerIds: [20, 21] }, { id: 3, name: "Free agents", rlcFreeAgent: true, playerIds: [] }],
    players: [
      { id: 10, name: "Nova", teamId: 1, rating: 70, followers: 6000, isUser: true },
      { id: 11, name: "Mate", teamId: 1, rating: 68, followers: 9000 },
      { id: 20, name: "Zén", teamId: 2, rating: 95, followers: 400000, titles: [{ k: "worlds_champion", y: 2024 }], season: { goals: 44 } },
      { id: 21, name: "zen.", teamId: 2, rating: 80, followers: 30000 },
      { id: 30, name: "Lone", teamId: -1, rating: 60, followers: 500 },
      { id: 31, name: "Gone", teamId: -1, retired: true, followers: 90000 },
    ],
    fixtures: [
      { id: 501, date: "2026-05-02", homeId: 2, awayId: 1, homeWins: 1, awayWins: 0, played: true, games: [{ homeGoals: 4, awayGoals: 1, homeLines: [line(20, 3), line(21, 1)], awayLines: [line(10, 1), line(11, 0, 5)] }] },
      { id: 502, date: "2026-05-10", homeId: 1, awayId: 2, homeWins: 0, awayWins: 4, played: true, stage: "final", eventId: "ev", games: [{ homeGoals: 0, awayGoals: 1, homeLines: [line(11, 0)], awayLines: [line(20, 1), line(21, 0)] }] },
      { id: 503, date: "2026-05-11", homeId: 2, awayId: 1, homeWins: 1, awayWins: 0, played: true, rlcRanked: true, games: [{ homeGoals: 5, awayGoals: 1, homeLines: [line(21, 5)], awayLines: [] }] },
    ],
    events: [{ id: "ev", name: "Spring Cup", championId: 2 }],
    ...over,
  });
  return { main, state, ask: (name, q) => main.invoke(name, q) };
}
const play = (g) => {
  g.main.emit("game:match-starting", { state: g.state });
  g.main.emit("bm:match-event", { type: "kickoff" });
  g.main.emit("bm:match-event", { my: true, player: "Nova", type: "goal", left: 200, score: [1, 0] });
  g.main.emit("bm:match-event", { type: "end", score: [1, 0] });
};
const nextDay = (g) => {
  g.state.currentDate = C.addDays(g.state.currentDate, 1);
  g.main.emit("game:day-advanced", { state: g.state });
};

test("accounts: everybody has one handle, two of the same name do not share it, who stopped is not there", async () => {
  const g = start();
  assert.equal((await g.ask("profile", { handle: "@zén" })).name, "Zén");
  assert.equal((await g.ask("profile", { handle: "@zen." })).name, "zen.");
  const h = start({ players: [{ id: 10, name: "Nova", teamId: 1, isUser: true }, { id: 11, name: "Same", teamId: 1 }, { id: 12, name: "same", teamId: 2 }] });
  const [a, b] = [await h.ask("profile", { key: "p11" }), await h.ask("profile", { key: "p12" })];
  assert.deepEqual([a.handle, b.handle], ["@same", "@same.12"]);
  assert.equal((await h.ask("profile", { handle: "@same.12" })).key, "p12", "each leads back to its own profile");
  assert.equal((await g.ask("profile", { handle: "@gone" })).ok, false);
  assert.equal((await g.ask("profile", { key: "p10" })).me, true, "the user's own");
});

test("a profile: the same every time, its bio never empty, verified by what they are", async () => {
  const [a, b] = [await start().ask("profile", { key: "p20" }), await start().ask("profile", { key: "p20" })];
  assert.deepEqual(a, b);
  assert.match(a.bio, /Pro at Rivals\nWorld Champion 2024\n\S/);
  assert.ok(a.verified && a.pro && a.club === "Rivals" && a.following >= 40 && a.likes > a.fans);
  const lone = await start().ask("profile", { key: "p30" });
  assert.ok(!lone.verified && lone.bio.length > 10);
  const c = await start().ask("profile", { key: "c:amustycow" });
  assert.ok(c.ok && c.verified && c.posts.length > 4 && /YouTube: 3\.5M/.test(c.bio), c.bio);
  assert.match((await start({}, "de").ask("profile", { key: "p20" })).bio, /Profi bei Rivals/);
});

test("a profile's clips: from matches really played and titles really won, one or two are pinned", async () => {
  const p = await start().ask("profile", { key: "p20" });
  const hat = p.posts.find((x) => x.vid === "f501-hattrick");
  assert.ok(hat && hat.days === 18 && !hat.text.includes("{"));
  assert.match(p.posts.find((x) => x.vid === "f502-title").text, /Spring Cup/);
  assert.match(p.posts.find((x) => x.vid === "t2024-worlds").text, /RLCS 2024 World Champion/);
  const pins = p.posts.filter((x) => x.pinned);
  assert.ok(pins.length >= 1 && pins.length <= 2 && pins[0].kind === "title");
  assert.equal(new Set(p.posts.map((x) => x.id)).size, p.posts.length);
  assert.ok(p.posts.every((x) => x.views > 0 && x.likes <= x.views && x.date <= TODAY && x.text && Array.isArray(x.texts)));
  const other = await start().ask("profile", { key: "p21" });
  assert.ok(!other.posts.some((x) => x.vid.startsWith("f503")), "a ranked match has only stand-ins for clubs");
  assert.ok(!(await start().ask("profile", { key: "p11" })).posts.some((x) => x.kind === "title"), "who lost the final has no title");
  assert.ok(p.liked.length > 0 && p.liked.every((x) => x.key !== "p20"));
});

test("a week later the old clips are still there", async () => {
  const g = start();
  const was = (await g.ask("profile", { key: "c:amustycow" })).posts;
  for (let i = 0; i < 7; i++) nextDay(g);
  const now = (await g.ask("profile", { key: "c:amustycow" })).posts;
  for (const x of was.slice(0, 5)) {
    const y = now.find((z) => z.vid === x.vid);
    assert.ok(y && y.text === x.text && y.views >= x.views, x.vid);
  }
});

test("search: every player and creator, the best fit first, without accents", async () => {
  const g = start();
  const names = async (q) => (await g.ask("search", { q })).list.map((x) => x.name);
  assert.deepEqual((await names("zen")).slice(0, 2), ["Zén", "zen."], "the bigger one first");
  assert.ok((await names("@amusty")).includes("Amustycow"));
  assert.deepEqual(await names("qqqqqq"), []);
  assert.ok(!(await names("gone")).includes("Gone"));
  assert.ok((await names("")).length > 3, "nothing typed: who is worth a look");
  assert.equal(A.fits({ plain: "amustycow", tag: "amustycow" }, "musty"), 1);
});

test("creators: they are in the feed, can be followed, liked and commented; an old save has all of it", async () => {
  const g = start();
  await g.ask("view");
  // a save of before: none of the new lists
  const bt = Object.values(g.state.rlcCore.plugins)[0];
  const d = (bt.data || bt).bt || bt.bt;
  for (const k of ["cfollow", "cback", "pins", "hearts"]) delete d[k];
  let v = await g.ask("view");
  const c = v.boostok.feed.find((x) => x.cid);
  assert.ok(c, "a creator's clip in the feed");
  assert.equal((await g.ask("follow", { key: c.key })).ok, true);
  assert.equal((await g.ask("like", { id: c.id })).ok, true);
  assert.equal((await g.ask("comment", { id: c.id, kind: "praise" })).ok, true);
  assert.equal((await g.ask("comment", { id: c.id, kind: "praise" })).ok, false, "once");
  v = await g.ask("view");
  const again = v.boostok.feed.find((x) => x.id === c.id);
  assert.ok(again.liked && again.follow && again.said && again.likes === c.likes + 1 && again.comments === c.comments + 1);
  assert.equal(v.boostok.following, 1);
  assert.equal(v.boostok.beside.follows[0].key, c.key);
  assert.deepEqual((await g.ask("profile", { key: "me" })).liked.map((x) => x.id), [c.id]);
  await g.ask("like", { id: c.id, on: false });
  assert.deepEqual((await g.ask("profile", { key: "me" })).liked, []);
  await g.ask("follow", { key: c.key });
  assert.equal((await g.ask("view")).boostok.following, 0);
  assert.equal((await g.ask("follow", { pid: 20 })).ok, true, "by the player's id, as before");
  assert.equal((await g.ask("follow", { key: "me" })).ok, false);
});

test("one's own clips: three can be pinned, a pinned one outlives the list", async () => {
  const g = start();
  const ids = [];
  for (let i = 0; i < 4; i++) {
    play(g);
    const m = (await g.ask("view")).moments[0];
    ids.push((await g.ask("post", { platform: "tiktok", moments: [m.id] })).post.id);
  }
  for (const id of ids.slice(0, 3)) assert.equal((await g.ask("pin", { id })).ok, true);
  assert.equal((await g.ask("pin", { id: ids[3] })).ok, false);
  assert.equal((await g.ask("pin", { id: ids[1], on: false })).ok, true);
  assert.equal((await g.ask("pin", { id: 99999 })).ok, false);
  for (let i = 0; i < C.POSTS_KEPT + 3; i++) {
    play(g);
    await g.ask("post", { platform: "tiktok", moments: [(await g.ask("view")).moments[0].id] });
  }
  const v = await g.ask("view");
  assert.equal(v.posts.length, C.POSTS_KEPT);
  assert.ok(v.posts.some((x) => x.id === ids[0]) && !v.posts.some((x) => x.id === ids[3]));
  assert.ok(v.boostok.auto.length > 5, "a bio while nothing was written");
});

test("explore: what is watched most, nobody more than twice; one hashtag alone", async () => {
  const g = start();
  const all = await g.ask("explore", {});
  assert.ok(all.list.length > 5 && all.tags.length > 2);
  const by = {};
  for (const x of all.list) by[x.key] = (by[x.key] || 0) + 1;
  assert.ok(Math.max(...Object.values(by)) <= 2);
  const one = await g.ask("explore", { tag: all.tags[0].slice(1) });
  assert.ok(one.list.length && one.list.every((x) => x.tag === all.tags[0]));
});

test("addresses: every page has one, a clip's leads back to the clip", () => {
  assert.deepEqual(P.route(""), { at: "fy" });
  assert.deepEqual(P.route("following"), { at: "follow" });
  assert.deepEqual(P.route("@Zen"), { at: "user", handle: "@zen" });
  assert.deepEqual(P.route("search/m0nkey m00n"), { at: "search", q: "m0nkey m00n" });
  assert.deepEqual(P.route("tag/overtime"), { at: "explore", tag: "overtime" });
  assert.deepEqual(P.route("amustycow"), { at: "user", handle: "@amustycow" });
  assert.deepEqual(P.route(P.clipPage({ handle: "@zen", vid: "f501-goals" })), { at: "clip", handle: "@zen", vid: "f501-goals" });
  const list = [{ id: 1, date: "2026-01-01", views: 5, pinned: true }, { id: 2, date: "2026-02-01", views: 9 }, { id: 3, date: "2026-03-01", views: 1 }];
  assert.deepEqual(["new", "top", "old"].map((x) => P.inOrder(list, x).map((y) => y.id)), [[1, 3, 2], [2, 1, 3], [1, 2, 3]]);
  assert.deepEqual([950, 12345, 1234567].map(P.short), ["950", "12.3K", "1.2M"]);
});

const settle = () => new Promise((ok) => setTimeout(ok, 15));
/** the app in the window; site: a stand-in for the browser's address bar */
function app(g, t, opts = {}) {
  const win = loadWindow(DIR, { language: "en", invoke: (a, q) => g.main.invoke(a, q), snapshot: { moments: 0 }, ...opts });
  t.after(() => (win.leave(), win.restore()));
  win.ctx.game.snapshot = () => ({ career: { userPlayerId: 10 }, photoById: { 20: { src: "https://x/zen.png" } } });
  return win;
}

test("the window: search, profile, a clip, its hashtag and the way back", async (t) => {
  const g = start();
  const win = app(g, t);
  const el = win.render("creator-career.boostok");
  await settle();
  for (const id of ["fy", "follow", "explore", "me", "inbox", "post"]) assert.ok(byKey(el, "bt/n/" + id)[0], id);
  const field = byKey(el, "bt/q")[0];
  field.value = "zen";
  field.dispatchEvent({ type: "input" });
  await new Promise((ok) => setTimeout(ok, 200));
  byKey(el, "bt/f/p20")[0].click();
  await settle();
  assert.match(text(el.querySelector(".bt-prof")), /zén.*Following.*Message.*Followers|zén.*Follow.*Message/i);
  assert.ok(el.querySelector(".bt-prof").querySelectorAll("img").length, "the real photo");
  for (const k of ["bt/tab/videos", "bt/tab/liked", "bt/by/new", "bt/by/top", "bt/by/old", "bt/fol", "bt/msg"]) assert.ok(byKey(el, k)[0], k);
  byKey(el, "bt/fol")[0].click();
  await settle();
  assert.equal((await g.ask("profile", { key: "p20" })).follow, true);
  byKey(el, "bt/tp20/f501-hattrick")[0].click();
  await settle();
  assert.ok(el.querySelector(".bt-th"), "the clip on its own page");
  assert.equal(byKey(el, "bt/duet").length, 0, "a duet is made with a post of the feed");
  byKey(el, "bt/like")[0].click();
  await settle();
  assert.match(byKey(el, "bt/like")[0].className, /on/);
  assert.equal(win.back(), true);
  await settle();
  assert.ok(el.querySelector(".bt-prof") && !el.querySelector(".bt-th"));
  assert.equal(win.back(), true);
  await settle();
  assert.equal(win.back(), false, "the first page: out of here");
  byKey(el, "bt/n/explore")[0].click();
  await settle();
  assert.ok(el.querySelectorAll(".bt-tile").length > 5);
  byKey(el, "bt/n/me")[0].click();
  await settle();
  assert.match(text(el.querySelector(".bt-prof")), /Edit profile.*Post a clip/);
  assert.deepEqual(win.logs.filter((x) => x.level === "warn" || x.level === "error"), []);
});

test("the window: the duet of a post in the feed is where it was", async (t) => {
  const g = start({ fixtures: [{ id: 601, date: TODAY, homeId: 2, awayId: 1, homeWins: 1, awayWins: 0, played: true, games: [{ homeGoals: 3, awayGoals: 0, homeLines: [{ id: 20, goals: 3 }], awayLines: [] }] }] });
  play(g);
  const win = app(g, t);
  const el = win.render("creator-career.boostok");
  await settle();
  let guard = 0;
  while (!byKey(el, "bt/duet").length && guard++ < 20) byKey(el, "bt/down")[0].click();
  byKey(el, "bt/duet")[0].click();
  await settle();
  const v = await g.ask("view");
  assert.deepEqual(v.boostok.feed.filter((x) => x.feed && x.duet).map((x) => x.duet), [v.posts[0].id], "the post knows its duet");
  assert.equal(v.posts.length, 1);
  byKey(el, "bt/who")[0].click();
  await settle();
  assert.ok(el.querySelector(".bt-prof"), "the face in the feed leads to the profile");
});

test("the window in the browser: its bar leads, an address opens a profile", async (t) => {
  const g = start();
  const win = app(g, t);
  const went = [];
  const site = { page: "@zén", show: null, go: (p) => (went.push(p), site.show(p)), put: (p) => went.push("=" + p), back: () => false, message: (a) => went.push("write " + a.name) };
  const box = document.createElement("div");
  const off = win.tabs.get("creator-career.boostok").render(box, { site });
  t.after(() => typeof off === "function" && off());
  await settle();
  assert.match(text(box.querySelector(".bt-prof")), /zén/);
  byKey(box, "bt/msg")[0].click();
  byKey(box, "bt/n/fy")[0].click();
  await settle();
  site.show("@nobody");
  await settle();
  assert.match(text(box), /There is no such profile/);
  assert.deepEqual(went, ["write Zén", ""]);
});

test("the menu's own page: the search, a profile inside it", async (t) => {
  const g = start();
  const win = app(g, t, { ingame: true });
  let el = await win.ingame.render("creator-career.boostok", "people");
  assert.ok(byKey(el, "bt/find")[0] && byKey(el, "bt/people/").length > 3);
  const page = win.ingame.page("creator-career.boostok");
  byKey(el, "bt/open")[0].click();
  await settle();
  el = await win.ingame.render("creator-career.boostok");
  assert.ok(page.sub && byKey(el, "bt/p/follow")[0] && byKey(el, "bt/p/").length > 3);
});

test("the window: the clips of a profile have their pictures (each is drawn once it comes into sight)", async (t) => {
  const g = start();
  const was = globalThis.IntersectionObserver;
  let live = 0;
  globalThis.IntersectionObserver = /** @type {any} */ (class {
    constructor() { this.n = 0; }
    observe() { this.n++, live++; }
    unobserve() {}
    disconnect() { live -= this.n, (this.n = 0); }
  });
  t.after(() => (globalThis.IntersectionObserver = was));
  const win = app(g, t);
  win.ctx.boostClip = { clip: () => document.createElement("canvas") };
  const box = document.createElement("div");
  const off = win.tabs.get("creator-career.boostok").render(box, { site: { page: "@zén", show: null, go() {}, put() {}, back: () => false, message() {} } });
  t.after(() => typeof off === "function" && off());
  await settle();
  const tiles = box.querySelectorAll(".bt-tile").length;
  assert.ok(tiles > 0);
  assert.equal(live, tiles, "every clip on the page is watched, none was let go as the page came");
});
