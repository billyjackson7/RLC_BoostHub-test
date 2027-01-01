"use strict";

/**
 * What the streamer says out loud, and what the chat makes of it: topics with the words that give them away and the
 * chat's answers, in German and English (more words and French: more.js). All written by hand for this plugin; who decides when is talk.js.
 *
 * A topic: X(id, mood, German words, English words, German answers, English answers, more)
 *   words    with commas between them. "pech" is the word itself, "gewinn*" everything that begins like that, several
 *            words are a phrase. The longest match wins, so "nicht schlecht" is praise and "schlecht" is not. Those without
 *            a star are also taught to the speech recognition (grammar() below).
 *   answers  with | between them. The places to fill are those of life-texts.js: {name} {mate} {foe} {opp} {score}, and
 *            {word}, the word that was picked out. A line with something nobody knows at the moment is left out.
 *   more     troll: what the channel's troll says · k: how much it is worth · mark: what the streamer promised (talk.js)
 */

const cut = (/** @type {string} */ s, by = "|") => String(s || "").split(by).map((x) => x.trim()).filter(Boolean);
/** @type {any[]} */ const TOPICS = [];
const X = (/** @type {string} */ id, /** @type {string} */ mood, /** @type {string} */ wde, /** @type {string} */ wen, /** @type {string} */ de, /** @type {string} */ en, /** @type {any} */ more = {}) =>
  TOPICS.push({ id, mood, words: { de: cut(wde, ","), en: cut(wen, ",") }, de: cut(de), en: cut(en), k: more.k || 1, mark: more.mark || "", troll: more.troll ? { de: cut(more.troll[0]), en: cut(more.troll[1]) } : null });

// ---------------------------------------------------------------- hello and goodbye

X("hello", "good", "hallo, hallo chat, hallo leute, hi chat, hey chat, moin, moin moin, servus, grüezi, guten abend, guten morgen, guten tag, willkommen, willkommen zurück, was geht, was geht ab",
  "hello, hello chat, hi chat, hey chat, hey guys, hello everyone, good evening, good morning, welcome, welcome back, whats up, what is up, yo chat",
  "HI {name}!!|er redet mit uns 😳|moin {name}|hallo Chef|die Stimme!!|endlich jemand der grüsst|hey hey|ich hab zurückgewinkt, siehst du ja nicht|na alles klar bei dir?|guten Tag, ich hätte gern einen Sieg|Servus!|bin gerade erst rein, was hab ich verpasst|er lebt!|hi, ich bin zum ersten Mal hier",
  "HI {name}!!|he talks to us 😳|yo {name}|hello boss|the VOICE|finally someone who says hi|heyy|i waved back, you can't see it but i did|how are you doing man|good day, one win please|hey hey hey|just got here what did i miss|he's alive!|hi, first time here", { k: 1.3, troll: ["wer bist du nochmal|falscher Stream sorry", "who are you again|wrong stream sorry"] });
X("howareyou", "good", "wie geht es euch, wie gehts euch, wie geht es dir, wie gehts, alles gut bei euch, alles klar bei euch, wie war euer tag", "how are you, how are you guys, how are you doing, hows it going, how is everyone, how was your day",
  "gut, jetzt wo du streamst|müde aber hier|hab morgen Prüfung und schau dir zu|mir geht's super danke der Nachfrage 💜|besser als deinem Boost|Arbeit war lang, das hier rettet den Tag|gut und dir??|frag nach dem Match nochmal|10/10|ich liege im Bett, also perfekt|bin krank, unterhalte mich|er fragt wie's uns geht, ich weine|geht so, meine Pizza kommt nicht",
  "good now that you're live|tired but here|got an exam tomorrow and i'm watching you|great, thanks for asking 💜|better than your boost amount|long day at work, this saves it|good, you??|ask again after the match|10/10|i'm in bed so perfect|i'm sick, entertain me|he asked how we are i'm crying|meh, my pizza is late", { k: 1.4 });
X("bye", "sad", "tschüss, ciao, gute nacht, bis morgen, bis dann, macht es gut, machts gut, bis zum nächsten mal, ich geh schlafen, ich gehe schlafen, ich mach schluss, ich mache schluss, mache ich schluss, ich bin raus, das wars für heute",
  "bye, goodbye, bye bye, good night, see you tomorrow, see you later, see you next time, take care, i am going to bed, im going to bed, im off, im out, thats it for today, that is it for today",
  "nein bleib|noch eins!!|gute Nacht {name} 💜|bis morgen!|war schön heute|danke für den Stream|ich hab doch gerade erst angefangen|schlaf gut Champ|und was mach ich jetzt|ok aber noch ein Spiel vorher|wer raiden wir??|das sagst du seit einer Stunde|bis dann, trink was",
  "no stay|one more!!|good night {name} 💜|see you tomorrow!|was fun today|thanks for the stream|but i just got here|sleep well champ|what do i do now|ok but one more game first|who are we raiding??|you've been saying that for an hour|later, drink some water", { k: 1.4 });
X("lastgame", "funny", "letztes spiel, letzte runde, noch eine runde, noch ein spiel, noch eins, ein spiel noch, eine runde noch, das ist das letzte", "last game, last one, one more game, one more, final game, one last game, this is the last one",
  "\"letztes Spiel\" 🧢|ja klar|sagt er jeden Tag|ich glaub's dir genau einmal|Chat, Wetten ob das stimmt?|noch eins heisst noch fünf|kenn ich von mir|letztes Spiel (Teil 1)|bitte nicht aufhören|die Uhr lacht dich aus|ok aber dann wirklich|und dann noch eins zum Abkühlen",
  "\"last game\" 🧢|sure buddy|he says that every day|i'll believe it exactly once|chat are we betting on that|one more means five more|same energy as me|last game (part 1)|please don't stop|the clock is laughing at you|ok but for real then|and then one more to cool down", { mark: "last", troll: ["bei Niederlage geht's eh weiter", "if you lose you'll queue again anyway"] });
X("brb", "funny", "bin gleich wieder da, gleich wieder da, bin kurz weg, ich brauche eine pause, ich brauch eine pause, kurze pause, eine pause, pause machen, moment kurz, warte kurz, wartet kurz, eine sekunde, ich komm gleich", "be right back, brb, i need a break, short break, quick break, take a break, one second, hold on, give me a second, wait a second, one moment",
  "ok wir passen aufs Haus auf|der Stuhl streamt jetzt|Stuhl-Stream, bester Content|bring mir was mit|Mods, ihr habt die Kontrolle 😈|Timer läuft|wir rühren nichts an, versprochen|der Stuhl hat bessere Rotation|schnell bevor das Match kommt|ich hol mir auch was|ok Pause ist wichtig|er kommt nie wieder",
  "ok we'll watch the house|chair stream time|the chair is carrying|bring me something|mods are in charge now 😈|timer started|we won't touch anything, promise|the chair has better rotation|quick before the match pops|grabbing a snack too|breaks are important|he's never coming back");
X("back", "good", "bin wieder da, ich bin zurück, wieder da, da bin ich wieder", "im back, i am back, back again, and we are back, were back",
  "ER IST ZURÜCK|der Stuhl war besser|hast du Hände gewaschen|willkommen zurück|wir haben nichts gemacht|Mods haben dich vermisst|was hast du geholt??|endlich|der Chat ist in der Zeit erwachsen geworden",
  "HE'S BACK|the chair was better|did you wash your hands|welcome back|we did nothing|mods missed you|what did you get??|finally|chat aged ten years");

// ---------------------------------------------------------------- thanks, sorry, people

X("thanks", "good", "danke, danke schön, dankeschön, vielen dank, danke chat, danke leute, danke euch, ich danke euch, merci", "thanks, thank you, thank you so much, thanks chat, thanks guys, thank you guys, appreciate it, i appreciate it, appreciate you",
  "gern {name} 💜|immer wieder|dafür sind wir da|nein, danke DIR|er hat danke gesagt, Clip|bester Streamer|kein Ding|💜💜|so ein höflicher Mensch|hat Mama gut hingekriegt|nichts zu danken, gewinn einfach|jetzt bin ich rot",
  "anytime {name} 💜|always|that's what we're here for|no, thank YOU|he said thanks, clip it|best streamer|no worries|💜💜|such a polite guy|mom raised him right|don't thank us just win|i'm blushing", { k: 1.1 });
X("thanksub", "hype", "danke für den sub, danke für das abo, danke für die subs, danke fürs abo, danke für den follow, danke für den raid, danke für die bits, danke fürs folgen, danke fürs zuschauen", "thanks for the sub, thank you for the sub, thanks for the subs, thanks for the follow, thank you for the follow, thanks for the raid, thanks for the bits, thanks for watching, thank you for watching",
  "SUB HYPE|willkommen in der Familie|gut angelegtes Geld|ich will auch gegrüsst werden|💜💜💜|er bedankt sich bei jedem, stabil|Taschengeld weg, egal|das hat er sich verdient|noch einer von uns|einer von uns, einer von uns",
  "SUB HYPE|welcome to the family|money well spent|i want a shoutout too|💜💜💜|he thanks everyone, W streamer|there goes my allowance, worth it|he earned that|one more of us|one of us, one of us", { k: 1.4 });
X("sorry", "good", "sorry, entschuldigung, tut mir leid, mein fehler, das war mein fehler, war meine schuld, meine schuld, das nehme ich auf mich, sorry leute", "sorry, my bad, my fault, that was my fault, im sorry, i am sorry, my mistake, thats on me, that is on me, i apologize",
  "alles gut|passiert den Besten|wir verzeihen dir. diesmal.|nächstes Mal machst du ihn rein|er gibt's wenigstens zu, Respekt|Entschuldigung angenommen|sag das {mate}|Chat, wir vergeben ihm|kein Stress|schon vergessen|das macht 5 Subs",
  "all good|happens to the best|we forgive you. this time.|you'll get the next one|at least he owns it, respect|apology accepted|tell that to {mate}|chat we forgive him|no stress|already forgotten|that'll be 5 gifted", { troll: ["zu spät|sag das dem Scoreboard", "too late|tell that to the scoreboard"] });
X("lovechat", "good", "ich liebe euch, ihr seid die besten, bester chat, ihr seid super, ihr seid so nett, ihr seid geil, hab euch lieb, ich mag euch", "i love you, i love you guys, love you guys, love you chat, best chat, you guys are the best, you are the best, you guys are great, i love this chat",
  "WIR LIEBEN DICH AUCH|💜💜💜💜|ok jetzt weine ich|sag das nochmal, langsam|bester Streamer sagt was|Chat er mag uns 🥹|das druck ich mir aus|heirate uns|aww|ich zeig das meiner Mutter|Gänsehaut",
  "WE LOVE YOU TOO|💜💜💜💜|ok now i'm crying|say that again, slowly|best streamer spitting|chat he likes us 🥹|i'm framing that|marry us|aww|showing this to my mom|goosebumps", { k: 1.6, troll: ["sagt er zu jedem Chat", "he says that to every chat"] });
X("hatechat", "funny", "ihr seid so gemein, ihr nervt, halt die klappe chat, seid ruhig, ruhe chat, ihr seid schuld, chat ihr seid schuld, ihr lenkt mich ab, ich les den chat nicht mehr, hört auf", "you guys are mean, shut up chat, be quiet, quiet chat, its your fault, chat its your fault, you guys are distracting me, stop it chat, im not reading chat",
  "wir?? niemals|wir haben doch gar nichts gemacht 😇|er liest es trotzdem|natürlich sind WIR schuld|ok ich bin still. (nein)|*flüstert* verfehlt trotzdem|Chat er meint dich|beleidigt|das war {mate}, nicht wir|wir nerven mit Liebe|kein Ball getroffen aber wir sind schuld",
  "us?? never|we did literally nothing 😇|he still reads it|of course it's OUR fault|ok i'm quiet. (no)|*whispers* still missed though|chat he means you|i'm offended|that was {mate} not us|we annoy with love|misses the ball, blames chat");
X("chatask", "good", "was meint ihr, was denkt ihr, was sagt ihr, was sagt der chat, chat was meint ihr, hilfe chat, chat hilf mir, sagt mal, soll ich, sollte ich, soll ich lieber", "what do you think, what do you guys think, chat what do you think, help me chat, chat help, what does chat say, should i, tell me chat",
  "mach's|auf keinen Fall|JA|nein|frag nicht uns, wir sind Bronze|kommt drauf an|der Mod entscheidet|Bauchgefühl sagt ja|ich sag ja aber hör nicht auf mich|1 = ja 2 = nein|2|1|1111|was würde Zen tun|lass es sein|sofort",
  "do it|absolutely not|YES|no|don't ask us we're bronze|depends|let the mod decide|my gut says yes|i say yes but don't listen to me|1 for yes 2 for no|2|1|1111|what would Zen do|let it go|immediately", { k: 1.6 });
X("firsttime", "good", "wer ist neu hier, ist jemand neu, neue zuschauer, neu hier, zum ersten mal hier", "who is new here, anyone new, new viewers, new here, first time here",
  "ich!|hier 🙋|erstes Mal, gefällt mir|seit gestern|seit Tag 1 hier, bitte|neu und schon süchtig|wurde vom Algorithmus geschickt|mein Bruder hat mich gezwungen|ich bin neu, wer ist das",
  "me!|🙋|first time, i like it|since yesterday|day one viewer thank you|new and already hooked|the algorithm sent me|my brother forced me|i'm new, who is this", { k: 1.4 });
