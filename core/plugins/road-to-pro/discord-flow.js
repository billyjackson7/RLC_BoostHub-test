"use strict";

/**
 * How busy the Discord is and who writes. Nothing of this is saved: what was said on a day follows from the career, the day
 * and the channel, so it can be written again whenever somebody scrolls up, and a career of ten years is no bigger for it.
 * What is about you (direct messages, answers, mentions, news) is still in the career's own feed; the page puts both together.
 *
 * Who writes: on the big server mostly Diamond to GC2, a few GC3 and SSL, a pro once in a while. On closed servers the
 * lower and middle part of the people there, not its stars. Most posts come from regulars, as everywhere.
 * Pure functions, shared with the window (ctx.roadFlow). Times are minutes of a day.
 */

const Crowd = typeof require === "function" ? require("./crowd") : ctx.roadCrowd;
const Talks = typeof require === "function" ? require("./discord-dialogues") : ctx.roadTalks;
const LftText = typeof require === "function" ? require("./discord-lft") : ctx.roadLft;
const Rk = typeof require === "function" ? require("./ranks") : ctx.roadRanks;
const { rng, hash } = Crowd;

/** live: seconds between two posts while you read; day: posts of a whole day; typing: how many write at once at most */
const PACE = {
  quiet: { typing: 1, live: { big: [45, 75], small: [70, 120], lft: [150, 260], scrims: [200, 320] }, day: { big: [10, 18], small: [3, 6], lft: [2, 4], scrims: [0, 2] } },
  normal: { typing: 2, live: { big: [6, 15], small: [15, 35], lft: [45, 90], scrims: [80, 140] }, day: { big: [40, 60], small: [12, 20], lft: [5, 8], scrims: [1, 3] } },
  bustling: { typing: 3, live: { big: [2, 6], small: [6, 14], lft: [20, 45], scrims: [40, 80] }, day: { big: [80, 120], small: [24, 36], lft: [10, 14], scrims: [2, 5] } },
};
/** the chat rests after this long without a hand on anything, or after this many posts nobody reacted to */
const IDLE = { ms: 110000, posts: 28 };
/** posts on the page at once, and kept in memory per channel */
const SHOWN = 90, KEPT = 400;

const paceOf = (id) => PACE[id] || PACE.normal;
/** big, small, lft, scrims; null: nobody chats there (announcements, news) */
const kindOf = (channel) => (channel === "general" ? "big" : channel === "lft" ? "lft" : channel === "scrims" ? "scrims" : /^(rlcs|t:.*):general$/.test(channel) ? "small" : null);

const DAY = 864e5;
const dayNo = (iso) => Math.floor(Date.parse(String(iso).slice(0, 10) + "T12:00:00Z") / DAY);
const isoOf = (n) => new Date(n * DAY + DAY / 2).toISOString().slice(0, 10);
const between = ([a, b], u) => a + (b - a) * u;

// ------------------------------------------------------------------ who writes

/** of 100 conversations on the big server this many are begun by ... */
const SHARE = [["plat", 3], ["dia", 27], ["champ", 32], ["gc12", 20], ["gc3", 9], ["ssl", 9]];
const LFT_SHARE = [["plat", 5], ["dia", 30], ["champ", 37], ["gc12", 20], ["gc3", 5], ["ssl", 3]];
const bucketOf = (m) => {
  const g = Crowd.groupIdOf(m);
  return g === "gc" ? ((Number(m.mmr2) || Number(m.mmr)) >= 1715 ? "gc3" : "gc12") : g;
};

/**
 * Everything the chat needs to know of a career.
 * o: { key, pace, day, region, name, mmr, members, events, servers: { [channel]: members }, out: names that never write here }
 */
