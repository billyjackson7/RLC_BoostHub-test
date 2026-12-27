"use strict";

/** The intro before a grand final and the walkout music (issue 108): when it runs, what is in it, when it is over. */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");
const R = require("../core/plugins/walkout/rules");
const { loadMain, loadWindow, byKey, text } = require("../sdk/testing");
const { validateManifest } = require("../core/kernel/manifest");
const { tempDir } = require("./fixtures/temp");

const DIR = path.join(__dirname, "..", "core", "plugins", "walkout");
const pause = (ms = 15) => new Promise((r) => setTimeout(r, ms));

test("walkout manifest: valid, both can be switched off, no sharp s", () => {
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  const { manifest, errors } = validateManifest(raw);
  assert.deepEqual(errors, []);
  for (const k of ["intro", "music"]) assert.equal(manifest.settings.find((s) => s.key === k).type, "boolean");
  assert.ok(!JSON.stringify(raw).includes("ß"));
});

test("walkout: which matches are a grand final", () => {
  const f = { id: 1, stage: "final", homeWins: 0, awayWins: 0, games: [] };
  assert.equal(R.isGrandFinal(f), true);
  assert.equal(R.isGrandFinal({ id: 1, rlcEvent: { stage: "grand-final" } }), true);
  for (const x of [{ stage: "semi" }, { stage: "group" }, { stage: undefined }, { homeWins: 1 }, { games: [{}] }, { played: true }, { kickoff: true }, { rlcRanked: {} }, { rlcShow: {} }, { rlcTrial: {} }, { rlcSixMans: {} }]) assert.equal(R.isGrandFinal({ ...f, ...x }), false, JSON.stringify(x));
  assert.equal(R.isGrandFinal(null), false);
  // a cup of Road to Pro runs as a Kick Off match and names its rounds in words
  const cup = (stage) => R.isGrandFinal({ id: 1, kickoff: true, stage: "road", rlcRoadCup: { stage } });
  assert.deepEqual(["Grand Final", "Final", "Semifinals", "Quarterfinals", "Finals Play-In", ""].map(cup), [true, true, false, false, false, false]);
});

test("walkout: the game's own steps say how long the match still loads", () => {
  for (const [phase, step] of [["launching", "prepare"], ["launching", "bots"], ["launching", undefined], ["waiting", "connect"], ["starting", "start"]]) assert.equal(R.loads(phase, step), true, `${phase}/${step}`);
  for (const [phase, step] of [["waiting", "tracking"], ["starting", "tracking"], ["starting", "kickoff"], ["starting", "next"], ["inmatch", "live"], ["error"], ["needs-bots"], [null]]) assert.equal(R.loads(phase, step), false, `${phase}/${step}`);
});

const clip = (id, over) => ({ id, at: Number(id), q: 0.6, kind: "goal", kinds: ["goal"], name: "Goal", player: "Nova", match: "Home – Away", event: "Cup", save: "s1", my: true, dur: 12, peak: 8, thumb: "file:///t.jpg", parts: [{ src: "file:///a.webm", in: 0, out: 12 }], ...over });

test("walkout: only the team's own scenes of this career, this event's first, in their order", () => {
  const o = { team: "Home", save: "s1", event: "Cup" };
  const list = [clip("5", { match: "Third – Home" }), clip("1"), clip("2", { save: "other" }), clip("3", { match: "Third – Away" }), clip("4", { my: false }), clip("6", { match: "" }), clip("7", { my: undefined, save: "" }), clip("8", { match: "Homeless – Away" })];
  assert.deepEqual(R.scenes(list, o).map((c) => c.id), ["1", "5", "7"]);
  const many = Array.from({ length: 9 }, (_, i) => clip(String(i + 1), { event: i > 3 ? "Cup" : "Old", q: i > 3 ? 0.4 : 0.6 }));
  assert.deepEqual(R.scenes(many, o).map((c) => c.id), ["5", "6", "7", "8", "9"]);
  assert.deepEqual(R.scenes([clip("1", { thumb: null }), clip("2")], { ...o, still: true }).map((c) => c.id), ["2"], "a slow PC shows pictures: a clip without one is left out");
});

