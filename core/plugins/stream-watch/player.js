"use strict";

/**
 * A stream that can be watched (game window): the picture in the small Twitch player with everything on it, from the
 * button to the end of the day's matches. The match is played here from its seed (sim.js) and drawn by scene.js; when it
 * is over the main process plays it once more and says what it was worth (main.js).
 *
 * ctx.streamPlayer = (o) => { el, panel, close, key }
 *   o: { id, name, preview(): the still picture, say(lines), go(id): another stream, auto: start at once }
 *
 * Keys while it runs: Tab (held) the scoreboard, C the camera, V the next player, M the sound.
 */
module.exports = function activate(ctx) {
  const SIM = ctx.streamSim || (typeof require === "function" ? require("./sim") : null);
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const num = (n) => Math.round(Number(n) || 0).toLocaleString(t(L("de-DE", "en-US")));
  const signed = (n) => (n > 0 ? "+" : n < 0 ? "−" : "±") + Math.abs(n);
  const R = () => (typeof RLC !== "undefined" ? RLC.ranked : null);
  const emblem = (p, size) => {
    if (p.six) return h("i", { class: "sw-six r" + (p.six.rank || p.six), style: { width: size + "px", height: size + "px", fontSize: size * 0.52 + "px" } }, p.six.rank || p.six);
    try {
      return R().emblem(p.tier, size);
    } catch (e) {
      return h("i");
    }
  };
  const rankName = (p) => (p.six ? t(L("6Mans Rang {r}", "6Mans Rank {r}"), { r: p.six.rank || p.six }) : R() ? R().rankLabel(p.tier, p.div) : "");
  const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const MODES = [
    { id: "ball", title: L("Ball Cam", "Ball cam") },
    { id: "car", title: L("Auto-Kamera", "Car cam") },
    { id: "director", title: L("Übertragung", "Broadcast") },
    { id: "free", title: L("Freie Kamera", "Free camera") },
  ];
  /** Rocket League's own quick chats; they are the same in every language there */
  const QUICK = {
    goal: ["What a save!", "Nice shot!", "Wow!", "Calculated.", "OMG!", "Close one!", "Siiiick!"],
    own: ["Sorry!", "My bad...", "Whoops...", "$#@%!", "Noooo!"],
    save: ["What a save!", "Great clear!", "Savage!", "Nice block!"],
    pass: ["Great pass!", "Thanks!", "Nice one!"],
    demo: ["Okay.", "$#@%!", "Savage!", "No way!"],
    ot: ["Here. We. Go.", "This is Rocket League!", "No Problem."],
    end: ["gg", "Well played.", "That was fun!", "What a game!", "Rematch!"],
  };
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  return (ctx.streamPlayer = function (/** @type {any} */ o) {
    const el = h("div", { class: "sw" });
    const panel = h("div", { class: "sw-panel" });
    let info = null; // main.js view()
    let state = "preview"; // preview | loading | play | wait | over
    let match = null;
    let S = null; // the simulation
    let scene = null;
    let sound = null;
    let closed = false;
    let raf = 0;
    let people = [];
    let mine = 0; // the streamer's car
    let board = false; // the scoreboard is held by the viewer
    let flash = 0; // the streamer looks at it (seconds left)
    let volume = Number(ctx.settings.get("sound"));
    let mode = "ball";
    let hud = null;
    let round = 0; // a newer one ends everything that still waits for an older one
    const call = (name, q) => ctx.invoke(name, { id: o.id, ...q });
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const key = (what) => "sw/" + what;
    const btn = (cls, k, title, inner, run, more) => h("button", { class: "sw-b " + cls, "data-focus-key": key(k), title: t(title), "aria-label": t(title), onclick: run, ...more }, inner);

    // with keys or a controller the selection stays in the player when its page changes
    let kept = false;
    const held = () => {
      const c = ctx.focus && ctx.focus.current;
      return !!c && el.contains(c);
    };
    function mark(what) {
      const b = kept && el.querySelector(what);
      kept = false;
      if (b && ctx.focus && typeof ctx.focus.mark === "function") ctx.focus.mark(b, true);
    }

    // ---------------------------------------------------------------- before and after

    function preview() {
      state = "preview";
      const done = info && info.state === "done";
      const text = !info ? null : done ? over() : null;
      el.replaceChildren(
        h("div", { class: "sw-still" }, o.preview()),
        done
          ? h("div", { class: "sw-note" }, h("b", null, over()), h("small", null, result()))
          : h("div", { class: "sw-call" },
              h("button", { class: "sw-go", "data-focus-key": key("go"), "data-focus-default": "", onclick: () => void start() }, h("i"), t(info && info.state === "open" ? L("Weiterschauen", "Keep watching") : L("Stream ansehen", "Watch their stream"))),
              info && info.talk ? h("small", null, t(L("Dazwischen spielt {name} Ranked {m}", "In between {name} plays ranked {m}"), { name: info.name, m: `${info.mode}v${info.mode}` })) : text)
      );
      drawPanel();
    }
    const over = () => t(L("Weiterschauen kannst du erst am nächsten Tag im Spiel", "You can continue watching on the next in-game day"));
    function result() {
      if (!info) return "";
      const m = info.me;
      const sum = info.kind === "six" ? `${info.wins[0]}:${info.wins[1]}` : t(L("{w} Siege, {l} Niederlagen", "{w} wins, {l} losses"), { w: m.w, l: m.l });
      return info.counts ? `${sum} · ${signed(m.delta)} ${info.kind === "six" ? t(L("Punkte", "points")) : "MMR"}` : sum;
    }
    function loadingPage(/** @type {any} */ a, /** @type {any} */ b) {
      state = "loading";
      el.replaceChildren(h("div", { class: "sw-still dim" }, o.preview()), h("div", { class: "sw-load" }, h("i", { class: "sw-spin" }), h("b", null, a), b ? h("small", null, b) : null));
    }

    async function start() {
      if (state === "loading" || state === "play" || closed) return;
      const mineNow = ++round;
      const gone = () => closed || mineNow !== round;
      kept = kept || held();
      loadingPage(t(L("Stream wird geladen", "Loading the stream")));
      const since = Date.now();
      const [r, ok] = await Promise.all([call("start").catch((e) => ({ ok: false, error: e.message })), ctx.streamScene.available().catch(() => false)]);
      if (gone()) return;
      if (!r || !r.ok) {
        if (r && r.error && !r.done) ctx.ui.toast(r.error, "error");
        await load();
        return void (gone() || preview());
      }
      info = r.info;
      match = r.match;
      people = match.people;
      mine = Math.max(0, people.findIndex((p) => p.key === info.key));
      const line = info.kind === "six" ? t(L("6Mans Rang {r} · Spiel {n}", "6Mans Rank {r} · Game {n}"), { r: match.rank, n: match.n }) : t(L("Ranked {m} · Spiel {n} von {of}", "Ranked {m} · Game {n} of {of}"), { m: `${info.mode}v${info.mode}`, n: match.n, of: info.of });
      loadingPage(line, people.map((p) => p.name).join(", "));
      S = SIM.create(match);
      // to where it was left
      while (S.tick < match.step && S.phase !== "done") {
        for (let i = 0; i < 2500 && S.tick < match.step && S.phase !== "done"; i++) S.step();
        await wait(0);
        if (gone()) return;
      }
      S.events.length = 0;
      await wait(Math.max(60, 1300 - (Date.now() - since)));
      if (gone()) return;
      if (ok) {
        try {
          scene = ctx.streamScene.create({ sim: S, people, quality: quality(), pov: mine });
        } catch (e) {
          ctx.log.warn("the 3D picture of a stream could not be made:", e);
          scene = null;
        }
      }
      if (!sound) sound = ctx.streamSound(volume);
      else sound.wake && sound.wake();
      state = "play";
      build();
      mark(".sw-b.on");
      if (scene) scene.jump(), scene.fit(el.clientWidth, el.clientHeight), (scene.view.mode = mode), scene.cut();
      chat(match.step ? "idle" : "kickoff");
      last = 0;
      run();
      drawPanel();
    }
    /** how fine the picture is: the setting, or by what else this PC has to do */
    function quality() {
      const q = ctx.settings.get("quality");
      if (q !== "auto") return q;
      const de = document.documentElement.classList;
      return de.contains("rlc-lite") ? "low" : de.contains("rlc-ingame") ? "medium" : "high";
    }
    async function load() {
      const v = await call("info").catch(() => null);
      if (v && v.ok) info = v;
    }

    // ---------------------------------------------------------------- what stands on the picture

    function build() {
      const T = (team) => {
        const list = people.filter((p) => p.team === team);
        const tag = list[0] && list[0].tag;
        return tag && list.every((p) => p.tag === tag) ? tag : t(team ? L("ORANGE", "ORANGE") : L("BLAU", "BLUE"));
      };
      hud = {
        blue: h("b", null, "0"), orange: h("b", null, "0"), clock: h("span", { class: "sw-clock" }, "5:00"), boost: h("b", null, "33"), ring: h("div", { class: "sw-boost" }),
        who: h("div", { class: "sw-who" }), quick: h("div", { class: "sw-quick" }), big: h("div", { class: "sw-big" }), goal: h("div", { class: "sw-goal" }), table: h("div", { class: "sw-table" }), replay: h("div", { class: "sw-replay" }, t(L("WIEDERHOLUNG", "REPLAY"))), cams: h("div", { class: "sw-cams" }), shown: "",
      };
      hud.ring.append(hud.boost, h("small", null, "BOOST"));
      const pips = info.kind === "six" ? [0, 1].map((s) => h("span", { class: "sw-pips" }, [0, 1, 2].map((i) => h("i", { class: i < match.wins[s] ? "on" : "" })))) : [null, null];
      const picture = h("div", { class: "sw-pic" }, scene ? scene.el : h("div", { class: "sw-still dim" }, o.preview(), h("small", { class: "sw-no3d" }, t(L("Für das 3D-Bild braucht es die Grafikbeschleunigung. Das Spiel läuft weiter.", "The 3D picture needs graphics acceleration. The match goes on.")))));
      el.replaceChildren(
        picture,
        h("div", { class: "sw-hud" },
          h("div", { class: "sw-bug" }, h("div", { class: "sw-side blue" }, pips[0], h("em", null, T(0)), hud.blue), hud.clock, h("div", { class: "sw-side orange" }, hud.orange, h("em", null, T(1)), pips[1])),
          h("div", { class: "sw-live" }, "LIVE"), hud.quick, hud.goal, hud.big, hud.replay, hud.who, hud.ring, hud.table),
        h("div", { class: "sw-bar" },
          hud.cams,
          h("i", { class: "sw-gap" }),
          btn("", "tab", L("Tafel (Tab halten)", "Scoreboard (hold Tab)"), "TAB", () => ((board = !board), table())),
          btn("snd", "snd", L("Ton an oder aus (M)", "Sound on or off (M)"), h("i", { class: volume > 0 ? "on" : "" }), mute),
          btn("end", "stop", L("Stream verlassen", "Leave the stream"), "✕", () => void stop())
        )
      );
      hud.shown = "";
      cams();
      who();
      table();
      if (scene) drag(picture);
    }
    function cams() {
      if (!hud) return;
      ctx.dom.keepFocus(hud.cams, () => hud.cams.replaceChildren(
        ...MODES.map((m) => btn(mode === m.id ? "on" : "", "cam/" + m.id, m.title, t(m.title), () => setMode(m.id))),
        btn("arrow", "pov/prev", L("Vorheriger Spieler", "Previous player"), "◀", () => pov(-1)),
        h("span", { class: "sw-pov" }, people[scene ? scene.view.pov : mine].name),
        btn("arrow", "pov/next", L("Nächster Spieler (V)", "Next player (V)"), "▶", () => pov(1))));
    }
    function setMode(id) {
      mode = id;
      if (scene) {
        if (id === "free") {
          // from where the camera is now
          const v = scene.view;
          const b = S.ball;
          v.rx = b[0]; v.ry = b[1]; v.rz = Math.min(6, b[2]);
          v.yaw = Math.atan2(v.py - v.ry, v.px - v.rx);
          v.dist = Math.max(12, Math.min(48, Math.hypot(v.px - v.rx, v.py - v.ry, v.pz - v.rz)));
        }
        scene.view.mode = id;
        if (id !== "free") scene.cut();
      }
      cams();
      who();
    }
    function pov(d) {
      if (!scene) return;
      // the streamer first, then their team, then the others
      const order = people.map((p, i) => i).sort((a, b) => (people[a].team !== people[mine].team) - (people[b].team !== people[mine].team) || (b === mine) - (a === mine) || a - b);
      const at = order.indexOf(scene.view.pov);
      scene.view.pov = order[(at + d + order.length) % order.length];
      if (mode !== "ball" && mode !== "car") return setMode("ball");
      scene.cut();
      cams();
      who();
    }
    function mute() {
      volume = volume > 0 ? 0 : Math.max(20, Number(ctx.settings.get("sound")) || 35);
      if (sound) sound.set(volume);
      const i = el.querySelector(".sw-b.snd i");
      if (i) i.className = volume > 0 ? "on" : "";
    }
    /** the one who is looked at, bottom left */
    function who() {
      if (!hud) return;
      const i = scene ? scene.view.pov : mine;
      const p = people[i];
      const away = mode === "director" || mode === "free" || hud.again;
      hud.who.className = "sw-who" + (p.team ? " orange" : "") + (away ? " off" : "");
      hud.ring.className = "sw-boost" + (p.team ? " orange" : "") + (away ? " off" : "");
      hud.who.replaceChildren(emblem(p, 34), h("span", null, h("b", null, (p.tag ? `[${p.tag}] ` : "") + p.name), h("small", null, `${rankName(p)} · ${num(p.mmr)}`)));
    }
    const ping = (i) => 14 + (SIM.hash(people[i].name) % 38);
    /** the scoreboard, as Tab shows it in the game */
    function table() {
      if (!hud) return;
      const on = board || flash > 0 || S.phase === "end";
      hud.table.className = "sw-table" + (on ? " on" : "");
      if (!on) return;
      const HEAD = [L("Punkte", "Score"), L("Tore", "Goals"), L("Vorl.", "Assists"), L("Par.", "Saves"), L("Schüsse", "Shots"), L("Ping", "Ping")];
      const rows = (team) => S.cars.filter((c) => c.team === team).sort((a, b) => b.score - a.score || a.i - b.i).map((c) => {
        const p = people[c.i];
        return h("tr", { class: c.i === mine ? "me" : "" },
          h("td", { class: "n" }, h("span", null, emblem(p, 24), h("span", { class: "sw-n" }, p.party ? h("i", { class: "sw-party", title: t(L("Party", "Party")) }) : null, p.tag ? h("em", null, `[${p.tag}]`) : null, h("b", null, p.name), h("small", null, `[${num(p.mmr)}]`), S.phase === "end" && S.mvp === c.i ? h("u", null, "MVP") : null))),
          ...[c.score, c.goals, c.assists, c.saves, c.shots, ping(c.i)].map((x) => h("td", null, String(x))));
      });
      const won = S.score[0] > S.score[1] ? 0 : 1;
      hud.table.replaceChildren(
        S.phase === "end" ? h("h4", { class: won ? "orange" : "blue" }, t(won ? L("ORANGE GEWINNT", "ORANGE WINS") : L("BLAU GEWINNT", "BLUE WINS"))) : h("h4", null, info.kind === "six" ? `6Mans · ${t(L("Rang {r}", "Rank {r}"), { r: match.rank })} · ${match.wins.join(":")}` : `${t(L("Ranked", "Ranked"))} ${info.mode}v${info.mode}`),
        ...[0, 1].map((team) => h("table", { class: team ? "orange" : "blue" }, h("thead", null, h("tr", null, h("th", { class: "n" }, h("b", null, String(S.score[team]))), ...HEAD.map((x) => h("th", null, t(x))))), h("tbody", null, rows(team)))));
    }
    function quick(i, list, delay = 0) {
      const mineNow = round;
      setTimeout(() => {
        if (!hud || closed || mineNow !== round || !people[i]) return;
        const p = h("p", { class: people[i].team ? "orange" : "blue" }, h("b", null, people[i].name + ": "), pick(list));
        hud.quick.append(p);
        while (hud.quick.childNodes.length > 5) hud.quick.firstChild.remove();
        setTimeout(() => p.remove(), 5200);
      }, delay);
    }
    const mates = (i) => people.map((p, k) => k).filter((k) => k !== i && people[k].team === people[i].team);
    const foes = (i) => people.map((p, k) => k).filter((k) => people[k].team !== people[i].team);
    const chance = (p) => Math.random() < p;
    let bigUntil = 0;
    function big(text, cls, s) {
      hud.big.className = "sw-big on " + (cls || "");
      hud.big.textContent = text;
      bigUntil = S.time + s;
    }

    // ---------------------------------------------------------------- what happens

    let behind = false;
    /** what a goal is to the streamer's chat, from the score after it (as creator-hub's own streams see it) */
    function goalWord(ours, ot) {
      const a = S.score[people[mine].team], b = S.score[1 - people[mine].team];
      if (ours) {
        if (ot) return "otWinner";
        if (S.clock <= 0) return "zeroSecond";
        if (S.clock < 40 && a >= b && a - b <= 1) return "lateGoal";
        if (behind && a === b) return (behind = false), "comeback";
        if (a - b >= 3) return "bigLead";
        return a === b ? "equalize" : a - b === 1 && b > 0 ? "goAhead" : "goalFor";
      }
      if (b - a >= 2) behind = true;
      if (ot) return "otLoser";
      return b - a >= 3 ? "bigDeficit" : a === b ? "theyLevel" : "goalAgainst";
    }
    let lastChat = 0;
    function chat(trigger, vars) {
      const now = performance.now();
      if (trigger === "save" && now - lastChat < 2500) return;
      lastChat = now;
      call("chat", { trigger, name: info.name, viewers: info.viewers, vars, stakes: info.kind === "six" ? 2 : 0.6 }).then((r) => {
        if (closed || !r || !r.lines) return;
        // people do not type all at once
        r.lines.forEach((l, i) => setTimeout(() => closed || o.say([l]), 250 + i * (180 + Math.random() * 320)));
      }).catch(() => {});
    }
    const DEMO = [L("DEMO LMAO", "DEMOED LMAO"), L("weg ist er", "and he's gone"), L("Demo-Andy", "demo andy"), L("KEKW", "KEKW"), L("der arme", "poor guy")];
    function happened(e) {
      const me = people[mine];
      const near = scene ? Math.max(0.15, 1 - Math.hypot(S.ball[0] - scene.view.px, S.ball[1] - scene.view.py) / 90) : 0.4;
      if (e.type === "touch") return void sound.hit(e.power, near);
      if (e.type === "goal") {
        sound.goal();
        if (scene) scene.boom(e.x, e.y, e.z, e.team, true);
        const ours = e.team === me.team;
        const who1 = e.by >= 0 ? people[e.by] : null;
        hud.goal.className = "sw-goal on " + (e.team ? "orange" : "blue");
        hud.goal.replaceChildren(h("b", null, e.own >= 0 && !who1 ? t(L("Eigentor", "Own goal")) : t(L("{name} TRIFFT", "{name} SCORED"), { name: who1 ? who1.name : "" })), h("span", null, `${e.speed} km/h`, e.assist >= 0 ? ` · ${t(L("Vorlage {name}", "Assist {name}"), { name: people[e.assist].name })}` : ""));
        chat(goalWord(ours, e.ot), who1 ? { mvp: who1.name } : {});
        if (e.by === mine && S.cars[mine].goals === 3) chat("hatTrick", { goals: 3 });
        if (e.by >= 0) {
          if (e.assist >= 0 && chance(0.6)) quick(e.by, QUICK.pass, 900);
          else if (mates(e.by).length && chance(0.45)) quick(pick(mates(e.by)), QUICK.goal, 800);
          if (chance(0.4)) quick(pick(foes(e.by)), chance(0.5) ? QUICK.own : QUICK.goal, 1500);
        }
        look = 1.5;
      } else if (e.type === "save") {
        if (scene) scene.cheer(0.45);
        sound.crowd(0.35);
        if (e.epic) big(t(L("GLANZPARADE", "EPIC SAVE")), people[e.who].team ? "orange small" : "blue small", 1.4);
        if (e.who === mine) chat("save", { saves: S.cars[mine].saves });
        if (chance(e.epic ? 0.6 : 0.25)) quick(chance(0.5) && mates(e.who).length ? pick(mates(e.who)) : pick(foes(e.who)), QUICK.save, 700);
      } else if (e.type === "shot") sound.crowd(0.18);
      else if (e.type === "demo") {
        if (scene) scene.boom(e.x, e.y, e.z, people[e.on].team, false);
        sound.hit(40, 0.9);
        if (chance(0.5)) quick(e.on, QUICK.demo, 600);
        if (e.on === mine || e.who === mine) o.say(DEMO.slice().sort(() => Math.random() - 0.5).slice(0, 2).map((x) => ({ text: t(x) })));
      } else if (e.type === "overtime") {
        big(t(L("VERLÄNGERUNG", "OVERTIME")), "", 3);
        chat("overtime");
        quick(Math.floor(Math.random() * people.length), QUICK.ot, 900);
      } else if (e.type === "kickoff") {
        hud.goal.className = "sw-goal";
        big(t(L("LOS!", "GO!")), "", 0.8);
        sound.whistle(true);
      } else if (e.type === "end") {
        const won = e.won === me.team;
        const a = S.score[me.team], b = S.score[1 - me.team];
        chat(won ? (b === 0 && a >= 2 ? "shutout" : "win") : "loss");
        if (e.mvp === mine) chat("mvp");
        for (const i of people.map((p, k) => k)) if (chance(0.55)) quick(i, QUICK.end, 400 + Math.random() * 2600);
        sound.whistle(true);
        sound.crowd(0.5);
      }
    }

    // ---------------------------------------------------------------- the picture runs

    let last = 0;
    let left = 0;
    let look = 0; // the streamer opens the scoreboard in so many seconds
    let counted = -1;
    let slow = 0;
    let frames = 0;
    let boomed = false;
    let panelAt = 0;
    let beat = 0;
    const seen = () => el.isConnected && document.visibilityState !== "hidden" && (typeof el.checkVisibility === "function" ? el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }) : el.getClientRects().length > 0);
    let asleep = false;
    let lost = 0;

    function run() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    }
    function frame(now) {
      if (closed || state !== "play") return;
      raf = requestAnimationFrame(frame);
      const dt = last ? (now - last) / 1000 : 0;
      if (last && dt < 0.0125) return; // (60 pictures are enough, whatever the screen can do)
      if (++frames % 20 === 0 || asleep) {
        const here = seen();
        if (!here && !asleep) (asleep = true), sound.hush(), save();
        else if (here && asleep) (asleep = false), sound.wake && sound.wake(), (last = 0);
        // the page went away without saying so
        if (!el.isConnected) {
          if (++lost > 120) close();
          return;
        }
        lost = 0;
      }
      if (asleep) return;
      last = now;
      const step = Math.min(0.1, dt);
      left += step;
      let n = 0;
      while (left >= SIM.DT && n++ < 8) {
        left -= SIM.DT;
        const phase = S.phase;
        if (scene) scene.before();
        S.step();
        if (scene) scene.after();
        if (S.phase !== phase) {
          if (S.phase === "count") {
            if (scene) scene.jump(), scene.cut();
            hud.goal.className = "sw-goal";
            counted = -1;
            look = 0.7;
          } else if (S.phase === "replay") boomed = false;
          else if (S.phase === "end") (board = false), table();
        }
        while (S.events.length) happened(S.events.shift());
        if (S.phase === "done") return void ended();
      }
      if (n > 8) left = 0;
      const replay = S.phase === "replay" ? 1 - S.left / SIM.TIMES.replay : null;
      if (replay != null && !boomed && replay > 0.61 && S.goal) (boomed = true), scene && scene.boom(S.goal.x, S.goal.y, S.goal.z, S.goal.team, true), sound.goal();
      if (scene) {
        scene.fit(el.clientWidth, el.clientHeight);
        scene.draw(step, Math.min(1, left / SIM.DT), replay);
        // too slow for a while: fewer pixels
        slow = dt > 0.026 ? slow + 1 : Math.max(0, slow - 0.5);
        if (slow > 45) (slow = 0), scene.ease();
      }
      paint(step, replay);
      if (now - beat > 15000) (beat = now), save();
      if (now - panelAt > 600) (panelAt = now), livePanel();
    }
    function paint(dt, replay) {
      const text = [S.score[0], S.score[1], S.ot ? "+" + time(S.otTime) : time(Math.ceil(S.clock))].join("|");
      if (text !== hud.shown) {
        hud.shown = text;
        hud.blue.textContent = String(S.score[0]);
        hud.orange.textContent = String(S.score[1]);
        hud.clock.textContent = S.ot ? "+" + time(S.otTime) : time(Math.ceil(S.clock));
        hud.clock.className = "sw-clock" + (S.ot ? " ot" : S.clock < 30 ? " late" : "");
      }
      const again = replay != null || S.phase === "end";
      if (hud.again !== again) {
        hud.again = again;
        hud.replay.className = "sw-replay" + (replay != null ? " on" : "");
        who();
      }
      const c = S.cars[scene ? scene.view.pov : mine];
      const b = String(Math.round(c.boost));
      if (hud.boost.textContent !== b) (hud.boost.textContent = b), hud.ring.style.setProperty("--b", b);
      sound.boost(c.boosting && !c.demo && (mode === "ball" || mode === "car") && S.phase === "play");
      if (S.phase === "count" && S.left <= 3) {
        const s = Math.ceil(S.left);
        if (s !== counted && s > 0) (counted = s), big(String(s), "num", 1.1), sound.whistle(false);
      }
      if (bigUntil && S.time > bigUntil) (bigUntil = 0), (hud.big.className = "sw-big");
      // a real streamer looks at the scoreboard now and then
      if (look > 0 && (look -= dt) <= 0 && ctx.settings.get("tab") !== false && S.phase !== "play" && chance(0.65)) flash = 1.2;
      const was = flash > 0;
      if (was) flash -= dt;
      if (was !== flash > 0 || (frames % 30 === 0 && (board || flash > 0 || S.phase === "end"))) table();
      else if (was && !hud.table.classList.contains("on")) table();
    }
    /** the moment the match is at, for the next time (nothing is counted by it) */
    function save() {
      if (S && match && info && S.phase !== "done") void call("leave", { group: info.group, n: match.n, step: S.tick }).catch(() => {});
    }
    function clear() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (scene) scene.dispose();
      scene = null;
      hud = null;
    }

    async function ended() {
      const mineNow = round;
      const gone = () => closed || mineNow !== round;
      state = "wait";
      sound.hush();
      const n = match.n;
      let r = null;
      for (let k = 0; k < 5; k++) {
        r = await call("finish", { n }).catch((e) => ({ ok: false, error: e.message }));
        if (gone()) return;
        if (!r || !r.early) break;
        await wait(1500);
      }
      clear();
      if (!r || !r.ok) {
        ctx.log.warn("a watched match did not count:", r && (r.error || (r.stale ? "stale" : "early")));
        await load();
        return void (gone() || preview());
      }
      info = r.info;
      const m = r.change && r.change[info.key];
      if (m && m.moved) chat(m.moved === "up" ? "rankUp" : "rankDown", { rank: rankName(info.me) });
      if (r.series) chat(r.series.won ? "seriesWin" : "seriesLoss");
      drawPanel();
      const word = r.result.won === people[mine].team ? L("SIEG", "VICTORY") : L("NIEDERLAGE", "DEFEAT");
      const unit = info.kind === "six" ? t(L("Punkte", "points")) : "MMR";
      el.replaceChildren(h("div", { class: "sw-still dim" }, o.preview()), h("div", { class: "sw-after" },
        h("b", { class: r.result.won === people[mine].team ? "won" : "" }, t(word)), h("span", null, info.kind === "six" ? t(L("Serie {a}:{b}", "Series {a}:{b}"), { a: info.wins[0], b: info.wins[1] }) : `${r.result.score[0]}:${r.result.score[1]}${r.result.ot ? " OT" : ""}`),
        m && info.counts ? h("em", { class: m.delta > 0 ? "up" : "down" }, `${signed(m.delta)} ${unit}`) : null,
        m && m.moved ? h("small", null, emblem(info.me, 40), " ", t(m.moved === "up" ? L("Aufgestiegen: {rank}", "Promoted: {rank}") : L("Abgestiegen: {rank}", "Demoted: {rank}"), { rank: rankName(info.me) })) : null,
        h("small", null, r.done ? r.message : t(L("Gleich geht es weiter", "The next one starts in a moment")))));
      await wait(r.done ? 6500 : 5000);
      if (gone()) return;
      match = S = null;
      if (r.done) return preview();
      state = "between";
      void start();
    }
    async function stop() {
      if (state !== "play") return;
      round++;
      kept = held();
      save();
      if (sound) sound.hush();
      clear();
      match = S = null;
      state = "leaving";
      await load();
      if (closed) return;
      preview();
      mark(".sw-go");
    }

    // ---------------------------------------------------------------- the camera by hand

    function drag(box) {
      let from = null;
      box.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        from = { x: e.clientX, y: e.clientY, far: 0 };
        box.setPointerCapture(e.pointerId);
      });
      box.addEventListener("pointermove", (e) => {
        if (!from || !scene) return;
        const dx = e.clientX - from.x, dy = e.clientY - from.y;
        from.x = e.clientX; from.y = e.clientY; from.far += Math.abs(dx) + Math.abs(dy);
        if (from.far < 5) return;
        if (mode !== "free") setMode("free");
        turn(dx, dy);
      });
      const up = () => (from = null);
      box.addEventListener("pointerup", up);
      box.addEventListener("pointercancel", up);
      box.addEventListener("wheel", (e) => {
        if (mode !== "free" || !scene) return; // (else the page scrolls)
        e.preventDefault();
        scene.view.dist = Math.max(5, Math.min(75, scene.view.dist * (e.deltaY > 0 ? 1.12 : 0.89)));
      }, { passive: false });
    }
    function turn(dx, dy) {
      const v = scene.view;
      v.yaw -= dx * 0.006;
      v.pitch = Math.max(0.03, Math.min(1.45, v.pitch + dy * 0.005));
    }

    // ---------------------------------------------------------------- under the picture

    let live = [];
    function drawPanel() {
      if (!info || !info.me) return void panel.replaceChildren();
      const six = info.kind === "six";
      const m = info.me;
      const delta = (p) => (p.delta || p.w || p.l ? h("em", { class: p.delta > 0 ? "up" : p.delta < 0 ? "down" : "" }, signed(p.delta)) : null);
      const value = (p) => (six ? t(L("{n} Punkte", "{n} points"), { n: num(p.six && p.six.points != null ? p.six.points : p.points) }) : `${num(p.mmr)} MMR`);
      live = [];
      const stats = (k) => {
        const e = h("span", { class: "sw-st" });
        live.push({ k, e });
        return e;
      };
      const row = (p, name, more) => h("div", { class: "sw-p" }, emblem(p, 40), h("span", null, h("b", null, name), h("small", null, rankName(p), " · ", value(p), " ", delta(p)), stats(p.key)), more);
      const team = match && S ? people.map((p, i) => ({ ...p, i })).filter((p) => p.team === people[mine].team && p.i !== mine) : null;
      const known = new Map(info.mates.map((p) => [p.key, p]));
      const list = team || info.mates;
      const n = Math.min(info.of, info.games.length + (info.state === "done" ? 0 : 1));
      const progress = six ? t(L("Bo5-Serie {a}:{b}", "Bo5 series {a}:{b}"), { a: info.wins[0], b: info.wins[1] }) : t(L("Spiel {n}/{of}", "Game {n}/{of}"), { n, of: info.of });
      const nodes = [
        h("div", { class: "sw-chips" },
          h("span", { class: "on" }, six ? `6Mans ${t(L("Rang {r}", "Rank {r}"), { r: m.six ? m.six.rank : "" })}` : `Ranked ${info.mode}v${info.mode}`),
          h("span", null, t(info.party ? L("Collab-Party", "Collab party") : L("Solo Queue", "Solo queue"))),
          info.search ? h("span", { title: t(L("Damit sucht die Party: der Schnitt, zum Stärksten hin gewichtet", "What the party searches with: the average, weighted towards its best")) }, t(L("Party-MMR {n}", "Party MMR {n}"), { n: num(info.search) })) : null,
          h("i", { class: "sw-gap" }),
          h("span", { class: "sw-prog" }, t(L("Heute: {x}", "Today: {x}"), { x: progress }), six ? null : h("u", null, Array.from({ length: info.of }, (_, i) => h("i", { class: info.games[i] ? (info.games[i].won ? "w" : "l") : "" }))))),
        h("div", { class: "sw-people" },
          row(m, m.name),
          list.map((p) => {
            const mate = known.get(p.key);
            const who1 = mate ? { ...p, ...mate } : { ...p, delta: 0 };
            return row(who1, who1.name, mate && mate.live ? h("button", { class: "sv-btn", "data-focus-key": key("to/" + p.key), onclick: () => o.go((mate.kind === "c" ? "creator" : "player") + mate.id) }, t(L("Zu diesem Stream", "Go to this stream"))) : null);
          }),
          !list.length && info.mode > 1 && info.state !== "done" ? h("small", { class: "sw-dim" }, t(L("Mitspieler kommen aus der Suche", "Team-mates come from the queue"))) : null),
        info.counts ? null : h("small", { class: "sw-dim" }, t(info.guest ? L("In der Karriere deines Freundes zählt nur, was der Host anschaut", "In your friend's career only what the host watches counts") : L("Ergebnisse zählen nicht für die Ranglisten (Einstellung)", "Results do not count for the leaderboards (setting)"))),
      ].filter(Boolean);
      ctx.dom.keepFocus(panel, () => panel.replaceChildren(...nodes));
      livePanel();
    }
    function livePanel() {
      for (const x of live) {
        const i = S && match ? people.findIndex((p) => p.key === x.k) : -1;
        const c = i >= 0 ? S.cars[i] : null;
        const text = c ? t(L("{g} Tore · {a} Vorlagen · {s} Paraden · {p} Punkte", "{g} goals · {a} assists · {s} saves · {p} score"), { g: c.goals, a: c.assists, s: c.saves, p: c.score }) : "";
        if (x.e.textContent !== text) x.e.textContent = text;
      }
    }

    // ---------------------------------------------------------------- keys, and the end

    const typing = (e) => {
      const a = (typeof e.composedPath === "function" && e.composedPath()[0]) || e.target;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.isContentEditable);
    };
    const playing = () => state === "play" && !asleep && !!hud;
    function hold(on) {
      if (board === on) return;
      board = on;
      table();
    }
    /** a button of the hub while a match runs; true: it was for the player */
    function action(what, source, more) {
      if (!playing()) return false;
      if (what === "social" && source === "keyboard") return hold(true), true;
      if (what === "scroll" && more && mode === "free" && scene && el.matches(":focus-within")) return turn(-more.dx * 0.5, more.dy * 0.4), true;
      return false;
    }
    function down(e) {
      if (!playing() || e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === "Tab") {
        // (in the chat's field the hub leaves Tab alone: there it comes here)
        e.preventDefault();
        e.stopPropagation();
        return hold(true);
      }
      if (typing(e) || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === "c") setMode(MODES[(MODES.findIndex((m) => m.id === mode) + 1) % MODES.length].id);
      else if (k === "v") pov(1);
      else if (k === "m") mute();
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    const up = (e) => e.key === "Tab" && hud && hold(false);
    const blur = () => hud && hold(false);
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    window.addEventListener("blur", blur);

    function close() {
      if (closed) return;
      save();
      closed = true;
      round++;
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
      window.removeEventListener("blur", blur);
      clear();
      if (sound) sound.close();
      sound = null;
      S = match = null;
    }

    preview();
    void load().then(() => {
      if (closed || state !== "preview") return;
      preview();
      if (o.auto && info && info.state !== "done") void start();
    });
    return { el, panel, close, action, playing, debug: () => ({ state, S, scene, info, match }) };
  });
};
