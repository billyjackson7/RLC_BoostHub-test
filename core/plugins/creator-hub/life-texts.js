"use strict";

/**
 * Creator hub: the words of the living stream (life.js), in German and English. Written for this plugin, short, as people
 * type in a chat. The same rules as texts.js: a line with a fact nobody knows at the moment ({mate}, {foe} ...) is left out.
 *
 *  {name} the streamer, {mate} the team-mate it is about, {foe} the opponent it is about, {opp} their team, {score},
 *  {n} a number, {kph} the speed of the ball, {item} what was bought or won, {who} another chatter, {club}
 */

/** one text in both: the chat speaks German or English only, as in texts.js, so the language packs leave it alone */
const P = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** what the streamer and the others do, line by line: the chat's word on it */
const REACT = {
  // ---- goals, by who it was
  youScored: {
    de: ["{name} selber!!", "der war von dir??", "{name} macht's halt selbst", "Augen auf und rein", "wie du den nimmst", "lehr mich das", "{name} ist heute anders drauf", "dafür bin ich hier", "Schuss wie ein Strich", "ich hab's gefühlt bevor er drin war", "sag nichts, einfach weiter so"],
    en: ["{name} himself!!", "that was YOU??", "{name} does it alone then", "eyes open and in", "the way you take that", "teach me that", "{name} is built different today", "this is why i'm here", "laser", "i felt that before it went in", "say nothing, just keep going"],
  },
  youScoredAgain: {
    de: ["schon wieder {name}??", "Nummer {n} heute", "{n} Tore, ist das legal", "lass den anderen auch mal", "{name} macht ein Solo-Projekt draus", "Tor {n}, ich zähl mit"],
    en: ["{name} AGAIN??", "that's number {n}", "{n} goals, is that legal", "let the others have one", "{name} made this a solo project", "goal {n}, i'm counting"],
  },
  youScoredQuick: {
    de: ["zwei in ein paar Sekunden 😭", "die sind noch nicht mal wieder wach", "warte ich hab das erste Tor noch nicht verarbeitet", "stopp stopp zu schnell"],
    en: ["two in a few seconds 😭", "they haven't even woken up yet", "wait i'm still processing the first one", "slow down omg"],
  },
  mateScored: {
    de: ["{mate}!!", "gib {mate} den Ball, sag ich immer", "{mate} trägt dich gerade 👀", "ok {mate} kann was", "wer ist {mate} und warum so gut", "{mate} mit dem Assist an deine Statistik: nein", "{mate} verdient auch einen Stream"],
    en: ["{mate}!!", "give {mate} the ball, i keep saying", "{mate} is carrying you rn 👀", "ok {mate} can play", "who is {mate} and why so good", "{mate} deserves a stream too"],
  },
  yourAssist: {
    de: ["der Pass aber", "Assist > Tor", "du hast ihm das Ding auf den Teller gelegt", "{mate} muss nur noch hinhalten", "Spielmacher {name}", "dieser Pass gehört in ein Museum"],
    en: ["that PASS though", "assist > goal", "served on a plate", "{mate} just had to be there", "playmaker {name}", "that pass belongs in a museum"],
  },
  foeScored: {
    de: ["{foe} schon wieder", "wer lässt {foe} da frei stehen", "{foe} hat heute gefrühstückt", "ok der von {foe} war gut, leider", "bitte jemand {foe} demoen", "{foe} liest euch wie ein Buch"],
    en: ["{foe} again", "who leaves {foe} open there", "{foe} ate breakfast today", "ok that one from {foe} was good, sadly", "can someone demo {foe} please", "{foe} reads you like a book"],
  },
  ownGoal: {
    de: ["WAR DAS EIN EIGENTOR", "ins eigene… ok", "Assist für die Gegner 💀", "sauberer Abschluss, falsches Tor", "ich sag's keinem", "das wird ein Clip, tut mir leid"],
    en: ["WAS THAT AN OWN GOAL", "in our own… ok", "assist for the other team 💀", "clean finish, wrong net", "i won't tell anyone", "that's getting clipped, sorry"],
  },
  foeOwnGoal: {
    de: ["die schiessen sich selbst ab 😭", "danke {opp}", "Eigentor, nehmen wir", "zählt auch", "MVP: deren Verteidiger"],
    en: ["they scored on themselves 😭", "thanks {opp}", "own goal, we take it", "counts too", "MVP: their defender"],
  },
  fastGoal: {
    de: ["{kph} km/h????", "der Ball hat eine Anzeige verdient", "{kph} km/h, das Netz ist kaputt", "ich hab ihn nicht mal gesehen", "Radarfalle bitte", "der Torwart hat gekündigt"],
    en: ["{kph} KPH????", "that ball needs a speeding ticket", "{kph} kph, the net is gone", "i didn't even see it", "someone call the police", "their keeper just retired"],
  },
  kickoffGoal: {
    de: ["direkt vom Kickoff 😭", "ich hab geblinzelt", "das Spiel ist 5 Sekunden alt", "Kickoff-Tor, ich kann nicht mehr", "die haben noch geladen"],
    en: ["straight off the kickoff 😭", "i blinked", "the game is 5 seconds old", "kickoff goal i can't", "they were still loading in"],
  },
  threeInARow: {
    de: ["das ist ein Lauf", "drei am Stück, die wissen nicht wo oben ist", "Momentum ist echt", "{opp} braucht ein Timeout", "nicht aufwachen lassen!"],
    en: ["this is a run", "three straight, they don't know what's up", "momentum is real", "{opp} need a timeout", "don't let them wake up!"],
  },
  threeAgainst: {
    de: ["ok einmal durchatmen", "drei am Stück kassiert, Wasser trinken", "was ist gerade passiert", "Tilt-Alarm 🚨", "mach mal langsam, die spielen nur Tempo", "ich mach kurz die Augen zu"],
    en: ["ok deep breath", "three in a row against, drink some water", "what just happened", "tilt alert 🚨", "slow it down, they only play pace", "closing my eyes for a minute"],
  },
  // ---- saves
  yourSave: {
    de: ["gehalten!", "{name} hinten dicht", "puh", "danke, mein Herz", "Rückwärtssalto und trotzdem gehalten", "wichtig!!", "der wäre sowas von drin gewesen"],
    en: ["saved!", "{name} locking it down", "phew", "thank you, my heart", "that was going in 100%", "important!!", "good read"],
  },
  yourEpicSave: {
    de: ["AUF DER LINIE???", "WIE HÄLTST DU DEN", "das war physikalisch nicht erlaubt", "ich hatte schon 'unlucky' getippt", "die Torhüter machen sich gerade Notizen", "CLIP CLIP CLIP", "Torwart-Lizenz verlängert"],
    en: ["OFF THE LINE???", "HOW DO YOU SAVE THAT", "that was not physically allowed", "i already typed 'unlucky'", "goalkeepers are taking notes", "CLIP CLIP CLIP", "keeper license renewed"],
  },
  mateSave: {
    de: ["{mate} rettet dich", "bedank dich bei {mate}", "{mate} hinten 🧱", "{mate} ist der Erwachsene im Team"],
    en: ["{mate} saved you", "say thank you to {mate}", "{mate} at the back 🧱", "{mate} is the adult in this team"],
  },
  foeSave: {
    de: ["neeein der war drin", "{foe} spielt das Spiel seines Lebens", "wie hält {foe} den", "so knapp", "unlucky, der Schuss war gut"],
    en: ["nooo that was in", "{foe} is playing the game of their life", "how does {foe} save that", "so close", "unlucky, good shot though"],
  },
  foeEpicSave: {
    de: ["BERAUBT", "{foe} raus aus dem Spiel bitte", "das war ein Tor, ich akzeptier das nicht", "wir wurden ausgeraubt", "{foe} hat die Hand Gottes"],
    en: ["ROBBED", "get {foe} out of here", "that was a goal, i don't accept this", "call the cops we got robbed", "{foe} has gone god mode"],
  },
  // ---- demolitions
  yourDemo: {
    de: ["BOOM", "tschüss {foe}", "weg da", "das war persönlich", "Demo-Diff", "und wieder einer 💥", "Parkschaden", "er wollte nur spielen 😭"],
    en: ["BOOM", "bye {foe}", "get out the way", "that was personal", "demo diff", "another one 💥", "insurance won't cover that", "he just wanted to play 😭"],
  },
  demoSpree: {
    de: ["{n} Demos, bist du auf der Jagd?", "spielen wir noch Rocket League oder Crashtest", "{n}x Schrott", "{name} hat den Ball vergessen und will nur noch Blut", "ruft jemand die Versicherung"],
    en: ["{n} demos, are you hunting?", "are we still playing rocket league or crash test", "{n}x scrap metal", "{name} forgot about the ball", "somebody call the insurance"],
  },
  youDemoed: {
    de: ["wo bist du hin 😭", "und weg ist er", "der hat dich gefressen", "Revanche. Sofort.", "{name} macht kurz Pause", "das hat hier im Zimmer wehgetan", "Spiegel benutzen!!", "ruhe in Teilen"],
    en: ["where did you go 😭", "and he's gone", "he ate you", "revenge. now.", "{name} taking a short break", "i felt that in my room", "check your mirrors!!", "rest in pieces"],
  },
  // ---- the clock
  lastMinuteClose: {
    de: ["letzte Minute, nicht atmen", "60 Sekunden, {score}, ich schwitze", "jetzt keinen Unsinn machen", "ich kann nicht hinschauen aber ich schau hin"],
    en: ["last minute, nobody breathe", "60 seconds, {score}, i'm sweating", "no silly stuff now", "can't watch but i'm watching"],
  },
  last30Lead: {
    de: ["30 Sekunden, einfach in die Ecke", "zumachen zumachen zumachen", "Boost halten, nicht committen", "nur noch 30, bitte"],
    en: ["30 seconds, just put it in the corner", "lock it lock it lock it", "keep boost, don't commit", "only 30 left, please"],
  },
  last30Behind: {
    de: ["30 Sekunden, ALLES nach vorne", "einer reicht", "jetzt oder nie", "Ball in der Luft halten!!"],
    en: ["30 seconds, send EVERYTHING", "just one", "now or never", "keep the ball up!!"],
  },
  // ---- mechanics (our plugin in Rocket League tells)
  aerial: {
    de: ["wie hoch bist du bitte", "Flugschein gemacht?", "sauberer Aerial", "der Himmel gehört dir", "{name} im Airbus", "schön hoch, schön hoch"],
    en: ["how high are you please", "got your pilot license?", "clean aerial", "you own the sky", "{name} airlines", "up you go"],
  },
  airDribble: {
    de: ["AIR DRIBBLE", "der Ball klebt an dir", "noch ein Touch, noch einer…", "das ist Kunst", "bitte bitte mach ihn rein"],
    en: ["AIR DRIBBLE", "the ball is glued to you", "one more touch, one more…", "this is art", "please please finish it"],
  },
  flipReset: {
    de: ["FLIP RESET???", "ER HAT DEN RESET", "das war Absicht oder?!", "wir zählen das egal ob er reingeht", "ich fall vom Stuhl", "Reset-Andy"],
    en: ["FLIP RESET???", "HE GOT THE RESET", "that was on purpose right?!", "counts even if it misses", "i fell off my chair", "reset andy"],
  },
  bigShot: {
    de: ["was ein Brett", "{kph} km/h, wer hat dich geärgert", "der Ball weint", "Kanone", "fast ein Loch in die Wand geschossen"],
    en: ["what a rocket", "{kph} kph, who hurt you", "the ball is crying", "cannon", "nearly put a hole in the wall"],
  },
  post: {
    de: ["PFOSTEN", "nein nein nein der Pfosten", "2 cm. ZWEI.", "der Pfosten ist deren MVP", "ich hab schon gejubelt 😭", "Aluminium-Fan"],
    en: ["THE POST", "no no no the post", "two centimetres. TWO.", "the post is their MVP", "i was already celebrating 😭", "post merchant"],
  },
  // ---- free play and the menu
  warmup: {
    de: ["Aufwärmen, gut so", "schön Freeplay zum Einschlafen", "zeig mal den Speedflip", "einfach nur chillen und Bälle schubsen", "ASMR-Stream", "probier mal einen Flip Reset", "ich mag diese ruhigen Momente"],
    en: ["warming up, good", "cozy freeplay", "show us the speedflip", "just vibing and pushing balls", "ASMR stream", "try a flip reset", "i like these quiet moments"],
  },
  practiceGood: {
    de: ["mach das mal im Match", "im Freeplay ein Gott", "ok DAS will ich gleich sehen", "Trainingsweltmeister", "wir haben das gesehen, jetzt gibt's keine Ausreden"],
    en: ["now do that in a match", "a god in freeplay", "ok i want to see THAT later", "training room world champion", "we all saw it, no excuses now"],
  },
  menuIdle: {
    de: ["spielen wir heute noch?", "Menü-Simulator 2026", "schönes Menü", "Queue bitte 🙏", "bin eingeschlafen, was ist passiert", "der Chat spielt gleich ohne dich"],
    en: ["are we playing today?", "menu simulator 2026", "nice menu", "queue please 🙏", "fell asleep, what happened", "chat is going to play without you"],
  },
  // ---- what is done in the hub
  bought: {
    de: ["{item}? guter Geschmack", "Geld weg, Drip da", "noch ein Item, aber Miete zahlen?", "{item} macht dich 10 % besser, wissenschaftlich", "brauchtest du das? nein. verstehe ich es? ja.", "shopping stream"],
    en: ["{item}? good taste", "money gone, drip acquired", "another item but what about rent", "{item} makes you 10% better, that's science", "did you need it? no. do i get it? yes.", "shopping stream"],
  },
  dropBig: {
    de: ["{item}????", "NEIN. NEIN. DU HAST {item}", "was ein Zug", "gib mir ein bisschen von deinem Glück", "manipuliert, ganz klar", "ich hab in 5 Jahren nichts Vergleichbares"],
    en: ["{item}????", "NO. NO. YOU GOT {item}", "WHAT A PULL", "give me some of that luck", "rigged, clearly", "5 years and i never got anything like that"],
  },
  dropMeh: {
    de: ["{item}… naja", "ab in die Sammlung und nie wieder ansehen", "das Spiel hasst dich", "nächstes Mal", "ich hab auch immer nur sowas", "Trostpreis"],
    en: ["{item}… oh well", "into the collection, never seen again", "the game hates you", "next one", "that's all i ever get too", "participation prize"],
  },
  newCar: {
    de: ["neues Auto, neues Ich", "ooh der Look", "das alte war besser (ich sag's nur)", "10/10 würde einsteigen", "sieht schneller aus", "Farbe mutig, gefällt mir"],
    en: ["new car new me", "ooh the look", "the old one was better (just saying)", "10/10 would drive", "looks faster", "bold colour, i like it"],
  },
  newTitle: {
    de: ["neuer Titel, jetzt musst du auch so spielen", "der Titel macht Druck", "steht dir", "wer den Titel trägt darf nicht verlieren"],
    en: ["new title, now you have to play like it", "that title adds pressure", "suits you", "whoever wears that can't lose"],
  },
  bigSpend: {
    de: ["{item}?? der Stream läuft wohl", "wir zahlen das alles mit unseren Abos 😭", "Finanzminister Chat ist dagegen", "gönn dir", "und ich ess Nudeln"],
    en: ["{item}?? stream must be going well", "our subs paid for that 😭", "chat's finance minister disagrees", "treat yourself", "meanwhile i'm eating noodles"],
  },
  uploaded: {
    de: ["Video ist da, bin kurz weg", "Tab ist offen", "erst Stream dann Video", "Daumen ist schon oben"],
    en: ["video's up, brb", "tab is open", "stream first then the video", "already liked it"],
  },
  posted: {
    de: ["hab's auf Y gesehen", "der Post 😭", "die Antworten darunter werden wild", "Screenshot gemacht"],
    en: ["saw it on Y", "that post 😭", "the replies are going to be wild", "screenshotted"],
  },
  goalMusic: {
    de: ["neue Tormusik? jetzt musst du treffen", "der Song slappt", "wehe wir hören den heute nicht", "Shazam läuft"],
    en: ["new goal music? now you have to score", "that song slaps", "we better hear it today", "shazam is running"],
  },
  challenged: {
    de: ["ER HAT IHN HERAUSGEFORDERT", "Beef? auf Stream? danke", "Popcorn 🍿", "das wird peinlich, für einen von beiden"],
    en: ["HE CALLED THEM OUT", "beef? on stream? thank you", "popcorn 🍿", "this gets embarrassing for one of them"],
  },
  cupWon: {
    de: ["POKAL 🏆", "Cup gewonnen, Leute, wir sind Teil davon", "ich hab ihn vor dem Pokal gekannt", "Autogrammstunde wann"],
    en: ["TROPHY 🏆", "cup won, we were part of this", "i knew him before the trophy", "signing session when"],
  },
  // (what the training tells: a goal of the week reached, a mechanics lesson learned)
  trainGoal: {
    de: ["Wochenziel geschafft, Chat hat auch trainiert (Schnitzel)", "hat hier wirklich jemand trainiert?", "Disziplin nennt man das", "ich schaff nicht mal mein Ziel, aufzustehen", "Trainingsstreams unterschätzt"],
    en: ["weekly goal done, chat trained too (snacks)", "wait, actual practice?", "that's called discipline", "my weekly goal was getting out of bed", "practice streams are underrated"],
  },
  lessonLearned: {
    de: ["JAAA ES SITZT", "«{item}» SITZT", "das waren 200 Versuche, ich hab mitgezählt (gelogen)", "ich war dabei, als das gelernt wurde", "clippt das, bevor es nicht mehr klappt", "jetzt bitte einmal im Match"],
    en: ["THERE IT IS", "\"{item}\" LEARNED", "that was 200 tries, i counted (lie)", "i was here when this was learned", "clip it before it stops working", "now do it in a match please"],
  },
  theyForfeit: {
    de: ["DIE HABEN AUFGEGEBEN", "ff wirklich 😭", "Rage quit gg", "{opp} hat noch was auf dem Herd", "mentale Diff"],
    en: ["THEY FORFEITED", "actual ff 😭", "rage quit gg", "{opp} left something in the oven", "mental diff"],
  },
  youForfeit: {
    de: ["ff akzeptiert, nächstes", "manchmal ist aufgeben ok", "wir reden nicht darüber", "das Spiel hat es nie gegeben"],
    en: ["ff accepted, next", "sometimes it's ok to give up", "we don't talk about it", "that game never happened"],
  },
};

