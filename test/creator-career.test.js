"use strict";

/** Creator career (issues 106 and 108): scenes of matches, posts, the week, milestones, deals, the load. */

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");
const C = require("../core/plugins/creator-career/logic");
const M = require("../core/plugins/youth-academy/model"); // its seeded random

const DIR = path.join(__dirname, "..", "core", "plugins", "creator-career");

test("scenes: only one's own plays, the kind by clock, overtime and score", () => {
  const mine = (ev) => ev.my && ev.player === "nova";
  const at = (o) => C.momentOf({ my: true, player: "nova", ...o }, mine);
  assert.equal(at({ type: "goal", left: 200, score: [1, 0] }).kind, "goal");
  assert.equal(at({ type: "goal", left: 30, score: [2, 1] }).kind, "lateGoal");
  assert.equal(at({ type: "goal", left: 30, score: [1, 4] }).kind, "goal", "a consolation goal is no last-minute drama");
  assert.equal(at({ type: "goal", left: 0, score: [2, 2] }).kind, "zeroGoal");
  assert.equal(at({ type: "goal", left: 0, ot: true, score: [3, 2] }).kind, "otGoal");
  assert.equal(at({ type: "epic-save" }).kind, "epicSave");
  assert.equal(at({ type: "goal", player: "other" }), null);
  assert.equal(at({ type: "goal", my: false }), null);
  assert.equal(at({ type: "clock", left: 30 }), null);
  assert.equal(C.momentOf(null, mine), null);
});

test("scenes: the best of a match, three goals are a hat trick; old ones go, videos stay longest", () => {
  const got = C.pickMoments([{ kind: "goal" }, { kind: "goal" }, { kind: "save" }, { kind: "goal" }, { kind: "demo" }, { kind: "epicSave" }]);
  assert.deepEqual(got.map((m) => m.kind), ["hatTrick", "epicSave", "goal", "demo"]);
  assert.equal(got[0].n, 3);
  assert.deepEqual(C.pickMoments([]), []);
  assert.deepEqual(C.seriesMoments({ goals: 1, saves: 1, won: true }), []);
  assert.deepEqual(C.seriesMoments({ goals: 4, saves: 5, won: true, ot: true, title: true }).map((m) => m.kind), ["title", "otGoal"]);
  const list = Array.from({ length: 30 }, (_, i) => ({ id: i, kind: "goal", date: "2026-05-10", clip: i < 3 ? "c" + i : null })).concat({ id: 99, kind: "title", date: "2026-01-01" });
  const kept = C.keep(list, "2026-05-12");
  assert.equal(kept.length, C.MOMENTS_MAX);
  assert.ok(kept.some((m) => m.id === 0) && !kept.some((m) => m.id === 99));
});

test("posts: more followers, a better moment and a known name bring more views; each further one a day brings less", () => {
  const avg = (o, n = 400) => {
    const rand = M.rng("p" + JSON.stringify(o));
    let sum = 0;
    for (let i = 0; i < n; i++) sum += C.makePost({ id: i, platform: "tiktok", date: "2026-05-10", title: "x", followers: 10000, fame: 1, postsToday: 0, moments: [{ kind: "goal", date: "2026-05-10" }], ...o }, rand).total;
    return sum / n;
  };
  const base = avg({});
  assert.ok(avg({ followers: 200000 }) > base * 8);
  assert.ok(avg({ moments: [{ kind: "title", date: "2026-05-10" }] }) > base * 1.3);
  assert.ok(avg({ fame: 2 }) > base * 1.5);
  assert.ok(avg({ postsToday: 3 }) < base * 0.55);
  assert.ok(avg({ moments: [{ kind: "goal", date: "2026-04-22" }] }) < base);
  assert.ok(C.fame({ rating: 95, titles: 9, rlcs: true }) <= 2.21 && C.fame({ rating: 60 }) === 1 && C.fame(null) === 1);
  // the views come in over five days and add up to the whole
  const p = C.makePost({ id: 1, platform: "shorts", date: "2026-05-10", title: "x", followers: 50000, fame: 1.4, postsToday: 0, moments: [{ kind: "otGoal", date: "2026-05-10" }] }, M.rng(5));
  let followers = 0;
  for (let i = 0; i < 9; i++) followers += C.growPost(p).followers;
  assert.ok(Math.abs(p.views - p.total) <= 5 && p.gained === followers && p.likes > 0 && p.comments > 0);
  const texts = C.commentsOf(p, "en", M.rng(1), "nova");
  assert.ok(texts.length >= 3 && new Set(texts.map((c) => c.text)).size === texts.length);
  assert.ok(!texts.some((c) => c.text.includes("{") || c.text.includes("RIP")), "no opponent known, no line about one");
  for (const [k, v] of Object.entries(C.COMMENTS)) assert.ok(v.de.length === v.en.length && !v.de.join("").includes("ß"), k);
});

