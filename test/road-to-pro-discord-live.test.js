"use strict";
// The Discord of Road to Pro as a living server: more than forty thousand people with a fast search, who writes and how
// often, days nobody was there, talks that end by themselves, #lft, the pause, and that none of it makes a save bigger.

const test = require("node:test");
const assert = require("node:assert/strict");
const Lab = require("./fixtures/road-lab");
const { byKey, text } = require("../sdk/testing/fake-dom");
const { open } = require("./fixtures/road-window");
const road = (n) => require("../core/plugins/road-to-pro/" + n);
const Crowd = road("crowd"), Flow = road("discord-flow"), Talks = road("discord-dialogues"), Lft = road("discord-lft"), Discord = road("discord"), Ranks = road("ranks");

const KEY = "2026-10-01:nova";
const pros = [...Array(311)].map((_, i) => ({ id: "p:" + i, name: "pro_" + i, pro: true, mmr: 2200 - i, mmr2: 2200 - i, region: i % 2 ? "eu" : "na", club: "Club " + (i % 90) }));
const known = [...Array(4900)].map((_, i) => ({ id: "k:" + i, name: "known_" + i, mmr: Math.round(2050 - i * 0.24), mmr2: Math.round(2050 - i * 0.24), region: "eu" }));
const world = (o = {}) => Flow.world({ key: KEY, pace: "normal", day: "2026-10-20", region: "EU", name: "nova", mmr: 1450, members: [...pros, ...known], events: [], servers: { "rlcs:general": [...pros, ...known.filter((m) => m.mmr >= 1750)] }, ...o });
const days = (w, channel, n) => [...Array(n)].flatMap((_, i) => Flow.dayOf(w, channel, Flow.isoOf(Flow.dayNo("2026-10-01") + i)));
const average = (list) => list.reduce((a, b) => a + b, 0) / list.length;

// ------------------------------------------------------------------ the people

test("Living Discord • more than 40,000 members, a pyramid of ranks, always the same people", () => {
  const c = Crowd.of(KEY), total = c.size + pros.length + known.length;
  assert.ok(total > 40000, String(total));
  const [ssl, gc, champ, dia] = c.groups.map((g) => g.size);
  assert.ok(champ > gc && dia > gc && gc > 8 * ssl, [ssl, gc, champ, dia].join());
  for (const g of c.groups) {
    for (const i of [g.from, g.from + 1, g.to - 1]) assert.ok(c.mmrAt(i) >= g.lo && c.mmrAt(i) <= g.hi, `${g.id} ${c.mmrAt(i)}`);
    assert.equal(Crowd.groupIdOf(c.member(g.from)), g.id);
  }
  const names = new Map();
  for (let i = 0; i < c.size; i++) names.set(c.name(i).toLowerCase(), (names.get(c.name(i).toLowerCase()) || 0) + 1);
  assert.ok(c.size - names.size <= 5, `${c.size - names.size} names twice`);
  assert.ok(![...names.keys()].some((n) => Crowd.RUDE.test(n) || n.length > 16 || n.length < 3));
  const was = c.member(20000);
  Crowd.of("somebody else");
  assert.deepEqual(Crowd.of(KEY).member(20000), was);
  assert.notEqual(Crowd.of("2026-10-02:nova").member(20000).name, was.name);
});

test("Living Discord • the search finds anybody in less than 15 ms and shows fifty at most", () => {
  const c = Crowd.of(KEY);
  c.find("warm up");
  for (let i = 0; i < c.size; i += 1931) {
    const m = c.member(i), found = c.search(m.name.toUpperCase());
    assert.ok(found.some((x) => x.name === m.name), m.name);
    assert.equal(c.find(m.name).name.toLowerCase(), m.name.toLowerCase());
  }
  for (const q of ["a", "zo", "nova", "leo0", "nobody_has_this", "ix"]) {
    const list = c.search(q);
    assert.ok(list.length <= 50);
    // the best of several tries: a busy PC is no slow search
    const took = Math.min(...[...Array(8)].map(() => { const t = performance.now(); c.search(q); return performance.now() - t; }));
    assert.ok(took < 15, `${q}: ${took.toFixed(1)} ms`);
  }
  assert.ok(c.search("zo")[0].name.toLowerCase().startsWith("zo"), "names that begin with it come first");
});

// ------------------------------------------------------------------ who writes

