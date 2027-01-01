"use strict";

// The speed of the stream chat (issue 229): creator-hub/speed.js and what main.js makes of it.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { loadMain } = require("../sdk/testing");
const SPEED = require("../core/plugins/creator-hub/speed");
const S = require("../core/plugins/creator-hub/streams");

const DIR = path.join(__dirname, "..", "core", "plugins", "creator-hub");
const MIN = 60000;
const rng = (seed = 5) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/** a stream told by a clock of the test's own: nothing waits, the same evening every time */
async function evening(t, o, tell) {
  let now = 1.8e12;
  t.mock.method(Date, "now", () => now);
  t.mock.method(Math, "random", rng());
  const main = loadMain(DIR);
  const state = main.newCareer({ currentDate: "2026-03-10" });
  state.players[0].followers = o.viewers * 30;
  const sent = [];
  main.services.set("bm-plugin", { state: () => ({ alive: true, where: o.where || "match" }), send: (c, p) => (c === "stream" && p.on && sent.push({ at: now, lines: p.lines, overlay: p.overlay }), true) });
  if (o.ai) main.services.set("ai-writer", o.ai);
  for (const [k, v] of Object.entries({ ...(o.speed ? { chatSpeed: o.speed } : null), ...o.settings })) main.ctx.settings.set(k, v);
  const live = await main.invoke("tw.live", { title: "x" });
  assert.equal(live.ok, true, live.error);
  const api = main.instance;
  const tw = api.channels(state).twitch;
  tw.status = "affiliate";
  const seen = new Map();
  const look = () => {
    for (const l of api.chatLog()) if (!seen.has(l.id)) seen.set(l.id, { ...l, at: now });
  };
  const go = async (ms) => {
    for (const end = now + ms; now < end; ) {
      now += 100;
      const at = now - 1.8e12;
      const n = SPEED.clean(main.ctx.settings.get("chatSpeed"));
      if (at % 1000 === 0) (api.pumpWaves(), api.slowBeat(), api.lifeNow() && api.lifeNow().pump());
      if (SPEED.BEAT[n] && at % SPEED.BEAT[n] === 0) api.flowBeat();
      if (at % 3000 === 0) ((tw.live.viewers = o.viewers), api.beat());
      if (o.ai) await null;
      look();
    }
  };
  look();
  try {
    return await tell({ main, api, state, tw, go, sent, lines: () => [...seen.values()], now: () => now });
  } finally {
    api.deactivate();
  }
}
const perMinute = (t, speed, viewers) => evening(t, { speed, viewers }, async (e) => (await e.go(3 * MIN), e.lines().length / 3));

test("the setting: five steps, 3 is the default, a slider with \"/5\" behind it and no explaining text", () => {
  const s = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8")).settings.filter((x) => x.key === "chatSpeed");
  assert.equal(s.length, 1);
  const { type, min, max, step, unit, description } = s[0];
  assert.deepEqual([type, min, max, step, s[0].default, unit, description], ["number", 1, 5, 1, SPEED.NORMAL, "/5", undefined]);
  assert.deepEqual([undefined, null, 0, 9, "x", 1, "4", 5].map(SPEED.clean), [3, 3, 3, 3, 3, 1, 4, 5]);
});

for (const viewers of [25, 800, 12000])
  test(`lines a minute with ${viewers} viewers: every step is faster than the one before; 1 can be read, 5 flies`, async (t) => {
    const n = [];
    for (const speed of [1, 2, 3, 4, 5]) (n.push(await perMinute(t, speed, viewers)), t.mock.restoreAll());
    for (let i = 1; i < 5; i++) assert.ok(n[i] > n[i - 1], `${n.map(Math.round)}`);
    assert.ok(n[0] <= 16, `1: ${n[0]}`);
    assert.ok(n[1] <= 24, `2: ${n[1]}`);
    assert.ok(n[4] >= 330 && n[4] <= 560, `5: ${n[4]}`);
  });

