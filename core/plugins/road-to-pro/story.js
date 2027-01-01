"use strict";

/**
 * What an entry of the story's timeline knows besides its line: what happened, what the player answered and what came
 * of it. life.js note() writes the line (`text`, older versions of the hub read only that); these fields go on top:
 *
 *   eventType    "rumor" | "cup" | "trial" | "contract" | "team" | "form" (the picture in front of it)
 *   headline     what it was about (none: the line itself), eventText: the event in its own words
 *   choiceLabel  the player's answer
 *   effects      [{ id, by, who? }] what really changed in the save: measured before and after, never made up
 *   outcome      what came of it, in one line
 *   followUp     { date, text } what the days after brought; `open` is the club or teammate it waits for
 *
 * Everything is written in English, like every line of the save; words.js has the German, the language packs the rest.
 */

const RUMOUR = "Rumour about you", CONTRACT = "Contract offer";
const OVER = "The rumour is over.", NEWS = "It is in the Discord news.", NOTHING = "Nothing came of it.";
const clubIn = (text) => (/^(.+) interested in /.exec(String(text || "")) || [])[1] || null;

// ------------------------------------------------------------------ what an answer changed

function measure(r) {
  const l = r.life || {};
  return {
    buzz: r.standing?.buzz || 0, chem: r.chem ?? 50, coach: l.clubForm ?? 50, energy: l.energy ?? 100, tilt: l.tilt || 0, cash: r.cash || 0,
    trust: Object.fromEntries(Object.entries(l.links || {}).map(([k, x]) => [k, { who: x.name, n: x.trust ?? 50 }])),
  };
}
function changes(was, now) {
  const out = [];
  for (const id of ["buzz", "chem", "coach", "energy", "tilt", "cash"]) {
    const by = Math.round((now[id] - was[id]) * 10) / 10;
    if (by) out.push({ id, by });
  }
  for (const [k, x] of Object.entries(now.trust)) {
    const by = Math.round((x.n - (was.trust[k]?.n ?? 50)) * 10) / 10;
    if (by) out.push({ id: "trust", by, who: x.who });
  }
  return out;
}

// ------------------------------------------------------------------ the events that wait for an answer

/** the event the player answers with `q`, as it stands before the answer; null: nothing was asked */
function asked(r, q) {
  const l = r.life || {};
  if (["confirmNews", "correctNews", "silence"].includes(q.type) && l.rumor) {
    const silent = q.type === "silence", club = clubIn(l.rumor.text);
    return { eventType: "rumor", headline: RUMOUR, eventText: l.rumor.text, choiceLabel: silent ? "No comment" : q.type === "confirmNews" ? "Confirm" : "Correct it", outcome: silent ? OVER : NEWS, ...(club ? { open: "club:" + club } : {}) };
  }
  if ((q.type === "resolvePoach" || q.type === "delay") && r.poach) {
    const { mate, suitor } = r.poach, later = q.type === "delay", stay = q.choice === "keep";
    return { eventType: "team", headline: "Offer for your teammate", eventText: `${suitor} want ${mate} for a tryout`, choiceLabel: later ? "Finish the cups first" : stay ? "Talk them into staying" : "Let them go", outcome: later ? `${mate} stays for now` : stay ? `${mate} stays with you` : `${mate} leaves the team`, ...(later ? { open: "mate:" + mate } : {}) };
  }
  if (q.type === "resolveOutgrow" && r.dilemma) {
    const { mate, mateMmr } = r.dilemma, go = q.choice === "peaceful";
    return { eventType: "team", headline: "Your team waits for a decision", eventText: `${mate} has ${mateMmr} MMR, you have ${r.mmr}`, choiceLabel: go ? "Part as friends" : q.choice === "keep" ? "Stay together" : "Decide after the next cup", outcome: go ? `${mate} leaves the team` : q.choice === "keep" ? `${mate} stays with you` : `${mate} stays for now` };
  }
  if (q.type === "acceptOrgOffer" || q.type === "declineOrgOffer") {
    const all = r.orgPickupOffers || [], list = q.type === "acceptOrgOffer" ? all.filter((o) => o.id === q.offerId) : all;
    const eventText = `${list.map((o) => o.orgName).join(", ")} want to sign your team`;
    // (a signing has a line of its own, and that says more than "offer")
    if (list.length) return q.type === "acceptOrgOffer" ? { eventType: "contract", eventText, choiceLabel: "Accept" } : { eventType: "contract", headline: CONTRACT, eventText, choiceLabel: "Decline" };
  }
  return null;
}
/** before an answer: what was asked and how things stand */
const before = (r, q) => ({ event: asked(r, q || {}), was: measure(r) });
/** after it: the fields for its entry */
function after(r, b) {
  const effects = changes(b.was, measure(r));
  return { ...(b.event || {}), ...(effects.length ? { effects } : {}) };
}
/** the line of an answered event, for whoever reads nothing but lines */
const line = (x) => [x.headline, x.choiceLabel].join(" · ");

// ------------------------------------------------------------------ what came later

/** the days after: a note for every answer that still waits for this club or teammate; `done`: it waits no longer */
function follow(r, open, text, done = true) {
  for (const x of r.life?.notes || []) {
    if (x.open !== open) continue;
    x.followUp = { date: r.day, text };
    if (done) delete x.open;
  }
}

