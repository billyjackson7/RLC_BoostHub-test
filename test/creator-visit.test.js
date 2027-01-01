"use strict";

/** In somebody else's stream (core/plugins/creator-hub/visit.js): what is answered, to whom, and a stream together. */

const test = require("node:test");
const assert = require("node:assert/strict");
const V = require("../core/plugins/creator-hub/visit");

const dice = (seed) => () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);

test("what a message is about, in German and English", () => {
  const of = Object.entries({ "Wie machst du das?": "question", "what sens do you use": "question", "GG": "gg", "hallo zusammen": "duo", "hey": "hello", "that was insane": "praise", "du bist so schlecht": "rude", "lust auf 2s?": "duo", "ich esse Pizza": "talk", "": "talk" });
  for (const [text, kind] of of) assert.equal(V.about(text), kind, text);
});

test("a star is answered nearly always, a stranger in a big stream hardly ever, a second message less", () => {
  const share = (o) => {
    const rand = dice(3);
    let n = 0;
    for (let i = 0; i < 1500; i++) n += V.answer({ text: "hey", viewers: 4000, size: 900000, fans: 0, relation: 0, n: 0, rand, ...o }).host ? 1 : 0;
    return n / 1500;
  };
  assert.ok(share({}) < 0.25);
  assert.ok(share({ fans: 900000 }) > 0.65);
  assert.ok(share({ viewers: 12 }) > share({}) + 0.2, "a small stream sees everybody");
  assert.ok(share({ fans: 900000, n: 3 }) < share({ fans: 900000 }));
});

test("the chat goes wild for a known name, and turns on somebody rude", () => {
  const rand = dice(8);
  const a = V.answer({ text: "hey", viewers: 5000, size: 1, fans: 500000, relation: 0, n: 0, rand });
  assert.ok(a.chat.some((x) => V.CHAT.known.includes(x)));
  const b = V.answer({ text: "you are trash", viewers: 5000, size: 1, fans: 100, relation: 0, n: 0, rand });
  assert.ok(b.warm < 0 && b.chat.every((x) => V.CHAT.rude.includes(x)));
  for (const list of [...Object.values(V.HOST), ...Object.values(V.CHAT)].flat()) assert.equal((list.de.match(/\{\w+\}/g) || []).join(), (list.en.match(/\{\w+\}/g) || []).join());
});

test("a stream together: the size counts, a friendship more; a big partner brings many", () => {
  const c = (mine, size, relation = 0) => V.duoChance({ mine, size, relation });
  assert.ok(c(100, 1000000) < 0.05 && c(100000, 1000) > 0.8);
  assert.ok(c(1000, 100000, 60) > c(1000, 100000) + 0.3);
  assert.ok(V.duoBoost(100, 900000) > 1.8 && V.duoBoost(100, 900000) <= 2.5);
  assert.ok(V.duoBoost(900000, 100) >= 1.25);
});
