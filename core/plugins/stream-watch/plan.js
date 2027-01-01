"use strict";

/**
 * What a streamer plays today (pure): Ranked in 1v1, 2v2 or 3v3, or a 6Mans series, alone or with somebody. It follows
 * the stream's title, the real ranks and Rocket League's rules for a party. Nothing in here makes up a rank: who has
 * none in 6Mans plays none, and two who are too far apart for 3v3 play 2v2.
 */

const L = (/** @type {string} */ de, /** @type {string} */ en) => ({ de, en });
/** games of one streamer a day: more would let somebody who only leaves the page open push an MMR as far as they like */
const RANKED_GAMES = 3;
const COLLABS = /** @type {Record<string, number>} */ ({ off: 0, normal: 0.3, often: 0.6 });
/** how often somebody who plays 6Mans streams it: the usual title, and one that names another mode (it gets a new one) */
const SIX_SHARE = { free: 0.5, named: 0.25 };
const PARTNER_LIVE = 0.7;

/** what a title says: { mode: 1|2|3|0, six, team, talk } (talk: they do something else, Ranked only in between) */
function hintOf(/** @type {string} */ title) {
  const s = String(title || "").toLowerCase();
  const m = /\b([123])\s?(?:v|vs|s)\s?\1?\b/.exec(s);
  const six = /\b6\s?-?mans?\b/.test(s);
  return {
    mode: six ? 3 : m ? Number(m[1]) : 0,
    six,
    team: /with (the|my) team|duo|trio|with \{|collab/.test(s),
    talk: /replays|custom maps|community tournament|what's new/.test(s),
  };
}

/**
 * @param {any[]} list who is live with a match to show: { id, key, name, title: { de, en }, region, modes, six: rank|null, mates: [{ key, name, by, modes, six }] }
 * @param {{ rand: (salt: string) => () => number, collabs?: string, pairOk: (a: number, b: number) => boolean }} o
 * @returns {{ plans: Map<string, any>, more: any[] }} plans by key; more: partners who are live because of it
 */
function choose(list, o) {
  const plans = new Map();
  const more = [];
  const share = COLLABS[String(o.collabs)] ?? COLLABS.normal;
  const mmr = (/** @type {any} */ x, /** @type {number} */ mode) => (x.modes && x.modes[mode] ? x.modes[mode].mmr : null);
  for (const s of list) {
    if (plans.has(s.key)) continue;
    const r = o.rand("plan:" + s.key);
    const [a, b, c, d, e] = [r(), r(), r(), r(), r()];
    const hint = hintOf(s.title.en);
    const sixes = hint.six || (!hint.talk && c < (hint.mode ? SIX_SHARE.named : SIX_SHARE.free));
    const free = (/** @type {any} */ x) => x.key !== s.key && !plans.has(x.key);
    const together = share > 0 && !hint.talk && hint.mode !== 1 && (hint.team || a < share);
    let plan = null;
    if (together) {
      const mates = (s.mates || []).filter(free);
      const others = list.filter((x) => free(x) && !hintOf(x.title.en).talk && hintOf(x.title.en).mode !== 1);
      const near = others.filter((x) => x.region === s.region);
      // the own club first, then whoever is live, first of all from the same region
      const pool = mates.length && (hint.team || b < 0.6) ? mates : [...near, ...others.filter((x) => x.region !== s.region)].slice(0, 6);
      const six = s.six ? pool.filter((x) => x.six === s.six && x.region === s.region) : [];
      if (six.length && sixes) plan = { kind: "six", mode: 3, with: [six[Math.floor(d * six.length)]] };
      else if (!hint.six) {
        // three of a club together: no rule holds a full team apart
        if (mates.length > 1 && pool === mates && hint.mode !== 2 && e < 0.4 && mates.slice(0, 2).every((x) => mmr(x, 3) != null)) plan = { kind: "ranked", mode: 3, with: mates.slice(0, 2) };
        else {
          const fits = pool.filter((x) => mmr(x, 2) != null || mmr(x, 3) != null);
          const x = fits[Math.floor(d * fits.length)];
          if (x) {
            let mode = hint.mode || (e < 0.6 ? 2 : 3);
            if (mode === 3 && (mmr(s, 3) == null || mmr(x, 3) == null || !o.pairOk(mmr(s, 3), mmr(x, 3)))) mode = 2;
            if (mmr(s, mode) != null && mmr(x, mode) != null) plan = { kind: "ranked", mode, with: [x] };
          }
        }
      }
    }
    if (!plan) {
      if (s.six && sixes && (hint.six || !hint.team)) plan = { kind: "six", mode: 3, with: [] };
      else {
        const any = d < 0.15 ? 1 : d < 0.62 ? 2 : 3;
        const mode = [hint.six ? 0 : hint.mode, any, 2, 3, 1].find((m) => m && mmr(s, m) != null);
        if (!mode) continue;
        plan = { kind: "ranked", mode, with: [] };
      }
    }
    const people = [s, ...plan.with];
    const names = (/** @type {any} */ me) => people.filter((x) => x !== me).map((x) => x.name).join(" & ");
    const id = people.map((x) => x.key).sort().join("+");
    const live = new Set(list.map((x) => x.key));
    people.forEach((x, i) => {
      if (i && !live.has(x.key)) {
        if (o.rand("live:" + x.key)() >= PARTNER_LIVE) return;
        more.push(x);
      }
      plans.set(x.key, { id, kind: plan.kind, mode: plan.mode, party: people.length > 1, keys: [x.key, ...people.filter((y) => y !== x).map((y) => y.key)], first: s.key, title: titleFor(plan, x, names(x), i ? hintOf(x.title ? x.title.en : "") : hint, s.six) });
    });
    const on = people.filter((x) => plans.has(x.key)).map((x) => x.key);
    for (const x of people) if (plans.has(x.key)) plans.get(x.key).live = on.filter((k) => k !== x.key);
  }
  return { plans, more };
}

/** a title that is true, { text, vars }; null when the stream's own one fits what is played */
function titleFor(/** @type {any} */ plan, /** @type {any} */ x, /** @type {string} */ names, /** @type {any} */ hint, /** @type {string} */ rank) {
  const vars = { m: `${plan.mode}v${plan.mode}`, r: rank, n: names };
  if (plan.kind === "six") return { text: names ? L("6Mans Rang {r} mit {n}", "6Mans Rank {r} with {n}") : L("6Mans Rang {r}: heute wird hochgespielt", "6Mans Rank {r}: moving up today"), vars };
  if (names) return { text: L("Ranked {m} mit {n}", "Ranked {m} with {n}"), vars };
  if (hint.team || hint.six || (hint.mode && hint.mode !== plan.mode)) return { text: L("Ranked {m}, Solo Queue", "Ranked {m}, solo queue"), vars };
  return null;
}

module.exports = { RANKED_GAMES, COLLABS, hintOf, choose };
