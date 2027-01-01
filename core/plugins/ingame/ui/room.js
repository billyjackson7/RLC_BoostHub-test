"use strict";

/**
 * The room a column of a page has: from its top to the bar at the bottom, or to the key hints. Nothing in it is cut in half.
 *
 *   it fits                 nothing happens
 *   a little too high       it is set tighter, in two steps (css/room.css): less air, never smaller text. Only when it fits then
 *   a long list, a long     it scrolls. What shows ends with a whole row, and the next one begins to show and fades: there is
 *   text                    more. What stands above and below the list stays where it is
 *
 * All columns that changed are measured together once per picture: everything is written, then everything read, then
 * written again. One after the other, each of them had the browser lay out the whole page anew.
 */

/** what the next row shows of itself below the last whole one */
const PEEK = 24;
/** a list keeps at least this much; with less the whole column scrolls instead */
const LEAST = 220;
/** more than this times too high: a long list, and its rows keep their air */
const LONG = 1.5;
const ROWS = ".lg-p, .g-row, .g-tr, .g-card, .g-panel, .ig-tile, .g-box, .g-hd, .g-btn2, .g-kv > div, .g-line, .g-ends, [data-row]";

/**
 * Where a column that is too high ends, so that the last row in it is a whole one. rows: top and bottom of each, from the
 * top of what scrolls; a panel around rows is one too, and the rows in it count once it does not fit itself.
 * @param {number} high the room @param {{ top: number, bottom: number, head?: boolean }[]} rows head: a heading, nothing ends with it
 * @returns {number} the height to give it
 */
function wholeRows(high, rows) {
  const edge = high - PEEK;
  const cut = (/** @type {number} */ y) => rows.some((r) => r.top < y - 1 && r.bottom > y + 1 && !rows.some((x) => x !== r && x.top >= r.top && x.bottom <= r.bottom && x.bottom <= y + 1));
  const ends = [...new Set(rows.filter((r) => !r.head).map((r) => r.bottom).filter((y) => y <= edge && y >= high * 0.55))].sort((a, b) => b - a);
  const y = ends.find((x) => !cut(x));
  return Math.floor(y == null ? high : y + PEEK);
}

