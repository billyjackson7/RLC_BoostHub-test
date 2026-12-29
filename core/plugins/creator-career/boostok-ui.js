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
    const v = await ctx.invoke("view");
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
  /** a post as the phone shows it */
  const screen = (p) =>
    h("div", { class: "bt-phone k-" + p.kind },
      ctx.boostClip ? ctx.boostClip.clip(p) : null,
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
    await act("post", { platform: "tiktok", moments: [m.id], tag, who: pid }, L("Ist online", "It is online"));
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

  // ------------------------------------------------------------------ the classic menu

  let part = "feed";
  let at = null;
  let scene = null;
  let turned = 0;
  function classic(el) {
    const kit = ctx.ui.kit;
    const root = h("div", { class: "bt-old" });
    el.append(root);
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
    async function draw() {
      const v = await load().catch(() => null);
      if (!root.isConnected) return;
      if (!v) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin.") }));
      const b = v.boostok;
      const head = kit.pills({ key: "bt/part", value: part, items: [{ id: "feed", title: L("Für dich", "For you") }, { id: "post", title: L("Posten", "Post") }, { id: "me", title: L("Dein Profil", "Your profile") }], onSelect: (id) => ((part = id), draw()) });
      let body;
      if (part === "post") {
        const m = v.moments.find((x) => x.id === scene) || v.moments[0];
        body = !m ? kit.card({ title: L("Szenen aus deinen Matches", "Scenes of your matches"), body: h("p", null, t(NOSCENE)) }) : h("div", { class: "bt-stage" },
          h("div", { class: "bt-list" }, h("b", { class: "bt-cap2" }, t(L("Szenen aus deinen Matches", "Scenes of your matches"))), v.moments.slice(0, 12).map((x) => h("button", { class: "bt-item" + (x === m ? " on" : ""), "data-focus-key": "bt/m" + x.id, onclick: () => ((scene = x.id), draw()) }, h("span", { class: "bt-face" }, "★".repeat(1)), h("span", null, h("b", null, x.title), h("small", null, [x.event, x.dateText].filter(Boolean).join(" · ")))))),
          h("div", { class: "bt-mid" }, screen({ id: "m" + m.id, kind: m.kind, pid: ((ctx.game.snapshot() || {}).career || {}).userPlayerId, name: b.handle.slice(1), handle: b.handle, text: m.title, tag: b.trend.join(" "), likes: 0, comments: 0, views: 0, mine: true })),
          h("div", { class: "bt-why" }, h("b", { class: "bt-cap2" }, t(L("So weit kommt er", "How far it gets"))), ...factors(v, m).map((x) => h("p", { class: x.tone }, t(x.text))), h("p", { class: "dim" }, t(L("Diese Woche im Trend: {tags}", "On trend this week: {tags}"), { tags: b.trend.join(" ") })), kit.button(L("Posten", "Post"), { kind: "primary", key: "bt/post", onClick: run(() => post(v, m)) })));
      } else if (part === "me") {
        const input = h("input", { class: "rlc-input", maxlength: 120, value: b.bio, placeholder: t(BIO), "data-focus-key": "bt/bio" });
        const mine = v.posts.filter((p) => p.platform === "tiktok");
        body = [
          kit.card({ title: b.handle, chip: t(L("{n} Follower", "{n} followers"), { n: nice(b.followers) }), body: [h("div", { class: "bt-bio" }, input, kit.button(L("Speichern", "Save"), { small: true, key: "bt/save", onClick: run(() => act("bio", { text: input.value }, L("Gespeichert", "Saved"))) })), h("p", { class: "bt-dim" }, t(L("{n} folgen dir zurück: Deine Clips kommen {p} % weiter.", "{n} follow you back: your clips get {p}% further."), { n: b.mutual, p: b.push }))] }),
          kit.card({ title: L("Deine Clips", "Your clips"), body: mine.length ? mine.map((p) => kit.row({ title: p.title, text: [p.dateText, p.tag, p.who ? "@" + p.who : null].filter(Boolean).join(" · "), right: nice(p.views), key: "bt/p" + p.id })) : h("p", { class: "bt-dim" }, t(L("Noch nichts gepostet.", "Nothing posted yet."))) }),
        ];
      } else {
        const i = Math.max(0, b.feed.findIndex((x) => x.id === at));
        const p = b.feed[i];
        const step = (n) => {
          const next = b.feed[i + n];
          if (next) (at = next.id), draw();
        };
        const doing = (key, icon, label, n, fn, on) => h("button", { class: "bt-do" + (on ? " on" : ""), "data-focus-key": "bt/" + key, onclick: run(fn) }, h("i", null, icon), h("small", null, n == null ? t(label) : nice(n)));
        body = !p ? kit.empty({ size: "inline", text: NONE }) : h("div", { class: "bt-stage", onwheel: (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 20 && Date.now() - turned > 450) (turned = Date.now()), step(e.deltaY > 0 ? 1 : -1); } },
          h("div", { class: "bt-list" }, h("b", { class: "bt-cap2" }, t(L("Heute in der Szene", "Today in the scene"))), b.feed.slice(0, 9).map((x) => h("button", { class: "bt-item" + (x === p ? " on" : ""), "data-focus-key": "bt/f" + x.id, onclick: () => ((at = x.id), draw()) }, face(x.pid, x.name), h("span", null, h("b", null, x.name), h("small", null, x.text))))),
          h("div", { class: "bt-mid" }, screen({ ...p, mine: true }), h("p", { class: "bt-dim" }, t(L("{n} Aufrufe", "{n} views"), { n: nice(p.views) }), " · ", ago(p.days)), p.said ? h("p", { class: "bt-dim" }, "» " + p.said) : null),
          h("div", { class: "bt-rail" },
            doing("follow", p.follow ? "✓" : "+", p.follow ? L("Du folgst", "Following") : L("Folgen", "Follow"), null, () => act("follow", { pid: p.pid }), p.follow),
            doing("like", "♥", "", p.likes, () => act("like", { id: p.id }), p.liked),
            doing("say", "💬", "", p.comments, () => (p.said ? null : comment(v, p)), !!p.said),
            p.duet ? null : doing("duet", "⧉", L("Duett", "Duet"), null, () => duet(v, p)),
            h("span", { class: "bt-gap" }),
            h("button", { class: "bt-do", disabled: !i || null, "data-focus-key": "bt/up", onclick: () => step(-1) }, h("i", null, "▲")),
            h("button", { class: "bt-do", disabled: i >= b.feed.length - 1 || null, "data-focus-key": "bt/down", onclick: () => step(1) }, h("i", null, "▼"))));
      }
      const put = () => root.replaceChildren(h("style", null, CSS), head, ...[body].flat());
      if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
      else put();
    }
    draw();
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
.bt-old { display: grid; gap: 16px; justify-items: start; } .bt-old > * { width: 100%; } .bt-two { display: grid; grid-template-columns: minmax(0, 1fr) 400px; gap: 24px; } .bt-list { display: grid; gap: 6px; align-content: start; max-height: 640px; overflow: auto; } .bt-item { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 12px; align-items: center; padding: 8px 12px; border: 1px solid transparent; border-radius: 12px; background: rgba(255, 255, 255, .04); color: inherit; font: inherit; text-align: left; cursor: pointer; } .bt-item.on, .bt-item:hover { border-color: var(--rlc-gold, #e5b453); } .bt-item span b, .bt-item span small { display: block; } .bt-item small { opacity: .7; } .bt-acts { display: flex; gap: 8px; justify-content: center; margin-top: 12px; } .bt-dim { opacity: .7; } .bt-bio { display: flex; gap: 10px; } .bt-bio input { flex: 1; }`;
  ctx.ingame.addStyle(CSS);
};
