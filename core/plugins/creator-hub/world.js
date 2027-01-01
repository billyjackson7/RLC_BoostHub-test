"use strict";

/**
 * What the others make: the videos on YouTube's start page and who is live on Twitch today. Nothing of it is kept in
 * the save: the same day of the same career always gives the same ones (rand). What the user does with it is:
 * who they follow, what they liked, whom they wrote to.
 *
 *  - The league's channel has the highlights of every match that was really played, and broadcasts today's matches.
 *  - Creators (core/data/creators.json) and pros of the career post and stream by their size.
 *  - During a boom (plugin rl-boom) the big streamer who plays Rocket League stands on top of both.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const DAYS = 12;
const LEAGUE = { kind: "league", id: "rl", name: "Rocket League Esports", handle: "rlesports", size: 1250000 };

/** by the creator's style; {me} only when the user has made a name */
const TITLES = /** @type {Record<string, any[]>} */ ({
  coach: [L("Der eine Fehler, der dich in Champ festhält", "The one mistake that keeps you in Champ"), L("So verteidigst du wie ein Pro", "How to defend like a pro"), L("Ich habe 10 Gold-Spieler trainiert", "I coached 10 Gold players"), L("Boost-Management in 8 Minuten", "Boost management in 8 minutes")],
  analyst: [L("Warum {club} gerade alle schlägt", "Why {club} is beating everyone right now"), L("Was die Statistik über {pro} sagt", "What the numbers say about {pro}"), L("Die Rotation von {club} erklärt", "{club}'s rotation explained"), L("Ich habe 100 Replays von {pro} angesehen", "I watched 100 replays of {pro}")],
  hype: [L("ICH HABE {pro} IM 1V1 GETROFFEN", "I QUEUED INTO {pro} IN 1V1"), L("DAS KRASSESTE TOR DES JAHRES", "THE CRAZIEST GOAL OF THE YEAR"), L("24 Stunden bis Supersonic Legend", "24 hours to Supersonic Legend"), L("{club} hat mich eingeladen", "{club} invited me")],
  comedy: [L("Rocket League, aber jeder lügt", "Rocket League, but everybody lies"), L("Ich sage nur noch «What a save!»", "I only say \"What a save!\""), L("Mein Mitspieler ist {pro} und ich bin schuld", "My team-mate is {pro} and it's my fault"), L("Bronze-Spieler erklärt die RLCS", "Bronze player explains the RLCS")],
  freestyle: [L("Dieser Shot hat 6 Stunden gedauert", "This shot took 6 hours"), L("Triple Flip Reset im echten Match", "Triple flip reset in a real match"), L("Freestyle gegen {pro}", "Freestyling against {pro}")],
  caster: [L("Meine Tipps für die Saison", "My picks for the season"), L("Die 5 besten Spiele der Woche", "The 5 best games of the week"), L("{club}: Favorit oder Hype?", "{club}: favourites or hype?")],
  chill: [L("Ranked mit Zuschauern", "Ranked with viewers"), L("Alte Autos, neue Season", "Old cars, new season"), L("Ein ruhiger Abend in 2v2", "A calm evening in 2v2")],
  newcomer: [L("Ich spiele zum ersten Mal Rocket League", "I play Rocket League for the first time"), L("Wie kann man DAS treffen?", "How do you even hit THAT?"), L("Kann ein Pro mich in 24 Stunden trainieren?", "Can a pro train me in 24 hours?")],
  me: [L("Wer ist {me}?", "Who is {me}?"), L("{me}: das nächste grosse Talent?", "{me}: the next big talent?"), L("Ich habe die Replays von {me} analysiert", "I analysed {me}'s replays")],
  pro: [L("Meine Kamera und Controls", "My camera and controls"), L("Ranked 2v2 mit dem Team", "Ranked 2v2 with the team"), L("Ein Tag vor dem Turnier", "One day before the event"), L("Eure Fragen, meine Antworten", "Your questions, my answers")],
});
/** the big streamer's weeks with the game, in their order */
const STAR = [
  L("Ich spiele zum ersten Mal Rocket League", "I play Rocket League for the first time"), L("Warum hat mir das keiner gesagt? Das Spiel ist genial", "Why did nobody tell me? This game is genius"), L("Kann ein Pro mich in 24 Stunden trainieren?", "Can a pro train me in 24 hours?"),
  L("Ich fliege! (3 Sekunden lang)", "I can fly! (for 3 seconds)"), L("Raus aus Bronze oder ich lösche es", "Out of Bronze or I delete it"), L("Mein erstes Turnier. Es lief nicht gut", "My first tournament. It did not go well"), L("Ich gegen einen echten Pro", "Me against a real pro"), L("Ich träume schon von diesem Spiel", "I already dream of this game"),
];
const starTitle = (/** @type {number} */ day) => (day <= 0 ? STAR[0] : STAR[1 + ((day - 1) % (STAR.length - 1))]);
const LIVE = /** @type {Record<string, any[]>} */ ({
  pro: [L("Ranked bis Platz 1", "Ranked until top 1"), L("2v2 mit dem Team", "2v2 with the team"), L("Scrims vorbei, jetzt Ranked", "Scrims are over, ranked now"), L("1v1 gegen Zuschauer", "1v1 against viewers"), L("Solo Queue bis es wehtut", "Solo queue until it hurts"), L("3v3 mit dem Team", "3v3 with the team")],
  creator: [L("Road to SSL, Tag {n}", "Road to SSL, day {n}"), L("Wir schauen eure Replays an", "We watch your replays"), L("Community-Turnier mit Preisen", "Community tournament with prizes"), L("Custom Maps mit euch", "Custom maps with you"), L("Ranked 2v2: noch ein Sieg", "Ranked 2v2: one more win"), L("1v1 bis zum nächsten Rang", "1v1 until the next rank"), L("Ranked 3v3 am Abend", "Ranked 3v3 tonight"), L("Ranked mit euch im Chat", "Ranked with you in chat")],
  other: [L("Nur noch ein Game (gelogen)", "Just one more game (a lie)"), L("Was ist neu? + Rocket League später", "What's new? + Rocket League later")],
});
const CHAT = [
  L("wie macht er das", "how does he do that"), L("clip das!!", "clip that!!"), L("welche Sensitivity?", "what sensitivity?"), L("GG", "GG"), L("der war safe drin", "that was going in"),
  L("LETS GOOO", "LETS GOOO"), L("hi aus Zürich", "hi from Zurich"), L("wann spielst du 3v3?", "when do you play 3v3?"), L("dieses Setup...", "that setup..."), L("what a save!", "what a save!"), L("0 Boost und trotzdem Tor", "0 boost and still scores"),
];
const TALK = [
  L("Der Schnitt bei 4:20 ist unfassbar", "The cut at 4:20 is unreal"), L("Endlich erklärt das mal jemand richtig", "Finally somebody explains it properly"), L("Ich bin Gold und fühle mich angegriffen", "I'm Gold and I feel attacked"),
  L("Bitte mehr davon", "More of this please"), L("Wer schaut das vor dem Training?", "Who watches this before training?"), L("Der Algorithmus hat mich hergebracht und ich bleibe", "The algorithm brought me here and I'm staying"),
];