/** what people write while a match runs and nothing happens: by how it stands */
const MATCH = {
  level: {
    de: ["wer jetzt trifft gewinnt, meine Prognose", "beide haben Angst vor dem Ball", "schönes Spiel eigentlich", "der nächste Fehler entscheidet", "einfach mal draufhalten", "ich mag wie ihr rotiert", "die pressen ganz schön", "Boost sparen Leute", "der Ball will einfach nicht rein", "Geduld, das kommt noch", "{opp} spielt auf Konter", "Schachspiel mit Autos", "spiel mal über die Wand", "ich seh den Pass schon kommen", "warte auf den Fehler", "ganz schön viel Mittelfeld heute", "gleich passiert was, ich spür's", "ruhig bleiben, ihr seid besser"],
    en: ["whoever scores next wins, my prediction", "both scared of the ball", "good game actually", "next mistake decides it", "just shoot it", "i like how you rotate", "they're pressing hard", "save your boost", "the ball just doesn't want to go in", "patience, it's coming", "{opp} are playing on the counter", "chess with cars", "play it off the wall", "i can see the pass coming", "wait for the mistake", "a lot of midfield today", "something's about to happen, i feel it", "stay calm, you're better than them"],
  },
  lead: {
    de: ["{score}, schön kontrollieren jetzt", "nicht übermütig werden", "das sieht souverän aus", "die kommen kaum noch raus", "noch eins und die ffen", "jetzt Tempo rausnehmen", "{opp} sucht schon Ausreden", "so spielt eine Mannschaft die gewinnen will", "bitte nicht noch spannend machen", "ich trau mich kurz aufs Klo", "hinten steht ihr gut", "die Körpersprache von {opp} ist vorbei", "lass sie laufen", "genau so weiter"],
    en: ["{score}, just control it now", "don't get cocky", "this looks comfortable", "they can barely get out", "one more and they ff", "take the pace out", "{opp} already looking for excuses", "that's how a team plays that wants to win", "please don't make it exciting", "i dare to go to the toilet now", "solid at the back", "{opp}'s body language is gone", "let them run", "exactly like that"],
  },
  behind: {
    de: ["{score}, da geht noch was", "ein Tor und die wackeln", "ihr habt mehr Chancen, bleibt dran", "Kopf hoch, noch genug Zeit", "das Ergebnis lügt", "bisschen mehr Risiko jetzt", "wer glaubt noch dran? ich", "mehr Demos bitte", "geht mal zusammen drauf", "die werden müde, wartet", "jetzt den Pass spielen, nicht solo", "ich hab schon Schlimmeres gesehen", "bitte ein Tor, ich hab Punkte gesetzt", "Comeback-Musik an"],
    en: ["{score}, still doable", "one goal and they crack", "you've got more chances, keep going", "chin up, plenty of time", "the score is lying", "a bit more risk now", "who still believes? i do", "more demos please", "press together", "they're getting tired, wait", "pass it now, no solo", "i've seen worse", "please score, i have points on this", "comeback music on"],
  },
};

