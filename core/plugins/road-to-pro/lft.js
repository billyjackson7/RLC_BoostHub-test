"use strict";

/**
 * "Looking for team": what a player without a club writes on Y and in the Discord's #lft. Every post is put together from
 * what is true of this career (age, region, MMR, results, the scouts' estimate, the role), a sentence for each, the way
 * people in the scene write such posts. The same number gives the same post, so the page shows what will be sent.
 */

const { seeded, daysBetween } = require("./logic");
const { rankShort } = require("./ranks");

/** days one post is read, and until the next one */
const DAYS = 14;
/** letters of a post at most */
const MOST = 260;
const T = (de, en) => ({ de, en });

const OPEN = {
  young: [
    T("LFT ({region}). Bin {age}, noch ohne Org, aber ich stecke jeden Tag Stunden rein.", "LFT ({region}). I'm {age}, no org yet, but I put the hours in every day."),
    T("{age} Jahre alt, suche ein Team in {region}. Meine erste richtige Saison, ich will lernen und gewinnen.", "{age}yo looking for a team in {region}. First real season for me, here to learn and to win."),
    T("Suche mein erstes festes Team in {region}. {age} Jahre, motiviert und jeden Tag online.", "Looking for my first proper team in {region}. {age} years old, motivated and online every day."),
  ],
  usual: [
    T("LFT für die nächsten {region}-Opens.", "LFT for the upcoming {region} Opens."),
    T("Offiziell LFT ({region}).", "Officially LFT ({region})."),
    T("Free Agent und auf der Suche nach einem ernsthaften 3v3-Team für den nächsten Split.", "Free agent looking for a serious 3s team for the next split."),
    T("Suche ein Team in {region}. Auch gerne zwei Leute, denen noch der Dritte fehlt.", "Looking for a team in {region}. Two people who still need a third is fine too."),
  ],
  before: [
    T("Meine Zeit bei {club} ist vorbei, ich bin also wieder LFT ({region}).", "My time with {club} is over, so I'm LFT again ({region})."),
    T("Wieder Free Agent nach {club}. Ich suche das nächste Team, mit dem ich etwas aufbauen kann.", "Free agent again after {club}. Looking for the next team I can build something with."),
  ],
  duo: [T("{mate} und ich suchen einen Dritten und eine Org in {region}.", "{mate} and I are looking for a third and an org in {region}."), T("Duo LFT ({region}): {mate} und ich. Wir spielen zusammen und unterschreiben zusammen.", "Duo LFT ({region}): {mate} and me. We play together and we sign together.")],
  trio: [T("{team} sucht eine Org ({region}). Wir sind komplett und bleiben zusammen.", "{team} are looking for an org ({region}). The roster is complete and we stay together."), T("Fertiges Trio sucht eine Org für den nächsten Split: {team}, {region}.", "Full trio looking for an org for the next split: {team}, {region}.")],
};
const SKILL = [
  T("{two} in 2s, {three} in 3s, ich spiele jeden Tag.", "{two} in 2s, {three} in 3s, grinding every day."),
  T("Gerade bei {two} in 2s.", "Sitting at {two} in 2s right now."),
  T("Peak {peak}, in 3s aktuell {three}.", "Peak {peak}, currently {three} in 3s."),
  T("{rank} in 3s ({three}), dazu {two} in 2s.", "{rank} in 3s ({three}) and {two} in 2s."),
];
const RESULT = {
  won: [T("Gerade {event} gewonnen.", "Just won {event}."), T("Komme von einem Sieg bei {event}.", "Coming off a win at {event}.")],
  deep: [T("Komme von einer Top {place} bei {event}.", "Coming off a Top {place} at {event}."), T("Zuletzt Top {place} bei {event}, da geht noch mehr.", "Last result was Top {place} at {event} and there is more in the tank.")],
  ranked: [T("Diesen Monat ein Ranked-Turnier in {rank} gewonnen.", "Won a {rank} Ranked tournament this month.")],
  streak: [T("{w} der letzten {n} Matches gewonnen.", "Won {w} of my last {n}.")],
  scouts: [T("Die Scouts sehen mich bei etwa {est} Overall.", "Scouts have me at around {est} overall.")],
  none: [T("Resultate mit einem Team fehlen mir noch, genau darum schreibe ich das.", "No team results to show yet, which is exactly why I'm posting this.")],
};
const ROLE = {
  Pressure: [T("Ich spiele am liebsten vorne und mache Druck, rotiere aber raus.", "Happiest up front putting pressure on, but I rotate out."), T("First Man, schnell und unangenehm für den Gegner.", "First man, fast and annoying to play against.")],
  Support: [T("Fühle mich als Second Man wohl und fülle, was das Team braucht.", "Comfortable as second man, I fill whatever the team needs."), T("Second Man, gutes Passspiel, kein Ego.", "Second man, good passing, zero ego.")],
  Anchor: [T("Ich sichere hinten ab und gebe wenig her.", "I'm the last man back and I don't give much away."), T("Starke Defensive, schnelle Umschaltmomente, die Tore dürfen andere machen.", "Strong defence, quick transitions, others can have the goals.")],
};
const CLOSE = {
  young: [T("Unter der Woche nach der Schule, am Wochenende den ganzen Tag. DMs sind offen.", "After school on weekdays, all day at the weekend. DMs open."), T("RTs helfen mir sehr.", "RTs would help a lot.")],
  usual: [
    T("Gute Comms, Replays liegen bereit, DMs offen.", "Good comms, replays ready, DMs open."),
    T("Abends und am Wochenende frei. Schreibt mir für Tryouts.", "Free evenings and weekends, hit my DMs for tryouts."),
    T("Tryout-Scrims jederzeit.", "Down to run tryout scrims whenever."),
    T("Kein Drama, ich will nur spielen. RTs sind nett.", "No drama, just want to compete. RTs appreciated."),
  ],
};

