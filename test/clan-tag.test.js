"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { loadWindow, byKey, text } = require("../sdk/testing");
const { Kernel } = require("../core/kernel/kernel");
const { Logger } = require("../core/kernel/logger");
const { tempDir } = require("./fixtures/temp");
const { teamTags } = require("../core/plugins/clan-tag/tags");

/** friends: the players without a team who are in a clan of friends; old: clan data of a save of beta.30, or a function of the state */
function boot(t, mode = "player", { friends = [], old = null } = {}) {
  const root = tempDir("bh-clan-");
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const id of ["clan-tag", "social"])
    fs.cpSync(path.join(__dirname, "../core/plugins", id), path.join(root, "plugins", id), { recursive: true });
  const k = new Kernel({
    coreVersion: "0.2.0-beta.68",
    gameVersion: "0.2.0-beta.68",
    dataDir: path.join(root, "data"),
    logger: new Logger({ console: false }),
    pluginDirs: [{ path: path.join(root, "plugins"), source: "builtin" }],
  });
  const s = {
    mode,
    currentDate: "2026-03-01",
    userPlayerId: mode === "player" ? 1 : null,
    userTeamId: 10,
    teams: [
      { id: 10, name: "Gentle Mates", playerIds: [1, 2, 3, 4] },
      { id: 20, name: "Team Orange", playerIds: [5, 6] },
    ],
    players: Array.from({ length: 25 }, (_, i) => ({ id: i + 1, name: "P" + (i + 1), rating: 70, teamId: i < 4 ? 10 : i < 6 ? 20 : -1 })),
    fixtures: [],
    social: { posts: [], follows: [] },
  };
  k.game = { state: () => s, careerType: () => mode, save: () => true, scopeGet: () => undefined, scopeSet: () => {}, scopes: {} };
  k.language = () => "en";
  k.career.rand = (key) => () => (key.startsWith("clan:team:") ? 0.1 : key.startsWith("clan:fan:") ? (friends.includes(Number(key.slice(9))) ? 0 : 0.9) : 0);
  if (old) s.rlcCore = { v: 1, settings: {}, plugins: { "clan-tag": { v: 1, data: old } } };
  k.start();
  assert.equal(k.plugins.get("clan-tag").status, "active", k.plugins.get("clan-tag").problems.join());
  const load = () => k.events.emit("game:career-loaded", { state: s, type: mode });
  load();
  const view = () => k.invoke("clan-tag", "view", {});
  const change = (op, args = {}) => k.invoke("clan-tag", "change", { op, ...args });
  const match = (mates = [], opps = [5]) => {
    const row = (id) => ({ id, kind: "p", name: "P" + id });
    return k.services.get("clan-tag").match(s, { id: 5, mode: mates.length + 1, mates: mates.map(row), opps: opps.map(row) });
  };
  const name = (id) => k.services.get("clan-tag").name(s, id, "P" + id);
  const data = () => s.rlcCore.plugins["clan-tag"].data;
  const move = (id, to) => {
    for (const x of s.teams) x.playerIds = x.playerIds.filter((y) => y !== id);
    s.players.find((p) => p.id === id).teamId = to;
    s.teams.find((x) => x.id === to)?.playerIds.push(id);
  };
  return { s, k, view, change, match, load, name, data, move };
}
test("clan: migration, personal membership, limits, visibility and shared results", async (t) => {
  const { s, k, view, change, match, load } = boot(t);
  assert.ok(!(await view()).c);
  for (const tag of ["ЯЯ", "a", "12345", "A!"]) assert.ok(!(await change("create", { tag, name: "Testing" })).ok);
  assert.ok((await change("create", { tag: "ggg", name: "Good Game Gamers" })).ok);
  assert.ok(!(await change("create", { tag: "AA", name: "Second" })).ok);
  assert.equal(match().blue.name, "Good Game Gamers");
  assert.equal(match().blue.names[0], "[GGG] P1");
  assert.equal(s.players[0].name, "P1");
  await change("invite", { id: 2 });
  assert.equal(match([2]).blue.tag, "GGG");
  assert.equal(match([2, 3]).blue.name, null);
  k.events.emit("ranked:game", { clanMates: [2], won: true });
  load();
  assert.equal((await view()).c.wins, 1);
  assert.equal((await view()).best, "P2");
  await change("show");
  assert.equal(match([2]).blue.name, null);
  assert.equal(match().blue.names[0], "P1");
  for (let id = 3; id <= 20; id++) assert.ok((await change("invite", { id })).ok);
  assert.ok(!(await change("invite", { id: 21 })).ok);
  assert.equal((await view()).c.members.length, 20);
});
test("clan: team roster, substitute, transfers and free agency", async (t) => {
  const { s, view, change } = boot(t);
  assert.ok(!(await change("create", { team: true, tag: "GM" })).ok, "the team has its clan already");
  assert.ok((await change("answer", { id: (await view()).invites[0].id, yes: true })).ok);
  assert.deepEqual((await view()).c.members, [2, 3, 4, 1]);
  assert.ok(!(await change("invite", { id: 5 })).ok);
  s.players[3].teamId = -1;
  s.teams[0].playerIds[3] = 7;
  s.players[6].teamId = 10;
  assert.deepEqual((await view()).c.members, [2, 3, 1, 7]);
  s.freeAgency = { from: 10 };
  assert.ok(!(await view()).c);
  s.players[0].teamId = -1;
  assert.ok(!(await view()).c);
  assert.ok(!(await change("create", { team: true, tag: "GM" })).ok);
});
test("clan: Garage renders creation, keyboard and member views", async (t) => {
  const { k, change } = boot(t);
  const win = loadWindow(path.join(__dirname, "../core/plugins/clan-tag"), {
    language: "en",
    invoke: (a, q) => k.invoke("clan-tag", a, q),
  });
  t.after(() => win.restore());
  const render = async () => {
    const page = win.render("clan-tag.garage");
    await new Promise((resolve) => setImmediate(resolve));
    return page;
  };
  const page = await render();
  assert.match(text(page), /Create clan/);
  win.click(byKey(page, "clan/pad/Tag")[0]);
  assert.equal(byKey(win.overlays[0].body, "clan/key/").length, 36);
  await change("create", { tag: "GG", name: "Good Game" });
  assert.match(text(await render()), /\[GG\] P1/);
});
test("clan: declines respect cooldowns and switching settings preserves membership", async (t) => {
  const { s, k, change, view, match } = boot(t);
  await change("create", { name: "Players", tag: "GG" });
  k.career.rand = () => () => 0.99;
  const no = await change("invite", { id: 2 });
  assert.equal(no.days, 14);
  assert.ok(no.reason);
  k.career.rand = () => () => 0;
  assert.ok(!(await change("invite", { id: 2 })).ok);
  s.currentDate = "2026-03-15";
  assert.ok((await change("invite", { id: 2 })).ok);
  k.settings.set("clan-tag", "rename", false);
  assert.equal(match([2]).blue.name, null);
  assert.equal(match([2]).blue.names[1], "[GG] P2");
  k.settings.set("clan-tag", "npc", false);
  assert.equal(match([2]).blue.names[1], "P2");
  assert.deepEqual((await view()).c.members, [1, 2]);
});

