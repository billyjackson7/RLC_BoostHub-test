"use strict";

// The people react to what the player does: the club's staff sign their mails, look after the squad and have an opinion;
// your own coach, the club coach, Y and the stream chat notice training, lessons and a burnout; a graduate is an event.

const test = require("node:test");
const assert = require("node:assert/strict");
// the fake manager career and game from the staff tests (its own tests do not run from here)
const { boot } = require("./staff.test.js");
const VOICE = require("../core/plugins/staff/voice");

const hire = async (g, role, tier = 2) => {
  const r = await g.call("staff", "hire", { role, tier });
  assert.equal(r.ok, true, `${role}: ${r.error}`);
  return g.state.staff.find((m) => m.id === r.id);
};
const lastLine = (body) => String(body).trim().split("\n").pop();

// ------------------------------------------------------------------ 1. a mail comes from somebody

test("staff mails: whoever does the job signs with name and role, contracts and scouts do not", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const fd = await hire(g, "financial_director");
  const analyst = await hire(g, "data_analyst", 1);
  g.advance(1);
  g.advance(30);
  const of = (who) => g.state.inbox.filter((m) => m.rlcStaff === who);
  assert.equal(of("financial_director").length, 1);
  assert.equal(lastLine(of("financial_director")[0].body), `${fd.name}, Finanzdirektor`);
  assert.equal(lastLine(of("data_analyst")[0].body), `${analyst.name}, Datenanalyst`);
  const svc = g.kernel.services.get("staff");
  svc.mail(g.state, "contracts", { title: "x", body: "about contracts" });
  assert.equal(of("contracts")[0].body, "about contracts", "nobody signs the contracts");
  assert.equal(svc.signed(g.state, "scout", "Game Scout was there."), "Game Scout was there.", "a scout's mail names the scout already");
  assert.equal(svc.signed(g.state, "physio", "x"), "x", "nobody has that job");
});

test("staff mails: with three people in a role the best one signs; the academy's mails are signed too", async () => {
  const g = boot(["staff", "youth-academy"]);
  g.state.facility = { tier: 6 };
  const coach = await hire(g, "youth_coach");
  const d = g.kernel.services.get("staff").signed(g.state, "youth_coach", "Hello");
  assert.equal(d, `Hello\n\n${coach.name}, Nachwuchstrainer`);
});

// ------------------------------------------------------------------ 2. the physio and the mental coach look after the squad

test("club physio and mental coach: a little less load and a lighter head for the whole squad every day, other clubs nothing", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const k = g.kernel.career;
  const at = (id) => g.state.players.find((p) => p.id === id);
  g.state.players.find((p) => p.id === 4).isUser = true; // a manager who plays himself
  at(3).absence = { cat: "loan", since: "2026-01-01", until: "2026-03-01" };
  const tired = () => {
    for (const id of [1, 3, 4, 11]) {
      const c = k.condition(at(id));
      Object.assign(c, { fatigue: 50, fitness: 60, mind: 50 });
    }
  };
  const now = (id) => ({ ...k.peekCondition(at(id)) });
  tired();
  g.advance(1);
  assert.deepEqual(now(1), { fitness: 60, mind: 50, fatigue: 50 }, "nobody hired: nothing");
  await hire(g, "physio", 3);
  await hire(g, "mental_coach", 3);
  g.advance(1);
  for (const id of [1, 4]) assert.deepEqual(now(id), { fitness: 60.3, mind: 50.4, fatigue: 49.4 }, `P${id}`);
  for (const id of [3, 11]) assert.deepEqual(now(id), { fitness: 60, mind: 50, fatigue: 50 }, `P${id}: at another club`);
  // once a day, whatever asks for the day again
  g.L.processDailyEvents(g.state, () => 0.5);
  assert.equal(now(1).fatigue, 49.4);
  // a head that is up stays where it is
  k.condition(at(1)).mind = 80;
  g.advance(1);
  assert.equal(now(1).mind, 80);
});

// ------------------------------------------------------------------ 5. the club's staff have an opinion

