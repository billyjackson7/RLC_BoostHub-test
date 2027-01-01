"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const D = require("./fixtures/social-duo");
const FEED = require("../core/plugins/together/feed");
const M = require("../core/plugins/creator-hub/model");

/** @param {string} name @param {any} o @param {(d: any) => Promise<void>} run */
const duo = (name, o, run) =>
  test(name, { timeout: 90000 }, async () => {
    const d = await D.start(o);
    try {
      await run(d);
      // (the made-up game has no window and no calendar button)
      const bad = [...d.host.errors(), ...d.friend.errors()].filter((l) => !/game part not found/.test(l));
      assert.deepEqual(bad, []);
    } finally {
      await d.stop();
    }
  });
const say = (d, hub, text) => d.act(hub, "y-social", "compose.post", { kind: "mood", tone: "cool", text });
const texts = (d, hub, by) => d.posts(hub, by).map((p) => p.text);
const row = async (d, hub, id) => (await d.act(hub, "creator-hub", "view", { limit: 50 })).ranking.players.rows.find((r) => r.id === id);
const stored = (hub, id) => JSON.stringify(hub.state().rlcCore.plugins[id] || null);

duo("a post of one is in the other's feed, once, under the name this world knows", {}, async (d) => {
  assert.equal((await say(d, d.host, "hello from the host")).ok, true);
  assert.equal((await say(d, d.friend, "hello from the friend")).ok, true);
  await d.until(() => texts(d, d.host, d.FRIEND).length && texts(d, d.friend, d.HOST).length, "both posts");
  const p = d.posts(d.host, d.FRIEND)[0];
  assert.deepEqual([p.text, p.name, p.handle, p.club, !!p.mine], ["hello from the friend", "Ale", "ale", "GHT", false]);
  assert.equal(p.targetId, undefined, "it is not meant for the host");
  assert.deepEqual([p.views, p.likes], [150, 8], "the numbers it grows to, not the zeros it starts with");
  await d.wait(300);
  assert.deepEqual([d.posts(d.host).length, d.posts(d.friend).length], [2, 2]);
  // the same message again changes nothing
  const again = d.line.told.find(([, type]) => type === "s:post");
  d.friend.kernel.events.emit("coop:message", { id: "h1", type: "s:post", body: again[2] });
  assert.equal(d.posts(d.friend).length, 2);
});

duo("a post that names the other can be answered, and the answer comes back under it", {}, async (d) => {
  await say(d, d.host, "good luck tomorrow @ale");
  await d.until(() => d.posts(d.friend, d.HOST).length, "the post");
  const got = d.posts(d.friend, d.HOST)[0];
  assert.deepEqual([got.targetId, got.mention, got.seen], [d.FRIEND, true, false]);
  const r = d.friend.run("replyToPost(state, __v, 'you too', 'respect')", got.id);
  assert.equal(r.ok, true);
  await d.until(() => d.posts(d.host, d.FRIEND).length, "the answer");
  const back = d.posts(d.host, d.FRIEND)[0];
  const mine = d.posts(d.host, d.HOST)[0];
  assert.deepEqual([back.text, back.replyTo, back.targetId, back.mention], ["@ikwy you too", mine.id, d.HOST, true]);
});

duo("the game does not write in the name of somebody real, also not their answers", {}, async (d) => {
  await d.match(5000);
  await d.same();
  assert.deepEqual(texts(d, d.host, d.FRIEND), []);
  assert.deepEqual(texts(d, d.friend, d.HOST), []);
  assert.ok(texts(d, d.host, 42).length, "their team mate is still the game's");
  d.host.run("playerPost(state, null, playerById(state, 41), 'made up')");
  d.host.run("pushPost(state, null, { kind: 'player', authorId: 41, name: 'Ale', text: 'made up' })");
  assert.deepEqual(texts(d, d.host, d.FRIEND), []);
});

