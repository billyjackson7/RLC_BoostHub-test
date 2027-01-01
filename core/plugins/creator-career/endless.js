// @ts-check
"use strict";

/**
 * What goes on in "For you" when the posts of the career are seen: little films of the career's players and of the
 * creators, for ever. Nothing of it is written into the save and nothing is invented about anybody's match: it is their
 * evening in ranked, in free play, in the garage, at the desk.
 *
 * The same career day always gives the same films in the same order. No text comes twice, the same kind of film never
 * twice in a row, and who just posted has to wait.
 *
 * A film's name (vid): "e20733-17", the day and its place. accounts.js finds it again by that (a like, its own page).
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** an arena, and how it looks in the film (film-stage.js PLACES) */
const MAPS = /** @type {[string, string][]} */ ([["DFH Stadium", "snow"], ["Mannfield", "night"], ["Champions Field", "day"], ["Urban Central", "dusk"], ["Beckwith Park", "rain"], ["Utopia Coliseum", "dusk"], ["Wasteland", "desert"], ["Neo Tokyo", "neon"], ["AquaDome", "night"], ["Starbase ARC", "space"], ["Farmstead", "day"], ["Salty Shores", "beach"], ["Forbidden Temple", "temple"], ["Neon Fields", "neon"], ["Deadeye Canyon", "desert"], ["Sovereign Heights", "day"]]);
/** in the order of the emblems (clip.js RANKS) */
const RANKS = ["Platinum", "Diamond", "Champion", "Grand Champion", "Supersonic Legend"];

/** words that stand in the picture itself */
const OVER = {
  end: L("Warte auf das Ende", "Wait for the end"),
  solo: L("POV: Solo Queue", "POV: solo queue"),
  sound: L("Ton an", "Sound on"),
  plan: L("Das war nicht geplant", "That was not planned"),
  count: L("Zähl die Berührungen", "Count the touches"),
  ten: L("1 bis 10?", "1 to 10?"),
  ab: L("A oder B?", "A or B?"),
  learn: L("Merk dir das", "Remember this"),
  watch: L("Achte auf den Ball", "Watch the ball"),
};

/**
 * kind and play: the film (film-plays.js); who: "p" players only, "c" creators only, or the creators' styles; n: what
 * the number may be; over: words in the picture
 * @type {{ kind: string, play?: string, tag: string, text: any, who?: string | string[], n?: [number, number], over?: any }[]}
 */
