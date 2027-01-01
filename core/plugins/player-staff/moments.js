"use strict";

/**
 * Personal staff: what your own people say when they notice something you did away from the matches: a training goal of
 * the week, a mechanics lesson learned, a burnout.
 *
 * A line about training says what the coach saw ("seen.<what>"), now and then with what they make of it in their manner
 * ("then.<manner>"). A sentence does not come twice within a season: when all were said, the coach stays quiet.
 * The save keeps the keys ("seen.freeplay.1+then.calm.3"), texts.js puts the sentences together in the game's language.
 */

const L = (de, en) => ({ de, en });

const SEEN = {
  // the week's goals (plugin training)
  freeplay: [
    L("Du warst diese Woche viel im Freeplay, das sehe ich.", "You were in free play a lot this week, I can see it."),
    L("Da hat diese Woche jemand im Freeplay gewohnt.", "Somebody's been living in free play this week."),
    L("Dein erster Touch wird ruhiger, das kommt vom Freeplay.", "Your first touch is getting calmer, that's the free play."),
    L("Du machst deine Stunden im Freeplay, ohne dass ich frage.", "You put your hours in free play in without me asking."),
    L("Der Ball klebt dir im Freeplay langsam am Auto.", "The ball is starting to stick to your car in free play."),
    L("Ich schau dir im Freeplay gern zu, da ist kein Druck.", "I like watching you in free play, there's no pressure there."),
    L("Im Freeplay probierst du wieder Sachen aus. Gut so.", "You're trying things out in free play again. Good."),
    L("Die Ruhe aus dem Freeplay sieht man bei dir auch im Match.", "The calm from your free play shows in your matches too."),
  ],
  heat: [
    L("Heatseeker gewonnen, deine Reaktion wird schneller.", "Won your Heatseeker, your reactions are getting quicker."),
    L("So wie du in Heatseeker hältst, geht da kaum noch einer rein.", "The way you save in Heatseeker, not much gets past you any more."),
    L("Heatseeker als Training, und dann auch noch gewonnen.", "Heatseeker for practice, and you won it too."),
    L("Ich hab mir deine Heatseeker-Runden angeschaut.", "I had a look at your Heatseeker rounds."),
    L("In Heatseeker wartest du nicht mehr auf den Ball, du gehst ihm entgegen.", "You don't wait for the ball in Heatseeker any more, you go and meet it."),
    L("Wer in Heatseeker ruhig bleibt, bleibt es auch in der Overtime.", "Whoever stays calm in Heatseeker stays calm in overtime."),
    L("Heatseeker ist Chaos, und du kommst gut damit klar.", "Heatseeker is chaos, and you handle it well."),
    L("Das war ein schöner Sieg in Heatseeker.", "That was a nice win in Heatseeker."),
  ],
  drill: [
    L("Die Übung war sauber, gute Note.", "That drill was clean, good grade."),
    L("Genau dafür machen wir diese Übung.", "That's exactly what we do that drill for."),
    L("Die Übung läuft bei dir langsam von allein.", "You could do that drill in your sleep soon."),
    L("Bei dieser Übung fluchen sonst alle.", "Everybody else swears at that drill."),
    L("Die Note bei der Übung kann sich sehen lassen.", "That grade on the drill is nothing to hide."),
    L("Du hast die Übung nicht gehetzt, das hat man gesehen.", "You didn't rush the drill, and it showed."),
    L("Bei der Übung hätte ich mit weniger gerechnet.", "I expected less from that drill."),
    L("Wieder eine Übung, die ich von der Liste streichen kann.", "One more drill I can cross off the list."),
  ],
  lesson: [
    L("So viele saubere Versuche in einer Woche, das ist Arbeit.", "That many clean runs in one week, that's real work."),
    L("Deine Mechanik wird jede Woche ein bisschen sauberer.", "Your mechanics get a bit cleaner every week."),
    L("Ein sauberer Versuch ist Glück. So viele sind Können.", "One clean run is luck. That many is skill."),
    L("Du hast an deiner Mechanik geübt, bis sie sitzt.", "You worked on your mechanics until they stuck."),
    L("Mechanik ist langweilig, bis sie ein Spiel gewinnt. Du übst sie trotzdem.", "Mechanics are boring until they win a game. You practise them anyway."),
    L("Du wiederholst die Lektionen, bis es die Finger von selbst machen.", "You repeat the lessons until your fingers do it on their own."),
    L("Deine Lektionen laufen, und zwar ohne Abkürzung.", "Your lessons are going well, and without shortcuts."),
    L("Ich sehe deine sauberen Versuche. Andere hätten da schon aufgehört.", "I see your clean runs. Others would have stopped by now."),
  ],
  // a lesson learned for good
  learned: [
    L("«{lesson}» kannst du jetzt.", "\"{lesson}\" is yours now."),
    L("«{lesson}» ist abgehakt, schneller als ich dachte.", "\"{lesson}\" is ticked off, quicker than I thought."),
    L("Ich hab bei «{lesson}» aufgehört, die Versuche zu zählen. Egal, jetzt sitzt es.", "I stopped counting your tries at \"{lesson}\". Never mind, it sits now."),
    L("«{lesson}» war zäh, und du bist drangeblieben.", "\"{lesson}\" was a grind, and you stuck with it."),
    L("Zeig «{lesson}» mal deinen Mates.", "Go and show your mates \"{lesson}\"."),
    L("«{lesson}»: Das nimmt dir keiner mehr.", "\"{lesson}\": nobody takes that away from you."),
    L("Weisst du noch, wie «{lesson}» am Anfang aussah? Eben.", "Remember what \"{lesson}\" looked like at the start? Exactly."),
    L("«{lesson}» sitzt. Ich streiche es vom Plan.", "\"{lesson}\" is in. I'm taking it off the plan."),
  ],
};