duo("a match both played: each their own followers, stream and moments, once", {}, async (d) => {
  for (const hub of [d.host, d.friend]) assert.equal((await d.act(hub, "creator-hub", "tw.live", { title: "live" })).ok, true);
  await d.match(5000);
  await d.same();
  await d.until(() => d.player(d.friend, d.FRIEND).followers === 5500, "the friend's followers");
  assert.ok(texts(d, d.friend, 60).length, "the scene talks about it on the friend's hub too");
  // the club's matches reach the stream a few seconds later
  await d.until(async () => ((await d.act(d.friend, "creator-hub", "view", {})).twitch.live || {}).games === 2, "the stream", 12000);
  await d.day();
  await d.day();
  assert.deepEqual([d.player(d.host, d.HOST).followers, d.player(d.host, d.FRIEND).followers], [8500, 5500]);
  assert.deepEqual([d.player(d.friend, d.HOST).followers, d.player(d.friend, d.FRIEND).followers], [8500, 5500]);
  for (const hub of [d.host, d.friend]) {
    const last = (await d.act(hub, "creator-hub", "view", {})).twitch.last;
    assert.deepEqual(last.map((x) => [x.games, x.wins]), [[2, 2]]);
  }
  const cc = await d.act(d.friend, "creator-career", "view");
  assert.equal(cc.name, "Ale");
  assert.ok(cc.moments.length <= 2 && new Set(cc.moments.map((m) => m.id)).size === cc.moments.length);
});

duo("both stand in both rankings with the channels they really have", {}, async (d) => {
  await d.until(async () => (await row(d, d.host, d.FRIEND)).reach.youtube === (await row(d, d.friend, d.FRIEND)).reach.youtube, "the friend's channels", 15000);
  await d.until(async () => (await row(d, d.friend, d.HOST)).reach.youtube === (await row(d, d.host, d.HOST)).reach.youtube, "the host's channels", 15000);
  assert.notEqual((await row(d, d.host, d.FRIEND)).reach.youtube, M.playerReach(d.player(d.host, d.FRIEND)).youtube);
});

duo("what the friend does on their channels leaves the host's alone, and the other way round", {}, async (d) => {
  const was = [stored(d.host, "creator-career"), JSON.stringify(d.host.state().wallet), d.player(d.host, d.HOST).followers];
  const videos = async (hub) => (await d.act(hub, "creator-hub", "view", {})).youtube.videos.length;
  const before = await videos(d.host);
  assert.equal((await d.act(d.friend, "creator-hub", "yt.upload", { preset: "custom", title: "my day", cat: "vlog" })).ok, true);
  assert.equal((await d.act(d.friend, "creator-hub", "tw.live", { title: "mine" })).ok, true);
  await d.wait(300);
  const v = await d.act(d.host, "creator-hub", "view", {});
  assert.equal(v.youtube.videos.length, before);
  assert.ok(!v.twitch.live);
  assert.deepEqual([stored(d.host, "creator-career"), JSON.stringify(d.host.state().wallet), d.player(d.host, d.HOST).followers], was);
});

duo("a post written while the other is away arrives later, at its date", {}, async (d) => {
  d.line.on = false;
  await say(d, d.friend, "written alone");
  await d.wait(100);
  assert.equal(d.posts(d.host, d.FRIEND).length, 0);
  d.line.on = true;
  await d.until(() => d.posts(d.host, d.FRIEND).length, "the post", 30000);
  await d.until(() => !d.friend.state().rlcCore.plugins.together.data.feed.out.length, "the word that it arrived");
  assert.deepEqual(texts(d, d.host, d.FRIEND), ["written alone"]);
});

duo("a cup that ends on the host's hub is told on the friend's once", {}, async (d) => {
  const heard = [];
  d.friend.kernel.events.on("together:event-over", (e) => heard.push(e.event.id));
  d.host.state().events[0].championId = 10;
  await d.match(5000);
  await d.until(() => heard.length, "the cup");
  await d.day();
  assert.deepEqual(heard, [1001]);
});

