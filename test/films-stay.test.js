"use strict";
// A press on a small button (a mark, a name, a like) or a timer never starts a film, a stream or a picture anew: clips,
// montage, the menu's clips page, somebody else's video or stream, the user's own stream. And nothing that is content
// stands still because Windows' animations are off (many players switch them off for speed).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { loadWindow, byKey, text } = require("../sdk/testing");
const R = require("../core/plugins/clips/rules");

const PLUGINS = path.join(__dirname, "..", "core", "plugins");
const settle = (ms = 15) => new Promise((ok) => setTimeout(ok, ms));
/** videos of the fake page can be played and stopped like real ones */
function movies(win, t) {
  const make = document.createElement;
  document.createElement = /** @type {any} */ (function (/** @type {any[]} */ ...a) {
    const el = make.apply(document, /** @type {any} */ (a));
    if (String(a[0]).toLowerCase() === "video") {
      el.paused = true;
      el.currentTime = 0;
      el.play = () => ((el.paused = false), Promise.resolve());
      el.pause = () => void (el.paused = true);
    }
    return el;
  });
  t.after(() => ((document.createElement = make), win.leave(), win.restore()));
}

// ------------------------------------------------------------------ clips

test("clips: a mark, a name, a switch and a redraw of the hub leave the film alone; a deleted clip leaves the monitor", async (t) => {
  const clip = (id, over) => ({ id, at: 1, kind: "goal", kinds: ["goal"], name: "Goal", q: 0.6, player: "Nova", score: [2, 1], match: "Home – Away", event: "", date: "2026-05-10", dur: 12, peak: 8, star: false, mb: 9, thumb: null, own: "", parts: [{ src: `file:///${id}.webm`, in: 0, out: 12 }], ...over });
  let clips = [clip("aaaaaa"), clip("bbbbbb")];
  const view = () => ({ ok: true, rules: R.MONTAGE, project: {}, kinds: "all", available: true, on: true, recording: false, sound: false, problem: null, quality: { h: 1080, fps: 60 }, auto: { size: 1080, fps: 60 }, sizes: [720, 1080], rates: [30, 60], limits: { min: 1, max: 20 }, keep: 20, music: [], montages: [], best: [], job: null, used: 0, usedMb: 0, maxGb: 5, folder: "Videos", clips });
  const did = [];
  const win = loadWindow(path.join(PLUGINS, "clips"), { snapshot: null, language: "en", choose: (d) => d.options.find((x) => x.value).value, invoke: async (n, p) => {
    if (n === "view") return view();
    did.push(n);
    if (n === "star") clips = clips.map((c) => (c.id === p.id ? { ...c, star: !c.star } : c));
    if (n === "rename") clips = clips.map((c) => (c.id === p.id ? { ...c, own: p.name } : c));
    if (n === "delete") clips = clips.filter((c) => c.id !== p.id);
    return { ok: true };
  } });
  movies(win, t);
  const el = document.createElement("div");
  const off = win.tabs.get("clips.main").render(el, {});
  t.after(() => off());
  await settle();
  const tile = (id) => byKey(el, "cl/c/" + id)[0];
  const film = () => el.querySelector(".cl-monitor").querySelector("video");
  tile("aaaaaa").click();
  const v = film();
  assert.ok(v, "the clip is on the monitor");
  v.paused = false;
  v.currentTime = 4.5;
  const same = (what) => assert.ok(film() === v && !v.paused && v.currentTime === 4.5, `${what}: the film runs on`);
  byKey(el, "cl/star")[0].click(); // (the very first press after a clip was picked: this one started it anew)
  await settle();
  assert.ok(clips[0].star);
  same("marked");
  const name = byKey(el, "cl/name")[0];
  const field = name.tagName === "INPUT" ? name : name.querySelector("input");
  field.value = "Best one";
  field.dispatchEvent({ type: "change", target: field });
  await settle();
  same("renamed");
  assert.equal(off.refresh(), true, "the hub's page is drawn anew: it only fills in what is new");
  await settle();
  same("the hub's page");
  // the same clip as a scene, moved in the timeline
  byKey(el, "cl/p/")[0].click();
  byKey(el, "cl/p/")[1].click();
  el.querySelectorAll(".cl-item")[0].click();
  const scene = film();
  assert.ok(scene !== v);
  byKey(el, "cl/right")[0].click();
  await settle();
  off.refresh();
  await settle();
  assert.ok(film() === scene, "a scene that only moved is still the same film");
  tile("bbbbbb").click();
  assert.ok(film() !== scene, "another clip is another film");
  byKey(el, "cl/del")[0].click();
  await settle();
  assert.deepEqual(clips.map((c) => c.id), ["aaaaaa"], did.join());
  assert.equal(film(), null, "what was deleted does not stay on the monitor");
});