test("Living Discord • of a thousand posts on the big server most are Diamond to GC2, and pros are rare", () => {
  const posts = days(world(), "general", 24).slice(0, 1000), n = {};
  assert.equal(posts.length, 1000);
  for (const p of posts) n[Flow.bucketOf(p.m)] = (n[Flow.bucketOf(p.m)] || 0) + 1;
  const part = (...ids) => ids.reduce((s, id) => s + (n[id] || 0), 0) / 10;
  assert.ok(part("dia", "champ", "gc12") >= 72 && part("dia", "champ", "gc12") <= 84, JSON.stringify(n));
  assert.ok(part("gc3", "ssl") >= 13 && part("gc3", "ssl") <= 22, JSON.stringify(n));
  assert.ok(part("pro") > 0 && part("pro") < 2.5, JSON.stringify(n));
  // somebody answers a pro who shows up
  const at = posts.findIndex((p) => p.m.pro && p.mood === "pro");
  assert.ok(at >= 0 && posts.some((p) => p.replyTo?.from === posts[at].from && Talks.PRO_SEEN.includes(p.text)));
  const again = posts.filter((p) => p.re).length / 10;
  assert.ok(again >= 12 && again <= 26, `${again} % with reactions`);
});

test("Living Discord • on the RLCS server the lower and middle ones talk, not the thirty stars", () => {
  const posts = days(world(), "rlcs:general", 40), stars = new Set(pros.slice(0, 30).map((m) => m.name));
  const part = (posts.filter((p) => stars.has(p.from)).length / posts.length) * 100;
  assert.ok(part < 8, `${part.toFixed(1)} % by the best thirty`);
  assert.ok(new Set(posts.map((p) => p.from)).size > 25);
  assert.ok(posts.every((p) => p.m.pro || p.m.mmr >= 1750), "only who is on the server");
});

test("Living Discord • nobody writes a rank he does not have, and nobody writes for you, your team or a real friend", () => {
  const w = world({ out: ["known_3", "known_900"] });
  for (const p of [...days(w, "general", 15), ...days(w, "lft", 60)]) {
    assert.ok(!["nova", "known_3", "known_900"].includes(p.from));
    for (const [, r] of p.text.matchAll(/\b(GC[123]|SSL|[CDP][123])\b/g)) assert.ok([2, 3].some((k) => Ranks.rankShort(p.m["mmr" + k] || p.m.mmr2, k) === r), `${p.from} ${p.m.mmr2}: ${p.text}`);
    assert.ok(!/\{\w+\}|undefined|NaN/.test(p.text), p.text);
  }
});

// ------------------------------------------------------------------ how much

test("Living Discord • the three paces: posts of a day, and seconds between two posts while you read", () => {
  const want = { quiet: [10, 18, 2, 4, 45, 75], normal: [40, 60, 5, 8, 6, 15], bustling: [80, 120, 10, 14, 2, 6] };
  for (const [pace, [lo, hi, l, r, a, b]] of Object.entries(want)) {
    const w = world({ pace }), n = (ch) => average([...Array(30)].map((_, i) => Flow.dayOf(w, ch, Flow.isoOf(20700 + i)).length));
    assert.ok(n("general") >= lo && n("general") <= hi, `${pace}: ${n("general")} in #general`);
    assert.ok(n("lft") >= l && n("lft") <= r, `${pace}: ${n("lft")} in #lft`);
    const s = Flow.stream(w, "general", Crowd.rng("s" + pace)), waits = [...Array(200)].map(() => s.next());
    assert.ok(waits.every((x) => x.wait >= a * 1000 && x.wait <= b * 1000 && x.typing.length && x.typing.length <= Flow.PACE[pace].typing));
  }
  const s = Flow.stream(world({ pace: "bustling" }), "general", Crowd.rng("many"));
  assert.ok([...Array(200)].some(() => s.next().typing.length > 1), "now and then several write at once");
});

test("Living Discord • a big event fills the channels the day before and on its day", () => {
  const ev = { title: "Open 1", start: "2026-11-14", tier: "A", official: true, mode: 3 }, w = world({ events: [ev] }), calm = world();
  for (const ch of ["general", "lft"]) for (const d of ["2026-11-13", "2026-11-14"]) assert.ok(Flow.countOf(w, ch, d) > Flow.countOf(calm, ch, d), `${ch} ${d}`);
  assert.equal(Flow.countOf(w, "general", "2026-11-11"), Flow.countOf(calm, "general", "2026-11-11"));
  assert.ok(Flow.dayOf(w, "general", "2026-11-13").some((p) => p.text.includes("Open 1")));
  assert.ok(Flow.dayOf(w, "lft", "2026-11-14").some((p) => p.cup), "people look for a mate for it");
});

