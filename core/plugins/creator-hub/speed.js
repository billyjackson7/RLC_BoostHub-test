"use strict";

/**
 * How fast the stream chat goes by: the setting "chatSpeed", 1 to 5 (issue 229). Pure logic, for the main part and for
 * the window (like spot.js).
 *
 *  - 3 is the chat as it always was: nothing here touches a line then.
 *  - 1 and 2 hold it back (createGate): one line at a time with a pause between two. Of what nobody has to read the best
 *    one comes and the rest is left out, so the chat is never late. What matters waits for its turn and comes.
 *  - 4 and 5 fill it up (createFill says how many lines are missing; streams.js `flow` makes them from the texts that
 *    are there already, never from the player's AI). What matters is held still while the rest flies by (createHold).
 */

const MIN = 1;
const NORMAL = 3;
const MAX = 5;
/** the pause after a line, in ms: before one that can be left out, and before one that matters */
const PAUSE = { 1: { any: 7000, keep: 3000 }, 2: { any: 3500, keep: 1800 } };
/** lines a minute, all together: with nobody there, and how many more with ten times the viewers */
const RATE = { 4: { from: 50, more: 32 }, 5: { from: 300, more: 45 } };
/** how often new lines come to Rocket League's picture, in ms */
const BEAT = { 4: 500, 5: 400 };
/** lines a page keeps while the chat flies, and the most that go to a page at once */
const KEPT = 60;
const AT_ONCE = 40;
/** the best line that waits is no use any more after this, in ms */
const STALE = 9000;
/** how long a line that matters stands still: always the first, the second when nobody waits for its place */
const HOLD = { least: 3500, most: 8000 };
const WAITING = 12;

/** what the stream itself says and what people give: never left out, never gone in a second */
const KEEP = new Set(["streamer", "friend", "visitor", "sub", "bits", "ask", "poll", "bet", "hype", "raid", "mod", "event", "live", "end", "system"]);
const SPAM = new Set(["wave", "emote", "combo"]);

/** @param {any} v */
const clean = (v) => {
  const n = Math.round(Number(v));
  return n >= MIN && n <= MAX ? n : NORMAL;
};
/** a line nobody should miss: an answer to the streamer (`to`), money, channel points, a moderator, a friend */
const keeps = (/** @type {any} */ l) => !!l && !l.flow && (!!l.to || KEEP.has(l.kind) || (!SPAM.has(l.kind) && Array.isArray(l.badges) && l.badges.some((/** @type {string} */ b) => b === "mod" || b === "verified")));
/** of the lines that can be left out: a word to what just happened before small talk, small talk before spam */
const worth = (/** @type {any} */ l) => (SPAM.has(l.kind) ? 0 : l.kind === "chat" ? 1 : 2);

/** 1 and 2: who may write now. One per stream */
function createGate() {
  /** @type {{ line: any, at: number }[]} */ let waits = [];
  /** @type {{ line: any, at: number } | null} */ let best = null;
  let last = -Infinity;
  const out = (/** @type {any} */ line, /** @type {number} */ now) => ((last = now), line);
  return {
    /** a line somebody wrote: it comes with one of the next `next` */
    offer(/** @type {any} */ line, /** @type {number} */ now) {
      if (keeps(line) || line.talk) {
        waits.push({ line, at: now });
        // (a talk of two viewers goes before anything that was given or asked)
        if (waits.length > WAITING) waits.splice(Math.max(0, waits.findIndex((x) => !keeps(x.line))), 1);
      } else if (!line.fix && (!best || worth(line) >= worth(best.line) || now - best.at > STALE)) best = { line, at: now };
    },
    /** the line whose turn it is, or null @param {number} speed 1 or 2 */
    next(speed, /** @type {number} */ now) {
      const p = PAUSE[/** @type {1|2} */ (speed)] || PAUSE[2];
      // what the streamer writes stands there at once, and so does what a friend writes
      const own = waits.findIndex((x) => x.line.kind === "streamer" || x.line.kind === "friend");
      if (own >= 0) return out(waits.splice(own, 1)[0].line, now);
      if (waits.length) return now - last >= (waits.length > WAITING / 2 ? p.keep / 2 : p.keep) ? out(/** @type {any} */ (waits.shift()).line, now) : null;
      if (best && now - best.at > STALE) best = null;
      if (!best || now - last < p.any) return null;
      const line = best.line;
      best = null;
      return out(line, now);
    },
    /** small talk now would only be left out: nobody has to think of any (before the pause is over) */
    full: (/** @type {number} */ speed, /** @type {number} */ now) => waits.length > 0 || !!best || now - last < (PAUSE[/** @type {1|2} */ (speed)] || PAUSE[2]).any - 1000,
    /** everything that matters and still waits (the speed was changed) */
    rest() {
      const all = waits.map((x) => x.line);
      waits = [];
      best = null;
      return all;
    },
  };
}

