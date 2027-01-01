"use strict";

/** What the scene writes (German, English). Names of the accounts are made up. */
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

module.exports = {
  STATS: ["Rocket Numbers", "RL Record Book", "Boost Stats", "Octane Facts"],
  FANS: ["backboard barry", "nitro nina", "kickoff kev", "flipreset fan", "aerial annie", "demo dave"],
  LEAKERS: ["Rostermania Watch", "Shift Whispers", "RL Leak Desk", "Free Play Detective"],
  RECORD: [
    L("📊 {name}: {line}. Vorher war es {old}.", "📊 {name}: {line}. It was {old} before."),
    L("Geschichte geschrieben. {name}: {line}. Sorry, {old}.", "History made. {name}: {line}. Sorry, {old}."),
    L("Die Wiki-Seite von {old} muss angepasst werden. {name}: {line}.", "{old}'s wiki page needs an edit. {name}: {line}."),
  ],
  LOST: [
    L("Rekorde sind da, um gebrochen zu werden. Glückwunsch, {name} 🤝", "Records are there to be broken. Congrats {name} 🤝"),
    L("Hat lange genug gehalten. Ich hol ihn mir zurück 👀", "It held long enough. I'm taking it back 👀"),
    L("Na toll, da geht mein Lieblingssatz auf der Wiki-Seite.", "Great, there goes my favourite line on the wiki page."),
  ],
  NICK: [
    L("{nick} macht wieder {nick}-Sachen 😤", "{nick} doing {nick} things again 😤"),
    L("Bei uns in der Gruppe heisst {name} nur noch {nick}: {why}", "In our group chat {name} is just {nick} now: {why}"),
    L("Wer {name} noch nicht {nick} nennt, hat die letzten Wochen nicht zugeschaut.", "If you don't call {name} {nick} yet you haven't been watching lately."),
  ],
  NICK_BAD: [
    L("Es tut mir leid, aber: {nick}. {name} hat es gerade nicht leicht 😭", "I'm sorry, but: {nick}. {name} is having a hard time 😭"),
    L("{name}, auch bekannt als {nick}. Irgendwann muss es doch klappen.", "{name}, also known as {nick}. It has to work out some day."),
  ],
  DOUBT: [
    L("Dieser {name} ist ein normaler Online-Zocker. Höher als Top 32 kommt der nie.", "This {name} is a regular online random. Never getting past top 32."),
    L("Leute reden über {name}? Gebt mir ein Jahr, dann fragt keiner mehr nach dem.", "People are talking about {name}? Give it a year and nobody will ask about them."),
    L("Hab mir {name} angeschaut. Nett in Ranked, auf einer Bühne sehe ich das nicht.", "Watched some {name}. Nice in ranked, I don't see it on a stage."),
  ],
  MILK: L("Aged like milk 🥛💀 {name} hat gerade {ev} gewonnen.", "Aged like milk 🥛💀 {name} just won {ev}."),
  SORRY: [
    L("Ok, der Post war dumm. {name}, das hast du dir verdient. Respekt 🙏", "Ok, that post was dumb. {name}, you earned this. Respect 🙏"),
    L("Ich hab {name} falsch eingeschätzt, und zwar komplett. Glückwunsch, ich esse meinen Hut.", "I got {name} wrong, completely. Congrats, I'm eating my hat."),
  ],
  STUBBORN: [
    L("Post gelöscht. War mein kleiner Bruder.", "Post deleted. It was my little brother."),
    L("Einmal ist Glück. Macht das nochmal, dann reden wir.", "Once is luck. Do it again and we'll talk."),
  ],
  LEAK: [
    L("{name} hat gerade {n} Stunden lang 2er mit {mate} auf Stream gespielt. Von {club}. Aus Versehen natürlich.", "{name} just queued 2s with {mate} on stream for {n} hours. From {club}. By accident, of course."),
    L("{name} war im Free Play und hat vergessen, den Clubnamen zu verstecken. Da stand {club} 👀", "{name} was in free play and forgot to hide the club tag. It said {club} 👀"),
    L("Discord-Status von {name}: «Scrims mit {club}». Drei Sekunden später weg.", "{name}'s Discord status: \"scrims with {club}\". Gone three seconds later."),
    L("{name} hat das Decal von {club} ausgerüstet. Auf Stream. Mit 4000 Zuschauern.", "{name} equipped the {club} decal. On stream. With 4000 people watching."),
    L("{mate} im Stream: «Frag das {name}, wir trainieren ja jetzt zus...» Dann war der Ton weg.", "{mate} on stream: \"Ask {name}, we're practising toge...\" Then the sound cut out."),
    L("{club} folgt seit heute {name}. Und hat es nach zehn Minuten rückgängig gemacht.", "{club} followed {name} today. And took it back after ten minutes."),
  ],
  CALLED: [
    L("{name} wechselt zu {club}. DARUM die vier Stunden 2er 😭", "{name} to {club}. THAT'S why the four hours of 2s 😭"),
    L("{name} ist bei {club}. Wir haben es gesagt. Wir haben es alle gesehen.", "{name} is at {club}. We said it. We all saw it."),
  ],
  WRONG: [L("{name} geht zu {club}. Ok, das hat niemand geleakt.", "{name} goes to {club}. Ok, nobody leaked that one.")],
};