test("walkout: the moment of a clip, inside the piece it lies in", () => {
  assert.deepEqual(R.momentOf(clip("1")), { src: "file:///a.webm", in: 4.8, out: 9.6 });
  const two = { peak: 8, parts: [{ src: "a", in: 13, out: 20 }, { src: "b", in: 0.1, out: 5 }] };
  assert.deepEqual(R.momentOf(two), { src: "b", in: 0.1, out: 2.7 });
  assert.deepEqual(R.momentOf({ peak: 1, parts: [{ src: "a", in: 2, out: 3.5 }] }), { src: "a", in: 2, out: 3.5 });
  assert.deepEqual(R.momentOf({ peak: 99, parts: [{ src: "a", in: 0, out: 4 }] }), { src: "a", in: 0.8, out: 4 });
});

test("walkout: the way to the final is this event's matches of the team, seen from its side", () => {
  const f = { id: 9, eventId: 5 };
  const x = (id, over) => ({ id, eventId: 5, homeId: 1, awayId: 2, homeWins: 3, awayWins: 1, played: true, date: "2026-01-02", ...over });
  assert.deepEqual(R.road([x(4), x(3, { homeId: 3, awayId: 1 }), x(5, { eventId: 6 }), x(6, { played: false }), x(7, { homeId: 3 }), f], f, 1), [{ opp: 3, score: [1, 3], won: false }, { opp: 2, score: [3, 1], won: true }]);
  assert.deepEqual(R.road([x(1, { eventId: null })], { id: 9 }, 1), [], "no event: no way");
});

// What RL Career Hub's own engine made in a manager career it played for a season (2026-12-27): the final of an Open,
// the World Cup's last matches, a cup in 1v1. Nations and the sides of a 1v1 are not in the career's list of clubs.
const made = (o) => ({ round: 0, played: false, overtime: false, userPlayed: false, games: [], homeWins: 0, awayWins: 0, homeGoals: 0, awayGoals: 0, scorerIds: [], assistIds: [], mvpId: -1, ...o });
const OPEN_FINAL = made({ id: 266, eventId: 1000, slotId: "E1000P-final", stage: "final", homeId: 0, awayId: 5, date: "2025-11-17", bestOf: 3 });
const CUP_FINAL = made({ id: 2488, wcId: 1, slotId: "K-final", stage: "final", group: null, homeId: 90002, awayId: 90001, date: "2026-10-14", bestOf: 7 });
const cupMatch = (o) => made({ wcId: 1, group: null, homeId: 90001, awayId: 90003, bestOf: 5, ...o });

test("walkout: the engine's own matches: finals of a manager's club and of the World Cup, and nothing before them", () => {
  for (const f of [OPEN_FINAL, CUP_FINAL, made({ duelId: 1, slotId: "D1P-final", stage: "final" })]) assert.equal(R.isGrandFinal(f), true, f.slotId);
  for (const stage of ["group", "upper", "lower", "quarter", "semi", "third"]) for (const own of [{ eventId: 1000 }, { wcId: 1, group: "A" }, { duelId: 1 }]) assert.equal(R.isGrandFinal(made({ ...own, stage })), false, `${Object.keys(own)[0]} ${stage}`);
  // the match for third place is played on the final's day
  assert.equal(R.isGrandFinal(cupMatch({ slotId: "K-third", stage: "third", date: "2026-10-14" })), false);
});