test("the week, milestones, deals and the load", () => {
  assert.deepEqual(C.weekGoals(500), { streams: 1, videos: 1, clips: 2 });
  const w = C.newWeek("2026-05-10", 500);
  assert.equal(C.weekDone(w), false);
  w.done = { streams: 1, videos: 1, clips: 5 };
  assert.equal(C.weekDone(w), true);
  assert.equal(C.weekPush(100, 0), 20);
  assert.equal(C.weekPush(100000, 0), 2000);
  assert.equal(C.weekPush(100000, 50), 4000, "at most twice");
  assert.deepEqual(C.reached({ twitch: 60, youtube: 999, tiktok: 0 }, []).map((m) => m.id), ["tw-affiliate"]);
  assert.deepEqual(C.reached({ twitch: 60 }, ["tw-affiliate"]), []);
  assert.deepEqual(C.nextMilestones({ twitch: 60, youtube: 2000, tiktok: 0 }, ["tw-affiliate", "yt-partner"]).map((m) => m.id), ["yt-silver", "tw-partner", "tt-fund"]);
  assert.equal(C.makeDeal({ total: 4999, brands: ["A"], today: "2026-05-10" }, Math.random), null);
  const pay = (total) => {
    const rand = M.rng(total);
    let s = 0;
    for (let i = 0; i < 200; i++) {
      const d = C.makeDeal({ id: i, total, brands: ["A", "B"], today: "2026-05-10", kept: 0 }, rand);
      assert.ok(d.pay >= 100 && d.n >= 1 && d.n <= 5 && d.days >= 14 && d.until === "2026-05-16");
      s += d.pay;
    }
    return s / 200;
  };
  assert.ok(pay(1000000) > pay(100000) * 3 && pay(10000) < 1500);
  const acts = (n) => [{ d: "2026-05-10", k: "streams", n }];
  assert.equal(C.loadLoss(acts(6), "2026-05-12").loss, 0);
  assert.equal(C.loadLoss(acts(8), "2026-05-12").loss, 0.1);
  assert.equal(C.loadLoss(acts(40), "2026-05-12").loss, C.LOAD.max);
  assert.equal(C.loadLoss(acts(40), "2026-05-18").loss, 0, "a week later it is over");
  assert.equal(C.loadLoss(null, "2026-05-12").loss, 0);
});

/** the plugin on a small career, with a stand-in for the creator hub */
function start(over = {}) {
  const main = loadMain(DIR, { language: "en" });
  const ch = { owner: null, youtube: { subs: 900, videos: 2 }, twitch: { followers: 40, streams: 1 } };
  main.services.set("creator-hub", {
    numbers: (st) => ({ owner: { kind: "player", id: st.userPlayerId, name: "Nova", followers: 6000, teamId: st.userTeamId }, youtube: { ...ch.youtube }, twitch: { ...ch.twitch } }),
    add: (st, d) => ((ch.youtube.subs += d.youtube || 0), (ch.twitch.followers += d.twitch || 0), true),
  });
  const state = main.newCareer(over);
  return { main, ch, state };
}
const nextDay = (g, n = 1) => {
  for (let i = 0; i < n; i++) {
    g.state.currentDate = C.addDays(g.state.currentDate, 1);
    g.main.emit("game:day-advanced", { state: g.state });
  }
};
const play = (g, events) => {
  g.main.emit("game:match-starting", { state: g.state });
  g.main.emit("bm:match-event", { type: "kickoff" });
  for (const e of events) g.main.emit("bm:match-event", { my: true, player: "[GEN] Nova", ...e });
  g.main.emit("bm:match-event", { type: "end", score: [3, 2] });
};

