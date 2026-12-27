"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { split, indexOf, createEmotes } = require("../core/renderer/emotes");
const { listEmotes } = require("../core/boot/emotes");
const S = require("../core/plugins/creator-hub/streams");
const { tempDir } = require("./fixtures/temp");

const CORE = path.join(__dirname, "..", "core");

test("emotes: the pack is whole, small and has every name the chat uses", () => {
  const list = listEmotes(CORE);
  const names = new Set(list.map((e) => e.n));
  for (const n of ["LMAO", "Kappa", "OO", "KEKW", "OMEGALUL", "PogU", "Sadge", "CatJAM", "CAUGHT", "ICANT", "Clueless", "Aware", "Cinema", "xdd", "peepoClap", "NODDERS", "GIGACHAD", "MODS"]) assert.ok(names.has(n), n);
  for (const [trigger, set] of Object.entries(S.EMOTES)) for (const n of set) assert.ok(names.has(n), `${trigger}: ${n}`);
  for (const e of list) {
    const file = require("url").fileURLToPath(e.u);
    assert.ok(fs.statSync(file).size < 40000, file);
  }
  assert.ok(indexOf(list).get("O_O") === indexOf(list).get("OO"));
});

test("emotes: whole words in their own spelling, the rest of the line stays as it was written", () => {
  const index = indexOf([{ n: "Kappa", u: "k" }, { n: "OO", u: "o", a: ["O_O"] }]);
  const names = (text) => split(text, index).map((x) => (typeof x === "string" ? x : `[${x.n}]`));
  assert.deepEqual(names("sure Kappa nice"), ["sure ", "[Kappa]", " nice"]);
  assert.deepEqual(names("O_O OO"), ["[OO]", " ", "[OO]"]);
  assert.deepEqual(names("kappa Kappa123 Kappa!"), ["kappa Kappa123 Kappa!"]);
  assert.deepEqual(names("<img src=x onerror=alert(1)> Kappa"), ["<img src=x onerror=alert(1)> ", "[Kappa]"], "markup is text");
  assert.deepEqual([names(""), names(null)], [[], []]);
  // the nodes: text is given as text, a picture that does not load becomes its name again
  const made = [];
  const h = (tag, attrs) => {
    const el = { tag, attrs, on: {}, addEventListener: (t, f) => (el.on[t] = f), replaceWith: (x) => (el.now = x) };
    made.push(el);
    return el;
  };
  const e = createEmotes({ h }, [{ n: "Kappa", u: "file:///k.svg" }], { still: () => true });
  const line = e.line("<b>x</b> Kappa");
  assert.equal(line[0], "<b>x</b> ");
  assert.equal(line[1].attrs.src, "file:///k.svg#still");
  line[1].on.error();
  assert.equal(line[1].now, "Kappa");
  assert.equal(e.picture("nope"), null);
});

test("emotes: files in the data folder take the place of ours or add new ones", () => {
  const dir = tempDir("rlc-emotes-");
  try {
    fs.mkdirSync(path.join(dir, "emotes"));
    for (const f of ["KEKW.webp", "myEmote.gif", "note.txt", "bad name.png", "x.png"]) fs.writeFileSync(path.join(dir, "emotes", f), "x");
    fs.writeFileSync(path.join(dir, "emotes", "huge.png"), Buffer.alloc(3 * 1024 * 1024));
    const list = listEmotes(CORE, dir);
    const by = (n) => list.filter((e) => e.n === n);
    assert.ok(by("KEKW").length === 1 && by("KEKW")[0].own && /KEKW\.webp\?/.test(by("KEKW")[0].u));
    assert.ok(by("myEmote")[0].own);
    for (const n of ["note", "bad name", "x", "huge"]) assert.equal(by(n).length, 0, n);
    assert.equal(listEmotes(CORE, path.join(dir, "nowhere")).length, listEmotes(CORE).length);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("emotes: the chat answers a moment with what fits it", () => {
  let s = 5;
  const rand = () => ((s = (s * 1103515245 + 12345) & 0x7fffffff), s / 0x7fffffff);
  const seen = (trigger, more) => {
    const all = new Set();
    for (let i = 0; i < 60; i++) for (const l of S.chatFor({ trigger, viewers: 4000, lang: "en", vars: { name: "ikwy", score: "2:1" }, ...more }, rand)) for (const w of l.text.split(/\s+/)) if (Object.values(S.EMOTES).flat().includes(w)) all.add(w);
    return all;
  };
  const against = seen("goalAgainst");
  assert.ok(["LMAO", "ICANT", "CAUGHT", "xdd"].filter((n) => against.has(n)).length >= 3, [...against].join());
  assert.ok(!against.has("PogU") && !against.has("GG"));
  const winner = seen("otWinner");
  assert.ok(winner.has("OO") && winner.has("Cinema") && !winner.has("Sadge"));
  assert.ok(seen("loss").has("Sadge"));
  assert.equal(seen("goalAgainst", { emotes: false }).size, 0, "switched off");
});