// ------------------------------------------------------------------ montage

test("montage: renaming, deleting and the timer leave the film where it is, playing or paused; a new film does not push it away", async (t) => {
  const films = [{ name: "One", file: "f1", at: 1e12, mb: 5, src: "file:///one.mp4" }, { name: "Two", file: "f2", at: 1e12, mb: 5, src: "file:///two.mp4" }];
  const view = { ok: true, game: true, ready: true, bm: true, key: "F8", seconds: 20, clips: [{ name: "Clip", file: "c1", at: 1e12, mb: 1, part: null }], films, projects: [] };
  const win = loadWindow(path.join(PLUGINS, "montage"), { snapshot: null, language: "en", choose: (d) => d.options[0].value, invoke: async (n) => (n === "view" ? { ...view, films: films.slice() } : { ok: true }) });
  movies(win, t);
  const el = document.createElement("div");
  const off = win.tabs.get("montage.main").render(el, {});
  t.after(() => off());
  await settle();
  const film = () => el.querySelector("video");
  const v = film();
  v.currentTime = 9;
  const same = (what) => assert.ok(film() === v && v.currentTime === 9 && v.getAttribute("src") === "file:///one.mp4", what);
  off.refresh();
  await settle();
  same("paused: its place is not lost");
  void v.play();
  byKey(el, "mo/cn/")[0].click();
  await settle();
  same("a name is being typed");
  const field = byKey(el, "mo/name/")[0];
  field.value = "New";
  field.dispatchEvent({ type: "keydown", key: "Enter", preventDefault() {} });
  await settle();
  same("renamed");
  films.unshift({ name: "Zero", file: "f0", at: 2e12, mb: 5, src: "file:///zero.mp4" });
  off.refresh();
  await settle();
  same("a film that was just made");
  assert.equal(v.paused, false);
  byKey(el, "mo/f/Two")[0].click();
  await settle();
  assert.ok(film() !== v && film().getAttribute("src") === "file:///two.mp4", "another one was chosen");
});

// ------------------------------------------------------------------ the menu's clips page

test("the menu's clips page: the same clip is the same film, however often the page is drawn; left and opened again it starts from the front", () => {
  const src = fs.readFileSync(path.join(PLUGINS, "ingame", "ui", "p-creator.js"), "utf8").replace(/\r\n/g, "\n");
  const from = src.indexOf("  /** the film that is looked at");
  const to = src.indexOf("  function clips(v, page)", from);
  assert.ok(from > 0 && to > from);
  const made = [];
  const player = (parts) => {
    const on = {};
    const v = { parts, isConnected: true, paused: false, addEventListener: (n, f) => (on[n] = f), pause: () => (v.paused = true), removeAttribute() {}, on };
    return made.push(v), v;
  };
  const film = new Function("X", "h", src.slice(from, to) + "\nreturn film;")(() => ({ player }), (_tag, _p, v) => ({ v }));
  const a = film([{ src: "a", in: 0 }]);
  for (let i = 0; i < 5; i++) assert.ok(film([{ src: "a", in: 0 }]) === a, "a mark, a number, half a minute");
  const b = film([{ src: "b", in: 0 }]);
  assert.ok(b !== a && made[0].paused, "the one before is silent");
  made[1].isConnected = false;
  made[1].on.pause();
  assert.ok(film([{ src: "b", in: 0 }]) !== b);
  assert.equal(made.length, 3);
});

// ------------------------------------------------------------------ YouTube and Twitch