const think = (g, m) => g.kernel.career.score(`staff:${m.id}`, `club:${g.state.userTeamId}`);
const set = (g, m, to) => g.kernel.career.relate(`staff:${m.id}`, `club:${g.state.userTeamId}`, to - think(g, m), "test");
const shown = async (g, m) => (await g.call("staff", "view")).roles.flatMap((r) => r.hired).find((x) => x.id === m.id);
const letters = (g, re) => g.state.inbox.filter((m) => re.test(m.title));

test("staff voice: every sentence in both languages, short, each manner its own; none twice in a season", () => {
  for (const [k, x] of Object.entries(VOICE.LINES)) {
    assert.ok(x.de && x.en && !/\u00df/.test(x.de), k);
    assert.ok(x.de.length < 125 && x.en.length < 125, `${k}: short`);
  }
  for (const mood of ["warm", "cool"]) assert.deepEqual(Object.keys(VOICE.TONE[mood]).sort(), [...VOICE.MANNERS].sort());
  const said = {};
  const got = Array.from({ length: 3 }, (_, i) => VOICE.pick("tone.warm.easy", said, `2026-0${i + 1}-01`, () => 0.5));
  assert.equal(new Set(got).size, 3);
  assert.equal(VOICE.pick("tone.warm.easy", said, "2026-06-01", () => 0.5), null, "rather nothing than the same again");
  assert.ok(VOICE.pick("ask", { "ask.0": "2026-01-01", "ask.1": "2026-01-02", "ask.2": "2026-01-03" }, "2026-06-01", () => 0.5, true), "unless it has to be said");
  assert.equal(VOICE.mannerOf({ name: "Mara Keller" }), VOICE.mannerOf({ name: "Mara Keller", id: 9 }));
});

test("staff opinion: starts a little above nothing, moves with results, a promotion and a demotion, never past its limits", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const m = await hire(g, "physio", 1);
  assert.equal(think(g, m), 10);
  const series = (won) => (g.advance(1), g.L.applySeriesResult(g.state, [1, 2, 3], won));
  series(true);
  assert.equal(think(g, m), 11);
  g.L.applySeriesResult(g.state, [1, 2, 3], true);
  assert.equal(think(g, m), 11, "one step a day");
  series(false);
  assert.equal(think(g, m), 11, "one defeat is sport");
  series(false);
  assert.equal(think(g, m), 10, "two in a row are not");
  g.advance(1);
  g.L.applySeriesResult(g.state, [11, 12, 13], false);
  assert.equal(think(g, m), 10, "other clubs' series are theirs");
  for (let i = 0; i < 60; i++) series(true);
  assert.equal(think(g, m), VOICE.RESULTS.most, "winning alone makes no friend for life");
  for (let i = 0; i < 120; i++) series(false);
  assert.ok(think(g, m) >= VOICE.RESULTS.least && think(g, m) < -15, String(think(g, m)));
  assert.equal(letters(g, /möchte gehen/).length, 0, "and losing alone drives nobody out");
  const before = think(g, m);
  assert.equal((await g.call("staff", "hire", { role: "physio", tier: 2, memberId: m.id })).ok, true);
  assert.equal(think(g, m), before + VOICE.MOVE.promoted);
  assert.equal((await g.call("staff", "hire", { role: "physio", tier: 1, memberId: m.id })).ok, true);
  assert.equal(think(g, m), before + VOICE.MOVE.promoted + VOICE.MOVE.demoted);
  assert.equal((await shown(g, m)).opinion, think(g, m), "the page shows it");
});

