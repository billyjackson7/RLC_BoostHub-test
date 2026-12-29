// @ts-check
"use strict";

/**
 * What can happen, and what follows from each choice (issue 145).
 *
 * An event: `who` ("player", "manager" or both), `make(x)` looks whether it can happen now and returns its data (null: not
 * now), `title`, `text` and `choices(e, x)`. A choice: `id`, `label`, `sub` (what the player can know before), `cost`
 * and `run(e, x)`, which does it and returns what happened as { text, vars, tone }. `idle` is what silence means.
 * `x` is the career, made in main.js (tools): every change goes through it.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });

/** a handle that is almost the right one @param {string} handle @param {() => number} rand */
function fakeHandle(handle, rand) {
  const h = String(handle);
  /** @type {string[]} */
  const ways = [h + "_", h + "_official", h + "tv1", h.replace(/(.)$/, "$1$1")];
  for (const [a, b] of [["l", "I"], ["o", "0"], ["i", "l"], ["e", "3"], ["m", "rn"], ["s", "5"]]) if (h.includes(a)) ways.push(h.replace(a, b), h.replace(a, b));
  const list = ways.filter((w) => w.toLowerCase() !== h.toLowerCase());
  return list[Math.floor(rand() * list.length)] || h + "_";
}

const PC = { fresh: 1800, repair: 400, repairDays: 3, waitDays: 7, clubDays: 4 };
const BAN_DAYS = 7;