/** which mood a reaction has: the emotes behind it (life.js) */
const MOOD = {
  hype: ["youScored", "youScoredAgain", "youScoredQuick", "fastGoal", "kickoffGoal", "threeInARow", "yourEpicSave", "flipReset", "airDribble", "dropBig", "cupWon", "lessonLearned", "demoSpree", "theyForfeit"],
  good: ["mateScored", "yourAssist", "yourSave", "mateSave", "yourDemo", "aerial", "bigShot", "practiceGood", "trainGoal", "newCar", "newTitle", "goalMusic", "uploaded", "posted", "bought", "warmup"],
  funny: ["ownGoal", "foeOwnGoal", "youDemoed", "post", "dropMeh", "menuIdle", "bigSpend", "challenged", "youForfeit"],
  sad: ["foeScored", "threeAgainst", "foeSave", "foeEpicSave"],
  tense: ["lastMinuteClose", "last30Lead", "last30Behind"],
};
const EMOTES = {
  hype: ["PogU", "OO", "GIGACHAD", "Cinema", "EZ"],
  good: ["peepoClap", "NODDERS", "CatJAM", "EZ"],
  funny: ["KEKW", "OMEGALUL", "LMAO", "ICANT", "xdd", "CAUGHT"],
  sad: ["Sadge", "NOPERS", "Copium", "Aware"],
  tense: ["monkaS", "OO", "Aware"],
};
const EMOJI = {
  hype: ["🔥", "🤯", "🚀", "😱", "🐐", "👑", "💥"],
  good: ["👏", "😎", "💪", "🙌", "✨", "👌"],
  funny: ["😂", "💀", "😭", "🤣", "🤡", "🫠"],
  sad: ["😔", "💔", "😢", "🥲", "😩"],
  tense: ["😬", "🫣", "🙏", "😰"],
};

