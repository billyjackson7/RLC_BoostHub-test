"use strict";

/**
 * My server (window): laid out like the chat app it is. Channels on the left, what is written in the middle, who is there
 * on the right. In the browser it is a part of Discord (browser/boostcord.js), without the browser a page of its own.
 */
module.exports = function activate(ctx) {
  const { h } = ctx.dom;
  const L = (de, en) => ({ de, en });
  const t = (x, v) => ctx.t(x, v);
  const kit = ctx.ui.kit;
  const nice = (n) => ctx.ui.number(Math.round(n || 0));
  let at = "general";
  let name = "";

  const photo = (id) => {
    const x = id != null && ((ctx.game.snapshot() || {}).photoById || {})[id];
    return x ? x.src || "players/" + x.file : "";
  };
  const TINT = ["#5865f2", "#eb459e", "#3ba55c", "#faa61a", "#ed4245", "#00a8fc"];
  const face = (who, pid) => {
    const src = photo(pid);
    const n = [...String(who)].reduce((a, c) => a + c.charCodeAt(0), 0);
    const img = src ? h("img", { src: encodeURI(src), alt: "", onerror: () => img.remove() }) : null; // (no picture there: the letter under it)
    return h("span", { class: "os-face", style: { background: TINT[n % TINT.length] } }, String(who || "?").replace("@", "").slice(0, 1).toUpperCase(), img);
  };

  ctx.ui.addTab({
    id: "own-server.main", section: "career", title: L("Mein Server", "My server"), order: 46,
    visible: () => !!(ctx.game.snapshot() || {}).career && !!ctx.snapshot(),
    badge: () => ((ctx.snapshot() || {}).now ? 1 : 0),
    ingame: { group: "social", sub: L("Deine Community", "Your community"), icon: "chat" },
    render(el) {
      const root = h("div", { class: "os" });
      el.append(h("style", null, CSS), root);
      let busy = false;
      const run = (action, q) => async () => {
        if (busy) return;
        busy = true;
        const r = await ctx.invoke(action, q).catch((e) => ({ ok: false, error: e.message }));
        busy = false;
        if (r && r.text) ctx.ui.toast(r.text, "success");
        if (!r || !r.ok) ctx.ui.toast((r && r.error) || t(L("Das hat nicht geklappt.", "That did not work.")), "error");
        await ctx.game.refresh();
        draw();
      };
      const line = (who, pid, body, tone, tag) => h("div", { class: "os-msg " + (tone || "") }, face(who, pid), h("div", null, h("b", null, who, tag ? h("em", null, tag) : null), h("p", null, body)));
      const btn = (key, title, action, q, kind) => kit.button(title, { small: true, key: "os/" + key, kind, onClick: run(action, q) });

      function start(v) {
        const input = h("input", { class: "rlc-input", maxlength: 32, value: name || v.owner, "data-focus-key": "os/name" });
        input.addEventListener("input", () => (name = input.value));
        return h("div", { class: "os-start" }, h("h2", null, t(L("Dein eigener Server", "A server of your own"))),
          h("p", null, t(L("Ein Ort für deine Community. Dein Team ist sofort dabei, Pros schauen vorbei und fragen dich nach Ranked, und deine Videos und Streams finden hier ihr Publikum.", "A place for your community. Your team is there at once, pros drop in and ask you for ranked, and your videos and streams find their audience here."))),
          h("label", null, t(L("Name des Servers", "Name of the server")), input), kit.button(L("Server erstellen", "Create the server"), { key: "os/create", kind: "primary", onClick: () => run("create", { name: input.value })() }));
      }
      function middle(v, c) {
        const out = [];
        const e = v.now;
        if (c.id === "general") {
          if (e && e.what === "trouble") out.push(h("div", { class: "os-now" }, h("b", null, t(L("Es gibt Ärger", "There is trouble"))), h("p", null, e.text), h("div", { class: "os-acts" }, btn("ban", L("Sperren", "Ban"), "answer", { id: e.id, choice: "ban" }, "primary"), btn("warn", L("Verwarnen", "Warn"), "answer", { id: e.id, choice: "warn" }), btn("none", L("Nichts tun", "Do nothing"), "answer", { id: e.id, choice: "none" }))));
          out.push(...v.chat.map((x) => line(x.who, x.pid, x.text, "", x.pid ? t(L("Pro", "Pro")) : "")));
        } else if (c.id === "lfg") {
          if (e && e.what === "lfg") out.push(line(e.name, (v.people.find((p) => p.name === e.name) || {}).id, t(L("Lust auf 2v2 Ranked? Ich hab noch zwei Stunden.", "Up for 2v2 ranked? I have two hours left.")), "ask"), h("div", { class: "os-acts in" }, btn("yes", L("Bin dabei", "I'm in"), "answer", { id: e.id, choice: "yes" }, "primary"), btn("no", L("Heute nicht", "Not today"), "answer", { id: e.id, choice: "no" })));
          else out.push(h("p", { class: "os-dim" }, t(L("Gerade sucht niemand. Pros melden sich hier, wenn sie Lust auf Ranked haben.", "Nobody is looking right now. Pros write here when they feel like ranked."))));
        } else {
          const want = c.id === "updates" ? /^#updates/ : c.id === "clips" ? /^#clips/ : c.id === "vip" ? /^#supporters/ : /^#voice/;
          const list = v.log.filter((x) => want.test(x.text));
          out.push(h("p", { class: "os-dim" }, c.text), ...list.map((x) => line(v.name, null, x.text.replace(/^#[\w-]+: /, ""), x.tone, "BOT")));
          if (c.id === "voice") out.push(night(v));
        }
        return out;
      }
      const night = (v) => (v.nightIn ? h("p", { class: "os-dim" }, t(L("Nächster Community-Abend in {n} Tagen", "Next community night in {n} days"), { n: v.nightIn })) : btn("night", L("Community-Abend machen", "Hold a community night"), "night", {}, "primary"));
      async function draw() {
        const v = await ctx.invoke("view").catch(() => null);
        if (!root.isConnected) return;
        if (!v) return void root.replaceChildren(kit.empty({ size: "inline", text: L("Dafür braucht es das Plugin Social Hub.", "This needs the Social Hub plugin.") }));
        if (!v.made) return void root.replaceChildren(start(v));
        const c = v.channels.find((x) => x.id === at && x.open) || v.channels.find((x) => x.id === "general");
        const mark = (x) => v.now && ((v.now.what === "lfg" && x.id === "lfg") || (v.now.what === "trouble" && x.id === "general"));
        const put = () =>
          root.replaceChildren(h("div", { class: "os-win" },
            h("nav", null, h("b", { class: "os-title" }, v.name), h("small", null, t(L("Kanäle", "Channels"))),
              ...v.channels.map((x) => x.open
                ? h("button", { class: "os-ch" + (x === c ? " on" : ""), "data-focus-key": "os/ch/" + x.id, onclick: () => ((at = x.id), draw()) }, "# ", x.name, mark(x) ? h("em", null, "1") : null)
                : h("button", { class: "os-ch shut", "data-focus-key": "os/ch/" + x.id, title: x.text, disabled: !x.can || null, onclick: run("channel", { id: x.id }) }, x.can ? "+ " : "🔒 ", x.name, h("small", null, x.can ? t(L("Anlegen", "Create")) : nice(x.at)))),
              h("small", null, t(L("Server", "Server"))), night(v),
              h("div", { class: "os-mods" }, h("span", null, t(L("Moderation", "Moderators")), ": ", h("b", null, `${v.mods}/${v.modsMax}`)), kit.button("−", { small: true, key: "os/mod-", disabled: !v.mods, onClick: run("mod", { by: -1 }) }), kit.button("+", { small: true, key: "os/mod+", disabled: v.mods >= v.modsMax, onClick: run("mod", { by: 1 }) })),
              h("p", { class: "os-dim" }, v.wage ? t(L("Lohn: {m} pro Woche", "Wages: {m} a week"), { m: ctx.ui.money(v.wage, { full: true }) }) : t(L("Freiwillige. Ab {n} Mitgliedern wollen sie Lohn.", "Volunteers. From {n} members on they want wages."), { n: nice(v.paidFrom) }))),
            h("main", null, h("header", null, h("b", null, "# " + c.name), h("span", null, c.text)), h("div", { class: "os-chat" }, ...middle(v, c))),
            h("aside", null,
              h("div", { class: "os-num" }, h("b", null, nice(v.members)), h("span", null, t(L("Mitglieder", "Members")), v.trend > 0 ? " ▲" : v.trend < 0 ? " ▼" : "")),
              h("div", { class: "os-num" }, h("b", null, Math.round(v.mood) + " %"), h("span", null, t(L("Stimmung", "Mood")))), h("div", { class: "os-bar" }, h("i", { style: { width: v.mood + "%" } })),
              v.next ? h("p", { class: "os-dim" }, t(L("Nächstes Ziel: {n}", "Next goal: {n}"), { n: v.next.name })) : null,
              h("small", null, t(L("Bekannte Mitglieder", "Known members")), ` · ${v.people.length}`), ...v.people.slice(0, 14).map((p) => h("div", { class: "os-p" }, face(p.name, p.id), h("span", null, p.name, h("small", null, p.mate ? t(L("Dein Team", "Your team")) : t(L("Pro", "Pro")))))),
              v.log.length ? h("small", null, t(L("Zuletzt", "Latest"))) : null, ...v.log.slice(0, 4).map((x) => h("p", { class: "os-log " + x.tone }, x.text)))));
        if (ctx.dom.keepFocus) ctx.dom.keepFocus(root, put);
        else put();
      }
      draw();
    },
  });

  const CSS = `
.os { color: #dbdee1; font-size: 15.5px; height: 100%; } .os small { display: block; margin: 16px 0 6px; color: #949ba4; font-size: 13px; } .os p { margin: 0; line-height: 1.45; }
.os-start { max-width: 560px; margin: 40px auto; display: grid; gap: 18px; } .os-start h2 { margin: 0; font-size: 30px; color: #fff; } .os-start label { display: grid; gap: 8px; color: #b5bac1; } .os-start .rlc-btn { justify-self: start; }
.os-win { display: grid; grid-template-columns: 220px minmax(0, 1fr) 230px; height: 100%; min-height: 520px; border-radius: 12px; overflow: hidden; background: #313338; } .os-win > nav, .os-win > aside { padding: 16px 14px; background: #2b2d31; overflow: auto; } .os-title { font-size: 19px; color: #fff; }
.os-ch { display: flex; align-items: center; gap: 4px; width: 100%; min-height: 36px; padding: 0 10px; border: 0; border-radius: 6px; background: none; color: #949ba4; font: inherit; text-align: left; cursor: pointer; } .os-ch:hover, .os-ch.on { background: #404249; color: #fff; } .os-ch.shut { opacity: .6; } .os-ch small { margin: 0 0 0 auto; } .os-ch em { margin-left: auto; padding: 0 7px; border-radius: 9px; background: #f23f43; color: #fff; font-style: normal; font-size: 13px; }
.os-mods { display: flex; align-items: center; gap: 8px; margin: 14px 0 6px; } .os-mods span { flex: 1; } .os-dim { color: #949ba4; font-size: 14px; }
.os-win > main { display: flex; flex-direction: column; min-width: 0; } .os-win header { display: flex; align-items: baseline; gap: 14px; padding: 15px 20px; border-bottom: 1px solid #26272b; } .os-win header b { color: #fff; font-size: 17px; white-space: nowrap; } .os-win header span { color: #949ba4; font-size: 14px; } .os-chat { padding: 18px 20px; display: grid; gap: 16px; align-content: start; }
.os-face { flex: none; display: grid; place-items: center; width: 40px; height: 40px; border-radius: 50%; overflow: hidden; color: #fff; font-weight: 700; } .os-face > * { grid-area: 1 / 1; } .os-face img { position: relative; width: 100%; height: 100%; object-fit: cover; object-position: 50% 20%; }
.os .os-face { grid-template: 100% / 100%; justify-items: center; line-height: 1; } .os-win nav .rlc-btn { max-width: 100%; min-height: 36px !important; height: auto !important; padding: 7px 12px !important; font-size: 14px !important; letter-spacing: 0 !important; text-transform: none !important; white-space: normal !important; } .os-win nav > .rlc-btn { width: 100%; }
.os-msg { display: flex; gap: 14px; } .os-msg b { color: #fff; } .os-msg em { margin-left: 8px; padding: 1px 6px; border-radius: 4px; background: #5865f2; color: #fff; font-style: normal; font-size: 11.5px; }
.os-now { padding: 16px; border-radius: 8px; border-left: 4px solid #f23f43; background: #3b2d33; display: grid; gap: 10px; } .os-now b { color: #fff; } .os-acts { display: flex; gap: 10px; flex-wrap: wrap; } .os-acts.in { margin-left: 54px; }
.os-num { display: flex; align-items: baseline; gap: 8px; margin-bottom: 6px; } .os-num b { font-size: 23px; color: #fff; } .os-num span { color: #949ba4; } .os-bar { height: 6px; border-radius: 3px; background: #1e1f22; overflow: hidden; margin-bottom: 10px; } .os-bar i { display: block; height: 100%; background: #23a55a; }
.os-p { display: flex; align-items: center; gap: 10px; margin: 7px 0; } .os-p .os-face { width: 32px; height: 32px; font-size: 13px; } .os-p small { margin: 0; font-size: 12.5px; } .os-log { margin: 0 0 8px; font-size: 14px; } .os-log.good { color: #80d8a2; } .os-log.bad { color: #ff9a94; }`;
};