test("clan: declining costs no relationship and a teammate can request a fresh invitation",async t=>{
  const {k,view,change}=boot(t);
  const a=(await view()).invites[0];
  const before=k.career.score(2,1);
  assert.ok((await change("answer",{id:a.id,yes:false})).ok);
  assert.equal((await view()).invites.length,0);
  assert.equal(k.career.score(2,1),before);
  await change("request");
  assert.equal((await view()).invites[0].id,a.id);
});

test("clan: SCORED setting changes game names without removing scoreboard tags", async t => {
  const { k, match } = boot(t);
  const a = (await k.invoke("clan-tag","view",{})).invites[0];
  await k.invoke("clan-tag","change",{op:"answer",yes:true,id:a.id});
  const initial = match([2],[5,6]);
  assert.equal(initial.clanScored, false);
  assert.deepEqual(initial.blue.gameNames, ["P1", "P2"]);
  k.settings.set("clan-tag", "scored", true);
  const on = match([2],[5,6]);
  assert.equal(on.clanScored,true);
  assert.equal(on.clanChat,false);
  k.settings.set("clan-tag","chat",true);
  assert.equal(match([2],[5,6]).clanChat,true);
  assert.deepEqual(on.blue.gameNames,on.blue.names);
  k.settings.set("clan-tag","scored",false);
  const off = match([2],[5,6]);
  assert.equal(off.clanScored,false);
  assert.equal(off.clanChat,true);
  assert.deepEqual(off.blue.gameNames,["P1","P2"]);
  assert.deepEqual(off.orange.gameNames,["P5","P6"]);
  assert.deepEqual(off.clanNames,on.clanNames);
  assert.equal(off.clanNames.length,4);
  assert.deepEqual(off.orange.names,on.orange.names);
  assert.equal(off.blue.name,"Gentle Mates");
});