test("plugin: a match in Rocket League gives scenes, a post grows TikTok day by day, a second post of a scene is not possible", async () => {
  const g = start();
  let v = await g.main.invoke("view");
  assert.equal(v.ok, true);
  assert.deepEqual(v.moments, []);
  assert.ok(v.have.length === 0 && v.reach.tiktok > 0);
  play(g, [{ type: "goal", left: 200, score: [1, 0] }, { type: "save", left: 100 }, { type: "goal", left: 0, ot: true, score: [3, 2] }]);
  g.main.emit("bm:match-event", { type: "end", score: [3, 2] });
  v = await g.main.invoke("view");
  assert.ok(v.moments.length >= 3 && v.moments.length <= C.PER_MATCH, `${v.moments.length} scenes, the end told twice counts once`);
  assert.equal(v.moments[0].kind, "otGoal");
  const id = v.moments[0].id;
  assert.equal((await g.main.invoke("post", { platform: "nope", moments: [id] })).ok, false);
  assert.equal((await g.main.invoke("post", { platform: "tiktok", moments: [] })).ok, false);
  const before = v.reach.tiktok;
  const r = await g.main.invoke("post", { platform: "tiktok", moments: [id] });
  assert.equal(r.ok, true, r.error);
  assert.ok(r.post.views > 0 && r.title.length > 3 && !r.title.includes("{"));
  assert.equal((await g.main.invoke("post", { platform: "tiktok", moments: [id] })).ok, false, "a scene is posted once");
  nextDay(g, 6);
  v = await g.main.invoke("view");
  assert.ok(v.reach.tiktok > before && v.posts[0].views > r.post.views && v.posts[0].texts.length > 0);
  const still = v.posts[0].views;
  nextDay(g, 3);
  assert.equal((await g.main.invoke("view")).posts[0].views, still, "five days, then it is over");
});

test("scenes: a hat trick and a wall are one player's, not a whole club's", () => {
  const goal = (player, left) => ({ kind: "goal", player, left });
  assert.ok(!C.pickMoments([goal("A", 200), goal("B", 100), goal("C", 90)]).some((m) => m.kind === "hatTrick"));
  assert.equal(C.pickMoments([goal("A", 200), goal("B", 100), goal("A", 90), goal("A", 80)])[0].kind, "hatTrick");
  const save = (player) => ({ kind: "save", player });
  assert.ok(!C.pickMoments([save("A"), save("A"), save("B"), save("B")]).some((m) => m.kind === "wall"));
});

test("plugin: a won final is a scene, played in Rocket League or not, once per event", async () => {
  const g = start();
  await g.main.invoke("view");
  const club = g.state.userTeamId;
  const other = g.state.teams.find((t) => t.id !== club).id;
  g.state.events = (g.state.events || []).concat({ id: "ev1", name: "Spring Cup", stage: "playoffs" }, { id: "ev2", name: "Lost Cup", stage: "done", championId: other });
  const final = (id, over) => ({ id, date: g.state.currentDate, homeId: club, awayId: other, homeWins: 4, awayWins: 1, played: true, stage: "final", games: [], ...over });
  const titles = async () => (await g.main.invoke("view")).moments.filter((m) => m.kind === "title").map((m) => m.event);
  // in Rocket League: the match is seen there, the title comes with the finished series
  const f = final(9001, { eventId: "ev1", played: false });
  g.state.fixtures = (g.state.fixtures || []).concat(f);
  g.state.pendingMatch = f.id;
  play(g, [{ type: "save", left: 100 }]);
  g.state.pendingMatch = null;
  assert.deepEqual(await titles(), []);
  f.played = true;
  nextDay(g);
  assert.deepEqual(await titles(), ["Spring Cup"]);
  nextDay(g);
  g.state.fixtures.push(final(9002, { eventId: "ev1" }), final(9003, { eventId: "ev2" }), final(9004, { eventId: null, stage: "group" }), final(9005, { eventId: null, homeWins: 1, awayWins: 4 }));
  nextDay(g);
  assert.deepEqual(await titles(), ["Spring Cup"], "once per event; not one somebody else won, not a group match, not a lost final");
});