test("staff opinion: a colleague let go hurts the others, one of them says so, once in two weeks; somebody new starts afresh", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  g.state.staff = [];
  const [a, b, c] = [await hire(g, "physio"), await hire(g, "engineer"), await hire(g, "data_analyst", 1)];
  set(g, c, -20);
  const lastId = c.id;
  assert.equal((await g.call("staff", "fire", { id: c.id })).ok, true);
  assert.deepEqual([think(g, a), think(g, b)], [4, 4]);
  const note = letters(g, new RegExp(`^Wegen ${c.name}$`));
  assert.equal(note.length, 1);
  assert.ok(note[0].body.includes(c.name) && [a, b].some((m) => lastLine(note[0].body).startsWith(m.name)), note[0].body);
  const d = await hire(g, "data_analyst", 1);
  assert.equal(d.id, lastId, "the number is given again");
  assert.equal(think(g, d), 10, "not what the one before thought");
  await g.call("staff", "fire", { id: d.id });
  assert.equal(letters(g, /^Wegen /).length, 1, "not every time");
  // with the reports off they keep it to themselves
  const e = await hire(g, "media_trainer");
  g.advance(20);
  g.kernel.settings.set("staff", "reports", false, g.state);
  await g.call("staff", "fire", { id: e.id });
  assert.equal(letters(g, /^Wegen /).length, 1);
});

test("staff opinion: who is very unhappy asks to leave, may go without severance pay, goes after three weeks, or stays when it got better", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const [a, b, c] = [await hire(g, "physio"), await hire(g, "engineer"), await hire(g, "mental_coach")];
  for (const m of [a, b, c]) set(g, m, -45);
  g.advance(1);
  assert.equal(letters(g, /möchte gehen$/).length, 3);
  g.advance(1);
  assert.equal(letters(g, /möchte gehen$/).length, 3, "said once");
  assert.equal((await shown(g, a)).asked, true);
  assert.equal((await shown(g, a)).severance, 0);
  const left = think(g, b);
  assert.equal((await g.call("staff", "fire", { id: a.id })).ok, true);
  assert.equal(think(g, b), left, "nobody minds when somebody goes who wanted to");
  set(g, b, 0);
  set(g, c, -44);
  g.advance(21);
  assert.ok(g.state.staff.includes(b) && !b.asked, "it got better");
  assert.equal(letters(g, new RegExp(`^${b.name} bleibt$`)).length, 1);
  assert.ok(!g.state.staff.some((m) => m.name === c.name), "gone");
  assert.equal(letters(g, new RegExp(`^${c.name} hat den Club verlassen$`)).length, 1);
  assert.equal(g.kernel.career.memory({ type: "staff.left" }).length, 1);
});

test("staff opinion: heard under a mail when it is high or low, seldom, and never under a neutral one", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const m = await hire(g, "data_analyst", 1);
  const svc = g.kernel.services.get("staff");
  const text = () => svc.signed(g.state, "data_analyst", "Report");
  assert.equal(text(), `Report\n\n${m.name}, Datenanalyst`);
  set(g, m, 60);
  const warm = VOICE.TONE.warm[VOICE.mannerOf(m)].map((x) => x.de);
  assert.ok(warm.includes(text().split("\n")[2]), "a good word");
  assert.equal(text(), `Report\n\n${m.name}, Datenanalyst`, "not in every mail");
  g.advance(31);
  set(g, m, -20);
  assert.ok(VOICE.TONE.cool[VOICE.mannerOf(m)].map((x) => x.de).includes(text().split("\n")[2]), "and a cool one");
});

