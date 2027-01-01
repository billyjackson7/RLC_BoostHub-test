// @ts-check
"use strict";

/**
 * BoosTok's accounts: every player of the career, the creators of the scene (core/data/creators.json) and the user. Who
 * they are, what they say about themselves and which clips stand on their profile.
 *
 * Nothing of it is written into the save. The same account of the same career always has the same profile (rand), and it
 * goes on by itself: a week has its clips, next week brings new ones. What a clip says about a match comes from a match
 * that was really played, a title from a title really won; everything else is their day.
 *
 * An account's key: "p12" (a player), "c:amustycow" (a creator), "me". A clip's name on its profile (vid): "f12-goals" (a
 * series), "t2025-major" (a title), "w2931" (that week's clip), "e20733-17" (the endless part of "For you", endless.js), or
 * a number (a post of the feed, boostok.js).
 */

const E = require("./endless");
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const DAY = 864e5;
const WEEKS = 16;
const CLIPS = 24;
const BLUE = 50000;

/** their day: { kind: its film, play: which of its kind (film-plays.js), tag, text } */
const EVER = [
  { kind: "grind", tag: "#grind", text: L("Stunde sechs im Freeplay. Es wird. Langsam.", "Hour six in free play. It is getting there. Slowly.") },
  { kind: "goals", tag: "#ranked", text: L("Solo Queue um zwei Uhr nachts. Was soll schon schiefgehen?", "Solo queue at two in the morning. What could go wrong?") },
  { kind: "setup", tag: "#rocketleague", text: L("Mein Setup, bevor ich aufräume. Fragt nicht.", "My setup before I tidy up. Don't ask.") },
  { kind: "demo", tag: "#demo", text: L("Er stand im Weg.", "He was in the way.") },
  { kind: "grind", tag: "#grind", text: L("500 Versuche, einer drin. Den zeig ich euch.", "500 tries, one went in. That is the one you get.") },
  { kind: "passes", play: "pass", tag: "#ranked", text: L("Kein Wort geredet, der Pass kam trotzdem.", "We never said a word. The pass came anyway.") },
  { kind: "fail", play: "miss", tag: "#boostok", text: L("Leeres Tor. Ich sag dazu nichts.", "Open goal. No comment.") },
  { kind: "goals", play: "ceiling", tag: "#ceilingshot", text: L("Von der Decke, weil ich es kann.", "Off the ceiling, because I can.") },
  { kind: "setup", play: "tour", tag: "#rocketleague", text: L("Neue Kamera-Einstellungen. Ich hasse alles daran, ich behalte sie.", "New camera settings. I hate everything about them, I am keeping them.") },
  { kind: "saves", tag: "#saveoftheweek", text: L("Im Training hält der Pfosten mehr als ich.", "In practice the post saves more than I do.") },
  { kind: "hattrick", play: "reset", tag: "#flipreset", text: L("Flip Reset im dritten Anlauf. Die ersten zwei habt ihr nie gesehen.", "Flip reset on the third go. You never saw the first two.") },
  { kind: "setup", play: "garage", tag: "#lan", text: L("Packen für die nächste LAN. Controller zuerst, Socken vielleicht.", "Packing for the next LAN. Controller first, socks maybe.") },
  { kind: "fail", tag: "#boostok", text: L("Schickt das bitte nicht meinem Coach.", "Please do not send this to my coach.") },
  { kind: "overtime", tag: "#overtime", text: L("Erst in der Verlängerung werde ich wach.", "I only wake up in overtime.") },
  { kind: "setup", tag: "#rocketleague", text: L("Eure Fragen, meine Antworten", "Your questions, my answers") },
  { kind: "goals", tag: "#clip", text: L("Ton an.", "Sound on.") },
];
/** what a creator makes, by their style; bio: how they put it themselves */
const STYLES = /** @type {Record<string, { tag: string, bio: any, clips: { kind: string, text: any }[] }>} */ ({
  coach: { tag: "#rocketleague", bio: L("Ich erkläre dir, warum du feststeckst.", "I explain why you are stuck."), clips: [
    { kind: "goals", play: "board", text: L("Der eine Fehler, der dich in Champ festhält", "The one mistake that keeps you in Champ") }, { kind: "saves", text: L("So verteidigst du wie ein Pro", "How to defend like a pro") }, { kind: "grind", text: L("Ich habe 10 Gold-Spieler trainiert", "I coached 10 Gold players") }, { kind: "passes", play: "board", text: L("Boost-Management in 8 Minuten", "Boost management in 8 minutes") }] },
  analyst: { tag: "#rlcs", bio: L("Rocket League, Bild für Bild.", "Rocket League, frame by frame."), clips: [
    { kind: "passes", play: "board", text: L("Diese Rotation sieht niemand. Darum funktioniert sie.", "Nobody sees this rotation. That is why it works.") }, { kind: "saves", text: L("Drei Sekunden, vier Entscheidungen.", "Three seconds, four decisions.") }, { kind: "goals", play: "team", text: L("Achtet auf den dritten Mann.", "Watch the third man.") }] },
  hype: { tag: "#clip", bio: L("Laut. Immer. Entschuldigung an die Nachbarn.", "Loud. Always. Sorry to the neighbours."), clips: [
    { kind: "overtime", text: L("DAS KRASSESTE TOR DES JAHRES", "THE CRAZIEST GOAL OF THE YEAR") }, { kind: "grind", play: "rank", text: L("24 Stunden bis Supersonic Legend", "24 hours to Supersonic Legend") }, { kind: "hattrick", text: L("ICH KANN NICHT GLAUBEN, DASS DER DRIN WAR", "I CANNOT BELIEVE THAT WENT IN") }] },
  comedy: { tag: "#boostok", bio: L("Ich mache Fehler, damit du sie nicht machen musst.", "I make the mistakes so you don't have to."), clips: [
    { kind: "fail", text: L("Rocket League, aber jeder lügt", "Rocket League, but everybody lies") }, { kind: "saves", text: L("Ich sage nur noch «What a save!»", "I only say \"What a save!\"") }, { kind: "demo", text: L("Bronze-Spieler erklärt die RLCS", "Bronze player explains the RLCS") }] },
  freestyle: { tag: "#flipreset", bio: L("Der Ball muss nicht rein. Er muss schön aussehen.", "The ball does not have to go in. It has to look good."), clips: [
    { kind: "grind", text: L("Dieser Shot hat 6 Stunden gedauert", "This shot took 6 hours") }, { kind: "hattrick", play: "reset", text: L("Triple Flip Reset im echten Match", "Triple flip reset in a real match") }, { kind: "goals", play: "twist", text: L("Einmal mit Stil, bitte.", "Once with style, please.") }] },
  caster: { tag: "#rlcs", bio: L("Die Stimme zu deinem Lieblingstor.", "The voice over your favourite goal."), clips: [
    { kind: "setup", play: "board", text: L("Meine Tipps für die Saison", "My picks for the season") }, { kind: "overtime", text: L("Die 5 besten Spiele der Woche", "The 5 best games of the week") }, { kind: "goals", text: L("Meine Stimme ist weg. Es war es wert.", "My voice is gone. It was worth it.") }] },
  chill: { tag: "#ranked", bio: L("Ranked, Kaffee, gute Laune.", "Ranked, coffee, good mood."), clips: [
    { kind: "goals", text: L("Ranked mit Zuschauern", "Ranked with viewers") }, { kind: "setup", play: "garage", text: L("Alte Autos, neue Season", "Old cars, new season") }, { kind: "passes", text: L("Ein ruhiger Abend in 2v2", "A calm evening in 2v2") }] },
  newcomer: { tag: "#grind", bio: L("Neu hier. Bitte seid nett.", "New here. Please be nice."), clips: [
    { kind: "fail", text: L("Ich spiele zum ersten Mal Rocket League", "I play Rocket League for the first time") }, { kind: "grind", text: L("Wie kann man DAS treffen?", "How do you even hit THAT?") }, { kind: "goals", text: L("Kann ein Pro mich in 24 Stunden trainieren?", "Can a pro train me in 24 hours?") }] },
});
/** the last line of a bio, one for each */
const SELF = [
  L("Tippe schneller, als ich denke.", "I type faster than I think."), L("Boost ist auch nur eine Meinung.", "Boost is just an opinion."), L("Meine Mutter findet mich gut.", "My mum thinks I am good."),
  L("Erst rotieren, dann reden.", "Rotate first, talk later."), L("Bitte nicht nach der Sensitivity fragen.", "Please do not ask about my sensitivity."), L("Aufgewachsen im Freeplay.", "Raised in free play."),
  L("Ich poste nur die guten.", "I only post the good ones."), L("Schläft wenig, trifft viel.", "Sleeps little, scores a lot."), L("Nur echt mit Controller.", "Only real with a controller."), L("Hier wird nicht geübt, hier wird gelöscht.", "No practice here, only deleting."),
];
/** the big titles of the game itself, on a player: { k, y } */
const TITLES = /** @type {Record<string, [string, string]>} */ ({ worlds_champion: ["World Champion", "09-14"], world_champion: ["World Champion", "09-14"], major_champion: ["Major Champion", "06-28"], regional_champion: ["Regional Champion", "04-12"], ewc_champion: ["Esports World Cup Champion", "08-17"] });
const TITLE = L("{event}. Das nimmt uns niemand mehr.", "{event}. Nobody takes that away from us.");

