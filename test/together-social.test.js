"use strict";
// Issue 155: the second player of a shared career runs their own Y, YouTube, Twitch and creator career
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { hubs, FRIEND } = require("./fixtures/together-hubs");

const SOCIAL = ["career-ui", "social", "y-social", "creator-hub", "creator-career"];
const ok = (r, what) => (assert.equal(r && r.ok, true, `${what}: ${JSON.stringify(r)}`), r);

test("a friend posts, uploads, streams and takes a deal in the shared career; days pass, nothing is lost and nothing is the host's", async () => {
  const g = await hubs({ plugins: SOCIAL });
  try {
    assert.deepEqual(g.bad, []);
    const y0 = g.me().followers;
    ok(await g.ask("y-social", "compose.post", { kind: "mood", tone: "nett", text: "first day here" }), "a post on Y");
    ok(await g.ask("creator-hub", "yt.upload", { title: "My first week", preset: "custom", category: "vlog" }), "a video");
    ok(await g.ask("creator-hub", "tw.live", { title: "road with a friend" }), "a stream");
    ok(await g.ask("creator-hub", "tw.end", {}), "its end");
    const cc = () => g.mine.rlcCore.plugins["creator-career"].data;
    const ch = () => g.mine.rlcCore.plugins["creator-hub"].data.ch;
    ok(await g.ask("creator-career", "view"), "the creator career");
    cc().moments.push({ id: 900, kind: "goal", date: g.mine.currentDate });
    ok(await g.ask("creator-career", "post", { platform: "tiktok", moments: [900] }), "a clip");
    cc().deals = [{ id: 901, brand: "Volt", task: "videos", n: 1, days: 14, pay: 700, status: "offer", until: "2026-02-20" }];
    ok(await g.ask("creator-career", "deal", { id: 901, yes: true }), "a deal");
    assert.ok(g.me().followers > y0);
    await g.day();
    ok(await g.ask("creator-hub", "yt.upload", { title: "Another one", preset: "custom", category: "vlog" }), "a video on the next day");
    for (let i = 0; i < 13; i++) await g.day();
    await g.say();

    assert.equal(g.mine.currentDate, g.world.currentDate);
    assert.equal(ch().owner, `player:${FRIEND}`);
    assert.equal(ch().youtube.videos.length, 2);
    assert.ok(ch().youtube.videos[0].views > 0);
    assert.equal(ch().twitch.count, 1);
    assert.equal(cc().posts.length, 1);
    assert.equal(cc().deals.find((d) => d.id === 901).status, "kept");
    assert.ok(g.mine.wallet.balance >= 700, "the brand paid into the friend's own wallet: " + g.mine.wallet.balance);
    assert.ok(g.mine.inbox.some((m) => /YouTube/.test(m.title)), "the payout of the 1st");
    assert.ok(g.mine.social.posts.some((p) => p.mine && /first day here/.test(p.text)));
    // the host knows the audience, and has none of the rest
    assert.equal(g.there().followers, g.me().followers);
    assert.equal(g.world.wallet.balance, 500);
    assert.deepEqual(g.world.social.posts, []);
    assert.deepEqual(Object.keys(g.world.rlcCore.plugins), []);
    // and what the host's own hub has never reaches the friend
    g.world.rlcCore.plugins["creator-hub"] = { v: 1, data: { ch: { owner: "player:1" } } };
    g.world.social.posts.push({ id: 1, text: "the host's own" });
    await g.day();
    assert.equal(ch().owner, `player:${FRIEND}`);
    assert.ok(!g.mine.social.posts.some((p) => p.text === "the host's own"));
    assert.deepEqual(g.errors(), []);
  } finally {
    g.stop();
  }
});

test("a match the host's hub played: Y talks about it on the friend's hub too, and their followers grow once", async () => {
  const g = await hubs({ plugins: SOCIAL });
  try {
    await g.say();
    const was = g.me().followers;
    await g.day(() => g.played({ id: 601, homeId: 10, awayId: 20 }));
    const about = g.mine.social.posts.filter((p) => p.targetId === FRIEND && p.mention);
    assert.ok(about.length >= 1, "somebody of the other side has a word for the friend");
    assert.ok(g.mine.social.posts.some((p) => p.authorId === 1), "the feed of the match, as the host has it");
    assert.ok(!g.mine.social.posts.some((p) => p.authorId === FRIEND), "nobody posts in the friend's name");
    assert.equal(g.me().followers, was + 200, "a win brings followers");
    assert.ok(g.kernel.career.score("fans", FRIEND) > 0);
    // the others' numbers are the world's
    for (const id of [1, 7, 21]) assert.equal(g.mine.players.find((p) => p.id === id).followers, g.world.players.find((p) => p.id === id).followers);
    assert.equal(g.mine.news.length, g.world.news.length);
    await g.say();
    assert.equal(g.there().followers, was + 200, "and the host has the same number");
    const lines = () => g.mine.social.posts.filter((p) => p.ctx).length;
    const n = lines();
    await g.bring();
    assert.equal(g.me().followers, was + 200);
    assert.equal(lines(), n, "not told twice");
    assert.deepEqual(g.errors(), []);
  } finally {
    g.stop();
  }
});