test("staff opinion: advice taken is remembered, advice ignored too", async () => {
  const g = boot();
  g.state.facility = { tier: 6 };
  const media = await hire(g, "media_trainer");
  const fd = await hire(g, "financial_director");
  await g.call("staff", "duties", { media: "recommend" });
  const offer = (id, pid) => ({ id, pid, kind: "shoot", days: 2, fee: 1000, brandName: "Brand", expires: "2026-02-20" });
  g.state.mediaOffers = [offer(1, 1), offer(2, 2)];
  g.advance(1);
  assert.equal(letters(g, /das würde ich annehmen/).length, 1);
  g.state.mediaOffers[0].accepted = true;
  g.advance(1);
  assert.equal(think(g, media), 10 + VOICE.MOVE.taken);
  g.state.mediaOffers = [];
  g.advance(1);
  assert.equal(think(g, media), 10 + VOICE.MOVE.taken + VOICE.MOVE.ignored);
  // however much advice is ignored: no reason to fall out
  for (let i = 0; i < 20; i++) {
    g.state.mediaOffers = [offer(100 + i, 1)];
    g.advance(1);
    g.state.mediaOffers = [];
    g.advance(1);
  }
  assert.ok(think(g, media) >= -12 && think(g, media) <= -8, String(think(g, media)));
  // the wages are above the budget: he warns, and sees a month later what came of it
  g.state.teams[0].wageBudget = 100;
  g.advance(31);
  assert.equal(think(g, fd), 10, "warned");
  g.advance(31);
  assert.equal(think(g, fd), 10 + VOICE.MOVE.ignored);
  g.state.teams[0].wageBudget = 90000;
  g.advance(31);
  assert.equal(think(g, fd), 10 + VOICE.MOVE.ignored + VOICE.MOVE.taken);
  // a player the scout looked at signs
  const scout = g.state.staff.find((m) => m.role === "scout");
  const before = think(g, scout);
  assert.equal(g.engine.startScouting(g.state, 11).ok, true);
  g.advance(12);
  const p = g.state.players.find((x) => x.id === 11);
  p.teamId = 0;
  g.advance(1);
  assert.equal(think(g, scout), before + VOICE.MOVE.signed);
});

test("staff opinion: a career from before this starts neutral, nobody leaves, nothing is written", () => {
  const g = boot();
  g.state.staff.push({ id: 2, role: "physio", name: "Old Hand", wage: 300, tier: 2 });
  g.advance(60);
  assert.equal(think(g, g.state.staff[1]), 0);
  assert.equal(g.state.staff.length, 2);
  assert.equal(letters(g, /gehen|verlassen|Wegen/).length, 0);
});

// ------------------------------------------------------------------ 7. a talent of the academy turns pro

test("academy graduate: the career remembers it, the news and one post of the club say it with the youth coach's name, who is proud of it", async () => {
  const ready = async (coached) => {
    const g = boot(["staff", "youth-academy"]);
    g.state.facility = { tier: 6 };
    g.state.news = [];
    g.state.social = { posts: [], prompt: null };
    const coach = coached ? await hire(g, "youth_coach") : null;
    const d = await (async () => (await g.call("youth-academy", "view"), g.state.rlcCore.plugins["youth-academy"].data))();
    d.level = 3;
    const talent = (id) => d.prospects.push({ id, name: "Talent" + id, age: 16, rating: 60, potential: 80, status: "academy", startRating: 55 });
    [91, 92, 93].forEach(talent);
    return { g, coach, sign: (id) => g.call("youth-academy", "sign", { id }) };
  };
  let { g, coach, sign } = await ready(true);
  const before = think(g, coach);
  const r = await sign(91);
  assert.equal(r.ok, true, r.error);
  const [n, p, m] = [g.state.news, g.state.social.posts, g.kernel.career.memory({ type: "academy.graduate" })];
  assert.deepEqual([n.length, p.length, m.length], [1, 1, 1]);
  assert.ok(n[0].headline.includes("Talent91") && n[0].body.includes(coach.name) && n[0].playerId === r.playerId, JSON.stringify(n[0]));
  assert.ok(p[0].text.includes("Talent91") && p[0].text.includes(coach.name) && p[0].kind === "club" && p[0].name === "Home", JSON.stringify(p[0]));
  assert.ok(![n[0].headline, n[0].body, p[0].text].some((x) => /[{}]/.test(x)));
  assert.equal(m[0].data.coach, coach.name);
  assert.equal(think(g, coach), before + 4);
  await sign(92);
  assert.notEqual(g.state.social.posts[0].text.replace("Talent92", ""), g.state.social.posts[1].text.replace("Talent91", ""), "the next one sounds different");
  // without a youth coach nobody is made up
  ({ g, sign } = await ready(false));
  assert.equal((await sign(93)).ok, true);
  assert.ok(g.state.news[0].body.includes("Talent93") && !/[{}]|null/.test(g.state.news[0].body + g.state.social.posts[0].text), g.state.news[0].body);
});