const THEN = {
  calm: [
    L("Mach in Ruhe so weiter.", "Keep going, no rush."),
    L("So summiert sich das.", "That's how it adds up."),
    L("Mehr verlange ich gar nicht.", "I'm not asking for more than that."),
    L("Heute darfst du früher Schluss machen.", "You can call it early today."),
    L("Den Rest macht die Zeit.", "Time does the rest."),
    L("Da muss ich gar nichts mehr sagen.", "Nothing left for me to say."),
  ],
  demanding: [
    L("Nächste Woche will ich das wieder sehen.", "I want to see that again next week."),
    L("Jetzt bring es auch ins Match.", "Now bring it into a match."),
    L("Das ist ab heute das Minimum.", "That's the minimum from today."),
    L("Bequem wird hier keiner.", "Nobody gets comfortable here."),
    L("Gut. Und jetzt mit mehr Tempo.", "Good. Now do it faster."),
    L("Zufrieden bin ich erst, wenn es unter Druck klappt.", "I'm happy once it works under pressure."),
  ],
  easy: [
    L("Stark, ehrlich.", "Love it, honestly."),
    L("Gönn dir heute Abend was.", "Treat yourself tonight."),
    L("Die Pizza geht auf mich.", "Pizza's on me."),
    L("Hauptsache, es macht dir Spass.", "As long as you're having fun."),
    L("Ich hab's gleich allen erzählt.", "I told everybody already."),
    L("Du machst mir den Job leicht.", "You make my job easy."),
  ],
  analytical: [
    L("Ich hab's notiert, die Kurve zeigt nach oben.", "I wrote it down, the curve points up."),
    L("Regelmässig schlägt viel.", "Steady beats a lot."),
    L("Kleine Schritte, aber man kann sie messen.", "Small steps, but you can measure them."),
    L("Ich lege das neben deine letzten Serien.", "I'll hold that up against your last series."),
    L("Genau so eine Regelmässigkeit fehlt den meisten.", "That kind of routine is what most people lack."),
    L("Damit kann ich arbeiten.", "That's something I can work with."),
  ],
};