test("clan: manager edits only the team tag", async (t) => {
  const { change, view } = boot(t, "manager");
  assert.ok(!(await change("create", { tag: "GM", name: "Custom" })).ok);
  await change("create", { team: true, tag: "GM" });
  await change("edit", { tag: "new", name: "Other" });
  const { c } = await view();
  assert.equal(c.name, "Gentle Mates");
  assert.equal(c.tag, "NEW");
});
for (const yes of [true, false]) {
  test("clan: Garage refreshes the Social badge after " + (yes ? "accepting" : "declining"), async (t) => {
    const { k, s, view } = boot(t);
    const badge = () => {
      const core = { plugins: {} };
      k.events.emit("game:snapshot", { state: s, snapshot: {}, core });
      return core.plugins.social.open;
    };
    const win = loadWindow(path.join(__dirname, "../core/plugins/clan-tag"), {
      language: "en", invoke: (a, q) => k.invoke("clan-tag", a, q),
    });
    t.after(() => win.restore());
    let shown = badge();
    assert.equal(shown, 1);
    win.ctx.game.refresh = async () => { shown = badge(); };
    const id = (await view()).invites[0].id;
    const page = win.render("clan-tag.garage");
    await new Promise(resolve => setImmediate(resolve));
    win.click(byKey(page, "clan/answer/" + id + yes)[0]);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(shown, 0);
    assert.equal((await k.invoke("social", "view", {})).open.length, 0);
  });
}

test("clan: incoming invitation in Social, symmetric renaming, member permissions", async (t) => {
  const { k, view, match } = boot(t);
  const a = (await view()).invites[0];
  const v = await k.invoke("social", "view", {});
  assert.equal(v.open.find((x) => x.kind === "clan").id, a.id);
  assert.ok((await k.invoke("social", "answer", { kind: "clan", yes: true, id: a.id })).ok);
  assert.equal(match([2], [5, 6]).orange.name, "Team Orange");
  assert.equal(match([2], [5, 6]).blue.name, "Gentle Mates");
  assert.ok(!(await view()).leader);
});

// ---- every player wears the tag of their team (issue 123)
const clan = (id, tag, name, team, members, more = {}) => ({ id, tag, name, team, leader: members[0] ?? null, members, cooldown: {}, games: 0, wins: 0, partners: {}, history: [], ...more });
const save = (clans, more = {}) => ({ clans, next: 90, seen: { 10: true, 20: true }, seeded: true, former: [], invites: [], declined: {}, show: true, ...more });

test("clan: new career, every team has a clan and friends' clans are for players without a team", async (t) => {
  const { name, data, k, s } = boot(t, "player", { friends: [2, 5, 8, 9] });
  for (const id of [2, 3, 4]) assert.equal(name(id), "[M8] P" + id);
  for (const id of [5, 6]) assert.equal(name(id), "[ORA] P" + id);
  for (const id of [8, 9]) assert.equal(name(id), "[AIR] P" + id);
  assert.equal(name(7), "P7");
  assert.equal(name(1), "P1", "the user is asked first");
  assert.equal(data().invites.length, 1);
  k.settings.set("clan-tag", "npc", false);
  assert.equal(name(5), "P5");
  k.settings.set("clan-tag", "npc", true);
  s.teams.push({ id: 30, name: "Night Owls", playerIds: [7] });
  s.players[6].teamId = 30;
  assert.equal(name(7), "[NO] P7", "a new team has its tag at once");
});

test("clan: a transfer changes the tag at once, also in the background, and for free agents", async (t) => {
  const { name, move, s, load } = boot(t, "player", { friends: [5] });
  move(2, 20);
  assert.equal(name(2), "[ORA] P2");
  move(2, -1);
  assert.equal(name(2), "P2");
  move(5, -1);
  assert.equal(name(5), "[AIR] P5", "back with the friends");
  move(5, 10);
  assert.equal(name(5), "[M8] P5");
  s.players[4].retired = true;
  assert.equal(name(5), "P5");
  load();
  assert.equal(name(6), "[ORA] P6");
});

