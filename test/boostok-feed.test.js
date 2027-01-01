"use strict";
// BoosTok's "For you" (creator-career: endless.js, boostok.js feed, boostok-ui.js, clip.js, film-sound.js, tiktok.js): it
// never ends and shows only the game's own films; nothing of TikTok is loaded unless somebody switches it on; a press on a
// small button leaves the film alone; one notch, flick or key is one clip.

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");

const DIR = path.join(__dirname, "..", "core", "plugins", "creator-career");
const TODAY = "2026-05-20";
const settle = (ms = 15) => new Promise((ok) => setTimeout(ok, ms));

function start(over = {}, opts = {}) {
  const main = loadMain(DIR, { language: "en", ...opts });
  main.services.set("creator-hub", {
    numbers: (st) => ({ owner: { kind: "player", id: st.userPlayerId, name: "Nova", followers: 6000, teamId: st.userTeamId }, youtube: { subs: 900, videos: 2 }, twitch: { followers: 40, streams: 1 } }),
    add: () => true,
  });
  const players = [{ id: 10, name: "Nova", teamId: 1, rating: 70, followers: 6000, isUser: true }, { id: 11, name: "Mate", teamId: 1, rating: 68, followers: 9000 }];
  for (let i = 0; i < 24; i++) players.push({ id: 100 + i, name: `Pro${i}`, teamId: 2 + Math.floor(i / 3), rating: 80, followers: 1000 * (30 - i) });
  const teams = [{ id: 1, name: "Your Team", playerIds: [10, 11], colors: ["#101010", "#ffcc00"] }];
  for (let t = 2; t < 10; t++) teams.push({ id: t, name: `Club ${t}`, playerIds: players.filter((p) => p.teamId === t).map((p) => p.id), colors: ["#1e3664", "#ffffff"] });
  const state = main.newCareer({
    currentDate: TODAY, teams, players, events: [],
    fixtures: [{ id: 601, date: TODAY, homeId: 2, awayId: 3, homeWins: 1, awayWins: 0, played: true, games: [{ homeGoals: 3, awayGoals: 0, homeLines: [{ id: 100, goals: 3 }, { id: 101, assists: 3 }], awayLines: [{ id: 103, saves: 5 }] }] }],
    ...over,
  });
  return { main, state, ask: (name, q) => main.invoke(name, q) };
}
const play = (g) => {
  g.main.emit("game:match-starting", { state: g.state });
  g.main.emit("bm:match-event", { type: "kickoff" });
  g.main.emit("bm:match-event", { my: true, player: "Nova", type: "goal", left: 200, score: [1, 0] });
  g.main.emit("bm:match-event", { type: "end", score: [1, 0] });
};
async function many(g, n) {
  const out = [];
  for (let from = 0; from < n; from += 30) out.push(...(await g.ask("feed", { from, n: 30 })).list);
  return out;
}

// ------------------------------------------------------------------ what runs

test("the feed never ends: no text twice, never the same kind twice in a row, the same on the same day", async () => {
  const a = await many(start(), 900);
  assert.equal(a.length, 900);
  assert.equal(new Set(a.map((p) => p.text)).size, 900, "no text twice in an evening");
  assert.deepEqual(a.filter((p, i) => i && p.kind === a[i - 1].kind).map((p) => p.text), []);
  const { lookOf } = require("../core/plugins/creator-career/endless");
  assert.deepEqual(a.filter((p, i) => i && lookOf(p) === lookOf(a[i - 1])).map((p) => p.text), [], "two kinds told by the same film are not neighbours either");
  const de = await many(start({}, { language: "de" }), 300);
  assert.equal(new Set(de.map((p) => p.text)).size, 300, "in German too");
  for (const p of a) {
    assert.ok(p.text && !/[{}]|undefined|null/.test(p.text + p.over), p.text);
    assert.ok(p.views > 0 && p.likes <= p.views && p.date <= TODAY && p.handle && p.key !== "me");
  }
  assert.ok(new Set(a.slice(0, 60).map((p) => p.kind)).size >= 12, "many kinds of films");
  assert.ok(new Set(a.slice(0, 60).map((p) => p.key)).size >= 20, "many people");
  for (let i = 1; i < 900; i++) assert.notEqual(a[i].key, a[i - 1].key, "nobody twice in a row");
  const b = [];
  const g = start();
  for (let from = 0; from < 90; from += 7) b.push(...(await g.ask("feed", { from, n: 7 })).list);
  assert.deepEqual(b.map((p) => p.id), a.slice(0, b.length).map((p) => p.id), "however it is asked for");
  const next = start({ currentDate: "2026-05-21" });
  assert.notDeepEqual((await many(next, 30)).map((p) => p.text), a.slice(0, 30).map((p) => p.text), "another day, other films");
});