X("followme", "funny", "lasst einen follow da, folgt mir, abonniert, lasst ein abo da, folgt dem kanal, drückt auf folgen", "drop a follow, follow me, subscribe, hit follow, follow the channel, leave a follow, smash that button",
  "schon gemacht|follow ist gratis Leute|ok weil du so nett fragst|hab auf Folgen gedrückt, was jetzt|Werbeblock vorbei?|erst wenn du triffst|macht schon Leute|mein Hund folgt jetzt auch",
  "already did|following is free guys|ok because you asked nicely|i pressed follow now what|ad break over?|only if you score|do it people|my dog follows you too now", { troll: ["Follow nur gegen Tor", "one goal one follow"] });

// ---------------------------------------------------------------- how it goes: good

X("letsgo", "hype", "lets go, auf gehts, los gehts, jetzt gehts los, jawohl, jawoll, ja man, jaaa, juhu, yes, geil, mega, bombe, vamos, komm jetzt, so jetzt", "lets go, lets goo, yes, yeah, yes sir, woo, hell yeah, here we go, come on lets go, vamos, lets get it",
  "LETS GOOO|JAAAA|Chat aufstehen!!|ich renn durch die Wand|WIR SIND BEREIT|hab den Nachbarn geweckt|DIESE ENERGIE|so will ich dich hören|GÄNSEHAUT|noch lauter!!|jetzt glaub ich dran|er ist aufgewacht|ok ich sitz jetzt gerade",
  "LETS GOOO|YESSSS|chat STAND UP|i'd run through a wall|WE ARE READY|woke up my neighbours|THIS ENERGY|that's how i want to hear you|GOOSEBUMPS|LOUDER|ok now i believe|he woke up|sitting up straight now", { k: 1.6 });
X("whatagoal", "hype", "was für ein tor, was ein tor, geiles tor, schönes tor, das tor, habt ihr das gesehen, habt ihr das tor gesehen, was war das für ein tor, tor, traumtor, was für ein schuss", "what a goal, nice goal, did you see that, did you guys see that, what a shot, that goal, banger, what a banger, goal",
  "HAB ICH GESEHEN|das Tor des Tages|clip it!!|sag nochmal \"was für ein Tor\", das war gut|Museum|ich schau mir das morgen nochmal an|sogar {opp} hat geklatscht|wie macht man das|der Ball hat sich bedankt|Tor des Jahres??|leider geil|kannst du das nochmal in langsam",
  "I SAW IT|goal of the day|clip it!!|put it in a museum|rewatching that tomorrow|even {opp} clapped|how do you even do that|the ball said thank you|goal of the year??|disgusting (compliment)|can you do it again but slowly|sending this to my group chat", { k: 1.6 });
X("whatasave", "hype", "was für eine parade, was für ein save, geiler save, geile parade, gehalten, was ein save, what a save, gut gehalten, rausgeholt", "what a save, nice save, great save, saved it, huge save, that save",
  "What a save!|What a save!|What a save!|(der ehrliche What a save)|die Wand|da kommt keiner durch|mit dem letzten Reifen|Torwart-Vertrag bitte|ich war schon am Heulen|gehalten!!|der war doch schon drin??",
  "What a save!|What a save!|What a save!|(the honest what a save)|he's a WALL|nobody gets past that|with the last wheel|sign him as a keeper|i was already typing gg|SAVED|that was IN how", { k: 1.5 });
X("nice", "good", "nice, schön, sauber, stark, gut gemacht, sehr gut, perfekt, nicht schlecht, sehr schön, gute arbeit, wunderschön, stabil", "nice, nice one, well done, very good, perfect, not bad, great job, good job, beautiful, clean, solid",
  "sauber|stimmt, war gut|er lobt, notiert das|nice nice|sag das auch mal {mate}|schön anzusehen|wir klatschen|10/10|Handwerk|gerne wieder|das sass|nicht schlecht sagt er. das war GUT",
  "clean|yep that was good|he gave praise, write it down|nice nice|tell {mate} that too|lovely to watch|we're clapping|10/10|craftsmanship|more of that|that was tidy|not bad he says. that was GREAT");
X("easy", "funny", "easy, einfach, zu einfach, war einfach, das war einfach, kinderspiel, zu leicht, so leicht, ez", "easy, too easy, that was easy, so easy, ez, light work, piece of cake, ez clap",
  "ez|sag das nicht zu früh|der Fluch 😭|jetzt verlieren wir, danke|einfach sagt er, mit 180 Puls|Kinderspiel (er hat geschwitzt)|erst jubeln wenn 0:00|{opp} hat das gehört|hochmut kommt vor dem Gegentor|easy clap",
  "ez|don't say it too early|the CURSE 😭|great now we lose|easy he says, heart rate 180|light work (he was sweating)|celebrate at 0:00|{opp} heard that|famous last words|ez clap", { mark: "easy", troll: ["Screenshot gemacht für später", "screenshotting this for later"] });
X("imgood", "funny", "ich bin so gut, ich bin gut, bin ich gut, ich bin der beste, ich bin krass, ich bin eine maschine, bin ich krass, wie gut bin ich, ich bin zu gut", "im so good, i am so good, im the best, i am the best, im cracked, im insane, how good am i, im too good, i am him, im him",
  "bescheiden wie immer|er hat recht|Ego auf 100 Boost|sagt er nach EINEM Tor|der GOAT spricht|wir glauben dir. meistens.|jetzt musst du liefern|demütig bleiben König|Selbstvertrauen: SSL|das nächste Match hört mit|Zitat fürs Karriereende|stimmt leider",
  "humble as always|he's right though|ego at 100 boost|says that after ONE goal|the GOAT has spoken|we believe you. mostly.|now you have to deliver|stay humble king|confidence: SSL|the next match heard that|saving this quote|sadly true", { mark: "brag", troll: ["Quelle: er selbst|dein Rang sagt was anderes", "source: himself|your rank disagrees"] });
X("wewin", "hype", "wir gewinnen, wir gewinnen das, wir gewinnen das noch, das gewinnen wir, ich gewinne, das holen wir, das holen wir uns, den holen wir uns, wir schaffen das, das schaffen wir, das drehen wir", "we win, we are winning this, were winning this, we got this, we will win, were gonna win, we are gonna win, im gonna win, we can do this, we take this, we still win",
  "WIR GLAUBEN|ich glaub dran!!|notiert, {name} hat's versprochen|DAS DING IST DURCH|so redet ein Captain|steht bei {score}, geht noch|hol sie dir|Glaube: 100%|ich setz alle Punkte drauf|sag das {mate}, der schläft|wer zweifelt fliegt raus|Zitat des Tages",
  "WE BELIEVE|i believe!!|noted, {name} promised|IT'S OVER FOR THEM|that's how a captain talks|it's {score}, still doable|go get them|belief: 100%|all my points on it|tell {mate}, he's asleep|doubters get banned|quote of the day", { k: 1.4, mark: "win", troll: ["Screenshot 📸", "screenshotted 📸"] });
X("iscore", "hype", "ich schiess jetzt ein tor, ich schiesse ein tor, ich mach das tor, ich mache jetzt ein tor, gleich ein tor, den mach ich, den mach ich jetzt, passt auf den mach ich, passt auf den mach ich jetzt, der geht rein, pass auf, passt auf, schau zu, schaut zu, jetzt kommt was", "im gonna score, i am gonna score, im scoring, i score now, watch this, watch me, this is going in, goal incoming, im about to score, just watch",
  "wir schauen 👀|ALLE SCHAUEN|na dann los|Hand auf den Clip-Knopf|er hat's angekündigt|jetzt bloss nicht verfehlen|Popcorn bereit|ich blinzel nicht|zeig's uns|angesagt wie beim Billard|das wird entweder Kunst oder peinlich",
  "we're watching 👀|EVERYBODY WATCH|go on then|finger on the clip button|he called it|please don't whiff now|popcorn ready|not blinking|show us|calling his shot|this will be art or embarrassing", { k: 1.4, mark: "score", troll: ["wird ein Whiff", "whiff incoming"] });
X("comeback", "hype", "comeback, aufholjagd, wir kommen zurück, noch nicht vorbei, es ist noch nicht vorbei, noch ist nichts verloren, noch alles drin, da geht noch was", "comeback, were coming back, not over yet, its not over, it is not over, still in it, we can still do this, never give up",
  "COMEBACK|niemand geht jetzt|ein Tor nach dem anderen|{score}, ich hab schon Schlimmeres gesehen|Drehbuch läuft|das wird eine Doku|ich bleib genau so sitzen, bringt Glück|noch genug Uhr|sie werden nervös|GLAUBEN",
  "COMEBACK|nobody leaves now|one goal at a time|{score}, i've seen worse|the script is on|this will be a documentary|not moving, this pose is lucky|enough time left|they're getting nervous|BELIEVE", { k: 1.4 });
X("lucky", "funny", "glück gehabt, das war glück, so ein glück, glück, schwein gehabt, puh, zum glück", "lucky, that was lucky, so lucky, got lucky, phew, thank god, luck",
  "Können. offiziell war das Können.|Glück ist auch ein Skill|sag's nicht laut, wir clippen es als geplant|der Ball mag dich heute|berechnet 🧠|puh|mein Herz|Lotto spielen, jetzt|so knapp|nehmen wir trotzdem",
  "skill. officially that was skill.|luck is a skill too|don't say it, we're clipping it as planned|the ball likes you today|calculated. 🧠|phew|my HEART|go buy a lottery ticket|so close|we take those");
X("calculated", "funny", "berechnet, alles geplant, das war geplant, das war absicht, absicht, genau so geplant, alles berechnet", "calculated, all planned, that was planned, on purpose, that was on purpose, meant to do that, exactly as planned",
  "Calculated.|natürlich 🧠|Geometrie 1+|klar, und ich bin SSL|er sagt es so überzeugt|der Winkel war im Kopf|wir haben den Zettel gesehen|Taschenrechner raus|Absicht, sagen alle",
  "Calculated.|of course 🧠|A+ in geometry|sure, and i'm SSL|he says it so confidently|he had the angle in his head|we've seen the notes|get the calculator out|on purpose, says everyone");

// ---------------------------------------------------------------- how it goes: bad

X("imbad", "sad", "ich bin so schlecht, ich bin schlecht, bin ich schlecht, ich kann nichts, ich kann gar nichts, ich treffe nichts, ich treff nichts, ich bin müll, bin ich dumm, ich bin so dumm, ich bin so blöd, ich spiele so schlecht, was mach ich da, was mache ich da, was mache ich", "im so bad, i am so bad, im bad, im trash, i am trash, im washed, i suck, i cant hit anything, im terrible, im so dumb, what am i doing, i am so bad at this game",
  "stimmt nicht, wir haben Beweise|Kopf hoch {name}|schlechter Tag, guter Spieler|ich würde gern so schlecht sein|einmal durchatmen|du bist nur kalt, wird gleich|jeder Pro kennt das|sag das nicht über unseren Streamer|ein Tor und du denkst anders|Trink was, dann weiter|die Form kommt zurück|immer noch besser als ich",
  "not true, we have proof|head up {name}|bad day, good player|wish i was that bad|deep breath|you're just cold, it'll come|every pro knows this|don't talk about our streamer like that|one goal and you'll feel different|drink something, go again|form comes back|still better than me", { k: 1.3, troll: ["endlich ehrlich|wir wissen's", "finally honest|we know"] });
X("badluck", "sad", "pech, so ein pech, das war pech, pech gehabt, kein glück, so knapp, das war knapp, knapp vorbei, knapp daneben, fast, ganz knapp, beinahe", "unlucky, bad luck, that was unlucky, so unlucky, no luck, so close, that was close, just missed, almost, nearly",
  "SO knapp|einen Millimeter|der war gefühlt drin|Pfosten Hater Club|Physik war dagegen|nächster sitzt|wer hat das Tor verschoben|ich hab schon gejubelt|Karma kommt zurück|unverdient|mein Puls|Zentimeter Leute",
  "SO close|a millimetre|that was in, spiritually|physics said no|next one goes in|who moved the goal|i was already cheering|karma will pay that back|undeserved|my heart rate|inches guys|unlucky fr");
X("theylucky", "funny", "der gegner hat glück, die haben so ein glück, so ein glückspilz, glückspilz, die haben nur glück, was für ein glück haben die, der hat so ein glück, das war glück von denen", "theyre so lucky, they are so lucky, so lucky they are, they got lucky, lucky opponents, hes so lucky, pure luck",
  "nur Glück, nichts anderes|{foe} hat vier Kleeblätter gegessen|die leben von Glück|irgendwann ist deren Glück leer|Ref!!|gekauft|Bounce des Jahres, leider für die|ich will auch so einen Bounce|unfair, ich schreib einen Brief|Glück und kein Können, 100%",
  "pure luck nothing else|{foe} ate a four leaf clover|they live on luck|their luck runs out eventually|REF|rigged|bounce of the year, sadly theirs|i want a bounce like that|unfair, writing a letter|luck and zero skill, 100%", { troll: ["oder die sind besser", "or they're just better"] });
