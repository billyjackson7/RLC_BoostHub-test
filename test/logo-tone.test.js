"use strict";

// Issue 181: black logos on the menu's dark pages.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const fs = require("fs");
const { pathToFileURL } = require("url");
const { tempDir } = require("./fixtures/temp");
const { toneOf, SIZE } = require("../core/plugins/ingame/ui/crest-tone");
const logoTone = require("../core/plugins/ingame/logo-tone");

/** a picture: a share of its pixels in each colour, the rest see-through */
function picture(...parts) {
  const d = new Uint8Array(SIZE * SIZE * 4);
  let i = 0;
  for (const [share, r, g, b] of parts) for (let n = Math.round(share * SIZE * SIZE); n > 0; n--, i += 4) d.set([r, g, b, 255], i);
  return d;
}

test("logos: black becomes white, dark with a colour gets an edge, all others stay", () => {
  assert.equal(toneOf(picture([0.4, 8, 8, 8])), "white");
  assert.equal(toneOf(picture([0.4, 30, 32, 36], [0.02, 255, 255, 255])), "white");
  assert.equal(toneOf(picture([0.35, 10, 10, 10], [0.1, 220, 20, 30])), "edge", "a red part keeps its red");
  assert.equal(toneOf(picture([0.4, 10, 20, 80])), "edge", "a dark blue stays blue");
  assert.equal(toneOf(picture([0.95, 5, 5, 5])), "edge", "a black tile does not become a white one");
  assert.equal(toneOf(picture([0.4, 255, 255, 255])), "");
  assert.equal(toneOf(picture([0.4, 20, 40, 230])), "", "a bright blue is easy to see");
  assert.equal(toneOf(picture([0.2, 0, 0, 0], [0.3, 255, 200, 0])), "", "black outlines on a bright logo");
  assert.equal(toneOf(picture()), "", "an empty picture");
});

test("logos: the main process reads the logo folders and nothing else", () => {
  const dir = tempDir("logo-tone-");
  const logos = path.join(dir, "data", "logos");
  fs.mkdirSync(logos, { recursive: true });
  for (const f of [path.join(logos, "black one.png"), path.join(dir, "secret.png")]) fs.writeFileSync(f, "x");
  const read = [];
  const bitmap = picture([0.4, 0, 0, 0]);
  const image = { isEmpty: () => false, resize: () => ({ toBitmap: () => bitmap }) };
  let ask = null;
  logoTone(
    { game: { get: (m, n) => (n === "LOGO_SRC" ? logos : null) }, actions: { register: (n, fn) => (ask = fn) } },
    { createFromPath: (f) => (read.push(f), image) }
  );
  const url = (f) => pathToFileURL(f).href;
  assert.deepEqual(ask({ src: url(path.join(logos, "black one.png")) }), { tone: "white" });
  for (const src of [url(path.join(dir, "secret.png")), url(logos) + "/../../secret.png", url(path.join(logos, "gone.png")), "https://example.com/a.png", "", null]) assert.deepEqual(ask({ src }), { tone: "" });
  assert.equal(read.length, 1);
});
