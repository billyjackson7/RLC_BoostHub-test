// @ts-check
"use strict";

/**
 * The player's own AI in the stream chat (issue 122, setting "chatAi", off by default). The connection, its limits and
 * its filter are Y's (service "ai-writer", y-social/ai.js); here is when it is asked, with what, and how its lines come.
 *
 *  - Lines are asked for ahead, ten with one request, and take the place of the fixed chatter between moments. Nothing
 *    ever waits for them: while there are none the fixed texts write, as without an AI. Goals, results and the spam
 *    waves always come from the fixed texts, at once.
 *  - What the streamer writes is asked about at once; the answers come one a second. Without an answer the chat goes on
 *    with a fixed line.
 *  - An AI on this PC (Ollama) is only asked between matches: a match calls a running request off and takes the model out
 *    of the memory. An online service is asked during matches too, at most three times a minute.
 *  - A stream nobody plays or writes on for ten minutes asks for nothing.
 *  - What a friend wrote (co-op) is never sent to an online service: that is not the player's to give away.
 */

const T = require("./texts");

const BATCH = 10;
/** asked again when fewer than this are left */
const LOW = 4;
const GAP_MS = 20000;
const AWAKE_MS = 10 * 60000;
/** Ollama keeps a model for five minutes by itself */
const LOADED_MS = 6 * 60000;
const SAY_MAX = 120;

/** what just happened, in words for the AI (we = the streamer's team) */
const EVENT = {
  start: "the stream just started",
  matchup: "the next match is coming up",
  kickoff: "a match just kicked off",
  goalFor: "we scored",
  goAhead: "we scored and took the lead",
  equalize: "we scored the equaliser",
  comeback: "we came back and levelled the game",
  bigLead: "we scored again and lead clearly",
  goalAgainst: "they scored",
  theyLevel: "they scored the equaliser",
  bigDeficit: "they scored again, we are far behind",
  overtime: "the game goes to overtime",
  otWinner: "we won in overtime",
  otLoser: "we lost in overtime",
  win: "we won the game",
  shutout: "we won without a goal against",
  loss: "we lost the game",
  seriesWin: "we won the series",
  seriesLoss: "we lost the series",
  title: "we won the whole event",
  rankUp: "the streamer ranked up",
  rankDown: "the streamer ranked down",
  raid: "another stream raided this one",
  visitor: "a known player came into the chat",
  signing: "the streamer signed with a club",
};

const squash = (/** @type {any} */ x, /** @type {number} */ max) => String(x == null ? "" : x).replace(/\s+/g, " ").trim().slice(0, max);

/** what the AI is told: short, and nothing that is not in the chat or on the scoreboard */
function contextOf(/** @type {any} */ o) {
  const talk = (o.lines || []).filter((/** @type {any} */ l) => l && l.name && l.text && l.kind !== "wave" && l.kind !== "emote" && !(o.online && l.kind === "friend"));
  const out = {
    streamer: squash(o.name, 32),
    streamTitle: squash(o.title, 80),
    viewers: Math.round(Number(o.viewers) || 0),
    regulars: (o.cast || []).slice(0, 8).map((/** @type {any} */ c) => ({ name: c.name, role: c.role })),
    match: o.match || undefined,
    lastResult: o.lastResult || undefined,
    lastEvent: EVENT[/** @type {keyof typeof EVENT} */ (o.event)],
    recentChat: talk.slice(-8).map((/** @type {any} */ l) => `${squash(l.name, 24)}: ${squash(l.text, SAY_MAX)}`),
  };
  if (!o.says) return out;
  const words = squash(o.says.text, SAY_MAX);
  return o.says.name === o.name ? { ...out, streamerSays: words } : { ...out, friendSays: { name: squash(o.says.name, 24), text: words } };
}

/**
 * The AI's lines as lines of the chat. Who writes is ours: a regular by name, everyone else is a new face, so no line
 * can carry the streamer's, a friend's or a pro's name. A line the stream had already is left out.
 */