X("rage", "funny", "das kann nicht sein, das gibts doch nicht, das gibt es doch nicht, was soll das, was war das, was war das denn, unfassbar, ich glaub es nicht, ich raste aus, ich dreh durch, ich hasse es, ich hasse das spiel, ich hasse dieses spiel, wie kann das sein, echt jetzt, im ernst, willst du mich verarschen, verarschen, nein nein nein, alter was", "no way, are you serious, are you kidding me, are you kidding, what was that, what is that, unbelievable, i hate this game, i hate this, im losing it, how is that possible, how, seriously, i cant believe it, this is ridiculous, no no no",
  "tief durchatmen|er tiltet 👀|Controller ganz lassen bitte|sag's ihnen!|Puls 190|Chat leise, er ist geladen|1, 2, 3, ausatmen|ich spür das bis hierher|der Schreibtisch hat Angst|Tilt-Meter: voll|das Spiel liebt dich auch|Content ist Content|Wasser trinken und weiter|ok ich lach nicht (doch)",
  "deep breaths|he's tilting 👀|leave the controller in one piece|TELL THEM|heart rate 190|chat quiet, he's loaded|in, and out|felt that through the screen|the desk is scared|tilt meter: full|the game loves you too|content is content|water, then go again|ok i'm not laughing (i am)", { k: 1.4, troll: ["skill issue|hast du ausgemacht?", "skill issue|did you try being better"] });
X("swear", "funny", "scheisse, scheiss, scheiss spiel, verdammt, verdammte, mist, so ein mist, kacke, fuck, shit, verflucht, zum teufel, leck mich, arsch, dreck", "shit, damn, dammit, damn it, fuck, fucking, what the hell, what the fuck, hell no, crap, bullshit, for fucks sake",
  "SPRACHE 😳|meine Mutter schaut zu!!|1 Euro ins Glas|das Glas ist bald voll|piep|Kinder sind wach|er hat's gesagt|poetisch|Familienstream vorbei|Mods, timeoutet den Streamer|gesund rauslassen|Wort des Tages: {word}|Shakespeare",
  "LANGUAGE 😳|my mom is watching!!|dollar in the jar|the jar is full soon|*beep*|the kids are awake|he said it|poetry|family stream is over|mods time out the streamer|healthy, let it out|word of the day: {word}|shakespeare", { k: 1.3 });
X("unfair", "funny", "unfair, das ist unfair, betrug, die cheaten, der cheatet, cheater, hacker, das ist geschummelt, manipuliert", "unfair, thats unfair, rigged, this is rigged, hes cheating, theyre cheating, cheater, hacker, thats cheating",
  "meldet ihn!!|VAR prüfen|wo ist der Schiri|{foe} hat Aimbot für Bälle|ich hab's genau gesehen|unfair, unterschrieben: Chat|Untersuchung läuft|Anwalt ist informiert|die haben den Ball bestochen|Report raus",
  "report him!!|check the VAR|where is the ref|{foe} has aimbot for balls|i saw it exactly|unfair, signed: chat|investigation opened|calling my lawyer|they bribed the ball|reported");
X("giveup", "sad", "ich gebe auf, ich geb auf, ich hab keine lust mehr, keine lust mehr, ich kann nicht mehr, das wars, wir verlieren, das verlieren wir, das ist vorbei, keine chance, aufgeben, ich hör auf, ich lösche das spiel", "i give up, im done, i am done, i cant anymore, we lose, we are losing this, were losing, its over, it is over, no chance, forfeit, i quit, im quitting, uninstalling",
  "NEIN|nicht aufgeben!!|noch Zeit auf der Uhr|{score} ist gar nichts|wir haben schon Schlimmeres gedreht|du gibst auf, wir nicht|Kopf hoch Kapitän|ein Tor und alles ist offen|niemand drückt hier auf Aufgeben|sag das nochmal nach dem Comeback|bis 0:00 wird gespielt",
  "NO|don't give up!!|there's time on the clock|{score} is nothing|we've turned worse|you give up, we don't|head up captain|one goal and it's open|nobody votes ff here|say that again after the comeback|play to 0:00", { k: 1.4, mark: "doubt", troll: ["ff go next", "ff go next"] });
X("tired", "good", "ich bin müde, bin ich müde, so müde, ich schlafe gleich ein, ich muss schlafen, müde", "im tired, i am tired, so tired, im sleepy, i need sleep, falling asleep, exhausted",
  "geh schlafen Champ|Kaffee?|ich auch, aber hier bin ich|noch ein Sieg dann Bett|Schlaf ist Training|man hört's|Augen auf, Ball kommt|Energy? nein, Wasser|gähn jetzt nicht, das steckt an|müde und trotzdem besser als ich",
  "go to sleep champ|coffee?|same but here i am|one win then bed|sleep is training|we can hear it|eyes open, ball's coming|energy drink? no, water|don't yawn it's contagious|tired and still better than me");
X("nervous", "tense", "ich bin nervös, so nervös, ich bin aufgeregt, meine hände, meine hände zittern, ich zittere, ich schwitze, mein herz, spannend, das ist so spannend, aufregend", "im nervous, i am nervous, so nervous, my hands are shaking, my hands, im shaking, im sweating, my heart, so intense, this is intense, stressful",
  "wir auch!!|meine Hände auch, und ich spiel nicht mal|ruhig atmen|du hast das trainiert|nur ein Spiel. (ist es nicht)|Handtuch bereit|das ist gutes Adrenalin|ich kann nicht hinschauen|ich kau an meinem Kissen|Puls-Kamera wann|du kannst das",
  "SAME|my hands too and i'm not even playing|breathe|you trained for this|it's just a game. (it isn't)|towel ready|good adrenaline|i can't look|chewing my pillow|heart rate cam when|you can do this", { k: 1.3 });
X("focus", "good", "konzentration, konzentrier dich, konzentriert bleiben, fokus, ich muss mich konzentrieren, jetzt konzentriert, volle konzentration, reiss dich zusammen, tryhard, jetzt ernst, jetzt mal ernst", "focus, lock in, im locked in, locked in, concentrate, i need to focus, time to focus, get it together, tryhard, serious now, lets be serious",
  "LOCKED IN|Chat pssst|er sitzt jetzt gerade|Kapuze auf|Gamer-Haltung aktiviert|jetzt wird's ernst|ok ab jetzt keine Witze|Musik aus, Licht aus|Tunnelblick|die Gegner wissen es noch nicht",
  "LOCKED IN|chat shhh|he's sitting up straight now|hoodie up|gamer posture activated|it's serious now|ok no more jokes|music off, lights off|tunnel vision|the opponents don't know yet", { k: 1.3, mark: "focus" });
X("calm", "good", "ganz ruhig, ruhig bleiben, bleib ruhig, alles gut, kein stress, entspannt, chill, entspann dich, locker bleiben, keine panik", "stay calm, calm down, its okay, its fine, all good, no stress, relax, chill, take it easy, dont panic, no panic",
  "genau so|ruhig wie ein Bot|Zen-Modus|ich bin NICHT ruhig|wir atmen zusammen|Kerze an|der Puls sagt was anderes|entspannt gewinnt|sag das {mate}|Yoga-Stream",
  "exactly|calm like a bot|zen mode|i am NOT calm|we breathe together|candle lit|the heart rate says otherwise|relaxed wins games|tell {mate} that|yoga stream");
X("comeon", "tense", "komm schon, komm, los, mach schon, jetzt aber, na los, schneller, beeil dich, lauf, rein da, geh rein, geh rein da, bitte bitte", "come on, cmon, go go go, go, hurry, hurry up, faster, get in, get in there, please please, move",
  "KOMM SCHON|der Ball hört dich|REIN DA|schneller schneller|ich drück mit|los los los|bitte bitte bitte|alle zusammen pusten|er redet mit dem Ball|gleich!!",
  "COME ON|the ball can hear you|GET IN|faster faster|pressing buttons with you|go go go|please please please|everybody blow|he's talking to the ball|any second now!!");
X("nooo", "sad", "nein, neeein, oh nein, ach nein, nicht das, bitte nicht, ach man, ach komm, oh gott, oh mein gott, ach du scheisse", "no, nooo, oh no, please no, not that, oh god, oh my god, oh man, aw man, omg",
  "NEIIIN|oh nein|ich hab weggeschaut|sag dass das nicht wahr ist|uff|aua|F|F im Chat|Schmerz|wir sehen uns im nächsten Leben|ok einmal schütteln",
  "NOOO|oh no|i looked away|tell me that didn't happen|oof|ouch|F|F in chat|pain|see you in the next life|ok shake it off");

// ---------------------------------------------------------------- the game itself

X("noboost", "funny", "ich habe keinen boost, ich hab keinen boost, kein boost, keinen boost, null boost, wo ist der boost, boost leer, ich brauche boost, ich brauch boost, immer ohne boost, wer klaut den boost, boost geklaut", "no boost, i have no boost, i got no boost, zero boost, where is the boost, out of boost, i need boost, always no boost, stop stealing boost, who took the boost",
  "{mate} hat ihn 👀|kleine Pads!!|Boost ist eine Einstellungssache|der Boost ist im Urlaub|100 im Tank, sagt keiner je|leerer als mein Konto|nimm die Kleinen auf dem Weg|zu Fuss geht's auch|Need boost!|Need boost!|der liegt hinten links seit 10 Sekunden",
  "{mate} has it 👀|SMALL PADS|boost is a mindset|the boost is on vacation|emptier than my bank account|take the small ones on the way|walking works too|Need boost!|Need boost!|back left has been up for 10 seconds|starved", { k: 1.2 });
X("boost", "good", "boost, voller boost, hundert boost, boost holen, hol den boost", "boost, full boost, hundred boost, get the boost, grab boost",
  "Boost Boost Boost|gib ihm|Tank voll, los|kleine Pads nicht vergessen|Vollgas|er hat das B-Wort gesagt|100 und ab|Boost ist Liebe",
  "boost boost boost|send it|tank's full, go|don't forget the small pads|full throttle|he said the b word|100 and gone|boost is love");
X("mateBad", "funny", "mein mitspieler ist so schlecht, mein mitspieler, was macht mein mitspieler, was macht der, was macht der da, meine mitspieler, mein mate, mein mate ist so schlecht, wo ist mein mate, was macht mein mate, mein team, mein team ist so schlecht, ballchasing, ballchaser, der ballchased", "my teammate, my teammate is so bad, what is my teammate doing, what is he doing, my teammates, my mate, where is my teammate, what is my mate doing, my team, my team is so bad, ballchasing, ballchaser, hes ballchasing",
  "{mate} hört das 😬|{mate} macht sein Bestes|immer die Mitspieler, nie du 👀|teammate diff|ich mag {mate}|vielleicht wartet {mate} auf dich|{mate} spielt ein anderes Spiel|gib {mate} eine Umarmung|I got it! (alle zusammen)|er hat den Ball gesehen und gedacht: meiner|Kommunikation Leute|frag {mate} mal, der sagt dasselbe über dich",
  "{mate} can hear that 😬|{mate} is trying his best|always the teammates, never you 👀|teammate diff|i like {mate}|maybe {mate} is waiting for you|{mate} is playing a different game|give {mate} a hug|I got it! (all three of them)|he saw the ball and said mine|communication guys|ask {mate}, he says the same about you", { k: 1.4, troll: ["vielleicht liegt's an dir", "maybe it's you"] });
X("mateGood", "good", "guter pass, schöner pass, geiler pass, danke für den pass, gut mein mitspieler, mein mitspieler ist gut, guter mann, bester mitspieler, was für ein pass, starker pass", "good pass, nice pass, great pass, what a pass, my teammate is good, my teammate is cracked, best teammate, good man, thanks for the pass",
  "{mate} MVP|{mate} kocht|gebt {mate} einen Stream|er hat einen Mitspieler gelobt, Clip|Nice pass!|Teamwork|{mate} wird rot|so geht Doppelpass|Freundschaft|{mate} for President",
  "{mate} MVP|{mate} is cooking|give {mate} a stream|he praised a teammate, clip it|Nice pass!|teamwork|{mate} is blushing|that's chemistry|friendship|{mate} for president", { k: 1.2 });
X("bots", "funny", "die bots sind so dumm, die bots, bots, das sind bots, diese bots, der bot, dummer bot, scheiss bots, die bots sind so gut", "bots, these bots, the bots are so dumb, the bot, stupid bot, dumb bot, theyre bots, those are bots, the bots are cracked",
  "beep boop|der Bot hat Gefühle|sag das nicht, die lernen mit|als ob das keine Menschen wären 👀|bot diff|die Bots im Chat fühlen sich angesprochen|ich bin kein Bot. 01101|ein Bot hat dich gerade ausgespielt|Terminator Vorgeschichte",
  "beep boop|the bot has feelings|don't say that, they're learning|as if those aren't people 👀|bot diff|the bots in chat feel attacked|i am not a bot. 01101|a bot just outplayed you|terminator prequel");
X("opponents", "good", "die gegner sind so gut, die sind gut, der gegner ist gut, die sind stark, starke gegner, der ist krass, wer ist das, die sind besser, der spielt gut", "theyre good, they are good, the opponents are good, hes good, they are so good, strong opponents, who is this guy, theyre better, hes cracked",
  "{foe} ist ein Problem|{opp} hat geübt|du bist besser|Respekt an {opp}|die haben nichts anderes zu tun|{foe} braucht eine Sonderbewachung|gut aber schlagbar|so macht Gewinnen mehr Spass|demo {foe} und das Thema ist durch|smurf?",
  "{foe} is a problem|{opp} have been practising|you're better|respect to {opp}|they have nothing else to do|{foe} needs a man marker|good but beatable|makes winning sweeter|demo {foe} and that's solved|smurf?");
