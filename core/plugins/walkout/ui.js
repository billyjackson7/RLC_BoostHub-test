"use strict";

/**
 * The intro before a grand final and the walkout music (window part, issue 108). main.js says what to show and when it
 * is over; here it is drawn over the loading screen: the scenes of the clips one after the other, then the team, its
 * players and its way to the final. Any press skips it. One <video> at a time, silent, straight from the clip's file;
 * a film that does not run at once is a picture instead, and so are all after it.
 *
 * Set up on the page Clips: here a card below it, in the menu inside Rocket League a part of it.
 */
/** the press that started the match is not the one that skips the intro (ms) */
const FRESH_MS = 350;
/** a film that has not started by then is not waited for (ms) */
const SLOW_MS = 1500;

module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const safe = (fn, other) => {
    try {
      return fn();
    } catch (e) {
      return other;
    }
  };
  const inGame = !!(ctx.ingame && ctx.ingame.active);
  /** the menu's blocks inside Rocket League, else null */
  const ig = () => (inGame && ctx.ingame.ui) || null;
  const root = () => document.documentElement;
  const has = (cls) => safe(() => root().classList.contains(cls), false);
  /** performance mode, or a PC the menu found slow: pictures, and nothing moves */
  const slow = () => has("rlc-lite") || has("ig-slow");

  // ------------------------------------------------------------------ the music

  const WHO = "walkout";
  const menuMusic = (what) => typeof RLC !== "undefined" && RLC.menuMusic && RLC.menuMusic[what](WHO);
  const volume = () => Math.max(0, Math.min(1, (Number(ctx.settings.get("volume")) || 0) / 100));
  /** what plays: { el, timer, preview } or null */
  let tune = null;
  function fade(x, to, then) {
    clearInterval(x.timer);
    x.timer = setInterval(() => {
      const d = to - x.el.volume;
      if (Math.abs(d) > 0.04) return void (x.el.volume = Math.max(0, Math.min(1, x.el.volume + Math.sign(d) * 0.04)));
      clearInterval(x.timer);
      x.el.volume = to;
      if (then) then();
    }, 30);
  }
  function play(music, preview) {
    hush(true);
    const el = new Audio(music.url);
    const mine = (tune = { el, timer: 0, preview });
    el.volume = 0;
    el.loop = !preview;
    const gone = () => {
      if (tune !== mine) return;
      hush(true);
      if (preview) ctx.ui.toast(t(L("Diese Datei lässt sich nicht abspielen.", "This file cannot be played.")), "error");
    };
    el.addEventListener("ended", () => tune === mine && hush(true));
    el.addEventListener("error", gone);
    menuMusic("hold");
    el.play().then(() => tune === mine && fade(mine, volume()), (e) => (ctx.log.warn("the walkout music does not play: " + (e && e.message)), gone()));
    if (preview) draw();
  }
  /** the music stops, softly unless `now`; the menu's own goes on */
  function hush(now) {
    const x = tune;
    if (!x) return;
    tune = null;
    const end = () => {
      clearInterval(x.timer);
      x.el.pause();
      x.el.removeAttribute("src");
      if (!tune) menuMusic("free");
    };
    if (now === true) end();
    else fade(x, 0, end);
    if (x.preview) draw();
  }

  // ------------------------------------------------------------------ the intro

  /** the one that runs: { id, ov, at, off: [] } */
  let run = null;
  const career = () => (safe(() => ctx.game.snapshot(), null) || {}).career || {};
  function crest(side) {
    const club = (career().teams || []).find((x) => x && side && x.id === side.id) || (side && safe(() => ctx.game.get("teamById")(side.id), null)) || {};
    const flag = club.national ? safe(() => ctx.game.get("flagHtml")(club.nation, "wo-flag"), "") : "";
    if (flag) {
      const el = h("span", { class: ig() ? "m-crest" : "wo-crest" });
      el.innerHTML = flag;
      return el;
    }
    const src = club.logo ? safe(() => ctx.game.get("logoSrc")(club.logo), "") : "";
    const name = (side && side.name) || "?";
    if (ig()) return h("span", { class: "m-crest" }, ig().crest(src, name));
    return h("span", { class: "wo-crest" }, src ? h("img", { src, alt: "" }) : h("b", null, String(club.abbrev || name).slice(0, 3).toUpperCase()));
  }
  function face(p) {
    const s = safe(() => ctx.game.snapshot(), null) || {};
    const own = p.id === career().userPlayerId && s.social && s.social.profile && s.social.profile.avatar;
    const x = (s.photoById && s.photoById[p.id]) || null;
    const src = own || (x && (x.src || (x.file ? "players/" + encodeURI(x.file) : ""))) || "";
    return h("span", { class: [ig() ? "v-art m-face" : "wo-face"], style: src ? { backgroundImage: `url("${src}")` } : null }, src ? null : ctx.icon("user", 30));
  }
  const title = (p) => t(p.sample ? L("Dein Team", "Your team") : L("Final", "Grand final"));
  const versus = (p) => [[p.us.name, p.them && p.them.name].filter(Boolean).join(" vs "), p.bestOf > 1 ? "Best of " + p.bestOf : ""].filter(Boolean);
  const goals = (n) => t(n === 1 ? L("1 Tor diese Saison", "1 goal this season") : L("{n} Tore diese Saison", "{n} goals this season"), { n });

  /** the team, its players and its way to the final */
  function teamScreen(p) {
    const way = L("Der Weg ins Final", "The way to the final");
    const none = L("Das erste Match in diesem Turnier", "The first match of this event");
    const line = versus(p);
    if (ig()) {
      const ui = ig();
      return h(
        "div",
        { class: "wo-team ig-lay v n3 m" },
        h("div", { class: "v-top" }, h("span", null, p.event || p.us.name), h("h1", null, title(p)), h("i"), h("p", null, line.join("  •  "))),
        h("div", { class: "m-club blue" }, crest(p.us), h("span", null, h("b", null, p.us.name))),
        h("div", { class: "v-side blue" }, p.players.map((x, i) => h("div", { class: "v-card m-card blue", style: { "--i": i } }, h("div", { class: "v-head" }, face(x), h("span", null, h("b", null, x.name), x.games ? h("small", null, goals(x.goals)) : null))))),
        h("div", { class: "wo-way" }, ui.panel(way, p.road.length ? ui.kv(p.road.map((m) => [m.opp, `${m.score[0]} : ${m.score[1]}`, m.won ? "good" : "bad"])) : ui.line(none, "dim")))
      );
    }
    return h(
      "div",
      { class: "wo-team" },
      h("div", { class: "wo-head" }, crest(p.us), h("div", null, h("small", null, p.event || p.us.name), h("h1", null, title(p)), h("p", null, line.join(" · ")))),
      h(
        "div",
        { class: "wo-cols" },
        kit.card({ title: p.us.name, body: p.players.map((x) => h("div", { class: "wo-row" }, face(x), h("b", null, x.name), x.games ? h("span", null, goals(x.goals)) : null)) }),
        kit.card({ title: way, body: p.road.length ? p.road.map((m) => h("div", { class: "wo-row" }, h("b", null, m.opp), h("span", { class: ["num", m.won ? "ok" : "bad"] }, `${m.score[0]} : ${m.score[1]}`))) : h("p", { class: "wo-none" }, t(none)) })
      )
    );
  }
  const caption = (p, c) =>
    h(
      "div",
      { class: "wo-cap" },
      h("small", null, [p.event, title(p)].filter(Boolean).join(" · ")),
      h("b", null, [c.title, c.player].filter(Boolean).join(" · ")),
      h("span", null, [c.match, c.score ? `${c.score[0]} : ${c.score[1]}` : ""].filter(Boolean).join("   "))
    );

  function open(o) {
    close();
    const INTRO = o.intro.times;
    const p = { ...o.intro, sample: !o.id };
    let still = p.still || slow();
    let scenes = still ? p.scenes.filter((c) => c.thumb) : p.scenes;
    if (scenes.length < INTRO.min) scenes = [];
    const mine = (run = { id: o.id, at: Date.now(), ov: /** @type {any} */ (null), off: /** @type {Function[]} */ ([]), timer: /** @type {any} */ (0), video: /** @type {any} */ (null) });
    const live = () => run === mine;
    const stage = h("div", { class: "wo-stage" });
    const skip = () => live() && Date.now() - mine.at > FRESH_MS && close(true);
    const label = L("Überspringen", "Skip");
    const button = ig()
      ? h("div", { class: "wo-act" }, h("button", { class: "v-go two g-glass", "data-focus-key": "walkout/skip", "data-focus-default": "1", onclick: skip }, ...ig().keys("confirm"), h("b", null, t(label))))
      : h("div", { class: "wo-act" }, h("button", { class: "rlc-btn", "data-focus-key": "walkout/skip", "data-focus-default": "1", onclick: skip }, t(label)));
    const box = h("div", { class: [ig() ? "ig-lay" : "", "wo", slow() && "still"], onclick: skip }, stage, button);

    /** the film that ran lets go of its file and of the decoder */
    const drop = () => {
      const v = mine.video;
      mine.video = null;
      if (!v) return;
      safe(() => (v.pause(), v.removeAttribute("src"), v.load()));
    };
    mine.off.push(drop, () => clearTimeout(mine.timer));
    const later = (s, fn) => {
      clearTimeout(mine.timer);
      mine.timer = setTimeout(() => live() && fn(), s * 1000);
    };
    const show = (i) => {
      drop();
      const c = scenes[i];
      if (!c) {
        stage.replaceChildren(teamScreen(p));
        return later(scenes.length ? INTRO.team : INTRO.alone, () => close(true));
      }
      const next = () => live() && show(i + 1);
      const pic = h("div", { class: "wo-pic", style: c.thumb ? { backgroundImage: `url("${c.thumb}")` } : null });
      stage.replaceChildren(pic, caption(p, c));
      if (still) return later(INTRO.still, next);
      const v = h("video", { class: "wo-film", playsinline: "", tabindex: "-1" });
      mine.video = v;
      v.muted = true;
      v.preload = "auto";
      let runs = false;
      const here = () => live() && mine.video === v;
      /** too much for this PC right now (or a broken file): what is left are pictures */
      const enough = () => {
        if (!here()) return;
        still = true;
        drop();
        v.remove();
        if (c.thumb) return later(INTRO.still, next);
        scenes = scenes.filter((x, k) => k <= i || x.thumb);
        next();
      };
      v.addEventListener("loadedmetadata", () => {
        if (!here()) return;
        v.currentTime = c.in;
        v.play().catch(enough);
      });
      v.addEventListener("playing", () => {
        if (!here() || runs) return;
        runs = true;
        v.classList.add("on");
        // (a film that gets stuck in the middle does not hold up the rest)
        later(c.out - c.in + 1.5, next);
      });
      v.addEventListener("timeupdate", () => here() && runs && v.currentTime >= c.out && next());
      v.addEventListener("ended", () => here() && next());
      v.addEventListener("error", enough);
      later(SLOW_MS / 1000, enough);
      v.src = c.src;
      pic.append(v);
    };

    const key = (e) => {
      if (!e.isTrusted || e.repeat || !live() || !["Enter", " ", "Escape", "Backspace"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      skip();
    };
    window.addEventListener("keydown", key, true);
    mine.off.push(() => window.removeEventListener("keydown", key, true));
    if (ctx.input && ctx.input.onAction) mine.off.push(ctx.input.onAction((a, from) => from === "gamepad" && live() && ["confirm", "back", "aux"].includes(a) && (skip(), true)));

    mine.ov = ctx.ui.overlay({ kind: "full", className: inGame ? "ig-clear" : "", render: (el) => el.append(box), onClose: () => live() && ended(mine, true) });
    show(0);
    ctx.invoke("began", { id: o.id, covers: !inGame }).catch(() => {});
  }
  /** own: it ran through or was skipped (the music goes with it); else main.js ended it */
  function ended(x, own) {
    run = null;
    for (const f of x.off) safe(f);
    if (!own) return;
    hush();
    ctx.invoke("done", { id: x.id }).catch(() => {});
  }
  function close(own) {
    const x = run;
    if (!x) return;
    ended(x, own === true);
    if (x.ov) x.ov.close();
  }

  function start(o) {
    if (o.music) play(o.music, false);
    if (!o.intro) return;
    try {
      open(o);
    } catch (e) {
      ctx.log.error("the intro could not be shown:", e);
      close(true);
    }
  }
  ctx.on("show", start);
  ctx.on("over", () => (close(), tune && !tune.preview && hush()));
  ctx.on("preview", (m) => (tune ? hush() : play(m, true)));

  // ------------------------------------------------------------------ setting it up

  let cfg = null;
  const TAB = "clips.main";
  async function load() {
    const v = await ctx.invoke("view").catch((e) => (ctx.log.warn("walkout view failed:", e), null));
    if (v && v.ok) cfg = v;
    draw();
  }
  /** the page shows what is true now */
  let redraw = null;
  function draw() {
    if (redraw) redraw();
    if (inGame) ctx.ingame.update();
  }
  async function act(name, p) {
    const r = await ctx.invoke(name, p).catch((e) => ({ ok: false, error: e.message }));
    if (!r || !r.ok) ctx.ui.toast((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")), "error");
    await load();
    return r;
  }
  const put = (p) => (Object.assign(cfg, p), draw(), act("set", p));
  /** a song of the menu's own folder, or any file of the PC */
  async function choose() {
    const list = cfg.songs.slice(0, 40);
    if (!list.length) return act("choose", {});
    const v = await ctx.ui.choice({ title: L("Einlaufmusik wählen", "Choose the walkout music"), options: [{ label: L("Datei vom PC wählen", "Choose a file from the PC"), value: "file" }, ...list.map((x, i) => ({ label: x.title, value: i + 1 }))] });
    if (v) return act("choose", v === "file" ? {} : { id: list[v - 1].id });
  }
  async function sample() {
    const r = await act("sample");
    if (r && r.ok) start(r.show);
  }
  const listen = () => (tune ? hush() : act("preview"));
  const T = {
    intro: L("Intro vor einem Final", "Intro before a grand final"),
    introText: L("Die besten Szenen deines Teams, während das Match lädt. Es wartet nichts darauf, jede Taste überspringt es.", "Your team's best scenes while the match loads. Nothing waits for it, any press skips it."),
    music: L("Einlaufmusik", "Walkout music"),
    musicText: L("Dein Lied vor einem Final, bis das Match bereit ist. Die Menü-Musik macht so lange Pause.", "Your song before a grand final until the match is ready. The menu music pauses meanwhile."),
    song: L("Musikdatei", "Music file"),
    volume: L("Lautstärke", "Volume"),
    listen: L("Anhören", "Listen"),
    stop: L("Stopp", "Stop"),
    look: L("Intro ansehen", "Watch the intro"),
    choose: L("Wählen", "Choose"),
    clear: L("Entfernen", "Remove"),
  };
  const songName = () => (!cfg.song ? t(L("Keine gewählt", "None chosen")) : cfg.song.there ? cfg.song.title : t(L("Die Datei wurde verschoben oder gelöscht.", "The file was moved or deleted.")));
  const playing = () => !!(tune && tune.preview);

  if (!inGame)
    ctx.ui.extendTab({
      id: "walkout.setup",
      tab: TAB,
      where: "bottom",
      render(el) {
        const paint = () => {
          // (the page leaves out a block that has nothing in it at first)
          if (!cfg) return void el.replaceChildren(kit.empty({ size: "inline", text: L("Lädt …", "Loading …") }));
          ctx.dom.keepFocus(el, () =>
            el.replaceChildren(
              kit.card({
                title: L("Vor einem Final", "Before a grand final"),
                body: [
                  kit.field({ label: T.intro, text: T.introText, control: [kit.button(T.look, { small: true, key: "walkout/look", onClick: sample }), kit.toggle({ value: cfg.intro, key: "walkout/intro", label: T.intro, onChange: (on) => put({ intro: on }) })] }),
                  kit.field({ label: T.music, text: T.musicText, control: kit.toggle({ value: cfg.music, key: "walkout/music", label: T.music, onChange: (on) => put({ music: on }) }) }),
                  kit.field({ label: T.song, text: songName(), control: [kit.button(playing() ? T.stop : T.listen, { small: true, key: "walkout/listen", disabled: !cfg.song || !cfg.song.there, onClick: listen }), kit.button(T.choose, { small: true, key: "walkout/choose", onClick: choose }), cfg.song ? kit.button(T.clear, { small: true, kind: "ghost", key: "walkout/clear", onClick: () => act("clear") }) : null].filter(Boolean) }),
                  kit.field({ label: T.volume, control: kit.slider({ value: cfg.volume, min: 0, max: 100, step: 1, key: "walkout/volume", onChange: (v) => put({ volume: v }) }) }),
                ],
              })
            )
          );
        };
        redraw = paint;
        paint();
        load();
        return () => {
          redraw = null;
          if (playing()) hush();
        };
      },
    });
  else
    ctx.ingame.extend(TAB, (ui) => ({
      sig: () => [cfg, playing()],
      parts: [
        {
          id: "final",
          title: L("Final", "Final"),
          sub: L("Intro und Einlaufmusik", "Intro and walkout music"),
          view: () => {
            if (!cfg) return load(), { left: { nodes: ui.line(L("Lädt …", "Loading …"), "dim") } };
            return ui.form("walkout", [
              { id: "intro", type: "switch", label: T.intro, value: cfg.intro, about: T.introText, set: (v) => put({ intro: v }) },
              { id: "look", type: "go", label: T.look, about: T.introText, run: sample },
              { id: "music", type: "switch", label: T.music, value: cfg.music, about: T.musicText, set: (v) => put({ music: v }) },
              { id: "song", type: "go", label: T.song, sub: songName(), about: cfg.kinds.join(", "), run: choose },
              { id: "volume", type: "num", min: 0, max: 100, step: 1, jump: 10, label: T.volume, value: cfg.volume, set: (v) => put({ volume: v }) },
              cfg.song && cfg.song.there ? { id: "listen", type: "go", label: playing() ? T.stop : T.listen, sub: cfg.song.title, run: listen } : null,
              cfg.song ? { id: "clear", type: "go", label: T.clear, sub: songName(), run: () => act("clear") } : null,
            ]);
          },
          action: ui.formAction,
        },
      ],
    }));
  ctx.on("changed", load);
  // the volume moves while the song plays
  ctx.events.on("settings:changed", (e) => {
    if (e && e.owner === ctx.id && e.key === "volume" && tune) fade(tune, volume());
    if (e && e.owner === ctx.id && cfg) load();
  });

  ctx.ui.addStyle(CSS);
};

const CSS = `
.wo { position: absolute; inset: 0; overflow: hidden; }
.wo-stage, .wo-pic, .wo-team { position: absolute; inset: 0; }
.wo-pic { background: #05070c center / cover no-repeat; }
.wo-film { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; }
.wo-film.on { opacity: 1; }
.wo-stage::after { content: ""; position: absolute; inset: 0; pointer-events: none; background: linear-gradient(0deg, rgba(5,7,12,.82), rgba(5,7,12,0) 34%); }
.wo-stage:has(.wo-team)::after { display: none; }
.wo-cap { position: absolute; z-index: 1; left: 73px; bottom: 56px; max-width: 62%; display: flex; flex-direction: column; gap: 4px; color: #fff; text-shadow: 0 2px 14px rgba(0,0,0,.7); }
.wo-cap small { font-size: 17px; letter-spacing: .06em; text-transform: uppercase; opacity: .8; }
.wo-cap b { font-size: 46px; line-height: 1.1; font-weight: 700; }
.wo-cap span { font-size: 21px; opacity: .85; }
.wo-act { position: absolute; z-index: 2; right: 54px; bottom: 50px; }
.wo-way { position: absolute; top: 316px; right: 98px; width: 560px; }
.wo-team.m .v-card { padding-bottom: 13px; }
.wo.still * { animation: none !important; transition: none !important; }
.rlc-ov .wo:not(.ig-lay) .wo-team { display: flex; flex-direction: column; justify-content: center; gap: 34px; padding: 6vh 8vw 14vh; }
.wo-head { display: flex; align-items: center; gap: 30px; }
.wo-head small { color: var(--rlc-gold); font-size: 13px; letter-spacing: .2em; text-transform: uppercase; font-weight: 700; }
.wo-head h1 { margin: 6px 0; font-size: clamp(40px, 5.4vh, 58px); line-height: 1.05; font-weight: 800; letter-spacing: -.02em; }
.wo-head p { margin: 0; color: var(--rlc-text-dim); font-size: 18px; }
.wo-crest { flex: none; display: grid; place-items: center; width: 128px; height: 128px; font-size: 40px; color: var(--rlc-text-dim); }
.wo-crest img { max-width: 100%; max-height: 100%; object-fit: contain; }
.wo-flag { width: 100%; height: auto; border-radius: 8px; }
.wo-cols { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; align-items: start; }
.wo-cols .rlc-card { margin: 0; }
.wo-row { display: flex; align-items: center; gap: 14px; min-height: 58px; border-top: 1px solid var(--rlc-line); }
.wo-row:first-of-type { border-top: 0; }
.wo-row b { flex: 1; min-width: 0; font-size: 18px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wo-row span { color: var(--rlc-text-dim); font-size: 15px; }
.wo-row .num { font-size: 20px; font-weight: 700; } .wo-row .ok { color: var(--rlc-ok); } .wo-row .bad { color: var(--rlc-bad); }
.wo-row .wo-face { flex: none; display: grid; place-items: center; width: 44px; height: 44px; border-radius: 10px; background: var(--rlc-surface-2) 50% 30% / cover no-repeat; }
.wo-none { margin: 0; color: var(--rlc-text-dim); }
`;
