"use strict";
// Road to Pro, Story, Timeline: an answer must not wipe out what was asked. A tester answered "Rumour about you" with
// "No comment", and the entry said nothing but "No comment", twice on the same page.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const Lab = require("./fixtures/road-lab");
const { open } = require("./fixtures/road-window");
const road = (n) => require("../core/plugins/road-to-pro/" + n);
const Life = road("life"), Words = road("words"), Board = road("board");

const plan = (lab, type, id) => lab.act("plan", { type, id, version: lab.scene().life.version });
const log = async (lab) => (await lab.view()).scene.board.chronicle.log;
const said = (x) => JSON.parse(JSON.stringify(x));
const rumour = (lab) => (Life.init(lab.scene()).rumor = { text: "Kestrel interested in nova", until: "2026-12-01" });

test("timeline • \"No comment\" on a rumour keeps what it was about, the answer and what came of it", async () => {
  const lab = await Lab.start();
  rumour(lab);
  const res = await plan(lab, "silence");
  assert.equal(res.ok, true);
  const n = lab.scene().life.notes[0];
  assert.notEqual(n.text, "No comment", "the line alone says what it was about too (an older version reads only that)");
  assert.match(n.text, /Kestrel interested in nova/);
  assert.equal(n.eventType, "rumor");
  assert.equal(n.eventText, "Kestrel interested in nova");
  assert.equal(n.choiceLabel, "No comment");
  assert.equal(n.effects, undefined, "nothing changed in the save, so no number is made up");
  const x = (await log(lab))[0];
  assert.deepEqual(said([x.text, x.about, x.choice, x.outcome]), [
    { de: "Gerücht über dich", en: "Rumour about you" }, { de: "Kestrel interessiert sich für nova", en: "Kestrel interested in nova" },
    { de: "Kein Kommentar", en: "No comment" }, { de: "Das Gerücht ist vorbei.", en: "The rumour is over." },
  ]);
  lab.stop();
});

test("timeline • the other answers to a rumour, and none at all; the numbers are the ones the save really got", async () => {
  const lab = await Lab.start();
  rumour(lab);
  lab.scene().standing.buzz = 10;
  await plan(lab, "confirmNews");
  let x = (await log(lab))[0];
  assert.deepEqual(said(x.effects), [{ label: { de: "Bekanntheit", en: "Buzz" }, who: null, delta: "+8", tone: "up" }]);
  assert.equal(lab.scene().standing.buzz, 18);
  rumour(lab);
  lab.scene().standing.buzz = 97;
  await plan(lab, "confirmNews");
  assert.equal((await log(lab))[0].effects[0].delta, "+3", "no more than there was room for");
  rumour(lab);
  await plan(lab, "correctNews");
  x = (await log(lab))[0];
  assert.equal(x.choice.en, "Correct it");
  assert.equal(x.about.en, "Kestrel interested in nova");
  rumour(lab).until = lab.state().currentDate;
  lab.advance(2);
  x = (await log(lab)).find((e) => e.choice?.en === "No answer");
  assert.equal(x.about.en, "Kestrel interested in nova");
  lab.stop();
});

test("timeline • a teammate somebody else wants, and a teammate with doubts: both are in it, with what the answer changed", async () => {
  const lab = await Lab.start();
  const r = lab.scene();
  const ask = async (set, q) => {
    Lab.team(lab);
    r.chem = 50;
    Object.assign(r, set);
    const res = await lab.act("discord", q);
    assert.equal(res.ok, true, JSON.stringify(res));
    return (await log(lab))[0];
  };
  const poach = { poach: { mate: "mirow", suitor: "Old Foxes", date: r.day, expires: "2026-12-01" } };
  let x = await ask(poach, { type: "resolvePoach", choice: "keep" });
  assert.equal(x.type, "team");
  assert.equal(x.about.en, "Old Foxes want mirow for a tryout");
  assert.equal(x.choice.en, "Talk them into staying");
  assert.deepEqual(said(x.effects.map((e) => [e.label.en, e.delta, e.tone])), [["Team chemistry", "−10", "down"]]);
  x = await ask(poach, { type: "resolvePoach", choice: "letGo" });
  assert.equal(x.outcome.en, "mirow leaves the team");
  const doubt = { dilemma: { kind: "outgrow", mate: "tessel", mateMmr: 1390, date: r.day, expires: "2026-12-01" } };
  x = await ask(doubt, { type: "resolveOutgrow", choice: "keep" });
  assert.match(x.about.en, /^tessel has 1390 MMR, you have \d+$/);
  assert.equal(x.effects[0].delta, "+14");
  // the move is put off: what happens then is added to the same entry
  Lab.team(lab);
  Object.assign(r, poach, { poach: { mate: "mirow", suitor: "Old Foxes", date: r.day, expires: "2026-12-01" } });
  await plan(lab, "delay");
  lab.advance(9);
  x = (await log(lab)).find((e) => e.choice?.en === "Finish the cups first");
  assert.equal(x.about.en, "Old Foxes want mirow for a tryout", "the follow-up erases nothing");
  assert.equal(x.followUp.text.en, "mirow left for a trial with Old Foxes");
  lab.stop();
});

