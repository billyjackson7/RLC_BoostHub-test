// @ts-check
"use strict";

/**
 * BoosTok (issue 142): the short clips of the scene, an app like the YouTube page. The channel itself is the creator
 * career's third one (main.js, logic.js: views, followers, payout). Here is everything around it:
 *
 *  - The feed: what the players of this career post. A post comes from a match they really played (the best line of the
 *    last days' series), now and then something from their day. Nothing is invented about anybody's result.
 *  - What the user does there works: a like and a comment change what they think of the user, following may come back, and
 *    who follows each other pushes the other's clips.
 *  - A post of one's own: a hashtag (two are on trend every week) and somebody tagged. A team-mate shares it, an opponent
 *    laughs along or takes it badly.
 *
 * Pure rules at the top, the career's side (create) below.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const FEED = 24;
const PER_DAY = 3;
/** likes and comments that still mean something to people, a day */
const ACTS = { like: 5, comment: 3 };
const TAGS = ["#rocketleague", "#rlcs", "#clip", "#ceilingshot", "#flipreset", "#overtime", "#demo", "#saveoftheweek", "#grind", "#lan", "#ranked", "#boostok"];
const TREND = 1.35;
/** a hashtag that says what is to be seen, and the same kind of clip again and again */
const FITS = /** @type {Record<string, string[]>} */ ({ "#saveoftheweek": ["save", "epicSave", "wall"], "#overtime": ["otGoal"], "#ceilingshot": ["goal", "hatTrick"], "#flipreset": ["goal", "hatTrick"], "#clip": ["goal", "lateGoal", "zeroGoal", "funny"], "#lan": ["title"], "#rlcs": ["title", "otGoal", "zeroGoal"], "#demo": ["demo"], "#boostok": ["funny"] });
const FIT = 1.15;
const STALE = 0.12;
const STALE_MIN = 0.55;
const DUET = 1.25;
const MUTUAL = 0.03;
const MUTUAL_MAX = 0.24;

/** what a line of a match is worth telling, or null @param {any} l { goals, saves, assists } @param {{ ot: boolean, won: boolean }} m */
function kindOf(l, m) {
  if (l.goals >= 3) return "hattrick";
  if (l.saves >= 4) return "saves";
  if (m.ot && m.won && l.goals >= 1) return "overtime";
  if (l.assists >= 3) return "passes";
  if (l.goals >= 2) return "goals";
  return null;
}
const CAPTIONS = /** @type {Record<string, { tag: string, icon: string, text: any[] }>} */ ({
  hattrick: { tag: "#clip", icon: "star", text: [L("Drei Stück gegen {opp}. Der Ball kommt mit nach Hause.", "Three against {opp}. The ball comes home with me."), L("Hattrick. {opp} fand es weniger lustig.", "Hat-trick. {opp} did not find it that funny.")] },
  saves: { tag: "#saveoftheweek", icon: "target", text: [L("{n} Paraden gegen {opp}. Tor zu, Licht aus.", "{n} saves against {opp}. Goal closed, lights off."), L("Da kommt nichts durch.", "Nothing gets past this.")] },
  overtime: { tag: "#overtime", icon: "clock", text: [L("Verlängerung gegen {opp}. Mein Puls ist immer noch oben.", "Overtime against {opp}. My heart is still racing."), L("0:00 auf der Uhr, und dann das.", "0:00 on the clock, and then this.")] },
  passes: { tag: "#rlcs", icon: "forward", text: [L("Ich leg nur auf, die anderen treffen. Gerne geschehen.", "I just set them up, the others score. You're welcome."), L("{n} Vorlagen gegen {opp}.", "{n} assists against {opp}.")] },
  goals: { tag: "#clip", icon: "play", text: [L("Zwei gegen {opp}, das zweite ist mein Lieblingstor.", "Two against {opp}, the second one is my favourite."), L("Ton an.", "Sound on.")] },
  grind: { tag: "#grind", icon: "dumbbell", text: [L("Stunde sechs im Freeplay. Es wird. Langsam.", "Hour six in free play. It is getting there. Slowly."), L("500 Versuche, einer drin. Den zeig ich euch.", "500 tries, one went in. That is the one you get.")] },
  setup: { tag: "#rocketleague", icon: "gear", text: [L("Mein Setup, bevor ich aufräume. Fragt nicht.", "My setup before I tidy up. Don't ask."), L("Neue Kamera-Einstellungen. Ich hasse alles daran, ich behalte sie.", "New camera settings. I hate everything about them, I am keeping them.")] },
  fail: { tag: "#boostok", icon: "chat", text: [L("Leeres Tor. Ich sag dazu nichts.", "Open goal. No comment."), L("Schickt das bitte nicht meinem Coach.", "Please do not send this to my coach.")] },
});
/** the comments the user can choose from: what they do to the author, and to the user's own account */
const COMMENTS = /** @type {Record<string, { text: any, by: (r: () => number) => number, own: number }>} */ ({
  praise: { text: L("Stark! Das übe ich seit Wochen.", "Sick! I have been practising that for weeks."), by: () => 1.2, own: 0 },
  tease: { text: L("Gegen mich hättest du den nicht gemacht 😏", "You would not have scored that against me 😏"), by: (r) => (r() < 0.6 ? 0.9 : -1.6), own: 0.0006 },
  promo: { text: L("Nett. Meiner war besser, schaut auf mein Profil.", "Nice. Mine was better, have a look at my profile."), by: () => -1, own: 0.0025 },
});

