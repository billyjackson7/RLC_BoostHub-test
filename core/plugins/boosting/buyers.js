// @ts-check
"use strict";

/**
 * Account buyers (2026-12-31): with a high rank a stranger writes now and then and wants to buy the
 * user's own ranked account. Career money only, and all of it stays inside the career.
 *
 *  - Sold: a lot of money, but the rank is gone. The user starts on a new account and climbs again (ranked/main.js, boost.fresh).
 *  - It can go wrong: some never pay, and for a while it can come out (a ranked ban, bad press: "career-events").
 *  - Turned down: most leave it at that, some come back with more, some get cheeky.
 */
const M = require("./model");
const { L } = M;

const FROM = 15; // Champion I: nobody buys less
/** what an account is worth by its rank, in dollars of a career with real money */
const WORTH = /** @type {Record<number, number>} */ ({ 15: 500, 16: 650, 17: 850, 18: 1300, 19: 1800, 20: 2600, 21: 6000 });
const OFTEN = /** @type {Record<number, number>} */ ({ 15: 0.03, 18: 0.05, 21: 0.08 }); // a day, from this rank on
const REST = 30; // days without a new buyer after a sale
const WATCH = 12; // so many days it can come out
const DANGER = 0.02; // each of them
const BAN = 14;
const MORE = 1.2, BACK = 1.3;

/** the best of the three modes: { mode, tier } or null when no rank is worth buying @param {any} own @param {(mmr: number, mode: number) => any} rankOf */
function best(own, rankOf) {
  let top = null;
  for (const m of [2, 3, 1]) {
    if (own[m] == null) continue;
    const tier = rankOf(Number(own[m]), m).i;
    if (tier >= FROM && (!top || tier > top.tier)) top = { mode: m, tier };
  }
  return top;
}
const chanceFor = (/** @type {number} */ tier) => (tier < FROM ? 0 : Object.entries(OFTEN).reduce((c, [t, x]) => (tier >= Number(t) ? x : c), 0));
/** a known name makes the account dearer: up to twice as much @param {number} tier @param {number} fans @param {number} dice */
const priceFor = (tier, fans, dice) => Math.round(((WORTH[tier] || 0) * (1 + Math.min(1, Math.max(0, fans) / 500000)) * (0.85 + 0.35 * dice)) / 50) * 50;
/** does he pay: somebody without a single vouch is a real risk @param {number} vouches @param {number} dice */
const pays = (vouches, dice) => dice >= (vouches ? Math.max(0.03, 0.12 - vouches * 0.012) : 0.45);

const ASK = [
  L("Yo, verkaufst du deinen {rank}-Account? Ich zahl {pay}, sofort.", "Yo, are you selling your {rank} account? I pay {pay}, right now."),
  L("Hey, ich such ein Konto auf {rank}. {pay} für deins, und niemand erfährt davon.", "Hey, I'm looking for a {rank} account. {pay} for yours, and nobody finds out."),
  L("Bro, {pay} für dein Ranked-Konto. Du bist doch in zwei Wochen eh wieder oben.", "Bro, {pay} for your ranked account. You'll be back up in two weeks anyway."),
];
const BETTER = L("Ok, letztes Angebot: {pay}. Überleg's dir.", "Ok, last offer: {pay}. Think about it.");
const CHEEKY = [
  L("Dann halt nicht. So gut bist du eh nicht 🤡", "Then don't. You're not that good anyway 🤡"),
  L("Lol, in einem Monat bist du eh Diamant.", "Lol, you'll be Diamond in a month anyway."),
  L("Dein Pech. Ich frag deinen Mitspieler.", "Your loss. I'll ask your team-mate."),
];
const LATER = [
  L("Alter, ich hab 9 Matches verloren 😭 Wie hast du auf dem Rang gespielt?", "Dude, I lost 9 matches 😭 How did you play at that rank?"),
  L("Meine Freunde glauben mir kein Wort, aber der Rang sieht super aus 😎", "My friends don't believe a word, but the rank looks great 😎"),
];

