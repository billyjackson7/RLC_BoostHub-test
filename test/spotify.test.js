"use strict";

/**
 * Spotify's remote control (core/plugins/menu-music/spotify): what goes to the helper and when, what a match does, and
 * that nothing is started without the player's choice. The helper itself (spotify.ps1) needs a real Spotify.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { EventEmitter } = require("events");
const { createRemote, QUIET, HELD } = require("../core/plugins/menu-music/spotify/remote");

const DIR = path.join(__dirname, "../core/plugins/menu-music");
const STATE = { t: "state", there: true, open: true, ready: true, playing: true, title: "Song", artist: "Band", shuffle: false, volume: 60 };

function rig(opts) {
  const started = [];
  const spawn = () => {
    const c = Object.assign(new EventEmitter(), { sent: [], ended: false, stdout: new EventEmitter(), stderr: new EventEmitter(), stdin: new EventEmitter(), kill() {} });
    c.stdout.setEncoding = c.stderr.setEncoding = () => {};
    c.stdin.write = (x) => c.sent.push(JSON.parse(x));
    c.stdin.end = () => (c.ended = true);
    started.push(c);
    return c;
  };
  const r = createRemote({ changed() {}, spawn, ...opts });
  const say = (x) => started[started.length - 1].stdout.emit("data", JSON.stringify({ ...STATE, ...x }) + "\r\n");
  return { r, started, say, sent: () => started[started.length - 1].sent.splice(0) };
}

test("spotify: nothing starts under the tests by itself, and the helper is there", () => {
  const r = createRemote({ changed() {} });
  r.start();
  assert.equal(r.view().link, "off");
  assert.ok(fs.existsSync(path.join(DIR, "spotify/spotify.ps1")));
  const raw = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  const set = Object.fromEntries(raw.settings.map((s) => [s.key, s]));
  assert.equal(set.source.default, "own", "no helper runs before somebody chose Spotify");
  assert.equal(set.spotifyMatch.default, "play");
});

test("spotify: buttons and volume go to the helper, anything else does not", () => {
  const { r, say, sent } = rig();
  r.start();
  assert.equal(r.press("toggle"), false, "not before it answers");
  say({});
  assert.equal(r.view().link, "on");
  assert.equal(r.view().title, "Song");
  assert.ok(r.press("next"));
  assert.equal(r.press("format c:"), false);
  r.volume(140);
  assert.deepEqual(sent(), [{ c: "next" }, { c: "volume", v: 100 }]);
});

test("spotify: the cover goes to the window once per song, and never the one of another song", () => {
  const { r, say } = rig();
  r.start();
  say({});
  say({ t: "art", song: "Song|Band", url: "data:image/png;base64,AAAA" });
  assert.deepEqual(r.view("").cover, { song: "Song|Band", url: "data:image/png;base64,AAAA" });
  assert.deepEqual(r.view("Song|Band").cover, { song: "Song|Band" });
  say({ title: "Next" });
  assert.equal(r.view("").cover, null);
  say({ t: "art", song: "Next|Band", url: "https://example.com/x.png" });
  assert.equal(r.view("").cover, null, "only a picture itself, no address");
});

test("spotify: pause in a match, and it goes on after it", () => {
  const { r, say, sent } = rig();
  r.rules({ match: false, mode: "pause" });
  r.start();
  say({});
  r.rules({ match: true });
  assert.deepEqual(sent().map((x) => x.c), ["pace", "pause"]);
  say({ playing: false });
  r.rules({ match: true });
  assert.deepEqual(sent(), [], "once");
  r.rules({ match: false });
  assert.deepEqual(sent().map((x) => x.c), ["pace", "play"]);
});

test("spotify: what was not playing stays silent after a match, and what the player does in it counts", () => {
  const a = rig();
  a.r.rules({ mode: "pause" });
  a.r.start();
  a.say({ playing: false });
  a.r.rules({ match: true });
  a.r.rules({ match: false });
  assert.deepEqual(a.sent().map((x) => x.c), ["pace", "pace"]);

  const b = rig();
  b.r.rules({ mode: "pause" });
  b.r.start();
  b.say({});
  b.r.rules({ match: true });
  b.say({ playing: false });
  b.r.press("play");
  b.say({ playing: true });
  b.sent();
  b.r.rules({ match: true });
  assert.deepEqual(b.sent(), [], "they want it in this match: not paused again");
  b.r.rules({ match: false });
  b.r.rules({ match: true });
  assert.ok(b.sent().some((x) => x.c === "pause"), "the next match pauses it again");
});

test("spotify: quieter in a match, quieter still under BoostHub's own sounds, and back", () => {
  const { r, say, sent } = rig();
  r.rules({ mode: "quiet" });
  r.start();
  say({});
  r.rules({ match: true });
  r.rules({ held: true });
  r.rules({ held: false });
  r.rules({ match: false });
  assert.deepEqual(sent().filter((x) => x.c === "duck").map((x) => x.v), [QUIET, HELD, QUIET, 1]);
});

test("spotify: over to the own music pauses Spotify; stopping closes the helper's input", () => {
  const { r, started, say, sent } = rig();
  r.start();
  say({});
  r.stop({ pause: true });
  assert.deepEqual(sent(), [{ c: "pause" }]);
  assert.equal(started[0].ended, true, "it gives the volume back and ends");
  assert.equal(r.view().link, "off");
  r.start();
  assert.equal(started.length, 2);
});

test("spotify: a Windows without media controls is said, not tried again and again", () => {
  const { r, started, say } = rig();
  r.start();
  say({ t: "none" });
  started[0].emit("exit", 3);
  assert.equal(r.view().link, "none");
  assert.equal(started.length, 1);
});