/** lines a minute at 4 and 5 @param {number} speed @param {number} viewers */
const rate = (speed, viewers) => {
  const r = RATE[/** @type {4|5} */ (speed)];
  return r ? r.from + r.more * Math.log10(1 + Math.max(0, Number(viewers) || 0)) : 0;
};
/** 4 and 5: how many lines are missing since the last look, with what people wrote by themselves counted in */
function createFill() {
  let at = 0;
  let owed = 0;
  let had = 0;
  return {
    wrote: () => void had++,
    missing(/** @type {number} */ speed, /** @type {number} */ viewers, /** @type {number} */ now) {
      // (after a pause it does not catch up: a second's worth at most)
      const ms = at ? Math.min(1000, now - at) : 0;
      at = now;
      owed = Math.max(-5, owed + (rate(speed, viewers) * ms) / 60000 - had);
      had = 0;
      const n = Math.max(0, Math.floor(owed));
      owed -= n;
      return n;
    },
  };
}

/**
 * 4 and 5: what matters stands still at the top while the rest goes by. Each has its time; who waits for a place gets the
 * one that stood longest.
 */
function createHold() {
  /** @type {{ line: any, at: number }[]} */ let now_ = [];
  /** @type {{ line: any, at: number }[]} */ let waits = [];
  return {
    add(/** @type {any} */ line, /** @type {number} */ now) {
      if (!keeps(line)) return;
      waits.push({ line, at: now });
      if (waits.length > WAITING) waits.shift();
    },
    /** the lines that stand now, at most `places` @param {number} places @param {number} now */
    rows(places, now) {
      now_ = now_.filter((x) => now - x.at < HOLD.most);
      // (nobody was looking: old news by now)
      waits = waits.filter((x) => now - x.at < 20000);
      while (waits.length) {
        if (now_.length >= places) {
          const old = now_.findIndex((x) => now - x.at >= HOLD.least);
          if (old < 0) break;
          now_.splice(old, 1);
        }
        now_.push({ line: /** @type {any} */ (waits.shift()).line, at: now });
      }
      return now_.map((x) => x.line);
    },
    empty: () => !now_.length && !waits.length,
  };
}

/** what a page gets: the newest, and nothing that matters falls out @param {any[]} lines @param {number} [most] */
function newest(lines, most = AT_ONCE) {
  if (lines.length <= most) return lines;
  let room = most - lines.filter(keeps).length;
  const from = [];
  for (let i = lines.length - 1; i >= 0; i--) if (keeps(lines[i]) || room-- > 0) from.push(lines[i]);
  return from.reverse().slice(-most);
}

/**
 * For a page that asks every few seconds: the lines it got come one after the other until it asks again.
 * @param {(lines: any[]) => void} show @param {number} ms until the next look @param {number} [every] ms between two pictures
 */
function createDrip(show, ms, every = 400) {
  /** @type {any[]} */ let left = [];
  /** @type {any} */ let timer = null;
  const stop = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  return {
    add(/** @type {any[]} */ lines) {
      if (!lines.length) return;
      left.push(...lines);
      if (left.length > KEPT) left = left.slice(-KEPT);
      let steps = Math.max(1, Math.floor(ms / every));
      stop();
      timer = setInterval(() => {
        show(left.splice(0, Math.ceil(left.length / Math.max(1, steps--))));
        if (!left.length) stop();
      }, every);
    },
    /** everything at once (the speed was changed, the page is drawn) */
    flush() {
      stop();
      if (left.length) show(left.splice(0));
    },
    stop() {
      stop();
      left = [];
    },
  };
}

module.exports = { MIN, NORMAL, MAX, PAUSE, RATE, BEAT, KEPT, AT_ONCE, HOLD, clean, keeps, createGate, rate, createFill, createHold, newest, createDrip };
// in the game window the files of a plugin share its ctx (there is no require there): ui.js finds this module there
if (typeof ctx === "object" && ctx) ctx.creatorHubSpeed = module.exports;