function world(o) {
  const out = new Set((o.out || []).concat(o.name).map((n) => String(n || "").toLowerCase()));
  const crowd = Crowd.of(o.key), home = String(o.region || "eu").toLowerCase();
  const taken = new Set((o.members || []).map((m) => String(m.name).toLowerCase()));
  let known = null;
  return {
    ...o, home, crowd, out, taken, regulars: new Map(),
    /** the people with a name of their own, by rank */
    get known() {
      if (known) return known;
      known = { pro: [], ssl: [], gc3: [], gc12: [], champ: [], dia: [], plat: [] };
      for (const m of o.members || []) if (m && m.name && !out.has(m.name.toLowerCase())) known[bucketOf(m)].push(m);
      return known;
    },
  };
}

const RANGE = { ssl: [0, 0, 9999], gc3: [1, 1715, 9999], gc12: [1, 0, 1714], champ: [2, 0, 9999], dia: [3, 0, 9999], plat: [4, 0, 9999] };
/** somebody of the crowd in this part of the ranks */
function stranger(w, bucket, rand) {
  const [k, lo, hi] = RANGE[bucket], g = w.crowd.groups[k];
  let i = g.from;
  for (let n = 0; n < 24; n++) {
    i = g.from + Math.floor(rand() * g.size);
    const v = w.crowd.mmrAt(i);
    if (v < lo || v > hi) continue;
    if (n < 8 && rand() < 0.45 && w.crowd.regionAt(i) !== w.home) continue;
    if (!w.taken.has(w.crowd.name(i).toLowerCase())) break;
  }
  return w.crowd.member(i);
}
/** the people of a channel who write all the time: about a hundred and fifty, others every month */
function regularsOf(w, bucket, month) {
  const key = bucket + month;
  if (w.regulars.has(key)) return w.regulars.get(key);
  const many = Math.max(6, Math.round(150 * (SHARE.find((x) => x[0] === bucket)?.[1] || 4) / 100)), rand = rng(`${w.key}:reg:${key}`);
  // (by their name and not by their place in the list: the list changes every day)
  const own = w.known[bucket].map((m) => [hash(`${w.key}:${month}:${m.name}`), m]).sort((a, b) => a[0] - b[0]).slice(0, Math.round(many * 0.35)).map((x) => x[1]);
  while (own.length < many) own.push(stranger(w, bucket, rand));
  w.regulars.set(key, own);
  return own;
}
function pickShare(share, rand) {
  let x = rand() * share.reduce((n, y) => n + y[1], 0);
  for (const [id, n] of share) if ((x -= n) < 0) return id;
  return share[0][0];
}
/** closed servers: the people there with their weights, the best ones write least */
function closedOf(w, channel) {
  const key = "closed:" + channel;
  if (w.regulars.has(key)) return w.regulars.get(key);
  const all = ((w.servers || {})[channel] || []).filter((m) => m && m.name && !w.out.has(m.name.toLowerCase())).sort((a, b) => (Number(b.pro) - Number(a.pro)) || (b.mmr || b.mmr2 || 0) - (a.mmr || a.mmr2 || 0));
  const n = all.length, month = String(w.day).slice(0, 7);
  const list = all
    .map((m, i) => {
      const at = n > 1 ? i / (n - 1) : 1, weight = (i < 30 || at < 0.1 ? 0.04 : 0.25) + Math.pow(at, 0.7);
      return [-Math.log((hash(`${w.key}:${channel}:${month}:${m.name}`) + 1) / 4294967297) / weight, m];
    })
    .sort((a, b) => a[0] - b[0]).slice(0, 70).map((x) => x[1]);
  w.regulars.set(key, list);
  return list;
}
/** who begins. near: somebody of the same lobbies as this one */
function speaker(w, channel, rand, { near = null, not = [] } = {}) {
  const month = String(w.day).slice(0, 7), ok = (m) => m && !not.includes(m.name);
  const from = () => {
    if (kindOf(channel) === "small") {
      const list = closedOf(w, channel);
      return list[Math.floor(rand() * list.length)] || null;
    }
    const bucket = near ? bucketOf(near) : pickShare(SHARE, rand), b = bucket === "pro" ? "ssl" : bucket;
    const list = regularsOf(w, b, month);
    return rand() < 0.72 ? list[Math.floor(rand() * list.length)] : w.known[b].length && rand() < 0.3 ? w.known[b][Math.floor(rand() * w.known[b].length)] : stranger(w, b, rand);
  };
  let best = null;
  for (let n = 0; n < (near ? 14 : 4); n++) {
    const m = from();
    if (!ok(m)) continue;
    const gap = near ? Math.abs((m.mmr2 || 0) - (near.mmr2 || 0)) : 0;
    if (!best || gap < best[0]) best = [gap, m];
    if (gap <= 90) break;
  }
  return best && best[1];
}