test("the feed: what the career's players posted comes first, and the user's own clips", async () => {
  const g = start();
  play(g);
  const m = (await g.ask("view")).moments[0];
  const mine = (await g.ask("post", { platform: "tiktok", moments: [m.id] })).post;
  const list = (await g.ask("feed", { from: 0, n: 20 })).list;
  assert.ok(list[0].feed, "a post of a match that was played");
  assert.equal(list.filter((p) => p.own === mine.id).length, 1);
  // posted while somebody is scrolling: it still comes
  play(g);
  const again = (await g.ask("post", { platform: "tiktok", moments: [(await g.ask("view")).moments[0].id] })).post;
  assert.ok((await g.ask("feed", { from: 20, n: 20 })).list.some((p) => p.own === again.id));
});

test("a film of the feed: liked, commented, on its maker's profile and on a page of its own, like any other clip", async () => {
  const g = start();
  const p = (await many(g, 30)).find((x) => /\|e\d+-\d+$/.test(String(x.id)));
  assert.equal((await g.ask("like", { id: p.id, on: true })).ok, true);
  assert.equal((await g.ask("comment", { id: p.id, kind: "praise" })).ok, true);
  const now = (await many(g, 30)).find((x) => x.id === p.id);
  assert.ok(now.liked && now.said && now.likes === p.likes + 1 && now.comments === p.comments + 1);
  const on = (await g.ask("profile", { handle: p.handle })).posts.find((x) => x.vid === p.vid);
  assert.ok(on && on.text === p.text && on.play === p.play, "found by its address");
  // the next day it is gone from the feed, the heart keeps it as it was
  g.state.currentDate = "2026-05-21";
  const kept = (await g.ask("profile", { key: "me" })).liked.find((x) => x.id === p.id);
  assert.ok(kept && kept.text === p.text && kept.gone);
  assert.equal((await g.ask("like", { id: "p100|e1-3", on: true })).ok, false);
});

test("every text of the films is there in German and English, without ß, and names a film that exists", () => {
  const E = require("../core/plugins/creator-career/endless");
  const Y = require("../core/plugins/creator-career/film-plays");
  const { TAGS } = require("../core/plugins/creator-career/boostok");
  const seen = new Set();
  for (const p of E.POSTS) {
    for (const x of [p.text, p.over].filter(Boolean)) {
      assert.ok(x.de && x.en && !/ß/.test(x.de), x.en);
      assert.deepEqual((x.de.match(/\{\w+\}/g) || []).sort(), (x.en.match(/\{\w+\}/g) || []).sort(), x.en);
    }
    assert.ok(!seen.has(p.text.en), p.text.en);
    seen.add(p.text.en);
    assert.ok(Y.KINDS[p.kind] && (!p.play || Y.PLAYS[p.play] || Y.ROOMS.includes(p.play)), p.kind);
    assert.ok(TAGS.includes(p.tag), p.tag);
  }
});

// ------------------------------------------------------------------ the films

