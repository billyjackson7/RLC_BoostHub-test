"use strict";
// Road to Pro: cups for some ranks only, answers that fit a message, and the news of an upset in 6Mans.
const test = require("node:test");
const assert = require("node:assert/strict");
const road = (n) => require("../core/plugins/road-to-pro/" + n);
const Ranks = road("ranks"), World = road("world"), Circuit = road("circuit"), Dialogue = road("dialogue"), Discord = road("discord"), SixMans = road("sixmans"), Words = road("words");
const { addDays } = road("logic");

test("rank caps: read from the entry, on the scale of the mode", () => {
  assert.deepEqual(Ranks.capsOf("D1–C1", 3), { lo: 835, hi: 1194 });
  assert.deepEqual(Ranks.capsOf("D1–C1", 1), { lo: 810, hi: 1049 });
  assert.deepEqual(Ranks.capsOf("C2–GC2", 2), { lo: 1195, hi: 1714 });
  assert.deepEqual(Ranks.capsOf("≤ GC1", 3), { lo: 0, hi: 1574 });
  assert.deepEqual(Ranks.capsOf("≥ GC1", 1), { lo: 1170, hi: 9999 });
  for (const f of ["Open", "Orgless", "U18", "Collegiate", "DACH", "UK", "", null, "GC1", "≤ XY", "GC2–C1"]) assert.equal(Ranks.capsOf(f, 3), null, String(f));
  // both ends are the ranks players see
  for (const mode of [1, 2]) {
    assert.equal(Ranks.rankShort(Ranks.capsOf("≤ C3", mode).hi, mode), "C3");
    assert.equal(Ranks.rankShort(Ranks.capsOf("≤ C3", mode).hi + 1, mode), "GC1");
    assert.equal(Ranks.rankShort(Ranks.capsOf("≥ GC1", mode).lo, mode), "GC1");
  }
});

const scene = (more = {}) => ({ name: "Me", region: "EU", since: "2026-10-01", day: "2026-10-01", stack: ["A", "B"], entries: {}, completed: {}, series: {}, standing: { level: 4 }, world: {}, mmr: 1500, mmr1: 1150, mmr2: 1500, mmr3: 1500, ...more });

test("rank caps: the calendar has them, the entry keeps to them, field and opponents fit", () => {
  const r = scene();
  const found = new Map();
  for (let week = 0; week < 40; week++) for (const e of World.generateCalendar(r, addDays(r.since, week * 7))) if (!found.has(e.filter + e.mode)) found.set(e.filter + e.mode, e);
  const filters = new Set([...found.values()].map((e) => e.filter));
  for (const f of ["≤ GC1", "≤ C3", "≥ GC1", "D1–C1", "C2–GC2", "Orgless", "Open"]) assert.ok(filters.has(f), f);
  for (const e of found.values()) {
    const caps = Ranks.capsOf(e.filter, e.mode);
    if (!caps) continue;
    const ask = (mmr) => World.checkEligibility({ ...r, day: e.start, mmr1: mmr, mmr2: mmr, mmr3: mmr }, e);
    assert.equal(ask(Math.max(1, caps.lo)), "", e.filter);
    if (caps.hi < 9999) assert.equal(ask(caps.hi + 1), `${e.filter} MMR cap only`);
    if (caps.lo) assert.equal(ask(caps.lo - 1), `${e.filter} MMR cap only`);
    assert.ok(Words.known(`${e.filter} MMR cap only`), "in German too");
    for (let round = 0; round < 4; round++) {
      const o = World.pickOpponent(r, e, round);
      assert.ok(o.mmr >= caps.lo && o.mmr <= caps.hi, `${e.filter} ${e.mode}v${e.mode}: ${o.mmr}`);
    }
    const draw = Circuit.start(r, e, []);
    assert.ok(draw.teams.filter((x) => x.key !== "user").every((x) => x.mmr >= caps.lo && x.mmr <= caps.hi), e.filter);
  }
});

const topicOf = (text) => Dialogue.getContextReplyTones().find((c) => new RegExp(c.match, "i").test(text))?.id || null;