/**
 * Two or three people talk with each other. p: who speaks (0, 1, 2), t: the line; {0}, {1}, {2} are their names.
 * when: "idle", or a moment of the match after which it fits
 */
const TALKS = [
  { when: "idle", de: ["0:Octane oder Fennec, letzte Antwort", "1:@{0} Fennec", "2:@{1} falsch", "1:@{2} erklär mir das vor Gericht", "0:ich wollte nur ein Auto kaufen 😭"],
      en: ["0:octane or fennec, final answer", "1:@{0} fennec", "2:@{1} wrong", "1:@{2} explain that in court", "0:i just wanted to pick a car 😭"] },
  { when: "idle", de: ["0:wer schaut das auch gerade bei der Arbeit", "1:@{0} ich bin der Chef", "0:@{1} …hi", "1:@{0} Meeting morgen 9 Uhr"],
      en: ["0:who else is watching this at work", "1:@{0} i'm the boss", "0:@{1} …hi", "1:@{0} meeting tomorrow 9 am"] },
  { when: "idle", de: ["0:ich bin seit 3 Jahren Diamond", "1:@{0} das ist kein Rang mehr das ist ein Wohnsitz", "0:@{1} das hat gesessen"],
      en: ["0:been diamond for 3 years", "1:@{0} that's not a rank anymore that's an address", "0:@{1} ok that hurt"] },
  { when: "idle", de: ["0:meine Freundin fragt warum ich Autos beim Fussball zuschaue", "1:@{0} und was hast du gesagt", "0:@{1} dass sie Pause drücken soll", "2:@{0} man kann live nicht pausieren", "0:@{2} das hab ich dann auch gemerkt"],
      en: ["0:my girlfriend asks why i watch cars play football", "1:@{0} what did you say", "0:@{1} told her to pause it", "2:@{0} you can't pause live", "0:@{2} yeah i found out"] },
  { when: "idle", de: ["0:wie macht man einen Half Flip", "1:@{0} halben Flip", "0:@{1} danke", "1:@{0} gern"],
      en: ["0:how do you half flip", "1:@{0} do half a flip", "0:@{1} thanks", "1:@{0} anytime"] },
  { when: "idle", de: ["0:@{1} du schreibst seit 2 Stunden, geh raus", "1:@{0} es regnet", "0:@{1} hier scheint die Sonne", "1:@{0} dann geh DU raus"],
      en: ["0:@{1} you've been typing for 2 hours, go outside", "1:@{0} it's raining", "0:@{1} sun is out here", "1:@{0} then YOU go outside"] },
  { when: "idle", de: ["0:{name} erinnert mich an mich", "1:@{0} in welchem Spiel", "0:@{1} in meinem Kopf"],
      en: ["0:{name} reminds me of myself", "1:@{0} in which game", "0:@{1} in my head"] },
  { when: "idle", de: ["0:meine Katze schaut mit", "1:@{0} Rang?", "0:@{1} höher als du"],
      en: ["0:my cat is watching too", "1:@{0} rank?", "0:@{1} higher than you"] },
  { when: "idle", de: ["0:kurz Pizza holen, sagt mir wenn was passiert", "1:@{0} es ist was passiert", "0:@{1} ich bin noch in der Küche", "1:@{0} es war wunderschön"],
      en: ["0:getting pizza, tell me if something happens", "1:@{0} something happened", "0:@{1} i'm still in the kitchen", "1:@{0} it was beautiful"] },
  { when: "idle", de: ["0:Tipp für heute: Boost sammeln", "1:@{0} revolutionär", "2:@{0} hast du ein Buch dazu"],
      en: ["0:tip of the day: collect boost", "1:@{0} revolutionary", "2:@{0} do you have a book on this"] },
  { when: "idle", de: ["0:letzte Woche war {name} noch schlechter", "1:@{0} das ist ein Kompliment oder", "0:@{1} mehr gibt's von mir nicht"],
      en: ["0:{name} was worse last week", "1:@{0} that's a compliment right", "0:@{1} it's the best i can do"] },
  { when: "win", de: ["0:hab ich euch gesagt", "1:@{0} du hast vor 2 Minuten 'ff' geschrieben", "0:@{1} das war psychologische Kriegsführung"],
      en: ["0:told you", "1:@{0} you typed 'ff' two minutes ago", "0:@{1} psychological warfare"] },
  { when: "win", de: ["0:nie gezweifelt", "1:@{0} scroll mal hoch", "0:@{1} der Chat wurde gehackt"],
      en: ["0:never doubted", "1:@{0} scroll up", "0:@{1} chat got hacked"] },
  { when: "win", de: ["0:nächster Halt Weltmeister", "1:@{0} es war ein Spiel", "0:@{1} so fängt es an"],
      en: ["0:next stop world champion", "1:@{0} it was one game", "0:@{1} that's how it starts"] },
  { when: "loss", de: ["0:der Ball war rund, daran lag's", "1:@{0} der ist immer rund", "0:@{1} eben. unfair."],
      en: ["0:the ball was round, that's why", "1:@{0} it's always round", "0:@{1} exactly. unfair."] },
  { when: "loss", de: ["0:ich geh schlafen", "1:@{0} es ist 15 Uhr", "0:@{1} ich geh trotzdem"],
      en: ["0:i'm going to bed", "1:@{0} it's 3 pm", "0:@{1} going anyway"] },
  { when: "loss", de: ["0:Pech", "1:@{0} {score} ist kein Pech", "0:@{1} viel Pech"],
      en: ["0:unlucky", "1:@{0} {score} isn't unlucky", "0:@{1} very unlucky"] },
  { when: "bigDeficit", de: ["0:kann man noch gewinnen, oder", "1:@{0} theoretisch", "2:@{0} praktisch auch nicht"],
      en: ["0:still winnable right", "1:@{0} in theory", "2:@{0} in practice also no"] },
  { when: "comeback", de: ["0:wer hat vorhin ff geschrieben", "1:@{0} niemand", "2:@{0} es war @{1}", "1:@{2} Verräter"],
      en: ["0:who typed ff earlier", "1:@{0} nobody", "2:@{0} it was @{1}", "1:@{2} traitor"] },
  { when: "overtime", de: ["0:ich muss seit 5 Minuten aufs Klo", "1:@{0} JETZT NICHT", "0:@{1} golden goal in jeder Hinsicht"],
      en: ["0:i've needed the toilet for 5 minutes", "1:@{0} NOT NOW", "0:@{1} golden goal in every sense"] },
];