/** a 2D context that takes everything and notices nonsense */
function paper() {
  const bad = [];
  const g = new Proxy({}, {
    get: (t, k) => {
      if (k in t) return t[k];
      if (k === "measureText") return (x) => ({ width: String(x).length * 10 });
      if (/Gradient$/.test(String(k))) return (...a) => (a.some((v) => !Number.isFinite(v)) && bad.push(`${String(k)} ${a}`), { addColorStop: (at, c) => (at >= 0 && at <= 1 && !/NaN|undefined/.test(c)) || bad.push(`stop ${at} ${c}`) });
      return (...a) => void (a.some((v) => typeof v === "number" && !Number.isFinite(v)) && bad.push(`${String(k)} ${a}`));
    },
    set: (t, k, v) => ((t[k] = v), typeof v === "string" && /NaN|undefined/.test(v) && bad.push(`${String(k)} ${v}`), true),
  });
  return { g, bad };
}

test("the films: every one can be drawn at every moment, is 4 to 16 seconds long, and always the same for the same post", (t) => {
  const was = globalThis.document;
  globalThis.document = /** @type {any} */ ({ createElement: () => ({ getContext: () => paper().g }) });
  t.after(() => (globalThis.document = was));
  const C = require("../core/plugins/creator-career/clip");
  const Y = require("../core/plugins/creator-career/film-plays");
  const names = new Set();
  const posts = Object.entries(Y.KINDS).flatMap(([kind, list]) => list.flatMap((play) => [0, 1, 2].map((i) => ({ id: `t${i}`, kind, play, name: "x", over: i ? "Wait for the end" : "" }))));
  for (const p of posts) {
    const { g, bad } = paper();
    const f = C.make(p, g);
    names.add(f.name);
    assert.ok(f.len >= 4 && f.len <= 16, `${f.name}: ${f.len}`);
    assert.ok(f.marks.every((m) => m.t >= 0 && m.t < f.len), f.name);
    for (let i = 0; i < 12; i++) f.draw((f.len * i) / 12);
    f.draw(f.still());
    assert.deepEqual(bad.slice(0, 3), [], `${f.name} (${p.kind})`);
    assert.equal(C.make(p, g).len, f.len);
  }
  assert.ok(names.size >= 26, `${names.size} different films`);
  // the next one never shows the same play again
  const a = { id: 1, kind: "goals", name: "a" };
  const b = C.unlike({ id: 1, kind: "goals", name: "a" }, a);
  assert.notEqual(b.play, C.playOf(a, C.numberOf("1goalsa")));
});

test("the sound: a track for every film, the same one every time; nothing is played where there is no audio", () => {
  const S = require("../core/plugins/creator-career/film-sound");
  assert.deepEqual(S.trackOf(12345), S.trackOf(12345));
  assert.ok(new Set(Array.from({ length: 200 }, (_, i) => S.trackOf(i * 7919).name)).size > 30);
  for (const k of S.KINDS) for (const row of [k.k, k.s, k.h, k.bass, k.lead]) assert.equal(row.length, 16);
  const ctx = {};
  S(ctx);
  ctx.boostSound.volume(50);
  ctx.boostSound.follow({ tune: 3, marks: [], playing: true });
  ctx.boostSound.stop();
});

test("the films run whatever Windows says about animations; only our own setting lets them wait", () => {
  const src = fs.readFileSync(path.join(DIR, "clip.js"), "utf8");
  assert.ok(!/matchMedia/.test(src), "many players have Windows' animations off: every video stood still there");
  assert.match(src, /rlc-lite/);
});

// ------------------------------------------------------------------ nothing of TikTok

test("real TikToks: off for everybody once, also for who had them on; who switches them on after that keeps them", async () => {
  const T = require("../core/plugins/creator-career/tiktok");
  const d = {};
  const s = { tiktok: true };
  const ctx = { data: { get: () => d, save() {} }, settings: { get: (k) => s[k], set: (k, v) => (s[k] = v) } };
  assert.equal(T.create(ctx).offOnce(), true);
  assert.equal(s.tiktok, false);
  s.tiktok = true;
  assert.equal(T.create(ctx).offOnce(), false);
  assert.equal(s.tiktok, true, "the player's own choice stays");
  const manifest = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  assert.equal(manifest.settings.find((x) => x.key === "tiktok").default, false);
  const g = start({}, { settings: { tiktok: true } });
  assert.equal((await g.ask("view")).boostok.tiktok.on, false, "the plugin does it as it starts");
});