X("demo", "hype", "demo, demolition, ich demo ihn, weg mit dir, zerstört, weggebumst, umgefahren, demoed, den fahr ich um, rache", "demo, demolished, im demoing him, demo him, bumped, bump, ran him over, destroyed him, get out of my way, revenge",
  "BOOM|Führerschein weg|Demo-Spieler, schäm dich (mach weiter)|Rache wird kalt serviert|Schrottplatz sagt danke|Autobahnpolizei bitte|{foe} ist Konfetti|der kommt in 3 Sekunden sauer zurück|Demos sind auch Tore|Bumper Cars",
  "BOOM|licence revoked|demo player, shame (keep going)|revenge served cold|the junkyard says thanks|call the highway patrol|{foe} is confetti|he's back in 3 seconds and angry|demos are goals too|bumper cars");
X("kickoff", "tense", "kickoff, anstoss, guter kickoff, schlechter kickoff, wer geht, ich gehe, ich geh zum ball, geh du", "kickoff, kick off, good kickoff, bad kickoff, who goes, ill go, i go for it, you go",
  "bitte triff ihn|Kickoff entscheidet alles|links geht!!|Speedflip oder nichts|I got it!|Take the shot!|wer geht, die ewige Frage|beide sind gegangen, oder|Kickoff-Gott|einfach Mitte",
  "please hit it|kickoffs decide everything|left goes!!|speedflip or nothing|I got it!|Take the shot!|who goes, the eternal question|both went didn't they|kickoff god|just go middle");
X("overtime", "tense", "overtime, verlängerung, nachspielzeit, golden goal, nächstes tor gewinnt", "overtime, over time, golden goal, next goal wins",
  "OVERTIME|mein Herz macht das nicht mit|nächstes Tor gewinnt|alle leise|ich steh auf vor dem Bildschirm|OT-Monster|das dauert jetzt 9 Minuten|bitte schnell|ich hab morgen Schule, bitte|Kissen vors Gesicht",
  "OVERTIME|my heart can't take this|next goal wins|everybody quiet|standing up in front of the screen|OT monster|this will take 9 minutes|please make it quick|i have school tomorrow please|pillow in front of my face", { k: 1.4 });
X("tricks", "hype", "flip reset, flipreset, air dribble, ceiling shot, musty, musty flick, double tap, doppelt, breezi, psycho, freestyle, trickshot, wavedash, half flip, speedflip, aerial, fliegen", "flip reset, flipreset, air dribble, ceiling shot, musty, musty flick, double tap, breezi, psycho, freestyle, trickshot, wavedash, wave dash, half flip, speed flip, aerial",
  "{word}!!|MACH EINEN|er hat {word} gesagt, wir warten|jetzt musst du auch|{word} im echten Match oder es zählt nicht|Freestyle-Stream wann|bitte landen|Workshop-Map-Bewohner|ich kann nicht mal {word} schreiben|für die Kultur",
  "{word}!!|DO ONE|he said {word}, we're waiting|now you have to|{word} in a real match or it doesn't count|freestyle stream when|please land it|workshop map resident|i can't even spell {word}|for the culture", { k: 1.4 });
X("whiff", "funny", "daneben, verfehlt, luftloch, vorbei, nicht getroffen, wie verfehle ich den, warum treffe ich nicht, whiff, danebengehauen", "missed, i missed, whiff, whiffed, how did i miss that, how do i miss that, i missed it, missed the ball",
  "WHIFF|der Ball ist ausgewichen|Luft: getroffen|schöner Wind|What a save!|wir haben nichts gesehen|Dyson hat angerufen|der Ventilator ist an|Clip gelöscht, versprochen|sah sehr elegant aus|die Luft hat jetzt eine Delle",
  "WHIFF|the ball dodged|air: hit|lovely breeze|What a save!|we saw nothing|dyson called|the fan is on|clip deleted, promise|looked very elegant|the air has a dent now", { k: 1.3 });
X("openet", "sad", "leeres tor, das tor war leer, vor dem leeren tor, open net, den muss man machen, den muss ich machen", "open net, empty net, open goal, the net was open, i have to score that, should have scored that",
  "das Tor war sooo leer|What a save!|Oma hätte den gemacht|wir reden nicht darüber|leeres Tor, voller Schmerz|der Torwart: Luft|der kommt ins Best of (Fails)|zu einfach für dich, verstehe|ich bin nur enttäuscht",
  "the net was SO open|What a save!|my grandma scores that|we don't talk about it|open net, full pain|the keeper: air|that's in the compilation (fails)|too easy for you, i get it|not mad, just disappointed", { k: 1.3 });
X("rotation", "funny", "rotation, rotieren, rotiert, wer geht zurück, geh zurück, bleib hinten, ich bleib hinten, verteidigen, hinten bleiben, wer ist hinten, keiner hinten, niemand im tor, defense", "rotation, rotate, go back, stay back, ill stay back, defend, defense, defending, who is back, nobody back, no one in net, get back",
  "Rotation!!|was ist das, kann man das essen|Theorie: perfekt|Defending...|Defending...|hinten ist es langweilig, darum ist keiner da|im Kreis, Leute, im Kreis|Coach {name}|einer muss hinten bleiben. einer!|alle vorne, viel Glück",
  "ROTATE|what's that, can you eat it|in theory: perfect|Defending...|Defending...|it's boring at the back, that's why nobody's there|in a circle guys, a circle|coach {name}|one has to stay back. ONE|everyone's up, good luck");
X("lag", "funny", "das spiel laggt, es laggt, laggt, lag, lags, mein ping, ping, das ruckelt, ruckelt, frames, fps, server, scheiss server, der server, internet, mein internet, verbindung", "lag, its lagging, it is lagging, the game is lagging, lagging, laggy, my ping, ping, frame drops, frames, fps, server, the server, servers, internet, my internet, connection",
  "bei mir läuft's|Kartoffel-Server|Ausrede #1|hast du den Router angeschrien|Ping: ja|der Hamster im Server braucht eine Pause|lag oder skill, wir werden es nie wissen|Fenster auf, dann geht das WLAN besser raus|LAN-Kabel kostet 5 Euro|sieht flüssig aus von hier|Psyonix bitte",
  "runs fine for me|potato servers|excuse number one|did you yell at the router|ping: yes|the server hamster needs a break|lag or skill, we'll never know|open a window so the wifi gets out|a cable is 5 bucks|looks smooth from here|psyonix please", { troll: ["Lag bei 0 Ping, klar", "lag on 0 ping, sure"] });
X("rank", "good", "rang, mein rang, welcher rang, aufsteigen, aufstieg, ich steige auf, rank up, champ, grand champ, supersonic legend, diamond, platin, gold, silber, bronze, mmr, punkte", "rank, my rank, what rank, rank up, im ranking up, ranked, champ, grand champ, supersonic legend, diamond, platinum, bronze, mmr, promotion",
  "{word} 👀|du gehörst höher|Rang ist nur eine Zahl (nein)|ich bin seit 2019 {word}, frag nicht|noch zwei Siege|der Grind|hardstuck gang|bald SSL|MMR ist ein Zustand|zieh mich mit hoch|falscher Rang, richtiger Spieler",
  "{word} 👀|you belong higher|rank is just a number (no)|been {word} since 2019 don't ask|two more wins|the GRIND|hardstuck gang|SSL soon|mmr is a state of mind|carry me up please|wrong rank right player", { troll: ["geboostet", "boosted"] });
X("train", "good", "training, trainieren, ich muss üben, üben, freeplay, training pack, ich muss trainieren, warm machen, aufwärmen, workshop", "training, practice, i need to practice, freeplay, free play, training pack, i need to train, warm up, warming up, workshop",
  "Training zahlt sich aus|10 Minuten Freeplay und dann Welt erobern|Fleiss-König|ich übe auch. auf dem Sofa.|warm werden ist wichtig|zeig uns deine Packs|Trainingscode bitte!!|der Grind den keiner sieht (wir sehen ihn)|erst Muskeln dann Mechanik",
  "practice pays|10 minutes freeplay then conquer the world|hard worker|i practise too. on the couch.|warming up matters|show us your packs|training code please!!|the grind nobody sees (we see it)|muscles first, mechanics later");
X("rlcs", "hype", "rlcs, major, worlds, weltmeister, weltmeisterschaft, turnier, finale, halbfinale, qualifikation, profi, ich werde profi, pro werden, regional", "rlcs, major, worlds, world champion, world championship, tournament, final, finals, semifinal, qualifier, pro, going pro, im going pro, become a pro, regional",
  "{word}!!|wir fahren alle mit|ich nehm Urlaub dafür|eines Tages heben wir das Ding|Stadion, Lichter, {name}|{word} oder gar nichts|Flug ist gebucht|der Weg ist lang aber wir sind da|Trikot wann|sag das nochmal ins Mikro|ich hab ein Schild gebastelt",
  "{word}!!|we're all coming|taking time off for that|one day we lift that thing|stadium, lights, {name}|{word} or nothing|flight is booked|long road but we're here|jersey when|say that again into the mic|i made a sign", { k: 1.3 });
X("teamtalk", "good", "mein club, mein verein, transfer, vertrag, wechsel, neues team, ich wechsle, probetraining, angebot, unterschrieben, trainer, manager", "my club, my org, transfer, contract, new team, im switching teams, tryout, offer, signed, coach, manager, organization",
  "LEAK??|Transfer-Ticker läuft|hat er gerade {word} gesagt|sag mehr|Quelle: er selbst|Chat nicht leaken!!|unterschreib nichts ohne Anwalt|die wollen dich alle|Gehalt? frag für einen Freund|ich hab nichts gehört 🤫",
  "LEAK??|transfer ticker running|did he just say {word}|say more|source: himself|chat don't leak it!!|sign nothing without a lawyer|they all want you|salary? asking for a friend|i heard nothing 🤫", { k: 1.3 });
X("queue", "funny", "warteschlange, wo bleibt das match, warum dauert das so lange, das dauert, matchmaking, suche, kein match, keine gegner, dauert so lange", "queue, long queue, queue times, matchmaking, where is the match, why does it take so long, taking so long, no match, no opponents, searching",
  "die haben Angst vor dir|Warteschlangen-Content|erzähl einen Witz solange|ich hol Snacks|das Spiel sucht auch nach sich selbst|jemand soll sich opfern und joinen|Smalltalk-Zeit|wie ist das Wetter|noch 3 Minuten bestimmt",
  "they're scared of you|queue content|tell a joke meanwhile|getting snacks|the game is looking for itself|someone sacrifice themselves and join|small talk time|how's the weather|3 more minutes for sure");
X("gg", "good", "gg, gg wp, gutes spiel, gut gespielt, war ein gutes spiel, schönes spiel, dschi dschi", "gg, ggs, gg wp, gee gee, good game, good games, well played, that was a good game",
  "GG|gg|ggwp|GG war spannend|gutes Spiel, wirklich|gg go next|gg {opp}|Respekt an beide|noch eins!|Revanche?",
  "GG|gg|ggwp|GG that was close|good game fr|gg go next|gg {opp}|respect to both|one more!|rematch?", { k: 1.3 });
X("quickchat", "funny", "der schreibt what a save, der spammt, quick chat, toxisch, der ist toxisch, so toxisch, warum schreibt der, der ist so unfreundlich", "hes spamming, he is spamming, quick chat, toxic, hes toxic, so toxic, why is he typing, what a save spam",
  "What a save!|What a save!|Wow!|Calculated.|mute und weiter|Tore sind die beste Antwort|der hat einen schlechten Tag|toxisch weil hart erwischt|schick ihm ein Herz|schreib gg und lächle",
  "What a save!|What a save!|Wow!|Calculated.|mute and move on|goals are the best answer|he's having a bad day|toxic because it stung|send him a heart|type gg and smile");
X("clip", "hype", "clip, clip das, clippt das, clippt mal, macht einen clip, das war ein clip, clip it, hat das jemand geclippt, geclippt", "clip, clip it, clip that, somebody clip that, did anyone clip that, clipped, thats a clip",
  "GECLIPPT|hab's!|Clip ist raus|zu spät auf den Knopf gedrückt 😭|drei Leute haben's geclippt|geht viral|Titel?? |ab damit auf BoosTok|ich hab geklatscht statt geclippt|Mods haben alles",
  "CLIPPED|got it!|clip is out|pressed the button too late 😭|three people clipped it|going viral|title??|straight to BoosTok|i clapped instead of clipping|mods have everything", { k: 1.5 });
X("replay", "good", "zeig nochmal, schau dir das an, schaut euch das an, wiederholung, replay, zeitlupe, nochmal anschauen", "look at that, look at this, replay, watch the replay, slow motion, show that again, one more look",
  "nochmal nochmal|in Zeitlupe noch schöner|genau DA|stopp, zurück|Analyse mit Professor {name}|von hinten sieht es noch besser aus|ich seh's und glaub's trotzdem nicht|Kreis um den Ball malen",
  "again again|even prettier in slow motion|right THERE|stop, go back|analysis with professor {name}|even better from behind|i see it and still don't believe it|draw a circle around the ball");
X("car", "good", "mein auto, das auto, octane, fennec, dominus, welches auto, neues auto, decal, lackierung, mein decal, felgen, räder", "my car, the car, octane, fennec, dominus, which car, new car, decal, my decal, paint, wheels, rims",
  "{word} ist die beste Wahl|{word}?? mutig|das Auto sieht teuer aus|Preset-Code bitte|Hitbox-Diskussion in 3, 2, 1|schönstes Auto auf dem Platz|poliert|Octane-Fans versammelt euch|Fennec Meta|die Felgen allein machen 10 MMR|sauberer als mein echtes Auto",
  "{word} is the best pick|{word}?? brave|that car looks expensive|preset code please|hitbox debate in 3, 2, 1|prettiest car on the pitch|polished|octane fans assemble|fennec meta|the wheels alone are 10 mmr|cleaner than my real car");