/** @param {any} o the helpers of main.js */
module.exports = function makeBuyers(o) {
  const { ctx, t, rk, svc, plus, days, real, cash, tier, me, setting, tell, no, GONE, BUSY } = o;
  const list = (/** @type {any} */ d) => (Array.isArray(d.buyers) ? d.buyers : (d.buyers = []));
  const words = (/** @type {any} */ x) => ({ rank: tier(x.tier), pay: cash(x.pay), name: x.name });
  const says = (/** @type {any} */ s, /** @type {any} */ x, /** @type {"me"|"him"|"bot"} */ who, /** @type {any} */ text, tone = "") => {
    x.chat.push({ who, text: t(text, words(x)), date: s.currentDate, tone });
  };
  const on = (/** @type {any} */ s) => setting("offers", s) !== "off" && ctx.settings.get("buyers", s) !== false;

  function arrive(/** @type {any} */ s, /** @type {any} */ d, /** @type {() => number} */ rand) {
    const top = best(rk().own(s), rk().rankOf);
    if (!top) return null;
    const taken = [...d.offers, ...d.jobs, ...d.done, ...list(d)].map((x) => x.name);
    const free = M.NAMES.filter((n) => !taken.includes(n));
    const vouches = rand() < 0.35 ? 0 : 1 + Math.floor(rand() * 9);
    const x = {
      id: ++d.seq, name: free[Math.floor(rand() * free.length)] || "account_king", mode: top.mode, tier: top.tier,
      pay: real(s, priceFor(top.tier, Number((me(s) || {}).followers) || 0, rand())), vouches, age: vouches ? 60 + Math.floor(rand() * 1500) : 1 + Math.floor(rand() * 20),
      date: s.currentDate, open: plus(s.currentDate, 3 + Math.floor(rand() * 3)), asked: false, back: "", came: false, over: "", chat: /** @type {any[]} */ ([]),
    };
    says(s, x, "him", ASK[Math.floor(rand() * ASK.length)]);
    list(d).unshift(x);
    tell({ kind: "buyer", id: x.id, name: x.name, text: x.chat[0].text });
    return x;
  }

  /** @param {any} s @param {any} d @param {any} q { id, how: "sell" | "more" | "no" } */
  function answer(s, d, q) {
    const x = d && list(d).find((/** @type {any} */ y) => y.id === Number(q && q.id));
    if (!x || x.over || x.back) return no(GONE);
    const rand = ctx.career.rand(`boosting:buyer:${x.id}:${q.how}:${x.came}`);
    if (q.how === "more") {
      if (x.asked) return no(L("Du hast schon mehr verlangt.", "You asked for more already."));
      x.asked = true;
      says(s, x, "me", L("Leg noch was drauf.", "Add some more."));
      if (rand() < 0.4) {
        x.pay = Math.round((x.pay * MORE) / 50) * 50;
        says(s, x, "him", L("Na gut. {pay}, mehr hab ich nicht.", "Fine. {pay}, that's all I have."), "good");
      } else if (rand() < 0.35) {
        x.over = "gone";
        says(s, x, "him", CHEEKY[Math.floor(rand() * CHEEKY.length)], "bad");
      } else says(s, x, "him", L("{pay} oder gar nicht.", "{pay} or nothing."));
      return { ok: true };
    }
    if (q.how === "no") {
      says(s, x, "me", L("Nein, der bleibt bei mir.", "No, I'm keeping it."));
      const dice = rand();
      if (!x.came && dice < 0.4) x.back = plus(s.currentDate, 1 + Math.floor(rand() * 2));
      else {
        x.over = "no";
        if (dice < 0.75) says(s, x, "him", CHEEKY[Math.floor(rand() * CHEEKY.length)], "bad");
        else says(s, x, "him", L("Schade. Viel Glück noch.", "Too bad. Good luck."));
      }
      return { ok: true };
    }
    if (q.how !== "sell") return no(GONE);
    // (the rank he wants must still be there: it is the one he sees)
    const top = best(rk().own(s), rk().rankOf);
    if (!top || top.tier < x.tier) {
      x.over = "gone";
      says(s, x, "him", L("Du bist ja gar nicht mehr {rank}. Vergiss es.", "You aren't even {rank} any more. Forget it."), "bad");
      return { ok: true };
    }
    if (ctx.game.matchRunning() || rk().on(s)) return no(rk().on(s) ? L("Geh zuerst zurück auf dein eigenes Konto.", "Go back to your own account first.") : BUSY);
    const r = rk().fresh(s);
    if (!r.ok) return no(BUSY);
    says(s, x, "me", L("Ok, verkauft. Hier sind die Login-Daten.", "Ok, sold. Here's the login."));
    const paid = pays(x.vouches, rand());
    x.over = paid ? "sold" : "cheated";
    x.when = s.currentDate;
    if (paid) {
      ctx.career.money(x.pay, t(L("Ranked-Konto verkauft an {name}", "Ranked account sold to {name}"), { name: x.name }), s);
      d.earned += x.pay;
      says(s, x, "bot", L("{name} hat dir {pay} geschickt.", "{name} sent you {pay}."), "good");
    } else {
      says(s, x, "him", L("Danke für den Account 😂", "Thanks for the account 😂"), "bad");
      says(s, x, "bot", L("{name} hat dich blockiert und nicht bezahlt.", "{name} blocked you and did not pay."), "bad");
    }
    d.sold = { id: x.id, date: s.currentDate, tier: x.tier, paid, told: false };
    for (const y of list(d)) if (y !== x && !y.over) y.over = "gone";
    ctx.career.remember({ type: "boosting:sold", text: `sold the ranked account (tier ${x.tier})`, players: [s.userPlayerId], data: { paid, pay: paid ? x.pay : 0 } }, s);
    ctx.log.info(`boosting: the own account (tier ${x.tier}) sold to ${x.name}: ${paid ? x.pay : "not paid"}`);
    return paid
      ? { ok: true, tone: "good", text: t(L("Konto verkauft: {pay} für dich. In Ranked startest du neu.", "Account sold: {pay} for you. In ranked you start again."), words(x)) }
      : { ok: true, tone: "bad", text: t(L("{name} hat nicht bezahlt. Dein Konto ist weg.", "{name} did not pay. Your account is gone."), words(x)) };
  }

  function day(/** @type {any} */ s, /** @type {any} */ d) {
    const today = s.currentDate;
    const rand = ctx.career.rand(`boosting:buyers:${today}`);
    for (const x of list(d)) {
      if (x.over) continue;
      if (x.back && today >= x.back) {
        Object.assign(x, { back: "", came: true, pay: Math.round((x.pay * BACK) / 50) * 50, open: plus(today, 3) });
        says(s, x, "him", BETTER);
        tell({ kind: "buyer", id: x.id, name: x.name, text: x.chat[x.chat.length - 1].text });
      } else if (!x.back && today > x.open) x.over = "late";
    }
    // what is over stays a week to read
    d.buyers = list(d).filter((/** @type {any} */ x) => !x.over || days(x.when || x.open, today) < 7).slice(0, 6);
    const sold = d.sold;
    if (sold) {
      const n = days(sold.date, today);
      const x = list(d).find((/** @type {any} */ y) => y.id === sold.id);
      if (n >= 3 && !sold.told && sold.paid && x) {
        sold.told = true;
        says(s, x, "him", LATER[Math.floor(rand() * LATER.length)]);
        tell({ kind: "buyer", id: x.id, name: x.name, text: x.chat[x.chat.length - 1].text });
      }
      const ev = svc("career-events");
      if (n > 0 && n <= WATCH && !sold.out && rand() < DANGER * (M.RISK[setting("risk", s)] || 1)) {
        sold.out = true;
        if (ev && typeof ev.ban === "function") ev.ban(s, BAN, "sold");
        tell({ kind: "buyer", id: sold.id, name: "Discord", text: t(L("Es ist aufgeflogen: Du hast dein Konto verkauft. {n} Tage kein Ranked.", "It came out that you sold your account. No ranked for {n} days."), { n: BAN }) });
      }
      if (n > REST) d.sold = null;
      return;
    }
    if (!on(s) || list(d).some((/** @type {any} */ x) => !x.over)) return;
    const ev = svc("career-events");
    if (ev && ev.rankedBlock(s)) return;
    const top = best(rk().own(s), rk().rankOf);
    const often = (M.OFTEN[setting("offers", s)] ?? M.OFTEN.normal) / M.OFTEN.normal;
    if (top && rand() < chanceFor(top.tier) * often) arrive(s, d, rand);
  }

  const view = (/** @type {any} */ d) => list(d).map((/** @type {any} */ x) => ({ id: x.id, name: x.name, mode: x.mode, tier: x.tier, rank: tier(x.tier), pay: x.pay, vouches: x.vouches, age: x.age, asked: x.asked, over: x.over, wait: !!x.back, chat: x.chat }));
  const open = (/** @type {any} */ d) => list(d).filter((/** @type {any} */ x) => !x.over && !x.back).length;
  return { answer, day, view, open, arrive };
};
Object.assign(module.exports, { FROM, WORTH, REST, WATCH, best, chanceFor, priceFor, pays });