test("chat: a message gets answers about what it is about, small talk the usual ones", () => {
  const of = {
    ypost: ["yo did u see what Zen posted about u on Y??"],
    queue: ["yo found u on boosthub rl, down to q some 2s ranked? im GC1 (1450 mmr)", "wsg! wanna duo queue 2s and farm some mmr rn?", "bro ur 1s mechs are unreal ggs, wanna party up and keep queueing 2s?", "hey man tryna grind 3s ranked around 1500 mmr, u down?"],
    grind: ["nah same bro literally lost 60 mmr in an hour lmao", "im stuck in C3 since weeks", "taking a 10 min water break before i throw all my mmr back"],
  };
  for (const [id, list] of Object.entries(of)) for (const text of list) assert.equal(topicOf(text), id, text);
  // words that only look like it: registration and hydration (ratio), scrims, lobbies, an MMR somebody has
  for (const text of ["48 hours before day 1 check-in, make sure ur whole 3-man is confirmed in #registration", "literally just a giant water bottle, hydration buff is underrated", "just played the chillest 2s lobby all week, zero toxicity", "yeah scrims don't mean everything tho, wait till main event pressure hits", "new day new mmr peak, lets get to work", "hot take: 2s mmr means way more for mechanics than 3s mmr ever will"]) assert.equal(topicOf(text), null, text);
});

test("chat: the friend's answer goes with the tone that was picked, and no tone is there twice", () => {
  const all = [...Dialogue.getContextReplyTones().flatMap((c) => c.tones), ...Dialogue.getReplyTones(), ...Dialogue.getCongratsReplyTones()];
  assert.equal(new Set(all.map((x) => x.id)).size, all.length);
  for (const x of all) {
    assert.ok(x.phrases.length >= 2 && x.label);
    assert.match(Dialogue.getReplyFollowup(x.tone, "Me", () => 0.4), /Me/);
  }
  assert.match(Dialogue.getReplyFollowup("q_later", "Me", () => 0), /hmu whenever ur free/);
  // the usual tone to a message about queueing keeps the usual answer
  const agree = Dialogue.getReplyFollowup("agree", "Me", () => 0);
  assert.notEqual(agree, Dialogue.getReplyFollowup("q_yes", "Me", () => 0));
  const r = { name: "Me", day: "2026-10-20", feed: [], unread: {}, unreadCh: {}, stack: [], friends: ["okapi"] };
  assert.equal(Discord.handleAction(r, { type: "replyMsg", channel: "@okapi", replyTo: { from: "okapi", text: "yo did u see what Zen posted about u on Y??" }, tone: "y_chill", text: "all good" }, [], []).ok, true);
  assert.ok(r.feed.some((m) => m.from === "Me" && m.replyTo?.from === "okapi"));
});

test("6Mans: the news of a Rank S upset says who beat whom, how, and what it should have been", () => {
  const people = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, playerId: i + 1, name: "P" + i, region: "eu", mmr: 2050 + ((i * 37) % 60) * 9, sixRank: "S", clubTag: i % 3 ? null : "ORG" }));
  const seen = new Set();
  for (let day = 1; day <= 28; day++) {
    const date = `2026-10-${String(day).padStart(2, "0")}`;
    const six = SixMans.createSixMansState(2000, date);
    six.ranks = Object.fromEntries(people.map((p) => ["p" + p.playerId, "S"]));
    const news = SixMans.dailyBotTick(six, people, date);
    if (!news) continue;
    const m = /^RANK S UPSET: (.+?) (swept|beat|needed the deciding game against) (.+), (\d)-(\d)\. The favourites were (\d+) MMR ahead on average \(([\d,]+) to ([\d,]+)\)\.$/.exec(news);
    assert.ok(m, news);
    seen.add(m[2]);
    const names = (s) => s.split(" / ").map((x) => x.replace(/ \(ORG\)$/, ""));
    const game = six.todaySeries.find((x) => names(m[1]).every((n) => x.players.some((p) => p.name === n)));
    assert.ok(game && names(m[3]).every((n) => game.players.some((p) => p.name === n)), "it was played that day");
    const mean = (list) => Math.round(list.reduce((n, x) => n + people.find((p) => p.name === x).mmr, 0) / 3);
    assert.equal(mean(names(m[3])) - mean(names(m[1])), Number(m[6]));
    assert.ok(Number(m[6]) > 0 && Number(m[4]) > Number(m[5]));
    assert.equal(m[2] === "swept", m[5] === "0");
  }
  assert.ok(seen.size >= 1, "a month of Rank S has an upset");
});