X("item", "hype", "drop, kiste, kiste öffnen, black market, exotic, item shop, shop, boost punkte, boostpoints, titanium white, alpha boost", "drop, crate, open a crate, open the crate, black market, exotic, item shop, shop, boost points, titanium white, alpha boost",
  "ÖFFNEN|bitte ein Black Market|es wird ein Blau, ich spür's|{word}!!|Geldbeutel weint|die Kiste hört dich|alle Daumen drücken|ich krieg immer Antennen|einmal pusten bringt Glück|verkauf's nicht!!",
  "OPEN IT|black market please|it'll be a blue i can feel it|{word}!!|the wallet is crying|the crate hears you|everyone cross fingers|i always get toppers|blow on it for luck|don't sell it!!", { k: 1.3 });
X("music", "good", "musik, das lied, welches lied, geiles lied, song, dieser song, musik an, musik aus, lauter machen, playlist", "music, this song, what song, great song, turn it up, turn the music, playlist, this is my song, banger song",
  "Songname??|Sandstorm|das Lied ist ein Hit|lauter!!|DMCA schläft nie|ich tanze|Playlist-Link bitte|passt perfekt zum Spiel|meine Katze mag's auch|DJ {name}",
  "song name??|darude sandstorm|this one slaps|louder!!|DMCA never sleeps|i'm dancing|playlist link please|fits the game perfectly|my cat likes it too|DJ {name}");

// ---------------------------------------------------------------- life beside the game

X("hungry", "funny", "ich hab hunger, ich habe hunger, hunger, ich muss was essen, essen, ich esse, was soll ich essen, abendessen, mittagessen, frühstück, snack, kochen", "im hungry, i am hungry, hungry, i need food, food, eating, what should i eat, dinner, lunch, breakfast, snack, cooking",
  "PIZZA|iss was!!|Döner, immer Döner|ich hab jetzt auch Hunger, danke|kein leerer Magen, kein leerer Boost|Pasta mit alles|was gibt's bei euch Chat?|erst Sieg dann Essen|Mukbang-Stream wann|Banane geht immer|Nudeln um 3 Uhr nachts|sag {mate} er soll liefern",
  "PIZZA|eat something!!|kebab, always kebab|now i'm hungry too, thanks|no empty stomach, no empty boost|pasta with everything|what's everyone having?|win first then eat|mukbang stream when|a banana always works|noodles at 3 am|tell {mate} to deliver", { k: 1.4 });
X("pizza", "funny", "pizza, döner, kebab, burger, pommes, nudeln, pasta, sushi, schokolade, chips, eis, kuchen", "pizza, kebab, burger, fries, noodles, pasta, sushi, chocolate, chips, ice cream, cake, tacos",
  "{word}!!|{word} ja|ich nehm auch {word}|mit oder ohne Ananas|hast du {word} gesagt|jetzt will ich {word}|{word}-Stream|{word} > Schlaf|teilen??|Bestellung raus|{word} buff incoming",
  "{word}!!|{word} yes|i'll have {word} too|pineapple or no pineapple|did you say {word}|now i want {word}|{word} stream|{word} > sleep|sharing??|ordered|{word} buff incoming", { k: 1.4, troll: ["mit Ananas", "with pineapple"] });
X("drink", "good", "ich hab durst, durst, trinken, ich trinke, wasser, kaffee, energy, cola, tee, bier, was trinken", "im thirsty, thirsty, drink, drinking, water, coffee, energy drink, coke, tea, beer, need a drink",
  "HYDRATE|trinken nicht vergessen Chat|{word}? gute Wahl|alle trinken jetzt einen Schluck|Prost|*schlürf*|Wasser ist Meta|ich trink mit|Kaffee um die Zeit??|der Streamer trinkt, wir trinken",
  "HYDRATE|chat drink some water|{word}? good choice|everyone take a sip now|cheers|*slurp*|water is meta|drinking with you|coffee at this hour??|streamer sips, we sip");
X("toilet", "funny", "ich muss aufs klo, klo, toilette, ich muss pinkeln, ich muss mal, pipi", "i need to pee, toilet, bathroom, i have to go to the bathroom, i need the bathroom, pee break",
  "zu viel Information|lauf!!|Hände waschen!!|{word} Pause, historisch|halt durch noch 2 Minuten|Mikro aus bitte|das Match wartet nicht|Rekord: 40 Sekunden|Boost holen auf dem Weg",
  "too much information|RUN|wash your hands!!|historic {word} break|hold it two more minutes|mute the mic please|the match won't wait|record: 40 seconds|grab boost on the way");
X("family", "funny", "mama, meine mutter, mama ruft, mama ruft mich, meine mutter ruft, papa, mein vater, mein bruder, meine schwester, mein kleiner bruder, meine eltern, meine freundin, mein freund, meine frau, mein mann, oma", "mom, my mom, mom is calling, dad, my dad, my brother, my sister, my little brother, my parents, my girlfriend, my boyfriend, my wife, my husband, grandma",
  "grüss sie von uns!!|HALLO {word}|{word} for President|bring {word} in den Stream|{word} schaut heimlich zu|Zimmer aufgeräumt?|{word} hat bestimmt mehr Boost|man kann ein Online-Spiel nicht pausieren!!|Familie zuerst|wir sagen nichts",
  "say hi from us!!|HELLO {word}|{word} for president|bring {word} on stream|{word} is secretly watching|did you clean your room|{word} probably has more boost|you can't pause an online game!!|family first|we won't tell", { k: 1.4 });
X("pet", "good", "meine katze, die katze, katze, mein hund, der hund, hund, kater, haustier, vogel", "my cat, the cat, cat, my dog, the dog, dog, kitten, puppy, my pet",
  "ZEIG|{word}-Kamera JETZT|{word}!!! 😍|wie heisst das Tier|Bild oder es ist nie passiert|streichel für mich mit|der wahre Star|ab jetzt nur noch {word}-Stream|kann es Rocket League|Subs für {word}",
  "SHOW|{word} cam NOW|{word}!!! 😍|what's the name|pic or it didn't happen|pet it for me|the real star|this is a {word} stream now|can it play rocket league|subs for {word}", { k: 1.6 });
X("school", "sad", "schule, hausaufgaben, prüfung, klausur, uni, lernen, ich muss lernen, lehrer, morgen schule, ferien", "school, homework, exam, test tomorrow, university, college, studying, i need to study, teacher, class tomorrow, holidays, vacation",
  "nicht das Wort|{word} 🤢|ich hab morgen Mathe, hilf|lern ruhig, wir warten|Rocket League ist auch Physik|Ferien wann|mein Lehrer schaut zu|Hausaufgaben nach dem Match|Schulabbrecher-Grindset (nein, bleibt in der Schule)|viel Glück bei der Prüfung!!",
  "not that word|{word} 🤢|got maths tomorrow help|go study, we'll wait|rocket league is physics too|holidays when|my teacher is watching|homework after the match|stay in school kids|good luck with it!!");
X("work", "sad", "arbeit, arbeiten, ich muss arbeiten, mein chef, büro, morgen arbeiten, feierabend, wochenende, montag, freitag", "work, i have to work, my boss, office, job, work tomorrow, weekend, monday, friday, day off",
  "wir sind auf der Arbeit gerade 🤫|{word}, das böse Wort|ich schau im Meeting|Feierabend!!|kündige und streame|mein Chef denkt ich tippe Mails|Montag sollte verboten sein|endlich Wochenende|Miete zahlt sich nicht mit Demos",
  "we're at work right now 🤫|{word}, the evil word|watching in a meeting|off the clock!!|quit and stream|my boss thinks i'm typing emails|mondays should be illegal|finally weekend|demos don't pay rent");
X("weather", "good", "wetter, es regnet, regen, es ist heiss, so heiss hier, mir ist heiss, mir ist kalt, kalt, schnee, es schneit, sonne, gewitter, sommer, winter", "weather, its raining, rain, its hot, so hot in here, im hot, im cold, its cold, freezing, snow, its snowing, sunny, thunderstorm, summer, winter",
  "bei mir auch|perfektes Zock-Wetter|der PC heizt|draussen? was ist das|Fenster auf|hier 5 Grad, tausch|{word}, sagt der Wetterfrosch|Stream-Wetter ist immer|Grafik da draussen ist krass, Gameplay naja|Pulli an",
  "same here|perfect gaming weather|the PC is a heater|outside? what's that|open a window|5 degrees here, swap|{word}, says the weatherman|it's always stream weather|graphics out there are great, gameplay meh|put a hoodie on");
X("late", "funny", "wie spät ist es, so spät, es ist spät, schon so spät, uhrzeit, mitternacht, drei uhr", "what time is it, its late, it is late, so late, its so late, midnight, three am",
  "zu spät|Zeit für noch eins|Schlaf ist für die mit 0:7|die Vögel singen schon|spät ist relativ|mein Wecker klingelt in 4 Stunden|die Uhr ist Fake News|früh ist es, nicht spät|egal ist spät",
  "too late|time for one more|sleep is for people down 0:7|the birds are singing|late is relative|my alarm rings in 4 hours|the clock is fake news|it's early, not late|it's whatever o'clock");
X("birthday", "hype", "geburtstag, ich hab geburtstag, alles gute, happy birthday, herzlichen glückwunsch, glückwunsch", "birthday, its my birthday, happy birthday, congratulations, congrats",
  "ALLES GUTE!!! 🎂|🎂🎂🎂|wie alt??|Geschenk: ein Sieg bitte|singt jemand|Glückwunsch!!|Kuchen für alle|heute verliert man nicht|🎉🎉|für immer 17",
  "HAPPY BIRTHDAY!!! 🎂|🎂🎂🎂|how old??|present: one win please|someone sing|congrats!!|cake for everyone|you can't lose today|🎉🎉|forever 17", { k: 1.7 });
X("newyear", "hype", "frohes neues, frohes neues jahr, silvester, neujahr, guten rutsch, weihnachten, frohe weihnachten, ostern, halloween", "happy new year, new year, new years eve, christmas, merry christmas, easter, halloween",
  "{word}!! 🎉|frohes Neues Chat!|Vorsatz: mehr treffen|euch auch 💜|Vorsatz: weniger Tilt (hält bis zum Kickoff)|🎆🎆|das wird unser Jahr|Geschenke??|mit euch am liebsten",
  "{word}!! 🎉|happy new year chat!|resolution: hit more balls|you too 💜|resolution: less tilt (lasts until kickoff)|🎆🎆|this is our year|presents??|best place to be", { k: 1.6 });
X("sick", "sad", "ich bin krank, krank, erkältet, kopfschmerzen, mein kopf, husten, sorry für den husten, meine stimme, hatschi", "im sick, i am sick, sick, i have a cold, headache, my head hurts, my voice, cough, sorry for the cough, sneeze",
  "gute Besserung 💜|Tee!!|Gesundheit|schon dich bitte|krank und trotzdem live, Respekt|Suppe ist Meta|geh ins Bett danach|ich bin auch krank, high five auf Abstand|die Stimme klingt trotzdem gut",
  "get well soon 💜|TEA|bless you|take care please|sick and still live, respect|soup is meta|go to bed after|i'm sick too, high five from a distance|voice still sounds good", { k: 1.3 });
X("happy", "good", "ich bin glücklich, ich freue mich, ich freu mich, bin so froh, das macht spass, macht spass, das macht so spass, bester tag, guter tag", "im happy, i am happy, so happy, this is fun, so much fun, having fun, best day, good day, i love this game, i love it",
  "man hört's 💜|deine Laune steckt an|so muss es sein|Gute-Laune-Stream|genau dafür spielt man|ich grinse mit|Spass-Meter voll|bester Abend der Woche|bleib so",
  "we can hear it 💜|your mood is contagious|that's how it should be|good vibes stream|that's why we play|i'm grinning too|fun meter full|best evening of the week|stay like that", { k: 1.2 });
X("sad", "good", "ich bin traurig, traurig, schlechter tag, scheiss tag, mir gehts nicht gut, mir geht es nicht gut, ich bin genervt, genervt, ich bin fertig", "im sad, i am sad, bad day, im not feeling well, im not okay, rough day, im annoyed, annoyed, feeling down",
  "Kopf hoch, wir sind da 💜|drück dich|morgen wird besser|erzähl wenn du magst|du musst nicht streamen wenn's nicht geht|💜💜💜|wir bleiben bei dir|kein Druck heute|Gruppenumarmung|ein Match nach dem anderen",
  "head up, we're here 💜|hugs|tomorrow will be better|tell us if you want|you don't have to stream if it's too much|💜💜💜|we're staying|no pressure today|group hug|one match at a time", { k: 1.4 });
X("dark", "good", "ich bring mich um, ich will nicht mehr leben, ich will sterben, bring mich um", "kill myself, i want to die, i dont want to live, kill me",
  "hey, alles ok bei dir? 💜|sag sowas nicht, wir mögen dich|falls das ernst ist: rede mit jemandem, bitte|es ist nur ein Spiel, du bist wichtiger|mach kurz Pause, wir warten 💜|wenn's dir wirklich mies geht, ruf jemanden an der dir guttut",
  "hey, are you ok? 💜|don't say that, we like you|if that's serious: please talk to someone|it's just a game, you matter more|take a short break, we'll wait 💜|if you really feel bad, call someone you trust", { k: 1.3 });