test("plugin: the game's word that a match is over comes as it starts; its scenes stay", async () => {
  const g = start();
  await g.main.invoke("view");
  g.main.ctx.game.matchRunning = () => true;
  g.main.emit("game:match-starting", { state: g.state });
  g.main.emit("bm:match-event", { type: "kickoff" });
  g.main.emit("bm:match-event", { type: "goal", my: true, player: "Nova", left: 200, score: [1, 0] });
  g.main.emit("game:match-finished", { state: g.state, ok: true });
  g.main.emit("bm:match-event", { type: "end", score: [1, 0] });
  assert.ok((await g.main.invoke("view")).moments.some((m) => m.kind === "goal"));
});

test("plugin: a clip goes to the scene of its own second, a match outside the hub makes no scenes", async () => {
  const g = start();
  await g.main.invoke("view");
  let clips = [{ id: "old", from: 0, to: 0 }];
  g.main.services.set("clips", { at: (ms) => clips.find((c) => ms >= c.from && ms <= c.to) || null });
  play(g, [{ type: "save", left: 100, at: 5000 }]);
  // the next match runs, its save is a clip already
  clips = [{ id: "two", from: 90000, to: 99000 }];
  g.main.emit("clips:saved", { id: "two", kinds: ["save"], at: 95000 });
  assert.equal((await g.main.invoke("view")).moments[0].clip || null, null, "not on the scene of the match before");
  clips = [{ id: "one", from: 1000, to: 9000 }];
  g.main.emit("clips:saved", { id: "one", kinds: ["save"], at: 5000 });
  const v = await g.main.invoke("view");
  assert.equal(v.moments[0].clip, "one");
  // a match opened in Rocket League itself: nobody announced it
  g.state.pendingMatch = null;
  g.main.emit("bm:match-event", { type: "kickoff" });
  g.main.emit("bm:match-event", { type: "goal", my: true, player: "Nova", left: 100, score: [1, 0] });
  g.main.emit("bm:match-event", { type: "end", score: [1, 0] });
  assert.equal((await g.main.invoke("view")).moments.length, v.moments.length);
});

test("plugin: a montage needs three scenes, Y writes a post, the week's goals push every channel", async () => {
  const g = start();
  await g.main.invoke("view");
  nextDay(g);
  play(g, [{ type: "goal", left: 200, score: [1, 0] }, { type: "epic-save" }, { type: "demo" }, { type: "goal", left: 20, score: [2, 1] }]);
  let v = await g.main.invoke("view");
  const ids = v.moments.map((m) => m.id);
  assert.equal((await g.main.invoke("post", { platform: "montage", moments: ids.slice(0, 2) })).ok, false);
  assert.equal((await g.main.invoke("post", { platform: "montage", moments: ids.slice(0, 3) })).ok, true);
  v = await g.main.invoke("view");
  assert.equal(v.week.done.videos, 1, "a montage is a video");
  assert.equal(v.moments.length, ids.length - 3);
  play(g, [{ type: "goal", left: 200, score: [1, 0] }, { type: "save" }]);
  v = await g.main.invoke("view");
  const posts = g.main.records ? g.main.records.posts : null;
  assert.equal((await g.main.invoke("post", { platform: "y", moments: [v.moments[0].id] })).ok, true);
  assert.equal((await g.main.invoke("post", { platform: "shorts", moments: [v.moments[1].id] })).ok, true);
  assert.ok(!posts || posts.length >= 1);
  const yt = g.ch.youtube.subs;
  g.ch.twitch.streams += 1; // a stream on the creator hub's page
  v = await g.main.invoke("view");
  assert.equal(v.week.paid, true);
  assert.equal(v.week.streak, 1);
  assert.ok(g.ch.youtube.subs >= yt + 20);
  await g.main.invoke("view");
  assert.equal((await g.main.invoke("view")).week.streak, 1, "once a week");
  nextDay(g, 7);
  v = await g.main.invoke("view");
  assert.equal(v.week.paid, false);
  assert.equal(v.week.streak, 1);
  nextDay(g, 8);
  assert.equal((await g.main.invoke("view")).week.streak, 0, "a week without the goals ends the run");
});