/** somebody else's video or stream */
async function watching(t, site, x, plugins = {}) {
  const win = loadWindow(path.join(PLUGINS, "creator-hub"), { snapshot: { live: null }, language: "en", invoke: async () => ({ ok: false }) });
  t.after(() => (win.leave(), win.restore()));
  const S = require("../core/plugins/creator-hub/sites");
  win.ctx.plugins = { get: (id) => plugins[id] || null };
  const one = { id: "x1", title: "A title", by: { kind: "creator", id: 5, name: "Musty", handle: "musty", size: 1000 }, follow: false, liked: false, said: "", talk: [], full: false, views: 100, viewers: 50, age: 0, secs: 90, cover: null, rl: true, ...x };
  const list = [one];
  const world = () => ({ ok: true, videos: site === "youtube" ? list.slice() : [], live: site === "twitch" ? list.slice() : [], talk: ["nice", "ok"], chat: ["gg", "wp", "lol"] });
  const api = S.create(win.ctx, {
    nav: () => ({ open() {} }), view: () => ({ me: { handle: "nova" } }), artwork: () => document.createElement("canvas"), face: () => document.createElement("i"), compact: String, ago: String, clock: String, live: () => null, nameColor: () => "#fff", ownTile: () => null,
    invoke: async (n, q) => {
      if (n !== "world.do") return world();
      if (q.act === "follow") one.follow = !one.follow;
      if (q.act === "like") one.liked = !one.liked;
      if (q.act === "say") site === "youtube" ? (one.said = q.text) : (one.talk = [...one.talk, { who: "me", text: q.text }, { who: "host", name: "Musty", text: "hi!" }]);
      return { ok: true };
    },
  });
  const body = document.createElement("div");
  document.body.append(body);
  const end = await api.watch(body, { id: "x1" }, 0, {}, { id: site });
  t.after(() => (end(), body.remove()));
  return { body, one, list, end };
}

test("YouTube: like, subscribe and comment change their own button and line, the picture and the other comments stay", async (t) => {
  const g = await watching(t, "youtube", {});
  const keep = [g.body.querySelector(".sv-pic"), g.body.querySelector("h2"), ...g.body.querySelectorAll(".sv-c")];
  const there = (what) => {
    const now = new Set(g.body.all());
    assert.ok(keep.every((x) => now.has(x)), what);
  };
  byKey(g.body, "sv/say")[0].value = "half a sen";
  byKey(g.body, "sv/like")[0].click();
  await settle();
  assert.match(byKey(g.body, "sv/like")[0].className, /\bon\b/);
  there("like");
  byKey(g.body, "sv/follow")[0].click();
  await settle();
  assert.match(text(byKey(g.body, "sv/follow")[0]), /Subscribed/);
  there("subscribe");
  assert.equal(byKey(g.body, "sv/say")[0].value, "half a sen", "what is being written stays in the field");
  byKey(g.body, "sv/say")[0].value = "great one";
  byKey(g.body, "sv/send")[0].click();
  await settle();
  there("comment");
  assert.match(text(g.body), /@nova\s*great one/);
  assert.equal(byKey(g.body, "sv/say")[0].value || "", "");
});

test("Twitch: the stream stays on screen and the chat goes on; what was written comes in once, also with a match in it", async (t) => {
  for (const match of [false, true]) {
    let opened = 0, closed = 0;
    const g = await watching(t, "twitch", { watch: match }, { "stream-watch": { open: () => (opened++, { el: Object.assign(document.createElement("div"), { className: "player" }), panel: null, close: () => closed++ }) } });
    const picture = g.body.querySelector(match ? ".player" : ".sv-pic");
    const chat = g.body.querySelector(".sv-lines");
    const first = chat.childNodes[0];
    assert.ok(picture && chat.childNodes.length >= 12);
    byKey(g.body, "sv/follow")[0].click();
    await settle();
    byKey(g.body, "sv/say")[0].value = "hello";
    byKey(g.body, "sv/send")[0].click();
    await settle();
    byKey(g.body, "sv/follow")[0].click();
    await settle();
    assert.ok(g.body.querySelector(match ? ".player" : ".sv-pic") === picture, "the same picture");
    assert.ok(g.body.querySelector(".sv-lines") === chat && chat.childNodes[0] === first, "the same chat");
    assert.equal(text(chat).split("hello").length, 2, "once");
    assert.equal(text(chat).split("hi!").length, 2);
    assert.equal(opened, match ? 1 : 0);
    // the stream ends while somebody watches
    g.list.length = 0;
    byKey(g.body, "sv/follow")[0].click();
    await settle();
    assert.match(text(g.body), /This stream is over/);
    assert.equal(closed, match ? 1 : 0, "its player does not run on unseen");
  }
});