test("Living Discord • a day and its number belong together", () => {
  for (const d of ["2026-10-01", "2026-12-31", "2028-02-29"]) assert.equal(Flow.isoOf(Flow.dayNo(d)), d);
});

test("Living Discord • a day reads the same every time, and the same words do not come back within a week", () => {
  const w = world(), one = Flow.dayOf(w, "general", "2026-10-12");
  assert.deepEqual(Flow.dayOf(world(), "general", "2026-10-12").map((p) => p.from + p.text + p.at), one.map((p) => p.from + p.text + p.at));
  const opens = days(w, "general", 7).filter((p) => p.th).map((p) => p.text.replace(/\b(\d|gc\d|ssl|[cdp]\d|eu|na|sam|mena|oce|apac|ssa)\b/g, ""));
  assert.ok(opens.length > 60);
  assert.ok(new Set(opens).size >= opens.length * 0.97, `${opens.length - new Set(opens).size} of ${opens.length} twice`);
  const s = Flow.stream(w, "general", Crowd.rng("x")), live = [...Array(60)].map(() => s.next().msg).filter((m) => m.th).map((m) => m.th);
  live.forEach((th, i) => assert.ok(!live.slice(Math.max(0, i - 8), i).includes(th), th + " again"));
});

// ------------------------------------------------------------------ what is said

test("Living Discord • every subject has answers of its own for four or five turns and then ends", () => {
  const all = [...Talks.TALKS, ...Talks.CALLS, ...Object.values(Talks.CONGRATS)], said = new Map();
  assert.ok(Talks.TALKS.length >= 40);
  assert.ok(Talks.TALKS.reduce((n, t) => n + t.open.length, 0) >= 200);
  for (const t of all) {
    assert.ok(t.you.length >= 4 && t.you.length <= 5, t.id);
    assert.ok(t.open.length >= 2);
    for (const turn of t.you) {
      assert.ok(turn.length >= 2, t.id);
      for (const [mine, back] of turn) {
        assert.ok(mine && back);
        said.set(back, (said.get(back) || 0) + 1);
      }
    }
    assert.equal(Talks.turnOf(`${t.id}:${t.you.length - 1}`).last, true);
    assert.equal(Talks.turnOf(`${t.id}:${t.you.length}`), null);
  }
  assert.deepEqual([...said].filter((x) => x[1] > 1), [], "no answer serves two subjects");
  const src = require("node:fs").readFileSync(require.resolve("../core/plugins/road-to-pro/discord-dialogues.js"), "utf8");
  assert.ok(!src.includes("\u00df"));
});

test("Living Discord • a talk in the channel: your answer, theirs, and after the last one nothing can be answered", async () => {
  const lab = await Lab.start();
  await lab.view();
  const r = lab.scene(), at = { type: "talk", channel: "general", to: "frost17", text: "lost 5 in a row", option: 0 };
  let th = "loss:0", turns = 0;
  while (th) {
    const res = await lab.act("discord", { ...at, th });
    assert.equal(res.ok, true);
    turns++;
    const [theirs, mine] = r.feed;
    assert.deepEqual([mine.from, theirs.from, theirs.replyTo.from], [r.name, "frost17", r.name]);
    assert.equal(theirs.text, Talks.turnOf(th).options[0][1]);
    assert.equal(theirs.replyable, res.end ? false : undefined);
    th = theirs.th || null;
  }
  assert.ok(turns >= 4 && turns <= 5);
  assert.equal((await lab.act("discord", { ...at, th: "loss:9" })).ok, false);
  assert.equal((await lab.act("discord", { ...at, th: "loss:0", channel: "news" })).ok, false);
  // an answer in your own words is answered too, and that ends as well
  let last = { from: "frost17", text: "hi" }, n = 0;
  for (let i = 0; i < 40 && last.replyable !== false; i++) {
    await lab.act("discord", { type: "replyMsg", channel: "general", replyTo: { from: last.from, text: last.text }, turn: last.turn, tone: "agree", text: "yo " + i });
    if (r.feed[0].from === "frost17") (last = r.feed[0]), n++;
  }
  assert.equal(last.replyable, false);
  assert.equal(n, 4);
  lab.stop();
});