test("plugin: a milestone once, a deal kept is paid, a broken one is not; no creator hub, no page", async () => {
  const g = start();
  await g.main.invoke("view");
  g.ch.youtube.subs = 1200;
  nextDay(g);
  let v = await g.main.invoke("view");
  assert.ok(v.have.some((m) => m.id === "yt-partner"));
  let guard = 0;
  while (!v.deals.length && guard++ < 60) nextDay(g), (v = await g.main.invoke("view"));
  const d = v.deals[0];
  assert.equal(d.status, "offer");
  assert.equal((await g.main.invoke("deal", { id: d.id, yes: true })).ok, true);
  assert.equal((await g.main.invoke("deal", { id: d.id, yes: true })).ok, false, "agreed once");
  if (d.task === "streams") g.ch.twitch.streams += d.n;
  else if (d.task === "videos") g.ch.youtube.videos += d.n;
  else
    for (let i = 0; i < d.n; i++) {
      play(g, [{ type: "goal", left: 200, score: [1, 0] }]);
      const m = (await g.main.invoke("view")).moments[0];
      await g.main.invoke("post", { platform: "tiktok", moments: [m.id] });
    }
  v = await g.main.invoke("view");
  assert.ok(!v.deals.some((x) => x.id === d.id), "kept and paid");
  guard = 0;
  while (!v.deals.some((x) => x.status === "offer") && guard++ < 60) nextDay(g), (v = await g.main.invoke("view"));
  const e = v.deals.find((x) => x.status === "offer");
  await g.main.invoke("deal", { id: e.id, yes: true });
  nextDay(g, e.days + 1);
  v = await g.main.invoke("view");
  assert.ok(!v.deals.some((x) => x.id === e.id && x.status === "open"));

  const alone = loadMain(DIR, { language: "en" });
  alone.newCareer();
  assert.deepEqual(await alone.invoke("view"), { ok: false });
  alone.emit("bm:match-event", { type: "goal", my: true, player: "Nova" });
});

test("window: the page draws scenes, posts, the week and deals; a scene is chosen and posted", async () => {
  const g = start();
  await g.main.invoke("view");
  nextDay(g);
  play(g, [{ type: "goal", left: 200, score: [1, 0] }, { type: "epic-save" }, { type: "demo" }]);
  const win = loadWindow(DIR, { snapshot: { moments: 3, offers: 0 }, invoke: (name, p) => g.main.invoke(name, p), language: "en" });
  try {
    win.render("creator-career.main");
    await new Promise((r) => setTimeout(r, 20));
    let page = win.render("creator-career.main");
    assert.ok(text(page).includes("Epic save") && text(page).includes("This week"), text(page).slice(0, 400));
    assert.ok(!/undefined|NaN|\{\w+\}/.test(text(page)), text(page));
    win.click(byKey(page, "cc/m/")[0]);
    page = win.render("creator-career.main");
    win.click(byKey(page, "cc/tiktok")[0]);
    await new Promise((r) => setTimeout(r, 30));
    page = win.render("creator-career.main");
    assert.equal((await g.main.invoke("view")).posts.length, 1);
    win.click(byKey(page, "cc/p/")[0]);
    page = win.render("creator-career.main");
    assert.ok(/likes/.test(text(page)));
  } finally {
    win.restore();
  }
});

