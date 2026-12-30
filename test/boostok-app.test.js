"use strict";
// Real TikToks in BoosTok (creator-career/tiktok.js, boot/open-frames.js): which links count, what is kept, and that only
// TikTok's own site ever gets into a frame of the hub's page.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const T = require("../core/plugins/creator-career/tiktok");
const F = require("../core/boot/open-frames");
const { tempDir } = require("./fixtures/temp");

const ctxOf = (on = true) => {
  const d = {};
  const s = { tiktok: on };
  return { data: { get: () => d, save() {} }, settings: { get: (k) => s[k], set: (k, v) => (s[k] = v) } };
};

test("links: only a TikTok video, however it was copied", () => {
  assert.deepEqual(T.read("look https://www.tiktok.com/@some.one_1/video/7723287530501606669?is_from=x"), { id: "7723287530501606669", by: "some.one_1" });
  assert.deepEqual(T.read("https://www.tiktok.com/player/v1/7723287530501606669"), { id: "7723287530501606669", by: "" });
  for (const no of ["", null, "https://www.tiktok.com/@a", "https://youtube.com/watch?v=7723287530501606669", "7723287530501606669", "https://www.tiktok.com/@a/video/12"]) assert.equal(T.read(no), null);
});

test("the list: nothing but ids and names gets in, each once; it is empty until somebody switches it on", async () => {
  const bad = { videos: [{ id: "7723287530501606669", by: "a\"><script>" }, { id: "7723287530501606669" }, { id: "x" }, null, { id: "123" }] };
  assert.deepEqual(T.clean(bad), [{ id: "7723287530501606669", by: "ascript" }]);
  const shipped = JSON.parse(fs.readFileSync(path.join(__dirname, "../core/plugins/creator-career/tiktok.json"), "utf8"));
  assert.equal(T.clean(shipped).length, shipped.videos.length, "every one we ship is sound, and there once");
  let asked = 0;
  const net = async () => (asked++, { ok: true, json: async () => ({ videos: [{ id: "7000000000000000001", by: "new" }] }) });
  const off = T.create(ctxOf(false), { fetch: net });
  assert.deepEqual(off.view(), { on: false, list: [] });
  assert.equal(asked, 0, "nothing is asked of the net while it is off");
  const t = T.create(ctxOf(), { fetch: net });
  assert.equal(t.view().list.length, shipped.videos.length);
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(t.view().list.map((x) => x.by), ["new"], "the newest list from the repository");
  assert.equal(asked, 1, "once a day");
  assert.equal(t.add("no link"), false);
  assert.equal(t.add("https://www.tiktok.com/@me/video/7000000000000000002"), true);
  assert.deepEqual(t.view().list.map((x) => [x.by, !!x.mine]), [["me", true], ["new", false]]);
  t.hide("7000000000000000001");
  assert.deepEqual(t.view().list.map((x) => x.by), ["me"]);
});

const PAGE = '<html><head><meta http-equiv="Content-Security-Policy" content="default-src \'self\'; script-src \'self\'; img-src \'self\' data:"><title>x</title></head></html>';
test("the hub's page: one more rule for frames of TikTok, every other rule stays", () => {
  const out = F.open(PAGE);
  assert.match(out, /default-src 'self'; script-src 'self'; img-src 'self' data:; frame-src https:\/\/www\.tiktok\.com"/);
  assert.equal(F.open(out), null, "not twice");
  assert.equal(F.open("<html></html>"), null, "a page that looks different is left alone");
  assert.deepEqual(F.SITES, ["https://www.tiktok.com"]);
});

test("the hub's page: only its own file is answered with the copy, and only while it loads", async () => {
  const dir = tempDir("rlc-frames-");
  const page = path.join(dir, "app", "renderer", "index.html");
  fs.mkdirSync(path.dirname(page), { recursive: true });
  fs.writeFileSync(page, PAGE);
  let hook = null;
  const protocol = { isProtocolIntercepted: () => !!hook, interceptFileProtocol: (_s, f) => (hook = f), uninterceptProtocol: () => (hook = null) };
  assert.equal(F.arm({ session: { protocol }, dir: path.join(dir, "cache"), log: { warn() {} } }), true);
  assert.equal(F.arm({ session: { protocol }, dir, log: {} }), false, "one at a time");
  const ask = (f) => new Promise((ok) => hook({ url: require("url").pathToFileURL(f).href + "?a=1" }, ok));
  const other = path.join(dir, "app", "renderer", "app.js");
  assert.equal((await ask(other)).path, other);
  const got = (await ask(page)).path;
  assert.notEqual(got, page);
  assert.match(fs.readFileSync(got, "utf8"), /frame-src https:\/\/www\.tiktok\.com/);
  assert.equal(fs.readFileSync(page, "utf8"), PAGE, "the game's file is as it was");
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(hook, null, "every file after it is read as always");
});
