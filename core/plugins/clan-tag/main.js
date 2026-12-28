"use strict";

const { teamTags, fromName, given } = require("./tags");

/** the clans of friends, for players without a team */
const fun = [
  { tag: "AIR", name: "Air Time" },
  { tag: "GG", name: "Good Games" },
  { tag: "OT", name: "Overtime" },
  { tag: "BUMP", name: "Bumper Cars" },
];
/** the share of players without a team who are in a clan of friends, and how many are in one */
const FRIENDS = 0.18;
const FRIENDS_SIZE = 4;

/** what beta.30 and before gave a team's clan first (only to see in an old save whether the user changed it) */
function oldTag(team) {
  const clean = (x) => String(x || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  const name = clean(team.name) || "RL";
  const initials = clean(String(team.name || "").split(/\s+/).map((w) => w[0]).join(""));
  return [clean(team.abbrev), initials, name, name + "G"].map((x) => x.slice(0, 4)).find((x) => x.length >= 2) || "RL";
}

module.exports = function activate(ctx) {
  const store = ctx.store.define({
    version: 1,
    defaults: () => ({
      clans: [],
      next: 1,
      // tags the user gave a team (team id -> tag), and the team whose clan the user broke up
      tags: {},
      off: null,
      // not used any more; a save that goes back to beta.30 needs it
      seen: {},
      former: [],
      invites: [],
      declined: {},
      show: true,
    }),
  });
  const enabled = (s) => s && Array.isArray(s.players) && Array.isArray(s.teams) && ctx.game.runsFor(s);
  const user = (s) => (ctx.career.isPlayer(s) ? s.userPlayerId : null);
  const day = (s) => Math.floor(Date.parse(s.currentDate) / 86400000);
  const roll = (key) => ctx.career.rand("clan:" + key)();
  const score = (a, b) => Number(ctx.career.score(a, b)) || 0;
  const find = (d, id) => d.clans.find((c) => c.members.includes(id));
  const mine = (s, d) => (user(s) == null ? d.clans.find((c) => c.managed && c.team === s.userTeamId) : find(d, user(s)));
  const player = (s, id) => s.players.find((p) => p.id === id);
  const isClub = (t) => t.id >= 0 && !t.rlcFreeAgent && !t.national && !t.duelSide;
  const club = (s) =>
    !s.freeAgency && s.teams.find((t) => t.id === (user(s) == null ? s.userTeamId : player(s, user(s))?.teamId) && isClub(t));
  const roster = (s, t) =>
    (t.playerIds || []).filter((id) => {
      const p = player(s, id);
      return p && p.teamId === t.id && !p.retired && p.role !== "coach";
    });
  function create(d, tag, name, team, leader) {
    const c = { id: d.next++, tag, name, team, leader, members: [], cooldown: {}, games: 0, wins: 0, partners: {}, history: [] };
    d.clans.push(c);
    return c;
  }
  function remove(c, id) {
    c.members = c.members.filter((x) => x !== id);
    if (c.leader === id) c.leader = c.members[0] ?? null;
  }
  function join(s, d, c, id) {
    const before = find(d, id);
    if (before) remove(before, id);
    c.members.push(id);
    c.leader ??= id;
    delete c.cooldown[id];
    // somebody with a team in a clan of friends: there until the next move
    if (c.team == null) (c.at ||= {})[id] = player(s, id)?.teamId;
  }

  // ---- the tag of a player: from the team they are in now, so every transfer changes it at once
  /** the tags of all teams, worked out again only when a team changed @type {WeakMap<any, { rows: any[], tags: Map<number, string> }>} */
  const worked = new WeakMap();
  const chosen = (d, team) => d.tags?.[team.id] || team.clanTag || null;
  const same = (row, team, d) => row && row[0] === team.id && row[1] === team.name && row[2] === team.abbrev && row[3] === team.region && row[4] === chosen(d, team);
  function tagsOf(s, d) {
    const teams = s.teams.filter(isClub);
    const old = worked.get(s);
    if (old && old.rows.length === teams.length && teams.every((team, i) => same(old.rows[i], team, d))) return old.tags;
    const tags = teamTags(teams, (team) => chosen(d, team), fun.map((x) => x.tag));
    worked.set(s, { rows: teams.map((team) => [team.id, team.name, team.abbrev, team.region, chosen(d, team)]), tags });
    return tags;
  }
  /** the clan of friends of a player without a team: always the same one for the same player */
  function friendsOf(id) {
    const n = roll("fan:" + id);
    return n < FRIENDS ? fun[Math.floor((n / FRIENDS) * fun.length) % fun.length] : null;
  }
  /** the clan whose tag a player wears: { tag, name, team, managed }, or null */
  function clanOf(s, d, id) {
    if (id === user(s)) return find(d, id) || null;
    const p = player(s, id);
    if (!p || p.retired) return null;
    const own = d.clans.find((c) => c.team == null && c.members.includes(id));
    const team = s.teams.find((t) => t.id === p.teamId && isClub(t));
    if (!team) return own || friendsOf(id);
    if (own && stays(s, own, p)) return own;
    if (d.off === team.id) return null;
    return { tag: tagsOf(s, d).get(team.id), name: team.name, team: team.id, managed: user(s) == null && team.id === s.userTeamId };
  }
  /** the user's own clan keeps somebody they invited, until that player changes teams */
  const stays = (s, c, p) => user(s) != null && c.members.includes(user(s)) && c.at?.[p.id] === p.teamId;

  /** a save of beta.30 or before: a clan for some teams, each with its members */
  function upgrade(s, d, t) {
    const uid = user(s);
    if (d.tags) return;
    d.tags = {};
    d.off = null;
    const teams = new Map(s.teams.map((x) => [x.id, x]));
    const made = (id) => d.seen[id] && roll("team:" + id) <= 0.67; // the clan came with the career, not from the user
    for (const c of d.clans) {
      const team = teams.get(c.team);
      const byUser = uid == null ? c.managed && !made(c.team) : c.leader === uid;
      if (team && (byUser || c.tag !== oldTag(team))) choose(d, team, c.tag);
      if (c.team == null && uid != null && c.members.includes(uid)) {
        c.at = {};
        for (const id of c.members) c.at[id] = player(s, id)?.teamId;
      }
      delete c.roster;
    }
    // a manager's team that had a clan and has none: broken up by the user
    if (uid == null && t && made(t.id) && !d.clans.some((c) => c.team === t.id)) d.off = t.id;
    // the clans of friends nobody asked the user into come from the players themselves now (friendsOf)
    d.clans = d.clans.filter(
      (c) => c.team != null || c.members.includes(uid) || d.invites.includes(c.id) || d.declined[c.id] || !fun.some((f) => f.name === c.name && f.tag === c.tag),
    );
    d.seen = {};
    delete d.seeded;
  }
  /** the user gives a team its tag; on the team itself it travels with the world of a career together */
  function choose(d, team, tag) {
    d.tags[team.id] = tag;
    team.clanTag = tag;
  }
  function invite(s, d, c, p) {
    const id = p.id,
      now = day(s);
    if (c.cooldown[id] > now) return { error: "Wait before inviting again", days: c.cooldown[id] - now };
    const old = clanOf(s, d, id);
    const me = player(s, user(s));
    const rel = score(id, me?.id);
    const ties = c.members.reduce((v, x) => v + score(id, x), 0) / Math.max(1, c.members.length);
    const base = rel >= 40 ? 0.84 : d.former.includes(id) ? 0.55 : 0.18;
    const chance = Math.max(0.03, Math.min(0.98, base + rel / 500 + ties / 600 + ((me?.rating || 60) - (p.rating || 60)) / 180 - (old ? 0.1 : 0)));
    if (roll([c.id, id, now]) >= chance) {
      const days = rel < -40 ? 30 : rel < 20 ? 14 : rel < 60 ? 10 : 5;
      c.cooldown[id] = now + days;
      return { ok: true, refused: true, days, reason: old ? "Playing with friends" : "Tags aren't for me", tag: old?.tag };
    }
    join(s, d, c, id);
    return { ok: true };
  }

  /** keeps the stored clans right: the user's, the one of the user's team, and those the user was asked into */
  function sync(s) {
    const d = store.get(s),
      uid = user(s),
      t = club(s) || null;
    upgrade(s, d, t);
    const teams = new Map(s.teams.filter(isClub).map((x) => [x.id, x]));
    const own = t ? roster(s, t) : [];
    for (const id of d.roster || []) if (id !== uid && !own.includes(id) && !d.former.includes(id)) d.former.push(id);
    d.roster = own;
    if (d.off != null && d.off !== t?.id) d.off = null;
    const players = d.clans.length ? new Map(s.players.map((p) => [p.id, p])) : null;
    for (const c of d.clans) {
      if (c.team != null) {
        if (c.team === t?.id) continue;
        c.managed = false;
        c.members = [];
        c.leader = null;
        continue;
      }
      for (const id of [...c.members]) {
        if (id === uid) continue;
        const p = players.get(id);
        if (p && !p.retired && (!teams.has(p.teamId) || stays(s, c, p))) continue;
        remove(c, id);
        if (c.at) delete c.at[id];
      }
    }
    if (t && d.off !== t.id) {
      let c = d.clans.find((x) => x.team === t.id);
      const mates = own.filter((id) => id !== uid && !d.clans.some((x) => x.team == null && x.members.includes(id)));
      if (!c && (mates.length || uid == null)) c = create(d, "", t.name, t.id, null);
      if (c) {
        c.tag = tagsOf(s, d).get(t.id);
        c.name = t.name;
        c.managed = uid == null;
        c.members = c.members.filter((id) => mates.includes(id) || (id === uid && own.includes(uid)));
        for (const id of mates) if (!c.members.includes(id)) c.members.push(id);
        if (!c.members.includes(c.leader)) c.leader = c.members[0] ?? null;
      }
    }
    // a team the user left keeps its clan only for what the user did there: matches together, a declined invitation
    d.clans = d.clans.filter((c) => c.members.length || c.managed || (c.team != null && teams.has(c.team) && (c.games || d.declined[c.id])));
    d.invites = d.invites.filter((id) => d.clans.some((c) => c.id === id && (c.team == null ? c.members.length < 20 : c.team === t?.id)));
    if (uid != null) {
      const c = t && d.clans.find((x) => x.team === t.id);
      if (c && !c.members.includes(uid) && own.includes(uid) && !d.declined[c.id] && !d.invites.includes(c.id)) d.invites.push(c.id);
    }
    return d;
  }
  /** a clan of friends the user can be asked into: somebody they know, and others with the same tag */
  function friendsClan(s, d, knows) {
    const busy = new Set(d.clans.flatMap((c) => c.members));
    const teams = new Set(s.teams.filter(isClub).map((x) => x.id));
    const lists = new Map(fun.map((f) => [f, []]));
    for (const p of s.players) {
      if (p.id === user(s) || p.retired || p.role === "coach" || teams.has(p.teamId) || busy.has(p.id)) continue;
      lists.get(friendsOf(p.id))?.push(p.id);
    }
    for (const [f, ids] of lists) {
      const i = ids.findIndex(knows);
      if (i < 0) continue;
      const from = i - (i % FRIENDS_SIZE);
      const c = create(d, f.tag, f.name, null, ids[from]);
      c.members = ids.slice(from, from + FRIENDS_SIZE);
      return c;
    }
    return null;
  }
  function suggestions(s, d, t) {
    const list = [tagsOf(s, d).get(t.id), given(t), ...fromName(t.name)];
    return list.filter((x, i) => x && list.indexOf(x) === i).slice(0, 3);
  }
  function offers(s, d) {
    return d.invites
      .map((id) => d.clans.find((c) => c.id === id))
      .filter(Boolean)
      .map((c) => ({
        kind: "clan",
        id: c.id,
        pid: c.leader,
        name: "[" + c.tag + "] " + c.name,
        busy: !!mine(s, d),
      }));
  }
  function action(s, q = {}) {
    if (!q || typeof q !== "object") return { error: "Unavailable" };
    if (!enabled(s) || ctx.game.matchRunning()) return { error: "Unavailable during a match" };
    const d = sync(s),
      c = mine(s, d),
      uid = user(s),
      t = club(s);
    const leader = c && (c.managed || c.leader === uid);
    const fail = { error: "Unavailable" };
    if (q.op === "request") {
      const team = t && d.clans.find(x => x.team === t.id);
      if (c || !team || !d.declined[team.id] || !roster(s,t).includes(uid)) return fail;
      delete d.declined[team.id];
      sync(s);
    } else if (q.op === "answer") {
      const next = d.clans.find((x) => x.id === q.id && d.invites.includes(x.id));
      if (!next || uid == null) return fail;
      if (q.yes) {
        if (c || (next.team == null ? next.members.length >= 20 : !t || next.team !== t.id || !roster(s, t).includes(uid))) return fail;
        join(s, d, next, uid);
      } else d.declined[next.id] = true;
      d.invites = d.invites.filter((id) => id !== next.id);
    } else if (q.op === "create" || q.op === "edit") {
      if (q.op === "create" ? c : !leader) return fail;
      const team = c ? c.team != null : !!q.team;
      if (team && (!t || (uid != null && !roster(s, t).includes(uid)) || (!c && d.clans.some((x) => x.team === t.id)))) return fail;
      if (!team && uid == null) return fail;
      const tag = typeof q.tag === "string" ? q.tag.trim() : "",
        name = team ? t.name : typeof q.name === "string" ? q.name.trim() : "";
      if (!/^[a-z0-9]{2,4}$/i.test(tag)) return { error: "Use 2–4 letters A–Z or digits" };
      if (!team && (name.length < 3 || name.length > 32 || /[\x00-\x1f]/.test(name))) return { error: "Use 3–32 characters" };
      const next = c || create(d, tag, name, team ? t.id : null, uid);
      Object.assign(next, { tag: tag.toUpperCase(), name });
      if (team) {
        choose(d, t, next.tag);
        d.off = null;
      }
      if (!c) {
        if (uid != null) join(s, d, next, uid);
        else next.managed = true;
        if (team) sync(s);
      }
    } else if (!c) return fail;
    else if (q.op === "show") d.show = !d.show;
    else if (q.op === "leave" && !c.managed) {
      remove(c, uid);
      d.declined[c.id] = true;
    } else if (!leader) return fail;
    else if (q.op === "disband") {
      d.clans = d.clans.filter((x) => x !== c);
      if (c.team != null) {
        delete d.tags[c.team];
        delete t.clanTag;
        d.off = c.team;
      }
    }
    else if (q.op === "invite") {
      const p = player(s, q.id);
      if (
        !p ||
        p.retired ||
        p.id === uid ||
        c.members.includes(p.id) ||
        (c.team == null ? c.members.length >= 20 : !t || !roster(s, t).includes(p.id))
      )
        return fail;
      return invite(s, d, c, p);
    } else return fail;
    return { ok: true };
  }
  function view(s, q = {}) {
    if (!enabled(s)) return null;
    const d = sync(s),
      c = mine(s, d),
      uid = user(s),
      t = club(s);
    const name = (id) => player(s, id)?.name || "?";
    const leader = c && (c.managed || c.leader === uid);
    const best = c && Object.keys(c.partners).sort((a, b) => c.partners[b] - c.partners[a])[0];
    const query = String(q?.search || "").toLowerCase();
    const candidates =
      leader && q?.search != null
        ? s.players
            .filter(
              (p) =>
                !p.retired &&
                !c.members.includes(p.id) &&
                (c.team == null || d.roster.includes(p.id)) &&
                p.name.toLowerCase().includes(query),
            )
            .map((p) => ({
              id: p.id,
              name: p.name,
              rel: uid == null ? 0 : score(uid, p.id),
              days: Math.max(0, (c.cooldown[p.id] || 0) - day(s)),
            }))
            .sort((a, b) => b.rel - a.rel)
            .slice(0, 60)
        : [];
    return {
      c,
      leader,
      manager: uid == null,
      me: uid == null ? t?.name : name(uid),
      team: t?.name,
      suggestions: t ? suggestions(s, d, t) : [],
      existing: t && d.clans.some((x) => x.team === t.id),
      declined: t && d.clans.some(x => x.team === t.id && d.declined[x.id]),
      show: d.show,
      invites: offers(s, d),
      candidates,
      names: c?.members.map(name),
      best: best && name(Number(best)),
    };
  }
  ctx.actions.register("view", (q) => view(ctx.game.state(), q));
  ctx.actions.register("change", (q) => {
    const r = action(ctx.game.state(), q);
    if (r.ok) ctx.game.save();
    return r;
  });
  if (ctx.hooks.has("league:socialTransfer")) {
    ctx.hooks.after("league:socialTransfer", (_, args) => {
      if (enabled(args[0])) sync(args[0]);
    });
  }
  ctx.events.on("game:career-loaded", ({ state }) => {
    if (enabled(state)) sync(state);
  });
  ctx.events.on("game:day-advanced", ({ state: s }) => {
    if (!enabled(s)) return;
    const d = sync(s),
      c = mine(s, d),
      uid = user(s);
    if (d.lastDay === s.currentDate || uid == null) return;
    d.lastDay = s.currentDate;
    if (c)
      for (const id of [...c.members]) {
        if (c.team != null || id === uid || id === c.leader) continue;
        if (score(id, uid) < -65 && roll(["exit", id, d.lastDay]) < 0.003) remove(c, id);
      }
    if (d.invites.length < 3 && roll("offer:" + d.lastDay) < 0.04) {
      const x = friendsClan(s, d, (id) => score(id, uid) > 25 || d.former.includes(id));
      if (x) d.invites.push(x.id);
    }
  });

  function visible(s, d, id) {
    if (id !== user(s) && ctx.settings.get("npc", s) === false) return null;
    const c = clanOf(s, d, id);
    return c && (d.show || (id !== user(s) && !c.managed)) ? c : null;
  }
  function match(s, p) {
    if (!enabled(s) || !p || p.scrim != null || !Array.isArray(p.mates) || !Array.isArray(p.opps)) return null;
    const d = sync(s);
    const clanScored = ctx.settings.get("scored", s) === true;
    const clanChat = ctx.settings.get("chat", s) === true;
    const clanNames = [];
    const side = (rows, key) => {
      const stack = roll([p.id, key, "stack"]) < 0.12;
      const tags = rows.map((e) => {
        if (e.kind === "p" || e.kind === "u") return visible(s, d, e.id);
        if (e.kind !== "r" || ctx.settings.get("npc", s) === false) return null;
        const n = roll(stack ? [p.id, key] : ["random", e.key]);
        return stack || n < 0.22 ? fun[Math.floor(n * 100) % fun.length] : null;
      });
      const full =
        rows.length === Number(p.mode) && tags[0] && tags.every((x) => x?.tag === tags[0].tag) && ctx.settings.get("rename", s) !== false;
      const names = rows.map((e, i) => {
        if (!tags[i]) return e.name;
        const tagged = "[" + tags[i].tag + "] " + e.name;
        clanNames.push({ name: e.name, tagged });
        return tagged;
      });
      return {
        name: full ? tags[0].name : null,
        tag: full ? tags[0].tag : null,
        names,
        gameNames: clanScored ? names : rows.map(e => e.name),
      };
    };
    return { blue: side([{ kind: "u", id: user(s), name: player(s, user(s))?.name }, ...p.mates], "blue"), orange: side(p.opps, "orange"), clanScored, clanChat, clanNames };
  }
  ctx.services.provide("clan-tag", {
    match,
    chatEnabled: () => ctx.settings.get("chat", ctx.game.state()) === true,
    offers: (s) => (enabled(s) ? offers(s, store.get(s)) : []),
    answer: (s, q) => action(s, { ...q, op: "answer" }),
    name(s, id, name) {
      if (!enabled(s)) return name;
      const d = store.get(s),
        c = visible(s, d, id);
      return c ? "[" + c.tag + "] " + name : name;
    },
  });
  ctx.events.on("ranked:game", (e) => {
    const s = ctx.game.state();
    if (!enabled(s)) return;
    const d = sync(s),
      c = mine(s, d);
    const ids = (e.clanMates || []).filter((id) => c?.members.includes(id));
    if (!ids.length) return;
    c.games++;
    if (e.won) c.wins++;
    for (const id of ids) c.partners[id] = (c.partners[id] || 0) + 1;
    c.history.unshift({ date: s.currentDate, won: e.won, names: ids.map((id) => player(s, id).name) });
    c.history.length = Math.min(12, c.history.length);
    if (
      d.show &&
      c.games % 8 === 0 &&
      (c.team != null || c.wins >= c.games / 2) &&
      day(s) - (d.posted ?? -Infinity) >= 21 &&
      roll(["post", c.id, c.games]) < 0.35
    ) {
      d.posted = day(s);
      const text = ctx.t(
        c.team == null
          ? { en: "[{tag}] keep winning together in Ranked. Great chemistry!", de: "[{tag}] gewinnt zusammen in Ranked. Starke Chemie!" }
          : {
              en: "Great atmosphere at {name}. The squad keeps queuing together in Ranked.",
              de: "Beste Stimmung bei {name}. Das Team spielt oft zusammen Ranked.",
            },
        { name: c.name, tag: c.tag },
      );
      ctx.career.post({ kind: "fan", authorId: -1, viewer: true, name: "Ranked Watch", handle: "rankedwatch", text }, s);
    }
  });
};