/** the app in the window */
function app(g, t, opts = {}) {
  const win = loadWindow(DIR, { language: "en", invoke: (a, q) => g.main.invoke(a, q), snapshot: { moments: 0 }, ...opts });
  t.after(() => (win.leave(), win.restore()));
  win.ctx.game.snapshot = () => ({ career: { userPlayerId: 10 }, photoById: {} });
  win.ctx.boostClip = require("../core/plugins/creator-career/clip"); // (the hub gives the file its ctx itself)
  return win;
}
const shown = (el) => el.querySelectorAll(".bt-phone").filter((x) => !/\bbt-off\b/.test(x.className))[0];
const filmOf = (el) => shown(el).querySelector(".bt-film");
const caption = (el) => text(shown(el).querySelector(".bt-cap"));
const everything = (el) => [el, ...el.all()].map((x) => JSON.stringify([x.tagName, x.getAttribute("src"), x.getAttribute("href"), x.style && x.style.backgroundImage])).join("\n");

test("with the switch off nothing of TikTok is loaded, asked for or offered, however far one scrolls", async (t) => {
  const net = [];
  const was = globalThis.fetch;
  globalThis.fetch = /** @type {any} */ (async (u) => (net.push(String(u)), { ok: false }));
  t.after(() => (globalThis.fetch = was));
  const g = start();
  const win = app(g, t);
  const el = win.render("creator-career.boostok");
  await settle();
  const seen = [];
  for (let i = 0; i < 60; i++) {
    assert.ok(filmOf(el), `clip ${i} is a film of our own`);
    assert.equal(el.querySelectorAll("iframe").length, 0);
    assert.ok(everything(el).length > 2000, "the whole page is looked at");
    assert.ok(!/tiktok\.com/i.test(everything(el)));
    seen.push(caption(el));
    byKey(el, "bt/down")[0].click();
    await settle(i % 10 === 9 ? 12 : 1);
  }
  assert.equal(new Set(seen).size, 60, "sixty different ones");
  assert.ok(!/TikToks|Switch on/.test(text(el)), "no question that offers it");
  assert.deepEqual(net.filter((x) => /tiktok/i.test(x)), []);
});

test("switched on in the settings the real ones are mixed in again: one of the career, then two", async (t) => {
  const g = start();
  await g.ask("view");
  await g.ask("tiktok", { on: true });
  const win = app(g, t);
  const el = win.render("creator-career.boostok");
  await settle();
  const row = [];
  for (let i = 0; i < 9; i++) {
    row.push(shown(el).querySelectorAll("iframe").length || /\breal\b/.test(shown(el).className) ? "t" : "o");
    byKey(el, "bt/down")[0].click();
    await settle(2);
  }
  assert.equal(row.join(""), "ottottott");
  for (const k of ["bt/x/all", "bt/x/career", "bt/x/tiktok", "bt/link", "bt/stop"]) assert.ok(byKey(el, k)[0], k);
  byKey(el, "bt/stop")[0].click();
  await settle();
  assert.ok(filmOf(el) && !el.querySelectorAll("iframe").length);
});

// ------------------------------------------------------------------ small buttons