test("an event the friend's club won on the host's hub: the scene writes to the friend, the fans like it, once", async () => {
  const g = await hubs({ plugins: SOCIAL });
  try {
    const fans = () => g.kernel.career.score("fans", FRIEND);
    await g.day();
    const was = fans();
    const posts = () => g.mine.social.posts.filter((p) => p.targetId === FRIEND && /Open 2/.test(p.text + (p.textEn || ""))).length;
    await g.day((w) => g.league("finishEvent(__v[0], __v[0].events[0], 10)", [w]));
    assert.equal(g.mine.events[0].championId, 10);
    assert.ok(fans() >= was + 5, `the fans: ${was} -> ${fans()}`);
    assert.ok(g.mine.social.posts.some((p) => p.targetId === FRIEND), "somebody of the scene has a word about it");
    const n = posts();
    const liked = fans();
    await g.day();
    assert.ok(posts() === n && fans() <= liked, "told once");
    assert.deepEqual(g.errors(), []);
  } finally {
    g.stop();
  }
});

test("matches of others: the friend's feed has them as the host's does, the old ones of a long absence stay away", async () => {
  const g = await hubs({ plugins: ["y-social"] });
  try {
    const was = g.me().followers;
    await g.day(() => g.played({ id: 611, homeId: 20, awayId: 30 }));
    assert.ok(g.mine.social.posts.some((p) => p.authorId === 21 && p.date === g.world.currentDate));
    assert.equal(g.me().followers, was, "nothing for the friend in it");
    g.mine.social.posts = [];
    g.world.currentDate = "2026-03-20";
    g.played({ id: 612, homeId: 20, awayId: 30, date: "2026-02-01" });
    g.played({ id: 613, homeId: 30, awayId: 20, date: "2026-03-19" });
    await g.bring();
    const days = new Set(g.mine.social.posts.filter((p) => p.ctx).map((p) => p.date));
    assert.deepEqual([...days], ["2026-03-19"]);
    assert.equal(g.mine.currentDate, "2026-03-20");
    assert.deepEqual(g.errors(), []);
  } finally {
    g.stop();
  }
});

test("live on Twitch in a match the host started: the friend's chat follows it, each game counts once when the result comes with the world", async () => {
  const g = await hubs({ plugins: SOCIAL });
  try {
    ok(await g.ask("creator-hub", "tw.live", { title: "match day" }), "live");
    for (let i = 0; i < 2; i++) {
      g.kernel.events.emit("bm:stream-score", { guest: true, start: true, my: 0, their: 0 });
      for (let n = 1; n <= 4; n++) g.kernel.events.emit("bm:stream-score", { guest: true, my: n, their: 0 });
      g.kernel.events.emit("bm:stream-score", { guest: true, my: 4, their: 1 });
      g.kernel.events.emit("bm:stream-score", { guest: true, my: 4, their: 1, ended: true });
    }
    g.played({ id: 621, homeId: 10, awayId: 20 });
    await g.bring();
    const r = ok(await g.ask("creator-hub", "tw.end", {}), "the end");
    assert.deepEqual([r.summary.games, r.summary.wins], [2, 2]);
    // the scenes of it: from the friend's own numbers
    await g.day();
    const scenes = (await g.ask("creator-career", "view")).moments;
    assert.ok(scenes.some((m) => m.opp === "Club 20"), JSON.stringify(scenes));
    assert.deepEqual(g.errors(), []);
  } finally {
    g.stop();
  }
});

test("only in the party: the friend's own path says where a life of their own is, with channels of their own", async () => {
  const path = require("path");
  const { loadWindow, text } = require("../sdk/testing");
  const { setTimeout: later, setInterval: every } = globalThis;
  // the window's timers must not outlive the test
  globalThis.setInterval = (f, ms) => { const t = every(f, ms); t.unref(); return t; };
  const mate = { id: "h", name: "Hosty", online: true, theirParty: true, path: { date: "2026-01-20", player: { name: "Ale", rating: 70, potential: 80, age: 20, form: 0, morale: 70, season: {} }, team: { name: "Club 10", mates: [] }, last: [] } };
  const win = loadWindow(path.join(__dirname, "..", "core", "plugins", "coop"), { language: "en", invoke: () => ({ inCareer: true, mates: [mate], hosted: [], joined: [], invites: [], clubs: [] }) });
  const hint = "with your own channels on Y, YouTube and Twitch, is in the main menu: Career with Hosty";
  const draw = async () => {
    win.render("coop.side");
    await new Promise((r) => later(r, 30));
    return text(win.render("coop.side"));
  };
  try {
    const careers = [{ id: "h", old: false }];
    globalThis.RLC = { together: null };
    globalThis.RLC.together = { v: { on: true, role: "host", careers } };
    const page = await draw();
    assert.ok(page.includes("Hosty's career"), page.slice(0, 400));
    assert.ok(page.includes(hint), page.slice(0, 900));
    globalThis.RLC.together.v.careers = [{ id: "h", old: true }];
    assert.ok(!(await draw()).includes(hint), "not for a friend whose version cannot do it");
    delete globalThis.RLC.together;
    assert.ok(!(await draw()).includes(hint), "not without the full menu");
  } finally {
    globalThis.setInterval = every;
    delete globalThis.RLC;
    win.restore();
  }
});