/** the two tags that run this week, the same for everybody in the career @param {() => number} rand */
function trendOf(rand) {
  const list = TAGS.slice(1);
  const a = list.splice(Math.floor(rand() * list.length), 1)[0];
  return [a, list[Math.floor(rand() * list.length)]];
}
/** what a tag and somebody tagged make of a post's reach @param {{ tag?: string|null, trend: string[], tagged?: number, mine: number, mutual: number }} o */
function pushOf(o) {
  const by = o.tag && o.trend.includes(o.tag) ? TREND : o.tag ? 1.05 : 1;
  // a big name helps a small account more than a small name a big one
  const name = o.tagged ? 1 + Math.min(0.5, 0.08 * Math.log10(1 + o.tagged / Math.max(100, o.mine)) * 5) : 1;
  return by * name * (1 + Math.min(MUTUAL_MAX, MUTUAL * o.mutual));
}

/** what the kind of the clip makes of it: { fit, fresh } @param {{ tag?: string|null, kind: string, last: string[] }} o last: the kinds of the posts before, the newest first */
function sceneOf(o) {
  const same = o.last.slice(0, 5).filter((k) => k === o.kind).length;
  return { fit: o.tag && (FITS[o.tag] || []).includes(o.kind) ? FIT : 1, fresh: Math.max(STALE_MIN, 1 - STALE * same) };
}

/**
 * The career's side.
 * @param {any} ctx @param {{ data: (s: any) => any, tr: (x: any, v?: any) => string, days: (a: string, b: string) => number, playerOf: Function, teamOf: Function }} io
 */