test("the default is the chat as it was: 3 and never touched are the same lines at the same time, nothing is held or added", async (t) => {
  const tell = async (e) => {
    await e.go(MIN);
    e.api.onScore({ my: 0, their: 0, start: true });
    await e.go(20000);
    e.api.onScore({ my: 1, their: 0 });
    await e.go(MIN);
    assert.ok(e.lines().every((l) => !l.flow));
    // what goes to Rocket League: the last sixteen, with the user's own seconds
    const last = e.sent[e.sent.length - 1];
    assert.ok(last.lines.length > 10 && last.lines.every((l, i) => !i || l.id === last.lines[i - 1].id + 1));
    assert.equal(last.overlay.seconds, 15);
    return JSON.stringify([e.lines(), e.sent]);
  };
  const bare = await evening(t, { viewers: 800 }, tell);
  t.mock.restoreAll();
  assert.equal(await evening(t, { viewers: 800, speed: 3 }, tell), bare);
});

test("slow: one line at a time with a pause; what the streamer writes stands there at once, the answers all come", async (t) => {
  for (const speed of [1, 2]) {
    await evening(t, { speed, viewers: 5000, settings: { streamEvents: "off" } }, async (e) => {
      await e.go(MIN);
      const before = e.lines().length;
      const r = await e.main.invoke("tw.say", { text: "hello chat", since: 0 });
      assert.ok(r.live.chat.some((l) => l.kind === "streamer" && l.text === "hello chat"));
      assert.equal(r.live.speed, speed);
      await e.go(40000);
      const after = e.lines().slice(before);
      assert.ok(after.filter((l) => l.to).length >= 2, "people answer");
      const own = after.find((l) => l.kind === "streamer");
      const rest = e.lines().filter((l) => l !== own);
      for (let i = 1; i < rest.length; i++) assert.ok(rest[i].at - rest[i - 1].at >= SPEED.PAUSE[speed].keep / 2, `${rest[i].at - rest[i - 1].at} ms between two lines`);
    });
    t.mock.restoreAll();
  }
});

test("slow: a goal is answered at once, late talk is left out, and nothing that matters is", () => {
  const g = SPEED.createGate();
  g.offer({ name: "a", text: "1", kind: "chat" }, 0);
  assert.equal(g.next(1, 0).text, "1");
  g.offer({ name: "b", text: "small talk", kind: "chat" }, 1000);
  g.offer({ name: "c", text: "GOAL", kind: "goalFor" }, 2000);
  for (let i = 0; i < 20; i++) g.offer({ name: "d" + i, text: "W", kind: "wave" }, 2000 + i);
  assert.equal(g.full(1, 2100), true);
  assert.equal(g.next(1, 6900), null);
  assert.equal(g.next(1, 7000).text, "GOAL");
  assert.equal(g.next(1, 60000), null, "what is old does not come late");
  for (const [i, kind] of ["sub", "bits", "bet", "ask", "raid", "poll"].entries()) g.offer({ name: "", text: String(i), kind }, 60000);
  g.offer({ name: "m", text: "mod", kind: "chat", badges: ["mod"] }, 60000);
  const got = [];
  for (let now = 60000; now < 90000; now += 1000) for (let l = g.next(1, now); l; l = g.next(1, now)) got.push(l.text);
  assert.deepEqual(got, ["0", "1", "2", "3", "4", "5", "mod"]);
});

test("fast: what matters stands still in Rocket League while the rest goes by, and never more than fits", async (t) => {
  await evening(t, { speed: 5, viewers: 3000, settings: { streamEvents: "off", overlaySeconds: 5 } }, async (e) => {
    await e.go(5000);
    const svc = e.main.services.get("creator-hub");
    assert.equal(svc.guestChat("Nova", "nice one"), true);
    const from = e.now();
    await e.go(12000);
    const shown = e.sent.filter((s) => s.at >= from && s.lines.some((l) => /nice one/.test(l.text))).map((s) => s.at);
    assert.ok(shown[shown.length - 1] - shown[0] >= SPEED.HOLD.least - 400, "the friend's line can be read");
    assert.ok(e.sent.every((s) => s.lines.length <= 16));
    const fast = e.sent.filter((s) => s.at >= from);
    assert.ok(fast.every((s) => s.lines.length <= 5 && s.overlay.seconds >= 10));
    assert.ok(fast.length <= 12 * 4.5, `${fast.length} messages to Rocket League in 12 s`);
    assert.ok(e.api.chatLog().length <= 300);
  });
});