test("a like, a follow, a comment: only the heart and the numbers change, the same film runs on", async (t) => {
  const g = start();
  const win = app(g, t, { choose: () => "praise" });
  const el = win.render("creator-career.boostok");
  await settle();
  // (one with few enough likes that a single one shows)
  for (let i = 0; i < 20 && (!i || /[KMB]/.test(text(byKey(el, "bt/like")[0]))); i++) byKey(el, "bt/down")[0].click(), await settle();
  const film = filmOf(el);
  film.film.time = 3.25;
  const where = caption(el);
  const same = (what) => {
    assert.ok(filmOf(el) === film && film.film.time === 3.25 && film.film.playing, `${what}: the film goes on`);
    assert.equal(caption(el), where, `${what}: the feed stays where it is`);
  };
  const likes = () => text(byKey(el, "bt/like")[0]);
  const before = likes();
  byKey(el, "bt/like")[0].click();
  assert.match(byKey(el, "bt/like")[0].className, /\bon\b/, "at once, not when the answer comes");
  same("like");
  await settle();
  same("like, answered");
  assert.notEqual(likes(), before);
  byKey(el, "bt/like")[0].click();
  await settle();
  same("taken back");
  assert.equal(likes(), before);
  byKey(el, "bt/follow")[0].click();
  await settle();
  same("follow");
  assert.match(byKey(el, "bt/follow")[0].className, /\bon\b/);
  assert.match(text(el.querySelector(".bt-under")), /Following accounts/, "the side knows it too");
  byKey(el, "bt/say")[0].click();
  await settle();
  same("comment");
  assert.match(text(el.querySelector(".bt-says")), /practising that for weeks/);
});

test("a like that is refused goes back to what it was", async (t) => {
  const g = start();
  const win = app(g, t, { invoke: (a, q) => (a === "like" ? { ok: false, error: "no" } : g.main.invoke(a, q)) });
  const el = win.render("creator-career.boostok");
  await settle();
  const film = filmOf(el);
  byKey(el, "bt/like")[0].click();
  assert.match(byKey(el, "bt/like")[0].className, /\bon\b/);
  await settle();
  assert.doesNotMatch(byKey(el, "bt/like")[0].className, /\bon\b/);
  assert.ok(filmOf(el) === film);
  assert.ok(win.toasts.some((x) => x.message === "no"));
});

test("the hub draws its page anew (anything in the career changed): the film and its place stay", async (t) => {
  const g = start();
  const win = app(g, t);
  const site = { page: "", show: null, action: null, go() {}, put() {}, back: () => false, message() {} };
  const box = document.createElement("div");
  const tab = win.tabs.get("creator-career.boostok");
  let off = tab.render(box, { site });
  await settle();
  byKey(box, "bt/down")[0].click();
  const film = filmOf(box);
  film.film.time = 2.5;
  for (let i = 0; i < 3; i++) {
    off();
    box.replaceChildren();
    off = tab.render(box, { site });
    await settle();
    assert.ok(filmOf(box) === film && film.film.time === 2.5 && film.film.playing, "the same film");
  }
  // left for good: it stops, and opening it again leads back to the same clip
  const was = caption(box);
  off();
  box.replaceChildren();
  await settle();
  assert.equal(film.film.playing, false, "nothing runs on behind a page that is gone");
  off = tab.render(box, { site });
  t.after(() => off());
  await settle();
  assert.equal(caption(box), was);
});

test("the clip's own page and the menu's page: a like leaves the film alone there too", async (t) => {
  const g = start();
  const p = (await g.ask("feed", { from: 0, n: 12 })).list.find((x) => !x.feed);
  const win = app(g, t);
  const site = { page: `${p.handle}/video/${p.vid}`, show: null, action: null, go() {}, put() {}, back: () => false, message() {} };
  const box = document.createElement("div");
  const off = win.tabs.get("creator-career.boostok").render(box, { site });
  await settle();
  const film = box.querySelector(".bt-th-film").querySelector(".bt-film");
  const before = text(byKey(box, "bt/like")[0]);
  byKey(box, "bt/like")[0].click();
  await settle();
  assert.ok(box.querySelector(".bt-th-film").querySelector(".bt-film") === film);
  assert.match(byKey(box, "bt/like")[0].className, /\bon\b/);
  assert.ok(text(byKey(box, "bt/like")[0]) !== before || /[KMB]/.test(before));
  off();
  await settle();

  const menu = app(g, t, { ingame: true });
  let el = await menu.ingame.render("creator-career.boostok", "feed");
  const one = el.querySelector(".bt-film");
  one.film.time = 1.5;
  byKey(el, "bt/like")[0].click();
  await settle();
  el = await menu.ingame.render("creator-career.boostok");
  assert.ok(el.querySelector(".bt-film") === one && one.film.time === 1.5);
});