/** a week at the limit: the physio or the mental coach, without either your own coach */
const BURN = {
  physio: {
    calm: [
      L("Dein Körper sagt Stopp, und ich sage es auch. Leg den Controller zwei Tage weg.", "Your body says stop, and so do I. Put the controller away for two days."),
      L("Wir gehen es jetzt langsam an. Komm morgen vorbei, nur Behandlung.", "We take it slow now. Come by tomorrow, treatment only."),
    ],
    demanding: [
      L("Keine Diskussion: Du machst Pause, sonst redet dein Handgelenk mit.", "No debate: you take a break, or your wrist gets a say."),
      L("Heute wird geschlafen, nicht gegrindet. Und morgen auch.", "Tonight you sleep, you don't grind. Tomorrow too."),
    ],
    easy: [
      L("Du siehst aus wie dein Auto nach drei Demos. Nimm dir frei.", "You look like your car after three demos. Take some time off."),
      L("Controller weg, Sofa her. Anweisung vom Physio.", "Controller down, feet up. Physio's orders."),
    ],
    analytical: [
      L("Deine Belastung ist seit einer Woche am Anschlag. Ohne Pause geht sie nicht runter.", "Your load has been at the limit for a week. It won't drop without a break."),
      L("Schlaf, Puls, Handgelenk: alles zeigt auf Pause.", "Sleep, pulse, wrist: everything points to a break."),
    ],
  },
  mental: {
    calm: [
      L("Du musst gerade niemandem etwas beweisen. Atme durch, wir reden morgen.", "You don't have to prove anything to anybody right now. Breathe, we'll talk tomorrow."),
      L("Leer sein ist kein Versagen. Jetzt kommt erst mal Ruhe.", "Running empty isn't failing. Rest comes first now."),
    ],
    demanding: [
      L("Pause ist jetzt dein Training. Und das ziehst du durch.", "Rest is your training now. And you see it through."),
      L("Du willst weitermachen, ich weiss. Genau deshalb hörst du heute auf.", "You want to keep going, I know. That's exactly why you stop today."),
    ],
    easy: [
      L("Ranked läuft dir nicht weg. Geh raus, iss was Gutes, schlaf.", "Ranked isn't going anywhere. Go outside, eat something good, sleep."),
      L("Heute schaust du höchstens anderen beim Spielen zu.", "Today you watch other people play, at most."),
    ],
    analytical: [
      L("Mehr Spiele, weniger Kopf: Das Muster sehe ich seit Tagen. Wir drehen es um.", "More games, less head: I've seen that pattern for days. We turn it round."),
      L("Ein müder Kopf entscheidet langsam. Erst erholen, dann spielen.", "A tired head decides slowly. Recover first, then play."),
    ],
  },
  coach: {
    any: [
      L("Diese Woche keine Übungen. Ich meine es ernst.", "No drills this week. I mean it."),
      L("Ich brauche dich frisch, nicht fleissig. Mach Pause.", "I need you fresh, not busy. Take a break."),
      L("Der Plan kann warten. Du nicht.", "The plan can wait. You can't."),
    ],
  },
};

/** every sentence by its key, for texts.js */
const LINES = {};
const add = (head, list) => list.forEach((x, i) => (LINES[`${head}.${i}`] = x));
for (const [k, list] of Object.entries(SEEN)) add(`seen.${k}`, list);
for (const [k, list] of Object.entries(THEN)) add(`then.${k}`, list);
for (const [role, by] of Object.entries(BURN)) for (const [m, list] of Object.entries(by)) add(`burn.${role}.${m}`, list);

/** a sentence comes again after this many days at the earliest: a season */
const SEASON = 300;
/** how often the coach adds what he makes of it */
const ADDS = 0.5;

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/**
 * One of the sentences under `head` that was not said this season, or null. `said` (key -> day) is changed.
 * must: it has to be said, then the one that is longest ago.
 */
function pick(head, said, today, rand, must) {
  for (const [k, d] of Object.entries(said)) if (!(days(d, today) < SEASON)) delete said[k];
  const all = Object.keys(LINES).filter((k) => k.startsWith(`${head}.`));
  const open = all.filter((k) => !said[k]);
  const key = open.length ? open[Math.floor(rand() * open.length) % open.length] : must ? all.sort((a, b) => (said[a] < said[b] ? -1 : 1))[0] : null;
  if (key) said[key] = today;
  return key || null;
}

/** what a coach of this manner says about training: a key for texts.js, or null: nothing new to say (a lesson always gets its word) */
function training(what, manner, said, today, rand) {
  const seen = SEEN[what] ? pick(`seen.${what}`, said, today, rand, what === "learned") : null;
  if (!seen) return null;
  const then = rand() < ADDS ? pick(`then.${THEN[manner] ? manner : "calm"}`, said, today, rand) : null;
  return then ? `${seen}+${then}` : seen;
}

/** what a physio, a mental coach or a coach says about a burnout */
function burnout(role, manner, said, today, rand) {
  const by = BURN[role];
  return by ? pick(`burn.${role}.${by[manner] ? manner : Object.keys(by)[0]}`, said, today, rand, true) : null;
}

module.exports = { SEEN, THEN, BURN, LINES, SEASON, pick, training, burnout };