test("fast: answers, subs, bits, predictions and a moderator each stand long enough, also when many come at once", () => {
  const h = SPEED.createHold();
  const all = ["sub", "bits", "bet", "ask", "hype"].map((kind) => ({ name: "", text: kind, kind }));
  all.push({ name: "m", text: "mod", kind: "chat", badges: ["mod"] }, { name: "x", text: "answer", kind: "chat", to: "you" }, { name: "z", text: "pro", kind: "chat", badges: ["verified"] });
  for (const l of all) h.add(l, 0);
  h.add({ name: "y", text: "lol", kind: "chat" }, 0);
  h.add({ name: "y", text: "W", kind: "wave", badges: ["mod"] }, 0);
  const time = new Map();
  for (let now = 0; now < 30000; now += 100) {
    const rows = h.rows(3, now);
    assert.ok(rows.length <= 3);
    for (const l of rows) time.set(l.text, (time.get(l.text) || 0) + 100);
  }
  assert.deepEqual([...time.keys()].sort(), all.map((l) => l.text).sort());
  for (const [k, ms] of time) assert.ok(ms >= SPEED.HOLD.least, `${k}: ${ms} ms`);
  assert.equal(h.empty(), true);
});

test("fast: nobody looks, nobody writes; a page or Rocket League looks, and it flies", async (t) => {
  await evening(t, { speed: 5, viewers: 800, where: "menu" }, async (e) => {
    await e.go(20000);
    assert.equal(e.lines().filter((l) => l.flow).length, 0);
    for (let i = 0; i < 4; i++) {
      const r = await e.main.invoke("tw.tick", { since: 0 });
      assert.ok(r.live.chat.length <= SPEED.AT_ONCE);
      await e.go(2500);
    }
    assert.ok(e.lines().filter((l) => l.flow).length > 40);
  });
});

test("the speed changes in the middle of a stream: at once, and what waited is not lost", async (t) => {
  await evening(t, { speed: 1, viewers: 3000, settings: { streamEvents: "off" } }, async (e) => {
    await e.go(10000);
    await e.main.invoke("tw.say", { text: "hello", since: 0 });
    await e.go(3000);
    const n = e.lines().length;
    e.main.ctx.settings.set("chatSpeed", 5);
    await e.go(5000);
    assert.ok(e.lines().length - n > 20, "flies");
    e.main.ctx.settings.set("chatSpeed", 1);
    const m = e.lines().length;
    await e.go(10000);
    assert.ok(e.lines().length - m <= 5, "slow again");
  });
});

test("the player's AI is never asked more often, and never told what the crowd of a fast chat writes", async (t) => {
  const asked = {};
  for (const speed of [1, 3, 5]) {
    const talk = [];
    const ai = { ready: () => ({ online: true, rests: false }), release: () => {}, chat: (_s, c) => (talk.push(c), { cancel() {}, lines: Promise.resolve(Array.from({ length: 10 }, (_, i) => ({ name: "v", text: `own words ${talk.length} ${i}` }))) }) };
    await evening(t, { speed, viewers: 800, ai, settings: { chatAi: true } }, async (e) => {
      await e.go(3 * MIN);
      const flow = new Set(e.lines().filter((l) => l.flow).map((l) => `${l.name}: ${l.text}`));
      assert.ok(talk.every((c) => c.recentChat.every((l) => !flow.has(l))));
    });
    t.mock.restoreAll();
    asked[speed] = talk.length;
  }
  assert.ok(asked[3] > 0 && asked[5] <= asked[3] && asked[1] <= asked[3], JSON.stringify(asked));
});