/** a regular remembers: the last stream, how often they were here, what they said */
const MEMORY = {
  lastWin: { de: ["letztes Mal {score} gewonnen, heute bitte wieder", "ich bin noch vom letzten Stream gehypt", "machen wir da weiter wo wir aufgehört haben"],
      en: ["{score} win last time, again please", "still hyped from last stream", "let's continue where we left off"] },
  lastLoss: { de: ["nach dem {score} vom letzten Mal hab ich schlecht geschlafen", "heute Wiedergutmachung", "ich hab das {score} vergessen, versprochen", "neuer Tag, altes Leid?"],
      en: ["slept badly after that {score} last time", "redemption stream today", "i forgot about the {score}, promise", "new day, same pain?"] },
  streak: { de: ["Stream Nummer {n} für mich hier", "{n}. Mal dabei, wo ist mein Pokal", "seit {n} Streams hier und immer noch kein Mod"],
      en: ["stream number {n} for me", "{n} streams in a row, where's my trophy", "{n} streams deep and still not a mod"] },
  fan: { de: ["ok ich geb's zu, {name} ist gut geworden", "ich war dein grösster Hater, ich nehm's zurück", "wer {name} jetzt noch beleidigt kriegt Ärger mit mir"],
      en: ["ok i admit it, {name} got good", "i was your biggest hater, i take it back", "anyone who insults {name} now has to deal with me"] },
  hater: { de: ["ich sag nur, früher war's besser", "bin nur noch zum Lachen hier", "ich geb dir noch einen Stream"],
      en: ["just saying, it used to be better", "only here to laugh now", "giving you one more stream"] },
  rightBet: { de: ["HAB ICH'S GESAGT", "wer hört eigentlich auf mich", "meine Punkte bitte", "Prophet"],
      en: ["CALLED IT", "does anybody listen to me", "my points please", "prophet"] },
  wrongBet: { de: ["da gehen meine Punkte", "ich wette nie wieder (bis zum nächsten Spiel)", "alles verloren, sogar die Würde", "{name} du schuldest mir Punkte"],
      en: ["there go my points", "never betting again (until next game)", "lost it all, dignity too", "{name} you owe me points"] },
  // ({n}: channel points)
  allIn: { de: ["ALLES REIN, {n} Punkte", "{n} Punkte, mehr hab ich nicht", "wenn das schiefgeht bin ich weg, {n} Punkte"],
      en: ["ALL IN, {n} points", "{n} points, that's all i have", "if this goes wrong i'm out, {n} points"] },
  broke: { de: ["ich hab noch {n} Punkte, kann mir wer was leihen", "pleite. komplett.", "meine Frau darf das mit den {n} Punkten nie erfahren"],
      en: ["{n} points left, can somebody lend me some", "broke. completely.", "my wife can never know about the {n} points"] },
  rich: { de: ["{n} Punkte, ich kauf bald den Kanal", "ich lebe von Kanalpunkten", "{n} Punkte und keine Freunde"],
      en: ["{n} points, i'm buying this channel soon", "i live off channel points", "{n} points and no friends"] },
  freed: { de: ["bin wieder da, was hab ich verpasst", "Knast war ok, das Essen naja", "ich hab mich geändert"],
      en: ["i'm back, what did i miss", "prison was ok, food was meh", "i'm a changed person"] },
};