X("money", "funny", "geld, ich bin reich, ich bin arm, pleite, ich bin pleite, teuer, zu teuer, kohle, gehalt, millionär, million, kaufen", "money, im rich, im poor, broke, im broke, expensive, too expensive, salary, millionaire, million, buy it",
  "leih mir was|Yacht wann|mein Konto lacht mit|pleite aber mit Stil|kauf es!!|kauf es nicht!!|{word}, das einzige was fehlt|Sponsoren hört zu|Steuern nicht vergessen|wir teilen durch den Chat, ok?",
  "lend me some|yacht when|my bank account laughs along|broke but stylish|buy it!!|don't buy it!!|{word}, the only thing missing|sponsors listen up|don't forget taxes|we split it with chat, ok?");
X("setup", "good", "tastatur, mein controller, controller, headset, mikrofon, mikro, bildschirm, monitor, mein pc, stuhl, kamera, sens, kameraeinstellungen, einstellungen, deadzone", "keyboard, my controller, controller, headset, microphone, mic, screen, monitor, my pc, chair, camera, sensitivity, camera settings, settings, deadzone",
  "Settings bitte!!|{word} Marke?|stick drift?|das {word} ist schuld, klar|FOV auf 110 oder gar nicht|meiner hat schon ein Loch|neue {word}, neues ich|zeig dein Setup|ich spiel mit Lenkrad|bei mir liegt es am {word}",
  "settings please!!|what brand of {word}|stick drift?|blame the {word}, sure|FOV 110 or nothing|mine already has a hole|new {word} new me|show the setup|i play with a wheel|for me it's the {word} too", { troll: ["das {word} ist nicht das Problem", "the {word} is not the problem"] });
X("mic", "good", "hört ihr mich, könnt ihr mich hören, hört man mich, ist das mikro an, bin ich zu leise, bin ich zu laut, ist der ton gut, sieht man mich, seht ihr das", "can you hear me, can you guys hear me, do you hear me, is my mic on, am i too quiet, am i too loud, is the sound good, can you see this",
  "laut und deutlich|ja!|hören dich|nein (Spass)|etwas lauter bitte|perfekt so|wer spricht da|klar wie Kristall|1 im Chat wenn ihr ihn hört|1|1|1111|kommt an",
  "loud and clear|yes!|we hear you|no (kidding)|a bit louder please|perfect like this|who's speaking|crystal clear|1 in chat if you hear him|1|1|1111|coming through", { k: 1.8 });
X("anyone", "good", "ist da jemand, ist jemand da, seid ihr noch da, lebt ihr noch, der chat ist so ruhig, warum ist der chat so ruhig, chat ist tot, schreibt mal was, chat lebst du", "is anyone there, anybody there, anyone here, are you still there, you guys alive, chat is so quiet, why is chat so quiet, chat is dead, say something, chat are you alive",
  "hier!|ja, essen nur|🙋|wir lauschen|bin da, tippen ist anstrengend|lebendig, knapp|wir haben gespannt zugehört|sorry war Popcorn holen|anwesend|Chat aufwachen!!|wir warten auf ein Tor",
  "here!|yes, just eating|🙋|we're listening|here, typing is hard|alive, barely|we were listening|sorry was getting popcorn|present|chat WAKE UP|waiting for a goal", { k: 2 });
X("viewers", "good", "so viele zuschauer, wie viele zuschauer, zuschauer, so viele leute, viewer, wir sind so viele, wow so viele", "so many viewers, how many viewers, viewers, so many people, so many of you, viewer count",
  "volle Hütte|{name} wird gross|ich war hier als wir 3 waren|Standing room only|ich hab alle Cousins eingeladen|Mama, wir sind im Fernsehen|verdient|und alle schauen DICH|kein Druck haha",
  "full house|{name} is getting big|i was here when we were 3|standing room only|invited all my cousins|mom we're on tv|deserved|and they're all watching YOU|no pressure haha", { k: 1.4 });
X("oldtimes", "good", "damals, früher, früher war alles besser, erinnert ihr euch, wisst ihr noch, die alten zeiten", "back then, back in the day, remember when, do you remember, the old days, good old days",
  "damals mit Kisten|früher war mehr Boost|Opa erzählt vom Krieg|ich war dabei|gute Zeiten|damals waren Aerials noch Magie|Season 1 Veteranen melden|erzähl die Geschichte|💜 Nostalgie",
  "back when crates existed|there was more boost back then|grandpa story time|i was there|good times|when aerials were magic|season 1 veterans report in|tell the story|💜 nostalgia");
X("story", "good", "ich muss euch was erzählen, story time, storytime, ich erzähl euch was, wisst ihr was, ratet mal, stellt euch vor", "let me tell you, story time, storytime, guess what, you know what, i have to tell you, you wont believe this",
  "STORYTIME|setzt euch alle|wir hören 👂|erzähl!!|Popcorn|alle ruhig jetzt|ich rate: du hast verloren|lang oder kurz|bitte mit Happy End|Lagerfeuer-Modus",
  "STORYTIME|everybody sit down|we're listening 👂|tell us!!|popcorn|quiet everyone|my guess: you lost|long or short version|happy ending please|campfire mode", { k: 1.5 });
X("joke", "funny", "witz, ich erzähl einen witz, kennt ihr den, spass, war nur spass, nur spass, haha, hahaha, lol, lustig, ich lach mich tot, ich kann nicht mehr vor lachen", "joke, let me tell you a joke, just kidding, kidding, haha, hahaha, lol, funny, thats funny, so funny, im dying",
  "😂😂|ok der war gut|bleib beim Rocket League|hab gelacht, leider|Papa-Witz-Alarm|sein Lachen 😂|ansteckend|der ganze Chat grinst|ba dum tss|erzähl noch einen",
  "😂😂|ok that was good|stick to rocket league|i laughed, unfortunately|dad joke alert|his laugh 😂|contagious|whole chat is grinning|ba dum tss|tell another one", { k: 1.4, troll: ["wo war der Witz", "where was the joke"] });
X("bro", "funny", "digga, digger, bruder, bro, alter, junge, mann ey, ey, alter schwede, brudi, diggi", "bro, bruh, dude, man, my guy, brother, homie, buddy",
  "{word}...|{word}!!|{word} 😭|er hat {word} gesagt|{word}-Zähler: +1|ja {word}?|was los {word}|genau {word}|{word} moment|sag's {word}|ja bitte?|sag an|was gibt's|er redet wie wir",
  "{word}...|{word}!!|{word} 😭|he said {word}|{word} counter: +1|yes {word}?|what's up {word}|exactly {word}|{word} moment|say it {word}|yes please?|go on|what's up|he talks like us", { k: 0.7 });
X("wtf", "funny", "hä, was, was zum, wie bitte, wie, bitte was, warum, wieso, ich versteh das nicht, ich verstehe das nicht, häää, keine ahnung", "huh, what, what the, excuse me, why, i dont understand, i dont get it, how come, no idea, wait what",
  "gute Frage|hä|keiner weiss es|das fragen wir uns auch|physikalisch schwierig|frag den Mod|Wissenschaftler sind ratlos|gleicher Gedanke|???|ich hab auch nichts verstanden",
  "good question|huh|nobody knows|we're wondering too|physically difficult|ask the mod|scientists are baffled|same thought|???|didn't get it either", { k: 0.6 });
X("yes", "good", "ja, jo, jap, genau, stimmt, richtig, klar, natürlich, auf jeden fall, safe", "yep, yup, exactly, true, right, of course, definitely, for sure, absolutely, facts",
  "ja|genau|wahr|sag ich doch|💯|Fakten|unterschrieben|korrekt|so ist es", "yep|exactly|true|that's what i'm saying|💯|facts|signed|correct|it is what it is", { k: 0.35 });
X("wait", "tense", "warte, wartet, stopp, stop, halt, moment, moment mal, warte mal", "wait, wait wait, stop, hold up, hang on, wait a minute",
  "wir warten|?|was ist passiert|stopp, Hammerzeit|ich halt die Luft an|er hat was gesehen 👀|alle einfrieren|warten ist mein Hobby", "waiting|?|what happened|stop, hammer time|holding my breath|he saw something 👀|everybody freeze|waiting is my hobby", { k: 0.6 });
X("ideas", "good", "ich hab eine idee, ich habe eine idee, idee, ich hab einen plan, plan, taktik, strategie, mein plan", "i have an idea, idea, i have a plan, the plan, tactic, tactics, strategy, my plan, big brain",
  "oh oh|der Plan!!|big brain time 🧠|ich hab Angst|Plan A bis Z|erklär's uns|das letzte Mal ging's schief|Taktiktafel raus|Genie oder Wahnsinn|wir vertrauen dir (blind)",
  "uh oh|THE PLAN|big brain time 🧠|i'm scared|plan A through Z|explain it to us|last time that went wrong|whiteboard out|genius or madness|we trust you (blindly)", { k: 1.2 });
X("bet", "funny", "ich wette, wetten, ich schwöre, ich verspreche, versprochen, wette, ich schwörs euch", "i bet, wanna bet, i swear, i promise, promise, i swear to god, trust me, vertraut mir",
  "Wette angenommen|worum wetten wir|100 Subs|er hat's versprochen!!|notiert|Chat ist Zeuge|Finger gekreuzt? zeig die Hände|ich halte dagegen|trust me bro|schwör auf deinen Octane",
  "bet accepted|what are we betting|100 subs|he PROMISED|noted|chat is witness|fingers crossed? show your hands|i bet against|trust me bro|swear on your octane");
X("sing", "hype", "la la la, lalala, sing, ich singe, singen, summen", "la la la, lalala, singing, i sing, let me sing, sing",
  "KONZERT|DSDS wann|er singt!!|Autotune an|Ticket gekauft|Ohren: gesegnet|Zugabe|bleib beim Tor schiessen|Album droppt Freitag",
  "CONCERT|sign him|he SINGS|autotune on|bought a ticket|ears: blessed|encore|stick to scoring goals|album drops friday", { k: 1.6 });
X("otherstream", "good", "raid, wen raiden wir, raiden, andere streamer, collab, zusammen streamen", "raid, who do we raid, lets raid, other streamers, collab, stream together",
  "RAID|raidet jemand Kleines 💜|Raid-Nachricht bereit|wir kommen in Scharen|alle mit!!|{word}!!|wer ist noch live?|Collab wann|hinterlasst nur Liebe",
  "RAID|raid someone small 💜|raid message ready|we come in numbers|everyone follow!!|{word}!!|who's live?|collab when|leave only love", { k: 1.4 });
X("football", "good", "fussball, messi, ronaldo, bundesliga, champions league, basketball, sport, formel eins", "football, soccer, messi, ronaldo, premier league, champions league, basketball, nba, sports, formula one",
  "{word}? hier gibt's Autos|Fussball aber mit Turbo|{word} hätte den auch verschossen|Rocket League > {word}|mein Team hat gestern verloren, nicht drüber reden|{word} ist nur RL ohne Boost",
  "{word}? we have cars here|football but turbo|{word} would've missed that too|rocket league > {word}|my team lost yesterday let's not talk|{word} is just RL without boost");
X("othergame", "funny", "fortnite, minecraft, valorant, counter strike, call of duty, fifa, gta, league of legends, roblox, anderes spiel", "fortnite, minecraft, valorant, counter strike, call of duty, fifa, gta, league of legends, roblox, another game",
  "{word}?? hier??|verräter 😤|{word}-Stream wann|nein bleib bei den Autos|ich bin für {word}|ich bin gegen {word}|Chat: 1 für {word}, 2 für RL|2|2|1 (sorry)|{word} hat keine Flip Resets",
  "{word}?? here??|traitor 😤|{word} stream when|no stay with the cars|i'm for {word}|i'm against {word}|chat: 1 for {word}, 2 for RL|2|2|1 (sorry)|{word} has no flip resets", { k: 1.3 });
X("pros", "hype", "zen, vatira, monkey moon, jstn, squishy, squishymuffinz, firstkiller, daniel, atomic, beastmode, alpha fifty four, kaydop, turbopolsa, garrett", "zen, vatira, monkey moon, jstn, squishy, squishymuffinz, firstkiller, daniel, atomic, beastmode, alpha fifty four, kaydop, turbopolsa, garrett g",
  "{word} erwähnt!!|{word} schaut bestimmt zu|du > {word}|{word} hätte gepasst|{word} im Chat wann|gleiches Kaliber|{word} und du im selben Team, stell dir vor|{word} hat auch mal klein angefangen",
  "{word} mentioned!!|{word} is probably watching|you > {word}|{word} would've passed|{word} in chat when|same calibre|{word} and you on one team, imagine|{word} started small too", { k: 1.4 });
X("pressure", "tense", "druck, unter druck, kein druck, jetzt oder nie, alles oder nichts, entscheidendes spiel, das ist wichtig, wichtiges spiel, muss sitzen", "pressure, under pressure, no pressure, now or never, all or nothing, this is important, big game, must win, win or go home",
  "jetzt oder nie|Druck macht Diamanten|{name} liebt solche Spiele|ich spür den Druck durchs Kabel|grosse Spieler, grosse Spiele|kein Druck aber ALLES hängt davon ab|Bühne frei",
  "now or never|pressure makes diamonds|{name} loves these|feeling the pressure through the cable|big players big games|no pressure but EVERYTHING depends on it|the stage is yours", { k: 1.3 });
