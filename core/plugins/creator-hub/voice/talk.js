// @ts-check
"use strict";

/**
 * The streamer talks, the chat listens: what of it gets an answer, from whom, how many and when. The words are in words.js,
 * the microphone in ear.js; here is only the thinking, pure and without a clock of its own, so the tests can talk all night.
 *
 *  - Words are picked out of a sentence and belong to topics; the longest one wins. Said again and again, it is counted.
 *  - It knows what is going on: "watch this" before a goal is remembered, "last game" before the next one too.
 *  - The chat asks something now and then and waits for the answer. Names out of the chat are heard.
 *  - A question gets the answers of its kind: yes or no, who, when, this or that.
 *  - Nobody answers to everything: a gap after each answer, a longer one for the same topic, fewer people on a small channel.
 */

const W = require("./words");

const LEVEL = { low: 0.45, normal: 0.85, high: 1 };
const GAP = 2600;
const SAME = 16000;
const WAIT_ANSWER = 25000;
const QUIET_AFTER = 4 * 60000;
/** how long a promise counts; "end": until the match is over, "next": until the next one starts */
const HOLDS = { score: 60000, win: "end", doubt: "end", easy: "end", brag: "end", last: "next" };
const COUNTS = [3, 5, 10, 15, 25, 40, 60, 100];
/** what is not worth to be picked out of a sentence */
const DULL = new Set(
  ("aber alles also andere auch bitte dann dass dein deine denn deshalb diese diesen dieser dieses doch durch eben eigentlich einen einer eines einfach einmal etwas euch eure ganze gerade gibt gleich habe haben hatte heute hier ihnen immer irgendwie jetzt kann keine keinen können machen macht mache mehr mein meine meinen meiner mich mir müssen nach nicht nichts noch nochmal oder ohne schon sehr seine sich sind soll sollte trotzdem über unter viel vielleicht warum weil wenn werden wieder wirklich wird würde zwei " +
    "about actually after again always another anything because been before being could does doing down even every everything from getting going gonna good have here into just kind know like little literally make maybe more much need never next nothing only other over pretty really right should some something still than that their them then there these they thing think this those though time trying very want wanna well were what when where which while will with would your " +
    "alors après aussi autre avant avec avoir beaucoup bien cette chose comme comment dans depuis donc elle encore entre être faire fait jamais juste leur maintenant mais même moins notre parce pendant peut plus pour pourquoi quand quelque quelqu rien sans sont tout toute toujours très trop votre vous voilà vraiment").split(" ")
);