function create(ctx, io) {
  const { tr, days, playerOf, teamOf } = io;
  const box = (/** @type {any} */ d) => {
    if (!d.bt) d.bt = { bio: "", feed: [], follow: [], back: [], liked: [], said: {}, acts: null, day: null, seq: 0 };
    if (!Array.isArray(d.bt.inbox)) d.bt.inbox = [];
    return d.bt;
  };
  const fansOf = (/** @type {any} */ p) => Math.round(Math.max(60, (Number(p.followers) || 0) * 0.6));
  const handle = (/** @type {any} */ name) => "@" + (String(name || "").replace(/[^\p{L}\p{N}_.]+/gu, "").toLowerCase() || "player");
  const week = (/** @type {string} */ iso) => Math.floor(Date.parse(iso + "T00:00:00Z") / 6048e5);
  const trend = (/** @type {any} */ s) => trendOf(ctx.career.rand(`boostok:trend:${week(s.currentDate)}`));
  const isPlayer = (/** @type {any} */ x) => x.n.owner.kind === "player";
  const relate = (/** @type {any} */ s, /** @type {any} */ x, /** @type {number} */ pid, /** @type {number} */ by, /** @type {string} */ why) => isPlayer(x) && by && ctx.career.relate(pid, x.n.owner.id, by, `boostok: ${why}`, s);

  /** what others did with the user: his inbox, the newest first; pid: who (null: the app itself) */
  function note(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ pid, /** @type {string} */ text, icon = "heart") {
    const b = box(d);
    b.inbox.unshift({ date: s.currentDate, pid, text, icon, seen: false });
    b.inbox.length = Math.min(b.inbox.length, 30);
  }
  /** today's new posts of the others */
  function day(/** @type {any} */ s, /** @type {any} */ x) {
    const b = box(x.d);
    if (b.day === s.currentDate) return;
    b.day = s.currentDate;
    const rand = ctx.career.rand(`boostok:${s.currentDate}`);
    const own = isPlayer(x) ? x.n.owner.id : s.userPlayerId;
    /** @type {any[]} */
    const found = [];
    for (const f of s.fixtures || []) {
      if (!f || !f.played || f.kickoff) continue;
      const age = days(f.date, s.currentDate);
      if (!(age >= 0 && age <= 1)) continue;
      for (const g of f.games || []) {
        for (const [lines, won, oppId] of [[g.homeLines, g.homeGoals > g.awayGoals, f.awayId], [g.awayLines, g.awayGoals > g.homeGoals, f.homeId]]) {
          for (const l of Array.isArray(lines) ? lines : []) {
            const p = l && l.id !== own && playerOf(s, l.id);
            if (!p || p.isUser) continue;
            const kind = kindOf({ goals: Number(l.goals) || 0, saves: Number(l.saves) || 0, assists: Number(l.assists) || 0 }, { ot: !!g.overtime, won: !!won });
            if (kind && !found.some((y) => y.pid === p.id) && !b.feed.some((/** @type {any} */ y) => y.pid === p.id && days(y.date, s.currentDate) <= 2)) found.push({ pid: p.id, kind, opp: (teamOf(s, oppId) || {}).name || "", n: kind === "saves" ? l.saves : kind === "passes" ? l.assists : l.goals, w: fansOf(p) });
          }
        }
      }
    }
    // the known ones and the own team are seen first, but not always the same ones
    const mates = new Set((teamOf(s, s.userTeamId) || {}).playerIds || []);
    const list = found.map((y) => ({ y, r: Math.pow(rand(), 1 / (Math.sqrt(y.w) * (mates.has(y.pid) || b.follow.includes(y.pid) ? 4 : 1))) })).sort((p, q) => q.r - p.r).map((z) => z.y).slice(0, PER_DAY);
    if (list.length < PER_DAY && rand() < 0.75) {
      const pool = (s.players || []).filter((/** @type {any} */ p) => p && !p.retired && !p.isUser && p.id !== own && p.teamId >= 0 && (mates.has(p.id) || b.follow.includes(p.id) || (Number(p.followers) || 0) > 20000));
      const p = pool[Math.floor(rand() * pool.length)];
      if (p) list.push({ pid: p.id, kind: ["grind", "setup", "fail"][Math.floor(rand() * 3)], opp: "", n: 0, w: fansOf(p) });
    }
    for (const y of list) {
      const c = CAPTIONS[y.kind];
      const views = Math.round((400 + y.w * (0.25 + rand() * 0.6)) * (rand() < 0.05 ? 6 : 1));
      const fit = y.opp ? c.text : c.text.filter((/** @type {any} */ z) => !z.en.includes("{opp}"));
      b.feed.unshift({ id: ++b.seq, pid: y.pid, kind: y.kind, date: s.currentDate, opp: y.opp, n: y.n, text: c.text.indexOf(fit[Math.floor(rand() * fit.length)]), views, likes: Math.round(views * (0.05 + rand() * 0.07)), comments: Math.round(views * (0.003 + rand() * 0.004)) });
    }
    b.feed.length = Math.min(b.feed.length, FEED);
    b.liked = b.liked.filter((/** @type {number} */ id) => b.feed.some((/** @type {any} */ p) => p.id === id));
    for (const id of Object.keys(b.said)) if (!b.feed.some((/** @type {any} */ p) => p.id === Number(id))) delete b.said[id];
  }

  const today = (/** @type {any} */ s, /** @type {any} */ b) => (b.acts && b.acts.d === s.currentDate ? b.acts : (b.acts = { d: s.currentDate, like: 0, comment: 0 }));
  const postOf = (/** @type {any} */ b, /** @type {any} */ id) => b.feed.find((/** @type {any} */ p) => p.id === Number(id));
  const gone = () => ({ ok: false, error: tr(L("Diesen Post gibt es nicht mehr.", "This post is gone.")) });

  function like(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const p = postOf(b, q.id);
    if (!p) return gone();
    if (b.liked.includes(p.id)) return { ok: true };
    b.liked.push(p.id);
    p.likes++;
    const a = today(s, b);
    if (a.like++ < ACTS.like) relate(s, x, p.pid, 0.3, "liked a clip");
    return { ok: true };
  }
  function comment(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const p = postOf(b, q.id);
    const c = COMMENTS[q.kind];
    if (!p || !c) return gone();
    if (b.said[p.id]) return { ok: false, error: tr(L("Du hast hier schon kommentiert.", "You have commented here already.")) };
    const a = today(s, b);
    const counts = a.comment++ < ACTS.comment;
    const by = counts ? c.by(ctx.career.rand(`boostok:say:${p.id}:${s.currentDate}`)) : 0;
    b.said[p.id] = q.kind;
    p.comments++;
    relate(s, x, p.pid, by, "commented a clip");
    const more = counts ? Math.round(p.views * c.own) : 0;
    if (x.d.tiktok) x.d.tiktok.followers += more;
    const who = (playerOf(s, p.pid) || {}).name || "?";
    return { ok: true, text: tr(by > 0 ? L("{name} gefällt dein Kommentar", "{name} likes your comment") : by < 0 ? L("{name} findet das nicht lustig", "{name} does not find that funny") : L("Kommentiert", "Commented"), { name: who }) + (more ? ` · +${more}` : "") };
  }
  function follow(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const p = playerOf(s, Number(q.pid));
    if (!p) return gone();
    if (b.follow.includes(p.id)) {
      b.follow = b.follow.filter((/** @type {number} */ id) => id !== p.id);
      if (b.back.includes(p.id)) {
        b.back = b.back.filter((/** @type {number} */ id) => id !== p.id);
        relate(s, x, p.id, -1, "unfollowed");
      }
      return { ok: true, text: tr(L("Du folgst {name} nicht mehr", "You no longer follow {name}"), { name: p.name }) };
    }
    b.follow.push(p.id);
    // back comes who knows or likes the user, or sees an account that is worth it
    const known = isPlayer(x) ? Number(ctx.career.score(p.id, x.n.owner.id, s)) || 0 : 0;
    const mate = p.teamId === s.userTeamId && s.userTeamId >= 0;
    const size = (x.d.tiktok ? x.d.tiktok.followers : 0) / Math.max(1, fansOf(p));
    const back = mate || known >= 20 || ctx.career.rand(`boostok:back:${p.id}`)() < Math.min(0.85, size);
    if (back && !b.back.includes(p.id)) {
      b.back.push(p.id);
      note(s, x.d, p.id, tr(L("folgt dir zurück", "follows you back")), "user");
      relate(s, x, p.id, 0.6, "follow each other");
    }
    return { ok: true, text: tr(back ? L("{name} folgt dir zurück", "{name} follows you back") : L("Du folgst {name}", "You follow {name}"), { name: p.name }) };
  }

  /** who can be tagged in a post: the team, who follows back, and the other side of the scene's match */
  function people(/** @type {any} */ s, /** @type {any} */ x) {
    const b = box(x.d);
    const own = isPlayer(x) ? x.n.owner.id : null;
    const mates = ((teamOf(s, s.userTeamId) || {}).playerIds || []).filter((/** @type {number} */ id) => id !== own);
    const ids = [...new Set([...mates, ...b.back])];
    return ids.map((id) => playerOf(s, id)).filter((p) => p && !p.retired && !p.isUser).map((p) => ({ id: p.id, name: p.name, side: mates.includes(p.id) ? "mate" : "friend" }));
  }
  function against(/** @type {any} */ s, /** @type {any} */ m) {
    const t = m && m.opp && (s.teams || []).find((/** @type {any} */ y) => y && y.name === m.opp);
    return t ? (t.playerIds || []).map((/** @type {number} */ id) => playerOf(s, id)).filter(Boolean).slice(0, 5).map((/** @type {any} */ p) => ({ id: p.id, name: p.name, side: "opp" })) : [];
  }

  /** before a post goes online: how much further it gets. after(post): what the tagged one makes of it */
  function boost(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q, /** @type {any} */ moment) {
    const b = box(x.d);
    const tag = TAGS.includes(q.tag) ? q.tag : null;
    const p = q.who != null ? playerOf(s, Number(q.who)) : null;
    const scene = sceneOf({ tag, kind: moment ? moment.kind : "", last: lastKinds(x.d) });
    const look = style(s);
    const duet = q.duet != null ? postOf(b, q.duet) : null;
    const push = (duet ? DUET : 1) * scene.fit * scene.fresh * look.push * pushOf({ tag, trend: trend(s), tagged: p ? fansOf(p) : 0, mine: x.d.tiktok ? x.d.tiktok.followers : 0, mutual: b.back.length });
    return {
      push,
      after(/** @type {any} */ post) {
        post.tag = tag;
        post.kind = moment ? moment.kind : "";
        if (duet) {
          duet.views = Math.round(duet.views * 1.2);
          duet.duet = post.id;
          post.duet = true;
        }
        if (!p) return "";
        post.who = p.name;
        const opp = against(s, moment).some((/** @type {any} */ y) => y.id === p.id);
        const r = ctx.career.rand(`boostok:tag:${p.id}:${post.id}`)();
        if (!opp) {
          const more = Math.max(3, Math.round(fansOf(p) * 0.002));
          x.d.tiktok.followers += more;
          relate(s, x, p.id, 0.8, "tagged in a clip");
          note(s, x.d, p.id, tr(L("hat deinen Clip geteilt: +{n} Follower", "shared your clip: +{n} followers"), { n: more }), "forward");
          return tr(L("{name} teilt deinen Clip: +{n} Follower", "{name} shares your clip: +{n} followers"), { name: p.name, n: more });
        }
        if (r < 0.5) {
          relate(s, x, p.id, 1, "laughed about a clip");
          note(s, x.d, p.id, tr(L("lacht über deinen Clip mit", "laughs along about your clip")), "heart");
          return tr(L("{name} lacht mit: «Den nehm ich auf mich.»", "{name} laughs along: \"That one is on me.\""), { name: p.name });
        }
        relate(s, x, p.id, -2.5, "shown up in a clip");
        note(s, x.d, p.id, tr(L("fühlt sich von deinem Clip vorgeführt", "feels shown up by your clip")), "alert");
        return tr(L("{name} fühlt sich vorgeführt", "{name} feels shown up"), { name: p.name });
      },
    };
  }

  const lastKinds = (/** @type {any} */ d) => (d.posts || []).filter((/** @type {any} */ y) => y.platform === "tiktok").map((/** @type {any} */ y) => y.kind || "").filter(Boolean);
  /** what the car makes of a clip (plugin inventory) @returns {{ push: number, score: number, wears: boolean, wanted: any }} */
  function style(/** @type {any} */ s) {
    try {
      const inv = ctx.services.has("inventory") ? ctx.services.get("inventory") : null;
      const y = inv && typeof inv.style === "function" ? inv.style(s) : null;
      if (y) return y;
    } catch (e) {
      ctx.log.warn("the car's style:", e);
    }
    return { push: 1, score: 0, wears: false, wanted: null };
  }

  function view(/** @type {any} */ s, /** @type {any} */ x) {
    day(s, x);
    const b = box(x.d);
    const run = trend(s);
    return {
      handle: handle(x.n.owner.name),
      bio: b.bio || "",
      followers: x.d.tiktok ? x.d.tiktok.followers : 0,
      views: x.d.tiktok ? x.d.tiktok.views : 0,
      following: b.follow.length,
      mutual: b.back.length,
      push: Math.round(Math.min(MUTUAL_MAX, MUTUAL * b.back.length) * 100),
      style: style(s),
      // for every scene that waits: how fresh it is, and the hashtags that say what is to be seen
      scenes: Object.fromEntries((x.d.moments || []).map((/** @type {any} */ m) => [m.id, { fresh: Math.round((sceneOf({ kind: m.kind, last: lastKinds(x.d) }).fresh - 1) * 100), fits: TAGS.filter((t) => (FITS[t] || []).includes(m.kind)) }])),
      trend: run,
      inbox: b.inbox.map((/** @type {any} */ y) => ({ ...y, name: y.pid != null ? (playerOf(s, y.pid) || {}).name || "?" : "BoosTok" })),
      news: b.inbox.filter((/** @type {any} */ y) => !y.seen).length,
      likes: (x.d.posts || []).filter((/** @type {any} */ y) => y.platform === "tiktok").reduce((/** @type {number} */ n, /** @type {any} */ y) => n + (y.likes || 0), 0),
      tags: TAGS,
      left: { like: Math.max(0, ACTS.like - today(s, b).like), comment: Math.max(0, ACTS.comment - today(s, b).comment) },
      comments: Object.entries(COMMENTS).map(([id, c]) => ({ id, text: tr(c.text) })),
      people: people(s, x),
      rivals: Object.fromEntries((x.d.moments || []).map((/** @type {any} */ m) => [m.id, against(s, m)]).filter((/** @type {any} */ y) => y[1].length)),
      feed: b.feed.map((/** @type {any} */ p) => {
        const who = playerOf(s, p.pid);
        const c = CAPTIONS[p.kind] || CAPTIONS.goals;
        const club = who && teamOf(s, who.teamId);
        return who ? { ...p, name: who.name, handle: handle(who.name), club: club ? club.name : "", fans: fansOf(who), icon: c.icon, tag: c.tag, text: tr(c.text[p.text] || c.text[0], { opp: p.opp, n: p.n }), liked: b.liked.includes(p.id), said: b.said[p.id] && COMMENTS[b.said[p.id]] ? tr(COMMENTS[b.said[p.id]].text) : "", follow: b.follow.includes(p.pid), back: b.back.includes(p.pid), days: days(p.date, s.currentDate) } : null;
      }).filter(Boolean),
    };
  }
  function bio(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    box(x.d).bio = String(q.text || "").replace(/[\u0000-\u001f\u007f<>]+/g, " ").trim().slice(0, 120);
    return { ok: true };
  }
  /** the user looked into his inbox */
  function seen(/** @type {any} */ _s, /** @type {any} */ x) {
    for (const y of box(x.d).inbox) y.seen = true;
    return { ok: true };
  }
  return { day, like, comment, follow, boost, view, bio, seen, note };
}

module.exports = { create, sceneOf, FITS, kindOf, trendOf, pushOf, TAGS, TREND, CAPTIONS, COMMENTS };