const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 864e5);
const back = (/** @type {string} */ iso, /** @type {number} */ n) => new Date(Date.parse(iso + "T00:00:00Z") - n * 864e5).toISOString().slice(0, 10);
/** a video of that age has this part of its views @param {number} age */
const grown = (age) => 1 - Math.pow(0.52, age + 0.6);

/**
 * @param {any} state
 * @param {{ rand: (salt: string) => () => number, creators: any[], me: { name: string, size: number, teamId: number, id: any, kind: string }, eventName: (f: any) => string, star?: any }} o
 */
function make(state, o) {
  const today = String(state.currentDate);
  const team = new Map((state.teams || []).filter(Boolean).map((/** @type {any} */ t) => [t.id, t]));
  const pros = (state.players || []).filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && p.id !== o.me.id && p.teamId >= 0 && (Number(p.followers) || 0) > 8000).sort((/** @type {any} */ a, /** @type {any} */ b) => b.followers - a.followers || a.id - b.id).slice(0, 60);
  const clubs = [...new Set(pros.slice(0, 24).map((/** @type {any} */ p) => p.teamId))].map((id) => team.get(id)).filter(Boolean);
  const proOf = (/** @type {any} */ p) => ({ kind: "player", id: p.id, name: p.name, handle: p.name, size: Math.round(p.followers * 0.5), club: (team.get(p.teamId) || {}).name || "" });
  const creatorOf = (/** @type {any} */ c) => ({ kind: "creator", id: c.id, name: c.name, handle: c.handle || c.name, size: Number(c.followers) || 0, style: c.style || "chill", focus: c.focus });
  /** @type {any[]} */
  const videos = [];
  const pick = (/** @type {any[]} */ list, /** @type {number} */ r) => list[Math.min(list.length - 1, Math.floor(r * list.length))];
  const put = (/** @type {any} */ v) => videos.push({ ...v, views: Math.max(12, Math.round(v.top * grown(v.age))) });

  // the league: what was really played, the big names first
  const size = (/** @type {any} */ f) => [f.homeId, f.awayId].reduce((n, id) => n + (Number((team.get(id) || {}).followers) || 0), 0);
  const played = (state.fixtures || []).filter((/** @type {any} */ f) => f && f.played && !f.kickoff && days(f.date, today) >= 0 && days(f.date, today) <= DAYS && team.has(f.homeId) && team.has(f.awayId));
  for (const f of played.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => size(b) - size(a)).slice(0, 12)) {
    const [a, b] = [team.get(f.homeId), team.get(f.awayId)];
    const won = f.homeWins > f.awayWins ? a : b;
    const r = o.rand(`yt:league:${f.id}`)();
    const mine = f.homeId === state.userTeamId || f.awayId === state.userTeamId;
    put({ id: `l${f.id}`, by: LEAGUE, title: { de: `${a.name} vs ${b.name} | ${o.eventName(f)}`, en: `${a.name} vs ${b.name} | ${o.eventName(f)}` }, age: days(f.date, today), top: 9000 + size(f) * 0.18 + r * 20000, secs: 420 + Math.round(r * 500), mine, cover: { image: "rlcsarena" + (1 + (Number(f.id) || 0) % 3), logo: won.logo || null } });
  }
  // creators and pros, each on their own days
  const known = o.me.size >= 5000;
  const makers = [...o.creators.filter((c) => c.focus === "rl" || c.style === "newcomer").map(creatorOf), ...pros.slice(0, 14).map(proOf)];
  for (const m of makers) {
    for (let age = 0; age <= DAYS; age++) {
      const day = back(today, age);
      const rand = o.rand(`yt:${m.kind}:${m.id}:${day}`);
      if (rand() > (m.kind === "player" ? 0.05 : 0.13)) continue;
      const about = m.kind === "player" ? "pro" : known && rand() < Math.min(0.3, o.me.size / 400000) ? "me" : m.style;
      const x = pick(TITLES[about] || TITLES.chill, rand());
      const pro = pick(pros, Math.pow(rand(), 2));
      const club = pick(clubs, Math.pow(rand(), 1.6));
      const fill = (/** @type {string} */ s) => s.replace("{me}", o.me.name).replace("{pro}", pro ? pro.name : "zen").replace("{club}", club ? club.name : "RLCS");
      const image = about === "coach" || about === "analyst" ? "guidepreview" : about === "caster" || about === "newcomer" || about === "me" ? "talk" + (1 + Math.floor(rand() * 2)) : about === "comedy" ? "rlcsarena" + (1 + Math.floor(rand() * 3)) : "solopreview";
      put({ id: `${m.kind[0]}${m.id}-${day}`, by: m, title: { de: fill(x.de), en: fill(x.en) }, age, top: m.size * (0.04 + rand() * 0.16) + 300, secs: 300 + Math.round(rand() * 1500), mine: about === "me", cover: { image, ...(image === "solopreview" ? { names: [m.name] } : {}) } });
      break;
    }
  }
  const star = o.star || null;
  if (star) for (let age = 0; age <= Math.min(1, star.day); age++) put({ id: `s${star.id}-${star.day - age}`, by: { kind: "star", id: star.id, name: star.name, handle: star.name, size: star.size }, title: starTitle(star.day - age), age, top: star.size * 0.2, secs: 1100, cover: { image: "talk1" } });

  // who is live now
  /** @type {any[]} */
  const live = [];
  const r = o.rand(`tw:${today}`);
  const now = (state.fixtures || []).filter((/** @type {any} */ f) => f && !f.kickoff && f.date === today && team.has(f.homeId) && team.has(f.awayId)).sort((/** @type {any} */ a, /** @type {any} */ b) => size(b) - size(a))[0];
  if (now) live.push({ id: "league", by: LEAGUE, title: { de: `${o.eventName(now)}: ${team.get(now.homeId).name} vs ${team.get(now.awayId).name}`, en: `${o.eventName(now)}: ${team.get(now.homeId).name} vs ${team.get(now.awayId).name}` }, viewers: Math.round(14000 + size(now) * 0.09 + r() * 9000), rl: true });
  if (star) live.push({ id: `star${star.id}`, by: { kind: "star", id: star.id, name: star.name, handle: star.name, size: star.size }, title: starTitle(star.day + 1), viewers: Math.round(star.size * 0.012 * (0.7 + r() * 0.5)), rl: true });
  for (const m of [...o.creators.map(creatorOf), ...pros.slice(0, 30).map(proOf)]) {
    const rand = o.rand(`tw:${m.kind}:${m.id}:${today}`);
    if (rand() > (m.kind === "player" ? 0.22 : m.focus === "rl" ? 0.3 : 0.16)) continue;
    const kind = m.kind === "player" ? "pro" : m.focus === "rl" ? "creator" : "other";
    const x = pick(LIVE[kind], rand());
    const n = String(1 + Math.floor(rand() * 90));
    live.push({ id: `${m.kind}${m.id}`, by: m, title: { de: x.de.replace("{n}", n), en: x.en.replace("{n}", n) }, viewers: Math.max(8, Math.round(m.size * (m.focus === "rl" || m.kind === "player" ? 0.006 : 0.0016) * (0.5 + rand()))), rl: kind !== "other" || x === LIVE.other[0] });
  }
  const key = (/** @type {any} */ v) => v.views * Math.pow(0.82, v.age);
  return { videos: videos.sort((a, b) => key(b) - key(a)).slice(0, 40), live: live.sort((a, b) => b.viewers - a.viewers).slice(0, 28) };
}

module.exports = { make, grown, LEAGUE, TITLES, LIVE, CHAT, TALK };