const clean = (/** @type {any} */ s) =>
  String(s || "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/['’`´]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
const inside = (/** @type {string} */ text, /** @type {string} */ words) => ` ${text} `.includes(` ${words} `);

/** @type {Record<string, { words: string, raw: string, stem: boolean, topic: any }[]>} */ const INDEX = {};
/** the topics' words of a language, the longest first */
function index(/** @type {"de"|"en"|"fr"} */ L) {
  if (INDEX[L]) return INDEX[L];
  const out = [];
  for (const topic of W.TOPICS) for (const w of topic.words[L]) out.push({ words: clean(w), raw: w.replace("*", ""), stem: w.endsWith("*"), topic });
  return (INDEX[L] = out.sort((a, b) => b.words.length - a.words.length));
}
/** the recognition does not know the game's words: what it wrote instead is put right */
function mend(/** @type {string} */ text, /** @type {"de"|"en"|"fr"} */ L) {
  let s = clean(text);
  for (const [bad, good] of Object.entries(W.HEARD[L])) if (inside(s, clean(bad))) s = ` ${s} `.split(` ${clean(bad)} `).join(` ${good} `).trim();
  return s;
}
/** topics in a sentence: [{ topic, word }], the strongest first, two at most; no word counts twice */
function topicsIn(/** @type {string} */ text, /** @type {"de"|"en"|"fr"} */ L) {
  let rest = ` ${text} `;
  /** @type {{ topic: any, word: string }[]} */ const out = [];
  for (const x of index(L)) {
    const at = rest.indexOf(x.stem ? ` ${x.words}` : ` ${x.words} `);
    if (at < 0) continue;
    const end = x.stem ? rest.indexOf(" ", at + 1) : at + x.words.length + 1;
    // (as it is written, with its apostrophe)
    const word = x.stem ? rest.slice(at + 1, end) : x.raw;
    rest = `${rest.slice(0, at)} # ${rest.slice(end + 1)}`;
    if (!out.some((y) => y.topic === x.topic)) out.push({ topic: x.topic, word });
  }
  // the topic that says more comes first; "yes" and "wait" only when there is nothing else
  return out.sort((a, b) => weight(b) - weight(a)).slice(0, 2);
}
const weight = (/** @type {any} */ x) => x.topic.k * (W.WEAK.has(x.word) ? 0.35 : 1) * (1 + Math.min(20, x.word.length) / 12) + (x.topic.id === "dark" ? 9 : 0);

/** the kind of a question, or null. The recognition writes no question marks, so the first words decide */
function question(/** @type {string} */ s, /** @type {"de"|"en"|"fr"} */ L) {
  const or = (L === "fr" ? /(?:^| )(\p{L}{3,}) ou (?:plutôt |bien )?(?:le |la |les |un |une |du |des )?(\p{L}{3,})$/u : L === "de" ? /(?:^| )(\p{L}{3,}) oder (?:lieber |doch |eher )?(?:de[rnm] |die |das |eine? )?(\p{L}{3,})$/u : /(?:^| )(\p{L}{3,}) or (?:rather |the |a )?(\p{L}{3,})$/u).exec(s);
  if (or && !DULL.has(or[1]) && !DULL.has(or[2]) && !/^(nicht|was|wie|not|what|pas|quoi|non)$/.test(or[2])) return { id: "choice", a: or[1], b: or[2] };
  const at = (/** @type {RegExp} */ re) => re.test(s);
  if (L === "fr") {
    const pre = "^(et |mais |alors |bon |chat |les gars )?";
    if (new RegExp(pre + "(qui|cest qui|à qui|avec qui) ").test(s) && !/^qui (est|a|va) (pas|plus)/.test(s)) return { id: "who" };
    if (new RegExp(pre + "(quand|à quelle heure|combien de temps|depuis quand) ").test(s)) return { id: "when" };
    if (new RegExp(pre + "(est ce que|vous (pensez|croyez|aimez|connaissez|voulez|avez|êtes|trouvez)|tu (penses|crois|veux|as|es|vas|aimes)|je (dois|peux|devrais)|on (peut|doit|va)|cest (bon|bien|normal)|il y a|y a) ").test(s) || / (non|ou pas|ou quoi|pas vrai|hein)$/.test(s)) return { id: "yesno" };
    if (new RegExp(pre + "(comment|pourquoi|où|quoi|quelle?s?|quest ce|cest quoi|combien)( |$).+").test(s) && !/^quel(le)?s? (but|tir|frappe|arrêt|save|match|passe|chance|honte|poisse|dommage)/.test(s)) return { id: "open" };
  } else if (L === "de") {
    if (at(/^(und |aber |ja |chat |leute |so )?(wer|wem|wen|wessen) /)) return { id: "who" };
    if (at(/^(und |aber |ja |chat |leute |so )?(wann|wie lange) /)) return { id: "when" };
    if (at(/^(und |aber |ja |chat |leute |so )?(was (?!für|ein )|wie|wo|warum|wieso|weshalb|welche[rsn]?|wohin|woher)\b.+ /)) return { id: "open" };
    if (at(/^(und |aber |ja |chat |leute |so )?(soll|sollte|kann|könnte|darf|muss|ist|sind|hat|habt|hast|bin|bist|seid|wird|werden|will|wollt|willst|glaubt|kennt|mögt|findet|denkt|meint|gibt) (ich|du|er|sie|es|wir|ihr|das|der|die|man|jemand|einer) /) || at(/ (oder|oder nicht|oder was|stimmts|gell)$/)) return { id: "yesno" };
  } else {
    if (at(/^(and |but |so |chat |guys )?who(s| is| are| was| did| has)? /)) return { id: "who" };
    if (at(/^(and |but |so |chat |guys )?(when|how long) /)) return { id: "when" };
    if (at(/^(and |but |so |chat |guys )?(what(?! a )|how|where|why|which|whats|hows|wheres)\b.+ /)) return { id: "open" };
    if (at(/^(and |but |so |chat |guys )?(should|can|could|may|must|is|are|do|does|did|have|has|will|would|am) (i|you|he|she|it|we|they|the|this|that|someone|anyone) /) || at(/ (right|or not|or what)$/)) return { id: "yesno" };
  }
  return null;
}
/** the word somebody would pick out: the longest that says something */
function catchword(/** @type {string} */ s) {
  return s.split(" ").filter((w) => w.length >= 5 && w.length <= 18 && !DULL.has(w) && !/\d/.test(w)).sort((a, b) => b.length - a.length)[0] || "";
}
/** "mein kleiner bruder" is picked out as "bruder"; a whole sentence is nothing to repeat */
function short(/** @type {string} */ word) {
  const w = word.replace(/^(l'|d')/, "").replace(/^(mon|ma|mes|le|la|les|un|une|des|du|mein|meine|meinen|der|die|das|ein|eine|my|the|a|this|dieser|dieses) /, "").replace(/^(kleiner|kleine|little|petit|petite) /, "");
  return w.split(" ").length <= 2 ? w : "";
}

/**
 * @param {{ now: () => number, rand: () => number, spoken: () => string, chat: () => string, name: () => string, viewers: () => number, level: () => string,
 *   life: any, pick: (pack: any, vars: any) => string, vars?: () => any, players?: () => string[], poll?: () => boolean, bet?: () => boolean }} o
 *   spoken: the language he speaks, chat: the one the chat writes; pick: a line that was not there yet, filled in
 */
function createTalk(o) {
  /** @type {Map<string, number>} */ const last = new Map();
  /** @type {Map<string, number>} */ const count = new Map();
  /** @type {Map<string, { at: number, until: number | string, n: number }>} */ const said = new Map();
  /** @type {any} */ let asked = null;
  const had = new Set();
  let spoke = -Infinity;
  let answered = -Infinity;
  let askAt = o.now() + 70000 + o.rand() * 60000;
  let quietAt = -Infinity;
  let usual = 0;
  let sentences = 0;
  let inMatch = false;
  let closed = false;

  const three = (/** @type {any} */ x) => /** @type {"de"|"en"|"fr"} */ (x === "de" || x === "fr" ? x : "en");
  const L = () => three(o.spoken());
  const pickOf = (/** @type {any[]} */ list) => list[Math.floor(o.rand() * list.length) % list.length];
  const much = () => LEVEL[/** @type {keyof typeof LEVEL} */ (o.level())] || LEVEL.normal;

  /** `n` people say something to it; first: who begins */
  function chorus(/** @type {any} */ pack, /** @type {number} */ n, /** @type {string} */ mood, vars = {}, from = 700, /** @type {any} */ first = null) {
    /** @type {any[]} */ const who = [];
    let wait = from + o.rand() * 700;
    for (let i = 0; i < n; i++) {
      const line = o.pick(pack, { ...(o.vars ? o.vars() : null), name: o.name(), ...vars });
      if (!line) break;
      const x = i === 0 && first ? first : o.life.anyone(who.map((w) => w.name));
      who.push(x);
      o.life.put(x, line, "chat", wait, mood);
      wait += 450 + o.rand() * 1700;
    }
    if (who.length) answered = o.now();
    return who;
  }
  const crowd = (/** @type {number} */ k) => Math.max(1, o.life.crowd(k * (0.75 + 0.35 * much())));

  function promise(/** @type {string} */ mark) {
    const how = /** @type {any} */ (HOLDS)[mark];
    if (!how || (how === "end" && !inMatch)) return;
    const old = said.get(mark);
    said.set(mark, { at: o.now(), until: typeof how === "number" ? o.now() + how : how, n: (old ? old.n : 0) + 1 });
  }
  /** it came true, or it did not. @returns {boolean} */
  function settle(/** @type {string} */ mark, /** @type {boolean} */ kept, wait = 1500) {
    const x = said.get(mark);
    if (!x) return false;
    if (typeof x.until === "number" && o.now() > x.until) return said.delete(mark), false;
    if (mark !== "last") said.delete(mark);
    const pack = /** @type {any} */ (W.PROMISE)[mark][kept ? "kept" : "broken"];
    return chorus(pack, crowd(1.2), kept ? "hype" : "funny", { n: x.n + (mark === "last" ? 1 : 0) }, wait).length > 0;
  }

  /** the answer to what the chat asked */
  function reply(/** @type {string} */ s) {
    const q = asked;
    asked = null;
    const has = (/** @type {string[]} */ list) => list.some((w) => inside(s, clean(w)));
    // ("nein" before "ja": "nicht so gut" has a "gut" in it)
    const pack = q.no && has(/** @type {any} */ (W.NO)[L()]) ? q.no : q.yes && has(/** @type {any} */ (W.YES)[L()]) ? q.yes : q.any;
    chorus(pack, 1 + (o.rand() < 0.4 ? 1 : 0), "good", {}, 900, q.who);
    o.life.feel(q.who.name, 1);
    return "answer";
  }

  /**
   * He said something. @param {{ text: string, alt?: string[], conf?: number, by?: string, level?: number, lang?: string }} h lang: of a line he typed
   * @returns {string} what came of it: a topic, "question", "answer", "name", "player", "poll", "bet", "echo", "listen", "loud", or "" for nothing
   */
  function hear(h) {
    if (closed) return "";
    const t = o.now();
    const conf = h.conf == null ? 1 : h.conf;
    const lang = h.lang ? three(h.lang) : L();
    const tries = [h.text, ...(h.alt || [])].map((x) => mend(x, lang)).filter(Boolean);
    if (!tries.length) return "";
    // what it is surest of comes first; another reading only counts when the first means nothing to us
    let s = tries[0];
    let found = topicsIn(s, lang);
    if (!found.length || (found[0].topic.k < 0.5 && tries.length > 1))
      for (const x of tries.slice(1)) {
        const f = topicsIn(x, lang);
        if (f.length && f[0].word.length >= 6 && f[0].topic.k >= 0.5) {
          s = x;
          found = f;
          break;
        }
      }
    // noise is heard as one short word that nothing is sure of
    const sure = conf >= (h.by === "free" ? 0.12 : 0.2);
    if (!sure && !(found.length && found[0].word.length >= 9)) return "";
    spoke = t;
    sentences++;
    const loud = !!h.level && usual > 0 && sentences > 4 && h.level >= 70 && h.level > usual * 1.45;
    if (h.level) usual = usual ? usual * 0.85 + h.level * 0.15 : h.level;

    for (const [id, d] of Object.entries(W.DO)) {
      if (!d[lang].some((w) => inside(s, clean(w)))) continue;
      const go = id === "poll" ? o.poll : o.bet;
      if (go && go()) return (answered = t), id;
    }
    if (asked && t - asked.at < WAIT_ANSWER && !(found.length && found[0].topic.id === "dark")) return reply(s);
    asked = null;

    // a name out of the chat
    const who = o.life.regulars().find((/** @type {any} */ c) => clean(c.name).length >= 4 && inside(s, clean(c.name)));
    if (who && t - (last.get("name:" + who.name) ?? -Infinity) > 60000) {
      last.set("name:" + who.name, t);
      chorus(W.NAMED, 1, "hype", {}, 700, who);
      o.life.feel(who.name, 1);
      if (o.rand() < 0.45) chorus(W.JEALOUS, 1, "funny", {}, 2800);
      return "name";
    }

    // somebody of the running match
    const player = (o.players ? o.players() : []).find((n) => clean(n).length >= 3 && inside(s, clean(n)));
    if (player && t - (last.get("player:" + player) ?? -Infinity) > 40000 && t - answered > GAP) {
      last.set("player:" + player, t);
      if (chorus(W.PLAYER, crowd(1), "funny", { who: player }).length) return "player";
    }

    for (const x of found) if (x.topic.mark) promise(x.topic.mark);
    const same = lang === three(o.chat());
    const q = question(s, lang);
    const best = found[0];

    // the third, the fifth, the tenth time
    if (best) {
      const word = short(best.word);
      const n = (count.get(word || best.topic.id) || 0) + 1;
      count.set(word || best.topic.id, n);
      if (same && word && best.topic.k >= 0.6 && COUNTS.includes(n) && o.rand() < (n > 3 ? 0.9 : 0.5) && t - answered > GAP) {
        last.set(best.topic.id, t);
        if (chorus(W.COUNT, 1, "funny", { word, n }).length) return best.topic.id;
      }
    }
    if (loud && t - (last.get("loud") ?? -Infinity) > 45000) {
      last.set("loud", t);
      if (chorus(W.LOUD, crowd(1.3), "funny").length) return "loud";
    }
    if (t - answered < GAP && !(best && best.topic.k >= 1.5)) return "";

    const strong = best && (best.topic.k >= 1 || best.word.length >= 10);
    if (q && !(strong && best.word.length >= 14) && t - (last.get("q") ?? -Infinity) > 5000 && o.rand() < 0.5 + 0.5 * much()) {
      last.set("q", t);
      const vars = q.id === "choice" ? { a: /** @type {any} */ (q).a, b: /** @type {any} */ (q).b } : {};
      if (chorus(/** @type {any} */ (W.QUESTION)[q.id], crowd(1.3), "funny", vars).length) return "question";
    }
    for (const x of found) {
      const gone = t - (last.get(x.topic.id) ?? -Infinity);
      if (gone < SAME) continue;
      if (W.WEAK.has(x.word) && o.rand() > 0.4) continue;
      if (x.topic.k < 1 && o.rand() > x.topic.k * much()) continue;
      if (x.topic.k >= 1 && o.rand() > much() + 0.15 * (x.topic.k - 0.8)) continue;
      last.set(x.topic.id, t);
      const word = same ? short(x.word) : "";
      const got = chorus(x.topic, crowd(x.topic.k), x.topic.mood, { word: word || undefined });
      const troll = x.topic.troll && o.life.regulars().find((/** @type {any} */ c) => c.role === "troll");
      if (troll && got.length && !got.includes(troll) && o.rand() < 0.35) chorus(x.topic.troll, 1, "funny", { word: word || undefined }, 2600, troll);
      if (["thanks", "lovechat", "thanksub", "hello"].includes(x.topic.id)) for (const c of got) o.life.feel(c.name, 1);
      if (x.topic.id === "hatechat") for (const c of got.slice(0, 1)) o.life.feel(c.name, -1);
      if (got.length) return x.topic.id;
    }
    if (found.length) return "";

    // nothing we have words for: somebody repeats a word of it, or just agrees
    const words = s.split(" ").length;
    if (words < 3 || conf < 0.3 || t - (last.get("echo") ?? -Infinity) < 20000 || o.rand() > 0.5 * much()) return "";
    last.set("echo", t);
    const word = same && conf >= 0.4 ? catchword(s) : "";
    if (word && o.rand() < 0.65) return chorus(W.ECHO, 1 + (o.viewers() > 200 && o.rand() < 0.4 ? 1 : 0), "funny", { word }).length ? "echo" : "";
    return chorus(W.LISTEN, 1, "good").length ? "listen" : "";
  }

  return {
    hear,
    players: () => (o.players ? o.players() : []),
    /** something happened in the match: { type: "goal", you, my } as our plugin in Rocket League tells it */
    event(/** @type {any} */ e) {
      if (closed || !e || e.type !== "goal" || e.practice) return;
      if (e.you && !e.og) settle("score", true, 2200);
      else if (!e.my) settle("score", false, 2600);
    },
    start() {
      inMatch = true;
      asked = null;
      settle("last", false, 2500);
      for (const m of ["win", "doubt", "easy", "brag", "score"]) said.delete(m);
    },
    /** the match is over */
    end(/** @type {boolean} */ won) {
      if (!inMatch) return;
      inMatch = false;
      // one of them is enough, the strongest first
      const order = won ? ["doubt", "win", "brag", "easy"] : ["easy", "win", "brag", "doubt"];
      for (const m of order) if (settle(m, won, 3500)) break;
      for (const m of order) said.delete(m);
    },
    /** every few seconds while the microphone is on */
    beat() {
      if (closed) return;
      const t = o.now();
      for (const [m, x] of said) if (typeof x.until === "number" && t > x.until) (said.delete(m), m === "score" && o.rand() < 0.5 && chorus(/** @type {any} */ (W.PROMISE).score.broken, 1, "funny"));
      if (asked && t - asked.at > WAIT_ANSWER) asked = null;
      if (spoke > -Infinity && t - spoke > QUIET_AFTER && t - quietAt > QUIET_AFTER * 1.5 && o.viewers() >= 5) {
        quietAt = t;
        chorus(W.QUIET, crowd(0.8), "funny");
        return;
      }
      // (in a match he has other things to do; and nobody asks somebody who does not talk)
      if (t < askAt || inMatch || asked || t - spoke > 3 * 60000 || o.viewers() < 3) return;
      askAt = t + (100000 + o.rand() * 130000) / (0.4 + 0.6 * much());
      const list = W.ASKS.map((x, i) => ({ x, i })).filter(({ i }) => !had.has(i));
      if (!list.length) return;
      const { x, i } = pickOf(list);
      had.add(i);
      const line = o.pick({ de: [x.q.de], en: [x.q.en], fr: [x.q.fr] }, { name: o.name() });
      if (!line) return;
      const who = o.life.anyone([]);
      o.life.put({ ...who }, line, "chat", 200, "good", true);
      asked = { who, at: t, yes: x.yes, no: x.no, any: x.any };
    },
    /** is somebody waiting for an answer: { who } or null (the stream page shows it) */
    waits: () => (asked && o.now() - asked.at < WAIT_ANSWER ? { who: asked.who.name } : null),
    sentences: () => sentences,
    close() {
      closed = true;
    },
  };
}

/**
 * A line out of a pack in one language, filled in, that was not there yet on this stream (texts.js does it for German and English,
 * here it is for French too). A line with a place nobody can fill is left out; when all were said the oldest may come again.
 * @param {string[]} list @param {any} vars @param {() => number} rand @param {Set<string>} used @returns {string}
 */
function draw(list, vars, rand, used) {
  const can = (list || []).filter((l) => (l.match(/\{(\w+)\}/g) || []).every((h) => vars[h.slice(1, -1)] != null && vars[h.slice(1, -1)] !== ""));
  if (!can.length) return "";
  const made = can.map((l) => l.replace(/\{(\w+)\}/g, (m, k) => String(vars[k])));
  const fresh = made.filter((l) => !used.has(clean(l) || l));
  const from = fresh.length ? fresh : made;
  const line = from[Math.floor(rand() * from.length) % from.length];
  used.add(clean(line) || line);
  return line;
}

module.exports = { draw, createTalk, clean, mend, topicsIn, question, catchword, short };