X("defend", "tense", "raus da, klär den ball, klären, weg damit, weg den ball, hau ihn weg, raus damit", "clear it, clear the ball, get it out, get rid of it, get out, boom it, away with it",
  "WEG DAMIT|raus raus raus|irgendwohin!!|Hauptsache weg|klären ist auch Kunst|mein Stuhl hat keine Kante mehr|puh oder oje, gleich wissen wir's",
  "GET IT OUT|out out out|ANYWHERE|just away|clearing is an art|edge of my seat is gone|phew or oh no, we'll know in a second");

// ---------------------------------------------------------------- what needs more than a topic

const P = (/** @type {string} */ de, /** @type {string} */ en) => ({ de: cut(de), en: cut(en) });

/** answers by the kind of question; the recognition knows no question mark, so the words decide (talk.js) */
const QUESTION = {
  yesno: P("ja|nein|auf jeden Fall|niemals|50/50|kommt drauf an|frag den Mod|safe|eher nicht|ich sag ja|mein Horoskop sagt ja|Münze geworfen: nein|klar|1|2|vielleicht? vielleicht nicht", "yes|no|definitely|never|50/50|depends|ask the mod|for sure|rather not|i say yes|my horoscope says yes|flipped a coin: no|obviously|1|2|maybe? maybe not"),
  open: P("gute Frage|das weiss nur der Mod|42|google es live|ich hab gerade nachgedacht. nein, keine Ahnung|Chat, jemand schlau hier?|die Antwort ist immer Boost|steht in den Patchnotes|ich frag meinen Bruder|wenn ich das wüsste wär ich SSL", "good question|only the mod knows|42|google it live|i thought about it. no idea|chat, anyone smart here?|the answer is always boost|it's in the patch notes|i'll ask my brother|if i knew that i'd be SSL"),
  who: P("{mate}|der Mod|ich nicht|immer die anderen|{foe} vermutlich|du|der mit dem blauen Auto|frag die Kamera", "{mate}|the mod|not me|always the others|{foe} probably|you|the one in the blue car|ask the camera"),
  when: P("bald™|gestern|nach dem nächsten Sieg|in 5 Minuten|wenn die Rotation stimmt|Dienstag|nie|jetzt!!", "soon™|yesterday|after the next win|in 5 minutes|when the rotation is right|tuesday|never|NOW"),
  choice: P("{a}|{b}|{a}!!|{b} natürlich|{a} und keine Diskussion|{b}, aber nur heute|beides|weder noch|{a} > {b}|Umfrage bitte|1 = {a}, 2 = {b}|1|2", "{a}|{b}|{a}!!|{b} obviously|{a}, no debate|{b}, but only today|both|neither|{a} > {b}|poll please|1 = {a}, 2 = {b}|1|2"),
};

/** a word nobody wrote a topic for is picked out all the same */
const ECHO = P("{word}?|hat er {word} gesagt|{word} 😂|\"{word}\" - {name}|{word}, notiert|mehr {word} bitte|ich hab nur {word} verstanden|{word} kommt aufs T-Shirt|warte, {word}??|{word}!!|Chat, was heisst {word}|Kontext zu {word} bitte",
  "{word}?|did he say {word}|{word} 😂|\"{word}\" - {name}|{word}, noted|more {word} please|i only understood {word}|{word} goes on the t-shirt|wait, {word}??|{word}!!|chat what does {word} mean|context on {word} please");
const LISTEN = P("wahr|so redet ein Champion|er redet, ich nicke|Podcast-Modus|ich könnte stundenlang zuhören|stimmt eigentlich|weiter, wir hören zu|weise Worte|die Stimme beruhigt|ok Chef|gut gesagt|ich schreib mit",
  "true|words of a champion|he talks, i nod|podcast mode|could listen for hours|he's right you know|go on, we're listening|wise words|that voice is calming|ok boss|well said|taking notes");
const LOUD = P("MEINE OHREN|er SCHREIT|Kopfhörer: kaputt|die Nachbarn haben's auch gehört|Lautstärke auf 3 gestellt|mein Hund ist weggelaufen|SO VIEL ENERGIE|Mikro lebt noch?|ok ich bin wach|lauter geht nicht. oder?|RIP Headset",
  "MY EARS|he's SCREAMING|headphones: gone|the neighbours heard it too|turned my volume to 3|my dog ran away|SO MUCH ENERGY|is the mic ok?|ok i'm awake|can't get louder. can it?|RIP headset");
const QUIET = P("er ist so still heute|Mikro an?|alles ok {name}?|sag mal was|ist das jetzt ASMR|er ist im Tunnel|1 wenn du uns noch magst|konzentriert oder eingeschlafen|{name}? hallo?|ich vermisse die Stimme|Stummfilm-Stream",
  "he's so quiet today|mic on?|you ok {name}?|say something|is this ASMR now|he's in the zone|1 if you still like us|focused or asleep|{name}? hello?|i miss the voice|silent movie stream");
/** the same topic for the third, fifth, tenth ... time */
const COUNT = P("{word}-Zähler: {n}|das {n}. Mal \"{word}\" heute|er hat {word} schon {n} Mal gesagt|Trinkspiel bei jedem {word}|{word} x{n}|Bingo: {word}|wir zählen mit: {n}", "{word} counter: {n}|\"{word}\" number {n} today|he said {word} {n} times already|sip for every {word}|{word} x{n}|bingo: {word}|we're counting: {n}");
/** he said somebody's name in the chat */
const NAMED = P("ER HAT MEINEN NAMEN GESAGT|ich??|ja Chef?|das ist mein Name!!|ich bin berühmt|Mama er hat mich gegrüsst|anwesend!|was hab ich getan|💜|ich rahm mir das ein", "HE SAID MY NAME|me??|yes boss?|that's my name!!|i'm famous|mom he said hi to me|present!|what did i do|💜|framing this");
const JEALOUS = P("und ich??|sag meinen auch|unfair, ich bin seit Tag 1 hier|Liebling erkannt|jetzt will jeder", "what about me??|say mine too|unfair, i've been here since day 1|teacher's pet|now everyone wants one");

/** he said the name of somebody in the match */
const PLAYER = P("{who} hört dir zu 👀|{who} hat einen Namen gemacht|merk dir {who}|{who}!!|was ist mit {who}|{who} hat das gehört|{who} im Fokus|ich folge {who} auch|{who} > {foe}|sag das {who} ins Gesicht (nett)", "{who} is listening 👀|{who} made a name for himself|remember {who}|{who}!!|what about {who}|{who} heard that|eyes on {who}|i follow {who} too|{who} > {foe}|say that to {who} (nicely)");

/** what was promised, and what became of it. {n} minutes ago */
const PROMISE = {
  score: { kept: P("ER HAT'S GESAGT|angesagt und gemacht|er hat es WIRKLICH angekündigt|Prophet|\"pass auf\" hat er gesagt|Clip mit Ton bitte!!|geredet, geliefert", "HE CALLED IT|called it and did it|he ACTUALLY announced that|prophet|\"watch this\" he said|clip WITH sound please|talked it, walked it"), broken: P("\"pass auf\" hat er gesagt 💀|wir haben aufgepasst. da war nichts.|die Ansage ist abgelaufen|erst reden, dann verfehlen|Plan geändert, ja?", "\"watch this\" he said 💀|we watched. nothing happened.|that announcement has expired|talk first, miss later|change of plans, yes?") },
  win: { kept: P("er hat gesagt wir gewinnen. WIR HABEN GEWONNEN.|Wort gehalten|er wusste es|ab jetzt glaub ich dir alles|versprochen ist versprochen 💜|der Mann lügt nicht", "he said we win. WE WON.|kept his word|he knew|i believe everything you say now|a promise is a promise 💜|the man doesn't lie"), broken: P("\"wir gewinnen das\" 🥲|der Clip mit dem Versprechen tut weh|naja, war nett gemeint|Wahrsager: Bronze|hat jemand den Screenshot 📸", "\"we win this\" 🥲|the clip of that promise hurts|well, he meant well|fortune teller rank: bronze|who had the screenshot 📸") },
  doubt: { kept: P("er hatte aufgegeben, wir nicht!!|\"das verlieren wir\" 🤡 ich lieb's|nie wieder zweifeln|entschuldige dich beim Chat|Comeback gegen die eigene Laune", "he gave up, WE didn't!!|\"we're losing this\" 🤡 love it|never doubt again|apologize to chat|comeback against his own mood"), broken: P("er hat's kommen sehen|leider richtig getippt|nächstes Mal glauben wir gleich alle", "he saw it coming|sadly right|next time we all believe from the start") },
  easy: { kept: P("ok war wirklich easy|ez wie angesagt|der Fluch hat Urlaub", "ok it really was easy|ez as advertised|the curse is on vacation"), broken: P("\"easy\" hat er gesagt 😭|DER FLUCH|nie wieder das E-Wort|easy war gelogen", "\"easy\" he said 😭|THE CURSE|never say the e word again|easy was a lie") },
  brag: { kept: P("er ist wirklich so gut|gross geredet, gross gespielt|Ego genehmigt ✅", "he really is that good|big talk, big game|ego approved ✅"), broken: P("\"ich bin der Beste\" 💀|Ego: Platzwunde|demütig in 5 Minuten, Rekord", "\"i'm the best\" 💀|ego: bruised|humbled in 5 minutes, record") },
  last: { kept: P("er hat wirklich aufgehört??", "he actually stopped??"), broken: P("LETZTES SPIEL HAT ER GESAGT|\"letztes Spiel\" Teil {n}|ich wusste es 😂|wir haben Beweise|noch ein letztes letztes|der Lügendetektor piept|Chat, wer hat drauf gewettet", "LAST GAME HE SAID|\"last game\" part {n}|i KNEW it 😂|we have proof|one last last one|the lie detector is beeping|chat who had money on that") },
};

/** the chat asks and waits for an answer out loud. yes / no: what it says to that; any: to everything else */
const ASKS = [];
const Q = (/** @type {string} */ de, /** @type {string} */ en, /** @type {any} */ yes, /** @type {any} */ no, /** @type {any} */ any) => ASKS.push({ q: { de, en }, yes, no, any });
const WOW = P("danke fürs Antworten!!|er hat geantwortet 😳|interessant|ok gut zu wissen|notiert|das hab ich mir gedacht|legende", "thanks for answering!!|he answered me 😳|interesting|ok good to know|noted|thought so|legend");
Q("@{name} wie geht's dir heute?", "@{name} how are you today?", P("freut mich 💜", "glad to hear 💜"), P("oh, Kopf hoch 💜", "oh, head up 💜"), P("danke dass du's sagst 💜|gut, dann los", "thanks for telling us 💜|good, let's go then"));
Q("@{name} hast du heute schon was gegessen?", "@{name} did you eat today?", P("brav|gut, Kraft für die Overtime", "good boy|good, energy for overtime"), P("GEH ESSEN|Mods, sperrt die Queue", "GO EAT|mods lock the queue"), P("das klingt lecker|ich komm vorbei", "sounds tasty|i'm coming over"));
Q("@{name} bist du nervös vor grossen Spielen?", "@{name} do you get nervous before big games?", P("menschlich, danke|würd man nicht merken", "human, thank you|couldn't tell"), P("eiskalt 🥶", "ice cold 🥶"), WOW);
Q("@{name} Octane oder Fennec?", "@{name} octane or fennec?", null, null, P("richtige Antwort|falsch aber ok|jetzt streitet der Chat, danke|entfolgt (Spass)", "correct|wrong but ok|now chat is fighting, thanks|unfollowed (kidding)"));
Q("@{name} schaffen wir heute einen Rang?", "@{name} are we ranking up today?", P("LETS GO|gespeichert", "LETS GO|saved"), P("ehrlich wenigstens", "honest at least"), WOW);
Q("@{name} liest du eigentlich alles hier?", "@{name} do you read all of this?", P("oh oh, ich lösche was", "uh oh, deleting something"), P("puh", "phew"), P("also ja|er liest mit 👀", "so yes|he's reading 👀"));
Q("@{name} wer ist der beste Spieler der Welt?", "@{name} who's the best player in the world?", null, null, P("stark|hätte dich gesagt|falsch, du|Diskussion eröffnet", "solid|would've said you|wrong, it's you|debate opened"));
Q("@{name} hast du Haustiere?", "@{name} do you have pets?", P("ZEIGEN!!|Name??", "SHOW US|name??"), P("Chat ist dein Haustier", "chat is your pet"), P("süss|Kamera drauf", "cute|cam please"));
Q("@{name} würdest du gegen den Chat 1v1 spielen?", "@{name} would you 1v1 chat?", P("ich melde mich freiwillig|er hat JA gesagt", "i volunteer|he said YES"), P("er hat Angst 😂", "he's scared 😂"), WOW);
Q("@{name} dein peinlichster Moment im Spiel?", "@{name} most embarrassing moment in the game?", null, null, P("😂😂|kenn ich|bitte als Clip|ich fühl mich besser jetzt", "😂😂|been there|clip please|i feel better now"));
Q("@{name} gewinnst du das nächste?", "@{name} are you winning the next one?", P("alle Punkte drauf|so muss das", "all my points on it|that's the spirit"), P("NEIN sagen ist verboten", "saying NO is illegal"), P("klang nach ja|nehme ich als ja", "sounded like a yes|taking that as a yes"));
Q("@{name} streamst du morgen auch?", "@{name} are you live tomorrow too?", P("Wecker gestellt", "alarm set"), P("und was mach ICH morgen", "and what do I do tomorrow"), WOW);
Q("@{name} wie lange spielst du schon?", "@{name} how long have you been playing?", null, null, P("so lang??|man sieht's|ich länger und bin Gold 🥲|Veteran", "that long??|it shows|me longer and i'm gold 🥲|veteran"));
Q("@{name} Controller oder Tastatur?", "@{name} controller or keyboard?", null, null, P("einzig richtige Wahl|respektiere ich|mein Beileid (Spass)", "the only right choice|i respect that|my condolences (kidding)"));
Q("@{name} magst du deine Mitspieler?", "@{name} do you like your teammates?", P("aww|{mate} weint gerade", "aww|{mate} is crying right now"), P("SKANDAL|das geht in die News", "SCANDAL|that's going in the news"), P("diplomatisch|zwischen den Zeilen 👀", "diplomatic|reading between the lines 👀"));
Q("@{name} Pizza mit Ananas, ja oder nein?", "@{name} pineapple on pizza, yes or no?", P("Mods bannt den Streamer|endlich ein Mann mit Geschmack", "mods ban the streamer|finally a man of taste"), P("korrekt|Respekt verdient", "correct|respect earned"), P("das war keine Antwort!!", "that was not an answer!!"));
Q("@{name} darf ich Mod werden?", "@{name} can i be a mod?", P("ICH BIN MOD|er hat ja gesagt, Zeugen!!", "I'M A MOD|he said yes, witnesses!!"), P("ok 😔|fair", "ok 😔|fair"), P("also vielleicht?", "so maybe?"));
Q("@{name} was machst du wenn du nicht spielst?", "@{name} what do you do when you're not playing?", null, null, P("es gibt ein Leben ohne RL??|klingt gut|also nichts 😂", "there's life outside RL??|sounds nice|so nothing 😂"));
Q("@{name} grüsst du meinen Bruder?", "@{name} can you say hi to my brother?", P("DANKE er rastet aus", "THANK YOU he's losing it"), P("ok mein Bruder weint", "ok my brother is crying"), P("DANKE!! 💜|er hat's gehört!!", "THANK YOU 💜|he heard it!!"));
Q("@{name} bist du müde?", "@{name} are you tired?", P("noch eins und dann ab ins Bett", "one more and then bed"), P("Maschine", "machine"), P("man hört's ein bisschen", "we can hear it a bit"));
Q("@{name} welches war dein schönstes Tor?", "@{name} what's your best goal ever?", null, null, P("davon will ich ein Bild|dann mach's nochmal|Gänsehaut", "i need a picture of that|do it again then|goosebumps"));
Q("@{name} wirst du mal Weltmeister?", "@{name} will you be world champion one day?", P("ICH WAR DABEI ALS ER ES SAGTE", "I WAS HERE WHEN HE SAID IT"), P("doch!!", "yes you will!!"), P("wir kaufen schon Tickets", "we're buying tickets already"));
Q("@{name} wie findest du den Chat, 1 bis 10?", "@{name} rate this chat, 1 to 10?", null, null, P("nur??|11 hätte gereicht|ehrlich, nehm ich", "only??|an 11 would've done|honest, i'll take it"));
Q("@{name} hörst du Musik beim Spielen?", "@{name} do you listen to music while playing?", P("Playlist!!", "playlist!!"), P("Psychopath|nur Motorgeräusche, stark", "psychopath|just engine noises, strong"), WOW);
Q("@{name} Sommer oder Winter?", "@{name} summer or winter?", null, null, P("gleich|falsch!!|Hauptsache drinnen", "same|wrong!!|as long as it's inside"));
Q("@{name} hattest du heute einen guten Tag?", "@{name} did you have a good day?", P("schön 💜", "love that 💜"), P("dann machen wir ihn jetzt besser", "then we'll make it better now"), P("danke fürs Erzählen", "thanks for sharing"));

