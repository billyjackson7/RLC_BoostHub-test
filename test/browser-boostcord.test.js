"use strict";
// Discord with the real chats (core/plugins/browser/boostcord.js over core/plugins/social/ui.js), without the side
// panel: what arrives shows, a conversation that is gone is asked for once, and nothing is drawn anew for nothing.

const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const T = require("../sdk/testing");
const dom = require("../core/renderer/dom");

const ROOT = path.join(__dirname, "..", "core", "plugins");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const noop = () => {};

function desk() {
  T.loadWindow(path.join(ROOT, "region-stats"), { language: "en", snapshot: { on: true } }); // (for its DOM)
  if (!global.requestAnimationFrame) global.requestAnimationFrame = (f) => setTimeout(f, 0);
  const calls = [];
  const talkOf = { messages: [{ by: "them", from: 7, name: "Friend", text: "hello from a friend" }], last: { id: "a", text: "hi", at: 1 } };
  const v = { on: true, people: [{ me: true, pid: 1 }, { id: 7, pid: 7, name: "Friend", online: true, team: 1 }], team: { id: 2, name: "X" }, talks: [{ key: "p7", name: "Friend", unread: 0, last: talkOf.last }] };
  global.RLC = { ingame: { club: noop }, together: { face: () => null, v, on: noop, talk: async (k) => (calls.push("talk " + k), { ok: true, messages: talkOf.messages }), say: async () => ({ ok: true }) } };
  const own = { addSideTab: noop, sideOpen: false, sideTab: null, addStyle: () => noop, money: String };
  const ui = new Proxy(own, { get: (o, k) => (k in o ? o[k] : typeof k === "string" ? noop : undefined) });
  const ctx = {
    id: "social", log: { info: noop, warn: noop, error: noop, debug: noop }, t: (x) => (typeof x === "string" ? x : x.en), dom, icon: () => dom.h("i"), i18n: { language: () => "en", add: noop }, ui,
    settings: { get: () => undefined, onChange: noop }, events: { on: noop, emit: noop }, on: noop, hooks: { after: noop, around: noop, before: noop }, input: {}, focus: {}, snapshot: () => ({ on: true, unread: 0, open: 1 }),
    game: { has: () => false, get: () => undefined, set: noop, snapshot: () => ({ career: { currentDate: "2026-01-01" }, rlcCore: { plugins: {} } }), render: noop, refresh: async () => {} },
    invoke: async (a) => {
      calls.push(a);
      if (a === "view") return { ok: true, people: {}, threads: [{ pid: 9, name: "Gone", unread: 0, last: "2026-01-01", preview: null }], open: [{ kind: "party", pid: 5, id: 1, name: "Inviter", modeName: "2v2", until: "x" }] };
      return { ok: false, error: "player" };
    },
  };
  ctx.socialReader = require("../core/plugins/social/reader.js");
  // (its look for news every few seconds must not keep the test alive)
  const every = global.setInterval;
  global.setInterval = (f, ms) => every(f, ms).unref();
  try {
    require("../core/plugins/social/ui.js")(ctx);
  } finally {
    global.setInterval = every;
  }
  const bc = require("../core/plugins/browser/boostcord.js").createBoostcord(ctx, { onGo: (p, x) => bc.show(p, x) });
  const tab = dom.h("div", { class: "bb-view on" }, bc.root);
  document.body.append(tab);
  const [, side, talk] = bc.root.childNodes;
  const [rail, list] = side.childNodes;
  return { bc, calls, talkOf, v, rail, list, talk, tab };
}

test("Discord: a friend's messages and the invites show with the side panel closed; a new line comes by itself", async () => {
  const d = desk();
  d.bc.show("");
  await sleep(40);
  d.bc.show("dm", { group: "friends", key: "talk/p7", name: "Friend" });
  await sleep(80);
  assert.match(d.talk.textContent, /hello from a friend/);
  // the next look finds a new line
  d.talkOf.messages = [...d.talkOf.messages, { by: "them", from: 7, name: "Friend", text: "are you there" }];
  d.v.talks[0].last = { id: "b", text: "are you there", at: 2 };
  await d.bc.load();
  await sleep(80);
  assert.match(d.talk.textContent, /are you there/);
  d.bc.show("invites");
  await sleep(120);
  assert.match(d.talk.textContent, /Inviter/);
  d.tab.remove();
});

test("Discord: a conversation nobody can read any more is asked for once and says so", async () => {
  const d = desk();
  d.bc.show("");
  await sleep(40);
  d.calls.length = 0;
  d.bc.show("dm", { group: "friends", key: "p/9", name: "Gone" });
  await sleep(300);
  assert.equal(d.calls.filter((x) => x === "thread").length, 1);
  assert.ok(d.calls.filter((x) => x === "view").length <= 3, String(d.calls.length));
  assert.match(d.talk.textContent, /This conversation is gone/);
  // picked again it is tried again
  d.bc.show("dm", { group: "friends", key: "p/9", name: "Gone" });
  await sleep(80);
  assert.equal(d.calls.filter((x) => x === "thread").length, 2);
  d.tab.remove();
});

test("Discord: the lists are drawn anew only when something in them changed", async () => {
  const d = desk();
  d.bc.show("");
  await sleep(40);
  const [row, group] = [d.list.childNodes[0], d.rail.childNodes[1]];
  await d.bc.load();
  assert.equal(d.list.childNodes[0], row);
  assert.equal(d.rail.childNodes[1], group);
  d.v.talks[0].unread = 2;
  await d.bc.load();
  assert.notEqual(d.list.childNodes[0], row);
  d.tab.remove();
});
