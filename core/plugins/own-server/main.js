// @ts-check
"use strict";

/**
 * A Discord server of one's own (issue 144): the community of the user (or of the club, for a manager) with its channels,
 * its moderators and its trouble.
 *
 *  - Members come from the reach on every channel (service "creator-hub", BoosTok) and stay as long as the mood is good.
 *  - Real people of the career are in it: team-mates at once, pros who know or like the user. They write, they come to the
 *    community night, and in #find-a-team they ask for ranked: a yes is an invite of the ranked plugin (rlcRanked party).
 *  - Trouble wants an answer: ban, a warning, or nothing. Moderators take some of it; from 5,000 members on they are paid.
 *  - What is posted on YouTube, Twitch or BoosTok stands in #updates and brings some people over there.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const DAY = 864e5;
const PAID_FROM = 5000;
const MODS = 5;
const MOD_WAGE = 250;
const NIGHT_EVERY = 7;
const PRO_FROM = 12;

const CHANNELS = [
  { id: "updates", at: 0, name: "updates", text: L("Deine Videos, Streams und Clips stehen hier und finden mehr Zuschauer.", "Your videos, streams and clips stand here and find more viewers.") },
  { id: "general", at: 0, name: "general", text: L("Hier redet jeder mit jedem.", "Everybody talks to everybody here.") },
  { id: "clips", at: 100, name: "clips", text: L("Fans schneiden deine besten Szenen: jede Woche neue Follower auf BoosTok.", "Fans cut your best scenes: new followers on BoosTok every week.") },
  { id: "lfg", at: 250, name: "find-a-team", text: L("Pros auf deinem Server fragen dich nach Ranked.", "Pros on your server ask you for ranked.") },
  { id: "voice", at: 600, name: "voice-lounge", text: L("Community-Abende wirken stärker.", "Community nights do more.") },
  { id: "vip", at: 2500, name: "supporters", text: L("Unterstützer zahlen jeden Monat ein wenig.", "Supporters pay a little every month.") },
];
const GOALS = [
  { at: 100, name: L("Die ersten 100", "The first 100") },
  { at: 1000, name: L("1'000 Mitglieder", "1,000 members") },
  { at: 10000, name: L("Partner-Server", "Partner server"), money: 1500 },
  { at: 50000, name: L("50'000 Mitglieder", "50,000 members"), money: 4000 },
  { at: 100000, name: L("Grösster Server der Szene", "Biggest server of the scene"), money: 10000 },
];
const TROUBLE = /** @type {Record<string, { text: any, bad: number }>} */ ({
  troll: { text: L("{fan} beleidigt seit einer Stunde alle in #general.", "{fan} has been insulting everybody in #general for an hour."), bad: 9 },
  scam: { text: L("{fan} verschickt gefälschte Links für «gratis Credits» an deine Mitglieder.", "{fan} is sending your members fake links for \"free credits\"."), bad: 14 },
  mate: { text: L("{fan} macht {name} unter jeder Nachricht schlecht: das schwächste Glied im Team.", "{fan} runs {name} down under every message: the weakest link of the team."), bad: 8 },
  leak: { text: L("{fan} hat einen Screenshot eurer Trainings-Notizen gepostet.", "{fan} posted a screenshot of your training notes."), bad: 10 },
});
const FANS = ["boostgoblin", "saltyfennec", "ceilingcat", "padpath", "octane.only", "lena_gg", "speedflipper", "whiffmaster", "kuxir_kid", "tornado.tim", "demo.daddy", "calc_king", "nora.rl", "zerosecond", "aerial_anna"];
const TALK = /** @type {Record<string, any[]>} */ ({
  won: [L("gg gestern, das war stark", "gg yesterday, that was strong"), L("wer hat das Tor im letzten Spiel gesehen??", "did anybody see that goal in the last game??"), L("so gewinnen wir das Major", "this is how we win the major")],
  lost: [L("Kopf hoch, nächstes Mal", "heads up, next time"), L("das Boost-Management im letzten Spiel... naja", "the boost management in the last game... well"), L("ich glaub trotzdem an euch", "I still believe in you")],
  any: [L("jemand Lust auf 2s?", "anybody up for 2s?"), L("welche Kamera-Einstellungen spielst du?", "what camera settings do you play?"), L("bin seit heute Diamond 3!!", "Diamond 3 since today!!"), L("wann ist der nächste Community-Abend?", "when is the next community night?"), L("Fennec oder Octane, und ja, es gibt eine falsche Antwort", "Fennec or Octane, and yes, there is a wrong answer")],
  pro: [L("ok ihr seid lustiger als mein eigener Server", "ok you are funnier than my own server"), L("wer hat mich hier reingeholt 😂", "who got me in here 😂"), L("später eine Runde, wer ist dabei?", "a round later, who is in?"), L("grüsse an alle, die mich gestern getrollt haben", "greetings to everybody who trolled me yesterday")],
});