/** random things that happen on a stream */
const EVENTS = {
  gift: { ...P("{who} verschenkt {n} Abos an die Community! 🎁", "{who} is gifting {n} subs to the community! 🎁") },
  giftOne: { ...P("{who} schenkt {to} ein Abo! 🎁", "{who} gifted a sub to {to}! 🎁") },
  resub: { ...P("{who} ist seit {n} Monaten dabei: «{text}»", "{who} subscribed for {n} months: \"{text}\"") },
  bits: { ...P("{who} jubelt mit {n} Bits: «{text}»", "{who} cheered {n} bits: \"{text}\"") },
  first: { ...P("{who} schreibt zum ersten Mal im Chat 👋", "{who} is a first-time chatter 👋") },
  timeout: { ...P("{mod} schaltet {who} für 60 Sekunden stumm", "{mod} timed out {who} for 60 seconds") },
  emoteOnly: { ...P("Der Chat ist jetzt im Emote-Modus", "The chat is now in emote-only mode") },
  emoteOnlyOff: { ...P("Der Emote-Modus ist vorbei", "Emote-only mode is over") },
  milestone: { ...P("{n} Zuschauer gleichzeitig! 🎉", "{n} viewers at once! 🎉") },
  hypeStart: { ...P("Ein Hype Train fährt los! 🚂", "A hype train is leaving the station! 🚂") },
  hypeLevel: { ...P("Hype Train: Level {n} erreicht! 🚂🔥", "Hype train: level {n} reached! 🚂🔥") },
  hypeEnd: { ...P("Der Hype Train ist angekommen: Level {n}", "The hype train arrived: level {n}") },
  poll: { ...P("Umfrage: {q} ({a})", "Poll: {q} ({a})") },
  pollEnd: { ...P("Umfrage vorbei: «{a}» gewinnt mit {n} %", "Poll over: \"{a}\" wins with {n}%") },
  bet: { ...P("Wette offen: {q} {n} % sagen Ja", "Prediction open: {q} {n}% say yes") },
  betLock: { ...P("Wetten geschlossen: {n} Kanalpunkte von {k} Zuschauern", "Predictions locked: {n} channel points from {k} viewers") },
  betYes: { ...P("Wette vorbei: Ja! {n} Punkte gehen an {k} Zuschauer", "Prediction over: yes! {n} points go to {k} viewers") },
  betNo: { ...P("Wette vorbei: Nein! {n} Punkte gehen an {k} Zuschauer", "Prediction over: no! {n} points go to {k} viewers") },
  betTop: { ...P("{who} gewinnt {n} Kanalpunkte 🤑", "{who} wins {n} channel points 🤑") },
  betBack: { ...P("Die Wette zählt nicht, alle Punkte gehen zurück", "The prediction does not count, all points go back") },
  ask: { ...P("{who} löst {n} Kanalpunkte ein: {text}", "{who} redeemed {n} channel points: {text}") },
  redeem: { ...P("{who} löst {n} Kanalpunkte ein: {text}", "{who} redeemed {n} channel points: {text}") },
  vip: { ...P("{who} hat sich den VIP-Rang geholt: {n} Kanalpunkte 💎", "{who} got the VIP badge for {n} channel points 💎") },
  newMod: { ...P("{who} ist jetzt Mod in deinem Kanal 🛡️", "{who} is now a mod of your channel 🛡️") },
  affiliate: { ...P("Dein Kanal ist jetzt Affiliate! Abos, Bits, Kanalpunkte und Wetten sind offen 🎉", "Your channel is an Affiliate now! Subs, bits, channel points and predictions are open 🎉") },
  partner: { ...P("Dein Kanal ist jetzt Twitch-Partner! 💜", "Your channel is a Twitch Partner now! 💜") },
  askOk: { ...P("Geschafft: {text} ✅", "Done: {text} ✅") },
  askNo: { ...P("Nicht geschafft: {text} ❌", "Not done: {text} ❌") },
  combo: { ...P("{n}x {e} Combo", "{n}x {e} combo") },
};
/** the words that come with bits and resubs */
const CHEERS = {
  de: ["weiter so!", "für den Controller", "kauf dir ein Eis", "lies das vor, dann bin ich berühmt", "bester Stream am Abend", "meine Mutter sagt hallo", "Geld ist weg, war's wert", "das ist für das eine Tor", "ich bereue nichts", "spiel mal mit mehr Boost lol"],
  en: ["keep it up!", "for the controller", "buy yourself an ice cream", "read this and i'm famous", "best stream of the evening", "my mum says hi", "money's gone, worth it", "that's for that one goal", "no regrets", "maybe use boost next time lol"],
};
/** the chat's answer to an event */
const AFTER = {
  gift: { de: ["W {who}", "{who} ist reich", "ich hab eins!!", "wieder keins für mich", "{who} für Präsident", "danke {who} 💜"],
      en: ["W {who}", "{who} is rich", "I GOT ONE!!", "none for me again", "{who} for president", "thanks {who} 💜"] },
  bits: { de: ["{who} mit dem Geld", "W Donation", "gönner", "der Text 😭"],
      en: ["{who} with the money", "W dono", "big spender", "that message 😭"] },
  first: { de: ["willkommen {who}", "hi {who}, du kannst nie wieder gehen", "{who} lauf solange du noch kannst"],
      en: ["welcome {who}", "hi {who}, you can never leave", "{who} run while you can"] },
  timeout: { de: ["FREE {who}", "verdient", "Mod-Diff", "o7 {who}", "wir vergessen dich nie {who}"],
      en: ["FREE {who}", "deserved", "mod diff", "o7 {who}", "gone but not forgotten {who}"] },
  hype: { de: ["CHOO CHOO", "Zug fährt ab 🚂", "nicht aufhören!!", "alle einsteigen", "nächstes Level!!"],
      en: ["CHOO CHOO", "train's leaving 🚂", "don't stop!!", "all aboard", "next level!!"] },
  milestone: { de: ["{n}!!", "wir sind viele", "weiss noch als hier 5 Leute waren", "Hallo an alle Neuen"],
      en: ["{n}!!", "there's a lot of us", "remember when it was 5 people", "hi to everyone new"] },
  poll: { de: ["{a} natürlich", "wer nimmt denn NICHT {a}", "{a} oder ich geh", "schwere Frage"],
      en: ["{a} obviously", "who doesn't pick {a}", "{a} or i leave", "tough question"] },
  pollEnd: { de: ["Demokratie ist überbewertet", "wusste ich", "Neuwahlen", "der Chat hat gesprochen"],
      en: ["democracy is overrated", "knew it", "recount", "chat has spoken"] },
  bet: { de: ["alles auf Ja", "alles auf Nein, sorry", "meine Kanalpunkte zittern", "sichere Sache"],
      en: ["all in on yes", "all in on no, sorry", "my channel points are shaking", "safe bet"] },
  modBet: { de: ["Wette ist offen, setzt eure Punkte", "wer jetzt nicht wettet, darf nachher nicht jammern", "Wetten sind offen bis kurz nach dem Kickoff"],
      en: ["prediction is up, place your points", "no bet now, no crying later", "predictions are open until just after the kickoff"] },
  redeem: { de: ["die Punkte hätte ich auch gern", "beste Investition des Tages", "und wehe du machst es nicht", "dafür spart man wochenlang"],
      en: ["wish i had those points", "best investment of the day", "you have to do it now", "weeks of saving for that"] },
  vip: { de: ["{who} mit dem Diamanten 💎", "VIP {who}, darf ich deine Tasche tragen", "W {who}", "jetzt redet {who} nicht mehr mit uns"],
      en: ["{who} with the diamond 💎", "VIP {who}, may i carry your bag", "W {who}", "{who} won't talk to us anymore"] },
  newMod: { de: ["Glückwunsch {who}!", "oh nein, {who} hat Macht", "ich war immer nett zu dir {who}", "verdient {who} 💜"],
      en: ["congrats {who}!", "oh no, {who} has power", "i was always nice to you {who}", "deserved {who} 💜"] },
  affiliate: { de: ["AFFILIATE!!!", "ich war von Anfang an dabei", "endlich Kanalpunkte", "verdient {name} 💜", "nächster Halt Partner"],
      en: ["AFFILIATE!!!", "i was here from day one", "finally channel points", "deserved {name} 💜", "next stop partner"] },
  partner: { de: ["PARTNER!!! 💜", "der Haken ist da", "von 5 Zuschauern zum Partner, ich heul", "wir haben es geschafft", "{name} für immer"],
      en: ["PARTNER!!! 💜", "the checkmark is real", "from 5 viewers to partner, i'm crying", "we made it", "{name} forever"] },
  ask: { de: ["mach es mach es", "das schafft er nie", "endlich Content", "wehe du schaffst das nicht"],
      en: ["do it do it", "no way he does it", "finally some content", "you better do it"] },
  askOk: { de: ["ER HAT ES GEMACHT", "Respekt", "Punkte gut investiert", "auf Kommando 😳"],
      en: ["HE ACTUALLY DID IT", "respect", "points well spent", "on command 😳"] },
  askNo: { de: ["Rückerstattung bitte", "war klar", "meine Punkte 😭", "nächstes Mal"],
      en: ["refund please", "saw that coming", "my points 😭", "next time"] },
  combo: { de: ["wer hat die Combo unterbrochen", "nicht aufhören"],
      en: ["who broke the combo", "don't stop"] },
  sniper: { de: ["die schauen den Stream mit 👀", "Stream Sniper?", "hallo {foe}, wir sehen dich", "dreh den Bildschirm um"],
      en: ["they're watching the stream 👀", "stream sniper?", "hi {foe}, we see you", "turn your monitor around"] },
  lag: { de: ["laggt es nur bei mir?", "F5 hat geholfen", "144p Gang", "bei mir ist er eingefroren, schönes Gesicht"],
      en: ["lagging for anyone else?", "F5 fixed it", "144p gang", "it froze on the best frame"] },
};
/** a piece the whole chat copies: several people post the very same words, as chats do */
const PASTA = {
  de: [
    "Ich bin kein Fan von {name}, ich bin sein Hinterreifen, sein vierter Boost-Pad, sein Rückspiegel den er nie benutzt 🚗",
    "Sehr geehrter {name}, meine Oma hat zugeschaut und jetzt spielt sie Champion. Bitte melden Sie sich. MfG Opa",
    "📞 hallo Polizei? ja, {name} hat schon wieder ein Verbrechen auf dem Kickoff begangen. nein, kein Tor. eben.",
    "🧱 wenn {name} hält 🧱 bin ich 🧱 eine Mauer 🧱 wenn {name} trifft 🧱 bin ich das Netz 🧱",
  ],
  en: [
    "I'm not a fan of {name}, i'm his back wheel, his fourth boost pad, the mirror he never checks 🚗",
    "Dear {name}, my grandma watched your stream and now she is champion. Please respond. Regards, grandpa",
    "📞 hello police? yes, {name} committed another crime on the kickoff. no, he didn't score. exactly.",
    "🧱 when {name} saves 🧱 i am 🧱 a wall 🧱 when {name} scores 🧱 i am the net 🧱",
  ],
};
/** polls: a question and its answers */
const POLLS = [
  { q: { ...P("Bestes Auto?", "Best car?") }, a: { de: ["Octane", "Fennec", "Dominus"],
      en: ["Octane", "Fennec", "Dominus"] } },
  { q: { ...P("Was ist schlimmer?", "What's worse?") }, a: { de: ["Pfosten", "Eigentor", "0 Boost"],
      en: ["The post", "Own goal", "0 boost"] } },
  { q: { ...P("Nächster Kickoff?", "Next kickoff?") }, a: { de: ["Speedflip", "Fake", "Mitte und beten"],
      en: ["Speedflip", "Fake", "Middle and pray"] } },
  { q: { ...P("Pizza mit Ananas?", "Pineapple on pizza?") }, a: { de: ["Ja", "Nein", "Bann für die Frage"],
      en: ["Yes", "No", "Ban for asking"] } },
  { q: { ...P("Ballcam?", "Ball cam?") }, a: { de: ["Immer an", "Wechseln", "Was ist das"],
      en: ["Always on", "Switching", "What's that"] } },
  { q: { ...P("Wer trägt heute?", "Who carries today?") }, a: { de: ["{name}", "Der Mate", "Der Chat"],
      en: ["{name}", "The mate", "Chat"] } },
  { q: { ...P("Tastatur oder Controller?", "Keyboard or controller?") }, a: { de: ["Controller", "Tastatur", "Lenkrad"],
      en: ["Controller", "Keyboard", "Steering wheel"] } },
  { q: { ...P("Wie endet das nächste Spiel?", "How does the next game end?") }, a: { de: ["Klarer Sieg", "Overtime", "Wir reden nicht drüber"],
      en: ["Easy win", "Overtime", "We won't talk about it"] } },
];
/**
 * Predictions, as on Twitch: yes or no, paid in channel points, decided by the match. chance: how likely a yes is;
 * self: about the streamer's own play (not for a club's channel)
 */
