// @ts-check
"use strict";

/**
 * What the club's staff think of the manager and how that sounds. Pure; main.js keeps the score in the shared career, as
 * the relation "staff:<id>" -> "club:<team>" (the same one the tournaments ask when the assistant coach shall host).
 *
 * It starts a little above nothing and moves with the results, with advice taken or ignored, with a promotion or a new
 * contract, and with colleagues being shown the door. Like the player's own staff (plugin player-staff): who likes it
 * here lets it show under a mail now and then, who does not as well, and somebody very unhappy asks to leave.
 * It does not change how well anybody works.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** how the opinion moves */
const MOVE = { start: 10, won: 1, lost: -1, renewed: 4, promoted: 8, demoted: -12, colleague: -6, taken: 3, ignored: -2, signed: 4, heal: 1 };
/** results alone never make a friend for life, nor do they drive anybody out */
const RESULTS = { most: 30, least: -25 };
/** advice nobody took is a pity, no reason to fall out */
const ADVICE = { most: 40, least: -10 };
/** at ASKS somebody asks to leave; who is not better off than STAYS after so many days is gone */
const LEAVE = { asks: -40, stays: -25, days: 21 };
/** from where on it can be heard in a mail */
const HEARD = { warm: 25, cool: -12 };
/** a sentence does not come twice within these days, a person lets it show this seldom, and the club's staff all in all */
const QUIET = { same: 300, person: 30, all: 7, colleague: 14 };

const MANNERS = ["calm", "demanding", "easy", "analytical"];
/** somebody's manner, always the same for the same person: nothing to keep in the save @param {any} m */
function mannerOf(m) {
  let h = 2166136261;
  for (const c of String((m && m.name) || "")) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return MANNERS[((h >>> 0) >>> 5) % MANNERS.length];
}

/** @type {Record<string, Record<string, { de: string, en: string }[]>>} */
const TONE = {
  warm: {
    calm: [
      L("Ich arbeite gern hier, das wollte ich mal sagen.", "I like working here, I just wanted to say it."),
      L("Die Stimmung bei uns ist gut, das hilft allen.", "The mood here is good, it helps everybody."),
      L("Von mir aus kann das noch lange so gehen.", "As far as I'm concerned this can go on for a long time."),
    ],
    demanding: [
      L("Mit diesem Club will ich einen Pokal holen.", "I want to win a trophy with this club."),
      L("Endlich ein Club, der es ernst meint.", "Finally a club that means it."),
      L("Weiter so, und keinen Schritt langsamer.", "Keep it up, and not one step slower."),
    ],
    easy: [
      L("Im Büro wird viel gelacht. Ein gutes Zeichen, finde ich.", "There's a lot of laughing in the office. A good sign, if you ask me."),
      L("Der Kaffee hier ist schlecht, alles andere ist super.", "The coffee here is bad, everything else is great."),
      L("Meine Familie hat jetzt Trikots von uns. Alle.", "My family have our jerseys now. All of them."),
    ],
    analytical: [
      L("Die Richtung stimmt, und das sage ich nicht oft.", "The direction is right, and I don't say that often."),
      L("Schön, dass hier jemand zuhört, wenn man mit Zahlen kommt.", "Nice that somebody here listens when you bring numbers."),
      L("Nach allem, was ich sehe, geht es aufwärts mit uns.", "From all I can see, we're on the way up."),
    ],
  },
  cool: {
    calm: [
      L("Mehr möchte ich dazu gerade nicht sagen.", "I'd rather not say more about it right now."),
      L("Ich mache meine Arbeit. Leicht fällt sie mir im Moment nicht.", "I do my job. It doesn't come easy at the moment."),
      L("Vielleicht reden wir bei Gelegenheit mal.", "Maybe we should talk some time."),
    ],
    demanding: [
      L("Ich hoffe, das liest diesmal auch jemand.", "I hope somebody reads it this time."),
      L("So, wie es gerade läuft, gewinnen wir nichts.", "The way things are going, we won't win anything."),
      L("Ich hatte mir von diesem Club mehr versprochen.", "I expected more from this club."),
    ],
    easy: [
      L("Witze mache ich gerade keine, falls es jemandem auffällt.", "I'm not making jokes at the moment, in case anybody noticed."),
      L("Die Kaffeepausen waren hier auch schon lustiger.", "Coffee breaks used to be more fun here."),
      L("Frag mich lieber nicht, wie es mir geht.", "Better not ask me how I'm doing."),
    ],
    analytical: [
      L("Die Stimmung im Büro lese ich auch ohne Tabelle.", "I don't need a spreadsheet to read the mood in the office."),
      L("Ich liefere die Zahlen. Was daraus wird, sehe ich ja.", "I deliver the numbers. What comes of them, I can see."),
      L("Zwei von drei meiner Hinweise liegen noch irgendwo.", "Two out of three of my pointers are still lying around somewhere."),
    ],
  },
};

