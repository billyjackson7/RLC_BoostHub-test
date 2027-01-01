"use strict";

/**
 * The page "Goal music" in the garage (issue 198), in the hub's window and in the menu inside Rocket League: choose a
 * song, set the part of it, listen. Every change is cut and sent on its own (main.js), nothing has to be saved.
 */

module.exports = function activate(ctx) {
  const R = ctx.goalMusic;
  const { h } = ctx.dom;
  const kit = ctx.ui.kit;
  const L = (de, en) => ({ de, en });
  const t = (x, vars) => ctx.t(x, vars);
  const inGame = !!(ctx.ingame && ctx.ingame.active);
  const TAB = "goal-music.main";
  const WHO = "goal-music";
  const T = {
    title: L("Tor-Musik", "Goal music"),
    sub: L("Dein Lied nach deinen Toren, wie die Hymnen in Rocket League.", "Your song after your goals, like the anthems in Rocket League."),
    on: L("Tor-Musik an", "Goal music on"),
    onText: L("Läuft in Rocket League nach dem Tor, bis zum Anstoss. Nur du hörst sie.", "Plays in Rocket League after the goal, until the kickoff. Only you hear it."),
    song: L("Lied", "Song"),
    choose: L("Wählen", "Choose"),
    clear: L("Entfernen", "Remove"),
    who: L("Spielt nach", "Plays after"),
    start: L("Beginnt bei", "Starts at"),
    startText: L("Am Anfang ist die lauteste Stelle gewählt.", "To begin with the loudest part is chosen."),
    length: L("Länge", "Length"),
    lengthText: L("Beim Anstoss hört die Musik auf jeden Fall auf.", "The music stops at the kickoff in any case."),
    volume: L("Lautstärke", "Volume"),
    volumeText: L("Dazu zählt in Rocket League die Lautstärke für Spieler-Hymnen.", "In Rocket League the volume for player anthems counts as well."),
    listen: L("Anhören", "Listen"),
    stop: L("Stopp", "Stop"),
    folder: L("Torjubel-Ordner", "Goal song folder"),
    folderText: L("Leg deine Torjubel hier hinein. Was darin liegt, spielt nie im Menü.", "Put your goal songs in here. What lies in it never plays in the menu."),
    open: L("Öffnen", "Open"),
    inMenu: L("Auch im Menü spielen", "Play in the menu too"),
    inMenuText: L("Dein Torjubel liegt im normalen Musikordner. Aus: im Menü wird er ausgelassen.", "Your goal song lies in the normal music folder. Off: the menu leaves it out."),
    none: L("Noch kein Lied gewählt", "No song chosen yet"),
    gone: L("Die Datei wurde verschoben oder gelöscht.", "The file was moved or deleted."),
    bad: L("Diese Datei lässt sich nicht abspielen.", "This file cannot be played."),
    failed: L("Das hat nicht geklappt.", "That did not work."),
    loading: L("Lädt …", "Loading …"),
  };
  const GOALS = [
    { value: "mine", label: L("Meinen Toren", "My goals") },
    { value: "team", label: L("Toren meines Teams", "My team's goals") },
    { value: "all", label: L("Allen Toren", "All goals") },
  ];
  const seconds = (v) => t(L("{n} Sekunden", "{n} seconds"), { n: v });

  let cfg = null;
  let redraw = null;
  function draw() {
    if (redraw) redraw();
    if (inGame) ctx.ingame.update();
  }
  const ask = (what, p) => ctx.invoke(what, p).catch((e) => ({ ok: false, error: e.message }));
  const say = (r) => ctx.ui.toast((r && r.error) || t(T.failed), "error");
  async function load() {
    const v = await ask("view");
    if (v && v.ok) cfg = v;
    draw();
  }

  // ------------------------------------------------------------------ the music

  /** the chosen song, read: { channels, secs }; null: not yet */
  let music = null;
  let reading = null;
  function read() {
    if (music) return rest(), Promise.resolve(music);
    reading =
      reading ||
      (async () => {
        const r = await ask("read");
        if (!r || !r.ok) return say(r), null;
        try {
          const b = r.bytes;
          const buf = await new OfflineAudioContext(2, R.RATE, R.RATE).decodeAudioData(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
          const channels = Array.from({ length: Math.min(2, buf.numberOfChannels) }, (_, i) => buf.getChannelData(i));
          secs = buf.length / R.RATE;
          rest();
          return (music = { channels });
        } catch (e) {
          ctx.log.warn("goal music: the file could not be read: " + (e && e.message));
          ctx.ui.toast(t(T.bad), "error");
          return null;
        }
      })().finally(() => (reading = null));
    return reading;
  }
  const forget = () => (hush(), clearTimeout(resting), (music = null));
  /** a whole song is a lot of memory: a while after the last use it is put away, and read again when it is needed */
  let resting = 0;
  const rest = () => {
    clearTimeout(resting);
    resting = setTimeout(() => (playing ? rest() : (music = null)), 120000);
  };

  /** what plays right now: the audio context, or null */
  let playing = null;
  const menuMusic = (what) => typeof RLC !== "undefined" && RLC.menuMusic && RLC.menuMusic[what](WHO);
  function hush() {
    if (!playing) return;
    const x = playing;
    playing = null;
    x.close().catch(() => {});
    menuMusic("free");
    draw();
  }
  async function listen() {
    if (playing) return hush();
    if (!(await read()) || !cfg || !cfg.song) return;
    const pcm = R.cut(music.channels, cfg.song);
    const a = (playing = new AudioContext({ sampleRate: R.RATE }));
    const buf = a.createBuffer(2, pcm.length / 2, R.RATE);
    for (const c of [0, 1]) {
      const to = buf.getChannelData(c);
      for (let i = 0; i < to.length; i++) to[i] = pcm[2 * i + c] / 32768;
    }
    const s = a.createBufferSource();
    const g = a.createGain();
    g.gain.value = 0.5;
    s.buffer = buf;
    s.connect(g).connect(a.destination);
    s.onended = () => playing === a && hush();
    menuMusic("hold");
    s.start();
    draw();
  }

  // ------------------------------------------------------------------ changing it

  let timer = 0;
  /** the part as it is now to Rocket League, once the last slider rests */
  function keep() {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const s = cfg && cfg.song;
      if (!s || !(await read())) return;
      const pcm = R.cut(music.channels, s);
      const r = await ask("save", { start: s.start, length: s.length, volume: s.volume, pcm: new Uint8Array(pcm.buffer) });
      if (!r || !r.ok) return say(r);
      s.ready = true;
      draw();
    }, 500);
  }
  function put(p) {
    hush();
    Object.assign(cfg.song, p);
    draw();
    keep();
  }
  /** the menu's songs change with the goal song */
  const menuSongs = () => typeof RLC !== "undefined" && RLC.menuMusic && RLC.menuMusic.again && RLC.menuMusic.again();
  const set = (p) => (Object.assign(cfg, p), draw(), ask("set", p).then((r) => ("inMenu" in p && menuSongs(), r)));
  const openFolder = () => ask("openFolder").then((r) => (r && r.ok ? undefined : say(r)));
  async function choose() {
    const list = cfg.songs.slice(0, 40);
    let v = "file";
    if (list.length) v = await ctx.ui.choice({ title: L("Tor-Musik wählen", "Choose the goal music"), options: [{ label: L("Datei vom PC wählen", "Choose a file from the PC"), value: "file" }, ...list.map((x, i) => ({ label: x.title, ...(x.own || !list.some((y) => y.own) ? {} : { hint: L("Aus dem Musikordner", "From the music folder") }), value: i + 1 }))] });
    if (!v) return;
    const r = await ask("choose", v === "file" ? {} : { id: list[v - 1].id });
    if (!r || !r.ok) return say(r);
    if (r.none) return;
    forget();
    secs = 0;
    await load();
    menuSongs();
    if (!(await read())) return void clear();
    put({ start: R.best(music.channels, cfg.song.length) });
  }
  async function clear() {
    clearTimeout(timer);
    forget();
    await ask("clear");
    await load();
    menuSongs();
  }
  /** how long the song is stays known when it was put away */
  let secs = 0;
  const latest = () => (secs ? Math.max(0, Math.floor(secs - Math.min(cfg.song.length, secs))) : Math.max(600, cfg.song.start));
  const name = () => (!cfg.song ? t(T.none) : cfg.song.there ? cfg.song.title : t(T.gone));
  const usable = () => !!(cfg.song && cfg.song.there);

  // ------------------------------------------------------------------ the page

  ctx.ui.addTab({
    id: TAB,
    section: "garage",
    title: T.title,
    subtitle: T.sub,
    order: 16,
    render(el) {
      const paint = () => {
        if (!cfg) return void el.replaceChildren(kit.empty({ size: "inline", text: T.loading }));
        const s = cfg.song;
        const B = (label, key, onClick, o) => kit.button(label, { small: true, key: "goal-music/" + key, onClick, ...o });
        ctx.dom.keepFocus(el, () =>
          el.replaceChildren(
            kit.card({
              title: T.title,
              body: [
                kit.field({ label: T.on, text: T.onText, control: kit.toggle({ value: cfg.on, key: "goal-music/on", label: T.on, onChange: (on) => set({ on }) }) }),
                kit.field({ label: T.song, text: name(), control: [usable() ? B(playing ? T.stop : T.listen, "listen", listen) : null, B(T.choose, "choose", choose), s ? B(T.clear, "clear", clear) : null] }),
                s && s.among ? kit.field({ label: T.inMenu, text: T.inMenuText, control: kit.toggle({ value: !!cfg.inMenu, key: "goal-music/in-menu", label: T.inMenu, onChange: (inMenu) => set({ inMenu }) }) }) : null,
                cfg.folder ? kit.field({ label: T.folder, text: T.folderText, control: B(T.open, "folder", openFolder) }) : null,
                kit.field({ label: T.who, control: kit.select({ value: cfg.who, key: "goal-music/who", options: GOALS, onChange: (who) => set({ who }) }) }),
                ...(usable()
                  ? [
                      kit.field({ label: T.start, text: T.startText, control: kit.slider({ value: s.start, min: 0, max: latest(), step: 1, format: R.clock, key: "goal-music/start", onChange: (start) => put({ start }) }) }),
                      kit.field({ label: T.length, text: T.lengthText, control: kit.slider({ value: s.length, min: R.LENGTH.min, max: R.LENGTH.max, step: 1, format: seconds, key: "goal-music/length", onChange: (length) => put({ length }) }) }),
                      kit.field({ label: T.volume, text: T.volumeText, control: kit.slider({ value: s.volume, min: 0, max: 100, step: 5, format: (v) => v + " %", key: "goal-music/volume", onChange: (volume) => put({ volume }) }) }),
                    ]
                  : []),
              ],
            })
          )
        );
      };
      redraw = paint;
      paint();
      open();
      return () => {
        redraw = null;
        forget();
      };
    },
  });
  /** the page opens: how long the song is comes from the song itself */
  async function open() {
    await load();
    if (usable()) read().then((m) => m && draw());
    return cfg || {};
  }

  if (inGame)
    ctx.ingame.page(TAB, (ui) => ({
      title: T.title,
      sub: T.sub,
      sig: () => [cfg, !!playing, !!music],
      load: open,
      view: () => {
        if (!cfg) return { left: { nodes: ui.line(T.loading, "dim") } };
        const s = cfg.song;
        const more = usable();
        return ui.form("goal-music", [
          { id: "on", type: "switch", label: T.on, value: cfg.on, about: T.onText, set: (on) => set({ on }) },
          { id: "song", type: "go", label: T.song, sub: name(), about: cfg.kinds.join(", "), run: choose },
          s && s.among ? { id: "inMenu", type: "switch", label: T.inMenu, value: !!cfg.inMenu, about: T.inMenuText, set: (inMenu) => set({ inMenu }) } : null,
          cfg.folder ? { id: "folder", type: "go", label: T.folder, sub: t(T.open), about: T.folderText, run: openFolder } : null,
          more ? { id: "listen", type: "go", label: playing ? T.stop : T.listen, sub: s.title, run: listen } : null,
          { id: "who", type: "pick", label: T.who, value: cfg.who, options: GOALS, set: (who) => set({ who }) },
          more ? { id: "start", type: "num", label: T.start, value: s.start, min: 0, max: latest(), step: 1, jump: 10, fmt: R.clock, about: T.startText, set: (start) => put({ start }) } : null,
          more ? { id: "length", type: "num", label: T.length, value: s.length, min: R.LENGTH.min, max: R.LENGTH.max, step: 1, jump: 5, fmt: seconds, about: T.lengthText, set: (length) => put({ length }) } : null,
          more ? { id: "volume", type: "num", label: T.volume, value: s.volume, min: 0, max: 100, step: 5, jump: 20, fmt: (v) => v + " %", about: T.volumeText, set: (volume) => put({ volume }) } : null,
          s ? { id: "clear", type: "go", label: T.clear, sub: name(), run: clear } : null,
        ]);
      },
      action: ui.formAction,
    }));

  ctx.on("changed", () => cfg && load());
};