module.exports = function activate(ctx) {
  const ig = ctx.ig;
  if (!ig) return;

  /** a page that is laid out (the tests draw without one: nothing has a height there) */
  const real = typeof MutationObserver === "function";
  /** the lowest line a column may reach @param {any} box */
  const floorOf = (box) => {
    const bar = box.parentElement && box.parentElement.querySelector(":scope > .g-bar");
    return bar && box.classList.contains("g-over") ? bar.offsetTop - 15 : window.innerHeight - 64;
  };
  /** what scrolls by itself in a column, the outer ones; a chat keeps its own size and its place at the end */
  const inner = (/** @type {any} */ box) => [...box.querySelectorAll(".g-scroll:not(.cr-talk)")].filter((x) => !x.parentElement.closest(".g-scroll"));
  const TIGHT = ["g-t1", "g-t2"];
  const dress = (/** @type {any} */ box, /** @type {number} */ step) => TIGHT.forEach((x, i) => box.classList.toggle(x, i < step));
  /** the rows as far as the room goes, from the top of what scrolls @param {any} el @param {number} top @param {number} high */
  function rowsIn(el, top, high) {
    const out = [];
    for (const x of el.querySelectorAll(ROWS)) {
      const r = x.getBoundingClientRect();
      if (r.height > 0 && r.top - top <= high) out.push({ top: r.top - top, bottom: r.bottom - top, head: x.matches(".g-hd") });
    }
    return out;
  }

  /** there is more above or below @param {any} el */
  const edges = (el) => {
    el.classList.toggle("g-above", el.scrollTop > 3);
    el.classList.toggle("g-below", el.scrollTop + el.clientHeight < el.scrollHeight - 3);
  };
  /** it ends here: what scrolls says by itself when it is moved (asking it now would lay the page out once more) @param {any} el @param {number} high */
  function end(el, high) {
    el.style.maxHeight = high + "px";
    el.classList.add("g-below");
    if (el.__room) return;
    el.__room = true;
    el.addEventListener("scroll", () => edges(el), { passive: true });
  }

  /**
   * What helped the last time: a page is drawn again every few seconds and is as high as before. Trying it again each time
   * cost three times the layout. @type {Map<string, { step: number, highs: number[] }>}
   */
  const helped = new Map();
  /** @type {Set<any>} */
  const changed = new Set();
  /** pages that take the whole width @type {Set<any>} */
  const wide = new Set();
  function look() {
    for (const box of wide) if (box.isConnected) ends(box);
    wide.clear();
    // Both sides of a page take the same step: what stands beside each other stays at the same height. Not where the right
    // one follows the selection: the list on the left would move with every press (and be laid out anew for nothing).
    const together = (/** @type {any} */ box) => (box.parentElement.querySelector(".g-detail") ? box : box.parentElement);
    const sets = new Set([...changed].filter((x) => x.isConnected).map(together));
    changed.clear();
    if (!sets.size) return;
    const list = [...sets].flatMap((x) => (x.classList.contains("g-room") ? [x] : [...x.querySelectorAll(":scope > .g-room")]));
    const all = list.map((box) => ({ box, set: together(box), lists: inner(box), was: new Map(), high: 0, room: 0, rows: 0 }));
    // the line that is selected, if it is in sight: it stays there (the stick may have moved the list away from it)
    /** @type {any} */ let held = ctx.input.pointer ? null : ctx.focus.current;
    if (!held || !held.isConnected) held = null;
    const around = held && held.closest(".g-scroll, .g-fit");
    if (around && around.__room && around.scrollTop) {
      const [a, b] = [held.getBoundingClientRect(), around.getBoundingClientRect()];
      if (a.bottom <= b.top || a.top >= b.bottom) held = null;
    }
    // as if there was room for everything (one that is new has no end yet: nothing to ask, nothing to take back)
    for (const c of all) for (const el of [c.box, ...c.lists]) if (el.__room) c.was.set(el, el.scrollTop);
    for (const c of all) {
      dress(c.box, 0);
      c.box.classList.remove("g-fit", "g-above", "g-below");
      c.box.style.width = c.box.style.maxHeight = "";
      c.box.classList.add("g-free");
      for (const el of c.lists) if (el.__room) (el.style.maxHeight = ""), el.classList.remove("g-above", "g-below");
    }
    for (const c of all) (c.room = floorOf(c.box) - c.box.offsetTop), (c.high = c.box.offsetHeight);

    // tighter, step by step, those that are only a little too high
    const little = (/** @type {any} */ c) => c.high > c.room && c.high <= c.room * LONG;
    const open = [];
    for (const set of sets) {
      const here = all.filter((c) => c.set === set);
      if (!here.some(little)) continue;
      const key = [ig.state.front, ...here.flatMap((c) => [c.high, c.room, c.box.querySelectorAll(ROWS).length])].join();
      const known = helped.get(key);
      if (known) here.forEach((c, i) => (dress(c.box, known.step), (c.high = known.highs[i])));
      else open.push({ key, here, airy: here.map((c) => c.high), step: 0 });
    }
    for (let step = 1; step <= TIGHT.length; step++) {
      const now = open.filter((x) => x.here.some((c) => c.high > c.room) && x.step === step - 1);
      for (const x of now) x.here.forEach((c) => dress(c.box, (x.step = step)));
      for (const x of now) for (const c of x.here) c.high = c.box.offsetHeight;
    }
    for (const x of open) {
      // it did not help: then it scrolls, and keeps its air
      if (!x.here.some((c, i) => c.high <= c.room && x.airy[i] > c.room)) x.here.forEach((c, i) => (dress(c.box, (x.step = 0)), (c.high = x.airy[i])));
      if (helped.size > 400) helped.clear();
      helped.set(x.key, { step: x.step, highs: x.here.map((c) => c.high) });
    }

    // what is still too high scrolls: first all is read, then written
    const plan = all.filter((c) => c.high > c.room).map((c) => {
      const el = c.lists.map((x) => ({ x, high: x.offsetHeight })).sort((a, b) => b.high - a.high)[0];
      const high = el ? el.high - (c.high - c.room) : 0;
      const own = !!el && (high >= LEAST || high >= el.high * 0.6);
      const at = own ? el.x : c.box;
      const top = at.getBoundingClientRect().top;
      const to = wholeRows(own ? high : c.room, rowsIn(at, top, own ? high : c.room));
      const on = held && at.contains(held) ? held : null;
      const low = on ? on.getBoundingClientRect().bottom - top > to - PEEK : false;
      // a list that opens on a line further down (your place on a leaderboard) shows it, in the middle
      const was = at.__room || (ig.state.tops && ig.state.tops.has(at.getAttribute("data-scroll")));
      const start = was || !own ? null : at.querySelector("button.on, [data-focus-default]");
      const r = start && start.getBoundingClientRect();
      const go = r && r.bottom - top > to - PEEK ? Math.round(r.top - top - (to - r.height) / 2) : 0;
      return { at, own, to, on, low, go, wide: own ? 0 : c.box.offsetWidth };
    });
    for (const c of all) c.box.classList.remove("g-free");
    for (const p of plan) {
      if (!p.own) {
        p.at.style.width = p.wide + 28 + "px"; // as wide as before, and the room at its sides (css/room.css)
        p.at.classList.add("g-fit");
      }
      end(p.at, p.own ? p.to : p.to + 8);
    }
    for (const c of all) for (const [el, top] of c.was) if (top) el.scrollTop = top;
    for (const p of plan) {
      if (p.go) p.at.scrollTop = p.go;
      else if (p.on && (p.low || p.at.scrollTop)) p.on.scrollIntoView({ block: "nearest" });
      if (p.at.__window) p.at.__window.sync();
    }
  }
  /** a page that takes the whole width: its height is given (css/own.css), only its lists end with whole rows @param {any} box */
  function ends(box) {
    const lists = inner(box);
    for (const el of lists) el.style.maxHeight = "";
    const plan = lists.filter((el) => el.scrollHeight > el.clientHeight + 3).map((el) => {
      const top = el.getBoundingClientRect().top - el.scrollTop;
      return { el, to: wholeRows(el.clientHeight, rowsIn(el, top, el.clientHeight)) };
    });
    for (const p of plan) end(p.el, p.to);
  }
  /** now, not with the next picture: who puts a list back to its place needs its height */
  ig.roomNow = () => void ((changed.size || wide.size) && look());
  const later = () => changed.size + wide.size === 1 && requestAnimationFrame(look);
  const measure = (/** @type {any} */ box) => {
    changed.add(box);
    later();
  };
  // another shape of the window: another bar, another floor
  if (real) window.addEventListener("resize", () => {
    const el = ig.state && ig.state.el;
    if (el) el.querySelectorAll(".g-room").forEach(measure), el.querySelectorAll(".g-full").forEach(ig.ends);
  });
  /** @param {any} box */
  ig.ends = (box) => {
    if (!real) return;
    wide.add(box);
    later();
  };

  /**
   * A column of a page, as soon as it stands there. What it shows changes with the selection (a player one knows well has
   * twice the lines of a stranger), so it is looked at with every change.
   * @param {any} box
   */
  ig.fits = (box) => {
    if (!real) return;
    box.classList.add("g-room");
    measure(box);
    new MutationObserver((list) => {
      if (box.classList.contains("g-fit") && !box.contains(ctx.focus.current)) box.scrollTop = 0; // somebody else is selected: from the top
      // (a long list changes its rows while it scrolls: it is as high as before)
      if (list.every((m) => m.target instanceof Element && m.target.classList.contains("g-win"))) return;
      measure(box);
    }).observe(box, { childList: true, subtree: true });
  };
};
module.exports.wholeRows = wholeRows;
module.exports.PEEK = PEEK;
