// @ts-check
"use strict";

/**
 * BoosTok (issue 142): the short clips of the scene, an app like the YouTube page. The channel itself is the creator
 * career's third one (main.js, logic.js: views, followers, payout). Here is everything around it:
 *
 *  - The feed: what the players of this career post. A post comes from a match they really played (the best line of the
 *    last days' series), now and then something from their day. Nothing is invented about anybody's result.
 *    After them it goes on for ever with little films of their evenings (feed(), endless.js).
 *  - What the user does there works: a like and a comment change what they think of the user, following may come back, and
 *    who follows each other pushes the other's clips.
 *  - A post of one's own: a hashtag (two are on trend every week) and somebody tagged. A team-mate shares it, an opponent
 *    laughs along or takes it badly.
 *
 * Pure rules at the top, the career's side (create) below.
 */

const accounts = require("./accounts");
const { lookOf } = require("./endless");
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
/** play: which film of its kind fits each of the texts (film-plays.js) */
const CAPTIONS = /** @type {Record<string, { tag: string, icon: string, play?: (string | null)[], text: any[] }>} */ ({
  hattrick: { tag: "#clip", icon: "star", text: [L("Drei Stück gegen {opp}. Der Ball kommt mit nach Hause.", "Three against {opp}. The ball comes home with me."), L("Hattrick. {opp} fand es weniger lustig.", "Hat-trick. {opp} did not find it that funny.")] },
  saves: { tag: "#saveoftheweek", icon: "target", text: [L("{n} Paraden gegen {opp}. Tor zu, Licht aus.", "{n} saves against {opp}. Goal closed, lights off."), L("Da kommt nichts durch.", "Nothing gets past this.")] },
  overtime: { tag: "#overtime", icon: "clock", text: [L("Verlängerung gegen {opp}. Mein Puls ist immer noch oben.", "Overtime against {opp}. My heart is still racing."), L("0:00 auf der Uhr, und dann das.", "0:00 on the clock, and then this.")] },
  passes: { tag: "#rlcs", icon: "forward", text: [L("Ich leg nur auf, die anderen treffen. Gerne geschehen.", "I just set them up, the others score. You're welcome."), L("{n} Vorlagen gegen {opp}.", "{n} assists against {opp}.")] },
  goals: { tag: "#clip", icon: "play", text: [L("Zwei gegen {opp}, das zweite ist mein Lieblingstor.", "Two against {opp}, the second one is my favourite."), L("Ton an.", "Sound on.")] },
  grind: { tag: "#grind", icon: "dumbbell", text: [L("Stunde sechs im Freeplay. Es wird. Langsam.", "Hour six in free play. It is getting there. Slowly."), L("500 Versuche, einer drin. Den zeig ich euch.", "500 tries, one went in. That is the one you get.")] },
  setup: { tag: "#rocketleague", icon: "gear", play: [null, "tour"], text: [L("Mein Setup, bevor ich aufräume. Fragt nicht.", "My setup before I tidy up. Don't ask."), L("Neue Kamera-Einstellungen. Ich hasse alles daran, ich behalte sie.", "New camera settings. I hate everything about them, I am keeping them.")] },
  fail: { tag: "#boostok", icon: "chat", play: ["miss", null], text: [L("Leeres Tor. Ich sag dazu nichts.", "Open goal. No comment."), L("Schickt das bitte nicht meinem Coach.", "Please do not send this to my coach.")] },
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

const PINS = 3;
const HEARTS = 60;

/**
 * The career's side.
 * @param {any} ctx @param {{ data: (s: any) => any, tr: (x: any, v?: any) => string, days: (a: string, b: string) => number, playerOf: Function, teamOf: Function, comments: Function, won: (s: any, f: any, teamId: any) => boolean }} io
 */
function create(ctx, io) {
  const { tr, days, playerOf, teamOf } = io;
  const box = (/** @type {any} */ d) => {
    if (!d.bt) d.bt = { bio: "", feed: [], follow: [], back: [], liked: [], said: {}, acts: null, day: null, seq: 0 };
    if (!Array.isArray(d.bt.inbox)) d.bt.inbox = [];
    // creators the user follows and who follow back, the user's pinned posts (a save of before has none)
    for (const k of ["cfollow", "cback", "pins"]) if (!Array.isArray(d.bt[k])) d.bt[k] = [];
    if (!d.bt.said || typeof d.bt.said !== "object") d.bt.said = {};
    // what the user liked, with what is needed to show it when it is gone from the feed
    if (!Array.isArray(d.bt.hearts)) d.bt.hearts = d.bt.feed.filter((/** @type {any} */ p) => d.bt.liked.includes(p.id)).map((/** @type {any} */ p) => AC.kept({ key: `p${p.pid}` }, AC.posted(p)));
    return d.bt;
  };
  const fansOf = (/** @type {any} */ p) => Math.round(Math.max(60, (Number(p.followers) || 0) * 0.6));
  /** the accounts and their profiles (accounts.js) */
  const AC = accounts.create(ctx, { tr, days, playerOf, teamOf, box, fansOf, kindOf, captions: CAPTIONS, said: (k) => (COMMENTS[k] ? tr(COMMENTS[k].text) : ""), comments: io.comments, won: io.won });
  const week = (/** @type {string} */ iso) => Math.floor(Date.parse(iso + "T00:00:00Z") / 6048e5);
  const trend = (/** @type {any} */ s) => trendOf(ctx.career.rand(`boostok:trend:${week(s.currentDate)}`));
  const isPlayer = (/** @type {any} */ x) => x.n.owner.kind === "player";
  const relate = (/** @type {any} */ s, /** @type {any} */ x, /** @type {number} */ pid, /** @type {number} */ by, /** @type {string} */ why) => isPlayer(x) && by && ctx.career.relate(pid, x.n.owner.id, by, `boostok: ${why}`, s);

  /** what others did with the user: his inbox, the newest first; pid: who (null: the app itself, or the creator cid) */
  function note(/** @type {any} */ s, /** @type {any} */ d, /** @type {any} */ pid, /** @type {string} */ text, icon = "heart", /** @type {string|null} */ cid = null) {
    const b = box(d);
    b.inbox.unshift({ date: s.currentDate, pid, ...(cid ? { cid } : {}), text, icon, seen: false });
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
    // (a clip of a profile stays there: what was written under it too, for a while)
    const under = Object.keys(b.said).filter((id) => id.includes("|"));
    for (const id of Object.keys(b.said)) if (under.includes(id) ? under.indexOf(id) < under.length - HEARTS : !b.feed.some((/** @type {any} */ p) => p.id === Number(id))) delete b.said[id];
  }

  const today = (/** @type {any} */ s, /** @type {any} */ b) => (b.acts && b.acts.d === s.currentDate ? b.acts : (b.acts = { d: s.currentDate, like: 0, comment: 0 }));
  const postOf = (/** @type {any} */ b, /** @type {any} */ id) => b.feed.find((/** @type {any} */ p) => p.id === Number(id));
  const isClip = (/** @type {any} */ id) => typeof id === "string" && id.includes("|");
  /** who made it thinks better or worse of the user: a player, or a creator ("creator:<id>") */
  const feel = (/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ a, /** @type {number} */ by, /** @type {string} */ why) => (a.cid ? isPlayer(x) && by && ctx.career.relate(`creator:${a.cid}`, x.n.owner.id, by, `boostok: ${why}`, s) : relate(s, x, a.pid, by, why));
  const gone = () => ({ ok: false, error: tr(L("Diesen Post gibt es nicht mehr.", "This post is gone.")) });

  function like(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const had = b.hearts.some((/** @type {any} */ z) => z.id === q.id);
    // taken back: q.on false
    if (q.on === false) b.hearts = b.hearts.filter((/** @type {any} */ z) => z.id !== q.id);
    if (isClip(q.id)) {
      if (q.on === false || had) return { ok: true };
      const c = AC.clip(s, x, q.id);
      if (!c) return gone();
      b.hearts = [AC.kept(c.a, c.y), ...b.hearts].slice(0, HEARTS);
      if (today(s, b).like++ < ACTS.like) feel(s, x, c.a, 0.3, "liked a clip");
      return { ok: true };
    }
    const p = postOf(b, q.id);
    if (!p) return q.on === false ? { ok: true } : gone();
    if (q.on === false) {
      if (b.liked.includes(p.id)) p.likes = Math.max(0, p.likes - 1);
      b.liked = b.liked.filter((/** @type {number} */ id) => id !== p.id);
      return { ok: true };
    }
    if (b.liked.includes(p.id)) return { ok: true };
    b.hearts = [AC.kept({ key: `p${p.pid}` }, AC.posted(p)), ...b.hearts].slice(0, HEARTS);
    b.liked.push(p.id);
    p.likes++;
    const a = today(s, b);
    if (a.like++ < ACTS.like) relate(s, x, p.pid, 0.3, "liked a clip");
    return { ok: true };
  }
  function comment(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const c = COMMENTS[q.kind];
    const one = isClip(q.id) ? AC.clip(s, x, q.id) : null;
    /** @type {any} */
    const p = one ? { id: q.id, views: one.y.views, comments: 0, pid: one.a.pid, cid: one.a.cid } : isClip(q.id) ? null : postOf(b, q.id);
    if (!p || !c) return gone();
    if (b.said[p.id]) return { ok: false, error: tr(L("Du hast hier schon kommentiert.", "You have commented here already.")) };
    const a = today(s, b);
    const counts = a.comment++ < ACTS.comment;
    const by = counts ? c.by(ctx.career.rand(`boostok:say:${p.id}:${s.currentDate}`)) : 0;
    b.said[p.id] = q.kind;
    p.comments++;
    feel(s, x, p, by, "commented a clip");
    const more = counts ? Math.round(p.views * c.own) : 0;
    if (x.d.tiktok) x.d.tiktok.followers += more;
    const who = (one ? one.a : playerOf(s, p.pid) || {}).name || "?";
    return { ok: true, text: tr(by > 0 ? L("{name} gefällt dein Kommentar", "{name} likes your comment") : by < 0 ? L("{name} findet das nicht lustig", "{name} does not find that funny") : L("Kommentiert", "Commented"), { name: who }) + (more ? ` · +${more}` : "") };
  }
  function follow(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const a = q.key != null ? AC.find(s, x, q.key) : null;
    if (a && a.cid) return followCreator(s, x, a);
    const p = playerOf(s, Number(a ? a.pid : q.pid));
    if (!p || (a && a.key === "me")) return gone();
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

  /** a creator of the scene: follows back a big account, or somebody they like */
  function followCreator(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ a) {
    const b = box(x.d);
    if (b.cfollow.includes(a.cid)) {
      b.cfollow = b.cfollow.filter((/** @type {string} */ id) => id !== a.cid);
      if (b.cback.includes(a.cid)) {
        b.cback = b.cback.filter((/** @type {string} */ id) => id !== a.cid);
        feel(s, x, a, -1, "unfollowed");
      }
      return { ok: true, text: tr(L("Du folgst {name} nicht mehr", "You no longer follow {name}"), { name: a.name }) };
    }
    b.cfollow.push(a.cid);
    const known = isPlayer(x) ? Number(ctx.career.score(`creator:${a.cid}`, x.n.owner.id, s)) || 0 : 0;
    const size = (x.d.tiktok ? x.d.tiktok.followers : 0) / Math.max(1, AC.face(s, x, a).fans);
    const back = known >= 20 || ctx.career.rand(`boostok:back:${a.key}`)() < Math.min(0.85, size * 3);
    if (back && !b.cback.includes(a.cid)) {
      b.cback.push(a.cid);
      note(s, x.d, null, tr(L("folgt dir zurück", "follows you back")), "user", a.cid);
      feel(s, x, a, 0.6, "follow each other");
    }
    return { ok: true, text: tr(back ? L("{name} folgt dir zurück", "{name} follows you back") : L("Du folgst {name}", "You follow {name}"), { name: a.name }) };
  }
  /** a post of one's own on top of the profile, or not any more; q: { id, on } */
  function pin(/** @type {any} */ _s, /** @type {any} */ x, /** @type {any} */ q) {
    const b = box(x.d);
    const mine = (x.d.posts || []).filter((/** @type {any} */ y) => y.platform === "tiktok").map((/** @type {any} */ y) => y.id);
    const id = Number(q.id);
    b.pins = b.pins.filter((/** @type {number} */ y) => mine.includes(y) && y !== id);
    if (q.on === false) return { ok: true, text: tr(L("Nicht mehr angepinnt", "No longer pinned")) };
    if (!mine.includes(id)) return gone();
    if (b.pins.length >= PINS) return { ok: false, error: tr(L("Mehr als {n} Clips lassen sich nicht anpinnen. Löse zuerst einen anderen.", "You cannot pin more than {n} clips. Unpin another one first."), { n: PINS }) };
    b.pins.unshift(id);
    return { ok: true, text: tr(L("Oben auf deinem Profil angepinnt", "Pinned to the top of your profile")) };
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
    const push = (duet ? DUET : 1) * scene.fit * scene.fresh * look.push * pushOf({ tag, trend: trend(s), tagged: p ? fansOf(p) : 0, mine: x.d.tiktok ? x.d.tiktok.followers : 0, mutual: b.back.length + b.cback.length });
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
    const me = AC.find(s, x, "me");
    const mine = AC.face(s, x, me);
    const mutual = b.back.length + b.cback.length;
    const posts = b.feed.map((/** @type {any} */ p) => stored(s, x, p)).filter(Boolean);
    return {
      day: s.currentDate,
      handle: mine.handle,
      verified: mine.verified,
      club: mine.club,
      bio: b.bio || "",
      // what stands there while the user has written nothing
      auto: AC.bioOf(s, x, me),
      pins: b.pins,
      pinMax: PINS,
      beside: AC.beside(s, x),
      followers: x.d.tiktok ? x.d.tiktok.followers : 0,
      views: x.d.tiktok ? x.d.tiktok.views : 0,
      following: b.follow.length + b.cfollow.length,
      mutual,
      push: Math.round(Math.min(MUTUAL_MAX, MUTUAL * mutual) * 100),
      style: style(s),
      // for every scene that waits: how fresh it is, and the hashtags that say what is to be seen
      scenes: Object.fromEntries((x.d.moments || []).map((/** @type {any} */ m) => [m.id, { fresh: Math.round((sceneOf({ kind: m.kind, last: lastKinds(x.d) }).fresh - 1) * 100), fits: TAGS.filter((t) => (FITS[t] || []).includes(m.kind)) }])),
      trend: run,
      inbox: b.inbox.map((/** @type {any} */ y) => ({ ...y, key: y.cid ? `c:${y.cid}` : y.pid != null ? `p${y.pid}` : null, name: y.cid ? (AC.find(s, x, `c:${y.cid}`) || {}).name || y.cid : y.pid != null ? (playerOf(s, y.pid) || {}).name || "?" : "BoosTok" })),
      news: b.inbox.filter((/** @type {any} */ y) => !y.seen).length,
      likes: (x.d.posts || []).filter((/** @type {any} */ y) => y.platform === "tiktok").reduce((/** @type {number} */ n, /** @type {any} */ y) => n + (y.likes || 0), 0),
      tags: TAGS,
      left: { like: Math.max(0, ACTS.like - today(s, b).like), comment: Math.max(0, ACTS.comment - today(s, b).comment) },
      comments: Object.entries(COMMENTS).map(([id, c]) => ({ id, text: tr(c.text) })),
      people: people(s, x),
      rivals: Object.fromEntries((x.d.moments || []).map((/** @type {any} */ m) => [m.id, against(s, m)]).filter((/** @type {any} */ y) => y[1].length)),
      // the players' posts, and between them what the creators of the scene made (accounts.js)
      feed: [...posts, ...AC.made(s, x)].map((p, i) => ({ p, i })).sort((m, n) => String(n.p.date).localeCompare(String(m.p.date)) || m.i - n.i).map((y) => y.p),
    };
  }
  /**
   * "For you", for ever; q: { from, n } -> { day, list }. First the posts of the days before, each followed by a film of
   * somebody's evening (endless.js), now and then one of the user's own ({ own: its id }); then only films. What stands
   * where stays as it is for the day, also when somebody is followed meanwhile.
   */
  let order = /** @type {any} */ (null);
  function feed(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) {
    day(s, x);
    const b = box(x.d);
    const key = `${s.currentDate}|${x.d.owner}`;
    const own = () => (x.d.posts || []).filter((/** @type {any} */ y) => y.platform === "tiktok" && days(y.date, s.currentDate) <= 14).slice(0, 3).map((/** @type {any} */ y) => y.id);
    if (!order || order.key !== key || order.of !== b) {
      const said = new Set();
      const posts = view(s, x).feed.filter((/** @type {any} */ p) => !said.has(p.text) && said.add(p.text)).map((/** @type {any} */ p) => ({ id: p.id, kind: p.kind, look: lookOf(p), key: p.key }));
      order = { key, of: b, posts, own: own(), had: new Set(own()), films: 0, kept: [], last: { kind: "", look: "", key: "" }, list: [] };
    }
    const o = order;
    for (const id of own()) if (!o.had.has(id)) (o.had.add(id), o.own.unshift(id)); // (just posted: it comes soon)
    const from = Math.max(0, Math.floor(Number(q.from) || 0));
    const n = Math.max(1, Math.min(30, Math.floor(Number(q.n) || 10)));
    while (o.list.length < from + n && o.list.length < 6000) {
      const i = o.list.length;
      if (o.own.length && i % 7 === 4) o.list.push({ own: o.own.shift() });
      else if (o.posts.length && i % 2 === 0) {
        const p = o.posts.shift();
        o.list.push({ id: p.id });
        o.last = p;
      } else {
        // (not the same kind as what stands before it or comes after it, and not by the same person: that one waits its turn)
        const then = (o.posts.length && i % 2 && o.posts[0]) || { kind: "", look: "", key: "" };
        const fine = (/** @type {number} */ k) => ((y) => !y || [o.last, then].every((z) => z.kind !== y.kind && z.look !== y.look && z.key !== y.key))(AC.filmKind(s, x, k));
        let j = o.kept.findIndex(fine);
        let k = j >= 0 ? o.kept.splice(j, 1)[0] : o.films++;
        for (let guard = 0; j < 0 && !fine(k) && guard < 8; guard++) (o.kept.push(k), (k = o.films++));
        o.list.push({ film: k });
        o.last = AC.filmKind(s, x, k) || o.last;
      }
    }
    const show = (/** @type {any} */ y) => {
      if (y.own != null) return { own: y.own };
      if (y.film != null) return AC.film(s, x, y.film);
      if (isClip(y.id)) {
        const c = AC.clip(s, x, y.id);
        return c ? AC.shown(s, x, c.a, c.y, null, true) : null;
      }
      const p = postOf(b, y.id);
      return p ? stored(s, x, p) : null;
    };
    return { ok: true, day: s.currentDate, next: from + n, list: o.list.slice(from, from + n).map(show).filter(Boolean) };
  }
  /** a post of the feed as the window draws it */
  function stored(/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ p) {
    const a = AC.find(s, x, `p${p.pid}`);
    return a ? { ...p, ...AC.shown(s, x, a, AC.posted(p), null, true), duet: p.duet, icon: (CAPTIONS[p.kind] || CAPTIONS.goals).icon } : null;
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
  const profile = (/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) => (day(s, x), AC.profile(s, x, q));
  const search = (/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) => AC.search(s, x, q);
  const explore = (/** @type {any} */ s, /** @type {any} */ x, /** @type {any} */ q) => (day(s, x), AC.explore(s, x, q));
  return { day, feed, like, comment, follow, boost, view, bio, seen, note, pin, profile, search, explore };
}

module.exports = { create, PINS, sceneOf, FITS, kindOf, trendOf, pushOf, TAGS, TREND, CAPTIONS, COMMENTS };