test("clan: a career of beta.30 gets the missing tags, and players with a team leave the friends' clans", async (t) => {
  const { name, data, view, load } = boot(t, "player", {
    friends: [8],
    old: save([clan(1, "GG", "Good Games", null, [2, 5, 8, 9]), clan(2, "TO", "Team Orange", 20, [6], { roster: [5, 6] })]),
  });
  for (const id of [2, 3, 4]) assert.equal(name(id), "[M8] P" + id);
  for (const id of [5, 6]) assert.equal(name(id), "[ORA] P" + id);
  assert.equal(name(8), "[AIR] P8");
  assert.equal((await view()).invites[0].name, "[M8] Gentle Mates");
  assert.equal(data().clans.length, 1, "only the clan of the user's team is saved");
  const once = JSON.stringify(data());
  load();
  assert.equal(JSON.stringify(data()), once);
});

test("clan: a career of beta.30 keeps what the user chose", async (t) => {
  // a clan of their own with a mate and a free agent in it, and a declined invitation of the team
  const own = boot(t, "player", {
    old: save([clan(1, "PALS", "My Pals", null, [1, 2, 7]), clan(2, "GM", "Gentle Mates", 10, [3, 4], { roster: [1, 2, 3, 4] })], { declined: { 2: true } }),
  });
  assert.deepEqual((await own.view()).c.members, [1, 2, 7]);
  assert.equal(own.name(2), "[PALS] P2");
  assert.equal(own.name(3), "[M8] P3");
  assert.equal((await own.view()).invites.length, 0);
  assert.equal((await own.view()).declined, true);
  own.move(2, 20);
  assert.equal(own.name(2), "[ORA] P2", "a new team, a new tag");
  own.move(7, 20);
  own.load();
  assert.deepEqual((await own.view()).c.members, [1]);
  // a tag the user changed as the leader of the team's clan
  const led = boot(t, "player", { old: save([clan(1, "COOL", "Gentle Mates", 10, [1, 2, 3, 4], { roster: [1, 2, 3, 4] })]) });
  assert.equal((await led.view()).c.tag, "COOL");
  assert.equal((await led.view()).leader, true);
  assert.equal(led.name(3), "[COOL] P3");
  assert.equal(led.s.teams[0].clanTag, "COOL", "travels with the world of a career together");
});

test("clan: a manager's team, its changed tag stays after they left, a clan broken up stays away", async (t) => {
  const { name, change, view, s, load } = boot(t, "manager");
  assert.equal(name(2), "[M8] P2");
  await change("edit", { tag: "new" });
  s.userTeamId = 20;
  load();
  assert.equal(name(2), "[NEW] P2");
  assert.equal((await view()).c.tag, "ORA");
  await change("disband");
  assert.equal((await view()).c, undefined);
  load();
  assert.equal(name(5), "P5");
  assert.ok((await change("create", { team: true, tag: "OJ" })).ok);
  assert.equal(name(5), "[OJ] P5");
  await change("disband");
  s.userTeamId = 10;
  load();
  assert.equal(name(5), "[ORA] P5", "somebody else runs that team now");
  // broken up in beta.30, and one that never had a clan
  const gone = boot(t, "manager", { old: save([]) });
  assert.equal((await gone.view()).c, undefined);
  const never = boot(t, "manager", { old: save([], { seen: {} }) });
  assert.equal((await never.view()).c.tag, "M8");
});

test("clan: the user is asked into a clan of friends of somebody they know", async (t) => {
  const { k, s, name, data, change, view } = boot(t, "player", { friends: [8, 9, 10, 11, 12] });
  k.career.score = (a) => (a === 9 ? 60 : 0);
  s.currentDate = "2026-03-02";
  k.events.emit("game:day-advanced", { state: s });
  const c = data().clans.find((x) => x.team == null);
  assert.deepEqual(c.members, [8, 9, 10, 11]);
  assert.ok((await change("answer", { id: c.id, yes: true })).ok);
  assert.equal((await view()).c.tag, "AIR");
  assert.equal(name(1), "[AIR] P1");
  assert.equal(name(12), "[AIR] P12");
});