test("the crowd: words that are there already, in both languages, no open places; emotes and spam only where they are wanted", () => {
  const rand = rng(3);
  for (const lang of ["de", "en"]) {
    const o = { viewers: 5000, lang, name: "ikwy", cast: [{ name: "modi", role: "mod", badges: ["mod"] }], said: new Set() };
    for (const trigger of ["", "goalFor", "goalAgainst", "overtime", "win"]) {
      const l = S.flow({ ...o, n: 120, trigger, match: { my: 1, their: 1 } }, rand);
      assert.ok(l.length >= 110, `${trigger}: ${l.length}`);
      assert.ok(l.every((x) => x.flow && x.name && x.name !== "modi" && !/[{}ß]/.test(x.text) && !SPEED.keeps(x)));
      assert.ok(new Set(l.map((x) => x.text)).size > 60, "not the same words all the time");
    }
    assert.ok(S.flow({ ...o, n: 200, trigger: "win", emotes: false, waves: false }, rand).every((x) => x.kind === "chat"));
    assert.ok(S.flow({ ...o, n: 50, only: true }, rand).every((x) => x.kind === "emote"));
  }
});

test("a friend's stream: of a fast chat what matters goes over first; who wants it slow reads it slowly", async (t) => {
  await evening(t, { speed: 5, viewers: 3000, settings: { streamEvents: "off" } }, async (e) => {
    await e.go(8000);
    const svc = e.main.services.get("creator-hub");
    svc.guestChat("Nova", "hi there");
    await e.go(1000);
    const x = svc.lines(4);
    assert.equal(x.lines.length, 4);
    assert.ok(x.lines.some((l) => l.text === "hi there"));
    assert.ok(x.lines.every((l, i) => !i || l.id > x.lines[i - 1].id));
  });
  t.mock.restoreAll();
  let now = 1.8e12;
  t.mock.method(Date, "now", () => now);
  const got = {};
  for (const speed of [1, 3]) {
    const main = loadMain(DIR);
    main.newCareer({ currentDate: "2026-03-10" });
    main.services.set("bm-plugin", { state: () => ({ alive: true, where: "match" }), send: () => true });
    main.ctx.settings.set("chatSpeed", speed);
    const ids = new Set();
    for (let i = 0; i < 15; i++, now += 4000) {
      main.services.get("creator-hub").mateStream("Nova", { title: "x", viewers: 50, lines: [1, 2, 3, 4].map((k) => ({ id: i * 4 + k, name: "v" + k, text: "line " + (i * 4 + k) })) });
      for (const l of main.instance.overlayPayload(main.ctx.game.state()).lines) ids.add(l.id);
    }
    got[speed] = ids.size;
    main.instance.deactivate();
  }
  assert.equal(got[3], 60);
  assert.ok(got[1] >= 6 && got[1] <= 9, String(got[1]));
});

test("a page that asks every few seconds: the lines come one after the other, none is lost, and it keeps few", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const shown = [];
  let pictures = 0;
  const d = SPEED.createDrip((l) => (pictures++, shown.push(...l)), 2500, 400);
  d.add(Array.from({ length: 18 }, (_, i) => i));
  t.mock.timers.tick(400);
  assert.ok(shown.length >= 2 && shown.length <= 4);
  t.mock.timers.tick(2100);
  assert.deepEqual(shown, Array.from({ length: 18 }, (_, i) => i));
  assert.ok(pictures <= 6);
  d.add([1, 2, 3]);
  d.flush();
  assert.equal(shown.length, 21);
  const lines = Array.from({ length: 90 }, (_, i) => ({ id: i, name: "a", text: "x", kind: i === 3 ? "sub" : "chat" }));
  const few = SPEED.newest(lines);
  assert.equal(few.length, SPEED.AT_ONCE);
  assert.ok(few[0].id === 3 && few[1].id === 51);
});