const BETS = [
  { id: "win", chance: 0.55, w: 6, ...P("Gewinnt {name} dieses Match?", "Will {name} win this match?") },
  { id: "yourGoal", chance: 0.6, w: 3, self: true, ...P("Schiesst {name} ein Tor?", "Will {name} score a goal?") },
  { id: "goals5", chance: 0.5, w: 2, ...P("Fallen fünf Tore oder mehr?", "Will there be five goals or more?") },
  { id: "ot", chance: 0.15, w: 1.5, ...P("Geht es in die Overtime?", "Will it go to overtime?") },
  { id: "first", chance: 0.5, w: 2, ...P("Schiesst dein Team das erste Tor?", "Will your team score first?") },
  { id: "clean", chance: 0.2, w: 1, ...P("Bleibt dein Team ohne Gegentor?", "Will your team keep a clean sheet?") },
];
/** what else channel points buy: nothing the game can check, only fun */
const REDEEMS = [
  { cost: 100, ...P("Trink einen Schluck Wasser", "Take a sip of water") },
  { cost: 150, ...P("Sitz gerade hin", "Sit up straight") },
  { cost: 250, ...P("Sag meinen Namen", "Say my name") },
  { cost: 400, ...P("Erzähl einen Witz", "Tell a joke") },
  { cost: 500, ...P("Zeig dein Auto von allen Seiten", "Show your car from all sides") },
  { cost: 700, ...P("Ein Match lang nichts Negatives sagen", "Nothing negative for a whole match") },
  { cost: 900, ...P("Nächstes Match mit einem anderen Auto", "Another car for the next match") },
  { cost: 1200, ...P("Such dir ein neues Tor-Lied aus", "Pick a new goal song") },
  { cost: 2000, ...P("Grüss meine Mutter", "Say hi to my mum") },
];
const VIP_COST = 5000;
/** a channel nobody knows yet: who finds it, and stays */
const SMALL = {
  de: ["bin zufällig hier gelandet, bleib mal", "wieso schauen hier so wenige zu, das ist gut", "ich folg dir mal", "kleiner Stream, beste Stimmung", "hier wird man wenigstens gelesen", "irgendwann sag ich, ich war dabei als hier drei Leute waren", "hast du einen Plan für den Kanal?", "gemütlich hier"],
  en: ["ended up here by accident, i'll stay", "why are so few people watching, this is good", "i'll follow you", "small stream, best vibe", "at least you read the chat here", "one day i'll say i was here when it was three people", "do you have a plan for the channel?", "cozy in here"],
};

