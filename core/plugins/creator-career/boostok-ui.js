"use strict";

/**
 * BoosTok (window, boostok.js): the feed, the user's own profile and posting a scene. One page for the menu (both designs)
 * and the app itself, for the browser and the classic menu; its profiles, its search and its clips: boostok-pages.js.
 */
module.exports = function activate(ctx) {
  const PAGE = "creator-career.boostok";
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const nice = (n) => ctx.ui.number(Math.round(n || 0));
  const FATE = { viral: L("Viral", "Viral"), flop: L("Kaum gesehen", "Hardly seen") };
  const NONE = L("Noch keine Posts. Sobald in der Liga gespielt wird, füllt sich der Feed.", "No posts yet. The feed fills up as soon as the league plays.");
  const NOSCENE = L("Noch keine Szenen. Tore, Paraden und Titel aus deinen Matches erscheinen hier.", "No scenes yet. Goals, saves and titles of your matches show up here.");

  const load = async () => {
    const v = await Promise.race([ctx.invoke("view"), new Promise((_ok, no) => setTimeout(no, 6000, new Error("no answer")))]);
    return v && v.ok && v.boostok ? v : null;
  };
  /** an action of the main side; says what came of it, or why not */
  async function act(name, q, ok) {
    const r = await ctx.invoke(name, q);
    if (!r || !r.ok) throw new Error((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")));
    const said = r.text || r.said || (ok ? t(ok) : "");
    if (said) ctx.ui.toast(said, "success");
    return r;
  }
  const { face, blue, ago, when, short, sign, inOrder } = ctx.boostPages;
  // ------------------------------------------------------------------ the film that runs

  /** how loud the films are; 0 is off. What is chosen stays (the setting "sound") */
  let loudness = Number(ctx.settings && ctx.settings.get ? ctx.settings.get("sound") : 35);
  if (!Number.isFinite(loudness)) loudness = 35;
  const sound = () => ctx.boostSound || { follow() {}, hold() {}, stop() {}, volume() {}, nameOf: () => "" };
  const level = (v) => ((v.muted = loudness <= 0), (v.volume = Math.min(1, loudness / 50)));
  /**
   * The one film that is looked at: { key, el, video }. Whatever is drawn anew around it (a like, a comment, the whole
   * page), the same film is put back and goes on where it was; only another post has another one.
   */
  let now = /** @type {any} */ (null);
  const keyOf = (p) => `${p.key || "me"}/${p.id}`;
  /** does it run? */
  const plays = (x) => (x.video ? !x.stopped : !x.el.film || x.el.film.playing);
  function filmOf(p) {
    const key = keyOf(p);
    if (now && now.key === key) return now;
    dropFilm();
    if (p.film && typeof RLC !== "undefined" && RLC.clips) {
      const v = RLC.clips.player(p.film.parts);
      level(v);
      now = { key, el: h("div", { class: "bt-real" }, v), video: v, stopped: false };
    } else if (ctx.boostClip) now = { key, el: ctx.boostClip.clip(p), video: null };
    else return { key, el: h("i"), video: null };
    return now;
  }
  /** it is on the page (again): it goes on, and it is the one that is heard */
  function wake(x) {
    if (!x || x !== now) return;
    if (x.video) return void (!x.stopped && x.video.paused && x.video.play && Promise.resolve(x.video.play()).catch(() => {}));
    if (x.el.film && x.el.film.wake) x.el.film.wake();
    sound().volume(loudness);
    sound().follow(x.el.film);
  }
  /** nobody looks at it for now */
  function restFilm() {
    sound().stop();
    if (now && now.video && now.video.pause) now.video.pause();
  }
  function dropFilm() {
    const x = now;
    if (!x) return;
    restFilm();
    now = null;
    if (x.video) x.video.removeAttribute("src");
    else if (x.el.film && x.el.film.pause) x.el.film.pause();
  }
  /** pause, or go on @param {any} [on] */
  function hold(on) {
    const x = now;
    if (!x) return;
    const run = on == null ? !plays(x) : on;
    if (x.video) (x.stopped = !run), run ? wake(x) : x.video.pause();
    else if (x.el.film && x.el.film.play) {
      run ? x.el.film.play() : x.el.film.pause();
      sound().hold(x.el.film, run);
    }
    marks.forEach((f) => f());
  }
  function setLoud(v) {
    loudness = v;
    if (ctx.settings && ctx.settings.set) Promise.resolve(ctx.settings.set("sound", v)).catch(() => {});
    if (now && now.video) level(now.video);
    sound().volume(v);
    marks.forEach((f) => f());
  }
  /** what shows whether it runs and whether it is heard, on the pages that are there */
  const marks = new Set();
  /** a post as the phone shows it: the recorded clip of Rocket League when there is one, cut upright, else its little film; a press on it pauses */
  const screen = (p) => {
    const who = [face(p.pid, p.name), h("b", null, p.handle, blue(p.verified))];
    const x = filmOf(p);
    const stop = h("span", { class: "bt-stop", "aria-hidden": "true" }, sign("play", 54));
    const line = h("i", { class: "bt-line", "aria-hidden": "true" });
    const tap = h("button", { class: "bt-tap", "data-focus-key": "bt/film", "data-focus-default": p.plain ? "" : null, "aria-label": t(L("Pause oder weiter", "Pause or play")), onclick: () => hold() }, stop);
    const loud = h("button", { class: "bt-snd", "data-focus-key": "bt/snd", onclick: () => setLoud(loudness > 0 ? 0 : Number(before) || 35) });
    const mark = () => {
      if (now !== x) return void marks.delete(mark);
      stop.classList.toggle("on", !plays(x));
      if (loudness > 0) before = loudness;
      const label = t(loudness > 0 ? L("Ton aus", "Sound off") : L("Ton an", "Sound on"));
      loud.setAttribute("title", label);
      loud.setAttribute("aria-label", label);
      loud.replaceChildren(sign(loudness > 0 ? "snd" : "mute", 22));
    };
    marks.clear();
    marks.add(mark);
    mark();
    if (x.el.film) x.el.film.onTick = (at) => (line.style.transform = `scaleX(${(at / x.el.film.len).toFixed(4)})`);
    if (x.video && x.video.addEventListener) x.video.ontimeupdate = () => (line.style.transform = `scaleX(${x.video.duration ? Math.min(1, x.video.currentTime / x.video.duration).toFixed(4) : 0})`);
    const track = x.el.film && ctx.boostSound ? h("small", { class: "bt-track" }, sign("note", 14), ctx.boostSound.nameOf(x.el.film.tune)) : null;
    // (as soon as it stands on the page)
    setTimeout(() => x.el.isConnected !== false && wake(x), 0);
    return h("div", { class: "bt-phone k-" + p.kind }, x.el, tap, loud, line,
      p.mine || p.plain ? null : h("div", { class: "bt-side" }, h("span", { class: p.liked ? "on" : "" }, sign("heart", 28), h("small", null, short(p.likes))), h("span", null, sign("say", 28), h("small", null, short(p.comments))), h("span", null, sign("play", 28), h("small", null, short(p.views)))),
      h("div", { class: "bt-cap" }, h("div", null, p.open ? h("button", { "data-focus-key": "bt/cap/who", onclick: p.open }, who[1]) : who, p.back ? h("em", null, t(L("Folgt dir", "Follows you"))) : null), h("p", null, p.clip && typeof p.clip === "function" ? h("button", { "data-focus-key": "bt/cap/clip", onclick: p.clip }, p.text) : p.text), h("small", null, p.tag), track));
  };
  let before = loudness > 0 ? loudness : 35;

  /** the best scene of the user that fits a duet */
  const best = (v) => v.moments.slice().sort((a, b) => (b.stars || b.q || 0) - (a.stars || a.q || 0))[0] || null;
  async function duet(v, p) {
    const m = best(v);
    if (!m) throw new Error(t(L("Für ein Duett brauchst du eine Szene aus einem Match.", "A duet needs a scene of a match of yours.")));
    const yes = await ctx.ui.choice({ title: t(L("Duett mit {name}", "Duet with {name}"), { name: p.name }), text: t(L("Deine Szene «{m}» läuft neben dem Clip. Ihr werdet beide mehr gesehen, und {name} bekommt es mit.", "Your scene \"{m}\" runs beside the clip. You both get seen more, and {name} notices."), { m: m.title, name: p.name }), options: [{ label: L("Posten", "Post"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }] });
    if (yes) await act("post", { platform: "tiktok", moments: [m.id], tag: p.tag, who: p.pid, duet: p.id }, L("Ist online", "It is online"));
    if (yes) everywhere(v, (x) => x.id === p.id, (x) => (x.duet = true)), (p.duet = true);
  }
  /** why a scene gets far or not, before it is posted */
  const factors = (v, m) => {
    const s = v.boostok.scenes[m.id] || { fresh: 0, fits: [] };
    const y = v.boostok.style || { score: 0 };
    return [
      s.fresh < 0 ? { text: t(L("Davon hast du zuletzt viel gezeigt: {n} %", "You showed a lot of these lately: {n} %"), { n: s.fresh }), tone: "bad" } : { text: L("Mal etwas anderes: volle Reichweite", "Something new: full reach"), tone: "good" },
      y.score ? { text: t(L("Dein Auto macht etwas her: +{n} %", "Your car looks the part: +{n} %"), { n: Math.round((y.push - 1) * 100) }), tone: "good" } : { text: L("Ein schöneres Auto bringt mehr Aufrufe (Garage)", "A better-looking car brings more views (garage)"), tone: "dim" },
      v.boostok.push ? { text: t(L("Freunde teilen ihn: +{n} %", "Friends share it: +{n} %"), { n: v.boostok.push }), tone: "good" } : null,
      s.fits.length ? { text: t(L("Passende Hashtags: {tags}", "Hashtags that fit: {tags}"), { tags: s.fits.slice(0, 3).join(" ") }), tone: "dim" } : null,
    ].filter(Boolean);
  };

  async function comment(v, p) {
    const c = await ctx.ui.choice({ title: t(L("Kommentar für {name}", "Comment for {name}"), { name: p.name }), text: v.boostok.left.comment ? L("Was du schreibst, merkt man sich.", "People remember what you write.") : L("Heute hast du schon viel kommentiert: Es fällt kaum noch auf.", "You have commented a lot today: hardly anybody notices any more."), options: v.boostok.comments.map((x) => ({ label: x.text, value: x.id })) });
    if (!c) return;
    await act("comment", { id: p.id, kind: c });
    const said = (v.boostok.comments.find((x) => x.id === c) || { text: "" }).text;
    everywhere(v, (x) => x.id === p.id, (x) => x.said || ((x.said = said), x.comments++));
    if (!p.said) (p.said = said), p.comments++;
  }
  /** the heart: here at once, the career hears of it after that. then: draws what shows it */
  async function like(v, p, then) {
    const on = !p.liked;
    const set = (to) => (everywhere(v, (x) => x.id === p.id, (x) => turn(x, to)), turn(p, to), then && then());
    const turn = (x, to) => !!x.liked !== to && ((x.liked = to), (x.likes = Math.max(0, x.likes + (to ? 1 : -1))));
    set(on);
    try {
      await act("like", { id: p.id, on });
    } catch (e) {
      set(!on);
      throw e;
    }
  }
  async function follow(v, p) {
    await act("follow", { key: p.key });
    const on = !p.follow;
    everywhere(v, (x) => x.key === p.key, (x) => (x.follow = on));
    p.follow = on;
  }
  /** a scene goes online: the hashtag, then somebody to tag */
  async function post(v, m) {
    const b = v.boostok;
    const fit = (b.scenes[m.id] || { fits: [] }).fits;
    const tags = [...new Set([...b.trend, ...fit, ...b.tags])].slice(0, 6);
    const tag = await ctx.ui.choice({ title: L("Welcher Hashtag?", "Which hashtag?"), text: L("Zwei sind diese Woche im Trend und bringen deutlich mehr Aufrufe.", "Two are on trend this week and bring far more views."), options: tags.map((x) => ({ label: x, value: x, tag: b.trend.includes(x) ? L("Im Trend: +35 %", "Trending: +35 %") : ((b.scenes[m.id] || {}).fits || []).includes(x) ? L("Passt: +15 %", "Fits: +15 %") : null })) });
    if (!tag) return false;
    const who = [...(b.rivals[m.id] || []), ...b.people].slice(0, 12);
    let pid = null;
    if (who.length) {
      const SIDE = { mate: L("Mitspieler", "Team-mate"), friend: L("Folgt dir", "Follows you"), opp: L("Gegner in der Szene", "Opponent in the scene") };
      const w = await ctx.ui.choice({ title: L("Jemanden markieren?", "Tag somebody?"), text: L("Mitspieler teilen deinen Clip. Ein Gegner lacht mit oder nimmt es dir übel.", "Team-mates share your clip. An opponent laughs along or holds it against you."), options: [{ label: L("Niemanden", "Nobody"), value: -1 }, ...who.map((x) => ({ label: x.name, value: x.id, tag: SIDE[x.side] }))] });
      if (w == null) return false;
      pid = w === -1 ? null : w;
    }
    const also = await ctx.ui.choice({ title: L("Auch woanders posten?", "Post it elsewhere too?"), text: L("Auf den anderen Apps sehen es weniger Leute, weil viele den Clip schon kennen.", "Fewer people see it on the other apps, because many know the clip already."), options: [{ label: L("Nur BoosTok", "Only BoosTok"), value: "no" }, { label: L("Auch YouTube Shorts", "YouTube Shorts too"), value: "shorts" }, { label: L("Auch Y", "Y too"), value: "y" }, { label: L("Überall", "Everywhere"), value: "shorts,y", primary: true }] });
    if (!also) return false;
    await act("post", { platform: "tiktok", moments: [m.id], tag, who: pid, also: also === "no" ? [] : also.split(",") }, L("Ist online", "It is online"));
    return true;
  }
  const BIO = L("Erzähl kurz, wer du bist", "Say in a few words who you are");

  ctx.ui.addTab({
    id: PAGE,
    section: "social",
    title: "BoosTok",
    order: 44,
    visible: () => !!(ctx.game.snapshot() || {}).career && !!ctx.snapshot(),
    ingame: { group: "social", sub: L("Kurze Clips der Szene, und deine", "Short clips of the scene, and yours"), icon: "play" },
    render: classic,
  });

  /** the menu's own page (without the browser): the search, and whose profile is open */
  let query = "";
  let open = /** @type {string|null} */ (null);
  const openAccount = (page, key) => ((open = key), page.open(key), page.load());

  ctx.ingame.page(PAGE, (ui) => ({
    title: "BoosTok",
    load: async () => {
      const v = await load();
      if (!v) return v;
      const ask = (name, q) => ctx.invoke(name, q).then((r) => (r && r.ok ? r : null), () => null);
      v.found = await ask("search", { q: query, n: 40 });
      v.open = open ? await ask("profile", { key: open }) : null;
      if (v.boostok.day !== day) fresh(v.boostok.day);
      if (!flow.length) await more(v, 12);
      // (what was liked or said meanwhile)
      v.flow = flow;
      v.boostok.feed.forEach((p) => everywhere(null, (x) => x.id === p.id, (x) => Object.assign(x, p)));
      return v;
    },
    sub: (v) => (v ? t(L("{h} · {n} Follower", "{h} · {n} followers"), { h: v.boostok.handle, n: nice(v.boostok.followers) }) : ""),
    parts: (v) => [{ id: "feed", title: L("Für dich", "For you") }, { id: "people", title: L("Entdecken", "Explore") }, { id: "post", title: L("Posten", "Post"), badge: v.moments.length || null }, { id: "me", title: L("Dein Profil", "Your profile") }],
    view(v, part, page) {
      if (!v) return { left: { nodes: [ui.empty("play", L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin."), "")] } };
      const b = v.boostok;
      if (!page.sub) open = null;
      const followButton = (a, key) => ui.button(key, a.follow ? L("Entfolgen", "Unfollow") : L("Folgen", "Follow"), () => page.do(() => act("follow", { key: a.key })), a.follow ? "close" : "plus");
      const writeButton = (a, key) => (a.pid == null ? null : ui.button(key, L("Nachricht", "Message"), () => ctx.events.emit("social:open", { pid: a.pid }), "chat"));
      if (page.sub) {
        const a = v.open;
        if (!a || a.key !== page.sub) return { left: { nodes: [ui.panel(null, ui.line(L("Lädt …", "Loading …"), "dim"))] } };
        return {
          left: { title: a.handle, nodes: [ui.panel(null, h("div", { class: "bt-igwho" }, face(a.pid, a.name, "big"), h("div", null, h("b", null, a.name, blue(a.verified)), h("small", null, a.back ? `${a.club} · ${t(L("Folgt dir", "Follows you"))}` : a.club))), ui.big([{ label: L("Follower", "Followers"), value: short(a.fans) }, { label: L("Du folgst", "Following"), value: short(a.following) }, { label: L("Likes", "Likes"), value: short(a.likes) }]), ...String(a.bio).split("\n").map((x) => ui.line(x))), ui.buttons(followButton(a, "bt/p/follow"), writeButton(a, "bt/p/write"))] },
          right: { title: L("Videos", "Videos"), nodes: [a.posts.length ? ui.scroll("bt/p/clips", h("div", { class: "g-cards g-rows" }, inOrder(a.posts, "new").map((p, i) => ui.row({ key: "bt/p/" + p.id, i, first: !i, art: ctx.icon("play", 26), title: p.text, sub: [p.pinned ? t(L("Angepinnt", "Pinned")) : null, p.viral ? t(L("Viral", "Viral")) : null, when(p)].filter(Boolean).join(" · "), side: h("small", null, short(p.views)), run: () => page.do(() => (p.liked ? null : act("like", { id: p.id }, L("Gefällt dir", "Liked")))) })))) : ui.panel(null, ui.line(L("Noch nichts gepostet.", "Nothing posted yet."), "dim"))] },
        };
      }
      if (part === "people") {
        const list = (v.found && v.found.list) || [];
        const search = ui.button("bt/find", query ? t(L("Ergebnisse für «{q}»", "Results for \"{q}\""), { q: query }) : L("Spieler und Creator suchen", "Search players and creators"), async () => {
          const x = await ui.ask({ title: L("Spieler und Creator suchen", "Search players and creators"), value: query, max: 40 });
          if (x != null) (query = String(x).trim()), page.load();
        }, "search");
        if (!list.length) return { left: { nodes: [ui.buttons(search), ui.panel(null, ui.line(L("Niemand heisst so.", "Nobody goes by that name."), "dim"))] } };
        const ld = ui.listDetail({
          id: "bt/people", items: list, key: (a) => a.key,
          row: (a) => ({ art: face(a.pid, a.name), title: a.name, sub: `${a.handle} · ${a.club}`, side: h("small", null, short(a.fans)), run: () => (a.me ? page.go("me") : openAccount(page, a.key)) }),
          detail: (a) => [ui.panel(null, h("div", { class: "bt-igwho" }, face(a.pid, a.name, "big"), h("div", null, h("b", null, a.name, blue(a.verified)), h("small", null, `${a.handle} · ${a.club}`))), ui.line(t(L("{n} Follower", "{n} followers"), { n: nice(a.fans) }), "dim")), a.me ? null : ui.buttons(ui.button("bt/open", L("Profil", "Profile"), () => openAccount(page, a.key), "user"), followButton(a, "bt/pf"), writeButton(a, "bt/pw"))],
        });
        return { left: { nodes: [ui.buttons(search), ui.scroll("bt/people", ld.list)] }, right: { nodes: [ld.detail] } };
      }
      if (part === "me") {
        const mine = v.posts.filter((p) => p.platform === "tiktok");
        return {
          left: {
            title: b.handle,
            nodes: [
              ui.panel(null, ui.big([{ label: L("Follower", "Followers"), value: nice(b.followers) }, { label: L("Aufrufe", "Views"), value: nice(b.views) }, { label: L("Du folgst", "Following"), value: nice(b.following) }]), ...String(b.bio || b.auto || t(BIO)).split("\n").map((x) => ui.line(x)), ui.line(t(L("{n} folgen dir zurück: Deine Clips kommen {p} % weiter.", "{n} follow you back: your clips get {p}% further."), { n: b.mutual, p: b.push }), "dim")),
              ui.buttons(ui.button("bt/bio", L("Profiltext ändern", "Edit bio"), async () => {
                const x = await ui.ask({ title: L("Profiltext", "Bio"), value: b.bio, max: 120, hold: t(BIO) });
                if (x != null) await page.do(() => act("bio", { text: x }));
              }, "edit")),
            ],
          },
          right: { title: L("Deine Clips", "Your clips"), nodes: [mine.length ? ui.scroll("bt/mine", ...mine.map((p) => ui.panel(p.title, ui.line(t(L("{v} Aufrufe · {l} Likes · +{f} Follower", "{v} views · {l} likes · +{f} followers"), { v: nice(p.views), l: nice(p.likes), f: nice(p.gained) })), ui.line([p.dateText, p.tag, p.who ? "@" + p.who : null, FATE[p.fate] ? t(FATE[p.fate]) : null].filter(Boolean).join(" · "), "dim")))) : ui.panel(null, ui.line(L("Noch nichts gepostet.", "Nothing posted yet."), "dim"))] },
        };
      }
      if (part === "post") {
        if (!v.moments.length) return { left: { nodes: [ui.empty("play", NOSCENE, "")] } };
        return {
          left: { title: L("Szenen aus deinen Matches", "Scenes of your matches"), nodes: [ui.scroll("bt/scenes", h("div", { class: "g-cards g-rows" }, v.moments.map((m, i) => ui.row({ key: "bt/m" + m.id, i, first: !i, art: ctx.icon((RLC.creatorCareer.ICON || {})[m.kind] || "play", 30), title: m.title, sub: [m.event, m.dateText].filter(Boolean).join(" · "), side: RLC.creatorCareer.stars(m.stars), run: () => page.do(() => post(v, m)) }))))] },
          right: { title: L("Im Trend", "Trending"), nodes: [ui.panel(null, ...b.trend.map((x) => h("b", { class: "bt-trend" }, x)), ui.line(L("Mit einem dieser Hashtags sehen viel mehr Leute deinen Clip. Nächste Woche sind es andere.", "With one of these hashtags far more people see your clip. Next week it is others."), "dim"))] },
        };
      }
      if (!v.flow.length) return { left: { nodes: [ui.empty("play", NONE, "")] } };
      const ld = ui.listDetail({
        id: "bt/feed", items: v.flow.slice(), key: (p) => p.id,
        // (the list grows before its end is reached)
        onPick: (p) => v.flow.indexOf(p) > v.flow.length - 5 && !asking && more(v, v.flow.length).then(() => page.draw()),
        row: (p) => ({ art: face(p.pid, p.name), title: p.name, sub: p.text, side: h("small", null, when(p)), run: () => (p.mine ? hold() : page.do(() => comment(v, p))) }),
        detail: (p) => [
          screen(p),
          p.said ? ui.line("» " + p.said, "dim") : null,
          ui.buttons(
            p.mine ? null : ui.button("bt/like", p.liked ? L("Gefällt dir", "Liked") : L("Gefällt mir", "Like"), () => page.do(() => like(v, p)), "heart"),
            p.said || p.mine ? null : ui.button("bt/say", L("Kommentieren", "Comment"), () => page.do(() => comment(v, p)), "chat"),
            p.mine || p.duet || !p.feed ? null : ui.button("bt/duet", L("Duett", "Duet"), () => page.do(() => duet(v, p)), "copy"),
            p.mine ? null : ui.button("bt/follow", p.follow ? L("Entfolgen", "Unfollow") : L("Folgen", "Follow"), () => page.do(() => follow(v, p)), p.follow ? "close" : "plus"),
            p.mine ? null : ui.button("bt/prof", L("Profil", "Profile"), () => openAccount(page, p.key), "user")
          ),
        ],
      });
      return { left: { nodes: [ui.scroll("bt/feed", ld.list)] }, right: { nodes: [ld.detail] } };
    },
  }));

  // ------------------------------------------------------------------ the app (in the browser, for every menu)

  const PLAYER = "https://www.tiktok.com";
  const lite = () => typeof document !== "undefined" && document.documentElement.classList.contains("rlc-lite");
  let here = ""; // the page that is open (boostok-pages.js: route)
  let site = "fy"; // what it is: fy, follow, explore, search, post, me, inbox, user, clip
  /** where one stood on the pages before @type {Map<string, any>} */
  const places = new Map();
  let mix = "all"; // what runs in "For you": all, career, tiktok
  let auto = false; // on to the next one by itself
  let at = 0; // the place in the feed
  let scene = null;
  let turned = 0;
  let order = /** @type {string[]} */ ([]); // the real ones of this evening, mixed anew every time they run out
  let failed = 0; // how many real ones in a row would not play
  let wait = 0; // TikTok asked for a break until then
  let loud = false; // the sound was switched on: it stays on for the next ones
  /** the page while it is there, and the one that is about to be drawn anew */
  let P = /** @type {any} */ (null);

  /** the user's own clips, as the others' are drawn */
  const ownPosts = (v) => v.posts.filter((p) => p.platform === "tiktok").map((p) => ({ ...p, mine: true, key: "me", vid: String(p.id), pid: v.pid, name: v.name, handle: v.boostok.handle, verified: v.boostok.verified, text: p.title, viral: p.fate === "viral", pinned: v.boostok.pins.includes(p.id) }));

  // ------------------------------------------------------------------ "For you": it never ends (boostok.js: feed)

  /** what is there of it so far; next: the place that is asked for next; day: of the career */
  let flow = /** @type {any[]} */ ([]);
  let next = 0;
  let day = "";
  let asking = /** @type {Promise<any> | null} */ (null);
  const AHEAD = 8;
  function fresh(date) {
    flow = [];
    next = 0;
    at = 0;
    day = date || "";
  }
  /** so that there is a post at this place, and some after it @param {any} v @param {number} n */
  async function more(v, n) {
    while (asking) await asking;
    const go = async () => {
      // (own clips that are gone by now leave an answer empty: not for ever)
      for (let i = 0; flow.length <= n + AHEAD && i < 12; i++) {
        const r = await ctx.invoke("feed", { from: next, n: 12 });
        if (!r || !r.ok || !r.list.length) break;
        if (r.day !== day) {
          if (day && next) return fresh(r.day);
          day = r.day;
        }
        next = r.next;
        const own = ownPosts(v);
        for (const x of r.list.map((y) => (y.own == null ? y : own.find((z) => z.id === y.own))).filter(Boolean)) flow.push(ctx.boostClip && ctx.boostClip.unlike ? ctx.boostClip.unlike(x, flow[flow.length - 1]) : x);
      }
    };
    asking = go().catch((e) => ctx.log.warn("BoosTok feed:", e));
    await asking;
    asking = null;
  }
  /** every copy of a post that is drawn somewhere @param {(p: any) => boolean} which @param {(p: any) => void} change */
  const everywhere = (v, which, change) => new Set([...flow, ...((v && v.boostok.feed) || []), ...((v && v.more) || [])]).forEach((p) => p && which(p) && change(p));
  const real = (v) => (v.boostok.tiktok.on && mix !== "career" ? v.boostok.tiktok.list : []);

  /** what stands at a place: a post of the career, or a real TikTok (only when somebody switched them on) */
  function itemAt(v, n) {
    if (site === "follow") {
      const p = v.boostok.feed.filter((x) => x.follow)[n];
      return p ? { post: p } : null;
    }
    const list = real(v);
    const step = !list.length ? 1 : mix === "tiktok" ? 0 : 3;
    if (step && n % step === 0) return flow[n / step] ? { post: flow[n / step] } : null;
    const k = step ? n - Math.floor(n / step) - 1 : n;
    while (order.length <= k) {
      const more = list.map((x) => ({ id: x.id, r: Math.random() })).sort((p, q) => p.r - q.r).map((x) => x.id);
      // (never the same one twice in a row)
      if (more.length > 1 && more[0] === order[order.length - 1]) more.push(/** @type {string} */ (more.shift()));
      order.push(...more);
    }
    return { tiktok: list.find((y) => y.id === order[k]) || list[k % list.length] };
  }

  /** a line of text from the player, null when he leaves it @returns {Promise<string|null>} */
  function words(o) {
    return new Promise((done) => {
      const kit = ctx.ui.kit;
      let value = o.value || "";
      let ok = false;
      ctx.ui.overlay({ kind: "popup", title: o.title, text: o.text || "", render: (body) => body.append(kit.input({ value, placeholder: o.placeholder || "", maxLength: o.max || 300, key: "bt/words", onInput: (x) => (value = x) })),
        buttons: [{ label: L("Abbrechen", "Cancel") }, { label: L("Fertig", "Done"), kind: "gold", onClick: () => void (ok = true) }], onClose: () => done(ok ? value : null) });
    });
  }

  // another career: other people
  ctx.events.on("game:career-loaded", () => (places.clear(), (here = query = ""), (site = "fy"), fresh(), dropFilm(), ctx.boostPages.clear()));
  ctx.events.on("core:language", () => fresh(day)); // (its texts are of the language before)

  function classic(el, api) {
    const kit = ctx.ui.kit;
    /** the browser's bar and its way back (browser/ui.js); without it the page keeps its own */
    const web = (api && api.site) || null;
    // the page around it is only drawn anew (something in the career changed): the same one goes back in, with its film
    if (P && P.parked && P.web === web && P.root) {
      const was = P;
      was.parked = false;
      el.append(was.look, was.root);
      was.again();
      return was.off;
    }
    const mine = (P = { root: h("div", { class: web ? "bt-app" : "bt-app alone" }), v: null, frame: null, watch: 0, words: null, page: web ? web.page || "" : here, extra: null, n: 0, web, parked: false });
    const root = mine.root;
    const look = (mine.look = h("style", null, CSS));
    root.append(h("p", { class: "bt-dim" }, t(L("Lädt …", "Loading …"))));
    el.append(look, root);
    /** the pages one came from: { page }, only without the browser */
    const trail = [];
    let busy = false;
    const run = (f) => async () => {
      if (busy) return;
      busy = true;
      try {
        await f();
      } catch (e) {
        ctx.ui.toast(e.message, "error");
      }
      busy = false;
      draw();
    };
    /** the same for a small button on a film: only what stands beside the film is drawn again, the film runs on */
    const tap = (f) => async () => {
      if (busy) return;
      busy = true;
      try {
        await f();
      } catch (e) {
        ctx.ui.toast(e.message, "error");
      }
      busy = false;
      if (!root.isConnected) return;
      rail();
      void quiet();
    };
    /** what the career says now, for everything around the film: who is followed, what is new */
    async function quiet() {
      const n = mine.n;
      const v = await load().catch(() => null);
      if (!v || n !== mine.n || !root.isConnected || !mine.v) return;
      // (the posts that are shown stay the same objects: what was changed in them is there already)
      const posts = mine.v.boostok.feed;
      mine.v = Object.assign(v, { pid: mine.v.pid, more: mine.v.more });
      v.boostok.feed = v.boostok.feed.map((p) => posts.find((x) => x.id === p.id) || p);
      if (mine.nav) ctx.dom.keepFocus(mine.nav, () => mine.nav.replaceChildren(...links(v)));
    }
    // ---------------------------------------------------------------- from page to page

    const scroller = () => root.closest && root.closest(".bb-view, .rlc-host");
    /** where one stood on a page: Back leads to the same clip again */
    function leaveMark() {
      const f = ctx.focus && ctx.focus.current;
      const s = scroller();
      places.set(mine.page, { top: s ? s.scrollTop : 0, key: f && root.contains(f) ? f.getAttribute("data-focus-key") : null, at, tab: ctx.boostPages.tab() });
      if (places.size > 40) places.delete(places.keys().next().value);
    }
    const isMe = (r) => !!mine.v && r.handle === mine.v.boostok.handle;
    function arrive(page) {
      mine.page = here = page;
      const r = ctx.boostPages.route(page);
      const was = site;
      site = r.at === "user" && isMe(r) ? "me" : r.at;
      mine.turn = places.get(page) || { top: 0, key: null };
      ctx.boostPages.tab(mine.turn.tab || "videos");
      if (["fy", "follow"].includes(site) && site !== was) (at = mine.turn.at || 0), (failed = 0), (turned = 0);
      draw();
    }
    /** to another page; the same one again starts from the top */
    function go(page) {
      pages.shut();
      if (page === mine.page) return (at = 0), (failed = 0), (mine.turn = { top: 0, key: null }), draw();
      leaveMark();
      places.delete(page);
      if (["", "following"].includes(page)) at = 0;
      if (web) return web.go(page);
      trail.push(mine.page);
      arrive(page);
    }
    /** the page becomes another one, without a step back to this one (the next clip) */
    function swap(page) {
      if (web) web.put(page);
      mine.turn = null;
      mine.page = here = page;
      draw();
    }
    function back() {
      if (web) return web.back();
      if (!trail.length) return false;
      leaveMark();
      arrive(trail.pop());
      return true;
    }
    if (web) web.show = arrive;
    const offBack = !web && ctx.ui.onBack ? ctx.ui.onBack(() => !!root.isConnected && back()) : null;
    const pages = ctx.boostPages.create({
      go, run, act, swap, redraw: () => draw(), screen: (p) => screen(p),
      comment: (p) => comment(mine.v, p), duet: (p) => duet(mine.v, p),
      like: (p, then) => like(mine.v, p, then).then(() => void quiet(), (e) => ctx.ui.toast(e.message, "error")),
      // the cross: back to where one came from, else to whose clip it is
      leave: (p) => back() || go(p.handle),
      canMessage: (a) => a.pid != null || !!(web && web.message),
      message: (a) => (web && web.message ? web.message(a) : ctx.events.emit("social:open", { pid: a.pid })),
    });
    const say = (cmd, value) => mine.frame && mine.frame.contentWindow && mine.frame.contentWindow.postMessage({ type: cmd, value, "x-tiktok-player": true }, PLAYER);

    // ---------------------------------------------------------------- a real one

    /** TikTok's own player; it is there only while its place in the feed is seen */
    function real1(x) {
      const note = h("div", { class: "bt-note" });
      const src = `${PLAYER}/player/v1/${x.id}?autoplay=${lite() ? 0 : 1}&loop=${auto ? 0 : 1}&music_info=1&description=1&rel=0&controls=1`;
      const frame = (mine.frame = h("iframe", { class: "bt-frame", allow: "autoplay; encrypted-media; fullscreen", sandbox: "allow-scripts allow-same-origin allow-presentation", referrerpolicy: "strict-origin-when-cross-origin", title: "TikTok" }));
      const box = h("div", { class: "bt-phone real" }, frame, note);
      mine.words = (text, more) => note.replaceChildren(h("p", null, t(text)), more || "");
      // (scrolled past at once: nothing is asked of TikTok, it refuses for a while after too many)
      const load = () => {
        if (P !== mine || mine.frame !== frame) return;
        const left = wait - Date.now();
        if (left > 0) {
          pauseNote();
          return void setTimeout(load, left + 200);
        }
        note.replaceChildren();
        mine.ready = 0;
        frame.setAttribute("src", src);
      };
      setTimeout(load, 300);
      // (after a click into the player the keys would stay in there)
      box.addEventListener("mouseleave", () => typeof window !== "undefined" && window.focus());
      return box;
    }
    const outsideButton = () => kit.button(L("Auf TikTok ansehen", "Watch on TikTok"), { small: true, key: "bt/open2", onClick: () => outside() });
    const pauseNote = () => mine.words(L("TikTok braucht eine kurze Pause, es waren zu viele Anfragen. In etwa zwei Minuten geht es von selbst weiter. Clips aus deiner Karriere laufen weiter.", "TikTok needs a short break, there were too many requests. It goes on by itself in about two minutes. Clips of your career keep running."), h("div", { class: "bt-acts" }, kit.button(L("Nur Karriere ansehen", "Watch only the career"), { small: true, key: "bt/again", onClick: () => ((mix = "career"), (at = 0), draw()) }), outsideButton()));
    function heard(e) {
      if (e.origin !== PLAYER || !mine.frame || e.source !== mine.frame.contentWindow || !e.data || typeof e.data !== "object") return;
      const { type, value } = e.data;
      if (type === "onStateChange" && value === 1) failed = 0;
      if (type === "onPlayerReady") {
        mine.ready = Date.now();
        if (loud) say("unMute");
      }
      // (it starts without sound by itself: only what comes later is the player's own choice)
      if (type === "onMute" && mine.ready && Date.now() - mine.ready > 1200) loud = !value;
      if (type === "onStateChange" && value === 0 && auto) move(1);
      if (type !== "onPlayerError") return;
      if (/2005|TOO_MANY|429/i.test(JSON.stringify(value) || "")) {
        // asking on and on only makes the break longer
        wait = Date.now() + 110000;
        return stage();
      }
      failed++;
      const open = outsideButton();
      if (failed >= 3) return mine.words(L("TikTok lässt gerade keine Videos abspielen. Versuch es später noch einmal.", "TikTok does not let any videos play right now. Try again later."), h("div", { class: "bt-acts" }, kit.button(L("Nochmal versuchen", "Try again"), { small: true, key: "bt/again", kind: "primary", onClick: () => ((failed = 0), move(0)) }), open));
      mine.words(L("Dieses Video lässt sich hier nicht abspielen. Gleich kommt das nächste.", "This video cannot be played here. The next one is coming."), open);
      const place = at;
      setTimeout(() => P === mine && root.isConnected && place === at && site === "fy" && move(1), 2600);
    }
    const blocked = (e) => /tiktok/.test(String(e.blockedURI)) && mine.words && mine.words(L("Starte BoostHub einmal neu, dann laufen hier echte TikToks.", "Restart BoostHub once, then real TikToks run here."));
    const outside = () => {
      const x = mine.v && itemAt(mine.v, at);
      if (x && x.tiktok) void ctx.invoke("tiktok", { open: x.tiktok.id, by: x.tiktok.by });
    };
    async function link() {
      const x = await words({ title: t(L("Ein TikTok hinzufügen", "Add a TikTok")), text: t(L("Füg den Link zu einem Video ein. Es läuft dann in deinem Feed.", "Paste the link of a video. It runs in your feed then.")), placeholder: "https://www.tiktok.com/@name/video/…" });
      if (x) await act("tiktok", { link: x });
    }

    // ---------------------------------------------------------------- the feed

    /** @param {number} by one on or one back; 0: the same once more */
    function move(by) {
      const v = mine.v;
      if (!v || !mine.stage) return;
      const to = Math.max(0, at + by);
      if (by && to === at) return;
      if (!itemAt(v, to)) {
        // (faster than it comes: it goes on as soon as it is there)
        if (site === "fy" && by > 0 && !mine.late) (mine.late = true), more(v, flow.length).then(() => ((mine.late = false), root.isConnected && mine.v && itemAt(mine.v, to) && move(by)));
        return;
      }
      at = to;
      stage(by);
    }
    /**
     * The wheel: one notch is one clip, however fast they come. A touchpad sends a stream of small ones: one swipe is one
     * clip, the next one counts once the stream is over.
     */
    let sum = 0;
    const wheel = (e) => {
      if (!mine.stage) return;
      e.preventDefault();
      const notch = e.wheelDeltaY ? -e.wheelDeltaY / 120 : e.deltaMode === 1 ? e.deltaY / 3 : e.deltaY / 100;
      const time = Date.now();
      const quietFor = time - turned;
      turned = time;
      if (Math.abs(notch) >= 0.9) {
        sum = 0;
        for (let i = Math.min(4, Math.round(Math.abs(notch))); i > 0; i--) move(notch > 0 ? 1 : -1);
        return;
      }
      if (quietFor > 160) sum = 0;
      if (sum === Infinity) return;
      sum += notch;
      if (Math.abs(sum) < 0.35) return;
      move(sum > 0 ? 1 : -1);
      sum = Infinity;
    };
    /** up and down on the film itself: the clip before, the next one (keys, stick and cross) @returns {boolean} taken */
    mine.steer = (action) => {
      const on = ctx.focus && ctx.focus.current;
      if ((action !== "up" && action !== "down") || !mine.stage || !root.isConnected || !on || !on.isConnected || on.getAttribute("data-focus-key") !== "bt/film" || !root.contains(on)) return false;
      move(action === "down" ? 1 : -1);
      return true;
    };
    if (web) web.action = mine.steer;
    const doing = (key, icon, label, n, fn, on) => h("button", { class: "bt-do" + (on ? " on" : ""), "data-focus-key": "bt/" + key, title: t(label), "aria-label": t(label), onclick: fn }, h("i", null, ctx.boostPages.sign(icon, 24)), h("small", null, n == null ? t(label) : ctx.boostPages.short(n)));
    /** the buttons beside the film, and what was written under it: drawn without touching the film */
    function rail() {
      const v = mine.v;
      const x = mine.stage && itemAt(v, at);
      if (!x) return;
      const p = x.post;
      const list = p && p.mine
        ? [h("div", { class: "bt-author" }, h("button", { "data-focus-key": "bt/who", title: t(L("Profil", "Profile")), "aria-label": t(L("Profil", "Profile")), onclick: () => go(p.handle) }, face(p.pid, p.name))), ...[["heart", p.likes], ["say", p.comments], ["play", p.views]].map(([icon, n]) => h("span", { class: "bt-do still" }, h("i", null, ctx.boostPages.sign(icon, 24)), h("small", null, ctx.boostPages.short(n))))]
        : p
        ? [h("div", { class: "bt-author" }, h("button", { "data-focus-key": "bt/who", title: t(L("Profil", "Profile")), "aria-label": `${t(L("Profil", "Profile"))}: ${p.name}`, onclick: () => go(p.handle) }, face(p.pid, p.name)), h("button", { class: p.follow ? "on" : "", "data-focus-key": "bt/follow", title: t(p.follow ? L("Du folgst", "Following") : L("Folgen", "Follow")), "aria-label": t(p.follow ? L("Du folgst", "Following") : L("Folgen", "Follow")), onclick: tap(() => follow(v, p)) }, p.follow ? ctx.boostPages.sign("tick", 15) : ctx.icon("plus", 15))),
           doing("like", "heart", p.liked ? L("Gefällt dir", "Liked") : L("Gefällt mir", "Like"), p.likes, tap(() => like(v, p, rail)), p.liked), doing("say", "say", L("Kommentieren", "Comment"), p.comments, tap(() => (p.said ? null : comment(v, p))), !!p.said),
           p.duet || !p.feed ? null : doing("duet", "pair", L("Duett", "Duet"), null, tap(() => duet(v, p)))]
        : [doing("open", "out", L("Auf TikTok", "On TikTok"), null, outside), h("button", { class: "bt-do", "data-focus-key": "bt/hide", title: t(L("Nicht mehr zeigen", "Do not show again")), onclick: run(() => act("tiktok", { hide: x.tiktok.id })) }, h("i", null, ctx.icon("close", 22)), h("small", null, t(L("Nicht mehr zeigen", "Do not show again")))), doing("auto", "roll", L("Von selbst weiter", "Scroll by itself"), null, () => ((auto = !auto), stage()), auto)];
      const { side, says, up } = mine.stage;
      ctx.dom.keepFocus(side, () => side.replaceChildren(...list.filter(Boolean)));
      up.disabled = !at;
      says.replaceChildren(...(!p ? [] : [p.said ? h("p", { class: "own" }, h("b", null, v.boostok.handle), " ", p.said) : null, ...(p.texts || []).slice(0, 5).map((y) => h("p", null, typeof y === "string" ? y : [h("b", null, y.name || y.who || ""), " ", y.text || ""]))].filter(Boolean)));
    }
    /** the place for the films with everything beside it: built once, while somebody scrolls only the film in it changes */
    function build() {
      const step = (key, icon, label, by) => h("button", { class: "bt-do", "data-focus-key": "bt/" + key, title: t(label), "aria-label": t(label), onclick: () => move(by) }, h("i", null, ctx.boostPages.sign(icon, 22)));
      const s = (mine.stage = { reel: h("div", { class: "bt-reel" }), side: h("div", { class: "bt-side2" }), says: h("div", { class: "bt-says" }), up: step("up", "up", L("Vorheriges", "Previous"), -1), down: step("down", "down", L("Nächstes", "Next"), 1) });
      mine.mid.replaceChildren(h("div", { class: "bt-one" }, s.reel, h("div", { class: "bt-rail" }, s.side, h("span", { class: "bt-gap" }), s.up, s.down), s.says));
    }
    /** the film at this place; by: it slides in from below (1) or from above (-1) */
    function stage(by = 0) {
      const v = mine.v;
      const x = itemAt(v, at);
      mine.frame = null;
      if (!x) {
        restFilm();
        mine.stage = null;
        const empty = site === "follow" ? L("Von denen, denen du folgst, gibt es heute nichts Neues.", "Nothing new today from those you follow.") : NONE;
        return void mine.mid.replaceChildren(kit.empty({ size: "inline", text: empty }));
      }
      if (!mine.stage) build();
      const { reel } = mine.stage;
      const p = x.post;
      const held = ctx.focus && ctx.focus.current && reel.contains(ctx.focus.current) ? ctx.focus.current.getAttribute("data-focus-key") : null;
      if (!p) restFilm();
      const card = p ? screen({ ...p, plain: true, open: () => go(p.handle), clip: () => go(ctx.boostPages.clipPage(p)) }) : real1(x.tiktok);
      const old = [...reel.childNodes].filter((y) => !y.classList.contains("bt-off"));
      reel.querySelectorAll(".bt-off").forEach((y) => y.remove());
      if (by && !lite() && old.length) {
        // the one before slides out as this one comes in
        // (names of its own: "up" is green in the hub's window)
        for (const y of old) (y.classList.remove("bt-in-up", "bt-in-down"), y.classList.add("bt-off", by > 0 ? "bt-out-up" : "bt-out-down"), setTimeout(() => y.remove(), 300));
        card.classList.add(by > 0 ? "bt-in-up" : "bt-in-down");
        reel.append(card);
      } else reel.replaceChildren(card);
      if (held) {
        const again = [...card.querySelectorAll("[data-focus-key]")].find((y) => y.getAttribute("data-focus-key") === held);
        if (again) ctx.focus.mark(again, true, true);
      }
      rail();
      if (site === "fy" && flow.length - at < AHEAD && !asking) void more(v, at);
    }

    // ---------------------------------------------------------------- the other pages

    function meOf(v, more) {
      const b = v.boostok;
      const edit = async () => {
        const x = await words({ title: t(L("Profiltext", "Bio")), value: b.bio, placeholder: t(BIO), max: 120 });
        if (x != null) await act("bio", { text: x }, L("Gespeichert", "Saved"));
      };
      return pages.profile({ pid: v.pid, name: v.name, handle: b.handle, club: b.club, verified: b.verified, me: true, following: b.following, fans: b.followers, likes: b.likes, bio: b.bio || b.auto || t(BIO), posts: ownPosts(v), liked: (more && more.liked) || [] },
        [kit.button(L("Profil bearbeiten", "Edit profile"), { small: true, key: "bt/bio", onClick: run(edit) }), kit.button(L("Clip posten", "Post a clip"), { small: true, key: "bt/new", kind: "primary", onClick: () => go("upload") })],
        !b.mutual ? null : h("p", { class: "bt-dim" }, t(L("{n} folgen dir zurück: Deine Clips kommen {p} % weiter.", "{n} follow you back: your clips get {p}% further."), { n: b.mutual, p: b.push })), [[b.views, L("Aufrufe", "views")]]);
    }
    /** a clip on its own page: found on its profile, or among what the user liked when it is there no more */
    function clipOf(v, r, x) {
      const own = isMe(r);
      const list = own ? ctx.boostPages.inOrder(ownPosts(v), "new") : ctx.boostPages.inOrder((x && x.posts) || [], "new");
      const p = list.find((y) => String(y.vid) === r.vid) || ((x && x.hearts) || []).find((y) => String(y.vid) === r.vid && y.handle === r.handle);
      if (p) return pages.theatre(p, list, v);
      return h("div", { class: "bt-ask" }, h("p", null, t(L("Diesen Clip gibt es nicht mehr.", "This clip is gone."))), h("div", { class: "bt-acts" }, kit.button(L("Zum Profil", "To the profile"), { key: "bt/gone", kind: "primary", onClick: () => go(r.handle) })));
    }
    function postOf(v) {
      const b = v.boostok;
      const m = v.moments.find((x) => x.id === scene) || v.moments[0];
      if (!m) return h("div", { class: "bt-wide" }, h("h1", null, t(L("Clip posten", "Post a clip"))), h("p", { class: "bt-dim" }, t(NOSCENE)));
      return h("div", { class: "bt-stage" },
        h("div", { class: "bt-list" }, h("b", { class: "bt-cap2" }, t(L("Szenen aus deinen Matches", "Scenes of your matches"))), v.moments.slice(0, 24).map((x) => h("button", { class: "bt-item" + (x === m ? " on" : ""), "data-focus-key": "bt/m" + x.id, onclick: () => ((scene = x.id), draw()) }, h("span", { class: "bt-face", style: x.film && x.film.thumb ? { backgroundImage: `url("${x.film.thumb}")`, backgroundSize: "cover" } : null }, x.film ? "" : "★".repeat(Math.min(3, x.stars || 1))), h("span", null, h("b", null, x.title), h("small", null, [x.film ? t(L("Echter Clip", "Real clip")) : null, x.event, x.dateText].filter(Boolean).join(" · ")))))),
        h("div", { class: "bt-mid2" }, screen({ id: "m" + m.id, kind: m.kind, film: m.film, pid: v.pid, name: b.handle.slice(1), handle: b.handle, text: m.title, tag: b.trend.join(" "), likes: 0, comments: 0, views: 0, mine: true })),
        h("div", { class: "bt-why" }, h("b", { class: "bt-cap2" }, t(L("So weit kommt er", "How far it gets"))), ...factors(v, m).map((x) => h("p", { class: x.tone }, t(x.text))), h("p", { class: "dim" }, t(L("Diese Woche im Trend: {tags}", "On trend this week: {tags}"), { tags: b.trend.join(" ") })),
          m.film ? null : h("p", { class: "dim" }, t(L("Tipp: Nimm deine Matches im Studio auf, dann läuft hier deine echte Szene.", "Tip: record your matches in the Studio, then your real scene runs here."))), kit.button(L("Posten", "Post"), { kind: "primary", key: "bt/post", onClick: run(async () => (await post(v, m)) && ((scene = null), go(b.handle))) })));
    }
    function inboxOf(v) {
      const list = v.boostok.inbox;
      if (list.some((x) => !x.seen)) void ctx.invoke("seen", {}).catch(() => {});
      return h("div", { class: "bt-wide bt-inbox" }, h("h1", null, t(L("Neuigkeiten", "Activity"))), list.length ? list.map((x) => h("button", { class: "bt-item wide" + (x.seen ? "" : " new"), "data-focus-key": "bt/n" + x.date + x.text, onclick: () => (x.key ? visit({ key: x.key }) : go(v.boostok.handle)) }, face(x.pid, x.name), h("span", null, h("b", null, x.name), h("small", null, x.text)))) : h("p", { class: "bt-dim" }, t(L("Noch nichts. Poste einen Clip, folge Spielern und markiere jemanden.", "Nothing yet. Post a clip, follow players and tag somebody."))));
    }
    /** somebody's profile when only the key is known */
    async function visit(q) {
      const a = await ctx.invoke("profile", q).catch(() => null);
      if (a && a.ok) go(a.handle);
      else ctx.ui.toast((a && a.error) || t(L("Dieses Profil gibt es nicht.", "There is no such profile.")), "info");
    }
    /** what a page needs besides the feed */
    async function moreOf(v, r) {
      if (site === "me") return ctx.invoke("profile", { key: "me" }).catch(() => null);
      if (r.at === "user") return ctx.invoke("profile", { handle: r.handle });
      if (r.at === "explore") return ctx.invoke("explore", { tag: r.tag || "" });
      if (r.at === "search") return ctx.invoke("search", { q: r.q, n: 40 });
      if (r.at !== "clip" || isMe(r)) return null;
      const x = await ctx.invoke("profile", { handle: r.handle });
      if (x && x.ok && x.posts.some((y) => String(y.vid) === r.vid)) return x;
      const me = await ctx.invoke("profile", { key: "me" }).catch(() => null);
      return { ...(x && x.ok ? x : {}), hearts: (me && me.liked) || [] };
    }
    async function draw() {
      const n = ++mine.n;
      try {
        const v = await load();
        if (n !== mine.n || !root.isConnected) return;
        if (v) v.pid = v.kind === "player" ? ((ctx.game.snapshot() || {}).career || {}).userPlayerId : null;
        mine.v = v;
        if (!v) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin.") }));
        const r = ctx.boostPages.route(mine.page);
        site = r.at === "user" && isMe(r) ? "me" : r.at;
        if (v.boostok.day !== day) fresh(v.boostok.day);
        const extra = await moreOf(v, r);
        v.more = extra ? [...(extra.posts || []), ...(extra.list || []), ...(extra.liked || []), ...(extra.hearts || [])] : [];
        if (site === "fy" && flow.length <= at) await more(v, at);
        if (n !== mine.n || !root.isConnected) return;
        paint(v, r, extra);
      } catch (e) {
        // (a page that cannot be drawn says so: it stayed black)
        ctx.log.warn("BoosTok:", (e && (e.stack || e.message)) || e);
        if (P !== mine || n !== mine.n) return;
        mine.frame = null;
        mine.stage = null;
        root.replaceChildren(h("div", { class: "bt-ask" }, h("p", null, t(L("Das konnte gerade nicht geladen werden.", "This could not be loaded right now."))), h("div", { class: "bt-acts" }, kit.button(L("Nochmal versuchen", "Try again"), { key: "bt/retry", kind: "primary", onClick: () => (mine.page ? go("") : draw()) }))));
      }
    }
    function paint(v, r, more) {
      const b = v.boostok;
      const feed = ["fy", "follow"].includes(site);
      const held = feed ? null : root.querySelector(".bt-th-says");
      const read = held && mine.shown === mine.page ? held.scrollTop : 0;
      mine.shown = mine.page;
      pages.rest(); // (before the new page is built: its pictures are waited for from then on)
      if (!["fy", "follow", "clip", "post"].includes(site)) dropFilm();
      mine.mid = h("div", { class: "bt-mid" });
      mine.stage = null;
      const lost = () => h("div", { class: "bt-ask" }, h("p", null, (more && more.error) || t(L("Dieses Profil gibt es nicht.", "There is no such profile."))), h("div", { class: "bt-acts" }, kit.button(L("Entdecken", "Explore"), { key: "bt/lost", kind: "primary", onClick: () => go("explore") })));
      const body = feed ? mine.mid
        : site === "me" ? meOf(v, more) : site === "post" ? postOf(v) : site === "inbox" ? inboxOf(v) : site === "clip" ? clipOf(v, r, more)
        : !more || !more.ok ? lost() : site === "user" ? pages.user(more) : site === "search" ? pages.results(more, r.q) : pages.explore(more, b.trend);
      const put = () => root.replaceChildren(pages.top(v, site), (mine.nav = h("nav", null, links(v))), h("div", { class: "bt-body " + site, onwheel: feed ? wheel : null }, body));
      ctx.dom.keepFocus(root, put);
      if (feed) stage();
      const says = read && root.querySelector(".bt-th-says");
      if (says) says.scrollTop = read;
      settle();
    }
    /** the pages at the side, and the accounts under them */
    function links(v) {
      const b = v.boostok;
      const nav = (id, page, icon, label, n) => h("button", { class: "bt-nav" + (site === id ? " on" : ""), "data-focus-key": "bt/n/" + id, title: t(label), "aria-current": site === id ? "page" : null, onclick: () => go(page) }, typeof icon === "string" ? ctx.icon(icon, 24) : icon, h("span", null, t(label)), n ? h("em", null, n) : null);
      const chip = (id, label) => h("button", { class: "bt-chip" + (mix === id ? " on" : ""), "data-focus-key": "bt/x/" + id, onclick: () => ((mix = id), (at = 0), draw()) }, t(label));
      return [nav("fy", "", "home", L("Für dich", "For you")), nav("follow", "following", "users", L("Folge ich", "Following")), nav("explore", "explore", "globe", L("Entdecken", "Explore")), nav("inbox", "activity", "inbox", L("Neuigkeiten", "Activity"), b.news || null), nav("me", b.handle, "user", L("Profil", "Profile")),
        h("div", { class: "bt-under" },
          site === "fy" && b.tiktok.on ? h("div", { class: "bt-mixes" }, h("small", null, t(L("In deinem Feed", "In your feed"))), chip("all", L("Alles", "Everything")), chip("career", L("Karriere", "Career")), chip("tiktok", "TikTok"), h("button", { class: "bt-chip", "data-focus-key": "bt/link", onclick: run(link) }, "+ ", t(L("Link", "Link"))), h("button", { class: "bt-chip", "data-focus-key": "bt/stop", onclick: run(() => act("tiktok", { on: false })) }, t(L("TikTok aus", "TikTok off")))) : null,
          ...pages.beside(v),
          h("div", { class: "bt-trends" }, h("small", null, t(L("Im Trend", "Trending"))), ...b.trend.map((x) => h("button", { class: "bt-tag", "data-focus-key": "bt/trend/" + x, onclick: () => go("tag/" + x.slice(1)) }, x))))];
    }
    /** a page that was just opened: its place in the list, and the selection of keys and controller on it */
    function settle() {
      const turn = mine.turn;
      if (!turn) return;
      mine.turn = null;
      const s = scroller();
      if (s) s.scrollTop = turn.top || 0;
      if (!ctx.focus || typeof ctx.focus.mark !== "function" || (ctx.input && ctx.input.pointer)) return;
      const all = [...root.querySelectorAll("[data-focus-key]")];
      const body = root.querySelector(".bt-body");
      const to = (turn.key && all.find((x) => x.getAttribute("data-focus-key") === turn.key)) || (body && (body.querySelector("[data-focus-default]") || body.querySelector("button")));
      if (to) ctx.focus.mark(to, true, true);
    }
    let seen = true;
    mine.watch = setInterval(() => {
      const there = !!root.isConnected && (ctx.boostClip && ctx.boostClip.inSight ? ctx.boostClip.inSight(root) : root.getClientRects().length > 0 && !document.hidden);
      if (there === seen) return;
      seen = there;
      if (mine.frame) say(there && !lite() ? "play" : "pause");
      // (a recorded clip would be heard behind another tab; the little films stop by themselves)
      if (now && now.video) there ? wake(now) : now.video.pause();
    }, 700);
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("message", heard), document.addEventListener("securitypolicyviolation", blocked);
    /** put back in: everything around the film is brought up to date */
    mine.again = () => {
      if (web) web.show = arrive;
      if (!mine.v || !mine.stage) return void draw();
      wake(now);
      void quiet();
    };
    const end = () => {
      clearInterval(mine.watch);
      if (offBack) offBack();
      if (web && web.show === arrive) web.show = null;
      if (web && web.action === mine.steer) web.action = null;
      if (typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("message", heard), document.removeEventListener("securitypolicyviolation", blocked);
      pages.rest();
      if (P === mine) dropFilm();
      mine.n++;
      mine.frame = mine.stage = null;
      root.replaceChildren();
    };
    mine.off = () => {
      restFilm();
      mine.parked = true;
      // (the hub only draws its page anew: this one comes back in the same breath)
      setTimeout(() => mine.parked && ((mine.parked = false), (mine.gone = true), end()), 0);
    };
    draw();
    return mine.off;
  }
  // without the browser's bar around it: the same keys
  if (ctx.ui.onAction) ctx.ui.onAction((action) => !!(P && !P.web && P.steer && P.root.isConnected && P.steer(action)), { first: true });

  const CSS = `
.bt-face { flex: none; display: inline-grid; place-items: center; width: 48px; height: 48px; grid-template: 100% / 100%; justify-items: center; line-height: 1; border-radius: 50%; overflow: hidden; background: #2a3346; color: #fff; font-weight: 700; font-style: normal; } .bt-face { position: relative; } .bt-face img { position: absolute; inset: 0; width: 100% !important; height: 100% !important; max-width: none; object-fit: cover !important; object-position: 50% 20%; } .bt-face { grid-auto-rows: 0; } .bt-face.small { width: 34px; height: 34px; font-size: 14px; } .bt-face.mid { width: 60px; height: 60px; font-size: 24px; } .bt-face.big { width: 116px; height: 116px; font-size: 46px; }
.bt-phone { position: relative; width: min(100%, 326px); aspect-ratio: 9 / 16; margin: 0 auto; border-radius: 16px; overflow: hidden; background: #0b0f1a; color: #fff; } .bt-film { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.bt-side { position: absolute; right: 14px; bottom: 120px; display: grid; gap: 14px; text-align: center; font-size: 26px; } .bt-side span { display: grid; justify-items: center; gap: 3px; } .bt-side small { font-size: 13px; } .bt-side .on { color: #fe2c55; }
.bt-cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 52px 18px 18px; background: linear-gradient(transparent, rgba(0, 0, 0, .7)); text-align: left; } .bt-cap > div { display: flex; align-items: center; gap: 10px; } .bt-cap .bt-face { width: 34px; height: 34px; font-size: 14px; } .bt-cap b { font-size: 16px; } .bt-cap em { font-size: 12.5px; font-style: normal; padding: 2px 8px; border-radius: 4px; background: rgba(255, 255, 255, .18); } .bt-cap p { margin: 8px 0 4px; font-size: 16px; line-height: 1.35; } .bt-cap small { font-size: 14px; font-weight: 600; } .bt-cap { pointer-events: none; } .bt-cap button { pointer-events: auto; } .bt-cap .bt-track { display: flex; align-items: center; gap: 7px; margin-top: 7px; font-weight: 400; opacity: .9; } .bt-cap button { padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; } .bt-cap button:hover { text-decoration: underline; }
.bt-tap { position: absolute; inset: 0; width: 100%; height: 100%; padding: 0; border: 0; border-radius: inherit; background: none; color: #fff; cursor: pointer; } .bt-stop { position: absolute; left: 50%; top: 46%; display: grid; place-items: center; width: 92px; height: 92px; margin: -46px; padding-left: 6px; box-sizing: border-box; border-radius: 50%; background: rgba(0, 0, 0, .42); opacity: 0; transform: scale(1.35); transition: opacity .14s, transform .14s; } .bt-stop.on { opacity: 1; transform: none; } .bt-stop svg { fill: currentColor; }
.bt-snd { position: absolute; z-index: 1; right: 12px; top: 12px; display: grid; place-items: center; width: 42px; height: 42px; padding: 0; border: 0; border-radius: 50%; background: rgba(0, 0, 0, .42); color: #fff; cursor: pointer; } .bt-snd:hover { background: rgba(0, 0, 0, .7); } .bt-line { position: absolute; z-index: 1; left: 0; bottom: 0; width: 100%; height: 3px; background: rgba(255, 255, 255, .8); transform: scaleX(0); transform-origin: 0 50%; }
.bt-igwho { display: flex; align-items: center; gap: 20px; } .bt-igwho .bt-face.big { width: 92px; height: 92px; font-size: 38px; } .bt-igwho b { font-size: 26px; } .bt-igwho small { display: block; font-size: 18px; opacity: .8; }
.bt-trend { display: block; font-size: 26px; margin: 4px 0; } .bt-tick { flex: none; display: inline-grid; place-items: center; width: 1.05em; height: 1.05em; max-width: 24px; max-height: 24px; margin-left: 5px; border-radius: 50%; background: #20d5ec; color: #000; vertical-align: -.14em; } .bt-tick svg { width: 74%; height: 74%; stroke-width: 3.4; }

.bt-app { display: grid; grid-template-columns: 236px minmax(0, 1fr); grid-template-rows: 64px minmax(0, 1fr); min-height: min(760px, 78vh); background: #000; color: #fff; font: 400 15px/1.4 "TikTok Sans", "Proxima Nova", "Segoe UI", Arial, sans-serif; container: bt / inline-size; }
.bt-app button { font-family: inherit; } .bt-app h1 { margin: 0; font-size: 26px; font-weight: 700; letter-spacing: -.01em; } .bt-dim { margin: 0; color: #8a8a91; }
.bt-top { grid-column: 1 / -1; position: sticky; top: 0; z-index: 5; display: grid; grid-template-columns: 210px minmax(180px, 500px) minmax(0, auto); justify-content: space-between; align-items: center; gap: 20px; padding: 0 22px; background: #000; border-bottom: 1px solid #242427; }
.bt-logo { justify-self: start; padding: 4px 6px; border: 0; border-radius: 6px; background: none; color: #fff; font-size: 26px; font-weight: 800; letter-spacing: -.04em; text-shadow: -1.6px -1px 0 #25f4ee, 1.6px 1px 0 #fe2c55; cursor: pointer; }
.bt-find { position: relative; display: flex; align-items: center; gap: 10px; height: 44px; padding: 0 16px; border: 1px solid transparent; border-radius: 22px; background: #2a2a2d; color: #8a8a91; } .bt-find:focus-within { border-color: #56565c; }
.bt-app .bt-find .bt-q.bt-q.bt-q.bt-q { flex: 1; min-width: 0; min-height: 0; width: auto; height: 100%; padding: 0; border: 0 !important; border-radius: 0; background: none !important; box-shadow: none !important; color: #fff !important; font: inherit; font-size: 16px; caret-color: #fe2c55; outline: none !important; } .bt-q::placeholder { color: #8a8a91; }
.bt-drop { position: absolute; left: 0; right: 0; top: 50px; display: grid; gap: 2px; padding: 8px; border-radius: 10px; background: #1f1f22; box-shadow: 0 12px 34px rgba(0, 0, 0, .7); } .bt-drop:empty { display: none; } .bt-drop .bt-dim { padding: 10px 12px; } .bt-more { padding: 11px 12px; border: 0; border-radius: 6px; background: none; color: #fff; font-size: 14.5px; font-weight: 600; text-align: left; cursor: pointer; } .bt-more:hover { background: rgba(255, 255, 255, .08); }
.bt-mine { display: flex; align-items: center; justify-content: flex-end; gap: 14px; } .bt-new { display: flex; align-items: center; gap: 8px; height: 38px; padding: 0 15px; border: 1px solid rgba(255, 255, 255, .2); border-radius: 4px; background: #1c1c1e; color: #fff; font-size: 15px; font-weight: 600; cursor: pointer; } .bt-new:hover, .bt-new.on { background: #303034; } .bt-new em, .bt-nav em { min-width: 20px; padding: 1px 6px; border-radius: 10px; background: #fe2c55; color: #fff; font-size: 12px; font-weight: 700; font-style: normal; text-align: center; } .bt-self { display: grid; padding: 0; border: 0; border-radius: 50%; background: none; cursor: pointer; }

.bt-app > nav { position: sticky; top: 64px; align-self: start; display: grid; align-content: start; gap: 2px; max-height: calc(100vh - 262px); padding: 14px 8px 20px 12px; overflow: hidden auto; scrollbar-width: none; } :host-context(html.rlc-ingame) .bt-app > nav { max-height: calc(74.4vh - 164px); }
.bt-nav { display: flex; align-items: center; gap: 12px; min-height: 46px; padding: 0 10px; border: 0; border-radius: 4px; background: none; color: #fff; font-size: 17px; font-weight: 650; text-align: left; cursor: pointer; } .bt-nav:hover, .bt-acc:hover { background: rgba(255, 255, 255, .07); } .bt-nav.on { color: #ff3b5c; } .bt-nav.on svg { stroke-width: 2.4; } .bt-nav em { margin-left: auto; }
.bt-under { display: grid; gap: 14px; margin-top: 10px; } .bt-under > div { padding-top: 14px; border-top: 1px solid #242427; } .bt-under small { color: #8a8a91; } .bt-side-acc { display: grid; gap: 1px; } .bt-side-acc > small { padding: 0 10px 6px; font-size: 13.5px; font-weight: 600; }
.bt-acc { display: flex; align-items: center; gap: 11px; min-width: 0; width: 100%; padding: 7px 10px; border: 0; border-radius: 4px; background: none; color: #fff; text-align: left; cursor: pointer; } .bt-acc > span:nth-child(2) { flex: 1; min-width: 0; } .bt-acc b, .bt-acc small { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; } .bt-acc b { font-size: 15px; font-weight: 700; } .bt-acc small { padding: 0; font-size: 12.5px; font-weight: 400; color: #a5a5ab; } .bt-acc.big { gap: 18px; padding: 14px; } .bt-acc.big b { font-size: 18px; } .bt-acc.big small { font-size: 14.5px; } .bt-acc em { color: #a5a5ab; font-style: normal; font-size: 14.5px; }
.bt-mixes, .bt-trends { display: flex; flex-wrap: wrap; gap: 7px; padding: 14px 10px 0; } .bt-mixes small, .bt-trends small { width: 100%; font-size: 13.5px; font-weight: 600; } .bt-chip { padding: 7px 14px; border: 0; border-radius: 8px; background: #2a2a2d; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; } .bt-chip:hover { background: #3a3a3e; } .bt-chip.on { background: #fff; color: #111; } .bt-tag { padding: 0; border: 0; background: none; color: #fff; font-size: 14.5px; font-weight: 700; cursor: pointer; } .bt-tag:hover { text-decoration: underline; }

.bt-body { min-width: 0; padding: 14px 24px 28px; } .bt-body > .bt-mid { display: grid; gap: 12px; justify-items: center; align-content: start; } .bt-one { display: grid; grid-template-columns: minmax(0, 1fr) auto auto minmax(0, 1fr); align-items: end; gap: 20px; width: 100%; } .bt-reel { grid-column: 2; position: relative; overflow: hidden; height: min(74vh, 780px, calc(100vh - 262px)); aspect-ratio: 9 / 16; border-radius: 16px; background: #0b0f1a; } :host-context(html.rlc-ingame) .bt-reel { height: min(57.5vh, calc(74.4vh - 174px)); } .bt-body:is(.fy, .follow) { padding-bottom: 10px; } :host-context(html.rlc-ingame) .bt-app { min-height: calc(74.4vh - 98px); } .bt-app.alone .bt-reel { height: min(66vh, calc(100vh - 362px)); } .bt-reel .bt-phone { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; }
.bt-rail { display: flex; flex-direction: column; align-items: center; align-self: stretch; justify-content: flex-end; gap: 13px; } .bt-do { display: grid; justify-items: center; gap: 5px; min-width: 56px; max-width: 92px; padding: 0; border: 0; border-radius: 10px; background: none; color: #fff; cursor: pointer; } .bt-do i { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: #2a2a2d; font-style: normal; } .bt-do:hover:not(:disabled) i { background: #3a3a3e; } .bt-do.on { color: #fff; } .bt-do.on i { color: #fe2c55; } .bt-do small { font-size: 12.5px; font-weight: 600; color: #d0d0d4; } .bt-do:disabled { opacity: .3; cursor: default; } .bt-gap { flex: 1; min-height: 10px; } .bt-side2 { display: grid; justify-items: center; gap: 13px; } .bt-do.still { cursor: default; } .bt-do.on i svg { animation: bt-heart .32s cubic-bezier(.3, 1.6, .5, 1); } @keyframes bt-heart { from { transform: scale(.5); } }
.bt-author { position: relative; margin-bottom: 8px; } .bt-author button { display: grid; place-items: center; padding: 0; border: 0; border-radius: 50%; background: none; color: #fff; cursor: pointer; } .bt-author button + button { position: absolute; left: 50%; bottom: -9px; width: 24px; height: 24px; background: #fe2c55; transform: translateX(-50%); } .bt-author button + button.on { background: #fff; color: #fe2c55; }
.bt-phone.real { background: #000; } .bt-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #000; color-scheme: normal; } .bt-note { position: absolute; left: 0; right: 0; top: 0; } .bt-note:empty { display: none; } .bt-note { display: grid; gap: 10px; padding: 18px; background: rgba(8,8,12,.92); text-align: center; } .bt-note p { margin: 0; line-height: 1.45; } .bt-real, .bt-real .cl-video { position: absolute; inset: 0; width: 100%; height: 100%; max-height: none; border-radius: 0; object-fit: cover; }
.bt-in-up { animation: bt-up .26s cubic-bezier(.2,.8,.3,1); } .bt-in-down { animation: bt-down .26s cubic-bezier(.2,.8,.3,1); } .bt-off { pointer-events: none; } .bt-out-up { animation: bt-off-up .26s cubic-bezier(.2,.8,.3,1) forwards; } .bt-out-down { animation: bt-off-down .26s cubic-bezier(.2,.8,.3,1) forwards; } @keyframes bt-up { from { transform: translateY(100%); } } @keyframes bt-down { from { transform: translateY(-100%); } } @keyframes bt-off-up { to { transform: translateY(-100%); } } @keyframes bt-off-down { to { transform: translateY(100%); } }
.bt-says { grid-column: 4; max-width: 340px; display: grid; gap: 13px; padding: 0 0 4px 14px; color: #f0f0f2; font-size: 15px; line-height: 1.35; } .bt-says p { margin: 0; overflow-wrap: anywhere; } .bt-says b { display: block; color: #8a8a91; font-size: 13.5px; font-weight: 600; } .bt-says .own { padding-left: 10px; border-left: 2px solid #fe2c55; }

.bt-prof, .bt-wide { max-width: 1240px; margin: 0 auto; padding-top: 14px; } .bt-who { display: flex; align-items: center; gap: 24px; } .bt-who h1 { display: flex; align-items: center; flex-wrap: wrap; gap: 0 4px; font-size: 32px; line-height: 1.15; } .bt-who h1 > span:first-child { overflow: hidden; text-overflow: ellipsis; } .bt-name { margin: 5px 0 0; font-size: 17px; font-weight: 600; } .bt-name small { font-size: 15px; font-weight: 400; color: #a5a5ab; } .bt-back { margin-left: 10px; padding: 4px 9px; border-radius: 4px; background: #2a2a2d; color: #d0d0d4; font-size: 13px; font-weight: 600; font-style: normal; letter-spacing: 0; }
.bt-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; } .bt-note .bt-acts { justify-content: center; margin: 0; } .bt-follow, .bt-ghost { display: inline-flex; align-items: center; justify-content: center; gap: 8px; min-width: 164px; height: 38px; padding: 0 16px; border: 1px solid transparent; border-radius: 4px; font-size: 16px; font-weight: 650; cursor: pointer; } .bt-follow { background: #fe2c55; color: #fff; } .bt-follow:hover { background: #e8284e; } .bt-follow.on, .bt-ghost { background: #2a2a2d; border-color: transparent; color: #fff; } .bt-follow.on:hover, .bt-ghost:hover { background: #3a3a3e; } .bt-follow.small, .bt-ghost.small { min-width: 96px; height: 34px; font-size: 14.5px; }
.bt-nums { display: flex; flex-wrap: wrap; gap: 6px 22px; margin: 20px 0 10px; color: #a5a5ab; font-size: 16px; } .bt-nums b { color: #fff; font-size: 19px; font-variant-numeric: tabular-nums; } .bt-bio { margin: 0 0 6px; max-width: 640px; white-space: pre-line; font-size: 16px; line-height: 1.45; }
.bt-tabs { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin: 18px 0 14px; border-bottom: 1px solid #2c2c30; } .bt-tabs [role=tablist] { display: flex; } .bt-tabs [role=tab] { position: relative; min-width: 150px; height: 46px; border: 0; background: none; color: #8a8a91; font-size: 17px; font-weight: 650; cursor: pointer; } .bt-tabs [role=tab]:hover { color: #fff; } .bt-tabs [role=tab].on { color: #fff; box-shadow: inset 0 -2px 0 #fff; } .bt-by-row { display: flex; gap: 2px; padding: 3px; border-radius: 6px; background: #1c1c1e; } .bt-by-row button { height: 30px; padding: 0 13px; border: 0; border-radius: 4px; background: none; color: #a5a5ab; font-size: 14px; font-weight: 600; cursor: pointer; } .bt-by-row button:hover { color: #fff; } .bt-by-row button.on { background: #3a3a3e; color: #fff; }
.bt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(172px, 1fr)); gap: 16px 12px; } .bt-tile { position: relative; aspect-ratio: 9 / 16; padding: 0; border: 0; border-radius: 4px; background: #16161a center / cover; color: #fff; overflow: hidden; cursor: pointer; content-visibility: auto; transition: transform .16s; } .bt-tile:hover { transform: translateY(-3px); } .bt-tile::after { content: ""; position: absolute; inset: auto 0 0; height: 34%; background: linear-gradient(transparent, rgba(0, 0, 0, .62)); } .bt-seen, .bt-by { position: absolute; z-index: 1; left: 10px; right: 10px; bottom: 9px; display: flex; align-items: center; gap: 4px; } .bt-seen b { font-size: 16px; font-weight: 700; font-variant-numeric: tabular-nums; } .bt-by { bottom: 33px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 13.5px; font-weight: 600; }
.bt-marks { position: absolute; z-index: 1; left: 7px; top: 7px; display: flex; flex-wrap: wrap; gap: 5px; } .bt-marks em { padding: 2px 7px; border-radius: 3px; background: rgba(0, 0, 0, .58); color: #fff; font-size: 12px; font-weight: 700; font-style: normal; } .bt-marks em.pin { background: #fe2c55; } .bt-marks.flat { position: static; margin: 10px 0 0; } .bt-marks.flat em:not(.pin) { background: #2a2a2d; } .bt-chips { display: flex; flex-wrap: wrap; gap: 8px; margin: 14px 0 18px; } .bt-hits { display: grid; margin-top: 14px; }

.bt-body.clip { padding: 0; } .bt-th { display: grid; grid-template-columns: minmax(0, 1fr) minmax(300px, 430px); height: max(460px, calc(100vh - 256px)); } :host-context(html.rlc-ingame) .bt-th { height: 61vh; } .bt-th-film { position: relative; display: grid; place-items: center; min-height: 0; background: #0c0c0e; } .bt-th-film .bt-phone { width: auto; height: 100%; max-width: 100%; aspect-ratio: 9 / 16; border-radius: 0; } .bt-round { display: grid; place-items: center; width: 42px; height: 42px; padding: 0; border: 0; border-radius: 50%; background: rgba(84, 84, 90, .55); color: #fff; cursor: pointer; } .bt-round:hover:not(:disabled) { background: rgba(110, 110, 118, .8); } .bt-round:disabled { opacity: .3; cursor: default; } .bt-th-x { position: absolute; left: 18px; top: 18px; } .bt-th-step { position: absolute; right: 18px; top: 50%; display: grid; gap: 12px; transform: translateY(-50%); }
.bt-th .bt-cap { display: none; }
.bt-th aside { display: flex; flex-direction: column; min-height: 0; padding: 20px 22px; background: #121212; } .bt-th-who { display: flex; align-items: center; gap: 12px; } .bt-th-who .bt-acc { flex: 1; padding: 4px; } .bt-th-text { margin: 12px 0 0; font-size: 16px; line-height: 1.45; } .bt-th-nums { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; padding: 16px 0; border-bottom: 1px solid #2c2c30; } .bt-count { display: inline-flex; align-items: center; gap: 7px; padding: 0; border: 0; border-radius: 18px; background: none; color: #fff; font-size: 14px; } button.bt-count:not(:disabled) { cursor: pointer; } .bt-count i { display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: #2a2a2d; } button.bt-count:not(:disabled):hover i { background: #3a3a3e; } .bt-count.on i { color: #fe2c55; } .bt-count b { font-variant-numeric: tabular-nums; } .bt-th-nums .bt-ghost { margin-left: auto; }
.bt-th-says { flex: 1; min-height: 60px; display: flex; flex-direction: column; gap: 14px; padding: 14px 0; overflow: auto; scrollbar-width: thin; } .bt-th-says > small { color: #a5a5ab; font-size: 14px; font-weight: 600; } .bt-say { display: flex; gap: 11px; padding: 2px; border: 0; border-radius: 6px; background: none; color: #fff; text-align: left; } button.bt-say { cursor: pointer; } .bt-say > span:last-child { display: grid; gap: 2px; min-width: 0; } .bt-say b { font-size: 13.5px; font-weight: 600; color: #a5a5ab; } button.bt-say:hover b { text-decoration: underline; } .bt-say span span { font-size: 15.5px; line-height: 1.35; } .bt-say small { display: flex; align-items: center; gap: 3px; color: #8a8a91; font-size: 12.5px; } .bt-write { flex: none; height: 42px; padding: 0 16px; border: 1px solid transparent; border-radius: 8px; background: #2a2a2d; color: #a5a5ab; font-size: 15px; text-align: left; cursor: pointer; } .bt-write:hover { border-color: #56565c; color: #fff; }

.bt-stage { display: grid; grid-template-columns: minmax(220px, 320px) minmax(0, 1fr) minmax(86px, 260px); gap: 26px; align-items: start; padding-top: 10px; } .bt-cap2 { display: block; margin: 2px 0 10px; font-size: 16px; } .bt-why p { margin: 0 0 10px; line-height: 1.45; } .bt-why .good { color: #7fdca4; } .bt-why .bad { color: #ff9a94; } .bt-why .dim { color: #a5a5ab; } .bt-mid2 { display: grid; justify-items: center; } .bt-mid2 .bt-phone { width: min(100%, 372px); } :host-context(html.rlc-ingame) .bt-mid2 .bt-phone { width: min(100%, 372px, calc(56vh * 9 / 16)); } .bt-list { display: grid; gap: 6px; align-content: start; max-height: 640px; overflow: auto; } .bt-inbox { display: grid; gap: 6px; max-width: 760px; } .bt-inbox h1 { margin-bottom: 10px; }
.bt-item { display: grid; grid-template-columns: 48px minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 9px 12px; border: 1px solid transparent; border-radius: 6px; background: #161618; color: inherit; font: inherit; text-align: left; cursor: pointer; } .bt-item:hover { background: #222225; } .bt-item.on { border-color: #fe2c55; } .bt-item span b, .bt-item span small { display: block; } .bt-item small { color: #a5a5ab; } .bt-item.new { background: #2a171c; }
.bt-ask { display: grid; gap: 12px; max-width: 560px; margin: 11vh auto 0; text-align: center; } .bt-ask h2 { margin: 0; font-size: 28px; } .bt-ask p { margin: 0; color: #c4c4ca; line-height: 1.5; } .bt-ask .bt-acts { justify-content: center; }
.bt-app .bt-tap.bt-tap.gp-focus { box-shadow: inset 0 0 0 4px #fff !important; } .bt-app :is(button, .rlc-btn):not(.bt-tap).gp-focus { box-shadow: 0 0 0 2px #000, 0 0 0 5px #fff !important; } :host(:not(.keys)) .bt-app button.bt-do.gp-focus, :host(:not(.keys)) .bt-app button.bt-tap.bt-tap.gp-focus, :host(:not(.keys)) .bt-app button.bt-snd.gp-focus { box-shadow: none !important; } .bt-app .bt-tile:is(.gp-focus, :focus-visible) { outline: 4px solid #fe2c55; outline-offset: 2px; box-shadow: none !important; } .bt-find:has(.gp-focus) { border-color: #fff; }
html.rlc-lite .bt-tile, :host-context(html.rlc-lite) .bt-tile { transition: none; } html.rlc-lite .bt-phone, :host-context(html.rlc-lite) .bt-phone { animation: none !important; }
@media (max-height: 840px) { .bt-one .bt-do i { width: 36px; height: 36px; } .bt-one .bt-do svg { width: 19px; height: 19px; } .bt-one .bt-do { gap: 3px; } .bt-rail, .bt-side2 { gap: 7px; } .bt-says p:nth-child(n + 5) { display: none; } .bt-body:is(.fy, .follow) { padding-top: 8px; } }
@container bt (max-width: 860px) { .bt-says { grid-column: 1 / -1; justify-self: center; max-width: 520px; gap: 5px; padding: 0; } .bt-says b { display: inline; margin-right: 6px; } .bt-says p:nth-child(n + 4) { display: none; } }
@container bt (max-width: 1080px) { .bt-under { display: none; } .bt-nav { justify-content: center; } .bt-nav span { display: none; } .bt-nav em { margin: 0 0 14px -16px; } .bt-app > nav { width: 72px; padding: 14px 6px; } .bt-top { grid-template-columns: auto minmax(140px, 1fr) auto; } .bt-new span { display: none; } .bt-body { margin-left: -164px; padding: 14px 16px 24px; } .bt-body.clip { padding: 0; } .bt-th { grid-template-columns: minmax(0, 1fr) minmax(260px, 320px); } .bt-stage { gap: 16px; grid-template-columns: minmax(180px, 240px) minmax(0, 1fr) minmax(86px, 200px); } }`;
  ctx.ingame.addStyle(CSS);
};