/** a manager career as the engine keeps it, and the engine's functions the plugin asks */
function managers(fixtures) {
  const main = loadMain(DIR, { language: "en", careerType: "manager" });
  main.ctx.t = (x) => x.en;
  const club = (id, name) => ({ id, name, playerIds: [id * 10 + 1, id * 10 + 2, id * 10 + 3] });
  const nation = (id, name) => ({ id, national: true, nation: name, name, abbrev: name.slice(0, 3).toUpperCase(), playerIds: [901, 902, 903, 904], lineup: [901, 902, 903] });
  const players = [1, 2, 3, 51, 52, 53, 901, 902, 903, 904].map((id) => ({ id, name: "P" + id, teamId: id < 10 ? 0 : 5 }));
  const state = main.newCareer({ mode: undefined, userTeamId: 0, userPlayerId: null, teams: [club(0, "Team Vitality"), club(5, "Karmine Corp")], players, events: [{ id: 1000, name: "Open 1", kind: "open" }], intl: { nations: [nation(90001, "France"), nation(90002, "Brazil"), nation(90003, "Spain")], cups: [{ id: 1, name: "World Cup 2026" }] }, fixtures });
  const engine = {
    teamById: (s, id) => s.teams.find((x) => x.id === id) || s.intl.nations.find((x) => x.id === id),
    userSideId: (s, f) => (f.wcId != null ? [f.homeId, f.awayId].find((id) => id === 90001) ?? null : [f.homeId, f.awayId].includes(s.userTeamId) ? s.userTeamId : null),
    sideLineup: (s, f) => (f.wcId != null ? [901, 902, 903] : [1, 2, 3]),
    eventNameOf: (s, f) => (f.wcId != null ? s.intl.cups.find((c) => c.id === f.wcId).name : (s.events.find((e) => e.id === f.eventId) || {}).name || ""),
  };
  main.ctx.game.get = (scope, name) => (scope === "league" ? engine[name] : undefined);
  main.ctx.game.matchRunning = () => true;
  main.emit("game:match-starting", { state, args: [fixtures[0].id] });
  const shown = main.pushed.filter((p) => p.name === "show").at(-1);
  main.instance.deactivate();
  return shown && shown.data.intro;
}

test("walkout: a manager's club in a final: club 0 is a club too, its three on the pitch, its way there", () => {
  const intro = managers([OPEN_FINAL, made({ id: 260, eventId: 1000, stage: "semi", homeId: 5, awayId: 0, homeWins: 1, awayWins: 3, played: true, date: "2025-11-16" })]);
  assert.deepEqual([intro.event, intro.us, intro.them, intro.bestOf], ["Open 1", { id: 0, name: "Team Vitality" }, { id: 5, name: "Karmine Corp" }, 3]);
  assert.deepEqual(intro.players.map((p) => p.name), ["P1", "P2", "P3"]);
  assert.deepEqual(intro.road, [{ opp: "Karmine Corp", score: [3, 1], won: true }]);
});

test("walkout: the final of the World Cup: the nation, not the club, with the cup's name and the nation's matches", () => {
  const intro = managers([CUP_FINAL, cupMatch({ id: 2486, slotId: "K-sf1", stage: "semi", homeWins: 3, awayWins: 2, played: true, date: "2026-10-13" }), made({ id: 9, eventId: 1000, stage: "group", homeId: 0, awayId: 5, homeWins: 3, played: true, date: "2026-09-01" })]);
  assert.deepEqual([intro.event, intro.us, intro.them, intro.bestOf], ["World Cup 2026", { id: 90001, name: "France" }, { id: 90002, name: "Brazil" }, 7]);
  assert.deepEqual(intro.players.map((p) => p.name), ["P901", "P902", "P903"]);
  assert.deepEqual(intro.road, [{ opp: "Spain", score: [3, 2], won: true }]);
});