/** letters and numbers only, no accents: what a search compares */
const plain = (/** @type {any} */ s) => String(s || "").normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu, "").toLowerCase();
const slug = (/** @type {any} */ name) => String(name || "").replace(/[^\p{L}\p{N}_.]+/gu, "").toLowerCase() || "player";
/** 1234567 -> "1.2M" @param {number} n */
function compact(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  const cut = (/** @type {number} */ x, /** @type {string} */ u) => (x >= 100 ? String(Math.floor(x)) : String(Math.floor(x * 10) / 10)) + u;
  return v >= 1e9 ? cut(v / 1e9, "B") : v >= 1e6 ? cut(v / 1e6, "M") : v >= 1e4 ? cut(v / 1e3, "K") : String(v);
}
/** a clip of that age has this part of its views @param {number} age days */
const grown = (age) => 1 - Math.pow(0.5, age + 0.8);
/** a club's two colours for the car in a film: the stronger one is the paint @param {any} club */
function paint(club) {
  const c = club && Array.isArray(club.colors) ? club.colors.filter((/** @type {any} */ x) => /^#[0-9a-f]{6}$/i.test(x)) : [];
  if (c.length < 2) return null;
  const bright = (/** @type {string} */ x) => Math.max(...[1, 3, 5].map((i) => parseInt(x.slice(i, i + 2), 16)));
  return bright(c[0]) < 70 && bright(c[1]) > bright(c[0]) ? [c[1], c[0]] : [c[0], c[1]];
}
/** more people than anybody expected @param {number} views @param {number} fans */
const isViral = (views, fans) => views > 1200 + 1.1 * fans;
/** how well an account fits what was typed: 0 not at all @param {{ plain: string, tag: string }} a @param {string} q plain() of it */
function fits(a, q) {
  if (!q) return 0;
  if (a.tag === q || a.plain === q) return 4;
  if (a.tag.startsWith(q) || a.plain.startsWith(q)) return 3;
  return a.tag.includes(q) || a.plain.includes(q) ? 1 : 0;
}
/** a list in an order of its own, always the same for the same rand @template T @param {T[]} list @param {() => number} rand */
function mixed(list, rand) {
  return list.map((x) => ({ x, r: rand() })).sort((a, b) => a.r - b.r).map((y) => y.x);
}

/**
 * @param {any} ctx
 * @param {{ tr: (x: any, v?: any) => string, days: (a: string, b: string) => number, playerOf: Function, teamOf: Function, box: (d: any) => any, fansOf: (p: any) => number,
 *   kindOf: Function, captions: Record<string, any>, said: (kind: string) => string, comments: Function, won: (s: any, f: any, teamId: any) => boolean }} io
 */
function create(ctx, io) {
  const { tr, days, playerOf, teamOf, box, fansOf } = io;
  const rand = (/** @type {string} */ key) => ctx.career.rand(`boostok:${key}`);
  const roster = () => {
    try {
      return ctx.career.creators ? ctx.career.creators.list() : [];
    } catch (e) {
      return [];
    }
  };
  const makes = (/** @type {any} */ c) => c.focus === "rl" || c.style === "newcomer";
  const isPro = (/** @type {any} */ t) => !!(t && !t.rlcFreeAgent && !t.national);
  const dayNo = (/** @type {string} */ iso) => Math.floor(Date.parse(iso + "T00:00:00Z") / DAY);
  const iso = (/** @type {number} */ n) => new Date(n * DAY).toISOString().slice(0, 10);

  // ------------------------------------------------------------------ who there is

  /** @type {any} */
  let memo = null;
  /** every account with its handle, each handle once: { list, byKey, byTag } */
  function index(/** @type {any} */ s, /** @type {any} */ x) {
    const own = x.n.owner;
    const players = s.players || [];
    const sig = `${s.currentDate}|${players.length}|${own.kind}:${own.id}:${own.name}`;
    if (memo && memo.of === players && memo.sig === sig) return memo;
    /** @type {any[]} */
    const list = [];
    const byKey = new Map();
    const byTag = new Map();
    const names = new Set();
    const put = (/** @type {string} */ key, /** @type {any} */ who, /** @type {string} */ name, /** @type {string} */ want, /** @type {string} */ other) => {
      const tag = byTag.has(want) ? other : want;
      const a = { key, ...who, name, tag, plain: plain(name) };
      list.push(a);
      byKey.set(key, a);
      byTag.set(tag, a);
    };
    const mine = own.kind === "player" ? own.id : null;
    put("me", { pid: mine }, own.name, slug(own.name), "");
    for (const p of players.slice().sort((/** @type {any} */ a, /** @type {any} */ b) => a.id - b.id)) {
      if (!p || !p.name || p.retired || p.isUser || p.id === mine) continue;
      names.add(plain(p.name));
      put(`p${p.id}`, { pid: p.id }, p.name, slug(p.name), `${slug(p.name)}.${p.id}`);
    }
    // (somebody who plays in this career is there already)
    for (const c of roster()) if (!names.has(plain(c.name))) put(`c:${c.id}`, { cid: c.id, c }, c.name, slug(c.handle || c.name), `${slug(c.handle || c.name)}.tv`);
    if (mine != null) byKey.set(`p${mine}`, byKey.get("me"));
    return (memo = { of: players, sig, list, byKey, byTag });
  }
  /** an account by its key, a player's id or "@handle" @param {any} s @param {any} x @param {any} q */
  function find(s, x, q) {
    const all = index(s, x);
    if (q == null) return null;
    if (typeof q === "object") return find(s, x, q.key != null ? q.key : q.handle != null ? `@${String(q.handle).replace(/^@/, "")}` : q.pid != null ? `p${q.pid}` : null);
    const k = String(q);
    return (k.startsWith("@") ? all.byTag.get(k.slice(1).toLowerCase()) : all.byKey.get(k)) || null;
  }
  /** how many follow a creator here: all of them when it is their main app, else a part */
  const sizeOf = (/** @type {any} */ a) => Math.round(a.c.followers * (a.c.platform === "tiktok" ? 1 : 0.2 + rand(`size:${a.key}`)() * 0.6));
  /** what everybody sees of an account */
  function face(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ a) {
    const b = box(x.d);
    const p = a.pid != null ? playerOf(s, a.pid) : null;
    const club = p ? teamOf(s, p.teamId) : null;
    const me = a.key === "me";
    const fans = me ? (x.d.tiktok ? x.d.tiktok.followers : 0) : a.c ? sizeOf(a) : fansOf(p || {});
    return {
      key: a.key, pid: a.pid == null ? null : a.pid, cid: a.cid || null, me, name: a.name, handle: `@${a.tag}`, fans,
      club: a.c ? tr(L("Creator", "Creator")) : club ? club.name : me && x.n.owner.kind !== "player" ? "" : tr(L("Ohne Club", "No club")),
      pro: isPro(club), verified: !!a.c || isPro(club) || (me && x.n.owner.kind === "club") || fans >= BLUE,
      follow: a.c ? b.cfollow.includes(a.cid) : b.follow.includes(a.pid), back: a.c ? b.cback.includes(a.cid) : b.back.includes(a.pid),
    };
  }

  // ------------------------------------------------------------------ their clips

  /** @type {any} */
  let seen = null;
  /** what every player did in the series that were played: player id -> [{ f, date, kind, opp, n, event }], the newest first */
  function scenes(/** @type {any} */ s) {
    const list = s.fixtures || [];
    const sig = `${s.currentDate}|${list.length}`;
    if (seen && seen.of === list && seen.sig === sig && Date.now() - seen.at < 4000) return seen.by;
    const by = new Map();
    const names = new Map((s.teams || []).filter(Boolean).map((/** @type {any} */ t) => [t.id, t.name]));
    const events = new Map((s.events || []).filter(Boolean).map((/** @type {any} */ e) => [e.id, e.name]));
    for (const f of list) {
      // (ranked, 6Mans, show matches: the clubs in them only stand in for somebody)
      if (!f || !f.played || f.kickoff || !f.date || f.date > s.currentDate || f.rlcRanked || f.rlcSixMans || f.rlcShow || f.rlcRoadCup || f.rlcSide || f.rlcTrial || f.rlcOpsScrim) continue;
      const cup = f.rlcEvent && f.rlcEvent.name ? f.rlcEvent : null;
      const final = ["final", "grand-final"].includes(f.stage || (cup && cup.stage));
      const homeWon = (Number(f.homeWins) || 0) > (Number(f.awayWins) || 0);
      const champ = final ? (homeWon ? f.homeId : f.awayId) : null;
      const title = champ != null && io.won(s, f, champ);
      /** @type {Map<any, any>} */
      const best = new Map();
      for (const g of f.games || []) {
        for (const [lines, won, opp, team] of [[g.homeLines, g.homeGoals > g.awayGoals, f.awayId, f.homeId], [g.awayLines, g.awayGoals > g.homeGoals, f.homeId, f.awayId]]) {
          for (const l of Array.isArray(lines) ? lines : []) {
            if (!l || l.id == null) continue;
            if (title && team === champ) {
              best.set(l.id, { f: f.id, date: f.date, kind: "title", opp: names.get(opp) || "", n: 0, event: (cup && cup.name) || events.get(f.eventId) || "RLCS", w: 99 });
              continue;
            }
            const kind = io.kindOf({ goals: Number(l.goals) || 0, saves: Number(l.saves) || 0, assists: Number(l.assists) || 0 }, { ot: !!g.overtime, won: !!won });
            if (!kind) continue;
            const w = (Number(l.goals) || 0) * 2 + (Number(l.saves) || 0) + (Number(l.assists) || 0);
            if (!best.has(l.id) || best.get(l.id).w < w) best.set(l.id, { f: f.id, date: f.date, kind, opp: names.get(opp) || "", n: kind === "saves" ? l.saves : kind === "passes" ? l.assists : l.goals, w });
          }
        }
      }
      for (const [id, y] of best) by.has(id) ? by.get(id).push(y) : by.set(id, [y]);
    }
    for (const y of by.values()) y.sort((/** @type {any} */ a, /** @type {any} */ b) => String(b.date).localeCompare(String(a.date)));
    seen = { of: list, sig, at: Date.now(), by };
    return by;
  }
  /** the numbers of a clip @param {string} vid @param {any} a @param {number} fans @param {number} age @param {number} [good] */
  function numbers(vid, a, fans, age, good = 1) {
    const r = rand(`views:${a.key}:${vid}`);
    const top = (400 + fans * (0.25 + r() * 0.55)) * good * (r() < 0.07 ? 5 + r() * 7 : 1);
    const views = Math.round(top * grown(age));
    return { views, likes: Math.round(views * (0.05 + r() * 0.08)), comments: Math.round(views * (0.003 + r() * 0.004)) };
  }
  /** the clip an account posted in a week, or null @param {any} a @param {number} w the week @param {number} today @param {number} fans */
  function weekly(a, w, today, fans) {
    const r = rand(`week:${a.key}:${w}`);
    if (r() > (a.c ? 0.9 : 0.62)) return null;
    const day = w * 7 + Math.floor(r() * 7);
    if (day > today) return null;
    const style = a.c ? STYLES[a.c.style] || STYLES.chill : null;
    if (!a.order) a.order = mixed([...(style ? style.clips.map((y) => ({ ...y, tag: style.tag })) : []), ...EVER], rand(`order:${a.key}`));
    const c = a.order[w % a.order.length];
    return { vid: `w${w}`, kind: c.kind, play: c.play || null, tag: c.tag, say: c.text, vars: null, date: iso(day), ...numbers(`w${w}`, a, fans, today - day) };
  }
  /** the clips of the last n weeks, the newest first */
  function weeks(/** @type {any} */ s, /** @type {any} */ a, /** @type {number} */ fans, /** @type {number} */ n) {
    const today = dayNo(s.currentDate);
    const w = Math.floor(today / 7);
    return Array.from({ length: n }, (_, i) => weekly(a, w - i, today, fans)).filter(Boolean);
  }
  /** a post of the feed as a clip of its profile */
  function posted(/** @type {any} */ p) {
    const c = io.captions[p.kind] || io.captions.goals;
    return { vid: String(p.id), feed: p.id, kind: p.kind, play: (c.play || [])[p.text] || null, tag: c.tag, say: c.text[p.text] || c.text[0], vars: { opp: p.opp, n: p.n }, date: p.date, views: p.views, likes: p.likes, comments: p.comments, duet: !!p.duet };
  }
  /** everything on somebody's profile, the newest first; one or two of the pros' and creators' best are pinned */
  function clipsOf(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ a) {
    const b = box(x.d);
    const p = a.pid != null ? playerOf(s, a.pid) : null;
    const fans = a.c ? sizeOf(a) : fansOf(p || {});
    const out = a.pid != null ? b.feed.filter((/** @type {any} */ y) => y.pid === a.pid).map(posted) : [];
    const own = out.slice();
    for (const y of (p && scenes(s).get(p.id)) || []) {
      if (out.length >= 14) break;
      // (the feed has this one already)
      if (own.some((/** @type {any} */ z) => z.kind === y.kind && z.vars.opp === y.opp && Math.abs(days(y.date, z.date)) <= 2)) continue;
      const c = y.kind === "title" ? { tag: "#lan", text: [TITLE] } : io.captions[y.kind] || io.captions.goals;
      const vid = `f${y.f}-${y.kind}`;
      out.push({ vid, kind: y.kind, tag: c.tag, say: c.text[Math.floor(rand(`say:${a.key}:${vid}`)() * c.text.length)], vars: { opp: y.opp, n: y.n, event: y.event || "" }, date: y.date, ...numbers(vid, a, fans, days(y.date, s.currentDate), y.kind === "title" ? 2 : 1) });
    }
    for (const y of (p && Array.isArray(p.titles) ? p.titles : []).slice(-4)) {
      const k = y && y.y && TITLES[y.k];
      if (!k) continue;
      const on = `${y.y}-${k[1]}`;
      const vid = `t${y.y}-${String(y.k).split("_")[0]}`;
      if (out.some((z) => z.vid === vid)) continue;
      const date = on <= s.currentDate ? on : iso(dayNo(s.currentDate) - 14);
      out.push({ vid, kind: "title", tag: "#lan", say: TITLE, vars: { event: `RLCS ${y.y} ${k[0]}`.replace("RLCS " + y.y + " Esports", y.y + " Esports") }, date, year: String(y.y), ...numbers(vid, a, fans, 99, 2.2) });
    }
    out.push(...weeks(s, a, fans, WEEKS));
    const list = out.sort((y, z) => String(z.date).localeCompare(String(y.date)) || z.vid.localeCompare(y.vid)).slice(0, CLIPS);
    if (list.length >= 4 && (a.c || isPro(p && teamOf(s, p.teamId)))) {
      const n = rand(`pins:${a.key}`)() < 0.5 ? 1 : 2;
      for (const y of list.slice().sort((y1, y2) => Number(y2.kind === "title") - Number(y1.kind === "title") || y2.views - y1.views).slice(0, n)) y.pinned = true;
    }
    return list;
  }
  const idOf = (/** @type {any} */ a, /** @type {any} */ y) => (y.feed != null ? y.feed : `${a.key}|${y.vid}`);
  /** a clip as the window draws it @param {any} s @param {any} x @param {any} a @param {any} y @param {any} [who] face() of it @param {boolean} [words] with its comments */
  function shown(s, x, a, y, who, words) {
    const b = box(x.d);
    const f = who || face(s, x, a);
    const id = idOf(a, y);
    const feed = y.feed != null;
    const liked = feed ? b.liked.includes(id) : b.hearts.some((/** @type {any} */ z) => z.id === id);
    const said = b.said[id] ? io.said(b.said[id]) : "";
    const fan = f.pid == null || a.c ? null : playerOf(s, f.pid);
    const one = {
      id, vid: y.vid, feed, key: a.key, pid: f.pid, cid: f.cid, name: f.name, handle: f.handle, club: f.club, fans: f.fans, verified: f.verified, follow: f.follow, back: f.back,
      kind: y.kind, tag: y.tag, text: tr(y.say, { ...(y.vars || {}) }), date: y.date, days: days(y.date, s.currentDate), year: y.year || "",
      // (what the user did counts in the numbers; a post of the feed has it in its own)
      views: y.views, likes: y.likes + (liked && !feed ? 1 : 0), comments: y.comments + (said && !feed ? 1 : 0), liked, said, viral: isViral(y.views, f.fans), pinned: !!y.pinned, duet: y.duet || !feed,
      // (what its film shows, clip.js)
      play: y.play || null, over: y.over ? tr(y.over, y.vars || {}) : "", place: y.place || null, rank: y.rank == null ? null : y.rank, tries: y.tries || null, colors: fan ? paint(teamOf(s, fan.teamId)) : null,
    };
    return words ? { ...one, texts: talk(s, x, a, y, one) } : one;
  }
  /** what stands under a clip: some of it from people of the career */
  function talk(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ a, /** @type {any} */ y, /** @type {any} */ one) {
    const r = rand(`says:${a.key}:${y.vid}`);
    const list = io.comments({ platform: "tiktok", fate: one.viral ? "viral" : "normal", q: 0.7, kinds: [y.kind === "fail" ? "funny" : ["board", "tour"].includes(y.play) ? y.play : y.play === "garage" ? "look" : y.kind], comments: one.comments, likes: one.likes, vars: y.vars || {} }, r, a.name);
    const p = a.pid != null ? playerOf(s, a.pid) : null;
    const club = p && teamOf(s, p.teamId);
    const near = ((club && club.playerIds) || (club ? (s.players || []).filter((/** @type {any} */ z) => z && z.teamId === club.id).map((/** @type {any} */ z) => z.id) : [])).map((/** @type {any} */ id) => `p${id}`);
    const all = index(s, x);
    const known = mixed([...near, ...stars(s, x).slice(0, 12).map((z) => z.key)].filter((k) => k !== a.key && all.byKey.has(k)), r);
    return list.map((/** @type {any} */ z, /** @type {number} */ i) => {
      const who = i % 2 === 0 ? all.byKey.get(known[i / 2]) : null;
      return who ? { ...z, name: `@${who.tag}`, key: who.key, pid: who.pid == null ? null : who.pid } : z;
    });
  }
  /** the best-known accounts: pros and creators in turn */
  function stars(/** @type {any} */ s, /** @type {any} */ x) {
    const all = index(s, x);
    if (all.stars) return all.stars;
    const pros = (s.players || []).filter((/** @type {any} */ p) => p && all.byKey.has(`p${p.id}`) && p.teamId >= 0).sort((/** @type {any} */ a, /** @type {any} */ b) => (Number(b.followers) || 0) - (Number(a.followers) || 0) || a.id - b.id).slice(0, 24).map((/** @type {any} */ p) => all.byKey.get(`p${p.id}`));
    const made = roster().filter(makes).map((/** @type {any} */ c) => all.byKey.get(`c:${c.id}`)).filter(Boolean).slice(0, 24);
    /** @type {any[]} */
    const out = [];
    for (let i = 0; i < 24; i++) out.push(...[pros[i], made[i]].filter(Boolean));
    return (all.stars = out);
  }

  // ------------------------------------------------------------------ for ever

  /** the films of today after the posts of the feed (endless.js) @type {{ key: string, of: any, films: any } | null} */
  let endless = null;
  function films(/** @type {any} */ s, /** @type {any} */ x) {
    const all = index(s, x);
    const day = dayNo(s.currentDate);
    const key = `${day}|${x.n.owner.kind}:${x.n.owner.id}`;
    if (endless && endless.key === key && endless.of === s.players) return endless.films;
    const b = box(x.d);
    const inFeed = [...b.feed.map(posted), ...posting(s, x).map((z) => z.y)];
    const made1 = E.create({
      rand, mixed, numbers, iso, day,
      taken: inFeed.map((y) => String(y.say.en).replace(/\{(\w+)\}/g, (/** @type {string} */ m, /** @type {string} */ k) => ((y.vars || {})[k] != null ? String(y.vars[k]) : m))),
      more: [...EVER, ...Object.entries(STYLES).flatMap(([style, y]) => y.clips.map((c) => ({ ...c, style, tag: y.tag })))],
      people: () => {
        const near = new Map();
        for (const p of s.players || []) if (p && !p.retired && p.teamId >= 0) near.set(p.teamId, [...(near.get(p.teamId) || []), p]);
        const fans = (/** @type {any} */ p) => Number(p.followers) || 0;
        const players = (s.players || []).filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && all.byKey.has(`p${p.id}`) && all.byKey.get(`p${p.id}`).key !== "me").sort((/** @type {any} */ m, /** @type {any} */ n) => fans(n) - fans(m) || m.id - n.id).slice(0, 160);
        const list = players.map((/** @type {any} */ p) => ({ a: all.byKey.get(`p${p.id}`), fans: fansOf(p), style: null, mates: (near.get(p.teamId) || []).filter((/** @type {any} */ y) => y.id !== p.id && !y.isUser && isPro(teamOf(s, p.teamId))).slice(0, 4).map((/** @type {any} */ y) => y.name) }));
        const creators = roster().filter(makes).map((/** @type {any} */ c) => all.byKey.get(`c:${c.id}`)).filter(Boolean).map((/** @type {any} */ a) => ({ a, fans: sizeOf(a), style: STYLES[a.c.style] ? a.c.style : "chill", mates: [] }));
        // (a creator after every second player, so that the known ones of both are in front)
        const out = [];
        for (let i = 0; i < Math.max(list.length, creators.length * 2); i++) out.push(...[list[i], i % 2 ? creators[(i - 1) / 2] : null].filter(Boolean));
        return out;
      },
    });
    endless = { key, of: s.players, films: made1 };
    return made1;
  }
  /** the film at a place of today, as the window draws it @param {any} s @param {any} x @param {number} n */
  function film(s, x, n) {
    const y = films(s, x).at(n);
    return y ? shown(s, x, y.a, y.y, null, true) : null;
  }

  /** what the film at a place is, and whose: { kind, look, key } or null */
  const filmKind = (/** @type {any} */ s, /** @type {any} */ x, /** @type {number} */ n) => ((z) => (z ? { kind: z.y.kind, look: E.lookOf(z.y), key: z.a.key } : null))(films(s, x).at(n));

  // ------------------------------------------------------------------ the pages

  /** what an account says about itself; never empty @param {any} s @param {any} x @param {any} a @returns {string} */
  function bioOf(s, x, a) {
    const self = tr(SELF[Math.floor(rand(`self:${a.key}`)() * SELF.length)]);
    if (a.c) return [tr((STYLES[a.c.style] || STYLES.chill).bio), `${{ twitch: "Twitch", youtube: "YouTube", tiktok: "BoosTok" }[/** @type {"twitch"|"youtube"|"tiktok"} */ (a.c.platform)] || "YouTube"}: ${compact(a.c.followers)}`].join("\n");
    const p = a.pid != null ? playerOf(s, a.pid) : null;
    if (!p) return tr(L("Offizieller Account von {club}", "The official account of {club}"), { club: a.name });
    const club = teamOf(s, p.teamId);
    const won = (Array.isArray(p.titles) ? p.titles : []).filter((/** @type {any} */ y) => y && y.y && TITLES[y.k]).slice(-2).reverse().map((/** @type {any} */ y) => `${TITLES[y.k][0]} ${y.y}`);
    const goals = Number((p.season || {}).goals) || 0;
    return [
      isPro(club) ? tr(L("Profi bei {club}", "Pro at {club}"), { club: club.name }) : tr(L("Ohne Club. Angebote gern per Nachricht.", "No club. Offers by message, please.")),
      won.length ? won.join(" · ") : goals >= 10 ? tr(L("{n} Tore in dieser Saison", "{n} goals this season"), { n: goals }) : "",
      self,
    ].filter(Boolean).join("\n");
  }
  /** what somebody liked: clips of people around them */
  function likedBy(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ a) {
    const r = rand(`hearts:${a.key}:${Math.floor(dayNo(s.currentDate) / 28)}`);
    const all = index(s, x);
    const p = a.pid != null ? playerOf(s, a.pid) : null;
    const near = p && p.teamId >= 0 ? (s.players || []).filter((/** @type {any} */ y) => y && y.teamId === p.teamId && y.id !== p.id).map((/** @type {any} */ y) => all.byKey.get(`p${y.id}`)).filter(Boolean) : [];
    return mixed([...near, ...stars(s, x).slice(0, 30)].filter((y, i, l) => y.key !== a.key && l.indexOf(y) === i), r).slice(0, 9).map((y) => {
      const f = face(s, x, y);
      const list = weeks(s, y, f.fans, 8);
      const c = list[Math.floor(r() * list.length)];
      return c ? shown(s, x, y, c, f) : null;
    }).filter(Boolean);
  }
  /** the page of an account; q: { key } or { handle } */
  function profile(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const a = find(s, x, q);
    if (!a) return { ok: false, error: tr(L("Dieses Profil gibt es nicht.", "There is no such profile.")) };
    const f = face(s, x, a);
    if (f.me) return { ok: true, ...f, bio: box(x.d).bio || bioOf(s, x, a), posts: [], liked: hearts(s, x) };
    const r = rand(`profile:${a.key}`);
    // (what just ran of them in "For you" is there too)
    const today = films(s, x).of(a.key);
    const posts = [...today, ...clipsOf(s, x, a)].sort((y, z) => String(z.date).localeCompare(String(y.date))).map((/** @type {any} */ y) => shown(s, x, a, y, f, true));
    const following = 40 + Math.floor(r() * 460);
    return { ok: true, ...f, bio: bioOf(s, x, a), following, likes: Math.round(f.fans * (4 + r() * 11)) + posts.reduce((/** @type {number} */ n, /** @type {any} */ y) => n + y.likes, 0), posts, liked: likedBy(s, x, a) };
  }
  /** what was typed: names and handles, the best first; q: { q, n } */
  function search(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const what = plain(q.q);
    const n = Math.max(1, Math.min(60, Number(q.n) || 8));
    if (!what) return { ok: true, q: "", count: 0, list: stars(s, x).slice(0, n).map((a) => face(s, x, a)) };
    const hits = index(s, x).list.map((/** @type {any} */ a) => ({ a, k: fits(a.t || (a.t = { plain: a.plain, tag: plain(a.tag) }), what) })).filter((/** @type {any} */ y) => y.k > 0);
    const rough = (/** @type {any} */ a) => (a.c ? a.c.followers : a.pid != null ? Number((playerOfFast(s, a) || {}).followers) || 0 : 0);
    const list = hits.map((/** @type {any} */ y) => ({ ...y, w: rough(y.a) })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.k - a.k || b.w - a.w || a.a.name.localeCompare(b.a.name)).slice(0, n);
    return { ok: true, q: String(q.q), count: hits.length, list: list.map((/** @type {any} */ y) => face(s, x, y.a)) };
  }
  /** (a letter fits thousands: each of them looked up one by one took long) */
  function playerOfFast(/** @type {any} */ s, /** @type {any} */ a) {
    const all = memo;
    if (!all.players) all.players = new Map((s.players || []).filter(Boolean).map((/** @type {any} */ p) => [p.id, p]));
    return all.players.get(a.pid);
  }
  /** what is seen most these weeks; q: { tag } only one hashtag */
  function explore(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const all = index(s, x);
    const b = box(x.d);
    /** @type {any[]} */
    const list = [];
    for (const a of stars(s, x)) {
      const f = face(s, x, a);
      list.push(...weeks(s, a, f.fans, 5).map((y) => ({ a, f, y })));
    }
    for (const p of b.feed) {
      const a = all.byKey.get(`p${p.pid}`);
      if (a) list.push({ a, f: null, y: posted(p) });
    }
    const tag = q && q.tag ? `#${String(q.tag).replace(/^#/, "").toLowerCase()}` : "";
    const worth = (/** @type {any} */ z) => z.y.views * Math.pow(0.93, days(z.y.date, s.currentDate));
    const got = list.filter((z) => !tag || z.y.tag === tag).sort((m, n) => worth(n) - worth(m) || String(m.y.vid).localeCompare(String(n.y.vid)));
    // (nobody fills the page alone)
    const each = new Map();
    const some = got.filter((z) => (each.set(z.a.key, (each.get(z.a.key) || 0) + 1), each.get(z.a.key) <= 2)).slice(0, 40);
    return { ok: true, tag, tags: [...new Set(list.map((z) => z.y.tag))].sort(), list: some.map((z) => shown(s, x, z.a, z.y, z.f)) };
  }
  /** what creators posted in the last days, for "For you": at most two a day, whoever the user follows always */
  const made = (/** @type {any} */ s, /** @type {any} */ x) => posting(s, x).map((z) => shown(s, x, z.a, z.y, null, true));
  function posting(/** @type {any} */ s, /** @type {any} */ x) {
    const b = box(x.d);
    const all = index(s, x);
    const today = dayNo(s.currentDate);
    const w = Math.floor(today / 7);
    /** @type {Map<string, any[]>} */
    const by = new Map();
    for (const c of roster().filter(makes)) {
      const a = all.byKey.get(`c:${c.id}`);
      if (!a) continue;
      for (const y of [weekly(a, w, today, sizeOf(a)), weekly(a, w - 1, today, sizeOf(a))]) if (y && today - dayNo(y.date) <= 4) by.set(y.date, [...(by.get(y.date) || []), { a, y }]);
    }
    return [...by].flatMap(([date, list]) => {
      const some = mixed(list, rand(`made:${date}`)).slice(0, 2);
      return list.filter((z) => some.includes(z) || b.cfollow.includes(z.a.cid));
    });
  }
  /** the accounts beside the page: whom the user follows, then who is worth it */
  function beside(/** @type {any} */ s, /** @type {any} */ x) {
    const b = box(x.d);
    const all = index(s, x);
    const follows = [...b.follow.map((/** @type {any} */ id) => `p${id}`), ...b.cfollow.map((/** @type {any} */ id) => `c:${id}`)].map((k) => all.byKey.get(k)).filter(Boolean).reverse();
    const mates = ((teamOf(s, s.userTeamId) || {}).playerIds || []).map((/** @type {any} */ id) => all.byKey.get(`p${id}`)).filter(Boolean);
    const more = [...mates, ...stars(s, x)].filter((a, i, l) => l.indexOf(a) === i && a.key !== "me" && !follows.includes(a)).slice(0, 6);
    return { follows: follows.slice(0, 8).map((a) => face(s, x, a)), more: more.map((a) => face(s, x, a)) };
  }
  /** a clip by its id, with its account: { a, y } or null */
  function clip(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ id) {
    const [key, vid] = String(id).split("|");
    const a = vid ? find(s, x, key) : null;
    if (!a || a.key === "me") return null;
    const one = E.placeOf(vid);
    if (one) {
      // (only of today: another day has other films)
      const z = one.day === dayNo(s.currentDate) && one.n < 5000 ? films(s, x).at(one.n) : null;
      return z && z.a.key === a.key ? { a, y: z.y } : null;
    }
    const y = (/^w\d+$/.test(vid) ? weeks(s, a, a.c ? sizeOf(a) : fansOf(playerOf(s, a.pid) || {}), WEEKS) : clipsOf(s, x, a)).find((/** @type {any} */ z) => z.vid === vid);
    return y ? { a, y } : null;
  }
  /** what the user liked, the newest first: as it is today, or as it was when the feed has it no more */
  function hearts(/** @type {any} */ s, /** @type {any} */ x) {
    const b = box(x.d);
    return b.hearts.map((/** @type {any} */ z) => {
      const a = find(s, x, z.key);
      if (!a) return null;
      const now = typeof z.id === "number" ? b.feed.find((/** @type {any} */ p) => p.id === z.id) : (clip(s, x, z.id) || {}).y;
      if (now) return shown(s, x, a, typeof z.id === "number" ? posted(now) : now, null, true);
      return { ...shown(s, x, a, { ...z, vid: String(z.vid), feed: undefined, say: z.say }, null, true), id: z.id, liked: true, gone: true };
    }).filter(Boolean);
  }
  /** what is kept of a clip that was liked @param {any} a @param {any} y */
  const kept = (a, y) => ({ id: idOf(a, y), key: a.key, vid: y.vid, kind: y.kind, tag: y.tag, say: y.say, vars: y.vars || null, date: y.date, views: y.views, likes: y.likes, comments: y.comments, ...(y.play ? { play: y.play } : {}), ...(y.over ? { over: y.over } : {}), ...(y.place ? { place: y.place } : {}), ...(y.rank != null ? { rank: y.rank } : {}), ...(y.tries ? { tries: y.tries } : {}) });

  return { index, find, face, film, filmKind, clipsOf, shown, posted, profile, search, explore, made, beside, clip, hearts, kept, bioOf, stars };
}

module.exports = { create, fits, plain, slug, compact, grown, isViral, mixed, EVER, STYLES, SELF, TITLES, BLUE };