test("clan: teams of the career that are no clubs have no tag (Road to Pro, national and duel sides)", async (t) => {
  const { s, name } = boot(t);
  s.teams.push({ id: 30, name: "Free Agent", abbrev: "FA", rlcFreeAgent: true, playerIds: [7] }, { id: 40, name: "France", national: true, playerIds: [8] });
  s.players[6].teamId = 30;
  s.players[7].teamId = 40;
  assert.equal(name(7), "P7");
  assert.equal(name(8), "P8");
});

test("clan tags: real short forms, clear, unique in a region, nothing offensive", () => {
  const team = (id, name, abbrev, region = "eu") => ({ id, name, abbrev, region });
  const tags = (list, ...more) => [...teamTags(list, ...more).values()].length && list.map((x) => teamTags(list, ...more).get(x.id));
  // the game fills short abbreviations up with X
  assert.deepEqual(tags([team(1, "Team Vitality", "VIT"), team(2, "Wildcard", "WXX", "oce"), team(3, "Gen.G Mobil1 Racing", "G.G", "na"), team(4, "Twisted Minds", "TMX", "mena"), team(5, "Bad way", "BXX", "sam"), team(6, "lsf", "LXX", "na")]), ["VIT", "WC", "GENG", "TM", "BW", "LSF"]);
  // an abbreviation somebody chose stays, also for a known name: the editor, a pack, the tags of an earlier season
  assert.deepEqual(tags([team(1, "Wildcard", "WILD"), team(2, "Pioneers", "PNR"), team(3, "Team Falcons", "FALC")]), ["WILD", "PNR", "FALC"]);
  // the same tag twice in a region: the known one keeps it, whoever comes first; elsewhere it is free
  assert.deepEqual(tags([team(1, "Kaydop Corp", "KCX"), team(2, "Karmine Corp", "KC"), team(3, "Kings Cross", "KCX", "na")]), ["KAY", "KC", "KC"]);
  // the user's choice moves nobody else's real tag
  assert.deepEqual(tags([team(1, "Mine", "MIN"), team(2, "Team Vitality", "VIT")], (x) => (x.id === 1 ? "VIT" : null)), ["VIT", "VIT"]);
  // by accident
  assert.deepEqual(tags([team(1, "Nightfall", "NIG"), team(2, "Salty Avengers", "SA"), team(3, "Super Snails", "SSX")]), ["NGH", "SAL", "SUP"]);
  // the friends' tags are not for teams
  assert.deepEqual(tags([team(1, "Old Town", "OTX")], () => null, ["OT"]), ["OLD"]);
  // names without a letter or with one only, and many of the same name
  const odd = [team(1, "忍者", ""), team(2, "1", "1XX"), team(3, "Þór", undefined), ...Array.from({ length: 60 }, (_, i) => team(10 + i, "The Same Name", "SNX"))];
  const got = tags(odd);
  for (const tag of got) assert.match(tag, /^[A-Z0-9]{2,4}$/);
  assert.equal(new Set(got).size, got.length);
});

test("clan tags: every club of World plus and of the RLCS records has one, no two the same in a region", () => {
  const orgs = ["rl-legendary-teams", "rl-liquipedia"].flatMap((f) => Object.values(require("../core/plugins/world-plus/packs/" + f + ".json").orgs)).map((o, id) => ({ id, name: o.name, abbrev: o.tag, region: o.region }));
  const looks = Object.entries(require("../core/plugins/historical/records.js").read().looks).map(([k, v], id) => ({ id, name: k.split(":")[1], abbrev: v.tag, region: k.split(":")[0] }));
  for (const list of [orgs, looks]) {
    const tags = teamTags(list);
    const seen = new Set();
    for (const x of list) {
      const tag = tags.get(x.id);
      assert.match(tag, /^[A-Z0-9]{2,4}$/, x.name);
      assert.ok(!seen.has(x.region + tag), `${x.region} ${tag} twice (${x.name})`);
      seen.add(x.region + tag);
    }
  }
  const then = teamTags(looks);
  const old = new Map(looks.map((x) => [x.name, then.get(x.id)]));
  for (const [name, tag] of [["cloud9", "C9"], ["ibuypower", "IBP"], ["flipsid3tactics", "F3"], ["envy", "NV"]]) assert.equal(old.get(name), tag);
});