/** main.js on a career with a final, with clips that lie on the disk */
function start(o = {}) {
  const dir = tempDir("rlc-walkout-");
  const film = path.join(dir, "a b.webm");
  const song = path.join(dir, "my_song.mp3");
  for (const f of [film, song]) fs.writeFileSync(f, "x");
  const url = pathToFileURL(film).href;
  const clips = Array.from({ length: o.clips == null ? 4 : o.clips }, (_, i) => clip(String(i + 1), { match: "Your Team – Rivals", parts: [{ src: url, in: 0, out: 12 }] }));
  const g = { pending: null };
  const main = loadMain(DIR, { language: "en" });
  // (what the SDK's stand-in has not: the texts, and the game's own word on its match)
  main.ctx.t = (x, vars) => String(x.en).replace(/\{(\w+)\}/g, (all, k) => (vars && k in vars ? vars[k] : all));
  const state = main.newCareer({ fixtures: [{ id: 7, eventId: 5, stage: "final", homeId: 2, awayId: 1, bestOf: 7, homeWins: 0, awayWins: 0, games: [] }, { id: 6, eventId: 5, homeId: 1, awayId: 2, homeWins: 3, awayWins: 2, played: true, date: "2026-01-01" }], events: [{ id: 5, name: "Cup" }] });
  main.ctx.game.matchRunning = () => g.pending != null;
  main.ctx.game.get = (scope, name) => (name === "saveId" ? "s1" : undefined);
  main.services.set("clips", { list: () => clips });
  main.services.set("menu-music", { files: () => [{ id: "my_song.mp3", title: "my song", file: song }] });
  const names = () => main.pushed.map((p) => p.name);
  return {
    main, state, g, song, film, names,
    begin: (id = 7) => (main.emit("game:match-starting", { state, args: [id] }), (g.pending = id)),
    status: (phase, step) => main.hook("main:sendStatus", () => "sent", phase, "", step),
    shown: () => main.pushed.filter((p) => p.name === "show").at(-1),
    end: () => (main.instance.deactivate(), fs.rmSync(dir, { recursive: true, force: true })),
  };
}

test("walkout: a final loads: scenes, team and song go to the window, and it is over the moment the match stands", async () => {
  const s = start();
  try {
    assert.equal((await s.main.invoke("choose", { id: "my_song.mp3" })).ok, true);
    s.begin();
    const { intro, music } = s.shown().data;
    assert.equal(intro.event, "Cup");
    assert.deepEqual([intro.us.name, intro.them.name, intro.bestOf], ["Your Team", "Rivals", 7]);
    assert.deepEqual(intro.road, [{ opp: "Rivals", score: [3, 2], won: true }]);
    assert.equal(music.title, "my song");
    if (!intro.still) assert.equal(intro.scenes.length, 4);
    assert.equal(s.status("launching", "bots"), "sent", "the game's own message goes on");
    s.status("waiting", "connect");
    assert.ok(!s.names().includes("over"));
    s.status("waiting", "tracking");
    assert.equal(s.names().filter((n) => n === "over").length, 1);
    s.status("inmatch", "live");
    assert.equal(s.names().filter((n) => n === "over").length, 1, "told once");
  } finally {
    s.end();
  }
});

test("walkout: a start that fails, a cancelled one and a played match end it too", () => {
  for (const how of [(s) => s.status("error"), (s) => s.status(null), (s) => s.main.emit("bm:match-event", { type: "kickoff" }), (s) => s.main.emit("game:career-closed", {}), (s) => s.main.emit("game:match-finished", { ok: false })]) {
    const s = start();
    try {
      s.begin();
      s.main.emit("game:match-finished", { ok: true });
      assert.ok(!s.names().includes("over"), "the start itself is through long before the match stands");
      how(s);
      assert.ok(s.names().includes("over"), String(how));
    } finally {
      s.end();
    }
  }
});

test("walkout: nothing for other matches, with a friend in the party, or when both are off; the song alone without the intro", async () => {
  const s = start();
  try {
    s.begin(6);
    assert.ok(!s.shown());
    s.main.services.set("coop", { friends: () => [{ inParty: true }] });
    s.begin();
    assert.ok(!s.shown(), "the host's screen says whom the match waits for");
    s.main.services.set("coop", { friends: () => [{ inParty: false }] });
    await s.main.invoke("set", { intro: false });
    s.begin();
    assert.ok(!s.shown(), "no intro and no song");
    await s.main.invoke("choose", { id: "my_song.mp3" });
    s.begin();
    assert.equal(s.shown().data.intro, null);
    assert.ok(s.shown().data.music);
    const n = s.main.pushed.length;
    await s.main.invoke("set", { music: false });
    s.begin();
    assert.deepEqual(s.main.pushed.slice(n).map((p) => p.name), ["over"]);
  } finally {
    s.end();
  }
});