test("timeline • invitation, trial, contract: every answer has its entry, and what follows goes to the rumour as well, also after loading", async () => {
  let lab = await Lab.start();
  const club = lab.state().teams.find((t) => t.name === "Kestrel");
  const invite = () => {
    const d = lab.data();
    d.invite = { id: 1, clubId: club.id, club: club.name, bar: 60, level: 60, evalOvr: 63, step: 0, wins: 0, stage: "Stand-in Cup", date: lab.state().currentDate, expires: "2026-12-01" };
  };
  rumour(lab);
  await plan(lab, "silence");
  invite();
  assert.equal((await lab.act("accept")).ok, true);
  let x = (await log(lab))[0];
  assert.deepEqual([x.text.en, x.about.en, x.choice.en], ["Invitation to a trial", "Kestrel invite you to a trial", "Accept"]);
  lab = Lab.reload(lab);
  assert.equal((await lab.act("decline")).ok, true, "he walks away from the trial");
  const list = await log(lab);
  assert.equal(list[0].choice.en, "Walk away");
  x = list.find((e) => e.type === "rumor");
  assert.equal(x.about.en, "Kestrel interested in nova", "kept over saving and loading");
  assert.equal(x.followUp.text.en, "Nothing came of it.");
  invite();
  await lab.act("decline");
  x = (await log(lab))[0];
  assert.equal(x.choice.en, "Decline");
  assert.match(x.outcome.en, /30 days/);
  const d = lab.data();
  d.offer = { id: 2, clubId: club.id, club: club.name, role: "starter", wage: 500, seasons: 1, evalOvr: 63, date: lab.state().currentDate, expires: "2026-12-01" };
  rumour(lab);
  await plan(lab, "silence");
  const res = await lab.act("sign");
  assert.equal(res.ok, true, JSON.stringify(res));
  const after = await log(lab);
  x = after.find((e) => /^Signed with Kestrel/.test(e.text.en));
  assert.deepEqual([x.type, x.about.en, x.choice.en], ["contract", "Kestrel want to sign you", "Accept"]);
  assert.equal(after.find((e) => e.type === "rumor").followUp.text.en, "Kestrel signed you");
  lab.stop();
});

test("timeline • entries of old saves: readable, no error, and a bare \"No comment\" says what it was an answer to", async () => {
  const lab = await Lab.start();
  const r = lab.scene();
  Life.init(r).notes = [{ date: "2026-10-07", text: "No comment" }, { date: "2026-10-06", text: "Atlas Union interested in nova · confirmed" }, { date: "2026-10-05", text: "Str1ve · Win with the first team ✓", ref: null }, { date: "2026-10-05" }, "No comment", null, { date: "2026-10-04", text: "Something nobody knows" }, { date: "2026-10-03", text: "No comment", effects: "?" }];
  const list = await log(lab);
  assert.doesNotMatch(JSON.stringify(list), /undefined|NaN/);
  assert.deepEqual([list[0].text.de, list[0].choice.de, list[0].about], ["Gerücht über dich", "Kein Kommentar", null]);
  assert.equal(list[1].about.en, "Atlas Union interested in nova");
  assert.equal(list[2].type, "trial");
  for (const lang of ["de", "en"]) {
    const w = await open(lab, lang);
    const t = w.show("career", "story");
    assert.match(t, lang === "de" ? /Gerücht über dich.*„Kein Kommentar“/ : /Rumour about you.*“No comment”/);
    assert.doesNotMatch(t, /undefined|null|NaN|\[object/);
    w.close();
  }
  lab.stop();
});

test("timeline • in the window: the three parts of an answered event stand on the page, and no second box repeats the answer", async () => {
  const lab = await Lab.start();
  rumour(lab);
  const w = await open(lab, "en");
  w.show("career", "story");
  await w.press("rp/rumor/silence");
  const t = w.show("career", "story");
  assert.match(t, /What happened.*Kestrel interested in nova.*Your answer.*“No comment”.*What came of it.*The rumour is over\./s);
  assert.deepEqual(w.toasts, [], "the timeline is on the page already");
  // somewhere else the short message is the only thing that says it worked
  lab.scene().life.energy = 50;
  await w.road.act("plan", { type: "rest", version: lab.scene().life.version });
  assert.equal(w.toasts.length, 1);
  w.show("career", "story");
  await w.press("rp/log/0");
  assert.match(w.show("career", "story"), /Break taken.*What came of it.*Energy \+18/s);
  w.close();
  lab.stop();
});

test("timeline • every line of it has German words and is in the four language packs", () => {
  const src = fs.readFileSync(path.join(__dirname, "../core/plugins/road-to-pro/story.js"), "utf8");
  for (const [en, de] of Object.entries(Words.STORY)) {
    assert.ok(Words.known(en), en);
    assert.doesNotMatch(de, /ß/);
    for (const l of ["fr", "pl", "pt", "ru"]) assert.ok(JSON.parse(fs.readFileSync(path.join(__dirname, `../core/plugins/lang-${l}/${l}.json`), "utf8")).core[en], `${l}: ${en}`);
  }
  for (const line of ["Kestrel want to sign you", "A, B want to sign your team", "Old Foxes want mirow for a tryout", "mirow has 1390 MMR, you have 1500", "mirow stays for now", "mirow stays with you", "mirow leaves the team", "Kestrel signed you", "Kestrel will stay away for 30 days.", "Trial with Kestrel", "Trial · Walk away", "Contract offer · Decline", "No comment · Kestrel interested in nova"]) assert.ok(Words.known(line), line);
  assert.ok(src.length && Board.build);
});
