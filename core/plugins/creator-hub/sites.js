"use strict";

/**
 * YouTube and Twitch as the sites people know (window): the bar on the left, the start page, somebody else's video or
 * stream. Only in the browser (ui.js: mount); the user's own channel, upload, stream and numbers are the pages of ui.js.
 * o: { nav(), view(), invoke, artwork, face, compact, ago, clock, live(), nameColor }
 */
function create(ctx, o) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const kit = ctx.ui.kit;
  let world = null;
  const load = async () => {
    const w = await o.invoke("world").catch(() => null);
    return (world = w && w.ok ? w : null);
  };
  const ago = (n) => t(n <= 0 ? L("Heute", "Today") : n === 1 ? L("Gestern", "Yesterday") : L("Vor {n} Tagen", "{n} days ago"), { n });
  const face = (by, cls) => (by.kind === "league" ? h("span", { class: "sv-face lg " + (cls || "") }, "RL") : by.kind === "star" ? h("span", { class: "sv-face st " + (cls || "") }, by.name.slice(0, 1)) : h("span", { class: "sv-face " + (cls || "") }, o.face(by, "sv-in")));
  const act = async (q, after) => {
    const r = await o.invoke("world.do", q).catch(() => null);
    if (!r || !r.ok) return void ctx.ui.toast((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")), "error");
    if (r.text) ctx.ui.toast(r.text, "success");
    await load();
    after();
  };
  const go = (page, params) => o.nav().open(page, params || {});

  // ------------------------------------------------------------------ the bar on the left

  const RAIL = {
    youtube: [
      { id: "", icon: "home", title: L("Startseite", "Home") },
      { id: "subs", icon: "news", title: L("Abos", "Subscriptions") },
      { id: "ranking", icon: "chart", title: L("Kanäle", "Channels") },
      null,
      { id: "me", icon: "user", title: L("Dein Kanal", "Your channel") },
      { id: "upload", icon: "plus", title: L("Video hochladen", "Upload video") },
      { id: "pr", icon: "briefcase", title: L("Social-Media-Manager", "Social media manager") },
    ],
    twitch: [
      { id: "", icon: "home", title: L("Entdecken", "Browse") },
      { id: "subs", icon: "heart", title: L("Folge ich", "Following") },
      { id: "ranking", icon: "chart", title: L("Kanäle", "Channels") },
      null,
      { id: "me", icon: "user", title: L("Dein Kanal", "Your channel") },
      { id: "golive", icon: "pulse", title: L("Stream starten", "Start stream") },
    ],
  };
  /** the site around a page: { root, body, mark(page) } */
  function frame(id) {
    const rail = h("nav", { class: "sv-rail", "aria-label": id === "youtube" ? "YouTube" : "Twitch" });
    const body = h("div", { class: "sv-body" });
    const root = h("div", { class: "sv sv-" + id }, rail, body);
    return {
      root,
      body,
      mark(page) {
        const at = page === "watch" || page === "video" || page === "stream" || page === "collab" ? "" : page;
        const live = id === "twitch" && o.live();
        const rows = RAIL[id].map((x) => {
          if (!x) return h("i", { class: "sv-line" });
          const on = x.id === at || (x.id === "golive" && page === "stream");
          const title = x.id === "golive" && live ? L("Zu deinem Stream", "To your stream") : x.title;
          return h("button", { class: "sv-nav" + (on ? " on" : ""), "data-focus-key": `sv/${id}/${x.id || "home"}`, onclick: () => (x.id === "golive" && live ? go("stream") : go(x.id === "me" ? "me" : x.id)) }, ctx.icon(x.icon, 22), h("span", null, t(title)));
        });
        const mine = world ? (id === "youtube" ? world.videos : world.live) : [];
        const seen = new Set();
        const list = mine.filter((x) => (x.follow || id === "twitch") && !seen.has(x.by.kind + x.by.id) && seen.add(x.by.kind + x.by.id)).sort((a, b) => Number(b.follow) - Number(a.follow)).slice(0, 7);
        ctx.dom.keepFocus(rail, () =>
          rail.replaceChildren(
            h("b", { class: "sv-brand" }, h("i", null), id === "youtube" ? "YouTube" : "Twitch"),
            ...rows,
            list.length ? h("small", { class: "sv-cap" }, t(id === "youtube" ? L("Deine Abos", "Your subscriptions") : L("Jetzt live", "Live now"))) : "",
            ...list.map((x) => h("button", { class: "sv-who", "data-focus-key": `sv/${id}/w/${x.id}`, onclick: () => go("watch", { id: x.id, name: x.by.handle }) }, face(x.by, "sm"), h("span", null, x.by.name), id === "twitch" ? h("em", null, o.compact(x.viewers)) : null))
          )
        );
      },
    };
  }

  // ------------------------------------------------------------------ pictures

  const thumb = (x) => h("div", { class: "sv-pic" }, o.artwork(x.cover, x.title), h("span", { class: "sv-time" }, o.clock(x.secs)));
  const screen = (x, big) =>
    h("div", { class: "sv-pic sv-scr" + (big ? " big" : "") }, ctx.ui.picture(`socials/rlcsarena${1 + (String(x.id).length % 3)}.jpg`), face(x.by, "xl"), h("span", { class: "sv-live" }, "LIVE"), h("span", { class: "sv-eyes" }, t(L("{n} Zuschauer", "{n} viewers"), { n: o.compact(x.viewers) })));
  const videoTile = (x) =>
    h("button", { class: "sv-vid", "data-focus-key": "sv/v/" + x.id, onclick: () => go("watch", { id: x.id }) }, thumb(x),
      h("span", { class: "sv-meta" }, face(x.by), h("span", null, h("b", null, x.title), h("small", null, x.by.name), h("small", null, t(L("{n} Aufrufe", "{n} views"), { n: o.compact(x.views) }), " · ", ago(x.age)))));
  const liveTile = (x) =>
    h("button", { class: "sv-vid", "data-focus-key": "sv/l/" + x.id, onclick: () => go("watch", { id: x.id, name: x.by.handle }) }, screen(x),
      h("span", { class: "sv-meta" }, face(x.by), h("span", null, h("b", null, x.title), h("small", null, x.by.name), h("span", { class: "sv-tag" }, x.rl ? "Rocket League" : "Just Chatting"))));
  const none = (x) => kit.empty({ size: "inline", text: x });

  // ------------------------------------------------------------------ the pages

  let chip = "all";
  const CHIPS = [["all", L("Alle", "All")], ["league", "RLCS"], ["player", L("Pros", "Pros")], ["creator", "Creator"], ["me", L("Über dich", "About you")]];
  async function home(body, params, n, api, site, only) {
    const v = o.view();
    if (!(await load()) || !body.isConnected) return void (body.isConnected && body.append(none(L("Gerade nicht verfügbar.", "Not available right now."))));
    if (site.mark) site.mark(only ? "subs" : "");
    if (site.id === "twitch") {
      const list = world.live.filter((x) => !only || x.follow);
      if (!list.length) return void body.append(none(only ? L("Von deinen Kanälen ist gerade niemand live.", "None of the channels you follow is live.") : L("Gerade ist niemand live.", "Nobody is live right now.")));
      const top = only ? null : list[0];
      body.append(
        ...(top ? [h("button", { class: "sv-hero", "data-focus-key": "sv/hero", "data-focus-default": "", onclick: () => go("watch", { id: top.id, name: top.by.handle }) }, screen(top, true), h("span", { class: "sv-herot" }, h("b", null, top.by.name), h("span", null, top.title), h("small", null, t(L("{n} Zuschauer", "{n} viewers"), { n: o.compact(top.viewers) })), h("i", null, t(L("Zuschauen", "Watch")))))] : []),
        h("h3", { class: "sv-h" }, t(only ? L("Deine Kanäle", "Your channels") : L("Kanäle, die dir gefallen könnten", "Channels you might like"))),
        h("div", { class: "sv-grid" }, list.slice(top ? 1 : 0).map(liveTile)));
      return;
    }
    const mine = ((v && v.youtube.list) || []).slice(0, 2);
    const list = world.videos.filter((x) => (only ? x.follow : chip === "all" || (chip === "me" ? x.mine : x.by.kind === chip || (chip === "creator" && x.by.kind === "star"))));
    const draw = () => (body.replaceChildren(), home(body, params, n, api, site, only));
    if (!only) body.append(h("div", { class: "sv-chips" }, CHIPS.map(([id, title]) => h("button", { class: chip === id ? "on" : "", "data-focus-key": "sv/chip/" + id, onclick: () => ((chip = id), draw()) }, t(title)))));
    if (!only && chip === "all" && mine.length) body.append(h("h3", { class: "sv-h" }, t(L("Von dir", "From you"))), h("div", { class: "sv-grid" }, mine.map((x) => o.ownTile(v, x))), h("h3", { class: "sv-h" }, t(L("Für dich", "For you"))));
    body.append(list.length ? h("div", { class: "sv-grid" }, list.map(videoTile)) : none(only ? L("Noch keine neuen Videos. Abonniere Kanäle, dann stehen sie hier.", "No new videos yet. Subscribe to channels and they show up here.") : L("Hier ist noch nichts.", "Nothing here yet.")));
  }

  /** somebody else's video or stream */
  async function watch(body, params, n, api, site) {
    if (!world || !(world[site.id === "twitch" ? "live" : "videos"] || []).some((x) => x.id === params.id)) await load();
    const tw = site.id === "twitch";
    let stop = null;
    // a stream with a match to see (plugin "stream-watch"): its player stays while the page around it is drawn again
    let live = null;
    let lines = null;
    const put = (/** @type {any[]} */ ...nodes) => {
      if (!lines) return;
      lines.append(...nodes);
      while (lines.childNodes.length > 60) lines.firstChild.remove();
      lines.scrollTop = lines.scrollHeight;
    };
    // the chat's speed (speed.js), here for somebody else's stream: held back at 1 and 2, filled up at 4 and 5
    const SPEED = ctx.creatorHubSpeed || (typeof require === "function" ? require("./speed") : null);
    const EVERY = 2600;
    const gate = SPEED.createGate();
    const speed = o.speed || (() => SPEED.NORMAL); // (who says nothing of a speed gets the chat as it always was)
    const still = o.still ? o.still((/** @type {any} */ l) => l.node()) : { el: null, add: () => {} };
    /** a line of the crowd: { node, kind } */
    const come = (/** @type {any} */ l) => {
      if (speed() >= SPEED.NORMAL) return put(l.node());
      gate.offer(l, Date.now());
      turn();
    };
    const turn = () => {
      if (speed() >= SPEED.NORMAL) return;
      for (let l = gate.next(speed(), Date.now()); l; l = gate.next(speed(), Date.now())) put(l.node());
    };
    const drip = SPEED.createDrip((/** @type {any[]} */ list) => (lines && lines.isConnected ? put(...list.map((l) => l.node())) : drip.stop()), EVERY);
    /** what a press may change: { bar, write, own, talk: how much of the talk is there }; the picture, the stream and the chat stay */
    let parts = /** @type {any} */ (null);
    const draw = () => {
      if (!body.isConnected) return;
      const all = world ? (tw ? world.live : world.videos) : [];
      const x = all.find((y) => y.id === params.id);
      if (!x && stop) clearInterval(stop), (stop = null);
      if (!x) parts = null;
      if (!x && live) live.close(), (live = null);
      if (!x) return void body.replaceChildren(none(tw ? L("Dieser Stream ist vorbei.", "This stream is over.") : L("Dieses Video gibt es nicht mehr.", "This video is gone.")));
      const q = (a, more) => (parts && (parts.sent = a === "say"), act)({ act: a, site: tw ? "tw" : "yt", id: x.id, ...more }, draw);
      const done = tw ? !!x.full : !!x.said;
      const input = h("input", { class: "sv-in", maxlength: 140, disabled: done || null, placeholder: t(done ? L("Du hast geschrieben", "You have written") : tw ? L("Nachricht senden", "Send a message") : L("Kommentar hinzufügen", "Add a comment")), "data-focus-key": "sv/say" });
      input.addEventListener("keydown", (/** @type {any} */ e) => {
        if (e.key !== "Enter" || e.isComposing) return;
        e.preventDefault();
        e.stopPropagation();
        if (input.value.trim()) q("say", { text: input.value });
      });
      const send = h("button", { class: "sv-btn", "data-focus-key": "sv/send", disabled: done || null, onclick: () => q("say", { text: input.value.trim() || "GG" }) }, t(L("Senden", "Send")));
      const bar = h("div", { class: "sv-under" }, face(x.by), h("span", { class: "sv-name" }, h("b", null, x.by.name), h("small", null, t(tw ? L("{n} Follower", "{n} followers") : L("{n} Abonnenten", "{n} subscribers"), { n: o.compact(x.by.size) }))),
        h("button", { class: "sv-btn main" + (x.follow ? " on" : ""), "data-focus-key": "sv/follow", "data-focus-default": "", onclick: () => q("follow") }, t(tw ? (x.follow ? L("Folgst du", "Following") : L("Folgen", "Follow")) : x.follow ? L("Abonniert", "Subscribed") : L("Abonnieren", "Subscribe"))),
        tw && x.duo ? h("button", { class: "sv-btn" + (x.duo.state === "yes" ? " on" : ""), "data-focus-key": "sv/duo", disabled: x.duo.state !== "ask" || null, onclick: () => q("duo") }, t(x.duo.state === "yes" ? L("Ihr streamt zusammen", "You stream together") : x.duo.state === "no" ? L("Gerade keine Zeit", "No time right now") : L("Zusammen streamen?", "Stream together?"))) : null,
        h("i", { class: "sv-sp" }),
        tw ? h("span", { class: "sv-cnt" }, t(L("{n} Zuschauer", "{n} viewers"), { n: o.compact(x.viewers) })) : h("button", { class: "sv-btn" + (x.liked ? " on" : ""), "data-focus-key": "sv/like", onclick: () => q("like") }, "👍 ", o.compact(x.views * 0.045 + (x.liked ? 1 : 0))));
      const names = ["boostgoblin", "saltyfennec", "padpath", "lena_gg", "whiffmaster", "zerosecond", "nora.rl", "calc_king", "demo.daddy", "octane.only"];
      const write = h("div", { class: "sv-say" }, input, send);
      const handle = () => (o.view() || { me: {} }).me.handle || "you";
      const own = () => (x.said ? h("div", { class: "sv-c me" }, h("span", { class: "sv-face" }, "★"), h("span", null, h("b", null, "@" + handle()), h("p", null, x.said))) : h("i", { hidden: true }));
      const wrote = (/** @type {any} */ m) => h("p", { class: m.who }, h("b", m.who === "chat" ? { style: { color: o.nameColor(m.name) } } : null, m.who === "me" ? handle() : m.name), m.who === "host" ? h("i", { class: "sv-host" }, t(L("Streamer", "Streamer"))) : null, ": ", m.text);
      const watcher = tw && x.watch ? ctx.plugins.get("stream-watch") : null;
      // a like, a follow, something written: only the buttons and what was written change
      if (parts && !(watcher && !live)) {
        // (what stands in the field and was not sent stays in it)
        const typed = parts.write.querySelector("input");
        if (typed && !parts.sent) input.value = typed.value;
        ctx.dom.keepFocus(body, () => {
          parts.bar.replaceWith(bar);
          parts.write.replaceWith(write);
          if (!tw) parts.own.replaceWith((parts.own = own()));
        });
        const said = (x.talk || []).slice(parts.talk);
        for (const m of said) put(wrote(m));
        if (speed() > SPEED.NORMAL) still.add(said.map((/** @type {any} */ m) => ({ to: "you", node: () => wrote(m) })));
        Object.assign(parts, { bar, write, talk: (x.talk || []).length });
        return;
      }
      if (stop) clearInterval(stop), (stop = null);
      parts = { bar, write, own: own(), talk: (x.talk || []).length };
      const seed = [...String(x.id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
      if (tw) {
        lines = h("div", { class: "sv-lines" });
        const written = (/** @type {any} */ l) => h("p", null, h("b", { style: { color: o.nameColor(l.name) } }, l.name), ": ", ctx.ui.emotes ? ctx.ui.emotes.line(l.text) : l.text);
        const say = (/** @type {number} */ i) => {
          const who = names[(seed + i * 7) % names.length];
          return h("p", null, h("b", { style: { color: o.nameColor(who) } }, who), ": ", world.chat[(seed + i * 5) % world.chat.length]);
        };
        for (let i = 0; i < 12; i++) lines.append(say(i));
        for (const m of x.talk || []) lines.append(wrote(m));
        let i = 12;
        stop = setInterval(() => {
          if (!lines.isConnected || !lines.getClientRects().length) return lines.isConnected ? undefined : clearInterval(stop);
          const k = i++;
          come({ kind: "chat", node: () => say(k) });
          turn();
          if (speed() > SPEED.NORMAL)
            void o.invoke("tw.flow", { name: x.by.name, viewers: x.viewers, ms: EVERY }).then((/** @type {any} */ r) => drip.add(((r && r.lines) || []).map((/** @type {any} */ l) => ({ node: () => written(l) })))).catch(() => {});
          else drip.stop();
        }, EVERY);
        if (watcher && !live)
          live = watcher.open({
            id: x.id, name: x.by.name, auto: !!params.on, preview: () => screen(x, true), go: (/** @type {string} */ id) => go("watch", { id, name: (all.find((y) => y.id === id) || x).by.handle, on: true }),
            say: (/** @type {any[]} */ list) => {
              for (const l of list) {
                const who = l.name || names[Math.floor(Math.random() * names.length)];
                come({ kind: l.kind || "goal", node: () => written({ name: who, text: l.text }) });
              }
            },
          });
        ctx.dom.keepFocus(body, () => body.replaceChildren(h("div", { class: "sv-watch tw" }, h("div", null, live ? live.el : screen(x, true), h("h2", null, x.title), bar, live ? live.panel : null), h("aside", null, h("b", { class: "sv-chath" }, t(L("Stream-Chat", "Stream chat"))), still.el, lines, write))));
        lines.scrollTop = lines.scrollHeight;
      } else {
        const more = all.filter((y) => y !== x).slice(0, 8);
        const said = Array.from({ length: 5 }, (_, i) => h("div", { class: "sv-c" }, h("span", { class: "sv-face" }, names[(seed + i * 3) % names.length][0].toUpperCase()), h("span", null, h("b", null, "@" + names[(seed + i * 3) % names.length]), h("p", null, world.talk[(seed + i) % world.talk.length]))));
        ctx.dom.keepFocus(body, () => body.replaceChildren(h("div", { class: "sv-watch" },
          h("div", null, thumb(x), h("h2", null, x.title), h("small", { class: "sv-sub" }, t(L("{n} Aufrufe", "{n} views"), { n: o.compact(x.views) }), " · ", ago(x.age)), bar, h("h3", { class: "sv-h" }, t(L("Kommentare", "Comments"))), write, parts.own, ...said),
          h("aside", null, more.map((y) => h("button", { class: "sv-next", "data-focus-key": "sv/n/" + y.id, onclick: () => go("watch", { id: y.id }) }, thumb(y), h("span", null, h("b", null, y.title), h("small", null, y.by.name), h("small", null, o.compact(y.views), " · ", ago(y.age)))))))));
      }
    };
    if (site.mark) site.mark("watch");
    draw();
    return () => {
      if (stop) clearInterval(stop);
      if (live) live.close();
    };
  }

  return { frame, home, watch, load, CSS };
}

const CSS = `
.sv { display: grid; grid-template-columns: 232px minmax(0, 1fr); gap: 26px; min-height: 100%; }
.sv-rail { position: sticky; top: 0; align-self: start; display: flex; flex-direction: column; gap: 2px; }
.sv-brand { display: flex; align-items: center; gap: 9px; padding: 4px 12px 16px; font-size: 21px; font-weight: 700; color: #fff; letter-spacing: -.3px; }
.sv-youtube .sv-brand i { width: 31px; height: 22px; border-radius: 6px; background: #ff0033; display: grid; place-items: center; } .sv-youtube .sv-brand i::before { content: ""; border-left: 9px solid #fff; border-top: 5.5px solid transparent; border-bottom: 5.5px solid transparent; margin-left: 2px; }
.sv-twitch .sv-brand i { width: 24px; height: 24px; border-radius: 5px 5px 5px 1px; background: #9146ff; display: grid; place-items: center; } .sv-twitch .sv-brand i::before { content: ""; width: 8px; height: 8px; border-left: 3px solid #fff; border-right: 3px solid #fff; }
.sv-nav, .sv-who { display: flex; align-items: center; gap: 14px; min-height: 42px; padding: 0 12px; border: 0; border-radius: 10px; background: transparent; color: #f1f1f1; font: inherit; font-size: 15.5px; text-align: left; cursor: pointer; }
.sv-nav:hover, .sv-who:hover { background: rgba(255, 255, 255, .09); } .sv-nav.on { background: rgba(255, 255, 255, .13); font-weight: 650; } .sv-twitch .sv-nav.on { background: rgba(145, 70, 255, .28); }
.sv-who span:not(.sv-face) { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .sv-who em { font-style: normal; font-size: 13px; color: #adadb8; } .sv-who em::before { content: ""; display: inline-block; width: 7px; height: 7px; margin-right: 5px; border-radius: 50%; background: #eb0400; }
.sv-line { height: 1px; margin: 10px 4px; background: rgba(255, 255, 255, .13); } .sv-cap { padding: 16px 12px 6px; color: #aaa; font-size: 13px; }
.sv-body { min-width: 0; }
.sv-chips { display: flex; gap: 10px; margin-bottom: 20px; } .sv-chips button { height: 34px; padding: 0 14px; border: 0; border-radius: 9px; background: rgba(255, 255, 255, .1); color: #f1f1f1; font: inherit; font-size: 14.5px; cursor: pointer; } .sv-chips button.on { background: #f1f1f1; color: #0f0f0f !important; }
.sv-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 26px 18px; } .sv-h { margin: 4px 0 14px; font-size: 19px; font-weight: 650; color: #fff; } .sv-grid + .sv-h, .sv-hero + .sv-h { margin-top: 28px; }
.sv-vid, .sv-next, .sv-hero { display: block; min-width: 0; padding: 0; border: 0; border-radius: 12px; background: transparent; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.sv-vid { content-visibility: auto; contain-intrinsic-size: auto 270px; }
.sv-pic { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #222; container-type: inline-size; } .sv-twitch .sv-pic { border-radius: 5px; } .sv-pic > .shb-art, .sv-pic > img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.sv-vid:hover .sv-pic { filter: brightness(1.12); } .sv-twitch .sv-vid:hover .sv-pic { box-shadow: -4px 4px 0 #9146ff; }
.sv-time { position: absolute; right: 7px; bottom: 7px; padding: 1px 6px; border-radius: 5px; background: rgba(0, 0, 0, .82); color: #fff; font-size: 13px; font-weight: 600; }
.sv-meta { display: flex; gap: 12px; margin-top: 11px; } .sv-meta > span:last-child { min-width: 0; display: grid; gap: 2px; } .sv-meta b, .sv-next b { font-size: 16px; font-weight: 620; line-height: 1.32; color: #f1f1f1; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } .sv small { color: #aaa; font-size: 14px; }
.sv-face { flex: none; display: grid; place-items: center; width: 38px; height: 38px; border-radius: 50%; overflow: hidden; background: #3a3f4b; color: #fff; font-size: 15px; font-weight: 700; } .sv-face.lg { background: linear-gradient(135deg, #0b63ce, #f0792b); font-size: 13px; } .sv-face.st { background: linear-gradient(135deg, #ff4f81, #7b3cff); } .sv-face.sm { width: 28px; height: 28px; font-size: 12px; } .sv-face.xl { width: 96px; height: 96px; font-size: 38px; }
.sv-face .sv-in { width: 100% !important; height: 100% !important; border-radius: 50%; } .sv-face .sv-in > *, .sv-face img { width: 100%; height: 100%; object-fit: cover; } .sv-face .shb-initials, .sv-face .shb-face-in:not(img) { display: grid !important; place-items: center; font-size: inherit !important; }
.sv-tag { justify-self: start; margin-top: 4px; padding: 2px 9px; border-radius: 10px; background: #2f2f35; color: #adadb8; font-size: 12.5px; }
.sv-scr { display: grid; place-items: center; } .sv-scr > img { opacity: .42; } .sv-scr > .sv-face { position: relative; border: 3px solid rgba(255, 255, 255, .8); } .sv-live { position: absolute; left: 9px; top: 9px; padding: 1px 7px; border-radius: 4px; background: #eb0400; color: #fff; font-size: 13px; font-weight: 700; } .sv-eyes { position: absolute; left: 9px; bottom: 9px; padding: 1px 7px; border-radius: 4px; background: rgba(0, 0, 0, .68); color: #fff; font-size: 13px; }
.sv-hero { display: grid; grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr); width: 100%; border-radius: 8px; overflow: hidden; background: #18181b; } .sv-hero .sv-pic { border-radius: 0; } .sv-herot { display: flex; flex-direction: column; gap: 9px; padding: 24px; } .sv-herot b { font-size: 22px; color: #bf94ff; } .sv-herot > span { font-size: 18px; } .sv-herot i { margin-top: auto; align-self: start; padding: 8px 18px; border-radius: 6px; background: #9146ff; color: #fff; font-style: normal; font-weight: 650; }
.sv-watch { display: grid; grid-template-columns: minmax(0, 2.1fr) minmax(270px, 1fr); gap: 24px; } .sv-watch h2 { margin: 14px 0 4px; font-size: 22px; font-weight: 680; color: #fff; }
.sv-under { display: flex; align-items: center; gap: 12px; margin: 14px 0 22px; } .sv-name { display: grid; margin-right: 8px; } .sv-sp { flex: 1; } .sv-cnt { color: #ff8280; font-weight: 600; }
.sv-btn { height: 38px; padding: 0 18px; border: 0; border-radius: 19px; background: rgba(255, 255, 255, .12); color: #f1f1f1; font: inherit; font-size: 15px; font-weight: 600; cursor: pointer; } .sv-btn.main { background: #f1f1f1; color: #0f0f0f !important; } .sv-twitch .sv-btn { border-radius: 6px; } .sv-twitch .sv-btn.main { background: #9146ff; color: #fff !important; } .sv-btn.main.on, .sv-twitch .sv-btn.main.on { background: rgba(255, 255, 255, .12); color: #f1f1f1 !important; } .sv-btn.on { color: #6eb1ff; } .sv-btn:disabled { opacity: .45; }
.sv-say { display: flex; gap: 10px; margin: 0 0 18px; } .sv-in { flex: 1; min-width: 0; height: 38px; padding: 0 12px; border: 1px solid rgba(255, 255, 255, .18); border-radius: 8px; background: #121212; color: #fff; font: inherit; font-size: 15px; }
.sv-c { display: flex; gap: 12px; margin-bottom: 16px; } .sv-c b { font-size: 14px; color: #ddd; } .sv-c p { margin: 2px 0 0; } .sv-c.me b { color: #6eb1ff; }
.sv-next { display: grid; grid-template-columns: 150px minmax(0, 1fr); gap: 10px; width: 100%; margin-bottom: 12px; } .sv-next .sv-pic { border-radius: 8px; } .sv-next b { font-size: 14.5px; } .sv-next small { display: block; font-size: 13px; }
.sv-watch.tw aside { display: flex; flex-direction: column; height: min(66vh, 620px); padding: 12px; border: 1px solid rgba(255, 255, 255, .09); background: #18181b; } .sv-chath { padding-bottom: 10px; text-align: center; border-bottom: 1px solid rgba(255, 255, 255, .09); } .sv-lines { flex: 1; min-height: 0; overflow: auto; padding: 8px 0; scrollbar-width: thin; } .sv-lines p.me { background: rgba(145, 70, 255, .16); border-radius: 6px; padding: 3px 8px; } .sv-lines p.host { background: rgba(255, 198, 92, .13); border-radius: 6px; padding: 5px 8px; font-weight: 600; } .sv-host { margin-left: 6px; padding: 1px 6px; border-radius: 4px; background: #9146ff; color: #fff; font-style: normal; font-size: 11px; font-weight: 700; } .sv-lines p { margin: 0 0 7px; font-size: 14.5px; line-height: 1.4; } .sv-watch.tw .sv-say { margin: 8px 0 0; }
@media (max-width: 1250px) { .sv { grid-template-columns: 56px minmax(0, 1fr); gap: 14px; } .sv-nav span, .sv-who span:not(.sv-face), .sv-who em, .sv-cap { display: none; } .sv-brand { font-size: 0; padding: 4px 10px 12px; } .sv-who { padding: 0 8px; } }
`;

module.exports = { create, CSS };
if (typeof ctx === "object" && ctx) ctx.hubSites = module.exports; // for ui.js, in the window