// ------------------------------------------------------------------ what is said

const varsOf = (w, m, rand, more) => ({ rank: Rk.rankShort(m.mmr2 || m.mmr, 2).toLowerCase(), mmr: Math.round((m.mmr2 || m.mmr || 1000) / 10) * 10, region: (m.region || w.home).toLowerCase(), n: 3 + Math.floor(rand() * 6), ...more });
const OF_KIND = { big: Talks.TALKS.filter((x) => x.ch === "g"), t: Talks.TALKS.filter((x) => x.ch === "t"), r: Talks.TALKS.filter((x) => x.ch === "r") };
/**
 * The n-th conversation of a channel: every subject comes once before one comes again, never twice within half a round, and
 * the same words only after all the others of that subject.
 */
function subject(w, channel, n) {
  const list = channel === "general" ? OF_KIND.big : channel.startsWith("rlcs") ? OF_KIND.r : OF_KIND.t;
  const round = Math.floor(n / list.length), rand = rng(`${w.key}:deck:${channel}:${round}`);
  const half = Math.ceil(list.length / 2);
  const mix = (part) => part.map((x) => [rand(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const talk = [...mix(list.slice(0, half)), ...mix(list.slice(half))][n % list.length];
  const turn = round + (hash(talk.id) % 7);
  return { talk, open: talk.open[turn % talk.open.length], more: talk.talk[turn % talk.talk.length] || [] };
}
/** the reactions a post ends up with: about one post in five gets any */
function reactions(rand, mood, much = false) {
  if (!much && rand() > 0.19) return null;
  const list = Talks.REACT[mood] || Talks.REACT.chill, pick = () => list[Math.floor(rand() * list.length)];
  const out = { [pick()]: much ? 3 + Math.floor(rand() * 9) : 1 + Math.floor(Math.pow(rand(), 2) * 4) };
  if (rand() < (much ? 0.8 : 0.25)) out[pick()] = 1 + Math.floor(rand() * (much ? 5 : 2));
  return out;
}

/** the cup or event people are excited about on this day: { title, mode } or null */
function eventOn(w, date) {
  const today = dayNo(date);
  return (w.events || []).find((e) => e && e.start && (e.official || ["B", "A", "S"].includes(e.tier)) && [0, 1].includes(dayNo(e.start) - today)) || null;
}
const cupOn = (w, date) => (w.events || []).some((e) => e && e.start === date && Number(e.mode) > 1);

/** one conversation as posts: [{ from, m, text, th?, replyTo?, re?, ... }], the first one begins it. nth: the number of the next subject */
function conversation(w, channel, date, n, rand, nth = () => n) {
  const kind = kindOf(channel), post = (m, text, more) => ({ from: m.name, m, channel, date, text, ...more });
  if (kind === "lft" || kind === "scrims") {
    const free = (m) => m && !m.club && !m.stackName;
    let m = null;
    for (let k = 0; k < 9 && !free(m); k++) {
      const b = pickShare(LFT_SHARE, rand);
      m = rand() < 0.3 && w.known[b].length ? w.known[b][Math.floor(rand() * w.known[b].length)] : stranger(w, b, rand);
    }
    if (!free(m)) m = stranger(w, "champ", rand);
    if (kind === "scrims") return [post(m, LftText.scrim(m, rand))];
    const team = m.role === "coach" || (bucketOf(m) !== "plat" && bucketOf(m) !== "dia" && rand() < 0.07), x = LftText.write(m, rand, { cupDay: cupOn(w, date), team });
    return [post(team ? { ...m, role: "coach" } : m, x.text, { mode: x.mode, cup: x.cup, team: x.team, re: reactions(rand, "lft") })];
  }
  const a = speaker(w, channel, rand);
  if (!a) return [];
  const k = rand(), big = kind === "big", ev = eventOn(w, date);
  if (big && k < 0.012) {
    const mod = w.crowd.member(w.crowd.groups[1].from + 611);
    return [post({ ...mod, role: "mod" }, Talks.MOD[n % Talks.MOD.length])];
  }
  if (big && k < 0.042 && w.known.pro.length) {
    // a pro in the public channel: rare, and people notice
    const list = w.known.pro, pro = list[Math.floor(Math.pow(rand(), 1.6) * list.length)], out = [post(pro, Talks.PRO[(n + hash(date)) % Talks.PRO.length], { mood: "pro", re: reactions(rand, "pro", true) })];
    for (let i = 0, many = 1 + Math.floor(rand() * 3), not = [pro.name]; i < many; i++) {
      const b = speaker(w, channel, rand, { not });
      if (!b) break;
      not.push(b.name);
      out.push(post(b, Talks.PRO_SEEN[(n * 3 + i * 5 + hash(pro.name)) % Talks.PRO_SEEN.length], i === 0 ? { replyTo: { from: pro.name, text: out[0].text } } : {}));
    }
    return out;
  }
  if (ev && k < (big ? 0.34 : 0.28)) {
    const [text, answers] = Talks.EVENT[(n + hash(date)) % Talks.EVENT.length], out = [post(a, Talks.fill(text, varsOf(w, a, rand, { event: ev.title })), { mood: "hype", re: reactions(rand, "hype") })];
    const b = rand() < 0.8 && speaker(w, channel, rand, { not: [a.name] });
    if (b) out.push(post(b, answers[Math.floor(rand() * answers.length)], { replyTo: { from: a.name, text: out[0].text } }));
    return out;
  }
  if (big && k > 0.87) return [post(a, Talks.SINGLES[(n * 7 + hash(date)) % Talks.SINGLES.length])];
  const s = subject(w, channel, nth()), cast = { a };
  for (const line of s.more) {
    const id = line[0];
    if (!cast[id]) cast[id] = speaker(w, channel, rand, { near: s.talk.near ? a : null, not: Object.values(cast).map((m) => m.name) }) || a;
  }
  const names = Object.fromEntries(Object.entries(cast).map(([id, m]) => [id, m.name]));
  const out = [post(a, Talks.fill(s.open, varsOf(w, a, rand, names)), { th: s.talk.id + ":0", mood: s.talk.mood, re: reactions(rand, s.talk.mood) })];
  if (rand() < 0.78)
    for (const line of s.more) {
      const m = cast[line[0]], text = Talks.fill(line.slice(3), varsOf(w, m, rand, names)), last = out[out.length - 1];
      out.push(post(m, last.from !== m.name && rand() < 0.3 ? `@${last.from} ${text}` : text, { mood: s.talk.mood, re: reactions(rand, s.talk.mood), ...(last.from !== m.name && m !== a && rand() < 0.3 ? { replyTo: { from: last.from, text: last.text } } : {}) }));
    }
  return out;
}

// ------------------------------------------------------------------ a day that is over

/** when people are awake: most of it from the afternoon to midnight */
const minuteOf = (u) => (u < 0.06 ? between([0, 90], u / 0.06) : u < 0.22 ? between([480, 840], (u - 0.06) / 0.16) : between([840, 1435], Math.pow((u - 0.22) / 0.78, 0.9)));

/** how many posts a day has in this channel: a big event brings more of them */
function countOf(w, channel, date) {
  const kind = kindOf(channel), u = rng(`${w.key}:n:${channel}:${date}`)();
  const more = (kind === "lft" ? cupOn(w, date) || eventOn(w, date) : eventOn(w, date)) ? (kind === "lft" ? 1.7 : 1.5) : 1;
  const [lo, hi] = paceOf(w.pace).day[kind];
  return Math.round((lo + Math.floor(u * (hi - lo + 1))) * more);
}
/** everything written in a channel on a day, the oldest first */
function dayOf(w, channel, date) {
  if (!kindOf(channel)) return [];
  const many = countOf(w, channel, date), rand = rng(`${w.key}:day:${channel}:${date}:${w.pace}`);
  // the subjects of a day go on where those of the day before ended; what a busy day needs beyond that comes from far away
  const step = Math.ceil(paceOf(w.pace).day[kindOf(channel)][1] / 2.5), first = dayNo(date) * step, out = [];
  let said = 0;
  const nth = () => (said < step ? first + said++ : first + 1e6 + said++);
  for (let k = 0; out.length < many && k < many * 2; k++) {
    const talk = conversation(w, channel, date, first + k, rand, nth).slice(0, many - out.length);
    let at = minuteOf(rand());
    for (const x of talk) {
      out.push({ ...x, at: Math.min(1439, at) });
      at += 0.4 + rand() * 3.5;
    }
  }
  out.sort((a, b) => a.at - b.at);
  out.forEach((x, i) => (x.id = `h:${channel}:${date}:${i}`));
  return out;
}

/**
 * The career's own posts of a channel (newest first, without a time) get one: those of a day that is over are spread over
 * it, a post that appeared while the page was open keeps the minute it came. seen: Map(id -> minute), kept by the page
 */
function timed(feed, today, now, seen, fresh) {
  const out = [], days = new Map();
  for (let i = feed.length - 1; i >= 0; i--) {
    const m = feed[i], date = m.date && m.date <= today ? m.date : today;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push({ ...m, date });
  }
  for (const [date, list] of [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    let last = date === today ? Math.max(0, Math.min(540, now - 60)) : 540;
    const end = date === today ? now : 1380;
    list.forEach((m, i) => {
      if (!seen.has(m.id)) seen.set(m.id, fresh && date === today ? now + i * 0.001 : last + (end - last) / (list.length - i + 1));
      const at = Math.max(seen.get(m.id), i ? last : 0);
      seen.set(m.id, at);
      last = at + 0.0001;
      out.push({ ...m, at });
    });
  }
  return out;
}
/** two lists of posts in the order they were written */
const merge = (...lists) => lists.flat().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.at - b.at));

// ------------------------------------------------------------------ while you read

/**
 * The chat as it goes on: next() says how long until the next post, who is writing meanwhile, and the post.
 * Conversations overlap a little, and a subject that was just there does not come again.
 */
function stream(w, channel, rand = Math.random) {
  const kind = kindOf(channel), p = paceOf(w.pace), open = [], used = [];
  let n = 1e7 + Math.floor(rand() * 1e6);
  const begin = () => {
    for (let k = 0; k < 12; k++) {
      const talk = conversation(w, channel, w.day, n++, rand), key = talk[0] && (talk[0].th || talk[0].text);
      if (!talk.length || used.includes(key)) continue;
      used.push(key);
      if (used.length > 14) used.shift();
      return void open.push(talk);
    }
  };
  return {
    next() {
      if (!kind) return null;
      if (!open.length || (open.length < p.typing && rand() < 0.35)) begin();
      if (!open.length) return null;
      const k = Math.floor(rand() * open.length), talk = open[k], msg = talk.shift();
      if (!talk.length) open.splice(k, 1);
      const wait = between(p.live[kind], rand()), others = open.map((x) => x[0]?.from).filter((x) => x && x !== msg.from);
      return { wait: wait * 1000, typing: [msg.from, ...new Set(others)].slice(0, p.typing), msg };
    },
  };
}

module.exports = { PACE, IDLE, SHOWN, KEPT, kindOf, world, dayOf, countOf, timed, merge, stream, eventOn, cupOn, bucketOf, dayNo, isoOf, conversation };
if (typeof ctx === "object" && ctx) ctx.roadFlow = module.exports;