test("a press on the film is the pause, another one goes on; the next clip runs again", async (t) => {
  const g = start();
  const win = app(g, t);
  const el = win.render("creator-career.boostok");
  await settle();
  byKey(el, "bt/film")[0].click();
  assert.equal(filmOf(el).film.playing, false);
  assert.match(shown(el).querySelector(".bt-stop").className, /\bon\b/);
  byKey(el, "bt/film")[0].click();
  assert.equal(filmOf(el).film.playing, true);
  byKey(el, "bt/film")[0].click();
  const old = filmOf(el);
  byKey(el, "bt/down")[0].click();
  assert.ok(filmOf(el) !== old && filmOf(el).film.playing);
  byKey(el, "bt/snd")[0].click();
  assert.equal(win.ctx.settings.get("sound"), 0, "the sound stays off once it was switched off");
});

// ------------------------------------------------------------------ one step is one clip

test("the wheel: one notch is one clip, also fast; one swipe on a touchpad is one clip", async (t) => {
  const g = start();
  const win = app(g, t);
  const el = win.render("creator-career.boostok");
  await settle();
  const list = (await g.ask("feed", { from: 0, n: 30 })).list;
  const at = () => list.findIndex((p) => caption(el).includes(p.text));
  const body = el.querySelector(".bt-body");
  let stopped = 0;
  const wheel = (deltaY, more = {}) => body.dispatchEvent({ type: "wheel", deltaY, deltaMode: 0, preventDefault: () => stopped++, ...more });
  assert.equal(at(), 0);
  wheel(100);
  assert.equal(at(), 1);
  for (let i = 0; i < 5; i++) wheel(120);
  assert.equal(at(), 6, "five fast ones are five");
  wheel(-100);
  assert.equal(at(), 5);
  wheel(300, { wheelDeltaY: -120 });
  assert.equal(at(), 6, "Windows set to more lines for a notch: still one");
  await settle(170);
  for (let i = 0; i < 20; i++) wheel(9);
  assert.equal(at(), 7, "a swipe of twenty small steps");
  await settle(170);
  for (let i = 0; i < 20; i++) wheel(-9);
  assert.equal(at(), 6);
  for (let i = 0; i < 9; i++) wheel(-100);
  assert.equal(at(), 0, "not further back than the first");
  assert.ok(stopped > 40, "the page itself does not scroll with it");
});

test("keys and controller: up and down on the film are the clip before and the next one; beside it they move as always", async (t) => {
  const g = start();
  const win = app(g, t);
  const site = { page: "", show: null, action: null, go() {}, put() {}, back: () => false, message() {} };
  const box = document.createElement("div");
  const off = win.tabs.get("creator-career.boostok").render(box, { site });
  t.after(() => off());
  await settle();
  const list = (await g.ask("feed", { from: 0, n: 12 })).list;
  const at = () => list.findIndex((p) => caption(box).includes(p.text));
  win.ctx.focus.mark = (el) => (win.ctx.focus.current = el);
  win.ctx.focus.mark(byKey(shown(box), "bt/film")[0]);
  assert.equal(site.action("down"), true);
  assert.equal(site.action("down"), true);
  assert.equal(at(), 2, "two presses, two clips");
  assert.ok(win.ctx.focus.current === byKey(shown(box), "bt/film")[0], "the selection goes with it");
  assert.equal(site.action("up"), true);
  assert.equal(at(), 1);
  assert.equal(site.action("right"), false, "to the heart");
  win.ctx.focus.mark(byKey(box, "bt/like")[0]);
  assert.equal(site.action("down"), false);
  assert.equal(at(), 1);
});
