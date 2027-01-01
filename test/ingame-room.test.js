"use strict";

/**
 * A page that was a little too high scrolled, and its last row was cut in half (the owner's picture of 2027-01-01: three
 * players under "Next match", the third one cut by the edge). Where a column ends is decided in ui/room.js.
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { wholeRows, PEEK } = require("../core/plugins/ingame/ui/room");

const DIR = path.join(__dirname, "..", "core", "plugins", "ingame");
const css = (/** @type {string} */ f) => fs.readFileSync(path.join(DIR, "css", f), "utf8");
/** rows under each other @param {number} n @param {number} high @param {number} gap @param {number} [from] */
const list = (n, high, gap, from = 0) => Array.from({ length: n }, (_, i) => ({ top: from + i * (high + gap), bottom: from + i * (high + gap) + high }));

test("room: what shows ends with a whole row and a little of the next one", () => {
  for (const room of [500, 556, 606, 640, 714, 743]) {
    const rows = list(40, 72, 8);
    const to = wholeRows(room, rows);
    assert.ok(to <= room, `${room}: never more than there is`);
    const last = rows.filter((r) => r.bottom <= to - PEEK).pop();
    assert.ok(last, `${room}: a whole row`);
    assert.equal(last.bottom + PEEK, to, `${room}: it ends right after it`);
    assert.ok(room - to < 72 + 8 + PEEK, `${room}: no row less than fits`);
  }
});

test("room: a panel around the rows counts only when all of it fits", () => {
  const rows = [{ top: 0, bottom: 1400 }, ...list(25, 50, 0, 40)];
  const to = wholeRows(600, rows);
  assert.ok(rows.slice(1).some((r) => r.bottom === to - PEEK), "a row of the panel ends it");
  const two = [{ top: 0, bottom: 342 }, { top: 358, bottom: 660 }];
  assert.equal(wholeRows(600, two), 342 + PEEK, "the second panel is not cut in the middle");
});

test("room: a heading never stands alone at the end", () => {
  const rows = [...list(7, 72, 8), { top: 560, bottom: 584, head: true }, ...list(5, 72, 8, 592)];
  assert.equal(wholeRows(614, rows), 552 + PEEK);
});

test("room: a long text has the room it has", () => {
  assert.equal(wholeRows(600, []), 600);
  assert.equal(wholeRows(600, [{ top: 0, bottom: 3000 }]), 600);
  assert.equal(wholeRows(600, [{ top: 0, bottom: 200 }, { top: 210, bottom: 3000 }]), 600, "not most of it empty");
});

test("room: what is a little too high gets less air, never smaller letters", () => {
  const s = css("room.css");
  const tight = [...s.matchAll(/([^{}]*\.g-t[12][^{}]*)\{([^{}]*)\}/g)];
  assert.ok(tight.length > 20);
  for (const [, who, what] of tight) assert.ok(!/font|zoom|scale/.test(what), who.trim());
});

test("room: no page sets the height of its list by hand, and the rules come last", () => {
  // (they were made for one header and one bar each: a page with a longer title was cut, one without a bar had room left)
  for (const f of ["p-career.css", "p-comp.css", "p-garage.css", "p-stats.css", "p-team.css", "p-life.css", "p-road.css", "p-tools.css"])
    for (const [, who, what] of css(f).matchAll(/([^{}]*\.g-scroll[^{}]*)\{([^{}]*)\}/g)) assert.ok(!/max-height/.test(what) || /cr-talk/.test(who), `${f}: ${who.trim()}`);
  const plugin = JSON.parse(fs.readFileSync(path.join(DIR, "plugin.json"), "utf8"));
  const styles = JSON.stringify(plugin);
  assert.ok(styles.indexOf('"css/room.css"') > styles.indexOf('"css/event.css"'));
  assert.ok(styles.indexOf('"ui/room.js"') < styles.indexOf('"ui/own.js"'));
});
