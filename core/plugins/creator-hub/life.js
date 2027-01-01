// @ts-check
"use strict";

/**
 * Creator hub: what makes a stream feel alive, on top of the moments of streams.js. One of these per running stream.
 *
 *  - It answers to what the streamer really does: who scored, held, set up or blew somebody up, a flip reset, a shot on
 *    the post, free play, what is bought, opened or put on in the hub.
 *  - The regulars are people: each writes in a way of their own, likes the streamer more or less, remembers the last
 *    stream, bets on the match and is right or wrong about it. That stays with the career (`folk`, `mem`).
 *  - People talk with each other, and with the streamer when he writes, also without an AI.
 *  - Things happen: gifted subs, bits, a hype train, polls, wishes for channel points that Rocket League itself decides,
 *    emote combos, a troll in timeout. Most of it only from the first level of the channel on (channel.js).
 *  - Predictions with channel points: yes or no, open until just after the kickoff, paid by how much is on each side.
 *  - Nothing comes all at once: every line has a moment of its own (the "outbox"), as people need time to type.
 *
 * Pure: time, luck and the way out come from main.js, so the tests run a whole evening in a millisecond.
 */

const T = require("./texts");
const X = require("./life-texts");

const num = (/** @type {any} */ x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const clamp = (/** @type {number} */ n, /** @type {number} */ a, /** @type {number} */ b) => Math.max(a, Math.min(b, n));

/** how much happens by itself (the setting "streamEvents") */
const LEVEL = { off: 0, rare: 0.45, normal: 1, wild: 2.1 };
/** a thing that happens often is not talked about each time: the least time between two, and how much it is worth */
const PACE = {
  aerial: { gap: 25000, k: 0.6 }, bigShot: { gap: 20000, k: 0.7 }, post: { gap: 6000, k: 1 }, airDribble: { gap: 12000, k: 1.1 }, flipReset: { gap: 4000, k: 2 },
  yourSave: { gap: 5000, k: 0.9 }, mateSave: { gap: 12000, k: 0.6 }, foeSave: { gap: 12000, k: 0.6 }, yourDemo: { gap: 6000, k: 0.9 }, youDemoed: { gap: 9000, k: 1 },
  warmup: { gap: 70000, k: 0.5 }, practiceGood: { gap: 25000, k: 0.8 }, menuIdle: { gap: 150000, k: 0.6 }, newCar: { gap: 20000, k: 0.8 }, goalMusic: { gap: 60000, k: 0.7 },
  yourEpicSave: { gap: 3000, k: 1.8 }, ownGoal: { gap: 1000, k: 1.7 }, fastGoal: { gap: 1000, k: 1.4 }, dropBig: { gap: 1000, k: 1.8 }, cupWon: { gap: 1000, k: 2 }, trainGoal: { gap: 120000, k: 0.7 }, lessonLearned: { gap: 20000, k: 1.5 },
};
const REMEMBER = 14;
/** a prediction closes this long after the kickoff (or with the first goal) */
const BET_OPEN = 40000;
const TRAIN_WAIT = 100000;
/** how somebody writes; the regulars keep theirs, everybody else is drawn */
const STYLES = ["plain", "plain", "low", "low", "caps", "emoji", "emoji", "emote", "typo", "short"];

/** the moments of streams.js in which nobody starts a talk about cats */
const BUSY = new Set(["goalFor", "goAhead", "equalize", "goalAgainst", "theyLevel", "bigLead", "bigDeficit", "comeback", "overtime", "otWinner", "otLoser", "kickoff", "bigKickoff"]);

/**
 * @typedef {{ name: string, role?: string, badges: string[] }} Who
 * @typedef {{ now: () => number, rand: () => number, lang: () => string, name: () => string, viewers: () => number, level: () => string, status?: () => string, plays?: () => boolean, emotes: () => boolean,
 *   cast: () => Who[], used: Set<string>, folk: Record<string, any>, mem: any, say: (l: any) => void, sys: (text: string, kind: string) => void,
 *   grant: (g: { follows?: number, subs?: number, bits?: number }) => void, notice: (n: { title: string, text: string, color: string }) => void }} Way
 * @param {Way} o
 */
function createLife(o) {
  /** @type {{ at: number, line: any }[]} */ let outbox = [];
  /** @type {Map<string, number>} */ const last = new Map();
  /** @type {any} */ let match = null;
  /** @type {any} */ let poll = null;
  /** @type {any} */ let bet = null;
  /** @type {any} */ let ask = null;
  /** @type {any} */ let train = null;
  /** @type {{ at: number, n: number }[]} */ let fuel = [];
  /** @type {any} */ let jailed = null;
  let emoteOnly = 0;
  let talkAt = o.now() + 25000;
  let eventAt = o.now() + 40000;
  let milestone = 0;
  let seen = new Set();
  let polls = 0;
  let closed = false;
  let pointsAt = 0;
  /** which talks, polls and pasta were had already on this stream */
  const had = new Set();

  /** the lines made now answer the streamer: whatever the chat's speed is, they stay to be read (speed.js) */
  let toYou = false;
  /** @template R @param {() => R} make @returns {R} */
  const answering = (make) => {
    toYou = true;
    try {
      return make();
    } finally {
      toYou = false;
    }
  };
  const mark = () => (toYou ? { to: "you" } : null);

  const L = () => T.langOf(o.lang());
  const pickOf = (/** @type {any[]} */ list) => list[Math.floor(o.rand() * list.length) % list.length];
  const lvl = () => (LEVEL[/** @type {keyof typeof LEVEL} */ (o.level())] != null ? LEVEL[/** @type {keyof typeof LEVEL} */ (o.level())] : 1);
  const text = (/** @type {any} */ x, /** @type {any} */ vars) => T.fill(x[L()] || x.en, { name: o.name(), ...vars });

  /** Twitch opens subs, bits, channel points, polls and predictions with the first level (channel.js) */
  const big = () => !o.status || o.status() !== "new";

  // ------------------------------------------------------------------ people

  /** a regular as this career knows them: how they write, how they like the streamer, how often they were here */
  function person(/** @type {string} */ name) {
    let p = o.folk[name];
    if (!p) {
      p = o.folk[name] = { s: 0, m: 0, y: pickOf(STYLES), r: 0, w: 0 };
      // (the regulars only, the crowd is not kept: 12 at most, a bigger channel changes nobody's name)
      const names = Object.keys(o.folk);
      if (names.length > REMEMBER) delete o.folk[names[0]];
    }
    // channel points: what they have from watching before
    if (p.c == null) p.c = 100 + 10 * Math.floor(o.rand() * 140);
    return p;
  }
  const regulars = () => o.cast().filter((c) => !(jailed && jailed.name === c.name));
  const known = (/** @type {string} */ name) => o.cast().some((c) => c.name === name);
  const stranger = () => ({ name: T.chatName(o.rand), badges: o.rand() < 0.18 ? ["sub"] : [], role: "" });
  /** somebody who writes now; a regular more often on a small channel */
  function anyone(/** @type {string[]} */ not = []) {
    const list = regulars().filter((c) => !not.includes(c.name) && c.role !== "lurker");
    const share = clamp(0.75 - Math.log10(1 + o.viewers()) * 0.16, 0.15, 0.7);
    return list.length && o.rand() < share ? pickOf(list) : stranger();
  }

  /** the line as this person would type it */
  function typed(/** @type {string} */ line, /** @type {string} */ style, /** @type {string} */ mood) {
    let s = line;
    if (emoteOnly > o.now()) return Array(1 + Math.floor(o.rand() * 3)).fill(o.emotes() ? pickOf(/** @type {any} */ (X.EMOTES)[mood]) : pickOf(/** @type {any} */ (X.EMOJI)[mood])).join(" ");
    if (style === "low") s = s.toLowerCase().replace(/[.!]+$/, "");
    else if (style === "caps") s = o.rand() < 0.6 ? s.toUpperCase() : s;
    else if (style === "short") s = s.split(/[,.] /)[0];
    else if (style === "emoji") s = `${s} ${Array(1 + Math.floor(o.rand() * 2)).fill(pickOf(/** @type {any} */ (X.EMOJI)[mood])).join("")}`;
    else if (style === "emote" && o.emotes()) s = `${s} ${pickOf(/** @type {any} */ (X.EMOTES)[mood])}`;
    else if (o.rand() < 0.22) s = `${s} ${o.emotes() && o.rand() < 0.6 ? pickOf(/** @type {any} */ (X.EMOTES)[mood]) : pickOf(/** @type {any} */ (X.EMOJI)[mood])}`;
    return s;
  }
  /** two letters change places in a longer word, and the word comes again with a star, as people do it */
  function slip(/** @type {string} */ line) {
    const words = line.split(" ");
    const at = words.findIndex((w) => /^[a-zäöü]{5,}$/i.test(w) && !w.includes(o.name()));
    if (at < 0) return null;
    const w = words[at];
    const k = 1 + Math.floor(o.rand() * (w.length - 3));
    if (w[k] === w[k + 1]) return null;
    const wrong = w.slice(0, k) + w[k + 1] + w[k] + w.slice(k + 2);
    return { line: words.map((x, i) => (i === at ? wrong : x)).join(" "), fix: `*${w}` };
  }

  /** a line of somebody, `wait` ms from now */
  function put(/** @type {Who} */ who, /** @type {string} */ line, /** @type {string} */ kind, wait = 0, mood = "good", raw = false) {
    if (closed || !line) return;
    // (a question to the streamer stays readable, whoever writes it)
    if (raw) return void outbox.push({ at: o.now() + wait, line: { name: who.name, text: line.slice(0, 200), kind, badges: (who.badges || []).slice(), ...mark() } });
    const style = known(who.name) ? person(who.name).y : pickOf(STYLES);
    let s = typed(line, style, mood);
    let fix = "";
    if (style === "typo" && emoteOnly <= o.now() && o.rand() < 0.45) {
      const x = slip(s);
      if (x) ((s = x.line), (fix = x.fix));
    }
    outbox.push({ at: o.now() + wait, line: { name: who.name, text: s.slice(0, 200), kind, badges: (who.badges || []).slice(), ...mark() } });
    if (fix) outbox.push({ at: o.now() + wait + 1600, line: { name: who.name, text: fix, kind, badges: (who.badges || []).slice(), fix: true } });
    if (outbox.length > 80) outbox = outbox.slice(-80);
  }
  const tell = (/** @type {string} */ id, /** @type {any} */ vars, wait = 0, kind = "event") => {
    const line = text(/** @type {any} */ (X.EVENTS)[id], vars);
    if (wait) outbox.push({ at: o.now() + wait, line: { name: "", text: line, kind } });
    else o.sys(line, kind);
  };
  /** a few people say something to it, one after the other */
  function chorus(/** @type {any} */ pack, /** @type {string} */ key, /** @type {number} */ n, /** @type {any} */ vars, mood = "good", from = 500, kind = "chat") {
    /** @type {string[]} */ const names = [];
    let wait = from;
    let said = 0;
    for (let i = 0; i < n; i++) {
      const line = T.pick(pack, key, o.lang(), o.rand, { vars: { name: o.name(), ...vars }, used: o.used });
      if (!line) break;
      const who = anyone(names);
      names.push(who.name);
      put(who, line, kind, wait, mood);
      said++;
      wait += 350 + o.rand() * 1500;
    }
    return said;
  }

  /** how many answer: more viewers, more people, never a flood */
  function crowd(k = 1) {
    const v = o.viewers();
    const n = (0.35 + Math.log10(1 + v) * 0.9) * k + o.rand() - 0.35;
    return clamp(Math.floor(n), v < 8 ? 0 : k >= 1.4 ? 1 : 0, 7);
  }
  const moodOf = (/** @type {string} */ id) => Object.keys(X.MOOD).find((m) => /** @type {any} */ (X.MOOD)[m].includes(id)) || "good";

  /** nothing happens for a moment of the match: what people say about how it stands. @returns {number} */
  function chatter(/** @type {number} */ my, /** @type {number} */ their, /** @type {any} */ vars = {}) {
    const v = o.viewers();
    const n = v < 15 ? (o.rand() < 0.35 ? 1 : 0) : v < 200 ? (o.rand() < 0.6 ? 1 : 0) : 1 + (o.rand() < 0.35 ? 1 : 0);
    return chorus(X.MATCH, my > their ? "lead" : my < their ? "behind" : "level", n, { ...vars, score: `${my}:${their}` }, my < their ? "tense" : "good", 200 + o.rand() * 1500);
  }

  // ------------------------------------------------------------------ what the streamer does

  /**
   * Something the streamer (or somebody in the match) did. Returns how many lines come.
   * @param {string} id a key of REACT @param {any} [vars] @param {number} [wait] the first word comes after this time
   */
  function react(id, vars = {}, wait = 350) {
    if (closed || !(id in X.REACT)) return 0;
    const pace = /** @type {any} */ (PACE)[id] || { gap: 1500, k: 1 };
    const t = o.now();
    wish(id, t);
    if (t - (last.get(id) ?? -Infinity) < pace.gap) return 0;
    last.set(id, t);
    const mood = moodOf(id);
    const n = chorus(X.REACT, id, crowd(pace.k), vars, mood, wait || 350, id);
    if (pace.k >= 1.4 && n) {
      if (wait < 2000) combo(mood);
      heat(2);
    }
    return n;
  }

  /** what the match told us: { type, my, player, you, assister, left, ot, score, kph } (our plugin in Rocket League) */
  function event(/** @type {any} */ e) {
    if (closed || !e) return;
    const t = o.now();
    if (!match) match = fresh();
    const m = match;
    const who = String(e.player || "");
    const vars = { mate: e.my && !e.you && who ? who : undefined, foe: !e.my && who ? who : undefined, opp: m.opp, score: Array.isArray(e.score) ? `${e.score[0]}:${e.score[1]}` : undefined, kph: e.kph ? Math.round(e.kph) : undefined };
    if (e.type === "goal") {
      if (Array.isArray(e.score)) m.score = e.score.slice(0, 2).map(num);
      m.run = e.my ? Math.max(1, m.run + 1) : Math.min(-1, m.run - 1);
      const since = t - m.kick;
      m.goals++;
      if (m.first == null) m.first = !!e.my;
      lockBet();
      if (!e.my) wish("conceded", t);
      if (e.og) react(e.my ? "foeOwnGoal" : "ownGoal", vars);
      else if (e.you) {
        m.mine++;
        const quick = t - m.lastMine < 25000;
        m.lastMine = t;
        wish("youScored", t);
        if (num(e.kph) >= 120) react("fastGoal", vars);
        else if (quick && m.mine > 1) react("youScoredQuick", vars);
        else if (m.mine > 1) react("youScoredAgain", { ...vars, n: m.mine });
        else react("youScored", vars);
      } else if (e.my) {
        if (e.assisterYou) react("yourAssist", vars);
        else if (vars.mate) react("mateScored", vars);
      } else if (vars.foe) react("foeScored", vars);
      if (!e.og && since < 9000 && m.kick) react("kickoffGoal", vars);
      if (m.run === 3) react("threeInARow", vars);
      if (m.run === -3) react("threeAgainst", vars);
      m.kick = 0;
    } else if (e.type === "save" || e.type === "epic-save") {
      const epic = e.type === "epic-save";
      if (e.you) {
        if (epic) wish("yourSave", t);
        react(epic ? "yourEpicSave" : "yourSave", vars);
      } else react(e.my ? "mateSave" : epic ? "foeEpicSave" : "foeSave", vars);
    } else if (e.type === "demo") {
      if (e.you) {
        m.demos++;
        if (m.demos >= 3) react("demoSpree", { n: m.demos }), wish("yourDemo", t);
        else react("yourDemo", { foe: e.victim || undefined });
      }
    } else if (e.type === "demoed") react("youDemoed", vars);
    else if (e.type === "kickoff" || e.type === "round") m.kick = t;
    else if (e.type === "clock") {
      const d = m.score[0] - m.score[1];
      const s = { ...vars, score: `${m.score[0]}:${m.score[1]}` };
      if (e.left === 60 && Math.abs(d) <= 1) react("lastMinuteClose", s);
      if (e.left === 30 && d === 1) react("last30Lead", s);
      if (e.left === 30 && (d === -1 || d === 0)) react("last30Behind", s);
    } else if (e.type === "aerial" || e.type === "air-dribble" || e.type === "flip-reset" || e.type === "big-shot" || e.type === "post") {
      const id = { aerial: "aerial", "air-dribble": "airDribble", "flip-reset": "flipReset", "big-shot": "bigShot", post: "post" }[/** @type {"aerial"} */ (e.type)];
      if (e.practice) {
        if (id === "flipReset" || id === "airDribble") react(id, vars);
        else if (id !== "post") react("practiceGood", vars);
      } else react(id, vars);
    }
  }
  const fresh = () => ({ opp: undefined, at: o.now(), score: [0, 0], mine: 0, goals: 0, first: null, demos: 0, run: 0, kick: 0, lastMine: -Infinity });

  // ------------------------------------------------------------------ wishes for channel points

  /** a moment that may be what somebody asked for */
  function wish(/** @type {string} */ id, /** @type {number} */ t) {
    if (!ask || ask.over) return;
    if (id === "conceded" && ask.need === "clean") return void endAsk(false);
    const same = id === ask.need || (ask.need === "yourSave" && id === "yourEpicSave") || (ask.need === "bigShot" && id === "fastGoal");
    if (!same || t === ask.hit) return;
    ask.hit = t;
    ask.done++;
    if (ask.done >= ask.n) endAsk(true);
  }
  /** a regular's channel points go down, everybody else has enough */
  function pay(/** @type {string} */ name, /** @type {number} */ n) {
    if (known(name)) person(name).c = Math.max(0, person(name).c - n);
  }
  function startAsk(/** @type {any} */ which) {
    if (ask || !match || !big()) return false;
    const early = match.score[0] + match.score[1] === 0 && !match.late;
    const list = X.ASKS.filter((a) => (!a.early || early) && (!a.rare || o.rand() < 0.35) && !had.has("ask:" + a.id));
    const a = which ? X.ASKS.find((x) => x.id === which) : list.length ? pickOf(list) : null;
    if (!a) return false;
    had.add("ask:" + a.id);
    const rich = regulars().filter((c) => c.role !== "lurker" && person(c.name).c >= a.cost);
    const who = rich.length && o.rand() < 0.6 ? pickOf(rich) : stranger();
    pay(who.name, a.cost);
    const t = o.now();
    ask = { id: a.id, need: a.need, n: a.n, done: 0, who: who.name, text: { de: a.de, en: a.en }, until: a.secs ? t + a.secs * 1000 : 0, hit: 0, over: false };
    tell("ask", { who: who.name, n: pts(a.cost), text: ask.text[L()] }, 0, "ask");
    o.notice({ title: T.fill(L() === "de" ? "{who} wünscht sich" : "{who} asks", { who: who.name }), text: ask.text[L()], color: "#b18cff" });
    chorus(X.AFTER, "ask", crowd(0.9), {}, "funny", 1500);
    return true;
  }
  function endAsk(/** @type {boolean} */ ok) {
    const a = ask;
    if (!a) return;
    ask = null;
    tell(ok ? "askOk" : "askNo", { text: a.text[L()] }, 0, "ask");
    if (ok) {
      o.notice({ title: L() === "de" ? "Geschafft!" : "Done!", text: a.text[L()], color: "#5fd38d" });
      o.grant({ follows: Math.round(o.viewers() * 0.004), bits: 50 + 50 * Math.floor(o.rand() * 6) });
      heat(3);
      feel(a.who, 2);
    }
    chorus(X.AFTER, ok ? "askOk" : "askNo", crowd(ok ? 1.5 : 1), {}, ok ? "hype" : "funny", 700);
  }

  // ------------------------------------------------------------------ predictions: channel points on yes or no

  const pts = (/** @type {number} */ n) => Math.round(n).toLocaleString(L() === "de" ? "de-CH" : "en-US");
  /**
   * A prediction opens: for the match that just started, or for the next one (then it stays open until shortly after
   * the kickoff). by: a mod's name, "" for the streamer. @returns {boolean}
   */
  function openBet(id = "", by = "", chance = 0) {
    const t = o.now();
    if (closed || bet || !big() || o.viewers() < 5) return false;
    if (match && (match.score[0] + match.score[1] > 0 || t - match.at > 60000)) return false;
    const list = X.BETS.filter((b) => (id ? b.id === id : !had.has("bet:" + b.id)) && (!b.self || !o.plays || o.plays()));
    if (!list.length) return false;
    let r = o.rand() * list.reduce((a, b) => a + b.w, 0);
    const b = list.find((x) => (r -= x.w) <= 0) || list[0];
    // (the big question comes back every match, the others once a stream by themselves)
    if (b.id !== "win") had.add("bet:" + b.id);
    const real = clamp(chance || b.chance, 0.05, 0.95);
    const yes = clamp(Math.round((real * 0.75 + 0.12 + (o.rand() - 0.5) * 0.24) * 100), 5, 95);
    /** @type {Record<string, { y: boolean, c: number }>} */ const who = {};
    let own = [0, 0];
    for (const c of regulars().filter((x) => x.role !== "lurker").slice(0, 7)) {
      const p = person(c.name);
      if (p.c < 20) continue;
      const y = o.rand() < clamp(yes / 100 + (b.id === "ot" || b.id === "goals5" ? 0 : p.m * 0.05 - (c.role === "troll" ? 0.45 : 0)), 0.05, 0.97);
      const all = o.rand() < (c.role === "troll" ? 0.3 : 0.08);
      const stake = all ? p.c : Math.max(10, Math.round((p.c * (0.05 + o.rand() * 0.35)) / 10) * 10);
      who[c.name] = { y, c: stake };
      own[y ? 0 : 1] += stake;
      if (all && stake >= 100) put(c, T.pick(X.MEMORY, "allIn", o.lang(), o.rand, { vars: { name: o.name(), n: pts(stake) }, used: o.used }), "chat", 2500 + o.rand() * 9000, "hype");
    }
    const people = Math.max(Object.keys(who).length, Math.round(o.viewers() * (0.22 + o.rand() * 0.16)));
    const crowdPts = Math.max(0, people - Object.keys(who).length) * (120 + o.rand() * 380);
    const sides = [Math.round(own[0] + (crowdPts * yes) / 100), Math.round(own[1] + (crowdPts * (100 - yes)) / 100)];
    bet = { id: b.id, de: b.de, en: b.en, yes, who, people, sides, open: true, at: t, until: match ? t + BET_OPEN : 0, by };
    tell("bet", { q: text(b, {}), n: share() }, match ? 1200 : 0, "bet");
    const mod = by && o.cast().find((c) => c.name === by);
    if (mod) put(mod, T.pick(X.AFTER, "modBet", o.lang(), o.rand, { vars: { name: o.name() }, used: o.used }), "chat", 2400);
    chorus(X.AFTER, "bet", crowd(0.7), {}, "funny", 3200);
    return true;
  }
  const part = () => (bet.open ? clamp((o.now() - bet.at) / 25000, 0.05, 1) : 1);
  /** how many of a hundred points are on yes */
  const share = () => clamp(Math.round((bet.sides[0] / Math.max(1, bet.sides[0] + bet.sides[1])) * 100), 1, 99);
  /** what one point brings on each side */
  const pays = () => bet.sides.map((/** @type {number} */ s) => Math.round(((bet.sides[0] + bet.sides[1]) / Math.max(1, s)) * 100) / 100);
  function lockBet() {
    if (!bet || !bet.open) return;
    bet.open = false;
    tell("betLock", { n: pts(bet.sides[0] + bet.sides[1]), k: pts(bet.people) }, 0, "bet");
  }
  /** what the match says to the question: true, false, or null (nobody can tell, the points go back) */
  function outcome(/** @type {any} */ b, /** @type {any} */ r) {
    const m = match || fresh();
    if (b.id === "win") return r.my > r.their;
    if (r.forfeit) return null;
    if (b.id === "yourGoal") return m.mine > 0 ? true : r.my > 0 && !m.goals ? null : false;
    if (b.id === "goals5") return r.my + r.their >= 5;
    if (b.id === "ot") return r.ot == null ? null : !!r.ot;
    if (b.id === "clean") return r.their === 0;
    const first = r.first == null ? m.first : r.first;
    return r.my + r.their === 0 || first == null ? null : !!first;
  }
  function settle(/** @type {any} */ r) {
    const b = bet;
    if (!b) return;
    const is = r ? outcome(b, r) : null;
    if (is == null) {
      bet = null;
      return tell("betBack", {}, 900, "bet");
    }
    const side = is ? 0 : 1;
    const rate = pays()[side];
    const part = b.sides[side] / Math.max(1, b.sides[0] + b.sides[1]);
    bet = null;
    tell(is ? "betYes" : "betNo", { n: pts(b.sides[0] + b.sides[1]), k: pts(Math.max(1, b.people * part)) }, 900, "bet");
    let wait = 2600;
    /** @type {{ name: string, n: number } | null} */ let top = null;
    for (const [name, x] of Object.entries(b.who)) {
      const right = x.y === is;
      const p = person(name);
      const won = right ? Math.round(x.c * (rate - 1)) : 0;
      p.c = clamp(p.c + (right ? won : -x.c), 0, 1e7);
      if (right) p.r++;
      else p.w++;
      if (right && (!top || won > top.n)) top = { name, n: won };
      const c = o.cast().find((q) => q.name === name);
      if (!c || o.rand() > (p.c < 50 ? 0.9 : 0.4)) continue;
      const key = right ? "rightBet" : p.c < 50 ? "broke" : "wrongBet";
      put(c, T.pick(X.MEMORY, key, o.lang(), o.rand, { vars: { name: o.name(), n: pts(key === "broke" && p.c < 1 ? x.c : p.c) }, used: o.used }), "chat", wait, right ? "good" : "sad");
      wait += 900 + o.rand() * 1200;
    }
    if (top && top.n >= 10) tell("betTop", { who: top.name, n: pts(top.n) }, 1700, "bet");
  }

  // ------------------------------------------------------------------ the match

  /** a match starts: what the regulars think of it. @param {{ opp?: string, chance?: number }} info */
  function start(info = {}) {
    if (closed) return;
    if (ask) endAsk(false);
    // (the match before ended without a word: nobody can tell who was right)
    if (bet && bet.until) settle(null);
    match = { ...fresh(), opp: info.opp };
    if (bet) return void (bet.until = o.now() + BET_OPEN);
    const mods = regulars().filter((c) => c.role === "mod");
    if (!mods.length || !lvl() || o.rand() > 0.6 * Math.min(1.5, lvl())) return;
    openBet("", pickOf(mods).name, info.chance == null ? 0 : num(info.chance));
  }
  /** it is over: { my, their, ot, first }. Bets, a wish that needed the end, what stays in the memory */
  function end(/** @type {{ my: number, their: number, forfeit?: string, ot?: boolean, first?: boolean | null }} */ r) {
    if (closed) return;
    const won = r.my > r.their;
    if (ask) endAsk(ask.need === "clean" ? r.their === 0 : false);
    if (r.forfeit) react(r.forfeit === "them" ? "theyForfeit" : "youForfeit", { opp: match && match.opp });
    for (const c of regulars().slice(0, 12)) {
      feel(c.name, won ? (o.rand() < 0.5 ? 1 : 0) : o.rand() < 0.35 ? -1 : 0);
      if (big()) person(c.name).c += 50;
    }
    if (bet && bet.until) settle(r);
    o.mem.last = { my: r.my, their: r.their, opp: (match && match.opp) || "" };
    match = null;
  }
  function feel(/** @type {string} */ name, /** @type {number} */ by) {
    if (!by || !known(name)) return;
    const p = person(name);
    p.m = clamp(p.m + by, -8, 12);
  }

  // ------------------------------------------------------------------ talks, memories

  function talk(/** @type {string} */ when, /** @type {any} */ vars = {}) {
    const list = X.TALKS.map((x, i) => ({ x, i })).filter(({ x, i }) => x.when === when && !had.has("talk:" + i));
    if (!list.length || o.viewers() < 6) return false;
    const { x, i } = pickOf(list);
    const lines = /** @type {any} */ (x)[L()];
    if (lines.some((/** @type {string} */ l) => /\{score\}/.test(l)) && !vars.score) return false;
    had.add("talk:" + i);
    /** @type {any[]} */ const who = [];
    while (who.length < 3) who.push(anyone(who.map((w) => w.name)));
    let wait = 600;
    for (const raw of lines) {
      const at = Number(raw[0]);
      const line = T.fill(raw.slice(2), { name: o.name(), 0: who[0].name, 1: who[1].name, 2: who[2].name, ...vars });
      // (somebody reads it first, then types: the longer the line, the longer it takes)
      wait += 900 + line.length * 38 + o.rand() * 900;
      outbox.push({ at: o.now() + wait, line: { name: who[at].name, text: line, kind: "chat", badges: who[at].badges.slice(), talk: true } });
    }
    return true;
  }
  /** a regular says what only somebody who was here before can say */
  function memory() {
    const list = regulars().filter((c) => c.role !== "lurker" && !had.has("mem:" + c.name));
    if (!list.length) return false;
    const c = pickOf(list);
    const p = person(c.name);
    const l = o.mem.last;
    const key = p.m >= 6 ? "fan" : p.m <= -4 ? "hater" : p.s >= 3 && o.rand() < 0.5 ? "streak" : l && p.s >= 2 ? (l.my > l.their ? "lastWin" : "lastLoss") : "";
    if (!key) return false;
    had.add("mem:" + c.name);
    const line = T.pick(X.MEMORY, key, o.lang(), o.rand, { vars: { name: o.name(), n: p.s, score: l ? `${l.my}:${l.their}` : undefined }, used: o.used });
    put(c, line, "chat", 300, key === "hater" || key === "lastLoss" ? "sad" : "good");
    return !!line;
  }

  // ------------------------------------------------------------------ things that happen by themselves

  function combo(/** @type {string} */ mood) {
    const n = Math.min(18, Math.round((1 + Math.log10(1 + o.viewers()) * 3.2) * (0.6 + o.rand() * 0.8)));
    if (n < 4 || o.rand() > 0.6) return;
    const e = o.emotes() ? pickOf(/** @type {any} */ (X.EMOTES)[mood]) : pickOf(/** @type {any} */ (X.EMOJI)[mood]);
    let wait = 900;
    for (let i = 0; i < n; i++) {
      const who = o.rand() < 0.25 && regulars().length ? pickOf(regulars()) : stranger();
      outbox.push({ at: o.now() + wait, line: { name: who.name, text: e, kind: "emote", badges: who.badges.slice() } });
      wait += 90 + o.rand() * 260;
    }
    tell("combo", { n, e }, wait + 300, "combo");
  }
  /** something good for the hype train; enough of it in a short time and one leaves */
  function heat(/** @type {number} */ n) {
    const t = o.now();
    if (!lvl() || !big()) return;
    if (train) {
      train.points += n;
      train.until = t + TRAIN_WAIT;
      const at = 1 + Math.floor(Math.sqrt(train.points / 5));
      if (at > train.level && train.level < 5) {
        train.level = Math.min(5, at);
        tell("hypeLevel", { n: train.level }, 0, "hype");
        o.grant({ subs: train.level >= 3 ? 1 : 0, follows: Math.round(o.viewers() * 0.003 * train.level) });
        chorus(X.AFTER, "hype", crowd(1 + train.level * 0.15), {}, "hype", 400);
      }
      return;
    }
    fuel = fuel.filter((f) => t - f.at < 5 * 60000);
    fuel.push({ at: t, n });
    if (fuel.reduce((a, f) => a + f.n, 0) < 9 || o.viewers() < 20) return;
    fuel = [];
    train = { level: 1, points: 0, until: t + TRAIN_WAIT };
    tell("hypeStart", {}, 0, "hype");
    chorus(X.AFTER, "hype", crowd(1.3), {}, "hype", 500);
  }

  const HAPPEN = {
    gift() {
      const v = o.viewers();
      const who = anyone();
      const big = v < 60 ? 1 : v < 600 ? pickOf([1, 1, 2, 3, 5]) : v < 5000 ? pickOf([1, 5, 5, 10]) : pickOf([5, 10, 10, 20]);
      if (big === 1) tell("giftOne", { who: who.name, to: T.chatName(o.rand) }, 0, "sub");
      else tell("gift", { who: who.name, n: big }, 0, "sub");
      o.grant({ subs: big });
      heat(2 + big);
      chorus(X.AFTER, "gift", crowd(big >= 5 ? 1.5 : 0.8), { who: who.name }, "hype", 700);
      return true;
    },
    resub() {
      const c = regulars().filter((x) => x.badges.includes("sub"));
      if (!c.length) return false;
      const who = pickOf(c);
      const n = 2 + person(who.name).s + Math.floor(o.rand() * 9);
      tell("resub", { who: who.name, n, text: pickOf(/** @type {any} */ (X.CHEERS)[L()]) }, 0, "sub");
      heat(2);
      return true;
    },
    bits() {
      const who = anyone();
      const v = o.viewers();
      const n = 100 * (1 + Math.floor(o.rand() * (v < 100 ? 2 : v < 2000 ? 8 : 30)));
      tell("bits", { who: who.name, n, text: pickOf(/** @type {any} */ (X.CHEERS)[L()]) }, 0, "bits");
      o.grant({ bits: n });
      heat(1 + Math.round(n / 500));
      chorus(X.AFTER, "bits", crowd(0.7), { who: who.name }, "good", 900);
      return true;
    },
    first() {
      const who = stranger();
      tell("first", { who: who.name }, 0, "first");
      chorus(X.AFTER, "first", crowd(0.7), { who: who.name }, "good", 900);
      return true;
    },
    timeout() {
      const c = regulars().find((x) => x.role === "troll");
      const mods = regulars().filter((x) => x.role === "mod");
      if (!c || jailed || !mods.length) return false;
      jailed = { ...c, until: o.now() + 60000 };
      tell("timeout", { who: c.name, mod: pickOf(mods).name }, 0, "mod");
      chorus(X.AFTER, "timeout", crowd(1), { who: c.name }, "funny", 600);
      return true;
    },
    emoteOnly() {
      if (o.viewers() < 40 || emoteOnly > o.now() || !regulars().some((c) => c.role === "mod")) return false;
      emoteOnly = o.now() + 20000;
      tell("emoteOnly", {}, 0, "mod");
      tell("emoteOnlyOff", {}, 20500, "mod");
      return true;
    },
    pasta() {
      const list = /** @type {any} */ (X.PASTA)[L()];
      const i = Math.floor(o.rand() * list.length) % list.length;
      if (had.has("pasta:" + i) || o.viewers() < 25) return false;
      had.add("pasta:" + i);
      const line = T.fill(list[i], { name: o.name() });
      let wait = 200;
      for (let k = 0, n = 2 + Math.min(4, Math.floor(Math.log10(1 + o.viewers()) * 1.2)); k < n; k++) {
        const who = stranger();
        outbox.push({ at: o.now() + wait, line: { name: who.name, text: line, kind: "wave", badges: who.badges.slice() } });
        wait += 500 + o.rand() * 1400;
      }
      return true;
    },
    redeem() {
      const r = pickOf(X.REDEEMS);
      const key = "redeem:" + r.en;
      if (had.has(key)) return false;
      had.add(key);
      const rich = regulars().filter((c) => c.role !== "lurker" && person(c.name).c >= r.cost);
      const who = rich.length && o.rand() < 0.7 ? pickOf(rich) : stranger();
      pay(who.name, r.cost);
      tell("redeem", { who: who.name, n: pts(r.cost), text: text(r, {}) }, 0, "ask");
      chorus(X.AFTER, "redeem", crowd(0.7), {}, "funny", 1200);
      return true;
    },
    vip() {
      const c = regulars().filter((x) => x.role !== "mod" && x.role !== "lurker" && !x.badges.includes("vip") && person(x.name).c >= X.VIP_COST)[0];
      if (!c) return false;
      pay(c.name, X.VIP_COST);
      person(c.name).v = 1;
      c.badges.unshift("vip");
      tell("vip", { who: c.name, n: pts(X.VIP_COST) }, 0, "sub");
      chorus(X.AFTER, "vip", crowd(1.1), { who: c.name }, "good", 800);
      return true;
    },
    small: () => !big() && chorus({ small: X.SMALL }, "small", 1, {}, "good", 300) > 0,
    points() {
      const c = regulars().filter((x) => x.role !== "lurker" && !had.has("rich:" + x.name) && person(x.name).c >= 3000)[0];
      if (!c) return false;
      had.add("rich:" + c.name);
      put(c, T.pick(X.MEMORY, "rich", o.lang(), o.rand, { vars: { name: o.name(), n: pts(person(c.name).c) }, used: o.used }), "chat", 300, "funny");
      return true;
    },
    poll: () => startPoll(),
    ask: () => startAsk(),
    lag: () => chorus(X.AFTER, "lag", Math.max(2, crowd(0.9)), {}, "funny", 200) > 0,
    memory: () => memory(),
  };
  /** what can happen now, and how likely against the rest */
  const CHANCE = { gift: 3, resub: 3, bits: 4, first: 2.5, timeout: 1.2, emoteOnly: 0.6, pasta: 1, poll: 2, lag: 0.8, memory: 3, redeem: 2.6, vip: 1.5, points: 1, small: 0 };
  /** what a channel without the first level does not have */
  const LATER = ["gift", "resub", "bits", "poll", "ask", "redeem", "vip", "points"];

  function startPoll() {
    if (poll || !big() || o.viewers() < 5) return false;
    const list = X.POLLS.map((x, i) => ({ x, i })).filter(({ i }) => !had.has("poll:" + i));
    if (!list.length || polls >= 5) return false;
    const { x, i } = pickOf(list);
    had.add("poll:" + i);
    polls++;
    const answers = /** @type {any} */ (x.a)[L()].map((/** @type {string} */ a) => T.fill(a, { name: o.name() }));
    const raw = answers.map(() => 0.15 + o.rand());
    const sum = raw.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0);
    poll = { q: text(x.q, {}), a: answers, goal: raw.map((/** @type {number} */ r) => r / sum), from: o.now(), until: o.now() + 30000 };
    tell("poll", { q: poll.q, a: answers.join(" / ") }, 0, "poll");
    let wait = 1200;
    for (let k = 0, n = Math.max(1, crowd(0.9)); k < n; k++) {
      const line = T.pick(X.AFTER, "poll", o.lang(), o.rand, { vars: { a: pickOf(answers) }, used: o.used });
      put(anyone(), line, "chat", wait, "funny");
      wait += 900 + o.rand() * 1800;
    }
    return true;
  }
  /** how the votes stand: they come in over the time it runs */
  function votes(/** @type {any} */ p) {
    const part = clamp((o.now() - p.from) / (p.until - p.from), 0, 1);
    const n = Math.round(o.viewers() * 0.35 * part);
    const list = p.goal.map((/** @type {number} */ g) => Math.round(g * 100));
    list[0] += 100 - list.reduce((/** @type {number} */ a, /** @type {number} */ b) => a + b, 0);
    return { n, list };
  }

  /** every few seconds. where: "match", "freeplay", "menu" or "" */
  function beat(where = "") {
    if (closed) return;
    const t = o.now();
    const v = o.viewers();
    if (!seen.size) for (const c of o.cast()) (seen.add(c.name), person(c.name).s++, big() && (person(c.name).c += 100));
    if (ask && ask.until && t > ask.until) endAsk(false);
    if (bet && bet.open && bet.until && t > bet.until) lockBet();
    // watching brings channel points, a sub a fifth more
    if (big() && t - pointsAt >= 60000) {
      if (pointsAt) for (const c of o.cast()) person(c.name).c += c.badges.includes("sub") ? 24 : 20;
      pointsAt = t;
    }
    if (jailed && t > jailed.until) {
      const c = jailed;
      jailed = null;
      put(c, T.pick(X.MEMORY, "freed", o.lang(), o.rand, { vars: { name: o.name() }, used: o.used }), "chat", 0, "funny");
    }
    if (poll && t > poll.until) {
      const list = votes(poll).list;
      const best = list.indexOf(Math.max(...list));
      tell("pollEnd", { a: poll.a[best], n: list[best] }, 0, "poll");
      chorus(X.AFTER, "pollEnd", crowd(0.7), {}, "funny", 900);
      poll = null;
    }
    if (train && t > train.until) {
      tell("hypeEnd", { n: train.level }, 0, "hype");
      train = null;
    }
    // round numbers of viewers, once each
    const round = [100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000].filter((x) => v >= x).pop() || 0;
    if (!milestone) milestone = round || 1;
    else if (round > milestone) {
      milestone = round;
      tell("milestone", { n: round.toLocaleString(L() === "de" ? "de-CH" : "en-US") }, 0, "event");
      chorus(X.AFTER, "milestone", crowd(1.2), { n: round }, "hype", 700);
      heat(2);
    }
    if (where === "freeplay") react("warmup");
    else if (where === "menu" && t - (last.get("busy") ?? t) > 120000) react("menuIdle");
    if (where !== "menu") last.set("busy", t);
    else if (!last.has("busy")) last.set("busy", t);
    // (in a match the game is what people look at: less of the rest, and only what fits)
    const inMatch = !!match;
    if (t > talkAt && !BUSY.has(String(last.get("mood")))) {
      if (!inMatch && lvl()) talk("idle");
      talkAt = t + (45000 + o.rand() * 70000) / Math.max(0.5, lvl());
    }
    if (t > eventAt && lvl()) {
      eventAt = t + ((inMatch ? 38000 : 26000) + o.rand() * 45000) / (lvl() * (1 + Math.min(1, Math.log10(1 + v) / 5)));
      happen(inMatch);
    }
  }
  function happen(/** @type {boolean} */ inMatch) {
    /** @type {Record<string, number>} */ const w = { ...CHANCE };
    if (inMatch) ((w.ask = 5), (w.poll = 0.4), (w.lag = 0.3));
    const v = o.viewers();
    if (v < 15) ((w.gift = 0.6), (w.bits = 0.8));
    if (!big()) {
      for (const id of LATER) w[id] = 0;
      w.small = 5;
    }
    for (let k = 0; k < 4; k++) {
      const keys = Object.keys(w).filter((x) => w[x] > 0);
      let r = o.rand() * keys.reduce((a, x) => a + w[x], 0);
      const id = keys.find((x) => (r -= w[x]) <= 0) || keys[0];
      if (!id) return "";
      if (/** @type {any} */ (HAPPEN)[id]()) return id;
      w[id] = 0;
    }
    return "";
  }

  /** a moment of streams.js came: a talk that fits it */
  function moment(/** @type {string} */ trigger, /** @type {any} */ vars = {}) {
    if (closed || trigger === "idle") return;
    last.set("busy", o.now());
    const when = { win: "win", shutout: "win", seriesWin: "win", loss: "loss", seriesLoss: "loss", bigDeficit: "bigDeficit", comeback: "comeback", overtime: "overtime" }[trigger];
    if (when && lvl() && o.rand() < (when === "win" || when === "loss" ? 0.45 : 0.3)) talk(when, vars);
    if (["comeback", "otWinner", "title", "seriesWin", "hatTrick", "signing"].includes(trigger)) heat(3);
    if (trigger === "win" || trigger === "shutout" || trigger === "raid") heat(1);
  }

  /** the streamer wrote something: the chat answers, in words that fit it */
  function answer(/** @type {string} */ said) {
    if (closed) return 0;
    const kind = X.SAID.find((s) => s.re.test(said)) || X.SAID[X.SAID.length - 1];
    const mood = { thanks: "good", hello: "good", sorry: "good", rage: "funny", hype: "hype", bye: "sad", joke: "funny" }[kind.id] || "good";
    const n = Math.max(1, crowd(kind.id === "hype" || kind.id === "hello" ? 1.4 : 1.1));
    const got = answering(() => chorus({ [kind.id]: { de: kind.de, en: kind.en } }, kind.id, n, {}, mood, 900));
    if (kind.id === "thanks" || kind.id === "hello") for (const c of regulars().slice(0, 3)) feel(c.name, 1);
    return got;
  }

  /** about every second: what is due goes out. @returns {number} */
  function pump() {
    const t = o.now();
    if (!outbox.length) return 0;
    const due = outbox.filter((x) => x.at <= t).sort((a, b) => a.at - b.at);
    if (!due.length) return 0;
    outbox = outbox.filter((x) => x.at > t);
    for (const x of due) o.say(x.line);
    return due.length;
  }

  return {
    // for the answers to what is said out loud (voice/talk.js)
    put: (/** @type {Parameters<typeof put>} */ ...a) => answering(() => put(...a)),
    anyone,
    regulars,
    crowd,
    feel,
    react,
    chatter,
    event,
    start,
    end,
    beat,
    pump,
    moment,
    answer,
    happen,
    poll: startPoll,
    ask: startAsk,
    bet: openBet,
    /** the channel moved up ("affiliate", "partner"), or somebody moderates now ("newMod") */
    grew(/** @type {string} */ id, /** @type {any} */ vars = {}) {
      if (closed) return;
      tell(id, vars, 0, id === "newMod" ? "mod" : "sub");
      if (id !== "newMod") o.notice({ title: id === "partner" ? "Twitch Partner!" : "Twitch Affiliate!", text: text(/** @type {any} */ (X.EVENTS)[id], {}).replace(/ \S*$/, ""), color: "#b18cff" });
      chorus(X.AFTER, id, crowd(id === "newMod" ? 1 : 1.6) || 1, vars, "hype", 700);
    },
    /** the regulars with their channel points, the richest first */
    people: () =>
      o
        .cast()
        .map((c) => ({ c, p: person(c.name) }))
        .sort((a, b) => b.p.c - a.p.c)
        .map(({ c, p }) => ({ name: c.name, badges: c.badges.slice(), points: big() ? p.c : null, right: p.r, wrong: p.w, streams: p.s })),
    /** somebody who is timed out writes nothing */
    muted: () => (jailed ? jailed.name : ""),
    emoteOnly: () => emoteOnly > o.now(),
    /** for the stream page: what runs at the moment */
    view: () => ({
      train: train ? { level: train.level, part: clamp((train.points - 5 * (train.level - 1) ** 2) / (5 * (train.level ** 2 - (train.level - 1) ** 2)), 0, 1), secs: Math.max(0, Math.round((train.until - o.now()) / 1000)) } : null,
      poll: poll ? { q: poll.q, a: poll.a.map((/** @type {string} */ a, /** @type {number} */ i) => ({ text: a, part: votes(poll).list[i] })), votes: votes(poll).n, secs: Math.max(0, Math.round((poll.until - o.now()) / 1000)) } : null,
      bet: bet
        ? {
            text: text(bet, {}),
            yes: share(),
            sides: [
              { text: L() === "de" ? "Ja" : "Yes", part: share(), pays: pays()[0] },
              { text: L() === "de" ? "Nein" : "No", part: 100 - share(), pays: pays()[1] },
            ],
            // (they come in one after the other)
            points: Math.round((bet.sides[0] + bet.sides[1]) * part()),
            people: Math.round(bet.people * part()),
            open: bet.open,
            next: !bet.until,
            secs: bet.open && bet.until ? Math.max(0, Math.round((bet.until - o.now()) / 1000)) : null,
            by: bet.by,
          }
        : null,
      ask: ask ? { who: ask.who, text: ask.text[L()], done: ask.done, n: ask.n, secs: ask.until ? Math.max(0, Math.round((ask.until - o.now()) / 1000)) : null } : null,
    }),
    waiting: () => outbox.length,
    close() {
      closed = true;
      outbox = [];
    },
  };
}

module.exports = { createLife, LEVEL, PACE, STYLES };