test("plugin: nobody is said to have played who did not: ranked, 6Mans and road cups", async () => {
  const g = start();
  const mine = g.state.userTeamId;
  const other = g.state.teams.find((t) => t.id !== mine);
  g.state.fixtures = g.state.fixtures || [];
  const last = async (/** @type {any} */ f) => {
    const id = 9000 + g.state.fixtures.length;
    g.state.fixtures.push({ id, homeId: mine, awayId: other.id, date: g.state.currentDate, ...f });
    g.state.pendingMatch = id;
    play(g, [{ type: "goal", left: 200, score: [1, 0] }]);
    g.state.pendingMatch = null;
    const m = (await g.main.invoke("view")).moments;
    return m.reduce((a, b) => (b.id > a.id ? b : a));
  };
  assert.equal((await last({})).opp, other.name);
  assert.equal((await last({ rlcRanked: { mode: 2 } })).opp, null);
  assert.equal((await last({ rlcSixMans: {} })).opp, null);
  const cup = await last({ rlcRoadCup: { oppTeam: "Garage Kings", eventTitle: "City Cup" } });
  assert.deepEqual([cup.opp, cup.event], ["Garage Kings", "City Cup"]);
});

test("the weekly push gets smaller with the size of a channel: weeks alone make no billions", () => {
  assert.equal(C.weekPush(100000, 0), 2000);
  assert.ok(C.weekPush(1000000, 0) < 4000 && C.weekPush(1000000, 0) > C.weekPush(100000, 0));
  let n = 100000;
  for (let i = 0; i < 520; i++) n += C.weekPush(n, i);
  assert.ok(n < 6000000, `ten years: ${n}`);
});

test("plugin: only a stream with a game counts; ignored offers stop writing mails; the load says so once", async () => {
  const g = start();
  g.ch.twitch.played = 0;
  await g.main.invoke("view");
  g.ch.twitch.streams += 3;
  assert.equal((await g.main.invoke("view")).week.done.streams, 0);
  g.ch.twitch.played += 1;
  assert.equal((await g.main.invoke("view")).week.done.streams, 1);
  const mails = (/** @type {RegExp} */ re) => g.main.career.mail.filter((/** @type {any} */ m) => re.test(m.title)).length;
  g.ch.youtube.videos += 9;
  nextDay(g, 3);
  assert.equal(mails(/less training/), 1);
  nextDay(g, 200);
  assert.equal(mails(/A request from/), 3, "three without an answer, then only the page");
});

test("plugin: a scene is the user's when Rocket League says so, whatever the name in the game is", async () => {
  const g = start();
  await g.main.invoke("view");
  play(g, [{ type: "goal", left: 200, score: [1, 0], player: "SomeEpicName", you: true }, { type: "epic-save", player: "a mate", you: false }]);
  assert.deepEqual((await g.main.invoke("view")).moments.map((m) => m.kind), ["goal"]);
});

test("plugin: a cup won in a career together: a friend's hub knows it from the world's finished cups (issue 155)", async () => {
  const g = start();
  let role = "member";
  g.main.services.set("together", { role: () => role });
  g.main.services.set("tournaments", { finished: () => [{ id: 7, placings: [{ teamId: g.state.userTeamId, place: 1 }] }, { id: 8, placings: [{ teamId: 2, place: 1 }] }] });
  const cup = (id, event) => ({ id, homeId: g.state.userTeamId, awayId: 2, date: C.addDays(g.state.currentDate, 1), played: true, homeWins: 3, awayWins: 0, games: [], rlcEvent: { owner: "tournaments", name: "Cup " + event, event, stage: "final" } });
  g.state.fixtures = [cup(71, 7), cup(81, 8)];
  nextDay(g);
  assert.deepEqual((await g.main.invoke("view")).moments.filter((m) => m.kind === "title").map((m) => m.event), ["Cup 7"]);
  // in a career of one's own the memory says it, as before
  role = null;
  g.state.fixtures = [cup(72, 7)];
  g.state.fixtures[0].rlcEvent.event = 9;
  nextDay(g);
  assert.equal((await g.main.invoke("view")).moments.filter((m) => m.kind === "title").length, 1);
});