function linesOf(/** @type {any[] | null} */ list, /** @type {any} */ o, /** @type {() => number} */ rand) {
  const out = [];
  for (const l of list || []) {
    const key = T.lineKey(l.text);
    if (o.used && o.used.has(key)) continue;
    if (o.used) o.used.add(key);
    const who = (o.cast || []).find((/** @type {any} */ c) => c.name.toLowerCase() === l.name.toLowerCase()) || { name: T.chatName(rand), badges: rand() < 0.18 ? ["sub"] : [] };
    out.push({ name: who.name, text: l.text, kind: "chat", badges: who.badges.slice() });
  }
  return out;
}

/**
 * When to ask, and what waits. One per running stream.
 * @param {{ service: () => any, state: () => any, busy: () => boolean, ask: (says: any, event: string | null, online: boolean) => any, make: (list: any[] | null) => any[],
 *   lang: () => string, say: (line: any) => void, fallback: () => void, now?: () => number }} o
 *   busy: a match is being played on this PC; ask: the context; make: linesOf; fallback: a fixed line
 */
function createChatAi(o) {
  const now = o.now || (() => Date.now());
  /** @type {any[]} */ let ready = [];
  /** @type {any[]} */ let answers = [];
  /** @type {any} */ let job = null;
  /** @type {any} */ let says = null;
  /** @type {string | null} */ let event = null;
  let askedAt = -Infinity;
  let awakeAt = now();
  let loadedAt = -Infinity;
  let closed = false;

  const how = () => {
    const s = o.service();
    const r = s && s.ready(o.state());
    return r ? { s, online: !!r.online } : null;
  };
  /** a match on this PC and the AI on it too: hands off */
  function yield_(/** @type {any} */ s) {
    if (job) job.cancel();
    job = null;
    if (now() - loadedAt < LOADED_MS) void s.release(o.state());
    loadedAt = -Infinity;
  }
  function look() {
    if (closed) return;
    const h = how();
    if (h && !h.online && o.busy()) {
      yield_(h.s);
      if (says) ((says = null), o.fallback());
      return;
    }
    if (!h) {
      if (says) ((says = null), o.fallback());
      return;
    }
    const t = now();
    if (says) {
      if (job && !job.answers) (job.cancel(), (job = null));
      if (job) return; // the last question is still being answered: this one comes next
    } else if (job || ready.length >= LOW || t - askedAt < GAP_MS || t - awakeAt > AWAKE_MS) return;
    const asked = says;
    says = null;
    askedAt = t;
    if (!h.online) loadedAt = t;
    const mine = (job = { ...h.s.chat(o.state(), o.ask(asked, event, h.online), o.lang(), BATCH), answers: !!asked });
    mine.lines.then((/** @type {any} */ list) => {
      if (closed || job !== mine) return;
      job = null;
      const made = o.make(list);
      if (asked) {
        if (made.length) answers.push(...made.splice(0, 3));
        else o.fallback();
      }
      ready = made;
      if (says) look();
    });
  }

  return {
    look,
    /** something happened on stream: lines about what was before are no use any more */
    moment(/** @type {string} */ trigger) {
      if (trigger === "idle" || !(trigger in EVENT)) return;
      event = trigger;
      awakeAt = now();
      ready = [];
      if (job && !job.answers) {
        job.cancel();
        job = null;
        // (asked for in vain: it still counts, or a goal feast would ask and ask)
      }
    },
    /** someone wrote: the streamer, or a friend when it stays on this PC */
    said(/** @type {{ name: string, text: string }} */ line, friend = false) {
      const h = how();
      if (friend && (!h || h.online)) return;
      says = { name: squash(line.name, 24), text: squash(line.text, SAY_MAX) };
      awakeAt = now();
      look();
    },
    /** up to n lines for the chatter between moments */
    take: (/** @type {number} */ n) => ready.splice(0, n),
    /** every second: the next answer */
    pump() {
      const l = answers.shift();
      if (l) o.say(l);
      return !!l;
    },
    close() {
      closed = true;
      if (job) job.cancel();
      const h = how();
      if (h && !h.online && now() - loadedAt < LOADED_MS) void h.s.release(o.state());
      job = null;
      ready = [];
      answers = [];
    },
  };
}

module.exports = { contextOf, linesOf, createChatAi, EVENT, BATCH, GAP_MS, AWAKE_MS, SAY_MAX };