/** how many members the reach is good for @param {number} reach @param {number} mood 0..100 */
const targetOf = (reach, mood) => Math.max(12, reach * 0.035 * (0.35 + mood / 75));
/** members tomorrow @param {number} members @param {number} target @param {number} luck 0..1 */
function grow(members, target, luck) {
  const gap = target - members;
  return Math.max(3, Math.round(members + gap * (gap > 0 ? 0.035 : 0.02) + (luck - 0.4) * Math.max(2, Math.sqrt(members) * 0.35)));
}

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ made: null, name: "", owner: "", members: 0, mood: 65, channels: [], mods: 0, people: [], now: null, chat: [], log: [], have: [], night: null, seen: null, quiet: null, month: "", seq: 0 }) });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const safe = (/** @type {string} */ what, /** @type {() => any} */ f, /** @type {any} */ or) => {
    try {
      return f();
    } catch (e) {
      ctx.log.warn(`${what}:`, e);
      return or;
    }
  };
  const svc = (/** @type {string} */ id) => (ctx.services.has(id) ? ctx.services.get(id) : null);
  const plus = (/** @type {string} */ iso, /** @type {number} */ n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
  const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
  const alive = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players);
  const playerOf = (/** @type {any} */ s, /** @type {any} */ id) => (s.players || []).find((/** @type {any} */ p) => p && p.id === id) || null;
  const nice = (/** @type {number} */ n) => Math.round(n).toLocaleString("en-US");
  const real = (/** @type {any} */ s, /** @type {number} */ n) => {
    const f = safe("economy", () => ctx.game.get("league", "realMoney"), null);
    return Math.round(n * (typeof f === "function" && !f(s) ? 10 : 1));
  };

  /** the user's channels, or null without the social hub */
  function numbers(/** @type {any} */ s) {
    const hub = svc("creator-hub");
    const n = hub && typeof hub.numbers === "function" ? hub.numbers(s) : null;
    if (!n) return null;
    const cc = ctx.services.has("boostok") ? ctx.services.get("boostok") : null;
    const tok = cc && typeof cc.followers === "function" ? cc.followers(s) : 0;
    return { ...n, tok, reach: n.owner.followers + n.youtube.subs + n.twitch.followers + tok, made: n.youtube.videos + n.twitch.streams };
  }
  const box = (/** @type {any} */ s) => {
    const n = alive(s) ? numbers(s) : null;
    if (!n) return null;
    const d = store.get(s);
    return { d, n, me: n.owner.kind === "player" ? playerOf(s, n.owner.id) : null };
  };
  const relate = (/** @type {any} */ x, /** @type {any} */ pid, /** @type {number} */ by, /** @type {string} */ why, /** @type {any} */ s) => x.me && pid != null && ctx.career.relate(pid, x.me.id, by, `own-server: ${why}`, s);
  const note = (/** @type {any} */ s, /** @type {any} */ d, /** @type {string} */ text, tone = "") => {
    d.log.unshift({ date: s.currentDate, text, tone });
    d.log.length = Math.min(d.log.length, 14);
  };
  const mood = (/** @type {any} */ d, /** @type {number} */ by) => (d.mood = Math.max(5, Math.min(100, Math.round((d.mood + by) * 10) / 10)));
  const mates = (/** @type {any} */ s, /** @type {any} */ x) => (s.userTeamId >= 0 ? s.players.filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && p.teamId === s.userTeamId && (!x.me || p.id !== x.me.id)) : []);

  function create(/** @type {any} */ s, /** @type {any} */ q) {
    const x = box(s);
    if (!x) return { ok: false, error: t(L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin.")) };
    if (x.d.made) return { ok: true };
    const name = String((q && q.name) || "").replace(/[\u0000-\u001f\u007f<>]+/g, " ").trim().slice(0, 32) || x.n.owner.name;
    const team = mates(s, x);
    Object.assign(x.d, { made: s.currentDate, name, owner: x.n.owner.name, members: Math.max(12, Math.round(x.n.reach * 0.01) + team.length), mood: 65, channels: ["updates", "general"], people: team.map((/** @type {any} */ p) => p.id), month: s.currentDate.slice(0, 7), quiet: plus(s.currentDate, 4), seen: x.n.made });
    x.d.have = GOALS.filter((g) => x.d.members >= g.at).map((g) => g.at);
    chat(s, x);
    note(s, x.d, t(team.length ? L("Der Server ist offen. Dein Team ist schon da.", "The server is open. Your team is here already.") : L("Der Server ist offen.", "The server is open.")), "good");
    return { ok: true, text: t(L("{n} ist online", "{n} is online"), { n: name }) };
  }

  /** a few lines of today's chat: the fans, and whoever of the career is there */
  function chat(/** @type {any} */ s, /** @type {any} */ x) {
    const { d } = x;
    const rand = ctx.career.rand(`own-server:chat:${s.currentDate}`);
    const last = (s.fixtures || []).filter((/** @type {any} */ f) => f && f.played && !f.kickoff && [f.homeId, f.awayId].includes(s.userTeamId) && days(f.date, s.currentDate) <= 2 && days(f.date, s.currentDate) >= 0).pop();
    const won = last && (last.homeId === s.userTeamId ? last.homeWins > last.awayWins : last.awayWins > last.homeWins);
    const from = /** @type {any[]} */ (last ? [...TALK[won ? "won" : "lost"], ...TALK.any] : TALK.any);
    const out = [];
    const used = new Set();
    for (let i = 0; i < 4; i++) {
      const k = Math.floor(rand() * from.length);
      if (used.has(k)) continue;
      used.add(k);
      out.push({ who: FANS[Math.floor(rand() * FANS.length)], de: from[k].de, en: from[k].en });
    }
    const pid = d.people[Math.floor(rand() * d.people.length)];
    const p = pid != null && playerOf(s, pid);
    if (p) {
      const y = TALK.pro[Math.floor(rand() * TALK.pro.length)];
      out.splice(1 + Math.floor(rand() * 3), 0, { who: p.name, pid: p.id, de: y.de, en: y.en });
    }
    d.chat = out;
  }

  /** something goes wrong: a moderator takes it, or it waits for the user */
  function trouble(/** @type {any} */ s, /** @type {any} */ x, /** @type {() => number} */ rand) {
    const { d } = x;
    const with_ = d.people.map((/** @type {any} */ id) => playerOf(s, id)).filter(Boolean);
    const kinds = Object.keys(TROUBLE).filter((k) => (k !== "mate" || with_.length) && (k !== "leak" || s.userTeamId >= 0));
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const fan = FANS[Math.floor(rand() * FANS.length)];
    const p = kind === "mate" ? with_[Math.floor(rand() * with_.length)] : null;
    if (rand() < 1 - Math.pow(0.62, d.mods)) {
      note(s, d, t(L("Deine Moderation hat {fan} gesperrt.", "Your moderators banned {fan}."), { fan }));
      return mood(d, 0.5);
    }
    d.now = { id: ++d.seq, what: "trouble", kind, fan, pid: p ? p.id : null, until: plus(s.currentDate, 2) };
  }
  /** a pro of the server wants to queue */
  function wants(/** @type {any} */ s, /** @type {any} */ x, /** @type {() => number} */ rand) {
    const rk = svc("ranked");
    if (!x.me || !rk || typeof rk.offer !== "function") return;
    const list = x.d.people.map((/** @type {any} */ id) => playerOf(s, id)).filter((/** @type {any} */ p) => p && !p.retired);
    const p = list[Math.floor(rand() * list.length)];
    if (p) x.d.now = { id: ++x.d.seq, what: "lfg", pid: p.id, until: plus(s.currentDate, 1) };
  }

  function day(/** @type {any} */ s) {
    const x = box(s);
    if (!x || !x.d.made) return;
    const { d, n } = x;
    const today = s.currentDate;
    const rand = ctx.career.rand(`own-server:${today}`);
    // who left the team stays, who came joins; retired players go
    for (const p of mates(s, x)) if (!d.people.includes(p.id)) d.people.push(p.id);
    d.people = d.people.filter((/** @type {any} */ id) => (playerOf(s, id) || { retired: true }).retired !== true);
    // nobody answered: that is an answer too
    if (d.now && today > d.now.until) answer(s, { id: d.now.id, choice: "none", idle: true });
    const boom = svc("rl-boom");
    const wave = boom && typeof boom.factor === "function" ? boom.factor(s) : 1;
    const before = d.members;
    d.members = grow(d.members, targetOf(n.reach, d.mood) * wave, rand());
    mood(d, d.mood > 60 ? -0.35 : 0.15);
    // something new on the channels: some of the members go and look
    if (d.seen != null && n.made > d.seen) {
      const more = Math.max(1, Math.round(d.members * 0.012 * (n.made - d.seen)));
      const hub = svc("creator-hub");
      if (hub) hub.add(s, { youtube: more, twitch: Math.round(more * 0.6) });
      mood(d, 1.5);
      note(s, d, t(L("#updates: Dein neuer Inhalt bringt {n} neue Abos.", "#updates: your new content brings {n} new subscribers."), { n: nice(more) }), "good");
    }
    d.seen = n.made;
    const monday = new Date(today + "T00:00:00Z").getUTCDay() === 1;
    if (monday) {
      if (d.channels.includes("clips")) {
        const tok = svc("boostok");
        const more = Math.max(2, Math.round(d.members * 0.006 * (d.mood / 60)));
        if (tok && typeof tok.add === "function" && tok.add(s, more)) note(s, d, t(L("#clips: Fan-Clips bringen {n} Follower auf BoosTok.", "#clips: fan clips bring {n} followers on BoosTok."), { n: nice(more) }), "good");
      }
      if (d.mods && d.members >= PAID_FROM) {
        const cost = real(s, MOD_WAGE * d.mods);
        if (!ctx.career.money(-cost, t(L("Moderation deines Servers", "Moderators of your server")), s)) {
          d.mods--;
          note(s, d, t(L("Für die Moderation fehlte das Geld: Jemand hat aufgehört.", "There was no money for the moderators: one of them quit.")), "bad");
        }
      }
    }
    if (d.month !== today.slice(0, 7)) {
      d.month = today.slice(0, 7);
      if (d.channels.includes("vip")) {
        const pay = real(s, Math.round(d.members * 0.012 * 3 * (d.mood / 60)));
        if (pay > 0 && ctx.career.money(pay, t(L("Unterstützer deines Servers", "Supporters of your server")), s)) note(s, d, t(L("#supporters: {m} im letzten Monat.", "#supporters: {m} last month."), { m: "$" + nice(pay) }), "good");
      }
    }
    // a pro who knows the user looks in
    if (rand() < 0.12 && x.me) {
      const list = s.players.filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && p.id !== x.me.id && p.teamId >= 0 && !d.people.includes(p.id) && ctx.career.score(p.id, x.me.id, s) >= PRO_FROM);
      const p = list[Math.floor(rand() * list.length)];
      if (p) {
        d.people.push(p.id);
        d.members += Math.max(1, Math.round((Number(p.followers) || 0) * 0.0004));
        note(s, d, t(L("{name} ist deinem Server beigetreten.", "{name} joined your server."), { name: p.name }), "good");
      }
    }
    if (!d.now && today >= (d.quiet || today)) {
      const busy = 0.05 + 0.02 * d.channels.length + Math.min(0.08, d.members / 200000);
      const r = rand();
      if (r < busy) {
        trouble(s, x, rand);
        d.quiet = plus(today, 4);
      } else if (d.channels.includes("lfg") && r < busy + 0.16) {
        wants(s, x, rand);
        d.quiet = plus(today, 3);
      }
    }
    for (const g of GOALS) {
      if (d.members < g.at || d.have.includes(g.at)) continue;
      d.have.push(g.at);
      if (x.me) x.me.followers = Math.round((Number(x.me.followers) || 0) + g.at * 0.05);
      if (g.money) ctx.career.money(real(s, g.money), t(g.name), s);
      ctx.career.mail({ title: t(L("Dein Server: {g}", "Your server: {g}"), { g: t(g.name) }), body: t(L("{n} Leute sind jetzt auf {server}. Das spricht sich herum: Auch auf Y folgen dir mehr.", "{n} people are on {server} now. Word gets around: more people follow you on Y too."), { n: nice(d.members), server: d.name }) }, s);
      ctx.career.remember({ type: "own-server.goal", text: `${d.name}: ${g.name.en}`, players: x.me ? [x.me.id] : [], data: { at: g.at } }, s);
    }
    if (before - d.members > Math.max(20, before * 0.02)) note(s, d, t(L("{n} Leute sind gegangen: Die Stimmung ist schlecht.", "{n} people left: the mood is bad."), { n: nice(before - d.members) }), "bad");
    chat(s, x);
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  /** what the user does about what waits */
  function answer(/** @type {any} */ s, /** @type {any} */ q) {
    const x = box(s);
    const e = x && x.d.now;
    if (!e || (q.id && q.id !== e.id)) return { ok: false, error: t(L("Das ist schon erledigt.", "That is settled already.")) };
    const { d } = x;
    d.now = null;
    const p = e.pid != null ? playerOf(s, e.pid) : null;
    const name = p ? p.name : "";
    if (e.what === "lfg") {
      if (q.choice === "yes") {
        const rk = svc("ranked");
        const r = rk && rk.offer(e.pid, 2);
        if (!r) return { ok: false, error: t(L("{name} ist schon wieder weg.", "{name} is gone again."), { name }) };
        relate(x, e.pid, 1, "queued together", s);
        return { ok: true, text: t(L("{name} wartet in Ranked auf dich (2v2)", "{name} is waiting for you in ranked (2v2)"), { name }) };
      }
      if (!q.idle) relate(x, e.pid, -0.3, "no time to queue", s);
      return { ok: true, text: "" };
    }
    const def = TROUBLE[e.kind];
    if (q.choice === "ban") {
      mood(d, 4);
      d.members = Math.max(3, d.members - 1);
      if (p) relate(x, e.pid, 2, "stood up for him", s);
      note(s, d, t(L("Du hast {fan} gesperrt.", "You banned {fan}."), { fan: e.fan }), "good");
      return { ok: true, text: t(L("{fan} ist weg. Die anderen atmen auf.", "{fan} is gone. The others breathe a sigh of relief."), { fan: e.fan }) };
    }
    if (q.choice === "warn") {
      const good = ctx.career.rand(`own-server:warn:${e.id}`)() < (e.kind === "scam" ? 0.15 : 0.6);
      mood(d, good ? 5 : -def.bad / 2);
      if (p) relate(x, e.pid, good ? 1 : -1, "a warning", s);
      const text = t(good ? L("{fan} hat sich entschuldigt.", "{fan} apologised.") : L("{fan} macht einfach weiter.", "{fan} just goes on."), { fan: e.fan });
      note(s, d, text, good ? "good" : "bad");
      return { ok: true, text };
    }
    mood(d, -def.bad);
    if (p) relate(x, e.pid, -3, "left alone on the server", s);
    const text = t(L("Niemand hat etwas gegen {fan} gemacht. Einige sind gegangen.", "Nobody did anything about {fan}. Some people left."), { fan: e.fan });
    d.members = Math.max(3, Math.round(d.members * 0.985));
    note(s, d, text, "bad");
    return { ok: true, text };
  }

  function channel(/** @type {any} */ s, /** @type {any} */ q) {
    const x = box(s);
    const c = CHANNELS.find((y) => y.id === (q && q.id));
    if (!x || !x.d.made || !c || x.d.channels.includes(c.id)) return { ok: false, error: t(L("Den Kanal gibt es schon.", "That channel exists already.")) };
    if (x.d.members < c.at) return { ok: false, error: t(L("Ab {n} Mitgliedern", "From {n} members on"), { n: nice(c.at) }) };
    x.d.channels.push(c.id);
    mood(x.d, 2);
    return { ok: true, text: "#" + c.name };
  }
  function mod(/** @type {any} */ s, /** @type {any} */ q) {
    const x = box(s);
    if (!x || !x.d.made) return { ok: false, error: "" };
    const by = q && q.by < 0 ? -1 : 1;
    if (by > 0 && x.d.members < 50 * (x.d.mods + 1)) return { ok: false, error: t(L("Dafür ist der Server noch zu klein.", "The server is still too small for that.")) };
    x.d.mods = Math.max(0, Math.min(MODS, x.d.mods + by));
    return { ok: true };
  }
  /** an evening with the community @param {any} s */
  function night(s) {
    const x = box(s);
    if (!x || !x.d.made) return { ok: false, error: "" };
    const { d } = x;
    if (d.night && days(d.night, s.currentDate) < NIGHT_EVERY) return { ok: false, error: t(L("Der nächste geht ab dem {d}.", "The next one can be on {d}."), { d: plus(d.night, NIGHT_EVERY) }) };
    d.night = s.currentDate;
    const strong = d.channels.includes("voice") ? 1.5 : 1;
    const rand = ctx.career.rand(`own-server:night:${s.currentDate}`);
    const guests = d.people.map((/** @type {any} */ id) => playerOf(s, id)).filter(Boolean).map((/** @type {any} */ p) => ({ p, r: rand() })).sort((/** @type {any} */ a, /** @type {any} */ b) => a.r - b.r).slice(0, 3).map((/** @type {any} */ y) => y.p);
    mood(d, 9 * strong);
    const more = Math.max(3, Math.round(d.members * 0.025 * strong));
    d.members += more;
    for (const p of guests) relate(x, p.id, 1.2 * strong, "a community night", s);
    if (x.me) ctx.career.nudge(x.me, { mind: 1.5, fatigue: 2.5 }, "own-server: a community night");
    const text = t(guests.length ? L("Custom-Lobbys bis Mitternacht mit {names}: +{n} Mitglieder", "Custom lobbies until midnight with {names}: +{n} members") : L("Custom-Lobbys bis Mitternacht: +{n} Mitglieder", "Custom lobbies until midnight: +{n} members"), { names: guests.map((/** @type {any} */ p) => p.name).join(", "), n: nice(more) });
    note(s, d, "#voice-lounge: " + text, "good");
    return { ok: true, text };
  }

  function view(/** @type {any} */ s) {
    const x = box(s);
    if (!x) return null;
    const { d, n } = x;
    if (!d.made) return { made: false, owner: n.owner.name, reach: n.reach };
    const e = d.now;
    const p = e && e.pid != null ? playerOf(s, e.pid) : null;
    const next = GOALS.find((g) => !d.have.includes(g.at));
    return {
      made: true, name: d.name, members: d.members, mood: d.mood, mods: d.mods, modsMax: MODS, wage: d.members >= PAID_FROM ? real(s, MOD_WAGE * d.mods) : 0, paidFrom: PAID_FROM,
      trend: Math.sign(Math.round(targetOf(n.reach, d.mood) - d.members)),
      channels: CHANNELS.map((c) => ({ id: c.id, name: c.name, at: c.at, text: t(c.text), open: d.channels.includes(c.id), can: d.members >= c.at })),
      chat: d.chat.map((/** @type {any} */ c) => ({ who: c.who, pid: c.pid || null, text: t({ de: c.de, en: c.en }) })),
      now: !e ? null : e.what === "lfg" ? { id: e.id, what: "lfg", name: p ? p.name : "?" } : { id: e.id, what: "trouble", text: t(TROUBLE[e.kind].text, { fan: "@" + e.fan, name: p ? p.name : "" }) },
      people: d.people.map((/** @type {any} */ id) => playerOf(s, id)).filter(Boolean).map((/** @type {any} */ y) => ({ id: y.id, name: y.name, mate: y.teamId === s.userTeamId && s.userTeamId >= 0 })),
      log: d.log, next: next ? { name: t(next.name), at: next.at } : null, have: GOALS.filter((g) => d.have.includes(g.at)).map((g) => t(g.name)),
      nightIn: d.night ? Math.max(0, NIGHT_EVERY - days(d.night, s.currentDate)) : 0,
    };
  }
  ctx.ui.snapshot((/** @type {any} */ s) => (alive(s) && ctx.store.has(s) && store.get(s).made ? { now: !!store.get(s).now } : { now: false }));
  ctx.actions.register("view", () => safe("view", () => view(ctx.game.state()), null), { duringMatch: true });
  for (const [name, f] of /** @type {[string, Function][]} */ (Object.entries({ create, answer, channel, mod, night }))) ctx.actions.register(name, (/** @type {any} */ q) => f(ctx.game.state(), q || {}), { saves: true });
  ctx.services.provide("own-server", { view: (/** @type {any} */ s) => view(s), day: (/** @type {any} */ s) => day(s) });
};
Object.assign(module.exports, { targetOf, grow, CHANNELS, GOALS, TROUBLE });