/** @type {Record<string, any>} */
const EVENTS = {
  // ------------------------------------------------------------------ a message with a file
  link: {
    who: ["player"],
    weight: 3,
    idle: "delete",
    make(/** @type {any} */ x) {
      if (x.data.pc) return null;
      const list = x.creators();
      if (!list.length) return null;
      const c = x.pick(list);
      // the better known somebody is, the more people try it
      const fake = x.rand() < Math.min(0.75, 0.45 + x.fans() / 400000);
      return { creator: c.id, name: c.name, fake, handle: fake ? fakeHandle(c.handle || c.id, x.rand) : c.handle || c.id, checked: false };
    },
    title: L("Eine Nachricht von {name}", "A message from {name}"),
    text: (/** @type {any} */ e) =>
      e.checked
        ? e.fake
          ? L("Du hast nachgesehen: Das Konto @{handle} ist drei Tage alt und gehört nicht {name}. In der Datei steckt sicher nichts Gutes.", "You looked it up: the account @{handle} is three days old and does not belong to {name}. There is surely nothing good in that file.")
          : L("Du hast nachgesehen: @{handle} ist wirklich {name}. Die Einladung gilt noch.", "You looked it up: @{handle} really is {name}. The invitation still stands.")
        : L("@{handle} schreibt: «Ich stelle eine Lobby für mein nächstes Video zusammen und will dich dabei haben. Lade dir hier das Paket herunter, dann bist du drin.»", "@{handle} writes: \"I am putting a lobby together for my next video and want you in it. Download the pack here and you are in.\""),
    choices: (/** @type {any} */ e) => [
      {
        id: "open",
        label: L("Datei öffnen", "Open the file"),
        sub: e.checked && !e.fake ? L("Du bist im Video dabei: Follower und ein guter Draht zu {name}", "You are in the video: followers and a good standing with {name}") : L("Ist die Nachricht echt, bringt das Follower. Ist sie gefälscht, ist dein PC hin.", "If the message is real, it brings followers. If it is a fake, your PC is gone."),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          if (e.fake) {
            x.data.pc = { since: x.today, until: null };
            x.me({ mind: -8 }, "virus");
            x.follow("pc");
            return { text: L("Die Datei war ein Virus, dein PC startet nicht mehr. Bis er läuft, gibt es kein Ranked, und beim Training kommt weniger heraus.", "The file was a virus and your PC no longer starts. Until it runs there is no ranked, and training gives you less."), tone: "bad" };
          }
          const fans = x.addFans(0.02, 250, 6000);
          x.relate(`creator:${e.creator}`, 6);
          return { text: L("Es war wirklich {name}. Das Video ist online, und du hast {fans} neue Follower.", "It really was {name}. The video is up, and you have {fans} new followers."), vars: { fans }, tone: "good" };
        },
      },
      !e.checked && {
        id: "check",
        label: L("Erst nachsehen, wer das ist", "Check first who that is"),
        sub: L("Dauert einen Tag. Eine echte Einladung kann bis dahin weg sein.", "Takes a day. A real invitation can be gone by then."),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          if (!e.fake && x.rand() < 0.3) return { text: L("Als du nachgesehen hattest, war die Lobby von {name} schon voll. Die Nachricht war echt.", "By the time you had looked it up, {name}'s lobby was full. The message was real."), tone: "" };
          x.again({ ...e, checked: true });
          return null;
        },
      },
      {
        id: "delete",
        label: L("Löschen", "Delete it"),
        sub: L("Kein Risiko. War sie echt, ist {name} enttäuscht.", "No risk. If it was real, {name} is disappointed."),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          if (e.fake) return { text: L("Gut so: Die Nachricht war eine Fälschung. Andere hat es erwischt.", "Good call: the message was a fake. It got others."), tone: "good" };
          x.relate(`creator:${e.creator}`, -4);
          return { text: L("Die Nachricht war echt. {name} hat jemand anderen genommen und meldet sich so bald nicht mehr.", "The message was real. {name} took somebody else and will not be in touch soon."), tone: "bad" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ ... and what it can lead to
  pc: {
    who: ["player"],
    weight: 0,
    idle: "wait",
    make: (/** @type {any} */ x) => (x.data.pc && !x.data.pc.until ? {} : null),
    title: L("Dein PC ist hin", "Your PC is gone"),
    text: () => L("Ohne PC kein Ranked, und trainieren kannst du nur bei anderen. Für deine Serien leiht dir das Team ein Gerät. Was machst du?", "No PC means no ranked, and you can only train at other people's places. For your series the team lends you one. What do you do?"),
    choices: (/** @type {any} */ _e, /** @type {any} */ x) => [
      {
        id: "new",
        label: L("Einen neuen kaufen", "Buy a new one"),
        cost: PC.fresh,
        sub: L("Heute noch wieder am Start", "Back in business today"),
        run(/** @type {any} */ _e, /** @type {any} */ y) {
          y.data.pc = null;
          return { text: L("Der neue PC steht. Ranked und Training laufen wieder wie immer.", "The new PC is up. Ranked and training are back to normal."), tone: "good" };
        },
      },
      {
        id: "repair",
        label: L("Reparieren lassen", "Have it repaired"),
        cost: PC.repair,
        sub: L("Dauert 3 Tage", "Takes 3 days"),
        run(/** @type {any} */ _e, /** @type {any} */ y) {
          y.data.pc.until = y.plus(PC.repairDays);
          return { text: L("Dein PC ist in der Werkstatt, bis zum {date}.", "Your PC is in the workshop until {date}."), vars: { date: y.data.pc.until }, tone: "" };
        },
      },
      {
        id: "wait",
        label: x.club() ? L("Den Club fragen", "Ask the club") : L("Selbst neu aufsetzen", "Set it up again yourself"),
        sub: x.club() ? L("Kostet nichts, dauert 4 Tage. Der Trainer ist nicht begeistert.", "Costs nothing, takes 4 days. The coach is not thrilled.") : L("Kostet nichts, dauert eine Woche", "Costs nothing, takes a week"),
        run(/** @type {any} */ _e, /** @type {any} */ y) {
          y.data.pc.until = y.plus(y.club() ? PC.clubDays : PC.waitDays);
          if (y.club()) y.relate(`coach:${y.club().id}`, -4);
          return { text: L("Bis zum {date} musst du ohne eigenen PC auskommen.", "You have to do without a PC of your own until {date}."), vars: { date: y.data.pc.until }, tone: "" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ money for playing on somebody else's account
  boost: {
    who: ["player"],
    weight: 1.5,
    idle: "no",
    make: (/** @type {any} */ x) => (x.data.ban || x.data.pc || x.player().rating < 70 ? null : { pay: x.round((500 + (x.player().rating - 70) * 70) * (0.8 + x.rand() * 0.6)) }),
    title: L("Ein verbotenes Angebot", "A forbidden offer"),
    text: () => L("Ein Fremder bietet dir {pay}, wenn du sein Konto hochspielst. Boosting ist in Rocket League verboten. Fliegt es auf, wirst du in Ranked gesperrt, und alle erfahren davon.", "A stranger offers you {pay} to play his account up. Boosting is forbidden in Rocket League. If it comes out you get a ranked ban, and everybody hears about it."),
    choices: () => [
      {
        id: "yes",
        label: L("Annehmen", "Take it"),
        sub: L("Das Geld sofort. Etwa jeder Dritte wird erwischt.", "The money at once. About one in three gets caught."),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.earn(e.pay, L("Bezahlt von einem Fremden", "Paid by a stranger"));
          x.me({ fatigue: 6 }, "boosting");
          if (x.rand() < 0.35) x.later(3 + Math.floor(x.rand() * 6), "caught");
          return { text: L("Du hast {pay} bekommen. Jetzt heisst es hoffen, dass es niemand merkt.", "You got {pay}. Now you can only hope that nobody notices."), tone: "" };
        },
      },
      {
        id: "no",
        label: L("Ablehnen", "Say no"),
        sub: L("Es passiert nichts", "Nothing happens"),
        run: () => ({ text: L("Du hast das Angebot abgelehnt.", "You turned the offer down."), tone: "" }),
      },
      {
        id: "tell",
        label: L("Öffentlich machen", "Make it public"),
        sub: L("Ein paar Follower und ein gutes Gefühl", "A few followers and a good feeling"),
        run(/** @type {any} */ _e, /** @type {any} */ x) {
          const fans = x.addFans(0.006, 40, 1500);
          x.me({ mind: 2 }, "said no to boosting");
          x.post(L("Mir hat gerade jemand Geld fürs Boosten geboten. Nein danke. Spielt eure Ränge selbst.", "Somebody just offered me money for boosting. No thanks. Play your ranks yourselves."));
          return { text: L("Die Szene findet es gut: {fans} neue Follower.", "The scene likes it: {fans} new followers."), vars: { fans }, tone: "good" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ a team-mate cannot play
  away: {
    who: ["player", "manager"],
    weight: 2,
    idle: "help",
    make(/** @type {any} */ x) {
      const p = x.pick(x.mates());
      if (!p) return null;
      const why = x.pick(["power", "net", "family"]);
      const gone = x.away(p, why, 3 + Math.floor(x.rand() * 3));
      return gone ? { pid: p.id, name: p.name, why, gone, back: x.dayAfter(gone) } : null;
    },
    title: L("{name} fällt aus", "{name} drops out"),
    text: (/** @type {any} */ e) =>
      ({
        power: L("Bei {name} ist im ganzen Block der Strom weg. Bis zum {gone} geht dort nichts.", "The power is out in {name}'s whole block. Nothing works there until {gone}."),
        net: L("{name} hat kein Internet, und der Anbieter nennt keinen Termin. Voraussichtlich ist das bis zum {gone} so.", "{name} has no internet, and the provider gives no date. It will probably stay that way until {gone}."),
        family: L("In der Familie von {name} gibt es einen Notfall. Voraussichtlich ist {name} bis zum {gone} weg.", "There is an emergency in {name}'s family. {name} will probably be away until {gone}."),
      })[/** @type {"power"} */ (e.why)],
    choices: () => [
      {
        id: "help",
        label: L("Zeit lassen", "Give them time"),
        sub: L("Fehlt bis zum {gone}. Der Draht zwischen euch wird besser.", "Out until {gone}. You get closer."),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.bond(e.pid, 8);
          x.mood(e.pid, 4);
          return { text: L("{name} rechnet dir das hoch an und ist ab dem {back} wieder da.", "{name} thinks highly of you for that and is back from {back}."), tone: "good" };
        },
      },
      {
        id: "push",
        label: L("Auf eine schnelle Rückkehr drängen", "Push for a quick return"),
        sub: L("Morgen wieder da, aber sauer und ein paar Tage schwächer (-1,5)", "Back tomorrow, but angry and weaker for a few days (-1.5)"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.back(e.pid);
          x.bond(e.pid, -9);
          x.mood(e.pid, -8);
          x.nudge(e.pid, { mind: -8 }, "pushed to come back");
          x.form(e.pid, 6, -1.5);
          return { text: L("{name} ist morgen wieder da. Vergessen wird das so schnell nicht.", "{name} is back tomorrow, and will not forget it soon."), tone: "bad" };
        },
      },
      {
        id: "pay",
        label: L("Ein Hotel mit gutem Netz bezahlen", "Pay for a hotel with a good line"),
        cost: 650,
        sub: L("Übermorgen wieder da, ohne Ärger", "Back the day after tomorrow, no hard feelings"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.back(e.pid, 2);
          x.bond(e.pid, 4);
          return { text: L("{name} spielt ab übermorgen aus dem Hotel weiter.", "{name} plays on from the hotel, from the day after tomorrow."), tone: "good" };
        },
      },
    ].filter(Boolean),
  },

  // ------------------------------------------------------------------ a bad line right before a series
  lag: {
    who: ["player", "manager"],
    weight: 0,
    idle: "hope",
    make(/** @type {any} */ x) {
      const f = x.nextSeries(2);
      const p = f && x.pick(x.mates());
      return p ? { pid: p.id, name: p.name, on: f.date } : null;
    },
    title: L("Schlechtes Internet bei {name}", "Bad internet at {name}'s"),
    text: () => L("{name} hat seit gestern Aussetzer, und am {on} steht eure nächste Serie an.", "{name} has had drop-outs since yesterday, and your next series is on {on}."),
    choices: () => [
      {
        id: "pay",
        label: L("Einen Platz in einem Gaming-Center buchen", "Book a seat in a gaming centre"),
        cost: 250,
        sub: L("{name} spielt ganz normal", "{name} plays as usual"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.bond(e.pid, 3);
          return { text: L("{name} spielt am {on} aus dem Gaming-Center, ohne Aussetzer.", "{name} plays from the gaming centre on {on}, without drop-outs."), tone: "good" };
        },
      },
      {
        id: "phone",
        label: L("Übers Handy spielen lassen", "Let them play over the phone"),
        sub: L("{name} spielt am {on} etwas schwächer (-1,5)", "{name} plays a little weaker on {on} (-1.5)"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.weaker(e.pid, e.on, 1.5);
          return { text: L("Es geht, aber gut ist die Verbindung nicht.", "It works, but the line is not good."), tone: "" };
        },
      },
      {
        id: "hope",
        label: L("Hoffen, dass es hält", "Hope that it holds"),
        sub: L("Halbe-halbe: entweder ist alles gut, oder {name} spielt am {on} deutlich schwächer (-4)", "Fifty-fifty: either all is well, or {name} plays much weaker on {on} (-4)"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          if (x.rand() < 0.5) return { text: L("Glück gehabt: Der Anbieter hat den Fehler gefunden.", "Lucky: the provider found the fault."), tone: "good" };
          x.weaker(e.pid, e.on, 4);
          return { text: L("Die Aussetzer bleiben. {name} wird am {on} Mühe haben.", "The drop-outs stay. {name} will struggle on {on}."), tone: "bad" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ after a heavy loss
  row: {
    who: ["player"],
    weight: 0,
    idle: "calm",
    make(/** @type {any} */ x) {
      const p = x.pick(x.mates());
      return p ? { pid: p.id, name: p.name } : null;
    },
    title: L("{name} ist sauer", "{name} is angry"),
    text: () => L("Nach der Klatsche gegen {opp} gibt {name} dir vor allen die Schuld.", "After the heavy loss against {opp}, {name} blames you in front of everybody."),
    choices: (/** @type {any} */ _e, /** @type {any} */ x) => [
      {
        id: "calm",
        label: L("Ruhig bleiben", "Stay calm"),
        sub: L("Der Draht zu {name} wird besser, dich kostet es Nerven", "You get on better with {name}, but it costs you some nerve"),
        run(/** @type {any} */ e, /** @type {any} */ y) {
          y.bond(e.pid, 5);
          y.mood(e.pid, 3);
          y.me({ mind: -2 }, "swallowed it");
          return { text: L("{name} hat sich entschuldigt. Die Sache ist vom Tisch.", "{name} apologised. The matter is settled."), tone: "good" };
        },
      },
      {
        id: "shout",
        label: L("Zurückschreien", "Shout back"),
        sub: L("Tut dir gut und dem Team nicht. Manchmal rüttelt es alle wach.", "Good for you, bad for the team. Sometimes it wakes everybody up."),
        run(/** @type {any} */ e, /** @type {any} */ y) {
          y.bond(e.pid, -10);
          y.mood(e.pid, -5);
          y.me({ mind: 3 }, "let it out");
          if (y.rand() >= 0.35) return { text: L("Danach war es still im Team-Chat. {name} redet nur noch das Nötigste mit dir.", "The team chat was quiet after that. {name} only says what is necessary."), tone: "bad" };
          for (const p of y.mates()) y.form(p.id, 10, 1);
          return { text: L("Es hat gekracht, und plötzlich trainieren alle wie besessen. Deine Mitspieler sind zehn Tage lang stärker (+1).", "It got loud, and suddenly everybody trains like mad. Your team-mates are stronger for ten days (+1)."), tone: "good" };
        },
      },
      x.club() && {
        id: "coach",
        label: L("Den Trainer dazuholen", "Bring in the coach"),
        sub: L("Der Trainer schätzt das, {name} weniger", "The coach likes that, {name} less so"),
        run(/** @type {any} */ e, /** @type {any} */ y) {
          y.relate(`coach:${y.club().id}`, 4);
          y.bond(e.pid, -3);
          y.mood(e.pid, 1);
          return { text: L("Der Trainer hat mit euch beiden geredet. Es geht wieder.", "The coach talked to both of you. It works again."), tone: "" };
        },
      },
    ],
  },
  feud: {
    who: ["manager"],
    weight: 0,
    idle: "talk",
    make(/** @type {any} */ x) {
      const [a, b] = x.shuffle(x.mates());
      return a && b ? { pid: a.id, name: a.name, pid2: b.id, name2: b.name } : null;
    },
    title: L("Streit zwischen {name} und {name2}", "A row between {name} and {name2}"),
    text: () => L("Nach der Klatsche gegen {opp} geben sich {name} und {name2} gegenseitig die Schuld.", "After the heavy loss against {opp}, {name} and {name2} blame each other."),
    choices: () => [
      {
        id: "talk",
        label: L("Mit beiden reden", "Talk to both"),
        sub: L("Kostet beide etwas Energie, der Draht wird besser", "Costs both some energy, they get on better"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.between(e.pid, e.pid2, 6);
          for (const id of [e.pid, e.pid2]) x.nudge(id, { fatigue: 4 }, "long talk");
          return { text: L("Ein langes Gespräch, dann war es gut.", "One long talk, then all was well."), tone: "good" };
        },
      },
      {
        id: "side",
        label: L("Zu {name} halten", "Side with {name}"),
        sub: L("{name} dankt es dir, {name2} gar nicht", "{name} thanks you, {name2} does not"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.mood(e.pid, 6);
          x.mood(e.pid2, -9);
          x.between(e.pid, e.pid2, -8);
          return { text: L("{name2} fühlt sich im Stich gelassen.", "{name2} feels let down."), tone: "bad" };
        },
      },
      {
        id: "fine",
        label: L("Beide müssen zahlen", "Fine them both"),
        sub: L("Geld in die Clubkasse, aber beide sind verstimmt", "Money for the club, but both are upset"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          const sum = x.round(600);
          x.earn(sum, L("Strafe nach einem Streit", "Fines after a row"));
          for (const id of [e.pid, e.pid2]) x.mood(id, -5);
          x.between(e.pid, e.pid2, 2);
          return { text: L("{sum} gehen in die Kasse. Der Ton ist wieder sachlich.", "{sum} go to the club. The tone is matter-of-fact again."), vars: { sum: x.cash(sum) }, tone: "" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ after a great match
  clip: {
    who: ["player"],
    weight: 0,
    idle: "keep",
    make: () => ({}),
    title: L("Dein Match geht herum", "Your match is making the rounds"),
    text: () => L("{goals} Tore gegen {opp}: Die Szene teilt deine Clips. Was postest du dazu?", "{goals} goals against {opp}: the scene shares your clips. What do you post with them?"),
    choices: () => [
      {
        id: "post",
        label: L("Den Clip posten", "Post the clip"),
        sub: L("Neue Follower", "New followers"),
        run(/** @type {any} */ _e, /** @type {any} */ x) {
          const fans = x.addFans(0.02, 120, 8000);
          x.post(L("Das war ein Abend. Danke ans Team!", "What an evening. Thanks to the team!"));
          return { text: L("{fans} Leute folgen dir neu.", "{fans} people follow you now."), vars: { fans }, tone: "good" };
        },
      },
      {
        id: "jab",
        label: L("Mit einem Seitenhieb gegen {opp}", "With a dig at {opp}"),
        sub: L("Doppelt so viele Follower, aber {opp} merkt sich das und kommt motivierter zurück", "Twice the followers, but {opp} will remember and come back more motivated"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          const fans = x.addFans(0.045, 260, 16000);
          x.post(L("Hat jemand die Nummer von {opp}? Ich glaube, die suchen noch den Ball.", "Does anybody have {opp}'s number? I think they are still looking for the ball."), { opp: e.opp });
          for (const p of x.squadOf(e.oppId)) {
            x.relate(p.id, -8);
            x.nudge(p.id, { mind: 4 }, "wants revenge");
            x.form(p.id, 21, 1);
          }
          return { text: L("{fans} neue Follower. Bei {opp} hängt dein Post jetzt an der Wand.", "{fans} new followers. {opp} have pinned your post to the wall."), vars: { fans }, tone: "" };
        },
      },
      {
        id: "keep",
        label: L("Nichts posten und das Team loben", "Post nothing and praise the team"),
        sub: L("Der Draht zu deinen Mitspielern wird besser", "You get on better with your team-mates"),
        run(/** @type {any} */ _e, /** @type {any} */ x) {
          for (const p of x.mates()) {
            x.bond(p.id, 4);
            x.mood(p.id, 3);
          }
          return { text: L("Im Team kommt das gut an.", "The team likes that."), tone: "good" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ the sponsor wants the team for a day
  shoot: {
    who: ["manager"],
    weight: 1.5,
    idle: "no",
    make(/** @type {any} */ x) {
      const p = x.shuffle(x.mates()).sort((/** @type {any} */ a, /** @type {any} */ b) => (b.followers || 0) - (a.followers || 0))[0];
      return p ? { pid: p.id, name: p.name, pay: x.round(1500 + x.rand() * 2500) } : null;
    },
    title: L("Drehtag beim Sponsor", "A day of filming for the sponsor"),
    text: () => L("Euer Sponsor will morgen mit dem ganzen Team drehen und zahlt dafür {pay} extra. Das Training fällt dann aus.", "Your sponsor wants to film with the whole team tomorrow and pays {pay} on top. There is no training then."),
    choices: () => [
      {
        id: "all",
        label: L("Alle hinschicken", "Send everybody"),
        sub: L("{pay} für den Club, aber alle sind danach müde", "{pay} for the club, but everybody is tired afterwards"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.earn(e.pay, L("Drehtag beim Sponsor", "A day of filming for the sponsor"));
          for (const p of x.mates()) x.nudge(p.id, { fatigue: 12 }, "filming");
          return { text: L("{pay} sind in der Kasse, das Team ist geschafft.", "{pay} are in the bank, the team is worn out."), tone: "" };
        },
      },
      {
        id: "one",
        label: L("Nur {name} schicken", "Send only {name}"),
        sub: L("Die Hälfte des Geldes, und nur {name} ist müde, dafür bekannter", "Half the money, and only {name} is tired, but better known"),
        run(/** @type {any} */ e, /** @type {any} */ x) {
          x.earn(e.pay / 2, L("Drehtag beim Sponsor", "A day of filming for the sponsor"));
          x.nudge(e.pid, { fatigue: 14 }, "filming");
          x.known(e.pid, 0.03);
          return { text: L("{name} ist jetzt das Gesicht der Kampagne.", "{name} is the face of the campaign now."), tone: "good" };
        },
      },
      {
        id: "no",
        label: L("Absagen und trainieren", "Say no and train"),
        sub: L("Kein Geld, das Team bleibt frisch und findet es gut", "No money, the team stays fresh and likes it"),
        run(/** @type {any} */ _e, /** @type {any} */ x) {
          for (const p of x.mates()) x.mood(p.id, 2);
          return { text: L("Das Training ging vor. Im Team kommt das gut an.", "Training came first. The team likes that."), tone: "good" };
        },
      },
    ],
  },

  // ------------------------------------------------------------------ something out in the world, nothing to decide
  storm: {
    who: ["player", "manager"],
    weight: 1,
    auto: true,
    make(/** @type {any} */ x) {
      const hit = x.nationInTrouble();
      if (!hit) return null;
      const names = [];
      for (const p of hit.players) if (x.away(p, "storm", 2 + Math.floor(x.rand() * 2))) names.push(p.name);
      return names.length ? { nation: hit.nation, names } : null;
    },
    title: L("Unwetter: Netzausfall in {nation}", "Storm: networks down in {nation}"),
    text: () => L("Ein Unwetter hat in {nation} das Netz lahmgelegt. Für ein paar Tage fehlen ihren Teams: {names}.", "A storm has knocked out the networks in {nation}. Their teams are without {names} for a few days."),
    news: true,
    choices: () => [],
  },
};

module.exports = { EVENTS, PC, BAN_DAYS, fakeHandle };