const LATER = { "invite-lapsed": NOTHING, "trial-lapsed": NOTHING, "offer-lapsed": NOTHING, "invite-declined": NOTHING, "offer-refused": NOTHING, "trial-failed": "Trial not passed" };
/**
 * Something happened between the player and a club (main.js remember()): it is the follow-up of an earlier answer, and
 * an answer to an invitation, a trial or a contract gets its own entry.
 * @param {(text: string, more: any) => void} note writes an entry @param {any} d the road: invite, trial and offer still stand
 */
function club(r, d, kind, x, note) {
  const name = x?.club, open = "club:" + name;
  if (!name || !r.life) return;
  if (kind === "trial-passed") follow(r, open, "Trial passed", false);
  else if (kind === "signed") follow(r, open, `${name} signed you`);
  else if (LATER[kind]) follow(r, open, LATER[kind]);
  const away = `${name} will stay away for 30 days.`;
  const say = (more) => note(line(more), more);
  if (kind === "invite-accepted") say({ eventType: "trial", headline: "Invitation to a trial", eventText: `${name} invite you to a trial`, choiceLabel: "Accept", outcome: "The trial can begin.", open });
  else if (kind === "invite-declined" && !d.invite) say({ eventType: "trial", headline: "Trial", eventText: `Trial with ${name}`, choiceLabel: "Walk away", outcome: away });
  else if (kind === "invite-declined") say({ eventType: "trial", headline: "Invitation to a trial", eventText: `${name} invite you to a trial`, choiceLabel: "Decline", outcome: away });
  else if (kind === "offer-refused") say({ eventType: "contract", headline: CONTRACT, eventText: `${name} want to sign you`, choiceLabel: "Decline", outcome: away });
  else if (kind === "signed" && x.via === "trial") {
    // the signing wrote its own line already
    const own = r.life.notes.find((n) => n.date === r.day && String(n.text).startsWith(`Signed with ${name} · `));
    if (own) Object.assign(own, { eventType: "contract", eventText: `${name} want to sign you`, choiceLabel: "Accept" });
  }
}

// ------------------------------------------------------------------ for the pages

const SORTS = [
  ["cup", / · (Champion|Top \d+)$|not entered|^Withdrawn on transfer|^Registration withdrawn|^Updated roster|performance bonus$/],
  ["trial", / [✓×]$|\btrial\b|[Tt]ryout/],
  ["contract", /^Signed with|contract|^Moved to|free agent market|personal reserve offer|^Posted: looking/],
  ["form", /^(Overall|Break|Practice|Fatigue|Mentored|Role|Private test|Three-day plan)|prepared for 3 days$/],
  ["team", /joined your stack|[Pp]ractice|armband|^Roster|^New roster|^Reserve|listing$|^Looking for|booked|^Tomorrow|^Recommended|^Thanked|another offer/],
];
/** what an entry of an older version can only have been: its line says no more, but that much is certain */
function old(text) {
  let m;
  if (text === "No comment") return { eventType: "rumor", headline: RUMOUR, choiceLabel: "No comment" };
  if ((m = /^(.+ interested in .+) · confirmed$/.exec(text))) return { eventType: "rumor", headline: RUMOUR, eventText: m[1], choiceLabel: "Confirm" };
  if ((m = /^Clarification: no deal signed\. (.+)$/.exec(text))) return { eventType: "rumor", headline: RUMOUR, eventText: m[1], choiceLabel: "Correct it" };
  if ((m = /^Interest expired · (.+)$/.exec(text))) return { eventType: "rumor", headline: RUMOUR, eventText: m[1], choiceLabel: "No answer", outcome: OVER };
  return { eventType: (SORTS.find(([, re]) => re.test(text)) || ["note"])[0] };
}

const LABEL = {
  buzz: { de: "Bekanntheit", en: "Buzz" }, chem: { de: "Teamchemie", en: "Team chemistry" }, coach: { de: "Vertrauen des Coachs", en: "Coach's confidence" },
  energy: { de: "Energie", en: "Energy" }, tilt: { de: "Frust", en: "Tilt" }, cash: { de: "Geld", en: "Money" }, trust: { de: "Vertrauen", en: "Trust" },
};
/** a saved entry as a page shows it @param {(text: any) => any} say words.js */
function entry(x, say) {
  // an entry of the first versions was the bare line
  const n = typeof x === "string" ? { text: x } : x || {}, text = String(n.text ?? "");
  const more = n.eventType ? n : { ...old(text), ...(Array.isArray(n.effects) ? { effects: n.effects } : {}) };
  const sign = (by) => (by > 0 ? "+" : "−") + Math.abs(by).toLocaleString("en-US");
  const list = (Array.isArray(more.effects) ? more.effects : []).filter((e) => e && LABEL[e.id] && Number(e.by));
  return {
    date: n.date || null, type: more.eventType || "note", text: say(more.headline || text),
    about: more.eventText ? say(more.eventText) : null, choice: more.choiceLabel ? say(more.choiceLabel) : null, outcome: more.outcome ? say(more.outcome) : null,
    effects: list.map((e) => ({ label: LABEL[e.id], who: e.who || null, delta: e.id === "cash" ? sign(e.by).replace(/^./, "$&$$") : sign(e.by), tone: (e.id === "tilt" ? e.by < 0 : e.by > 0) ? "up" : "down" })),
    followUp: n.followUp?.text ? { date: n.followUp.date || null, text: say(n.followUp.text) } : null,
  };
}

module.exports = { RUMOUR, OVER, before, after, line, follow, club, entry };
