// @ts-check
"use strict";

/**
 * Boosting (Plxityyyy, 2026-12-29): strangers in Discord pay for a higher rank. The user takes a request, switches to the
 * client's account and plays ranked on it (ranked/boost.js); his own MMR stays. Career money only.
 *
 *  - A job has a rank to reach and a deadline. The money comes at the end, or half of it before (a little less then).
 *  - Every win makes the account stand out more (heat); a loss or a day of rest calms it. When it comes out, the account
 *    is gone, the user is banned from ranked (service "career-events", ban) and the career hears of it.
 *  - Clients with nobody behind them may not pay. A good name brings more of them, higher ranks and better prices.
 *  - The client writes while the job runs, and wants answers.
 *  - With a high rank strangers want to buy the user's own account (buyers.js).
 */
const M = require("./model");
const makeBuyers = require("./buyers");
const { L } = M;
const DAY = 864e5;
const HIDE = 12; // what hiding the connection costs for a job

module.exports = function activate(/** @type {any} */ ctx) {
  const store = ctx.store.define({ version: 1, defaults: () => ({ rep: 0, seq: 0, offers: [], jobs: [], done: [], bans: 0, earned: 0, on: null, hello: false }) });
  const t = (/** @type {any} */ x, /** @type {any} */ v) => ctx.t(x, v);
  const lang = () => safe("language", () => ctx.game.language(), "en");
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
  const rk = () => (svc("ranked") || {}).boost || null;
  const alive = (/** @type {any} */ s) => !!s && !s.kickoff && !!s.currentDate && Array.isArray(s.players) && ctx.career.isPlayer(s) && !!rk() && rk().ready(s);
  const me = (/** @type {any} */ s) => s.players.find((/** @type {any} */ p) => p && p.id === s.userPlayerId) || null;
  const playerOf = (/** @type {any} */ s, /** @type {any} */ id) => s.players.find((/** @type {any} */ p) => p && p.id === id) || null;
  const box = (/** @type {any} */ s) => (alive(s) ? store.get(s) : null);
  const setting = (/** @type {string} */ k, /** @type {any} */ s) => String(ctx.settings.get(k, s));
  /** the game's own economy counts in tens of a real one */
  const real = (/** @type {any} */ s, /** @type {number} */ n) => {
    const f = safe("economy", () => ctx.game.get("league", "realMoney"), null);
    return Math.round(n * (typeof f === "function" && !f(s) ? 10 : 1));
  };
  const cash = (/** @type {number} */ n) => "$" + Math.round(n).toLocaleString("en-US");
  const tier = (/** @type {number} */ i) => rk().nameOf(i, lang() === "de" ? "de" : "en");
  const date = (/** @type {string} */ iso) => {
    const [, m, d] = iso.split("-").map(Number);
    return lang() === "de" ? `${d}. ${["Jan", "Feb", "März", "April", "Mai", "Juni", "Juli", "Aug", "Sept", "Okt", "Nov", "Dez"][m - 1]}` : `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1]} ${d}`;
  };
  const no = (/** @type {any} */ x, /** @type {any} */ v) => ({ ok: false, error: t(x, v) });
  const GONE = L("Das ist nicht mehr aktuell.", "That is no longer open.");

  const wordsOf = (/** @type {any} */ x) => ({ from: tier(x.from), to: tier(x.to), pay: cash(x.pay), date: date(x.until), name: x.name });
  /** a line of the conversation with a client; what is said is kept as it was said */
  const say = (/** @type {any} */ s, /** @type {any} */ j, /** @type {"me"|"him"|"bot"} */ who, /** @type {any} */ text, /** @type {any} */ v, tone = "") => {
    j.chat.push({ who, text: t(text, { ...wordsOf(j), ...v }), date: s.currentDate, tone });
    if (j.chat.length > 40) j.chat.splice(0, j.chat.length - 40);
  };
  const tell = (/** @type {any} */ x) => safe("notice", () => ctx.ui.push("news", x), null);

  // ------------------------------------------------------------------ the requests

  function arrive(/** @type {any} */ s, /** @type {any} */ d, /** @type {() => number} */ rand) {
    const x = M.offer({ rand, own: rk().own(s), rankOf: rk().rankOf, rep: d.rep, taken: [...d.offers, ...d.jobs, ...d.done].map((y) => y.name) });
    if (!x) return null;
    const o = { ...x, id: ++d.seq, date: s.currentDate, open: plus(s.currentDate, 2 + Math.floor(rand() * 3)), until: plus(s.currentDate, x.days), pay: real(s, x.pay) };
    d.offers.unshift(o);
    tell({ kind: "offer", id: o.id, name: o.name, text: t(M.ASK[o.ask], wordsOf(o)) });
    return o;
  }

  /** @param {any} s @param {any} q { id, how: "yes" | "half" | "more" | "no" } */
  function answer(s, q) {
    const d = box(s);
    const o = d && d.offers.find((/** @type {any} */ x) => x.id === (q && q.id));
    if (!o) return no(GONE);
    const drop = () => (d.offers = d.offers.filter((/** @type {any} */ x) => x !== o));
    if (q.how === "no") return drop(), { ok: true };
    if (q.how === "more") {
      if (o.asked) return no(L("Du hast schon mehr verlangt.", "You asked for more already."));
      const yes = ctx.career.rand(`boosting:haggle:${o.id}`)() < M.haggles(d.rep, o.hurry);
      o.asked = true;
      if (!yes) {
        // some take it badly, most stay with their price
        if (ctx.career.rand(`boosting:gone:${o.id}`)() < 0.3) return drop(), { ok: true, text: t(L("{name} sucht sich jemand anderen.", "{name} is looking for somebody else."), { name: o.name }), tone: "bad" };
        return { ok: true, text: t(L("{name} bleibt bei {pay}.", "{name} stays at {pay}."), { name: o.name, pay: cash(o.pay) }) };
      }
      o.pay = Math.round(o.pay * 1.2);
      return { ok: true, text: t(L("{name} zahlt {pay}.", "{name} pays {pay}."), { name: o.name, pay: cash(o.pay) }), tone: "good" };
    }
    const lvl = M.LEVELS[M.levelOf(d.rep)];
    if (d.jobs.length >= lvl.jobs) return no(lvl.jobs === 1 ? L("Beende zuerst deinen Auftrag.", "Finish your job first.") : L("Mehr als {n} Aufträge gleichzeitig gehen nicht.", "More than {n} jobs at once do not work."), { n: lvl.jobs });
    const lo = rk().mmrOf(o.from, o.mode);
    const hi = rk().mmrOf(o.from + 1, o.mode);
    const mmr = Math.round(lo + (hi - lo) * (o.at - 0.3)); // (mmrOf stands three tenths into the rank)
    const half = q.how === "half";
    const j = { ...o, until: plus(s.currentDate, o.days), since: s.currentDate, mmr0: mmr, mmr, heat: 0, w: 0, l: 0, hidden: false, got: 0, chat: [], ask: null, record: null, last: null };
    if (half) j.pay = Math.round(j.pay * 0.9);
    drop();
    d.jobs.push(j);
    say(s, j, "him", M.ASK[o.ask]);
    say(s, j, "him", M.KINDS[/** @type {keyof typeof M.KINDS} */ (o.why)]);
    say(s, j, "me", half ? L("Ok, aber die Hälfte vorab.", "Ok, but half of it before.") : L("Mach ich.", "I'm in."));
    if (half) {
      j.got = Math.round(j.pay / 2);
      ctx.career.money(j.got, t(L("Vorauszahlung von {name}", "Paid up front by {name}"), { name: j.name }), s);
      say(s, j, "bot", L("{name} hat dir {m} geschickt.", "{name} sent you {m}."), { m: cash(j.got) }, "good");
    }
    say(s, j, "him", L("Schick dir die Login-Daten. Bitte nichts verkaufen 🙏", "Sending you the login. Please don't sell anything 🙏"));
    ctx.log.info(`boosting: job ${j.id} taken: ${j.mode}v${j.mode} tier ${j.from} (${mmr} MMR) to ${j.to}, ${j.pay}, ${j.days} days, ${j.vouches} vouches`);
    return { ok: true, job: j.id, text: t(L("Auftrag angenommen: {name} auf {to}", "Job accepted: {name} to {to}"), { name: j.name, to: tier(j.to) }), tone: "good" };
  }

  // ------------------------------------------------------------------ whose account is signed in

  const jobOf = (/** @type {any} */ d, /** @type {any} */ id) => (d ? d.jobs.find((/** @type {any} */ x) => x.id === Number(id)) : null) || null;
  const BUSY = L("Beende zuerst das laufende Match.", "Finish the running match first.");
  /** back to the user's own account @returns {boolean} false: a match on it is running */
  function out(/** @type {any} */ s, /** @type {any} */ d) {
    const r = rk().leave(s);
    if (!r.ok) return false;
    const j = jobOf(d, d.on);
    if (j && r.record) j.record = r.record;
    d.on = null;
    return true;
  }
  function login(/** @type {any} */ s, /** @type {any} */ q) {
    const d = box(s);
    const j = jobOf(d, q && q.id);
    if (!j) return no(GONE);
    if (d.on === j.id) return { ok: true };
    const block = svc("career-events") ? svc("career-events").rankedBlock(s) : null;
    if (block) return { ok: false, error: block.message };
    if (ctx.game.matchRunning() || (rk().on(s) && !out(s, d))) return no(BUSY);
    const r = rk().enter(s, { id: j.id, name: j.name, region: j.region, mode: j.mode, mmr: j.mmr, record: j.record });
    if (!r.ok) return no(BUSY);
    d.on = j.id;
    return { ok: true, text: t(L("Du bist jetzt auf dem Konto von {name}", "You are on {name}'s account now"), { name: j.name }), tone: "good" };
  }
  function logout(/** @type {any} */ s) {
    const d = box(s);
    if (!d) return no(GONE);
    if (ctx.game.matchRunning() || !out(s, d)) return no(BUSY);
    return { ok: true, text: t(L("Du bist wieder auf deinem eigenen Konto", "You are back on your own account")) };
  }
  /** a line through another country: the account stands out less */
  function hide(/** @type {any} */ s, /** @type {any} */ q) {
    const d = box(s);
    const j = jobOf(d, q && q.id);
    if (!j || j.hidden) return no(GONE);
    if (!ctx.career.money(-real(s, HIDE), t(L("VPN für einen Auftrag", "VPN for a job")), s)) return no(L("Dafür reicht dein Geld nicht.", "You do not have enough money."));
    j.hidden = true;
    say(s, j, "bot", L("VPN eingeschaltet: Das Konto fällt ab jetzt weniger auf.", "VPN switched on: from now on the account stands out less."), {}, "good");
    return { ok: true };
  }

  const buyers = makeBuyers({ ctx, t, rk, svc, plus, days, real, cash, tier, me, setting, tell, no, GONE, BUSY });
  const buyer = (/** @type {any} */ s, /** @type {any} */ q) => (box(s) ? buyers.answer(s, box(s), q) : no(GONE));

  // ------------------------------------------------------------------ how a job ends

  function end(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ j, /** @type {string} */ how, /** @type {number} */ rep, /** @type {string} */ words, stars = 0) {
    if (d.on === j.id) out(s, d);
    d.jobs = d.jobs.filter((/** @type {any} */ x) => x !== j);
    d.rep = Math.max(0, Math.round((d.rep + rep) * 10) / 10);
    d.done.unshift({ id: j.id, name: j.name, from: j.from, to: j.to, mode: j.mode, how, got: j.got, w: j.w, l: j.l, date: s.currentDate, words, stars });
    d.done.length = Math.min(d.done.length, 20);
    d.earned += Math.max(0, j.got);
    ctx.career.remember({ type: "boosting:" + how, text: `${j.name}: ${j.from} -> ${j.to}, ${how}`, players: [s.userPlayerId], data: { how, pay: j.got } }, s);
    ctx.log.info(`boosting: job ${j.id} over: ${how}, ${j.w}-${j.l}, ${j.got} earned, name ${d.rep}`);
  }
  /** the account has the rank */
  function reached(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ j) {
    const rand = ctx.career.rand(`boosting:end:${j.id}`);
    const rest = j.pay - j.got;
    if (!M.pays(j.vouches, rand)) {
      const words = t(L("Danke für den Rang, du Opfer 😂", "Thanks for the rank, sucker 😂"));
      end(s, d, j, "cheated", 0.5, words, 0);
      return { how: "cheated", name: j.name, pay: 0, text: t(L("{name} hat dich blockiert und nicht bezahlt.", "{name} blocked you and did not pay."), { name: j.name }) };
    }
    const early = days(s.currentDate, j.until);
    const tip = early >= 3 && rand() < 0.45 ? Math.round(j.pay * 0.12) : 0;
    j.got += rest + tip;
    ctx.career.money(rest + tip, t(L("Boosting: {name}", "Boosting: {name}"), { name: j.name }), s);
    const all = [L("Absolut irre. Das erzähl ich allen meinen Freunden.", "Absolutely insane. I'm telling all my friends."), L("Schnell und sauber, gerne wieder.", "Fast and clean, any time again."), L("{to}!! Danke danke danke", "{to}!! Thank you thank you thank you"), L("Alles gut, etwas mehr Updates wären nett gewesen.", "All good, some more updates would have been nice.")];
    const k = Math.floor(rand() * all.length);
    end(s, d, j, "done", M.repFor(j.from, j.to), t(all[k], wordsOf(j)), k === 3 ? 4 : 5);
    return { how: "done", name: j.name, pay: rest + tip, tip, text: t(tip ? L("{name} ist {to}: {pay} für dich, mit {tip} Trinkgeld.", "{name} is {to}: {pay} for you, with a {tip} tip.") : L("{name} ist {to}: {pay} für dich.", "{name} is {to}: {pay} for you."), { name: j.name, to: tier(j.to), pay: cash(rest + tip), tip: cash(tip) }) };
  }
  /** it came out: the account is gone, and the user is out of ranked for a while */
  function caught(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ j) {
    const len = M.banDays(d.bans);
    d.bans++;
    const back = j.got;
    if (back) ctx.career.money(-back, t(L("Rückzahlung an {name}", "Paid back to {name}"), { name: j.name }), s);
    j.got = 0;
    end(s, d, j, "caught", -3, t(L("MEIN KONTO IST GESPERRT", "MY ACCOUNT IS BANNED")), 1);
    // nobody else wants to be next
    for (const x of d.jobs) x.heat = Math.min(100, x.heat + 15);
    d.offers = [];
    const ev = svc("career-events");
    if (ev && typeof ev.ban === "function") ev.ban(s, len);
    return { how: "caught", name: j.name, pay: 0, text: t(L("Es ist aufgeflogen: Das Konto von {name} ist weg, und du bist {n} Tage für Ranked gesperrt.", "It came out: {name}'s account is gone, and you are banned from ranked for {n} days."), { name: j.name, n: len }) };
  }
  /** the user gives the account back before the rank is there */
  function quit(/** @type {any} */ s, /** @type {any} */ q) {
    const d = box(s);
    const j = jobOf(d, q && q.id);
    if (!j) return no(GONE);
    if (d.on === j.id && (ctx.game.matchRunning() || !out(s, d))) return no(BUSY);
    if (j.got) {
      if (!ctx.career.money(-j.got, t(L("Rückzahlung an {name}", "Paid back to {name}"), { name: j.name }), s)) return no(L("Du musst {m} zurückzahlen und hast nicht so viel.", "You have to pay {m} back and do not have that much."), { m: cash(j.got) });
      j.got = 0;
    }
    end(s, d, j, "quit", -1, t(L("Hat einfach aufgehört.", "Just stopped.")), 2);
    return { ok: true, text: t(L("Du hast das Konto von {name} zurückgegeben", "You gave {name}'s account back"), { name: j.name }) };
  }

  // ------------------------------------------------------------------ a match on it

  /** ranked tells of a finished match on a client's account; what comes back stands on the result screen */
  function played(/** @type {any} */ s, /** @type {any} */ ev) {
    const d = box(s);
    const j = jobOf(d, ev.id);
    if (!j) return null;
    const [a, b] = ev.score || [0, 0];
    j.mmr = ev.after;
    j[ev.won ? "w" : "l"]++;
    j.last = s.currentDate;
    j.heat = M.heatAfter(j.heat, { won: ev.won, by: Math.abs(a - b), streak: ev.streak, today: ev.today, hidden: j.hidden });
    const base = { id: j.id, name: j.name, from: j.from, to: j.to, toName: tier(j.to), heat: j.heat };
    if (ctx.career.rand(`boosting:caught:${j.id}:${j.w + j.l}`)() < M.danger(j.heat, setting("risk", s), d.bans)) return { ...base, end: caught(s, d, j) };
    if (ev.tier >= j.to) return { ...base, left: 0, end: reached(s, d, j) };
    const rand = ctx.career.rand(`boosting:talk:${j.id}:${j.w + j.l}`);
    if (ev.streak === -2) say(s, j, "him", L("Ähm, zweimal verloren? Alles ok bei dir?", "Um, lost twice? Are you ok?"), {}, "bad");
    else if (ev.streak === 4) say(s, j, "him", L("4 IN FOLGE 😳", "4 IN A ROW 😳"), {}, "good");
    if (!j.ask) {
      const pro = (ev.pros || []).map((/** @type {any} */ id) => playerOf(s, id)).find((/** @type {any} */ p) => p && !p.isUser);
      const kind = pro && rand() < 0.35 ? "known" : rand() < 0.16 ? ["hurry", "friend", "more"][Math.floor(rand() * 3)] : "";
      if (kind) ask(s, j, kind, pro);
    }
    return { ...base, left: Math.max(0, bound(j) - j.mmr) };
  }
  /** the MMR at which the rank begins */
  const bound = (/** @type {any} */ j) => {
    const r = rk().rankOf(rk().mmrOf(j.to, j.mode), j.mode);
    return r.lo;
  };

  function ask(/** @type {any} */ s, /** @type {any} */ j, /** @type {string} */ kind, /** @type {any} */ pro) {
    if ((j.asked || []).includes(kind)) return;
    const own = rk().own(s)[j.mode];
    if (kind === "hurry" && days(s.currentDate, j.until) < 4) return;
    if (kind === "more" && (j.to >= M.SSL || own == null || rk().rankOf(own, j.mode).i <= j.to)) return;
    j.asked = [...(j.asked || []), kind];
    const more = kind === "more" ? real(s, M.WORTH[j.to + 1]) : Math.round(j.pay * 0.15);
    j.ask = { kind, more, pid: pro ? pro.id : null, until: plus(s.currentDate, 2) };
    const v = { more: cash(more), next: kind === "more" ? tier(j.to + 1) : "", pro: pro ? pro.name : "" };
    say(s, j, kind === "known" ? "bot" : "him", M.TALK[kind].text, v);
    tell({ kind: "talk", id: j.id, name: kind === "known" ? pro.name : j.name, text: t(M.TALK[kind].text, { ...wordsOf(j), ...v }) });
  }
  /** @param {any} s @param {any} q { id, yes, idle } */
  function reply(s, q) {
    const d = box(s);
    const j = jobOf(d, q && q.id);
    const a = j && j.ask;
    if (!a) return no(GONE);
    j.ask = null;
    const rand = ctx.career.rand(`boosting:reply:${j.id}:${a.kind}`);
    const u = me(s);
    if (!q.idle) say(s, j, "me", M.TALK[a.kind][q.yes ? "yes" : "no"], { next: a.kind === "more" ? tier(Math.min(M.SSL, j.to + 1)) : "" });
    if (a.kind === "hurry") {
      if (q.yes) (j.until = plus(j.until, -2)), (j.pay += a.more);
      return { ok: true };
    }
    if (a.kind === "more") {
      if (q.yes) (j.to += 1), (j.pay += a.more), (j.until = plus(j.until, 3));
      return { ok: true };
    }
    if (a.kind === "friend") {
      if (q.yes) {
        const well = rand() < 0.6;
        j.heat = Math.max(0, Math.min(100, j.heat + (well ? -8 : 10)));
        say(s, j, "him", well ? L("Hat er geschluckt 😅", "He bought it 😅") : L("Er glaubt mir kein Wort...", "He doesn't believe a word..."), {}, well ? "good" : "bad");
      } else if (!q.idle) j.heat = Math.max(0, j.heat - 12), (j.rest = s.currentDate);
      return { ok: true };
    }
    // a pro who knows him: a friend keeps quiet, others talk
    const likes = a.pid != null && u ? Number(ctx.career.score(a.pid, u.id, s)) || 0 : 0;
    const quiet = rand() < (q.yes ? 0.55 : 0.35) + Math.max(-0.3, Math.min(0.4, likes / 100));
    if (a.pid != null && u) ctx.career.relate(a.pid, u.id, quiet ? -1 : -4, "boosting: recognised", s);
    if (!quiet) j.heat = Math.min(100, j.heat + 18);
    const p = playerOf(s, a.pid);
    say(s, j, "bot", quiet ? L("{pro} behält es für sich.", "{pro} keeps it quiet.") : L("{pro} hat es weitererzählt: Das Konto fällt jetzt mehr auf.", "{pro} told others: the account stands out more now."), { pro: p ? p.name : "?" }, quiet ? "good" : "bad");
    return { ok: true };
  }

  // ------------------------------------------------------------------ the days

  function day(/** @type {any} */ s) {
    const d = box(s);
    if (!d) return;
    const today = s.currentDate;
    const rand = ctx.career.rand(`boosting:${today}`);
    d.offers = d.offers.filter((/** @type {any} */ o) => o.open >= today);
    for (const j of d.jobs.slice()) {
      if (j.last !== plus(today, -1)) j.heat = Math.max(0, Math.round((j.heat - M.REST) * 10) / 10);
      if (j.ask && today > j.ask.until) reply(s, { id: j.id, yes: false, idle: true });
      if (today > j.until) {
        if (j.got) ctx.career.money(-j.got, t(L("Rückzahlung an {name}", "Paid back to {name}"), { name: j.name }), s);
        j.got = 0;
        end(s, d, j, "late", -2, t(L("Zu spät. Nie wieder.", "Too late. Never again.")), 1);
        tell({ kind: "end", id: j.id, name: j.name, text: t(L("Die Frist ist vorbei: {name} hat das Konto zurückgeholt.", "The deadline is over: {name} took the account back."), { name: j.name }) });
        continue;
      }
      if (days(today, j.until) === 1) say(s, j, "him", L("Morgen ist der letzte Tag!", "Tomorrow is the last day!"), {}, "bad");
      // the owner cannot keep his hands off it
      else if (j.w + j.l > 1 && !j.slip && rand() < 0.1) {
        const by = 25 + Math.floor(rand() * 25);
        j.slip = true;
        j.mmr -= by;
        if (d.on === j.id) rk().move(s, -by);
        else if (j.record && j.record.modes[j.mode]) j.record.modes[j.mode].mmr -= by;
        say(s, j, "him", L("Sorry, hab kurz selbst gespielt... minus {n} 🙈", "Sorry, I played a bit myself... minus {n} 🙈"), { n: by }, "bad");
      }
    }
    safe("buyers", () => buyers.day(s, d), null);
    const f = M.OFTEN[setting("offers", s)] ?? M.OFTEN.normal;
    const ev = svc("career-events");
    if (!f || (ev && ev.rankedBlock(s))) return;
    const lvl = M.LEVELS[M.levelOf(d.rep)];
    if (d.offers.length < lvl.open && rand() < f + M.levelOf(d.rep) * 0.08) arrive(s, d, rand);
  }
  ctx.events.on("game:day-advanced", (/** @type {any} */ e) => safe("day", () => day((e && e.state) || ctx.game.state()), null));

  // ------------------------------------------------------------------ the window

  function view(/** @type {any} */ s) {
    const d = box(s);
    if (!d) return null;
    const own = rk().own(s);
    const able = Object.keys(own).some((m) => own[m] != null && rk().rankOf(own[m], Number(m)).i > M.FIRST);
    // the first look: somebody is there at once
    if (able && !d.hello && setting("offers", s) !== "off") {
      d.hello = true;
      const rand = ctx.career.rand(`boosting:hello:${s.currentDate}`);
      for (let i = 0; i < 2; i++) arrive(s, d, rand);
    }
    const at = M.levelOf(d.rep);
    const next = M.LEVELS[at + 1] || null;
    const block = svc("career-events") ? svc("career-events").rankedBlock(s) : null;
    const show = (/** @type {any} */ x) => ({ id: x.id, name: x.name, region: x.region, mode: x.mode, from: x.from, to: x.to, fromName: tier(x.from), toName: tier(x.to), pay: x.pay, vouches: x.vouches, age: x.age, hurry: x.hurry });
    return {
      able, off: setting("offers", s) === "off", block: block ? block.message : "",
      level: { at, name: t(M.LEVELS[at].name), jobs: M.LEVELS[at].jobs, next: next ? { name: t(next.name), share: Math.max(0, Math.min(1, (d.rep - M.LEVELS[at].at) / (next.at - M.LEVELS[at].at))) } : null },
      buyers: buyers.view(d),
      earned: d.earned, bans: d.bans, on: d.on, hide: real(s, HIDE),
      offers: d.offers.map((/** @type {any} */ o) => ({ ...show(o), ask: t(M.ASK[o.ask], { ...wordsOf(o), date: date(plus(s.currentDate, o.days)) }), why: t(M.KINDS[/** @type {keyof typeof M.KINDS} */ (o.why)], { ...wordsOf(o), date: date(plus(s.currentDate, o.days)) }), days: o.days, asked: !!o.asked, open: days(s.currentDate, o.open) })),
      jobs: d.jobs.map((/** @type {any} */ j) => {
        const r = rk().rankOf(j.mmr, j.mode);
        const goal = bound(j);
        return {
          ...show(j), on: d.on === j.id, mmr: j.mmr, tier: r.i, div: r.div, goal, left: Math.max(0, goal - j.mmr), share: Math.max(0, Math.min(1, (j.mmr - j.mmr0) / Math.max(1, goal - j.mmr0))),
          w: j.w, l: j.l, heat: j.heat, hidden: j.hidden, got: j.got, days: days(s.currentDate, j.until), chat: j.chat,
          ask: j.ask ? { yes: t(M.TALK[j.ask.kind].yes, { next: tier(Math.min(M.SSL, j.to + 1)) }), no: t(M.TALK[j.ask.kind].no, wordsOf(j)) } : null,
        };
      }),
      done: d.done.map((/** @type {any} */ x) => ({ ...x, fromName: tier(x.from), toName: tier(x.to) })),
    };
  }
  ctx.ui.snapshot((/** @type {any} */ s) => {
    if (!alive(s)) return null;
    const d = ctx.store.has(s) ? store.get(s) : null;
    return { on: d ? d.on : null, n: d ? d.offers.length + d.jobs.filter((/** @type {any} */ j) => j.ask).length + buyers.open(d) : 0 };
  });
  ctx.actions.register("view", () => safe("view", () => view(ctx.game.state()), null), { duringMatch: true });
  for (const [name, f] of /** @type {[string, Function][]} */ (Object.entries({ answer, login, logout, hide, quit, reply, buyer }))) ctx.actions.register(name, (/** @type {any} */ q) => f(ctx.game.state(), q || {}), { saves: true });
  ctx.services.provide("boosting", { played, view, day, active: (/** @type {any} */ s) => alive(s) && setting("offers", s) !== "off" });
};