const POSTS = [
  { kind: "goals", play: "power", tag: "#clip", text: L("Unten war zu. Also oben.", "The bottom was closed. So, the top.") },
  { kind: "goals", play: "power", tag: "#ranked", text: L("Erster Schuss nach dem Aufwärmen auf {map}", "First shot after warming up on {map}") },
  { kind: "goals", play: "power", tag: "#grind", text: L("So sieht {hour} Uhr nachts bei mir aus", "This is what {hour} a.m. looks like at my place") },
  { kind: "goals", play: "aerial", tag: "#clip", text: L("Wer springt, gewinnt.", "Whoever jumps, wins.") },
  { kind: "goals", play: "aerial", tag: "#ranked", text: L("Die Flanke war zu hoch. War mir egal.", "The cross was too high. I did not care."), over: OVER.solo },
  { kind: "goals", play: "aerial", tag: "#rocketleague", text: L("Auf {map} gehen sie einfach leichter rein", "They just go in more easily on {map}") },
  { kind: "goals", play: "pass", tag: "#clip", text: L("{mate} passt, ich muss nur noch da sein", "{mate} passes, I only have to be there"), who: "p" },
  { kind: "goals", play: "pass", tag: "#clip", text: L("Der Pass war 90 % davon.", "The pass was 90% of it.") },
  { kind: "goals", play: "kickoff", tag: "#clip", text: L("Anstoss. Tor. Weiter.", "Kickoff. Goal. Next.") },
  { kind: "goals", play: "kickoff", tag: "#ranked", text: L("{n} Sekunden gespielt", "{n} seconds played"), n: [3, 6] },
  { kind: "goals", play: "bar", tag: "#clip", text: L("Latte, Boden, Puls 180.", "Bar, floor, heart rate 180."), over: OVER.end },
  { kind: "goals", play: "bar", tag: "#ranked", text: L("Den hatte ich schon abgeschrieben.", "I had already given up on that one."), over: OVER.end },
  { kind: "goals", play: "carry", tag: "#clip", text: L("Einmal mitten durch alle durch", "Straight through everybody") },
  { kind: "goals", play: "carry", tag: "#grind", text: L("Ball aufs Dach, Augen zu, hoch.", "Ball on the roof, eyes shut, up.") },
  { kind: "goals", play: "pinch", tag: "#clip", text: L("Ich schwöre, das war Absicht.", "I swear that was on purpose."), over: OVER.plan },
  { kind: "goals", play: "pinch", tag: "#clip", text: L("Die Wand hat mitgespielt.", "The wall played along.") },
  { kind: "goals", play: "pinch", tag: "#ranked", text: L("Bitte in halber Geschwindigkeit ansehen", "Please watch at half speed"), over: OVER.watch },
  { kind: "hattrick", tag: "#ranked", text: L("Drei Tore, ein Kaffee.", "Three goals, one coffee.") },
  { kind: "hattrick", tag: "#ranked", text: L("Solo Queue, {rank}-Lobby, guter Abend", "Solo queue, {rank} lobby, good evening"), over: OVER.solo },
  { kind: "overtime", tag: "#overtime", text: L("Verlängerung auf {map}. Niemand atmet.", "Overtime on {map}. Nobody breathes.") },
  { kind: "overtime", tag: "#overtime", text: L("Nach {n} Minuten Verlängerung tut der Daumen weh.", "After {n} minutes of overtime your thumb hurts."), n: [4, 14] },
  { kind: "zero", tag: "#clip", text: L("Der Ball darf nicht runter. Er darf einfach nicht runter.", "The ball must not drop. It just must not drop."), over: OVER.watch },
  { kind: "zero", tag: "#clip", text: L("0:00 heisst nicht vorbei.", "0:00 does not mean over.") },
  { kind: "zero", tag: "#ranked", text: L("Letzte Sekunde auf {map}", "Last second on {map}") },
  { kind: "passes", play: "team", tag: "#rocketleague", text: L("Drei Autos, drei Ballkontakte, kein Wort.", "Three cars, three touches, not a word."), over: OVER.count },
  { kind: "passes", play: "team", tag: "#rocketleague", text: L("So sieht das aus, wenn alle rotieren.", "This is what it looks like when everybody rotates.") },
  { kind: "passes", play: "team", tag: "#grind", text: L("Training mit {mate}. Langsam klappt es.", "Practice with {mate}. It is starting to work."), who: "p" },
  { kind: "saves", play: "save", tag: "#saveoftheweek", text: L("Nicht heute.", "Not today.") },
  { kind: "saves", play: "save", tag: "#saveoftheweek", text: L("Ich war zum Glück schon auf dem Weg zurück.", "Luckily I was on my way back already.") },
  { kind: "saves", play: "save", tag: "#ranked", text: L("Parade Nummer {n} heute Abend", "Save number {n} tonight"), n: [5, 38] },
  { kind: "saves", play: "line", tag: "#saveoftheweek", text: L("Zwei Zentimeter. Mehr braucht es nicht.", "Two centimetres. That is all it takes."), over: OVER.end },
  { kind: "saves", play: "line", tag: "#saveoftheweek", text: L("Ich habe den Jubel schon gehört.", "I could already hear them celebrate.") },
  { kind: "grind", play: "ceiling", tag: "#ceilingshot", text: L("Tag {n}: nur Deckenschüsse", "Day {n}: ceiling shots only"), n: [3, 120] },
  { kind: "grind", play: "ceiling", tag: "#ceilingshot", text: L("Wände sind auch nur Strassen.", "Walls are just roads.") },
  { kind: "grind", play: "reset", tag: "#flipreset", text: L("Flip Reset, Versuch {n}", "Flip reset, attempt {n}"), n: [60, 980] },
  { kind: "grind", play: "reset", tag: "#flipreset", text: L("Vier Räder, ein Ball, kein Schlaf.", "Four wheels, one ball, no sleep.") },
  { kind: "grind", play: "musty", tag: "#grind", text: L("{n} Versuche. Der hier zählt.", "{n} attempts. This one counts."), n: [40, 900] },
  { kind: "grind", play: "musty", tag: "#grind", text: L("Rückwärts denken, vorwärts treffen.", "Think backwards, hit forwards.") },
  { kind: "grind", play: "twist", tag: "#grind", text: L("Unnötig? Ja. Schön? Auch.", "Unnecessary? Yes. Pretty? Also yes.") },
  { kind: "grind", play: "twist", tag: "#grind", text: L("Freeplay um {hour} Uhr morgens", "Free play at {hour} in the morning") },
  { kind: "grind", play: "double", tag: "#grind", text: L("Erst die Wand, dann ich.", "First the wall, then me.") },
  { kind: "grind", play: "double", tag: "#grind", text: L("Zweimal berühren, einmal atmen, {map}", "Two touches, one breath, {map}") },
  { kind: "demo", tag: "#demo", text: L("Vorfahrt missachtet.", "Right of way ignored.") },
  { kind: "demo", tag: "#demo", text: L("Ich wollte nur den Boost.", "I only wanted the boost.") },
  { kind: "demo", tag: "#demo", text: L("Bitte anschnallen.", "Seat belts, please.") },
  { kind: "demo", tag: "#demo", text: L("Demo Nummer {n}. Tut mir nicht leid.", "Demo number {n}. Not sorry."), n: [3, 29] },
  { kind: "fail", play: "miss", tag: "#boostok", text: L("Der Ball stand still. Ich nicht.", "The ball stood still. I did not."), over: OVER.end },
  { kind: "fail", play: "miss", tag: "#boostok", text: L("Das lösche ich morgen.", "I am deleting this tomorrow.") },
  { kind: "fail", play: "whiff", tag: "#boostok", text: L("Ball? Welcher Ball?", "Ball? What ball?"), over: OVER.solo },
  { kind: "fail", play: "whiff", tag: "#boostok", text: L("Höhe stimmt. Richtung stimmt. Ball fehlt.", "Height is right. Direction is right. Ball is missing.") },
  { kind: "fail", play: "wrong", tag: "#boostok", text: L("Guter Winkel, falsches Tor.", "Good angle, wrong goal."), over: OVER.plan },
  { kind: "fail", play: "wrong", tag: "#boostok", text: L("{mate}, es tut mir leid.", "{mate}, I am sorry."), who: "p" },
  { kind: "setup", tag: "#rocketleague", text: L("Mein Platz für heute Nacht", "My spot for tonight") },
  { kind: "setup", tag: "#rocketleague", text: L("Neue Tastatur. Ich spiele mit Controller.", "New keyboard. I play on controller.") },
  { kind: "setup", tag: "#rocketleague", text: L("Aufräumen ist auch Training.", "Tidying up is practice too.") },
  { kind: "setup", tag: "#ranked", text: L("Noch {n} Runden, dann schlafe ich. Wirklich.", "{n} more games, then I sleep. Really."), n: [2, 9] },
  { kind: "setup", tag: "#rocketleague", text: L("Die Kabel hinten bitte nicht ansehen", "Please do not look at the cables") },
  { kind: "setup", tag: "#rocketleague", text: L("Heute Abend live. Wer kommt?", "Live tonight. Who is coming?"), who: "c" },
  { kind: "look", tag: "#rocketleague", text: L("Bewertet mein Auto von 1 bis 10", "Rate my car from 1 to 10"), over: OVER.ten },
  { kind: "look", tag: "#rocketleague", text: L("Drei Designs. Ich kann mich nicht entscheiden.", "Three designs. I cannot decide.") },
  { kind: "look", tag: "#rocketleague", text: L("Neuer Lack, gleiche Schüsse.", "New paint, same shots.") },
  { kind: "look", tag: "#lan", text: L("Welches nehme ich zur nächsten LAN?", "Which one do I take to the next LAN?") },
  { kind: "look", tag: "#boostok", text: L("Aus meiner Garage, Folge {n}", "From my garage, episode {n}"), n: [2, 60] },
  { kind: "quiz", tag: "#boostok", text: L("A oder B? Nur eine Antwort.", "A or B? One answer only.") },
  { kind: "quiz", tag: "#boostok", text: L("Schreibt A oder B in die Kommentare", "Write A or B in the comments"), over: OVER.ab },
  { kind: "quiz", tag: "#boostok", text: L("Runde {n}: Welches fährst du?", "Round {n}: which one do you drive?"), n: [2, 40], over: OVER.ab },
  { kind: "rank", tag: "#ranked", text: L("Endlich {rank}. Ich gehe schlafen.", "Finally {rank}. I am going to sleep."), who: "c", over: OVER.sound },
  { kind: "rank", tag: "#ranked", text: L("Von {from} zu {rank} in {n} Tagen", "From {from} to {rank} in {n} days"), who: "c", n: [9, 160] },
  { kind: "rank", tag: "#ranked", text: L("«Ein Spiel noch», habe ich gesagt.", "\"One more game\", I said."), who: "c" },
  { kind: "rank", tag: "#grind", text: L("Ein ganzes Jahr für diese eine Sekunde", "A whole year for this one second"), who: "c", over: OVER.end },
  { kind: "board", tag: "#rocketleague", text: L("Diese Rotation spart dir {n} Boost pro Angriff.", "This rotation saves you {n} boost per attack."), who: ["coach", "analyst", "caster", "chill"], n: [18, 64], over: OVER.learn },
  { kind: "board", tag: "#rocketleague", text: L("Wer geht, wer bleibt? In neun Sekunden erklärt.", "Who goes, who stays? Explained in nine seconds."), who: ["coach", "analyst", "caster"] },
  { kind: "board", tag: "#rlcs", text: L("Der dritte Mann entscheidet.", "The third man decides."), who: "c" },
  { kind: "board", tag: "#rocketleague", text: L("Taktik-Tafel, Folge {n}", "Tactics board, episode {n}"), n: [2, 90], who: ["coach", "analyst", "caster"] },
  { kind: "board", tag: "#ranked", text: L("Das sehe ich bei {rank} in jedem Spiel.", "I see this in every {rank} game."), who: ["coach", "analyst"], over: OVER.learn },
  { kind: "board", tag: "#grind", text: L("Darum kommst du immer zu spät.", "This is why you are always late."), who: ["coach", "analyst"] },
  { kind: "tour", tag: "#rocketleague", text: L("{map}. Einfach mal anschauen.", "{map}. Just have a look.") },
  { kind: "tour", tag: "#rocketleague", text: L("Die schönste Arena im Spiel. Diskussion beendet.", "The prettiest arena in the game. End of discussion.") },
  { kind: "tour", tag: "#rocketleague", text: L("Die Ruhe vor dem Spiel", "The calm before the game") },
  { kind: "tour", tag: "#rocketleague", text: L("Wer kennt noch die ersten Nächte auf {map}?", "Who remembers the first nights on {map}?") },
  { kind: "party", tag: "#boostok", text: L("Niemand spielt. Alle tanzen.", "Nobody plays. Everybody dances."), over: OVER.sound },
  { kind: "party", tag: "#boostok", text: L("Private Lobby, {hour} Uhr nachts", "Private lobby, {hour} a.m.") },
  { kind: "party", tag: "#boostok", text: L("Eigentlich hatten wir Training.", "We were supposed to practise.") },
  { kind: "party", tag: "#boostok", text: L("Teambuilding mit {mate}", "Team building with {mate}"), who: "p" },
  { kind: "race", tag: "#grind", text: L("Mit Speed Flip gegen ohne", "With a speed flip against without") },
  { kind: "race", tag: "#grind", text: L("{n} Rennen, immer dasselbe Ergebnis", "{n} races, always the same result"), n: [5, 50] },
  { kind: "race", tag: "#boostok", text: L("Wer zuletzt am Ball ist, räumt auf.", "Last one to the ball tidies up.") },
];
const PART = L("{text} (Teil {part})", "{text} (part {part})");