/** a colleague was let go: one of the others says something */
const COLLEAGUE = [
  L("Dass {name} gehen musste, habe ich auf dem Flur erfahren. Nicht schön.", "I heard in the hallway that {name} had to go. Not nice."),
  L("{name} fehlt hier schon am ersten Tag. Ich hoffe, du weisst, was du tust.", "{name} is missed here on day one. I hope you know what you're doing."),
  L("Wir haben {name} noch zum Auto gebracht. Ein stiller Nachmittag.", "We walked {name} to the car. A quiet afternoon."),
  L("War das mit {name} wirklich nötig? Die anderen fragen mich das, und ich weiss keine Antwort.", "Was that with {name} really necessary? The others ask me, and I have no answer."),
  L("Der Platz von {name} ist leer, und alle schauen hin. Lass uns bitte vorher reden, wenn so etwas wieder ansteht.", "{name}'s desk is empty and everybody looks at it. Please talk to us first if something like this comes up again."),
  L("Ich habe mit {name} gern gearbeitet. Mehr sage ich dazu nicht.", "I liked working with {name}. That's all I'll say."),
];
/** somebody has had enough */
const ASK = [
  L("Ich komme morgens nicht mehr gern her, und das merkst du sicher auch. Ich würde gern gehen.", "I don't like coming in any more, and I'm sure you can tell. I'd like to leave."),
  L("Das mit uns passt nicht mehr. Ich schaue mich nach etwas Neuem um.", "This isn't working between us any more. I'm looking for something new."),
  L("Ich habe lange überlegt, ob ich das schreibe. Ich möchte weg.", "I thought for a long time about writing this. I want out."),
];
const LEFT = [
  L("Heute war mein letzter Tag. Macht es gut.", "Today was my last day. Take care."),
  L("Mein Schreibtisch ist leer, der Schlüssel liegt am Empfang.", "My desk is empty, the key is at reception."),
  L("Ich bin dann mal weg. Viel Glück euch, ehrlich.", "I'm off, then. Good luck to you all, honestly."),
];
const STAYS = [
  L("Vergiss, was ich über das Gehen geschrieben habe. Es ist besser geworden, ich bleibe.", "Forget what I wrote about leaving. Things got better, I'm staying."),
  L("Ich packe meine Kiste wieder aus. Danke, dass sich etwas getan hat.", "I'm unpacking my box again. Thanks for changing something."),
];

/** every sentence by its key @type {Record<string, { de: string, en: string }>} */
const LINES = {};
const add = (/** @type {string} */ head, /** @type {any[]} */ list) => list.forEach((x, i) => (LINES[`${head}.${i}`] = x));
for (const [mood, by] of Object.entries(TONE)) for (const [m, list] of Object.entries(by)) add(`tone.${mood}.${m}`, list);
add("colleague", COLLEAGUE);
add("ask", ASK);
add("left", LEFT);
add("stays", STAYS);

const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * A sentence of this kind that was not said for a season, or null. `said` (key -> day) is changed.
 * @param {string} head @param {Record<string, string>} said @param {string} today @param {() => number} rand
 * @param {boolean} [must] it has to be said: then the one that is longest ago
 */
function pick(head, said, today, rand, must) {
  for (const [k, d] of Object.entries(said)) if (days(d, today) >= QUIET.same) delete said[k];
  const all = Object.keys(LINES).filter((k) => k.startsWith(head + "."));
  const open = all.filter((k) => !said[k]);
  const key = open.length ? open[Math.floor(rand() * open.length) % open.length] : must ? all.sort((a, b) => (said[a] < said[b] ? -1 : 1))[0] : null;
  if (!key) return null;
  said[key] = today;
  return LINES[key];
}

/** the mood a mail is written in, or null: nothing to hear @param {number} opinion */
const moodOf = (opinion) => (opinion >= HEARD.warm ? "warm" : opinion <= HEARD.cool ? "cool" : null);

/**
 * What a result does to the opinion. run: wins (+) or defeats (-) in a row before it. One defeat is sport; from the second
 * in a row on it gnaws. @param {number} opinion @param {boolean} won @param {number} run
 */
function afterResult(opinion, won, run) {
  if (won) return opinion < RESULTS.most ? MOVE.won : 0;
  return run < 0 && opinion > RESULTS.least ? MOVE.lost : 0;
}

/** what it does when advice is taken or ignored @param {number} opinion @param {boolean} taken */
const afterAdvice = (opinion, taken) => (taken ? (opinion < ADVICE.most ? MOVE.taken : 0) : opinion > ADVICE.least ? MOVE.ignored : 0);

module.exports = { MOVE, RESULTS, ADVICE, LEAVE, HEARD, QUIET, MANNERS, TONE, LINES, mannerOf, pick, moodOf, afterResult, afterAdvice, days };