test("the user's own stream: the picture is built once, only its numbers change", async (t) => {
  const live = { title: "Grind", viewers: 40, peak: 40, follows: 0, subs: 0, games: 0, wins: 0, chat: [], bets: [] };
  const set = { by: "total", rows: [], mine: null, count: 0 };
  const data = { ok: true, me: { kind: "player", id: 10, name: "You", handle: "you", club: "", verified: false, reach: { y: 1, youtube: 1, twitch: 1 }, total: 3 }, ranking: set, youtube: { subs: 1, videos: 0, list: [], ideas: [] }, twitch: { followers: 1, streams: 0, live, past: [], raidTargets: [] } };
  const src = fs.readFileSync(path.join(PLUGINS, "creator-hub", "ui.js"), "utf8").replace(/\r\n/g, "\n");
  const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)));
  const win = loadWindow(path.join(PLUGINS, "creator-hub"), { snapshot: { live: null }, language: "en", invoke: async () => data });
  t.after(() => win.restore());
  const { h } = win.ctx.dom;
  const fill = (_de, en, v) => String(en).replace(/\{(\w+)\}/g, (_m, k) => (v ? v[k] : ""));
  const now = { live: { ...live } };
  const picture = document.createElement("div");
  const draw = new Function("h", "t", "compact", "meFace", "picture", "v", "now", `${cut("  function stage(v, live, big) {", "  function liveCard(v)")}\nconst run = (live) => { ${cut("    function drawPicture() {", "    function drawStats() {")}\n drawPicture(); };\nreturn () => run(now.live);`)(h, fill, String, () => h("b", { class: "face" }), picture, data, now);
  draw();
  const stage = picture.querySelector(".shb-stage");
  const face = picture.querySelector(".face");
  now.live = { ...live, viewers: 55, title: "Grind 2" };
  draw();
  assert.ok(picture.querySelector(".shb-stage") === stage && picture.querySelector(".face") === face, "not built again every few seconds");
  assert.match(text(picture), /55 viewers.*Grind 2/);
  now.live = { ...live, viewers: 60, games: 1, wins: 1 };
  draw();
  assert.match(text(picture), /60 viewers.*1 games · 1 wins/, "the first game brings its line");
  const second = picture.querySelector(".shb-stage");
  now.live = { ...live, viewers: 61, games: 2, wins: 1 };
  draw();
  assert.ok(picture.querySelector(".shb-stage") === second);
  assert.match(text(picture), /2 games · 1 wins/);
});

// ------------------------------------------------------------------ Windows' switch for animations

test("only decoration asks Windows whether it may move; what is content moves", () => {
  // what stands here was looked at: it is decoration (a shine, a pulse, something sliding in). Anything new that asks:
  // is it what one looks at (a film, a title's effect, something that says it is working)? Then it must not ask.
  const DECORATION = {
    "career-sync/style.css": 1, "career-sync/ui.js": 1, // cards rising, a live badge's glow
    "ranked/ui.js": 1, // the dashed circle "ask a friend"
    "road-to-pro/discord-ui.js": 1, "road-to-pro/styles.js": 2, // a message sliding in, hover, a halo
    "squad-cards/cards.css": 1, // the shine on a card
  };
  const found = {};
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.(js|css|html)$/.test(f.name)) {
        const n = (fs.readFileSync(p, "utf8").match(/prefers-reduced-motion: reduce\)/g) || []).length;
        if (n) found[path.relative(PLUGINS, p).replace(/\\/g, "/")] = n;
      }
    }
  };
  walk(path.join(__dirname, "..", "core"));
  assert.deepEqual(found, DECORATION);
});

test("Y's own windows begin below the bars of the browser", () => {
  const css = fs.readFileSync(path.join(PLUGINS, "browser", "browser.css"), "utf8");
  assert.match(css, /html\.bb-open\.bb-y \.xm-wrap[^{]*\{[^}]*padding-top: calc\(var\(--bb-y\) \+ var\(--bb-bars\)/);
  assert.match(css, /html\.bb-open\.bb-y \.xm-wrap[^{]*\.xm[^{]*\{[^}]*max-height: calc\(100vh/);
});