duo("going on alone keeps the friend's accounts, and the others are the game's again", {}, async (d) => {
  await say(d, d.friend, "mine to keep");
  assert.equal((await d.act(d.friend, "creator-hub", "yt.upload", { preset: "custom", title: "kept", cat: "vlog" })).ok, true);
  await d.match(5000);
  await d.until(() => d.player(d.friend, d.FRIEND).followers === 5500, "the match");
  const r = await d.act(d.friend, "together", "alone");
  assert.equal(r.ok, true);
  const save = Object.values(d.friend.sandbox.saves).map((x) => JSON.parse(x)).find((x) => x.name.includes("(on my own)"));
  d.friend.sandbox.state = save.state;
  d.open(d.friend);
  assert.ok(texts(d, d.friend, d.FRIEND).includes("mine to keep"));
  assert.equal(d.player(d.friend, d.FRIEND).followers, 5500);
  assert.match(stored(d.friend, "creator-hub"), /"title":"kept"/);
  d.friend.run("playerPost(state, null, playerById(state, 3), 'the game again')");
  assert.deepEqual(texts(d, d.friend, d.HOST), ["the game again"]);
});

for (const old of ["friend", "host"])
  duo(`the ${old} has a version from before: nothing travels, and the game writes for them as it did`, { old }, async (d) => {
    await say(d, d.host, "hello @ale");
    await say(d, d.friend, "hello @ikwy");
    await d.match(5000);
    await d.same();
    assert.deepEqual(texts(d, d.host, d.FRIEND), ["game line"]);
    assert.ok(!texts(d, d.friend, d.HOST).includes("hello @ale"));
    const mine = d.player(d.host, d.FRIEND);
    assert.deepEqual((await row(d, d.host, d.FRIEND)).reach, M.playerReach(mine));
  });

duo("switched off: their posts stay out of my feed and the game writes for them; mine still reach them", { settings: { host: { together: { friendsOnY: false } } } }, async (d) => {
  await say(d, d.friend, "you do not see this");
  await say(d, d.host, "but you see this");
  await d.until(() => d.posts(d.friend, d.HOST).length, "the host's post");
  await d.match(5000);
  assert.deepEqual(texts(d, d.host, d.FRIEND), ["game line"]);
});

test("feed: a message is cleaned, and says nothing about who wrote it", () => {
  const x = FEED.read({ id: "41-7-a", text: "  hi\u202e\n there ", date: "yesterday", n: [5, -3, "x"], name: "somebody else", l: "de", o: "" });
  assert.deepEqual(x, { id: "41-7-a", text: "hi there", date: "", n: [5, 0, 0, 0] });
  assert.equal(FEED.read({ id: "1", text: " " }), null);
  assert.equal(FEED.read(null), null);
  assert.equal([...FEED.read({ id: "1", text: "a".repeat(999) }).text].length, FEED.MAX_TEXT);
});

test("feed: names, ages and places", () => {
  assert.equal(FEED.tags("gg @Ale!", "ale"), true);
  assert.equal(FEED.tags("gg @alex", "ale"), false);
  assert.equal(FEED.old({ date: "2026-01-01" }, "2026-01-15"), false);
  assert.equal(FEED.old({ date: "2026-01-01" }, "2026-01-16"), true);
  const late = { date: "2026-01-02" };
  const list = [late, { date: "2026-01-04" }, { date: "2026-01-02", old: 1 }, { date: "2026-01-01" }];
  FEED.place(list, late);
  assert.deepEqual(list.map((p) => p.date), ["2026-01-04", "2026-01-02", "2026-01-02", "2026-01-01"]);
  assert.equal(list.indexOf(late), 1);
});

test("feed: channels nobody counts any more grow with the followers", () => {
  const b = {};
  assert.equal(FEED.note(b, 41, { youtube: 100, twitch: 50 }, 1000), true);
  assert.equal(FEED.note(b, 41, { youtube: 100, twitch: 50 }, 1200), false, "nothing new: no message to anybody");
  assert.deepEqual(FEED.reach(b.reach[41], 2000), { youtube: 100, twitch: 50 });
  FEED.leave(b, () => false);
  assert.deepEqual(FEED.reach(b.reach[41], 2000), { youtube: 200, twitch: 100 });
  assert.equal(FEED.note(b, 41, { youtube: 100, twitch: 50 }, 1000), true, "they are back");
  assert.equal(b.reach[41].gone, undefined);
});