/** the words that say yes and no when somebody asked */
const YES = { de: cut("ja, jo, jap, klar, natürlich, auf jeden fall, safe, sicher, na klar, gut, sehr gut, super, bestimmt, logisch, immer, mega", ","), en: cut("yes, yeah, yep, yup, sure, of course, definitely, for sure, absolutely, good, great, always, certainly, i do, i am", ",") };
const NO = { de: cut("nein, nö, ne, nee, niemals, nie, auf keinen fall, nicht wirklich, eher nicht, nicht so gut, schlecht, noch nicht, leider nicht", ","), en: cut("no, nope, nah, never, no way, not really, rather not, not so good, bad, not yet, unfortunately not, i dont", ",") };

/** what starts something real on the stream (only from Affiliate on, like the buttons) */
const DO = {
  poll: { de: cut("macht eine umfrage, mach eine umfrage, wir machen eine umfrage, umfrage im chat, startet eine umfrage, start eine umfrage", ","), en: cut("start a poll, make a poll, lets do a poll, run a poll, poll in chat", ",") },
  bet: { de: cut("macht eine wette, wette im chat, startet eine wette, wir machen eine wette, setzt eure punkte, setzt eure kanalpunkte", ","), en: cut("start a prediction, make a prediction, lets do a prediction, place your bets, bet your points, put your points", ",") },
};

/**
 * How words of the game sound to a recognition that does not know them: what it hears -> what was said. Tried with Windows' own
 * German recognition; what is in here never means something else in a sentence about the game.
 */
const HEARD = {
  de: { "jiji": "gg", "dschi dschi": "gg", "ji ji": "gg", "ließ kurz": "lets go", "liess kurz": "lets go", "lies kurz": "lets go", "lets goh": "lets go", "letts goh": "lets go", "wott a seif": "what a save", "watt a seif": "what a save", "wotte seif": "what a save", "danke für den service": "danke für den sub", "danke für den sabbat": "danke für den sub", "danke für den sab": "danke für den sub", "keinen brust": "keinen boost", "kein brust": "kein boost", "keine brust": "kein boost", "hallo chatten": "hallo chat", "dich gar": "digga", "dichter was": "digga was", "das spiel akt": "das spiel laggt", "oktan": "octane", "fenneck": "fennec", "klipp das": "clip das", "klippt das": "clippt das", "flipp riset": "flip reset", "flip riset": "flip reset", "owertaim": "overtime", "kick off": "kickoff", "scheiße": "scheisse", "scheiß": "scheiss", "scheichs": "scheiss", "war das ende": "what a save", "wacht eine umfrage": "macht eine umfrage", "aktende": "octane", "phönix": "fennec", "ließ go": "lets go", "ruft mich": "mama ruft" },
  en: { "gee gee": "gg", "g g": "gg", "jiji": "gg", "flip recent": "flip reset", "flip we set": "flip reset", "know boost": "no boost", "octave": "octane", "phoenix car": "fennec", "ree play": "replay", "what a safe": "what a save", "watt a save": "what a save" },
};
/** spelled so that the German recognition says it as gamers do */
const SOUNDS = { de: ["dschi dschi", "wott a seif", "letts goh", "flipp riset", "owertaim", "danke für den sab"], en: [] };

/**
 * More words and all of it in French (more.js) come in here. A word belongs to one topic: who has it first keeps it, words.js
 * before more.js.
 */
const { MORE, FR, PLUS } = require("./more");
const flat = (/** @type {string} */ s) => s.toLowerCase().replace(/\u00df/g, "ss").replace(/['\u2019`\u00b4]/g, "").replace(/[^\p{L}\p{N}*]+/gu, " ").trim();
for (const L of /** @type {("de"|"en"|"fr")[]} */ (["de", "en", "fr"])) {
  const taken = new Set();
  const free = (/** @type {string} */ w) => !taken.has(flat(w)) && !!taken.add(flat(w));
  for (const t of TOPICS) if (t.words[L]) t.words[L] = t.words[L].filter(free);
  for (const t of TOPICS) {
    const m = MORE[t.id];
    if (m) t.words[L] = [...(t.words[L] || []), ...cut(m[L], ",").filter(free)];
  }
}
for (const t of TOPICS) {
  t.fr = cut(MORE[t.id].lines);
  if (t.troll) t.troll.fr = cut(MORE[t.id].troll);
}
for (const [id, pack] of Object.entries(FR.QUESTION)) /** @type {any} */ (QUESTION)[id].fr = pack;
for (const [id, x] of Object.entries(FR.PROMISE)) (/** @type {any} */ (PROMISE)[id].kept.fr = x.kept), (/** @type {any} */ (PROMISE)[id].broken.fr = x.broken);
for (const [pack, list] of /** @type {[any, string[]][]} */ ([[ECHO, FR.ECHO], [LISTEN, FR.LISTEN], [LOUD, FR.LOUD], [QUIET, FR.QUIET], [COUNT, FR.COUNT], [NAMED, FR.NAMED], [JEALOUS, FR.JEALOUS], [PLAYER, FR.PLAYER], [WOW, FR.WOW]])) pack.fr = list;
ASKS.forEach((a, i) => {
  const [q, yes, no, any] = FR.ASKS[i];
  a.q.fr = q;
  if (a.yes) a.yes.fr = cut(yes);
  if (a.no) a.no.fr = cut(no);
  if (a.any !== WOW) a.any.fr = cut(any);
});
for (const L of /** @type {("de"|"en")[]} */ (["de", "en"])) {
  YES[L].push(...PLUS.YES[L]);
  NO[L].push(...PLUS.NO[L]);
  DO.poll[L].push(...PLUS.poll[L]);
  DO.bet[L].push(...PLUS.bet[L]);
}
/** @type {any} */ (YES).fr = FR.YES;
/** @type {any} */ (NO).fr = FR.NO;
/** @type {any} */ (DO.poll).fr = FR.DO.poll;
/** @type {any} */ (DO.bet).fr = FR.DO.bet;
/** @type {any} */ (HEARD).fr = FR.HEARD;
/** @type {any} */ (SOUNDS).fr = [];
/** said all the time and in every kind of sentence: alone they are worth an answer only now and then */
const WEAK = new Set(
  ("gut super top toll klasse wow echt wirklich bitte wie was warum weiter raus los komm schlecht schwach leer team spiel match tor ok okay sicher vielleicht bestimmt zeit nacht stunden runde alter mann ey junge platz ball weg halt ruhig egal denken heiss warm kalt rot teuer " +
    "good great super wow really please how why now go good bad weak time night hours match game goal team ok okay sure maybe man dude late early stop hold away mine yours hot warm cold smart trust try listen look " +
    "bien super top beau vraiment comment quoi pourquoi encore ok d'accord s\u00fbr peut-\u00eatre temps nuit heures match but \u00e9quipe mec gros chef vite nul dur mal bon jeu regarde \u00e9coute \u00e0 moi oui ouais non chaud froid attends hein passe tire").split(" ")
);

/** English is written without its apostrophes here; the recognition wants them */
const APO = { im: "i'm", ive: "i've", ill: "i'll", id: "i'd", dont: "don't", doesnt: "doesn't", didnt: "didn't", isnt: "isn't", wont: "won't", cant: "can't", thats: "that's", whats: "what's", hows: "how's", whos: "who's", wheres: "where's", theres: "there's", heres: "here's", lets: "let's", its: "it's", hes: "he's", shes: "she's", theyre: "they're", youre: "you're", youve: "you've", youll: "you'll", theyll: "they'll", cmon: "come on", yall: "y'all", havent: "haven't", couldnt: "couldn't" };
const written = (/** @type {string} */ s) =>
  s
    .replace(/^were (?=(back|coming|winning|losing|gonna|going|good|fine|okay|live|growing|raiding|catching|fucked)\b)/, "we're ")
    .split(" ")
    .map((w) => (Object.prototype.hasOwnProperty.call(APO, w) ? /** @type {any} */ (APO)[w] : w))
    .join(" ");

/**
 * The phrases the recognition is taught, for one spoken language. It knows the words of the language already; what helps are
 * whole phrases and the words of the game, so single words only come from words.js.
 */
function grammar(/** @type {string} */ lang) {
  const L = lang === "de" || lang === "fr" ? lang : "en";
  /** @type {Set<string>} */ const out = new Set(/** @type {any} */ (SOUNDS)[L]);
  const add = (/** @type {string[]} */ list) => list.forEach((w) => !w.includes("*") && w.length > 1 && out.add(L === "en" ? written(w) : w));
  for (const t of TOPICS) add(t.words[L]);
  for (const d of Object.values(DO)) add(/** @type {any} */ (d)[L]);
  add(/** @type {any} */ (YES)[L]);
  add(/** @type {any} */ (NO)[L]);
  return [...out];
}
/** every line the chat may say, for the tests: { de: [], en: [], fr: [] } */
function lines() {
  /** @type {any} */ const out = { de: [], en: [], fr: [] };
  const eat = (/** @type {any} */ x) => {
    if (!x || typeof x !== "object") return;
    for (const L of ["de", "en", "fr"]) if (Array.isArray(x[L])) out[L].push(...x[L]);
      else if (typeof x[L] === "string") out[L].push(x[L]);
    if (!x.de) Object.values(x).forEach(eat);
  };
  for (const t of TOPICS) (eat(t), eat(t.troll));
  for (const x of [QUESTION, ECHO, LISTEN, LOUD, QUIET, COUNT, NAMED, JEALOUS, PLAYER, PROMISE]) eat(x);
  for (const a of ASKS) (eat(a.q), eat(a.yes), eat(a.no), eat(a.any));
  return out;
}

module.exports = { TOPICS, QUESTION, ECHO, LISTEN, LOUD, QUIET, COUNT, NAMED, JEALOUS, PLAYER, PROMISE, ASKS, YES, NO, DO, HEARD, SOUNDS, WEAK, grammar, lines };