test("Living Discord • somebody who is angry with you answers that way, and normally again after you made up", () => {
  const r = { name: "me", day: "2026-10-05", since: "2026-10-01", region: "EU", mmr: 1500, mmr2: 1500, stack: [], friends: [], contacts: [], feed: [], servers: [], friendMeta: {}, standing: { level: 1 } };
  const people = [{ name: "rook", mmr: 1510, mmr2: 1510, region: "eu" }], sync = { resolveTone: () => ({ mood: "hostile", overrideLine: "not after what you did", primaryTag: "x" }) };
  const dm = { type: "dm", to: "rook", action: "q2s", text: "yo saw your lft" };
  let res = Discord.handleAction(r, dm, people, [], sync);
  assert.deepEqual([res.reply, res.partyRequest, res.friendAdded], ["not after what you did", null, null]);
  assert.deepEqual(r.friends, []);
  res = Discord.handleAction(r, { type: "talk", channel: "general", to: "rook", th: "car:0", option: 0, text: "octane or fennec" }, people, [], sync);
  assert.equal(res.end, true);
  assert.deepEqual([r.feed[0].text, r.feed[0].replyable], ["not after what you did", false]);
  res = Discord.handleAction(r, dm, people, [], { resolveTone: () => ({ mood: "warm", overrideLine: null }) });
  assert.deepEqual(res.partyRequest, { names: ["rook"], mode: 2 });
});

// ------------------------------------------------------------------ #lft

test("Living Discord • #lft: short and long posts, teams, cups; the filters; Quick DM", () => {
  const posts = days(world({ events: [{ title: "Night Cup", start: "2026-10-07", tier: "G", mode: 2 }] }), "lft", 60), len = posts.map((p) => p.text.length);
  assert.ok(len.filter((n) => n < 60).length / len.length > 0.4 && len.filter((n) => n > 120).length / len.length > 0.1, "most are a line, some are a plan");
  assert.ok(posts.some((p) => p.team) && posts.some((p) => p.cup));
  const fortnight = posts.slice(0, 84).map((p) => p.text);
  assert.ok(new Set(fortnight).size > fortnight.length * 0.95, "two weeks without the same post");
  assert.ok(posts.every((p) => !p.m.club && [2, 3].includes(p.mode)));
  assert.ok(!posts.some((p) => /https?:|\$|€|sell|boost(ing|ed)? (acc|service)|\b1\dyo\b/i.test(p.text)), "no links, no sales, no ages");
  const o = { me: 1500, his: 1600, today: "2026-10-07" };
  assert.deepEqual([Lft.passes({}, "near", o), Lft.passes({}, "near", { ...o, his: 1700 }), Lft.passes({ text: "lf1 for 2s" }, "2", o), Lft.passes({ text: "need a third" }, "3", o), Lft.passes({ text: "duo" }, "3", o)], [true, false, true, true, false]);
  assert.deepEqual([Lft.passes({ cup: true, date: "2026-10-07" }, "cup", o), Lft.passes({ cup: true, date: "2026-10-06" }, "cup", o)], [true, false]);
  assert.match(Lft.quick({ mode: 2 }, { mmr2: 1500, region: "EU" }).text, /GC1 eu.*2s/);
  assert.equal(Lft.quick({ mode: 3 }, { mmr3: 1500 }).action, "q3s");
});

// ------------------------------------------------------------------ in the career

test("Living Discord • somebody of the big server can be written to, and is a player from then on", async () => {
  const lab = await Lab.start();
  const v = await lab.view(), r = lab.scene(), c = Crowd.of(v.scene.chat.key), taken = new Set(v.scene.members.map((m) => m.name.toLowerCase()));
  let i = c.groups[2].from + 40;
  while (taken.has(c.name(i).toLowerCase()) || Math.abs(c.mmrAt(i) - r.mmr) > 200) i++;
  const m = c.member(i);
  const res = await lab.act("discord", { type: "dm", to: m.name, action: "q2s", text: "down for 2s?" });
  assert.equal(res.ok, true);
  assert.ok(r.friends.includes(m.name) && r.contacts.some((x) => x.name === m.name && x.mmr2 === m.mmr2));
  assert.ok((await lab.view()).scene.members.some((x) => x.name === m.name), "on the lists now");
  lab.stop();
});