/** what one sees of it: two kinds may be told by the same film (film-plays.js KINDS) @param {any} y { kind, play } */
const lookOf = (y) => y.play || /** @type {Record<string, string>} */ ({ setup: "desk", look: "garage", title: "trophy" })[y.kind] || y.kind;
/** the kinds of films in a list never stand beside their own; the order stays as close to the given one as it can @template T @param {T[]} list @param {(x: T) => string} of @param {string} [before] the last one of the list before */
function apart(list, of, before) {
  const rest = list.slice();
  const out = [];
  let last = before;
  while (rest.length) {
    const i = Math.max(0, rest.findIndex((x) => of(x) !== last));
    const [x] = rest.splice(i, 1);
    out.push(x);
    last = of(x);
  }
  return out;
}

/**
 * @param {{ rand: (key: string) => () => number, mixed: Function, people: () => { a: any, fans: number, style: string | null, mates: string[] }[], more: any[], numbers: Function, iso: (day: number) => string, day: number, taken: string[], days?: number }} o
 *   people: who may post, the best known first; more: further texts { kind, tag, text, play?, style? }; taken: texts that are in the feed already
 */
function create(o) {
  /** @type {{ a: any, y: any }[]} */
  const items = [];
  const said = new Set(o.taken);
  const all = [...POSTS, ...o.more];
  const people = o.people();
  /** @type {any[]} */
  let deck = [];
  let round = -1;
  /** who posted last, the newest at the end */
  const last = /** @type {string[]} */ ([]);
  const fits = (/** @type {any} */ c, /** @type {any} */ p) => (c.style ? p.style === c.style : !c.who ? true : c.who === "p" ? !p.style : c.who === "c" ? !!p.style : c.who.includes(p.style)) && (!c.text.en.includes("{mate}") || p.mates.length > 0);
  const fill = (/** @type {string} */ s, /** @type {any} */ v) => s.replace(/\{(\w+)\}/g, (m, k) => (v[k] != null ? String(v[k]) : m));

  /** the next film, or null when nobody is there who could post */
  function next() {
    const n = items.length;
    const r = o.rand(`endless:${o.day}:${n}`);
    for (let guard = 0; guard < all.length * 2 + 4; guard++) {
      if (!deck.length) {
        round++;
        const before = items.length ? items[items.length - 1].y.kind : undefined;
        deck = apart(o.mixed(all, o.rand(`endless:${o.day}:deck:${round}`)), (/** @type {any} */ x) => x.kind, before);
      }
      // (one that was left out may have parted two of a kind)
      const was = items.length ? items[items.length - 1].y : null;
      let at = was ? deck.findIndex((x) => x.kind !== was.kind && lookOf(x) !== lookOf(was)) : 0;
      if (at < 0) at = 0;
      const [c] = deck.splice(at, 1);
      const can = people.filter((p) => fits(c, p) && !last.includes(p.a.key));
      const some = can.length ? can : people.filter((p) => fits(c, p));
      if (!some.length) continue;
      // the known ones more often, but everybody has a turn
      const who = some[Math.floor(Math.pow(r(), 1.7) * some.length)];
      const film = write(c, who, r, n);
      if (!film) continue;
      last.push(who.a.key);
      if (last.length > Math.min(12, Math.floor(people.length / 2))) last.shift();
      items.push({ a: who.a, y: film });
      return items[n];
    }
    return null;
  }
  function write(/** @type {any} */ c, /** @type {any} */ who, /** @type {() => number} */ r, /** @type {number} */ n) {
    const open = /\{/.test(c.text.en);
    for (let i = 0; i < (open ? 14 : 1); i++) {
      const map = MAPS[Math.floor(r() * MAPS.length)];
      const rank = 1 + Math.floor(r() * (RANKS.length - 1));
      const [from, to] = c.n || [2, 30];
      const v = { map: map[0], rank: RANKS[rank], from: RANKS[rank - 1], n: from + Math.floor(r() * (to - from + 1)), hour: 1 + Math.floor(r() * 5), mate: who.mates.length ? who.mates[Math.floor(r() * who.mates.length)] : "" };
      const text = fill(c.text.en, v);
      if (said.has(text)) continue;
      said.add(text);
      return film(c, who, v, map, rank, r, n, c.text);
    }
    // what has no number or name in it was said: first the others again with new ones, every third time it goes on as a series
    if (round % 3 || !round) return null;
    let part = 2;
    const map = MAPS[Math.floor(r() * MAPS.length)];
    const rank = 1 + Math.floor(r() * (RANKS.length - 1));
    const [from, to] = c.n || [2, 30];
    const v = { map: map[0], rank: RANKS[rank], from: RANKS[rank - 1], n: from + Math.floor(r() * (to - from + 1)), hour: 1 + Math.floor(r() * 5), mate: who.mates[0] || "" };
    while (said.has(`${fill(c.text.en, v)} #${part}`)) part++;
    said.add(`${fill(c.text.en, v)} #${part}`);
    return film(c, who, { ...v, part }, map, rank, r, n, { de: fill(PART.de, { text: c.text.de }), en: fill(PART.en, { text: c.text.en }) });
  }
  function film(/** @type {any} */ c, /** @type {any} */ who, /** @type {any} */ v, /** @type {any} */ map, /** @type {number} */ rank, /** @type {() => number} */ r, /** @type {number} */ n, /** @type {any} */ say) {
    const vid = `e${o.day}-${n}`;
    const age = Math.floor(Math.pow(r(), 2) * 6);
    return {
      vid, kind: c.kind, play: c.play || null, tag: c.tag, say, vars: v, over: c.over || null, place: c.text.en.includes("{map}") ? map[1] : null,
      rank: /\{rank\}/.test(c.text.en) ? rank : null, tries: c.kind === "grind" && c.n ? v.n : null, date: o.iso(o.day - age), ...o.numbers(vid, who.a, who.fans, age),
    };
  }
  return {
    day: o.day,
    /** @param {number} n its place @returns {{ a: any, y: any } | null} */
    at(n) {
      while (items.length <= n) if (!next()) return null;
      return items[n];
    },
    /** what was shown of somebody so far */
    of: (/** @type {string} */ key) => items.filter((x) => x.a.key === key).map((x) => x.y),
  };
}
/** the day and the place in a film's name, or null @param {any} vid */
const placeOf = (vid) => {
  const m = /^e(\d+)-(\d+)$/.exec(String(vid));
  return m ? { day: Number(m[1]), n: Number(m[2]) } : null;
};

module.exports = { create, apart, placeOf, lookOf, POSTS, MAPS, RANKS };
