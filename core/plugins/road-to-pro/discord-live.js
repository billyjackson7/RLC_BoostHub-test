"use strict";

/**
 * The living half of the Discord page: the chat that goes on while you read, the days you were not there, the rank beside a
 * name, the filters of #lft, and everybody who is on no list (crowd.js). discord-ui.js draws the page and asks here.
 *
 * Nothing in here is saved and nothing runs for long: there is one timer, and only while a channel is on the screen. It stops
 * when the page is left or hidden, and after two minutes without a hand on anything it waits for you ("Live chat paused").
 */

module.exports = function discordLive(ctx) {
  const road = ctx.road;
  const { h, L, t, svgSpan, fmtNum, rankIconUrlForMmr } = road;
  const Flow = ctx.roadFlow, Crowd = ctx.roadCrowd, Talks = ctx.roadTalks, Lft = ctx.roadLft, Ranks = ctx.roadRanks;
  const M = 60000;

  // ------------------------------------------------------------------ what is known in this session

  let world = null, worldOf = null;
  const past = new Map(); // "channel|date|pace" -> the posts of that day
  const said = new Map(); // channel -> what was written while you were here
  const seen = new Map(); // the career's own posts: the minute each one got
  const cuts = new Map(); // "channel|date" -> [from, to] minutes of that day's chat that are visible
  const views = new Map(); // channel -> { days: loaded before today, skip: newest posts below the window }
  const soft = new Set(); // channels with something new since this page was opened
  const people = new Map(); // small name -> somebody of the crowd, or null
  let filter = "all";
  let anchor = null; // the post that stays where it is when older ones come in
  let number = 0;

  function forget() {
    for (const x of [past, said, seen, cuts, views, soft, people]) x.clear();
    leave(true);
    filter = "all";
  }
  function worldFor(v) {
    const sc = v.scene;
    if (worldOf === sc) return world;
    if (world && (world.key !== sc.chat?.key || world.day > v.date)) forget();
    const ids = sc.serverMemberIds || {}, servers = {};
    const of = (id) => {
      const set = new Set(ids[id] || []);
      return (sc.members || []).filter((m) => set.has(m.id));
    };
    for (const id of ["rlcs", ...(sc.servers || [])]) {
      let list = null;
      Object.defineProperty(servers, id === "rlcs" ? "rlcs:general" : `t:${id}:general`, { get: () => (list ||= of(id)) });
    }
    const regulars = world && world.key === sc.chat?.key && world.day.slice(0, 7) === v.date.slice(0, 7) && world.count === (sc.servers || []).length ? world.regulars : null;
    world = Flow.world({
      key: sc.chat?.key || sc.since || "2026", pace: sc.chat?.pace, day: v.date, region: sc.region, name: sc.name, mmr: sc.mmr2 || sc.mmr, members: sc.members || [], events: sc.events || [], servers,
      out: [...(sc.duo?.mates || []).map((m) => m.name), ...(sc.stack || [])],
    });
    world.count = (sc.servers || []).length;
    if (regulars) world.regulars = regulars;
    worldOf = sc;
    return world;
  }
  const crowd = () => (road.view?.scene ? worldFor(road.view).crowd : null);
  /** somebody who is on no list of the career, by name */
  function stranger(name) {
    const low = String(name || "").toLowerCase();
    if (!low || !crowd()) return null;
    if (!people.has(low)) people.set(low, crowd().find(low));
    return people.get(low);
  }

  // ------------------------------------------------------------------ the clock

  let lastNow = 0;
  /** minutes since midnight on this PC, never going back while a day of the career lasts */
  function clock() {
    const d = new Date();
    let n = d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
    while (n < lastNow - 720) n += 1440;
    return (lastNow = Math.max(lastNow, n));
  }
  const time = (at) => `${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(Math.floor(at % 60)).padStart(2, "0")}`;

  // ------------------------------------------------------------------ the posts of a channel

  const viewOf = (channel) => {
    if (!views.has(channel)) views.set(channel, { days: 0, skip: 0 });
    return views.get(channel);
  };
  function dayPosts(w, channel, date) {
    const key = `${channel}|${date}|${w.pace}`;
    if (!past.has(key)) {
      past.set(key, Flow.dayOf({ ...w, day: date, get known() { return w.known; } }, channel, date));
      if (past.size > 60) past.delete(past.keys().next().value);
    }
    return past.get(key);
  }
  /** today's chat up to now; what was written while the page was closed is there when it opens again */
  function todayPosts(w, channel, now) {
    const key = `${channel}|${w.day}`, run = state && state.channel === channel && (!state.left || Date.now() - state.left < 5000);
    if (!cuts.has(key)) cuts.set(key, [[0, now]]);
    const list = cuts.get(key), last = list[list.length - 1];
    if (!run && now - last[1] > 1) {
      const from = Math.max(last[1], ...(said.get(channel) || []).filter((m) => m.date === w.day).map((m) => m.at));
      if (now > from) list.push([from, now]);
    }
    return dayPosts(w, channel, w.day).filter((m) => list.some(([a, b]) => m.at >= a && m.at <= b));
  }
  /**
   * What the page shows of a channel: { posts: the oldest first, older, newer }. null: nobody chats there.
   * @param {any} v the page data @param {string} channel @param {any[]} feed the career's own posts, newest first
   */
  function read(v, channel, feed) {
    if (!Flow.kindOf(channel)) return null;
    const w = worldFor(v), view = viewOf(channel), now = clock(), fresh = cuts.has(`${channel}|${w.day}`);
    const own = Flow.timed(feed, w.day, now, seen, fresh);
    const today = todayPosts(w, channel, now), no = Flow.dayNo(w.day), want = filter !== "all" && channel === "lft" ? 12 : 60, most = channel === "general" ? 3 : 14;
    const pass = channel === "lft" && filter !== "all" ? (m) => m.from === v.scene.name || Lft.passes(m, filter, { me: v.scene.mmr2 || v.scene.mmr, his: mmrOf(m), today: w.day }) : () => true;
    const list = [...today.filter(pass)];
    let back = 0;
    while (back < view.days || (list.length + own.length < want && back < most)) {
      back++;
      const date = Flow.isoOf(no - back);
      list.push(...dayPosts(w, channel, date).filter(pass));
    }
    view.days = back;
    const all = Flow.merge(list, own.filter(pass), (said.get(channel) || []).filter((m) => m.date <= w.day && pass(m)));
    view.skip = Math.max(0, Math.min(view.skip, all.length - Flow.SHOWN));
    const end = all.length - view.skip, from = Math.max(0, end - Flow.SHOWN);
    return { posts: all.slice(from, end), older: from > 0 || back < 60, newer: view.skip > 0 };
  }
  const mmrOf = (m) => {
    const x = m.m || road.memberOf(m.from);
    return x ? Number(x.mmr2) || Number(x.mmr) || null : null;
  };
  function older(channel, first) {
    const view = viewOf(channel);
    view.days += channel === "general" ? 1 : 4;
    view.skip += 60;
    anchor = first;
    ctx.ui.refresh();
  }
  function newest(channel) {
    const view = viewOf(channel);
    Object.assign(view, { days: 0, skip: 0 });
    anchor = null;
    ctx.ui.refresh();
  }
  const takeAnchor = () => {
    const x = anchor;
    anchor = null;
    return x;
  };

  // ------------------------------------------------------------------ live: one timer while a channel is on the screen

  /** { channel, gen, due, plan, later, posts, touch, paused, timer, page } */
  let state = null;
  const visible = (el) => el.isConnected && !(typeof document !== "undefined" && document.hidden) && (typeof el.checkVisibility !== "function" || el.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true }));

  /**
   * The page shows a channel. page: { root, stream, row(post), reacts(post), typing, bar, follow() }; the same channel as before goes
   * on where it was
   */
  function attach(v, channel, page) {
    const w = worldFor(v), now = Date.now();
    if (!Flow.kindOf(channel)) return leave(true);
    if (!state || state.channel !== channel || state.pace !== w.pace || state.day !== w.day || (state.left && now - state.left > 5000)) {
      leave(true);
      state = { channel, pace: w.pace, day: w.day, gen: Flow.stream(w, channel), later: [], posts: 0, touch: now, due: 0, plan: null, paused: false, timer: null, page: null, left: 0 };
    }
    Object.assign(state, { page, left: 0 });
    soft.delete(channel);
    const key = /:/.test(channel) ? channel : "hub:" + channel;
    if (v.scene.softUnreadCh?.[key]) {
      // what you look at is read
      delete v.scene.softUnreadCh[key];
      Promise.resolve(ctx.invoke("discord", { type: "markRead", key })).catch(() => {});
    }
    for (const type of ["pointermove", "pointerdown", "wheel", "keydown", "focusin", "input"]) page.root.addEventListener(type, touch, { passive: true });
    if (state.paused) showPause();
    else plan();
  }
  /** the page is drawn again or left; `over`: another channel, this one is finished */
  function leave(over = false) {
    if (!state) return;
    clearTimeout(state.timer);
    state.timer = null;
    state.page = null;
    state.left = Date.now();
    if (over) state = null;
  }
  function touch() {
    if (!state || state.paused) return;
    state.touch = Date.now();
    state.posts = 0;
    if (!state.timer && state.page) plan(); // the page was hidden for a while
  }
  function plan() {
    if (!state || state.paused || !state.page) return;
    const now = Date.now();
    if (!state.plan) {
      state.plan = state.gen.next();
      if (!state.plan) return;
      state.due = now + state.plan.wait;
      state.types = state.due - Math.min(state.plan.wait * 0.65, 1800 + state.plan.msg.text.length * 55);
    } else if (state.due < now) state.due = now + 1500;
    wait();
  }
  function wait() {
    clearTimeout(state.timer);
    const now = Date.now(), next = Math.min(state.due, state.types > now ? state.types : Infinity, ...state.later.map((x) => x.at));
    state.timer = setTimeout(step, Math.max(30, next - now));
    if (state.timer && state.timer.unref) state.timer.unref(); // (Node: a test does not wait for it)
  }
  function step() {
    if (!state || !state.page) return;
    state.timer = null;
    const now = Date.now(), { page } = state;
    if (!visible(page.root)) return typing([]); // it goes on with the first touch, or when the page is drawn again
    if (now - state.touch > Flow.IDLE.ms || state.posts >= Flow.IDLE.posts) return pause();
    for (const x of state.later.filter((y) => y.at <= now)) x.run();
    state.later = state.later.filter((x) => x.at > now);
    if (now >= state.due) {
      const { msg } = state.plan;
      state.plan = null;
      say(msg);
      typing([]);
      return plan();
    }
    if (now >= state.types - 20) typing(state.plan.typing);
    wait();
  }

  function say(msg) {
    const w = world, channel = state.channel, post = { ...msg, id: `l:${channel}:${++number}`, at: clock() + number * 1e-6, date: w.day, live: true, re: {} };
    const list = said.get(channel) || [];
    said.set(channel, list);
    list.push(post);
    if (list.length > Flow.KEPT) list.splice(0, list.length - Flow.KEPT);
    state.posts++;
    // the reactions come one after the other
    let at = Date.now();
    for (const [e, n] of Object.entries(msg.re || {}))
      for (let i = 0; i < n; i++) {
        at += 1800 + Math.random() * 4200;
        state.later.push({ at, run: () => ((post.re[e] = (post.re[e] || 0) + 1), redraw(post)) });
      }
    // something happens in the other channels too
    if (Math.random() < 0.22) elsewhere();
    const view = viewOf(channel), sc = road.view.scene;
    if (view.skip || (channel === "lft" && filter !== "all" && !Lft.passes(post, filter, { me: sc.mmr2 || sc.mmr, his: mmrOf(post), today: w.day }))) return;
    const { stream } = state.page, low = atEnd(stream);
    stream.querySelector(".rtp-empty")?.remove();
    stream.append(state.page.row(post));
    if (low) {
      const rows = stream.querySelectorAll(".rtp-msg");
      for (let i = 0; i < rows.length - Flow.SHOWN; i++) rows[i].remove();
      stream.scrollTop = stream.scrollHeight;
    } else if (state.page.jump) state.page.jump.classList.remove("hidden");
  }
  const atEnd = (el) => el.scrollHeight - el.scrollTop - (el.clientHeight || 0) < 90;
  function redraw(post) {
    const rows = state?.page ? [...state.page.stream.children] : [], el = rows.reverse().find((x) => x.dataset && x.dataset.id === post.id), box = el && state.page.reacts(post);
    if (!box) return;
    const old = el.querySelector(".rtp-reacts");
    const low = atEnd(state.page.stream);
    if (old) old.replaceWith(box);
    else {
      const text = el.querySelector(".rtp-msg-txt");
      if (text && text.parentNode) text.parentNode.insertBefore(box, text.nextSibling || null);
    }
    if (low) state.page.stream.scrollTop = state.page.stream.scrollHeight;
  }
  function elsewhere() {
    const sc = road.view.scene, all = ["general", ...(sc.club ? [] : ["lft"]), "rlcs:general", ...(sc.servers || []).map((n) => `t:${n}:general`)].filter((c) => c !== state.channel && !soft.has(c));
    const c = all[Math.floor(Math.random() * all.length)];
    if (!c) return;
    soft.add(c);
    const root = state.page.root, [server, ch] = c.startsWith("rlcs") ? ["rlcs", "general"] : c.startsWith("t:") ? [c.slice(2, -8), "general"] : ["hub", c];
    for (const el of root.querySelectorAll("[data-ch], [data-srv]")) if ((el.dataset.ch === `${server}/${ch}` || el.dataset.srv === server) && !el.classList.contains("on")) el.classList.add("unread");
  }

  function typing(names) {
    const box = state?.page?.typing;
    if (!box) return;
    box.textContent = "";
    if (!names.length) return;
    const [a, b] = names, n = names.length - 2;
    const text = names.length === 1 ? t(L("{a} schreibt …", "{a} is typing …"), { a }) : names.length === 2 ? t(L("{a} und {b} schreiben …", "{a} and {b} are typing …"), { a, b }) : t(n === 1 ? L("{a}, {b} und 1 weitere Person schreiben …", "{a}, {b} and 1 other are typing …") : L("{a}, {b} und {n} weitere schreiben …", "{a}, {b} and {n} others are typing …"), { a, b, n });
    box.append(h("span", { class: "rtp-dots" }, h("i"), h("i"), h("i")), h("span", null, text));
  }

  function pause() {
    clearTimeout(state.timer);
    Object.assign(state, { timer: null, paused: true, plan: null, since: clock() });
    typing([]);
    showPause();
  }
  function showPause() {
    const { bar, stream } = state.page, low = atEnd(stream);
    bar.textContent = "";
    bar.append(h("span", null, t(L("Live-Chat pausiert", "Live chat paused"))), h("button", { "data-focus-key": "rtp/live/go", onclick: resume }, t(L("Neue Nachrichten laden", "Load new messages"))));
    bar.classList.remove("hidden");
    if (low) stream.scrollTop = stream.scrollHeight; // (the bar takes its room from the chat)
  }
  /** what was written meanwhile (the last dozen of it), and the chat goes on */
  function resume() {
    if (!state || !state.paused) return;
    const key = `${state.channel}|${world.day}`, now = clock();
    const missed = dayPosts(world, state.channel, world.day).filter((m) => m.at > state.since && m.at <= now).slice(-12);
    if (missed.length) cuts.get(key)?.push([missed[0].at, now]);
    Object.assign(state, { paused: false, posts: 0, touch: Date.now() });
    newest(state.channel);
  }
  if (typeof document !== "undefined" && document.addEventListener) document.addEventListener("visibilitychange", () => void (!document.hidden && touch()));

  // ------------------------------------------------------------------ the rank beside a name (only in the chat)

  const SIGN = {
    pro: `<svg viewBox="0 0 16 16" width="16" height="16"><path fill="#f2cf83" d="M8 .8l6 2.2v4.800c0 3.800-2.500 6.200-6 7.400-3.500-1.200-6-3.600-6-7.400V3z"/><path fill="#2a2111" d="M8 3.700l1.250 2.600 2.850.400-2.050 2 .5 2.850L8 10.200l-2.550 1.350.5-2.850-2.050-2 2.850-.4z"/></svg>`,
    mod: `<svg viewBox="0 0 16 16" width="16" height="16"><path fill="#f0a04b" d="M8 .8l6 2.200v4.800c0 3.800-2.500 6.200-6 7.400-3.500-1.200-6-3.600-6-7.400V3z"/><path fill="none" stroke="#33200c" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" d="M5 8.200l2.100 2.100L11.200 6"/></svg>`,
    coach: `<svg viewBox="0 0 16 16" width="16" height="16"><rect x="2.500" y="2.300" width="11" height="12.700" rx="2" fill="#4fb6a6"/><rect x="5.300" y=".9" width="5.400" height="3" rx="1" fill="#d6f4ee"/><path stroke="#0d2b27" stroke-width="1.400" stroke-linecap="round" d="M5.200 7.200h5.600M5.200 9.700h5.600M5.200 12.200h3.300"/></svg>`,
  };
  const plain = (full) => String(full).split(" · ")[0];
  /** what the sign says: [picture, text] of somebody, null for official accounts and unknown ones */
  function signOf(m, me) {
    const sc = road.scene();
    if (me) m = { name: sc.name, pro: Boolean(sc.pro?.active), club: sc.club, mmr2: sc.mmr2 || sc.mmr, peak2: sc.peakMmr };
    if (!m) return null;
    if (m.pro) return ["pro", m.club ? `RLCS Pro · ${m.club}` : "RLCS Pro"];
    if (m.role === "mod") return ["mod", t(L("Moderation", "Moderator"))];
    if (m.role === "coach") return ["coach", t(L("Coach", "Coach"))];
    const v = Number(m.mmr2) || Number(m.mmr) || 0;
    if (!v) return null;
    const peak = Math.max(v, Number(m.peak2) || 0);
    return ["rank", `${plain(Ranks.rankInfo(v, 2).full)} · ${me ? "" : "2v2 "}Peak ${fmtNum(peak)} MMR`, rankIconUrlForMmr(v, 2)];
  }
  function sign(m, me) {
    const x = signOf(m, me);
    if (!x) return null;
    const [kind, text, src] = x;
    const el = h("span", { class: ["rtp-sign", kind], role: "img", "aria-label": text, onpointerenter: () => tip(el, text), onpointerleave: () => tip(el, null) }, src ? h("img", { src, alt: "", draggable: "false", decoding: "async" }) : svgSpan(SIGN[kind], "rtp-sign-s"));
    return el;
  }
  function tip(el, text) {
    for (const x of [...el.children]) if (x.classList && x.classList.contains("rtp-tip")) x.remove();
    if (!text) return;
    const list = el.closest && el.closest(".rtp-stream"), near = list && el.getBoundingClientRect().top - list.getBoundingClientRect().top < 46;
    el.append(h("span", { class: ["rtp-tip", near && "under"] }, text));
  }

  // ------------------------------------------------------------------ #lft

  const CHIPS = { all: L("Alle", "All"), near: L("Mein Rang", "Near my rank"), 2: "2v2", 3: "3v3", cup: L("Cup heute", "Today's cup") };
  const chips = () =>
    h("div", { class: "rtp-chips", role: "group" }, Lft.FILTERS.map((id) => h("button", { class: [filter === id && "on"], "aria-pressed": String(filter === id), "data-focus-key": "rtp/lft/f/" + id, onclick: () => ((filter = id), newest("lft")) }, t(CHIPS[id]))));

  // ------------------------------------------------------------------ everybody: the list on the right

  const GROUPS = [
    { id: "pro", title: L("Profis", "Pros"), cls: "role-pro" }, { id: "ssl", title: "SSL", cls: "role-ssl" }, { id: "gc", title: "Grand Champion", cls: "role-gc" },
    { id: "champ", title: "Champion", cls: "role-champ" }, { id: "dia", title: "Diamond", cls: "role-dia" }, { id: "plat", title: L("Platin", "Platinum"), cls: "role-plat" },
  ];
  let small = new WeakMap(); // a member -> everything he can be found by
  const words = (m) => {
    if (!small.has(m)) small.set(m, [m.name, m.club, m.clubTag, m.stackName].filter(Boolean).join("\n").toLowerCase());
    return small.get(m);
  };
  /** the groups of a server with the people to show: [{ id, title, cls, count, list }]. everybody: with the crowd (the big server) */
  function groups(list, everybody, query, limitOf) {
    const c = everybody ? crowd() : null, q = String(query || "").trim().toLowerCase(), by = new Map(GROUPS.map((g) => [g.id, []]));
    if (q) {
      const own = [];
      for (const m of list) if (words(m).includes(q)) own.push(m);
      own.sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)));
      const found = own.slice(0, 50);
      if (c && found.length < 50) found.push(...c.search(q, 50 - found.length, (low) => world.taken.has(low)));
      for (const m of found) by.get(Crowd.groupIdOf(m)).push(m);
      return GROUPS.map((g) => ({ ...g, count: by.get(g.id).length, list: by.get(g.id) })).filter((g) => g.count);
    }
    for (const m of list) by.get(Crowd.groupIdOf(m)).push(m);
    return GROUPS.map((g) => {
      const own = by.get(g.id), run = c && c.groups.find((x) => x.id === g.id), most = limitOf(g.id), out = [];
      // both lists are sorted: the best of them, as many as fit
      for (let i = 0, k = run ? run.from : 0; out.length < most && (i < own.length || (run && k < run.to)); ) {
        if (run && k < run.to && (i >= own.length || c.mmrAt(k) > (own[i].mmr || own[i].mmr2 || 0))) {
          if (!world.taken.has(c.name(k).toLowerCase())) out.push(c.member(k));
          k++;
        } else out.push(own[i++]);
      }
      return { ...g, count: own.length + (run ? run.size : 0), list: out };
    }).filter((g) => g.count);
  }
  const total = (list) => list.length + (crowd()?.size || 0);

  /** your own reaction on a post of this session: kept as long as the post */
  function react(id, e) {
    const post = state && (said.get(state.channel) || []).find((m) => m.id === id);
    if (!post) return;
    const mine = post.mine || [];
    post.mine = mine.includes(e) ? mine.filter((x) => x !== e) : [...mine, e];
    redraw(post);
  }

  Object.assign(road, { stranger });
  road.live = { react, read, attach, leave, older, newest, takeAnchor, time, sign, chips, groups, total, forget, isSoft: (c) => soft.has(c), seenChannel: (c) => soft.delete(c), softIn: (start) => [...soft].some((c) => c.startsWith(start)), get state() { return state; }, get filter() { return filter; }, Talks, Lft };
};
