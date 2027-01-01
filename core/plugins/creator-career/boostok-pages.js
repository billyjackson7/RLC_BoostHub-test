"use strict";

/**
 * The pages of BoosTok around the feed (window; boostok-ui.js draws the feed itself): the bar with the search, the
 * accounts at the side, a profile, a clip of its own page, what is watched most, and the results of a search. They only
 * build elements; where a press leads and what it does comes from outside (o).
 *
 * Every page has an address (the browser's bar and its way back): "" For you, "following", "explore", "tag/<name>",
 * "search/<words>", "upload", "activity", "@handle", "@handle/video/<clip>".
 */
const PLACES = { "": "fy", foryou: "fy", fy: "fy", following: "follow", follow: "follow", explore: "explore", upload: "post", post: "post", activity: "inbox", inbox: "inbox", me: "me", profile: "me" };
/** what an address means: { at, handle?, vid?, tag?, q? } @param {any} page */
function route(page) {
  const s = String(page || "").replace(/^\/+|\/+$/g, "");
  const u = /^(@[^/]+)(?:\/video\/(.+))?$/.exec(s);
  if (u) return u[2] ? { at: "clip", handle: u[1].toLowerCase(), vid: u[2] } : { at: "user", handle: u[1].toLowerCase() };
  const cut = s.indexOf("/");
  const [a, rest] = cut < 0 ? [s, ""] : [s.slice(0, cut), s.slice(cut + 1)];
  if (a === "search") return { at: "search", q: rest };
  if (a === "tag" && rest) return { at: "explore", tag: rest.replace(/^#/, "").toLowerCase() };
  // (a word that is no page of the app: somebody's name)
  return Object.prototype.hasOwnProperty.call(PLACES, a) ? { at: PLACES[a] } : { at: "user", handle: "@" + a.toLowerCase() };
}
/** the address of a clip */
const clipPage = (p) => `${p.handle}/video/${p.vid != null ? p.vid : p.id}`;
/** 1234567 -> "1.2M", as the app counts */
function short(n) {
  const v = Math.max(0, Math.round(Number(n) || 0));
  const cut = (x, u) => (x >= 100 ? String(Math.floor(x)) : String(Math.floor(x * 10) / 10)) + u;
  return v >= 1e9 ? cut(v / 1e9, "B") : v >= 1e6 ? cut(v / 1e6, "M") : v >= 1e4 ? cut(v / 1e3, "K") : String(v);
}
/** a profile's clips in an order: "new" (what is pinned stands first), "top", "old" */
function inOrder(list, how) {
  const by = (p) => `${p.date || ""}`;
  if (how === "top") return list.slice().sort((a, b) => b.views - a.views);
  const old = list.map((p, i) => ({ p, i })).sort((a, b) => by(a.p).localeCompare(by(b.p)) || b.i - a.i).map((x) => x.p);
  if (how === "old") return old;
  const now = old.reverse();
  return [...now.filter((p) => p.pinned), ...now.filter((p) => !p.pinned)];
}

function activate(ctx) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const NS = "http://www.w3.org/2000/svg";
  const SIGNS = {
    heart: ["M12 20.8C9.3 19 2.4 14.4 2.4 9A5.1 5.1 0 0 1 12 6.6 5.1 5.1 0 0 1 21.6 9c0 5.4-6.9 10-9.6 11.8z", 1],
    say: ["M12 3.4c-5.3 0-9.5 3.5-9.5 8 0 2.6 1.4 4.8 3.5 6.3v3.5l3.8-2c.7.1 1.4.2 2.2.2 5.3 0 9.5-3.5 9.5-8s-4.2-8-9.5-8z", 1],
    play: ["M7.5 4.8v14.4L19 12z", 0],
    pin: ["M8.5 3h7l-1 6.2 3.5 3.3V14h-5v5.5L12 21.5l-1-2V14H6v-1.5l3.5-3.3z", 1],
    pair: ["M3.5 5h7.5v14H3.5zM13 5h7.5v14H13z", 0],
    up: ["M5.5 15l6.5-6.5 6.5 6.5", 0],
    down: ["M5.5 9l6.5 6.5L18.5 9", 0],
    roll: ["M12 3.5v11M6.5 9.5l5.5 5.5 5.5-5.5M6 20h12", 0],
    out: ["M14 4h6v6M20 4l-9 9M18 14v6H4V6h6", 0],
    tick: ["M7.2 12.4l3.2 3.2 6.4-6.8", 0],
    snd: ["M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5zM15.4 9a4.2 4.2 0 0 1 0 6M17.9 6.4a8 8 0 0 1 0 11.2", 0],
    mute: ["M4 9.5v5h3.6L12 18.6V5.4L7.6 9.5zM16 9.6l4.8 4.8M20.8 9.6L16 14.4", 0],
    note: ["M9.5 17.6V5.6l9-2v11.8M9.5 17.6a2.4 2.4 0 1 1-2.4-2.4 2.4 2.4 0 0 1 2.4 2.4zM18.5 15.4a2.4 2.4 0 1 1-2.4-2.4 2.4 2.4 0 0 1 2.4 2.4z", 0],
  };
  /** the app's own signs: the core's are thin lines, these stand on a video */
  function sign(name, size) {
    const [d, full] = SIGNS[name];
    const svg = document.createElementNS(NS, "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size || 22, height: size || 22, fill: full ? "currentColor" : "none", stroke: full ? "none" : "currentColor", "stroke-width": 2.2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, String(v));
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", d);
    svg.appendChild(p);
    return svg;
  }
  const blue = (on) => (on ? h("span", { class: "bt-tick", title: t(L("Verifiziert", "Verified")) }, sign("tick", 12)) : null);
  const hueOf = (name) => [...String(name || "?")].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 360;
  const photo = (id) => {
    const x = id == null ? null : ((ctx.game.snapshot() || {}).photoById || {})[id];
    return x ? x.src || "players/" + x.file : "";
  };
  /** a round face: the photo the game has, else the first letter on a colour of its own */
  function face(id, name, cls) {
    const src = photo(id);
    const img = src ? h("img", { src: encodeURI(src), alt: "", onerror: () => img.remove() }) : null; // (no picture there: the letter under it)
    return h("span", { class: "bt-face " + (cls || ""), style: { background: `linear-gradient(140deg, hsl(${hueOf(name)}, 46%, 44%), hsl(${(hueOf(name) + 40) % 360}, 52%, 25%))` } }, String(name || "?").slice(0, 1).toUpperCase(), img);
  }
  const ago = (n) => t(n <= 0 ? L("Heute", "Today") : n === 1 ? L("Gestern", "Yesterday") : L("Vor {n} Tagen", "{n} days ago"), { n });
  const when = (p) => p.year || p.dateText || (p.days > 13 ? t(L("Vor {n} Wochen", "{n} weeks ago"), { n: Math.floor(p.days / 7) }) : ago(p.days || 0));

  let sort = "new";
  let tab = "videos";
  /** what stands in the search field */
  const typed = { q: "", n: 0, wait: /** @type {any} */ (0) };

  /**
   * @param {{ go: (page: string) => void, run: (fn: () => any) => () => any, redraw: () => void, act: Function, message: (a: any) => void, canMessage: (a: any) => boolean,
   *   comment: (p: any) => any, duet: (p: any) => any, like: (p: any, then: () => void) => any, screen: (p: any) => any, edit: () => any, leave: (p: any) => void, swap: (page: string) => void }} o
   */
  function create(o) {
    const kit = ctx.ui.kit;
    /** @type {any} */
    let eyes = null;
    /** draws what is not there yet once it comes into sight: a page full of clips costs nothing at first */
    function onSight(el, fn) {
      if (typeof IntersectionObserver !== "function") return fn();
      if (!eyes) eyes = new IntersectionObserver((list) => list.forEach((x) => x.isIntersecting && x.target.__draw && (eyes.unobserve(x.target), x.target.__draw(), (x.target.__draw = null))), { rootMargin: "240px" });
      el.__draw = fn;
      eyes.observe(el);
    }
    const rest = () => (eyes && eyes.disconnect(), (eyes = null));

    /** one clip in a grid: a still picture of it, how often it was watched, and what is special about it */
    function tile(p, more) {
      const film = p.film && p.film.thumb;
      const el = h("button", { class: "bt-tile", "data-focus-key": `bt/t${p.key || "me"}/${p.vid != null ? p.vid : p.id}`, title: p.text, style: film ? { backgroundImage: `url("${film}")` } : null, onclick: () => o.go(clipPage(p)) },
        p.pinned || p.viral ? h("span", { class: "bt-marks" }, p.pinned ? h("em", { class: "pin" }, t(L("Angepinnt", "Pinned"))) : null, p.viral ? h("em", null, t(L("Viral", "Viral"))) : null) : null,
        more ? h("span", { class: "bt-by" }, p.handle) : null,
        h("span", { class: "bt-seen" }, sign("play", 16), h("b", null, short(p.views))));
      if (!film && ctx.boostClip) onSight(el, () => el.prepend(ctx.boostClip.clip({ ...p, still: true })));
      return el;
    }
    const grid = (list, more) => h("div", { class: "bt-grid" }, list.map((p) => tile(p, more)));
    const dim = (x) => h("p", { class: "bt-dim" }, t(x));

    // ---------------------------------------------------------------- the search

    const drop = h("div", { class: "bt-drop" });
    const field = h("input", {
      class: "bt-q", type: "text", spellcheck: "false", maxlength: 60, placeholder: t(L("Spieler und Creator suchen", "Search players and creators")), "aria-label": t(L("Suchen", "Search")), "data-focus-key": "bt/q",
      oninput: () => {
        typed.q = field.value;
        clearTimeout(typed.wait);
        typed.wait = setTimeout(look, 130);
      },
      onfocus: () => typed.q.trim() && look(),
      onkeydown: (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        e.stopPropagation();
        const q = typed.q.trim();
        if (q) (shut(), o.go(q[0] === "#" ? "tag/" + q.slice(1).trim() : "search/" + q));
      },
    });
    field.value = typed.q;
    const box = h("div", { class: "bt-find", onfocusout: () => setTimeout(() => box.isConnected && !box.contains((box.getRootNode() || {}).activeElement || null) && shut(), 160) }, ctx.icon("search", 20), field, drop);
    const shut = () => drop.replaceChildren();
    async function look() {
      const q = typed.q.trim();
      const n = ++typed.n;
      if (!q || q[0] === "#") return shut();
      const r = await ctx.invoke("search", { q, n: 7 }).catch(() => null);
      if (n !== typed.n || !box.isConnected) return; // something else was typed meanwhile
      const list = (r && r.list) || [];
      drop.replaceChildren(...(list.length ? list.map((a) => person(a, "bt/f/")) : [h("p", { class: "bt-dim" }, t(L("Niemand heisst so.", "Nobody goes by that name.")))]),
        ...(r && r.count > list.length ? [h("button", { class: "bt-more", "data-focus-key": "bt/f/all", onclick: () => (shut(), o.go("search/" + q)) }, t(L("Alle {n} Ergebnisse ansehen", "See all {n} results"), { n: r.count }))] : []));
    }
    /** an account in a list */
    const person = (a, key, big) =>
      h("button", { class: "bt-acc" + (big ? " big" : ""), "data-focus-key": key + a.key, onclick: () => (shut(), o.go(a.handle)) }, face(a.pid, a.name, big ? "mid" : "small"),
        h("span", null, h("b", null, a.handle.slice(1), blue(a.verified)), h("small", null, big ? `${a.name} · ${a.club}` : a.name)),
        big ? h("em", null, t(L("{n} Follower", "{n} followers"), { n: short(a.fans) })) : null);

    // ---------------------------------------------------------------- around the page

    const top = (v, at) =>
      h("header", { class: "bt-top" },
        h("button", { class: "bt-logo", "data-focus-key": "bt/logo", onclick: () => o.go("") }, "BoosTok"), box,
        h("div", { class: "bt-mine" },
          h("button", { class: "bt-new" + (at === "post" ? " on" : ""), "data-focus-key": "bt/n/post", onclick: () => o.go("upload") }, ctx.icon("plus", 18), h("span", null, t(L("Posten", "Post"))), v.moments.length ? h("em", null, v.moments.length) : null),
          h("button", { class: "bt-self", "data-focus-key": "bt/self", title: t(L("Dein Profil", "Your profile")), "aria-label": t(L("Dein Profil", "Your profile")), onclick: () => o.go(v.boostok.handle) }, face(v.pid, v.name, "small"))));
    /** the accounts at the side */
    function beside(v) {
      const { follows, more } = v.boostok.beside || { follows: [], more: [] };
      const part = (title, list) => (list.length ? h("div", { class: "bt-side-acc" }, h("small", null, t(title)), list.map((a) => person(a, "bt/a/"))) : null);
      return [part(L("Konten, denen du folgst", "Following accounts"), follows), part(L("Vorgeschlagen", "Suggested accounts"), more)].filter(Boolean);
    }

    // ---------------------------------------------------------------- a profile

    /** a profile in the app's classic form; a: { handle, name, club, verified, back, me, following, fans, likes, bio, posts, liked }, acts: its buttons, more: a line of its own */
    function profile(a, acts, more, nums) {
      const list = tab === "liked" ? a.liked : inOrder(a.posts, sort);
      const count = (n, l) => h("span", null, h("b", null, short(n)), " ", t(l));
      const pick = (id, label) => h("button", { class: tab === id ? "on" : "", role: "tab", "aria-selected": String(tab === id), "data-focus-key": "bt/tab/" + id, onclick: () => ((tab = id), o.redraw()) }, t(label));
      const by = (id, label) => h("button", { class: sort === id ? "on" : "", "data-focus-key": "bt/by/" + id, onclick: () => ((sort = id), o.redraw()) }, t(label));
      return h("div", { class: "bt-prof" },
        h("div", { class: "bt-who" }, face(a.pid, a.name, "big"),
          h("div", null, h("h1", null, h("span", null, a.handle.slice(1)), blue(a.verified), a.back ? h("em", { class: "bt-back" }, t(L("Folgt dir", "Follows you"))) : null), h("p", { class: "bt-name" }, a.name, a.club && a.club !== a.name ? h("small", null, ` · ${a.club}`) : null), h("div", { class: "bt-acts" }, ...acts))),
        h("div", { class: "bt-nums" }, count(a.following, L("folgt", "following")), count(a.fans, L("Follower", "followers")), count(a.likes, L("Likes", "likes")), ...(nums || []).map(([n, l]) => count(n, l))),
        h("p", { class: "bt-bio" }, a.bio), more || null,
        h("div", { class: "bt-tabs" }, h("div", { role: "tablist" }, pick("videos", L("Videos", "Videos")), pick("liked", L("Gefällt", "Liked"))), tab === "videos" && a.posts.length > 1 ? h("div", { class: "bt-by-row" }, by("new", L("Neueste", "Latest")), by("top", L("Beliebt", "Popular")), by("old", L("Älteste", "Oldest"))) : null),
        list.length ? grid(list, tab === "liked") : dim(tab === "liked" ? L("Noch nichts mit einem Herz.", "Nothing with a heart yet.") : L("Noch nichts gepostet.", "Nothing posted yet.")));
    }
    const follow = (a, key, small) => h("button", { class: "bt-follow" + (a.follow ? " on" : "") + (small ? " small" : ""), "data-focus-key": key, onclick: o.run(() => o.act("follow", { key: a.key })) }, t(a.follow ? L("Du folgst", "Following") : L("Folgen", "Follow")));
    const user = (a) => profile(a, [follow(a, "bt/fol"), o.canMessage(a) ? h("button", { class: "bt-ghost", "data-focus-key": "bt/msg", onclick: () => o.message(a) }, t(L("Nachricht", "Message"))) : null]);

    // ---------------------------------------------------------------- a clip on a page of its own

    /** @param {any} p @param {any[]} list the clips it stands between */
    function theatre(p, list, v) {
      const i = list.findIndex((x) => x.id === p.id && (x.key || "") === (p.key || ""));
      const step = (n, icon, key, label) => h("button", { class: "bt-round", disabled: !list[i + n] || i < 0 || null, "data-focus-key": key, title: t(label), "aria-label": t(label), onclick: () => o.swap(clipPage(list[i + n])) }, sign(icon, 22));
      const pinned = p.mine && v.boostok.pins.includes(p.id);
      const words = p.texts || [];
      // (only the heart and its number change: the film goes on)
      let like = /** @type {any} */ (null);
      const heart = (b) => {
        b.classList.toggle("on", !!p.liked);
        b.setAttribute("aria-pressed", String(!!p.liked));
        b.setAttribute("title", t(p.liked ? L("Gefällt dir", "Liked") : L("Gefällt mir", "Like")));
        b.querySelector("b").textContent = short(p.likes);
      };
      return h("div", { class: "bt-th" },
        h("div", { class: "bt-th-film" }, h("button", { class: "bt-round bt-th-x", "data-focus-key": "bt/th/x", title: t(L("Schliessen", "Close")), "aria-label": t(L("Schliessen", "Close")), onclick: () => o.leave(p) }, ctx.icon("close", 20)), o.screen({ ...p, plain: true }), h("div", { class: "bt-th-step" }, step(-1, "up", "bt/up", L("Vorheriges", "Previous")), step(1, "down", "bt/down", L("Nächstes", "Next")))),
        h("aside", null,
          h("div", { class: "bt-th-who" }, h("button", { class: "bt-acc", "data-focus-key": "bt/th/who", onclick: () => o.go(p.handle) }, face(p.pid, p.name, "small"), h("span", null, h("b", null, p.handle.slice(1), blue(p.verified)), h("small", null, `${p.name} · ${when(p)}`))), p.mine ? null : follow(p, "bt/follow", true)),
          h("p", { class: "bt-th-text" }, p.text, " ", ...String(p.tag || "").split(/\s+/).filter(Boolean).map((x) => h("button", { class: "bt-tag", "data-focus-key": "bt/th/" + x, onclick: () => o.go("tag/" + x.replace(/^#/, "")) }, x)), p.who ? h("b", null, " @" + p.who) : null),
          p.pinned || pinned || p.viral ? h("div", { class: "bt-marks flat" }, p.pinned || pinned ? h("em", { class: "pin" }, t(L("Angepinnt", "Pinned"))) : null, p.viral ? h("em", null, t(L("Viral", "Viral"))) : null) : null,
          h("div", { class: "bt-th-nums" },
            (like = h("button", { class: "bt-count" + (p.liked ? " on" : ""), disabled: p.mine || null, "data-focus-key": "bt/like", "data-focus-default": p.mine ? null : "", "aria-pressed": String(!!p.liked), title: t(p.liked ? L("Gefällt dir", "Liked") : L("Gefällt mir", "Like")), onclick: () => o.like(p, () => heart(like)) }, h("i", null, sign("heart", 20)), h("b", null, short(p.likes)))),
            h("span", { class: "bt-count" }, h("i", null, sign("say", 20)), h("b", null, short(p.comments))), h("span", { class: "bt-count" }, h("i", null, sign("play", 20)), h("b", null, short(p.views))),
            p.mine ? h("button", { class: "bt-ghost small", "data-focus-key": "bt/pin", "data-focus-default": "", onclick: o.run(() => o.act("pin", { id: p.id, on: !pinned })) }, sign("pin", 16), t(pinned ? L("Lösen", "Unpin") : L("Anpinnen", "Pin"))) : null,
            p.mine || p.duet || p.gone ? null : h("button", { class: "bt-ghost small", "data-focus-key": "bt/duet", onclick: o.run(() => o.duet(p)) }, sign("pair", 16), t(L("Duett", "Duet")))),
          h("div", { class: "bt-th-says" }, h("small", null, t(L("Kommentare", "Comments"))), p.said ? h("div", { class: "bt-say" }, face(v.pid, v.name, "small"), h("span", null, h("b", null, v.boostok.handle.slice(1)), h("span", null, p.said))) : null,
            words.map((y, k) => {
              const inner = [face(y.pid, String(y.name || y.who || "?").replace(/^@/, ""), "small"), h("span", null, h("b", null, String(y.name || y.who || "").replace(/^@/, "")), h("span", null, y.text || String(y)), y.likes ? h("small", null, sign("heart", 11), " ", short(y.likes)) : null)];
              return y.key ? h("button", { class: "bt-say", "data-focus-key": "bt/c/" + k, onclick: () => o.go(y.name) }, inner) : h("div", { class: "bt-say" }, inner);
            }), words.length || p.said ? null : dim(L("Noch keine Kommentare.", "No comments yet."))),
          p.mine || p.said || p.gone ? null : h("button", { class: "bt-write", "data-focus-key": "bt/say", onclick: o.run(() => o.comment(p)) }, t(L("Kommentar hinzufügen …", "Add a comment …")))));
    }

    // ---------------------------------------------------------------- explore, and the results of a search

    function explore(r, trend) {
      const chips = [...new Set([...trend, ...(r.tags || [])])];
      const chip = (label, tag, on) => h("button", { class: "bt-chip" + (on ? " on" : ""), "data-focus-key": "bt/e/" + tag, onclick: () => o.go(tag ? "tag/" + tag.slice(1) : "explore") }, label);
      return h("div", { class: "bt-wide" }, h("h1", null, r.tag || t(L("Entdecken", "Explore"))), h("div", { class: "bt-chips" }, chip(t(L("Alles", "Everything")), "", !r.tag), chips.map((x) => chip(x, x, r.tag === x))),
        r.list.length ? grid(r.list, true) : dim(L("Mit diesem Hashtag gibt es gerade nichts.", "There is nothing with this hashtag right now.")));
    }
    const results = (r, q) => h("div", { class: "bt-wide" }, h("h1", null, q ? t(L("Ergebnisse für «{q}»", "Results for \"{q}\""), { q }) : t(L("Vorgeschlagen", "Suggested accounts"))), r.list.length ? h("div", { class: "bt-hits" }, r.list.map((a) => person(a, "bt/r/", true))) : dim(L("Niemand heisst so.", "Nobody goes by that name.")));

    return { top, beside, profile, user, theatre, explore, results, grid, rest, shut, follow };
  }

  ctx.boostPages = { create, sign, face, blue, ago, when, short, route, clipPage, inOrder, 
    /** which of a profile's two tabs is open; with a value: that one now */
    tab: (x) => (x ? (tab = x) : tab), clear: () => ((typed.q = ""), (tab = "videos"), (sort = "new")) };
}
module.exports = activate;
module.exports.route = route;
module.exports.inOrder = inOrder;
module.exports.short = short;
module.exports.clipPage = clipPage;