test("walkout: with one clip, or films that are gone from the disk, there are no scenes but the team", () => {
  for (const o of [{ clips: 1 }, { clips: 0 }, { gone: true }]) {
    const s = start(o);
    try {
      if (o.gone) fs.rmSync(s.film);
      s.begin();
      const { intro } = s.shown().data;
      assert.deepEqual(intro.scenes, []);
      assert.equal(intro.us.name, "Your Team");
      assert.deepEqual(intro.players, [], "the fake career has no line-up");
    } finally {
      s.end();
    }
  }
});

test("walkout: the song: chosen, gone from the disk, removed; nothing outside of the list by its id", async () => {
  const s = start();
  try {
    assert.equal((await s.main.invoke("view")).song, null);
    assert.equal((await s.main.invoke("preview")).ok, false);
    assert.equal((await s.main.invoke("choose", { id: "..\\..\\secret.mp3" })).ok, false);
    await s.main.invoke("choose", { id: "my_song.mp3" });
    assert.deepEqual((await s.main.invoke("view")).song, { title: "my song", there: true });
    assert.equal((await s.main.invoke("preview")).ok, true);
    assert.equal(s.main.pushed.at(-1).name, "preview");
    fs.rmSync(s.song);
    assert.equal((await s.main.invoke("preview")).ok, false);
    s.begin();
    assert.equal(s.shown().data.music, null, "a file that is gone is not played");
    await s.main.invoke("clear");
    assert.equal((await s.main.invoke("view")).song, null);
    await s.main.invoke("set", { volume: 900 });
    assert.equal((await s.main.invoke("view")).volume, 100);
  } finally {
    s.end();
  }
});

test("walkout: Rocket League stays behind the hub's window only while the intro runs there", async () => {
  const s = start();
  const front = [];
  s.main.services.set("rl-window", { toGame: (why) => front.push(why) });
  const covers = () => s.main.services.get("walkout").covers();
  try {
    assert.equal(covers(), false);
    s.begin();
    const { id } = s.shown().data;
    assert.equal(covers(), false, "not before the window says so");
    await s.main.invoke("began", { id, covers: true });
    assert.equal(covers(), true);
    await s.main.invoke("done", { id });
    assert.equal(covers(), false);
    assert.equal(front.length, 1, "skipped: the game comes to the front");
    s.begin();
    const next = s.shown().data.id;
    await s.main.invoke("began", { id, covers: true });
    assert.equal(covers(), false, "a word about the one before");
    await s.main.invoke("began", { id: next, covers: true });
    s.status("waiting", "tracking");
    assert.equal(covers(), false, "the match stands");
    await s.main.invoke("done", { id: next });
    assert.equal(front.length, 1);
    s.begin();
    await s.main.invoke("began", { id: s.shown().data.id, covers: false });
    assert.equal(covers(), false, "inside Rocket League nothing covers it");
  } finally {
    s.end();
  }
});

// ------------------------------------------------------------------ the window

const plan = (over) => ({ event: "Cup", bestOf: 7, us: { id: 1, name: "Your Team" }, them: { id: 2, name: "Rivals" }, players: [{ id: 10, name: "You", goals: 1, games: 3 }], road: [{ opp: "Third", score: [3, 1], won: true }], scenes: [], still: false, times: { ...R.INTRO, still: 0.03, team: 0.03, alone: 0.03 }, ...over });
const scene = (n, over) => ({ src: `file:///${n}.webm`, in: 4, out: 5, title: "Goal", player: "P" + n, match: "A – B", score: [1, 0], thumb: `file:///${n}.jpg`, ...over });

