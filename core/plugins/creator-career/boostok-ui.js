"use strict";

/**
 * BoosTok (window, boostok.js): the feed, the user's own profile and posting a scene. One page for the menu (both designs)
 * and one for the classic menu.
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
  const photo = (id) => {
    const x = ((ctx.game.snapshot() || {}).photoById || {})[id];
    return x ? x.src || "players/" + x.file : "";
  };
  const face = (id, name, cls) => {
    const src = photo(id);
    const img = src ? h("img", { src: encodeURI(src), alt: "", onerror: () => img.remove() }) : null; // (no picture there: the letter under it)
    return h("span", { class: "bt-face " + (cls || "") }, String(name || "?").slice(0, 1).toUpperCase(), img);
  };
  const ago = (n) => t(n <= 0 ? L("Heute", "Today") : n === 1 ? L("Gestern", "Yesterday") : L("Vor {n} Tagen", "{n} days ago"), { n });
  /** a post as the phone shows it: the recorded clip of Rocket League when there is one, cut upright, else its little film */
  const screen = (p) =>
    h("div", { class: "bt-phone k-" + p.kind },
      p.film && typeof RLC !== "undefined" && RLC.clips ? h("div", { class: "bt-real" }, RLC.clips.player(p.film.parts)) : ctx.boostClip ? ctx.boostClip.clip(p) : null,
      p.mine ? null : h("div", { class: "bt-side" }, h("span", { class: p.liked ? "on" : "" }, "♥", h("small", null, nice(p.likes))), h("span", null, "💬", h("small", null, nice(p.comments))), h("span", null, "▶", h("small", null, nice(p.views)))),
      h("div", { class: "bt-cap" }, h("div", null, face(p.pid, p.name), h("b", null, p.handle), p.back ? h("em", null, t(L("Folgt dir", "Follows you"))) : null), h("p", null, p.text), h("small", null, p.tag)));

  /** the best scene of the user that fits a duet */
  const best = (v) => v.moments.slice().sort((a, b) => (b.stars || b.q || 0) - (a.stars || a.q || 0))[0] || null;
  async function duet(v, p) {
    const m = best(v);
    if (!m) throw new Error(t(L("Für ein Duett brauchst du eine Szene aus einem Match.", "A duet needs a scene of a match of yours.")));
    const yes = await ctx.ui.choice({ title: t(L("Duett mit {name}", "Duet with {name}"), { name: p.name }), text: t(L("Deine Szene «{m}» läuft neben dem Clip. Ihr werdet beide mehr gesehen, und {name} bekommt es mit.", "Your scene \"{m}\" runs beside the clip. You both get seen more, and {name} notices."), { m: m.title, name: p.name }), options: [{ label: L("Posten", "Post"), value: 1, kind: "primary" }, { label: L("Abbrechen", "Cancel"), value: 0 }] });
    if (yes) await act("post", { platform: "tiktok", moments: [m.id], tag: p.tag, who: p.pid, duet: p.id }, L("Ist online", "It is online"));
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
    if (c) await act("comment", { id: p.id, kind: c });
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

  ctx.ingame.page(PAGE, (ui) => ({
    title: "BoosTok",
    load,
    sub: (v) => (v ? t(L("{h} · {n} Follower", "{h} · {n} followers"), { h: v.boostok.handle, n: nice(v.boostok.followers) }) : ""),
    parts: (v) => [{ id: "feed", title: L("Für dich", "For you") }, { id: "post", title: L("Posten", "Post"), badge: v.moments.length || null }, { id: "me", title: L("Dein Profil", "Your profile") }],
    view(v, part, page) {
      if (!v) return { left: { nodes: [ui.empty("play", L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin."), "")] } };
      const b = v.boostok;
      if (part === "me") {
        const mine = v.posts.filter((p) => p.platform === "tiktok");
        return {
          left: {
            title: b.handle,
            nodes: [
              ui.panel(null, ui.big([{ label: L("Follower", "Followers"), value: nice(b.followers) }, { label: L("Aufrufe", "Views"), value: nice(b.views) }, { label: L("Du folgst", "Following"), value: nice(b.following) }]), ui.line(b.bio || BIO, b.bio ? "" : "dim"), ui.line(t(L("{n} folgen dir zurück: Deine Clips kommen {p} % weiter.", "{n} follow you back: your clips get {p}% further."), { n: b.mutual, p: b.push }), "dim")),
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
      if (!b.feed.length) return { left: { nodes: [ui.empty("play", NONE, "")] } };
      const ld = ui.listDetail({
        id: "bt/feed", items: b.feed, key: (p) => p.id,
        row: (p) => ({ art: face(p.pid, p.name), title: p.name, sub: p.text, side: h("small", null, ago(p.days)), run: () => page.do(() => comment(v, p)) }),
        detail: (p) => [
          screen(p),
          p.said ? ui.line("» " + p.said, "dim") : null,
          ui.buttons(
            ui.button("bt/like", p.liked ? L("Gefällt dir", "Liked") : L("Gefällt mir", "Like"), () => page.do(() => act("like", { id: p.id })), "heart"),
            p.said ? null : ui.button("bt/say", L("Kommentieren", "Comment"), () => page.do(() => comment(v, p)), "chat"),
            p.duet ? null : ui.button("bt/duet", L("Duett", "Duet"), () => page.do(() => duet(v, p)), "copy"),
            ui.button("bt/follow", p.follow ? L("Entfolgen", "Unfollow") : L("Folgen", "Follow"), () => page.do(() => act("follow", { pid: p.pid })), p.follow ? "close" : "plus")
          ),
        ],
      });
      return { left: { nodes: [ui.scroll("bt/feed", ld.list)] }, right: { nodes: [ld.detail] } };
    },
  }));

  // ------------------------------------------------------------------ the app (in the browser, for every menu)

  const PLAYER = "https://www.tiktok.com";
  const lite = () => typeof document !== "undefined" && document.documentElement.classList.contains("rlc-lite");
  let site = "fy"; // fy, follow, post, me, inbox, user
  let who = null; // the profile that is open: a player's id
  let mix = "all"; // what runs in "For you": all, career, tiktok
  let auto = false; // on to the next one by itself
  let at = 0; // the place in the feed
  let scene = null;
  let one = null; // a single post that is watched (from a profile)
  let turned = 0;
  let order = /** @type {string[]} */ ([]); // the real ones of this evening, mixed anew every time they run out
  let failed = 0; // how many real ones in a row would not play
  let wait = 0; // TikTok asked for a break until then
  let loud = false; // the sound was switched on: it stays on for the next ones
  /** the page while it is there */
  let P = /** @type {any} */ (null);

  /** what stands at a place of the endless feed: a post of the career, or a real TikTok */
  function itemAt(v, n) {
    const b = v.boostok;
    const real = b.tiktok.on && mix !== "career" ? b.tiktok.list : [];
    const posts = mix === "tiktok" ? [] : site === "follow" ? b.feed.filter((p) => p.follow) : b.feed;
    if (site === "follow" || !real.length) return posts[n] ? { post: posts[n] } : null;
    // two real ones after each post of the career, until those have all been seen; then only real ones, for ever
    const step = posts.length ? 3 : 1;
    const k = posts.length && n < posts.length * step ? (n % step === 0 ? -1 : n - Math.floor(n / step) - 1) : n - posts.length;
    if (k === -1) return { post: posts[n / step] };
    while (order.length <= k) {
      const more = real.map((x) => ({ id: x.id, r: Math.random() })).sort((p, q) => p.r - q.r).map((x) => x.id);
      // (never the same one twice in a row)
      if (more.length > 1 && more[0] === order[order.length - 1]) more.push(/** @type {string} */ (more.shift()));
      order.push(...more);
    }
    const x = real.find((y) => y.id === order[k]) || real[k % real.length];
    return { tiktok: x };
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

  function classic(el) {
    const kit = ctx.ui.kit;
    const mine = (P = { root: h("div", { class: "bt-app" }), v: null, frame: null, watch: 0, words: null });
    const root = mine.root;
    el.append(h("style", null, CSS), root);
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
    const go = (to, pid = null) => ((site = to), (who = pid), (one = null), (at = 0), (failed = 0), draw());
    const say = (cmd, value) => mine.frame && mine.frame.contentWindow && mine.frame.contentWindow.postMessage({ type: cmd, value, "x-tiktok-player": true }, PLAYER);

    // ---------------------------------------------------------------- a real one

    /** TikTok's own player; it is there only while its place in the feed is seen */
    function real(x) {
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
      setTimeout(() => P === mine && root.isConnected && place === at && site === "fy" && !one && move(1), 2600);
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
      if (!v) return;
      if (one) return go(who == null ? "me" : "user", who);
      const next = Math.max(0, at + by);
      if (by && (next === at || !itemAt(v, next))) return;
      at = next;
      stage(by);
    }
    const wheel = (e) => {
      if (Math.abs(e.deltaY) < 20 || Date.now() - turned < 480) return;
      turned = Date.now();
      move(e.deltaY > 0 ? 1 : -1);
    };
    const doing = (key, icon, label, n, fn, on) => h("button", { class: "bt-do" + (on ? " on" : ""), "data-focus-key": "bt/" + key, onclick: fn }, h("i", null, icon), h("small", null, n == null ? t(label) : nice(n)));
    /** what stands in the middle: only this is drawn anew while somebody scrolls */
    function stage(by = 0) {
      const v = mine.v;
      const x = one ? { post: one } : itemAt(v, at);
      hush();
      mine.frame = null;
      const mid = mine.mid;
      if (!x) {
        const empty = site === "follow" ? L("Von denen, denen du folgst, gibt es heute nichts Neues.", "Nothing new today from those you follow.") : NONE;
        return void mid.replaceChildren(kit.empty({ size: "inline", text: empty }));
      }
      const p = x.post;
      const rail = p
        ? [p.mine ? null : doing("follow", p.follow ? "✓" : "+", p.follow ? L("Du folgst", "Following") : L("Folgen", "Follow"), null, run(() => act("follow", { pid: p.pid })), p.follow),
           doing("like", "♥", "", p.likes, p.mine ? null : run(() => act("like", { id: p.id })), p.liked), doing("say", "💬", "", Array.isArray(p.texts) ? p.comments : p.comments, p.mine ? null : run(() => (p.said ? null : comment(v, p))), !!p.said),
           p.mine || p.duet ? null : doing("duet", "⧉", L("Duett", "Duet"), null, run(() => duet(v, p))), p.mine ? null : doing("who", "☺", L("Profil", "Profile"), null, () => go("user", p.pid))]
        : [doing("open", "↗", L("Auf TikTok", "On TikTok"), null, outside), doing("hide", "✕", L("Nicht mehr zeigen", "Do not show again"), null, run(() => act("tiktok", { hide: x.tiktok.id }))), doing("auto", "⤓", L("Von selbst weiter", "Scroll by itself"), null, () => ((auto = !auto), stage()), auto)];
      const card = p ? screen({ ...p, mine: true }) : real(x.tiktok);
      if (by && !lite()) card.classList.add(by > 0 ? "up" : "down");
      ctx.dom.keepFocus(mid, () =>
        mid.replaceChildren(...[h("div", { class: "bt-one" }, card, h("div", { class: "bt-rail" }, ...rail, h("span", { class: "bt-gap" }), h("button", { class: "bt-do", disabled: (!at && !one) || null, "data-focus-key": "bt/up", title: t(L("Vorheriges", "Previous")), onclick: () => move(-1) }, h("i", null, one ? "✕" : "▲")), one ? null : h("button", { class: "bt-do", "data-focus-key": "bt/down", "data-focus-default": "", title: t(L("Nächstes", "Next")), onclick: () => move(1) }, h("i", null, "▼")))),
          p && (p.said || (p.texts && p.texts.length)) ? h("div", { class: "bt-says" }, p.said ? h("p", null, "» " + p.said) : null, ...(p.texts || []).slice(0, 4).map((y) => h("p", null, typeof y === "string" ? y : `${y.who || y.name || ""}: ${y.text || ""}`))) : null].filter(Boolean))
      );
    }

    // ---------------------------------------------------------------- the other pages

    const hueOf = (p) => ([...String(p.kind) + p.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 360);
    const SIGN = { goal: "⚽", goals: "⚽", otGoal: "⏱", overtime: "⏱", zeroGoal: "⏱", lateGoal: "⏱", hatTrick: "🎩", hattrick: "🎩", passes: "🤝", title: "🏆", save: "🧤", epicSave: "🧤", wall: "🧱", saves: "🧤", demo: "💥", grind: "🎯", setup: "🎛", fail: "🤡" };
    const tiles = (list) => h("div", { class: "bt-grid" }, list.map((p) => h("button", { class: "bt-tile", "data-focus-key": "bt/t" + p.id, style: p.film && p.film.thumb ? { backgroundImage: `url("${p.film.thumb}")` } : { background: `linear-gradient(200deg, hsl(${hueOf(p)}, 60%, 34%), hsl(${(hueOf(p) + 50) % 360}, 55%, 13%))` }, onclick: () => ((one = p), draw()) }, p.film && p.film.thumb ? null : h("i", null, SIGN[p.kind] || "🚗"), h("b", null, p.title || p.text), h("span", null, "▶ ", nice(p.views)))));
    /** a profile as the app has it: who, the numbers, what can be done, and everything that was posted */
    function profile(x, posts, acts, more) {
      return h("div", { class: "bt-prof" }, h("div", { class: "bt-who" }, face(x.pid, x.name, "big"), h("div", null, h("h2", null, x.name), h("p", { class: "bt-at" }, x.handle, x.club ? ` · ${x.club}` : ""),
        h("div", { class: "bt-nums" }, ...x.nums.map(([n, l]) => h("span", null, h("b", null, nice(n)), " ", t(l)))), x.bio ? h("p", null, x.bio) : null, h("div", { class: "bt-acts" }, ...acts))), more || null,
        posts.length ? tiles(posts) : h("p", { class: "bt-dim" }, t(L("Noch nichts gepostet.", "Nothing posted yet."))));
    }
    function meOf(v) {
      const b = v.boostok;
      const posts = v.posts.filter((p) => p.platform === "tiktok").map((p) => ({ ...p, mine: true, pid: ((ctx.game.snapshot() || {}).career || {}).userPlayerId, name: v.name, handle: b.handle, text: p.title }));
      const edit = async () => {
        const x = await words({ title: t(L("Profiltext", "Bio")), value: b.bio, placeholder: t(BIO), max: 120 });
        if (x != null) await act("bio", { text: x }, L("Gespeichert", "Saved"));
      };
      return profile({ pid: ((ctx.game.snapshot() || {}).career || {}).userPlayerId, name: v.name, handle: b.handle, bio: b.bio || t(BIO), nums: [[b.following, L("folgt", "following")], [b.followers, L("Follower", "followers")], [b.likes, L("Likes", "likes")], [b.views, L("Aufrufe", "views")]] }, posts,
        [kit.button(L("Profil bearbeiten", "Edit profile"), { small: true, key: "bt/bio", onClick: run(edit) }), kit.button(L("Clip posten", "Post a clip"), { small: true, key: "bt/new", kind: "primary", onClick: () => go("post") })],
        !b.mutual ? null : h("p", { class: "bt-dim" }, t(L("{n} folgen dir zurück: Deine Clips kommen {p} % weiter.", "{n} follow you back: your clips get {p}% further."), { n: b.mutual, p: b.push })));
    }
    function userOf(v) {
      const posts = v.boostok.feed.filter((p) => p.pid === who);
      const p = posts[0];
      if (!p) return h("p", { class: "bt-dim" }, t(L("Von diesem Profil gibt es gerade nichts.", "There is nothing of this profile right now.")));
      return profile({ pid: p.pid, name: p.name, handle: p.handle, club: p.club, nums: [[p.fans, L("Follower", "followers")], [posts.reduce((n, y) => n + y.likes, 0), L("Likes", "likes")]] }, posts,
        [kit.button(p.follow ? L("Entfolgen", "Unfollow") : L("Folgen", "Follow"), { small: true, key: "bt/fol", kind: p.follow ? "" : "primary", onClick: run(() => act("follow", { pid: p.pid })) }), p.back ? h("em", { class: "bt-back" }, t(L("Folgt dir", "Follows you"))) : null]);
    }
    function postOf(v) {
      const b = v.boostok;
      const m = v.moments.find((x) => x.id === scene) || v.moments[0];
      if (!m) return h("div", { class: "bt-prof" }, h("p", { class: "bt-dim" }, t(NOSCENE)));
      return h("div", { class: "bt-stage" },
        h("div", { class: "bt-list" }, h("b", { class: "bt-cap2" }, t(L("Szenen aus deinen Matches", "Scenes of your matches"))), v.moments.slice(0, 24).map((x) => h("button", { class: "bt-item" + (x === m ? " on" : ""), "data-focus-key": "bt/m" + x.id, onclick: () => ((scene = x.id), draw()) }, h("span", { class: "bt-face", style: x.film && x.film.thumb ? { backgroundImage: `url("${x.film.thumb}")`, backgroundSize: "cover" } : null }, x.film ? "" : "★".repeat(Math.min(3, x.stars || 1))), h("span", null, h("b", null, x.title), h("small", null, [x.film ? t(L("Echter Clip", "Real clip")) : null, x.event, x.dateText].filter(Boolean).join(" · ")))))),
        h("div", { class: "bt-mid2" }, screen({ id: "m" + m.id, kind: m.kind, film: m.film, pid: ((ctx.game.snapshot() || {}).career || {}).userPlayerId, name: b.handle.slice(1), handle: b.handle, text: m.title, tag: b.trend.join(" "), likes: 0, comments: 0, views: 0, mine: true })),
        h("div", { class: "bt-why" }, h("b", { class: "bt-cap2" }, t(L("So weit kommt er", "How far it gets"))), ...factors(v, m).map((x) => h("p", { class: x.tone }, t(x.text))), h("p", { class: "dim" }, t(L("Diese Woche im Trend: {tags}", "On trend this week: {tags}"), { tags: b.trend.join(" ") })),
          m.film ? null : h("p", { class: "dim" }, t(L("Tipp: Nimm deine Matches im Studio auf, dann läuft hier deine echte Szene.", "Tip: record your matches in the Studio, then your real scene runs here."))), kit.button(L("Posten", "Post"), { kind: "primary", key: "bt/post", onClick: run(async () => (await post(v, m)) && ((scene = null), (site = "me"))) })));
    }
    function inboxOf(v) {
      const list = v.boostok.inbox;
      if (list.some((x) => !x.seen)) void ctx.invoke("seen", {}).catch(() => {});
      return h("div", { class: "bt-prof" }, h("h2", null, t(L("Neuigkeiten", "Activity"))), list.length ? list.map((x) => h("button", { class: "bt-item wide" + (x.seen ? "" : " new"), "data-focus-key": "bt/n" + x.date + x.text, onclick: () => (x.pid != null ? go("user", x.pid) : go("me")) }, face(x.pid, x.name), h("span", null, h("b", null, x.name), h("small", null, x.text)))) : h("p", { class: "bt-dim" }, t(L("Noch nichts. Poste einen Clip, folge Spielern und markiere jemanden.", "Nothing yet. Post a clip, follow players and tag somebody."))));
    }
    /** asked once, before anything of TikTok is loaded */
    const askReal = () => h("div", { class: "bt-ask" }, h("h2", null, t(L("Echte TikToks über Rocket League?", "Real TikToks about Rocket League?"))), h("p", null, t(L("Dein Feed wird endlos: echte Clips, gemischt mit denen aus deiner Karriere. Sie laufen im offiziellen Player von TikTok. TikTok sieht dabei deine Internet-Adresse und kann Cookies setzen.", "Your feed becomes endless: real clips, mixed with those of your career. They run in TikTok's official player. TikTok sees your internet address and may set cookies."))),
      h("div", { class: "bt-acts" }, kit.button(L("Einschalten", "Switch on"), { kind: "primary", key: "bt/on", onClick: run(() => act("tiktok", { on: true })) }), kit.button(L("Nur meine Karriere", "Only my career"), { key: "bt/off", onClick: () => ((mix = "career"), draw()) })));

    function draw() {
      if (!root.childNodes.length) root.append(h("p", { class: "bt-dim" }, t(L("Lädt …", "Loading …"))));
      // (a page that cannot be drawn says so: it stayed black)
      const sorry = (/** @type {any} */ e) => {
        ctx.log.warn("BoosTok:", (e && (e.stack || e.message)) || e);
        if (P !== mine) return;
        mine.frame = null;
        root.replaceChildren(h("div", { class: "bt-ask" }, h("p", null, t(L("Das konnte gerade nicht geladen werden.", "This could not be loaded right now."))), h("div", { class: "bt-acts" }, kit.button(L("Nochmal versuchen", "Try again"), { key: "bt/retry", kind: "primary", onClick: () => go("fy") }))));
      };
      return load().then((v) => {
        if (!root.isConnected) return;
        mine.v = v;
        if (!v) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin.") }));
        const b = v.boostok;
        const nav = (id, icon, label, n) => h("button", { class: "bt-nav" + (site === id || (site === "user" && id === "fy") ? " on" : ""), "data-focus-key": "bt/n/" + id, onclick: () => go(id) }, ctx.icon(icon, 22), h("span", null, t(label)), n ? h("em", null, n) : null);
        const chip = (id, label) => h("button", { class: "bt-chip" + (mix === id ? " on" : ""), "data-focus-key": "bt/x/" + id, onclick: () => ((mix = id), (at = 0), draw()) }, t(label));
        const feed = ["fy", "follow"].includes(site) || one;
        mine.mid = h("div", { class: "bt-mid" });
        const body = feed ? (site === "fy" && !one && !b.tiktok.on && mix !== "career" ? askReal() : mine.mid) : site === "me" ? meOf(v) : site === "user" ? userOf(v) : site === "post" ? postOf(v) : inboxOf(v);
        hush();
        const put = () =>
          root.replaceChildren(
            h("nav", null, h("b", { class: "bt-logo" }, "BoosTok"), nav("fy", "home", L("Für dich", "For you")), nav("follow", "users", L("Folge ich", "Following")), nav("post", "plus", L("Posten", "Post"), v.moments.length || null), nav("inbox", "inbox", L("Neuigkeiten", "Activity"), b.news || null), nav("me", "user", L("Profil", "Profile")),
              site === "fy" && b.tiktok.on ? h("div", { class: "bt-mixes" }, h("small", null, t(L("In deinem Feed", "In your feed"))), chip("all", L("Alles", "Everything")), chip("career", L("Karriere", "Career")), chip("tiktok", "TikTok"), h("button", { class: "bt-chip", "data-focus-key": "bt/link", onclick: run(link) }, "+ ", t(L("Link", "Link"))), h("button", { class: "bt-chip", "data-focus-key": "bt/stop", onclick: run(() => act("tiktok", { on: false })) }, t(L("TikTok aus", "TikTok off")))) : null,
              h("div", { class: "bt-trends" }, h("small", null, t(L("Im Trend", "Trending"))), ...b.trend.map((x) => h("b", null, x)))),
            h("div", { class: "bt-body", onwheel: feed ? wheel : null }, body));
        if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
        else put();
        if (feed && body === mine.mid) stage();
      }).catch(sorry);
    }
    /** nothing plays on that nobody sees */
    function hush() {
      root.querySelectorAll("video").forEach((x) => (x.pause(), x.removeAttribute("src")));
    }
    let seen = true;
    mine.watch = setInterval(() => {
      if (!mine.frame) return;
      const now = !!(root.isConnected && root.getClientRects().length && !document.hidden);
      if (now !== seen) (seen = now), say(now && !lite() ? "play" : "pause");
    }, 700);
    if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("message", heard), document.addEventListener("securitypolicyviolation", blocked);
    draw();
    return () => {
      clearInterval(mine.watch);
      if (typeof window !== "undefined" && window.removeEventListener) window.removeEventListener("message", heard), document.removeEventListener("securitypolicyviolation", blocked);
      hush();
      mine.frame = null;
      root.replaceChildren();
    };
  }

  const CSS = `
.bt-face { flex: none; display: inline-grid; place-items: center; width: 44px; height: 44px; grid-template: 100% / 100%; justify-items: center; line-height: 1; border-radius: 50%; overflow: hidden; background: #2a3346; color: #cfd9e6; font-weight: 700; font-style: normal; } .bt-face img { position: relative; grid-area: 1 / 1; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; } .bt-face { grid-auto-rows: 0; }
.bt-phone { position: relative; width: min(100%, 372px); aspect-ratio: 360 / 560; margin: 0 auto; border-radius: 22px; overflow: hidden; background: #0b0f1a; color: #fff; box-shadow: 0 18px 40px rgba(0, 0, 0, .45); } .bt-film { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.bt-side { position: absolute; right: 14px; bottom: 120px; display: grid; gap: 14px; text-align: center; font-size: 26px; } .bt-side span { display: grid; } .bt-side small { font-size: 13px; } .bt-side .on { color: #ff5f7a; }
.bt-cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 44px 18px 18px; background: linear-gradient(transparent, rgba(0, 0, 0, .72)); } .bt-cap > div { display: flex; align-items: center; gap: 10px; } .bt-cap .bt-face { width: 36px; height: 36px; } .bt-cap em { font-size: 12.5px; font-style: normal; padding: 2px 8px; border-radius: 8px; background: rgba(255, 255, 255, .18); } .bt-cap p { margin: 8px 0 4px; font-size: 17px; line-height: 1.35; } .bt-cap small { font-size: 14px; opacity: .85; }
.bt-trend { display: block; font-size: 26px; margin: 4px 0; }
.bt-stage { display: grid; grid-template-columns: minmax(220px, 320px) minmax(0, 1fr) minmax(86px, 260px); gap: 26px; align-items: start; } .bt-cap2 { display: block; margin: 2px 0 10px; font-size: 16px; } .bt-mid { display: grid; gap: 10px; justify-items: center; }
.bt-rail { display: flex; flex-direction: column; align-items: flex-start; gap: 12px; } .bt-do { display: grid; justify-items: center; gap: 4px; min-width: 62px; padding: 0; border: 0; background: none; color: #fff; font: inherit; cursor: pointer; } .bt-do i { display: grid; place-items: center; width: 50px; height: 50px; border-radius: 50%; background: rgba(255, 255, 255, .12); font-style: normal; font-size: 21px; } .bt-do:hover i { background: rgba(255, 255, 255, .22); } .bt-do.on i { background: #fe2c55; } .bt-do small { font-size: 13px; opacity: .85; } .bt-do:disabled { opacity: .3; } .bt-gap { height: 14px; }
.bt-why p { margin: 0 0 10px; line-height: 1.45; } .bt-why .good { color: #7fdca4; } .bt-why .bad { color: #ff9a94; } .bt-why .dim { opacity: .7; }
.bt-app { display: grid; grid-template-columns: 210px minmax(0, 1fr); gap: 28px; min-height: min(760px, 78vh); font-size: 15px; } .bt-app > nav { display: grid; align-content: start; gap: 5px; } .bt-logo { margin: 0 0 14px 10px; font-size: 25px; letter-spacing: -.02em; }
.bt-nav { display: flex; align-items: center; gap: 13px; min-height: 46px; padding: 0 14px; border: 0; border-radius: 10px; background: none; color: #e6e6ea; font: 650 16px inherit; font-family: inherit; text-align: left; cursor: pointer; } .bt-nav:hover { background: rgba(255,255,255,.08); } .bt-nav.on { color: #fe2c55; background: rgba(254,44,85,.12); } .bt-nav em { margin-left: auto; padding: 1px 8px; border-radius: 10px; background: #fe2c55; color: #fff; font: 700 12px inherit; }
.bt-mixes, .bt-trends { display: flex; flex-wrap: wrap; gap: 7px; margin: 16px 10px 0; } .bt-mixes small, .bt-trends small { width: 100%; color: #8a8a90; font-size: 12.5px; } .bt-trends b { font-size: 14px; } .bt-chip { padding: 6px 13px; border: 0; border-radius: 8px; background: rgba(255,255,255,.1); color: #fff; font: 600 13px inherit; font-family: inherit; cursor: pointer; } .bt-chip.on { background: #fff; color: #111; }
.bt-body { min-width: 0; } .bt-body > .bt-mid { display: grid; gap: 14px; justify-items: center; align-content: start; } .bt-one { display: flex; align-items: flex-end; justify-content: center; gap: 24px; width: 100%; } .bt-one .bt-phone { flex: none; margin: 0; width: auto; height: min(74vh, 780px); aspect-ratio: 9 / 16; } :host-context(html.rlc-ingame) .bt-one .bt-phone { height: 59vh; } .bt-one .bt-rail { align-items: center; align-self: stretch; justify-content: flex-end; }
.bt-phone.real { background: #000; } .bt-frame { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; background: #000; color-scheme: normal; } .bt-note { position: absolute; left: 0; right: 0; top: 0; } .bt-note:empty { display: none; } .bt-note { display: grid; gap: 10px; padding: 18px; background: rgba(8,8,12,.92); text-align: center; } .bt-note p { margin: 0; line-height: 1.45; } .bt-real, .bt-real .cl-video { position: absolute; inset: 0; width: 100%; height: 100%; max-height: none; border-radius: 0; object-fit: cover; }
.bt-phone.up { animation: bt-up .28s cubic-bezier(.2,.8,.3,1); } .bt-phone.down { animation: bt-down .28s cubic-bezier(.2,.8,.3,1); } @keyframes bt-up { from { transform: translateY(46%); opacity: .2; } } @keyframes bt-down { from { transform: translateY(-46%); opacity: .2; } }
.bt-says { width: min(100%, 470px); display: grid; gap: 4px; color: #a8a8ab; font-size: 14px; } .bt-says p { margin: 0; } .bt-prof { max-width: 980px; } .bt-prof h2 { margin: 0; font-size: 28px; } .bt-who { display: flex; gap: 26px; margin-bottom: 20px; } .bt-who p { margin: 6px 0 0; } .bt-face.big { width: 118px; height: 118px; font-size: 46px; } .bt-at { color: #a8a8ab; } .bt-nums { display: flex; flex-wrap: wrap; gap: 20px; margin: 12px 0 2px; color: #a8a8ab; } .bt-nums b { color: #fff; font-size: 18px; } .bt-acts { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; } .bt-note .bt-acts { justify-content: center; margin: 0; } .bt-back { padding: 4px 11px; border-radius: 7px; background: rgba(255,255,255,.12); font-style: normal; font-size: 13px; }
.bt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; margin-top: 18px; } .bt-tile { position: relative; aspect-ratio: 3 / 4; padding: 0; border: 0; border-radius: 6px; background: center / cover; color: #fff; overflow: hidden; cursor: pointer; font: inherit; } .bt-tile i { position: absolute; inset: 0 0 30px; display: grid; place-items: center; font-style: normal; font-size: 42px; } .bt-tile b { position: absolute; left: 9px; right: 9px; bottom: 27px; font-size: 13px; text-align: left; text-shadow: 0 1px 4px #000; } .bt-tile span { position: absolute; left: 9px; bottom: 7px; font-size: 13px; text-shadow: 0 1px 3px #000; } .bt-tile:focus-visible, .bt-tile.gp-focus { outline: 3px solid #fe2c55; }
.bt-ask { display: grid; gap: 12px; max-width: 560px; margin: 11vh auto 0; text-align: center; } .bt-ask h2 { margin: 0; font-size: 28px; } .bt-ask p { margin: 0; color: #c4c4ca; line-height: 1.5; } .bt-ask .bt-acts { justify-content: center; } .bt-mid2 { display: grid; justify-items: center; } .bt-list { display: grid; gap: 6px; align-content: start; max-height: 640px; overflow: auto; } .bt-item { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 8px 12px; border: 1px solid transparent; border-radius: 12px; background: rgba(255, 255, 255, .04); color: inherit; font: inherit; text-align: left; cursor: pointer; } .bt-item.on, .bt-item:hover { border-color: var(--rlc-gold, #e5b453); } .bt-item span b, .bt-item span small { display: block; } .bt-item small { opacity: .7; } .bt-acts { display: flex; gap: 8px; justify-content: center; margin-top: 12px; } .bt-dim { opacity: .7; } .bt-bio { display: flex; gap: 10px; } .bt-bio input { flex: 1; }`;
  ctx.ingame.addStyle(CSS);
};
