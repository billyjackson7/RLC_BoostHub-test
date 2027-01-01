"use strict";

/** The esports shop in a career (main process): the week's sales of every club, the money, the milestones, the user's designs (model.js). */
const E = require("./model");
const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
const DAY = 864e5;
const LAN = new Set(["major", "worlds"]);

module.exports = function makeEsports(/** @type {any} */ o) {
  const { ctx, dataOf, isCareer, economy } = o;
  const t = (/** @type {any} */ x, /** @type {any} */ v) => (typeof ctx.t === "function" ? ctx.t(x, v) : x.en);
  const days = (/** @type {string} */ a, /** @type {string} */ b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / DAY);
  const clubs = (/** @type {any} */ s) => (s.teams || []).filter((/** @type {any} */ x) => x && !x.national && !x.duelSide && !x.rlcFreeAgent && (x.playerIds || []).length >= 3);
  const own = (/** @type {any} */ s) => clubs(s).find((/** @type {any} */ x) => x.id === s.userTeamId) || null;

  function box(/** @type {any} */ s) {
    const d = dataOf(s);
    if (!d.esports || d.esports.season !== s.season) d.esports = { season: s.season, from: s.currentDate, last: s.currentDate, week: 0, sold: {}, fresh: {}, design: { home: "", away: "" }, money: 0, past: [...((d.esports && d.esports.past) || []), ...(d.esports ? [{ s: d.esports.season, n: sum(d.esports.sold[s.userTeamId]), m: d.esports.money, top: (E.top(d.esports.sold, 1)[0] || {}).id }] : [])].slice(-8) };
    return d.esports;
  }
  const sum = (/** @type {number[]|undefined} */ x) => (x ? x[0] + x[1] : 0);

  /** a week of the season is over */
  function sell(/** @type {any} */ s) {
    const b = box(s);
    if (days(b.last, s.currentDate) < 7) return;
    b.last = s.currentDate;
    const rand = ctx.career.rand(`esports:${s.season}:${b.week}`);
    const form = new Map();
    for (const f of (s.fixtures || []).filter((/** @type {any} */ x) => x && x.played && !x.rlcRanked && days(x.date, s.currentDate) <= 45)) {
      const w = Number(f.homeWins) > Number(f.awayWins) ? f.homeId : f.awayId;
      for (const id of [f.homeId, f.awayId]) form.set(id, [(form.get(id) || [0, 0])[0] + (id === w ? 1 : 0), (form.get(id) || [0, 0])[1] + 1]);
    }
    const titles = new Map();
    for (const e of s.events || []) if (e && e.stage === "done" && LAN.has(String(e.kind)) && e.endDate) titles.set(e.championId, Math.max(0, Math.floor(days(e.endDate, s.currentDate) / 7)));
    const clips = ctx.services.has("creator-career") ? 0.4 : 0.2;
    const mine = own(s);
    /** @type {Record<string, number>} */ const fresh = {};
    const was = E.top(b.sold, 1)[0];
    for (const x of clubs(s)) {
      const squad = (s.players || []).filter((/** @type {any} */ p) => p && p.teamId === x.id && !p.retired);
      const [w, n] = form.get(x.id) || [0, 0];
      const n1 = E.week({ fans: x.followers, star: Math.max(0, ...squad.map((/** @type {any} */ p) => Number(p.followers) || 0)), form: n ? w / n : 0.4, title: titles.has(x.id) ? titles.get(x.id) : null, week: b.week, clips: x === mine ? clips : 0.25, own: x === mine && !!(b.design.home || b.design.away), dice: rand() });
      const [h, a] = E.split(n1, rand() * 0.25 + (x.id % 7) / 9);
      const had = b.sold[x.id] || [0, 0];
      b.sold[x.id] = [had[0] + h, had[1] + a];
      fresh[x.id] = n1;
    }
    b.fresh = fresh;
    b.week++;
    if (mine) paid(s, b, mine, fresh[mine.id] || 0, was);
  }
  function paid(/** @type {any} */ s, /** @type {any} */ b, /** @type {any} */ club, /** @type {number} */ n, /** @type {any} */ was) {
    const eco = economy(s);
    const player = ctx.career.isPlayer(s);
    const amount = Math.round(n * (player ? E.SHARE.player : E.SHARE.club) * (eco.scale || 1));
    if (amount > 0) {
      ctx.career.money(amount, t(L("Esports-Shop: Decals von {club}", "Esports shop: {club} decals"), { club: club.name }), s);
      b.money += amount;
    }
    const now = sum(b.sold[club.id]);
    const m = E.mile(now - n, now);
    const first = E.top(b.sold, 1)[0];
    const lead = first && first.id === club.id && (!was || was.id !== club.id) && b.week > 2;
    if (!m && !lead) return;
    const v = { club: club.name, n: (m || now).toLocaleString("en-US") };
    ctx.career.post({ kind: "club", authorId: -1, clubId: club.id, name: club.name, handle: club.handle || String(club.name).replace(/\W+/g, "").toLowerCase(), followers: club.followers, verified: true, text: t(lead ? L("Nummer 1! Kein Decal verkauft sich diese Saison besser als unseres. Danke an alle, die es fahren 💙", "Number one! No decal sells better than ours this season. Thanks to everybody driving it 💙") : L("{n} von euch fahren unser Decal. Wahnsinn 🚗", "{n} of you drive our decal. Unreal 🚗"), v) }, s);
    if (lead || m >= 50000) ctx.career.news({ headline: t(lead ? L("Bestseller: Das Decal von {club} steht auf Platz 1", "Best seller: {club}'s decal is number one") : L("{club} verkauft {n} Decals", "{club} sells {n} decals"), v), body: t(L("Im Esports-Shop greifen die Fans zu. In Ranked sieht man das Design immer öfter.", "Fans are buying in the esports shop. In ranked the design shows up more and more.")), category: "club", teamId: club.id }, s);
    ctx.career.remember({ type: "esports:sales", text: `${club.name}: ${now} decals sold`, teams: [club.id], data: { n: now, first: lead } }, s);
  }

  function view(/** @type {any} */ s) {
    if (!isCareer(s)) return null;
    const b = box(s);
    const mine = own(s);
    const name = (/** @type {number} */ id) => ((s.teams || []).find((/** @type {any} */ x) => x && x.id === id) || {}).name || "?";
    const decals = ctx.services.has("car-decals") ? (ctx.services.get("car-decals").list() || []).map((/** @type {any} */ x) => ({ id: x.id, name: x.name })) : [];
    const list = E.top(b.sold, 12);
    const all = E.top(b.sold, 999);
    return {
      club: mine ? { id: mine.id, name: mine.name } : null, player: ctx.career.isPlayer(s), season: s.season,
      sold: mine ? b.sold[mine.id] || [0, 0] : [0, 0], fresh: mine ? b.fresh[mine.id] || 0 : 0, money: b.money,
      place: mine ? all.findIndex((x) => x.id === mine.id) + 1 : 0,
      seen: Math.round(seen(s) * 100),
      top: list.map((x) => ({ ...x, name: name(x.id), mine: !!mine && x.id === mine.id })),
      design: { home: decals.find((x) => x.id === b.design.home) || null, away: decals.find((x) => x.id === b.design.away) || null }, decals: decals.slice(0, 40),
      past: b.past.slice().reverse().map((/** @type {any} */ x) => ({ ...x, top: name(x.top) })),
    };
  }
  /** @param {any} s @param {{ side: "home"|"away", id: string }} q */
  function design(s, q) {
    if (!isCareer(s) || !own(s)) return { ok: false, why: "club" };
    const side = q && q.side === "away" ? "away" : "home";
    const list = ctx.services.has("car-decals") ? ctx.services.get("car-decals").list() || [] : [];
    if (q.id && !list.some((/** @type {any} */ x) => x.id === q.id)) return { ok: false, why: "gone" };
    box(s).design[side] = String(q.id || "");
    return { ok: true };
  }
  /** the share of strangers in ranked who drive the user's car: only with a design of the user's own on sale */
  const seen = (/** @type {any} */ s) => ((b, m) => (m && (b.design.home || b.design.away) ? E.seen(sum(b.sold[m.id])) : 0))(box(s), own(s));
  return { sell, view, design, seen };
};