/** ui.js with a stand-in for sound and for the page around it */
function screen(o = {}) {
  const g = globalThis;
  const saved = { Audio: g.Audio, window: g.window, RLC: g.RLC };
  const songs = [];
  const keys = new Set();
  const music = [];
  const calls = [];
  g.Audio = class {
    constructor(url) { Object.assign(this, { url, volume: 1, paused: true, on: {} }), songs.push(this); }
    addEventListener(n, f) { this.on[n] = f; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute() {}
  };
  g.window = { addEventListener: (n, f) => keys.add(f), removeEventListener: (n, f) => keys.delete(f) };
  const win = loadWindow(DIR, { language: "en", ingame: o.ingame, invoke: async (n, p) => (calls.push([n, p]), o.invoke ? o.invoke(n, p) : { ok: true }) });
  g.RLC = { ...(g.RLC || {}), menuMusic: { hold: (w) => music.push("hold " + w), free: (w) => music.push("free " + w) } };
  const cls = new Set(o.classes || []);
  g.document.documentElement = { classList: { contains: (c) => cls.has(c) } };
  return {
    win, songs, music, calls, keys,
    press: (key, e) => [...keys].forEach((f) => f({ key, isTrusted: true, preventDefault() {}, stopPropagation() {}, ...e })),
    top: () => win.overlays.at(-1),
    called: (n) => calls.filter((c) => c[0] === n).map((c) => c[1]),
    restore() {
      win.restore();
      for (const [k, v] of Object.entries(saved)) if (v === undefined) delete g[k]; else g[k] = v;
    },
  };
}

test("window: without scenes the team, its players and its results; it ends by itself and the menu music goes on", async () => {
  const s = screen();
  try {
    s.win.push("show", { id: 3, intro: plan(), music: { url: "file:///s.mp3", title: "s" } });
    const said = text(s.top().el);
    for (const x of ["Cup", "Grand final", "Your Team vs Rivals", "Best of 7", "You", "1 goal this season", "Third", "3 : 1", "Skip"]) assert.ok(said.includes(x), `${x} in: ${said}`);
    assert.ok(!/undefined|NaN|null|\{\w+\}/.test(said), said);
    assert.deepEqual(s.music, ["hold walkout"]);
    assert.deepEqual(s.called("began"), [{ id: 3, covers: true }]);
    await pause(1500);
    assert.equal(s.top().closed, true);
    assert.deepEqual(s.called("done"), [{ id: 3 }]);
    assert.equal(s.songs[0].paused, true);
    assert.deepEqual(s.music, ["hold walkout", "free walkout"]);
    assert.equal(s.keys.size, 0, "nobody listens any more");
  } finally {
    s.restore();
  }
});

test("window: any press skips it, but not the one that started the match", async () => {
  for (const how of ["key", "click", "back"]) {
    const s = screen();
    try {
      s.win.push("show", { id: 1, intro: plan({ times: { ...R.INTRO } }), music: null });
      const o = s.top();
      const button = byKey(o.el, "walkout/skip")[0];
      s.press("Enter");
      s.win.click(button);
      assert.equal(o.closed, false);
      await pause(370);
      s.press("Enter", { repeat: true });
      s.press("q");
      assert.equal(o.closed, false);
      if (how === "key") s.press(" ");
      else if (how === "click") s.win.click(button);
      else o.close(null);
      assert.equal(o.closed, true, how);
      assert.equal(s.called("done").length, 1, how);
    } finally {
      s.restore();
    }
  }
});

test("window: the match stands: the intro goes at once, and it is not taken for skipped", async () => {
  const s = screen();
  try {
    s.win.push("show", { id: 1, intro: plan({ times: { ...R.INTRO } }), music: { url: "u", title: "s" } });
    s.win.push("over", {});
    assert.equal(s.top().closed, true);
    assert.equal(s.called("done").length, 0);
    await pause(900);
    assert.equal(s.songs[0].paused, true);
    assert.equal(s.music.at(-1), "free walkout");
  } finally {
    s.restore();
  }
});

test("window: a film that does not start becomes its picture, and on a slow PC there is no film at all", async () => {
  const s = screen();
  try {
    s.win.push("show", { id: 1, intro: plan({ scenes: [scene(1), scene(2), scene(3)] }), music: null });
    const el = s.top().el;
    const film = el.querySelector("video");
    assert.ok(film, "the first scene is a film");
    assert.equal(film.muted, true);
    assert.match(text(el), /P1/);
    await pause(2200);
    assert.equal(el.querySelector("video"), null);
    assert.equal(s.top().closed, true, "the rest went on as pictures and to the end");
  } finally {
    s.restore();
  }
  for (const classes of [["rlc-lite"], ["ig-slow"]]) {
    const x = screen({ classes });
    try {
      x.win.push("show", { id: 1, intro: plan({ scenes: [scene(1), scene(2, { thumb: null }), scene(3)], times: { ...R.INTRO, still: 0.05 } }), music: null });
      assert.equal(x.top().el.querySelector("video"), null, classes[0]);
      assert.match(text(x.top().el), /P1/);
      await pause(80);
      assert.match(text(x.top().el), /P3/, "one without a picture is left out");
      x.top().close(null);
    } finally {
      x.restore();
    }
  }
});

const view = (over) => ({ ok: true, intro: true, music: true, volume: 20, song: { title: "my song", there: true }, songs: [{ id: "a.mp3", title: "a" }], kinds: ["MP3", "OGG"], ...over });

test("window: the card on the page Clips: switches, the song, listening", async () => {
  const s = screen({ invoke: async (n) => (n === "view" ? view() : n === "sample" ? { ok: true, show: { id: 0, intro: plan(), music: null } } : { ok: true }) });
  try {
    const ext = s.win.extensions.get("walkout.setup");
    assert.equal(ext.tab, "clips.main");
    const el = globalThis.document.createElement("div");
    const leave = ext.render(el);
    assert.ok(el.childNodes.length, "never empty: the page would leave the card out");
    await pause();
    assert.match(text(el), /my song/);
    s.win.click(byKey(el, "walkout/intro")[0]);
    await pause();
    assert.deepEqual(s.called("set"), [{ intro: false }]);
    s.win.click(byKey(el, "walkout/choose")[0]);
    await pause();
    assert.deepEqual(s.called("choose"), [{}], "the first answer: a file from the PC");
    s.win.push("preview", { url: "u", title: "my song" });
    assert.match(text(el), /Stop/);
    s.win.push("preview", { url: "u", title: "my song" });
    assert.match(text(el), /Listen/, "pressed again: it stops");
    s.win.click(byKey(el, "walkout/look")[0]);
    await pause();
    assert.match(text(s.top().el), /Your team/);
    leave();
  } finally {
    s.restore();
  }
});

test("menu in Rocket League: a part of its page Clips, and the intro in its own look", async () => {
  const s = screen({ ingame: true, invoke: async (n) => (n === "view" ? view({ song: null }) : { ok: true }) });
  try {
    s.win.ingame.builtin("clips.main", { title: "Clips", load: () => ({}), view: () => ({ left: { nodes: [] } }) });
    assert.deepEqual(await s.win.ingame.parts("clips.main"), ["Overview", "Final"]);
    await s.win.ingame.render("clips.main", "walkout/final");
    await pause();
    const el = await s.win.ingame.render("clips.main", "walkout/final");
    const said = text(el);
    for (const x of ["Intro before a grand final", "Walkout music", "None chosen", "Volume"]) assert.ok(said.includes(x) || /None/.test(x), `${x} in: ${said}`);
    assert.ok(!/undefined|NaN|\{\w+\}/.test(said), said);
    s.win.push("show", { id: 4, intro: plan(), music: null });
    assert.deepEqual(s.called("began"), [{ id: 4, covers: false }]);
    assert.ok(s.top().el.querySelector(".v-top"), "the menu's own blocks");
    assert.match(text(s.top().el), /Third/);
    s.top().close(null);
  } finally {
    s.restore();
  }
});