/**
 * What viewers ask for with their channel points, and Rocket League tells whether it was done. need: the moment that
 * does it, n: how often, cost: the channel points, secs: the time for it (0: until the match ends); "clean" and "win" are told by the end
 */
const ASKS = [
  { id: "goal", cost: 800, need: "youScored", n: 1, secs: 90, ...P("Schiess ein Tor in den nächsten 90 Sekunden", "Score a goal within 90 seconds") },
  { id: "save", cost: 700, need: "yourSave", n: 1, secs: 90, ...P("Halte einen Ball in den nächsten 90 Sekunden", "Make a save within 90 seconds") },
  { id: "demo", cost: 500, need: "yourDemo", n: 1, secs: 75, ...P("Zerstör jemanden in den nächsten 75 Sekunden", "Demolish somebody within 75 seconds") },
  { id: "assist", cost: 1500, need: "yourAssist", n: 1, secs: 0, ...P("Leg heute einem Mitspieler ein Tor auf", "Set up a goal for a team-mate this match") },
  { id: "aerial", cost: 700, need: "aerial", n: 2, secs: 60, ...P("Triff den Ball zweimal hoch in der Luft, 60 Sekunden", "Hit the ball high in the air twice, 60 seconds") },
  { id: "bigShot", cost: 600, need: "bigShot", n: 1, secs: 75, ...P("Schiess den Ball härter als 100 km/h", "Hit the ball harder than 100 kph") },
  { id: "reset", cost: 5000, need: "flipReset", n: 1, secs: 0, rare: true, ...P("Flip Reset, egal wie", "Flip reset, no matter how") },
  { id: "clean", cost: 3000, need: "clean", n: 1, secs: 0, early: true, ...P("Kein Gegentor in diesem Match", "Don't concede in this match") },
];

/** the streamer writes something himself: what it is, and what the chat answers (without an AI) */
const SAID = [
  { id: "thanks", re: /\b(dank|merci|thx|thank|ty\b|danke)/i, de: ["gern {name} 💜", "immer wieder", "dafür sind wir da", "nein, danke DIR", "er hat danke gesagt, Clip"],
      en: ["anytime {name} 💜", "always", "that's what we're here for", "no, thank YOU", "he said thanks, clip it"] },
  { id: "hello", re: /^(hi|hey|hallo|hello|moin|servus|yo|sali|salut|gr[uü]e?zi|good (morning|evening))\b/i, de: ["HI {name}!!", "er hat mich gegrüsst", "moin", "hallo Chef", "er lebt!"],
      en: ["HI {name}!!", "he said hi to me", "yooo", "hello boss", "he's alive!"] },
  { id: "sorry", re: /\b(sorry|my bad|mein fehler|tut mir leid|entschuldig|mb)\b/i, de: ["alles gut", "passiert den Besten", "wir verzeihen dir. diesmal.", "nächstes Mal machst du ihn rein"],
      en: ["all good", "happens to the best", "we forgive you. this time.", "you'll get the next one"] },
  { id: "rage", re: /(wtf|was soll|omg|alter|bruh|come on|komm schon|unfair|lucky|glück|bots?\b|!!!)/i, de: ["tief durchatmen", "er tiltet 👀", "Controller ganz lassen bitte", "Wahrheit", "sag's ihnen!"],
      en: ["deep breaths", "he's tilting 👀", "leave the controller in one piece", "true", "tell them!"] },
  { id: "hype", re: /(let'?s go|lets go|auf geht|los geht|hype|pog|w chat|jaaa|yes+!|vamos)/i, de: ["LETS GOOO", "JAAA", "Chat aufstehen!!", "ich renn durch die Wand", "WIR SIND BEREIT"],
      en: ["LETS GOOO", "YESSS", "chat STAND UP", "i'd run through a wall", "WE ARE READY"] },
  { id: "break", re: /(pause|brb|gleich (wieder )?da|bin kurz|break|toilet|klo|essen|eat|water|wasser|trinken)/i, de: ["ok wir passen aufs Haus auf", "der Stuhl streamt jetzt", "Chair-Stream, bester Content", "bring mir was mit"],
      en: ["ok we'll watch the house", "chair stream, best content", "the chair is carrying", "bring me something"] },
  { id: "bye", re: /(gute nacht|good night|gn\b|ciao|tsch[uü]ss|bye|bis morgen|see you|letztes spiel|last game)/i, de: ["nein bleib", "noch eins!!", "gute Nacht {name}", "bis morgen 💜", "das sagst du seit einer Stunde"],
      en: ["no stay", "one more!!", "good night {name}", "see you tomorrow 💜", "you've been saying that for an hour"] },
  { id: "question", re: /\?\s*$/, de: ["ja", "nein", "gute Frage", "frag den Mod", "kommt drauf an", "auf jeden Fall", "50/50", "ich sag ja aber hör nicht auf mich"],
      en: ["yes", "no", "good question", "ask the mod", "depends", "definitely", "50/50", "i say yes but don't listen to me"] },
  { id: "joke", re: /(haha|lol|lmao|xd|😂|witz|joke)/i, de: ["😂😂", "ok der war gut", "bleib beim Rocket League", "hab gelacht, leider"],
      en: ["😂😂", "ok that was good", "stick to rocket league", "i laughed, unfortunately"] },
  { id: "any", re: /./, de: ["wahr", "so redet ein Champion", "Zitat des Tages", "ok Chef", "hat er wirklich geschrieben", "das kommt auf ein T-Shirt", "Chat habt ihr das gelesen"],
      en: ["true", "words of a champion", "quote of the day", "ok boss", "he really typed that", "put that on a t-shirt", "chat did you read that"] },
];
/** what a controller can say without typing */
const QUICK = [
  { id: "thanks", ...P("Danke Chat, ihr seid die Besten!", "Thank you chat, you're the best!") },
  { id: "hype", ...P("Let's go, das holen wir!", "Let's go, we've got this!") },
  { id: "sorry", ...P("Sorry, mein Fehler", "Sorry, my bad") },
  { id: "rage", ...P("Was war das denn bitte!!!", "What was that, come on!!!") },
  { id: "question", ...P("Was meint ihr, wird das was?", "What do you think, can we do it?") },
  { id: "break", ...P("Bin gleich wieder da", "Be right back") },
];

/** every text here, for the tests */
function all() {
  const out = [];
  const eat = (/** @type {any} */ x) => {
    if (typeof x === "string") out.push(x);
    else if (Array.isArray(x)) x.forEach(eat);
    else if (x && typeof x === "object" && !(x instanceof RegExp)) Object.values(x).forEach(eat);
  };
  for (const x of [REACT, MATCH, EMOJI, TALKS, MEMORY, EVENTS, CHEERS, AFTER, PASTA, POLLS, BETS, REDEEMS, SMALL, ASKS, SAID, QUICK]) eat(x);
  return out;
}

module.exports = { REACT, MATCH, MOOD, EMOTES, EMOJI, TALKS, MEMORY, EVENTS, CHEERS, AFTER, PASTA, POLLS, BETS, REDEEMS, VIP_COST, SMALL, ASKS, SAID, QUICK, all };