test("Living Discord • a year of chat makes the save no bigger, whatever the pace", async () => {
  const size = {};
  for (const pace of ["quiet", "bustling"]) {
    const lab = await Lab.start();
    lab.kernel.settings.set("road-to-pro", "discordPace", pace);
    await lab.view();
    lab.advance(45);
    const v = await lab.view(), r = lab.scene();
    assert.equal(v.scene.chat.pace, pace);
    assert.ok(r.feed.length <= 320);
    assert.ok(!r.feed.some((m) => m.m || m.at != null || m.re), "nothing of the worked out chat is kept");
    size[pace] = JSON.stringify(r.feed).length;
    lab.stop();
  }
  assert.equal(size.quiet, size.bustling);
});

test("Living Discord • the page: ranks in the chat, filters, no timer left behind, and it waits when nobody is there", async () => {
  const lab = await Lab.start();
  lab.advance(3);
  const w = await open(lab, "en"), timers = new Set(), was = { set: globalThis.setTimeout, clear: globalThis.clearTimeout, now: Date.now };
  let now = was.now();
  const due = [];
  try {
    const live = w.road.live;
    w.road.openDiscord({ server: "hub", channel: "general" });
    await w.settle();
    const page = text(w.page());
    assert.match(page, /BoostHub RL/);
    assert.match(page, /4\d,\d{3}/, "the whole server is counted");
    assert.ok(w.page().querySelectorAll(".rtp-sign").length > 20, "a sign beside the names");
    const rows = [...w.page().querySelectorAll(".rtp-msg")].map((x) => x.dataset.id);
    assert.ok(rows.length > 30 && rows.length <= Flow.SHOWN);
    assert.equal(new Set(rows).size, rows.length, "nothing stands there twice");
    w.road.player(w.road.scene().members[0].name);
    assert.equal(w.dialogs.at(-1).body.querySelectorAll(".rtp-sign").length, 0, "the profile has its ranks already");

    // a clock of our own: two minutes pass in no time
    globalThis.setTimeout = (fn, ms) => { const t = { fn, at: now + ms, unref() {} }; timers.add(t); due.push(t); return t; };
    globalThis.clearTimeout = (t) => void timers.delete(t);
    Date.now = () => now;
    w.show("discord");
    const before = w.page().querySelectorAll(".rtp-msg").length;
    for (let n = 0; n < 400 && timers.size; n++) {
      const t = [...timers].sort((a, b) => a.at - b.at)[0];
      timers.delete(t);
      now = Math.max(now, t.at);
      t.fn();
      assert.ok(timers.size <= 2, "one timer, not many");
    }
    assert.ok(live.state.paused, "it waits for you");
    assert.match(text(w.page()), /Live chat paused.*Load new messages/);
    assert.ok(w.page().querySelectorAll(".rtp-msg").length > before || before === Flow.SHOWN, "and something was written until then");
    byKey(w.page(), "rtp/live/go")[0].click();
    assert.equal(live.state.paused, false);
    assert.equal([...timers].length >= 1, true);
    w.show("home");
    assert.equal(live.state.timer, null, "left: nothing runs");
  } finally {
    Object.assign(globalThis, { setTimeout: was.set, clearTimeout: was.clear });
    Date.now = was.now;
  }
  w.road.openDiscord({ server: "hub", channel: "lft" });
  await w.settle();
  await w.press("rtp/lft/f/2");
  assert.equal(w.road.live.filter, "2");
  const dm = [...w.page().querySelectorAll(".rtp-mini-btn")].find((b) => text(b) === "Quick DM");
  assert.ok(dm, "one click to write");
  dm.click();
  await w.settle();
  assert.match(text(w.page()), /saw your lft|cup today|saw your post/);
  await new Promise((done) => setTimeout(done, 1400)); // their answer stands behind three dots for a moment
  w.road.live.leave(true);
  w.close();
  lab.stop();
});

test("Living Discord • an answer in the chat: pick one, it goes on, it ends", async () => {
  const lab = await Lab.start();
  const w = await open(lab, "en");
  try {
    w.road.openDiscord({ server: "hub", channel: "general" });
    await w.settle();
    const first = [...w.page().querySelectorAll("[data-focus-key]")].find((b) => String(b.dataset.focusKey).startsWith("rtp/reply/"));
    assert.ok(first, "something can be answered");
    first.listeners.click[0]({ stopPropagation() {} });
    await w.settle();
    await w.press("rtp/talk/0");
    const r = lab.scene();
    assert.equal(r.feed[1].from, r.name);
    assert.ok(r.feed[0].th, "and the talk goes on");
    assert.equal(r.feed[0].replyTo.from, r.name);
  } finally {
    await new Promise((done) => setTimeout(done, 3500));
    w.road.live.leave(true);
    w.close();
    lab.stop();
  }
});