/** what is true of this career right now. more: { est: "57–66" or a number, club: the last club } */
function facts(r, more = {}) {
  const two = Math.round(Number(r.mmrNow?.[2] || r.mmr2 || r.mmr) || 0), three = Math.round(Number(r.mmrNow?.[3] || r.mmr3 || r.mmr) || 0);
  const near = (d) => d && r.day && daysBetween(d, r.day) <= 45;
  const cup = (r.archive || []).filter((a) => a && near(a.date)).map((a) => ({ event: a.title, won: Boolean(a.won), place: a.result?.points?.place || (a.won ? 1 : null), tier: a.tier })).filter((a) => a.won || (a.place && a.place <= 16 && a.tier !== "G"))[0] || null;
  const deep = (r.deep || []).find((x) => x && x.p === 1 && near(x.d));
  const film = (r.film || []).slice(0, 20), won = film.filter((x) => x.w).length;
  return {
    region: String(r.region || "EU"), age: Number(r.age) || 16, two, three, peak: Math.round(Math.max(Number(r.peakMmr) || 0, two)), rank: rankShort(three, 3),
    role: ROLE[r.life?.role] ? r.life.role : "Support", mates: (r.stack || []).slice(0, 2), team: r.teamName || null, club: more.club || null, est: more.est || null,
    cup, deep: deep ? { ssl: "SSL", gc: "GC", champion: "Champ" }[deep.f] || null : null, streak: film.length >= 10 && won / film.length >= 0.6 ? { w: won, n: film.length } : null,
  };
}

/** the parts of post number n: [{ text: { de, en }, vars }] */
function parts(r, n = 0, more = {}) {
  const f = facts(r, more), rand = seeded(`lft:${r.since}:${r.lft?.times || 0}`);
  const from = Math.floor(rand() * 12) + n; // the next number takes the next wording, never the same one again at once
  const pick = (list, step = 0) => list[(from + step) % list.length];
  const young = f.age <= 15, out = [];
  const add = (text, vars) => out.push({ text, vars });
  const kind = f.mates.length === 2 ? "trio" : f.mates.length === 1 ? "duo" : f.club ? "before" : young ? "young" : "usual";
  add(pick(kind === "trio" && !f.team ? OPEN.usual : OPEN[kind]), { region: f.region, age: f.age, club: f.club, mate: f.mates[0], team: f.team });
  if (f.two && f.three) add(pick(SKILL), { two: f.two, three: f.three, peak: f.peak, rank: f.rank });
  const res = [];
  if (f.cup) res.push(f.cup.won ? [RESULT.won, { event: f.cup.event }] : [RESULT.deep, { event: f.cup.event, place: f.cup.place }]);
  if (f.deep) res.push([RESULT.ranked, { rank: f.deep }]);
  if (f.streak) res.push([RESULT.streak, f.streak]);
  if (f.est) res.push([RESULT.scouts, { est: f.est }]);
  if (!res.length && young) res.push([RESULT.none, {}]);
  if (res.length) {
    const [list, vars] = f.cup && n % 2 === 0 ? res[0] : res[from % res.length];
    add(pick(list, 1), vars);
  }
  add(pick(ROLE[f.role], 1), {});
  add(pick(young ? [...CLOSE.young, ...CLOSE.usual.slice(1, 3)] : CLOSE.usual, 2), {});
  // a post on Y is short: the last sentences go first when names of cups and teams make it long
  const size = () => Math.max(...["de", "en"].map((l) => write(out, (text, vars) => fill(text[l], vars)).length));
  while (out.length > 3 && size() > MOST) out.pop();
  return out;
}

const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v && v[k] != null ? String(v[k]) : ""));
/** the whole post; say: how a sentence becomes text (the language packs), else English */
const write = (list, say = (text, vars) => fill(text.en, vars)) => list.map((x) => say(x.text, x.vars)).join(" ").replace(/\s+/g, " ").trim();
/** the same in the Discord: small letters, no full stop at the end, names and numbers as they are */
const discord = (r, n = 0, more = {}) => parts(r, n, more).map((x) => fill(x.text.en.toLowerCase(), x.vars)).join(" ").replace(/\.$/, "");

module.exports = { DAYS, facts, parts, write, discord };
